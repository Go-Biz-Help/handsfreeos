'use client';
import { useEffect, useRef, type RefObject } from 'react';

/**
 * Coming back to a list with Back (1 Dec 2026, from the owner's list of small comforts: "After Load more, open
 * someone and press Back, and you land at the top of the first page again"). A list keeps, for this tab only, the
 * rows Show more brought in and how far down it was, under its address; coming back to the same address finds them.
 * A list that changed since (someone added, a filter changed) starts over, as it would anyway.
 */

const PREFIX = 'hfos.place.';

/** Where a list is kept: its address in this tab. */
export const placeHere = (): string => `${window.location.pathname}${window.location.search}`;

interface Place<T> {
  /** What the list was drawn for: its filters and first rows. Kept rows only go back on the same list. */
  readonly key: string;
  readonly items: readonly T[];
  readonly cursor: string | null;
  readonly scroll?: number;
}

function read<T>(where: string): Place<T> | null {
  try {
    const raw = sessionStorage.getItem(PREFIX + where);
    return raw ? (JSON.parse(raw) as Place<T>) : null;
  } catch {
    return null;
  }
}

function write<T>(where: string, place: Place<T>): void {
  try {
    sessionStorage.setItem(PREFIX + where, JSON.stringify(place));
  } catch {
    // Too much to keep, or storage off: coming back starts at the top.
  }
}

/** The rows Show more brought in for this list, if it's the same list as when they were kept. */
export function keptRows<T>(where: string, key: string): Place<T> | null {
  const kept = read<T>(where);
  return kept && kept.key === key ? kept : null;
}

/** Keeps the rows Show more brought in, and leaves where it was scrolled to as it was. */
export function keepRows<T>(
  where: string,
  key: string,
  items: readonly T[],
  cursor: string | null,
) {
  const was = read<T>(where);
  write(where, { key, items, cursor, scroll: was?.key === key ? was.scroll : undefined });
}

/**
 * Keeps how far the list was scrolled (the card on a computer, the page on a phone), and goes back there once the
 * kept rows are back (`ready`). A moment after it stops moving is enough: Back comes long after.
 */
export function useKeptScroll(
  key: string,
  box: RefObject<HTMLElement | null>,
  ready: boolean,
): void {
  const restored = useRef(false);
  useEffect(() => {
    if (!ready || restored.current) return;
    restored.current = true;
    const kept = read(placeHere());
    const y = kept?.key === key ? kept.scroll : undefined;
    if (!y) return;
    const el = box.current;
    if (el && el.scrollHeight > el.clientHeight + 1) el.scrollTop = y;
    else window.scrollTo(0, y);
  }, [ready, key, box]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const save = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const where = placeHere();
        const el = box.current;
        const y = el && el.scrollHeight > el.clientHeight + 1 ? el.scrollTop : window.scrollY;
        const was = read<unknown>(where);
        write(where, {
          key,
          items: was?.key === key ? was.items : [],
          cursor: was?.key === key ? was.cursor : null,
          scroll: y,
        });
      }, 150);
    };
    const el = box.current;
    el?.addEventListener('scroll', save, { passive: true });
    window.addEventListener('scroll', save, { passive: true });
    return () => {
      clearTimeout(timer);
      el?.removeEventListener('scroll', save);
      window.removeEventListener('scroll', save);
    };
  }, [key, box]);
}
