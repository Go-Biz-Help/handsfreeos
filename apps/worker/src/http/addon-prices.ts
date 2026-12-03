/**
 * The add-ons' prices for HandsFreeOS's own website (20261027040200, Admin → Add-on prices).
 *
 * - **`GET /public/addons/prices`**, signed out: every built add-on with what it costs as staff set it (else its own
 *   price), its free trial, a sale while one runs, whether businesses can add it, and its badge. The website's
 *   Add-ons and FAQ pages read it, so a price staff change shows there within minutes, never written into the site.
 * - Nothing about any business: the same numbers every business's Add-ons page shows on the web.
 */
import rateLimit from '@fastify/rate-limit';
import {
  ADDON_CATALOG,
  addonListOrder,
  addonPriceOf,
  effectiveStatus,
  loadAddonOffers,
  loadOverrides,
  sellingOf,
} from '@hfos/core/server';
import { asWorker } from '@hfos/db/client';
import type { FastifyInstance } from 'fastify';
import type { HttpDeps } from './common';

export async function registerAddonPriceRoutes(
  app: FastifyInstance,
  deps: HttpDeps,
): Promise<void> {
  await app.register(async (pub) => {
    await pub.register(rateLimit, { global: false });

    pub.get(
      '/public/addons/prices',
      { config: { rateLimit: { max: 240, timeWindow: '1 minute' } } },
      async (_req, reply) => {
        const [offers, overrides] = await asWorker(deps.httpDb, {}, (tx) =>
          Promise.all([loadAddonOffers(tx), loadOverrides(tx)]),
        );
        const now = new Date();
        const addons = ADDON_CATALOG.filter((m) => m.catalog.status !== 'planned').map((m) => {
          const price = addonPriceOf(m, offers, now);
          const saved = offers[m.id];
          return {
            addonId: m.id,
            name: m.name,
            selling: sellingOf(effectiveStatus(m, overrides)),
            monthlyCents: price?.monthlyCents ?? null,
            yearlyCents: price?.yearlyCents ?? null,
            trialDays: price?.trialDays ?? 0,
            // Only while it runs: a sale that ended says nothing.
            sale: price?.sale ?? null,
            promoted: saved?.promoted ?? false,
            badge: saved?.badge ?? null,
          };
        });
        // The website caches it too: a price staff just changed shows within a few minutes.
        void reply.header('cache-control', 'public, max-age=60, s-maxage=60');
        return {
          addons: addonListOrder(
            addons,
            offers,
            ADDON_CATALOG.map((m) => m.id),
          ),
        };
      },
    );
  });
}
