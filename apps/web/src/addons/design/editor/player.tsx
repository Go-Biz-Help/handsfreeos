'use client';
/**
 * A design playing (docs/designstudio.md, "Motion"): laid over the page being worked on, in the same place and at the
 * same size, so pressing Play looks like the page itself coming to life. It plays from the page that's showing to the
 * last. A look at one change (`span`) plays only those seconds, and then it's over. Esc, Stop, or a click beside the
 * bar ends it; the space bar pauses.
 *
 * Every frame is the stage's (./stage.ts, `drawFilm`): the same drawing a file is made from, put where core's sums
 * say each thing is at that moment. What plays is the design as it was when Play was pressed.
 *
 * A design's sound (docs/designstudio.md, "Sound") plays along. The pictures keep the time: the sound is put where
 * core says it is at each moment, as loud as core says, so it stops, starts again and fades as a video's does. A look
 * at one change plays without it.
 *
 * A video clip on a page (docs/designstudio.md, "Video clips") plays along the same way: its own player, with no
 * sound, is put where core says the clip is at each moment (./clip.ts, `ClipPlayers`), and drawn where its still was.
 *
 * The timeline (docs/designstudio.md, "The timeline") follows it and leads it through a clock they share
 * (./clock.ts): this says where it is at every picture, and goes to any moment it's asked to, held there.
 */
import type { DesignDoc } from '@hfos/core/addons/design/doc';
import { secondsShown } from '@hfos/core/addons/design/film';
import type { PageSize } from '@hfos/core/addons/design/layout';
import { soundAt, type DesignSound } from '@hfos/core/addons/design/sound';
import { DESIGN_WORDS } from '@hfos/core/addons/design/words';
import { Pause, Play, RotateCcw, Volume2, VolumeX, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { ClipPlayers, clipThingsOf } from './clip';
import type { PlayClock } from './clock';
import { soundAddress, type SoundSrc } from './sound';
import { srcOf } from './src';
import { drawFilm, type DrawnFilm } from './stage';

const M = DESIGN_WORDS.editor.motion;
const S = DESIGN_WORDS.editor.sound;
const C = DESIGN_WORDS.editor.clip;

/** What to play. */
export interface Playing {
  /** The page it starts on, counted from 0. */
  readonly from: number;
  /** That page alone. */
  readonly only?: boolean;
  /** A look at one change: only these seconds of it, and then it's over. */
  readonly span?: readonly [from: number, to: number];
  /** The moment it opens at, in seconds from the start of what it plays, when that isn't the start. */
  readonly at?: number;
  /** It opens held at that moment, for a look at it, and plays once Play is pressed. */
  readonly held?: boolean;
}

/** The design's sound, to play under it: how it's played, where its bytes are, and how far into the design this starts. */
export interface PlayingSound {
  readonly sound: DesignSound;
  readonly src: SoundSrc;
  readonly before: number;
}

/** The longest gap between two frames that's played as it was: a tab that was away picks up where it left off. */
const GAP_MOST = 0.1;
/** How far the sound may be from where the pictures are before it's put back, in seconds. */
const DRIFT_MOST = 0.3;
/** How long the pictures wait for the sound to be ready, in milliseconds: after that they play without it. */
const SOUND_WAIT = 4000;
/** How long a place the sound was put is left to take before it's put there again, in milliseconds. */
const PUT_WAIT = 500;

export function FilmPlayer({
  doc,
  page,
  place,
  playing,
  sound,
  clock,
  onDone,
}: {
  doc: DesignDoc;
  /** The size of the page it starts on: the frame everything plays in. */
  page: PageSize;
  /** Where that page is on screen, inside the page's holder, and the zoom. */
  place: { readonly left: number; readonly top: number; readonly zoom: number };
  playing: Playing;
  /** The design's sound, when it has one that can be got. */
  sound?: PlayingSound | null;
  /** Where it is, said at every picture, and how it's taken to a moment. */
  clock?: PlayClock | undefined;
  onDone: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const film = useRef<DrawnFilm | null>(null);
  /** The design's video clips, each with a player of its own, put where the pictures are at every one drawn. */
  const clips = useRef<ClipPlayers | null>(null);
  /** How far in it is, in the film's seconds: kept here for every frame, and said to the bar ten times a second. */
  const now = useRef(playing.span?.[0] ?? playing.at ?? 0);
  const [ready, setReady] = useState(false);
  const [paused, setPaused] = useState(!!playing.held);
  const [ended, setEnded] = useState(false);
  const [at, setAt] = useState(now.current);
  const [length, setLength] = useState(0);
  const done = useRef(onDone);
  done.current = onDone;
  const first = useRef({ doc, page, zoom: place.zoom, playing });
  // Like the drawing, the sound is as it was when Play was pressed. A look at one change is seen, not heard.
  const [under] = useState<PlayingSound | null>(() => (playing.span ? null : (sound ?? null)));
  /** The sound's own player. The pictures keep the time, and it's put where they are (`hear`). */
  const voice = useRef<HTMLAudioElement | null>(null);
  const [voiceReady, setVoiceReady] = useState(!under);
  const [muted, setMuted] = useState(false);
  const quiet = useRef(false);
  /** Where the sound was last put, and when: a file that can't be jumped about in isn't asked every picture. */
  const put = useRef({ at: -1, when: 0 });
  const lasts = useRef(0);

  /** Draws the moment it's at: every clip showing is put there, and one whose page isn't showing is held. */
  const draw = useCallback((t: number) => {
    const pen = canvas.current?.getContext('2d');
    if (!pen || !film.current) return;
    film.current.drawAt(t, pen);
    clips.current?.settle();
  }, []);

  // Made once: what plays is the design as it was when Play was pressed.
  useEffect(() => {
    let on = true;
    const { doc: d, page: frame, zoom, playing: what } = first.current;
    // As sharp as the screen shows it, and no sharper than a screen can.
    const scale = zoom * Math.min(2, window.devicePixelRatio || 1);
    const things = clipThingsOf(d, what);
    // A held clip that has a new picture to show (it was on its way) has the page drawn again.
    const players = things.length ? new ClipPlayers(things, () => draw(now.current)) : null;
    clips.current = players;
    Promise.all([
      drawFilm(d, frame, srcOf, {
        scale,
        from: what.from,
        ...(what.only ? { only: true } : {}),
        ...(players ? { clipFrame: players.frameOf } : {}),
      }),
      // On a slow connection the pictures don't wait for a clip forever: it plays with its still.
      players ? players.soon() : true,
    ])
      .then(([made, clipsHere]) => {
        if (!on) {
          made.destroy();
          return;
        }
        if (!clipsHere) toast.error(C.cantPlay);
        film.current = made;
        const el = canvas.current;
        if (el) {
          el.width = made.width;
          el.height = made.height;
        }
        lasts.current = made.film.seconds;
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
      players?.destroy();
      clips.current = null;
    };
  }, [draw]);

  // The clock is told where this is, and takes it to any moment it's asked to: held there, as a dragged bar is.
  useEffect(() => {
    if (!clock) return;
    const handBack = clock.drive((t) => {
      const to = Math.max(0, lasts.current > 0 ? Math.min(lasts.current, t) : t);
      now.current = to;
      setAt(to);
      setEnded(false);
      setPaused(true);
      draw(to);
      clock.tell(to);
    });
    return () => {
      handBack();
      clock.tell(null);
    };
  }, [clock, draw]);

  // The sound, got once: from the file itself when it was added here, else from where it's kept.
  useEffect(() => {
    if (!under) return;
    let on = true;
    let letGo = () => {};
    const el = new Audio();
    el.preload = 'auto';
    const set = () => {
      if (on) setVoiceReady(true);
    };
    const failed = () => {
      if (!on) return;
      voice.current = null;
      toast.error(S.cantPlay);
      set();
    };
    // On a slow connection the pictures don't wait for it forever.
    const wait = window.setTimeout(set, SOUND_WAIT);
    el.addEventListener('canplay', set);
    el.addEventListener('error', failed);
    soundAddress(under.src)
      .then((got) => {
        if (!on) {
          got.done();
          return;
        }
        letGo = got.done;
        voice.current = el;
        el.src = got.url;
      })
      .catch(failed);
    return () => {
      on = false;
      window.clearTimeout(wait);
      el.removeEventListener('canplay', set);
      el.removeEventListener('error', failed);
      el.pause();
      el.removeAttribute('src');
      el.load();
      voice.current = null;
      letGo();
    };
  }, [under]);

  /** Puts the sound where the pictures are: going or not, at its place in the file, as loud as it is just then. */
  const hear = useCallback(
    (t: number, going: boolean) => {
      const el = voice.current;
      if (!el || !under) return;
      const heard =
        going && !quiet.current ? soundAt(under.sound, t, lasts.current, under.before) : null;
      if (!heard) {
        if (!el.paused) el.pause();
        return;
      }
      el.volume = Math.min(1, Math.max(0, heard.volume));
      if (Math.abs(el.currentTime - heard.at) > DRIFT_MOST) {
        const when = performance.now();
        const since = when - put.current.when;
        const same = Math.abs(heard.at - (put.current.at + since / 1000)) < DRIFT_MOST;
        if (!same || since > PUT_WAIT) {
          put.current = { at: heard.at, when };
          el.currentTime = heard.at;
        }
      }
      if (el.paused)
        el.play().catch((err: unknown) => {
          // A browser that won't start a sound by itself: the sound button, pressed, starts it.
          if (err instanceof DOMException && err.name === 'NotAllowedError') {
            quiet.current = true;
            setMuted(true);
          }
        });
    },
    [under],
  );

  const span = playing.span;
  const end = Math.min(length, span?.[1] ?? length);
  const set = ready && voiceReady;

  useEffect(() => {
    const made = film.current;
    const pen = canvas.current?.getContext('2d');
    if (!set || !made || !pen) return;
    // A moment asked for before the film was made may be past its end.
    now.current = Math.min(now.current, made.film.seconds);
    clips.current?.going(!paused && !ended);
    draw(now.current);
    clock?.tell(now.current);
    if (paused || ended) return;
    let frame = 0;
    let last = performance.now();
    let said = last;
    hear(now.current, true);
    const tick = (time: number) => {
      now.current = Math.min(end, now.current + Math.min(GAP_MOST, (time - last) / 1000));
      last = time;
      draw(now.current);
      clock?.tell(now.current);
      if (now.current >= end) {
        setAt(now.current);
        // A look at one change closes itself; the whole thing stops on its last moment.
        if (span) done.current();
        else setEnded(true);
        return;
      }
      hear(now.current, true);
      if (time - said > 100) {
        said = time;
        setAt(now.current);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      hear(now.current, false);
      // Its clips stop where the pictures did.
      clips.current?.going(false);
      draw(now.current);
    };
  }, [set, paused, ended, end, span, hear, clock, draw]);

  const toggle = useCallback(() => {
    // At its end, however it got there, Play starts it again from the beginning.
    if (ended || now.current >= end) {
      now.current = 0;
      setAt(0);
      setEnded(false);
      setPaused(false);
      clock?.tell(0);
    } else setPaused((was) => !was);
  }, [ended, end, clock]);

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
      aria-busy={!set}
      onClick={() => onDone()}
      className={cn('absolute inset-0 z-10 focus:outline-none', set && 'bg-card-2')}
      data-testid="design-player"
      data-state={!set ? 'getting' : ended ? 'ended' : paused ? 'paused' : 'playing'}
    >
      <canvas
        ref={canvas}
        className={cn('absolute shadow-2', !set && 'invisible')}
        style={{
          left: place.left,
          top: place.top,
          width: page.width * place.zoom,
          height: page.height * place.zoom,
        }}
        data-testid="design-player-page"
      />
      {set && !span ? (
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
              draw(to);
              clock?.tell(to);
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
          {under ? (
            <button
              type="button"
              aria-label={muted ? S.unmute : S.mute}
              title={muted ? S.unmute : S.mute}
              onClick={() => {
                quiet.current = !muted;
                setMuted(!muted);
                // Started from the press itself, which is what a browser that holds sound back wants.
                hear(now.current, !paused && !ended);
              }}
              className={button}
              data-testid="design-player-sound"
              data-state={muted ? 'off' : 'on'}
            >
              {muted ? (
                <VolumeX className="h-4 w-4" aria-hidden />
              ) : (
                <Volume2 className="h-4 w-4" aria-hidden />
              )}
            </button>
          ) : null}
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
