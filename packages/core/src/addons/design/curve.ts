/**
 * Curved and wavy words (docs/designstudio.md, "Curved words"): a box of words bent into an arch, a dip or a ring,
 * or set along waves. The geometry only, shared by the drawing code (./nodes.ts), the editor and the Assistant's
 * steps. Browser-safe and pure.
 *
 * A box of words says how far it bends as `curve`, from -1 to 1. 0, or left out, is straight. Above 0 the words
 * arch, their middle highest; at 0.5 they go half way round a circle, and at 1 all the way. Below 0 they dip the
 * same way, their middle lowest.
 *
 * Or it says how wavy it is as `wave`, from -1 to 1, with how many waves cross the box as `waves`. Above 0 the
 * first wave rises, below 0 it falls. Words are one or the other: a box that says both is curved.
 *
 * A bent box's `width` is still how wide it is on the page: the width of the arc's frame (the whole ring's width
 * from half way round), or how far the waves run. So everything that reads a box (snapping, lining up, a typed size,
 * a group) reads a bent one the same way. What changes is how long a line of its words can be before it wraps: the
 * length of the arc or of the waves (`room`), which is longer than the frame is wide.
 *
 * An arc's first line sits against its outer edge when it arches, and its last line when it dips; more lines sit
 * inside, each on a smaller circle of its own, at its own letters' spacing. Its letters are spaced along the circle
 * through the edge of them that's nearest the middle (their feet when they arch, their tops when they dip), where
 * they're closest together. So they never crowd each other however tight the curve, and they fan apart from there.
 *
 * Waves' lines all ride the same waves, one under the other, their letters spaced along the middle of each line.
 */
import { tidy, type TextLayer } from './doc';
import { widthInPlace } from './layout';

/** Under this, either way, words are straight: an arc too flat to see, or waves too low. */
const FLAT = 0.01;

/**
 * How far in from the middle of a line an arc's letters are spaced, as a share of their size: about half a capital's
 * height, which is where the letters' feet are from the middle of their line, and their tops the other way.
 */
const STAND = 0.35;

/**
 * How much longer than its arc or its waves a bent line may be before it wraps. The engine draws bent words a letter
 * at a time, which sets a few letters (an A beside a V) further apart than it does in a straight line: up to a
 * fifteenth longer, by font. Without this, words that just fit their box would drop to a second line the moment they
 * bent.
 */
const SLACK = 1.08;

/** How high the most wavy words rise and fall from their line, as a share of their size. */
const HIGH = 0.7;

/**
 * The steepest a wave gets (how far it rises for each step along the page), and the tightest its crest turns (the
 * radius of the turn, to the letters' size). Waves that would be steeper or turn tighter are made lower instead, so
 * letters stay readable and never pile up on a crest however many waves cross the box.
 */
const STEEP = 0.65;
const TIGHT = 0.5;

/** The most waves that cross a box, and how many do when it doesn't say. */
export const MOST_WAVES = 8;
export const USUAL_WAVES = 2;

const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));

/** A share from -1 to 1 as it's kept: 0 when it's left out, or too little to see. */
function shareOf(share: number | null | undefined): number {
  if (!share || !Number.isFinite(share)) return 0;
  const c = clamp(share, -1, 1);
  return Math.abs(c) < FLAT ? 0 : c;
}

/** How far a box of words bends, as it's kept: 0 for straight, or left out, or too little to see. */
export const curveOf = (curve: number | null | undefined): number => shareOf(curve);

/** How wavy a box of words is, as it's kept: 0 for not at all. */
export const waveOf = (wave: number | null | undefined): number => shareOf(wave);

/** How many waves cross a wavy box: a whole number from 1 to `MOST_WAVES`. */
export const wavesOf = (waves: number | null | undefined): number =>
  waves && Number.isFinite(waves) ? clamp(Math.round(waves), 1, MOST_WAVES) : USUAL_WAVES;

/** What a bend is worked out for: how big the words are, how far apart their lines, and how they say they bend. */
export type BentWords = Pick<TextLayer, 'size' | 'lineHeight' | 'curve' | 'wave' | 'waves'>;

/** Whether a box of words is curved or wavy: drawn off the straight either way. */
export const isBent = (l: Pick<TextLayer, 'curve' | 'wave'>): boolean =>
  curveOf(l.curve) !== 0 || waveOf(l.wave) !== 0;

interface BendBase {
  /** How wide its frame is on the page. */
  readonly wide: number;
  /** How tall one line is. */
  readonly lineTall: number;
  /**
   * How long a line of words can be: the length of the arc its letters are spaced along (on the line against the
   * outer edge), or of the waves. Words wrap a little past it (`wrapAt`).
   */
  readonly room: number;
}

/** Curved words' bend, worked out: the arc their frame is cut from. */
export interface Arc extends BendBase {
  readonly kind: 'arc';
  /** Arching, the middle highest; or dipping. */
  readonly up: boolean;
  /** How far round the arc goes, in radians: 2π is all the way. */
  readonly sweep: number;
  /** The radius of the arc's outer edge. */
  readonly outer: number;
  /** How far in from the middle of a line its letters are spaced. */
  readonly stand: number;
}

/** Wavy words' bend, worked out: the waves their lines ride. */
export interface Waves extends BendBase {
  readonly kind: 'waves';
  /** The first wave rises; or it falls. */
  readonly up: boolean;
  /** How many waves cross the frame. */
  readonly count: number;
  /** How far a wave rises above the line, and falls below it. */
  readonly high: number;
  /** How steep a wave is where it's steepest: how far it rises for each step along the page. */
  readonly steep: number;
}

/** A box of words' bend, worked out. */
export type Bend = Arc | Waves;

// ------------------------------------------------------------------------------------------------------- waves

/** How many pieces one wave is measured in. */
const PIECES = 64;
const ONE_WAVE = 2 * Math.PI;

let measuredSteep = -1;
let measured: readonly number[] = [];

/**
 * How long a wave this steep is, piece by piece from its start: the last is the whole wave. One wave is taken as
 * 2π along the page, so a real one is these times its own length over 2π. Kept for the last steepness asked, since
 * every letter of a box asks for the same.
 */
function waveLengths(steep: number): readonly number[] {
  if (steep === measuredSteep) return measured;
  const piece = ONE_WAVE / PIECES;
  const speed = (u: number): number => Math.hypot(1, steep * Math.cos(u));
  const lengths = [0];
  for (let i = 0; i < PIECES; i++) {
    const from = i * piece;
    // Simpson's rule over each piece.
    const part = (piece / 6) * (speed(from) + 4 * speed(from + piece / 2) + speed(from + piece));
    lengths.push((lengths[i] ?? 0) + part);
  }
  measuredSteep = steep;
  measured = lengths;
  return lengths;
}

/** How far through its waves (2π a wave) a spot is that is `far` along them, by the same measure. */
function waveAt(steep: number, far: number): number {
  const lengths = waveLengths(steep);
  const whole = lengths[PIECES] ?? ONE_WAVE;
  const waves = Math.floor(far / whole);
  const rest = far - waves * whole;
  let lo = 0;
  let hi = PIECES;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if ((lengths[mid] ?? 0) <= rest) lo = mid;
    else hi = mid;
  }
  const from = lengths[lo] ?? 0;
  const span = (lengths[lo + 1] ?? whole) - from;
  return (waves + (lo + (span > 0 ? (rest - from) / span : 0)) / PIECES) * ONE_WAVE;
}

// ------------------------------------------------------------------------------------------------- working out

/** The bend a box `wide` on the page has, for words like these; null for straight words. */
export function bendOf(wide: number, words: BentWords): Bend | null {
  if (!(wide > 0)) return null;
  const lineTall = words.size * words.lineHeight;
  const c = curveOf(words.curve);
  if (c) {
    const stand = words.size * STAND;
    const sweep = Math.abs(c) * 2 * Math.PI;
    const outer = wide / (2 * Math.sin(Math.min(sweep, Math.PI) / 2));
    // A frame narrower than its words are tall still gets a circle to go round.
    const along = Math.max(outer - lineTall / 2 - stand, lineTall / 4);
    return { kind: 'arc', up: c > 0, sweep, outer, wide, lineTall, stand, room: sweep * along };
  }
  const w = waveOf(words.wave);
  if (!w) return null;
  const count = wavesOf(words.waves);
  const pace = (ONE_WAVE * count) / wide;
  const high =
    Math.abs(w) *
    Math.min(HIGH * words.size, STEEP / pace, 1 / (pace * pace * TIGHT * Math.max(words.size, 1)));
  const steep = high * pace;
  const room = (wide * (waveLengths(steep)[PIECES] ?? ONE_WAVE)) / ONE_WAVE;
  return { kind: 'waves', up: w > 0, count, high, steep, wide, lineTall, room };
}

/** How wide on the page a bent box is, to have `room` for a line that long: `bendOf` the other way round. */
export function wideForRoom(room: number, words: BentWords): number {
  const c = curveOf(words.curve);
  if (c) {
    const sweep = Math.abs(c) * 2 * Math.PI;
    const outer = room / sweep + (words.size * words.lineHeight) / 2 + words.size * STAND;
    return 2 * outer * Math.sin(Math.min(sweep, Math.PI) / 2);
  }
  if (!waveOf(words.wave) || !(room > 0)) return room;
  // Waves are never half as long again as the page under them, and a wider box always has more room: halve the gap.
  let lo = room / 2;
  let hi = room;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if ((bendOf(mid, words)?.room ?? mid) < room) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Where a bent box's lines wrap, as the engine is told: its room, and a little more. */
export const wrapAt = (bend: Bend): number => bend.room * SLACK;

/** How tall a bent box's frame is, for words that are `tall` when straight. */
export function bentTall(bend: Bend, tall: number): number {
  if (bend.kind === 'waves') return tall + 2 * bend.high;
  const inner = Math.max(0, bend.outer - tall);
  const cos = Math.cos(bend.sweep / 2);
  // Up to half way round, the frame ends where the innermost line's ends are; past it, where the outer edge's are.
  return bend.sweep <= Math.PI ? bend.outer - inner * cos : bend.outer * (1 - cos);
}

/** The middle of an arc's circle, in its frame, whose top left corner is 0, 0. */
export function bendMiddle(bend: Arc, tall: number): { x: number; y: number } {
  return { x: bend.wide / 2, y: bend.up ? bend.outer : bentTall(bend, tall) - bend.outer };
}

/** The radius of the circle through the middle of one of an arc's lines: the first is line 0. */
export function lineRadius(bend: Arc, line: number, lines: number): number {
  const fromOuter = bend.up ? line : lines - 1 - line;
  // Lines that would reach the middle of the circle, or pass it, stay a little way out.
  return Math.max(bend.outer - (fromOuter + 0.5) * bend.lineTall, bend.lineTall / 4);
}

/** The radius of the circle one of an arc's lines has its letters spaced along: nearer the middle than its own. */
export function spacingRadius(bend: Arc, line: number, lines: number): number {
  return Math.max(lineRadius(bend, line, lines) - bend.stand, bend.lineTall / 4);
}

/** A spot on a bent line: where it is in the frame, and how far it's turned there (radians, clockwise). */
export interface BentSpot {
  readonly x: number;
  readonly y: number;
  readonly turn: number;
}

/**
 * Where a spot on a straight line lands once the box is bent: `along` the line from the left end of its room, and
 * `down` from the line's own middle (above it is less than 0). `tall` is the words' height when straight.
 */
export function bentSpot(
  bend: Bend,
  tall: number,
  line: number,
  lines: number,
  along: number,
  down = 0,
): BentSpot {
  if (bend.kind === 'waves') {
    const pace = (ONE_WAVE * bend.count) / bend.wide;
    const through = waveAt(bend.steep, along * pace);
    // Up the page is less: a rising wave takes its line up first.
    const way = bend.up ? -1 : 1;
    const turn = Math.atan(way * bend.steep * Math.cos(through));
    return {
      x: through / pace - down * Math.sin(turn),
      y:
        bend.high +
        (line + 0.5) * bend.lineTall +
        way * bend.high * Math.sin(through) +
        down * Math.cos(turn),
      turn,
    };
  }
  const middle = bendMiddle(bend, tall);
  const through = lineRadius(bend, line, lines);
  const turn = (along - bend.room / 2) / spacingRadius(bend, line, lines);
  // Down the page is in towards the middle of an arch, and out from the middle of a dip.
  const r = bend.up ? through - down : through + down;
  return bend.up
    ? { x: middle.x + r * Math.sin(turn), y: middle.y - r * Math.cos(turn), turn }
    : { x: middle.x + r * Math.sin(turn), y: middle.y + r * Math.cos(turn), turn: -turn };
}

/**
 * The angles a stretch of one of an arc's lines runs between, as a canvas draws an arc: from `from` to `to` along
 * the line, and whether that is anticlockwise. Its radius is the line's own (`lineRadius`), moved in or out by
 * whoever draws.
 */
export function bentArc(
  bend: Arc,
  line: number,
  lines: number,
  from: number,
  to: number,
): { start: number; end: number; back: boolean } {
  const along = spacingRadius(bend, line, lines);
  const a = (from - bend.room / 2) / along;
  const b = (to - bend.room / 2) / along;
  return bend.up
    ? { start: -Math.PI / 2 + a, end: -Math.PI / 2 + b, back: false }
    : { start: Math.PI / 2 - a, end: Math.PI / 2 - b, back: true };
}

// ---------------------------------------------------------------------------------------------------- changing

type Bendable = Pick<TextLayer, 'x' | 'y' | 'width' | 'rotation'> & BentWords;

/**
 * A bent box's change: where it sits, how wide it is, and every setting a bend has, each named. A type, not an
 * interface, so it's handed over wherever a change to a thing is.
 */
export type BendChange = {
  x: number;
  y: number;
  width: number;
  curve: number | undefined;
  wave: number | undefined;
  waves: number | undefined;
};

/**
 * A box of words bent another way, as a change to it. Its lines keep their room, so words that filled the box still
 * do, and it stays where it is on the page: its top where it was, and its middle.
 */
function bentTo(
  l: Bendable,
  to: { curve?: number; wave?: number; waves?: number },
  leastWide: number,
): BendChange {
  const room = bendOf(l.width, l)?.room ?? l.width;
  const next = { size: l.size, lineHeight: l.lineHeight, ...to };
  const wide = clamp(wideForRoom(room, next), leastWide, 20_000);
  return {
    ...widthInPlace(l, 'center', tidy(wide)),
    curve: to.curve,
    wave: to.wave,
    waves: to.waves,
  };
}

/** A box of words curved as far as `curve`, as a change to it (`bentTo`): no longer wavy. 0 straightens it. */
export function curvedTo(l: Bendable, curve: number, leastWide = 20): BendChange {
  const to = curveOf(curve);
  return bentTo(l, to ? { curve: tidy(to) } : {}, leastWide);
}

/**
 * A box of words made as wavy as `wave`, as a change to it (`bentTo`): no longer curved. `waves` is how many cross
 * it; left out, as many as it has now. 0 straightens it.
 */
export function wavyTo(l: Bendable, wave: number, waves?: number, leastWide = 20): BendChange {
  const to = waveOf(wave);
  return bentTo(l, to ? { wave: tidy(to), waves: wavesOf(waves ?? l.waves) } : {}, leastWide);
}

/** How wide a bent box is made to fit its words: room for its widest line, and no more. */
export const fitWideOf = (widestLine: number, words: BentWords): number =>
  wideForRoom(widestLine, words);
