/**
 * The business's own review page's calls to the worker's /public/review routes (HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md
 * part 1). Signed out, like a form: the page is read on the server, and the review is sent from the customer's own
 * browser, so the worker's per-address limits count per customer.
 *
 * A customer asked for a review comes with their personal link (part 2): `ask` is its token, read with the page,
 * sent with the review, and used to say they opened it or went on to Google.
 */
import { notFound } from 'next/navigation';
import { publicEnv } from '../env';
import { ApiError } from './errors';

export interface PublicReviewPage {
  readonly business: {
    readonly name: string;
    /** Its logo and colour (the worker's PublicLook). */
    readonly look?: {
      readonly logo: {
        readonly url: string;
        readonly width: number;
        readonly height: number;
      } | null;
      readonly color: string | null;
      readonly font?: string | null;
      readonly headingFont?: string | null;
      readonly corners?: 'square' | 'slight' | 'round' | null;
    };
  };
  readonly site: string;
  /** Google's "leave a review" link, offered to everyone (the owner's pick), or null when the business has none. */
  readonly googleLink: string | null;
  /** Cloudflare Turnstile; a null site key means this app's own (NEXT_PUBLIC_TURNSTILE_SITE_KEY). */
  readonly botCheck: { readonly siteKey: string | null } | null;
  /** Who a personal link was for, when it checked out: only their first name, to say hello. */
  readonly ask: { readonly firstName: string | null } | null;
}

export interface SentReview {
  readonly reviewId: string;
  readonly shared: boolean;
}

interface ErrorBody {
  readonly error?: { readonly code?: string; readonly message?: string; readonly rule?: string };
}

/** The same for everyone who opens it, so it's kept for half a minute, as a form's page is. */
const PAGE_CACHE: RequestInit =
  process.env.NODE_ENV === 'production' ? { next: { revalidate: 30 } } : { cache: 'no-store' };
const pagePath = (site: string) => `/public/review/${encodeURIComponent(site)}`;
/** A personal link's token: the ask's public reference and its signed code. */
const ASK_TOKEN_RE = /^[0-9A-Za-z]{18}$/;
export const isAskToken = (token: string) => ASK_TOKEN_RE.test(token);

async function call<T>(path: string, init: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${publicEnv.workerUrl}${path}`, init);
  } catch {
    throw new ApiError(0, 'internal', 'We couldn’t reach the review page. Check your connection.');
  }
  const json = (await res.json().catch(() => null)) as unknown;
  if (!res.ok) {
    const err = (json as ErrorBody)?.error;
    throw new ApiError(
      res.status,
      err?.code ?? 'internal',
      err?.message ?? 'Something went wrong. Please try again.',
      err?.rule,
    );
  }
  return json as T;
}

/**
 * The page, or the 404 page when there's no business at that address. With a personal link's token it's that
 * customer's, so it isn't kept.
 */
export async function getPublicReviewPage(site: string, ask?: string): Promise<PublicReviewPage> {
  try {
    return ask
      ? await call<PublicReviewPage>(`${pagePath(site)}?ask=${encodeURIComponent(ask)}`, {
          cache: 'no-store',
        })
      : await call<PublicReviewPage>(pagePath(site), PAGE_CACHE);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  }
}

export const sendReview = (
  site: string,
  body: {
    rating: number;
    body: string | null;
    name: string | null;
    shared: boolean;
    email: string | null;
    phone: string | null;
    website?: string;
    turnstileToken?: string;
    ask?: string;
  },
) =>
  call<SentReview>(pagePath(site), {
    cache: 'no-store',
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

/**
 * Says a customer opened their personal link, or went on to Google from it. `keepalive`, so the Google one still
 * goes as the browser leaves for Google. Nothing to show when it doesn't: it's only counting.
 */
export function noteAsk(site: string, ask: string, what: 'opened' | 'google'): void {
  void fetch(`${publicEnv.workerUrl}${pagePath(site)}/ask`, {
    cache: 'no-store',
    method: 'POST',
    keepalive: true,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ask, what }),
  }).catch(() => undefined);
}
