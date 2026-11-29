/**
 * Staff change a business's plan from its page in Admin (20261027037800, the owner's ask of 2026-11-29): when its free
 * trial ends, the day of its next payment, its regular price, a special amount for its next few payments, and whether
 * it's billed by the month or the year.
 *
 * - **Only a plan that renews by card**, on a spot that's still theirs: a free seat has no payment to change.
 * - **Nothing is charged here.** Each change moves what the hourly sweep charges, or when; ending a trial now makes
 *   its first payment due, and the sweep charges it within the hour.
 * - **Each change is kept** in `platform.plan_changes`, with why, and announced as `platform.plan_changed` (staff act
 *   on HandsFreeOS, so the event is HandsFreeOS's; the business is in its payload): the worker emails the business's
 *   owners and admins when staff tick the box, and sets the trial's reminder for its new end.
 * - **A payment that failed** is sorted out first, with more time or by paying it: changing the plan under it would
 *   change what they owe.
 */
import { rows, sql } from '@hfos/db/client';
import {
  STAFF_PLAN_LIMITS,
  staffPlanDayBounds,
  staffPlanMoment,
  type StaffPlanChangeKind,
  type StaffPlanPeriod,
} from '../billing/staff';
import { formatUtcDate } from '../crm/format';
import { HfosError } from '../errors';
import { defineCommand } from '../kernel/define';
import type { CommandContext } from '../kernel/types';
import { money } from '../money/format';
import { PLAN_CHARGE_CENTS } from '../queries/plan-charge';
import {
  BillingStaffChangeOutput,
  BillingStaffSetPayDayInput,
  BillingStaffSetPriceInput,
  BillingStaffSetSpecialInput,
  BillingStaffSetTrialEndInput,
  BillingStaffSwitchBillingInput,
} from '../schemas/billing';

const onPlatform = () => ({ kind: 'platform' as const });
const day = (d: Date | string) => formatUtcDate(new Date(d));
const per = (period: StaffPlanPeriod) => (period === 'year' ? 'a year' : 'a month');

type PlanRow = {
  workspace_id: string;
  organization_id: string;
  business: string;
  grant_id: string | null;
  grant_status: string | null;
  offer_id: string | null;
  offer_name: string | null;
  offer_billing: string | null;
  offer_yearly: boolean | null;
  offer_price: number | null;
  status: string;
  price_cents: number;
  discount_cents: number;
  current_period_end: Date | string | null;
  trial_ends_at: Date | string | null;
  renewal_count: number;
  renewal_failed_at: Date | string | null;
  pay_day_change_to: Date | string | null;
  pay_day_change_asked_at: Date | string | null;
  special_cents: number | null;
  special_payments_left: number;
};

/** A plan that renews by card, locked for the change, with what's refused when it isn't one. */
async function plan(ctx: CommandContext, workspaceId: string) {
  const [p] = await rows<PlanRow>(
    ctx.tx,
    sql`select p.workspace_id, p.organization_id, w.name as business, p.grant_id, g.status::text as grant_status,
          g.offer_id, o.name as offer_name, o.billing as offer_billing, o.paid_yearly as offer_yearly,
          o.price_cents as offer_price, p.status::text as status, p.price_cents, p.discount_cents,
          p.current_period_end, p.trial_ends_at, p.renewal_count, p.renewal_failed_at, p.pay_day_change_to,
          p.pay_day_change_asked_at, p.special_cents, p.special_payments_left
        from app.workspace_plans p
        join app.workspaces w on w.id = p.workspace_id
        left join platform.founding_grants g on g.id = p.grant_id
        left join platform.founding_offers o on o.id = g.offer_id
        where p.workspace_id = ${workspaceId}::uuid
        for update of p`,
  );
  if (!p) {
    const [w] = await rows<{ name: string }>(
      ctx.tx,
      sql`select name from app.workspaces where id = ${workspaceId}::uuid`,
    );
    if (!w) throw HfosError.notFound('That business isn’t there anymore. Refresh the list.');
    throw HfosError.rule(
      'plan_staff_no_plan',
      404,
      `${w.name} doesn’t have a plan yet, so there’s nothing to change. Give them a founding spot first, under Founding seat on this page.`,
    );
  }
  const every: StaffPlanPeriod | null =
    p.offer_billing === 'monthly' ? 'month' : p.offer_yearly ? 'year' : null;
  if (p.grant_status !== 'active' || !every || Number(p.price_cents) <= 0 || !p.current_period_end)
    throw HfosError.rule(
      'plan_staff_no_plan',
      409,
      Number(p.offer_price ?? p.price_cents) === 0 && p.grant_status === 'active'
        ? `${p.business} is on ${p.offer_name ?? 'a free plan'}, which is free, so there’s no payment to change.`
        : `${p.business} doesn’t have a plan that renews by card, so there’s nothing here to change.`,
    );
  const inTrial =
    !!p.trial_ends_at &&
    new Date(p.trial_ends_at).getTime() > Date.now() &&
    Number(p.renewal_count) === 0;
  return { ...p, every, inTrial, paidThrough: new Date(p.current_period_end) };
}

type Plan = Awaited<ReturnType<typeof plan>>;

function refusePastDue(p: Plan) {
  if (p.renewal_failed_at || p.status !== 'active')
    throw HfosError.rule(
      'plan_staff_past_due',
      409,
      `${p.business}’s last payment didn’t go through. Sort that out first: give them more time under Plan payments, or wait until it’s paid. Then change this.`,
    );
}

function refuseBusy(p: Plan) {
  if (
    p.pay_day_change_to &&
    p.pay_day_change_asked_at &&
    new Date(p.pay_day_change_asked_at).getTime() > Date.now() - 15 * 60_000
  )
    throw HfosError.rule(
      'plan_staff_busy',
      409,
      `${p.business}’s card is being charged right now for a new payment date they picked. Wait a minute, then try again.`,
    );
}

/** A day staff picked, from tomorrow to `max` days out, at the hour `like` is due. */
function pickedMoment(dayIso: string, like: Date, max: number): Date {
  const { earliest, latest } = staffPlanDayBounds(new Date(), max);
  if (dayIso < earliest || dayIso > latest)
    throw HfosError.rule(
      'plan_staff_bad_day',
      400,
      `Pick a day from ${day(`${earliest}T12:00:00Z`)} to ${day(`${latest}T12:00:00Z`)}.`,
    );
  return new Date(staffPlanMoment(dayIso, like.toISOString()));
}

/** The plan as it is now: when the next payment is, and what. */
async function nextPayment(ctx: CommandContext, workspaceId: string) {
  const [n] = await rows<{ at: Date | string | null; cents: number }>(
    ctx.tx,
    sql`select p.current_period_end as at, ${PLAN_CHARGE_CENTS} as cents
        from app.workspace_plans p where p.workspace_id = ${workspaceId}::uuid`,
  );
  return {
    nextPaymentAt: n?.at ? new Date(n.at).toISOString() : null,
    nextChargeCents: Number(n?.cents ?? 0),
  };
}

/** Keeps the change and why, says so, and answers with the plan as it is now. */
async function keep(
  ctx: CommandContext,
  p: Plan,
  input: { workspaceId: string; note: string; email: boolean },
  kind: StaffPlanChangeKind,
  before: Record<string, string | number | boolean | null>,
  after: Record<string, string | number | boolean | null>,
) {
  const staffId = ctx.actor.type === 'human' ? ctx.actor.userId : null;
  const [made] = await rows<{ id: string }>(
    ctx.tx,
    sql`insert into platform.plan_changes (workspace_id, kind, before, after, note, emailed, changed_by)
        values (${input.workspaceId}::uuid, ${kind}, ${JSON.stringify(before)}::jsonb,
                ${JSON.stringify(after)}::jsonb, ${input.note}, ${input.email}, ${staffId}::uuid)
        returning id`,
  );
  if (!made) throw HfosError.internal();
  await ctx.emit({
    type: 'platform.plan_changed',
    entityType: 'workspace_plan',
    entityId: input.workspaceId,
    // Staff act on HandsFreeOS, not inside the business (as `platform.plan_more_time_answered`): the worker reads the
    // business from the payload.
    payload: {
      workspaceId: input.workspaceId,
      organizationId: p.organization_id,
      changeId: made.id,
      kind,
      before,
      after,
      email: input.email,
      grantId: p.grant_id,
    },
    before: Object.fromEntries(Object.entries(before).map(([k, v]) => [k, String(v ?? '')])),
    after: Object.fromEntries(Object.entries(after).map(([k, v]) => [k, String(v ?? '')])),
  });
  return {
    workspaceId: input.workspaceId,
    changeId: made.id,
    ...(await nextPayment(ctx, input.workspaceId)),
  };
}

// ---------- when the free trial ends ----------

export const billingStaffSetTrialEnd = defineCommand({
  name: 'billing.staff_set_trial_end',
  description:
    'Staff: change the day a business’s free trial of HandsFreeOS ends, which is the day of its first payment (at the same hour it was due), or end it now so its first payment is charged within the hour. Only while the trial runs. Staff only.',
  risk: 3,
  input: BillingStaffSetTrialEndInput,
  output: BillingStaffChangeOutput,
  permission: 'platform.founding.manage',
  scope: onPlatform,
  emits: ['platform.plan_changed'],
  async handler(ctx, input) {
    const p = await plan(ctx, input.workspaceId);
    if (!p.inTrial)
      throw HfosError.rule(
        'plan_staff_not_in_trial',
        409,
        `${p.business}’s free trial is already over. Change their next payment date instead.`,
      );
    const was = new Date(p.trial_ends_at!);
    const ends =
      input.endsOn === 'now'
        ? new Date()
        : pickedMoment(input.endsOn, was, STAFF_PLAN_LIMITS.trialMaxDays);
    if (input.endsOn !== 'now' && ends.getTime() === was.getTime())
      throw HfosError.rule(
        'plan_staff_same',
        409,
        `${p.business}’s trial already ends on ${day(was)}. Pick another day.`,
      );
    // The first payment is the day the trial ends: both move together.
    await ctx.tx.execute(
      sql`update app.workspace_plans set trial_ends_at = ${ends.toISOString()}::timestamptz,
            current_period_end = ${ends.toISOString()}::timestamptz
          where workspace_id = ${input.workspaceId}::uuid`,
    );
    return keep(
      ctx,
      p,
      input,
      'trial_end',
      { endsAt: was.toISOString() },
      { endsAt: ends.toISOString(), ended: input.endsOn === 'now' },
    );
  },
});

// ---------- the next payment ----------

export const billingStaffSetPayDay = defineCommand({
  name: 'billing.staff_set_pay_day',
  description:
    'Staff: move the day of a business’s next HandsFreeOS payment to any day from tomorrow to about 13 months out, at the same hour. Nothing is charged or given back for the move; each payment after follows a month or a year on. Not during a free trial (change when it ends instead), nor while a payment has failed. Staff only.',
  risk: 3,
  input: BillingStaffSetPayDayInput,
  output: BillingStaffChangeOutput,
  permission: 'platform.founding.manage',
  scope: onPlatform,
  emits: ['platform.plan_changed'],
  async handler(ctx, input) {
    const p = await plan(ctx, input.workspaceId);
    if (p.inTrial)
      throw HfosError.rule(
        'plan_staff_in_trial',
        409,
        `${p.business} is still in their free trial, and their first payment is the day it ends. Change when the trial ends instead.`,
      );
    refusePastDue(p);
    refuseBusy(p);
    const on = pickedMoment(input.day, p.paidThrough, STAFF_PLAN_LIMITS.payDayMaxDays);
    if (on.getTime() === p.paidThrough.getTime())
      throw HfosError.rule(
        'plan_staff_same',
        409,
        `${p.business}’s next payment is already on ${day(on)}. Pick another day.`,
      );
    // A later day they picked themselves and that failed to charge is forgotten: staff picked this one.
    await ctx.tx.execute(
      sql`update app.workspace_plans set current_period_end = ${on.toISOString()}::timestamptz,
            pay_day_change_to = null, pay_day_change_cents = null, pay_day_change_asked_at = null,
            pay_day_change_asked_by = null, pay_day_change_problem = null
          where workspace_id = ${input.workspaceId}::uuid`,
    );
    return keep(
      ctx,
      p,
      input,
      'pay_day',
      { on: p.paidThrough.toISOString() },
      { on: on.toISOString() },
    );
  },
});

// ---------- the regular price ----------

function checkPrice(cents: number) {
  if (cents < STAFF_PLAN_LIMITS.minPriceCents || cents > STAFF_PLAN_LIMITS.maxPriceCents)
    throw HfosError.rule(
      'plan_staff_bad_price',
      400,
      `Type a price from ${money(STAFF_PLAN_LIMITS.minPriceCents)} to ${money(STAFF_PLAN_LIMITS.maxPriceCents)}.`,
    );
}

export const billingStaffSetPrice = defineCommand({
  name: 'billing.staff_set_price',
  description:
    'Staff: change the regular price of a business’s HandsFreeOS plan, a month’s or a year’s, whichever it’s billed. It’s charged from its next payment on (a special amount, while it lasts, still comes first). Staff only.',
  risk: 3,
  input: BillingStaffSetPriceInput,
  output: BillingStaffChangeOutput,
  permission: 'platform.founding.manage',
  scope: onPlatform,
  emits: ['platform.plan_changed'],
  async handler(ctx, input) {
    checkPrice(input.priceCents);
    const p = await plan(ctx, input.workspaceId);
    refusePastDue(p);
    if (input.priceCents === Number(p.price_cents))
      throw HfosError.rule(
        'plan_staff_same',
        409,
        `${p.business} already pays ${money(input.priceCents)} ${per(p.every)}. Type another price.`,
      );
    await ctx.tx.execute(
      sql`update app.workspace_plans set price_cents = ${input.priceCents}
          where workspace_id = ${input.workspaceId}::uuid`,
    );
    return keep(
      ctx,
      p,
      input,
      'price',
      { cents: Number(p.price_cents), period: p.every },
      { cents: input.priceCents, period: p.every },
    );
  },
});

// ---------- a special amount for the next few payments ----------

export const billingStaffSetSpecial = defineCommand({
  name: 'billing.staff_set_special',
  description:
    'Staff: charge a business a special amount for its next few HandsFreeOS payments (1 to 24), instead of its regular price and any code’s discount; $0 makes them free. Then the regular price comes back on its own. Null takes a special amount off. Staff only.',
  risk: 3,
  input: BillingStaffSetSpecialInput,
  output: BillingStaffChangeOutput,
  permission: 'platform.founding.manage',
  scope: onPlatform,
  emits: ['platform.plan_changed'],
  async handler(ctx, input) {
    const s = input.special;
    if (
      s &&
      (s.cents > STAFF_PLAN_LIMITS.maxSpecialCents ||
        s.payments > STAFF_PLAN_LIMITS.maxSpecialPayments)
    )
      throw HfosError.rule(
        'plan_staff_bad_special',
        400,
        `Type an amount from $0 to ${money(STAFF_PLAN_LIMITS.maxSpecialCents)}, for 1 to ${STAFF_PLAN_LIMITS.maxSpecialPayments} payments.`,
      );
    const p = await plan(ctx, input.workspaceId);
    refusePastDue(p);
    const had = Number(p.special_payments_left) > 0;
    if (!s && !had)
      throw HfosError.rule(
        'plan_staff_no_special',
        409,
        `${p.business} doesn’t have a special amount to take off. Refresh the page to see their plan as it is.`,
      );
    await ctx.tx.execute(
      sql`update app.workspace_plans set special_cents = ${s ? s.cents : null},
            special_payments_left = ${s ? s.payments : 0}
          where workspace_id = ${input.workspaceId}::uuid`,
    );
    return keep(
      ctx,
      p,
      input,
      'special',
      had
        ? { cents: Number(p.special_cents ?? 0), payments: Number(p.special_payments_left) }
        : { cents: null, payments: 0 },
      s ? { cents: s.cents, payments: s.payments } : { cents: null, payments: 0 },
    );
  },
});

// ---------- monthly or yearly ----------

export const billingStaffSwitchBilling = defineCommand({
  name: 'billing.staff_switch_billing',
  description:
    'Staff: bill a business monthly instead of yearly, or yearly instead of monthly. Its spot moves to that plan at once, but what it has paid for runs out first: the next payment is the new price, for a month or a year. The price is that plan’s own unless staff give another. A code’s discount ends with the switch. Staff only.',
  risk: 3,
  input: BillingStaffSwitchBillingInput,
  output: BillingStaffChangeOutput,
  permission: 'platform.founding.manage',
  scope: onPlatform,
  emits: ['platform.plan_changed'],
  async handler(ctx, input) {
    if (input.priceCents !== undefined) checkPrice(input.priceCents);
    const p = await plan(ctx, input.workspaceId);
    if (p.every === input.every)
      throw HfosError.rule(
        'plan_staff_same',
        409,
        `${p.business} is already billed ${input.every === 'year' ? 'yearly' : 'monthly'}.`,
      );
    refusePastDue(p);
    refuseBusy(p);
    const [to] = await rows<{
      id: string;
      name: string;
      price_cents: number;
      seat_cap: number;
      held: number;
    }>(
      ctx.tx,
      // HandsFreeOS's own monthly and yearly plans first, then an open one, then the oldest.
      sql`select o.id, o.name, o.price_cents, o.seat_cap, private.founding_seats_held(o.id) as held
          from platform.founding_offers o
          where o.price_cents > 0
            and ${input.every === 'month' ? sql`o.billing = 'monthly'` : sql`o.billing <> 'monthly' and o.paid_yearly`}
          order by (o.id in ('monthly', 'founding_lifetime')) desc, (o.status = 'open') desc, o.created_at
          limit 1`,
    );
    if (!to)
      throw HfosError.rule(
        'plan_staff_no_offer',
        409,
        `There’s no ${input.every === 'year' ? 'yearly' : 'monthly'} plan to move ${p.business} to. Set one up in Admin → Founding first.`,
      );
    if (Number(to.held) >= Number(to.seat_cap))
      throw HfosError.rule(
        'plan_staff_offer_full',
        409,
        `Every spot on ${to.name} is taken (${to.held} of ${to.seat_cap}). Raise its cap in Admin → Founding, then switch them.`,
      );
    const cents = input.priceCents ?? Number(to.price_cents);
    // The seat moves; it stays active, so the cap's own trigger doesn't count it again (checked above instead).
    await ctx.tx.execute(
      sql`update platform.founding_grants set offer_id = ${to.id} where id = ${p.grant_id}::uuid`,
    );
    await ctx.tx.execute(
      sql`update app.workspace_plans
             set plan = ${input.every === 'month' ? 'monthly' : 'founding_lifetime'}::app.plan_kind,
                 price_cents = ${cents}, discount_cents = 0, discount_until = null
           where workspace_id = ${input.workspaceId}::uuid`,
    );
    return keep(
      ctx,
      p,
      input,
      'billing',
      { period: p.every, cents: Number(p.price_cents), offer: p.offer_name },
      { period: input.every, cents, offer: to.name },
    );
  },
});

export const billingStaffCommands = [
  billingStaffSetTrialEnd,
  billingStaffSetPayDay,
  billingStaffSetPrice,
  billingStaffSetSpecial,
  billingStaffSwitchBilling,
];
