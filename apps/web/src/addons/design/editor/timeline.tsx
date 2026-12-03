'use client';
/**
 * The timeline, under the page (docs/designstudio.md, "The timeline"): the design along time. Its pages one after
 * another, a row for each thing on the page that's showing with when it comes in and goes out, and the sound with
 * its shape, its fades and its beats. A block dragged changes when it happens, an end dragged changes how long it
 * takes, and a click or a drag along the ruler shows any moment of the design.
 *
 * Nothing is worked out here: what's shown, where a drag starts from and the change it makes are core's
 * (`@hfos/core/addons/design/timeline`), and every change is one the Motion panel's boxes could have made. This is
 * only the drawing of it and the hand on it.
 */
import type { DesignDoc, DesignLayer } from '@hfos/core/addons/design/doc';
import { motionChanged, motionUnits, type MotionChange } from '@hfos/core/addons/design/film';
import {
  MOTION_IN_NAMES,
  MOTION_LOOP_NAMES,
  MOTION_OUT_NAMES,
  motionSpan,
} from '@hfos/core/addons/design/motion';
import {
  soundChanged,
  soundEnd,
  soundRamps,
  type DesignSound,
  type SoundBeatAt,
  type SoundChange,
} from '@hfos/core/addons/design/sound';
import {
  beatsShown,
  clockTime,
  pageEndTo,
  rulerMarks,
  rulerTime,
  secondsExact,
  snappedTo,
  soundGripAt,
  soundGripTo,
  thingGripAt,
  thingGripSpan,
  thingGripTo,
  TIMELINE_STEP,
  timelineOf,
  timelineSnaps,
  type BeatsShown,
  type SoundGrip,
  type ThingGrip,
  type TimelinePage,
  type TimelineSound,
  type TimelineThing,
} from '@hfos/core/addons/design/timeline';
import { DESIGN_WORDS } from '@hfos/core/addons/design/words';
import { Magnet, Music, Plus, ScanLine, X, ZoomIn, ZoomOut } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { deviceKey, readDevice, useDeviceValue, writeDevice } from '@/lib/device-store';
import { cn } from '@/lib/utils';
import type { PlayClock } from './clock';
import { soundShape, type SoundShape, type SoundSrc } from './sound';

const T = DESIGN_WORDS.editor.timeline;

/** How wide the names down the left are, and the room either side of the track, in pixels. */
const NAMES = 148;
const PAD = 12;
/** And past its end, where the ruler's last number is. */
const PAD_END = 30;
/** How tall the ruler, a row and the sound's row are. */
const RULER = 24;
const ROW = 26;
const SOUND_ROW = 52;
/** How near a drag has to be to something to line up with it, in pixels. */
const SNAP_PX = 7;
/** How much of a block's end is the hold for that end, in pixels. */
const END_PX = 7;
/** The closest it zooms in, in pixels a second: a hundredth of a second is then a few pixels. */
const SCALE_MOST = 320;
/** How far a pointer moves before a press becomes a drag, in pixels. */
const DRAG_FROM = 3;
/** How wide a block has to be to have its way's name written in it, in pixels. */
const NAMED_FROM = 44;

const hundredth = (n: number): number => Math.round(n * 100) / 100;

// ------------------------------------------------------------------------------------------------ what's kept here

interface Prefs {
  readonly open: boolean;
  readonly snap: boolean;
}

const PREFS = 'design-timeline';
function parsePrefs(raw: unknown): Prefs {
  const kept = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return { open: kept.open === true, snap: kept.snap !== false };
}

/**
 * Whether this person has the timeline open, and whether drags line up with what's near. Theirs alone, and nothing
 * of the design's, so it's kept in their browser.
 */
export function useTimelinePrefs(
  userId: string,
  workspaceId: string,
): readonly [Prefs, (change: Partial<Prefs>) => void] {
  const key = userId ? deviceKey(PREFS, userId, workspaceId) : null;
  const kept = useDeviceValue(key, parsePrefs);
  // What's picked here stands even where nothing can be kept: a private window, or storage that's switched off.
  const [here, setHere] = useState<Partial<Prefs>>({});
  const set = useCallback(
    (change: Partial<Prefs>) => {
      setHere((was) => ({ ...was, ...change }));
      if (key) writeDevice(key, { ...parsePrefs(readDevice(key)), ...change });
    },
    [key],
  );
  return [{ ...kept, ...here }, set];
}

// ------------------------------------------------------------------------------------------------ what it does

export interface TimelineActions {
  /** Picks a thing on the page, as Layers does, and shows how it moves. */
  pick(id: string): void;
  showPage(id: string): void;
  /**
   * A thing's times, changed. Changes that share a `key` are one step to undo: however long between them when
   * `whole` (a drag), or while they come one soon after another (a key held).
   */
  timeThing(id: string, change: MotionChange, key: string, whole: boolean): void;
  timeSound(change: SoundChange, key: string, whole: boolean): void;
  timePage(id: string, seconds: number, key: string, whole: boolean): void;
  /** Shows a moment of the design, in seconds from its start, held there. */
  goTo(t: number): void;
  /** Opens where the design's sound is added and set. */
  sound(): void;
  close(): void;
}

/** What a hand has hold of. */
type Held =
  | { readonly kind: 'thing'; readonly id: string; readonly grip: ThingGrip }
  | { readonly kind: 'sound'; readonly grip: SoundGrip }
  | { readonly kind: 'page'; readonly id: string }
  | { readonly kind: 'ruler' };

/** A drag under way: everything about it as it was when it began. */
interface Drag {
  readonly held: Held;
  readonly startX: number;
  /** Where what's held was, in seconds from the design's start, and how long its block is (0 for an end). */
  readonly at: number;
  readonly long: number;
  readonly scale: number;
  readonly snaps: readonly number[];
  /** The sound's beats to line up with as well: a drag that lands on one says so. */
  readonly beats: BeatsShown | null;
  readonly key: string;
  readonly layer?: DesignLayer;
  readonly sound?: DesignSound;
  readonly page?: TimelinePage;
  /** The showing page's own time: when it starts and how much there is. */
  readonly own: number;
  readonly plays: number;
  readonly length: number;
  moved: boolean;
}

let drags = 0;

/** A thing's times as they are after a change, in words. */
function sayThing(l: DesignLayer, change: MotionChange, grip: ThingGrip, plays: number): string {
  const m = motionChanged(l, change);
  const span = motionSpan(m, plays, motionUnits(l));
  if (grip.startsWith('in'))
    return T.saysIn(secondsExact(span.inFrom), secondsExact(span.inTo - span.inFrom));
  const takes = secondsExact(span.outTo - span.outFrom);
  return m?.outAt === undefined
    ? T.saysOutAtEnd(takes)
    : T.saysOut(secondsExact(span.outFrom), takes);
}

/** The sound's times as they are after a change, in words. */
function saySound(
  sound: DesignSound,
  change: SoundChange,
  grip: SoundGrip,
  length: number,
): string {
  const now = soundChanged(sound, change);
  if (grip === 'sound') return T.saysSoundAt(secondsExact(now.at ?? 0));
  if (grip === 'sound-from' || grip === 'sound-to')
    return T.saysSoundPart(secondsExact(now.from ?? 0), secondsExact(soundEnd(now)));
  const ramps = soundRamps(now, length);
  if (grip === 'fade-in')
    return ramps?.in ? T.saysFadeIn(secondsExact(ramps.in.to - ramps.in.from)) : T.saysNoFadeIn;
  return ramps?.out ? T.saysFadeOut(secondsExact(ramps.out.to - ramps.out.from)) : T.saysNoFadeOut;
}

// ------------------------------------------------------------------------------------------------ the timeline

export function Timeline({
  doc,
  pageNo,
  pickedIds,
  playing,
  clock,
  canSound,
  soundSrc,
  snap,
  onSnap,
  actions,
}: {
  doc: DesignDoc;
  /** Which page is showing, counted from 0: its things have the rows. */
  pageNo: number;
  pickedIds: readonly string[];
  /** While the design plays: how far into it what's playing starts, in seconds. */
  playing: { readonly before: number } | null;
  clock: PlayClock;
  /** Whether designs here can have a sound at all. */
  canSound: boolean;
  /** Where the sound's file is, when it can be got. */
  soundSrc: SoundSrc | null;
  snap: boolean;
  onSnap: (snap: boolean) => void;
  actions: TimelineActions;
}) {
  const line = useMemo(() => timelineOf(doc, pageNo), [doc, pageNo]);

  // ---------------------------------------------------------------- how big it's drawn

  const scroller = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ left: 0, width: 0 });
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let frame = 0;
    const read = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() =>
        setView((was) =>
          was.left === el.scrollLeft && was.width === el.clientWidth
            ? was
            : { left: el.scrollLeft, width: el.clientWidth },
        ),
      );
    };
    read();
    const watch = new ResizeObserver(read);
    watch.observe(el);
    el.addEventListener('scroll', read, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      watch.disconnect();
      el.removeEventListener('scroll', read);
    };
  }, []);
  /** How many times closer than the whole design fitting: 1 is all of it in view. */
  const [zoom, setZoom] = useState(1);
  const room = Math.max(120, view.width - NAMES - PAD - PAD_END);
  const fits = room / Math.max(0.5, line.seconds);
  const most = Math.max(SCALE_MOST, fits);
  const wanted = Math.min(most, fits * zoom);
  // A drag is measured at the size it began at: a page dragged longer mustn't shrink under the hand.
  const [frozen, setFrozen] = useState<number | null>(null);
  const scale = frozen ?? wanted;
  const track = PAD + PAD_END + line.seconds * scale;
  const x = (t: number): number => PAD + t * scale;
  // Zooming keeps the moment in the middle of what's in view where it is.
  const middle = useRef<number | null>(null);
  const zoomTo = (to: (was: number) => number) => {
    const el = scroller.current;
    if (el) middle.current = (el.scrollLeft + (el.clientWidth - NAMES) / 2 - PAD) / scale;
    setZoom(to);
  };
  useEffect(() => {
    const el = scroller.current;
    const t = middle.current;
    middle.current = null;
    if (el && t !== null)
      el.scrollLeft = Math.max(0, PAD + t * scale - (el.clientWidth - NAMES) / 2);
  }, [scale]);

  // ---------------------------------------------------------------- the moment that's playing

  const head = useRef<HTMLDivElement>(null);
  const headTop = useRef<HTMLDivElement>(null);
  const clockEl = useRef<HTMLSpanElement>(null);
  const before = playing?.before ?? 0;
  const drag = useRef<Drag | null>(null);
  const [nowAt, setNowAt] = useState<number | null>(null);
  useEffect(() => {
    let said = -1;
    return clock.listen((at) => {
      const t = at === null ? null : before + at;
      for (const el of [head.current, headTop.current]) {
        if (!el) continue;
        el.style.display = t === null ? 'none' : 'block';
        if (t !== null) el.style.transform = `translateX(${PAD + t * scale}px)`;
      }
      if (clockEl.current)
        clockEl.current.textContent =
          t === null
            ? T.whole(secondsExact(line.seconds))
            : T.clock(clockTime(t), clockTime(line.seconds));
      // What a screen reader is told, and what the ruler says it's at: a few times a second is plenty.
      const tenth = t === null ? -1 : Math.round(t * 5) / 5;
      if (tenth !== said) {
        said = tenth;
        setNowAt(t === null ? null : tenth);
      }
      // It's kept in view as it plays, unless a hand is on the ruler.
      const el = scroller.current;
      if (t === null || !el || drag.current) return;
      const px = PAD + t * scale;
      const seen = el.clientWidth - NAMES;
      if (px > el.scrollLeft + seen - 24 || px < el.scrollLeft)
        el.scrollLeft = Math.max(0, px - 48);
    });
  }, [clock, before, scale, line.seconds]);

  // ---------------------------------------------------------------- a hand on it

  /** What a drag is doing, in words, and the moment it has lined up with. */
  const [says, setSays] = useState<string | null>(null);
  const [linedAt, setLinedAt] = useState<number | null>(null);
  // The sound's beats, as many as there's room to mark at this size: what's drawn, and what a drag lines up with.
  const beats = useMemo(() => beatsShown(line.sound, scale), [line.sound, scale]);
  const live = useRef({ doc, line, snap, actions, scale, beats });
  live.current = { doc, line, snap, actions, scale, beats };

  /** Takes what's held to a moment of the design: `beat` when that moment is one of the sound's beats. */
  const put = useCallback((g: Drag, t: number, whole: boolean, beat = false) => {
    const { actions: act } = live.current;
    const h = g.held;
    const say = (words: string) => setSays(beat ? T.onBeat(words) : words);
    if (h.kind === 'ruler') {
      act.goTo(Math.min(g.length, Math.max(0, t)));
    } else if (h.kind === 'thing' && g.layer) {
      const change = thingGripTo(g.layer, g.plays, h.grip, t - g.own);
      if (!change) return;
      act.timeThing(h.id, change, g.key, whole);
      say(sayThing(g.layer, change, h.grip, g.plays));
    } else if (h.kind === 'sound' && g.sound) {
      const change = soundGripTo(g.sound, g.length, h.grip, t);
      act.timeSound(change, g.key, whole);
      say(saySound(g.sound, change, h.grip, g.length));
    } else if (h.kind === 'page' && g.page) {
      const seconds = pageEndTo(g.page, t);
      act.timePage(g.page.id, seconds, g.key, whole);
      say(T.saysPage(g.page.index + 1, secondsExact(seconds)));
    }
  }, []);

  /** Everything about what's held, as it is now: where a drag or a key press starts from. */
  const hold = useCallback((held: Held, startX: number): Drag | null => {
    const { doc: d, line: l, snap: lines, scale: s } = live.current;
    const marked = lines ? live.current.beats : null;
    const base = {
      held,
      startX,
      scale: s,
      beats: marked,
      key: `timeline:${(drags += 1)}`,
      own: l.own,
      plays: l.plays,
      length: l.seconds,
      moved: false,
    };
    if (held.kind === 'thing') {
      const layer = d.pages[l.page.index]!.layers.find((it) => it.id === held.id);
      const at = layer ? thingGripAt(layer, l.plays, held.grip) : null;
      if (!layer || at === null) return null;
      const block = held.grip === 'in' || held.grip === 'out';
      return {
        ...base,
        layer,
        at: l.own + at,
        long: block ? thingGripSpan(layer, l.plays, held.grip) : 0,
        snaps: lines ? timelineSnaps(l, held.id) : [],
      };
    }
    if (held.kind === 'sound') {
      if (!d.sound) return null;
      // The whole sound moved takes its beats with it. Its edges and its fades are put on them like anything else.
      return {
        ...base,
        beats: held.grip === 'sound' ? null : marked,
        sound: d.sound,
        at: soundGripAt(d.sound, l.seconds, held.grip),
        long: 0,
        snaps: lines ? timelineSnaps(l, 'sound') : [],
      };
    }
    if (held.kind === 'page') {
      const page = l.pages.find((p) => p.id === held.id);
      if (!page) return null;
      // Everything after a page's end moves with it, so only the sound's beats are there to line up with: a page
      // that gives way on the beat.
      return { ...base, page, at: page.from + page.seconds, long: 0, snaps: [] };
    }
    return { ...base, at: 0, long: 0, snaps: lines ? timelineSnaps(l) : [] };
  }, []);

  /** Where a pointer is along the design, in seconds from its start. */
  const timeAt = (clientX: number, s: number): number => {
    const el = scroller.current;
    if (!el) return 0;
    return (clientX - el.getBoundingClientRect().left - NAMES + el.scrollLeft - PAD) / s;
  };

  const stop = useRef<(() => void) | null>(null);
  const saidFor = useRef(0);
  useEffect(
    () => () => {
      stop.current?.();
      window.clearTimeout(saidFor.current);
    },
    [],
  );

  const grab = (e: ReactPointerEvent, held: Held) => {
    if (e.button !== 0) return;
    const g = hold(held, e.clientX);
    if (!g) return;
    // The page keeps its own picked thing and no words get selected as the pointer goes.
    e.preventDefault();
    e.stopPropagation();
    if (e.currentTarget instanceof HTMLElement) e.currentTarget.focus({ preventScroll: true });
    stop.current?.();
    window.clearTimeout(saidFor.current);
    drag.current = g;
    setFrozen(g.scale);
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - g.startX;
      if (!g.moved && g.held.kind !== 'ruler' && Math.abs(dx) < DRAG_FROM) return;
      g.moved = true;
      const near = SNAP_PX / g.scale;
      if (g.held.kind === 'ruler') {
        // A moment looked at lines up with what's near, and is otherwise wherever the pointer is.
        const t = timeAt(ev.clientX, g.scale);
        const hit = ev.altKey ? null : snappedTo(t, 0, g.snaps, near, g.beats).to;
        setLinedAt(hit);
        put(g, hit ?? t, true);
        return;
      }
      const want = g.at + dx / g.scale;
      const hit = ev.altKey
        ? { t: hundredth(want), to: null, beat: false }
        : snappedTo(want, g.long, g.snaps, near, g.beats);
      setLinedAt(hit.to);
      put(g, hit.t, true, hit.beat);
    };
    const up = () => {
      stop.current?.();
      // A press that never moved is a click on what was pressed.
      if (!g.moved) {
        const { actions: act } = live.current;
        if (g.held.kind === 'thing') act.pick(g.held.id);
        else if (g.held.kind === 'sound') act.sound();
      }
    };
    stop.current = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      stop.current = null;
      drag.current = null;
      setFrozen(null);
      setLinedAt(null);
      setSays(null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    if (held.kind === 'ruler') move(e.nativeEvent);
  };

  /** Arrow keys on what has the keyboard: a tenth of a second (a whole one with Shift), and its end with Alt. */
  const nudge = (e: ReactKeyboardEvent, block: Held, end: Held) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    e.stopPropagation();
    const held = e.altKey ? end : block;
    const g = hold(held, 0);
    if (!g) return;
    const by = (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 1 : TIMELINE_STEP);
    const id = held.kind === 'thing' ? `${held.id}:${held.grip}` : held.kind;
    put({ ...g, key: `timeline:keys:${id}` }, hundredth(g.at + by), false);
    // What a key did is said for a moment, then the hint is back.
    window.clearTimeout(saidFor.current);
    saidFor.current = window.setTimeout(() => setSays(null), 2500);
  };

  // ---------------------------------------------------------------- the ruler's marks

  const { gap, small } = rulerMarks(scale);
  const marks = useMemo(() => {
    const first = Math.max(0, Math.floor((view.left - PAD) / scale / gap) - 1);
    const last = Math.min(
      Math.ceil(line.seconds / gap),
      Math.ceil((view.left + Math.max(view.width, 600)) / scale / gap) + 1,
    );
    const out: { t: number; big: boolean }[] = [];
    for (let i = first; i <= last; i++) {
      for (let k = 0; k < small; k++) {
        const t = hundredth(i * gap + (k * gap) / small);
        if (t <= line.seconds + 1e-6) out.push({ t, big: k === 0 });
      }
    }
    return out;
  }, [gap, small, scale, view.left, view.width, line.seconds]);

  // The beats in view, for marking: a long song zoomed in has thousands, and only these are drawn.
  const beatsSeen = useMemo(() => {
    const from = (view.left - PAD - 8) / scale;
    const to = (view.left + Math.max(view.width, 600)) / scale;
    return beats.beats.filter((b) => b.at >= from && b.at <= to);
  }, [beats, scale, view.left, view.width]);

  // ---------------------------------------------------------------- its rows

  const pageBand = { left: NAMES + x(line.page.from), width: line.page.seconds * scale };
  const name =
    'sticky left-0 z-30 flex flex-none items-center gap-1.5 border-r border-border bg-card px-3 text-[12px] text-text-2';

  return (
    <section
      aria-label={T.title}
      // One height whatever the page holds, so the page above doesn't jump from one page to the next.
      className="flex h-[36%] max-h-[360px] min-h-[200px] flex-none flex-col border-t border-border bg-card"
      // Keys pressed here are the timeline's: the page's own (Delete, the arrows) never hear them.
      onKeyDown={(e) => {
        if (e.key === 'Delete' || e.key === 'Backspace' || e.key.startsWith('Arrow'))
          e.stopPropagation();
      }}
      data-testid="design-timeline"
    >
      <header className="flex h-9 flex-none items-center gap-2 border-b border-border pl-3 pr-1.5">
        <h2 className="text-[12.5px] font-semibold text-text">{T.title}</h2>
        <span
          ref={clockEl}
          className="flex-none text-[12px] tabular-nums text-text-2"
          data-testid="design-timeline-clock"
        >
          {T.whole(secondsExact(line.seconds))}
        </span>
        <span
          className={cn(
            'min-w-0 flex-1 truncate text-[12px]',
            says ? 'font-medium text-accent-text' : 'text-text-3',
          )}
          aria-live="polite"
          data-testid="design-timeline-says"
        >
          {says ?? T.hint}
        </span>
        <Tool
          label={T.snap}
          title={`${T.snap}. ${T.snapHint}`}
          pressed={snap}
          onClick={() => onSnap(!snap)}
          testId="design-timeline-snap"
        >
          <Magnet className="h-4 w-4" aria-hidden />
        </Tool>
        <span className="mx-0.5 h-5 w-px bg-border" aria-hidden />
        <Tool
          label={T.zoomOut}
          disabled={zoom <= 1}
          onClick={() => zoomTo((z) => Math.max(1, z / 1.6))}
          testId="design-timeline-zoom-out"
        >
          <ZoomOut className="h-4 w-4" aria-hidden />
        </Tool>
        <Tool
          label={T.zoomIn}
          disabled={wanted >= most - 0.01}
          onClick={() => zoomTo((z) => Math.min(most / fits, z * 1.6))}
          testId="design-timeline-zoom-in"
        >
          <ZoomIn className="h-4 w-4" aria-hidden />
        </Tool>
        <Tool
          label={T.fit}
          pressed={zoom === 1}
          onClick={() => zoomTo(() => 1)}
          testId="design-timeline-fit"
        >
          <ScanLine className="h-4 w-4" aria-hidden />
        </Tool>
        <span className="mx-0.5 h-5 w-px bg-border" aria-hidden />
        <Tool label={T.hide} onClick={actions.close} testId="design-timeline-hide">
          <X className="h-4 w-4" aria-hidden />
        </Tool>
      </header>

      <div
        ref={scroller}
        className="relative min-h-0 flex-1 overflow-auto overscroll-contain"
        data-testid="design-timeline-rows"
        data-scale={scale}
      >
        <div className="relative" style={{ width: NAMES + track, minWidth: '100%' }}>
          {/* What stays in view as the rows go by under it: the ruler, the pages and the sound. */}
          <div className="sticky top-0 z-40 bg-card">
            {/* The ruler: a click or a drag along it shows that moment. */}
            <div className="flex border-b border-border" style={{ height: RULER }}>
              <div className={name} style={{ width: NAMES }} />
              <div
                role="slider"
                tabIndex={0}
                aria-label={T.ruler}
                aria-valuemin={0}
                aria-valuemax={Math.round(line.seconds * 10) / 10}
                aria-valuenow={nowAt ?? 0}
                aria-valuetext={clockTime(nowAt ?? 0)}
                title={T.rulerHint}
                className="relative flex-none cursor-pointer touch-none select-none focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring"
                style={{ width: track }}
                onPointerDown={(e) => grab(e, { kind: 'ruler' })}
                onKeyDown={(e) => {
                  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
                  e.preventDefault();
                  e.stopPropagation();
                  const by = (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 1 : TIMELINE_STEP);
                  const from =
                    (clock.now() ?? 0) + (clock.now() === null ? line.page.from : before);
                  actions.goTo(Math.min(line.seconds, Math.max(0, hundredth(from + by))));
                }}
                data-testid="design-timeline-ruler"
              >
                {marks.map((m) => (
                  <span
                    key={m.t}
                    className={cn(
                      'pointer-events-none absolute bottom-0 border-l',
                      m.big ? 'h-2.5 border-border-strong' : 'h-1.5 border-border',
                    )}
                    style={{ left: x(m.t) }}
                  >
                    {m.big ? (
                      <span className="absolute bottom-2 left-1 whitespace-nowrap text-[10.5px] tabular-nums leading-none text-text-3">
                        {rulerTime(m.t)}
                      </span>
                    ) : null}
                  </span>
                ))}
              </div>
            </div>

            {/* The pages, one after another. */}
            <div className="flex border-b border-border" style={{ height: ROW }}>
              <div className={name} style={{ width: NAMES }}>
                {T.pages}
              </div>
              <div className="relative flex-none" style={{ width: track }}>
                {line.pages.map((p) => {
                  const on = p.index === line.page.index;
                  const time = secondsExact(p.seconds);
                  return (
                    <div
                      key={p.id}
                      className="absolute bottom-1 top-1"
                      style={{ left: x(p.from), width: Math.max(4, p.seconds * scale - 1) }}
                    >
                      <button
                        type="button"
                        aria-label={
                          on ? T.pageShowing(p.index + 1, time) : T.page(p.index + 1, time)
                        }
                        aria-current={on ? 'page' : undefined}
                        title={T.page(p.index + 1, time)}
                        onClick={() => actions.showPage(p.id)}
                        onKeyDown={(e) => {
                          // A page has no start to move: the arrows change how long it shows.
                          const end: Held = { kind: 'page', id: p.id };
                          nudge(e, end, end);
                        }}
                        className={cn(
                          'absolute inset-0 flex items-center overflow-hidden rounded-[5px] border text-[11px] tabular-nums focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
                          on
                            ? 'border-accent bg-accent-soft font-semibold text-accent-text'
                            : 'border-border-strong bg-card-2 text-text-2 hover:bg-card-3',
                        )}
                        data-testid={`design-timeline-page-${p.index + 1}`}
                      >
                        {p.lead > 0 ? (
                          <span
                            aria-hidden
                            title={T.turn}
                            className="h-full flex-none opacity-50"
                            style={{
                              width: p.lead * scale,
                              backgroundImage:
                                'repeating-linear-gradient(135deg, currentColor 0 1px, transparent 1px 5px)',
                            }}
                          />
                        ) : null}
                        <span className="truncate px-1.5">{p.index + 1}</span>
                      </button>
                      <span
                        title={T.pageEnd(p.index + 1)}
                        className="absolute inset-y-0 right-0 cursor-ew-resize touch-none rounded-r-[5px] hover:bg-accent/40"
                        style={{ width: Math.min(END_PX, (p.seconds * scale) / 3) }}
                        onPointerDown={(e) => grab(e, { kind: 'page', id: p.id })}
                        data-testid={`design-timeline-page-${p.index + 1}-end`}
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            {/* The sound, under the pages: always in view, so things can be put where it is. */}
            {canSound ? (
              <div className="flex border-b border-border" style={{ height: SOUND_ROW }}>
                <div className={name} style={{ width: NAMES }}>
                  <Music className="h-3.5 w-3.5 flex-none" aria-hidden />
                  {T.sound}
                </div>
                <div className="relative flex-none" style={{ width: track }}>
                  {doc.sound && line.sound ? (
                    <SoundRow
                      kept={doc.sound}
                      sound={line.sound}
                      length={line.seconds}
                      src={soundSrc}
                      x={x}
                      scale={scale}
                      beats={beatsSeen}
                      onGrab={(e, grip) => grab(e, { kind: 'sound', grip })}
                      onNudge={(e) =>
                        nudge(
                          e,
                          { kind: 'sound', grip: 'sound' },
                          { kind: 'sound', grip: 'sound-to' },
                        )
                      }
                    />
                  ) : (
                    <p
                      className="sticky flex h-full w-max items-center gap-2 px-3 text-[12px] text-text-3"
                      style={{ left: NAMES }}
                    >
                      {T.noSound}
                      <button
                        type="button"
                        onClick={actions.sound}
                        className="flex items-center gap-1 rounded-control px-1.5 py-1 font-medium text-accent-text hover:bg-accent-soft focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
                        data-testid="design-timeline-add-sound"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden />
                        {T.addSound}
                      </button>
                    </p>
                  )}
                </div>
              </div>
            ) : null}
            <Lines head={headTop} linedAt={linedAt} x={x} flag />
          </div>

          {/* The things on the page that's showing: their rows are lit under their own page, and dim elsewhere. */}
          <div className="relative bg-card-2">
            <div
              aria-hidden
              className="pointer-events-none absolute inset-y-0 bg-card"
              style={pageBand}
            />
            {line.page.lead > 0 ? (
              <div
                aria-hidden
                className="pointer-events-none absolute inset-y-0 text-text-3 opacity-25"
                style={{
                  left: pageBand.left,
                  width: line.page.lead * scale,
                  backgroundImage:
                    'repeating-linear-gradient(135deg, currentColor 0 1px, transparent 1px 6px)',
                }}
              />
            ) : null}
            {line.things.length === 0 ? (
              <div className="relative flex" style={{ height: ROW }}>
                <div className={name} style={{ width: NAMES }} />
                <p
                  className="sticky flex items-center px-3 text-[12px] text-text-3"
                  style={{ left: NAMES }}
                  data-testid="design-timeline-nothing"
                >
                  {T.nothing}
                </p>
              </div>
            ) : null}
            {/* The sound's beats, faintly down every row, so a block can be seen to start on one. */}
            {beatsSeen.map((b) => (
              <span
                key={b.at}
                aria-hidden
                className="pointer-events-none absolute inset-y-0 w-px bg-success/25"
                style={{ left: NAMES + x(b.at) }}
              />
            ))}
            {line.things.map((t) => (
              <ThingRow
                key={t.id}
                thing={t}
                picked={pickedIds.includes(t.id)}
                x={x}
                scale={scale}
                track={track}
                own={line.own}
                nameClass={name}
                onPick={() => actions.pick(t.id)}
                onGrab={(e, grip) => grab(e, { kind: 'thing', id: t.id, grip })}
                onNudge={(e, part) =>
                  nudge(
                    e,
                    { kind: 'thing', id: t.id, grip: part },
                    { kind: 'thing', id: t.id, grip: `${part}-to` },
                  )
                }
              />
            ))}
            <Lines head={head} linedAt={linedAt} x={x} />
          </div>
        </div>
      </div>
    </section>
  );
}

// ------------------------------------------------------------------------------------------------ its lines

/**
 * The moment a drag has lined up with, and the moment that's playing (moved by the clock, with no drawing again):
 * down through everything they're put in, and under the names.
 */
function Lines({
  head,
  linedAt,
  x,
  flag,
}: {
  head: RefObject<HTMLDivElement | null>;
  linedAt: number | null;
  x: (t: number) => number;
  /** The one at the top has a small flag on the line that's playing. */
  flag?: boolean;
}) {
  return (
    <>
      {linedAt !== null ? (
        <div
          aria-hidden
          className="pointer-events-none absolute bottom-0 top-0 z-20 w-px bg-accent"
          style={{ left: NAMES + x(linedAt) }}
          data-testid={flag ? 'design-timeline-lined' : undefined}
        />
      ) : null}
      <div
        ref={head}
        aria-hidden
        className="pointer-events-none absolute bottom-0 top-0 z-20 hidden w-px bg-danger"
        style={{ left: NAMES }}
        data-testid={flag ? 'design-timeline-head' : undefined}
      >
        {flag ? (
          <span className="absolute -left-[4px] top-0 h-2.5 w-[9px] rounded-b-[3px] bg-danger" />
        ) : null}
      </div>
    </>
  );
}

// ------------------------------------------------------------------------------------------------ a thing's row

function ThingRow({
  thing,
  picked,
  x,
  scale,
  track,
  own,
  nameClass,
  onPick,
  onGrab,
  onNudge,
}: {
  thing: TimelineThing;
  picked: boolean;
  x: (t: number) => number;
  scale: number;
  track: number;
  /** When its page's own time starts: its times are said from there. */
  own: number;
  nameClass: string;
  onPick: () => void;
  onGrab: (e: ReactPointerEvent, grip: ThingGrip) => void;
  onNudge: (e: ReactKeyboardEvent, part: 'in' | 'out') => void;
}) {
  const { shows } = thing;
  const still = !thing.in && !thing.out && !thing.loop;
  const said = (span: { from: number; to: number }) =>
    [secondsExact(span.from - own), secondsExact(span.to - span.from)] as const;
  // Written beside its coming in: the way's name, when its block is too narrow to hold it, and what it does while
  // it shows.
  const inWide = thing.in ? partWidth((thing.in.to - thing.in.from) * scale) : 0;
  const after = thing.in ? x(thing.in.from) + inWide : x(shows.from);
  const caption = [
    thing.in && inWide < NAMED_FROM ? MOTION_IN_NAMES[thing.in.way] : null,
    thing.loop ? T.whileShown(MOTION_LOOP_NAMES[thing.loop]) : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <div
      className="relative flex border-b border-border/60"
      style={{ height: ROW }}
      data-testid="design-timeline-thing"
      data-picked={picked || undefined}
    >
      <button
        type="button"
        aria-pressed={picked}
        title={thing.name}
        onClick={onPick}
        className={cn(
          nameClass,
          'min-w-0 text-left hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring',
          picked && 'bg-accent-soft font-medium text-accent-text',
        )}
        style={{ width: NAMES }}
        data-testid="design-timeline-name"
      >
        <span className="truncate">{thing.name}</span>
      </button>
      <div className="relative flex-none" style={{ width: track }}>
        {/* While it's on the page. */}
        <button
          type="button"
          tabIndex={-1}
          aria-label={T.thing(thing.name)}
          title={still ? T.still : thing.name}
          onClick={onPick}
          className={cn(
            'absolute bottom-[9px] top-[9px] rounded-full',
            picked ? 'bg-accent/35' : 'bg-border-strong/70 hover:bg-border-strong',
          )}
          style={{ left: x(shows.from), width: Math.max(2, (shows.to - shows.from) * scale) }}
          data-testid="design-timeline-shows"
        />
        {caption ? (
          <span
            className="pointer-events-none absolute top-0 flex h-full items-center overflow-hidden whitespace-nowrap pl-2 text-[10.5px] text-text-2"
            style={{ left: after, width: Math.max(0, x(thing.out?.from ?? shows.to) - after) }}
            data-testid="design-timeline-caption"
          >
            {caption}
          </span>
        ) : null}
        {thing.in ? (
          <Part
            left={x(thing.in.from)}
            width={(thing.in.to - thing.in.from) * scale}
            tone="in"
            label={MOTION_IN_NAMES[thing.in.way]}
            say={`${T.comesIn(thing.name, MOTION_IN_NAMES[thing.in.way], ...said(thing.in))}. ${T.keys}`}
            onGrab={(e, end) => onGrab(e, end === 'block' ? 'in' : `in-${end}`)}
            onKeyDown={(e) => onNudge(e, 'in')}
            testId="design-timeline-in"
          />
        ) : null}
        {thing.out ? (
          <Part
            left={x(thing.out.from)}
            width={(thing.out.to - thing.out.from) * scale}
            tone="out"
            label={MOTION_OUT_NAMES[thing.out.way]}
            say={`${
              thing.out.follows
                ? T.goesOutAtEnd(
                    thing.name,
                    MOTION_OUT_NAMES[thing.out.way],
                    secondsExact(thing.out.to - thing.out.from),
                  )
                : T.goesOut(thing.name, MOTION_OUT_NAMES[thing.out.way], ...said(thing.out))
            }. ${T.keys}`}
            onGrab={(e, end) => onGrab(e, end === 'block' ? 'out' : `out-${end}`)}
            onKeyDown={(e) => onNudge(e, 'out')}
            testId="design-timeline-out"
          />
        ) : null}
      </div>
    </div>
  );
}

/** How wide a block is drawn: never too thin to get hold of. */
const partWidth = (width: number): number => Math.max(8, width);

/** A coming in or a going out: a block to drag, with a hold at each end. */
function Part({
  left,
  width,
  tone,
  label,
  say,
  onGrab,
  onKeyDown,
  testId,
}: {
  left: number;
  width: number;
  tone: 'in' | 'out';
  label: string;
  say: string;
  onGrab: (e: ReactPointerEvent, end: 'block' | 'from' | 'to') => void;
  onKeyDown: (e: ReactKeyboardEvent) => void;
  testId: string;
}) {
  const wide = partWidth(width);
  const end = Math.min(END_PX, wide / 3);
  return (
    <div
      className="absolute bottom-[3px] top-[3px]"
      style={{ left, width: wide }}
      data-testid={testId}
    >
      <button
        type="button"
        aria-label={say}
        title={label}
        onPointerDown={(e) => onGrab(e, 'block')}
        onKeyDown={onKeyDown}
        className={cn(
          'absolute inset-0 flex cursor-grab touch-none items-center overflow-hidden rounded-[5px] text-[11px] font-medium shadow-1 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring active:cursor-grabbing',
          tone === 'in'
            ? 'bg-accent text-on-solid hover:bg-accent-hover'
            : 'border border-accent bg-accent-soft-2 text-accent-text hover:bg-accent-soft',
        )}
        data-testid={`${testId}-block`}
      >
        {wide >= NAMED_FROM ? <span className="truncate px-2">{label}</span> : null}
      </button>
      <span
        title={T.start}
        className="absolute inset-y-0 left-0 cursor-ew-resize touch-none rounded-l-[5px] hover:bg-text/25"
        style={{ width: end }}
        onPointerDown={(e) => onGrab(e, 'from')}
        data-testid={`${testId}-from`}
      />
      <span
        title={T.end}
        className="absolute inset-y-0 right-0 cursor-ew-resize touch-none rounded-r-[5px] hover:bg-text/25"
        style={{ width: end }}
        onPointerDown={(e) => onGrab(e, 'to')}
        data-testid={`${testId}-to`}
      />
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ the sound's row

function SoundRow({
  kept,
  sound,
  length,
  src,
  x,
  scale,
  beats,
  onGrab,
  onNudge,
}: {
  /** The sound as its drawing keeps it, and as the timeline lays it out. */
  kept: DesignSound;
  sound: TimelineSound;
  length: number;
  src: SoundSrc | null;
  x: (t: number) => number;
  scale: number;
  /** Its beats to mark: the ones in view that there's room for. */
  beats: readonly SoundBeatAt[];
  onGrab: (e: ReactPointerEvent, grip: SoundGrip) => void;
  onNudge: (e: ReactKeyboardEvent) => void;
}) {
  // Its shape, read from its file once.
  const [shape, setShape] = useState<SoundShape | null>(null);
  useEffect(() => {
    setShape(null);
    if (!src) return;
    let on = true;
    soundShape(kept.file, src)
      .then((made) => {
        if (on) setShape(made);
      })
      .catch(() => {
        // Without its shape it's a plain block, and everything about it still works.
      });
    return () => {
      on = false;
    };
  }, [kept.file, src]);

  const top = 6;
  const tall = SOUND_ROW - 2 * top;
  if (!sound.heard) {
    // It starts after the design ends: a stub at the end, to drag back in.
    return (
      <button
        type="button"
        aria-label={T.soundNever(sound.name)}
        title={T.soundNever(sound.name)}
        onPointerDown={(e) => onGrab(e, 'sound')}
        onKeyDown={onNudge}
        className="absolute cursor-grab touch-none rounded-[5px] border border-dashed border-warning bg-warning-soft focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
        style={{ left: x(length) - 18, width: 18, top, height: tall }}
        data-testid="design-timeline-sound-block"
        data-heard="no"
      />
    );
  }
  const from = x(sound.from);
  const to = x(sound.to);
  const first = sound.parts[0];
  const stops = soundGripAt(kept, length, 'sound-to');
  const fadeIn = soundGripAt(kept, length, 'fade-in');
  const fadeOut = soundGripAt(kept, length, 'fade-out');
  return (
    <>
      {sound.parts.map((p, i) => (
        <div
          key={`${p.at}:${p.from}`}
          title={i > 0 ? T.again : undefined}
          className={cn(
            'absolute overflow-hidden border border-success/50 bg-success-soft text-success',
            i === 0 ? 'rounded-l-[5px]' : 'border-l-success',
            i === sound.parts.length - 1 && 'rounded-r-[5px]',
            !src && 'border-dashed',
          )}
          style={{ left: x(p.at), width: Math.max(2, p.seconds * scale), top, height: tall }}
        >
          {shape && i < WAVES_MOST ? (
            <Wave
              shape={shape}
              from={p.from}
              seconds={p.seconds}
              width={p.seconds * scale}
              height={tall - 2}
              volume={sound.volume}
            />
          ) : null}
        </div>
      ))}
      {/* Its fades: the corners they take off. */}
      {sound.in ? (
        <span
          aria-hidden
          className="pointer-events-none absolute bg-card opacity-80"
          style={{
            left: x(Math.max(0, sound.in.from)),
            width: (sound.in.to - Math.max(0, sound.in.from)) * scale,
            top,
            height: tall,
            clipPath: 'polygon(0 0, 100% 0, 0 100%)',
          }}
          data-testid="design-timeline-fades-in"
        />
      ) : null}
      {sound.out ? (
        <span
          aria-hidden
          className="pointer-events-none absolute bg-card opacity-80"
          style={{
            left: x(sound.out.from),
            width: (sound.out.to - sound.out.from) * scale,
            top,
            height: tall,
            clipPath: 'polygon(0 0, 100% 0, 100% 100%)',
          }}
          data-testid="design-timeline-fades-out"
        />
      ) : null}
      <button
        type="button"
        aria-label={T.soundBlock(sound.name, secondsExact(sound.from), secondsExact(sound.to))}
        title={src ? sound.name : `${sound.name}. ${T.soundGone}`}
        onPointerDown={(e) => onGrab(e, 'sound')}
        onKeyDown={onNudge}
        className="absolute flex cursor-grab touch-none items-end overflow-hidden rounded-[5px] text-left focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring active:cursor-grabbing"
        style={{ left: from, width: Math.max(8, to - from), top, height: tall }}
        data-testid="design-timeline-sound-block"
        data-heard="yes"
      >
        <span className="max-w-full truncate rounded-tr-[4px] bg-success-soft/85 px-1.5 text-[10.5px] font-medium leading-[15px] text-success-text">
          {sound.name}
        </span>
      </button>
      <span
        title={T.soundStart}
        className="absolute cursor-ew-resize touch-none rounded-l-[5px] hover:bg-success/30"
        style={{ left: from, width: END_PX, top, height: tall }}
        onPointerDown={(e) => onGrab(e, 'sound-from')}
        data-testid="design-timeline-sound-from"
      />
      {first ? (
        <span
          title={T.soundEnd}
          className="absolute cursor-ew-resize touch-none rounded-r-[5px] hover:bg-success/30"
          style={{ left: x(stops) - END_PX, width: END_PX, top, height: tall }}
          onPointerDown={(e) => onGrab(e, 'sound-to')}
          data-testid="design-timeline-sound-to"
        />
      ) : null}
      {/* Its beats, over its shape: where they sit on the loud moments, the beat is right. */}
      {beats.map((b) => (
        <span
          key={b.at}
          aria-hidden
          className="pointer-events-none absolute w-px bg-success-text/55"
          style={{ left: x(b.at), top: 2, height: SOUND_ROW - 4 }}
          data-testid="design-timeline-beat"
        />
      ))}
      <Knob
        left={x(fadeIn)}
        top={top}
        title={T.fadeIn}
        onGrab={(e) => onGrab(e, 'fade-in')}
        testId="design-timeline-fade-in"
      />
      <Knob
        left={x(fadeOut)}
        top={top}
        title={T.fadeOut}
        onGrab={(e) => onGrab(e, 'fade-out')}
        testId="design-timeline-fade-out"
      />
    </>
  );
}

/** A fade's hold: a small round knob on the sound's top edge. */
function Knob({
  left,
  top,
  title,
  onGrab,
  testId,
}: {
  left: number;
  top: number;
  title: string;
  onGrab: (e: ReactPointerEvent) => void;
  testId: string;
}) {
  return (
    <span
      title={title}
      className="absolute z-10 h-[11px] w-[11px] cursor-ew-resize touch-none rounded-full border-2 border-success bg-card shadow-1 hover:bg-success-soft"
      style={{ left: left - 5.5, top: top - 5.5 }}
      onPointerDown={onGrab}
      data-testid={testId}
    />
  );
}

/** The widest a sound's shape is drawn, in pixels: wider than this it's stretched. */
const WAVE_MOST = 4096;
/** How many times round a sound that starts again has its shape drawn: after that it's a plain block. */
const WAVES_MOST = 40;

/** A stretch of a sound's shape: how loud it gets along it, drawn as tall as it's loud. */
function Wave({
  shape,
  from,
  seconds,
  width,
  height,
  volume,
}: {
  shape: SoundShape;
  /** Where in the sound's own file this stretch starts, and how long it is. */
  from: number;
  seconds: number;
  width: number;
  height: number;
  volume: number;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const across = Math.max(1, Math.min(WAVE_MOST, Math.round(width)));
  useEffect(() => {
    const el = canvas.current;
    const pen = el?.getContext('2d');
    if (!el || !pen) return;
    const sharp = Math.min(2, window.devicePixelRatio || 1);
    el.width = across * sharp;
    el.height = Math.max(1, Math.round(height * sharp));
    pen.clearRect(0, 0, el.width, el.height);
    pen.fillStyle = getComputedStyle(el).color;
    const mid = el.height / 2;
    const each = (seconds * shape.each) / el.width;
    // As tall as the sound's loudest moment allows, turned down as far as the sound is: silence stays flat.
    const tall = ((mid - 1) * Math.max(0.15, volume)) / Math.max(0.05, shape.most);
    for (let px = 0; px < el.width; px++) {
      const a = Math.floor(from * shape.each + px * each);
      const b = Math.max(a + 1, Math.floor(from * shape.each + (px + 1) * each));
      let most = 0;
      for (let i = a; i < b && i < shape.peaks.length; i++) {
        const v = shape.peaks[i]!;
        if (v > most) most = v;
      }
      // A quiet stretch still shows as a thin line, so the sound is seen to be there.
      const half = Math.max(0.5 * sharp, most * tall);
      pen.fillRect(px, mid - half, 1, half * 2);
    }
  }, [shape, from, seconds, across, height, volume]);
  return (
    <canvas
      ref={canvas}
      aria-hidden
      className="pointer-events-none block opacity-70"
      style={{ width, height }}
      data-testid="design-timeline-wave"
    />
  );
}

// ------------------------------------------------------------------------------------------------ a small button

function Tool({
  label,
  title,
  pressed,
  disabled,
  onClick,
  testId,
  children,
}: {
  label: string;
  title?: string;
  pressed?: boolean;
  disabled?: boolean;
  onClick: () => void;
  testId: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={title ?? label}
      aria-label={label}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'flex h-7 w-7 flex-none items-center justify-center rounded-control text-text-2 hover:bg-card-2 hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40',
        pressed && 'bg-card-2 text-text',
      )}
      data-testid={testId}
    >
      {children}
    </button>
  );
}
