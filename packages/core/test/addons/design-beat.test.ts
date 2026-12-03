/**
 * Design Studio's part 17c (docs/designstudio.md, "The music's beat"), with no database and no browser. Finding a
 * song's beat by listening: made-up songs with a beat that's known, and sounds that have none. Then the beat as a
 * drawing keeps it, where its marks fall along the design however the sound is cut, moved or started again, which
 * of them a timeline marks, a drag landing on one, and the Assistant reading and setting it.
 */
import { describe, expect, it } from 'vitest';
import { BEAT_LISTEN_LEAST, findBeat } from '../../src/addons/design/beat';
import { blankDoc, DesignDoc } from '../../src/addons/design/doc';
import { withPageTimed, withSound, withSoundChanged } from '../../src/addons/design/film';
import { DesignStep } from '../../src/addons/design/schemas';
import {
  BEAT_BPM_LEAST,
  BEAT_BPM_MOST,
  DesignSound,
  soundBeats,
  soundChanged,
  soundVolumeAt,
  tidySound,
} from '../../src/addons/design/sound';
import {
  applySteps,
  soundToRead,
  StepRefused,
  type StepsContext,
} from '../../src/addons/design/steps';
import {
  BEAT_ROOM,
  beatsShown,
  snappedTo,
  soundGripTo,
  timelineOf,
  timelineSnaps,
} from '../../src/addons/design/timeline';
import { DESIGN_STEP_WORDS } from '../../src/addons/design/words';

const RATE = 8000;

/** The same "random" numbers every run. */
function dice(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A drum hit at `at` seconds: a low thump that dies away, a short hiss, or a crack with some of both. */
function hit(
  into: Float32Array,
  at: number,
  loud: number,
  kind: 'kick' | 'hat' | 'snare',
  roll: () => number,
) {
  const from = Math.round(at * RATE);
  const long = kind === 'kick' ? 0.09 : kind === 'snare' ? 0.07 : 0.02;
  for (let j = 0; j < long * RATE && from + j < into.length; j++) {
    if (from + j < 0) continue;
    const t = j / RATE;
    const fall = Math.exp(-t / (long / 4));
    const thump = Math.sin(2 * Math.PI * (kind === 'snare' ? 190 : 90) * t);
    const hiss = roll() * 2 - 1;
    into[from + j]! +=
      loud * fall * (kind === 'kick' ? thump : kind === 'snare' ? 0.5 * thump + 0.5 * hiss : hiss);
  }
}

/** A song: a kick on every beat from `first`, with whatever else is asked for laid over it. */
function song(opts: {
  seconds: number;
  bpm: number;
  first: number;
  /** A hi-hat halfway between beats: true for a quiet one, or how loud. */
  hats?: boolean | number;
  /** A snare in place of every other kick, as a drummer plays it. */
  snare?: boolean;
  /** A drummer who isn't a machine: each hit up to this many seconds early or late. */
  loose?: number;
  /** A bass note that hums all the way through. */
  bass?: boolean;
  /** Hiss under everything, from 0 to 1. */
  hiss?: number;
  seed?: number;
}): Float32Array {
  const roll = dice(opts.seed ?? 7);
  const out = new Float32Array(Math.round(opts.seconds * RATE));
  const gap = 60 / opts.bpm;
  const off = () => (opts.loose ? (roll() * 2 - 1) * opts.loose : 0);
  let n = 0;
  for (let at = opts.first; at < opts.seconds; at += gap, n++) {
    if (opts.snare && n % 2) hit(out, at + off(), 0.6, 'snare', roll);
    else hit(out, at + off(), 0.8, 'kick', roll);
    if (opts.hats)
      hit(out, at + gap / 2 + off(), opts.hats === true ? 0.25 : opts.hats, 'hat', roll);
  }
  const hiss = opts.hiss ?? 0.01;
  for (let j = 0; j < out.length; j++) {
    if (j / RATE < opts.first - 0.01) continue;
    out[j]! += (roll() * 2 - 1) * hiss;
    if (opts.bass) out[j]! += 0.15 * Math.sin((2 * Math.PI * 55 * j) / RATE);
  }
  return out;
}

describe('finding a beat', () => {
  it('finds how many beats a minute, and where the first falls', () => {
    const found = findBeat(song({ seconds: 30, bpm: 120, first: 0.25 }), RATE);
    expect(found?.bpm).toBe(120);
    expect(found?.first).toBeCloseTo(0.25, 1);
    expect(Math.abs(found!.first - 0.25)).toBeLessThan(0.015);
  });

  it('finds a beat that isn’t a round number', () => {
    for (const [bpm, first] of [
      [97, 0.1],
      [128, 0.33],
      [174, 0.05],
      [84, 0.4],
    ] as const) {
      const found = findBeat(song({ seconds: 40, bpm, first, hats: true }), RATE);
      expect(found?.bpm, `${bpm} a minute`).toBe(bpm);
      expect(Math.abs(found!.first - first), `${bpm}: first at ${found!.first}`).toBeLessThan(0.02);
    }
    // Between two whole numbers, it says what it hears rather than the nearest one.
    const between = findBeat(song({ seconds: 60, bpm: 143.5, first: 0.2 }), RATE);
    expect(Math.abs(between!.bpm - 143.5)).toBeLessThan(0.06);
  });

  it('hears the beat through hi-hats, a bass that hums and hiss', () => {
    const found = findBeat(
      song({ seconds: 45, bpm: 110, first: 0.3, hats: true, bass: true, hiss: 0.06 }),
      RATE,
    );
    expect(found?.bpm).toBe(110);
    expect(Math.abs(found!.first - 0.3)).toBeLessThan(0.02);
  });

  it('a slow song is found at its own beat, or at twice it: its marks are on the music either way', () => {
    const found = findBeat(song({ seconds: 40, bpm: 70, first: 0.2 }), RATE);
    expect([70, 140]).toContain(found?.bpm);
    // Whichever it is, a mark falls on the first kick.
    const gap = 60 / found!.bpm;
    const off = (((0.2 - found!.first) % gap) + gap) % gap;
    expect(Math.min(off, gap - off)).toBeLessThan(0.02);
  });

  it('counts a kick and a snare taking turns as one beat each, with hi-hats between', () => {
    for (const bpm of [92, 100, 124, 150]) {
      const found = findBeat(song({ seconds: 40, bpm, first: 0.2, snare: true, hats: 0.35 }), RATE);
      expect(found?.bpm, `${bpm} a minute`).toBe(bpm);
      // A mark is on the first kick: on a snare would do as well, and between them wouldn't.
      const gap = 60 / bpm;
      const off = (((found!.first - 0.2) % gap) + gap) % gap;
      expect(Math.min(off, gap - off), `${bpm}: first at ${found!.first}`).toBeLessThan(0.02);
    }
  });

  it('follows a drummer who is a little early and a little late', () => {
    const found = findBeat(
      song({ seconds: 60, bpm: 104, first: 0.3, snare: true, hats: true, loose: 0.012 }),
      RATE,
    );
    expect(Math.abs(found!.bpm - 104)).toBeLessThan(0.3);
  });

  it('puts the first beat where the music comes in, not in the quiet before it', () => {
    const found = findBeat(song({ seconds: 30, bpm: 120, first: 2, hiss: 0.005 }), RATE);
    expect(found?.bpm).toBe(120);
    expect(Math.abs(found!.first - 2)).toBeLessThan(0.02);
  });

  it('its marks are still on the beat three minutes in', () => {
    const found = findBeat(song({ seconds: 180, bpm: 126, first: 0.15, hats: true }), RATE)!;
    expect(found.bpm).toBe(126);
    // The last beat of the song, counted from what was found and from what was played.
    const beats = Math.floor((179 - 0.15) / (60 / 126));
    const said = found.first + beats * (60 / found.bpm);
    const played = 0.15 + beats * (60 / 126);
    expect(Math.abs(said - played)).toBeLessThan(0.02);
  });

  it('takes any rate the browser reads the sound out at', () => {
    const at8 = song({ seconds: 20, bpm: 100, first: 0.2 });
    // The same song at 11,025 a second: each sample held for a little longer.
    const rate = 11025;
    const at11 = new Float32Array(Math.round((at8.length / RATE) * rate));
    for (let j = 0; j < at11.length; j++) at11[j] = at8[Math.floor((j / rate) * RATE)] ?? 0;
    const found = findBeat(at11, rate);
    expect(found?.bpm).toBe(100);
    expect(Math.abs(found!.first - 0.2)).toBeLessThan(0.02);
  });
});

describe('a sound with no beat', () => {
  it('silence has none, and neither does a sound too short to tell', () => {
    expect(findBeat(new Float32Array(RATE * 20), RATE)).toBeNull();
    const short = song({ seconds: BEAT_LISTEN_LEAST - 1, bpm: 120, first: 0 });
    expect(findBeat(short, RATE)).toBeNull();
    expect(findBeat(new Float32Array(0), RATE)).toBeNull();
  });

  it('hiss has none', () => {
    const roll = dice(3);
    const hiss = new Float32Array(RATE * 30);
    for (let j = 0; j < hiss.length; j++) hiss[j] = (roll() * 2 - 1) * 0.3;
    expect(findBeat(hiss, RATE)).toBeNull();
  });

  it('one long note has none, high or low', () => {
    for (const hz of [41, 55, 82, 95, 110, 220, 440, 1000]) {
      const note = new Float32Array(RATE * 30);
      for (let j = 0; j < note.length; j++) note[j] = 0.5 * Math.sin((2 * Math.PI * hz * j) / RATE);
      expect(findBeat(note, RATE), `${hz} Hz`).toBeNull();
    }
  });

  it('a chord that swells and fades slowly has none', () => {
    const pad = new Float32Array(RATE * 40);
    for (let j = 0; j < pad.length; j++) {
      const t = j / RATE;
      const swell = 0.5 + 0.4 * Math.sin((2 * Math.PI * t) / 7);
      pad[j] =
        0.2 *
        swell *
        (Math.sin(2 * Math.PI * 220 * t) +
          Math.sin(2 * Math.PI * 277 * t) +
          Math.sin(2 * Math.PI * 330 * t));
    }
    expect(findBeat(pad, RATE)).toBeNull();
  });

  it('hits that keep to no beat have none: talking, or rain on a roof', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const roll = dice(seed);
      const out = new Float32Array(RATE * 40);
      // About three a second, whenever they happen to fall.
      for (let at = 0.1; at < 40; at += 0.08 + roll() * 0.55)
        hit(out, at, 0.3 + roll() * 0.5, roll() < 0.5 ? 'kick' : 'hat', roll);
      for (let j = 0; j < out.length; j++) out[j]! += (roll() * 2 - 1) * 0.01;
      expect(findBeat(out, RATE), `seed ${seed}`).toBeNull();
    }
  });
});

// ------------------------------------------------------------------------------------------------ in a drawing

const FILE = '0b0f6f0e-6c1c-4c57-9d59-6f1d0a2f8a11';
/** A minute of music at 120 a minute: a beat every half second, the first a quarter of a second in. */
const tune = (more: Partial<DesignSound> = {}): DesignSound => ({
  file: FILE,
  name: 'Tune.mp3',
  seconds: 60,
  beat: { bpm: 120, first: 0.25 },
  ...more,
});
const ats = (sound: DesignSound, length: number, before = 0): number[] =>
  soundBeats(sound, length, before).map((b) => b.at);

describe('a sound’s beat as a drawing keeps it', () => {
  it('is how many a minute and where the first falls, inside its limits', () => {
    expect(DesignSound.safeParse(tune()).success).toBe(true);
    expect(DesignSound.safeParse(tune({ beat: undefined })).success).toBe(true);
    for (const beat of [
      { bpm: BEAT_BPM_LEAST - 1, first: 0 },
      { bpm: BEAT_BPM_MOST + 1, first: 0 },
      { bpm: 120, first: -1 },
      { bpm: 120 },
      { first: 0 },
    ])
      expect(DesignSound.safeParse({ ...tune(), beat }).success, JSON.stringify(beat)).toBe(false);
    // And in a whole drawing.
    expect(DesignDoc.safeParse(withSound(blankDoc(), tune())).success).toBe(true);
  });

  it('is kept to a hundredth: fine enough that its marks are on the music minutes in', () => {
    expect(tidySound(tune({ beat: { bpm: 127.994, first: 0.2549 } })).beat).toEqual({
      bpm: 127.99,
      first: 0.25,
    });
    // A first beat is somewhere in the sound.
    expect(tidySound(tune({ seconds: 10, beat: { bpm: 100, first: 30 } })).beat?.first).toBe(10);
    expect(tidySound(tune({ beat: undefined }))).not.toHaveProperty('beat');
  });

  it('is changed and taken off like any other part of the sound, and nothing else moves', () => {
    const quiet = tune({ volume: 0.4, at: 2, fadeIn: 1 });
    const faster = soundChanged(quiet, { beat: { bpm: 140, first: 0.1 } });
    expect(faster).toEqual({ ...quiet, beat: { bpm: 140, first: 0.1 } });
    // A change to something else leaves the beat where it was.
    expect(soundChanged(quiet, { volume: 1 }).beat).toEqual({ bpm: 120, first: 0.25 });
    const off = soundChanged(quiet, { beat: null });
    expect(off).not.toHaveProperty('beat');
    expect(off).toEqual({
      file: FILE,
      name: 'Tune.mp3',
      seconds: 60,
      volume: 0.4,
      at: 2,
      fadeIn: 1,
    });
    // Through the drawing, as the editor does it.
    expect(withSoundChanged(withSound(blankDoc(), quiet), { beat: null }).sound).toEqual(off);
  });

  it('changes nothing about how the sound is heard', () => {
    const plain = tune({ beat: undefined, fadeIn: 2, at: 1 });
    for (const t of [0, 1, 2, 5, 9.5])
      expect(soundVolumeAt(tune({ fadeIn: 2, at: 1 }), t, 10)).toBe(soundVolumeAt(plain, t, 10));
  });
});

describe('where a sound’s beats fall in the design', () => {
  it('one every beat from the first, while the sound is heard', () => {
    expect(ats(tune(), 3)).toEqual([0.25, 0.75, 1.25, 1.75, 2.25, 2.75]);
    expect(soundBeats(tune(), 3).map((b) => b.n)).toEqual([0, 1, 2, 3, 4, 5]);
    // None for a sound with no beat, and none where nothing is heard.
    expect(ats(tune({ beat: undefined }), 10)).toEqual([]);
    expect(ats(tune({ at: 20 }), 10)).toEqual([]);
  });

  it('none before the first: a song’s quiet opening has no marks', () => {
    expect(ats(tune({ beat: { bpm: 120, first: 2 } }), 4)).toEqual([2, 2.5, 3, 3.5]);
  });

  it('moves with the sound when it starts later in the design', () => {
    expect(ats(tune({ at: 1.2 }), 3)).toEqual([1.45, 1.95, 2.45, 2.95]);
  });

  it('stays on the music when the start of the sound is cut off', () => {
    // From 1.1 s into the sound: the next beats of the song are at 1.25, 1.75, 2.25 of it.
    const cut = soundBeats(tune({ from: 1.1 }), 1.5);
    expect(cut.map((b) => b.at)).toEqual([0.15, 0.65, 1.15]);
    expect(cut.map((b) => b.n)).toEqual([2, 3, 4]);
    // Cut by a drag of its left edge, the beats are heard exactly when they were.
    const whole = tune({ at: 2 });
    const dragged = soundChanged(whole, soundGripTo(whole, 10, 'sound-from', 3.1));
    expect(dragged).toMatchObject({ at: 3.1, from: 1.1 });
    expect(ats(dragged, 10)).toEqual(ats(whole, 10).filter((t) => t >= 3.1));
  });

  it('stops where the sound is told to stop, and at the design’s end', () => {
    expect(ats(tune({ to: 1.5 }), 10)).toEqual([0.25, 0.75, 1.25]);
    expect(ats(tune(), 1)).toEqual([0.25, 0.75]);
  });

  it('starts again with a sound that starts again', () => {
    // Two seconds of it, over and over: each time round has the same four beats.
    const round = soundBeats(tune({ to: 2, again: true }), 5);
    expect(round.map((b) => b.at)).toEqual([
      0.25, 0.75, 1.25, 1.75, 2.25, 2.75, 3.25, 3.75, 4.25, 4.75,
    ]);
    expect(round.map((b) => b.n)).toEqual([0, 1, 2, 3, 0, 1, 2, 3, 0, 1]);
  });

  it('is counted from a page’s start, for a page played on its own', () => {
    // A page that starts 5 s into the design: the song is 5 s in.
    expect(ats(tune(), 2, 5)).toEqual([0.25, 0.75, 1.25, 1.75]);
    expect(soundBeats(tune(), 2, 5)[0]!.n).toBe(10);
    expect(ats(tune({ at: 5.4 }), 2, 5)).toEqual([0.65, 1.15, 1.65]);
  });

  it('is still on the music at the end of a long song with a beat between whole numbers', () => {
    const long = tune({ seconds: 600, beat: { bpm: 127.99, first: 0.13 } });
    const all = soundBeats(long, 600);
    const last = all[all.length - 1]!;
    expect(Math.abs(last.at - (0.13 + last.n * (60 / 127.99)))).toBeLessThan(0.006);
    expect(last.at).toBeGreaterThan(599);
    // Ten minutes of the fastest beat there is is every one of them, and no more.
    const fastest = soundBeats(tune({ seconds: 600, beat: { bpm: 240, first: 0 } }), 600);
    expect(fastest).toHaveLength(2400);
  });
});

// ------------------------------------------------------------------------------------------------ on the timeline

describe('the beats a timeline marks', () => {
  const sung = (sound: DesignSound, seconds = 4): DesignDoc => {
    const made = withSound(blankDoc(), sound);
    return withPageTimed(made, made.pages[0]!.id, { seconds });
  };

  it('are the sound’s, along the whole design', () => {
    const line = timelineOf(sung(tune()), 0);
    expect(line.sound?.beats.map((b) => b.at)).toEqual([
      0.25, 0.75, 1.25, 1.75, 2.25, 2.75, 3.25, 3.75,
    ]);
    expect(line.sound?.beatGap).toBe(0.5);
    const none = timelineOf(sung(tune({ beat: undefined })), 0).sound;
    expect(none?.beats).toEqual([]);
    expect(none?.beatGap).toBe(0);
  });

  it('are all of them where there’s room, and fewer where there isn’t', () => {
    const sound = timelineOf(sung(tune(), 30), 0).sound;
    // 100 pixels a second: 50 pixels a beat.
    const all = beatsShown(sound, 100);
    expect(all.beats).toHaveLength(60);
    expect(all.gap).toBe(0.5);
    // 10 pixels a second: every second beat is still 10 pixels from the next.
    const half = beatsShown(sound, 10);
    expect(half.gap).toBe(1);
    expect(half.beats.every((b) => b.n % 2 === 0)).toBe(true);
    expect(half.beats).toHaveLength(30);
    // 3 pixels a second: every eighth.
    const few = beatsShown(sound, 3);
    expect(few.gap).toBe(4);
    expect(few.beats.map((b) => b.n)).toEqual([0, 8, 16, 24, 32, 40, 48, 56]);
    for (const scale of [1, 3, 10, 40, 100, 320])
      expect(beatsShown(sound, scale).gap * scale).toBeGreaterThanOrEqual(BEAT_ROOM);
  });

  it('zooming in only adds marks between the ones that were there', () => {
    const sound = timelineOf(sung(tune({ from: 3.3, at: 1 }), 30), 0).sound;
    const far = beatsShown(sound, 5).beats.map((b) => b.at);
    const near = beatsShown(sound, 20).beats.map((b) => b.at);
    expect(far.length).toBeGreaterThan(3);
    expect(near.length).toBeGreaterThan(far.length);
    for (const t of far) expect(near).toContain(t);
  });

  it('are none for a sound with no beat, or none at all', () => {
    expect(beatsShown(null, 100)).toEqual({ beats: [], gap: 0 });
    expect(beatsShown(timelineOf(sung(tune({ beat: undefined })), 0).sound, 100).beats).toEqual([]);
  });
});

describe('a drag landing on the beat', () => {
  const shown = { beats: [0.25, 0.75, 1.25, 1.75].map((at, n) => ({ at, n })), gap: 0.5 };

  it('lands on a beat that’s near, and says so', () => {
    expect(snappedTo(0.71, 0, [], 0.07, shown)).toEqual({ t: 0.75, to: 0.75, beat: true });
    expect(snappedTo(0.79, 0, [], 0.07, shown)).toEqual({ t: 0.75, to: 0.75, beat: true });
    // Anywhere else it's as it would be with no beats: on a tenth, lined up with nothing.
    expect(snappedTo(0.52, 0, [], 0.07, shown)).toEqual({ t: 0.5, to: null, beat: false });
  });

  it('leaves room between two beats, however close together they’re marked', () => {
    // Beats half a second apart, and a hand that would reach 0.2 s: a beat's reach is an eighth of a second.
    expect(snappedTo(0.86, 0, [], 0.2, shown)).toEqual({ t: 0.75, to: 0.75, beat: true });
    expect(snappedTo(0.9, 0, [], 0.2, shown)).toEqual({ t: 0.9, to: null, beat: false });
    expect(snappedTo(1.0, 0, [], 0.2, shown)).toEqual({ t: 1, to: null, beat: false });
    expect(snappedTo(1.11, 0, [], 0.2, shown)).toEqual({ t: 1.1, to: null, beat: false });
    expect(snappedTo(1.14, 0, [], 0.2, shown)).toEqual({ t: 1.25, to: 1.25, beat: true });
  });

  it('gives way to something else that’s nearer', () => {
    // Another block ends at 0.8: nearer than the beat at 0.75.
    expect(snappedTo(0.79, 0, [0.8], 0.07, shown)).toEqual({ t: 0.8, to: 0.8, beat: false });
    expect(snappedTo(0.76, 0, [0.8], 0.07, shown)).toEqual({ t: 0.75, to: 0.75, beat: true });
    // Where the two are the same moment, it's on the beat.
    expect(snappedTo(1.27, 0, [1.25], 0.07, shown)).toEqual({ t: 1.25, to: 1.25, beat: true });
  });

  it('lands a block on the beat by whichever end is nearer', () => {
    // A block 0.4 s long: its start near 0.75, or its end near 1.25.
    expect(snappedTo(0.72, 0.4, [], 0.07, shown)).toEqual({ t: 0.75, to: 0.75, beat: true });
    expect(snappedTo(0.83, 0.4, [], 0.07, shown)).toEqual({ t: 0.85, to: 1.25, beat: true });
  });

  it('is as it was with no beats to land on', () => {
    expect(snappedTo(1.5, 0, [0, 1.47, 5], 0.05, null)).toEqual({ t: 1.47, to: 1.47, beat: false });
    expect(snappedTo(4.27, 0.7, [2, 5], 0.1, { beats: [], gap: 0 })).toEqual({
      t: 4.3,
      to: 5,
      beat: false,
    });
    expect(snappedTo(3.34, 0, [], 0.05, null)).toEqual({ t: 3.3, to: null, beat: false });
  });

  it('a thing put on a beat starts on it, to the hundredth', () => {
    const made = withSound(blankDoc(), tune({ beat: { bpm: 128, first: 0.11 } }));
    const line = timelineOf(withPageTimed(made, made.pages[0]!.id, { seconds: 8 }), 0);
    const marked = beatsShown(line.sound, 100);
    // The eleventh beat of a song at 128 a minute: 0.11 + 10 × 0.46875.
    const hit = snappedTo(4.82, 0, timelineSnaps(line), 0.07, marked);
    expect(hit).toEqual({ t: 4.8, to: 4.8, beat: true });
    expect(Math.abs(hit.t - (0.11 + 10 * (60 / 128)))).toBeLessThan(0.006);
  });
});

// ------------------------------------------------------------------------------------------------ the Assistant

describe('the Assistant and a sound’s beat', () => {
  const W = DESIGN_STEP_WORDS;
  const ctx = (): StepsContext => ({
    page: { width: 1080, height: 1080 },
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
  const sung = (more: Partial<DesignSound> = {}) => withSound(blankDoc(), tune(more));
  const run = (s: DesignStep, doc = sung()) => applySteps(doc, ctx(), [s]);

  it('reads the beat when one is marked', () => {
    expect(soundToRead(tune())).toMatchObject({ bpm: 120, firstBeat: 0.25 });
    const none = soundToRead(tune({ beat: undefined }));
    expect(none).not.toHaveProperty('bpm');
    expect(none).not.toHaveProperty('firstBeat');
  });

  it('sets how many a minute, and the first stays where it was', () => {
    const made = run(step({ do: 'change_sound', bpm: 96 }));
    expect(made.doc.sound?.beat).toEqual({ bpm: 96, first: 0.25 });
    expect(made.said).toEqual(['Change the sound “Tune.mp3”: its beat']);
  });

  it('marks a beat on a sound that had none, from the sound’s start unless it’s told', () => {
    const bare = sung({ beat: undefined });
    expect(run(step({ do: 'change_sound', bpm: 100 }), bare).doc.sound?.beat).toEqual({
      bpm: 100,
      first: 0,
    });
    expect(
      run(step({ do: 'change_sound', bpm: 100, firstBeat: 1.4 }), bare).doc.sound?.beat,
    ).toEqual({
      bpm: 100,
      first: 1.4,
    });
  });

  it('moves the first beat, and how many a minute stays', () => {
    expect(run(step({ do: 'change_sound', firstBeat: 0.4 })).doc.sound?.beat).toEqual({
      bpm: 120,
      first: 0.4,
    });
  });

  it('takes the beat off with a bpm of 0, and leaves the rest of the sound alone', () => {
    const made = run(step({ do: 'change_sound', bpm: 0 }), sung({ volume: 0.5 }));
    expect(made.doc.sound).toEqual({ file: FILE, name: 'Tune.mp3', seconds: 60, volume: 0.5 });
  });

  it('changes the beat along with the rest in one step', () => {
    const made = run(step({ do: 'change_sound', volume: 50, bpm: 90 }));
    expect(made.doc.sound).toMatchObject({ volume: 0.5, beat: { bpm: 90, first: 0.25 } });
    expect(made.said).toEqual(['Change the sound “Tune.mp3”: how loud it is and its beat']);
  });

  it('refuses a beat too slow to be one, and says the limits', () => {
    const said = refused(() => run(step({ do: 'change_sound', bpm: 20 })));
    expect(said).toContain(W.bpmOut(BEAT_BPM_LEAST, BEAT_BPM_MOST));
    expect(said).toContain('40 to 240');
    // Too fast never gets as far as a step.
    expect(DesignStep.safeParse({ do: 'change_sound', bpm: 241 }).success).toBe(false);
    expect(DesignStep.safeParse({ do: 'change_sound', bpm: -1 }).success).toBe(false);
    expect(DesignStep.safeParse({ do: 'change_sound', firstBeat: 601 }).success).toBe(false);
    expect(DesignStep.safeParse({ do: 'change_sound', bpm: 40, firstBeat: 0 }).success).toBe(true);
  });

  it('refuses a first beat with no beat to place, and says how to get one', () => {
    const said = refused(() =>
      run(step({ do: 'change_sound', firstBeat: 1 }), sung({ beat: undefined })),
    );
    expect(said).toContain(W.firstBeatNoBeat);
    expect(said).toContain('bpm');
    expect(said).toContain('Find the beat');
  });

  it('refuses a first beat past the sound’s end, and two answers at once', () => {
    const past = refused(() => run(step({ do: 'change_sound', firstBeat: 90 })));
    expect(past).toContain('1 min long');
    expect(past).toContain('firstBeat');
    expect(refused(() => run(step({ do: 'change_sound', bpm: 0, firstBeat: 1 })))).toContain(
      W.firstBeatOff,
    );
  });

  it('says so when there’s no beat to take off', () => {
    expect(
      refused(() => run(step({ do: 'change_sound', bpm: 0 }), sung({ beat: undefined }))),
    ).toContain(W.beatAlreadyOff);
  });

  it('says its beat among what can be changed, when a change says nothing', () => {
    expect(W.soundChangeNeeded).toContain('bpm');
    expect(W.soundChangeNeeded).toContain('firstBeat');
  });
});
