/**
 * What Design Studio's pages read (docs/designstudio.md): the Designs and Templates lists, one design with its
 * drawing, the small pictures of the ones on screen, the business's brand kit and details for the editor, the
 * ready-made templates filled for this business, and a design's earlier versions.
 * Everything is read as the person asking, under row security.
 */
import { rows, sql } from '@hfos/db/client';
import { canAddPictures } from '../../../commands/picture';
import { HfosError } from '../../../errors';
import { scopeCan } from '../../../kernel/execute';
import { defineAddonQuery } from '../../server';
import { followsBrand, withBrand } from '../brand';
import { CLIP_STILL_TYPE, CLIP_TYPES } from '../clips';
import { clipsIn, DesignDoc, picturesIn } from '../doc';
import { designAddon } from '../manifest';
import {
  DesignFillListInput,
  DesignFillListOutput,
  DesignGetOutput,
  DesignInWorkspace,
  DesignKitOutput,
  DesignListInput,
  DesignListOutput,
  DesignPreviewsInput,
  DesignPreviewsOutput,
  DesignRef,
  DesignVersionGetOutput,
  DesignVersionListOutput,
  DesignVersionRef,
  StarterListInput,
  StarterListOutput,
  type DesignVersionRow,
} from '../schemas';
import { DESIGN_SIZES, pageSizeOf, sizeWords } from '../sizes';
import { SOUND_TYPES } from '../sound';
import { starterDoc, startersFor, starterSize } from '../starters';
import { outlineToRead, soundToRead } from '../steps';
import { DESIGN_REFUSALS } from '../words';
import {
  brandKitOf,
  DESIGN_COLUMNS,
  DESIGN_JOINS,
  designPath,
  fillOf,
  inWorkspace,
  loadDesign,
  loadKit,
  rowOut,
  sizeOfRow,
  type Ctx,
  type DesignSqlRow,
} from './common';
import { readFills } from './fill';

/** The ready sizes that go on paper (./sizes.ts, `groupOf`), as the database reads a list. */
const PRINT_KEYS = `{${DESIGN_SIZES.filter((s) => s.group === 'print')
  .map((s) => s.key)
  .join(',')}}`;

export const designList = defineAddonQuery(designAddon, {
  name: 'design.design.list',
  description:
    'The business’s designs, or its own templates, the last changed first: each one’s name, size, and when and by whom it was last changed.',
  input: DesignListInput,
  output: DesignListOutput,
  permission: 'design.use',
  // The add-on’s AI reads it too, as the system (the add-on teamwork plan, round 6).
  actors: ['human', 'system'],
  scope: inWorkspace,
  ai: {
    tool: 'design_list_designs',
    description:
      'List Design Studio’s designs, or the business’s own templates (show: designs or templates; search words in the name; group: post for screens, print for paper). Each with its id, name, size and when it was last changed. A design opens at a/design/<id>.',
    keywords: ['designs', 'flyers', 'newsletters', 'templates', 'graphics'],
  },
  async handler(ctx, input) {
    const ws = ctx.scope.workspaceId!;
    const search = input.search ? `%${input.search.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null;
    const where = sql`d.workspace_id = ${ws} and r.archived_at is null
      and d.template = ${input.show === 'templates'}
      and (${search}::text is null or r.name ilike ${search})
      and (${input.group ?? null}::text is null
        or (case when d.size_key = any(${PRINT_KEYS}::text[]) then 'print'
                 when d.size_key is null and d.unit = 'in' then 'print' else 'post' end) = ${input.group ?? null})`;
    const list = await rows<DesignSqlRow>(
      ctx.tx,
      sql`select ${DESIGN_COLUMNS} from ${DESIGN_JOINS}
          where ${where}
          order by d.changed_at desc, d.record_id
          limit ${input.limit}`,
    );
    const [n] = await rows<{ total: number }>(
      ctx.tx,
      sql`select count(*)::int as total from ${DESIGN_JOINS} where ${where}`,
    );
    return {
      designs: list.map(rowOut),
      total: n?.total ?? list.length,
      canRemove: scopeCan(ctx.scope, 'records.archive'),
    };
  },
});

/**
 * Where a drawing's sound is kept in storage (docs/designstudio.md, "Sound"): a sound file that's ready, on one of
 * this business's designs. A copy of a design plays the sound of the design it was copied from, so the file is looked
 * for on any of them, never on a customer's record. Nothing when the drawing has no sound or its file is gone.
 */
async function soundFileOf(
  ctx: Ctx,
  doc: DesignDoc,
): Promise<{ bucket: string; objectPath: string } | null> {
  const id = doc.sound?.file;
  if (!id) return null;
  const [f] = await rows<{ bucket: string; object_path: string }>(
    ctx.tx,
    sql`select f.bucket, f.object_path
        from app.files f
        join addon_design.designs d on d.record_id = f.record_id and d.workspace_id = f.workspace_id
        where f.id = ${id} and f.workspace_id = ${ctx.scope.workspaceId!}
          and f.record_type = 'custom_record' and f.status = 'ready' and f.deleted_at is null
          and f.mime_type = any(${`{${SOUND_TYPES.join(',')}}`}::text[])`,
  );
  return f ? { bucket: f.bucket, objectPath: f.object_path } : null;
}

/**
 * Where a drawing's video clips and their stills are kept in storage (docs/designstudio.md, "Video clips"): each
 * that's a ready video or JPEG on one of this business's designs. A copy of a design plays the clips of the design
 * it was copied from, so they're looked for on any of them, never on a customer's record. One whose file is gone
 * isn't answered.
 */
export async function clipFilesOf(
  ctx: Ctx,
  doc: DesignDoc,
): Promise<{ fileId: string; bucket: string; objectPath: string }[]> {
  const ids = [
    ...new Set(picturesIn(doc).flatMap((p) => (p.from === 'clip' ? [p.file, p.poster] : []))),
  ];
  if (!ids.length) return [];
  const found = await rows<{ id: string; bucket: string; object_path: string }>(
    ctx.tx,
    sql`select f.id, f.bucket, f.object_path
        from app.files f
        join addon_design.designs d on d.record_id = f.record_id and d.workspace_id = f.workspace_id
        where f.id = any(${`{${ids.join(',')}}`}::uuid[]) and f.workspace_id = ${ctx.scope.workspaceId!}
          and f.record_type = 'custom_record' and f.status = 'ready' and f.deleted_at is null
          and f.mime_type = any(${`{${[...CLIP_TYPES, CLIP_STILL_TYPE].join(',')}}`}::text[])`,
  );
  return found.map((f) => ({ fileId: f.id, bucket: f.bucket, objectPath: f.object_path }));
}

export const designGet = defineAddonQuery(designAddon, {
  name: 'design.design.get',
  description:
    'One design or template whole: its name, size, and its drawing (the page, and the words, pictures and shapes on it).',
  input: DesignRef,
  output: DesignGetOutput,
  permission: 'design.use',
  scope: inWorkspace,
  ai: {
    tool: 'design_get_design',
    description:
      'Read one design or template: its name, size, when it was last changed, the link to open it in the editor, and what’s on each page, back to front: every box of words, picture and shape with its id, its place and its size, in the page’s own units from its top left corner. `page` is the design’s page in those units; a page that is another size says its own size, width and height. A thing that moves when the design plays says its motion, and a page how long it shows (seconds) and how it gives way to the next (turn), when they say. A video clip (`is: video`) says its file’s name (`clip`), how long it is (`clipSeconds`), the part of it that plays (`clipFrom`, and `clipTo` when that’s before its end), `clipAgain` when it starts again, `fileGone` when its file was deleted, and `freeFrom` (the library’s name) when it’s a free video. A design with a sound under it says so (`sound`: its name, how long it is, how it’s played, its beat when one is marked (`bpm` and `firstBeat`), `freeFrom` when it’s a free song, and `fileGone` when its file was deleted, so nothing is heard until a sound is added again). Read it before design_change_design, which names things by these ids.',
    // The model reads what's on each page as a list it can name things from, not the drawing as it's kept.
    answer: (output, input) => {
      const d = output as DesignGetOutput;
      const page = pageSizeOf(d);
      // A clip whose file was deleted says so: its still shows, and nothing plays.
      const kept = new Set(d.clipFiles.map((f) => f.fileId));
      const read = outlineToRead(
        d.doc,
        undefined,
        new Set(clipsIn(d.doc).flatMap((c) => (kept.has(c.file) ? [] : [c.file]))),
      );
      return {
        id: d.id,
        name: d.name,
        template: d.template,
        size: d.size,
        page: { width: page.width, height: page.height },
        pages: d.doc.pages.length,
        updatedAt: d.updatedAt,
        editedBy: d.editedBy,
        things: d.doc.pages.reduce((n, p) => n + p.layers.length, 0),
        on: read.on,
        ...(d.doc.sound ? { sound: soundToRead(d.doc.sound, !d.soundFile) } : {}),
        ...(read.note ? { note: read.note } : {}),
        link: designPath(String((input as { designId?: unknown }).designId ?? d.id)),
      };
    },
  },
  async handler(ctx, input) {
    const d = await loadDesign(ctx, input.designId);
    // What follows the brand kit is answered as the kit is now, even where the catch-up hasn't reached it yet.
    const doc = followsBrand(d.doc)
      ? withBrand(d.doc, brandKitOf(await loadKit(ctx)), pageSizeOf(d))
      : d.doc;
    return {
      ...rowOut(d),
      doc,
      canRemove: scopeCan(ctx.scope, 'records.archive'),
      pageSizes: true as const,
      curvedWords: true as const,
      graphics: true as const,
      frames: true as const,
      charts: true as const,
      tables: true as const,
      motion: true as const,
      sound: true as const,
      soundFile: await soundFileOf(ctx, doc),
      clips: true as const,
      clipFiles: await clipFilesOf(ctx, doc),
      threeD: true as const,
    };
  },
});

export const designPreviews = defineAddonQuery(designAddon, {
  name: 'design.design.previews',
  description:
    'The small pictures of the designs on screen, each with the revision it shows. A design the editor hasn’t drawn yet has none.',
  input: DesignPreviewsInput,
  output: DesignPreviewsOutput,
  permission: 'design.use',
  scope: inWorkspace,
  async handler(ctx, input) {
    const list = await rows<{ id: string; revision: number; picture: string }>(
      ctx.tx,
      sql`select d.record_id as id, d.preview_revision as revision, d.preview as picture
          from addon_design.designs d
          where d.workspace_id = ${ctx.scope.workspaceId!} and d.preview is not null
            and d.preview_revision is not null
            and d.record_id = any(${`{${input.designIds.join(',')}}`}::uuid[])`,
    );
    return {
      previews: list.map((p) => ({ designId: p.id, revision: p.revision, picture: p.picture })),
    };
  },
});

export const designKit = defineAddonQuery(designAddon, {
  name: 'design.kit.get',
  description:
    'What the editor offers from the business’s own settings: its name, phone number, website, address and license number, and its brand kit’s logo, color and font, with the font for headings, the more colors and the more logos where it has them.',
  input: DesignInWorkspace,
  output: DesignKitOutput,
  permission: 'design.use',
  scope: inWorkspace,
  async handler(ctx) {
    const { industry: _industry, ...kit } = await loadKit(ctx);
    return { ...kit, canChangeKit: canAddPictures(ctx.scope) };
  },
});

export const fillList = defineAddonQuery(designAddon, {
  name: 'design.fill.list',
  description:
    'What a design’s blanks are filled with for each of up to 100 customers, companies, leads or records: their name, and each detail they have (first name, address, company and the rest). The editor reads it to draw a copy for each. Only the ones the person may see come back.',
  input: DesignFillListInput,
  output: DesignFillListOutput,
  permission: 'design.use',
  scope: inWorkspace,
  async handler(ctx, input) {
    return {
      fills: await readFills(ctx.tx, ctx.scope.workspaceId!, input.recordType, input.recordIds),
    };
  },
});

export const starterList = defineAddonQuery(designAddon, {
  name: 'design.starter.list',
  description:
    'The ready-made templates, each already in the business’s logo, color, font and details, with words for its line of work: the ones made for that line of work first. Narrowed to one kind when asked.',
  input: StarterListInput,
  output: StarterListOutput,
  permission: 'design.use',
  // The add-on’s AI reads it too, as the system (the add-on teamwork plan, round 6).
  actors: ['human', 'system'],
  scope: inWorkspace,
  ai: {
    tool: 'design_list_ready_made',
    description:
      'List Design Studio’s ready-made templates (flyers, newsletters and email headers, social posts, business cards, postcards, a poster and yard signs), optionally one kind. Each with its key, name, kind and size. They arrive in the business’s own logo, color and font. Start a design from one with design_use_ready_made.',
    keywords: [
      'templates',
      'ready-made',
      'flyer',
      'newsletter',
      'social post',
      'business card',
      'postcard',
      'yard sign',
    ],
    // The model reads what there is to pick from, not forty drawings.
    answer: (output) => ({
      templates: (output as StarterListOutput).starters.map((s) => ({
        starterKey: s.key,
        name: s.name,
        kind: s.kind,
        size: s.size,
        forThisLineOfWork: s.forYou,
      })),
      where: 'a/design/templates',
    }),
  },
  async handler(ctx, input) {
    const kit = await loadKit(ctx);
    const fill = fillOf(kit);
    return {
      starters: startersFor(kit.industry, input.kind).map((def) => {
        const size = starterSize(def);
        const page = pageSizeOf(size);
        return {
          key: def.key,
          name: def.name,
          kind: def.kind,
          sizeKey: def.sizeKey,
          sizeName: size.name,
          size: sizeWords({
            sizeKey: size.key,
            unit: size.unit,
            width: size.width,
            height: size.height,
          }),
          width: page.width,
          height: page.height,
          forYou: def.forYou,
          doc: starterDoc(def, fill),
        };
      }),
    };
  },
});

// ------------------------------------------------------------------------------------------------ earlier versions

type VersionSqlRow = {
  id: string;
  revision: number;
  saved_at: string;
  saved_by: string | null;
  why: DesignVersionRow['why'];
  pages: number;
};

const VERSION_COLUMNS = sql`v.id, v.revision, v.saved_at::text as saved_at, v.why,
  coalesce(nullif(btrim(u.full_name), ''), u.email::text) as saved_by,
  case when jsonb_typeof(v.doc -> 'pages') = 'array' then jsonb_array_length(v.doc -> 'pages') else 1 end as pages`;

const versionOut = (v: VersionSqlRow): DesignVersionRow => ({
  id: v.id,
  revision: v.revision,
  savedAt: new Date(v.saved_at).toISOString(),
  savedBy: v.saved_by,
  why: v.why,
  pages: v.pages,
});

export const versionList = defineAddonQuery(designAddon, {
  name: 'design.version.list',
  description:
    'A design’s earlier versions, the newest first: when each was last changed and by whom. One is kept as a sitting ends, and before an earlier one is brought back.',
  input: DesignRef,
  output: DesignVersionListOutput,
  permission: 'design.use',
  scope: inWorkspace,
  ai: {
    tool: 'design_list_versions',
    description:
      'List a design’s earlier versions, the newest first: each one’s id, when it was last changed and by whom. Bring one back with design_bring_back_version.',
    keywords: ['earlier version', 'history', 'undo', 'go back'],
  },
  async handler(ctx, input) {
    const d = await loadDesign(ctx, input.designId);
    const list = await rows<VersionSqlRow>(
      ctx.tx,
      sql`select ${VERSION_COLUMNS}
          from addon_design.design_versions v left join app.users u on u.id = v.saved_by
          where v.record_id = ${d.id} and v.workspace_id = ${ctx.scope.workspaceId!}
          order by v.saved_at desc, v.revision desc`,
    );
    return { versions: list.map(versionOut) };
  },
});

export const versionGet = defineAddonQuery(designAddon, {
  name: 'design.version.get',
  description:
    'One earlier version of a design with its drawing, as it was kept, for the editor to show before it’s brought back.',
  input: DesignVersionRef,
  output: DesignVersionGetOutput,
  permission: 'design.use',
  scope: inWorkspace,
  async handler(ctx, input) {
    const d = await loadDesign(ctx, input.designId);
    const [v] = await rows<VersionSqlRow & { doc: unknown }>(
      ctx.tx,
      sql`select ${VERSION_COLUMNS}, v.doc
          from addon_design.design_versions v left join app.users u on u.id = v.saved_by
          where v.id = ${input.versionId} and v.record_id = ${d.id}
            and v.workspace_id = ${ctx.scope.workspaceId!}`,
    );
    const read = v ? DesignDoc.safeParse(v.doc) : null;
    if (!v || !read?.success)
      throw HfosError.rule('design_version_gone', 404, DESIGN_REFUSALS.versionGone);
    return {
      ...versionOut(v),
      doc: read.data,
      ...sizeOfRow(d),
      clipFiles: await clipFilesOf(ctx, read.data),
    };
  },
});

export const designQueries = [
  designList,
  designGet,
  designPreviews,
  designKit,
  fillList,
  starterList,
  versionList,
  versionGet,
];
