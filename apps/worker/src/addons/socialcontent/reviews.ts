/**
 * Posts from 5-star reviews, Content Creator's half in the worker (docs/socialcontent.md, "Posts from 5-star reviews").
 * Design Studio drew a customer's new 5-star review on its Customer review template and kept a picture in Your
 * pictures for each size the plan's networks take (`socialcontent.content.from_review`). This job writes a post around
 * it for each network with posts in the plan, the way Write a post does with My direction: a thank-you in the
 * business's voice, built on the main offer, never a copy of the review. The picture is a copy of Design Studio's,
 * among the post's files, as From Your pictures does. Each post waits for an OK (decision 15), on the plan's next open
 * place within a few days, else the soonest day with room.
 *
 * Safe to run again: a network that has its post from this review is left alone (`content.from_review`, held by a
 * unique index), and the AI's words are asked for before anything is kept.
 */
import { reviewerFirstName } from '@hfos/core';
import type { PostingNetwork } from '@hfos/core/addons/socialcontent/calendar';
import { postsOnCalendar } from '@hfos/core/addons/socialcontent/ops/schedule';
import { contentPictured, contentPut } from '@hfos/core/addons/socialcontent/ops/worker';
import {
  reviewPostAsk,
  reviewPostAt,
  reviewPostNetworks,
} from '@hfos/core/addons/socialcontent/reviews';
import { executeCommand } from '@hfos/core/server';
import { asWorker, rows, sql } from '@hfos/db/client';
import { z } from 'zod';
import { AiAskError } from '../../ai/ask';
import type { JobResult } from '../../jobs';
import { scheduleAddonJob } from '../queue';
import type { AddonEventContext, AddonJobContext } from '../types';
import { businessText, offerIsLive } from './business';
import { copyFromPictures, hereOf, openSlots, recentFor, writeOne } from './content';
import { postsBefore } from './variety';

export const REVIEW_JOB = 'socialcontent.review';

const Asked = z.object({
  reviewId: z.uuid(),
  pictures: z
    .array(z.object({ pictureId: z.uuid(), width: z.int().positive(), height: z.int().positive() }))
    .min(1)
    .max(5),
});

/** `socialcontent.review.asked`: the posts are written in a job of their own, one a review. */
export async function reviewAsked(ctx: AddonEventContext): Promise<void> {
  const asked = Asked.safeParse(ctx.event.payload ?? {});
  if (!asked.success) return;
  await asWorker(ctx.db, ctx.scope, (tx) =>
    scheduleAddonJob(
      tx,
      { id: ctx.manifest.id, generation: ctx.generation },
      {
        kind: REVIEW_JOB,
        dedupeKey: `${REVIEW_JOB}:${asked.data.reviewId}`,
        runAt: new Date(),
        payload: asked.data,
        workspaceId: ctx.scope.workspaceId,
        organizationId: ctx.scope.organizationId,
      },
    ),
  );
}

type ReviewRow = {
  provider: 'google' | 'own';
  author_name: string | null;
  body: string;
  switched_on: boolean;
};

/** `socialcontent.review`: a post for each network in the plan, around the review's picture in its size. */
export async function reviewPostsJob(ctx: AddonJobContext): Promise<JobResult> {
  const asked = Asked.safeParse(ctx.job.payload ?? {});
  if (!asked.success) return;
  const { reviewId, pictures } = asked.data;
  const ws = ctx.scope.workspaceId;
  const [r] = await asWorker(ctx.db, ctx.scope, (tx) =>
    rows<ReviewRow>(
      tx,
      sql`select r.provider::text as provider, r.author_name, r.body,
            coalesce((select s.review_posts from addon_socialcontent.settings s where s.workspace_id = r.workspace_id),
              true) as switched_on
          from app.reviews r
          where r.id = ${reviewId}::uuid and r.workspace_id = ${ws}
            and r.rating = 5 and r.shared and r.hidden_at is null and r.provider in ('google', 'own')
            and coalesce(trim(r.body), '') <> ''`,
    ),
  );
  // Turned off, hidden or taken down since, or the main offer taken down: nothing is written.
  if (!r || !r.switched_on || !(await offerIsLive(ctx))) return;
  const here = await hereOf(ctx);
  // Written before, by a run of this job that stopped: one with its picture is done, one without gets it now.
  const done = await asWorker(ctx.db, ctx.scope, (tx) =>
    rows<{ network: string; record_id: string; pictures: number }>(
      tx,
      sql`select network, record_id, cardinality(file_ids) as pictures from addon_socialcontent.content
          where workspace_id = ${ws} and from_review = ${reviewId}::uuid`,
    ),
  );
  const ask = reviewPostAsk({
    firstName: reviewerFirstName(r.author_name),
    body: r.body,
    provider: r.provider,
  });
  const business = await businessText(ctx);
  const seen = await postsBefore(ctx);
  for (const { network, width, height } of reviewPostNetworks(here.plan)) {
    const picture = pictures.find((p) => p.width === width && p.height === height);
    const kept = picture ? await keptPicture(ctx, picture.pictureId) : null;
    const before = done.find((d) => d.network === network);
    if (before) {
      if (!before.pictures && kept) await pictureOn(ctx, before.record_id, kept);
      continue;
    }
    if (!kept) continue;
    let post;
    try {
      post = await writeOne(ctx, {
        business,
        network,
        playbook: here.playbook,
        idea: null,
        ask,
        before: null,
        angle: 'story',
        topic: null,
        recent: recentFor(seen),
        look: { format: 'photo', photo: false },
        examples: [],
      });
    } catch (e) {
      // Busy: tried again later. Out of AI for today or out of balance: no post, as for any the AI would write.
      if (e instanceof AiAskError && e.code === 'provider_error' && e.retryable) throw e;
      if (e instanceof AiAskError) {
        ctx.log.info({ reviewId, network, code: e.code }, 'no post written from a review');
        return;
      }
      throw e;
    }
    if (!post) continue;
    await keepReviewPost(ctx, { network, reviewId, picture: kept, post, here });
  }
}

/** One of Your pictures, ready, by its id. */
async function keptPicture(
  ctx: AddonJobContext,
  pictureId: string,
): Promise<{ name: string; path: string } | null> {
  const [p] = await asWorker(ctx.db, ctx.scope, (tx) =>
    rows<{ name: string; path: string | null }>(
      tx,
      sql`select name, path from app.design_pictures
          where id = ${pictureId}::uuid and workspace_id = ${ctx.scope.workspaceId}
            and status = 'ready' and removed_at is null`,
    ),
  );
  return p?.path ? { name: p.name, path: p.path } : null;
}

/** A copy of the review's picture on a post, as its only picture: the person's own, never one the AI remakes. */
async function pictureOn(
  ctx: AddonJobContext,
  postId: string,
  picture: { readonly name: string; readonly path: string },
): Promise<void> {
  const { fileId } = await copyFromPictures(ctx, postId, picture);
  await executeCommand(
    ctx.db,
    contentPictured,
    { workspaceId: ctx.scope.workspaceId, postId, state: 'made', way: 'own', fileIds: [fileId] },
    ctx.actor,
    ctx.meta,
  );
}

/**
 * Keeps one network's post on its day, with a copy of the review's picture as its own: one picture, Design Studio's,
 * never a carousel, never words alone, never one the AI makes.
 */
async function keepReviewPost(
  ctx: AddonJobContext,
  p: {
    readonly network: PostingNetwork;
    readonly reviewId: string;
    readonly picture: { readonly name: string; readonly path: string };
    readonly post: NonNullable<Awaited<ReturnType<typeof writeOne>>>;
    readonly here: Awaited<ReturnType<typeof hereOf>>;
  },
): Promise<void> {
  const ws = ctx.scope.workspaceId;
  const now = Date.now();
  const slots = await openSlots(ctx, p.here);
  const taken = await asWorker(ctx.db, ctx.scope, (tx) =>
    postsOnCalendar(tx, ws, p.here.timeZone, now),
  );
  const postAt = reviewPostAt({
    network: p.network,
    plan: p.here.plan[p.network],
    slots,
    taken,
    timeZone: p.here.timeZone,
    now,
  });
  const { output } = await executeCommand(
    ctx.db,
    contentPut,
    {
      workspaceId: ws,
      network: p.network,
      ideaId: null,
      postAt: postAt === null ? null : new Date(postAt).toISOString(),
      placedBy: 'ai',
      post: {
        title: p.post.title,
        format: 'photo',
        hook: p.post.hook,
        words: p.post.words,
        hashtags: p.post.hashtags,
        slides: [],
        chain: p.post.chain,
        script: null,
        picture: p.post.picture,
        pictureWay: 'own',
        angle: p.post.angle,
        topic: null,
        linkPlace: p.post.linkPlace,
      },
      askedBy: null,
      fromReview: p.reviewId,
    },
    ctx.actor,
    ctx.meta,
  );
  await pictureOn(ctx, output.postId, p.picture);
}
