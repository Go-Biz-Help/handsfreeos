/**
 * Pieces the ready-made templates share (docs/designstudio.md, "Ready-made templates"): a list with dots, a numbered
 * list, a list of boxes to tick, a rounded bar of words, a row of stars, and the business's own details with something
 * to type over where one is missing. Browser-safe and pure.
 */
import { BODY, BRAND, INK, ON_BRAND, type Paint, type Sketch, type StarterFill } from './sketch';

/** The business's details as a template writes them: its own, or words that say what goes there. */
export function detailsOf(fill: StarterFill): {
  name: string;
  phone: string;
  website: string;
  address: string;
  license: string | null;
} {
  const b = fill.business;
  return {
    name: b.name.trim() || 'Your business name',
    phone: b.phone ?? 'Your phone number',
    website: b.website ?? 'yourwebsite.com',
    address: b.address ?? 'Your address',
    license: b.license,
  };
}

interface ListLook {
  readonly size: number;
  readonly color?: Paint;
  readonly mark?: Paint;
  /** The room between two rows, as a share of the size. */
  readonly gap?: number;
  readonly weight?: 400 | 500 | 600 | 700;
}

/** A row of words after each small dot. Answers where the list ends, down the page. */
export function dotted(
  s: Sketch,
  x: number,
  y: number,
  w: number,
  items: readonly string[],
  look: ListLook,
): number {
  const { size } = look;
  const dot = size * 0.46;
  const indent = size * 1.25;
  let at = y;
  for (const item of items) {
    s.circle(x, at + size * 0.66 - dot / 2, dot, look.mark ?? BRAND);
    const end = s.words(x + indent, at, w - indent, item, {
      size,
      color: look.color ?? BODY,
      lh: 1.32,
      weight: look.weight ?? 400,
    });
    at = end + size * (look.gap ?? 0.6);
  }
  return at - size * (look.gap ?? 0.6);
}

/** A row of words after each number in a circle. Answers where the list ends. */
export function numbered(
  s: Sketch,
  x: number,
  y: number,
  w: number,
  items: readonly string[],
  look: ListLook & { readonly on?: Paint },
): number {
  const { size } = look;
  const across = size * 1.9;
  const indent = across + size * 0.75;
  let at = y;
  items.forEach((item, i) => {
    s.circle(x, at, across, look.mark ?? BRAND);
    s.words(x, at + (across - size * 1.2) / 2, across, String(i + 1), {
      size,
      weight: 700,
      color: look.on ?? ON_BRAND,
      align: 'center',
      lh: 1.2,
    });
    const end = s.words(x + indent, at + (across - size * 1.32) / 2, w - indent, item, {
      size,
      color: look.color ?? INK,
      lh: 1.32,
      weight: look.weight ?? 500,
    });
    at = Math.max(end, at + across) + size * (look.gap ?? 0.75);
  });
  return at - size * (look.gap ?? 0.75);
}

/** A row of words after each empty box, to tick by hand. Answers where the list ends. */
export function boxes(
  s: Sketch,
  x: number,
  y: number,
  w: number,
  items: readonly string[],
  look: ListLook,
): number {
  const { size } = look;
  const side = size * 1.15;
  const indent = side + size * 0.8;
  let at = y;
  for (const item of items) {
    s.frame(x, at + size * 0.08, side, side, look.mark ?? BRAND, Math.max(1.5, size * 0.11), {
      radius: size * 0.18,
    });
    const end = s.words(x + indent, at, w - indent, item, {
      size,
      color: look.color ?? INK,
      lh: 1.32,
      weight: look.weight ?? 500,
    });
    at = Math.max(end, at + side) + size * (look.gap ?? 0.85);
  }
  return at - size * (look.gap ?? 0.85);
}

/** Words in the middle of a rounded bar, like a button. Answers where the bar ends, down the page. */
export function pill(
  s: Sketch,
  x: number,
  y: number,
  w: number,
  h: number,
  text: string,
  look: { readonly fill: Paint; readonly color: Paint; readonly size: number },
): number {
  s.box(x, y, w, h, look.fill, { radius: h / 2 });
  const words = {
    size: look.size,
    weight: 700,
    color: look.color,
    align: 'center',
    lh: 1.15,
    lines: 1,
    least: 0.45,
  } as const;
  const inside = w - h * 0.7;
  s.words(x + h * 0.35, y + (h - s.tall(inside, text, words)) / 2, inside, text, words);
  return y + h;
}

/** Five stars in a row. Answers where they end, down the page. */
export function stars(
  s: Sketch,
  x: number,
  y: number,
  w: number,
  look: { readonly size: number; readonly color?: Paint; readonly align?: 'left' | 'center' },
): number {
  return s.words(x, y, w, '★★★★★', {
    size: look.size,
    color: look.color ?? BRAND,
    align: look.align ?? 'left',
    sp: 0.12,
    lh: 1.1,
  });
}
