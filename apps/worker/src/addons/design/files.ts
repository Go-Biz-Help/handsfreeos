/**
 * A design put on a customer (docs/designstudio.md, "A design on a customer"): `design.design.attach` says what was
 * asked for (`design.file.asked`), and the worker draws the file and keeps it on the customer, the company, the lead
 * or the record, with core's `file.store`, so it's under Files there and on the timeline.
 *
 * - **One job a file**, queued by the event, of the heavy kind: drawing is done in the worker's own process, one at a
 *   time.
 * - **Safe to run again.** The file's id was made when it was asked for, so a job tried again keeps one file, in
 *   one place.
 * - **Drawn from the design as it is when the job runs**, in the brand kit as it is now: a moment after it was asked
 *   for, as a rule.
 */
import { withBrand } from '@hfos/core/addons/design/brand';
import { DESIGN_FILE_KINDS, DesignDoc } from '@hfos/core/addons/design/doc';
import { brandKitOf, readKit } from '@hfos/core/addons/design/ops/common';
import { pageSizeOf, workerSizeOf, type DesignUnit } from '@hfos/core/addons/design/sizes';
import { executeCommand, fileStore, storedFilePath } from '@hfos/core/server';
import { asWorker, rows, sql } from '@hfos/db/client';
import { z } from 'zod';
import { assertInWorkspace } from '../../handlers/file-removed';
import type { JobResult } from '../../jobs';
import { scheduleAddonJob } from '../queue';
import type { AddonEventContext, AddonJobContext } from '../types';
import { drawPages, drawPdf, type FontSource } from './draw';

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

/** `design.file.asked`: its job, now. */
export async function fileAsked(ctx: AddonEventContext): Promise<void> {
  const asked = Asked.safeParse(ctx.event.payload ?? {});
  if (!asked.success) return;
  await asWorker(ctx.db, ctx.scope, (tx) =>
    scheduleAddonJob(
      tx,
      { id: ctx.manifest.id, generation: ctx.generation },
      {
        kind: DRAW_JOB,
        dedupeKey: `${DRAW_JOB}:${asked.data.fileId}`,
        runAt: new Date(),
        payload: asked.data,
        workspaceId: ctx.scope.workspaceId,
        organizationId: ctx.scope.organizationId,
      },
    ),
  );
}

/** Tests hand the drawer fonts from files; the worker gets them from Google. */
let fontSource: FontSource | undefined;
export const setDesignFontSource = (source: FontSource | undefined): void => {
  fontSource = source;
};

/** `design.draw`: draws the file and keeps it where it was asked for. */
export async function drawFileJob(ctx: AddonJobContext): Promise<JobResult> {
  const asked = Asked.safeParse(ctx.job.payload ?? {});
  if (!asked.success) return;
  const { designId, kind, recordType, recordId, fileId, fileName } = asked.data;
  const ws = ctx.scope.workspaceId;
  const got = await asWorker(ctx.db, ctx.scope, async (tx) => {
    const [d] = await rows<{
      name: string;
      doc: unknown;
      unit: DesignUnit;
      width: number;
      height: number;
    }>(
      tx,
      sql`select r.name, d.doc, d.unit, d.width::float8 as width, d.height::float8 as height
          from addon_design.designs d join app.custom_records r on r.id = d.record_id
          where d.record_id = ${designId} and d.workspace_id = ${ws}`,
    );
    return d ? { d, kit: brandKitOf(await readKit(tx, ws)) } : null;
  });
  // Removed for good since it was asked for (the add-on's data deleted): nothing to draw.
  if (!got) return;
  const read = DesignDoc.safeParse(got.d.doc);
  if (!read.success) return;
  const size = { unit: got.d.unit, width: got.d.width, height: got.d.height };
  const page = pageSizeOf(size);
  const doc = withBrand(read.data, got.kit, page);
  const { scale } = workerSizeOf(size);
  const deps = { store: ctx.store, workspaceId: ws, ...(fontSource ? { fonts: fontSource } : {}) };
  const bytes =
    kind === 'pdf'
      ? await drawPdf({ name: got.d.name, doc, size, page, scale }, deps)
      : (await drawPages({ doc, page, scale, type: 'image/png', pages: [0] }, deps))[0]!.bytes;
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
