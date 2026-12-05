/**
 * A customer's new 5-star review as a social post (docs/socialcontent.md, "Posts from 5-star reviews"; docs/designstudio.md,
 * "A 5-star review as a post"), with no database: which reviews are drawn, how the picture shows them, the sizes asked
 * for, when each network's post goes, and what the writer is told.
 */
import { describe, expect, it } from 'vitest';
import { localInstant, zonedParts } from '../../src/calendar/engine/zoned';
import { DesignDoc } from '../../src/addons/design/doc';
import {
  reviewDesignDoc,
  reviewDesignName,
  reviewDesignSize,
  reviewDrawable,
  reviewWhoLine,
} from '../../src/addons/design/review';
import type { StarterFill } from '../../src/addons/design/starters';
import { CALENDAR, planOf } from '../../src/addons/socialcontent/calendar';
import {
  REVIEW_POSTS,
  reviewPostAsk,
  reviewPostAt,
  reviewPostNetworks,
  reviewPostSizes,
} from '../../src/addons/socialcontent/reviews';
import type { Slot, TakenPost } from '../../src/addons/socialcontent/schedule';
import { reviewerShown, reviewQuoteShown } from '../../src/reviews/quote';

const TZ = 'America/Chicago';
/** Tuesday 10 November 2026, noon in Chicago. */
const NOW = Date.parse('2026-11-10T18:00:00Z');
const at = (date: string, clock: string) => localInstant(date, clock, TZ);
const clockOf = (t: number) => {
  const p = zonedParts(t, TZ);
  return `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
};

const WORDS =
  'Called them on a Sunday when our water heater burst. Jamal was here within the hour, explained everything, and the price was exactly what they said on the phone. Could not be happier!';

describe('which reviews become posts', () => {
  const kept = { provider: 'google', rating: 5, body: WORDS, shared: true, hidden: false };
  it('takes a public 5-star review with words, from Google or the business’s own page', () => {
    expect(reviewDrawable(kept)).toBe(true);
    expect(reviewDrawable({ ...kept, provider: 'own' })).toBe(true);
  });
  it('leaves out fewer stars, a private or hidden one, Facebook’s (no stars), and a few words alone', () => {
    expect(reviewDrawable({ ...kept, rating: 4 })).toBe(false);
    expect(reviewDrawable({ ...kept, shared: false })).toBe(false);
    expect(reviewDrawable({ ...kept, hidden: true })).toBe(false);
    expect(reviewDrawable({ ...kept, provider: 'facebook' })).toBe(false);
    expect(reviewDrawable({ ...kept, body: '  Great!  ' })).toBe(false);
    expect(reviewDrawable({ ...kept, body: null })).toBe(false);
  });
});

describe('how a review is shown', () => {
  it('keeps the customer’s words, spaces tidied, cut at a sentence’s end when they run long', () => {
    expect(reviewQuoteShown('  Great   work,\n fast too.  ')).toBe('Great work, fast too.');
    const cut = reviewQuoteShown(WORDS, 120);
    expect(cut).toBe('Called them on a Sunday when our water heater burst.');
    expect(WORDS.startsWith(cut)).toBe(true);
  });
  it('cuts at a word’s end with an ellipsis when no sentence ends near enough', () => {
    const cut = reviewQuoteShown(WORDS, 40);
    expect(cut.endsWith('…')).toBe(true);
    expect(cut.length).toBeLessThanOrEqual(40);
    expect(WORDS.startsWith(cut.slice(0, -1))).toBe(true);
    expect(reviewQuoteShown('Great work, really,,,, truly fast', 26)).toBe('Great work, really…');
    // A long run of commas is cut at once, not slowly.
    const started = Date.now();
    expect(reviewQuoteShown(`${','.repeat(50_000)}xy z`, 50_003)).toHaveLength(50_003);
    expect(Date.now() - started).toBeLessThan(200);
  });
  it('shortens the reviewer to a first name and an initial', () => {
    expect(reviewerShown('Maria Gonzalez')).toBe('Maria G.');
    expect(reviewerShown('MARIA GONZALEZ')).toBe('Maria G.');
    expect(reviewerShown('sam')).toBe('Sam');
    expect(reviewerShown(null)).toBeNull();
    expect(reviewWhoLine({ authorName: 'Maria Gonzalez', provider: 'google' })).toBe(
      'Maria G., Google review',
    );
    expect(reviewWhoLine({ authorName: null, provider: 'google' })).toBe('A Google review');
    expect(reviewWhoLine({ authorName: 'Maria Gonzalez', provider: 'own' })).toBe('Maria G.');
    expect(reviewWhoLine({ authorName: null, provider: 'own' })).toBe('A happy customer');
    expect(reviewDesignName('Maria Gonzalez')).toBe('Maria’s 5-star review');
    expect(reviewDesignName(null)).toBe('A 5-star review');
  });
});

describe('the design', () => {
  const fill: StarterFill = {
    business: {
      name: 'Bayou Plumbing Co.',
      phone: '(504) 555-0142',
      website: 'bayouplumbing.example',
      address: null,
      license: null,
    },
    kit: { color: '#e2572b', font: 'Poppins', logo: null },
    industry: 'plumbing',
  };
  const review = { body: WORDS, authorName: 'Maria Gonzalez', provider: 'google' as const };
  const sizes = [
    { width: 1080, height: 1440 },
    { width: 1080, height: 1350 },
  ];

  it('is the Customer review template, a page for each size, each saying its size', () => {
    const doc = reviewDesignDoc(fill, review, sizes)!;
    expect(DesignDoc.safeParse(doc).success).toBe(true);
    expect(doc.pages.map((p) => [p.size?.width, p.size?.height])).toEqual([
      [1080, 1440],
      [1080, 1350],
    ]);
    // 1080 by 1350 is the ready Post size; 1080 by 1440 is a size of its own.
    expect(doc.pages[1]!.size?.sizeKey).toBe('post');
    expect(reviewDesignSize(sizes[0]!).sizeKey).toBeNull();
  });

  it('has the review’s own words and who wrote it, not the made-up ones', () => {
    const doc = reviewDesignDoc(fill, review, sizes)!;
    const text = JSON.stringify(doc);
    expect(text).toContain(reviewQuoteShown(WORDS));
    expect(text).toContain('Maria G., Google review');
  });

  it('keeps every page’s and layer’s id its own, across the pages', () => {
    const doc = reviewDesignDoc(fill, review, sizes)!;
    const pages = doc.pages.map((p) => p.id);
    const layers = doc.pages.flatMap((p) => p.layers.map((l) => l.id));
    expect(new Set(pages).size).toBe(pages.length);
    expect(new Set(layers).size).toBe(layers.length);
    for (const id of [...pages, ...layers]) expect(id).toMatch(/^[a-z0-9]{8,20}$/);
    // A group on the second page points at that page's own layers.
    for (const l of doc.pages[1]!.layers)
      if (l.group)
        expect(doc.pages[1]!.layers.some((x) => x.id === l.group || x.group === l.group)).toBe(
          true,
        );
  });

  it('is nothing with no size asked for', () => {
    expect(reviewDesignDoc(fill, review, [])).toBeNull();
  });
});

describe('the networks and sizes', () => {
  it('are the networks with posts in the plan, Instagram 3:4 and the rest 4:5, each size asked for once', () => {
    const networks = reviewPostNetworks(planOf({}));
    expect(networks).toEqual([
      { network: 'instagram', width: 1080, height: 1440 },
      { network: 'facebook', width: 1080, height: 1350 },
      { network: 'linkedin', width: 1080, height: 1350 },
    ]);
    expect(reviewPostSizes(networks)).toEqual([
      { width: 1080, height: 1440 },
      { width: 1080, height: 1350 },
    ]);
  });
  it('are none when the plan has no posts', () => {
    const off = planOf({
      instagram: { mode: 'ai', perWeek: 0 },
      facebook: { mode: 'ai', perWeek: 0 },
      linkedin: { mode: 'ai', perWeek: 0 },
    });
    expect(reviewPostNetworks(off)).toEqual([]);
    expect(reviewPostSizes([])).toEqual([]);
  });
});

describe('when each post goes', () => {
  const plan = planOf({
    facebook: { mode: 'ai', perWeek: 3, from: '09:00', to: '17:00', time: '12:00' },
  }).facebook;
  const slot = (date: string, clock: string): Slot => ({
    network: 'facebook',
    date,
    at: at(date, clock),
    trying: false,
  });
  const post = (date: string, clock: string, over: Partial<TakenPost> = {}): TakenPost => ({
    network: 'facebook',
    postAt: new Date(at(date, clock)).toISOString(),
    state: 'ready',
    ...over,
  });
  const base = { network: 'facebook' as const, plan, timeZone: TZ, now: NOW };

  it('takes the plan’s next open place when it’s within a few days', () => {
    const t = reviewPostAt({
      ...base,
      slots: [slot('2026-11-12', '12:00'), slot('2026-11-16', '12:00')],
      taken: [],
    });
    expect(t).toBe(at('2026-11-12', '12:00'));
  });

  it('otherwise goes tomorrow at the plan’s time, an hour later while another post is near', () => {
    const far = [slot('2026-11-20', '12:00')];
    expect(reviewPostAt({ ...base, slots: far, taken: [] })).toBe(at('2026-11-11', '12:00'));
    const t = reviewPostAt({ ...base, slots: far, taken: [post('2026-11-11', '12:30')] });
    expect(clockOf(t!)).toBe('14:00');
    // A skipped post leaves its place open.
    expect(
      reviewPostAt({
        ...base,
        slots: far,
        taken: [post('2026-11-11', '12:00', { state: 'skipped' })],
      }),
    ).toBe(at('2026-11-11', '12:00'));
  });

  it('keeps to the hours AI picks posts between', () => {
    const busy = ['12:00', '13:00', '14:00', '15:00', '16:00'].map((c) => post('2026-11-11', c));
    // Past 5 PM is out of the plan's hours, so it goes earlier in the day; with only 3 a day allowed, the next day.
    const t = reviewPostAt({ ...base, slots: [], taken: busy.slice(0, 2) });
    expect(clockOf(t!)).toBe('14:00');
    const full = reviewPostAt({ ...base, slots: [], taken: busy.slice(0, CALENDAR.perDayMost) });
    expect(new Date(full!).toISOString().slice(0, 10)).toBe('2026-11-12');
  });

  it('waits with no day when the week ahead is full', () => {
    const taken: TakenPost[] = [];
    for (let d = 11; d <= 10 + REVIEW_POSTS.days; d++)
      for (const c of ['09:00', '12:00', '15:00']) taken.push(post(`2026-11-${d}`, c));
    expect(reviewPostAt({ ...base, slots: [], taken })).toBeNull();
  });
});

describe('what the writer is told', () => {
  it('is a thank-you, quoting the review, never asking for it to be copied out, within a direction’s room', () => {
    const ask = reviewPostAsk({ firstName: 'Maria', body: WORDS, provider: 'google' });
    expect(ask).toMatch(/^Thank Maria for the 5-star review they left on Google\./);
    expect(ask).toContain('don’t copy it out');
    expect(ask).toContain(`“${reviewQuoteShown(WORDS, REVIEW_POSTS.quoteMost)}”`);
    expect(ask.length).toBeLessThanOrEqual(CALENDAR.askMost);
    const long = reviewPostAsk({ firstName: null, body: WORDS.repeat(6), provider: 'own' });
    expect(long).toMatch(/^Thank a customer for the 5-star review they left on our review page\./);
    expect(long.length).toBeLessThanOrEqual(CALENDAR.askMost);
  });
});
