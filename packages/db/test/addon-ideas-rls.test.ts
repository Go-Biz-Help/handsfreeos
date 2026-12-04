/**
 * Ideas from add-ons' AIs (20261027040700, the add-on teamwork plan, round 2): the read and write rules, asked of the
 * database rather than trusted.
 *   1. Only the worker keeps an idea, and a new one only while its add-on may write in the business.
 *   2. People see one only while they hold its add-on's permission and can see everything it was made from; never
 *      another business's.
 *   3. People answer a new one, as themselves, and change nothing else about it; an answered one stays answered.
 *   4. What add-ons' AIs spend on ideas is counted apart, named by the add-on, inside the day's AI spending.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { rows, sql, type Tx } from '../src/client';
import {
  as,
  asService,
  bootstrapOrganization,
  closeAll,
  createTestUser,
  dbs,
  expectPgError,
  type TestUser,
} from './harness';

let owner: TestUser;
let member: TestUser;
let other: TestUser;
let A: { ws: string; org: string };
let B: { ws: string; org: string };

const code = async (fn: () => Promise<unknown>) => (await expectPgError(fn)).code;

/** An idea of Content Creator's, kept by the admin connection (the worker's own rule is tested below). */
async function idea(ws: string, more: { conversations?: string[]; state?: string } = {}) {
  const [r] = await rows<{ id: string }>(
    dbs.admin.db,
    sql`insert into app.addon_ideas (workspace_id, addon_id, permission, title, words, source_conversation_ids,
          state, answered_at)
        values (${ws}, 'socialcontent', 'socialcontent.use', 'Save the Oak St idea', 'It fits this week.',
          ${`{${(more.conversations ?? []).join(',')}}`}::uuid[], ${more.state ?? 'new'},
          ${more.state && more.state !== 'new' ? sql`now()` : sql`null`})
        returning id`,
  );
  return r!.id;
}

const seen = (u: TestUser, id: string) =>
  as(u)((tx) => rows(tx, sql`select id from app.addon_ideas where id = ${id}`)).then(
    (r) => r.length === 1,
  );

const answer = (u: TestUser, id: string, by: string, state = 'done') =>
  as(u)((tx) =>
    rows(
      tx,
      sql`update app.addon_ideas set state = ${state}, answered_by = ${by}::uuid, answered_at = now()
          where id = ${id} returning id`,
    ),
  );

const install = (ws: string, addonId: string, state: 'enabled' | 'disabled') =>
  rows(
    dbs.admin.db,
    sql`insert into app.addon_installations (workspace_id, addon_id, state, installed_version)
        values (${ws}, ${addonId}, ${state}, '1.0.0')
        on conflict (workspace_id, addon_id) do update set state = excluded.state`,
  );

beforeAll(async () => {
  [owner, member, other] = await Promise.all([
    createTestUser('ideas-rls-owner'),
    createTestUser('ideas-rls-member'),
    createTestUser('ideas-rls-other'),
  ]);
  const a = await bootstrapOrganization(owner, 'Ideas RLS Roofing', 'Ideas RLS Roofing');
  const b = await bootstrapOrganization(other, 'Ideas RLS HVAC', 'Ideas RLS HVAC');
  A = { ws: a.wsId, org: a.orgId };
  B = { ws: b.wsId, org: b.orgId };
  await dbs.admin.db.execute(
    sql`insert into app.workspace_memberships (workspace_id, user_id, role) values (${A.ws}, ${member.id}, 'member')`,
  );
  for (const ws of [A.ws, B.ws]) await install(ws, 'socialcontent', 'enabled');
  await install(A.ws, 'design', 'disabled');
});
afterAll(closeAll);

describe('keeping an idea', () => {
  it('is never a person’s', async () => {
    expect(
      await code(() =>
        as(owner)((tx) =>
          tx.execute(
            sql`insert into app.addon_ideas (workspace_id, addon_id, permission, title, words)
                values (${A.ws}, 'socialcontent', 'socialcontent.use', 'Mine', 'Mine.')`,
          ),
        ),
      ),
    ).toBe('42501');
  });

  it('is the worker’s, in its own business, while the add-on may write there', async () => {
    const worker = asService({ workspaceId: A.ws, organizationId: A.org });
    const keep = (ws: string, addonId: string) =>
      worker((tx) =>
        rows(
          tx,
          sql`insert into app.addon_ideas (workspace_id, addon_id, permission, title, words)
              values (${ws}, ${addonId}, ${`${addonId}.use`}, 'An idea', 'Worth doing.') returning id`,
        ),
      );
    expect(await keep(A.ws, 'socialcontent')).toHaveLength(1);
    expect(await code(() => keep(A.ws, 'design'))).toBe('42501');
    expect(await code(() => keep(B.ws, 'socialcontent'))).toBe('42501');
  });

  it('takes only an add-on’s own permission', async () => {
    expect(
      await code(() =>
        dbs.admin.db.execute(
          sql`insert into app.addon_ideas (workspace_id, addon_id, permission, title, words)
              values (${A.ws}, 'socialcontent', 'records.read', 'An idea', 'Worth doing.')`,
        ),
      ),
    ).toBe('23514');
  });
});

describe('who sees an idea', () => {
  it('the add-on’s people in the business, never another business', async () => {
    const id = await idea(A.ws);
    expect(await seen(owner, id)).toBe(true);
    expect(await seen(member, id)).toBe(true);
    expect(await seen(other, id)).toBe(false);
  });

  it('only those who see everything it was made from', async () => {
    const [mine] = await rows<{ id: string }>(
      dbs.admin.db,
      sql`insert into app.conversations (workspace_id, channel, counterpart, private_to)
          values (${A.ws}, 'email', 'supplier@example.com', ${member.id}) returning id`,
    );
    const id = await idea(A.ws, { conversations: [mine!.id] });
    expect(await seen(member, id)).toBe(true);
    expect(await seen(owner, id)).toBe(false);
  });

  it('nobody while its add-on is off', async () => {
    const id = await idea(A.ws);
    await install(A.ws, 'socialcontent', 'disabled');
    try {
      expect(await seen(owner, id)).toBe(false);
    } finally {
      await install(A.ws, 'socialcontent', 'enabled');
    }
    expect(await seen(owner, id)).toBe(true);
  });
});

describe('answering an idea', () => {
  it('is done as yourself, and nothing else about it changes', async () => {
    const id = await idea(A.ws);
    expect(await code(() => answer(member, id, owner.id))).toBe('42501');
    expect(
      await code(() =>
        as(owner)((tx) =>
          tx.execute(sql`update app.addon_ideas set title = 'Something else' where id = ${id}`),
        ),
      ),
    ).toBe('42501');
    expect(await code(() => answer(owner, id, owner.id, 'new'))).toBe('42501');
    expect(await answer(member, id, member.id, 'not_now')).toHaveLength(1);
  });

  it('once answered, it stays answered', async () => {
    const id = await idea(A.ws, { state: 'done' });
    expect(await answer(owner, id, owner.id, 'not_now')).toHaveLength(0);
  });

  it('not once it has gone unanswered too long', async () => {
    const id = await idea(A.ws);
    await rows(
      dbs.admin.db,
      sql`update app.addon_ideas set expires_at = now() - interval '1 minute' where id = ${id}`,
    );
    expect(await answer(owner, id, owner.id)).toHaveLength(0);
  });
});

describe('what ideas spend', () => {
  const ideasToday = async (tx: Tx, ws: string) => {
    const [r] = await rows<{ cap: string; spent: string }>(
      tx,
      sql`select cap_cents::text as cap, spent_cents::text as spent from private.ai_ideas_spend_today(${ws}::uuid)`,
    );
    return { cap: Number(r!.cap), spent: Number(r!.spent) };
  };

  it('names the add-on', async () => {
    expect(
      await code(() =>
        dbs.admin.db.execute(
          sql`insert into app.ai_usage (workspace_id, source, model, input_tokens) values (${A.ws}, 'ideas', 'claude-sonnet-5', 10)`,
        ),
      ),
    ).toBe('23514');
  });

  it('is counted apart, under its own $1 a day, inside the day’s AI', async () => {
    expect(await as(member)((tx) => ideasToday(tx, A.ws))).toEqual({ cap: 100, spent: 0 });
    await rows(
      dbs.admin.db,
      sql`insert into app.ai_usage (workspace_id, source, addon_id, model, input_tokens, cache_read_tokens)
          values (${A.ws}, 'ideas', 'socialcontent', 'claude-sonnet-5', 100000, 1000000),
                 (${A.ws}, 'knowledge', null, 'claude-sonnet-5', 100000, 1000000)`,
    );
    const ideas = await as(member)((tx) => ideasToday(tx, A.ws));
    expect(ideas.spent).toBeCloseTo(60, 6);
    const [all] = await as(owner)((tx) =>
      rows<{ spent: string }>(
        tx,
        sql`select spent_cents::text as spent from private.ai_spend_today(${A.ws}::uuid)`,
      ),
    );
    expect(Number(all!.spent)).toBeCloseTo(120, 6);
    await rows(
      dbs.admin.db,
      sql`update app.usage_wallets set ai_ideas_daily_cap_cents = 250 where workspace_id = ${A.ws}`,
    );
    expect((await as(owner)((tx) => ideasToday(tx, A.ws))).cap).toBe(250);
  });

  it('is the business’s own, and the worker’s scoped to it', async () => {
    expect(await code(() => as(other)((tx) => ideasToday(tx, A.ws)))).toBe('42501');
    const workerB = asService({ workspaceId: B.ws, organizationId: B.org });
    expect(await code(() => workerB((tx) => ideasToday(tx, A.ws)))).toBe('42501');
    expect((await workerB((tx) => ideasToday(tx, B.ws))).spent).toBe(0);
  });
});
