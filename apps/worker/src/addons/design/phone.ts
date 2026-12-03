/**
 * A page of a design, drawn for a phone (docs/designstudio.md, "On the phone"; `@hfos/core/addons/design/phone`).
 * A phone can't draw a design itself, so its screens ask here: a picture to look at, or a sharper one to share.
 *
 * - **Drawn, sent and forgotten.** The picture goes back in the answer. Nothing is kept in Storage, so nothing is
 *   left behind when a design is removed or the add-on's data is deleted.
 * - **One at a time.** Drawing is done in the worker's own process, so asks wait their turn here, and past a few
 *   waiting the next is told to try again in a moment.
 * - **As the design is now,** in the brand kit as it is now, the way a file the worker draws is.
 * - **It keeps the small picture up to date.** A first page drawn to look at, for a design whose small picture is
 *   missing or behind (its words were just changed on the phone, say), is kept as that small picture too, so Designs
 *   shows it on the phone and the web alike.
 * - **Not one of the Assistant's tools.** Its answer is a picture, which the Assistant can neither see nor pass on.
 *   The Assistant gives someone a design as a picture with `design_keep_as_picture`, or as a file on a customer.
 *
 * Refusals a person reads: 404 when the design is gone; 503 `design_draw_busy`; 502 `design_draw_failed`.
 */
import { DESIGN_LIMITS, PREVIEW_SIDE } from '@hfos/core/addons/design/doc';
import { designKeepPreview } from '@hfos/core/addons/design/ops/commands';
import {
  DesignPageDrawInput,
  PHONE_DRAW,
  phoneDrawScale,
  sharedPageName,
  type DesignPageDrawOutput,
} from '@hfos/core/addons/design/phone';
import { DESIGN_REFUSALS } from '@hfos/core/addons/design/words';
import { executeCommand, HfosError } from '@hfos/core/server';
import sharp from 'sharp';
import type { z } from 'zod';
import type { AddonScopeContext, AddonWorkerAction } from '../types';
import { drawPages } from './draw';
import { readToDraw } from './files';

export { PAGE_DRAW_ACTION } from '@hfos/core/addons/design/phone';

/** The drawings asked for, one after another, and how many are waiting or being drawn. */
let turn: Promise<unknown> = Promise.resolve();
let waiting = 0;

/** Runs a drawing once the ones asked for before it are done. Past a few waiting, it's refused instead. */
async function inTurn<T>(run: () => Promise<T>): Promise<T> {
  if (waiting >= PHONE_DRAW.waiting)
    throw HfosError.rule('design_draw_busy', 503, DESIGN_REFUSALS.drawBusy);
  waiting += 1;
  const mine = turn.then(run);
  turn = mine.catch(() => undefined);
  try {
    return await mine;
  } finally {
    waiting -= 1;
  }
}

/**
 * Keeps a first page just drawn as the design's small picture, when the one it has is missing or behind. Never in
 * the way: a picture that can't be kept is left, and the phone still gets the page it asked for.
 */
async function keepSmallPicture(
  ctx: AddonScopeContext,
  designId: string,
  revision: number,
  drawn: Buffer,
): Promise<void> {
  try {
    const small = await sharp(drawn)
      .resize({
        width: PREVIEW_SIDE,
        height: PREVIEW_SIDE,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .jpeg({ quality: 80 })
      .toBuffer();
    const picture = `data:image/jpeg;base64,${small.toString('base64')}`;
    if (picture.length > DESIGN_LIMITS.previewChars) return;
    await executeCommand(
      ctx.db,
      designKeepPreview,
      { workspaceId: ctx.scope.workspaceId, designId, revision, picture },
      ctx.actor,
      ctx.meta,
    );
  } catch (e) {
    ctx.log.warn(
      { err: e, designId },
      'a design’s small picture couldn’t be kept from a phone’s drawing',
    );
  }
}

export const drawPageNow: AddonWorkerAction<z.output<typeof DesignPageDrawInput>> = {
  permission: 'design.use',
  input: DesignPageDrawInput,
  run(ctx, input): Promise<DesignPageDrawOutput> {
    return inTurn(async () => {
      const to = await readToDraw(ctx, input.designId);
      if (!to || to.removed) throw HfosError.notFound(DESIGN_REFUSALS.gone);
      const pages = to.doc.pages.length;
      // A page removed since the phone last looked: the last one there is.
      const page = Math.min(input.page, pages);
      const show = input.for === 'show';
      let drawn;
      try {
        [drawn] = await drawPages(
          {
            doc: to.doc,
            page: to.page,
            scale: phoneDrawScale(to.pageOn(page - 1), to.scaleOn(page - 1), input.for),
            type: show ? 'image/jpeg' : 'image/png',
            quality: 0.85,
            pages: [page - 1],
          },
          to.deps,
        );
      } catch (e) {
        ctx.log.error(
          { err: e, designId: input.designId },
          'a design’s page couldn’t be drawn for a phone',
        );
        throw HfosError.rule('design_draw_failed', 502, DESIGN_REFUSALS.drawFailed);
      }
      if (!drawn) throw HfosError.rule('design_draw_failed', 502, DESIGN_REFUSALS.drawFailed);
      let bytes = drawn.bytes;
      let mimeType: DesignPageDrawOutput['mimeType'] = show ? 'image/jpeg' : 'image/png';
      // A page full of photos is a big PNG: it goes as a JPG, which a phone sends on far faster.
      if (!show && bytes.length > PHONE_DRAW.pngBytes) {
        bytes = await sharp(bytes)
          .flatten({ background: '#ffffff' })
          .jpeg({ quality: 92, chromaSubsampling: '4:4:4' })
          .toBuffer();
        mimeType = 'image/jpeg';
      }
      if (show && page === 1 && to.previewRevision !== to.revision)
        await keepSmallPicture(ctx, input.designId, to.revision, drawn.bytes);
      return {
        designId: input.designId,
        name: to.name,
        revision: to.revision,
        pages,
        page,
        width: drawn.width,
        height: drawn.height,
        mimeType,
        data: bytes.toString('base64'),
        fileName: sharedPageName(to.name, page, pages, mimeType),
      };
    });
  },
};
