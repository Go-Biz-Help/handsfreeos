/**
 * A design's life (docs/designstudio.md): starting one, naming it, saving its drawing, copying it, saving it as a
 * template, starting a new one from a template (the business's own, or a ready-made one), keeping its small picture,
 * bringing back an earlier version, putting it on a customer as a file, catching up with the brand kit, and removing
 * it.
 *
 * A design is a record of the add-on's kind `design_design`, so its name, timeline, tasks, files and search are
 * core's; its row in `addon_design.designs` holds the rest. A template is a design with `template` set: it lives on
 * Templates, and a new design started from it is a copy, so the template never changes under anyone.
 */
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { rows, sql } from '@hfos/db/client';
import {
  customRecordArchive,
  customRecordCreate,
  customRecordUpdate,
} from '../../../commands/custom-record';
import { canAddPictures, pictureLibraryFull, picturesKept } from '../../../commands/picture';
import { HfosError } from '../../../errors';
import { requireHuman, userIdOf } from '../../../kernel/actor';
import { executeCommandWithin, scopeCan } from '../../../kernel/execute';
import { changeMoment } from '../../../kernel/moment';
import { PICTURE_LIBRARY_MAX } from '../../../look/pictures';
import type { CommandContext } from '../../../kernel/types';
import { defineAddonCommand } from '../../server';
import { uuidArray } from '../../../calendar/load';
import { blankLabel, blanksIn, filledDoc } from '../blanks';
import { brandColorOf, withBrand } from '../brand';
import { compose, lookFor } from '../compose';
import {
  blankDoc,
  DESIGN_LIMITS,
  DESIGN_LOOKS,
  designColorOf,
  DesignDoc,
  stockPhotosIn,
  type DesignLook,
  type DesignPicture,
  type DesignVersionWhy,
} from '../doc';
import { designAddon } from '../manifest';
import { MOCKUP_KEYS, mockupName, mockupOf, tidyMockup, type MockupAsk } from '../mockups';
import { resizedDoc, sizingLeavesRoom, withPagesSized } from '../resize';
import {
  BrandFollowOutput,
  DesignAttachInput,
  DesignAttachManyInput,
  DesignAttachManyOutput,
  DesignAttachOutput,
  DesignChangeInput,
  DesignChangeOutput,
  DesignCreateInput,
  DesignInWorkspace,
  DesignKeepPictureInput,
  DesignKeepPictureOutput,
  DesignKeepPreviewInput,
  DesignKeepPreviewOutput,
  DesignMadeOutput,
  DesignMakeInput,
  DesignMakeOutput,
  DesignRef,
  DesignRenameInput,
  DesignResizeInput,
  DesignResizeOutput,
  DesignSaveInput,
  DesignSaveOutput,
  DesignVersionRef,
  DesignVersionRestoreOutput,
  ReviewMakeInput,
  ReviewMakeOutput,
  StarterUseInput,
  TemplateUsedOutput,
  TemplateUseInput,
} from '../schemas';
import {
  designSizeOf,
  measureWords,
  ownSizeProblem,
  pageSizeOf,
  sameMeasure,
  sameSizeKept,
  sizeOnPage,
  sizesOf,
  sizeWords,
  tidyMeasure,
  type DesignSizeKept,
  type DesignUnit,
} from '../sizes';
import {
  REVIEW_STARTER,
  reviewDesignDoc,
  reviewDesignName,
  reviewDesignSize,
  reviewDrawable,
} from '../review';
import { starterDoc, starterOf, starterSize } from '../starters';
import { applySteps, fileIdsIn, pictureIdsIn, StepRefused } from '../steps';
import { designs } from '../tables';
import {
  agoWords,
  DESIGN_ON_MANY_WORDS,
  DESIGN_ON_WORDS,
  DESIGN_REFUSALS,
  DESIGN_WORDS as W,
  designFileName,
  designPictureName,
} from '../words';
import {
  brandKitOf,
  checkDoc,
  designFilesThere,
  designPath,
  fillOf,
  inWorkspace,
  kindId,
  loadDesign,
  loadKit,
  sizedToKeep,
  sizeOfRow,
  type Design,
} from './common';
import { readFills } from './fill';

const PATHS = { designs: 'a/design', templates: 'a/design/templates' } as const;
const str = (v: unknown, key: string) => String((v as Record<string, unknown>)?.[key] ?? '');

/**
 * Whether a call works on the design open in the editor: it names one (the Assistant's calls get it from the screen,
 * `ai.fromScreen`), and doesn't say to make a new one.
 */
const onOpenAsked = (input: unknown): boolean => {
  const i = input as { designId?: unknown; newDesign?: unknown } | null;
  return typeof i?.designId === 'string' && i.designId !== '' && i.newDesign !== true;
};

/**
 * The card for a template going on the design open in the editor: where it goes, in which size, and that what's on it
 * now goes. Null for a new design, which the usual lines say.
 */
function onOpenCard(rehearsed: unknown) {
  const o = rehearsed as { onOpen?: boolean; replaced?: boolean };
  if (!o.onOpen) return null;
  const name = str(rehearsed, 'name');
  return {
    title: W.templates.cardTitleOn(name),
    lines: [
      { label: W.make.where, value: W.make.whereOn(name) },
      { label: W.make.size, value: str(rehearsed, 'size') },
    ],
    ...(o.replaced ? { warning: W.make.replaces } : {}),
  };
}

type Size = DesignSizeKept;

/** The size a new design is asked for in: a ready one, or the person's own, tidied and inside its limits. */
function sizeOf(input: {
  sizeKey?: string | undefined;
  unit?: 'px' | 'in' | undefined;
  width?: number | undefined;
  height?: number | undefined;
}): Size {
  const ready = designSizeOf(input.sizeKey);
  if (ready)
    return { sizeKey: ready.key, unit: ready.unit, width: ready.width, height: ready.height };
  if (!input.unit || input.width == null || input.height == null)
    throw HfosError.rule('design_size_needed', 400, DESIGN_REFUSALS.sizeNeeded);
  const own = tidyMeasure({ unit: input.unit, width: input.width, height: input.height });
  const problem = ownSizeProblem(own);
  if (problem) throw HfosError.rule('design_size_out_of_range', 400, problem);
  return { sizeKey: null, ...own };
}

/** Makes a design's record, named. Its row is written by whoever asked. */
async function newRecord(ctx: CommandContext, name: string): Promise<string> {
  const made = await executeCommandWithin(ctx, customRecordCreate, {
    workspaceId: ctx.scope.workspaceId!,
    typeId: await kindId(ctx),
    name,
  });
  return made.output.customRecordId;
}

/** A copy of a design, as a design or as a template: its drawing and its small picture, starting at revision 1. */
async function copyOf(
  ctx: CommandContext,
  from: Design,
  to: { readonly name: string; readonly template: boolean },
): Promise<string> {
  const id = await newRecord(ctx, to.name);
  const me = userIdOf(ctx.actor);
  await rows(
    ctx.tx,
    sql`insert into addon_design.designs
          (record_id, workspace_id, template, size_key, unit, width, height, doc, revision, preview,
           preview_revision, created_by, edited_by)
        select ${id}, workspace_id, ${to.template}, size_key, unit, width, height, doc, 1, preview,
          case when preview is null then null else 1 end, ${me}, ${me}
        from addon_design.designs
        where record_id = ${from.id} and workspace_id = ${ctx.scope.workspaceId!}`,
  );
  return id;
}

// ------------------------------------------------------------------------------------------------ starting one

export const designCreate = defineAddonCommand(designAddon, {
  name: 'design.design.create',
  description:
    'Start a design on a blank page: in a ready size (a post, a flyer, a newsletter, a business card and more) or a size of your own, with a name.',
  risk: 1,
  input: DesignCreateInput,
  output: DesignMadeOutput,
  permission: 'design.use',
  scope: inWorkspace,
  ai: {
    tool: 'design_start_design',
    description:
      'Start a blank design in Design Studio: a ready size by sizeKey (post, square, story, wide, email for an email header, flyer, newsletter, card, postcard, poster, sign), or a size of your own (unit in or px, with width and height). The person then adds its words, pictures and shapes in the editor, at the link in the answer. While a design is open in the editor (On screen now shows a design id), don’t start another unless they ask for a new or separate one: to make a design there, make it on the open one (design_make_design, or a template with design_use_ready_made), which keeps its size. Asks the person first.',
    autonomy: 'confirm',
    keywords: ['flyer', 'newsletter', 'post', 'business card', 'sign', 'poster', 'graphic'],
    what: (input) => {
      const name = str(input, 'name');
      return name ? `Start a design called “${name}”` : 'Start a design';
    },
    outcome: (output) => ({
      words: W.newDesign.created(str(output, 'name')),
      path: designPath(str(output, 'designId')),
    }),
  },
  emits: ['design.design.created'],
  async handler(ctx, input) {
    const size = sizeOf(input);
    const name = input.name ?? W.newDesign.untitled(designSizeOf(size.sizeKey)?.name ?? null);
    const designId = await newRecord(ctx, name);
    const me = userIdOf(ctx.actor);
    await ctx.tx.insert(designs).values({
      recordId: designId,
      workspaceId: ctx.scope.workspaceId!,
      sizeKey: size.sizeKey,
      unit: size.unit,
      width: size.width,
      height: size.height,
      doc: blankDoc(),
      createdBy: me,
      editedBy: me,
    });
    await ctx.emit({
      type: 'design.design.created',
      entityType: 'custom_record',
      entityId: designId,
      payload: { designId, sizeKey: size.sizeKey, unit: size.unit },
      after: { name, size: sizeWords(size) },
    });
    return { designId, name, template: false };
  },
});

// ------------------------------------------------------------------------------------------------ changing it

export const designRename = defineAddonCommand(designAddon, {
  name: 'design.design.rename',
  description: 'Rename a design or a template.',
  risk: 1,
  input: DesignRenameInput,
  output: DesignMadeOutput,
  permission: 'design.use',
  scope: inWorkspace,
  ai: {
    tool: 'design_rename_design',
    description: 'Rename a design or one of the business’s templates. Asks the person first.',
    autonomy: 'confirm',
    what: (input) => `Rename it “${str(input, 'name')}”`,
    outcome: (output) => ({
      words: W.rename.done(str(output, 'name')),
      path: (output as { template?: boolean }).template ? PATHS.templates : PATHS.designs,
    }),
  },
  // Its record's renaming is core's command, with that command's own event.
  emits: [],
  async handler(ctx, input) {
    const d = await loadDesign(ctx, input.designId, { lock: true });
    if (input.name !== d.name) {
      await executeCommandWithin(ctx, customRecordUpdate, {
        workspaceId: ctx.scope.workspaceId!,
        customRecordId: d.id,
        name: input.name,
      });
      await ctx.tx
        .update(designs)
        .set({ editedBy: userIdOf(ctx.actor), changedAt: changeMoment(ctx.meta) })
        .where(eq(designs.recordId, d.id));
    }
    return { designId: d.id, name: input.name, template: d.template };
  },
});

/** A person's saves within this long of their last one are one sitting: told once, not every few seconds. */
const SITTING_MS = 30 * 60_000;

/**
 * Keeps a design's drawing as it is now as an earlier version (docs/designstudio.md, "Earlier versions"), with who
 * changed it last and when. A blank design isn't worth keeping, and a revision is kept once. The newest ones stay:
 * the oldest goes as one more is kept.
 */
async function keepVersion(ctx: CommandContext, d: Design, why: DesignVersionWhy): Promise<void> {
  if (!d.doc.pages?.some((p) => p.layers.length > 0)) return;
  await rows(
    ctx.tx,
    sql`insert into addon_design.design_versions
          (record_id, workspace_id, revision, doc, why, saved_by, saved_at)
        values (${d.id}, ${ctx.scope.workspaceId!}, ${d.revision}, ${JSON.stringify(d.doc)}::jsonb, ${why},
          ${d.edited_by_id}, ${d.updated_at}::timestamptz)
        on conflict (record_id, revision) do nothing`,
  );
  await rows(
    ctx.tx,
    sql`delete from addon_design.design_versions v
        where v.record_id = ${d.id}
          and v.id not in (
            select k.id from addon_design.design_versions k
            where k.record_id = ${d.id}
            order by k.saved_at desc, k.revision desc
            limit ${DESIGN_LIMITS.versions})`,
  );
}

/**
 * Says which free photos a drawing has gained (docs/designstudio.md, "Free photos"): the photo library asks to be
 * told when one of its photos is chosen, and the worker tells it. One a design already held isn't told again.
 */
async function tellPhotosUsed(
  ctx: CommandContext,
  designId: string,
  before: DesignDoc,
  after: DesignDoc,
): Promise<void> {
  // A drawing kept before pages has none to read.
  const had = new Set((before.pages ? stockPhotosIn(before) : []).map((p) => p.id));
  for (const photo of stockPhotosIn(after))
    if (!had.has(photo.id))
      await ctx.emit({
        type: 'design.photo.used',
        entityType: 'custom_record',
        entityId: designId,
        payload: { designId, photoId: photo.id, url: photo.url },
      });
}

export const designSave = defineAddonCommand(designAddon, {
  name: 'design.design.save',
  description:
    'Save a design’s drawing from the editor: its page, and the words, pictures and shapes on it. Carries the revision it was changed from, and is refused when someone saved a newer one since.',
  risk: 1,
  input: DesignSaveInput,
  output: DesignSaveOutput,
  permission: 'design.use',
  scope: inWorkspace,
  emits: ['design.design.saved', 'design.photo.used'],
  async handler(ctx, input) {
    const d = await loadDesign(ctx, input.designId, { lock: true });
    const me = userIdOf(ctx.actor);
    const at = changeMoment(ctx.meta);
    if (d.revision !== input.revision) {
      const [w] = await rows<{ timezone: string }>(
        ctx.tx,
        sql`select timezone from app.workspaces where id = ${ctx.scope.workspaceId!}`,
      );
      throw HfosError.rule(
        'design_changed_elsewhere',
        409,
        DESIGN_REFUSALS.changedElsewhere(
          d.edited_by_id === me ? 'You' : d.edited_by,
          agoWords(new Date(d.updated_at), at, w?.timezone ?? 'America/Chicago'),
        ),
      );
    }
    checkDoc(ctx, input.doc);
    const revision = d.revision + 1;
    // The editor saves as the person works. History is told once a sitting, and whenever someone else picks it up.
    const sameSitting =
      d.edited_by_id === me && at.getTime() - new Date(d.updated_at).getTime() < SITTING_MS;
    // And the drawing as the last sitting left it (or as it started) is kept, to come back to.
    if (!sameSitting || d.revision === 1) await keepVersion(ctx, d, 'sitting');
    // The design's size is its first page's: said again when that page's size changed, or another page came first.
    const kept = await sizedToKeep(ctx, d, input.doc);
    await ctx.tx
      .update(designs)
      .set({ doc: kept.doc, ...kept.size, revision, editedBy: me, changedAt: at })
      .where(eq(designs.recordId, d.id));
    if (!sameSitting || d.revision === 1)
      await ctx.emit({
        type: 'design.design.saved',
        entityType: 'custom_record',
        entityId: d.id,
        payload: { designId: d.id, revision, template: d.template },
      });
    await tellPhotosUsed(ctx, d.id, d.doc, input.doc);
    return { designId: d.id, revision, savedAt: at.toISOString() };
  },
});

export const designKeepPreview = defineAddonCommand(designAddon, {
  name: 'design.design.keep_preview',
  description:
    'Keep the small picture of a design that the editor drew after a save, for the Designs page. One of a drawing that has changed since is left.',
  risk: 0,
  input: DesignKeepPreviewInput,
  output: DesignKeepPreviewOutput,
  permission: 'design.use',
  scope: inWorkspace,
  // Sent after every save; a repeat keeps the same picture again, so nothing is remembered about each.
  receipt: false,
  emits: [],
  // The worker keeps one too, from a first page it drew for a phone (the worker's addons/design/phone.ts).
  actors: ['human', 'system'],
  async handler(ctx, input) {
    const d = await loadDesign(ctx, input.designId, { lock: true });
    if (input.revision !== d.revision) return { kept: false };
    await ctx.tx
      .update(designs)
      .set({ preview: input.picture, previewRevision: input.revision })
      .where(eq(designs.recordId, d.id));
    return { kept: true };
  },
});

// ------------------------------------------------------------------------------------------------ copies and templates

export const designDuplicate = defineAddonCommand(designAddon, {
  name: 'design.design.duplicate',
  description:
    'Make a copy of a design, or of a template, beside it: “Copy of” and its name, with the same drawing.',
  risk: 1,
  input: DesignRef,
  output: DesignMadeOutput,
  permission: 'design.use',
  scope: inWorkspace,
  ai: {
    tool: 'design_copy_design',
    description:
      'Make a copy of a design (or of a template) with the same drawing, named “Copy of” and its name. Asks the person first.',
    autonomy: 'confirm',
    what: 'Make a copy of it',
    outcome: (output) => ({
      words: W.copy.done(str(output, 'name'), !!(output as { template?: boolean }).template),
      path: designPath(str(output, 'designId')),
    }),
  },
  emits: ['design.design.copied'],
  async handler(ctx, input) {
    const d = await loadDesign(ctx, input.designId);
    const name = W.copy.name(d.name);
    const designId = await copyOf(ctx, d, { name, template: d.template });
    await ctx.emit({
      type: 'design.design.copied',
      entityType: 'custom_record',
      entityId: designId,
      payload: { designId, fromDesignId: d.id, template: d.template },
      after: { name },
    });
    return { designId, name, template: d.template };
  },
});

export const designResize = defineAddonCommand(designAddon, {
  name: 'design.design.resize',
  description:
    'Change size: a design, or a template, laid out again for a page of another size. Everything keeps its place and is made bigger or smaller to fit, and backgrounds stretch to the new edges. By default a copy is made and the design it’s made from stays as it is; with copy false the design itself changes, every page or only one, and what it was is kept as an earlier version first.',
  risk: 1,
  input: DesignResizeInput,
  output: DesignResizeOutput,
  permission: 'design.use',
  scope: inWorkspace,
  ai: {
    tool: 'design_resize_design',
    description:
      'Change a design’s size (or a template’s): a ready size by sizeKey (post, square, story, wide, email for an email header, flyer, newsletter, card, postcard, poster, sign), or a size of your own (unit in or px, with width and height). Left as it is, this makes a copy in the new size and the design stays as it is. With copy false the design itself changes size: every page, or only the page named (counted from 1), which is how one design holds pages of different sizes; what it was is kept in Earlier versions. Everything keeps its place and is made bigger or smaller to fit, and backgrounds stretch to the new edges; nothing is rearranged, so when the answer says room is true the new page is a very different shape and the person may want to move things. Asks the person first.',
    autonomy: 'confirm',
    keywords: [
      'resize',
      'change size',
      'another size',
      'different size',
      'make it a story',
      'square version',
      'make it a flyer',
      'turn it into a post',
      'page size',
    ],
    what: (input) =>
      (input as { copy?: boolean }).copy === false
        ? 'Change the design’s size'
        : 'Make a copy in another size',
    card: (rehearsed) => {
      const r = rehearsed as { copy?: boolean; room?: boolean; page?: number | null };
      if (r.copy === false)
        return {
          title: W.resize.cardTitleHere(str(rehearsed, 'fromName')),
          lines: [
            { label: W.resize.from, value: str(rehearsed, 'fromSize') },
            { label: W.resize.toHere, value: str(rehearsed, 'size') },
            {
              label: W.resize.what,
              value: r.page ? W.resize.whatOne(r.page) : W.resize.whatAll,
            },
            { label: W.resize.before, value: W.resize.beforeValue },
          ],
          ...(r.room ? { warning: W.resize.roomHere } : {}),
        };
      return {
        title: W.resize.cardTitle(str(rehearsed, 'fromName')),
        lines: [
          { label: W.resize.from, value: str(rehearsed, 'fromSize') },
          { label: W.resize.to, value: str(rehearsed, 'size') },
          { label: W.resize.keeps, value: W.resize.keepsValue },
        ],
        ...(r.room ? { warning: W.resize.room } : {}),
      };
    },
    outcome: (output) => ({
      words:
        (output as { copy?: boolean }).copy === false
          ? W.resize.doneHere(str(output, 'name'), str(output, 'size'))
          : W.resize.done(str(output, 'name'), !!(output as { template?: boolean }).template),
      path: designPath(str(output, 'designId')),
    }),
    answer: (output) => ({
      ...(output as Record<string, unknown>),
      link: designPath(str(output, 'designId')),
    }),
  },
  emits: ['design.design.resized', 'design.design.changed'],
  async handler(ctx, input) {
    const here = input.copy === false;
    const d = await loadDesign(ctx, input.designId, { lock: here });
    const size = sizeOf(input);
    const was = sizeOfRow(d);
    const before = DesignDoc.parse(d.doc);
    const many = before.pages.length;
    // What the design is now, in words: its one size, or that its pages differ.
    const sizes = sizesOf(before.pages, was);
    const fromSize = (page: number | null): string =>
      page !== null
        ? sizeWords(sizeOnPage(before.pages[page], was))
        : sizes.length > 1
          ? W.resize.mixed
          : sizeWords(sizes[0]!);

    if (here) {
      const only = input.page === undefined ? null : input.page - 1;
      if (only !== null && !before.pages[only])
        throw HfosError.rule(
          'design_size_page_gone',
          404,
          DESIGN_REFUSALS.sizePageGone(input.page!, many),
        );
      const asked = before.pages.filter((_, i) => only === null || i === only);
      if (asked.every((p) => sameSizeKept(sizeOnPage(p, was), size)))
        throw HfosError.rule(
          'design_size_same',
          409,
          only === null ? DESIGN_REFUSALS.sameSizeHere : DESIGN_REFUSALS.samePageSize(only + 1),
        );
      const read = DesignDoc.safeParse(withPagesSized(before, was, size, only));
      if (!read.success)
        throw HfosError.rule('design_change_wont_keep', 422, DESIGN_REFUSALS.changeWontKeep);
      checkDoc(ctx, read.data);
      // What it was is always kept first: the editor's Undo doesn't reach a change made from outside it.
      await keepVersion(ctx, d, 'sitting');
      const kept = await sizedToKeep(ctx, d, read.data);
      const revision = d.revision + 1;
      await ctx.tx
        .update(designs)
        .set({
          doc: kept.doc,
          ...kept.size,
          revision,
          editedBy: userIdOf(ctx.actor),
          changedAt: changeMoment(ctx.meta),
          preview: null,
          previewRevision: null,
        })
        .where(eq(designs.recordId, d.id));
      const words = sizeWords(size);
      await ctx.emit({
        type: 'design.design.changed',
        entityType: 'custom_record',
        entityId: d.id,
        payload: { designId: d.id, revision, steps: 1, template: d.template },
        after: { changes: [W.resize.said(words, only === null ? null : only + 1, many)] },
      });
      return {
        designId: d.id,
        name: d.name,
        template: d.template,
        fromDesignId: d.id,
        fromName: d.name,
        fromSize: fromSize(only),
        size: words,
        pages: many,
        room: sizingLeavesRoom(before, was, size, only),
        copy: false,
        page: only === null ? null : only + 1,
      };
    }

    if (input.page !== undefined)
      throw HfosError.rule('design_copy_whole_only', 400, DESIGN_REFUSALS.copyWholeOnly);
    // Every page that size already, measured the same way: a copy would be the design again.
    if (before.pages.every((p) => sameMeasure(sizeOnPage(p, was), size)))
      throw HfosError.rule('design_size_same', 409, DESIGN_REFUSALS.sameSize);
    const read = DesignDoc.safeParse(resizedDoc(before, pageSizeOf(was), pageSizeOf(size)));
    if (!read.success)
      throw HfosError.rule('design_change_wont_keep', 422, DESIGN_REFUSALS.changeWontKeep);
    checkDoc(ctx, read.data);
    const name =
      input.name ?? W.resize.name(d.name, designSizeOf(size.sizeKey)?.name ?? measureWords(size));
    const designId = await newRecord(ctx, name);
    const me = userIdOf(ctx.actor);
    await ctx.tx.insert(designs).values({
      recordId: designId,
      workspaceId: ctx.scope.workspaceId!,
      template: d.template,
      sizeKey: size.sizeKey,
      unit: size.unit,
      width: size.width,
      height: size.height,
      doc: read.data,
      createdBy: me,
      editedBy: me,
    });
    await ctx.emit({
      type: 'design.design.resized',
      entityType: 'custom_record',
      entityId: designId,
      payload: {
        designId,
        fromDesignId: d.id,
        template: d.template,
        sizeKey: size.sizeKey,
        unit: size.unit,
      },
      after: { name, size: sizeWords(size), from: d.name },
    });
    return {
      designId,
      name,
      template: d.template,
      fromDesignId: d.id,
      fromName: d.name,
      fromSize: fromSize(null),
      size: sizeWords(size),
      pages: many,
      room: sizingLeavesRoom(before, was, size),
      copy: true,
      page: null,
    };
  },
});

export const templateSave = defineAddonCommand(designAddon, {
  name: 'design.template.save',
  description:
    'Save a design as one of the business’s templates: a copy of it goes on Templates, to start new designs from (next month’s newsletter, the next flyer). The design itself stays as it is.',
  risk: 1,
  input: DesignRef,
  output: DesignMadeOutput,
  permission: 'design.use',
  scope: inWorkspace,
  ai: {
    tool: 'design_save_template',
    description:
      'Save a design as a template: a copy goes on Design Studio’s Templates page, and new designs can start from it (a monthly newsletter, a flyer). The design stays where it is. Asks the person first.',
    autonomy: 'confirm',
    keywords: ['template', 'newsletter template', 'reuse a design'],
    what: 'Save it as a template',
    outcome: (output) => ({
      words: W.templates.saved(str(output, 'name')),
      path: PATHS.templates,
    }),
  },
  emits: ['design.template.saved'],
  async handler(ctx, input) {
    const d = await loadDesign(ctx, input.designId);
    if (d.template)
      throw HfosError.rule('design_already_template', 409, DESIGN_REFUSALS.alreadyTemplate);
    const designId = await copyOf(ctx, d, { name: d.name, template: true });
    await ctx.emit({
      type: 'design.template.saved',
      entityType: 'custom_record',
      entityId: designId,
      payload: { templateId: designId, fromDesignId: d.id },
      after: { name: d.name },
    });
    return { designId, name: d.name, template: true };
  },
});

export const templateUse = defineAddonCommand(designAddon, {
  name: 'design.template.use',
  description:
    'Start a new design from one of the business’s templates: a copy of the template goes on Designs, ready to change, named after it unless a name is given. The template stays as it is.',
  risk: 1,
  input: TemplateUseInput,
  output: TemplateUsedOutput,
  permission: 'design.use',
  scope: inWorkspace,
  ai: {
    tool: 'design_use_template',
    description:
      'Start a design from one of the business’s templates (templateId from design_list_designs with show templates), with a name of its own if given (“December newsletter”). Asked while a design is open in the editor (On screen now shows a design id), the template goes on that design, laid out again for its size, and what was on it is kept in Earlier versions; set newDesign true only when they ask for a new or separate design. The template stays as it is. Asks the person first.',
    autonomy: 'confirm',
    keywords: ['template', 'newsletter', 'start from a template'],
    fromScreen: { id: 'design', input: 'designId', unless: 'newDesign' },
    what: (input) => {
      if (onOpenAsked(input)) return W.templates.whatOn;
      const name = str(input, 'name');
      return name ? `Start “${name}” from the template` : 'Start a design from the template';
    },
    card: (rehearsed) => onOpenCard(rehearsed),
    outcome: (output) => ({
      words: (output as { onOpen?: boolean }).onOpen
        ? W.make.doneOn(str(output, 'name'), (output as { replaced?: boolean }).replaced === true)
        : W.templates.used(str(output, 'name')),
      path: designPath(str(output, 'designId')),
    }),
  },
  emits: ['design.template.used', 'design.design.changed'],
  async handler(ctx, input) {
    const t = await loadDesign(ctx, input.templateId);
    if (!t.template) throw HfosError.rule('design_not_template', 409, DESIGN_REFUSALS.notTemplate);
    if (onOpenAsked(input)) {
      const open = await loadDesign(ctx, input.designId!, { lock: true });
      return templateOnOpen(
        ctx,
        open,
        { doc: DesignDoc.parse(t.doc), size: sizeOfRow(t), name: t.name },
        { templateId: t.id },
      );
    }
    const name = input.name ?? t.name;
    const designId = await copyOf(ctx, t, { name, template: false });
    await ctx.emit({
      type: 'design.template.used',
      entityType: 'custom_record',
      entityId: designId,
      payload: { designId, templateId: t.id },
      after: { name },
    });
    return {
      designId,
      name,
      template: false,
      size: sizeWords(sizeOfRow(t)),
      onOpen: false,
      replaced: false,
    };
  },
});

// ------------------------------------------------------------------------------------------------ earlier versions

export const versionRestore = defineAddonCommand(designAddon, {
  name: 'design.version.restore',
  description:
    'Bring back an earlier version of a design: its drawing becomes what it was then, in the brand kit as it is now. The drawing it had until now is kept as a version first, so it can be brought back too.',
  risk: 1,
  input: DesignVersionRef,
  output: DesignVersionRestoreOutput,
  permission: 'design.use',
  scope: inWorkspace,
  ai: {
    tool: 'design_bring_back_version',
    description:
      'Bring back an earlier version of a design (versionId from design_list_versions). The design’s drawing becomes what it was then; what it is now is kept as a version first, so nothing is lost. Asks the person first.',
    autonomy: 'confirm',
    keywords: ['undo', 'earlier version', 'go back', 'restore', 'history'],
    what: 'Bring back that earlier version',
    outcome: (output) => ({
      words: W.versions.restored(str(output, 'name')),
      path: designPath(str(output, 'designId')),
    }),
    // The model hears that it's done, not the drawing.
    answer: (output) => ({
      designId: str(output, 'designId'),
      name: str(output, 'name'),
      link: designPath(str(output, 'designId')),
    }),
  },
  emits: ['design.version.restored'],
  async handler(ctx, input) {
    const d = await loadDesign(ctx, input.designId, { lock: true });
    const [v] = await rows<{ revision: number; doc: unknown }>(
      ctx.tx,
      sql`select v.revision, v.doc from addon_design.design_versions v
          where v.id = ${input.versionId} and v.record_id = ${d.id}
            and v.workspace_id = ${ctx.scope.workspaceId!}`,
    );
    const read = v ? DesignDoc.safeParse(v.doc) : null;
    if (!v || !read?.success)
      throw HfosError.rule('design_version_gone', 404, DESIGN_REFUSALS.versionGone);
    await keepVersion(ctx, d, 'restore');
    // What followed the brand kit then follows it as it is now.
    const branded = withBrand(read.data, brandKitOf(await loadKit(ctx)), pageSizeOf(d));
    checkDoc(ctx, branded);
    // A version whose first page was another size brings the design's size back with it.
    const { doc, size } = await sizedToKeep(ctx, d, branded);
    const revision = d.revision + 1;
    const at = changeMoment(ctx.meta);
    await ctx.tx
      .update(designs)
      .set({
        doc,
        ...size,
        revision,
        editedBy: userIdOf(ctx.actor),
        changedAt: at,
        preview: null,
        previewRevision: null,
      })
      .where(eq(designs.recordId, d.id));
    await ctx.emit({
      type: 'design.version.restored',
      entityType: 'custom_record',
      entityId: d.id,
      payload: { designId: d.id, revision, fromRevision: v.revision, template: d.template },
    });
    return {
      designId: d.id,
      name: d.name,
      template: d.template,
      revision,
      savedAt: at.toISOString(),
      doc,
      ...sizeOfRow(d),
      ...size,
    };
  },
});

// ------------------------------------------------------------------------------------------------ on a customer

/** Where each kind of thing a design can go on opens, under the business's address. */
const ON_PATH = {
  person: 'customers/people',
  company: 'customers/companies',
  lead: 'leads',
  custom_record: 'customers/records',
} as const;

/** The name of what a design is going on, read as the person asking; refused when it isn't theirs to see. */
async function nameOfRecord(
  ctx: CommandContext,
  recordType: keyof typeof ON_PATH,
  recordId: string,
): Promise<string> {
  const ws = ctx.scope.workspaceId!;
  const [r] = await rows<{ name: string }>(
    ctx.tx,
    recordType === 'person'
      ? sql`select coalesce(nullif(btrim(first_name || ' ' || last_name), ''), email::text, phone, 'This customer') as name
            from app.people where id = ${recordId} and workspace_id = ${ws} and archived_at is null`
      : recordType === 'company'
        ? sql`select name from app.companies
              where id = ${recordId} and workspace_id = ${ws} and archived_at is null`
        : recordType === 'lead'
          ? sql`select title as name from app.leads
                where id = ${recordId} and workspace_id = ${ws} and archived_at is null`
          : sql`select name from app.custom_records
                where id = ${recordId} and workspace_id = ${ws} and archived_at is null`,
  );
  if (!r)
    throw HfosError.rule(
      'design_attach_gone',
      404,
      DESIGN_REFUSALS.attachGone(DESIGN_ON_WORDS[recordType]),
    );
  return r.name;
}

export const designAttach = defineAddonCommand(designAddon, {
  name: 'design.design.attach',
  description:
    'Put a design on a customer, a company, a lead or a record as a file: every page as one PDF, or its first page as a PNG. HandsFreeOS draws the file, with that customer’s details in the design’s blanks, and within a minute or so it’s under Files there and on the timeline. The design itself stays as it is, and a later change to it doesn’t change the file.',
  risk: 1,
  input: DesignAttachInput,
  output: DesignAttachOutput,
  permission: 'design.use',
  scope: inWorkspace,
  ai: {
    tool: 'design_put_on_record',
    description:
      'Put a design on a customer (recordType person), a company, a lead or a record (custom_record, a job say) as a file: kind pdf for every page as one PDF, or png for its first page as a picture. A blank in its words, like {{person.first_name}}, is filled with their own details. It shows under Files on their page, and on the timeline, in about a minute. For several at once, use design_put_on_each. Asks the person first.',
    autonomy: 'confirm',
    keywords: ['attach', 'proof', 'put on the customer', 'file', 'pdf'],
    what: (input) =>
      `Put the design on that ${DESIGN_ON_WORDS[str(input, 'recordType') as keyof typeof DESIGN_ON_WORDS] ?? 'record'} as a ${str(input, 'kind') === 'png' ? 'PNG' : 'PDF'}`,
    outcome: (output) => ({
      words: W.attach.asked(str(output, 'fileName'), str(output, 'onName')),
      path: `${ON_PATH[str(output, 'recordType') as keyof typeof ON_PATH] ?? ON_PATH.person}/${str(output, 'recordId')}`,
    }),
  },
  emits: ['design.file.asked'],
  async handler(ctx, input) {
    const d = await loadDesign(ctx, input.designId);
    if (d.template)
      throw HfosError.rule('design_attach_template', 422, DESIGN_REFUSALS.attachTemplate);
    // The file is kept by the worker; whoever asks must be someone who could add a file there themselves.
    if (!scopeCan(ctx.scope, 'records.write'))
      throw HfosError.rule(
        'design_attach_forbidden',
        403,
        DESIGN_REFUSALS.attachNotYours(DESIGN_ON_WORDS[input.recordType]),
      );
    const onName = await nameOfRecord(ctx, input.recordType, input.recordId);
    const fileId = randomUUID();
    const fileName = designFileName(d.name, input.kind);
    await ctx.emit({
      type: 'design.file.asked',
      entityType: 'custom_record',
      entityId: d.id,
      payload: {
        designId: d.id,
        revision: d.revision,
        kind: input.kind,
        recordType: input.recordType,
        recordId: input.recordId,
        fileId,
        fileName,
      },
      after: { name: d.name, on: onName, file: fileName },
    });
    return {
      designId: d.id,
      fileId,
      fileName,
      onName,
      recordType: input.recordType,
      recordId: input.recordId,
    };
  },
});

// ------------------------------------------------------------------------------------------------ one for each

const manyOf = (input: unknown) => {
  const ids = (input as { recordIds?: unknown })?.recordIds;
  return Array.isArray(ids) ? new Set(ids).size : 0;
};
const manyWords = (v: unknown) =>
  DESIGN_ON_MANY_WORDS[str(v, 'recordType') as keyof typeof DESIGN_ON_MANY_WORDS] ??
  DESIGN_ON_MANY_WORDS.person;

export const designAttachMany = defineAddonCommand(designAddon, {
  name: 'design.design.attach_many',
  description:
    'Put a design on each of up to 100 customers, companies, leads or records, as a file of their own: every page as one PDF, or its first page as a PNG. HandsFreeOS draws each one with that customer’s details in the design’s blanks (their name, their address), and within a few minutes each is under Files on their page and on their timeline. All or none: when any of them isn’t there, nothing is made.',
  risk: 1,
  input: DesignAttachManyInput,
  output: DesignAttachManyOutput,
  permission: 'design.use',
  scope: inWorkspace,
  ai: {
    tool: 'design_put_on_each',
    description:
      'Make one design for each of several customers (recordType person), companies, leads or records (custom_record), up to 100 ids of one kind: each gets the design as a file on their own page, kind pdf (every page) or png (the first page). A blank in the design’s words is filled for each one: {{person.first_name}}, {{person.last_name}}, {{person.name}}, {{person.email}}, {{person.phone}}, {{person.address}}, {{person.city}}, {{person.state}}, {{person.zip}}, {{company.name}}, {{lead.title}}, {{record.name}}. Put a blank in a box of words with design_change_design first; {{person.first_name | default:"neighbor"}} says what to write for someone with none. The answer names the blanks the design has: with none, every copy is the same, so say so. It also says who had nothing on file for a blank (missing): that blank is left out of their copy, so tell the person who. They show under Files in a few minutes. Asks the person first.',
    autonomy: 'confirm',
    keywords: [
      'one for each',
      'for every customer',
      'mail merge',
      'personalized',
      'certificates',
      'postcards',
      'each customer',
    ],
    what: (input) =>
      `Put the design on ${manyOf(input)} ${manyWords(input)} as a ${str(input, 'kind') === 'png' ? 'PNG' : 'PDF'}, one each, with their own details filled in`,
    outcome: (output) => ({
      words: W.many.asked(
        Number((output as { count?: number })?.count ?? 0),
        str(output, 'fileName'),
        DESIGN_ON_WORDS[str(output, 'recordType') as keyof typeof DESIGN_ON_WORDS] ?? 'customer',
      ),
      path: designPath(str(output, 'designId')),
    }),
  },
  emits: ['design.file.asked'],
  async handler(ctx, input) {
    const d = await loadDesign(ctx, input.designId);
    if (d.template)
      throw HfosError.rule('design_attach_template', 422, DESIGN_REFUSALS.attachTemplate);
    const many = DESIGN_ON_MANY_WORDS[input.recordType];
    // The files are kept by the worker; whoever asks must be someone who could add a file there themselves.
    if (!scopeCan(ctx.scope, 'records.write'))
      throw HfosError.rule(
        'design_attach_forbidden',
        403,
        DESIGN_REFUSALS.attachManyNotYours(many),
      );
    const ids = [...new Set(input.recordIds)];
    // Read as the person asking: one that's gone, archived or not theirs to see doesn't come back.
    const fills = await readFills(ctx.tx, ctx.scope.workspaceId!, input.recordType, ids);
    if (fills.length < ids.length)
      throw HfosError.rule(
        'design_attach_gone',
        404,
        ids.length === 1
          ? DESIGN_REFUSALS.attachGone(DESIGN_ON_WORDS[input.recordType])
          : DESIGN_REFUSALS.attachManyGone(ids.length - fills.length, ids.length, many),
      );
    const fileName = designFileName(d.name, input.kind);
    const doc = DesignDoc.parse(d.doc);
    const blanks = blanksIn(doc);
    // Who has nothing on file for which blank: said back, so whoever asked knows whose copy is short of something.
    const without = new Map<string, string[]>();
    const files: DesignAttachManyOutput['files'] = [];
    for (const f of fills) {
      if (blanks.length)
        for (const path of filledDoc(doc, f.values).missing)
          without.set(path, [...(without.get(path) ?? []), f.name]);
      const fileId = randomUUID();
      await ctx.emit({
        type: 'design.file.asked',
        entityType: 'custom_record',
        entityId: d.id,
        payload: {
          designId: d.id,
          revision: d.revision,
          kind: input.kind,
          recordType: input.recordType,
          recordId: f.recordId,
          fileId,
          fileName,
        },
        after: { name: d.name, on: f.name, file: fileName },
      });
      files.push({ recordId: f.recordId, fileId, onName: f.name });
    }
    return {
      designId: d.id,
      fileName,
      recordType: input.recordType,
      count: files.length,
      files,
      blanks: blanks.map(blankLabel),
      missing: blanks.flatMap((path) => {
        const who = without.get(path);
        return who ? [{ blank: blankLabel(path), who }] : [];
      }),
    };
  },
});

// ------------------------------------------------------------------------------------------------ kept in Your pictures

export const designKeepPicture = defineAddonCommand(designAddon, {
  name: 'design.design.keep_picture',
  description:
    'Keep one page of a design in Your pictures, as a picture: the page itself, or the page shown on a product (a T-shirt, a mug, a yard sign and more) to show a customer. HandsFreeOS draws it, and within a minute or so it’s in the business’s library, to use in a campaign email, a form or a booking page. For people who may add to Your pictures.',
  risk: 1,
  input: DesignKeepPictureInput,
  output: DesignKeepPictureOutput,
  permission: 'design.use',
  scope: inWorkspace,
  ai: {
    tool: 'design_keep_as_picture',
    description:
      'Keep one page of a design in Your pictures as a picture (page counts from 1; the first when left out). HandsFreeOS draws it, and it’s in Your pictures in about a minute: read_picture_list shows it once it’s ready, and then it can go in a campaign email, a form or a booking page. With onProduct it’s the page shown on a product instead, to show a customer what it could look like before anything is printed: a T-shirt, a mug, a yard sign, a truck door, a tote bag, a framed poster or business cards, in productColor, with the design as big as designSize says. A product is a drawing, never a photo of a real one, so say it shows roughly how it would look. The Assistant can’t see the picture. For people who may add to Your pictures. Changing the design later doesn’t change the picture. Asks the person first.',
    autonomy: 'confirm',
    keywords: [
      'save to your pictures',
      'keep as a picture',
      'picture of the design',
      'use it in',
      'mockup',
      'on a shirt',
      'on a mug',
      'on a yard sign',
      'on a truck',
      'on a product',
      'what it would look like',
    ],
    what: 'Keep the design in Your pictures as a picture',
    outcome: (output) => ({
      words: W.download.keepAsked(str(output, 'pictureName')),
      path: 'settings/workspace',
    }),
  },
  emits: ['design.picture.asked'],
  async handler(ctx, input) {
    const d = await loadDesign(ctx, input.designId);
    // The picture is kept by the worker; whoever asks must be someone who could add one themselves.
    if (!canAddPictures(ctx.scope))
      throw HfosError.rule('design_keep_forbidden', 403, W.download.keepNotYours);
    const pages = DesignDoc.parse(d.doc).pages.length;
    if (input.page > pages)
      throw HfosError.rule(
        'design_page_gone',
        422,
        DESIGN_REFUSALS.keepPageGone(input.page, pages),
      );
    // On a product: which one, in a color read the way a step's is, and how big the design is on it.
    let mockup: Required<MockupAsk> | null = null;
    if (input.onProduct) {
      let color: string | undefined;
      const said = input.productColor?.toLowerCase();
      if (said) {
        const hex =
          said === 'brand'
            ? brandColorOf(brandKitOf(await loadKit(ctx)))
            : said === 'white'
              ? '#ffffff'
              : said === 'black'
                ? '#000000'
                : designColorOf(said);
        if (!hex)
          throw HfosError.rule(
            'design_mockup_color',
            422,
            DESIGN_REFUSALS.mockupNotAColor(input.productColor!),
          );
        color = hex;
      }
      mockup = tidyMockup({ product: input.onProduct, color, size: input.designSize });
    } else if (input.productColor || input.designSize !== undefined)
      throw HfosError.rule(
        'design_mockup_no_product',
        422,
        DESIGN_REFUSALS.mockupNoProduct(MOCKUP_KEYS),
      );
    const pictureName = designPictureName(
      mockup ? mockupName(d.name, mockup.product) : d.name,
      input.page,
    );
    if ((await picturesKept(ctx)) >= PICTURE_LIBRARY_MAX)
      throw pictureLibraryFull(pictureName, 'keep');
    const pictureId = randomUUID();
    await ctx.emit({
      type: 'design.picture.asked',
      entityType: 'custom_record',
      entityId: d.id,
      payload: {
        designId: d.id,
        revision: d.revision,
        page: input.page,
        pictureId,
        pictureName,
        by: userIdOf(ctx.actor),
        ...(mockup ? { mockup } : {}),
      },
      after: { name: d.name, picture: pictureName },
    });
    return {
      designId: d.id,
      pictureId,
      pictureName,
      page: input.page,
      ...(mockup ? { onProduct: mockupOf(mockup.product)!.name } : {}),
    };
  },
});

// ------------------------------------------------------------------------------------------------ removing one

export const designRemove = defineAddonCommand(designAddon, {
  name: 'design.design.remove',
  description:
    'Remove a design or a template from Design Studio. Its record is archived, as an add-on’s records are never deleted: an owner or admin can restore it from Search everything, under Archived. Owners and admins.',
  risk: 2,
  input: DesignRef,
  output: DesignMadeOutput,
  permission: 'design.use',
  scope: inWorkspace,
  ai: {
    tool: 'design_remove_design',
    description:
      'Remove a design or a template from Design Studio (owners and admins). It’s archived, not deleted: it can be restored from Search everything, under Archived. Asks the person first.',
    autonomy: 'confirm',
    what: 'Remove it from Design Studio',
    outcome: (output) => ({
      words: W.remove.done(str(output, 'name')),
      path: (output as { template?: boolean }).template ? PATHS.templates : PATHS.designs,
    }),
  },
  // Its record's archiving is core's command, with that command's own event.
  emits: [],
  async handler(ctx, input) {
    requireHuman(ctx);
    // Archiving a record is records.archive's, and the database holds that too.
    if (!scopeCan(ctx.scope, 'records.archive'))
      throw HfosError.rule('design_remove_forbidden', 403, DESIGN_REFUSALS.removeNotYours);
    const d = await loadDesign(ctx, input.designId, { lock: true });
    await executeCommandWithin(ctx, customRecordArchive, {
      workspaceId: ctx.scope.workspaceId!,
      customRecordId: d.id,
    });
    return { designId: d.id, name: d.name, template: d.template };
  },
});

// ------------------------------------------------------------------------------------------------ ready-made templates

export const starterUse = defineAddonCommand(designAddon, {
  name: 'design.starter.use',
  description:
    'Start a new design from a ready-made template: it arrives in the business’s logo, color and font, with its phone number, website and address, and words for its line of work, ready to change. Named after the template unless a name is given.',
  risk: 1,
  input: StarterUseInput,
  output: TemplateUsedOutput,
  permission: 'design.use',
  scope: inWorkspace,
  ai: {
    tool: 'design_use_ready_made',
    description:
      'Start a design from one of Design Studio’s ready-made templates (starterKey from design_list_ready_made), with a name of its own if given (“Spring special flyer”). It arrives in the business’s logo, color and font, with its own details on it, and the person changes the words in the editor at the link in the answer. Asked while a design is open in the editor (On screen now shows a design id), the template goes on that design, laid out again for its size, and what was on it is kept in Earlier versions; set newDesign true only when they ask for a new or separate design. Asks the person first.',
    autonomy: 'confirm',
    keywords: [
      'template',
      'ready-made',
      'flyer',
      'newsletter',
      'social post',
      'business card',
      'postcard',
      'yard sign',
    ],
    fromScreen: { id: 'design', input: 'designId', unless: 'newDesign' },
    what: (input) => {
      const from = starterOf(str(input, 'starterKey'))?.name;
      if (onOpenAsked(input)) return W.templates.whatStarterOn(from ?? null);
      const name = str(input, 'name');
      const of = from ? `the ${from} template` : 'a ready-made template';
      return name ? `Start “${name}” from ${of}` : `Start a design from ${of}`;
    },
    card: (rehearsed) => onOpenCard(rehearsed),
    outcome: (output) => ({
      words: (output as { onOpen?: boolean }).onOpen
        ? W.make.doneOn(str(output, 'name'), (output as { replaced?: boolean }).replaced === true)
        : W.templates.used(str(output, 'name')),
      path: designPath(str(output, 'designId')),
    }),
  },
  emits: ['design.starter.used', 'design.design.changed'],
  async handler(ctx, input) {
    const def = starterOf(input.starterKey);
    if (!def) throw HfosError.rule('design_starter_gone', 404, DESIGN_REFUSALS.starterGone);
    const size = starterSize(def);
    const doc = starterDoc(def, fillOf(await loadKit(ctx)));
    checkDoc(ctx, doc);
    if (onOpenAsked(input)) {
      const open = await loadDesign(ctx, input.designId!, { lock: true });
      return templateOnOpen(
        ctx,
        open,
        { doc, size: { sizeKey: size.key, unit: size.unit, width: size.width, height: size.height }, name: def.name },
        { starterKey: def.key },
      );
    }
    const name = input.name ?? def.name;
    const designId = await newRecord(ctx, name);
    const me = userIdOf(ctx.actor);
    await ctx.tx.insert(designs).values({
      recordId: designId,
      workspaceId: ctx.scope.workspaceId!,
      sizeKey: size.key,
      unit: size.unit,
      width: size.width,
      height: size.height,
      doc,
      createdBy: me,
      editedBy: me,
    });
    await ctx.emit({
      type: 'design.starter.used',
      entityType: 'custom_record',
      entityId: designId,
      payload: { designId, starterKey: def.key, sizeKey: size.key },
      after: { name, template: def.name },
    });
    return {
      designId,
      name,
      template: false,
      size: sizeWords({ sizeKey: size.key, unit: size.unit, width: size.width, height: size.height }),
      onOpen: false,
      replaced: false,
    };
  },
});

// ------------------------------------------------------------------------------------------------ a 5-star review

export const reviewMake = defineAddonCommand(designAddon, {
  name: 'design.review.make',
  description:
    'Worker: a customer’s new 5-star review drawn on the Customer review template, in the business’s logo, color and font, a page for each size asked for (the sizes another add-on’s posts take). It’s an ordinary design in Designs, and each page is then drawn and kept in Your pictures.',
  risk: 0,
  input: ReviewMakeInput,
  output: ReviewMakeOutput,
  permission: 'design.use',
  actors: ['system'],
  scope: inWorkspace,
  emits: ['design.review.made'],
  async handler(ctx, input) {
    const ws = ctx.scope.workspaceId!;
    const [r] = await rows<{
      provider: string;
      rating: number | null;
      body: string | null;
      author_name: string | null;
      shared: boolean;
      hidden: boolean;
    }>(
      ctx.tx,
      sql`select provider::text as provider, rating, body, author_name, shared, hidden_at is not null as hidden
          from app.reviews where id = ${input.reviewId}::uuid and workspace_id = ${ws}`,
    );
    if (!r) throw HfosError.notFound(DESIGN_REFUSALS.reviewGone);
    if (!reviewDrawable(r)) throw HfosError.rule('design_review_unfit', 409, DESIGN_REFUSALS.reviewUnfit);
    const doc = reviewDesignDoc(
      fillOf(await loadKit(ctx)),
      { body: r.body, authorName: r.author_name, provider: r.provider },
      input.sizes,
    );
    if (!doc) throw HfosError.rule('design_starter_gone', 404, DESIGN_REFUSALS.starterGone);
    checkDoc(ctx, doc);
    const name = reviewDesignName(r.author_name);
    const pictures = doc.pages.map((p, n) => ({
      page: n + 1,
      pictureId: randomUUID(),
      name: `${name}, ${p.size!.width} × ${p.size!.height}`,
    }));
    if ((await picturesKept(ctx)) + pictures.length > PICTURE_LIBRARY_MAX)
      throw pictureLibraryFull(pictures[0]!.name, 'keep');
    const size = reviewDesignSize(input.sizes[0]!);
    const designId = await newRecord(ctx, name);
    await ctx.tx.insert(designs).values({
      recordId: designId,
      workspaceId: ws,
      sizeKey: size.sizeKey,
      unit: size.unit,
      width: size.width,
      height: size.height,
      doc,
      createdBy: null,
      editedBy: null,
    });
    // The worker draws each page and keeps it in Your pictures, then hands them on (apps/worker/src/addons/design).
    await ctx.emit({
      type: 'design.review.made',
      entityType: 'custom_record',
      entityId: designId,
      payload: { designId, reviewId: input.reviewId, pictures },
      after: { name, template: REVIEW_STARTER },
    });
    return { designId, name, pictures };
  },
});

// ------------------------------------------------------------------------------------------------ made and changed in words

/**
 * The business's own pictures among those named, by id: only the ones in Your pictures now, and ready. Read as
 * whoever asks, so a picture of another business is never found.
 */
async function picturesById(
  ctx: CommandContext,
  ids: readonly string[],
): Promise<Map<string, DesignPicture>> {
  const out = new Map<string, DesignPicture>();
  if (!ids.length) return out;
  const found = await rows<{ id: string; path: string; width: number; height: number }>(
    ctx.tx,
    sql`select p.id, p.path, p.width, p.height from app.design_pictures p
        where p.workspace_id = ${ctx.scope.workspaceId!} and p.id = any(${uuidArray(ids)})
          and p.status = 'ready' and p.removed_at is null
          and p.path is not null and p.width is not null and p.height is not null`,
  );
  for (const p of found)
    out.set(p.id, { from: 'pictures', path: p.path, width: p.width, height: p.height });
  return out;
}

const lookSaid = (v: unknown): DesignLook | null =>
  (DESIGN_LOOKS as readonly string[]).includes(String(v)) ? (v as DesignLook) : null;

export const designMake = defineAddonCommand(designAddon, {
  name: 'design.design.make',
  description:
    'Make a design from words: say what each page says (a headline, and a small heading, a line under it, points, an offer and what to do next as wanted), and it’s laid out in the business’s logo, color and font, in a ready size or a size of your own, in one of three looks. Every part can then be changed in the editor.',
  risk: 1,
  input: DesignMakeInput,
  output: DesignMakeOutput,
  permission: 'design.use',
  // The add-on’s AI makes designs too, as the system: new ones only (the add-on teamwork plan, round 6).
  actors: ['human', 'system'],
  scope: inWorkspace,
  ai: {
    tool: 'design_make_design',
    description:
      'Make a flyer, post, story, newsletter, business card, postcard, poster or sign from what it should say, laid out in the business’s logo, color and font. For a new design give a size (sizeKey: post, square, story, wide, email, flyer, newsletter, card, postcard, poster or sign; or unit, width and height), and for each page a short headline, with a kicker (a few words above it), a sub (a sentence under it), up to six points, an offer and an action as they fit. Write the words yourself from what the person asked for and what you know of the business; keep them short, and don’t invent prices, dates or claims they didn’t give. More pages make a carousel or a two-sided card. look is band, clean or bold. Asked while a design is open in the editor (On screen now shows a design id), it’s made on that design, in its own size and with its own name (a size given is left aside), and what was on it is kept in Earlier versions; that’s what they want when they ask for a design there. Set newDesign true only when they ask for a new or separate design, or for another size than the open one’s, and give the size. It’s kept in Design Studio, under Designs: call it a design there, not a post on a calendar. The answer has a link to open it and says when the words came out small or something was left off. To change it afterwards, use design_change_design. Asks the person first.',
    autonomy: 'confirm',
    keywords: [
      'flyer',
      'post',
      'carousel',
      'story',
      'newsletter',
      'business card',
      'postcard',
      'poster',
      'yard sign',
      'graphic',
      'make a design',
      'design me',
    ],
    // Asked beside the open editor, it's made on the design that's open, unless they asked for a new one.
    fromScreen: { id: 'design', input: 'designId', unless: 'newDesign' },
    what: (input) => {
      if (onOpenAsked(input)) return W.make.whatOn;
      const name = str(input, 'name');
      return name ? `Make a design called “${name}”` : 'Make a design';
    },
    card: (rehearsed, input) => {
      const i = input as {
        pages?: { headline?: string; pictureId?: string }[];
        logo?: boolean;
        details?: boolean;
      };
      const o = rehearsed as {
        small?: boolean;
        leftOut?: boolean;
        look?: string;
        onOpen?: boolean;
        replaced?: boolean;
      };
      const pages = i.pages ?? [];
      const look = lookSaid(o.look);
      const pictures = pages.filter((p) => p.pictureId).length;
      const withIt = [
        ...(i.logo === false ? [] : [W.make.withLogo]),
        ...(i.details === false ? [] : [W.make.withDetails]),
        ...(pictures ? [W.make.withPicture(pictures)] : []),
      ];
      // Up to nine lines: where it's kept, the size, the look, what comes with it, then what the first pages say.
      const shown = pages.slice(0, pages.length > 5 ? 4 : 5);
      const name = str(rehearsed, 'name');
      // What's on the design now going is said first, above a page too small to hold it all.
      const warning = o.replaced
        ? W.make.replaces
        : o.leftOut
          ? W.make.leftOut
          : o.small
            ? W.make.small
            : null;
      return {
        title: o.onOpen ? W.make.cardTitleOn(name) : W.make.cardTitle(name),
        lines: [
          {
            label: W.make.where,
            value: o.onOpen ? W.make.whereOn(name) : W.make.whereValue,
          },
          { label: W.make.size, value: str(rehearsed, 'size') },
          ...(look ? [{ label: W.make.look, value: W.make.looks[look] }] : []),
          ...(withIt.length ? [{ label: W.make.with, value: withIt.join(', ') }] : []),
          ...shown.map((p, n) => ({
            label: W.make.says(n + 1, pages.length),
            value: String(p.headline ?? ''),
          })),
          ...(pages.length > shown.length
            ? [{ label: '', value: W.make.more(pages.length - shown.length) }]
            : []),
        ],
        ...(warning ? { warning } : {}),
      };
    },
    outcome: (output) => {
      const pages = Number((output as { pages?: number }).pages ?? 1);
      return {
        words: (output as { onOpen?: boolean }).onOpen
          ? W.make.doneOn(str(output, 'name'), (output as { replaced?: boolean }).replaced === true)
          : W.make.done(str(output, 'name'), pages),
        path: designPath(str(output, 'designId')),
      };
    },
    answer: (output) => {
      const o = output as { small?: boolean; leftOut?: boolean };
      return {
        ...(output as Record<string, unknown>),
        link: designPath(str(output, 'designId')),
        ...(o.leftOut ? { note: W.make.leftOut } : o.small ? { note: W.make.small } : {}),
      };
    },
  },
  emits: ['design.design.made', 'design.design.changed'],
  async handler(ctx, input) {
    // An add-on's AI makes a new design: one someone made is theirs to change.
    if (ctx.actor.type !== 'human' && onOpenAsked(input))
      throw HfosError.rule('design_ai_new_only', 409, DESIGN_REFUSALS.aiNewOnly);
    // The design open in the editor keeps its own size; a new one takes the size asked for.
    const open = onOpenAsked(input)
      ? await loadDesign(ctx, input.designId!, { lock: true })
      : null;
    const size = open ? sizeOfRow(open) : sizeOf(input);
    const kit = await loadKit(ctx);
    const have = await picturesById(
      ctx,
      input.pages.flatMap((p) => (p.pictureId ? [p.pictureId] : [])),
    );
    const pages = input.pages.map(({ pictureId, ...says }, i) => {
      if (!pictureId) return says;
      const picture = have.get(pictureId);
      if (!picture)
        throw HfosError.rule(
          'design_picture_gone',
          404,
          DESIGN_REFUSALS.makePictureGone(i + 1, input.pages.length),
        );
      return { ...says, picture };
    });
    const look = input.look ?? lookFor(size.unit);
    const made = compose(pageSizeOf(size), fillOf(kit), {
      look,
      pages,
      logo: input.logo,
      details: input.details,
      paper: size.unit === 'in',
    });
    checkDoc(ctx, made.doc);
    if (open) return madeOnOpen(ctx, open, made, look);
    const name = input.name ?? W.make.untitled(input.pages[0]!.headline);
    const designId = await newRecord(ctx, name);
    const me = userIdOf(ctx.actor);
    await ctx.tx.insert(designs).values({
      recordId: designId,
      workspaceId: ctx.scope.workspaceId!,
      sizeKey: size.sizeKey,
      unit: size.unit,
      width: size.width,
      height: size.height,
      doc: made.doc,
      createdBy: me,
      editedBy: me,
    });
    await ctx.emit({
      type: 'design.design.made',
      entityType: 'custom_record',
      entityId: designId,
      payload: {
        designId,
        sizeKey: size.sizeKey,
        unit: size.unit,
        look,
        pages: made.doc.pages.length,
      },
      after: { name, size: sizeWords(size) },
    });
    return {
      designId,
      name,
      template: false,
      revision: 1,
      pages: made.doc.pages.length,
      size: sizeWords(size),
      look,
      small: made.small,
      leftOut: made.leftOut,
      onOpen: false,
      replaced: false,
    };
  },
});

/**
 * A drawing put on the design open in the editor, in place of a new design: one made from words, or a template laid
 * out again for its size. The design keeps its own name and size. What was on it is kept in Earlier versions first, as
 * a change from outside the editor always is, and the editor shows the new drawing as soon as it's done.
 */
async function drawnOnOpen(
  ctx: CommandContext,
  d: Design,
  doc: DesignDoc,
  change: { readonly said: string; readonly payload: Record<string, unknown> },
): Promise<{ revision: number; replaced: boolean }> {
  const replaced = d.doc.pages?.some((p) => p.layers.length > 0) ?? false;
  await keepVersion(ctx, d, 'sitting');
  const revision = d.revision + 1;
  await ctx.tx
    .update(designs)
    .set({
      doc,
      revision,
      editedBy: userIdOf(ctx.actor),
      changedAt: changeMoment(ctx.meta),
      preview: null,
      previewRevision: null,
    })
    .where(eq(designs.recordId, d.id));
  await ctx.emit({
    type: 'design.design.changed',
    entityType: 'custom_record',
    entityId: d.id,
    payload: { designId: d.id, revision, template: d.template, ...change.payload },
    after: { changes: [change.said] },
  });
  return { revision, replaced };
}

/** A design made from words on the design open in the editor (`drawnOnOpen`), in its own size and with its own name. */
async function madeOnOpen(
  ctx: CommandContext,
  d: Design,
  made: ReturnType<typeof compose>,
  look: DesignLook,
): Promise<DesignMakeOutput> {
  const pages = made.doc.pages.length;
  const { revision, replaced } = await drawnOnOpen(ctx, d, made.doc, {
    said: W.make.madeOn(pages),
    payload: { made: true, pages },
  });
  return {
    designId: d.id,
    name: d.name,
    template: d.template,
    revision,
    pages,
    size: sizeWords(sizeOfRow(d)),
    look,
    small: made.small,
    leftOut: made.leftOut,
    onOpen: true,
    replaced,
  };
}

/**
 * A template's drawing put on the design open in the editor (`drawnOnOpen`): laid out again for that design's size,
 * every page, the way Change size does it, so it keeps the size the person was working in.
 */
async function templateOnOpen(
  ctx: CommandContext,
  d: Design,
  from: { readonly doc: DesignDoc; readonly size: DesignSizeKept; readonly name: string },
  payload: Record<string, unknown>,
): Promise<TemplateUsedOutput> {
  const size = sizeOfRow(d);
  const read = DesignDoc.safeParse(withPagesSized(from.doc, from.size, size));
  if (!read.success)
    throw HfosError.rule('design_change_wont_keep', 422, DESIGN_REFUSALS.changeWontKeep);
  checkDoc(ctx, read.data);
  const { replaced } = await drawnOnOpen(ctx, d, read.data, {
    said: W.templates.putOn(from.name),
    payload,
  });
  return {
    designId: d.id,
    name: d.name,
    template: d.template,
    size: sizeWords(size),
    onOpen: true,
    replaced,
  };
}

export const designChange = defineAddonCommand(designAddon, {
  name: 'design.design.change',
  description:
    'Change a design’s drawing a step at a time, in place of dragging things about its page: add words, a shape, a picture or the logo; change, copy or remove a thing; add, copy, recolor, move or remove a page. Every step is done, or none is. What the design was is kept as an earlier version first.',
  risk: 1,
  input: DesignChangeInput,
  output: DesignChangeOutput,
  permission: 'design.use',
  scope: inWorkspace,
  ai: {
    tool: 'design_change_design',
    description:
      'Change what’s on a design, in steps done in order (all or none). Read it first with design_get_design: it lists each page’s things with their ids, places and sizes, in the page’s own units from its top left corner. Steps: add_words (text, and style heading, subheading or body), add_shape (shape rect, rounded, ellipse or line, or a drawn one: triangle, right-triangle, diamond, pentagon, hexagon, octagon, star, burst, arrow, double-arrow, chevron, heart, speech-bubble, plus, parallelogram or trapezoid), add_picture (pictureId from read_picture_list), add_logo, change, copy or remove a thing by its thingId, and add_page, copy_page, change_page (background), move_page (to earlier or later), remove_page. Any step about a thing may also set its text, font, size, bold, italic, underline, align, color, fill, outline, radius, x, y, width, height, rotation (degrees clockwise, turned about its middle), opacity, locked, lockX, lockY and lockTurn (held so a person can’t drag it left or right, up or down, or turn it in the editor), lockRatio (a shape keeps its width and height in step), order (front, forward, back, toBack) and lineUp (left, center, right, top, middle, bottom). A design also plays, in the editor and as a video: a thing’s comeIn, whileShown and goOut say how it moves (with startAt and pace), and change_page takes seconds (how long the page shows), turn (how it gives way to the next page) and comeIn (everything on the page, one after another). Colors are "brand", "white", "black" or hex. To rewrite words, use change with text. A thing’s text may hold a blank for a customer’s own details, typed like {{person.first_name}} or {{person.first_name | default:"neighbor"}} (also person.last_name, person.name, person.email, person.phone, person.address, person.city, person.state, person.zip, company.name, lead.title, record.name): it shows as typed until the design is put on a customer (design_put_on_record) or on each of many (design_put_on_each). What the design was is kept in Earlier versions. Asks the person first.',
    autonomy: 'confirm',
    keywords: [
      'change the design',
      'edit the flyer',
      'change the words',
      'add a page',
      'move the logo',
      'make it bigger',
      'change the color',
      'headline',
    ],
    what: (input) => {
      const n = ((input as { steps?: unknown[] }).steps ?? []).length;
      return n > 1 ? `Change the design: ${n} things` : 'Change the design';
    },
    card: (rehearsed) => {
      const said = ((rehearsed as { said?: string[] }).said ?? []).map(String);
      // Up to nine lines: every step when they fit, else the first eight and how many more.
      const shown = said.length > 9 ? said.slice(0, 8) : said;
      return {
        title: W.change.cardTitle(str(rehearsed, 'name')),
        lines: [
          ...shown.map((value, n) => ({ label: W.change.step(n + 1), value })),
          ...(said.length > shown.length
            ? [{ label: '', value: W.change.more(said.length - shown.length) }]
            : []),
        ],
      };
    },
    outcome: (output) => ({
      words: W.change.done(
        str(output, 'name'),
        ((output as { said?: unknown[] }).said ?? []).length,
      ),
      path: designPath(str(output, 'designId')),
    }),
    answer: (output) => ({
      ...(output as Record<string, unknown>),
      link: designPath(str(output, 'designId')),
    }),
  },
  emits: ['design.design.changed', 'design.photo.used'],
  async handler(ctx, input) {
    const d = await loadDesign(ctx, input.designId, { lock: true });
    const kit = brandKitOf(await loadKit(ctx));
    const pictures = await picturesById(ctx, pictureIdsIn(input.steps));
    // A free video or song a step brings in is one the worker kept on a design: looked up, never taken on trust.
    const files = await designFilesThere(ctx, fileIdsIn(input.steps));
    let done;
    try {
      done = applySteps(d.doc, { page: pageSizeOf(d), kit, pictures, files }, input.steps);
    } catch (e) {
      if (e instanceof StepRefused) throw HfosError.rule('design_step_refused', 422, e.message);
      throw e;
    }
    // Steps place things by number, so what they leave is checked as a save's drawing is.
    const read = DesignDoc.safeParse(done.doc);
    if (!read.success)
      throw HfosError.rule('design_change_wont_keep', 422, DESIGN_REFUSALS.changeWontKeep);
    checkDoc(ctx, read.data);
    // What it was is always kept first: the editor's Undo doesn't reach a change made from outside it.
    await keepVersion(ctx, d, 'sitting');
    // Moving or removing pages can leave a page of another size first: the design's size follows it.
    const kept = await sizedToKeep(ctx, d, read.data);
    const revision = d.revision + 1;
    const at = changeMoment(ctx.meta);
    await ctx.tx
      .update(designs)
      .set({
        doc: kept.doc,
        ...kept.size,
        revision,
        editedBy: userIdOf(ctx.actor),
        changedAt: at,
        preview: null,
        previewRevision: null,
      })
      .where(eq(designs.recordId, d.id));
    await ctx.emit({
      type: 'design.design.changed',
      entityType: 'custom_record',
      entityId: d.id,
      payload: { designId: d.id, revision, steps: input.steps.length, template: d.template },
      after: { changes: done.said.slice(0, 12) },
    });
    await tellPhotosUsed(ctx, d.id, d.doc, read.data);
    return {
      designId: d.id,
      name: d.name,
      template: d.template,
      revision,
      savedAt: at.toISOString(),
      pages: read.data.pages.length,
      said: done.said,
      added: done.added,
    };
  },
});

// ------------------------------------------------------------------------------------------------ following the brand kit

export const brandFollow = defineAddonCommand(designAddon, {
  name: 'design.brand.follow',
  description:
    'Design Studio’s own catch-up, after the brand kit changes and whenever the add-on turns back on: every design and template with something that follows the kit’s logo, color or font is brought up to the kit. Its small picture is drawn again the next time it’s on screen. Its revision and who changed it last stay as they were.',
  risk: 0,
  input: DesignInWorkspace,
  output: BrandFollowOutput,
  permission: null,
  scope: inWorkspace,
  emits: [],
  actors: ['system'],
  async handler(ctx) {
    const kit = brandKitOf(await loadKit(ctx));
    // Only a drawing with a mark on it can follow anything: every mark's key ends in "From".
    const list = await rows<{
      id: string;
      doc: unknown;
      unit: DesignUnit;
      width: number;
      height: number;
    }>(
      ctx.tx,
      sql`select d.record_id as id, d.doc, d.unit, d.width::float8 as width, d.height::float8 as height
          from addon_design.designs d
          where d.workspace_id = ${ctx.scope.workspaceId!} and d.doc::text like '%From"%'
          order by d.record_id
          for update of d`,
    );
    let changed = 0;
    for (const d of list) {
      const read = DesignDoc.safeParse(d.doc);
      if (!read.success) continue;
      const doc = withBrand(read.data, kit, pageSizeOf(d));
      if (doc === read.data) continue;
      await ctx.tx
        .update(designs)
        .set({ doc, preview: null, previewRevision: null })
        .where(eq(designs.recordId, d.id));
      changed += 1;
    }
    return { changed };
  },
});

export const designCommands = [
  designCreate,
  designRename,
  designSave,
  designKeepPreview,
  designDuplicate,
  designResize,
  templateSave,
  templateUse,
  starterUse,
  reviewMake,
  designMake,
  designChange,
  versionRestore,
  designAttach,
  designAttachMany,
  designKeepPicture,
  brandFollow,
  designRemove,
];
