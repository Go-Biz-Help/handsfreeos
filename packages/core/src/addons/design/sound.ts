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
/** How long a sound takes to fade away at the end, in seconds. */
export const SOUND_FADE_SECONDS = 1;

/** A sound starts somewhere inside itself with at least this much left to hear, in seconds. */
export const SOUND_START_ROOM = 0.5;

const tenth = (n: number): number => Math.round(n * 10) / 10;
const hundredth = (n: number): number => Math.round(n * 100) / 100;

/**
 * A design's sound, as its drawing keeps it. Only what a person picked is kept: a part left out is the usual (as
 * loud as the file is, from its start, fading out at the end, played once).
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
  /** `false`: it stops dead at the end. Left out: it fades away over the last second. */
  fade: z.literal(false).optional(),
  /** It starts again when it runs out before the design does. Left out: it plays once, then there's quiet. */
  again: z.literal(true).optional(),
});
export type DesignSound = z.infer<typeof DesignSound>;

/** What can be changed about a sound that's there. A part left out stays. */
export interface SoundChange {
  readonly volume?: number;
  readonly from?: number;
  readonly fade?: boolean;
  readonly again?: boolean;
}

/** A sound with nothing kept that says the usual, and every number in its range. */
export function tidySound(sound: DesignSound): DesignSound {
  const seconds = Math.min(SOUND_SECONDS_MOST, Math.max(0.1, tenth(sound.seconds)));
  const volume = Math.min(1, Math.max(0, hundredth(sound.volume ?? 1)));
  // It starts somewhere inside itself, with a little left to hear.
  const from = Math.min(
    Math.max(0, tenth(seconds - SOUND_START_ROOM)),
    Math.max(0, tenth(sound.from ?? 0)),
  );
  return {
    file: sound.file,
    name: sound.name,
    seconds,
    ...(volume < 1 ? { volume } : {}),
    ...(from > 0 ? { from } : {}),
    ...(sound.fade === false ? { fade: false as const } : {}),
    ...(sound.again ? { again: true as const } : {}),
  };
}

/** A sound with some of how it's played changed. */
export function soundChanged(sound: DesignSound, change: SoundChange): DesignSound {
  return tidySound({
    ...sound,
    ...(change.volume === undefined ? {} : { volume: change.volume }),
    ...(change.from === undefined ? {} : { from: change.from }),
    fade: change.fade === undefined ? sound.fade : change.fade ? undefined : false,
    again: change.again === undefined ? sound.again : change.again ? true : undefined,
  });
}

/** How much of a sound there is to hear, from where it starts to its end. */
export const soundSpan = (sound: DesignSound): number =>
  Math.max(0, sound.seconds - (sound.from ?? 0));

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
 * one after another for a sound that starts again. None when the sound ran out before this began.
 */
export function soundParts(sound: DesignSound, length: number, before = 0): readonly SoundPart[] {
  const span = soundSpan(sound);
  const start = sound.from ?? 0;
  if (span <= 0 || length <= 0) return [];
  const parts: SoundPart[] = [];
  // How far into its span the sound is as this begins.
  let into = Math.max(0, before);
  if (into >= span) {
    if (!sound.again) return [];
    into %= span;
  }
  let at = 0;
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

/**
 * What's heard `t` seconds into something that plays for `length` seconds: where in the sound's file, and how loud
 * (the fade at the end counted in). Nothing when it's quiet then.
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
  return { at: part.from + (t - part.at), volume: soundVolumeAt(sound, t, length) };
}

/** How loud the sound is `t` seconds into something `length` seconds long: its own loudness, less the fade. */
export function soundVolumeAt(sound: DesignSound, t: number, length: number): number {
  const full = sound.volume ?? 1;
  if (sound.fade === false) return full;
  const fade = Math.min(SOUND_FADE_SECONDS, length / 2);
  const left = length - t;
  return left >= fade ? full : full * Math.max(0, left / fade);
}

/** When the fade begins, in seconds from the start of what's playing: nothing for a sound that stops dead. */
export const soundFadeFrom = (sound: DesignSound, length: number): number | null =>
  sound.fade === false ? null : length - Math.min(SOUND_FADE_SECONDS, length / 2);
