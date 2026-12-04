/**
 * Reviews on the business's own website, worked out the same in the editor's preview, on the public page and for the
 * Assistant (reviews/widgets.ts, HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md part 4). Honest by design (the owner,
 * 2026-12-04): a layout may filter by stars, but its average and count stay the true ones, and it says it's filtered.
 */
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_REVIEW_WIDGET_SETTINGS,
  passesStars,
  pickWidgetReviews,
  reviewWidgetPath,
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
    expect(widgetFilterWords({ minStars: 1, wordsOnly: false })).toBeNull();
    expect(widgetFilterWords({ minStars: 4, wordsOnly: false })).toBe(
      'Showing reviews 4 stars and up',
    );
    expect(widgetFilterWords({ minStars: 5, wordsOnly: true })).toBe(
      'Showing reviews 5 stars and up, with words',
    );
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
