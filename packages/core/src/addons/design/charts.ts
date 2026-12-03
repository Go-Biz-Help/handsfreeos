/**
 * Design Studio's charts (docs/designstudio.md, "Charts").
 *
 * A chart is a few names and numbers drawn as columns, bars, a line, an area, a pie, a donut or a funnel, or one
 * number drawn as a bar, a ring or a row of dots that is part full. Every one is drawn here, by sums of our own:
 * `chartMarks` lays a chart out in its box as a list of plain marks (boxes, lines, slices, dots and words), and
 * whoever draws the page (./nodes.ts) puts each on with the engine's pen. The editor, a download, a PDF and the
 * worker's files all come from the one list, and so do the small pictures on the tiles (`chartTile`).
 *
 * A chart's kind is kept in saved drawings and said to the Assistant: never rename or reuse one, and add a new one
 * at the end. Pure and browser-safe. Nothing here reads the drawing's own shapes (./doc.ts reads this file).
 */
import { z } from 'zod';
import { contrastRatio } from '../../chat/origins';
import { mixColors } from '../../look/colour';

// ------------------------------------------------------------------------------------------------ what a chart is

export const CHART_KINDS = [
  'column',
  'bar',
  'line',
  'area',
  'pie',
  'donut',
  'funnel',
  'progress',
  'ring',
  'dots',
] as const;
export type ChartKind = (typeof CHART_KINDS)[number];
export const isChartKind = (said: unknown): said is ChartKind =>
  typeof said === 'string' && (CHART_KINDS as readonly string[]).includes(said);

/** What each is called on its tile, in Layers and to a screen reader. */
export const CHART_NAMES: Readonly<Record<ChartKind, string>> = {
  column: 'Column chart',
  bar: 'Bar chart',
  line: 'Line chart',
  area: 'Area chart',
  pie: 'Pie chart',
  donut: 'Donut chart',
  funnel: 'Funnel chart',
  progress: 'Progress bar',
  ring: 'Progress ring',
  dots: 'Progress dots',
};

/** What each is for, in a few words: said under the list, and to the Assistant. */
export const CHART_USES: Readonly<Record<ChartKind, string>> = {
  column: 'Compare a few numbers side by side',
  bar: 'Compare numbers with longer names',
  line: 'Show a number changing over time',
  area: 'Show a number changing over time, filled in',
  pie: 'Show the shares of a whole',
  donut: 'Show the shares of a whole, as a ring',
  funnel: 'Show how many are left at each step',
  progress: 'Show how far along one number is',
  ring: 'Show one number as part of a ring',
  dots: 'Show a count like 9 out of 10',
};

/** The kinds that show one number out of another, and not a list of them. */
export const isOneNumber = (kind: ChartKind): boolean =>
  kind === 'progress' || kind === 'ring' || kind === 'dots';

/** How many names and numbers a chart holds, how long a name is, and how big a number. */
export const CHART_POINTS_MOST = 12;
export const CHART_LABEL_MOST = 40;
export const CHART_NUMBER_MOST = 1_000_000_000_000;
/** How many dots a row of dots holds at most: more wouldn't read as a count. */
export const CHART_DOTS_MOST = 100;
/** How long what's written before and after a number may be: "$", "%", " jobs". */
export const CHART_UNIT_MOST = 6;

/** One name and its number. */
export const ChartPoint = z.object({
  label: z.string().trim().max(CHART_LABEL_MOST).default(''),
  value: z.number().min(-CHART_NUMBER_MOST).max(CHART_NUMBER_MOST),
});
export type ChartPoint = z.infer<typeof ChartPoint>;

/** What `chartMarks` needs to know of a chart: a chart on a page (./doc.ts) is one. */
export interface ChartSpec {
  readonly chart: ChartKind;
  readonly data: readonly ChartPoint[];
  /** What a one-number chart's number is out of. Left out: 100, shown as a percent; ten for dots. */
  readonly of?: number;
  /** Its main color. */
  readonly color: string;
  /** A color of its own for each column, bar, slice or step, from our set. Left out: the one color, or shades of it. */
  readonly many?: boolean;
  /** The color of its names and numbers, and of its faint lines. */
  readonly ink: string;
  /** Whether its names show, and its numbers. */
  readonly names: boolean;
  readonly numbers: boolean;
  /** Written before and after each number: "$" and "%". */
  readonly before?: string;
  readonly after?: string;
  /** Its words' size, as a multiple of what the chart would pick. Left out: 1. */
  readonly scale?: number;
}

/** What a new chart of each kind starts with: a few plain numbers to type over. */
export function chartStart(kind: ChartKind): { data: ChartPoint[]; of?: number } {
  switch (kind) {
    case 'column':
    case 'bar':
      return {
        data: [
          { label: 'Spring', value: 24 },
          { label: 'Summer', value: 38 },
          { label: 'Fall', value: 30 },
          { label: 'Winter', value: 16 },
        ],
      };
    case 'line':
    case 'area':
      return {
        data: [
          { label: 'Jan', value: 12 },
          { label: 'Feb', value: 18 },
          { label: 'Mar', value: 15 },
          { label: 'Apr', value: 24 },
          { label: 'May', value: 29 },
          { label: 'Jun', value: 35 },
        ],
      };
    case 'pie':
    case 'donut':
      return {
        data: [
          { label: 'Repairs', value: 45 },
          { label: 'Installs', value: 30 },
          { label: 'Checkups', value: 25 },
        ],
      };
    case 'funnel':
      return {
        data: [
          { label: 'Calls', value: 120 },
          { label: 'Quotes', value: 64 },
          { label: 'Jobs', value: 31 },
        ],
      };
    case 'progress':
    case 'ring':
      return { data: [{ label: 'Booked', value: 72 }] };
    case 'dots':
      return { data: [{ label: 'happy customers', value: 9 }], of: 10 };
  }
}

/**
 * A chart's names and numbers for another kind of chart. A list stays a list. A list made one number keeps its
 * first; one number made a list keeps it, as the first of the new kind's own starting list.
 */
export function chartDataFor(
  from: Pick<ChartSpec, 'chart' | 'data' | 'of'>,
  to: ChartKind,
): { data: ChartPoint[]; of: number | undefined } {
  const was = isOneNumber(from.chart);
  const will = isOneNumber(to);
  if (was === will) {
    // Dots count out of a small whole number; a bar and a ring are out of anything.
    const of =
      will && to === 'dots'
        ? Math.min(CHART_DOTS_MOST, Math.max(1, Math.round(from.of ?? 10)))
        : will && from.chart === 'dots'
          ? (from.of ?? 10)
          : from.of;
    return { data: from.data.map((p) => ({ ...p })), of: will ? of : undefined };
  }
  if (will) {
    const first = from.data[0] ?? { label: '', value: 0 };
    const of = chartStart(to).of;
    const value = Math.max(0, first.value);
    // Dots count whole things, and no more than they're out of.
    return {
      data: [{ ...first, value: to === 'dots' ? Math.min(of ?? 10, Math.round(value)) : value }],
      of,
    };
  }
  const [, ...rest] = chartStart(to).data;
  return { data: [{ ...(from.data[0] ?? { label: '', value: 0 }) }, ...rest], of: undefined };
}

// ------------------------------------------------------------------------------------------------ numbers

/** A number as it's written on a chart: commas in the thousands, and no more than two decimals. */
export function chartNumber(n: number, before = '', after = ''): string {
  const size = Math.abs(n);
  const kept = size >= 100 ? Math.round(size) : Math.round(size * 100) / 100;
  const [whole = '0', part] = String(kept).split('.');
  const commas = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${n < 0 && kept !== 0 ? '-' : ''}${before}${commas}${part ? `.${part}` : ''}${after}`;
}

/** What a one-number chart's number is out of. */
export const chartOf = (spec: Pick<ChartSpec, 'chart' | 'of'>): number =>
  spec.chart === 'dots'
    ? Math.min(CHART_DOTS_MOST, Math.max(1, Math.round(spec.of ?? 10)))
    : spec.of && spec.of > 0
      ? spec.of
      : 100;

/** How full a one-number chart is, from 0 to 1. */
export function chartShare(spec: Pick<ChartSpec, 'chart' | 'data' | 'of'>): number {
  const value = spec.data[0]?.value ?? 0;
  return Math.min(1, Math.max(0, value / chartOf(spec)));
}

/**
 * What a one-number chart says its number is. Out of 100 with nothing said, it's a percent: "72%". Out of anything
 * else it says both: "$7,200 of $10,000". Dots always say both: "9 of 10".
 */
export function chartOneNumber(
  spec: Pick<ChartSpec, 'chart' | 'data' | 'of' | 'before' | 'after'>,
): {
  number: string;
  of: string | null;
} {
  const value = spec.data[0]?.value ?? 0;
  if (spec.chart !== 'dots' && !spec.of)
    return { number: chartNumber(value, spec.before ?? '', spec.after ?? '%'), of: null };
  const of = chartOf(spec);
  const shown = spec.chart === 'dots' ? Math.min(of, Math.max(0, Math.round(value))) : value;
  return {
    number: chartNumber(shown, spec.before, spec.after),
    of: `of ${chartNumber(of, spec.before, spec.after)}`,
  };
}

/** A step that reads well on a ruler: 1, 2, 2.5 or 5, times ten to some power. */
function niceStep(rough: number): number {
  if (!(rough > 0)) return 1;
  const power = 10 ** Math.floor(Math.log10(rough));
  const lead = rough / power;
  return (lead <= 1 ? 1 : lead <= 2 ? 2 : lead <= 2.5 ? 2.5 : lead <= 5 ? 5 : 10) * power;
}

/**
 * The ruler a list of numbers is drawn against: from zero (or the lowest number, below zero) to a round number at or
 * above the highest, with the round numbers between where faint lines go.
 */
export function chartRuler(values: readonly number[]): {
  low: number;
  high: number;
  lines: number[];
} {
  const least = Math.min(0, ...values);
  const most = Math.max(0, ...values);
  const step = niceStep((most - least || 1) / 4);
  const low = Math.floor(least / step) * step;
  const high = Math.max(low + step, Math.ceil(most / step) * step);
  const lines: number[] = [];
  for (let at = low; at <= high + step / 1000; at += step) lines.push(Math.round(at * 1e6) / 1e6);
  return { low, high, lines };
}

// ------------------------------------------------------------------------------------------------ colors

const WHITE = '#ffffff';
const NIGHT = '#0d1321';

/**
 * Our set of colors for a chart with a color for each: the chart's own color first, then these, skipping any too
 * near it to tell apart. Picked to stay apart from each other on white and on a dark page.
 */
export const CHART_SET = [
  '#2d69d8',
  '#f08c00',
  '#12b886',
  '#e64980',
  '#7950f2',
  '#fab005',
  '#15aabf',
  '#fa5252',
  '#82c91e',
  '#868e96',
] as const;

const near = (a: string, b: string): boolean => contrastRatio(a, b) < 1.25 && hueGap(a, b) < 30;

function hueOf(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [
    number,
    number,
    number,
  ];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === min) return -1;
  const d = max - min;
  return max === r
    ? ((g - b) / d + (g < b ? 6 : 0)) * 60
    : max === g
      ? ((b - r) / d + 2) * 60
      : ((r - g) / d + 4) * 60;
}
function hueGap(a: string, b: string): number {
  const ha = hueOf(a);
  const hb = hueOf(b);
  if (ha < 0 || hb < 0) return ha === hb ? 0 : 180;
  const gap = Math.abs(ha - hb);
  return Math.min(gap, 360 - gap);
}

/**
 * The color of each column, bar, slice or step. With a color for each (`many`): the chart's own, then our set's.
 * Otherwise a pie, a donut and a funnel are shades of the one color, the color itself first, so neighbors can be told
 * apart; columns, bars, a line and an area are the one color throughout.
 */
export function chartColors(
  spec: Pick<ChartSpec, 'chart' | 'color' | 'many'>,
  n: number,
): string[] {
  const count = Math.max(1, n);
  if (spec.many) {
    const set = [spec.color, ...CHART_SET.filter((c) => !near(c, spec.color))];
    return Array.from({ length: count }, (_, i) => set[i % set.length]!);
  }
  if (spec.chart === 'pie' || spec.chart === 'donut' || spec.chart === 'funnel') {
    // The color itself first, then paler and paler; a color that's pale already goes deeper, so none is lost on white.
    const deeper = contrastRatio(spec.color, WHITE) < 1.8;
    const far = deeper ? Math.min(0.6, 0.24 + count * 0.06) : Math.min(0.72, 0.3 + count * 0.06);
    return Array.from({ length: count }, (_, i) =>
      i === 0 ? spec.color : mixColors(spec.color, deeper ? NIGHT : WHITE, (i / (count - 1)) * far),
    );
  }
  return Array.from({ length: count }, () => spec.color);
}

// ------------------------------------------------------------------------------------------------ marks

type Point = readonly [x: number, y: number];

/** One thing a chart is drawn with, in the chart's own box: its corner is 0, 0. */
export type ChartMark =
  | {
      readonly is: 'box';
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly height: number;
      readonly radius: number;
      readonly color: string;
      readonly alpha?: number;
    }
  /** A closed outline, filled. */
  | {
      readonly is: 'shape';
      readonly points: readonly Point[];
      readonly color: string;
      readonly alpha?: number;
    }
  /** An open line with round ends and corners. */
  | {
      readonly is: 'line';
      readonly points: readonly Point[];
      readonly thick: number;
      readonly color: string;
      readonly alpha?: number;
    }
  /** A slice of a pie, or of a ring when `inner` is above 0. Angles in radians, clockwise from three o'clock. */
  | {
      readonly is: 'slice';
      readonly cx: number;
      readonly cy: number;
      readonly r: number;
      readonly inner: number;
      readonly from: number;
      readonly to: number;
      readonly color: string;
      readonly alpha?: number;
    }
  /** Part of a circle's edge, drawn as a round-ended line. */
  | {
      readonly is: 'arc';
      readonly cx: number;
      readonly cy: number;
      readonly r: number;
      readonly from: number;
      readonly to: number;
      readonly thick: number;
      readonly color: string;
      readonly alpha?: number;
    }
  | {
      readonly is: 'dot';
      readonly cx: number;
      readonly cy: number;
      readonly r: number;
      readonly color: string;
      readonly alpha?: number;
    }
  /** A line of words: `x` is its left, middle or right by `align`, and `y` its top, middle or bottom by `base`. */
  | {
      readonly is: 'words';
      readonly text: string;
      readonly x: number;
      readonly y: number;
      readonly size: number;
      readonly bold: boolean;
      readonly align: 'left' | 'center' | 'right';
      readonly base: 'top' | 'middle' | 'bottom';
      readonly color: string;
      readonly alpha?: number;
    };

/** How wide a line of words is, at a size, regular or bold: asked of whoever draws, in the chart's own font. */
export type ChartMeasure = (text: string, size: number, bold: boolean) => number;

/** Near enough when nobody can measure: a tile's small picture has no words to fit. */
export const roughMeasure: ChartMeasure = (text, size, bold) =>
  text.length * size * (bold ? 0.6 : 0.55);

const clamp = (n: number, low: number, high: number): number => Math.min(high, Math.max(low, n));

/** Words cut to fit a width, with … where they were cut. '' when not even one letter fits. A table's cells use it too. */
export function fitted(
  text: string,
  size: number,
  bold: boolean,
  most: number,
  measure: ChartMeasure,
): string {
  if (!text || most <= 0) return '';
  if (measure(text, size, bold) <= most) return text;
  let low = 0;
  let high = text.length - 1;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (measure(`${text.slice(0, mid).trimEnd()}…`, size, bold) <= most) low = mid;
    else high = mid - 1;
  }
  return low > 0 ? `${text.slice(0, low).trimEnd()}…` : '';
}

interface Laid {
  readonly spec: ChartSpec;
  readonly width: number;
  readonly height: number;
  readonly measure: ChartMeasure;
  /** The size of its words, for this box. */
  readonly size: number;
  readonly marks: ChartMark[];
}

const FAINT = 0.14;
const TRACK = 0.18;

const words = (
  on: Laid,
  text: string,
  x: number,
  y: number,
  how: {
    size?: number;
    bold?: boolean;
    align?: 'left' | 'center' | 'right';
    base?: 'top' | 'middle' | 'bottom';
    color?: string;
    alpha?: number;
    most?: number;
  } = {},
): void => {
  const size = how.size ?? on.size;
  const bold = how.bold ?? false;
  const shown = how.most === undefined ? text : fitted(text, size, bold, how.most, on.measure);
  if (!shown) return;
  on.marks.push({
    is: 'words',
    text: shown,
    x,
    y,
    size,
    bold,
    align: how.align ?? 'center',
    base: how.base ?? 'middle',
    color: how.color ?? on.spec.ink,
    ...(how.alpha === undefined ? {} : { alpha: how.alpha }),
  });
};

const numberOf = (on: Laid, value: number): string =>
  chartNumber(value, on.spec.before, on.spec.after);

/**
 * The size at which the widest of some words fits a width: the chart's own, or smaller, down to seven tenths of it.
 * So five columns' names shrink a little before any is cut short.
 */
function sizeFor(on: Laid, texts: readonly string[], bold: boolean, most: number): number {
  const widest = Math.max(0, ...texts.map((t) => on.measure(t, on.size, bold)));
  return widest > most ? on.size * Math.max(0.7, most / widest) : on.size;
}

/** Columns standing on a line, or hanging under it for a number below zero. */
function columns(on: Laid): void {
  const { spec, width, height, size } = on;
  const n = spec.data.length;
  const values = spec.data.map((p) => p.value);
  const ruler = chartRuler(values);
  const below = ruler.low < 0;
  const top = spec.numbers ? size * 1.7 : size * 0.3;
  const bottom = height - (spec.names ? size * 1.9 : 0) - (below && spec.numbers ? size * 1.5 : 0);
  const tall = Math.max(1, bottom - top);
  const yOf = (v: number) => bottom - ((v - ruler.low) / (ruler.high - ruler.low)) * tall;
  const zero = yOf(0);
  const hair = Math.max(0.5, Math.min(width, height) * 0.003);
  for (const at of ruler.lines)
    if (at !== 0)
      on.marks.push({
        is: 'box',
        x: 0,
        y: yOf(at) - hair / 2,
        width,
        height: hair,
        radius: 0,
        color: spec.ink,
        alpha: FAINT,
      });
  const slot = width / n;
  const wide = slot * 0.64;
  const colors = chartColors(spec, n);
  const named = sizeFor(
    on,
    spec.data.map((p) => p.label),
    false,
    slot * 0.94,
  );
  const numbered = sizeFor(
    on,
    spec.data.map((p) => numberOf(on, p.value)),
    true,
    slot * 0.96,
  );
  spec.data.forEach((p, i) => {
    const x = slot * i + (slot - wide) / 2;
    const y = yOf(p.value);
    const from = Math.min(y, zero);
    const tallness = Math.abs(y - zero);
    if (tallness > 0)
      on.marks.push({
        is: 'box',
        x,
        y: from,
        width: wide,
        height: tallness,
        radius: Math.min(wide * 0.14, tallness / 2),
        color: colors[i]!,
      });
    const mid = slot * i + slot / 2;
    if (spec.numbers)
      words(on, numberOf(on, p.value), mid, p.value < 0 ? y + size * 0.35 : y - size * 0.35, {
        size: numbered,
        bold: true,
        base: p.value < 0 ? 'top' : 'bottom',
        most: slot * 0.96,
      });
    if (spec.names)
      words(on, p.label, mid, height, { size: named, base: 'bottom', most: slot * 0.94 });
  });
  on.marks.push({
    is: 'box',
    x: 0,
    y: zero - hair,
    width,
    height: hair * 2,
    radius: 0,
    color: spec.ink,
    alpha: 0.45,
  });
}

/** Bars running left to right, each with its name before it and its number after. */
function bars(on: Laid): void {
  const { spec, width, height, size, measure } = on;
  const n = spec.data.length;
  const values = spec.data.map((p) => p.value);
  const ruler = chartRuler(values);
  const gap = size * 0.6;
  const names = spec.names
    ? Math.min(width * 0.36, Math.max(0, ...spec.data.map((p) => measure(p.label, size, false))))
    : 0;
  const numbers = spec.numbers
    ? Math.max(0, ...values.map((v) => measure(numberOf(on, v), size, true)))
    : 0;
  const left = names ? names + gap : 0;
  const right = width - (numbers ? numbers + gap : 0);
  const long = Math.max(1, right - left);
  const xOf = (v: number) => left + ((v - ruler.low) / (ruler.high - ruler.low)) * long;
  const zero = xOf(0);
  const hair = Math.max(0.5, Math.min(width, height) * 0.003);
  for (const at of ruler.lines)
    if (at !== 0)
      on.marks.push({
        is: 'box',
        x: xOf(at) - hair / 2,
        y: 0,
        width: hair,
        height,
        radius: 0,
        color: spec.ink,
        alpha: FAINT,
      });
  const slot = height / n;
  const thick = slot * 0.64;
  const colors = chartColors(spec, n);
  spec.data.forEach((p, i) => {
    const y = slot * i + (slot - thick) / 2;
    const x = xOf(p.value);
    const from = Math.min(x, zero);
    const longness = Math.abs(x - zero);
    if (longness > 0)
      on.marks.push({
        is: 'box',
        x: from,
        y,
        width: longness,
        height: thick,
        radius: Math.min(thick * 0.14, longness / 2),
        color: colors[i]!,
      });
    const mid = slot * i + slot / 2;
    if (spec.names) words(on, p.label, names, mid, { align: 'right', most: names });
    if (spec.numbers)
      words(on, numberOf(on, p.value), Math.max(x, zero) + gap * 0.6, mid, {
        bold: true,
        align: 'left',
      });
  });
  on.marks.push({
    is: 'box',
    x: zero - hair,
    y: 0,
    width: hair * 2,
    height,
    radius: 0,
    color: spec.ink,
    alpha: 0.45,
  });
}

/** A line through a point for each number, with the room under it filled in for an area. */
function line(on: Laid, filled: boolean): void {
  const { spec, width, height, size } = on;
  const n = spec.data.length;
  const values = spec.data.map((p) => p.value);
  const ruler = chartRuler(values);
  const short = Math.min(width, height);
  const thick = clamp(short * 0.014, 1, 14);
  const dot = thick * 1.7;
  const top = spec.numbers ? size * 1.9 : dot + size * 0.2;
  const bottom = height - (spec.names ? size * 1.9 : dot);
  const tall = Math.max(1, bottom - top);
  const yOf = (v: number) => bottom - ((v - ruler.low) / (ruler.high - ruler.low)) * tall;
  const zero = yOf(0);
  const hair = Math.max(0.5, short * 0.003);
  for (const at of ruler.lines)
    on.marks.push({
      is: 'box',
      x: 0,
      y: yOf(at) - hair / 2,
      width,
      height: at === 0 ? hair * 2 : hair,
      radius: 0,
      color: spec.ink,
      alpha: at === 0 ? 0.45 : FAINT,
    });
  // One point sits in the middle; more are spread edge to edge, a little in so the end dots aren't cut.
  const slot = width / n;
  const xOf = (i: number) => (n === 1 ? width / 2 : slot / 2 + i * slot);
  const points = spec.data.map((p, i): Point => [xOf(i), yOf(p.value)]);
  if (filled && n > 1)
    on.marks.push({
      is: 'shape',
      points: [[xOf(0), zero], ...points, [xOf(n - 1), zero]],
      color: spec.color,
      alpha: 0.24,
    });
  if (n > 1) on.marks.push({ is: 'line', points, thick, color: spec.color });
  const colors = chartColors(spec, n);
  const named = sizeFor(
    on,
    spec.data.map((p) => p.label),
    false,
    slot * 0.94,
  );
  const numbered = sizeFor(
    on,
    spec.data.map((p) => numberOf(on, p.value)),
    true,
    slot * 1.1,
  );
  spec.data.forEach((p, i) => {
    const [x, y] = points[i]!;
    on.marks.push({ is: 'dot', cx: x, cy: y, r: dot, color: colors[i]! });
    if (spec.numbers)
      words(on, numberOf(on, p.value), x, y - dot - size * 0.3, {
        size: numbered,
        bold: true,
        base: 'bottom',
        most: slot * 1.1,
      });
    if (spec.names)
      words(on, p.label, x, height, { size: named, base: 'bottom', most: slot * 0.94 });
  });
}

/** A pie or a donut, with its names and shares listed beside it, or under it in a box that isn't wide. */
function pie(on: Laid, ring: boolean): void {
  const { spec, width, height, measure } = on;
  const data = spec.data.map((p) => ({ ...p, value: Math.max(0, p.value) }));
  const n = data.length;
  const total = data.reduce((sum, p) => sum + p.value, 0);
  const listed = spec.names || spec.numbers;
  const shareOf = (v: number) =>
    total > 0 ? `${chartNumber(Math.round((v / total) * 1000) / 10)}%` : '0%';
  const side = listed && width >= height * 1.3;
  // Its words: a row for each slice, as big as fits the room the list has.
  const row = 1.75;
  let size = on.size;
  let across = width;
  let down = height;
  if (listed) {
    if (side) {
      across = Math.min(height, width * 0.52);
      size = Math.min(size, height / (n * row));
    } else {
      size = Math.min(size, (height * 0.42) / (n * row));
      down = height - n * size * row - size * 0.8;
    }
  }
  const r = Math.max(1, Math.min(across, down) / 2);
  const cx = side ? r : width / 2;
  const cy = side ? height / 2 : r;
  const colors = chartColors(spec, n);
  if (!(total > 0)) {
    on.marks.push({
      is: 'slice',
      cx,
      cy,
      r,
      inner: ring ? r * 0.58 : 0,
      from: 0,
      to: Math.PI * 2,
      color: spec.color,
      alpha: TRACK,
    });
  } else {
    // A sliver of the page shows between slices, so two of one shade still read as two.
    const showing = data.filter((p) => p.value > 0).length;
    const pad = showing > 1 ? Math.min(0.02, (Math.PI * 2) / showing / 6) : 0;
    let at = -Math.PI / 2;
    data.forEach((p, i) => {
      const sweep = (p.value / total) * Math.PI * 2;
      if (sweep > pad * 2)
        on.marks.push({
          is: 'slice',
          cx,
          cy,
          r,
          inner: ring ? r * 0.58 : 0,
          from: at + pad,
          to: at + sweep - pad,
          color: colors[i]!,
        });
      at += sweep;
    });
  }
  if (!listed) return;
  // What a row of the list needs with its words at a size, and the room there is for it.
  const rowAt = (at: number) => {
    const numbers = spec.numbers
      ? Math.max(0, ...data.map((p) => measure(shareOf(p.value), at, true)))
      : 0;
    const names = spec.names ? Math.max(0, ...data.map((p) => measure(p.label, at, false))) : 0;
    return { names, fixed: at * 0.84 + at * 0.55 + (numbers && names ? at * 0.55 : 0) + numbers };
  };
  const roomAt = (at: number) => (side ? width - (r * 2 + at * 1.4) : width);
  // Names a little too long make the whole list smaller, down to seven tenths, before any is cut short.
  const first = rowAt(size);
  const wanted = first.fixed + first.names;
  if (wanted > roomAt(size)) size *= Math.max(0.7, roomAt(size) / wanted);
  const swatch = size * 0.42;
  const gap = size * 0.55;
  const { names, fixed } = rowAt(size);
  const room = roomAt(size);
  const named = Math.max(0, Math.min(names, room - fixed));
  const long = fixed + named;
  const left = side ? r * 2 + size * 1.4 : Math.max(0, (width - long) / 2);
  const top = side ? (height - n * size * row) / 2 : r * 2 + size * 0.8;
  data.forEach((p, i) => {
    const y = top + (i + 0.5) * size * row;
    on.marks.push({ is: 'dot', cx: left + swatch, cy: y, r: swatch, color: colors[i]! });
    let x = left + swatch * 2 + gap;
    if (spec.names) {
      words(on, p.label, x, y, { size, align: 'left', most: named });
      x += named + gap;
    }
    if (spec.numbers) words(on, shareOf(p.value), x, y, { size, bold: true, align: 'left' });
  });
}

/** Steps one under the other, each as wide as its number beside the biggest, narrowing to the next. */
function funnel(on: Laid): void {
  const { spec, width, height, size, measure } = on;
  const data = spec.data.map((p) => ({ ...p, value: Math.max(0, p.value) }));
  const n = data.length;
  const most = Math.max(0, ...data.map((p) => p.value)) || 1;
  const listed = spec.names || spec.numbers;
  const gap = size * 0.6;
  const numbers = spec.numbers
    ? Math.max(0, ...data.map((p) => measure(numberOf(on, p.value), size, true)))
    : 0;
  const names = spec.names ? Math.max(0, ...data.map((p) => measure(p.label, size, false))) : 0;
  const wanted = names + (names && numbers ? gap : 0) + numbers;
  const list = listed ? Math.min(width * 0.48, wanted + gap) : 0;
  const across = Math.max(1, width - list);
  const between = Math.min(height * 0.02, size * 0.3);
  const tall = (height - between * (n - 1)) / n;
  const wideOf = (v: number) => Math.max(0.08, v / most) * across;
  const colors = chartColors(spec, n);
  data.forEach((p, i) => {
    const y = i * (tall + between);
    const a = wideOf(p.value);
    // It narrows to the next step's width; the last keeps most of its own.
    const b = i + 1 < n ? Math.min(a, wideOf(data[i + 1]!.value)) : a * 0.78;
    const mid = across / 2;
    on.marks.push({
      is: 'shape',
      points: [
        [mid - a / 2, y],
        [mid + a / 2, y],
        [mid + b / 2, y + tall],
        [mid - b / 2, y + tall],
      ],
      color: colors[i]!,
    });
    if (!listed) return;
    let x = across + gap;
    const room = list - gap;
    if (spec.numbers) {
      words(on, numberOf(on, p.value), x, y + tall / 2, { bold: true, align: 'left', most: room });
      x += numbers + gap;
    }
    if (spec.names)
      words(on, p.label, x, y + tall / 2, {
        align: 'left',
        most: Math.max(0, room - (spec.numbers ? numbers + gap : 0)),
      });
  });
}

/** One number as a bar that's part full, its name and its number above it. */
function progress(on: Laid): void {
  const { spec, width, height } = on;
  const share = chartShare(spec);
  const said = chartOneNumber(spec);
  const label = spec.data[0]?.label ?? '';
  const worded = (spec.names && !!label) || spec.numbers;
  // The words sit over the bar and both grow with the box; a bar is never thicker than a fifth of its length, and
  // in a box taller than that needs, the two sit in its middle.
  const size = worded ? clamp(height * 0.3, 4, width * 0.12) * (spec.scale ?? 1) : 0;
  const over = worded ? size * 1.45 : 0;
  const thick = Math.max(
    Math.min(2, height),
    Math.min(height - over, height * 0.5 + (worded ? 0 : height), width * 0.2),
  );
  const y = Math.max(over, (height - over - thick) / 2 + over);
  on.marks.push({
    is: 'box',
    x: 0,
    y,
    width,
    height: thick,
    radius: thick / 2,
    color: spec.color,
    alpha: TRACK,
  });
  if (share > 0)
    on.marks.push({
      is: 'box',
      x: 0,
      y,
      width: Math.min(width, Math.max(thick, width * share)),
      height: thick,
      radius: thick / 2,
      color: spec.color,
    });
  if (!worded) return;
  const number = spec.numbers ? `${said.number}${said.of ? ` ${said.of}` : ''}` : '';
  const taken = number ? on.measure(number, size, true) + size * 0.6 : 0;
  const base = y - size * 0.45;
  if (spec.names)
    words(on, label, 0, base, { size, align: 'left', base: 'bottom', most: width - taken });
  if (number) words(on, number, width, base, { size, bold: true, align: 'right', base: 'bottom' });
}

/** One number as a ring that's part drawn, the number in its middle and its name under it. */
function ringOf(on: Laid): void {
  const { spec, width, height } = on;
  const share = chartShare(spec);
  const said = chartOneNumber(spec);
  const label = spec.data[0]?.label ?? '';
  const named = spec.names && !!label;
  const scale = spec.scale ?? 1;
  const name = named ? clamp(Math.min(width, height) * 0.09, 4, 400) * scale : 0;
  const side = Math.max(1, Math.min(width, height - (named ? name * 1.7 : 0)));
  const thick = side * 0.13;
  const r = side / 2 - thick / 2;
  const cx = width / 2;
  const cy = side / 2;
  on.marks.push({
    is: 'arc',
    cx,
    cy,
    r,
    from: 0,
    to: Math.PI * 2,
    thick,
    color: spec.color,
    alpha: TRACK,
  });
  if (share > 0)
    on.marks.push({
      is: 'arc',
      cx,
      cy,
      r,
      from: -Math.PI / 2,
      to: -Math.PI / 2 + Math.PI * 2 * share,
      thick,
      color: spec.color,
    });
  if (spec.numbers) {
    const inside = (r - thick / 2) * 1.7;
    // As big as reads well, and no wider than the ring's own middle.
    let big = side * 0.24 * scale;
    const wide = on.measure(said.number, big, true);
    if (wide > inside) big *= inside / wide;
    words(on, said.number, cx, said.of ? cy - big * 0.18 : cy, { size: big, bold: true });
    if (said.of)
      words(on, said.of, cx, cy + big * 0.62, { size: big * 0.42, alpha: 0.75, most: inside });
  }
  if (named) words(on, label, cx, side + name * 0.5, { size: name, base: 'top', most: width });
}

/** One number as a count of dots, so many of them filled: "9 of 10". */
function dots(on: Laid): void {
  const { spec, width, height } = on;
  const of = chartOf(spec);
  const full = Math.min(of, Math.max(0, Math.round(spec.data[0]?.value ?? 0)));
  const said = chartOneNumber(spec);
  const label = spec.data[0]?.label ?? '';
  const worded = (spec.names && !!label) || spec.numbers;
  const across = Math.min(of, 10);
  const rows = Math.ceil(of / across);
  const size = worded ? clamp(Math.min(height * 0.2, width * 0.07), 4, 600) * (spec.scale ?? 1) : 0;
  const room = Math.max(1, height - (worded ? size * 1.8 : 0));
  const apart = 0.32;
  const d = Math.max(
    1,
    Math.min(width / (across + (across - 1) * apart), room / (rows + (rows - 1) * apart)),
  );
  const long = across * d + (across - 1) * d * apart;
  const tall = rows * d + (rows - 1) * d * apart;
  const left = (width - long) / 2;
  const top = (room - tall) / 2;
  for (let i = 0; i < of; i++) {
    const col = i % across;
    const row = Math.floor(i / across);
    on.marks.push({
      is: 'dot',
      cx: left + col * d * (1 + apart) + d / 2,
      cy: top + row * d * (1 + apart) + d / 2,
      r: d / 2,
      color: spec.color,
      ...(i < full ? {} : { alpha: TRACK }),
    });
  }
  if (!worded) return;
  const number = spec.numbers ? `${said.number} ${said.of ?? ''}`.trim() : '';
  const name = spec.names ? label : '';
  const gap = number && name ? size * 0.45 : 0;
  const numberWide = number ? on.measure(number, size, true) : 0;
  const shown = fitted(name, size, false, width - numberWide - gap, on.measure);
  const all = numberWide + (shown ? gap + on.measure(shown, size, false) : 0);
  const x = (width - all) / 2;
  const y = height;
  if (number) words(on, number, x, y, { size, bold: true, align: 'left', base: 'bottom' });
  if (shown) words(on, shown, x + numberWide + gap, y, { size, align: 'left', base: 'bottom' });
}

/** The size a chart's words are in a box, before its own scale: bigger in a bigger box, within reason. */
export const chartWordSize = (width: number, height: number): number =>
  clamp(Math.min(width, height * 1.4) * 0.05, 3, 400);

/**
 * A chart laid out in a box `width` by `height`, as the marks to draw, bottom to top. `measure` says how wide words
 * come out in the chart's font; left out, a rough guess stands in (a tile, which has no words).
 */
export function chartMarks(
  spec: ChartSpec,
  width: number,
  height: number,
  measure: ChartMeasure = roughMeasure,
): ChartMark[] {
  if (!(width > 0 && height > 0) || spec.data.length === 0) return [];
  const on: Laid = {
    spec,
    width,
    height,
    measure,
    size: chartWordSize(width, height) * (spec.scale ?? 1),
    marks: [],
  };
  switch (spec.chart) {
    case 'column':
      columns(on);
      break;
    case 'bar':
      bars(on);
      break;
    case 'line':
      line(on, false);
      break;
    case 'area':
      line(on, true);
      break;
    case 'pie':
      pie(on, false);
      break;
    case 'donut':
      pie(on, true);
      break;
    case 'funnel':
      funnel(on);
      break;
    case 'progress':
      progress(on);
      break;
    case 'ring':
      ringOf(on);
      break;
    case 'dots':
      dots(on);
      break;
  }
  return on.marks;
}

// ------------------------------------------------------------------------------------------------ a new one

/** How wide a new chart is for its height: a bar that's part full is long and low, a ring is square. */
export const CHART_ASPECTS: Readonly<Record<ChartKind, number>> = {
  column: 1.4,
  bar: 1.4,
  line: 1.6,
  area: 1.6,
  pie: 1.5,
  donut: 1.5,
  funnel: 1.3,
  progress: 5,
  ring: 0.85,
  dots: 4,
};

// ------------------------------------------------------------------------------------------------ tiles

const two = (n: number): string => String(Math.round(n * 100) / 100);

/** A point on a circle, for an SVG path. */
const onCircle = (cx: number, cy: number, r: number, angle: number): string =>
  `${two(cx + r * Math.cos(angle))} ${two(cy + r * Math.sin(angle))}`;

/** One mark as SVG. Words are left out: a tile is too small to read. */
function markSvg(m: ChartMark): string {
  const alpha = 'alpha' in m && m.alpha !== undefined ? ` opacity="${two(m.alpha)}"` : '';
  switch (m.is) {
    case 'box':
      return `<rect x="${two(m.x)}" y="${two(m.y)}" width="${two(m.width)}" height="${two(m.height)}" rx="${two(m.radius)}" fill="${m.color}"${alpha}/>`;
    case 'shape':
      return `<polygon points="${m.points.map(([x, y]) => `${two(x)},${two(y)}`).join(' ')}" fill="${m.color}"${alpha}/>`;
    case 'line':
      return `<polyline points="${m.points.map(([x, y]) => `${two(x)},${two(y)}`).join(' ')}" fill="none" stroke="${m.color}" stroke-width="${two(m.thick)}" stroke-linecap="round" stroke-linejoin="round"${alpha}/>`;
    case 'dot':
      return `<circle cx="${two(m.cx)}" cy="${two(m.cy)}" r="${two(m.r)}" fill="${m.color}"${alpha}/>`;
    case 'arc': {
      if (m.to - m.from >= Math.PI * 2 - 0.0001)
        return `<circle cx="${two(m.cx)}" cy="${two(m.cy)}" r="${two(m.r)}" fill="none" stroke="${m.color}" stroke-width="${two(m.thick)}"${alpha}/>`;
      const big = m.to - m.from > Math.PI ? 1 : 0;
      return `<path d="M${onCircle(m.cx, m.cy, m.r, m.from)} A${two(m.r)} ${two(m.r)} 0 ${big} 1 ${onCircle(m.cx, m.cy, m.r, m.to)}" fill="none" stroke="${m.color}" stroke-width="${two(m.thick)}" stroke-linecap="round"${alpha}/>`;
    }
    case 'slice': {
      const whole = m.to - m.from >= Math.PI * 2 - 0.0001;
      if (whole && m.inner <= 0)
        return `<circle cx="${two(m.cx)}" cy="${two(m.cy)}" r="${two(m.r)}" fill="${m.color}"${alpha}/>`;
      if (whole) {
        const mid = (m.r + m.inner) / 2;
        return `<circle cx="${two(m.cx)}" cy="${two(m.cy)}" r="${two(mid)}" fill="none" stroke="${m.color}" stroke-width="${two(m.r - m.inner)}"${alpha}/>`;
      }
      const big = m.to - m.from > Math.PI ? 1 : 0;
      const outer = `M${onCircle(m.cx, m.cy, m.r, m.from)} A${two(m.r)} ${two(m.r)} 0 ${big} 1 ${onCircle(m.cx, m.cy, m.r, m.to)}`;
      const back =
        m.inner > 0
          ? ` L${onCircle(m.cx, m.cy, m.inner, m.to)} A${two(m.inner)} ${two(m.inner)} 0 ${big} 0 ${onCircle(m.cx, m.cy, m.inner, m.from)} Z`
          : ` L${two(m.cx)} ${two(m.cy)} Z`;
      return `<path d="${outer}${back}" fill="${m.color}"${alpha}/>`;
    }
    case 'words':
      return '';
  }
}

/**
 * A chart's small picture for its tile, as an SVG: the chart it starts as, without its words, in the color given.
 * Drawn from the same marks as the page's.
 */
export function chartTile(kind: ChartKind, color: string, ink = '#1a1d23'): string {
  const width = 96;
  const height = kind === 'progress' ? 28 : kind === 'dots' ? 22 : 72;
  const start = chartStart(kind);
  const marks = chartMarks(
    { chart: kind, ...start, color, ink, names: false, numbers: false },
    width,
    height,
  );
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${marks.map(markSvg).join('')}</svg>`;
}

// ------------------------------------------------------------------------------------------------ typed in

/**
 * Names and numbers pasted from a spreadsheet or typed as lines: a name and a number to a line, with a tab, a comma
 * or a few spaces between ("Spring, 24"). A line that's only a number has no name. Lines with no number in them are
 * left out, and so is anything past the most a chart holds. Empty when nothing in it is a number.
 */
export function chartDataFromText(text: string): ChartPoint[] {
  const out: ChartPoint[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const cells = line.includes('\t') ? line.split('\t') : line.split(/,(?!\d{3}\b)|\s{2,}|;/);
    const last = (cells.length > 1 ? cells[cells.length - 1]! : line).trim();
    const value = typedNumber(last);
    if (value === null) continue;
    const label = cells.length > 1 ? cells.slice(0, -1).join(' ').trim() : '';
    out.push({ label: label.slice(0, CHART_LABEL_MOST), value });
    if (out.length >= CHART_POINTS_MOST) break;
  }
  return out;
}

/** A number as a person types one: "1,200", "$45", "72%", "-3.5". Null when it isn't one. */
export function typedNumber(typed: string): number | null {
  const bare = typed.replace(/[\s,$£€%]/g, '');
  if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(bare)) return null;
  const n = Number(bare);
  return Number.isFinite(n) && Math.abs(n) <= CHART_NUMBER_MOST ? n : null;
}
