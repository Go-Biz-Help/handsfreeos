'use client';
import { usePathname, useSearchParams } from 'next/navigation';

/**
 * A conversation bigger than the inbox's pane (a customer, via the owner, 1 Dec 2026: "is it possible to have the
 * email window pop out into a second window to make it larger or full screen?").
 *
 * - `full`: Full screen, in this tab. The side menu and the conversation list step aside, and the thread, the emails
 *   in it and the message box take the room.
 * - `window`: the same, alone in a browser window of its own, opened from More → Open in a new window. The person
 *   can make that window as big as they like, or put it on another screen.
 *
 * Both ride on the address (`?view=full`, `?view=window`), so a reload keeps them, the server draws the page that
 * way from the start, and leaving the conversation ends them.
 */
export type ConversationFocus = 'full' | 'window';

const PARAM = 'view';
/** A conversation's own page: only there do the menu and the list step aside. */
const THREAD = /^\/app\/w\/[^/]+\/inbox\/[^/]+/;

/** Whether the open conversation is full screen or in a window of its own; null everywhere else. */
export function useConversationFocus(): ConversationFocus | null {
  const pathname = usePathname();
  const view = useSearchParams().get(PARAM);
  return (view === 'full' || view === 'window') && THREAD.test(pathname) ? view : null;
}

/** A query string that keeps the focus, for links between this customer's lines. */
export function withFocus(query: string, focus: ConversationFocus | null): string {
  if (!focus) return query;
  return `${query ? `${query}&` : '?'}${PARAM}=${focus}`;
}

/**
 * Full screen on or off, in this tab. Only the address changes, as the inbox's filters do: the page is already
 * drawn, and Next's router hears of it, so everything that reads the focus follows without asking the server again.
 */
export function setFullScreen(on: boolean): void {
  const url = new URL(window.location.href);
  if (on) url.searchParams.set(PARAM, 'full');
  else url.searchParams.delete(PARAM);
  window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
}

/** What the person had typed, carried into the new window. */
export interface CarriedDraft {
  readonly text: string;
  readonly subject?: string;
  /** Text or email, when they had switched from the thread's own. */
  readonly mode?: 'sms' | 'email';
}

const CARRY_KEY = (conversationId: string) => `hfos.conversation-window.${conversationId}`;
/** Long enough for a slow window to open; short enough that an old draft never turns up later. */
const CARRY_FOR_MS = 60_000;

/** The windows this tab opened, so a second click brings the one already open to the front instead of reloading it. */
const opened = new Map<string, Window>();

/**
 * Open the conversation alone in a window of its own, near the size of this one and over it, with what was typed.
 * Gives back `already` when this tab's window for it is still open (it comes to the front, and keeps its own draft),
 * `blocked` when the browser stopped it.
 */
export function openConversationWindow(
  conversationId: string,
  path: string,
  draft: CarriedDraft | null,
): 'opened' | 'already' | 'blocked' {
  const open = opened.get(conversationId);
  if (open && !open.closed) {
    open.focus();
    return 'already';
  }
  if (draft) {
    try {
      localStorage.setItem(
        CARRY_KEY(conversationId),
        JSON.stringify({ ...draft, at: Date.now() } satisfies CarriedDraft & { at: number }),
      );
    } catch {
      // Storage refused (a private window): the window still opens, with an empty box.
    }
  }
  const width = Math.min(1100, window.screen.availWidth - 40);
  const height = Math.min(900, window.screen.availHeight - 60);
  const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - width) / 2));
  const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - height) / 2));
  const win = window.open(
    path,
    `hfos-conversation-${conversationId}`,
    `popup=yes,width=${width},height=${height},left=${left},top=${top}`,
  );
  if (!win) {
    forgetCarried(conversationId);
    return 'blocked';
  }
  opened.set(conversationId, win);
  win.focus();
  return 'opened';
}

function forgetCarried(conversationId: string): void {
  try {
    localStorage.removeItem(CARRY_KEY(conversationId));
  } catch {
    // Nothing was kept.
  }
}

/** In the new window: what was typed in the tab that opened it, once. */
export function takeCarriedDraft(conversationId: string): CarriedDraft | null {
  try {
    const raw = localStorage.getItem(CARRY_KEY(conversationId));
    if (!raw) return null;
    localStorage.removeItem(CARRY_KEY(conversationId));
    const got = JSON.parse(raw) as Partial<CarriedDraft> & { at?: unknown };
    if (typeof got.at !== 'number' || Date.now() - got.at > CARRY_FOR_MS) return null;
    if (typeof got.text !== 'string') return null;
    return {
      text: got.text,
      ...(typeof got.subject === 'string' && got.subject ? { subject: got.subject } : {}),
      ...(got.mode === 'sms' || got.mode === 'email' ? { mode: got.mode } : {}),
    };
  } catch {
    return null;
  }
}
