/**
 * Computer pop-ups (the owner, 29 Nov 2026: "All 4, plus computer pop-ups"; 20261027038100), on the real database
 * with the stand-in senders:
 * - a browser turned on gets a business's pushes as pop-ups, beside the phones, under the same switches, and each
 *   is kept under the bell even for someone with no phone;
 * - never twice, a browser its push service no longer knows is turned off, and one turned off gets nothing;
 * - a browser is live for one person: turning pop-ups on where someone else had them takes it over;
 * - only a push service's address is taken, and the public key comes from the worker's own.
 */
import { createECDH, randomBytes, randomUUID } from 'node:crypto';
import {
  executeCommand,
  executeQuery,
  taskCreate,
  userUpdateProfile,
  webPushKey,
  webPushList,
  webPushSubscribe,
  webPushUnsubscribe,
  type CommandDef,
  type HumanActor,
} from '@hfos/core/server';
import { rows, sql } from '@hfos/db/client';
import { closeTestDbs, type TestUser } from '@hfos/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ensureWebPushKey, type FakeWebPushSent } from '../src/push/index';
import { forgetWebPushKey } from '../src/push/web';
import { attentionWorld, type AttentionWorld } from './attention-world';
import { admin, api, drain, run } from './booking-world';

const actorOf = (u: TestUser): HumanActor => ({
  type: 'human',
  userId: u.id,
  email: u.email,
  claims: u.claims,
});
const meta = () => ({ correlationId: randomUUID(), channel: 'test' as const });
const as = <T = unknown>(u: TestUser, cmd: CommandDef, input: unknown): Promise<T> =>
  executeCommand(api(), cmd, input, actorOf(u), meta()).then((r) => r.output as T);

let w: AttentionWorld;

/** A browser's sign-up as its push service would give it. */
const browser = (label: string) => ({
  endpoint: `https://fcm.googleapis.com/fcm/send/${label}-${randomUUID()}`,
  keys: {
    p256dh: createECDH('prime256v1').generateKeys().toString('base64url'),
    auth: randomBytes(16).toString('base64url'),
  },
});

const sent = (): readonly FakeWebPushSent[] => w.s.push.webFake!.sent;
const popupsTo = (endpoint: string, from = 0) =>
  sent()
    .slice(from)
    .filter((s) => s.target.endpoint === endpoint);

const giveMarcoATask = async (title: string) => {
  await run(w, taskCreate, {
    workspaceId: w.workspaceId,
    title,
    assigneeUserId: w.member.id,
  });
  await drain(w);
};

const rowOf = async (endpoint: string, userId: string) =>
  (
    await rows<{ disabled_reason: string | null; device_name: string | null }>(
      admin(),
      sql`select disabled_reason, device_name from app.web_push_subscriptions
          where endpoint = ${endpoint} and user_id = ${userId}`,
    )
  )[0];

beforeAll(async () => {
  w = await attentionWorld('popups');
});
afterAll(async () => {
  await w?.app.close();
  await closeTestDbs();
});

describe('computer pop-ups', () => {
  it('pops up a business’s push on the computer, and keeps it under the bell with no phone', async () => {
    const marco = browser('marco');
    const on = await as<{ created: boolean }>(w.member, webPushSubscribe, {
      ...marco,
      deviceName: 'Chrome on Mac',
    });
    expect(on.created).toBe(true);
    // Settings → Account (and the Assistant) can say which computers get them.
    const listed = (await executeQuery(api(), webPushList, {}, actorOf(w.member), meta())) as {
      computers: { deviceName: string | null }[];
    };
    expect(listed.computers.map((c) => c.deviceName)).toContain('Chrome on Mac');
    const from = sent().length;
    await giveMarcoATask('Call the Hendersons back');
    const [popup] = popupsTo(marco.endpoint, from);
    expect(popup).toBeDefined();
    expect(popup!.popup).toMatchObject({
      v: 1,
      category: 'assigned',
      workspaceId: w.workspaceId,
      path: expect.stringMatching(new RegExp(`^/app/w/${w.workspaceId}/`)),
      quiet: false,
    });
    expect(String(popup!.popup['body'])).toContain('Call the Hendersons back');
    expect(popup!.target.p256dh).toBe(marco.keys.p256dh);
    expect(popup!.opts.ttl).toBeGreaterThan(0);
    // Marco has no phone here: the bell still has it, because his computer was handed it.
    const kept = await rows<{ n: number }>(
      admin(),
      sql`select count(*)::int as n from app.notifications
          where user_id = ${w.member.id} and workspace_id = ${w.workspaceId}
            and push_id = ${String(popup!.popup['notificationId'])}::uuid`,
    );
    expect(kept[0]!.n).toBe(1);
    // Signing up again (each visit) refreshes it; the name stays when it isn't sent.
    expect((await as<{ created: boolean }>(w.member, webPushSubscribe, marco)).created).toBe(false);
    expect((await rowOf(marco.endpoint, w.member.id))?.device_name).toBe('Chrome on Mac');
  });

  it('never pops up twice, and follows the push switches', async () => {
    const marco = browser('marco-switch');
    await as(w.member, webPushSubscribe, marco);
    const from = sent().length;
    await giveMarcoATask('Order filters');
    expect(popupsTo(marco.endpoint, from)).toHaveLength(1);
    // The same push job run again sends nothing new.
    await rows(
      admin(),
      sql`update app.scheduled_jobs set status = 'pending', run_at = now(), finished_at = null
          where workspace_id = ${w.workspaceId} and kind = 'push.send'
            and payload ->> 'category' = 'assigned' and payload ->> 'body' like '%Order filters%'
            and status = 'done'`,
    );
    await drain(w);
    expect(popupsTo(marco.endpoint, from)).toHaveLength(1);
    // Assigned to you turned off: no pop-up either.
    await as(w.member, userUpdateProfile, { settings: { push: { assigned: false } } });
    const later = sent().length;
    await giveMarcoATask('Check the condenser');
    expect(popupsTo(marco.endpoint, later)).toHaveLength(0);
    await as(w.member, userUpdateProfile, { settings: { push: {} } });
    await as(w.member, webPushUnsubscribe, { endpoint: marco.endpoint });
  });

  it('turns off a browser its push service no longer knows, and one the person turned off', async () => {
    const gone = browser('gone');
    await as(w.member, webPushSubscribe, gone);
    await giveMarcoATask('Swap the thermostat');
    expect((await rowOf(gone.endpoint, w.member.id))?.disabled_reason).toBe('gone');

    const marco = browser('marco-off');
    await as(w.member, webPushSubscribe, marco);
    const off = await as<{ changed: boolean }>(w.member, webPushUnsubscribe, {
      endpoint: marco.endpoint,
    });
    expect(off.changed).toBe(true);
    expect((await rowOf(marco.endpoint, w.member.id))?.disabled_reason).toBe('person');
    const from = sent().length;
    await giveMarcoATask('Quote the duct work');
    expect(popupsTo(marco.endpoint, from)).toHaveLength(0);
    // Already off: nothing changes.
    expect(
      (await as<{ changed: boolean }>(w.member, webPushUnsubscribe, { endpoint: marco.endpoint }))
        .changed,
    ).toBe(false);
  });

  it('hands a browser to whoever turns pop-ups on in it last', async () => {
    const shared = browser('shared');
    await as(w.member, webPushSubscribe, shared);
    await as(w.owner, webPushSubscribe, shared);
    expect((await rowOf(shared.endpoint, w.member.id))?.disabled_reason).toBe('replaced');
    expect((await rowOf(shared.endpoint, w.owner.id))?.disabled_reason).toBeNull();
    const from = sent().length;
    await giveMarcoATask('Call the supplier');
    expect(popupsTo(shared.endpoint, from)).toHaveLength(0);
    await as(w.owner, webPushUnsubscribe, { endpoint: shared.endpoint, reason: 'signed_out' });
    expect((await rowOf(shared.endpoint, w.owner.id))?.disabled_reason).toBe('signed_out');
  });

  it('takes only a push service’s address', async () => {
    for (const endpoint of [
      'https://evil.example.com/fcm/send/x',
      'http://fcm.googleapis.com/fcm/send/x',
      'https://169.254.169.254/latest/meta-data',
    ])
      await expect(
        as(w.member, webPushSubscribe, { ...browser('x'), endpoint }),
      ).rejects.toMatchObject({ code: 'validation' });
  });

  it('gives a browser the worker’s public key, made once and kept', async () => {
    // Each test world seals with its own key: start from none, as a new database would.
    await rows(admin(), sql`delete from private.web_push_key`);
    forgetWebPushKey();
    const made = await ensureWebPushKey(w.s.db, w.s.sealer);
    expect(made?.publicKey).toMatch(/^[A-Za-z0-9_-]{87}$/);
    forgetWebPushKey();
    // A second start reads the same key back, however its own seal differs.
    expect((await ensureWebPushKey(w.s.db, w.s.sealer))?.publicKey).toBe(made!.publicKey);
    const got = await executeQuery(api(), webPushKey, {}, actorOf(w.member), meta());
    expect(got).toEqual({ publicKey: made!.publicKey });
    // The private half never sits in the database in the clear.
    const [kept] = await rows<{ sealed: string }>(
      admin(),
      sql`select private_key_sealed as sealed from private.web_push_key`,
    );
    expect(kept!.sealed).not.toContain(made!.privateKey);
  });
});
