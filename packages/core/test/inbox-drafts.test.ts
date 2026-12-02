/**
 * Half-written replies kept while the person looks elsewhere (1 Dec 2026): which are kept, which go, and reading back a
 * copy of any shape. The web keeps them in the browser and the phone while the app is open; both follow these rules.
 */
import { describe, expect, it } from 'vitest';
import {
  COMPOSER_DRAFTS_KEPT,
  composerDraftKey,
  draftWorthKeeping,
  nextComposerDrafts,
  readComposerDraft,
  type ComposerDraft,
} from '../src/index';

const DAY = 24 * 60 * 60 * 1000;
const now = Date.UTC(2026, 11, 1, 22, 0);

describe('half-written replies', () => {
  it('keeps words, a subject or a Cc, and not spaces alone', () => {
    expect(draftWorthKeeping({ text: '  ' })).toBe(false);
    expect(draftWorthKeeping({ text: 'On my way' })).toBe(true);
    expect(draftWorthKeeping({ text: '', subject: 'Your quote' })).toBe(true);
    expect(draftWorthKeeping({ text: '', cc: 'sam@example.com' })).toBe(true);
  });

  it('reads back a good copy, and nothing from a broken, empty or stale one', () => {
    expect(readComposerDraft({ text: 'Hi', at: now - DAY, mode: 'email' }, now)).toEqual({
      text: 'Hi',
      at: now - DAY,
      mode: 'email',
    });
    expect(readComposerDraft({ text: 'Hi', at: now, mode: 'fax' }, now)).toEqual({
      text: 'Hi',
      at: now,
    });
    expect(readComposerDraft(null, now)).toBeNull();
    expect(readComposerDraft('Hi', now)).toBeNull();
    expect(readComposerDraft({ text: 3, at: now }, now)).toBeNull();
    expect(readComposerDraft({ text: ' ', at: now }, now)).toBeNull();
    expect(readComposerDraft({ text: 'Hi', at: now - 31 * DAY }, now)).toBeNull();
  });

  it('writes one, clears one, and lets stale ones go', () => {
    const kept: Record<string, ComposerDraft> = {
      'c:old': { text: 'old', at: now - 40 * DAY },
      'c:a': { text: 'a', at: now - DAY },
    };
    const written = nextComposerDrafts(kept, 'c:b', { text: 'b', at: now }, now);
    expect(Object.keys(written)).toEqual(['c:b', 'c:a']);
    expect(Object.keys(nextComposerDrafts(written, 'c:a', null, now))).toEqual(['c:b']);
    expect(Object.keys(nextComposerDrafts(written, 'c:a', { text: '', at: now }, now))).toEqual([
      'c:b',
    ]);
  });

  it('keeps the newest when there are too many', () => {
    let all: Record<string, ComposerDraft> = {};
    for (let i = 0; i < COMPOSER_DRAFTS_KEPT + 5; i++)
      all = nextComposerDrafts(all, `c:${i}`, { text: `${i}`, at: now - 1000 + i }, now);
    expect(Object.keys(all)).toHaveLength(COMPOSER_DRAFTS_KEPT);
    expect(all['c:0']).toBeUndefined();
    expect(all[`c:${COMPOSER_DRAFTS_KEPT + 4}`]).toBeDefined();
  });

  it('names where a draft was written', () => {
    expect(composerDraftKey.conversation('x')).toBe('c:x');
  });
});
