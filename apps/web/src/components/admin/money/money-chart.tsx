'use client';

/**
 * Admin → Money's chart: money in rising above the line, costs hanging below it, one column a day (a month past 92
 * days). One axis, so a column's two bars compare straight away; the line between them is zero.
 *
 * Colours are `--chart-1` and `--chart-2` (globals.css), checked apart for colour blindness in both modes. Which bar
 * is which is said by the legend and by its side of the line too, never by colour alone, and the table view lists
 * every column for anyone who'd rather read numbers.
 */
import { formatDateOnly, money, MONEY_WORDS, type MoneyBucket } from '@hfos/core';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { cn } from '@/lib/utils';

const HEIGHT = 240;
const PAD = { top: 12, right: 8, bottom: 26, left: 64 };
/** How far a guide's label must be from the zero line's not to sit on it. */
const ROOM = 16;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A round number at or above `v`: 1, 2, 2.5 or 5 of a power of ten. */
function niceCeil(v: number): number {
  if (v <= 0) return 0;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

/** "Dec 2" for a day, "Dec" (or "Jan 2027" in another year) for a month. */
export function bucketLabel(key: string, bucket: 'day' | 'month', now = new Date()): string {
  if (bucket === 'day') return formatDateOnly(key, now);
  const [y, m] = key.split('-').map(Number);
  const name = MONTHS[(m ?? 1) - 1] ?? key;
  return y === now.getFullYear() ? name : `${name} ${y}`;
}

/** A bar with its far end rounded (4 px) and its end at the zero line square. */
function barPath(x: number, w: number, base: number, end: number): string {
  const h = Math.abs(end - base);
  if (h < 0.5) return '';
  const r = Math.min(4, w / 2, h);
  if (end < base) {
    // Rising: rounded at the top.
    return `M${x},${base}V${end + r}Q${x},${end} ${x + r},${end}H${x + w - r}Q${x + w},${end} ${x + w},${end + r}V${base}Z`;
  }
  return `M${x},${base}V${end - r}Q${x},${end} ${x + r},${end}H${x + w - r}Q${x + w},${end} ${x + w},${end - r}V${base}Z`;
}

export function MoneyChart({
  buckets,
  bucket,
  inCents,
  costCents,
}: {
  buckets: readonly MoneyBucket[];
  bucket: 'day' | 'month';
  inCents: number;
  costCents: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(720);
  const [active, setActive] = useState<number | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      if (e) setWidth(Math.max(280, Math.round(e.contentRect.width)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const n = buckets.length;
  const topMax = niceCeil(Math.max(0, ...buckets.map((b) => b.inCents)));
  const bottomMax = niceCeil(Math.max(0, ...buckets.map((b) => b.costCents)));
  const empty = n === 0 || (topMax === 0 && bottomMax === 0);
  const plotW = width - PAD.left - PAD.right;
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  // Each side gets room for its own tallest bar; with nothing on one side, it gets a sliver.
  const span = Math.max(1, topMax + bottomMax);
  const zero = PAD.top + plotH * (topMax === 0 ? 0.04 : bottomMax === 0 ? 0.96 : topMax / span);
  const up = (c: number) => zero - (topMax ? (c / topMax) * (zero - PAD.top - 1) : 0);
  const down = (c: number) =>
    zero + (bottomMax ? (c / bottomMax) * (PAD.top + plotH - zero - 1) : 0);
  const band = plotW / Math.max(1, n);
  const barW = Math.max(2, Math.min(28, band * 0.62));
  // A date under every few columns, at least 56 px apart.
  const every = Math.max(1, Math.ceil(56 / band));

  const move = (e: KeyboardEvent<SVGSVGElement>) => {
    if (!n) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const step = e.key === 'ArrowRight' ? 1 : -1;
      setActive((i) =>
        Math.min(n - 1, Math.max(0, i === null ? (step > 0 ? 0 : n - 1) : i + step)),
      );
    } else if (e.key === 'Escape') setActive(null);
  };

  const shown = active !== null ? buckets[active] : undefined;
  const tipLeft = active !== null ? PAD.left + band * (active + 0.5) : 0;

  return (
    <div ref={box} className="relative w-full" data-testid="money-chart">
      {empty ? (
        <p className="flex h-[120px] items-center justify-center text-[13px] text-text-3">
          {MONEY_WORDS.chartEmpty}
        </p>
      ) : (
        <svg
          width={width}
          height={HEIGHT}
          role="img"
          aria-label={MONEY_WORDS.chartLabel(inCents, costCents)}
          tabIndex={0}
          onKeyDown={move}
          onBlur={() => setActive(null)}
          onMouseLeave={() => setActive(null)}
          className="block rounded-[6px] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
        >
          {active !== null ? (
            // The column being read, picked out behind its bars.
            <rect
              x={PAD.left + band * active}
              y={PAD.top}
              width={band}
              height={plotH}
              className="fill-card-2"
            />
          ) : null}
          {/* Recessive guides: the top, the zero line and the bottom. */}
          {topMax > 0 ? (
            <>
              <line
                x1={PAD.left}
                x2={width - PAD.right}
                y1={PAD.top}
                y2={PAD.top}
                className="stroke-border"
                strokeDasharray="2 3"
              />
              {zero - PAD.top >= ROOM ? (
                <text
                  x={PAD.left - 8}
                  y={PAD.top + 4}
                  textAnchor="end"
                  className="fill-text-3 text-[11px]"
                >
                  {money(topMax)}
                </text>
              ) : null}
            </>
          ) : null}
          {bottomMax > 0 ? (
            <>
              <line
                x1={PAD.left}
                x2={width - PAD.right}
                y1={PAD.top + plotH}
                y2={PAD.top + plotH}
                className="stroke-border"
                strokeDasharray="2 3"
              />
              {PAD.top + plotH - zero >= ROOM ? (
                <text
                  x={PAD.left - 8}
                  y={PAD.top + plotH + 4}
                  textAnchor="end"
                  className="fill-text-3 text-[11px]"
                >
                  {`−${money(bottomMax)}`}
                </text>
              ) : null}
            </>
          ) : null}
          <text x={PAD.left - 8} y={zero + 4} textAnchor="end" className="fill-text-3 text-[11px]">
            $0
          </text>
          {buckets.map((b, i) => {
            const x = PAD.left + band * i + (band - barW) / 2;
            const on = active === i;
            return (
              <g key={b.key} opacity={active === null || on ? 1 : 0.45}>
                {b.inCents > 0 ? (
                  <path
                    d={barPath(x, barW, zero - 1, up(b.inCents))}
                    style={{ fill: 'var(--chart-1)' }}
                  />
                ) : null}
                {b.costCents > 0 ? (
                  <path
                    d={barPath(x, barW, zero + 1, down(b.costCents))}
                    style={{ fill: 'var(--chart-2)' }}
                  />
                ) : null}
              </g>
            );
          })}
          {buckets.map((b, i) =>
            i % every === 0 ? (
              <text
                key={b.key}
                x={PAD.left + band * (i + 0.5)}
                y={HEIGHT - 8}
                textAnchor="middle"
                className={cn('text-[11px]', active === i ? 'fill-text' : 'fill-text-3')}
              >
                {bucketLabel(b.key, bucket)}
              </text>
            ) : null,
          )}
          {/* Each column's whole height takes the pointer, so a thin bar is easy to land on. */}
          {buckets.map((b, i) => (
            <rect
              key={b.key}
              x={PAD.left + band * i}
              y={PAD.top}
              width={band}
              height={plotH}
              fill="transparent"
              onMouseEnter={() => setActive(i)}
            />
          ))}
          <line
            x1={PAD.left}
            x2={width - PAD.right}
            y1={zero}
            y2={zero}
            className="stroke-border-strong"
          />
        </svg>
      )}
      {shown ? (
        <div
          role="status"
          className={cn(
            'pointer-events-none absolute top-1 z-10 min-w-[168px] rounded-[10px] border border-border bg-card px-3 py-2 text-[12.5px] shadow-2',
          )}
          style={{
            left: Math.min(Math.max(tipLeft, 90), width - 90),
            transform: 'translateX(-50%)',
          }}
        >
          <p className="mb-1 font-medium text-text">{bucketLabel(shown.key, bucket)}</p>
          <TipRow color="var(--chart-1)" label={MONEY_WORDS.moneyIn} cents={shown.inCents} />
          <TipRow color="var(--chart-2)" label={MONEY_WORDS.costs} cents={shown.costCents} />
          <div className="mt-1 flex justify-between gap-4 border-t border-border pt-1 text-text">
            <span>
              {shown.inCents - shown.costCents < 0 ? MONEY_WORDS.loss : MONEY_WORDS.profit}
            </span>
            <span className="font-mono">{money(Math.abs(shown.inCents - shown.costCents))}</span>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function TipRow({ color, label, cents }: { color: string; label: string; cents: number }) {
  return (
    <div className="flex items-center justify-between gap-4 text-text-2">
      <span className="flex items-center gap-1.5">
        <span className="h-2 w-2 rounded-[2px]" style={{ background: color }} aria-hidden />
        {label}
      </span>
      <span className="font-mono text-text">{money(cents)}</span>
    </div>
  );
}

/** The legend: a swatch and a name for each bar, and which side of the line it's on. */
export function MoneyChartLegend() {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-text-2">
      <span className="flex items-center gap-1.5">
        <span
          className="h-2.5 w-2.5 rounded-[3px]"
          style={{ background: 'var(--chart-1)' }}
          aria-hidden
        />
        {MONEY_WORDS.legendIn}
      </span>
      <span className="flex items-center gap-1.5">
        <span
          className="h-2.5 w-2.5 rounded-[3px]"
          style={{ background: 'var(--chart-2)' }}
          aria-hidden
        />
        {MONEY_WORDS.legendCosts}
      </span>
    </div>
  );
}

/** The same columns as a table. */
export function MoneyChartTable({
  buckets,
  bucket,
}: {
  buckets: readonly MoneyBucket[];
  bucket: 'day' | 'month';
}) {
  return (
    <div className="max-h-[320px] overflow-auto">
      <table className="w-full text-[13px]">
        <thead className="sticky top-0 bg-card text-left text-[12px] font-medium uppercase tracking-wide text-text-3">
          <tr>
            <th className="py-1.5 pr-3 font-medium">
              {bucket === 'day' ? MONEY_WORDS.day : MONEY_WORDS.month}
            </th>
            <th className="py-1.5 pr-3 text-right font-medium">{MONEY_WORDS.moneyIn}</th>
            <th className="py-1.5 pr-3 text-right font-medium">{MONEY_WORDS.costs}</th>
            <th className="py-1.5 text-right font-medium">{MONEY_WORDS.profit}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {[...buckets].reverse().map((b) => (
            <tr key={b.key}>
              <td className="py-1.5 pr-3">{bucketLabel(b.key, bucket)}</td>
              <td className="py-1.5 pr-3 text-right font-mono">{money(b.inCents)}</td>
              <td className="py-1.5 pr-3 text-right font-mono">{money(b.costCents)}</td>
              <td className="py-1.5 text-right font-mono">{money(b.inCents - b.costCents)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
