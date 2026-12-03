/**
 * The tables a design draws (docs/designstudio.md, "Tables"). Not the add-on's own database tables: those are
 * ./tables.ts.
 *
 * A table is rows and columns of words: a price list, opening hours, a schedule. It's laid out here, by sums of our
 * own. `tableLayout` gives every column the width its words need and every row the height its lines need, and
 * `tableMarks` turns that into the plain marks a chart is drawn with (boxes and words: ./charts.ts), which whoever
 * draws the page puts on with the engine's pen (./nodes.ts). The editor, a download, a PDF and the worker's files all
 * come from the one list, and so do the small pictures on the tiles (`tableTile`).
 *
 * A table's words are a size of their own, like a box of words', and it's as tall as they need: its `height` is the
 * least it is, so rows can be given more room, and never cuts a word off. `tableHeightAfter` says how tall it is
 * after a change, for whoever makes one.
 *
 * A look's key is said to the Assistant, and `TABLE_HEADERS`, `TABLE_LINES` and `TABLE_ALIGNS` are kept in saved
 * drawings: never rename or reuse one, and add a new one at the end. Pure and browser-safe. Nothing here reads the
 * drawing's own shapes (./doc.ts reads this file).
 */
import { contrastRatio } from '../../chat/origins';
import { fitted, roughMeasure, type ChartMark, type ChartMeasure } from './charts';

// ------------------------------------------------------------------------------------------------ what a table is

/** How many rows and columns a table holds, and how long one cell's words are. */
export const TABLE_ROWS_MOST = 20;
export const TABLE_COLS_MOST = 8;
export const TABLE_CELL_MOST = 200;

/** Its first row: like any other, in bold with a line under it, or on a band of the table's color. */
export const TABLE_HEADERS = ['none', 'bold', 'fill'] as const;
export type TableHeader = (typeof TABLE_HEADERS)[number];
/** Its lines: none, one between rows, one round every cell, or one round the whole table. */
export const TABLE_LINES = ['none', 'rows', 'grid', 'box'] as const;
export type TableLines = (typeof TABLE_LINES)[number];
/** The smallest and biggest its words can be: a box of words' own limits. */
export const TABLE_SIZE_LEAST = 4;
export const TABLE_SIZE_MOST = 2000;
/** Where a column's words sit in their cells. */
export const TABLE_ALIGNS = ['left', 'center', 'right'] as const;
export type TableAlign = (typeof TABLE_ALIGNS)[number];

/** A table's words: a list of rows, each a list of cells, every row as long as the first. */
export type TableCells = readonly (readonly string[])[];

/** What `tableMarks` needs to know of a table: a table on a page (./doc.ts) is one. */
export interface TableSpec {
  readonly cells: TableCells;
  readonly header: TableHeader;
  /** Its first column in bold: the names down the side of opening hours. */
  readonly side?: boolean;
  /** Every other row on a pale band of its color. */
  readonly stripes?: boolean;
  readonly lines: TableLines;
  /** Its color: the heading's band and the stripes. */
  readonly color: string;
  /** The color of its words, and of its lines. */
  readonly ink: string;
  /** Where each column's words sit. A column left out sits left. */
  readonly aligns?: readonly TableAlign[];
  /** The size of its words, in the page's units. */
  readonly size: number;
}

/** A ready-made table: what its first row, first column, rows and lines look like. */
export interface TableLook {
  readonly key: string;
  readonly name: string;
  readonly header: TableHeader;
  readonly side: boolean;
  readonly stripes: boolean;
  readonly lines: TableLines;
}

export const TABLE_LOOKS = [
  {
    key: 'band',
    name: 'Colored heading',
    header: 'fill',
    side: false,
    stripes: false,
    lines: 'rows',
  },
  {
    key: 'band-stripes',
    name: 'Colored heading, striped',
    header: 'fill',
    side: false,
    stripes: true,
    lines: 'none',
  },
  {
    key: 'band-grid',
    name: 'Colored heading, boxed',
    header: 'fill',
    side: false,
    stripes: false,
    lines: 'grid',
  },
  {
    key: 'lines',
    name: 'Simple lines',
    header: 'bold',
    side: false,
    stripes: false,
    lines: 'rows',
  },
  { key: 'stripes', name: 'Striped', header: 'bold', side: false, stripes: true, lines: 'none' },
  { key: 'grid', name: 'Boxed cells', header: 'bold', side: false, stripes: false, lines: 'grid' },
  { key: 'box', name: 'In a box', header: 'bold', side: false, stripes: false, lines: 'box' },
  { key: 'bare', name: 'No lines', header: 'bold', side: false, stripes: false, lines: 'none' },
  {
    key: 'side',
    name: 'Names down the side',
    header: 'none',
    side: true,
    stripes: false,
    lines: 'rows',
  },
  {
    key: 'side-band',
    name: 'Heading and names',
    header: 'fill',
    side: true,
    stripes: false,
    lines: 'rows',
  },
] as const satisfies readonly TableLook[];
export type TableLookKey = (typeof TABLE_LOOKS)[number]['key'];
export const TABLE_LOOK_KEYS = TABLE_LOOKS.map((l) => l.key) as [TableLookKey, ...TableLookKey[]];
export const isTableLook = (said: unknown): said is TableLookKey =>
  typeof said === 'string' && (TABLE_LOOK_KEYS as readonly string[]).includes(said);
export const tableLook = (key: TableLookKey): TableLook => TABLE_LOOKS.find((l) => l.key === key)!;

/**
 * What a new table of a look starts with: plain words to type over, plainly not the business's own. One with no
 * heading starts as opening hours, two columns; the rest as a price list, three.
 */
export function tableStart(look: Pick<TableLook, 'header'>): {
  cells: string[][];
  aligns: TableAlign[];
} {
  if (look.header === 'none')
    return {
      cells: [
        ['Monday to Friday', '8 AM to 6 PM'],
        ['Saturday', '9 AM to 2 PM'],
        ['Sunday', 'Closed'],
      ],
      aligns: ['left', 'right'],
    };
  return {
    cells: [
      ['Service', 'What you get', 'Price'],
      ['First service', 'A few words about it', '$00'],
      ['Second service', 'A few words about it', '$00'],
      ['Third service', 'A few words about it', '$00'],
    ],
    aligns: ['left', 'left', 'right'],
  };
}

// ------------------------------------------------------------------------------------------------ its rows and columns

const cut = (text: string): string => text.slice(0, TABLE_CELL_MOST);

/** How many rows and columns a table has. */
export const tableSize = (cells: TableCells): { rows: number; cols: number } => ({
  rows: cells.length,
  cols: Math.max(0, ...cells.map((row) => row.length)),
});

/**
 * Rows of cells made a table: every row as long as the longest, no more rows, columns or letters than a table
 * holds, and at least one cell.
 */
export function tableSquared(cells: readonly (readonly unknown[])[]): string[][] {
  const rows = cells.slice(0, TABLE_ROWS_MOST);
  const cols = Math.min(TABLE_COLS_MOST, Math.max(1, ...rows.map((row) => row.length)));
  const out = rows.map((row) =>
    Array.from({ length: cols }, (_, c) => (typeof row[c] === 'string' ? cut(row[c]) : '')),
  );
  return out.length ? out : [Array.from({ length: cols }, () => '')];
}

/** A table with one cell's words changed. */
export const tableWithCell = (
  cells: TableCells,
  row: number,
  col: number,
  text: string,
): string[][] => cells.map((r, i) => r.map((c, j) => (i === row && j === col ? cut(text) : c)));

/** A table with an empty row put in before row `at` (after the last, when `at` is past it). */
export function tableWithRow(cells: TableCells, at: number): string[][] {
  if (cells.length >= TABLE_ROWS_MOST) return cells.map((r) => [...r]);
  const { cols } = tableSize(cells);
  const where = Math.min(cells.length, Math.max(0, at));
  const empty = Array.from({ length: cols }, () => '');
  return [
    ...cells.slice(0, where).map((r) => [...r]),
    empty,
    ...cells.slice(where).map((r) => [...r]),
  ];
}

/** A table without row `at`. Its last row stays. */
export const tableWithoutRow = (cells: TableCells, at: number): string[][] =>
  cells.length <= 1
    ? cells.map((r) => [...r])
    : cells.filter((_, i) => i !== at).map((r) => [...r]);

/** A table with an empty column put in before column `at`, and where each column's words sit. */
export function tableWithColumn(
  cells: TableCells,
  aligns: readonly TableAlign[] | undefined,
  at: number,
): { cells: string[][]; aligns: TableAlign[] | undefined } {
  const { cols } = tableSize(cells);
  if (cols >= TABLE_COLS_MOST)
    return { cells: cells.map((r) => [...r]), aligns: aligns && [...aligns] };
  const where = Math.min(cols, Math.max(0, at));
  return {
    cells: cells.map((r) => [...r.slice(0, where), '', ...r.slice(where)]),
    aligns: aligns && [
      ...padded(aligns, cols).slice(0, where),
      'left' as const,
      ...padded(aligns, cols).slice(where),
    ],
  };
}

/** A table without column `at`. Its last column stays. */
export function tableWithoutColumn(
  cells: TableCells,
  aligns: readonly TableAlign[] | undefined,
  at: number,
): { cells: string[][]; aligns: TableAlign[] | undefined } {
  const { cols } = tableSize(cells);
  if (cols <= 1) return { cells: cells.map((r) => [...r]), aligns: aligns && [...aligns] };
  return {
    cells: cells.map((r) => r.filter((_, j) => j !== at)),
    aligns: aligns && padded(aligns, cols).filter((_, j) => j !== at),
  };
}

const padded = (aligns: readonly TableAlign[], cols: number): TableAlign[] =>
  Array.from({ length: cols }, (_, c) => aligns[c] ?? 'left');

/** Where a column's words sit. */
export const tableAlign = (spec: Pick<TableSpec, 'aligns'>, col: number): TableAlign =>
  spec.aligns?.[col] ?? 'left';

/** Every column's place with one changed. */
export const tableAligned = (
  cells: TableCells,
  aligns: readonly TableAlign[] | undefined,
  col: number,
  to: TableAlign,
): TableAlign[] => padded(aligns ?? [], tableSize(cells).cols).map((a, c) => (c === col ? to : a));

/** The cell after this one, in reading order, or before it. Null past the last cell or before the first. */
export function tableNext(
  cells: TableCells,
  row: number,
  col: number,
  back = false,
): [row: number, col: number] | null {
  const { rows, cols } = tableSize(cells);
  const at = row * cols + col + (back ? -1 : 1);
  return at < 0 || at >= rows * cols ? null : [Math.floor(at / cols), at % cols];
}

/**
 * Rows copied from a spreadsheet, or typed as lines: a row to a line, with a tab between its cells. Null when it's
 * one cell's words and nothing more (no tab, and one line).
 */
export function tableFromText(text: string): string[][] | null {
  const lines = text.replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n');
  if (lines.length < 2 && !text.includes('\t')) return null;
  return lines.map((line) => line.split('\t').map((cell) => cut(cell.trim())));
}

/**
 * A block of cells pasted in at a cell: it fills from there down and across, and the table grows to hold it, up to
 * as many rows and columns as a table has. What doesn't fit is left off.
 */
export function tablePasted(
  cells: TableCells,
  row: number,
  col: number,
  block: readonly (readonly string[])[],
): string[][] {
  const { rows, cols } = tableSize(cells);
  const wide = Math.max(0, ...block.map((r) => r.length));
  const nextRows = Math.min(TABLE_ROWS_MOST, Math.max(rows, row + block.length));
  const nextCols = Math.min(TABLE_COLS_MOST, Math.max(cols, col + wide));
  return Array.from({ length: nextRows }, (_, r) =>
    Array.from({ length: nextCols }, (_, c) => {
      const from = block[r - row]?.[c - col];
      return from !== undefined && r >= row && c >= col ? cut(from) : (cells[r]?.[c] ?? '');
    }),
  );
}

// ------------------------------------------------------------------------------------------------ laid out

const clamp = (n: number, low: number, high: number): number => Math.min(high, Math.max(low, n));
const WHITE = '#ffffff';

/** Whether a cell's words are bold: the heading's, and the names down the side. */
export const tableBold = (
  spec: Pick<TableSpec, 'header' | 'side'>,
  row: number,
  col: number,
): boolean => (spec.header !== 'none' && row === 0) || (!!spec.side && col === 0);

/** The color that reads on the heading's band: white or the table's ink, whichever stands out more. */
export const tableReadsOn = (color: string, ink: string): string =>
  contrastRatio(color, WHITE) >= contrastRatio(color, ink) ? WHITE : ink;

/** The color of a cell's words. */
export const tableInk = (spec: Pick<TableSpec, 'header' | 'color' | 'ink'>, row: number): string =>
  spec.header === 'fill' && row === 0 ? tableReadsOn(spec.color, spec.ink) : spec.ink;

/** A table laid out. */
export interface TableLaid {
  /** Each column's left edge, then the table's right edge. */
  readonly xs: readonly number[];
  /** Each row's top edge, then the table's bottom edge: its height, or what its words need when that's more. */
  readonly ys: readonly number[];
  /** The size of its words, the room between a cell's edge and its words, and how far apart its lines are. */
  readonly size: number;
  readonly pad: number;
  readonly line: number;
  /** Every cell's words as the lines they're drawn in. */
  readonly lines: readonly (readonly (readonly string[])[])[];
  /** How tall it is with every row only as tall as its lines need. */
  readonly needs: number;
}

/** Words broken into lines no wider than `most`, at spaces. A word wider than that has a line to itself. */
function wrapped(text: string, most: number, wide: (line: string) => number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const tried = line ? `${line} ${word}` : word;
      if (!line || wide(tried) <= most) line = tried;
      else {
        out.push(line);
        line = word;
      }
    }
    out.push(line);
  }
  return out;
}

/**
 * The room there is, shared between columns by what each needs. Columns that need no more than an even share keep
 * what they need, so a price is never squeezed; the wider ones split what's left by need, and their words wrap.
 */
function shared(needs: readonly number[], room: number): number[] {
  const out = needs.map(() => 0);
  let left = room;
  let open = needs.map((_, i) => i);
  for (;;) {
    const even = left / open.length;
    const small = open.filter((i) => needs[i]! <= even);
    if (!small.length || small.length === open.length) break;
    for (const i of small) {
      out[i] = needs[i]!;
      left -= needs[i]!;
    }
    open = open.filter((i) => !small.includes(i));
  }
  const need = open.reduce((sum, i) => sum + needs[i]!, 0);
  for (const i of open) out[i] = need > 0 ? (needs[i]! * left) / need : left / open.length;
  return out;
}

/**
 * A table laid out `width` wide and at least `height` tall. Every column is as wide as its widest words need, and
 * the room left over is shared out evenly; with too little room the widest columns give way and their words wrap.
 * Every row is as tall as its lines need, and what `height` has over that is shared out evenly: a table is never
 * shorter than its words, so none are cut off. `measure` says how wide words come out in the table's font. Null
 * with no width or no cells.
 */
export function tableLayout(
  spec: TableSpec,
  width: number,
  height: number,
  measure: ChartMeasure = roughMeasure,
): TableLaid | null {
  const { rows, cols } = tableSize(spec.cells);
  if (!rows || !cols || !(width > 0)) return null;
  const size = clamp(spec.size, 1, TABLE_SIZE_MOST);
  const pad = size * 0.55;
  const line = size * 1.28;
  const up = size * 0.42;
  const cell = (r: number, c: number): string => spec.cells[r]?.[c] ?? '';

  // Across: what each column's widest line needs, no narrower than a couple of letters, and never most of the table.
  const least = Math.min(width / cols, size * 1.5 + pad * 2);
  const needs = Array.from({ length: cols }, (_, c) => {
    let widest = 0;
    for (let r = 0; r < rows; r += 1)
      for (const para of cell(r, c).split('\n'))
        widest = Math.max(widest, measure(para.trim(), size, tableBold(spec, r, c)));
    return clamp(widest + pad * 2, least, Math.max(least, width * 0.62));
  });
  const wanted = needs.reduce((sum, w) => sum + w, 0);
  const widths =
    wanted <= width ? needs.map((w) => w + (width - wanted) / cols) : shared(needs, width);

  // Its words, wrapped to their columns; a word too long even for a line of its own is cut.
  const lines = Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (_, c) => {
      const bold = tableBold(spec, r, c);
      const most = Math.max(0, widths[c]! - pad * 2);
      return wrapped(cell(r, c), most, (s) => measure(s, size, bold)).map((l) =>
        fitted(l, size, bold, most, measure),
      );
    }),
  );

  // Down: what each row's tallest cell needs, and an even share of any room over that.
  const tall = lines.map((row) => Math.max(1, ...row.map((l) => l.length)) * line + up * 2);
  const needed = tall.reduce((sum, h) => sum + h, 0);
  const spare = Math.max(0, (Number.isFinite(height) ? height : 0) - needed) / rows;
  const edges = (sizes: readonly number[]): number[] => {
    const out = [0];
    for (const s of sizes) out.push(out[out.length - 1]! + s);
    return out;
  };
  return {
    xs: edges(widths),
    ys: edges(tall.map((h) => h + spare)),
    size,
    pad,
    line,
    lines,
    needs: needed,
  };
}

/** What a table's height is worked out from: the table, and the box it's in. */
export type TableSized = TableSpec & { readonly width: number; readonly height: number };

/**
 * How tall a table is after a change. One that said a height (a handle dragged, a number typed) is that tall, or as
 * tall as its words need when that's more. One that didn't (words typed, a row added, a size or a font picked) is as
 * airy as it was: a snug table stays snug, and one whose rows were given more room keeps the share they'd been
 * given, as its rows grow and shrink with their words. A change that leaves its words as they were leaves its height
 * alone. `was` is the table before the change; null for a new one.
 */
export function tableHeightAfter(
  was: TableSized | null,
  now: TableSized,
  measure: ChartMeasure = roughMeasure,
): number {
  const needs = tableLayout(now, now.width, 0, measure)?.needs ?? 0;
  const snug = Math.max(1, Math.ceil(needs));
  if (!was || was.height !== now.height) return Math.max(now.height, snug);
  const before = tableLayout(was, was.width, 0, measure)?.needs ?? 0;
  if (needs === before) return now.height;
  // Rounded, never up: typing a word and taking it out again leaves an airy table as tall as it was.
  if (before <= 0 || was.height <= Math.ceil(before)) return snug;
  return Math.max(snug, Math.round((needs * was.height) / before));
}

/** The cell a point in the table's box is in: the nearest, for a point on an edge or just outside. */
export function tableCellAt(laid: TableLaid, x: number, y: number): [row: number, col: number] {
  const within = (edges: readonly number[], at: number): number => {
    for (let i = 1; i < edges.length; i += 1) if (at < edges[i]!) return i - 1;
    return Math.max(0, edges.length - 2);
  };
  return [within(laid.ys, y), within(laid.xs, x)];
}

/** A cell's box, in the table's own: its corner is 0, 0. */
export function tableCellBox(
  laid: TableLaid,
  row: number,
  col: number,
): { x: number; y: number; width: number; height: number } {
  const x = laid.xs[col] ?? 0;
  const y = laid.ys[row] ?? 0;
  return { x, y, width: (laid.xs[col + 1] ?? x) - x, height: (laid.ys[row + 1] ?? y) - y };
}

const FAINT = 0.3;
const FIRM = 0.75;
const STRIPE = 0.12;

/**
 * A table laid out `width` wide and at least `height` tall, as the marks to draw, bottom to top. `skip` is a cell whose words
 * are left off: the one being typed in, in the editor.
 */
export function tableMarks(
  spec: TableSpec,
  width: number,
  height: number,
  measure: ChartMeasure = roughMeasure,
  skip?: readonly [row: number, col: number] | null,
): ChartMark[] {
  const laid = tableLayout(spec, width, height, measure);
  if (!laid) return [];
  const { xs, ys, size, pad, line, lines } = laid;
  const rows = ys.length - 1;
  // As tall as it came out: its words may have needed more than the height it was given.
  const tall = ys[rows]!;
  const cols = xs.length - 1;
  const headed = spec.header !== 'none';
  const marks: ChartMark[] = [];
  const box = (x: number, y: number, w: number, h: number, color: string, alpha?: number): void => {
    marks.push({
      is: 'box',
      x,
      y,
      width: w,
      height: h,
      radius: 0,
      color,
      ...(alpha === undefined ? {} : { alpha }),
    });
  };
  const hair = clamp(size * 0.06, 0.75, 8);

  // Stripes: every other row under the heading, so the row after it is plain.
  if (spec.stripes)
    for (let r = headed ? 2 : 1; r < rows; r += 2)
      box(0, ys[r]!, width, ys[r + 1]! - ys[r]!, spec.color, STRIPE);

  // Lines between rows and, for a grid, between columns.
  if (spec.lines === 'rows' || spec.lines === 'grid')
    for (let r = 1; r < rows; r += 1) box(0, ys[r]! - hair / 2, width, hair, spec.ink, FAINT);
  if (spec.lines === 'grid')
    for (let c = 1; c < cols; c += 1) box(xs[c]! - hair / 2, 0, hair, tall, spec.ink, FAINT);

  // The heading: a band of the table's color over its row, or a firmer line under it.
  if (spec.header === 'fill') box(0, 0, width, ys[1]!, spec.color);
  else if (spec.header === 'bold' && spec.lines !== 'none' && rows > 1)
    box(0, ys[1]! - hair, width, hair * 2, spec.ink, FIRM);

  // A line round the whole table.
  if (spec.lines === 'grid' || spec.lines === 'box') {
    box(0, 0, width, hair, spec.ink, FIRM);
    box(0, tall - hair, width, hair, spec.ink, FIRM);
    box(0, 0, hair, tall, spec.ink, FIRM);
    box(width - hair, 0, hair, tall, spec.ink, FIRM);
  }

  for (let r = 0; r < rows; r += 1)
    for (let c = 0; c < cols; c += 1) {
      if (skip && skip[0] === r && skip[1] === c) continue;
      const shown = lines[r]![c]!;
      const align = tableAlign(spec, c);
      const x =
        align === 'left'
          ? xs[c]! + pad
          : align === 'right'
            ? xs[c + 1]! - pad
            : (xs[c]! + xs[c + 1]!) / 2;
      const middle = (ys[r]! + ys[r + 1]!) / 2;
      shown.forEach((text, i) => {
        if (!text) return;
        marks.push({
          is: 'words',
          text,
          x,
          y: middle + (i - (shown.length - 1) / 2) * line,
          size,
          bold: tableBold(spec, r, c),
          align,
          base: 'middle',
          color: tableInk(spec, r),
        });
      });
    }
  return marks;
}

// ------------------------------------------------------------------------------------------------ a new one

/**
 * How much of the page's width a new table takes (one of two columns needn't be as wide), how big its words start as
 * a share of the page's shorter side, and how much of the page's height it may fill before its words start smaller.
 */
export const TABLE_STARTS = { wide: 0.76, narrow: 0.6, size: 0.03, tall: 0.86 } as const;

// ------------------------------------------------------------------------------------------------ tiles

const two = (n: number): string => String(Math.round(n * 100) / 100);

/**
 * A look's small picture for its tile, as an SVG: the table it starts as, in the color given, with a short bar
 * standing in for each cell's words. Drawn from the same marks as the page's.
 */
export function tableTile(key: TableLookKey, color: string, ink = '#1a1d23'): string {
  const look = tableLook(key);
  const width = 96;
  const height = look.header === 'none' ? 60 : 72;
  const start = tableStart(look);
  // Its words cut short and small enough that every column fits the tile without wrapping.
  const cells = start.cells.map((row) => row.map((words) => words.slice(0, 8)));
  const spec: TableSpec = { ...look, ...start, cells, color, ink, size: 6 };
  const parts = tableMarks(spec, width, height).map((m) => {
    if (m.is === 'box')
      return `<rect x="${two(m.x)}" y="${two(m.y)}" width="${two(m.width)}" height="${two(m.height)}" fill="${m.color}"${m.alpha === undefined ? '' : ` fill-opacity="${m.alpha}"`}/>`;
    if (m.is !== 'words') return '';
    // A bar as long as the words, where the words would be.
    const long = Math.max(m.size, roughMeasure(m.text, m.size, m.bold));
    const tall = m.size * (m.bold ? 0.62 : 0.46);
    const x = m.align === 'left' ? m.x : m.align === 'right' ? m.x - long : m.x - long / 2;
    return `<rect x="${two(x)}" y="${two(m.y - tall / 2)}" width="${two(long)}" height="${two(tall)}" rx="${two(tall / 2)}" fill="${m.color}" fill-opacity="${m.bold ? 0.85 : 0.5}"/>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}">${parts.join('')}</svg>`;
}
