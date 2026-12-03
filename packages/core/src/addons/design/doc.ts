/**
 * What a design is made of (docs/designstudio.md, "A design's drawing"): its pages, and on each the things someone
 * put there, bottom to top. Words, pictures and shapes; each with where it sits on the page, how far it's turned and
 * how see-through it is. Browser-safe and pure: the editor draws from it, `design.design.save` checks every save
 * against it, and nothing else decides what a design can hold.
 *
 * Everything is measured in the page's own units (./sizes.ts), from its top left corner. A thing turns about its own
 * top left corner, as the drawing engine does it. A picture is one from Your pictures or the brand kit's logo, kept
 * as where its copy is and its size, so it still shows if it's later taken out of the library; or a free stock photo,
 * kept as its address at the photo library (./photos.ts), which asks that it's shown from there.
 *
 * Part 5 added icons, QR codes, a picture's crop and frame, word effects and groups; part 10 a thing held one way
 * (`lockX`, `lockY`, `lockTurn`) and a shape that keeps its shape (`lockRatio`). Each is something a thing may carry
 * and an older drawing simply lacks, so the drawing's shape (`v`) is the same. Part 11 added the drawn shapes
 * (./shapes.ts): more values a shape's `shape` may hold, which no older drawing has. Part 13 added eight word
 * effects the same way: more values an effect's `kind` may hold. Part 13b added curved and wavy words (`curve`, or
 * `wave` and `waves`, on a box of words: ./curve.ts), which an older drawing lacks too. Part 14 added graphics
 * (./graphics.ts): one more kind of thing a page may hold, which no older drawing has. Part 14b added frames
 * (./frames.ts): a shape may be `forPicture`, a picture may be `inFrame`, and a picture may be cut to any drawn
 * shape. An older drawing has none of them. Part 15 added charts (./charts.ts): another kind of thing. Part 16 added
 * motion (./motion.ts): how a thing moves when the design plays (`motion`), how long a page shows (`seconds`) and how
 * it gives way to the next (`turn`). An older drawing has none, and plays as a row of still pages. Part 16c added a
 * sound (./sound.ts): one under the whole design (`sound`), heard when it plays, which an older drawing lacks too.
 * Part 19 added video clips (./clips.ts): one more place a picture may be from (`clip`), which no older drawing has.
 * Part 22 added 3D (./threed.ts): a shape or a box of words may carry `threeD`, which an older drawing lacks too.
 */
import { z } from 'zod';
import { FORM_DEFAULT_FONT, FORM_FONTS, isFontName } from '../../look/fonts';
import { LOOK_LOGO_PATH } from '../../look/look';
import { PICTURE_PATH } from '../../look/pictures';
import {
  CHART_DOTS_MOST,
  CHART_KINDS,
  CHART_NAMES,
  CHART_NUMBER_MOST,
  CHART_POINTS_MOST,
  CHART_UNIT_MOST,
  ChartPoint,
  isOneNumber,
} from './charts';
import { DesignClip } from './clips';
import { designGraphicName, isDesignGraphic } from './graphics';
import { designIconName, isDesignIcon } from './icons';
import { Motion, PAGE_SECONDS_LEAST, PAGE_SECONDS_MOST, PAGE_TURNS } from './motion';
import { STOCK_PHOTO_BY_LINK, STOCK_PHOTO_ID, STOCK_PHOTO_URL } from './photos';
import { DRAWN_SHAPE_KEYS, DRAWN_SHAPES, type DrawnShapeKey } from './shapes';
import { DESIGN_UNITS, designSizeOf, ownSizeProblem, sameMeasure } from './sizes';
import { THREE_D_NEW, THREE_D_TURN_MOST } from './threed';
import { DesignSound } from './sound';
import {
  TABLE_ALIGNS,
  TABLE_CELL_MOST,
  TABLE_COLS_MOST,
  TABLE_HEADERS,
  TABLE_LINES,
  TABLE_ROWS_MOST,
  TABLE_SIZE_LEAST,
  TABLE_SIZE_MOST,
} from './drawn-tables';

/** The most a design holds, so one always opens quickly and saves in one go. */
export const DESIGN_LIMITS = {
  /** Pages in a design: both sides of a card, a carousel's slides, a newsletter's pages. Each may be its own size. */
  pages: 12,
  /** Earlier versions kept of one design; the oldest goes as a new one is kept. */
  versions: 30,
  /** Things on a page. */
  layers: 200,
  /** Letters in one box of words. */
  text: 2000,
  /** Letters in a design's name. */
  name: 120,
  /** A design's drawing as it's kept, in bytes. */
  docBytes: 300_000,
  /** Its small picture for the Designs page, as it's kept, in letters. */
  previewChars: 150_000,
} as const;

/** Why a design's drawing was kept as an earlier version: a sitting ended, or an earlier one was about to replace it. */
export const DESIGN_VERSION_WHYS = ['sitting', 'restore'] as const;
export type DesignVersionWhy = (typeof DESIGN_VERSION_WHYS)[number];

/** The files a design can be put on a customer or a record as: every page as one PDF, or its first page as a PNG. */
export const DESIGN_FILE_KINDS = ['pdf', 'png'] as const;
export type DesignFileKind = (typeof DESIGN_FILE_KINDS)[number];

/**
 * How a design made from words is laid out (./compose.ts): a band of the brand color with the headline on it, a white
 * page with the brand color as an accent, or the whole page in a deep shade of the brand color. Said to the
 * Assistant: never renamed.
 */
export const DESIGN_LOOKS = ['band', 'clean', 'bold'] as const;
export type DesignLook = (typeof DESIGN_LOOKS)[number];

/** The most a design made from words takes, so a page is never asked to hold more than it can. */
export const MAKE_LIMITS = {
  pages: 12,
  kicker: 60,
  headline: 140,
  sub: 400,
  points: 6,
  point: 160,
  offer: 40,
  action: 50,
} as const;

/** The most steps one change to a drawing holds (./steps.ts). */
export const DESIGN_STEPS_MOST = 40;

/** The longest side of a design's small picture, in pixels. */
export const PREVIEW_SIDE = 480;

const HEX = /^#[0-9a-f]{6}$/;
/** A colour as the drawing keeps it: "#e2572b". */
export const DesignColor = z
  .string()
  .regex(HEX, { error: 'Pick a color like #2d69d8.' })
  .describe('A color as six hex digits, lower case, like #2d69d8.');
export const isDesignColor = (v: unknown): v is string => typeof v === 'string' && HEX.test(v);

/** Tidies a colour someone typed ("E2572B", "#E2572B", "#e53"): null when it isn't one. */
export function designColorOf(typed: string): string | null {
  const t = typed.trim().toLowerCase().replace(/^#/, '');
  if (/^[0-9a-f]{6}$/.test(t)) return `#${t}`;
  if (/^[0-9a-f]{3}$/.test(t)) return `#${[...t].map((c) => c + c).join('')}`;
  return null;
}

/**
 * What a color can follow in the brand kit (./brand.ts): the brand color itself, a pale tint or a deep shade of it,
 * the brand color deepened until it reads as words on white, and what reads on top of the brand color or its deep
 * shade. A color that follows one is kept as it last came out, and comes out again whenever the brand color changes.
 */
export const BRAND_COLOR_ROLES = ['brand', 'soft', 'deep', 'text', 'onBrand', 'onDeep'] as const;
export type BrandColorRole = (typeof BRAND_COLOR_ROLES)[number];
/** Set on a color that follows the brand kit; left out on one a person picked. */
const ColorFrom = z.enum(BRAND_COLOR_ROLES).optional();
/** Set on a logo that follows the brand kit's. */
const FromBrand = z.literal('brand').optional();
/**
 * Which of the brand kit's fonts words can follow: its font, or its heading font (the kit's font too, while the kit
 * has no heading font of its own).
 */
export const BRAND_FONT_ROLES = ['brand', 'heading'] as const;
export type BrandFontRole = (typeof BRAND_FONT_ROLES)[number];
/** Set on a font that follows the brand kit's; left out on one a person picked. */
const FontFrom = z.enum(BRAND_FONT_ROLES).optional();

const coord = z.number().min(-20_000).max(20_000);
const length = z.number().min(1).max(20_000);
const LayerId = z.string().regex(/^[a-z0-9]{8,20}$/);

/** A new thing's id: unique in its design, and short, since a drawing holds many. */
export function newLayerId(): string {
  const letters = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let id = '';
  for (let i = 0; i < 12; i++) id += letters[Math.floor(Math.random() * letters.length)];
  return id;
}

const base = {
  id: LayerId,
  x: coord,
  y: coord,
  /** Degrees clockwise, about its own top left corner. */
  rotation: z.number().min(-360).max(360).default(0),
  /** 1 is solid, 0 can't be seen. */
  opacity: z.number().min(0).max(1).default(1),
  /** Locked: it can't be picked on the page, only from Layers, so it isn't moved by mistake. */
  locked: z.boolean().default(false),
  /** Set on things grouped together: they share one, and are picked, moved and resized as one. */
  group: LayerId.optional(),
  /**
   * Held one way while the rest stays free: it can't be dragged or nudged left or right (`lockX`), or up or down
   * (`lockY`), or turned (`lockTurn`). Left out: free. Its size can still change, and so can what's typed for it.
   */
  lockX: z.boolean().optional(),
  lockY: z.boolean().optional(),
  lockTurn: z.boolean().optional(),
  /** How it moves when the design plays (./motion.ts). Left out: it's simply there. A picture of the design shows it at rest. */
  motion: Motion.optional(),
};

/**
 * A shape or words in 3D (./threed.ts): given depth, turned and tipped so a side of it shows, with a soft shadow
 * under it. Its depth is a share of its own size, so it looks the same on a business card and a banner.
 */
export const ThreeD = z.object({
  /** How deep it is: 0 is thin, 1 as deep as it goes. */
  depth: z.number().min(0).max(1).default(THREE_D_NEW.depth),
  /** Degrees its face is turned: above 0 to the right, so its left side shows; below 0 to the left. */
  turn: z.number().min(-THREE_D_TURN_MOST).max(THREE_D_TURN_MOST).default(THREE_D_NEW.turn),
  /** Degrees its face is tipped: above 0 up, so its underside shows; below 0 down. */
  tilt: z.number().min(-THREE_D_TURN_MOST).max(THREE_D_TURN_MOST).default(THREE_D_NEW.tilt),
  /**
   * Its sides' color, kept as picked: it doesn't follow the brand kit. Left out: its own color, darker, which
   * changes with it.
   */
  color: DesignColor.optional(),
  /** The soft shadow under it: 0 is none, 1 a lot. */
  shadow: z.number().min(0).max(1).default(THREE_D_NEW.shadow),
});
export type ThreeD = z.infer<typeof ThreeD>;

export const TEXT_WEIGHTS = [400, 500, 600, 700] as const;
export type TextWeight = (typeof TEXT_WEIGHTS)[number];
export const TEXT_WEIGHT_NAMES: Readonly<Record<TextWeight, string>> = {
  400: 'Regular',
  500: 'Medium',
  600: 'Semi bold',
  700: 'Bold',
};
export const TEXT_ALIGNS = ['left', 'center', 'right'] as const;
export type TextAlign = (typeof TEXT_ALIGNS)[number];

/**
 * What can be done to words beyond their color (docs/designstudio.md, "Word effects"). One at a time.
 *
 * - `shadow`, `glow`, `outline`, `highlight` (a band of color behind each line): in the effect's own color.
 * - `hollow`: the letters' outline alone, in the words' own color.
 * - `soft`: a wide soft shadow straight below, as if the words stood off the page.
 * - `solid`: a shadow with a hard edge, down and to the right.
 * - `block`: the letters with depth, like blocks seen from a little above.
 * - `trail`: three fainter copies trailing off behind.
 * - `split`: a copy in the effect's color to the left and one in its opposite to the right, behind the letters.
 * - `neon`: the letters pale and glowing in the words' own color, like a lit tube.
 * - `sticker`: a thick edge all round, and a little shadow under it.
 * - `shifted`: the letters' outline in the words' own color, with their fill in the effect's color a step away.
 *
 * A key is kept in drawings and said to the Assistant: never rename or reuse one.
 */
export const TEXT_EFFECTS = [
  'shadow',
  'glow',
  'outline',
  'hollow',
  'highlight',
  'soft',
  'solid',
  'block',
  'trail',
  'split',
  'neon',
  'sticker',
  'shifted',
] as const;
export type TextEffectKind = (typeof TEXT_EFFECTS)[number];

export const TextEffect = z.object({
  kind: z.enum(TEXT_EFFECTS),
  /** The effect's own color. Hollow and neon letters are in the words' own, so it isn't read there. */
  color: DesignColor,
  colorFrom: ColorFrom,
  /** How much of it: 0 is barely there, 1 is a lot. */
  amount: z.number().min(0).max(1).default(0.5),
});
export type TextEffect = z.infer<typeof TextEffect>;

/** A box of words: as wide as it's set, and as tall as its words need. Bent, as tall as its arc. */
export const TextLayer = z.object({
  ...base,
  kind: z.literal('text'),
  width: length,
  text: z.string().max(DESIGN_LIMITS.text),
  /** A Google font's name: one of the brand kit's fonts. */
  font: z.string().refine(isFontName, { error: 'Pick a font from the list.' }),
  /** Set while the words are in the brand kit's font, or its heading font, whichever that is now. */
  fontFrom: FontFrom,
  size: z.number().min(4).max(2000),
  weight: z.literal([400, 500, 600, 700]),
  italic: z.boolean().default(false),
  underline: z.boolean().default(false),
  align: z.enum(TEXT_ALIGNS).default('left'),
  color: DesignColor,
  colorFrom: ColorFrom,
  /** Line height, as a multiple of the size. */
  lineHeight: z.number().min(0.7).max(3).default(1.2),
  /** Space between letters, as a share of the size (0.05 is a little airy). */
  spacing: z.number().min(-0.2).max(1).default(0),
  /** Left out: plain words. */
  effect: TextEffect.optional(),
  /**
   * How far the words bend (./curve.ts): above 0 they arch, below 0 they dip, and at 1 or -1 a full line goes all
   * the way round. Left out: straight. The box's `width` is then the width of the arc's frame on the page.
   */
  curve: z.number().min(-1).max(1).optional(),
  /**
   * How wavy the words are (./curve.ts): above 0 the first wave rises, below 0 it falls, and at 1 or -1 the waves
   * are as high as they go. Left out: not wavy. Words that curve aren't wavy as well: `curve` wins.
   */
  wave: z.number().min(-1).max(1).optional(),
  /** How many waves cross a wavy box, 1 to 8. Left out: two. */
  waves: z.number().int().min(1).max(8).optional(),
  /** Left out: flat. Words in 3D show without an effect: where a box says both, this wins. */
  threeD: ThreeD.optional(),
});
export type TextLayer = z.infer<typeof TextLayer>;

/**
 * A picture a design holds: one from Your pictures, the brand kit's logo, a free stock photo (./photos.ts), or a
 * video clip (./clips.ts), which is a picture that moves when the design plays.
 */
export const DesignPicture = z.discriminatedUnion('from', [
  z.object({
    from: z.literal('pictures'),
    path: z.string().regex(PICTURE_PATH, { error: 'Pick a picture from Your pictures.' }),
    width: z.int().min(1).max(10_000),
    height: z.int().min(1).max(10_000),
  }),
  z.object({
    from: z.literal('logo'),
    path: z.string().regex(LOOK_LOGO_PATH, { error: 'Pick the logo from your brand kit.' }),
    width: z.int().min(1).max(4000),
    height: z.int().min(1).max(4000),
  }),
  z.object({
    from: z.literal('stock'),
    /** What the library knows it by: how the library is told it was chosen. */
    id: z.string().regex(STOCK_PHOTO_ID, { error: 'Pick a photo from the free photos.' }),
    /** The photo at the library: its address there, which is where it's shown from, and never a copy of ours. */
    url: z.string().max(600).regex(STOCK_PHOTO_URL, { error: 'Pick a photo from the free photos.' }),
    width: z.int().min(1).max(20_000),
    height: z.int().min(1).max(20_000),
    /** Who took it, and their page at the library: said wherever the photo is offered or picked. */
    by: z.string().trim().min(1).max(120),
    byLink: z.string().max(300).regex(STOCK_PHOTO_BY_LINK, { error: 'That isn’t a photographer’s page.' }),
  }),
  DesignClip,
]);
export type DesignPicture = z.infer<typeof DesignPicture>;

const share = z.number().min(0).max(1);
/**
 * The part of a picture that shows in its box: a box inside the picture, in shares of the picture's own width and
 * height from its top left corner. `{ x: 0.25, y: 0, width: 0.5, height: 1 }` is the middle half.
 */
export const PictureCrop = z
  .object({ x: share, y: share, width: share.min(0.01), height: share.min(0.01) })
  .refine((c) => c.x + c.width <= 1.0001 && c.y + c.height <= 1.0001, {
    error: 'A crop stays inside its picture.',
  });
export type PictureCrop = z.infer<typeof PictureCrop>;

/**
 * The shape a picture is cut to: its own box (with rounded corners, if set), a circle or oval as big as the box, or a
 * drawn shape (./shapes.ts) stretched to it: a star, a heart, a hexagon.
 */
export const PICTURE_FRAMES = ['box', 'oval', ...DRAWN_SHAPE_KEYS] as const;
export type PictureFrame = (typeof PICTURE_FRAMES)[number];

/**
 * A picture on the page: the part of it that shows (all of it, unless cropped) stretched to its box, which keeps that
 * part's own shape as it's resized.
 */
export const ImageLayer = z.object({
  ...base,
  kind: z.literal('image'),
  width: length,
  height: length,
  picture: DesignPicture,
  /** Set on the brand kit's logo while it follows the kit: a new logo there takes its place here. */
  pictureFrom: FromBrand,
  /** Rounded corners, in the page's units. */
  radius: z.number().min(0).max(10_000).default(0),
  /** Left out: the whole picture shows. */
  crop: PictureCrop.optional(),
  /** Left out: its own box. */
  frame: z.enum(PICTURE_FRAMES).optional(),
  /**
   * Set on a picture in a frame (./frames.ts): its box is the frame's, any shape the frame is made, and as much of
   * the part that shows as fits fills it. Left out: its box is the shape of the part that shows.
   */
  inFrame: z.boolean().optional(),
  /** For a picture in a frame: its width and height change together. Any other picture always keeps its shape. */
  lockRatio: z.boolean().optional(),
});
export type ImageLayer = z.infer<typeof ImageLayer>;

/** A box, a circle or oval, a line, and the drawn shapes (./shapes.ts): a triangle, a star, an arrow and the rest. */
export const SHAPES = ['rect', 'ellipse', 'line', ...DRAWN_SHAPE_KEYS] as const;
export type ShapeKind = (typeof SHAPES)[number];

/** What each shape is called, in Layers and to a screen reader. */
export const SHAPE_NAMES: Readonly<Record<ShapeKind, string>> = {
  rect: 'Box',
  ellipse: 'Circle',
  line: 'Line',
  ...(Object.fromEntries(DRAWN_SHAPES.map((s) => [s.key, s.name])) as Record<
    DrawnShapeKey,
    string
  >),
};

/**
 * A shape: a box, a circle or oval, a line, or a drawn shape stretched to its box. A line runs from its corner along
 * its width, as thick as its `strokeWidth`; its height isn't used.
 */
export const ShapeLayer = z.object({
  ...base,
  kind: z.literal('shape'),
  shape: z.enum(SHAPES),
  width: length,
  height: length,
  /** What it's filled with; null for an outline only. */
  fill: DesignColor.nullable(),
  fillFrom: ColorFrom,
  /** Its outline (a line's own color); null for none. */
  stroke: DesignColor.nullable().default(null),
  strokeFrom: ColorFrom,
  strokeWidth: z.number().min(0).max(400).default(0),
  /** A box's rounded corners, in the page's units. */
  radius: z.number().min(0).max(10_000).default(0),
  /** Set to keep its width and height in step: it grows and shrinks without changing shape. Left out: either alone. */
  lockRatio: z.boolean().optional(),
  /** Set on an empty frame (./frames.ts): a shape that waits for a picture, and becomes one cut to it. */
  forPicture: z.boolean().optional(),
  /** Left out: flat. A line and an empty frame are never 3D: on them it isn't read. */
  threeD: ThreeD.optional(),
});
export type ShapeLayer = z.infer<typeof ShapeLayer>;

/** An icon: one of the set's line drawings (./icons.ts), in one color, stretched to its box. */
export const IconLayer = z.object({
  ...base,
  kind: z.literal('icon'),
  icon: z.string().refine(isDesignIcon, { error: 'Pick an icon from the list.' }),
  width: length,
  height: length,
  color: DesignColor,
  colorFrom: ColorFrom,
});
export type IconLayer = z.infer<typeof IconLayer>;

/**
 * A graphic: one of our own small drawings (./graphics.ts), in up to three colors, stretched to its box. A seal, a
 * ribbon, a wavy line, a blob, a hand-drawn arrow.
 */
export const GraphicLayer = z.object({
  ...base,
  kind: z.literal('graphic'),
  graphic: z.string().refine(isDesignGraphic, { error: 'Pick a graphic from the list.' }),
  width: length,
  height: length,
  /** Its main color. */
  color: DesignColor,
  colorFrom: ColorFrom,
  /** Its second and third colors, for a graphic that has them. Left out: the ones the graphic starts in. */
  color2: DesignColor.optional(),
  color3: DesignColor.optional(),
  /** Set to keep its width and height in step. Left out: either alone, so a ribbon can be made longer. */
  lockRatio: z.boolean().optional(),
});
export type GraphicLayer = z.infer<typeof GraphicLayer>;

/**
 * A chart (./charts.ts): a few names and numbers drawn as columns, bars, a line, a pie and the rest, or one number
 * drawn as a bar, a ring or a row of dots that's part full. Laid out in its box as it's drawn, so it fits any shape
 * it's made. Its names and numbers are in `ink` and in its own font.
 */
export const ChartLayer = z
  .object({
    ...base,
    kind: z.literal('chart'),
    chart: z.enum(CHART_KINDS),
    /** Its names and numbers, in the order they're drawn. A one-number chart reads the first. */
    data: z
      .array(ChartPoint)
      .min(1, { error: 'A chart needs at least one number.' })
      .max(CHART_POINTS_MOST, {
        error: `A chart holds up to ${CHART_POINTS_MOST} numbers. Take some out, or make a second chart.`,
      }),
    /** What a one-number chart's number is out of. Left out: 100, shown as a percent; ten for dots. */
    of: z.number().gt(0).max(CHART_NUMBER_MOST).optional(),
    width: length,
    height: length,
    /** Its main color. */
    color: DesignColor,
    colorFrom: ColorFrom,
    /** Set to give each column, bar, slice or step a color of its own, from our set. Left out: the one color. */
    many: z.boolean().optional(),
    /** The color of its names and numbers. */
    ink: DesignColor,
    /** A Google font's name, as for words. */
    font: z.string().refine(isFontName, { error: 'Pick a font from the list.' }),
    fontFrom: FontFrom,
    /** Whether its names show, and its numbers. */
    names: z.boolean().default(true),
    numbers: z.boolean().default(true),
    /** Written before and after each number: "$" and "%". */
    before: z.string().max(CHART_UNIT_MOST).optional(),
    after: z.string().max(CHART_UNIT_MOST).optional(),
    /** Its words' size, as a multiple of the size the chart picks for its box. Left out: 1. */
    scale: z.number().min(0.5).max(2).optional(),
    /** Set to keep its width and height in step. Left out: either alone. */
    lockRatio: z.boolean().optional(),
  })
  .refine(
    (l) => l.chart !== 'dots' || !l.of || (Number.isInteger(l.of) && l.of <= CHART_DOTS_MOST),
    { error: `Dots count out of a whole number, up to ${CHART_DOTS_MOST}.`, path: ['of'] },
  )
  .refine((l) => !isOneNumber(l.chart) || l.data.length === 1, {
    error: 'A bar, a ring or dots that are part full show one number.',
    path: ['data'],
  });
export type ChartLayer = z.infer<typeof ChartLayer>;

/**
 * A table (./drawn-tables.ts): rows and columns of words, for a price list, opening hours or a schedule. Laid out as
 * it's drawn: columns as wide as their words need, rows as tall as their lines. Its words are in `ink`, in its own
 * font and at its own `size`; `color` is its heading's band and its stripes.
 */
export const TableLayer = z
  .object({
    ...base,
    kind: z.literal('table'),
    /** Its words: rows of cells, every row as long as the first. */
    cells: z
      .array(
        z
          .array(
            z
              .string()
              .max(TABLE_CELL_MOST, { error: `Keep a cell under ${TABLE_CELL_MOST} letters.` }),
          )
          .min(1)
          .max(TABLE_COLS_MOST, {
            error: `A table holds up to ${TABLE_COLS_MOST} columns. Take some out, or make a second table.`,
          }),
      )
      .min(1, { error: 'A table needs at least one row.' })
      .max(TABLE_ROWS_MOST, {
        error: `A table holds up to ${TABLE_ROWS_MOST} rows. Take some out, or make a second table.`,
      }),
    width: length,
    /** The least it's tall: it's as tall as its words need when that's more, so none are ever cut off. */
    height: length,
    /** Its first row: like the rest, in bold over a line, or on a band of its color. */
    header: z.enum(TABLE_HEADERS).default('bold'),
    /** Set to put its first column in bold. */
    side: z.boolean().optional(),
    /** Set to put every other row on a pale band of its color. */
    stripes: z.boolean().optional(),
    lines: z.enum(TABLE_LINES).default('rows'),
    /** Its color: the heading's band and the stripes. */
    color: DesignColor,
    colorFrom: ColorFrom,
    /** The color of its words and lines. */
    ink: DesignColor,
    /** A Google font's name, as for words. */
    font: z.string().refine(isFontName, { error: 'Pick a font from the list.' }),
    fontFrom: FontFrom,
    /** Where each column's words sit. A column left out sits left. */
    aligns: z.array(z.enum(TABLE_ALIGNS)).max(TABLE_COLS_MOST).optional(),
    /** The size of its words, in the page's units: a box of words' own limits. */
    size: z.number().min(TABLE_SIZE_LEAST).max(TABLE_SIZE_MOST),
    /** Set to resize it only from a corner, words and all. Left out: a side stretches it too. */
    lockRatio: z.boolean().optional(),
  })
  .refine((l) => l.cells.every((row) => row.length === l.cells[0]!.length), {
    error: 'Every row of a table has the same number of cells.',
    path: ['cells'],
  });
export type TableLayer = z.infer<typeof TableLayer>;

/** The longest link a QR code holds here: a longer one makes a code too fine to print small. */
export const QR_LINK_MOST = 300;

/**
 * A QR code for a link: a phone's camera opens it. Square. Its squares are in `color`, on `background` (null leaves
 * the page showing through, which only reads on a pale page).
 */
export const QrLayer = z.object({
  ...base,
  kind: z.literal('qr'),
  link: z
    .string()
    .trim()
    .min(1, { error: 'A QR code needs a link to open.' })
    .max(QR_LINK_MOST, { error: `Keep a QR code’s link under ${QR_LINK_MOST} letters.` }),
  width: length,
  height: length,
  color: DesignColor,
  colorFrom: ColorFrom,
  background: DesignColor.nullable().default('#ffffff'),
});
export type QrLayer = z.infer<typeof QrLayer>;

export const DesignLayer = z.discriminatedUnion('kind', [
  TextLayer,
  ImageLayer,
  ShapeLayer,
  IconLayer,
  QrLayer,
  GraphicLayer,
  ChartLayer,
  TableLayer,
]);
export type DesignLayer = z.infer<typeof DesignLayer>;
export type DesignLayerKind = DesignLayer['kind'];

/** Whether a thing can be 3D: words, and any shape but a line or an empty frame. */
export const takesThreeD = (l: DesignLayer): l is TextLayer | ShapeLayer =>
  l.kind === 'text' || (l.kind === 'shape' && l.shape !== 'line' && !l.forPicture);

/** A thing's 3D as it's drawn: none on a thing that can't be 3D, whatever it carries. */
export const threeDOf = (l: DesignLayer): ThreeD | undefined =>
  takesThreeD(l) ? l.threeD : undefined;

/**
 * What a thing's depth is a share of (./threed.ts), and the color its sides are a darker one of: its words' size
 * and color, or a shape's shorter side and its fill (its outline, with no fill).
 */
export const threeDBase = (l: TextLayer | ShapeLayer): { base: number; own: string } =>
  l.kind === 'text'
    ? { base: l.size, own: l.color }
    : { base: Math.min(l.width, l.height), own: l.fill ?? l.stroke ?? '#000000' };

/**
 * A page's own size (docs/designstudio.md, "Pages of different sizes"): a ready one by its key, or one typed in,
 * measured the way a design's is. The names are kept in every drawing that says one, so they never change.
 */
export const PageOwnSize = z
  .object({
    /** The ready size it is; null for a size typed in. */
    sizeKey: z.string().max(40).nullable(),
    unit: z.enum(DESIGN_UNITS),
    width: z.number().positive(),
    height: z.number().positive(),
  })
  .superRefine((size, ctx) => {
    const problem = ownSizeProblem(size);
    if (problem) ctx.addIssue({ code: 'custom', message: problem });
    if (size.sizeKey === null) return;
    const ready = designSizeOf(size.sizeKey);
    if (!ready || !sameMeasure(ready, size))
      ctx.addIssue({ code: 'custom', message: 'A page’s size isn’t the ready size it names.' });
  });
export type PageOwnSize = z.infer<typeof PageOwnSize>;

export const DesignPage = z.object({
  id: LayerId,
  /**
   * The page's own size. Left out, it's the design's: every page of a drawing kept before pages had sizes, and of one
   * whose pages have never been made different.
   */
  size: PageOwnSize.optional(),
  /** The paper's own color. */
  background: DesignColor.default('#ffffff'),
  backgroundFrom: ColorFrom,
  /** How long it shows when the design plays, in seconds. Left out: `PAGE_SECONDS`. */
  seconds: z.number().min(PAGE_SECONDS_LEAST).max(PAGE_SECONDS_MOST).optional(),
  /** How it gives way to the page after it when the design plays. Left out: the next page is simply there. */
  turn: z.enum(PAGE_TURNS).optional(),
  /** Bottom to top: the last is in front. */
  layers: z.array(DesignLayer).max(DESIGN_LIMITS.layers, {
    error: `A page holds up to ${DESIGN_LIMITS.layers} things. Remove some to add more.`,
  }),
});
export type DesignPage = z.infer<typeof DesignPage>;

export const DesignDoc = z
  .object({
    /** The shape this drawing is in. One more whenever the shape changes, with a step that brings old ones up. */
    v: z.literal(1),
    pages: z
      .array(DesignPage)
      .min(1)
      .max(DESIGN_LIMITS.pages, {
        error: `A design holds up to ${DESIGN_LIMITS.pages} pages. Remove one to add another.`,
      }),
    /** The sound heard under the whole design when it plays, and in a video of it. Left out: it plays in silence. */
    sound: DesignSound.optional(),
  })
  .superRefine((doc, ctx) => {
    const seen = new Set<string>();
    for (const page of doc.pages)
      for (const id of [page.id, ...page.layers.map((l) => l.id)]) {
        if (seen.has(id))
          ctx.addIssue({ code: 'custom', message: 'Two things in this design share an id.' });
        seen.add(id);
      }
  });
export type DesignDoc = z.infer<typeof DesignDoc>;

/** A new design's drawing: one blank white page. */
export const blankDoc = (): DesignDoc => ({
  v: 1,
  pages: [{ id: newLayerId(), background: '#ffffff', layers: [] }],
});

// ------------------------------------------------------------------------------------------------ fonts

/** The fonts the editor offers: the brand kit's own list, HandsFreeOS's first. */
export const DESIGN_FONTS: readonly string[] = FORM_FONTS.map((f) => f.name);

/** The font a new box of words starts in: the brand kit's, else HandsFreeOS's own. */
export const startingFont = (kitFont: string | null | undefined): string =>
  kitFont && isFontName(kitFont) ? kitFont : FORM_DEFAULT_FONT;

/**
 * The weights a font really has. One of the list's has what Google gives it; another Google font (one Match my
 * website found for the brand kit) is asked for in regular and bold alone, which every text font has.
 */
export function fontWeightsOf(font: string): readonly TextWeight[] {
  const known = FORM_FONTS.find((f) => f.name.toLowerCase() === font.toLowerCase());
  if (!known) return [400, 700];
  const has = new Set(known.weights.split(';').map(Number));
  return TEXT_WEIGHTS.filter((w) => has.has(w));
}

/** The nearest weight a font has to the one asked for, so switching font never leaves words in one it lacks. */
export function nearestWeight(font: string, weight: number): TextWeight {
  const has = fontWeightsOf(font);
  return has.reduce((best, w) => (Math.abs(w - weight) < Math.abs(best - weight) ? w : best));
}

/** Where the browser gets a design's font from Google, every weight the editor offers for it. */
export function designFontHref(font: string): string {
  const family = font.trim().replace(/ /g, '+');
  return `https://fonts.googleapis.com/css2?family=${family}:wght@${fontWeightsOf(font).join(';')}&display=swap`;
}

// ------------------------------------------------------------------------------------------------ reading one

/** The two weights a chart's words are drawn in, in this font: its regular, and its bold or the nearest it has. */
export const chartWeights = (font: string): [TextWeight, TextWeight] => [
  nearestWeight(font, 400),
  nearestWeight(font, 700),
];

/** Every font and weight a drawing uses, once each: what must be loaded before it's drawn. */
export function fontsIn(doc: DesignDoc): { font: string; weight: TextWeight; italic: boolean }[] {
  const seen = new Map<string, { font: string; weight: TextWeight; italic: boolean }>();
  for (const page of doc.pages)
    for (const l of page.layers) {
      if (l.kind === 'text')
        seen.set(`${l.font}|${l.weight}|${l.italic}`, {
          font: l.font,
          weight: l.weight,
          italic: l.italic,
        });
      // A chart's names are in its font's regular weight, and its numbers in its bold; a table's words the same,
      // with its heading in bold.
      if (l.kind === 'chart' || l.kind === 'table')
        for (const weight of chartWeights(l.font))
          seen.set(`${l.font}|${weight}|false`, { font: l.font, weight, italic: false });
    }
  return [...seen.values()];
}

/** The words written on a design, top thing first, a box to a line: what it's found by, and what the Assistant reads. */
export function wordsIn(doc: DesignDoc): string[] {
  const out: string[] = [];
  for (const page of doc.pages)
    for (const l of [...page.layers].reverse()) {
      if (l.kind === 'text' && l.text.trim()) out.push(l.text.trim().replace(/\s+/g, ' '));
      // A chart is found by its names, all on one line.
      if (l.kind === 'chart') {
        const names = l.data.map((p) => p.label.trim()).filter(Boolean);
        if (names.length) out.push(names.join(', '));
      }
      // A table is found by its words, a row to a line.
      if (l.kind === 'table')
        for (const row of l.cells) {
          const said = row.map((cell) => cell.trim().replace(/\s+/g, ' ')).filter(Boolean);
          if (said.length) out.push(said.join(', '));
        }
    }
  return out;
}

/** Every picture a drawing holds. */
export function picturesIn(doc: DesignDoc): DesignPicture[] {
  return doc.pages.flatMap((p) => p.layers.flatMap((l) => (l.kind === 'image' ? [l.picture] : [])));
}

/** The video clips a drawing holds, once each file. */
export function clipsIn(doc: DesignDoc): DesignClip[] {
  const seen = new Map<string, DesignClip>();
  for (const p of picturesIn(doc)) if (p.from === 'clip' && !seen.has(p.file)) seen.set(p.file, p);
  return [...seen.values()];
}

/** Whether a page holds a video clip: a page that does plays, even when nothing on it moves. */
export const hasClip = (page: DesignPage): boolean =>
  page.layers.some((l) => l.kind === 'image' && l.picture.from === 'clip');

/** The free stock photos a drawing holds, once each. */
export function stockPhotosIn(doc: DesignDoc): Extract<DesignPicture, { from: 'stock' }>[] {
  const seen = new Map<string, Extract<DesignPicture, { from: 'stock' }>>();
  for (const p of picturesIn(doc)) if (p.from === 'stock') seen.set(p.id, p);
  return [...seen.values()];
}

/** What a thing is called in Layers and to a screen reader: its words, or what kind of thing it is. */
export function layerName(layer: DesignLayer): string {
  if (layer.kind === 'text') {
    const words = layer.text.trim().replace(/\s+/g, ' ');
    return words ? (words.length > 40 ? `${words.slice(0, 39)}…` : words) : 'Empty words';
  }
  if (layer.kind === 'image')
    return layer.picture.from === 'logo'
      ? 'Logo'
      : layer.picture.from === 'stock'
        ? 'Photo'
        : layer.picture.from === 'clip'
          ? 'Video clip'
          : 'Picture';
  if (layer.kind === 'icon') return `${designIconName(layer.icon)} icon`;
  if (layer.kind === 'graphic') return designGraphicName(layer.graphic);
  if (layer.kind === 'chart') return CHART_NAMES[layer.chart];
  if (layer.kind === 'table') return 'Table';
  if (layer.kind === 'qr') return 'QR code';
  if (layer.forPicture && layer.shape !== 'line') return 'Empty frame';
  return SHAPE_NAMES[layer.shape];
}

/** Two decimals are plenty for a place on the page, and keep a drawing small. */
export const tidy = (n: number): number => Math.round(n * 100) / 100;
