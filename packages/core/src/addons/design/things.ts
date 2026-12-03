/**
 * Putting things on a design's page and changing the drawing (docs/designstudio.md, "The editor"): what a new box of
 * words, picture, shape, icon, graphic, chart, table or QR code starts as, a copy of a thing, changing one, a size typed for one, cropping a
 * picture, grouping things, removing one, moving one in front of or behind the others, and adding, copying, moving
 * and removing its pages. Browser-safe and pure: every change answers a new
 * drawing and leaves the old one as it was, so undo is the drawing before.
 */
import {
  DESIGN_LIMITS,
  newLayerId,
  nearestWeight,
  SHAPE_NAMES,
  tidy,
  type DesignDoc,
  type DesignLayer,
  type DesignPage,
  type ChartLayer,
  type DesignPicture,
  type GraphicLayer,
  type IconLayer,
  type ImageLayer,
  type PictureCrop,
  type QrLayer,
  type ShapeLayer,
  type TableLayer,
  type TextEffect,
  type TextEffectKind,
  type ThreeD,
  type TextLayer,
  type TextWeight,
} from './doc';
import {
  CHART_ASPECTS,
  chartDataFor,
  chartStart,
  isOneNumber,
  type ChartKind,
  type ChartPoint,
} from './charts';
import { fitWideOf, isBent } from './curve';
import { designGraphic } from './graphics';
import { newPictureBox, widthInPlace, type PageSize } from './layout';
import {
  TABLE_SIZE_LEAST,
  TABLE_SIZE_MOST,
  TABLE_STARTS,
  tableHeightAfter,
  tableLook,
  tableSize,
  tableSquared,
  tableStart,
  type TableAlign,
  type TableCells,
  type TableLookKey,
} from './drawn-tables';
import { DRAWN_SHAPE_KEYS, drawnShape } from './shapes';
import { THREE_D_NEW } from './threed';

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
    /**
     * Whether the words follow the brand kit's font from now on (./brand.ts), or its heading font: `font` is that
     * font as it is today.
     */
    readonly brandFont?: boolean | 'heading';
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
    ...(opts.brandFont
      ? { fontFrom: opts.brandFont === 'heading' ? ('heading' as const) : ('brand' as const) }
      : {}),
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

/** What the Shapes panel offers: a box, a rounded box, a circle, a line, then the drawn shapes (./shapes.ts). */
export const SHAPE_STARTERS = ['rect', 'rounded', 'ellipse', 'line', ...DRAWN_SHAPE_KEYS] as const;
export type ShapeStarter = (typeof SHAPE_STARTERS)[number];

/** What each is called on its tile and to the Assistant. */
export const SHAPE_STARTER_NAMES: Readonly<Record<ShapeStarter, string>> = {
  ...SHAPE_NAMES,
  rounded: 'Rounded box',
};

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
  // A drawn shape starts as wide for its height as it's meant to look: a star regular, an arrow long.
  const drawn = drawnShape(kind);
  const aspect = drawn?.aspect ?? 1;
  const width = aspect >= 1 ? Math.round(side * aspect) : side;
  const height = aspect >= 1 ? side : Math.round(side / aspect);
  return {
    ...base,
    shape: drawn ? drawn.key : kind === 'ellipse' ? 'ellipse' : 'rect',
    x: Math.round((page.width - width) / 2),
    y: tidy((page.height - height) / 2 + down),
    width,
    height,
    fill: color,
    ...(brand ? { fillFrom: 'brand' as const } : {}),
    stroke: null,
    strokeWidth: 0,
    radius: kind === 'rounded' ? Math.round(side * 0.12) : 0,
    ...(drawn?.keeps ? { lockRatio: true } : {}),
  };
}

/**
 * A new picture in the middle of the page, in its own shape: a logo at three tenths of the page, a photo at six. The
 * logo follows the brand kit (./brand.ts): a new one there takes its place here.
 */
export function newImage(
  page: PageSize,
  picture: DesignPicture,
  /** Whether a logo follows the brand kit's main logo from now on. One of the kit's more logos doesn't. */
  follows = picture.from === 'logo',
): ImageLayer {
  const box = newPictureBox(picture, page, picture.from === 'logo' ? 0.3 : undefined);
  return {
    id: newLayerId(),
    kind: 'image',
    ...box,
    rotation: 0,
    opacity: 1,
    locked: false,
    picture,
    ...(picture.from === 'logo' && follows ? { pictureFrom: 'brand' as const } : {}),
    radius: 0,
  };
}

/**
 * A new icon in the middle of the page, a sixth of its shorter side, in the color given. `brand` says that color is
 * the brand kit's, so the icon follows it from now on (./brand.ts).
 */
export function newIcon(
  page: PageSize,
  icon: string,
  color: string,
  count = 0,
  brand = false,
): IconLayer {
  const side = Math.max(8, Math.round(Math.min(page.width, page.height) * 0.16));
  return {
    id: newLayerId(),
    kind: 'icon',
    x: Math.round((page.width - side) / 2),
    y: tidy((page.height - side) / 2 + stagger(page, count) / 2),
    rotation: 0,
    opacity: 1,
    locked: false,
    icon,
    width: side,
    height: side,
    color,
    ...(brand ? { colorFrom: 'brand' as const } : {}),
  };
}

/**
 * A new graphic in the middle of the page, as wide for its height as it's drawn, in the color given: about three
 * tenths of the page's shorter side, and a long one (a ribbon, a divider) six tenths of the page across. Its second
 * and third colors are the ones the graphic starts in. `brand` says the color is the brand kit's, so the graphic's
 * main color follows it from now on (./brand.ts).
 */
export function newGraphic(
  page: PageSize,
  key: string,
  color: string,
  count = 0,
  brand = false,
): GraphicLayer {
  const graphic = designGraphic(key);
  const aspect = graphic?.aspect ?? 1;
  const short = Math.min(page.width, page.height);
  const long = aspect >= 2.4;
  const width = Math.max(
    8,
    Math.round(long ? page.width * 0.6 : short * 0.3 * Math.max(1, aspect)),
  );
  const height = Math.max(4, Math.round(width / aspect));
  return {
    id: newLayerId(),
    kind: 'graphic',
    x: Math.round((page.width - width) / 2),
    y: tidy((page.height - height) / 2 + stagger(page, count) / 2),
    rotation: 0,
    opacity: 1,
    locked: false,
    graphic: key,
    width,
    height,
    color,
    ...(brand ? { colorFrom: 'brand' as const } : {}),
    ...(graphic?.keeps ? { lockRatio: true } : {}),
  };
}

/**
 * A graphic swapped for another, as a change to it: as wide as it was, in the new one's own shape, about its middle.
 * Its main color stays; its other colors start again as the new graphic's.
 */
export function graphicSwapped(
  l: GraphicLayer,
  key: string,
): Pick<GraphicLayer, 'graphic' | 'x' | 'y' | 'width' | 'height'> & {
  color2: undefined;
  color3: undefined;
  lockRatio: true | undefined;
} {
  const graphic = designGraphic(key);
  const height = tidy(Math.max(1, l.width / (graphic?.aspect ?? 1)));
  // Its corner moves by half of what its height changed, along its own turned side, so its middle stays put.
  const down = (l.height - height) / 2;
  const turn = (l.rotation * Math.PI) / 180;
  return {
    graphic: key,
    x: tidy(l.x - down * Math.sin(turn)),
    y: tidy(l.y + down * Math.cos(turn)),
    width: l.width,
    height,
    color2: undefined,
    color3: undefined,
    lockRatio: graphic?.keeps ? true : undefined,
  };
}

/**
 * A new chart in the middle of the page, with a few numbers to type over: about six tenths of the page across (a
 * ring four tenths), as wide for its height as its kind reads best, and no taller than half the page. `brand` says its color is the brand
 * kit's, and `brandFont` that its font is, so each follows the kit from now on (./brand.ts).
 */
export function newChart(
  page: PageSize,
  kind: ChartKind,
  opts: {
    readonly color: string;
    readonly font: string;
    readonly count?: number;
    readonly brand?: boolean;
    readonly brandFont?: boolean;
    /** Its names and numbers, when they're known already. */
    readonly data?: readonly ChartPoint[];
    readonly of?: number;
  },
): ChartLayer {
  const aspect = CHART_ASPECTS[kind];
  const short = Math.min(page.width, page.height);
  // A ring is taller than it's wide: it starts smaller, so it isn't half the page.
  let width =
    aspect < 1 ? short * 0.4 : Math.min(page.width * 0.62, short * 0.62 * Math.max(1, aspect));
  let height = width / aspect;
  if (height > page.height * 0.5) {
    height = page.height * 0.5;
    width = height * aspect;
  }
  width = Math.max(16, Math.round(width));
  height = Math.max(8, Math.round(height));
  const start = chartStart(kind);
  const data = opts.data?.length ? opts.data.map((p) => ({ ...p })) : start.data;
  const of = opts.data?.length ? opts.of : (opts.of ?? start.of);
  return {
    id: newLayerId(),
    kind: 'chart',
    x: Math.round((page.width - width) / 2),
    y: tidy(
      clamp(
        (page.height - height) / 2 + stagger(page, opts.count ?? 0) / 2,
        0,
        page.height - height,
      ),
    ),
    rotation: 0,
    opacity: 1,
    locked: false,
    chart: kind,
    data: isOneNumber(kind) ? data.slice(0, 1) : data,
    ...(isOneNumber(kind) && of ? { of } : {}),
    width,
    height,
    color: opts.color,
    ...(opts.brand ? { colorFrom: 'brand' as const } : {}),
    ink: DESIGN_INK,
    font: opts.font,
    ...(opts.brandFont ? { fontFrom: 'brand' as const } : {}),
    names: true,
    numbers: true,
  };
}

/**
 * A new table, in a ready-made look, in the middle of the page: its words a size that reads there, and as tall as
 * they need. One with many rows starts with smaller words, so it fits the page. Its height here is a guess at how
 * wide words come out; the editor's own pen says it exactly (`tableHeightAfter`). `brand` says its color is the brand
 * kit's, and `brandFont` that its font is, so each follows the kit from now on (./brand.ts).
 */
export function newTable(
  page: PageSize,
  look: TableLookKey,
  opts: {
    readonly color: string;
    readonly font: string;
    readonly count?: number;
    readonly brand?: boolean;
    readonly brandFont?: boolean;
    /** Its words, when they're known already, and where each column's sit. */
    readonly cells?: TableCells;
    readonly aligns?: readonly TableAlign[];
  },
): TableLayer {
  const { key: _key, name: _name, ...how } = tableLook(look);
  const start = tableStart(how);
  const cells = opts.cells?.length ? tableSquared(opts.cells) : start.cells;
  const aligns = opts.cells?.length ? opts.aligns : (opts.aligns ?? start.aligns);
  const { cols } = tableSize(cells);
  const short = Math.min(page.width, page.height);
  const width = Math.max(
    16,
    Math.round(page.width * (cols <= 2 ? TABLE_STARTS.narrow : TABLE_STARTS.wide)),
  );
  const made = (size: number): TableLayer => {
    const table: TableLayer = {
      id: '',
      kind: 'table',
      x: Math.round((page.width - width) / 2),
      y: 0,
      rotation: 0,
      opacity: 1,
      locked: false,
      cells,
      width,
      height: 1,
      header: how.header,
      ...(how.side ? { side: true } : {}),
      ...(how.stripes ? { stripes: true } : {}),
      lines: how.lines,
      color: opts.color,
      ...(opts.brand ? { colorFrom: 'brand' as const } : {}),
      ink: DESIGN_INK,
      font: opts.font,
      ...(opts.brandFont ? { fontFrom: 'brand' as const } : {}),
      ...(aligns?.length ? { aligns: aligns.slice(0, cols) } : {}),
      size: tidy(clamp(size, TABLE_SIZE_LEAST, TABLE_SIZE_MOST)),
    };
    return { ...table, height: tableHeightAfter(null, table) };
  };
  let table = made(Math.round(short * TABLE_STARTS.size));
  const most = page.height * TABLE_STARTS.tall;
  if (table.height > most) table = made(Math.floor((table.size * most) / table.height));
  const height = Math.min(table.height, Math.max(1, Math.floor(page.height)));
  return {
    ...table,
    id: newLayerId(),
    height,
    y: tidy(
      clamp(
        (page.height - height) / 2 + stagger(page, opts.count ?? 0) / 2,
        0,
        Math.max(0, page.height - height),
      ),
    ),
  };
}

/**
 * A chart made another kind, as a change to it, with its names and numbers carried over as far as the new kind holds
 * them (`chartDataFor`). Its colors, font and what shows stay. A kind of much the same shape keeps its box; a chart
 * made a long, low bar (or a bar made a ring) takes the new kind's own shape, as wide as it was and no taller than
 * that, about its middle.
 */
export function chartSwapped(
  l: ChartLayer,
  kind: ChartKind,
): Pick<ChartLayer, 'chart' | 'data' | 'x' | 'y' | 'width' | 'height'> & {
  of: number | undefined;
} {
  const next = chartDataFor(l, kind);
  const was = CHART_ASPECTS[l.chart];
  const will = CHART_ASPECTS[kind];
  let width = l.width;
  let height = l.height;
  if (Math.max(was, will) / Math.min(was, will) > 1.5) {
    width = tidy(Math.max(1, will >= 1 ? l.width : l.width * will));
    height = tidy(Math.max(1, width / will));
  }
  // Its corner moves by half of what each side changed, along its own turned sides, so its middle stays put.
  const across = (l.width - width) / 2;
  const down = (l.height - height) / 2;
  const turn = (l.rotation * Math.PI) / 180;
  return {
    chart: kind,
    data: next.data,
    of: next.of,
    x: tidy(l.x + across * Math.cos(turn) - down * Math.sin(turn)),
    y: tidy(l.y + across * Math.sin(turn) + down * Math.cos(turn)),
    width,
    height,
  };
}

/** A new QR code for a link, in the bottom right of the page where one usually sits: dark squares on white. */
export function newQr(page: PageSize, link: string, count = 0): QrLayer {
  const short = Math.min(page.width, page.height);
  const side = Math.max(8, Math.round(short * 0.22));
  const edge = Math.round(short * 0.06);
  const step = ((count % 4) * side) / 6;
  return {
    id: newLayerId(),
    kind: 'qr',
    x: tidy(page.width - side - edge - step),
    y: tidy(page.height - side - edge - step),
    rotation: 0,
    opacity: 1,
    locked: false,
    link: link.trim(),
    width: side,
    height: side,
    color: DESIGN_INK,
    background: '#ffffff',
  };
}

/**
 * A link as a QR code keeps it: what someone typed, with "https://" put on a bare web address so a phone opens it.
 * "tel:", "mailto:" and "sms:" links are kept as they are. '' when nothing was typed.
 */
export function qrLinkOf(typed: string): string {
  const t = typed.trim();
  if (!t) return '';
  if (/^[a-z][a-z0-9+.-]*:/i.test(t)) return t;
  return `https://${t}`;
}

/** A color where a pale one shows up on dark words, and a dark one on pale. */
const SUNNY = '#f2c200';
const HOT = '#ff3d6e';

/**
 * What each effect starts as on words of a given color: the look it's known by, before anyone tunes it. Hollow and
 * neon letters are in the words' own color, so theirs is only kept, never read.
 */
export function newEffect(kind: TextEffectKind, words: string): TextEffect {
  const dark = isDark(words);
  const pale = dark ? '#ffffff' : DESIGN_INK;
  const color: Readonly<Record<TextEffectKind, string>> = {
    shadow: DESIGN_INK,
    glow: dark ? SUNNY : '#ffffff',
    outline: pale,
    hollow: DESIGN_INK,
    highlight: dark ? SUNNY : DESIGN_INK,
    soft: DESIGN_INK,
    solid: dark ? SUNNY : DESIGN_INK,
    block: dark ? SUNNY : DESIGN_INK,
    trail: words,
    split: HOT,
    neon: words,
    sticker: pale,
    shifted: dark ? SUNNY : HOT,
  };
  return { kind, color: color[kind], amount: kind === 'outline' || kind === 'sticker' ? 0.3 : 0.5 };
}

/** Whether a color is a dark one: what goes with it should then be pale. */
function isDark(color: string): boolean {
  const n = Number.parseInt(color.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b < 140;
}

/** What 3D starts as on a thing: a little depth, showing below and to the right, over a soft shadow. */
export const newThreeD = (): ThreeD => ({ ...THREE_D_NEW });

/** Whether an effect has a color of its own to pick: hollow and neon letters are in the words' own. */
export const effectHasColor = (kind: TextEffectKind): boolean =>
  kind !== 'hollow' && kind !== 'neon';

export const TEXT_EFFECT_NAMES: Readonly<Record<TextEffectKind, string>> = {
  shadow: 'Shadow',
  glow: 'Glow',
  outline: 'Outline',
  hollow: 'Hollow',
  highlight: 'Highlight',
  soft: 'Soft shadow',
  solid: 'Solid shadow',
  block: 'Block',
  trail: 'Trail',
  split: 'Color split',
  neon: 'Neon',
  sticker: 'Sticker',
  shifted: 'Shifted fill',
};

/** A copy of a thing, a little down and to the right of it, unlocked and on its own (in no group). */
export function copyOfLayer(layer: DesignLayer, page: PageSize): DesignLayer {
  const step = Math.max(8, Math.round(Math.min(page.width, page.height) * 0.03));
  const { group: _group, ...alone } = layer;
  return {
    ...alone,
    id: newLayerId(),
    x: tidy(layer.x + step),
    y: tidy(layer.y + step),
    locked: false,
  };
}

/**
 * Copies of several things, each a little down and to the right of its own, unlocked. Things grouped together stay
 * grouped in the copies, as a group of their own.
 */
export function copiesOfLayers(layers: readonly DesignLayer[], page: PageSize): DesignLayer[] {
  const groups = new Map<string, string>();
  return layers.map((l) => {
    const copy = copyOfLayer(l, page);
    if (!l.group) return copy;
    if (!groups.has(l.group)) groups.set(l.group, newLayerId());
    return { ...copy, group: groups.get(l.group)! };
  });
}

// ------------------------------------------------------------------------------------------------ size and place, by numbers

/** The narrowest a box of words gets, and the shortest side of anything dragged smaller, in the page's units. */
export const MIN_TEXT_WIDTH = 20;
export const MIN_SIDE = 4;

/** The smallest and the biggest words are drawn, in the page's units (the drawing's own limits). */
const MIN_WORDS_SIZE = 4;
const MAX_WORDS_SIZE = 2000;

/**
 * Whether a thing's width and height stay in step as it's resized. A picture, an icon and a QR code always do
 * (a picture changes shape by cropping); a shape, a graphic, a chart, a table and a picture in a frame do once they're
 * told to (`lockRatio`: a frame is any shape it's made, and shows as much of its picture as fits; a table then grows
 * and shrinks words and all); words and a line never.
 */
export const keepsShape = (l: DesignLayer): boolean =>
  (l.kind === 'image' && (!l.inFrame || !!l.lockRatio)) ||
  l.kind === 'icon' ||
  l.kind === 'qr' ||
  ((l.kind === 'graphic' || l.kind === 'chart' || l.kind === 'table') && !!l.lockRatio) ||
  (l.kind === 'shape' && l.shape !== 'line' && !!l.lockRatio);

/**
 * A thing made as wide or as tall as someone typed, as a change to it. Words take a width alone, since they're as
 * tall as they need, and a line a length. Whatever keeps its shape has its other side worked out; the width decides
 * when both are given.
 */
export function sizedTo(
  l: DesignLayer,
  ask: { readonly width?: number | undefined; readonly height?: number | undefined },
): Record<string, number> {
  const side = (n: number, least: number) => tidy(clamp(n, least, 20_000));
  if (l.kind === 'text')
    return ask.width === undefined ? {} : { width: side(ask.width, MIN_TEXT_WIDTH) };
  if (l.kind === 'shape' && l.shape === 'line')
    return ask.width === undefined ? {} : { width: side(ask.width, MIN_SIDE) };
  if (keepsShape(l)) {
    const shape = l.width / l.height;
    const width = ask.width ?? (ask.height === undefined ? undefined : ask.height * shape);
    if (width === undefined) return {};
    return {
      width: side(width, 1),
      height: side(width / shape, 1),
      // A table that keeps its shape is made bigger or smaller words and all.
      ...(l.kind === 'table'
        ? { size: tidy(clamp((l.size * width) / l.width, MIN_WORDS_SIZE, MAX_WORDS_SIZE)) }
        : {}),
    };
  }
  return {
    ...(ask.width === undefined ? {} : { width: side(ask.width, 1) }),
    ...(ask.height === undefined ? {} : { height: side(ask.height, 1) }),
  };
}

const MAX_SIDE = 20_000;

/**
 * How far several things can shrink and grow together, as what their sizes are multiplied by: down to where the
 * first of them is as small as it can be, up to where the first is as big. So a size typed for the lot is kept in
 * step for every one of them, and none is squashed.
 */
export function scaleLimits(layers: readonly DesignLayer[]): { least: number; most: number } {
  let least = 0;
  let most = Infinity;
  for (const l of layers) {
    if (l.kind === 'text') {
      least = Math.max(least, MIN_TEXT_WIDTH / l.width, MIN_WORDS_SIZE / l.size);
      most = Math.min(most, MAX_SIDE / l.width, MAX_WORDS_SIZE / l.size);
    } else if (l.kind === 'shape' && l.shape === 'line') {
      least = Math.max(least, MIN_SIDE / l.width);
      most = Math.min(most, MAX_SIDE / l.width);
    } else {
      least = Math.max(least, 1 / l.width, 1 / l.height);
      most = Math.min(most, MAX_SIDE / l.width, MAX_SIDE / l.height);
      if (l.kind === 'table') {
        least = Math.max(least, MIN_WORDS_SIZE / l.size);
        most = Math.min(most, MAX_WORDS_SIZE / l.size);
      }
    }
  }
  return { least: Math.min(least, 1), most: Math.max(most, 1) };
}

/**
 * A thing made `by` times as big about a point on the page, as a change to it: what a size typed for several
 * things does to each, and what a corner of the frame round them does. It keeps its shape and its angle; its
 * corner moves away from the point, or in to it, by as much. Words grow by their size, so their lines stay as
 * they are.
 */
export function scaledAbout(
  l: DesignLayer,
  by: number,
  about: { readonly x: number; readonly y: number },
): Record<string, number> {
  const at = { x: tidy(about.x + (l.x - about.x) * by), y: tidy(about.y + (l.y - about.y) * by) };
  if (l.kind === 'text') return { ...at, width: tidy(l.width * by), size: tidy(l.size * by) };
  if (l.kind === 'shape' && l.shape === 'line') return { ...at, width: tidy(l.width * by) };
  return {
    ...at,
    width: tidy(l.width * by),
    height: tidy(l.height * by),
    // A table's words grow with it, so its lines stay as they are too.
    ...(l.kind === 'table' ? { size: tidy(l.size * by) } : {}),
  };
}

/** How far a thing really goes when it's dragged, nudged or lined up: nowhere the way it's held (`lockX`, `lockY`). */
export const heldMove = (
  l: Pick<DesignLayer, 'lockX' | 'lockY'>,
  dx: number,
  dy: number,
): { dx: number; dy: number } => ({ dx: l.lockX ? 0 : dx, dy: l.lockY ? 0 : dy });

/**
 * How wide a box of words is made to fit its words: the widest line as the page drew it, and a little more so a
 * rounding never drops a word to the next line.
 */
export const fitWidthOf = (widestLine: number): number =>
  tidy(clamp(Math.ceil(widestLine) + 1, MIN_TEXT_WIDTH, 20_000));

/**
 * A box of words made to fit its words, as a change to it, with the words left where they are on the page. A bent
 * box is made just wide enough for its widest line to go round or ride its waves, and keeps its middle.
 */
export function fitToWords(
  l: TextLayer,
  widestLine: number,
): { x: number; y: number; width: number } {
  return isBent(l)
    ? widthInPlace(l, 'center', fitWidthOf(fitWideOf(widestLine, l)))
    : widthInPlace(l, l.align, fitWidthOf(widestLine));
}

// ------------------------------------------------------------------------------------------------ a picture's crop

const WHOLE: PictureCrop = { x: 0, y: 0, width: 1, height: 1 };
const isWhole = (c: PictureCrop): boolean =>
  c.x < 0.001 && c.y < 0.001 && c.width > 0.999 && c.height > 0.999;

/** The part of a picture that shows: all of it, unless it's cropped. */
export const cropOf = (l: ImageLayer): PictureCrop => l.crop ?? WHOLE;

/**
 * A picture with another part of it showing (null for all of it). The picture stays as big on the page and where it
 * was: only its box changes, to the part that shows now. So cropping never zooms, and a turned picture's part stays
 * exactly where it was drawn.
 */
export function cropped(
  l: ImageLayer,
  to: PictureCrop | null,
): Pick<ImageLayer, 'x' | 'y' | 'width' | 'height'> & { crop: PictureCrop | undefined } {
  const was = cropOf(l);
  const share = (n: number) => Math.min(1, Math.max(0, n));
  const next: PictureCrop = to
    ? {
        x: share(to.x),
        y: share(to.y),
        width: Math.max(0.01, Math.min(to.width, 1 - share(to.x))),
        height: Math.max(0.01, Math.min(to.height, 1 - share(to.y))),
      }
    : WHOLE;
  // The whole picture's size on the page, and how far the box's corner moves in the picture's own un-turned space.
  const wide = l.width / was.width;
  const tall = l.height / was.height;
  const dx = (next.x - was.x) * wide;
  const dy = (next.y - was.y) * tall;
  const turn = (l.rotation * Math.PI) / 180;
  return {
    x: tidy(l.x + dx * Math.cos(turn) - dy * Math.sin(turn)),
    y: tidy(l.y + dx * Math.sin(turn) + dy * Math.cos(turn)),
    width: tidy(Math.max(1, next.width * wide)),
    height: tidy(Math.max(1, next.height * tall)),
    crop: isWhole(next)
      ? undefined
      : {
          x: Math.round(next.x * 10_000) / 10_000,
          y: Math.round(next.y * 10_000) / 10_000,
          width: Math.round(next.width * 10_000) / 10_000,
          height: Math.round(next.height * 10_000) / 10_000,
        },
  };
}

/** The shapes a crop can be held to. `own` is the picture's own shape, `free` any. */
export const CROP_SHAPES = ['free', 'own', 'square', 'tall', 'wide', 'story'] as const;
export type CropShape = (typeof CROP_SHAPES)[number];
export const CROP_SHAPE_NAMES: Readonly<Record<CropShape, string>> = {
  free: 'Any shape',
  own: 'Its own shape',
  square: 'Square',
  tall: 'Tall 4:5',
  wide: 'Wide 16:9',
  story: 'Story 9:16',
};

/** A crop shape as width over height, for a picture that many pixels wide and tall; null when any shape will do. */
export function cropShapeRatio(shape: CropShape, picture: PageSize): number | null {
  switch (shape) {
    case 'free':
      return null;
    case 'own':
      return picture.width / picture.height;
    case 'square':
      return 1;
    case 'tall':
      return 4 / 5;
    case 'wide':
      return 16 / 9;
    case 'story':
      return 9 / 16;
  }
}

/**
 * The biggest part of a picture in a shape (width over height), around the middle of the part that shows now: what a
 * crop starts as when a shape is picked.
 */
export function cropInShape(
  picture: PageSize,
  ratio: number,
  around: PictureCrop = WHOLE,
): PictureCrop {
  // In shares, a part's shape is its shares' ratio times the picture's own.
  const own = picture.width / picture.height;
  let width = 1;
  let height = (width * own) / ratio;
  if (height > 1) {
    height = 1;
    width = (height * ratio) / own;
  }
  const cx = around.x + around.width / 2;
  const cy = around.y + around.height / 2;
  const x = Math.min(1 - width, Math.max(0, cx - width / 2));
  const y = Math.min(1 - height, Math.max(0, cy - height / 2));
  return { x, y, width, height };
}

// ------------------------------------------------------------------------------------------------ changing the drawing

/** Where the page holding a thing is among the design's pages; -1 when nothing on any page has that id. */
export const pageIndexOf = (doc: DesignDoc, layerId: string): number =>
  doc.pages.findIndex((p) => p.layers.some((l) => l.id === layerId));

/** Where a page is among the design's pages, by its id; the first page when none is named or it's gone. */
export const pageAt = (doc: DesignDoc, pageId: string | null | undefined): number =>
  Math.max(
    0,
    doc.pages.findIndex((p) => p.id === pageId),
  );

const onPage = (
  doc: DesignDoc,
  index: number,
  change: (layers: readonly DesignLayer[]) => DesignLayer[],
): DesignDoc => {
  if (!doc.pages[index]) return doc;
  return {
    ...doc,
    pages: doc.pages.map((p, i) => (i === index ? { ...p, layers: change(p.layers) } : p)),
  };
};

/** The drawing with a thing put on top of the others, on the page named (the first when none is). */
export const withLayer = (doc: DesignDoc, layer: DesignLayer, pageId?: string | null): DesignDoc =>
  onPage(doc, pageAt(doc, pageId), (layers) => [...layers, layer]);

/**
 * The drawing with one thing changed, whichever page it's on. What's given must belong to its kind of thing;
 * something given as undefined is taken off it (a mark that it follows the brand kit, say).
 */
export const withLayerChanged = (
  doc: DesignDoc,
  id: string,
  patch: Readonly<Record<string, unknown>>,
): DesignDoc =>
  onPage(doc, pageIndexOf(doc, id), (layers) =>
    layers.map((l) => {
      if (l.id !== id) return l;
      const next: Record<string, unknown> = { ...l, ...patch, id: l.id, kind: l.kind };
      for (const key of Object.keys(patch)) if (patch[key] === undefined) delete next[key];
      return next as DesignLayer;
    }),
  );

/**
 * The drawing with one thing swapped for another in its place, under the same id: a frame filled or emptied, which
 * changes what kind of thing it is.
 */
export const withLayerReplaced = (doc: DesignDoc, id: string, layer: DesignLayer): DesignDoc =>
  onPage(doc, pageIndexOf(doc, id), (layers) =>
    layers.map((l) => (l.id === id ? { ...layer, id } : l)),
  );

/** The drawing with several things changed at once, each by its own patch: one step back for undo. */
export const withLayersChanged = (
  doc: DesignDoc,
  patches: Readonly<Record<string, Readonly<Record<string, unknown>>>>,
): DesignDoc =>
  Object.entries(patches).reduce((d, [id, patch]) => withLayerChanged(d, id, patch), doc);

/** The drawing without a thing. */
/** A page's things with no group of one: a thing left alone by its group stands on its own again. */
function withoutLoneGroups(layers: readonly DesignLayer[]): DesignLayer[] {
  const size = new Map<string, number>();
  for (const l of layers) if (l.group) size.set(l.group, (size.get(l.group) ?? 0) + 1);
  return layers.map((l) => {
    if (!l.group || size.get(l.group)! > 1) return l;
    const { group: _group, ...alone } = l;
    return alone as DesignLayer;
  });
}

export const withoutLayer = (doc: DesignDoc, id: string): DesignDoc =>
  onPage(doc, pageIndexOf(doc, id), (layers) =>
    withoutLoneGroups(layers.filter((l) => l.id !== id)),
  );

/** The drawing without several things. What's left of a group they were in stays a group, unless it's one thing. */
export const withoutLayers = (doc: DesignDoc, ids: readonly string[]): DesignDoc => {
  const gone = new Set(ids);
  return {
    ...doc,
    pages: doc.pages.map((p) =>
      p.layers.some((l) => gone.has(l.id))
        ? { ...p, layers: withoutLoneGroups(p.layers.filter((l) => !gone.has(l.id))) }
        : p,
    ),
  };
};

/** The drawing with several things put on top of the others, on the page named (the first when none is). */
export const withLayers = (
  doc: DesignDoc,
  added: readonly DesignLayer[],
  pageId?: string | null,
): DesignDoc => onPage(doc, pageAt(doc, pageId), (layers) => [...layers, ...added]);

// ------------------------------------------------------------------------------------------------ groups

/**
 * Everything picked along with a thing: the thing, and whatever is grouped with it on its page, bottom to top. Just
 * the thing when it's in no group; nothing when it isn't in the drawing.
 */
export function withItsGroup(doc: DesignDoc, id: string): string[] {
  const layers = doc.pages[pageIndexOf(doc, id)]?.layers ?? [];
  const thing = layers.find((l) => l.id === id);
  if (!thing) return [];
  if (!thing.group) return [id];
  return layers.filter((l) => l.group === thing.group).map((l) => l.id);
}

/** Several picked things, each with whatever it's grouped with, once each, bottom to top as they sit on their page. */
export function withTheirGroups(doc: DesignDoc, ids: readonly string[]): string[] {
  const all = new Set(ids.flatMap((id) => withItsGroup(doc, id)));
  return doc.pages.flatMap((p) => p.layers.filter((l) => all.has(l.id)).map((l) => l.id));
}

/** Whether these things can be made a group: two or more, all on one page, and not one group already. */
export function canGroup(doc: DesignDoc, ids: readonly string[]): boolean {
  if (ids.length < 2) return false;
  const at = pageIndexOf(doc, ids[0]!);
  const layers = doc.pages[at]?.layers ?? [];
  const picked = layers.filter((l) => ids.includes(l.id));
  if (picked.length !== ids.length) return false;
  const first = picked[0]!.group;
  return !(first && picked.every((l) => l.group === first));
}

/** Whether any of these things is in a group. */
export const canUngroup = (doc: DesignDoc, ids: readonly string[]): boolean =>
  doc.pages.some((p) => p.layers.some((l) => l.group && ids.includes(l.id)));

/** The drawing with these things made one group: picked, moved and resized as one from now on. */
export function withGroup(doc: DesignDoc, ids: readonly string[]): DesignDoc {
  if (!canGroup(doc, ids)) return doc;
  const group = newLayerId();
  return onPage(doc, pageIndexOf(doc, ids[0]!), (layers) =>
    layers.map((l) => (ids.includes(l.id) ? { ...l, group } : l)),
  );
}

/** The drawing with these things' groups taken apart: each is on its own again. */
export function withoutGroup(doc: DesignDoc, ids: readonly string[]): DesignDoc {
  const groups = new Set(
    doc.pages.flatMap((p) =>
      p.layers.flatMap((l) => (l.group && ids.includes(l.id) ? [l.group] : [])),
    ),
  );
  if (!groups.size) return doc;
  return {
    ...doc,
    pages: doc.pages.map((p) => ({
      ...p,
      layers: p.layers.map((l) => {
        if (!l.group || !groups.has(l.group)) return l;
        const { group: _group, ...alone } = l;
        return alone as DesignLayer;
      }),
    })),
  };
}

/**
 * The drawing with a page's own color changed (the first page when none is named). `follows` marks it as the brand
 * kit's color (./brand.ts); any other color stops following.
 */
export const withBackground = (
  doc: DesignDoc,
  background: string,
  follows = false,
  pageId?: string | null,
): DesignDoc => {
  const at = pageAt(doc, pageId);
  return {
    ...doc,
    pages: doc.pages.map((p, i) => {
      if (i !== at) return p;
      const { backgroundFrom: _was, ...page } = p;
      return { ...page, background, ...(follows ? { backgroundFrom: 'brand' as const } : {}) };
    }),
  };
};

export const ORDERS = ['front', 'forward', 'back', 'toBack'] as const;
export type Order = (typeof ORDERS)[number];

/** The drawing with a thing moved in front of or behind the others on its page: one step, or all the way. */
export const withLayerMoved = (doc: DesignDoc, id: string, how: Order): DesignDoc =>
  onPage(doc, pageIndexOf(doc, id), (layers) => {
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
  const layers = doc.pages[pageIndexOf(doc, id)]?.layers ?? [];
  const at = layers.findIndex((l) => l.id === id);
  if (at < 0) return false;
  return how === 'front' || how === 'forward' ? at < layers.length - 1 : at > 0;
}

// ------------------------------------------------------------------------------------------------ pages

/** Whether a design has room for one more page. */
export const canAddPage = (doc: DesignDoc): boolean => doc.pages.length < DESIGN_LIMITS.pages;

/**
 * A new blank page, the size and the color of the page it comes after (still following the brand kit where that one
 * does), so a carousel or a card's back starts on the same paper. It shows for as long and gives way the same way
 * too, so a design that plays keeps its pace.
 */
export const newPage = (like?: DesignPage): DesignPage => ({
  id: newLayerId(),
  ...(like?.size ? { size: like.size } : {}),
  background: like?.background ?? '#ffffff',
  ...(like?.backgroundFrom ? { backgroundFrom: like.backgroundFrom } : {}),
  ...(like?.seconds ? { seconds: like.seconds } : {}),
  ...(like?.turn ? { turn: like.turn } : {}),
  layers: [],
});

/** A copy of a page and everything on it, each thing with an id of its own. */
export const copyOfPage = (page: DesignPage): DesignPage => {
  const groups = new Map<string, string>();
  return {
    ...page,
    id: newLayerId(),
    layers: page.layers.map((l) => {
      if (!l.group) return { ...l, id: newLayerId() };
      if (!groups.has(l.group)) groups.set(l.group, newLayerId());
      return { ...l, id: newLayerId(), group: groups.get(l.group)! };
    }),
  };
};

/** The drawing with a page put in after the one named (at the end when none is). Unchanged when it's full. */
export const withPage = (doc: DesignDoc, page: DesignPage, afterId?: string | null): DesignDoc => {
  if (!canAddPage(doc)) return doc;
  const after = doc.pages.findIndex((p) => p.id === afterId);
  const at = after < 0 ? doc.pages.length : after + 1;
  return { ...doc, pages: [...doc.pages.slice(0, at), page, ...doc.pages.slice(at)] };
};

/** The drawing without a page. A design keeps at least one, so its last page stays. */
export const withoutPage = (doc: DesignDoc, pageId: string): DesignDoc =>
  doc.pages.length < 2 || !doc.pages.some((p) => p.id === pageId)
    ? doc
    : { ...doc, pages: doc.pages.filter((p) => p.id !== pageId) };

/** The drawing with a page moved one place earlier (-1) or later (1). */
export const withPageMoved = (doc: DesignDoc, pageId: string, by: -1 | 1): DesignDoc => {
  const from = doc.pages.findIndex((p) => p.id === pageId);
  const to = from + by;
  if (from < 0 || to < 0 || to >= doc.pages.length) return doc;
  const pages = [...doc.pages];
  const [moved] = pages.splice(from, 1);
  pages.splice(to, 0, moved!);
  return { ...doc, pages };
};

/** A design narrowed to one of its pages: what's drawn, measured or made into an email a page at a time. */
export const onePage = (doc: DesignDoc, index: number): DesignDoc => ({
  ...doc,
  pages: [doc.pages[index] ?? doc.pages[0]!],
});
