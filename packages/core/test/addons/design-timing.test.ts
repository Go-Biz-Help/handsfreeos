/**
 * Design Studio's part 17a (docs/designstudio.md, "Exact timing"), with no database and no browser: when things
 * move, to the hundredth of a second, and when the sound is heard. What's checked is what a person would notice: a way in
 * takes as long as it's told and a way out starts when it's told; a time nobody gave is the way's own, as it always
 * was; a ramp changes how the speed goes and never where a thing starts or lands; a sound starts when it's told to in
 * the design, plays the part of itself it's told to, and fades in and out over the seconds it's given; a sound that
 * plays to its own end isn't faded unless someone asks; and the Assistant can set all of it and read it back.
 */
import { describe, expect, it } from 'vitest';
import { blankDoc, DesignDoc, type DesignLayer } from '../../src/addons/design/doc';
import {
  motionChanged,
  motionLook,
  motionUnits,
  pagePlays,
  withPageTimed,
  withSound,
} from '../../src/addons/design/film';
import {
  comesInFor,
  goesOutFor,
  inSeconds,
  lettersAt,
  Motion,
  MOTION_FOR_LEAST,
  MOTION_FOR_MOST,
  MOTION_INS,
  MOTION_RAMP_NAMES,
  MOTION_RAMP_SAYS,
  MOTION_RAMPS,
  motionSpan,
  poseAt,
  rampTime,
  REST,
  tidyMotion,
  TURN_SECONDS,
  type MotionStage,
  type MovingThing,
} from '../../src/addons/design/motion';
import { DesignStep as DesignStepSchema, type DesignStep } from '../../src/addons/design/schemas';
import { DESIGN_SIZES, pageSizeOf } from '../../src/addons/design/sizes';
import {
  DesignSound,
  SOUND_AT_MOST,
  SOUND_FADE_MOST,
  soundAt,
  soundChanged,
  soundEnd,
  soundFades,
  soundFadeFrom,
  soundHeard,
  soundParts,
  soundRamps,
  soundSpan,
  soundVolumeAt,
  tidySound,
} from '../../src/addons/design/sound';
import {
  applySteps,
  outlineOf,
  soundToRead,
  StepRefused,
  type StepsContext,
} from '../../src/addons/design/steps';
import { newShape, newText, withLayer } from '../../src/addons/design/things';
import { DESIGN_STEP_WORDS, DESIGN_WORDS } from '../../src/addons/design/words';

const PAGE = pageSizeOf(DESIGN_SIZES.find((s) => s.key === 'square')!);

const on = (over: Partial<MotionStage> = {}): MotionStage => ({
  page: PAGE,
  seconds: 5,
  width: 200,
  height: 100,
  ...over,
});
const thing = (motion?: Motion, over: Partial<MovingThing> = {}): MovingThing => ({
  x: 400,
  y: 450,
  rotation: 0,
  kind: 'shape',
  ...(motion ? { motion } : {}),
  ...over,
});
const box = (over: Partial<DesignLayer> = {}): DesignLayer =>
  ({ ...newShape(PAGE, 'rect', '#2d69d8'), ...over }) as DesignLayer;
const docOf = (...layers: DesignLayer[]): DesignDoc =>
  layers.reduce((d, l) => withLayer(d, l), blankDoc());
const thingIn = (doc: DesignDoc, id: string): DesignLayer =>
  doc.pages.flatMap((p) => p.layers).find((l) => l.id === id)!;

const FILE = '0b0f6f0e-6c1c-4c57-9d59-6f1d0a2f8a11';
const jingle = (more: Partial<DesignSound> = {}): DesignSound => ({
  file: FILE,
  name: 'Jingle.mp3',
  seconds: 12,
  ...more,
});

// ------------------------------------------------------------------------------------------------ how long, and when

describe('how long a thing takes to come in and go out', () => {
  it('is the way’s own time at its pace, until it’s told one', () => {
    expect(comesInFor({ in: 'fade' })).toBe(inSeconds('fade'));
    expect(comesInFor({ in: 'fade', pace: 'slow' })).toBe(inSeconds('fade', 'slow'));
    expect(comesInFor({ in: 'fade', pace: 'slow', inFor: 2 })).toBe(2);
    expect(goesOutFor({ out: 'drop', outFor: 0.3 })).toBe(0.3);
    expect(goesOutFor({ out: 'drop' })).toBe(inSeconds('drop'));
    // Nothing to time: no time.
    expect(comesInFor({ loop: 'pulse' })).toBe(0);
    expect(goesOutFor(undefined)).toBe(0);
  });

  it('comes in for exactly as long as it’s told, from when it’s told', () => {
    const span = motionSpan({ in: 'rise', at: 1.2, inFor: 2.5 }, 8);
    expect(span.inFrom).toBe(1.2);
    expect(span.inTo).toBeCloseTo(3.7, 9);
    // Still hidden a moment before, moving in the middle, at rest the moment it ends.
    const m: Motion = { in: 'rise', at: 1.2, inFor: 2.5 };
    expect(poseAt(thing(m), 1.19, on({ seconds: 8 })).alpha).toBe(0);
    expect(poseAt(thing(m), 2.4, on({ seconds: 8 })).dy).toBeGreaterThan(0);
    expect(poseAt(thing(m), 3.7, on({ seconds: 8 }))).toMatchObject({ dy: 0, alpha: 1 });
  });

  it('goes out when it’s told to, for as long as it’s told, and is gone from then on', () => {
    const m: Motion = { out: 'fade', outAt: 2, outFor: 1 };
    expect(motionSpan(m, 5)).toMatchObject({ outFrom: 2, outTo: 3 });
    expect(poseAt(thing(m), 1.9, on()).alpha).toBe(1);
    expect(poseAt(thing(m), 2.5, on()).alpha).toBeCloseTo(0.5, 6);
    // Gone, and it stays gone until the page ends.
    for (const t of [3, 3.5, 4.99]) expect(poseAt(thing(m), t, on()).alpha).toBe(0);
  });

  it('told only how long going out takes, it has still just gone as the page ends', () => {
    expect(motionSpan({ out: 'fade', outFor: 2 }, 5)).toMatchObject({ outFrom: 3, outTo: 5 });
  });

  it('never starts going out before it has come in, or after the page has ended', () => {
    const early = motionSpan({ in: 'fade', at: 1, inFor: 2, out: 'fade', outAt: 0.5 }, 6);
    expect(early.outFrom).toBe(early.inTo);
    const late = motionSpan({ out: 'fade', outAt: 20, outFor: 1 }, 4);
    expect(late.outFrom).toBeLessThan(4);
    expect(late.outTo).toBe(4);
  });

  it('a time nobody gave leaves everything as it was', () => {
    for (const kind of MOTION_INS) {
      const m: Motion = { in: kind, at: 0.3, out: kind };
      const span = motionSpan(m, 5);
      expect(span.inTo).toBeCloseTo(0.3 + inSeconds(kind), 9);
      expect(span.outFrom).toBeCloseTo(Math.max(span.inTo, 5 - inSeconds(kind)), 9);
      expect(span.outTo).toBe(5);
    }
  });

  it('words told how long take that long, however many letters there are', () => {
    const long = newText(PAGE, 'heading', {
      text: 'A very long line of words indeed',
      font: 'Inter',
    });
    const m: Motion = { in: 'letters', inFor: 1 };
    expect(comesInFor(m, motionUnits(long))).toBe(1);
    expect(motionSpan(m, 5, motionUnits(long)).inTo).toBe(1);
    expect(motionUnits(box())).toBeUndefined();
  });
});

describe('what a drawing keeps of a thing’s timing', () => {
  it('is to a hundredth of a second, inside its limits, and only with something to time', () => {
    expect(MOTION_FOR_LEAST).toBe(0.1);
    expect(MOTION_FOR_MOST).toBe(10);
    expect(
      tidyMotion({ in: 'fade', inFor: 1.264, out: 'fade', outAt: 3.146, outFor: 0.04 }),
    ).toEqual({
      in: 'fade',
      out: 'fade',
      inFor: 1.26,
      outAt: 3.15,
      outFor: 0.1,
    });
    expect(tidyMotion({ in: 'fade', inFor: 99 })).toEqual({ in: 'fade', inFor: 10 });
    // A time for a way that isn't there is dropped with it.
    expect(tidyMotion({ in: 'fade', outAt: 2, outFor: 1 })).toEqual({ in: 'fade' });
    expect(tidyMotion({ out: 'fade', inFor: 2 })).toEqual({ out: 'fade' });
    expect(tidyMotion({ loop: 'pulse', inFor: 2, outFor: 1, ramp: 'up' })).toEqual({
      loop: 'pulse',
    });
    // 0 isn't a time: it's the way's own.
    expect(tidyMotion({ in: 'fade', inFor: 0, out: 'fade', outAt: 0, outFor: 0 })).toEqual({
      in: 'fade',
      out: 'fade',
    });
  });

  it('is part of a thing’s motion, and a drawing from before has none of it', () => {
    expect(Motion.safeParse({ in: 'pop', inFor: 2, ramp: 'both' }).success).toBe(true);
    expect(Motion.safeParse({ in: 'pop', inFor: 11 }).success).toBe(false);
    expect(Motion.safeParse({ in: 'pop', ramp: 'sideways' }).success).toBe(false);
    expect(Motion.parse({ in: 'pop', at: 0.4 })).toEqual({ in: 'pop', at: 0.4 });
  });

  it('is changed a part at a time, and null puts the way’s own back', () => {
    const l = box({ motion: { in: 'pop', out: 'fade' } });
    const timed = motionChanged(l, { inFor: 2, outAt: 3, outFor: 0.5, ramp: 'up' });
    expect(timed).toEqual({ in: 'pop', out: 'fade', inFor: 2, outAt: 3, outFor: 0.5, ramp: 'up' });
    const back = motionChanged({ ...l, motion: timed }, { inFor: null, outAt: null, ramp: null });
    expect(back).toEqual({ in: 'pop', out: 'fade', outFor: 0.5 });
    // Taking the way off takes its times with it.
    expect(motionChanged({ ...l, motion: timed }, { out: null })).toEqual({
      in: 'pop',
      inFor: 2,
      ramp: 'up',
    });
  });

  it('a look at a change to when a thing leaves is the part where it leaves', () => {
    const l = box({ motion: { in: 'pop', out: 'fade', outAt: 2, outFor: 1 } });
    const look = motionLook([l], 5, { outAt: 2 })!;
    expect(look[0]).toBeLessThan(2);
    expect(look[1]).toBeGreaterThan(3);
    expect(look[1]).toBeLessThanOrEqual(5);
  });
});

// ------------------------------------------------------------------------------------------------ ramps

describe('a ramp', () => {
  it('is one of these, by keys that drawings and the Assistant keep', () => {
    expect([...MOTION_RAMPS]).toEqual(['steady', 'up', 'down', 'both']);
    for (const ramp of MOTION_RAMPS) {
      expect(MOTION_RAMP_NAMES[ramp]).toBeTruthy();
      expect(MOTION_RAMP_SAYS[ramp]).toBeTruthy();
    }
    expect(MOTION_RAMP_NAMES.up).toBe('Speeds up');
    expect(MOTION_RAMP_NAMES.down).toBe('Slows down');
  });

  it('never changes where a thing starts or lands, whatever the way', () => {
    for (const kind of MOTION_INS)
      for (const ramp of MOTION_RAMPS) {
        const m: Motion = { in: kind, inFor: 1, ramp };
        const words = { kind: 'text' as const };
        const landed = poseAt(thing(m, words), 1, on());
        for (const [key, value] of Object.entries(REST))
          expect(
            (landed as unknown as Record<string, number>)[key],
            `${kind} ${ramp} ${key}`,
          ).toBeCloseTo(value, 6);
        expect(poseAt(thing(m, words), -0.01, on()).alpha, `${kind} ${ramp}`).toBe(0);
      }
  });

  it('says how the speed goes: steady, slow then fast, fast then slow, or slow at both ends', () => {
    const far = (ramp: Motion['ramp'], t: number) =>
      poseAt(thing({ in: 'rise', inFor: 1, ...(ramp ? { ramp } : {}) }), t, on()).dy;
    const whole = far('steady', 0);
    // Steady: half the way in half the time.
    expect(far('steady', 0.5)).toBeCloseTo(whole / 2, 6);
    // Speeds up: most of the way still to go at the halfway moment. Slows down: most of it done.
    expect(far('up', 0.5)).toBeGreaterThan(whole * 0.8);
    expect(far('down', 0.5)).toBeLessThan(whole * 0.2);
    // Slow at both ends: halfway at the halfway moment, but behind steady early and ahead of it late.
    expect(far('both', 0.5)).toBeCloseTo(whole / 2, 6);
    expect(far('both', 0.2)).toBeGreaterThan(far('steady', 0.2));
    expect(far('both', 0.8)).toBeLessThan(far('steady', 0.8));
    // Left out, a way moves as it always did: fast, then gently to rest.
    expect(far(undefined, 0.5)).toBe(far('down', 0.5));
  });

  it('means the same going out as coming in', () => {
    const gone = (ramp: Motion['ramp'], t: number) =>
      poseAt(thing({ out: 'rise', outAt: 1, outFor: 1, ...(ramp ? { ramp } : {}) }), t, on()).dy;
    const whole = gone('steady', 1.999);
    // Speeds up: it has barely left at the halfway moment. Slows down: it's nearly gone.
    expect(gone('up', 1.5)).toBeLessThan(whole * 0.2);
    expect(gone('down', 1.5)).toBeGreaterThan(whole * 0.8);
    expect(gone('steady', 1.5)).toBeCloseTo(whole / 2, 1);
  });

  it('hurries or holds back a way with a shape of its own, and keeps the shape', () => {
    expect(rampTime(0, 'up')).toBe(0);
    expect(rampTime(1, 'up')).toBe(1);
    expect(rampTime(0.5, 'up')).toBeLessThan(0.5);
    expect(rampTime(0.5, 'down')).toBeGreaterThan(0.5);
    expect(rampTime(0.5, 'both')).toBeCloseTo(0.5, 9);
    expect(rampTime(0.5, 'steady')).toBe(0.5);
    expect(rampTime(0.5, undefined)).toBe(0.5);
    // A fade that speeds up is fainter at the halfway moment than one that doesn't.
    const faded = (ramp: Motion['ramp']) =>
      poseAt(thing({ in: 'fade', inFor: 1, ...(ramp ? { ramp } : {}) }), 0.5, on()).alpha;
    expect(faded('up')).toBeLessThan(faded(undefined));
    expect(faded('down')).toBeGreaterThan(faded(undefined));
    // Letters come in later under one that speeds up.
    const words = thing({ in: 'letters', inFor: 1, ramp: 'up' }, { kind: 'text' });
    const plain = thing({ in: 'letters', inFor: 1 }, { kind: 'text' });
    expect(lettersAt(words, 0.5, on())!.p).toBeLessThan(lettersAt(plain, 0.5, on())!.p);
  });
});

// ------------------------------------------------------------------------------------------------ a page's own time

describe('the time a page has to itself', () => {
  it('is all of it for the first page, and what’s left after the turn for one that’s brought in', () => {
    let doc = blankDoc();
    const page = doc.pages[0]!;
    doc = { ...doc, pages: [page, { ...page, id: 'pagetwo0001' }, { ...page, id: 'pagethree01' }] };
    doc = withPageTimed(doc, page.id, { turn: 'fade' });
    doc = withPageTimed(doc, 'pagethree01', { seconds: 1 });
    doc = withPageTimed(doc, 'pagetwo0001', { turn: 'wipe' });
    expect(pagePlays(doc, 0)).toEqual({ lead: 0, seconds: 5 });
    expect(pagePlays(doc, 1)).toEqual({ lead: TURN_SECONDS, seconds: 5 - TURN_SECONDS });
    // A turn never takes more than half of a short page.
    expect(pagePlays(doc, 2)).toEqual({ lead: 0.5, seconds: 0.5 });
    expect(pagePlays(doc, 9)).toEqual({ lead: 0, seconds: 0 });
  });
});

// ------------------------------------------------------------------------------------------------ the sound

describe('when a sound is heard', () => {
  it('starts when it’s told to in the design, and plays from its own start then', () => {
    const late = jingle({ at: 3 });
    expect(soundParts(late, 30)).toEqual([{ at: 3, from: 0, seconds: 12 }]);
    expect(soundAt(late, 2.9, 30)).toBeNull();
    expect(soundAt(late, 3, 30)).toEqual({ at: 0, volume: 1 });
    expect(soundAt(late, 10, 30)?.at).toBe(7);
    expect(soundHeard(late, 30)).toEqual({ begins: 3, from: 3, to: 15, cut: false, ended: true });
    // One that starts after the design has ended is never heard.
    expect(soundParts(jingle({ at: 40 }), 30)).toEqual([]);
    expect(soundHeard(jingle({ at: 40 }), 30)).toBeNull();
    expect(soundVolumeAt(jingle({ at: 40 }), 10, 30)).toBe(0);
  });

  it('plays only the part of itself it’s told to', () => {
    const part = jingle({ from: 2, to: 6 });
    expect(soundEnd(part)).toBe(6);
    expect(soundSpan(part)).toBe(4);
    expect(soundParts(part, 30)).toEqual([{ at: 0, from: 2, seconds: 4 }]);
    expect(soundAt(part, 4, 30)).toBeNull();
    // Started again, it goes round that part.
    expect(soundParts({ ...part, again: true }, 10)).toEqual([
      { at: 0, from: 2, seconds: 4 },
      { at: 4, from: 2, seconds: 4 },
      { at: 8, from: 2, seconds: 2 },
    ]);
  });

  it('under a page late in the design, is where the whole design has it', () => {
    const late = jingle({ at: 3, from: 1 });
    // A page that starts 5 s in: the sound began 2 s before it.
    expect(soundParts(late, 5, 5)).toEqual([{ at: 0, from: 3, seconds: 5 }]);
    expect(soundHeard(late, 5, 5)).toMatchObject({ begins: -2, from: 0, to: 5 });
    // A page that ends before the sound starts plays in silence.
    expect(soundParts(late, 2, 0)).toEqual([]);
    // And one it starts in the middle of hears it from there.
    expect(soundParts(late, 5, 1)).toEqual([{ at: 2, from: 1, seconds: 3 }]);
  });
});

describe('a sound’s fades', () => {
  it('fades in over the seconds it’s given, from when it starts', () => {
    const soft = jingle({ at: 2, fadeIn: 4 });
    expect(soundVolumeAt(soft, 1.9, 30)).toBe(0);
    expect(soundVolumeAt(soft, 2, 30)).toBe(0);
    expect(soundVolumeAt(soft, 4, 30)).toBeCloseTo(0.5, 9);
    expect(soundVolumeAt(soft, 6, 30)).toBe(1);
    // As loud as it's set, once it's up.
    expect(soundVolumeAt(jingle({ fadeIn: 2, volume: 0.5 }), 1, 30)).toBeCloseTo(0.25, 9);
    expect(soundVolumeAt(jingle({ fadeIn: 2, volume: 0.5 }), 5, 30)).toBe(0.5);
  });

  it('fades out over the seconds it’s given, to when it’s last heard', () => {
    const long = jingle({ fadeOut: 4 });
    // Cut by the end of what's playing.
    expect(soundVolumeAt(long, 6, 10)).toBe(1);
    expect(soundVolumeAt(long, 8, 10)).toBeCloseTo(0.5, 9);
    expect(soundFadeFrom(long, 10)).toBe(6);
    // And where it plays to its own end, since someone asked.
    expect(soundVolumeAt(long, 10, 30)).toBeCloseTo(0.5, 9);
    expect(soundFadeFrom(long, 30)).toBe(8);
  });

  it('nobody having said, fades for a second where it’s cut short and not at all at its own end', () => {
    // Cut by the design's end.
    expect(soundHeard(jingle(), 10)?.cut).toBe(true);
    expect(soundVolumeAt(jingle(), 9.5, 10)).toBeCloseTo(0.5, 9);
    // Cut where it's told to stop.
    const part = jingle({ to: 6 });
    expect(soundHeard(part, 30)?.cut).toBe(true);
    expect(soundVolumeAt(part, 5.5, 30)).toBeCloseTo(0.5, 9);
    // Played to its own end: the file ends the way it was made to.
    expect(soundHeard(jingle(), 30)?.cut).toBe(false);
    expect(soundVolumeAt(jingle(), 11.5, 30)).toBe(1);
    expect(soundFadeFrom(jingle(), 30)).toBeNull();
    expect(soundFades(jingle(), soundHeard(jingle(), 30)!)).toEqual({ fadeIn: 0, fadeOut: 0 });
  });

  it('a fade out is never longer than half of what’s heard, nor a fade in than half the part that plays', () => {
    const both = jingle({ fadeIn: 30, fadeOut: 30 });
    expect(soundFades(both, soundHeard(both, 4)!)).toEqual({ fadeIn: 6, fadeOut: 2 });
    // Where the two meet, it's as quiet as both say.
    expect(soundVolumeAt(both, 1, 4)).toBeCloseTo(1 / 6, 9);
    expect(soundVolumeAt(both, 3, 4)).toBeCloseTo((3 / 6) * (1 / 2), 9);
    // One that starts again has no end of its own to halve.
    expect(soundFades({ ...both, again: true }, soundHeard(both, 4)!).fadeIn).toBe(30);
  });

  it('a page played on its own comes up exactly as it does in the whole design', () => {
    const sound = jingle({ fadeIn: 4, fade: false });
    // Two seconds into the design, in the whole of it and on a page that starts there.
    expect(soundVolumeAt(sound, 2, 15)).toBeCloseTo(0.5, 9);
    expect(soundVolumeAt(sound, 0, 5, 2)).toBeCloseTo(0.5, 9);
    expect(soundVolumeAt(sound, 1, 5, 2)).toBeCloseTo(0.75, 9);
    expect(soundRamps(sound, 5, 2)).toMatchObject({ in: { from: -2, to: 2 }, out: null });
  });

  it('and a sound that stops by itself under that page goes down exactly as it does in the whole', () => {
    // It starts a second in, plays six seconds of itself and fades out over the last two: gone 7 s in.
    const sound = jingle({ at: 1, from: 2, to: 8, fadeOut: 2 });
    // The second page of two, each five seconds: only two seconds of the sound are left under it.
    expect(soundHeard(sound, 5, 5)).toEqual({ begins: -4, from: 0, to: 2, cut: true, ended: true });
    for (const t of [5, 5.5, 6, 6.5, 7])
      expect(soundVolumeAt(sound, t - 5, 5, 5), `at ${t}`).toBeCloseTo(
        soundVolumeAt(sound, t, 10),
        9,
      );
    expect(soundVolumeAt(sound, 0.5, 5, 5)).toBeCloseTo(0.75, 9);
    // Cut by the end of a page in the middle, it fades over half of what's heard there at most.
    const long = jingle({ fadeOut: 30 });
    expect(soundHeard(long, 4, 3)).toMatchObject({ ended: false });
    expect(soundFades(long, soundHeard(long, 4, 3)!).fadeOut).toBe(2);
  });

  it('are the same two ramps for a video as for the player', () => {
    const sound = jingle({ at: 1, volume: 0.8, fadeIn: 2, fadeOut: 3 });
    const ramps = soundRamps(sound, 10)!;
    expect(ramps).toEqual({
      heard: { begins: 1, from: 1, to: 10, cut: true, ended: false },
      full: 0.8,
      in: { from: 1, to: 3 },
      out: { from: 7, to: 10 },
    });
    // What the player hears at every moment is as loud as it's set, times how far along each ramp is.
    const along = (t: number, ramp: { from: number; to: number } | null, down: boolean): number => {
      if (!ramp) return 1;
      const p = Math.min(1, Math.max(0, (t - ramp.from) / (ramp.to - ramp.from)));
      return down ? 1 - p : p;
    };
    for (let t = 1; t <= 10; t += 0.25)
      expect(soundVolumeAt(sound, t, 10), `at ${t}`).toBeCloseTo(
        ramps.full * along(t, ramps.in, false) * along(t, ramps.out, true),
        9,
      );
    // No fades: no ramps. No sound heard: nothing.
    expect(soundRamps(jingle({ fade: false }), 10)).toMatchObject({ full: 1, in: null, out: null });
    expect(soundRamps(jingle({ at: 40 }), 10)).toBeNull();
  });
});

describe('a sound’s timing as a drawing keeps it', () => {
  it('is kept only where it says something, to a hundredth of a second', () => {
    expect(SOUND_FADE_MOST).toBe(30);
    expect(SOUND_AT_MOST).toBe(900);
    expect(tidySound(jingle({ at: 0, to: 12, fadeIn: 0 }))).toEqual(jingle());
    expect(tidySound(jingle({ at: 2.264, to: 9.946, fadeIn: 1.555, fadeOut: 2.444 }))).toEqual(
      jingle({ at: 2.26, to: 9.95, fadeIn: 1.56, fadeOut: 2.44 }),
    );
    expect(DesignSound.safeParse(jingle({ fadeIn: 31 })).success).toBe(false);
    expect(DesignSound.safeParse(jingle({ at: 901 })).success).toBe(false);
  });

  it('stops after it starts, with a little to hear, and never past its own end', () => {
    expect(tidySound(jingle({ from: 4, to: 2 })).to).toBe(4.5);
    expect(tidySound(jingle({ to: 40 }))).toEqual(jingle());
    expect(tidySound(jingle({ from: 11.8 }))).toEqual(jingle({ from: 11.5 }));
  });

  it('keeps a fade out someone gave a length, even the usual second, and says no fade one way', () => {
    // Said: it's a second wherever the sound ends. Not said: only where it's cut short.
    expect(tidySound(jingle({ fadeOut: 1 }))).toEqual(jingle({ fadeOut: 1 }));
    expect(soundVolumeAt(jingle({ fadeOut: 1 }), 11.5, 30)).toBeCloseTo(0.5, 9);
    // No fade is `fade: false`, however it was asked for, and its length goes with it.
    expect(tidySound(jingle({ fadeOut: 0 }))).toEqual(jingle({ fade: false }));
    expect(tidySound(jingle({ fade: false, fadeOut: 3 }))).toEqual(jingle({ fade: false }));
  });

  it('is changed a part at a time', () => {
    const timed = soundChanged(jingle(), { at: 2, to: 8, fadeIn: 1, fadeOut: 3 });
    expect(timed).toEqual(jingle({ at: 2, to: 8, fadeIn: 1, fadeOut: 3 }));
    // Back to its own end, no fade in, and with the design.
    expect(soundChanged(timed, { to: null, fadeIn: 0, at: 0 })).toEqual(jingle({ fadeOut: 3 }));
    // A fade out of no length is no fade out; one of some length turns it back on.
    const dead = soundChanged(timed, { fadeOut: 0 });
    expect(dead).toEqual(jingle({ at: 2, to: 8, fadeIn: 1, fade: false }));
    expect(soundChanged(dead, { fadeOut: 2 })).toEqual(
      jingle({ at: 2, to: 8, fadeIn: 1, fadeOut: 2 }),
    );
    // Turned off and on again the old way, a length someone gave is kept while it's on.
    expect(soundChanged(timed, { fade: true })).toEqual(timed);
    expect(soundChanged(soundChanged(timed, { fade: false }), { fade: true })).toEqual(
      jingle({ at: 2, to: 8, fadeIn: 1 }),
    );
  });
});

// ------------------------------------------------------------------------------------------------ the Assistant

describe('the Assistant and exact timing', () => {
  const W = DESIGN_STEP_WORDS;
  const ctx = (): StepsContext => ({
    page: PAGE,
    kit: { color: '#e2572b', font: 'Poppins', logo: null },
    pictures: new Map(),
  });
  const step = (s: DesignStep): DesignStep => s;
  const refused = (run: () => unknown): string => {
    try {
      run();
    } catch (err) {
      if (err instanceof StepRefused) return err.message;
      throw err;
    }
    throw new Error('It wasn’t refused.');
  };
  const sung = (more: Partial<DesignSound> = {}) => withSound(blankDoc(), jingle(more));

  it('is told the new parts of a step, and their limits', () => {
    const shape = DesignStepSchema.shape;
    for (const key of ['comeInFor', 'goOutAt', 'goOutFor', 'ramp'])
      expect(shape).toHaveProperty(key);
    for (const key of ['soundAt', 'soundTo', 'fadeInSeconds', 'fadeOutSeconds'])
      expect(shape).toHaveProperty(key);
    for (const ramp of [...MOTION_RAMPS, 'own']) {
      expect(DesignStepSchema.safeParse({ do: 'change', ramp }).success).toBe(true);
      expect(shape.ramp.description).toContain(ramp);
    }
    expect(DesignStepSchema.safeParse({ do: 'change', ramp: 'none' }).success).toBe(false);
    expect(DesignStepSchema.safeParse({ do: 'change', comeInFor: 11 }).success).toBe(false);
    expect(DesignStepSchema.safeParse({ do: 'change', goOutAt: 180 }).success).toBe(true);
    expect(DesignStepSchema.safeParse({ do: 'change', goOutAt: 181 }).success).toBe(false);
    expect(DesignStepSchema.safeParse({ do: 'change_sound', fadeInSeconds: 31 }).success).toBe(
      false,
    );
    expect(DesignStepSchema.safeParse({ do: 'change_sound', soundAt: 901 }).success).toBe(false);
  });

  it('sets when a thing moves and for how long, its ramp, and puts each back', () => {
    const l = box();
    const made = applySteps(docOf(l), ctx(), [
      step({
        do: 'change',
        thingId: l.id,
        comeIn: 'rise',
        startAt: 0.5,
        comeInFor: 2,
        goOut: 'fade',
        goOutAt: 3.5,
        goOutFor: 0.8,
        ramp: 'both',
      }),
    ]);
    expect(thingIn(made.doc, l.id).motion).toEqual({
      in: 'rise',
      at: 0.5,
      out: 'fade',
      inFor: 2,
      outAt: 3.5,
      outFor: 0.8,
      ramp: 'both',
    });
    expect(made.said[0]).toMatch(/how it moves/);
    expect(DesignDoc.safeParse(made.doc).success).toBe(true);
    const back = applySteps(made.doc, ctx(), [
      step({ do: 'change', thingId: l.id, comeInFor: 0, goOutAt: 0, goOutFor: 0, ramp: 'own' }),
    ]);
    expect(thingIn(back.doc, l.id).motion).toEqual({ in: 'rise', at: 0.5, out: 'fade' });
  });

  it('adds a thing already timed', () => {
    const made = applySteps(blankDoc(), ctx(), [
      step({ do: 'add_shape', shape: 'star', comeIn: 'pop', comeInFor: 1.5, ramp: 'up' }),
    ]);
    expect(made.doc.pages[0]!.layers[0]!.motion).toEqual({ in: 'pop', inFor: 1.5, ramp: 'up' });
  });

  it('says what to say when a time or a ramp has nothing to time', () => {
    const l = box();
    const run = (s: DesignStep) => refused(() => applySteps(docOf(l), ctx(), [s]));
    expect(run(step({ do: 'change', thingId: l.id, comeInFor: 1 }))).toContain(W.inForNeedsIn);
    expect(run(step({ do: 'change', thingId: l.id, goOutAt: 2 }))).toContain(
      W.outNeedsOut('goOutAt'),
    );
    expect(run(step({ do: 'change', thingId: l.id, whileShown: 'pulse', goOutFor: 1 }))).toMatch(
      /goOutFor is how long .* Say goOut too/,
    );
    expect(run(step({ do: 'change', thingId: l.id, whileShown: 'pulse', ramp: 'up' }))).toContain(
      W.rampNeedsWay,
    );
    // Putting one back where there was none to put back isn't something to stumble on.
    const quiet = applySteps(docOf(l), ctx(), [
      step({ do: 'change', thingId: l.id, whileShown: 'pulse', comeInFor: 0, ramp: 'own' }),
    ]);
    expect(thingIn(quiet.doc, l.id).motion).toEqual({ loop: 'pulse' });
  });

  it('reads back a thing’s times and its ramp as they’re kept', () => {
    const l = box({ motion: { in: 'pop', inFor: 2, out: 'fade', outAt: 3, ramp: 'down' } });
    const [page] = outlineOf(docOf(l));
    expect(page!.things[0]!.motion).toEqual({
      in: 'pop',
      inFor: 2,
      out: 'fade',
      outAt: 3,
      ramp: 'down',
    });
  });

  it('sets when the sound starts, the part that plays, and how long it fades', () => {
    const made = applySteps(sung(), ctx(), [
      step({
        do: 'change_sound',
        soundAt: 1.5,
        soundFrom: 2,
        soundTo: 9,
        fadeInSeconds: 1,
        fadeOutSeconds: 2.5,
      }),
    ]);
    expect(made.doc.sound).toEqual(jingle({ at: 1.5, from: 2, to: 9, fadeIn: 1, fadeOut: 2.5 }));
    expect(made.said).toEqual([
      'Change the sound “Jingle.mp3”: where it starts, where it stops, when in the design it starts, how long it takes to fade in and how long it takes to fade out',
    ]);
    const back = applySteps(made.doc, ctx(), [
      step({ do: 'change_sound', soundAt: 0, soundTo: 0, fadeInSeconds: 0, fadeOutSeconds: 0 }),
    ]);
    expect(back.doc.sound).toEqual(jingle({ from: 2, fade: false }));
  });

  it('reads the sound’s timing in the words its steps take', () => {
    expect(soundToRead(jingle())).toEqual({
      name: 'Jingle.mp3',
      seconds: 12,
      volume: 100,
      soundAt: 0,
      soundFrom: 0,
      fadeOut: true,
      fadeInSeconds: 0,
      playAgain: false,
    });
    expect(soundToRead(jingle({ at: 2, from: 1, to: 8, fadeIn: 0.5, fadeOut: 3 }))).toEqual({
      name: 'Jingle.mp3',
      seconds: 12,
      volume: 100,
      soundAt: 2,
      soundFrom: 1,
      soundTo: 8,
      fadeOut: true,
      fadeInSeconds: 0.5,
      fadeOutSeconds: 3,
      playAgain: false,
    });
    expect(soundToRead(jingle({ fade: false }))).toMatchObject({ fadeOut: false });
    expect(soundToRead(jingle({ fade: false }))).not.toHaveProperty('fadeOutSeconds');
  });

  it('refuses a stop that’s outside the sound or before its start, and says where it can be', () => {
    const run = (s: DesignStep, doc = sung()) => refused(() => applySteps(doc, ctx(), [s]));
    const past = run(step({ do: 'change_sound', soundTo: 20 }));
    expect(past).toContain('12 s long');
    expect(past).toContain('0 for its own end');
    const before = run(step({ do: 'change_sound', soundFrom: 6, soundTo: 6.2 }));
    expect(before).toContain('starts 6 s in');
    expect(before).toContain('from 6.5 s in');
    // A new start that runs into a stop it already has is said too, by the name of what was said.
    const into = run(step({ do: 'change_sound', soundFrom: 8 }), sung({ to: 8 }));
    expect(into).toContain('soundFrom of 8 s');
    expect(into).toContain('Say a later soundTo too');
    // Right at the soonest, and right at its end, are fine.
    expect(
      applySteps(sung(), ctx(), [step({ do: 'change_sound', soundFrom: 6, soundTo: 6.5 })]).doc
        .sound,
    ).toEqual(jingle({ from: 6, to: 6.5 }));
    expect(
      applySteps(sung(), ctx(), [step({ do: 'change_sound', soundTo: 12 })]).doc.sound,
    ).toEqual(jingle());
  });

  it('refuses two answers about the fade out, and takes two that agree', () => {
    const two = refused(() =>
      applySteps(sung(), ctx(), [step({ do: 'change_sound', fadeOut: false, fadeOutSeconds: 2 })]),
    );
    expect(two).toContain(W.fadeTwoWays);
    expect(
      applySteps(sung(), ctx(), [step({ do: 'change_sound', fadeOut: true, fadeOutSeconds: 2 })])
        .doc.sound,
    ).toEqual(jingle({ fadeOut: 2 }));
    expect(
      applySteps(sung(), ctx(), [step({ do: 'change_sound', fadeOut: false, fadeOutSeconds: 0 })])
        .doc.sound,
    ).toEqual(jingle({ fade: false }));
  });
});

describe('the words for exact timing', () => {
  const M = DESIGN_WORDS.editor.motion;
  const S = DESIGN_WORDS.editor.sound;

  it('name each box, and how to put a time back', () => {
    expect(M.takes).toBe('Takes');
    expect(M.ownTime).toContain('own time');
    expect(M.atTheEnd).toContain('page ends');
    expect(M.ramp).toBe('Ramp');
    expect(S.at).toBe('Starts at');
    expect(S.fadeIn).toBe('Fades in over');
    expect(S.fadeOut).toBe('Fades out over');
    expect(S.ownEnd).toContain('own end');
  });

  it('say when a sound starts too late to be heard, and what to do', () => {
    expect(S.neverHeard('10 s')).toContain('10 s');
    expect(S.neverHeard('10 s')).toContain('earlier start');
  });
});
