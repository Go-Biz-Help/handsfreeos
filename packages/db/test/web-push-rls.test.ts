/**
 * 20261027038100: computer pop-ups.
 *   - app.web_push_subscriptions: a person's own browsers only; a browser is live for one person at a time, and
 *     turning pop-ups on where someone else had them takes it over; people turn one off only for themselves; the
 *     worker reads and turns off the browsers of the people in its scope, and no one else's.
 *   - private.web_push_key: nobody reads it directly; the worker keeps it once; anyone signed in gets the public half.
 */
import { createECDH, randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { rows, sql } from '../src/client';
import { workspaceMemberships } from '../src/schema/index';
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

let dale: TestUser;
let marco: TestUser;
let stranger: TestUser;
let A: { ws: string; org: string };
let S: { ws: string; org: string };

const admin$ = dbs.admin.db;
const worker = (b: { ws: string; org: string }) =>
  asService({ workspaceId: b.ws, organizationId: b.org });
const endpoint = () => `https://fcm.googleapis.com/fcm/send/${randomUUID()}`;

beforeAll(async () => {
  [dale, marco, stranger] = await Promise.all([
    createTestUser('popups-dale'),
    createTestUser('popups-marco'),
    createTestUser('popups-stranger'),
  ]);
  const a = await bootstrapOrganization(dale, 'Popups Org', 'Popups A');
  A = { ws: a.wsId, org: a.orgId };
  const s = await bootstrapOrganization(stranger, 'Popups Other', 'Popups S');
  S = { ws: s.wsId, org: s.orgId };
  await admin$
    .insert(workspaceMemberships)
    .values({ workspaceId: A.ws, userId: marco.id, role: 'member' });
});
afterAll(closeAll);

const turnOn = (user: TestUser, at: string) =>
  as(user)((tx) =>
    rows<{ id: string }>(
      tx,
      sql`insert into app.web_push_subscriptions (user_id, endpoint, p256dh, auth)
          values (${user.id}, ${at}, ${createECDH('prime256v1').generateKeys().toString('base64url')},
                  ${randomBytes(16).toString('base64url')})
          returning id`,
    ),
  ).then((r) => r[0]!.id);

describe('app.web_push_subscriptions', () => {
  it('are a person’s own', async () => {
    const id = await turnOn(marco, endpoint());
    const seen = (user: TestUser) =>
      as(user)((tx) =>
        rows(tx, sql`select id from app.web_push_subscriptions where id = ${id}`),
      ).then((r) => r.length);
    expect(await seen(marco)).toBe(1);
    expect(await seen(dale)).toBe(0);
    expect(
      (
        await expectPgError(() =>
          as(dale)((tx) =>
            tx.execute(
              sql`insert into app.web_push_subscriptions (user_id, endpoint, p256dh, auth)
                  values (${marco.id}, ${endpoint()}, ${'a'.repeat(87)}, ${'b'.repeat(22)})`,
            ),
          ),
        )
      ).code,
    ).toBe('42501');
    // Only an https address, and keys of the right shape.
    expect(
      (
        await expectPgError(() =>
          as(marco)((tx) =>
            tx.execute(
              sql`insert into app.web_push_subscriptions (user_id, endpoint, p256dh, auth)
                  values (${marco.id}, 'http://fcm.googleapis.com/x', ${'a'.repeat(87)}, ${'b'.repeat(22)})`,
            ),
          ),
        )
      ).code,
    ).toBe('23514');
  });

  it('pass a browser to whoever turns pop-ups on in it, never to two people at once', async () => {
    const at = endpoint();
    const marcos = await turnOn(marco, at);
    expect((await expectPgError(() => turnOn(stranger, at))).code).toBe('23505');
    const [released] = await as(stranger)((tx) =>
      rows<{ n: number }>(tx, sql`select private.release_web_push_endpoint(${at}) as n`),
    );
    expect(released!.n).toBe(1);
    await turnOn(stranger, at);
    const [old] = await rows<{ reason: string }>(
      admin$,
      sql`select disabled_reason as reason from app.web_push_subscriptions where id = ${marcos}`,
    );
    expect(old!.reason).toBe('replaced');
  });

  it('are turned off by people only for themselves, and by the worker only for its own people', async () => {
    const id = await turnOn(marco, endpoint());
    const e = await expectPgError(() =>
      as(marco)((tx) =>
        tx.execute(
          sql`update app.web_push_subscriptions set disabled_at = now(), disabled_reason = 'gone' where id = ${id}`,
        ),
      ),
    );
    expect({ code: e.code, detail: e.detail }).toEqual({
      code: '42501',
      detail: 'web_push_reason',
    });
    // Another business's worker sees nothing of Marco's.
    const seenBy = (b: { ws: string; org: string }) =>
      worker(b)((tx) =>
        rows(tx, sql`select id from app.web_push_subscriptions where id = ${id}`),
      ).then((r) => r.length);
    expect(await seenBy(S)).toBe(0);
    expect(await seenBy(A)).toBe(1);
    await worker(A)((tx) =>
      tx.execute(
        sql`update app.web_push_subscriptions set disabled_at = now(), disabled_reason = 'gone' where id = ${id}`,
      ),
    );
    const [row] = await rows<{ reason: string }>(
      admin$,
      sql`select disabled_reason as reason from app.web_push_subscriptions where id = ${id}`,
    );
    expect(row!.reason).toBe('gone');
  });
});

describe('private.web_push_key', () => {
  it('is read by nobody directly, kept once by the worker, and its public half is anyone’s', async () => {
    expect(
      (
        await expectPgError(() =>
          as(marco)((tx) => rows(tx, sql`select * from private.web_push_key`)),
        )
      ).code,
    ).toBe('42501');
    await rows(admin$, sql`delete from private.web_push_key`);
    const pub = createECDH('prime256v1').generateKeys().toString('base64url');
    const [kept] = await worker(A)((tx) =>
      rows<{ public_key: string }>(
        tx,
        sql`select public_key from private.keep_web_push_key(${pub}, ${'v1.sealed.' + 'x'.repeat(40)})`,
      ),
    );
    expect(kept!.public_key).toBe(pub);
    // A second worker's key doesn't replace the first.
    const other = createECDH('prime256v1').generateKeys().toString('base64url');
    const [again] = await worker(A)((tx) =>
      rows<{ public_key: string }>(
        tx,
        sql`select public_key from private.keep_web_push_key(${other}, ${'v1.sealed.' + 'y'.repeat(40)})`,
      ),
    );
    expect(again!.public_key).toBe(pub);
    const [got] = await as(marco)((tx) =>
      rows<{ key: string }>(tx, sql`select private.web_push_public_key() as key`),
    );
    expect(got!.key).toBe(pub);
    expect(
      (
        await expectPgError(() =>
          as(marco)((tx) => rows(tx, sql`select * from private.keep_web_push_key('a', 'b')`)),
        )
      ).code,
    ).toBe('42501');
    await rows(admin$, sql`delete from private.web_push_key`);
  });
});
