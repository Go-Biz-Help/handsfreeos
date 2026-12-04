/** Reviews → Ask for reviews: the settings, how the last 30 days went, and the newest asks. */
import { desc, eq, sql } from 'drizzle-orm';
import { bookingSites, people, reviewAsks } from '@hfos/db/schema';
import { loadReviewAskSettings } from '../commands/review-ask';
import { defineQuery } from '../kernel/define';
import { ReviewAskGetInput, ReviewAskGetOutput } from '../schemas/review';

const RECENT = 20;

export const reviewAskGet = defineQuery({
  name: 'review_ask.get',
  description:
    'Reviews → Ask for reviews: whether customers are asked for a review on their own, after which moments, how long after and with a reminder; how many asks went out, were opened and turned into a review in the last 30 days; the newest asks with who, when, how and what came of them; and why none can go yet (no web address for the review page).',
  input: ReviewAskGetInput,
  output: ReviewAskGetOutput,
  permission: 'records.read',
  scope: (i) => ({ kind: 'workspace', workspaceId: i.workspaceId }),
  async handler(ctx, input) {
    const workspaceId = input.workspaceId;
    const settings = await loadReviewAskSettings(ctx.tx, workspaceId);
    const since = sql`now() - interval '30 days'`;
    const [counts] = await ctx.tx
      .select({
        sent: sql<number>`count(*) filter (where ${reviewAsks.sentAt} >= ${since})::int`,
        opened: sql<number>`count(*) filter (where ${reviewAsks.sentAt} >= ${since} and ${reviewAsks.openedAt} is not null)::int`,
        reviewed: sql<number>`count(*) filter (where ${reviewAsks.sentAt} >= ${since} and ${reviewAsks.outcome} in ('posted', 'google'))::int`,
      })
      .from(reviewAsks)
      .where(eq(reviewAsks.workspaceId, workspaceId));
    const recent = await ctx.tx
      .select({
        id: reviewAsks.id,
        personId: reviewAsks.personId,
        firstName: people.firstName,
        lastName: people.lastName,
        moment: reviewAsks.moment,
        status: reviewAsks.status,
        dueAt: reviewAsks.dueAt,
        channel: reviewAsks.channel,
        skipReason: reviewAsks.skipReason,
        sentAt: reviewAsks.sentAt,
        openedAt: reviewAsks.openedAt,
        remindedAt: reviewAsks.remindedAt,
        outcome: reviewAsks.outcome,
      })
      .from(reviewAsks)
      .innerJoin(people, eq(people.id, reviewAsks.personId))
      .where(eq(reviewAsks.workspaceId, workspaceId))
      // Waiting ones first, then newest.
      .orderBy(sql`(${reviewAsks.status} = 'waiting') desc`, desc(reviewAsks.createdAt))
      .limit(RECENT);
    const [site] = await ctx.tx
      .select({ slug: bookingSites.slug })
      .from(bookingSites)
      .where(eq(bookingSites.workspaceId, workspaceId));
    return {
      settings,
      last30: {
        sent: counts?.sent ?? 0,
        opened: counts?.opened ?? 0,
        reviewed: counts?.reviewed ?? 0,
      },
      recent: recent.map((r) => ({
        id: r.id,
        personId: r.personId,
        personName: `${r.firstName} ${r.lastName}`.trim() || 'A customer',
        moment: r.moment,
        status: r.status,
        dueAt: r.dueAt.toISOString(),
        channel: r.channel,
        skipReason: r.skipReason,
        sentAt: r.sentAt?.toISOString() ?? null,
        openedAt: r.openedAt?.toISOString() ?? null,
        remindedAt: r.remindedAt?.toISOString() ?? null,
        outcome: r.outcome,
      })),
      blocked: site ? null : ('no_review_page' as const),
    };
  },
});

export const reviewAskQueries = [reviewAskGet] as const;
