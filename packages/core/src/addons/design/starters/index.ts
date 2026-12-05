/**
 * The ready-made templates (docs/designstudio.md, "Ready-made templates"): starters from HandsFreeOS that arrive
 * already in the business's logo, color, font and details, with words for its line of work. Each is drawn here from
 * scratch, as code: nothing is traced, copied or brought in from anywhere else. Browser-safe and pure, and read only by
 * the server: the screens get them, filled, from `design.starter.list`.
 *
 * A template's key is kept on the event of every design started from it, so a key is never renamed or reused.
 */
import type { DesignDoc } from '../doc';
import { designSizeOf, pageSizeOf, type DesignSize } from '../sizes';
import type { StarterDef, StarterKind } from './def';
import { FLYERS } from './flyers';
import { lineGroupOf, lineWordsFor, type LineWords } from './lines';
import { NEWS } from './news';
import { detailsOf } from './parts';
import { PRINT } from './print';
import { Sketch, WHITE, type StarterFill } from './sketch';
import { SOCIAL } from './social';

export { STARTER_KINDS, type StarterDef, type StarterKind } from './def';
export type { StarterFill } from './sketch';

/** Every ready-made template, in the order the Templates page shows them to a business they're all made for. */
export const STARTERS: readonly StarterDef[] = [...FLYERS, ...NEWS, ...SOCIAL, ...PRINT];

export const starterOf = (key: string): StarterDef | null =>
  STARTERS.find((s) => s.key === key) ?? null;

/** The ready size a template is drawn in. */
export const starterSize = (def: StarterDef): DesignSize => designSizeOf(def.sizeKey)!;

/** A template's drawing, filled for one business. */
export function starterDoc(def: StarterDef, fill: StarterFill): DesignDoc {
  return starterDrawn(def, fill, pageSizeOf(starterSize(def)));
}

/**
 * A template drawn on a page of another size, with some of its words given in place of its line of work's: a
 * customer's real review on Customer review, say (`review.ts`). One drawing suits any page, since it's placed in
 * thousandths of the page's shorter side.
 */
export function starterDrawn(
  def: StarterDef,
  fill: StarterFill,
  page: { readonly width: number; readonly height: number },
  words: Partial<LineWords> = {},
): DesignDoc {
  const sketch = new Sketch(page, fill);
  const background = def.draw(
    sketch,
    { ...lineWordsFor(fill.industry), ...words },
    detailsOf(fill),
  );
  return sketch.doc(background ?? WHITE);
}

/**
 * The templates for a business, the ones made for its line of work first, then the ones made for everyone, then the
 * rest; each group in the catalogue's own order. Narrowed to one kind when asked.
 */
export function startersFor(
  industry: string | null | undefined,
  kind?: StarterKind,
): readonly (StarterDef & { readonly forYou: boolean })[] {
  const group = lineGroupOf(industry);
  const rank = (s: StarterDef) => (!s.lines ? 1 : group && s.lines.includes(group) ? 0 : 2);
  return STARTERS.filter((s) => !kind || s.kind === kind)
    .map((s, i) => ({ s, i, r: rank(s) }))
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map(({ s, r }) => ({ ...s, forYou: r === 0 }));
}
