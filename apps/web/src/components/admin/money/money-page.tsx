'use client';

/**
 * Admin → Money (20261027039800): HandsFreeOS's own books, for staff admins.
 *
 * - **The dates** are the person's own days, in their browser's time zone: Today to All time, or any two dates.
 * - **Money in, costs and profit** for those dates, with what each is made of and a chart of them by day (by month
 *   past three months).
 * - **What businesses used** from their balances against what it cost us, and what each provider cost.
 * - **Right now:** plans and add-ons paying, in a trial or behind, what comes in each month, and what's sitting on
 *   businesses' balances.
 * - **What's left with each provider**, and when it runs out (provider-balances.tsx).
 * - **Platform bills**: what HandsFreeOS pays to run, typed in or read, and Stripe's fees as read (platform-bills.tsx).
 *   Both are taken out of the profit.
 * - **The money log** (money-log.tsx).
 *
 * Every number is worked out once in core (`platform.money`, money/admin-money.ts); this page only lays it out.
 */
import {
  formatDateOnly,
  money,
  MONEY_RANGE_WORDS,
  MONEY_RANGES,
  MONEY_WORDS,
  moneyDayRange,
  moneyRange,
  moneyRangeDays,
  moneyToday,
  timeZoneOr,
  type MoneyRange,
} from '@hfos/core';
import { ChevronRight } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Segmented } from '@/components/ui/segmented';
import { apiBrowser, errorMessage, unwrap } from '@/lib/api/client';
import type { Ok } from '@/lib/api/types';
import { cn } from '@/lib/utils';
import { MoneyChart, MoneyChartLegend, MoneyChartTable } from './money-chart';
import { MoneyLog } from './money-log';
import { PlatformBills, type Bills } from './platform-bills';
import { ProviderBalances, type Balances } from './provider-balances';

type Books = Ok<'/v1/queries/platform.money'>;
type RangePick = MoneyRange | 'custom';

/** The browser's own zone, as core's list names it; Chicago (where HandsFreeOS is run) for one it doesn't know. */
const browserZone = (): string => {
  try {
    return timeZoneOr(Intl.DateTimeFormat().resolvedOptions().timeZone, 'America/Chicago');
  } catch {
    return 'America/Chicago';
  }
};

function Tile({
  label,
  value,
  sub,
  tone,
  testId,
}: {
  label: string;
  value: string;
  sub?: ReactNode;
  tone?: 'loss';
  testId: string;
}) {
  return (
    <Card className="p-4" data-testid={testId}>
      <p className="text-[12px] font-medium uppercase tracking-wide text-text-3">{label}</p>
      <p
        className={cn(
          'mt-1 font-mono text-[28px] font-semibold leading-tight',
          tone === 'loss' && 'text-danger-text',
        )}
      >
        {value}
      </p>
      {sub ? <p className="mt-1 text-[13px] text-text-2">{sub}</p> : null}
    </Card>
  );
}

/** A line of a breakdown: a name, a note under it, and an amount. */
function Line({
  label,
  note,
  cents,
  testId,
}: {
  label: string;
  note?: string | null;
  cents: number;
  testId?: string;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-2" data-testid={testId}>
      <div className="min-w-0">
        <p className="text-[14px]">{label}</p>
        {note ? <p className="text-[12.5px] text-text-3">{note}</p> : null}
      </div>
      <span className="flex-none font-mono text-[14px]">{money(cents)}</span>
    </div>
  );
}

function Breakdowns({ books }: { books: Books }) {
  const { incoming, costs } = books;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card className="min-w-0 p-4">
        <h2 className="text-[15px] font-semibold">{MONEY_WORDS.moneyIn}</h2>
        <div className="mt-1 divide-y divide-border">
          <Line
            label={MONEY_WORDS.plans}
            note={MONEY_WORDS.payments(incoming.plans.count)}
            cents={incoming.plans.cents}
            testId="money-in-plans"
          />
          <div>
            <Line
              label={MONEY_WORDS.addons}
              note={MONEY_WORDS.payments(incoming.addons.count)}
              cents={incoming.addons.cents}
              testId="money-in-addons"
            />
            {books.addons.length ? (
              <ul className="-mt-1 mb-2 flex flex-col gap-0.5 pl-3 text-[12.5px] text-text-2">
                {books.addons.map((a) => (
                  <li key={a.addonId} className="flex justify-between gap-3">
                    <span className="truncate">
                      {a.name} · {MONEY_WORDS.payments(a.count)}
                    </span>
                    <span className="font-mono">{money(a.cents)}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          <Line
            label={MONEY_WORDS.topups}
            note={MONEY_WORDS.charges(incoming.topups.count)}
            cents={incoming.topups.cents}
            testId="money-in-topups"
          />
          <Line
            label={MONEY_WORDS.fees}
            note={MONEY_WORDS.charges(incoming.fees.count)}
            cents={incoming.fees.cents}
            testId="money-in-fees"
          />
          {books.refundsCents ? (
            <Line
              label={MONEY_WORDS.refundsLine}
              cents={-books.refundsCents}
              testId="money-in-refunds"
            />
          ) : null}
        </div>
      </Card>
      <Card className="min-w-0 p-4">
        <h2 className="text-[15px] font-semibold">{MONEY_WORDS.costs}</h2>
        <div className="mt-1 divide-y divide-border">
          <Line
            label={MONEY_WORDS.providers}
            note={MONEY_WORDS.providersNote}
            cents={costs.providersCents}
            testId="money-cost-providers"
          />
          <Line
            label={MONEY_WORDS.cardFees(books.cardFeesFrom)}
            note={MONEY_WORDS.cardFeesNote(books.cardFeesFrom)}
            cents={costs.cardFeesCents}
            testId="money-cost-cards"
          />
          <Line
            label={MONEY_WORDS.commissions}
            cents={costs.commissionsCents}
            testId="money-cost-commissions"
          />
          <div>
            <Line
              label={MONEY_WORDS.platform}
              note={books.platform.length ? MONEY_WORDS.platformNote : MONEY_WORDS.platformNone}
              cents={costs.platformCents}
              testId="money-cost-platform"
            />
            {books.platform.length ? (
              <ul className="-mt-1 mb-2 flex flex-col gap-0.5 pl-3 text-[12.5px] text-text-2">
                {books.platform.map((p) => (
                  <li key={p.service} className="flex justify-between gap-3">
                    <span className="truncate">
                      {p.name}
                      {p.read ? ` · ${MONEY_WORDS.platformRead}` : ''}
                    </span>
                    <span className="font-mono">{money(p.cents)}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </div>
      </Card>
    </div>
  );
}

function Usage({ books }: { books: Books }) {
  const { usage } = books;
  const credit = MONEY_WORDS.credit(books.credit);
  return (
    <Card className="min-w-0 p-4">
      <h2 className="text-[15px] font-semibold">{MONEY_WORDS.usageTitle}</h2>
      <div className="mt-3 grid grid-cols-3 gap-3">
        <div>
          <p className="text-[12px] text-text-3">{MONEY_WORDS.usageCharged}</p>
          <p className="font-mono text-[18px] font-semibold">{money(usage.chargedCents)}</p>
        </div>
        <div>
          <p className="text-[12px] text-text-3">{MONEY_WORDS.usageCost}</p>
          <p className="font-mono text-[18px] font-semibold">{money(usage.costCents)}</p>
        </div>
        <div>
          <p className="text-[12px] text-text-3">{MONEY_WORDS.usageProfit}</p>
          <p className="font-mono text-[18px] font-semibold">
            {money(usage.chargedCents - usage.costCents)}
          </p>
        </div>
      </div>
      <p className="mt-3 text-[13px] text-text-2">{MONEY_WORDS.ownUse(usage.ownCostCents)}</p>
      {credit ? <p className="mt-1 text-[13px] text-text-2">{credit}</p> : null}
    </Card>
  );
}

function ProviderSpend({ books }: { books: Books }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <Card className="min-w-0 p-4">
      <h2 className="text-[15px] font-semibold">{MONEY_WORDS.spendTitle}</h2>
      <p className="text-[12.5px] text-text-3">{MONEY_WORDS.spendNote}</p>
      {books.providers.length === 0 ? (
        <p className="mt-3 text-[13px] text-text-3">{MONEY_WORDS.noSpend}</p>
      ) : (
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[340px] text-[13px]" data-testid="money-providers">
            <thead className="text-left text-[12px] uppercase tracking-wide text-text-3">
              <tr className="border-b border-border">
                <th className="py-2 pr-2 font-medium">{MONEY_WORDS.provider}</th>
                <th className="px-2 py-2 text-right font-medium">{MONEY_WORDS.cost}</th>
                <th className="px-2 py-2 text-right font-medium">{MONEY_WORDS.charged}</th>
                <th className="py-2 pl-2 text-right font-medium">{MONEY_WORDS.ourOwn}</th>
              </tr>
            </thead>
            <tbody>
              {books.providers.map((p) => {
                const on = open === p.provider;
                return (
                  <ProviderRows
                    key={p.provider}
                    p={p}
                    on={on}
                    toggle={() => setOpen(on ? null : p.provider)}
                  />
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function ProviderRows({
  p,
  on,
  toggle,
}: {
  p: Books['providers'][number];
  on: boolean;
  toggle: () => void;
}) {
  return (
    <>
      <tr className="border-b border-border" data-testid={`money-provider-${p.provider}`}>
        <td className="py-2 pr-2">
          <button
            type="button"
            onClick={toggle}
            aria-expanded={on}
            className="flex items-center gap-1 rounded-[5px] text-left font-medium focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
          >
            <ChevronRight
              className={cn(
                'h-4 w-4 flex-none text-text-3 transition-transform',
                on && 'rotate-90',
              )}
              aria-hidden
            />
            {p.name}
            <span className="ml-1 text-[12px] font-normal text-text-3">
              {MONEY_WORDS.uses(p.events)}
            </span>
          </button>
        </td>
        <td className="px-2 py-2 text-right font-mono">{money(p.costCents)}</td>
        <td className="px-2 py-2 text-right font-mono text-text-2">{money(p.chargedCents)}</td>
        <td className="py-2 pl-2 text-right font-mono text-text-2">{money(p.ownCostCents)}</td>
      </tr>
      {on
        ? p.uses.map((u) => (
            <tr
              key={u.label}
              className="border-b border-border bg-card-2/50 text-[12.5px] text-text-2"
            >
              <td className="py-1.5 pl-7 pr-2">
                {u.label} <span className="text-text-3">· {MONEY_WORDS.uses(u.events)}</span>
              </td>
              <td className="px-2 py-1.5 text-right font-mono">{money(u.costCents)}</td>
              <td className="px-2 py-1.5 text-right font-mono">{money(u.chargedCents)}</td>
              <td className="py-1.5 pl-2" />
            </tr>
          ))
        : null}
    </>
  );
}

function RightNow({ books }: { books: Books }) {
  const { plans, addons, monthlyCents, billsMonthlyCents, balances } = books.now;
  const stopping = MONEY_WORDS.stoppingPlans(plans.stopping.count);
  const row = (label: string, n: number, note: string | null, testId: string) => (
    <div className="flex items-baseline justify-between gap-3 py-2" data-testid={testId}>
      <div className="min-w-0">
        <p className="text-[14px]">{label}</p>
        {note ? <p className="text-[12.5px] text-text-3">{note}</p> : null}
      </div>
      <span className="flex-none font-mono text-[15px] font-semibold">
        {n.toLocaleString('en-US')}
      </span>
    </div>
  );
  return (
    <Card className="p-4">
      <h2 className="text-[15px] font-semibold">{MONEY_WORDS.nowTitle}</h2>
      <p className="text-[12.5px] text-text-3">{MONEY_WORDS.nowNote}</p>
      <div className="mt-2 grid gap-x-8 md:grid-cols-2">
        <div className="divide-y divide-border">
          {row(
            MONEY_WORDS.payingPlans,
            plans.paying.count,
            MONEY_WORDS.perMonth(plans.paying.monthlyCents),
            'money-now-paying',
          )}
          {row(
            MONEY_WORDS.trialPlans,
            plans.trial.count,
            MONEY_WORDS.afterTrial(plans.trial.monthlyCents),
            'money-now-trial',
          )}
          {row(
            MONEY_WORDS.pastDuePlans,
            plans.pastDue.count,
            MONEY_WORDS.perMonth(plans.pastDue.monthlyCents),
            'money-now-past-due',
          )}
          {row(MONEY_WORDS.freePlans, plans.free.count, stopping, 'money-now-free')}
        </div>
        <div className="divide-y divide-border">
          {row(
            MONEY_WORDS.payingAddons,
            addons.paying.count,
            MONEY_WORDS.perMonth(addons.paying.monthlyCents),
            'money-now-addons',
          )}
          {row(
            MONEY_WORDS.trialAddons,
            addons.trial.count,
            MONEY_WORDS.afterTrial(addons.trial.monthlyCents),
            'money-now-addon-trials',
          )}
          <Line
            label={MONEY_WORDS.held}
            note={MONEY_WORDS.heldNote(balances.held.count)}
            cents={balances.held.cents}
            testId="money-now-held"
          />
          <Line
            label={MONEY_WORDS.owed}
            note={MONEY_WORDS.owedNote(balances.owed.count)}
            cents={balances.owed.cents}
            testId="money-now-owed"
          />
        </div>
      </div>
      <div className="mt-3 flex flex-col divide-y divide-border rounded-[10px] bg-card-2 px-3">
        <div
          className="flex items-baseline justify-between gap-3 py-2.5"
          data-testid="money-now-monthly"
        >
          <div>
            <p className="text-[14px] font-medium">{MONEY_WORDS.monthly}</p>
            <p className="text-[12.5px] text-text-3">{MONEY_WORDS.monthlyNote}</p>
          </div>
          <span className="font-mono text-[18px] font-semibold">{money(monthlyCents)}</span>
        </div>
        <div
          className="flex items-baseline justify-between gap-3 py-2.5"
          data-testid="money-now-bills"
        >
          <div>
            <p className="text-[14px] font-medium">{MONEY_WORDS.billsMonthly}</p>
            <p className="text-[12.5px] text-text-3">{MONEY_WORDS.billsMonthlyNote}</p>
          </div>
          <span className="font-mono text-[18px] font-semibold">{money(billsMonthlyCents)}</span>
        </div>
        <div
          className="flex items-baseline justify-between gap-3 py-2.5"
          data-testid="money-now-left"
        >
          <div>
            <p className="text-[14px] font-medium">{MONEY_WORDS.leftMonthly}</p>
            <p className="text-[12.5px] text-text-3">{MONEY_WORDS.leftMonthlyNote}</p>
          </div>
          <span
            className={cn(
              'font-mono text-[18px] font-semibold',
              monthlyCents - billsMonthlyCents < 0 && 'text-danger-text',
            )}
          >
            {money(monthlyCents - billsMonthlyCents)}
          </span>
        </div>
      </div>
    </Card>
  );
}

export function MoneyPage() {
  /** The browser's time zone, known once on the client: nothing is read before it. */
  const [zone, setZone] = useState<string | null>(null);
  const [pick, setPick] = useState<RangePick>('30d');
  /** The custom dates as typed, and as last shown. */
  const [draft, setDraft] = useState({ fromDay: '', toDay: '' });
  const [custom, setCustom] = useState<{ fromDay: string; toDay: string } | null>(null);
  const [books, setBooks] = useState<Books | null>(null);
  const [balances, setBalances] = useState<Balances | null>(null);
  const [bills, setBills] = useState<Bills | null>(null);
  /** Bumped when a bill changes, so the books add it up again. */
  const [rev, setRev] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<'chart' | 'table'>('chart');
  const [loading, setLoading] = useState(true);

  useEffect(() => setZone(browserZone()), []);

  const range = useMemo(() => {
    if (!zone) return null;
    if (pick === 'custom') return custom ? moneyDayRange(custom.fromDay, custom.toDay, zone) : null;
    return moneyRange(pick, Date.now(), zone);
  }, [pick, custom, zone]);

  useEffect(() => {
    if (!range || !zone) return;
    let live = true;
    setLoading(true);
    setError(null);
    apiBrowser()
      .POST('/v1/queries/platform.money', { body: { from: range.from, to: range.to, zone } })
      .then(unwrap)
      .then((b) => live && setBooks(b))
      .catch((e: unknown) => live && setError(errorMessage(e)))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [range, zone, rev]);

  const loadBalances = useCallback(() => {
    if (!zone) return;
    apiBrowser()
      .POST('/v1/queries/platform.provider_balances', { body: { zone } })
      .then(unwrap)
      .then(setBalances)
      .catch((e: unknown) => setError(errorMessage(e)));
  }, [zone]);
  useEffect(() => loadBalances(), [loadBalances]);

  const loadBills = useCallback(() => {
    if (!zone) return;
    apiBrowser()
      .POST('/v1/queries/platform.bills', { body: { zone } })
      .then(unwrap)
      .then(setBills)
      .catch((e: unknown) => setError(errorMessage(e)));
  }, [zone]);
  useEffect(() => loadBills(), [loadBills]);

  const choose = (p: RangePick) => {
    if (p === 'custom' && !draft.fromDay && zone) {
      const days = pick === 'custom' ? null : moneyRangeDays(pick, Date.now(), zone);
      setDraft(
        days ?? { fromDay: moneyToday(Date.now(), zone), toDay: moneyToday(Date.now(), zone) },
      );
    }
    setPick(p);
  };

  const showCustom = (e: FormEvent) => {
    e.preventDefault();
    if (!draft.fromDay || !draft.toDay) return;
    setCustom({ ...draft });
  };

  const profit = books?.profitCents ?? 0;
  const rangeWords =
    pick === 'custom'
      ? custom
        ? `${formatDateOnly(custom.fromDay)} – ${formatDateOnly(custom.toDay)}`
        : MONEY_WORDS.custom
      : MONEY_RANGE_WORDS[pick];

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 pb-10" data-testid="admin-money">
      <div className="flex flex-col gap-3">
        <div>
          <h1 className="text-xl font-semibold md:text-2xl">{MONEY_WORDS.title}</h1>
          <p className="mt-1 max-w-3xl text-[13.5px] text-text-2">{MONEY_WORDS.intro}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="max-w-full overflow-x-auto">
            <Segmented<RangePick>
              value={pick}
              onChange={choose}
              ariaLabel={MONEY_WORDS.datesLabel}
              options={[
                ...MONEY_RANGES.map((r) => ({
                  value: r,
                  label: MONEY_RANGE_WORDS[r],
                  testId: `money-range-${r}`,
                })),
                {
                  value: 'custom' as const,
                  label: MONEY_WORDS.custom,
                  testId: 'money-range-custom',
                },
              ]}
            />
          </div>
          {pick === 'custom' ? (
            <form
              onSubmit={showCustom}
              className="flex flex-wrap items-center gap-2"
              data-testid="money-custom"
            >
              <label className="flex items-center gap-1.5 text-[13px] text-text-2">
                {MONEY_WORDS.from}
                <Input
                  type="date"
                  inputSize="sm"
                  className="w-[150px]"
                  value={draft.fromDay}
                  onChange={(e) => setDraft((d) => ({ ...d, fromDay: e.target.value }))}
                />
              </label>
              <label className="flex items-center gap-1.5 text-[13px] text-text-2">
                {MONEY_WORDS.to}
                <Input
                  type="date"
                  inputSize="sm"
                  className="w-[150px]"
                  value={draft.toDay}
                  onChange={(e) => setDraft((d) => ({ ...d, toDay: e.target.value }))}
                />
              </label>
              <Button type="submit" size="sm">
                {MONEY_WORDS.apply}
              </Button>
            </form>
          ) : null}
        </div>
      </div>

      {error ? (
        <p
          role="alert"
          className="rounded-[10px] bg-danger-soft px-3.5 py-3 text-[13px] text-danger-text"
        >
          {error}
        </p>
      ) : null}

      {books ? (
        <div
          className={cn('flex flex-col gap-5 transition-opacity', loading && 'opacity-60')}
          aria-busy={loading}
        >
          <div className="grid gap-3 sm:grid-cols-3 [&>*]:min-w-0">
            <Tile
              label={MONEY_WORDS.moneyIn}
              value={money(books.inCents)}
              sub={books.refundsCents ? MONEY_WORDS.refunds(books.refundsCents) : rangeWords}
              testId="money-tile-in"
            />
            <Tile
              label={MONEY_WORDS.costs}
              value={money(books.costCents)}
              sub={rangeWords}
              testId="money-tile-costs"
            />
            <Tile
              label={profit < 0 ? MONEY_WORDS.loss : MONEY_WORDS.profit}
              value={money(Math.abs(profit))}
              sub={`${MONEY_WORDS.afterFees} · ${MONEY_WORDS.margin(profit, books.inCents)}`}
              tone={profit < 0 ? 'loss' : undefined}
              testId="money-tile-profit"
            />
          </div>

          <Card className="p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-[15px] font-semibold">
                  {MONEY_WORDS.chartTitle(books.bucket)}
                </h2>
                <div className="mt-1">
                  <MoneyChartLegend />
                </div>
              </div>
              <Segmented
                value={view}
                onChange={setView}
                ariaLabel={MONEY_WORDS.chartTitle(books.bucket)}
                options={[
                  { value: 'chart', label: MONEY_WORDS.showChart, testId: 'money-show-chart' },
                  { value: 'table', label: MONEY_WORDS.showTable, testId: 'money-show-table' },
                ]}
              />
            </div>
            {view === 'chart' ? (
              <MoneyChart
                buckets={books.buckets}
                bucket={books.bucket}
                inCents={books.inCents}
                costCents={books.costCents}
              />
            ) : (
              <MoneyChartTable buckets={books.buckets} bucket={books.bucket} />
            )}
          </Card>

          <Breakdowns books={books} />
          <div className="grid gap-4 lg:grid-cols-2">
            <Usage books={books} />
            <ProviderSpend books={books} />
          </div>
          <RightNow books={books} />
        </div>
      ) : error ? null : (
        <div className="flex flex-col gap-3" aria-busy>
          <p className="sr-only">{MONEY_WORDS.loading}</p>
          <div className="grid gap-3 sm:grid-cols-3" aria-hidden>
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-[108px] animate-pulse rounded-card bg-card-2" />
            ))}
          </div>
          <div className="h-[300px] animate-pulse rounded-card bg-card-2" aria-hidden />
        </div>
      )}

      <ProviderBalances
        balances={balances}
        zone={zone ?? 'America/Chicago'}
        onChanged={loadBalances}
      />

      <PlatformBills
        bills={bills}
        zone={zone ?? 'America/Chicago'}
        onChanged={() => {
          loadBills();
          setRev((r) => r + 1);
        }}
      />

      {range && zone ? <MoneyLog from={range.from} to={range.to} zone={zone} /> : null}
    </div>
  );
}
