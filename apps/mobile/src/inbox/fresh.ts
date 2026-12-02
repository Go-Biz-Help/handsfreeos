/**
 * New message's new email (the owner, 2 Dec 2026: "why is it a reply box? i didn't hit reply"). Opening a conversation
 * they already have, the box starts on a new email under its own subject, not a reply to the ones above it. The sheet
 * marks the conversation it opens; the conversation's screen reads the mark as it opens, then clears it.
 */
const waiting = new Set<string>();

/** The conversation New message is about to open starts on a new email. */
export function startFresh(conversationId: string): void {
  waiting.add(conversationId);
}

/** Whether it was marked (read as many times as React likes; `clearFresh` lets it go). */
export function isFresh(conversationId: string): boolean {
  return waiting.has(conversationId);
}

export function clearFresh(conversationId: string): void {
  waiting.delete(conversationId);
}
