/**
 * Admin → Money (20261027039800): HandsFreeOS's own books, staff only. Browser-safe.
 */
import { z } from 'zod';
import {
  BALANCE_PROVIDERS,
  MONEY_LOG_KINDS,
  MONEY_LOG_VIEWS,
  MONEY_PROVIDERS,
} from '../money/admin-money';
import { canonicalTimeZone, isValidTimeZone } from '../intl/time-zones';
import { isoDateTime, uuid } from './common';

/**
 * The time zone the days are counted in: the person's own, from their browser, on core's list (an older name as its
 * current zone). Left out, HandsFreeOS's own (Chicago, where the business is run).
 */
export const MoneyZone = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .refine(isValidTimeZone, 'That time zone isn’t one we know. Reload the page and try again.')
  .overwrite((zone) => canonicalTimeZone(zone) ?? zone)
  .default('America/Chicago');

const LONGEST_MS = 3 * 366 * 86_400_000;

const range = {
  from: isoDateTime,
  to: isoDateTime,
};
const rangeOk = (r: { from: string; to: string }) => {
  const span = new Date(r.to).getTime() - new Date(r.from).getTime();
  return span > 0 && span <= LONGEST_MS;
};
const RANGE_PROBLEM = {
  message: 'Pick an end date after the start date, at most three years apart.',
  path: ['to'],
};

const cents = z.int();
const Count = z.object({ cents, count: z.int() });

export const AdminMoneyGetInput = z
  .object({ ...range, zone: MoneyZone })
  .refine(rangeOk, RANGE_PROBLEM);

export const AdminMoneyGetOutput = z.object({
  from: isoDateTime,
  to: isoDateTime,
  zone: z.string(),
  /** Plans, add-ons, top-ups and texting fees that reached Stripe, before refunds. */
  inCents: cents,
  refundsCents: cents,
  /** Providers, texting fees passed on, card fees (estimated) and affiliates' shares. */
  costCents: cents,
  profitCents: cents,
  incoming: z.object({ plans: Count, addons: Count, topups: Count, fees: Count }),
  costs: z.object({ providersCents: cents, cardFeesCents: cents, commissionsCents: cents }),
  usage: z.object({
    chargedCents: cents,
    costCents: cents,
    ownCostCents: cents,
    events: z.int(),
  }),
  credit: Count,
  providers: z.array(
    z.object({
      provider: z.enum(MONEY_PROVIDERS),
      name: z.string(),
      costCents: cents,
      chargedCents: cents,
      ownCostCents: cents,
      events: z.int(),
      uses: z.array(
        z.object({
          label: z.string(),
          costCents: cents,
          chargedCents: cents,
          events: z.int(),
        }),
      ),
    }),
  ),
  addons: z.array(z.object({ addonId: z.string(), name: z.string(), cents, count: z.int() })),
  bucket: z.enum(['day', 'month']),
  buckets: z.array(z.object({ key: z.string(), inCents: cents, costCents: cents })),
  /** As things stand now, whatever the dates: our own businesses left out. */
  now: z.object({
    plans: z.object({
      paying: z.object({ count: z.int(), monthlyCents: cents }),
      trial: z.object({ count: z.int(), monthlyCents: cents }),
      pastDue: z.object({ count: z.int(), monthlyCents: cents }),
      free: z.object({ count: z.int() }),
      stopping: z.object({ count: z.int(), monthlyCents: cents }),
    }),
    addons: z.object({
      paying: z.object({ count: z.int(), monthlyCents: cents }),
      trial: z.object({ count: z.int(), monthlyCents: cents }),
    }),
    /** Paying plans and add-ons, a month. */
    monthlyCents: cents,
    balances: z.object({ held: Count, owed: Count }),
  }),
});

export const AdminMoneyLogInput = z
  .object({
    ...range,
    view: z
      .enum(Object.keys(MONEY_LOG_VIEWS) as [keyof typeof MONEY_LOG_VIEWS])
      .default('payments'),
    /** The last row of the page before, as `nextCursor` gave it. */
    cursor: z.string().max(200).optional(),
    limit: z.int().min(1).max(200).default(50),
  })
  .refine(rangeOk, RANGE_PROBLEM);

export const AdminMoneyLogOutput = z.object({
  rows: z.array(
    z.object({
      id: uuid,
      at: isoDateTime,
      kind: z.enum(MONEY_LOG_KINDS),
      /** A short tag: Plan, Top-up, Anthropic (Claude)… */
      tag: z.string(),
      /** What it was, in words. */
      what: z.string(),
      workspaceId: uuid.nullable(),
      business: z.string(),
      /** One of HandsFreeOS's own businesses. */
      own: z.boolean(),
      status: z.string(),
      /** Money that came in; negative went back out. */
      inCents: cents,
      /** What a balance was charged, or the free credit given. */
      chargedCents: cents,
      /** What it cost HandsFreeOS. */
      costCents: cents,
    }),
  ),
  nextCursor: z.string().nullable(),
});

export const ProviderBalancesInput = z.object({ zone: MoneyZone });

export const RunOutValue = z.object({
  state: z.enum(['out', 'soon', 'ok', 'no_use', 'unknown']),
  daysLeft: z.number().nullable(),
  /** YYYY-MM-DD, where the person is. */
  runsOutOn: z.string().nullable(),
  fillUpBy: z.string().nullable(),
});

export const ProviderBalancesOutput = z.object({
  providers: z.array(
    z.object({
      provider: z.enum(BALANCE_PROVIDERS),
      name: z.string(),
      /** Read by the worker every hour; otherwise staff type it in. */
      readsHourly: z.boolean(),
      billingUrl: z.string(),
      latest: z
        .object({
          cents,
          source: z.enum(['read', 'typed']),
          at: isoDateTime,
          byName: z.string().nullable(),
          note: z.string(),
        })
        .nullable(),
      /** Typed ones: what we measured it used since. */
      usedSinceCents: cents.nullable(),
      /** What's left now, as best we know. */
      leftCents: cents.nullable(),
      perDayCents: cents.nullable(),
      /** The day's spend came from the provider's own readings, not our measure. */
      perDayFromReadings: z.boolean(),
      runOut: RunOutValue,
    }),
  ),
});

export const ProviderBalanceSetInput = z.object({
  provider: z.enum(BALANCE_PROVIDERS),
  /** What their billing page says is left, in cents. Twilio's can be under zero. */
  balanceCents: z
    .int()
    .min(-10_000_000, 'That’s further under zero than any balance goes. Check the amount.')
    .max(10_000_000_000, 'That’s more than any balance holds. Check the amount.'),
  note: z.string().trim().max(300).default(''),
});

export const ProviderBalanceSetOutput = z.object({
  id: uuid,
  provider: z.enum(BALANCE_PROVIDERS),
  balanceCents: cents,
  at: isoDateTime,
});
