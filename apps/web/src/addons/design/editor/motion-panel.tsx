'use client';
/**
 * Motion, the second tab of the editor's right side (./side.tsx; docs/designstudio.md, "Motion"): how what's picked
 * comes in, what it does while it shows, how it goes out, when each starts and how long it takes, how its speed
 * changes on the way (its ramp) and how fast. With nothing picked it's the page: how long it shows, everything on it
 * coming in one after another, and how it gives way to the next page.
 *
 * Every way is a tile that plays itself while the pointer is on it (or it has the keyboard), worked out by the same
 * sums the page plays by (core's ./motion.ts), so a tile never shows a motion the page wouldn't make.
 *
 * With nothing picked it's also where the design's sound is (docs/designstudio.md, "Sound"): one under the whole
 * design, added from a file, with how loud it is, when in the design it starts, which part of it plays, how long it
 * fades in and out, what happens at its end and the design's, and its beat ("The music's beat"), found by listening
 * or typed, for the timeline to mark.
 */
import { layerName, type DesignLayer, type DesignPage } from '@hfos/core/addons/design/doc';
import {
  motionUnits,
  pageComesIn,
  pageSeconds,
  secondsShown,
  type MotionChange,
} from '@hfos/core/addons/design/film';
import {
  comesInFor,
  goesOutFor,
  inSeconds,
  isWordMotion,
  letterPose,
  lettersAt,
  MOTION_AT_MOST,
  MOTION_FOR_LEAST,
  MOTION_FOR_MOST,
  MOTION_IN_NAMES,
  MOTION_IN_SAYS,
  MOTION_INS,
  MOTION_LOOP_NAMES,
  MOTION_LOOP_SAYS,
  MOTION_LOOPS,
  MOTION_OUT_NAMES,
  MOTION_PACE_NAMES,
  MOTION_PACES,
  MOTION_RAMP_NAMES,
  MOTION_RAMP_SAYS,
  MOTION_RAMPS,
  motionSpan,
  PAGE_SECONDS_LEAST,
  PAGE_SECONDS_MOST,
  PAGE_TURN_NAMES,
  PAGE_TURN_SAYS,
  PAGE_TURNS,
  poseAt,
  THING_MOTIONS,
  turnPlan,
  WORD_MOTIONS,
  type Motion,
  type MotionIn,
  type MotionLoop,
  type MotionPace,
  type MotionRamp,
  type MotionStage,
  type PagePlaced,
  type PageTurn,
  type WordMotion,
} from '@hfos/core/addons/design/motion';
import {
  BEAT_BPM_LEAST,
  BEAT_BPM_MOST,
  SOUND_AT_MOST,
  SOUND_FADE_MOST,
  SOUND_FADE_SECONDS,
  SOUND_START_ROOM,
  soundEnd,
  soundHeard,
  soundSpan,
  type DesignSound,
  type SoundChange,
} from '@hfos/core/addons/design/sound';
import {
  CLIP_PLAYS_LEAST,
  clipFate,
  clipPlays,
  type ClipChange,
  type DesignClip,
} from '@hfos/core/addons/design/clips';
import { DESIGN_WORDS } from '@hfos/core/addons/design/words';
import { Ban, Music, Play, RotateCcw } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Segmented } from '@/components/ui/segmented';
import { cn } from '@/lib/utils';
import { SOUND_ACCEPT } from './sound';
import { FindFreeMusic, StockCredit, type FreeMusic } from './stock';

const M = DESIGN_WORDS.editor.motion;
const P = DESIGN_WORDS.editor.panel;
const S = DESIGN_WORDS.editor.sound;
const C = DESIGN_WORDS.editor.clip;

export interface MotionActions {
  /** How what's picked moves: a part given replaces that part, null takes it off. */
  change(change: MotionChange): void;
  /** Everything on the page comes in this way, one after another; null takes that off them all. */
  animatePage(kind: MotionIn | null): void;
  /** How long the page shows, or how it gives way to the next. */
  timePage(change: { readonly seconds?: number; readonly turn?: PageTurn | null }): void;
  /** Plays the page that's showing, on its own. */
  playPage(): void;
}

/** The design's sound, as the panel shows it, and what can be done with it. */
export interface SoundPanel {
  /** The sound the design has now. */
  readonly now: DesignSound | undefined;
  /** Its file isn't there anymore: it can be added again, or taken off. */
  readonly gone: boolean;
  /** A file that was just picked is being kept. */
  readonly adding: boolean;
  /** Whether this person may add a file to the design's record. */
  readonly may: boolean;
  /** Takes the file a person picked as the design's sound, in place of any it has. */
  add(file: File): void;
  /** How the sound is played. */
  change(change: SoundChange): void;
  /** The sound is being listened to for its beat. */
  readonly finding: boolean;
  /** Listens to the sound for its beat, and marks the one it finds in place of any it has. */
  findBeat(): void;
  remove(): void;
  /** Free music (./stock.tsx), for someone who may add a file: offered where it's set up. */
  readonly free?: FreeMusic | undefined;
}

/** A video clip that's picked, as the panel shows it, and what can be done with it. */
export interface ClipPanel {
  /** Its file isn't there anymore: its still shows, and nothing plays. */
  gone(clip: DesignClip): boolean;
  /** Which part of it plays, and whether it starts again. */
  change(change: ClipChange): void;
}

// ------------------------------------------------------------------------------------------------ a tile that plays

type Part = 'in' | 'loop' | 'out';

/** The small page a tile's sample moves on: big enough that a short move can be seen in a tile. */
const TILE_PAGE = { width: 150, height: 150 };
/** What does something while it shows moves less far, so its small page is bigger. */
const LOOP_PAGE = { width: 400, height: 400 };
const SAMPLE = 22;
const REST_BEFORE = 0.25;
const REST_AFTER = 0.9;

/** What a way for words shows in its tile: the pieces it brings in one after another. */
const PIECES: Readonly<Record<WordMotion, readonly string[]>> = {
  type: ['A', 'b', 'c'],
  letters: ['A', 'b', 'c'],
  hop: ['A', 'b', 'c'],
  words: ['one', 'two'],
  lines: ['one', 'two'],
};

/** How long a ramp's sample takes to come in: long enough for its speed to be seen changing. */
const RAMP_TAKES = 1.3;

/**
 * One way's sample: a small square, or a few letters for a way that's for words, played over and over while `live`.
 * With `ramp` it's a ramp's sample: the way comes in slowly enough to see its speed change. `null` is the way's own.
 */
function Sample({
  part,
  kind,
  live,
  ramp,
}: {
  part: Part;
  kind: MotionIn | MotionLoop;
  live: boolean;
  ramp?: MotionRamp | null;
}) {
  const box = useRef<HTMLSpanElement>(null);
  const words = part !== 'loop' && isWordMotion(kind) ? kind : null;
  const pieces = words ? PIECES[words] : null;
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const letters = [...el.querySelectorAll<HTMLElement>('[data-piece]')];
    const rest = () => {
      el.style.transform = '';
      el.style.opacity = '';
      for (const l of letters) {
        l.style.transform = '';
        l.style.opacity = '';
      }
    };
    if (!live) {
      rest();
      return;
    }
    const n = letters.length;
    const units = n ? { letters: n, words: n, lines: n } : undefined;
    const motion: Motion =
      part === 'loop'
        ? { loop: kind as MotionLoop }
        : part === 'in'
          ? {
              in: kind as MotionIn,
              at: REST_BEFORE,
              ...(ramp !== undefined ? { inFor: RAMP_TAKES } : {}),
              ...(ramp ? { ramp } : {}),
            }
          : { out: kind as MotionIn };
    const takes =
      part === 'loop'
        ? 0
        : ramp !== undefined
          ? RAMP_TAKES
          : inSeconds(kind as MotionIn, 'medium', units);
    // Its small page shows just long enough: it comes in and rests, or rests and goes out.
    const seconds =
      part === 'loop' ? 1e6 : part === 'in' ? REST_BEFORE + takes + REST_AFTER : 0.6 + takes;
    const round = part === 'loop' ? Infinity : part === 'in' ? seconds : seconds + 0.5;
    const page = part === 'loop' ? LOOP_PAGE : TILE_PAGE;
    const on: MotionStage = {
      page,
      seconds,
      width: SAMPLE,
      height: SAMPLE,
      ...(units ? { units } : {}),
    };
    const thing = {
      x: page.width * 0.2,
      y: (page.height - SAMPLE) / 2,
      rotation: 0,
      kind: n ? 'text' : 'shape',
      motion,
    };
    let frame = 0;
    const began = performance.now();
    const tick = (time: number) => {
      const t = ((time - began) / 1000) % round;
      const pose = poseAt(thing, t, on);
      el.style.transform = `translate(${pose.dx + pose.lx}px, ${pose.dy + pose.ly}px) rotate(${pose.turn}deg) scale(${pose.sx}, ${pose.sy})`;
      el.style.opacity = String(pose.alpha);
      const play = n ? lettersAt(thing, t, on) : null;
      letters.forEach((l, i) => {
        const at = play ? letterPose(play, i, n, 16) : null;
        l.style.transform = at ? `translateY(${at.dy}px)` : '';
        l.style.opacity = at ? String(at.alpha) : '';
      });
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      rest();
    };
  }, [live, part, kind, ramp]);
  return (
    <span className="flex h-10 items-center justify-center overflow-hidden rounded-[5px] border border-border bg-card-2">
      {pieces ? (
        <span
          ref={box}
          className={cn(
            'flex font-bold leading-none text-accent',
            words === 'lines' ? 'flex-col items-center gap-0.5 text-[11px]' : 'items-baseline',
            words === 'words' ? 'gap-1 text-[12px]' : words === 'lines' ? '' : 'text-[17px]',
          )}
          aria-hidden
        >
          {pieces.map((piece, i) => (
            <span key={i} data-piece className="inline-block">
              {piece}
            </span>
          ))}
        </span>
      ) : (
        <span
          ref={box}
          className="block rounded-[5px] bg-accent"
          style={{ width: SAMPLE, height: SAMPLE }}
          aria-hidden
        />
      )}
    </span>
  );
}

const TURN_FRAME = { width: 46, height: 30 };

/** One way of going to the next page: two small pages, one giving way to the other, over and over while `live`. */
function TurnSample({ kind, live }: { kind: PageTurn; live: boolean }) {
  const from = useRef<HTMLSpanElement>(null);
  const to = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const a = from.current;
    const b = to.current;
    if (!a || !b) return;
    const put = (el: HTMLElement, how: PagePlaced | null, top: boolean) => {
      el.style.transform = how ? `translate(${how.x}px, ${how.y}px) scale(${how.scale})` : '';
      el.style.opacity = how ? String(how.alpha) : '';
      el.style.clipPath = how?.clip ? `inset(0 ${TURN_FRAME.width - how.clip.width}px 0 0)` : '';
      el.style.zIndex = top ? '1' : '0';
    };
    const rest = () => {
      put(a, null, true);
      put(b, null, false);
    };
    if (!live) {
      rest();
      return;
    }
    let frame = 0;
    const began = performance.now();
    const tick = (time: number) => {
      // A moment on this page, the turn, a moment on the next.
      const t = ((time - began) / 1000) % 2.1;
      const plan = turnPlan(kind, (t - 0.4) / 0.9, TURN_FRAME);
      put(a, plan.from, plan.top === 'from');
      put(b, plan.to, plan.top === 'to');
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      rest();
    };
  }, [live, kind]);
  const sheet = 'absolute inset-0 origin-top-left rounded-[3px]';
  return (
    <span className="flex h-10 items-center justify-center rounded-[5px] border border-border bg-card-2">
      <span className="relative block overflow-hidden rounded-[3px]" style={TURN_FRAME} aria-hidden>
        <span ref={to} className={cn(sheet, 'bg-accent')} />
        <span ref={from} className={cn(sheet, 'bg-border-strong')} style={{ zIndex: 1 }} />
      </span>
    </span>
  );
}

/** A tile for one way: its sample, playing while the pointer is on it or it has the keyboard, and its name. */
function Tile({
  on,
  name,
  says,
  onPick,
  testId,
  children,
}: {
  on: boolean;
  name: string;
  /** What it does, in a few words: said on hover and read out. */
  says?: string;
  onPick: () => void;
  testId: string;
  children: (live: boolean) => ReactNode;
}) {
  const [live, setLive] = useState(false);
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={says ? M.tile(name, says) : name}
      title={says ? M.tile(name, says) : name}
      onClick={onPick}
      onPointerEnter={() => setLive(true)}
      onPointerLeave={() => setLive(false)}
      onFocus={() => setLive(true)}
      onBlur={() => setLive(false)}
      className={cn(
        'flex flex-col items-stretch gap-1 rounded-control border p-1 text-center text-[11.5px] leading-tight focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
        on
          ? 'border-accent bg-accent-soft font-medium text-accent-text'
          : 'border-border-strong bg-card text-text-2 hover:border-accent hover:bg-card-2 hover:text-text',
      )}
      data-testid={testId}
    >
      {children(live)}
      <span className="flex min-h-[26px] items-center justify-center">{name}</span>
    </button>
  );
}

const NoneSample = () => (
  <span className="flex h-10 items-center justify-center rounded-[5px] border border-border bg-card-2 text-text-3">
    <Ban className="h-4 w-4" aria-hidden />
  </span>
);

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-[12.5px] font-medium text-text">{title}</h3>
      {children}
    </section>
  );
}

const Hint = ({ children }: { children: ReactNode }) => (
  <p className="text-[12.5px] leading-snug text-text-3">{children}</p>
);

/**
 * A number of seconds someone types or steps: sent on once it's a number inside its limits. With `back`, the number
 * showing is one someone gave in place of the usual, and a small button beside it puts the usual back. `unit` is
 * what's written after it, for a number that isn't seconds: null for nothing.
 */
function Seconds({
  label,
  value,
  min,
  max,
  step,
  onChange,
  testId,
  back,
  unit = M.seconds,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  testId: string;
  back?: { readonly label: string; readonly onBack: () => void } | undefined;
  unit?: string | null;
}) {
  const id = useId();
  const shown = String(Math.round(value * 100) / 100);
  const [typed, setTyped] = useState(shown);
  useEffect(() => setTyped(shown), [shown]);
  return (
    <div className="flex items-center justify-between gap-2">
      <label htmlFor={id} className="text-[12.5px] text-text-2">
        {label}
      </label>
      <span className="flex items-center gap-1.5 text-[12.5px] text-text-3">
        {back ? (
          <button
            type="button"
            onClick={back.onBack}
            aria-label={back.label}
            title={back.label}
            className="flex h-7 w-7 items-center justify-center rounded-control text-text-3 hover:bg-card-2 hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
            data-testid={`${testId}-back`}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden />
          </button>
        ) : null}
        <input
          id={id}
          type="number"
          inputMode="decimal"
          min={min}
          max={max}
          step={step}
          value={typed}
          onChange={(e) => {
            setTyped(e.target.value);
            const n = Number(e.target.value);
            if (e.target.value.trim() !== '' && Number.isFinite(n) && n >= min && n <= max)
              onChange(Math.round(n * 100) / 100);
          }}
          onBlur={() => {
            const n = Number(typed);
            if (typed.trim() === '' || !Number.isFinite(n)) setTyped(shown);
            else {
              const kept = Math.round(Math.min(max, Math.max(min, n)) * 100) / 100;
              setTyped(String(kept));
              // Against what's showing, so a look at a time never changes it.
              if (kept !== Number(shown)) onChange(kept);
            }
          }}
          className="h-8 w-[72px] rounded-control border border-border-strong bg-card px-2 text-[13px] text-text focus:border-accent focus:outline-none focus:ring-[3px] focus:ring-ring"
          data-testid={testId}
        />
        {unit}
      </span>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ the sound

/** The design's sound: none yet and how to add one, or the one it has and how it's played. */
function Sound({ sound, total }: { sound: SoundPanel; total: number }) {
  const picker = useRef<HTMLInputElement>(null);
  const loud = useId();
  const now = sound.now;
  const pick = (
    <input
      ref={picker}
      type="file"
      accept={SOUND_ACCEPT}
      className="sr-only"
      tabIndex={-1}
      aria-hidden
      onChange={(e) => {
        const file = e.target.files?.[0];
        // Picking the same file again is still a pick.
        e.target.value = '';
        if (file) sound.add(file);
      }}
      data-testid="design-sound-file"
    />
  );
  const add = (words: string, testId: string) => (
    <Button
      variant="secondary"
      size="sm"
      loading={sound.adding}
      disabled={sound.adding}
      onClick={() => picker.current?.click()}
      className="self-start"
      data-testid={testId}
    >
      <Music className="h-3.5 w-3.5" aria-hidden />
      {sound.adding ? S.adding : words}
    </Button>
  );
  if (!now)
    return (
      <Section title={S.title}>
        <Hint>{S.hint}</Hint>
        {sound.may ? (
          <>
            {pick}
            <div className="flex flex-wrap items-center gap-2">
              {add(S.add, 'design-sound-add')}
              {sound.free ? <FindFreeMusic free={sound.free} disabled={sound.adding} /> : null}
            </div>
            <Hint>
              {S.kinds} {S.rights}
            </Hint>
          </>
        ) : (
          <Hint>{S.notYours}</Hint>
        )}
      </Section>
    );
  const span = soundSpan(now);
  const percent = Math.round((now.volume ?? 1) * 100);
  const at = now.at ?? 0;
  const from = now.from ?? 0;
  const heard = soundHeard(now, total);
  // What the fade out is when nobody has said: a second where the sound is cut short, none at its own end.
  const fadeOut = now.fade === false ? 0 : (now.fadeOut ?? (heard?.cut ? SOUND_FADE_SECONDS : 0));
  const note = !heard
    ? S.neverHeard(secondsShown(total))
    : !now.again && at + span < total - 0.05
      ? S.runsOut(secondsShown(at + span))
      : at + span > total + 0.05 && !now.again
        ? S.cutShort(secondsShown(total))
        : null;
  const hundredth = (n: number) => Math.round(n * 100) / 100;
  return (
    <Section title={S.title}>
      <p
        className="truncate text-[12.5px] text-text-2"
        title={now.name}
        data-testid="design-sound-name"
      >
        {S.file(now.name, secondsShown(now.seconds))}
      </p>
      {now.stock ? <StockCredit kind="song" /> : null}
      {sound.gone ? (
        <p className="text-[12.5px] leading-snug text-danger-text" data-testid="design-sound-gone">
          {S.gone}
        </p>
      ) : (
        <>
          <div>
            <div className="mb-1 flex items-baseline justify-between gap-2">
              <label htmlFor={loud} className="text-[12.5px] text-text-2">
                {S.volume}
              </label>
              <span className="text-[12px] tabular-nums text-text-3">{S.volumeSays(percent)}</span>
            </div>
            <input
              id={loud}
              type="range"
              min={0}
              max={100}
              step={5}
              value={percent}
              onChange={(e) => sound.change({ volume: Number(e.target.value) / 100 })}
              className="w-full accent-[var(--accent)]"
              data-testid="design-sound-volume"
            />
          </div>
          <div className="flex flex-col gap-1">
            <Seconds
              label={S.at}
              value={at}
              min={0}
              max={SOUND_AT_MOST}
              step={0.5}
              onChange={(to) => sound.change({ at: to })}
              testId="design-sound-at"
            />
            <Hint>{S.atHint}</Hint>
          </div>
          <div className="mt-2 flex flex-col gap-2">
            <h4 className="text-[12.5px] font-medium text-text">{S.part}</h4>
            <Seconds
              label={S.from}
              value={from}
              min={0}
              max={Math.max(0, hundredth(soundEnd(now) - SOUND_START_ROOM))}
              step={0.5}
              onChange={(to) => sound.change({ from: to })}
              testId="design-sound-from"
            />
            <Seconds
              label={S.to}
              value={soundEnd(now)}
              min={hundredth(from + SOUND_START_ROOM)}
              max={now.seconds}
              step={0.5}
              onChange={(to) => sound.change({ to: to >= now.seconds - 0.05 ? null : to })}
              testId="design-sound-to"
              back={
                now.to !== undefined
                  ? { label: S.ownEnd, onBack: () => sound.change({ to: null }) }
                  : undefined
              }
            />
            <Hint>{S.partHint}</Hint>
          </div>
          <div className="mt-2 flex flex-col gap-2">
            <h4 className="text-[12.5px] font-medium text-text">{S.fades}</h4>
            <Seconds
              label={S.fadeIn}
              value={now.fadeIn ?? 0}
              min={0}
              max={SOUND_FADE_MOST}
              step={0.5}
              onChange={(to) => sound.change({ fadeIn: to })}
              testId="design-sound-fade-in"
            />
            <Seconds
              label={S.fadeOut}
              value={fadeOut}
              min={0}
              max={SOUND_FADE_MOST}
              step={0.5}
              onChange={(to) => sound.change({ fadeOut: to })}
              testId="design-sound-fade-out"
            />
          </div>
          {at + span < total - 0.05 || now.again ? (
            <Checkbox
              label={S.again}
              checked={now.again === true}
              onChange={(e) => sound.change({ again: e.target.checked })}
              className="text-[12.5px] text-text-2"
              data-testid="design-sound-again"
            />
          ) : null}
          {note ? (
            <p className="text-[12.5px] leading-snug text-text-3" data-testid="design-sound-note">
              {note}
            </p>
          ) : null}
          <Beat sound={sound} now={now} />
        </>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {sound.may ? (
          <>
            {pick}
            {add(S.another, 'design-sound-another')}
            {sound.free ? <FindFreeMusic free={sound.free} disabled={sound.adding} /> : null}
          </>
        ) : null}
        <Button
          variant="secondary"
          size="sm"
          disabled={sound.adding}
          onClick={sound.remove}
          data-testid="design-sound-remove"
        >
          {S.remove}
        </Button>
      </div>
    </Section>
  );
}

/**
 * The sound's beat (docs/designstudio.md, "The music's beat"): none marked and how to find one, or how many a
 * minute and where the first falls, each a number to put right when the marks are off the music.
 */
function Beat({ sound, now }: { sound: SoundPanel; now: DesignSound }) {
  const beat = now.beat;
  const find = (words: string, testId: string) => (
    <Button
      variant="secondary"
      size="sm"
      loading={sound.finding}
      disabled={sound.finding}
      onClick={sound.findBeat}
      data-testid={testId}
    >
      {sound.finding ? S.beatFinding : words}
    </Button>
  );
  if (!beat)
    return (
      <div className="mt-2 flex flex-col gap-2" data-testid="design-sound-beat">
        <h4 className="text-[12.5px] font-medium text-text">{S.beat}</h4>
        <Hint>{S.beatHint}</Hint>
        <div className="flex flex-wrap items-center gap-2">
          {find(S.beatFind, 'design-sound-beat-find')}
          <Button
            variant="secondary"
            size="sm"
            disabled={sound.finding}
            // A beat to start from: the one most songs are near, from the sound's own start.
            onClick={() => sound.change({ beat: { bpm: 120, first: 0 } })}
            data-testid="design-sound-beat-mine"
          >
            {S.beatMine}
          </Button>
        </div>
      </div>
    );
  const to = (bpm: number) => sound.change({ beat: { bpm, first: beat.first } });
  return (
    <div className="mt-2 flex flex-col gap-2" data-testid="design-sound-beat">
      <h4 className="text-[12.5px] font-medium text-text">{S.beat}</h4>
      <Seconds
        label={S.bpm}
        value={beat.bpm}
        min={BEAT_BPM_LEAST}
        max={BEAT_BPM_MOST}
        step={1}
        onChange={to}
        testId="design-sound-bpm"
        unit={null}
      />
      {/* A song is often heard at half its beat, or twice it: one press puts that right. */}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button
          variant="ghost"
          size="sm"
          disabled={beat.bpm / 2 < BEAT_BPM_LEAST}
          onClick={() => to(beat.bpm / 2)}
          data-testid="design-sound-beat-half"
        >
          {S.beatHalf}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          disabled={beat.bpm * 2 > BEAT_BPM_MOST}
          onClick={() => to(beat.bpm * 2)}
          data-testid="design-sound-beat-double"
        >
          {S.beatDouble}
        </Button>
      </div>
      <Seconds
        label={S.beatFirst}
        value={beat.first}
        min={0}
        max={now.seconds}
        step={0.01}
        onChange={(first) => sound.change({ beat: { bpm: beat.bpm, first } })}
        testId="design-sound-beat-first"
      />
      <Hint>{S.beatFirstHint}</Hint>
      <div className="flex flex-wrap items-center gap-2">
        {find(S.beatAgain, 'design-sound-beat-find')}
        <Button
          variant="secondary"
          size="sm"
          disabled={sound.finding}
          onClick={() => sound.change({ beat: null })}
          data-testid="design-sound-beat-off"
        >
          {S.beatOff}
        </Button>
      </div>
    </div>
  );
}

/** What they all say, when they all say the same; `undefined` when they don't. `null` is all of them saying nothing. */
function shared<T>(all: readonly (T | undefined)[]): T | null | undefined {
  const first = all[0];
  return all.every((v) => v === first) ? (first ?? null) : undefined;
}

// ------------------------------------------------------------------------------------------------ the panel

/**
 * A video clip that's picked (docs/designstudio.md, "Video clips"): which part of it plays, whether it starts again,
 * and what becomes of it on its page, which core works out (`clipFate`). `plays` is how long the page has to itself,
 * and `lead` the turn that brings it: the page's own seconds are the two together.
 */
function Clip({
  clip,
  panel,
  plays,
  lead,
  actions,
}: {
  clip: DesignClip;
  panel: ClipPanel;
  plays: number;
  lead: number;
  actions: MotionActions;
}) {
  const part = clipPlays(clip);
  const fate = clipFate(clip, plays);
  const hundredth = (n: number) => Math.round(n * 100) / 100;
  // As long as the page can show to fit the part that plays: a page shows for a second at least.
  const fitted = hundredth(
    Math.min(PAGE_SECONDS_MOST, Math.max(PAGE_SECONDS_LEAST, part.seconds + lead)),
  );
  const fits = Math.abs(fitted - (plays + lead)) < 0.05;
  const note =
    fate.kind === 'fits'
      ? C.fits
      : fate.kind === 'cut'
        ? C.cut(secondsShown(plays), secondsShown(fate.unseen))
        : fate.kind === 'held'
          ? C.held(secondsShown(fate.from))
          : C.againSays(fate.times);
  return (
    <Section title={C.title}>
      <p
        className="truncate text-[12.5px] text-text-2"
        title={clip.name}
        data-testid="design-clip-name"
      >
        {C.file(clip.name, secondsShown(clip.seconds))}
      </p>
      {clip.stock ? <StockCredit kind="video" /> : null}
      {panel.gone(clip) ? (
        <p className="text-[12.5px] leading-snug text-danger-text" data-testid="design-clip-gone">
          {C.gone}
        </p>
      ) : (
        <>
          <div className="flex flex-col gap-2">
            <h4 className="text-[12.5px] font-medium text-text">{C.part}</h4>
            <Seconds
              label={C.from}
              value={part.from}
              min={0}
              max={Math.max(0, hundredth(part.to - CLIP_PLAYS_LEAST))}
              step={0.5}
              onChange={(start) => panel.change({ start })}
              testId="design-clip-from"
            />
            <Seconds
              label={C.to}
              value={part.to}
              min={hundredth(part.from + CLIP_PLAYS_LEAST)}
              max={clip.seconds}
              step={0.5}
              onChange={(to) => panel.change({ end: to >= clip.seconds - 0.05 ? null : to })}
              testId="design-clip-to"
              back={
                clip.end !== undefined
                  ? { label: C.ownEnd, onBack: () => panel.change({ end: null }) }
                  : undefined
              }
            />
            <Hint>{C.partHint}</Hint>
          </div>
          {fate.kind === 'held' || fate.kind === 'again' ? (
            <Checkbox
              label={C.again}
              checked={clip.again === true}
              onChange={(e) => panel.change({ again: e.target.checked })}
              className="text-[12.5px] text-text-2"
              data-testid="design-clip-again"
            />
          ) : null}
          <p className="text-[12.5px] leading-snug text-text-3" data-testid="design-clip-note">
            {C.starts} {note}
          </p>
          {(fate.kind === 'cut' || fate.kind === 'held') && !fits ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => actions.timePage({ seconds: fitted })}
              className="self-start"
              data-testid="design-clip-page"
            >
              {C.pageToClip(secondsShown(hundredth(fitted - lead)))}
            </Button>
          ) : null}
          <Hint>{C.silent}</Hint>
        </>
      )}
    </Section>
  );
}

export function MotionPanel({
  page,
  plays,
  last,
  total,
  picked,
  actions,
  sound,
  clip,
}: {
  /** The page that's showing. */
  page: DesignPage;
  /** How long it has to itself when the design plays: what its things are timed in. */
  plays: number;
  /** Whether it's the design's last page: there's no next page for it to give way to. */
  last: boolean;
  /** How long the whole design plays, in seconds. */
  total: number;
  /** What's picked on it, bottom to top. */
  picked: readonly DesignLayer[];
  actions: MotionActions;
  /** The design's sound: left out where the API it reached keeps none. */
  sound?: SoundPanel | undefined;
  /** What a video clip that's picked can be told: left out where the API it reached keeps no clips. */
  clip?: ClipPanel | undefined;
}) {
  const play = (
    <Button
      variant="secondary"
      size="sm"
      onClick={actions.playPage}
      className="self-start"
      data-testid="design-motion-play-page"
    >
      <Play className="h-3.5 w-3.5" aria-hidden />
      {M.playPage}
    </Button>
  );
  if (!picked.length) {
    const all = pageComesIn(page);
    return (
      <div className="flex flex-col gap-4" data-testid="design-motion-page">
        <div>
          <h2 className="text-[13.5px] font-semibold text-text">{P.nothing}</h2>
          <p className="mt-1 text-[12.5px] leading-snug text-text-3">{M.hint}</p>
        </div>
        <Section title={M.page}>
          <Seconds
            label={M.pageShows}
            value={pageSeconds(page)}
            min={PAGE_SECONDS_LEAST}
            max={PAGE_SECONDS_MOST}
            step={0.5}
            onChange={(seconds) => actions.timePage({ seconds })}
            testId="design-motion-page-seconds"
          />
        </Section>
        <Section title={M.pageAll}>
          {page.layers.length ? (
            <>
              <Hint>{M.pageAllHint}</Hint>
              <div className="grid grid-cols-3 gap-1.5">
                <Tile
                  on={all === null && !page.layers.some((l) => l.motion?.in)}
                  name={M.none}
                  onPick={() => actions.animatePage(null)}
                  testId="design-motion-all-none"
                >
                  {() => <NoneSample />}
                </Tile>
                {MOTION_INS.map((kind) => (
                  <Tile
                    key={kind}
                    on={all === kind}
                    name={MOTION_IN_NAMES[kind]}
                    says={MOTION_IN_SAYS[kind]}
                    onPick={() => actions.animatePage(kind)}
                    testId={`design-motion-all-${kind}`}
                  >
                    {(live) => <Sample part="in" kind={kind} live={live} />}
                  </Tile>
                ))}
              </div>
            </>
          ) : (
            <Hint>{M.pageEmpty}</Hint>
          )}
        </Section>
        <Section title={M.turn}>
          {last ? (
            <Hint>{M.turnLast}</Hint>
          ) : (
            <div className="grid grid-cols-3 gap-1.5">
              <Tile
                on={!page.turn}
                name={M.none}
                onPick={() => actions.timePage({ turn: null })}
                testId="design-motion-turn-none"
              >
                {() => <NoneSample />}
              </Tile>
              {PAGE_TURNS.map((kind) => (
                <Tile
                  key={kind}
                  on={page.turn === kind}
                  name={PAGE_TURN_NAMES[kind]}
                  says={PAGE_TURN_SAYS[kind]}
                  onPick={() => actions.timePage({ turn: kind })}
                  testId={`design-motion-turn-${kind}`}
                >
                  {(live) => <TurnSample kind={kind} live={live} />}
                </Tile>
              ))}
            </div>
          )}
        </Section>
        {sound ? (
          <div className="border-t border-border pt-3">
            <Sound sound={sound} total={total} />
          </div>
        ) : null}
        <div className="flex flex-col gap-2 border-t border-border pt-3">
          <p className="text-[12.5px] text-text-2" data-testid="design-motion-whole">
            {M.whole(secondsShown(total))}
          </p>
          {play}
          <Hint>{M.stills}</Hint>
        </div>
      </div>
    );
  }

  const someWords = picked.some((l) => l.kind === 'text');
  /** The one thing picked, when it's the only one. */
  const one = picked.length === 1 ? picked[0] : undefined;
  const comesIn = shared(picked.map((l) => l.motion?.in));
  const loop = shared(picked.map((l) => l.motion?.loop));
  const goesOut = shared(picked.map((l) => l.motion?.out));
  const pace = shared(picked.map((l): MotionPace => l.motion?.pace ?? 'medium'));
  const anyMotion = picked.some((l) => l.motion);
  // The times showing are the first one's that has them; a time typed is given to every one picked.
  const firstIn = picked.find((l) => l.motion?.in);
  const firstOut = picked.find((l) => l.motion?.out);
  const startsAt = firstIn?.motion?.at ?? 0;
  const ramped = picked.filter((l) => l.motion?.in || l.motion?.out);
  const ramp = shared(ramped.map((l) => l.motion?.ramp));
  // A ramp's tile plays the way that's picked, when everything picked comes in the same way that isn't for words.
  const rampWay: MotionIn = comesIn && !isWordMotion(comesIn) ? comesIn : 'fly';
  const ways = (part: 'in' | 'out', now: MotionIn | null | undefined) => {
    const names = part === 'in' ? MOTION_IN_NAMES : MOTION_OUT_NAMES;
    const tiles = (kinds: readonly MotionIn[]) =>
      kinds.map((kind) => (
        <Tile
          key={kind}
          on={now === kind}
          name={names[kind]}
          {...(part === 'in' ? { says: MOTION_IN_SAYS[kind] } : {})}
          onPick={() => actions.change({ [part]: kind })}
          testId={`design-motion-${part}-${kind}`}
        >
          {(live) => <Sample part={part} kind={kind} live={live} />}
        </Tile>
      ));
    return (
      <>
        <div className="grid grid-cols-3 gap-1.5">
          <Tile
            on={now === null}
            name={M.none}
            onPick={() => actions.change({ [part]: null })}
            testId={`design-motion-${part}-none`}
          >
            {() => <NoneSample />}
          </Tile>
          {tiles(THING_MOTIONS)}
        </div>
        {someWords ? (
          <>
            <p className="text-[12px] text-text-3">{M.forWords}</p>
            <div className="grid grid-cols-3 gap-1.5">{tiles(WORD_MOTIONS)}</div>
          </>
        ) : null}
      </>
    );
  };
  return (
    <div className="flex flex-col gap-4" data-testid="design-motion-thing">
      <h2
        className="truncate text-[13.5px] font-semibold text-text"
        data-testid="design-motion-for"
      >
        {picked.length === 1 ? layerName(picked[0]!) : M.several(picked.length)}
      </h2>
      {clip && one?.kind === 'image' && one.picture.from === 'clip' ? (
        <div className="border-b border-border pb-3">
          <Clip
            clip={one.picture}
            panel={clip}
            plays={plays}
            lead={Math.max(0, pageSeconds(page) - plays)}
            actions={actions}
          />
        </div>
      ) : null}
      <Section title={M.comesIn}>
        {ways('in', comesIn)}
        {firstIn ? (
          <>
            <Seconds
              label={M.startsAfter}
              value={startsAt}
              min={0}
              max={MOTION_AT_MOST}
              step={0.1}
              onChange={(at) => actions.change({ at })}
              testId="design-motion-at"
            />
            <Seconds
              label={M.takes}
              value={comesInFor(firstIn.motion, motionUnits(firstIn))}
              min={MOTION_FOR_LEAST}
              max={MOTION_FOR_MOST}
              step={0.1}
              onChange={(inFor) => actions.change({ inFor })}
              testId="design-motion-takes-in"
              back={
                firstIn.motion?.inFor !== undefined
                  ? { label: M.ownTime, onBack: () => actions.change({ inFor: null }) }
                  : undefined
              }
            />
          </>
        ) : null}
      </Section>
      <Section title={M.whileShown}>
        <div className="grid grid-cols-3 gap-1.5">
          <Tile
            on={loop === null}
            name={M.none}
            onPick={() => actions.change({ loop: null })}
            testId="design-motion-loop-none"
          >
            {() => <NoneSample />}
          </Tile>
          {MOTION_LOOPS.map((kind) => (
            <Tile
              key={kind}
              on={loop === kind}
              name={MOTION_LOOP_NAMES[kind]}
              says={MOTION_LOOP_SAYS[kind]}
              onPick={() => actions.change({ loop: kind })}
              testId={`design-motion-loop-${kind}`}
            >
              {(live) => <Sample part="loop" kind={kind} live={live} />}
            </Tile>
          ))}
        </div>
      </Section>
      <Section title={M.goesOut}>
        {ways('out', goesOut)}
        {firstOut ? (
          <>
            <Seconds
              label={M.startsAfter}
              value={motionSpan(firstOut.motion, plays, motionUnits(firstOut)).outFrom}
              min={MOTION_FOR_LEAST}
              max={MOTION_AT_MOST}
              step={0.1}
              onChange={(outAt) => actions.change({ outAt })}
              testId="design-motion-leaves-at"
              back={
                firstOut.motion?.outAt !== undefined
                  ? { label: M.atTheEnd, onBack: () => actions.change({ outAt: null }) }
                  : undefined
              }
            />
            <Seconds
              label={M.takes}
              value={goesOutFor(firstOut.motion, motionUnits(firstOut))}
              min={MOTION_FOR_LEAST}
              max={MOTION_FOR_MOST}
              step={0.1}
              onChange={(outFor) => actions.change({ outFor })}
              testId="design-motion-takes-out"
              back={
                firstOut.motion?.outFor !== undefined
                  ? { label: M.ownTime, onBack: () => actions.change({ outFor: null }) }
                  : undefined
              }
            />
          </>
        ) : null}
      </Section>
      {ramped.length ? (
        <Section title={M.ramp}>
          <Hint>{M.rampHint}</Hint>
          <div className="grid grid-cols-3 gap-1.5">
            <Tile
              on={ramp === null}
              name={M.rampOwn}
              says={M.rampOwnSays}
              onPick={() => actions.change({ ramp: null })}
              testId="design-motion-ramp-own"
            >
              {(live) => <Sample part="in" kind={rampWay} ramp={null} live={live} />}
            </Tile>
            {MOTION_RAMPS.map((kind) => (
              <Tile
                key={kind}
                on={ramp === kind}
                name={MOTION_RAMP_NAMES[kind]}
                says={MOTION_RAMP_SAYS[kind]}
                onPick={() => actions.change({ ramp: kind })}
                testId={`design-motion-ramp-${kind}`}
              >
                {(live) => <Sample part="in" kind={rampWay} ramp={kind} live={live} />}
              </Tile>
            ))}
          </div>
        </Section>
      ) : null}
      {anyMotion ? (
        <Section title={M.pace}>
          <Segmented<MotionPace | 'mixed'>
            fill
            value={pace ?? 'mixed'}
            onChange={(to) => {
              if (to !== 'mixed') actions.change({ pace: to });
            }}
            ariaLabel={M.pace}
            options={MOTION_PACES.map((p) => ({
              value: p,
              label: MOTION_PACE_NAMES[p],
              testId: `design-motion-pace-${p}`,
            }))}
          />
        </Section>
      ) : null}
      <div className="flex flex-col gap-2 border-t border-border pt-3">{play}</div>
    </div>
  );
}
