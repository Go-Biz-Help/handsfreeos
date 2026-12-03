/**
 * What an add-on costs and where a business stands paying for it (20261027028500, the owner's picks of 2026-11-17).
 * Browser-safe: the web, the phone and the worker all decide and say it with these.
 *
 * - **A monthly price for the whole business** (`billing.monthlyCents`), charged to the plan's cards in turn (the
 *   default, then each backup), on the day of the month it was added, yearly plans too (pick 3a).
 * - **14 days free the first time** a business adds a paid add-on, once per business and add-on (pick 2a).
 * - **A failed payment** is tried again once a day for `PLAN_RETRY_DAYS` days, like the plan's; then only that add-on
 *   turns off, with nothing deleted (pick 4a).
 * - **Turning it off from the Add-ons page** lets it run to the end of the trial or the month already paid, then it
 *   turns off on its own; nothing is refunded for part of a month (pick 5a). Turned off at once (Turn off now, the
 *   Assistant, uninstalling) it stops charging, and turning it back on before the paid month is up charges nothing
 *   more until then.
 * - **HandsFreeOS can give one free** (`platform.addon_grants`), until staff take it back or until a date (pick 6a).
 *   When a gift ends, a paid add-on turns off, unless the business chose to keep it paying (Keep it after that).
 * - **On sale only when the owner says** (pick 7a): its catalogue status says so (`available`); until then only a gift
 *   reaches a business.
 * - **Staff set all of it on Admin → Add-on prices** (20261027040200, the owner's ask of 2026-12-03): the monthly and
 *   yearly price, the trial, a sale, on sale or hidden (`platform.addon_overrides`), promoted, the order and a badge
 *   (`platform.addon_offers`, read as `AddonOffers`). Without a row there, the manifest's price stands. A business
 *   picks monthly or yearly when it adds one with a yearly price, and keeps the price it started at.
 */
import { formatUtcDate } from '../crm/format';
import { money } from '../money/format';
import { PLAN_RETRY_DAYS } from '../billing/rules';
import type { AddonBilling } from './manifest';

/** Days free the first time a business adds a paid add-on (the owner's pick 2a). */
export const ADDON_TRIAL_DAYS = 14;

/** How many days before a free trial or a gift ends its business is told: the plan's own reminder (3). */
export const ADDON_ENDING_DAYS = 3;

/** How often a paid add-on is charged: monthly, or yearly when it has a yearly price (20261027040200). */
export const ADDON_PERIODS = ['month', 'year'] as const;
export type AddonPeriod = (typeof ADDON_PERIODS)[number];

/**
 * A sale on an add-on (Admin → Add-on prices, 20261027040200): a lower price for businesses that add it while the sale
 * lasts, monthly or yearly or both, for their first `payments` payments (then the regular price) or for as long as
 * they keep it (`payments` null).
 */
export interface AddonSale {
  readonly monthlyCents: number | null;
  readonly yearlyCents: number | null;
  readonly payments: number | null;
  /** When it stops taking sign-ups; null until staff end it. */
  readonly endsAt: string | null;
}

/** What a paid add-on costs a business that adds it now. */
export interface AddonPrice {
  readonly monthlyCents: number;
  /** Null: monthly only. */
  readonly yearlyCents: number | null;
  readonly trialDays: number;
  /** A sale still taking sign-ups, or null. */
  readonly sale: AddonSale | null;
}

/**
 * What staff set for one add-on on Admin → Add-on prices (`platform.addon_offers`, 20261027040200). An add-on with
 * none costs what its manifest says and sits where the catalogue lists it.
 */
export interface AddonOfferSettings {
  /** Null: free. */
  readonly monthlyCents: number | null;
  /** Null: monthly only. */
  readonly yearlyCents: number | null;
  readonly trialDays: number;
  /** As saved: it may have ended (`endsAt` passed). */
  readonly sale: AddonSale | null;
  /** Kept at the top of the Add-ons list. */
  readonly promoted: boolean;
  /** Its place in the list, lowest first, among the promoted ones or the rest. */
  readonly position: number;
  /** A few words beside its name on the Add-ons page ("New"). */
  readonly badge: string | null;
}

/** Every add-on's settings staff saved, by id. */
export type AddonOffers = Readonly<Record<string, AddonOfferSettings>>;

/** Whether a sale still takes sign-ups: its last day hasn't passed, and it lowers at least one price. */
export const saleRunning = (sale: AddonSale | null | undefined, now: Date = new Date()): boolean =>
  !!sale &&
  (sale.monthlyCents !== null || sale.yearlyCents !== null) &&
  (!sale.endsAt || Date.parse(sale.endsAt) > now.getTime());

/**
 * A paid add-on's price, or null for a free one: what staff set on Admin → Add-on prices when they set it, else its
 * manifest's (`billing.monthlyCents`, `billing.trialDays`). A sale that has ended is left out.
 */
export function addonPriceOf(
  m: { readonly id: string; readonly billing: AddonBilling } | null | undefined,
  offers: AddonOffers = {},
  now: Date = new Date(),
): AddonPrice | null {
  if (!m) return null;
  const set = offers[m.id];
  if (set) {
    if (set.monthlyCents === null) return null;
    return {
      monthlyCents: set.monthlyCents,
      yearlyCents: set.yearlyCents,
      trialDays: set.trialDays,
      sale: saleRunning(set.sale, now) ? set.sale : null,
    };
  }
  if (m.billing.model !== 'paid' || !m.billing.monthlyCents) return null;
  return {
    monthlyCents: m.billing.monthlyCents,
    yearlyCents: null,
    trialDays: m.billing.trialDays ?? 0,
    sale: null,
  };
}

/** The regular price of one period, or null when it isn't offered (yearly on a monthly-only add-on). */
export const periodCents = (price: AddonPrice, period: AddonPeriod): number | null =>
  period === 'year' ? price.yearlyCents : price.monthlyCents;

/** The sale price of one period while a sale runs, or null. */
export const salePeriodCents = (price: AddonPrice, period: AddonPeriod): number | null =>
  price.sale ? (period === 'year' ? price.sale.yearlyCents : price.sale.monthlyCents) : null;

/**
 * What a business that adds it now, monthly or yearly, is charged: `priceCents` each payment, except `specialCents`
 * for its first `specialPayments` payments (a sale for so many payments). A sale for as long as they keep it is their
 * price. Null when that period isn't offered.
 */
export function addonStartTerms(
  price: AddonPrice,
  period: AddonPeriod,
): {
  readonly priceCents: number;
  readonly specialCents: number | null;
  readonly specialPayments: number | null;
} | null {
  const regular = periodCents(price, period);
  if (regular === null) return null;
  const sale = salePeriodCents(price, period);
  if (sale === null) return { priceCents: regular, specialCents: null, specialPayments: null };
  if (price.sale?.payments == null)
    return { priceCents: sale, specialCents: null, specialPayments: null };
  return { priceCents: regular, specialCents: sale, specialPayments: price.sale.payments };
}

/** A sale price a business still pays for its next few payments, then `priceCents`. */
export interface AddonSpecial {
  readonly cents: number;
  readonly paymentsLeft: number;
}

/** Where a business stands paying for one add-on, as `addon.list` hands it to the screens. */
export type AddonStanding =
  /** It costs nothing: a free add-on. */
  | { readonly kind: 'free' }
  /** HandsFreeOS gave it to this business free, until staff take it back or until `until`. */
  | {
      readonly kind: 'gift';
      readonly until: string | null;
      /** The business chose to keep it after the gift: its first charge is on `until`. */
      readonly keepsAfter: boolean;
      readonly priceCents: number | null;
    }
  /** In its free trial. `stopAt`: turned off from the page, it runs until then and is never charged. */
  | {
      readonly kind: 'trial';
      readonly priceCents: number;
      readonly trialEndsAt: string;
      readonly stopAt: string | null;
      readonly period?: AddonPeriod;
      readonly special?: AddonSpecial | null;
    }
  /** Paid by the month (or year). `stopAt`: turned off from the page, it runs to the end of what's paid. */
  | {
      readonly kind: 'paid';
      readonly priceCents: number;
      readonly nextChargeAt: string | null;
      readonly paidThrough: string | null;
      readonly stopAt: string | null;
      readonly period?: AddonPeriod;
      readonly special?: AddonSpecial | null;
    }
  /** Its last charge didn't go through: tried again daily until `offAt`, then it turns off. */
  | {
      readonly kind: 'past_due';
      readonly priceCents: number;
      readonly failedAt: string;
      readonly problem: string | null;
      readonly nextRetryAt: string | null;
      readonly offAt: string;
      readonly period?: AddonPeriod;
    }
  /**
   * Not paying for it now: never added, turned off, or turned off for not being paid. `paidThrough` is a month
   * already paid that hasn't run out (turning it back on before then charges nothing more until that day);
   * `trialLeft` is whether adding it starts the free trial.
   */
  | {
      readonly kind: 'unpaid';
      readonly priceCents: number;
      readonly paidThrough: string | null;
      readonly trialLeft: boolean;
    };

/** A business's row in `app.addon_subscriptions`, as the queries read it. */
export interface AddonSubscriptionFacts {
  readonly status: 'trial' | 'active' | 'past_due' | 'ended';
  readonly priceCents: number;
  readonly trialStartedAt: string | null;
  readonly trialEndsAt: string | null;
  readonly paidThrough: string | null;
  readonly nextChargeAt: string | null;
  readonly stopAt: string | null;
  readonly failedAt: string | null;
  readonly problem: string | null;
  readonly nextRetryAt: string | null;
  /** Monthly or yearly (20261027040200); monthly when left out. */
  readonly period?: AddonPeriod;
  readonly specialCents?: number | null;
  readonly specialPaymentsLeft?: number | null;
}

/** A gift from HandsFreeOS, as `platform.addon_grants` keeps it. */
export interface AddonGiftFacts {
  readonly until: string | null;
}

const DAY_MS = 24 * 3_600_000;

/** When a failed payment that first failed at `failedAt` turns the add-on off: after its last daily retry. */
export const addonOffAfterFailure = (failedAt: string): string =>
  new Date(new Date(failedAt).getTime() + (PLAN_RETRY_DAYS + 1) * DAY_MS).toISOString();

/** A sale price still owed on a subscription's next payments, or null. */
const specialOf = (sub: AddonSubscriptionFacts): AddonSpecial | null =>
  sub.specialCents != null && (sub.specialPaymentsLeft ?? 0) > 0
    ? { cents: sub.specialCents, paymentsLeft: sub.specialPaymentsLeft! }
    : null;

/**
 * Where a business stands with one add-on, from its price (the manifest's, or what staff set), the gift HandsFreeOS
 * gave it (if any, and not ended), and its subscription row (if any).
 */
export function addonStandingOf(
  price: AddonPrice | null,
  gift: AddonGiftFacts | null,
  sub: AddonSubscriptionFacts | null,
  now: Date = new Date(),
): AddonStanding {
  const live = (iso: string | null) => !!iso && new Date(iso).getTime() > now.getTime();
  if (gift)
    return {
      kind: 'gift',
      until: gift.until,
      keepsAfter:
        !!gift.until && !!sub && sub.status !== 'ended' && sub.nextChargeAt !== null && !sub.stopAt,
      priceCents: price?.monthlyCents ?? null,
    };
  // A business still paying an add-on that has since been made free keeps its row's price until it ends.
  if (!price && !(sub && sub.status !== 'ended')) return { kind: 'free' };
  const period: AddonPeriod = sub?.period ?? 'month';
  const priceCents = sub && sub.status !== 'ended' ? sub.priceCents : price!.monthlyCents;
  if (sub?.status === 'trial' && sub.trialEndsAt)
    return {
      kind: 'trial',
      priceCents,
      trialEndsAt: sub.trialEndsAt,
      stopAt: sub.stopAt,
      period,
      special: specialOf(sub),
    };
  if (sub?.status === 'active')
    return {
      kind: 'paid',
      priceCents,
      nextChargeAt: sub.nextChargeAt,
      paidThrough: sub.paidThrough,
      stopAt: sub.stopAt,
      period,
      special: specialOf(sub),
    };
  if (sub?.status === 'past_due' && sub.failedAt)
    return {
      kind: 'past_due',
      // What's owed: the sale price while it has sale payments left.
      priceCents: specialOf(sub)?.cents ?? priceCents,
      failedAt: sub.failedAt,
      problem: sub.problem,
      nextRetryAt: sub.nextRetryAt,
      offAt: addonOffAfterFailure(sub.failedAt),
      period,
    };
  if (!price) return { kind: 'free' };
  return {
    kind: 'unpaid',
    priceCents: price.monthlyCents,
    paidThrough: sub && live(sub.paidThrough) ? sub.paidThrough : null,
    trialLeft: price.trialDays > 0 && !sub?.trialStartedAt,
  };
}

/** When an add-on turned off from the page stops, if it's paid up or in its trial: null when it would stop at once. */
export function addonStopsAt(standing: AddonStanding): string | null {
  if (standing.kind === 'trial') return standing.stopAt ?? standing.trialEndsAt;
  if (standing.kind === 'paid') return standing.stopAt ?? standing.paidThrough;
  return null;
}

/** Whether a business pays for this add-on now (in its trial, paid up, or owing), and so has something to stop. */
export const addonRenews = (standing: AddonStanding): boolean =>
  (standing.kind === 'trial' || standing.kind === 'paid') && !standing.stopAt;

const day = (iso: string): string => formatUtcDate(new Date(iso));

/** "a month" or "a year". */
const per = (period: AddonPeriod = 'month'): string => (period === 'year' ? 'a year' : 'a month');

/** "your first 3 months" / "your first year", for someone adding it at a sale price for so many payments. */
const firstPayments = (n: number, period: AddonPeriod): string =>
  period === 'year'
    ? n === 1
      ? 'your first year'
      : `your first ${n} years`
    : n === 1
      ? 'your first month'
      : `your first ${n} months`;

/** "the next payment" / "the next 2 payments", for a business still paying a sale price. */
const nextPayments = (n: number): string =>
  n === 1 ? 'the next payment' : `the next ${n} payments`;

/** "$47 a month", or "$37 a month for the next 2 payments, then $47 a month" while a sale price is still owed. */
const owedPrice = (cents: number, period: AddonPeriod, special: AddonSpecial | null): string =>
  special
    ? `${money(special.cents)} ${per(period)} for ${nextPayments(special.paymentsLeft)}, then ${money(cents)} ${per(period)}`
    : `${money(cents)} ${per(period)}`;

/** What a new sign-up pays each period: "$47 a month", "$37 a month for your first 3 months, then $47 a month". */
function signUpPrice(
  terms: { priceCents: number; specialCents: number | null; specialPayments: number | null },
  period: AddonPeriod,
): string {
  return terms.specialCents !== null && terms.specialPayments
    ? `${money(terms.specialCents)} ${per(period)} for ${firstPayments(terms.specialPayments, period)}, then ${money(terms.priceCents)} ${per(period)}`
    : `${money(terms.priceCents)} ${per(period)}`;
}

/** One period's price as the card says it before it's added, with its sale when one runs. */
function periodOffer(price: AddonPrice, period: AddonPeriod): string | null {
  const regular = periodCents(price, period);
  if (regular === null) return null;
  const sale = salePeriodCents(price, period);
  if (sale === null) return `${money(regular)} ${per(period)}`;
  return price.sale?.payments
    ? `${money(sale)} ${per(period)} for ${firstPayments(price.sale.payments, period)}, then ${money(regular)}`
    : `${money(sale)} ${per(period)} (usually ${money(regular)})`;
}

/** What a year saves against twelve months, or 0. */
export const yearlySavingCents = (price: AddonPrice): number =>
  price.yearlyCents === null ? 0 : Math.max(0, price.monthlyCents * 12 - price.yearlyCents);

/** The words the Add-ons page, Settings → Billing & Usage, Admin and the emails say about an add-on's price. */
export const ADDON_BILLING_WORDS = {
  /** "$47 a month, after 14 days free" / "$47 a month" / "$470 a year". */
  price: (cents: number, trialDays: number, period: AddonPeriod = 'month') =>
    trialDays > 0
      ? `${money(cents)} ${per(period)}, after ${trialDays} days free`
      : `${money(cents)} ${per(period)}`,
  /**
   * Before it's added: "$47 a month or $470 a year, after 14 days free", with a sale when one runs ("$37 a month for
   * your first 3 months, then $47") and the day it ends.
   */
  offer: (price: AddonPrice, trialLeft: boolean) => {
    const parts = [periodOffer(price, 'month'), periodOffer(price, 'year')].filter(Boolean);
    const trial = trialLeft && price.trialDays > 0 ? `, after ${price.trialDays} days free` : '';
    const ends = price.sale?.endsAt ? `. Sale ends ${day(price.sale.endsAt)}` : '';
    return `${parts.join(' or ')}${trial}${ends}`;
  },
  /** Under the price, before it's added. */
  perBusiness: 'For your whole business. Texts, calls and AI it uses come out of your balance.',

  // Adding a paid one (web only: the phone never shows a price, App Store rule 3.1.3(f)).
  startTitle: (name: string) => `Add ${name}?`,
  /** Monthly or yearly, when it has a yearly price (the owner's pick of 2026-12-03: the business picks). */
  periodPick: 'How do you want to pay?',
  periodLabel: { month: 'Monthly', year: 'Yearly' } as Readonly<Record<AddonPeriod, string>>,
  /** A period's card when adding one: "$97 a month", or "$67 a month for your first 3 months, then $97" in a sale. */
  periodPrice: (price: AddonPrice, period: AddonPeriod) => periodOffer(price, period) ?? '',
  /** Against the regular monthly price, so a monthly sale never makes the saving look bigger than it is. */
  periodSaves: (cents: number, monthlyCents: number) =>
    `Save ${money(cents)} over 12 months at ${money(monthlyCents)}`,
  startTrial: (
    name: string,
    cents: number,
    days: number,
    ends: string,
    period: AddonPeriod = 'month',
    special: { specialCents: number | null; specialPayments: number | null } | null = null,
  ) =>
    `${name} is free for ${days} days, until ${day(ends)}. Then it’s ${signUpPrice({ priceCents: cents, specialCents: special?.specialCents ?? null, specialPayments: special?.specialPayments ?? null }, period)} on your default card. Turn it off before then and you won’t be charged.`,
  startPaid: (
    name: string,
    cents: number,
    period: AddonPeriod = 'month',
    special: { specialCents: number | null; specialPayments: number | null } | null = null,
  ) =>
    `${name} is ${signUpPrice({ priceCents: cents, specialCents: special?.specialCents ?? null, specialPayments: special?.specialPayments ?? null }, period)} for your whole business, charged to your default card today and each ${period} on this date. Turn it off any time; it runs to the end of the ${period} you paid for.`,
  startPaidUp: (name: string, until: string, cents: number, period: AddonPeriod = 'month') =>
    `You’ve already paid for ${name} through ${day(until)}, so nothing is charged today. Then it’s ${money(cents)} ${per(period)} on your default card.`,
  startTrialButton: 'Start free trial',
  startPaidButton: (cents: number, period: AddonPeriod = 'month') =>
    `Add for ${money(cents)} ${per(period)}`,
  startOnButton: 'Turn it on',
  needsCard: 'Add a card in Settings → Billing & Usage first. Your default card pays for add-ons.',
  addCardLink: 'Go to Billing & Usage',

  // Where it stands, under its name.
  gift: 'Free from HandsFreeOS.',
  giftUntil: (until: string) => `Free from HandsFreeOS until ${day(until)}.`,
  giftKeeps: (until: string, cents: number) =>
    `Free from HandsFreeOS until ${day(until)}. Then it’s ${money(cents)} a month on your default card.`,
  giftEnds: (until: string) =>
    `Free from HandsFreeOS until ${day(until)}. It turns off then, unless you keep it.`,
  trial: (
    ends: string,
    cents: number,
    period: AddonPeriod = 'month',
    special: AddonSpecial | null = null,
  ) => `Free trial until ${day(ends)}. Then it’s ${owedPrice(cents, period, special)}.`,
  trialStopping: (ends: string) =>
    `Free trial until ${day(ends)}. It turns off then, and you won’t be charged.`,
  paid: (
    cents: number,
    next: string | null,
    period: AddonPeriod = 'month',
    special: AddonSpecial | null = null,
  ) => {
    const said = owedPrice(cents, period, special);
    return next
      ? `${said.charAt(0).toUpperCase()}${said.slice(1)}. Next payment ${day(next)}.`
      : `${said}.`;
  },
  paidStopping: (until: string) =>
    `Paid through ${day(until)}. It turns off then, and you won’t be charged again.`,
  pastDue: (cents: number, problem: string | null, offAt: string) =>
    `Your ${money(cents)} payment for it didn’t go through${problem ? `: ${problem.replace(/\.$/, '')}` : ''}. We try your cards again once a day. If none goes through by ${day(offAt)}, it turns off. Add or change a card in Settings → Billing & Usage.`,
  paidUp: (until: string) =>
    `Paid through ${day(until)}. Turn it back on before then and nothing more is charged until that day.`,

  // Turning off a paid one, on the page.
  stopTitle: (name: string) => `Turn off ${name}?`,
  stopTrial: (ends: string) =>
    `Your free trial runs until ${day(ends)}, so it keeps working until then and turns off on its own. You won’t be charged.`,
  stopPaid: (until: string) =>
    `You’ve paid through ${day(until)}, so it keeps working until then and turns off on its own. You won’t be charged again.`,
  stopLater: (at: string) => `Turn off on ${day(at)}`,
  stopNow: 'Turn off now',
  stopNowNote: 'Turning it off now doesn’t refund the rest of what you’ve paid for.',
  stopped: (name: string, at: string) => `${name} turns off on ${day(at)}.`,
  keep: 'Keep it',
  keepAfterGift: (cents: number) => `Keep it after that (${money(cents)} a month)`,
  kept: (name: string) => `${name} stays on.`,
  keptAfterGift: (name: string, until: string) =>
    `${name} stays on after ${day(until)}, on your default card.`,
  /** On the phone, in place of a price or a way to pay (App Store rule 3.1.3(f)). */
  onTheWeb: 'Add it from HandsFreeOS on the web.',
  manageOnTheWeb: 'Manage it from HandsFreeOS on the web.',

  // Settings → Billing & Usage.
  billingTitle: 'Add-ons',
  billingBlurb:
    'Each add-on is charged to your default card on the day you added it, each month or each year. If it’s declined, your backup cards are tried in order.',
  billingNone: 'You don’t pay for any add-ons.',
  billingManage: 'Turn add-ons on and off in Add-ons, at the bottom of the side menu.',
  charged: (cents: number, at: string) => `${money(cents)} on ${day(at)}`,
  recentCharges: 'Recent add-on payments',
} as const;

/**
 * One line on where a business stands with an add-on, or null when there's nothing to say (a free add-on). `price` is
 * what adding it would cost now, for one not added yet.
 */
export function addonStandingLine(
  standing: AddonStanding,
  price: AddonPrice | null = null,
): string | null {
  const W = ADDON_BILLING_WORDS;
  switch (standing.kind) {
    case 'free':
      return null;
    case 'gift':
      if (!standing.until) return W.gift;
      if (standing.priceCents === null) return W.giftUntil(standing.until);
      return standing.keepsAfter
        ? W.giftKeeps(standing.until, standing.priceCents)
        : W.giftEnds(standing.until);
    case 'trial':
      return standing.stopAt
        ? W.trialStopping(standing.stopAt)
        : W.trial(
            standing.trialEndsAt,
            standing.priceCents,
            standing.period,
            standing.special ?? null,
          );
    case 'paid':
      return standing.stopAt
        ? W.paidStopping(standing.stopAt)
        : W.paid(
            standing.priceCents,
            standing.nextChargeAt,
            standing.period,
            standing.special ?? null,
          );
    case 'past_due':
      return W.pastDue(standing.priceCents, standing.problem, standing.offAt);
    case 'unpaid':
      if (standing.paidThrough) return W.paidUp(standing.paidThrough);
      return price ? W.offer(price, standing.trialLeft) : W.price(standing.priceCents, 0);
  }
}

/**
 * What adding (or turning back on) a paid add-on would do, monthly or yearly, for the question asked first: a trial,
 * a charge today, or nothing until what's already paid runs out. `now` is when it's asked.
 */
export function addonStartWords(
  name: string,
  standing: AddonStanding,
  price: AddonPrice | null,
  period: AddonPeriod = 'month',
  now: Date = new Date(),
): { readonly body: string; readonly button: string } | null {
  const W = ADDON_BILLING_WORDS;
  if (standing.kind !== 'unpaid') return null;
  if (standing.paidThrough)
    return {
      body: W.startPaidUp(name, standing.paidThrough, standing.priceCents),
      button: W.startOnButton,
    };
  const terms = price ? addonStartTerms(price, period) : null;
  const cents = terms?.priceCents ?? standing.priceCents;
  const trialDays = price?.trialDays ?? 0;
  if (standing.trialLeft && trialDays > 0)
    return {
      body: W.startTrial(
        name,
        cents,
        trialDays,
        new Date(now.getTime() + trialDays * DAY_MS).toISOString(),
        period,
        terms,
      ),
      button: W.startTrialButton,
    };
  return {
    body: W.startPaid(name, cents, period, terms),
    button: W.startPaidButton(terms?.specialCents ?? cents, period),
  };
}

// ---------- Admin → Businesses → a business: giving add-ons free ----------

/** A gift as `platform.business.get` lists it: `freeUntil` is the midnight (UTC) it ends, null until taken back. */
export interface AddonGiftRecord {
  readonly addonId: string;
  readonly note: string | null;
  readonly freeUntil: string | null;
}

/** A business's subscription to a paid add-on as `platform.business.get` lists it. */
export interface AddonSubscriptionRecord {
  readonly addonId: string;
  readonly status: 'trial' | 'active' | 'past_due' | 'ended';
  readonly priceCents: number;
  readonly trialEndsAt: string | null;
  readonly nextChargeAt: string | null;
  readonly stopAt: string | null;
  /** Monthly or yearly (20261027040200); monthly when left out. */
  readonly period?: AddonPeriod;
}

/** One add-on on the Admin page's Give add-ons free list, as staff (and the Assistant) see it. */
export interface AddonGiftRow {
  readonly addonId: string;
  readonly name: string;
  /** "$47 a month" or "free", and "not on sale yet" while only a gift reaches a business. */
  readonly price: string;
  /** Given free now (not taken back, and its last free day hasn't passed). */
  readonly given: boolean;
  /** "Free from HandsFreeOS · they can add it", "Free through Dec 1 · they can add it", "Gift ended …", "Not given". */
  readonly status: string;
  /** What the business pays for it now, if anything. */
  readonly paying: string | null;
  readonly note: string | null;
  /** A live gift's last free day, as a date ("2026-12-01"); null when it lasts until taken back. */
  readonly lastFreeDay: string | null;
}

/**
 * Where each add-on stands for every business, as staff see it from a business's page: its status with HandsFreeOS's
 * override applied (on sale, hidden, stopped), and its monthly price now (null: free). `platform.business.get` hands
 * it to the page, which never reads the offers or overrides itself.
 */
export type AddonSellingFacts = Readonly<
  Record<string, { readonly status: string; readonly monthlyCents: number | null }>
>;

/**
 * The add-ons staff can give a business free (the owner's pick 6a): one still being built or hidden, to try it, and a
 * paid one that's on sale. One switched off or on its way out can't be given (`addon_not_grantable`).
 */
export const addonsToGive = <
  M extends {
    readonly id: string;
    readonly catalog: { readonly status: string };
    readonly billing: AddonBilling;
  },
>(
  catalog: readonly M[],
  selling: AddonSellingFacts = {},
): M[] =>
  catalog.filter((m) => {
    const status = selling[m.id]?.status ?? m.catalog.status;
    const paid = selling[m.id] ? selling[m.id]!.monthlyCents !== null : addonPriceOf(m) !== null;
    return ['development', 'beta', 'built'].includes(status) || (status === 'available' && paid);
  });

const lastDayOf = (freeUntil: string): string =>
  new Date(Date.parse(freeUntil) - DAY_MS).toISOString().slice(0, 10);

/** What a business pays for one add-on now, in staff's words: nothing when it never started or has ended. */
function payingLine(s: AddonSubscriptionRecord | undefined): string | null {
  if (!s || s.status === 'ended') return null;
  if (s.status === 'trial')
    return s.stopAt
      ? `In its free trial, turning off ${day(s.stopAt)}`
      : `In its free trial${s.trialEndsAt ? ` until ${day(s.trialEndsAt)}` : ''}`;
  if (s.status === 'past_due') return 'Its last payment failed; trying their cards daily';
  return s.stopAt
    ? `Paid through ${day(s.stopAt)}, then turning off`
    : `Pays ${money(s.priceCents)} ${per(s.period ?? 'month')}${s.nextChargeAt ? `, next ${day(s.nextChargeAt)}` : ''}`;
}

/** The Give add-ons free list for one business: each add-on staff can give, whether it's given, and what it pays. */
export function addonGiftRows(
  catalog: readonly {
    readonly id: string;
    readonly name: string;
    readonly catalog: { readonly status: string };
    readonly billing: AddonBilling;
  }[],
  grants: readonly AddonGiftRecord[],
  subscriptions: readonly AddonSubscriptionRecord[],
  now: Date = new Date(),
  selling: AddonSellingFacts = {},
): AddonGiftRow[] {
  const live = (g: AddonGiftRecord) => !g.freeUntil || Date.parse(g.freeUntil) > now.getTime();
  return addonsToGive(catalog, selling).map((m) => {
    const g = grants.find((x) => x.addonId === m.id && live(x));
    const gone = grants.find((x) => x.addonId === m.id && !live(x));
    const monthly = selling[m.id]
      ? selling[m.id]!.monthlyCents
      : (addonPriceOf(m)?.monthlyCents ?? null);
    const status = selling[m.id]?.status ?? m.catalog.status;
    const lastFreeDay = g?.freeUntil ? lastDayOf(g.freeUntil) : null;
    return {
      addonId: m.id,
      name: m.name,
      price: `${monthly !== null ? `${money(monthly)} a month` : 'free'}${status !== 'available' ? ' · not on sale yet' : ''}`,
      given: !!g,
      status: g
        ? `${lastFreeDay ? `Free through ${formatUtcDate(new Date(`${lastFreeDay}T12:00:00Z`))}` : 'Free from HandsFreeOS'} · they can add it`
        : gone?.freeUntil
          ? `Gift ended ${formatUtcDate(new Date(`${lastDayOf(gone.freeUntil)}T12:00:00Z`))}`
          : 'Not given',
      paying: payingLine(subscriptions.find((s) => s.addonId === m.id)),
      note: g?.note ?? null,
      lastFreeDay,
    };
  });
}
