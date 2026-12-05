/**
 * Sending a broadcast (Admin → Broadcasts, 20261027039900): HandsFreeOS's email and notification to the people who
 * use it. Staff admins write it and press Send (core's `platform.broadcast.send`); this does the rest.
 *
 * - **When.** `platform.broadcast_scheduled` queues `broadcasts.send` for its time (one job per broadcast). The job
 *   reads the broadcast again when it runs: back to a draft (Don't send yet) does nothing; a later time waits.
 * - **Who, once.** As it starts, `private.broadcast_start` writes down everyone its audience names right then
 *   (platform.broadcast_recipients). A retried job, or Send again after a pause, adds nobody.
 * - **Under the bell, once.** One line per person (`private.keep_push_notification`, about no business, so it shows
 *   in every business's bell), its push id the broadcast's own, so doing it again changes nothing. Its words are the
 *   broadcast's short notification text, else the start of the message cut to fit (`broadcastNotificationBody`). An
 *   important notice also goes to every phone they have on (`queueBroadcastPush`); news only to the phones of people
 *   who turned HandsFreeOS news on (the `news` switch, off until they say yes: the owner, 4 Dec 2026).
 * - **Email, a batch at a time,** on Postmark's Broadcasts stream (bulk mail never goes on the one-to-one stream).
 *   Each person is written down as sending before their email goes and as sent after, so a try that stops partway
 *   never emails anyone twice. News skips anyone who unsubscribed, and carries the unsubscribe link and the
 *   `List-Unsubscribe` header; a notice goes to everyone. A deleted account is skipped, and so is an address on our
 *   own mail domain (`onOwnDomain`), whose copy would only land in HandsFreeOS's own inbox. Postmark turning one
 *   address away marks that one; Postmark not answering tries the batch again later.
 * - **Paused,** saying why, when the email can't go at all (no Broadcasts stream yet): the notifications went, and
 *   Send again picks up the emails where they stopped.
 *
 * `platform.broadcast_test_requested` sends the same email and notification to the staff member alone, to their
 * phones too, news or not, so they see how it looks.
 */
import { randomUUID } from 'node:crypto';
import {
  announcementPath,
  BROADCAST_FROM_LOCAL,
  broadcastCollapseId,
  broadcastEmail,
  broadcastNotificationBody,
  broadcastNotificationTitle,
  broadcastTestCollapseId,
  BROADCAST_WORDS,
  scheduleJob,
  type BroadcastKind,
} from '@hfos/core/server';
import { asWorker, rows, sql, type Tx } from '@hfos/db/client';
import type { SQL } from 'drizzle-orm';
import { isPermanentEmailError, type OutboundEmail } from '../email/transport';
import {
  oneClickUrl,
  unsubscribePageUrl,
  unsubscribeToken,
  type UnsubscribeLinks,
} from '../email/unsubscribe';
import type { EventHandler } from '../handlers/types';
import type { JobContext, JobHandler, JobMap } from '../jobs';
import { errorMessage } from '../outbox';
import { queueBroadcastPush } from '../push/queue';
import type { WorkerServices } from '../services';

export const BROADCAST_JOBS = {
  /** One per broadcast, at its time: starts it, puts it under the bells, and emails a batch each run. */
  send: 'broadcasts.send',
} as const;

const jobKey = (broadcastId: string) => `broadcast:${broadcastId}`;

/** Emails sent in one run of the job; the next batch is the job again, a second later. */
export const BROADCAST_EMAIL_BATCH = 50;

/** The words under each person's bell, after the title: who it's from. */
const FROM_LINE = 'HandsFreeOS';

type BroadcastRow = {
  id: string;
  kind: BroadcastKind;
  send_email: boolean;
  send_app: boolean;
  subject: string;
  from_name: string;
  title: string;
  notification_text: string;
  body: string;
  button_label: string;
  button_url: string;
  status: string;
  send_at: Date | string | null;
  started_at: Date | string | null;
  app_done_at: Date | string | null;
};

async function broadcastRow(tx: Tx, id: string): Promise<BroadcastRow | null> {
  const [b] = await rows<BroadcastRow>(
    tx,
    sql`select id, kind, send_email, send_app, subject, from_name, title, notification_text, body, button_label,
          button_url, status, send_at, started_at, app_done_at
        from platform.broadcasts where id = ${id}`,
  );
  return b ?? null;
}

type Person = {
  user_id: string;
  email: string | null;
  first_name: string;
  unsubscribed: boolean;
};

async function peopleOf(tx: Tx, userIds: readonly string[]): Promise<Map<string, Person>> {
  if (userIds.length === 0) return new Map();
  const found = await rows<Person>(
    tx,
    sql`select user_id, email, first_name, unsubscribed from private.broadcast_people(array[${sql.join(
      userIds.map((id) => sql`${id}::uuid`),
      sql`, `,
    )}]::uuid[])`,
  );
  return new Map(found.map((p) => [p.user_id, p]));
}

type MailContext = Pick<WorkerServices, 'email' | 'support' | 'webUrl' | 'unsubscribeLinks'>;

/** The email for one person, ready for the mail service. */
export function broadcastOutbound(
  ctx: MailContext,
  b: BroadcastRow,
  person: { email: string; first_name: string },
  opts: { recipientId: string | null; test: boolean },
): OutboundEmail {
  const links: UnsubscribeLinks = ctx.unsubscribeLinks;
  // A test's link has a code that names nobody: the page says it doesn't work, which is all a test needs to show.
  const token =
    b.kind === 'news' ? unsubscribeToken(links, opts.recipientId ?? randomUUID()) : null;
  const mail = broadcastEmail({
    kind: b.kind,
    subject: b.subject,
    body: b.body,
    buttonLabel: b.button_label,
    buttonUrl: b.button_url,
    firstName: person.first_name,
    unsubscribeUrl: token ? unsubscribePageUrl(ctx.webUrl, token) : null,
    test: opts.test,
  });
  const domain = ctx.support.mailDomain;
  const support = ctx.support.addresses[0] ?? 'support';
  return {
    from: { address: `${BROADCAST_FROM_LOCAL}@${domain}`, name: b.from_name || FROM_LINE },
    to: [person.email],
    cc: [],
    replyTo: `${support}@${domain}`,
    subject: mail.subject,
    text: mail.text,
    html: mail.html,
    messageIdHeader: `<broadcast-${opts.recipientId ?? randomUUID()}@${domain}>`,
    inReplyTo: null,
    references: [],
    attachments: [],
    metadata: { broadcastId: b.id, ...(opts.recipientId ? { recipientId: opts.recipientId } : {}) },
    ...(token && opts.recipientId
      ? {
          headers: [
            { name: 'List-Unsubscribe', value: `<${oneClickUrl(links, token)}>` },
            { name: 'List-Unsubscribe-Post', value: 'List-Unsubscribe=One-Click' },
          ],
        }
      : {}),
    // Bulk mail goes on the Broadcasts stream. A test to one staff member may go on the one-to-one stream until the
    // Broadcasts stream is set up, so it can be tried first.
    bulk: !opts.test || ctx.email.bulkReady,
  };
}

/**
 * An address on HandsFreeOS's own mail domain, or a subdomain of it (an app@ or test account): its copy would land in
 * HandsFreeOS's own inbox as a new email from "support", so it is skipped. Their notification still goes.
 */
export function onOwnDomain(address: string, ownDomain: string): boolean {
  const domain = address
    .slice(address.lastIndexOf('@') + 1)
    .trim()
    .toLowerCase();
  const own = ownDomain.trim().toLowerCase();
  return own !== '' && (domain === own || domain.endsWith(`.${own}`));
}

/** Why a person's email didn't go, as the page says it. */
function failedWords(e: unknown): string {
  const code = (e as { code?: string }).code;
  if (code === '406')
    return 'This address stopped taking our email before (a bounce or a spam report), so the mail service won’t send to it.';
  if (code === '300') return 'The mail service says this address isn’t a real one.';
  return `The mail service turned it away: ${errorMessage(e).slice(0, 300)}`;
}

/**
 * Puts the broadcast under everyone's bell, and queues the push to their phones: a notice to every phone, news only to
 * the people who turned HandsFreeOS news on. Done once.
 */
async function putUnderBells(ctx: JobContext, b: BroadcastRow): Promise<void> {
  await asWorker(ctx.db, {}, async (tx) => {
    const found = await rows<{ user_id: string }>(
      tx,
      sql`select user_id from platform.broadcast_recipients where broadcast_id = ${b.id} order by user_id`,
    );
    const userIds = found.map((r) => r.user_id);
    const sentAt = new Date(b.started_at ?? Date.now()).toISOString();
    const title = broadcastNotificationTitle(b);
    const body = broadcastNotificationBody({ notificationText: b.notification_text, body: b.body });
    const path = announcementPath(b.id);
    if (userIds.length > 0) {
      await tx.execute(
        sql`select private.keep_push_notification(
              array[${sql.join(
                userIds.map((id) => sql`${id}::uuid`),
                sql`, `,
              )}]::uuid[],
              null::uuid, ${b.id}::uuid, ${broadcastCollapseId(b.id)}, 'announcement',
              ${title}, ${FROM_LINE}, ${body}, ${path}, '{}'::jsonb, ${sentAt}::timestamptz)`,
      );
      await tx.execute(
        sql`update platform.broadcast_recipients set notified_at = now()
            where broadcast_id = ${b.id} and notified_at is null`,
      );
      await queueBroadcastPush(tx, {
        category: b.kind === 'notice' ? 'announcement' : 'news',
        key: `broadcast:${b.id}`,
        notificationId: b.id,
        userIds,
        title,
        about: FROM_LINE,
        body,
        path,
        collapseId: broadcastCollapseId(b.id),
      });
    }
    await tx.execute(sql`update platform.broadcasts set app_done_at = now() where id = ${b.id}`);
  });
}

/** Emails the next batch. Answers whether there may be more to send. */
async function emailBatch(ctx: JobContext, b: BroadcastRow): Promise<boolean> {
  const batch = await asWorker(ctx.db, {}, async (tx) => {
    // A try that stopped while an email was going: it may have gone, so it counts as sent and never goes twice.
    await tx.execute(
      sql`update platform.broadcast_recipients set email_status = 'sent', emailed_at = coalesce(emailed_at, now())
          where broadcast_id = ${b.id} and email_status = 'sending'`,
    );
    return rows<{ id: string; user_id: string }>(
      tx,
      sql`select id, user_id from platform.broadcast_recipients
          where broadcast_id = ${b.id} and email_status = 'waiting'
          order by id limit ${BROADCAST_EMAIL_BATCH}`,
    );
  });
  if (batch.length === 0) return false;
  const people = await asWorker(ctx.db, {}, (tx) =>
    peopleOf(
      tx,
      batch.map((r) => r.user_id),
    ),
  );
  const mark = (id: string, set: SQL) =>
    asWorker(ctx.db, {}, (tx) =>
      tx.execute(sql`update platform.broadcast_recipients set ${set} where id = ${id}`),
    );
  for (const r of batch) {
    const person = people.get(r.user_id);
    if (!person?.email) {
      await mark(
        r.id,
        sql`email_status = 'skipped', email_error = ${BROADCAST_WORDS.skippedDeleted}`,
      );
      continue;
    }
    if (onOwnDomain(person.email, ctx.support.mailDomain)) {
      await mark(
        r.id,
        sql`email_status = 'skipped', email_error = ${BROADCAST_WORDS.skippedOwnAddress(ctx.support.mailDomain)}`,
      );
      continue;
    }
    if (b.kind === 'news' && person.unsubscribed) {
      await mark(r.id, sql`email_status = 'unsubscribed'`);
      continue;
    }
    await mark(r.id, sql`email_status = 'sending'`);
    try {
      const sent = await ctx.email.transport.send(
        broadcastOutbound(
          ctx,
          b,
          { email: person.email, first_name: person.first_name },
          {
            recipientId: r.id,
            test: false,
          },
        ),
      );
      await mark(
        r.id,
        sql`email_status = 'sent', emailed_at = now(), provider_message_id = ${sent.providerMessageId}`,
      );
    } catch (e) {
      if (!isPermanentEmailError(e)) {
        // It didn't go: back in line, and the job tries again later.
        await mark(r.id, sql`email_status = 'waiting'`);
        throw e;
      }
      await mark(r.id, sql`email_status = 'failed', email_error = ${failedWords(e)}`);
    }
  }
  return batch.length === BROADCAST_EMAIL_BATCH;
}

export const runBroadcastSend: JobHandler = async (ctx) => {
  const id = String((ctx.job.payload as { broadcastId?: unknown }).broadcastId ?? '');
  if (!/^[0-9a-f-]{36}$/.test(id)) return;
  let b = await asWorker(ctx.db, {}, (tx) => broadcastRow(tx, id));
  if (!b) return;
  if (b.status === 'scheduled') {
    const at = b.send_at ? new Date(b.send_at).getTime() : 0;
    if (at > ctx.now + 1_000) return { rescheduleAt: new Date(at) };
    await asWorker(ctx.db, {}, (tx) =>
      tx.execute(sql`select private.broadcast_start(${id}::uuid)`),
    );
    b = await asWorker(ctx.db, {}, (tx) => broadcastRow(tx, id));
    if (!b) return;
  }
  if (b.status !== 'sending') return;
  if (b.send_app && !b.app_done_at) await putUnderBells(ctx, b);
  if (b.send_email) {
    if (!ctx.email.bulkReady) {
      await asWorker(ctx.db, {}, (tx) =>
        tx.execute(
          sql`update platform.broadcasts set status = 'paused', paused_reason = ${BROADCAST_PAUSED.noStream}
              where id = ${id} and status = 'sending'`,
        ),
      );
      ctx.log.warn({ broadcastId: id }, 'a broadcast paused: no Broadcasts stream for its email');
      return;
    }
    if (await emailBatch(ctx, b)) return { rescheduleAt: new Date(Date.now() + 1_000) };
    // Something may still be waiting if the batch was exactly full: look once more before calling it sent.
    const [left] = await asWorker(ctx.db, {}, (tx) =>
      rows<{ n: string | number }>(
        tx,
        sql`select count(*) as n from platform.broadcast_recipients
            where broadcast_id = ${id} and email_status in ('waiting', 'sending')`,
      ),
    );
    if (Number(left?.n ?? 0) > 0) return { rescheduleAt: new Date(Date.now() + 1_000) };
  }
  await asWorker(ctx.db, {}, (tx) =>
    tx.execute(
      sql`update platform.broadcasts set status = 'sent', finished_at = now()
          where id = ${id} and status = 'sending'`,
    ),
  );
  ctx.log.info({ broadcastId: id }, 'broadcast sent');
};

/** Why a broadcast paused, as Admin → Broadcasts says it. */
export const BROADCAST_PAUSED = {
  noStream:
    'The emails can’t go yet: the mail service’s Broadcasts stream isn’t set up (Postmark Part L in the operations guide). The notifications went. Press Send again once it’s set up.',
} as const;

/** Send pressed (now or for later): the job, at its time. A sooner time moves a waiting job up. */
export const onBroadcastScheduled: EventHandler = async (ctx) => {
  const { broadcastId, sendAt } = ctx.event.payload as { broadcastId?: string; sendAt?: string };
  if (!broadcastId) return;
  await scheduleJob(
    ctx.tx,
    {
      kind: BROADCAST_JOBS.send,
      dedupeKey: jobKey(broadcastId),
      runAt: sendAt ? new Date(sendAt) : new Date(),
      payload: { broadcastId },
      workspaceId: null,
      organizationId: null,
    },
    { pullEarlier: true },
  );
};

/** Send me a test: the email and the notification to the staff member alone, as everyone will get them. */
export const onBroadcastTest: EventHandler = async (ctx) => {
  const { broadcastId, userId } = ctx.event.payload as { broadcastId?: string; userId?: string };
  if (!broadcastId || !userId) return;
  const b = await broadcastRow(ctx.tx, broadcastId);
  if (!b) return;
  const person = (await peopleOf(ctx.tx, [userId])).get(userId);
  if (!person?.email) return;
  if (b.send_app) {
    const title = broadcastNotificationTitle(b);
    const body = broadcastNotificationBody({ notificationText: b.notification_text, body: b.body });
    const path = announcementPath(b.id);
    // Its own line under the tester's bell, new each test: the real one still arrives new.
    const pushId = randomUUID();
    await ctx.tx.execute(
      sql`select private.keep_push_notification(array[${userId}::uuid], null::uuid, ${pushId}::uuid,
            ${broadcastTestCollapseId(b.id)}, 'announcement', ${`[Test] ${title}`}, ${FROM_LINE}, ${body},
            ${path}, '{}'::jsonb, now())`,
    );
    // To their phones as a notice, news too: they asked to see it, whatever their own news switch says.
    await queueBroadcastPush(ctx.tx, {
      category: 'announcement',
      key: `broadcast-test:${b.id}:${pushId}`,
      notificationId: pushId,
      userIds: [userId],
      title: `[Test] ${title}`,
      about: FROM_LINE,
      body,
      path,
      collapseId: broadcastTestCollapseId(b.id),
    });
  }
  if (b.send_email) {
    try {
      await ctx.email.transport.send(
        broadcastOutbound(
          ctx,
          b,
          { email: person.email, first_name: person.first_name },
          {
            recipientId: null,
            test: true,
          },
        ),
      );
    } catch (e) {
      if (!isPermanentEmailError(e)) throw e;
      ctx.log.warn({ broadcastId, err: errorMessage(e) }, 'a broadcast test email was turned away');
    }
  }
};

export const broadcastHandlers = {
  'platform.broadcast_scheduled': [onBroadcastScheduled],
  'platform.broadcast_test_requested': [onBroadcastTest],
};

export const broadcastJobs: JobMap = {
  [BROADCAST_JOBS.send]: runBroadcastSend,
};
