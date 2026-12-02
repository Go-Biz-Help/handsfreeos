/**
 * Design Studio's shapes (docs/designstudio.md): what its operations take and answer. Browser-safe: the web reads
 * them, and the phone will.
 */
import { z } from 'zod';
import { attachableRecordType } from '../../schemas/crm';
import { DESIGN_FILE_KINDS, DESIGN_LIMITS, DESIGN_VERSION_WHYS, DesignDoc } from './doc';
import { DESIGN_GROUPS, DESIGN_SIZE_KEYS, DESIGN_UNITS } from './sizes';
import { STARTER_KINDS } from './starters/def';

const uuid = z.uuid();

/** How many designs the Designs page asks for at once, and the most one ask answers. */
export const DESIGN_LIST = { page: 48, most: 200 } as const;

const Name = z
  .string()
  .trim()
  .min(1, { error: 'Give the design a name.' })
  .max(DESIGN_LIMITS.name, { error: `Keep the name under ${DESIGN_LIMITS.name} letters.` });

export const DesignInWorkspace = z.object({ workspaceId: uuid });
export const DesignRef = z.object({ workspaceId: uuid, designId: uuid });

/** A design as the Designs page lists one. */
export const DesignRow = z.object({
  id: uuid,
  name: z.string(),
  /** One of the business's own templates, on Templates; else a design, on Designs. */
  template: z.boolean(),
  /** The ready size it was started in; null for a size typed in. */
  sizeKey: z.string().nullable(),
  unit: z.enum(DESIGN_UNITS),
  width: z.number(),
  height: z.number(),
  /** Whether it's going on a screen or on paper. */
  group: z.enum(DESIGN_GROUPS),
  /** "Flyer · 8.5 × 11 in". */
  size: z.string(),
  /** How many pages it has. */
  pages: z.int(),
  revision: z.int(),
  /** The revision its small picture shows; null when it has none yet. */
  previewRevision: z.int().nullable(),
  /** When a person last changed it. */
  updatedAt: z.string(),
  /** Who changed it last, by name; null when they've left the business. */
  editedBy: z.string().nullable(),
});
export type DesignRow = z.infer<typeof DesignRow>;

export const DesignListInput = z.object({
  workspaceId: uuid,
  /** The business's designs, or its own templates. */
  show: z.enum(['designs', 'templates']).default('designs'),
  /** Words in its name. */
  search: z.string().trim().max(100).optional(),
  group: z.enum(DESIGN_GROUPS).optional(),
  limit: z.int().min(1).max(DESIGN_LIST.most).default(DESIGN_LIST.page),
});
export const DesignListOutput = z.object({
  designs: z.array(DesignRow),
  /** How many match in all, shown or not. */
  total: z.int(),
  /** Whether the person asking may remove one (an owner or admin). */
  canRemove: z.boolean(),
});

export const DesignGetOutput = DesignRow.extend({
  doc: DesignDoc,
  canRemove: z.boolean(),
});
export type DesignGetOutput = z.infer<typeof DesignGetOutput>;

export const DesignPreviewsInput = z.object({
  workspaceId: uuid,
  designIds: z.array(uuid).min(1).max(DESIGN_LIST.page),
});
export const DesignPreviewsOutput = z.object({
  previews: z.array(z.object({ designId: uuid, revision: z.int(), picture: z.string() })),
});

/**
 * Starting a design: a ready size by its key, or a size of your own (its unit, width and height). Flat, so the
 * Assistant can fill it in.
 */
export const DesignCreateInput = z.object({
  workspaceId: uuid,
  /** Left out: named after its size ("Flyer"). */
  name: Name.optional(),
  sizeKey: z
    .enum(DESIGN_SIZE_KEYS)
    .optional()
    .describe(
      'A ready size: post (1080 × 1350), square, story, wide, email (an email header, 1200 × 600), flyer (8.5 × 11 in), newsletter (8.5 × 11 in), card (business card), postcard, poster or sign (yard sign).',
    ),
  unit: z
    .enum(DESIGN_UNITS)
    .optional()
    .describe('For a size of your own, with width and height: in (inches) or px (pixels).'),
  width: z.number().positive().optional(),
  height: z.number().positive().optional(),
});
export const DesignMadeOutput = z.object({
  designId: uuid,
  name: z.string(),
  /** Whether what was made is a template, on Templates. */
  template: z.boolean(),
});

export const DesignRenameInput = z.object({ workspaceId: uuid, designId: uuid, name: Name });

/** Starting a design from one of the business's templates. Left out, it's named after the template. */
export const TemplateUseInput = z.object({
  workspaceId: uuid,
  templateId: uuid,
  name: Name.optional(),
});

export const DesignSaveInput = z.object({
  workspaceId: uuid,
  designId: uuid,
  /** The revision this change was made on: refused when someone saved since. */
  revision: z.int().min(1),
  doc: DesignDoc,
});
export const DesignSaveOutput = z.object({
  designId: uuid,
  revision: z.int(),
  savedAt: z.string(),
});

export const DesignKeepPreviewInput = z.object({
  workspaceId: uuid,
  designId: uuid,
  /** The revision the picture shows. */
  revision: z.int().min(1),
  /** A JPEG as a data URL, its longest side 480 pixels. */
  picture: z
    .string()
    .max(DESIGN_LIMITS.previewChars, {
      error: 'The small picture of this design is too big to keep.',
    })
    .regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/, {
      error: 'The small picture of this design isn’t a JPEG.',
    }),
});
export const DesignKeepPreviewOutput = z.object({ kept: z.boolean() });

/** What the editor's Brand kit and Your details offer: the business's own, read once as the editor opens. */
export const DesignKitOutput = z.object({
  business: z.object({
    name: z.string(),
    phone: z.string().nullable(),
    website: z.string().nullable(),
    /** One line: "12 Oak St, Austin, TX 78701". */
    address: z.string().nullable(),
    license: z.string().nullable(),
  }),
  logo: z.object({ path: z.string(), width: z.int(), height: z.int() }).nullable(),
  color: z.string().nullable(),
  font: z.string().nullable(),
  /** Whether the person may upload to Your pictures and change the brand kit. */
  canChangeKit: z.boolean(),
  timeZone: z.string(),
});
export type DesignKitOutput = z.infer<typeof DesignKitOutput>;

// ------------------------------------------------------------------------------------------------ ready-made templates

/** A ready-made template as the Templates page shows one: filled for this business, ready to draw. */
export const StarterRow = z.object({
  /** Never renamed: what `design.starter.use` takes. */
  key: z.string(),
  name: z.string(),
  kind: z.enum(STARTER_KINDS),
  sizeKey: z.enum(DESIGN_SIZE_KEYS),
  /** "Flyer", "Square post", "Yard sign". */
  sizeName: z.string(),
  /** "Flyer · 8.5 × 11 in". */
  size: z.string(),
  /** Its page in the editor's own units, to draw it. */
  width: z.number(),
  height: z.number(),
  /** Made for this business's line of work: shown first. */
  forYou: z.boolean(),
  /** Its drawing, in this business's logo, color, font and details. */
  doc: DesignDoc,
});
export type StarterRow = z.infer<typeof StarterRow>;

export const StarterListInput = z.object({
  workspaceId: uuid,
  kind: z
    .enum(STARTER_KINDS)
    .optional()
    .describe('Only this kind: flyer, newsletter, social, card, postcard or sign.'),
});
export const StarterListOutput = z.object({ starters: z.array(StarterRow) });
export type StarterListOutput = z.infer<typeof StarterListOutput>;

/** Starting a design from a ready-made template. Left out, it's named after the template. */
export const StarterUseInput = z.object({
  workspaceId: uuid,
  starterKey: z.string().trim().min(1).max(60),
  name: Name.optional(),
});

/** What the catch-up after a brand kit change answers: how many designs it brought up to the kit. */
export const BrandFollowOutput = z.object({ changed: z.int() });

// ------------------------------------------------------------------------------------------------ earlier versions

/** One of a design's earlier versions, as the editor lists it. */
export const DesignVersionRow = z.object({
  id: uuid,
  /** The design's revision this drawing was. */
  revision: z.int(),
  /** When it was last changed before it was kept. */
  savedAt: z.string(),
  /** Who had changed it last, by name; null when they've left the business. */
  savedBy: z.string().nullable(),
  why: z.enum(DESIGN_VERSION_WHYS),
  pages: z.int(),
});
export type DesignVersionRow = z.infer<typeof DesignVersionRow>;

export const DesignVersionListOutput = z.object({ versions: z.array(DesignVersionRow) });
export type DesignVersionListOutput = z.infer<typeof DesignVersionListOutput>;

export const DesignVersionRef = z.object({ workspaceId: uuid, designId: uuid, versionId: uuid });
export const DesignVersionGetOutput = DesignVersionRow.extend({ doc: DesignDoc });
export type DesignVersionGetOutput = z.infer<typeof DesignVersionGetOutput>;

/** A design after an earlier version was brought back: its new revision and its drawing, for an open editor. */
export const DesignVersionRestoreOutput = DesignMadeOutput.extend({
  revision: z.int(),
  savedAt: z.string(),
  doc: DesignDoc,
});

// ------------------------------------------------------------------------------------------------ on a customer

/** Putting a design on a customer, a company, a lead or a record, as a file. Flat, so the Assistant can fill it in. */
export const DesignAttachInput = z.object({
  workspaceId: uuid,
  designId: uuid,
  recordType: attachableRecordType.describe(
    'What it goes on: person (a customer), company, lead, or custom_record (a record of one of the business’s own kinds, a job say).',
  ),
  recordId: uuid,
  kind: z
    .enum(DESIGN_FILE_KINDS)
    .default('pdf')
    .describe('pdf: every page, as one file. png: its first page, as a picture.'),
});
export const DesignAttachOutput = z.object({
  designId: uuid,
  /** The file's id, as it will be on the record once it's drawn. */
  fileId: uuid,
  /** "Fall flyer.pdf". */
  fileName: z.string(),
  /** Whose page it goes on, by name. */
  onName: z.string(),
  recordType: attachableRecordType,
  recordId: uuid,
});
export type DesignAttachOutput = z.infer<typeof DesignAttachOutput>;
