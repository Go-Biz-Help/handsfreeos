/**
 * Files kept on a record, and a CRM's sign-in, on the real database (2026-12-03: the groundwork every CRM after
 * GoHighLevel stands on).
 *
 *   - a file on a customer, and one on a lead, arrive in that record's Files, ready, holding the bytes, asked for
 *     with the headers the adapter's `mediaAuth` gave;
 *   - a kind of file HandsFreeOS cannot keep stays in the old system, out of sight here, with a reason in words;
 *   - taking the move back takes the files back;
 *   - a sign-in is sent off with a PKCE challenge, and the exchange gets the verifier that matches it and whatever
 *     else the source put on the callback (Zoho's data center).
 */
import { createHash, randomUUID } from 'node:crypto';
import {
  CANONICAL_SCHEMA_VERSION,
  executeCommand,
  executeQuery,
  migrationConnect,
  migrationCreate,
  migrationGet,
  migrationMapScopes,
  migrationRollback,
  migrationScan,
  migrationSelect,
  migrationStart,
  organizationCreate,
  type CrmSourceAdapter,
  type HumanActor,
  type SourceRecord,
} from '@hfos/core/server';
import { asWorker, rows, sql } from '@hfos/db/client';
import {
  closeTestDbs,
  createTestUser,
  signInTestUser,
  testDbs,
  type TestUser,
} from '@hfos/db/testing';
import pino from 'pino';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createSealer } from '../src/crypto';
import { buildHttpServer } from '../src/http/server';
import {
  createMigrationAdapters,
  type MigrationAdapters,
} from '../src/migrations/adapters/registry';
import { activateConnection, sealTokens } from '../src/migrations/engine/connection';
import { processMigrationJobs } from '../src/migrations/engine/run';
import { finishSignIn, testTokenVerifier } from './finish-sign-in';
import { countOf, drainUntilWritten, standInMedia, testServices } from './helpers';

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

const PDF = Buffer.from('%PDF-1.4 a signed contract');
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const PPTX = Buffer.from('PK slides');

/** Three files the stand-in keeps on its records: two HandsFreeOS can keep, one it cannot. */
const FILES: readonly SourceRecord[] = [
  {
    objectType: 'test_file',
    objectId: 'file_contract',
    sourceCreatedAt: new Date('2021-03-04T10:00:00.000Z'),
    payload: {
      url: 'https://files.test/contract',
      name: 'Signed contract.pdf',
      mime: 'application/pdf',
      on: { role: 'contact', category: 'contacts', objectType: 'contact', objectId: 'con_a1' },
    },
  },
  {
    objectType: 'test_file',
    objectId: 'file_photo',
    payload: {
      url: 'https://files.test/photo',
      name: 'Old unit.jpg',
      on: {
        role: 'lead',
        category: 'opportunities',
        objectType: 'opportunity',
        objectId: 'opp_a1',
      },
    },
  },
  {
    objectType: 'test_file',
    objectId: 'file_slides',
    payload: {
      url: 'https://files.test/slides',
      name: 'Pitch deck.pptx',
      mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      on: { role: 'contact', category: 'contacts', objectType: 'contact', objectId: 'con_a1' },
    },
  },
];

/** The stand-in, keeping files on its records and asking for a bearer token to hand one over. */
function withFiles(base: MigrationAdapters): {
  adapters: MigrationAdapters;
  adapter: CrmSourceAdapter;
} {
  const inner = base.get('gohighlevel')!;
  const adapter: CrmSourceAdapter = {
    ...inner,
    async *scan(connection, scope) {
      yield* inner.scan(connection, scope);
      yield {
        category: 'files',
        count: FILES.length,
        countQuality: 'complete',
        capability: 'ready',
        findings: [],
      };
    },
    async list(connection, scope, category, options) {
      if (category !== 'files') return inner.list(connection, scope, category, options);
      // Austin's only, so the merge across the two sub-accounts doesn't bring them twice.
      return {
        records: scope.externalScopeId === 'loc_austin' ? FILES : [],
        cursor: null,
        done: true,
      };
    },
    normalize(record, context) {
      if (record.objectType !== 'test_file') return inner.normalize(record, context);
      const p = record.payload as {
        url: string;
        name: string;
        mime?: string;
        on: { role: string; category: string; objectType: string; objectId: string };
      };
      return [
        {
          canonicalType: 'file',
          canonicalSchemaVersion: CANONICAL_SCHEMA_VERSION,
          category: 'files',
          source: {
            system: 'gohighlevel',
            adapterVersion: inner.adapterVersion,
            installationId: context.installationId,
            locationId: context.locationId,
            objectType: record.objectType,
            objectId: record.objectId,
            sourceCreatedAt: record.sourceCreatedAt?.toISOString() ?? null,
            retrievedAt: new Date().toISOString(),
            payloadChecksum: createHash('sha256').update(record.objectId).digest('hex'),
            payloadVersion: 1,
          },
          relationships: [{ ...p.on, required: false }],
          data: { url: p.url, name: p.name, mime: p.mime ?? null },
          extensions: {},
          warnings: [],
        },
      ];
    },
    mediaAuth: (_connection, _scope, locator): Readonly<Record<string, string>> =>
      locator.startsWith('https://files.test/') ? { authorization: 'Bearer fake-files' } : {},
  };
  return { adapters: { ...base, get: () => adapter }, adapter };
}

let owner: TestUser;
let organizationId: string;
let workspaceId: string;
let migrationId: string;
let deps: Parameters<typeof processMigrationJobs>[0];
let media: ReturnType<typeof standInMedia>;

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

type FileRow = {
  id: string;
  record_type: string;
  name: string;
  status: string;
  mime_type: string | null;
  size_bytes: number | null;
  object_path: string;
  deleted_at: Date | null;
  created_at: Date;
};
const filesHere = () =>
  rows<FileRow>(
    admin(),
    sql`select id::text as id, record_type::text as record_type, name, status::text as status, mime_type,
          size_bytes::int as size_bytes, object_path, deleted_at, created_at
        from app.files where workspace_id = ${workspaceId}::uuid order by name`,
  );

beforeAll(async () => {
  owner = await createTestUser('record-files-dale', { fullName: 'Dale Owner' });
  const { output } = await executeCommand(
    api(),
    organizationCreate,
    { businessName: 'Lone Star HVAC', timezone: 'America/Chicago' },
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
  const { adapters } = withFiles(
    createMigrationAdapters({
      live: false,
      goHighLevel: { clientId: '', clientSecret: '', configured: false },
    }),
  );
  media = standInMedia({
    'https://files.test/contract': { bytes: PDF, contentType: 'application/octet-stream' },
    'https://files.test/photo': { bytes: JPG, contentType: 'image/jpeg' },
    'https://files.test/slides': { bytes: PPTX, contentType: 'application/octet-stream' },
  });
  deps = {
    db: worker(),
    sealer,
    log: pino({ level: 'silent' }),
    adapters,
    ...media,
    workerId: `vitest-record-files-${process.pid}`,
    batchSize: 8,
  } as never;

  const connectionId = randomUUID();
  await asWorker(worker(), { organizationId }, async (tx) => {
    await tx.execute(sql`
      insert into app.migration_connections (id, organization_id, source_system, install_kind, status,
        token_enc, token_key_id, created_by)
      values (${connectionId}::uuid, ${organizationId}, 'gohighlevel', 'agency', 'pending',
        ${sealTokens(sealer, { accessToken: 'fake-not-a-real-token', refreshToken: null })},
        ${sealer.keyId}, ${owner.id}::uuid)`);
    await activateConnection(tx, {
      connectionId,
      organizationId,
      sourceSystem: 'gohighlevel',
      externalAccountId: 'fake-agency-record-files',
      displayName: 'Lone Star HVAC (agency)',
      installKind: 'agency',
      scopes: ['contacts.readonly', 'opportunities.readonly'],
      missingScopes: [],
      adapterVersion: 'fake-1',
    });
  });

  const created = await run<{ migrationId: string }>(migrationCreate, {
    organizationId,
    connectionId,
    name: 'Off GoHighLevel',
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
      { category: 'pipelines', selected: true },
      { category: 'opportunities', selected: true },
      { category: 'files', selected: true },
      { category: 'media', selected: true },
    ],
  });
  await run(migrationStart, { organizationId, migrationId, acknowledgedFindingIds: [] });
  await drainUntilWritten({
    migrationId,
    drain,
    targets: [
      {
        what: 'files ready',
        // A file waits for its record, and is copied after: a short count may mean either is late.
        categories: ['contacts', 'opportunities', 'files', 'media'],
        expected: 2,
        count: () =>
          countOf(
            sql`select count(*)::int as count from app.files
                where workspace_id = ${workspaceId}::uuid and status = 'ready'`,
          ),
      },
    ],
  });
}, 180_000);

afterAll(async () => {
  await closeTestDbs();
});

describe('files kept on a record', () => {
  it('puts each file in its record’s Files, ready, with the bytes it had', async () => {
    const files = await filesHere();
    const contract = files.find((f) => f.name === 'Signed contract.pdf');
    const photo = files.find((f) => f.name === 'Old unit.jpg');
    expect(contract).toMatchObject({ record_type: 'person', status: 'ready' });
    // The download said only "octet-stream"; the old system said PDF, and that is what it is.
    expect(contract!.mime_type).toBe('application/pdf');
    expect(contract!.size_bytes).toBe(PDF.length);
    // Dated the day it was put on the record over there.
    expect(new Date(contract!.created_at).toISOString()).toBe('2021-03-04T10:00:00.000Z');
    expect(photo).toMatchObject({ record_type: 'lead', status: 'ready', mime_type: 'image/jpeg' });

    const stored = media.uploads.get(`attachments/${contract!.object_path}`);
    expect(stored?.bytes.equals(PDF)).toBe(true);
    expect(contract!.object_path.startsWith(`${workspaceId}/person/`)).toBe(true);
  });

  it('asks for each file with the headers the adapter gave', () => {
    const asked = media.asked.filter((a) => a.url.startsWith('https://files.test/'));
    expect(asked.length).toBeGreaterThanOrEqual(3);
    for (const a of asked) expect(a.headers['authorization']).toBe('Bearer fake-files');
  });

  it('leaves a kind of file it cannot keep in the old system, and says why', async () => {
    const slides = (await filesHere()).find((f) => f.name === 'Pitch deck.pptx');
    // Made waiting and never made ready, so nobody sees a file that will not open.
    expect(slides?.status).toBe('pending');
    const [row] = await rows<{ state: string; last_error: string | null }>(
      admin(),
      sql`select state::text as state, last_error from app.migration_media
          where migration_id = ${migrationId} and source_object_id = 'file_slides'`,
    );
    expect(row?.state).toBe('skipped');
    expect(row?.last_error).toContain('.pptx');
    expect(row?.last_error).toContain('Pitch deck.pptx');
  });

  it('takes the files back with the move', async () => {
    await run(migrationRollback, { organizationId, migrationId, confirm: true });
    await drain();
    const files = await filesHere();
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) expect(f.deleted_at).not.toBeNull();
  });
});

describe('signing in to a CRM', () => {
  it('sends a PKCE challenge, and exchanges with its verifier and the callback’s extra details', async () => {
    const base = createMigrationAdapters({
      live: false,
      goHighLevel: { clientId: '', clientSecret: '', configured: false },
    });
    const inner = base.get('gohighlevel')!;
    const seen: {
      challenge?: string;
      verifier?: string;
      params?: Readonly<Record<string, string>>;
    } = {};
    const adapter: CrmSourceAdapter = {
      ...inner,
      authorizeUrl(input) {
        seen.challenge = input.codeChallenge;
        // Back to the callback with a code, and the data center a Zoho sign-in names.
        const back = new URL(inner.authorizeUrl(input));
        back.searchParams.set('location', 'eu');
        back.searchParams.set('accounts-server', 'https://accounts.zoho.eu');
        return back.toString();
      },
      async exchangeCode(input) {
        seen.verifier = input.codeVerifier;
        seen.params = input.callbackParams;
        return inner.exchangeCode(input);
      },
    };
    const app = await buildHttpServer({
      ...testServices(),
      httpDb: worker(),
      verifyToken: testTokenVerifier(),
      webOrigins: ['http://localhost:3000'],
      migrationAdapters: { ...base, get: () => adapter },
    });
    try {
      const token = await signInTestUser(owner);
      const { output } = await executeCommand(
        api(),
        migrationConnect,
        { organizationId, source: 'gohighlevel', authKind: 'oauth' },
        actorOf(owner),
        meta(),
      );
      const start = await app.inject({
        method: 'GET',
        url: `/migrations/start?state=${encodeURIComponent(output.state)}`,
      });
      expect(start.statusCode).toBe(302);
      const callback = new URL(String(start.headers.location));
      const answered = await app.inject({
        method: 'GET',
        url: `${callback.pathname}${callback.search}`,
      });
      const finished = await finishSignIn(app, answered, token);
      expect(finished.status).toBe(302);
      expect(finished.location).toContain('connected=1');

      expect(seen.challenge).toBeTruthy();
      expect(createHash('sha256').update(seen.verifier!).digest('base64url')).toBe(seen.challenge);
      expect(seen.params).toMatchObject({
        location: 'eu',
        'accounts-server': 'https://accounts.zoho.eu',
      });
      // The verifier went with the finished sign-in.
      const [row] = await asWorker(worker(), { organizationId }, (tx) =>
        rows<{ pkce_verifier_enc: string | null; status: string }>(
          tx,
          sql`select pkce_verifier_enc, status::text as status from app.migration_connections
              where id = ${output.connectionId}`,
        ),
      );
      expect(row).toMatchObject({ pkce_verifier_enc: null, status: 'active' });
    } finally {
      await app.close();
    }
  }, 60_000);
});
