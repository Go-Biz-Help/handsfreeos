/**
 * A design as a video file (docs/designstudio.md, "A video"): the film the editor plays (./stage.ts, `drawFilm`),
 * drawn a picture at a time and handed to the browser's own video maker. Nothing is sent anywhere: the file is made
 * here, as every download is. It's an MP4 (H.264) where the browser can make one, which is what phones and feeds
 * take, and a WebM where it can't.
 *
 * The file is put together by mediabunny, loaded only when a video is asked for.
 */
import type { DesignDoc } from '@hfos/core/addons/design/doc';
import { filmOf } from '@hfos/core/addons/design/film';
import type { PageSize } from '@hfos/core/addons/design/layout';
import {
  VIDEO_FPS,
  VIDEO_TYPES,
  videoFrameAt,
  videoFrames,
  videoSizeOf,
  type VideoKind,
  type VideoSize,
} from '@hfos/core/addons/design/video';
import type * as Mediabunny from 'mediabunny';
import { drawFilm, type SrcOf } from './stage';

/** The library, which comes only when a video is asked for. */
type Lib = typeof Mediabunny;

/** The person pressed Stop. */
export class VideoStopped extends Error {
  constructor() {
    super('The video was stopped.');
    this.name = 'VideoStopped';
  }
}

/** This browser can't make a video at all. */
export class VideoCant extends Error {
  constructor() {
    super('This browser can’t make a video.');
    this.name = 'VideoCant';
  }
}

/** The file a video is made as here, and what its pictures are packed with. */
interface Plan {
  readonly kind: VideoKind;
  readonly codec: 'avc' | 'vp9' | 'vp8';
}

/**
 * How good the pictures are: the best there is. Words and flat color stay clean while a whole page slides, which a
 * step down leaves blocky, and the file is only a little bigger for it.
 */
const quality = (lib: Lib) => new lib.Quality('very-high');

async function planWith(lib: Lib, size: VideoSize): Promise<Plan | null> {
  if (typeof VideoEncoder === 'undefined') return null;
  const can = (codec: Plan['codec']) =>
    lib.canEncodeVideo(codec, { ...size, quality: quality(lib) });
  if (await can('avc')) return { kind: 'mp4', codec: 'avc' };
  if (await can('vp9')) return { kind: 'webm', codec: 'vp9' };
  if (await can('vp8')) return { kind: 'webm', codec: 'vp8' };
  return null;
}

/** What this browser makes a video of this size as: nothing when it can't make one. */
export async function videoKindHere(size: VideoSize): Promise<VideoKind | null> {
  if (typeof VideoEncoder === 'undefined') return null;
  const plan = await planWith(await import('mediabunny'), size);
  return plan?.kind ?? null;
}

/**
 * Lets the page catch up: the percent shows and Stop can be pressed. Not a timer, which a tab that isn't being
 * looked at slows to a crawl.
 */
const breathe = (): Promise<void> =>
  new Promise((done) => {
    const pipe = new MessageChannel();
    pipe.port1.onmessage = () => {
      pipe.port1.close();
      done();
    };
    pipe.port2.postMessage(null);
  });

export interface MadeVideo {
  readonly blob: Blob;
  readonly kind: VideoKind;
  readonly size: VideoSize;
  readonly seconds: number;
}

/**
 * Makes the video: from the page named to the last, or that page alone. `design` is the design's own page size, as
 * for `drawFilm`. `onProgress` hears how much is made, from 0 to 1; `signal` stops it, and then it throws
 * `VideoStopped`. Fonts are the caller's to have ready, as for any file.
 */
export async function makeVideo(
  doc: DesignDoc,
  design: PageSize,
  srcOf: SrcOf,
  opts: {
    readonly from: number;
    readonly only: boolean;
    readonly signal?: AbortSignal;
    readonly onProgress?: (share: number) => void;
  },
): Promise<MadeVideo> {
  const size = videoSizeOf(filmOf(doc, design, opts).frame);
  const lib = await import('mediabunny');
  const plan = await planWith(lib, size);
  if (!plan) throw new VideoCant();
  const drawn = await drawFilm(doc, design, srcOf, { size, from: opts.from, only: opts.only });
  const target = new lib.BufferTarget();
  const output = new lib.Output({
    // The parts a player reads first go at the front, so the video starts at once wherever it's posted.
    format:
      plan.kind === 'mp4'
        ? new lib.Mp4OutputFormat({ fastStart: 'in-memory' })
        : new lib.WebMOutputFormat(),
    target,
  });
  let finished = false;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const pen = canvas.getContext('2d', { alpha: false });
    if (!pen) throw new VideoCant();
    const source = new lib.CanvasSource(canvas, {
      codec: plan.codec,
      quality: quality(lib),
      keyFrameInterval: 2,
    });
    output.addVideoTrack(source, { frameRate: VIDEO_FPS });
    await output.start();
    const seconds = drawn.film.seconds;
    const frames = videoFrames(seconds);
    for (let i = 0; i < frames; i++) {
      if (opts.signal?.aborted) throw new VideoStopped();
      drawn.drawAt(videoFrameAt(i), pen);
      // Waits whenever the maker has more than it can take.
      await source.add(videoFrameAt(i), 1 / VIDEO_FPS);
      opts.onProgress?.((i + 1) / frames);
      if (i % 4 === 3) await breathe();
    }
    if (opts.signal?.aborted) throw new VideoStopped();
    await output.finalize();
    finished = true;
    if (!target.buffer) throw new Error('The video came out empty.');
    return {
      blob: new Blob([target.buffer], { type: VIDEO_TYPES[plan.kind] }),
      kind: plan.kind,
      size,
      seconds,
    };
  } finally {
    drawn.destroy();
    // Lets go of what was made so far.
    if (!finished) await output.cancel().catch(() => undefined);
  }
}
