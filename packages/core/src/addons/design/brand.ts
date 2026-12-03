/**
 * Following the brand kit (docs/designstudio.md, "Following the brand kit"): a color, a font or a logo on a design can
 * be marked as the brand kit's own. It's kept as it last came out, so a design always draws without asking anything,
 * and `withBrand` brings every marked thing up to the kit as it is now. Browser-safe and pure: the server runs it when
 * the kit changes and when a design is read, the editor when a person marks a thing, and the ready-made templates as
 * they're filled.
 */
import { contrastRatio } from '../../chat/origins';
import { buttonColorFor, mixColors } from '../../look/colour';
import {
  isDesignColor,
  nearestWeight,
  startingFont,
  tidy,
  type BrandColorRole,
  type BrandFontRole,
  type DesignDoc,
  type DesignLayer,
  type ImageLayer,
} from './doc';
import type { PageSize } from './layout';
import { pageSizeOn } from './sizes';
import { DESIGN_BLUE, DESIGN_INK } from './things';

/** A logo of the brand kit's: where it's kept, and its own shape. */
export interface BrandLogo {
  readonly path: string;
  readonly width: number;
  readonly height: number;
}

/**
 * What a design follows: the brand kit's color, font and logo. Any of them may not be set yet. The bigger kit (part
 * 8) adds a font for headings, which headings follow, and more colors and logos, which are offered and not followed.
 */
export interface BrandKit {
  readonly color: string | null;
  readonly font: string | null;
  readonly logo: BrandLogo | null;
  /** The font headings follow; null or left out is the kit's font. */
  readonly headingFont?: string | null;
  /** The kit's colors beside its main one. A color picked from them is kept as picked: nothing follows them. */
  readonly moreColors?: readonly string[];
  /** The kit's logos beside its main one. One put on a design stays as it is: only the main logo is followed. */
  readonly moreLogos?: readonly BrandLogo[];
}

const WHITE = '#ffffff';
/** What a deep shade is mixed toward: nearly black, with a little blue in it so a shade keeps some life. */
const NIGHT = '#0d1321';

/** White where it reads on a color, else the ink words start in. White wins a close call: it's what a band wants. */
const readsOn = (color: string): string => (contrastRatio(color, WHITE) >= 2.8 ? WHITE : DESIGN_INK);

/** The brand color a design follows: the kit's, or HandsFreeOS's own blue until the business picks one. */
export const brandColorOf = (kit: Pick<BrandKit, 'color'>): string =>
  kit.color && isDesignColor(kit.color) ? kit.color : DESIGN_BLUE;

/** The color a role comes out as, for this brand kit. */
export function brandColor(role: BrandColorRole, kit: Pick<BrandKit, 'color'>): string {
  const brand = brandColorOf(kit);
  switch (role) {
    case 'brand':
      return brand;
    case 'soft':
      return mixColors(brand, WHITE, 0.9);
    case 'deep':
      return mixColors(brand, NIGHT, 0.55);
    case 'text':
      // Deepened until it reads as words on white: a yellow comes out as a dark gold.
      return buttonColorFor(brand);
    case 'onBrand':
      return readsOn(brand);
    case 'onDeep':
      return readsOn(mixColors(brand, NIGHT, 0.55));
  }
}

/** The font words in the brand font are drawn in: the kit's, or HandsFreeOS's own until the business picks one. */
export const brandFontOf = (kit: Pick<BrandKit, 'font'>): string => startingFont(kit.font);

/** The font headings are drawn in: the kit's heading font, or its font while it has none for headings. */
export const brandHeadingFontOf = (kit: Pick<BrandKit, 'font' | 'headingFont'>): string =>
  startingFont(kit.headingFont ?? kit.font);

/** The font a role comes out as, for this brand kit. */
export const brandFontFor = (
  role: BrandFontRole,
  kit: Pick<BrandKit, 'font' | 'headingFont'>,
): string => (role === 'heading' ? brandHeadingFontOf(kit) : brandFontOf(kit));

/**
 * The font new words start in, and whether they follow the kit from then on: a heading and a subheading in the
 * heading font, the rest in the kit's font. Nothing follows while the kit has no font of its own to follow.
 */
export function wordsStart(
  kind: 'heading' | 'subheading' | 'body',
  kit: Pick<BrandKit, 'font' | 'headingFont'>,
): { font: string; brandFont: boolean | 'heading' } {
  if (kind === 'body') return { font: brandFontOf(kit), brandFont: !!kit.font };
  return {
    font: brandHeadingFontOf(kit),
    brandFont: kit.headingFont || kit.font ? 'heading' : false,
  };
}

/**
 * A logo that follows the kit, changed for the kit's new one: as big on the page as the old one was (the same area,
 * in the new one's own shape), about the same middle top to bottom, and still lined up where the old one was lined
 * up: in the middle of the page, on its right, or on its left.
 */
function logoSwapped(l: ImageLayer, logo: NonNullable<BrandKit['logo']>, page: PageSize): ImageLayer {
  const area = l.width * l.height;
  const shape = logo.width / logo.height;
  let width = Math.sqrt(area * shape);
  let height = width / shape;
  const most = Math.min(1, (page.width * 0.9) / width, (page.height * 0.9) / height);
  width *= most;
  height *= most;
  const centered = Math.abs(l.x + l.width / 2 - page.width / 2) <= page.width * 0.02;
  const onRight = page.width - (l.x + l.width) < l.x;
  const x = centered ? (page.width - width) / 2 : onRight ? l.x + l.width - width : l.x;
  return {
    ...l,
    x: tidy(x),
    y: tidy(l.y + (l.height - height) / 2),
    width: tidy(Math.max(1, width)),
    height: tidy(Math.max(1, height)),
    picture: { from: 'logo', path: logo.path, width: logo.width, height: logo.height },
  };
}

function layerWithBrand(l: DesignLayer, kit: BrandKit, page: PageSize): DesignLayer {
  if (l.kind === 'text') {
    const color = l.colorFrom ? brandColor(l.colorFrom, kit) : l.color;
    const font = l.fontFrom ? brandFontFor(l.fontFrom, kit) : l.font;
    const fx = l.effect?.colorFrom ? brandColor(l.effect.colorFrom, kit) : l.effect?.color;
    if (color === l.color && font === l.font && fx === l.effect?.color) return l;
    return {
      ...l,
      color,
      font,
      weight: font === l.font ? l.weight : nearestWeight(font, l.weight),
      ...(l.effect && fx ? { effect: { ...l.effect, color: fx } } : {}),
    };
  }
  if (l.kind === 'icon' || l.kind === 'qr' || l.kind === 'graphic') {
    const color = l.colorFrom ? brandColor(l.colorFrom, kit) : l.color;
    return color === l.color ? l : { ...l, color };
  }
  if (l.kind === 'chart' || l.kind === 'table') {
    const color = l.colorFrom ? brandColor(l.colorFrom, kit) : l.color;
    const font = l.fontFrom ? brandFontFor(l.fontFrom, kit) : l.font;
    return color === l.color && font === l.font ? l : { ...l, color, font };
  }
  if (l.kind === 'shape') {
    const fill = l.fillFrom && l.fill !== null ? brandColor(l.fillFrom, kit) : l.fill;
    const stroke = l.strokeFrom && l.stroke !== null ? brandColor(l.strokeFrom, kit) : l.stroke;
    return fill === l.fill && stroke === l.stroke ? l : { ...l, fill, stroke };
  }
  if (l.pictureFrom && l.picture.from === 'logo' && kit.logo && kit.logo.path !== l.picture.path)
    return logoSwapped(l, kit.logo, page);
  return l;
}

/**
 * The drawing with everything that follows the brand kit brought up to it. The very same drawing when nothing on it
 * follows the kit, or all of it already matches: so "did the kit change this design" is `withBrand(doc) !== doc`.
 * `page` is the design's page: a page that says a size of its own is laid out on that one.
 */
export function withBrand(doc: DesignDoc, kit: BrandKit, page: PageSize): DesignDoc {
  let changed = false;
  const pages = doc.pages.map((p) => {
    const background = p.backgroundFrom ? brandColor(p.backgroundFrom, kit) : p.background;
    let moved = background !== p.background;
    const on = pageSizeOn(p, page);
    const layers = p.layers.map((l) => {
      const next = layerWithBrand(l, kit, on);
      if (next !== l) moved = true;
      return next;
    });
    if (!moved) return p;
    changed = true;
    return { ...p, background, layers };
  });
  return changed ? { ...doc, pages } : doc;
}

/** Whether anything on a drawing follows the brand kit. */
export const followsBrand = (doc: DesignDoc): boolean =>
  doc.pages.some(
    (p) =>
      !!p.backgroundFrom ||
      p.layers.some((l) =>
        l.kind === 'text'
          ? !!l.colorFrom || !!l.fontFrom || !!l.effect?.colorFrom
          : l.kind === 'shape'
            ? !!l.fillFrom || !!l.strokeFrom
            : l.kind === 'image'
              ? !!l.pictureFrom
              : !!l.colorFrom,
      ),
  );

/** Each color or font a thing can hold, with the mark that says it follows the brand kit. */
const MARKS = [
  ['color', 'colorFrom'],
  ['fill', 'fillFrom'],
  ['stroke', 'strokeFrom'],
] as const;

/**
 * A change to a thing, with its marks settled (the editor sends every change through this). A color set to the brand
 * kit's own color follows the kit from then on, and so do words set in the kit's font or its heading font; any other
 * color or font stops following. Nothing starts following while the kit has no color or font of its own: there's
 * nothing to follow yet. A change that says which font it follows (`fontFrom`, as "Use the heading font" does) is
 * taken at its word.
 */
export function patchWithMarks(
  patch: Readonly<Record<string, unknown>>,
  kit: Pick<BrandKit, 'color' | 'font' | 'headingFont'>,
): Record<string, unknown> {
  const next: Record<string, unknown> = { ...patch };
  const color = kit.color && isDesignColor(kit.color) ? kit.color : null;
  for (const [key, mark] of MARKS)
    if (key in patch) next[mark] = color !== null && patch[key] === color ? 'brand' : undefined;
  if ('font' in patch && !('fontFrom' in patch))
    next.fontFrom =
      kit.headingFont && patch.font === brandHeadingFontOf(kit)
        ? 'heading'
        : kit.font !== null && patch.font === brandFontOf(kit)
          ? 'brand'
          : undefined;
  // An effect carries its own color, and its own mark.
  if (patch.effect && typeof patch.effect === 'object') {
    const { colorFrom: _was, ...effect } = patch.effect as Record<string, unknown>;
    next.effect =
      color !== null && effect.color === color ? { ...effect, colorFrom: 'brand' } : effect;
  }
  return next;
}

/** Whether a page color is the brand kit's own, so the page follows the kit. */
export const followsBrandColor = (color: string, kit: Pick<BrandKit, 'color'>): boolean =>
  !!kit.color && isDesignColor(kit.color) && color === kit.color;
