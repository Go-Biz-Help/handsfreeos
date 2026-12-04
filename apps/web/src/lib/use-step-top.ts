'use client';
import { useLayoutEffect, useRef, type RefObject } from 'react';

/**
 * Every step starts at its top. The owner, 4 Dec 2026: "when we hit next it brings us to the next page but at the
 * bottom so we have to scroll up. It should start at the top of the page so we then scroll down."
 *
 * Use it in any flow shown one step at a time (the setups, the quick setups, texting approval, a form's pages):
 * pass what names the step on screen (`${view}:${screen}`), and each time it changes the new step opens at its top.
 * Without a box (the returned ref left unattached) that is the top of the page, as for the setups that are a page of
 * their own. With the ref on the flow's own box (`scroll-mt-20` keeps the header above it in sight), it is the top
 * of that box, for a flow that sits inside a longer page or a panel; when its top already shows, nothing moves.
 *
 * Done after the new step is drawn, and at once rather than smoothly. The setups used to start a smooth scroll on
 * Next, before the new step was drawn: Safari, and so every browser on an iPhone, stops that scroll when the page
 * gets shorter under it, which left the next step showing its bottom (Chrome finished it). Once more a frame later,
 * for a step whose content settles a moment after it opens.
 */
export function useStepTop<T extends HTMLElement = HTMLDivElement>(
  step: string | number | null,
): RefObject<T | null> {
  const box = useRef<T>(null);
  const shown = useRef(step);
  useLayoutEffect(() => {
    const before = shown.current;
    shown.current = step;
    // Null while there are no steps (a form showing all its pages at once): steps coming or going moves nothing.
    if (before === step || before === null || step === null) return;
    toTopOf(box.current);
    const frame = requestAnimationFrame(() => toTopOf(box.current));
    return () => cancelAnimationFrame(frame);
  }, [step]);
  return box;
}

function toTopOf(el: HTMLElement | null) {
  if (!el) {
    window.scrollTo(0, 0);
    return;
  }
  const top = el.getBoundingClientRect().top;
  if (top >= scrollerTop(el) - 1 && top < window.innerHeight) return;
  el.scrollIntoView({ block: 'start' });
}

/** Where the box's scrolling parent starts on screen: a panel's or a dialog's top, or the window's. */
function scrollerTop(el: HTMLElement): number {
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    const { overflowY } = getComputedStyle(p);
    if ((overflowY === 'auto' || overflowY === 'scroll') && p.scrollHeight > p.clientHeight)
      return Math.max(0, p.getBoundingClientRect().top);
  }
  return 0;
}
