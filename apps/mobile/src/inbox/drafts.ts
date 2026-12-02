import {
  composerDraftKey,
  nextComposerDrafts,
  readComposerDraft,
  type ComposerDraft,
} from '@hfos/core';
import * as React from 'react';

/**
 * Half-written replies (1 Dec 2026): what's typed in a conversation's box stays while the person looks at another one,
 * and is back when they return. Kept while the app is open (core's `inbox/drafts.ts` has the rules), by person and
 * business, so nothing goes to the server and nobody else signing in on this phone sees it. The web keeps its own in
 * the browser.
 */

const kept = new Map<string, Record<string, ComposerDraft>>();
const listeners = new Set<() => void>();

/** The reply kept for a conversation, or null. */
export function readPhoneDraft(
  userId: string,
  workspaceId: string,
  conversationId: string,
): ComposerDraft | null {
  const d = kept.get(`${userId}.${workspaceId}`)?.[composerDraftKey.conversation(conversationId)];
  return d ? readComposerDraft(d, Date.now()) : null;
}

/** Keeps what's in a conversation's box; an empty box forgets it. */
export function writePhoneDraft(
  userId: string,
  workspaceId: string,
  conversationId: string,
  draft: Omit<ComposerDraft, 'at'> | null,
): void {
  const owner = `${userId}.${workspaceId}`;
  const key = composerDraftKey.conversation(conversationId);
  const now = Date.now();
  const was = kept.get(owner) ?? {};
  const next = nextComposerDrafts(was, key, draft ? { ...draft, at: now } : null, now);
  kept.set(owner, next);
  // The list only needs to hear when a conversation gains or loses its draft, not each letter.
  if (!!was[key] !== !!next[key]) listeners.forEach((l) => l());
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

const scopesCache = new Map<
  string,
  { of: Record<string, ComposerDraft>; ids: ReadonlySet<string> }
>();
const NONE: ReadonlySet<string> = new Set();

/** The conversations with a reply started and not sent, in this business. */
export function usePhoneDraftIds(userId: string, workspaceId: string): ReadonlySet<string> {
  const owner = `${userId}.${workspaceId}`;
  return React.useSyncExternalStore(
    subscribe,
    () => {
      const all = kept.get(owner);
      if (!all) return NONE;
      const was = scopesCache.get(owner);
      if (was && was.of === all) return was.ids;
      const fresh = new Set(
        Object.keys(all)
          .filter((k) => k.startsWith('c:'))
          .map((k) => k.slice(2)),
      );
      // The same conversations as before (only the words changed): the same set, so the list doesn't redraw.
      const same = was && was.ids.size === fresh.size && [...fresh].every((id) => was.ids.has(id));
      const ids = same ? was.ids : fresh;
      scopesCache.set(owner, { of: all, ids });
      return ids;
    },
    () => NONE,
  );
}
