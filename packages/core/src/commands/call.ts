import { and, eq, lte, or, isNull } from 'drizzle-orm';
import { rows, sql } from '@hfos/db/client';
import { activities, calls, conversations, people, phoneNumbers } from '@hfos/db/schema';
import { workspaceZone } from '../calendar/load';
import { logChannelActivity } from '../crm/activities';
import { intakeFromChannel, isOwnNumber } from '../crm/intake';
import { formatPhone } from '../crm/phone';
import { fullName, requirePerson } from '../crm/records';
import { assertWalletHasRoom } from '../money/wallet-gate';
import { HfosError } from '../errors';
import { takeIntoHands } from '../messaging/hands';
import { requireHuman } from '../kernel/actor';
import { defineCommand } from '../kernel/define';
import type { CommandContext } from '../kernel/types';
import {
  findOrCreateConversation,
  conversationNumber,
  latestConversation,
  loadConversation,
  matchPersonByPhone,
} from '../messaging/store';
import {
  CallAttachRecordingInput,
  CallAttachTranscriptInput,
  CallCancelConnectInput,
  CallCancelConnectOutput,
  CallConnectMeInput,
  CallConnectMeOutput,
  CallRecordInput,
  CallRecordOutput,
  CallRefOutput,
  CallStartInput,
  CallStartOutput,
  CallUpdateStatusInput,
  CallUpdateStatusOutput,
  type CallStatus,
} from '../schemas/call';

const inWorkspace = (i: { workspaceId: string }) => ({
  kind: 'workspace' as const,
  workspaceId: i.workspaceId,
});

type Call = typeof calls.$inferSelect;
const FINAL: ReadonlySet<CallStatus> = new Set([
  'completed',
  'no_answer',
  'busy',
  'failed',
  'canceled',
]);
/** Mirrors private.call_status_rank: statuses only move forward. */
const rank = (s: CallStatus) =>
  s === 'initiated' ? 0 : s === 'ringing' ? 1 : s === 'in_progress' ? 2 : 3;
const clock = (seconds: number | null | undefined) => {
  const s = Math.max(0, seconds ?? 0);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** What the conversation list says about a call. */
export function callPreview(c: {
  direction: 'inbound' | 'outbound';
  answeredAt: Date | null;
  durationSeconds: number | null;
  isVoicemail: boolean;
  recordingSeconds: number | null;
  transcript: string | null;
}): string {
  if (c.isVoicemail) {
    const base = `Voicemail, ${clock(c.recordingSeconds)}`;
    return c.transcript ? `${base}: “${c.transcript.slice(0, 120)}”` : base;
  }
  if (c.answeredAt) return `Call · ${clock(c.durationSeconds)}`;
  return c.direction === 'inbound' ? 'Missed call' : 'Call not answered';
}

async function loadCall(
  ctx: CommandContext,
  ref: { callId?: string | undefined; providerSid?: string | undefined },
): Promise<Call> {
  const workspaceId = ctx.scope.workspaceId!;
  const [c] = await ctx.tx
    .select()
    .from(calls)
    .where(
      and(
        eq(calls.workspaceId, workspaceId),
        ref.callId ? eq(calls.id, ref.callId) : eq(calls.providerSid, ref.providerSid!),
      ),
    );
  // A status callback can beat the record of the call itself; the worker retries on not-found.
  if (!c) throw HfosError.notFound('Call not found.');
  return c;
}

/** The customer's side of the call: who we talked to (or missed), for sentences and the conversation. */
const counterpartOf = (c: Pick<Call, 'direction' | 'fromE164' | 'toE164'>) =>
  (c.direction === 'inbound' ? c.fromE164 : c.toE164) ?? '';

/** A thread that isn't texts has no number to call. */
const notByPhone = (channel: string) =>
  `This conversation is ${channel === 'chat' ? 'a website chat' : channel === 'portal' ? 'in a client’s portal' : 'by email'}, so there’s no number to call. Call the customer from their page instead.`;

const customerName = (p: { firstName: string; lastName: string }) =>
  `${p.firstName} ${p.lastName}`.trim() || 'This customer';

const personArchived = (p: { firstName: string; lastName: string }) =>
  HfosError.rule(
    'person_archived',
    409,
    `${customerName(p)} is archived. Restore them on their page, then call.`,
  );

const noPhone = (p: { firstName: string; lastName: string }) =>
  HfosError.rule(
    'no_phone',
    400,
    `${customerName(p)} has no phone number. Add one on their page, then call.`,
  );

/** No business number to call from, or one that can't place calls yet. */
const noNumber = (status: string | null) =>
  HfosError.rule(
    'no_number',
    409,
    status === null
      ? 'This business doesn’t have a phone number yet. Get one under Get your business number in Settings → Texting & calls, then call.'
      : status === 'porting'
        ? 'The business number is still moving over from your old carrier, so it can’t call yet. Settings → Texting & calls shows how that’s going.'
        : status === 'provisioning'
          ? 'The business number is still being set up. Try again in a few minutes.'
          : 'The business number isn’t working, so calls can’t go out. Check it in Settings → Texting & calls.',
  );

const ownNumber = () =>
  HfosError.rule(
    'own_number',
    400,
    'That’s the business’s own number, so it can’t be called from here. Check the number and try again.',
  );

export const callStart = defineCommand({
  name: 'call.start',
  description:
    'Call a customer from the browser. Returns what the browser dials with; customers see the business number.',
  risk: 1,
  input: CallStartInput,
  output: CallStartOutput,
  permission: 'inbox.use',
  scope: inWorkspace,
  emits: ['call.started', 'person.taken_over', 'conversation.taken_over'],
  async handler(ctx, input) {
    const workspaceId = ctx.scope.workspaceId!;
    const me = ctx.actor.type === 'human' ? ctx.actor.userId : null;
    await assertWalletHasRoom(ctx.tx, workspaceId, 'call');

    let to: string;
    let personId: string | null;
    let conversationId: string | null = null;
    // Which number they see us calling from. A call inside a thread comes from that thread's number, for the
    // same reason its texts do; a call started from a customer record comes from the default.
    let fromId: string | null = null;
    if (input.conversationId) {
      const c = await loadConversation(ctx, input.conversationId);
      if (c.channel !== 'sms') throw HfosError.rule('channel_mismatch', 400, notByPhone(c.channel));
      to = c.counterpart;
      personId = c.personId;
      conversationId = c.id;
      fromId = c.phoneNumberId;
    } else if (input.personId) {
      const p = await requirePerson(ctx.tx, workspaceId, input.personId);
      if (p.archivedAt) throw personArchived(p);
      if (!p.phoneE164) throw noPhone(p);
      to = p.phoneE164;
      personId = p.id;
    } else {
      to = input.toPhone!;
      personId = await matchPersonByPhone(ctx.tx, workspaceId, to);
    }
    const number = await conversationNumber(ctx.tx, workspaceId, fromId);
    if (!number || number.status !== 'active') throw noNumber(number?.status ?? null);
    if (to === number.e164) throw ownNumber();
    if (!conversationId) {
      const { conversation } = await findOrCreateConversation(ctx, {
        channel: 'sms',
        counterpart: to,
        personId,
        phoneNumberId: number.id,
      });
      conversationId = conversation.id;
    }
    const [row] = await ctx.tx
      .insert(calls)
      .values({
        workspaceId,
        conversationId,
        phoneNumberId: number.id,
        personId,
        direction: 'outbound',
        fromE164: number.e164,
        toE164: to,
        status: 'initiated',
        placedBy: me,
      })
      .returning({ id: calls.id });
    if (!row) throw HfosError.forbidden();
    await ctx.emit({
      type: 'call.started',
      entityType: 'call',
      entityId: row.id,
      payload: { conversationId, personId, direction: 'outbound' },
      after: { to: formatPhone(to) },
    });
    // A call someone makes themselves puts the customer in their hands (messaging/hands.ts).
    if (me && personId)
      await takeIntoHands(ctx, { personId, userId: me, how: 'called', place: 'call' });
    return { callId: row.id, conversationId, to, params: { To: to, CallId: row.id } };
  },
});

/** A call through someone's own cell still under way: asked for, their cell ringing, or connected. */
const BRIDGE_LIVE_MINUTES = 30;
/** Pressing Call again within this long, for the same customer while it still rings, is the same call. */
const BRIDGE_REPEAT_MS = 2 * 60_000;

/** Who a call through the person's own cell goes to: always a number the business already has. */
async function bridgeTarget(
  ctx: CommandContext,
  input: { conversationId?: string | undefined; personId?: string | undefined; toPhone?: string },
): Promise<{
  to: string;
  personId: string | null;
  conversationId: string | null;
  /** The thread's own number, so a bridged call comes from the same place its texts do. */
  phoneNumberId: string | null;
}> {
  const workspaceId = ctx.scope.workspaceId!;
  if (input.conversationId) {
    const c = await loadConversation(ctx, input.conversationId);
    if (c.channel !== 'sms') throw HfosError.rule('channel_mismatch', 400, notByPhone(c.channel));
    return {
      to: c.counterpart,
      personId: c.personId,
      conversationId: c.id,
      phoneNumberId: c.phoneNumberId,
    };
  }
  if (input.personId) {
    const p = await requirePerson(ctx.tx, workspaceId, input.personId);
    if (p.archivedAt) throw personArchived(p);
    if (!p.phoneE164) throw noPhone(p);
    return { to: p.phoneE164, personId: p.id, conversationId: null, phoneNumberId: null };
  }
  const to = input.toPhone!;
  const personId = await matchPersonByPhone(ctx.tx, workspaceId, to);
  if (personId) return { to, personId, conversationId: null, phoneNumberId: null };
  // A customer can have a thread on more than one of the business's lines (0089), and this used to take
  // whichever the database handed back first. The bridge dials out from the thread's number, so picking the
  // wrong one calls them from a line they have not used — hence the shared rule rather than a local order by.
  const c = await latestConversation(ctx.tx, workspaceId, 'sms', to);
  if (c) return { to, personId: c.personId, conversationId: c.id, phoneNumberId: c.phoneNumberId };
  // Never a number typed in: the bridge dials from the business number, so it only reaches people the business knows.
  throw HfosError.rule(
    'unknown_number',
    409,
    'HandsFreeOS only calls numbers this business already has: a customer’s, or one that texted or called. Add them as a customer first, then call.',
  );
}

export const callConnectMe = defineCommand({
  name: 'call.connect_me',
  description:
    'Call a customer through your own cell: HandsFreeOS rings your verified cell from the business number, you press 1, and the customer is connected, seeing the business number. Recorded, and filed in the customer’s conversation.',
  risk: 2,
  input: CallConnectMeInput,
  output: CallConnectMeOutput,
  permission: 'inbox.use',
  scope: inWorkspace,
  emits: ['call.started', 'person.taken_over', 'conversation.taken_over'],
  async handler(ctx, input) {
    const workspaceId = ctx.scope.workspaceId!;
    const me = requireHuman(ctx).userId;
    const [cell] = await rows<{ e164: string }>(
      ctx.tx,
      sql`select e164 from app.user_phones where user_id = ${me} and verified_at is not null limit 1`,
    );
    if (!cell)
      throw HfosError.rule(
        'no_verified_cell',
        409,
        'Verify your cell phone first, under My cell phone in Settings. HandsFreeOS rings it, then connects the customer.',
      );
    // Two outbound legs, so it costs more than a browser call does — and the same refusal either way.
    await assertWalletHasRoom(ctx.tx, workspaceId, 'call');
    const target = await bridgeTarget(ctx, input);
    const { to, personId } = target;
    // Same rule as a text: the thread's number, falling back to the business default for a new one.
    const number = await conversationNumber(ctx.tx, workspaceId, target.phoneNumberId);
    if (!number || number.status !== 'active') throw noNumber(number?.status ?? null);
    if (to === number.e164) throw ownNumber();
    if (to === cell.e164)
      throw HfosError.rule(
        'own_cell',
        400,
        'That’s your own cell, so there’s nobody to connect you to. Call the customer’s number instead.',
      );

    // One call through a person's cell at a time. Pressing Call twice for the same customer is the same call.
    const [live] = await rows<{
      id: string;
      conversation_id: string | null;
      to_e164: string | null;
      status: string;
      started_at: Date;
    }>(
      ctx.tx,
      sql`select id, conversation_id, to_e164, status::text as status, started_at from app.calls
          where workspace_id = ${workspaceId} and placed_by = ${me} and answered_via = 'bridge'
            and status in ('initiated', 'ringing', 'in_progress') and ended_at is null
            and started_at > now() - make_interval(mins => ${BRIDGE_LIVE_MINUTES})
          order by started_at desc limit 1`,
    );
    if (live) {
      const repeat =
        live.to_e164 === to &&
        live.status !== 'in_progress' &&
        live.conversation_id !== null &&
        Date.now() - new Date(live.started_at).getTime() < BRIDGE_REPEAT_MS;
      if (!repeat)
        throw HfosError.rule(
          'bridge_busy',
          409,
          'You’re already on a call through your cell. Hang up first, then call again.',
        );
      return {
        callId: live.id,
        conversationId: live.conversation_id!,
        to,
        cell: cell.e164,
        callerId: number.e164,
        duplicate: true,
      };
    }

    let conversationId = target.conversationId;
    if (!conversationId) {
      const { conversation } = await findOrCreateConversation(ctx, {
        channel: 'sms',
        counterpart: to,
        personId,
        phoneNumberId: number.id,
      });
      conversationId = conversation.id;
    }
    // Marked as a call through the person's cell from the start; who answers is filled in as it goes.
    const [row] = await ctx.tx
      .insert(calls)
      .values({
        workspaceId,
        conversationId,
        phoneNumberId: number.id,
        personId,
        direction: 'outbound',
        fromE164: number.e164,
        toE164: to,
        status: 'initiated',
        placedBy: me,
        answeredVia: 'bridge',
      })
      .returning({ id: calls.id });
    if (!row) throw HfosError.forbidden();
    await ctx.emit({
      type: 'call.started',
      entityType: 'call',
      entityId: row.id,
      payload: { conversationId, personId, direction: 'outbound', via: 'bridge' },
      after: { to: formatPhone(to), via: 'bridge' },
    });
    // A call someone makes themselves puts the customer in their hands (messaging/hands.ts).
    if (personId) await takeIntoHands(ctx, { personId, userId: me, how: 'called', place: 'call' });
    return {
      callId: row.id,
      conversationId,
      to,
      cell: cell.e164,
      callerId: number.e164,
      duplicate: false,
    };
  },
});

/**
 * The call sheet's Cancel: a call through the person's own cell that hasn't reached the customer yet ends now, and the
 * worker hangs it up at the carrier (call.bridge_cancelled). It is settled here, not when the carrier reports back, so
 * the person can call again at once even if that report never comes. One nobody pressed 1 on never rang the customer and
 * leaves no trace in their conversation; one the customer's phone was already ringing for is filed like a call they
 * didn't answer. Once the customer picks up, the person hangs up on their own phone.
 */
export const callCancelConnect = defineCommand({
  name: 'call.cancel_connect',
  description:
    'Cancel a call through your own cell before the customer answers: HandsFreeOS hangs it up, and you can call again at once.',
  risk: 1,
  input: CallCancelConnectInput,
  output: CallCancelConnectOutput,
  permission: 'inbox.use',
  scope: inWorkspace,
  emits: ['call.bridge_cancelled', 'call.missed'],
  async handler(ctx, input) {
    const workspaceId = ctx.scope.workspaceId!;
    const me = requireHuman(ctx).userId;
    const [c] = await ctx.tx
      .select()
      .from(calls)
      .where(and(eq(calls.id, input.callId), eq(calls.workspaceId, workspaceId)));
    // Only the person's own call through their cell: anyone else's doesn't exist here.
    if (!c || c.placedBy !== me || c.answeredVia !== 'bridge')
      throw HfosError.notFound(
        'That call isn’t yours to cancel, or it isn’t there anymore. Refresh to see where it stands.',
      );
    if (FINAL.has(c.status) || c.endedAt) return { callId: c.id, cancelled: false };
    if (c.answeredAt) {
      const [p] = c.personId
        ? await rows<{ name: string }>(
            ctx.tx,
            sql`select trim(first_name || ' ' || last_name) as name from app.people where id = ${c.personId}`,
          )
        : [];
      const who = p?.name || formatPhone(counterpartOf(c)) || 'the customer';
      throw HfosError.rule(
        'already_connected',
        409,
        `You’re already talking to ${who}. Hang up on your phone to end the call.`,
      );
    }
    const at = new Date();
    await ctx.emit({
      type: 'call.bridge_cancelled',
      entityType: 'call',
      entityId: c.id,
      payload: {
        conversationId: c.conversationId,
        personId: c.personId,
        placedBy: c.placedBy,
        // Pressed 1: the customer's phone may already be ringing.
        customerRang: !!c.answeredByUserId,
      },
      after: { with: formatPhone(counterpartOf(c)), status: 'canceled' },
    });
    // The customer's phone was already ringing: filed as a call they didn't answer, like any other.
    const activityId = c.answeredByUserId
      ? await settleCall(ctx, { ...c, status: 'canceled', endedAt: at }, at, { link: false })
      : null;
    // People change a call only this way (private.cancel_bridge_call): theirs, not answered, not ended, in one step.
    const [done] = await rows<{ cancelled: boolean }>(
      ctx.tx,
      sql`select private.cancel_bridge_call(${c.id}, ${activityId}) as cancelled`,
    );
    // Answered or ended in the same instant: nothing here is kept, and a second look tells them which.
    if (!done?.cancelled)
      throw HfosError.conflict(
        'That call was answered or ended just now. Refresh to see where it stands.',
        'call_changed',
      );
    return { callId: c.id, cancelled: true };
  },
});

export const callRecord = defineCommand({
  name: 'call.record',
  description:
    'Worker: a customer called the business number, or a call placed from the browser connected. Files it in the customer’s conversation.',
  risk: 1,
  input: CallRecordInput,
  output: CallRecordOutput,
  permission: 'inbox.use',
  scope: inWorkspace,
  emits: ['call.received'],
  actors: ['system'],
  async handler(ctx, input) {
    const workspaceId = ctx.scope.workspaceId!;
    const existing = async () =>
      (
        await ctx.tx
          .select({ id: calls.id, conversationId: calls.conversationId })
          .from(calls)
          .where(and(eq(calls.workspaceId, workspaceId), eq(calls.providerSid, input.providerSid)))
      )[0];
    const dup = await existing();
    // The webhook loop and the AI teammate's pickup both record an inbound call; whichever comes second may know
    // what the phone company said of the caller's number when the first didn't (AI1).
    if (dup && input.callerAttestation)
      await ctx.tx
        .update(calls)
        .set({ callerAttestation: input.callerAttestation })
        .where(and(eq(calls.id, dup.id), isNull(calls.callerAttestation)));
    if (dup) return { callId: dup.id, conversationId: dup.conversationId, duplicate: true };

    if (input.callId) {
      const c = await loadCall(ctx, { callId: input.callId });
      await ctx.tx
        .update(calls)
        .set({ providerSid: input.providerSid, status: input.status })
        .where(eq(calls.id, c.id));
      return { callId: c.id, conversationId: c.conversationId, duplicate: false };
    }

    const customer = input.direction === 'inbound' ? input.from : input.to;
    const ours = input.direction === 'inbound' ? input.to : input.from;
    const [n] = await ctx.tx
      .select({ id: phoneNumbers.id })
      .from(phoneNumbers)
      .where(and(eq(phoneNumbers.workspaceId, workspaceId), eq(phoneNumbers.e164, ours)))
      .limit(1);
    const matched = await matchPersonByPhone(ctx.tx, workspaceId, customer);
    const { conversation } = await findOrCreateConversation(ctx, {
      channel: 'sms',
      counterpart: customer,
      personId: matched,
      phoneNumberId: n?.id ?? null,
    });
    const personId = conversation.personId ?? matched;
    const [row] = await ctx.tx
      .insert(calls)
      .values({
        workspaceId,
        conversationId: conversation.id,
        phoneNumberId: n?.id ?? null,
        personId,
        direction: input.direction,
        fromE164: input.from,
        toE164: input.to,
        providerSid: input.providerSid,
        status: input.status,
        startedAt: input.startedAt ? new Date(input.startedAt) : new Date(),
        callerAttestation: input.direction === 'inbound' ? (input.callerAttestation ?? null) : null,
      })
      .onConflictDoNothing()
      .returning({ id: calls.id });
    if (!row) {
      const raced = await existing();
      if (!raced) throw HfosError.forbidden();
      return { callId: raced.id, conversationId: raced.conversationId, duplicate: true };
    }
    if (input.direction === 'inbound')
      await ctx.emit({
        type: 'call.received',
        entityType: 'call',
        entityId: row.id,
        payload: { conversationId: conversation.id, personId },
        after: { from: formatPhone(input.from) },
      });
    return { callId: row.id, conversationId: conversation.id, duplicate: false };
  },
});

/**
 * Lead intake for a call nobody answered (M14): the caller becomes a customer, their lead opens, and the call
 * and its conversation are filed under them. The call comes back with whoever it is now from.
 */
async function callIntake(ctx: CommandContext, c: Call, at: Date): Promise<Call> {
  const ws = ctx.scope.workspaceId!;
  const from = counterpartOf(c);
  if (!from || (await isOwnNumber(ctx.tx, ws, from))) return c;
  const intake = await intakeFromChannel(
    ctx,
    {
      kind: 'call',
      phone: from,
      how: c.isVoicemail ? 'left a voicemail' : 'missed call',
      at,
    },
    await workspaceZone(ctx.tx, ws),
  );
  if (!intake) return c;
  await ctx.tx.update(calls).set({ personId: intake.personId }).where(eq(calls.id, c.id));
  if (c.conversationId) {
    await ctx.tx
      .update(conversations)
      .set({ personId: intake.personId })
      .where(and(eq(conversations.id, c.conversationId), isNull(conversations.personId)));
    const [p] = await ctx.tx
      .select({ firstName: people.firstName, lastName: people.lastName })
      .from(people)
      .where(eq(people.id, intake.personId));
    await ctx.emit({
      type: 'conversation.linked',
      entityType: 'conversation',
      entityId: c.conversationId,
      payload: { personId: intake.personId, previousPersonId: null, phoneAdded: false, auto: true },
      before: { person: null },
      after: {
        person: p ? fullName(p.firstName, p.lastName) : null,
        with: formatPhone(from),
      },
    });
  }
  return { ...c, personId: intake.personId };
}

/**
 * An ended call lands on the timeline and in the conversation's preview; a missed inbound call waits for a reply. The
 * timeline entry is linked to the call here, unless `link` is false (a person cancelling their own call links it in
 * the one change they may make to it), and its id comes back.
 */
async function settleCall(
  ctx: CommandContext,
  c: Call,
  at: Date,
  opts: { readonly link?: boolean } = {},
): Promise<string | null> {
  // A call through someone's own cell that nobody pressed 1 on never reached the customer: nothing happened in
  // their conversation or on their timeline, and it is no missed call. Its own event says how it ended.
  if (c.answeredVia === 'bridge' && !c.answeredByUserId) {
    await ctx.emit({
      type: 'call.bridge_unanswered',
      entityType: 'call',
      entityId: c.id,
      payload: {
        conversationId: c.conversationId,
        personId: c.personId,
        placedBy: c.placedBy,
        status: c.status,
      },
      after: { with: formatPhone(counterpartOf(c)), status: c.status },
    });
    return null;
  }
  const answered = !!c.answeredAt;
  // A call from a number nobody knows that didn't get through opens a customer and a lead (M14), before the
  // events below go out, so the missed call, the timeline entry and everything waiting on a new lead all
  // know who called. A call that was answered is the team's to file; the team's own cells never open a lead.
  if (c.direction === 'inbound' && !answered && !c.personId) c = await callIntake(ctx, c, at);
  const subtype =
    c.direction === 'outbound'
      ? answered
        ? 'outbound'
        : 'outbound_missed'
      : c.isVoicemail
        ? 'voicemail'
        : answered
          ? 'answered'
          : 'missed';
  const preview = callPreview(c);
  const eventId = await ctx.emit({
    type: answered ? 'call.completed' : 'call.missed',
    entityType: 'call',
    entityId: c.id,
    payload: {
      conversationId: c.conversationId,
      personId: c.personId,
      direction: c.direction,
      durationSeconds: c.durationSeconds,
      answeredVia: c.answeredVia,
    },
    after: {
      with: formatPhone(counterpartOf(c)),
      direction: c.direction,
      ...(answered ? { duration: clock(c.durationSeconds) } : {}),
    },
  });
  let activityId = c.activityId;
  if (!activityId) {
    activityId = await logChannelActivity(ctx, {
      kind: 'call',
      subtype,
      personId: c.personId,
      body: c.transcript,
      occurredAt: c.startedAt,
      eventId,
      // A call a teammate placed reads "Dale Ramsey called" on the customer's timeline.
      authorUserId: c.direction === 'outbound' ? c.placedBy : null,
      meta: {
        direction: c.direction,
        callId: c.id,
        conversationId: c.conversationId,
        status: c.status,
        durationSeconds: c.durationSeconds,
        answeredVia: c.answeredVia,
        answeredByUserId: c.answeredByUserId,
        placedBy: c.placedBy,
        voicemail: c.isVoicemail,
        recordingSeconds: c.recordingSeconds,
        recordingPath: c.recordingObjectPath,
      },
    });
    if (activityId && opts.link !== false)
      await ctx.tx.update(calls).set({ activityId }).where(eq(calls.id, c.id));
  }
  if (!c.conversationId) return activityId;
  const needsReply = c.direction === 'inbound' && !answered;
  await ctx.tx
    .update(conversations)
    .set({
      lastMessageAt: at,
      lastPreview: preview,
      lastDirection: c.direction,
      ...(c.direction === 'inbound' ? { lastInboundAt: at } : { lastOutboundAt: at }),
      ...(needsReply
        ? {
            unreadCount: sql`${conversations.unreadCount} + 1`,
            status: 'open' as const,
            snoozedUntil: null,
            closedAt: null,
            closedBy: null,
            // Back in the Inbox, still in its folder (20261027039300).
            filedAt: null,
            awaitingReplySince: sql`coalesce(${conversations.awaitingReplySince}, ${at.toISOString()}::timestamptz)`,
          }
        : { awaitingReplySince: null }),
    })
    .where(eq(conversations.id, c.conversationId));
  return activityId;
}

export const callUpdateStatus = defineCommand({
  name: 'call.update_status',
  description:
    'Worker: a call rang, was answered or ended. Statuses move forward only; an ended call lands on the timeline.',
  risk: 0,
  input: CallUpdateStatusInput,
  output: CallUpdateStatusOutput,
  permission: 'inbox.use',
  scope: inWorkspace,
  emits: [
    'call.answered',
    'call.completed',
    'call.missed',
    'call.bridge_unanswered',
    // A call nobody knew and nobody answered becomes a customer and a lead here (M14).
    'person.created',
    'lead.created',
    'conversation.linked',
  ],
  actors: ['system'],
  async handler(ctx, input) {
    const c = await loadCall(ctx, input);
    // An ended call is settled: the parent call's own "completed" (or a leg that lost the race) arrives after
    // the leg that carried the conversation, and must not change the status or the length.
    if (FINAL.has(c.status)) return { callId: c.id, status: c.status, changed: false };
    const at = input.at ? new Date(input.at) : new Date();
    const patch: Partial<typeof calls.$inferInsert> = {};
    if (rank(input.status) > rank(c.status)) patch.status = input.status;
    if (input.answeredVia) patch.answeredVia = input.answeredVia;
    if (input.answeredByUserId !== undefined) patch.answeredByUserId = input.answeredByUserId;
    if (input.answeredNumber !== undefined) patch.answeredNumber = input.answeredNumber;
    // Twilio marks a call in progress as soon as it runs our instructions, before anyone picks up, so only
    // an explicit "who answered" (a browser, a forwarding phone, or the customer we dialed) counts.
    if ((input.answeredVia || input.answeredNumber) && !c.answeredAt) patch.answeredAt = at;
    if (input.durationSeconds !== undefined) patch.durationSeconds = input.durationSeconds;
    const ending = FINAL.has(input.status) && !FINAL.has(c.status);
    if (ending) patch.endedAt = at;
    if (Object.keys(patch).length === 0) return { callId: c.id, status: c.status, changed: false };
    await ctx.tx.update(calls).set(patch).where(eq(calls.id, c.id));
    const next = { ...c, ...patch } as Call;
    // Someone is on the call with the customer now: what listens to a call live (an add-on that coaches) starts
    // here, so it's said once, the moment it's first answered, with who on the team is on it when that's known.
    if (patch.answeredAt && !ending)
      await ctx.emit({
        type: 'call.answered',
        entityType: 'call',
        entityId: c.id,
        payload: {
          conversationId: next.conversationId,
          personId: next.personId,
          phoneNumberId: next.phoneNumberId,
          direction: next.direction,
          answeredVia: next.answeredVia,
          teamUserId:
            next.answeredByUserId ?? (next.direction === 'outbound' ? next.placedBy : null),
          answeredNumber: next.answeredNumber,
        },
        after: { with: formatPhone(counterpartOf(next)), direction: next.direction },
      });
    if (ending) await settleCall(ctx, next, at);
    return { callId: c.id, status: next.status, changed: true };
  },
});

/** Keep the preview in step with the call unless someone wrote since it ended. */
async function refreshPreview(ctx: CommandContext, c: Call): Promise<void> {
  if (!c.conversationId || !c.endedAt) return;
  await ctx.tx
    .update(conversations)
    .set({ lastPreview: callPreview(c) })
    .where(
      and(
        eq(conversations.id, c.conversationId),
        or(isNull(conversations.lastMessageAt), lte(conversations.lastMessageAt, c.endedAt)),
      ),
    );
}

export const callAttachRecording = defineCommand({
  name: 'call.attach_recording',
  description:
    'Worker: the voicemail a caller left is stored. It shows in the thread and on the timeline.',
  risk: 0,
  input: CallAttachRecordingInput,
  output: CallRefOutput,
  permission: 'inbox.use',
  scope: inWorkspace,
  emits: ['call.voicemail_left'],
  actors: ['system'],
  async handler(ctx, input) {
    const c = await loadCall(ctx, input);
    // Called twice for one recording: once the moment the carrier says a message was left, and again once our
    // copy of the audio is stored. The second call must not undo the first, so a path that isn't given keeps
    // whatever is already there rather than clearing it.
    const objectPath = input.objectPath ?? c.recordingObjectPath;
    const patch = {
      recordingSid: input.recordingSid,
      recordingObjectPath: objectPath,
      recordingSeconds: input.seconds,
      isVoicemail: input.voicemail || c.isVoicemail,
    };
    await ctx.tx.update(calls).set(patch).where(eq(calls.id, c.id));
    const next = { ...c, ...patch };
    if (c.activityId)
      await ctx.tx
        .update(activities)
        .set({
          ...(next.isVoicemail ? { subtype: 'voicemail' } : {}),
          meta: sql`${activities.meta} || ${JSON.stringify({ voicemail: next.isVoicemail, recordingSeconds: input.seconds, recordingPath: objectPath })}::jsonb`,
        })
        .where(eq(activities.id, c.activityId));
    await refreshPreview(ctx, next);
    // Somebody is told about a voicemail once: when the call becomes one. The second call, which only adds
    // where the audio landed, is not a second voicemail and must not ring anybody's phone again.
    if (next.isVoicemail && !c.isVoicemail)
      await ctx.emit({
        type: 'call.voicemail_left',
        entityType: 'call',
        entityId: c.id,
        payload: { conversationId: c.conversationId, personId: c.personId, seconds: input.seconds },
        after: { with: formatPhone(counterpartOf(c)), seconds: input.seconds },
      });
    return { callId: c.id };
  },
});

export const callAttachTranscript = defineCommand({
  name: 'call.attach_transcript',
  description:
    'Worker: a voicemail was transcribed. The words show under the recording and in the inbox.',
  risk: 0,
  input: CallAttachTranscriptInput,
  output: CallRefOutput,
  permission: 'inbox.use',
  scope: inWorkspace,
  emits: ['call.transcribed'],
  actors: ['system'],
  async handler(ctx, input) {
    const c = await loadCall(ctx, input);
    const transcript = input.status === 'completed' ? input.transcript || null : null;
    await ctx.tx
      .update(calls)
      .set({ transcript, transcriptStatus: input.status })
      .where(eq(calls.id, c.id));
    const next = { ...c, transcript };
    // Once the AI has summed the call up, its line shows the summary; words coming in again don't replace it.
    if (c.activityId && transcript && !c.summary)
      await ctx.tx
        .update(activities)
        .set({ body: transcript })
        .where(eq(activities.id, c.activityId));
    await refreshPreview(ctx, next);
    await ctx.emit({
      type: 'call.transcribed',
      entityType: 'call',
      entityId: c.id,
      payload: { conversationId: c.conversationId, status: input.status },
      after: { with: formatPhone(counterpartOf(c)), status: input.status },
      broadcast: !!transcript,
    });
    return { callId: c.id };
  },
});
