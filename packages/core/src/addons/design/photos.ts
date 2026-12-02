/**
 * Free stock photos in Design Studio (docs/designstudio.md, "Free photos"): photos from Unsplash, which a business
 * may put on a flyer or a post with nothing owed and no credit on the page. Browser-safe and pure: what a photo is
 * kept as, where it's shown from, and the words and links that say who took it.
 *
 * Unsplash's rules for an app, which this file and the worker's half (apps/worker/src/addons/design/photos.ts) keep:
 *
 * - **A photo is shown from Unsplash's own address,** never from a copy of ours. So a stock photo on a design is kept
 *   as that address, and it's never put in Your pictures.
 * - **Choosing a photo is told to Unsplash,** which counts it for the photographer. Core says a design gained one
 *   (`design.photo.used`), and the worker tells Unsplash.
 * - **Who took it is said, with links,** wherever a photo is offered or picked: "Photo by Ana Lima on Unsplash", each
 *   name a link that says where the visitor came from.
 * - **The key stays in the worker.** Nothing here, and nothing in a browser, ever holds it.
 */
import { z } from 'zod';

/** The library's name, as people read it. Never part of a name of ours. */
export const STOCK_LIBRARY = 'Unsplash';

/** What Unsplash knows HandsFreeOS as on a link from here: its rules ask each link to say. */
export const STOCK_REFERRER = 'handsfreeos';
const REFERRAL = `utm_source=${STOCK_REFERRER}&utm_medium=referral`;

/** The library's own page, as a link from here. */
export const STOCK_LIBRARY_HREF = `https://unsplash.com/?${REFERRAL}`;

/**
 * A photo's address at the library, as its search hands it over ("raw"): the photo whole, with the mark that says
 * which search it came from. Only this host, so a drawing can never name a picture anywhere else.
 */
export const STOCK_PHOTO_URL = /^https:\/\/images\.unsplash\.com\/[A-Za-z0-9._~/-]{1,200}(\?[A-Za-z0-9._~%=&-]{0,380})?$/;

/** What the library knows a photo by. */
export const STOCK_PHOTO_ID = /^[A-Za-z0-9_-]{4,40}$/;

/** A photographer's page at the library. */
export const STOCK_PHOTO_BY_LINK = /^https:\/\/unsplash\.com\/@[A-Za-z0-9_-]{1,80}$/;

/** "Photo by Ana Lima on Unsplash": said beside a photo wherever it's offered, and on one that's picked. */
export const stockPhotoCredit = (by: string): string => `Photo by ${by} on ${STOCK_LIBRARY}`;

/** The photographer's page, as a link from here. */
export const stockPhotoByHref = (byLink: string): string => `${byLink}?${REFERRAL}`;

/**
 * Where a photo is shown from, no wider than asked: the library sizes it on the way, so a page never pulls a
 * 6,000-pixel photo to draw it 300 wide. Everything its address came with is kept, as the library asks.
 */
export function stockPhotoSrc(url: string, widest: number): string {
  const [path = '', query = ''] = url.split('?');
  const kept = query
    .split('&')
    .filter((part) => part && !/^(w|h|fit|q|fm|auto|crop|dpr)=/.test(part));
  const w = Math.max(64, Math.min(4000, Math.round(widest)));
  return `${path}?${[...kept, `w=${w}`, 'fit=max', 'q=80', 'fm=jpg'].join('&')}`;
}

/** The widest the editor, a download and a file the worker draws ask for a photo: plenty for a printed page. */
export const STOCK_PHOTO_WIDEST = 2400;

/** The mark on a photo's address that says which search it came from; '' when it has none. */
export function stockPhotoMark(url: string): string {
  const found = /[?&]ixid=([A-Za-z0-9._~%-]{1,200})/.exec(url);
  return found?.[1] ?? '';
}

/** Where the library is told a photo was chosen (the worker asks it, with the key). */
export function stockPhotoUsedAt(id: string, url: string): string {
  const mark = stockPhotoMark(url);
  return `https://api.unsplash.com/photos/${id}/download${mark ? `?ixid=${mark}` : ''}`;
}

// ------------------------------------------------------------------------------------------------ looking for one

/** The shapes a search can be kept to. */
export const STOCK_SHAPES = ['any', 'wide', 'tall', 'square'] as const;
export type StockShape = (typeof STOCK_SHAPES)[number];
export const STOCK_SHAPE_NAMES: Readonly<Record<StockShape, string>> = {
  any: 'Any shape',
  wide: 'Wide',
  tall: 'Tall',
  square: 'Square',
};

/** Photos to a page of results, and the last page that's asked for. */
export const STOCK_PAGE = 24;
export const STOCK_PAGES_MOST = 10;

export const DesignPhotosSearchInput = z.object({
  /** What to look for. Left empty, nothing is looked for: the answer only says whether free photos are on. */
  query: z.string().trim().max(80).default(''),
  shape: z.enum(STOCK_SHAPES).default('any'),
  page: z.int().min(1).max(STOCK_PAGES_MOST).default(1),
});

/** A photo a search found: what a design keeps of it, and a small one to show in the list. */
export const StockPhotoFound = z.object({
  id: z.string().regex(STOCK_PHOTO_ID),
  url: z.string().max(600).regex(STOCK_PHOTO_URL),
  width: z.int().min(1).max(20_000),
  height: z.int().min(1).max(20_000),
  by: z.string().min(1).max(120),
  byLink: z.string().max(300).regex(STOCK_PHOTO_BY_LINK),
  /** What's in it, in the library's words: read out by a screen reader. '' when it says nothing. */
  alt: z.string().max(300),
});
export type StockPhotoFound = z.infer<typeof StockPhotoFound>;

export const DesignPhotosSearchOutput = z.object({
  /** Whether free photos are set up here at all. When they aren't, the editor doesn't offer them. */
  on: z.boolean(),
  photos: z.array(StockPhotoFound),
  /** Whether there's another page of them. */
  more: z.boolean(),
});
export type DesignPhotosSearchOutput = z.infer<typeof DesignPhotosSearchOutput>;

/**
 * One of the library's own search results (as its API answers), as a photo here: null when it lacks something, or is
 * one of the library's paid photos, which are kept at another address and aren't free to use.
 */
export function stockPhotoFrom(found: unknown): StockPhotoFound | null {
  const p = found as {
    id?: unknown;
    width?: unknown;
    height?: unknown;
    alt_description?: unknown;
    description?: unknown;
    urls?: { raw?: unknown };
    user?: { name?: unknown; links?: { html?: unknown } };
  } | null;
  const alt =
    typeof p?.alt_description === 'string'
      ? p.alt_description
      : typeof p?.description === 'string'
        ? p.description
        : '';
  const parsed = StockPhotoFound.safeParse({
    id: p?.id,
    url: p?.urls?.raw,
    width: p?.width,
    height: p?.height,
    by: typeof p?.user?.name === 'string' ? p.user.name.trim().slice(0, 120) : undefined,
    byLink: p?.user?.links?.html,
    alt: alt.trim().slice(0, 300),
  });
  return parsed.success ? parsed.data : null;
}

/** What a search is asked of the library as: its own words for a shape. */
export const stockShapeAsked = (shape: StockShape): string | null =>
  shape === 'wide'
    ? 'landscape'
    : shape === 'tall'
      ? 'portrait'
      : shape === 'square'
        ? 'squarish'
        : null;

export const PHOTO_REFUSALS = {
  off: 'Free photos aren’t turned on yet. Use a picture of your own for now, under Your pictures.',
  busy: 'Too many people are looking for free photos right now. Try again in a few minutes, or use a picture of your own.',
  failed: 'The free photos couldn’t be reached just now. Try again in a minute.',
} as const;
