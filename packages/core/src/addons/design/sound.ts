/**
 * A design's sound (docs/designstudio.md, "Sound"): one sound under the whole design, heard when it plays and in a
 * video of it. The sound itself is one of core's files, kept on a design's own record; a drawing says which file it
 * is and how it's played. What's heard at each moment is worked out here, the same sums for the player and for a
 * video, so the file sounds like what was played. Browser-safe and pure, and it never reads `doc.ts`.
 */
import { z } from 'zod';

/**
 * The kinds of sound a design takes, by how a file's name ends: the ones core's files keep (`ATTACHMENT_TYPES`) that
 * every browser plays. A browser's own word for a file's kind isn't trusted: an M4A is three different ones.
 */
export const SOUND_KINDS = {
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  weba: 'audio/webm',
} as const;
export type SoundEnding = keyof typeof SOUND_KINDS;
export const SOUND_ENDINGS = Object.keys(SOUND_KINDS) as readonly SoundEnding[];
export const SOUND_TYPES: readonly string[] = Object.values(SOUND_KINDS);

/** The kind of sound a file is, from its name: nothing when it isn't one a design takes. */
export function soundKindOf(fileName: string): (typeof SOUND_KINDS)[SoundEnding] | null {
  const ending = /\.([a-z0-9]+)$/i.exec(fileName.trim())?.[1]?.toLowerCase();
  return ending && ending in SOUND_KINDS ? SOUND_KINDS[ending as SoundEnding] : null;
}

/**
 * The longest sound, in seconds: ten minutes. A video's sound is mixed in the browser's memory, where a whole song
 * is read out in full first, and ten minutes of that is all a phone can be asked to hold.
 */
export const SOUND_SECONDS_MOST = 600;
/** How long a sound takes to fade away at the end when nobody has said, in seconds. */
export const SOUND_FADE_SECONDS = 1;
/** The longest a fade in or a fade out can be, in seconds. */
export const SOUND_FADE_MOST = 30;
/** The latest in a design a sound can start, in seconds from the design's start. */
export const SOUND_AT_MOST = 900;

/** A sound starts somewhere inside itself with at least this much left to hear, in seconds. */
export const SOUND_START_ROOM = 0.5;

/** The slowest and the fastest beat a sound can be said to have, in beats a minute. */
export const BEAT_BPM_LEAST = 40;
export const BEAT_BPM_MOST = 240;

const tenth = (n: number): number => Math.round(n * 10) / 10;
const hundredth = (n: number): number => Math.round(n * 100) / 100;

/**
 * A sound's beat (docs/designstudio.md, "The music's beat"): how many a minute, and where in the sound's own file
 * the first one falls. The browser that added the sound finds it by listening (`beat.ts`), and a person can put it
 * right. It only marks time for things to be lined up with: nothing about how the sound is heard depends on it.
 */
export const SoundBeat = z.object({
  bpm: z.number().min(BEAT_BPM_LEAST).max(BEAT_BPM_MOST),
  /** Seconds from the sound's own start. */
  first: z.number().min(0).max(SOUND_SECONDS_MOST),
});
export type SoundBeat = z.infer<typeof SoundBeat>;

/**
 * A design's sound, as its drawing keeps it. Only what a person picked is kept: a part left out is the usual (as
 * loud as the file is, from the design's start and its own, to its end, played once, and fading out over a second
 * where it's cut short).
 */
export const DesignSound = z.object({
  /** The file: one of core's, on a design's own record. */
  file: z.uuid(),
  /** Its name as it was picked: "Jingle.mp3". */
  name: z.string().trim().min(1).max(200),
  /** How long the file is, in seconds, as the browser that added it measured. */
  seconds: z.number().min(0.1).max(SOUND_SECONDS_MOST),
  /** How loud, from 0 (silent) to 1 (as the file is). Left out: 1. */
  volume: z.number().min(0).max(1).optional(),
  /** Where in the sound it starts, in seconds from the sound's own start. Left out: 0. */
  from: z.number().min(0).max(SOUND_SECONDS_MOST).optional(),
  /** `false`: it stops dead at the end. Left out: it fades out (`fadeOut`). */
  fade: z.literal(false).optional(),
  /** It starts again when it runs out before the design does. Left out: it plays once, then there's quiet. */
  again: z.literal(true).optional(),
  /** When in the design it starts, in seconds from the design's start. Left out: 0. */
  at: z.number().min(0).max(SOUND_AT_MOST).optional(),
  /** Where in the sound it stops, in seconds from the sound's own start. Left out: its end. */
  to: z.number().min(0).max(SOUND_SECONDS_MOST).optional(),
  /** How long it takes to fade in as it starts, in seconds. Left out: it starts as loud as it is. */
  fadeIn: z.number().min(0).max(SOUND_FADE_MOST).optional(),
  /**
   * How long it takes to fade out as it's last heard, in seconds. Left out: one second where it's cut short (by the
   * end of what's playing, or by `to`), and none where it plays to its own end, which is how the file was made to
   * end. Read only while `fade` isn't `false`.
   */
  fadeOut: z.number().min(0).max(SOUND_FADE_MOST).optional(),
  /** Its beat, for a sound that has one. Left out: nothing is marked. */
  beat: SoundBeat.optional(),
  /**
   * Set on a song brought in from the free music (./stock.ts): what the library knows it by, so where it came from
   * is said on it. Left out: the person's own.
   */
  stock: z
    .string()
    .regex(/^[A-Za-z0-9_-]{4,40}$/)
    .optional(),
});
export type DesignSound = z.infer<typeof DesignSound>;

/**
 * What can be changed about a sound that's there. A part left out stays. `to: null` is back to the sound's own end,
 * `fadeOut: 0` is no fade out (the same as `fade: false`), and `beat: null` takes its beat off.
 */
export interface SoundChange {
  readonly volume?: number;
  readonly from?: number;
  readonly fade?: boolean;
  readonly again?: boolean;
  readonly at?: number;
  readonly to?: number | null;
  readonly fadeIn?: number;
  readonly fadeOut?: number;
  readonly beat?: SoundBeat | null;
}

/** A sound with nothing kept that says the usual, and every number in its range. */
export function tidySound(sound: DesignSound): DesignSound {
  const seconds = Math.min(SOUND_SECONDS_MOST, Math.max(0.1, tenth(sound.seconds)));
  const volume = Math.min(1, Math.max(0, hundredth(sound.volume ?? 1)));
  // It starts somewhere inside itself, with a little left to hear.
  const from = Math.min(
    Math.max(0, hundredth(seconds - SOUND_START_ROOM)),
    Math.max(0, hundredth(sound.from ?? 0)),
  );
  // And stops after that, with as much: at its own end unless it's told sooner.
  const to =
    sound.to === undefined
      ? seconds
      : Math.min(seconds, Math.max(hundredth(from + SOUND_START_ROOM), hundredth(sound.to)));
  const at = Math.min(SOUND_AT_MOST, Math.max(0, hundredth(sound.at ?? 0)));
  const fadeIn = Math.min(SOUND_FADE_MOST, Math.max(0, hundredth(sound.fadeIn ?? 0)));
  // No fade out is said one way, whichever way it was asked for.
  const fades = sound.fade !== false && sound.fadeOut !== 0;
  const fadeOut = Math.min(
    SOUND_FADE_MOST,
    Math.max(0.1, hundredth(sound.fadeOut ?? SOUND_FADE_SECONDS)),
  );
  // A beat is kept finely enough that its marks are still on the music at the end of a long song.
  const beat = sound.beat
    ? {
        bpm: Math.min(BEAT_BPM_MOST, Math.max(BEAT_BPM_LEAST, hundredth(sound.beat.bpm))),
        first: Math.min(seconds, Math.max(0, hundredth(sound.beat.first))),
      }
    : undefined;
  return {
    file: sound.file,
    name: sound.name,
    seconds,
    ...(volume < 1 ? { volume } : {}),
    ...(from > 0 ? { from } : {}),
    ...(fades ? {} : { fade: false as const }),
    ...(sound.again ? { again: true as const } : {}),
    ...(at > 0 ? { at } : {}),
    ...(to < seconds ? { to } : {}),
    ...(fadeIn > 0 ? { fadeIn } : {}),
    // A fade out a person gave a length is kept as said, even when it's the usual second: it's then that long
    // wherever the sound ends.
    ...(fades && sound.fadeOut !== undefined ? { fadeOut } : {}),
    ...(beat ? { beat } : {}),
    ...(sound.stock ? { stock: sound.stock } : {}),
  };
}

/** A sound with some of how it's played changed. */
export function soundChanged(sound: DesignSound, change: SoundChange): DesignSound {
  // A fade out of some length is a fade out: saying how long turns it on, and 0 turns it off.
  const fade =
    change.fadeOut !== undefined
      ? change.fadeOut > 0
        ? undefined
        : (false as const)
      : change.fade === undefined
        ? sound.fade
        : change.fade
          ? undefined
          : (false as const);
  const { to: wasTo, fadeOut: wasFadeOut, beat: wasBeat, ...rest } = sound;
  const to = change.to === undefined ? wasTo : (change.to ?? undefined);
  const beat = change.beat === undefined ? wasBeat : (change.beat ?? undefined);
  const fadeOut =
    change.fadeOut === undefined ? wasFadeOut : change.fadeOut > 0 ? change.fadeOut : undefined;
  return tidySound({
    ...rest,
    ...(change.volume === undefined ? {} : { volume: change.volume }),
    ...(change.from === undefined ? {} : { from: change.from }),
    fade,
    again: change.again === undefined ? sound.again : change.again ? true : undefined,
    ...(change.at === undefined ? {} : { at: change.at }),
    ...(to === undefined ? {} : { to }),
    ...(change.fadeIn === undefined ? {} : { fadeIn: change.fadeIn }),
    ...(fadeOut === undefined ? {} : { fadeOut }),
    ...(beat ? { beat } : {}),
  });
}

/** Where in its own file a sound stops, in seconds: its end unless it's told sooner. */
export const soundEnd = (sound: DesignSound): number =>
  Math.min(sound.seconds, sound.to ?? sound.seconds);

/** How much of a sound there is to hear, from where it starts to where it stops. */
export const soundSpan = (sound: DesignSound): number =>
  Math.max(0, soundEnd(sound) - (sound.from ?? 0));

/** A stretch of the sound, put somewhere in what's playing. */
export interface SoundPart {
  /** When it starts, in seconds from the start of what's playing. */
  readonly at: number;
  /** Where in the sound's own file it starts, in seconds. */
  readonly from: number;
  /** How long it's heard for. */
  readonly seconds: number;
}

/**
 * The stretches of a sound heard under something that plays for `length` seconds and starts `before` seconds into
 * the design (a video of the third page alone starts where the first two end). One stretch for a sound played once;
 * one after another for a sound that starts again. None when the sound ran out before this began, or starts after
 * it ends.
 */
export function soundParts(sound: DesignSound, length: number, before = 0): readonly SoundPart[] {
  const span = soundSpan(sound);
  const start = sound.from ?? 0;
  if (span <= 0 || length <= 0) return [];
  // When the sound starts, counted from the start of what's playing: before it, for a page late in the design.
  const begins = (sound.at ?? 0) - Math.max(0, before);
  const parts: SoundPart[] = [];
  // How far into its span the sound is as this begins.
  let into = Math.max(0, -begins);
  if (into >= span) {
    if (!sound.again) return [];
    into %= span;
  }
  let at = Math.max(0, begins);
  // A sound that starts again goes round a great many times under a long design: never more than this.
  for (let n = 0; at < length - 1e-9 && n < 10_000; n++) {
    const seconds = Math.min(span - into, length - at);
    parts.push({ at, from: start + into, seconds });
    at += seconds;
    into = 0;
    if (!sound.again) break;
  }
  return parts;
}

/** A beat of the sound, as it falls in what's playing. */
export interface SoundBeatAt {
  /** When, in seconds from the start of what's playing. */
  readonly at: number;
  /** Which of the sound's beats it is, counted from its first (0). */
  readonly n: number;
}

/** The most beats ever marked: ten minutes of the fastest beat there is. */
const BEATS_MOST = (SOUND_SECONDS_MOST / 60) * BEAT_BPM_MOST;

/**
 * When a sound's beats fall while it's heard under something that plays for `length` seconds, soonest first. They
 * are the sound's own, so cutting its start off or moving it moves them with it, and a sound that starts again
 * starts its beats again. None for a sound with no beat.
 */
export function soundBeats(sound: DesignSound, length: number, before = 0): readonly SoundBeatAt[] {
  const beat = sound.beat;
  if (!beat) return [];
  const gap = 60 / beat.bpm;
  const out: SoundBeatAt[] = [];
  for (const part of soundParts(sound, length, before)) {
    // The first of its beats at or after where this stretch starts in the sound itself.
    for (let n = Math.max(0, Math.ceil((part.from - beat.first) / gap - 1e-6)); ; n++) {
      const inSound = beat.first + n * gap;
      if (inSound >= part.from + part.seconds - 1e-6 || out.length >= BEATS_MOST) break;
      out.push({ at: hundredth(part.at + inSound - part.from), n });
    }
  }
  return out;
}

/** When a sound is heard under something that plays, counted from the start of what's playing. */
export interface SoundHeard {
  /** When the sound itself starts: before 0 for a page late in the design. */
  readonly begins: number;
  /** When it's first and last heard. */
  readonly from: number;
  readonly to: number;
  /** It's cut short: what's playing ends, or the sound is told to stop, before the file's own end. */
  readonly cut: boolean;
  /** It stops by itself before what's playing does: at its own end, or where it's told to stop. */
  readonly ended: boolean;
}

/**
 * When a sound is heard under something that plays for `length` seconds and starts `before` seconds into the
 * design. Null when none of it is heard.
 */
export function soundHeard(sound: DesignSound, length: number, before = 0): SoundHeard | null {
  const parts = soundParts(sound, length, before);
  const first = parts[0];
  const last = parts[parts.length - 1];
  if (!first || !last) return null;
  return {
    begins: (sound.at ?? 0) - Math.max(0, before),
    from: first.at,
    to: last.at + last.seconds,
    cut: last.from + last.seconds < sound.seconds - 0.05,
    ended: last.at + last.seconds < length - 1e-6,
  };
}

/**
 * What's heard `t` seconds into something that plays for `length` seconds: where in the sound's file, and how loud
 * (its fades counted in). Nothing when it's quiet then.
 */
export function soundAt(
  sound: DesignSound,
  t: number,
  length: number,
  before = 0,
): { readonly at: number; readonly volume: number } | null {
  if (t < 0 || t >= length) return null;
  const part = soundParts(sound, length, before).find((p) => t >= p.at && t < p.at + p.seconds);
  if (!part) return null;
  return { at: part.from + (t - part.at), volume: soundVolumeAt(sound, t, length, before) };
}

/**
 * How long a sound's fades are, as they're played. A fade in is never longer than half the part of the sound that
 * plays, and a fade out never longer than half of what's heard. A fade out nobody gave a length is a second where
 * the sound is cut short, and nothing where it plays to its own end.
 *
 * A sound that stops by itself is heard the same under a page played on its own as in the whole design, so what's
 * heard is counted from when the sound started, even where that was before the page did.
 */
export function soundFades(
  sound: DesignSound,
  heard: SoundHeard,
): { readonly fadeIn: number; readonly fadeOut: number } {
  const out = sound.fadeOut ?? (heard.cut ? SOUND_FADE_SECONDS : 0);
  return {
    // By the sound alone, so a page played on its own comes up exactly as it does in the whole design.
    fadeIn: Math.min(sound.fadeIn ?? 0, sound.again ? SOUND_FADE_MOST : soundSpan(sound) / 2),
    fadeOut:
      sound.fade === false
        ? 0
        : Math.min(out, Math.max(0, heard.to - (heard.ended ? heard.begins : heard.from)) / 2),
  };
}

/** A fade: from when to when, counted from the start of what's playing. */
export interface SoundRamp {
  readonly from: number;
  readonly to: number;
}

/**
 * How loud a sound is all through something `length` seconds long: as loud as it's set (`full`) while it's heard,
 * times how far up its fade in it is (from nothing at `in.from`, which is before 0 for a page late in the design,
 * to all of it at `in.to`), times how far down its fade out (from all of it at `out.from` to nothing at `out.to`,
 * when it's last heard). What the player and a video's sound are both worked out from. Null when none is heard.
 */
export function soundRamps(
  sound: DesignSound,
  length: number,
  before = 0,
): {
  readonly heard: SoundHeard;
  readonly full: number;
  readonly in: SoundRamp | null;
  readonly out: SoundRamp | null;
} | null {
  const heard = soundHeard(sound, length, before);
  if (!heard) return null;
  const { fadeIn, fadeOut } = soundFades(sound, heard);
  return {
    heard,
    full: sound.volume ?? 1,
    in: fadeIn > 0 ? { from: heard.begins, to: heard.begins + fadeIn } : null,
    out: fadeOut > 0 ? { from: heard.to - fadeOut, to: heard.to } : null,
  };
}

/** How loud the sound is `t` seconds into something `length` seconds long: 0 when it isn't heard then. */
export function soundVolumeAt(sound: DesignSound, t: number, length: number, before = 0): number {
  const ramps = soundRamps(sound, length, before);
  if (!ramps || t < ramps.heard.from || t > ramps.heard.to) return 0;
  let loud = ramps.full;
  if (ramps.in && t < ramps.in.to)
    loud *= Math.max(0, (t - ramps.in.from) / (ramps.in.to - ramps.in.from));
  if (ramps.out && t > ramps.out.from)
    loud *= Math.max(0, (ramps.out.to - t) / (ramps.out.to - ramps.out.from));
  return loud;
}

/** When the fade out begins, in seconds from the start of what's playing: nothing for a sound that stops dead. */
export const soundFadeFrom = (sound: DesignSound, length: number, before = 0): number | null =>
  soundRamps(sound, length, before)?.out?.from ?? null;
