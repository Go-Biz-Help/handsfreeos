'use client';

/**
 * Switching over the repeat bills a move brought in (the owner, 29 Nov 2026; recurring billing plan, part 3).
 *
 * A move brings the old system's recurring invoices and card plans in not started: the old system still bills them.
 * Switching one over starts it here, paid the way the person picks, from its next date, and the old system's schedule
 * is then stopped through its API where its sign-in allows. Where it can't be, the steps to stop it by hand stay on
 * the screen until the person says they did, so nobody is billed twice.
 *
 * The list sits on the move's results (`RepeatBills`); the dialog and the stop line are on the plan's page too.
 */
import { dayLabel, localInstant, planPriceLabel, SOURCE_LABELS } from '@hfos/core';
import { CheckCircle2, Repeat } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { RadioCard } from '@/components/ui/radio-card';
import { apiBrowser, errorMessage, unwrap } from '@/lib/api/client';
import type { SubscriptionRow } from '@/lib/api/types';
import { HOW_THEY_PAY, todayIn } from './plan-start';

/** The system a move brought a plan from, by name: "GoHighLevel". */
export const movedFromName = (sub: SubscriptionRow): string =>
  sub.movedFrom ? (SOURCE_LABELS[sub.movedFrom] ?? sub.movedFrom) : 'the old system';

const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const onDay = (date: string, timeZone: string) =>
  dayLabel(localInstant(date, '12:00', timeZone), timeZone);

/** Not started here yet: the old system still bills it, and it can be switched over. */
export const notStartedHere = (sub: SubscriptionRow) =>
  sub.status === 'unmanaged' && !!sub.movedFrom && !sub.switchedOverAt;

/** Switched over, and the old system's schedule isn't known to have stopped: the one thing left to do. */
export const stillBilledThere = (sub: SubscriptionRow) =>
  !!sub.switchedOverAt && !sub.oldBillStoppedAt && sub.status !== 'cancelled';

/** The first bill here when no day is picked: its next date there while that's to come, otherwise later. */
function firstBillWords(sub: SubscriptionRow, timeZone: string): string {
  const today = todayIn(timeZone);
  return sub.nextBillingOn && sub.nextBillingOn > today
    ? onDay(sub.nextBillingOn, timeZone)
    : 'its next bill date after today';
}

/** One plan switched over: how they'll pay here, and the first bill. */
export function SwitchOverDialog({
  open,
  onOpenChange,
  workspaceId,
  subscription,
  timeZone = browserZone(),
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspaceId: string;
  subscription: SubscriptionRow;
  timeZone?: string;
  onDone?: () => void;
}) {
  const router = useRouter();
  const sub = subscription;
  const from = movedFromName(sub);
  const first = sub.person.fullName.split(' ')[0];
  const [to, setTo] = useState<'card' | 'invoice'>(sub.collection);
  const [day, setDay] = useState('');
  const [busy, setBusy] = useState(false);
  const today = todayIn(timeZone);
  const pastDay = !!day && day < today;
  const when = day ? onDay(day, timeZone) : firstBillWords(sub, timeZone);
  const said =
    to === 'invoice'
      ? `${first} gets an invoice with a link to pay on ${when}, then one each time, with your usual reminders.`
      : `${first} needs to put a card on it first: send them the link from the plan’s page. It’s charged from ${when} once they have.`;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={`Switch ${sub.planName} over`}
        description={`It starts billing here, and ${from} has to stop it the same day.`}
      >
        <div className="mt-4 flex flex-col gap-3.5" data-testid="switch-over-dialog">
          <div role="radiogroup" aria-label="How they pay here" className="flex flex-col gap-2">
            {(['card', 'invoice'] as const).map((c) => (
              <RadioCard
                key={c}
                selected={to === c}
                onSelect={() => setTo(c)}
                title={`${HOW_THEY_PAY[c].title}${c === sub.collection ? ` (as in ${from})` : ''}`}
                description={HOW_THEY_PAY[c].description}
                testId={`switch-over-${c}`}
              />
            ))}
          </div>
          <Field
            label="First bill here"
            htmlFor="switch-over-day"
            hint={`Leave it empty for its next date in ${from}.`}
            error={pastDay ? 'That day has gone. Pick today or a later day.' : undefined}
          >
            <Input
              id="switch-over-day"
              type="date"
              value={day}
              min={today}
              onChange={(e) => setDay(e.target.value)}
              data-testid="switch-over-day"
            />
          </Field>
          <p className="text-[13px] leading-[1.5] text-text-2" data-testid="switch-over-said">
            {said} HandsFreeOS then stops it in {from} where its sign-in allows, and tells you if
            you need to stop it there yourself.
          </p>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <DialogClose asChild>
            <Button variant="secondary">Leave it</Button>
          </DialogClose>
          <Button
            loading={busy}
            disabled={pastDay}
            data-testid="switch-over-confirm"
            onClick={() =>
              void (async () => {
                setBusy(true);
                try {
                  unwrap(
                    await apiBrowser().POST('/v1/commands/subscription.switch_over', {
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
                    to === 'invoice'
                      ? `Switched over. ${first}’s first invoice goes out on ${when}.`
                      : `Switched over. Send ${first} the link to put a card on it.`,
                  );
                  onDone?.();
                  router.refresh();
                } catch (e) {
                  toast.error(errorMessage(e));
                } finally {
                  setBusy(false);
                }
              })()
            }
          >
            Switch over
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * The old system's schedule for a switched-over plan: being stopped, stopped, or the steps to stop it by hand with
 * the button that says it's done.
 */
export function OldBillLine({
  workspaceId,
  subscription,
  onDone,
}: {
  workspaceId: string;
  subscription: SubscriptionRow;
  onDone?: () => void;
}) {
  const router = useRouter();
  const sub = subscription;
  const from = movedFromName(sub);
  const [busy, setBusy] = useState(false);
  if (!sub.switchedOverAt) return null;
  if (sub.oldBillStoppedAt)
    return (
      <p
        className="flex items-center gap-1.5 text-[13px] text-text-3"
        data-testid="old-bill-stopped"
      >
        <CheckCircle2 className="h-3.5 w-3.5 text-success-text" strokeWidth={1.75} />
        Stopped in {from}
      </p>
    );
  if (!sub.oldBillSteps)
    return (
      <p className="text-[13px] text-text-3" data-testid="old-bill-stopping">
        Stopping it in {from}…
      </p>
    );
  return (
    <div className="flex flex-col gap-1.5" data-testid="old-bill-steps">
      <p className="text-[13px] leading-[1.5] text-warning-text">
        HandsFreeOS couldn’t stop it in {from}, so it could be billed twice. {sub.oldBillSteps}
      </p>
      <div>
        <Button
          size="sm"
          variant="secondary"
          loading={busy}
          data-testid="old-bill-done"
          onClick={() =>
            void (async () => {
              setBusy(true);
              try {
                unwrap(
                  await apiBrowser().POST('/v1/commands/subscription.mark_old_bill_stopped', {
                    body: { workspaceId, subscriptionId: sub.id },
                  }),
                );
                toast.success(`Noted. ${sub.planName} bills from HandsFreeOS alone now.`);
                onDone?.();
                router.refresh();
              } catch (e) {
                toast.error(errorMessage(e));
              } finally {
                setBusy(false);
              }
            })()
          }
        >
          Done, it’s stopped in {from}
        </Button>
      </div>
    </div>
  );
}

/**
 * The repeat bills a business's moves brought in, on the move's results: each with how it will be paid here and its
 * next date, to switch over one at a time or all at once. Shows nothing to someone who can't bill, or when no move
 * brought any.
 */
export function RepeatBills({ workspaceId }: { workspaceId: string }) {
  const [list, setList] = useState<readonly SubscriptionRow[] | null>(null);
  const [picked, setPicked] = useState<SubscriptionRow | null>(null);
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const timeZone = browserZone();

  const load = useCallback(async () => {
    try {
      const out = unwrap(
        await apiBrowser().POST('/v1/queries/subscription.list', {
          body: {
            workspaceId,
            movedIn: true,
            status: ['unmanaged', 'draft', 'active', 'past_due', 'paused'],
            limit: 100,
          },
        }),
      );
      setList(out.subscriptions);
    } catch {
      // Someone who can't bill can't switch anything over, so the list just isn't shown to them.
      setList([]);
    }
  }, [workspaceId]);
  useEffect(() => {
    void load();
  }, [load]);
  // While one is being stopped in the old system, look again shortly: the worker says how it went in seconds.
  const stopping = !!list?.some((sub) => stillBilledThere(sub) && !sub.oldBillSteps);
  useEffect(() => {
    if (!stopping) return;
    const timer = setTimeout(() => void load(), 4_000);
    return () => clearTimeout(timer);
  }, [stopping, list, load]);

  if (!list?.length) return null;
  const waiting = list.filter(notStartedHere);
  const from = movedFromName(list[0]!);

  const switchAll = async () => {
    setBusy(true);
    let done = 0;
    try {
      // Each the way they paid there; one refused stops the rest, and says why.
      for (const sub of waiting) {
        unwrap(
          await apiBrowser().POST('/v1/commands/subscription.switch_over', {
            body: { workspaceId, subscriptionId: sub.id, collection: sub.collection },
          }),
        );
        done += 1;
      }
      toast.success(
        `Switched over ${done} repeat ${done === 1 ? 'bill' : 'bills'}. Each bills here from its next date.`,
      );
    } catch (e) {
      toast.error(done ? `Switched over ${done}, then: ${errorMessage(e)}` : errorMessage(e));
    } finally {
      setBusy(false);
      setAll(false);
      await load();
      router.refresh();
    }
  };

  return (
    <div className="mt-4" data-testid="repeat-bills">
      <h3 className="flex items-center gap-1.5 text-sm font-medium">
        <Repeat className="h-4 w-4 text-text-3" strokeWidth={1.75} />
        Repeat bills from {from}
      </h3>
      <p className="mt-1 text-[13px] text-text-2">
        {waiting.length
          ? `${from} still bills ${waiting.length === 1 ? 'this one' : `these ${waiting.length}`}. Switch each over when you’re ready: it bills here from its next date, and ${from} stops it the same day.`
          : 'All switched over. Each bills from here now.'}
      </p>
      <ul className="mt-2 flex flex-col divide-y divide-border">
        {list.map((sub) => (
          <li key={sub.id} className="flex flex-col gap-1.5 py-2.5" data-testid="repeat-bill">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <Link
                  href={`/app/w/${workspaceId}/money/plans/${sub.id}`}
                  className="text-[13px] font-medium text-accent-text hover:underline"
                >
                  {sub.planName}
                </Link>
                <p className="text-[13px] text-text-2">
                  {sub.person.fullName} ·{' '}
                  {planPriceLabel(sub.priceCents, sub.interval, sub.intervalCount)} ·{' '}
                  {sub.collection === 'invoice' ? 'invoice each time' : 'card each time'}
                  {sub.nextBillingOn ? ` · next ${onDay(sub.nextBillingOn, timeZone)}` : ''}
                </p>
              </div>
              {notStartedHere(sub) ? (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setPicked(sub)}
                  data-testid="repeat-bill-switch"
                >
                  Switch over
                </Button>
              ) : (
                <span className="text-[13px] text-text-3">
                  {sub.status === 'draft' ? 'Here, waiting on their card' : 'Billing here'}
                </span>
              )}
            </div>
            <OldBillLine workspaceId={workspaceId} subscription={sub} onDone={load} />
          </li>
        ))}
      </ul>
      {waiting.length > 1 ? (
        <div className="mt-2">
          <Button
            size="sm"
            onClick={() => setAll(true)}
            loading={busy}
            data-testid="repeat-bills-switch-all"
          >
            Switch over all {waiting.length}
          </Button>
        </div>
      ) : null}
      {picked ? (
        <SwitchOverDialog
          open
          onOpenChange={(open) => !open && setPicked(null)}
          workspaceId={workspaceId}
          subscription={picked}
          timeZone={timeZone}
          onDone={load}
        />
      ) : null}
      <Dialog open={all} onOpenChange={setAll}>
        <DialogContent
          title={`Switch over all ${waiting.length}?`}
          description="Each is paid here the way it was paid there, from its next date."
        >
          <p className="mt-3 text-[13px] leading-[1.5] text-text-2">
            Invoices go out on their dates with your usual reminders. Card plans wait for each
            customer to put a card on them: send each the link from its plan’s page. HandsFreeOS
            then stops them in {from} where it can, and lists any you need to stop there yourself.
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <DialogClose asChild>
              <Button variant="secondary">Leave it</Button>
            </DialogClose>
            <Button
              loading={busy}
              onClick={() => void switchAll()}
              data-testid="repeat-bills-switch-all-confirm"
            >
              Switch over all
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
