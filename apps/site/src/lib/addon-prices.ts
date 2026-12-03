/**
 * The add-ons' prices staff set in Admin → Add-on prices, read from the worker (`GET /public/addons/prices`,
 * 20261027040200), so a price staff change shows on the Add-ons and Pricing pages within minutes.
 *
 * The same rules as the affiliate share (`affiliate-program.ts`): **the pages render without it**, falling back to
 * `addonPrices` in content/site.ts, and every failure comes back as `null`.
 */
import 'server-only';
import type { LiveAddonPrices } from '@/content/addons';
import { workerUrl } from './worker-url';

const cents = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0;

/** Revalidated every minute: a price staff just changed shows soon after. */
export async function addonPricesLive(): Promise<LiveAddonPrices | null> {
  try {
    const res = await fetch(`${workerUrl()}/public/addons/prices`, {
      next: { revalidate: 60 },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { addons?: unknown } | null;
    if (!Array.isArray(body?.addons)) return null;
    const out: Record<string, LiveAddonPrices[string]> = {};
    for (const a of body.addons as Record<string, unknown>[]) {
      if (typeof a.addonId !== 'string') continue;
      const monthly =
        a.monthlyCents === null ? null : cents(a.monthlyCents) ? a.monthlyCents : undefined;
      const yearly =
        a.yearlyCents === null ? null : cents(a.yearlyCents) ? a.yearlyCents : undefined;
      if (monthly === undefined || yearly === undefined || !cents(a.trialDays)) continue;
      out[a.addonId] = {
        monthlyCents: monthly,
        yearlyCents: yearly,
        trialDays: a.trialDays,
        onSale: a.selling === 'on_sale',
      };
    }
    return out;
  } catch {
    return null;
  }
}
