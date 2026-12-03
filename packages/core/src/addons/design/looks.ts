/**
 * Ready-made looks for words (docs/designstudio.md, "Ready-made looks for words"): a font, a weight, a color and an
 * effect that go together, so a headline that stands out is one click. Each is ours, written here as code: nothing
 * traced, adapted or brought in from anywhere.
 *
 * The Words panel shows each on a tile, drawn by the editor's own drawing code, and the Assistant asks for one by
 * its key (`add_words` with `look`). Words made from a look are ordinary words from then on: nothing remembers which
 * look they came from, so a look can change without changing a design already made.
 *
 * A key is said to the Assistant: never rename or reuse one. A test holds the list. Browser-safe and pure.
 */
import { brandColorOf, followsBrandColor, type BrandKit } from './brand';
import {
  nearestWeight,
  type TextEffect,
  type TextEffectKind,
  type TextLayer,
  type TextWeight,
} from './doc';
import type { PageSize } from './layout';
import { DESIGN_INK, newText, type TextStarter } from './things';

export const WORD_LOOK_KEYS = [
  'poster',
  'neon',
  'sticker',
  'elegant',
  'retro',
  'pop',
  'open',
  'marker',
  'speed',
  'colorsplit',
  'raised',
  'misprint',
] as const;
export type WordLookKey = (typeof WORD_LOOK_KEYS)[number];

/** A color of a look's: one of ours, or the brand's own, which the words then follow. */
type LookColor = string | 'brand';

export interface WordLook {
  readonly key: WordLookKey;
  /** What it's called on its tile and to the Assistant. */
  readonly name: string;
  /** The words its tile shows, and words made from it start as. */
  readonly sample: string;
  readonly font: string;
  readonly weight: TextWeight;
  readonly italic?: true;
  /** Space between letters, as a share of the size. */
  readonly spacing?: number;
  readonly color: LookColor;
  readonly effect: {
    readonly kind: TextEffectKind;
    readonly color: LookColor;
    readonly amount: number;
  };
}

const SUNNY = '#f2c200';

export const WORD_LOOKS: readonly WordLook[] = [
  {
    key: 'poster',
    name: 'Poster',
    sample: 'BIG SALE',
    font: 'Oswald',
    weight: 700,
    spacing: 0.02,
    color: DESIGN_INK,
    effect: { kind: 'block', color: SUNNY, amount: 0.35 },
  },
  {
    key: 'neon',
    name: 'Neon sign',
    sample: 'Open late',
    font: 'Quicksand',
    weight: 700,
    color: '#ff3d9a',
    effect: { kind: 'neon', color: '#ff3d9a', amount: 0.6 },
  },
  {
    key: 'sticker',
    name: 'Sticker',
    sample: 'New!',
    font: 'Nunito',
    weight: 700,
    color: 'brand',
    effect: { kind: 'sticker', color: '#ffffff', amount: 0.35 },
  },
  {
    key: 'elegant',
    name: 'Elegant',
    sample: 'Thank you',
    font: 'Playfair Display',
    weight: 600,
    italic: true,
    color: DESIGN_INK,
    effect: { kind: 'soft', color: DESIGN_INK, amount: 0.4 },
  },
  {
    key: 'retro',
    name: 'Retro',
    sample: 'GOOD TIMES',
    font: 'Josefin Sans',
    weight: 700,
    spacing: 0.04,
    color: '#e8590c',
    effect: { kind: 'solid', color: DESIGN_INK, amount: 0.3 },
  },
  {
    key: 'pop',
    name: 'Pop',
    sample: 'WOW!',
    font: 'Rubik',
    weight: 700,
    color: '#ffd43b',
    effect: { kind: 'outline', color: DESIGN_INK, amount: 0.45 },
  },
  {
    key: 'open',
    name: 'Open letters',
    sample: 'OPEN HOUSE',
    font: 'Montserrat',
    weight: 700,
    spacing: 0.06,
    color: 'brand',
    effect: { kind: 'hollow', color: DESIGN_INK, amount: 0.4 },
  },
  {
    key: 'marker',
    name: 'Marker',
    sample: 'Last day',
    font: 'Poppins',
    weight: 600,
    color: DESIGN_INK,
    effect: { kind: 'highlight', color: SUNNY, amount: 0.35 },
  },
  {
    key: 'speed',
    name: 'Speed',
    sample: 'Same day',
    font: 'Archivo',
    weight: 700,
    italic: true,
    color: 'brand',
    effect: { kind: 'trail', color: 'brand', amount: 0.6 },
  },
  {
    key: 'colorsplit',
    name: 'Color split',
    sample: 'Tonight',
    font: 'Outfit',
    weight: 700,
    color: DESIGN_INK,
    effect: { kind: 'split', color: '#ff3d6e', amount: 0.5 },
  },
  {
    key: 'raised',
    name: 'Raised',
    sample: 'Free quote',
    font: 'DM Sans',
    weight: 700,
    color: 'brand',
    effect: { kind: 'soft', color: DESIGN_INK, amount: 0.7 },
  },
  {
    key: 'misprint',
    name: 'Misprint',
    sample: 'Hot deals',
    font: 'Work Sans',
    weight: 700,
    color: DESIGN_INK,
    effect: { kind: 'shifted', color: SUNNY, amount: 0.4 },
  },
];

export const wordLook = (key: string): WordLook | undefined =>
  WORD_LOOKS.find((l) => l.key === key);

/** What each look is called, by its key. */
export const WORD_LOOK_NAMES = Object.fromEntries(
  WORD_LOOKS.map((l) => [l.key, l.name]),
) as Readonly<Record<WordLookKey, string>>;

/**
 * New words in a look: sized for the page like a heading (or as `kind` says), centered across it, in the look's
 * font, weight, color and effect. `text` is what they say: left out, the look's own sample. A color that's the
 * brand's is the kit's as it is today, and follows it from then on while the kit has a color of its own.
 */
export function newLookText(
  page: PageSize,
  look: WordLook,
  kit: Pick<BrandKit, 'color'>,
  opts: { readonly text?: string; readonly count?: number; readonly kind?: TextStarter } = {},
): TextLayer {
  const brand = brandColorOf(kit);
  const follows = followsBrandColor(brand, kit);
  const said = (c: LookColor) =>
    c === 'brand'
      ? { color: brand, ...(follows ? { colorFrom: 'brand' as const } : {}) }
      : { color: c };
  const made = newText(page, opts.kind ?? 'heading', {
    text: opts.text ?? look.sample,
    font: look.font,
    ...(opts.count === undefined ? {} : { count: opts.count }),
  });
  const effect: TextEffect = {
    kind: look.effect.kind,
    amount: look.effect.amount,
    ...said(look.effect.color),
  };
  return {
    ...made,
    weight: nearestWeight(look.font, look.weight),
    italic: !!look.italic,
    spacing: look.spacing ?? 0,
    ...said(look.color),
    effect,
  };
}
