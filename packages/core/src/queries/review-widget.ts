/**
 * Reviews → On your website (HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md part 4): the business's layouts of reviews,
 * and one of them with everything its editor previews from.
 */
import { desc, eq } from 'drizzle-orm';
import { bookingSites, reviewWidgets } from '@hfos/db/schema';
import { HfosError } from '../errors';
import { defineQuery } from '../kernel/define';
import {
  loadReviewWidget,
  reviewWidgetCandidates,
  reviewWidgetOf,
  reviewWidgetSeen,
  reviewWidgetTotals,
} from '../reviews/widget-data';
import {
  ReviewWidgetGetInput,
  ReviewWidgetGetOutput,
  ReviewWidgetListInput,
  ReviewWidgetListOutput,
} from '../schemas/review';

export const reviewWidgetList = defineQuery({
  name: 'review_widget.list',
  description:
    'Reviews → On your website: the layouts of reviews the business has for its own website, newest first, each with its layout (a floating badge or a pop-up says which corner), what it shows (sources, at least how many stars, words only, words or team members it must mention, how many, picked ones), its look, the sites allowed to show it, and how often it was seen on a website and clicked in the last 30 days; archived ones carry when.',
  input: ReviewWidgetListInput,
  output: ReviewWidgetListOutput,
  permission: 'records.read',
  scope: (i) => ({ kind: 'workspace', workspaceId: i.workspaceId }),
  async handler(ctx, input) {
    const list = await ctx.tx
      .select()
      .from(reviewWidgets)
      .where(eq(reviewWidgets.workspaceId, input.workspaceId))
      .orderBy(desc(reviewWidgets.createdAt));
    const seen = await reviewWidgetSeen(ctx.tx, input.workspaceId);
    return { widgets: list.map((w) => reviewWidgetOf(w, seen.get(w.id))) };
  },
});

export const reviewWidgetGet = defineQuery({
  name: 'review_widget.get',
  description:
    'One layout of reviews for the business’s website, with the newest public reviews it could show (hidden ones marked), each source’s true totals for its average and count, how often it was seen on a website and clicked in the last 30 days, and the business’s pages’ name for its code.',
  input: ReviewWidgetGetInput,
  output: ReviewWidgetGetOutput,
  permission: 'records.read',
  scope: (i) => ({ kind: 'workspace', workspaceId: i.workspaceId }),
  async handler(ctx, input) {
    const row = await loadReviewWidget(ctx.tx, input.workspaceId, input.widgetId);
    if (!row)
      throw HfosError.notFound(
        'That layout isn’t there anymore. Open Reviews → On your website and pick it again.',
      );
    const [candidates, totals, seen, [site]] = await Promise.all([
      reviewWidgetCandidates(ctx.tx, input.workspaceId),
      reviewWidgetTotals(ctx.tx, input.workspaceId),
      reviewWidgetSeen(ctx.tx, input.workspaceId, [row.id]),
      ctx.tx
        .select({ slug: bookingSites.slug })
        .from(bookingSites)
        .where(eq(bookingSites.workspaceId, input.workspaceId)),
    ]);
    return {
      widget: reviewWidgetOf(row, seen.get(row.id)),
      candidates,
      totals,
      site: site ? String(site.slug) : null,
    };
  },
});

export const reviewWidgetQueries = [reviewWidgetList, reviewWidgetGet] as const;
