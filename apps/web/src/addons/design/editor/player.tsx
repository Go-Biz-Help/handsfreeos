'use client';
/**
 * A design playing (docs/designstudio.md, "Motion"): laid over the page being worked on, in the same place and at the
 * same size, so pressing Play looks like the page itself coming to life. It plays from the page that's showing to the
 * last. A look at one change (`span`) plays only those seconds, and then it's over. Esc, Stop, or a click beside the
 * bar ends it; the space bar pauses.
 *
 * Every frame is the stage's (./stage.ts, `drawFilm`): the same drawing a file is made from, put where core's sums
 * say each thing is at that moment. What plays is the design as it was when Play was pressed.
 */
import type { DesignDoc } from '@hfos/core/addons/design/doc';
import { secondsShown } from '@hfos/core/addons/design/film';
import type { PageSize } from '@hfos/core/addons/design/layout';
import { DESIGN_WORDS } from '@hfos/core/addons/design/words';
import { Pause, Play, RotateCcw, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { srcOf } from './src';
import { drawFilm, type DrawnFilm } from './stage';

const M = DESIGN_WORDS.editor.motion;

/** What to play. */
export interface Playing {
  /** The page it starts on, counted from 0. */
  readonly from: number;
  /** That page alone. */
  readonly only?: boolean;
  /** A look at one change: only these seconds of it, and then it's over. */
  readonly span?: readonly [from: number, to: number];
}

/** The longest gap between two frames that's played as it was: a tab that was away picks up where it left off. */
const GAP_MOST = 0.1;

export function FilmPlayer({
  doc,
  page,
  place,
  playing,
  onDone,
}: {
  doc: DesignDoc;
  /** The size of the page it starts on: the frame everything plays in. */
  page: PageSize;
  /** Where that page is on screen, inside the page's holder, and the zoom. */
  place: { readonly left: number; readonly top: number; readonly zoom: number };
  playing: Playing;
  onDone: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const film = useRef<DrawnFilm | null>(null);
  /** How far in it is, in the film's seconds: kept here for every frame, and said to the bar ten times a second. */
  const now = useRef(playing.span?.[0] ?? 0);
  const [ready, setReady] = useState(false);
  const [paused, setPaused] = useState(false);
  const [ended, setEnded] = useState(false);
  const [at, setAt] = useState(now.current);
  const [length, setLength] = useState(0);
  const done = useRef(onDone);
  done.current = onDone;
  const first = useRef({ doc, page, zoom: place.zoom, playing });

  // Made once: what plays is the design as it was when Play was pressed.
  useEffect(() => {
    let on = true;
    const { doc: d, page: frame, zoom, playing: what } = first.current;
    // As sharp as the screen shows it, and no sharper than a screen can.
    const scale = zoom * Math.min(2, window.devicePixelRatio || 1);
    drawFilm(d, frame, srcOf, {
      scale,
      from: what.from,
      ...(what.only ? { only: true } : {}),
    })
      .then((made) => {
        if (!on) {
          made.destroy();
          return;
        }
        film.current = made;
        const el = canvas.current;
        if (el) {
          el.width = made.width;
          el.height = made.height;
        }
        setLength(made.film.seconds);
        setReady(true);
      })
      .catch(() => {
        if (!on) return;
        toast.error(M.failed);
        done.current();
      });
    return () => {
      on = false;
      film.current?.destroy();
      film.current = null;
    };
  }, []);

  const span = playing.span;
  const end = Math.min(length, span?.[1] ?? length);

  useEffect(() => {
    const made = film.current;
    const pen = canvas.current?.getContext('2d');
    if (!ready || !made || !pen) return;
    made.drawAt(now.current, pen);
    if (paused || ended) return;
    let frame = 0;
    let last = performance.now();
    let said = last;
    const tick = (time: number) => {
      now.current = Math.min(end, now.current + Math.min(GAP_MOST, (time - last) / 1000));
      last = time;
      made.drawAt(now.current, pen);
      if (now.current >= end) {
        setAt(now.current);
        // A look at one change closes itself; the whole thing stops on its last moment.
        if (span) done.current();
        else setEnded(true);
        return;
      }
      if (time - said > 100) {
        said = time;
        setAt(now.current);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [ready, paused, ended, end, span]);

  const toggle = useCallback(() => {
    // At its end, however it got there, Play starts it again from the beginning.
    if (ended || now.current >= end) {
      now.current = 0;
      setAt(0);
      setEnded(false);
      setPaused(false);
    } else setPaused((was) => !was);
  }, [ended, end]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        done.current();
      } else if (e.key === ' ' && !span && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        toggle();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [span, toggle]);

  // The whole design playing takes the keys; a look at one change leaves them where the change was made.
  const whole = useRef<HTMLDivElement>(null);
  const look = !!span;
  useEffect(() => {
    if (!look) whole.current?.focus();
  }, [look]);

  const atEnd = ended || (paused && at >= end);
  const Icon = atEnd ? RotateCcw : paused ? Play : Pause;
  const say = atEnd ? M.again : paused ? M.resume : M.pause;
  const button =
    'flex h-8 w-8 flex-none items-center justify-center rounded-full hover:bg-white/15 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring';
  return (
    <div
      ref={whole}
      tabIndex={-1}
      role="group"
      aria-label={M.player}
      aria-busy={!ready}
      onClick={() => onDone()}
      className={cn('absolute inset-0 z-10 focus:outline-none', ready && 'bg-card-2')}
      data-testid="design-player"
      data-state={!ready ? 'getting' : ended ? 'ended' : paused ? 'paused' : 'playing'}
    >
      <canvas
        ref={canvas}
        className={cn('absolute shadow-2', !ready && 'invisible')}
        style={{
          left: place.left,
          top: place.top,
          width: page.width * place.zoom,
          height: page.height * place.zoom,
        }}
        data-testid="design-player-page"
      />
      {ready && !span ? (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute bottom-3 left-1/2 flex w-[min(440px,calc(100%-24px))] -translate-x-1/2 items-center gap-2 rounded-full bg-toast-bg py-1 pl-1 pr-1 text-toast-text shadow-2"
          data-testid="design-player-bar"
        >
          <button
            type="button"
            aria-label={say}
            title={say}
            onClick={toggle}
            className={button}
            data-testid="design-player-toggle"
          >
            <Icon className="h-4 w-4" aria-hidden />
          </button>
          <input
            type="range"
            aria-label={M.upTo}
            min={0}
            max={length}
            step={0.01}
            value={Math.min(at, length)}
            onChange={(e) => {
              const to = Number(e.target.value);
              now.current = to;
              setAt(to);
              setEnded(false);
              const pen = canvas.current?.getContext('2d');
              if (pen) film.current?.drawAt(to, pen);
            }}
            className="h-1 min-w-0 flex-1 cursor-pointer accent-white"
            data-testid="design-player-scrub"
          />
          <span
            className="flex-none text-[12.5px] tabular-nums"
            aria-live="off"
            data-testid="design-player-time"
          >
            {M.time(secondsShown(Math.floor(at * 10) / 10), secondsShown(length))}
          </span>
          <button
            type="button"
            aria-label={M.stop}
            title={M.stop}
            onClick={() => onDone()}
            className={button}
            data-testid="design-player-stop"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>
      ) : null}
    </div>
  );
}
