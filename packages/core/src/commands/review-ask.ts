/**
 * Asking customers for a review on their own (HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md, part 2).
 *
 * Reviews → Ask for reviews saves the settings; Ask for a review on a customer's page asks one now. The worker arms
 * an ask after the moments the business picked (a job marked done, an invoice paid, an order done, a deal won),
 * sends it like a reminder (booking/deliver.ts: consent, STOP, quiet hours, a fixed clientId), records what happened,
 * and notes when the personal link was opened and what came of it. The rules that keep it from pestering anybody
 * live here, once: never the same customer twice in 90 days, never after they've reviewed.
 */
import { randomInt } from 'node:crypto';
import { and, desc, eq, gte, inArray, isNull, or, sql } from 'drizzle-orm';
import { people, reviewAsks, reviewAskSettings, reviews, workspaces } from '@hfos/db/schema';
import { HfosError } from '../errors';
import { requireHuman } from '../kernel/actor';
import { defineCommand } from '../kernel/define';
import {
  REVIEW_ASK_AFTER_THANK_YOU_MINUTES,
  REVIEW_ASK_BY_HAND_GAP_DAYS,
  REVIEW_ASK_GAP_DAYS,
  reviewAskSettingsOf,
} from '../reviews/asks';
import { automationSettingsOf } from '../automations/settings';
import {
  ReviewAskArmInput,
  ReviewAskArmOutput,
  ReviewAskNoteInput,
  ReviewAskOutput,
  ReviewAskRecordInput,
  ReviewAskSaveSettingsInput,
  ReviewAskSendInput,
  ReviewAskSendOutput,
  ReviewAskSettingsOutput,
} from '../schemas/review';
import type { Tx } from '@hfos/db/client';

const inWorkspace = (i: { workspaceId: string }) => ({
  kind: 'workspace' as const,
  workspaceId: i.workspaceId,
});
const DAY_MS = 86_400_000;
const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

/** The link's public half: 8 random base62 characters, unique across every business. */
const newPublicRef = (): string =>
  Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');

/** The settings as saved, or the defaults when nobody has saved any. */
export async function loadReviewAskSettings(tx: Tx, workspaceId: string) {
  const [row] = await tx
    .select()
    .from(reviewAskSettings)
    .where(eq(reviewAskSettings.workspaceId, workspaceId));
  return reviewAskSettingsOf(
    row
      ? {
          on: row.turnedOn,
          moments: row.moments,
          delayMinutes: row.delayMinutes,
          reminder: row.reminder,
        }
      : null,
  );
}

/** Why this customer shouldn't be asked now, or null: asked lately, or they've already reviewed. */
async function tooSoonOrReviewed(
  tx: Tx,
  workspaceId: string,
  personId: string,
  gapDays: number,
): Promise<'asked_lately' | 'reviewed' | null> {
  const [reviewed] = await tx
    .select({ id: reviews.id })
    .from(reviews)
    .where(
      and(
        eq(reviews.workspaceId, workspaceId),
        eq(reviews.personId, personId),
        eq(reviews.provider, 'own'),
        eq(reviews.shared, true),
      ),
    )
    .limit(1);
  const [chose] = await tx
    .select({ id: reviewAsks.id })
    .from(reviewAsks)
    .where(
      and(
        eq(reviewAsks.workspaceId, workspaceId),
        eq(reviewAsks.personId, personId),
        inArray(reviewAsks.outcome, ['posted', 'google']),
      ),
    )
    .limit(1);
  if (reviewed || chose) return 'reviewed';
  const since = new Date(Date.now() - gapDays * DAY_MS);
  const [recent] = await tx
    .select({ id: reviewAsks.id })
    .from(reviewAsks)
    .where(
      and(
        eq(reviewAsks.workspaceId, workspaceId),
        eq(reviewAsks.personId, personId),
        or(
          eq(reviewAsks.status, 'waiting'),
          and(eq(reviewAsks.status, 'sent'), gte(reviewAsks.sentAt, since)),
        ),
      ),
    )
    .limit(1);
  return recent ? 'asked_lately' : null;
}

export const reviewAskSaveSettings = defineCommand({
  name: 'review_ask.save_settings',
  description:
    'Save Reviews → Ask for reviews: whether customers are asked for a review on their own, after which moments (a job or appointment marked done, an invoice paid, an order done, a deal won), how long after, and whether someone who hasn’t opened it gets one reminder 3 days later. Every ask opens the business’s own review page, where Google is offered to everyone.',
  risk: 2,
  input: ReviewAskSaveSettingsInput,
  output: ReviewAskSettingsOutput,
  permission: 'reviews.manage',
  scope: inWorkspace,
  emits: ['review_ask.settings_saved'],
  async handler(ctx, input) {
    const workspaceId = ctx.scope.workspaceId!;
    const me = requireHuman(ctx).userId;
    const next = reviewAskSettingsOf(input.settings);
    if (next.on && next.moments.length === 0)
      throw HfosError.rule(
        'review_ask_no_moments',
        400,
        'Tick at least one moment to ask after, or turn asking off.',
      );
    const values = {
      turnedOn: next.on,
      moments: next.moments,
      delayMinutes: next.delayMinutes,
      reminder: next.reminder,
      updatedBy: me,
    };
    await ctx.tx
      .insert(reviewAskSettings)
      .values({ workspaceId, ...values })
      .onConflictDoUpdate({ target: reviewAskSettings.workspaceId, set: values });
    await ctx.emit({
      type: 'review_ask.settings_saved',
      entityType: 'workspace',
      entityId: workspaceId,
      payload: { on: next.on, moments: next.moments, delayMinutes: next.delayMinutes },
    });
    return { settings: next };
  },
});

export const reviewAskSend = defineCommand({
  name: 'review_ask.send',
  description:
    'Ask one customer for a review now (Ask for a review on their page): a text when they’ve agreed to texts, else an email, with their personal link to the business’s review page. Not while one to them is waiting, or within 3 days of the last.',
  risk: 2,
  input: ReviewAskSendInput,
  output: ReviewAskSendOutput,
  permission: 'reviews.manage',
  scope: inWorkspace,
  emits: ['review_ask.created'],
  async handler(ctx, input) {
    const workspaceId = ctx.scope.workspaceId!;
    const me = requireHuman(ctx).userId;
    const [person] = await ctx.tx
      .select({
        id: people.id,
        firstName: people.firstName,
        lastName: people.lastName,
        email: people.email,
        phone: people.phoneE164,
        archivedAt: people.archivedAt,
      })
      .from(people)
      .where(and(eq(people.id, input.personId), eq(people.workspaceId, workspaceId)));
    if (!person)
      throw HfosError.notFound(
        'That customer isn’t there anymore. Refresh the page and try again.',
      );
    const name = `${person.firstName} ${person.lastName}`.trim() || 'This customer';
    if (person.archivedAt)
      throw HfosError.rule(
        'review_ask_archived',
        409,
        `${name} is archived. Bring them back first, then ask.`,
      );
    if (!person.email && !person.phone)
      throw HfosError.rule(
        'review_ask_no_contact',
        400,
        `${name} has no phone or email to send it to. Add one on their page, then ask.`,
      );
    const [waiting] = await ctx.tx
      .select({ status: reviewAsks.status, sentAt: reviewAsks.sentAt })
      .from(reviewAsks)
      .where(
        and(
          eq(reviewAsks.workspaceId, workspaceId),
          eq(reviewAsks.personId, person.id),
          or(
            eq(reviewAsks.status, 'waiting'),
            and(
              eq(reviewAsks.status, 'sent'),
              gte(reviewAsks.sentAt, new Date(Date.now() - REVIEW_ASK_BY_HAND_GAP_DAYS * DAY_MS)),
            ),
          ),
        ),
      )
      .orderBy(desc(reviewAsks.createdAt))
      .limit(1);
    if (waiting)
      throw HfosError.rule(
        'review_ask_recent',
        409,
        waiting.status === 'waiting'
          ? `An ask to ${name} is already on its way. It shows under Ask for reviews on Reviews.`
          : `${name} was asked in the last ${REVIEW_ASK_BY_HAND_GAP_DAYS} days. Give them a little longer before asking again.`,
      );
    const [row] = await ctx.tx
      .insert(reviewAsks)
      .values({
        workspaceId,
        personId: person.id,
        moment: 'by_hand',
        sourceId: null,
        publicRef: newPublicRef(),
        status: 'waiting',
        dueAt: new Date(),
        createdBy: me,
      })
      .returning({ id: reviewAsks.id, dueAt: reviewAsks.dueAt });
    if (!row) throw HfosError.forbidden();
    await ctx.emit({
      type: 'review_ask.created',
      entityType: 'review_ask',
      entityId: row.id,
      payload: { personId: person.id, moment: 'by_hand', dueAt: row.dueAt.toISOString() },
    });
    return { askId: row.id };
  },
});

export const reviewAskArm = defineCommand({
  name: 'review_ask.arm',
  description:
    'Worker: after a moment the business picked (a job marked done, an invoice paid, an order done, a deal won), an ask for a review armed for later, unless asking or that moment is off, the customer was asked in the last 90 days, has already reviewed, or can’t be reached.',
  risk: 1,
  input: ReviewAskArmInput,
  output: ReviewAskArmOutput,
  permission: 'reviews.manage',
  scope: inWorkspace,
  emits: ['review_ask.created'],
  actors: ['system'],
  async handler(ctx, input) {
    const workspaceId = ctx.scope.workspaceId!;
    const settings = await loadReviewAskSettings(ctx.tx, workspaceId);
    if (!settings.on) return { askId: null, skipped: 'asking_off' };
    if (!settings.moments.includes(input.moment)) return { askId: null, skipped: 'moment_off' };
    const [person] = await ctx.tx
      .select({ email: people.email, phone: people.phoneE164, archivedAt: people.archivedAt })
      .from(people)
      .where(and(eq(people.id, input.personId), eq(people.workspaceId, workspaceId)));
    if (!person || person.archivedAt) return { askId: null, skipped: 'archived' };
    if (!person.email && !person.phone) return { askId: null, skipped: 'no_contact' };
    const why = await tooSoonOrReviewed(ctx.tx, workspaceId, input.personId, REVIEW_ASK_GAP_DAYS);
    if (why) return { askId: null, skipped: why };
    // After a job, Automations' thank-you goes at two hours: the ask waits until the next day so it isn't two
    // messages in a row.
    let delay = settings.delayMinutes;
    if (input.moment === 'appointment_completed') {
      const [ws] = await ctx.tx
        .select({ settings: workspaces.settings })
        .from(workspaces)
        .where(eq(workspaces.id, workspaceId));
      if (automationSettingsOf(ws?.settings).switches.thankYou)
        delay = Math.max(delay, REVIEW_ASK_AFTER_THANK_YOU_MINUTES);
    }
    const at = new Date(input.at);
    const dueAt = new Date(Math.max(at.getTime() + delay * 60_000, Date.now()));
    const [row] = await ctx.tx
      .insert(reviewAsks)
      .values({
        workspaceId,
        personId: input.personId,
        moment: input.moment,
        sourceId: input.sourceId,
        publicRef: newPublicRef(),
        status: 'waiting',
        dueAt,
      })
      .onConflictDoNothing()
      .returning({ id: reviewAsks.id });
    // Armed already by an earlier run of the same moment.
    if (!row) return { askId: null, skipped: 'asked_lately' };
    await ctx.emit({
      type: 'review_ask.created',
      entityType: 'review_ask',
      entityId: row.id,
      payload: { personId: input.personId, moment: input.moment, dueAt: dueAt.toISOString() },
    });
    return { askId: row.id, skipped: null };
  },
});

export const reviewAskRecord = defineCommand({
  name: 'review_ask.record',
  description:
    'Worker: an ask for a review went out (by text or email), its one reminder did, or it was skipped, with why.',
  risk: 0,
  input: ReviewAskRecordInput,
  output: ReviewAskOutput,
  permission: 'reviews.manage',
  scope: inWorkspace,
  emits: ['review_ask.sent', 'review_ask.skipped', 'review_ask.reminded'],
  actors: ['system'],
  async handler(ctx, input) {
    const workspaceId = ctx.scope.workspaceId!;
    const now = new Date();
    const set =
      input.result === 'sent'
        ? {
            status: 'sent' as const,
            sentAt: now,
            channel: input.channel,
            messageId: input.messageId,
            skipReason: null,
          }
        : input.result === 'skipped'
          ? { status: 'skipped' as const, skipReason: input.reason ?? 'not sent', sentAt: null }
          : { remindedAt: now };
    const [row] = await ctx.tx
      .update(reviewAsks)
      .set(set)
      .where(
        and(
          eq(reviewAsks.id, input.askId),
          eq(reviewAsks.workspaceId, workspaceId),
          // What went is never undone: a sent ask is only ever reminded.
          input.result === 'reminded'
            ? and(eq(reviewAsks.status, 'sent'), isNull(reviewAsks.remindedAt))
            : eq(reviewAsks.status, 'waiting'),
        ),
      )
      .returning({ id: reviewAsks.id, personId: reviewAsks.personId });
    if (!row) return { askId: input.askId };
    await ctx.emit({
      type:
        input.result === 'sent'
          ? 'review_ask.sent'
          : input.result === 'skipped'
            ? 'review_ask.skipped'
            : 'review_ask.reminded',
      entityType: 'review_ask',
      entityId: row.id,
      payload: { personId: row.personId, channel: input.channel, reason: input.reason },
    });
    return { askId: row.id };
  },
});

export const reviewAskNote = defineCommand({
  name: 'review_ask.note',
  description:
    'Worker, from the review page: a customer opened their personal link, or went on to Google from it.',
  risk: 0,
  input: ReviewAskNoteInput,
  output: ReviewAskOutput,
  permission: 'reviews.manage',
  scope: inWorkspace,
  emits: ['review_ask.opened', 'review_ask.chose_google'],
  actors: ['system'],
  async handler(ctx, input) {
    const workspaceId = ctx.scope.workspaceId!;
    const now = new Date();
    const mine = and(eq(reviewAsks.id, input.askId), eq(reviewAsks.workspaceId, workspaceId));
    const [row] =
      input.what === 'opened'
        ? await ctx.tx
            .update(reviewAsks)
            .set({ openedAt: now })
            .where(and(mine, isNull(reviewAsks.openedAt)))
            .returning({ id: reviewAsks.id, personId: reviewAsks.personId })
        : await ctx.tx
            .update(reviewAsks)
            .set({
              outcome: 'google',
              outcomeAt: now,
              openedAt: sql`coalesce(${reviewAsks.openedAt}, now())`,
            })
            .where(and(mine, isNull(reviewAsks.outcome)))
            .returning({ id: reviewAsks.id, personId: reviewAsks.personId });
    if (!row) return { askId: input.askId };
    await ctx.emit({
      type: input.what === 'opened' ? 'review_ask.opened' : 'review_ask.chose_google',
      entityType: 'review_ask',
      entityId: row.id,
      payload: { personId: row.personId },
    });
    return { askId: row.id };
  },
});

export const reviewAskCommands = [
  reviewAskSaveSettings,
  reviewAskSend,
  reviewAskArm,
  reviewAskRecord,
  reviewAskNote,
] as const;
