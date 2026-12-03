'use client';
import { useRef } from 'react';

/**
 * A list under a box (customers, addresses, properties) that opens when the box has the cursor and closes a moment
 * after it leaves, so a click on a row still lands. The cursor coming back first keeps it open.
 *
 * That matters since a dialog puts the cursor in its first box on its own (lib/focus-on-open.ts): opened from a menu
 * (a record's ⋯ → Merge), the menu takes the cursor back for an instant as it closes and the dialog returns it. The
 * close that leaving asked for used to land after that, and shut the list while the person typed.
 */
export function useBlurClose(setOpen: (open: boolean) => void, ms = 150) {
  const closing = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancel = () => {
    if (closing.current) clearTimeout(closing.current);
    closing.current = null;
  };
  return {
    onFocus: () => {
      cancel();
      setOpen(true);
    },
    onBlur: () => {
      cancel();
      closing.current = setTimeout(() => {
        closing.current = null;
        setOpen(false);
      }, ms);
    },
  };
}
