/**
 * A customer's review as something else shows it: a picture of it, or a post around it (Design Studio and AI Social
 * Media Content Creator's posts from 5-star reviews, docs/reviews.md). Their words are never changed, only cut short
 * with an ellipsis, and their name is shortened to a first name and an initial, since a post travels further than
 * the business's own page. Browser-safe and pure.
 */
import { reviewerFirstName } from './answer-draft';

/** The most of a review's words a picture of it shows. */
export const REVIEW_QUOTE_MOST = 220;

/**
 * A review's words, spaces tidied, and cut at a sentence's end (else a word's) with an ellipsis when they run past
 * `most`. Nothing else about them changes: they're the customer's.
 */
export function reviewQuoteShown(body: string, most: number = REVIEW_QUOTE_MOST): string {
  const text = body.replace(/\s+/g, ' ').trim();
  if (text.length <= most) return text;
  const room = text.slice(0, most - 1);
  const sentence = Math.max(room.lastIndexOf('. '), room.lastIndexOf('! '), room.lastIndexOf('? '));
  if (sentence >= most * 0.4) return text.slice(0, sentence + 1);
  const word = room.lastIndexOf(' ');
  return `${(word > 0 ? room.slice(0, word) : room).replace(/[\s,;:.!?-]+$/, '')}…`;
}

/** "Maria G." from "Maria Gonzalez", "maria g." or "MARIA GONZALEZ"; "Sam" from "sam"; null for a name that's no name. */
export function reviewerShown(name: string | null): string | null {
  const first = reviewerFirstName(name);
  if (!first) return null;
  const rest = name!.trim().split(/\s+/).slice(1);
  const initial = rest
    .map((w) => w.replace(/[^\p{L}]/gu, ''))
    .filter(Boolean)
    .at(-1)
    ?.charAt(0)
    .toLocaleUpperCase();
  const firstShown =
    first === first.toLocaleUpperCase() && first.length > 1
      ? first.charAt(0) + first.slice(1).toLocaleLowerCase()
      : first;
  return initial ? `${firstShown} ${initial}.` : firstShown;
}
