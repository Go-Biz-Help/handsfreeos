/**
 * Admin → Add-on prices (20261027040200, the owner's ask of 2026-12-03): staff set what each add-on costs, whether
 * it's on sale, hidden or no longer sold, and where it sits on every business's Add-ons page.
 *
 * - **Prices** are `platform.addon_offers`, written as the staff member, so row security (staff who manage add-ons)
 *   holds whoever calls. Businesses already paying keep the price they started at; a change reaches new sign-ups.
 *   Giving a free add-on a price leaves it free for every business that has it now, and making a paid one free stops
 *   what anyone pays for it (`private.addon_offer_price_moved`, which checks the staff permission itself).
 * - **Selling** is HandsFreeOS's override (`private.set_addon_override`), so every check that reads an add-on's status
 *   (the Add-ons page, installing, the Assistant, gifts, the vote's "it's here" email) follows it.
 * - **The order** is each add-on's place; promoted ones stay first.
 * - **Its AI** (an add-on with a `brain`) looks around and leaves ideas only once staff turn it on
 *   (`platform.addon_ai_switches`, the add-on teamwork plan's round 3), written as the staff member like prices.
 *
 * Platform-scoped, like everything staff do. Made by a factory over a catalogue, like the other add-on commands.
 */
import { rows, sql } from '@hfos/db/client';
import { addonPriceOf, type AddonOfferSettings } from '../addons/billing';
import { effectiveStatus } from '../addons/capabilities';
import { findAddon, type Catalog } from '../addons/graph';
import { loadAddonOffers, loadAiOn, loadOverrides } from '../addons/load';
import type { AddonManifest } from '../addons/manifest';
import { offerOrDefault, overrideFor, sellingOf } from '../addons/offers';
import { HfosError } from '../errors';
import { defineCommand } from '../kernel/define';
import type { CommandContext } from '../kernel/types';
import {
  AddonOfferArrangeInput,
  AddonOfferArrangeOutput,
  AddonOfferPromoteInput,
  AddonOfferPromoteOutput,
  AddonOfferSaveInput,
  AddonOfferSaveOutput,
  AddonOfferSetAiInput,
  AddonOfferSetAiOutput,
  AddonOfferSetSellingInput,
  AddonOfferSetSellingOutput,
} from '../schemas/addon';

const onPlatform = () => ({ kind: 'platform' as const });

/** Saves one add-on's settings whole, as the staff member (row security checks they manage add-ons). */
async function writeOffer(
  ctx: CommandContext,
  addonId: string,
  o: AddonOfferSettings,
): Promise<void> {
  await ctx.tx.execute(
    sql`insert into platform.addon_offers as o (addon_id, monthly_cents, yearly_cents, trial_days,
          sale_monthly_cents, sale_yearly_cents, sale_payments, sale_ends_at, promoted, position, badge,
          updated_by, updated_at)
        values (${addonId}, ${o.monthlyCents}::integer, ${o.yearlyCents}::integer, ${o.trialDays}::integer,
          ${o.sale?.monthlyCents ?? null}::integer, ${o.sale?.yearlyCents ?? null}::integer,
          ${o.sale?.payments ?? null}::integer, ${o.sale?.endsAt ?? null}::timestamptz, ${o.promoted},
          ${o.position}::integer, ${o.badge}, ${ctx.actor.type === 'human' ? ctx.actor.userId : null}::uuid, now())
        on conflict (addon_id) do update set
          monthly_cents = excluded.monthly_cents, yearly_cents = excluded.yearly_cents,
          trial_days = excluded.trial_days, sale_monthly_cents = excluded.sale_monthly_cents,
          sale_yearly_cents = excluded.sale_yearly_cents, sale_payments = excluded.sale_payments,
          sale_ends_at = excluded.sale_ends_at, promoted = excluded.promoted, position = excluded.position,
          badge = excluded.badge, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
  );
}

/** The add-on offer commands, over a catalogue. */
export function addonOfferCommands(catalog: Catalog) {
  /** One add-on this build has code for: only those can be priced or sold. */
  function built(addonId: string): AddonManifest {
    const m = findAddon(catalog, addonId);
    if (!m || m.catalog.status === 'planned')
      throw HfosError.rule(
        'addon_unknown',
        404,
        m
          ? `${m.name} is only planned, so there’s nothing to sell yet. Its price goes on once it’s built.`
          : 'HandsFreeOS has no add-on by that name. Pick one from Admin → Add-on prices.',
      );
    return m;
  }

  const save = defineCommand({
    name: 'addon_offer.save',
    description:
      'Staff: set one add-on’s prices for every business: monthly (null makes it free), yearly (null: monthly only), the free trial in days, a sale (lower prices for sign-ups while it runs, for their first so many payments or for good, until a day) and a short badge beside its name. Businesses already paying keep the price they started at.',
    risk: 3,
    input: AddonOfferSaveInput,
    output: AddonOfferSaveOutput,
    permission: 'platform.addons.manage',
    scope: onPlatform,
    emits: ['platform.addon_offer_saved'],
    async handler(ctx, input) {
      const m = built(input.addonId);
      const offers = await loadAddonOffers(ctx.tx);
      const before = offerOrDefault(m, offers);
      const wasPaid = addonPriceOf(m, offers) !== null;
      // Through the end of the last day it names, in UTC: it ends at the next midnight.
      const endsAt = input.sale?.endsOn
        ? new Date(Date.parse(`${input.sale.endsOn}T00:00:00Z`) + 86_400_000).toISOString()
        : null;
      if (endsAt && Date.parse(endsAt) <= Date.now())
        throw HfosError.rule(
          'addon_sale_past',
          409,
          'A sale’s last day can’t be in the past. Pick today or a later day, or leave it empty to run it until you end it.',
        );
      const next: AddonOfferSettings = {
        monthlyCents: input.monthlyCents,
        yearlyCents: input.monthlyCents === null ? null : input.yearlyCents,
        trialDays: input.monthlyCents === null ? 0 : input.trialDays,
        sale:
          input.sale && input.monthlyCents !== null
            ? {
                monthlyCents: input.sale.monthlyCents,
                yearlyCents: input.sale.yearlyCents,
                payments: input.sale.payments,
                endsAt,
              }
            : null,
        promoted: input.promoted ?? before.promoted,
        position: before.position,
        badge: input.badge?.trim() ? input.badge.trim() : null,
      };
      await writeOffer(ctx, m.id, next);
      const nowPaid = next.monthlyCents !== null;
      let businesses = 0;
      if (wasPaid !== nowPaid) {
        const [moved] = await rows<{ n: number }>(
          ctx.tx,
          sql`select private.addon_offer_price_moved(${m.id}, ${nowPaid}) as n`,
        );
        businesses = Number(moved?.n ?? 0);
      }
      const dollars = (c: number | null) => (c === null ? null : (c / 100).toFixed(2));
      await ctx.emit({
        type: 'platform.addon_offer_saved',
        entityType: 'addon',
        entityId: null,
        payload: { addonId: m.id, name: m.name, wasPaid, nowPaid, businesses },
        before: {
          monthly: dollars(before.monthlyCents),
          yearly: dollars(before.yearlyCents),
          trialDays: before.trialDays,
          badge: before.badge,
        },
        after: {
          monthly: dollars(next.monthlyCents),
          yearly: dollars(next.yearlyCents),
          trialDays: next.trialDays,
          sale: next.sale ? 'on' : 'off',
          badge: next.badge,
        },
      });
      return {
        addonId: m.id,
        priceMoved: wasPaid === nowPaid ? null : nowPaid ? ('paid' as const) : ('free' as const),
        businesses,
      };
    },
  });

  const setSelling = defineCommand({
    name: 'addon_offer.set_selling',
    description:
      'Staff: who can add one add-on, for every business. on_sale: every business’s owners and admins can add it from their Add-ons page (a paid one at its price, after its free trial). hidden: only businesses given it free. stopped: businesses that have it keep it (and keep paying), nobody new can add it.',
    risk: 3,
    input: AddonOfferSetSellingInput,
    output: AddonOfferSetSellingOutput,
    permission: 'platform.addons.manage',
    scope: onPlatform,
    emits: ['platform.addon_selling_changed'],
    async handler(ctx, input) {
      const m = built(input.addonId);
      const overrides = await loadOverrides(ctx.tx);
      const was = sellingOf(effectiveStatus(m, overrides));
      if (was === input.selling) return { addonId: m.id, selling: input.selling, changed: false };
      const status = overrideFor(m.catalog.status, input.selling);
      const reason =
        input.selling === 'on_sale'
          ? 'Put on sale from Admin → Add-on prices.'
          : input.selling === 'stopped'
            ? 'Stopped selling from Admin → Add-on prices.'
            : 'Hidden from Admin → Add-on prices.';
      await ctx.tx.execute(
        sql`select private.set_addon_override(${m.id}, ${status}::text, ${reason})`,
      );
      await ctx.emit({
        type: 'platform.addon_selling_changed',
        entityType: 'addon',
        entityId: null,
        payload: { addonId: m.id, name: m.name, selling: input.selling, was },
        before: { selling: was },
        after: { selling: input.selling },
      });
      return { addonId: m.id, selling: input.selling, changed: true };
    },
  });

  const arrange = defineCommand({
    name: 'addon_offer.arrange',
    description:
      'Staff: the order every business’s Add-ons page lists add-ons in, given as the whole list of add-on ids, first to last. Promoted ones still stay at the top, in this order among themselves.',
    risk: 2,
    input: AddonOfferArrangeInput,
    output: AddonOfferArrangeOutput,
    permission: 'platform.addons.manage',
    scope: onPlatform,
    emits: ['platform.addon_offers_arranged'],
    async handler(ctx, input) {
      const order = [...new Set(input.order)];
      for (const id of order) built(id);
      const offers = await loadAddonOffers(ctx.tx);
      for (const [i, id] of order.entries()) {
        const m = built(id);
        const o = offerOrDefault(m, offers);
        if (offers[id] && o.position === (i + 1) * 10) continue;
        await writeOffer(ctx, id, { ...o, position: (i + 1) * 10 });
      }
      await ctx.emit({
        type: 'platform.addon_offers_arranged',
        entityType: 'addon',
        entityId: null,
        payload: { order },
        after: { order: order.join(', ') },
      });
      return { order };
    },
  });

  // Its own command, so promoting never resends (and never undoes) prices saved a moment before.
  const promote = defineCommand({
    name: 'addon_offer.promote',
    description:
      'Staff: keep one add-on at the top of every business’s Add-ons list (promoted true), above the rest, or let it take its place again (false). Its prices, trial, sale and badge stay as they are.',
    risk: 2,
    input: AddonOfferPromoteInput,
    output: AddonOfferPromoteOutput,
    permission: 'platform.addons.manage',
    scope: onPlatform,
    emits: ['platform.addon_offer_promoted'],
    async handler(ctx, input) {
      const m = built(input.addonId);
      const offers = await loadAddonOffers(ctx.tx);
      const o = offerOrDefault(m, offers);
      if (o.promoted === input.promoted)
        return { addonId: m.id, promoted: input.promoted, changed: false };
      await writeOffer(ctx, m.id, { ...o, promoted: input.promoted });
      await ctx.emit({
        type: 'platform.addon_offer_promoted',
        entityType: 'addon',
        entityId: null,
        payload: { addonId: m.id, name: m.name, promoted: input.promoted },
        before: { promoted: o.promoted ? 'yes' : 'no' },
        after: { promoted: input.promoted ? 'yes' : 'no' },
      });
      return { addonId: m.id, promoted: input.promoted, changed: true };
    },
  });

  // HandsFreeOS's own hold on an add-on's AI, everywhere at once (the add-on teamwork plan, sections 8 and 10).
  const setAi = defineCommand({
    name: 'addon_offer.set_ai',
    description:
      'Staff: let one add-on’s AI look around and leave ideas in every business where the add-on is on and its ideas are (on true), or hold it everywhere (false). Only add-ons with an AI of their own can be turned on. Ideas already left stay.',
    risk: 3,
    input: AddonOfferSetAiInput,
    output: AddonOfferSetAiOutput,
    permission: 'platform.addons.manage',
    scope: onPlatform,
    emits: ['platform.addon_ai_switched'],
    async handler(ctx, input) {
      const m = built(input.addonId);
      if (!m.brain && input.on)
        throw HfosError.rule(
          'addon_no_ai',
          409,
          `${m.name} has no AI of its own yet, so there’s nothing to turn on. Its switch works once its AI is built.`,
        );
      const was = (await loadAiOn(ctx.tx)).has(m.id);
      if (was === input.on) return { addonId: m.id, on: input.on, changed: false };
      await ctx.tx.execute(
        sql`insert into platform.addon_ai_switches as s (addon_id, ai_on, set_by, set_at)
            values (${m.id}, ${input.on}, ${ctx.actor.type === 'human' ? ctx.actor.userId : null}::uuid, now())
            on conflict (addon_id) do update set ai_on = excluded.ai_on, set_by = excluded.set_by,
              set_at = excluded.set_at`,
      );
      await ctx.emit({
        type: 'platform.addon_ai_switched',
        entityType: 'addon',
        entityId: null,
        payload: { addonId: m.id, name: m.name, on: input.on },
        before: { ai: was ? 'on' : 'held' },
        after: { ai: input.on ? 'on' : 'held' },
      });
      return { addonId: m.id, on: input.on, changed: true };
    },
  });

  return { save, setSelling, arrange, promote, setAi };
}
