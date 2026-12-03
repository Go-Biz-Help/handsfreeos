/**
 * A song's beat, found by listening to it (docs/designstudio.md, "The music's beat"): how many beats a minute, and
 * where in the sound the first one falls.
 *
 * Pure sums over the sound's samples. The browser reads the file out and hands them over (the editor's `sound.ts`);
 * nothing here knows about a browser, a file or a design.
 *
 * How it listens: two hundred times a second it asks how suddenly the sound changed. That is laid over itself at
 * every gap a beat could have, and the gap where it agrees with itself best is a pulse the song keeps. A row of
 * evenly spaced marks is then slid along the sound and stretched a little at a time, to where the most sudden
 * moments fall on the marks. A pulse isn't yet the beat: a hi-hat between kicks is as sudden as a kick, so the same
 * song has a pulse at half its beat, and at one and a half of it. Which of those is the beat is asked of plain
 * loudness, where a kick is loud and a hi-hat isn't: the beat is the row that the loud hits are on, all of them and
 * little else. A sound whose sudden moments keep to no row (talking, rain), or that never gets louder at all (one
 * long note), has no beat to find.
 */
import type { SoundBeat } from './sound';

/** How many times a second the sound's loudness is looked at. */
const LOOKS = 200;
/** How much of a sound is listened to, in seconds: a beat that holds this long is taken to hold for the rest. */
export const BEAT_LISTEN_MOST = 180;
/** The shortest sound a beat is looked for in, in seconds: a chime has none. */
export const BEAT_LISTEN_LEAST = 4;
/** The slowest and the fastest beat looked for. A song outside these is found at double or at half its beat. */
const FIND_BPM_LEAST = 60;
const FIND_BPM_MOST = 200;
/** A beat is believed when the sound is this many times more sudden on its marks than it is on the whole. */
const SURE_FROM = 2.5;
/** And when, laid over itself a beat apart, it agrees with itself at least this much (1 is exactly). */
const AGREES_FROM = 0.12;
/**
 * And when it gets louder on its marks by at least this much of how loud it is on the whole. One long note wavers
 * a few hundredths as it's measured, as evenly as a beat, and is no beat.
 */
const LOUDER_FROM = 0.15;
/**
 * The pulses a song with a beat also keeps, as how many of the found gap each is: a third, a half and two thirds of
 * it, and one and a half, two and three of it.
 */
const PULSES = [1 / 3, 1 / 2, 2 / 3, 1, 3 / 2, 2, 3] as const;

/** What's heard of a sound, `LOOKS` times a second. */
interface Heard {
  /** How suddenly it changes: high at a kick and at a hi-hat alike. What a pulse is found from. */
  readonly sudden: Float64Array;
  /** How much louder it gets around each moment, as plain loudness: high at a kick, low at a hi-hat. */
  readonly louder: Float64Array;
  /** Every time it gets louder, added up. */
  readonly louderAll: number;
  /** How loud it is on the whole. */
  readonly loud: number;
}

/**
 * A sound as the beat is found from it, `LOOKS` times a second: how suddenly it changes (0 where it's steady or
 * fading, high at a drum) and how much louder it gets. Null for a sound too short to have a beat, or silent.
 */
function listen(samples: Float32Array, rate: number): Heard | null {
  const hop = rate / LOOKS;
  const count = Math.floor(Math.min(samples.length, BEAT_LISTEN_MOST * rate) / hop);
  if (!(hop >= 1) || count < BEAT_LISTEN_LEAST * LOOKS) return null;
  // Two ways of hearing it: all of it, where a kick drum is, and only its quick changes, where a hi-hat is.
  const all = new Float64Array(count);
  const quick = new Float64Array(count);
  let allSum = 0;
  let quickSum = 0;
  for (let i = 0; i < count; i++) {
    const to = Math.floor((i + 1) * hop);
    let a = 0;
    let q = 0;
    for (let j = Math.floor(i * hop); j < to; j++) {
      const v = samples[j]!;
      const d = v - (j > 0 ? samples[j - 1]! : 0);
      a += v * v;
      q += d * d;
    }
    all[i] = a;
    quick[i] = q;
    allSum += a;
    quickSum += q;
  }
  if (!(allSum / count > 1e-9)) return null;
  // Loudness as an ear takes it: twice as loud is a step up, wherever it started.
  const allRef = (allSum / count) * 0.02 + 1e-12;
  const quickRef = (quickSum / count) * 0.02 + 1e-12;
  const rise = new Float64Array(count);
  let wasAll = Math.log1p(all[0]! / allRef);
  let wasQuick = Math.log1p(quick[0]! / quickRef);
  for (let i = 1; i < count; i++) {
    const a = Math.log1p(all[i]! / allRef);
    const q = Math.log1p(quick[i]! / quickRef);
    rise[i] = Math.max(0, a - wasAll) + Math.max(0, q - wasQuick);
    wasAll = a;
    wasQuick = q;
  }
  // Smoothed over a fortieth of a second, so a drum a hair early or late still lands on its mark.
  const smooth = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    let sum = 0;
    for (let k = -2; k <= 2; k++) {
      const j = i + k;
      if (j >= 0 && j < count) sum += rise[j]! * (3 - Math.abs(k));
    }
    smooth[i] = sum / 9;
  }
  // Less what's usual around it, so a busy stretch doesn't count for more than a sparse one.
  const around = Math.round(LOOKS / 2);
  const sums = new Float64Array(count + 1);
  for (let i = 0; i < count; i++) sums[i + 1] = sums[i]! + smooth[i]!;
  const out = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    const from = Math.max(0, i - around);
    const to = Math.min(count, i + around + 1);
    out[i] = Math.max(0, smooth[i]! - (sums[to]! - sums[from]!) / (to - from));
  }

  // Plain loudness, over a fortieth of a second so a low note's own wave isn't taken for getting louder.
  const amp = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    let sum = 0;
    let of = 0;
    for (let k = -2; k <= 2; k++) {
      const j = i + k;
      if (j < 0 || j >= count) continue;
      sum += all[j]! * (3 - Math.abs(k));
      of += 3 - Math.abs(k);
    }
    amp[i] = Math.sqrt(sum / of / hop);
  }
  const steps = new Float64Array(count);
  let louderAll = 0;
  for (let i = 1; i < count; i++) {
    steps[i] = Math.max(0, amp[i]! - amp[i - 1]!);
    louderAll += steps[i]!;
  }
  // Around each moment: a hit takes a few looks to reach its loudest, and a mark may be a look to either side.
  const louder = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    let sum = 0;
    for (let j = Math.max(0, i - 2); j <= Math.min(count - 1, i + 2); j++) sum += steps[j]!;
    louder[i] = sum;
  }
  return { sudden: out, louder, louderAll, loud: Math.sqrt(allSum / (count * hop)) };
}

/** Which of two beats that fit as well people count: the one nearer a walking pace, 1 at 120 a minute. */
function likely(gap: number): number {
  const octaves = Math.log2((LOOKS * 60) / gap / 120);
  return Math.exp(-0.5 * (octaves / 0.7) ** 2);
}

/** How sudden the sound is on a row of marks `gap` looks apart starting at `first`, on average. */
function onMarks(sudden: Float64Array, gap: number, first: number): number {
  let sum = 0;
  let marks = 0;
  for (let at = first; at < sudden.length - 1; at += gap) {
    const i = Math.floor(at);
    const part = at - i;
    sum += sudden[i]! * (1 - part) + sudden[i + 1]! * part;
    marks++;
  }
  return marks ? sum / marks : 0;
}

/** The best place to start a row of marks `gap` apart, tried every `step` looks from `from` to `to`. */
function bestStart(
  sudden: Float64Array,
  gap: number,
  from: number,
  to: number,
  step: number,
): { readonly first: number; readonly score: number } {
  let first = from;
  let score = -1;
  for (let at = from; at < to; at += step) {
    // A row can start anywhere along its own gap: before the sound's start is the mark after it.
    const start = ((at % gap) + gap) % gap;
    const got = onMarks(sudden, gap, start);
    if (got > score) {
      score = got;
      first = start;
    }
  }
  return { first, score };
}

/**
 * The beat of a sound, from its samples (one channel, `rate` of them a second): how many beats a minute and where
 * the first falls, in seconds from its start. Null when it has no steady beat that can be found.
 */
export function findBeat(samples: Float32Array, rate: number): SoundBeat | null {
  const heard = listen(samples, rate);
  if (!heard) return null;
  const { sudden, louder } = heard;
  const count = sudden.length;
  let mean = 0;
  for (let i = 0; i < count; i++) mean += sudden[i]!;
  mean /= count;
  if (!(mean > 1e-9)) return null;

  // Laid over itself at every gap a beat could have, and at two, three and four of them: a beat agrees at all four.
  const least = Math.floor((LOOKS * 60) / FIND_BPM_MOST);
  const most = Math.ceil((LOOKS * 60) / FIND_BPM_LEAST);
  const far = Math.min(most * 4, Math.floor(count / 2));
  const agrees = new Float64Array(far + 1);
  for (let gap = 0; gap <= far; gap++) {
    if (gap > 0 && gap < least) continue;
    let sum = 0;
    for (let i = 0; i + gap < count; i++) sum += sudden[i]! * sudden[i + gap]!;
    agrees[gap] = sum / (count - gap);
  }
  if (!(agrees[0]! > 0)) return null;
  let gap0 = 0;
  let best = -1;
  for (let gap = least; gap <= Math.min(most, far); gap++) {
    let got = 0;
    for (let k = 1; k <= 4 && gap * k <= far; k++) got += agrees[gap * k]! / k;
    got *= likely(gap);
    if (got > best) {
      best = got;
      gap0 = gap;
    }
  }
  if (!gap0) return null;

  // The row of marks, stretched a little at a time and slid along, to where the sound is most sudden on it.
  let gap = gap0;
  let row = bestStart(sudden, gap, 0, gap, 1);
  for (let g = gap0 - 1; g <= gap0 + 1; g += 0.02) {
    const got = bestStart(sudden, g, 0, g, 1);
    if (got.score > row.score) {
      row = got;
      gap = g;
    }
  }
  const near = gap;
  for (let g = near - 0.02; g <= near + 0.02; g += 0.001) {
    const got = bestStart(sudden, g, row.first - 2, row.first + 2, 0.25);
    if (got.score > row.score) {
      row = got;
      gap = g;
    }
  }
  // That's a pulse the song keeps. The beat is the pulse its loud hits are on: all of them, and little else.
  if (!(heard.louderAll > 0)) return null;
  const pulse = gap;
  let fits = -1;
  for (const of of PULSES) {
    const g = pulse * of;
    if (g < least || g > most) continue;
    const on = bestStart(louder, g, 0, g, 1);
    const marks = Math.max(1, Math.floor((count - 1 - on.first) / g) + 1);
    // How loud a mark is, times how much of the song's getting louder is on a mark.
    const got = likely(g) * on.score * ((on.score * marks) / heard.louderAll);
    if (got > fits) {
      fits = got;
      gap = g;
      row = { first: on.first, score: onMarks(sudden, g, on.first) };
    }
  }
  // Where on that row: the loud hits say which marks, and the sudden moments say exactly where.
  row = bestStart(sudden, gap, row.first - 2, row.first + 2, 0.25);

  // Music is nearly always made at a whole number of beats a minute: that's the answer when it fits as well.
  const kept = row;
  const whole = Math.round((LOOKS * 60) / gap);
  const wholeGap = (LOOKS * 60) / whole;
  const asWhole = bestStart(sudden, wholeGap, kept.first - 3, kept.first + 3, 0.25);
  if (asWhole.score >= kept.score * 0.985) {
    row = asWhole;
    gap = wholeGap;
  }

  // Is it a beat at all? On its marks the sound is far more sudden than on the whole, it agrees with itself, and
  // it gets louder there by enough to hear.
  const lag = Math.min(far, Math.round(gap));
  if (row.score < mean * SURE_FROM || agrees[lag]! < agrees[0]! * AGREES_FROM) return null;
  if (onMarks(louder, gap, row.first) < heard.loud * LOUDER_FROM) return null;

  // The first mark the sound is there for: a song that opens with quiet has its first beat where it comes in.
  const period = gap / LOOKS;
  let first = (row.first + 0.5) / LOOKS;
  let loud = 0;
  const hop = rate / LOOKS;
  let power = 0;
  for (let j = 0; j < Math.floor(count * hop); j++) power += samples[j]! * samples[j]!;
  const heardFrom = (power / Math.floor(count * hop)) * 0.01;
  for (let i = 0; i < count; i++) {
    let a = 0;
    const to = Math.floor((i + 1) * hop);
    for (let j = Math.floor(i * hop); j < to; j++) a += samples[j]! * samples[j]!;
    if (a / hop > heardFrom) {
      loud = i / LOOKS;
      break;
    }
  }
  if (first < loud - period / 4) first += Math.ceil((loud - period / 4 - first) / period) * period;

  const bpm = Math.round((60 / period) * 100) / 100;
  return { bpm, first: Math.round(first * 100) / 100 };
}
