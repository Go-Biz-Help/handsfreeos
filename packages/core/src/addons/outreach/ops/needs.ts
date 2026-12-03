/**
 * Steps the extension needs the person for (../waiting-words.ts, docs/outreach.md decision 42): one it couldn't do
 * there and then is handed to them, and the step noted later, however it was taken, clears it. Server-only, and kept
 * apart from ./waiting.ts so the operations that note steps (./activity.ts, ./friends.ts, ./sends.ts) can open and
 * clear one without reading the list.
 */
import { and, eq, inArray, isNull, lte, or, sql } from 'drizzle-orm';
import type { CommandContext } from '../../../kernel/types';
import { clipLine } from '../live';
import type { Platform } from '../networks';
import {
  letGoLine,
  NEED_AUTO_RETRY_DAYS,
  NEED_AUTO_RETRY_HOURS,
  NEED_QUIET_DAYS,
  NEED_RETRY_DAYS,
  NEED_SHOWN_DAYS,
  NEED_WHY_MOST,
  needRetryable,
  needUrlOf,
  type NeedStep,
} from '../waiting-words';
import { needs, posts } from '../tables';
import { writeLine } from './day';

const DAY = 86_400_000;
const HOUR = 3_600_000;

/**
 * A step put back on Today's list since then (Retry, decision 145) is there still, and off Steps it needs you for:
 * `NEED_RETRY_DAYS` at most.
 */
export const retrySince = (now: number): string =>
  new Date(now - NEED_RETRY_DAYS * DAY).toISOString();

export interface NeedSeen {
  readonly step: NeedStep;
  readonly profileId: string;
  /** Their network and their page there, as kept: the need links on that network alone. */
  readonly profile: { readonly platform: Platform; readonly url: string };
  readonly postId?: string | null;
  /** A comment's post, as kept: where it opens when the extension's link isn't on their network. */
  readonly postUrl?: string | null;
  readonly sendId?: string | null;
  readonly name: string;
  /** Where to do it, as the extension or HandsFreeOS saw it: kept when it's on their network. */
  readonly url: string | null;
  readonly why: string;
  /** The problem report the extension sent with it (decision 142): kept with the newest why. */
  readonly reportId?: string | null;
}

/**
 * Hands a step the extension couldn't do to the person, at `at` (the moment it couldn't):
 *
 * - a step Today's list takes back (a friend or connection request, a confirm, a like before a request, a comment it
 *   writes itself) goes back on its network's list on its own instead (decision 200): `NEED_AUTO_RETRY_HOURS` from
 *   now, off Steps it needs you for meanwhile, and nobody hears of it. It's tried each day so for
 *   `NEED_AUTO_RETRY_DAYS` from the first time it didn't go; not done by then, it's let go on its own, with a line in
 *   the day's feed. Seen while it waits for its next try (Today picked them anyway), it waits on;
 * - the same step for the same person or post open already: it's seen again, with the newest why (and, for a message,
 *   the newest send); fresh again only when it had left the list (not seen for `NEED_SHOWN_DAYS`), so the person
 *   hears of it once more. One put back on Today's list (Retry, decision 145) that couldn't be done since is handed
 *   back: on the list again, quietly, as the person heard of it before;
 * - the same let go within `NEED_QUIET_DAYS`: nothing is kept;
 * - else a new one, which the person hears of (`outreach.need.noted`).
 */
export async function openNeed(
  ctx: CommandContext,
  me: string,
  given: NeedSeen,
  at: Date,
): Promise<{ needId: string | null; fresh: boolean }> {
  const ws = ctx.scope.workspaceId!;
  // Cut to what's kept, never refused for its length.
  const seen = {
    ...given,
    name: clipLine(given.name, 200),
    // The lists link to it: the address given when it's on their network (the post, the chat), else the post, else
    // their page there. One on another network would open the wrong site.
    url: needUrlOf(given.profile.platform, given.url, given.postUrl, given.profile.url),
    why: clipLine(given.why.trim() || 'it couldn’t', NEED_WHY_MOST),
  };
  const postId = seen.postId ?? null;
  const same = and(
    eq(needs.workspaceId, ws),
    eq(needs.userId, me),
    eq(needs.step, seen.step),
    sql`coalesce(${needs.postId}, ${needs.profileId}) = ${postId ?? seen.profileId}::uuid`,
  );
  const [quiet] = await ctx.tx
    .select({ id: needs.id })
    .from(needs)
    .where(
      and(
        same,
        eq(needs.state, 'dismissed'),
        sql`${needs.clearedAt} >= ${new Date(at.getTime() - NEED_QUIET_DAYS * DAY).toISOString()}::timestamptz`,
      ),
    )
    .limit(1);
  if (quiet) return { needId: null, fresh: false };
  const tell = async (needId: string) => {
    await ctx.emit({
      type: 'outreach.need.noted',
      entityType: 'outreach_need',
      entityId: needId,
      payload: { userId: me, step: seen.step, profileId: seen.profileId },
    });
    return { needId, fresh: true };
  };
  const [open] = await ctx.tx
    .select()
    .from(needs)
    .where(and(same, eq(needs.state, 'open')));
  // Today's list takes it back on its own (decision 200): tried each day while it's new enough, then let go.
  if (!seen.sendId && needRetryable({ step: seen.step, sendId: null, postId })) {
    const next = new Date(at.getTime() + NEED_AUTO_RETRY_HOURS * HOUR);
    const seenNow = {
      seenAt: at,
      why: seen.why,
      name: seen.name,
      url: seen.url,
      reportId: seen.reportId ?? null,
    };
    if (open) {
      // Seen before its next try (Today picked them anyway), or an older moment arriving late: it waits on.
      if (open.retryAt && at < open.retryAt) {
        await ctx.tx
          .update(needs)
          .set({ ...(at >= open.seenAt ? seenNow : {}), updatedAt: new Date() })
          .where(eq(needs.id, open.id));
        return { needId: open.id, fresh: false };
      }
      if (open.createdAt.getTime() > at.getTime() - NEED_AUTO_RETRY_DAYS * DAY) {
        await ctx.tx
          .update(needs)
          .set({ ...seenNow, retryAt: next, updatedAt: new Date() })
          .where(eq(needs.id, open.id));
        return { needId: open.id, fresh: false };
      }
      await letGo(ctx, me, { ...open, ...seenNow }, given.profile.platform, at);
      return { needId: null, fresh: false };
    }
    const [made] = await ctx.tx
      .insert(needs)
      .values({
        workspaceId: ws,
        userId: me,
        step: seen.step,
        profileId: seen.profileId,
        postId,
        sendId: null,
        ...seenNow,
        retryAt: next,
      })
      .onConflictDoNothing()
      .returning({ id: needs.id });
    if (made) return { needId: made.id, fresh: false };
    const [had] = await ctx.tx
      .select({ id: needs.id })
      .from(needs)
      .where(and(same, eq(needs.state, 'open')));
    return { needId: had?.id ?? null, fresh: false };
  }
  if (open) {
    const newer = at >= open.seenAt;
    const aged = open.seenAt.getTime() < at.getTime() - NEED_SHOWN_DAYS * DAY;
    await ctx.tx
      .update(needs)
      .set({
        ...(newer
          ? {
              seenAt: at,
              why: seen.why,
              name: seen.name,
              url: seen.url,
              reportId: seen.reportId ?? null,
              ...(seen.sendId ? { sendId: seen.sendId } : {}),
              // Put back on Today's list before this, it couldn't be done again: it waits for the person again.
              ...(open.retryAt && at >= open.retryAt ? { retryAt: null } : {}),
            }
          : {}),
        // Back on the list after a week off it: it begins to wait again, as it reaches HandsFreeOS.
        ...(aged ? { createdAt: new Date() } : {}),
        updatedAt: new Date(),
      })
      .where(eq(needs.id, open.id));
    return aged ? tell(open.id) : { needId: open.id, fresh: false };
  }
  const [made] = await ctx.tx
    .insert(needs)
    .values({
      workspaceId: ws,
      userId: me,
      step: seen.step,
      profileId: seen.profileId,
      postId,
      sendId: seen.sendId ?? null,
      name: seen.name,
      url: seen.url,
      why: seen.why,
      reportId: seen.reportId ?? null,
      // When it couldn't; it begins to wait (`created_at`) as it reaches HandsFreeOS, however long the extension
      // kept it, so the bundled push never takes it for one told already.
      seenAt: at,
    })
    .onConflictDoNothing()
    .returning({ id: needs.id });
  if (made) return tell(made.id);
  // Noted twice at the same moment: the first is the one.
  const [had] = await ctx.tx
    .select({ id: needs.id })
    .from(needs)
    .where(and(same, eq(needs.state, 'open')));
  return { needId: had?.id ?? null, fresh: false };
}

/**
 * A step let go on its own (decision 200): tried each day for `NEED_AUTO_RETRY_DAYS` and still not done, it's cleared
 * as Let it go would (quiet for `NEED_QUIET_DAYS`, so a pass that meets them again hands nothing over), and the day's
 * feed says so. Never handed to the person.
 */
export async function letGo(
  ctx: CommandContext,
  me: string,
  need: {
    readonly id: string;
    readonly step: NeedStep;
    readonly name: string;
    readonly why: string;
  },
  platform: Platform,
  at: Date,
): Promise<void> {
  await ctx.tx
    .update(needs)
    .set({ state: 'dismissed', clearedAt: at, why: need.why, updatedAt: new Date() })
    .where(eq(needs.id, need.id));
  await writeLine(ctx, me, at, 'passed', letGoLine(need.step, need.name, platform, need.why));
  await ctx.emit({
    type: 'outreach.need.cleared',
    entityType: 'outreach_need',
    entityId: need.id,
    payload: { userId: me, how: 'dismissed', step: need.step, auto: true },
  });
}

/**
 * The step was taken at `at` (noted by the extension, however it was done): the person's open needs for it are done.
 * One the extension couldn't do again after that moment stays. A comment's is by its post (found by the link the step
 * was noted with), or the profile's with no post kept or the same link.
 */
export async function clearNeeds(
  ctx: CommandContext,
  me: string,
  to: {
    readonly profileId: string;
    readonly steps: readonly NeedStep[];
    readonly postUrl?: string | null;
  },
  at: Date,
): Promise<number> {
  const ws = ctx.scope.workspaceId!;
  const [post] = to.postUrl
    ? await ctx.tx
        .select({ id: posts.id })
        .from(posts)
        .where(and(eq(posts.workspaceId, ws), eq(posts.userId, me), eq(posts.url, to.postUrl)))
    : [];
  const cleared = await ctx.tx
    .update(needs)
    .set({ state: 'done', clearedAt: at, updatedAt: new Date() })
    .where(
      and(
        eq(needs.workspaceId, ws),
        eq(needs.userId, me),
        eq(needs.state, 'open'),
        inArray(needs.step, [...to.steps]),
        lte(needs.seenAt, at),
        // Their own, by the post's link, or with no post kept: a post spelled another way still clears it.
        or(
          post ? eq(needs.postId, post.id) : undefined,
          and(
            eq(needs.profileId, to.profileId),
            or(isNull(needs.postId), to.postUrl ? eq(needs.url, to.postUrl) : undefined),
          ),
        ),
      ),
    )
    .returning({ sendId: needs.sendId });
  // How many it handed over were the AI's drafts to send (a message that didn't go): what the person sent is those.
  return cleared.filter((n) => n.sendId !== null).length;
}

/**
 * Many people's steps were taken at `at`, as a list saved from the network shows (friends now: their friend request
 * was sent and accepted): the person's open needs for those steps are done, but one the extension couldn't do again
 * after that moment. The needs done, for the caller to tell (`outreach.need.cleared`).
 */
export async function doneNeeds(
  ctx: CommandContext,
  me: string,
  to: { readonly profileIds: readonly string[]; readonly steps: readonly NeedStep[] },
  at: Date,
): Promise<{ readonly id: string; readonly step: NeedStep }[]> {
  if (!to.profileIds.length || !to.steps.length) return [];
  return ctx.tx
    .update(needs)
    .set({ state: 'done', clearedAt: at, updatedAt: new Date() })
    .where(
      and(
        eq(needs.workspaceId, ctx.scope.workspaceId!),
        eq(needs.userId, me),
        eq(needs.state, 'open'),
        inArray(needs.step, [...to.steps]),
        inArray(needs.profileId, [...new Set(to.profileIds)]),
        lte(needs.seenAt, at),
      ),
    )
    .returning({ id: needs.id, step: needs.step });
}
