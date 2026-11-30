/**
 * How often a plan bills, in the words each provider uses for it.
 *
 * Our plans bill every month, quarter or year, times a count ("every 3 months" is month × 3). Stripe takes any
 * count of months or years. Square only names a handful of rhythms, so a plan is refused before it is sold
 * through Square in a rhythm Square has no name for, rather than billed in the nearest one. Until 23 Nov 2026
 * every Square plan that wasn't yearly was made monthly, so a quarterly plan would have billed every month.
 *
 * Pure, so the command that sells a plan and the worker that makes it at Square ask the same question.
 */
import type { PlanInterval } from '../schemas/money';

/** How many months one cycle of a plan is: a quarter is three, a year twelve. */
export function planMonths(interval: PlanInterval | 'month' | 'year', count: number): number {
  const n = Math.max(1, Math.trunc(count));
  return interval === 'year' ? 12 * n : interval === 'quarter' ? 3 * n : n;
}

/** Square's rhythms that are a whole number of months (its `SubscriptionCadence`), by how many months each is. */
const SQUARE_CADENCES: Readonly<Record<number, string>> = {
  1: 'MONTHLY',
  2: 'EVERY_TWO_MONTHS',
  3: 'QUARTERLY',
  4: 'EVERY_FOUR_MONTHS',
  6: 'EVERY_SIX_MONTHS',
  12: 'ANNUAL',
  24: 'EVERY_TWO_YEARS',
};

/** Square's name for how often this plan bills, or null when Square has none for it. */
export function squareCadenceOf(
  interval: PlanInterval | 'month' | 'year',
  count: number,
): string | null {
  return SQUARE_CADENCES[planMonths(interval, count)] ?? null;
}

/** The rhythms Square can bill, in words, for a refusal to offer instead. */
export const SQUARE_CADENCE_WORDS = 'every 1, 2, 3, 4 or 6 months, every year, or every 2 years';

// ---------- the dates a plan billed by emailed invoice falls on ----------

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Days in a month (1–12) of a year. */
const daysIn = (year: number, month: number): number =>
  new Date(Date.UTC(year, month, 0)).getUTCDate();

/**
 * The day `months` whole months after `anchor` ("2026-01-31" + 1 is "2026-02-28"): the anchor's day of the month, or
 * the month's last day when it is shorter. Always counted from the anchor, never from the last bill, so a plan billed
 * on the 31st is back on the 31st after February.
 */
export function addPlanMonths(anchor: string, months: number): string {
  const m = ISO_DAY.exec(anchor);
  if (!m) throw new Error(`not a date: ${anchor}`);
  const total = Number(m[1]) * 12 + (Number(m[2]) - 1) + Math.trunc(months);
  const year = Math.floor(total / 12);
  const month = (total % 12) + 1;
  const day = Math.min(Number(m[3]), daysIn(year, month));
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * The first bill date of a plan's rhythm (its anchor plus whole cycles) that falls after `after`, or on it when
 * `onOrAfter` is set. A bill date passed while nothing ran (a pause, a quiet worker) is skipped rather than billed
 * late, so a customer is never sent a pile of invoices at once.
 */
export function nextPlanBillOn(
  anchor: string,
  every: { readonly interval: PlanInterval | 'month' | 'year'; readonly intervalCount: number },
  after: string,
  opts: { readonly onOrAfter?: boolean } = {},
): string {
  const step = planMonths(every.interval, every.intervalCount);
  const a = ISO_DAY.exec(anchor);
  const b = ISO_DAY.exec(after);
  if (!a || !b) throw new Error(`not a date: ${a ? after : anchor}`);
  const apart = (Number(b[1]) - Number(a[1])) * 12 + (Number(b[2]) - Number(a[2]));
  // Start a cycle or so early and walk forward: a month's length makes the exact count awkward, not the walk.
  let k = Math.max(0, Math.floor(apart / step) - 1);
  for (;;) {
    const day = addPlanMonths(anchor, k * step);
    if (day > after || (opts.onOrAfter && day === after)) return day;
    k += 1;
  }
}

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

/** "Dec 1 to Dec 31, 2026", or "Dec 15, 2026 to Jan 14, 2027": what one emailed plan invoice covers. */
export function planPeriodWords(from: string, until: string): string {
  const f = ISO_DAY.exec(from);
  const u = ISO_DAY.exec(until);
  if (!f || !u) return `${from} to ${until}`;
  const day = (m: RegExpExecArray) => `${SHORT_MONTHS[Number(m[2]) - 1]} ${Number(m[3])}`;
  return f[1] === u[1]
    ? `${day(f)} to ${day(u)}, ${u[1]}`
    : `${day(f)}, ${f[1]} to ${day(u)}, ${u[1]}`;
}

/** The day before a date: the last day a plan invoice covers is the day before the next one is due. */
export function planDayBefore(date: string): string {
  const m = ISO_DAY.exec(date);
  if (!m) throw new Error(`not a date: ${date}`);
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) - 1))
    .toISOString()
    .slice(0, 10);
}
