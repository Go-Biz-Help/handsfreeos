/**
 * A customer's 5-star review as a design (docs/designstudio.md, "A 5-star review as a post"): the ready-made Customer
 * review template (`post-review`), with the review's own words and the reviewer's first name and initial in place of
 * the made-up ones, one page for each size it's asked for (Instagram's 3:4 and the other networks' 4:5). It's an
 * ordinary design afterwards, in Designs, that a person changes like any other. Pure and browser-safe.
 */
import { REVIEW_SOURCE_LABEL } from '../../reviews/words';
import { reviewerShown, reviewQuoteShown } from '../../reviews/quote';
import type { DesignDoc, DesignPage } from './doc';
import { DESIGN_SIZES } from './sizes';
import { starterDrawn, starterOf, type StarterFill } from './starters';

/** The ready-made template a review is drawn on. Its key is kept on events, so it's never renamed. */
export const REVIEW_STARTER = 'post-review';

/** The most pages a review's design has: one for each size asked for. */
export const REVIEW_SIZES_MOST = 5;

/** The review, as much of it as the design shows. */
export interface ReviewToDraw {
  readonly body: string;
  readonly authorName: string | null;
  readonly provider: 'google' | 'own';
}

/** The fewest letters a review's words need before they're drawn: "Great!" alone doesn't make a post. */
export const REVIEW_WORDS_LEAST = 12;

/** A review as it's kept, as far as being drawn goes. */
export interface ReviewKept {
  readonly provider: string;
  readonly rating: number | null;
  readonly body: string | null;
  readonly shared: boolean;
  readonly hidden: boolean;
}

/**
 * Whether a review is drawn into a post: 5 stars, with words, left for everyone to see, not hidden from the website,
 * and from Google or the business's own page (Facebook's recommendations have no stars).
 */
export function reviewDrawable(r: ReviewKept): r is ReviewKept & {
  provider: 'google' | 'own';
  body: string;
} {
  return (
    r.rating === 5 &&
    r.shared &&
    !r.hidden &&
    (r.provider === 'google' || r.provider === 'own') &&
    (r.body?.replace(/\s+/g, ' ').trim().length ?? 0) >= REVIEW_WORDS_LEAST
  );
}

/** Who wrote it, as the picture says: "Maria G., Google review", or "Maria G." from the business's own page. */
export function reviewWhoLine(r: Pick<ReviewToDraw, 'authorName' | 'provider'>): string {
  const who = reviewerShown(r.authorName);
  if (r.provider === 'google')
    return who ? `${who}, ${REVIEW_SOURCE_LABEL.google} review` : `A ${REVIEW_SOURCE_LABEL.google} review`;
  return who ?? 'A happy customer';
}

/** The design's name in Designs: "Maria’s 5-star review". */
export function reviewDesignName(authorName: string | null): string {
  const who = reviewerShown(authorName)?.split(' ')[0];
  return who ? `${who}’s 5-star review` : 'A 5-star review';
}

/** The ready size a page this big is, when it's one: 1080 by 1350 is a Post; 1080 by 1440 is a size of its own. */
const readyKeyOf = (width: number, height: number): string | null =>
  DESIGN_SIZES.find((s) => s.unit === 'px' && s.width === width && s.height === height)?.key ?? null;

/** Every id on a page made its own, for a page after the first: ids are the drawing's, across every page. */
function pageOwnIds(page: DesignPage, n: number): DesignPage {
  if (n === 0) return page;
  const own = (id: string) => `p${n + 1}${id}`.slice(0, 20);
  return {
    ...page,
    id: `page${String(n + 1).padStart(4, '0')}`,
    layers: page.layers.map((l) => ({
      ...l,
      id: own(l.id),
      ...(l.group ? { group: own(l.group) } : {}),
    })) as DesignPage['layers'],
  };
}

/**
 * The review drawn on the Customer review template, a page for each size (the first is the design's own size), in
 * the business's logo, color and font. Null when the template isn't there.
 */
export function reviewDesignDoc(
  fill: StarterFill,
  review: ReviewToDraw,
  sizes: readonly { readonly width: number; readonly height: number }[],
): DesignDoc | null {
  const def = starterOf(REVIEW_STARTER);
  if (!def || !sizes.length) return null;
  const words = { review: { quote: reviewQuoteShown(review.body), who: reviewWhoLine(review) } };
  const pages = sizes.slice(0, REVIEW_SIZES_MOST).map((size, n) => {
    const [page] = starterDrawn(def, fill, size, words).pages;
    return pageOwnIds(
      {
        ...page!,
        // Each page says its size, so the design's pages can differ (docs/designstudio.md, "Pages of different sizes").
        size: { sizeKey: readyKeyOf(size.width, size.height), unit: 'px', width: size.width, height: size.height },
      },
      n,
    );
  });
  return { v: 1, pages };
}

/** The design's own size: its first page's. */
export function reviewDesignSize(size: { readonly width: number; readonly height: number }): {
  sizeKey: string | null;
  unit: 'px';
  width: number;
  height: number;
} {
  return { sizeKey: readyKeyOf(size.width, size.height), unit: 'px', width: size.width, height: size.height };
}
