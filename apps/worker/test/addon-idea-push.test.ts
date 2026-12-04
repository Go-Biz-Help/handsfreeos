/**
 * Pushes for an add-on AI's urgent ideas (HANDSFREEOS_ADDON_TEAMWORK_IMPLEMENTATION_PLAN.md, round 6), over the real
 * catalogue with Content Creator's AI keeping the ideas:
 *
 *   - an urgent idea kept is pushed while the business is open: one kept while it's closed waits for it to open;
 *   - never one that isn't urgent, and never one answered before then;
 *   - only to people who see it, as themselves;
 *   - at most two a day from one add-on to one person; another add-on's still reach them;
 *   - once: who it went to is kept on the idea.
 */
import { randomUUID } from 'node:crypto';
import {
  ADDON_AI_JOBS,
  ADDON_CATALOG,
  ADDON_SERVER_MODULES,
  addonIdeaKeep,
  addonIdeaNotNow,
  executeCommand,
  findAddon,
  organizationCreate,
  pushDeviceRegister,
  type HumanActor,
} from '@hfos/core/server';
import { rows, sql } from '@hfos/db/client';
import { closeTestDbs, createTestUser, testDbs, type TestUser } from '@hfos/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ideaPushJob, ideasPath, onIdeaKept } from '../src/addons/brain-push';
import { addonActor } from '../src/addons/context';
import { processJobs } from '../src/jobs';
import { processOnce } from '../src/outbox';
import { testServices, type TestServices } from './helpers';

const api = () => testDbs().api.db;
const admin = () => testDbs().admin.db;
const meta = () => ({ correlationId: randomUUID(), channel: 'test' as const });
const human = (u: TestUser): HumanActor => ({
  type: 'human',
  userId: u.id,
  email: u.email,
  claims: u.claims,
});
const run = <T>(cmd: Parameters<typeof executeCommand>[1], input: unknown, u: TestUser) =>
  executeCommand(api(), cmd, input, human(u), meta()).then((r) => r.output as T);

let s: TestServices;
let owner: TestUser;
let member: TestUser;
let ws: string;
let org: string;

/** An idea of `addonId`'s AI, kept as the worker keeps one. */
async function keep(input: Record<string, unknown>, addonId = 'socialcontent'): Promise<string> {
  const m = findAddon(ADDON_CATALOG, addonId)!;
  const { output } = await executeCommand(
    testDbs().worker.db,
    addonIdeaKeep,
    { workspaceId: ws, title: 'An idea', words: 'Something worth doing today.', ...input },
    addonActor({ workspaceId: ws, organizationId: org }, m),
    meta(),
  );
  const id = (output as { ideaId: string | null }).ideaId;
  if (!id) throw new Error('the idea wasn’t kept');
  return id;
}

/** The business's waiting events, then its push jobs, run now. */
async function pass() {
  const runner = `vitest-idea-push-${randomUUID().slice(0, 8)}`;
  await rows(
    admin(),
    sql`update app.outbox set locked_at = now(), locked_by = ${runner}
        where status = 'pending' and workspace_id = ${ws}`,
  );
  await processOnce({
    ...s,
    handlers: { 'addon_idea.kept': onIdeaKept },
    workerId: runner,
    batchSize: 100,
    reservedOnly: true,
  });
  await rows(
    admin(),
    sql`update app.scheduled_jobs set run_at = now(), locked_at = now(), locked_by = ${runner}
        where status = 'pending' and workspace_id = ${ws} and kind = ${ADDON_AI_JOBS.push}`,
  );
  return processJobs({
    ...s,
    jobs: { [ADDON_AI_JOBS.push]: ideaPushJob(ADDON_CATALOG) },
    workerId: runner,
    batchSize: 100,
    reservedOnly: true,
  });
}

const pushJob = async (ideaId: string) =>
  (
    await rows<{ status: string; run_at: Date }>(
      admin(),
      sql`select status, run_at from app.scheduled_jobs
          where workspace_id = ${ws} and kind = ${ADDON_AI_JOBS.push} and payload ->> 'ideaId' = ${ideaId}`,
    )
  )[0];

/** What was queued for phones about an idea. */
const pushesOf = (ideaId: string) =>
  rows<{ user_ids: string[]; title: string; path: string; subtitle: string | null }>(
    admin(),
    sql`select array(select jsonb_array_elements_text(payload -> 'userIds')) as user_ids,
          payload ->> 'title' as title, payload ->> 'path' as path, payload ->> 'subtitle' as subtitle
        from app.scheduled_jobs
        where workspace_id = ${ws} and kind = 'push.send' and payload ->> 'collapseId' = ${`idea-${ideaId}`}`,
  );

const pushedOf = async (ideaId: string) =>
  (
    await rows<{ pushed: boolean; pushed_to: string[] }>(
      admin(),
      sql`select pushed_at is not null as pushed, pushed_to::text[] as pushed_to
          from app.addon_ideas where id = ${ideaId}`,
    )
  )[0];

const sorted = (...ids: string[]) => [...ids].sort();

/** Business hours that aren't now: a stretch on a day three days from today, in Chicago. */
async function closedNow() {
  const today = new Date(
    new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago' }).format(new Date()),
  ).getDay();
  await rows(
    admin(),
    sql`update app.workspaces set settings = settings || ${JSON.stringify({
      openHours: [{ day: (today + 3) % 7, start: '09:00', end: '10:00' }],
    })}::jsonb where id = ${ws}`,
  );
}
const alwaysOpen = () =>
  rows(
    admin(),
    sql`update app.workspaces set settings = settings || '{"openHours": []}'::jsonb where id = ${ws}`,
  );

beforeAll(async () => {
  [owner, member] = await Promise.all([
    createTestUser('idea-push-owner'),
    createTestUser('idea-push-member'),
  ]);
  const made = await run<{ workspaceId: string; organizationId: string }>(
    organizationCreate,
    { businessName: 'Idea Push Roofing', timezone: 'America/Chicago' },
    owner,
  );
  ws = made.workspaceId;
  org = made.organizationId;
  await rows(
    admin(),
    sql`insert into app.workspace_memberships (workspace_id, user_id, role) values (${ws}, ${member.id}, 'member')`,
  );
  // Every real add-on on, as installing it would leave it (its permissions come with its migration).
  for (const { manifest: m } of ADDON_SERVER_MODULES)
    await rows(
      admin(),
      sql`insert into app.addon_installations (workspace_id, addon_id, state, installed_version)
          values (${ws}, ${m.id}, 'enabled', ${m.version})`,
    );
  for (const u of [owner, member])
    await run(
      pushDeviceRegister,
      {
        platform: 'ios',
        token: `ExponentPushToken[idea-push-${randomUUID().slice(0, 12)}]`,
        appVersion: '1.0.0',
        deviceName: 'ios',
      },
      u,
    );
  s = testServices();
  await alwaysOpen();
}, 90_000);

afterAll(closeTestDbs);

describe('an urgent idea', () => {
  it('waits for the business to open, then goes to the phones of those who see it, once', async () => {
    await closedNow();
    const ideaId = await keep({ title: 'Answer the Hills before noon', urgent: true });
    await pass();
    // Closed: it waits for the morning, and nothing went.
    const waiting = await pushJob(ideaId);
    expect(waiting?.status).toBe('pending');
    expect(new Date(waiting!.run_at).getTime()).toBeGreaterThan(Date.now() + 60_000);
    expect(await pushesOf(ideaId)).toEqual([]);
    expect((await pushedOf(ideaId))?.pushed).toBe(false);

    await alwaysOpen();
    await pass();
    expect(await pushesOf(ideaId)).toEqual([
      {
        user_ids: sorted(owner.id, member.id),
        title: 'Answer the Hills before noon',
        path: ideasPath(ws, 'socialcontent'),
        subtitle: expect.stringContaining(
          `${findAddon(ADDON_CATALOG, 'socialcontent')!.name}’s AI`,
        ),
      },
    ]);
    expect(await pushedOf(ideaId)).toEqual({
      pushed: true,
      pushed_to: sorted(owner.id, member.id),
    });

    // Once: a second run finds it pushed.
    await rows(
      admin(),
      sql`insert into app.scheduled_jobs (organization_id, workspace_id, kind, run_at, payload, addon_id, addon_generation)
          select ${org}, ${ws}, ${ADDON_AI_JOBS.push}, now(), ${JSON.stringify({ ideaId })}::jsonb, addon_id, generation
          from app.addon_installations where workspace_id = ${ws} and addon_id = 'socialcontent'`,
    );
    await pass();
    expect(await pushesOf(ideaId)).toHaveLength(1);
  });

  it('never one that isn’t urgent', async () => {
    const ideaId = await keep({ title: 'Try a reel this week' });
    await pass();
    expect(await pushJob(ideaId)).toBeUndefined();
    expect(await pushedOf(ideaId)).toEqual({ pushed: false, pushed_to: [] });
  });

  it('never one answered before it went', async () => {
    await closedNow();
    const ideaId = await keep({ title: 'Call the Moores back today', urgent: true });
    await pass();
    await run(addonIdeaNotNow, { workspaceId: ws, ideaId }, owner);
    await alwaysOpen();
    await pass();
    expect((await pushJob(ideaId))?.status).toBe('done');
    expect(await pushesOf(ideaId)).toEqual([]);
    expect((await pushedOf(ideaId))?.pushed).toBe(false);
  });

  it('only to people who see it', async () => {
    const [mine] = await rows<{ id: string }>(
      admin(),
      sql`insert into app.conversations (workspace_id, channel, counterpart, private_to)
          values (${ws}, 'email', 'supplier@example.com', ${member.id}) returning id`,
    );
    const ideaId = await keep({
      title: 'The supplier is waiting on an answer',
      urgent: true,
      sources: { conversations: [mine!.id] },
    });
    await pass();
    expect((await pushesOf(ideaId)).map((p) => p.user_ids)).toEqual([[member.id]]);
    expect((await pushedOf(ideaId))?.pushed_to).toEqual([member.id]);
  });

  it('at most two a day from one add-on to one person; another add-on’s still go', async () => {
    // Earlier pushes were yesterday's.
    await rows(
      admin(),
      sql`update app.addon_ideas set pushed_at = now() - interval '2 days'
          where workspace_id = ${ws} and pushed_at is not null`,
    );
    for (const title of ['Post the storm photos by 5', 'Reply to the comment asking for a quote']) {
      const ideaId = await keep({ title, urgent: true });
      await pass();
      expect((await pushedOf(ideaId))?.pushed_to, title).toEqual(sorted(owner.id, member.id));
    }
    const third = await keep({ title: 'A third today', urgent: true });
    await pass();
    expect(await pushesOf(third)).toEqual([]);
    expect(await pushedOf(third)).toEqual({ pushed: true, pushed_to: [] });

    const other = await keep({ title: 'The flyer for Saturday is due', urgent: true }, 'design');
    await pass();
    expect((await pushedOf(other))?.pushed_to).toContain(owner.id);
  });
});
