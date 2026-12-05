/**
 * Design Studio's shapes (docs/designstudio.md): what its operations take and answer. Browser-safe: the web reads
 * them, and the phone will.
 */
import { z } from 'zod';
import { LOOK_MORE_LOGOS_MAX } from '../../look/look';
import { attachableRecordType } from '../../schemas/crm';
import { DESIGN_MANY } from './blanks';
import { CLIP_SECONDS_MOST, DesignClip } from './clips';
import {
  CHART_DOTS_MOST,
  CHART_KINDS,
  CHART_NAMES,
  CHART_NUMBER_MOST,
  CHART_POINTS_MOST,
  CHART_UNIT_MOST,
  CHART_USES,
  ChartPoint,
} from './charts';
import {
  DESIGN_FILE_KINDS,
  DESIGN_LIMITS,
  DESIGN_LOOKS,
  DESIGN_STEPS_MOST,
  DESIGN_VERSION_WHYS,
  DesignDoc,
  MAKE_LIMITS,
  PICTURE_FRAMES,
  QR_LINK_MOST,
  TEXT_ALIGNS,
  TEXT_EFFECTS,
} from './doc';
import { PHOTO_GRID_KEYS, PHOTO_GRIDS } from './frames';
import { DESIGN_GRAPHIC_GROUP_NAMES, DESIGN_GRAPHIC_GROUPS, DESIGN_GRAPHICS } from './graphics';
import { PAGE_ALIGNS } from './layout';
import { MOCKUP_KEYS, MOCKUP_SIZE_LEAST, MOCKUP_SIZE_MOST, MOCKUPS } from './mockups';
import {
  MOTION_AT_MOST,
  MOTION_FOR_MOST,
  MOTION_IN_SAYS,
  MOTION_INS,
  MOTION_LOOP_SAYS,
  MOTION_LOOPS,
  MOTION_PACES,
  MOTION_RAMP_SAYS,
  MOTION_RAMPS,
  PAGE_SECONDS,
  PAGE_SECONDS_LEAST,
  PAGE_SECONDS_MOST,
  PAGE_TURN_SAYS,
  PAGE_TURNS,
  WORD_MOTIONS,
} from './motion';
import { StockPhotoFound } from './photos';
import { DESIGN_GROUPS, DESIGN_SIZE_KEYS, DESIGN_UNITS } from './sizes';
import {
  BEAT_BPM_LEAST,
  BEAT_BPM_MOST,
  DesignSound,
  SOUND_AT_MOST,
  SOUND_FADE_MOST,
  SOUND_SECONDS_MOST,
} from './sound';
import {
  TABLE_ALIGNS,
  TABLE_CELL_MOST,
  TABLE_COLS_MOST,
  TABLE_HEADERS,
  TABLE_LINES,
  TABLE_LOOK_KEYS,
  TABLE_LOOKS,
  TABLE_ROWS_MOST,
} from './drawn-tables';
import { STARTER_KINDS } from './starters/def';
import { WORD_LOOK_KEYS } from './looks';
import { ORDERS, SHAPE_STARTERS, TEXT_STARTERS } from './things';
import { THREE_D_TURN_MOST } from './threed';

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

/** Where files a drawing's clips are made of are kept in storage, each by which of core's files it is. */
export const ClipFiles = z.array(
  z.object({ fileId: uuid, bucket: z.string(), objectPath: z.string() }),
);
export type ClipFiles = z.infer<typeof ClipFiles>;

export const DesignGetOutput = DesignRow.extend({
  doc: DesignDoc,
  canRemove: z.boolean(),
  /**
   * This API keeps a page's own size (docs/designstudio.md, "Pages of different sizes"). Said so an editor newer
   * than the API it reached, in the minutes of a deploy, doesn't change a size that the save would then drop.
   */
  pageSizes: z.literal(true),
  /**
   * The same for curved and wavy words (docs/designstudio.md, "Curved words"): this API keeps a box of words'
   * `curve`, `wave` and `waves`.
   */
  curvedWords: z.literal(true),
  /** The same for graphics (docs/designstudio.md, "Graphics"): this API keeps a graphic on a page. */
  graphics: z.literal(true),
  /** Frames and photo grids: a shape that holds a picture (./frames.ts). A page from before them doesn't offer them. */
  frames: z.literal(true),
  /** The same for charts (docs/designstudio.md, "Charts"): this API keeps a chart on a page. */
  charts: z.literal(true),
  /** The same for tables (docs/designstudio.md, "Tables"): this API keeps a table on a page. */
  tables: z.literal(true),
  /**
   * The same for motion (docs/designstudio.md, "Motion"): this API keeps how a thing moves, how long a page shows
   * and how it gives way to the next.
   */
  motion: z.literal(true),
  /** The same for a design's sound (docs/designstudio.md, "Sound"): this API keeps the drawing's `sound`. */
  sound: z.literal(true),
  /**
   * Where the drawing's sound is kept in storage, for the browser to play it and put it in a video. Null when the
   * design has no sound, or its file isn't there anymore (it was deleted, or the design it was added to was).
   */
  soundFile: z.object({ bucket: z.string(), objectPath: z.string() }).nullable(),
  /** The same for video clips (docs/designstudio.md, "Video clips"): this API keeps a clip on a page. */
  clips: z.literal(true),
  /**
   * Where the drawing's clips and their stills are kept in storage, for the browser to show and play them: every
   * one that's there. A clip whose file was deleted isn't among them, and the editor says so.
   */
  clipFiles: ClipFiles,
  /**
   * The same for 3D (docs/designstudio.md, "3D"): this API keeps a shape's and a box of words' `threeD`.
   */
  threeD: z.literal(true),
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
 * A new design even while one is open in the editor: the Assistant's way to say the person asked for a separate design
 * (or another size), when a design open beside it would otherwise be the one made on (`ai.fromScreen`). A `designId`
 * given with it is left aside.
 */
const NewDesign = z
  .boolean()
  .optional()
  .describe(
    'True only when they ask for a new or separate design, or for another size than the open design’s, while a design is open in the editor: it’s made as a new design, and the open one stays as it is. Left out: made on the design open in the editor, when one is.',
  );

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

/**
 * Change size (./resize.ts): a design laid out again for another size. A copy of it by default, which the design
 * itself stays beside; with `copy` false the design itself, every page or one. The new size is said the way a new
 * design's is: a ready one, or the person's own.
 */
export const DesignResizeInput = z.object({
  workspaceId: uuid,
  designId: uuid,
  /** Left out: the design's name and the new size, "Spring flyer (Square post)". Only a copy is named. */
  name: Name.optional(),
  copy: z
    .boolean()
    .optional()
    .describe(
      'Left out or true: a copy is made in the new size, and the design stays as it is. False: the design itself changes size (what it was is kept in Earlier versions).',
    ),
  page: z
    .int()
    .min(1)
    .max(DESIGN_LIMITS.pages)
    .optional()
    .describe(
      'With copy false: only this page changes size (counted from 1), so one design can hold pages of different sizes. Left out, every page changes.',
    ),
  sizeKey: z
    .enum(DESIGN_SIZE_KEYS)
    .optional()
    .describe(
      'A ready size for the copy: post (1080 × 1350), square, story, wide, email (an email header, 1200 × 600), flyer (8.5 × 11 in), newsletter, card (business card), postcard, poster, sign (yard sign).',
    ),
  unit: z
    .enum(DESIGN_UNITS)
    .optional()
    .describe('For a size of your own, with width and height: in (inches) or px (pixels).'),
  width: z.number().positive().optional(),
  height: z.number().positive().optional(),
});
export const DesignResizeOutput = z.object({
  designId: uuid,
  name: z.string(),
  template: z.boolean(),
  /** What it was made from, and its size: "Flyer · 8.5 × 11 in". */
  fromDesignId: uuid,
  fromName: z.string(),
  fromSize: z.string(),
  /** The copy's size, in the same words. */
  size: z.string(),
  pages: z.int(),
  /** Set when the new page is so different a shape that the copy has room left over. */
  room: z.boolean(),
  /** True when a copy was made; false when the design itself changed size. */
  copy: z.boolean(),
  /** The one page that changed, counted from 1; null for every page, and for a copy. */
  page: z.int().nullable(),
});

export const DesignRenameInput = z.object({ workspaceId: uuid, designId: uuid, name: Name });

/**
 * The design open in the editor, to put a template on in place of a new design: laid out again for its size, with its
 * own name kept, and what was on it kept in Earlier versions.
 */
const OpenDesign = uuid
  .optional()
  .describe(
    'The design open in the editor, to put the template on that one instead of starting a new design: it’s laid out again for that design’s size, the design keeps its name, and what was on it is kept in Earlier versions. Asked beside the open editor, it’s that design unless newDesign is true.',
  );

/**
 * Starting a design from one of the business's templates. Left out, it's named after the template. With `designId`,
 * it goes on that design instead (the one open in the editor).
 */
export const TemplateUseInput = z.object({
  workspaceId: uuid,
  templateId: uuid,
  name: Name.optional(),
  designId: OpenDesign,
  newDesign: NewDesign,
});

/**
 * A template used: the design it's on, a new one or the one that was open. `size` says its size in words; `onOpen`
 * and `replaced` say whether it went on the open design and whether that design had things on it, now in Earlier
 * versions.
 */
export const TemplateUsedOutput = z.object({
  designId: uuid,
  name: z.string(),
  template: z.boolean(),
  /** "Flyer · 8.5 × 11 in". */
  size: z.string(),
  /** Whether it went on a design that was open (`designId`), not a new one. */
  onOpen: z.boolean(),
  /** Whether that design had things on it, which it no longer has: they're kept in Earlier versions. */
  replaced: z.boolean(),
});
export type TemplateUsedOutput = z.infer<typeof TemplateUsedOutput>;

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
  /** The font headings follow; null while it's the kit's font. */
  headingFont: z.string().nullable(),
  /** The kit's colors beside its main one. */
  moreColors: z.array(z.string()),
  /** The kit's logos beside its main one. */
  moreLogos: z.array(z.object({ path: z.string(), width: z.int(), height: z.int() })),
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

/**
 * Starting a design from a ready-made template. Left out, it's named after the template. With `designId`, it goes on
 * that design instead (the one open in the editor).
 */
export const StarterUseInput = z.object({
  workspaceId: uuid,
  starterKey: z.string().trim().min(1).max(60),
  name: Name.optional(),
  designId: OpenDesign,
  newDesign: NewDesign,
});

/**
 * A customer's new 5-star review drawn on the Customer review template (review.ts): a page for each size asked for,
 * the sizes another add-on's posts take (docs/designstudio.md, "A 5-star review as a post"). The worker's alone.
 */
export const ReviewMakeInput = z.object({
  workspaceId: uuid,
  reviewId: uuid,
  sizes: z
    .array(z.object({ width: z.int().min(200).max(4000), height: z.int().min(200).max(4000) }))
    .min(1)
    .max(5),
});
export const ReviewMakeOutput = z.object({
  designId: uuid,
  name: z.string(),
  /** Each page's picture, kept in Your pictures by the worker once it's drawn. */
  pictures: z.array(z.object({ page: z.int().min(1), pictureId: uuid, name: z.string() })),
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
/** A design's size as its row says it now: what a page of a drawing that says no size of its own is. */
const SizeNow = {
  sizeKey: z.string().nullable(),
  unit: z.enum(DESIGN_UNITS),
  width: z.number(),
  height: z.number(),
};
export const DesignVersionGetOutput = DesignVersionRow.extend({
  doc: DesignDoc,
  ...SizeNow,
  /** Where this version's clips and their stills are kept, as `design.design.get` says for the design as it is. */
  clipFiles: ClipFiles,
});
export type DesignVersionGetOutput = z.infer<typeof DesignVersionGetOutput>;

/** A design after an earlier version was brought back: its new revision and its drawing, for an open editor. */
export const DesignVersionRestoreOutput = DesignMadeOutput.extend({
  revision: z.int(),
  savedAt: z.string(),
  doc: DesignDoc,
  ...SizeNow,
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

// ------------------------------------------------------------------------------------------------ one for each

const manyIds = z
  .array(uuid)
  .min(1, { error: 'Pick who it’s for first.' })
  .max(DESIGN_MANY.most, {
    error: `A design is made for up to ${DESIGN_MANY.most} at a time. Pick fewer, then do the rest.`,
  });

/** What a design's blanks are filled with, for each of the ones asked about (./blanks.ts). */
export const DesignFillListInput = z.object({
  workspaceId: uuid,
  recordType: attachableRecordType.default('person'),
  recordIds: manyIds,
});
export const DesignFillListOutput = z.object({
  /** In the order asked for. One that's gone, or isn't the person's to see, is left out. */
  fills: z.array(
    z.object({
      recordId: uuid,
      /** Who or what it's for: "Maria Lopez". */
      name: z.string(),
      /** By what's between a blank's braces: `person.first_name`. One they haven't got is left out. */
      values: z.record(z.string(), z.string()),
    }),
  ),
});
export type DesignFillListOutput = z.infer<typeof DesignFillListOutput>;

/** Putting a design on each of many, as a file of their own. Flat, so the Assistant can fill it in. */
export const DesignAttachManyInput = z.object({
  workspaceId: uuid,
  designId: uuid,
  recordType: attachableRecordType
    .default('person')
    .describe(
      'What each of them is: person (a customer), company, lead, or custom_record (a record of one of the business’s own kinds, a job say). All of one kind.',
    ),
  recordIds: manyIds.describe(
    `Who gets one: their ids, up to ${DESIGN_MANY.most}, all of the kind in recordType.`,
  ),
  kind: z
    .enum(DESIGN_FILE_KINDS)
    .default('pdf')
    .describe('pdf: every page, as one file. png: its first page, as a picture.'),
});
export const DesignAttachManyOutput = z.object({
  designId: uuid,
  /** "Thank-you card.pdf": every one of them gets a file by this name. */
  fileName: z.string(),
  recordType: attachableRecordType,
  /** How many get one. */
  count: z.int(),
  /** Each one's file, as it will be on their page once it's drawn. */
  files: z.array(z.object({ recordId: uuid, fileId: uuid, onName: z.string() })),
  /** The blanks on the design, by their names: "First name". None means every copy is the same. */
  blanks: z.array(z.string()),
  /** Each blank some of them had nothing on file for, and who: it's left out of their copy. */
  missing: z.array(z.object({ blank: z.string(), who: z.array(z.string()) })),
});
export type DesignAttachManyOutput = z.infer<typeof DesignAttachManyOutput>;

// ------------------------------------------------------------------------------------------------ kept in Your pictures

export const DesignKeepPictureInput = z.object({
  workspaceId: uuid,
  designId: uuid,
  page: z
    .int()
    .min(1)
    .max(DESIGN_LIMITS.pages)
    .default(1)
    .describe('Which page to keep as the picture, counting from 1.'),
  onProduct: z
    .enum(MOCKUP_KEYS)
    .optional()
    .describe(
      `Show the page on a product, drawn by HandsFreeOS, instead of keeping the page as it is: ${MOCKUPS.map((m) => `${m.key} (${m.name.toLowerCase()})`).join(', ')}. Left out: the page itself.`,
    ),
  productColor: z
    .string()
    .trim()
    .max(30)
    .optional()
    .describe(
      'The product’s color, with onProduct: hex like #1f3a6e, or "white", "black" or "brand" for the brand color. On a framed poster it’s the frame’s color. Left out: the product’s usual one (white; a natural tote bag; a black frame).',
    ),
  designSize: z
    .int()
    .min(MOCKUP_SIZE_LEAST)
    .max(MOCKUP_SIZE_MOST)
    .optional()
    .describe(
      `How big the design is on the product, with onProduct: ${MOCKUP_SIZE_LEAST} to ${MOCKUP_SIZE_MOST}, as a percent of the room it has there. Left out: the usual size.`,
    ),
});
export const DesignKeepPictureOutput = z.object({
  designId: uuid,
  /** The picture's id in Your pictures, as it will be once it's drawn. */
  pictureId: uuid,
  /** "Fall flyer.png", "Fall flyer page 2.png", or "Fall flyer on a mug.png". */
  pictureName: z.string(),
  page: z.int(),
  /** What it's shown on, when it's on a product: "Mug". */
  onProduct: z.string().optional(),
});
export type DesignKeepPictureOutput = z.infer<typeof DesignKeepPictureOutput>;

// ------------------------------------------------------------------------------------------------ a design from words

const Words = (most: number, what: string) =>
  z
    .string()
    .trim()
    .min(1)
    .max(most, { error: `Keep ${what} under ${most} letters.` });

/** One page of a design made from words: a headline, and whatever else the page says. */
export const DesignMakePage = z.object({
  kicker: Words(MAKE_LIMITS.kicker, 'the small line above the headline')
    .optional()
    .describe('A few words above the headline: "Spring special", "Now booking".'),
  headline: Words(MAKE_LIMITS.headline, 'the headline').describe(
    'The big line. Short: about three to eight words.',
  ),
  sub: Words(MAKE_LIMITS.sub, 'the line under the headline')
    .optional()
    .describe('A sentence or two under the headline.'),
  points: z
    .array(Words(MAKE_LIMITS.point, 'each point'))
    .max(MAKE_LIMITS.points, { error: `A page holds up to ${MAKE_LIMITS.points} points.` })
    .optional()
    .describe('Up to six short points, listed down the page.'),
  offer: Words(MAKE_LIMITS.offer, 'the offer')
    .optional()
    .describe('The offer, set big: "$50 off", "Free estimate".'),
  action: Words(MAKE_LIMITS.action, 'what to do next')
    .optional()
    .describe('What to do next, on a button shape: "Call today", "Book online".'),
  pictureId: uuid
    .optional()
    .describe('One of Your pictures to show on the page: its id from read_picture_list.'),
});
export type DesignMakePage = z.infer<typeof DesignMakePage>;

/**
 * A design made from words (./compose.ts): a size as `design.design.create` takes it, a look, and what each page says.
 * Flat, so the Assistant can fill it in.
 */
export const DesignMakeInput = DesignCreateInput.extend({
  designId: uuid
    .optional()
    .describe(
      'The design open in the editor, to make it on that one instead of a new design: its pages are laid out again with these words, in its own size (any size given is left aside), and what was on it is kept in Earlier versions. Asked beside the open editor, it’s that design unless newDesign is true.',
    ),
  newDesign: NewDesign,
  look: z
    .enum(DESIGN_LOOKS)
    .optional()
    .describe(
      'band: a band of the brand color with the headline on it. clean: a white page with the brand color as an accent. bold: the whole page in the brand color. Left out: bold for a post, band for paper.',
    ),
  pages: z
    .array(DesignMakePage)
    .min(1, { error: 'Say what the first page says.' })
    .max(MAKE_LIMITS.pages, { error: `A design holds up to ${MAKE_LIMITS.pages} pages.` })
    .describe('What each page says, in order. One page unless more were asked for.'),
  logo: z.boolean().default(true).describe('The business’s logo on every page, when it has one.'),
  details: z
    .boolean()
    .default(true)
    .describe('The business’s phone and website along the foot of the last page.'),
});
export type DesignMakeInput = z.infer<typeof DesignMakeInput>;

export const DesignMakeOutput = DesignMadeOutput.extend({
  revision: z.int(),
  pages: z.int(),
  /** "Flyer · 8.5 × 11 in". */
  size: z.string(),
  /** The look it was laid out in: the one asked for, or the one its size takes. */
  look: z.enum(DESIGN_LOOKS),
  /** Whether some page's words came out small: there was a lot to fit, and saying less makes them bigger. */
  small: z.boolean(),
  /** Whether some page had to leave something off to fit: its points first, then the line under the headline. */
  leftOut: z.boolean(),
  /** Whether it was made on a design that was open (`designId`), not a new one. */
  onOpen: z.boolean(),
  /** Whether that design had things on it, which it no longer has: they're kept in Earlier versions. */
  replaced: z.boolean(),
});
export type DesignMakeOutput = z.infer<typeof DesignMakeOutput>;

// ------------------------------------------------------------------------------------------------ changing one in steps

export const DESIGN_STEP_KINDS = [
  'add_words',
  'add_shape',
  'add_picture',
  'add_logo',
  'add_icon',
  'add_graphic',
  'add_chart',
  'add_table',
  'add_qr',
  'add_photo',
  'add_frame',
  'add_grid',
  'add_clip',
  'change',
  'copy',
  'remove',
  'group',
  'ungroup',
  'add_page',
  'copy_page',
  'change_page',
  'move_page',
  'remove_page',
  'add_sound',
  'change_sound',
  'remove_sound',
] as const;
export type DesignStepKind = (typeof DESIGN_STEP_KINDS)[number];

const ColorSaid = z.string().trim().max(30);

/** Every graphic by its key, kind by kind, as the Assistant is told them. */
const GRAPHIC_SAID = `For add_graphic, or to swap a graphic: its key, or a word for what it shows. ${DESIGN_GRAPHIC_GROUPS.map(
  (g) =>
    `${DESIGN_GRAPHIC_GROUP_NAMES[g]}: ${DESIGN_GRAPHICS.filter((x) => x.group === g)
      .map((x) => x.key)
      .join(', ')}.`,
).join(
  ' ',
)} A graphic sits behind or beside words: put a seal or a ribbon down first, then the words on top of it.`;

/** Every kind of chart, and what each is for, as the Assistant is told them. */
const CHART_SAID = `For add_chart, or to make a chart another kind. ${CHART_KINDS.map(
  (k) => `${k} (${CHART_NAMES[k].toLowerCase()}: ${CHART_USES[k].toLowerCase()})`,
).join(
  ', ',
)}. progress, ring and dots show one number out of another; the rest show a list of them. A chart made another kind keeps its names and numbers as far as the new kind holds them.`;

/** Every way a thing comes in, and what each does, as the Assistant is told them. */
const MOTION_IN_SAID = MOTION_INS.map((k) => `${k} (${MOTION_IN_SAYS[k]})`).join(', ');

/** Every photo grid by its key, as the Assistant is told them. */
const GRID_SAID = `For add_grid: which layout. ${PHOTO_GRIDS.map(
  (g) => `${g.key} (${g.name.toLowerCase()}, ${g.cells.length} frames)`,
).join(
  ', ',
)}. It fills the page a little in from its edges; x, y, width and height say another place for the whole grid. radius rounds every frame’s corners. Its frames are one group.`;

/**
 * One step of a change to a drawing (./steps.ts). Flat, so the Assistant can fill it in: `do` says which, and each
 * kind of step reads only the parts that belong to it. Places and sizes are in the page's own units, from its top
 * left corner.
 */
export const DesignStep = z.object({
  do: z
    .enum(DESIGN_STEP_KINDS)
    .describe(
      'add_words, add_shape, add_picture, add_logo, add_icon, add_graphic (a seal, a ribbon, a divider, a blob, a doodle or a border, drawn in up to three colors), add_chart (a chart drawn from the names and numbers in `data`: columns, bars, a line, a pie, a funnel, or one number as a progress bar, ring or dots), add_table (rows and columns of words in `cells`: a price list, opening hours, a schedule), add_qr (a QR code for a link), add_photo (a free photo from design_search_photos), add_frame (a shape that holds a picture: empty, or with a picture in it at once), add_grid (a photo grid: several frames laid out together, for a collage): put a new thing on a page. change, copy, remove: one thing, by its thingId; change also puts a picture in a frame, or takes it out, and says how a thing moves when the design plays (comeIn, whileShown, goOut; startAt, comeInFor, goOutAt and goOutFor for exact times, and ramp). group, ungroup: things by their thingIds, so the editor picks and moves them as one. add_page (after `page`, else at the end), copy_page, change_page (its background; and for a design that plays, how long it shows, how it gives way to the next page, and how everything on it comes in), move_page (to: earlier or later), remove_page. change_sound: how the design’s sound is played (volume, soundAt, soundFrom, soundTo, fadeInSeconds, fadeOutSeconds, fadeOut, playAgain) and its beat, which is marked on the editor’s timeline (bpm, firstBeat), for a design that has one; remove_sound takes it off. add_sound puts a free song under the design (sound: one that design_bring_in_free_media answered), in place of any sound it has. A sound of the person’s own is added by a person, under Motion in the editor: you can’t add one of those. A video clip (`is: video`) of the person’s own is added by a person too, under Videos in the editor. add_clip puts a free video on a page (clip: one that design_bring_in_free_media answered), or a clip the design already holds on a page as well (clipOf: that clip’s id); clip or clipOf on add_frame or on change of a frame puts it in the frame. change says which part of a clip plays (clipFrom, clipTo) and whether it starts again (clipAgain), and moves, sizes, crops, copies and removes it like a picture.',
    ),
  thingId: z
    .string()
    .trim()
    .max(40)
    .optional()
    .describe('The thing to change, copy or remove: its id from design_get_design.'),
  page: z
    .int()
    .min(1)
    .max(DESIGN_LIMITS.pages)
    .optional()
    .describe('Which page, counted from 1. Left out, a new thing goes on page 1.'),
  text: z
    .string()
    .max(DESIGN_LIMITS.text, { error: `Keep a box of words under ${DESIGN_LIMITS.text} letters.` })
    .optional()
    .describe('The words: for add_words, or new words for a box of words.'),
  style: z
    .enum(TEXT_STARTERS)
    .optional()
    .describe('For add_words: how big they start. Left out: body, or heading for words in a look.'),
  look: z
    .enum(WORD_LOOK_KEYS)
    .optional()
    .describe(
      'For add_words: a ready-made look, which is a font, a color and an effect that go together. poster (heavy letters with depth), neon (a glowing sign), sticker (a thick pale edge), elegant (an italic serif, lifted off the page), retro (orange with a hard shadow), pop (yellow with a dark outline), open (outlined letters in the brand color), marker (a band of yellow behind), speed (slanted, with a trail), colorsplit (two colors either side), raised (the brand color over a soft shadow), misprint (an outline with its fill a step away). Left out: plain words. A font, color or effect said in the same step wins over the look’s.',
    ),
  font: z
    .string()
    .trim()
    .max(60)
    .optional()
    .describe(
      '"brand" for the brand kit’s font, "heading" for its heading font, or a font’s name. Either of the kit’s follows it from then on. For words, a chart’s names and numbers, or a table’s words.',
    ),
  size: z
    .number()
    .min(4)
    .max(2000)
    .optional()
    .describe(
      'The words’ size, in the page’s units. For a table too: the size of all its words; it grows taller or shorter to fit them.',
    ),
  bold: z.boolean().optional(),
  italic: z.boolean().optional(),
  underline: z.boolean().optional(),
  align: z.enum(TEXT_ALIGNS).optional().describe('How the words line up inside their box.'),
  lineHeight: z.number().min(0.7).max(3).optional(),
  spacing: z.number().min(-0.2).max(1).optional().describe('Space between letters: 0 to 0.2.'),
  curve: z
    .number()
    .min(-1)
    .max(1)
    .optional()
    .describe(
      'How far words bend round a circle: 0 is straight, 0.25 a gentle arch (a quarter of the way round), 0.5 half way round, 1 a full ring; below 0 they dip instead, their middle lowest. The box keeps its place and stays as wide as its words need. A short line reads best: a badge, a stamp, words round a logo. Curved words stop being wavy.',
    ),
  wave: z
    .number()
    .min(-1)
    .max(1)
    .optional()
    .describe(
      'How wavy words are: 0 is not at all, 0.5 gently, 1 as high as the waves go; below 0 the first wave falls instead of rising. Wavy words stop being curved, so say `wave` or `curve`, never both.',
    ),
  waves: z
    .number()
    .int()
    .min(1)
    .max(8)
    .optional()
    .describe(
      'How many waves cross a wavy box of words: 1 to 8, two when it’s left out. More waves are lower ones. Said with `wave`, or for words that are wavy already.',
    ),
  color: ColorSaid.optional().describe(
    'The color of words, of a shape, of a line, of an icon, of a QR code’s squares, a graphic’s main color, a chart’s, or a table’s (its heading’s band and its stripes): "brand", "white", "black", or hex like #1c7ed6.',
  ),
  color2: ColorSaid.optional().describe(
    'A graphic’s second color, for one drawn in two or three: the ring on a seal, the small sparkles, every second flag. Left out, the one the graphic starts in.',
  ),
  color3: ColorSaid.optional().describe(
    'A graphic’s third color, for one drawn in three (bunting, confetti).',
  ),
  shape: z
    .enum(SHAPE_STARTERS)
    .optional()
    .describe(
      'For add_shape and add_frame. Left out: rect. A drawn shape (star, arrow, heart…) is filled and outlined like a box. A frame is any of them but line.',
    ),
  fill: ColorSaid.optional().describe(
    'A shape’s fill: a color, or "none" for an outline only. For a QR code, the color behind its squares, or "none".',
  ),
  outline: ColorSaid.optional().describe('A shape’s outline: a color, or "none".'),
  outlineWidth: z.number().min(0).max(400).optional(),
  radius: z
    .number()
    .min(0)
    .max(10_000)
    .optional()
    .describe('Rounded corners, for a box or a picture.'),
  pictureId: uuid
    .optional()
    .describe(
      'One of Your pictures, by its id from read_picture_list: for add_picture, to swap a picture, or to put in a frame (add_frame, or change on a frame, empty or filled).',
    ),
  pictureIds: z
    .array(uuid)
    .max(9)
    .optional()
    .describe(
      'For add_grid: Your pictures to fill its frames with, in reading order. Frames left over stay empty.',
    ),
  logo: z
    .int()
    .min(1)
    .max(1 + LOOK_MORE_LOGOS_MAX)
    .optional()
    .describe(
      'For add_logo: which of the brand kit’s logos. Left out or 1 is the main logo, which changes on the design when the kit’s logo does. 2 and up are its more logos, in the order get_settings lists them under look.moreLogos (a white one for dark backgrounds is marked light); one of those stays as it is.',
    ),
  icon: z
    .string()
    .trim()
    .max(40)
    .optional()
    .describe(
      'For add_icon, or to swap an icon: what it shows, in a word or two, like phone, check, star, house, wrench, calendar or heart.',
    ),
  graphic: z.string().trim().max(40).optional().describe(GRAPHIC_SAID),
  chart: z.enum(CHART_KINDS).optional().describe(CHART_SAID),
  data: z
    .array(ChartPoint)
    .max(CHART_POINTS_MOST, { error: `A chart holds up to ${CHART_POINTS_MOST} numbers.` })
    .optional()
    .describe(
      `For add_chart, or a chart’s new names and numbers: a label and a value for each, in the order they’re drawn, up to ${CHART_POINTS_MOST}. Always the person’s own numbers, or ones read from the business: never made up. A progress bar, ring or dots takes one. New data replaces all of the old.`,
    ),
  of: z
    .number()
    .min(0)
    .max(CHART_NUMBER_MOST)
    .optional()
    .describe(
      `For a progress bar, ring or dots: what its number is out of, like 10000 for a goal of $10,000. Left out, a bar and a ring are out of 100 and say a percent (“72%”); said, they say both (“$7,200 of $10,000”). Dots are out of a whole number up to ${CHART_DOTS_MOST}, ten when it’s left out, one dot for each. 0 takes it off again: back to a percent.`,
    ),
  many: z
    .boolean()
    .optional()
    .describe(
      'For a chart: true gives each column, bar, slice or step a color of its own, from a ready set that starts with the chart’s color. False, or left out: the one color, in shades for a pie, a donut and a funnel.',
    ),
  ink: ColorSaid.optional().describe(
    'The color of a chart’s names and numbers and its faint lines, or of a table’s words and lines: pick one that reads on the page behind it, like "white" on a dark page.',
  ),
  names: z.boolean().optional().describe('For a chart: false hides its names.'),
  numbers: z.boolean().optional().describe('For a chart: false hides its numbers.'),
  before: z
    .string()
    .max(CHART_UNIT_MOST, {
      error: `Keep what’s written before a number to ${CHART_UNIT_MOST} letters, like $.`,
    })
    .optional()
    .describe('For a chart: written before each number, like "$". "" takes it off.'),
  after: z
    .string()
    .max(CHART_UNIT_MOST, {
      error: `Keep what’s written after a number to ${CHART_UNIT_MOST} letters, like %.`,
    })
    .optional()
    .describe(
      'For a chart: written after each number, like "%" or " jobs" (with its space). "" takes it off.',
    ),
  scale: z
    .number()
    .min(0.5)
    .max(2)
    .optional()
    .describe(
      'For a chart: how big its words are, beside the size it picks for its box. 1 is as picked, 1.5 half as big again, 0.5 half the size.',
    ),
  table: z
    .enum(TABLE_LOOK_KEYS)
    .optional()
    .describe(
      `For add_table, or to give a table another ready-made look: ${TABLE_LOOKS.map(
        (l) => `${l.key} (${l.name.toLowerCase()})`,
      ).join(
        ', ',
      )}. Left out of add_table: band. header, side, stripes and lines change one part of a look.`,
    ),
  cells: z
    .array(
      z
        .array(
          z
            .string()
            .max(TABLE_CELL_MOST, { error: `Keep a cell under ${TABLE_CELL_MOST} letters.` }),
        )
        .min(1)
        .max(TABLE_COLS_MOST, { error: `A table holds up to ${TABLE_COLS_MOST} columns.` }),
    )
    .min(1)
    .max(TABLE_ROWS_MOST, { error: `A table holds up to ${TABLE_ROWS_MOST} rows.` })
    .optional()
    .describe(
      `For add_table, or a table’s new words: its rows, top to bottom, each a list of its cells, left to right; up to ${TABLE_ROWS_MOST} rows of up to ${TABLE_COLS_MOST} cells, every row the same length ("" for an empty cell). The first row is its heading unless header is none. Use the person’s own prices, hours and dates: never make them up. New cells replace all of the old, so to change one cell send every row back with that cell changed.`,
    ),
  header: z
    .enum(TABLE_HEADERS)
    .optional()
    .describe(
      'For a table: its first row. none: like every other row. bold: in bold, with a line under it. fill: on a band of the table’s color.',
    ),
  side: z
    .boolean()
    .optional()
    .describe('For a table: true puts its first column in bold, like the days in opening hours.'),
  stripes: z
    .boolean()
    .optional()
    .describe('For a table: true puts every other row on a pale band of its color.'),
  lines: z
    .enum(TABLE_LINES)
    .optional()
    .describe(
      'For a table: its lines. none; rows: one between rows; grid: one round every cell; box: one round the whole table.',
    ),
  aligns: z
    .array(z.enum(TABLE_ALIGNS))
    .max(TABLE_COLS_MOST)
    .optional()
    .describe(
      'For a table: where each column’s words sit, a left, center or right for each column in order. Prices and numbers read best on the right. A column left out sits left.',
    ),
  link: z
    .string()
    .trim()
    .max(QR_LINK_MOST, { error: `Keep a QR code’s link under ${QR_LINK_MOST} letters.` })
    .optional()
    .describe(
      'For add_qr, or a QR code’s new link: the web address a phone opens when its camera reads the code.',
    ),
  photo: StockPhotoFound.partial({ alt: true })
    .optional()
    .describe(
      'For add_photo, or to put a free photo in a frame (add_frame, or change on a frame): one photo from design_search_photos, exactly as it answered it.',
    ),
  photos: z
    .array(StockPhotoFound.partial({ alt: true }))
    .max(9)
    .optional()
    .describe(
      'For add_grid: free photos from design_search_photos to fill its frames with, after any pictureIds.',
    ),
  grid: z.enum(PHOTO_GRID_KEYS).optional().describe(GRID_SAID),
  takeOut: z
    .boolean()
    .optional()
    .describe(
      'For change on a frame with a picture in it: true takes the picture out and leaves the empty frame where it is.',
    ),
  effect: z
    .enum(['none', ...TEXT_EFFECTS])
    .optional()
    .describe(
      'An effect on words: shadow, glow, outline, hollow (the letters’ outline alone), highlight (a band of color behind them), soft (a wide soft shadow below), solid (a shadow with a hard edge), block (letters with depth), trail (fainter copies behind), split (a copy in two opposite colors either side), neon (pale letters glowing in their own color), sticker (a thick edge all round and a little shadow) or shifted (the letters’ outline with their fill a step away); none takes it off.',
    ),
  effectColor: ColorSaid.optional().describe(
    'The effect’s color. Left out, one that suits the words’ own color. Hollow and neon have none: they’re in the words’ own color.',
  ),
  effectAmount: z
    .number()
    .min(0)
    .max(1)
    .optional()
    .describe('How much of the effect: 0 is barely there, 1 is a lot. Left out: about half.'),
  threeD: z
    .boolean()
    .optional()
    .describe(
      'For a shape (not a line or a frame) or words: true makes it 3D, which gives it depth, turned a little so a side shows, over a soft shadow; false makes it flat again. Words in 3D show without an effect, so making them 3D takes their effect off, and an effect makes them flat again. A picture of the design, a PDF and a video all show it.',
    ),
  threeDDepth: z
    .number()
    .min(0)
    .max(1)
    .optional()
    .describe(
      'How deep a 3D thing is: 0 is thin, 1 as deep as it goes. Left out: about a third. Said on a flat thing, it makes it 3D.',
    ),
  threeDTurn: z
    .number()
    .min(-THREE_D_TURN_MOST)
    .max(THREE_D_TURN_MOST)
    .optional()
    .describe(
      `How far a 3D thing’s face is turned to the side, in degrees, up to ${THREE_D_TURN_MOST} either way: below 0 to the left, so its depth shows on its right; above 0 to the right, so it shows on its left. Left out: -20. At 0 with no tilt it’s seen straight on and no depth shows.`,
    ),
  threeDTilt: z
    .number()
    .min(-THREE_D_TURN_MOST)
    .max(THREE_D_TURN_MOST)
    .optional()
    .describe(
      `How far a 3D thing’s face is tipped, in degrees, up to ${THREE_D_TURN_MOST} either way: above 0 up, so its depth shows below it; below 0 down, so it shows above. Left out: 15.`,
    ),
  threeDColor: ColorSaid.optional().describe(
    'The color of a 3D thing’s sides. Left out, or none: a darker shade of its own color (a paler one where it’s nearly black), which changes with it.',
  ),
  threeDShadow: z
    .number()
    .min(0)
    .max(1)
    .optional()
    .describe('The soft shadow under a 3D thing: 0 is none, 1 a lot. Left out: 0.4.'),
  frame: z
    .enum(PICTURE_FRAMES)
    .optional()
    .describe(
      'The shape a picture is cut to: oval (a circle when it’s square), a drawn shape’s key (star, heart, hexagon…), or box for none. On an empty frame, the shape the frame is.',
    ),
  crop: z
    .enum(['whole', 'square', 'tall', 'wide', 'story'])
    .optional()
    .describe(
      'The part of a picture that shows, around its middle: square, tall (4:5), wide (16:9), story (9:16), or whole for all of it. A picture in a frame takes only whole: its frame’s own width and height decide its shape.',
    ),
  thingIds: z
    .array(z.string().trim().max(40))
    .max(50)
    .optional()
    .describe('For group and ungroup: the things, by their ids.'),
  x: z.number().min(-20_000).max(20_000).optional().describe('Its left edge.'),
  y: z.number().min(-20_000).max(20_000).optional().describe('Its top edge.'),
  width: z.number().min(1).max(20_000).optional(),
  height: z
    .number()
    .min(1)
    .max(20_000)
    .optional()
    .describe(
      'Not for words: they’re as tall as they need. For a table it’s the least it’s tall: one is never shorter than its words need.',
    ),
  rotation: z
    .number()
    .min(-360)
    .max(360)
    .optional()
    .describe(
      'Turned to this many degrees clockwise, about its middle, so it stays where it is unless x or y is given too.',
    ),
  opacity: z.number().min(0).max(1).optional().describe('1 is solid, 0 can’t be seen.'),
  locked: z.boolean().optional(),
  lockX: z
    .boolean()
    .optional()
    .describe(
      'Held so a person can’t drag or nudge it left or right in the editor; false lets it go.',
    ),
  lockY: z.boolean().optional().describe('Held so it can’t be dragged or nudged up or down.'),
  lockTurn: z.boolean().optional().describe('Held so it can’t be turned in the editor.'),
  lockRatio: z
    .boolean()
    .optional()
    .describe(
      'For a box, a circle, a graphic, a chart, a table or a frame: its width and height change together from now on, so it keeps its shape (a table’s words grow and shrink with it). A picture, an icon and a QR code always do.',
    ),
  order: z
    .enum(ORDERS)
    .optional()
    .describe('In front of or behind the other things: front, forward, back, toBack.'),
  lineUp: z
    .enum(PAGE_ALIGNS)
    .optional()
    .describe('Lined up on the page: left, center, right, top, middle or bottom.'),
  background: ColorSaid.optional().describe('A page’s color: for change_page and add_page.'),
  to: z
    .enum(['earlier', 'later'])
    .optional()
    .describe('For move_page: one place earlier or later.'),
  comeIn: z
    .enum([...MOTION_INS, 'none'])
    .optional()
    .describe(
      `How a thing comes in when the design plays (the editor’s Play, and a video of it): ${MOTION_IN_SAID}. ${WORD_MOTIONS.join(', ')} are for words; none takes it off. A picture of the design, a PDF and a print show everything at rest. On change_page: everything on that page comes in this way, one after another from the top down.`,
    ),
  startAt: z
    .number()
    .min(0)
    .max(MOTION_AT_MOST)
    .optional()
    .describe(
      'With comeIn: when it starts coming in, in seconds after its page starts. Left out, at once. Later ones build a page up: a heading at 0, what’s under it at 0.4.',
    ),
  whileShown: z
    .enum([...MOTION_LOOPS, 'none'])
    .optional()
    .describe(
      `What a thing keeps doing for as long as it shows: ${MOTION_LOOPS.map((k) => `${k} (${MOTION_LOOP_SAYS[k]})`).join(', ')}. none takes it off. Use it sparingly: one thing on a page, like a button or a badge.`,
    ),
  goOut: z
    .enum([...MOTION_INS, 'none'])
    .optional()
    .describe(
      'How a thing goes out before its page ends: any way in, played backwards (fade fades out, rise sinks, grow shrinks). none takes it off, and it stays to the end.',
    ),
  pace: z
    .enum(MOTION_PACES)
    .optional()
    .describe(
      'How fast a thing’s motion is: slow, medium or fast. Left out, medium. comeInFor and goOutFor say an exact time instead.',
    ),
  comeInFor: z
    .number()
    .min(0)
    .max(MOTION_FOR_MOST)
    .optional()
    .describe(
      `With comeIn: how long coming in takes, in seconds, from 0.1 to ${MOTION_FOR_MOST}. 0 puts it back to the way’s own time at its pace.`,
    ),
  goOutAt: z
    .number()
    .min(0)
    .max(MOTION_AT_MOST)
    .optional()
    .describe(
      'With goOut: when it starts going out, in seconds after its page starts. It’s gone from then until the page ends. 0 puts it back to the usual: just in time to be gone as the page ends.',
    ),
  goOutFor: z
    .number()
    .min(0)
    .max(MOTION_FOR_MOST)
    .optional()
    .describe(
      `With goOut: how long going out takes, in seconds, from 0.1 to ${MOTION_FOR_MOST}. 0 puts it back to the way’s own time at its pace.`,
    ),
  ramp: z
    .enum([...MOTION_RAMPS, 'own'])
    .optional()
    .describe(
      `With comeIn or goOut: how its speed changes on the way. ${MOTION_RAMPS.map((k) => `${k} (${MOTION_RAMP_SAYS[k]})`).join(', ')}. It means the same going out as coming in. own puts it back to each way’s own, which comes in fast and settles gently.`,
    ),
  seconds: z
    .number()
    .min(PAGE_SECONDS_LEAST)
    .max(PAGE_SECONDS_MOST)
    .optional()
    .describe(
      `For change_page: how long the page shows when the design plays, in seconds. A page that says none shows for ${PAGE_SECONDS}.`,
    ),
  turn: z
    .enum([...PAGE_TURNS, 'none'])
    .optional()
    .describe(
      `For change_page: how the page gives way to the one after it. ${PAGE_TURNS.map((k) => `${k} (${PAGE_TURN_SAYS[k]})`).join(', ')}. none: the next page is simply there.`,
    ),
  volume: z
    .number()
    .min(0)
    .max(100)
    .optional()
    .describe(
      'For change_sound: how loud the design’s sound is, from 0 (silent) to 100 (as loud as the file is).',
    ),
  soundFrom: z
    .number()
    .min(0)
    .max(SOUND_SECONDS_MOST)
    .optional()
    .describe(
      'For change_sound: where in the sound it starts, in seconds from the sound’s own start. 0 is its beginning.',
    ),
  soundTo: z
    .number()
    .min(0)
    .max(SOUND_SECONDS_MOST)
    .optional()
    .describe(
      'For change_sound: where in the sound it stops, in seconds from the sound’s own start. 0 puts it back to the sound’s own end.',
    ),
  soundAt: z
    .number()
    .min(0)
    .max(SOUND_AT_MOST)
    .optional()
    .describe(
      'For change_sound: when in the design the sound starts, in seconds from the design’s start. 0 is with the design.',
    ),
  fadeOut: z
    .boolean()
    .optional()
    .describe(
      'For change_sound: true, the sound fades out as it’s last heard (over a second where it’s cut short, unless fadeOutSeconds says how long); false, it stops dead.',
    ),
  fadeInSeconds: z
    .number()
    .min(0)
    .max(SOUND_FADE_MOST)
    .optional()
    .describe(
      'For change_sound: how long the sound takes to fade in as it starts, in seconds. 0 is no fade in.',
    ),
  fadeOutSeconds: z
    .number()
    .min(0)
    .max(SOUND_FADE_MOST)
    .optional()
    .describe(
      'For change_sound: how long the sound takes to fade out as it’s last heard, in seconds. 0 is no fade out, the same as fadeOut false.',
    ),
  playAgain: z
    .boolean()
    .optional()
    .describe(
      'For change_sound: true, a sound shorter than the design starts again when it runs out; false, it plays once and then there’s quiet.',
    ),
  bpm: z
    .number()
    .min(0)
    .max(BEAT_BPM_MOST)
    .optional()
    .describe(
      `For change_sound: the sound’s beat, in beats a minute, from ${BEAT_BPM_LEAST} to ${BEAT_BPM_MOST}, as the person tells you (you can’t hear the sound). It only marks the beat on the editor’s timeline, for a person to line things up with: nothing about how the sound is heard changes. 0 takes the beat off.`,
    ),
  firstBeat: z
    .number()
    .min(0)
    .max(SOUND_SECONDS_MOST)
    .optional()
    .describe(
      'For change_sound: where the sound’s first beat falls, in seconds from the sound’s own start. For a sound that has a beat, or with bpm in the same step.',
    ),
  clipOf: z
    .string()
    .trim()
    .max(40)
    .optional()
    .describe(
      'The id of a video clip already on this design (a thing that says `is: video`). For add_clip, the same clip goes on the page named as well, whole, with no second file; for add_frame, or change on a frame, it goes in the frame. A page that shows for less time than the clip is made as long as it.',
    ),
  clip: DesignClip.optional().describe(
    'A free video that design_bring_in_free_media brought into this design: its `clip`, exactly as it answered it. For add_clip, it goes on the page named; for add_frame, or change on a frame, it goes in the frame. A page that shows for less time than the clip is made as long as it.',
  ),
  sound: DesignSound.optional().describe(
    'For add_sound: a free song that design_bring_in_free_media brought into this design: its `sound`, exactly as it answered it. It plays under the whole design from the start, in place of any sound the design had; change_sound in a later step says how it’s played.',
  ),
  clipFrom: z
    .number()
    .min(0)
    .max(CLIP_SECONDS_MOST)
    .optional()
    .describe(
      'For change on a video clip (`is: video`), or add_clip: where in the clip it starts playing, in seconds from the clip’s own start. 0 is its beginning.',
    ),
  clipTo: z
    .number()
    .min(0)
    .max(CLIP_SECONDS_MOST)
    .optional()
    .describe(
      'For change on a video clip: where in the clip it stops, in seconds from the clip’s own start. 0 puts it back to the clip’s own end. A clip starts with its page, so to see all of the part that plays, make the page show for as long (change_page, seconds).',
    ),
  clipAgain: z
    .boolean()
    .optional()
    .describe(
      'For change on a video clip: true, a clip that runs out before its page does starts again; false, it holds its last picture until the page ends.',
    ),
});
export type DesignStep = z.infer<typeof DesignStep>;

export const DesignChangeInput = z.object({
  workspaceId: uuid,
  designId: uuid,
  steps: z
    .array(DesignStep)
    .min(1, { error: 'Say what to change.' })
    .max(DESIGN_STEPS_MOST, {
      error: `One change holds up to ${DESIGN_STEPS_MOST} steps. Make it in two.`,
    })
    .describe('What to do, in order. All of it is done, or none of it.'),
});
export type DesignChangeInput = z.infer<typeof DesignChangeInput>;

export const DesignChangeOutput = DesignMadeOutput.extend({
  revision: z.int(),
  savedAt: z.string(),
  pages: z.int(),
  /** What each step did, in order, a line each. */
  said: z.array(z.string()),
  /** What the steps put on the design: the step, the new thing's id (null for a page), and its page. */
  added: z.array(z.object({ step: z.int(), thingId: z.string().nullable(), page: z.int() })),
});
export type DesignChangeOutput = z.infer<typeof DesignChangeOutput>;
