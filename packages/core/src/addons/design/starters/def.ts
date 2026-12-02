/**
 * What one ready-made template is (docs/designstudio.md, "Ready-made templates"): its key, its name, what kind of
 * thing it makes, the ready size it's drawn in, who it's made for, and how it's drawn. Browser-safe and pure.
 */
import type { IndustryGroupName } from '../../../industries';
import type { DesignSizeKey } from '../sizes';
import type { LineWords } from './lines';
import type { detailsOf } from './parts';
import type { Paint, Sketch } from './sketch';

/** What a template makes, as the Templates page sorts them. Kept on events and said to the Assistant: never renamed. */
export const STARTER_KINDS = ['flyer', 'newsletter', 'social', 'card', 'postcard', 'sign'] as const;
export type StarterKind = (typeof STARTER_KINDS)[number];

export interface StarterDef {
  /** Kept on the event of every design started from it, and said to the Assistant: never renamed or reused. */
  readonly key: string;
  readonly name: string;
  readonly kind: StarterKind;
  readonly sizeKey: DesignSizeKey;
  /** The groups of lines of work it's made for, shown first to them. Left out: for everyone. */
  readonly lines?: readonly IndustryGroupName[];
  /** Draws it on the page, and answers the page's own color (white when it answers none). */
  readonly draw: (s: Sketch, w: LineWords, d: ReturnType<typeof detailsOf>) => Paint | void;
}
