'use client';
import { GO_KEYS, goPathOf, searchPageHref, SHORTCUT_WORDS } from '@hfos/core';
import { useRouter } from 'next/navigation';
import { Fragment, useEffect, useRef, useState } from 'react';
import { ShortcutKey } from '@/components/assistant/ask-button';
import { useSearchContext } from '@/components/search/search-provider';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { isMac } from '@/lib/keys';
import { NEW_MENU_EVENT } from './new-menu';
import { useWorkspaceShell } from './workspace-shell';

/** How long after `G` the next key still counts as where to go. */
const GO_WINDOW_MS = 1200;

/** Typing somewhere: a box, a text area, a list to pick from, or anything editable. Keys there are the person's. */
function typing(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag !== 'INPUT') return false;
  const type = (el as HTMLInputElement).type;
  return !['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file'].includes(
    type,
  );
}

/** A window, menu or pop-up is open: its own keys (arrows, letters to jump) come first. */
function somethingOpen(): boolean {
  return !!document.querySelector(
    '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], [data-radix-popper-content-wrapper]',
  );
}

/**
 * The rows `J` and `K` move through: conversations in the Inbox, people in Contacts (`data-nav-row` on each link).
 * One the person is on (focused) or has open (`aria-current`) is where they start from. The arrows only move from one
 * of those, so ↓ still scrolls a page nobody has started moving through.
 */
function moveRow(by: 1 | -1, onlyFromARow: boolean): boolean {
  const rows = Array.from(document.querySelectorAll<HTMLElement>('[data-nav-row]')).filter(
    (r) => r.getClientRects().length > 0,
  );
  if (rows.length === 0) return false;
  const active = document.activeElement;
  let at = rows.findIndex((r) => r === active || r.contains(active));
  if (at < 0) at = rows.findIndex((r) => r.getAttribute('aria-current') === 'page');
  if (at < 0 && onlyFromARow) return false;
  const next = rows[at < 0 ? (by === 1 ? 0 : rows.length - 1) : at + by];
  if (!next) return true;
  next.focus({ preventScroll: true });
  next.scrollIntoView({ block: 'nearest' });
  // A conversation opens as it's reached, as in a mail app; a person waits for ↵.
  if (next.dataset.navRow === 'open') next.click();
  return true;
}

/**
 * Keyboard shortcuts on a computer (1 Dec 2026, from the owner's list of small comforts), and `?`'s list of them.
 * Single keys only, never while typing in a box, never with ⌘, Ctrl or Alt held (those stay the browser's and ⌘K's
 * and ⌘J's), and never while a window or menu is open.
 */
export function KeyboardShortcuts() {
  const { workspaceId, permissions } = useWorkspaceShell();
  const search = useSearchContext();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [mod, setMod] = useState('Ctrl');
  const goAt = useRef(0);

  useEffect(() => setMod(isMac() ? '⌘' : 'Ctrl'), []);

  useEffect(() => {
    if (!workspaceId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      if (typing(e.target) || somethingOpen()) return;
      const key = e.key;
      const going = Date.now() - goAt.current < GO_WINDOW_MS;
      goAt.current = 0;
      if (going) {
        const path = goPathOf(key, permissions);
        if (path !== null) {
          e.preventDefault();
          router.push(`/app/w/${workspaceId}${path}`);
        }
        return;
      }
      if (key === '?') {
        e.preventDefault();
        setOpen(true);
      } else if (key === 'g' || key === 'G') {
        goAt.current = Date.now();
      } else if (key === '/') {
        e.preventDefault();
        const box = [search?.boxRef.current, search?.pageBoxRef.current].find(
          (b) => !!b && b.getClientRects().length > 0,
        );
        if (box) {
          box.focus();
          box.select();
        } else router.push(searchPageHref(workspaceId, { q: '' }));
      } else if (key === 'n' || key === 'N') {
        e.preventDefault();
        window.dispatchEvent(new Event(NEW_MENU_EVENT));
      } else if (key === 'j' || key === 'J' || key === 'k' || key === 'K') {
        if (moveRow(key.toLowerCase() === 'j' ? 1 : -1, false)) e.preventDefault();
      } else if (key === 'ArrowDown' || key === 'ArrowUp') {
        if (moveRow(key === 'ArrowDown' ? 1 : -1, true)) e.preventDefault();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [workspaceId, permissions, router, search]);

  const keyOf = (k: string) => (k === 'mod' ? mod : k);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        title={SHORTCUT_WORDS.title}
        description={SHORTCUT_WORDS.body}
        className="w-[min(560px,calc(100vw-32px))]"
      >
        <div className="mt-4 grid gap-5 sm:grid-cols-2" data-testid="shortcuts-list">
          {SHORTCUT_WORDS.groups.map((g) => (
            <section key={g.title}>
              <h3 className="mb-1.5 text-[12px] font-semibold uppercase tracking-[0.04em] text-text-3">
                {g.title}
              </h3>
              <ul className="grid gap-1.5">
                {g.rows.map((r) => (
                  <li key={r.label} className="flex items-center gap-3 text-[13.5px]">
                    <span className="min-w-0 flex-1">{r.label}</span>
                    <span className="flex flex-none items-center gap-1">
                      {r.keys.map((k, i) => (
                        <Fragment key={k}>
                          {/* Two keys held together (⌘K), or either of two (J or ↓). */}
                          {i > 0 && r.keys[0] !== 'mod' ? (
                            <span className="text-[11.5px] text-text-3">{SHORTCUT_WORDS.or}</span>
                          ) : null}
                          <ShortcutKey>{keyOf(k)}</ShortcutKey>
                        </Fragment>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <section className="sm:col-span-2">
            <h3 className="mb-1.5 text-[12px] font-semibold uppercase tracking-[0.04em] text-text-3">
              {SHORTCUT_WORDS.goTitle}
            </h3>
            <ul className="grid gap-1.5 sm:grid-cols-2 sm:gap-x-6">
              {Object.entries(GO_KEYS)
                .filter(([k]) => goPathOf(k, permissions) !== null)
                .map(([k, place]) => (
                  <li key={k} className="flex items-center gap-3 text-[13.5px]">
                    <span className="min-w-0 flex-1">{place.label}</span>
                    <span className="flex flex-none items-center gap-1">
                      <ShortcutKey>G</ShortcutKey>
                      <span className="text-[11.5px] text-text-3">{SHORTCUT_WORDS.then}</span>
                      <ShortcutKey>{k.toUpperCase()}</ShortcutKey>
                    </span>
                  </li>
                ))}
            </ul>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}
