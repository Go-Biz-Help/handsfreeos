/**
 * The AI's check of group posts worth a look (docs/outreach.md, decisions 18 and 19): whether each is someone the
 * business could help, with why. Core holds what the model is asked and what it may answer
 * (packages/core/src/addons/outreach/posts.ts), and `outreach.post.check` saves it.
 *
 * - Posts kept as worth a look (`outreach.posts.saved`) queue one check per business, so a feed read in a few
 *   scrolls is checked once.
 * - Each check takes a batch, the newest first. At the day's AI limit the rest wait a few hours; an answer it can't
 *   use marks that post as failed rather than trying it forever.
 * - A post the AI calls strong, its writer asking now for what the business offers (`outreach.post.checked`, decision
 *   49), pushes to the person who found it at once when it's fresh: "Dana Reyes is asking for what you offer". Once a
 *   post, on their add-ons switch, opening Today, where it's first.
 * - A post that asks people to recommend someone (`asks`, decision 174) has the worker look for someone the person
 *   talked with to refer on it (./referrals.ts), once a post, while it's fresh.
 */
import {
  PlaybookDetails,
  runsOn,
  upgradePlaybookDetails,
} from '@hfos/core/addons/outreach/playbooks';
import { FOR_CUSTOMERS } from '@hfos/core/addons/outreach/ops/common';
import { postCheck } from '@hfos/core/addons/outreach/ops/posts';
import { demoYesPushWords } from '@hfos/core/addons/outreach/comment-replies';
import {
  checkedPostAsks,
  checkedPostWhy,
  FIELD_CHECK_SINCE,
  freshPost,
  POST_FRESH_DAYS,
  type PostFound,
  POST_CHECK_SCHEMA,
  postCheckSystem,
  PostCheckAnswer,
  postCheckPrompt,
  type PostCheckPlaybook,
  strongPostPushWords,
} from '@hfos/core/addons/outreach/posts';
import { executeCommand } from '@hfos/core/server';
import type { Platform } from '@hfos/core/addons/outreach/networks';
import { asWorker, rows, sql, type Tx } from '@hfos/db/client';
import type { JobResult } from '../../jobs';
import { AiAskError, askStructured } from '../../ai/ask';
import { todayHref } from '@hfos/core/addons/outreach/push-links';
import { pushAddonNotice } from '../alerts';
import { scheduleAddonJob } from '../queue';
import type {
  AddonDataMigration,
  AddonEventContext,
  AddonJobContext,
  AddonScopeContext,
} from '../types';
import { businessKnows } from './knows';
import { queueReferral } from './referrals';

export const CHECK_POSTS_JOB = 'outreach.check_posts';
/** How many posts one check takes. */
export const CHECK_POSTS_BATCH = 20;
const HOUR = 3_600_000;

/**
 * `outreach.posts.saved`: the posts waiting are checked now, with any an older check called good sent back to it
 * (decision 143).
 */
export async function postsSaved(ctx: AddonEventContext): Promise<void> {
  await asWorker(ctx.db, ctx.scope, async (tx) => {
    await sendOldGoodBack(tx, ctx);
    await queueCheck(tx, ctx);
  });
}

/** Queues the business's one post check, now. */
async function queueCheck(tx: Tx, ctx: AddonScopeContext): Promise<void> {
  await scheduleAddonJob(
    tx,
    { id: ctx.manifest.id, generation: ctx.generation },
    {
      kind: CHECK_POSTS_JOB,
      dedupeKey: `${CHECK_POSTS_JOB}:${ctx.scope.workspaceId}`,
      runAt: new Date(),
      payload: {},
      workspaceId: ctx.scope.workspaceId,
      organizationId: ctx.scope.organizationId,
    },
    { pullEarlier: true },
  );
}

/**
 * The posts still waiting for a comment that an older check called good go back to the AI's check, which now asks
 * whether they're about the owner's own field (decision 143), and the check is queued at once. Only those checked before
 * that check went live (`FIELD_CHECK_SINCE`) and that a comment could still go on: seen in the last week, not skipped,
 * with no comment drafted or posted on them. So it does its work once, and then nothing.
 *
 * A business with the add-on on never runs a data step, so a posts save and the day's start send them back too
 * (`oldGoodWanted`); data step 10 is it for a reinstall.
 */
export async function sendOldGoodBack(tx: Tx, ctx: AddonScopeContext): Promise<void> {
  const ws = ctx.scope.workspaceId;
  const back = await rows<{ id: string }>(
    tx,
    sql`update addon_outreach.posts po set check_state = 'waiting', check_why = null, strong = false,
          checked_at = null
        where po.workspace_id = ${ws} and po.check_state = 'good' and po.skipped_at is null
          and po.checked_at < ${FIELD_CHECK_SINCE}::timestamptz
          and po.seen_at >= now() - make_interval(days => ${POST_FRESH_DAYS}::int)
          and not exists (select 1 from addon_outreach.sends s where s.post_id = po.id)
          and not exists (select 1 from addon_outreach.touches t
            where t.workspace_id = po.workspace_id and t.kind = 'comment' and t.post_url = po.url)
        returning po.id`,
  );
  if (back.length) await queueCheck(tx, ctx);
}

/** Data step 10 (decision 143): `sendOldGoodBack`, for a reinstall. */
export const recheckGoodPosts: AddonDataMigration = (ctx) => sendOldGoodBack(ctx.tx, ctx);

/** `outreach.day.started`: the posts an older check called good go back to the check (decision 143). */
export async function oldGoodWanted(ctx: AddonEventContext): Promise<void> {
  await asWorker(ctx.db, ctx.scope, (tx) => sendOldGoodBack(tx, ctx));
}

/** `outreach.check_posts`: checks a batch of the business's waiting posts, and comes back for the rest. */
export async function checkPostsJob(ctx: AddonJobContext): Promise<JobResult> {
  const found = await asWorker(ctx.db, ctx.scope, async (tx) => ({
    business: (
      await rows<{ name: string }>(
        tx,
        sql`select name from app.workspaces where id = ${ctx.scope.workspaceId}`,
      )
    )[0],
    posts: await rows<{ id: string; body: string; group: string | null; platform: Platform }>(
      tx,
      sql`select po.id, po.body, g.name as group, pr.platform from addon_outreach.posts po
          join addon_outreach.profiles pr on pr.id = po.profile_id
          left join addon_outreach.groups g on g.id = po.group_id
          where po.workspace_id = ${ctx.scope.workspaceId} and po.check_state = 'waiting'
          order by po.seen_at desc limit ${CHECK_POSTS_BATCH + 1}`,
    ),
    playbooks: await rows<{ name: string; details: unknown }>(
      tx,
      sql`select name, details from addon_outreach.playbooks
          where workspace_id = ${ctx.scope.workspaceId} and archived_at is null and ${FOR_CUSTOMERS}
          order by created_at`,
    ),
  }));
  if (!found.posts.length) return;
  // What the business does, so the check knows the owner's own field (decision 143): unread, the offers say it alone.
  const profile = (await businessKnows(ctx))?.brief ?? null;
  const read = found.playbooks.flatMap((p) => {
    const details = PlaybookDetails.safeParse(upgradePlaybookDetails(p.details));
    return details.success ? [{ name: p.name, details: details.data }] : [];
  });
  // Each post is judged by the playbooks that run on its network (data version 7).
  const playbooksOn = (platform: Platform): PostCheckPlaybook[] =>
    read
      .filter((p) => runsOn(p.details, platform))
      .map((p) => ({
        name: p.name,
        offer: p.details.offer,
        niche: p.details.niche,
        problem: p.details.problem,
        audience: p.details.audience,
        signs: p.details.signs,
        skip: p.details.skip,
      }));

  for (const post of found.posts.slice(0, CHECK_POSTS_BATCH)) {
    let check: {
      good: boolean;
      strong: boolean;
      fits: boolean;
      asks: string | null;
      why: string | null;
    } | null;
    try {
      const { value } = await askStructured(ctx, ctx.scope, {
        system: postCheckSystem(post.platform, post.group !== null),
        messages: [
          {
            role: 'user',
            content: postCheckPrompt({
              business: found.business?.name ?? 'the business',
              profile,
              group: post.group,
              text: post.body,
              playbooks: playbooksOn(post.platform),
            }),
          },
        ],
        schema: POST_CHECK_SCHEMA,
        zod: PostCheckAnswer,
        maxTokens: 200,
        usage: { source: 'addon', addonId: ctx.manifest.id },
      });
      check = {
        good: value.good,
        strong: value.strong,
        fits: value.fits,
        asks: checkedPostAsks(value.asks),
        why: checkedPostWhy(value.why),
      };
    } catch (e) {
      if (!(e instanceof AiAskError)) throw e;
      // The day's limit or an empty balance: the rest wait a few hours. Not set up: they wait for the next save.
      if (e.code === 'budget_reached' || e.code === 'wallet_empty')
        return { rescheduleAt: new Date(ctx.now + 6 * HOUR) };
      if (e.code === 'ai_unavailable') return;
      // A busy model is worth another try; one still busy waits an hour.
      if (e.retryable) {
        if (ctx.attempt < 3) throw e;
        return { rescheduleAt: new Date(ctx.now + HOUR) };
      }
      check = null;
    }
    await executeCommand(
      ctx.db,
      postCheck,
      { workspaceId: ctx.scope.workspaceId, postId: post.id, check },
      ctx.actor,
      ctx.meta,
    );
  }
  if (found.posts.length > CHECK_POSTS_BATCH) return { rescheduleAt: new Date(ctx.now) };
}

/**
 * Whether a checked post is one the worker does anything for: one that asks people to recommend someone, or a
 * strong one. The module's `wants`, so the rest queue no job (25 of 1,769 were either, in a week of November 2026).
 */
export const postCheckedWanted = (payload: Readonly<Record<string, unknown>>): boolean =>
  Boolean(payload['postId']) &&
  (Boolean(payload['asks']) || (payload['check'] === 'good' && Boolean(payload['strong'])));

/**
 * `outreach.post.checked`: a strong post that's fresh pushes to the person who found it, once; one that asks people to
 * recommend someone has the worker look for someone to refer on it (decision 174).
 */
export async function postChecked(ctx: AddonEventContext): Promise<void> {
  if (!postCheckedWanted((ctx.event.payload ?? {}) as Record<string, unknown>)) return;
  const p = (ctx.event.payload ?? {}) as {
    postId?: string;
    check?: string;
    strong?: boolean;
    asks?: boolean;
  };
  if (p.asks && p.postId) {
    const postId = p.postId;
    await asWorker(ctx.db, ctx.scope, (tx) => queueReferral(tx, ctx, postId));
  }
  if (p.check !== 'good' || !p.strong || !p.postId) return;
  const postId = p.postId;
  await asWorker(ctx.db, ctx.scope, async (tx) => {
    const [post] = await rows<{
      user_id: string;
      posted: string | null;
      found: PostFound;
      check_why: string | null;
      name: string;
      person_id: string | null;
      group: string | null;
      platform: Platform;
      skipped: boolean;
    }>(
      tx,
      sql`select po.user_id, po.posted, po.found, po.check_why, pr.name, pr.person_id, g.name as group,
            pr.platform, po.skipped_at is not null as skipped
          from addon_outreach.posts po
          join addon_outreach.profiles pr on pr.id = po.profile_id
          left join addon_outreach.groups g on g.id = po.group_id
          where po.workspace_id = ${ctx.scope.workspaceId} and po.id = ${postId}`,
    );
    // Put aside already, or days old by the time anyone looked: Today has it, without a buzz.
    if (!post || post.skipped || !freshPost(post)) return;
    await pushAddonNotice(ctx, tx, {
      key: `post:${postId}`,
      userIds: [post.user_id],
      permission: 'outreach.use',
      ...strongPostPushWords(post.name, post.group, post.check_why, post.platform),
      // "At the top of your list for today": that list on the post's own network, at the post (decision 202).
      href: todayHref({ net: post.platform, part: 'list', item: postId }),
      collapseKey: `post-${postId}`,
      personId: post.person_id,
    });
  });
}

/**
 * `outreach.comment.replied`: someone who said yes to a demo under the person's comment on Threads or X (decision 163,
 * answer 8a) pushes to the person, once. The answer the AI drafts waits for their OK on Needs you either way.
 */
export async function commentReplied(ctx: AddonEventContext): Promise<void> {
  const p = (ctx.event.payload ?? {}) as { postId?: string; yes?: boolean };
  if (!p.yes || !p.postId) return;
  const postId = p.postId;
  await asWorker(ctx.db, ctx.scope, async (tx) => {
    const [post] = await rows<{
      user_id: string;
      name: string;
      person_id: string | null;
      platform: Platform;
      skipped: boolean;
    }>(
      tx,
      sql`select po.user_id, pr.name, pr.person_id, pr.platform, po.skipped_at is not null as skipped
          from addon_outreach.posts po
          join addon_outreach.profiles pr on pr.id = po.profile_id
          where po.workspace_id = ${ctx.scope.workspaceId} and po.id = ${postId}`,
    );
    if (!post || post.skipped) return;
    await pushAddonNotice(ctx, tx, {
      key: `reply:${postId}`,
      userIds: [post.user_id],
      permission: 'outreach.use',
      ...demoYesPushWords(post.name, post.platform),
      // Their answer is on Today's list till its reply is drafted: there, at it (decision 202).
      href: todayHref({ net: post.platform, part: 'list', item: postId }),
      collapseKey: `reply-${postId}`,
      personId: post.person_id,
    });
  });
}
