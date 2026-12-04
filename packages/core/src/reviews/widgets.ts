/**
 * Reviews on the business's own website (HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md part 4): the layouts, their words,
 * which reviews a layout shows, the honest average and count beside them, and the snippet that puts one on a site.
 * Browser-safe, so the editor's preview, the public page and the Assistant all work it out the same way.
 *
 * Honest by design (the owner, 2026-12-04): a layout may show only reviews with at least so many stars, but its
 * average and count are always the true ones for the sources it shows, and it never says "all reviews" when it's
 * filtered. Private feedback never shows, and neither does a review hidden from the website.
 */
import type {
  ReviewHiddenReasonName,
  ReviewSourceName,
  ReviewWidgetLayoutName,
  ReviewWidgetSettingsShape,
} from '../schemas/review';

export const REVIEW_WIDGET_LAYOUT_WORDS: Readonly<
  Record<ReviewWidgetLayoutName, { readonly label: string; readonly about: string }>
> = {
  grid: { label: 'Grid', about: 'A wall of review cards.' },
  carousel: { label: 'Carousel', about: 'Cards in a row that slide, with arrows.' },
  list: { label: 'List', about: 'One review under another.' },
  badge: {
    label: 'Badge',
    about: 'A small “4.9 ★ from 132 reviews” that opens the reviews.',
  },
  spotlight: { label: 'Spotlight', about: 'One big review at a time.' },
};

/** A new layout: everything, newest first, with a Leave a review button and the business's own look. */
export const DEFAULT_REVIEW_WIDGET_SETTINGS: ReviewWidgetSettingsShape = {
  layout: 'grid',
  sources: ['google', 'facebook', 'own'],
  minStars: 1,
  wordsOnly: false,
  maxCount: 12,
  pinned: [],
  leaveReview: true,
  design: null,
  embedOrigins: [],
};

/**
 * Hidden from the website, and not counted in its average either: these were never a customer's review of the
 * business. A rude one, or one with someone's private details, was: its words stay off the website, its stars still
 * count, so hiding never improves the number (the FTC's rule on review suppression). The Reviews page counts the same.
 */
export const REVIEW_HIDDEN_NOT_COUNTED: readonly ReviewHiddenReasonName[] = [
  'spam',
  'not_about_us',
  'not_a_customer',
];

/** What a layout works its reviews out from. */
export interface WidgetCandidate {
  readonly id: string;
  readonly provider: ReviewSourceName;
  readonly rating: number | null;
  readonly sentiment: 'positive' | 'negative' | null;
  readonly body: string | null;
  readonly postedAt: string;
  readonly hidden: boolean;
}

/** Whether a review clears "at least N stars": a Facebook recommendation does; a "doesn't recommend" only at 1. */
export function passesStars(r: Pick<WidgetCandidate, 'rating' | 'sentiment'>, minStars: number) {
  if (r.rating !== null) return r.rating >= minStars;
  return r.sentiment === 'positive' || minStars <= 1;
}

/**
 * The reviews a layout shows, in order: the ones picked to go first (still only if they pass its rules), then the
 * newest. Never one hidden from the website. `candidates` come newest first.
 */
export function pickWidgetReviews<T extends WidgetCandidate>(
  candidates: readonly T[],
  s: Pick<ReviewWidgetSettingsShape, 'sources' | 'minStars' | 'wordsOnly' | 'maxCount' | 'pinned'>,
): T[] {
  const ok = (r: T) =>
    !r.hidden &&
    s.sources.includes(r.provider) &&
    passesStars(r, s.minStars) &&
    (!s.wordsOnly || !!r.body?.trim());
  const byId = new Map(candidates.map((r) => [r.id, r]));
  const first = s.pinned.map((id) => byId.get(id)).filter((r): r is T => !!r && ok(r));
  const picked = new Set(first.map((r) => r.id));
  const rest = candidates.filter((r) => !picked.has(r.id) && ok(r));
  return [...first, ...rest].slice(0, s.maxCount);
}

/** One source's numbers, as the server counts them. */
export interface WidgetSourceTotals {
  readonly starSum: number;
  readonly starred: number;
  readonly recommended: number;
  readonly notRecommended: number;
}

export interface WidgetSummary {
  /** The average of every star rating from the sources shown, to one place; null with none. */
  readonly average: number | null;
  /** How many star ratings that is. */
  readonly starred: number;
  /** Facebook's recommendations, when Facebook is shown. */
  readonly recommended: number;
  readonly notRecommended: number;
  /** Every public review from the sources shown. */
  readonly total: number;
}

/** The true average and count for the sources a layout shows, whatever its star filter. */
export function widgetSummaryOf(
  totals: Readonly<Partial<Record<ReviewSourceName, WidgetSourceTotals>>>,
  sources: readonly ReviewSourceName[],
): WidgetSummary {
  let starSum = 0;
  let starred = 0;
  let recommended = 0;
  let notRecommended = 0;
  for (const s of sources) {
    const t = totals[s];
    if (!t) continue;
    starSum += t.starSum;
    starred += t.starred;
    recommended += t.recommended;
    notRecommended += t.notRecommended;
  }
  return {
    average: starred ? Math.round((starSum / starred) * 10) / 10 : null,
    starred,
    recommended,
    notRecommended,
    total: starred + recommended + notRecommended,
  };
}

/** "4.8 from 132 reviews", or the recommendations when there are no stars; null with nothing yet. */
export function widgetSummaryWords(s: WidgetSummary): string | null {
  const reviews = (n: number) => (n === 1 ? '1 review' : `${n.toLocaleString('en-US')} reviews`);
  if (s.average !== null) {
    const base = `${s.average.toFixed(1)} from ${reviews(s.starred)}`;
    const fb = s.recommended + s.notRecommended;
    return fb ? `${base}, and ${fb} on Facebook` : base;
  }
  if (s.recommended + s.notRecommended)
    return `${s.recommended} of ${s.recommended + s.notRecommended} recommend us on Facebook`;
  return null;
}

/**
 * A layout's top: the average, big, and the line under it ("from 132 reviews, and 12 on Facebook"); or, with no
 * stars at all, how many recommend the business. Both null with nothing yet.
 */
export function widgetHeadline(s: WidgetSummary): {
  readonly average: string | null;
  readonly line: string | null;
} {
  const reviews = (n: number) => (n === 1 ? '1 review' : `${n.toLocaleString('en-US')} reviews`);
  const fb = s.recommended + s.notRecommended;
  if (s.average !== null)
    return {
      average: s.average.toFixed(1),
      line: `from ${reviews(s.starred)}${fb ? `, and ${fb} on Facebook` : ''}`,
    };
  if (fb) return { average: null, line: `${s.recommended} of ${fb} recommend us on Facebook` };
  return { average: null, line: null };
}

/** Said under a filtered layout, so it never passes for all of them. */
export function widgetFilterWords(
  s: Pick<ReviewWidgetSettingsShape, 'minStars' | 'wordsOnly'>,
): string | null {
  const parts: string[] = [];
  if (s.minStars > 1) parts.push(`${s.minStars} stars and up`);
  if (s.wordsOnly) parts.push('with words');
  return parts.length ? `Showing reviews ${parts.join(', ')}` : null;
}

/** The public page of a layout, under the business's pages' address. */
export const reviewWidgetPath = (site: string, widgetId: string): string =>
  `/r/${encodeURIComponent(site)}/w/${widgetId}`;

/**
 * The code a business pastes into its website (On your website → Add to your site): the layout in a frame, and the
 * line that fits the frame to it. The frame opens the layout on the business's pages (`publicUrl`, on its own domain
 * when one is serving); the line always loads from the app's own address, like a form's (forms/links.ts).
 */
export const reviewWidgetSnippet = (w: {
  readonly publicUrl: string;
  readonly appOrigin: string;
  readonly name: string;
  readonly layout: ReviewWidgetLayoutName;
}): string =>
  `<iframe src="${w.publicUrl}?embed=1" title="${w.name.replace(/"/g, '&quot;')}" width="100%" height="${
    w.layout === 'badge' ? 90 : 480
  }" style="border:0" loading="lazy"></iframe>\n<script src="${w.appOrigin}/embed/v1/reviews.js" async></script>`;
