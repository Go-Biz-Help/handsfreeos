/**
 * Free photos in the worker (apps/worker/src/addons/design/photos.ts; docs/designstudio.md, "Free photos"): the
 * search is asked of the photo library with HandsFreeOS's own key, an answer is kept for the hour, a refusal says
 * what to do, and the library is told when a design gains one of its photos. No database and no network: the library
 * is stood in for here.
 */
import {
  PHOTO_REFUSALS,
  STOCK_PAGE,
  STOCK_PAGES_MOST,
  STOCK_PHOTO_BY_LINK,
  STOCK_PHOTO_URL,
  StockPhotoFound,
  type DesignPhotosSearchOutput,
} from '@hfos/core/addons/design/photos';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetPhotoSearches, photoUsed, searchPhotosNow } from '../src/addons/design/photos';
import { readEnv } from '../src/env';

type Fetch = (input: URL | string, init?: RequestInit) => Promise<Response>;

/** What the worker knows of the library here: its key, or the stand-in library, or neither. */
const ctx = (how: 'key' | 'fake' | 'none' = 'key') => {
  const warn = vi.fn();
  return {
    warn,
    ctx: {
      addonConnect: {
        fake: how === 'fake',
        platformKeys: how === 'key' ? { 'design.unsplash': { accessKey: 'key-1' } } : {},
      },
      log: { warn },
    } as never,
  };
};

const search = (
  input: { query?: string; shape?: string; page?: number },
  how: 'key' | 'fake' | 'none' = 'key',
) =>
  searchPhotosNow.run(
    ctx(how).ctx,
    searchPhotosNow.input.parse(input),
  ) as Promise<DesignPhotosSearchOutput>;

const refused = (p: Promise<unknown>) =>
  p.then(
    () => ({ rule: 'went through', status: 0, message: '' }),
    (e: { rule?: string; status?: number; message: string }) => ({
      rule: e.rule,
      status: e.status,
      message: e.message,
    }),
  );

/** One of the library's own results, as its API answers a search. */
const found = (id: string, more: Record<string, unknown> = {}) => ({
  id,
  width: 4000,
  height: 3000,
  alt_description: 'a kitchen with white counters',
  urls: { raw: `https://images.unsplash.com/photo-${id}?ixid=mark-${id}&ixlib=rb-4.1.0` },
  user: { name: 'Ana Lima', links: { html: 'https://unsplash.com/@analima' } },
  ...more,
});

const answer = (body: unknown, status = 200) =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

let asked: { url: URL; init: RequestInit | undefined }[];
let library: Fetch;

beforeEach(() => {
  forgetPhotoSearches();
  asked = [];
  library = async () => answer({ total_pages: 3, results: [found('abcd1'), found('abcd2')] });
  vi.stubGlobal('fetch', (async (input, init) => {
    asked.push({ url: new URL(String(input)), init });
    return library(input, init);
  }) satisfies Fetch);
});
afterEach(() => vi.unstubAllGlobals());

describe('looking for a free photo', () => {
  it('says free photos are off without a key, and asks the library nothing', async () => {
    expect(await search({ query: 'kitchen' }, 'none')).toEqual({
      on: false,
      photos: [],
      more: false,
    });
    expect(asked).toHaveLength(0);
  });

  it('with nothing to look for, only says whether free photos are on', async () => {
    expect(await search({})).toEqual({ on: true, photos: [], more: false });
    expect(await search({ query: '   ' })).toEqual({ on: true, photos: [], more: false });
    expect(asked).toHaveLength(0);
  });

  it('answers the stand-in library’s few photos where there’s no real one, each shaped like a real one', async () => {
    const out = await search({ query: 'anything at all' }, 'fake');
    expect(out).toMatchObject({ on: true, more: false });
    expect(out.photos).toHaveLength(3);
    for (const p of out.photos) {
      expect(StockPhotoFound.safeParse(p).success, p.id).toBe(true);
      expect(p.url).toMatch(STOCK_PHOTO_URL);
      expect(p.byLink).toMatch(STOCK_PHOTO_BY_LINK);
    }
    expect((await search({ query: 'anything at all', page: 2 }, 'fake')).photos).toEqual([]);
    expect(asked).toHaveLength(0);
  });

  it('asks the library with HandsFreeOS’s key, for a page of photos a business could put on a flyer', async () => {
    const out = await search({ query: 'Kitchen remodel', shape: 'wide', page: 2 });
    expect(asked).toHaveLength(1);
    const { url, init } = asked[0]!;
    expect(`${url.origin}${url.pathname}`).toBe('https://api.unsplash.com/search/photos');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      query: 'Kitchen remodel',
      page: '2',
      per_page: String(STOCK_PAGE),
      content_filter: 'high',
      orientation: 'landscape',
    });
    expect(init?.headers).toMatchObject({ authorization: 'Client-ID key-1' });
    expect(out).toEqual({
      on: true,
      more: true,
      photos: [
        {
          id: 'abcd1',
          url: 'https://images.unsplash.com/photo-abcd1?ixid=mark-abcd1&ixlib=rb-4.1.0',
          width: 4000,
          height: 3000,
          by: 'Ana Lima',
          byLink: 'https://unsplash.com/@analima',
          alt: 'a kitchen with white counters',
        },
        expect.objectContaining({ id: 'abcd2' }),
      ],
    });
  });

  it('asks for any shape with no word about shape', async () => {
    await search({ query: 'kitchen' });
    expect(asked[0]!.url.searchParams.has('orientation')).toBe(false);
    await search({ query: 'kitchen', shape: 'tall' });
    expect(asked[1]!.url.searchParams.get('orientation')).toBe('portrait');
    await search({ query: 'kitchen', shape: 'square' });
    expect(asked[2]!.url.searchParams.get('orientation')).toBe('squarish');
  });

  it('leaves out a paid photo, and one that lacks who took it', async () => {
    library = async () =>
      answer({
        total_pages: 1,
        results: [
          found('free1'),
          found('paid1', {
            urls: { raw: 'https://plus.unsplash.com/premium_photo-paid1?ixid=mark-paid1' },
          }),
          found('nobody', { user: { name: 'No Link' } }),
          'not a photo at all',
        ],
      });
    const out = await search({ query: 'kitchen' });
    expect(out.photos.map((p) => p.id)).toEqual(['free1']);
    expect(out.more).toBe(false);
  });

  it('stops offering more at the last page it reads', async () => {
    library = async () => answer({ total_pages: 500, results: [found('abcd1')] });
    expect((await search({ query: 'kitchen', page: STOCK_PAGES_MOST - 1 })).more).toBe(true);
    expect((await search({ query: 'kitchen', page: STOCK_PAGES_MOST })).more).toBe(false);
  });

  it('keeps an answer, so the same search asks the library once', async () => {
    const first = await search({ query: 'Kitchen' });
    expect(await search({ query: 'kitchen' })).toEqual(first);
    expect(await search({ query: 'KITCHEN', shape: 'any', page: 1 })).toEqual(first);
    expect(asked).toHaveLength(1);
    // Another page, another shape and other words are each another search.
    await search({ query: 'kitchen', page: 2 });
    await search({ query: 'kitchen', shape: 'tall' });
    await search({ query: 'bathroom' });
    expect(asked).toHaveLength(4);
  });

  it('says the library is busy when its asks for the hour are used up, and asks again next time', async () => {
    for (const status of [403, 429]) {
      forgetPhotoSearches();
      library = async () => answer('Rate Limit Exceeded', status);
      const no = await refused(search({ query: 'kitchen' }));
      expect(no).toMatchObject({ rule: 'photos_busy', status: 429, message: PHOTO_REFUSALS.busy });
    }
    // A refusal is never kept: the next search asks again, and is answered.
    library = async () => answer({ total_pages: 1, results: [found('abcd1')] });
    expect((await search({ query: 'kitchen' })).photos).toHaveLength(1);
  });

  it('says the photos couldn’t be reached when the library fails, is down, or answers nonsense', async () => {
    const failed = { rule: 'photos_failed', status: 502, message: PHOTO_REFUSALS.failed };
    library = async () => answer({ errors: ['boom'] }, 500);
    expect(await refused(search({ query: 'kitchen' }))).toMatchObject(failed);
    library = async () => {
      throw new TypeError('fetch failed');
    };
    expect(await refused(search({ query: 'kitchen' }))).toMatchObject(failed);
    library = async () => answer('<html>not json</html>');
    expect(await refused(search({ query: 'kitchen' }))).toMatchObject(failed);
    library = async () => answer({ results: 'none' });
    expect(await refused(search({ query: 'kitchen' }))).toMatchObject(failed);
  });

  it('is the Assistant’s design_search_photos, which says who took each photo', () => {
    expect(searchPhotosNow.permission).toBe('design.use');
    expect(searchPhotosNow.ai).toMatchObject({ tool: 'design_search_photos', autonomy: 'auto' });
    const told = searchPhotosNow.ai!.answer!(
      {
        on: true,
        more: true,
        photos: [
          {
            id: 'abcd1',
            url: 'https://images.unsplash.com/photo-abcd1?ixid=m',
            width: 4000,
            height: 3000,
            by: 'Ana Lima',
            byLink: 'https://unsplash.com/@analima',
            alt: 'a kitchen',
          },
        ],
      } satisfies DesignPhotosSearchOutput,
      { query: 'kitchen' },
    ) as { photos: { credit: string }[]; more: boolean };
    expect(told.more).toBe(true);
    expect(told.photos[0]).toMatchObject({ id: 'abcd1', credit: 'Photo by Ana Lima on Unsplash' });
    // With free photos off, it's told so in words it can pass on.
    expect(
      searchPhotosNow.ai!.answer!({ on: false, photos: [], more: false }, { query: 'kitchen' }),
    ).toEqual({
      on: false,
      note: PHOTO_REFUSALS.off,
    });
  });
});

describe('HandsFreeOS’s key at the library', () => {
  const base = {
    DATABASE_URL_WORKER: 'postgresql://hfos_worker:x@h/db',
    SMTP_URL: 'smtp://h',
    WORKER_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
  };

  it('is one secret of its own, read where the search looks for it', () => {
    expect(readEnv(base).addonPlatformKeys).toEqual({});
    expect(readEnv({ ...base, UNSPLASH_ACCESS_KEY: ' key-1 ' }).addonPlatformKeys).toEqual({
      'design.unsplash': { accessKey: 'key-1' },
    });
    expect(readEnv({ ...base, UNSPLASH_ACCESS_KEY: '  ' }).addonPlatformKeys).toEqual({});
  });

  it('sits beside the other accounts, and the list’s own entry wins', () => {
    expect(
      readEnv({
        ...base,
        UNSPLASH_ACCESS_KEY: 'key-1',
        ADDON_PLATFORM_KEYS: '{"realestate.repliers": {"apiKey": "k1"}}',
      }).addonPlatformKeys,
    ).toEqual({
      'realestate.repliers': { apiKey: 'k1' },
      'design.unsplash': { accessKey: 'key-1' },
    });
    expect(
      readEnv({
        ...base,
        UNSPLASH_ACCESS_KEY: 'key-1',
        ADDON_PLATFORM_KEYS: '{"design.unsplash": {"accessKey": "key-2"}}',
      }).addonPlatformKeys,
    ).toEqual({ 'design.unsplash': { accessKey: 'key-2' } });
  });
});

describe('telling the library a photo was chosen', () => {
  const event = (payload: unknown, attempt = 1, how: 'key' | 'fake' | 'none' = 'key') => {
    const made = ctx(how);
    return {
      warn: made.warn,
      ctx: { ...(made.ctx as object), event: { payload }, attempt } as never,
    };
  };
  const chosen = {
    photoId: 'abcd1',
    url: 'https://images.unsplash.com/photo-abcd1?ixid=mark-abcd1&ixlib=rb-4.1.0',
  };

  it('asks the library’s own address for that photo, with the key and the search it came from', async () => {
    library = async () => answer({ url: 'https://images.unsplash.com/photo-abcd1' });
    await photoUsed(event(chosen).ctx);
    expect(asked).toHaveLength(1);
    expect(String(asked[0]!.url)).toBe(
      'https://api.unsplash.com/photos/abcd1/download?ixid=mark-abcd1',
    );
    expect(asked[0]!.init?.headers).toMatchObject({ authorization: 'Client-ID key-1' });
  });

  it('does nothing without the key, with the stand-in library, or for anything but one of its photos', async () => {
    await photoUsed(event(chosen, 1, 'none').ctx);
    await photoUsed(event(chosen, 1, 'fake').ctx);
    await photoUsed(event({ photoId: 'abcd1', url: 'https://example.com/photo.jpg' }).ctx);
    await photoUsed(event({ photoId: '../users/me', url: chosen.url }).ctx);
    await photoUsed(event(null).ctx);
    expect(asked).toHaveLength(0);
  });

  it('leaves a photo the library no longer has', async () => {
    library = async () => answer({ errors: ['Not found'] }, 404);
    const e = event(chosen);
    await expect(photoUsed(e.ctx)).resolves.toBeUndefined();
    expect(e.warn).not.toHaveBeenCalled();
  });

  it('tries a busy library again a few times, then leaves it', async () => {
    library = async () => answer('Rate Limit Exceeded', 403);
    await expect(photoUsed(event(chosen, 1).ctx)).rejects.toThrow(/403/);
    await expect(photoUsed(event(chosen, 2).ctx)).rejects.toThrow(/403/);
    await expect(photoUsed(event(chosen, 3).ctx)).resolves.toBeUndefined();
    library = async () => {
      throw new TypeError('fetch failed');
    };
    await expect(photoUsed(event(chosen, 1).ctx)).rejects.toThrow(/fetch failed/);
    await expect(photoUsed(event(chosen, 3).ctx)).resolves.toBeUndefined();
  });
});
