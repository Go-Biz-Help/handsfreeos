/**
 * Reviews on the business's own website, worked out the same in the editor's preview, on the public page and for the
 * Assistant (reviews/widgets.ts, HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md part 4). Honest by design (the owner,
 * 2026-12-04): a layout may filter by stars, but its average and count stay the true ones, and it says it's filtered.
 */
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_REVIEW_WIDGET_SETTINGS,
  isCornerLayout,
  mentionsMatcher,
  passesStars,
  pickWidgetReviews,
  REVIEW_WIDGET_BUILDERS,
  ReviewWidgetSettings,
  reviewWidgetPath,
  reviewWidgetShortcode,
  reviewWidgetSnippet,
  widgetFilterWords,
  widgetHeadline,
  widgetSummaryOf,
  widgetSummaryWords,
  type WidgetCandidate,
} from '../src';

const r = (id: string, o: Partial<WidgetCandidate> = {}): WidgetCandidate => ({
  id,
  provider: 'google',
  rating: 5,
  sentiment: null,
  body: 'Good.',
  postedAt: '2026-12-01T00:00:00Z',
  hidden: false,
  ...o,
});

describe('which reviews a layout shows', () => {
  it('counts a Facebook recommendation as passing any stars, and a “doesn’t recommend” only at 1', () => {
    expect(passesStars({ rating: 4, sentiment: null }, 4)).toBe(true);
    expect(passesStars({ rating: 3, sentiment: null }, 4)).toBe(false);
    expect(passesStars({ rating: null, sentiment: 'positive' }, 5)).toBe(true);
    expect(passesStars({ rating: null, sentiment: 'negative' }, 2)).toBe(false);
    expect(passesStars({ rating: null, sentiment: 'negative' }, 1)).toBe(true);
  });

  it('puts picked ones first only if they pass, never shows a hidden one, and stops at how many', () => {
    const list = [
      r('a'),
      r('b', { rating: 2 }),
      r('c', { hidden: true }),
      r('d', { provider: 'own', body: null }),
      r('e', { provider: 'facebook', rating: null, sentiment: 'positive' }),
    ];
    const s = { ...DEFAULT_REVIEW_WIDGET_SETTINGS, minStars: 4, pinned: ['d', 'b', 'c'] };
    expect(pickWidgetReviews(list, s).map((x) => x.id)).toEqual(['d', 'a', 'e']);
    expect(pickWidgetReviews(list, { ...s, wordsOnly: true }).map((x) => x.id)).toEqual(['a', 'e']);
    expect(pickWidgetReviews(list, { ...s, sources: ['google'] }).map((x) => x.id)).toEqual(['a']);
    expect(pickWidgetReviews(list, { ...s, maxCount: 1 }).map((x) => x.id)).toEqual(['d']);
  });

  it('shows only ones that mention a word or a name, whole, whatever its case or accents', () => {
    const mentions = mentionsMatcher(['Mike', 'José', 'front desk']);
    expect(mentions('Mike’s team was great')).toBe(true);
    expect(mentions('ask for MIKE')).toBe(true);
    expect(mentions('Mikey fixed it')).toBe(false);
    expect(mentions('Michael fixed it')).toBe(false);
    expect(mentions('Thanks jose!')).toBe(true);
    expect(mentions('The front   desk was kind')).toBe(true);
    expect(mentions(null)).toBe(false);
    // Nothing to look for: any review passes, words or none.
    expect(mentionsMatcher([])(null)).toBe(true);
    expect(mentionsMatcher(['  '])('anything')).toBe(true);
    // A word with a regex's characters in it is just a word.
    expect(mentionsMatcher(['a+b'])('we liked a+b a lot')).toBe(true);
    expect(mentionsMatcher(['a+b'])('we liked aab')).toBe(false);
  });

  it('keeps picked ones to the words too, and never shows a hidden one that mentions them', () => {
    const list = [
      r('a', { body: 'Sarah was quick' }),
      r('b', { body: 'Fast and clean' }),
      r('c', { body: 'Sarah again', hidden: true }),
      r('d', { body: 'Mike was late' }),
    ];
    const s = {
      ...DEFAULT_REVIEW_WIDGET_SETTINGS,
      keywords: ['sarah', 'fast'],
      pinned: ['d', 'b'],
    };
    expect(pickWidgetReviews(list, s).map((x) => x.id)).toEqual(['b', 'a']);
  });
});

describe('the average and count beside them', () => {
  const totals = {
    google: { starSum: 45, starred: 10, recommended: 0, notRecommended: 0 },
    own: { starSum: 8, starred: 2, recommended: 0, notRecommended: 0 },
    facebook: { starSum: 0, starred: 0, recommended: 11, notRecommended: 1 },
  };

  it('are the true ones for the sources shown, whatever the star filter', () => {
    expect(widgetSummaryOf(totals, ['google', 'own', 'facebook'])).toEqual({
      average: 4.4,
      starred: 12,
      recommended: 11,
      notRecommended: 1,
      total: 24,
    });
    expect(widgetSummaryOf(totals, ['own']).average).toBe(4);
    expect(widgetSummaryOf(totals, ['facebook']).average).toBeNull();
  });

  it('read as a person says them', () => {
    const all = widgetSummaryOf(totals, ['google', 'own', 'facebook']);
    expect(widgetSummaryWords(all)).toBe('4.4 from 12 reviews, and 12 on Facebook');
    expect(widgetHeadline(all)).toEqual({
      average: '4.4',
      line: 'from 12 reviews, and 12 on Facebook',
    });
    const fb = widgetSummaryOf(totals, ['facebook']);
    expect(widgetHeadline(fb)).toEqual({
      average: null,
      line: '11 of 12 recommend us on Facebook',
    });
    expect(widgetHeadline(widgetSummaryOf({}, ['google']))).toEqual({ average: null, line: null });
  });

  it('say when a layout shows only some, so it never passes for all of them', () => {
    const none: string[] = [];
    expect(widgetFilterWords({ minStars: 1, wordsOnly: false, keywords: none })).toBeNull();
    expect(widgetFilterWords({ minStars: 4, wordsOnly: false, keywords: none })).toBe(
      'Showing reviews 4 stars and up',
    );
    expect(widgetFilterWords({ minStars: 5, wordsOnly: true, keywords: none })).toBe(
      'Showing reviews 5 stars and up, with words',
    );
    expect(widgetFilterWords({ minStars: 1, wordsOnly: false, keywords: ['Mike'] })).toBe(
      'Showing reviews that mention “Mike”',
    );
    expect(
      widgetFilterWords({ minStars: 4, wordsOnly: false, keywords: ['Mike', 'Sarah', 'fast'] }),
    ).toBe('Showing reviews 4 stars and up, that mention “Mike”, “Sarah” or “fast”');
    expect(
      widgetFilterWords({ minStars: 1, wordsOnly: false, keywords: ['a', 'b', 'c', 'd', 'e'] }),
    ).toBe('Showing reviews that mention “a”, “b”, “c” or 2 more');
  });
});

describe('the code a business pastes', () => {
  it('frames the layout’s page and loads the line that fits it from the app’s own address', () => {
    const path = reviewWidgetPath('lone-star', 'w1');
    expect(path).toBe('/r/lone-star/w/w1');
    const code = reviewWidgetSnippet({
      publicUrl: `https://go.lonestar.com${path}`,
      appOrigin: 'https://app.handsfreeos.com',
      name: 'Our "best" reviews',
      layout: 'badge',
    });
    expect(code).toContain('src="https://go.lonestar.com/r/lone-star/w/w1?embed=1"');
    expect(code).toContain('title="Our &quot;best&quot; reviews"');
    expect(code).toContain('height="90"');
    expect(code).toContain('<script src="https://app.handsfreeos.com/embed/v1/reviews.js" async>');
  });
});

describe('a floating badge or a pop-up', () => {
  it('sits in a corner of every page, so its code is one line for every page', () => {
    expect(isCornerLayout('floating')).toBe(true);
    expect(isCornerLayout('popup')).toBe(true);
    expect(isCornerLayout('badge')).toBe(false);
    const code = reviewWidgetSnippet({
      publicUrl: 'https://go.lonestar.com/r/lone-star/w/w1',
      appOrigin: 'https://app.handsfreeos.com',
      name: 'Reviews & more',
      layout: 'popup',
    });
    expect(code).toBe(
      '<script src="https://app.handsfreeos.com/embed/v1/reviews-float.js" data-src="https://go.lonestar.com/r/lone-star/w/w1?embed=1" data-title="Reviews &amp; more" async></script>',
    );
    expect(code).not.toContain('<iframe');
  });

  it('starts in the bottom right, looking for nothing in particular', () => {
    expect(DEFAULT_REVIEW_WIDGET_SETTINGS.corner).toBe('right');
    expect(DEFAULT_REVIEW_WIDGET_SETTINGS.keywords).toEqual([]);
  });

  it('takes 10 words to look for at most, each under 40 letters', () => {
    const base = { ...DEFAULT_REVIEW_WIDGET_SETTINGS };
    expect(ReviewWidgetSettings.safeParse({ ...base, keywords: ['Mike'] }).success).toBe(true);
    const many = ReviewWidgetSettings.safeParse({
      ...base,
      keywords: Array.from({ length: 11 }, (_, i) => `w${i}`),
    });
    expect(many.success).toBe(false);
    expect(many.error?.issues[0]?.message).toBe('Look for 10 words or names at most.');
    expect(ReviewWidgetSettings.safeParse({ ...base, keywords: ['x'.repeat(41)] }).success).toBe(
      false,
    );
  });
});

describe('putting it on a site builder', () => {
  it('gives WordPress’s shortcode with the layout’s address', () => {
    expect(reviewWidgetShortcode('https://go.lonestar.com/r/lone-star/w/w1')).toBe(
      '[handsfreeos_reviews url="https://go.lonestar.com/r/lone-star/w/w1"]',
    );
  });

  it('has steps both ways for WordPress, Wix and Squarespace, and for any other site', () => {
    for (const key of ['wordpress', 'wix', 'squarespace', 'other']) {
      const b = REVIEW_WIDGET_BUILDERS.find((x) => x.key === key);
      expect(b?.inPage.length).toBeGreaterThan(1);
      expect(b?.corner.length).toBeGreaterThan(1);
    }
  });
});
