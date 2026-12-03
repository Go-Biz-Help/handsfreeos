/**
 * Taking a picture's background away (docs/designstudio.md, "AI pictures"): asked of fal.ai's hosted Bria RMBG 2.0,
 * a cut-out model. The owner's pick (2 Dec 2026): it finds what the picture is of and leaves that exactly as it was,
 * where an image model would draw the whole picture again and change faces, logos and small details on the way.
 *
 * - **One request, answered while the job waits:** the picture goes as a `data:` address, and `sync_mode` asks for
 *   the answer the same way, so nothing is fetched from anywhere afterwards.
 * - **Nothing is kept at fal:** `sync_mode` leaves the answer out of its history, and `X-Fal-Store-IO: 0` leaves the
 *   request out.
 * - **Only the answer's see-through layer is used.** It's laid over the picture as it was, at the picture's own
 *   size, so every pixel that stays is the real photo's.
 * - **The key is HandsFreeOS's own account there:** `ADDON_PLATFORM_KEYS` under `design.fal` (`key`), which FAL_KEY
 *   alone also fills (env.ts). It never leaves the worker. Without it Remove background is off.
 *
 * fal charges per picture ($0.018 on 2 Dec 2026), from credit bought ahead. The business is charged the price of
 * `ai.cutout`, 1.5× that, by the job that asked (./aipictures.ts).
 */
import sharp from 'sharp';
import { platformKeyName } from '../connections';
import type { AddonScopeContext } from '../types';

export const CUTOUT_MODEL = 'fal-ai/bria/background/remove';
export const CUTOUT_ENDPOINT = `https://fal.run/${CUTOUT_MODEL}`;
/** What fal lists one cut-out at, in millionths of a dollar: kept beside the charge, to check the price against. */
export const CUTOUT_COST_MICROS = 18_000;

const WAIT_MS = 90_000;
/** The most an answer may weigh: a 2,000-pixel PNG is a few megabytes. */
const ANSWER_MOST = 40 * 1024 * 1024;
/** Where fal keeps an answer it didn't send inline: its own file host, and nowhere else. */
const ANSWER_HOST = /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)*\.fal\.media\/[\w./%~-]+$/i;

export class CutoutError extends Error {
  constructor(
    message: string,
    /** Worth trying again in a moment: the service busy or down, not something about this picture. */
    readonly retryable: boolean,
    /** `unreadable`: it couldn't open the picture. `nothing`: nothing was cut away, or nothing was left. */
    readonly why: 'busy' | 'unreadable' | 'nothing' = 'busy',
  ) {
    super(message);
    this.name = 'CutoutError';
  }
}

/** HandsFreeOS's key at fal; null when Remove background isn't set up here. */
export const cutoutKeyOf = (ctx: Pick<AddonScopeContext, 'addonConnect'>): string | null =>
  ctx.addonConnect?.platformKeys[platformKeyName('design', 'fal')]?.['key'] ?? null;

/** A picture's bytes from a `data:` address; null when it isn't one. */
function fromDataAddress(url: string): Buffer | null {
  const m = /^data:image\/[a-z0-9.+-]+;base64,([A-Za-z0-9+/=\s]+)$/i.exec(url);
  return m ? Buffer.from(m[1]!, 'base64') : null;
}

/**
 * The picture's own pixels, see-through wherever `mask` is dark: a PNG at the picture's own size. `mask` is one number
 * a pixel, 0 for gone and 255 for kept.
 *
 * In two steps, since sharp takes a picture's own see-through layer off after it joins a new one on: done in one, the
 * mask would be thrown away with it.
 */
async function cutWith(original: Buffer, mask: Buffer, width: number, height: number) {
  const colors = await sharp(original).removeAlpha().toColourspace('srgb').raw().toBuffer();
  return sharp(colors, { raw: { width, height, channels: 3 } })
    .joinChannel(mask, { raw: { width, height, channels: 1 } })
    .png()
    .toBuffer();
}

/**
 * The picture with its background see-through, as a PNG. Throws CutoutError: retryable when the service was busy,
 * `unreadable` when it couldn't open the picture, `nothing` when it found nothing to cut away or left nothing.
 */
export async function cutOut(
  key: string,
  original: Buffer,
  send: typeof fetch = fetch,
): Promise<Buffer> {
  let width: number;
  let height: number;
  let sent: Buffer;
  try {
    const meta = await sharp(original, { failOn: 'error' }).metadata();
    if (!meta.width || !meta.height) throw new Error('no size');
    width = meta.width;
    height = meta.height;
    // One format the service is sure to read. See-through parts go white, as a page would show them.
    sent = await sharp(original).flatten({ background: '#ffffff' }).jpeg({ quality: 92 }).toBuffer();
  } catch {
    throw new CutoutError('The picture couldn’t be opened.', false, 'unreadable');
  }

  let res: Response;
  try {
    res = await send(CUTOUT_ENDPOINT, {
      method: 'POST',
      headers: {
        authorization: `Key ${key}`,
        'content-type': 'application/json',
        'x-fal-store-io': '0',
      },
      body: JSON.stringify({
        image_url: `data:image/jpeg;base64,${sent.toString('base64')}`,
        sync_mode: true,
      }),
      signal: AbortSignal.timeout(WAIT_MS),
    });
  } catch (e) {
    throw new CutoutError(
      `The cut-out service didn’t answer: ${e instanceof Error ? e.message : String(e)}`,
      true,
    );
  }
  const body = (await res.json().catch(() => null)) as {
    image?: { url?: unknown };
    detail?: unknown;
  } | null;
  if (!res.ok) {
    const detail =
      typeof body?.detail === 'string' ? body.detail : JSON.stringify(body?.detail ?? '');
    throw new CutoutError(
      `The cut-out service said ${res.status}${detail ? `: ${detail.slice(0, 200)}` : ''}`,
      res.status === 408 || res.status === 429 || res.status >= 500,
      // 422 is its answer to a picture it couldn't read.
      res.status === 422 ? 'unreadable' : 'busy',
    );
  }
  const url = typeof body?.image?.url === 'string' ? body.image.url : '';
  let answer = fromDataAddress(url);
  if (!answer && ANSWER_HOST.test(url)) {
    // It kept the answer as a file after all: fetched from its own host only, following nothing.
    try {
      const got = await send(url, { redirect: 'error', signal: AbortSignal.timeout(WAIT_MS) });
      if (got.ok) answer = Buffer.from(await got.arrayBuffer());
    } catch {
      answer = null;
    }
  }
  if (!answer || answer.length > ANSWER_MOST)
    throw new CutoutError('The cut-out service sent no picture back.', true);

  let mask: Buffer;
  try {
    mask = await sharp(answer, { failOn: 'error' })
      .ensureAlpha()
      .extractChannel(3)
      .resize(width, height, { fit: 'fill' })
      .raw()
      .toBuffer();
  } catch {
    throw new CutoutError('The cut-out service’s answer couldn’t be opened.', true);
  }
  let kept = 0;
  for (const v of mask) kept += v;
  const share = kept / (mask.length * 255);
  if (share > 0.985)
    throw new CutoutError('Nothing was cut away from the picture.', false, 'nothing');
  if (share < 0.01) throw new CutoutError('Nothing of the picture was left.', false, 'nothing');
  return cutWith(original, mask, width, height);
}

/**
 * The stand-in cut-out (development and the browser tests, never production): the middle of the picture kept as an
 * oval and the rest made see-through, with nothing asked of anyone.
 */
export async function standInCutOut(original: Buffer): Promise<Buffer> {
  const meta = await sharp(original).metadata();
  const width = meta.width ?? 1;
  const height = meta.height ?? 1;
  const oval = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#000"/><ellipse cx="${width / 2}" cy="${height / 2}" rx="${width * 0.35}" ry="${height * 0.35}" fill="#fff"/></svg>`,
  );
  const mask = await sharp(oval).resize(width, height, { fit: 'fill' }).extractChannel(0).raw().toBuffer();
  return cutWith(original, mask, width, height);
}
