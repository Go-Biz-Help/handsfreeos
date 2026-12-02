'use client';
import { useCallback, useSyncExternalStore } from 'react';

/**
 * Small things a person's browser keeps for them in one business: half-written replies, what they opened lately, how
 * they last left a list, their saved views. Kept per person and per business, so a shared computer or a second
 * business never mixes them. Every read and write is in try/catch: a private window, or storage that's full or
 * switched off, just keeps nothing.
 *
 * Pages read a value through `useDeviceValue`, which follows writes from this tab and from the person's other tabs.
 * The server has no storage, so it always draws the empty value; the kept one comes in once the page is running.
 */

type Listener = () => void;
const listeners = new Map<string, Set<Listener>>();
/**
 * The last text read for each key and what each reader parsed it to, so a value stays the same object until it
 * changes (React asks for it on every render).
 */
const cache = new WeakMap<
  (raw: unknown) => unknown,
  Map<string, { raw: string | null; value: unknown }>
>();

/** Each reader's empty value, made once. */
const empties = new WeakMap<(raw: unknown) => unknown, unknown>();
function emptyOf<T>(parse: (raw: unknown) => T): T {
  if (!empties.has(parse)) empties.set(parse, parse(null));
  return empties.get(parse) as T;
}

export function deviceKey(name: string, userId: string, workspaceId: string): string {
  return `hfos.${name}.${userId}.${workspaceId}`;
}

function rawOf(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** What is kept under `key`, parsed; null when nothing is, or it can't be read. */
export function readDevice(key: string): unknown {
  const raw = rawOf(key);
  if (raw === null) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/** Keeps `value` under `key` (null forgets it), and tells the pages reading it. */
export function writeDevice(key: string, value: unknown): void {
  try {
    if (value === null || value === undefined) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Not kept: nothing else to do.
  }
  listeners.get(key)?.forEach((l) => l());
}

function subscribe(key: string, listener: Listener): () => void {
  let set = listeners.get(key);
  if (!set) listeners.set(key, (set = new Set()));
  set.add(listener);
  // Another tab of the same person's.
  const fromOtherTab = (e: StorageEvent) => {
    if (e.key === key || e.key === null) listener();
  };
  window.addEventListener('storage', fromOtherTab);
  return () => {
    set.delete(listener);
    window.removeEventListener('storage', fromOtherTab);
  };
}

/**
 * The value kept under `key`, read through `parse` (which gets null when nothing is kept, and must give the empty
 * value for it; keep it a module-level function, so its parsed values are cached). A null key reads as nothing kept:
 * before the person is known, say.
 */
export function useDeviceValue<T>(key: string | null, parse: (raw: unknown) => T): T {
  const sub = useCallback((l: Listener) => (key ? subscribe(key, l) : () => undefined), [key]);
  const snapshot = () => {
    if (!key) return emptyOf(parse);
    const raw = rawOf(key);
    if (raw === null) return emptyOf(parse);
    let mine = cache.get(parse);
    if (!mine) cache.set(parse, (mine = new Map()));
    const kept = mine.get(key);
    if (kept && kept.raw === raw) return kept.value as T;
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = null;
    }
    const value = parse(parsed);
    mine.set(key, { raw, value });
    return value;
  };
  return useSyncExternalStore(sub, snapshot, () => emptyOf(parse));
}
