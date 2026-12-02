/**
 * Small comforts (1 Dec 2026): the ask-first box's words from a question written as one string, and links to an
 * address in the maps app.
 */
import { describe, expect, it } from 'vitest';
import {
  askFirstOf,
  goPathOf,
  mapsHref,
  newThingsFor,
  nextViewed,
  readViewed,
  VIEWED_KEPT,
} from '../src/index';

describe('the ask-first box', () => {
  it('splits the question from the rest and picks the yes button from its verb', () => {
    expect(
      askFirstOf('Archive Widget? It stays on every document it’s already on, and stops showing.'),
    ).toEqual({
      title: 'Archive Widget?',
      body: 'It stays on every document it’s already on, and stops showing.',
      yes: 'Archive',
      danger: false,
    });
    expect(
      askFirstOf('Remove sam@acme.com and the mail on it? It can’t be brought back.'),
    ).toMatchObject({
      title: 'Remove sam@acme.com and the mail on it?',
      yes: 'Remove',
      danger: true,
    });
  });

  it('never asks about cancelling with a Cancel button', () => {
    expect(askFirstOf('Cancel the showing Tue 3 PM? Dana hears now.')).toEqual({
      title: 'Cancel the showing Tue 3 PM?',
      body: 'Dana hears now.',
      yes: 'Cancel it',
      no: 'Keep it',
      danger: true,
    });
  });

  it('keeps a question mark inside a word, and words with no verb it knows', () => {
    expect(askFirstOf('Restoring drops your unsaved changes. Go ahead?')).toEqual({
      title: 'Restoring drops your unsaved changes. Go ahead?',
      danger: false,
    });
    expect(askFirstOf('Take Sam off the waitlist?')).toEqual({
      title: 'Take Sam off the waitlist?',
      danger: false,
    });
    expect(askFirstOf('Delete “What?now”? Gone for good.')).toMatchObject({
      title: 'Delete “What?now”?',
      body: 'Gone for good.',
      yes: 'Delete',
    });
  });
});

describe('maps links', () => {
  it('opens Apple Maps on Apple devices and Google Maps elsewhere', () => {
    expect(mapsHref(' 12 Main St, Austin TX ', true)).toBe(
      'https://maps.apple.com/?q=12%20Main%20St%2C%20Austin%20TX',
    );
    expect(mapsHref('12 Main St', false)).toBe(
      'https://www.google.com/maps/search/?api=1&query=12%20Main%20St',
    );
  });
});

describe('recently viewed', () => {
  const v = (id: string, at: number) =>
    ({ kind: 'person', id, name: `P ${id}`, href: `/app/w/x/customers/people/${id}`, at }) as const;

  it('moves the one opened to the top, once, and keeps the newest few', () => {
    let list = readViewed([]);
    for (let i = 0; i < VIEWED_KEPT + 3; i++) list = nextViewed(list, v(`${i}`, i));
    expect(list).toHaveLength(VIEWED_KEPT);
    expect(list[0]!.id).toBe(`${VIEWED_KEPT + 2}`);
    list = nextViewed(list, v('5', 100));
    expect(list[0]).toMatchObject({ id: '5', at: 100 });
    expect(list.filter((x) => x.id === '5')).toHaveLength(1);
  });

  it('reads back only whole entries', () => {
    expect(readViewed('nope')).toEqual([]);
    expect(
      readViewed([
        v('a', 1),
        { kind: 'deal', id: 'b', name: 'B', href: '/x', at: 1 },
        { ...v('c', 1), href: 'https://evil' },
      ]),
    ).toEqual([v('a', 1)]);
  });
});

describe('New and the go-to keys', () => {
  it('offers only what the person may make or open', () => {
    expect(newThingsFor([])).toEqual(['task']);
    expect(
      newThingsFor(['records.write', 'inbox.use', 'appointments.write', 'money.bill']),
    ).toEqual(['contact', 'message', 'task', 'appointment', 'invoice', 'estimate']);
    expect(goPathOf('i', [])).toBeNull();
    expect(goPathOf('I', ['inbox.use'])).toBe('/inbox');
    expect(goPathOf('h', [])).toBe('');
    expect(goPathOf('z', [])).toBeNull();
  });
});
