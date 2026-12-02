/**
 * A half-written reply, kept while the person looks at something else (the owner, 1 Dec 2026, from a list of small
 * comforts: "Start a reply in the Inbox, click another conversation, and the text is gone").
 *
 * Each device keeps its own: the web in the browser, the phone while the app is open. Nothing goes to the server, so a
 * draft is never seen by a teammate and never sent by accident. The rules are here so the web and the phone keep and
 * drop the same ones. Browser-safe.
 */

/** What a reply box holds that's worth getting back. */
export interface ComposerDraft {
  readonly text: string;
  /** An email's subject, when the person changed it. */
  readonly subject?: string;
  /** An email's Cc line. */
  readonly cc?: string;
  /** Written as a text or an email, where the box can switch. */
  readonly mode?: 'sms' | 'email';
  /** When it was last typed into (ms since 1970). */
  readonly at: number;
}

/** A draft not touched for this long is let go: whatever it was answering has likely moved on. */
export const COMPOSER_DRAFT_DAYS = 30;

/** The most drafts one person keeps in one business on one device; the oldest go first. */
export const COMPOSER_DRAFTS_KEPT = 50;

/** Whether a box holds anything worth keeping: words, a subject or a Cc. Spaces alone are nothing. */
export function draftWorthKeeping(d: Pick<ComposerDraft, 'text' | 'subject' | 'cc'>): boolean {
  return !!(d.text.trim() || d.subject?.trim() || d.cc?.trim());
}

/** Whether a kept draft is still worth offering at `now`. */
export function draftStillFresh(d: Pick<ComposerDraft, 'at'>, now: number): boolean {
  return now - d.at < COMPOSER_DRAFT_DAYS * 24 * 60 * 60 * 1000;
}

/**
 * Reads back what was kept, whatever shape it is in: a hand-edited or older copy gives null rather than an error.
 */
export function readComposerDraft(raw: unknown, now: number): ComposerDraft | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.text !== 'string' || typeof r.at !== 'number') return null;
  const d: ComposerDraft = {
    text: r.text,
    at: r.at,
    ...(typeof r.subject === 'string' ? { subject: r.subject } : {}),
    ...(typeof r.cc === 'string' ? { cc: r.cc } : {}),
    ...(r.mode === 'sms' || r.mode === 'email' ? { mode: r.mode } : {}),
  };
  return draftWorthKeeping(d) && draftStillFresh(d, now) ? d : null;
}

/**
 * The drafts to keep after one is written or cleared: stale and empty ones go, then the oldest beyond
 * COMPOSER_DRAFTS_KEPT. `drafts` maps where each was written (`composerDraftKey`) to it.
 */
export function nextComposerDrafts(
  drafts: Readonly<Record<string, ComposerDraft>>,
  key: string,
  draft: ComposerDraft | null,
  now: number,
): Record<string, ComposerDraft> {
  const all: [string, ComposerDraft][] = Object.entries(drafts).filter(
    ([k, d]) => k !== key && draftWorthKeeping(d) && draftStillFresh(d, now),
  );
  if (draft && draftWorthKeeping(draft)) all.push([key, draft]);
  all.sort((a, b) => b[1].at - a[1].at);
  return Object.fromEntries(all.slice(0, COMPOSER_DRAFTS_KEPT));
}

/**
 * Where a draft was written: a conversation's reply box, in the Inbox or in the message sheet on the customer's page
 * (the same box, so a reply started on one is found on the other).
 */
export const composerDraftKey = {
  conversation: (conversationId: string) => `c:${conversationId}`,
} as const;

export const MY_DRAFT_WORDS = {
  /** On a conversation's row in the list, where a reply was started and not sent. */
  tag: 'Draft',
  rowTitle: 'You started a reply here. It’s kept on this device until you send it.',
} as const;
