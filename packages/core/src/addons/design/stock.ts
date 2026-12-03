/**
 * Free stock videos and music in Design Studio (docs/designstudio.md, "Free videos and music"): clips and songs from
 * Coverr, which a business may put in what it makes with nothing owed. Browser-safe and pure: what a search asks and
 * answers, what one that's brought in is kept as, and the words that say where it came from.
 *
 * The library's rules for an app, which this file and the worker's half (apps/worker/src/addons/design/stock.ts)
 * keep:
 *
 * - **One is brought in as a copy:** a file on the design's own record, like a clip or a sound from the person's own
 *   computer (./clips.ts, ./sound.ts). The library allows that, and asks that its own file addresses aren't kept:
 *   they stop working within a day.
 * - **Choosing one is told to the library:** the worker fetches a video from the address that counts it.
 * - **Where it came from is said, with a link,** wherever one is offered and on one that's picked.
 * - **Its paid ones come only to a key with paid access.** Nothing here asks for them by name: the library answers
 *   its paid ones to a key that may have them (HandsFreeOS's Pro plan, from 3 Dec 2026), with files that come
 *   without the mark across the picture, and only its free ones to any other key.
 * - **One at a time, as a person picks.** Nothing here fetches the library in bulk or hands its files on by
 *   themselves.
 * - **The key stays in the worker.** Nothing here, and nothing in a browser, ever holds it.
 */
import { z } from 'zod';
import { DesignClip } from './clips';
import { DesignSound } from './sound';

/** The library's name, as people read it. Never part of a name of ours. */
export const STOCK_MEDIA = 'Coverr';

/** The library's own page, as a link from here. */
export const STOCK_MEDIA_HREF = 'https://coverr.co/?utm_source=handsfreeos&utm_medium=referral';

/** Where the worker asks the library. */
export const STOCK_MEDIA_API = 'https://api.coverr.co';

/** What the library knows a video or a song by. */
export const STOCK_MEDIA_ID = /^[A-Za-z0-9_-]{4,40}$/;

/**
 * An address the library answers with, for a browser to show a still from or play a sample from: any https address,
 * with nothing in it that could end the attribute it's put in.
 */
export const STOCK_MEDIA_URL = /^https:\/\/[A-Za-z0-9.-]{1,120}\/[^\s"'<>\\^`{|}]{0,900}$/;

/** "Video from Coverr", "Music from Coverr": said beside one wherever it's offered, and on one that's picked. */
export const stockVideoCredit = `Video from ${STOCK_MEDIA}`;
export const stockSongCredit = `Music from ${STOCK_MEDIA}`;

// ------------------------------------------------------------------------------------------------ looking for one

/** The shapes a search for a video can be kept to. */
export const STOCK_VIDEO_SHAPES = ['any', 'wide', 'tall'] as const;
export type StockVideoShape = (typeof STOCK_VIDEO_SHAPES)[number];
export const STOCK_VIDEO_SHAPE_NAMES: Readonly<Record<StockVideoShape, string>> = {
  any: 'Any shape',
  wide: 'Wide',
  tall: 'Tall',
};

/** The orders a search's results can come in. A category's own list keeps the library's order. */
export const STOCK_VIDEO_SORTS = ['popular', 'date', 'trending'] as const;
export type StockVideoSort = (typeof STOCK_VIDEO_SORTS)[number];
export const STOCK_VIDEO_SORT_NAMES: Readonly<Record<StockVideoSort, string>> = {
  popular: 'Popular',
  date: 'Newest',
  trending: 'Trending',
};
export const STOCK_SONG_SORTS = ['popular', 'date'] as const;
export type StockSongSort = (typeof STOCK_SONG_SORTS)[number];
export const STOCK_SONG_SORT_NAMES: Readonly<Record<StockSongSort, string>> = {
  popular: 'Popular',
  date: 'Newest',
};

/**
 * A word the library files a song under (a kind of music, an instrument), as its own songs write it: "Acoustic",
 * "Piano". Nothing that could change what's asked of it: no comma or colon, and no minus at the start, which there
 * means "leave these out".
 */
const filedAs = z
  .string()
  .trim()
  .max(40)
  .regex(/^(?!-)[^,:]*$/);

/** How many a page of results holds, and the last page that's asked for. */
export const STOCK_MEDIA_PAGE = 24;
export const STOCK_MEDIA_PAGES_MOST = 10;

export const DesignVideosSearchInput = z.object({
  /** What to look for. Left empty: the ones picked most. */
  query: z.string().trim().max(80).default(''),
  shape: z.enum(STOCK_VIDEO_SHAPES).default('any'),
  /** One of the library's categories, by its id (`design.videos.categories`). Left out: all of them. */
  category: z.string().regex(STOCK_MEDIA_ID).optional(),
  /** How they're ordered. Not used inside a category, which keeps the library's own order. */
  sort: z.enum(STOCK_VIDEO_SORTS).default('popular'),
  /** False leaves out the videos the library says were made with AI. */
  aiMade: z.boolean().default(true),
  page: z.int().min(1).max(STOCK_MEDIA_PAGES_MOST).default(1),
});

/** What a search for videos is asked with, before the blanks are filled: what a browser sends. */
export type DesignVideosSearchAsk = z.input<typeof DesignVideosSearchInput>;

/** A video a search found: enough to show it in the list, and what it's asked for by. */
export const StockVideoFound = z.object({
  id: z.string().regex(STOCK_MEDIA_ID),
  /** What it shows, in the library's words. */
  title: z.string().max(200),
  /** How long it is, in seconds. */
  seconds: z.number().min(0).max(36_000),
  width: z.int().min(1).max(20_000),
  height: z.int().min(1).max(20_000),
  /** A still of it, at the library, to show in the list. */
  still: z.string().max(1024).regex(STOCK_MEDIA_URL),
  /** A small, short copy of it at the library, played while the pointer is on its tile. Left out: none. */
  preview: z.string().max(1024).regex(STOCK_MEDIA_URL).optional(),
});
export type StockVideoFound = z.infer<typeof StockVideoFound>;

export const DesignVideosSearchOutput = z.object({
  /** Whether free videos and music are set up here at all. When they aren't, the editor doesn't offer them. */
  on: z.boolean(),
  videos: z.array(StockVideoFound),
  /** Whether there's another page of them. */
  more: z.boolean(),
});
export type DesignVideosSearchOutput = z.infer<typeof DesignVideosSearchOutput>;

/** One of the library's categories of videos: "Business", "Food". */
export const StockCategory = z.object({
  id: z.string().regex(STOCK_MEDIA_ID),
  name: z.string().min(1).max(80),
});
export type StockCategory = z.infer<typeof StockCategory>;

export const DesignVideoCategoriesOutput = z.object({
  on: z.boolean(),
  categories: z.array(StockCategory),
});
export type DesignVideoCategoriesOutput = z.infer<typeof DesignVideoCategoriesOutput>;

export const DesignMusicSearchInput = z.object({
  /** What to look for: a mood, a kind of music, an instrument. Left empty: the ones picked most. */
  query: z.string().trim().max(80).default(''),
  /** Only songs of this kind of music, in the library's own word for it. '' for any. */
  genre: filedAs.default(''),
  /** Only songs this instrument plays in, in the library's own word for it. '' for any. */
  instrument: filedAs.default(''),
  sort: z.enum(STOCK_SONG_SORTS).default('popular'),
  page: z.int().min(1).max(STOCK_MEDIA_PAGES_MOST).default(1),
});

/** What a search for music is asked with, before the blanks are filled: what a browser sends. */
export type DesignMusicSearchAsk = z.input<typeof DesignMusicSearchInput>;

const said = z.array(z.string().max(40)).max(8);

/** A song a search found. */
export const StockSongFound = z.object({
  id: z.string().regex(STOCK_MEDIA_ID),
  name: z.string().min(1).max(200),
  seconds: z.number().min(0).max(36_000),
  /** The kinds of music it is, how it feels and what plays in it, in the library's words. */
  genres: said,
  moods: said,
  instruments: said,
  /** How fast it is, in the library's word: "Low", "Medium", "High". '' when it says nothing. */
  tempo: z.string().max(20),
  /** Where a browser can listen to it, at the library. Left out: it can't be heard before it's picked. */
  listen: z.string().max(1024).regex(STOCK_MEDIA_URL).optional(),
});
export type StockSongFound = z.infer<typeof StockSongFound>;

export const DesignMusicSearchOutput = z.object({
  on: z.boolean(),
  songs: z.array(StockSongFound),
  more: z.boolean(),
});
export type DesignMusicSearchOutput = z.infer<typeof DesignMusicSearchOutput>;

const text = (v: unknown, most: number): string =>
  typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, most) : '';
const address = (v: unknown): string | undefined =>
  typeof v === 'string' && v.length <= 1024 && STOCK_MEDIA_URL.test(v) ? v : undefined;
/**
 * A number the library answered, written as a number or as text. Its docs show a video's length as `11.625`; its
 * own website's data writes `"15.240000"`, and with the real key every video of a search was dropped until text
 * was read too (3 Dec 2026). A song's length is a number.
 */
const count = (v: unknown): number => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  return typeof v === 'string' && /^\d{1,7}(\.\d{1,12})?$/.test(v.trim()) ? Number(v) : 0;
};
/** What the library answered, as a thing with names in it, whatever it was. */
const named = (v: unknown): Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
/**
 * A value by either way the library spells its name: `max_width` as its videos' docs do, or `maxWidth` as its songs
 * and its own website do. Reading both keeps a search working whichever it answers with.
 */
const either = (v: Record<string, unknown>, snake: string, camel: string): unknown =>
  v[snake] ?? v[camel];
const list = (v: unknown): string[] =>
  Array.isArray(v) ? v.flatMap((one) => (text(one, 40) ? [text(one, 40)] : [])).slice(0, 8) : [];

/** A video's size in pixels as the library says it: its own numbers, or a size worked out from its shape. */
function videoSize(v: Record<string, unknown>): { width: number; height: number } {
  const width = Math.round(count(either(v, 'max_width', 'maxWidth')));
  const height = Math.round(count(either(v, 'max_height', 'maxHeight')));
  if (width > 0 && height > 0) return { width, height };
  const shape = /^(\d{1,3}):(\d{1,3})$/.exec(text(either(v, 'aspect_ratio', 'aspectRatio'), 9));
  const across = Number(shape?.[1] ?? 0);
  const down = Number(shape?.[2] ?? 0);
  if (across > 0 && down > 0)
    return across >= down
      ? { width: 1920, height: Math.max(1, Math.round((1920 * down) / across)) }
      : { width: Math.max(1, Math.round((1920 * across) / down)), height: 1920 };
  return either(v, 'is_vertical', 'isVertical') === true
    ? { width: 1080, height: 1920 }
    : { width: 1920, height: 1080 };
}

/**
 * One of the library's own search results (as its API answers), as a video here: null when it lacks what a tile
 * needs. One of its paid ones is answered only to a key that may have it, so it's offered like the rest.
 */
export function stockVideoFrom(found: unknown): StockVideoFound | null {
  const v = named(found);
  const preview = address(either(named(v['urls']), 'mp4_preview', 'mp4Preview'));
  const parsed = StockVideoFound.safeParse({
    id: v['id'],
    title: text(v['title'], 200),
    seconds: Math.round(count(v['duration']) * 100) / 100,
    ...videoSize(v),
    // The small one loads sooner in a list; the big one is there when the library has no small one.
    still: address(v['thumbnail']) ?? address(v['poster']),
    ...(preview ? { preview } : {}),
  });
  return parsed.success ? parsed.data : null;
}

/** One of the library's own songs (as its API answers), as a song here: null when it lacks a name or an id. */
export function stockSongFrom(found: unknown): StockSongFound | null {
  const s = (found ?? {}) as {
    id?: unknown;
    name?: unknown;
    title?: unknown;
    duration?: unknown;
    genres?: unknown;
    moods?: unknown;
    instruments?: unknown;
    tempo?: unknown;
    urls?: { preview?: unknown } | null;
  };
  const listen = address(s.urls?.preview);
  const parsed = StockSongFound.safeParse({
    id: s.id,
    name: text(s.name, 200) || text(s.title, 200),
    seconds: Math.round(count(s.duration) * 10) / 10,
    genres: list(s.genres),
    moods: list(s.moods),
    instruments: list(s.instruments),
    tempo: text(s.tempo, 20),
    ...(listen ? { listen } : {}),
  });
  return parsed.success ? parsed.data : null;
}

/**
 * One of the library's own categories (as its API answers), as a category here: null when it has no id or name.
 */
export function stockCategoryFrom(found: unknown): StockCategory | null {
  const c = named(found);
  const parsed = StockCategory.safeParse({
    id: c['id'],
    name: text(c['title'], 80) || text(c['name'], 80),
  });
  return parsed.success ? parsed.data : null;
}

/**
 * The kinds of music, or the instruments, the songs listed so far are filed under, the most common first: what a
 * Genre or Instrument choice offers, since the library has no list of them of its own. Its own words, as it wrote
 * them, which is what a search for one has to say.
 */
export function stockSongWords(
  songs: readonly Pick<StockSongFound, 'genres' | 'instruments'>[],
  which: 'genres' | 'instruments',
  most = 16,
): string[] {
  const counts = new Map<string, number>();
  for (const song of songs)
    for (const word of new Set(song[which])) counts.set(word, (counts.get(word) ?? 0) + 1);
  return [...counts]
    .filter(([word]) => filedAs.safeParse(word).success && word)
    .sort(([a, x], [b, y]) => y - x || a.localeCompare(b))
    .slice(0, most)
    .map(([word]) => word);
}

/** "Ambient, Fantasy · Calm · 1:25": a song's kinds, how it feels and how long it is, on one line. */
export function stockSongSays(
  song: Pick<StockSongFound, 'genres' | 'moods'>,
  long: string,
): string {
  return [song.genres.slice(0, 2).join(', '), song.moods.slice(0, 2).join(', '), long]
    .filter(Boolean)
    .join(' · ');
}

// ------------------------------------------------------------------------------------------------ bringing one in

export const STOCK_KINDS = ['video', 'song'] as const;
export type StockKind = (typeof STOCK_KINDS)[number];

export const DesignStockKeepInput = z.object({
  designId: z.uuid(),
  kind: z.enum(STOCK_KINDS),
  /** Which one, as a search answered it. */
  id: z.string().regex(STOCK_MEDIA_ID, { error: 'Pick one from the list.' }),
});

/** Where a file that was brought in is kept: core's file, on the design's own record. */
export const StockFilePlace = z.object({
  fileId: z.uuid(),
  bucket: z.string(),
  objectPath: z.string(),
});
export type StockFilePlace = z.infer<typeof StockFilePlace>;

/**
 * One that was brought in: a video as the clip a page holds, with its still, or a song as the design's sound. Each
 * as a drawing keeps it, with where its files are, so it shows and plays at once.
 */
export const DesignStockKeepOutput = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('video'), clip: DesignClip, files: z.array(StockFilePlace) }),
  z.object({ kind: z.literal('song'), sound: DesignSound, file: StockFilePlace }),
]);
export type DesignStockKeepOutput = z.infer<typeof DesignStockKeepOutput>;

/** What a video brought in is called as a file: "Sunrise over the hills.mp4". */
export function stockFileName(title: string, ending: string): string {
  // Nothing a file's name can't hold, and short enough to keep its ending.
  const plain = title
    .replace(/[\\/:*?"<>|\p{Cc}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\.+$/, '')
    .slice(0, 120)
    .trim();
  return `${plain || 'Free one'}.${ending}`;
}

export const STOCK_REFUSALS = {
  off: 'Free videos and music aren’t turned on yet. Use a clip or a sound of your own for now.',
  busy: 'Too many people are using the free videos and music right now. Try again in a few minutes, or use one of your own.',
  failed: 'The free videos and music couldn’t be reached just now. Try again in a minute.',
  gone: 'That one isn’t in the free library anymore. Pick another.',
  designGone: 'That design isn’t there anymore. Refresh the page and try again.',
  notYours:
    'You can’t add files here, so you can’t bring one in. Ask an owner of this business to let you add files to records.',
  tooBig: (name: string, megabytes: number): string =>
    `${name} is over ${megabytes} MB, which is the most a design keeps. Pick a shorter one.`,
  tooLong: (name: string, most: string): string =>
    `${name} is longer than ${most}, which is the longest a design keeps. Pick a shorter one.`,
  unreadable: (name: string): string =>
    `${name} came in a kind of file a design can’t keep. Pick another.`,
} as const;
