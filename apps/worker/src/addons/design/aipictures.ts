/**
 * AI pictures in the worker (docs/designstudio.md, "AI pictures"; `@hfos/core/addons/design/aipictures`): a picture
 * made from a few words by OpenAI's image model (../../pictures.ts), and a picture from Your pictures with its
 * background taken away (./cutouts.ts).
 *
 * - **One job each** (`design.aipicture`), queued by `design.aipicture.asked`. Not one of the heavy kind: nearly all
 *   of its time is spent waiting on the model, and drawing files shouldn't wait behind it.
 * - **It ends by saying how it went** (`design.picture.finish`): ready, or failed with why in words for the person.
 *   A reason that trying again won't change (the AI turned it down, the balance has run out) fails it at once; a busy
 *   service is tried three times first.
 * - **Safe to run again.** The picture's id is the ask's, so a job tried again after its picture was uploaded keeps
 *   that one: nothing is made twice, and the charge lands on the same line.
 * - **Charged once it's kept,** a picture made at the price of `ai.image` and a background removed at the price of
 *   `ai.cutout`, with what it really cost beside it. One that isn't kept isn't charged.
 * - **What's set up is asked by the editor** (`design.pictures.can`), which only offers what it can do.
 */
import {
  AI_PICTURE_PRICE,
  AI_PICTURE_RATES,
  AI_PICTURE_REFUSALS as R,
  AI_PICTURE_SIZES,
  AiPictureAsked,
  aiPicturePrompt,
  aiPictureWords,
  CUTOUT_PRICE,
  libraryPicturePath,
  type AiPictureKind,
  type AiPictureShape,
  type DesignPicturesCanOutput,
} from '@hfos/core/addons/design/aipictures';
import { designPictureFinish } from '@hfos/core/addons/design/ops/aipictures';
import {
  aiImageUsageKey,
  executeCommand,
  HfosError,
  PICTURE_BUCKET,
  pictureStore,
  walletRefusal,
  walletRoom,
} from '@hfos/core/server';
import { asWorker, rows, sql } from '@hfos/db/client';
import sharp from 'sharp';
import { z } from 'zod';
import { assertInWorkspace } from '../../handlers/file-removed';
import type { JobResult } from '../../jobs';
import { makePicture, type MadePicture } from '../../look/pictures';
import { chargeUsage } from '../../money/wallet';
import { PictureError } from '../../pictures';
import { scheduleAddonJob } from '../queue';
import type {
  AddonEventContext,
  AddonJobContext,
  AddonScopeContext,
  AddonWorkerAction,
} from '../types';
import {
  CUTOUT_COST_MICROS,
  CUTOUT_MODEL,
  cutOut,
  cutoutKeyOf,
  CutoutError,
  standInCutOut,
} from './cutouts';

export const AI_PICTURE_JOB = 'design.aipicture';
export const PICTURES_CAN_ACTION = 'design.pictures.can';

/** How many times a busy service is asked before the person is told it didn't work. */
const TRIES = 3;

/** A reason for the person that trying again won't change. */
class Stop extends Error {}

/** The stand-in services (development and the browser tests, never production). */
const standIn = (ctx: Pick<AddonScopeContext, 'addonConnect'>): boolean => !!ctx.addonConnect?.fake;

/** `design.aipicture.asked`: its job, now. */
export async function aiPictureAsked(ctx: AddonEventContext): Promise<void> {
  const asked = AiPictureAsked.safeParse(ctx.event.payload ?? {});
  if (!asked.success) return;
  await asWorker(ctx.db, ctx.scope, (tx) =>
    scheduleAddonJob(
      tx,
      { id: ctx.manifest.id, generation: ctx.generation },
      {
        kind: AI_PICTURE_JOB,
        dedupeKey: `${AI_PICTURE_JOB}:${asked.data.askId}`,
        runAt: new Date(),
        payload: { askId: asked.data.askId },
        workspaceId: ctx.scope.workspaceId,
        organizationId: ctx.scope.organizationId,
      },
    ),
  );
}

type Ask = {
  readonly id: string;
  readonly kind: AiPictureKind;
  readonly ask: string;
  readonly shape: AiPictureShape | null;
  readonly source_path: string | null;
  readonly name: string;
  readonly status: string;
  readonly asked_by: string | null;
};

interface Made {
  /** The picture as it came: a PNG. */
  readonly bytes: Buffer;
  /** What's kept beside the charge: who made it, and what it really cost. */
  readonly meta: Record<string, unknown>;
}

/**
 * The stand-in picture: two soft colors and a sun, the size the model would have drawn. Enough for a browser test to
 * see a picture arrive.
 */
async function standInPicture(shape: AiPictureShape): Promise<Buffer> {
  const { width, height } = AI_PICTURE_SIZES[shape];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8ec5fc"/><stop offset="1" stop-color="#e0c3fc"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/><circle cx="${width * 0.7}" cy="${height * 0.3}" r="${Math.min(width, height) * 0.12}" fill="#fff6c9"/></svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

/** A picture from a few words. */
async function makeOne(ctx: AddonJobContext, ask: Ask): Promise<Made> {
  const shape = ask.shape ?? 'square';
  const maker = ctx.pictures;
  if (!maker) {
    if (standIn(ctx)) return { bytes: await standInPicture(shape), meta: { standIn: true } };
    throw new Stop(R.makeOff);
  }
  try {
    const made = await maker.make(aiPicturePrompt(ask.ask), {
      square: shape === 'square',
      wide: shape === 'wide',
    });
    if (made.model !== maker.model)
      ctx.log.warn(
        { askId: ask.id, model: maker.model, backup: made.model },
        'the image model was busy; the backup made the picture',
      );
    return {
      bytes: made.bytes,
      meta: { model: made.model, ...(made.usage ? { openAi: made.usage } : {}) },
    };
  } catch (e) {
    if (e instanceof PictureError && e.refused) throw new Stop(R.turnedDown);
    // Turned down as asked for some other reason: asking the same again won't go differently.
    if (e instanceof PictureError && !e.retryable) {
      ctx.log.error({ err: e, askId: ask.id }, 'the image model refused a design’s picture');
      throw new Stop(R.busy);
    }
    throw e;
  }
}

/** A picture from Your pictures, with its background taken away. */
async function cutOne(ctx: AddonJobContext, ask: Ask): Promise<Made> {
  const ws = ctx.scope.workspaceId;
  const source = ask.source_path ?? '';
  assertInWorkspace(source, ws);
  // Removed from Your pictures since it was asked for.
  if (!(await ctx.store.exists(PICTURE_BUCKET, source))) throw new Stop(R.sourceGone);
  const original = await ctx.store.download(PICTURE_BUCKET, source);
  const key = cutoutKeyOf(ctx);
  if (!key) {
    if (standIn(ctx)) return { bytes: await standInCutOut(original), meta: { standIn: true } };
    throw new Stop(R.cutoutOff);
  }
  try {
    return {
      bytes: await cutOut(key, original),
      meta: { provider: 'fal', model: CUTOUT_MODEL, costMicros: CUTOUT_COST_MICROS },
    };
  } catch (e) {
    if (e instanceof CutoutError && e.why === 'unreadable') throw new Stop(R.cutoutUnreadable);
    if (e instanceof CutoutError && e.why === 'nothing') throw new Stop(R.cutoutNothing);
    if (e instanceof CutoutError && !e.retryable) {
      // A wrong key, or no credit left at fal: ours to fix, not the person's.
      ctx.log.error({ err: e, askId: ask.id }, 'the cut-out service refused a design’s picture');
      throw new Stop(R.cutoutFailed);
    }
    throw e;
  }
}

/** `design.aipicture`: makes the picture, keeps it in Your pictures, charges it, and says how it went. */
export async function aiPictureJob(ctx: AddonJobContext): Promise<JobResult> {
  const asked = AiPictureAsked.safeParse(ctx.job.payload ?? {});
  if (!asked.success) return;
  const ws = ctx.scope.workspaceId;
  const [ask] = await asWorker(ctx.db, ctx.scope, (tx) =>
    rows<Ask>(
      tx,
      sql`select id, kind, ask, shape, source_path, name, status, asked_by
          from addon_design.picture_asks
          where id = ${asked.data.askId} and workspace_id = ${ws}`,
    ),
  );
  // Finished already, or gone with the add-on's data.
  if (!ask || ask.status !== 'waiting') return;
  const finish = (
    said:
      | { status: 'ready'; width: number; height: number }
      | { status: 'failed'; problem: string },
  ) =>
    executeCommand(
      ctx.db,
      designPictureFinish,
      { workspaceId: ws, askId: ask.id, ...said },
      ctx.actor,
      ctx.meta,
    ).then(() => undefined);
  const fail = (problem: string) => finish({ status: 'failed', problem });

  const path = libraryPicturePath(ws, ask.id);
  assertInWorkspace(path, ws);
  let kept: MadePicture;
  let meta: Record<string, unknown> = {};
  if (await ctx.store.exists(PICTURE_BUCKET, path)) {
    // Made and uploaded on an earlier try: that one is kept, and nothing is made again.
    const webp = await ctx.store.download(PICTURE_BUCKET, path);
    const size = await sharp(webp).metadata();
    kept = { webp, width: size.width ?? 1, height: size.height ?? 1 };
  } else {
    const room = await asWorker(ctx.db, ctx.scope, (tx) =>
      walletRoom(tx, ws, 'ai', (m, e) => ctx.log.error({ err: e }, m)),
    );
    if (!room.allowed) return fail(walletRefusal(room, 'ai').message);
    let made: Made;
    try {
      made = ask.kind === 'make' ? await makeOne(ctx, ask) : await cutOne(ctx, ask);
    } catch (e) {
      if (e instanceof Stop) return fail(e.message);
      if (ctx.attempt >= TRIES) {
        ctx.log.error({ err: e, askId: ask.id, kind: ask.kind }, 'a design’s AI picture failed');
        return fail(ask.kind === 'make' ? R.busy : R.cutoutFailed);
      }
      throw e;
    }
    meta = made.meta;
    try {
      kept = await makePicture(made.bytes);
    } catch (e) {
      ctx.log.error({ err: e, askId: ask.id }, 'a design’s AI picture couldn’t be kept');
      return fail(ask.kind === 'make' ? R.busy : R.cutoutFailed);
    }
    await ctx.store.upload(PICTURE_BUCKET, path, kept.webp, 'image/webp', { upsert: true });
  }

  try {
    await executeCommand(
      ctx.db,
      pictureStore,
      {
        workspaceId: ws,
        pictureId: ask.id,
        name: ask.name,
        words: ask.kind === 'make' ? aiPictureWords(ask.ask) : aiPictureWords(ask.name),
        made: { path, width: kept.width, height: kept.height, bytes: kept.webp.length },
        by: ask.asked_by,
      },
      ctx.actor,
      ctx.meta,
    );
  } catch (e) {
    // The library filled up since it was asked for: nothing is kept or charged, and trying again wouldn't help.
    if (e instanceof HfosError && e.rule === 'picture_library_full') {
      await ctx.store.remove(PICTURE_BUCKET, path);
      return fail(R.full);
    }
    throw e;
  }
  // Charged by the ask, so a job tried again from here lands on the same line.
  await chargeUsage(ctx.wallet, ctx.scope, {
    parts: [{ key: AI_PICTURE_RATES[ask.kind], quantity: 1 }],
    idempotencyKey: aiImageUsageKey(ask.id),
    subject:
      ask.kind === 'make'
        ? `A picture made in Design Studio: “${ask.ask.slice(0, 80)}”`
        : `A background removed in Design Studio: “${ask.ask.slice(0, 80)}”`,
    meta: { askId: ask.id, kind: ask.kind, ...meta },
  });
  await finish({ status: 'ready', width: kept.width, height: kept.height });
}

/** What's set up here, and whether the balance allows one: asked by the editor before it offers either. */
export const picturesCanNow: AddonWorkerAction<Record<string, never>> = {
  permission: 'design.use',
  ai: {
    tool: 'design_can_make_pictures',
    description: `See whether Design Studio can make a picture with AI here (make) and remove a picture’s background (cutout), before offering either: each is true only where HandsFreeOS has it set up. stopped says why neither can be asked for just now, such as a balance that has run out, in words to pass on. A picture made costs the business ${AI_PICTURE_PRICE} and a background removed ${CUTOUT_PRICE}, each once it’s done. It changes nothing.`,
    autonomy: 'auto',
    keywords: ['ai picture', 'remove background', 'can you make a picture'],
  },
  input: z.object({}),
  async run(ctx): Promise<DesignPicturesCanOutput> {
    const room = await asWorker(ctx.db, ctx.scope, (tx) =>
      walletRoom(tx, ctx.scope.workspaceId, 'ai', (m, e) => ctx.log.error({ err: e }, m)),
    );
    return {
      make: !!ctx.pictures || standIn(ctx),
      cutout: !!cutoutKeyOf(ctx) || standIn(ctx),
      stopped: room.allowed ? null : walletRefusal(room, 'ai').message,
    };
  },
};
