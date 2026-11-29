/**
 * Staff change a business's plan from its page in Admin (20261027037800, the owner's ask of 2026-11-29): when its
 * free trial ends, the day of its next payment, its regular price, a special amount for its next few payments, and
 * whether it's billed by the month or the year. Browser-safe: the Admin page, the commands and the worker's email all
 * use these, so the limits, the schedule and the words are written once.
 *
 * - **Nothing is charged on the spot.** Each change only moves what the hourly sweep charges, and when.
 * - **Days keep their time of day:** a trial or payment moved to Dec 11 is due at the same hour it was due before, so
 *   the sweep charges it on that day wherever it runs.
 * - **A special amount** is charged instead of the price (and any code's discount) for its payments, then the price
 *   comes back on its own. $0 makes those payments free.
 * - **Monthly or yearly** moves the spot to the other plan from its next payment: the paid month or year runs out
 *   first, then the new price is charged for a month or a year.
 */
import { formatUtcDate } from '../crm/format';
import { money } from '../money/format';

export const STAFF_PLAN_LIMITS = {
  /** The least a regular price may be: Stripe won't charge under 50¢. */
  minPriceCents: 100,
  maxPriceCents: 1_000_000,
  maxSpecialCents: 1_000_000,
  maxSpecialPayments: 24,
  /** How far out a free trial may be made to end. */
  trialMaxDays: 365,
  /** How far out the next payment may be moved: a little over a year, for a yearly plan. */
  payDayMaxDays: 400,
  noteMax: 500,
} as const;

export type StaffPlanPeriod = 'month' | 'year';
export type StaffPlanChangeKind = 'trial_end' | 'pay_day' | 'price' | 'special' | 'billing';
type Value = string | number | boolean | null;
export type StaffPlanValues = Readonly<Record<string, Value>>;

const DAY_MS = 86_400_000;
const day = (iso: string | null | undefined): string => (iso ? formatUtcDate(new Date(iso)) : '—');
const dayOnly = (d: Date) => d.toISOString().slice(0, 10);

/** The days staff may pick: tomorrow to `days` out, in UTC, as "2026-12-11". */
export function staffPlanDayBounds(now: Date, days: number): { earliest: string; latest: string } {
  const midnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return {
    earliest: dayOnly(new Date(midnight + DAY_MS)),
    latest: dayOnly(new Date(midnight + days * DAY_MS)),
  };
}

/** A day picked ("2026-12-11") at the time of day `like` is due, as the database moves it. */
export function staffPlanMoment(dayIso: string, like: string): string {
  const t = new Date(like);
  const [y, m, d] = dayIso.split('-').map(Number);
  return new Date(
    Date.UTC(
      y!,
      m! - 1,
      d!,
      t.getUTCHours(),
      t.getUTCMinutes(),
      t.getUTCSeconds(),
      t.getUTCMilliseconds(),
    ),
  ).toISOString();
}

/**
 * One month or year on, as Postgres adds `interval '1 month'`: the same day, or the month's last when it has fewer
 * days (Jan 31 → Feb 28). Each renewal adds one to the last, so the schedule does the same.
 */
export function staffPlanNext(iso: string, period: StaffPlanPeriod): string {
  const d = new Date(iso);
  const months = period === 'year' ? 12 : 1;
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + months;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(
    Date.UTC(
      y,
      m,
      Math.min(d.getUTCDate(), last),
      d.getUTCHours(),
      d.getUTCMinutes(),
      d.getUTCSeconds(),
      d.getUTCMilliseconds(),
    ),
  ).toISOString();
}

export interface StaffPlanScheduleInput {
  readonly nextPaymentAt: string;
  readonly period: StaffPlanPeriod;
  /** What a payment is without a special amount: the price, less any code's discount. */
  readonly regularCents: number;
  readonly special: { readonly cents: number; readonly paymentsLeft: number } | null;
  /** Taken off the next payment, after they moved their payment day earlier. */
  readonly creditCents?: number;
}

export interface StaffPlanPayment {
  readonly at: string;
  readonly cents: number;
  readonly special: boolean;
}

/** The next few payments: each of the special amount's, then the first at the regular price. */
export function staffPlanSchedule(input: StaffPlanScheduleInput): StaffPlanPayment[] {
  const left = input.special ? Math.max(0, input.special.paymentsLeft) : 0;
  const out: StaffPlanPayment[] = [];
  let at = input.nextPaymentAt;
  for (let i = 0; i <= left; i += 1) {
    const special = i < left;
    const base = special ? input.special!.cents : input.regularCents;
    const cents = Math.max(0, base - (i === 0 ? (input.creditCents ?? 0) : 0));
    out.push({ at, cents, special });
    at = staffPlanNext(at, input.period);
  }
  return out;
}

const per = (period: StaffPlanPeriod) => (period === 'year' ? 'a year' : 'a month');
const paid = (cents: number) => (cents === 0 ? 'free' : money(cents));
const payments = (n: number) => (n === 1 ? '1 payment' : `${n} payments`);

/** "What they’ll pay": one line a special payment (or a range past three), then the regular price from then on. */
export function staffPlanScheduleLines(input: StaffPlanScheduleInput): string[] {
  const all = staffPlanSchedule(input);
  const specials = all.filter((p) => p.special);
  const regular = all[all.length - 1]!;
  const lines: string[] = [];
  if (specials.length > 3) {
    const first = specials[0]!;
    const last = specials[specials.length - 1]!;
    lines.push(
      `${day(first.at)} to ${day(last.at)}: ${paid(first.cents)}${first.cents === 0 ? '' : ' each'} (${payments(specials.length)})`,
    );
  } else for (const p of specials) lines.push(`${day(p.at)}: ${paid(p.cents)}`);
  lines.push(
    specials.length > 0
      ? `${day(regular.at)} on: ${money(input.regularCents)} ${per(input.period)}`
      : `${day(regular.at)}: ${paid(regular.cents)}, then ${money(input.regularCents)} ${per(input.period)}`,
  );
  return lines;
}

// ---------- the words on the Admin page ----------

export const STAFF_PLAN_WORDS = {
  title: 'Their HandsFreeOS plan',
  blurb: 'What they pay us, and when. Changes here never charge them on the spot.',
  freePlan: (offer: string | null) =>
    `${offer ?? 'Their plan'} is free, so there’s no payment here to change.`,
  noPlan: 'They don’t have a plan that renews by card, so there’s nothing here to change yet.',
  trialBadge: 'Free trial',
  pastDueBadge: 'Payment failed',
  notRenewingBadge: 'Set not to renew',

  trialRow: 'Free trial',
  trialEnds: (iso: string) => `Ends ${day(iso)}`,
  trialStarted: (startIso: string | null, endIso: string) =>
    startIso
      ? `Started ${day(startIso)} · ${Math.max(1, Math.round((new Date(endIso).getTime() - new Date(startIso).getTime()) / DAY_MS))} days`
      : '',
  trialChange: 'Change end date',
  trialEndNow: 'End it today',

  billedRow: 'Billed',
  billed: (period: StaffPlanPeriod | null) =>
    period === 'year' ? 'Yearly' : period === 'month' ? 'Monthly' : 'Not by card',
  billedHint: 'Switching takes effect from their next payment',
  switchTo: (period: StaffPlanPeriod) =>
    period === 'year' ? 'Switch to yearly' : 'Switch to monthly',

  priceRow: 'Regular price',
  price: (cents: number, period: StaffPlanPeriod) => `${money(cents)} ${per(period)}`,
  codeOff: (cents: number) => `Their code takes ${money(cents)} off each payment.`,
  priceChange: 'Change price',

  nextRow: 'Next payment',
  next: (cents: number, iso: string) => `${paid(cents)} on ${day(iso)}`,
  nextNotRenewing: (iso: string) =>
    `Nothing: they set it not to renew, so their spot goes back on ${day(iso)}.`,
  card: (name: string | null, cards: number) =>
    name
      ? `Card: ${name}${cards > 1 ? ` (+${cards - 1} backup${cards > 2 ? 's' : ''})` : ''}`
      : 'No card on their plan yet.',
  nextChange: 'Change date',

  specialRow: 'Special amount',
  specialNone: 'None',
  specialNoneHint: 'Charge a different amount for the next few payments',
  special: (cents: number, left: number) =>
    left === 1
      ? `${paid(cents)} for their next payment`
      : `${paid(cents)}${cents === 0 ? '' : ' each'} for their next ${left} payments`,
  specialSet: 'Set one',
  specialChange: 'Change',
  specialClear: 'Take it off',

  historyTitle: 'Changes by staff',
  historyLine: (at: string, who: string | null, what: string, note: string, emailed: boolean) =>
    `${day(at)} · ${who ?? 'Staff'} · ${what}${note ? ` · “${note}”` : ''}${emailed ? ' · Emailed them' : ''}`,

  // ---- the dialogs ----
  why: 'Why',
  whyHint: 'Only staff see this.',
  email: 'Email their owners about this change',
  preview: 'What they’ll pay',
  cancel: 'Cancel',
  save: 'Save',
  saving: 'Saving…',
  saved: 'Saved.',

  trialTitle: (business: string) => `When ${business}’s free trial ends`,
  trialBody:
    'Their first payment is the day the trial ends. Pick a later day to give them more time, or an earlier one to end it sooner.',
  trialDay: 'Trial ends on',
  endNowTitle: (business: string) => `End ${business}’s free trial today?`,
  endNowBody: (cents: number) =>
    `Their first payment, ${paid(cents)}, is charged to their card within the hour.`,
  endNowConfirm: 'End the trial',

  payDayTitle: (business: string) => `Move ${business}’s next payment`,
  payDayBody:
    'Nothing is charged or given back for the move. Each payment after it follows a month or a year on from the new day.',
  payDayDay: 'Next payment on',

  priceTitle: (business: string) => `Change ${business}’s regular price`,
  priceBody: (period: StaffPlanPeriod) =>
    `The new price starts with their next payment and stays ${per(period).replace('a ', 'each ')}.`,
  priceField: (period: StaffPlanPeriod) => `Price ${per(period)}`,

  specialTitle: (business: string) => `A special amount for ${business}`,
  specialBody: (regularCents: number, period: StaffPlanPeriod) =>
    `They pay this instead of their regular price, then go back to ${money(regularCents)} ${per(period)} on their own.`,
  specialAmount: 'Amount for each payment',
  specialAmountHint: '$0 makes those payments free.',
  specialPayments: 'For how many payments',
  specialPaymentsUnit: (n: number) => (n === 1 ? 'payment' : 'payments'),
  clearTitle: (business: string) => `Take ${business}’s special amount off?`,
  clearBody: (regularCents: number, period: StaffPlanPeriod) =>
    `Their next payment goes back to ${money(regularCents)} ${per(period)}.`,
  clearConfirm: 'Take it off',

  switchTitle: (business: string, to: StaffPlanPeriod) =>
    `Switch ${business} to ${to === 'year' ? 'yearly' : 'monthly'}`,
  switchBody: (offer: string, iso: string | null) =>
    `Their spot moves to ${offer}. What they’ve paid for runs out first${iso ? `, on ${day(iso)}` : ''}; then they’re charged the price below.`,
  switchPrice: (to: StaffPlanPeriod) => `Price ${per(to)}`,
  switchCodeGone: (cents: number) =>
    `Their code’s ${money(cents)} off each payment ends with the switch. Set a special amount if you want to keep a deal.`,
  switchSpecialStays: (cents: number, left: number) =>
    `Their special amount (${paid(cents)} for ${payments(left)}) stays, and is charged ${left === 1 ? 'for' : 'for each of'} the new ${left === 1 ? 'payment' : 'payments'}.`,
  switchSeats: (left: number) =>
    `${left.toLocaleString('en-US')} ${left === 1 ? 'spot' : 'spots'} left on that plan.`,
} as const;

/** One line in Changes by staff: what changed, from what to what. */
export function staffPlanChangeWhat(
  kind: StaffPlanChangeKind,
  before: StaffPlanValues,
  after: StaffPlanValues,
): string {
  const n = (v: Value | undefined) => (typeof v === 'number' ? v : Number(v ?? 0));
  const s = (v: Value | undefined) => (typeof v === 'string' ? v : null);
  const period = (v: Value | undefined): StaffPlanPeriod => (v === 'month' ? 'month' : 'year');
  switch (kind) {
    case 'trial_end':
      return after.ended
        ? `Ended the free trial (it was to end ${day(s(before.endsAt))})`
        : `Moved the trial end from ${day(s(before.endsAt))} to ${day(s(after.endsAt))}`;
    case 'pay_day':
      return `Moved the next payment from ${day(s(before.on))} to ${day(s(after.on))}`;
    case 'price':
      return `Changed the price from ${money(n(before.cents))} to ${money(n(after.cents))} ${per(period(after.period))}`;
    case 'special':
      if (after.cents === null || after.cents === undefined)
        return `Took off the special amount (${paid(n(before.cents))} for ${payments(n(before.payments))})`;
      return `Set a special amount: ${paid(n(after.cents))} for the next ${n(after.payments) === 1 ? 'payment' : `${n(after.payments)} payments`}`;
    case 'billing':
      return `Switched from ${period(before.period) === 'year' ? 'yearly' : 'monthly'} (${money(n(before.cents))} ${per(period(before.period))}) to ${period(after.period) === 'year' ? 'yearly' : 'monthly'} (${money(n(after.cents))} ${per(period(after.period))})`;
  }
}

/** What the business's owners are told, when staff tick the box: what changed, then their next payment. */
export function staffPlanEmailLines(input: {
  readonly kind: StaffPlanChangeKind;
  readonly before: StaffPlanValues;
  readonly after: StaffPlanValues;
  readonly period: StaffPlanPeriod;
  readonly regularCents: number;
  readonly next: { readonly cents: number; readonly at: string } | null;
  readonly renewing: boolean;
}): string[] {
  const { kind, before, after, period } = input;
  const n = (v: Value | undefined) => (typeof v === 'number' ? v : Number(v ?? 0));
  const s = (v: Value | undefined) => (typeof v === 'string' ? v : null);
  let what: string;
  switch (kind) {
    case 'trial_end': {
      const was = s(before.endsAt);
      const now = s(after.endsAt);
      what = after.ended
        ? 'Your free trial of HandsFreeOS has ended, so your first payment is due now.'
        : was && now && new Date(now) > new Date(was)
          ? `Good news: your free trial of HandsFreeOS now ends on ${day(now)}.`
          : `Your free trial of HandsFreeOS now ends on ${day(now)}.`;
      break;
    }
    case 'pay_day':
      what = `Your next HandsFreeOS payment is now on ${day(s(after.on))}.`;
      break;
    case 'price':
      what = `Your HandsFreeOS plan is now ${money(n(after.cents))} ${per(period)}, starting with your next payment.`;
      break;
    case 'special': {
      if (after.cents === null || after.cents === undefined) {
        what = `Your HandsFreeOS payments are back to ${money(input.regularCents)} ${per(period)}.`;
        break;
      }
      const cents = n(after.cents);
      const count = n(after.payments);
      const first =
        count === 1
          ? cents === 0
            ? 'Your next HandsFreeOS payment is free.'
            : `Your next HandsFreeOS payment is ${money(cents)}.`
          : cents === 0
            ? `Your next ${count} HandsFreeOS payments are free.`
            : `Your next ${count} HandsFreeOS payments are ${money(cents)} each.`;
      what = `${first} After that, it goes back to ${money(input.regularCents)} ${per(period)}.`;
      break;
    }
    case 'billing':
      what = `Your HandsFreeOS plan is now billed ${period === 'year' ? 'yearly' : 'monthly'}: ${money(n(after.cents))} ${per(period)}, starting with your next payment.`;
      break;
  }
  const next = !input.renewing
    ? 'Your plan is set not to renew, so nothing is charged unless you turn renewal back on.'
    : input.next
      ? input.next.cents === 0
        ? `Your next payment, on ${day(input.next.at)}, is free.`
        : `Your next payment is ${money(input.next.cents)} on ${day(input.next.at)}.`
      : null;
  return [
    what,
    ...(next ? [next] : []),
    'You can see your plan, change your card or stop it renewing in Settings → Billing & Usage.',
  ];
}
