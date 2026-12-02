/**
 * Design Studio's graphics (docs/designstudio.md, "Graphics"): the decoration a flyer or a post is dressed with. A
 * seal behind a price, a ribbon across a corner, a wavy line under a heading, a blob behind a photo, a hand-drawn
 * arrow, a wreath round a name. Where an icon is one thin line in one color, a graphic is a small drawing of filled
 * parts and lines in up to three colors.
 *
 * Every one of them is drawn here, by the sums below, and nothing is brought in from anywhere: no library's
 * drawings, no other product's. Each is a list of parts on a square one unit to a side, stretched to the graphic's own
 * box and drawn by the engine's pen (./nodes.ts), so the editor, a download and a file the worker draws all come from
 * this one list, and nothing new is loaded to draw them.
 *
 * A graphic's key is kept in saved drawings and said to the Assistant: never rename, reuse or remove one. A new one
 * goes at the end of its kind. Pure and browser-safe.
 */
import { mixColors } from '../../look/colour';
import type { ShapeStroke } from './shapes';

export const DESIGN_GRAPHIC_GROUPS = [
  'seals',
  'ribbons',
  'lines',
  'backdrops',
  'doodles',
  'borders',
] as const;
export type DesignGraphicGroup = (typeof DESIGN_GRAPHIC_GROUPS)[number];
export const DESIGN_GRAPHIC_GROUP_NAMES: Readonly<Record<DesignGraphicGroup, string>> = {
  seals: 'Seals and labels',
  ribbons: 'Ribbons and banners',
  lines: 'Lines and dividers',
  backdrops: 'Backdrops',
  doodles: 'Doodles',
  borders: 'Borders and wreaths',
};

/** The most colors a graphic is drawn in. */
export const GRAPHIC_COLORS_MOST = 3;

/** One part of a graphic: an outline, filled or drawn as a line, in one of the graphic's colors. */
export interface GraphicPart {
  /** Which of the graphic's colors it's in: 0 is its main one. */
  readonly ink: 0 | 1 | 2;
  /** That color made deeper (below 0) or paler (above 0), by this share: a ribbon's folded tails. */
  readonly shade?: number;
  /** Drawn as a round-ended line this thick, as a share of the box's shorter side. Left out: filled. */
  readonly line?: number;
  readonly outline: readonly ShapeStroke[];
}

export interface DesignGraphic {
  /** What a drawing keeps it by. Never renamed. */
  readonly key: string;
  /** What it's called on screen and to a screen reader. */
  readonly name: string;
  readonly group: DesignGraphicGroup;
  /** More words it's found by. */
  readonly words: string;
  /** How wide a new one is for its height. */
  readonly aspect: number;
  /** Starts keeping its shape as it's resized: a seal squashed is rarely what's wanted. Keep shape lets it go. */
  readonly keeps: boolean;
  /**
   * The colors its second and third start in. Its main color is whatever it's given: the brand color, when there is
   * one. One color more than this list is long is how many it has.
   */
  readonly more: readonly string[];
  /** Bottom to top. */
  readonly parts: readonly GraphicPart[];
}

// ------------------------------------------------------------------------------------------------ the pen

type Pt = readonly [number, number];
type Path = ShapeStroke[];

const WHITE = '#ffffff';
const GOLD = '#f2c200';
const RED = '#e03131';
const PINK = '#f783ac';
const INK = '#1a1d23';

const M = (x: number, y: number): ShapeStroke => ['M', x, y];
const L = (x: number, y: number): ShapeStroke => ['L', x, y];
const C = (ax: number, ay: number, bx: number, by: number, x: number, y: number): ShapeStroke => [
  'C',
  ax,
  ay,
  bx,
  by,
  x,
  y,
];
const Z: ShapeStroke = ['Z'];

const rad = (degrees: number): number => (degrees * Math.PI) / 180;
/** A point round a middle: 0 degrees is to the right, 90 straight down, as the page is measured. */
const round = (cx: number, cy: number, r: number, degrees: number): Pt => [
  cx + r * Math.cos(rad(degrees)),
  cy + r * Math.sin(rad(degrees)),
];

/** Corners joined by straight sides, closed. */
const poly = (points: readonly Pt[]): Path => [
  ...points.map(([x, y], i) => (i ? L(x, y) : M(x, y))),
  Z,
];
/** Points joined by straight lines, left open: for a line. */
const open = (points: readonly Pt[]): Path => points.map(([x, y], i) => (i ? L(x, y) : M(x, y)));

/** A curve with one pull, as the two-pull curve the pen draws. */
const bow = (from: Pt, pull: Pt, to: Pt): ShapeStroke =>
  C(
    from[0] + ((pull[0] - from[0]) * 2) / 3,
    from[1] + ((pull[1] - from[1]) * 2) / 3,
    to[0] + ((pull[0] - to[0]) * 2) / 3,
    to[1] + ((pull[1] - to[1]) * 2) / 3,
    to[0],
    to[1],
  );

/** How far a quarter circle's pulls sit from its ends, for a curve that reads as round. */
const QUARTER = 0.5523;

/**
 * An oval, its long way turned by `turn` degrees, drawn clockwise as it's seen. `back` goes the other way round, which
 * cuts a hole in a filled part drawn round it.
 */
function oval(cx: number, cy: number, rx: number, ry: number, turn = 0, back = false): Path {
  const cos = Math.cos(rad(turn));
  const sin = Math.sin(rad(turn));
  const at = (x: number, y: number): Pt => [cx + x * cos - y * sin, cy + x * sin + y * cos];
  const kx = rx * QUARTER;
  const ky = ry * QUARTER;
  // Top, right, bottom, left, each with the pull before it and the pull after it going clockwise.
  const stops: readonly { before: Pt; at: Pt; after: Pt }[] = [
    { before: at(-kx, -ry), at: at(0, -ry), after: at(kx, -ry) },
    { before: at(rx, -ky), at: at(rx, 0), after: at(rx, ky) },
    { before: at(kx, ry), at: at(0, ry), after: at(-kx, ry) },
    { before: at(-rx, ky), at: at(-rx, 0), after: at(-rx, -ky) },
  ];
  const path: Path = [M(...stops[0]!.at)];
  for (let i = 0; i < 4; i++) {
    const from = stops[back ? (4 - i) % 4 : i]!;
    const to = stops[back ? (3 - i) % 4 : (i + 1) % 4]!;
    const leave = back ? from.before : from.after;
    const arrive = back ? to.after : to.before;
    path.push(C(leave[0], leave[1], arrive[0], arrive[1], to.at[0], to.at[1]));
  }
  path.push(Z);
  return path;
}
const circle = (cx: number, cy: number, r: number, back = false): Path =>
  oval(cx, cy, r, r, 0, back);

/** A star's points round a middle: `count` of them, the first straight up, every other pulled in to `inner`. */
function star(cx: number, cy: number, r: number, count: number, inner: number, turn = 0): Pt[] {
  const points: Pt[] = [];
  for (let i = 0; i < count * 2; i++)
    points.push(round(cx, cy, i % 2 ? r * inner : r, -90 + turn + (i * 180) / count));
  return points;
}

/** A circle with `count` round bumps on its edge, each standing about `out` proud of it. */
function scallop(cx: number, cy: number, r: number, count: number, out: number): Path {
  const step = 360 / count;
  const path: Path = [M(...round(cx, cy, r, -90))];
  for (let i = 0; i < count; i++) {
    const from = round(cx, cy, r, -90 + i * step);
    const to = round(cx, cy, r, -90 + (i + 1) * step);
    path.push(bow(from, round(cx, cy, r + out * 2, -90 + (i + 0.5) * step), to));
  }
  path.push(Z);
  return path;
}

/** A wavy line from left to right: `halves` half waves, each `high` above or below `y`, the first above when `up`. */
function wave(x0: number, x1: number, y: number, high: number, halves: number, up = true): Path {
  const half = (x1 - x0) / halves;
  const path: Path = [M(x0, y)];
  for (let i = 0; i < halves; i++) {
    const to = y + (((i % 2 === 0) === up ? -1 : 1) * high * 4) / 3;
    const x = x0 + i * half;
    path.push(C(x + half * 0.3642, to, x + half * 0.6358, to, x + half, y));
  }
  return path;
}

/** A closed curve through every point, with no corners. */
function smooth(points: readonly Pt[]): Path {
  const n = points.length;
  const p = (i: number): Pt => points[((i % n) + n) % n]!;
  const path: Path = [M(...p(0))];
  for (let i = 0; i < n; i++) {
    const [a, b, c, d] = [p(i - 1), p(i), p(i + 1), p(i + 2)];
    path.push(
      C(
        b[0] + (c[0] - a[0]) / 6,
        b[1] + (c[1] - a[1]) / 6,
        c[0] - (d[0] - b[0]) / 6,
        c[1] - (d[1] - b[1]) / 6,
        c[0],
        c[1],
      ),
    );
  }
  path.push(Z);
  return path;
}

/** A path with every point moved by what `to` says. */
const moved = (path: readonly ShapeStroke[], to: (x: number, y: number) => Pt): Path =>
  path.map((s): ShapeStroke => {
    if (s[0] === 'Z') return s;
    if (s[0] === 'C') return C(...to(s[1], s[2]), ...to(s[3], s[4]), ...to(s[5], s[6]));
    const [x, y] = to(s[1], s[2]);
    return [s[0], x, y];
  });
/** The same path grown or shrunk about a point. */
const scaled = (path: readonly ShapeStroke[], by: number, cx: number, cy: number): Path =>
  moved(path, (x, y) => [cx + (x - cx) * by, cy + (y - cy) * by]);
/** The same path the other way round, left for right, on a drawing `wide` across. */
const mirrored = (path: readonly ShapeStroke[], wide: number): Path =>
  moved(path, (x, y) => [wide - x, y]);

/** Where a two-pull curve is, `t` of the way along, and which way it's heading there, in degrees. */
function along(p0: Pt, p1: Pt, p2: Pt, p3: Pt, t: number): { at: Pt; heading: number } {
  const u = 1 - t;
  const at: Pt = [
    u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
    u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
  ];
  const dx =
    3 * u * u * (p1[0] - p0[0]) + 6 * u * t * (p2[0] - p1[0]) + 3 * t * t * (p3[0] - p2[0]);
  const dy =
    3 * u * u * (p1[1] - p0[1]) + 6 * u * t * (p2[1] - p1[1]) + 3 * t * t * (p3[1] - p2[1]);
  return { at, heading: (Math.atan2(dy, dx) * 180) / Math.PI };
}

/** An arrow's head: two lines back from its tip, either side of the way it came from `from`. */
function head(tip: Pt, from: Pt, long: number, spread = 28): Path {
  const back = (Math.atan2(from[1] - tip[1], from[0] - tip[0]) * 180) / Math.PI;
  return open([
    round(tip[0], tip[1], long, back - spread),
    tip,
    round(tip[0], tip[1], long, back + spread),
  ]);
}

/** A sparkle: four points with their sides pulled in to the middle. */
function sparkle(cx: number, cy: number, r: number): Path {
  const tips = [0, 1, 2, 3].map((i) => round(cx, cy, r, -90 + i * 90));
  const path: Path = [M(...tips[0]!)];
  for (let i = 0; i < 4; i++)
    path.push(bow(tips[i]!, round(cx, cy, r * 0.2, -45 + i * 90), tips[(i + 1) % 4]!));
  path.push(Z);
  return path;
}

/** A heart `s` wide, from its top left corner. */
const heart = (x: number, y: number, s: number): Path => [
  M(x + 0.5 * s, y + 0.9 * s),
  C(x + 0.1 * s, y + 0.6 * s, x, y + 0.4 * s, x, y + 0.25 * s),
  C(x, y + 0.08 * s, x + 0.14 * s, y, x + 0.28 * s, y),
  C(x + 0.38 * s, y, x + 0.46 * s, y + 0.06 * s, x + 0.5 * s, y + 0.16 * s),
  C(x + 0.54 * s, y + 0.06 * s, x + 0.62 * s, y, x + 0.72 * s, y),
  C(x + 0.86 * s, y, x + s, y + 0.08 * s, x + s, y + 0.25 * s),
  C(x + s, y + 0.4 * s, x + 0.9 * s, y + 0.6 * s, x + 0.5 * s, y + 0.9 * s),
  Z,
];

/** A box with round bites out of its edges, like a postage stamp. */
function bitten(wide: number, tall: number, r: number, across: number, down: number): Path {
  const deep = r * 1.33;
  const xs = Array.from({ length: across }, (_, i) => ((i + 0.5) * wide) / across);
  const ys = Array.from({ length: down }, (_, i) => ((i + 0.5) * tall) / down);
  const path: Path = [M(0, 0)];
  for (const x of xs) path.push(L(x - r, 0), C(x - r, deep, x + r, deep, x + r, 0));
  path.push(L(wide, 0));
  for (const y of ys)
    path.push(L(wide, y - r), C(wide - deep, y - r, wide - deep, y + r, wide, y + r));
  path.push(L(wide, tall));
  for (const x of [...xs].reverse())
    path.push(L(x + r, tall), C(x + r, tall - deep, x - r, tall - deep, x - r, tall));
  path.push(L(0, tall));
  for (const y of [...ys].reverse()) path.push(L(0, y + r), C(deep, y + r, deep, y - r, 0, y - r));
  path.push(Z);
  return path;
}

/** Numbers that look thrown down by chance and are the same every time: where confetti lands. */
function scatter(seed: number): () => number {
  let n = seed;
  return () => {
    n = (n * 1103515245 + 12345) % 2147483648;
    return n / 2147483648;
  };
}

// ------------------------------------------------------------------------------------------------ the list

/** A part as it's drawn below: on the graphic's own sheet, its lines as thick as they are there. */
interface Drawn {
  readonly ink: 0 | 1 | 2;
  readonly shade?: number;
  readonly thick?: number;
  readonly path: readonly ShapeStroke[];
}
const fill = (ink: 0 | 1 | 2, path: readonly ShapeStroke[], shade?: number): Drawn => ({
  ink,
  path,
  ...(shade === undefined ? {} : { shade }),
});
const line = (
  ink: 0 | 1 | 2,
  thick: number,
  path: readonly ShapeStroke[],
  shade?: number,
): Drawn => ({ ink, thick, path, ...(shade === undefined ? {} : { shade }) });

const tidy = (n: number): number => Math.round(n * 10_000) / 10_000;

/**
 * A graphic, drawn on a sheet `wide` by `tall`, as it's kept: every point as a share of the sheet, and every line's
 * thickness as a share of its shorter side.
 */
function graphic(
  key: string,
  name: string,
  group: DesignGraphicGroup,
  words: string,
  [wide, tall]: readonly [number, number],
  keeps: boolean,
  more: readonly string[],
  parts: readonly Drawn[],
): DesignGraphic {
  return {
    key,
    name,
    group,
    words,
    aspect: tidy(wide / tall),
    keeps,
    more,
    parts: parts.map((p) => ({
      ink: p.ink,
      ...(p.shade === undefined ? {} : { shade: p.shade }),
      ...(p.thick === undefined ? {} : { line: tidy(p.thick / Math.min(wide, tall)) }),
      outline: moved(p.path, (x, y) => [tidy(x / wide), tidy(y / tall)]),
    })),
  };
}

/** A string of little flags along a sagging line, in three colors by turns. */
function bunting(): Drawn[] {
  const string: readonly [Pt, Pt, Pt, Pt] = [
    [4, 10],
    [100, 46],
    [300, 46],
    [396, 10],
  ];
  const flags: Drawn[] = [];
  for (let i = 0; i < 6; i++) {
    const a = along(...string, i / 6 + 0.012).at;
    const b = along(...string, (i + 1) / 6 - 0.012).at;
    flags.push(
      fill((i % 3) as 0 | 1 | 2, poly([a, b, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 56]])),
    );
  }
  return [
    ...flags,
    line(0, 3, [M(...string[0]), C(...string[1], ...string[2], ...string[3])], -0.35),
  ];
}

/** Bits of paper thrown in the air: strips, dots and corners, in three colors. */
function confetti(): Drawn[] {
  const next = scatter(11);
  const paths: [Path, Path, Path] = [[], [], []];
  for (let i = 0; i < 27; i++) {
    // Nine columns by three rows, each bit somewhere in its own cell, so they never bunch up.
    const cx = 9 + (i % 9) * 16.5 + next() * 9;
    const cy = 12 + Math.floor(i / 9) * 32 + next() * 14;
    const turn = next() * 360;
    const into = paths[i % 3]!;
    if (i % 4 === 1) into.push(...circle(cx, cy, 3.4));
    else if (i % 4 === 3)
      into.push(...poly([0, 1, 2].map((k) => round(cx, cy, 5.5, turn + k * 120))));
    else
      into.push(
        ...poly(
          (
            [
              [-2.6, -6],
              [2.6, -6],
              [2.6, 6],
              [-2.6, 6],
            ] as const
          ).map(([x, y]): Pt => {
            const far = Math.hypot(x, y);
            return round(cx, cy, far, turn + (Math.atan2(y, x) * 180) / Math.PI);
          }),
        ),
      );
  }
  return [fill(0, paths[0]), fill(1, paths[1]), fill(2, paths[2])];
}

/** A stem with leaves either side and one at its tip. */
function sprig(): Drawn[] {
  const stem: readonly [Pt, Pt, Pt, Pt] = [
    [16, 95],
    [40, 72],
    [60, 46],
    [80, 14],
  ];
  const leaves: Path = [];
  [0.16, 0.32, 0.48, 0.64, 0.8].forEach((t, i) => {
    const { at, heading } = along(...stem, t);
    const side = i % 2 ? 1 : -1;
    const lean = heading + side * 42;
    const [cx, cy] = round(at[0], at[1], 13, lean);
    leaves.push(...oval(cx, cy, 12, 5.4, lean));
  });
  const tip = along(...stem, 1);
  leaves.push(...oval(...round(tip.at[0], tip.at[1], 2, tip.heading), 11, 5, tip.heading));
  return [line(0, 2.6, [M(...stem[0]), C(...stem[1], ...stem[2], ...stem[3])]), fill(0, leaves)];
}

/** Two branches of leaves bowed round a middle, open at the top: round a name or a number. */
function laurel(): Drawn[] {
  const [cx, cy, r] = [50, 51, 37];
  const leaves: Path = [];
  const stem: Pt[] = [];
  for (let i = 0; i <= 14; i++) stem.push(round(cx, cy, r, 100 + i * 10));
  for (let i = 0; i < 7; i++) {
    // From the foot up the left side: each leaf lies along the branch, leaning out from it.
    const at = 112 + i * 20.5;
    const lean = at + 90 - 34;
    leaves.push(...oval(...round(cx, cy, r + 3, at), 9.5, 4, lean));
  }
  const branch = open(stem);
  return [
    line(0, 1.8, [...branch, ...mirrored(branch, 100)]),
    fill(0, [...leaves, ...mirrored(leaves, 100)]),
  ];
}

/** A snowflake: six arms, each with a pair of barbs. */
function snowflake(): Path {
  const path: Path = [];
  for (let i = 0; i < 6; i++) {
    const way = -90 + i * 60;
    const fork = round(50, 50, 27, way);
    path.push(M(50, 50), L(...round(50, 50, 46, way)));
    path.push(M(...round(fork[0], fork[1], 13, way - 52)), L(...fork));
    path.push(L(...round(fork[0], fork[1], 13, way + 52)));
  }
  return path;
}

/** Short lines standing out from a middle, like rays. */
const rays = (count: number, from: number, to: number, turn = 0): Path =>
  Array.from({ length: count }, (_, i) => -90 + turn + (i * 360) / count).flatMap((way) => [
    M(...round(50, 50, from, way)),
    L(...round(50, 50, to, way)),
  ]);

/** Dashes round a box, like stitching. */
function stitches(): Path {
  const path: Path = [];
  for (let i = 0; i < 8; i++) {
    const x = 9 + i * 16;
    path.push(M(x, 6), L(x + 10, 6), M(x, 94), L(x + 10, 94));
  }
  for (let i = 0; i < 5; i++) {
    const y = 15 + i * 15.5;
    path.push(M(6, y), L(6, y + 9), M(134, y), L(134, y + 9));
  }
  return path;
}

const SHIELD: Path = [
  M(43, 0),
  C(58, 9, 72, 12, 86, 12),
  L(86, 48),
  C(86, 74, 68, 92, 43, 100),
  C(18, 92, 0, 74, 0, 48),
  L(0, 12),
  C(14, 12, 28, 9, 43, 0),
  Z,
];

export const DESIGN_GRAPHICS: readonly DesignGraphic[] = [
  // ---------------------------------------------------------------------------------------------- seals and labels
  graphic(
    'seal-burst',
    'Burst seal',
    'seals',
    'badge sale price star sticker offer',
    [100, 100],
    true,
    [WHITE],
    [fill(0, poly(star(50, 50, 50, 20, 0.86))), line(1, 1.6, circle(50, 50, 35))],
  ),
  graphic(
    'seal-scallop',
    'Scalloped seal',
    'seals',
    'badge sticker label round award',
    [100, 100],
    true,
    [WHITE],
    [fill(0, scallop(50, 50, 44, 14, 5)), line(1, 1.4, circle(50, 50, 34))],
  ),
  graphic(
    'seal-dotted',
    'Dotted seal',
    'seals',
    'badge round circle stamp label',
    [100, 100],
    true,
    [WHITE],
    [
      fill(0, circle(50, 50, 49)),
      fill(
        1,
        Array.from({ length: 30 }, (_, i) => circle(...round(50, 50, 40, i * 12), 1.5)).flat(),
      ),
    ],
  ),
  graphic(
    'rosette',
    'Rosette',
    'seals',
    'award winner prize ribbon badge best',
    [100, 130],
    true,
    [WHITE],
    [
      fill(
        0,
        poly([
          [30, 66],
          [52, 76],
          [41, 128],
          [31, 112],
          [15, 118],
        ]),
        -0.28,
      ),
      fill(
        0,
        poly([
          [70, 66],
          [48, 76],
          [59, 128],
          [69, 112],
          [85, 118],
        ]),
        -0.28,
      ),
      fill(0, scallop(50, 48, 41, 16, 5)),
      fill(1, circle(50, 48, 30)),
    ],
  ),
  graphic(
    'price-tag',
    'Price tag',
    'seals',
    'sale label deal cost offer',
    [160, 100],
    false,
    [],
    [
      fill(0, [
        M(42, 5),
        L(148, 5),
        C(154, 5, 158, 9, 158, 15),
        L(158, 85),
        C(158, 91, 154, 95, 148, 95),
        L(42, 95),
        L(4, 50),
        Z,
        ...circle(36, 50, 7, true),
      ]),
    ],
  ),
  graphic(
    'ticket',
    'Ticket',
    'seals',
    'coupon voucher admit pass event raffle',
    [190, 100],
    false,
    [WHITE],
    [
      fill(0, [
        M(0, 0),
        L(190, 0),
        L(190, 36),
        C(182, 36, 176, 42, 176, 50),
        C(176, 58, 182, 64, 190, 64),
        L(190, 100),
        L(0, 100),
        L(0, 64),
        C(8, 64, 14, 58, 14, 50),
        C(14, 42, 8, 36, 0, 36),
        Z,
      ]),
      line(
        1,
        2.2,
        [0, 1, 2, 3, 4].flatMap((i) => [M(142, 12 + i * 17), L(142, 20 + i * 17)]),
      ),
    ],
  ),
  graphic(
    'label-notched',
    'Notched label',
    'seals',
    'banner name strip title',
    [320, 100],
    false,
    [],
    [
      fill(
        0,
        poly([
          [0, 0],
          [320, 0],
          [296, 50],
          [320, 100],
          [0, 100],
          [24, 50],
        ]),
      ),
    ],
  ),
  graphic(
    'shield',
    'Shield',
    'seals',
    'badge guarantee warranty safe trusted crest',
    [86, 100],
    true,
    [WHITE],
    [fill(0, SHIELD), line(1, 1.6, scaled(SHIELD, 0.8, 43, 48))],
  ),
  graphic(
    'stamp',
    'Stamp',
    'seals',
    'postage mail label perforated',
    [84, 100],
    true,
    [WHITE],
    [
      fill(0, bitten(84, 100, 3.2, 7, 8)),
      fill(
        1,
        poly([
          [11, 11],
          [73, 11],
          [73, 89],
          [11, 89],
        ]),
      ),
    ],
  ),
  graphic(
    'check-seal',
    'Check mark seal',
    'seals',
    'tick done yes approved verified',
    [100, 100],
    true,
    [WHITE],
    [
      fill(0, circle(50, 50, 49)),
      line(
        1,
        9,
        open([
          [28, 52],
          [44, 68],
          [73, 34],
        ]),
      ),
    ],
  ),

  // ---------------------------------------------------------------------------------------------- ribbons and banners
  graphic(
    'ribbon',
    'Ribbon',
    'ribbons',
    'banner title heading scroll award',
    [360, 100],
    false,
    [],
    [
      fill(
        0,
        poly([
          [0, 22],
          [70, 22],
          [70, 100],
          [0, 100],
          [22, 61],
        ]),
        -0.22,
      ),
      fill(
        0,
        poly([
          [360, 22],
          [290, 22],
          [290, 100],
          [360, 100],
          [338, 61],
        ]),
        -0.22,
      ),
      fill(
        0,
        [
          ...poly([
            [48, 78],
            [70, 100],
            [70, 78],
          ]),
          ...poly([
            [312, 78],
            [290, 78],
            [290, 100],
          ]),
        ],
        -0.5,
      ),
      fill(
        0,
        poly([
          [48, 0],
          [312, 0],
          [312, 78],
          [48, 78],
        ]),
      ),
    ],
  ),
  graphic(
    'ribbon-wavy',
    'Wavy banner',
    'ribbons',
    'flag ribbon wave title',
    [300, 100],
    false,
    [],
    [
      fill(0, [
        M(0, 25),
        C(60, 0, 100, 0, 150, 22),
        C(200, 44, 240, 44, 300, 20),
        L(300, 76),
        C(240, 100, 200, 100, 150, 78),
        C(100, 56, 60, 56, 0, 81),
        Z,
      ]),
    ],
  ),
  graphic(
    'corner-sash',
    'Corner sash',
    'ribbons',
    'corner ribbon new sale band',
    [100, 100],
    true,
    [],
    [
      fill(
        0,
        poly([
          [30, 0],
          [62, 0],
          [100, 38],
          [100, 70],
        ]),
      ),
    ],
  ),
  graphic(
    'pennant',
    'Pennant',
    'ribbons',
    'flag team sports school',
    [180, 100],
    false,
    [WHITE],
    [
      fill(
        0,
        poly([
          [0, 0],
          [180, 50],
          [0, 100],
        ]),
      ),
      fill(
        1,
        poly([
          [12, 3.33],
          [24, 6.67],
          [24, 93.33],
          [12, 96.67],
        ]),
      ),
    ],
  ),
  graphic(
    'bunting',
    'Bunting',
    'ribbons',
    'flags party garland celebrate grand opening',
    [400, 100],
    false,
    [GOLD, RED],
    bunting(),
  ),
  graphic(
    'banner-hanging',
    'Hanging banner',
    'ribbons',
    'flag bookmark tall swallowtail',
    [60, 100],
    false,
    [],
    [
      fill(
        0,
        poly([
          [0, 0],
          [60, 0],
          [60, 100],
          [30, 80],
          [0, 100],
        ]),
      ),
    ],
  ),

  // ---------------------------------------------------------------------------------------------- lines and dividers
  graphic(
    'wavy-line',
    'Wavy line',
    'lines',
    'wave underline squiggle divider',
    [600, 100],
    false,
    [],
    [line(0, 16, wave(20, 580, 50, 22, 10))],
  ),
  graphic(
    'zigzag-line',
    'Zigzag line',
    'lines',
    'zig zag underline divider',
    [600, 100],
    false,
    [],
    [line(0, 14, open(Array.from({ length: 13 }, (_, i): Pt => [24 + i * 46, i % 2 ? 26 : 74])))],
  ),
  graphic(
    'dotted-line',
    'Dotted line',
    'lines',
    'dots divider row',
    [600, 60],
    false,
    [],
    [fill(0, Array.from({ length: 9 }, (_, i) => circle(30 + i * 67.5, 30, 14)).flat())],
  ),
  graphic(
    'dashed-line',
    'Dashed line',
    'lines',
    'dashes divider cut here',
    [600, 40],
    false,
    [],
    [
      line(
        0,
        18,
        Array.from({ length: 6 }, (_, i) => [M(22 + i * 100, 20), L(78 + i * 100, 20)]).flat(),
      ),
    ],
  ),
  graphic(
    'double-line',
    'Double line',
    'lines',
    'two lines rule divider thick thin',
    [600, 60],
    false,
    [],
    [line(0, 13, [M(10, 18), L(590, 18)]), line(0, 4, [M(10, 46), L(590, 46)])],
  ),
  graphic(
    'swoosh',
    'Swoosh',
    'lines',
    'underline swish curve stroke',
    [500, 100],
    false,
    [],
    [fill(0, [M(6, 74), C(150, 22, 360, 8, 494, 26), C(360, 32, 160, 54, 6, 74), Z])],
  ),
  graphic(
    'scribble-underline',
    'Scribbled underline',
    'lines',
    'hand drawn underline marker',
    [500, 100],
    false,
    [],
    [
      line(0, 6, [
        M(12, 26),
        C(180, 12, 340, 10, 488, 20),
        C(330, 32, 170, 44, 30, 58),
        C(190, 48, 350, 48, 470, 56),
        C(340, 66, 220, 76, 110, 88),
      ]),
    ],
  ),
  graphic(
    'divider-diamond',
    'Divider with a diamond',
    'lines',
    'rule line ornament separator',
    [600, 60],
    false,
    [],
    [
      line(0, 4, [M(10, 30), L(258, 30), M(342, 30), L(590, 30)]),
      fill(
        0,
        poly([
          [300, 6],
          [324, 30],
          [300, 54],
          [276, 30],
        ]),
      ),
    ],
  ),
  graphic(
    'divider-star',
    'Divider with a star',
    'lines',
    'rule line ornament separator',
    [600, 60],
    false,
    [],
    [
      line(0, 4, [M(10, 32), L(256, 32), M(344, 32), L(590, 32)]),
      fill(0, poly(star(300, 33, 30, 5, 0.42))),
    ],
  ),
  graphic(
    'divider-dots',
    'Divider with dots',
    'lines',
    'rule line ornament separator',
    [600, 60],
    false,
    [],
    [
      line(0, 4, [M(10, 30), L(246, 30), M(354, 30), L(590, 30)]),
      fill(0, [...circle(272, 30, 8), ...circle(300, 30, 8), ...circle(328, 30, 8)]),
    ],
  ),
  graphic(
    'brush-stroke',
    'Brush stroke',
    'lines',
    'paint swipe marker band highlight',
    [420, 100],
    false,
    [],
    [
      fill(
        0,
        poly([
          [14, 34],
          [30, 18],
          [58, 22],
          [120, 12],
          [250, 14],
          [380, 8],
          [408, 20],
          [396, 36],
          [414, 52],
          [398, 70],
          [404, 88],
          [330, 90],
          [180, 94],
          [60, 90],
          [22, 92],
          [30, 72],
          [8, 60],
          [24, 46],
        ]),
      ),
    ],
  ),

  // ---------------------------------------------------------------------------------------------- backdrops
  graphic(
    'blob',
    'Blob',
    'backdrops',
    'shape organic round background',
    [100, 100],
    false,
    [],
    [
      fill(0, [
        M(58, 6),
        C(82, 4, 98, 24, 95, 50),
        C(92, 78, 74, 99, 46, 94),
        C(20, 90, 2, 72, 6, 44),
        C(10, 20, 34, 8, 58, 6),
        Z,
      ]),
    ],
  ),
  graphic(
    'blob-bean',
    'Bean blob',
    'backdrops',
    'shape organic background',
    [130, 100],
    false,
    [],
    [
      fill(0, [
        M(30, 10),
        C(55, -2, 90, 6, 110, 22),
        C(130, 40, 130, 72, 108, 88),
        C(84, 102, 60, 86, 40, 92),
        C(16, 99, 0, 78, 4, 52),
        C(8, 32, 12, 20, 30, 10),
        Z,
      ]),
    ],
  ),
  graphic(
    'blob-wobbly',
    'Wobbly blob',
    'backdrops',
    'shape organic splat background',
    [100, 100],
    false,
    [],
    [
      fill(
        0,
        smooth(
          Array.from({ length: 16 }, (_, i) => {
            const at = (i * 360) / 16;
            return round(
              50,
              50,
              41 + 5 * Math.sin(rad(3 * at + 34)) + 3 * Math.sin(rad(5 * at + 115)),
              at,
            );
          }),
        ),
      ),
    ],
  ),
  graphic(
    'arch',
    'Arch',
    'backdrops',
    'window door shape background',
    [76, 100],
    false,
    [],
    [
      fill(0, [
        M(0, 100),
        L(0, 38),
        C(0, 17, 17, 0, 38, 0),
        C(59, 0, 76, 17, 76, 38),
        L(76, 100),
        Z,
      ]),
    ],
  ),
  graphic(
    'half-circle',
    'Half circle',
    'backdrops',
    'semicircle dome sunrise shape',
    [200, 100],
    false,
    [],
    [fill(0, [M(0, 100), C(0, 44.8, 44.8, 0, 100, 0), C(155.2, 0, 200, 44.8, 200, 100), Z])],
  ),
  graphic(
    'quarter-circle',
    'Quarter circle',
    'backdrops',
    'corner round shape',
    [100, 100],
    false,
    [],
    [fill(0, [M(0, 100), L(0, 0), C(55.2, 0, 100, 44.8, 100, 100), Z])],
  ),
  graphic(
    'sunburst',
    'Sunburst',
    'backdrops',
    'rays burst retro background shine',
    [100, 100],
    true,
    [],
    [
      fill(
        0,
        Array.from({ length: 12 }, (_, i) =>
          poly([[50, 50], round(50, 50, 50, i * 30 - 7.5), round(50, 50, 50, i * 30 + 7.5)]),
        ).flat(),
      ),
    ],
  ),
  graphic(
    'slanted-bars',
    'Slanted bars',
    'backdrops',
    'stripes speed lines pattern',
    [150, 100],
    false,
    [],
    [
      fill(
        0,
        Array.from({ length: 5 }, (_, i) => {
          const x = 6 + i * 27;
          return poly([
            [x + 22, 4],
            [x + 36, 4],
            [x + 14, 96],
            [x, 96],
          ]);
        }).flat(),
      ),
    ],
  ),
  graphic(
    'dot-grid',
    'Grid of dots',
    'backdrops',
    'dots pattern texture halftone',
    [100, 100],
    false,
    [],
    [
      fill(
        0,
        Array.from({ length: 25 }, (_, i) =>
          circle(10 + (i % 5) * 20, 10 + Math.floor(i / 5) * 20, 4.5),
        ).flat(),
      ),
    ],
  ),
  graphic(
    'rings',
    'Rings',
    'backdrops',
    'circles target ripple pattern',
    [100, 100],
    true,
    [],
    [line(0, 3.4, [...circle(50, 50, 47), ...circle(50, 50, 33), ...circle(50, 50, 19)])],
  ),
  graphic(
    'waves',
    'Waves',
    'backdrops',
    'water sea wave footer band',
    [300, 100],
    false,
    [],
    [
      fill(0, [...wave(0, 300, 30, 12, 4, false), L(300, 100), L(0, 100), Z], 0.5),
      fill(0, [...wave(0, 300, 54, 12, 4), L(300, 100), L(0, 100), Z]),
    ],
  ),

  // ---------------------------------------------------------------------------------------------- doodles
  graphic(
    'sparkles',
    'Sparkles',
    'doodles',
    'shine stars new clean twinkle glitter',
    [100, 100],
    true,
    [GOLD],
    [fill(0, sparkle(42, 58, 40)), fill(1, [...sparkle(80, 22, 19), ...sparkle(86, 84, 12)])],
  ),
  graphic(
    'arrow-curved',
    'Curved arrow',
    'doodles',
    'hand drawn pointer look here',
    [150, 100],
    false,
    [],
    [line(0, 7, [M(10, 82), C(40, 22, 95, 14, 134, 46), ...head([134, 46], [95, 14], 28)])],
  ),
  graphic(
    'arrow-loop',
    'Loop arrow',
    'doodles',
    'hand drawn pointer swirl look here',
    [160, 100],
    false,
    [],
    [
      line(0, 6, [
        M(8, 72),
        C(40, 30, 82, 18, 94, 44),
        C(102, 64, 76, 76, 68, 56),
        C(60, 32, 112, 20, 150, 52),
        ...head([150, 52], [112, 20], 24),
      ]),
    ],
  ),
  graphic(
    'ring-drawn',
    'Hand-drawn ring',
    'doodles',
    'circle around highlight scribble',
    [220, 100],
    false,
    [],
    [
      line(0, 5, [
        M(62, 12),
        C(22, 16, 4, 40, 10, 60),
        C(18, 86, 80, 96, 130, 92),
        C(180, 88, 216, 70, 212, 44),
        C(208, 18, 150, 4, 92, 8),
        C(72, 9, 52, 13, 38, 22),
      ]),
    ],
  ),
  graphic(
    'pop-lines',
    'Pop lines',
    'doodles',
    'burst rays surprise emphasis wow',
    [100, 100],
    true,
    [],
    [line(0, 5, rays(12, 30, 47))],
  ),
  graphic(
    'shine-lines',
    'Shine lines',
    'doodles',
    'emphasis rays accent new',
    [100, 100],
    true,
    [],
    [
      line(
        0,
        7,
        [-72, -45, -18].flatMap((way) => [
          M(...round(8, 94, 40, way)),
          L(...round(8, 94, 88, way)),
        ]),
      ),
    ],
  ),
  graphic(
    'squiggle',
    'Squiggle',
    'doodles',
    'wave wiggle line fun',
    [260, 100],
    false,
    [],
    [line(0, 9, wave(16, 244, 50, 28, 6))],
  ),
  graphic(
    'crown',
    'Crown',
    'doodles',
    'king queen best royal top',
    [130, 100],
    true,
    [],
    [
      fill(
        0,
        poly([
          [8, 80],
          [0, 20],
          [34, 48],
          [65, 4],
          [96, 48],
          [130, 20],
          [122, 80],
        ]),
      ),
      fill(
        0,
        poly([
          [8, 86],
          [122, 86],
          [122, 100],
          [8, 100],
        ]),
        -0.28,
      ),
    ],
  ),
  graphic(
    'lightning',
    'Lightning bolt',
    'doodles',
    'fast power electric energy flash',
    [62, 100],
    true,
    [],
    [
      fill(
        0,
        poly([
          [38, 0],
          [4, 56],
          [28, 56],
          [18, 100],
          [58, 40],
          [34, 40],
          [50, 0],
        ]),
      ),
    ],
  ),
  graphic(
    'hearts',
    'Hearts',
    'doodles',
    'love thanks valentine like',
    [130, 100],
    true,
    [PINK],
    [fill(0, heart(2, 16, 92)), fill(1, heart(84, 2, 44))],
  ),
  graphic(
    'confetti',
    'Confetti',
    'doodles',
    'party celebrate birthday grand opening',
    [160, 100],
    false,
    [GOLD, RED],
    confetti(),
  ),
  graphic(
    'five-stars',
    'Five stars',
    'doodles',
    'rating review stars best',
    [520, 100],
    true,
    [],
    [
      fill(
        0,
        [0, 1, 2, 3, 4].flatMap((i) => poly(star(52 + i * 104, 55, 52, 5, 0.42))),
      ),
    ],
  ),
  graphic(
    'cloud',
    'Cloud',
    'doodles',
    'thought bubble sky weather dream',
    [140, 100],
    false,
    [],
    [
      fill(0, [
        ...circle(40, 54, 26),
        ...circle(72, 38, 30),
        ...circle(102, 52, 26),
        ...circle(58, 62, 24),
        ...circle(88, 64, 22),
        ...circle(22, 90, 6),
        ...circle(9, 96, 3.4),
      ]),
    ],
  ),
  graphic(
    'sun',
    'Sun',
    'doodles',
    'summer sunny bright weather',
    [100, 100],
    true,
    [],
    [fill(0, circle(50, 50, 23)), line(0, 5.5, rays(8, 33, 46))],
  ),
  graphic(
    'sprig',
    'Leafy sprig',
    'doodles',
    'leaf plant branch nature green',
    [100, 100],
    true,
    [],
    sprig(),
  ),
  graphic(
    'flower',
    'Flower',
    'doodles',
    'daisy spring bloom garden',
    [100, 100],
    true,
    [GOLD],
    [
      fill(
        0,
        Array.from({ length: 6 }, (_, i) =>
          oval(...round(50, 50, 26, i * 60 - 90), 19, 11.5, i * 60 - 90),
        ).flat(),
      ),
      fill(1, circle(50, 50, 12)),
    ],
  ),
  graphic(
    'snowflake',
    'Snowflake',
    'doodles',
    'winter snow cold holiday',
    [100, 100],
    true,
    [],
    [line(0, 4.4, snowflake())],
  ),

  // ---------------------------------------------------------------------------------------------- borders and wreaths
  graphic(
    'corner-marks',
    'Corner marks',
    'borders',
    'brackets frame corners crop',
    [140, 100],
    false,
    [],
    [
      line(0, 4, [
        M(4, 26),
        L(4, 4),
        L(26, 4),
        M(114, 4),
        L(136, 4),
        L(136, 26),
        M(136, 74),
        L(136, 96),
        L(114, 96),
        M(26, 96),
        L(4, 96),
        L(4, 74),
      ]),
    ],
  ),
  graphic(
    'border-double',
    'Double border',
    'borders',
    'frame box edge certificate',
    [140, 100],
    false,
    [],
    [
      line(
        0,
        3,
        poly([
          [2, 2],
          [138, 2],
          [138, 98],
          [2, 98],
        ]),
      ),
      line(
        0,
        1.1,
        poly([
          [9, 9],
          [131, 9],
          [131, 91],
          [9, 91],
        ]),
      ),
    ],
  ),
  graphic(
    'border-stitched',
    'Stitched border',
    'borders',
    'frame dashed coupon cut out',
    [140, 100],
    false,
    [],
    [line(0, 2.2, stitches())],
  ),
  graphic(
    'laurel',
    'Laurel wreath',
    'borders',
    'award winner best leaves wreath',
    [100, 100],
    true,
    [],
    laurel(),
  ),
];

const BY_KEY: ReadonlyMap<string, DesignGraphic> = new Map(DESIGN_GRAPHICS.map((g) => [g.key, g]));

export const designGraphic = (key: string): DesignGraphic | null => BY_KEY.get(key) ?? null;
export const isDesignGraphic = (key: unknown): key is string =>
  typeof key === 'string' && BY_KEY.has(key);
/** What a graphic is called in Layers and to a screen reader. */
export const designGraphicName = (key: string): string => BY_KEY.get(key)?.name ?? 'Graphic';

/** How many colors a graphic is drawn in: one to three. */
export const graphicColors = (key: string): number => 1 + (BY_KEY.get(key)?.more.length ?? 0);

/**
 * The colors a graphic is drawn in, all three named: its main one, then its second and third as they were picked, or
 * as the graphic starts them. One it doesn't use comes out as its main color.
 */
export function graphicInks(
  key: string,
  color: string,
  color2?: string | null,
  color3?: string | null,
): readonly [string, string, string] {
  const more = BY_KEY.get(key)?.more ?? [];
  return [color, color2 ?? more[0] ?? color, color3 ?? more[1] ?? color];
}

/** What deep shades are mixed toward: nearly black, as the brand kit's own deep shade is (./brand.ts). */
const NIGHT = '#0d1321';

/** The color one part is drawn in: its ink, made deeper or paler when the part says so. */
export function graphicPartColor(part: GraphicPart, inks: readonly string[]): string {
  const ink = inks[part.ink] ?? inks[0] ?? INK;
  if (!part.shade) return ink;
  return mixColors(ink, part.shade < 0 ? NIGHT : WHITE, Math.min(1, Math.abs(part.shade)));
}

/** One part of a graphic as an SVG path, stretched to a box: for its tile in the Graphics panel. */
export interface GraphicTilePart {
  readonly d: string;
  /** Set on a filled part. */
  readonly fill?: string;
  /** Set on a part drawn as a line, with how thick it is in the box's own units. */
  readonly stroke?: string;
  readonly strokeWidth?: number;
}

/** A graphic as SVG paths, bottom to top, stretched to a box and in these colors: what its tile shows. */
export function graphicTile(
  key: string,
  width: number,
  height: number,
  inks: readonly string[],
): GraphicTilePart[] {
  const n = (v: number, by: number) => String(Math.round(v * by * 100) / 100);
  return (BY_KEY.get(key)?.parts ?? []).map((part) => {
    const d = part.outline
      .map((s) =>
        s[0] === 'Z'
          ? 'Z'
          : s[0] === 'C'
            ? `C${n(s[1], width)} ${n(s[2], height)} ${n(s[3], width)} ${n(s[4], height)} ${n(s[5], width)} ${n(s[6], height)}`
            : `${s[0]}${n(s[1], width)} ${n(s[2], height)}`,
      )
      .join('');
    const color = graphicPartColor(part, inks);
    return part.line
      ? {
          d,
          stroke: color,
          strokeWidth: Math.round(part.line * Math.min(width, height) * 100) / 100,
        }
      : { d, fill: color };
  });
}

/** The graphics a word finds, best first: by name, then by the other words each is known by. Every one for no word. */
export function findDesignGraphics(
  typed: string,
  group?: DesignGraphicGroup | null,
): DesignGraphic[] {
  const q = typed.trim().toLowerCase();
  const pool = group ? DESIGN_GRAPHICS.filter((g) => g.group === group) : DESIGN_GRAPHICS;
  if (!q) return [...pool];
  const score = (g: DesignGraphic): number => {
    const name = g.name.toLowerCase();
    if (name.startsWith(q)) return 0;
    if (name.includes(q)) return 1;
    if (` ${g.words} ${g.key.replace(/-/g, ' ')} `.includes(` ${q}`)) return 2;
    return g.words.includes(q) ? 3 : -1;
  };
  return pool
    .map((g) => ({ g, s: score(g) }))
    .filter((x) => x.s >= 0)
    .sort((a, b) => a.s - b.s)
    .map((x) => x.g);
}
