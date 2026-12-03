/**
 * Design Studio's part 16c (docs/designstudio.md, "Sound"), with no database and no browser: a design's sound. What's
 * checked is what a person would notice: only real sound files are taken, whatever a browser calls them; a sound is
 * kept with nothing that says the usual; it's heard from where it's told to start, once or over and over, and never
 * past the end of what's playing; it fades away over the last second unless it's told not to; a page played on its own
 * is heard with the part of the sound that's under it; a picture of the design is never changed by it; and the
 * Assistant can read it, change how it's played and take it off, but never add one.
 */
import { describe, expect, it } from 'vitest';
import { blankDoc, DesignDoc } from '../../src/addons/design/doc';
import {
  canPlay,
  filmSeconds,
  hasMotion,
  secondsBefore,
  withPageTimed,
  withSound,
  withSoundChanged,
} from '../../src/addons/design/film';
import { DesignGetOutput, DesignStep } from '../../src/addons/design/schemas';
import {
  DesignSound,
  SOUND_ENDINGS,
  SOUND_FADE_SECONDS,
  SOUND_SECONDS_MOST,
  SOUND_START_ROOM,
  SOUND_TYPES,
  soundAt,
  soundChanged,
  soundFadeFrom,
  soundKindOf,
  soundParts,
  soundSpan,
  soundVolumeAt,
  tidySound,
} from '../../src/addons/design/sound';
import {
  applySteps,
  soundToRead,
  StepRefused,
  type StepsContext,
} from '../../src/addons/design/steps';
import { DESIGN_STEP_WORDS, DESIGN_WORDS } from '../../src/addons/design/words';
import { ATTACHMENT_TYPES } from '../../src/schemas/file';

const FILE = '0b0f6f0e-6c1c-4c57-9d59-6f1d0a2f8a11';
const jingle = (more: Partial<DesignSound> = {}): DesignSound => ({
  file: FILE,
  name: 'Jingle.mp3',
  seconds: 12,
  ...more,
});

describe('the kinds of sound a design takes', () => {
  it('are told by how the file’s name ends, whatever the browser calls it', () => {
    expect(soundKindOf('Jingle.mp3')).toBe('audio/mpeg');
    expect(soundKindOf('JINGLE.MP3')).toBe('audio/mpeg');
    // A browser calls an M4A audio/x-m4a, audio/m4a or audio/mp4: its ending says which it is.
    expect(soundKindOf('Voice memo.m4a')).toBe('audio/mp4');
    expect(soundKindOf('clip.aac')).toBe('audio/aac');
    expect(soundKindOf('recording.weba')).toBe('audio/webm');
    expect(soundKindOf('  song.final.mp3  ')).toBe('audio/mpeg');
  });

  it('are none of a video, a picture, or a sound core’s files don’t keep', () => {
    for (const name of ['song.wav', 'song.ogg', 'clip.mp4', 'photo.png', 'mp3', 'song.', ''])
      expect(soundKindOf(name)).toBeNull();
  });

  it('are all kinds core’s files keep', () => {
    expect(SOUND_ENDINGS).toEqual(['mp3', 'm4a', 'aac', 'weba']);
    for (const type of SOUND_TYPES) expect(ATTACHMENT_TYPES).toContain(type);
  });
});

describe('a sound as a drawing keeps it', () => {
  it('needs its file, its name and how long it is', () => {
    expect(DesignSound.safeParse(jingle()).success).toBe(true);
    expect(DesignSound.safeParse({ name: 'Jingle.mp3', seconds: 12 }).success).toBe(false);
    expect(DesignSound.safeParse(jingle({ file: 'not-an-id' })).success).toBe(false);
    expect(DesignSound.safeParse(jingle({ name: '   ' })).success).toBe(false);
    expect(DesignSound.safeParse(jingle({ seconds: 0 })).success).toBe(false);
  });

  it('is ten minutes long at most', () => {
    expect(SOUND_SECONDS_MOST).toBe(600);
    expect(DesignSound.safeParse(jingle({ seconds: 600 })).success).toBe(true);
    expect(DesignSound.safeParse(jingle({ seconds: 601 })).success).toBe(false);
  });

  it('is no louder than the file, and never says the usual twice', () => {
    expect(DesignSound.safeParse(jingle({ volume: 1.2 })).success).toBe(false);
    expect(DesignSound.safeParse(jingle({ volume: -0.1 })).success).toBe(false);
    // `fade` is only ever "don't", and `again` only ever "do".
    expect(DesignSound.safeParse({ ...jingle(), fade: true }).success).toBe(false);
    expect(DesignSound.safeParse({ ...jingle(), again: false }).success).toBe(false);
  });

  it('is tidied to only what a person picked', () => {
    expect(tidySound(jingle({ volume: 1, from: 0 }))).toEqual(jingle());
    expect(tidySound(jingle({ volume: 0.5, from: 2, fade: false, again: true }))).toEqual(
      jingle({ volume: 0.5, from: 2, fade: false, again: true }),
    );
    // Numbers are kept to what a person can tell apart: a time to a hundredth of a second.
    expect(tidySound(jingle({ seconds: 12.3456, volume: 0.333, from: 1.264 }))).toEqual(
      jingle({ seconds: 12.3, volume: 0.33, from: 1.26 }),
    );
  });

  it('never starts past its own end', () => {
    expect(SOUND_START_ROOM).toBe(0.5);
    expect(tidySound(jingle({ from: 40 })).from).toBe(11.5);
    expect(tidySound(jingle({ from: -3 })).from).toBeUndefined();
    // A sound shorter than the room it must leave starts at its start.
    expect(tidySound(jingle({ seconds: 0.3, from: 0.2 })).from).toBeUndefined();
  });

  it('is changed a part at a time', () => {
    const quiet = soundChanged(jingle(), { volume: 0.4 });
    expect(quiet).toEqual(jingle({ volume: 0.4 }));
    const dead = soundChanged(quiet, { fade: false, again: true });
    expect(dead).toEqual(jingle({ volume: 0.4, fade: false, again: true }));
    // Back to the usual, and the part is gone again.
    expect(soundChanged(dead, { fade: true, again: false, volume: 1 })).toEqual(jingle());
    expect(soundChanged(jingle({ from: 3 }), { from: 0 })).toEqual(jingle());
  });
});

describe('what’s heard as a design plays', () => {
  it('is the sound once, from its start, for as long as there’s any of both', () => {
    // A sound longer than the design is cut where the design ends.
    expect(soundParts(jingle(), 5)).toEqual([{ at: 0, from: 0, seconds: 5 }]);
    // A shorter one runs out, and then there's quiet.
    expect(soundParts(jingle(), 30)).toEqual([{ at: 0, from: 0, seconds: 12 }]);
    expect(soundAt(jingle(), 20, 30)).toBeNull();
  });

  it('starts where it’s told to', () => {
    const late = jingle({ from: 4 });
    expect(soundSpan(late)).toBe(8);
    expect(soundParts(late, 30)).toEqual([{ at: 0, from: 4, seconds: 8 }]);
    expect(soundAt(late, 2, 30)?.at).toBe(6);
    expect(soundAt(late, 9, 30)).toBeNull();
  });

  it('starts again when it runs out, if it’s told to, from where it started', () => {
    const round = jingle({ from: 4, again: true });
    expect(soundParts(round, 20)).toEqual([
      { at: 0, from: 4, seconds: 8 },
      { at: 8, from: 4, seconds: 8 },
      { at: 16, from: 4, seconds: 4 },
    ]);
    expect(soundAt(round, 9, 20)?.at).toBe(5);
    // Every moment of the design is under some of it, and none of it runs past the end.
    const parts = soundParts(round, 20);
    expect(parts.reduce((sum, p) => sum + p.seconds, 0)).toBeCloseTo(20, 9);
    for (const p of parts) expect(p.from + p.seconds).toBeLessThanOrEqual(12 + 1e-9);
  });

  it('is never heard before the start or after the end', () => {
    expect(soundAt(jingle(), -0.1, 5)).toBeNull();
    expect(soundAt(jingle(), 5, 5)).toBeNull();
    expect(soundParts(jingle(), 0)).toEqual([]);
  });

  it('is the part under a page, when that page plays on its own', () => {
    // The third page of three, each five seconds: ten seconds of the design come before it.
    expect(soundParts(jingle(), 5, 10)).toEqual([{ at: 0, from: 10, seconds: 2 }]);
    expect(soundAt(jingle(), 1, 5, 10)?.at).toBe(11);
    // The sound ran out before a later page: it plays in silence.
    expect(soundParts(jingle(), 5, 15)).toEqual([]);
    // One that starts again is wherever it would have got to.
    expect(soundParts(jingle({ again: true }), 5, 15)).toEqual([{ at: 0, from: 3, seconds: 5 }]);
    expect(soundParts(jingle({ again: true }), 5, 22)).toEqual([
      { at: 0, from: 10, seconds: 2 },
      { at: 2, from: 0, seconds: 3 },
    ]);
  });

  it('never goes round forever under a sound of no length', () => {
    const none = jingle({ seconds: 0.1, from: 0.1, again: true });
    expect(soundParts(none, 30)).toEqual([]);
    // A very short one that starts again is stopped at a great many rounds.
    expect(soundParts(jingle({ seconds: 0.1, again: true }), 180).length).toBeLessThanOrEqual(
      10_000,
    );
  });

  it('fades away over the last second', () => {
    expect(SOUND_FADE_SECONDS).toBe(1);
    expect(soundVolumeAt(jingle(), 0, 10)).toBe(1);
    expect(soundVolumeAt(jingle(), 9, 10)).toBe(1);
    expect(soundVolumeAt(jingle(), 9.5, 10)).toBeCloseTo(0.5, 9);
    expect(soundVolumeAt(jingle(), 10, 10)).toBe(0);
    expect(soundFadeFrom(jingle(), 10)).toBe(9);
    // As loud as it's set, then down from there.
    expect(soundVolumeAt(jingle({ volume: 0.6 }), 2, 10)).toBe(0.6);
    expect(soundVolumeAt(jingle({ volume: 0.6 }), 9.5, 10)).toBeCloseTo(0.3, 9);
    expect(soundAt(jingle({ volume: 0.6 }), 9.5, 10)?.volume).toBeCloseTo(0.3, 9);
  });

  it('fades over half of something shorter than two seconds', () => {
    expect(soundFadeFrom(jingle(), 1)).toBe(0.5);
    expect(soundVolumeAt(jingle(), 0.75, 1)).toBeCloseTo(0.5, 9);
  });

  it('stops dead when it’s told not to fade', () => {
    const dead = jingle({ fade: false, volume: 0.8 });
    expect(soundFadeFrom(dead, 10)).toBeNull();
    expect(soundVolumeAt(dead, 9.99, 10)).toBe(0.8);
  });
});

describe('a design with a sound', () => {
  const three = (): DesignDoc => {
    let doc = blankDoc();
    const page = doc.pages[0]!;
    doc = { ...doc, pages: [page, { ...page, id: 'pagetwo0001' }, { ...page, id: 'pagethree01' }] };
    return withPageTimed(doc, 'pagetwo0001', { seconds: 8 });
  };

  it('keeps it in its drawing, and one without is as it always was', () => {
    const doc = withSound(blankDoc(), jingle({ volume: 0.5 }));
    expect(doc.sound).toEqual(jingle({ volume: 0.5 }));
    expect(DesignDoc.parse(doc).sound).toEqual(jingle({ volume: 0.5 }));
    expect(DesignDoc.parse(blankDoc())).not.toHaveProperty('sound');
    expect(DesignDoc.safeParse({ ...blankDoc(), sound: { name: 'x' } }).success).toBe(false);
  });

  it('takes another in its place, and gives it up', () => {
    const doc = withSound(blankDoc(), jingle());
    const other = withSound(doc, jingle({ name: 'Other.m4a', seconds: 40 }));
    expect(other.sound?.name).toBe('Other.m4a');
    const none = withSound(other, null);
    expect(none).not.toHaveProperty('sound');
    expect(none.pages).toBe(doc.pages);
  });

  it('changes how it’s played, and a design with none stays as it is', () => {
    const doc = withSound(blankDoc(), jingle());
    expect(withSoundChanged(doc, { volume: 0.25, again: true }).sound).toEqual(
      jingle({ volume: 0.25, again: true }),
    );
    const bare = blankDoc();
    expect(withSoundChanged(bare, { volume: 0.25 })).toBe(bare);
  });

  it('can be played, even one still page of it', () => {
    const still = blankDoc();
    expect(canPlay(still)).toBe(false);
    const sung = withSound(still, jingle());
    expect(canPlay(sung)).toBe(true);
    // Nothing moves, all the same: a picture of it is what it was.
    expect(hasMotion(sung)).toBe(false);
    expect(sung.pages).toBe(still.pages);
  });

  it('knows how far into the sound each page starts', () => {
    const doc = three();
    expect(filmSeconds(doc)).toBe(18);
    expect(secondsBefore(doc, 0)).toBe(0);
    expect(secondsBefore(doc, 1)).toBe(5);
    expect(secondsBefore(doc, 2)).toBe(13);
    expect(secondsBefore(doc, -1)).toBe(0);
  });

  it('is told to the editor by an API that keeps it', () => {
    const shape = DesignGetOutput.shape;
    expect(shape.sound.safeParse(true).success).toBe(true);
    expect(shape.sound.safeParse(false).success).toBe(false);
    expect(shape.soundFile.safeParse(null).success).toBe(true);
    expect(
      shape.soundFile.safeParse({ bucket: 'attachments', objectPath: 'a/b/c.mp3' }).success,
    ).toBe(true);
  });
});

describe('the Assistant and a design’s sound', () => {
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
  const sung = () => withSound(blankDoc(), jingle());

  it('reads it in the words its steps take', () => {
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
    expect(soundToRead(jingle({ volume: 0.35, from: 2, fade: false, again: true }))).toEqual({
      name: 'Jingle.mp3',
      seconds: 12,
      volume: 35,
      soundAt: 0,
      soundFrom: 2,
      fadeOut: false,
      fadeInSeconds: 0,
      playAgain: true,
    });
    // Its file deleted: it's said, so the Assistant can tell the person to add it again.
    expect(soundToRead(jingle(), true)).toMatchObject({ name: 'Jingle.mp3', fileGone: true });
    expect(soundToRead(jingle(), false)).not.toHaveProperty('fileGone');
  });

  it('changes how it’s played', () => {
    const made = applySteps(sung(), ctx(), [
      step({ do: 'change_sound', volume: 40, soundFrom: 3, fadeOut: false, playAgain: true }),
    ]);
    expect(made.doc.sound).toEqual(jingle({ volume: 0.4, from: 3, fade: false, again: true }));
    expect(made.said).toEqual([
      'Change the sound “Jingle.mp3”: how loud it is, where it starts, whether it fades out at the end and whether it starts again when it runs out',
    ]);
    const back = applySteps(made.doc, ctx(), [
      step({ do: 'change_sound', volume: 100, fadeOut: true }),
    ]);
    expect(back.doc.sound).toEqual(jingle({ from: 3, again: true }));
    expect(back.said).toEqual([
      'Change the sound “Jingle.mp3”: how loud it is and whether it fades out at the end',
    ]);
  });

  it('takes it off', () => {
    const made = applySteps(sung(), ctx(), [step({ do: 'remove_sound' })]);
    expect(made.doc).not.toHaveProperty('sound');
    expect(made.said).toEqual(['Take the sound “Jingle.mp3” off the design']);
  });

  it('says why when there’s none, and how one is added', () => {
    for (const s of [step({ do: 'change_sound', volume: 50 }), step({ do: 'remove_sound' })]) {
      const said = refused(() => applySteps(blankDoc(), ctx(), [s]));
      expect(said).toContain(W.noSound);
      // A person's own under Music, on the left; a free song by the Assistant's own step.
      expect(said).toContain('Music on the left');
      expect(said).toContain('add_sound');
    }
  });

  it('says what to say when a change says nothing', () => {
    expect(refused(() => applySteps(sung(), ctx(), [step({ do: 'change_sound' })]))).toContain(
      W.soundChangeNeeded,
    );
  });

  it('refuses a start past the sound’s end, and says the latest it can be', () => {
    const said = refused(() =>
      applySteps(sung(), ctx(), [step({ do: 'change_sound', soundFrom: 20 })]),
    );
    expect(said).toContain('12 s long');
    expect(said).toContain('20 s in');
    expect(said).toContain('11.5 s or less');
    // Right at the latest is fine.
    expect(
      applySteps(sung(), ctx(), [step({ do: 'change_sound', soundFrom: 11.5 })]).doc.sound?.from,
    ).toBe(11.5);
  });

  it('is told its steps’ limits', () => {
    expect(DesignStep.safeParse({ do: 'change_sound', volume: 101 }).success).toBe(false);
    expect(DesignStep.safeParse({ do: 'change_sound', volume: -1 }).success).toBe(false);
    expect(DesignStep.safeParse({ do: 'change_sound', soundFrom: 601 }).success).toBe(false);
    expect(DesignStep.safeParse({ do: 'remove_sound' }).success).toBe(true);
  });
});

describe('the words for a sound', () => {
  const S = DESIGN_WORDS.editor.sound;
  const L = DESIGN_WORDS.download;

  it('say what a design takes, and to use a sound that’s yours', () => {
    expect(S.kinds).toContain('MP3');
    expect(S.kinds).toContain('25 MB');
    expect(S.kinds).toContain('10 minutes');
    expect(S.rights).toContain('yours to use');
    expect(S.file('Jingle.mp3', '12 s')).toBe('Jingle.mp3 · 12 s');
    expect(S.volumeSays(40)).toBe('40%');
  });

  it('say what’s wrong with a file that isn’t taken, and what to do', () => {
    expect(S.wrongKind('song.wav')).toContain('song.wav');
    expect(S.wrongKind('song.wav')).toContain('MP3, M4A or AAC');
    expect(S.tooBig('long.mp3')).toContain('25 MB');
    expect(S.tooLong('long.mp3', '14 min', '10 min')).toContain('14 min');
    expect(S.tooLong('long.mp3', '14 min', '10 min')).toContain('up to 10 min');
    expect(S.cantRead('odd.mp3')).toContain('Try another');
    expect(S.failed('Jingle.mp3')).toContain('try again');
    expect(S.gone).toContain('Add it again');
  });

  it('say when the sound and the design aren’t the same length', () => {
    expect(S.runsOut('12 s')).toBe('It runs out 12 s in. After that the design plays in silence.');
    expect(S.cutShort('5 s')).toBe('The design plays for 5 s, so the sound stops there.');
  });

  it('say what a video will and won’t have', () => {
    expect(L.videoWithSound).toBe('with its sound');
    expect(L.videoSoundGone).toContain('under Music');
    expect(L.videoNoSound).toContain('Chrome and Edge');
    expect(L.videoSoundSome).toContain('plays everywhere');
    expect(L.videoSoundFailed).toContain('try again');
  });
});
