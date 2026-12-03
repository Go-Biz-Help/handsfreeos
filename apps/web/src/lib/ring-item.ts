'use client';
import { useEffect } from 'react';

/**
 * Every notification opens what it's about (the owner, 3 Dec 2026: "every notification should take you directly to
 * what it’s referencing"). A page a push, the bell or a pop-up opens with the thing's id in its address (`?item=`,
 * `?approval=`, `?review=`…) hands the id here: the card marked `data-item` with it is brought into view and ringed
 * for a few seconds, as Home rings an `?item=` card and Settings a setting.
 *
 * A card can stand for more than one thing (a row on Today's list is its person, its post and its chat), so
 * `data-item` holds each id, spaces between. The card can come a moment after the page (a list loading, a part
 * drawing), so it's looked for a few seconds; one that never comes (done already, or past the list's end) leaves the
 * page as it is.
 */

/** How long the ring stays. */
const RING_MS = 4000;
/** How long to look for a card that isn't drawn yet. */
const LOOK_MS = 5000;
/** Inside the card's edge, so a row in a list isn't cut off by the list's rounded box, nor a card by its column. */
const RING = ['ring-2', 'ring-inset', 'ring-accent', 'transition-shadow'];

/** The card for an id, by its `data-item`. */
export function itemCard(id: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-item~="${CSS.escape(id)}"]`);
}

/** The ids a card stands for, as its `data-item`: those known, spaces between. */
export const itemIds = (...ids: readonly (string | null | undefined)[]): string | undefined =>
  ids.filter(Boolean).join(' ') || undefined;

/** Brings the card for `id` into view and rings it; again whenever `id` changes. Nothing for null. */
export function useRingItem(id: string | null | undefined): void {
  useEffect(() => {
    if (!id) return;
    const started = Date.now();
    let look: number | undefined;
    let off: number | undefined;
    let ringed: HTMLElement | null = null;
    const find = () => {
      const el = itemCard(id);
      if (!el) {
        if (Date.now() - started < LOOK_MS) look = window.setTimeout(find, 100);
        return;
      }
      ringed = el;
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      el.classList.add(...RING);
      off = window.setTimeout(() => el.classList.remove(...RING), RING_MS);
    };
    find();
    return () => {
      window.clearTimeout(look);
      window.clearTimeout(off);
      ringed?.classList.remove(...RING);
    };
  }, [id]);
}
