/**
 * Reviews on the business's own website (HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md part 4): making a layout,
 * changing what it shows and how it looks, and taking it down.
 *
 * A change shows on the business's site at once: there is no draft to publish, because a layout's whole job is to
 * show reviews that already are public. Honest by design (the owner, 2026-12-04): a layout may show only reviews with
 * at least so many stars, but the average and count beside them are always the true ones (reviews/widgets.ts).
 */
import { and, eq, inArray } from 'drizzle-orm';
import { reviews, reviewWidgets } from '@hfos/db/schema';
import { normalizeChatOrigins } from '../chat/origins';
import { HfosError } from '../errors';
import { requireHuman } from '../kernel/actor';
import { defineCommand } from '../kernel/define';
import { loadReviewWidget } from '../reviews/widget-data';
import { DEFAULT_REVIEW_WIDGET_SETTINGS } from '../reviews/widgets';
import {
  ReviewWidgetArchiveInput,
  ReviewWidgetCreateInput,
  ReviewWidgetOutput,
  ReviewWidgetUpdateInput,
} from '../schemas/review';

const inWorkspace = (i: { workspaceId: string }) => ({
  kind: 'workspace' as const,
  workspaceId: i.workspaceId,
});

const gone = () =>
  HfosError.notFound(
    'That layout isn’t there anymore. Open Reviews → On your website and pick it again.',
  );

/** The typed sites as exact addresses with their www twins (chat/origins.ts); a refusal names the one it's about. */
function sitesOrThrow(typed: readonly string[]): string[] {
  const { origins, issues } = normalizeChatOrigins(typed, {
    allowNone: true,
    what: 'A reviews layout',
  });
  if (issues.length)
    throw HfosError.validation(
      issues.map((i) => ({
        path: i.index === null ? 'settings.embedOrigins' : `settings.embedOrigins.${i.index}`,
        message: i.message,
      })),
      issues[0]!.message,
    );
  return origins;
}

export const reviewWidgetCreate = defineCommand({
  name: 'review_widget.create',
  description:
    'Make a layout of reviews for the business’s own website (Reviews → On your website): a grid, a carousel, a list, a badge or a spotlight in one spot on a page, or a floating badge or a pop-up of recent reviews in a corner of every page. It starts showing every public review, newest first, in the business’s own look, with a Leave a review button; nothing shows on a website until its code is pasted there.',
  risk: 1,
  input: ReviewWidgetCreateInput,
  output: ReviewWidgetOutput,
  permission: 'reviews.manage',
  scope: inWorkspace,
  emits: ['review_widget.created'],
  async handler(ctx, input) {
    const me = requireHuman(ctx).userId;
    const d = DEFAULT_REVIEW_WIDGET_SETTINGS;
    const [row] = await ctx.tx
      .insert(reviewWidgets)
      .values({
        workspaceId: ctx.scope.workspaceId!,
        name: input.name,
        layout: input.layout,
        sources: [...d.sources],
        minStars: d.minStars,
        wordsOnly: d.wordsOnly,
        maxCount: d.maxCount,
        pinned: [],
        keywords: [],
        corner: d.corner,
        leaveReview: d.leaveReview,
        design: null,
        embedOrigins: [],
        createdBy: me,
      })
      .returning({ id: reviewWidgets.id });
    if (!row) throw HfosError.forbidden();
    await ctx.emit({
      type: 'review_widget.created',
      entityType: 'review_widget',
      entityId: row.id,
      payload: { name: input.name, layout: input.layout },
    });
    return { widgetId: row.id };
  },
});

export const reviewWidgetUpdate = defineCommand({
  name: 'review_widget.update',
  description:
    'Change a layout of reviews on the business’s website, live at once: its name; its layout (grid, carousel, list, spotlight, badge, or a floating badge or pop-up in a corner of every page); which corner a floating badge or pop-up sits in; which sources it shows (Google, Facebook, the business’s own page); only reviews with at least so many stars; only ones with words; only ones that mention certain words or team members’ names (whole words, any of them; an empty list for any); how many; reviews picked to go first; the Leave a review button; its look (colours, font, corners, light or dark, like a form’s Design tab); and the sites allowed to show it. The average and count beside the reviews always stay the true ones. Switching between a corner layout and one in a spot on a page needs its new code pasted on the site.',
  risk: 2,
  input: ReviewWidgetUpdateInput,
  output: ReviewWidgetOutput,
  permission: 'reviews.manage',
  scope: inWorkspace,
  emits: ['review_widget.updated'],
  async handler(ctx, input) {
    const workspaceId = ctx.scope.workspaceId!;
    const current = await loadReviewWidget(ctx.tx, workspaceId, input.widgetId);
    if (!current) throw gone();
    const s = input.settings;
    const set: Partial<typeof reviewWidgets.$inferInsert> = {};
    if (input.name !== undefined) set.name = input.name;
    if (s.layout !== undefined) set.layout = s.layout;
    if (s.sources !== undefined) set.sources = [...new Set(s.sources)];
    if (s.minStars !== undefined) set.minStars = s.minStars;
    if (s.wordsOnly !== undefined) set.wordsOnly = s.wordsOnly;
    if (s.maxCount !== undefined) set.maxCount = s.maxCount;
    if (s.corner !== undefined) set.corner = s.corner;
    if (s.keywords !== undefined) {
      // Each once, whatever its case: "mike" after "Mike" adds nothing.
      const seen = new Set<string>();
      set.keywords = s.keywords
        .map((k) => k.replace(/\s+/g, ' ').trim())
        .filter((k) => {
          const key = k.toLocaleLowerCase('en-US');
          if (!k || seen.has(key)) return false;
          seen.add(key);
          return true;
        });
    }
    if (s.leaveReview !== undefined) set.leaveReview = s.leaveReview;
    if (s.design !== undefined) set.design = s.design;
    if (s.embedOrigins !== undefined) set.embedOrigins = sitesOrThrow(s.embedOrigins);
    if (s.pinned !== undefined) {
      // Only this business's public reviews can be picked; one since removed simply drops out.
      const wanted = [...new Set(s.pinned)];
      const found = wanted.length
        ? await ctx.tx
            .select({ id: reviews.id })
            .from(reviews)
            .where(
              and(
                eq(reviews.workspaceId, workspaceId),
                eq(reviews.shared, true),
                inArray(reviews.id, wanted),
              ),
            )
        : [];
      const ok = new Set(found.map((r) => r.id));
      set.pinned = wanted.filter((id) => ok.has(id));
    }
    if (Object.keys(set).length)
      await ctx.tx
        .update(reviewWidgets)
        .set(set)
        .where(and(eq(reviewWidgets.id, current.id), eq(reviewWidgets.workspaceId, workspaceId)));
    await ctx.emit({
      type: 'review_widget.updated',
      entityType: 'review_widget',
      entityId: current.id,
      payload: { changed: Object.keys(set) },
      before: { name: current.name, layout: current.layout, sites: current.embedOrigins },
      after: {
        name: set.name ?? current.name,
        layout: set.layout ?? current.layout,
        sites: set.embedOrigins ?? current.embedOrigins,
      },
    });
    return { widgetId: current.id };
  },
});

export const reviewWidgetArchive = defineCommand({
  name: 'review_widget.archive',
  description:
    'Take a layout of reviews off the business’s website (it stops showing wherever its code was pasted), or put an archived one back.',
  risk: 2,
  input: ReviewWidgetArchiveInput,
  output: ReviewWidgetOutput,
  permission: 'reviews.manage',
  scope: inWorkspace,
  emits: ['review_widget.archived', 'review_widget.restored'],
  async handler(ctx, input) {
    const workspaceId = ctx.scope.workspaceId!;
    const current = await loadReviewWidget(ctx.tx, workspaceId, input.widgetId);
    if (!current) throw gone();
    await ctx.tx
      .update(reviewWidgets)
      .set({ archivedAt: input.archived ? (current.archivedAt ?? new Date()) : null })
      .where(and(eq(reviewWidgets.id, current.id), eq(reviewWidgets.workspaceId, workspaceId)));
    await ctx.emit({
      type: input.archived ? 'review_widget.archived' : 'review_widget.restored',
      entityType: 'review_widget',
      entityId: current.id,
      payload: { name: current.name },
    });
    return { widgetId: current.id };
  },
});

export const reviewWidgetCommands = [
  reviewWidgetCreate,
  reviewWidgetUpdate,
  reviewWidgetArchive,
] as const;
