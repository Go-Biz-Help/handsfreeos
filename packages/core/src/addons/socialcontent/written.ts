/**
 * Write a post's list of what it wrote, on the web and the phone (the owner, 30 Nov 2026): each post's Post now, and
 * Post all now for those that can go. The two screens read this, so they decide alike. Browser-safe and pure.
 */
import { canPostNow, postNowNeeds, type PostingNetwork } from './calendar';
import type { Content } from './content-shapes';
import { SOCIALCONTENT_WORDS as W } from './words';

/** One post Write a post wrote, as the worker answers it: where it went, and whether it waits for the person's photo. */
export interface WrittenPost {
  readonly postId: string;
  readonly network: PostingNetwork;
  readonly title: string;
  readonly postAt: string | null;
  readonly ownPhoto: boolean;
}

/** Post now pressed on written posts: those still being asked for, and how each went (null: it's going up). */
export interface PostNowPresses {
  readonly sending: ReadonlySet<string>;
  readonly sent: ReadonlyMap<string, string | null>;
}

/**
 * Where one written post stands with Post now: `ready` to press; `sending`; `blocked`, greyed, with what it's missing;
 * `none`, with no button (going up, gone up, didn't post, waiting for the person's own photo, or no longer waiting).
 * `photo` is whether it still waits for the person's own photo. Its line says it's going up, why it couldn't go, or
 * what it's missing.
 */
export interface WrittenRow {
  readonly postId: string;
  readonly go: 'ready' | 'sending' | 'blocked' | 'none';
  readonly photo: boolean;
  readonly line: { readonly text: string; readonly tone: 'good' | 'bad' | 'warn' } | null;
}

/**
 * A written post's row, from the worker's answer and the post as the Calendar has it now (`now`, when it's on the days
 * shown, which tells whether the person's photo is on it yet and what it still needs). Without it, the press is left
 * to the server, whose refusal says what's missing.
 */
export function writtenRow(
  p: WrittenPost,
  now: Content | undefined,
  presses: PostNowPresses,
): WrittenRow {
  const postId = p.postId;
  const photo = p.ownPhoto && (!now || now.pictures.length === 0);
  if (presses.sending.has(postId)) return { postId, go: 'sending', photo, line: null };
  if (now?.state === 'posting' || now?.state === 'posted')
    return {
      postId,
      go: 'none',
      photo: false,
      line: { text: W.post.states[now.state], tone: 'good' },
    };
  if (now?.state === 'failed')
    return {
      postId,
      go: 'none',
      photo: false,
      line: { text: now.failure ?? W.post.states.failed, tone: 'bad' },
    };
  const refused = presses.sent.get(postId);
  if (refused === null)
    return { postId, go: 'none', photo, line: { text: W.calendar.goingUp, tone: 'good' } };
  if (photo || (now && !canPostNow(now))) return { postId, go: 'none', photo, line: null };
  const needs = now ? postNowNeeds(now) : null;
  const line = refused
    ? { text: refused, tone: 'bad' as const }
    : needs
      ? { text: needs, tone: 'warn' as const }
      : null;
  return { postId, go: needs ? 'blocked' : 'ready', photo, line };
}
