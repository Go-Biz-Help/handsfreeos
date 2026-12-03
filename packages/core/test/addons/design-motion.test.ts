/**
 * Design Studio's part 16 (docs/designstudio.md, "Motion"), with no database: a design that plays. What's checked is
 * what a person would notice: a thing that comes in can't be seen before it does and ends exactly where it rests, so
 * nothing jumps; what it does while it shows starts from rest; a thing turned or resized as it moves keeps its
 * middle where it was; words come in a letter, a word or a line at a time, each letter where the whole line has it;
 * pages play one after another, each for as long as it says, and a page's things wait for the page to arrive; a
 * whole page comes in from the top down with grouped things together; a picture of the design is never changed by
 * any of it; and the Assistant can set all of it and read it back.
 */
import { describe, expect, it } from 'vitest';
import { blankDoc, DesignDoc, type DesignLayer, type TextLayer } from '../../src/addons/design/doc';
import {
  canPlay,
  comingInLook,
  filmAt,
  filmOf,
  filmSeconds,
  hasMotion,
  motionChanged,
  motionLook,
  pageComesIn,
  pageSeconds,
  PAGE_STAGGER,
  playSeconds,
  secondsShown,
  turnLook,
  withMotion,
  withPageAnimated,
  withPageTimed,
} from '../../src/addons/design/film';
import {
  fitIn,
  inSeconds,
  isWordMotion,
  letterPose,
  lettersAt,
  Motion,
  MOTION_IN_NAMES,
  MOTION_IN_SAYS,
  MOTION_INS,
  MOTION_LOOP_NAMES,
  MOTION_LOOPS,
  MOTION_OUT_NAMES,
  MOTION_PACES,
  motionSpan,
  PAGE_SECONDS,
  PAGE_TURN_NAMES,
  PAGE_TURNS,
  poseAt,
  posedAttrs,
  REST,
  THING_MOTIONS,
  tidyMotion,
  TURN_SECONDS,
  turnPlan,
  unitsOf,
  WORD_MOTIONS,
  type MotionStage,
  type MovingThing,
} from '../../src/addons/design/motion';
import {
  dressNode,
  layOutPage,
  makeNode,
  posePage,
  type DrawnNode,
  type NodeKit,
  type StageKit,
} from '../../src/addons/design/nodes';
import { DesignStep as DesignStepSchema, type DesignStep } from '../../src/addons/design/schemas';
import { DESIGN_SIZES, pageSizeOf } from '../../src/addons/design/sizes';
import {
  applySteps,
  outlineOf,
  StepRefused,
  type StepsContext,
} from '../../src/addons/design/steps';
import {
  copyOfLayer,
  copyOfPage,
  newPage,
  newShape,
  newText,
  withGroup,
  withLayer,
  withPage,
} from '../../src/addons/design/things';

const PAGE = pageSizeOf(DESIGN_SIZES.find((s) => s.key === 'square')!);
const BLUE = '#2d69d8';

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
const atRest = (pose: object): void => {
  for (const [key, value] of Object.entries(REST))
    expect((pose as Record<string, number>)[key], key).toBeCloseTo(value, 6);
};

const box = (over: Partial<DesignLayer> = {}): DesignLayer =>
  ({ ...newShape(PAGE, 'rect', BLUE), ...over }) as DesignLayer;
const words = (text = 'Spring special', over: Partial<TextLayer> = {}): TextLayer => ({
  ...newText(PAGE, 'heading', { text, font: 'Inter' }),
  ...over,
});
const docOf = (...layers: DesignLayer[]): DesignDoc =>
  layers.reduce((d, l) => withLayer(d, l), blankDoc());
const thingIn = (doc: DesignDoc, id: string): DesignLayer =>
  doc.pages.flatMap((p) => p.layers).find((l) => l.id === id)!;

// ------------------------------------------------------------------------------------------------ the kinds

describe('the ways a thing moves', () => {
  it('are these, by keys that drawings and the Assistant keep: never renamed, reused or removed', () => {
    expect(MOTION_INS).toEqual([
      'fade',
      'rise',
      'drop',
      'left',
      'right',
      'grow',
      'settle',
      'pop',
      'bounce',
      'spin',
      'swing',
      'flip',
      'unfold',
      'fly',
      'drift',
      'type',
      'letters',
      'words',
      'lines',
      'hop',
    ]);
    expect(WORD_MOTIONS).toEqual(['type', 'letters', 'words', 'lines', 'hop']);
    expect(MOTION_LOOPS).toEqual([
      'pulse',
      'float',
      'sway',
      'turn',
      'blink',
      'shake',
      'beat',
      'wobble',
    ]);
    expect(PAGE_TURNS).toEqual(['fade', 'slide', 'push', 'up', 'zoom', 'wipe']);
    expect(MOTION_PACES).toEqual(['slow', 'medium', 'fast']);
  });

  it('each has a name of its own coming in, a name going out, and a few words on what it does', () => {
    const ins = MOTION_INS.map((k) => MOTION_IN_NAMES[k]);
    expect(new Set(ins).size).toBe(MOTION_INS.length);
    for (const k of MOTION_INS) {
      expect(MOTION_OUT_NAMES[k]).toBeTruthy();
      expect(MOTION_IN_SAYS[k]).toBeTruthy();
    }
    expect(new Set(MOTION_LOOPS.map((k) => MOTION_LOOP_NAMES[k])).size).toBe(MOTION_LOOPS.length);
    expect(new Set(PAGE_TURNS.map((k) => PAGE_TURN_NAMES[k])).size).toBe(PAGE_TURNS.length);
    // Going out is the way in backwards, and says so where that reads differently.
    expect(MOTION_OUT_NAMES.rise).toBe('Sink');
    expect(MOTION_OUT_NAMES.grow).toBe('Shrink');
  });

  it('five are for words alone, and the rest are for anything', () => {
    expect(THING_MOTIONS).toHaveLength(MOTION_INS.length - WORD_MOTIONS.length);
    expect(THING_MOTIONS.some(isWordMotion)).toBe(false);
    expect(isWordMotion('letters')).toBe(true);
    expect(isWordMotion(undefined)).toBe(false);
  });
});

// ------------------------------------------------------------------------------------------------ what's kept

describe('what a drawing keeps of a thing’s motion', () => {
  it('is only what was picked: a thing that doesn’t move carries no mark of it', () => {
    expect(tidyMotion(undefined)).toBeUndefined();
    expect(tidyMotion({})).toBeUndefined();
    // A start or a pace with nothing to time says nothing.
    expect(tidyMotion({ at: 2, pace: 'slow' })).toBeUndefined();
    expect(tidyMotion({ in: 'fade', pace: 'medium' })).toEqual({ in: 'fade' });
    expect(tidyMotion({ loop: 'pulse', pace: 'fast' })).toEqual({ loop: 'pulse', pace: 'fast' });
  });

  it('keeps a start only with a way in, to a hundredth of a second', () => {
    expect(tidyMotion({ in: 'rise', at: 0.344 })).toEqual({ in: 'rise', at: 0.34 });
    expect(tidyMotion({ in: 'rise', at: 0 })).toEqual({ in: 'rise' });
    expect(tidyMotion({ loop: 'float', at: 1 })).toEqual({ loop: 'float' });
    // As late as a page can show for: three minutes, since a page could hold a video clip (part 19).
    expect(tidyMotion({ in: 'rise', at: 999 })).toEqual({ in: 'rise', at: 180 });
  });

  it('plays a way for words as Rise on anything else, and keeps it as that', () => {
    expect(tidyMotion({ in: 'letters', out: 'type' }, false)).toEqual({ in: 'rise', out: 'rise' });
    expect(tidyMotion({ in: 'letters' }, true)).toEqual({ in: 'letters' });
  });

  it('is part of a thing and of a page, and a drawing from before has none', () => {
    const l = box({ motion: { in: 'pop', at: 0.5, loop: 'pulse', out: 'fade', pace: 'fast' } });
    const doc = docOf(l);
    const kept = DesignDoc.parse({
      ...doc,
      pages: [{ ...doc.pages[0]!, seconds: 3, turn: 'push' }],
    });
    expect(kept.pages[0]).toMatchObject({ seconds: 3, turn: 'push' });
    expect(kept.pages[0]!.layers[0]!.motion).toEqual(l.motion);
    const old = DesignDoc.parse(docOf(box()));
    expect(old.pages[0]).not.toHaveProperty('seconds');
    expect(old.pages[0]).not.toHaveProperty('turn');
    expect(old.pages[0]!.layers[0]).not.toHaveProperty('motion');
  });

  it('refuses a way nobody made, and a page that shows for no time or for over three minutes', () => {
    const doc = docOf(box());
    const withThing = (motion: unknown) => ({
      ...doc,
      pages: [{ ...doc.pages[0]!, layers: [{ ...doc.pages[0]!.layers[0]!, motion }] }],
    });
    expect(DesignDoc.safeParse(withThing({ in: 'teleport' })).success).toBe(false);
    expect(DesignDoc.safeParse(withThing({ in: 'fade', at: -1 })).success).toBe(false);
    expect(Motion.safeParse({ pace: 'medium' }).success).toBe(false);
    const withPageOf = (page: object) => ({ ...doc, pages: [{ ...doc.pages[0]!, ...page }] });
    expect(DesignDoc.safeParse(withPageOf({ seconds: 0.2 })).success).toBe(false);
    expect(DesignDoc.safeParse(withPageOf({ seconds: 180 })).success).toBe(true);
    expect(DesignDoc.safeParse(withPageOf({ seconds: 181 })).success).toBe(false);
    expect(DesignDoc.safeParse(withPageOf({ turn: 'dissolve' })).success).toBe(false);
  });
});

// ------------------------------------------------------------------------------------------------ when

describe('when a thing moves', () => {
  it('comes in at its start, for as long as its way takes at its pace', () => {
    expect(motionSpan({ in: 'fade' }, 5)).toMatchObject({ inFrom: 0, inTo: inSeconds('fade') });
    const late = motionSpan({ in: 'fade', at: 1.5, pace: 'slow' }, 5);
    expect(late.inFrom).toBe(1.5);
    expect(late.inTo).toBeCloseTo(1.5 + inSeconds('fade', 'slow'));
    expect(inSeconds('fade', 'slow')).toBeGreaterThan(inSeconds('fade'));
    expect(inSeconds('fade', 'fast')).toBeLessThan(inSeconds('fade'));
  });

  it('goes out so that it has just gone as the page ends', () => {
    const span = motionSpan({ out: 'fade' }, 5);
    expect(span.outTo).toBe(5);
    expect(span.outFrom).toBeCloseTo(5 - inSeconds('fade'));
  });

  it('on a short page still comes in before the end, and is in before it goes out', () => {
    const span = motionSpan({ in: 'drift', at: 9, out: 'drift' }, 2);
    expect(span.inFrom).toBeLessThan(2);
    expect(span.inTo).toBeLessThanOrEqual(2);
    expect(span.outFrom).toBeGreaterThanOrEqual(span.inTo);
    expect(span.outTo).toBe(2);
  });

  it('words take longer the more there is to bring in, and never too long', () => {
    const few = inSeconds('letters', 'medium', unitsOf('Hi'));
    const more = inSeconds('letters', 'medium', unitsOf('Hello there, neighbor'));
    const lots = inSeconds('letters', 'medium', unitsOf('word '.repeat(300)));
    expect(more).toBeGreaterThan(few);
    expect(lots).toBeLessThanOrEqual(3);
    expect(inSeconds('lines', 'medium', unitsOf('one\ntwo\nthree'))).toBeGreaterThan(
      inSeconds('lines', 'medium', unitsOf('one')),
    );
    expect(unitsOf('Two words\nand a line')).toEqual({ letters: 19, words: 5, lines: 2 });
  });
});

// ------------------------------------------------------------------------------------------------ where

describe('where a thing is at a moment', () => {
  it('a thing that doesn’t move is where it rests, always', () => {
    expect(poseAt(thing(), 0, on())).toBe(REST);
    expect(poseAt(thing(), 4.9, on())).toBe(REST);
  });

  it('every way in ends exactly at rest, so nothing jumps as it lands', () => {
    for (const kind of THING_MOTIONS) {
      const t = thing({ in: kind });
      const span = motionSpan(t.motion, 5);
      atRest(poseAt(t, span.inTo - 1e-9, on()));
      expect(poseAt(t, span.inTo, on())).toBe(REST);
      expect(poseAt(t, span.inTo + 1, on())).toBe(REST);
    }
  });

  it('every way in starts where it can’t be seen: faded right out, or off the page', () => {
    for (const kind of THING_MOTIONS) {
      const pose = poseAt(thing({ in: kind }), 0, on());
      if (kind === 'fly') {
        // Its whole box is past the page's nearer edge.
        expect(400 + pose.dx + 200).toBeLessThan(0);
        continue;
      }
      expect(pose.alpha, kind).toBe(0);
    }
    // On the right half of the page it flies in from the right.
    expect(700 + poseAt(thing({ in: 'fly' }, { x: 700 }), 0, on()).dx).toBeGreaterThan(PAGE.width);
  });

  it('before its start it can’t be seen, and with no way in it’s there from the first moment', () => {
    expect(poseAt(thing({ in: 'rise', at: 2 }), 1.99, on()).alpha).toBe(0);
    expect(poseAt(thing({ in: 'rise', at: 2 }), 2.2, on()).alpha).toBeGreaterThan(0);
    expect(poseAt(thing({ loop: 'pulse' }), 0, on()).alpha).toBe(1);
    expect(poseAt(thing({ out: 'fade' }), 0, on())).toBe(REST);
  });

  it('moves the way its name says', () => {
    const mid = (kind: (typeof THING_MOTIONS)[number]) =>
      poseAt(thing({ in: kind }), inSeconds(kind) * 0.3, on());
    expect(mid('rise').dy).toBeGreaterThan(0);
    expect(mid('drop').dy).toBeLessThan(0);
    expect(mid('left').dx).toBeLessThan(0);
    expect(mid('right').dx).toBeGreaterThan(0);
    expect(mid('grow').sx).toBeLessThan(1);
    expect(mid('settle').sx).toBeGreaterThan(1);
    expect(mid('spin').turn).not.toBe(0);
    // A card turning over is narrow and full height; one unfolding is short and full width, from its top edge.
    expect(mid('flip')).toMatchObject({ sy: 1 });
    expect(mid('flip').sx).toBeLessThan(1);
    expect(mid('unfold').sy).toBeLessThan(1);
    expect(mid('unfold').ly).toBeLessThan(0);
    // Pop goes past its size before it comes back.
    const sizes = [0.5, 0.6, 0.7, 0.8, 0.9].map(
      (p) => poseAt(thing({ in: 'pop' }), inSeconds('pop') * p, on()).sx,
    );
    expect(Math.max(...sizes)).toBeGreaterThan(1);
  });

  it('a short move is the same share of a card and a poster', () => {
    const small = poseAt(thing({ in: 'rise' }), 0.1, on({ page: { width: 300, height: 200 } }));
    const big = poseAt(thing({ in: 'rise' }), 0.1, on({ page: { width: 3000, height: 2000 } }));
    expect(big.dy / small.dy).toBeCloseTo(10);
  });

  it('what it does while it shows starts from rest as it finishes coming in', () => {
    for (const loop of MOTION_LOOPS) {
      const t = thing({ in: 'fade', loop });
      const span = motionSpan(t.motion, 5);
      atRest(poseAt(t, span.inTo, on()));
      // It isn't doing it yet while it comes in.
      const coming = poseAt(t, span.inTo / 2, on());
      expect(coming).toMatchObject({ dx: 0, dy: 0, turn: 0, sx: 1, sy: 1 });
    }
    const moved = MOTION_LOOPS.filter((loop) => {
      const pose = poseAt(thing({ loop }), 0.37, on());
      return Object.entries(REST).some(
        ([key, value]) =>
          Math.abs((pose as unknown as Record<string, number>)[key]! - value) > 1e-6,
      );
    });
    expect(moved).toEqual([...MOTION_LOOPS]);
  });

  it('a thing that goes out has gone by the end of its page, by its way in backwards', () => {
    const t = thing({ out: 'rise' });
    const span = motionSpan(t.motion, 5);
    expect(poseAt(t, span.outFrom - 0.01, on())).toBe(REST);
    const going = poseAt(t, (span.outFrom + span.outTo) / 2, on());
    expect(going.dy).toBeGreaterThan(0);
    expect(going.alpha).toBeGreaterThan(0);
    expect(poseAt(t, 5, on()).alpha).toBe(0);
  });

  it('a way for words on something that isn’t words is played as Rise', () => {
    const asShape = poseAt(thing({ in: 'letters' }), 0.2, on());
    expect(asShape).toEqual(poseAt(thing({ in: 'rise' }), 0.2, on()));
    // On words the box stays put: its letters do the moving.
    expect(poseAt(thing({ in: 'letters' }, { kind: 'text' }), 0.2, on())).toBe(REST);
  });
});

describe('a pose as the engine draws it', () => {
  const l = { x: 100, y: 100, rotation: 0, opacity: 0.8 };

  it('at rest is the thing as it’s kept', () => {
    expect(posedAttrs(l, 200, 100, REST)).toEqual({
      x: 100,
      y: 100,
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      opacity: 0.8,
    });
  });

  it('turned or resized, keeps its middle where it was', () => {
    const turned = posedAttrs(l, 200, 100, { ...REST, turn: 90 });
    expect(turned).toMatchObject({ rotation: 90 });
    expect(turned.x).toBeCloseTo(250);
    expect(turned.y).toBeCloseTo(50);
    const doubled = posedAttrs(l, 200, 100, { ...REST, sx: 2, sy: 2 });
    expect(doubled).toMatchObject({ x: 0, y: 50, scaleX: 2, scaleY: 2 });
    // A thing already turned: its middle is still where it was.
    const tilted = { ...l, rotation: 30 };
    const middle = (a: {
      x: number;
      y: number;
      rotation: number;
      scaleX: number;
      scaleY: number;
    }) => {
      const r = (a.rotation * Math.PI) / 180;
      const cx = 100 * a.scaleX;
      const cy = 50 * a.scaleY;
      return {
        x: a.x + cx * Math.cos(r) - cy * Math.sin(r),
        y: a.y + cx * Math.sin(r) + cy * Math.cos(r),
      };
    };
    const rest = middle(posedAttrs(tilted, 200, 100, REST));
    const spun = middle(posedAttrs(tilted, 200, 100, { ...REST, turn: 77, sx: 0.4, sy: 1.3 }));
    expect(spun.x).toBeCloseTo(rest.x);
    expect(spun.y).toBeCloseTo(rest.y);
  });

  it('moves across the page, and fades from how see-through it already is', () => {
    const moved = posedAttrs(l, 200, 100, { ...REST, dx: 30, dy: -10, alpha: 0.5 });
    expect(moved).toMatchObject({ x: 130, y: 90, opacity: 0.4 });
  });
});

// ------------------------------------------------------------------------------------------------ words

describe('words that come in a piece at a time', () => {
  const heading = (motion: Motion): MovingThing => thing(motion, { kind: 'text' });
  const units = unitsOf('Hello there');

  it('say so only while they’re coming in or going out', () => {
    const t = heading({ in: 'letters', out: 'type' });
    const span = motionSpan(t.motion, 5, units);
    expect(lettersAt(t, span.inTo / 2, on({ units }))).toMatchObject({ kind: 'letters' });
    expect(lettersAt(t, span.inTo + 0.1, on({ units }))).toBeNull();
    const out = lettersAt(t, (span.outFrom + span.outTo) / 2, on({ units }));
    expect(out).toMatchObject({ kind: 'type' });
    expect(out!.p).toBeCloseTo(0.5);
    // A shape has no letters to play.
    expect(lettersAt(thing({ in: 'letters' }), 0.1, on())).toBeNull();
  });

  it('typed: each letter is simply there once it’s typed, in order', () => {
    const shown = (p: number) =>
      [0, 1, 2, 3].map((i) => letterPose({ kind: 'type', p }, i, 4, 40).alpha);
    expect(shown(0)).toEqual([0, 0, 0, 0]);
    expect(shown(0.3)).toEqual([1, 0, 0, 0]);
    expect(shown(0.5)).toEqual([1, 1, 0, 0]);
    expect(shown(1)).toEqual([1, 1, 1, 1]);
  });

  it('letter by letter: each starts after the last, and the last lands as the whole ends', () => {
    for (const kind of ['letters', 'words', 'lines', 'hop'] as const) {
      const n = 8;
      expect(letterPose({ kind, p: 0 }, 0, n, 40).alpha === 0 || kind === 'hop').toBe(true);
      // Part way: the first is further along than the last.
      const first = letterPose({ kind, p: 0.4 }, 0, n, 40);
      const last = letterPose({ kind, p: 0.4 }, n - 1, n, 40);
      if (kind === 'hop') expect(last.alpha).toBe(0);
      else expect(first.alpha).toBeGreaterThan(last.alpha);
      expect(letterPose({ kind, p: 1 }, n - 1, n, 40)).toEqual({ dx: 0, dy: 0, alpha: 1 });
    }
    // A letter on its way comes up from below; a hopping one is above the line.
    expect(letterPose({ kind: 'letters', p: 0.02 }, 0, 8, 40).dy).toBeGreaterThan(0);
    expect(letterPose({ kind: 'hop', p: 0.05 }, 0, 8, 40).dy).toBeLessThan(0);
  });

  it('bigger words move further, so it looks the same at any size', () => {
    const small = letterPose({ kind: 'words', p: 0.1 }, 0, 3, 20);
    const big = letterPose({ kind: 'words', p: 0.1 }, 0, 3, 200);
    expect(big.dy / small.dy).toBeCloseTo(10);
  });
});

// ------------------------------------------------------------------------------------------------ pages

describe('one page giving way to the next', () => {
  const frame = { width: 1000, height: 500 };

  it('starts with only the old page and ends with only the new one, whole', () => {
    for (const turn of PAGE_TURNS) {
      const end = turnPlan(turn, 1, frame);
      expect(end.to).toMatchObject({ x: 0, y: 0, scale: 1, alpha: 1 });
      if (end.to.clip) expect(end.to.clip).toMatchObject({ width: 1000, height: 500 });
      const start = turnPlan(turn, 0, frame);
      expect(start.from).toMatchObject({ x: 0, y: 0, scale: 1, alpha: 1 });
      // The new page isn't showing yet: faded out, off the frame, uncovered by nothing, or under the old one.
      const hidden =
        start.to.alpha === 0 ||
        Math.abs(start.to.x) >= 1000 ||
        Math.abs(start.to.y) >= 500 ||
        start.to.clip?.width === 0 ||
        start.top === 'from';
      expect(hidden, turn).toBe(true);
    }
  });

  it('Push moves both pages together, and Zoom fades the old one off the new', () => {
    const push = turnPlan('push', 0.5, frame);
    expect(push.to.x - push.from.x).toBeCloseTo(1000);
    const zoom = turnPlan('zoom', 0.5, frame);
    expect(zoom.top).toBe('from');
    expect(zoom.from.scale).toBeGreaterThan(1);
    expect(zoom.from.alpha).toBeCloseTo(0.5);
    // It grows about the frame's middle.
    expect(zoom.from.x + (1000 * zoom.from.scale) / 2).toBeCloseTo(500);
  });

  it('a page of another size is put whole in the middle of the frame', () => {
    expect(fitIn({ width: 500, height: 500 }, frame)).toEqual({ x: 250, y: 0, scale: 1 });
    expect(fitIn({ width: 2000, height: 500 }, frame)).toEqual({ x: 0, y: 125, scale: 0.5 });
  });
});

describe('a design as it plays', () => {
  const three = (): DesignDoc => {
    const doc = blankDoc();
    const first = { ...doc.pages[0]!, turn: 'fade' as const };
    const second = { ...newPage(), seconds: 3 };
    const third = newPage();
    return { ...doc, pages: [first, second, third] };
  };

  it('shows each page for as long as it says, five seconds when it doesn’t', () => {
    const film = filmOf(three(), PAGE);
    expect(film.pages.map((p) => [p.from, p.seconds])).toEqual([
      [0, PAGE_SECONDS],
      [5, 3],
      [8, PAGE_SECONDS],
    ]);
    expect(film.seconds).toBe(13);
    expect(filmSeconds(three())).toBe(13);
    expect(pageSeconds({})).toBe(PAGE_SECONDS);
    expect(film.frame).toEqual(PAGE);
  });

  it('a page gives way to the next the way it says, and the next waits to arrive before it moves', () => {
    const film = filmOf(three(), PAGE);
    expect(film.pages.map((p) => [p.turn, p.lead])).toEqual([
      [undefined, 0],
      ['fade', TURN_SECONDS],
      [undefined, 0],
    ]);
    const turning = filmAt(film, 5 + TURN_SECONDS / 2);
    expect(turning.page.index).toBe(1);
    expect(turning.t).toBe(0);
    expect(turning.turning).toMatchObject({ turn: 'fade', fromT: 5 });
    expect(turning.turning!.from.index).toBe(0);
    expect(turning.turning!.p).toBeCloseTo(0.5);
    // Once it has arrived, its own time starts from nothing.
    const arrived = filmAt(film, 5 + TURN_SECONDS + 1);
    expect(arrived.turning).toBeUndefined();
    expect(arrived.t).toBeCloseTo(1);
    expect(playSeconds(film.pages[1]!)).toBeCloseTo(3 - TURN_SECONDS);
    // A page with no way of giving way: the next is simply there.
    expect(filmAt(film, 8.1)).toMatchObject({ t: expect.closeTo(0.1, 5) });
    expect(filmAt(film, 8.1).turning).toBeUndefined();
  });

  it('a turn never takes more than half of a short page', () => {
    const doc = three();
    const short = { ...doc, pages: [doc.pages[0]!, { ...doc.pages[1]!, seconds: 1 }] };
    expect(filmOf(short, PAGE).pages[1]!.lead).toBe(0.5);
  });

  it('before its start it’s the first moment, and past its end the last', () => {
    const film = filmOf(three(), PAGE);
    expect(filmAt(film, -3)).toMatchObject({ t: 0 });
    expect(filmAt(film, -3).page.index).toBe(0);
    const end = filmAt(film, 99);
    expect(end.page.index).toBe(2);
    expect(end.t).toBe(PAGE_SECONDS);
  });

  it('can start from a later page, or be one page alone', () => {
    const from = filmOf(three(), PAGE, { from: 1 });
    expect(from.pages.map((p) => p.index)).toEqual([1, 2]);
    // The page it starts on is simply there: nothing gives way to it.
    expect(from.pages[0]).toMatchObject({ from: 0, lead: 0 });
    expect(from.seconds).toBe(8);
    const only = filmOf(three(), PAGE, { from: 1, only: true });
    expect(only.pages.map((p) => p.index)).toEqual([1]);
    expect(only.seconds).toBe(3);
  });

  it('is framed by the page it starts on, each page at its own size', () => {
    const doc = three();
    const story = { sizeKey: 'story', unit: 'px' as const, width: 1080, height: 1920 };
    const mixed = { ...doc, pages: [doc.pages[0]!, { ...doc.pages[1]!, size: story }] };
    const film = filmOf(mixed, PAGE);
    expect(film.frame).toEqual(PAGE);
    expect(film.pages[1]!.size).toEqual({ width: 1080, height: 1920 });
    expect(filmOf(mixed, PAGE, { from: 1 }).frame).toEqual({ width: 1080, height: 1920 });
  });

  it('there’s something to play once a thing moves, a page gives way, or there’s a second page', () => {
    const still = docOf(box());
    expect(hasMotion(still)).toBe(false);
    expect(canPlay(still)).toBe(false);
    expect(hasMotion(docOf(box({ motion: { loop: 'pulse' } })))).toBe(true);
    expect(hasMotion(three())).toBe(true);
    const two = withPage(still, newPage());
    expect(hasMotion(two)).toBe(false);
    expect(canPlay(two)).toBe(true);
  });

  it('says seconds the way a person reads them', () => {
    expect(secondsShown(5)).toBe('5 s');
    expect(secondsShown(2.5)).toBe('2.5 s');
    expect(secondsShown(65)).toBe('1 min 5 s');
    expect(secondsShown(120)).toBe('2 min');
  });
});

// ------------------------------------------------------------------------------------------------ changing it

describe('changing how things move', () => {
  it('changes only the part that’s said, and takes a part off with nothing left behind', () => {
    const l = box({ motion: { in: 'pop', at: 1, loop: 'pulse' } });
    expect(motionChanged(l, { out: 'fade' })).toEqual({
      in: 'pop',
      at: 1,
      loop: 'pulse',
      out: 'fade',
    });
    expect(motionChanged(l, { in: null })).toEqual({ loop: 'pulse' });
    expect(motionChanged(l, { in: null, loop: null })).toBeUndefined();
    expect(motionChanged(l, { pace: 'medium' })).toEqual({ in: 'pop', at: 1, loop: 'pulse' });
    expect(motionChanged(box(), { in: 'words' })).toEqual({ in: 'rise' });
    expect(motionChanged(words(), { in: 'words' })).toEqual({ in: 'words' });
  });

  it('several picked things change together, each keeping what else it had', () => {
    const a = box({ motion: { loop: 'float' } });
    const b = words();
    const doc = withMotion(docOf(a, b), [a.id, b.id], { in: 'letters' });
    expect(thingIn(doc, a.id).motion).toEqual({ in: 'rise', loop: 'float' });
    expect(thingIn(doc, b.id).motion).toEqual({ in: 'letters' });
    const off = withMotion(doc, [a.id, b.id], { in: null, loop: null });
    expect(thingIn(off, a.id)).not.toHaveProperty('motion');
    expect(thingIn(off, b.id)).not.toHaveProperty('motion');
  });

  it('a copy of a thing moves the way it does', () => {
    const l = box({ motion: { in: 'pop', loop: 'pulse' } });
    expect(copyOfLayer(l, PAGE).motion).toEqual(l.motion);
  });

  it('a whole page comes in from the top down, a little apart, with grouped things together', () => {
    const low = box({ x: 100, y: 800 });
    const top = words('Headline', { x: 100, y: 60 });
    const mid1 = box({ x: 100, y: 400 });
    const mid2 = box({ x: 500, y: 430 });
    let doc = docOf(low, top, mid1, mid2);
    doc = withGroup(doc, [mid1.id, mid2.id]);
    doc = withPageAnimated(doc, null, 'letters', PAGE);
    const at = (id: string) => thingIn(doc, id).motion?.at ?? 0;
    expect(at(top.id)).toBe(0);
    expect(at(mid1.id)).toBeCloseTo(PAGE_STAGGER, 1);
    expect(at(mid2.id)).toBe(at(mid1.id));
    expect(at(low.id)).toBeGreaterThan(at(mid1.id));
    // Words come in their own way; everything else by the one it's played as.
    expect(thingIn(doc, top.id).motion!.in).toBe('letters');
    expect(thingIn(doc, low.id).motion!.in).toBe('rise');
    expect(pageComesIn(doc.pages[0]!)).toBe('letters');
  });

  it('things side by side on a row come in left to right', () => {
    const right = box({ x: 700, y: 310 });
    const left = box({ x: 100, y: 300 });
    const doc = withPageAnimated(docOf(right, left), null, 'fade', PAGE);
    expect(thingIn(doc, left.id).motion?.at ?? 0).toBe(0);
    expect(thingIn(doc, right.id).motion!.at).toBeGreaterThan(0);
  });

  it('on a page with a great deal on it, the last thing still comes in before the page ends', () => {
    const many = Array.from({ length: 40 }, (_, i) => box({ x: 10, y: 10 + i * 24 }));
    const doc = withPageAnimated(docOf(...many), null, 'fade', PAGE);
    const starts = doc.pages[0]!.layers.map((l) => l.motion?.at ?? 0);
    expect(Math.max(...starts) + inSeconds('fade')).toBeLessThanOrEqual(PAGE_SECONDS);
  });

  it('taking it off the page leaves what each thing does while it shows', () => {
    const a = box({ motion: { loop: 'pulse' } });
    const b = box({ y: 600 });
    const animated = withPageAnimated(docOf(a, b), null, 'pop', PAGE);
    const off = withPageAnimated(animated, null, null, PAGE);
    expect(thingIn(off, a.id).motion).toEqual({ loop: 'pulse' });
    expect(thingIn(off, b.id)).not.toHaveProperty('motion');
    expect(pageComesIn(off.pages[0]!)).toBeNull();
    // A page where things come in different ways has no one way to say.
    const mixed = withMotion(animated, [b.id], { in: 'fade' });
    expect(pageComesIn(mixed.pages[0]!)).toBeNull();
  });

  it('a page’s seconds and its way of giving way are kept only when they say something', () => {
    let doc = withPageTimed(blankDoc(), null, { seconds: 2.544, turn: 'wipe' });
    expect(doc.pages[0]).toMatchObject({ seconds: 2.54, turn: 'wipe' });
    doc = withPageTimed(doc, null, { seconds: PAGE_SECONDS });
    expect(doc.pages[0]).not.toHaveProperty('seconds');
    expect(doc.pages[0]).toMatchObject({ turn: 'wipe' });
    doc = withPageTimed(doc, null, { turn: null });
    expect(doc.pages[0]).not.toHaveProperty('turn');
    expect(withPageTimed(doc, null, { seconds: 500 }).pages[0]!.seconds).toBe(180);
    expect(withPageTimed(doc, null, { seconds: 0 }).pages[0]!.seconds).toBe(1);
    expect(
      DesignDoc.safeParse(withPageTimed(doc, null, { seconds: 7, turn: 'zoom' })).success,
    ).toBe(true);
  });

  it('a new page and a copy of one keep the pace of the page they come from', () => {
    const page = { ...blankDoc().pages[0]!, seconds: 3, turn: 'push' as const };
    expect(newPage(page)).toMatchObject({ seconds: 3, turn: 'push' });
    expect(newPage()).not.toHaveProperty('seconds');
    expect(copyOfPage(page)).toMatchObject({ seconds: 3, turn: 'push' });
  });
});

describe('a look at a change, played once', () => {
  it('is the part that changed: coming in, going out, or what it does while it shows', () => {
    const b = box({ motion: { in: 'rise', at: 1, loop: 'pulse', out: 'fade' } });
    const span = motionSpan(b.motion, 5);
    const [inFrom, inTo] = motionLook([b], 5, { in: 'rise' })!;
    expect(inFrom).toBeLessThan(span.inFrom);
    expect(inTo).toBeGreaterThan(span.inTo);
    expect(inTo).toBeLessThan(span.outFrom);
    const [loopFrom, loopTo] = motionLook([b], 5, { loop: 'pulse' })!;
    expect(loopFrom).toBe(span.inTo);
    expect(loopTo).toBeGreaterThan(loopFrom + 1);
    const [outFrom, outTo] = motionLook([b], 5, { out: 'fade' })!;
    expect(outFrom).toBeLessThan(span.outFrom);
    expect(outTo).toBe(5);
    // A new pace shows the thing coming in, when it does; else what else it does.
    expect(motionLook([b], 5, { pace: 'fast' })).toEqual(motionLook([b], 5, { in: 'rise' }));
    expect(motionLook([box({ motion: { loop: 'sway' } })], 5, { pace: 'slow' })![0]).toBe(0);
  });

  it('covers every thing changed, stays inside the page’s time, and is nothing when nothing moves', () => {
    const early = box({ motion: { in: 'fade' } });
    const late = box({ id: 'latelatelate', motion: { in: 'fade', at: 3 } });
    const [from, to] = motionLook([early, late], 5, { in: 'fade' })!;
    expect(from).toBe(0);
    expect(to).toBeGreaterThan(3.5);
    expect(to).toBeLessThanOrEqual(5);
    expect(motionLook([box()], 5, { in: null })).toBeNull();
    expect(motionLook([], 5, { in: 'fade' })).toBeNull();
  });

  it('a whole page coming in is watched until the last of it is there', () => {
    const doc = withPageAnimated(
      docOf(box({ y: 0 }), box({ id: 'secondsecond', y: 600 }), words()),
      null,
      'rise',
      PAGE,
    );
    const page = doc.pages[0]!;
    const last = Math.max(...page.layers.map((l) => motionSpan(l.motion, 5).inTo));
    const [from, to] = comingInLook(page)!;
    expect(from).toBe(0);
    expect(to).toBeGreaterThan(last);
    expect(to).toBeLessThanOrEqual(5);
    expect(comingInLook(blankDoc().pages[0]!)).toBeNull();
  });

  it('a page giving way is watched a moment either side of the turn, and only where there is one', () => {
    let doc = withPage(docOf(box()), newPage());
    expect(turnLook(doc, 0)).toBeNull();
    doc = withPageTimed(doc, doc.pages[0]!.id, { turn: 'push', seconds: 3 });
    const [from, to] = turnLook(doc, 0)!;
    expect(from).toBeLessThan(3);
    expect(from).toBeGreaterThan(2);
    expect(to).toBeGreaterThan(3 + TURN_SECONDS);
    expect(to).toBeLessThan(3 + PAGE_SECONDS);
    // The last page has no next page to give way to, whatever it says.
    expect(turnLook({ ...doc, pages: [doc.pages[0]!] }, 0)).toBeNull();
    expect(turnLook(doc, 1)).toBeNull();
  });
});

// ------------------------------------------------------------------------------------------------ a stand-in engine

/** A stand-in for the engine's pen: where a letter drawn now would land, and how faint. */
class FakePen {
  dx = 0;
  dy = 0;
  globalAlpha = 1;
  translate(x: number, y: number) {
    this.dx += x;
    this.dy += y;
  }
  rotate() {}
  setAttr(name: string, value: unknown) {
    if (name === 'globalAlpha') this.globalAlpha = Number(value);
  }
  /** Ten to a letter, and an A and a V tuck two closer, as a font's own spacing does. */
  measureText(text: string) {
    return { width: text.length * 10 - 2 * (text.match(/AV|VA/g)?.length ?? 0) };
  }
}

interface Letter {
  x: number;
  width: number;
  lineIndex: number;
  column: number;
  context: FakePen;
}

class FakeNode implements DrawnNode {
  readonly attrs: Record<string, unknown>;
  /** A box of words' lines, as the engine would have laid them out: made once, like the engine's own. */
  private lines: { text: string; width: number }[] | undefined;
  constructor(
    private readonly className: string,
    config: Record<string, unknown>,
  ) {
    this.attrs = { ...config };
  }
  setAttrs(attrs: Record<string, unknown>) {
    Object.assign(this.attrs, attrs);
  }
  getAttr(name: string) {
    return this.attrs[name];
  }
  getClassName() {
    return this.className;
  }
  private n(name: string) {
    return Number(this.attrs[name] ?? 0);
  }
  get textArr() {
    if (this.className !== 'Text') return undefined;
    this.lines ??= String(this.attrs.text ?? '')
      .split('\n')
      .map((text) => ({ text, width: new FakePen().measureText(text).width }));
    return this.lines;
  }
  x = () => this.n('x');
  y = () => this.n('y');
  width = () => (this.className === 'Ellipse' ? this.n('radiusX') * 2 : this.n('width'));
  height = () =>
    this.className === 'Text'
      ? this.n('fontSize') * this.n('lineHeight') * (this.textArr?.length ?? 1)
      : this.className === 'Ellipse'
        ? this.n('radiusY') * 2
        : this.n('height');
  scaleX = () => 1;
  scaleY = () => 1;
  rotation = () => this.n('rotation');
  /** The engine drawing these words a letter at a time: where each lands from where the line starts, and how faint. */
  drawnLetters(): { x: number; dy: number; alpha: number }[] {
    const draw = this.attrs.charRenderFunc as ((l: Letter) => void) | undefined;
    if (!draw) throw new Error('These words are drawn whole just now.');
    const out: { x: number; dy: number; alpha: number }[] = [];
    (this.textArr ?? []).forEach((line, lineIndex) => {
      // Lined up as the box says, then a letter at a time by each letter's own width.
      const spare = this.width() - line.width;
      const start =
        this.attrs.align === 'center' ? spare / 2 : this.attrs.align === 'right' ? spare : 0;
      let x = start;
      [...line.text].forEach((char, column) => {
        const pen = new FakePen();
        const width = pen.measureText(char).width;
        draw({ x, width, lineIndex, column, context: pen });
        out.push({ x: x + pen.dx - start, dy: pen.dy, alpha: pen.globalAlpha });
        x += width;
      });
    });
    return out;
  }
}

class FakeLayer {
  readonly nodes: unknown[] = [];
  draws = 0;
  add(...nodes: unknown[]) {
    this.nodes.push(...nodes);
  }
  draw() {
    this.draws += 1;
  }
}

const maker = (className: string) =>
  class extends FakeNode {
    constructor(config: Record<string, unknown>) {
      super(className, config);
    }
  };
const FAKE = {
  Text: maker('Text'),
  Image: maker('Image'),
  Rect: maker('Rect'),
  Ellipse: maker('Ellipse'),
  Line: maker('Line'),
  Layer: FakeLayer,
  Stage: class {
    add() {}
    destroy() {}
  },
} as unknown as StageKit;
const none = {
  srcOf: () => '',
  have: () => undefined,
  load: () => Promise.resolve(undefined),
};

const laidOut = (doc: DesignDoc) => {
  const laid = layOutPage(FAKE, doc.pages[0]!, PAGE, none);
  return {
    laid,
    layer: laid.layer as unknown as FakeLayer,
    node: (id: string) => laid.nodes[id] as unknown as FakeNode,
  };
};

describe('a page drawn at a moment', () => {
  it('is the same page laid out once, with only what moves put somewhere else', () => {
    const still = box({ x: 100, y: 100 });
    const mover = box({ x: 300, y: 300, motion: { in: 'rise' } });
    const doc = docOf(still, mover);
    const { laid, layer, node } = laidOut(doc);
    const drawsBefore = layer.draws;
    posePage(laid, doc.pages[0]!, PAGE, 0.2, 5);
    expect(layer.draws).toBe(drawsBefore + 1);
    expect(node(still.id).attrs).toMatchObject({ x: 100, y: 100, opacity: 1 });
    expect(node(still.id).attrs).not.toHaveProperty('visible');
    expect(node(mover.id).y()).toBeGreaterThan(300);
    expect(node(mover.id).attrs.visible).toBe(true);
    // Later, it's back exactly where it rests.
    posePage(laid, doc.pages[0]!, PAGE, 4, 5);
    expect(node(mover.id).attrs).toMatchObject({
      x: 300,
      y: 300,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
    });
  });

  it('a thing that can’t be seen yet isn’t drawn at all', () => {
    const late = box({ motion: { in: 'fade', at: 2 } });
    const doc = docOf(late);
    const { laid, node } = laidOut(doc);
    posePage(laid, doc.pages[0]!, PAGE, 1, 5);
    expect(node(late.id).attrs.visible).toBe(false);
    posePage(laid, doc.pages[0]!, PAGE, 2.3, 5);
    expect(node(late.id).attrs.visible).toBe(true);
  });

  it('a circle and a line turn and grow about their middles like everything else', () => {
    const circle = { ...newShape(PAGE, 'ellipse', BLUE), x: 200, y: 200, width: 100, height: 100 };
    const line = { ...newShape(PAGE, 'line', BLUE), x: 200, y: 600, width: 400 };
    const doc = docOf(
      { ...circle, motion: { in: 'grow' } } as DesignLayer,
      { ...line, motion: { in: 'grow' } } as DesignLayer,
    );
    const { laid, node } = laidOut(doc);
    posePage(laid, doc.pages[0]!, PAGE, 0.1, 5);
    const c = node(circle.id);
    const s = Number(c.attrs.scaleX);
    expect(s).toBeLessThan(1);
    expect(c.x() + 50 * s).toBeCloseTo(250);
    expect(c.y() + 50 * s).toBeCloseTo(250);
    const l = node(line.id);
    expect(l.x() + 200 * Number(l.attrs.scaleX)).toBeCloseTo(400);
    expect(l.y()).toBeCloseTo(600);
  });

  it('words are drawn a letter at a time only while they come in, and whole again at rest', () => {
    const heading = words('WAVE\nnow', { underline: true, motion: { in: 'letters' } });
    const doc = docOf(heading);
    const { laid, node } = laidOut(doc);
    const n = node(heading.id);
    expect(n.attrs.charRenderFunc).toBeUndefined();
    posePage(laid, doc.pages[0]!, PAGE, 0.1, 5);
    expect(n.attrs.charRenderFunc).toBeTypeOf('function');
    // Its underline would be there whole before its words.
    expect(n.attrs.textDecoration).toBe('');
    const letters = n.drawnLetters();
    expect(letters).toHaveLength(7);
    // The first is further along than the last, which hasn't started.
    expect(letters[0]!.alpha).toBeGreaterThan(0);
    expect(letters[6]!.alpha).toBe(0);
    posePage(laid, doc.pages[0]!, PAGE, 4, 5);
    expect(n.attrs.charRenderFunc).toBeUndefined();
    expect(n.attrs.textDecoration).toBe('underline');
    expect(n.attrs.letterPlay).toBeUndefined();
  });

  it('each letter drawn alone lands where the whole line has it, so nothing shifts as the words settle', () => {
    const heading = words('WAVE', { align: 'center', motion: { in: 'type' } });
    const doc = docOf(heading);
    const { laid, node } = laidOut(doc);
    posePage(laid, doc.pages[0]!, PAGE, 0.01, 5);
    const whole = new FakePen();
    // Where the line drawn whole has each letter: the words up to and with it, less the letter.
    const tucked = ['W', 'WA', 'WAV', 'WAVE'].map((upTo) => whole.measureText(upTo).width - 10);
    expect(tucked).toEqual([0, 10, 18, 28]);
    expect(
      node(heading.id)
        .drawnLetters()
        .map((l) => l.x),
    ).toEqual(tucked);
  });

  it('a word at a time moves a word’s letters together, and a line at a time a line’s', () => {
    const byWord = words('Go big now', { motion: { in: 'words' } });
    const byLine = words('one\ntwo', { motion: { in: 'lines' } });
    const doc = docOf(byWord, byLine);
    const { laid, node } = laidOut(doc);
    posePage(laid, doc.pages[0]!, PAGE, 0.25, 5);
    const w = node(byWord.id).drawnLetters();
    // "Go" together, "big" together and behind it.
    expect(w[0]!.dy).toBe(w[1]!.dy);
    expect(w[3]!.dy).toBe(w[5]!.dy);
    expect(w[3]!.alpha).toBeLessThan(w[0]!.alpha);
    const l = node(byLine.id).drawnLetters();
    expect(new Set(l.slice(0, 3).map((x) => x.alpha)).size).toBe(1);
    expect(l[3]!.alpha).toBeLessThan(l[0]!.alpha);
  });

  it('curved words keep their own drawing a letter at a time, moving or not', () => {
    const ring = words('Round we go', { curve: 0.5, motion: { in: 'hop' } });
    const doc = docOf(ring);
    const { laid, node } = laidOut(doc);
    const bentBefore = node(ring.id).attrs.charRenderFunc;
    expect(bentBefore).toBeTypeOf('function');
    posePage(laid, doc.pages[0]!, PAGE, 4, 5);
    expect(node(ring.id).attrs.charRenderFunc).toBeTypeOf('function');
  });

  it('a picture of the design is the design at rest: laying a page out never reads its motion', () => {
    const l = box({ x: 300, y: 300, motion: { in: 'fly', loop: 'turn', out: 'fade' } });
    const plain = makeNode(FAKE as unknown as NodeKit, l) as unknown as FakeNode;
    dressNode(plain, l, none, () => undefined);
    expect(plain.attrs).toMatchObject({ x: 300, y: 300, rotation: 0, opacity: 1, scaleX: 1 });
    expect(plain.attrs).not.toHaveProperty('visible');
  });
});

// ------------------------------------------------------------------------------------------------ the Assistant

describe('the Assistant and motion', () => {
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

  it('is told every way by the key a drawing keeps, and "none" to take one off', () => {
    const shape = DesignStepSchema.shape;
    for (const key of ['comeIn', 'startAt', 'whileShown', 'goOut', 'pace', 'seconds', 'turn'])
      expect(shape).toHaveProperty(key);
    for (const kind of MOTION_INS) {
      expect(DesignStepSchema.safeParse({ do: 'change', comeIn: kind }).success).toBe(true);
      expect(DesignStepSchema.safeParse({ do: 'change', goOut: kind }).success).toBe(true);
      expect(shape.comeIn.description).toContain(kind);
    }
    for (const kind of MOTION_LOOPS)
      expect(DesignStepSchema.safeParse({ do: 'change', whileShown: kind }).success).toBe(true);
    for (const kind of PAGE_TURNS)
      expect(DesignStepSchema.safeParse({ do: 'change_page', turn: kind }).success).toBe(true);
    for (const key of ['comeIn', 'whileShown', 'goOut', 'turn'])
      expect(DesignStepSchema.safeParse({ do: 'change', [key]: 'none' }).success).toBe(true);
    expect(DesignStepSchema.safeParse({ do: 'change', comeIn: 'teleport' }).success).toBe(false);
    expect(DesignStepSchema.safeParse({ do: 'change_page', seconds: 200 }).success).toBe(false);
  });

  it('sets how a thing moves, changes one part of it, and takes it off', () => {
    const l = box();
    const made = applySteps(docOf(l), ctx(), [
      step({ do: 'change', thingId: l.id, comeIn: 'pop', startAt: 0.4, whileShown: 'pulse' }),
    ]);
    expect(thingIn(made.doc, l.id).motion).toEqual({ in: 'pop', at: 0.4, loop: 'pulse' });
    expect(made.said[0]).toMatch(/how it moves/);
    const slower = applySteps(made.doc, ctx(), [
      step({ do: 'change', thingId: l.id, pace: 'slow', goOut: 'fade' }),
    ]);
    expect(thingIn(slower.doc, l.id).motion).toEqual({
      in: 'pop',
      at: 0.4,
      loop: 'pulse',
      out: 'fade',
      pace: 'slow',
    });
    const off = applySteps(slower.doc, ctx(), [
      step({ do: 'change', thingId: l.id, comeIn: 'none', whileShown: 'none', goOut: 'none' }),
    ]);
    expect(thingIn(off.doc, l.id)).not.toHaveProperty('motion');
    expect(DesignDoc.safeParse(slower.doc).success).toBe(true);
  });

  it('adds a thing already moving, and plays a way for words as Rise on a shape', () => {
    const made = applySteps(blankDoc(), ctx(), [
      step({ do: 'add_words', text: 'Grand opening', style: 'heading', comeIn: 'letters' }),
      step({ do: 'add_shape', shape: 'star', comeIn: 'words', startAt: 0.5 }),
    ]);
    const [heading, star] = made.doc.pages[0]!.layers;
    expect(heading!.motion).toEqual({ in: 'letters' });
    expect(star!.motion).toEqual({ in: 'rise', at: 0.5 });
  });

  it('says what to say when a start or a pace has nothing to time', () => {
    const l = box();
    const run = (s: DesignStep) => refused(() => applySteps(docOf(l), ctx(), [s]));
    expect(run(step({ do: 'change', thingId: l.id, startAt: 1 }))).toMatch(/Say comeIn too/);
    expect(run(step({ do: 'change', thingId: l.id, pace: 'fast' }))).toMatch(
      /Say comeIn, whileShown or goOut too/,
    );
  });

  it('changes how long a page shows, how it gives way, and brings a whole page in', () => {
    const a = words('Headline', { y: 60 });
    const b = box({ y: 500 });
    const two = withPage(docOf(a, b), newPage());
    const made = applySteps(two, ctx(), [
      step({ do: 'change_page', page: 1, seconds: 3, turn: 'push', comeIn: 'rise' }),
    ]);
    expect(made.doc.pages[0]).toMatchObject({ seconds: 3, turn: 'push' });
    expect(thingIn(made.doc, a.id).motion).toEqual({ in: 'rise' });
    expect(thingIn(made.doc, b.id).motion).toMatchObject({ in: 'rise', at: PAGE_STAGGER });
    expect(made.said[0]).toBe(
      'Change page 1: how long it shows, how it gives way to the next page and how everything on it comes in',
    );
    const off = applySteps(made.doc, ctx(), [
      step({ do: 'change_page', page: 1, turn: 'none', comeIn: 'none' }),
    ]);
    expect(off.doc.pages[0]).not.toHaveProperty('turn');
    expect(thingIn(off.doc, a.id)).not.toHaveProperty('motion');
    // Its color alone is said as it always was.
    const color = applySteps(two, ctx(), [step({ do: 'change_page', page: 1, color: 'brand' })]);
    expect(color.said[0]).toBe('Change page 1’s color');
  });

  it('refuses what can’t mean anything, and says why', () => {
    const one = docOf(box());
    const run = (doc: DesignDoc, s: DesignStep) => refused(() => applySteps(doc, ctx(), [s]));
    expect(run(one, step({ do: 'change_page', page: 1 }))).toMatch(
      /Say what to change about the page/,
    );
    expect(run(one, step({ do: 'change_page', page: 1, turn: 'fade' }))).toMatch(
      /Page 1 is the last page/,
    );
    expect(run(blankDoc(), step({ do: 'change_page', page: 1, comeIn: 'fade' }))).toMatch(
      /nothing on it to come in/,
    );
  });

  it('reads back how a thing moves and how a page plays, and says nothing of what doesn’t', () => {
    const mover = box({ motion: { in: 'pop', at: 0.4 } });
    const still = box({ y: 600 });
    const doc = withPageTimed(docOf(mover, still), null, { seconds: 3, turn: 'wipe' });
    const [page] = outlineOf(doc);
    expect(page).toMatchObject({ seconds: 3, turn: 'wipe' });
    expect(page!.things[0]!.motion).toEqual({ in: 'pop', at: 0.4 });
    expect(page!.things[1]).not.toHaveProperty('motion');
    const [plain] = outlineOf(docOf(box()));
    expect(plain).not.toHaveProperty('seconds');
    expect(plain).not.toHaveProperty('turn');
  });
});
