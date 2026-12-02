'use client';

/**
 * Admin → Money → What's left with each provider: one card each, with what's left, what a day costs and the day it
 * runs out. Twilio, Deepgram and fal.ai are read by the worker every hour; Anthropic and OpenAI can't be asked, so
 * staff type in what their billing page says (Set the balance) and the card counts down from it by what we measure.
 *
 * Every number comes from `platform.provider_balances`, worked out once in core; this only lays it out.
 */
import { formatDate, formatDateOnly, money, MONEY_WORDS, parseBalanceAmount } from '@hfos/core';
import { AlertTriangle, CircleCheck, CircleSlash, ExternalLink, OctagonAlert } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { apiBrowser, errorMessage, unwrap } from '@/lib/api/client';
import type { Ok } from '@/lib/api/types';

export type Balances = Ok<'/v1/queries/platform.provider_balances'>;
type Balance = Balances['providers'][number];

function RunOutBadge({ b }: { b: Balance }) {
  const r = b.runOut;
  const on = (day: string | null) => (day ? formatDateOnly(day) : '');
  switch (r.state) {
    case 'out':
      return (
        <Badge variant="danger">
          <OctagonAlert className="h-3.5 w-3.5" aria-hidden />
          {MONEY_WORDS.out}
        </Badge>
      );
    case 'soon':
      return (
        <Badge variant="pending">
          <AlertTriangle className="h-3.5 w-3.5" aria-hidden />
          {MONEY_WORDS.fillUpBy(on(r.fillUpBy))}
        </Badge>
      );
    case 'ok':
      return (
        <Badge variant="ok">
          <CircleCheck className="h-3.5 w-3.5" aria-hidden />
          {MONEY_WORDS.fillUpBy(on(r.fillUpBy))}
        </Badge>
      );
    case 'no_use':
      return (
        <Badge variant="gray">
          <CircleSlash className="h-3.5 w-3.5" aria-hidden />
          {MONEY_WORDS.noUse}
        </Badge>
      );
    default:
      return <Badge variant="gray">{MONEY_WORDS.unknown}</Badge>;
  }
}

function BalanceCard({
  b,
  zone,
  onSet,
}: {
  b: Balance;
  zone: string;
  onSet: (b: Balance) => void;
}) {
  const latest = b.latest;
  return (
    <Card className="flex flex-col gap-3 p-4" data-testid={`balance-${b.provider}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="truncate text-[15px] font-semibold">{b.name}</h3>
          <p className="text-[12px] text-text-3">
            {b.readsHourly ? MONEY_WORDS.readsHourly : MONEY_WORDS.typeItIn}
          </p>
        </div>
        <RunOutBadge b={b} />
      </div>
      <div>
        <p className="text-[12px] font-medium uppercase tracking-wide text-text-3">
          {MONEY_WORDS.left}
        </p>
        <p
          className={
            b.leftCents !== null && b.leftCents <= 0
              ? 'font-mono text-2xl font-semibold text-danger-text'
              : 'font-mono text-2xl font-semibold'
          }
        >
          {b.leftCents === null ? '—' : money(b.leftCents)}
        </p>
        {b.runOut.runsOutOn && b.runOut.state !== 'out' ? (
          <p className="mt-0.5 text-[13px] text-text-2">
            {MONEY_WORDS.runsOut(formatDateOnly(b.runOut.runsOutOn))}
            {b.runOut.daysLeft !== null ? ` · ${MONEY_WORDS.daysLeft(b.runOut.daysLeft)}` : ''}
          </p>
        ) : null}
        {b.perDayCents !== null && b.perDayCents > 0 ? (
          <p className="mt-0.5 text-[12.5px] text-text-3">
            {MONEY_WORDS.perDay(b.perDayCents)}, {MONEY_WORDS.perDayFrom(b.perDayFromReadings)}
          </p>
        ) : null}
      </div>
      <div className="text-[12.5px] text-text-3">
        {latest ? (
          <>
            <p>
              {latest.source === 'read'
                ? MONEY_WORDS.readAt(formatDate(latest.at, { time: true, timeZone: zone }))
                : MONEY_WORDS.typedAt(
                    formatDate(latest.at, { time: true, timeZone: zone }),
                    latest.byName,
                  )}
            </p>
            {latest.source === 'typed' && b.usedSinceCents ? (
              <p>{MONEY_WORDS.usedSince(b.usedSinceCents)}</p>
            ) : null}
            {latest.note ? <p className="italic">“{latest.note}”</p> : null}
          </>
        ) : (
          <p>{b.readsHourly ? MONEY_WORDS.neverRead : MONEY_WORDS.neverTyped}</p>
        )}
      </div>
      <div className="mt-auto flex flex-wrap gap-2 pt-1">
        <Button
          size="sm"
          variant="secondary"
          onClick={() => onSet(b)}
          data-testid={`balance-set-${b.provider}`}
        >
          {MONEY_WORDS.setBalance}
        </Button>
        <a
          href={b.billingUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex h-8 items-center gap-1.5 rounded-control px-2.5 text-[13px] text-text-2 hover:bg-card-2 hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
        >
          {MONEY_WORDS.openBilling}
          <ExternalLink className="h-3.5 w-3.5" aria-hidden />
        </a>
      </div>
    </Card>
  );
}

function SetBalanceDialog({
  b,
  onClose,
  onSaved,
}: {
  b: Balance;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const parsed = parseBalanceAmount(amount);
    if ('problem' in parsed) {
      setProblem(parsed.problem);
      return;
    }
    setProblem(null);
    setError(null);
    setBusy(true);
    try {
      unwrap(
        await apiBrowser().POST('/v1/commands/platform.provider_balance.set', {
          body: { provider: b.provider, balanceCents: parsed.cents, note: note.trim() },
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
        title={MONEY_WORDS.setBalanceTitle(b.name)}
        description={MONEY_WORDS.setBalanceHelp}
      >
        <form onSubmit={save} className="mt-4 flex flex-col gap-4" data-testid="balance-set-form">
          <Field
            label={MONEY_WORDS.amount}
            htmlFor="balance-amount"
            error={problem}
            hint={b.provider === 'twilio' ? MONEY_WORDS.underZeroHint : undefined}
          >
            <Input
              id="balance-amount"
              inputMode="decimal"
              autoComplete="off"
              placeholder="125.40"
              value={amount}
              invalid={!!problem}
              onChange={(e) => setAmount(e.target.value)}
              aria-describedby={problem ? 'balance-amount-error' : undefined}
            />
          </Field>
          <Field label={MONEY_WORDS.note} htmlFor="balance-note">
            <Input
              id="balance-note"
              maxLength={300}
              value={note}
              placeholder={MONEY_WORDS.notePlaceholder}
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
            <Button type="submit" disabled={busy} data-testid="balance-save">
              {MONEY_WORDS.save}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ProviderBalances({
  balances,
  zone,
  onChanged,
}: {
  balances: Balances | null;
  zone: string;
  onChanged: () => void;
}) {
  const [setting, setSetting] = useState<Balance | null>(null);
  return (
    <section className="flex flex-col gap-3" aria-labelledby="money-balances">
      <div>
        <h2 id="money-balances" className="text-[17px] font-semibold">
          {MONEY_WORDS.balancesTitle}
        </h2>
        <p className="text-[13px] text-text-3">{MONEY_WORDS.balancesNote}</p>
      </div>
      {balances ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {balances.providers.map((b) => (
            <BalanceCard key={b.provider} b={b} zone={zone} onSet={setSetting} />
          ))}
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-hidden>
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-[196px] animate-pulse rounded-card bg-card-2" />
          ))}
        </div>
      )}
      {setting ? (
        <SetBalanceDialog
          b={setting}
          onClose={() => setSetting(null)}
          onSaved={() => {
            setSetting(null);
            onChanged();
          }}
        />
      ) : null}
    </section>
  );
}
