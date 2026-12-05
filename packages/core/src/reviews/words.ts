/**
 * The words of reviews: the Reviews page, the business's own review page (/r/<site>), and later its website layouts.
 * Browser-safe, so the web and the worker say the same thing (HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md).
 */
import type { ReviewHiddenReasonName, ReviewSourceName } from '../schemas/review';

/** Where a review lives, as a person reads it. */
export const REVIEW_SOURCE_LABEL: Readonly<Record<ReviewSourceName, string>> = {
  google: 'Google',
  facebook: 'Facebook',
  own: 'Your page',
};

/** Why a review on the business's own page is kept off its website. */
export const REVIEW_HIDDEN_REASON_WORDS: Readonly<Record<ReviewHiddenReasonName, string>> = {
  spam: 'Spam',
  rude: 'Rude or offensive',
  not_about_us: 'Not about this business',
  private_info: 'Has someone’s private details',
  not_a_customer: 'Not a real customer',
};

/** The path of the business's own review page, under its pages' address. */
export const reviewPagePath = (site: string): string => `/r/${encodeURIComponent(site)}`;

/** The fewest stars the page counts as happy: 4 and 5 are asked to share, 1 to 3 are offered the private box too. */
export const HAPPY_STARS = 4;
export const isHappy = (rating: number): boolean => rating >= HAPPY_STARS;

/** What the business's own review page says. The business's name is put in where it's a function. */
export const REVIEW_PAGE_WORDS = {
  title: (business: string) => `How did ${business} do?`,
  /** Over the title, for a customer who came through their own link. */
  hello: (first: string) => `Hi ${first}!`,
  pickStars: 'Tap the stars',
  starLabel: (n: number) => (n === 1 ? '1 star' : `${n} stars`),
  // 4 and 5 stars.
  happyTitle: 'Thank you! Would you share that?',
  happyGoogle: 'It helps other people find us.',
  postOnGoogle: 'Post on Google',
  writeHere: 'Write it here instead',
  writeHereOnly: 'Write a few words',
  // 1 to 3 stars: the private box first, with the public ways still there (the owner's pick, 2026-12-04).
  unhappyTitle: 'We’re sorry. What happened?',
  unhappyIntro: (business: string) =>
    `Tell ${business} here and they’ll get back to you. Only they will see it.`,
  sendPrivately: 'Send it to them',
  orPublic: 'Rather post a public review?',
  postPublicHere: 'Post a public review here',
  // The review box.
  wordsLabel: 'Your review',
  wordsPlaceholder: 'What was it like?',
  privateLabel: 'What happened?',
  privatePlaceholder: 'Tell them what went wrong and what would make it right.',
  nameLabel: 'Your name',
  nameHint: 'As it shows with your review.',
  emailLabel: 'Email',
  phoneLabel: 'Phone',
  contactHint: 'So they can get back to you. Never shown with your review.',
  contactPrivateHint: 'So they can get back to you.',
  post: 'Post my review',
  back: 'Back',
  // After.
  thanksTitle: 'Thank you!',
  thanksPublic: (business: string) => `${business} has your review. Thanks for taking the time.`,
  thanksPrivate: (business: string) => `${business} has it and will get back to you.`,
  thanksGoogle: 'Thanks for heading to Google. Your review there helps a lot.',
  notFound: 'There’s no review page at this address. Check the link, or contact the business.',
} as const;
