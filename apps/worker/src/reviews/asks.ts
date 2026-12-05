/**
 * Asking customers for a review on their own (HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md, part 2).
 *
 * After a moment the business picked (a job marked done, an invoice paid, an order done, a deal won), each customer
 * it was for gets an ask armed for later (`review_ask.arm`, which holds the rules: asking on, that moment on, not
 * asked in 90 days, not already reviewed). When it's due, it goes like a reminder (booking/deliver.ts): a text when
 * they've agreed to texts and texting is ready, else an email; quiet hours wait; STOP is never overridden; a fixed
 * clientId sends it once. Three days later, someone who hasn't opened it gets one reminder, when that's on.
 *
 * The link is their personal one to the business's review page, /r/<site>/<public_ref><code>, where Google is offered
 * to everyone whatever stars they pick (the owner's pick, 2026-12-04).
 */
import {
  executeCommandIn,
  loadReviewAskSettings,
  REVIEW_ASK_REMINDER_DAYS,
  reviewAskArm,
  reviewAskEmail,
  reviewAskRecord,
  reviewAskText,
  scheduleJob,
  workspaceMessaging,
  type ReviewAskMomentName,
} from '@hfos/core/server';
import { asWorker, rows, sql, type Tx } from '@hfos/db/client';
import { reviewAskToken } from '../booking/links';
import {
  clientIdFor,
  quietEndAt,
  reachOf,
  sendEmail,
  sendText,
  wasSent,
  type Sent,
} from '../booking/deliver';
import { STOP_WORDING } from '../booking/messages';
import type { EventHandler } from '../handlers/types';
import { linksOn, publicOrigin } from '../hosting/origin';
import type { JobContext, JobHandler } from '../jobs';
import { systemActor, tenantOf, workerMeta, type TenantScope } from '../services';

export const REVIEW_ASK_SEND_JOB = 'review_ask.send';
export const REVIEW_ASK_REMIND_JOB = 'review_ask.remind';
const DAY_MS = 86_400_000;
/** A little past the end of quiet hours, so a text never lands on the stroke of it. */
const QUIET_GRACE_MS = 5 * 60_000;

const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);

// ---------- arming one after a moment ----------

/** Arms an ask for each customer, through the command that holds the rules. */
async function arm(
  ctx: Parameters<EventHandler>[0],
  moment: ReviewAskMomentName,
  sourceId: string,
  personIds: readonly (string | null)[],
): Promise<void> {
  const scope = tenantOf(ctx.scope);
  for (const personId of new Set(personIds.filter((p): p is string => !!p)))
    await executeCommandIn(
      ctx.tx,
      reviewAskArm,
      {
        workspaceId: scope.workspaceId,
        moment,
        sourceId,
        personId,
        at: ctx.event.createdAt.toISOString(),
      },
      systemActor(scope),
      workerMeta(null, ctx.event.id),
    );
}

/** Whether asking is on for this moment at all: most businesses never turn it on, so most events stop here. */
async function wanted(tx: Tx, workspaceId: string, moment: ReviewAskMomentName) {
  const s = await loadReviewAskSettings(tx, workspaceId);
  return s.on && s.moments.includes(moment);
}

/** A job or appointment marked done: everyone who was there. */
export const onReviewAskAppointmentDone: EventHandler = async (ctx) => {
  const id = ctx.event.entityId;
  if (!id || !(await wanted(ctx.tx, tenantOf(ctx.scope).workspaceId, 'appointment_completed')))
    return;
  const seats = await rows<{ person_id: string | null }>(
    ctx.tx,
    sql`select person_id from app.appointment_attendees
        where appointment_id = ${id} and status = 'attended'`,
  );
  await arm(
    ctx,
    'appointment_completed',
    id,
    seats.map((s) => s.person_id),
  );
};

/** An invoice paid: the customer it's for. */
export const onReviewAskInvoicePaid: EventHandler = async (ctx) => {
  const id = ctx.event.entityId;
  if (!id || !(await wanted(ctx.tx, tenantOf(ctx.scope).workspaceId, 'invoice_paid'))) return;
  const [inv] = await rows<{ person_id: string | null }>(
    ctx.tx,
    sql`select person_id from app.invoices where id = ${id}`,
  );
  await arm(ctx, 'invoice_paid', id, [inv?.person_id ?? null]);
};

/** An order done: the customer it's for. */
export const onReviewAskOrderDone: EventHandler = async (ctx) => {
  const id = ctx.event.entityId;
  const p = ctx.event.payload as Record<string, unknown>;
  if (!id || p['status'] !== 'done') return;
  if (!(await wanted(ctx.tx, tenantOf(ctx.scope).workspaceId, 'order_done'))) return;
  const [order] = await rows<{ person_id: string | null }>(
    ctx.tx,
    sql`select person_id from app.orders where id = ${id}`,
  );
  await arm(ctx, 'order_done', id, [order?.person_id ?? null]);
};

/** A deal won: the customer it's with. */
export const onReviewAskLeadWon: EventHandler = async (ctx) => {
  const id = ctx.event.entityId;
  if (!id || !(await wanted(ctx.tx, tenantOf(ctx.scope).workspaceId, 'lead_won'))) return;
  const [lead] = await rows<{ person_id: string | null }>(
    ctx.tx,
    sql`select person_id from app.leads where id = ${id}`,
  );
  await arm(ctx, 'lead_won', id, [lead?.person_id ?? null]);
};

/** An ask armed or asked by hand: it goes when it's due. */
export const onReviewAskCreated: EventHandler = async (ctx) => {
  const askId = ctx.event.entityId;
  if (!askId) return;
  const scope = tenantOf(ctx.scope);
  const due = str((ctx.event.payload as Record<string, unknown>)['dueAt']);
  await scheduleJob(ctx.tx, {
    kind: REVIEW_ASK_SEND_JOB,
    dedupeKey: `review_ask:${askId}`,
    runAt: due ? new Date(due) : new Date(),
    payload: { askId },
    workspaceId: scope.workspaceId,
    organizationId: scope.organizationId,
  });
};

// ---------- sending it ----------

interface AskRow extends Record<string, unknown> {
  id: string;
  person_id: string;
  moment: string;
  source_id: string | null;
  public_ref: string;
  status: string;
  channel: 'sms' | 'email' | null;
  opened_at: Date | null;
  outcome: string | null;
  reminded_at: Date | null;
  first_name: string | null;
  phone: string | null;
  email: string | null;
  sms_consent: 'unknown' | 'opted_in' | 'opted_out';
  archived: boolean;
  sms_ok: boolean;
  site: string | null;
  business: string;
}

async function loadAsk(tx: Tx, scope: TenantScope, askId: string): Promise<AskRow | null> {
  const [row] = await rows<AskRow>(
    tx,
    sql`select a.id, a.person_id, a.moment, a.source_id, a.public_ref, a.status, a.channel, a.opened_at,
          a.outcome, a.reminded_at, nullif(p.first_name, '') as first_name, p.phone_e164 as phone,
          p.email::text as email, p.sms_consent::text as sms_consent, p.archived_at is not null as archived,
          -- Booked online with the texts box ticked: that agreement counts for a job's follow-up too.
          (a.moment = 'appointment_completed' and exists (select 1 from app.appointment_attendees aa
            where aa.appointment_id = a.source_id and aa.person_id = a.person_id and aa.sms_ok)) as sms_ok,
          s.slug::text as site, coalesce(nullif(s.name, ''), w.name) as business
        from app.review_asks a
        join app.people p on p.id = a.person_id
        join app.workspaces w on w.id = a.workspace_id
        left join app.booking_sites s on s.workspace_id = a.workspace_id
        where a.id = ${askId} and a.workspace_id = ${scope.workspaceId}`,
  );
  return row ?? null;
}

type Plan =
  | { readonly done: true }
  | { readonly wait: Date }
  | { readonly skip: string }
  | {
      readonly ask: AskRow;
      readonly channel: 'sms' | 'email';
      readonly link: string;
      readonly firstText: boolean;
    };

/** What to do with one ask now: send it, how, and to which link; wait out quiet hours; or skip it, with why. */
async function planOf(
  ctx: JobContext,
  tx: Tx,
  scope: TenantScope,
  askId: string,
  reminder: boolean,
): Promise<Plan> {
  const ask = await loadAsk(tx, scope, askId);
  if (!ask) return { done: true };
  if (reminder) {
    // Only someone who hasn't opened it, once.
    if (ask.status !== 'sent' || ask.opened_at || ask.outcome || ask.reminded_at)
      return { done: true };
    if (!(await loadReviewAskSettings(tx, scope.workspaceId)).reminder) return { done: true };
  } else {
    if (ask.status !== 'waiting') return { done: true };
    // Turned off since it was armed: an ask by hand still goes, it was somebody's own choice.
    if (ask.moment !== 'by_hand' && !(await loadReviewAskSettings(tx, scope.workspaceId)).on)
      return { skip: 'asking_off' };
  }
  if (ask.archived) return { skip: 'archived' };
  if (!ask.site) return { skip: 'no_review_page' };
  const reach = await reachOf(
    tx,
    scope.workspaceId,
    {
      phone: ask.phone,
      email: ask.email,
      smsOk: ask.sms_ok,
      personConsent: ask.sms_consent,
    },
    // A reminder goes the way the ask went.
    {
      text: !reminder || ask.channel === 'sms',
      email: !reminder || ask.channel === 'email',
    },
  );
  const channel = reach.text === null ? 'sms' : reach.email === null ? 'email' : null;
  if (!channel) {
    // Why the text couldn't go is the useful part: there's no email to fall back on.
    const why = !reach.text || reach.text === 'no_phone' || reach.text === 'text_off';
    return { skip: why ? 'no_contact' : reach.text! };
  }
  if (channel === 'sms') {
    const m = await workspaceMessaging(tx, scope.workspaceId);
    const end = quietEndAt(m.settings.quietHours, m.timezone || 'UTC', ctx.now);
    if (end !== null) return { wait: new Date(end + QUIET_GRACE_MS) };
  }
  const on = linksOn(
    ctx.bookingLinks,
    await publicOrigin(tx, scope.workspaceId, ctx.bookingLinks.webUrl),
  );
  const token = reviewAskToken(on, { publicRef: ask.public_ref, askId: ask.id });
  const link = `${on.webUrl}/r/${encodeURIComponent(ask.site)}/${token}`;
  return { ask, channel, link, firstText: channel === 'sms' && reach.firstText };
}

async function go(ctx: JobContext, reminder: boolean): Promise<void | { rescheduleAt: Date }> {
  const scope = tenantOf(ctx.scope);
  const askId = str(ctx.job.payload['askId']);
  if (!askId) return;
  const meta = workerMeta(null, ctx.job.id);
  const record = (
    result: 'sent' | 'skipped' | 'reminded',
    extra: { channel?: 'sms' | 'email'; messageId?: string; reason?: string } = {},
  ) =>
    asWorker(ctx.db, scope, (tx) =>
      executeCommandIn(
        tx,
        reviewAskRecord,
        {
          workspaceId: scope.workspaceId,
          askId,
          result,
          channel: extra.channel ?? null,
          messageId: extra.messageId ?? null,
          reason: extra.reason ?? null,
        },
        systemActor(scope),
        meta,
      ),
    );
  const plan = await asWorker(ctx.db, scope, (tx) => planOf(ctx, tx, scope, askId, reminder));
  if ('done' in plan) return;
  if ('wait' in plan) return { rescheduleAt: plan.wait };
  if ('skip' in plan) {
    if (!reminder) await record('skipped', { reason: plan.skip });
    return;
  }
  const words = {
    business: plan.ask.business,
    first: plan.ask.first_name,
    link: plan.link,
    reminder,
  };
  const clientId = clientIdFor('review-ask', askId, reminder ? 'reminder' : 'ask');
  let sent: Sent;
  if (plan.channel === 'sms') {
    const text = reviewAskText(words);
    sent = await sendText(
      ctx,
      scope,
      plan.ask.phone!,
      plan.firstText ? `${text} ${STOP_WORDING}` : text,
      clientId,
      meta,
    );
  } else {
    sent = await sendEmail(ctx, scope, plan.ask.email!, reviewAskEmail(words), clientId, meta);
  }
  if (!wasSent(sent)) {
    // Quiet hours came on between the plan and the send: it waits for them to end.
    if (sent.refused === 'quiet_hours') return { rescheduleAt: new Date(ctx.now + 60 * 60_000) };
    if (!reminder) await record('skipped', { reason: sent.refused });
    return;
  }
  if (reminder) {
    await record('reminded', { channel: plan.channel, messageId: sent.messageId });
    return;
  }
  await record('sent', { channel: plan.channel, messageId: sent.messageId });
  await asWorker(ctx.db, scope, (tx) =>
    scheduleJob(tx, {
      kind: REVIEW_ASK_REMIND_JOB,
      dedupeKey: `review_ask_reminder:${askId}`,
      runAt: new Date(ctx.now + REVIEW_ASK_REMINDER_DAYS * DAY_MS),
      payload: { askId },
      workspaceId: scope.workspaceId,
      organizationId: scope.organizationId,
    }),
  );
}

/** `review_ask.send`: one ask, when it's due. */
export const reviewAskSendJob: JobHandler = (ctx) => go(ctx, false);
/** `review_ask.remind`: its one reminder, to someone who hasn't opened it. */
export const reviewAskRemindJob: JobHandler = (ctx) => go(ctx, true);

export const reviewAskJobs = {
  [REVIEW_ASK_SEND_JOB]: reviewAskSendJob,
  [REVIEW_ASK_REMIND_JOB]: reviewAskRemindJob,
} as const;
