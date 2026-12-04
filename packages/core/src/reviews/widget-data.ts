/**
 * What a website layout of reviews is worked out from (HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md part 4), read the
 * same way by the editor's query and the worker's public page: the layout's own row, the newest public reviews it
 * could show, and each source's true totals.
 *
 * Never private feedback: what a customer told the business privately was never a review. A review hidden from the
 * website comes with `hidden` set, for the editor to grey out; the public page drops it before anything leaves.
 */
import { and, desc, eq, inArray, isNull, notInArray, or, sql } from 'drizzle-orm';
import type { Tx } from '@hfos/db/client';
import { reviews, reviewWidgets } from '@hfos/db/schema';
import { FormDesign } from '../forms/design';
import type { ReviewSourceName } from '../schemas/review';
import {
  DEFAULT_REVIEW_WIDGET_SETTINGS,
  REVIEW_HIDDEN_NOT_COUNTED,
  type WidgetSourceTotals,
} from './widgets';

/** How far back the editor and the public page look: plenty for any layout's 50 and its picks. */
export const REVIEW_WIDGET_CANDIDATES = 200;

const SOURCES: readonly ReviewSourceName[] = ['google', 'facebook', 'own'];

type WidgetRow = typeof reviewWidgets.$inferSelect;

/** A layout as the screens and the Assistant read it. A design that no longer reads is the business's look. */
export function reviewWidgetOf(row: WidgetRow) {
  const design = row.design === null ? null : FormDesign.safeParse(row.design);
  return {
    id: row.id,
    name: row.name,
    layout: row.layout,
    sources: row.sources.filter((s) => SOURCES.includes(s)),
    minStars: row.minStars,
    wordsOnly: row.wordsOnly,
    maxCount: row.maxCount,
    pinned: row.pinned,
    leaveReview: row.leaveReview,
    design: design?.success ? design.data : DEFAULT_REVIEW_WIDGET_SETTINGS.design,
    embedOrigins: row.embedOrigins,
    archivedAt: row.archivedAt?.toISOString() ?? null,
    updatedAt: row.updatedAt.toISOString(),
  };
}
export type ReviewWidgetShape = ReturnType<typeof reviewWidgetOf>;

/** One layout of this business's, archived or not; null when it isn't theirs. */
export async function loadReviewWidget(
  tx: Tx,
  workspaceId: string,
  widgetId: string,
): Promise<WidgetRow | null> {
  const [row] = await tx
    .select()
    .from(reviewWidgets)
    .where(and(eq(reviewWidgets.id, widgetId), eq(reviewWidgets.workspaceId, workspaceId)));
  return row ?? null;
}

/** The newest public reviews, newest first, with whether each is hidden from the website. */
export async function reviewWidgetCandidates(tx: Tx, workspaceId: string) {
  const list = await tx
    .select({
      id: reviews.id,
      provider: reviews.provider,
      authorName: reviews.authorName,
      authorPhotoUrl: reviews.authorPhotoUrl,
      rating: reviews.rating,
      sentiment: reviews.sentiment,
      body: reviews.body,
      postedAt: reviews.postedAt,
      url: reviews.url,
      replyBody: reviews.replyBody,
      hiddenAt: reviews.hiddenAt,
    })
    .from(reviews)
    .where(and(eq(reviews.workspaceId, workspaceId), eq(reviews.shared, true)))
    .orderBy(desc(reviews.postedAt))
    .limit(REVIEW_WIDGET_CANDIDATES);
  return list.map((r) => ({
    id: r.id,
    provider: r.provider,
    authorName: r.authorName,
    authorPhotoUrl: r.authorPhotoUrl,
    rating: r.rating,
    sentiment: r.sentiment,
    body: r.body,
    postedAt: r.postedAt.toISOString(),
    url: r.url,
    replyBody: r.replyBody,
    hidden: r.hiddenAt !== null,
  }));
}

/**
 * Each source's totals, across every public review it has: what a layout's average and count are worked out from,
 * whatever it filters. Only the hidden ones that were never a customer's review are left out.
 */
export async function reviewWidgetTotals(
  tx: Tx,
  workspaceId: string,
): Promise<Record<ReviewSourceName, WidgetSourceTotals>> {
  const counted = or(
    isNull(reviews.hiddenAt),
    isNull(reviews.hiddenReason),
    notInArray(reviews.hiddenReason, [...REVIEW_HIDDEN_NOT_COUNTED]),
  );
  const list = await tx
    .select({
      provider: reviews.provider,
      starSum: sql<number>`coalesce(sum(${reviews.rating}) filter (where ${reviews.rating} is not null), 0)::int`,
      starred: sql<number>`count(*) filter (where ${reviews.rating} is not null)::int`,
      recommended: sql<number>`count(*) filter (where ${reviews.rating} is null and ${reviews.sentiment} = 'positive')::int`,
      notRecommended: sql<number>`count(*) filter (where ${reviews.rating} is null and ${reviews.sentiment} = 'negative')::int`,
    })
    .from(reviews)
    .where(
      and(
        eq(reviews.workspaceId, workspaceId),
        eq(reviews.shared, true),
        inArray(reviews.provider, [...SOURCES]),
        counted,
      ),
    )
    .groupBy(reviews.provider);
  const zero: WidgetSourceTotals = { starSum: 0, starred: 0, recommended: 0, notRecommended: 0 };
  const out = { google: zero, facebook: zero, own: zero } as Record<
    ReviewSourceName,
    WidgetSourceTotals
  >;
  for (const r of list)
    out[r.provider] = {
      starSum: r.starSum,
      starred: r.starred,
      recommended: r.recommended,
      notRecommended: r.notRecommended,
    };
  return out;
}
