/**
 * A design made from words (docs/designstudio.md, "A design from words"): someone says what a flyer or a post should
 * say, and this lays it out. A small heading, a headline, a line under it, points, an offer, what to do next, one of
 * the business's own pictures, its logo and its details, on one page or several (a carousel's slides), in one of
 * three looks. Drawn with the same pieces as the ready-made templates (./starters/sketch.ts), so everything in the
 * brand's color or font follows the brand kit. Browser-safe and pure; read only by the server.
 *
 * Words are as tall as they need, and only a browser can measure them. So everything is placed by a careful guess,
 * and made smaller, all together, until the page is guessed to hold it.
 */
import { brandFontOf, brandHeadingFontOf } from './brand';
import {
  MAKE_LIMITS,
  type DesignDoc,
  type DesignLook,
  type DesignPicture,
  type TextAlign,
} from './doc';
import type { PageSize } from './layout';
import { dotted, pill } from './starters/parts';
import {
  BODY,
  BRAND,
  BRAND_TEXT,
  DEEP,
  GREY,
  HAIRLINE,
  INK,
  ON_BRAND,
  ON_DEEP,
  Sketch,
  SOFT,
  WHITE,
  wordsWidth,
  type Paint,
  type StarterFill,
} from './starters/sketch';

/** What one page says. Only the headline is needed. */
export interface MadePage {
  /** A small heading above the headline: "This month only". */
  readonly kicker?: string | undefined;
  readonly headline: string;
  /** A line or two under the headline. */
  readonly sub?: string | undefined;
  /** Short points, each after a dot. */
  readonly points?: readonly string[] | undefined;
  /** A few big words: "$25 off", "Free estimates". */
  readonly offer?: string | undefined;
  /** What to do next, on a rounded bar: "Call today". */
  readonly action?: string | undefined;
  /** One of the business's own pictures, shown whole. */
  readonly picture?: DesignPicture | undefined;
}

export interface MadeFrom {
  readonly look: DesignLook;
  readonly pages: readonly MadePage[];
  /** The business's logo on every page (its name, until it has one). */
  readonly logo: boolean;
  /**
   * Its details at the foot of the last page: its phone number and website, and on a design going on paper its
   * address and license number too.
   */
  readonly details: boolean;
  /** Going on paper rather than a screen. */
  readonly paper: boolean;
}

/** The colors one stretch of a page is written in. */
interface Theme {
  readonly kicker: Paint;
  readonly headline: Paint;
  readonly sub: Paint;
  readonly point: Paint;
  readonly mark: Paint;
  readonly offer: Paint;
  readonly pill: Paint;
  readonly pillInk: Paint;
  readonly details: Paint;
  /** How see-through the quieter words are. */
  readonly quiet: number;
  /** The business's name, where it has no logo yet. */
  readonly name: Paint;
  /** Whether the logo sits on a white plate, so any logo reads. */
  readonly plate: boolean;
}

const ON_PAPER: Theme = {
  kicker: BRAND_TEXT,
  headline: INK,
  sub: BODY,
  point: BODY,
  mark: BRAND,
  offer: BRAND_TEXT,
  pill: BRAND,
  pillInk: ON_BRAND,
  details: GREY,
  quiet: 1,
  name: INK,
  plate: false,
};
const ON_THE_BRAND: Theme = {
  kicker: ON_BRAND,
  headline: ON_BRAND,
  sub: ON_BRAND,
  point: ON_BRAND,
  mark: ON_BRAND,
  offer: ON_BRAND,
  pill: WHITE,
  pillInk: INK,
  details: ON_BRAND,
  quiet: 0.88,
  name: ON_BRAND,
  plate: true,
};
const ON_THE_DEEP: Theme = {
  ...ON_THE_BRAND,
  kicker: ON_DEEP,
  headline: ON_DEEP,
  sub: ON_DEEP,
  point: ON_DEEP,
  mark: ON_DEEP,
  offer: ON_DEEP,
  details: ON_DEEP,
  name: ON_DEEP,
};

/** The smallest words come out, in the page's units: about six points on paper. */
const SMALLEST = 8.5;
/**
 * How big a page's words are tried, all together, from the biggest: a page with little to say says it large, and one
 * with a lot is made smaller until it's guessed to fit.
 */
const SCALES = [
  1.9, 1.74, 1.6, 1.48, 1.37, 1.27, 1.18, 1.09, 1, 0.92, 0.85, 0.78, 0.72, 0.66, 0.6, 0.55, 0.5,
  0.45,
] as const;

interface Column {
  readonly x: number;
  readonly w: number;
  readonly align: TextAlign;
}

/** Words put down a column one under another, each a size of its own, with room between. */
class Flow {
  y: number;
  /** The room left after the last thing put down, taken back off where the words end. */
  private last = 0;

  constructor(
    private readonly s: Sketch,
    private readonly c: Column,
    y: number,
    private readonly t: Theme,
    private readonly k: number,
  ) {
    this.y = y;
  }

  /** A size in thousandths of the page's shorter side, made smaller with the rest and never too small to read. */
  size(n: number): number {
    return Math.max(SMALLEST, this.s.z(n) * this.k);
  }

  private gap(n: number): void {
    this.last = this.s.z(n) * this.k;
    this.y += this.last;
  }

  /** Where the words end, without the room left under the last of them. */
  get end(): number {
    return this.y - this.last;
  }

  logo(tall = 84): void {
    const h = Math.max(SMALLEST * 2.6, this.s.z(tall));
    this.s.logo(
      { x: this.c.x, y: this.y, w: this.c.w * (this.c.align === 'center' ? 1 : 0.62), h },
      { align: this.c.align, plate: this.t.plate, ink: this.t.name, name: h * 0.42, lines: 1 },
    );
    this.y += h;
    this.gap(40);
  }

  kicker(text: string): void {
    this.y = this.s.words(this.c.x, this.y, this.c.w, text.toUpperCase(), {
      size: this.size(26),
      weight: 700,
      color: this.t.kicker,
      opacity: this.t.quiet,
      sp: 0.12,
      lh: 1.25,
      align: this.c.align,
      lines: 2,
      least: 0.7,
    });
    this.gap(16);
  }

  headline(text: string, big = 96): void {
    this.y = this.s.words(this.c.x, this.y, this.c.w, text, {
      size: this.size(big),
      weight: 700,
      color: this.t.headline,
      lh: 1.08,
      align: this.c.align,
      lines: 4,
      least: 0.55,
    });
    this.gap(28);
  }

  /** A short bar of the brand color under a headline. */
  rule(color: Paint): void {
    const w = this.s.z(96);
    const x =
      this.c.align === 'center'
        ? this.c.x + (this.c.w - w) / 2
        : this.c.align === 'right'
          ? this.c.x + this.c.w - w
          : this.c.x;
    const thick = Math.max(2, this.s.z(8) * this.k);
    this.s.box(x, this.y, w, thick, color, { radius: thick / 2 });
    this.y += thick;
    this.gap(30);
  }

  sub(text: string): void {
    this.y = this.s.words(this.c.x, this.y, this.c.w, text, {
      size: this.size(36),
      color: this.t.sub,
      opacity: this.t.quiet,
      lh: 1.38,
      align: this.c.align,
      lines: 6,
      least: 0.75,
    });
    this.gap(34);
  }

  /**
   * A picture, whole, as wide as the column or as tall as `most`, whichever comes first; on a page with a lot to
   * say it gives up room with the words, down to half.
   */
  picture(picture: DesignPicture, most: number): void {
    const room = most * Math.min(1, Math.max(0.5, this.k));
    const h = Math.max(1, Math.min(room, (this.c.w * picture.height) / picture.width));
    this.s.picture({ x: this.c.x, y: this.y, w: this.c.w, h }, picture, {
      align: this.c.align,
      radius: this.s.z(14),
    });
    this.y += h;
    this.gap(34);
  }

  points(items: readonly string[]): void {
    // A list in a column of centered words keeps its own left edge, a little in from the column's.
    const inset = this.c.align === 'center' ? this.c.w * 0.1 : 0;
    this.y = dotted(this.s, this.c.x + inset, this.y, this.c.w - 2 * inset, items, {
      size: this.size(31),
      color: this.t.point,
      mark: this.t.mark,
    });
    this.gap(36);
  }

  offer(text: string): void {
    this.y = this.s.words(this.c.x, this.y, this.c.w, text, {
      size: this.size(128),
      weight: 700,
      color: this.t.offer,
      lh: 1.05,
      align: this.c.align,
      lines: 2,
      least: 0.5,
    });
    this.gap(28);
  }

  action(text: string): void {
    const h = Math.max(SMALLEST * 2.5, this.s.z(88) * this.k);
    const size = h * 0.4;
    // Bold, so a heading: measured in the font it's drawn in.
    const wide = wordsWidth(text, {
      size,
      font: brandHeadingFontOf(this.s.fill.kit),
      weight: 700,
    });
    const w = Math.min(this.c.w, wide + h * 1.5);
    const x =
      this.c.align === 'center'
        ? this.c.x + (this.c.w - w) / 2
        : this.c.align === 'right'
          ? this.c.x + this.c.w - w
          : this.c.x;
    this.y = pill(this.s, x, this.y, w, h, text, {
      fill: this.t.pill,
      color: this.t.pillInk,
      size,
    });
    this.gap(30);
  }

  /** What every look puts under the headline, in the order a reader takes it in. */
  rest(p: MadePage, pictureMost: number): void {
    if (p.sub) this.sub(p.sub);
    if (p.picture) this.picture(p.picture, pictureMost);
    if (p.points?.length) this.points(p.points);
    if (p.offer) this.offer(p.offer);
    if (p.action) this.action(p.action);
  }
}

/**
 * The business's phone number and website, then its address, then its license number, at the foot of a column.
 * Answers where the foot starts, so nothing above runs into it; the column's own bottom when there's nothing to say.
 */
function foot(
  s: Sketch,
  c: Column,
  bottom: number,
  t: Theme,
  rule: Paint | null,
  paper: boolean,
): number {
  const b = s.fill.business;
  const size = Math.max(SMALLEST, s.z(24));
  const reach = [b.phone, b.website].filter((l): l is string => !!l);
  const together = reach.join('   ·   ');
  // Side by side where there's room; each on a line of its own where there isn't (a business card's column).
  const fits = wordsWidth(together, { size, font: brandFontOf(s.fill.kit) }) <= c.w * 0.95;
  const lines = [
    ...(fits || reach.length < 2 ? [together] : reach),
    ...(paper ? [b.address, b.license] : []),
  ].filter((l): l is string => !!l);
  if (!lines.length) return bottom;
  // A long line is made smaller only as far as it still reads, then takes a second line.
  const look = {
    size,
    color: t.details,
    opacity: t.quiet,
    align: c.align,
    lh: 1.2,
    lines: 1,
    least: Math.min(1, SMALLEST / size),
  } as const;
  const gap = size * 0.25;
  const talls = lines.map((line) => s.tall(c.w, line, look));
  const top = bottom - talls.reduce((sum, h) => sum + h + gap, -gap);
  if (rule) s.line(c.x, top - s.z(22), c.w, rule, Math.max(1, s.z(2)));
  let y = top;
  lines.forEach((line, i) => {
    s.words(c.x, y, c.w, line, look);
    y += talls[i]! + gap;
  });
  return top - s.z(rule ? 52 : 34);
}

/** What drawing a page answers: where its words end, the lowest they may, and how much of the room left goes above them. */
interface Drawn {
  readonly end: number;
  readonly bottom: number;
  readonly center: number;
  readonly paper: Paint;
}
type Draw = (s: Sketch, k: number, push: number) => Drawn;

interface PageAsk {
  readonly p: MadePage;
  readonly logo: boolean;
  readonly details: boolean;
  readonly paper: boolean;
}

const hasRest = (p: MadePage): boolean =>
  !!(p.sub || p.picture || p.points?.length || p.offer || p.action);

/** Wider than it's tall by enough that its words go beside something rather than under it. */
const isWide = (s: Sketch): boolean => s.W / s.H >= 1.3;

/** How far down a stretch of words comes out, drawn on a spare page: to color a band behind it before it's drawn. */
function measured(s: Sketch, put: (spare: Sketch) => number): number {
  return put(new Sketch({ width: s.W, height: s.H }, s.fill));
}

// ------------------------------------------------------------------------------------------------ band

/** A band of the brand color with the logo and the headline on it, and the rest on white under it (or beside it). */
const band =
  ({ p, logo, details, paper }: PageAsk): Draw =>
  (s, k, push) => {
    const m = s.m;
    // Nothing but a headline: the whole page is the band, with the words in its middle.
    if (!hasRest(p)) {
      const c: Column = { x: m, w: s.W - 2 * m, align: 'center' };
      const bottom = details ? foot(s, c, s.H - m, ON_THE_BRAND, null, paper) : s.H - m;
      const f = new Flow(s, c, m + push, ON_THE_BRAND, k);
      if (logo) f.logo();
      if (p.kicker) f.kicker(p.kicker);
      f.headline(p.headline, 112);
      return { end: f.end, bottom, center: 0.46, paper: BRAND };
    }
    const head = (on: Sketch, c: Column, y: number): number => {
      const f = new Flow(on, c, y, ON_THE_BRAND, k);
      if (logo) f.logo(76);
      if (p.kicker) f.kicker(p.kicker);
      f.headline(p.headline, isWide(on) ? 84 : 96);
      return f.end;
    };
    if (isWide(s)) {
      // The band down the left, the rest on white to its right.
      const a = Math.round(s.W * 0.42);
      const left: Column = { x: m, w: a - 2 * m, align: 'left' };
      s.box(0, 0, a, s.H, BRAND);
      const tall = measured(s, (spare) => head(spare, left, 0));
      head(s, left, Math.max(m, (s.H - tall) / 2));
      const right: Column = { x: a + m, w: s.W - a - 2 * m, align: 'left' };
      const bottom = details ? foot(s, right, s.H - m, ON_PAPER, HAIRLINE, paper) : s.H - m;
      const f = new Flow(s, right, m + push, ON_PAPER, k);
      f.rest(p, s.H * 0.4);
      // The band's own words are held to the page too: they count when they'd run off its foot.
      return {
        end: Math.max(f.end, tall + 2 * m - (s.H - bottom)),
        bottom,
        center: 0.42,
        paper: WHITE,
      };
    }
    const c: Column = { x: m, w: s.W - 2 * m, align: 'left' };
    const bandEnd = measured(s, (spare) => head(spare, c, m * 0.9)) + m * 0.8;
    s.box(0, 0, s.W, bandEnd, BRAND);
    head(s, c, m * 0.9);
    const bottom = details ? foot(s, c, s.H - m, ON_PAPER, HAIRLINE, paper) : s.H - m;
    const f = new Flow(s, c, bandEnd + m * 0.75 + push, ON_PAPER, k);
    f.rest(p, s.H * 0.3);
    return { end: f.end, bottom, center: 0.3, paper: WHITE };
  };

// ------------------------------------------------------------------------------------------------ clean

/** A white page with the brand color as an accent: a bar at its edge, the small heading, the dots and the bar of words. */
const clean =
  ({ p, logo, details, paper }: PageAsk): Draw =>
  (s, k, push) => {
    const m = s.m;
    const bar = s.z(16);
    const wide = isWide(s);
    if (wide) s.box(0, 0, bar, s.H, BRAND);
    else s.box(0, 0, s.W, bar, BRAND);
    const left = m + (wide ? bar : 0);
    // On a wide page a picture or an offer goes beside the words, in a column of its own on the right.
    const aside = wide && (p.picture || p.offer) ? Math.round(s.W * 0.34) : 0;
    const c: Column = { x: left, w: s.W - left - m - (aside ? aside + m * 0.8 : 0), align: 'left' };
    const bottom = details ? foot(s, c, s.H - m, ON_PAPER, HAIRLINE, paper) : s.H - m;
    let top = m + (wide ? 0 : bar);
    if (logo) {
      const f = new Flow(s, c, top, ON_PAPER, 1);
      f.logo(wide ? 72 : 84);
      top = f.y;
    }
    const f = new Flow(s, c, top + push, ON_PAPER, k);
    if (p.kicker) f.kicker(p.kicker);
    f.headline(p.headline, wide ? 88 : 100);
    f.rule(BRAND);
    if (aside) {
      const box = { x: s.W - m - aside, y: m, w: aside, h: s.H - 2 * m };
      if (p.picture) s.picture(box, p.picture, { radius: s.z(14) });
      else if (p.offer) {
        s.box(box.x, box.y, box.w, box.h, SOFT, { radius: s.z(28) });
        const words = {
          size: Math.max(SMALLEST, s.z(150) * k),
          weight: 700,
          color: BRAND_TEXT,
          align: 'center',
          lh: 1.05,
          lines: 3,
          least: 0.45,
        } as const;
        const inside = box.w - s.z(60);
        s.words(
          box.x + s.z(30),
          box.y + (box.h - s.tall(inside, p.offer, words)) / 2,
          inside,
          p.offer,
          words,
        );
      }
      f.rest({ ...p, picture: undefined, offer: p.picture ? p.offer : undefined }, 0);
    } else f.rest(p, s.H * 0.3);
    return { end: f.end, bottom, center: 0.34, paper: WHITE };
  };

// ------------------------------------------------------------------------------------------------ bold

/** The whole page in a deep shade of the brand color, with its words in the middle and the brand color in circles. */
const bold =
  ({ p, logo, details, paper }: PageAsk): Draw =>
  (s, k, push) => {
    const m = s.m;
    const wide = isWide(s);
    // The offer in a circle of the brand color on the right of a wide page, with the words to its left.
    const badge = wide && p.offer ? Math.min(s.H - 2 * m, s.W * 0.34) : 0;
    const aside = wide && !badge && p.picture ? Math.round(s.W * 0.36) : 0;
    s.circle(s.W - s.z(360), -s.z(300), s.z(680), BRAND, { opacity: badge ? 0.22 : 0.5 });
    s.circle(-s.z(230), s.H - s.z(250), s.z(470), BRAND, { opacity: 0.3 });
    const beside = badge || aside;
    const c: Column = beside
      ? { x: m, w: s.W - 2 * m - beside - m * 0.8, align: 'left' }
      : { x: m, w: s.W - 2 * m, align: 'center' };
    const bottom = details ? foot(s, c, s.H - m, ON_THE_DEEP, null, paper) : s.H - m;
    let top = m;
    if (logo) {
      const f = new Flow(s, c, top, ON_THE_DEEP, 1);
      f.logo(wide ? 72 : 88);
      top = f.y;
    }
    const f = new Flow(s, c, top + push, ON_THE_DEEP, k);
    if (p.kicker) f.kicker(p.kicker);
    f.headline(p.headline, wide ? 92 : 108);
    if (badge) {
      const x = s.W - m - badge;
      const y = (s.H - badge) / 2;
      s.circle(x, y, badge, BRAND);
      const words = {
        size: Math.max(SMALLEST, badge * 0.26),
        weight: 700,
        color: ON_BRAND,
        align: 'center',
        lh: 1.05,
        lines: 3,
        least: 0.4,
      } as const;
      const inside = badge * 0.74;
      s.words(
        x + (badge - inside) / 2,
        y + (badge - s.tall(inside, p.offer!, words)) / 2,
        inside,
        p.offer!,
        words,
      );
      f.rest({ ...p, offer: undefined }, s.H * 0.3);
    } else if (aside) {
      s.picture({ x: s.W - m - aside, y: m, w: aside, h: s.H - 2 * m }, p.picture!, {
        radius: s.z(14),
      });
      f.rest({ ...p, picture: undefined }, 0);
    } else f.rest(p, s.H * 0.3);
    return { end: f.end, bottom, center: 0.46, paper: DEEP };
  };

const LOOKS: Readonly<Record<DesignLook, (ask: PageAsk) => Draw>> = { band, clean, bold };

/**
 * What a page says with less on it, the least needed going first: for a page too small to hold it all (a business
 * card asked to carry a flyer's worth). Its points go first, then the line under the headline, the small heading,
 * the picture and the offer. The headline and what to do next always stay.
 */
function lighter(p: MadePage): MadePage[] {
  const out = [p];
  let now = p;
  for (const key of ['points', 'sub', 'kicker', 'picture', 'offer'] as const) {
    if (key === 'points' ? !now.points?.length : !now[key]) continue;
    now = { ...now, [key]: undefined };
    out.push(now);
  }
  return out;
}

/**
 * One page, its words as big as they're guessed to fit, and set down the page by the room that leaves. When even the
 * smallest doesn't fit, it says less (`lighter`).
 */
function pageOf(
  page: PageSize,
  fill: StarterFill,
  look: (ask: PageAsk) => Draw,
  ask: PageAsk,
): { s: Sketch; paper: Paint; scale: number; said: MadePage } {
  let draw = look(ask);
  let said = ask.p;
  let k: number = SCALES[SCALES.length - 1]!;
  let fits: Drawn | null = null;
  search: for (const p of lighter(ask.p)) {
    draw = look({ ...ask, p });
    said = p;
    for (const scale of SCALES) {
      const tried = draw(new Sketch(page, fill), scale, 0);
      k = scale;
      fits = tried;
      if (tried.end <= tried.bottom) break search;
    }
  }
  const s = new Sketch(page, fill);
  const room = fits ? Math.max(0, fits.bottom - fits.end) : 0;
  const drawn = draw(s, k, room * (fits?.center ?? 0));
  return { s, paper: drawn.paper, scale: k, said };
}

/** A design made from words, and how it came out. */
export interface Made {
  readonly doc: DesignDoc;
  /** Whether some page's words came out small (a lot was said for its size): saying less makes them bigger. */
  readonly small: boolean;
  /** Whether some page had to leave something out to fit: its points first, then the line under the headline. */
  readonly leftOut: boolean;
}

/**
 * Under this share of their usual size, a page's words read as small: on a screen, a poster or a sign, which are
 * read from a way off, sooner than on paper held in the hand (up to nine inches across), where half size is still
 * ten-point words on a flyer.
 */
const SMALL_UNDER = { far: 0.7, inHand: 0.5 } as const;
const IN_HAND_MOST = 9 * 96;

/**
 * The drawing for what was asked: a page for each, in the look given, filled for this business. The logo goes on
 * every page; the business's details go at the foot of the last one.
 */
export function compose(page: PageSize, fill: StarterFill, from: MadeFrom): Made {
  let small = false;
  let leftOut = false;
  const smallUnder =
    from.paper && Math.min(page.width, page.height) <= IN_HAND_MOST
      ? SMALL_UNDER.inHand
      : SMALL_UNDER.far;
  const pages = from.pages.slice(0, MAKE_LIMITS.pages).map((p, i, all) => {
    const { s, paper, scale, said } = pageOf(page, fill, LOOKS[from.look], {
      p,
      logo: from.logo,
      details: from.details && i === all.length - 1,
      paper: from.paper,
    });
    if (scale < smallUnder) small = true;
    if (said !== p) leftOut = true;
    const one = s.doc(paper).pages[0]!;
    // Every page and every thing gets an id of its own across the whole drawing.
    return {
      ...one,
      id: `page${String(i + 1).padStart(4, '0')}`,
      layers: one.layers.map((l, n) => ({
        ...l,
        id: `pg${i + 1}x${String(n + 1).padStart(4, '0')}`,
      })),
    };
  });
  return { doc: { v: 1, pages }, small, leftOut };
}

export const composeDoc = (page: PageSize, fill: StarterFill, from: MadeFrom): DesignDoc =>
  compose(page, fill, from).doc;

/** The look a design gets when nobody says: bold for a post, a band for paper. */
export const lookFor = (unit: 'px' | 'in'): DesignLook => (unit === 'px' ? 'bold' : 'band');
