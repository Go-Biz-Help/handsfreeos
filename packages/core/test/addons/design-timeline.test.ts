/**
 * Design Studio's part 17b (docs/designstudio.md, "The timeline"), with no database and no browser: a design laid
 * out along time, and what a drag along it means. What's checked is what a person would notice: every block is
 * where the design plays it; a block dragged keeps its length and an end dragged leaves the other end alone; a way
 * out dragged to the page's end follows that end again; the sound's start can be cut off without moving what's
 * left; a drag lines up with what's near it, and otherwise lands on a tenth of a second; and nothing a drag makes
 * is anything the Motion panel's boxes couldn't.
 */
import { describe, expect, it } from 'vitest';
import { blankDoc, layerName, type DesignDoc, type DesignLayer } from '../../src/addons/design/doc';
import {
  filmSeconds,
  motionChanged,
  withMotion,
  withPageTimed,
  withSound,
  withSoundChanged,
} from '../../src/addons/design/film';
import { inSeconds, motionSpan, TURN_SECONDS, type Motion } from '../../src/addons/design/motion';
import { DESIGN_SIZES, pageSizeOf } from '../../src/addons/design/sizes';
import { soundRamps, type DesignSound } from '../../src/addons/design/sound';
import { newPage, newShape, withLayer, withPage } from '../../src/addons/design/things';
import {
  clockTime,
  pageAtTime,
  pageEndTo,
  rulerMarks,
  rulerTime,
  secondsExact,
  snapped,
  snappedBlock,
  soundFileAt,
  soundGripAt,
  soundGripTo,
  THING_GRIPS,
  thingGripAt,
  thingGripSpan,
  thingGripTo,
  timelineOf,
  timelineSnaps,
  type SoundGrip,
} from '../../src/addons/design/timeline';

const PAGE = pageSizeOf(DESIGN_SIZES.find((s) => s.key === 'square')!);

const box = (motion?: Motion, over: Partial<DesignLayer> = {}): DesignLayer =>
  ({ ...newShape(PAGE, 'rect', '#2d69d8'), ...(motion ? { motion } : {}), ...over }) as DesignLayer;
const docOf = (...layers: DesignLayer[]): DesignDoc =>
  layers.reduce((d, l) => withLayer(d, l), blankDoc());
const thingIn = (doc: DesignDoc, id: string): DesignLayer =>
  doc.pages.flatMap((p) => p.layers).find((l) => l.id === id)!;

const FILE = '0b0f6f0e-6c1c-4c57-9d59-6f1d0a2f8a11';
const song = (more: Partial<DesignSound> = {}): DesignSound => ({
  file: FILE,
  name: 'Song.mp3',
  seconds: 60,
  ...more,
});

/** Three pages: 5 s, then 3 s brought by a push, then 4 s with no turn. A box on each. */
function threePages(): { doc: DesignDoc; ids: readonly [string, string, string] } {
  const a = box({ in: 'rise', at: 1 });
  const b = box({ in: 'fade', out: 'fade' });
  const c = box();
  let doc = docOf(a);
  const first = doc.pages[0]!.id;
  doc = withPageTimed(doc, first, { turn: 'push' });
  const second = { ...newPage(), seconds: 3 };
  doc = withPage(doc, second, first);
  doc = withPageTimed(doc, second.id, { turn: null });
  const third = { ...newPage(), seconds: 4 };
  doc = withPage(doc, third, second.id);
  doc = withLayer(doc, b, second.id);
  doc = withLayer(doc, c, third.id);
  return { doc, ids: [a.id, b.id, c.id] };
}

// ------------------------------------------------------------------------------------------------ what it shows

describe('a design along time', () => {
  it('puts its pages one after another, each with the turn that brings it', () => {
    const { doc } = threePages();
    const line = timelineOf(doc, 0);
    expect(line.seconds).toBe(12);
    expect(line.seconds).toBe(filmSeconds(doc));
    expect(line.pages.map((p) => [p.from, p.seconds, p.lead])).toEqual([
      [0, 5, 0],
      [5, 3, TURN_SECONDS],
      [8, 4, 0],
    ]);
    expect(line.pages.map((p) => p.id)).toEqual(doc.pages.map((p) => p.id));
  });

  it('shows the things of the page asked for, in that page’s own time', () => {
    const { doc, ids } = threePages();
    const first = timelineOf(doc, 0);
    expect(first.page.index).toBe(0);
    expect([first.own, first.plays]).toEqual([0, 5]);
    expect(first.things.map((t) => t.id)).toEqual([ids[0]]);
    const rise = first.things[0]!;
    expect(rise.in).toEqual({ from: 1, to: 1 + inSeconds('rise'), way: 'rise' });
    expect(rise.out).toBeUndefined();
    // It's on the page from when it starts coming in until the page ends.
    expect(rise.shows).toEqual({ from: 1, to: 5 });

    // The second page's own time starts once the push has brought it.
    const second = timelineOf(doc, 1);
    expect(second.own).toBeCloseTo(5 + TURN_SECONDS, 9);
    expect(second.plays).toBeCloseTo(3 - TURN_SECONDS, 9);
    const fade = second.things[0]!;
    expect(fade.in!.from).toBeCloseTo(5 + TURN_SECONDS, 9);
    expect(fade.in!.to).toBeCloseTo(5 + TURN_SECONDS + inSeconds('fade'), 9);
    // Nobody said when it leaves: just in time to be gone as the page ends.
    expect(fade.out).toMatchObject({ way: 'fade', follows: true });
    expect(fade.out!.to).toBeCloseTo(8, 9);
    expect(fade.out!.from).toBeCloseTo(8 - inSeconds('fade'), 9);

    // A thing that doesn't move is there for the whole of its page.
    const third = timelineOf(doc, 2);
    expect(third.things[0]).toMatchObject({ id: ids[2], shows: { from: 8, to: 12 } });
    expect(third.things[0]!.in).toBeUndefined();
  });

  it('lists the thing in front first, as Layers does, by the name Layers gives it', () => {
    const back = box();
    const front = box({ loop: 'pulse' });
    const line = timelineOf(docOf(back, front), 0);
    expect(line.things.map((t) => t.id)).toEqual([front.id, back.id]);
    expect(line.things[0]).toMatchObject({ name: 'Box', kind: 'shape', loop: 'pulse' });
    expect(line.things[0]!.name).toBe(layerName(front));
  });

  it('is where the design plays each thing, whatever its times', () => {
    const cases: Motion[] = [
      { in: 'pop', at: 0.42, inFor: 1.26 },
      { in: 'rise', out: 'drop', outAt: 3, outFor: 0.5 },
      { out: 'fade', outFor: 2 },
      { in: 'fade', at: 4.9, out: 'fade' },
    ];
    for (const m of cases) {
      const l = box(m);
      const line = timelineOf(docOf(l), 0);
      const span = motionSpan(m, 5);
      const t = line.things[0]!;
      if (m.in) expect([t.in!.from, t.in!.to]).toEqual([span.inFrom, span.inTo]);
      if (m.out) expect([t.out!.from, t.out!.to]).toEqual([span.outFrom, span.outTo]);
      expect(t.out?.follows ?? null).toBe(m.out ? m.outAt === undefined : null);
    }
  });

  it('knows which page is showing at any moment', () => {
    const line = timelineOf(threePages().doc, 0);
    expect([0, 4.99, 5, 7.9, 8, 11.9, 12, 99].map((t) => pageAtTime(line, t))).toEqual([
      0, 0, 1, 1, 2, 2, 2, 2,
    ]);
  });
});

describe('the sound along time', () => {
  it('starts when it’s told, and is last heard at its end or the design’s', () => {
    const doc = withSound(threePages().doc, song({ at: 2 }));
    const long = timelineOf(doc, 0).sound!;
    // A minute of song under twelve seconds: cut where the design ends, and faded there.
    expect(long).toMatchObject({ name: 'Song.mp3', from: 2, to: 12, heard: true, cut: true });
    expect(long.out).toEqual({ from: 11, to: 12 });
    expect(long.in).toBeNull();
    expect(long.parts).toEqual([{ at: 2, from: 0, seconds: 10 }]);

    const short = timelineOf(withSound(doc, song({ seconds: 4, at: 1, fadeIn: 1 })), 0).sound!;
    expect(short).toMatchObject({ from: 1, to: 5, cut: false, out: null });
    expect(short.in).toEqual({ from: 1, to: 2 });
  });

  it('shows each time round of a sound that starts again', () => {
    const doc = withSound(threePages().doc, song({ seconds: 5, again: true }));
    expect(timelineOf(doc, 0).sound!.parts.map((p) => [p.at, p.seconds])).toEqual([
      [0, 5],
      [5, 5],
      [10, 2],
    ]);
  });

  it('says so when none of it is heard', () => {
    const doc = withSound(threePages().doc, song({ at: 40 }));
    expect(timelineOf(doc, 0).sound).toMatchObject({ from: 40, heard: false, parts: [] });
    expect(timelineOf(threePages().doc, 0).sound).toBeNull();
  });
});

// ------------------------------------------------------------------------------------------------ dragging a thing

/** The thing after a grip of it is dragged to a moment of its page's own time. */
const dragged = (
  l: DesignLayer,
  plays: number,
  grip: (typeof THING_GRIPS)[number],
  to: number,
): Motion | undefined => {
  const change = thingGripTo(l, plays, grip, to);
  return change ? motionChanged(l, change) : l.motion;
};

describe('dragging a thing’s coming in', () => {
  const l = box({ in: 'rise', at: 1 });
  const takes = inSeconds('rise');

  it('says where each grip is', () => {
    expect(thingGripAt(l, 5, 'in')).toBe(1);
    expect(thingGripAt(l, 5, 'in-from')).toBe(1);
    expect(thingGripAt(l, 5, 'in-to')).toBe(1 + takes);
    expect(thingGripSpan(l, 5, 'in')).toBeCloseTo(takes, 9);
    // No way out: nothing there to hold.
    expect(thingGripAt(l, 5, 'out')).toBeNull();
    expect(thingGripTo(l, 5, 'out', 2)).toBeNull();
    expect(thingGripSpan(l, 5, 'out-to')).toBe(0);
  });

  it('moves the block and keeps how long it takes', () => {
    expect(dragged(l, 5, 'in', 2.5)).toEqual({ in: 'rise', at: 2.5 });
    // A time nobody gave stays the way's own.
    expect(dragged(l, 5, 'in', 2.5)).not.toHaveProperty('inFor');
    expect(dragged(l, 5, 'in', -3)).toEqual({ in: 'rise' });
    // Never so late that the page ends before it starts.
    expect(dragged(l, 5, 'in', 99)).toEqual({ in: 'rise', at: 4.8 });
    // To a hundredth of a second: fine enough for a beat.
    expect(dragged(l, 5, 'in', 0.4688)).toEqual({ in: 'rise', at: 0.47 });
  });

  it('changes how long it takes by its end, and its start stays', () => {
    expect(dragged(l, 5, 'in-to', 3)).toEqual({ in: 'rise', at: 1, inFor: 2 });
    expect(dragged(l, 5, 'in-to', 0)).toEqual({ in: 'rise', at: 1, inFor: 0.1 });
    // No longer than the page has left.
    expect(dragged(l, 5, 'in-to', 99)).toEqual({ in: 'rise', at: 1, inFor: 4 });
  });

  it('changes when it starts by its start, and its end stays', () => {
    const early = dragged(l, 5, 'in-from', 0.5)!;
    expect(early).toEqual({ in: 'rise', at: 0.5, inFor: 1.2 });
    expect(motionSpan(early, 5).inTo).toBeCloseTo(1 + takes, 9);
    // Never past its own end, and never before the page starts.
    expect(dragged(l, 5, 'in-from', 99)).toEqual({ in: 'rise', at: 1.6, inFor: 0.1 });
    expect(dragged(l, 5, 'in-from', -1)).toEqual({ in: 'rise', inFor: 1.7 });
  });
});

describe('dragging a thing’s going out', () => {
  const follows = box({ in: 'fade', out: 'fade' });
  const told = box({ in: 'fade', out: 'fade', outAt: 2, outFor: 1 });

  it('says where each grip is', () => {
    expect(thingGripAt(follows, 5, 'out')).toBeCloseTo(5 - inSeconds('fade'), 9);
    expect(thingGripAt(follows, 5, 'out-to')).toBe(5);
    expect(thingGripAt(told, 5, 'out-from')).toBe(2);
    expect(thingGripAt(told, 5, 'out-to')).toBe(3);
    expect(thingGripSpan(told, 5, 'out')).toBe(1);
  });

  it('moves the block: it’s gone from when it’s told', () => {
    expect(dragged(told, 5, 'out', 3.2)).toMatchObject({ outAt: 3.2, outFor: 1 });
    expect(dragged(follows, 5, 'out', 2)).toMatchObject({ outAt: 2 });
    expect(dragged(follows, 5, 'out', 2)).not.toHaveProperty('outFor');
    // Never before it has come in.
    expect(dragged(told, 5, 'out', 0)).toMatchObject({ outAt: inSeconds('fade') });
  });

  it('follows the page’s end again once it’s dragged there', () => {
    const back = dragged(told, 5, 'out', 4.2)!;
    expect(back).not.toHaveProperty('outAt');
    expect(back).toMatchObject({ outFor: 1 });
    expect(motionSpan(back, 5)).toMatchObject({ outFrom: 4, outTo: 5 });
    // And then it moves with the page: on a longer page it still leaves as the page ends.
    expect(motionSpan(back, 8)).toMatchObject({ outFrom: 7, outTo: 8 });
  });

  it('changes how long it takes by its end', () => {
    expect(dragged(told, 5, 'out-to', 4.5)).toMatchObject({ outAt: 2, outFor: 2.5 });
    expect(dragged(told, 5, 'out-to', 99)).toMatchObject({ outAt: 2, outFor: 3 });
    // One that followed the page's end and now ends sooner starts when it did.
    const sooner = dragged(follows, 5, 'out-to', 4.7)!;
    expect(sooner).toMatchObject({ outAt: 4.4, outFor: 0.3 });
    // Its end left at the page's end, it goes on following it.
    expect(dragged(follows, 5, 'out-to', 5)).not.toHaveProperty('outAt');
  });

  it('changes when it starts by its start, and its end stays', () => {
    expect(dragged(told, 5, 'out-from', 2.4)).toMatchObject({ outAt: 2.4, outFor: 0.6 });
    expect(dragged(told, 5, 'out-from', 99)).toMatchObject({ outAt: 2.9, outFor: 0.1 });
    // One that follows the page's end has only a length to change, and goes on following it.
    const longer = dragged(follows, 5, 'out-from', 3)!;
    expect(longer).toEqual({ in: 'fade', out: 'fade', outFor: 2 });
    expect(motionSpan(longer, 5)).toMatchObject({ outFrom: 3, outTo: 5 });
  });

  it('leaves a thing with no way in room to go out from the start', () => {
    const only = box({ out: 'drop', outAt: 2 });
    // 0 would mean nobody said, so the soonest it can be told is a tenth of a second in.
    expect(dragged(only, 5, 'out', 0)).toMatchObject({ outAt: 0.1 });
  });
});

describe('every drag of a thing', () => {
  it('is a change the Motion panel’s boxes could make, and the same however many moves it takes', () => {
    const l = box({ in: 'pop', at: 0.5, out: 'fade', outAt: 3, outFor: 0.8, ramp: 'both' });
    for (const grip of THING_GRIPS) {
      for (const to of [-2, 0, 0.33, 1.7, 2.5, 4.2, 5, 9]) {
        const change = thingGripTo(l, 5, grip, to)!;
        expect(
          Object.keys(change).every((k) => ['at', 'inFor', 'outAt', 'outFor'].includes(k)),
        ).toBe(true);
        const once = motionChanged(l, change);
        // Applied again to what it made, nothing more happens: a drag is worked out from where it began.
        expect(motionChanged({ ...l, motion: once } as DesignLayer, change)).toEqual(once);
        // What it didn't touch is as it was.
        expect(once).toMatchObject({ in: 'pop', out: 'fade', ramp: 'both' });
        // And it plays inside its page, coming in before it goes out.
        const span = motionSpan(once, 5);
        expect(span.inFrom).toBeGreaterThanOrEqual(0);
        expect(span.outTo).toBeLessThanOrEqual(5);
        expect(span.outFrom).toBeGreaterThanOrEqual(span.inTo - 1e-9);
      }
    }
  });

  it('goes through the drawing like any other change to how a thing moves', () => {
    const l = box({ in: 'rise' });
    const doc = withMotion(docOf(l), [l.id], thingGripTo(l, 5, 'in', 1.5)!);
    expect(thingIn(doc, l.id).motion).toEqual({ in: 'rise', at: 1.5 });
    expect(timelineOf(doc, 0).things[0]!.in!.from).toBe(1.5);
  });
});

// ------------------------------------------------------------------------------------------------ dragging the sound

/** The sound after a grip of it is dragged to a moment of a design 12 seconds long. */
const heard = (sound: DesignSound, grip: SoundGrip, to: number): DesignSound =>
  withSoundChanged(withSound(blankDoc(), sound), soundGripTo(sound, 12, grip, to)).sound!;

describe('dragging the sound', () => {
  it('says where each grip is', () => {
    const s = song({ at: 2, from: 10, fadeIn: 1.5 });
    expect(soundGripAt(s, 12, 'sound')).toBe(2);
    expect(soundGripAt(s, 12, 'sound-from')).toBe(2);
    // It would go on past the design's end, so its end is held there.
    expect(soundGripAt(s, 12, 'sound-to')).toBe(12);
    expect(soundGripAt(s, 12, 'fade-in')).toBe(3.5);
    expect(soundGripAt(s, 12, 'fade-out')).toBe(11);
    const short = song({ seconds: 4, at: 1 });
    expect(soundGripAt(short, 12, 'sound-to')).toBe(5);
    // No fades: their grips sit at its start and where it's last heard.
    expect(soundGripAt(short, 12, 'fade-in')).toBe(1);
    expect(soundGripAt(short, 12, 'fade-out')).toBe(5);
  });

  it('moves the whole of it along the design', () => {
    expect(heard(song(), 'sound', 3.25)).toEqual(song({ at: 3.25 }));
    expect(heard(song({ at: 3 }), 'sound', -1)).toEqual(song());
    // Never off the end, where it wouldn't be heard.
    expect(heard(song(), 'sound', 99)).toEqual(song({ at: 11.5 }));
  });

  it('cuts its start off, or lets it back out, and what’s left is heard exactly when it was', () => {
    const s = song({ at: 2, from: 10 });
    const cut = heard(s, 'sound-from', 5);
    expect(cut).toEqual(song({ at: 5, from: 13 }));
    // The same moment of the song is under the same moment of the design.
    expect(soundFileAt(cut, 7)).toBe(soundFileAt(s, 7));
    // Let out as far as the design's start, or the song's.
    expect(heard(s, 'sound-from', -5)).toEqual(song({ from: 8 }));
    expect(heard(song({ at: 6, from: 2 }), 'sound-from', 0)).toEqual(song({ at: 4 }));
    // And never cut to nothing: half a second is always left.
    const short = song({ seconds: 4, at: 1 });
    expect(heard(short, 'sound-from', 99)).toEqual(song({ seconds: 4, at: 4.5, from: 3.5 }));
  });

  it('stops it sooner by its end, and its own end is its own end again', () => {
    const short = song({ seconds: 4, at: 1 });
    expect(heard(short, 'sound-to', 3)).toEqual(song({ seconds: 4, at: 1, to: 2 }));
    expect(heard(song({ seconds: 4, at: 1, to: 2 }), 'sound-to', 99)).toEqual(short);
    expect(heard(short, 'sound-to', 0)).toEqual(song({ seconds: 4, at: 1, to: 0.5 }));
    // Counted in the sound's own time, from where it starts.
    expect(heard(song({ at: 2, from: 10 }), 'sound-to', 8)).toEqual(
      song({ at: 2, from: 10, to: 16 }),
    );
  });

  it('sets how long it fades in and out', () => {
    const s = song({ at: 2 });
    expect(heard(s, 'fade-in', 4.5)).toEqual(song({ at: 2, fadeIn: 2.5 }));
    expect(heard(song({ at: 2, fadeIn: 2 }), 'fade-in', 0)).toEqual(s);
    // The fade out ends when it's last heard: dragged back from there, it's that long.
    expect(heard(s, 'fade-out', 9)).toEqual(song({ at: 2, fadeOut: 3 }));
    // Dragged to the end, there's none.
    expect(heard(s, 'fade-out', 12)).toEqual(song({ at: 2, fade: false }));
    // Neither is ever longer than it's played: half of what there is.
    const short = song({ seconds: 4, at: 1 });
    expect(heard(short, 'fade-in', 99)).toEqual(song({ seconds: 4, at: 1, fadeIn: 2 }));
    expect(heard(short, 'fade-out', -99)).toEqual(song({ seconds: 4, at: 1, fadeOut: 2 }));
  });

  it('shows the fades where the design plays them after a drag', () => {
    const s = heard(heard(song({ at: 2 }), 'fade-in', 4), 'fade-out', 10);
    const ramps = soundRamps(s, 12)!;
    expect(ramps.in).toEqual({ from: 2, to: 4 });
    expect(ramps.out).toEqual({ from: 10, to: 12 });
    expect(timelineOf(withSound(threePages().doc, s), 0).sound).toMatchObject({
      in: { from: 2, to: 4 },
      out: { from: 10, to: 12 },
    });
  });
});

describe('dragging a page’s end', () => {
  it('changes how long the page shows, inside its limits', () => {
    const line = timelineOf(threePages().doc, 0);
    expect(pageEndTo(line.pages[1]!, 9.5)).toBe(4.5);
    expect(pageEndTo(line.pages[1]!, 9.468)).toBe(4.47);
    expect(pageEndTo(line.pages[1]!, 0)).toBe(1);
    expect(pageEndTo(line.pages[1]!, 999)).toBe(180);
  });
});

// ------------------------------------------------------------------------------------------------ lining things up

describe('lining up with what’s near', () => {
  it('offers where pages start, the showing page’s own time, its things and the sound', () => {
    const { doc, ids } = threePages();
    const withSong = withSound(doc, song({ at: 2, fadeIn: 1 }));
    const line = timelineOf(withSong, 1);
    const snaps = timelineSnaps(line);
    for (const t of [0, 5, 5.7, 8, 12, 2, 3, 11, 6.3, 7.4]) expect(snaps).toContain(t);
    expect([...snaps].sort((a, b) => a - b)).toEqual(snaps);
    // What's being dragged doesn't line up with itself.
    const butThing = timelineSnaps(line, ids[1]);
    expect(butThing).not.toContain(6.3);
    expect(butThing).toContain(2);
    const butSound = timelineSnaps(line, 'sound');
    expect(butSound).not.toContain(2);
    expect(butSound).not.toContain(3);
    expect(butSound).toContain(6.3);
  });

  it('takes a time to what’s near, and otherwise to a tenth of a second', () => {
    const snaps = [0, 1.47, 5];
    expect(snapped(1.5, snaps, 0.05)).toEqual({ t: 1.47, to: 1.47 });
    expect(snapped(1.53, snaps, 0.05)).toEqual({ t: 1.5, to: null });
    expect(snapped(3.34, snaps, 0.05)).toEqual({ t: 3.3, to: null });
    // The nearest wins.
    expect(snapped(1.44, [1.4, 1.47], 0.1)).toEqual({ t: 1.47, to: 1.47 });
  });

  it('lines a block up by whichever end is nearer', () => {
    const snaps = [2, 5];
    // Its end is nearer the page's end than its start is to anything.
    expect(snappedBlock(4.27, 0.7, snaps, 0.1)).toEqual({ t: 4.3, to: 5 });
    expect(snappedBlock(2.04, 0.7, snaps, 0.1)).toEqual({ t: 2, to: 2 });
    expect(snappedBlock(3.14, 0.7, snaps, 0.1)).toEqual({ t: 3.1, to: null });
  });
});

// ------------------------------------------------------------------------------------------------ its ruler

describe('the ruler', () => {
  it('marks gaps far enough apart to read, whatever the zoom', () => {
    expect(rulerMarks(100)).toEqual({ gap: 1, small: 5 });
    expect(rulerMarks(40)).toEqual({ gap: 2, small: 2 });
    expect(rulerMarks(700)).toEqual({ gap: 0.1, small: 1 });
    expect(rulerMarks(8)).toEqual({ gap: 10, small: 5 });
    expect(rulerMarks(0.01).gap).toBe(300);
    for (const scale of [3, 8, 20, 64, 150, 400]) {
      const { gap } = rulerMarks(scale);
      expect(gap * scale).toBeGreaterThanOrEqual(64);
    }
  });

  it('says a moment shortly', () => {
    expect([0, 2.5, 59.9, 60, 65, 600].map(rulerTime)).toEqual([
      '0',
      '2.5',
      '59.9',
      '1:00',
      '1:05',
      '10:00',
    ]);
    expect([0, 2.44, 65.3, 600].map(clockTime)).toEqual([
      '0:00.00',
      '0:02.44',
      '1:05.30',
      '10:00.00',
    ]);
    // What a drag says is as fine as what's kept, with no noughts on the end.
    expect([0, 2, 0.5, 1.26, 1.264, 59.99, 60, 65.5, 125.25].map(secondsExact)).toEqual([
      '0 s',
      '2 s',
      '0.5 s',
      '1.26 s',
      '1.26 s',
      '59.99 s',
      '1 min',
      '1 min 5.5 s',
      '2 min 5.25 s',
    ]);
  });
});
