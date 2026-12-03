'use client';
/**
 * Free videos and music in the editor (docs/designstudio.md, "Free videos and music"): the search in Videos → Free
 * videos, and Find free music under Motion → Sound. The library is asked by the worker, never from here (its key
 * stays there), when Search is pressed and never with each letter: the library allows only so many searches an hour.
 *
 * One a person picks is brought in by the worker as the design's own copy (`design.stock.keep`), and lands the way a
 * clip or a sound from their own computer does. A still and a sample are shown from the library's own addresses,
 * which is all a browser ever asks the library for.
 *
 * Offered only where it's set up (`useFreeStart`, asked once), and only to people who may add files to a record.
 */
import { secondsShown } from '@hfos/core/addons/design/film';
import {
  STOCK_MEDIA,
  STOCK_MEDIA_HREF,
  STOCK_VIDEO_SHAPE_NAMES,
  STOCK_VIDEO_SHAPES,
  stockSongCredit,
  stockSongSays,
  stockVideoCredit,
  type DesignMusicSearchOutput,
  type DesignStockKeepOutput,
  type DesignVideosSearchOutput,
  type StockKind,
  type StockSongFound,
  type StockVideoFound,
  type StockVideoShape,
} from '@hfos/core/addons/design/stock';
import { DESIGN_WORDS } from '@hfos/core/addons/design/words';
import { Loader2, Music, Play, Square, Video } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { ApiError, errorMessage } from '@/lib/api/client';
import { workerPost } from '@/lib/api/worker';
import { useFocusOnOpen } from '@/lib/focus-on-open';
import { cn } from '@/lib/utils';

const F = DESIGN_WORDS.editor.stock;

// ------------------------------------------------------------------------------------------------ asking the worker

export const searchVideos = (
  workspaceId: string,
  query: string,
  shape: StockVideoShape,
  page: number,
): Promise<DesignVideosSearchOutput> =>
  workerPost<DesignVideosSearchOutput>('/v1/addons/design/actions/design.videos.search', {
    workspaceId,
    input: { query, shape, page },
  });

export const searchMusic = (
  workspaceId: string,
  query: string,
  page: number,
): Promise<DesignMusicSearchOutput> =>
  workerPost<DesignMusicSearchOutput>('/v1/addons/design/actions/design.music.search', {
    workspaceId,
    input: { query, page },
  });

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

/** The first answer for each business, asked once for as long as the page is open. */
const starts = new Map<string, Promise<DesignVideosSearchOutput>>();

function freeStart(workspaceId: string): Promise<DesignVideosSearchOutput> {
  let got = starts.get(workspaceId);
  if (!got) {
    got = searchVideos(workspaceId, '', 'any', 1).catch((e: unknown) => {
      // Set up, but the library is busy or away just now: still offered, with nothing listed until a search works.
      if (e instanceof ApiError && (e.rule === 'stock_busy' || e.rule === 'stock_failed'))
        return { on: true, videos: [], more: false };
      throw e;
    });
    starts.set(workspaceId, got);
    // One that couldn't be asked at all is asked again the next time.
    got.catch(() => starts.delete(workspaceId));
  }
  return got;
}

/**
 * Whether free videos and music are set up here, and the videos picked most, which Free videos starts on: one ask,
 * with nothing to look for. Null until it's answered, and for good where it can't be asked.
 */
export function useFreeStart(workspaceId: string): DesignVideosSearchOutput | null {
  const [start, setStart] = useState<DesignVideosSearchOutput | null>(null);
  useEffect(() => {
    let on = true;
    freeStart(workspaceId).then(
      (out) => on && setStart(out),
      () => undefined,
    );
    return () => {
      on = false;
    };
  }, [workspaceId]);
  return start;
}

// ------------------------------------------------------------------------------------------------ small pieces

const Hint = ({ children }: { children: ReactNode }) => (
  <p className="text-[12.5px] leading-snug text-text-3">{children}</p>
);
const link = 'underline decoration-border-strong underline-offset-2 hover:text-text';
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
}: {
  video: StockVideoFound;
  /** One is being brought in: no other can be started. */
  busy: boolean;
  /** This is the one. */
  bringing: boolean;
  onBring: () => void;
}) {
  const [stillGone, setStillGone] = useState(false);
  const [over, setOver] = useState(false);
  const [plays, setPlays] = useState(false);
  const long = secondsShown(video.seconds);
  return (
    <li className="mb-2 break-inside-avoid">
      <button
        type="button"
        aria-label={F.addVideo(video.title, long)}
        title={video.title || undefined}
        disabled={busy}
        onClick={onBring}
        onPointerEnter={() => setOver(true)}
        onPointerLeave={() => {
          setOver(false);
          setPlays(false);
        }}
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
        <span className="absolute bottom-1 right-1 rounded-[4px] bg-black/70 px-1 text-[10.5px] font-medium tabular-nums text-white">
          {long}
        </span>
        {bringing ? (
          <span className="absolute inset-0 flex items-center justify-center bg-black/45">
            <Loader2 className="h-5 w-5 animate-spin text-white" aria-hidden />
          </span>
        ) : null}
      </button>
      {video.title ? (
        <p className="mt-1 truncate text-[11px] leading-snug text-text-3">{video.title}</p>
      ) : null}
    </li>
  );
}

/**
 * Free videos: the ones picked most to start on, and a search. A click brings one in as the design's own clip, onto
 * the page that's showing or into a frame that's picked.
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
  onBring: (video: StockVideoFound) => void;
}) {
  const [typed, setTyped] = useState('');
  const [shape, setShape] = useState<StockVideoShape>('any');
  const [asked, setAsked] = useState<{ query: string; shape: StockVideoShape; page: number }>({
    query: '',
    shape: 'any',
    page: 1,
  });
  const [videos, setVideos] = useState<readonly StockVideoFound[]>(start.videos);
  const [more, setMore] = useState(start.more);
  const [going, setGoing] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  /** Which search is the newest: an answer to an older one is dropped. */
  const newest = useRef(0);
  const box = useRef<HTMLInputElement>(null);
  useFocusOnOpen(box);

  const search = async (query: string, of: StockVideoShape, page: number) => {
    const mine = ++newest.current;
    setGoing(true);
    setWrong(null);
    try {
      const out = await searchVideos(workspaceId, query, of, page);
      if (newest.current !== mine) return;
      setVideos((was) => {
        if (page === 1) return out.videos;
        const have = new Set(was.map((v) => v.id));
        return [...was, ...out.videos.filter((v) => !have.has(v.id))];
      });
      setMore(out.more);
      setAsked({ query, shape: of, page });
    } catch (e) {
      if (newest.current !== mine) return;
      setWrong(stockRefusal(e, F.videosFailed));
    } finally {
      if (newest.current === mine) setGoing(false);
    }
  };

  return (
    <div className="flex flex-col gap-2.5" data-testid="design-free-videos">
      <form
        className="flex gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          if (!going) void search(typed.trim(), shape, 1);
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
            aria-pressed={shape === s}
            disabled={going}
            onClick={() => {
              setShape(s);
              void search(asked.query, s, 1);
            }}
            className={chip(shape === s)}
            data-testid={`design-video-shape-${s}`}
          >
            {STOCK_VIDEO_SHAPE_NAMES[s]}
          </button>
        ))}
      </div>
      {wrong ? (
        <p className="text-[12.5px] leading-snug text-danger-text" role="alert">
          {wrong}
        </p>
      ) : going && !videos.length ? (
        <Hint>{F.going}</Hint>
      ) : videos.length === 0 ? (
        <Hint>{asked.query ? F.none(asked.query) : F.noneYet}</Hint>
      ) : null}
      {/* Said aloud; on screen the tile itself shows it, so the list doesn't jump under the pointer. */}
      <p className="sr-only" role="status" data-testid="design-video-bringing">
        {bringing ? F.bringingVideo : ''}
      </p>
      {videos.length ? (
        <ul className="columns-2 gap-2" data-testid="design-videos">
          {videos.map((v) => (
            <VideoTile
              key={v.id}
              video={v}
              busy={bringing !== null}
              bringing={bringing === v.id}
              onBring={() => onBring(v)}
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
          onClick={() => void search(asked.query, asked.shape, asked.page + 1)}
          data-testid="design-video-more"
        >
          {F.more}
        </Button>
      ) : null}
      <From words={F.videosFrom} says={F.free} />
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ free music

/** Free music, as Motion → Sound offers it. */
export interface FreeMusic {
  readonly workspaceId: string;
  /** Brings a song in as the design's sound, in place of any it has. Answers whether it did. */
  use(song: StockSongFound): Promise<boolean>;
}

/**
 * Find free music: a button, where free music is set up, and the window it opens. A song is listened to from the
 * library before it's picked, and Use this song brings it in as the design's sound.
 */
export function FindFreeMusic({ free, disabled }: { free: FreeMusic; disabled?: boolean }) {
  const start = useFreeStart(free.workspaceId);
  const [open, setOpen] = useState(false);
  /** The song being brought in, by the library's id: the window stays until it's here. */
  const [using, setUsing] = useState<string | null>(null);
  if (!start?.on) return null;
  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        disabled={disabled}
        onClick={() => setOpen(true)}
        data-testid="design-free-music"
      >
        <Music className="h-3.5 w-3.5" aria-hidden />
        {F.music}
      </Button>
      <Dialog open={open} onOpenChange={(o) => (using ? undefined : setOpen(o))}>
        <DialogContent
          title={F.musicTitle}
          description={F.musicSays}
          className="w-[min(560px,calc(100vw-32px))]"
        >
          <FreeSongs
            workspaceId={free.workspaceId}
            using={using}
            onUse={(song) => {
              setUsing(song.id);
              void free
                .use(song)
                .then((used) => used && setOpen(false))
                .finally(() => setUsing(null));
            }}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}

/** The window's own part: there only while it's open, so it starts afresh each time and stops playing as it shuts. */
function FreeSongs({
  workspaceId,
  using,
  onUse,
}: {
  workspaceId: string;
  using: string | null;
  onUse: (song: StockSongFound) => void;
}) {
  const [typed, setTyped] = useState('');
  const [asked, setAsked] = useState<{ query: string; page: number } | null>(null);
  const [songs, setSongs] = useState<readonly StockSongFound[]>([]);
  const [more, setMore] = useState(false);
  const [going, setGoing] = useState(true);
  const [wrong, setWrong] = useState<string | null>(null);
  /** The song that's playing, and one that wouldn't. */
  const [heard, setHeard] = useState<StockSongFound | null>(null);
  const [silent, setSilent] = useState<StockSongFound | null>(null);
  const newest = useRef(0);

  const search = useCallback(
    async (query: string, page: number) => {
      const mine = ++newest.current;
      setGoing(true);
      setWrong(null);
      try {
        const out = await searchMusic(workspaceId, query, page);
        if (newest.current !== mine) return;
        setSongs((was) => {
          if (page === 1) return out.songs;
          const have = new Set(was.map((s) => s.id));
          return [...was, ...out.songs.filter((s) => !have.has(s.id))];
        });
        setMore(out.more);
        setAsked({ query, page });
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
    void search('', 1);
  }, [search]);

  const busy = using !== null;
  return (
    <div className="mt-4 flex flex-col gap-3" data-testid="design-free-songs">
      <form
        className="flex gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          if (!going && !busy) void search(typed.trim(), 1);
        }}
      >
        <input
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
      {wrong ? (
        <p className="text-[12.5px] leading-snug text-danger-text" role="alert">
          {wrong}
        </p>
      ) : going && !songs.length ? (
        <Hint>{F.going}</Hint>
      ) : songs.length === 0 ? (
        <Hint>{asked?.query ? F.none(asked.query) : F.noneYet}</Hint>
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
        <ul
          className="flex max-h-[min(46vh,380px)] flex-col gap-1.5 overflow-y-auto pr-1"
          data-testid="design-songs"
        >
          {songs.map((song) => {
            const on = heard?.id === song.id;
            return (
              <li
                key={song.id}
                className="flex items-center gap-2.5 rounded-control border border-border-strong bg-card px-2.5 py-2"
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
                    'flex h-8 w-8 flex-none items-center justify-center rounded-full border focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring disabled:opacity-50',
                    on
                      ? 'border-accent bg-accent-soft text-accent-text'
                      : 'border-border-strong text-text-2 hover:bg-card-2 hover:text-text',
                  )}
                  data-testid="design-song-listen"
                >
                  {on ? (
                    <Square className="h-3 w-3" fill="currentColor" aria-hidden />
                  ) : (
                    <Play className="h-3.5 w-3.5" fill="currentColor" aria-hidden />
                  )}
                </button>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium text-text">
                    {song.name}
                  </span>
                  <span className="block truncate text-[12px] text-text-3">
                    {stockSongSays(song, secondsShown(song.seconds))}
                  </span>
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  aria-label={F.useSays(song.name)}
                  loading={using === song.id}
                  disabled={busy}
                  onClick={() => {
                    setHeard(null);
                    onUse(song);
                  }}
                  data-testid="design-song-use"
                >
                  {using === song.id ? F.bringingSong : F.use}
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
          onClick={() => void search(asked.query, asked.page + 1)}
          className="self-start"
          data-testid="design-music-more"
        >
          {F.more}
        </Button>
      ) : null}
      <From words={F.musicFrom} />
    </div>
  );
}
