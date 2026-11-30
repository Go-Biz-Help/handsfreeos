/**
 * Which business a host belongs to (M17).
 *
 * One route, read by the web app's proxy on every request that arrives on a name that is not ours. It runs
 * as the system actor and answers only for a domain that is actually working — verified, with a certificate
 * issued — because a name still waiting on DNS must not start serving a half-configured business. Whether
 * booking is switched on does not matter here: the forms and payment links on that name still work.
 *
 * It is here rather than in the web app for the reason the form's frame rule is: the web app holds no
 * database credentials, and Next middleware cannot open a Postgres connection anyway.
 */
import rateLimit from '@fastify/rate-limit';
import { asWorker, rows, sql } from '@hfos/db/client';
import type { FastifyInstance } from 'fastify';
import type { HttpDeps } from './common';

const HOST = /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

/** A minute in production, like the web proxy's copy; nothing in tests, so a domain going live shows at once. */
const ORIGIN_TTL_MS = process.env.NODE_ENV === 'production' ? 60_000 : 0;
/** Origins are whatever a browser sends, so the memory of them is bounded: past this, start again. */
const ORIGIN_CACHE_MAX = 2_000;
const originCache = new Map<string, { readonly ok: boolean; readonly at: number }>();

/**
 * Whether `origin` is a business's own domain that is working (M17), for the CORS rule in http/server.ts.
 *
 * Every page a customer opens on `go.lonestarhvac.com` (change-or-cancel, the booking page, a form, an
 * invoice, the chat window) reads and writes through `/public/…` here from the browser. Without this, the
 * browser refuses the answer and the page says it couldn't reach us, the moment the domain starts working.
 * Only `https://` and only a domain `private.site_for_domain` answers for: verified, certificate issued.
 */
export async function isBrandedOrigin(
  deps: Pick<HttpDeps, 'httpDb'>,
  origin: string,
): Promise<boolean> {
  const hit = originCache.get(origin);
  if (hit && Date.now() - hit.at < ORIGIN_TTL_MS) return hit.ok;
  let host: string;
  try {
    const url = new URL(origin);
    if (url.protocol !== 'https:' || url.port || `${url.protocol}//${url.host}` !== origin)
      return false;
    host = url.hostname.toLowerCase();
  } catch {
    return false;
  }
  if (!HOST.test(host) || host.length > 253) return false;
  const [found] = await asWorker(deps.httpDb, {}, (tx) =>
    rows<{ site_slug: string }>(tx, sql`select site_slug from private.site_for_domain(${host})`),
  );
  if (originCache.size >= ORIGIN_CACHE_MAX) originCache.clear();
  originCache.set(origin, { ok: Boolean(found), at: Date.now() });
  return Boolean(found);
}

export async function registerSiteRoutes(app: FastifyInstance, deps: HttpDeps): Promise<void> {
  await app.register(async (pub) => {
    await pub.register(rateLimit, { global: false });
    pub.get<{ Params: { host: string } }>(
      '/public/site-for-host/:host',
      // Generous: the proxy keeps the answer for a minute, so this is one call per host per minute per
      // region, and the unknown-host answer is the one a scanner would be hammering.
      { config: { rateLimit: { max: 600, timeWindow: '1 minute' } } },
      async (req, reply) => {
        const host = req.params.host.toLowerCase().replace(/:\d+$/, '');
        // Not a hostname at all: answered without touching the database.
        if (!HOST.test(host) || host.length > 253) return reply.send({ site: null });
        const [found] = await asWorker(deps.httpDb, {}, (tx) =>
          rows<{ site_slug: string; workspace_id: string }>(
            tx,
            sql`select * from private.site_for_domain(${host})`,
          ),
        );
        // A minute at the edge, and the proxy keeps its own copy for a minute too. A domain that has just
        // started working is live within about two minutes, which is nothing next to DNS.
        void reply.header('cache-control', 'public, max-age=60, s-maxage=60');
        return reply.send(found ? { site: found.site_slug } : { site: null });
      },
    );
  });
}
