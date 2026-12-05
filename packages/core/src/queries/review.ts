/** What customers said in public, as the Reviews screen reads it. */
import { and, desc, eq, inArray, isNull, lt, notInArray, or, sql } from 'drizzle-orm';
import {
  bookingSites,
  reviewAskSettings,
  reviewConnections,
  reviews,
  workspaces,
} from '@hfos/db/schema';
import { defineQuery } from '../kernel/define';
import { googleReviewLinkOf } from '../reviews/google-link';
import { REVIEW_HIDDEN_NOT_COUNTED } from '../reviews/widgets';
import { ReviewListInput, ReviewListOutput } from '../schemas/review';

/**
 * Facebook answers a recommendation as a comment on a story, which its API will not let an app post. A review on
 * the business's own page is answered here, and the answer shows under it on the business's website.
 */
const CAN_REPLY: Record<'google' | 'facebook' | 'own', boolean> = {
  google: true,
  facebook: false,
  own: true,
};

export const reviewList = defineQuery({
  name: 'review.list',
  description:
    'Reviews from the connected Google Business Profile and Facebook Page and from the business’s own review page, newest first, with what the whole of it looks like, which ones nobody has answered, the answers the AI drafted waiting for an OK, and what customers told the business privately.',
  input: ReviewListInput,
  output: ReviewListOutput,
  // The whole team reads what customers said about them; answering is the business's own decision.
  permission: 'records.read',
  scope: (i) => ({ kind: 'workspace', workspaceId: i.workspaceId }),
  async handler(ctx, input) {
    const where = [eq(reviews.workspaceId, input.workspaceId)];
    // Private feedback has nothing public to answer, so it's never in the unanswered list.
    if (input.unansweredOnly) where.push(isNull(reviews.replyBody), eq(reviews.shared, true));
    if (input.privateOnly) where.push(eq(reviews.shared, false));
    if (input.provider) where.push(eq(reviews.provider, input.provider));
    if (input.before) where.push(lt(reviews.postedAt, new Date(input.before)));
    const list = await ctx.tx
      .select()
      .from(reviews)
      .where(and(...where))
      .orderBy(desc(reviews.postedAt))
      .limit(input.limit);

    /**
     * Named columns, not `*`: a browser is granted the ones a person may read and none of the sign-in, so
     * asking for everything would be asking for the token and being refused — which is the grant working.
     */
    const places = await ctx.tx
      .select({
        id: reviewConnections.id,
        provider: reviewConnections.provider,
        status: reviewConnections.status,
        displayName: reviewConnections.displayName,
        publicUrl: reviewConnections.publicUrl,
        reviewUrl: reviewConnections.reviewUrl,
        lastSyncedAt: reviewConnections.lastSyncedAt,
        lastError: reviewConnections.lastError,
      })
      .from(reviewConnections)
      .where(
        and(
          eq(reviewConnections.workspaceId, input.workspaceId),
          inArray(reviewConnections.status, ['pending', 'connected', 'needs_attention']),
        ),
      )
      .orderBy(reviewConnections.provider);

    /**
     * Counted across everything, not just this page, because "4.8 from 132" is the sentence a business
     * wants and a page of fifty cannot tell it.
     */
    // The public ones only: private feedback was never a review, and a hidden one has nothing to answer.
    const isPublic = sql`(${reviews.shared} and ${reviews.hiddenAt} is null)`;
    // Counted the way the business's website counts them (reviews/widgets.ts): a review hidden for its words still
    // counts its stars, so hiding never improves the number; spam and the like never were reviews.
    const counted = and(
      eq(reviews.shared, true),
      or(
        isNull(reviews.hiddenAt),
        notInArray(reviews.hiddenReason, [...REVIEW_HIDDEN_NOT_COUNTED]),
      ),
    );
    const [totals] = await ctx.tx
      .select({
        total: sql<number>`count(*) filter (where ${counted})::int`,
        // Only where there are stars to average: a thumb is not a number.
        average: sql<
          string | null
        >`round(avg(${reviews.rating}) filter (where ${reviews.rating} is not null and ${counted}), 2)`,
        recommended: sql<number>`count(*) filter (where ${reviews.sentiment} = 'positive')::int`,
        notRecommended: sql<number>`count(*) filter (where ${reviews.sentiment} = 'negative')::int`,
        unanswered: sql<number>`count(*) filter (where ${reviews.replyBody} is null and ${isPublic})::int`,
        privateFeedback: sql<number>`count(*) filter (where not ${reviews.shared})::int`,
        drafted: sql<number>`count(*) filter (where ${reviews.replyDraft} is not null and ${reviews.replyBody} is null and ${isPublic})::int`,
      })
      .from(reviews)
      .where(eq(reviews.workspaceId, input.workspaceId));

    // The business's own review page: its pages' name, and the Google link it offers everyone.
    const [site] = await ctx.tx
      .select({ slug: bookingSites.slug })
      .from(bookingSites)
      .where(eq(bookingSites.workspaceId, input.workspaceId));
    const [ws] = await ctx.tx
      .select({ settings: workspaces.settings })
      .from(workspaces)
      .where(eq(workspaces.id, input.workspaceId));
    // Answer drafts are on until the business turns them off (no settings row yet: on).
    const [drafts] = await ctx.tx
      .select({ on: reviewAskSettings.draftAnswers })
      .from(reviewAskSettings)
      .where(eq(reviewAskSettings.workspaceId, input.workspaceId));

    return {
      reviews: list.map((r) => ({
        id: r.id,
        provider: r.provider,
        authorName: r.authorName,
        authorPhotoUrl: r.authorPhotoUrl,
        rating: r.rating,
        sentiment: r.sentiment,
        body: r.body,
        postedAt: r.postedAt.toISOString(),
        url: r.url,
        personId: r.personId,
        replyBody: r.replyBody,
        replyPostedAt: r.replyPostedAt?.toISOString() ?? null,
        canReply: CAN_REPLY[r.provider] && r.shared,
        shared: r.shared,
        contactEmail: r.contactEmail,
        contactPhone: r.contactPhone,
        hiddenAt: r.hiddenAt?.toISOString() ?? null,
        hiddenReason: r.hiddenReason,
        // Only while it's still waiting for an answer: once there's one, the draft has done its job.
        replyDraft: r.replyBody ? null : r.replyDraft,
      })),
      connections: places.map((c) => ({
        id: c.id,
        provider: c.provider,
        status: c.status,
        displayName: c.displayName,
        publicUrl: c.publicUrl,
        lastSyncedAt: c.lastSyncedAt?.toISOString() ?? null,
        lastError: c.lastError,
      })),
      summary: {
        total: totals?.total ?? 0,
        averageRating:
          totals?.average === null || totals?.average === undefined ? null : Number(totals.average),
        recommended: totals?.recommended ?? 0,
        notRecommended: totals?.notRecommended ?? 0,
        unanswered: totals?.unanswered ?? 0,
        privateFeedback: totals?.privateFeedback ?? 0,
        drafted: totals?.drafted ?? 0,
      },
      answerDrafts: drafts?.on ?? true,
      page: site
        ? {
            site: String(site.slug),
            // Settings → Workspace's review link, or the one Google gave when it was connected (part 3).
            googleLink: googleReviewLinkOf(
              ws?.settings,
              places.find((c) => c.provider === 'google' && c.status !== 'pending')?.reviewUrl,
            ),
          }
        : null,
    };
  },
});

export const reviewQueries = [reviewList] as const;
