/**
 * Design Studio's part 15 (docs/designstudio.md, "Charts"), with no database: a few names and numbers drawn as a
 * chart. What's checked is what a person would notice: a chart stays inside its box at any shape, a bigger number is
 * a taller column, a long name is cut and never runs over its neighbor, a pie's slices make the whole circle, one
 * number fills the right share of a bar, a ring or a row of dots and says so in words, a new chart lands in the
 * middle of the page in the brand's color and font, it's drawn mark by mark by the page's one drawing code with its
 * words in its own font, and the Assistant can add one from the person's own numbers and change it.
 */
import { describe, expect, it } from 'vitest';
import { withBrand } from '../../src/addons/design/brand';
import {
  CHART_ASPECTS,
  CHART_DOTS_MOST,
  CHART_KINDS,
  CHART_NAMES,
  CHART_POINTS_MOST,
  CHART_SET,
  CHART_USES,
  chartColors,
  chartDataFor,
  chartDataFromText,
  chartMarks,
  chartNumber,
  chartOf,
  chartOneNumber,
  chartRuler,
  chartShare,
  chartStart,
  chartTile,
  chartWordSize,
  isChartKind,
  isOneNumber,
  typedNumber,
  type ChartKind,
  type ChartMark,
  type ChartMeasure,
  type ChartSpec,
} from '../../src/addons/design/charts';
import {
  blankDoc,
  ChartLayer as ChartLayerSchema,
  chartWeights,
  DesignDoc,
  fontsIn,
  layerName,
  wordsIn,
  type ChartLayer,
  type DesignLayer,
} from '../../src/addons/design/doc';
import { emailFromDesign } from '../../src/addons/design/email';
import {
  classOf,
  dressNode,
  makeNode,
  nodeBox,
  type DrawnNode,
  type NodeKit,
} from '../../src/addons/design/nodes';
import { resizedDoc } from '../../src/addons/design/resize';
import { DesignStep as DesignStepSchema, type DesignStep } from '../../src/addons/design/schemas';
import { DESIGN_SIZES, pageSizeOf } from '../../src/addons/design/sizes';
import {
  applySteps,
  outlineOf,
  StepRefused,
  type StepsContext,
} from '../../src/addons/design/steps';
import {
  chartSwapped,
  copyOfLayer,
  keepsShape,
  newChart,
  newGraphic,
  sizedTo,
  withLayer,
} from '../../src/addons/design/things';

const PAGE = pageSizeOf(DESIGN_SIZES.find((s) => s.key === 'square')!);
const BLUE = '#2d69d8';
const INK = '#1a1d23';

const chart = (kind: ChartKind, over: Partial<ChartLayer> = {}): ChartLayer => ({
  ...newChart(PAGE, kind, { color: BLUE, font: 'Inter' }),
  ...over,
});

const spec = (kind: ChartKind, over: Partial<ChartSpec> = {}): ChartSpec => ({
  chart: kind,
  ...chartStart(kind),
  color: BLUE,
  ink: INK,
  names: true,
  numbers: true,
  ...over,
});

/** Every letter half its size wide, a bold one a little more: enough to check what fits. */
const measure: ChartMeasure = (text, size, bold) => text.length * size * (bold ? 0.55 : 0.5);

type Of<K extends ChartMark['is']> = Extract<ChartMark, { is: K }>;
const only = <K extends ChartMark['is']>(marks: readonly ChartMark[], is: K): Of<K>[] =>
  marks.filter((m): m is Of<K> => m.is === is);
/** The solid ones: a faint line or a track is drawn part see-through. */
const solid = <M extends ChartMark>(marks: readonly M[]): M[] =>
  marks.filter((m) => m.alpha === undefined);

// ------------------------------------------------------------------------------------------------ the list

describe('the kinds of chart', () => {
  it('are these ten, by keys that drawings keep: never renamed, reused or removed', () => {
    expect(CHART_KINDS).toEqual([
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
    ]);
  });

  it('each has a name, what it’s for, numbers to start with, a shape and a small picture', () => {
    for (const kind of CHART_KINDS) {
      expect(CHART_NAMES[kind], kind).toMatch(/\S/);
      expect(CHART_USES[kind], kind).toMatch(/\S/);
      expect(CHART_ASPECTS[kind], kind).toBeGreaterThan(0);
      const start = chartStart(kind);
      expect(start.data.length, kind).toBe(isOneNumber(kind) ? 1 : start.data.length);
      expect(start.data.length, kind).toBeGreaterThan(0);
      const tile = chartTile(kind, BLUE);
      expect(tile, kind).toContain('<svg');
      // Its picture is the chart itself, with no words: a tile is too small to read.
      expect(tile, kind).toContain(BLUE);
      expect(tile, kind).not.toContain('<text');
    }
    expect(isChartKind('pie')).toBe(true);
    expect(isChartKind('radar')).toBe(false);
    expect(CHART_KINDS.filter(isOneNumber)).toEqual(['progress', 'ring', 'dots']);
  });
});

// ------------------------------------------------------------------------------------------------ numbers

describe('a chart’s numbers', () => {
  it('are written with commas, at most two decimals, and what goes before and after', () => {
    expect(chartNumber(1234567)).toBe('1,234,567');
    expect(chartNumber(12.345)).toBe('12.35');
    expect(chartNumber(1234.56)).toBe('1,235');
    expect(chartNumber(7200, '$')).toBe('$7,200');
    expect(chartNumber(72, '', '%')).toBe('72%');
    expect(chartNumber(-45, '$')).toBe('-$45');
    expect(chartNumber(-0.001)).toBe('0');
    expect(chartNumber(0)).toBe('0');
  });

  it('are drawn against a ruler from zero to a round number at or above the biggest', () => {
    expect(chartRuler([24, 38, 30, 16])).toEqual({ low: 0, high: 40, lines: [0, 10, 20, 30, 40] });
    expect(chartRuler([0.2, 0.7])).toMatchObject({ low: 0, high: 0.8 });
    // Below zero, the ruler starts at a round number at or under the lowest.
    const mixed = chartRuler([-12, 30]);
    expect(mixed.low).toBeLessThanOrEqual(-12);
    expect(mixed.high).toBeGreaterThanOrEqual(30);
    expect(mixed.lines).toContain(0);
    // All zeros, or one number, still make a ruler with room on it.
    expect(chartRuler([0, 0]).high).toBeGreaterThan(0);
    expect(chartRuler([5]).high).toBeGreaterThanOrEqual(5);
  });

  it('one number is out of 100 unless it says, and dots out of ten', () => {
    expect(chartOf({ chart: 'progress' })).toBe(100);
    expect(chartOf({ chart: 'ring', of: 10000 })).toBe(10000);
    expect(chartOf({ chart: 'dots' })).toBe(10);
    expect(chartOf({ chart: 'dots', of: 5 })).toBe(5);
    expect(chartOf({ chart: 'dots', of: 5000 })).toBe(CHART_DOTS_MOST);
    expect(chartShare({ chart: 'progress', data: [{ label: '', value: 72 }] })).toBeCloseTo(0.72);
    expect(
      chartShare({ chart: 'ring', data: [{ label: '', value: 7200 }], of: 10000 }),
    ).toBeCloseTo(0.72);
    // Never more than full, and never less than empty.
    expect(chartShare({ chart: 'progress', data: [{ label: '', value: 140 }] })).toBe(1);
    expect(chartShare({ chart: 'progress', data: [{ label: '', value: -3 }] })).toBe(0);
  });

  it('one number says a percent out of 100, and both numbers out of anything else', () => {
    const one = (value: number) => [{ label: 'Booked', value }];
    expect(chartOneNumber({ chart: 'progress', data: one(72) })).toEqual({
      number: '72%',
      of: null,
    });
    expect(chartOneNumber({ chart: 'ring', data: one(7200), of: 10000, before: '$' })).toEqual({
      number: '$7,200',
      of: 'of $10,000',
    });
    // A percent can be told to say something else after it.
    expect(chartOneNumber({ chart: 'ring', data: one(72), after: ' pts' }).number).toBe('72 pts');
    // Dots always count: whole ones, and no more than they're out of.
    expect(chartOneNumber({ chart: 'dots', data: one(9) })).toEqual({ number: '9', of: 'of 10' });
    expect(chartOneNumber({ chart: 'dots', data: one(14.6), of: 12 })).toEqual({
      number: '12',
      of: 'of 12',
    });
  });

  it('typed or pasted rows become names and numbers', () => {
    expect(chartDataFromText('Spring\t24\nSummer\t38\n')).toEqual([
      { label: 'Spring', value: 24 },
      { label: 'Summer', value: 38 },
    ]);
    expect(chartDataFromText('Repairs, $1,200\nInstalls, 45%\n\nJust words\n17')).toEqual([
      { label: 'Repairs', value: 1200 },
      { label: 'Installs', value: 45 },
      { label: '', value: 17 },
    ]);
    expect(chartDataFromText('New customers   31')).toEqual([
      { label: 'New customers', value: 31 },
    ]);
    expect(chartDataFromText('nothing here')).toEqual([]);
    // No more than a chart holds.
    const many = Array.from({ length: 30 }, (_, i) => `Row ${i + 1}\t${i}`).join('\n');
    expect(chartDataFromText(many)).toHaveLength(CHART_POINTS_MOST);
    expect(typedNumber('1,200')).toBe(1200);
    expect(typedNumber('-3.5')).toBe(-3.5);
    expect(typedNumber('$45')).toBe(45);
    expect(typedNumber('about 5')).toBeNull();
    expect(typedNumber('')).toBeNull();
  });
});

// ------------------------------------------------------------------------------------------------ colors

describe('a chart’s colors', () => {
  it('columns, bars and a line are the one color throughout', () => {
    expect(chartColors({ chart: 'column', color: BLUE }, 4)).toEqual([BLUE, BLUE, BLUE, BLUE]);
  });

  it('a pie, a donut and a funnel are shades of the one color: itself first, then paler and paler', () => {
    const light = (hex: string) =>
      [1, 3, 5].reduce((sum, i) => sum + parseInt(hex.slice(i, i + 2), 16), 0);
    for (const kind of ['pie', 'donut', 'funnel'] as const) {
      const shades = chartColors({ chart: kind, color: BLUE }, 5);
      expect(shades[0], kind).toBe(BLUE);
      expect(new Set(shades).size, kind).toBe(5);
      for (const c of shades) expect(c, kind).toMatch(/^#[0-9a-f]{6}$/);
      for (let i = 1; i < shades.length; i++)
        expect(light(shades[i]!), `${kind} ${i}`).toBeGreaterThan(light(shades[i - 1]!));
      // The palest is still a color, not the page.
      expect(shades[4], kind).not.toBe('#ffffff');
    }
    expect(chartColors({ chart: 'pie', color: BLUE }, 1)).toEqual([BLUE]);
    // A color that's pale already goes deeper instead, so no slice is lost on a white page.
    const pale = chartColors({ chart: 'pie', color: '#fff3bf' }, 4);
    expect(pale[0]).toBe('#fff3bf');
    for (let i = 1; i < pale.length; i++) expect(light(pale[i]!)).toBeLessThan(light(pale[i - 1]!));
  });

  it('a color for each starts with the chart’s own, then our set, skipping one too like it', () => {
    const each = chartColors({ chart: 'column', color: '#e2572b', many: true }, 4);
    expect(each[0]).toBe('#e2572b');
    expect(new Set(each).size).toBe(4);
    for (const c of each.slice(1)) expect(CHART_SET).toContain(c);
    // The set's own blue isn't offered twice.
    const blues = chartColors({ chart: 'pie', color: CHART_SET[0], many: true }, 3);
    expect(blues.filter((c) => c === CHART_SET[0])).toHaveLength(1);
    // More than the set holds goes round again.
    expect(chartColors({ chart: 'bar', color: BLUE, many: true }, 12)).toHaveLength(12);
  });
});

// ------------------------------------------------------------------------------------------------ laid out

/** How far a mark reaches, as a box. Words are read by where they're put and how wide they measure. */
function reach(m: ChartMark): { left: number; top: number; right: number; bottom: number } {
  if (m.is === 'box') return { left: m.x, top: m.y, right: m.x + m.width, bottom: m.y + m.height };
  if (m.is === 'shape' || m.is === 'line') {
    const pad = m.is === 'line' ? m.thick / 2 : 0;
    const xs = m.points.map((p) => p[0]);
    const ys = m.points.map((p) => p[1]);
    return {
      left: Math.min(...xs) - pad,
      top: Math.min(...ys) - pad,
      right: Math.max(...xs) + pad,
      bottom: Math.max(...ys) + pad,
    };
  }
  if (m.is === 'words') {
    const wide = measure(m.text, m.size, m.bold);
    const left = m.align === 'left' ? m.x : m.align === 'right' ? m.x - wide : m.x - wide / 2;
    const top = m.base === 'top' ? m.y : m.base === 'bottom' ? m.y - m.size : m.y - m.size / 2;
    return { left, top, right: left + wide, bottom: top + m.size };
  }
  const r = m.is === 'arc' ? m.r + m.thick / 2 : m.r;
  return { left: m.cx - r, top: m.cy - r, right: m.cx + r, bottom: m.cy + r };
}

describe('a chart laid out in its box', () => {
  const BOXES = [
    [600, 430],
    [300, 300],
    [900, 200],
    [220, 520],
    [48, 40],
  ] as const;

  it('every kind stays inside its box, wide, tall, square or tiny', () => {
    for (const kind of CHART_KINDS)
      for (const [width, height] of BOXES) {
        const marks = chartMarks(spec(kind), width, height, measure);
        expect(marks.length, `${kind} ${width}×${height}`).toBeGreaterThan(0);
        for (const m of marks) {
          const at = reach(m);
          const where = `${kind} ${width}×${height} ${m.is}${m.is === 'words' ? ` “${m.text}”` : ''}`;
          // A hair's give for a line's own thickness at the edge.
          expect(at.left, where).toBeGreaterThanOrEqual(-1.5);
          expect(at.top, where).toBeGreaterThanOrEqual(-1.5);
          expect(at.right, where).toBeLessThanOrEqual(width + 1.5);
          expect(at.bottom, where).toBeLessThanOrEqual(height + 1.5);
        }
      }
  });

  it('has nothing to draw with no room or no numbers, and never a number that isn’t one', () => {
    expect(chartMarks(spec('column'), 0, 100, measure)).toEqual([]);
    expect(chartMarks(spec('column', { data: [] }), 300, 200, measure)).toEqual([]);
    for (const kind of CHART_KINDS) {
      const zeros = spec(kind, { data: chartStart(kind).data.map((p) => ({ ...p, value: 0 })) });
      for (const m of chartMarks(zeros, 400, 300, measure))
        for (const v of Object.values(m))
          if (typeof v === 'number') expect(Number.isFinite(v), `${kind} ${m.is}`).toBe(true);
    }
  });

  it('with names and numbers hidden it draws no words at all', () => {
    for (const kind of CHART_KINDS) {
      const marks = chartMarks(spec(kind, { names: false, numbers: false }), 500, 360, measure);
      expect(only(marks, 'words'), kind).toEqual([]);
      expect(marks.length, kind).toBeGreaterThan(0);
    }
  });

  it('columns: one for each number, as tall as its number beside the ruler, each with its name under it', () => {
    const marks = chartMarks(spec('column'), 600, 430, measure);
    const cols = solid(only(marks, 'box'));
    expect(cols).toHaveLength(4);
    // Spring 24, Summer 38, Fall 30, Winter 16: heights in the same proportion, on one line.
    const [spring, summer, fall, winter] = cols as [Of<'box'>, Of<'box'>, Of<'box'>, Of<'box'>];
    expect(summer.height / spring.height).toBeCloseTo(38 / 24, 3);
    expect(fall.height / winter.height).toBeCloseTo(30 / 16, 3);
    const foot = spring.y + spring.height;
    for (const c of cols) expect(c.y + c.height).toBeCloseTo(foot);
    // Left to right in the order given, never touching.
    for (let i = 1; i < cols.length; i++)
      expect(cols[i]!.x).toBeGreaterThan(cols[i - 1]!.x + cols[i - 1]!.width);
    const said = only(marks, 'words').map((w) => w.text);
    expect(said).toEqual(
      expect.arrayContaining(['Spring', 'Summer', 'Fall', 'Winter', '24', '38', '30', '16']),
    );
    // A number is over its own column, and in bold.
    const n38 = only(marks, 'words').find((w) => w.text === '38')!;
    expect(n38.bold).toBe(true);
    expect(n38.x).toBeCloseTo(summer.x + summer.width / 2);
    expect(n38.y).toBeLessThan(summer.y);
  });

  it('columns: a number below zero hangs under the line, its number beneath it', () => {
    const marks = chartMarks(
      spec('column', {
        data: [
          { label: 'Up', value: 20 },
          { label: 'Down', value: -10 },
        ],
      }),
      400,
      300,
      measure,
    );
    const [up, down] = solid(only(marks, 'box')) as [Of<'box'>, Of<'box'>];
    expect(down.y).toBeCloseTo(up.y + up.height);
    expect(down.height / up.height).toBeCloseTo(0.5, 3);
    const n = only(marks, 'words').find((w) => w.text === '-10')!;
    expect(n.y).toBeGreaterThan(down.y + down.height);
  });

  it('a long name is cut short with … and never runs into its neighbor’s room', () => {
    const data = [
      { label: 'Kitchen and bathroom remodels', value: 12 },
      { label: 'Roofs', value: 8 },
      { label: 'Decks', value: 5 },
    ];
    const marks = chartMarks(spec('column', { data }), 360, 300, measure);
    const name = only(marks, 'words').find((w) => w.text.startsWith('Kitchen'))!;
    expect(name.text.endsWith('…')).toBe(true);
    expect(measure(name.text, name.size, false)).toBeLessThanOrEqual(360 / 3);
    expect(only(marks, 'words').some((w) => w.text === 'Roofs')).toBe(true);
  });

  it('names a little too long for their columns all shrink together before any is cut', () => {
    const data = ['Repairs', 'Installs', 'Checkups', 'Drains', 'Heaters'].map((label, i) => ({
      label,
      value: 48 - i * 9,
    }));
    for (const kind of ['column', 'line'] as const) {
      const marks = chartMarks(spec(kind, { data }), 480, 340, measure);
      const names = only(marks, 'words').filter((w) => !w.bold);
      // All five whole, at one size: smaller than the chart's own, and no less than seven tenths of it.
      expect(
        names.map((w) => w.text),
        kind,
      ).toEqual(data.map((p) => p.label));
      const own = chartWordSize(480, 340);
      expect(new Set(names.map((w) => w.size)).size, kind).toBe(1);
      expect(names[0]!.size, kind).toBeLessThan(own);
      expect(names[0]!.size, kind).toBeGreaterThanOrEqual(own * 0.7);
      for (const w of names) expect(measure(w.text, w.size, false)).toBeLessThanOrEqual(480 / 5);
      // Names that fit are left at the chart's own size.
      const short = chartMarks(spec(kind), 600, 430, measure);
      for (const w of only(short, 'words').filter((w) => !w.bold))
        expect(w.size, kind).toBe(chartWordSize(600, 430));
    }
  });

  it('a pie’s list shrinks a little, too, before a name in it is cut', () => {
    const data = ['Repairs', 'Installs', 'Checkups and tune-ups', 'Drains', 'Heaters'].map(
      (label, i) => ({ label, value: 48 - i * 9 }),
    );
    const listOf = (width: number, height: number) =>
      only(chartMarks(spec('pie', { data }), width, height, measure), 'words');
    // With room to spare its words are as big as five rows allow.
    const roomy = listOf(1200, 430);
    expect(roomy.filter((w) => !w.bold).map((w) => w.text)).toEqual(data.map((p) => p.label));
    // A little short of room, every word is smaller by the same share, and every name is still whole.
    const snug = listOf(700, 430);
    expect(snug.filter((w) => !w.bold).map((w) => w.text)).toEqual(data.map((p) => p.label));
    expect(new Set(snug.map((w) => w.size)).size).toBe(1);
    expect(snug[0]!.size).toBeLessThan(roomy[0]!.size);
    expect(snug[0]!.size).toBeGreaterThanOrEqual(roomy[0]!.size * 0.7);
    // Far too long, and the name is cut at the smaller size: the list never runs out of the box.
    const long = data.map((p, i) =>
      i === 2 ? { ...p, label: 'Checkups and tune-ups for every season' } : p,
    );
    const tight = only(chartMarks(spec('pie', { data: long }), 600, 430, measure), 'words');
    const cut = tight.find((w) => w.text.startsWith('Check'))!;
    expect(cut.text.endsWith('…')).toBe(true);
    expect(new Set(tight.map((w) => w.size)).size).toBe(1);
    for (const w of tight) expect(w.x + measure(w.text, w.size, w.bold)).toBeLessThanOrEqual(601);
  });

  it('bars: each runs from its name to its number, as long as its number beside the ruler', () => {
    const marks = chartMarks(spec('bar'), 600, 430, measure);
    const bars = solid(only(marks, 'box'));
    expect(bars).toHaveLength(4);
    const [spring, summer] = bars as [Of<'box'>, Of<'box'>];
    expect(summer.width / spring.width).toBeCloseTo(38 / 24, 3);
    expect(summer.x).toBeCloseTo(spring.x);
    expect(summer.y).toBeGreaterThan(spring.y + spring.height);
    const name = only(marks, 'words').find((w) => w.text === 'Summer')!;
    const number = only(marks, 'words').find((w) => w.text === '38')!;
    expect(name.align).toBe('right');
    expect(name.x).toBeLessThan(summer.x);
    expect(number.align).toBe('left');
    expect(number.x).toBeGreaterThan(summer.x + summer.width);
  });

  it('a line: one line through a dot for each number, higher for more; an area fills under it', () => {
    const marks = chartMarks(spec('line'), 640, 400, measure);
    const [path] = only(marks, 'line');
    expect(path!.points).toHaveLength(6);
    const dots = only(marks, 'dot');
    expect(dots).toHaveLength(6);
    // Jan 12 … Jun 35: the last is the highest on the page, and each is right of the one before.
    expect(dots[5]!.cy).toBeLessThan(dots[0]!.cy);
    for (let i = 1; i < dots.length; i++) expect(dots[i]!.cx).toBeGreaterThan(dots[i - 1]!.cx);
    expect(only(marks, 'shape')).toEqual([]);
    const area = chartMarks(spec('area'), 640, 400, measure);
    const [under] = only(area, 'shape');
    expect(under!.points).toHaveLength(8);
    expect(under!.alpha).toBeLessThan(1);
    // One number alone is a dot in the middle, with no line to draw.
    const one = chartMarks(
      spec('line', { data: [{ label: 'Only', value: 5 }] }),
      400,
      300,
      measure,
    );
    expect(only(one, 'line')).toEqual([]);
    expect(only(one, 'dot')[0]!.cx).toBeCloseTo(200);
  });

  it('a pie: its slices make the whole circle, each its share, with every name and its percent listed', () => {
    const marks = chartMarks(spec('pie'), 600, 400, measure);
    const slices = only(marks, 'slice');
    expect(slices).toHaveLength(3);
    const sweep = (s: Of<'slice'>) => s.to - s.from;
    const total = slices.reduce((sum, s) => sum + sweep(s), 0);
    // The whole way round, less the slivers left between them.
    expect(total).toBeGreaterThan(Math.PI * 2 * 0.97);
    expect(total).toBeLessThanOrEqual(Math.PI * 2);
    // Repairs 45, Installs 30, Checkups 25.
    expect(sweep(slices[0]!)).toBeGreaterThan(sweep(slices[1]!));
    expect(sweep(slices[1]!)).toBeGreaterThan(sweep(slices[2]!));
    // It starts at twelve o'clock and goes round clockwise.
    expect(slices[0]!.from).toBeCloseTo(-Math.PI / 2, 1);
    expect(slices.every((s) => s.inner === 0)).toBe(true);
    const said = only(marks, 'words').map((w) => w.text);
    expect(said).toEqual(
      expect.arrayContaining(['Repairs', '45%', 'Installs', '30%', 'Checkups', '25%']),
    );
    // A swatch of each slice's own color sits by its name.
    const swatches = only(marks, 'dot').map((d) => d.color);
    expect(swatches).toEqual(slices.map((s) => s.color));
  });

  it('a donut is a pie with its middle out; all zeros is a faint whole one, and a share below zero is none', () => {
    const donut = chartMarks(spec('donut'), 600, 400, measure);
    for (const s of only(donut, 'slice')) {
      expect(s.inner).toBeGreaterThan(0);
      expect(s.inner).toBeLessThan(s.r);
    }
    const none = chartMarks(
      spec('pie', {
        data: [
          { label: 'A', value: 0 },
          { label: 'B', value: 0 },
        ],
      }),
      400,
      300,
      measure,
    );
    const [track] = only(none, 'slice');
    expect(only(none, 'slice')).toHaveLength(1);
    expect(track!.to - track!.from).toBeCloseTo(Math.PI * 2);
    expect(track!.alpha).toBeLessThan(1);
    const minus = chartMarks(
      spec('pie', {
        data: [
          { label: 'A', value: 10 },
          { label: 'B', value: -5 },
        ],
      }),
      400,
      300,
      measure,
    );
    expect(only(minus, 'slice')).toHaveLength(1);
    expect(only(minus, 'words').map((w) => w.text)).toContain('100%');
  });

  it('a funnel: a step for each number, as wide as its number beside the biggest, narrowing down', () => {
    const marks = chartMarks(spec('funnel'), 520, 400, measure);
    const steps = only(marks, 'shape');
    expect(steps).toHaveLength(3);
    const topWide = (s: Of<'shape'>) => s.points[1]![0] - s.points[0]![0];
    const footWide = (s: Of<'shape'>) => s.points[2]![0] - s.points[3]![0];
    // Calls 120, Quotes 64, Jobs 31.
    expect(topWide(steps[1]!) / topWide(steps[0]!)).toBeCloseTo(64 / 120, 3);
    expect(topWide(steps[2]!) / topWide(steps[0]!)).toBeCloseTo(31 / 120, 3);
    // Each narrows to the width of the next, and they stack down the box.
    expect(footWide(steps[0]!)).toBeCloseTo(topWide(steps[1]!));
    expect(steps[1]!.points[0]![1]).toBeGreaterThan(steps[0]!.points[3]![1] - 0.001);
    const said = only(marks, 'words').map((w) => w.text);
    expect(said).toEqual(expect.arrayContaining(['Calls', '120', 'Quotes', '64', 'Jobs', '31']));
  });

  it('a progress bar: a faint track the whole way, filled as far as its share, with its name and number', () => {
    const marks = chartMarks(spec('progress'), 600, 120, measure);
    const [track, fill] = only(marks, 'box') as [Of<'box'>, Of<'box'>];
    expect(track.width).toBe(600);
    expect(track.alpha).toBeLessThan(1);
    expect(fill.alpha).toBeUndefined();
    expect(fill.width).toBeCloseTo(600 * 0.72);
    expect(fill.y).toBe(track.y);
    const said = only(marks, 'words');
    expect(said.map((w) => w.text)).toEqual(['Booked', '72%']);
    expect(said[0]!.align).toBe('left');
    expect(said[1]!.align).toBe('right');
    // Out of something said, it says both.
    const goal = chartMarks(
      spec('progress', { data: [{ label: 'Raised', value: 7200 }], of: 10000, before: '$' }),
      600,
      120,
      measure,
    );
    expect(only(goal, 'words').map((w) => w.text)).toContain('$7,200 of $10,000');
    // Nothing yet: only the track.
    const empty = chartMarks(
      spec('progress', { data: [{ label: '', value: 0 }] }),
      600,
      120,
      measure,
    );
    expect(only(empty, 'box')).toHaveLength(1);
  });

  it('a progress ring: a faint whole ring, drawn round as far as its share from twelve o’clock, its number inside', () => {
    const marks = chartMarks(spec('ring'), 300, 360, measure);
    const [track, fill] = only(marks, 'arc') as [Of<'arc'>, Of<'arc'>];
    expect(track.to - track.from).toBeCloseTo(Math.PI * 2);
    expect(fill.from).toBeCloseTo(-Math.PI / 2);
    expect(fill.to - fill.from).toBeCloseTo(Math.PI * 2 * 0.72);
    const number = only(marks, 'words').find((w) => w.text === '72%')!;
    expect(number.x).toBeCloseTo(fill.cx);
    expect(Math.abs(number.y - fill.cy)).toBeLessThan(fill.r * 0.3);
    // Its number never spills over the ring itself.
    const long = chartMarks(
      spec('ring', { data: [{ label: 'Raised', value: 1234567 }], of: 9999999, before: '$' }),
      300,
      360,
      measure,
    );
    const big = only(long, 'words').find((w) => w.text === '$1,234,567')!;
    expect(measure(big.text, big.size, true)).toBeLessThanOrEqual((track.r - track.thick / 2) * 2);
    expect(only(long, 'words').some((w) => w.text === 'of $9,999,999')).toBe(true);
  });

  it('progress dots: a dot for each it’s out of, so many of them full, in rows of ten', () => {
    const marks = chartMarks(spec('dots'), 600, 150, measure);
    const all = only(marks, 'dot');
    expect(all).toHaveLength(10);
    expect(solid(all)).toHaveLength(9);
    expect(only(marks, 'words').map((w) => w.text)).toEqual(['9 of 10', 'happy customers']);
    const many = chartMarks(
      spec('dots', { data: [{ label: 'sold', value: 17 }], of: 25 }),
      600,
      300,
      measure,
    );
    const dots = only(many, 'dot');
    expect(dots).toHaveLength(25);
    expect(solid(dots)).toHaveLength(17);
    expect(new Set(dots.map((d) => Math.round(d.cy))).size).toBe(3);
    // The full ones come first, in reading order.
    expect(dots.findIndex((d) => d.alpha !== undefined)).toBe(17);
  });

  it('bigger words when asked: twice the scale is twice the size', () => {
    const plain = only(chartMarks(spec('column'), 600, 430, measure), 'words')[0]!;
    const big = only(chartMarks(spec('column', { scale: 2 }), 600, 430, measure), 'words')[0]!;
    expect(big.size).toBeCloseTo(plain.size * 2);
  });

  it('what’s written before and after is on every number', () => {
    const said = only(
      chartMarks(spec('bar', { before: '$', after: 'k' }), 600, 430, measure),
      'words',
    ).map((w) => w.text);
    expect(said).toEqual(expect.arrayContaining(['$24k', '$38k', '$30k', '$16k']));
  });
});

// ------------------------------------------------------------------------------------------------ on a page

describe('a chart on a page', () => {
  it('a new one is in the middle, as wide for its height as its kind reads best, with numbers to type over', () => {
    for (const kind of CHART_KINDS) {
      const l = chart(kind);
      expect(ChartLayerSchema.safeParse(l).success, kind).toBe(true);
      expect(Math.abs(l.x + l.width / 2 - PAGE.width / 2), kind).toBeLessThanOrEqual(0.5);
      expect(l.width / l.height, kind).toBeCloseTo(CHART_ASPECTS[kind], 1);
      expect(l.width, kind).toBeLessThanOrEqual(PAGE.width * 0.63);
      expect(l.height, kind).toBeLessThanOrEqual(PAGE.height * 0.5 + 1);
      expect(l.data, kind).toEqual(chartStart(kind).data);
      expect(l, kind).toMatchObject({ color: BLUE, font: 'Inter', names: true, numbers: true });
    }
    expect(chart('dots').of).toBe(10);
    expect(chart('progress').of).toBeUndefined();
    // On a tall page it's no taller than half of it.
    const story = pageSizeOf(DESIGN_SIZES.find((s) => s.key === 'story')!);
    const ring = newChart(story, 'ring', { color: BLUE, font: 'Inter' });
    expect(ring.height).toBeLessThanOrEqual(story.height * 0.5 + 1);
  });

  it('given names and numbers, it starts with those and not ours', () => {
    const l = newChart(PAGE, 'column', {
      color: BLUE,
      font: 'Inter',
      data: [
        { label: 'Mon', value: 3 },
        { label: 'Tue', value: 7 },
      ],
    });
    expect(l.data.map((p) => p.label)).toEqual(['Mon', 'Tue']);
    const dots = newChart(PAGE, 'dots', {
      color: BLUE,
      font: 'Inter',
      data: [{ label: 'done', value: 3 }],
      of: 5,
    });
    expect(dots).toMatchObject({ of: 5, data: [{ label: 'done', value: 3 }] });
  });

  it('is kept in a drawing, named in Layers, found by its names, and asks for its font in two weights', () => {
    const l = chart('pie');
    const doc = withLayer(blankDoc(), l);
    expect(DesignDoc.safeParse(doc).success).toBe(true);
    expect(layerName(l)).toBe('Pie chart');
    expect(wordsIn(doc)).toEqual(['Repairs, Installs, Checkups']);
    expect(fontsIn(doc)).toEqual([
      { font: 'Inter', weight: 400, italic: false },
      { font: 'Inter', weight: 700, italic: false },
    ]);
    // Two charts in one font ask for it once.
    expect(fontsIn(withLayer(doc, chart('bar')))).toHaveLength(2);
    expect(chartWeights('Lato')).toEqual([400, 700]);
  });

  it('a drawing refuses a chart with no numbers, too many, or a one-number kind with a list', () => {
    const bad = (over: Partial<ChartLayer>, kind: ChartKind = 'column') =>
      ChartLayerSchema.safeParse(chart(kind, over)).success;
    expect(bad({ data: [] })).toBe(false);
    expect(bad({ data: Array.from({ length: 13 }, (_, i) => ({ label: `${i}`, value: i })) })).toBe(
      false,
    );
    expect(bad({ data: chartStart('column').data }, 'ring')).toBe(false);
    expect(bad({ of: 2.5 }, 'dots')).toBe(false);
    expect(bad({ of: 101 }, 'dots')).toBe(false);
    expect(bad({ of: 20 }, 'dots')).toBe(true);
    expect(bad({ of: 2.5 }, 'progress')).toBe(true);
    expect(bad({ font: 'not  a font!' })).toBe(false);
    expect(bad({ before: 'dollars' })).toBe(false);
    expect(bad({ scale: 3 })).toBe(false);
  });

  it('made another kind of much the same shape, it keeps its box and its names and numbers', () => {
    const l = chart('column', { x: 100, y: 200, width: 600, height: 430 });
    const next = chartSwapped(l, 'pie');
    expect(next).toMatchObject({ chart: 'pie', x: 100, y: 200, width: 600, height: 430 });
    expect(next.data).toEqual(l.data);
    expect(next.of).toBeUndefined();
    expect(ChartLayerSchema.safeParse({ ...l, ...next }).success).toBe(true);
  });

  it('made a long low bar, or a ring, it takes that shape about its middle and keeps its first number', () => {
    const l = chart('column', { x: 100, y: 200, width: 600, height: 430 });
    const bar = chartSwapped(l, 'progress');
    expect(bar.data).toEqual([{ label: 'Spring', value: 24 }]);
    expect(bar.width).toBe(600);
    expect(bar.height).toBe(120);
    // Its middle hasn't moved.
    expect(bar.x + bar.width / 2).toBeCloseTo(400);
    expect(bar.y + bar.height / 2).toBeCloseTo(415);
    const made = { ...l, ...bar } as ChartLayer;
    expect(ChartLayerSchema.safeParse(made).success).toBe(true);
    // And back to a list: its one number first, then the new kind's own to type over.
    const back = chartSwapped(made, 'bar');
    expect(back.data[0]).toEqual({ label: 'Spring', value: 24 });
    expect(back.data.length).toBeGreaterThan(1);
    expect(back.width / back.height).toBeCloseTo(CHART_ASPECTS.bar, 1);
    // A ring is no wider than the bar it was.
    const ring = chartSwapped(made, 'ring');
    expect(ring.width).toBeLessThanOrEqual(made.width);
    expect(ring.width / ring.height).toBeCloseTo(CHART_ASPECTS.ring, 1);
    // Turned a quarter, it still turns about its own middle.
    const turned = chart('column', { x: 400, y: 100, width: 600, height: 430, rotation: 90 });
    const low = chartSwapped(turned, 'progress');
    const middle = (c: { x: number; y: number; width: number; height: number }) => ({
      x: c.x - c.height / 2,
      y: c.y + c.width / 2,
    });
    expect(middle(low).x).toBeCloseTo(middle(turned).x);
    expect(middle(low).y).toBeCloseTo(middle(turned).y);
  });

  it('numbers carried between kinds: dots count whole things out of a small number', () => {
    expect(chartDataFor({ chart: 'progress', data: [{ label: 'x', value: 72 }] }, 'ring')).toEqual({
      data: [{ label: 'x', value: 72 }],
      of: undefined,
    });
    // A bar out of 2,000 made dots is out of no more than dots hold.
    expect(
      chartDataFor({ chart: 'progress', data: [{ label: 'x', value: 1500 }], of: 2000 }, 'dots').of,
    ).toBe(CHART_DOTS_MOST);
    // Dots made a bar keep what they were out of, said or not.
    expect(chartDataFor({ chart: 'dots', data: [{ label: 'x', value: 9 }] }, 'progress').of).toBe(
      10,
    );
    const dots = chartDataFor({ chart: 'column', data: [{ label: 'x', value: 37.6 }] }, 'dots');
    expect(dots).toEqual({ data: [{ label: 'x', value: 10 }], of: 10 });
    for (const from of CHART_KINDS)
      for (const to of CHART_KINDS) {
        const l = chart(from);
        const made = { ...l, ...chartSwapped(l, to) };
        expect(ChartLayerSchema.safeParse(made).success, `${from} → ${to}`).toBe(true);
      }
  });

  it('keeps its shape only once it’s told to, and a copy is a chart of its own', () => {
    const l = chart('column', { width: 600, height: 400 });
    expect(keepsShape(l)).toBe(false);
    expect(sizedTo(l, { width: 300 })).toEqual({ width: 300 });
    const kept = { ...l, lockRatio: true };
    expect(keepsShape(kept)).toBe(true);
    expect(sizedTo(kept, { width: 300 })).toEqual({ width: 300, height: 200 });
    const copy = copyOfLayer(l, PAGE) as ChartLayer;
    expect(copy.id).not.toBe(l.id);
    expect(copy).toMatchObject({ kind: 'chart', chart: 'column', data: l.data });
  });

  it('follows the brand kit’s color and font while it’s marked to', () => {
    const l = chart('bar', { colorFrom: 'brand', fontFrom: 'brand' });
    const doc = withBrand(
      withLayer(blankDoc(), l),
      { color: '#e2572b', font: 'Poppins', logo: null },
      PAGE,
    );
    expect(doc.pages[0]!.layers[0]).toMatchObject({ color: '#e2572b', font: 'Poppins' });
    // One with a color and a font of its own keeps them.
    const own = withBrand(
      withLayer(blankDoc(), chart('bar')),
      { color: '#e2572b', font: 'Poppins', logo: null },
      PAGE,
    );
    expect(own.pages[0]!.layers[0]).toMatchObject({ color: BLUE, font: 'Inter' });
  });

  it('a design made another size takes its charts with it, in step', () => {
    const l = chart('column', { x: 100, y: 100, width: 600, height: 400 });
    const story = pageSizeOf(DESIGN_SIZES.find((s) => s.key === 'story')!);
    const next = resizedDoc(withLayer(blankDoc(), l), PAGE, story).pages[0]!
      .layers[0] as ChartLayer;
    expect(next.kind).toBe('chart');
    expect(next.width / next.height).toBeCloseTo(1.5, 1);
    expect(next.x + next.width).toBeLessThanOrEqual(story.width);
    expect(next.data).toEqual(l.data);
  });
});

// ------------------------------------------------------------------------------------------------ drawing

interface Drawn {
  readonly what: 'fill' | 'line' | 'words';
  readonly color: unknown;
  readonly alpha: number;
  readonly text?: string;
  readonly font?: string;
  readonly at?: readonly [number, number];
  readonly thick?: number;
}

/** A pen that writes down what it's asked to fill, to draw and to write, in what color and font. */
class FakePen {
  readonly drawn: Drawn[] = [];
  readonly measured: { text: string; font: string }[] = [];
  globalAlpha = 1;
  private set: Record<string, unknown> = {};
  beginPath() {}
  closePath() {}
  moveTo() {}
  lineTo() {}
  arc() {}
  rect() {}
  setAttr(name: string, value: unknown) {
    if (name === 'globalAlpha') this.globalAlpha = Number(value);
    else this.set[name] = value;
  }
  fill() {
    this.drawn.push({ what: 'fill', color: this.set.fillStyle, alpha: this.globalAlpha });
  }
  stroke() {
    this.drawn.push({
      what: 'line',
      color: this.set.strokeStyle,
      alpha: this.globalAlpha,
      thick: Number(this.set.lineWidth),
    });
  }
  fillText(text: string, x: number, y: number) {
    this.drawn.push({
      what: 'words',
      color: this.set.fillStyle,
      alpha: this.globalAlpha,
      text,
      font: String(this.set.font),
      at: [x, y],
    });
  }
  measureText(text: string) {
    const font = String(this.set.font);
    this.measured.push({ text, font });
    const size = Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 10);
    return { width: text.length * size * 0.5 };
  }
  fillStrokeShape() {}
}

class FakeRect implements DrawnNode {
  readonly attrs: Record<string, unknown>;
  constructor(config: Record<string, unknown>) {
    this.attrs = { ...config };
  }
  setAttrs(attrs: Record<string, unknown>) {
    Object.assign(this.attrs, attrs);
  }
  getAttr(name: string) {
    return this.attrs[name];
  }
  getClassName() {
    return 'Rect';
  }
  private n(name: string) {
    return Number(this.attrs[name] ?? 0);
  }
  x = () => this.n('x');
  y = () => this.n('y');
  width = () => this.n('width');
  height = () => this.n('height');
  scaleX = () => 1;
  scaleY = () => 1;
  rotation = () => this.n('rotation');
  getAbsoluteScale = () => ({ x: 1, y: 1 });
}
const FAKE = { Rect: FakeRect } as unknown as NodeKit;
const none = {
  srcOf: () => '',
  have: () => undefined,
  load: () => Promise.reject(new Error('no pictures here')),
};

function dressed(l: ChartLayer): FakeRect {
  const node = makeNode(FAKE, l) as FakeRect;
  dressNode(node, l, none, () => undefined);
  return node;
}
function drawnBy(node: FakeRect, alpha = 1): FakePen {
  const pen = new FakePen();
  pen.globalAlpha = alpha;
  (node.attrs.sceneFunc as (pen: FakePen, shape: FakeRect) => void)(pen, node);
  return pen;
}

describe('how a chart is drawn', () => {
  it('is a box told how to draw itself, read by its box on the page and picked anywhere in it', () => {
    const l = chart('column', { x: 40, y: 60, width: 600, height: 430 });
    expect(classOf(l)).toBe('Rect');
    const node = dressed(l);
    expect(nodeBox(node)).toMatchObject({ x: 40, y: 60, width: 600, height: 430 });
    expect(typeof node.attrs.sceneFunc).toBe('function');
    expect(typeof node.attrs.hitFunc).toBe('function');
    expect(dressed({ ...l, rotation: 15 }).attrs.rotation).toBe(15);
  });

  it('every mark is put on with the pen: columns in its color, words in its ink and its own font', () => {
    const pen = drawnBy(dressed(chart('column', { width: 600, height: 430, font: 'Poppins' })));
    const fills = pen.drawn.filter((d) => d.what === 'fill');
    // Four columns, solid, in the chart's color; the faint lines and the foot line in its ink.
    expect(fills.filter((d) => d.color === BLUE && d.alpha === 1)).toHaveLength(4);
    expect(fills.some((d) => d.color === INK && d.alpha < 0.5)).toBe(true);
    const words = pen.drawn.filter((d) => d.what === 'words');
    expect(words.map((w) => w.text)).toEqual(
      expect.arrayContaining(['Spring', '24', 'Winter', '16']),
    );
    for (const w of words) {
      expect(w.color).toBe(INK);
      expect(w.font).toContain('"Poppins"');
    }
    // Names in its regular weight, numbers in its bold.
    expect(words.find((w) => w.text === 'Spring')!.font).toMatch(/^400 /);
    expect(words.find((w) => w.text === '24')!.font).toMatch(/^700 /);
  });

  it('its words are measured by the pen, in the font they’re drawn in, so a long name is cut to fit', () => {
    const data = [
      { label: 'Kitchen and bathroom remodels', value: 12 },
      { label: 'Roofs', value: 8 },
      { label: 'Decks', value: 5 },
    ];
    const pen = drawnBy(dressed(chart('column', { data, width: 360, height: 300 })));
    expect(pen.measured.length).toBeGreaterThan(0);
    for (const m of pen.measured) expect(m.font).toContain('"Inter"');
    const name = pen.drawn.find((d) => d.what === 'words' && d.text?.startsWith('Kitchen'))!;
    expect(name.text!.endsWith('…')).toBe(true);
  });

  it('a ring is two round lines, the track faint; and the pen is left as see-through as it came', () => {
    const pen = drawnBy(dressed(chart('ring')), 0.5);
    const lines = pen.drawn.filter((d) => d.what === 'line');
    expect(lines).toHaveLength(2);
    expect(lines[0]!.alpha).toBeLessThan(0.5 * 0.5);
    // What the page already faded stays faded: a solid mark is drawn at the pen's own strength.
    expect(lines[1]!.alpha).toBeCloseTo(0.5);
    expect(lines[0]!.thick).toBeCloseTo(lines[1]!.thick!);
    expect(pen.globalAlpha).toBe(0.5);
  });

  it('a see-through chart is set up to fade as one thing, so a bar never shows through a line', () => {
    const node = dressed(chart('line', { opacity: 0.5 }));
    expect(node.attrs.fill).toBe(BLUE);
    expect(node.attrs.stroke).toBe(BLUE);
    expect(Number(node.attrs.strokeWidth)).toBeGreaterThan(0);
    expect(Number(node.attrs.strokeWidth)).toBeLessThan(0.01);
    expect(node.attrs.opacity).toBe(0.5);
  });

  it('a chart made wider is laid out again for its new box', () => {
    const l = chart('progress', { width: 600, height: 120 });
    const node = dressed(l);
    const wide = (pen: FakePen) => pen.drawn.filter((d) => d.what === 'words').pop()!.at![0];
    expect(wide(drawnBy(node))).toBeCloseTo(600);
    dressNode(node, { ...l, width: 900 }, none, () => undefined);
    expect(wide(drawnBy(node))).toBeCloseTo(900);
  });

  it('a box with no chart to draw draws nothing, and doesn’t stop the page drawing', () => {
    const node = dressed(chart('pie'));
    node.setAttrs({ spec: undefined });
    expect(drawnBy(node).drawn).toEqual([]);
  });
});

describe('Make it an email', () => {
  it('keeps a chart as part of a picture: an email has no drawings of its own', () => {
    const l = { ...chart('column', { x: 100, y: 100, width: 600, height: 430 }), id: 'aaaaaaaa01' };
    const made = emailFromDesign({
      doc: { v: 1, pages: [{ id: 'pppppppp01', background: '#ffffff', layers: [l] }] },
      page: { width: 816, height: 1056 },
      boxes: { aaaaaaaa01: { x: 100, y: 100, width: 600, height: 430 } },
      workspaceId: '11111111-2222-4333-8444-555555555555',
    });
    expect(made.slices).toHaveLength(1);
  });
});

// ------------------------------------------------------------------------------------------------ the Assistant

describe('the Assistant’s steps', () => {
  const ctx = (): StepsContext => ({
    page: PAGE,
    kit: { color: '#e2572b', font: 'Poppins', logo: null },
    pictures: new Map(),
  });
  const step = (s: DesignStep): DesignStep => s;
  const thing = (doc: DesignDoc, id: string): DesignLayer =>
    doc.pages.flatMap((p) => p.layers).find((l) => l.id === id)!;
  const refused = (run: () => unknown): string => {
    try {
      run();
    } catch (err) {
      if (err instanceof StepRefused) return err.message;
      throw err;
    }
    throw new Error('not refused');
  };
  const WEEK = [
    { label: 'Mon', value: 3 },
    { label: 'Tue', value: 7 },
    { label: 'Wed', value: 5 },
  ];
  const withChart = (kind: ChartKind = 'column', over: Partial<ChartLayer> = {}) => {
    const l = chart(kind, over);
    return { l, doc: withLayer(blankDoc(), l) };
  };

  it('take a chart’s kind and its names and numbers, and the step’s own words name every kind', () => {
    const ok = (s: Record<string, unknown>) => DesignStepSchema.safeParse(s).success;
    expect(ok({ do: 'add_chart', chart: 'column', data: WEEK })).toBe(true);
    expect(ok({ do: 'add_chart', chart: 'ring', data: [{ value: 72 }], of: 100 })).toBe(true);
    expect(ok({ do: 'add_chart', chart: 'radar', data: WEEK })).toBe(false);
    expect(ok({ do: 'add_chart', chart: 'column', data: [{ label: 'x', value: 'lots' }] })).toBe(
      false,
    );
    expect(
      ok({
        do: 'add_chart',
        chart: 'column',
        data: Array.from({ length: 13 }, (_, i) => ({ label: `${i}`, value: i })),
      }),
    ).toBe(false);
    expect(ok({ do: 'change', thingId: 'x', before: 'dollars' })).toBe(false);
    expect(ok({ do: 'change', thingId: 'x', scale: 4 })).toBe(false);
    // Out of 0 takes it off again; below it is nothing.
    expect(ok({ do: 'change', thingId: 'x', of: 0 })).toBe(true);
    expect(ok({ do: 'change', thingId: 'x', of: -1 })).toBe(false);
    const said = DesignStepSchema.shape.chart.description ?? '';
    for (const kind of CHART_KINDS) expect(said, kind).toContain(kind);
    expect(DesignStepSchema.shape.do.description).toContain('add_chart');
    expect(DesignStepSchema.shape.data.description).toContain('never made up');
  });

  it('add one from the person’s numbers, in the brand’s color and font, and say what was added', () => {
    const done = applySteps(blankDoc(), ctx(), [
      step({ do: 'add_chart', chart: 'column', data: WEEK }),
    ]);
    const l = done.doc.pages[0]!.layers[0] as ChartLayer;
    expect(l).toMatchObject({
      kind: 'chart',
      chart: 'column',
      data: WEEK,
      color: '#e2572b',
      colorFrom: 'brand',
      font: 'Poppins',
      fontFrom: 'brand',
      names: true,
      numbers: true,
    });
    expect(done.said[0]).toBe('Add a column chart of 3 numbers');
    expect(done.added[0]).toMatchObject({ thingId: l.id, page: 1 });
    expect(DesignDoc.safeParse(done.doc).success).toBe(true);
  });

  it('add one number as a ring or a bar, and say the number it shows', () => {
    const ring = applySteps(blankDoc(), ctx(), [
      step({ do: 'add_chart', chart: 'ring', data: [{ label: 'Booked', value: 72 }] }),
    ]);
    expect(ring.said[0]).toBe('Add a progress ring: 72%');
    const bar = applySteps(blankDoc(), ctx(), [
      step({
        do: 'add_chart',
        chart: 'progress',
        data: [{ label: 'Raised', value: 7200 }],
        of: 10000,
        before: '$',
        color: '#111111',
        font: 'Inter',
        ink: 'white',
        x: 40,
        y: 50,
        width: 500,
      }),
    ]);
    expect(bar.said[0]).toBe('Add a progress bar: $7,200 of $10,000');
    const l = bar.doc.pages[0]!.layers[0] as ChartLayer;
    expect(l).toMatchObject({
      of: 10000,
      before: '$',
      color: '#111111',
      font: 'Inter',
      ink: '#ffffff',
      x: 40,
      y: 50,
      width: 500,
    });
    expect(l.colorFrom).toBeUndefined();
    expect(l.fontFrom).toBeUndefined();
    const dots = applySteps(blankDoc(), ctx(), [
      step({ do: 'add_chart', chart: 'dots', data: [{ label: 'happy', value: 4 }], of: 5 }),
    ]);
    expect(dots.said[0]).toBe('Add a progress dots: 4 of 5');
    expect(DesignDoc.safeParse(dots.doc).success).toBe(true);
  });

  it('never add one with made-up numbers: it says to give the kind and the names and numbers', () => {
    expect(refused(() => applySteps(blankDoc(), ctx(), [step({ do: 'add_chart' })]))).toContain(
      'Say which kind of chart',
    );
    const why = refused(() =>
      applySteps(blankDoc(), ctx(), [step({ do: 'add_chart', chart: 'pie' })]),
    );
    expect(why).toContain('names and numbers');
    expect(why).toContain('never added with made-up numbers');
    expect(
      refused(() =>
        applySteps(blankDoc(), ctx(), [step({ do: 'add_chart', chart: 'pie', data: [] })]),
      ),
    ).toContain('names and numbers');
  });

  it('say what’s wrong with one number given a list, a list given “of”, or dots out of too many', () => {
    expect(
      refused(() =>
        applySteps(blankDoc(), ctx(), [step({ do: 'add_chart', chart: 'ring', data: WEEK })]),
      ),
    ).toContain('A progress ring shows one number');
    expect(
      refused(() =>
        applySteps(blankDoc(), ctx(), [
          step({ do: 'add_chart', chart: 'column', data: WEEK, of: 10 }),
        ]),
      ),
    ).toContain('A column chart has nothing its numbers are out of');
    for (const of of [250, 7.5])
      expect(
        refused(() =>
          applySteps(blankDoc(), ctx(), [
            step({ do: 'add_chart', chart: 'dots', data: [{ label: '', value: 3 }], of }),
          ]),
        ),
        String(of),
      ).toContain('Progress dots count out of a whole number up to 100');
  });

  it('change its names and numbers, and what it shows', () => {
    const { l, doc } = withChart();
    const done = applySteps(doc, ctx(), [
      step({
        do: 'change',
        thingId: l.id,
        data: WEEK,
        numbers: false,
        before: '$',
        after: 'k',
        scale: 1.5,
      }),
    ]);
    expect(thing(done.doc, l.id)).toMatchObject({
      data: WEEK,
      numbers: false,
      names: true,
      before: '$',
      after: 'k',
      scale: 1.5,
    });
    expect(done.said[0]).toBe('Change “Column chart”: its names and numbers and what it shows');
    // "" takes off what's written before a number, and a scale of 1 is the chart's own.
    const off = applySteps(done.doc, ctx(), [
      step({ do: 'change', thingId: l.id, before: '', scale: 1 }),
    ]);
    const now = thing(off.doc, l.id) as ChartLayer;
    expect(now.before).toBeUndefined();
    expect(now.scale).toBeUndefined();
    expect(now.after).toBe('k');
  });

  it('change its colors and its font: only its main color and its font follow the brand kit', () => {
    const { l, doc } = withChart('pie');
    const done = applySteps(doc, ctx(), [
      step({
        do: 'change',
        thingId: l.id,
        color: 'brand',
        ink: 'white',
        many: true,
        font: 'heading',
      }),
    ]);
    const now = thing(done.doc, l.id) as ChartLayer;
    expect(now).toMatchObject({
      color: '#e2572b',
      colorFrom: 'brand',
      ink: '#ffffff',
      many: true,
      font: 'Poppins',
      fontFrom: 'heading',
    });
    expect(done.said[0]).toBe('Change “Pie chart”: its font, its color and its other colors');
    const one = applySteps(done.doc, ctx(), [step({ do: 'change', thingId: l.id, many: false })]);
    expect((thing(one.doc, l.id) as ChartLayer).many).toBeUndefined();
  });

  it('make it another kind: it keeps its numbers, and takes new ones said with it', () => {
    const { l, doc } = withChart('column');
    const pie = applySteps(doc, ctx(), [step({ do: 'change', thingId: l.id, chart: 'pie' })]);
    expect(thing(pie.doc, l.id)).toMatchObject({ chart: 'pie', data: l.data, width: l.width });
    expect(pie.said[0]).toBe('Change “Column chart”: the kind of chart it is');
    const ring = applySteps(doc, ctx(), [
      step({
        do: 'change',
        thingId: l.id,
        chart: 'ring',
        data: [{ label: 'Done', value: 40 }],
        of: 50,
      }),
    ]);
    const now = thing(ring.doc, l.id) as ChartLayer;
    expect(now).toMatchObject({ chart: 'ring', data: [{ label: 'Done', value: 40 }], of: 50 });
    expect(now.width / now.height).toBeCloseTo(CHART_ASPECTS.ring, 1);
    expect(DesignDoc.safeParse(ring.doc).success).toBe(true);
    // Left alone, a list made one number keeps its first.
    const first = applySteps(doc, ctx(), [
      step({ do: 'change', thingId: l.id, chart: 'progress' }),
    ]);
    expect((thing(first.doc, l.id) as ChartLayer).data).toEqual([{ label: 'Spring', value: 24 }]);
    // The same kind said again changes nothing, and says so.
    expect(
      refused(() =>
        applySteps(doc, ctx(), [step({ do: 'change', thingId: l.id, chart: 'column' })]),
      ),
    ).toContain('Say what to change');
  });

  it('out of 0 takes what it’s out of off again: a ring says a percent, and dots are out of ten', () => {
    const { l, doc } = withChart('ring');
    const goal = applySteps(doc, ctx(), [step({ do: 'change', thingId: l.id, of: 5000 })]);
    expect((thing(goal.doc, l.id) as ChartLayer).of).toBe(5000);
    const back = applySteps(goal.doc, ctx(), [step({ do: 'change', thingId: l.id, of: 0 })]);
    const ring = thing(back.doc, l.id) as ChartLayer;
    expect(ring.of).toBeUndefined();
    expect(chartOneNumber(ring)).toEqual({ number: '72%', of: null });
    expect(DesignDoc.safeParse(back.doc).success).toBe(true);
    // A new one that says 0 starts with none, and a list still has nothing to be out of.
    const added = applySteps(blankDoc(), ctx(), [
      step({ do: 'add_chart', chart: 'dots', data: [{ label: 'done', value: 4 }], of: 0 }),
    ]);
    const dots = added.doc.pages[0]!.layers[0] as ChartLayer;
    expect(dots.of).toBeUndefined();
    expect(chartOf(dots)).toBe(10);
    expect(DesignDoc.safeParse(added.doc).success).toBe(true);
    const column = withChart('column');
    expect(
      refused(() =>
        applySteps(column.doc, ctx(), [step({ do: 'change', thingId: column.l.id, of: 0 })]),
      ),
    ).toContain('A column chart has nothing its numbers are out of');
  });

  it('a change that would leave a chart it can’t draw is refused, and the drawing is as it was', () => {
    const { l, doc } = withChart('ring');
    expect(
      refused(() => applySteps(doc, ctx(), [step({ do: 'change', thingId: l.id, data: WEEK })])),
    ).toContain('A progress ring shows one number');
    expect(
      refused(() =>
        applySteps(doc, ctx(), [step({ do: 'change', thingId: l.id, chart: 'bar', of: 10 })]),
      ),
    ).toContain('A bar chart has nothing its numbers are out of');
    expect(
      refused(() =>
        applySteps(doc, ctx(), [step({ do: 'change', thingId: l.id, chart: 'dots', of: 400 })]),
      ),
    ).toContain('Progress dots count out of a whole number');
    const column = withChart('column');
    expect(
      refused(() =>
        applySteps(column.doc, ctx(), [step({ do: 'change', thingId: column.l.id, data: [] })]),
      ),
    ).toContain('names and numbers');
    expect(thing(doc, l.id)).toEqual(l);
  });

  it('resize it freely, or in step once it keeps its shape', () => {
    const { l, doc } = withChart('column', { width: 600, height: 400 });
    const free = applySteps(doc, ctx(), [step({ do: 'change', thingId: l.id, width: 300 })]);
    expect(thing(free.doc, l.id)).toMatchObject({ width: 300, height: 400 });
    const kept = applySteps(doc, ctx(), [
      step({ do: 'change', thingId: l.id, lockRatio: true, width: 300 }),
    ]);
    expect(thing(kept.doc, l.id)).toMatchObject({ width: 300, height: 200, lockRatio: true });
  });

  it('say so when a chart is asked for what it hasn’t got, or another thing for a chart’s parts', () => {
    const { l, doc } = withChart();
    const why = refused(() =>
      applySteps(doc, ctx(), [step({ do: 'change', thingId: l.id, text: 'Sales' })]),
    );
    expect(why).toContain('That’s a chart, so it has no words');
    expect(why).toContain('names and numbers (data)');
    expect(
      refused(() => applySteps(doc, ctx(), [step({ do: 'change', thingId: l.id, fill: 'red' })])),
    ).toContain('That’s a chart');
    const g = newGraphic(PAGE, 'ribbon', BLUE);
    const other = withLayer(blankDoc(), g);
    expect(
      refused(() => applySteps(other, ctx(), [step({ do: 'change', thingId: g.id, data: WEEK })])),
    ).toContain('names, numbers or other parts of a chart');
    expect(
      refused(() =>
        applySteps(blankDoc(), ctx(), [step({ do: 'add_words', text: 'Hi', many: true })]),
      ),
    ).toContain('parts of a chart');
  });

  it('copy and remove one like anything else', () => {
    const { l, doc } = withChart('funnel');
    const copied = applySteps(doc, ctx(), [step({ do: 'copy', thingId: l.id })]);
    expect(copied.doc.pages[0]!.layers).toHaveLength(2);
    expect(copied.said[0]).toBe('Copy “Funnel chart”');
    const gone = applySteps(doc, ctx(), [step({ do: 'remove', thingId: l.id })]);
    expect(gone.doc.pages[0]!.layers).toHaveLength(0);
  });

  it('read one back: its kind, its names and numbers, its colors and font, and what it hides', () => {
    const { doc } = withChart('ring', {
      of: 50,
      many: true,
      names: false,
      before: '$',
      colorFrom: 'brand',
      lockRatio: true,
    });
    const [read] = outlineOf(doc)[0]!.things;
    expect(read).toMatchObject({
      is: 'chart',
      chart: 'ring',
      data: [{ label: 'Booked', value: 72 }],
      of: 50,
      color: BLUE,
      many: true,
      ink: INK,
      font: 'Inter',
      hides: ['names'],
      before: '$',
      followsBrand: true,
      held: ['ratio'],
    });
    const [plain] = outlineOf(withChart('column').doc)[0]!.things;
    expect(plain).not.toHaveProperty('of');
    expect(plain).not.toHaveProperty('hides');
    expect(plain).not.toHaveProperty('many');
  });
});
