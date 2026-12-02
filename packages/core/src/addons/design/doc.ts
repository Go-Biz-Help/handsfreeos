/**
 * What a design is made of (docs/designstudio.md, "A design's drawing"): its pages, and on each the things someone
 * put there, bottom to top. Words, pictures and shapes; each with where it sits on the page, how far it's turned and
 * how see-through it is. Browser-safe and pure: the editor draws from it, `design.design.save` checks every save
 * against it, and nothing else decides what a design can hold.
 *
 * Everything is measured in the page's own units (./sizes.ts), from its top left corner. A thing turns about its own
 * top left corner, as the drawing engine does it. A picture is one from Your pictures or the brand kit's logo, kept
 * as where its copy is and its size, so it still shows if it's later taken out of the library.
 */
import { z } from 'zod';
import { FORM_DEFAULT_FONT, FORM_FONTS, isFontName } from '../../look/fonts';
import { LOOK_LOGO_PATH } from '../../look/look';
import { PICTURE_PATH } from '../../look/pictures';

/** The most a design holds, so one always opens quickly and saves in one go. */
export const DESIGN_LIMITS = {
  /** Pages in a design: both sides of a card, a carousel's slides, a newsletter's pages. All the same size. */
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
/** Set on a font, or a logo, that follows the brand kit's. */
const FromBrand = z.literal('brand').optional();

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
};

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

/** A box of words: as wide as it's set, and as tall as its words need. */
export const TextLayer = z.object({
  ...base,
  kind: z.literal('text'),
  width: length,
  text: z.string().max(DESIGN_LIMITS.text),
  /** A Google font's name: one of the brand kit's fonts. */
  font: z.string().refine(isFontName, { error: 'Pick a font from the list.' }),
  /** Set while the words are in the brand kit's font, whichever it is now. */
  fontFrom: FromBrand,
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
});
export type TextLayer = z.infer<typeof TextLayer>;

/** A picture a design holds: one from Your pictures, or the brand kit's logo. */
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
]);
export type DesignPicture = z.infer<typeof DesignPicture>;

/** A picture on the page: stretched to its box, which keeps the picture's own shape as it's resized. */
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
});
export type ImageLayer = z.infer<typeof ImageLayer>;

export const SHAPES = ['rect', 'ellipse', 'line'] as const;
export type ShapeKind = (typeof SHAPES)[number];

/**
 * A shape: a box, a circle or oval, or a line. A line runs from its corner along its width, as thick as its
 * `strokeWidth`; its height isn't used.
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
});
export type ShapeLayer = z.infer<typeof ShapeLayer>;

export const DesignLayer = z.discriminatedUnion('kind', [TextLayer, ImageLayer, ShapeLayer]);
export type DesignLayer = z.infer<typeof DesignLayer>;
export type DesignLayerKind = DesignLayer['kind'];

export const DesignPage = z.object({
  id: LayerId,
  /** The paper's own color. */
  background: DesignColor.default('#ffffff'),
  backgroundFrom: ColorFrom,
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

/** Every font and weight a drawing uses, once each: what must be loaded before it's drawn. */
export function fontsIn(doc: DesignDoc): { font: string; weight: TextWeight; italic: boolean }[] {
  const seen = new Map<string, { font: string; weight: TextWeight; italic: boolean }>();
  for (const page of doc.pages)
    for (const l of page.layers)
      if (l.kind === 'text')
        seen.set(`${l.font}|${l.weight}|${l.italic}`, {
          font: l.font,
          weight: l.weight,
          italic: l.italic,
        });
  return [...seen.values()];
}

/** The words written on a design, top thing first, a box to a line: what it's found by, and what the Assistant reads. */
export function wordsIn(doc: DesignDoc): string[] {
  const out: string[] = [];
  for (const page of doc.pages)
    for (const l of [...page.layers].reverse())
      if (l.kind === 'text' && l.text.trim()) out.push(l.text.trim().replace(/\s+/g, ' '));
  return out;
}

/** Every picture a drawing holds. */
export function picturesIn(doc: DesignDoc): DesignPicture[] {
  return doc.pages.flatMap((p) => p.layers.flatMap((l) => (l.kind === 'image' ? [l.picture] : [])));
}

/** What a thing is called in Layers and to a screen reader: its words, or what kind of thing it is. */
export function layerName(layer: DesignLayer): string {
  if (layer.kind === 'text') {
    const words = layer.text.trim().replace(/\s+/g, ' ');
    return words ? (words.length > 40 ? `${words.slice(0, 39)}…` : words) : 'Empty words';
  }
  if (layer.kind === 'image') return layer.picture.from === 'logo' ? 'Logo' : 'Picture';
  return layer.shape === 'rect' ? 'Box' : layer.shape === 'ellipse' ? 'Circle' : 'Line';
}

/** Two decimals are plenty for a place on the page, and keep a drawing small. */
export const tidy = (n: number): number => Math.round(n * 100) / 100;
