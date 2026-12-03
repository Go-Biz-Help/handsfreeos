'use client';
import { useRef, useState, type ChangeEvent } from 'react';

/**
 * Rows ticked to act on together (1 Dec 2026, from the owner's list of small comforts): tick one, then Shift-click
 * another and everything between goes the same way, as in a mail app or a file list. Only rows still shown count.
 */
export function useTicks(ids: readonly string[]) {
  const [ticked, setTicked] = useState<ReadonlySet<string>>(() => new Set());
  /** The row last ticked or unticked, where a Shift-click's run starts. */
  const last = useRef<string | null>(null);

  function tick(id: string, on: boolean, shift = false) {
    const from = shift && last.current ? ids.indexOf(last.current) : -1;
    const to = ids.indexOf(id);
    setTicked((was) => {
      const next = new Set(was);
      const run =
        from >= 0 && to >= 0 ? ids.slice(Math.min(from, to), Math.max(from, to) + 1) : [id];
      for (const r of run) {
        if (on) next.add(r);
        else next.delete(r);
      }
      return next;
    });
    last.current = id;
  }

  const picked = ids.filter((id) => ticked.has(id));
  return {
    ticked,
    picked,
    /** Every row shown is ticked. */
    all: ids.length > 0 && picked.length === ids.length,
    tick,
    /** A checkbox's change, with Shift held or not. */
    onTick: (id: string) => (e: ChangeEvent<HTMLInputElement>) =>
      tick(id, e.target.checked, (e.nativeEvent as MouseEvent).shiftKey === true),
    setAll: (on: boolean) => {
      setTicked(new Set(on ? ids : []));
      last.current = null;
    },
    clear: () => {
      setTicked(new Set());
      last.current = null;
    },
  };
}
