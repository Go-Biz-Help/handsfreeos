'use client';
import { useSyncExternalStore } from 'react';

/**
 * A draft handed to a conversation's own composer: the Assistant's (Edit on a text or email card), what was typed
 * in the tab that opened the conversation in a new window, or New message's fresh email.
 */
export interface ComposerDraft {
  /** New with each hand-off, so the composer starts over with it. */
  readonly id: string;
  readonly text: string;
  readonly subject?: string;
  /** Text or email, when the box should start on the other one (a draft carried into a new window). */
  readonly mode?: 'sms' | 'email';
  /** An email's copies (an email sent later, cancelled, back in the box). */
  readonly cc?: readonly string[];
  /** Reply or Reply all on one email in the thread: the answer goes in that email's thread. */
  readonly replyTo?: ComposerReplyTo;
  /**
   * New message opened a conversation they already have: a new email, under its own subject, not a reply to the ones
   * above (the owner, 2 Dec 2026: "why is it a reply box? i didn't hit reply").
   */
  readonly fresh?: boolean;
  /** Once the person sends their version. */
  readonly onSent?: () => void;
}

/** Reply or Reply all on one email in the thread (the owner, 2 Dec 2026). */
export interface ComposerReplyTo {
  readonly messageId: string;
  /** The email's own subject, for "Replying to “…”". */
  readonly subject: string | null;
  readonly all: boolean;
  /** Reply all: everyone else on it, the business's own addresses among them (the box takes those out). */
  readonly people: readonly string[];
}

const drafts = new Map<string, ComposerDraft>();
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());
const subscribe = (onChange: () => void) => {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
};

export function handDraft(conversationId: string, draft: Omit<ComposerDraft, 'id'>): void {
  drafts.set(conversationId, { ...draft, id: crypto.randomUUID() });
  notify();
}

export function dropDraft(conversationId: string): void {
  if (drafts.delete(conversationId)) notify();
}

/** The draft waiting for this conversation's composer, if any. */
export function useComposerDraft(conversationId: string): ComposerDraft | null {
  return useSyncExternalStore(
    subscribe,
    () => drafts.get(conversationId) ?? null,
    () => null,
  );
}
