'use client';
import { LEAVE_WORDS } from '@hfos/core';
import { useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { askFirst } from './ask-first';

/**
 * Asks before changes that aren't saved are lost (1 Dec 2026): closing the tab or reloading gets the browser's own
 * question (the only one it allows there), and a link anywhere on the page (the side menu, a breadcrumb, Search) gets
 * the app's "Leave without saving?". Leave goes on to the link; Keep editing stays.
 *
 * Put it in an editor beside its Save button: `<LeaveGuard dirty={dirty} />`. It draws nothing.
 */
export function LeaveGuard({ dirty }: { dirty: boolean }) {
  const router = useRouter();
  const on = useRef(dirty);
  on.current = dirty;

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      // Older browsers still look for this.
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  useEffect(() => {
    if (!dirty) return;
    const onClick = (e: MouseEvent) => {
      if (!on.current || e.defaultPrevented || e.button !== 0) return;
      // A new tab or window leaves this page as it is.
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.('a[href]');
      if (!(a instanceof HTMLAnchorElement)) return;
      if (a.target && a.target !== '_self') return;
      if (a.hasAttribute('download')) return;
      const to = new URL(a.href, window.location.href);
      if (to.origin !== window.location.origin) return;
      // The same page (a tab inside the editor, a #section): nothing is lost.
      if (to.pathname === window.location.pathname) return;
      e.preventDefault();
      e.stopPropagation();
      void askFirst({
        title: LEAVE_WORDS.title,
        body: LEAVE_WORDS.body,
        yes: LEAVE_WORDS.leave,
        no: LEAVE_WORDS.stay,
        danger: true,
      }).then((leave) => {
        if (!leave) return;
        on.current = false;
        router.push(`${to.pathname}${to.search}${to.hash}`);
      });
    };
    // Capture, so the question comes before Next's own link handling moves the page.
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [dirty, router]);

  return null;
}
