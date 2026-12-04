/**
 * The business's own review page's calls to the worker's /public/review routes (HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md
 * part 1). Signed out, like a form: the page is read on the server, and the review is sent from the customer's own
 * browser, so the worker's per-address limits count per customer.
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

/** The page, or the 404 page when there's no business at that address. */
export async function getPublicReviewPage(site: string): Promise<PublicReviewPage> {
  try {
    return await call<PublicReviewPage>(pagePath(site), PAGE_CACHE);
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
  },
) =>
  call<SentReview>(pagePath(site), {
    cache: 'no-store',
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
