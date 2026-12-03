/**
 * Design Studio's part 15b (docs/designstudio.md, "Tables"), with no database: rows and columns of words. What's
 * checked is what a person would notice: every column is as wide as its words need and a price is never squeezed,
 * long words go onto a second line and the row grows for them, a table is never shorter than its words so none are
 * cut off, rows that were given more room keep it as words are typed, a row or a column goes in and comes out where
 * it's asked, rows pasted from a spreadsheet fill the cells from the one they're pasted in, a new table lands in the
 * middle of the page in the brand's color and font, it's drawn by the page's one drawing code in its own font, and
 * the Assistant can add one from the person's own words and change it.
 */
import { describe, expect, it } from 'vitest';
import { withBrand } from '../../src/addons/design/brand';
import type { ChartMark, ChartMeasure } from '../../src/addons/design/charts';
import {
  blankDoc,
  chartWeights,
  DesignDoc,
  fontsIn,
  layerName,
  TableLayer as TableLayerSchema,
  wordsIn,
  type DesignLayer,
  type TableLayer,
} from '../../src/addons/design/doc';
import {
  TABLE_ALIGNS,
  TABLE_CELL_MOST,
  TABLE_COLS_MOST,
  TABLE_HEADERS,
  TABLE_LINES,
  TABLE_LOOK_KEYS,
  TABLE_LOOKS,
  TABLE_ROWS_MOST,
  isTableLook,
  tableAlign,
  tableAligned,
  tableBold,
  tableCellAt,
  tableCellBox,
  tableFromText,
  tableHeightAfter,
  tableInk,
  tableLayout,
  tableLook,
  tableMarks,
  tableNext,
  tablePasted,
  tableSize,
  tableSquared,
  tableStart,
  tableTile,
  tableWithCell,
  tableWithColumn,
  tableWithoutColumn,
  tableWithoutRow,
  tableWithRow,
  type TableSpec,
} from '../../src/addons/design/drawn-tables';
import { emailFromDesign } from '../../src/addons/design/email';
import {
  classOf,
  dressNode,
  fontMeasure,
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
  copyOfLayer,
  keepsShape,
  newGraphic,
  newTable,
  scaledAbout,
  scaleLimits,
  sizedTo,
  withLayer,
} from '../../src/addons/design/things';

const PAGE = pageSizeOf(DESIGN_SIZES.find((s) => s.key === 'square')!);
const BLUE = '#2d69d8';
const INK = '#1a1d23';
const WHITE = '#ffffff';

const PRICES = [
  ['Service', 'What you get', 'Price'],
  ['Mowing', 'Front and back', '$45'],
  ['Edging', 'Along the walk', '$15'],
];
const HOURS = [
  ['Monday to Friday', '8 AM to 6 PM'],
  ['Saturday', '9 AM to 2 PM'],
  ['Sunday', 'Closed'],
];

const table = (
  over: Partial<TableLayer> = {},
  look: (typeof TABLE_LOOK_KEYS)[number] = 'band',
) => ({
  ...newTable(PAGE, look, { color: BLUE, font: 'Inter', cells: over.cells, aligns: over.aligns }),
  ...over,
});

const spec = (over: Partial<TableSpec> = {}): TableSpec => ({
  cells: PRICES,
  header: 'bold',
  lines: 'rows',
  color: BLUE,
  ink: INK,
  size: 20,
  ...over,
});

/** Every letter half its size wide, a bold one a little more: enough to check what fits. */
const measure: ChartMeasure = (text, size, bold) => text.length * size * (bold ? 0.55 : 0.5);

type Of<K extends ChartMark['is']> = Extract<ChartMark, { is: K }>;
const only = <K extends ChartMark['is']>(marks: readonly ChartMark[], is: K): Of<K>[] =>
  marks.filter((m): m is Of<K> => m.is === is);
const last = <T>(list: readonly T[]): T => list[list.length - 1]!;

// ------------------------------------------------------------------------------------------------ the looks

describe('the ready-made tables', () => {
  it('are these ten, by keys that drawings and the Assistant keep: never renamed, reused or removed', () => {
    expect(TABLE_LOOK_KEYS).toEqual([
      'band',
      'band-stripes',
      'band-grid',
      'lines',
      'stripes',
      'grid',
      'box',
      'bare',
      'side',
      'side-band',
    ]);
    expect(TABLE_HEADERS).toEqual(['none', 'bold', 'fill']);
    expect(TABLE_LINES).toEqual(['none', 'rows', 'grid', 'box']);
    expect(TABLE_ALIGNS).toEqual(['left', 'center', 'right']);
  });

  it('each has a plain name of its own, a look no other has, and a small picture', () => {
    const names = TABLE_LOOKS.map((l) => l.name);
    expect(new Set(names).size).toBe(names.length);
    const looks = TABLE_LOOKS.map((l) => `${l.header}|${l.side}|${l.stripes}|${l.lines}`);
    expect(new Set(looks).size).toBe(looks.length);
    for (const key of TABLE_LOOK_KEYS) {
      expect(isTableLook(key)).toBe(true);
      expect(tableLook(key).key).toBe(key);
      const tile = tableTile(key, BLUE);
      expect(tile.startsWith('<svg')).toBe(true);
      // Bars stand in for words: nothing on a tile is written out.
      expect(tile).not.toContain('<text');
      expect(tile).not.toContain('NaN');
    }
    expect(isTableLook('fancy')).toBe(false);
    // A look with a colored heading shows it in the color it's given.
    expect(tableTile('band', '#e2572b')).toContain('fill="#e2572b"');
  });

  it('a tile’s table fits its tile: no column so wide that its words would wrap out of the picture', () => {
    for (const key of TABLE_LOOK_KEYS) {
      const tall = Number(/viewBox="0 0 96 (\d+)"/.exec(tableTile(key, BLUE))?.[1]);
      const ys = [
        ...tableTile(key, BLUE).matchAll(/ y="(-?[\d.]+)" width="[\d.]+" height="([\d.]+)"/g),
      ];
      expect(ys.length).toBeGreaterThan(0);
      for (const m of ys) expect(Number(m[1]) + Number(m[2])).toBeLessThanOrEqual(tall + 0.01);
    }
  });

  it('start as a price list to type over, or as opening hours when there’s no heading', () => {
    const prices = tableStart(tableLook('band'));
    expect(tableSize(prices.cells)).toEqual({ rows: 4, cols: 3 });
    expect(prices.cells[0]).toEqual(['Service', 'What you get', 'Price']);
    // Plainly not the business's own: nobody could send these prices out by mistake.
    expect(prices.cells.slice(1).every((row) => row[2] === '$00')).toBe(true);
    expect(prices.aligns).toEqual(['left', 'left', 'right']);
    const hours = tableStart(tableLook('side'));
    expect(tableSize(hours.cells)).toEqual({ rows: 3, cols: 2 });
    expect(hours.aligns).toEqual(['left', 'right']);
  });
});

// ------------------------------------------------------------------------------------------------ rows and columns

describe('a table’s rows and columns', () => {
  it('a cell’s words change alone, cut at what a cell holds', () => {
    const next = tableWithCell(PRICES, 1, 2, '$50');
    expect(next[1]).toEqual(['Mowing', 'Front and back', '$50']);
    expect(next[2]).toEqual(PRICES[2]);
    expect(PRICES[1]![2]).toBe('$45');
    expect(tableWithCell(PRICES, 0, 0, 'x'.repeat(500))[0]![0]).toHaveLength(TABLE_CELL_MOST);
  });

  it('a row goes in where it’s asked, empty, and comes out; the last row stays', () => {
    const more = tableWithRow(PRICES, 1);
    expect(more).toHaveLength(4);
    expect(more[1]).toEqual(['', '', '']);
    expect(more[2]).toEqual(PRICES[1]);
    expect(last(tableWithRow(PRICES, 99))).toEqual(['', '', '']);
    expect(tableWithoutRow(PRICES, 1)).toEqual([PRICES[0], PRICES[2]]);
    expect(tableWithoutRow([['Only']], 0)).toEqual([['Only']]);
  });

  it('a column goes in and comes out, and where the others’ words sit goes with them', () => {
    const aligns = ['left', 'center', 'right'] as const;
    const more = tableWithColumn(PRICES, aligns, 1);
    expect(more.cells[1]).toEqual(['Mowing', '', 'Front and back', '$45']);
    expect(more.aligns).toEqual(['left', 'left', 'center', 'right']);
    const fewer = tableWithoutColumn(PRICES, aligns, 0);
    expect(fewer.cells[0]).toEqual(['What you get', 'Price']);
    expect(fewer.aligns).toEqual(['center', 'right']);
    // With no places said, none are made up.
    expect(tableWithColumn(PRICES, undefined, 3).aligns).toBeUndefined();
    expect(tableWithoutColumn([['Only']], undefined, 0).cells).toEqual([['Only']]);
  });

  it('holds no more than its limits: a full table is left as it is', () => {
    const tall = Array.from({ length: TABLE_ROWS_MOST }, (_, r) => [`Row ${r + 1}`]);
    expect(tableWithRow(tall, 3)).toHaveLength(TABLE_ROWS_MOST);
    const wide = [Array.from({ length: TABLE_COLS_MOST }, (_, c) => `Col ${c + 1}`)];
    expect(tableWithColumn(wide, undefined, 2).cells[0]).toHaveLength(TABLE_COLS_MOST);
  });

  it('where a column’s words sit: left unless it says, and one changes alone', () => {
    expect(tableAlign({}, 2)).toBe('left');
    expect(tableAlign({ aligns: ['left', 'right'] }, 1)).toBe('right');
    expect(tableAligned(PRICES, ['left'], 2, 'right')).toEqual(['left', 'left', 'right']);
    expect(tableAligned(PRICES, undefined, 1, 'center')).toEqual(['left', 'center', 'left']);
  });

  it('Tab goes on a cell in reading order, and back; nowhere past the ends', () => {
    expect(tableNext(PRICES, 0, 0)).toEqual([0, 1]);
    expect(tableNext(PRICES, 0, 2)).toEqual([1, 0]);
    expect(tableNext(PRICES, 2, 2)).toBeNull();
    expect(tableNext(PRICES, 1, 0, true)).toEqual([0, 2]);
    expect(tableNext(PRICES, 0, 0, true)).toBeNull();
  });

  it('uneven rows are made a table: every row as long as the longest, inside its limits', () => {
    expect(tableSquared([['a', 'b', 'c'], ['d'], []])).toEqual([
      ['a', 'b', 'c'],
      ['d', '', ''],
      ['', '', ''],
    ]);
    expect(tableSquared([])).toEqual([['']]);
    expect(tableSquared([[1, null, 'x']])).toEqual([['', '', 'x']]);
    const big = Array.from({ length: 30 }, () => Array.from({ length: 12 }, () => 'x'));
    expect(tableSize(tableSquared(big))).toEqual({ rows: TABLE_ROWS_MOST, cols: TABLE_COLS_MOST });
  });

  it('rows copied from a spreadsheet are read as cells; one cell’s words are left to be typed', () => {
    expect(tableFromText('Mow\tFront and back\t$45\r\nEdge\tAlong the walk\t$15\n')).toEqual([
      ['Mow', 'Front and back', '$45'],
      ['Edge', 'Along the walk', '$15'],
    ]);
    expect(tableFromText('Mon\n Tue \nWed')).toEqual([['Mon'], ['Tue'], ['Wed']]);
    expect(tableFromText('One\tTwo')).toEqual([['One', 'Two']]);
    expect(tableFromText('Just some words')).toBeNull();
    expect(tableFromText('Just some words\n')).toBeNull();
  });

  it('pasted cells fill from the cell they’re pasted in, and the table grows to hold them', () => {
    const block = [
      ['Hedges', 'Up to 6 ft', '$60'],
      ['Leaves', 'Bagged', '$80'],
      ['Mulch', 'Per yard', '$95'],
    ];
    const next = tablePasted(PRICES, 1, 0, block);
    expect(next).toHaveLength(4);
    expect(next[0]).toEqual(PRICES[0]);
    expect(next.slice(1)).toEqual(block);
    // Pasted into the last column, it grows sideways, and the cells nothing was pasted in stay as they were.
    const side = tablePasted(PRICES, 0, 2, [['Cost', 'Notes']]);
    expect(side[0]).toEqual(['Service', 'What you get', 'Cost', 'Notes']);
    expect(side[1]).toEqual(['Mowing', 'Front and back', '$45', '']);
    // Never past what a table holds: what doesn't fit is left off.
    const many = Array.from({ length: 40 }, (_, r) => [`Row ${r}`]);
    expect(tablePasted(PRICES, 0, 0, many)).toHaveLength(TABLE_ROWS_MOST);
  });
});

// ------------------------------------------------------------------------------------------------ laid out

describe('a table laid out', () => {
  it('is as wide as it’s told, and every column at least as wide as its widest words need', () => {
    const laid = tableLayout(spec(), 600, 0, measure)!;
    expect(laid.xs[0]).toBe(0);
    expect(last(laid.xs)).toBeCloseTo(600);
    PRICES[0]!.forEach((_, c) => {
      const widest = Math.max(
        ...PRICES.map((row, r) => measure(row[c]!, 20, tableBold(spec(), r, c))),
      );
      expect(laid.xs[c + 1]! - laid.xs[c]!).toBeGreaterThanOrEqual(widest + laid.pad * 2 - 0.01);
    });
    // Nothing wrapped: a line each.
    expect(laid.lines.flat().every((cell) => cell.length === 1)).toBe(true);
  });

  it('room left over is shared out evenly, so a narrow column of prices isn’t left tight', () => {
    const tight = tableLayout(spec(), 600, 0, measure)!;
    const roomy = tableLayout(spec(), 900, 0, measure)!;
    PRICES[0]!.forEach((_, c) => {
      const more = roomy.xs[c + 1]! - roomy.xs[c]! - (tight.xs[c + 1]! - tight.xs[c]!);
      expect(more).toBeCloseTo(100);
    });
  });

  it('with too little room the wide column gives way and its words wrap; the price keeps its line', () => {
    const cells = [
      ['Service', 'What you get', 'Price'],
      ['Mowing', 'Front and back, edged along every walk and bed, clippings bagged', '$45'],
    ];
    const laid = tableLayout(spec({ cells }), 420, 0, measure)!;
    expect(last(laid.xs)).toBeCloseTo(420);
    expect(laid.lines[1]![1]!.length).toBeGreaterThan(1);
    expect(laid.lines[1]![2]).toEqual(['$45']);
    expect(laid.lines[1]![0]).toEqual(['Mowing']);
    // No line is wider than its column has room for.
    laid.lines.forEach((row, r) =>
      row.forEach((cell, c) => {
        const room = laid.xs[c + 1]! - laid.xs[c]! - laid.pad * 2;
        for (const line of cell)
          expect(measure(line, laid.size, tableBold(spec({ cells }), r, c))).toBeLessThanOrEqual(
            room + 0.01,
          );
      }),
    );
    // Its words are all still there, in order.
    expect(laid.lines[1]![1]!.join(' ')).toBe(cells[1]![1]);
  });

  it('a row is as tall as its lines, so a table is never shorter than its words: none are cut off', () => {
    const cells = [
      ['Mowing', 'Front and back, edged along every walk and bed, clippings bagged'],
      ['Edging', 'Along the walk'],
    ];
    const laid = tableLayout(spec({ cells, header: 'none' }), 300, 10, measure)!;
    const tall = (r: number) => laid.ys[r + 1]! - laid.ys[r]!;
    const wraps = laid.lines[0]![1]!.length;
    expect(wraps).toBeGreaterThan(1);
    expect(tall(0)).toBeGreaterThanOrEqual(wraps * laid.line);
    expect(tall(1)).toBeGreaterThanOrEqual(laid.line);
    expect(tall(0)).toBeGreaterThan(tall(1));
    // Told to be 10 tall, it's as tall as its words need all the same.
    expect(last(laid.ys)).toBeCloseTo(laid.needs);
    expect(laid.needs).toBeGreaterThan(10);
  });

  it('made taller than its words need, every row gets an even share of the room', () => {
    const snug = tableLayout(spec(), 600, 0, measure)!;
    const airy = tableLayout(spec(), 600, snug.needs + 90, measure)!;
    expect(last(airy.ys)).toBeCloseTo(snug.needs + 90);
    for (let r = 0; r < 3; r += 1)
      expect(airy.ys[r + 1]! - airy.ys[r]!).toBeCloseTo(snug.ys[r + 1]! - snug.ys[r]! + 30);
    expect(airy.needs).toBeCloseTo(snug.needs);
  });

  it('bigger words make wider columns and taller rows; its words are the size it says', () => {
    const small = tableLayout(spec({ size: 16 }), 2000, 0, measure)!;
    const big = tableLayout(spec({ size: 32 }), 2000, 0, measure)!;
    expect(big.size).toBe(32);
    expect(big.needs).toBeCloseTo(small.needs * 2);
    expect(big.line).toBeCloseTo(small.line * 2);
  });

  it('a word too long for a line of its own is cut with …, and a new line in a cell is kept', () => {
    const cells = [['Supercalifragilisticexpialidocious', 'Mon\nTue']];
    const laid = tableLayout(spec({ cells, header: 'none' }), 160, 0, measure)!;
    expect(laid.lines[0]![0]![0]!.endsWith('…')).toBe(true);
    expect(laid.lines[0]![1]).toEqual(['Mon', 'Tue']);
  });

  it('has nothing to lay out with no width or no cells', () => {
    expect(tableLayout(spec(), 0, 100, measure)).toBeNull();
    expect(tableLayout(spec({ cells: [] }), 300, 100, measure)).toBeNull();
    expect(tableMarks(spec({ cells: [] }), 300, 100, measure)).toEqual([]);
  });

  it('finds the cell a point is in, the nearest for one off its edge, and says a cell’s box', () => {
    const laid = tableLayout(spec(), 600, 0, measure)!;
    expect(tableCellAt(laid, 1, 1)).toEqual([0, 0]);
    expect(tableCellAt(laid, 599, laid.needs - 1)).toEqual([2, 2]);
    expect(tableCellAt(laid, laid.xs[1]! + 1, laid.ys[1]! + 1)).toEqual([1, 1]);
    expect(tableCellAt(laid, 5000, 5000)).toEqual([2, 2]);
    expect(tableCellAt(laid, -5, -5)).toEqual([0, 0]);
    const box = tableCellBox(laid, 1, 2);
    expect(box.x).toBeCloseTo(laid.xs[2]!);
    expect(box.y).toBeCloseTo(laid.ys[1]!);
    expect(box.x + box.width).toBeCloseTo(600);
    expect(box.height).toBeCloseTo(laid.ys[2]! - laid.ys[1]!);
  });
});

describe('how tall a table is after a change', () => {
  const sized = (over: Partial<TableSpec> = {}, width = 600, height = 0) => ({
    ...spec(over),
    width,
    height,
  });
  const needs = (over: Partial<TableSpec> = {}, width = 600) =>
    tableLayout(spec(over), width, 0, measure)!.needs;

  it('a new one is as tall as its words need', () => {
    expect(tableHeightAfter(null, sized(), measure)).toBe(Math.ceil(needs()));
    // One told to be taller than that is as tall as it's told.
    expect(tableHeightAfter(null, sized({}, 600, 900), measure)).toBe(900);
  });

  it('typed into, it grows by the line its words wrapped onto, and shrinks when they go', () => {
    const was = sized({}, 420, Math.ceil(needs({}, 420)));
    const long = PRICES.map((row, r) =>
      r === 1 ? [row[0]!, 'Front and back, edged along every walk and bed, bagged', row[2]!] : row,
    );
    const grown = tableHeightAfter(was, { ...was, cells: long }, measure);
    expect(grown).toBeGreaterThan(was.height);
    expect(grown).toBe(Math.ceil(needs({ cells: long }, 420)));
    const back = tableHeightAfter(
      { ...was, cells: long, height: grown },
      { ...was, height: grown },
      measure,
    );
    expect(back).toBe(was.height);
  });

  it('rows given more room keep their share of it: a row added to an airy table is an airy row', () => {
    const snug = needs();
    const was = sized({}, 600, Math.round(snug * 1.5));
    const more = tableWithRow(PRICES, 3);
    const after = tableHeightAfter(was, { ...was, cells: more }, measure);
    expect(after / needs({ cells: more })).toBeCloseTo(1.5, 1);
    // Taking the row out again leaves it as tall as it was: nothing creeps a pixel at a time.
    const back = tableHeightAfter(
      { ...was, cells: more, height: after },
      { ...was, height: after },
      measure,
    );
    expect(back).toBe(was.height);
  });

  it('dragged shorter than its words it stops at them; dragged taller it’s as tall as it’s dragged', () => {
    const was = sized({}, 600, 400);
    expect(tableHeightAfter(was, { ...was, height: 20 }, measure)).toBe(Math.ceil(needs()));
    expect(tableHeightAfter(was, { ...was, height: 700 }, measure)).toBe(700);
  });

  it('a change that leaves its words as they were leaves its height alone, whatever it was', () => {
    const was = sized({}, 600, 271.53);
    expect(tableHeightAfter(was, { ...was, color: '#e2572b' }, measure)).toBe(271.53);
    expect(tableHeightAfter(was, { ...was, stripes: true, lines: 'grid' }, measure)).toBe(271.53);
  });
});

// ------------------------------------------------------------------------------------------------ its marks

describe('a table’s marks', () => {
  const inside = (marks: readonly ChartMark[], width: number, height: number) => {
    for (const m of only(marks, 'box')) {
      expect(m.x).toBeGreaterThanOrEqual(-0.01);
      expect(m.y).toBeGreaterThanOrEqual(-4.01);
      expect(m.x + m.width).toBeLessThanOrEqual(width + 0.01);
      expect(m.y + m.height).toBeLessThanOrEqual(height + 4.01);
    }
    for (const m of only(marks, 'words')) {
      expect(m.x).toBeGreaterThanOrEqual(0);
      expect(m.x).toBeLessThanOrEqual(width);
      expect(m.y).toBeGreaterThan(0);
      expect(m.y).toBeLessThan(height);
    }
  };

  it('every look stays inside its box, wide or narrow, and draws every cell’s words', () => {
    for (const look of TABLE_LOOKS)
      for (const width of [900, 420, 200]) {
        const s = spec({ ...look });
        const laid = tableLayout(s, width, 0, measure)!;
        const marks = tableMarks(s, width, 0, measure);
        inside(marks, width, laid.needs);
        const drawn = only(marks, 'words')
          .map((m) => m.text)
          .join(' ');
        if (width >= 420)
          for (const row of PRICES) for (const cell of row) expect(drawn).toContain(cell);
      }
  });

  it('a colored heading is a band of its color the whole way across, with words that read on it', () => {
    const marks = tableMarks(spec({ header: 'fill' }), 600, 0, measure);
    const laid = tableLayout(spec({ header: 'fill' }), 600, 0, measure)!;
    const band = only(marks, 'box').find((m) => m.color === BLUE && m.alpha === undefined)!;
    expect(band).toMatchObject({ x: 0, y: 0, width: 600 });
    expect(band.height).toBeCloseTo(laid.ys[1]!);
    const heading = only(marks, 'words').filter((m) => m.y < laid.ys[1]!);
    expect(heading.map((m) => m.text)).toEqual(PRICES[0]);
    for (const m of heading) {
      expect(m.color).toBe(WHITE);
      expect(m.bold).toBe(true);
    }
    const body = only(marks, 'words').filter((m) => m.y > laid.ys[1]!);
    for (const m of body) {
      expect(m.color).toBe(INK);
      expect(m.bold).toBe(false);
    }
    // On a pale color, white wouldn't read: the heading's words are the table's own ink.
    expect(tableInk({ header: 'fill', color: '#ffe066', ink: INK }, 0)).toBe(INK);
    expect(tableInk({ header: 'fill', color: BLUE, ink: INK }, 1)).toBe(INK);
  });

  it('a bold heading has a firmer line under it; with no heading the first row is a row like the rest', () => {
    const laid = tableLayout(spec(), 600, 0, measure)!;
    const firm = only(tableMarks(spec(), 600, 0, measure), 'box').filter(
      (m) => (m.alpha ?? 1) > 0.5 && m.color === INK,
    );
    expect(firm).toHaveLength(1);
    expect(firm[0]!.y + firm[0]!.height / 2).toBeCloseTo(laid.ys[1]!);
    const none = tableMarks(spec({ header: 'none' }), 600, 0, measure);
    expect(only(none, 'box').some((m) => (m.alpha ?? 1) > 0.5)).toBe(false);
    expect(only(none, 'words').every((m) => !m.bold)).toBe(true);
  });

  it('names down the side are bold in every row', () => {
    const marks = tableMarks(spec({ cells: HOURS, header: 'none', side: true }), 500, 0, measure);
    const words = only(marks, 'words');
    for (const row of HOURS) {
      expect(words.find((m) => m.text === row[0])!.bold).toBe(true);
      expect(words.find((m) => m.text === row[1])!.bold).toBe(false);
    }
  });

  it('stripes are every other row under the heading, pale, in its color', () => {
    const cells = [...PRICES, ['Hedges', 'Up to 6 ft', '$60'], ['Leaves', 'Bagged', '$80']];
    const s = spec({ cells, stripes: true, lines: 'none', header: 'bold' });
    const laid = tableLayout(s, 600, 0, measure)!;
    const stripes = only(tableMarks(s, 600, 0, measure), 'box').filter((m) => m.color === BLUE);
    expect(stripes.map((m) => m.y)).toEqual([laid.ys[2], laid.ys[4]]);
    for (const m of stripes) {
      expect(m.alpha).toBeLessThan(0.3);
      expect(m.width).toBe(600);
    }
    // With no heading the first row is plain and the second striped.
    const bare = spec({ cells, stripes: true, lines: 'none', header: 'none' });
    const from = tableLayout(bare, 600, 0, measure)!;
    expect(
      only(tableMarks(bare, 600, 0, measure), 'box')
        .filter((m) => m.color === BLUE)
        .map((m) => m.y),
    ).toEqual([from.ys[1], from.ys[3]]);
  });

  it('lines: none, between rows, round every cell, or round the table', () => {
    const count = (lines: TableSpec['lines']) =>
      only(tableMarks(spec({ lines, header: 'none' }), 600, 0, measure), 'box').length;
    expect(count('none')).toBe(0);
    // Two lines between three rows.
    expect(count('rows')).toBe(2);
    // Those, two between three columns, and four round the table.
    expect(count('grid')).toBe(2 + 2 + 4);
    expect(count('box')).toBe(4);
    const laid = tableLayout(spec({ lines: 'grid', header: 'none' }), 600, 0, measure)!;
    const upright = only(
      tableMarks(spec({ lines: 'grid', header: 'none' }), 600, 0, measure),
      'box',
    )
      .filter((m) => m.height > m.width && (m.alpha ?? 1) < 0.5)
      .map((m) => m.x + m.width / 2);
    expect(upright[0]).toBeCloseTo(laid.xs[1]!);
    expect(upright[1]).toBeCloseTo(laid.xs[2]!);
  });

  it('a column’s words sit left, in the middle or right of their cells, a little in from the edge', () => {
    const s = spec({ aligns: ['left', 'center', 'right'], header: 'none' });
    const laid = tableLayout(s, 600, 0, measure)!;
    const words = only(tableMarks(s, 600, 0, measure), 'words');
    const of = (text: string) => words.find((m) => m.text === text)!;
    expect(of('Mowing')).toMatchObject({ align: 'left', x: laid.pad });
    expect(of('Front and back').align).toBe('center');
    expect(of('Front and back').x).toBeCloseTo((laid.xs[1]! + laid.xs[2]!) / 2);
    expect(of('$45').align).toBe('right');
    expect(of('$45').x).toBeCloseTo(600 - laid.pad);
    // Each row's words sit at the middle of its row.
    expect(of('$45').y).toBeCloseTo((laid.ys[1]! + laid.ys[2]!) / 2);
  });

  it('the cell being typed in is left off, and nothing else is', () => {
    const all = only(tableMarks(spec(), 600, 0, measure), 'words').map((m) => m.text);
    const but = only(tableMarks(spec(), 600, 0, measure, [1, 2]), 'words').map((m) => m.text);
    expect(all).toContain('$45');
    expect(but).not.toContain('$45');
    expect(but).toHaveLength(all.length - 1);
    expect(only(tableMarks(spec(), 600, 0, measure, [1, 2]), 'box')).toEqual(
      only(tableMarks(spec(), 600, 0, measure), 'box'),
    );
  });

  it('an empty cell draws no words, and a table of empty cells still has its rows and lines', () => {
    const cells = [
      ['', ''],
      ['', ''],
    ];
    const marks = tableMarks(spec({ cells, header: 'none' }), 300, 0, measure);
    expect(only(marks, 'words')).toEqual([]);
    expect(only(marks, 'box')).toHaveLength(1);
  });
});

// ------------------------------------------------------------------------------------------------ on a page

describe('a table on a page', () => {
  it('a new one is in the middle, three quarters of the page across, as tall as its words need', () => {
    const l = table();
    expect(l.kind).toBe('table');
    expect(l.width).toBe(Math.round(PAGE.width * 0.76));
    expect(l.x).toBe(Math.round((PAGE.width - l.width) / 2));
    expect(l.y + l.height / 2).toBeCloseTo(PAGE.height / 2, 0);
    expect(l.size).toBe(Math.round(Math.min(PAGE.width, PAGE.height) * 0.03));
    expect(l.height).toBe(tableHeightAfter(null, l));
    expect(l).toMatchObject({
      header: 'fill',
      lines: 'rows',
      color: BLUE,
      ink: INK,
      font: 'Inter',
    });
    expect(l.side).toBeUndefined();
    expect(l.stripes).toBeUndefined();
    expect(l.aligns).toEqual(['left', 'left', 'right']);
    expect(TableLayerSchema.safeParse(l).success).toBe(true);
  });

  it('each look lands as itself; one of two columns is narrower', () => {
    for (const look of TABLE_LOOKS) {
      const l = table({}, look.key);
      expect(l.header).toBe(look.header);
      expect(!!l.side).toBe(look.side);
      expect(!!l.stripes).toBe(look.stripes);
      expect(l.lines).toBe(look.lines);
      expect(TableLayerSchema.safeParse(l).success).toBe(true);
    }
    expect(table({}, 'side').width).toBe(Math.round(PAGE.width * 0.6));
    expect(table({}, 'side').cells).toHaveLength(3);
  });

  it('given words, it starts with those and not ours, squared up', () => {
    const l = newTable(PAGE, 'lines', {
      color: BLUE,
      font: 'Inter',
      cells: [['Mon', '9 to 5'], ['Tue']],
      aligns: ['left', 'right'],
    });
    expect(l.cells).toEqual([
      ['Mon', '9 to 5'],
      ['Tue', ''],
    ]);
    expect(l.aligns).toEqual(['left', 'right']);
    // With words given and no places said, none are made up.
    expect(newTable(PAGE, 'lines', { color: BLUE, font: 'Inter', cells: HOURS }).aligns).toBe(
      undefined,
    );
  });

  it('one with many rows starts with smaller words, so it fits on the page', () => {
    const cells = Array.from({ length: TABLE_ROWS_MOST }, (_, r) => [`Service ${r + 1}`, '$00']);
    const l = newTable(PAGE, 'lines', { color: BLUE, font: 'Inter', cells });
    expect(l.size).toBeLessThan(table().size);
    expect(l.height).toBeLessThanOrEqual(PAGE.height);
    expect(l.y).toBeGreaterThanOrEqual(0);
    expect(l.y + l.height).toBeLessThanOrEqual(PAGE.height);
    expect(l.height).toBe(tableHeightAfter(null, l));
  });

  it('is kept in a drawing, named in Layers, found by its words, and asks for its font in two weights', () => {
    const l = table({ cells: PRICES, font: 'Poppins' });
    const doc = withLayer(blankDoc(), l);
    expect(DesignDoc.safeParse(doc).success).toBe(true);
    expect(layerName(l)).toBe('Table');
    const words = wordsIn(doc).join(' ');
    expect(words).toContain('Mowing');
    expect(words).toContain('$45');
    expect(
      fontsIn(doc)
        .filter((f) => f.font === 'Poppins')
        .map((f) => f.weight),
    ).toEqual(chartWeights('Poppins'));
  });

  it('a drawing refuses a table with no rows, too many, uneven rows, or words too big or small', () => {
    const l = table();
    const ok = (over: Record<string, unknown>) =>
      TableLayerSchema.safeParse({ ...l, ...over }).success;
    expect(ok({})).toBe(true);
    expect(ok({ cells: [] })).toBe(false);
    expect(ok({ cells: [[]] })).toBe(false);
    expect(ok({ cells: [['a', 'b'], ['c']] })).toBe(false);
    expect(ok({ cells: Array.from({ length: TABLE_ROWS_MOST + 1 }, () => ['x']) })).toBe(false);
    expect(ok({ cells: [Array.from({ length: TABLE_COLS_MOST + 1 }, () => 'x')] })).toBe(false);
    expect(ok({ cells: [['x'.repeat(TABLE_CELL_MOST + 1)]] })).toBe(false);
    expect(ok({ size: 2 })).toBe(false);
    expect(ok({ size: 5000 })).toBe(false);
    expect(ok({ header: 'shouting' })).toBe(false);
    expect(ok({ lines: 'dotted' })).toBe(false);
    expect(ok({ aligns: ['justify'] })).toBe(false);
  });

  it('a side stretches it and a corner grows it words and all; told to keep its shape, only a corner', () => {
    const l = table();
    expect(keepsShape(l)).toBe(false);
    expect(keepsShape({ ...l, lockRatio: true })).toBe(true);
    expect(sizedTo(l, { width: 500 })).toEqual({ width: 500 });
    const kept = sizedTo({ ...l, lockRatio: true }, { width: l.width / 2 });
    expect(kept.height).toBeCloseTo(l.height / 2, 0);
    expect(kept.size).toBeCloseTo(l.size / 2, 1);
    // Several things made twice as big together: its words are twice as big too, so its lines stay as they are.
    const twice = scaledAbout(l, 2, { x: 0, y: 0 });
    expect(twice).toMatchObject({ width: l.width * 2, height: l.height * 2, size: l.size * 2 });
    // And they can't be shrunk past where its words would be too small to keep.
    expect(scaleLimits([l]).least).toBeGreaterThanOrEqual(4 / l.size);
    const copy = copyOfLayer(l, PAGE);
    expect(copy.id).not.toBe(l.id);
    expect(copy.kind).toBe('table');
  });

  it('follows the brand kit’s color and font while it’s marked to', () => {
    const l = table({ colorFrom: 'brand', fontFrom: 'brand' });
    const kit = { color: '#e2572b', font: 'Poppins', logo: null };
    const next = withBrand(withLayer(blankDoc(), l), kit, PAGE).pages[0]!.layers[0] as TableLayer;
    expect(next).toMatchObject({ color: '#e2572b', font: 'Poppins' });
    // Its words' color is kept as picked.
    expect(next.ink).toBe(INK);
    const own = withBrand(withLayer(blankDoc(), table()), kit, PAGE).pages[0]!.layers[0];
    expect(own).toMatchObject({ color: BLUE, font: 'Inter' });
  });

  it('a design made another size takes its tables with it, words and all', () => {
    const l = table({ x: 100, y: 100 });
    const story = pageSizeOf(DESIGN_SIZES.find((s) => s.key === 'story')!);
    const next = resizedDoc(withLayer(blankDoc(), l), PAGE, story).pages[0]!
      .layers[0] as TableLayer;
    expect(next.kind).toBe('table');
    expect(next.cells).toEqual(l.cells);
    expect(next.size / l.size).toBeCloseTo(next.width / l.width, 1);
    expect(next.x + next.width).toBeLessThanOrEqual(story.width);
  });
});

// ------------------------------------------------------------------------------------------------ drawing

interface Drawn {
  readonly what: 'fill' | 'words';
  readonly color: unknown;
  readonly alpha: number;
  readonly text?: string;
  readonly font?: string;
  readonly at?: readonly [number, number];
}

/** A pen that writes down what it's asked to fill and to write, in what color and font. */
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
  stroke() {}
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

function dressed(l: TableLayer): FakeRect {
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

describe('how a table is drawn', () => {
  it('is a box told how to draw itself, read by its box on the page and picked anywhere in it', () => {
    const l = table({ x: 40, y: 60, width: 600, height: 300 });
    expect(classOf(l)).toBe('Rect');
    const node = dressed(l);
    expect(nodeBox(node)).toMatchObject({ x: 40, y: 60, width: 600, height: 300 });
    expect(typeof node.attrs.sceneFunc).toBe('function');
    expect(typeof node.attrs.hitFunc).toBe('function');
    expect(dressed({ ...l, rotation: 15 }).attrs.rotation).toBe(15);
  });

  it('its band is its color, its words its ink in its own font: bold for the heading, regular under it', () => {
    const pen = drawnBy(dressed(table({ cells: PRICES, width: 700, font: 'Poppins' })));
    const fills = pen.drawn.filter((d) => d.what === 'fill');
    expect(fills.filter((d) => d.color === BLUE && d.alpha === 1)).toHaveLength(1);
    expect(fills.some((d) => d.color === INK && d.alpha < 0.5)).toBe(true);
    const words = pen.drawn.filter((d) => d.what === 'words');
    expect(words.map((w) => w.text)).toEqual(PRICES.flat());
    for (const w of words) expect(w.font).toContain('"Poppins"');
    const of = (text: string) => words.find((w) => w.text === text)!;
    expect(of('Service')).toMatchObject({ color: WHITE });
    expect(of('Service').font).toMatch(/^700 /);
    expect(of('Mowing')).toMatchObject({ color: INK });
    expect(of('Mowing').font).toMatch(/^400 /);
    expect(of('Mowing').font).toContain(` ${table().size}px `);
  });

  it('its words are measured by the pen, in the font they’re drawn in, and wrap to their column', () => {
    const cells = [['Mowing', 'Front and back, edged along every walk and bed, clippings bagged']];
    const pen = drawnBy(dressed(table({ cells, header: 'none', width: 420, size: 24 })));
    expect(pen.measured.length).toBeGreaterThan(0);
    for (const m of pen.measured) expect(m.font).toContain('"Inter"');
    const lines = pen.drawn.filter((d) => d.what === 'words' && d.text !== 'Mowing');
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.map((d) => d.text).join(' ')).toBe(cells[0]![1]);
    // One under the other, a line apart.
    expect(lines[1]!.at![1] - lines[0]!.at![1]).toBeCloseTo(24 * 1.28);
  });

  it('the cell being typed in is left off the page, and the pen is left as see-through as it came', () => {
    const node = dressed(table({ cells: PRICES }));
    node.setAttrs({ typing: [1, 0] });
    const pen = drawnBy(node, 0.5);
    const words = pen.drawn.filter((d) => d.what === 'words').map((d) => d.text);
    expect(words).not.toContain('Mowing');
    expect(words).toContain('Edging');
    expect(pen.globalAlpha).toBe(0.5);
    // What the page already faded stays faded: a faint line is fainter still.
    expect(Math.min(...pen.drawn.map((d) => d.alpha))).toBeLessThan(0.25);
  });

  it('a see-through table is set up to fade as one thing', () => {
    const node = dressed(table({ opacity: 0.5 }));
    expect(node.attrs.fill).toBe(BLUE);
    expect(Number(node.attrs.strokeWidth)).toBeGreaterThan(0);
    expect(Number(node.attrs.strokeWidth)).toBeLessThan(0.01);
    expect(node.attrs.opacity).toBe(0.5);
  });

  it('a box with no table to draw draws nothing, and doesn’t stop the page drawing', () => {
    const node = dressed(table());
    node.setAttrs({ spec: undefined });
    expect(drawnBy(node).drawn).toEqual([]);
  });

  it('a plain canvas pen measures words as the page’s own does: its font, bold in its bold weight', () => {
    const asked: string[] = [];
    const pen = {
      font: '',
      measureText(text: string) {
        asked.push(this.font);
        return { width: text.length * 7 };
      },
    };
    const wide = fontMeasure(pen, 'Poppins');
    expect(wide('Price', 24, false)).toBe(35);
    expect(wide('Price', 24, true)).toBe(35);
    const [regular, bold] = chartWeights('Poppins');
    expect(asked).toEqual([
      `${regular} 24px "Poppins", sans-serif`,
      `${bold} 24px "Poppins", sans-serif`,
    ]);
  });
});

describe('Make it an email', () => {
  it('keeps a table as part of a picture: an email has no drawings of its own', () => {
    const l = { ...table({ x: 100, y: 100, width: 600, height: 300 }), id: 'aaaaaaaa01' };
    const made = emailFromDesign({
      doc: { v: 1, pages: [{ id: 'pppppppp01', background: '#ffffff', layers: [l] }] },
      page: { width: 816, height: 1056 },
      boxes: { aaaaaaaa01: { x: 100, y: 100, width: 600, height: 300 } },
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
  const withTable = (over: Partial<TableLayer> = {}) => {
    const l = table({ cells: PRICES, ...over });
    return { l, doc: withLayer(blankDoc(), l) };
  };

  it('take a table’s words and its look, and the step’s own words name every look', () => {
    const ok = (s: Record<string, unknown>) => DesignStepSchema.safeParse(s).success;
    expect(ok({ do: 'add_table', cells: PRICES })).toBe(true);
    expect(ok({ do: 'add_table', table: 'side', cells: HOURS, aligns: ['left', 'right'] })).toBe(
      true,
    );
    expect(ok({ do: 'add_table', table: 'fancy', cells: PRICES })).toBe(false);
    expect(ok({ do: 'add_table', cells: [[1, 2]] })).toBe(false);
    expect(ok({ do: 'add_table', cells: [] })).toBe(false);
    expect(ok({ do: 'change', thingId: 'aaaaaaaa01', lines: 'dotted' })).toBe(false);
    expect(ok({ do: 'change', thingId: 'aaaaaaaa01', aligns: ['justify'] })).toBe(false);
    const said = DesignStepSchema.shape.table.description ?? '';
    for (const key of TABLE_LOOK_KEYS) expect(said).toContain(key);
    expect(DesignStepSchema.shape.cells.description).toContain('never make them up');
  });

  it('add one from the person’s words, in the brand’s color and font, and say what was added', () => {
    const done = applySteps(blankDoc(), ctx(), [step({ do: 'add_table', cells: PRICES })]);
    const l = done.doc.pages[0]!.layers[0] as TableLayer;
    expect(l).toMatchObject({
      kind: 'table',
      cells: PRICES,
      header: 'fill',
      lines: 'rows',
      color: '#e2572b',
      colorFrom: 'brand',
      font: 'Poppins',
      fontFrom: 'brand',
    });
    expect(done.said[0]).toBe('Add a table: 3 rows of 3');
    expect(done.added[0]).toMatchObject({ thingId: l.id, page: 1 });
    expect(DesignDoc.safeParse(done.doc).success).toBe(true);
  });

  it('add one in a look, with its columns lined up and a part of the look changed in the same step', () => {
    const done = applySteps(blankDoc(), ctx(), [
      step({
        do: 'add_table',
        table: 'side',
        cells: HOURS,
        aligns: ['left', 'right'],
        stripes: true,
        color: '#0f766e',
        ink: '#334155',
        size: 40,
      }),
    ]);
    const l = done.doc.pages[0]!.layers[0] as TableLayer;
    expect(l).toMatchObject({
      header: 'none',
      side: true,
      stripes: true,
      lines: 'rows',
      aligns: ['left', 'right'],
      color: '#0f766e',
      ink: '#334155',
      size: 40,
    });
    expect(l.colorFrom).toBeUndefined();
    // As tall as its bigger words need.
    expect(l.height).toBe(tableHeightAfter(null, { ...l, height: 1 }));
  });

  it('never add one with made-up words: it says to give the person’s own', () => {
    const why = refused(() => applySteps(blankDoc(), ctx(), [step({ do: 'add_table' })]));
    expect(why).toContain('Say the table’s words');
    expect(why).toContain('the person’s own prices, hours and dates');
  });

  it('say which row is the wrong length, and when more columns are lined up than it has', () => {
    const uneven = refused(() =>
      applySteps(blankDoc(), ctx(), [
        step({ do: 'add_table', cells: [['Mon', '9 to 5'], ['Tue'], ['Wed', '9 to 5']] }),
      ]),
    );
    expect(uneven).toContain('The first has 2, and row 2 has 1');
    expect(uneven).toContain('Use "" for an empty cell');
    const { l, doc } = withTable();
    expect(
      refused(() =>
        applySteps(doc, ctx(), [
          step({ do: 'change', thingId: l.id, aligns: ['left', 'left', 'right', 'right'] }),
        ]),
      ),
    ).toContain('This table has 3 columns, and aligns names 4');
  });

  it('change its words: all of them at once, and it’s as tall as the new ones need', () => {
    const { l, doc } = withTable({ aligns: ['left', 'left', 'right'] });
    const more = [...PRICES, ['Hedges', 'Up to 6 ft', '$60'], ['Leaves', 'Bagged', '$80']];
    const done = applySteps(doc, ctx(), [step({ do: 'change', thingId: l.id, cells: more })]);
    const next = thing(done.doc, l.id) as TableLayer;
    expect(next.cells).toEqual(more);
    expect(next.height).toBeGreaterThan(l.height);
    expect(next.aligns).toEqual(['left', 'left', 'right']);
    expect(done.said[0]).toContain('its words');
    // Fewer columns: the place said for the one that went is dropped.
    const fewer = applySteps(doc, ctx(), [step({ do: 'change', thingId: l.id, cells: HOURS })]);
    expect((thing(fewer.doc, l.id) as TableLayer).aligns).toEqual(['left', 'left']);
    expect(DesignDoc.safeParse(fewer.doc).success).toBe(true);
  });

  it('change its look: a ready-made one whole, or one part of it', () => {
    const { l, doc } = withTable();
    const look = applySteps(doc, ctx(), [step({ do: 'change', thingId: l.id, table: 'stripes' })]);
    expect(thing(look.doc, l.id)).toMatchObject({ header: 'bold', stripes: true, lines: 'none' });
    expect(look.said[0]).toContain('how it looks');
    const part = applySteps(doc, ctx(), [
      step({ do: 'change', thingId: l.id, table: 'stripes', lines: 'box', side: true }),
    ]);
    expect(thing(part.doc, l.id)).toMatchObject({ stripes: true, lines: 'box', side: true });
    const off = applySteps(part.doc, ctx(), [
      step({ do: 'change', thingId: l.id, stripes: false, side: false, header: 'none' }),
    ]);
    const plain = thing(off.doc, l.id) as TableLayer;
    expect(plain.header).toBe('none');
    expect(plain.stripes).toBeUndefined();
    expect(plain.side).toBeUndefined();
    const lined = applySteps(doc, ctx(), [
      step({ do: 'change', thingId: l.id, aligns: ['left', 'center', 'right'] }),
    ]);
    expect((thing(lined.doc, l.id) as TableLayer).aligns).toEqual(['left', 'center', 'right']);
  });

  it('change its colors, its font and the size of its words: only its color and font follow the brand', () => {
    const { l, doc } = withTable();
    const done = applySteps(doc, ctx(), [
      step({ do: 'change', thingId: l.id, color: 'brand', ink: 'white', font: 'brand', size: 48 }),
    ]);
    const next = thing(done.doc, l.id) as TableLayer;
    expect(next).toMatchObject({
      color: '#e2572b',
      colorFrom: 'brand',
      ink: WHITE,
      font: 'Poppins',
      fontFrom: 'brand',
      size: 48,
    });
    expect(next).not.toHaveProperty('inkFrom');
    // Bigger words: a taller table.
    expect(next.height).toBeGreaterThan(l.height);
  });

  it('make it wider or narrower: it’s as tall as its words need there; shorter than them is refused nothing, just not done', () => {
    const { l, doc } = withTable();
    const narrow = applySteps(doc, ctx(), [step({ do: 'change', thingId: l.id, width: 260 })]);
    const next = thing(narrow.doc, l.id) as TableLayer;
    expect(next.width).toBe(260);
    expect(next.height).toBeGreaterThan(l.height);
    const short = applySteps(doc, ctx(), [step({ do: 'change', thingId: l.id, height: 10 })]);
    expect((thing(short.doc, l.id) as TableLayer).height).toBe(l.height);
    const tall = applySteps(doc, ctx(), [step({ do: 'change', thingId: l.id, height: 900 })]);
    expect((thing(tall.doc, l.id) as TableLayer).height).toBe(900);
    // Told to keep its shape, it's made smaller words and all.
    const kept = applySteps(doc, ctx(), [
      step({ do: 'change', thingId: l.id, lockRatio: true, width: l.width / 2 }),
    ]);
    const half = thing(kept.doc, l.id) as TableLayer;
    expect(half.size).toBeCloseTo(l.size / 2, 1);
    expect(half.lockRatio).toBe(true);
  });

  it('moving it, turning it or fading it leaves its height alone', () => {
    const { l, doc } = withTable({ height: 500.5 });
    const done = applySteps(doc, ctx(), [
      step({ do: 'change', thingId: l.id, x: 10, y: 20, rotation: 15, opacity: 0.5 }),
    ]);
    expect(thing(done.doc, l.id)).toMatchObject({ x: 10, y: 20, height: 500.5 });
  });

  it('say so when a table is asked for what it hasn’t got, or another thing for a table’s parts', () => {
    const { l, doc } = withTable();
    const why = refused(() =>
      applySteps(doc, ctx(), [step({ do: 'change', thingId: l.id, text: 'Prices' })]),
    );
    expect(why).toContain('That’s a table, so it has no words');
    expect(why).toContain('Its words (cells)');
    expect(
      refused(() => applySteps(doc, ctx(), [step({ do: 'change', thingId: l.id, bold: true })])),
    ).toContain('aligns lines up its columns');
    expect(
      refused(() => applySteps(doc, ctx(), [step({ do: 'change', thingId: l.id, scale: 1.5 })])),
    ).toContain('parts of a chart');
    expect(
      refused(() => applySteps(doc, ctx(), [step({ do: 'change', thingId: l.id, fill: 'red' })])),
    ).toContain('That’s a table');
    const g = newGraphic(PAGE, 'ribbon', BLUE);
    const other = withLayer(blankDoc(), g);
    expect(
      refused(() =>
        applySteps(other, ctx(), [step({ do: 'change', thingId: g.id, cells: PRICES })]),
      ),
    ).toContain('cells, heading or other parts of a table');
    expect(
      refused(() =>
        applySteps(other, ctx(), [step({ do: 'change', thingId: g.id, ink: 'white' })]),
      ),
    ).toContain('ink');
  });

  it('copy and remove one like anything else', () => {
    const { l, doc } = withTable();
    const copied = applySteps(doc, ctx(), [step({ do: 'copy', thingId: l.id })]);
    expect(copied.doc.pages[0]!.layers).toHaveLength(2);
    expect(copied.said[0]).toBe('Copy “Table”');
    const gone = applySteps(doc, ctx(), [step({ do: 'remove', thingId: l.id })]);
    expect(gone.doc.pages[0]!.layers).toHaveLength(0);
  });

  it('read one back: its words, its look, its colors, its font and the size of its words', () => {
    const { doc } = withTable({
      side: true,
      stripes: true,
      aligns: ['left', 'left', 'right'],
      colorFrom: 'brand',
      lockRatio: true,
    });
    const [read] = outlineOf(doc)[0]!.things;
    expect(read).toMatchObject({
      is: 'table',
      cells: PRICES,
      header: 'fill',
      side: true,
      stripes: true,
      lines: 'rows',
      aligns: ['left', 'left', 'right'],
      color: BLUE,
      ink: INK,
      font: 'Inter',
      size: table().size,
      followsBrand: true,
      held: ['ratio'],
    });
    const [plain] = outlineOf(withTable({ aligns: undefined }).doc)[0]!.things;
    expect(plain).not.toHaveProperty('side');
    expect(plain).not.toHaveProperty('stripes');
    expect(plain).not.toHaveProperty('aligns');
  });
});
