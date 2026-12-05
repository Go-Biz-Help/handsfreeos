/**
 * What the worker draws of a design when nobody is at a browser for it (docs/designstudio.md, "Files the worker
 * draws"):
 *
 * - **A design put on a customer** ("A design on a customer"): `design.design.attach` says what was asked for
 *   (`design.file.asked`), and the worker draws the file and keeps it on the customer, the company, the lead or the
 *   record, with core's `file.store`, so it's under Files there and on the timeline.
 * - **A design kept in Your pictures** ("In Your pictures"): `design.design.keep_picture` says which page
 *   (`design.picture.asked`), and the worker draws it, makes the copy everyone sees the way an upload is made, and
 *   keeps it with core's `picture.store`.
 *
 * - **A customer's 5-star review** (./review.ts): each page of the design drawn from it kept in Your pictures, then
 *   handed to Content Creator for a post.
 *
 * Every way:
 *
 * - **One job each**, queued by the event, of the heavy kind: drawing is done in the worker's own process, one at a
 *   time.
 * - **Safe to run again.** The file's or the picture's id was made when it was asked for, so a job tried again keeps
 *   one, in one place.
 * - **Drawn from the design as it is when the job runs**, in the brand kit as it is now: a moment after it was asked
 *   for, as a rule.
 * - **A file on a customer says their own details** ("One for each customer"): a blank in the design's words is
 *   filled from whoever the file goes on, as they are when the job runs. That is how one design becomes a file for
 *   each of many: `design.design.attach_many` asks once for each.
 */
import { blanksIn, filledDoc } from '@hfos/core/addons/design/blanks';
import { withBrand } from '@hfos/core/addons/design/brand';
import { CLIP_STILL_TYPE } from '@hfos/core/addons/design/clips';
import { DESIGN_FILE_KINDS, DesignDoc, picturesIn } from '@hfos/core/addons/design/doc';
import {
  MOCKUP_KEYS,
  MOCKUP_SIZE_LEAST,
  MOCKUP_SIZE_MOST,
  MOCKUP_WIDE,
  mockupOf,
  mockupPictureSide,
} from '@hfos/core/addons/design/mockups';
import { brandKitOf, readKit } from '@hfos/core/addons/design/ops/common';
import { readFills, type FillRecordType } from '@hfos/core/addons/design/ops/fill';
import {
  pageSizeOf,
  sizeOnPage,
  workerSizeOf,
  type DesignUnit,
} from '@hfos/core/addons/design/sizes';
import {
  executeCommand,
  fileStore,
  HfosError,
  PICTURE_BUCKET,
  PICTURE_MAX_SIDE,
  pictureStore,
  storedFilePath,
} from '@hfos/core/server';
import { asWorker, rows, sql } from '@hfos/db/client';
import { z } from 'zod';
import { assertInWorkspace } from '../../handlers/file-removed';
import type { JobResult } from '../../jobs';
import { makePicture } from '../../look/pictures';
import { scheduleAddonJob } from '../queue';
import type { AddonEventContext, AddonJobContext, AddonScopeContext } from '../types';
import { drawOnProduct, drawPages, drawPdf, type FontSource } from './draw';
import { drawReview, isReviewJob } from './review';

export const DRAW_JOB = 'design.draw';

/** What `design.file.asked` carries, and so what its job is handed. */
const Asked = z.object({
  designId: z.uuid(),
  kind: z.enum(DESIGN_FILE_KINDS),
  recordType: z.enum(['person', 'company', 'lead', 'custom_record']),
  recordId: z.uuid(),
  fileId: z.uuid(),
  fileName: z.string().min(1).max(200),
});

/** What `design.picture.asked` carries. Its job is handed the same, marked as a picture. */
const PictureAsked = z.object({
  designId: z.uuid(),
  page: z.int().min(1),
  pictureId: z.uuid(),
  pictureName: z.string().min(1).max(200),
  by: z.uuid().nullable().default(null),
  /** The page shown on a product ("On a product"), not as it is: which one, its color, and how big the design is. */
  mockup: z
    .object({
      product: z.enum(MOCKUP_KEYS),
      color: z.string().regex(/^#[0-9a-f]{6}$/i),
      size: z.int().min(MOCKUP_SIZE_LEAST).max(MOCKUP_SIZE_MOST),
    })
    .optional(),
});
const PictureJob = PictureAsked.extend({ to: z.literal('pictures') });

function queue(ctx: AddonEventContext, id: string, payload: Record<string, unknown>) {
  return asWorker(ctx.db, ctx.scope, (tx) =>
    scheduleAddonJob(
      tx,
      { id: ctx.manifest.id, generation: ctx.generation },
      {
        kind: DRAW_JOB,
        dedupeKey: `${DRAW_JOB}:${id}`,
        runAt: new Date(),
        payload,
        workspaceId: ctx.scope.workspaceId,
        organizationId: ctx.scope.organizationId,
      },
    ),
  );
}

/** `design.file.asked`: its job, now. */
export async function fileAsked(ctx: AddonEventContext): Promise<void> {
  const asked = Asked.safeParse(ctx.event.payload ?? {});
  if (!asked.success) return;
  await queue(ctx, asked.data.fileId, asked.data);
}

/** `design.picture.asked`: its job, now. */
export async function pictureAsked(ctx: AddonEventContext): Promise<void> {
  const asked = PictureAsked.safeParse(ctx.event.payload ?? {});
  if (!asked.success) return;
  await queue(ctx, asked.data.pictureId, { ...asked.data, to: 'pictures' });
}

/** Tests hand the drawer fonts from files; the worker gets them from Google. */
let fontSource: FontSource | undefined;
export const setDesignFontSource = (source: FontSource | undefined): void => {
  fontSource = source;
};

/**
 * The design as it is now, in the brand kit as it is now, ready to draw; null when it can't be. `removed` says it's
 * been taken off Designs since: a file asked for before that is still drawn, a phone looking at it is told it's gone.
 */
export async function readToDraw(
  ctx: Pick<AddonScopeContext, 'db' | 'scope' | 'store'>,
  designId: string,
) {
  const ws = ctx.scope.workspaceId;
  const got = await asWorker(ctx.db, ctx.scope, async (tx) => {
    const [d] = await rows<{
      name: string;
      doc: unknown;
      size_key: string | null;
      unit: DesignUnit;
      width: number;
      height: number;
      revision: number;
      preview_revision: number | null;
      removed: boolean;
    }>(
      tx,
      sql`select r.name, d.doc, d.size_key, d.unit, d.width::float8 as width, d.height::float8 as height,
                 d.revision, d.preview_revision, r.archived_at is not null as removed
          from addon_design.designs d join app.custom_records r on r.id = d.record_id
          where d.record_id = ${designId} and d.workspace_id = ${ws}`,
    );
    if (!d) return null;
    // Where the stills of its video clips are kept: what a file or a picture of the design shows of a clip.
    const drawing = DesignDoc.safeParse(d.doc);
    const stillIds = drawing.success
      ? [...new Set(picturesIn(drawing.data).flatMap((p) => (p.from === 'clip' ? [p.poster] : [])))]
      : [];
    // Each a ready JPEG on one of this business's designs, never a file on a customer's record.
    const stills = stillIds.length
      ? await rows<{ id: string; bucket: string; object_path: string }>(
          tx,
          sql`select f.id, f.bucket, f.object_path
              from app.files f
              join addon_design.designs o on o.record_id = f.record_id and o.workspace_id = f.workspace_id
              where f.id = any(${`{${stillIds.join(',')}}`}::uuid[]) and f.workspace_id = ${ws}
                and f.record_type = 'custom_record' and f.status = 'ready' and f.deleted_at is null
                and f.mime_type = ${CLIP_STILL_TYPE}`,
        )
      : [];
    return { d, kit: brandKitOf(await readKit(tx, ws)), stills };
  });
  // Removed for good since it was asked for (the add-on's data deleted): nothing to draw.
  if (!got) return null;
  const read = DesignDoc.safeParse(got.d.doc);
  if (!read.success) return null;
  // The design's size: its first page's, and what a page that says none of its own is.
  const size = {
    sizeKey: got.d.size_key,
    unit: got.d.unit,
    width: got.d.width,
    height: got.d.height,
  };
  const page = pageSizeOf(size);
  const doc = withBrand(read.data, got.kit, page);
  /** One page's own size, counted from 0, and how many times its own units the worker draws it. */
  const sizeOn = (index: number) => sizeOnPage(doc.pages[index], size);
  return {
    name: got.d.name,
    size,
    page,
    sizeOn,
    pageOn: (index: number) => pageSizeOf(sizeOn(index)),
    scaleOn: (index: number) => workerSizeOf(sizeOn(index)).scale,
    revision: got.d.revision,
    previewRevision: got.d.preview_revision,
    removed: got.d.removed,
    doc,
    deps: {
      store: ctx.store,
      workspaceId: ws,
      ...(fontSource ? { fonts: fontSource } : {}),
      clipStills: new Map(
        got.stills.map((f) => [f.id, { bucket: f.bucket, objectPath: f.object_path }]),
      ),
    },
  };
}

/** A design read to draw: what `readToDraw` answers when there's one. */
export type Drawable = NonNullable<Awaited<ReturnType<typeof readToDraw>>>;

/**
 * A drawing as it reads for whoever its file goes on: their details in its blanks. One with nothing on file for a
 * blank gets nothing there, never the braces.
 */
export async function filledFor(
  ctx: Pick<AddonScopeContext, 'db' | 'scope'>,
  doc: DesignDoc,
  recordType: FillRecordType,
  recordId: string,
): Promise<DesignDoc> {
  if (!blanksIn(doc).length) return doc;
  const [fill] = await asWorker(ctx.db, ctx.scope, (tx) =>
    readFills(tx, ctx.scope.workspaceId, recordType, [recordId]),
  );
  return filledDoc(doc, fill?.values ?? {}).doc;
}

/** `design.draw`: draws the file or the picture and keeps it where it was asked for. */
export async function drawFileJob(ctx: AddonJobContext): Promise<JobResult> {
  const picture = PictureJob.safeParse(ctx.job.payload ?? {});
  if (picture.success) return drawPicture(ctx, picture.data);
  // A customer's 5-star review, drawn into Your pictures and handed to Content Creator (./review.ts).
  if (isReviewJob(ctx.job.payload)) {
    const review = await readToDraw(ctx, ctx.job.payload.designId);
    return review ? drawReview(ctx, ctx.job.payload, review) : undefined;
  }
  const asked = Asked.safeParse(ctx.job.payload ?? {});
  if (!asked.success) return;
  const { designId, kind, recordType, recordId, fileId, fileName } = asked.data;
  const ws = ctx.scope.workspaceId;
  const to = await readToDraw(ctx, designId);
  if (!to) return;
  const { size, page, deps } = to;
  const doc = await filledFor(ctx, to.doc, recordType, recordId);
  const bytes =
    kind === 'pdf'
      ? await drawPdf({ name: to.name, doc, size, page }, deps)
      : (
          await drawPages({ doc, page, scale: to.scaleOn(0), type: 'image/png', pages: [0] }, deps)
        )[0]!.bytes;
  const mimeType = kind === 'pdf' ? 'application/pdf' : 'image/png';
  const path = storedFilePath(ws, recordType, recordId, fileId, fileName);
  assertInWorkspace(path, ws);
  await ctx.store.upload('attachments', path, bytes, mimeType, { upsert: true });
  await executeCommand(
    ctx.db,
    fileStore,
    { workspaceId: ws, id: fileId, recordType, recordId, name: fileName, mimeType, from: 'design' },
    ctx.actor,
    ctx.meta,
  );
}

/** What a picture of a page says for people who can't see it: its biggest words. */
function pageWords(doc: DesignDoc, pageNo: number): string {
  let biggest: { size: number; text: string } | null = null;
  for (const l of doc.pages[pageNo]?.layers ?? [])
    if (l.kind === 'text' && l.text.trim() && (!biggest || l.size > biggest.size))
      biggest = { size: l.size, text: l.text };
  return (biggest?.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);
}

/** What a picture of a page on a product says: the page's biggest words, and what it's on ("Fall sale on a mug"). */
function mockupWords(product: string | undefined, words: string): string {
  const on = product ? mockupOf(product)?.on : undefined;
  return on ? `${words} ${on}`.trim().slice(0, 200) : words;
}

/** One page of a design, drawn and kept in Your pictures: as it is, or shown on a product. */
async function drawPicture(
  ctx: AddonJobContext,
  asked: z.infer<typeof PictureJob>,
): Promise<JobResult> {
  const ws = ctx.scope.workspaceId;
  const to = await readToDraw(ctx, asked.designId);
  if (!to) return;
  // A page removed since it was asked for: the last one there is.
  const pageNo = Math.min(asked.page, to.doc.pages.length) - 1;
  // The library keeps a copy at most this many pixels on its longer side, so nothing bigger is drawn.
  const on = to.pageOn(pageNo);
  const long = Math.max(on.width, on.height);
  let bytes: Buffer;
  if (asked.mockup) {
    // The scene as big as the library keeps, and the page as sharp as it shows on it.
    const scale = PICTURE_MAX_SIDE / MOCKUP_WIDE;
    bytes = await drawOnProduct(
      {
        doc: to.doc,
        page: to.page,
        pageNo,
        pageScale: mockupPictureSide(asked.mockup, on.width, on.height, scale) / long,
        mockup: asked.mockup,
        scale,
      },
      to.deps,
    );
  } else {
    const scale = Math.min(to.scaleOn(pageNo), PICTURE_MAX_SIDE / long);
    const [drawn] = await drawPages(
      { doc: to.doc, page: to.page, scale, type: 'image/png', pages: [pageNo] },
      to.deps,
    );
    bytes = drawn!.bytes;
  }
  const made = await makePicture(bytes);
  const path = `${ws}/${asked.pictureId}.webp`;
  assertInWorkspace(path, ws);
  await ctx.store.upload(PICTURE_BUCKET, path, made.webp, 'image/webp', { upsert: true });
  try {
    await executeCommand(
      ctx.db,
      pictureStore,
      {
        workspaceId: ws,
        pictureId: asked.pictureId,
        name: asked.pictureName,
        words: mockupWords(asked.mockup?.product, pageWords(to.doc, pageNo)),
        made: { path, width: made.width, height: made.height, bytes: made.webp.length },
        by: asked.by,
      },
      ctx.actor,
      ctx.meta,
    );
  } catch (e) {
    // The library filled up since it was asked for: nothing is kept, and trying again wouldn't help.
    if (e instanceof HfosError && e.rule === 'picture_library_full') {
      await ctx.store.remove(PICTURE_BUCKET, path);
      return;
    }
    throw e;
  }
}
