/**
 * Admin → Add-on prices (20261027040200, the owner's ask of 2026-12-03): what staff set for each add-on, and how the
 * Add-ons page orders and marks them. Browser-safe: the web's admin page, the API's commands and the Assistant say and
 * decide it with these.
 *
 * - **Selling**: hidden (only businesses given it see it), on sale (every business can add it) or stopped (those who
 *   have it keep it; nobody new). Kept as HandsFreeOS's override (`platform.addon_overrides`), so every check that
 *   already reads an add-on's status follows it.
 * - **Prices**: monthly (none: free), yearly (none: monthly only), the free trial, and a sale (`platform.addon_offers`).
 * - **The list**: promoted ones first, then the rest, each in the order staff set, then the catalogue's.
 */
import { formatUtcDate } from '../crm/format';
import { money } from '../money/format';
import {
  addonPriceOf,
  ADDON_BILLING_WORDS,
  saleRunning,
  type AddonOffers,
  type AddonOfferSettings,
  type AddonPrice,
} from './billing';
import type { AddonBilling, CatalogStatus } from './manifest';

/** Where an add-on stands for every business, as Admin → Add-on prices says it. */
export const ADDON_SELLING = ['hidden', 'on_sale', 'stopped'] as const;
export type AddonSelling = (typeof ADDON_SELLING)[number];

/** What the page shows for an add-on whose status is switched off everywhere (only set before this page). */
export type AddonSellingShown = AddonSelling | 'off';

/** The selling state an add-on's status (with any override) amounts to. */
export function sellingOf(status: CatalogStatus): AddonSellingShown {
  if (status === 'available') return 'on_sale';
  if (status === 'deprecated') return 'stopped';
  if (status === 'unavailable') return 'off';
  return 'hidden';
}

/**
 * The override that makes an add-on whose code says `codeStatus` stand as `selling`: null when the code already says
 * it (no override needed).
 */
export function overrideFor(
  codeStatus: CatalogStatus,
  selling: AddonSelling,
): 'built' | 'available' | 'deprecated' | null {
  if (selling === 'on_sale') return codeStatus === 'available' ? null : 'available';
  if (selling === 'stopped') return codeStatus === 'deprecated' ? null : 'deprecated';
  return ['development', 'beta', 'built'].includes(codeStatus) ? null : 'built';
}

/** An add-on's settings as staff would start from: what they saved, else its manifest's price and trial. */
export function offerOrDefault(
  m: { readonly id: string; readonly billing: AddonBilling },
  offers: AddonOffers,
): AddonOfferSettings {
  const saved = offers[m.id];
  if (saved) return saved;
  const price = addonPriceOf(m);
  return {
    monthlyCents: price?.monthlyCents ?? null,
    yearlyCents: null,
    trialDays: price?.trialDays ?? 0,
    sale: null,
    promoted: false,
    position: 0,
    badge: null,
  };
}

/**
 * The order the Add-ons page lists add-ons in: promoted ones first, then the rest; within each, the place staff set
 * (lowest first), then the catalogue's order. Add-ons staff never placed come after those they did, in the catalogue's.
 */
export function addonListOrder<T extends { readonly addonId: string }>(
  rows: readonly T[],
  offers: AddonOffers,
  catalogOrder: readonly string[],
): T[] {
  const place = (id: string) => {
    const i = catalogOrder.indexOf(id);
    return i < 0 ? Number.MAX_SAFE_INTEGER : i;
  };
  const placed = (id: string) => (offers[id] ? offers[id]!.position : Number.MAX_SAFE_INTEGER);
  return [...rows].sort(
    (a, b) =>
      Number(!offers[a.addonId]?.promoted) - Number(!offers[b.addonId]?.promoted) ||
      placed(a.addonId) - placed(b.addonId) ||
      place(a.addonId) - place(b.addonId),
  );
}

/** Whole dollars or cents, as staff type them back in: 4700 → "47", 4750 → "47.50". */
export const centsToTyped = (cents: number | null): string =>
  cents === null ? '' : cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2);

const day = (iso: string): string => formatUtcDate(new Date(iso));

/** How many businesses use an add-on, for its row. */
export interface AddonOfferCounts {
  readonly running: number;
  readonly trial: number;
  readonly paying: number;
  readonly yearly: number;
  readonly pastDue: number;
  readonly gifts: number;
  /** What the payers bring in a month, a yearly price over twelve. */
  readonly monthlyCents: number;
}

/** The words on Admin → Add-on prices. */
export const ADDON_OFFER_WORDS = {
  title: 'Add-on prices',
  intro:
    'Set what each add-on costs, whether businesses can add it, and where it sits on their Add-ons page. Businesses already paying keep the price they started at; a new price is for new sign-ups.',
  phoneNote:
    'The phone app never shows prices (App Store rules). There, a paid add-on says to add it from HandsFreeOS on the web.',
  selling: {
    hidden: 'Hidden',
    on_sale: 'On sale',
    stopped: 'Stopped selling',
    off: 'Switched off everywhere',
  } as Readonly<Record<AddonSellingShown, string>>,
  sellingDetail: {
    hidden: 'Only businesses you give it to (on their page in Businesses) can add it.',
    on_sale: 'Every business’s owners and admins can add it from their Add-ons page.',
    stopped: 'Businesses that have it keep it. Nobody new can add it.',
    off: 'It runs nowhere, and nobody can add it. Pick another choice to let it back on.',
  } as Readonly<Record<AddonSellingShown, string>>,
  stillBuilding: 'Still being built',
  stillBuildingDetail:
    'Its code says it isn’t finished yet. You can still put it on sale; check it works first.',
  promoted: 'Promoted',
  badgeShown: (badge: string) => `Badge: ${badge}`,
  free: 'Free',
  monthOnly: (cents: number) => `${money(cents)} a month`,
  monthAndYear: (m: number, y: number) => `${money(m)} a month or ${money(y)} a year`,
  trialDays: (n: number) => (n > 0 ? `${n} days free` : 'No free trial'),
  saleOn: 'Sale on',
  saleEnded: 'Sale ended',
  saleUntil: (iso: string) => `Sale until ${day(iso)}`,
  shownAs: 'Businesses see',
  counts: (c: AddonOfferCounts) => {
    const parts = [`${c.running.toLocaleString('en-US')} using it`];
    if (c.trial) parts.push(`${c.trial.toLocaleString('en-US')} in a free trial`);
    if (c.paying)
      parts.push(
        `${c.paying.toLocaleString('en-US')} paying${c.yearly ? ` (${c.yearly.toLocaleString('en-US')} yearly)` : ''}`,
      );
    if (c.pastDue) parts.push(`${c.pastDue.toLocaleString('en-US')} behind on a payment`);
    if (c.gifts) parts.push(`${c.gifts.toLocaleString('en-US')} free from HandsFreeOS`);
    return parts.join(' · ');
  },
  brings: (cents: number) => `${money(cents)} a month`,
  changed: (when: string, who: string | null) =>
    `Last changed ${day(when)}${who ? ` by ${who}` : ''}`,

  // Editing.
  edit: 'Edit prices',
  editTitle: (name: string) => `${name}: prices`,
  monthly: 'Monthly price',
  monthlyHint: 'Leave empty to make it free.',
  yearly: 'Yearly price',
  yearlyHint: 'Leave empty to offer monthly only.',
  yearlySaves: (cents: number) => `Saves ${money(cents)} against paying monthly for a year.`,
  trial: 'Free trial',
  trialHint: 'Days free the first time a business adds it. 0 for none.',
  days: 'days',
  badge: 'Badge',
  badgeHint: 'A few words beside its name, like “New” or “Most popular”. Leave empty for none.',
  sale: 'Sale',
  saleToggle: 'Run a sale',
  saleHint: 'A lower price for businesses that add it while the sale is on.',
  saleMonthly: 'Sale monthly price',
  saleYearly: 'Sale yearly price',
  salePayments: 'Sale price lasts',
  salePaymentsFor: 'For their first',
  salePaymentsCount: 'payments, then the regular price',
  salePaymentsHowMany: 'How many payments',
  salePaymentsForever: 'For as long as they keep it',
  saleEnds: 'Sale ends',
  saleEndsHint: 'The last day new businesses get it. Leave empty to run it until you end it.',
  save: 'Save prices',
  saved: (name: string) => `${name}’s prices are saved.`,
  madePaid: (name: string, n: number) =>
    n
      ? `${name} now has a price. ${n.toLocaleString('en-US')} ${n === 1 ? 'business that has it keeps' : 'businesses that have it keep'} it free.`
      : `${name} now has a price.`,
  madeFree: (name: string, n: number) =>
    n
      ? `${name} is free now. ${n.toLocaleString('en-US')} ${n === 1 ? 'business stops' : 'businesses stop'} paying for it.`
      : `${name} is free now.`,
  freeToPaidWarning:
    'Giving a free add-on a price: every business that has it now keeps it free, so nothing of theirs turns off.',
  paidToFreeWarning:
    'Making it free stops what every business pays for it, from now. Nothing is refunded.',

  // Selling.
  sellingLabel: 'Who can add it',
  confirmOnSaleTitle: (name: string) => `Put ${name} on sale?`,
  confirmOnSale: (name: string, line: string | null) =>
    `Every business’s owners and admins will see ${name} on their Add-ons page and can add it${line ? `: ${line}` : ''}. Businesses that voted for it hear it’s here.`,
  confirmOnSaleButton: 'Put it on sale',
  confirmStopTitle: (name: string) => `Stop selling ${name}?`,
  confirmStop:
    'Businesses that have it keep it, and keep paying for it. Nobody new can add it, and you can’t give it free while it’s stopped.',
  confirmStopButton: 'Stop selling',
  confirmHideTitle: (name: string) => `Hide ${name}?`,
  confirmHide:
    'Businesses that have it keep it, and keep paying for it. Only businesses you give it to can add it.',
  confirmHideButton: 'Hide it',
  sellingSaid: (name: string, selling: AddonSelling) =>
    selling === 'on_sale'
      ? `${name} is on sale.`
      : selling === 'stopped'
        ? `${name} is no longer sold.`
        : `${name} is hidden.`,

  // Order.
  order: 'Order on the Add-ons page',
  orderHint:
    'Promoted add-ons stay at the top, above the rest. Drag to change the order, or use the arrows.',
  moveUp: (name: string) => `Move ${name} up`,
  moveDown: (name: string) => `Move ${name} down`,
  dragHandle: (name: string) => `Drag ${name}`,
  promote: 'Promote',
  unpromote: 'Stop promoting',
  promotedSaid: (name: string) => `${name} stays at the top of the Add-ons list.`,
  unpromotedSaid: (name: string) => `${name} is no longer promoted.`,
  orderSaved: 'The order is saved.',
  empty: 'HandsFreeOS has no add-ons built yet.',

  // Its AI (the add-on teamwork plan): held until staff turn it on, for every business at once.
  ai: 'Its AI',
  aiDetail: (on: boolean) =>
    on
      ? 'Looks around each business that has it and leaves ideas.'
      : 'Held: it looks nowhere until you turn it on.',
  aiLabel: (name: string, on: boolean) => (on ? `Hold ${name}’s AI` : `Turn on ${name}’s AI`),
  confirmAiOnTitle: (name: string) => `Turn on ${name}’s AI everywhere?`,
  confirmAiOn:
    'Its AI starts looking around every business that has this add-on, each morning and when things happen, and leaves ideas on Home. Each look comes out of that business’s money for ideas (up to $1 a day unless they change it).',
  confirmAiOnButton: 'Turn it on',
  aiSaid: (name: string, on: boolean) =>
    on ? `${name}’s AI is on for every business that has it.` : `${name}’s AI is held everywhere.`,
} as const;

/** One price line as a business sees it before adding it, or "Free". */
export function shownAs(price: AddonPrice | null): string {
  return price ? ADDON_BILLING_WORDS.offer(price, true) : ADDON_OFFER_WORDS.free;
}

/** The short price summary on an add-on's row. */
export function priceSummary(o: AddonOfferSettings, now: Date = new Date()): string {
  const W = ADDON_OFFER_WORDS;
  if (o.monthlyCents === null) return W.free;
  const base =
    o.yearlyCents !== null
      ? W.monthAndYear(o.monthlyCents, o.yearlyCents)
      : W.monthOnly(o.monthlyCents);
  const parts = [base, W.trialDays(o.trialDays)];
  if (o.sale)
    parts.push(
      saleRunning(o.sale, now)
        ? o.sale.endsAt
          ? W.saleUntil(o.sale.endsAt)
          : W.saleOn
        : W.saleEnded,
    );
  return parts.join(' · ');
}
