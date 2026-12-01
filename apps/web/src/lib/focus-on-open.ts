'use client';
import { useEffect, type RefObject } from 'react';

/**
 * Click, then type. A customer, via the owner (1 Dec 2026): "Anything that can be typed into to filter/search should
 * be default selected always. Click on a menu... start typing." The owner: "not just search but all fields".
 *
 * So whatever opens with a box to type in has the cursor in it already:
 *
 * - **Dialogs, side panels and popups** (`DialogContent`, `SheetContent`, a Radix popover): the main box, which is the
 *   one marked `data-autofocus`, or else the first box you can type in that shows without scrolling. Pass
 *   `focusMainField` as a Radix `onOpenAutoFocus`. When the box comes a moment later (the popup loads first), it gets
 *   the cursor when it comes, unless the person has moved on.
 * - **A page's own search box** (Contacts, Invoices, Workflows…), and **a form that opens in place** (Edit, Add,
 *   Reply): `focusOnOpen` on its first `<Input>` or `<Textarea>`, or `useFocusOnOpen(ref)` for a plain `<input>` or a
 *   part of the page.
 *
 * Phones and tablets are left alone: a cursor in a box pops their keyboard up over the page, unasked. So is the demo
 * player, whose Space would type a space instead of playing the next step. Wrap a part of a popup in
 * `data-no-autofocus` to leave its boxes out (a box far down, a box that opens something else on focus).
 */

/** The kinds of `<input>` you type words into. Dates, colours, ticks and files aren't "click, then type". */
const TYPED = new Set(['text', 'search', 'email', 'tel', 'url', 'number', 'password']);

/**
 * Whether a box may take the cursor by itself: with a mouse or trackpad, so a keyboard (phones and tablets, a finger,
 * say coarse), and not while the demo player is open, whose Space plays the next step (components/demo).
 */
export function mayFocus(): boolean {
  if (typeof window === 'undefined' || document.documentElement.dataset.demo) return false;
  return window.matchMedia('(pointer: fine)').matches;
}

/** A box someone can type into now. */
export function isTypeable(el: Element | null): el is HTMLElement {
  if (el instanceof HTMLTextAreaElement) return !el.disabled && !el.readOnly;
  if (el instanceof HTMLInputElement) return TYPED.has(el.type) && !el.disabled && !el.readOnly;
  return el instanceof HTMLElement && el.isContentEditable;
}

/**
 * Whether the box shows without scrolling, in the window and in `within` (a side panel scrolls). A box further down
 * isn't the main one (a note box under a customer's details): the cursor there would be out of sight.
 */
function inView(el: HTMLElement, within?: HTMLElement): boolean {
  const box = el.getBoundingClientRect();
  if (box.width === 0 && box.height === 0) return false;
  if (box.top < 0 || box.bottom > window.innerHeight) return false;
  if (!within) return true;
  const room = within.getBoundingClientRect();
  return box.top >= room.top - 1 && box.bottom <= room.bottom + 1;
}

/** Hidden from people: behind an open dialog, in a closed part, or `visibility: hidden`. */
function hidden(el: HTMLElement): boolean {
  if (el.closest('[aria-hidden="true"], [inert], [hidden]')) return true;
  return getComputedStyle(el).visibility === 'hidden';
}

/** The box to put the cursor in: the one marked `data-autofocus`, else the first one that shows. */
export function mainField(root: HTMLElement): HTMLElement | null {
  const marked = root.querySelector('[data-autofocus]');
  if (marked) {
    const box = isTypeable(marked)
      ? marked
      : [...marked.querySelectorAll('input, textarea, [contenteditable]')].find(isTypeable);
    if (box && !hidden(box)) return box;
  }
  for (const el of root.querySelectorAll('input, textarea, [contenteditable]')) {
    if (!isTypeable(el) || el.closest('[data-no-autofocus]') || hidden(el)) continue;
    // Only the first box counts: when it's out of sight, none of them is the main one.
    return inView(el, root) ? el : null;
  }
  return null;
}

/** The cursor in the box, after what's in it already, without the page or panel jumping. */
export function focusField(el: HTMLElement) {
  el.focus({ preventScroll: true });
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    try {
      const end = el.value.length;
      el.setSelectionRange(end, end);
    } catch {
      // Emails and numbers have no caret to place: the browser puts it at the end anyway.
    }
  }
}

/**
 * For a Radix dialog, sheet or popover's `onOpenAutoFocus`: the cursor goes in the main box. With no box yet, Radix
 * does what it always did (the first button), and the box gets the cursor if it comes within a few seconds and the
 * person hasn't moved on. A box that says `autoFocus` has the cursor already, and Radix doesn't ask.
 */
export function focusMainField(event: Event) {
  if (!mayFocus() || !(event.target instanceof HTMLElement)) return;
  const popup = event.target;
  const box = mainField(popup);
  if (box) {
    event.preventDefault();
    focusField(box);
    return;
  }
  waitForField(popup);
}

/** A popup that loads its boxes: the first one to show gets the cursor, if nothing else took it meanwhile. */
function waitForField(popup: HTMLElement) {
  // Where Radix put focus (it does so straight after this event): still there means the person hasn't moved on.
  let opened: Element | null | undefined;
  queueMicrotask(() => {
    opened = document.activeElement;
  });
  const watch = new MutationObserver(() => {
    if (opened === undefined) return;
    const now = document.activeElement;
    if (now !== opened && now !== document.body && now !== popup) return stop();
    const box = mainField(popup);
    if (!box) return;
    focusField(box);
    stop();
  });
  watch.observe(popup, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['disabled'],
  });
  const timer = window.setTimeout(stop, 5000);
  function stop() {
    watch.disconnect();
    window.clearTimeout(timer);
  }
}

/**
 * A page's own search box gets the cursor when it shows, on a computer. Given a part of the page instead of a box (a
 * form that opens in place when you press Edit or Add), its main box does. It leaves the cursor alone when the person
 * is typing somewhere else or a popup is open, and when the box is out of sight.
 */
export function useFocusOnOpen(
  ref: RefObject<HTMLElement | null>,
  on = true,
  /** Again when this changes: another conversation in the same message box. */
  again?: unknown,
) {
  useEffect(() => {
    if (!on || !mayFocus()) return;
    const el = ref.current;
    const box = el && (isTypeable(el) ? el : mainField(el));
    if (!box || hidden(box) || !inView(box)) return;
    const now = document.activeElement;
    if (now && now !== box) {
      // Typing somewhere already (a box with `autoFocus`), or in a popup this box isn't part of.
      if (isTypeable(now)) return;
      const popup = now.closest(
        '[role="dialog"], [role="menu"], [role="listbox"], [data-radix-popper-content-wrapper]',
      );
      if (popup && !popup.contains(box)) return;
    }
    focusField(box);
  }, [ref, on, again]);
}
