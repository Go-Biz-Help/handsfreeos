/**
 * Free stock photos in the worker (docs/designstudio.md, "Free photos"): the editor's Free photos, and the
 * Assistant's `design_search_photos`. The search is asked of Unsplash here, with HandsFreeOS's own key, which never
 * leaves the worker; and Unsplash is told when a design gains one of its photos, as its rules for an app ask
 * (`@hfos/core/addons/design/photos` has them all).
 *
 * The key is HandsFreeOS's own account there: `ADDON_PLATFORM_KEYS` under `design.unsplash` (`accessKey`), which
 * UNSPLASH_ACCESS_KEY alone also fills (env.ts). Without it free photos are off: the search says so, and the editor
 * doesn't offer them. A new app at Unsplash may ask 50 times an hour for everyone together, so an answer is kept for
 * an hour and asked for once.
 *
 * Refusals a person reads: 429 `photos_busy`; 502 `photos_failed`.
 */
import {
  DesignPhotosSearchInput,
  PHOTO_REFUSALS,
  STOCK_PAGE,
  STOCK_PAGES_MOST,
  STOCK_PHOTO_ID,
  STOCK_PHOTO_URL,
  stockPhotoCredit,
  stockPhotoFrom,
  stockPhotoUsedAt,
  stockShapeAsked,
  type DesignPhotosSearchOutput,
  type StockPhotoFound,
} from '@hfos/core/addons/design/photos';
import { HfosError } from '@hfos/core/server';
import { z } from 'zod';
import { platformKeyName } from '../connections';
import type { AddonEventContext, AddonScopeContext, AddonWorkerAction } from '../types';

export const PHOTOS_ACTION = 'design.photos.search';

const WAIT_MS = 12_000;

/** HandsFreeOS's key at Unsplash; null when free photos aren't set up here. */
const keyOf = (ctx: Pick<AddonScopeContext, 'addonConnect'>): string | null =>
  ctx.addonConnect?.platformKeys[platformKeyName('design', 'unsplash')]?.['accessKey'] ?? null;

const asking = (key: string) => ({
  headers: { authorization: `Client-ID ${key}`, 'accept-version': 'v1' },
  signal: AbortSignal.timeout(WAIT_MS),
});

// ------------------------------------------------------------------------------------------------ answers kept

interface Kept {
  readonly at: number;
  readonly out: DesignPhotosSearchOutput;
}
const KEEP_MS = 60 * 60_000;
const KEEP_MOST = 400;
const kept = new Map<string, Kept>();

function keep(key: string, out: DesignPhotosSearchOutput, now: number): void {
  if (kept.size >= KEEP_MOST) {
    // The oldest goes: a Map hands its keys back in the order they went in.
    const oldest = kept.keys().next().value;
    if (oldest !== undefined) kept.delete(oldest);
  }
  kept.set(key, { at: now, out });
}

/** Tests start from nothing kept. */
export const forgetPhotoSearches = (): void => kept.clear();

// ------------------------------------------------------------------------------------------------ the stand-in

/**
 * The stand-in library (development and the browser tests, never production): the same few photos whatever is asked
 * for, each at an address shaped like the library's own, so a design holding one is kept as a real one would be.
 */
const STAND_INS: readonly StockPhotoFound[] = [
  ['hfos-stand-in-1', 'Ana Lima', 'analima', 1600, 1067, 'A plumber fixing a sink'],
  ['hfos-stand-in-2', 'Sam Okafor', 'samokafor', 1200, 1500, 'A bright kitchen with white counters'],
  ['hfos-stand-in-3', 'Mei Tanaka', 'meitanaka', 1500, 1500, 'A set of tools on a workbench'],
].map(([id, by, who, width, height, alt]) => ({
  id: String(id),
  url: `https://images.unsplash.com/photo-${id}?ixid=stand-in&ixlib=rb-4.1.0`,
  width: Number(width),
  height: Number(height),
  by: String(by),
  byLink: `https://unsplash.com/@${who}`,
  alt: String(alt),
}));

// ------------------------------------------------------------------------------------------------ the search

/** What the library answers a search with, as far as this reads it. */
const Answer = z.object({
  total_pages: z.number().optional(),
  results: z.array(z.unknown()).default([]),
});

export const searchPhotosNow: AddonWorkerAction<z.output<typeof DesignPhotosSearchInput>> = {
  permission: 'design.use',
  ai: {
    tool: 'design_search_photos',
    description:
      'Look for free stock photos for a design, from Unsplash: a few words for what should be in the photo (query), a shape to keep to (any, wide, tall or square) and a page of results. Each photo answered can go on a design with design_change_design: an add_photo step with photo set to that photo exactly as answered. A business may use them free, with no credit on the design. It changes nothing.',
    autonomy: 'auto',
    keywords: ['stock photo', 'free photo', 'unsplash', 'find a picture', 'background photo'],
    answer: (output) => {
      const out = output as DesignPhotosSearchOutput;
      if (!out.on) return { on: false, note: PHOTO_REFUSALS.off };
      return {
        photos: out.photos.map((p) => ({ ...p, credit: stockPhotoCredit(p.by) })),
        more: out.more,
        note: 'Say who took a photo when you offer it. The photo itself can’t be shown here: its alt says what’s in it.',
      };
    },
  },
  input: DesignPhotosSearchInput,
  async run(ctx, input): Promise<DesignPhotosSearchOutput> {
    const fake = !!ctx.addonConnect?.fake;
    const key = keyOf(ctx);
    if (!key && !fake) return { on: false, photos: [], more: false };
    // Nothing to look for: only whether free photos are on.
    if (!input.query) return { on: true, photos: [], more: false };
    if (fake || !key) return { on: true, photos: input.page === 1 ? [...STAND_INS] : [], more: false };

    const cacheKey = `${input.query.toLowerCase()}|${input.shape}|${input.page}`;
    const now = Date.now();
    const had = kept.get(cacheKey);
    if (had && now - had.at < KEEP_MS) return had.out;

    const ask = new URL('https://api.unsplash.com/search/photos');
    ask.searchParams.set('query', input.query);
    ask.searchParams.set('page', String(input.page));
    ask.searchParams.set('per_page', String(STOCK_PAGE));
    // Nothing a business wouldn't put on a flyer.
    ask.searchParams.set('content_filter', 'high');
    const shape = stockShapeAsked(input.shape);
    if (shape) ask.searchParams.set('orientation', shape);

    let got: Response;
    try {
      got = await fetch(ask, asking(key));
    } catch {
      throw HfosError.rule('photos_failed', 502, PHOTO_REFUSALS.failed);
    }
    // Unsplash answers 403 "Rate Limit Exceeded" once the hour's asks are used up.
    if (got.status === 429 || got.status === 403) {
      ctx.log.warn({ status: got.status }, 'design: the photo library refused a search');
      throw HfosError.rule('photos_busy', 429, PHOTO_REFUSALS.busy);
    }
    if (!got.ok) {
      ctx.log.warn({ status: got.status }, 'design: the photo library failed a search');
      throw HfosError.rule('photos_failed', 502, PHOTO_REFUSALS.failed);
    }
    const answer = Answer.safeParse(await got.json().catch(() => null));
    if (!answer.success) throw HfosError.rule('photos_failed', 502, PHOTO_REFUSALS.failed);
    const photos = answer.data.results.flatMap((r) => {
      const photo = stockPhotoFrom(r);
      return photo ? [photo] : [];
    });
    const pages = Math.min(answer.data.total_pages ?? 1, STOCK_PAGES_MOST);
    const out: DesignPhotosSearchOutput = { on: true, photos, more: input.page < pages };
    keep(cacheKey, out, now);
    return out;
  },
};

// ------------------------------------------------------------------------------------------------ one was chosen

const Used = z.object({
  photoId: z.string().regex(STOCK_PHOTO_ID),
  url: z.string().max(600).regex(STOCK_PHOTO_URL),
});

/** How many times the library is told before it's left: it's a count for the photographer, never worth a pile-up. */
const TELL_TRIES = 3;

/**
 * `design.photo.used`: a design gained a free photo, so the library is told it was chosen. Nothing to do without the
 * key, or with the stand-in library. A photo the library no longer has is left; a busy library is told again later, a
 * few times.
 */
export async function photoUsed(ctx: AddonEventContext): Promise<void> {
  const used = Used.safeParse(ctx.event.payload ?? {});
  const key = keyOf(ctx);
  if (!used.success || !key || ctx.addonConnect?.fake) return;
  let got: Response;
  try {
    got = await fetch(stockPhotoUsedAt(used.data.photoId, used.data.url), asking(key));
  } catch (e) {
    if (ctx.attempt < TELL_TRIES) throw e;
    return;
  }
  if (got.ok || got.status === 404) return;
  ctx.log.warn({ status: got.status }, 'design: the photo library wasn’t told a photo was chosen');
  if (ctx.attempt < TELL_TRIES) throw new Error(`The photo library answered ${got.status}`);
}
