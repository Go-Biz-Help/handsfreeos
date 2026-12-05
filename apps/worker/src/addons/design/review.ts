/**
 * A customer's new 5-star review as a post, Design Studio's half (docs/designstudio.md, "A 5-star review as a post";
 * HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md, "Extras"):
 *
 * 1. **Heard** (`review.received`, core's): a public 5-star review. Content Creator is asked first whether it wants
 *    posts from reviews now, and in what sizes (`socialcontent.review_posts`, which it shares). Not on, turned off, or
 *    not there at all: nothing is made.
 * 2. **Drawn** (`design.review.make`): the review on the Customer review template, a page for each size, an ordinary
 *    design in Designs.
 * 3. **Kept and handed over** (`design.review.made`, then the `design.draw` job): each page drawn and kept in Your
 *    pictures, the way Keep in Your pictures does, then handed to Content Creator (`socialcontent.content.from_review`,
 *    which it takes asks for). It writes a post around them for each network, waiting for an OK.
 *
 * Every step is safe to run again: the pictures' ids were made with the design, and Content Creator writes one post a
 * review on each network.
 */
import { reviewMake } from '@hfos/core/addons/design/ops/commands';
import {
  askAddonCommandAs,
  askAddonQueryAs,
  executeCommand,
  HfosError,
  PICTURE_BUCKET,
  PICTURE_MAX_SIDE,
  pictureStore,
} from '@hfos/core/server';
import { asWorker, rows, sql } from '@hfos/db/client';
import { z } from 'zod';
import { assertInWorkspace } from '../../handlers/file-removed';
import type { JobResult } from '../../jobs';
import { makePicture } from '../../look/pictures';
import { scheduleAddonJob } from '../queue';
import type { AddonEventContext, AddonJobContext, AddonWants } from '../types';
import { drawPages } from './draw';
import type { Drawable } from './files';

/** What Content Creator says it wants, read with a schema of Design Studio's own (it never imports another's). */
const Wanted = z.object({
  on: z.boolean(),
  sizes: z.array(z.object({ width: z.int().positive(), height: z.int().positive() })).max(5),
});

/** What `design.review.made` carries, and so what its job is handed. */
export const ReviewMade = z.object({
  designId: z.uuid(),
  reviewId: z.uuid(),
  pictures: z
    .array(z.object({ page: z.int().min(1), pictureId: z.uuid(), name: z.string().min(1).max(200) }))
    .min(1)
    .max(5),
});
const ReviewJob = ReviewMade.extend({ to: z.literal('review') });
export type ReviewJob = z.infer<typeof ReviewJob>;
export const isReviewJob = (payload: unknown): payload is ReviewJob =>
  ReviewJob.safeParse(payload).success;

/** Only a 5-star review left for everyone is worth a job: the rest are passed by without one. */
export const wantsReview: AddonWants = (p) => p['rating'] === 5 && p['shared'] === true;

/** Refusals that mean "not here, not now": the add-on asked is off or gone, or the review can't be drawn. */
const QUIET = new Set([
  'addon_inactive',
  'addon_not_shared',
  'design_review_unfit',
  'design_starter_gone',
  'picture_library_full',
]);
const quiet = (e: unknown): e is HfosError =>
  e instanceof HfosError && (e.code === 'not_found' || (!!e.rule && QUIET.has(e.rule)));

/** `review.received`: asks Content Creator, then draws the review when it wants posts from reviews. */
export async function reviewReceived(ctx: AddonEventContext): Promise<void> {
  const reviewId = ctx.event.entityId;
  if (!reviewId || !wantsReview((ctx.event.payload ?? {}) as Record<string, unknown>)) return;
  try {
    const wanted = Wanted.parse(
      await askAddonQueryAs(
        ctx.db,
        ctx.actor,
        ctx.manifest,
        'socialcontent.review_posts',
        { workspaceId: ctx.scope.workspaceId },
        ctx.meta,
      ),
    );
    if (!wanted.on || !wanted.sizes.length) return;
    await executeCommand(
      ctx.db,
      reviewMake,
      { workspaceId: ctx.scope.workspaceId, reviewId, sizes: wanted.sizes },
      ctx.actor,
      ctx.meta,
    );
  } catch (e) {
    if (!quiet(e)) throw e;
    ctx.log.info({ reviewId, rule: e.rule ?? e.code }, 'a 5-star review was not drawn');
  }
}

/** `design.review.made`: its pages are drawn in a job of their own, of the heavy kind. */
export async function reviewMade(ctx: AddonEventContext): Promise<void> {
  const made = ReviewMade.safeParse(ctx.event.payload ?? {});
  if (!made.success) return;
  await asWorker(ctx.db, ctx.scope, (tx) =>
    scheduleAddonJob(
      tx,
      { id: ctx.manifest.id, generation: ctx.generation },
      {
        kind: 'design.draw',
        dedupeKey: `design.draw:review:${made.data.designId}`,
        runAt: new Date(),
        payload: { ...made.data, to: 'review' },
        workspaceId: ctx.scope.workspaceId,
        organizationId: ctx.scope.organizationId,
      },
    ),
  );
}

/**
 * The `design.draw` job for a review: each page drawn and kept in Your pictures (one already kept is left as it is),
 * then handed to Content Creator. A design removed meanwhile is drawn all the same: the post was asked for.
 */
export async function drawReview(
  ctx: AddonJobContext,
  job: ReviewJob,
  to: Drawable,
): Promise<JobResult> {
  const ws = ctx.scope.workspaceId;
  const kept = await asWorker(ctx.db, ctx.scope, (tx) =>
    rows<{ id: string; width: number | null; height: number | null }>(
      tx,
      sql`select id, width, height from app.design_pictures
          where workspace_id = ${ws} and status = 'ready'
            and id = any(${`{${job.pictures.map((p) => p.pictureId).join(',')}}`}::uuid[])`,
    ),
  );
  const pictures: { pictureId: string; width: number; height: number }[] = [];
  for (const p of job.pictures) {
    const pageNo = Math.min(p.page, to.doc.pages.length) - 1;
    const on = to.pageOn(pageNo);
    if (!kept.some((k) => k.id === p.pictureId)) {
      const scale = Math.min(to.scaleOn(pageNo), PICTURE_MAX_SIDE / Math.max(on.width, on.height));
      const [drawn] = await drawPages(
        { doc: to.doc, page: to.page, scale, type: 'image/png', pages: [pageNo] },
        to.deps,
      );
      const made = await makePicture(drawn!.bytes);
      const path = `${ws}/${p.pictureId}.webp`;
      assertInWorkspace(path, ws);
      await ctx.store.upload(PICTURE_BUCKET, path, made.webp, 'image/webp', { upsert: true });
      try {
        await executeCommand(
          ctx.db,
          pictureStore,
          {
            workspaceId: ws,
            pictureId: p.pictureId,
            name: p.name,
            words: `A 5-star review: ${p.name}`.slice(0, 200),
            made: { path, width: made.width, height: made.height, bytes: made.webp.length },
            by: null,
          },
          ctx.actor,
          ctx.meta,
        );
      } catch (e) {
        // The library filled up since: nothing more is kept, and trying again wouldn't help.
        if (e instanceof HfosError && e.rule === 'picture_library_full') {
          await ctx.store.remove(PICTURE_BUCKET, path);
          return;
        }
        throw e;
      }
    }
    // The size the page was drawn for, which is what Content Creator matches each network's picture by.
    pictures.push({ pictureId: p.pictureId, width: Math.round(on.width), height: Math.round(on.height) });
  }
  try {
    await askAddonCommandAs(
      ctx.db,
      ctx.actor,
      ctx.manifest,
      'socialcontent.content.from_review',
      { workspaceId: ws, reviewId: job.reviewId, pictures },
      ctx.meta,
    );
  } catch (e) {
    // Content Creator was turned off since it asked: the design and its pictures stay, for a person to use.
    if (!quiet(e)) throw e;
    ctx.log.info({ reviewId: job.reviewId, rule: e.rule ?? e.code }, 'a review’s pictures were not handed on');
  }
}
