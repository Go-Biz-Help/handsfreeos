/**
 * Where Social Outreach's pushes open (docs/outreach.md, decision 202): straight at what each is about. The owner, 3 Dec
 * 2026, after "Threads comment to OK" opened Needs you's In your hands: "every notification should take you directly
 * to what it’s referencing".
 */
import { NO_KINDS } from '@hfos/core/addons/outreach/waiting-words';
import {
  bundlePart,
  needsYouHref,
  readItem,
  todayHref,
} from '@hfos/core/addons/outreach/push-links';
import { describe, expect, it } from 'vitest';

const ID = '0b6f0c8e-3c1d-4d55-9b7e-5f1d2a9c4e11';

describe('Social Outreach’s push links', () => {
  it('open Needs you at the part a thing waits in, and the thing itself', () => {
    expect(needsYouHref('comment', ID)).toBe(`/a/outreach?view=waiting&part=comment&item=${ID}`);
    expect(needsYouHref('autopilot')).toBe('/a/outreach?view=waiting&part=autopilot');
    // The address every phone build reads: one from before `part` opens Needs you all the same.
    expect(needsYouHref()).toBe('/a/outreach?view=waiting');
  });

  it('open Today on its network, at a part and a row, Facebook named too', () => {
    expect(todayHref({ net: 'threads', part: 'list', item: ID })).toBe(
      `/a/outreach?view=today&net=threads&part=list&item=${ID}`,
    );
    // The network picked last on the web never stands in for Facebook's.
    expect(todayHref({ net: 'facebook' })).toBe('/a/outreach?view=today&net=facebook');
    // The Overview is Today's own: no part.
    expect(todayHref({ part: 'overview' })).toBe('/a/outreach?view=today');
  });

  it('open the bundled push at the part of what it counts first', () => {
    const kinds = (message: number, need: number) => ({
      ...NO_KINDS,
      message: { count: message, newestAt: null },
      need: { count: need, newestAt: null },
    });
    expect(bundlePart(kinds(3, 2), 1)).toBe('message');
    // Every message a comment: the Comments part (decision 196).
    expect(bundlePart(kinds(2, 0), 2)).toBe('comment');
    expect(bundlePart(kinds(0, 2))).toBe('need');
    expect(bundlePart(kinds(0, 0))).toBeNull();
  });

  it('read only an id from an address', () => {
    expect(readItem(ID.toUpperCase())).toBe(ID);
    expect(readItem('../settings')).toBeNull();
    expect(readItem(undefined)).toBeNull();
  });
});
