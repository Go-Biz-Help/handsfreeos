/**
 * Connecting the places a business's public reviews actually live, and answering them.
 *
 * The reviews a CRM shows are never the CRM's: they belong to Google and to Facebook. So none of this
 * copies reviews from anywhere — it connects to the source, and a business that leaves HandsFreeOS one day
 * takes nothing away from Google either. No token ever reaches a browser: the sign-in happens on the
 * worker, and everything here only ever names a place and a state.
 */
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { and, eq, isNull, or, sql } from 'drizzle-orm';
import { people, reviewAskSettings, reviewAsks, reviewConnections, reviews } from '@hfos/db/schema';
import { normalizePhone } from '../crm/phone';
import { HfosError } from '../errors';
import { requireHuman } from '../kernel/actor';
import { defineCommand } from '../kernel/define';
import { scheduleJob } from '../messaging/store';
import {
  ReviewActivateInput,
  ReviewArrivedInput,
  ReviewArrivedOutput,
  ReviewConnectInput,
  ReviewConnectOutput,
  ReviewConnectionOutput,
  ReviewDisconnectInput,
  ReviewDismissDraftInput,
  ReviewDraftOutput,
  ReviewFailInput,
  ReviewHideInput,
  ReviewReplyInput,
  ReviewReplyOutput,
  ReviewSaveDraftInput,
  ReviewSetAnswerDraftsInput,
  ReviewSetAnswerDraftsOutput,
  ReviewShowInput,
  ReviewSubmitOwnInput,
  ReviewSubmitOwnOutput,
  ReviewSyncNowInput,
  ReviewVisibilityOutput,
} from '../schemas/review';

const inWorkspace = (i: { workspaceId: string }) => ({
  kind: 'workspace' as const,
  workspaceId: i.workspaceId,
});
/** A sign-in link lasts ten minutes, the same as every other one here. */
const STATE_TTL_MS = 10 * 60_000;
const sha256Hex = (value: string) => createHash('sha256').update(value).digest('hex');

export const reviewConnectionConnect = defineCommand({
  name: 'review_connection.connect',
  description:
    'Start connecting a Google Business Profile or a Facebook Page, so the reviews people leave show here and can be answered from here. Returns a one-time state; the browser signs in through the worker.',
  risk: 2,
  input: ReviewConnectInput,
  output: ReviewConnectOutput,
  permission: 'reviews.manage',
  scope: inWorkspace,
  emits: ['review_connection.connect_started'],
  // The state is a one-time secret: never kept in a stored answer.
  shownOnce: ['state'],
  async handler(ctx, input) {
    const me = requireHuman(ctx);
    const state = randomBytes(32).toString('base64url');
    const [row] = await ctx.tx
      .insert(reviewConnections)
      .values({
        workspaceId: ctx.scope.workspaceId!,
        provider: input.provider,
        status: 'pending',
        oauthStateHash: sha256Hex(state),
        oauthStateExpiresAt: new Date(Date.now() + STATE_TTL_MS),
        createdBy: me.userId,
      })
      .returning({ id: reviewConnections.id });
    if (!row) throw HfosError.forbidden();
    await ctx.emit({
      type: 'review_connection.connect_started',
      entityType: 'review_connection',
      entityId: row.id,
      payload: { provider: input.provider },
      broadcast: false,
    });
    return { connectionId: row.id, state };
  },
});

export const reviewConnectionActivate = defineCommand({
  name: 'review_connection.activate',
  description:
    'Worker: somebody signed in and chose which place. Any earlier connection to the same place steps down, so reviews never arrive twice.',
  risk: 1,
  input: ReviewActivateInput,
  output: ReviewConnectionOutput,
  permission: 'reviews.manage',
  scope: inWorkspace,
  emits: ['review_connection.connected'],
  actors: ['system'],
  async handler(ctx, input) {
    const workspaceId = ctx.scope.workspaceId!;
    const [c] = await ctx.tx
      .select()
      .from(reviewConnections)
      .where(
        and(
          eq(reviewConnections.id, input.connectionId),
          eq(reviewConnections.workspaceId, workspaceId),
        ),
      );
    if (!c) throw HfosError.notFound('That connection is not here.');
    if (c.status !== 'pending')
      throw HfosError.rule(
        'review_connection_not_pending',
        409,
        'This place is not waiting to connect.',
      );
    const now = new Date();
    // The same place connected twice would read every review twice. The older one steps down first.
    await ctx.tx
      .update(reviewConnections)
      .set({
        status: 'disconnected',
        disconnectedAt: now,
        disconnectedReason: 'replaced',
        tokenEnc: null,
        pkceVerifierEnc: null,
        nextSyncAt: null,
      })
      .where(
        and(
          eq(reviewConnections.workspaceId, workspaceId),
          eq(reviewConnections.provider, c.provider),
          eq(reviewConnections.externalAccountId, input.externalAccountId),
          sql`${reviewConnections.status} <> 'disconnected'`,
          sql`${reviewConnections.id} <> ${c.id}`,
        ),
      );
    await ctx.tx
      .update(reviewConnections)
      .set({
        status: 'connected',
        externalAccountId: input.externalAccountId,
        displayName: input.displayName,
        publicUrl: input.publicUrl,
        // Only Google's, and only an https one: the review page offers it to customers.
        reviewUrl:
          c.provider === 'google' && input.reviewUrl && /^https:\/\//.test(input.reviewUrl)
            ? input.reviewUrl
            : null,
        scopes: input.scopes,
        oauthStateHash: null,
        oauthStateExpiresAt: null,
        pkceVerifierEnc: null,
        failures: 0,
        lastError: null,
        connectedAt: now,
        // Read straight away, so the list is not empty the moment somebody connects it.
        nextSyncAt: now,
      })
      .where(eq(reviewConnections.id, c.id));
    await scheduleJob(ctx.tx, {
      kind: 'reviews.sync',
      dedupeKey: `reviews:${c.id}`,
      runAt: now,
      payload: { connectionId: c.id },
      workspaceId,
      organizationId: ctx.scope.organizationId,
    });
    // Never the token: the event names the place and the provider only.
    await ctx.emit({
      type: 'review_connection.connected',
      entityType: 'review_connection',
      entityId: c.id,
      payload: { provider: c.provider, displayName: input.displayName },
    });
    return { connectionId: c.id };
  },
});

export const reviewConnectionFail = defineCommand({
  name: 'review_connection.fail',
  description:
    'Worker: reading reviews from this place stopped working. A sign-in that has expired asks to be connected again rather than retrying forever.',
  risk: 1,
  input: ReviewFailInput,
  output: ReviewConnectionOutput,
  permission: 'reviews.manage',
  scope: inWorkspace,
  emits: ['review_connection.needs_attention'],
  actors: ['system'],
  async handler(ctx, input) {
    await ctx.tx
      .update(reviewConnections)
      .set({
        status: input.needsPerson ? 'needs_attention' : 'connected',
        lastError: input.reason.slice(0, 2000),
        ...(input.needsPerson ? { nextSyncAt: null } : {}),
      })
      .where(
        and(
          eq(reviewConnections.id, input.connectionId),
          eq(reviewConnections.workspaceId, ctx.scope.workspaceId!),
        ),
      );
    if (input.needsPerson)
      await ctx.emit({
        type: 'review_connection.needs_attention',
        entityType: 'review_connection',
        entityId: input.connectionId,
        payload: { reason: input.reason.slice(0, 200) },
      });
    return { connectionId: input.connectionId };
  },
});

export const reviewConnectionDisconnect = defineCommand({
  name: 'review_connection.disconnect',
  description:
    'Stop reading reviews from this place. HandsFreeOS forgets the sign-in; the reviews already here stay, and so does every one of them on Google or Facebook.',
  risk: 2,
  input: ReviewDisconnectInput,
  output: ReviewConnectionOutput,
  permission: 'reviews.manage',
  scope: inWorkspace,
  emits: ['review_connection.disconnected'],
  async handler(ctx, input) {
    const [c] = await ctx.tx
      .update(reviewConnections)
      .set({
        status: 'disconnected',
        disconnectedAt: new Date(),
        disconnectedReason: 'person',
        tokenEnc: null,
        tokenKeyId: null,
        pkceVerifierEnc: null,
        oauthStateHash: null,
        oauthStateExpiresAt: null,
        nextSyncAt: null,
      })
      .where(
        and(
          eq(reviewConnections.id, input.connectionId),
          eq(reviewConnections.workspaceId, ctx.scope.workspaceId!),
          sql`${reviewConnections.status} <> 'disconnected'`,
        ),
      )
      .returning({ id: reviewConnections.id });
    if (!c)
      throw HfosError.notFound(
        'That place isn’t connected anymore. It may already have been disconnected. Refresh Reviews to see where it stands.',
      );
    await ctx.emit({
      type: 'review_connection.disconnected',
      entityType: 'review_connection',
      entityId: c.id,
      payload: {},
    });
    return { connectionId: c.id };
  },
});

export const reviewConnectionSyncNow = defineCommand({
  name: 'review_connection.sync_now',
  description: 'Ask this place for new reviews now, instead of waiting for the next hourly read.',
  risk: 1,
  input: ReviewSyncNowInput,
  output: ReviewConnectionOutput,
  permission: 'reviews.manage',
  scope: inWorkspace,
  emits: ['review_connection.sync_requested'],
  async handler(ctx, input) {
    const [c] = await ctx.tx
      .select({ id: reviewConnections.id, status: reviewConnections.status })
      .from(reviewConnections)
      .where(
        and(
          eq(reviewConnections.id, input.connectionId),
          eq(reviewConnections.workspaceId, ctx.scope.workspaceId!),
        ),
      );
    if (!c)
      throw HfosError.notFound(
        'That place isn’t there anymore. Refresh Reviews to see what’s connected.',
      );
    if (c.status === 'disconnected')
      throw HfosError.rule(
        'review_connection_gone',
        409,
        'That place isn’t connected anymore, so there’s nothing to check. Connect it again on Reviews.',
      );
    // The worker brings the read forward when it sees this: the queue is the worker's, not a browser's.
    await ctx.emit({
      type: 'review_connection.sync_requested',
      entityType: 'review_connection',
      entityId: c.id,
      payload: {},
      broadcast: false,
    });
    return { connectionId: c.id };
  },
});

export const reviewReply = defineCommand({
  name: 'review.reply',
  description:
    'Answer a review where people will read it. The words are kept here first and posted after, so a provider having a bad morning delays the answer rather than losing it. An answer to a review on the business’s own page is kept here and shows under it on the business’s website.',
  risk: 2,
  input: ReviewReplyInput,
  output: ReviewReplyOutput,
  permission: 'reviews.manage',
  scope: inWorkspace,
  emits: ['review.replied'],
  async handler(ctx, input) {
    const workspaceId = ctx.scope.workspaceId!;
    // An answer that can't be posted would sit here looking sent: Facebook doesn't let apps answer, and a
    // connection that has lost its sign-in has nothing to post with.
    const [found] = await ctx.tx
      .select({
        provider: reviews.provider,
        shared: reviews.shared,
        status: reviewConnections.status,
      })
      .from(reviews)
      .leftJoin(reviewConnections, eq(reviewConnections.id, reviews.connectionId))
      .where(and(eq(reviews.id, input.reviewId), eq(reviews.workspaceId, workspaceId)));
    if (!found)
      throw HfosError.notFound(
        'That review isn’t there anymore. It may have been taken down where it was posted. Refresh Reviews and try again.',
      );
    if (found.provider === 'facebook')
      throw HfosError.conflict(
        'Facebook doesn’t let apps answer reviews, so this one is answered on Facebook itself.',
        'review_not_answerable',
      );
    // Told privately: there's nowhere public to answer it. The way back to them is their email or phone.
    if (found.provider === 'own' && !found.shared)
      throw HfosError.conflict(
        'This was told to you privately, so there’s nowhere public to answer it. Get back to them by email or phone, from the details beside it on Reviews.',
        'review_not_answerable',
      );
    // An answer to a review on the business's own page is kept here and shows under it on the business's website.
    if (
      found.provider === 'google' &&
      found.status !== 'connected' &&
      found.status !== 'needs_attention'
    )
      throw HfosError.conflict(
        found.status === 'pending'
          ? 'Google is still connecting, so this answer can’t go up yet. Finish signing in to Google on Reviews, then answer it.'
          : 'Google isn’t connected anymore, so this answer can’t go up. Connect Google again on Reviews, then answer it.',
        'review_not_answerable',
      );
    const [row] = await ctx.tx
      .update(reviews)
      .set({
        replyBody: input.body,
        replyPostedAt: new Date(),
        replyBy: requireHuman(ctx).userId,
        // A drafted answer has done its job once there's an answer, the draft's words or the person's own.
        replyDraft: null,
        replyDraftedAt: null,
      })
      .where(and(eq(reviews.id, input.reviewId), eq(reviews.workspaceId, workspaceId)))
      .returning({ id: reviews.id, provider: reviews.provider });
    if (!row)
      throw HfosError.notFound(
        'That review isn’t there anymore. It may have been taken down where it was posted. Refresh Reviews and try again.',
      );
    // Kept here first and posted after: the worker takes it from this event.
    await ctx.emit({
      type: 'review.replied',
      entityType: 'review',
      entityId: row.id,
      payload: { provider: row.provider },
    });
    return { reviewId: row.id };
  },
});

/** Contact details as typed on a signed-out page: trimmed, and only when they look like what they claim to be. */
const EMAIL_LIKE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const cleanEmail = (v: string | null): string | null => {
  const t = v?.trim().toLowerCase() ?? '';
  return t && EMAIL_LIKE.test(t) ? t : null;
};

export const reviewSubmitOwn = defineCommand({
  name: 'review.submit_own',
  description:
    'Worker: a customer left a review on the business’s own review page, or told it privately (low stars). Kept as an own review; matched to the customer when their email or phone belongs to exactly one.',
  risk: 1,
  input: ReviewSubmitOwnInput,
  output: ReviewSubmitOwnOutput,
  permission: 'reviews.manage',
  scope: inWorkspace,
  emits: ['review.received'],
  actors: ['system'],
  async handler(ctx, input) {
    const workspaceId = ctx.scope.workspaceId!;
    const email = cleanEmail(input.contactEmail);
    const phone = normalizePhone(input.contactPhone);
    // Through their personal link: it's them, a real customer, whatever they typed.
    const [ask] = input.askId
      ? await ctx.tx
          .select({ id: reviewAsks.id, personId: reviewAsks.personId })
          .from(reviewAsks)
          .where(and(eq(reviewAsks.id, input.askId), eq(reviewAsks.workspaceId, workspaceId)))
      : [];
    // Who it is, only when exactly one customer has that email or phone: a guess would put a stranger's words on
    // somebody's record.
    let personId: string | null = ask?.personId ?? null;
    if (!personId && (email || phone)) {
      const found = await ctx.tx
        .select({ id: people.id })
        .from(people)
        .where(
          and(
            eq(people.workspaceId, workspaceId),
            isNull(people.archivedAt),
            or(
              ...(email ? [sql`${people.email} = ${email}::extensions.citext`] : []),
              ...(phone ? [eq(people.phoneE164, phone)] : []),
            ),
          ),
        )
        .limit(2);
      if (found.length === 1) personId = found[0]!.id;
    }
    const body = input.body?.trim() || null;
    const [row] = await ctx.tx
      .insert(reviews)
      .values({
        workspaceId,
        connectionId: null,
        provider: 'own',
        externalId: randomUUID(),
        authorName: input.authorName?.trim() || null,
        rating: input.rating,
        body,
        postedAt: new Date(),
        personId,
        shared: input.shared,
        contactEmail: email,
        // As typed when it isn't a number we can read: the business still sees what they wrote.
        contactPhone: phone ?? (input.contactPhone?.trim() || null),
        askId: ask?.id ?? null,
      })
      .returning({ id: reviews.id });
    if (!row) throw HfosError.forbidden();
    // What came of the ask: the first thing they did with it stands.
    if (ask)
      await ctx.tx
        .update(reviewAsks)
        .set({
          outcome: input.shared ? 'posted' : 'private',
          outcomeAt: new Date(),
          openedAt: sql`coalesce(${reviewAsks.openedAt}, now())`,
        })
        .where(and(eq(reviewAsks.id, ask.id), isNull(reviewAsks.outcome)));
    // Never what they wrote: the event names the stars and whether it was private, and the worker reads the rest.
    await ctx.emit({
      type: 'review.received',
      entityType: 'review',
      entityId: row.id,
      payload: {
        provider: 'own',
        rating: input.rating,
        shared: input.shared,
        personId,
        askId: ask?.id ?? null,
      },
    });
    return { reviewId: row.id };
  },
});

export const reviewHide = defineCommand({
  name: 'review.hide',
  description:
    'Keep a review written on the business’s own review page off its website, with why: spam, rude, not about the business, someone’s private details, or not a real customer. The review stays here for the team, and Show puts it back. Honest bad reviews stay up: hiding them breaks the FTC’s rules.',
  risk: 2,
  input: ReviewHideInput,
  output: ReviewVisibilityOutput,
  permission: 'reviews.manage',
  scope: inWorkspace,
  emits: ['review.hidden'],
  async handler(ctx, input) {
    const workspaceId = ctx.scope.workspaceId!;
    const [found] = await ctx.tx
      .select({ provider: reviews.provider, hiddenAt: reviews.hiddenAt })
      .from(reviews)
      .where(and(eq(reviews.id, input.reviewId), eq(reviews.workspaceId, workspaceId)));
    if (!found)
      throw HfosError.notFound('That review isn’t there anymore. Refresh Reviews and try again.');
    if (found.provider !== 'own')
      throw HfosError.conflict(
        found.provider === 'google'
          ? 'Google’s reviews stay on Google, so they can’t be hidden from here.'
          : 'Facebook’s reviews stay on Facebook, so they can’t be hidden from here.',
        'review_not_hideable',
      );
    await ctx.tx
      .update(reviews)
      .set({
        hiddenAt: found.hiddenAt ?? new Date(),
        hiddenReason: input.reason,
        hiddenBy: requireHuman(ctx).userId,
      })
      .where(and(eq(reviews.id, input.reviewId), eq(reviews.workspaceId, workspaceId)));
    await ctx.emit({
      type: 'review.hidden',
      entityType: 'review',
      entityId: input.reviewId,
      payload: { reason: input.reason },
    });
    return { reviewId: input.reviewId };
  },
});

export const reviewShow = defineCommand({
  name: 'review.show',
  description: 'Put a hidden review from the business’s own review page back on its website.',
  risk: 1,
  input: ReviewShowInput,
  output: ReviewVisibilityOutput,
  permission: 'reviews.manage',
  scope: inWorkspace,
  emits: ['review.shown'],
  async handler(ctx, input) {
    const [row] = await ctx.tx
      .update(reviews)
      .set({ hiddenAt: null, hiddenReason: null, hiddenBy: null })
      .where(
        and(
          eq(reviews.id, input.reviewId),
          eq(reviews.workspaceId, ctx.scope.workspaceId!),
          eq(reviews.provider, 'own'),
        ),
      )
      .returning({ id: reviews.id });
    if (!row)
      throw HfosError.notFound('That review isn’t there anymore. Refresh Reviews and try again.');
    await ctx.emit({
      type: 'review.shown',
      entityType: 'review',
      entityId: row.id,
      payload: {},
    });
    return { reviewId: row.id };
  },
});

/** Where an answer can go up from here: Google's, and a review on the business's own page told for everyone. */
const answerable = and(
  isNull(reviews.replyBody),
  eq(reviews.shared, true),
  or(eq(reviews.provider, 'google'), eq(reviews.provider, 'own')),
);

export const reviewSaveDraft = defineCommand({
  name: 'review.save_draft',
  description:
    'Worker: an answer the AI drafted in the business’s voice for a new public review, kept beside it on Reviews until a person posts it, changes it or dismisses it. Never posted from here. Kept only while the review has no answer and no draft.',
  risk: 0,
  input: ReviewSaveDraftInput,
  output: ReviewDraftOutput,
  permission: 'reviews.manage',
  scope: inWorkspace,
  emits: ['review.drafted'],
  actors: ['system'],
  async handler(ctx, input) {
    const [row] = await ctx.tx
      .update(reviews)
      .set({ replyDraft: input.body, replyDraftedAt: new Date() })
      .where(
        and(
          eq(reviews.id, input.reviewId),
          eq(reviews.workspaceId, ctx.scope.workspaceId!),
          isNull(reviews.replyDraft),
          answerable,
        ),
      )
      .returning({ id: reviews.id });
    // Answered, or drafted, while the AI wrote: whatever is there stands.
    if (!row) return { reviewId: input.reviewId, saved: false };
    await ctx.emit({
      type: 'review.drafted',
      entityType: 'review',
      entityId: row.id,
      payload: {},
    });
    return { reviewId: row.id, saved: true };
  },
});

export const reviewDismissDraft = defineCommand({
  name: 'review.dismiss_draft',
  description:
    'Throw away the answer the AI drafted for a review. The review waits for an answer as before; nothing was ever posted.',
  risk: 1,
  input: ReviewDismissDraftInput,
  output: ReviewDraftOutput,
  permission: 'reviews.manage',
  scope: inWorkspace,
  emits: ['review.draft_dismissed'],
  async handler(ctx, input) {
    const [row] = await ctx.tx
      .update(reviews)
      .set({ replyDraft: null, replyDraftedAt: null })
      .where(and(eq(reviews.id, input.reviewId), eq(reviews.workspaceId, ctx.scope.workspaceId!)))
      .returning({ id: reviews.id });
    if (!row)
      throw HfosError.notFound(
        'That review isn’t there anymore. It may have been taken down where it was posted. Refresh Reviews and try again.',
      );
    await ctx.emit({
      type: 'review.draft_dismissed',
      entityType: 'review',
      entityId: row.id,
      payload: {},
    });
    return { reviewId: row.id, saved: false };
  },
});

export const reviewSetAnswerDrafts = defineCommand({
  name: 'review.set_answer_drafts',
  description:
    'Turn answer drafts on or off: whether each new Google review, and each review left on the business’s own page, gets an answer drafted in the business’s voice for a person to post. On to start. Drafts already waiting stay.',
  risk: 1,
  input: ReviewSetAnswerDraftsInput,
  output: ReviewSetAnswerDraftsOutput,
  permission: 'reviews.manage',
  scope: inWorkspace,
  emits: ['review.answer_drafts_set'],
  async handler(ctx, input) {
    const workspaceId = ctx.scope.workspaceId!;
    const values = { draftAnswers: input.on, updatedBy: requireHuman(ctx).userId };
    await ctx.tx
      .insert(reviewAskSettings)
      .values({ workspaceId, ...values })
      .onConflictDoUpdate({ target: reviewAskSettings.workspaceId, set: values });
    await ctx.emit({
      type: 'review.answer_drafts_set',
      entityType: 'workspace',
      entityId: workspaceId,
      payload: { on: input.on },
    });
    return { on: input.on };
  },
});

/**
 * A review the worker just read from Google or Facebook, new and posted lately (reviews/sync.ts): said as
 * `review.received`, as one left on the business's own page is, so whatever hears of new reviews hears of it too.
 * An add-on, say: Design Studio draws a 5-star one into a picture for a social post. The sync sends the alert and
 * drafts the answer itself, so the worker's own handler leaves a review from elsewhere to it.
 */
export const reviewArrived = defineCommand({
  name: 'review.arrived',
  description:
    'Worker: a new review it just read from Google or Facebook, posted lately, told to whatever hears of new reviews (an add-on may make a 5-star one into a social post waiting for an OK). Changes nothing.',
  risk: 0,
  input: ReviewArrivedInput,
  output: ReviewArrivedOutput,
  permission: 'reviews.manage',
  scope: inWorkspace,
  emits: ['review.received'],
  actors: ['system'],
  async handler(ctx, input) {
    const [r] = await ctx.tx
      .select({ id: reviews.id, provider: reviews.provider, rating: reviews.rating })
      .from(reviews)
      .where(and(eq(reviews.id, input.reviewId), eq(reviews.workspaceId, ctx.scope.workspaceId!)));
    // One on the business's own page is told as it's kept (review.submit_own).
    if (!r || r.provider === 'own') return { reviewId: input.reviewId, told: false };
    // Never what they wrote, as for one on the business's own page: the stars, and where it's from.
    await ctx.emit({
      type: 'review.received',
      entityType: 'review',
      entityId: r.id,
      payload: {
        provider: r.provider,
        rating: r.rating,
        shared: true,
        personId: null,
        askId: null,
      },
    });
    return { reviewId: r.id, told: true };
  },
});

export const reviewCommands = [
  reviewConnectionConnect,
  reviewConnectionActivate,
  reviewConnectionFail,
  reviewConnectionDisconnect,
  reviewConnectionSyncNow,
  reviewReply,
  reviewSubmitOwn,
  reviewHide,
  reviewShow,
  reviewSaveDraft,
  reviewDismissDraft,
  reviewSetAnswerDrafts,
  reviewArrived,
] as const;
