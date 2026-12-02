'use client';

/**
 * Admin → Money → Money log: every money event in the page's dates, newest first. Payments (plans, add-ons, top-ups,
 * texting fees, affiliates' shares) by default; API use and free credit on their own, since those run to thousands
 * of rows a week. Show more pages on; Download CSV gets every row of the view, for a spreadsheet or the accountant.
 */
import {
  formatDate,
  money,
  MONEY_LOG_VIEW_WORDS,
  MONEY_WORDS,
  type MoneyLogView,
} from '@hfos/core';
import { Download } from 'lucide-react';
import Link from 'next/link';
import Papa from 'papaparse';
import { useEffect, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Segmented } from '@/components/ui/segmented';
import { apiBrowser, errorMessage, unwrap } from '@/lib/api/client';
import type { Ok } from '@/lib/api/types';
import { cn } from '@/lib/utils';

type Log = Ok<'/v1/queries/platform.money_log'>;
type Row = Log['rows'][number];

const VIEWS = Object.keys(MONEY_LOG_VIEW_WORDS) as MoneyLogView[];
const PAGE = 50;
/** Download CSV stops here: past it, pick fewer dates. */
const CSV_MOST_ROWS = 20_000;

const read = (body: {
  from: string;
  to: string;
  view: MoneyLogView;
  cursor?: string;
  limit: number;
}) => apiBrowser().POST('/v1/queries/platform.money_log', { body }).then(unwrap);

const dollars = (cents: number) => (cents / 100).toFixed(2);

function Amount({ cents, muted }: { cents: number; muted?: boolean }) {
  if (!cents) return <span className="text-text-3">—</span>;
  return (
    <span
      className={cn(
        'font-mono',
        muted ? 'text-text-2' : 'text-text',
        cents < 0 && 'text-danger-text',
      )}
    >
      {money(cents)}
    </span>
  );
}

export function MoneyLog({ from, to, zone }: { from: string; to: string; zone: string }) {
  const [view, setView] = useState<MoneyLogView>('payments');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    let live = true;
    setRows(null);
    setError(null);
    read({ from, to, view, limit: PAGE })
      .then((page) => {
        if (!live) return;
        setRows(page.rows);
        setNext(page.nextCursor);
      })
      .catch((e: unknown) => live && setError(errorMessage(e)));
    return () => {
      live = false;
    };
  }, [from, to, view]);

  const showMore = async () => {
    if (!next) return;
    setMore(true);
    try {
      const page = await read({ from, to, view, cursor: next, limit: PAGE });
      setRows((r) => [...(r ?? []), ...page.rows]);
      setNext(page.nextCursor);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setMore(false);
    }
  };

  const download = async () => {
    setDownloading(true);
    setError(null);
    try {
      const all: Row[] = [];
      let cursor: string | undefined;
      do {
        const page = await read({ from, to, view, cursor, limit: 200 });
        all.push(...page.rows);
        cursor = page.nextCursor ?? undefined;
      } while (cursor && all.length < CSV_MOST_ROWS);
      const csv = Papa.unparse({
        fields: ['When', 'Business', 'Our own', 'Kind', 'What', 'In', 'Charged', 'Cost'],
        data: all.map((r) => [
          formatDate(r.at, { time: true, timeZone: zone }),
          r.business || MONEY_WORDS.goneBusiness,
          r.own ? 'yes' : '',
          r.tag,
          r.what,
          dollars(r.inCents),
          dollars(r.chargedCents),
          dollars(r.costCents),
        ]),
      });
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `handsfreeos-money-${view}-${from.slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setDownloading(false);
    }
  };

  return (
    <section className="flex flex-col gap-3" aria-labelledby="money-log">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="money-log" className="text-[17px] font-semibold">
            {MONEY_WORDS.logTitle}
          </h2>
          <p className="text-[13px] text-text-3">{MONEY_WORDS.logNote}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="max-w-full overflow-x-auto">
            <Segmented
              value={view}
              onChange={setView}
              ariaLabel={MONEY_WORDS.logTitle}
              options={VIEWS.map((v) => ({
                value: v,
                label: MONEY_LOG_VIEW_WORDS[v],
                testId: `money-log-${v}`,
              }))}
            />
          </div>
          <Button
            size="sm"
            variant="secondary"
            onClick={download}
            disabled={downloading || !rows?.length}
            data-testid="money-log-csv"
          >
            <Download className="h-3.5 w-3.5" aria-hidden />
            {downloading ? MONEY_WORDS.downloading : MONEY_WORDS.download}
          </Button>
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
      <Card className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-[13px]" data-testid="money-log-table">
          <thead className="text-left text-[12px] uppercase tracking-wide text-text-3">
            <tr className="border-b border-border">
              <th className="px-4 py-2 font-medium">{MONEY_WORDS.logWhen}</th>
              <th className="px-2 py-2 font-medium">{MONEY_WORDS.logBusiness}</th>
              <th className="px-2 py-2 font-medium">{MONEY_WORDS.logWhat}</th>
              <th className="px-2 py-2 text-right font-medium">{MONEY_WORDS.logIn}</th>
              <th className="px-2 py-2 text-right font-medium">{MONEY_WORDS.logCharged}</th>
              <th className="px-4 py-2 text-right font-medium">{MONEY_WORDS.logCost}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows === null ? (
              [0, 1, 2, 3, 4].map((i) => (
                <tr key={i} aria-hidden>
                  <td colSpan={6} className="px-4 py-2.5">
                    <div className="h-4 animate-pulse rounded bg-card-2" />
                  </td>
                </tr>
              ))
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-text-3">
                  {MONEY_WORDS.logEmpty}
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={`${r.kind}-${r.id}`} data-testid="money-log-row">
                  <td className="whitespace-nowrap px-4 py-2 text-text-2">
                    {formatDate(r.at, { time: true, timeZone: zone })}
                  </td>
                  <td className="max-w-[200px] px-2 py-2">
                    <span className="flex min-w-0 items-center gap-1.5">
                      {!r.business ? (
                        <span className="truncate text-text-3">{MONEY_WORDS.goneBusiness}</span>
                      ) : r.workspaceId ? (
                        <Link
                          href={`/admin/businesses/${r.workspaceId}`}
                          className="truncate hover:underline"
                        >
                          {r.business}
                        </Link>
                      ) : (
                        <span className="truncate">{r.business}</span>
                      )}
                      {r.own ? <Badge className="flex-none">{MONEY_WORDS.ownTag}</Badge> : null}
                    </span>
                  </td>
                  <td className="px-2 py-2">
                    <span className="mr-2 inline-block rounded-[5px] bg-card-2 px-1.5 py-0.5 text-[11.5px] font-medium text-text-2">
                      {r.tag}
                    </span>
                    {r.what}
                  </td>
                  <td className="whitespace-nowrap px-2 py-2 text-right">
                    <Amount cents={r.inCents} />
                  </td>
                  <td className="whitespace-nowrap px-2 py-2 text-right">
                    <Amount cents={r.chargedCents} muted />
                  </td>
                  <td className="whitespace-nowrap px-4 py-2 text-right">
                    <Amount cents={r.costCents} muted />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </Card>
      {next ? (
        <div>
          <Button
            variant="secondary"
            size="sm"
            onClick={showMore}
            disabled={more}
            data-testid="money-log-more"
          >
            {MONEY_WORDS.logMore}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
