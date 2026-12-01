import {
  KEYBOARD_DATA_KEY,
  KEYBOARD_PREFS_DEFAULT,
  KEYBOARD_PREFS_KEY,
  KEYBOARD_SEEN_KEY,
  readKeyboardData,
  readKeyboardPrefs,
  readKeyboardSeen,
  type KeyboardData,
  type KeyboardPrefs,
  type KeyboardSeen,
} from '@hfos/core';
import { useSyncExternalStore } from 'react';

import HfosShared from '../../modules/hfos-shared';

import { disconnectKeyboard, onKeyboardOnlineChange } from './online';

/**
 * The copy of templates and links the HandsFreeOS keyboard reads (docs/phone-keyboard.md), kept by the app through
 * modules/hfos-shared, and what the Phone keyboard screen shows about it.
 */

/** The Android keyboard's own pick of business (KeyboardData.kt); forgotten with the copy. */
const ANDROID_PICK_KEY = 'keyboard-pick';

export function readStoredKeyboard(): KeyboardData | null {
  try {
    return readKeyboardData(HfosShared.read(KEYBOARD_DATA_KEY));
  } catch {
    return null;
  }
}

/** What the iPhone keyboard said when it last opened with Full Access. */
export function readKeyboardSeenStamp(): KeyboardSeen | null {
  try {
    return readKeyboardSeen(HfosShared.read(KEYBOARD_SEEN_KEY));
  } catch {
    return null;
  }
}

/** The person's choices for the keyboard on this phone: where it opens, key sounds, key buzz. */
export function readStoredKeyboardPrefs(): KeyboardPrefs {
  try {
    return readKeyboardPrefs(HfosShared.read(KEYBOARD_PREFS_KEY));
  } catch {
    return KEYBOARD_PREFS_DEFAULT;
  }
}

/** Saves one or more of the choices where the keyboard reads them. False when this phone couldn't save it. */
export function storeKeyboardPrefs(change: Partial<KeyboardPrefs>): boolean {
  try {
    const ok = HfosShared.write(
      KEYBOARD_PREFS_KEY,
      JSON.stringify({ ...readStoredKeyboardPrefs(), ...change }),
    );
    publish();
    return ok;
  } catch {
    return false;
  }
}

let written: string | null = null;

/** Saves the copy, unless it's what was saved last. */
export function storeKeyboard(data: KeyboardData): boolean {
  const json = JSON.stringify(data);
  if (json === written) return true;
  try {
    const ok = HfosShared.write(KEYBOARD_DATA_KEY, json);
    if (ok) written = json;
    publish();
    return ok;
  } catch {
    return false;
  }
}

/**
 * Signing out (or another person signing in) leaves nothing of theirs for the keyboard: not the copy, and not the
 * sign-in of its own it holds while Search everything is on, which ends here too (the switch goes off with it; the
 * next person turns it on for themselves). The choices above stay: they are how this phone's keyboard opens and
 * feels, and hold nothing about anyone.
 */
export function forgetKeyboard(): void {
  written = null;
  try {
    HfosShared.write(KEYBOARD_DATA_KEY, null);
    HfosShared.write(ANDROID_PICK_KEY, null);
  } catch {
    // No App Group (a build without the keyboard): there was nothing to forget.
  }
  disconnectKeyboard();
  publish();
}

// ---------- what the Phone keyboard screen shows ----------

/** Why the templates aren't on the keyboard: no signal, or this person can't use the Inbox here. */
export type KeyboardProblem = 'signal' | 'not_yours' | null;

interface KeyboardStatus {
  readonly refreshing: boolean;
  readonly problem: KeyboardProblem;
  /** Bumped on every save, so the screen reads the copy again. */
  readonly version: number;
}

let status: KeyboardStatus = { refreshing: false, problem: null, version: 0 };
const listeners = new Set<() => void>();
const refreshers = new Set<() => Promise<void>>();

function publish() {
  status = { ...status, version: status.version + 1 };
  for (const listener of listeners) listener();
}

// Search everything going on or off is something the Phone keyboard screen shows too.
onKeyboardOnlineChange(publish);

export function setKeyboardStatus(next: Partial<Omit<KeyboardStatus, 'version'>>): void {
  status = { ...status, ...next };
  publish();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export function useKeyboardStatus(): KeyboardStatus {
  return useSyncExternalStore(
    subscribe,
    () => status,
    () => status,
  );
}

/** The business open now keeps the copy fresh (`KeepKeyboardFresh`); Update now asks it to fetch again. */
export function onKeyboardRefresh(refresh: () => Promise<void>): () => void {
  refreshers.add(refresh);
  return () => {
    refreshers.delete(refresh);
  };
}

export async function refreshKeyboard(): Promise<void> {
  await Promise.all([...refreshers].map((refresh) => refresh()));
}

interface SessionLike {
  getState(): { readonly status: string; readonly person?: { readonly userId: string } };
  subscribe(listener: () => void): () => void;
}

/**
 * Forgets the keyboard's copy when the person signs out, or their sign-in ends, so whoever signs in next starts with
 * none: the copy is the signed-in person's own.
 */
export function watchKeyboardOwner(session: SessionLike): void {
  let signedIn = session.getState().status === 'signedIn';
  if (session.getState().status === 'signedOut') forgetKeyboard();
  session.subscribe(() => {
    const state = session.getState();
    if (state.status === 'signedOut' && signedIn) forgetKeyboard();
    if (state.status !== 'starting') signedIn = state.status === 'signedIn';
  });
}
