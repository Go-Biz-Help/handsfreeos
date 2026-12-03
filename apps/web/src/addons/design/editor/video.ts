/**
 * A design as a video file (docs/designstudio.md, "A video"): the film the editor plays (./stage.ts, `drawFilm`),
 * drawn a picture at a time and handed to the browser's own video maker. Nothing is sent anywhere: the file is made
 * here, as every download is. It's an MP4 (H.264) where the browser can make one, which is what phones and feeds
 * take, and a WebM where it can't.
 *
 * A design's sound (docs/designstudio.md, "Sound") goes in with it: the stretches core says are heard, as loud as
 * core says, mixed by the browser before the first picture and put beside the pictures a second at a time.
 *
 * The file is put together by mediabunny, loaded only when a video is asked for.
 */
import type { DesignDoc } from '@hfos/core/addons/design/doc';
import { filmOf } from '@hfos/core/addons/design/film';
import type { PageSize } from '@hfos/core/addons/design/layout';
import { soundParts, soundRamps, type DesignSound } from '@hfos/core/addons/design/sound';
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

/** This browser couldn't read the design's sound, so there's nothing to put in the video. */
export class VideoSoundUnread extends Error {
  constructor() {
    super('This browser can’t read the design’s sound.');
    this.name = 'VideoSoundUnread';
  }
}

/** The file a video is made as here, and what its pictures are packed with. */
interface Plan {
  readonly kind: VideoKind;
  readonly codec: 'avc' | 'vp9' | 'vp8';
}

/**
 * What a video's sound is packed with: AAC, which every phone and app plays, where the browser can make it; Opus
 * where it can't, which some phones and apps won't play from an MP4.
 */
export type SoundCodec = 'aac' | 'opus';

/** A video's sound: two channels, at the rate both ways of packing it take. */
const SOUND_RATE = 48_000;
const SOUND_CHANNELS = 2;
const soundQuality = (lib: Lib) => new lib.Quality('high');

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

/** What this browser packs the sound of a video of this kind with: nothing when it can't put sound in one. */
async function soundWith(lib: Lib, kind: VideoKind): Promise<SoundCodec | null> {
  if (typeof AudioEncoder === 'undefined' || typeof OfflineAudioContext === 'undefined')
    return null;
  const can = (codec: SoundCodec) =>
    lib.canEncodeAudio(codec, {
      numberOfChannels: SOUND_CHANNELS,
      sampleRate: SOUND_RATE,
      quality: soundQuality(lib),
    });
  // A WebM holds no AAC.
  if (kind === 'mp4' && (await can('aac'))) return 'aac';
  return (await can('opus')) ? 'opus' : null;
}

/** What this browser makes a video as, and what it packs a video's sound with (nothing when it can't). */
export interface VideoHere {
  readonly kind: VideoKind;
  readonly sound: SoundCodec | null;
}

/** What this browser makes a video of this size as: nothing when it can't make one. */
export async function videoHere(size: VideoSize): Promise<VideoHere | null> {
  if (typeof VideoEncoder === 'undefined') return null;
  const lib = await import('mediabunny');
  const plan = await planWith(lib, size);
  return plan ? { kind: plan.kind, sound: await soundWith(lib, plan.kind) } : null;
}

/** A design's sound for a video: how it's played, its file's bytes, and how far into the design the video starts. */
export interface VideoSound {
  readonly sound: DesignSound;
  readonly bytes: ArrayBuffer;
  readonly before: number;
}

/**
 * The sound of a video `length` seconds long, mixed: every stretch core says is heard (`soundParts`), as loud at
 * each moment as core says it is (`soundRamps`: as loud as it's set, times its fade in, times its fade out).
 * Nothing when there's none to hear. Throws `VideoSoundUnread` when the browser can't read the file.
 */
async function mixed(under: VideoSound, length: number): Promise<AudioBuffer | null> {
  const { sound, bytes, before } = under;
  const full = sound.volume ?? 1;
  const parts = soundParts(sound, length, before);
  if (!parts.length || full <= 0) return null;
  const mix = new OfflineAudioContext(
    SOUND_CHANNELS,
    Math.max(1, Math.round(length * SOUND_RATE)),
    SOUND_RATE,
  );
  let whole: AudioBuffer;
  try {
    whole = await mix.decodeAudioData(bytes);
  } catch {
    throw new VideoSoundUnread();
  }
  // One after another: how loud it's set and its fade in, then its fade out. Each is a straight line, and where the
  // two meet the sound is as quiet as both say, which is what the player plays.
  const ramps = soundRamps(sound, length, before);
  const gain = mix.createGain();
  const up = ramps?.in;
  if (up && up.to > 0) {
    // A page late in the design starts partway up.
    gain.gain.setValueAtTime(full * Math.max(0, (0 - up.from) / (up.to - up.from)), 0);
    if (up.from > 0) gain.gain.setValueAtTime(0, up.from);
    gain.gain.linearRampToValueAtTime(full, up.to);
  } else gain.gain.setValueAtTime(full, 0);
  const fade = mix.createGain();
  const down = ramps?.out;
  // A page that starts after the fade out has begun starts partway down.
  fade.gain.setValueAtTime(
    down && down.from < 0 ? Math.max(0, down.to / (down.to - down.from)) : 1,
    0,
  );
  if (down) {
    if (down.from > 0) fade.gain.setValueAtTime(1, down.from);
    fade.gain.linearRampToValueAtTime(0, Math.min(length, down.to));
  }
  gain.connect(fade);
  fade.connect(mix.destination);
  for (const part of parts) {
    const node = mix.createBufferSource();
    node.buffer = whole;
    node.connect(gain);
    node.start(part.at, part.from, part.seconds);
  }
  return mix.startRendering();
}

/** A stretch of a sound, as a sound of its own. */
function stretch(of: AudioBuffer, from: number, to: number): AudioBuffer {
  const out = new AudioBuffer({
    numberOfChannels: of.numberOfChannels,
    length: to - from,
    sampleRate: of.sampleRate,
  });
  for (let c = 0; c < of.numberOfChannels; c++)
    out.copyToChannel(of.getChannelData(c).subarray(from, to), c);
  return out;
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
  /** What its sound is packed with: nothing when it has none. */
  readonly sound: SoundCodec | null;
}

/**
 * Makes the video: from the page named to the last, or that page alone. `design` is the design's own page size, as
 * for `drawFilm`. `onProgress` hears how much is made, from 0 to 1; `signal` stops it, and then it throws
 * `VideoStopped`. Fonts are the caller's to have ready, as for any file. `sound` is the design's sound to put under
 * it: left out where the browser can't put sound in a video, which the caller has said.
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
    readonly sound?: VideoSound | null;
  },
): Promise<MadeVideo> {
  const film = filmOf(doc, design, opts);
  const size = videoSizeOf(film.frame);
  const lib = await import('mediabunny');
  const plan = await planWith(lib, size);
  if (!plan) throw new VideoCant();
  const frames = videoFrames(film.seconds);
  // The sound first: it's mixed whole, as long as the pictures run, before any of them is drawn.
  const soundAs = opts.sound ? await soundWith(lib, plan.kind) : null;
  const heard = opts.sound && soundAs ? await mixed(opts.sound, frames / VIDEO_FPS) : null;
  if (opts.signal?.aborted) throw new VideoStopped();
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
    const voice =
      heard && soundAs
        ? new lib.AudioBufferSource({ codec: soundAs, quality: soundQuality(lib) })
        : null;
    if (voice) output.addAudioTrack(voice);
    await output.start();
    const seconds = drawn.film.seconds;
    // The sound goes in beside the pictures, a second at a time, so neither runs far ahead of the other in the file.
    let said = 0;
    const say = async (upTo: number): Promise<void> => {
      if (!voice || !heard) return;
      const to = Math.min(heard.length, Math.round(upTo * SOUND_RATE));
      if (to <= said) return;
      await voice.add(stretch(heard, said, to));
      said = to;
    };
    for (let i = 0; i < frames; i++) {
      if (opts.signal?.aborted) throw new VideoStopped();
      drawn.drawAt(videoFrameAt(i), pen);
      // Waits whenever the maker has more than it can take.
      await source.add(videoFrameAt(i), 1 / VIDEO_FPS);
      if (i % VIDEO_FPS === VIDEO_FPS - 1) await say((i + 1) / VIDEO_FPS);
      opts.onProgress?.((i + 1) / frames);
      if (i % 4 === 3) await breathe();
    }
    if (opts.signal?.aborted) throw new VideoStopped();
    await say(Infinity);
    await output.finalize();
    finished = true;
    if (!target.buffer) throw new Error('The video came out empty.');
    return {
      blob: new Blob([target.buffer], { type: VIDEO_TYPES[plan.kind] }),
      kind: plan.kind,
      size,
      seconds,
      sound: voice ? soundAs : null,
    };
  } finally {
    drawn.destroy();
    // Lets go of what was made so far.
    if (!finished) await output.cancel().catch(() => undefined);
  }
}
