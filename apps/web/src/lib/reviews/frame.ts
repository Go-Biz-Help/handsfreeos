/**
 * A layout of reviews' frame rule (HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md part 4). /r/<site>/w/<id> runs inside
 * the business's own site, so its response carries `Content-Security-Policy: frame-ancestors 'self' <the site it's
 * on>`, and browsers refuse to show it anywhere else: the same rule as a form's (lib/forms/frame.ts).
 *
 * The site it's on comes from the request's Referer, and goes into the rule only when the business listed it under
 * the layout's Add to your site. A layout nobody has listed a site for is framed by nothing but us.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { publicEnv } from '../env';
import { exactOrigin } from '../forms/frame';

const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A path that is a layout's own page: /r/<site>/w/<id>. */
export const REVIEW_WIDGET_PATH = /^\/r\/[^/]+\/w\/[^/]+\/?$/;
/** A minute, like a form's: a busy site's views don't spend the worker's per-address limits on frame checks. */
const CACHE_MS = process.env.NODE_ENV === 'production' ? 60_000 : 0;

const cache = new Map<string, { readonly origins: readonly string[]; readonly at: number }>();

async function allowedOrigins(site: string, id: string): Promise<readonly string[]> {
  const key = `${site}/${id}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.origins;
  try {
    const res = await fetch(
      `${publicEnv.workerUrl}/public/review/${encodeURIComponent(site)}/w/${encodeURIComponent(id)}`,
      { cache: 'no-store' },
    );
    if (!res.ok) return [];
    const body = (await res.json()) as { embedOrigins?: string[] };
    const origins = (body.embedOrigins ?? []).map((o) => o.toLowerCase());
    cache.set(key, { origins, at: Date.now() });
    return origins;
  } catch {
    return [];
  }
}

/** proxy.ts: the frame rule on a layout of reviews' response, on our address or the business's own domain. */
export async function reviewWidgetFrameProxy(request: NextRequest): Promise<NextResponse> {
  const response = NextResponse.next();
  const [, , site, , id] = request.nextUrl.pathname.split('/');
  const from = exactOrigin(request.headers.get('referer'));
  let rule = "frame-ancestors 'self'";
  if (site && id && SLUG.test(site) && UUID.test(id) && from && from !== request.nextUrl.origin) {
    const origins = await allowedOrigins(site, id);
    if (origins.includes(from)) rule = `frame-ancestors 'self' ${from}`;
  }
  response.headers.set('content-security-policy', rule);
  return response;
}
