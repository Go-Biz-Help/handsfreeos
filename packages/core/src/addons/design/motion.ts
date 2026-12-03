/**
 * How a design's things move when it plays (docs/designstudio.md, "Motion"): how a thing comes in, what it does
 * while it shows, how it goes out, and how one page gives way to the next. Every one is worked out here by sums of
 * our own, as where a thing is at a moment (`poseAt`): moved, turned, made bigger or smaller and faded, from where it
 * rests on the page. The editor's Play, the tiles that show each one and a video all read the same sums, so none of
 * them moves a thing a second way.
 *
 * A drawing keeps only what a person picked (`Motion`): which way in, when, what it does meanwhile, which way out
 * and how fast. Nothing that's worked out is kept. A picture of a design, a PDF and a file the worker draws show
 * every thing at rest.
 *
 * It never reads ./doc.ts: the drawing's shapes are built from these kinds, so it's the other way round. What a
 * drawing as a whole needs (its pages in order, what's showing at a moment) is in ./film.ts. Browser-safe and pure.
 */
import { z } from 'zod';
import { turnedBox, type Box, type PageSize } from './layout';

// ------------------------------------------------------------------------------------------------ the kinds

/**
 * How a thing comes in. Going out, it does the same backwards. The last five are for words alone: they bring a box
 * of words in a letter, a word or a line at a time.
 *
 * A key is kept in drawings and said to the Assistant: never rename, reuse or remove one. A new one goes at the end
 * of its part of the list.
 */
export const MOTION_INS = [
  'fade',
  'rise',
  'drop',
  'left',
  'right',
  'grow',
  'settle',
  'pop',
  'bounce',
  'spin',
  'swing',
  'flip',
  'unfold',
  'fly',
  'drift',
  'type',
  'letters',
  'words',
  'lines',
  'hop',
] as const;
export type MotionIn = (typeof MOTION_INS)[number];

/** The ways in that only a box of words has. */
export const WORD_MOTIONS = ['type', 'letters', 'words', 'lines', 'hop'] as const;
export type WordMotion = (typeof WORD_MOTIONS)[number];
export const isWordMotion = (kind: string | undefined): kind is WordMotion =>
  (WORD_MOTIONS as readonly string[]).includes(kind ?? '');
/** The ways in anything has. */
export const THING_MOTIONS: readonly MotionIn[] = MOTION_INS.filter((k) => !isWordMotion(k));
/** What a way in for words alone is played as on a thing that isn't words. */
export const WORD_MOTION_ELSE: MotionIn = 'rise';

/** What a thing does for as long as it shows. Kept and said like the ways in. */
export const MOTION_LOOPS = [
  'pulse',
  'float',
  'sway',
  'turn',
  'blink',
  'shake',
  'beat',
  'wobble',
] as const;
export type MotionLoop = (typeof MOTION_LOOPS)[number];

/** How fast a thing's motion is. A drawing keeps `slow` or `fast`; left out, it's neither. */
export const MOTION_PACES = ['slow', 'medium', 'fast'] as const;
export type MotionPace = (typeof MOTION_PACES)[number];

/**
 * How a thing's speed changes on its way in or out. Left out, each way has its own (most come fast and settle
 * gently). It means the same going out as coming in: `up` leaves slowly and is gone fast. Kept and said like the rest.
 */
export const MOTION_RAMPS = ['steady', 'up', 'down', 'both'] as const;
export type MotionRamp = (typeof MOTION_RAMPS)[number];

/** How a page gives way to the one after it. Left out: the next page is simply there. Kept and said like the rest. */
export const PAGE_TURNS = ['fade', 'slide', 'push', 'up', 'zoom', 'wipe'] as const;
export type PageTurn = (typeof PAGE_TURNS)[number];

export const MOTION_IN_NAMES: Readonly<Record<MotionIn, string>> = {
  fade: 'Fade',
  rise: 'Rise',
  drop: 'Drop',
  left: 'From the left',
  right: 'From the right',
  grow: 'Grow',
  settle: 'Settle',
  pop: 'Pop',
  bounce: 'Bounce',
  spin: 'Spin',
  swing: 'Swing',
  flip: 'Flip',
  unfold: 'Unfold',
  fly: 'Fly in',
  drift: 'Drift',
  type: 'Typed',
  letters: 'Letter by letter',
  words: 'Word by word',
  lines: 'Line by line',
  hop: 'Hop',
};

/** The same ways, named for going out: each is its way in played backwards. */
export const MOTION_OUT_NAMES: Readonly<Record<MotionIn, string>> = {
  fade: 'Fade',
  rise: 'Sink',
  drop: 'Lift',
  left: 'To the left',
  right: 'To the right',
  grow: 'Shrink',
  settle: 'Swell',
  pop: 'Pop',
  bounce: 'Bounce',
  spin: 'Spin',
  swing: 'Swing',
  flip: 'Flip',
  unfold: 'Fold up',
  fly: 'Fly out',
  drift: 'Drift',
  type: 'Rubbed out',
  letters: 'Letter by letter',
  words: 'Word by word',
  lines: 'Line by line',
  hop: 'Hop',
};

/** What each way in does, in a few words: for a tile's hint, and for the Assistant. */
export const MOTION_IN_SAYS: Readonly<Record<MotionIn, string>> = {
  fade: 'fades in where it is',
  rise: 'comes up from a little below',
  drop: 'comes down from a little above',
  left: 'slides in from the left',
  right: 'slides in from the right',
  grow: 'grows from small',
  settle: 'comes down to size from big',
  pop: 'springs out past its size and back',
  bounce: 'drops in and bounces',
  spin: 'turns as it grows',
  swing: 'swings like a sign and comes to rest',
  flip: 'turns over like a card',
  unfold: 'opens downward from its top edge',
  fly: 'flies in from off the page',
  drift: 'glides in slowly',
  type: 'a letter at a time, as if typed',
  letters: 'each letter fades up after the last',
  words: 'a word at a time',
  lines: 'a line at a time',
  hop: 'each letter hops in after the last',
};

export const MOTION_LOOP_NAMES: Readonly<Record<MotionLoop, string>> = {
  pulse: 'Pulse',
  float: 'Float',
  sway: 'Sway',
  turn: 'Turn',
  blink: 'Blink',
  shake: 'Shake',
  beat: 'Heartbeat',
  wobble: 'Wobble',
};

export const MOTION_LOOP_SAYS: Readonly<Record<MotionLoop, string>> = {
  pulse: 'grows and shrinks a little',
  float: 'bobs up and down',
  sway: 'tilts from side to side',
  turn: 'keeps turning round',
  blink: 'fades out and back',
  shake: 'gives a quick shake, then rests',
  beat: 'two quick beats, then a rest',
  wobble: 'squashes and stretches like jelly',
};

export const MOTION_PACE_NAMES: Readonly<Record<MotionPace, string>> = {
  slow: 'Slow',
  medium: 'Medium',
  fast: 'Fast',
};

export const MOTION_RAMP_NAMES: Readonly<Record<MotionRamp, string>> = {
  steady: 'Steady',
  up: 'Speeds up',
  down: 'Slows down',
  both: 'Slow at both ends',
};

export const MOTION_RAMP_SAYS: Readonly<Record<MotionRamp, string>> = {
  steady: 'the same speed all the way',
  up: 'starts slowly and ends fast',
  down: 'starts fast and comes gently to rest',
  both: 'starts slowly, goes fast in the middle and ends slowly',
};

export const PAGE_TURN_NAMES: Readonly<Record<PageTurn, string>> = {
  fade: 'Fade',
  slide: 'Slide over',
  push: 'Push',
  up: 'Push up',
  zoom: 'Zoom',
  wipe: 'Wipe',
};

export const PAGE_TURN_SAYS: Readonly<Record<PageTurn, string>> = {
  fade: 'this page fades into the next',
  slide: 'the next page slides in over this one',
  push: 'the next page pushes this one off to the left',
  up: 'the next page pushes this one up and away',
  zoom: 'this page grows and fades off the next',
  wipe: 'the next page is uncovered from left to right',
};

// ------------------------------------------------------------------------------------------------ what's kept

/**
 * The latest a thing can start coming in or going out, in seconds after its page starts: as long as a page can show
 * (30 until part 19, when a page could hold a video clip).
 */
export const MOTION_AT_MOST = 180;
/** The least and the most a way in or out can be told to take, in seconds. */
export const MOTION_FOR_LEAST = 0.1;
export const MOTION_FOR_MOST = 10;
/**
 * How long a page shows when nobody has said, and the least and the most it can, in seconds. The most is as long as a
 * video clip, and a video of a design, can be, so a clip is seen whole on its page (it was 30 until part 19).
 */
export const PAGE_SECONDS = 5;
export const PAGE_SECONDS_LEAST = 1;
export const PAGE_SECONDS_MOST = 180;
/** How long one page takes to give way to the next, in seconds: never more than half of the page coming. */
export const TURN_SECONDS = 0.7;

/**
 * How a thing moves when its design plays. Every part is left out until a person picks it, so a drawing saved
 * before motion has none and reads as it did.
 */
export const Motion = z.object({
  /** How it comes in. Left out: it's there from the start of its page. */
  in: z.enum(MOTION_INS).optional(),
  /** When it starts coming in, in seconds after its page starts. Left out: at once. Read only with `in`. */
  at: z.number().min(0).max(MOTION_AT_MOST).optional(),
  /** What it does for as long as it shows. */
  loop: z.enum(MOTION_LOOPS).optional(),
  /** How it goes out before its page ends: a way in, played backwards. Left out: it stays to the end. */
  out: z.enum(MOTION_INS).optional(),
  /** Left out: medium. */
  pace: z.enum(['slow', 'fast']).optional(),
  /** How long coming in takes, in seconds. Left out: the way's own time at its pace. Read only with `in`. */
  inFor: z.number().min(MOTION_FOR_LEAST).max(MOTION_FOR_MOST).optional(),
  /**
   * When it starts going out, in seconds after its page starts, and it's gone from then on. Left out (or 0): just
   * in time to be gone as its page ends. Read only with `out`.
   */
  outAt: z.number().min(0).max(MOTION_AT_MOST).optional(),
  /** How long going out takes, in seconds. Left out: the way's own time at its pace. Read only with `out`. */
  outFor: z.number().min(MOTION_FOR_LEAST).max(MOTION_FOR_MOST).optional(),
  /** How its speed changes on the way in and the way out. Left out: each way's own. */
  ramp: z.enum(MOTION_RAMPS).optional(),
});
export type Motion = z.infer<typeof Motion>;

/** A hundredth of a second is as fine as a time is kept: fine enough to land on a beat of any song. */
const hundredth = (n: number): number => Math.round(n * 100) / 100;

/**
 * A thing's motion as a drawing keeps it: nothing that says nothing. Undefined when there's none left, so a thing
 * that doesn't move carries no mark of it. `words` says whether the thing is a box of words: on anything else a way
 * in for words alone becomes the one it would be played as.
 */
export function tidyMotion(
  m:
    | {
        readonly in?: MotionIn | undefined;
        readonly at?: number | undefined;
        readonly loop?: MotionLoop | undefined;
        readonly out?: MotionIn | undefined;
        readonly pace?: MotionPace | undefined;
        readonly inFor?: number | undefined;
        readonly outAt?: number | undefined;
        readonly outFor?: number | undefined;
        readonly ramp?: MotionRamp | undefined;
      }
    | undefined,
  words = true,
): Motion | undefined {
  if (!m) return undefined;
  const own = (kind: MotionIn | undefined): MotionIn | undefined =>
    kind && !words && isWordMotion(kind) ? WORD_MOTION_ELSE : kind;
  const comesIn = own(m.in);
  const goesOut = own(m.out);
  const at = comesIn ? Math.min(MOTION_AT_MOST, Math.max(0, hundredth(m.at ?? 0))) : 0;
  // A time it takes is kept as finely; one that isn't a time (none, or 0) is the way's own.
  const takes = (n: number | undefined): number | undefined =>
    n !== undefined && n > 0
      ? Math.min(MOTION_FOR_MOST, Math.max(MOTION_FOR_LEAST, hundredth(n)))
      : undefined;
  const inFor = comesIn ? takes(m.inFor) : undefined;
  const outFor = goesOut ? takes(m.outFor) : undefined;
  const outAt =
    goesOut && m.outAt !== undefined && hundredth(m.outAt) > 0
      ? Math.min(MOTION_AT_MOST, hundredth(m.outAt))
      : undefined;
  const kept: Motion = {
    ...(comesIn ? { in: comesIn } : {}),
    ...(at > 0 ? { at } : {}),
    ...(m.loop ? { loop: m.loop } : {}),
    ...(goesOut ? { out: goesOut } : {}),
    ...(m.pace === 'slow' || m.pace === 'fast' ? { pace: m.pace } : {}),
    ...(inFor !== undefined ? { inFor } : {}),
    ...(outAt !== undefined ? { outAt } : {}),
    ...(outFor !== undefined ? { outFor } : {}),
    // A ramp is how a way in or out goes: with neither, there's nothing for it to say.
    ...(m.ramp && (comesIn || goesOut) ? { ramp: m.ramp } : {}),
  };
  return kept.in || kept.loop || kept.out ? kept : undefined;
}

/** How fast a motion's pace is: what its usual length is multiplied by. */
const PACE_TIMES: Readonly<Record<MotionPace, number>> = { slow: 1.6, medium: 1, fast: 0.6 };

/** How long each way in takes at a medium pace, in seconds. For words alone it's worked out (`wordSeconds`). */
const IN_SECONDS: Readonly<Record<Exclude<MotionIn, WordMotion>, number>> = {
  fade: 0.6,
  rise: 0.7,
  drop: 0.7,
  left: 0.7,
  right: 0.7,
  grow: 0.6,
  settle: 0.6,
  pop: 0.6,
  bounce: 1,
  spin: 0.8,
  swing: 1.3,
  flip: 0.7,
  unfold: 0.6,
  fly: 0.8,
  drift: 1.6,
};

/** How long each thing a way for words moves takes (a letter, a word, a line), and how long after the last the next starts. */
const WORD_EACH: Readonly<Record<WordMotion, number>> = {
  type: 0.05,
  letters: 0.4,
  words: 0.45,
  lines: 0.5,
  hop: 0.45,
};
const WORD_STEP: Readonly<Record<WordMotion, number>> = {
  type: 0.05,
  letters: 0.04,
  words: 0.16,
  lines: 0.3,
  hop: 0.05,
};
/** The longest a box of words takes to come in at a medium pace, however much it says. */
const WORD_MOST: Readonly<Record<WordMotion, number>> = {
  type: 3.5,
  letters: 3,
  words: 4,
  lines: 4,
  hop: 3,
};

/** What a box of words is counted in, for a way in that goes a piece at a time. */
export interface WordUnits {
  readonly letters: number;
  readonly words: number;
  readonly lines: number;
}

/** A fair count from the words alone, where nothing has laid them out: a line for each one typed. */
export function unitsOf(text: string): WordUnits {
  const lines = text.split('\n');
  return {
    letters: Math.max(1, [...text.replace(/\n/g, '')].length),
    words: Math.max(1, text.split(/\s+/).filter(Boolean).length),
    lines: Math.max(1, lines.length),
  };
}

/** Which count a way for words goes by. */
export const wordUnit = (kind: WordMotion): keyof WordUnits =>
  kind === 'words' ? 'words' : kind === 'lines' ? 'lines' : 'letters';

/** How long a way for words takes at a medium pace for this many pieces. */
function wordSeconds(kind: WordMotion, pieces: number): number {
  const n = Math.max(1, pieces);
  return Math.min(WORD_MOST[kind], Math.max(0.4, WORD_EACH[kind] + WORD_STEP[kind] * (n - 1)));
}

/** How long a way in takes, in seconds. A way for words takes longer the more there is to bring in. */
export function inSeconds(kind: MotionIn, pace: MotionPace = 'medium', units?: WordUnits): number {
  const base = isWordMotion(kind)
    ? wordSeconds(kind, (units ?? { letters: 12, words: 3, lines: 1 })[wordUnit(kind)])
    : IN_SECONDS[kind];
  return base * PACE_TIMES[pace];
}

/** How long one round of what a thing does while it shows takes at a medium pace, in seconds. */
const LOOP_SECONDS: Readonly<Record<MotionLoop, number>> = {
  pulse: 1.6,
  float: 3,
  sway: 2.4,
  turn: 6,
  blink: 1.4,
  shake: 2,
  beat: 1.4,
  wobble: 1.2,
};
export const loopSeconds = (kind: MotionLoop, pace: MotionPace = 'medium'): number =>
  LOOP_SECONDS[kind] * PACE_TIMES[pace];

// ------------------------------------------------------------------------------------------------ when

/** When a thing comes in and goes out on a page that shows for `seconds`. */
export interface MotionSpan {
  readonly inFrom: number;
  readonly inTo: number;
  readonly outFrom: number;
  readonly outTo: number;
}

/** How long a thing takes to come in: the time it was told, or its way's own at its pace. 0 with no way in. */
export const comesInFor = (m: Motion | undefined, units?: WordUnits): number =>
  m?.in ? (m.inFor ?? inSeconds(m.in, m.pace ?? 'medium', units)) : 0;
/** How long a thing takes to go out: the time it was told, or its way's own at its pace. 0 with no way out. */
export const goesOutFor = (m: Motion | undefined, units?: WordUnits): number =>
  m?.out ? (m.outFor ?? inSeconds(m.out, m.pace ?? 'medium', units)) : 0;

/**
 * A thing's times on its page. It starts coming in no later than a moment before the page ends, and it's in before
 * it starts going out: on a short page the way out gets what's left. It goes out when it's told to (`outAt`), and
 * is gone from then on; told nothing, it goes out just in time to be gone as the page ends.
 */
export function motionSpan(m: Motion | undefined, seconds: number, units?: WordUnits): MotionSpan {
  const inFrom = m?.in ? Math.min(m.at ?? 0, Math.max(0, seconds - 0.2)) : 0;
  const inTo = m?.in ? Math.min(seconds, inFrom + comesInFor(m, units)) : inFrom;
  if (!m?.out) return { inFrom, inTo, outFrom: seconds, outTo: seconds };
  const takes = goesOutFor(m, units);
  const outFrom = Math.max(
    inTo,
    m.outAt === undefined ? seconds - takes : Math.min(m.outAt, Math.max(0, seconds - 0.1)),
  );
  return { inFrom, inTo, outFrom, outTo: Math.min(seconds, outFrom + takes) };
}

// ------------------------------------------------------------------------------------------------ where

/** Where a thing is at a moment, from where it rests. */
export interface Pose {
  /** Moved across and down the page, in the page's units. */
  readonly dx: number;
  readonly dy: number;
  /** Moved along its own width and height, turned as it is. */
  readonly lx: number;
  readonly ly: number;
  /** Turned this many degrees more, about its middle. */
  readonly turn: number;
  /** This many times its width and its height, about its middle. */
  readonly sx: number;
  readonly sy: number;
  /** How much of it shows, of what it shows at rest. */
  readonly alpha: number;
}
export const REST: Pose = { dx: 0, dy: 0, lx: 0, ly: 0, turn: 0, sx: 1, sy: 1, alpha: 1 };
const HIDDEN: Pose = { ...REST, alpha: 0 };

/** A size so small it can't be seen, and still a size: the engine can't draw at none. */
const SPECK = 0.001;

const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));
/** Fast at first, then gently to rest. */
export const easeOut = (p: number): number => 1 - (1 - clamp01(p)) ** 3;
/** Gently off, fast in the middle, gently to rest. */
export const easeInOut = (p: number): number => {
  const t = clamp01(p);
  return t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
};
/** To rest by way of a little too far. */
const backOut = (p: number): number => {
  const t = clamp01(p) - 1;
  const more = 1.70158;
  return 1 + (more + 1) * t ** 3 + more * t ** 2;
};
/** To rest like a dropped ball: three bounces, each lower. */
const bounceOut = (p: number): number => {
  const n = 7.5625;
  const d = 2.75;
  let t = clamp01(p);
  if (t < 1 / d) return n * t * t;
  if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
  if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
  return n * (t -= 2.625 / d) * t + 0.984375;
};
/** Shows almost at once: a thing that moves in is seen moving. */
const soon = (p: number, by = 2.5): number => Math.min(1, clamp01(p) * by);

/**
 * How far along a way in is, `p` of the way through its time, for a way that simply goes from away to rest: fast
 * then gently unless a ramp says otherwise.
 */
const along = (p: number, ramp: MotionRamp | undefined): number =>
  ramp === 'steady'
    ? clamp01(p)
    : ramp === 'up'
      ? clamp01(p) ** 3
      : ramp === 'both'
        ? easeInOut(p)
        : easeOut(p);
/**
 * The moment a way with a shape of its own is at (a bounce, a pop, a swing, a fade, letters one after another),
 * `p` of the way through its time: its own shape is kept, and a ramp hurries or holds back the time it's played in.
 */
export const rampTime = (p: number, ramp: MotionRamp | undefined): number => {
  const t = clamp01(p);
  return ramp === 'up'
    ? t * t
    : ramp === 'down'
      ? 1 - (1 - t) ** 2
      : ramp === 'both'
        ? t * t * (3 - 2 * t)
        : t;
};
/** A ramp as it's played on a way out, which is a way in backwards: it means the same thing going as coming. */
const leaving = (ramp: MotionRamp | undefined): MotionRamp | undefined =>
  ramp === 'up' ? 'down' : ramp === 'down' ? 'up' : ramp;

/** What a thing's pose is worked out on: its page, how long that shows, and its own size as it's drawn. */
export interface MotionStage {
  readonly page: PageSize;
  /** How long its page shows, in seconds. */
  readonly seconds: number;
  /** Its own width and height as drawn, before it's turned: a box of words as tall as its words came out. */
  readonly width: number;
  readonly height: number;
  /** For a box of words: what it counts, as it was laid out. */
  readonly units?: WordUnits;
}

/** A thing, as far as its motion needs to know one. */
export interface MovingThing {
  readonly x: number;
  readonly y: number;
  readonly rotation: number;
  readonly kind?: string;
  readonly motion?: Motion | undefined;
}

/** How far a short move goes: a share of the page's shorter side, so it looks the same on a card and a poster. */
const reach = (page: PageSize): number => 0.08 * Math.min(page.width, page.height);

/**
 * A thing's motion as it's played on it: a way for words alone is another on anything else, for as long as that one
 * takes. A drawing keeps it that way already (`tidyMotion`); this is for one that was handed over as it was picked.
 */
function playedOn(thing: MovingThing): Motion | undefined {
  const m = thing.motion;
  if (!m || thing.kind === 'text' || !(isWordMotion(m.in) || isWordMotion(m.out))) return m;
  return {
    ...m,
    ...(isWordMotion(m.in) ? { in: WORD_MOTION_ELSE } : {}),
    ...(isWordMotion(m.out) ? { out: WORD_MOTION_ELSE } : {}),
  };
}

/** A way in, `p` of the way through it: 0 is before it starts, 1 is at rest. */
function coming(
  kind: MotionIn,
  p: number,
  thing: MovingThing,
  on: MotionStage,
  ramp?: MotionRamp,
): Pose {
  const e = along(p, ramp);
  // For the ways with a shape of their own.
  const w = rampTime(p, ramp);
  const far = reach(on.page);
  switch (kind) {
    case 'fade':
      return { ...REST, alpha: w };
    case 'rise':
      return { ...REST, dy: (1 - e) * far, alpha: soon(p) };
    case 'drop':
      return { ...REST, dy: -(1 - e) * far, alpha: soon(p) };
    case 'left':
      return { ...REST, dx: -(1 - e) * 2 * far, alpha: soon(p) };
    case 'right':
      return { ...REST, dx: (1 - e) * 2 * far, alpha: soon(p) };
    case 'grow': {
      const s = 0.6 + 0.4 * e;
      return { ...REST, sx: s, sy: s, alpha: soon(p) };
    }
    case 'settle': {
      const s = 1.4 - 0.4 * e;
      return { ...REST, sx: s, sy: s, alpha: soon(p) };
    }
    case 'pop': {
      const s = Math.max(SPECK, backOut(w));
      return { ...REST, sx: s, sy: s, alpha: soon(p, 4) };
    }
    case 'bounce':
      return { ...REST, dy: -(1 - bounceOut(w)) * 3 * far, alpha: soon(p, 8) };
    case 'spin': {
      const s = 0.4 + 0.6 * e;
      return { ...REST, turn: -(1 - e) * 180, sx: s, sy: s, alpha: soon(p) };
    }
    case 'swing':
      return { ...REST, turn: 28 * Math.cos(w * Math.PI * 3) * (1 - w) ** 2, alpha: soon(p, 6) };
    case 'flip':
      return { ...REST, sx: Math.max(SPECK, e), alpha: soon(p, 10) };
    case 'unfold': {
      const s = Math.max(SPECK, e);
      // From its top edge: its middle is that much higher up its own height.
      return { ...REST, sy: s, ly: (-(1 - s) * on.height) / 2, alpha: soon(p, 10) };
    }
    case 'fly': {
      // From off the page, on the side it's nearer.
      const box = turnedBox(thing.x, thing.y, on.width, on.height, thing.rotation);
      const edge = 0.02 * on.page.width;
      const off =
        box.x + box.width / 2 < on.page.width / 2
          ? -(box.x + box.width) - edge
          : on.page.width - box.x + edge;
      return { ...REST, dx: (1 - e) * off };
    }
    case 'drift':
      return { ...REST, dx: -(1 - e) * 3 * far, alpha: w };
    // Words that come in a piece at a time stay where they are: their letters do the moving (`lettersAt`).
    case 'type':
    case 'letters':
    case 'words':
    case 'lines':
    case 'hop':
      return REST;
  }
}

/** A hump from 0 up to 1 and back, `wide` of a round long, starting `from` of the way through it. */
const hump = (f: number, from: number, wide: number): number => {
  const u = (f - from) / wide;
  return u <= 0 || u >= 1 ? 0 : Math.sin(Math.PI * u) ** 2;
};

/** What a thing does while it shows, `rounds` rounds into it. Every one starts from rest. */
function looping(kind: MotionLoop, rounds: number, on: MotionStage): Pose {
  const f = rounds - Math.floor(rounds);
  const wave = Math.sin(2 * Math.PI * f);
  const far = reach(on.page);
  switch (kind) {
    case 'pulse': {
      const s = 1 + 0.05 * wave;
      return { ...REST, sx: s, sy: s };
    }
    case 'float':
      return { ...REST, dy: -0.15 * far * wave };
    case 'sway':
      return { ...REST, turn: 4 * wave };
    case 'turn':
      return { ...REST, turn: 360 * rounds };
    case 'blink':
      return { ...REST, alpha: 0.35 + 0.65 * (0.5 + 0.5 * Math.cos(2 * Math.PI * f)) };
    case 'shake': {
      // Four quick shakes dying away in the first two fifths of a round, then still.
      const u = f / 0.4;
      return { ...REST, dx: u < 1 ? 0.12 * far * Math.sin(2 * Math.PI * 4 * u) * (1 - u) : 0 };
    }
    case 'beat': {
      const s = 1 + 0.08 * (hump(f, 0, 0.16) + 0.6 * hump(f, 0.2, 0.16));
      return { ...REST, sx: s, sy: s };
    }
    case 'wobble':
      return { ...REST, sx: 1 + 0.04 * wave, sy: 1 - 0.04 * wave };
  }
}

const both = (a: Pose, b: Pose): Pose => ({
  dx: a.dx + b.dx,
  dy: a.dy + b.dy,
  lx: a.lx + b.lx,
  ly: a.ly + b.ly,
  turn: a.turn + b.turn,
  sx: a.sx * b.sx,
  sy: a.sy * b.sy,
  alpha: a.alpha * b.alpha,
});

/**
 * Where a thing is `t` seconds into its page. Before it starts coming in, and once it's gone out, it can't be seen.
 * What it does while it shows starts as it finishes coming in, from rest, and carries on to the end, so nothing
 * jumps as one motion hands over to the next.
 */
export function poseAt(thing: MovingThing, t: number, on: MotionStage): Pose {
  const m = playedOn(thing);
  if (!m || (!m.in && !m.loop && !m.out)) return REST;
  const span = motionSpan(m, on.seconds, on.units);
  let pose = REST;
  if (m.in) {
    if (t < span.inFrom) return HIDDEN;
    if (t < span.inTo)
      pose = coming(m.in, (t - span.inFrom) / (span.inTo - span.inFrom), thing, on, m.ramp);
  }
  if (m.out && t >= span.outFrom) {
    const gone = span.outTo > span.outFrom ? (t - span.outFrom) / (span.outTo - span.outFrom) : 1;
    if (gone >= 1) return HIDDEN;
    pose = both(pose, coming(m.out, 1 - gone, thing, on, leaving(m.ramp)));
  }
  if (m.loop && t >= span.inTo)
    pose = both(pose, looping(m.loop, (t - span.inTo) / loopSeconds(m.loop, m.pace), on));
  return pose;
}

/** Words coming in or going out a piece at a time: which way, and how much of it has played (1 is all of it in). */
export interface LettersPlay {
  readonly kind: WordMotion;
  readonly p: number;
}

/**
 * For a box of words `t` seconds into its page: the way its letters are coming in or going out just now, or null
 * when they're all simply there (or the whole box is hidden, which `poseAt` says).
 */
export function lettersAt(thing: MovingThing, t: number, on: MotionStage): LettersPlay | null {
  const m = thing.motion;
  if (!m || thing.kind !== 'text') return null;
  const span = motionSpan(m, on.seconds, on.units);
  if (isWordMotion(m.in) && t >= span.inFrom && t < span.inTo)
    return { kind: m.in, p: rampTime((t - span.inFrom) / (span.inTo - span.inFrom), m.ramp) };
  if (isWordMotion(m.out) && t >= span.outFrom && t < span.outTo)
    return {
      kind: m.out,
      p: rampTime(1 - (t - span.outFrom) / (span.outTo - span.outFrom), leaving(m.ramp)),
    };
  return null;
}

/** Where one letter is, from where it rests: moved, in the page's units, and how much of it shows. */
export interface LetterPose {
  readonly dx: number;
  readonly dy: number;
  readonly alpha: number;
}
const LETTER_REST: LetterPose = { dx: 0, dy: 0, alpha: 1 };

/**
 * Where a letter is while its words come in a piece at a time. `piece` is which letter, word or line it's in,
 * counted from 0, of `pieces`; `size` is the words' size. The pieces start one after another and overlap, so the
 * last comes to rest exactly as the whole way in ends.
 */
export function letterPose(
  play: LettersPlay,
  piece: number,
  pieces: number,
  size: number,
): LetterPose {
  const n = Math.max(1, pieces);
  const p = clamp01(play.p);
  if (play.kind === 'type')
    return Math.floor(p * n + 1e-9) > piece ? LETTER_REST : { dx: 0, dy: 0, alpha: 0 };
  // How much of the whole one piece takes, and where this one starts in it.
  const share = Math.min(1, WORD_EACH[play.kind] / wordSeconds(play.kind, n));
  const from = n > 1 ? ((1 - share) * piece) / (n - 1) : 0;
  const own = clamp01((p - from) / share);
  if (own >= 1) return LETTER_REST;
  if (own <= 0) return { dx: 0, dy: 0, alpha: 0 };
  if (play.kind === 'hop') return { dx: 0, dy: -0.45 * size * Math.sin(Math.PI * own), alpha: 1 };
  const lift = play.kind === 'letters' ? 0.35 : play.kind === 'words' ? 0.5 : 0.6;
  return { dx: 0, dy: (1 - easeOut(own)) * lift * size, alpha: soon(own, 2) };
}

/** What the engine is told of a thing at a moment: where its corner is, how far it's turned, its size and how much shows. */
export interface PosedAttrs {
  readonly x: number;
  readonly y: number;
  readonly rotation: number;
  readonly scaleX: number;
  readonly scaleY: number;
  readonly opacity: number;
}

/**
 * A pose as the engine draws it. A thing is kept by its top left corner and turns about it, so a thing turned or
 * resized about its middle has its corner worked out: its middle stays where the pose puts it.
 */
export function posedAttrs(
  thing: {
    readonly x: number;
    readonly y: number;
    readonly rotation: number;
    readonly opacity: number;
  },
  width: number,
  height: number,
  pose: Pose,
): PosedAttrs {
  const at = (degrees: number, x: number, y: number): { x: number; y: number } => {
    const r = (degrees * Math.PI) / 180;
    return { x: x * Math.cos(r) - y * Math.sin(r), y: x * Math.sin(r) + y * Math.cos(r) };
  };
  const cx = width / 2;
  const cy = height / 2;
  // Its middle on the page, moved as the pose says; then back from there to the corner of what's drawn.
  const middle = at(thing.rotation, cx + pose.lx, cy + pose.ly);
  const corner = at(thing.rotation + pose.turn, pose.sx * cx, pose.sy * cy);
  return {
    x: thing.x + pose.dx + middle.x - corner.x,
    y: thing.y + pose.dy + middle.y - corner.y,
    rotation: thing.rotation + pose.turn,
    scaleX: pose.sx,
    scaleY: pose.sy,
    opacity: thing.opacity * clamp01(pose.alpha),
  };
}

// ------------------------------------------------------------------------------------------------ one page to the next

/** Where a page's picture is put while one page gives way to the next: its corner, its size, how much shows. */
export interface PagePlaced {
  readonly x: number;
  readonly y: number;
  readonly scale: number;
  readonly alpha: number;
  /** Only this part of the frame is drawn on. */
  readonly clip?: Box;
}

/** Both pages, `p` of the way through a turn: the page leaving (`from`), the page coming (`to`), and which is on top. */
export interface TurnPlan {
  readonly from: PagePlaced;
  readonly to: PagePlaced;
  readonly top: 'from' | 'to';
}

const HERE: PagePlaced = { x: 0, y: 0, scale: 1, alpha: 1 };

/** How one page gives way to the next, `p` of the way through (0 is only the old page, 1 only the new), on a frame this size. */
export function turnPlan(turn: PageTurn, p: number, frame: PageSize): TurnPlan {
  const e = easeInOut(p);
  const { width, height } = frame;
  switch (turn) {
    case 'fade':
      return { from: HERE, to: { ...HERE, alpha: clamp01(p) }, top: 'to' };
    case 'slide':
      return { from: HERE, to: { ...HERE, x: (1 - e) * width }, top: 'to' };
    case 'push':
      return {
        from: { ...HERE, x: 0 - e * width },
        to: { ...HERE, x: (1 - e) * width },
        top: 'to',
      };
    case 'up':
      return {
        from: { ...HERE, y: 0 - e * height },
        to: { ...HERE, y: (1 - e) * height },
        top: 'to',
      };
    case 'zoom': {
      const scale = 1 + 0.25 * e;
      return {
        from: {
          x: ((1 - scale) * width) / 2,
          y: ((1 - scale) * height) / 2,
          scale,
          alpha: 1 - clamp01(p),
        },
        to: HERE,
        top: 'from',
      };
    }
    case 'wipe':
      return {
        from: HERE,
        to: { ...HERE, clip: { x: 0, y: 0, width: e * width, height } },
        top: 'to',
      };
  }
}

/** A page of one size put whole in the middle of a frame of another: as big as fits. */
export function fitIn(page: PageSize, frame: PageSize): { x: number; y: number; scale: number } {
  const scale = Math.min(frame.width / page.width, frame.height / page.height);
  return {
    x: (frame.width - page.width * scale) / 2,
    y: (frame.height - page.height * scale) / 2,
    scale,
  };
}
