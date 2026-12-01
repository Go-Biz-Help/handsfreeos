/**
 * Putting things on a design's page and changing the drawing (docs/designstudio.md, "The editor"): what a new box of
 * words, picture or shape starts as, a copy of a thing, changing one, removing one, and moving one in front of or
 * behind the others. Browser-safe and pure: every change answers a new drawing and leaves the old one as it was, so
 * undo is the drawing before.
 */
import {
  newLayerId,
  nearestWeight,
  tidy,
  type DesignDoc,
  type DesignLayer,
  type DesignPicture,
  type ImageLayer,
  type ShapeLayer,
  type TextLayer,
  type TextWeight,
} from './doc';
import { newPictureBox, type PageSize } from './layout';

/** The color new words start in, and new shapes when the brand kit has no color. */
export const DESIGN_INK = '#1a1d23';
export const DESIGN_BLUE = '#2d69d8';

/** The colors offered under the brand color, before "Another color". */
export const DESIGN_SWATCHES = [
  '#1a1d23',
  '#ffffff',
  '#6b7280',
  '#d1d5db',
  '#e03131',
  '#f08c00',
  '#f2c200',
  '#2f9e44',
  '#1c7ed6',
  '#7048e8',
  '#d6336c',
] as const;

export const TEXT_STARTERS = ['heading', 'subheading', 'body'] as const;
export type TextStarter = (typeof TEXT_STARTERS)[number];

/** How big each starts, as a share of the page's shorter side, how heavy, and how much of the page it's as wide as. */
const TEXT_START: Readonly<
  Record<TextStarter, { size: number; weight: TextWeight; width: number; lineHeight: number }>
> = {
  heading: { size: 0.085, weight: 700, width: 0.8, lineHeight: 1.1 },
  subheading: { size: 0.048, weight: 600, width: 0.8, lineHeight: 1.2 },
  body: { size: 0.03, weight: 400, width: 0.7, lineHeight: 1.4 },
};

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/**
 * Where the next new thing goes down the page, so several added in a row don't sit exactly on each other: each a
 * little lower than the last, starting again near the top once they'd reach the bottom.
 */
const stagger = (page: PageSize, count: number): number => ((count % 8) * page.height) / 24;

/** A new box of words: sized for the page, centered across it. */
export function newText(
  page: PageSize,
  kind: TextStarter,
  opts: {
    readonly text: string;
    readonly font: string;
    readonly color?: string;
    readonly count?: number;
    /** Whether the words follow the brand kit's font from now on (./brand.ts): `font` is that font as it is today. */
    readonly brandFont?: boolean;
  },
): TextLayer {
  const start = TEXT_START[kind];
  const size = clamp(Math.round(Math.min(page.width, page.height) * start.size), 8, 400);
  const width = Math.round(page.width * start.width);
  return {
    id: newLayerId(),
    kind: 'text',
    x: Math.round((page.width - width) / 2),
    y: tidy(clamp(page.height * 0.3 + stagger(page, opts.count ?? 0), 0, page.height - size)),
    rotation: 0,
    opacity: 1,
    locked: false,
    width,
    text: opts.text,
    font: opts.font,
    ...(opts.brandFont ? { fontFrom: 'brand' as const } : {}),
    size,
    weight: nearestWeight(opts.font, start.weight),
    italic: false,
    underline: false,
    align: 'center',
    color: opts.color ?? DESIGN_INK,
    lineHeight: start.lineHeight,
    spacing: 0,
  };
}

export const SHAPE_STARTERS = ['rect', 'rounded', 'ellipse', 'line'] as const;
export type ShapeStarter = (typeof SHAPE_STARTERS)[number];

/**
 * A new shape in the middle of the page, in the color given. `brand` says that color is the brand kit's, so the shape
 * follows it from now on (./brand.ts).
 */
export function newShape(
  page: PageSize,
  kind: ShapeStarter,
  color: string,
  count = 0,
  brand = false,
): ShapeLayer {
  const short = Math.min(page.width, page.height);
  const base = { id: newLayerId(), kind: 'shape' as const, rotation: 0, opacity: 1, locked: false };
  const down = stagger(page, count) / 2;
  if (kind === 'line') {
    const width = Math.round(page.width * 0.5);
    const thick = Math.max(2, Math.round(short * 0.006));
    return {
      ...base,
      shape: 'line',
      x: Math.round((page.width - width) / 2),
      y: tidy(page.height / 2 + down),
      width,
      height: thick,
      fill: null,
      stroke: color,
      ...(brand ? { strokeFrom: 'brand' as const } : {}),
      strokeWidth: thick,
      radius: 0,
    };
  }
  const side = Math.max(8, Math.round(short * 0.3));
  return {
    ...base,
    shape: kind === 'ellipse' ? 'ellipse' : 'rect',
    x: Math.round((page.width - side) / 2),
    y: tidy((page.height - side) / 2 + down),
    width: side,
    height: side,
    fill: color,
    ...(brand ? { fillFrom: 'brand' as const } : {}),
    stroke: null,
    strokeWidth: 0,
    radius: kind === 'rounded' ? Math.round(side * 0.12) : 0,
  };
}

/**
 * A new picture in the middle of the page, in its own shape: a logo at three tenths of the page, a photo at six. The
 * logo follows the brand kit (./brand.ts): a new one there takes its place here.
 */
export function newImage(page: PageSize, picture: DesignPicture): ImageLayer {
  const box = newPictureBox(picture, page, picture.from === 'logo' ? 0.3 : undefined);
  return {
    id: newLayerId(),
    kind: 'image',
    ...box,
    rotation: 0,
    opacity: 1,
    locked: false,
    picture,
    ...(picture.from === 'logo' ? { pictureFrom: 'brand' as const } : {}),
    radius: 0,
  };
}

/** A copy of a thing, a little down and to the right of it, unlocked. */
export function copyOfLayer(layer: DesignLayer, page: PageSize): DesignLayer {
  const step = Math.max(8, Math.round(Math.min(page.width, page.height) * 0.03));
  return {
    ...layer,
    id: newLayerId(),
    x: tidy(layer.x + step),
    y: tidy(layer.y + step),
    locked: false,
  };
}

// ------------------------------------------------------------------------------------------------ changing the drawing

const onPage = (
  doc: DesignDoc,
  change: (layers: readonly DesignLayer[]) => DesignLayer[],
): DesignDoc => {
  const [first, ...rest] = doc.pages;
  if (!first) return doc;
  return { ...doc, pages: [{ ...first, layers: change(first.layers) }, ...rest] };
};

/** The drawing with a thing put on top of the others. */
export const withLayer = (doc: DesignDoc, layer: DesignLayer): DesignDoc =>
  onPage(doc, (layers) => [...layers, layer]);

/**
 * The drawing with one thing changed. What's given must belong to its kind of thing; something given as undefined is
 * taken off it (a mark that it follows the brand kit, say).
 */
export const withLayerChanged = (
  doc: DesignDoc,
  id: string,
  patch: Readonly<Record<string, unknown>>,
): DesignDoc =>
  onPage(doc, (layers) =>
    layers.map((l) => {
      if (l.id !== id) return l;
      const next: Record<string, unknown> = { ...l, ...patch, id: l.id, kind: l.kind };
      for (const key of Object.keys(patch)) if (patch[key] === undefined) delete next[key];
      return next as DesignLayer;
    }),
  );

/** The drawing without a thing. */
export const withoutLayer = (doc: DesignDoc, id: string): DesignDoc =>
  onPage(doc, (layers) => layers.filter((l) => l.id !== id));

/**
 * The drawing with the page's own color changed. `follows` marks it as the brand kit's color (./brand.ts); any other
 * color stops following.
 */
export const withBackground = (doc: DesignDoc, background: string, follows = false): DesignDoc => {
  const [first, ...rest] = doc.pages;
  if (!first) return doc;
  const { backgroundFrom: _was, ...page } = first;
  return {
    ...doc,
    pages: [
      { ...page, background, ...(follows ? { backgroundFrom: 'brand' as const } : {}) },
      ...rest,
    ],
  };
};

export const ORDERS = ['front', 'forward', 'back', 'toBack'] as const;
export type Order = (typeof ORDERS)[number];

/** The drawing with a thing moved in front of or behind the others: one step, or all the way. */
export const withLayerMoved = (doc: DesignDoc, id: string, how: Order): DesignDoc =>
  onPage(doc, (layers) => {
    const from = layers.findIndex((l) => l.id === id);
    if (from < 0) return [...layers];
    const last = layers.length - 1;
    const to =
      how === 'front'
        ? last
        : how === 'toBack'
          ? 0
          : how === 'forward'
            ? Math.min(last, from + 1)
            : Math.max(0, from - 1);
    const next = [...layers];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved!);
    return next;
  });

/** Whether a thing can still go that way: the front one can't come forward. */
export function canMove(doc: DesignDoc, id: string, how: Order): boolean {
  const layers = doc.pages[0]?.layers ?? [];
  const at = layers.findIndex((l) => l.id === id);
  if (at < 0) return false;
  return how === 'front' || how === 'forward' ? at < layers.length - 1 : at > 0;
}
