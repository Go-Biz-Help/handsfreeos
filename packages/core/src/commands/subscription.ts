/**
 * Maintenance plans a customer is on.
 *
 * The cycles run at the provider — Stripe Billing and Square Subscriptions — because that is where the retries,
 * the card-updater services and the SCA re-authentication live, and those decide whether a plan keeps earning.
 * What is here is our mirror of one: the plan **as it was sold**, so repricing the catalogue never reprices a
 * customer, plus where it is in its cycle.
 *
 * So a person starts, pauses, resumes and cancels, and each of those is recorded and handed to the worker to
 * carry out at the provider; `subscription.record_cycle` is the worker coming back — the plan is live, a cycle
 * billed, a card failed, it ended, or the account it billed through is gone and it is `unmanaged`: still billing
 * at the provider, no longer driven by us, and the plan page says so.
 *
 * A plan can bill the other way too (the owner, 29 Nov 2026): **by invoice**. Then nothing is held at a provider.
 * On each bill date the worker runs `subscription.bill_cycle`, which raises the cycle's invoice and sends it with its
 * pay link, so the reminders every other invoice gets follow it. `subscription.set_collection` switches a plan
 * either way from its next bill: a card that was being charged is stopped at the provider (the worker, then
 * `record_cycle` with `released`), and a plan moving to a card waits for one, as a new plan does.
 */
import { eq } from 'drizzle-orm';
import type { z } from 'zod';
import { rows, sql } from '@hfos/db/client';
import { plans, subscriptions } from '@hfos/db/schema';
import { requirePerson, workspaceTimezone } from '../crm/records';
import { HfosError } from '../errors';
import { FRESH_MINUTES } from '../mobile';
import { requireHuman } from '../kernel/actor';
import { defineCommand } from '../kernel/define';
import type { CommandContext } from '../kernel/types';
import {
  money,
  nextPlanBillOn,
  planChargeOf,
  planDayBefore,
  planPeriodWords,
} from '../money/index';
import { createInvoice, sendInvoice } from './invoice';
import { accountForPerson, assertAccountUsable, refuseAccountForPlan } from './payment-connection';
import { businessToday, loadMoneySettings, requireBillable } from './money-shared';
import {
  InvoiceCreateInput,
  InvoiceSendInput,
  SubscriptionBillCycleInput,
  SubscriptionBillCycleOutput,
  SubscriptionCancelInput,
  SubscriptionRecordCycleInput,
  SubscriptionRecordOldBillInput,
  SubscriptionCardOutput,
  SubscriptionRecordCardInput,
  SubscriptionRefInput,
  SubscriptionRequestCardInput,
  SubscriptionSetCollectionInput,
  SubscriptionSetConnectionInput,
  SubscriptionStartInput,
  SubscriptionStateOutput,
  SubscriptionSwitchOverInput,
  type PlanCollection,
  type PlanInterval,
  type SubscriptionStatus,
} from '../schemas/money';
import { SOURCE_LABELS, type MigrationSourceSystem } from '../schemas/migration';

const inWorkspace = (i: { workspaceId: string }) => ({
  kind: 'workspace' as const,
  workspaceId: i.workspaceId,
});

type SubscriptionLite = {
  id: string;
  public_ref: string;
  pay_version: number;
  has_card: boolean;
  status: string;
  plan_name: string;
  price_cents: number;
  person_id: string;
  lead_id: string | null;
  connection_id: string | null;
  external_subscription_id: string | null;
  next_billing_on: string | null;
  interval: PlanInterval;
  interval_count: number;
  collection: PlanCollection;
  cycle_anchor_on: string | null;
  started_on: string | null;
  taxable: boolean;
  /** The system a move brought it from, not started here; null for a plan made here. */
  moved_from: MigrationSourceSystem | null;
  /** A plan a move brought in that was started here; its old system's schedule then has to stop. */
  switched_over: boolean;
  old_bill_stopped: boolean;
};

async function requireSubscription(
  ctx: CommandContext,
  subscriptionId: string,
): Promise<SubscriptionLite> {
  const [row] = await rows<SubscriptionLite>(
    ctx.tx,
    sql`select s.id, s.public_ref, s.pay_version, (s.method_token is not null) as has_card,
          s.status::text as status, s.plan_name, s.price_cents::float8 as price_cents,
          s.person_id, s.lead_id, s.connection_id, s.external_subscription_id,
          s.next_billing_on::text as next_billing_on, s.interval::text as interval, s.interval_count,
          s.collection::text as collection, s.cycle_anchor_on::text as cycle_anchor_on,
          s.started_on::text as started_on, s.taxable, s.moved_from::text as moved_from,
          (s.switched_over_at is not null) as switched_over,
          (s.old_bill_stopped_at is not null) as old_bill_stopped
        from app.subscriptions s
        where s.workspace_id = ${ctx.scope.workspaceId!} and s.id = ${subscriptionId}::uuid
        for no key update of s`,
  );
  if (!row)
    throw HfosError.notFound(
      'That plan isn’t there anymore. It may have been deleted. Refresh Money → Plans and try again.',
    );
  return row;
}

const stateOut = (row: SubscriptionLite, changed: boolean) => ({
  subscriptionId: row.id,
  status: row.status as never,
  nextBillingOn: row.next_billing_on,
  changed,
});

const subjectOf = (row: SubscriptionLite) => ({
  subscriptionId: row.id,
  personId: row.person_id,
  leadId: row.lead_id,
  planName: row.plan_name,
  priceCents: Number(row.price_cents),
  connectionId: row.connection_id,
  collection: row.collection,
});

/** How a plan bills, as its history says it. */
const collectionWords = (c: PlanCollection) =>
  c === 'invoice' ? 'an invoice each time' : 'the card they save';

/** Today where the business is: a plan's bill dates belong to its day, not to UTC. */
async function todayFor(ctx: CommandContext): Promise<string> {
  return businessToday(await workspaceTimezone(ctx.tx, ctx.scope.workspaceId!));
}

/** A first bill on a day that has gone is refused rather than billed late, or charged for a part of a cycle. */
function refusePastDay(day: string | null | undefined, today: string, path: string): void {
  if (day && day < today)
    throw HfosError.validation([
      { path, message: 'That day has gone. Pick today or a later day for the first bill.' },
    ]);
}

/**
 * Why a plan a move brought in can't do something yet: it isn't started here, and the old system still bills it.
 * Null for any other plan.
 */
function notStartedHere(row: SubscriptionLite, what: string): string | null {
  if (row.status !== 'unmanaged' || !row.moved_from) return null;
  const from = SOURCE_LABELS[row.moved_from] ?? row.moved_from;
  return `${row.plan_name} came in with the move from ${from} and isn’t started here, so there’s nothing to ${what} yet. ${from} still bills it until it’s stopped there.`;
}

/** A plan whose account was disconnected is nobody's to drive: it is left alone until it is reconnected. */
function assertManaged(row: SubscriptionLite, what: string): void {
  const moved = notStartedHere(row, what);
  if (moved) throw HfosError.rule('subscription_unmanaged', 409, moved);
  if (row.status === 'unmanaged')
    throw HfosError.rule(
      'subscription_unmanaged',
      409,
      `This plan is still billing at the provider, but the account it bills through is disconnected. Reconnect that account in Settings → Payments to ${what} it here, or ${what} it at the provider.`,
    );
}

/**
 * A customer on a maintenance plan. One charged to a card waits on the card; one billed by invoice is live at once and
 * sends its first invoice on its first bill date. `by` is who sold it: a person, or the person who approved the AI
 * teammate's offer (M18).
 */
export async function startSubscription(
  ctx: CommandContext,
  input: z.infer<typeof SubscriptionStartInput>,
  by: string | null,
) {
  const ws = ctx.scope.workspaceId!;
  await requirePerson(ctx.tx, ws, input.personId);
  await requireBillable(ctx, input);
  const [catalogue] = input.planId
    ? await ctx.tx.select().from(plans).where(eq(plans.id, input.planId))
    : [];
  if (input.planId && !catalogue)
    throw HfosError.validation([{ path: 'planId', message: 'Pick a plan in this workspace.' }]);
  const planName = input.planName ?? catalogue?.name;
  if (!planName)
    throw HfosError.validation([{ path: 'planName', message: 'Name the plan being sold.' }]);
  // A person sells a plan into an account they may bill into (0105): the one named, or theirs to use. One the
  // AI teammate offered waits for its card and takes the business's default then, as before.
  const every = {
    interval: input.interval ?? catalogue?.interval ?? 'month',
    intervalCount: input.intervalCount ?? catalogue?.intervalCount ?? 1,
  };
  const collection: PlanCollection = input.collection ?? 'card';
  const byCard = collection === 'card';
  const today = await todayFor(ctx);
  refusePastDay(input.startedOn, today, 'startedOn');
  // An invoice is paid on its own page, once, so any account that takes a payment will do: only a card plan has to
  // live at a provider that bills again and again.
  let connectionId = input.connectionId ?? null;
  if (connectionId && byCard) await refuseAccountForPlan(ctx, connectionId, every);
  if (ctx.actor.type === 'human') {
    if (connectionId) await assertAccountUsable(ctx, ctx.actor.userId, connectionId);
    else {
      connectionId = await accountForPerson(ctx, ctx.actor.userId, { plans: byCard });
      if (connectionId && byCard) await refuseAccountForPlan(ctx, connectionId, every);
    }
  }
  // The sales tax rate goes on the plan as it is today, beside its price: a rate changed later never reprices a
  // customer already on it. It is charged on top only when the plan is taxable (money/totals.ts, planChargeOf).
  const settings = await loadMoneySettings(ctx.tx, ws);
  const taxable = input.taxable ?? catalogue?.taxable ?? true;
  const charge = planChargeOf({
    priceCents: input.priceCents ?? Number(catalogue?.priceCents ?? 0),
    taxable,
    taxRateBp: settings.tax.rateBp,
  });
  const [row] = await ctx.tx
    .insert(subscriptions)
    .values({
      workspaceId: ws,
      publicRef: sql`private.new_public_ref()`,
      planId: catalogue?.id ?? null,
      planName,
      priceCents: charge.priceCents,
      interval: every.interval,
      intervalCount: every.intervalCount,
      taxable,
      taxRateBp: settings.tax.rateBp,
      includes: input.includes ?? catalogue?.includes ?? [],
      personId: input.personId,
      leadId: input.leadId ?? null,
      connectionId,
      startedOn: byCard ? (input.startedOn ?? null) : (input.startedOn ?? today),
      // A new plan has no card: neither provider will bill a customer they have no card for, so a card plan starts
      // waiting on them and the customer's own link is what closes it. An invoiced plan never needs one.
      cardRequestedAt: byCard ? new Date() : null,
      createdBy: by,
    })
    .returning({ id: subscriptions.id });
  if (!row) throw HfosError.forbidden();
  // Every plan is created a draft (the database's own rule for a person's insert); one billed by invoice has nothing
  // to wait for, so it goes live in the same breath, its first bill date the day its rhythm counts from.
  if (!byCard) {
    const first = input.startedOn ?? today;
    await ctx.tx
      .update(subscriptions)
      .set({ collection, status: 'active', nextBillingOn: first, cycleAnchorOn: first })
      .where(eq(subscriptions.id, row.id));
  }
  const fresh = await requireSubscription(ctx, row.id);
  await ctx.emit({
    type: 'subscription.started',
    entityType: 'subscription',
    entityId: fresh.id,
    payload: {
      ...subjectOf(fresh),
      startedOn: input.startedOn ?? null,
      publicRef: fresh.public_ref,
      payVersion: fresh.pay_version,
      awaitingCard: byCard,
    },
    after: {
      plan: planName,
      price: money(Number(fresh.price_cents)),
      ...(charge.taxCents > 0 ? { tax: money(charge.taxCents) } : {}),
      paidBy: collectionWords(collection),
      status: byCard ? 'waiting on a card' : `first invoice ${fresh.next_billing_on}`,
    },
  });
  return stateOut(fresh, true);
}

export const subscriptionStart = defineCommand({
  name: 'subscription.start',
  description:
    'Put a customer on a maintenance plan. The plan is copied as it is sold today, so repricing the catalogue never reprices them. Charged to a card (the default), it starts as a draft waiting on their card; the worker sets it up at the provider and the first cycle makes it live. Billed by invoice, it is live at once and its first invoice goes out on startedOn (today when left out).',
  risk: 3,
  input: SubscriptionStartInput,
  output: SubscriptionStateOutput,
  permission: 'money.bill',
  scope: inWorkspace,
  emits: ['subscription.started'],
  async handler(ctx, input) {
    return startSubscription(ctx, input, requireHuman(ctx).userId);
  },
});

export const subscriptionPause = defineCommand({
  name: 'subscription.pause',
  description:
    'Pause a plan: nothing is billed until it is resumed. The worker pauses it at the provider too.',
  risk: 2,
  input: SubscriptionRefInput,
  output: SubscriptionStateOutput,
  permission: 'money.bill',
  scope: inWorkspace,
  emits: ['subscription.paused'],
  async handler(ctx, input) {
    requireHuman(ctx);
    const before = await requireSubscription(ctx, input.subscriptionId);
    if (before.status === 'paused') return stateOut(before, false);
    assertManaged(before, 'pause');
    if (before.status !== 'active' && before.status !== 'past_due')
      throw HfosError.rule(
        'subscription_not_active',
        409,
        before.status === 'cancelled'
          ? `${before.plan_name} has ended, so there’s nothing to pause. Start a new plan if they want it again.`
          : `${before.plan_name} isn’t billing yet, so there’s nothing to pause. It starts once the customer adds a card. To stop it, cancel it instead.`,
      );
    await ctx.tx
      .update(subscriptions)
      .set({ status: 'paused', pausedAt: new Date() })
      .where(eq(subscriptions.id, before.id));
    const fresh = await requireSubscription(ctx, before.id);
    await ctx.emit({
      type: 'subscription.paused',
      entityType: 'subscription',
      entityId: fresh.id,
      payload: subjectOf(fresh),
      before: { status: before.status },
      after: { plan: fresh.plan_name, status: 'paused' },
    });
    return stateOut(fresh, true);
  },
});

export const subscriptionResume = defineCommand({
  name: 'subscription.resume',
  description: 'Start a paused plan billing again, from the next cycle.',
  risk: 2,
  input: SubscriptionRefInput,
  output: SubscriptionStateOutput,
  permission: 'money.bill',
  scope: inWorkspace,
  emits: ['subscription.resumed'],
  async handler(ctx, input) {
    requireHuman(ctx);
    const before = await requireSubscription(ctx, input.subscriptionId);
    if (before.status === 'active') return stateOut(before, false);
    assertManaged(before, 'resume');
    if (before.status !== 'paused')
      throw HfosError.rule(
        'subscription_not_paused',
        409,
        before.status === 'cancelled'
          ? `${before.plan_name} has ended, so it can’t start again. Start a new plan for them instead.`
          : before.status === 'past_due'
            ? `${before.plan_name} isn’t paused. It’s still running, but its last payment didn’t go through. Ask for a new card to fix that.`
            : `${before.plan_name} isn’t paused. It starts billing on its own once the customer adds a card.`,
      );
    // A plan billed by invoice picks up at its next bill date from today: the ones that passed while it was paused
    // are not billed. A card plan's dates are the provider's.
    let nextBillingOn = before.next_billing_on;
    if (before.collection === 'invoice') {
      const today = await todayFor(ctx);
      const anchor = before.cycle_anchor_on ?? before.next_billing_on ?? today;
      if (!nextBillingOn || nextBillingOn < today)
        nextBillingOn = nextPlanBillOn(
          anchor,
          { interval: before.interval, intervalCount: Number(before.interval_count) },
          today,
          { onOrAfter: true },
        );
    }
    await ctx.tx
      .update(subscriptions)
      .set({ status: 'active', pausedAt: null, nextBillingOn })
      .where(eq(subscriptions.id, before.id));
    const fresh = await requireSubscription(ctx, before.id);
    await ctx.emit({
      type: 'subscription.resumed',
      entityType: 'subscription',
      entityId: fresh.id,
      payload: subjectOf(fresh),
      before: { status: 'paused' },
      after: { plan: fresh.plan_name, status: 'active' },
    });
    return stateOut(fresh, true);
  },
});

/**
 * The customer's side of a plan.
 *
 * Neither provider will bill a customer they have no card for, so a plan starts **waiting on the customer**: the
 * business presses Start, the customer gets their own link, and they put a card on it themselves through the
 * provider's own fields. Nothing about the card ever reaches us but a token, a brand and four digits — which is
 * what keeps HandsFreeOS in the lightest PCI bracket.
 *
 * Asking again never retires the link already sent: a customer who kept the first email can still use it, and a
 * card that expired has one honest answer rather than a phone call.
 */
/** Asks the customer to put a card on their plan; the worker sends the link by the channels asked for. */
export async function requestPlanCard(
  ctx: CommandContext,
  input: z.infer<typeof SubscriptionRequestCardInput>,
) {
  const before = await requireSubscription(ctx, input.subscriptionId);
  if (before.status === 'cancelled')
    throw HfosError.rule(
      'subscription_cancelled',
      409,
      'That plan has ended. Start a new one instead.',
    );
  if (before.collection === 'invoice')
    throw HfosError.rule(
      'subscription_billed_by_invoice',
      409,
      `${before.plan_name} is billed by invoice, so there’s no card to ask for. To charge a card instead, switch How they pay on the plan’s page first.`,
    );
  await ctx.tx
    .update(subscriptions)
    .set({ cardRequestedAt: new Date() })
    .where(eq(subscriptions.id, before.id));
  const fresh = await requireSubscription(ctx, before.id);
  await ctx.emit({
    type: 'subscription.card_requested',
    entityType: 'subscription',
    entityId: fresh.id,
    payload: {
      ...subjectOf(fresh),
      publicRef: fresh.public_ref,
      payVersion: fresh.pay_version,
      channels: input.channels,
      message: input.message,
      // Changing a card that already works reads differently from a plan that cannot bill at all.
      hasCard: fresh.has_card,
    },
    after: {
      plan: fresh.plan_name,
      asked: input.channels.length ? input.channels.join(', ') : 'link only',
    },
  });
  return {
    subscriptionId: fresh.id,
    status: fresh.status as never,
    cardRequestedAt: new Date().toISOString(),
    hasCard: fresh.has_card,
    changed: true,
  };
}

export const subscriptionRequestCard = defineCommand({
  name: 'subscription.request_card',
  description:
    'Ask the customer to put a card on their plan, by text, by email, or just to get the link. The plan waits until they do; asking again keeps the same link working.',
  risk: 2,
  input: SubscriptionRequestCardInput,
  output: SubscriptionCardOutput,
  permission: 'money.bill',
  scope: inWorkspace,
  emits: ['subscription.card_requested'],
  offline: { freshMinutes: FRESH_MINUTES },
  async handler(ctx, input) {
    requireHuman(ctx);
    return requestPlanCard(ctx, input);
  },
});

export const subscriptionRecordCard = defineCommand({
  name: 'subscription.record_card',
  description:
    'Worker: the customer put a card on their plan. What the provider handed back is written down — their customer, their token for the card, and the brand, last four and expiry. Never a card number.',
  risk: 1,
  input: SubscriptionRecordCardInput,
  output: SubscriptionCardOutput,
  permission: null,
  scope: inWorkspace,
  emits: ['subscription.card_saved'],
  actors: ['system'],
  async handler(ctx, input) {
    const before = await requireSubscription(ctx, input.subscriptionId);
    // The customer reads this, on the plan's own page, when the plan ended while they were typing their card.
    if (before.status === 'cancelled')
      throw HfosError.rule(
        'subscription_cancelled',
        409,
        'This plan has ended, so your card wasn’t added to it. Contact the business if you’d like to start it again.',
      );
    await ctx.tx
      .update(subscriptions)
      .set({
        customerRef: input.customerRef,
        methodToken: input.methodToken,
        cardBrand: input.cardBrand,
        cardLast4: input.cardLast4,
        cardExpiryMonth: input.cardExpiryMonth,
        cardExpiryYear: input.cardExpiryYear,
        cardRequestedAt: null,
        // The plan bills where its card is: a card saved on another account moves the plan to it.
        ...(input.connectionId ? { connectionId: input.connectionId } : {}),
        provider: input.provider,
        lastError: null,
      })
      .where(eq(subscriptions.id, before.id));
    const fresh = await requireSubscription(ctx, before.id);
    await ctx.emit({
      type: 'subscription.card_saved',
      entityType: 'subscription',
      entityId: fresh.id,
      payload: { ...subjectOf(fresh), provider: input.provider },
      before: { hadCard: before.has_card },
      after: {
        plan: fresh.plan_name,
        card:
          input.cardBrand && input.cardLast4
            ? `${input.cardBrand} •••• ${input.cardLast4}`
            : 'a card',
      },
    });
    return {
      subscriptionId: fresh.id,
      status: fresh.status as never,
      cardRequestedAt: null,
      hasCard: true,
      changed: true,
    };
  },
});

export const subscriptionSetConnection = defineCommand({
  name: 'subscription.set_connection',
  description:
    'Change which connected account a plan bills through. Only a plan the provider does not hold yet, or one left unmanaged when its account went away: a live plan lives inside one provider account and cannot be moved, so that is cancelled and started again instead.',
  risk: 2,
  input: SubscriptionSetConnectionInput,
  output: SubscriptionStateOutput,
  permission: 'money.bill',
  scope: inWorkspace,
  emits: ['subscription.connection_changed'],
  async handler(ctx, input) {
    requireHuman(ctx);
    const ws = ctx.scope.workspaceId!;
    const before = await requireSubscription(ctx, input.subscriptionId);
    const byInvoice = before.collection === 'invoice';
    if (before.status === 'cancelled')
      throw HfosError.rule(
        'subscription_cancelled',
        409,
        `${before.plan_name} has ended, so there’s nothing to move. Start a new plan for them instead.`,
      );
    // An invoiced plan's next invoice is simply paid into the account it names now. One that only just stopped
    // charging a card still names its plan at the provider until the worker lets go of it, a moment later.
    const atProvider = byInvoice
      ? before.external_subscription_id !== null
      : before.status !== 'draft' && before.status !== 'unmanaged';
    if (atProvider)
      throw HfosError.rule(
        'subscription_at_provider',
        409,
        byInvoice
          ? 'This plan is still being stopped at the provider it used to charge a card through. Try again in a minute.'
          : 'This plan is already billing at the provider, and a plan lives inside one account there. Cancel it and start a new one on the other account.',
      );
    if (input.connectionId) {
      const [live] = await rows<{ id: string; status: string; provider: string }>(
        ctx.tx,
        sql`select id, status::text as status, provider::text as provider
            from app.payment_connections
            where workspace_id = ${ws} and id = ${input.connectionId}::uuid`,
      );
      if (!live)
        throw HfosError.validation([
          { path: 'connectionId', message: 'Pick an account in this workspace.' },
        ]);
      if (live.status !== 'active')
        throw HfosError.rule(
          'payment_connection_not_connected',
          409,
          'That account isn’t connected right now. Reconnect it in Settings → Payments first.',
        );
      // Pointing a plan back at the account it already uses is not a new choice, whoever makes it.
      if (input.connectionId !== before.connection_id) {
        if (!byInvoice)
          await refuseAccountForPlan(ctx, input.connectionId, {
            interval: before.interval,
            intervalCount: Number(before.interval_count),
          });
        await assertAccountUsable(ctx, requireHuman(ctx).userId, input.connectionId);
      }
    }
    // A plan whose account went away is still billing at the provider: pointing it at the account it is billing
    // through hands it back to us, and the next cycle read corrects the rest. An invoiced plan a move brought in
    // has nothing billing anywhere here, so naming an account never starts it: it stays not started.
    const status = (
      before.status === 'unmanaged' && input.connectionId && !byInvoice ? 'active' : before.status
    ) as SubscriptionStatus;
    await ctx.tx
      .update(subscriptions)
      .set({
        connectionId: input.connectionId,
        status,
        ...(status === 'active' ? { lastError: null } : {}),
      })
      .where(eq(subscriptions.id, before.id));
    const fresh = await requireSubscription(ctx, before.id);
    await ctx.emit({
      type: 'subscription.connection_changed',
      entityType: 'subscription',
      entityId: fresh.id,
      payload: { ...subjectOf(fresh), wasUnmanaged: before.status === 'unmanaged' },
      before: { connectionId: before.connection_id, status: before.status },
      after: { plan: fresh.plan_name, status: fresh.status },
    });
    return stateOut(fresh, true);
  },
});

export const subscriptionCancel = defineCommand({
  name: 'subscription.cancel',
  description:
    'End a plan. The worker cancels it at the provider, so nothing is billed again; what has already been billed stays on the ledger.',
  risk: 3,
  input: SubscriptionCancelInput,
  output: SubscriptionStateOutput,
  permission: 'money.bill',
  scope: inWorkspace,
  emits: ['subscription.cancelled'],
  async handler(ctx, input) {
    requireHuman(ctx);
    const before = await requireSubscription(ctx, input.subscriptionId);
    if (before.status === 'cancelled') return stateOut(before, false);
    await ctx.tx
      .update(subscriptions)
      .set({
        status: 'cancelled',
        cancelledAt: new Date(),
        cancelReason: input.reason ?? null,
        pausedAt: null,
        nextBillingOn: null,
      })
      .where(eq(subscriptions.id, before.id));
    const fresh = await requireSubscription(ctx, before.id);
    await ctx.emit({
      type: 'subscription.cancelled',
      entityType: 'subscription',
      entityId: fresh.id,
      payload: {
        ...subjectOf(fresh),
        reason: input.reason ?? null,
        // A plan whose account went is cancelled here only: there is nothing left to tell the provider.
        wasUnmanaged: before.status === 'unmanaged',
      },
      before: { status: before.status },
      after: { plan: fresh.plan_name, status: 'cancelled', reason: input.reason ?? null },
    });
    return stateOut(fresh, true);
  },
});

export const subscriptionRecordCycle = defineCommand({
  name: 'subscription.record_cycle',
  description:
    'Worker: what the provider did with a plan — it is live, a cycle billed (with the invoice it raised), a card failed, it ended, or the account it bills through is gone and it is now unmanaged.',
  risk: 1,
  input: SubscriptionRecordCycleInput,
  output: SubscriptionStateOutput,
  permission: null,
  scope: inWorkspace,
  emits: [
    'subscription.activated',
    'subscription.billed',
    'subscription.payment_failed',
    'subscription.ended',
    'subscription.unmanaged',
    'subscription.released',
    'subscription.provider_attached',
  ],
  actors: ['system'],
  async handler(ctx, input) {
    const before = await requireSubscription(ctx, input.subscriptionId);
    if (input.outcome === 'released' || before.collection === 'invoice')
      return recordForInvoicedPlan(ctx, before, input);
    if (input.outcome !== 'ended' && input.outcome !== 'unmanaged' && before.status === 'cancelled')
      throw HfosError.rule('subscription_cancelled', 409, 'That plan was cancelled.');
    const status =
      input.outcome === 'failed'
        ? 'past_due'
        : input.outcome === 'ended'
          ? 'cancelled'
          : input.outcome === 'unmanaged'
            ? 'unmanaged'
            : 'active';
    const type =
      input.outcome === 'activated'
        ? 'subscription.activated'
        : input.outcome === 'billed'
          ? 'subscription.billed'
          : input.outcome === 'failed'
            ? 'subscription.payment_failed'
            : input.outcome === 'ended'
              ? 'subscription.ended'
              : 'subscription.unmanaged';
    // `failed_cycles` counts up from its own column, so the whole update goes through raw SQL.
    await rows(
      ctx.tx,
      sql`update app.subscriptions set
            status = ${status}::app.subscription_status,
            provider = coalesce(provider, ${input.provider}::app.payment_provider),
            external_subscription_id = coalesce(${input.externalSubscriptionId}, external_subscription_id),
            current_period_start = coalesce(${input.currentPeriodStart}::date, current_period_start),
            current_period_end = coalesce(${input.currentPeriodEnd}::date, current_period_end),
            next_billing_on = ${
              input.outcome === 'ended'
                ? sql`null`
                : sql`coalesce(${input.nextBillingOn}::date, next_billing_on)`
            },
            ended_on = coalesce(${input.endedOn}::date, ended_on),
            paused_at = null,
            cancelled_at = ${
              input.outcome === 'ended' ? sql`coalesce(cancelled_at, now())` : sql`null`
            },
            cancel_reason = ${
              input.outcome === 'ended'
                ? sql`coalesce(cancel_reason, ${input.message ?? 'Ended at the provider'})`
                : sql`null`
            },
            failed_cycles = ${
              input.outcome === 'failed' ? sql`least(failed_cycles + 1, 1000)` : sql`0`
            },
            last_error = ${
              input.outcome === 'failed' || input.outcome === 'unmanaged'
                ? sql`${input.message}`
                : sql`null`
            }
          where workspace_id = ${ctx.scope.workspaceId!} and id = ${before.id}`,
    );
    const fresh = await requireSubscription(ctx, before.id);
    await ctx.emit({
      type,
      entityType: 'subscription',
      entityId: fresh.id,
      payload: {
        ...subjectOf(fresh),
        outcome: input.outcome,
        invoiceId: input.invoiceId,
        nextBillingOn: fresh.next_billing_on,
        message: input.message,
      },
      before: { status: before.status },
      after: {
        plan: fresh.plan_name,
        status: fresh.status,
        ...(input.outcome === 'billed' ? { billed: money(Number(fresh.price_cents)) } : {}),
        ...(input.message ? { note: input.message } : {}),
      },
    });
    return stateOut(fresh, before.status !== fresh.status);
  },
});

/**
 * What the provider says about a plan that bills by invoice: nothing it says changes the plan any more — not its
 * status, not its dates, not a cancel — because the provider no longer bills it. Two things are still written down:
 * - `released`: the worker stopped the plan at the provider, so it no longer names one there. A provider that only
 *   cancels at the end of a paid period (Square) says when that is, and the first invoice waits for it, so a cycle
 *   the card already paid for is never invoiced again.
 * - a plan the provider made while the switch was being pressed: its id is kept, and the worker is asked to stop it,
 *   so a card that was about to be charged never is.
 */
async function recordForInvoicedPlan(
  ctx: CommandContext,
  before: SubscriptionLite,
  input: z.infer<typeof SubscriptionRecordCycleInput>,
) {
  if (input.outcome === 'released') {
    // Switched back to a card before the worker got to it: the plan at the provider is the one it bills through.
    if (before.collection !== 'invoice' || !before.external_subscription_id)
      return stateOut(before, false);
    if (
      input.externalSubscriptionId &&
      input.externalSubscriptionId !== before.external_subscription_id
    )
      return stateOut(before, false);
    const stopsOn = input.nextBillingOn;
    const later = !!stopsOn && (!before.next_billing_on || stopsOn > before.next_billing_on);
    await ctx.tx
      .update(subscriptions)
      .set({
        externalSubscriptionId: null,
        ...(later ? { nextBillingOn: stopsOn, cycleAnchorOn: stopsOn } : {}),
      })
      .where(eq(subscriptions.id, before.id));
    const fresh = await requireSubscription(ctx, before.id);
    await ctx.emit({
      type: 'subscription.released',
      entityType: 'subscription',
      entityId: fresh.id,
      payload: {
        ...subjectOf(fresh),
        externalSubscriptionId: before.external_subscription_id,
        nextBillingOn: fresh.next_billing_on,
      },
      before: { chargedAt: before.external_subscription_id },
      after: {
        plan: fresh.plan_name,
        card: 'no longer charged',
        ...(fresh.next_billing_on ? { firstInvoice: fresh.next_billing_on } : {}),
      },
    });
    return stateOut(fresh, true);
  }
  // A plan the provider made in the moment the switch was pressed, which it would otherwise go on charging.
  const made = input.externalSubscriptionId;
  if (made && !before.external_subscription_id && before.status !== 'cancelled') {
    await ctx.tx
      .update(subscriptions)
      .set({
        externalSubscriptionId: made,
        ...(input.provider
          ? { provider: sql`coalesce(provider, ${input.provider}::app.payment_provider)` }
          : {}),
      })
      .where(eq(subscriptions.id, before.id));
    const fresh = await requireSubscription(ctx, before.id);
    await ctx.emit({
      type: 'subscription.provider_attached',
      entityType: 'subscription',
      entityId: fresh.id,
      payload: { ...subjectOf(fresh), externalSubscriptionId: made },
      after: { plan: fresh.plan_name, note: 'stopping the card charge it was being set up with' },
    });
    return stateOut(fresh, false);
  }
  return stateOut(before, false);
}

export const subscriptionSetCollection = defineCommand({
  name: 'subscription.set_collection',
  description:
    'Switch how a plan bills, from its next bill: charged to the card they save, or an invoice sent each time. A card that was being charged stops at the provider, and the first invoice goes out on its next bill date (or firstBillOn). A plan switched to a card waits for one, as a new plan does; nothing is sent until someone asks them for it. For an invoiced plan, firstBillOn alone moves its next invoice.',
  risk: 2,
  input: SubscriptionSetCollectionInput,
  output: SubscriptionStateOutput,
  permission: 'money.bill',
  scope: inWorkspace,
  emits: ['subscription.collection_changed'],
  async handler(ctx, input) {
    requireHuman(ctx);
    const before = await requireSubscription(ctx, input.subscriptionId);
    const today = await todayFor(ctx);
    refusePastDay(input.firstBillOn, today, 'firstBillOn');
    if (before.status === 'cancelled')
      throw HfosError.rule(
        'subscription_cancelled',
        409,
        `${before.plan_name} has ended, so how it bills can’t change. Start a new plan for them instead.`,
      );
    if (before.status === 'unmanaged')
      throw HfosError.rule(
        'subscription_unmanaged',
        409,
        notStartedHere(before, 'switch') ??
          'This plan is still charging their card at the provider, through an account that’s disconnected, so HandsFreeOS can’t stop it to switch it. Reconnect that account in Settings → Payments first, or cancel the plan at the provider and start a new one billed by invoice.',
      );
    if (before.status === 'paused')
      throw HfosError.rule(
        'subscription_paused',
        409,
        `${before.plan_name} is paused. Start it again first, then switch how they pay.`,
      );
    const same = before.collection === input.collection;
    // A card plan's dates are the provider's, so there is nothing to move.
    if (
      same &&
      (input.collection === 'card' ||
        !input.firstBillOn ||
        input.firstBillOn === before.next_billing_on)
    )
      return stateOut(before, false);
    const every = { interval: before.interval, intervalCount: Number(before.interval_count) };
    const upcoming = (day: string | null) => (day && day >= today ? day : null);

    if (input.collection === 'invoice') {
      // Its next bill the new way: the day the card would next have been charged, so the cycle the card already
      // paid for is never invoiced again. A card that was refused leaves that cycle unpaid, so it is invoiced today.
      const first =
        input.firstBillOn ??
        (before.status === 'past_due'
          ? today
          : (upcoming(before.next_billing_on) ?? upcoming(before.started_on) ?? today));
      await ctx.tx
        .update(subscriptions)
        .set({
          collection: 'invoice',
          status: 'active',
          nextBillingOn: first,
          cycleAnchorOn: first,
          cardRequestedAt: null,
          failedCycles: 0,
          lastError: null,
        })
        .where(eq(subscriptions.id, before.id));
    } else {
      if (before.connection_id) await refuseAccountForPlan(ctx, before.connection_id, every);
      // The card is first charged on the plan's next bill date, so the cycle its last invoice covered is never
      // charged again. Until a card is on it, it waits on the customer, exactly as a new plan does.
      const first = input.firstBillOn ?? upcoming(before.next_billing_on);
      await ctx.tx
        .update(subscriptions)
        .set({
          collection: 'card',
          status: 'draft',
          nextBillingOn: first,
          cycleAnchorOn: null,
          cardRequestedAt: before.has_card ? null : new Date(),
        })
        .where(eq(subscriptions.id, before.id));
    }
    const fresh = await requireSubscription(ctx, before.id);
    await ctx.emit({
      type: 'subscription.collection_changed',
      entityType: 'subscription',
      entityId: fresh.id,
      payload: {
        ...subjectOf(fresh),
        was: before.collection,
        firstBillOn: fresh.next_billing_on,
        // A card that was being charged has to be stopped at the provider: the worker does that.
        stopsAtProvider: input.collection === 'invoice' && before.external_subscription_id !== null,
      },
      before: { paidBy: collectionWords(before.collection), next: before.next_billing_on },
      after: {
        plan: fresh.plan_name,
        paidBy: collectionWords(fresh.collection),
        ...(fresh.next_billing_on ? { next: fresh.next_billing_on } : {}),
        ...(fresh.collection === 'card' && !fresh.has_card ? { status: 'waiting on a card' } : {}),
      },
    });
    return stateOut(fresh, true);
  },
});

/**
 * One bill of a plan billed by invoice: its invoice raised for the plan as it was sold — price, tax rate and all —
 * and sent with its pay link, the way every invoice goes (a text unless they said STOP, otherwise an email), so the
 * business's reminders follow it. The plan's next bill date moves on in the same transaction, so a retried job finds
 * nothing left to bill. A bill date that passed while nothing ran is billed once, never once for each missed cycle.
 */
export const subscriptionBillCycle = defineCommand({
  name: 'subscription.bill_cycle',
  description:
    'Worker: a plan billed by invoice is due. Its invoice is raised and sent with its pay link, and its next bill date moves on a cycle. A plan already billed for that day, paused, switched to a card or ended is left alone.',
  risk: 1,
  input: SubscriptionBillCycleInput,
  output: SubscriptionBillCycleOutput,
  permission: null,
  scope: inWorkspace,
  emits: ['invoice.created', 'invoice.sent', 'subscription.invoiced'],
  actors: ['system'],
  async handler(ctx, input) {
    const ws = ctx.scope.workspaceId!;
    const before = await requireSubscription(ctx, input.subscriptionId);
    const nothing = {
      subscriptionId: before.id,
      invoiceId: null,
      nextBillingOn: before.next_billing_on,
      changed: false,
    };
    if (
      before.collection !== 'invoice' ||
      before.status !== 'active' ||
      before.next_billing_on !== input.dueOn
    )
      return nothing;
    const today = await todayFor(ctx);
    if (input.dueOn > today) return nothing;
    const every = { interval: before.interval, intervalCount: Number(before.interval_count) };
    const anchor = before.cycle_anchor_on ?? input.dueOn;
    // What this bill covers: its day up to the day before the next one in its rhythm.
    const periodEnd = nextPlanBillOn(anchor, every, input.dueOn);
    const next = nextPlanBillOn(anchor, every, today > input.dueOn ? today : input.dueOn);
    const [who] = await rows<{ email: string | null; phone: string | null }>(
      ctx.tx,
      sql`select email::text as email, phone_e164 as phone from app.people
          where workspace_id = ${ws} and id = ${before.person_id}`,
    );
    // Paid into the plan's account while it is connected; once it isn't, into the business's default, so the
    // customer's page always has somewhere to take the payment.
    const [usable] = before.connection_id
      ? await rows<{ ok: boolean }>(
          ctx.tx,
          sql`select (status = 'active') as ok from app.payment_connections
              where workspace_id = ${ws} and id = ${before.connection_id}::uuid`,
        )
      : [];
    const made = await createInvoice(
      ctx,
      InvoiceCreateInput.parse({
        workspaceId: ws,
        personId: before.person_id,
        leadId: before.lead_id,
        subscriptionId: before.id,
        connectionId: usable?.ok ? before.connection_id : null,
        purpose: 'subscription',
        origin: 'subscription',
        title: before.plan_name,
        lines: [
          {
            name: before.plan_name,
            description: `For ${planPeriodWords(input.dueOn, planDayBefore(periodEnd))}`,
            quantity: 1,
            unitPriceCents: Number(before.price_cents),
            // Taxed at the rate the plan was sold at: invoice.create takes a plan cycle's rate from the plan.
            taxable: before.taxable,
          },
        ],
      }),
      null,
    );
    // Sent the way every invoice is. A customer with no email and no mobile still gets the numbered invoice,
    // which the business sees owed; there's nobody to send it to.
    const channels = who?.email ? ['email'] : who?.phone ? ['sms'] : [];
    await sendInvoice(
      ctx,
      InvoiceSendInput.parse({ workspaceId: ws, invoiceId: made.invoiceId, channels }),
    );
    await ctx.tx
      .update(subscriptions)
      .set({
        nextBillingOn: next,
        currentPeriodStart: input.dueOn,
        currentPeriodEnd: periodEnd,
        cycleAnchorOn: anchor,
      })
      .where(eq(subscriptions.id, before.id));
    const fresh = await requireSubscription(ctx, before.id);
    await ctx.emit({
      type: 'subscription.invoiced',
      entityType: 'subscription',
      entityId: fresh.id,
      payload: {
        ...subjectOf(fresh),
        invoiceId: made.invoiceId,
        dueOn: input.dueOn,
        nextBillingOn: next,
      },
      after: {
        plan: fresh.plan_name,
        invoiced: money(Number(fresh.price_cents)),
        sentBy: channels.length ? channels.join(', ') : 'nobody: no email or mobile on file',
        next,
      },
    });
    return {
      subscriptionId: fresh.id,
      invoiceId: made.invoiceId,
      nextBillingOn: fresh.next_billing_on,
      changed: true,
    };
  },
});

/**
 * A repeat bill a move brought in, started here (the owner, 29 Nov 2026; recurring billing plan, part 3).
 *
 * It lands not started (`unmanaged`, `moved_from` set): the old system still bills it. Switching it over makes it a
 * plan here, paid the way the person picks, from its next date there. A date that is today or gone may already have
 * been billed there, so the first bill here is then the next one in its rhythm. A card plan waits on their card, as a
 * new plan does, and nothing is sent until someone asks them for it. The old system's processor id is let go of,
 * because nothing here can charge through it.
 *
 * The worker then stops the old schedule through that system's API where its sign-in allows it, and otherwise the
 * plan keeps the steps to stop it there by hand (`record_old_bill`), until a person says they did
 * (`mark_old_bill_stopped`).
 */
export const subscriptionSwitchOver = defineCommand({
  name: 'subscription.switch_over',
  description:
    'Start a repeat bill a move brought in, here: charged to the card they save, or an invoice sent each time, from its next date (or firstBillOn). Its schedule in the old system is then stopped through that system’s API where its sign-in allows; otherwise the plan says where to stop it by hand. A card plan waits for their card, as a new plan does; nothing is sent until someone asks them for it.',
  risk: 3,
  input: SubscriptionSwitchOverInput,
  output: SubscriptionStateOutput,
  permission: 'money.bill',
  scope: inWorkspace,
  emits: ['subscription.switched_over'],
  async handler(ctx, input) {
    const userId = requireHuman(ctx).userId;
    const before = await requireSubscription(ctx, input.subscriptionId);
    const today = await todayFor(ctx);
    refusePastDay(input.firstBillOn, today, 'firstBillOn');
    if (!before.moved_from)
      throw HfosError.rule(
        'subscription_not_moved_in',
        409,
        `${before.plan_name} was started here, so there’s nothing to switch over. To change how they pay, use Switch how they pay on its page.`,
      );
    const from = SOURCE_LABELS[before.moved_from] ?? before.moved_from;
    if (before.switched_over) return stateOut(before, false);
    if (before.status === 'cancelled')
      throw HfosError.rule(
        'subscription_cancelled',
        409,
        `${before.plan_name} had already ended in ${from}, so there’s nothing to switch over. Start a new plan for them instead.`,
      );
    if (before.status !== 'unmanaged')
      throw HfosError.rule(
        'subscription_already_here',
        409,
        `${before.plan_name} is already billing through HandsFreeOS. If ${from} still bills it too, stop it there.`,
      );
    const byCard = input.collection === 'card';
    const every = { interval: before.interval, intervalCount: Number(before.interval_count) };
    const rhythm = before.cycle_anchor_on ?? before.next_billing_on ?? before.started_on ?? today;
    const first =
      input.firstBillOn ??
      (before.next_billing_on && before.next_billing_on > today
        ? before.next_billing_on
        : nextPlanBillOn(rhythm, every, today));
    // An invoice is paid on its own page, so any account that takes a payment will do; a card plan has to live at a
    // provider that bills again and again, as when one is started.
    let connectionId = before.connection_id;
    if (!connectionId) connectionId = await accountForPerson(ctx, userId, { plans: byCard });
    if (connectionId && byCard) await refuseAccountForPlan(ctx, connectionId, every);
    await ctx.tx
      .update(subscriptions)
      .set({
        collection: input.collection,
        status: byCard ? 'draft' : 'active',
        connectionId,
        // The old system's processor and its id for the plan: nothing here can charge through either.
        externalSubscriptionId: null,
        provider: null,
        nextBillingOn: first,
        cycleAnchorOn: byCard
          ? null
          : input.firstBillOn
            ? first
            : (before.cycle_anchor_on ?? first),
        cardRequestedAt: byCard && !before.has_card ? new Date() : null,
        failedCycles: 0,
        lastError: null,
        switchedOverAt: new Date(),
        oldBillStoppedAt: null,
        oldBillSteps: null,
      })
      .where(eq(subscriptions.id, before.id));
    const fresh = await requireSubscription(ctx, before.id);
    await ctx.emit({
      type: 'subscription.switched_over',
      entityType: 'subscription',
      entityId: fresh.id,
      payload: {
        ...subjectOf(fresh),
        movedFrom: before.moved_from,
        firstBillOn: fresh.next_billing_on,
        awaitingCard: byCard && !fresh.has_card,
      },
      before: { status: 'not started here', billedBy: from },
      after: {
        plan: fresh.plan_name,
        paidBy: collectionWords(fresh.collection),
        status: byCard ? 'waiting on a card' : `first invoice ${fresh.next_billing_on}`,
        stopping: `its schedule in ${from}`,
      },
    });
    return stateOut(fresh, true);
  },
});

/** Where to stop it by hand when nothing better is known: the plan's name and the system it came from. */
const stopThereWords = (row: SubscriptionLite, from: string) =>
  `Stop ${row.plan_name} in ${from}, so it isn’t billed there as well as here.`;

/**
 * What came of stopping a switched-over plan's schedule in the old system: stopped through its API, or not, with
 * where a person stops it by hand. A plan whose old schedule is already known stopped is left as it is.
 */
export const subscriptionRecordOldBill = defineCommand({
  name: 'subscription.record_old_bill',
  description:
    'Worker: what came of stopping a switched-over plan’s schedule in the system a move brought it from. Stopped through its API, or not, with where a person stops it by hand.',
  risk: 1,
  input: SubscriptionRecordOldBillInput,
  output: SubscriptionStateOutput,
  permission: null,
  scope: inWorkspace,
  emits: ['subscription.old_bill_stopped', 'subscription.old_bill_needs_stopping'],
  actors: ['system'],
  async handler(ctx, input) {
    const before = await requireSubscription(ctx, input.subscriptionId);
    if (!before.moved_from || !before.switched_over || before.old_bill_stopped)
      return stateOut(before, false);
    const from = SOURCE_LABELS[before.moved_from] ?? before.moved_from;
    const steps = input.stopped ? null : input.steps || stopThereWords(before, from);
    await ctx.tx
      .update(subscriptions)
      .set(
        input.stopped
          ? { oldBillStoppedAt: new Date(), oldBillSteps: null }
          : { oldBillSteps: steps },
      )
      .where(eq(subscriptions.id, before.id));
    const fresh = await requireSubscription(ctx, before.id);
    await ctx.emit({
      type: input.stopped
        ? 'subscription.old_bill_stopped'
        : 'subscription.old_bill_needs_stopping',
      entityType: 'subscription',
      entityId: fresh.id,
      payload: { ...subjectOf(fresh), movedFrom: before.moved_from, by: 'system', steps },
      after: input.stopped
        ? { plan: fresh.plan_name, stopped: `in ${from}` }
        : { plan: fresh.plan_name, stopIt: steps },
    });
    return stateOut(fresh, true);
  },
});

/** A person stopped the old schedule by hand, where the worker couldn't, and says so: the list stops asking. */
export const subscriptionMarkOldBillStopped = defineCommand({
  name: 'subscription.mark_old_bill_stopped',
  description:
    'Say a switched-over plan’s schedule has been stopped in the system a move brought it from, by hand, so it’s billed from HandsFreeOS alone and nothing asks about it again.',
  risk: 1,
  input: SubscriptionRefInput,
  output: SubscriptionStateOutput,
  permission: 'money.bill',
  scope: inWorkspace,
  emits: ['subscription.old_bill_stopped'],
  async handler(ctx, input) {
    requireHuman(ctx);
    const before = await requireSubscription(ctx, input.subscriptionId);
    if (!before.moved_from || !before.switched_over)
      throw HfosError.rule(
        'subscription_not_switched_over',
        409,
        before.moved_from
          ? `${before.plan_name} isn’t switched over yet, so ${SOURCE_LABELS[before.moved_from] ?? before.moved_from} is still meant to bill it. Switch it over first, then stop it there.`
          : `${before.plan_name} was started here, so there’s no other system to stop it in.`,
      );
    if (before.old_bill_stopped) return stateOut(before, false);
    const from = SOURCE_LABELS[before.moved_from] ?? before.moved_from;
    await ctx.tx
      .update(subscriptions)
      .set({ oldBillStoppedAt: new Date(), oldBillSteps: null })
      .where(eq(subscriptions.id, before.id));
    const fresh = await requireSubscription(ctx, before.id);
    await ctx.emit({
      type: 'subscription.old_bill_stopped',
      entityType: 'subscription',
      entityId: fresh.id,
      payload: { ...subjectOf(fresh), movedFrom: before.moved_from, by: 'person' },
      after: { plan: fresh.plan_name, stopped: `in ${from}, by hand` },
    });
    return stateOut(fresh, true);
  },
});

export const subscriptionCommands = [
  subscriptionStart,
  subscriptionPause,
  subscriptionResume,
  subscriptionRequestCard,
  subscriptionRecordCard,
  subscriptionSetConnection,
  subscriptionSetCollection,
  subscriptionCancel,
  subscriptionRecordCycle,
  subscriptionBillCycle,
  subscriptionSwitchOver,
  subscriptionRecordOldBill,
  subscriptionMarkOldBillStopped,
] as const;
