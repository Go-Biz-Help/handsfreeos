/**
 * Free videos and music in the worker (apps/worker/src/addons/design/stock.ts; docs/designstudio.md, "Free videos and
 * music"): a search is asked of the library with HandsFreeOS's own key, only for what's free there, an answer is kept
 * for the hour, and a refusal says what to do. No database and no network: the library is stood in for here. Bringing
 * one in, which keeps files, is ./design-stock-keep.test.ts.
 */
import { CLIP_SECONDS_MOST } from '@hfos/core/addons/design/clips';
import { SOUND_SECONDS_MOST } from '@hfos/core/addons/design/sound';
import {
  STOCK_MEDIA_PAGE,
  STOCK_MEDIA_PAGES_MOST,
  STOCK_REFUSALS,
  StockSongFound,
  StockVideoFound,
  type DesignMusicSearchOutput,
  type DesignVideoCategoriesOutput,
  type DesignVideosSearchOutput,
} from '@hfos/core/addons/design/stock';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mediaKindOf } from '../src/addons/design/media';
import {
  forgetStockSearches,
  keepStockNow,
  searchMusicNow,
  searchVideosNow,
  videoCategoriesNow,
} from '../src/addons/design/stock';
import {
  STAND_IN_CATEGORIES,
  STAND_IN_SONGS,
  STAND_IN_VIDEOS,
} from '../src/addons/design/stock-stand-ins';
import { readEnv } from '../src/env';

type Fetch = (input: URL | string, init?: RequestInit) => Promise<Response>;
type How = 'key' | 'fake' | 'none';

/** What the worker knows of the library here: its key, or the stand-in library, or neither. */
const ctx = (how: How = 'key') => {
  const warn = vi.fn();
  return {
    warn,
    ctx: {
      addonConnect: {
        fake: how === 'fake',
        platformKeys: how === 'key' ? { 'design.coverr': { apiKey: 'key-1' } } : {},
      },
      log: { warn },
    } as never,
  };
};

const videos = (
  input: {
    query?: string;
    shape?: string;
    category?: string;
    sort?: string;
    aiMade?: boolean;
    page?: number;
  },
  how: How = 'key',
) =>
  searchVideosNow.run(
    ctx(how).ctx,
    searchVideosNow.input.parse(input),
  ) as Promise<DesignVideosSearchOutput>;
const music = (
  input: { query?: string; genre?: string; instrument?: string; sort?: string; page?: number },
  how: How = 'key',
) =>
  searchMusicNow.run(
    ctx(how).ctx,
    searchMusicNow.input.parse(input),
  ) as Promise<DesignMusicSearchOutput>;

const refused = (p: Promise<unknown>) =>
  p.then(
    () => ({ rule: 'went through', status: 0, message: '' }),
    (e: { rule?: string; status?: number; message: string }) => ({
      rule: e.rule,
      status: e.status,
      message: e.message,
    }),
  );

/** One of the library's own videos, as its API answers a search. */
const video = (id: string, more: Record<string, unknown> = {}) => ({
  id,
  title: 'A plumber fixing a sink',
  description: 'Close up of hands and a wrench',
  is_vertical: false,
  is_premium: false,
  aspect_ratio: '16:9',
  duration: 12.4,
  max_width: 3840,
  max_height: 2160,
  poster: `https://files.example-library.test/${id}/poster.jpg?sig=1`,
  thumbnail: `https://files.example-library.test/${id}/thumb.jpg?sig=1`,
  urls: {
    mp4: `https://files.example-library.test/${id}/1080p.mp4?sig=1`,
    mp4_preview: `https://files.example-library.test/${id}/360p.mp4?sig=1`,
    mp4_download: `https://files.example-library.test/${id}/1080p.mp4?sig=1&download=1`,
  },
  ...more,
});
/** One of its songs. */
const song = (id: string, more: Record<string, unknown> = {}) => ({
  id,
  name: 'Morning Light',
  duration: 85.2,
  genres: ['Acoustic', 'Folk', 'Indie'],
  moods: ['Calm'],
  instruments: ['Guitar'],
  tempo: 'Low',
  isPremium: false,
  urls: {
    preview: `https://files.example-library.test/${id}/preview.mp3?sig=1`,
    previewDownload: `https://files.example-library.test/${id}/preview.mp3?sig=1&download=1`,
    masterDownload: `https://files.example-library.test/${id}/master.wav?sig=1`,
  },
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
  forgetStockSearches();
  asked = [];
  library = async (input) =>
    new URL(String(input)).pathname === '/audios'
      ? answer({ page: 0, pages: 2, hits: [song('song0001'), song('song0002')] })
      : answer({ page: 0, pages: 3, hits: [video('vid00001'), video('vid00002')] });
  vi.stubGlobal('fetch', (async (input, init) => {
    asked.push({ url: new URL(String(input)), init });
    return library(input, init);
  }) satisfies Fetch);
});
afterEach(() => vi.unstubAllGlobals());

describe('looking for a free video', () => {
  it('says free videos are off without a key, and asks the library nothing', async () => {
    expect(await videos({ query: 'plumber' }, 'none')).toEqual({
      on: false,
      videos: [],
      more: false,
    });
    expect(await music({ query: 'calm' }, 'none')).toEqual({ on: false, songs: [], more: false });
    expect(asked).toHaveLength(0);
  });

  it('asks the library with the key, the page counted from nothing, leaving its paid ones to the key', async () => {
    const out = await videos({ query: '  plumber at work ', page: 2 });
    expect(asked).toHaveLength(1);
    const { url, init } = asked[0]!;
    expect(url.origin + url.pathname).toBe('https://api.coverr.co/videos');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      query: 'plumber at work',
      page: '1',
      page_size: String(STOCK_MEDIA_PAGE),
      sort: 'popular',
      urls: 'true',
    });
    expect((init?.headers as Record<string, string>)['x-api-key']).toBe('key-1');
    // The key is never in the address, where a log would keep it.
    expect(url.href).not.toContain('key-1');
    expect(out.on).toBe(true);
    expect(out.more).toBe(true);
    expect(out.videos.map((v) => v.id)).toEqual(['vid00001', 'vid00002']);
    for (const v of out.videos) expect(StockVideoFound.safeParse(v).success, v.id).toBe(true);
    expect(out.videos[0]).toEqual({
      id: 'vid00001',
      title: 'A plumber fixing a sink',
      seconds: 12.4,
      width: 3840,
      height: 2160,
      still: 'https://files.example-library.test/vid00001/thumb.jpg?sig=1',
      preview: 'https://files.example-library.test/vid00001/360p.mp4?sig=1',
    });
  });

  it('with nothing to look for, asks for the ones picked most', async () => {
    const out = await videos({});
    expect(out.videos).toHaveLength(2);
    expect(asked[0]!.url.searchParams.has('query')).toBe(false);
    expect(asked[0]!.url.searchParams.get('sort')).toBe('popular');
  });

  it('keeps a search to tall videos, or to wide ones', async () => {
    await videos({ query: 'coffee', shape: 'tall' });
    await videos({ query: 'coffee', shape: 'wide' });
    expect(asked.map((a) => a.url.searchParams.get('filter'))).toEqual([
      'is_vertical:true',
      'is_vertical:false',
    ]);
  });

  it('orders a search as asked, and leaves out videos made with AI when that’s asked', async () => {
    await videos({ query: 'coffee', sort: 'date' });
    await videos({ query: 'coffee', sort: 'trending', shape: 'tall', aiMade: false });
    expect(
      asked.map((a) => [a.url.searchParams.get('sort'), a.url.searchParams.get('filter')]),
    ).toEqual([
      ['date', null],
      ['trending', 'is_vertical:true,is_ai_generated:false'],
    ]);
  });

  it('looks in one of the library’s categories: its own list, which takes no order', async () => {
    await videos({ category: 'cat-0001', sort: 'trending', query: 'desk', page: 2 });
    const { url } = asked[0]!;
    expect(url.pathname).toBe('/categories/cat-0001/videos');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      query: 'desk',
      page: '1',
      page_size: String(STOCK_MEDIA_PAGE),
      urls: 'true',
    });
  });

  it('keeps each way of asking apart: another category, order or AI choice is another search', async () => {
    await videos({ query: 'desk' });
    await videos({ query: 'desk', category: 'cat-0001' });
    await videos({ query: 'desk', sort: 'date' });
    await videos({ query: 'desk', aiMade: false });
    await videos({ query: 'desk', sort: 'date' });
    expect(asked).toHaveLength(4);
  });

  it('reads a list the library answers as the list itself, not only inside hits', async () => {
    library = async () => answer([video('vid00009')]);
    expect((await videos({ category: 'cat-0002' })).videos.map((v) => v.id)).toEqual(['vid00009']);
  });

  it('offers one of the library’s paid ones like the rest, but never one too long to keep or with no still', async () => {
    library = async () =>
      answer({
        pages: 1,
        hits: [
          video('paid0001', { is_premium: true }),
          video('long0001', { duration: CLIP_SECONDS_MOST + 30 }),
          video('bare0001', { poster: undefined, thumbnail: undefined }),
          video('odd00001', { poster: 'http://plain.example-library.test/p.jpg', thumbnail: 7 }),
          { title: 'no id at all' },
          video('good0001'),
        ],
      });
    const out = await videos({ query: 'anything' });
    // A paid one comes only to a key that may have it (HandsFreeOS's Pro plan), its files without the mark.
    expect(out.videos.map((v) => v.id)).toEqual(['paid0001', 'good0001']);
    expect(out.more).toBe(false);
  });

  it('offers a video whose length the library wrote as text', async () => {
    library = async () =>
      answer({
        pages: 1,
        hits: [video('text0001', { duration: '12.400000' }), video('text0002', { duration: '7' })],
      });
    const out = await videos({ query: 'coffee' });
    expect(out.videos.map((v) => [v.id, v.seconds])).toEqual([
      ['text0001', 12.4],
      ['text0002', 7],
    ]);
  });

  it('says in the log when a whole page couldn’t be read: what each value is, never the value', async () => {
    library = async () =>
      answer({
        pages: 4,
        hits: [video('odd00001', { duration: 'soon' }), video('odd00002', { duration: null })],
      });
    const c = ctx();
    const out = (await searchVideosNow.run(
      c.ctx,
      searchVideosNow.input.parse({ query: 'coffee' }),
    )) as DesignVideosSearchOutput;
    expect(out).toEqual({ on: true, videos: [], more: true });
    expect(c.warn).toHaveBeenCalledTimes(1);
    const [said, words] = c.warn.mock.calls[0] as [{ hits: number; shape: unknown }, string];
    expect(words).toContain('none of the videos');
    expect(said.hits).toBe(2);
    expect(said.shape).toMatchObject({ id: 'string', duration: 'string', urls: 'object' });
    // Its addresses carry our key's token: none of them, and nothing else it answered, is written down.
    expect(JSON.stringify(said)).not.toMatch(/example-library|sig=1|odd00001|plumber/i);
    // A page with one that reads says nothing.
    forgetStockSearches();
    library = async () => answer({ pages: 1, hits: [video('good0001')] });
    const quiet = ctx();
    await searchVideosNow.run(quiet.ctx, searchVideosNow.input.parse({ query: 'coffee' }));
    expect(quiet.warn).not.toHaveBeenCalled();
  });

  it('keeps an answer for the hour: the same search asks once, however it’s typed', async () => {
    await videos({ query: 'Plumber' });
    await videos({ query: 'plumber' });
    await videos({ query: '  PLUMBER ' });
    expect(asked).toHaveLength(1);
    // Another shape, another page and other words are other searches.
    await videos({ query: 'plumber', shape: 'tall' });
    await videos({ query: 'plumber', page: 2 });
    await videos({ query: 'roofer' });
    expect(asked).toHaveLength(4);
  });

  it('asks again once the hour is up', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      await videos({ query: 'plumber' });
      vi.setSystemTime(Date.now() + 59 * 60_000);
      await videos({ query: 'plumber' });
      expect(asked).toHaveLength(1);
      vi.setSystemTime(Date.now() + 2 * 60_000);
      await videos({ query: 'plumber' });
      expect(asked).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('never asks past the last page a search goes to', () => {
    expect(
      searchVideosNow.input.safeParse({ query: 'a', page: STOCK_MEDIA_PAGES_MOST + 1 }).success,
    ).toBe(false);
    expect(searchVideosNow.input.safeParse({ query: 'a', shape: 'round' }).success).toBe(false);
    expect(searchVideosNow.input.safeParse({ query: 'x'.repeat(81) }).success).toBe(false);
  });

  it('says there’s no more on the last page the library has, or the last a search goes to', async () => {
    library = async () => answer({ pages: 40, hits: [video('vid00001')] });
    expect((await videos({ query: 'a', page: STOCK_MEDIA_PAGES_MOST - 1 })).more).toBe(true);
    expect((await videos({ query: 'a', page: STOCK_MEDIA_PAGES_MOST })).more).toBe(false);
    library = async () => answer({ pages: 2, hits: [video('vid00001')] });
    expect((await videos({ query: 'b', page: 2 })).more).toBe(false);
  });

  it('says to try in a few minutes when the hour’s searches are used up, and keeps nothing of it', async () => {
    library = async () => answer({ error: 'Too many requests' }, 429);
    const { ctx: c, warn } = ctx();
    const said = await refused(
      searchVideosNow.run(c, searchVideosNow.input.parse({ query: 'plumber' })),
    );
    expect(said).toEqual({ rule: 'stock_busy', status: 429, message: STOCK_REFUSALS.busy });
    expect(warn).toHaveBeenCalledOnce();
    // The next one is asked afresh, and goes through.
    library = async () => answer({ pages: 1, hits: [video('vid00001')] });
    expect((await videos({ query: 'plumber' })).videos).toHaveLength(1);
  });

  it('says to try again when the library can’t be reached, won’t answer, or answers something else', async () => {
    library = async () => {
      throw new TypeError('fetch failed');
    };
    expect(await refused(videos({ query: 'a' }))).toEqual({
      rule: 'stock_failed',
      status: 502,
      message: STOCK_REFUSALS.failed,
    });
    library = async () => answer({ message: 'Forbidden' }, 403);
    expect((await refused(videos({ query: 'b' }))).rule).toBe('stock_failed');
    library = async () => answer('<html>not what was asked</html>');
    expect((await refused(videos({ query: 'c' }))).rule).toBe('stock_failed');
    library = async () => answer({ hits: 'none' });
    expect((await refused(videos({ query: 'd' }))).rule).toBe('stock_failed');
  });

  it('never says the key, whatever goes wrong', async () => {
    library = async () => answer({ message: 'Invalid key key-1' }, 401);
    const { ctx: c, warn } = ctx();
    const said = await refused(searchVideosNow.run(c, searchVideosNow.input.parse({ query: 'a' })));
    expect(said.message).not.toContain('key-1');
    expect(JSON.stringify(warn.mock.calls)).not.toContain('key-1');
  });
});

describe('looking for free music', () => {
  it('asks the library’s songs the same way, and answers each as a song', async () => {
    const out = await music({ query: 'calm guitar' });
    const { url, init } = asked[0]!;
    expect(url.origin + url.pathname).toBe('https://api.coverr.co/audios');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      query: 'calm guitar',
      page: '0',
      page_size: String(STOCK_MEDIA_PAGE),
      sort: 'popular',
      urls: 'true',
    });
    expect((init?.headers as Record<string, string>)['x-api-key']).toBe('key-1');
    expect(out.more).toBe(true);
    for (const s of out.songs) expect(StockSongFound.safeParse(s).success, s.id).toBe(true);
    expect(out.songs[0]).toEqual({
      id: 'song0001',
      name: 'Morning Light',
      seconds: 85.2,
      genres: ['Acoustic', 'Folk', 'Indie'],
      moods: ['Calm'],
      instruments: ['Guitar'],
      tempo: 'Low',
      listen: 'https://files.example-library.test/song0001/preview.mp3?sig=1',
    });
  });

  it('offers a paid song like the rest, but never one too long for a design', async () => {
    library = async () =>
      answer({
        pages: 1,
        hits: [
          song('paid0001', { isPremium: true }),
          song('long0001', { duration: SOUND_SECONDS_MOST + 60 }),
          song('none0001', { name: '', title: '' }),
          song('good0001', { urls: {} }),
        ],
      });
    const out = await music({ query: 'anything' });
    expect(out.songs.map((s) => s.id)).toEqual(['paid0001', 'good0001']);
    // One with nowhere to listen to it is still offered: it just can't be heard first.
    expect(out.songs.find((s) => s.id === 'good0001')!.listen).toBeUndefined();
  });

  it('keeps a search to a kind of music and an instrument, in the library’s own words, and orders it', async () => {
    await music({ genre: 'Hip Hop', instrument: 'Piano', sort: 'date' });
    await music({ genre: 'Acoustic' });
    await music({ genre: 'Acoustic' });
    expect(
      asked.map((a) => [a.url.searchParams.get('sort'), a.url.searchParams.get('filter')]),
    ).toEqual([
      ['date', 'genres:Hip Hop,instruments:Piano'],
      ['popular', 'genres:Acoustic'],
    ]);
  });

  it('keeps videos and songs apart: the same words are two searches', async () => {
    await videos({ query: 'calm' });
    await music({ query: 'calm' });
    await music({ query: 'calm' });
    expect(asked.map((a) => a.url.pathname)).toEqual(['/videos', '/audios']);
  });
});

describe('the stand-in library', () => {
  it('answers its few videos and songs whatever is asked for, each shaped like a real one', async () => {
    const found = await videos({ query: 'anything at all' }, 'fake');
    expect(found).toMatchObject({ on: true, more: false });
    expect(found.videos.map((v) => v.id)).toEqual(STAND_IN_VIDEOS.map((v) => v.raw['id']));
    for (const v of found.videos) expect(StockVideoFound.safeParse(v).success, v.id).toBe(true);
    const songs = await music({}, 'fake');
    expect(songs).toMatchObject({ on: true, more: false });
    expect(songs.songs.map((s) => s.id)).toEqual(STAND_IN_SONGS.map((s) => s.raw['id']));
    for (const s of songs.songs) expect(StockSongFound.safeParse(s).success, s.id).toBe(true);
    // No network at all, and its addresses are under a name that never leads anywhere.
    expect(asked).toHaveLength(0);
    for (const one of [...found.videos.map((v) => v.still), ...songs.songs.map((s) => s.listen)])
      expect(new URL(one!).hostname).toMatch(/\.invalid$/);
  });

  it('has three categories, and keeps a search to one, a kind of music or an instrument', async () => {
    const out = await videoCategoriesNow.run(ctx('fake').ctx, {});
    expect(out).toEqual({
      on: true,
      categories: [
        { id: 'hfos-cat-work', name: 'Business' },
        { id: 'hfos-cat-city', name: 'City' },
        { id: 'hfos-cat-food', name: 'Food' },
      ],
    });
    expect(STAND_IN_CATEGORIES).toHaveLength(3);
    expect(
      (await videos({ category: 'hfos-cat-food' }, 'fake')).videos.map((v) => v.title),
    ).toEqual(['Pouring a cup of coffee']);
    expect((await music({ genre: 'Pop' }, 'fake')).songs.map((s) => s.name)).toEqual(['Open Road']);
    expect((await music({ instrument: 'Guitar' }, 'fake')).songs.map((s) => s.name)).toEqual([
      'Morning Light',
    ]);
    expect((await music({ genre: 'Opera' }, 'fake')).songs).toEqual([]);
    expect(asked).toHaveLength(0);
  });

  it('keeps a search to a shape, and has one page', async () => {
    const tall = await videos({ shape: 'tall' }, 'fake');
    expect(tall.videos.length).toBeGreaterThan(0);
    for (const v of tall.videos) expect(v.height).toBeGreaterThan(v.width);
    const wide = await videos({ shape: 'wide' }, 'fake');
    expect(wide.videos.length).toBeGreaterThan(0);
    for (const v of wide.videos) expect(v.width).toBeGreaterThan(v.height);
    expect((await videos({ page: 2 }, 'fake')).videos).toEqual([]);
  });

  it('holds real files: a WebM for each video and an MP3 for each song', () => {
    for (const v of STAND_IN_VIDEOS) expect(mediaKindOf(v.file), String(v.raw['id'])).toBe('webm');
    for (const s of STAND_IN_SONGS) expect(mediaKindOf(s.file), String(s.raw['id'])).toBe('mp3');
  });

  it('is never used where there’s a real key', async () => {
    const out = await searchVideosNow.run(
      {
        addonConnect: { fake: true, platformKeys: { 'design.coverr': { apiKey: 'key-1' } } },
        log: { warn: vi.fn() },
      } as never,
      searchVideosNow.input.parse({ query: 'plumber' }),
    );
    expect((out as DesignVideosSearchOutput).videos.map((v) => v.id)).toEqual([
      'vid00001',
      'vid00002',
    ]);
    expect(asked).toHaveLength(1);
  });
});

describe('the library’s categories of videos', () => {
  it('are off without a key, and ask nothing', async () => {
    expect(await videoCategoriesNow.run(ctx('none').ctx, {})).toEqual({
      on: false,
      categories: [],
    });
    expect(asked).toHaveLength(0);
  });

  it('are asked of the library with the key, each by its title, once a day', async () => {
    library = async () =>
      answer({
        hits: [
          { id: 'cat-0001', name: 'business', title: 'Business', order: 1 },
          { id: 'cat-0002', name: 'food' },
          { id: 'cat-0001', title: 'Business again' },
          { title: 'no id' },
        ],
      });
    const out = await videoCategoriesNow.run(ctx().ctx, {});
    expect(out).toEqual({
      on: true,
      categories: [
        { id: 'cat-0001', name: 'Business' },
        { id: 'cat-0002', name: 'food' },
      ],
    });
    const { url, init } = asked[0]!;
    expect(url.origin + url.pathname).toBe('https://api.coverr.co/categories');
    expect((init?.headers as Record<string, string>)['x-api-key']).toBe('key-1');
    await videoCategoriesNow.run(ctx().ctx, {});
    expect(asked).toHaveLength(1);
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(Date.now() + 25 * 60 * 60_000);
      await videoCategoriesNow.run(ctx().ctx, {});
      expect(asked).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('say to try again when the library won’t answer, and keep nothing of it', async () => {
    library = async () => answer({ message: 'nope' }, 500);
    expect((await refused(videoCategoriesNow.run(ctx().ctx, {}))).rule).toBe('stock_failed');
    library = async () => answer([{ id: 'cat-0003', title: 'City' }]);
    const out = (await videoCategoriesNow.run(ctx().ctx, {})) as DesignVideoCategoriesOutput;
    expect(out.categories).toEqual([{ id: 'cat-0003', name: 'City' }]);
  });

  it('are offered to the Assistant to look in, by id', () => {
    expect(videoCategoriesNow.ai).toMatchObject({
      tool: 'design_video_categories',
      autonomy: 'auto',
    });
    expect(searchVideosNow.ai?.description).toContain('design_video_categories');
  });
});

describe('telling a file’s kind from how it starts', () => {
  const starting = (...bytes: (number | string)[]) =>
    Buffer.concat([
      ...bytes.map((b) => (typeof b === 'string' ? Buffer.from(b, 'latin1') : Buffer.from([b]))),
      Buffer.alloc(16),
    ]);

  it('knows the kinds a library hands out, and nothing by its name', () => {
    expect(mediaKindOf(starting(0, 0, 0, 0x20, 'ftypisom'))).toBe('mp4');
    expect(mediaKindOf(starting(0, 0, 0, 0x1c, 'ftypM4A '))).toBe('mp4');
    expect(mediaKindOf(starting(0x1a, 0x45, 0xdf, 0xa3))).toBe('webm');
    expect(mediaKindOf(starting('RIFF', 0, 0, 0, 0, 'WAVE'))).toBe('wav');
    expect(mediaKindOf(starting('OggS'))).toBe('ogg');
    expect(mediaKindOf(starting('fLaC'))).toBe('flac');
    expect(mediaKindOf(starting('ID3', 4, 0))).toBe('mp3');
    expect(mediaKindOf(starting(0xff, 0xfb, 0x90))).toBe('mp3');
    // A page saying the file moved, a picture, and nothing much.
    expect(mediaKindOf(Buffer.from('<!doctype html><html><body>Moved</body></html>'))).toBeNull();
    expect(mediaKindOf(starting(0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 'JFIF'))).toBeNull();
    expect(mediaKindOf(starting('RIFF', 0, 0, 0, 0, 'AVI '))).toBeNull();
    expect(mediaKindOf(Buffer.from('short'))).toBeNull();
  });
});

describe('what the Assistant is offered', () => {
  it('looks on its own, and brings one in only on a person’s yes', () => {
    expect(searchVideosNow.ai).toMatchObject({ tool: 'design_search_videos', autonomy: 'auto' });
    expect(searchMusicNow.ai).toMatchObject({ tool: 'design_search_music', autonomy: 'auto' });
    expect(keepStockNow.ai).toMatchObject({
      tool: 'design_bring_in_free_media',
      autonomy: 'confirm',
    });
  });

  it('is told what was found without the library’s addresses, which it has no use for', async () => {
    const found = searchVideosNow.ai!.answer!(await videos({ query: 'plumber' }), {});
    expect(JSON.stringify(found)).not.toContain('https://');
    expect(found).toMatchObject({
      videos: [
        { id: 'vid00001', title: 'A plumber fixing a sink', seconds: 12.4 },
        { id: 'vid00002' },
      ],
      more: true,
    });
    const songs = searchMusicNow.ai!.answer!(await music({ query: 'calm' }), {});
    expect(JSON.stringify(songs)).not.toContain('https://');
    expect(songs).toMatchObject({ songs: [{ id: 'song0001', moods: ['Calm'] }, {}] });
    // Off, it's told so in words it can pass on.
    expect(searchVideosNow.ai!.answer!(await videos({ query: 'plumber' }, 'none'), {})).toEqual({
      on: false,
      note: STOCK_REFUSALS.off,
    });
  });

  it('refuses to bring one in where free videos and music are off, before anything else', async () => {
    const said = await refused(
      keepStockNow.run(
        ctx('none').ctx,
        keepStockNow.input.parse({
          designId: '6f0b7d0e-3a55-4c59-9a55-0d6c8a1f2b3c',
          kind: 'video',
          id: 'vid00001',
        }),
      ),
    );
    expect(said).toEqual({ rule: 'stock_off', status: 409, message: STOCK_REFUSALS.off });
    expect(asked).toHaveLength(0);
  });

  it('takes one only by an id a search could have answered', () => {
    const ask = (id: string) =>
      keepStockNow.input.safeParse({
        designId: '6f0b7d0e-3a55-4c59-9a55-0d6c8a1f2b3c',
        kind: 'song',
        id,
      }).success;
    expect(ask('song0001')).toBe(true);
    expect(ask('../videos')).toBe(false);
    expect(ask('a b')).toBe(false);
    expect(ask('')).toBe(false);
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
    expect(readEnv({ ...base, COVERR_API_KEY: ' key-1 ' }).addonPlatformKeys).toEqual({
      'design.coverr': { apiKey: 'key-1' },
    });
    expect(readEnv({ ...base, COVERR_API_KEY: '  ' }).addonPlatformKeys).toEqual({});
  });

  it('sits beside the other accounts, and the list’s own entry wins', () => {
    expect(
      readEnv({
        ...base,
        COVERR_API_KEY: 'key-1',
        UNSPLASH_ACCESS_KEY: 'key-2',
        ADDON_PLATFORM_KEYS: '{"realestate.repliers": {"apiKey": "k1"}}',
      }).addonPlatformKeys,
    ).toEqual({
      'realestate.repliers': { apiKey: 'k1' },
      'design.unsplash': { accessKey: 'key-2' },
      'design.coverr': { apiKey: 'key-1' },
    });
    expect(
      readEnv({
        ...base,
        COVERR_API_KEY: 'key-1',
        ADDON_PLATFORM_KEYS: '{"design.coverr": {"apiKey": "from-the-list"}}',
      }).addonPlatformKeys,
    ).toEqual({ 'design.coverr': { apiKey: 'from-the-list' } });
  });
});
