/**
 * What a ready-made template is drawn with (docs/designstudio.md, "Ready-made templates"): a page of one size, the
 * business it's for, and boxes, circles, lines, words and the logo put on it one after another. Everything in the
 * brand's color or font is marked as following the brand kit (../brand.ts), so the design it becomes keeps up with
 * the kit. Browser-safe and pure.
 *
 * Words are as tall as they need, and only the browser can measure them. So a box of words here answers a careful
 * guess at where it ends (`wordsHeight`), a little on the tall side, and the next thing is put under that.
 */
import { brandColor, brandFontOf, brandHeadingFontOf, type BrandKit } from '../brand';
import {
  DESIGN_LIMITS,
  nearestWeight,
  tidy,
  type BrandColorRole,
  type DesignDoc,
  type DesignLayer,
  type DesignPicture,
  type TextAlign,
} from '../doc';
import type { PageSize } from '../layout';

/** The business a template is filled for: its details, its brand kit and its line of work. */
export interface StarterFill {
  readonly business: {
    readonly name: string;
    readonly phone: string | null;
    readonly website: string | null;
    /** One line: "12 Oak St, Austin, TX 78701". */
    readonly address: string | null;
    readonly license: string | null;
  };
  readonly kit: BrandKit;
  /** Core's id for its line of work (industries.ts); null when it isn't known. */
  readonly industry: string | null;
}

/** A color on a template: one that follows the brand kit, or a plain one. */
export type Paint = string | { readonly from: BrandColorRole };

export const BRAND: Paint = { from: 'brand' };
export const SOFT: Paint = { from: 'soft' };
export const DEEP: Paint = { from: 'deep' };
/** The brand color, deepened until it reads as words on white. */
export const BRAND_TEXT: Paint = { from: 'text' };
export const ON_BRAND: Paint = { from: 'onBrand' };
export const ON_DEEP: Paint = { from: 'onDeep' };
export const INK = '#1a1d23';
export const WHITE = '#ffffff';
export const GREY = '#5b6270';
export const HAIRLINE = '#d9dde3';
/** Body words on white: softer than ink. */
export const BODY = '#3a3f47';
/** Small words on a dark band. */
export const MIST = '#c9ced6';

// ------------------------------------------------------------------------------------------------ guessing at words

/**
 * How wide each font runs beside the guess below, regular and bold: the widest it came out, measured in a browser
 * over a dozen lines of the kind a template says. A font that isn't here (one Match my website found) is taken as
 * wide, so its words are given room.
 */
const RUNS: Readonly<Record<string, readonly [number, number]>> = {
  'Hanken Grotesk': [1, 1.01],
  Inter: [1.05, 1.1],
  Roboto: [0.99, 1.01],
  'Open Sans': [1.06, 1.13],
  Lato: [0.97, 1],
  Montserrat: [1.15, 1.19],
  Poppins: [1.15, 1.2],
  Nunito: [1.01, 1.04],
  'Nunito Sans': [1.01, 1.04],
  Raleway: [1.05, 1.09],
  'Source Sans 3': [0.95, 1.01],
  'Work Sans': [1.09, 1.1],
  'DM Sans': [1.04, 1.1],
  Manrope: [1.03, 1.09],
  Rubik: [1.04, 1.11],
  Mulish: [1.03, 1.07],
  Karla: [1.03, 1.08],
  Barlow: [0.96, 0.99],
  Archivo: [1, 1.07],
  Figtree: [1, 1.03],
  Outfit: [1, 1.03],
  'Plus Jakarta Sans': [1.08, 1.12],
  Lexend: [1.09, 1.15],
  'Josefin Sans': [1.01, 1.06],
  Quicksand: [1.04, 1.09],
  Oswald: [0.81, 0.9],
  Ubuntu: [1.02, 1.06],
  'Noto Sans': [1.07, 1.13],
  Cabin: [0.96, 0.98],
  Merriweather: [1.08, 1.11],
  'Playfair Display': [1, 1.04],
  Lora: [1.03, 1.06],
  'PT Serif': [1, 1.08],
  'Libre Baskerville': [1.17, 1.21],
  'EB Garamond': [0.96, 0.99],
  'Roboto Slab': [1.06, 1.08],
};
const UNKNOWN_RUN: readonly [number, number] = [1.15, 1.2];

const letterWidth = (c: string): number => {
  if (c === ' ') return 0.28;
  if ("iljI.,:;'’‘!|".includes(c)) return 0.3;
  if ('ftr()-·“”"'.includes(c)) return 0.38;
  if ('mwMW@%'.includes(c)) return 0.88;
  if (c >= '0' && c <= '9') return 0.6;
  if (c >= 'A' && c <= 'Z') return 0.69;
  if (c === '$' || c === '&' || c === '?' || c === '★') return 0.66;
  return 0.54;
};

/** About how wide words come out on one line, in the page's units: on the wide side, so they're given room. */
export function wordsWidth(
  text: string,
  o: { size: number; font: string; weight?: number; spacing?: number },
): number {
  const [regular, bold] = RUNS[o.font] ?? UNKNOWN_RUN;
  const run =
    (o.weight ?? 400) >= 600 ? bold : (o.weight ?? 400) >= 500 ? (regular + bold) / 2 : regular;
  let em = 0;
  for (const c of text) em += letterWidth(c) * run + (o.spacing ?? 0);
  return em * o.size;
}

/** About how many lines words take in a box this wide: each word on the line it fits on, as the page wraps them. */
export function wordsLines(
  text: string,
  width: number,
  o: { size: number; font: string; weight?: number; spacing?: number },
): number {
  let lines = 0;
  const space = wordsWidth(' ', o);
  for (const paragraph of text.split('\n')) {
    let at = 0;
    lines += 1;
    for (const word of paragraph.split(' ')) {
      const w = wordsWidth(word, o);
      if (at > 0 && at + space + w > width) {
        lines += 1;
        at = w;
      } else at += (at > 0 ? space : 0) + w;
    }
  }
  return lines;
}

// ------------------------------------------------------------------------------------------------ the page

interface WordsLook {
  readonly size: number;
  readonly weight?: 400 | 500 | 600 | 700;
  readonly color?: Paint;
  readonly align?: TextAlign;
  /** Line height, as a multiple of the size. */
  readonly lh?: number;
  /** Space between letters, as a share of the size. */
  readonly sp?: number;
  /** A font of its own, in place of the brand kit's. */
  readonly font?: string;
  /**
   * Whether it's a heading, drawn in the brand kit's heading font. Left out, bold words are: the headline, a section's
   * title, the business's name, a price, a phone number set big.
   */
  readonly heading?: boolean;
  readonly italic?: boolean;
  readonly opacity?: number;
  /** Made smaller, down to `least` of its size (0.6 of it, unless said), until it's guessed to fit in this many lines. */
  readonly lines?: number;
  readonly least?: number;
}

interface ShapeLook {
  readonly radius?: number;
  readonly opacity?: number;
  readonly rotation?: number;
}

/** The slot a logo goes in: it's fitted inside, whole, and lined up to one side of it or its middle. */
export interface Slot {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export class Sketch {
  readonly layers: DesignLayer[] = [];
  /** The page's width and height, its shorter side, and the room kept at its edges. */
  readonly W: number;
  readonly H: number;
  readonly short: number;
  readonly m: number;
  private count = 0;

  constructor(
    page: PageSize,
    readonly fill: StarterFill,
  ) {
    this.W = page.width;
    this.H = page.height;
    this.short = Math.min(page.width, page.height);
    this.m = Math.round(this.short * 0.075);
  }

  /** A length as thousandths of the page's shorter side, so one drawing suits a card and a poster alike. */
  z(n: number): number {
    return tidy((n * this.short) / 1000);
  }

  private id(): string {
    this.count += 1;
    return `thing${String(this.count).padStart(4, '0')}`;
  }

  private paint(p: Paint): { color: string; from?: BrandColorRole } {
    return typeof p === 'string'
      ? { color: p }
      : { color: brandColor(p.from, this.fill.kit), from: p.from };
  }

  private place(x: number, y: number, look: ShapeLook = {}) {
    return {
      id: this.id(),
      x: tidy(x),
      y: tidy(y),
      rotation: look.rotation ?? 0,
      opacity: look.opacity ?? 1,
      locked: false,
    };
  }

  box(x: number, y: number, w: number, h: number, fill: Paint, look: ShapeLook = {}): void {
    const p = this.paint(fill);
    this.layers.push({
      ...this.place(x, y, look),
      kind: 'shape',
      shape: 'rect',
      width: tidy(Math.max(1, w)),
      height: tidy(Math.max(1, h)),
      fill: p.color,
      ...(p.from ? { fillFrom: p.from } : {}),
      stroke: null,
      strokeWidth: 0,
      radius: tidy(look.radius ?? 0),
    });
  }

  /** A box with an outline and nothing inside. */
  frame(
    x: number,
    y: number,
    w: number,
    h: number,
    stroke: Paint,
    thick: number,
    look: ShapeLook = {},
  ): void {
    const p = this.paint(stroke);
    this.layers.push({
      ...this.place(x, y, look),
      kind: 'shape',
      shape: 'rect',
      width: tidy(Math.max(1, w)),
      height: tidy(Math.max(1, h)),
      fill: null,
      stroke: p.color,
      ...(p.from ? { strokeFrom: p.from } : {}),
      strokeWidth: tidy(Math.max(1, thick)),
      radius: tidy(look.radius ?? 0),
    });
  }

  /** A circle, by the corner of its box and how far across it is. */
  circle(x: number, y: number, across: number, fill: Paint, look: ShapeLook = {}): void {
    const p = this.paint(fill);
    this.layers.push({
      ...this.place(x, y, look),
      kind: 'shape',
      shape: 'ellipse',
      width: tidy(Math.max(1, across)),
      height: tidy(Math.max(1, across)),
      fill: p.color,
      ...(p.from ? { fillFrom: p.from } : {}),
      stroke: null,
      strokeWidth: 0,
      radius: 0,
    });
  }

  /** A line from its corner along its width. */
  line(x: number, y: number, w: number, color: Paint, thick: number, look: ShapeLook = {}): void {
    const p = this.paint(color);
    const t = tidy(Math.max(1, thick));
    this.layers.push({
      ...this.place(x, y, look),
      kind: 'shape',
      shape: 'line',
      width: tidy(Math.max(1, w)),
      height: t,
      fill: null,
      stroke: p.color,
      ...(p.from ? { strokeFrom: p.from } : {}),
      strokeWidth: t,
      radius: 0,
    });
  }

  /** The font, weight and size a box of words comes out in: the size made smaller until it's guessed to fit. */
  private fitted(w: number, text: string, look: WordsLook) {
    const own = look.font;
    const heading = !own && (look.heading ?? (look.weight ?? 400) >= 700);
    const font = own ?? (heading ? brandHeadingFontOf(this.fill.kit) : brandFontOf(this.fill.kit));
    const weight = nearestWeight(font, look.weight ?? 400);
    const spacing = look.sp ?? 0;
    const said = text.slice(0, DESIGN_LIMITS.text);
    let size = look.size;
    const least = look.size * (look.least ?? 0.6);
    // Made smaller while it takes too many lines, or while one word is wider than the box (the page would break it
    // in two).
    const longest = said.split(/\s+/).reduce((a, b) => (b.length > a.length ? b : a), '');
    // A little room is kept back: a guess that fits to the last letter comes out a letter too wide.
    const room = w * 0.95;
    const tooBig = () =>
      (look.lines != null &&
        wordsLines(said, room, { size, font, weight, spacing }) > look.lines) ||
      wordsWidth(longest, { size, font, weight, spacing }) > room;
    while (size > least && tooBig()) size *= 0.96;
    size = tidy(Math.max(4, size));
    const lineHeight = look.lh ?? 1.2;
    const tall = wordsLines(said, w, { size, font, weight, spacing }) * size * lineHeight;
    return { own, heading, font, weight, spacing, said, size, lineHeight, tall };
  }

  /** How tall a box of words is guessed to come out, before it's drawn: to put it in the middle of something. */
  tall(w: number, text: string, look: WordsLook): number {
    return this.fitted(w, text, look).tall;
  }

  /**
   * A box of words, in the brand kit's font (its heading font, for a heading) unless it names its own. Answers where
   * it's guessed to end, down the page, so what comes next can go under it.
   */
  words(x: number, y: number, w: number, text: string, look: WordsLook): number {
    const { own, heading, font, weight, spacing, said, size, lineHeight, tall } = this.fitted(
      w,
      text,
      look,
    );
    const p = this.paint(look.color ?? INK);
    this.layers.push({
      id: this.id(),
      kind: 'text',
      x: tidy(x),
      y: tidy(y),
      rotation: 0,
      opacity: look.opacity ?? 1,
      locked: false,
      width: tidy(Math.max(20, w)),
      text: said,
      font,
      ...(own ? {} : { fontFrom: heading ? ('heading' as const) : ('brand' as const) }),
      size,
      weight,
      italic: look.italic ?? false,
      underline: false,
      align: look.align ?? 'left',
      color: p.color,
      ...(p.from ? { colorFrom: p.from } : {}),
      lineHeight,
      spacing,
    });
    return y + tall;
  }

  /**
   * The business's logo, fitted whole inside a slot and lined up in it; marked as the brand kit's, so a new logo
   * there takes its place. On a band of color (`plate`), it sits on a white plate so any logo reads. A business with
   * no logo yet gets its name there instead, in `ink`. Answers the box it fills.
   */
  logo(
    slot: Slot,
    o: {
      align?: TextAlign;
      plate?: boolean;
      ink?: Paint;
      weight?: 600 | 700;
      /** With no logo: how big the name is, and how many lines it may take. */
      name?: number;
      lines?: number;
    } = {},
  ): Slot {
    const align = o.align ?? 'left';
    const logo = this.fill.kit.logo;
    if (!logo) {
      const name = this.fill.business.name.trim() || 'Your business name';
      const look = {
        size: o.name ?? Math.min(slot.h * 0.5, this.short * 0.05),
        weight: o.weight ?? 700,
        color: o.ink ?? INK,
        align,
        lh: 1.15,
        lines: o.lines ?? 1,
        least: 0.5,
      } as const;
      this.words(slot.x, slot.y + (slot.h - this.tall(slot.w, name, look)) / 2, slot.w, name, look);
      return slot;
    }
    const pad = o.plate ? Math.min(slot.h * 0.16, slot.w * 0.08) : 0;
    const by = Math.min((slot.w - 2 * pad) / logo.width, (slot.h - 2 * pad) / logo.height);
    const w = logo.width * by;
    const h = logo.height * by;
    const boxW = w + 2 * pad;
    const boxH = h + 2 * pad;
    const x =
      align === 'center'
        ? slot.x + (slot.w - boxW) / 2
        : align === 'right'
          ? slot.x + slot.w - boxW
          : slot.x;
    const y = slot.y + (slot.h - boxH) / 2;
    if (o.plate) this.box(x, y, boxW, boxH, WHITE, { radius: Math.min(boxH, boxW) * 0.14 });
    this.layers.push({
      id: this.id(),
      kind: 'image',
      x: tidy(x + pad),
      y: tidy(y + pad),
      rotation: 0,
      opacity: 1,
      locked: false,
      width: tidy(Math.max(1, w)),
      height: tidy(Math.max(1, h)),
      picture: { from: 'logo', path: logo.path, width: logo.width, height: logo.height },
      pictureFrom: 'brand',
      radius: 0,
    });
    return { x, y, w: boxW, h: boxH };
  }

  /**
   * One of the business's own pictures, fitted whole inside a slot in its own shape, and lined up in it. Answers the
   * box it fills.
   */
  picture(
    slot: Slot,
    picture: DesignPicture,
    o: { align?: TextAlign; radius?: number; opacity?: number } = {},
  ): Slot {
    const by = Math.min(slot.w / picture.width, slot.h / picture.height);
    const w = Math.max(1, picture.width * by);
    const h = Math.max(1, picture.height * by);
    const align = o.align ?? 'center';
    const x =
      align === 'center'
        ? slot.x + (slot.w - w) / 2
        : align === 'right'
          ? slot.x + slot.w - w
          : slot.x;
    const y = slot.y + (slot.h - h) / 2;
    this.layers.push({
      ...this.place(x, y, { ...(o.opacity != null ? { opacity: o.opacity } : {}) }),
      kind: 'image',
      width: tidy(w),
      height: tidy(h),
      picture,
      ...(picture.from === 'logo' ? { pictureFrom: 'brand' as const } : {}),
      radius: tidy(o.radius ?? 0),
    });
    return { x, y, w, h };
  }

  /** The finished drawing, on a page of the color given. */
  doc(background: Paint = WHITE): DesignDoc {
    const p = this.paint(background);
    return {
      v: 1,
      pages: [
        {
          id: 'page0001',
          background: p.color,
          ...(p.from ? { backgroundFrom: p.from } : {}),
          layers: this.layers,
        },
      ],
    };
  }
}
