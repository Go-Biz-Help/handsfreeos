import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import {
  executeCommand,
  messageSend,
  organizationCreate,
  personCreate,
  type HumanActor,
} from '@hfos/core/server';
import { asUser, rows, sql } from '@hfos/db/client';
import { emailServers, messages } from '@hfos/db/schema';
import { closeTestDbs, createTestUser, testDbs, type TestUser } from '@hfos/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  EMAIL_SERVER_OPEN_JOB,
  needsOpening,
  RETRY_FULL_MS,
  RETRY_OPENING_MS,
} from '../src/email/servers';
import {
  EmailError,
  SERVER_REFUSALS,
  type EmailServers,
  type EmailTransport,
  type OutboundEmail,
} from '../src/email/transport';
import { handlers } from '../src/handlers/index';
import { processJobs } from '../src/jobs';
import { processOnce } from '../src/outbox';
import { jobs } from '../src/scheduled';
import { testServices, type TestServices } from './helpers';

/**
 * Each business's own Postmark server (Postmark Part O): made on its first email, which goes through the shared
 * server meanwhile; every email after that through its own. Postmark here is a stand-in that records what it was
 * asked, and the transport records what it sent.
 */
const WORKER_ID = `vitest-email-servers-${process.pid}`;
const api = () => testDbs().api.db;
const admin = () => testDbs().admin.db;
const actor = (u: TestUser): HumanActor => ({
  type: 'human',
  userId: u.id,
  email: u.email,
  claims: u.claims,
});
const meta = () => ({ correlationId: randomUUID(), channel: 'test' as const });

/** The stand-in Postmark: what it was asked, in order, and switches for its refusals. */
const postmark = {
  calls: [] as string[],
  opened: 0,
  full: false,
  digest: 'hook-1',
};
const servers: EmailServers = {
  get hookDigest() {
    return postmark.digest;
  },
  async open(workspaceId, businessName) {
    postmark.calls.push(`open ${businessName}`);
    if (postmark.full)
      throw new EmailError('8 of the plan’s 10 servers are in use', SERVER_REFUSALS.full, true);
    postmark.opened += 1;
    return { id: `srv-${workspaceId}`, token: `token-${postmark.opened}` };
  },
  async openBroadcast(token) {
    postmark.calls.push(`broadcast ${token}`);
    return 'broadcast';
  },
  async hookEvents(token, broadcastStream) {
    postmark.calls.push(`hook ${token} ${broadcastStream ?? '-'}`);
  },
  async close(serverId) {
    postmark.calls.push(`close ${serverId}`);
  },
};

/** What went out, and whether the business's server turns its token away. */
const sent: OutboundEmail[] = [];
let refuseOwnToken = false;
const transport: EmailTransport = {
  name: 'smtp',
  async send(email) {
    if (refuseOwnToken && email.server)
      throw new EmailError('Request does not contain a valid Server token.', '10', false, 401);
    sent.push(email);
    return { providerMessageId: `test-${randomUUID()}`, messageIdHeader: email.messageIdHeader };
  },
};

let owner: TestUser;
let s: TestServices;
const workspaceIds: string[] = [];

interface Business {
  workspaceId: string;
  personId: string;
}

async function business(name: string): Promise<Business> {
  const { output } = await executeCommand(
    api(),
    organizationCreate,
    { businessName: name },
    actor(owner),
    meta(),
  );
  workspaceIds.push(output.workspaceId);
  const person = await executeCommand(
    api(),
    personCreate,
    {
      workspaceId: output.workspaceId,
      firstName: 'Dana',
      lastName: 'Rivera',
      email: `dana-${randomUUID().slice(0, 8)}@example.com`,
    },
    actor(owner),
    meta(),
  );
  return { workspaceId: output.workspaceId, personId: person.output.personId };
}

/** Runs the outbox and the jobs over these businesses' due work until it is idle. */
async function drain(): Promise<void> {
  const deadline = Date.now() + 10_000;
  for (;;) {
    for (const table of ['outbox', 'scheduled_jobs'])
      await rows(
        admin(),
        sql`update ${sql.raw(`app.${table}`)} set locked_at = now(), locked_by = ${WORKER_ID}
            where status = 'pending' and workspace_id = any(${`{${workspaceIds.join(',')}}`}::uuid[])`,
      );
    const d = { ...s, workerId: WORKER_ID, batchSize: 200, reservedOnly: true };
    const passes = [await processOnce({ ...d, handlers }), await processJobs({ ...d, jobs })];
    if (passes.some((p) => p.retried + p.failed > 0)) throw new Error('worker work failed');
    if (!passes.some((p) => p.claimed > 0)) return;
    if (Date.now() > deadline) throw new Error('the worker did not finish in time');
  }
}

/** Sends Dana an email from the business, and returns what went out for it. */
async function send(b: Business, subject = `Hello ${randomUUID().slice(0, 6)}`) {
  const { output } = await executeCommand(
    api(),
    messageSend,
    {
      workspaceId: b.workspaceId,
      personId: b.personId,
      channel: 'email',
      subject,
      body: 'Hi Dana',
    },
    actor(owner),
    meta(),
  );
  await drain();
  const [m] = await admin().select().from(messages).where(eq(messages.id, output.messageId));
  expect(m!.status).toBe('sent');
  const out = sent.find((e) => e.subject === subject);
  expect(out).toBeDefined();
  return out!;
}

const serverOf = async (workspaceId: string) =>
  (await admin().select().from(emailServers).where(eq(emailServers.workspaceId, workspaceId)))[0];

const opensQueued = async (workspaceId: string) =>
  (
    await rows<{ n: number }>(
      admin(),
      sql`select count(*)::int as n from app.scheduled_jobs
          where kind = ${EMAIL_SERVER_OPEN_JOB} and workspace_id = ${workspaceId}`,
    )
  )[0]!.n;

beforeAll(async () => {
  owner = await createTestUser('email-servers-owner');
  const base = testServices();
  s = { ...base, email: { ...base.email, transport, servers } };
});

afterAll(async () => {
  await closeTestDbs();
});

describe('a business’s own sending server', () => {
  it('is made on its first email, which goes through the shared server meanwhile', async () => {
    const b = await business('Lone Star HVAC');
    postmark.calls = [];
    const first = await send(b);
    expect(first.server).toBeUndefined();
    const row = await serverOf(b.workspaceId);
    expect(row).toMatchObject({
      status: 'ready',
      providerServerId: `srv-${b.workspaceId}`,
      broadcastStream: 'broadcast',
      hookDigest: 'hook-1',
      lastError: null,
    });
    // Sealed, never the token itself.
    expect(row!.tokenEnc).toBeTruthy();
    expect(row!.tokenEnc).not.toContain('token-');
    const token = s.sealer.open(row!.tokenEnc!);
    expect(postmark.calls).toEqual([
      'open Lone Star HVAC',
      `broadcast ${token}`,
      `hook ${token} broadcast`,
    ]);

    // Every email after that goes through its own server.
    const second = await send(b);
    expect(second.server).toEqual({ token, broadcastStream: 'broadcast' });
    expect(await opensQueued(b.workspaceId)).toBe(1);
  });

  it('shows people whether it’s ready, never its token', async () => {
    const b = await business('Gulf Coast Plumbing');
    await send(b);
    const [row] = await asUser(api(), owner.claims, (tx) =>
      rows<{ status: string }>(
        tx,
        sql`select status from app.email_servers where workspace_id = ${b.workspaceId}`,
      ),
    );
    expect(row?.status).toBe('ready');
    await expect(
      asUser(api(), owner.claims, (tx) =>
        rows(
          tx,
          sql`select token_enc from app.email_servers where workspace_id = ${b.workspaceId}`,
        ),
      ),
    ).rejects.toMatchObject({ cause: { code: '42501' } });
  });

  it('keeps sending through the shared server while Postmark has no room, and asks again a day later', async () => {
    const b = await business('Hill Country Roofing');
    postmark.full = true;
    try {
      expect((await send(b)).server).toBeUndefined();
      expect(await serverOf(b.workspaceId)).toMatchObject({ status: 'full', tokenEnc: null });
      expect((await serverOf(b.workspaceId))!.lastError).toMatch(/servers are in use/);
      // Not asked again on every email.
      expect((await send(b)).server).toBeUndefined();
      expect(await opensQueued(b.workspaceId)).toBe(1);
    } finally {
      postmark.full = false;
    }
    await rows(
      admin(),
      sql`update app.email_servers set checked_at = now() - interval '25 hours'
          where workspace_id = ${b.workspaceId}`,
    );
    // The email that finds a day has passed still goes through the shared server; the next has its own.
    expect((await send(b)).server).toBeUndefined();
    expect(await serverOf(b.workspaceId)).toMatchObject({ status: 'ready', lastError: null });
    expect((await send(b)).server?.token).toMatch(/^token-/);
  });

  it('is found again when it turns its own token away, and that email goes through the shared server', async () => {
    const b = await business('Bayou Pest Control');
    await send(b);
    const before = s.sealer.open((await serverOf(b.workspaceId))!.tokenEnc!);
    refuseOwnToken = true;
    try {
      const out = await send(b);
      expect(out.server).toBeUndefined();
    } finally {
      refuseOwnToken = false;
    }
    const after = s.sealer.open((await serverOf(b.workspaceId))!.tokenEnc!);
    expect(after).not.toBe(before);
    expect((await send(b)).server?.token).toBe(after);
  });

  it('is hooked up again once the webhook password changes', async () => {
    const b = await business('Piney Woods Electric');
    await send(b);
    postmark.digest = 'hook-2';
    try {
      // Within the hour, the server it has is used as it is.
      postmark.calls = [];
      expect((await send(b)).server).toBeDefined();
      expect(postmark.calls).toEqual([]);
      await rows(
        admin(),
        sql`update app.email_servers set checked_at = now() - interval '2 hours'
            where workspace_id = ${b.workspaceId}`,
      );
      const token = s.sealer.open((await serverOf(b.workspaceId))!.tokenEnc!);
      // Still its own server while it's hooked up again, and not made again.
      expect((await send(b)).server?.token).toBe(token);
      expect(postmark.calls).toEqual([`broadcast ${token}`, `hook ${token} broadcast`]);
      expect((await serverOf(b.workspaceId))!.hookDigest).toBe('hook-2');
    } finally {
      postmark.digest = 'hook-1';
    }
  });
});

describe('when a business’s server wants setting up', () => {
  const now = Date.parse('2026-11-29T18:00:00Z');
  const ago = (ms: number) => new Date(now - ms);
  const want = { hookDigest: 'hook-1', broadcast: false };
  const ready = {
    status: 'ready' as const,
    checkedAt: ago(2 * RETRY_OPENING_MS),
    hookDigest: 'hook-1',
    broadcastStream: null,
  };

  it('is at once for a business with none, and again only after a wait', () => {
    expect(needsOpening(undefined, want, now)).toBe(true);
    expect(needsOpening({ ...ready, status: 'opening', checkedAt: ago(60_000) }, want, now)).toBe(
      false,
    );
    expect(
      needsOpening({ ...ready, status: 'opening', checkedAt: ago(RETRY_OPENING_MS) }, want, now),
    ).toBe(true);
    expect(
      needsOpening({ ...ready, status: 'full', checkedAt: ago(RETRY_OPENING_MS) }, want, now),
    ).toBe(false);
    expect(
      needsOpening({ ...ready, status: 'full', checkedAt: ago(RETRY_FULL_MS) }, want, now),
    ).toBe(true);
  });

  it('is never for one that’s ready, unless its webhook or campaign stream is out of date', () => {
    expect(needsOpening(ready, want, now)).toBe(false);
    expect(needsOpening(ready, { ...want, hookDigest: 'hook-2' }, now)).toBe(true);
    expect(needsOpening(ready, { ...want, broadcast: true }, now)).toBe(true);
    expect(
      needsOpening({ ...ready, broadcastStream: 'broadcast' }, { ...want, broadcast: true }, now),
    ).toBe(false);
  });
});
