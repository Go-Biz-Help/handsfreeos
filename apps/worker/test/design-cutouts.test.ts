/**
 * Taking a picture's background away (src/addons/design/cutouts.ts), with a stand-in for fal.ai and no database.
 * What's checked is what the owner picked it for: every pixel that stays is the real photo's, nothing is kept at the
 * service, and each way it can go wrong says which it was.
 */
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import {
  CUTOUT_ENDPOINT,
  cutOut,
  cutoutKeyOf,
  CutoutError,
  standInCutOut,
} from '../src/addons/design/cutouts';
import { readEnv } from '../src/env';

const WIDTH = 80;
const HEIGHT = 60;

/** A photo: red on the left half, blue on the right, with nothing see-through. */
const photo = () =>
  sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}"><rect width="${WIDTH / 2}" height="${HEIGHT}" fill="#ff0000"/><rect x="${WIDTH / 2}" width="${WIDTH / 2}" height="${HEIGHT}" fill="#0000ff"/></svg>`,
    ),
  )
    .png()
    .toBuffer();

/**
 * What the service sends back: a PNG whose left half is kept and whose right half is see-through. Its colors are
 * all green, and it's half the size, so anything of it that reached the answer would show.
 */
const answerPng = (keep: 'left' | 'all' | 'none' = 'left') =>
  sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH / 2}" height="${HEIGHT / 2}">${
        keep === 'none'
          ? ''
          : `<rect width="${keep === 'all' ? WIDTH / 2 : WIDTH / 4}" height="${HEIGHT / 2}" fill="#00ff00"/>`
      }</svg>`,
    ),
  )
    .png()
    .toBuffer();

const inline = async (keep: 'left' | 'all' | 'none' = 'left') =>
  Response.json({
    image: { url: `data:image/png;base64,${(await answerPng(keep)).toString('base64')}` },
  });

/** A stand-in service: answers each request in turn and keeps what was asked. */
function service(...answers: (Response | Error)[]) {
  const asked: { url: string; init: RequestInit | undefined }[] = [];
  const send = (async (url: string | URL | Request, init?: RequestInit) => {
    asked.push({ url: String(url), init });
    const next = answers.shift();
    if (!next) throw new Error('asked more times than expected');
    if (next instanceof Error) throw next;
    return next;
  }) as typeof fetch;
  return { asked, send };
}

/** One pixel of a picture, as [red, green, blue, see-through]. */
async function pixel(png: Buffer, x: number, y: number): Promise<number[]> {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const at = (y * info.width + x) * 4;
  return [...data.subarray(at, at + 4)];
}

const failure = (run: Promise<unknown>) =>
  run.then(
    () => {
      throw new Error('it should have failed');
    },
    (e: unknown) => {
      expect(e).toBeInstanceOf(CutoutError);
      return e as CutoutError;
    },
  );

describe('Remove background, asked of the cut-out service', () => {
  it('keeps the photo’s own pixels and only makes the background see-through', async () => {
    const original = await photo();
    const { asked, send } = service(await inline());
    const cut = await cutOut('fal-key', original, send);

    const meta = await sharp(cut).metadata();
    expect([meta.format, meta.width, meta.height, meta.hasAlpha]).toEqual([
      'png',
      WIDTH,
      HEIGHT,
      true,
    ]);
    // What stays is the photo's red, never the answer's green; what's gone is fully see-through.
    expect(await pixel(cut, 5, 30)).toEqual([255, 0, 0, 255]);
    expect((await pixel(cut, 75, 30))[3]).toBe(0);

    // One request, to the cut-out model, with the key and nothing kept there.
    expect(asked).toHaveLength(1);
    expect(asked[0]!.url).toBe(CUTOUT_ENDPOINT);
    const headers = asked[0]!.init!.headers as Record<string, string>;
    expect(headers['authorization']).toBe('Key fal-key');
    expect(headers['x-fal-store-io']).toBe('0');
    const body = JSON.parse(String(asked[0]!.init!.body)) as Record<string, unknown>;
    expect(body['sync_mode']).toBe(true);
    expect(String(body['image_url'])).toMatch(/^data:image\/jpeg;base64,/);
  });

  it('fetches an answer kept as a file only from the service’s own file host', async () => {
    const original = await photo();
    const kept = service(
      Response.json({ image: { url: 'https://v3.fal.media/files/abc/cut.png' } }),
      new Response(new Uint8Array(await answerPng())),
    );
    const cut = await cutOut('fal-key', original, kept.send);
    expect((await pixel(cut, 75, 30))[3]).toBe(0);
    expect(kept.asked.map((a) => a.url)).toEqual([
      CUTOUT_ENDPOINT,
      'https://v3.fal.media/files/abc/cut.png',
    ]);
    expect(kept.asked[1]!.init!.redirect).toBe('error');
    // The key goes to the model only, never to the file host.
    expect(kept.asked[1]!.init!.headers).toBeUndefined();

    for (const url of [
      'https://example.com/cut.png',
      'http://v3.fal.media/files/abc/cut.png',
      'https://fal.media.example.com/cut.png',
      'https://v3.fal.media@example.com/cut.png',
    ]) {
      const elsewhere = service(Response.json({ image: { url } }));
      const e = await failure(cutOut('fal-key', original, elsewhere.send));
      expect(e.retryable).toBe(true);
      // Nothing was fetched from anywhere else.
      expect(elsewhere.asked).toHaveLength(1);
    }
  });

  it('says so when nothing was cut away, or nothing was left', async () => {
    const original = await photo();
    for (const keep of ['all', 'none'] as const) {
      const e = await failure(cutOut('fal-key', original, service(await inline(keep)).send));
      expect([e.why, e.retryable]).toEqual(['nothing', false]);
    }
  });

  it('tells a busy service from a picture it couldn’t read', async () => {
    const original = await photo();
    for (const status of [408, 429, 500, 503]) {
      const { send } = service(Response.json({ detail: 'busy' }, { status }));
      const e = await failure(cutOut('fal-key', original, send));
      expect([status, e.why, e.retryable]).toEqual([status, 'busy', true]);
    }
    const down = await failure(
      cutOut('fal-key', original, service(new Error('socket hang up')).send),
    );
    expect(down.retryable).toBe(true);

    const unreadable = await failure(
      cutOut(
        'fal-key',
        original,
        service(Response.json({ detail: [{ msg: 'bad image' }] }, { status: 422 })).send,
      ),
    );
    expect([unreadable.why, unreadable.retryable]).toEqual(['unreadable', false]);

    // A wrong key or no credit left is ours to fix: not tried again, and not blamed on the picture.
    for (const status of [401, 403]) {
      const e = await failure(
        cutOut('fal-key', original, service(Response.json({ detail: 'no' }, { status })).send),
      );
      expect([status, e.why, e.retryable]).toEqual([status, 'busy', false]);
    }
  });

  it('never asks the service about a file that isn’t a picture', async () => {
    const { asked, send } = service();
    const e = await failure(cutOut('fal-key', Buffer.from('not a picture'), send));
    expect([e.why, e.retryable]).toEqual(['unreadable', false]);
    expect(asked).toHaveLength(0);
  });

  it('sends a see-through picture on white, and still answers with its own pixels', async () => {
    const logo = await sharp({
      create: {
        width: WIDTH,
        height: HEIGHT,
        channels: 4,
        background: { r: 10, g: 20, b: 30, alpha: 1 },
      },
    })
      .png()
      .toBuffer();
    const { send } = service(await inline());
    const cut = await cutOut('fal-key', logo, send);
    expect(await pixel(cut, 5, 30)).toEqual([10, 20, 30, 255]);
  });
});

describe('The stand-in cut-out, for development and the browser tests', () => {
  it('keeps the middle and makes the corners see-through, at the picture’s own size', async () => {
    const original = await photo();
    const cut = await standInCutOut(original);
    const meta = await sharp(cut).metadata();
    expect([meta.width, meta.height]).toEqual([WIDTH, HEIGHT]);
    expect((await pixel(cut, 1, 1))[3]).toBe(0);
    expect(await pixel(cut, 30, 30)).toEqual([255, 0, 0, 255]);
  });
});

describe('HandsFreeOS’s key at the cut-out service', () => {
  const base = {
    DATABASE_URL_WORKER: 'postgresql://hfos_worker:x@h/db',
    SMTP_URL: 'smtp://h',
    WORKER_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
  };

  it('is one secret of its own, read where Remove background looks for it', () => {
    expect(readEnv(base).addonPlatformKeys).toEqual({});
    const keys = readEnv({ ...base, FAL_KEY: ' fal-1 ' }).addonPlatformKeys;
    expect(keys).toEqual({ 'design.fal': { key: 'fal-1' } });
    expect(cutoutKeyOf({ addonConnect: { platformKeys: keys } } as never)).toBe('fal-1');
    expect(readEnv({ ...base, FAL_KEY: '  ' }).addonPlatformKeys).toEqual({});
  });

  it('sits beside the other accounts, and the list’s own entry wins', () => {
    expect(
      readEnv({ ...base, FAL_KEY: 'fal-1', UNSPLASH_ACCESS_KEY: 'key-1' }).addonPlatformKeys,
    ).toEqual({ 'design.unsplash': { accessKey: 'key-1' }, 'design.fal': { key: 'fal-1' } });
    expect(
      readEnv({
        ...base,
        FAL_KEY: 'fal-1',
        ADDON_PLATFORM_KEYS: '{"design.fal": {"key": "fal-2"}}',
      }).addonPlatformKeys,
    ).toEqual({ 'design.fal': { key: 'fal-2' } });
  });

  it('is null with nothing set up, so Remove background is off', () => {
    expect(cutoutKeyOf({ addonConnect: null } as never)).toBeNull();
    expect(cutoutKeyOf({ addonConnect: { platformKeys: {} } } as never)).toBeNull();
  });
});
