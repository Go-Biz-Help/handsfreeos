/**
 * Design Studio on the phone (docs/designstudio.md, "On the phone"): what the phone's screens and the worker that
 * draws for them share. Browser-safe and pure.
 *
 * - **A phone can't draw a design.** The drawing engine runs in a browser and in the worker. So the worker draws a
 *   page as a picture when a phone asks for one (`design.page.draw`, a worker action): one to look at, or a sharper
 *   one to share. Nothing is kept of either: it's drawn, sent and forgotten.
 * - **Changing words is a change in steps** (`design.design.change`), a step for each box whose words changed. What
 *   the design was is kept as an earlier version first, as for any change made outside the editor.
 */
import { z } from 'zod';
import { DESIGN_LIMITS, type DesignDoc } from './doc';
import type { DesignStep } from './schemas';
import { pageSizeOn } from './sizes';
import type { TextStarter } from './things';
import { designFileName, DESIGN_WORDS } from './words';
import { wordsKindOf } from './write';

const uuid = z.uuid();

interface PageSize {
  readonly width: number;
  readonly height: number;
}

export const PAGE_DRAW_ACTION = 'design.page.draw';

/** How big the worker draws a page for a phone. */
export const PHONE_DRAW = {
  /** To look at: the longer side in pixels, about what a phone's screen shows at full width. */
  showSide: 1440,
  /** To share: the most pixels, so the picture travels in one answer. A letter page comes out at about 200 dots an inch. */
  sharePixels: 4_000_000,
  /** A shared picture over this many bytes as a PNG goes as a JPG instead. */
  pngBytes: 2_500_000,
  /** How many drawings may wait their turn before the next is told to try again. */
  waiting: 4,
} as const;

/** How many designs the phone's Designs screen asks for at once. Show more asks for that many more. */
export const PHONE_DESIGNS_PAGE = 24;

export const PAGE_DRAW_FORS = ['show', 'share'] as const;
export type PageDrawFor = (typeof PAGE_DRAW_FORS)[number];

export const DesignPageDrawInput = z.object({
  designId: uuid,
  /** Which page, counted from 1. */
  page: z.int().min(1).max(DESIGN_LIMITS.pages).default(1),
  /** A picture to look at on the phone, or a sharper one to share. */
  for: z.enum(PAGE_DRAW_FORS).default('show'),
});
export type DesignPageDrawInput = z.infer<typeof DesignPageDrawInput>;

/** What the worker answers: the page as it is now, as a picture. */
export interface DesignPageDrawOutput {
  readonly designId: string;
  readonly name: string;
  /** The revision the picture shows. */
  readonly revision: number;
  readonly pages: number;
  /** The page drawn, counted from 1: the last one when the page asked for has gone. */
  readonly page: number;
  readonly width: number;
  readonly height: number;
  readonly mimeType: 'image/jpeg' | 'image/png';
  /** The picture's bytes, base64, with no `data:` prefix. */
  readonly data: string;
  /** What the file is called when it's shared: "Spring flyer.png", "Proof card 2.png". */
  readonly fileName: string;
}

/**
 * How many times its own units a page is drawn for a phone: never more than the worker draws a file at, and no
 * bigger than the phone needs.
 */
export function phoneDrawScale(page: PageSize, workerScale: number, what: PageDrawFor): number {
  const most =
    what === 'show'
      ? PHONE_DRAW.showSide / Math.max(page.width, page.height)
      : Math.sqrt(PHONE_DRAW.sharePixels / (page.width * page.height));
  return Math.min(workerScale, most);
}

/** A shared page's file name: the design's, with the page's number when it has more than one. */
export function sharedPageName(
  name: string,
  page: number,
  pages: number,
  mimeType: 'image/jpeg' | 'image/png',
): string {
  return designFileName(
    pages > 1 ? `${name} ${page}` : name,
    mimeType === 'image/png' ? 'png' : 'jpg',
  );
}

// ------------------------------------------------------------------------------------------------ changing words

/** A box of words as the phone lists it. */
export interface PhoneWordsBox {
  readonly id: string;
  readonly text: string;
  /** A heading, a subheading or body words, by how big they are on the page. */
  readonly kind: TextStarter;
  /** Locked in the editor: shown, and left as it is. */
  readonly locked: boolean;
}

/**
 * A page's boxes of words in the order a person reads them: top to bottom, and left to right among those that start
 * within a line of each other. Empty boxes are left out: there's nothing to read, and the editor is where one is
 * filled or removed.
 */
export function wordsBoxes(doc: DesignDoc, pageNo: number, page: PageSize): PhoneWordsBox[] {
  const layers = doc.pages[pageNo]?.layers ?? [];
  // `page` is the design's: a page that says a size of its own is read at that size.
  const on = pageSizeOn(doc.pages[pageNo], page);
  const boxes = layers.flatMap((l) => (l.kind === 'text' && l.text.trim() ? [l] : []));
  // Boxes whose tops are within half a line of each other read as one row.
  const sameRow = (a: (typeof boxes)[number], b: (typeof boxes)[number]) =>
    Math.abs(a.y - b.y) <= Math.min(a.size, b.size) * 0.5;
  return [...boxes]
    .sort((a, b) => (sameRow(a, b) ? a.x - b.x : a.y - b.y))
    .map((l) => ({ id: l.id, text: l.text, kind: wordsKindOf(l.size, on), locked: l.locked }));
}

/** How many boxes of words a design has, on every page. */
export const wordsCount = (doc: DesignDoc): number =>
  doc.pages.reduce(
    (n, p) => n + p.layers.filter((l) => l.kind === 'text' && l.text.trim()).length,
    0,
  );

/** What's wrong with what was typed, in words; null when it can be saved. */
export function wordsProblem(
  boxes: readonly PhoneWordsBox[],
  typed: Readonly<Record<string, string>>,
): string | null {
  for (const box of boxes) {
    const now = typed[box.id];
    if (now === undefined || box.locked) continue;
    if (!now.trim()) return DESIGN_WORDS.phone.words.empty;
    if (now.length > DESIGN_LIMITS.text)
      return DESIGN_WORDS.phone.words.tooLong(DESIGN_LIMITS.text);
  }
  return null;
}

/** The steps that put what was typed on the design: one for each box whose words changed, in the page's order. */
export function wordsSteps(
  boxes: readonly PhoneWordsBox[],
  typed: Readonly<Record<string, string>>,
): DesignStep[] {
  return boxes.flatMap((box) => {
    const now = typed[box.id];
    return now === undefined || box.locked || now === box.text
      ? []
      : [{ do: 'change' as const, thingId: box.id, text: now }];
  });
}

/** The steps that put the words back as they were: what Undo sends after a change. */
export function wordsBackSteps(
  boxes: readonly PhoneWordsBox[],
  typed: Readonly<Record<string, string>>,
): DesignStep[] {
  return wordsSteps(boxes, typed).map((s) => ({
    ...s,
    text: boxes.find((b) => b.id === s.thingId)!.text,
  }));
}
