/**
 * The drawn shapes (docs/designstudio.md, "Shapes"): a triangle, a star, an arrow, a heart and the rest. Each is an
 * outline on a square one unit to a side, stretched to the shape's own box and filled and outlined like a box. They
 * are drawn by hand with the engine's pen (./nodes.ts), so the editor, a download and a file the worker draws all
 * come from this one list, and nothing new is loaded to draw them.
 *
 * A shape's key is kept in saved drawings and said to the Assistant: never rename or reuse one. A new shape goes at
 * the end. Pure and browser-safe.
 */

/** One stroke of an outline: move to, line to, a curve (two pulls, then where it ends), or close. */
export type ShapeStroke =
  | readonly ['M' | 'L', number, number]
  | readonly ['C', number, number, number, number, number, number]
  | readonly ['Z'];

export const DRAWN_SHAPE_KEYS = [
  'triangle',
  'right-triangle',
  'diamond',
  'pentagon',
  'hexagon',
  'octagon',
  'star',
  'burst',
  'arrow',
  'double-arrow',
  'chevron',
  'heart',
  'speech-bubble',
  'plus',
  'parallelogram',
  'trapezoid',
] as const;
export type DrawnShapeKey = (typeof DRAWN_SHAPE_KEYS)[number];

export interface DrawnShape {
  readonly key: DrawnShapeKey;
  /** What a person calls it, as a tile and in Layers. */
  readonly name: string;
  /** How wide a new one is for its height: a regular shape starts regular, an arrow starts long. */
  readonly aspect: number;
  /** Starts keeping its shape as it's resized: a star squashed is rarely what's wanted. Keep shape lets it go. */
  readonly keeps: boolean;
  readonly outline: readonly ShapeStroke[];
}

type Point = readonly [number, number];

const round = (n: number) => Math.round(n * 10_000) / 10_000;

/** Corners joined by straight sides. */
const sides = (points: readonly Point[]): ShapeStroke[] => [
  ...points.map(([x, y], i): ShapeStroke => [i ? 'L' : 'M', round(x), round(y)]),
  ['Z'],
];

/**
 * Points round a circle, stretched to fill the square: `count` of them, the first straight up (or turned by `turn`
 * degrees), every other one pulled in to `inner` of the way out for a star. Also answers how wide the shape is for
 * its height before the stretch, which is what a new one starts as.
 */
function aroundACircle(
  count: number,
  opts: { turn?: number; inner?: number } = {},
): { outline: ShapeStroke[]; aspect: number } {
  const steps = opts.inner === undefined ? count : count * 2;
  const raw: Point[] = [];
  for (let i = 0; i < steps; i++) {
    const far = opts.inner !== undefined && i % 2 === 1 ? opts.inner : 1;
    const at = ((-90 + (opts.turn ?? 0) + (i * 360) / steps) * Math.PI) / 180;
    raw.push([far * Math.cos(at), far * Math.sin(at)]);
  }
  const xs = raw.map((p) => p[0]);
  const ys = raw.map((p) => p[1]);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  const wide = Math.max(...xs) - left;
  const tall = Math.max(...ys) - top;
  return {
    outline: sides(raw.map(([x, y]) => [(x - left) / wide, (y - top) / tall])),
    aspect: round(wide / tall),
  };
}

const pentagon = aroundACircle(5);
const hexagon = aroundACircle(6, { turn: 30 });
const octagon = aroundACircle(8, { turn: 22.5 });
const star = aroundACircle(5, { inner: 0.4 });
const burst = aroundACircle(12, { inner: 0.76 });

export const DRAWN_SHAPES: readonly DrawnShape[] = [
  {
    key: 'triangle',
    name: 'Triangle',
    aspect: 1.15,
    keeps: false,
    outline: sides([
      [0.5, 0],
      [1, 1],
      [0, 1],
    ]),
  },
  {
    key: 'right-triangle',
    name: 'Right triangle',
    aspect: 1,
    keeps: false,
    outline: sides([
      [0, 0],
      [1, 1],
      [0, 1],
    ]),
  },
  {
    key: 'diamond',
    name: 'Diamond',
    aspect: 1,
    keeps: false,
    outline: sides([
      [0.5, 0],
      [1, 0.5],
      [0.5, 1],
      [0, 0.5],
    ]),
  },
  { key: 'pentagon', name: 'Pentagon', keeps: true, ...pentagon },
  { key: 'hexagon', name: 'Hexagon', keeps: true, ...hexagon },
  { key: 'octagon', name: 'Octagon', keeps: true, ...octagon },
  { key: 'star', name: 'Star', keeps: true, ...star },
  { key: 'burst', name: 'Burst', keeps: true, ...burst },
  {
    key: 'arrow',
    name: 'Arrow',
    aspect: 1.7,
    keeps: false,
    outline: sides([
      [0, 0.3],
      [0.6, 0.3],
      [0.6, 0],
      [1, 0.5],
      [0.6, 1],
      [0.6, 0.7],
      [0, 0.7],
    ]),
  },
  {
    key: 'double-arrow',
    name: 'Two-way arrow',
    aspect: 2,
    keeps: false,
    outline: sides([
      [0, 0.5],
      [0.25, 0],
      [0.25, 0.3],
      [0.75, 0.3],
      [0.75, 0],
      [1, 0.5],
      [0.75, 1],
      [0.75, 0.7],
      [0.25, 0.7],
      [0.25, 1],
    ]),
  },
  {
    key: 'chevron',
    name: 'Chevron',
    aspect: 1.2,
    keeps: false,
    outline: sides([
      [0, 0],
      [0.6, 0],
      [1, 0.5],
      [0.6, 1],
      [0, 1],
      [0.4, 0.5],
    ]),
  },
  {
    key: 'heart',
    name: 'Heart',
    aspect: 1.08,
    keeps: true,
    outline: [
      ['M', 0.5, 1],
      ['C', 0.15, 0.78, 0, 0.55, 0, 0.3],
      ['C', 0, 0.12, 0.12, 0, 0.27, 0],
      ['C', 0.38, 0, 0.47, 0.07, 0.5, 0.18],
      ['C', 0.53, 0.07, 0.62, 0, 0.73, 0],
      ['C', 0.88, 0, 1, 0.12, 1, 0.3],
      ['C', 1, 0.55, 0.85, 0.78, 0.5, 1],
      ['Z'],
    ],
  },
  {
    key: 'speech-bubble',
    name: 'Speech bubble',
    aspect: 1.3,
    keeps: false,
    outline: [
      ['M', 0.12, 0],
      ['L', 0.88, 0],
      ['C', 0.95, 0, 1, 0.05, 1, 0.12],
      ['L', 1, 0.66],
      ['C', 1, 0.73, 0.95, 0.78, 0.88, 0.78],
      ['L', 0.42, 0.78],
      ['L', 0.2, 1],
      ['L', 0.24, 0.78],
      ['L', 0.12, 0.78],
      ['C', 0.05, 0.78, 0, 0.73, 0, 0.66],
      ['L', 0, 0.12],
      ['C', 0, 0.05, 0.05, 0, 0.12, 0],
      ['Z'],
    ],
  },
  {
    key: 'plus',
    name: 'Plus',
    aspect: 1,
    keeps: true,
    outline: sides([
      [1 / 3, 0],
      [2 / 3, 0],
      [2 / 3, 1 / 3],
      [1, 1 / 3],
      [1, 2 / 3],
      [2 / 3, 2 / 3],
      [2 / 3, 1],
      [1 / 3, 1],
      [1 / 3, 2 / 3],
      [0, 2 / 3],
      [0, 1 / 3],
      [1 / 3, 1 / 3],
    ]),
  },
  {
    key: 'parallelogram',
    name: 'Slanted box',
    aspect: 1.6,
    keeps: false,
    outline: sides([
      [0.25, 0],
      [1, 0],
      [0.75, 1],
      [0, 1],
    ]),
  },
  {
    key: 'trapezoid',
    name: 'Trapezoid',
    aspect: 1.6,
    keeps: false,
    outline: sides([
      [0.2, 0],
      [0.8, 0],
      [1, 1],
      [0, 1],
    ]),
  },
];

const BY_KEY: ReadonlyMap<string, DrawnShape> = new Map(DRAWN_SHAPES.map((s) => [s.key, s]));

/** A drawn shape by its key; nothing for a box, a circle, a line or a key nobody knows. */
export const drawnShape = (key: string): DrawnShape | undefined => BY_KEY.get(key);

export const isDrawnShape = (key: string): key is DrawnShapeKey => BY_KEY.has(key);

/** A drawn shape's outline, stretched to a box, as an SVG path: for its tile in the Shapes panel. */
export function shapePath(key: string, width: number, height: number): string {
  const n = (v: number, by: number) => String(Math.round(v * by * 100) / 100);
  return (drawnShape(key)?.outline ?? [])
    .map((s) =>
      s[0] === 'Z'
        ? 'Z'
        : s[0] === 'C'
          ? `C${n(s[1], width)} ${n(s[2], height)} ${n(s[3], width)} ${n(s[4], height)} ${n(s[5], width)} ${n(s[6], height)}`
          : `${s[0]}${n(s[1], width)} ${n(s[2], height)}`,
    )
    .join('');
}
