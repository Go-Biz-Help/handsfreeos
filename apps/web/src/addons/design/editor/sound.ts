/**
 * A design's sound in the browser (docs/designstudio.md, "Sound"): taking the file a person picks and keeping it as
 * one of core's files on the design's own record, and getting a kept one back to play or to put in a video. The sums
 * of what's heard when are core's (`@hfos/core/addons/design/sound`); this is only the file.
 */
import { ATTACHMENT_MAX_BYTES } from '@hfos/core';
import { findBeat } from '@hfos/core/addons/design/beat';
import { secondsShown } from '@hfos/core/addons/design/film';
import {
  SOUND_ENDINGS,
  SOUND_SECONDS_MOST,
  SOUND_TYPES,
  soundKindOf,
  type DesignSound,
  type SoundBeat,
} from '@hfos/core/addons/design/sound';
import { DESIGN_WORDS } from '@hfos/core/addons/design/words';
import { uploadFile } from '@/components/files/upload-zone';
import { ApiError, errorMessage } from '@/lib/api/client';
import { supabaseBrowser } from '@/lib/supabase/client';

const S = DESIGN_WORDS.editor.sound;

/** What a file picker is told to offer: by ending, and by kind for the phones that go by that. */
export const SOUND_ACCEPT = [...SOUND_ENDINGS.map((e) => `.${e}`), ...SOUND_TYPES].join(',');

/**
 * Where a sound's bytes are: the file itself, for one added while this page has been open, or its place in storage,
 * for one the design came with.
 */
export type SoundSrc =
  { readonly blob: Blob } | { readonly bucket: string; readonly objectPath: string };

/** A file that can't be a design's sound, or couldn't be kept: its message says why and what to do. */
export class SoundRefused extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SoundRefused';
  }
}

/** How long the browser waits to be told a file's length before giving up on it, in milliseconds. */
const READ_WAIT = 15_000;

/** How long a sound file is, in seconds, as this browser reads it. Rejects when it can't be read as a sound. */
export function soundSeconds(file: Blob): Promise<number> {
  return new Promise((done, fail) => {
    const url = URL.createObjectURL(file);
    const el = new Audio();
    el.preload = 'metadata';
    let over = false;
    const end = (seconds: number | null) => {
      if (over) return;
      over = true;
      window.clearTimeout(wait);
      el.removeAttribute('src');
      el.load();
      URL.revokeObjectURL(url);
      if (seconds === null) fail(new Error('Not a sound this browser can read.'));
      else done(seconds);
    };
    const wait = window.setTimeout(() => end(null), READ_WAIT);
    const known = () => Number.isFinite(el.duration) && el.duration > 0;
    el.onloadedmetadata = () => {
      if (known()) {
        end(el.duration);
        return;
      }
      // A recording with no length written in it (the web's own, often): its end is found by going past it.
      el.ondurationchange = () => {
        if (known()) end(el.duration);
      };
      el.currentTime = 1e7;
    };
    el.onerror = () => end(null);
    el.src = url;
  });
}

/**
 * Takes the file a person picked as a design's sound: checks it's one a design takes, reads how long it is, and
 * keeps it on the design's own record. Answers the sound as a drawing keeps it, and the file, so it plays at once.
 * Throws `SoundRefused`, saying what's wrong and what to do.
 *
 * While the file is on its way it's listened to for its beat (`soundBeat`), so a song arrives with its beat marked
 * and adding it is still one step to undo. A sound with no beat, or one that can't be listened to, has none.
 */
export async function addSoundFile(
  workspaceId: string,
  designId: string,
  file: File,
): Promise<{ sound: DesignSound; blob: Blob }> {
  const name = file.name.trim().slice(0, 200) || 'Sound';
  const kind = soundKindOf(name);
  if (!kind) throw new SoundRefused(S.wrongKind(name));
  if (file.size > ATTACHMENT_MAX_BYTES) throw new SoundRefused(S.tooBig(name));
  let seconds: number;
  try {
    seconds = await soundSeconds(file);
  } catch {
    throw new SoundRefused(S.cantRead(name));
  }
  if (seconds > SOUND_SECONDS_MOST + 0.05)
    throw new SoundRefused(
      S.tooLong(name, secondsShown(seconds), secondsShown(SOUND_SECONDS_MOST)),
    );
  // Said by its ending: a browser calls an M4A three different things, and core's files take one.
  const typed = new File([file], name, { type: kind });
  const listening = soundBeat({ blob: typed }).catch(() => null);
  let fileId: string;
  try {
    fileId = await uploadFile(workspaceId, 'custom_record', designId, typed);
  } catch (e) {
    // The API's own refusal says who may add files; anything else is the connection.
    throw new SoundRefused(
      e instanceof ApiError && e.status < 500 ? errorMessage(e, S.failed(name)) : S.failed(name),
    );
  }
  const beat = await listening;
  return {
    sound: {
      file: fileId,
      name,
      seconds: Math.min(SOUND_SECONDS_MOST, Math.max(0.1, Math.round(seconds * 10) / 10)),
      ...(beat ? { beat } : {}),
    },
    blob: typed,
  };
}

/** How long an address for a kept sound works, in seconds: longer than any design plays or takes to make. */
const ADDRESS_SECONDS = 3600;

/**
 * An address the browser can play a sound from, and what to call when done with it. A kept sound's is asked for
 * afresh each time: it stops working after an hour.
 */
export async function soundAddress(src: SoundSrc): Promise<{ url: string; done: () => void }> {
  if ('blob' in src) {
    const url = URL.createObjectURL(src.blob);
    return { url, done: () => URL.revokeObjectURL(url) };
  }
  const { data, error } = await supabaseBrowser()
    .storage.from(src.bucket)
    .createSignedUrl(src.objectPath, ADDRESS_SECONDS);
  if (error || !data?.signedUrl) throw new Error('The sound’s address couldn’t be got.');
  return { url: data.signedUrl, done: () => undefined };
}

/** A sound's bytes, whole: what a video's sound is mixed from. */
export async function soundBytes(src: SoundSrc): Promise<ArrayBuffer> {
  if ('blob' in src) return src.blob.arrayBuffer();
  const { url } = await soundAddress(src);
  const got = await fetch(url);
  if (!got.ok) throw new Error('The sound couldn’t be loaded.');
  return got.arrayBuffer();
}

// ------------------------------------------------------------------------------------------------ its shape

/** How many of a sound's peaks are kept for each second of it. */
const PEAKS_A_SECOND = 100;
/** The rate a sound is read out at for its shape: low, so ten minutes of it is small. */
const SHAPE_RATE = 8000;

/** A sound's shape, for drawing it along the timeline: how loud it gets in each stretch of it, from 0 to 1. */
export interface SoundShape {
  readonly peaks: Float32Array;
  /** How many of them there are for each second of the sound. */
  readonly each: number;
  /** The loudest it gets anywhere: a quiet recording is drawn as tall as a loud one, so its shape can be seen. */
  readonly most: number;
}

/** Each sound's shape, worked out once for as long as the page is open. */
const shapes = new Map<string, Promise<SoundShape>>();

/** The shape of a sound (by its file's id), read from its bytes. Rejects when this browser can't read it out. */
export function soundShape(fileId: string, src: SoundSrc): Promise<SoundShape> {
  let made = shapes.get(fileId);
  if (!made) {
    made = shapeOf(src);
    shapes.set(fileId, made);
    // One that failed is tried again the next time it's asked for.
    made.catch(() => shapes.delete(fileId));
  }
  return made;
}

/** A sound read out whole, at a low rate: what its shape is drawn from and its beat is found in. */
async function readOut(src: SoundSrc): Promise<AudioBuffer> {
  if (typeof OfflineAudioContext === 'undefined')
    throw new Error('No way to read a sound out here.');
  const bytes = await soundBytes(src);
  return new OfflineAudioContext(1, 1, SHAPE_RATE).decodeAudioData(bytes);
}

async function shapeOf(src: SoundSrc): Promise<SoundShape> {
  const heard = await readOut(src);
  const per = heard.sampleRate / PEAKS_A_SECOND;
  const peaks = new Float32Array(Math.ceil(heard.length / per));
  let loudest = 0;
  for (let c = 0; c < heard.numberOfChannels; c++) {
    const data = heard.getChannelData(c);
    for (let i = 0; i < peaks.length; i++) {
      const end = Math.min(data.length, Math.floor((i + 1) * per));
      let most = peaks[i]!;
      for (let j = Math.floor(i * per); j < end; j++) {
        const v = Math.abs(data[j]!);
        if (v > most) most = v;
      }
      peaks[i] = Math.min(1, most);
      if (peaks[i]! > loudest) loudest = peaks[i]!;
    }
  }
  return { peaks, each: PEAKS_A_SECOND, most: loudest };
}

// ------------------------------------------------------------------------------------------------ its beat

/**
 * A sound's beat, found by listening to it (core's `findBeat`; docs/designstudio.md, "The music's beat"): how many
 * a minute and where the first falls, or null for a sound with no steady beat. Rejects when the sound can't be got
 * or this browser can't read it out.
 */
export async function soundBeat(src: SoundSrc): Promise<SoundBeat | null> {
  const heard = await readOut(src);
  // Its channels as one: a beat is in all of them.
  const all = new Float32Array(heard.length);
  for (let c = 0; c < heard.numberOfChannels; c++) {
    const data = heard.getChannelData(c);
    for (let i = 0; i < all.length; i++) all[i]! += data[i]! / heard.numberOfChannels;
  }
  return findBeat(all, heard.sampleRate);
}
