/**
 * Each add-on's own AI (20261027040800, the add-on teamwork plan, round 3): the read and write rules, asked of the
 * database rather than trusted.
 *   1. Only staff who manage add-ons turn an add-on's AI on or hold it; everyone signed in, and the worker, read it.
 *   2. An AI's looks are the worker's alone, in the business it's working in: no person sees or writes one.
 *   3. Deleting an add-on's data deletes its looks with its ideas.
 *   4. Pricing AI use is the worker's, for its own business's rows only.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { rows, sql } from '../src/client';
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
let other: TestUser;
let staffAdmin: TestUser;
let A: { ws: string; org: string };
let B: { ws: string; org: string };

const code = async (fn: () => Promise<unknown>) => (await expectPgError(fn)).code;
/** A made-up add-on id nobody else uses (fixtures start with fx). */
const fresh = () =>
  `fxai${Math.random()
    .toString(36)
    .slice(2, 8)
    .replace(/[^a-z]/g, 'q')}`;

const look = (ws: string, addonId = 'socialcontent') =>
  rows<{ id: string }>(
    dbs.admin.db,
    sql`insert into app.addon_ai_looks (workspace_id, addon_id, why) values (${ws}, ${addonId}, 'morning') returning id`,
  ).then((r) => r[0]!.id);

beforeAll(async () => {
  [owner, other, staffAdmin] = await Promise.all([
    createTestUser('ai-rls-owner'),
    createTestUser('ai-rls-other'),
    createTestUser('ai-rls-staff'),
  ]);
  const a = await bootstrapOrganization(owner, 'AI RLS Roofing', 'AI RLS Roofing');
  const b = await bootstrapOrganization(other, 'AI RLS HVAC', 'AI RLS HVAC');
  A = { ws: a.wsId, org: a.orgId };
  B = { ws: b.wsId, org: b.orgId };
  await rows(
    dbs.admin.db,
    sql`insert into platform.staff (user_id, role, status) values (${staffAdmin.id}, 'admin', 'active')`,
  );
});
afterAll(closeAll);

describe('staff’s switch for an add-on’s AI', () => {
  it('only staff who manage add-ons turn it on; everyone signed in, and the worker, read it', async () => {
    const addon = fresh();
    const turn = (u: TestUser, on: boolean) =>
      as(u)((tx) =>
        rows(
          tx,
          sql`insert into platform.addon_ai_switches (addon_id, ai_on, set_by) values (${addon}, ${on}, ${u.id}::uuid)
              on conflict (addon_id) do update set ai_on = excluded.ai_on`,
        ),
      );
    expect(await code(() => turn(owner, true))).toBe('42501');
    await turn(staffAdmin, true);
    const [seen] = await as(owner)((tx) =>
      rows<{ ai_on: boolean }>(
        tx,
        sql`select ai_on from platform.addon_ai_switches where addon_id = ${addon}`,
      ),
    );
    expect(seen?.ai_on).toBe(true);
    const [worker] = await asService({ workspaceId: A.ws, organizationId: A.org })((tx) =>
      rows<{ ai_on: boolean }>(
        tx,
        sql`select ai_on from platform.addon_ai_switches where addon_id = ${addon}`,
      ),
    );
    expect(worker?.ai_on).toBe(true);
    // Holding it again is staff's too.
    const held = await as(owner)((tx) =>
      rows(
        tx,
        sql`update platform.addon_ai_switches set ai_on = false where addon_id = ${addon} returning 1`,
      ),
    );
    expect(held).toHaveLength(0);
    await rows(dbs.admin.db, sql`delete from platform.addon_ai_switches where addon_id = ${addon}`);
  });
});

describe('an AI’s looks', () => {
  it('are the worker’s, in its own business', async () => {
    const worker = asService({ workspaceId: A.ws, organizationId: A.org });
    const [mine] = await worker((tx) =>
      rows<{ id: string }>(
        tx,
        sql`insert into app.addon_ai_looks (workspace_id, addon_id, why) values (${A.ws}, 'socialcontent', 'event') returning id`,
      ),
    );
    expect(mine?.id).toBeDefined();
    expect(
      await code(() =>
        worker((tx) =>
          tx.execute(
            sql`insert into app.addon_ai_looks (workspace_id, addon_id, why) values (${B.ws}, 'socialcontent', 'event')`,
          ),
        ),
      ),
    ).toBe('42501');
    const theirs = await look(B.ws);
    expect(
      await worker((tx) => rows(tx, sql`select id from app.addon_ai_looks where id = ${theirs}`)),
    ).toHaveLength(0);
  });

  it('are never a person’s to see or write', async () => {
    const id = await look(A.ws);
    expect(
      await code(() =>
        as(owner)((tx) => rows(tx, sql`select id from app.addon_ai_looks where id = ${id}`)),
      ),
    ).toBe('42501');
    expect(
      await code(() =>
        as(owner)((tx) =>
          tx.execute(
            sql`insert into app.addon_ai_looks (workspace_id, addon_id, why) values (${A.ws}, 'socialcontent', 'event')`,
          ),
        ),
      ),
    ).toBe('42501');
  });

  it('keep to how a look can end', async () => {
    expect(
      await code(() =>
        dbs.admin.db.execute(
          sql`insert into app.addon_ai_looks (workspace_id, addon_id, why, state) values (${A.ws}, 'socialcontent', 'event', 'skipped')`,
        ),
      ),
    ).toBe('23514');
    expect(
      await code(() =>
        dbs.admin.db.execute(
          sql`insert into app.addon_ai_looks (workspace_id, addon_id, why, state, finished_at) values (${A.ws}, 'socialcontent', 'event', 'running', now())`,
        ),
      ),
    ).toBe('23514');
  });

  it('go with the add-on’s data', async () => {
    const addon = fresh();
    await rows(
      dbs.admin.db,
      sql`insert into app.addon_installations (workspace_id, addon_id, state, installed_version)
          values (${A.ws}, ${addon}, 'uninstalled', '1.0.0')`,
    );
    const id = await look(A.ws, addon);
    await rows(
      dbs.admin.db,
      sql`update app.addon_installations set state = 'purging' where workspace_id = ${A.ws} and addon_id = ${addon}`,
    );
    expect(
      await rows(dbs.admin.db, sql`select id from app.addon_ai_looks where id = ${id}`),
    ).toHaveLength(0);
  });
});

describe('pricing AI use', () => {
  it('is the worker’s, for its own business’s rows', async () => {
    const [mine] = await rows<{ id: string }>(
      dbs.admin.db,
      sql`insert into app.ai_usage (workspace_id, source, addon_id, model, input_tokens, output_tokens)
          values (${A.ws}, 'ideas', 'socialcontent', 'claude-sonnet-5', 1000000, 0) returning id`,
    );
    const [theirs] = await rows<{ id: string }>(
      dbs.admin.db,
      sql`insert into app.ai_usage (workspace_id, source, addon_id, model, input_tokens, output_tokens)
          values (${B.ws}, 'ideas', 'socialcontent', 'claude-sonnet-5', 1000000, 0) returning id`,
    );
    const price = (ids: string[]) =>
      asService({ workspaceId: A.ws, organizationId: A.org })((tx) =>
        rows<{ cents: string }>(
          tx,
          sql`select private.ai_usage_cents(${`{${ids.join(',')}}`}::uuid[])::text as cents`,
        ),
      ).then((r) => Number(r[0]!.cents));
    const one = await price([mine!.id]);
    expect(one).toBeGreaterThan(0);
    // Another business's row adds nothing.
    expect(await price([mine!.id, theirs!.id])).toBe(one);
    expect(
      await code(() =>
        as(owner)((tx) => rows(tx, sql`select private.ai_usage_cents(${`{${mine!.id}}`}::uuid[])`)),
      ),
    ).toBe('42501');
  });
});
