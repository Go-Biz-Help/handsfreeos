/**
 * Admin → Add-on prices (20261027040200): every built add-on with what it costs, who can add it, where it sits on the
 * Add-ons page, and how many businesses use, try and pay for it. Staff who manage add-ons only.
 */
import { rows, sql } from '@hfos/db/client';
import { addonPriceOf, saleRunning } from '../addons/billing';
import { effectiveStatus } from '../addons/capabilities';
import type { Catalog } from '../addons/graph';
import { loadAddonOffers, loadAiOn, loadOverrides } from '../addons/load';
import { addonListOrder, offerOrDefault, sellingOf, shownAs } from '../addons/offers';
import { defineQuery } from '../kernel/define';
import { AddonOfferListInput, AddonOfferListOutput } from '../schemas/addon';

/** The add-on offer queries, over a catalogue. */
export function addonOfferQueries(catalog: Catalog) {
  const list = defineQuery({
    name: 'addon_offer.list',
    description:
      'Staff: every built add-on in the order the Add-ons page lists them (promoted first), with who can add it (hidden, on sale, stopped selling), its monthly and yearly price, free trial, sale, badge, its price as businesses see it, and how many businesses use it, are in a trial, pay (and yearly), owe a payment or have it free, with what the payers bring in a month, and whether its AI (if it has one) is held or on.',
    input: AddonOfferListInput,
    output: AddonOfferListOutput,
    permission: 'platform.addons.manage',
    scope: () => ({ kind: 'platform' as const }),
    async handler(ctx) {
      const [overrides, offers, aiOn, counts, changed] = await Promise.all([
        loadOverrides(ctx.tx),
        loadAddonOffers(ctx.tx),
        loadAiOn(ctx.tx),
        rows<{
          addon_id: string;
          running: number | string;
          trial: number | string;
          paying: number | string;
          yearly: number | string;
          past_due: number | string;
          gifts: number | string;
          monthly_cents: number | string;
        }>(ctx.tx, sql`select * from private.addon_offer_counts()`),
        rows<{ addon_id: string; updated_at: Date | string; who: string | null }>(
          ctx.tx,
          sql`select o.addon_id, o.updated_at, nullif(btrim(coalesce(s.display_name, u.full_name)), '') as who
              from platform.addon_offers o
              left join platform.staff s on s.user_id = o.updated_by
              left join app.users u on u.id = o.updated_by`,
        ),
      ]);
      const now = new Date();
      const built = catalog.filter((m) => m.catalog.status !== 'planned');
      const rowsOut = built.map((m) => {
        const status = effectiveStatus(m, overrides);
        const o = offerOrDefault(m, offers);
        const c = counts.find((x) => x.addon_id === m.id);
        const ch = changed.find((x) => x.addon_id === m.id);
        return {
          addonId: m.id,
          name: m.name,
          summary: m.summary,
          codeStatus: m.catalog.status,
          status,
          selling: sellingOf(status),
          stillBuilding: m.catalog.status === 'development' || m.catalog.status === 'beta',
          saved: !!offers[m.id],
          monthlyCents: o.monthlyCents,
          yearlyCents: o.yearlyCents,
          trialDays: o.trialDays,
          sale: o.sale,
          saleRunning: saleRunning(o.sale, now),
          promoted: o.promoted,
          position: o.position,
          badge: o.badge,
          shownAs: shownAs(addonPriceOf(m, offers, now)),
          counts: {
            running: Number(c?.running ?? 0),
            trial: Number(c?.trial ?? 0),
            paying: Number(c?.paying ?? 0),
            yearly: Number(c?.yearly ?? 0),
            pastDue: Number(c?.past_due ?? 0),
            gifts: Number(c?.gifts ?? 0),
            monthlyCents: Number(c?.monthly_cents ?? 0),
          },
          changedAt: ch ? new Date(ch.updated_at).toISOString() : null,
          changedBy: ch?.who ?? null,
          hasAi: !!m.brain,
          aiOn: !!m.brain && aiOn.has(m.id),
        };
      });
      return {
        addons: addonListOrder(
          rowsOut,
          offers,
          catalog.map((m) => m.id),
        ),
      };
    },
  });

  return { list };
}
