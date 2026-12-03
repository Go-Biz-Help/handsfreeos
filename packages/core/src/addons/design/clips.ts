/**
 * A video clip on a page (docs/designstudio.md, "Video clips"): a picture that moves. The clip itself is one of
 * core's files, kept on a design's own record, and so is a still of it (its `poster`): what the page shows at rest,
 * and what a picture, a PDF and a print of the design show. A drawing says which files they are and which part of
 * the clip plays. Which moment of a clip shows at each moment of its page is worked out here, the same sums for the
 * player and for a video, so the file looks like what was played. Browser-safe and pure, and it never reads `doc.ts`.
 */
import { z } from 'zod';

/**
 * The kinds of clip a design takes, by how a file's name ends: the videos core's files keep (`ATTACHMENT_TYPES`).
 * A browser's own word for a file's kind isn't trusted: a phone's MOV is called three different things.
 */
export const CLIP_KINDS = {
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
} as const;
export type ClipEnding = keyof typeof CLIP_KINDS;
export const CLIP_ENDINGS = Object.keys(CLIP_KINDS) as readonly ClipEnding[];
export const CLIP_TYPES: readonly string[] = Object.values(CLIP_KINDS);

/** The kind of clip a file is, from its name: nothing when it isn't one a design takes. */
export function clipKindOf(fileName: string): (typeof CLIP_KINDS)[ClipEnding] | null {
  const ending = /\.([a-z0-9]+)$/i.exec(fileName.trim())?.[1]?.toLowerCase();
  return ending && ending in CLIP_KINDS ? CLIP_KINDS[ending as ClipEnding] : null;
}

/** The kind of file a clip's still is. */
export const CLIP_STILL_TYPE = 'image/jpeg';

/** The longest clip, in seconds: three minutes, which is as long as a video of a design can be. */
export const CLIP_SECONDS_MOST = 180;
/** The least of a clip that plays, in seconds: its start and its end are never nearer than this. */
export const CLIP_PLAYS_LEAST = 0.2;
/** The longest side of a clip, in its own pixels. */
export const CLIP_SIDE_MOST = 10_000;
/**
 * How far before the end of the part that plays a clip is held once it has run out, in seconds: there's always a
 * picture there, where at the very end of a file there's often none.
 */
export const CLIP_HELD_BEFORE = 0.05;

const hundredth = (n: number): number => Math.round(n * 100) / 100;

/**
 * A clip, as the picture a box on the page holds (`DesignPicture`). Only what a person picked is kept: a part left
 * out is the usual (from the clip's own start to its own end, played once and then held on its last picture).
 */
export const DesignClip = z.object({
  from: z.literal('clip'),
  /** The clip: one of core's files, on a design's own record. */
  file: z.uuid(),
  /** A still of it, a JPEG kept the same way: what's drawn wherever the clip isn't playing. */
  poster: z.uuid(),
  /** Its name as it was picked: "Kitchen before.mp4". */
  name: z.string().trim().min(1).max(200),
  /** How long the file is, in seconds, as the browser that added it measured. */
  seconds: z.number().min(CLIP_PLAYS_LEAST).max(CLIP_SECONDS_MOST),
  /** Its size, in its own pixels. */
  width: z.int().min(1).max(CLIP_SIDE_MOST),
  height: z.int().min(1).max(CLIP_SIDE_MOST),
  /** Where in the clip it starts playing, in seconds from the clip's own start. Left out: 0. */
  start: z.number().min(0).max(CLIP_SECONDS_MOST).optional(),
  /** Where in the clip it stops, in seconds from the clip's own start. Left out: its end. */
  end: z.number().min(0).max(CLIP_SECONDS_MOST).optional(),
  /** It starts again when it runs out before its page does. Left out: it holds its last picture. */
  again: z.literal(true).optional(),
  /**
   * Set on one brought in from the free videos (./stock.ts): what the library knows it by, so where it came from is
   * said on it. Left out: the person's own.
   */
  stock: z
    .string()
    .regex(/^[A-Za-z0-9_-]{4,40}$/)
    .optional(),
});
export type DesignClip = z.infer<typeof DesignClip>;

/** What can be changed about a clip that's there. A part left out stays. `end: null` is back to the clip's own end. */
export interface ClipChange {
  readonly start?: number;
  readonly end?: number | null;
  readonly again?: boolean;
}

/** A clip with nothing kept that says the usual, and every number in its range. */
export function tidyClip(clip: DesignClip): DesignClip {
  const seconds = Math.min(CLIP_SECONDS_MOST, Math.max(CLIP_PLAYS_LEAST, hundredth(clip.seconds)));
  // It starts somewhere inside itself, with a little left to play.
  const start = Math.min(
    Math.max(0, hundredth(seconds - CLIP_PLAYS_LEAST)),
    Math.max(0, hundredth(clip.start ?? 0)),
  );
  // And stops after that, with as much: at its own end unless it's told sooner.
  const end =
    clip.end === undefined
      ? seconds
      : Math.min(seconds, Math.max(hundredth(start + CLIP_PLAYS_LEAST), hundredth(clip.end)));
  return {
    from: 'clip',
    file: clip.file,
    poster: clip.poster,
    name: clip.name,
    seconds,
    width: clip.width,
    height: clip.height,
    ...(start > 0 ? { start } : {}),
    ...(end < seconds ? { end } : {}),
    ...(clip.again ? { again: true as const } : {}),
    ...(clip.stock ? { stock: clip.stock } : {}),
  };
}

/** A clip after a change, as its drawing keeps it. */
export function clipChanged(clip: DesignClip, change: ClipChange): DesignClip {
  const { end: wasEnd, again: wasAgain, ...rest } = clip;
  const end = change.end === undefined ? wasEnd : (change.end ?? undefined);
  const again = change.again === undefined ? wasAgain === true : change.again;
  return tidyClip({
    ...rest,
    ...(change.start === undefined ? {} : { start: change.start }),
    ...(end === undefined ? {} : { end }),
    ...(again ? { again: true as const } : {}),
  });
}

/** The part of a clip that plays: from where to where in the clip's own time, and how long that is. */
export interface ClipPlays {
  readonly from: number;
  readonly to: number;
  readonly seconds: number;
}

export function clipPlays(clip: DesignClip): ClipPlays {
  const tidied = tidyClip(clip);
  const from = tidied.start ?? 0;
  const to = tidied.end ?? tidied.seconds;
  return { from, to, seconds: hundredth(to - from) };
}

/** The moment of a clip that shows at a moment of its page. */
export interface ClipMoment {
  /** Where in the clip's own time, in seconds. */
  readonly at: number;
  /** Whether the clip is running then: not before its page starts, and not once it has run out and is held. */
  readonly going: boolean;
}

/**
 * The moment of a clip that shows `t` seconds into its page's own time. It starts with its page. When the part that
 * plays runs out it starts again, if it's set to, and otherwise holds its last picture for as long as the page shows.
 */
export function clipAt(clip: DesignClip, t: number): ClipMoment {
  const plays = clipPlays(clip);
  if (!(t > 0)) return { at: plays.from, going: false };
  if (t < plays.seconds) return { at: plays.from + t, going: true };
  if (clip.again) return { at: plays.from + (t % plays.seconds), going: true };
  return { at: Math.max(plays.from, plays.to - CLIP_HELD_BEFORE), going: false };
}

/**
 * What becomes of a clip on a page that shows for `seconds`: it plays the whole of its part just as the page ends
 * (`fits`), the page ends first (`cut`, with how much of the part is never seen), it runs out first and holds its
 * last picture (`held`, from when), or it starts again until the page ends (`again`, as many times as it starts).
 */
export type ClipFate =
  | { readonly kind: 'fits' }
  | { readonly kind: 'cut'; readonly unseen: number }
  | { readonly kind: 'held'; readonly from: number }
  | { readonly kind: 'again'; readonly times: number };

export function clipFate(clip: DesignClip, seconds: number): ClipFate {
  const plays = clipPlays(clip);
  if (Math.abs(plays.seconds - seconds) < 0.05) return { kind: 'fits' };
  if (plays.seconds > seconds) return { kind: 'cut', unseen: hundredth(plays.seconds - seconds) };
  if (clip.again) return { kind: 'again', times: Math.ceil(seconds / plays.seconds - 1e-6) };
  return { kind: 'held', from: plays.seconds };
}

/** What a clip's still is called as a file: "Kitchen before (still).jpg". */
export const clipPosterName = (clipName: string): string =>
  `${clipName.replace(/\.[a-z0-9]+$/i, '').slice(0, 180) || 'Clip'} (still).jpg`;
