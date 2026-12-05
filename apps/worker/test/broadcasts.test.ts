/**
 * Sending a broadcast (Admin → Broadcasts, 20261027039900), on the real database with a stand-in mail service:
 * - it goes at its time, under each person's bell once, and by email a batch at a time, from HandsFreeOS's own address
 *   with replies to support, the unsubscribe link and headers on news, and on the Broadcasts stream;
 * - news skips anyone who unsubscribed; an address on our own domain gets no email (only our own inbox would see it);
 *   an address the mail service turns away is marked with why; running again emails nobody twice;
 * - news buzzes only the phones of people who turned HandsFreeOS news on; a notice, every phone;
 * - with no Broadcasts stream it pauses, saying why, after the notifications went;
 * - the link in a news email unsubscribes that person from HandsFreeOS's news;
 * - a test goes to the staff member alone, to their phone too.
 */
import { randomUUID } from 'node:crypto';
import { broadcastSave, broadcastSend, executeCommand, type HumanActor } from '@hfos/core/server';
import { asWorker, rows, sql } from '@hfos/db/client';
import {
  bootstrapOrganization,
  closeTestDbs,
  createTestUser,
  testDbs,
  type TestUser,
} from '@hfos/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  BROADCAST_PAUSED,
  onBroadcastScheduled,
  onBroadcastTest,
  onOwnDomain,
  runBroadcastSend,
} from '../src/broadcasts/send';
import { EmailError, type OutboundEmail, type SentEmail } from '../src/email/transport';
import {
  resolveBroadcastUnsubscribe,
  unsubscribeFromBroadcasts,
  unsubscribeToken,
} from '../src/email/unsubscribe';
import type { HandlerContext } from '../src/handlers/types';
import type { JobContext } from '../src/jobs';
import { testServices, type TestServices } from './helpers';

const admin = () => testDbs().admin.db;
const actor = (u: TestUser): HumanActor => ({
  type: 'human',
  userId: u.id,
  email: u.email,
  claims: u.claims,
});
const meta = () => ({ correlationId: randomUUID(), channel: 'test' as const });

/** A stand-in mail service: keeps what it was given, and turns away the addresses in `refuse`. */
function fakeMail(refuse: ReadonlySet<string> = new Set()) {
  const sent: OutboundEmail[] = [];
  return {
    sent,
    transport: {
      name: 'postmark' as const,
      async send(email: OutboundEmail): Promise<SentEmail> {
        if (email.to.some((a) => refuse.has(a)))
          throw new EmailError('Inactive recipient', '406', true, 422);
        sent.push(email);
        return { providerMessageId: `pm-${sent.length}`, messageIdHeader: email.messageIdHeader };
      },
    },
  };
}

let s: TestServices;
let staff: TestUser;
let ann: TestUser;
let bob: TestUser;
let cid: TestUser;
let wsAnn: string;
let wsBob: string;
let wsCid: string;
const made: string[] = [];

beforeAll(async () => {
  s = testServices();
  [staff, ann, bob, cid] = await Promise.all([
    createTestUser('bc-staff', { fullName: 'Sam Staff' }),
    createTestUser('bc-ann', { fullName: 'Ann Able' }),
    createTestUser('bc-bob', { fullName: 'Bob Baker' }),
    createTestUser('bc-cid', { fullName: 'Cid Cole' }),
  ]);
  await admin().execute(
    sql`insert into platform.staff (user_id, role) values (${staff.id}, 'admin')
        on conflict (user_id) do update set role = 'admin', status = 'active'`,
  );
  ({ wsId: wsAnn } = await bootstrapOrganization(ann, 'Ann Co', 'Ann Co'));
  ({ wsId: wsBob } = await bootstrapOrganization(bob, 'Bob Co', 'Bob Co'));
  ({ wsId: wsCid } = await bootstrapOrganization(cid, 'Cid Co', 'Cid Co'));
  // Bob unsubscribed from HandsFreeOS's news before.
  await admin().execute(
    sql`insert into platform.broadcast_unsubscribes (user_id, source) values (${bob.id}, 'link')
        on conflict do nothing`,
  );
  // Ann, Bob and Sam have a phone on; Cid has none. Only Ann said yes to HandsFreeOS news.
  for (const u of [staff, ann, bob])
    await admin().execute(
      sql`insert into app.push_devices (user_id, platform, expo_push_token, app_version)
          values (${u.id}, 'ios', ${`ExponentPushToken[${randomUUID()}]`}, '1.0.0')`,
    );
  await admin().execute(
    sql`update app.users set settings = jsonb_set(settings, '{push}', '{"news": true}'::jsonb)
        where id = ${ann.id}`,
  );
});

afterAll(async () => {
  if (made.length)
    await admin().execute(
      sql`delete from platform.broadcasts where id in (${sql.join(
        made.map((id) => sql`${id}::uuid`),
        sql`, `,
      )})`,
    );
  await admin().execute(
    sql`delete from platform.broadcast_unsubscribes where user_id in (${ann.id}, ${bob.id}, ${cid.id})`,
  );
  await admin().execute(
    sql`delete from app.notifications where user_id in (${ann.id}, ${bob.id}, ${cid.id}, ${staff.id})`,
  );
  await admin().execute(
    sql`delete from app.push_devices where user_id in (${ann.id}, ${bob.id}, ${staff.id})`,
  );
  await closeTestDbs();
});

/** A broadcast staff wrote and pressed Send on, for these businesses' owners. */
async function sent(over: Record<string, unknown> = {}, workspaceIds = [wsAnn, wsBob, wsCid]) {
  const { output } = await executeCommand(
    testDbs().api.db,
    broadcastSave,
    {
      kind: 'news',
      sendEmail: true,
      sendApp: true,
      subject: 'Reports are here',
      fromName: '',
      title: 'New: reports',
      body: 'We made reports.\n\nSee https://handsfreeos.com/reports',
      buttonLabel: 'Open reports',
      buttonUrl: 'https://app.handsfreeos.com/app',
      audience: { people: 'owners', businesses: 'picked', workspaceIds },
      ...over,
    },
    actor(staff),
    meta(),
  );
  made.push(output.broadcast.id);
  await executeCommand(
    testDbs().api.db,
    broadcastSend,
    { broadcastId: output.broadcast.id },
    actor(staff),
    meta(),
  );
  return output.broadcast.id;
}

const jobCtx = (services: TestServices, broadcastId: string): JobContext =>
  ({
    ...services,
    job: { payload: { broadcastId } },
    scope: {},
    attempt: 1,
    now: Date.now(),
  }) as unknown as JobContext;

/** Runs the job until it's done, as the worker would (a few at most). */
async function runToEnd(services: TestServices, broadcastId: string): Promise<number> {
  let runs = 0;
  for (; runs < 10; runs++) {
    const out = await runBroadcastSend(jobCtx(services, broadcastId));
    if (!out) return runs + 1;
  }
  throw new Error('the broadcast never finished');
}

const recipients = (broadcastId: string) =>
  rows<{ user_id: string; email_status: string; email_error: string | null; notified: boolean }>(
    admin(),
    sql`select user_id, email_status, email_error, notified_at is not null as notified
        from platform.broadcast_recipients where broadcast_id = ${broadcastId}`,
  ).then((r) => new Map(r.map((x) => [x.user_id, x])));

/** The pushes queued for a notification: its kind, and who it's for. */
const queuedPushes = (where: { notificationId?: string; title?: string }) =>
  rows<{ category: string; user_ids: string[] }>(
    admin(),
    sql`select payload->>'category' as category,
          array(select jsonb_array_elements_text(payload->'userIds')) as user_ids
        from app.scheduled_jobs
        where kind = 'push.send'
          and ${
            where.notificationId
              ? sql`payload->>'notificationId' = ${where.notificationId}`
              : sql`payload->>'title' = ${where.title ?? ''}`
          }`,
  );

const statusOf = (broadcastId: string) =>
  rows<{ status: string; paused_reason: string | null }>(
    admin(),
    sql`select status, paused_reason from platform.broadcasts where id = ${broadcastId}`,
  ).then((r) => r[0]!);

describe('sending a broadcast', () => {
  it('puts it under every bell once, emails a batch at a time, skips the unsubscribed and marks a refusal', async () => {
    const id = await sent();
    const mail = fakeMail(new Set([cid.email]));
    const services = { ...s, email: { ...s.email, transport: mail.transport, bulkReady: true } };
    await runToEnd(services, id);

    expect((await statusOf(id)).status).toBe('sent');
    const r = await recipients(id);
    expect(r.size).toBe(3);
    expect(r.get(ann.id)?.email_status).toBe('sent');
    expect(r.get(bob.id)?.email_status).toBe('unsubscribed');
    expect(r.get(cid.id)?.email_status).toBe('failed');
    expect(r.get(cid.id)?.email_error).toMatch(/stopped taking our email/);
    expect([...r.values()].every((x) => x.notified)).toBe(true);

    // The one email that went: HandsFreeOS's own address, replies to support, the Broadcasts stream, the link.
    expect(mail.sent).toHaveLength(1);
    const e = mail.sent[0]!;
    expect(e.to).toEqual([ann.email]);
    expect(e.from).toEqual({ address: `hello@${s.support.mailDomain}`, name: 'HandsFreeOS' });
    expect(e.replyTo).toBe(`support@${s.support.mailDomain}`);
    expect(e.bulk).toBe(true);
    expect(e.subject).toBe('Reports are here');
    expect(e.html).toContain('Hi Ann,');
    expect(e.html).toContain('/u/');
    expect(e.headers?.map((h) => h.name)).toEqual(['List-Unsubscribe', 'List-Unsubscribe-Post']);

    // Under each bell, about no business, opening its page.
    const bells = await rows<{
      user_id: string;
      workspace_id: string | null;
      path: string;
      title: string;
      body: string;
    }>(
      admin(),
      sql`select user_id, workspace_id, path, title, body from app.notifications where push_id = ${id}`,
    );
    expect(bells.map((b) => b.user_id).sort()).toEqual([ann.id, bob.id, cid.id].sort());
    expect(bells.every((b) => b.workspace_id === null)).toBe(true);
    expect(bells[0]!.path).toBe(`/app/announcements/${id}`);
    expect(bells[0]!.title).toBe('New: reports');
    // No notification text of its own: the start of the message, on one line.
    expect(bells[0]!.body).toBe('We made reports. See https://handsfreeos.com/reports');

    // Running it again emails nobody twice and adds no line.
    await runBroadcastSend(jobCtx(services, id));
    expect(mail.sent).toHaveLength(1);
    const again = await rows<{ n: number }>(
      admin(),
      sql`select count(*)::int as n from app.notifications where push_id = ${id}`,
    );
    expect(again[0]!.n).toBe(3);
  });

  it('skips the email to an address on our own domain, which would land in our own inbox, but not the bell', async () => {
    // An account on HandsFreeOS's own domain (an app@ or test account): its copy would come back in as an email from
    // "support" (the owner, 4 Dec 2026: "yes skip").
    const own = await createTestUser('bc-own', {
      fullName: 'App Review',
      email: `bc-own-${randomUUID().slice(0, 8)}@${s.support.mailDomain}`,
    });
    const { wsId: wsOwn } = await bootstrapOrganization(own, 'Own Co', 'Own Co');
    const id = await sent({}, [wsAnn, wsOwn]);
    const mail = fakeMail();
    const services = { ...s, email: { ...s.email, transport: mail.transport, bulkReady: true } };
    await runToEnd(services, id);

    const r = await recipients(id);
    expect(r.get(ann.id)?.email_status).toBe('sent');
    expect(r.get(own.id)?.email_status).toBe('skipped');
    expect(r.get(own.id)?.email_error).toMatch(/own inbox/);
    expect(r.get(own.id)?.notified).toBe(true);
    expect(mail.sent.map((e) => e.to)).toEqual([[ann.email]]);
    await admin().execute(sql`delete from app.notifications where user_id = ${own.id}`);
  });

  it('tells our own domain and its subdomains from everyone else’s', () => {
    expect(onOwnDomain('app@handsfreeos.com', 'handsfreeos.com')).toBe(true);
    expect(onOwnDomain('App@HandsFreeOS.com', 'handsfreeos.com')).toBe(true);
    expect(onOwnDomain('reply@mail.handsfreeos.com', 'handsfreeos.com')).toBe(true);
    expect(onOwnDomain('chris@gobizhelp.com', 'handsfreeos.com')).toBe(false);
    expect(onOwnDomain('me@nothandsfreeos.com', 'handsfreeos.com')).toBe(false);
    expect(onOwnDomain('me@handsfreeos.com.evil.io', 'handsfreeos.com')).toBe(false);
  });

  it('buzzes the phones of people who turned on HandsFreeOS news, and every phone for a notice', async () => {
    const services = {
      ...s,
      email: { ...s.email, transport: fakeMail().transport, bulkReady: true },
    };
    const news = await sent({ notificationText: 'Reports are here. Have a look.' });
    await runToEnd(services, news);
    // Ann said yes to HandsFreeOS news; Bob has a phone but never did; Cid has none.
    expect(await queuedPushes({ notificationId: news })).toEqual([
      { category: 'news', user_ids: [ann.id] },
    ]);
    // The bell and the phone show the notification's own short words, not the email's message.
    const [said] = await rows<{ bell: string; push: string }>(
      admin(),
      sql`select (select body from app.notifications where push_id = ${news} limit 1) as bell,
            (select payload->>'body' from app.scheduled_jobs
              where kind = 'push.send' and payload->>'notificationId' = ${news}) as push`,
    );
    expect(said).toEqual({
      bell: 'Reports are here. Have a look.',
      push: 'Reports are here. Have a look.',
    });

    const notice = await sent({ kind: 'notice', subject: 'We’re down for an hour' });
    await runToEnd(services, notice);
    const pushed = await queuedPushes({ notificationId: notice });
    expect(pushed).toHaveLength(1);
    expect(pushed[0]!.category).toBe('announcement');
    expect([...pushed[0]!.user_ids].sort()).toEqual([ann.id, bob.id].sort());
  });

  it('waits for its time, and starts nobody for a draft taken back', async () => {
    const id = await sent();
    const later = new Date(Date.now() + 3_600_000);
    await admin().execute(
      sql`update platform.broadcasts set send_at = ${later.toISOString()}::timestamptz where id = ${id}`,
    );
    const mail = fakeMail();
    const services = { ...s, email: { ...s.email, transport: mail.transport, bulkReady: true } };
    const out = await runBroadcastSend(jobCtx(services, id));
    expect(out).toEqual({ rescheduleAt: later });
    expect((await recipients(id)).size).toBe(0);
    await admin().execute(
      sql`update platform.broadcasts set status = 'draft', send_at = null where id = ${id}`,
    );
    expect(await runBroadcastSend(jobCtx(services, id))).toBeUndefined();
    expect((await recipients(id)).size).toBe(0);
    expect(mail.sent).toHaveLength(0);
  });

  it('pauses, saying why, when there’s no Broadcasts stream; Send again picks up the emails', async () => {
    const id = await sent({ kind: 'notice' }, [wsAnn, wsBob]);
    const mail = fakeMail();
    const noStream = { ...s, email: { ...s.email, transport: mail.transport, bulkReady: false } };
    await runToEnd(noStream, id);
    expect(await statusOf(id)).toEqual({
      status: 'paused',
      paused_reason: BROADCAST_PAUSED.noStream,
    });
    expect(mail.sent).toHaveLength(0);
    // The notifications went anyway.
    expect([...(await recipients(id)).values()].every((x) => x.notified)).toBe(true);

    await executeCommand(
      testDbs().api.db,
      broadcastSend,
      { broadcastId: id },
      actor(staff),
      meta(),
    );
    const ready = { ...s, email: { ...s.email, transport: mail.transport, bulkReady: true } };
    await runToEnd(ready, id);
    expect((await statusOf(id)).status).toBe('sent');
    // A notice goes to everyone, unsubscribed or not, with no unsubscribe link.
    expect(mail.sent.map((m) => m.to[0]).sort()).toEqual([ann.email, bob.email].sort());
    expect(mail.sent.every((m) => !m.headers)).toBe(true);
    expect(mail.sent[0]!.html).not.toMatch(/unsubscribe/i);
  });

  it('queues the job for its time when Send is pressed', async () => {
    const id = await sent();
    const sendAt = new Date(Date.now() + 86_400_000).toISOString();
    await asWorker(s.db, {}, (tx) =>
      onBroadcastScheduled({
        ...s,
        tx,
        event: { payload: { broadcastId: id, sendAt } },
        scope: {},
        attempt: 1,
        maxAttempts: 5,
      } as unknown as HandlerContext),
    );
    const [job] = await rows<{ kind: string; run_at: Date }>(
      admin(),
      sql`select kind, run_at from app.scheduled_jobs where dedupe_key = ${`broadcast:${id}`}`,
    );
    expect(job?.kind).toBe('broadcasts.send');
    expect(new Date(job!.run_at).toISOString()).toBe(sendAt);
    await admin().execute(
      sql`delete from app.scheduled_jobs where dedupe_key = ${`broadcast:${id}`}`,
    );
  });
});

describe('unsubscribing from HandsFreeOS’s news', () => {
  it('finds the person from the link in their email, and keeps their choice', async () => {
    const id = await sent({}, [wsCid]);
    const mail = fakeMail();
    await runToEnd({ ...s, email: { ...s.email, transport: mail.transport, bulkReady: true } }, id);
    const [row] = await rows<{ id: string }>(
      admin(),
      sql`select id from platform.broadcast_recipients where broadcast_id = ${id} and user_id = ${cid.id}`,
    );
    const token = unsubscribeToken(s.unsubscribeLinks, row!.id);
    const target = await resolveBroadcastUnsubscribe(s.db, s.unsubscribeLinks, token);
    expect(target).toMatchObject({ broadcastId: id, userId: cid.id, unsubscribed: false });
    await unsubscribeFromBroadcasts(s.db, target!, 'link');
    expect(await resolveBroadcastUnsubscribe(s.db, s.unsubscribeLinks, token)).toMatchObject({
      unsubscribed: true,
    });
    // A code that names no broadcast's recipient is nobody.
    expect(
      await resolveBroadcastUnsubscribe(
        s.db,
        s.unsubscribeLinks,
        unsubscribeToken(s.unsubscribeLinks, randomUUID()),
      ),
    ).toBeNull();
  });
});

describe('Send me a test', () => {
  it('goes to the staff member alone, marked as a test', async () => {
    const id = await sent();
    const mail = fakeMail();
    const services = { ...s, email: { ...s.email, transport: mail.transport, bulkReady: false } };
    await asWorker(s.db, {}, (tx) =>
      onBroadcastTest({
        ...services,
        tx,
        event: { payload: { broadcastId: id, userId: staff.id } },
        scope: {},
        attempt: 1,
        maxAttempts: 5,
      } as unknown as HandlerContext),
    );
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0]!.to).toEqual([staff.email]);
    expect(mail.sent[0]!.subject).toBe('[Test] Reports are here');
    // Before the Broadcasts stream is set up, a test may go on the one-to-one stream, so it can be tried first.
    expect(mail.sent[0]!.bulk).toBe(false);
    const bells = await rows<{ title: string }>(
      admin(),
      sql`select title from app.notifications where user_id = ${staff.id} and path = ${`/app/announcements/${id}`}`,
    );
    expect(bells.map((b) => b.title)).toEqual(['[Test] New: reports']);
    // News, but it buzzes their phone: they asked to see it, though their own news switch is off.
    expect(await queuedPushes({ title: '[Test] New: reports' })).toEqual([
      { category: 'announcement', user_ids: [staff.id] },
    ]);
    expect((await recipients(id)).size).toBe(0);
  });
});
