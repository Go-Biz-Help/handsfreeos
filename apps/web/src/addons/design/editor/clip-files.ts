/**
 * Where a design's video clips and their stills are (docs/designstudio.md, "Video clips"): the file itself, for one
 * added while this page has been open, or its place in storage, for one a design came with. Whoever reads a design
 * says where its clips are (`noteClipFiles`, from `clipFiles` on `design.design.get`) before it's drawn, and the
 * drawing code then finds each still by its file's id. This is only where the files are: what's seen when is core's
 * (`@hfos/core/addons/design/clips`), and taking a new clip is ./clip.ts.
 */
import type { DesignClip } from '@hfos/core/addons/design/clips';
import { supabaseBrowser } from '@/lib/supabase/client';

/** Where a clip's bytes are, or its still's. */
export type ClipSrc =
  { readonly blob: Blob } | { readonly bucket: string; readonly objectPath: string };

/** Every clip and still met since the page opened, by its file's id. */
const places = new Map<string, ClipSrc>();

/** Where a design's clips and stills are kept, as a design read from the API says. One added here stays the file. */
export function noteClipFiles(
  files: readonly {
    readonly fileId: string;
    readonly bucket: string;
    readonly objectPath: string;
  }[],
): void {
  for (const f of files)
    if (!places.has(f.fileId)) places.set(f.fileId, { bucket: f.bucket, objectPath: f.objectPath });
}

/** A clip or a still that's here as the file itself: one just added, or one whose bytes were got. */
export function keepClipFile(fileId: string, blob: Blob): void {
  places.set(fileId, { blob });
}

/** Where a clip or a still is: nothing for one whose file was deleted, or that nobody has said. */
export const clipFileSrc = (fileId: string): ClipSrc | null => places.get(fileId) ?? null;

/** How long an address for a kept file works, in seconds: longer than any design plays or takes to make. */
const ADDRESS_SECONDS = 3600;

/**
 * An address the browser can play a clip from, and what to call when done with it. A kept clip's is asked for afresh
 * each time: it stops working after an hour.
 */
export async function clipAddress(src: ClipSrc): Promise<{ url: string; done: () => void }> {
  if ('blob' in src) {
    const url = URL.createObjectURL(src.blob);
    return { url, done: () => URL.revokeObjectURL(url) };
  }
  const { data, error } = await supabaseBrowser()
    .storage.from(src.bucket)
    .createSignedUrl(src.objectPath, ADDRESS_SECONDS);
  if (error || !data?.signedUrl) throw new Error('The clip’s address couldn’t be got.');
  return { url: data.signedUrl, done: () => undefined };
}

/** A clip's bytes, whole, kept from then on: what a video's pictures are read out of. Nothing for one that's gone. */
export async function clipBlob(fileId: string): Promise<Blob | null> {
  const src = places.get(fileId);
  if (!src) return null;
  if ('blob' in src) return src.blob;
  const { url } = await clipAddress(src);
  const got = await fetch(url);
  if (!got.ok) throw new Error('The clip couldn’t be loaded.');
  const blob = await got.blob();
  places.set(fileId, { blob });
  return blob;
}

// ------------------------------------------------------------------------------------------------ stills

/** How a clip's still is asked for where a picture's address goes: by its file's id. */
const STILL = 'clip-still:';

/** A clip's still, as the drawing code asks for a picture (`srcOf`). */
export const clipStillSrc = (clip: Pick<DesignClip, 'poster'>): string => `${STILL}${clip.poster}`;
export const isClipStill = (src: string): boolean => src.startsWith(STILL);

/** Each still's own address, got once for as long as the page is open. */
const stills = new Map<string, Promise<string>>();

/**
 * A still's address, to draw it from: its bytes, got once, so the address never stops working and a page it's drawn
 * on can still be saved as a file. Nothing for a still that isn't there. Rejects when it can't be loaded just now.
 */
export function clipStillAddress(src: string): Promise<string | null> {
  const id = src.slice(STILL.length);
  const place = places.get(id);
  if (!place) return Promise.resolve(null);
  let got = stills.get(id);
  if (!got) {
    got = (async () => {
      if ('blob' in place) return URL.createObjectURL(place.blob);
      const { url } = await clipAddress(place);
      const res = await fetch(url);
      if (!res.ok) throw new Error('The clip’s still couldn’t be loaded.');
      return URL.createObjectURL(await res.blob());
    })();
    stills.set(id, got);
    // One that failed is tried again the next time it's asked for.
    got.catch(() => stills.delete(id));
  }
  return got;
}

let blank: string | undefined;

/** What's drawn in place of a still that isn't there: plain pale gray, so a drawing never fails for it. */
export function clipBlank(): string {
  if (blank === undefined) {
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 9;
    const pen = canvas.getContext('2d');
    if (pen) {
      pen.fillStyle = '#cfd3d9';
      pen.fillRect(0, 0, canvas.width, canvas.height);
    }
    blank = canvas.toDataURL('image/png');
  }
  return blank;
}
