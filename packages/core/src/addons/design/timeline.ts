/**
 * A design laid out along time (docs/designstudio.md, "The timeline"): its pages one after another, the things on
 * the page that's showing with when each comes in and goes out, and its sound. And what a drag along it means.
 *
 * Nothing here is new to a drawing. Every block and edge is a number the Motion panel has a box for, so a drag makes
 * the change that box would (`MotionChange`, `SoundChange`, a page's seconds), and a drawing never knows which of
 * the two it was. Times are in seconds from the design's start unless they say a page's own.
 *
 * Pure sums, like `motion.ts` and `sound.ts`: the web's timeline draws what this says, and anything else that shows
 * a design along time would too.
 */
import { layerName, type DesignDoc, type DesignLayer } from './doc';
import { motionUnits, pagePlays, pageSeconds, type MotionChange } from './film';
import {
  MOTION_AT_MOST,
  MOTION_FOR_LEAST,
  MOTION_FOR_MOST,
  motionSpan,
  PAGE_SECONDS_LEAST,
  PAGE_SECONDS_MOST,
  type MotionIn,
  type MotionLoop,
} from './motion';
import {
  SOUND_AT_MOST,
  SOUND_FADE_MOST,
  SOUND_START_ROOM,
  soundBeats,
  soundEnd,
  soundParts,
  soundRamps,
  soundSpan,
  type DesignSound,
  type SoundBeatAt,
  type SoundChange,
  type SoundPart,
  type SoundRamp,
} from './sound';

const hundredth = (n: number): number => Math.round(n * 100) / 100;
const within = (n: number, least: number, most: number): number =>
  Math.min(Math.max(least, most), Math.max(least, n));

// ------------------------------------------------------------------------------------------------ what it shows

/** From when to when. */
export interface TimelineSpan {
  readonly from: number;
  readonly to: number;
}

/** A page on the timeline. */
export interface TimelinePage {
  readonly id: string;
  /** Which of the design's pages, counted from 0. */
  readonly index: number;
  /** When it starts. */
  readonly from: number;
  /** How long it shows, the page before giving way to it included. */
  readonly seconds: number;
  /** How long the page before takes to give way to it: its things start moving after that. */
  readonly lead: number;
}

/** A thing on the page that's showing. */
export interface TimelineThing {
  readonly id: string;
  /** What it's called in Layers. */
  readonly name: string;
  readonly kind: DesignLayer['kind'];
  /** While it's on the page: from when it starts coming in (the page's start, with no way in) until it has gone. */
  readonly shows: TimelineSpan;
  /** Its coming in: when, and which way. */
  readonly in?: TimelineSpan & { readonly way: MotionIn };
  /** What it does while it shows. */
  readonly loop?: MotionLoop;
  /** Its going out: when, which way, and whether it follows the page's end (nobody said when). */
  readonly out?: TimelineSpan & { readonly way: MotionIn; readonly follows: boolean };
}

/** The design's sound. */
export interface TimelineSound {
  readonly name: string;
  /** When the sound itself starts, and when it's last heard: the design's end, for one that would go on past it. */
  readonly from: number;
  readonly to: number;
  /** Whether any of it is heard: a sound that starts after the design ends isn't. */
  readonly heard: boolean;
  /** The stretches of it that play: one for a sound played once, one after another for one that starts again. */
  readonly parts: readonly SoundPart[];
  /** How loud it's set, from 0 to 1. */
  readonly volume: number;
  /** Its fade in and its fade out, when it has them. */
  readonly in: SoundRamp | null;
  readonly out: SoundRamp | null;
  /** The design ends, or the sound is told to stop, before the file's own end. */
  readonly cut: boolean;
  /**
   * Its beats while it's heard, soonest first, and how far apart they are in seconds: none, and 0, for a sound
   * with no beat (docs/designstudio.md, "The music's beat").
   */
  readonly beats: readonly SoundBeatAt[];
  readonly beatGap: number;
}

/** A design along time, with one page's things. */
export interface Timeline {
  /** How long the whole design plays. */
  readonly seconds: number;
  readonly pages: readonly TimelinePage[];
  /** The page whose things are shown. */
  readonly page: TimelinePage;
  /** When that page's own time starts (once it has arrived), and how long it has to itself. */
  readonly own: number;
  readonly plays: number;
  /** Its things, the one in front first, as Layers lists them. */
  readonly things: readonly TimelineThing[];
  readonly sound: TimelineSound | null;
}

/** The sound as the timeline shows it, under a design `length` seconds long. */
function soundOn(sound: DesignSound, length: number): TimelineSound {
  const ramps = soundRamps(sound, length);
  const at = sound.at ?? 0;
  return {
    name: sound.name,
    from: at,
    to: ramps ? ramps.heard.to : at + soundSpan(sound),
    heard: !!ramps,
    parts: soundParts(sound, length),
    volume: sound.volume ?? 1,
    in: ramps?.in ?? null,
    out: ramps?.out ?? null,
    cut: ramps?.heard.cut ?? false,
    beats: soundBeats(sound, length),
    beatGap: sound.beat ? 60 / sound.beat.bpm : 0,
  };
}

/** The design along time, with the things of the page that's showing (`index`, counted from 0). */
export function timelineOf(doc: DesignDoc, index: number): Timeline {
  let from = 0;
  const pages = doc.pages.map((p, i): TimelinePage => {
    const seconds = pageSeconds(p);
    const page = { id: p.id, index: i, from, seconds, lead: pagePlays(doc, i).lead };
    from += seconds;
    return page;
  });
  const page = pages[Math.min(pages.length - 1, Math.max(0, index))]!;
  const own = page.from + page.lead;
  const plays = page.seconds - page.lead;
  const things = [...doc.pages[page.index]!.layers].reverse().map((l): TimelineThing => {
    const m = l.motion;
    const span = motionSpan(m, plays, motionUnits(l));
    return {
      id: l.id,
      name: layerName(l),
      kind: l.kind,
      shows: {
        from: m?.in ? own + span.inFrom : page.from,
        to: m?.out ? own + span.outTo : page.from + page.seconds,
      },
      ...(m?.in ? { in: { from: own + span.inFrom, to: own + span.inTo, way: m.in } } : {}),
      ...(m?.loop ? { loop: m.loop } : {}),
      ...(m?.out
        ? {
            out: {
              from: own + span.outFrom,
              to: own + span.outTo,
              way: m.out,
              follows: m.outAt === undefined,
            },
          }
        : {}),
    };
  });
  return {
    seconds: from,
    pages,
    page,
    own,
    plays,
    things,
    sound: doc.sound ? soundOn(doc.sound, from) : null,
  };
}

/** Which page is showing at a moment of the design, counted from 0: the last, past its end. */
export function pageAtTime(line: Pick<Timeline, 'pages'>, t: number): number {
  const n = line.pages.findIndex((p) => t < p.from + p.seconds);
  return n < 0 ? line.pages.length - 1 : n;
}

// ------------------------------------------------------------------------------------------------ dragging a thing

/**
 * What of a thing's motion a hand has hold of: its coming in or its going out as a whole (the block, which keeps its
 * length and moves), or one end of either (the other end stays where it is).
 */
export const THING_GRIPS = ['in', 'in-from', 'in-to', 'out', 'out-from', 'out-to'] as const;
export type ThingGrip = (typeof THING_GRIPS)[number];

/** The soonest a thing can be told to start going out, in seconds of its page's own time: 0 means nobody said. */
const OUT_AT_LEAST = 0.1;
/** How near the page's end a way out is taken to follow it, in seconds. */
const END_NEAR = 0.005;

/**
 * When a grip is, in seconds of the page's own time (`plays` of them): where a drag starts from. A block's is its
 * start. Null for a thing with no such part.
 */
export function thingGripAt(l: DesignLayer, plays: number, grip: ThingGrip): number | null {
  const m = l.motion;
  const span = motionSpan(m, plays, motionUnits(l));
  if (grip === 'in' || grip === 'in-from') return m?.in ? span.inFrom : null;
  if (grip === 'in-to') return m?.in ? span.inTo : null;
  if (grip === 'out' || grip === 'out-from') return m?.out ? span.outFrom : null;
  return m?.out ? span.outTo : null;
}

/** How long the block a grip belongs to is, in seconds: 0 for a thing with no such part. */
export function thingGripSpan(l: DesignLayer, plays: number, grip: ThingGrip): number {
  const m = l.motion;
  const span = motionSpan(m, plays, motionUnits(l));
  if (grip.startsWith('in')) return m?.in ? span.inTo - span.inFrom : 0;
  return m?.out ? span.outTo - span.outFrom : 0;
}

/**
 * The change that takes a grip to `to` seconds of the page's own time, or as near as the page and the limits let
 * it: what the Motion panel's boxes would be typed to. `l` is the thing as it was when the drag began, so a drag is
 * the same change however many moves it takes. Null for a thing with no such part.
 *
 * A way out dragged until it ends with the page follows the page's end again, as one nobody timed does.
 */
export function thingGripTo(
  l: DesignLayer,
  plays: number,
  grip: ThingGrip,
  to: number,
): MotionChange | null {
  const m = l.motion;
  const span = motionSpan(m, plays, motionUnits(l));
  if (grip === 'in' || grip === 'in-from' || grip === 'in-to') {
    if (!m?.in) return null;
    if (grip === 'in') {
      return { at: hundredth(within(to, 0, Math.min(MOTION_AT_MOST, plays - 0.2))) };
    }
    if (grip === 'in-to') {
      const most = Math.min(MOTION_FOR_MOST, plays - span.inFrom);
      return { inFor: hundredth(within(to - span.inFrom, MOTION_FOR_LEAST, most)) };
    }
    // Its start, with its end left where it is.
    const at = hundredth(
      within(to, Math.max(0, span.inTo - MOTION_FOR_MOST), span.inTo - MOTION_FOR_LEAST),
    );
    return { at, inFor: hundredth(span.inTo - at) };
  }
  if (!m?.out) return null;
  const follows = m.outAt === undefined;
  const takes = span.outTo - span.outFrom;
  const soonest = Math.max(span.inTo, OUT_AT_LEAST);
  if (grip === 'out') {
    const from = hundredth(within(to, soonest, plays - takes));
    return { outAt: from + takes >= plays - END_NEAR ? null : from };
  }
  if (grip === 'out-to') {
    const most = Math.min(MOTION_FOR_MOST, plays - span.outFrom);
    const outFor = hundredth(within(to - span.outFrom, MOTION_FOR_LEAST, most));
    // One that followed the page's end and now ends sooner starts when it did.
    return follows && span.outFrom + outFor < plays - END_NEAR
      ? { outAt: hundredth(Math.max(OUT_AT_LEAST, span.outFrom)), outFor }
      : { outFor };
  }
  // Its start, with its end left where it is. One that follows the page's end has no start to keep: only a length.
  const least = follows ? Math.max(span.inTo, span.outTo - MOTION_FOR_MOST) : soonest;
  const from = hundredth(
    within(to, Math.max(least, span.outTo - MOTION_FOR_MOST), span.outTo - MOTION_FOR_LEAST),
  );
  const outFor = hundredth(span.outTo - from);
  return follows ? { outFor } : { outAt: from, outFor };
}

// ------------------------------------------------------------------------------------------------ dragging the sound

/**
 * What of the sound a hand has hold of: the whole of it (it moves along the design), where it begins (the start of
 * the part that plays, cut or let out), where it stops, or the end of its fade in or the start of its fade out.
 */
export const SOUND_GRIPS = ['sound', 'sound-from', 'sound-to', 'fade-in', 'fade-out'] as const;
export type SoundGrip = (typeof SOUND_GRIPS)[number];

/** When a grip of the sound is, in seconds from the design's start, under a design `length` seconds long. */
export function soundGripAt(sound: DesignSound, length: number, grip: SoundGrip): number {
  const at = sound.at ?? 0;
  const ramps = soundRamps(sound, length);
  if (grip === 'sound' || grip === 'sound-from') return at;
  // Where its first time round stops: the design's end, for one that would go on past it.
  if (grip === 'sound-to') return Math.min(Math.max(at, length), at + soundSpan(sound));
  if (grip === 'fade-in') return ramps?.in?.to ?? at;
  return ramps?.out?.from ?? ramps?.heard.to ?? at + soundSpan(sound);
}

/**
 * The change that takes a grip of the sound to `to` seconds from the design's start, or as near as the sound and
 * the limits let it: what the Sound boxes would be typed to. `sound` is as it was when the drag began.
 *
 * Its beginning dragged cuts the start of the sound off, or lets it back out: what's left is heard exactly when it
 * was. Its end dragged out to the file's own end is its own end again.
 */
export function soundGripTo(
  sound: DesignSound,
  length: number,
  grip: SoundGrip,
  to: number,
): SoundChange {
  const at = sound.at ?? 0;
  const from = sound.from ?? 0;
  const span = soundSpan(sound);
  if (grip === 'sound') {
    // It can't be dragged off the end of the design, where it would never be heard.
    return { at: hundredth(within(to, 0, Math.min(SOUND_AT_MOST, length - SOUND_START_ROOM))) };
  }
  if (grip === 'sound-from') {
    const by = within(to - at, -Math.min(from, at), span - SOUND_START_ROOM);
    return { at: hundredth(at + by), from: hundredth(from + by) };
  }
  if (grip === 'sound-to') {
    const stop = hundredth(within(from + (to - at), from + SOUND_START_ROOM, sound.seconds));
    return { to: stop >= sound.seconds - END_NEAR ? null : stop };
  }
  const ramps = soundRamps(sound, length);
  if (grip === 'fade-in') {
    const most = sound.again ? SOUND_FADE_MOST : Math.min(SOUND_FADE_MOST, span / 2);
    return { fadeIn: hundredth(within(to - at, 0, most)) };
  }
  if (!ramps) return {};
  const { heard } = ramps;
  // Never longer than half of what's heard, counted as the fade itself is (`soundFades`).
  const most = Math.min(
    SOUND_FADE_MOST,
    Math.max(0, heard.to - (heard.ended ? heard.begins : heard.from)) / 2,
  );
  return { fadeOut: hundredth(within(heard.to - to, 0, most)) };
}

/** Where in its own file a sound is `t` seconds into the design, on its first time round: for drawing its shape. */
export const soundFileAt = (sound: DesignSound, t: number): number =>
  Math.min(soundEnd(sound), (sound.from ?? 0) + Math.max(0, t - (sound.at ?? 0)));

// ------------------------------------------------------------------------------------------------ dragging a page

/** How long a page shows when its end is dragged to `to` seconds from the design's start. */
export const pageEndTo = (page: TimelinePage, to: number): number =>
  hundredth(within(to - page.from, PAGE_SECONDS_LEAST, PAGE_SECONDS_MOST));

// ------------------------------------------------------------------------------------------------ lining things up

/** How near together a sound's beats are marked, in pixels, before some are left out. */
export const BEAT_ROOM = 8;

/** The beats a timeline marks, and how far apart those are, in seconds. */
export interface BeatsShown {
  readonly beats: readonly SoundBeatAt[];
  readonly gap: number;
}

/**
 * The beats to mark along a timeline drawn at `scale` pixels a second: all of them where there's room, else every
 * second, fourth, eighth and so on of the sound's own, counted from its first. So the ones left are still on the
 * music however the sound is cut or moved, and zooming in only ever adds marks between the ones that were there.
 * They're the ones a drag lines up with too: never a mark that isn't drawn.
 */
export function beatsShown(
  sound: Pick<TimelineSound, 'beats' | 'beatGap'> | null,
  scale: number,
  room = BEAT_ROOM,
): BeatsShown {
  if (!sound || !sound.beats.length || !(sound.beatGap > 0) || !(scale > 0))
    return { beats: [], gap: 0 };
  let every = 1;
  while (sound.beatGap * every * scale < room && every < 4096) every *= 2;
  return {
    beats: every === 1 ? sound.beats : sound.beats.filter((b) => b.n % every === 0),
    gap: sound.beatGap * every,
  };
}

/**
 * The moments worth lining up with, in seconds from the design's start, soonest first: where each page starts and
 * the design ends, when the showing page's own time starts, when each of its things starts and finishes coming in
 * and going out, and when the sound starts, is last heard and its fades end and begin. `but` leaves out one thing's
 * own moments (its id, or `sound`), so what's being dragged doesn't line up with itself. The sound's beats are
 * lined up with as well, by `snappedTo`.
 */
export function timelineSnaps(line: Timeline, but?: string): readonly number[] {
  const at = new Set<number>([0, line.seconds, line.own]);
  for (const p of line.pages) at.add(p.from);
  for (const t of line.things) {
    if (t.id === but) continue;
    for (const part of [t.in, t.out]) {
      if (!part) continue;
      at.add(part.from);
      at.add(part.to);
    }
  }
  const s = line.sound;
  if (s && but !== 'sound') {
    at.add(s.from);
    if (s.heard) at.add(s.to);
    if (s.in) at.add(s.in.to);
    if (s.out) at.add(s.out.from);
  }
  return [...at]
    .filter((t) => t >= 0 && t <= line.seconds)
    .map(hundredth)
    .sort((a, b) => a - b);
}

/** The step a time that lines up with nothing is kept to, in seconds. */
export const TIMELINE_STEP = 0.1;

/**
 * A time as a drag leaves it: on the nearest of `snaps` when one is within `near` seconds, else on the nearest tenth
 * of a second. `to` is the moment it lined up with, for showing the line.
 */
export function snapped(
  t: number,
  snaps: readonly number[],
  near: number,
): { readonly t: number; readonly to: number | null } {
  let best: number | null = null;
  for (const s of snaps) {
    if (Math.abs(s - t) <= near && (best === null || Math.abs(s - t) < Math.abs(best - t)))
      best = s;
  }
  if (best !== null) return { t: best, to: best };
  return { t: hundredth(Math.round(t / TIMELINE_STEP) * TIMELINE_STEP), to: null };
}

/**
 * A block as a drag leaves it: its start (`t`) is put where either its start or its end (`t + long`) lines up,
 * whichever is nearer, else on the nearest tenth.
 */
export function snappedBlock(
  t: number,
  long: number,
  snaps: readonly number[],
  near: number,
): { readonly t: number; readonly to: number | null } {
  const head = snapped(t, snaps, near);
  const tail = snapped(t + long, snaps, near);
  if (
    tail.to !== null &&
    (head.to === null || Math.abs(tail.t - (t + long)) < Math.abs(head.t - t))
  )
    return { t: hundredth(tail.t - long), to: tail.to };
  return head;
}

/** How much of the way from one marked beat to the next a drag can be and still land on the beat. */
const BEAT_REACH = 0.25;

/**
 * A time as a drag leaves it on a timeline with a sound's beats marked, or a block `long` seconds long that starts
 * at it: on a beat when one is within reach and nothing else worth lining up with is nearer, else as `snapped` and
 * `snappedBlock` leave it. `beat` says it landed on one.
 *
 * A beat's reach is `near`, and never more than a quarter of the way to the next beat marked: however close
 * together the marks are, there's room between two of them to put something off the beat.
 */
export function snappedTo(
  t: number,
  long: number,
  snaps: readonly number[],
  near: number,
  shown: BeatsShown | null,
): { readonly t: number; readonly to: number | null; readonly beat: boolean } {
  const lands = (on: readonly number[], reach: number) =>
    long > 0 ? snappedBlock(t, long, on, reach) : snapped(t, on, reach);
  const plain = lands(snaps, near);
  if (!shown || !shown.beats.length) return { ...plain, beat: false };
  const beats = shown.beats.map((b) => b.at);
  const on = lands(beats, Math.min(near, shown.gap * BEAT_REACH));
  if (on.to === null) return { ...plain, beat: false };
  // Something else that's nearer wins, and it may be on a beat itself.
  if (plain.to !== null && Math.abs(plain.t - t) < Math.abs(on.t - t))
    return { ...plain, beat: beats.some((b) => Math.abs(b - plain.to!) < 0.005) };
  return { ...on, beat: true };
}

// ------------------------------------------------------------------------------------------------ its ruler

/** The gaps a ruler can mark, in seconds, finest first. */
const RULER_GAPS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300] as const;

/**
 * The marks along a ruler drawn at `scale` pixels a second: one with a number every `gap` seconds, far enough apart
 * to read (`room` pixels), and `small` short ones between each pair.
 */
export function rulerMarks(
  scale: number,
  room = 64,
): { readonly gap: number; readonly small: number } {
  const gap = RULER_GAPS.find((g) => g * scale >= room) ?? RULER_GAPS[RULER_GAPS.length - 1]!;
  // Halves, fifths or tenths, whichever lands on whole tenths of a second.
  const small = gap === 0.1 ? 1 : gap === 0.2 || gap === 2 || gap === 120 ? 2 : gap === 15 ? 3 : 5;
  return { gap, small };
}

/** A moment as a ruler says it: "0", "2.5", "1:05". */
export function rulerTime(t: number): string {
  const tenths = Math.round(t * 10);
  if (tenths < 600) return String(tenths / 10);
  const whole = Math.round(t);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

/** A moment as the timeline's clock says it, to the hundredth times are kept to: "0:02.40". */
export function clockTime(t: number): string {
  const hundredths = Math.max(0, Math.round(t * 100));
  const s = Math.floor(hundredths / 100);
  const part = String(hundredths % 100).padStart(2, '0');
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}.${part}`;
}

/**
 * Seconds as the timeline says them, as finely as they're kept: "2 s", "1.26 s", "1 min 5.5 s". `secondsShown`
 * (film.ts) rounds to a tenth, which would call two things a hundredth apart the same.
 */
export function secondsExact(seconds: number): string {
  const n = Math.round(seconds * 100) / 100;
  if (n < 60) return `${n} s`;
  const rest = Math.round((n % 60) * 100) / 100;
  return `${Math.floor(n / 60)} min${rest ? ` ${rest} s` : ''}`;
}
