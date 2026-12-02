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
import { HfosError } from '../../../errors';
import { requireHuman, userIdOf } from '../../../kernel/actor';
import { executeCommandWithin, scopeCan } from '../../../kernel/execute';
import { changeMoment } from '../../../kernel/moment';
import type { CommandContext } from '../../../kernel/types';
import { defineAddonCommand } from '../../server';
import { withBrand } from '../brand';
import { blankDoc, DESIGN_LIMITS, DesignDoc, type DesignVersionWhy } from '../doc';
import { designAddon } from '../manifest';
import {
  BrandFollowOutput,
  DesignAttachInput,
  DesignAttachOutput,
  DesignCreateInput,
  DesignInWorkspace,
  DesignKeepPreviewInput,
  DesignKeepPreviewOutput,
  DesignMadeOutput,
  DesignRef,
  DesignRenameInput,
  DesignSaveInput,
  DesignSaveOutput,
  DesignVersionRef,
  DesignVersionRestoreOutput,
  StarterUseInput,
  TemplateUseInput,
} from '../schemas';
import {
  designSizeOf,
  ownSizeProblem,
  pageSizeOf,
  sizeWords,
  tidyMeasure,
  type DesignMeasure,
  type DesignUnit,
} from '../sizes';
import { starterDoc, starterOf, starterSize } from '../starters';
import { designs } from '../tables';
import {
  agoWords,
  DESIGN_ON_WORDS,
  DESIGN_REFUSALS,
  DESIGN_WORDS as W,
  designFileName,
} from '../words';
import {
  brandKitOf,
  checkDoc,
  designPath,
  fillOf,
  inWorkspace,
  kindId,
  loadDesign,
  loadKit,
  type Design,
} from './common';

const PATHS = { designs: 'a/design', templates: 'a/design/templates' } as const;
const str = (v: unknown, key: string) => String((v as Record<string, unknown>)?.[key] ?? '');

type Size = DesignMeasure & { readonly sizeKey: string | null };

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
      'Start a blank design in Design Studio: a ready size by sizeKey (post, square, story, wide, email for an email header, flyer, newsletter, card, postcard, poster, sign), or a size of your own (unit in or px, with width and height). The person then adds its words, pictures and shapes in the editor, at the link in the answer. Asks the person first.',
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

export const designSave = defineAddonCommand(designAddon, {
  name: 'design.design.save',
  description:
    'Save a design’s drawing from the editor: its page, and the words, pictures and shapes on it. Carries the revision it was changed from, and is refused when someone saved a newer one since.',
  risk: 1,
  input: DesignSaveInput,
  output: DesignSaveOutput,
  permission: 'design.use',
  scope: inWorkspace,
  emits: ['design.design.saved'],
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
    await ctx.tx
      .update(designs)
      .set({ doc: input.doc, revision, editedBy: me, changedAt: at })
      .where(eq(designs.recordId, d.id));
    if (!sameSitting || d.revision === 1)
      await ctx.emit({
        type: 'design.design.saved',
        entityType: 'custom_record',
        entityId: d.id,
        payload: { designId: d.id, revision, template: d.template },
      });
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
  output: DesignMadeOutput,
  permission: 'design.use',
  scope: inWorkspace,
  ai: {
    tool: 'design_use_template',
    description:
      'Start a new design from one of the business’s templates (templateId from design_list_designs with show templates), with a name of its own if given (“December newsletter”). The template stays as it is. Asks the person first.',
    autonomy: 'confirm',
    keywords: ['template', 'newsletter', 'start from a template'],
    what: (input) => {
      const name = str(input, 'name');
      return name ? `Start “${name}” from the template` : 'Start a design from the template';
    },
    outcome: (output) => ({
      words: W.templates.used(str(output, 'name')),
      path: designPath(str(output, 'designId')),
    }),
  },
  emits: ['design.template.used'],
  async handler(ctx, input) {
    const t = await loadDesign(ctx, input.templateId);
    if (!t.template) throw HfosError.rule('design_not_template', 409, DESIGN_REFUSALS.notTemplate);
    const name = input.name ?? t.name;
    const designId = await copyOf(ctx, t, { name, template: false });
    await ctx.emit({
      type: 'design.template.used',
      entityType: 'custom_record',
      entityId: designId,
      payload: { designId, templateId: t.id },
      after: { name },
    });
    return { designId, name, template: false };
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
    const doc = withBrand(read.data, brandKitOf(await loadKit(ctx)), pageSizeOf(d));
    checkDoc(ctx, doc);
    const revision = d.revision + 1;
    const at = changeMoment(ctx.meta);
    await ctx.tx
      .update(designs)
      .set({
        doc,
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
    'Put a design on a customer, a company, a lead or a record as a file: every page as one PDF, or its first page as a PNG. HandsFreeOS draws the file, and within a minute or so it’s under Files there and on the timeline. The design itself stays as it is, and a later change to it doesn’t change the file.',
  risk: 1,
  input: DesignAttachInput,
  output: DesignAttachOutput,
  permission: 'design.use',
  scope: inWorkspace,
  ai: {
    tool: 'design_put_on_record',
    description:
      'Put a design on a customer (recordType person), a company, a lead or a record (custom_record, a job say) as a file: kind pdf for every page as one PDF, or png for its first page as a picture. It shows under Files on their page, and on the timeline, in about a minute. Asks the person first.',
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
  output: DesignMadeOutput,
  permission: 'design.use',
  scope: inWorkspace,
  ai: {
    tool: 'design_use_ready_made',
    description:
      'Start a new design from one of Design Studio’s ready-made templates (starterKey from design_list_ready_made), with a name of its own if given (“Spring special flyer”). It arrives in the business’s logo, color and font, with its own details on it, and the person changes the words in the editor at the link in the answer. Asks the person first.',
    autonomy: 'confirm',
    keywords: ['template', 'ready-made', 'flyer', 'newsletter', 'social post', 'business card', 'postcard', 'yard sign'],
    what: (input) => {
      const name = str(input, 'name');
      const from = starterOf(str(input, 'starterKey'))?.name;
      const of = from ? `the ${from} template` : 'a ready-made template';
      return name ? `Start “${name}” from ${of}` : `Start a design from ${of}`;
    },
    outcome: (output) => ({
      words: W.templates.used(str(output, 'name')),
      path: designPath(str(output, 'designId')),
    }),
  },
  emits: ['design.starter.used'],
  async handler(ctx, input) {
    const def = starterOf(input.starterKey);
    if (!def) throw HfosError.rule('design_starter_gone', 404, DESIGN_REFUSALS.starterGone);
    const size = starterSize(def);
    const doc = starterDoc(def, fillOf(await loadKit(ctx)));
    checkDoc(ctx, doc);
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
    return { designId, name, template: false };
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
  templateSave,
  templateUse,
  starterUse,
  versionRestore,
  designAttach,
  brandFollow,
  designRemove,
];
