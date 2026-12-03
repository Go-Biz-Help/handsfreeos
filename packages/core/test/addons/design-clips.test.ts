/**
 * Design Studio's part 19 (docs/designstudio.md, "Video clips"), with no database and no browser: a video clip on a
 * page. What's checked is what a person would notice: only real video files are taken, whatever a browser calls them;
 * a clip is kept with nothing that says the usual; it starts with its page, plays the part it's told to, and then
 * holds its last picture or starts again; a drawing holds one as a picture, so everything a picture can do a clip
 * can; a design with a clip on it plays, even when nothing else moves; and the Assistant reads a clip, says which
 * part of it plays, and puts a clip the design holds on another page, though it can't add a new one.
 */
import { describe, expect, it } from 'vitest';
import {
  CLIP_ENDINGS,
  CLIP_HELD_BEFORE,
  CLIP_PLAYS_LEAST,
  CLIP_SECONDS_MOST,
  CLIP_TYPES,
  clipAt,
  clipChanged,
  clipFate,
  clipKindOf,
  clipPlays,
  clipPosterName,
  DesignClip,
  tidyClip,
} from '../../src/addons/design/clips';
import {
  blankDoc,
  clipsIn,
  DesignDoc,
  hasClip,
  layerName,
  picturesIn,
} from '../../src/addons/design/doc';
import { canPlay, hasMotion } from '../../src/addons/design/film';
import type { DesignStep } from '../../src/addons/design/schemas';
import {
  applySteps,
  outlineOf,
  StepRefused,
  type StepsContext,
} from '../../src/addons/design/steps';
import { newImage, withLayer } from '../../src/addons/design/things';
import { ATTACHMENT_TYPES } from '../../src/schemas/file';

const FILE = '0b0f6f0e-6c1c-4c57-9d59-6f1d0a2f8a21';
const POSTER = '0b0f6f0e-6c1c-4c57-9d59-6f1d0a2f8a22';
const kitchen = (more: Partial<DesignClip> = {}): DesignClip => ({
  from: 'clip',
  file: FILE,
  poster: POSTER,
  name: 'Kitchen before.mp4',
  seconds: 12,
  width: 1920,
  height: 1080,
  ...more,
});
const PAGE = { width: 1080, height: 1080 };

describe('the kinds of clip a design takes', () => {
  it('are told by how the file’s name ends, whatever the browser calls it', () => {
    expect(clipKindOf('Kitchen before.mp4')).toBe('video/mp4');
    expect(clipKindOf('IMG_0042.MOV')).toBe('video/quicktime');
    expect(clipKindOf('screen recording.webm')).toBe('video/webm');
    expect(clipKindOf(' walk-through.mp4 ')).toBe('video/mp4');
  });

  it('are none of a sound, a picture or a file with no ending', () => {
    for (const name of ['Jingle.mp3', 'photo.jpg', 'clip.avi', 'clip.mkv', 'mp4', 'clip.', ''])
      expect(clipKindOf(name), name).toBeNull();
  });

  it('are all ones core’s files keep', () => {
    expect(CLIP_ENDINGS.length).toBeGreaterThan(0);
    for (const type of CLIP_TYPES) expect(ATTACHMENT_TYPES, type).toContain(type);
  });
});

describe('a clip as a drawing keeps it', () => {
  it('keeps nothing that says the usual', () => {
    expect(tidyClip(kitchen({ start: 0, end: 12 }))).toEqual(kitchen());
    expect(tidyClip(kitchen({ start: 0, end: 30 }))).toEqual(kitchen());
    expect(DesignClip.parse(kitchen())).toEqual(kitchen());
  });

  it('keeps the part that plays inside the clip, with a little of it left to play', () => {
    expect(tidyClip(kitchen({ start: 20 })).start).toBe(12 - CLIP_PLAYS_LEAST);
    expect(tidyClip(kitchen({ start: 3, end: 1 })).end).toBe(3 + CLIP_PLAYS_LEAST);
    expect(tidyClip(kitchen({ start: 2.004, end: 7.996 }))).toMatchObject({ start: 2, end: 8 });
  });

  it('is changed a part at a time, and its end is put back by null', () => {
    const cut = clipChanged(kitchen(), { start: 2, end: 8 });
    expect(cut).toMatchObject({ start: 2, end: 8 });
    expect(clipChanged(cut, { again: true })).toMatchObject({ start: 2, end: 8, again: true });
    expect(clipChanged(cut, { end: null })).toEqual(kitchen({ start: 2 }));
    expect(clipChanged(kitchen({ again: true }), { again: false })).toEqual(kitchen());
    // Which files it is never changes with how it's played.
    expect(clipChanged(cut, { start: 0, end: null })).toEqual(kitchen());
  });

  it('refuses one too long, one with no size and one that isn’t a file', () => {
    expect(DesignClip.safeParse(kitchen({ seconds: CLIP_SECONDS_MOST + 1 })).success).toBe(false);
    expect(DesignClip.safeParse(kitchen({ width: 0 })).success).toBe(false);
    expect(DesignClip.safeParse({ ...kitchen(), file: 'kitchen.mp4' }).success).toBe(false);
    expect(DesignClip.safeParse({ ...kitchen(), poster: undefined }).success).toBe(false);
  });

  it('names its still after it', () => {
    expect(clipPosterName('Kitchen before.mp4')).toBe('Kitchen before (still).jpg');
    expect(clipPosterName('.mov')).toBe('Clip (still).jpg');
  });
});

describe('the moment of a clip that shows', () => {
  it('starts with its page and plays on', () => {
    expect(clipPlays(kitchen())).toEqual({ from: 0, to: 12, seconds: 12 });
    expect(clipAt(kitchen(), 0)).toEqual({ at: 0, going: false });
    expect(clipAt(kitchen(), 4.5)).toEqual({ at: 4.5, going: true });
  });

  it('plays only the part it’s told to', () => {
    const cut = kitchen({ start: 2, end: 8 });
    expect(clipPlays(cut)).toEqual({ from: 2, to: 8, seconds: 6 });
    expect(clipAt(cut, 0).at).toBe(2);
    expect(clipAt(cut, 1.5)).toEqual({ at: 3.5, going: true });
  });

  it('holds its last picture once it has run out', () => {
    const cut = kitchen({ start: 2, end: 8 });
    expect(clipAt(cut, 6)).toEqual({ at: 8 - CLIP_HELD_BEFORE, going: false });
    expect(clipAt(cut, 60)).toEqual({ at: 8 - CLIP_HELD_BEFORE, going: false });
  });

  it('starts again when it’s set to', () => {
    const loop = kitchen({ start: 2, end: 8, again: true });
    expect(clipAt(loop, 6)).toEqual({ at: 2, going: true });
    expect(clipAt(loop, 13)).toEqual({ at: 3, going: true });
  });

  it('is before its start while the page before is still giving way', () => {
    expect(clipAt(kitchen({ start: 2 }), -1)).toEqual({ at: 2, going: false });
  });
});

describe('what becomes of a clip on its page', () => {
  it('fits a page that shows for as long as it plays', () => {
    expect(clipFate(kitchen(), 12)).toEqual({ kind: 'fits' });
    expect(clipFate(kitchen({ start: 2, end: 8 }), 6)).toEqual({ kind: 'fits' });
  });

  it('is cut by a page that ends first, and says how much is never seen', () => {
    expect(clipFate(kitchen(), 5)).toEqual({ kind: 'cut', unseen: 7 });
  });

  it('holds its last picture on a page that shows for longer', () => {
    expect(clipFate(kitchen({ end: 3 }), 5)).toEqual({ kind: 'held', from: 3 });
  });

  it('starts again as often as the page has room for', () => {
    expect(clipFate(kitchen({ end: 2, again: true }), 5)).toEqual({ kind: 'again', times: 3 });
    expect(clipFate(kitchen({ end: 2.5, again: true }), 5)).toEqual({ kind: 'again', times: 2 });
  });
});

describe('a clip on a page', () => {
  const withClip = (): DesignDoc => {
    return withLayer(blankDoc(), newImage(PAGE, kitchen()));
  };

  it('is a picture, in its own shape, called a video clip', () => {
    const doc = withClip();
    const thing = doc.pages[0]!.layers[0]!;
    expect(thing.kind).toBe('image');
    expect(layerName(thing)).toBe('Video clip');
    if (thing.kind !== 'image') throw new Error('not a picture');
    expect(thing.width / thing.height).toBeCloseTo(1920 / 1080, 2);
    expect(DesignDoc.safeParse(doc).success).toBe(true);
  });

  it('is found among a drawing’s pictures, once for each file', () => {
    let doc = withClip();
    doc = withLayer(doc, newImage(PAGE, kitchen({ start: 3 })));
    expect(picturesIn(doc)).toHaveLength(2);
    expect(clipsIn(doc)).toHaveLength(1);
    expect(hasClip(doc.pages[0]!)).toBe(true);
    expect(hasClip(blankDoc().pages[0]!)).toBe(false);
  });

  it('makes its design one that plays, though nothing on it moves', () => {
    const doc = withClip();
    expect(hasMotion(doc)).toBe(false);
    expect(canPlay(doc)).toBe(true);
    expect(canPlay(blankDoc())).toBe(false);
  });
});

describe('a clip, to the Assistant', () => {
  const ctx = (): StepsContext => ({
    page: PAGE,
    kit: { color: '#e2572b', font: 'Poppins', logo: null },
    pictures: new Map([
      ['pic-1', { from: 'pictures' as const, path: 'ws/pictures/a.jpg', width: 800, height: 600 }],
    ]),
  });
  const withClip = (more: Partial<DesignClip> = {}): DesignDoc =>
    withLayer(blankDoc(), newImage(PAGE, kitchen(more)));
  const idOf = (doc: DesignDoc): string => doc.pages[0]!.layers[0]!.id;
  const clipOf = (doc: DesignDoc): DesignClip => {
    const l = doc.pages[0]!.layers[0]!;
    if (l.kind !== 'image' || l.picture.from !== 'clip') throw new Error('not a clip');
    return l.picture;
  };
  const run = (doc: DesignDoc, s: Partial<DesignStep>) =>
    applySteps(doc, ctx(), [{ do: 'change', thingId: idOf(doc), ...s } as DesignStep]);
  const why = (doc: DesignDoc, s: Partial<DesignStep>): string => {
    try {
      run(doc, s);
    } catch (err) {
      if (err instanceof StepRefused) return err.message;
      throw err;
    }
    throw new Error('it wasn’t refused');
  };

  it('is read as a video, with its name, its length and the part that plays', () => {
    expect(outlineOf(withClip()).at(0)!.things[0]).toMatchObject({
      is: 'video',
      clip: 'Kitchen before.mp4',
      clipSeconds: 12,
      clipFrom: 0,
    });
    const cut = outlineOf(withClip({ start: 2, end: 8, again: true })).at(0)!.things[0]!;
    expect(cut).toMatchObject({ clipFrom: 2, clipTo: 8, clipAgain: true });
    expect(outlineOf(withClip()).at(0)!.things[0]).not.toHaveProperty('clipTo');
    expect(outlineOf(withClip()).at(0)!.things[0]).not.toHaveProperty('fileGone');
  });

  it('says so when the clip’s file was deleted', () => {
    expect(outlineOf(withClip(), new Set([FILE])).at(0)!.things[0]).toMatchObject({
      is: 'video',
      fileGone: true,
    });
  });

  it('plays the part a step says, and starts again when it’s told to', () => {
    const done = run(withClip(), { clipFrom: 2, clipTo: 8, clipAgain: true });
    expect(clipOf(done.doc)).toEqual(kitchen({ start: 2, end: 8, again: true }));
    expect(done.said[0]).toContain('the part of it that plays');
    // 0 puts its own end back, and false stops it starting again.
    const back = run(done.doc, { clipTo: 0, clipAgain: false });
    expect(clipOf(back.doc)).toEqual(kitchen({ start: 2 }));
  });

  it('keeps its crop and its size when only the part that plays changes', () => {
    const cropped = run(withClip(), { crop: 'square' }).doc;
    const was = cropped.pages[0]!.layers[0]!;
    if (was.kind !== 'image') throw new Error('not a picture');
    const now = run(cropped, { clipFrom: 3 }).doc.pages[0]!.layers[0]!;
    expect(now).toMatchObject({ width: was.width, height: was.height });
    expect(now.kind === 'image' && now.crop).toEqual(was.crop);
  });

  it('refuses a start past the clip, and an end before its start', () => {
    expect(why(withClip(), { clipFrom: 20 })).toMatch(/12 s long.*clipFrom of 11\.8 s or less/);
    expect(why(withClip(), { clipFrom: 4, clipTo: 3 })).toContain('Say a clipTo between those');
    expect(why(withClip({ end: 3 }), { clipFrom: 4 })).toContain('Say a later clipTo too');
    expect(why(withClip(), { clipTo: 30 })).toContain('The clip is 12 s long');
  });

  it('refuses the part that plays of a thing that isn’t a clip, or of one swapped away', () => {
    const picture = withLayer(
      blankDoc(),
      newImage(PAGE, { from: 'pictures', path: 'ws/pictures/a.jpg', width: 800, height: 600 }),
    );
    expect(why(picture, { clipFrom: 1 })).toContain(
      'That’s a picture, so it has no part that plays',
    );
    expect(why(withClip(), { clipFrom: 1, pictureId: 'pic-1' })).toContain('no clip left to cut');
    // And a clip is called what it is when it's asked for something it hasn't got.
    expect(why(withClip(), { font: 'Poppins' })).toContain('That’s a video clip');
  });

  it('is swapped for a picture, copied and removed like any picture', () => {
    const swapped = run(withClip(), { pictureId: 'pic-1' }).doc.pages[0]!.layers[0]!;
    expect(swapped.kind === 'image' && swapped.picture.from).toBe('pictures');
    const doc = withClip({ start: 2 });
    const copied = applySteps(doc, ctx(), [{ do: 'copy', thingId: idOf(doc) } as DesignStep]);
    expect(clipsIn(copied.doc)).toHaveLength(1);
    expect(copied.doc.pages[0]!.layers).toHaveLength(2);
  });

  it('puts a clip the design holds on another page, whole, and makes a short page as long as it', () => {
    const doc = withClip({ start: 2, end: 8, again: true });
    const two = applySteps(doc, ctx(), [
      { do: 'add_page' } as DesignStep,
      { do: 'add_clip', clipOf: idOf(doc), page: 2 } as DesignStep,
    ]);
    const put = two.doc.pages[1]!.layers[0]!;
    // Whole again: the part that plays is each thing's own.
    expect(put.kind === 'image' && put.picture).toEqual(kitchen());
    expect(two.doc.pages[1]!.seconds).toBe(12);
    // Still one clip, and no second file.
    expect(clipsIn(two.doc)).toHaveLength(1);
    expect(two.added.at(-1)).toMatchObject({ step: 2, thingId: put.id, page: 2 });
    expect(two.said.join(' / ')).toContain('Add the video clip Kitchen before.mp4');
    expect(two.said.join(' / ')).toContain('how long it shows');
    // The first page, where the clip came from, is as it was.
    expect(two.doc.pages[0]).toEqual(doc.pages[0]);
  });

  it('puts it on cut to the part the step says, and leaves a page that’s long enough alone', () => {
    const doc = withClip();
    const cut = applySteps(doc, ctx(), [
      { do: 'add_clip', clipOf: idOf(doc), clipFrom: 4, clipTo: 7 } as DesignStep,
    ]);
    const put = cut.doc.pages[0]!.layers[1]!;
    expect(put.kind === 'image' && put.picture).toMatchObject({ start: 4, end: 7 });
    // Three seconds of it on a page that shows for five.
    expect(cut.doc.pages[0]!.seconds).toBeUndefined();
    expect(cut.said.join(' / ')).not.toContain('how long it shows');
  });

  it('refuses a clip that isn’t named, and a thing that isn’t one', () => {
    const doc = withLayer(withClip(), newImage(PAGE, ctx().pictures.get('pic-1')!));
    const refused = (s: Partial<DesignStep>): string => {
      try {
        applySteps(doc, ctx(), [{ do: 'add_clip', ...s } as DesignStep]);
      } catch (err) {
        if (err instanceof StepRefused) return err.message;
        throw err;
      }
      throw new Error('it wasn’t refused');
    };
    expect(refused({})).toContain('clipOf');
    expect(refused({ clipOf: doc.pages[0]!.layers[1]!.id })).toContain('is a video clip');
    expect(refused({ clipOf: 'nothing-here' })).toContain('is a video clip');
  });

  it('puts a clip the design holds in a frame, new or there already, and never on a plain thing', () => {
    const doc = withClip();
    const framed = applySteps(doc, ctx(), [
      { do: 'add_frame', shape: 'ellipse', clipOf: idOf(doc) } as DesignStep,
    ]);
    const frame = framed.doc.pages[0]!.layers[1]!;
    expect(frame.kind === 'image' && frame.inFrame).toBe(true);
    expect(frame.kind === 'image' && frame.picture).toEqual(kitchen());
    // Twelve seconds of clip on a page that showed for five.
    expect(framed.doc.pages[0]!.seconds).toBe(12);

    const empty = applySteps(doc, ctx(), [{ do: 'add_frame', shape: 'rect' } as DesignStep]);
    const filled = applySteps(empty.doc, ctx(), [
      {
        do: 'change',
        thingId: empty.added[0]!.thingId!,
        clipOf: idOf(doc),
        clipTo: 3,
      } as DesignStep,
    ]);
    const now = filled.doc.pages[0]!.layers[1]!;
    expect(now.kind === 'image' && now.picture).toMatchObject({ from: 'clip', end: 3 });
    // Three seconds of it fit the page as it is.
    expect(filled.doc.pages[0]!.seconds).toBeUndefined();

    // On a thing that isn't a frame, it says what to do instead.
    expect(why(doc, { clipOf: idOf(doc) })).toContain('add_clip');
  });
});
