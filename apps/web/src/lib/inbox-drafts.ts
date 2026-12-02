'use client';
import { nextComposerDrafts, readComposerDraft, type ComposerDraft } from '@hfos/core';
import { deviceKey, readDevice, useDeviceValue, writeDevice } from './device-store';

/**
 * Half-written replies, kept in this browser (core's `inbox/drafts.ts` has the rules): one for each conversation. They
 * stay until sent, cleared, or a month untouched.
 */

const NAME = 'drafts';

function readAll(raw: unknown, now = Date.now()): Record<string, ComposerDraft> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, ComposerDraft> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const d = readComposerDraft(v, now);
    if (d) out[k] = d;
  }
  return out;
}

/** The draft kept for `scope`, read once (the composer takes it when it opens). */
export function readDraft(
  userId: string,
  workspaceId: string,
  scope: string,
): ComposerDraft | null {
  if (!userId) return null;
  return readAll(readDevice(deviceKey(NAME, userId, workspaceId)))[scope] ?? null;
}

/** Keeps what's in the box for `scope`; an empty box forgets it. */
export function writeDraft(
  userId: string,
  workspaceId: string,
  scope: string,
  draft: Omit<ComposerDraft, 'at'> | null,
): void {
  if (!userId) return;
  const key = deviceKey(NAME, userId, workspaceId);
  const now = Date.now();
  const was = readAll(readDevice(key), now);
  // Nothing to write and nothing kept: leave storage (and the pages reading it) alone.
  if (!draft?.text.trim() && !draft?.subject?.trim() && !draft?.cc?.trim() && !was[scope]) return;
  writeDevice(key, nextComposerDrafts(was, scope, draft ? { ...draft, at: now } : null, now));
}

const parseScopes = (raw: unknown): ReadonlySet<string> => new Set(Object.keys(readAll(raw)));

/** Where this person has a reply started in this business, kept up to date as they type and send. */
export function useDraftScopes(userId: string, workspaceId: string): ReadonlySet<string> {
  return useDeviceValue(userId ? deviceKey(NAME, userId, workspaceId) : null, parseScopes);
}
