/**
 * Posts from 5-star reviews, Content Creator's half (docs/socialcontent.md, "Posts from 5-star reviews"). Design Studio
 * hears of a new public 5-star review with words, asks here first whether posts from reviews are on and what sizes the
 * plan's networks take (`socialcontent.review_posts`, shared), draws the review in each, keeps them in Your pictures,
 * and hands them over (`socialcontent.content.from_review`, which this add-on takes asks for). The worker then writes
 * a post around the picture for each network in the plan, waiting for an OK like every post.
 *
 * Nothing here trusts what it's handed: the review is read again from core, and only pictures ready in Your pictures
 * are passed on.
 */
import { rows, sql } from '@hfos/db/client';
import { defineAddonCommand, defineAddonQuery } from '../../server';
import {
  ContentFromReviewInput,
  ContentFromReviewOutput,
  ReviewPostsInput,
  ReviewPostsOutput,
  type ReviewPosts,
} from '../content-shapes';
import { socialcontentAddon } from '../manifest';
import { reviewPostNetworks, reviewPostSizes } from '../reviews';
import { inWorkspace, offerLiveOf, settingsOf, type Ctx } from './common';

/** Whether a new 5-star review becomes posts now, and the sizes the plan's networks take. */
async function reviewPostsHere(ctx: Ctx): Promise<ReviewPosts> {
  const s = await settingsOf(ctx);
  if (!s.reviewPosts) return { on: false, why: 'off', sizes: [] };
  // Every post is built on the main offer, and none is written until it's live (the owner's pick 7b).
  if (!(await offerLiveOf(ctx))) return { on: false, why: 'offer', sizes: [] };
  const sizes = reviewPostSizes(reviewPostNetworks(s.plan));
  if (!sizes.length) return { on: false, why: 'no_networks', sizes: [] };
  return { on: true, why: null, sizes };
}

export const reviewPosts = defineAddonQuery(socialcontentAddon, {
  name: 'socialcontent.review_posts',
  description:
    'Whether a new 5-star review becomes posts here now (on, or why not: the switch is off, the main offer isn’t live, or no network has posts in the plan), and the picture sizes the plan’s networks take, each once: what Design Studio draws a review in.',
  input: ReviewPostsInput,
  output: ReviewPostsOutput,
  permission: 'socialcontent.use',
  scope: inWorkspace,
  actors: ['human', 'system'],
  route: false,
  handler: (ctx) => reviewPostsHere(ctx),
});

export const contentFromReview = defineAddonCommand(socialcontentAddon, {
  name: 'socialcontent.content.from_review',
  description:
    'A new 5-star review drawn into pictures by Design Studio, kept in Your pictures, one for each size the plan’s networks take: the worker writes a post around them for each network with posts in the plan, waiting for an OK. Nothing while posts from reviews are off, the main offer isn’t live, or the review isn’t a public 5-star one.',
  risk: 0,
  input: ContentFromReviewInput,
  output: ContentFromReviewOutput,
  permission: 'socialcontent.use',
  actors: ['system'],
  scope: inWorkspace,
  emits: ['socialcontent.review.asked'],
  async handler(ctx, input) {
    const ws = ctx.scope.workspaceId!;
    if (!(await reviewPostsHere(ctx)).on) return { asked: false };
    const [review] = await rows<{ id: string }>(
      ctx.tx,
      sql`select id from app.reviews
          where id = ${input.reviewId}::uuid and workspace_id = ${ws}
            and rating = 5 and shared and hidden_at is null and provider in ('google', 'own')`,
    );
    if (!review) return { asked: false };
    const ready = await rows<{ id: string }>(
      ctx.tx,
      sql`select id from app.design_pictures
          where workspace_id = ${ws} and status = 'ready' and removed_at is null
            and id = any(${`{${input.pictures.map((p) => p.pictureId).join(',')}}`}::uuid[])`,
    );
    const pictures = input.pictures.filter((p) => ready.some((r) => r.id === p.pictureId));
    if (!pictures.length) return { asked: false };
    // The worker writes them (reviews.ts in its half), one job a review.
    await ctx.emit({
      type: 'socialcontent.review.asked',
      entityType: 'review',
      entityId: review.id,
      payload: { reviewId: review.id, pictures },
    });
    return { asked: true };
  },
});

export const reviewCommands = [contentFromReview];
export const reviewQueries = [reviewPosts];
