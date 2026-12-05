/**
 * The worker's half of reviews: a person asks, and the queue does it.
 *
 * A browser cannot put work on the queue — scheduled jobs belong to the worker — so "read them again now"
 * and "post this reply" arrive as events, and these turn them into jobs.
 */
import { executeCommandIn, scheduleJob, taskCreate } from '@hfos/core/server';
import { rows, sql } from '@hfos/db/client';
import { alertOnReview } from '../reminders/alerts';
import { scheduleReviewDraft } from '../reviews/drafts';
import { systemActor, tenantOf, workerMeta } from '../services';
import { workspaceManagers } from './telephony';
import type { EventHandler } from './types';

/** Bring this place's next read forward, without losing the one already queued. */
export const onReviewSyncWanted: EventHandler = async (ctx) => {
  if (!ctx.event.entityId) return;
  const scope = tenantOf(ctx.scope);
  await scheduleJob(
    ctx.tx,
    {
      kind: 'reviews.sync',
      dedupeKey: `reviews:${ctx.event.entityId}`,
      runAt: new Date(),
      payload: { connectionId: ctx.event.entityId },
      workspaceId: scope.workspaceId,
      organizationId: scope.organizationId,
    },
    { pullEarlier: true },
  );
};

/** Somebody answered a review. The words are already kept; this is what puts them where people read them. */
export const onReviewReplied: EventHandler = async (ctx) => {
  if (!ctx.event.entityId) return;
  // An answer to a review on the business's own page is already where people read it: on its website.
  if ((ctx.event.payload as { provider?: string }).provider === 'own') return;
  const scope = tenantOf(ctx.scope);
  await scheduleJob(ctx.tx, {
    kind: 'review.reply_post',
    dedupeKey: `review-reply:${ctx.event.entityId}`,
    runAt: new Date(),
    payload: { reviewId: ctx.event.entityId },
    workspaceId: scope.workspaceId,
    organizationId: scope.organizationId,
  });
};

/**
 * A customer left a review on the business's own page, or told it privately (review.submit_own); one read from Google
 * or Facebook (review.arrived) is the sync's own, and add-ons hear of it. Whoever asked the
 * Assistant to hear about a review of so many stars hears about this one too, a public one gets an answer drafted for
 * a person to OK (reviews/drafts.ts), and something told privately becomes
 * a task due today, so getting back to them doesn't wait on somebody opening Reviews: for the customer's owner when
 * it's matched to one, otherwise for the business's owner.
 */
export const onReviewReceived: EventHandler = async (ctx) => {
  const reviewId = ctx.event.entityId;
  if (!reviewId) return;
  const scope = tenantOf(ctx.scope);
  const [r] = await rows<{
    provider: string;
    rating: number | null;
    body: string | null;
    author_name: string | null;
    shared: boolean;
    contact_email: string | null;
    contact_phone: string | null;
    person_id: string | null;
    owner_user_id: string | null;
  }>(
    ctx.tx,
    sql`select r.provider::text as provider, r.rating, r.body, r.author_name, r.shared, r.contact_email, r.contact_phone, r.person_id,
          p.owner_user_id
        from app.reviews r left join app.people p on p.id = r.person_id
        where r.id = ${reviewId}::uuid and r.workspace_id = ${scope.workspaceId}`,
  );
  // One read from Google or Facebook (review.arrived): the sync sent its alert and drafted its answer already.
  if (!r || r.provider !== 'own') return;
  if (r.shared) {
    await alertOnReview(ctx.db, ctx.tx, scope, {
      id: reviewId,
      rating: r.rating,
      authorName: r.author_name,
      body: r.body,
    });
    // An answer drafted in the business's voice, waiting for a person's OK (the job checks drafts are on).
    await scheduleReviewDraft(ctx.tx, scope, reviewId);
    return;
  }
  const who = r.author_name?.trim() || r.contact_email || r.contact_phone || 'a customer';
  const stars = r.rating === null ? '' : ` (${r.rating === 1 ? '1 star' : `${r.rating} stars`})`;
  const assignee =
    r.owner_user_id ?? (await workspaceManagers(ctx.tx, scope.workspaceId))[0]?.id ?? null;
  const notes = [
    r.body?.trim() ? `What they said: “${r.body.trim()}”` : 'They left stars, no words.',
    r.contact_phone ? `Phone: ${r.contact_phone}` : null,
    r.contact_email ? `Email: ${r.contact_email}` : null,
    'They told you privately on your review page. It’s on Reviews too.',
  ]
    .filter(Boolean)
    .join('\n');
  await executeCommandIn(
    ctx.tx,
    taskCreate,
    {
      workspaceId: scope.workspaceId,
      title: `Get back to ${who} about their feedback${stars}`.slice(0, 200),
      notes: notes.slice(0, 4000),
      dueAt: new Date().toISOString(),
      allDay: true,
      assigneeUserId: assignee,
      personId: r.person_id,
    },
    systemActor(scope),
    workerMeta(null, ctx.event.id),
  );
};
