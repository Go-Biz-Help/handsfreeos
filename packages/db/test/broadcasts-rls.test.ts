/**
 * Admin → Broadcasts (20261027039900): HandsFreeOS's own messages to the people who use it. Only staff admins see or
 * change broadcasts and who they went to; a person who got one reads its words through `announcement_for_me` alone,
 * and nobody else does. The audience and people functions are the worker's.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { rows, sql } from '../src/client';
import {
  as,
  bootstrapOrganization,
  closeAll,
  createTestUser,
  dbs,
  expectPgError,
  type TestUser,
} from './harness';

let owner: TestUser;
let outsider: TestUser;
let staffAdmin: TestUser;
let agent: TestUser;
let wsId: string;
let broadcastId: string;

beforeAll(async () => {
  [owner, outsider, staffAdmin, agent] = await Promise.all([
    createTestUser('bcrls-owner'),
    createTestUser('bcrls-outsider'),
    createTestUser('bcrls-staff'),
    createTestUser('bcrls-agent'),
  ]);
  await dbs.admin.db.execute(
    sql`insert into platform.staff (user_id, role) values (${staffAdmin.id}, 'admin'), (${agent.id}, 'agent')
        on conflict (user_id) do update set role = excluded.role, status = 'active'`,
  );
  ({ wsId } = await bootstrapOrganization(owner, 'Bcrls Co', 'Bcrls'));
  await bootstrapOrganization(outsider, 'Bcrls Other', 'Bcrls Other');
  const [b] = await rows<{ id: string }>(
    dbs.admin.db,
    sql`insert into platform.broadcasts (kind, send_email, send_app, subject, body, audience_people,
          audience_businesses, audience_workspace_ids, status, send_at)
        values ('news', true, true, 'Hello', 'Words', 'owners', 'picked', array[${wsId}::uuid], 'scheduled', now())
        returning id`,
  );
  broadcastId = b!.id;
  await dbs.admin.db.execute(sql`select private.broadcast_start(${broadcastId})`);
});

afterAll(async () => {
  await dbs.admin.db.execute(sql`delete from platform.broadcasts where id = ${broadcastId}`);
  await closeAll();
});

const seen = (u: TestUser) =>
  as(u)((tx) =>
    rows<{ id: string }>(tx, sql`select id from platform.broadcasts where id = ${broadcastId}`),
  );
const recipientsSeen = (u: TestUser) =>
  as(u)((tx) =>
    rows<{ user_id: string }>(
      tx,
      sql`select user_id from platform.broadcast_recipients where broadcast_id = ${broadcastId}`,
    ),
  );

describe('broadcasts', () => {
  it('are seen by staff admins only', async () => {
    expect(await seen(staffAdmin)).toHaveLength(1);
    expect(await seen(agent)).toHaveLength(0);
    expect(await seen(owner)).toHaveLength(0);
    expect((await recipientsSeen(staffAdmin)).map((r) => r.user_id)).toEqual([owner.id]);
    expect(await recipientsSeen(owner)).toHaveLength(0);
    expect(await recipientsSeen(agent)).toHaveLength(0);
  });

  it('are changed by staff admins only', async () => {
    const changed = await as(owner)((tx) =>
      rows(
        tx,
        sql`update platform.broadcasts set subject = 'Mine' where id = ${broadcastId} returning id`,
      ),
    );
    expect(changed).toHaveLength(0);
    const unsubscribed = await as(owner)((tx) =>
      rows(tx, sql`select * from platform.broadcast_unsubscribes`),
    );
    expect(unsubscribed).toHaveLength(0);
  });

  it('show their words to the people they went to, and nobody else', async () => {
    const mine = await as(owner)((tx) =>
      rows<{ title: string; body: string }>(
        tx,
        sql`select title, body from private.announcement_for_me(${broadcastId})`,
      ),
    );
    expect(mine).toEqual([{ title: '', body: 'Words' }]);
    const theirs = await as(outsider)((tx) =>
      rows(tx, sql`select * from private.announcement_for_me(${broadcastId})`),
    );
    expect(theirs).toHaveLength(0);
  });

  it('keep the worker’s functions to the worker and staff', async () => {
    await expectPgError(() =>
      as(owner)((tx) =>
        rows(tx, sql`select * from private.broadcast_people(array[${owner.id}::uuid])`),
      ),
    );
    await expectPgError(() =>
      as(owner)((tx) =>
        rows(tx, sql`select * from private.broadcast_audience('everyone', 'all', array[]::uuid[])`),
      ),
    );
    await expectPgError(() =>
      as(owner)((tx) =>
        rows(
          tx,
          sql`select * from private.broadcast_audience_count('everyone', 'all', array[]::uuid[])`,
        ),
      ),
    );
    const counted = await as(staffAdmin)((tx) =>
      rows<{ people: number }>(
        tx,
        sql`select * from private.broadcast_audience_count('owners', 'picked', array[${wsId}::uuid])`,
      ),
    );
    expect(Number(counted[0]?.people)).toBe(1);
  });
});
