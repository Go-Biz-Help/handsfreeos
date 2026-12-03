/**
 * A design as a video (docs/designstudio.md, "A video"): how big it comes out, how many pictures a second it's made
 * of, and how long one may be. The pictures themselves are a film's (./film.ts) and are drawn in the browser, which
 * also makes the file. Pure: no drawing and no browser here.
 */
import type { PageSize } from './layout';

/** Pictures a second: what feeds and phones play smoothly. */
export const VIDEO_FPS = 30;
/** The longer side, in pixels, at most: full HD, which every phone and feed shows whole. */
export const VIDEO_LONG_MOST = 1920;
/** The shorter side a small page is brought up to, so its words stay sharp on a phone. */
export const VIDEO_SHORT_AIM = 1080;
/** The longest video, in seconds: the file is put together in the browser's memory. */
export const VIDEO_SECONDS_MOST = 180;

/** A video's size in pixels: both even, as its makers ask. */
export interface VideoSize {
  readonly width: number;
  readonly height: number;
}

const even = (n: number): number => Math.max(2, 2 * Math.round(n / 2));

/**
 * How big a video of a film comes out, from the page it starts on. A page to post comes out at its own pixels. A
 * small one (a flyer measured in inches, a business card) is brought up until its shorter side is full HD's, and a
 * big one down until its longer side is.
 */
export function videoSizeOf(frame: PageSize): VideoSize {
  const long = Math.max(frame.width, frame.height);
  const short = Math.min(frame.width, frame.height);
  const scale = Math.min(VIDEO_LONG_MOST / long, Math.max(1, VIDEO_SHORT_AIM / short));
  return { width: even(frame.width * scale), height: even(frame.height * scale) };
}

/** How many pictures a video of this many seconds is made of: one at least. */
export const videoFrames = (seconds: number): number =>
  Math.max(1, Math.round(seconds * VIDEO_FPS));

/** When a picture shows, in seconds from the start, counted from 0. */
export const videoFrameAt = (index: number): number => index / VIDEO_FPS;

/** Whether a film of this many seconds is too long to make a video of. */
export const videoTooLong = (seconds: number): boolean => seconds > VIDEO_SECONDS_MOST + 1e-6;

/** The kinds of file a video comes as: an MP4 wherever the browser can make one, a WebM where it can't. */
export const VIDEO_KINDS = ['mp4', 'webm'] as const;
export type VideoKind = (typeof VIDEO_KINDS)[number];
export const VIDEO_TYPES: Readonly<Record<VideoKind, string>> = {
  mp4: 'video/mp4',
  webm: 'video/webm',
};
