'use client';
/**
 * Free videos and music in the editor (docs/designstudio.md, "Free videos and music"): the search in Videos → Free
 * videos, and the one in Music → Free music. The library is asked by the worker, never from here (its key stays
 * there), when Search is pressed and never with each letter: the library allows only so many searches an hour.
 *
 * One a person picks is brought in by the worker as the design's own copy (`design.stock.keep`), and lands the way a
 * clip or a sound from their own computer does. A still and a sample are shown from the library's own addresses,
 * which is all a browser ever asks the library for.
 *
 * Offered only where it's set up (`useFreeStart`, asked once as the editor opens, and remembered in this browser so
 * the lists show at once the next time), and only to people who may add files to a record.
 *
 * Bringing one in can take most of a minute. The tile or the song says so while it does, and one that couldn't be
 * brought in says why in the list, where the person is looking, as well as in a note at the foot of the screen.
 *
 * A free video can be watched larger before it's added (`WatchVideo`): its play button opens it, playing the library's
 * small copy, with Add to page under it. Nothing is brought in until that's pressed, or the tile itself is clicked.
 */
import { secondsShown } from '@hfos/core/addons/design/film';
import {
  STOCK_MEDIA,
  STOCK_MEDIA_HREF,
  STOCK_SONG_SORT_NAMES,
  STOCK_SONG_SORTS,
  STOCK_VIDEO_SHAPE_NAMES,
  STOCK_VIDEO_SHAPES,
  STOCK_VIDEO_SORT_NAMES,
  STOCK_VIDEO_SORTS,
  stockSongCredit,
  stockSongSays,
  stockSongWords,
  stockVideoCredit,
  type DesignMusicSearchAsk,
  type DesignMusicSearchOutput,
  type DesignStockKeepOutput,
  type DesignVideoCategoriesOutput,
  type DesignVideosSearchAsk,
  type DesignVideosSearchOutput,
  type StockCategory,
  type StockKind,
  type StockSongFound,
  type StockSongSort,
  type StockVideoFound,
  type StockVideoShape,
  type StockVideoSort,
} from '@hfos/core/addons/design/stock';
import { DESIGN_WORDS } from '@hfos/core/addons/design/words';
import { Loader2, Play, Square, Video } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { ApiError, errorMessage } from '@/lib/api/client';
import { workerPost } from '@/lib/api/worker';
import { useFocusOnOpen } from '@/lib/focus-on-open';
import { cn } from '@/lib/utils';

const F = DESIGN_WORDS.editor.stock;

// ------------------------------------------------------------------------------------------------ asking the worker

export const searchVideos = (
  workspaceId: string,
  input: DesignVideosSearchAsk,
): Promise<DesignVideosSearchOutput> =>
  workerPost<DesignVideosSearchOutput>('/v1/addons/design/actions/design.videos.search', {
    workspaceId,
    input,
  });

export const searchMusic = (
  workspaceId: string,
  input: DesignMusicSearchAsk,
): Promise<DesignMusicSearchOutput> =>
  workerPost<DesignMusicSearchOutput>('/v1/addons/design/actions/design.music.search', {
    workspaceId,
    input,
  });

/** Coverr's categories of videos, asked once for each business for as long as the page is open. */
const categoryLists = new Map<string, Promise<readonly StockCategory[]>>();

function videoCategories(workspaceId: string): Promise<readonly StockCategory[]> {
  let got = categoryLists.get(workspaceId);
  if (!got) {
    got = workerPost<DesignVideoCategoriesOutput>(
      '/v1/addons/design/actions/design.videos.categories',
      { workspaceId, input: {} },
    ).then(
      (out) => out.categories,
      // Without them the list is all of Coverr's, as before; asked again the next time Free videos opens.
      () => {
        categoryLists.delete(workspaceId);
        return [];
      },
    );
    categoryLists.set(workspaceId, got);
  }
  return got;
}

/** Brings one in as the design's own copy. A big one takes a moment. */
export const keepStock = (
  workspaceId: string,
  designId: string,
  kind: StockKind,
  id: string,
): Promise<DesignStockKeepOutput> =>
  workerPost<DesignStockKeepOutput>('/v1/addons/design/actions/design.stock.keep', {
    workspaceId,
    input: { designId, kind, id },
  });

/**
 * Why the worker wouldn't: its own words, which say what to do (too many searches this hour, one that's too big), or
 * `otherwise` when it couldn't be reached at all.
 */
export const stockRefusal = (e: unknown, otherwise: string): string =>
  e instanceof ApiError && e.status !== 0 ? errorMessage(e) : otherwise;

// ------------------------------------------------------------------------------------------------ whether they're on

/** Free videos and music, or free photos: each is set up, or not, for the whole of HandsFreeOS. */
export type FreeKind = 'media' | 'photos';

const onKey = (kind: FreeKind, workspaceId: string) => `hfos.design.free.${kind}.${workspaceId}`;

/**
 * What this browser was last told about whether one is on for a business, so its lists show at once, before it's
 * asked again. Null when it hasn't been told, or can't keep it (a private window).
 */
export function rememberedOn(kind: FreeKind, workspaceId: string): boolean | null {
  try {
    const was = window.localStorage.getItem(onKey(kind, workspaceId));
    return was === '1' ? true : was === '0' ? false : null;
  } catch {
    return null;
  }
}

export function rememberOn(kind: FreeKind, workspaceId: string, on: boolean): void {
  try {
    window.localStorage.setItem(onKey(kind, workspaceId), on ? '1' : '0');
  } catch {
    // Asked again next time, as before.
  }
}

/** The first answer for each business, asked once for as long as the page is open. */
const starts = new Map<string, Promise<DesignVideosSearchOutput>>();

function freeStart(workspaceId: string): Promise<DesignVideosSearchOutput> {
  let got = starts.get(workspaceId);
  if (!got) {
    got = searchVideos(workspaceId, {}).catch((e: unknown) => {
      // Set up, but the library is busy or away just now: still offered, with nothing listed until a search works.
      if (e instanceof ApiError && (e.rule === 'stock_busy' || e.rule === 'stock_failed'))
        return { on: true, videos: [], more: false };
      throw e;
    });
    starts.set(workspaceId, got);
    got.then(
      (out) => rememberOn('media', workspaceId, out.on),
      // One that couldn't be asked at all is asked again the next time.
      () => starts.delete(workspaceId),
    );
  }
  return got;
}

/** Asks as the editor opens, so Videos and Music have their answer before either is clicked. */
export function askFreeStart(workspaceId: string): void {
  freeStart(workspaceId).catch(() => undefined);
}

/**
 * Whether free videos and music are set up here (`on`), and the videos picked most, which Free videos starts on
 * (`start`): one ask, with nothing to look for. Until it's answered, `on` is what this browser was last told and
 * `start` is null; where it can't be asked, both say no.
 */
export function useFreeStart(workspaceId: string): {
  on: boolean;
  start: DesignVideosSearchOutput | null;
} {
  const [start, setStart] = useState<DesignVideosSearchOutput | null>(null);
  const [failed, setFailed] = useState(false);
  const [remembered] = useState(() => rememberedOn('media', workspaceId));
  useEffect(() => {
    let on = true;
    freeStart(workspaceId).then(
      (out) => on && setStart(out),
      () => on && setFailed(true),
    );
    return () => {
      on = false;
    };
  }, [workspaceId]);
  return { on: start ? start.on : !failed && remembered === true, start };
}

// ------------------------------------------------------------------------------------------------ small pieces

/** Whether the list is still showing: an answer that comes after it's gone has nowhere to be said. */
function useHere() {
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  return here;
}

const Hint = ({ children }: { children: ReactNode }) => (
  <p className="text-[12.5px] leading-snug text-text-3">{children}</p>
);
const link = 'underline decoration-border-strong underline-offset-2 hover:text-text';
/** A choice in a narrow list: its label above it, the choice across the list. */
const selectClass =
  'h-8 w-full min-w-0 rounded-control border border-border-strong bg-card px-1.5 text-[13px] text-text focus:border-accent focus:outline-none focus:ring-[3px] focus:ring-ring disabled:opacity-60';

/** A labelled choice in a free list: Category, Order, Kind of music, Instrument. */
function Choice({
  label,
  value,
  onChange,
  disabled,
  testId,
  children,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  testId: string;
  children: ReactNode;
}) {
  return (
    <label className="flex min-w-0 flex-1 flex-col gap-1 text-[12px] font-medium text-text-2">
      {label}
      <select
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className={selectClass}
        data-testid={testId}
      >
        {children}
      </select>
    </label>
  );
}
const boxClass =
  'h-8 w-full min-w-0 rounded-control border border-border-strong bg-card px-2 text-[13px] text-text placeholder:text-placeholder focus:border-accent focus:outline-none focus:ring-[3px] focus:ring-ring';
const chip = (on: boolean) =>
  cn(
    'h-7 rounded-full border px-2.5 text-[12px] font-medium focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
    on
      ? 'border-accent-soft bg-accent-soft text-accent-text'
      : 'border-border-strong bg-card text-text-2 hover:bg-card-2 hover:text-text',
  );

/** "Free videos come from Coverr.", the library's name a link to it, as its rules ask wherever one is offered. */
function From({ words, says }: { words: string; says?: string }) {
  return (
    <p className="text-[12.5px] leading-snug text-text-3" data-testid="design-stock-from">
      {words}{' '}
      <a href={STOCK_MEDIA_HREF} target="_blank" rel="noreferrer" className={link}>
        {STOCK_MEDIA}
      </a>
      .{says ? ` ${says}` : null}
    </p>
  );
}

/** "Video from Coverr", a link to the library: said on a clip or a sound that came from it, when it's picked. */
export function StockCredit({ kind }: { kind: StockKind }) {
  return (
    <p
      className="text-[11.5px] leading-snug text-text-3"
      data-testid={`design-stock-credit-${kind}`}
    >
      <a href={STOCK_MEDIA_HREF} target="_blank" rel="noreferrer" className={link}>
        {kind === 'video' ? stockVideoCredit : stockSongCredit}
      </a>
    </p>
  );
}

// ------------------------------------------------------------------------------------------------ free videos

/** A video a search found: its still, how long it is, and a small copy of it that plays under the pointer. */
function VideoTile({
  video,
  busy,
  bringing,
  onBring,
  onWatch,
}: {
  video: StockVideoFound;
  /** One is being brought in: no other can be started. */
  busy: boolean;
  /** This is the one. */
  bringing: boolean;
  onBring: () => void;
  /** Opens it larger, to watch before it's added. */
  onWatch: (button: HTMLButtonElement) => void;
}) {
  const [stillGone, setStillGone] = useState(false);
  const [over, setOver] = useState(false);
  const [plays, setPlays] = useState(false);
  const long = secondsShown(video.seconds);
  return (
    // The pointer counts on the play button too, which sits on the tile: the small copy keeps playing under it.
    <li
      className="relative mb-2 break-inside-avoid"
      onPointerEnter={() => setOver(true)}
      onPointerLeave={() => {
        setOver(false);
        setPlays(false);
      }}
    >
      <button
        type="button"
        aria-label={F.addVideo(video.title, long)}
        title={video.title || undefined}
        disabled={busy}
        onClick={onBring}
        className={cn(
          'relative block w-full overflow-hidden rounded-control border border-border-strong bg-card-2 p-0 text-left hover:border-accent focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring disabled:cursor-default',
          // The others wait their turn while one is brought in.
          busy && !bringing && 'opacity-60',
        )}
        style={{ aspectRatio: `${video.width} / ${video.height}` }}
        data-testid="design-add-video"
      >
        {stillGone ? (
          <span className="flex h-full w-full items-center justify-center">
            <Video className="h-5 w-5 text-text-3" aria-hidden />
          </span>
        ) : (
          <img
            src={video.still}
            alt=""
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setStillGone(true)}
            className="h-full w-full object-cover"
            draggable={false}
          />
        )}
        {over && video.preview && !busy ? (
          // Shown once it plays: one that won't load leaves the still as it is.
          <video
            src={video.preview}
            muted
            loop
            playsInline
            autoPlay
            preload="auto"
            onPlaying={() => setPlays(true)}
            className={cn(
              'pointer-events-none absolute inset-0 h-full w-full object-cover',
              plays ? 'opacity-100' : 'opacity-0',
            )}
          />
        ) : null}
        {bringing ? (
          // Said on the tile, which is where the person is looking: a video can take most of a minute. How long it
          // is gives way, so the words fit a wide tile.
          <span
            className="absolute inset-0 flex flex-col items-center justify-center gap-0.5 bg-black/60 px-1 text-center text-white"
            aria-hidden
            data-testid="design-video-tile-bringing"
          >
            <Loader2 className="h-4 w-4 flex-none animate-spin" />
            <span className="text-[11px] font-medium leading-tight">{F.bringingTile}</span>
            <span className="text-[10px] leading-tight text-white/80">{F.bringingWait}</span>
          </span>
        ) : (
          <span className="absolute bottom-1 right-1 rounded-[4px] bg-black/70 px-1 text-[10.5px] font-medium tabular-nums text-white">
            {long}
          </span>
        )}
      </button>
      {bringing ? null : (
        // Beside the tile's own button, never in it: a click on the tile brings it in, this only shows it.
        <button
          type="button"
          aria-label={F.watch(video.title, long)}
          title={F.watchTip}
          onClick={(e) => onWatch(e.currentTarget)}
          className="absolute left-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/65 text-white hover:bg-black/85 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
          data-testid="design-video-watch"
        >
          <Play className="ml-px h-3 w-3" fill="currentColor" aria-hidden />
        </button>
      )}
      {video.title ? (
        <p className="mt-1 truncate text-[11px] leading-snug text-text-3">{video.title}</p>
      ) : null}
    </li>
  );
}

/**
 * A free video, larger, before it's added: the library's small copy playing without sound (a clip plays without its
 * own sound on a page too), how long it is and its shape, where it's from, and Add to page. Its still shows until it
 * plays, and in place of a copy that won't.
 */
function WatchVideo({
  video,
  busy,
  onAdd,
  onClose,
}: {
  video: StockVideoFound;
  /** Another is being brought in: this one waits. */
  busy: boolean;
  onAdd: () => void;
  onClose: () => void;
}) {
  const [wont, setWont] = useState(!video.preview);
  const { width, height } = video;
  const shape =
    width > height
      ? STOCK_VIDEO_SHAPE_NAMES.wide
      : height > width
        ? STOCK_VIDEO_SHAPE_NAMES.tall
        : null;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        title={video.title || F.watchUntitled}
        className="w-[min(720px,calc(100vw-32px))]"
        onOpenAutoFocus={(e) => {
          // Add to page takes Enter (there's no box to type in); while another comes in, the dialog itself has it.
          e.preventDefault();
          const box = e.currentTarget as HTMLElement | null;
          const add = box?.querySelector<HTMLButtonElement>(
            '[data-testid="design-video-add"]:not(:disabled)',
          );
          (add ?? box)?.focus();
        }}
      >
        <div className="mt-3 flex flex-col gap-3" data-testid="design-video-watching">
          <div
            className="relative mx-auto w-full overflow-hidden rounded-control bg-black"
            // As big as the dialog allows, kept to its own shape, and never taller than most of the screen.
            style={{
              aspectRatio: `${width} / ${height}`,
              maxWidth: `min(100%, calc(60vh * ${width} / ${height}))`,
            }}
          >
            <img
              src={video.still}
              alt=""
              referrerPolicy="no-referrer"
              className="absolute inset-0 h-full w-full object-contain"
              draggable={false}
            />
            {wont || !video.preview ? null : (
              <video
                src={video.preview}
                autoPlay
                muted
                loop
                playsInline
                controls
                onError={() => setWont(true)}
                className="absolute inset-0 h-full w-full object-contain"
                data-testid="design-video-big"
              />
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <p className="text-[12.5px] tabular-nums text-text-2">
              {secondsShown(video.seconds)}
              {shape ? ` · ${shape}` : ''}
            </p>
            <StockCredit kind="video" />
          </div>
          {wont ? (
            <p className="text-[12.5px] leading-snug text-text-2" role="status">
              {F.watchWont}
            </p>
          ) : null}
          {busy || !wont ? (
            <p className="text-[12.5px] leading-snug text-text-3">
              {busy ? F.watchBusy : F.watchHint}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={onClose}>
              {F.close}
            </Button>
            <Button size="sm" disabled={busy} onClick={onAdd} data-testid="design-video-add">
              {F.addToPage}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** What Free videos asks for: the words, and each choice beside them. */
interface VideoAsk {
  readonly query: string;
  readonly shape: StockVideoShape;
  /** One of Coverr's categories, by its id; '' for all of them. */
  readonly category: string;
  readonly sort: StockVideoSort;
  readonly aiMade: boolean;
}
const VIDEOS_AT_FIRST: VideoAsk = {
  query: '',
  shape: 'any',
  category: '',
  sort: 'popular',
  aiMade: true,
};

/**
 * Free videos: the ones picked most to start on, a search, and choices to narrow it: a shape, one of Coverr's
 * categories, an order, and whether videos made with AI are in it. A click brings one in as the design's own clip,
 * onto the page that's showing or into a frame that's picked.
 */
export function FreeVideos({
  workspaceId,
  start,
  bringing,
  onBring,
}: {
  workspaceId: string;
  /** The first answer (`useFreeStart`): what's listed before anything is looked for. */
  start: DesignVideosSearchOutput;
  /** The one being brought in now, by the library's id; null when none is. */
  bringing: string | null;
  /** Brings one in: answers why it wasn't, or null when it was (or another was still coming in). */
  onBring: (video: StockVideoFound) => Promise<string | null>;
}) {
  const [typed, setTyped] = useState('');
  /** The choices as they're set now: each change asks again, with the words last searched for. */
  const [how, setHow] = useState<VideoAsk>(VIDEOS_AT_FIRST);
  const [categories, setCategories] = useState<readonly StockCategory[]>([]);
  useEffect(() => {
    let on = true;
    void videoCategories(workspaceId).then((list) => on && setCategories(list));
    return () => {
      on = false;
    };
  }, [workspaceId]);
  /** Why the last one picked couldn't be brought in, said in the list until another is picked or searched for. */
  const [refused, setRefused] = useState<string | null>(null);
  /** The one being watched larger, before it's added. */
  const [watching, setWatching] = useState<StockVideoFound | null>(null);
  /** The play button it was opened from, which has the cursor again once it's closed. */
  const opener = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (watching || !opener.current) return;
    const button = opener.current;
    opener.current = null;
    // After the dialog's own hand-back, which leaves the cursor nowhere when it's gone at once. A tile that's
    // bringing it in has no play button any more: the cursor stays where the browser puts it.
    const later = window.setTimeout(() => button.isConnected && button.focus(), 0);
    return () => window.clearTimeout(later);
  }, [watching]);
  const here = useHere();
  const bring = (video: StockVideoFound) => {
    setRefused(null);
    void onBring(video).then((why) => here.current && setRefused(why));
  };
  const [asked, setAsked] = useState<VideoAsk & { page: number }>({ ...VIDEOS_AT_FIRST, page: 1 });
  const [videos, setVideos] = useState<readonly StockVideoFound[]>(start.videos);
  const [more, setMore] = useState(start.more);
  const [going, setGoing] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  /** Which search is the newest: an answer to an older one is dropped. */
  const newest = useRef(0);
  const box = useRef<HTMLInputElement>(null);
  useFocusOnOpen(box);

  const search = async (ask: VideoAsk, page: number) => {
    const mine = ++newest.current;
    setGoing(true);
    setWrong(null);
    setRefused(null);
    try {
      const { category, ...rest } = ask;
      const out = await searchVideos(workspaceId, {
        ...rest,
        ...(category ? { category } : {}),
        page,
      });
      if (newest.current !== mine) return;
      setVideos((was) => {
        if (page === 1) return out.videos;
        const have = new Set(was.map((v) => v.id));
        return [...was, ...out.videos.filter((v) => !have.has(v.id))];
      });
      setMore(out.more);
      setAsked({ ...ask, page });
    } catch (e) {
      if (newest.current !== mine) return;
      setWrong(stockRefusal(e, F.videosFailed));
    } finally {
      if (newest.current === mine) setGoing(false);
    }
  };

  /** A choice changed: it's kept, and asked for at once with the words last searched for. */
  const choose = (change: Partial<VideoAsk>) => {
    const next = { ...how, ...change };
    setHow(next);
    void search({ ...next, query: asked.query }, 1);
  };
  /** Anything but the words narrows what's found: said when nothing is. */
  const narrowed = asked.shape !== 'any' || asked.category !== '' || !asked.aiMade;

  return (
    <div className="flex flex-col gap-2.5" data-testid="design-free-videos">
      <form
        className="flex gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          if (!going) void search({ ...how, query: typed.trim() }, 1);
        }}
      >
        <input
          ref={box}
          type="search"
          aria-label={F.videosSearch}
          placeholder={F.videosHint}
          value={typed}
          maxLength={80}
          onChange={(e) => setTyped(e.target.value)}
          className={boxClass}
          data-testid="design-video-search"
        />
        <Button type="submit" size="sm" disabled={going} data-testid="design-video-go">
          {F.go}
        </Button>
      </form>
      <div className="flex flex-wrap gap-1" role="group" aria-label={F.shape}>
        {STOCK_VIDEO_SHAPES.map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={how.shape === s}
            disabled={going}
            onClick={() => choose({ shape: s })}
            className={chip(how.shape === s)}
            data-testid={`design-video-shape-${s}`}
          >
            {STOCK_VIDEO_SHAPE_NAMES[s]}
          </button>
        ))}
      </div>
      <div className="flex gap-1.5">
        {categories.length ? (
          <Choice
            label={F.category}
            value={how.category}
            disabled={going}
            onChange={(category) => choose({ category })}
            testId="design-video-category"
          >
            <option value="">{F.allCategories}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Choice>
        ) : null}
        <Choice
          label={F.sort}
          value={how.category ? 'popular' : how.sort}
          // A category's videos come in Coverr's own order: there's no other to pick there.
          disabled={going || how.category !== ''}
          onChange={(sort) => choose({ sort: sort as StockVideoSort })}
          testId="design-video-sort"
        >
          {STOCK_VIDEO_SORTS.map((o) => (
            <option key={o} value={o}>
              {STOCK_VIDEO_SORT_NAMES[o]}
            </option>
          ))}
        </Choice>
      </div>
      {how.category ? <Hint>{F.sortInCategory}</Hint> : null}
      <Checkbox
        label={F.noAi}
        checked={!how.aiMade}
        disabled={going}
        onChange={(e) => choose({ aiMade: !e.target.checked })}
        className="gap-2 text-[12.5px] text-text-2"
        data-testid="design-video-no-ai"
      />
      {wrong ? (
        <p className="text-[12.5px] leading-snug text-danger-text" role="alert">
          {wrong}
        </p>
      ) : going && !videos.length ? (
        <Hint>{F.going}</Hint>
      ) : videos.length === 0 ? (
        <Hint>
          {narrowed ? F.noneChosen(asked.query) : asked.query ? F.none(asked.query) : F.noneYet}
        </Hint>
      ) : null}
      {/* Said aloud; on screen the tile itself shows it, so the list doesn't jump under the pointer. */}
      <p className="sr-only" role="status" data-testid="design-video-bringing">
        {bringing ? F.bringingVideo : ''}
      </p>
      {refused ? (
        <p
          className="text-[12.5px] leading-snug text-danger-text"
          role="alert"
          data-testid="design-video-refused"
        >
          {refused}
        </p>
      ) : null}
      {videos.length ? (
        <ul className="columns-2 gap-2" data-testid="design-videos">
          {videos.map((v) => (
            <VideoTile
              key={v.id}
              video={v}
              busy={bringing !== null}
              bringing={bringing === v.id}
              onBring={() => bring(v)}
              onWatch={(button) => {
                opener.current = button;
                setWatching(v);
              }}
            />
          ))}
        </ul>
      ) : null}
      {more ? (
        <Button
          variant="secondary"
          size="sm"
          loading={going}
          disabled={going}
          onClick={() => void search(asked, asked.page + 1)}
          data-testid="design-video-more"
        >
          {F.more}
        </Button>
      ) : null}
      <From words={F.videosFrom} says={F.free} />
      {watching ? (
        <WatchVideo
          video={watching}
          busy={bringing !== null}
          onAdd={() => {
            setWatching(null);
            bring(watching);
          }}
          onClose={() => setWatching(null)}
        />
      ) : null}
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ free music

/** Free music, as Music on the left offers it. */
export interface FreeMusic {
  readonly workspaceId: string;
  /** Brings a song in as the design's sound, in place of any it has. Answers why it didn't, or null when it did. */
  use(song: StockSongFound): Promise<string | null>;
}

/** What Free music asks for: the words, and each choice beside them, in Coverr's own words ('' for any). */
interface SongAsk {
  readonly query: string;
  readonly genre: string;
  readonly instrument: string;
  readonly sort: StockSongSort;
}
const SONGS_AT_FIRST: SongAsk = { query: '', genre: '', instrument: '', sort: 'popular' };
/** How many songs' kinds and instruments are kept to offer as choices. */
const SONGS_HEARD_OF_MOST = 240;

/** The choices to offer: the songs' own words, the most common first, and the one picked even when it's not among them. */
const offered = (words: readonly string[], picked: string): readonly string[] =>
  picked && !words.includes(picked) ? [picked, ...words] : words;

/**
 * Free music: the songs picked most to start on, a search, and choices to narrow it: a kind of music, an instrument
 * (each from the songs listed so far, since Coverr has no list of its own) and an order. A song is listened to from
 * the library before it's picked, and Use brings it in as the design's sound. It's there only while its list is the one showing, so it starts
 * afresh each time and stops playing as it's left.
 */
export function FreeSongs({
  free,
  onUsed,
}: {
  free: FreeMusic;
  /** A song was brought in: it's the design's sound now. */
  onUsed: () => void;
}) {
  const { workspaceId } = free;
  const [typed, setTyped] = useState('');
  /** The choices as they're set now: each change asks again, with the words last searched for. */
  const [how, setHow] = useState<SongAsk>(SONGS_AT_FIRST);
  const [asked, setAsked] = useState<(SongAsk & { page: number }) | null>(null);
  const [songs, setSongs] = useState<readonly StockSongFound[]>([]);
  /** Every song listed since the list opened: what the kinds of music and instruments to choose from come from. */
  const [heardOf, setHeardOf] = useState<readonly StockSongFound[]>([]);
  const genres = useMemo(
    () => offered(stockSongWords(heardOf, 'genres'), how.genre),
    [heardOf, how.genre],
  );
  const instruments = useMemo(
    () => offered(stockSongWords(heardOf, 'instruments'), how.instrument),
    [heardOf, how.instrument],
  );
  const [more, setMore] = useState(false);
  const [going, setGoing] = useState(true);
  const [wrong, setWrong] = useState<string | null>(null);
  /** The song that's playing, and one that wouldn't. */
  const [heard, setHeard] = useState<StockSongFound | null>(null);
  const [silent, setSilent] = useState<StockSongFound | null>(null);
  /** The song being brought in, by the library's id: no other can be started until it's here. */
  const [using, setUsing] = useState<string | null>(null);
  /** Why the last one picked couldn't be brought in, said in the list until another is picked or searched for. */
  const [refused, setRefused] = useState<string | null>(null);
  const here = useHere();
  const newest = useRef(0);
  const box = useRef<HTMLInputElement>(null);
  useFocusOnOpen(box);

  const search = useCallback(
    async (ask: SongAsk, page: number) => {
      const mine = ++newest.current;
      setGoing(true);
      setWrong(null);
      setRefused(null);
      try {
        const out = await searchMusic(workspaceId, { ...ask, page });
        if (newest.current !== mine) return;
        setSongs((was) => {
          if (page === 1) return out.songs;
          const have = new Set(was.map((s) => s.id));
          return [...was, ...out.songs.filter((s) => !have.has(s.id))];
        });
        setHeardOf((was) => {
          const have = new Set(was.map((s) => s.id));
          return [...was, ...out.songs.filter((s) => !have.has(s.id))].slice(-SONGS_HEARD_OF_MOST);
        });
        setMore(out.more);
        setAsked({ ...ask, page });
      } catch (e) {
        if (newest.current !== mine) return;
        setWrong(stockRefusal(e, F.musicFailed));
      } finally {
        if (newest.current === mine) setGoing(false);
      }
    },
    [workspaceId],
  );
  // The ones picked most, to start on.
  useEffect(() => {
    void search(SONGS_AT_FIRST, 1);
  }, [search]);

  const busy = using !== null;
  /** A choice changed: it's kept, and asked for at once with the words last searched for. */
  const choose = (change: Partial<SongAsk>) => {
    const next = { ...how, ...change };
    setHow(next);
    void search({ ...next, query: asked?.query ?? '' }, 1);
  };
  const narrowed = !!asked && (asked.genre !== '' || asked.instrument !== '');
  return (
    <div className="flex flex-col gap-2.5" data-testid="design-free-songs">
      <form
        className="flex gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          if (!going && !busy) void search({ ...how, query: typed.trim() }, 1);
        }}
      >
        <input
          ref={box}
          type="search"
          aria-label={F.musicSearch}
          placeholder={F.musicHint}
          value={typed}
          maxLength={80}
          onChange={(e) => setTyped(e.target.value)}
          className={boxClass}
          data-testid="design-music-search"
        />
        <Button type="submit" size="sm" disabled={going || busy} data-testid="design-music-go">
          {F.go}
        </Button>
      </form>
      <div className="flex gap-1.5">
        <Choice
          label={F.genre}
          value={how.genre}
          disabled={going || busy}
          onChange={(genre) => choose({ genre })}
          testId="design-music-genre"
        >
          <option value="">{F.anyGenre}</option>
          {genres.map((g) => (
            <option key={g} value={g}>
              {g}
            </option>
          ))}
        </Choice>
        <Choice
          label={F.instrument}
          value={how.instrument}
          disabled={going || busy}
          onChange={(instrument) => choose({ instrument })}
          testId="design-music-instrument"
        >
          <option value="">{F.anyInstrument}</option>
          {instruments.map((i) => (
            <option key={i} value={i}>
              {i}
            </option>
          ))}
        </Choice>
      </div>
      <Choice
        label={F.sort}
        value={how.sort}
        disabled={going || busy}
        onChange={(sort) => choose({ sort: sort as StockSongSort })}
        testId="design-music-sort"
      >
        {STOCK_SONG_SORTS.map((o) => (
          <option key={o} value={o}>
            {STOCK_SONG_SORT_NAMES[o]}
          </option>
        ))}
      </Choice>
      {wrong ? (
        <p className="text-[12.5px] leading-snug text-danger-text" role="alert">
          {wrong}
        </p>
      ) : going && !songs.length ? (
        <Hint>{F.going}</Hint>
      ) : songs.length === 0 ? (
        <Hint>
          {narrowed
            ? F.noneChosen(asked?.query ?? '')
            : asked?.query
              ? F.none(asked.query)
              : F.noneYet}
        </Hint>
      ) : null}
      {silent ? (
        <p
          className="text-[12.5px] leading-snug text-text-2"
          role="status"
          data-testid="design-song-silent"
        >
          {F.wontPlay(silent.name)}
        </p>
      ) : null}
      {/* Said aloud; on screen the song's own button shows it, so the list doesn't jump under the pointer. */}
      <p className="sr-only" role="status" data-testid="design-song-bringing">
        {busy ? F.bringingSong : ''}
      </p>
      {refused ? (
        <p
          className="text-[12.5px] leading-snug text-danger-text"
          role="alert"
          data-testid="design-song-refused"
        >
          {refused}
        </p>
      ) : null}
      {heard?.listen ? (
        // There only while it plays: taking it away stops it.
        <audio
          key={heard.id}
          src={heard.listen}
          autoPlay
          onEnded={() => setHeard(null)}
          onError={() => {
            setSilent(heard);
            setHeard(null);
          }}
          className="hidden"
        />
      ) : null}
      {songs.length ? (
        <ul className="flex flex-col gap-1.5" data-testid="design-songs">
          {songs.map((song) => {
            const on = heard?.id === song.id;
            // How long it is comes last in what's said of it, and is kept on one line where the rest wraps.
            const long = secondsShown(song.seconds);
            const says = stockSongSays(song, long);
            return (
              <li
                key={song.id}
                className={cn(
                  'flex items-center gap-2 rounded-control border border-border-strong bg-card px-2 py-1.5',
                  // The others wait their turn while one is brought in.
                  busy && using !== song.id && 'opacity-60',
                )}
                data-testid="design-song"
              >
                <button
                  type="button"
                  aria-label={on ? F.stop(song.name) : F.listen(song.name)}
                  title={song.listen ? undefined : F.cantListen}
                  aria-pressed={on}
                  disabled={!song.listen || busy}
                  onClick={() => {
                    setSilent(null);
                    setHeard(on ? null : song);
                  }}
                  className={cn(
                    'flex h-7 w-7 flex-none items-center justify-center rounded-full border focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring disabled:opacity-50',
                    on
                      ? 'border-accent bg-accent-soft text-accent-text'
                      : 'border-border-strong text-text-2 hover:bg-card-2 hover:text-text',
                  )}
                  data-testid="design-song-listen"
                >
                  {on ? (
                    <Square className="h-2.5 w-2.5" fill="currentColor" aria-hidden />
                  ) : (
                    <Play className="h-3 w-3" fill="currentColor" aria-hidden />
                  )}
                </button>
                {/* A narrow list: the name on one line, and what it's like on up to two. All of it is its title. */}
                <span className="min-w-0 flex-1" title={`${song.name}: ${says}`}>
                  <span className="block truncate text-[12.5px] font-medium text-text">
                    {song.name}
                  </span>
                  {using === song.id ? (
                    // In place of what it's like, which is where the person is looking, while it comes in.
                    <span
                      className="line-clamp-2 text-[11.5px] leading-snug text-text-2"
                      aria-hidden
                      data-testid="design-song-bringing-here"
                    >
                      {F.bringingSongWait}
                    </span>
                  ) : (
                    <span className="line-clamp-2 text-[11.5px] leading-snug text-text-3">
                      {says.slice(0, says.length - long.length)}
                      <span className="whitespace-nowrap">{long}</span>
                    </span>
                  )}
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  aria-label={F.useSays(song.name)}
                  loading={using === song.id}
                  disabled={busy}
                  onClick={() => {
                    setHeard(null);
                    setRefused(null);
                    setUsing(song.id);
                    void free
                      .use(song)
                      .then((why) => {
                        if (why === null) onUsed();
                        else if (here.current) setRefused(why);
                      })
                      .finally(() => here.current && setUsing(null));
                  }}
                  className="flex-none px-2"
                  data-testid="design-song-use"
                >
                  {F.use}
                </Button>
              </li>
            );
          })}
        </ul>
      ) : null}
      {more && asked ? (
        <Button
          variant="secondary"
          size="sm"
          loading={going}
          disabled={going || busy}
          onClick={() => void search(asked, asked.page + 1)}
          data-testid="design-music-more"
        >
          {F.more}
        </Button>
      ) : null}
      <From words={F.musicFrom} says={F.free} />
    </div>
  );
}
