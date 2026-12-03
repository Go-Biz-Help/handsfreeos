/**
 * Free videos and music in the worker (docs/designstudio.md, "Free videos and music"): the editor's Free videos and
 * Free music, and the Assistant's. The library (Coverr) is asked here, with HandsFreeOS's own key, which never leaves
 * the worker; and one a person picks is brought in here too, as a copy on the design's own record, so a design never
 * depends on the library's addresses, which stop working within a day (`@hfos/core/addons/design/stock` has the
 * library's rules for an app).
 *
 * The key is HandsFreeOS's own account there: `ADDON_PLATFORM_KEYS` under `design.coverr` (`apiKey`), which
 * COVERR_API_KEY alone also fills (env.ts). Without it free videos and music are off: a search says so, and the
 * editor doesn't offer them. A new key may ask 50 times an hour for everyone together, so an answer is kept for an
 * hour and asked for once, and what it found is remembered, so bringing one in asks nothing more.
 *
 * Bringing one in, a video:
 *
 * 1. The file is fetched from the address that counts it as chosen (the library asks to be told), no more than a
 *    design keeps (25 MB), and told to be a video from its own first bytes.
 * 2. How long it is and how big, and a still of its first picture, are read from the file itself with ffmpeg
 *    (./media.ts). Where ffmpeg isn't there, the library's own numbers and its own still stand in.
 * 3. The video and its still are kept with core's `file.store` on the design, and answered as the clip a page holds.
 *
 * A song is the same, without the still: the copy the library plays is taken when it's the whole song, otherwise
 * its best copy, turned into an MP3 when it's a kind a design doesn't keep (a WAV).
 *
 * Refusals a person reads: 409 `stock_off`; 429 `stock_busy`; 502 `stock_failed`; 404 `stock_gone` and
 * `stock_design_gone`; 403 `stock_not_yours`; 422 `stock_too_big`, `stock_too_long` and `stock_unreadable`.
 *
 * Each one brought in is said in the log, with how long each step took (found, fetched, read, kept) and how big its
 * file was; one that couldn't be is said with the step it stopped at and why. A video can take most of a minute
 * (3 Dec 2026: 20 to 50 seconds), and this is where the time goes.
 */
import { randomUUID } from 'node:crypto';
import { ATTACHMENT_MAX_BYTES } from '@hfos/core';
import {
  CLIP_PLAYS_LEAST,
  CLIP_SECONDS_MOST,
  CLIP_SIDE_MOST,
  CLIP_STILL_TYPE,
  clipPosterName,
  tidyClip,
} from '@hfos/core/addons/design/clips';
import { SOUND_SECONDS_MOST, tidySound } from '@hfos/core/addons/design/sound';
import {
  DesignMusicSearchInput,
  DesignStockKeepInput,
  DesignVideosSearchInput,
  STOCK_MEDIA_API,
  STOCK_MEDIA_PAGE,
  STOCK_MEDIA_PAGES_MOST,
  STOCK_MEDIA_URL,
  STOCK_REFUSALS,
  stockCategoryFrom,
  stockFileName,
  stockSongCredit,
  stockSongFrom,
  stockVideoCredit,
  stockVideoFrom,
  type DesignMusicSearchOutput,
  type DesignStockKeepOutput,
  type DesignVideoCategoriesOutput,
  type DesignVideosSearchOutput,
  type StockCategory,
  type StockFilePlace,
  type StockKind,
  type StockSongFound,
  type StockVideoFound,
  type StockSongSort,
  type StockVideoShape,
  type StockVideoSort,
} from '@hfos/core/addons/design/stock';
import { executeCommand, fileStore, HfosError, storedFilePath } from '@hfos/core/server';
import { asWorker, rows, sql } from '@hfos/db/client';
import sharp from 'sharp';
import { z } from 'zod';
import { assertInWorkspace } from '../../handlers/file-removed';
import { createSafeFetch, type SafeFetch } from '../../http/safe-fetch';
import { platformKeyName } from '../connections';
import type { AddonScopeContext, AddonWorkerAction } from '../types';
import { mediaKindOf, readMedia, readVideo, toMp3 } from './media';
import { STAND_IN_CATEGORIES, STAND_IN_SONGS, STAND_IN_VIDEOS } from './stock-stand-ins';

export const VIDEOS_ACTION = 'design.videos.search';
export const VIDEO_CATEGORIES_ACTION = 'design.videos.categories';
export const MUSIC_ACTION = 'design.music.search';
export const STOCK_KEEP_ACTION = 'design.stock.keep';

/** How long the library's API is waited on for an answer, and one of its files for the whole of it. */
const ASK_WAIT_MS = 12_000;
const FILE_WAIT_MS = 45_000;
/** The longest side of a video's still, in pixels: full HD, as the editor takes one of a person's own clip. */
const STILL_SIDE = 1920;
/** The most a still from the library may weigh before it's made into ours. */
const STILL_MOST_BYTES = 15 * 1024 * 1024;
/**
 * How many are brought in at once, for everyone together: each is held whole in the worker's memory for a moment,
 * and the worker's machine is small.
 */
const AT_ONCE = 2;

type Log = Pick<AddonScopeContext['log'], 'warn'>;

/** Notes when each step of bringing one in ended, counted from its start: what the log says it took. */
type Mark = (step: 'found' | 'fetched' | 'read' | 'kept') => void;

const busy = () => HfosError.rule('stock_busy', 429, STOCK_REFUSALS.busy);
const failed = () => HfosError.rule('stock_failed', 502, STOCK_REFUSALS.failed);
const gone = () => HfosError.rule('stock_gone', 404, STOCK_REFUSALS.gone);

// ------------------------------------------------------------------------------------------------ the library

/** What a search asks of the library. */
interface Asked {
  readonly query: string;
  readonly page: number;
  readonly sort: StockVideoSort | StockSongSort;
  /** A video's. */
  readonly shape?: StockVideoShape;
  readonly category?: string;
  readonly aiMade?: boolean;
  /** A song's: the library's own words for a kind of music and an instrument, '' for any. */
  readonly genre?: string;
  readonly instrument?: string;
}

/** A library to ask: Coverr with HandsFreeOS's key, or the stand-in. */
interface Library {
  /** The stand-in: nothing of it is kept between asks. */
  readonly standIn: boolean;
  /** A page of its videos or songs, each as its API answers it, and how many pages it has of them. */
  search(kind: StockKind, asked: Asked): Promise<{ hits: readonly unknown[]; pages: number }>;
  /** Its categories of videos, each as its API answers one. */
  categories(): Promise<readonly unknown[]>;
  /** One of them, asked for afresh. Null when the library has none by that id. */
  one(kind: StockKind, id: string): Promise<unknown>;
  /** A file at an address it answered: its bytes, `too_big` when it's over `most`, null when it couldn't be had. */
  file(url: string, most: number): Promise<Buffer | 'too_big' | null>;
  /** Told a video was chosen, when its file came from an address that doesn't count that itself. */
  chosen(id: string): Promise<void>;
}

/** Fetches one of the library's files: https only, public addresses only, redirects followed by hand. */
let fetchFile: SafeFetch = createSafeFetch();
/** Tests hand in their own; nothing puts it back to the real one. */
export const setStockFileFetch = (fetcher: SafeFetch | undefined): void => {
  fetchFile = fetcher ?? createSafeFetch();
};

/** What the library answers a search with, as far as this reads it. */
const Answer = z.object({
  pages: z.number().optional(),
  hits: z.array(z.unknown()).default([]),
});
/** A list it answers, as `hits` the way its searches do, or as the list itself. */
const listIn = (body: unknown): unknown[] | null => {
  if (Array.isArray(body)) return body;
  const answer = Answer.safeParse(body);
  return answer.success ? answer.data.hits : null;
};

const pathOf = (kind: StockKind): string => (kind === 'video' ? '/videos' : '/audios');

/** Coverr, asked with HandsFreeOS's key. */
function coverr(key: string, log: Log): Library {
  const ask = async (
    path: string,
    params: Readonly<Record<string, string>>,
    method: 'GET' | 'PATCH' = 'GET',
  ): Promise<Response> => {
    const url = new URL(path, STOCK_MEDIA_API);
    for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
    try {
      return await fetch(url, {
        method,
        headers: { 'x-api-key': key, accept: 'application/json' },
        signal: AbortSignal.timeout(ASK_WAIT_MS),
      });
    } catch {
      throw failed();
    }
  };
  /** Its refusals, as ours: the hour's asks used up, or anything else it won't answer (a key it doesn't know). */
  const refused = (got: Response, what: string): void => {
    if (got.status === 429) {
      log.warn({ status: got.status }, `design: the video library refused ${what}`);
      throw busy();
    }
    if (!got.ok) {
      log.warn({ status: got.status }, `design: the video library failed ${what}`);
      throw failed();
    }
  };
  return {
    standIn: false,
    async search(kind, asked) {
      const video = kind === 'video';
      // Nothing said of its paid ones: it answers them only to a key with paid access (HandsFreeOS's Pro plan, from
      // 3 Dec 2026), whose files then come without the mark across them, and only its free ones to any other key.
      // For a video only the shape asked for, and none made with AI when that's asked; for a song only the kind of
      // music and the instrument asked for, in the library's own words.
      const filter = [
        ...(video && asked.shape === 'tall' ? ['is_vertical:true'] : []),
        ...(video && asked.shape === 'wide' ? ['is_vertical:false'] : []),
        ...(video && asked.aiMade === false ? ['is_ai_generated:false'] : []),
        ...(!video && asked.genre ? [`genres:${asked.genre}`] : []),
        ...(!video && asked.instrument ? [`instruments:${asked.instrument}`] : []),
      ].join(',');
      // A category's videos are its own list, which takes no order.
      const inCategory = video && asked.category;
      const got = await ask(
        inCategory ? `/categories/${encodeURIComponent(inCategory)}/videos` : pathOf(kind),
        {
          // The library counts its pages from 0.
          page: String(asked.page - 1),
          page_size: String(STOCK_MEDIA_PAGE),
          ...(inCategory ? {} : { sort: asked.sort }),
          // With the addresses of each one's files, which a list leaves out unless it's asked.
          urls: 'true',
          ...(filter ? { filter } : {}),
          ...(asked.query ? { query: asked.query } : {}),
        },
      );
      refused(got, 'a search');
      const body: unknown = await got.json().catch(() => null);
      const hits = listIn(body);
      if (!hits) throw failed();
      const pages = (body as { pages?: unknown } | null)?.pages;
      return { hits, pages: typeof pages === 'number' ? pages : 1 };
    },
    async categories() {
      const got = await ask('/categories', { page_size: '100' });
      refused(got, 'its categories');
      const hits = listIn(await got.json().catch(() => null));
      if (!hits) throw failed();
      return hits;
    },
    async one(kind, id) {
      const got = await ask(`${pathOf(kind)}/${encodeURIComponent(id)}`, { urls: 'true' });
      if (got.status === 404) return null;
      refused(got, 'one that was picked');
      return got.json().catch(() => null);
    },
    async file(url, most) {
      try {
        const got = await fetchFile(url, {
          binary: true,
          maxBytes: most + 1,
          timeoutMs: FILE_WAIT_MS,
          maxRedirects: 3,
        });
        if (got.status !== 200) {
          log.warn({ status: got.status }, 'design: the video library wouldn’t hand over a file');
          return null;
        }
        return got.truncated || got.bytes.length > most ? 'too_big' : got.bytes;
      } catch (e) {
        log.warn({ err: e }, 'design: a file from the video library couldn’t be fetched');
        return null;
      }
    },
    async chosen(id) {
      // A count for whoever made it: never worth failing what the person asked for.
      await ask(`/videos/${encodeURIComponent(id)}/stats/downloads`, {}, 'PATCH').catch(
        () => undefined,
      );
    },
  };
}

/** The stand-in library (./stock-stand-ins.ts): the same few whatever is asked for, on one page. */
function standIn(): Library {
  const idAt = (url: string): string => /\/stand-in\/([A-Za-z0-9_-]+)\//.exec(url)?.[1] ?? '';
  return {
    standIn: true,
    async search(kind, asked) {
      if (asked.page > 1) return { hits: [], pages: 1 };
      const has = (raw: Readonly<Record<string, unknown>>, name: string, word?: string) =>
        !word || (raw[name] as readonly string[]).includes(word);
      if (kind === 'song')
        return {
          hits: STAND_IN_SONGS.filter(
            (s) => has(s.raw, 'genres', asked.genre) && has(s.raw, 'instruments', asked.instrument),
          ).map((s) => s.raw),
          pages: 1,
        };
      const tall = asked.shape === 'tall';
      return {
        hits: STAND_IN_VIDEOS.filter(
          (v) =>
            (!asked.shape || asked.shape === 'any' || v.raw['is_vertical'] === tall) &&
            (!asked.category || v.category === asked.category),
        ).map((v) => v.raw),
        pages: 1,
      };
    },
    async categories() {
      return STAND_IN_CATEGORIES;
    },
    async one(kind, id) {
      const all = kind === 'video' ? STAND_IN_VIDEOS : STAND_IN_SONGS;
      return all.find((one) => one.raw['id'] === id)?.raw ?? null;
    },
    async file(url) {
      const id = idAt(url);
      const video = STAND_IN_VIDEOS.find((v) => v.raw['id'] === id);
      if (video) {
        if (!/\.jpg(\?|$)/.test(url)) return video.file;
        // Its still: a block of its own color, the shape it is.
        return sharp({
          create: {
            width: Number(video.raw['max_width']) * 4,
            height: Number(video.raw['max_height']) * 4,
            channels: 3,
            background: video.color,
          },
        })
          .jpeg({ quality: 86 })
          .toBuffer();
      }
      const song = STAND_IN_SONGS.find((s) => s.raw['id'] === id);
      // Its best copy "isn't there", the way a library's may not be for a key like ours.
      return song && /\.mp3(\?|$)/.test(url) ? song.file : null;
    },
    async chosen() {
      // Nobody to tell.
    },
  };
}

/** The library this worker asks; null when free videos and music aren't set up here. */
function libraryOf(ctx: Pick<AddonScopeContext, 'addonConnect' | 'log'>): Library | null {
  const key = ctx.addonConnect?.platformKeys[platformKeyName('design', 'coverr')]?.['apiKey'];
  if (key) return coverr(key, ctx.log);
  return ctx.addonConnect?.fake ? standIn() : null;
}

// ------------------------------------------------------------------------------------------------ answers kept

const KEEP_MS = 60 * 60_000;
const ANSWERS_MOST = 400;
const FOUND_MOST = 4000;

/** A Map that lets its oldest go when it's full: it hands its keys back in the order they went in. */
function put<V>(map: Map<string, V>, most: number, key: string, value: V): void {
  map.delete(key);
  if (map.size >= most) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
  map.set(key, value);
}

/** A search's answer, for the hour. */
const answers = new Map<string, { readonly at: number; readonly out: unknown }>();
/** Each one a search found, as the library answered it, for the hour: what bringing it in is done from. */
const found = new Map<string, { readonly at: number; readonly raw: unknown }>();

/** The library's categories of videos, for a day: they hardly change, and every ask counts against the hour's. */
let categoriesKept: { readonly at: number; readonly list: readonly StockCategory[] } | null = null;
const CATEGORIES_KEEP_MS = 24 * 60 * 60_000;

/** Tests start from nothing kept. */
export const forgetStockSearches = (): void => {
  answers.clear();
  found.clear();
  categoriesKept = null;
};

const idOf = (raw: unknown): string => {
  const id = (raw as { id?: unknown } | null)?.id;
  return typeof id === 'string' ? id : '';
};

/** Asks the library for a page, or answers from what was asked this hour, and remembers each one it found. */
async function searched(
  library: Library,
  kind: StockKind,
  asked: Asked,
): Promise<{ hits: readonly unknown[]; pages: number }> {
  if (library.standIn) return library.search(kind, asked);
  const key = [
    kind,
    asked.query.toLowerCase(),
    asked.shape ?? '',
    asked.category ?? '',
    asked.sort,
    asked.aiMade === false ? 'no-ai' : '',
    asked.genre ?? '',
    asked.instrument ?? '',
    asked.page,
  ].join('|');
  const now = Date.now();
  const had = answers.get(key);
  if (had && now - had.at < KEEP_MS) return had.out as { hits: readonly unknown[]; pages: number };
  const out = await library.search(kind, asked);
  put(answers, ANSWERS_MOST, key, { at: now, out });
  for (const raw of out.hits) {
    const id = idOf(raw);
    if (id) put(found, FOUND_MOST, `${kind}|${id}`, { at: now, raw });
  }
  return out;
}

/** One by its id, as the library answered it: from a search this hour, or asked for now. */
async function rawOf(library: Library, kind: StockKind, id: string): Promise<unknown> {
  const had = library.standIn ? undefined : found.get(`${kind}|${id}`);
  if (had && Date.now() - had.at < KEEP_MS) return had.raw;
  const raw = await library.one(kind, id);
  // Asked for by its id, it may come alone or in a list of one.
  const hits = (raw as { hits?: unknown } | null)?.hits;
  return Array.isArray(hits) ? (hits[0] ?? null) : raw;
}

// ------------------------------------------------------------------------------------------------ the searches

const offNote = { on: false, note: STOCK_REFUSALS.off } as const;

/**
 * Said in the log when the library answered a page and not one of them could be read: a search that finds nothing
 * for everything, which is how its answers not being the shape its docs show comes out (3 Dec 2026: free videos
 * found nothing with the real key). Only the names of the first one's values and what kind each is, never a value:
 * its addresses carry our key's token.
 */
function unread(log: Log, what: 'videos' | 'songs', hits: readonly unknown[]): void {
  const first = hits[0];
  const shape =
    typeof first === 'object' && first !== null
      ? Object.fromEntries(
          Object.entries(first)
            .slice(0, 40)
            .map(([name, value]) => [name.slice(0, 40), value === null ? 'null' : typeof value]),
        )
      : typeof first;
  log.warn(
    { hits: hits.length, shape },
    `design: none of the ${what} the video library answered could be read`,
  );
}

export const searchVideosNow: AddonWorkerAction<z.output<typeof DesignVideosSearchInput>> = {
  permission: 'design.use',
  ai: {
    tool: 'design_search_videos',
    description:
      'Look for free stock videos for a design, from Coverr: a few words for what should be in the video (query; left empty, the ones picked most), a shape to keep to (any, wide or tall), one of its categories (category, an id from design_video_categories; left out, all of them), an order (sort: popular, date for the newest, or trending; not used inside a category), aiMade false to leave out videos made with AI, and a page of results. Each answers its id, what it shows (title), how long it is in seconds and its size. To put one on a design, bring it in with design_bring_in_free_media (kind video, its id), then add the clip that answers with design_change_design. A business may use them free. It changes nothing.',
    autonomy: 'auto',
    keywords: ['stock video', 'free video', 'coverr', 'b-roll', 'footage', 'background video'],
    answer: (output) => {
      const out = output as DesignVideosSearchOutput;
      if (!out.on) return offNote;
      return {
        videos: out.videos.map(({ id, title, seconds, width, height }) => ({
          id,
          title,
          seconds,
          width,
          height,
        })),
        more: out.more,
        note: `Say “${stockVideoCredit}” when you offer one. The video itself can’t be shown here: its title says what’s in it.`,
      };
    },
  },
  input: DesignVideosSearchInput,
  async run(ctx, input): Promise<DesignVideosSearchOutput> {
    const library = libraryOf(ctx);
    if (!library) return { on: false, videos: [], more: false };
    const { hits, pages } = await searched(library, 'video', input);
    const videos = hits.flatMap((raw): StockVideoFound[] => {
      const video = stockVideoFrom(raw);
      // One too long for a design to keep is never offered.
      return video && video.seconds >= CLIP_PLAYS_LEAST && video.seconds <= CLIP_SECONDS_MOST
        ? [video]
        : [];
    });
    if (hits.length && !videos.length) unread(ctx.log, 'videos', hits);
    return { on: true, videos, more: input.page < Math.min(pages, STOCK_MEDIA_PAGES_MOST) };
  },
};

export const videoCategoriesNow: AddonWorkerAction<Record<string, never>> = {
  permission: 'design.use',
  ai: {
    tool: 'design_video_categories',
    description:
      'List Coverr’s categories of free stock videos (like Business or Food), each with its id and name, to look in one with design_search_videos (category). It changes nothing.',
    autonomy: 'auto',
    keywords: ['video categories', 'stock video', 'free video', 'coverr'],
    answer: (output) => {
      const out = output as DesignVideoCategoriesOutput;
      return out.on ? { categories: out.categories } : offNote;
    },
  },
  input: z.object({}),
  async run(ctx): Promise<DesignVideoCategoriesOutput> {
    const library = libraryOf(ctx);
    if (!library) return { on: false, categories: [] };
    const now = Date.now();
    if (!library.standIn && categoriesKept && now - categoriesKept.at < CATEGORIES_KEEP_MS)
      return { on: true, categories: [...categoriesKept.list] };
    const seen = new Set<string>();
    const categories = (await library.categories()).flatMap((raw): StockCategory[] => {
      const category = stockCategoryFrom(raw);
      if (!category || seen.has(category.id)) return [];
      seen.add(category.id);
      return [category];
    });
    if (!library.standIn) categoriesKept = { at: now, list: categories };
    return { on: true, categories };
  },
};

export const searchMusicNow: AddonWorkerAction<z.output<typeof DesignMusicSearchInput>> = {
  permission: 'design.use',
  ai: {
    tool: 'design_search_music',
    description:
      'Look for free music to play under a design, from Coverr: a few words for the mood, the kind of music or an instrument (query; left empty, the ones picked most), only one kind of music (genre) or instrument (instrument), each in Coverr’s own word for it as its songs answer in genres and instruments (like Acoustic or Piano), an order (sort: popular, or date for the newest) and a page of results. Each answers its id, its name, how long it is in seconds, and its kinds, moods, instruments and tempo. To put one under a design, bring it in with design_bring_in_free_media (kind song, its id), then add the sound that answers with design_change_design. A business may use them free. It changes nothing.',
    autonomy: 'auto',
    keywords: ['stock music', 'free music', 'coverr', 'song', 'soundtrack', 'background music'],
    answer: (output) => {
      const out = output as DesignMusicSearchOutput;
      if (!out.on) return offNote;
      return {
        songs: out.songs.map(({ id, name, seconds, genres, moods, instruments, tempo }) => ({
          id,
          name,
          seconds,
          genres,
          moods,
          instruments,
          tempo,
        })),
        more: out.more,
        note: `Say “${stockSongCredit}” when you offer one. The song itself can’t be heard here: its kinds and moods say what it’s like.`,
      };
    },
  },
  input: DesignMusicSearchInput,
  async run(ctx, input): Promise<DesignMusicSearchOutput> {
    const library = libraryOf(ctx);
    if (!library) return { on: false, songs: [], more: false };
    const { hits, pages } = await searched(library, 'song', input);
    const songs = hits.flatMap((raw): StockSongFound[] => {
      const song = stockSongFrom(raw);
      return song && song.seconds >= 0.1 && song.seconds <= SOUND_SECONDS_MOST ? [song] : [];
    });
    if (hits.length && !songs.length) unread(ctx.log, 'songs', hits);
    return { on: true, songs, more: input.page < Math.min(pages, STOCK_MEDIA_PAGES_MOST) };
  },
};

// ------------------------------------------------------------------------------------------------ bringing one in

const megabytes = ATTACHMENT_MAX_BYTES / (1024 * 1024);
const minutes = (seconds: number): string => `${seconds / 60} minutes`;

/** An address the library answered, when it's one a file may be fetched from. */
const addressIn = (urls: unknown, name: string): string | null => {
  const url = (urls as Record<string, unknown> | null | undefined)?.[name];
  return typeof url === 'string' && url.length <= 1024 && STOCK_MEDIA_URL.test(url) ? url : null;
};
const each = (urls: readonly (string | null)[]): string[] => [
  ...new Set(urls.flatMap((url) => (url ? [url] : []))),
];

/** How many are being brought in right now. */
let bringing = 0;

/** A video's file from the library, read: what it's kept as, and the still that's kept beside it. */
async function videoFrom(
  library: Library,
  raw: unknown,
  video: StockVideoFound,
  log: Log,
  mark: Mark,
): Promise<{
  bytes: Buffer;
  type: 'video/mp4' | 'video/webm';
  ending: 'mp4' | 'webm';
  seconds: number;
  width: number;
  height: number;
  still: Buffer;
}> {
  const called = video.title ? `“${video.title}”` : 'That video';
  const urls = (raw as { urls?: unknown }).urls;
  // The first of these counts it as chosen at the library, which asks to be told. It has spelled the name both ways.
  const counted = addressIn(urls, 'mp4_download') ?? addressIn(urls, 'mp4Download');
  let bytes: Buffer | null = null;
  let told = false;
  for (const url of each([counted, addressIn(urls, 'mp4')])) {
    const got = await library.file(url, ATTACHMENT_MAX_BYTES);
    // Its other address is the same file: no smaller.
    if (got === 'too_big')
      throw HfosError.rule('stock_too_big', 422, STOCK_REFUSALS.tooBig(called, megabytes));
    if (!got) continue;
    bytes = got;
    told = url === counted;
    break;
  }
  if (!bytes) throw failed();
  mark('fetched');
  const kind = mediaKindOf(bytes);
  if (kind !== 'mp4' && kind !== 'webm')
    throw HfosError.rule('stock_unreadable', 422, STOCK_REFUSALS.unreadable(called));

  // The file's own word on how long and how big it is; the library's where ffmpeg isn't here to read it.
  const read = await readVideo(bytes, STILL_SIDE);
  const seconds = read?.seconds ?? video.seconds;
  let { width, height } = read?.picture ?? video;
  if (!(seconds >= CLIP_PLAYS_LEAST) || Math.max(width, height) > CLIP_SIDE_MOST)
    throw HfosError.rule('stock_unreadable', 422, STOCK_REFUSALS.unreadable(called));
  if (seconds > CLIP_SECONDS_MOST + 0.05)
    throw HfosError.rule(
      'stock_too_long',
      422,
      STOCK_REFUSALS.tooLong(called, minutes(CLIP_SECONDS_MOST)),
    );

  let still = read?.still ?? null;
  if (!still) {
    // The library's own still of it, made into ours.
    for (const url of each([addressIn(raw, 'poster'), addressIn(raw, 'thumbnail')])) {
      const got = await library.file(url, STILL_MOST_BYTES);
      if (!got || got === 'too_big') continue;
      still = await sharp(got)
        .rotate()
        .resize({ width: STILL_SIDE, height: STILL_SIDE, fit: 'inside', withoutEnlargement: true })
        .flatten({ background: '#000000' })
        .jpeg({ quality: 86 })
        .toBuffer()
        .catch(() => null);
      if (still) break;
    }
  }
  if (!still) {
    log.warn({ id: video.id }, 'design: no still could be made of a video from the video library');
    throw failed();
  }
  mark('read');
  // A video filmed on its side says its size before it's turned; its still is the way it plays.
  const shown = await sharp(still)
    .metadata()
    .catch(() => null);
  if (shown?.width && shown.height && shown.width >= shown.height !== width >= height)
    [width, height] = [height, width];

  if (!told) await library.chosen(video.id);
  return {
    bytes,
    type: kind === 'mp4' ? 'video/mp4' : 'video/webm',
    ending: kind,
    seconds,
    width,
    height,
    still,
  };
}

/** A song as a design keeps it: an MP3 or an M4A, and how long it runs. */
interface SongFile {
  readonly bytes: Buffer;
  readonly type: 'audio/mpeg' | 'audio/mp4';
  readonly ending: 'mp3' | 'm4a';
  readonly seconds: number;
}

/** A file from the library as a song a design keeps; null when it isn't one, and can't be made into one. */
async function asSong(bytes: Buffer, said: number): Promise<SongFile | null> {
  const kind = mediaKindOf(bytes);
  if (!kind) return null;
  const read = await readMedia(bytes);
  if (read && !read.sound) return null;
  if (kind === 'mp3')
    return { bytes, type: 'audio/mpeg', ending: 'mp3', seconds: read?.seconds ?? said };
  if (kind === 'mp4' && !read?.picture)
    return { bytes, type: 'audio/mp4', ending: 'm4a', seconds: read?.seconds ?? said };
  // Anything else (a WAV, as a library hands out its best copy) becomes an MP3.
  const mp3 = await toMp3(bytes);
  if (!mp3 || mp3.length > ATTACHMENT_MAX_BYTES) return null;
  const again = await readMedia(mp3);
  return {
    bytes: mp3,
    type: 'audio/mpeg',
    ending: 'mp3',
    seconds: again?.seconds ?? read?.seconds ?? said,
  };
}

/** A song's file from the library: the first copy that's the whole song, or the longest there is. */
async function songFrom(
  library: Library,
  raw: unknown,
  song: StockSongFound,
  log: Log,
  mark: Mark,
): Promise<SongFile> {
  const called = `“${song.name}”`;
  const urls = (raw as { urls?: unknown }).urls;
  let best: SongFile | null = null;
  let tooBig = false;
  // The copy the library plays first (small, and often the whole song), then its best copy.
  for (const url of each([
    addressIn(urls, 'previewDownload'),
    addressIn(urls, 'preview'),
    addressIn(urls, 'masterDownload'),
  ])) {
    const got = await library.file(url, ATTACHMENT_MAX_BYTES);
    if (got === 'too_big') {
      tooBig = true;
      continue;
    }
    if (!got) continue;
    mark('fetched');
    const one = await asSong(got, song.seconds);
    if (!one) continue;
    if (!best || one.seconds > best.seconds) best = one;
    // The whole song, near enough: no need to look further.
    if (one.seconds >= song.seconds * 0.9) break;
  }
  if (!best)
    throw tooBig
      ? HfosError.rule('stock_too_big', 422, STOCK_REFUSALS.tooBig(called, megabytes))
      : HfosError.rule('stock_unreadable', 422, STOCK_REFUSALS.unreadable(called));
  mark('read');
  if (best.seconds > SOUND_SECONDS_MOST + 0.05)
    throw HfosError.rule(
      'stock_too_long',
      422,
      STOCK_REFUSALS.tooLong(called, minutes(SOUND_SECONDS_MOST)),
    );
  if (best.seconds < song.seconds * 0.9)
    log.warn(
      { id: song.id, kept: best.seconds, said: song.seconds },
      'design: only part of a song could be had from the video library',
    );
  return best;
}

export const keepStockNow: AddonWorkerAction<z.output<typeof DesignStockKeepInput>> = {
  permission: 'design.use',
  ai: {
    tool: 'design_bring_in_free_media',
    description:
      'Bring one free video or song from Coverr into a design, as the design’s own copy: the design (designId), which kind (video or song) and its id, as design_search_videos or design_search_music answered it. A video answers `clip` and a song answers `sound`. Then put it in the design with design_change_design: an add_clip step with clip set to that clip exactly as answered, or an add_sound step with sound set to that sound exactly as answered. Nothing shows in the design until that step. One at a time, and only one the person asked for or agreed to.',
    // It keeps files on the design and tells the library one was chosen: a person's pick, each time.
    autonomy: 'confirm',
    keywords: ['stock video', 'free video', 'free music', 'coverr', 'add a video', 'add music'],
    answer: (output) => {
      const out = output as DesignStockKeepOutput;
      return out.kind === 'video'
        ? { kind: out.kind, clip: out.clip, credit: stockVideoCredit }
        : { kind: out.kind, sound: out.sound, credit: stockSongCredit };
    },
  },
  input: DesignStockKeepInput,
  async run(ctx, input): Promise<DesignStockKeepOutput> {
    const library = libraryOf(ctx);
    if (!library) throw HfosError.rule('stock_off', 409, STOCK_REFUSALS.off);
    const ws = ctx.scope.workspaceId;
    // The design is this business's and still on Designs, and the person may add files to a record.
    const [at] = await asWorker(ctx.db, ctx.scope, (tx) =>
      rows<{ may: boolean; there: boolean }>(
        tx,
        sql`select private.asker_has_permission(${ctx.userId}, ${ws}, 'records.write') as may,
                   exists(select 1 from addon_design.designs d
                          join app.custom_records r on r.id = d.record_id
                          where d.record_id = ${input.designId} and d.workspace_id = ${ws}
                            and r.archived_at is null) as there`,
      ),
    );
    if (!at?.there) throw HfosError.rule('stock_design_gone', 404, STOCK_REFUSALS.designGone);
    if (!at.may) throw HfosError.rule('stock_not_yours', 403, STOCK_REFUSALS.notYours);

    /** Keeps one file on the design's own record, the way one a person uploads is kept. */
    const keep = async (name: string, mimeType: string, body: Buffer): Promise<StockFilePlace> => {
      const fileId = randomUUID();
      const objectPath = storedFilePath(ws, 'custom_record', input.designId, fileId, name);
      assertInWorkspace(objectPath, ws);
      await ctx.store.upload('attachments', objectPath, body, mimeType, { upsert: true });
      await executeCommand(
        ctx.db,
        fileStore,
        {
          workspaceId: ws,
          id: fileId,
          recordType: 'custom_record',
          recordId: input.designId,
          name,
          mimeType,
          from: 'design',
        },
        ctx.actor,
        ctx.meta,
      );
      return { fileId, bucket: 'attachments', objectPath };
    };

    if (bringing >= AT_ONCE) {
      ctx.log.warn(
        { kind: input.kind, id: input.id, at: bringing },
        'design: one from the video library waited its turn: two were coming in already',
      );
      throw busy();
    }
    bringing += 1;
    const began = Date.now();
    const took: Partial<Record<Parameters<Mark>[0], number>> = {};
    const mark: Mark = (step) => {
      took[step] = Date.now() - began;
    };
    let bytes = 0;
    try {
      const raw = await rawOf(library, input.kind, input.id);
      mark('found');
      if (input.kind === 'video') {
        // One the library no longer has.
        const video = stockVideoFrom(raw);
        if (!video) throw gone();
        const got = await videoFrom(library, raw, video, ctx.log, mark);
        bytes = got.bytes.length;
        const name = stockFileName(video.title || 'Free video', got.ending);
        const file = await keep(name, got.type, got.bytes);
        const still = await keep(clipPosterName(name), CLIP_STILL_TYPE, got.still);
        mark('kept');
        ctx.log.info(
          { kind: 'video', id: input.id, bytes, ms: took },
          'design: brought one in from the video library',
        );
        return {
          kind: 'video',
          clip: tidyClip({
            from: 'clip',
            file: file.fileId,
            poster: still.fileId,
            name,
            seconds: Math.min(CLIP_SECONDS_MOST, got.seconds),
            width: got.width,
            height: got.height,
            stock: video.id,
          }),
          files: [file, still],
        };
      }
      const song = stockSongFrom(raw);
      if (!song) throw gone();
      const got = await songFrom(library, raw, song, ctx.log, mark);
      bytes = got.bytes.length;
      const name = stockFileName(song.name, got.ending);
      const file = await keep(name, got.type, got.bytes);
      mark('kept');
      ctx.log.info(
        { kind: 'song', id: input.id, bytes, ms: took },
        'design: brought one in from the video library',
      );
      return {
        kind: 'song',
        sound: tidySound({
          file: file.fileId,
          name,
          seconds: Math.min(SOUND_SECONDS_MOST, Math.max(0.1, got.seconds)),
          stock: song.id,
        }),
        file,
      };
    } catch (e) {
      // Where it stopped is the first step with no time beside it; a refusal says its rule, anything else what broke.
      ctx.log.warn(
        {
          kind: input.kind,
          id: input.id,
          bytes,
          ms: { ...took, all: Date.now() - began },
          ...(e instanceof HfosError ? { rule: e.rule } : { err: e }),
        },
        'design: one from the video library couldn’t be brought in',
      );
      throw e;
    } finally {
      bringing -= 1;
    }
  },
};
