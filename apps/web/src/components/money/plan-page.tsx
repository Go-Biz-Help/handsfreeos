'use client';
/**
 * One maintenance plan a customer is on (design/m9 Plans): what it bills and when, the cycles it has run with
 * their invoices, a cycle that failed and why, and the card paying for it.
 *
 * **A plan is a promise that bills itself**, so this page says what each provider will and will not do *before*
 * a button is pressed rather than after:
 * - Square has no immediate cancel. Its API ends a plan at the end of the period already paid for, so the
 *   button says so and the customer keeps what they have paid for.
 * - A plan whose account was disconnected **keeps billing at the provider**. Nothing here can stop it, because
 *   the tokens were destroyed on purpose — so it reads as unmanaged, with the two ways out.
 * - Square plans are card-only.
 *
 * The card is never held here. The customer puts it on their own page (`/p/<token>`, components/money/
 * public-plan.tsx) in the provider's own fields, and the provider keeps the number and runs its own card
 * updater — which is what keeps HandsFreeOS in the lightest PCI bracket. So a plan starts **waiting on the
 * customer**, this page says so and who the link went to, and "Ask for a new card" sends the same link again
 * when a card expires, rather than leaving the business to make a phone call.
 *
 * A plan can be billed **by invoice** instead (the owner, 29 Nov 2026): nothing is held at a provider, and each bill
 * date raises an invoice and sends it with its pay link. "Switch how they pay" moves a plan either way from its next
 * bill.
 *
 * A plan a **move brought in** (`movedFrom`) is unmanaged too, but nothing was disconnected: it arrived not started,
 * with how they paid over there, and the old system still bills it until it is stopped there. The page says that,
 * not the disconnected-account story.
 */
import { dayLabel, localInstant, money, SOURCE_LABELS, whenLabel } from '@hfos/core';
import {
  AlertTriangle,
  Ban,
  CreditCard,
  Mail,
  MessageSquare,
  Pause,
  Play,
  RefreshCw,
  Repeat,
  Unplug,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input, Select } from '@/components/ui/input';
import { apiBrowser, errorMessage, unwrap } from '@/lib/api/client';
import type { PaymentConnectionRow, PaymentListRow, SubscriptionRow } from '@/lib/api/types';
import { useLiveRefresh } from '@/lib/realtime/live-provider';
import { cn } from '@/lib/utils';
import { CopyLinkButton } from './copy-link';
import { listState } from './list-bits';
import { RadioCard } from '@/components/ui/radio-card';
import {
  connectionLabel,
  HOW_THEY_PAY,
  INVOICE_TRUTHS,
  providerTruths,
  todayIn,
} from './plan-start';
import { planPriceLabel } from './plans-list';
import { StatusBadge } from './status-badge';
import { MoneyCrumbs } from './subnav';
import { OldBillLine, stillBilledThere, SwitchOverDialog } from './switch-over';

export interface PlanCycle {
  id: string;
  number: string | null;
  status: string;
  /** What the invoice reads as: a cycle refunded in full is stored as paid but reads "Refunded". */
  state: string;
  totalCents: number;
  balanceCents: number;
  dueOn: string | null;
  createdAt: string;
}

const PROVIDER_NAME: Readonly<Record<string, string>> = { stripe: 'Stripe', square: 'Square' };
const providerName = (p: string | null) => (p ? (PROVIDER_NAME[p] ?? p) : 'the provider');

/** The system a move brought a plan from, by name: "GoHighLevel". */
const movedFromName = (sub: SubscriptionRow): string | null =>
  sub.movedFrom ? (SOURCE_LABELS[sub.movedFrom] ?? sub.movedFrom) : null;
/** What the provider's own billing engine is called, as the canvas names it. */
const engineName = (p: string | null) =>
  p === 'square' ? 'Square Subscriptions' : p === 'stripe' ? 'Stripe Billing' : 'the provider';

/** "the 22nd, every month", "the 14th, every March". */
function billsOnWording(sub: SubscriptionRow): string {
  const anchor = sub.currentPeriodStart ?? sub.startedOn ?? sub.nextBillingOn;
  if (!anchor) return 'Set when the first cycle runs';
  const day = Number(anchor.slice(8, 10));
  const nth = `the ${day}${ordinal(day)}`;
  if (sub.interval === 'year')
    return `${nth} of ${monthName(Number(anchor.slice(5, 7)))}, every ${sub.intervalCount === 1 ? 'year' : `${sub.intervalCount} years`}`;
  const every =
    sub.interval === 'quarter'
      ? `every ${sub.intervalCount === 1 ? 'quarter' : `${sub.intervalCount} quarters`}`
      : `every ${sub.intervalCount === 1 ? 'month' : `${sub.intervalCount} months`}`;
  return `${nth}, ${every}`;
}
/** "month", "3 months", "year": how often it bills, after the word "every". */
function billsEvery(sub: SubscriptionRow): string {
  const unit = sub.interval === 'year' ? 'year' : sub.interval === 'quarter' ? 'quarter' : 'month';
  return sub.intervalCount === 1 ? unit : `${sub.intervalCount} ${unit}s`;
}
const ordinal = (n: number) =>
  n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
const monthName = (m: number) =>
  [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ][Math.max(0, Math.min(11, m - 1))]!;

const onDay = (date: string | null, timeZone: string) =>
  date ? dayLabel(localInstant(date, '12:00', timeZone), timeZone) : null;

/** The line under the status badge: what this plan is doing right now, in one sentence. */
function standingOf(sub: SubscriptionRow, timeZone: string): string {
  switch (sub.status) {
    case 'draft':
      if (!sub.hasCard)
        return `Waiting on ${sub.person.fullName.split(' ')[0]} to put a card on it. Nothing is billed until they do.`;
      return sub.connectionId
        ? `Being set up at ${providerName(sub.provider)}. It starts billing once they have it.`
        : 'Not billing yet — it has no account to bill through.';
    case 'active':
      if (sub.collection === 'invoice')
        return sub.nextBillingOn
          ? `Billed by invoice. The next one goes out ${onDay(sub.nextBillingOn, timeZone)}.`
          : 'Billed by invoice.';
      return sub.nextBillingOn
        ? `Next charge ${onDay(sub.nextBillingOn, timeZone)}`
        : 'Billing at the provider';
    case 'past_due':
      return `The card was refused${sub.failedCycles > 1 ? ` ${sub.failedCycles} times` : ''}. ${providerName(sub.provider)} keeps retrying it.`;
    case 'paused': {
      const nothing =
        sub.collection === 'invoice' ? 'No invoices go out.' : 'Nothing is being charged.';
      return sub.pausedAt
        ? `Paused since ${whenLabel(Date.parse(sub.pausedAt), timeZone)}. ${nothing}`
        : `Paused. ${nothing}`;
    }
    case 'cancelled':
      return `Ended${sub.endedOn ? ` ${onDay(sub.endedOn, timeZone)}` : ''}${sub.cancelReason ? ` — ${sub.cancelReason}` : ''}`;
    case 'unmanaged': {
      const from = movedFromName(sub);
      if (from)
        return `Brought from ${from}, not started here. Nothing here ${sub.collection === 'invoice' ? 'sends them an invoice' : 'charges them'}.`;
      return 'Still billing at the provider, and no longer managed here.';
    }
    default:
      return '';
  }
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 border-t border-border py-2.5 text-[13px] first:border-t-0">
      <span className="flex-none text-text-3">{label}</span>
      <span className="min-w-0 text-right">{children}</span>
    </div>
  );
}

function Note({ tone, children }: { tone: 'quiet' | 'warning'; children: ReactNode }) {
  return (
    <p
      className={cn(
        'mt-2.5 rounded-menu px-3 py-2.5 text-xs leading-[1.5]',
        tone === 'warning' ? 'bg-warning-soft text-warning-text' : 'bg-card-2 text-text-2',
      )}
    >
      {children}
    </p>
  );
}

export function PlanPage({
  workspaceId,
  subscription,
  cycles,
  connections,
  cardPayment,
  canBill,
  timeZone,
}: {
  workspaceId: string;
  subscription: SubscriptionRow;
  cycles: readonly PlanCycle[];
  connections: readonly PaymentConnectionRow[];
  /** The newest card payment a cycle took, for the card that is paying for it. */
  cardPayment: PaymentListRow | null;
  /** Ask for a card, pause, start again, cancel or move it: whoever bills (0106). */
  canBill: boolean;
  timeZone: string;
}) {
  useLiveRefresh(['subscription', 'invoice', 'payment', 'refund']);
  const router = useRouter();
  const sub = subscription;
  const account = connections.find((c) => c.id === sub.connectionId) ?? null;
  const [busy, setBusy] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [moving, setMoving] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [switchingOver, setSwitchingOver] = useState(false);
  /** Billed by invoice: nothing is held at a provider, and there is no card. */
  const byInvoice = sub.collection === 'invoice';
  const square = !byInvoice && (sub.provider ?? account?.provider) === 'square';
  const billing = sub.status === 'active' || sub.status === 'past_due';
  /** A plan cannot bill anybody until the customer has put a card on their own page. */
  const waitingOnCard = sub.status === 'draft' && !sub.hasCard;
  // Connected, and theirs to bill into (0105) — or the account the plan already uses.
  const usable = connections.filter(
    (c) => c.status === 'active' && (c.usableByMe || c.id === sub.connectionId),
  );
  /** Brought in by a move, not started: the old system still bills it, and nothing here does. */
  const movedIn = sub.status === 'unmanaged' ? movedFromName(sub) : null;
  // An invoiced plan a move brought in names no account until it is started here, so there is nothing to move.
  const canMove = byInvoice
    ? sub.status !== 'cancelled' && sub.status !== 'unmanaged' && !sub.externalSubscriptionId
    : sub.status === 'draft' || sub.status === 'unmanaged';
  /** Switching how they pay: not once it has ended, not while it is paused, not while a lost account still bills it. */
  const canSwitch = sub.status === 'draft' || sub.status === 'active' || sub.status === 'past_due';

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key);
    try {
      await fn();
      router.refresh();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  /** Asks the customer for a card, by email or by text. The same link either way, and asking again re-sends it. */
  const askFor = (channel: 'sms' | 'email') => () =>
    void run(`ask-${channel}`, async () => {
      unwrap(
        await apiBrowser().POST('/v1/commands/subscription.request_card', {
          body: { workspaceId, subscriptionId: sub.id, channels: [channel] },
        }),
      );
      toast.success(
        channel === 'email'
          ? `Emailed ${sub.person.fullName} the link.`
          : `Texted ${sub.person.fullName} the link.`,
      );
    });

  const act = (command: 'pause' | 'resume', said: string) => () =>
    void run(command, async () => {
      unwrap(
        await apiBrowser().POST(
          `/v1/commands/subscription.${command}` as '/v1/commands/subscription.pause',
          {
            body: { workspaceId, subscriptionId: sub.id },
          },
        ),
      );
      toast.success(said);
    });

  const cancel = () =>
    void run('cancel', async () => {
      unwrap(
        await apiBrowser().POST('/v1/commands/subscription.cancel', {
          body: { workspaceId, subscriptionId: sub.id },
        }),
      );
      setCancelling(false);
      toast.success(
        square
          ? 'Cancelled. Square bills the period they are in one more time, and then it stops.'
          : 'Cancelled. Nothing else will be billed.',
      );
    });

  // Counted by what each invoice reads as, so a cycle whose money all went back isn't counted as paid.
  const paid = cycles.filter((c) => c.state === 'paid' || c.state === 'partly_refunded').length;
  const refunded = cycles.filter((c) => c.state === 'refunded').length;
  /**
   * The card the plan actually bills, as the customer put it on their own page. Failing that (a plan set up
   * before this page existed), the card the newest cycle was charged.
   */
  const planCard =
    sub.cardBrand && sub.cardLast4
      ? { brand: sub.cardBrand, last4: sub.cardLast4 }
      : cardPayment?.cardBrand && cardPayment.cardLast4
        ? { brand: cardPayment.cardBrand, last4: cardPayment.cardLast4 }
        : null;

  return (
    <>
      <MoneyCrumbs workspaceId={workspaceId} tab="plans" current={sub.planName} />
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[22px] font-semibold leading-tight tracking-[-0.01em] md:text-2xl">
              {planPriceLabel(sub.priceCents, sub.interval, sub.intervalCount)}
            </h1>
            <StatusBadge kind="subscription" state={sub.status} testId="plan-status" />
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-[13px] text-text-2">
            <Link
              href={`/app/w/${workspaceId}/customers/people/${sub.person.id}`}
              className="flex items-center gap-1.5 font-medium text-text hover:underline"
            >
              <Avatar name={sub.person.fullName} seed={sub.person.id} size="sm" />
              {sub.person.fullName}
            </Link>
            <span>· {sub.planName}</span>
            {/* Optional for the few minutes the web is live before the API that sends it. */}
            {sub.taxCents ? (
              <span data-testid="plan-tax">
                · plus {money(sub.taxCents)} tax, {money(sub.totalCents)} charged each time
              </span>
            ) : null}
            {sub.startedOn ? <span>· since {onDay(sub.startedOn, timeZone)}</span> : null}
          </p>
          <p className="mt-1 text-[13px] text-text-2" data-testid="plan-standing">
            {standingOf(sub, timeZone)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 max-md:w-full">
          {canBill && !byInvoice && (billing || sub.status === 'paused') && sub.hasCard ? (
            <>
              <Button
                variant="secondary"
                className="max-md:h-11 max-md:flex-1"
                loading={busy === 'ask-email'}
                disabled={!sub.person.email && !sub.person.phone}
                onClick={askFor(sub.person.email ? 'email' : 'sms')}
                data-testid="plan-change-card"
              >
                <CreditCard className="h-4 w-4" strokeWidth={1.5} />
                Ask for a new card
              </Button>
              {/* The page they change the card on, for whatever else the business talks to them through. */}
              <CopyLinkButton
                workspaceId={workspaceId}
                kind="plan"
                id={sub.id}
                className="max-md:h-11 max-md:flex-1"
              />
            </>
          ) : null}
          {canBill && billing ? (
            <Button
              variant="secondary"
              className="max-md:h-11 max-md:flex-1"
              loading={busy === 'pause'}
              onClick={act(
                'pause',
                byInvoice
                  ? 'Paused. No invoices go out until you start it again.'
                  : 'Paused. Nothing is charged until you start it again.',
              )}
              data-testid="plan-pause"
            >
              <Pause className="h-4 w-4" strokeWidth={1.5} />
              Pause
            </Button>
          ) : null}
          {canBill && sub.status === 'paused' ? (
            <Button
              className="max-md:h-11 max-md:flex-1"
              loading={busy === 'resume'}
              onClick={act(
                'resume',
                byInvoice
                  ? 'Started again. The next invoice goes out on its next bill date.'
                  : 'Billing again from the next cycle.',
              )}
              data-testid="plan-resume"
            >
              <Play className="h-4 w-4" strokeWidth={1.5} />
              Start it again
            </Button>
          ) : null}
          {canBill && sub.status !== 'cancelled' ? (
            <Button
              variant="ghost"
              className="max-md:h-11"
              onClick={() => setCancelling(true)}
              data-testid="plan-cancel"
            >
              {square ? 'Cancel at the end of the period' : 'Cancel the plan'}
            </Button>
          ) : null}
        </div>
      </div>

      {waitingOnCard ? (
        <Card className="mb-4 px-5 py-4" data-testid="plan-awaiting-card">
          <h2 className="flex items-center gap-2 text-[15px] font-semibold tracking-tight">
            <CreditCard className="h-4 w-4 text-text-3" strokeWidth={1.5} />
            Waiting on {sub.person.fullName} to add a card
          </h2>
          <p className="mt-1.5 text-[13px] leading-[1.5] text-text-2">
            Neither {providerName(sub.provider ?? account?.provider ?? null)} nor anyone else will
            bill a customer they have no card for, so nothing happens until they put one on their
            own page. Send them the link and the plan starts itself the moment they do.
            {sub.cardRequestedAt ? (
              <>
                {' '}
                <span className="text-text-3" data-testid="plan-asked-at">
                  Last asked {whenLabel(Date.parse(sub.cardRequestedAt), timeZone)}.
                </span>
              </>
            ) : null}
          </p>
          <p className="mt-1.5 text-xs text-text-3" data-testid="plan-asking-who">
            It goes to{' '}
            {sub.person.email ??
              sub.person.phone ??
              'nobody — they have no email or mobile on file'}
            .
          </p>
          {canBill ? (
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                size="sm"
                loading={busy === 'ask-email'}
                disabled={!sub.person.email}
                onClick={askFor('email')}
                data-testid="plan-ask-email"
              >
                <Mail className="h-3.5 w-3.5" strokeWidth={1.5} />
                Email them the link
              </Button>
              <Button
                variant="secondary"
                size="sm"
                loading={busy === 'ask-sms'}
                disabled={!sub.person.phone}
                onClick={askFor('sms')}
                data-testid="plan-ask-sms"
              >
                <MessageSquare className="h-3.5 w-3.5" strokeWidth={1.5} />
                Text it instead
              </Button>
              {/* The same link, for wherever else the business talks to them. */}
              <CopyLinkButton
                workspaceId={workspaceId}
                kind="plan"
                id={sub.id}
                variant="secondary"
                size="sm"
              />
            </div>
          ) : null}
        </Card>
      ) : null}

      {movedIn ? (
        <Card className="mb-4 border-warning-border px-5 py-4" data-testid="plan-moved-in">
          <h2 className="flex items-center gap-2 text-[15px] font-semibold tracking-tight">
            <Unplug className="h-4 w-4 text-warning-text" strokeWidth={1.5} />
            Brought from {movedIn}, not started here
          </h2>
          <p className="mt-1.5 text-[13px] leading-[1.5] text-text-2">
            {byInvoice
              ? `${movedIn} sent ${sub.person.fullName.split(' ')[0]} an invoice for this every ${billsEvery(sub)}.`
              : `${movedIn} charged ${sub.person.fullName.split(' ')[0]}’s card for this every ${billsEvery(sub)}.`}{' '}
            HandsFreeOS doesn’t {byInvoice ? 'send them anything' : 'charge them'} for it, so nobody
            is billed twice. {movedIn} keeps billing them until it’s stopped there.
          </p>
          <p className="mt-1.5 text-[13px] leading-[1.5] text-text-2">
            Switch it over to bill it here instead. It starts on its next date, and HandsFreeOS
            stops it in {movedIn} where it can, or tells you where to stop it there.
          </p>
          {canBill ? (
            <div className="mt-3">
              <Button
                size="sm"
                onClick={() => setSwitchingOver(true)}
                data-testid="plan-switch-over"
              >
                <Repeat className="h-4 w-4" strokeWidth={1.75} />
                Switch it over
              </Button>
            </div>
          ) : null}
        </Card>
      ) : stillBilledThere(sub) ? (
        <Card className="mb-4 border-warning-border px-5 py-4" data-testid="plan-old-bill">
          <h2 className="flex items-center gap-2 text-[15px] font-semibold tracking-tight">
            <AlertTriangle className="h-4 w-4 text-warning-text" strokeWidth={1.5} />
            Switched over from {movedFromName(sub)}
          </h2>
          <div className="mt-1.5">
            <OldBillLine workspaceId={workspaceId} subscription={sub} />
          </div>
        </Card>
      ) : sub.status === 'unmanaged' ? (
        <Card className="mb-4 border-warning-border px-5 py-4" data-testid="plan-unmanaged">
          <h2 className="flex items-center gap-2 text-[15px] font-semibold tracking-tight">
            <Unplug className="h-4 w-4 text-warning-text" strokeWidth={1.5} />
            This plan is still billing at {providerName(sub.provider)}
          </h2>
          <p className="mt-1.5 text-[13px] leading-[1.5] text-text-2">
            The account it bills through was disconnected, so HandsFreeOS can no longer pause it,
            cancel it or record its cycles — but {providerName(sub.provider)} keeps charging{' '}
            {sub.person.fullName.split(' ')[0]} every {sub.interval}.{' '}
            {sub.lastError ? <span className="text-text-3">{sub.lastError}</span> : null}
          </p>
          <ul className="mt-2 flex list-disc flex-col gap-1 pl-4 text-[13px] text-text-2">
            <li>
              Reconnect that account in Settings → Payments and point this plan back at it, and it
              carries on here as before.
            </li>
            <li>
              Or cancel it inside {providerName(sub.provider)}, then cancel it here to close the
              record.
            </li>
          </ul>
        </Card>
      ) : null}

      {sub.status === 'past_due' ? (
        <Card className="mb-4 border-danger-border px-5 py-4" data-testid="plan-failed">
          <h2 className="flex items-center gap-2 text-[15px] font-semibold tracking-tight">
            <AlertTriangle className="h-4 w-4 text-danger-text" strokeWidth={1.5} />
            The last charge failed
          </h2>
          <p className="mt-1.5 text-[13px] leading-[1.5] text-text-2">
            {sub.lastError ?? 'The card on this plan was refused when the provider billed it.'}{' '}
            {engineName(sub.provider)} retries on its own schedule and asks the bank for an updated
            card;{' '}
            {sub.failedCycles === 1
              ? 'one cycle has failed so far'
              : `${sub.failedCycles} cycles in a row have failed`}
            . {sub.person.fullName.split(' ')[0]} has been told their payment did not go through.
          </p>
        </Card>
      ) : null}

      <div className="grid grid-cols-1 items-start gap-5 min-[1360px]:grid-cols-[340px_minmax(0,1fr)]">
        <Card className="px-5 pb-4 pt-4" data-testid="plan-schedule">
          <h2 className="mb-1 text-base font-semibold tracking-tight">The schedule</h2>
          <Row label="How they pay">
            <span className="flex flex-col items-end" data-testid="plan-how-they-pay">
              {movedIn
                ? byInvoice
                  ? `An invoice each time, in ${movedIn}`
                  : `Their card, charged each time, in ${movedIn}`
                : byInvoice
                  ? 'An invoice each time'
                  : 'Their card, charged each time'}
              {canBill && canSwitch ? (
                <button
                  type="button"
                  className="text-xs text-accent-text hover:underline"
                  onClick={() => setSwitching(true)}
                  data-testid="plan-switch-pay"
                >
                  Switch how they pay
                </button>
              ) : null}
            </span>
          </Row>
          <Row label="Bills on">{billsOnWording(sub)}</Row>
          <Row
            label={movedIn ? `Next bill in ${movedIn}` : byInvoice ? 'Next invoice' : 'Next charge'}
          >
            {sub.status === 'paused'
              ? 'Nothing while it is paused'
              : sub.status === 'cancelled'
                ? 'Nothing — it has ended'
                : (onDay(sub.nextBillingOn, timeZone) ??
                  (movedIn ? 'Not known' : byInvoice ? 'Not set' : 'When the provider sets it'))}
          </Row>
          <Row label="Paid into">
            {account ? (
              <span className="flex flex-col items-end">
                <Link
                  href={`/app/w/${workspaceId}/settings/payments`}
                  className="font-medium hover:underline"
                  data-testid="plan-account"
                >
                  {connectionLabel(account)}
                </Link>
                {account.status !== 'active' ? (
                  <span className="text-xs text-danger-text">That account needs reconnecting.</span>
                ) : null}
              </span>
            ) : (
              <span className="text-text-3">No account — it cannot bill</span>
            )}
          </Row>
          {byInvoice ? null : (
            <Row label="Card on file">
              {planCard ? (
                <span className="flex flex-col items-end" data-testid="plan-card">
                  <span className="flex items-center gap-1.5">
                    <CreditCard className="h-3.5 w-3.5 text-text-3" strokeWidth={1.5} />
                    {planCard.brand} •••• {planCard.last4}
                  </span>
                  {sub.cardExpiryMonth && sub.cardExpiryYear ? (
                    <span className="text-xs text-text-3">
                      Expires {String(sub.cardExpiryMonth).padStart(2, '0')} /{' '}
                      {String(sub.cardExpiryYear).slice(-2)}
                    </span>
                  ) : null}
                </span>
              ) : sub.hasCard ? (
                <span className="text-text-3" data-testid="plan-card">
                  Held by {providerName(sub.provider ?? account?.provider ?? null)}
                </span>
              ) : (
                <span className="text-text-3" data-testid="plan-card">
                  None yet — they have not added one
                </span>
              )}
            </Row>
          )}
          <Row label={byInvoice ? 'Sent by' : 'Charged by'}>
            <span className="flex flex-col items-end" data-testid="plan-engine">
              {byInvoice ? 'HandsFreeOS' : engineName(sub.provider ?? account?.provider ?? null)}
              <span className="text-xs text-text-3">
                {byInvoice
                  ? sub.externalSubscriptionId
                    ? 'Stopping the card charges at the provider'
                    : 'Raised and sent on each bill date'
                  : (sub.externalSubscriptionId ?? 'Not set up there yet')}
              </span>
            </span>
          </Row>
          {sub.includes.length ? (
            <Row label="What it includes">
              <span className="text-text-2">{sub.includes.join(', ')}</span>
            </Row>
          ) : null}
          {byInvoice ? (
            <Note tone="quiet">{INVOICE_TRUTHS[0]}</Note>
          ) : (
            <Note tone="quiet">
              The card never touches HandsFreeOS:{' '}
              {providerName(sub.provider ?? account?.provider ?? null)} holds the number and keeps
              it working when it expires.{' '}
              {providerTruths(sub.provider ?? account?.provider ?? null)[0] ?? ''}
            </Note>
          )}
          {canBill && canMove ? (
            <Button
              variant="secondary"
              size="sm"
              className="mt-3"
              onClick={() => setMoving(true)}
              data-testid="plan-change-account"
            >
              <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} />
              Change the account
            </Button>
          ) : null}
          {canBill && !canMove && sub.status !== 'cancelled' ? (
            <p className="mt-3 text-xs leading-[1.45] text-text-3" data-testid="plan-move-note">
              A plan lives inside one account at the provider, so this one cannot be moved. Cancel
              it and start a new one on the other account.
            </p>
          ) : null}
        </Card>

        <Card className="overflow-hidden" data-testid="plan-cycles">
          <div className="flex items-center justify-between gap-3 px-5 pb-3 pt-4">
            <h2 className="text-base font-semibold tracking-tight">What it has billed</h2>
            <span className="text-xs text-text-3">
              {cycles.length === 0
                ? 'Nothing yet'
                : `${cycles.length} ${cycles.length === 1 ? 'invoice' : 'invoices'} · ${paid} paid${
                    refunded ? ` · ${refunded} refunded` : ''
                  }`}
            </span>
          </div>
          {cycles.length === 0 ? (
            <p className="border-t border-border px-5 py-4 text-[13px] text-text-3">
              {byInvoice
                ? `Nothing has been billed yet. Each bill date raises an invoice here and sends it to ${sub.person.fullName.split(' ')[0]} to pay.`
                : `Nothing has been billed yet. The first cycle raises an invoice here, and the receipt goes to ${sub.person.fullName.split(' ')[0]} on its own.`}
            </p>
          ) : (
            <ul>
              {cycles.map((c) => (
                <li key={c.id} className="border-t border-border">
                  <Link
                    href={`/app/w/${workspaceId}/money/invoices/${c.id}`}
                    className="flex items-center gap-3 px-5 py-2.5 text-[13px] hover:bg-card-2 max-md:min-h-12 max-md:gap-2.5"
                    data-testid={`plan-cycle-${c.number ?? c.id}`}
                  >
                    <Repeat
                      className="h-3.5 w-3.5 flex-none text-text-3 max-md:hidden"
                      strokeWidth={1.5}
                    />
                    <span className="w-[110px] flex-none text-text-3 max-md:hidden">
                      {whenLabel(Date.parse(c.createdAt), timeZone)}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate font-medium">{c.number ?? 'Draft invoice'}</span>
                      <span className="truncate text-xs text-text-3 md:hidden">
                        {whenLabel(Date.parse(c.createdAt), timeZone)}
                      </span>
                    </span>
                    <StatusBadge
                      kind="invoice"
                      state={listState(c.state)}
                      testId="plan-cycle-status"
                    />
                    <span className="w-[90px] flex-none text-right tabular-nums max-md:w-auto">
                      {money(c.totalCents)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <div className="border-t border-border px-5 py-3">
            <Note tone={sub.status === 'cancelled' ? 'quiet' : 'warning'}>
              {sub.status === 'cancelled' ? (
                <>
                  This plan has ended. What it billed stays on the ledger, and{' '}
                  {sub.person.fullName.split(' ')[0]} keeps the visits they have already paid for.
                </>
              ) : byInvoice ? (
                <>
                  Pausing stops the invoices and keeps {sub.person.fullName.split(' ')[0]} on the
                  plan. Cancelling ends it now; invoices already sent stay as they are, so void any
                  you don’t want paid.
                </>
              ) : square ? (
                <>
                  Pausing stops the charges and keeps {sub.person.fullName.split(' ')[0]} on the
                  plan. Cancelling at Square ends it at the end of the period they have already paid
                  for — they are billed once more, and they keep the visits they are owed.
                </>
              ) : (
                <>
                  Pausing stops the charges and keeps {sub.person.fullName.split(' ')[0]} on the
                  plan. Cancelling ends it now; what has already been billed stays on the ledger,
                  and they keep the visits they are owed.
                </>
              )}
            </Note>
          </div>
        </Card>
      </div>

      <Dialog open={cancelling} onOpenChange={setCancelling}>
        <DialogContent
          title={square ? 'Cancel at the end of the period' : 'Cancel this plan'}
          description={
            square
              ? `Square has no immediate cancel. ${sub.person.fullName} is billed once more for the period they are in, and then it stops.`
              : `${sub.person.fullName} will not be billed again. What has already been billed stays on the ledger.`
          }
        >
          <div className="mt-4 text-[13px] text-text-2" data-testid="plan-cancel-dialog">
            <p>
              {movedIn
                ? `Nothing here bills this plan, so cancelling only closes the record. ${movedIn} keeps billing ${sub.person.fullName.split(' ')[0]} until it’s stopped there.`
                : sub.status === 'unmanaged'
                  ? `This plan is billing at ${providerName(sub.provider)} with an account that is disconnected, so cancelling here only closes the record. Cancel it at ${providerName(sub.provider)} as well, or nobody stops the charges.`
                  : `${sub.person.fullName} keeps the visits they have already paid for.`}
            </p>
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <DialogClose asChild>
              <Button variant="secondary">Keep it running</Button>
            </DialogClose>
            <Button
              variant="danger"
              loading={busy === 'cancel'}
              onClick={cancel}
              data-testid="plan-cancel-confirm"
            >
              <Ban className="h-4 w-4" strokeWidth={1.5} />
              {square ? 'Cancel at period end' : 'Cancel the plan'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {movedIn ? (
        <SwitchOverDialog
          open={switchingOver}
          onOpenChange={setSwitchingOver}
          workspaceId={workspaceId}
          subscription={sub}
          timeZone={timeZone}
        />
      ) : null}

      <SwitchHowTheyPayDialog
        open={switching}
        onOpenChange={setSwitching}
        workspaceId={workspaceId}
        subscription={sub}
        square={(sub.provider ?? account?.provider) === 'square'}
        timeZone={timeZone}
      />

      <ChangeAccountDialog
        open={moving}
        onOpenChange={setMoving}
        workspaceId={workspaceId}
        subscription={sub}
        connections={usable}
      />
    </>
  );
}

/**
 * How they pay, switched from the next bill (the owner, 29 Nov 2026). The first bill the new way is the plan's next
 * bill date unless another day is picked, so a cycle already paid for is never billed twice. On an invoiced plan,
 * picking only a day moves its next invoice.
 */
function SwitchHowTheyPayDialog({
  open,
  onOpenChange,
  workspaceId,
  subscription,
  square,
  timeZone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspaceId: string;
  subscription: SubscriptionRow;
  /** The card is charged at Square, which only stops a plan at the end of the period paid for. */
  square: boolean;
  timeZone: string;
}) {
  const router = useRouter();
  const sub = subscription;
  const now = sub.collection === 'invoice' ? 'invoice' : 'card';
  const [to, setTo] = useState<'card' | 'invoice'>(now === 'card' ? 'invoice' : 'card');
  const [day, setDay] = useState('');
  const [busy, setBusy] = useState(false);
  const today = todayIn(timeZone);
  const first = sub.person.fullName.split(' ')[0];
  const next = sub.nextBillingOn && sub.nextBillingOn >= today ? sub.nextBillingOn : null;
  const pastDay = !!day && day < today;
  const firstWords = day
    ? onDay(day, timeZone)
    : to === 'invoice' && sub.status === 'past_due'
      ? 'today'
      : next
        ? onDay(next, timeZone)
        : to === 'invoice'
          ? 'today'
          : 'the day they add it';
  const said =
    to === now
      ? day
        ? `The next invoice moves to ${onDay(day, timeZone)}.`
        : 'Pick the day the next invoice should go out.'
      : to === 'invoice'
        ? `${
            sub.externalSubscriptionId
              ? square
                ? `Square stops charging ${first}’s card at the end of the period they’ve paid for. `
                : `${first}’s card stops being charged. `
              : ''
          }The first invoice goes out ${firstWords}, then one on each bill date.`
        : `No more invoices. ${
            sub.hasCard
              ? `The card ${first} already put on it is charged from ${firstWords}.`
              : `${first} needs to put a card on it first: send them the link from this page. It’s charged from ${firstWords} once they have.`
          }`;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="How they pay"
        description="It changes from the next bill. Nothing already billed is touched."
      >
        <div className="mt-4 flex flex-col gap-3.5" data-testid="plan-switch-dialog">
          <div role="radiogroup" aria-label="How they pay" className="flex flex-col gap-2">
            {(['card', 'invoice'] as const).map((c) => (
              <RadioCard
                key={c}
                selected={to === c}
                onSelect={() => setTo(c)}
                title={`${HOW_THEY_PAY[c].title}${c === now ? ' (now)' : ''}`}
                description={HOW_THEY_PAY[c].description}
                testId={`plan-switch-${c}`}
              />
            ))}
          </div>
          <Field
            label={to === now ? 'Next invoice on' : 'First bill the new way'}
            htmlFor="plan-switch-day"
            hint={to === now ? undefined : 'Leave it empty for the plan’s next bill date.'}
            error={pastDay ? 'That day has gone. Pick today or a later day.' : undefined}
          >
            <Input
              id="plan-switch-day"
              type="date"
              value={day}
              min={today}
              onChange={(e) => setDay(e.target.value)}
              data-testid="plan-switch-day"
            />
          </Field>
          <p className="text-[13px] leading-[1.5] text-text-2" data-testid="plan-switch-said">
            {said}
          </p>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <DialogClose asChild>
            <Button variant="secondary">Leave it</Button>
          </DialogClose>
          <Button
            loading={busy}
            disabled={pastDay || (to === now && !day)}
            data-testid="plan-switch-confirm"
            onClick={() =>
              void (async () => {
                setBusy(true);
                try {
                  unwrap(
                    await apiBrowser().POST('/v1/commands/subscription.set_collection', {
                      body: {
                        workspaceId,
                        subscriptionId: sub.id,
                        collection: to,
                        firstBillOn: day || null,
                      },
                    }),
                  );
                  onOpenChange(false);
                  toast.success(
                    to === now
                      ? 'Saved. The next invoice goes out on the new day.'
                      : to === 'invoice'
                        ? 'Switched. They’ll get an invoice on each bill date.'
                        : sub.hasCard
                          ? 'Switched. Their card is charged from the next bill.'
                          : 'Switched. Send them the link to put a card on it.',
                  );
                  router.refresh();
                } catch (e) {
                  toast.error(errorMessage(e));
                } finally {
                  setBusy(false);
                }
              })()
            }
          >
            {to === now ? 'Save' : 'Switch'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Which account a plan bills through. Only offered before the provider holds it, or after the account it was
 * billing through went away — the command refuses the rest, because a live plan lives inside one account there.
 */
function ChangeAccountDialog({
  open,
  onOpenChange,
  workspaceId,
  subscription,
  connections,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspaceId: string;
  subscription: SubscriptionRow;
  connections: readonly PaymentConnectionRow[];
}) {
  const router = useRouter();
  const [connectionId, setConnectionId] = useState(subscription.connectionId ?? '');
  const [busy, setBusy] = useState(false);
  const unmanaged = subscription.status === 'unmanaged';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Which account bills this plan"
        description={
          unmanaged
            ? 'Point it back at the account it is billing through, and HandsFreeOS follows it again from the next cycle.'
            : subscription.collection === 'invoice'
              ? 'It’s billed by invoice, so each invoice from now on is paid into the account picked here.'
              : 'The plan has not been set up at a provider yet, so it can still be billed anywhere.'
        }
      >
        <div className="mt-4" data-testid="plan-account-dialog">
          <Field label="Paid into" htmlFor="plan-move-connection">
            <Select
              id="plan-move-connection"
              value={connectionId}
              data-testid="plan-move-connection"
              onChange={(e) => setConnectionId(e.target.value)}
            >
              <option value="">No account</option>
              {connections.map((c) => (
                <option key={c.id} value={c.id}>
                  {connectionLabel(c)}
                  {c.isDefault ? ' (default)' : ''}
                </option>
              ))}
            </Select>
          </Field>
          {providerTruths(connections.find((c) => c.id === connectionId)?.provider ?? null).map(
            (line) => (
              <p key={line} className="mt-2 text-xs leading-[1.45] text-text-3">
                {line}
              </p>
            ),
          )}
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <DialogClose asChild>
            <Button variant="secondary">Leave it</Button>
          </DialogClose>
          <Button
            loading={busy}
            data-testid="plan-account-confirm"
            onClick={() =>
              void (async () => {
                setBusy(true);
                try {
                  unwrap(
                    await apiBrowser().POST('/v1/commands/subscription.set_connection', {
                      body: {
                        workspaceId,
                        subscriptionId: subscription.id,
                        connectionId: connectionId || null,
                      },
                    }),
                  );
                  onOpenChange(false);
                  toast.success('Saved.');
                  router.refresh();
                } catch (e) {
                  toast.error(errorMessage(e));
                } finally {
                  setBusy(false);
                }
              })()
            }
          >
            Save
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
