'use client';

/**
 * Admin → Money → Platform bills (20261027040300): what HandsFreeOS pays to run, one row a service. Vercel, Supabase,
 * Fly.io, Expo, Postmark, GitHub, Apple, Google Play and Cloudflare are always listed; Add another bill names anything
 * else. Each is typed in once (a month, a year or one time, from a day) and counted in the costs from then on; Vercel
 * is read from its own billing when the worker's token can see it, and Stripe's fees from Stripe.
 *
 * Every number comes from `platform.bills`, worked out once in core; this only lays it out.
 */
import {
  BILL_EVERY,
  formatDate,
  formatDateOnly,
  MONEY_WORDS,
  moneyToday,
  parseBillAmount,
  type BillEvery,
} from '@hfos/core';
import { CircleAlert, ExternalLink, Plus, RefreshCw } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Segmented } from '@/components/ui/segmented';
import { apiBrowser, errorMessage, unwrap } from '@/lib/api/client';
import type { Ok } from '@/lib/api/types';

export type Bills = Ok<'/v1/queries/platform.bills'>;
type Service = Bills['services'][number];
type ReadState = NonNullable<Bills['stripe']>;

/** The first of this month, where the person is: a new bill counts the whole month by default. */
const firstOfMonth = (zone: string) => `${moneyToday(Date.now(), zone).slice(0, 8)}01`;

function BillState({ s }: { s: Service }) {
  const b = s.bill;
  if (!b) return <span className="text-text-3">{MONEY_WORDS.billNotSet}</span>;
  const when =
    b.state === 'once'
      ? MONEY_WORDS.billOnce(formatDateOnly(b.startsOn))
      : b.state === 'starts'
        ? MONEY_WORDS.billStarts(formatDateOnly(b.startsOn))
        : b.state === 'stopped' && b.endsOn
          ? MONEY_WORDS.billStopped(formatDateOnly(b.endsOn))
          : MONEY_WORDS.billSince(formatDateOnly(b.startsOn));
  return (
    <span className={b.state === 'stopped' ? 'text-text-3' : undefined}>
      <span className="font-mono">{MONEY_WORDS.billAmount(b.amountCents, b.every)}</span>
      <span className="text-text-3"> · {when}</span>
    </span>
  );
}

function ReadLine({ read, zone }: { read: ReadState | null; zone: string }) {
  if (read?.problem)
    return (
      <p className="flex items-start gap-1.5 text-[12.5px] text-warning-text">
        <CircleAlert className="mt-0.5 h-3.5 w-3.5 flex-none" aria-hidden />
        {MONEY_WORDS.billReadProblem(read.problem)}
      </p>
    );
  if (read?.through)
    return (
      <p className="flex items-center gap-1.5 text-[12.5px] text-text-3">
        <RefreshCw className="h-3.5 w-3.5 flex-none" aria-hidden />
        {MONEY_WORDS.billReadAt(formatDate(read.through, { time: true, timeZone: zone }))}
      </p>
    );
  return <p className="text-[12.5px] text-text-3">{MONEY_WORDS.billNotReadYet}</p>;
}

function ServiceRow({
  s,
  zone,
  onSet,
  onStop,
}: {
  s: Service;
  zone: string;
  onSet: (s: Service) => void;
  onStop: (s: Service) => void;
}) {
  const running = s.bill && (s.bill.state === 'on' || s.bill.state === 'starts');
  const readNow = s.reads && !!s.read?.through && !s.read.problem;
  return (
    <li
      className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
      data-testid={`bill-${s.service}`}
    >
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[14px] font-medium">
          {s.name}
          {s.reads ? <Badge variant="gray">{MONEY_WORDS.billReads}</Badge> : null}
        </p>
        {s.for ? <p className="text-[12.5px] text-text-3">{s.for}</p> : null}
        <p className="mt-1 text-[13px] text-text-2">
          {readNow ? (
            <span className="font-mono">{MONEY_WORDS.billLast30(s.last30Cents)}</span>
          ) : (
            <BillState s={s} />
          )}
        </p>
        {s.reads ? <ReadLine read={s.read} zone={zone} /> : null}
        {s.bill?.note ? <p className="text-[12.5px] italic text-text-3">“{s.bill.note}”</p> : null}
      </div>
      <div className="flex flex-none flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="secondary"
          onClick={() => onSet(s)}
          data-testid={`bill-set-${s.service}`}
        >
          {s.bill ? MONEY_WORDS.changeBill : MONEY_WORDS.setBill}
        </Button>
        {running ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => onStop(s)}
            data-testid={`bill-stop-${s.service}`}
          >
            {MONEY_WORDS.stopBill}
          </Button>
        ) : null}
        {s.billingUrl ? (
          <a
            href={s.billingUrl}
            target="_blank"
            rel="noreferrer"
            aria-label={`${MONEY_WORDS.openBilling}: ${s.name}`}
            className="inline-flex h-8 w-8 items-center justify-center rounded-control text-text-2 hover:bg-card-2 hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden />
          </a>
        ) : null}
      </div>
    </li>
  );
}

function SetBillDialog({
  s,
  zone,
  onClose,
  onSaved,
}: {
  /** Null for a new one, named here. */
  s: Service | null;
  zone: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState('');
  const [amount, setAmount] = useState(s?.bill ? (s.bill.amountCents / 100).toFixed(2) : '');
  const [every, setEvery] = useState<BillEvery>(s?.bill?.every ?? 'month');
  const [startsOn, setStartsOn] = useState(firstOfMonth(zone));
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState<{ field: 'name' | 'amount'; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!s && !name.trim()) {
      setProblem({
        field: 'name',
        text: 'Type what the bill is for, like Google Workspace.',
      });
      return;
    }
    const parsed = parseBillAmount(amount);
    if ('problem' in parsed) {
      setProblem({ field: 'amount', text: parsed.problem });
      return;
    }
    setProblem(null);
    setError(null);
    setBusy(true);
    try {
      unwrap(
        await apiBrowser().POST('/v1/commands/platform.bill.set', {
          body: {
            ...(s ? { service: s.service } : {}),
            name: s ? '' : name.trim(),
            amountCents: parsed.cents,
            every,
            startsOn,
            note: note.trim(),
          },
        }),
      );
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent
        title={s ? MONEY_WORDS.setBillTitle(s.name) : MONEY_WORDS.addBillTitle}
        description={MONEY_WORDS.setBillHelp}
      >
        <form onSubmit={save} className="mt-4 flex flex-col gap-4" data-testid="bill-form">
          {s ? null : (
            <Field
              label={MONEY_WORDS.billName}
              htmlFor="bill-name"
              error={problem?.field === 'name' ? problem.text : null}
            >
              <Input
                id="bill-name"
                maxLength={60}
                autoComplete="off"
                placeholder={MONEY_WORDS.billNamePlaceholder}
                value={name}
                invalid={problem?.field === 'name'}
                onChange={(e) => setName(e.target.value)}
                aria-describedby={problem?.field === 'name' ? 'bill-name-error' : undefined}
              />
            </Field>
          )}
          <Field
            label={MONEY_WORDS.billAmountLabel}
            htmlFor="bill-amount"
            error={problem?.field === 'amount' ? problem.text : null}
          >
            <Input
              id="bill-amount"
              inputMode="decimal"
              autoComplete="off"
              placeholder="35.00"
              value={amount}
              invalid={problem?.field === 'amount'}
              onChange={(e) => setAmount(e.target.value)}
              aria-describedby={problem?.field === 'amount' ? 'bill-amount-error' : undefined}
            />
          </Field>
          <div>
            <p className="mb-1.5 text-[13px] font-medium">{MONEY_WORDS.billEveryField}</p>
            <Segmented<BillEvery>
              value={every}
              onChange={setEvery}
              ariaLabel={MONEY_WORDS.billEveryField}
              options={BILL_EVERY.map((v) => ({
                value: v,
                label: MONEY_WORDS.billEveryLabel[v],
                testId: `bill-every-${v}`,
              }))}
            />
          </div>
          <Field
            label={MONEY_WORDS.billStartsField}
            htmlFor="bill-starts"
            hint={MONEY_WORDS.billStartsHint}
          >
            <Input
              id="bill-starts"
              type="date"
              className="w-[180px]"
              value={startsOn}
              onChange={(e) => setStartsOn(e.target.value)}
            />
          </Field>
          <Field label={MONEY_WORDS.note} htmlFor="bill-note">
            <Input
              id="bill-note"
              maxLength={300}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </Field>
          {error ? (
            <p
              role="alert"
              className="rounded-[10px] bg-danger-soft px-3 py-2 text-[13px] text-danger-text"
            >
              {error}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              {MONEY_WORDS.cancel}
            </Button>
            <Button type="submit" disabled={busy || !startsOn} data-testid="bill-save">
              {MONEY_WORDS.save}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function StopBillDialog({
  s,
  zone,
  onClose,
  onSaved,
}: {
  s: Service;
  zone: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [endsOn, setEndsOn] = useState(moneyToday(Date.now(), zone));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const stop = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      unwrap(
        await apiBrowser().POST('/v1/commands/platform.bill.stop', {
          body: { service: s.service, endsOn },
        }),
      );
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent
        title={MONEY_WORDS.stopBillTitle(s.name)}
        description={MONEY_WORDS.stopBillHelp}
      >
        <form onSubmit={stop} className="mt-4 flex flex-col gap-4" data-testid="bill-stop-form">
          <Field label={MONEY_WORDS.stopLastDay} htmlFor="bill-ends">
            <Input
              id="bill-ends"
              type="date"
              className="w-[180px]"
              value={endsOn}
              onChange={(e) => setEndsOn(e.target.value)}
            />
          </Field>
          {error ? (
            <p
              role="alert"
              className="rounded-[10px] bg-danger-soft px-3 py-2 text-[13px] text-danger-text"
            >
              {error}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              {MONEY_WORDS.cancel}
            </Button>
            <Button type="submit" disabled={busy || !endsOn} data-testid="bill-stop-save">
              {MONEY_WORDS.stopSave}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function StripeLine({ read, zone }: { read: ReadState | null; zone: string }) {
  const text = read?.problem
    ? MONEY_WORDS.stripeFeesProblem(read.problem)
    : read?.through
      ? MONEY_WORDS.stripeFeesRead(formatDate(read.through, { time: true, timeZone: zone }))
      : MONEY_WORDS.stripeFeesNotRead;
  return (
    <div
      className="flex items-start gap-2 rounded-[10px] bg-card-2 px-3 py-2.5 text-[13px]"
      data-testid="bills-stripe"
    >
      {read?.problem ? (
        <CircleAlert className="mt-0.5 h-4 w-4 flex-none text-warning-text" aria-hidden />
      ) : (
        <RefreshCw className="mt-0.5 h-4 w-4 flex-none text-text-3" aria-hidden />
      )}
      <p>
        <span className="font-medium">{MONEY_WORDS.stripeFeesTitle}. </span>
        <span className="text-text-2">{text}</span>
      </p>
    </div>
  );
}

export function PlatformBills({
  bills,
  zone,
  onChanged,
}: {
  bills: Bills | null;
  zone: string;
  onChanged: () => void;
}) {
  /** The service being set: a row, `new` for Add another bill, or none. */
  const [setting, setSetting] = useState<Service | 'new' | null>(null);
  const [stopping, setStopping] = useState<Service | null>(null);
  const done = () => {
    setSetting(null);
    setStopping(null);
    onChanged();
  };
  return (
    <section className="flex flex-col gap-3" aria-labelledby="money-bills">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="max-w-3xl">
          <h2 id="money-bills" className="text-[17px] font-semibold">
            {MONEY_WORDS.billsTitle}
          </h2>
          <p className="text-[13px] text-text-3">{MONEY_WORDS.billsNote}</p>
        </div>
        {bills ? (
          <p className="font-mono text-[15px] font-semibold" data-testid="bills-total">
            {MONEY_WORDS.billsTotal(bills.monthlyCents)}
          </p>
        ) : null}
      </div>
      <Card className="min-w-0 p-4">
        {bills ? (
          <>
            <ul className="divide-y divide-border">
              {bills.services.map((s) => (
                <ServiceRow
                  key={s.service}
                  s={s}
                  zone={zone}
                  onSet={setSetting}
                  onStop={setStopping}
                />
              ))}
            </ul>
            <div className="mt-2 flex flex-col gap-3 border-t border-border pt-3">
              <div>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setSetting('new')}
                  data-testid="bill-add"
                >
                  <Plus className="h-4 w-4" aria-hidden />
                  {MONEY_WORDS.addBill}
                </Button>
              </div>
              <StripeLine read={bills.stripe} zone={zone} />
            </div>
          </>
        ) : (
          <div className="flex flex-col gap-3" aria-hidden>
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-12 animate-pulse rounded-[8px] bg-card-2" />
            ))}
          </div>
        )}
      </Card>
      {setting ? (
        <SetBillDialog
          s={setting === 'new' ? null : setting}
          zone={zone}
          onClose={() => setSetting(null)}
          onSaved={done}
        />
      ) : null}
      {stopping ? (
        <StopBillDialog s={stopping} zone={zone} onClose={() => setStopping(null)} onSaved={done} />
      ) : null}
    </section>
  );
}
