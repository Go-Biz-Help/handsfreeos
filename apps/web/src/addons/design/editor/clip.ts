/**
 * A design's video clips in the browser (docs/designstudio.md, "Video clips"): taking the file a person picks, with a
 * still of it, and keeping both as core's files on the design's own record; and the players that show a clip while a
 * design plays. Which moment of a clip shows when is core's (`@hfos/core/addons/design/clips`); where its files are
 * is ./clip-files.ts.
 */
import { ATTACHMENT_MAX_BYTES } from '@hfos/core';
import {
  CLIP_ENDINGS,
  CLIP_PLAYS_LEAST,
  CLIP_SECONDS_MOST,
  CLIP_SIDE_MOST,
  CLIP_STILL_TYPE,
  CLIP_TYPES,
  clipKindOf,
  clipPosterName,
  tidyClip,
  type ClipMoment,
  type DesignClip,
} from '@hfos/core/addons/design/clips';
import type { DesignDoc } from '@hfos/core/addons/design/doc';
import { secondsShown } from '@hfos/core/addons/design/film';
import { DESIGN_WORDS } from '@hfos/core/addons/design/words';
import { useEffect, useState } from 'react';
import { uploadFile } from '@/components/files/upload-zone';
import { ApiError, errorMessage } from '@/lib/api/client';
import {
  clipAddress,
  clipFileSrc,
  clipStillAddress,
  clipStillSrc,
  keepClipFile,
} from './clip-files';

const C = DESIGN_WORDS.editor.clip;

/** What a file picker is told to offer: by ending, and by kind for the phones that go by that. */
export const CLIP_ACCEPT = [...CLIP_ENDINGS.map((e) => `.${e}`), ...CLIP_TYPES].join(',');

/** A file that can't be a clip on a design, or couldn't be kept: its message says why and what to do. */
export class ClipRefused extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ClipRefused';
  }
}

/** How long the browser waits for a clip to answer before giving up on it, in milliseconds. */
const READ_WAIT = 20_000;
/** The longest side of a clip's still, in pixels: full HD, which is as sharp as a video of a design gets. */
const STILL_SIDE = 1920;
/** How far into a clip its still is taken, in seconds: a hair in, where every browser has a picture to show. */
const STILL_AT = 0.04;

/** Waits for one of a player's events, or fails on its error or after too long. */
function heard(el: HTMLVideoElement, event: string, then?: () => void): Promise<void> {
  return new Promise((done, fail) => {
    const end = (err?: Error) => {
      window.clearTimeout(wait);
      el.removeEventListener(event, ok);
      el.removeEventListener('error', bad);
      if (err) fail(err);
      else done();
    };
    const ok = () => end();
    const bad = () => end(new Error('Not a video this browser can play.'));
    const wait = window.setTimeout(() => end(new Error('The video took too long.')), READ_WAIT);
    el.addEventListener(event, ok);
    el.addEventListener('error', bad);
    then?.();
  });
}

/** A clip as this browser reads it: how long it is, its size in its own pixels, and a still of its first picture. */
interface ReadClip {
  readonly seconds: number;
  readonly width: number;
  readonly height: number;
  readonly still: Blob;
}

/**
 * An address this browser's player reads a picked file from, until it's let go. Only ever one the browser made itself
 * (`blob:`, then the page it's for): a player is handed nothing else as its source, whatever the file is.
 */
function ownAddress(file: Blob): string {
  const url = URL.createObjectURL(file);
  if (!/^blob:[\w.:/[\]%-]+$/.test(url)) {
    URL.revokeObjectURL(url);
    throw new Error('Not an address of this browser’s own.');
  }
  return url;
}

/** Reads a clip with the browser's own player. Rejects when it can't be played here, or has no pictures. */
async function readClip(file: Blob): Promise<ReadClip> {
  const url = ownAddress(file);
  const el = document.createElement('video');
  el.muted = true;
  el.playsInline = true;
  el.preload = 'auto';
  try {
    await heard(el, 'loadeddata', () => {
      el.src = url;
    });
    if (!(Number.isFinite(el.duration) && el.duration > 0)) {
      // A recording with no length written in it (the web's own, often): its end is found by going past it.
      await heard(el, 'seeked', () => {
        el.currentTime = 1e7;
      });
      if (!(Number.isFinite(el.duration) && el.duration > 0)) throw new Error('No length.');
    }
    const seconds = el.duration;
    const width = el.videoWidth;
    const height = el.videoHeight;
    if (!(width > 0 && height > 0)) throw new Error('No pictures.');
    await heard(el, 'seeked', () => {
      el.currentTime = Math.min(STILL_AT, seconds / 2);
    });
    const scale = Math.min(1, STILL_SIDE / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const pen = canvas.getContext('2d', { alpha: false });
    if (!pen) throw new Error('No canvas.');
    pen.drawImage(el, 0, 0, canvas.width, canvas.height);
    const still = await new Promise<Blob | null>((done) =>
      canvas.toBlob(done, CLIP_STILL_TYPE, 0.86),
    );
    if (!still) throw new Error('No still.');
    return { seconds, width, height, still };
  } finally {
    el.removeAttribute('src');
    el.load();
    URL.revokeObjectURL(url);
  }
}

/**
 * Takes the file a person picked as a clip: checks it's one a design takes, reads how long it is and how big, takes
 * a still of it, and keeps the clip and its still on the design's own record. Answers the clip as a drawing keeps it;
 * its files are here from then on, so it plays at once. Throws `ClipRefused`, saying what's wrong and what to do.
 */
export async function addClipFile(
  workspaceId: string,
  designId: string,
  file: File,
): Promise<DesignClip> {
  const name = file.name.trim().slice(0, 200) || 'Clip';
  const kind = clipKindOf(name);
  if (!kind) throw new ClipRefused(C.wrongKind(name));
  if (file.size > ATTACHMENT_MAX_BYTES) throw new ClipRefused(C.tooBig(name));
  let read: ReadClip;
  try {
    read = await readClip(file);
  } catch {
    throw new ClipRefused(C.cantRead(name));
  }
  if (read.seconds > CLIP_SECONDS_MOST + 0.05)
    throw new ClipRefused(
      C.tooLong(name, secondsShown(read.seconds), secondsShown(CLIP_SECONDS_MOST)),
    );
  if (Math.max(read.width, read.height) > CLIP_SIDE_MOST) throw new ClipRefused(C.cantRead(name));
  // Said by its ending: a browser calls a phone's MOV three different things, and core's files take one.
  const typed = new File([file], name, { type: kind });
  const still = new File([read.still], clipPosterName(name), { type: CLIP_STILL_TYPE });
  let fileId: string;
  let posterId: string;
  try {
    [fileId, posterId] = await Promise.all([
      uploadFile(workspaceId, 'custom_record', designId, typed),
      uploadFile(workspaceId, 'custom_record', designId, still),
    ]);
  } catch (e) {
    // The API's own refusal says who may add files; anything else is the connection.
    throw new ClipRefused(
      e instanceof ApiError && e.status < 500 ? errorMessage(e, C.failed(name)) : C.failed(name),
    );
  }
  keepClipFile(fileId, typed);
  keepClipFile(posterId, still);
  return tidyClip({
    from: 'clip',
    file: fileId,
    poster: posterId,
    name,
    seconds: Math.min(CLIP_SECONDS_MOST, Math.max(CLIP_PLAYS_LEAST, read.seconds)),
    width: read.width,
    height: read.height,
  });
}

/** A clip's still as an address a page can show, once it's here: nothing until then, or for one that's gone. */
export function useClipStill(clip: Pick<DesignClip, 'poster'> | null | undefined): string | null {
  const poster = clip?.poster;
  const [got, setGot] = useState<{ readonly poster: string; readonly url: string } | null>(null);
  useEffect(() => {
    if (!poster) return;
    let on = true;
    clipStillAddress(clipStillSrc({ poster })).then(
      (url) => {
        if (on && url) setGot({ poster, url });
      },
      () => undefined,
    );
    return () => {
      on = false;
    };
  }, [poster]);
  return got && got.poster === poster ? got.url : null;
}

// ------------------------------------------------------------------------------------------------ playing

/** A clip on a page, as the players know it: the thing that holds it, and the clip. */
export interface ClipThing {
  readonly id: string;
  readonly clip: DesignClip;
}

/** The clips on the pages a design plays: every one from the page it starts on, or on that page alone. */
export function clipThingsOf(
  doc: DesignDoc,
  from: { readonly from?: number; readonly only?: boolean } = {},
): ClipThing[] {
  const first = from.from ?? 0;
  const pages = from.only ? doc.pages.slice(first, first + 1) : doc.pages.slice(first);
  return pages.flatMap((p) =>
    p.layers.flatMap((l) =>
      l.kind === 'image' && l.picture.from === 'clip' ? [{ id: l.id, clip: l.picture }] : [],
    ),
  );
}

/** How far a clip may be from where its page is before it's put back, in seconds. */
const DRIFT_MOST = 0.25;
/** How near a clip that's held is put to its moment, in seconds: nearer than a picture of it lasts. */
const HELD_NEAR = 0.02;
/** How long the pictures wait for the clips to be ready, in milliseconds: after that they play with their stills. */
const CLIP_WAIT = 6000;

/**
 * The clips of a design that's playing (./player.tsx): each has the browser's own player, with no sound, and the
 * pictures keep the time. Every picture drawn asks each clip that's showing for its moment (`frameOf`), which puts
 * the clip's player there, going or held, and answers it to be drawn; a clip that isn't ready answers nothing, and its
 * still shows. `onFrame` is called when a held clip has a new picture to show, so the page can be drawn again.
 */
export class ClipPlayers {
  private readonly els = new Map<string, HTMLVideoElement>();
  private readonly asked = new Map<string, number>();
  private readonly seen = new Set<string>();
  private readonly letGo: (() => void)[] = [];
  private on = false;
  private gone = false;
  /** Settles once every clip has a picture to show, or has been waited for long enough: false when one hasn't. */
  readonly ready: Promise<boolean>;

  constructor(things: readonly ClipThing[], onFrame: () => void) {
    this.ready = Promise.all(
      things.map(async (thing): Promise<boolean> => {
        const src = clipFileSrc(thing.clip.file);
        // One whose file was deleted shows its still, and the panel says so.
        if (!src) return true;
        try {
          const got = await clipAddress(src);
          if (this.gone) {
            got.done();
            return true;
          }
          this.letGo.push(got.done);
          const el = document.createElement('video');
          el.muted = true;
          el.playsInline = true;
          el.preload = 'auto';
          this.els.set(thing.id, el);
          const fresh = () => {
            if (!this.gone) onFrame();
          };
          el.addEventListener('seeked', fresh);
          el.addEventListener('loadeddata', fresh);
          await heard(el, 'loadeddata', () => {
            el.src = got.url;
          });
          return true;
        } catch {
          return false;
        }
      }),
    ).then((all) => all.every(Boolean));
  }

  /** `ready`, or false once the clips have been waited for long enough. */
  soon(): Promise<boolean> {
    return Promise.race([
      this.ready,
      new Promise<boolean>((done) => window.setTimeout(() => done(false), CLIP_WAIT)),
    ]);
  }

  /** Whether the design is going: held, every clip is held at its moment. */
  going(on: boolean): void {
    this.on = on;
  }

  /** A clip's picture at a moment, as the drawing code asks for it: its player, put there. */
  readonly frameOf = (thing: { readonly id: string }, moment: ClipMoment): unknown => {
    const el = this.els.get(thing.id);
    if (!el || this.gone) return null;
    this.seen.add(thing.id);
    const off = Math.abs(el.currentTime - moment.at);
    const was = this.asked.get(thing.id);
    const put = (): void => {
      // A place it's been sent to already isn't asked for twice: a player lands near it, not always on it.
      if (el.seeking || (was !== undefined && Math.abs(was - moment.at) < 1e-3)) return;
      this.asked.set(thing.id, moment.at);
      el.currentTime = moment.at;
    };
    if (this.on && moment.going) {
      if (off > DRIFT_MOST) put();
      else this.asked.delete(thing.id);
      if (el.paused) void el.play().catch(() => undefined);
    } else {
      if (!el.paused) el.pause();
      if (off > HELD_NEAR) put();
    }
    // HAVE_CURRENT_DATA: there's a picture to draw.
    return el.readyState >= 2 ? el : null;
  };

  /** After a picture is drawn: a clip that wasn't on it (its page isn't showing) is held. */
  settle(): void {
    for (const [id, el] of this.els) if (!this.seen.has(id) && !el.paused) el.pause();
    this.seen.clear();
  }

  destroy(): void {
    this.gone = true;
    for (const el of this.els.values()) {
      el.pause();
      el.removeAttribute('src');
      el.load();
    }
    this.els.clear();
    for (const done of this.letGo) done();
  }
}
