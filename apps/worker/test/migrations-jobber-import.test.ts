/**
 * A move from Jobber, end to end on the real database, with Jobber itself stood in for.
 *
 * What a plumber leaving Jobber needs to find on the other side: their customer, the job with its number, the
 * job's visits on the diary *on that job* (a three-visit job is one job, not three appointments floating free),
 * what the crew was told, and the bill with what was paid. And taking it back takes all of it back.
 */
import { randomUUID } from 'node:crypto';
import {
  executeCommand,
  executeQuery,
  migrationCreate,
  migrationGet,
  migrationMapScopes,
  migrationRollback,
  migrationScan,
  migrationSelect,
  migrationStart,
  organizationCreate,
  type HumanActor,
} from '@hfos/core/server';
import { asWorker, rows, sql } from '@hfos/db/client';
import { closeTestDbs, createTestUser, testDbs, type TestUser } from '@hfos/db/testing';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import pino from 'pino';
import { createSealer } from '../src/crypto';
import { createMigrationAdapters } from '../src/migrations/adapters/registry';
import { activateConnection, sealTokens } from '../src/migrations/engine/connection';
import { processMigrationJobs } from '../src/migrations/engine/run';
import { countOf, drainUntilWritten, standInMedia } from './helpers';

const api = () => testDbs().api.db;
const admin = () => testDbs().admin.db;
const worker = () => testDbs().worker.db;

const actorOf = (u: TestUser): HumanActor => ({
  type: 'human',
  userId: u.id,
  email: u.email,
  claims: u.claims,
});
const meta = () => ({ correlationId: randomUUID(), channel: 'test' as const });

/** What the stand-in Jobber account holds, by the root list Jobber serves it from. */
const ACCOUNT: Record<string, Record<string, unknown>[]> = {
  users: [],
  customFieldConfigurations: [],
  clients: [
    {
      id: 'client_1',
      firstName: 'Dana',
      lastName: 'Reyes',
      createdAt: '2024-06-01T15:00:00Z',
      updatedAt: '2025-04-02T18:00:00Z',
      emails: [{ address: 'dana.reyes@example.com', primary: true }],
      phones: [{ number: '+15125550100', primary: true, smsAllowed: true }],
      billingAddress: {
        street1: '12 Elm St',
        city: 'Austin',
        province: 'TX',
        postalCode: '78701',
        country: 'United States',
      },
    },
  ],
  productOrServices: [
    { id: 'prod_1', name: '50 gal water heater', defaultUnitCost: 1200, taxable: true },
  ],
  requests: [],
  quotes: [],
  jobs: [
    {
      id: 'job_1',
      jobNumber: 42,
      title: 'Water heater swap',
      jobStatus: 'requires_invoicing',
      jobType: 'ONE_OFF',
      instructions: 'Shut the gas off first.',
      completedAt: '2025-04-02T18:00:00Z',
      createdAt: '2025-03-30T15:00:00Z',
      updatedAt: '2025-04-02T18:00:00Z',
      total: 1850,
      client: { id: 'client_1' },
    },
  ],
  visits: [
    {
      id: 'visit_1',
      title: 'Look at the old heater',
      startAt: '2025-03-31T14:00:00Z',
      endAt: '2025-03-31T15:00:00Z',
      visitStatus: 'COMPLETED',
      createdAt: '2025-03-30T15:00:00Z',
      job: { id: 'job_1', jobNumber: 42, title: 'Water heater swap' },
      client: { id: 'client_1' },
    },
    {
      id: 'visit_2',
      title: 'Swap it',
      startAt: '2025-04-02T14:00:00Z',
      endAt: '2025-04-02T18:00:00Z',
      visitStatus: 'COMPLETED',
      createdAt: '2025-03-31T16:00:00Z',
      job: { id: 'job_1', jobNumber: 42, title: 'Water heater swap' },
      client: { id: 'client_1' },
    },
  ],
  invoices: [
    {
      id: 'inv_1',
      invoiceNumber: 103,
      invoiceStatus: 'awaiting_payment',
      issuedDate: '2025-04-02T00:00:00Z',
      dueDate: '2025-04-16T00:00:00Z',
      createdAt: '2025-04-02T19:00:00Z',
      updatedAt: '2025-04-03T10:00:00Z',
      client: { id: 'client_1', emails: [{ address: 'dana.reyes@example.com', primary: true }] },
      amounts: {
        subtotal: 1700,
        discountAmount: 0,
        taxAmount: 150,
        total: 1850,
        paymentsTotal: 500,
      },
      lineItems: {
        nodes: [
          {
            name: '50 gal water heater',
            quantity: 1,
            unitPrice: 1200,
            linkedProductOrService: { id: 'prod_1' },
          },
          { name: 'Labor', quantity: 4, unitPrice: 125 },
        ],
      },
      jobs: { nodes: [{ id: 'job_1', jobNumber: 42 }] },
    },
  ],
};

/**
 * Jobber's GraphQL, answered from ACCOUNT: one page per list, its total, and "no such type" to every question
 * about the schema (so the adapter asks for everything as written). Anything that isn't Jobber goes through.
 */
function standInJobber(): void {
  const real = globalThis.fetch;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.hostname !== 'api.getjobber.com') return real(input as never, init);
      const { query } = JSON.parse(String(init?.body ?? '{}')) as { query: string };
      if (query.includes('__type(')) return Response.json({ data: {} });
      if (query.includes('account {'))
        return Response.json({ data: { account: { id: 'acct_ace', name: 'Ace Plumbing' } } });
      const root = /^query \w+(?:\([^)]*\))? \{ (\w+)/.exec(query)?.[1] ?? '';
      const nodes = ACCOUNT[root] ?? [];
      return Response.json({
        data: {
          [root]: {
            nodes,
            pageInfo: { hasNextPage: false, endCursor: null },
            totalCount: nodes.length,
          },
        },
      });
    }),
  );
}

let owner: TestUser;
let organizationId: string;
let workspaceId: string;
let migrationId: string;
let deps: Parameters<typeof processMigrationJobs>[0];

const run = <T>(cmd: unknown, input: unknown): Promise<T> =>
  executeCommand(api(), cmd as never, input, actorOf(owner), meta()).then((r) => r.output as T);
const ask = <T>(q: unknown, input: unknown): Promise<T> =>
  executeQuery(api(), q as never, input, actorOf(owner), meta()) as Promise<T>;

async function drain(limit = 400): Promise<void> {
  for (let i = 0; i < limit; i++) {
    await admin().execute(
      sql`update app.migration_jobs set run_at = now()
          where migration_id = ${migrationId} and state in ('pending', 'retry') and run_at > now()`,
    );
    const [mine] = await rows<{ count: number }>(
      admin(),
      sql`select count(*)::int as count from app.migration_jobs
          where migration_id = ${migrationId} and state in ('leased', 'pending', 'retry')`,
    );
    if ((mine?.count ?? 0) === 0) return;
    await processMigrationJobs(deps);
  }
}

const mapped = async (objectType: string, objectId: string): Promise<string | null> => {
  const [m] = await rows<{ target_id: string }>(
    admin(),
    sql`select target_id::text as target_id from app.migration_source_mappings
        where workspace_id = ${workspaceId}::uuid and source_system = 'jobber'
          and source_object_type = ${objectType} and source_object_id = ${objectId}`,
  );
  return m?.target_id ?? null;
};

beforeAll(async () => {
  owner = await createTestUser('jobber-ace', { fullName: 'Avery Owner' });
  const { output } = await executeCommand(
    api(),
    organizationCreate,
    { businessName: 'Ace Plumbing', timezone: 'America/Chicago' },
    actorOf(owner),
    meta(),
  );
  organizationId = output.organizationId;
  workspaceId = output.workspaceId;
  const sealer = createSealer(
    Buffer.from(randomUUID().replace(/-/g, '') + randomUUID().replace(/-/g, ''), 'hex').toString(
      'base64',
    ),
  );
  standInJobber();
  deps = {
    db: worker(),
    sealer,
    log: pino({ level: 'silent' }),
    adapters: createMigrationAdapters({
      live: true,
      goHighLevel: { clientId: '', clientSecret: '', configured: false },
      jobber: { clientId: 'test-client', clientSecret: 'test-secret', configured: true },
    }),
    ...standInMedia(),
    workerId: `vitest-jobber-${process.pid}`,
    batchSize: 8,
  } as never;

  const connectionId = randomUUID();
  await asWorker(worker(), { organizationId }, async (tx) => {
    await tx.execute(sql`
      insert into app.migration_connections (id, organization_id, source_system, install_kind, status,
        token_enc, token_key_id, token_expires_at, created_by)
      values (${connectionId}::uuid, ${organizationId}, 'jobber', 'location', 'pending',
        ${sealTokens(sealer, { accessToken: 'stand-in-access', refreshToken: 'stand-in-refresh' })},
        ${sealer.keyId}, now() + interval '1 hour', ${owner.id}::uuid)`);
    await activateConnection(tx, {
      connectionId,
      organizationId,
      sourceSystem: 'jobber',
      externalAccountId: 'acct_ace',
      displayName: 'Ace Plumbing',
      installKind: 'location',
      scopes: [],
      missingScopes: [],
      adapterVersion: '1.0.0',
    });
  });

  const created = await run<{ migrationId: string }>(migrationCreate, {
    organizationId,
    connectionId,
    name: 'Off Jobber',
  });
  migrationId = created.migrationId;
  await run(migrationScan, { organizationId, migrationId });
  await drain();
  const scanned = await ask<{ scopes: { id: string }[] }>(migrationGet, {
    organizationId,
    migrationId,
  });
  await run(migrationMapScopes, {
    organizationId,
    migrationId,
    scopes: scanned.scopes.map((s) => ({ scopeId: s.id, workspaceId })),
  });
  await run(migrationSelect, {
    organizationId,
    migrationId,
    choices: [
      { category: 'contacts', selected: true },
      { category: 'jobs', selected: true },
      { category: 'visits', selected: true },
      { category: 'invoices', selected: true },
    ],
  });
  await run(migrationStart, { organizationId, migrationId, acknowledgedFindingIds: [] });
  await drainUntilWritten({
    migrationId,
    drain,
    targets: [
      {
        what: 'jobs',
        categories: ['contacts', 'jobs'],
        expected: 1,
        count: () =>
          countOf(
            sql`select count(*)::int as count from app.jobs where workspace_id = ${workspaceId}::uuid`,
          ),
      },
      {
        what: 'visits on their job',
        categories: ['calendars', 'jobs', 'visits'],
        expected: 2,
        count: () =>
          countOf(
            sql`select count(*)::int as count from app.appointments
                where workspace_id = ${workspaceId}::uuid and job_id is not null`,
          ),
      },
      {
        what: 'invoices',
        categories: ['contacts', 'products', 'invoices'],
        expected: 1,
        count: () =>
          countOf(
            sql`select count(*)::int as count from app.invoices where workspace_id = ${workspaceId}::uuid`,
          ),
      },
    ],
  });
}, 240_000);

afterAll(async () => {
  vi.unstubAllGlobals();
  await closeTestDbs();
});

describe('moving from Jobber', () => {
  it('brings the job, with its number, on the customer it was for', async () => {
    const personId = await mapped('client', 'client_1');
    expect(personId).toBeTruthy();
    const [job] = await rows<{
      id: string;
      title: string;
      status: string;
      person_id: string;
      status_changed_at: Date;
      created_at: Date;
    }>(
      admin(),
      sql`select id::text as id, title, status, person_id::text as person_id, status_changed_at, created_at
          from app.jobs where workspace_id = ${workspaceId}::uuid`,
    );
    expect(job).toMatchObject({
      title: '#42 Water heater swap',
      status: 'done',
      person_id: personId,
    });
    // Its own dates, not the day of the move.
    expect(new Date(job!.created_at).toISOString()).toBe('2025-03-30T15:00:00.000Z');
    expect(new Date(job!.status_changed_at).toISOString()).toBe('2025-04-02T18:00:00.000Z');
    expect(await mapped('job', 'job_1')).toBe(job!.id);
  });

  it('puts both visits on the diary, on that job, at their own times', async () => {
    const jobId = await mapped('job', 'job_1');
    const visits = await rows<{ title: string; job_id: string; starts_at: Date; calendar: string }>(
      admin(),
      sql`select a.title, a.job_id::text as job_id, a.starts_at, c.name as calendar
          from app.appointments a join app.calendars c on c.id = a.calendar_id
          where a.workspace_id = ${workspaceId}::uuid order by a.starts_at`,
    );
    expect(visits.map((v) => v.title)).toEqual(['Look at the old heater', 'Swap it']);
    expect(visits.every((v) => v.job_id === jobId)).toBe(true);
    expect(visits.every((v) => v.calendar === 'Jobber schedule')).toBe(true);
    expect(new Date(visits[1]!.starts_at).toISOString()).toBe('2025-04-02T14:00:00.000Z');
  });

  it('keeps what the crew was told on the customer’s timeline', async () => {
    const personId = await mapped('client', 'client_1');
    const notes = await rows<{ body: string }>(
      admin(),
      sql`select coalesce(body, '') as body from app.activities
          where workspace_id = ${workspaceId}::uuid and person_id = ${personId}::uuid and kind = 'note'`,
    );
    const said = notes.map((n) => n.body).join('\n---\n');
    expect(said).toContain('#42 Water heater swap');
    expect(said).toContain('Shut the gas off first.');
  });

  it('brings the bill with what was already paid', async () => {
    const [invoice] = await rows<{ status: string; total_cents: number; paid_cents: number }>(
      admin(),
      sql`select status::text as status, total_cents::int as total_cents,
            amount_paid_cents::int as paid_cents
          from app.invoices where workspace_id = ${workspaceId}::uuid`,
    );
    expect(invoice).toMatchObject({ total_cents: 185_000, paid_cents: 50_000 });
    // Partly paid, or overdue: its due date has long passed.
    expect(['partly_paid', 'overdue']).toContain(invoice!.status);
  });

  it('takes the jobs back with everything else', async () => {
    await run(migrationRollback, { organizationId, migrationId, confirm: true });
    await drain();
    expect(
      await countOf(
        sql`select count(*)::int as count from app.jobs where workspace_id = ${workspaceId}::uuid`,
      ),
    ).toBe(0);
    expect(
      await countOf(
        sql`select count(*)::int as count from app.appointments where workspace_id = ${workspaceId}::uuid`,
      ),
    ).toBe(0);
  }, 120_000);
});
