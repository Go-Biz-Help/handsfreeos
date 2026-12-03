/**
 * Design Studio's part 20 (docs/designstudio.md, "Free videos and music"), with no database, no browser and no
 * library: what core knows of free stock videos and music. What's checked is what a person would notice: only free
 * ones are offered, each with what a tile needs; one brought in is a clip or a sound like a person's own, which says
 * where it came from; the Assistant puts one it brought in on a page, in a frame or under the design, and never one
 * that isn't among the business's design files; and every refusal says what to do.
 */
import { describe, expect, it } from 'vitest';
import { DesignClip, tidyClip } from '../../src/addons/design/clips';
import { blankDoc, DesignDoc } from '../../src/addons/design/doc';
import { withSound } from '../../src/addons/design/film';
import { DESIGN_STEP_KINDS, DesignStep } from '../../src/addons/design/schemas';
import { DesignSound, tidySound } from '../../src/addons/design/sound';
import {
  applySteps,
  fileIdsIn,
  outlineOf,
  soundToRead,
  StepRefused,
  type StepsContext,
} from '../../src/addons/design/steps';
import {
  DesignMusicSearchInput,
  DesignStockKeepInput,
  DesignStockKeepOutput,
  DesignVideosSearchInput,
  STOCK_MEDIA,
  STOCK_MEDIA_HREF,
  STOCK_MEDIA_PAGES_MOST,
  STOCK_MEDIA_URL,
  STOCK_REFUSALS,
  stockCategoryFrom,
  stockFileName,
  stockSongCredit,
  stockSongFrom,
  stockSongSays,
  stockSongWords,
  stockVideoCredit,
  stockVideoFrom,
} from '../../src/addons/design/stock';
import { DESIGN_STEP_WORDS, DESIGN_WORDS } from '../../src/addons/design/words';

/** A video as the library's API answers one. */
const found = (more: Record<string, unknown> = {}) => ({
  id: 'kXy12AbC',
  title: '  Pouring   a cup of coffee ',
  description: 'Slow motion pour',
  is_vertical: false,
  aspect_ratio: '16:9',
  duration: 11.625,
  max_width: 3840,
  max_height: 2160,
  poster: 'https://cdn.coverr.co/videos/coverr-coffee/poster.jpg',
  thumbnail: 'https://cdn.coverr.co/videos/coverr-coffee/thumbnail?width=640',
  urls: {
    mp4: 'https://cdn.coverr.co/videos/coverr-coffee/1080p.mp4?token=abc',
    mp4_preview: 'https://cdn.coverr.co/videos/coverr-coffee/360p.mp4?token=abc',
    mp4_download: 'https://cdn.coverr.co/videos/coverr-coffee/1080p.mp4?download=true&token=abc',
  },
  ...more,
});

/** A song as the library's API answers one. */
const song = (more: Record<string, unknown> = {}) => ({
  id: 'sNg-0042',
  name: 'Morning Light',
  title: 'Morning Light (full)',
  duration: 85.3,
  genres: ['Ambient', 'Fantasy', 'Acoustic'],
  moods: ['Calm'],
  instruments: ['Piano', ''],
  tempo: 'Low',
  isPremium: false,
  urls: {
    preview: 'https://cdn.coverr.co/audio/morning-light/preview.mp3',
    previewDownload: 'https://cdn.coverr.co/audio/morning-light/preview.mp3?download=true',
    masterDownload: 'https://cdn.coverr.co/audio/morning-light/master.wav',
  },
  ...more,
});

describe('a free video a search found', () => {
  it('is what a tile needs: what it shows, how long, its size, a still and a short copy to play', () => {
    expect(stockVideoFrom(found())).toEqual({
      id: 'kXy12AbC',
      title: 'Pouring a cup of coffee',
      seconds: 11.63,
      width: 3840,
      height: 2160,
      still: 'https://cdn.coverr.co/videos/coverr-coffee/thumbnail?width=640',
      preview: 'https://cdn.coverr.co/videos/coverr-coffee/360p.mp4?token=abc',
    });
  });

  it('reads a length the library wrote as text, and its names spelled the other way', () => {
    // As the library's own website writes it (3 Dec 2026): a video's length is text, where its docs show a number.
    expect(stockVideoFrom(found({ duration: '15.240000' }))).toMatchObject({ seconds: 15.24 });
    expect(stockVideoFrom(found({ duration: ' 8 ' }))).toMatchObject({ seconds: 8 });
    // And spelled as its songs and its own website spell them.
    const camel = {
      id: 'kXy12AbC',
      title: 'Pouring a cup of coffee',
      duration: '7.966666',
      isVertical: true,
      aspectRatio: '9:16',
      maxWidth: 1080,
      maxHeight: 1920,
      isPremium: false,
      poster: 'https://cdn.coverr.co/videos/coverr-coffee/thumbnail?width=1920',
      thumbnail: 'https://cdn.coverr.co/videos/coverr-coffee/thumbnail?width=640',
      urls: {
        mp4: 'https://cdn.coverr.co/videos/coverr-coffee/1080p.mp4',
        mp4Preview: 'https://cdn.coverr.co/videos/coverr-coffee/360p.mp4',
        mp4Download: 'https://cdn.coverr.co/videos/coverr-coffee/1080p.mp4?download=true',
      },
    };
    expect(stockVideoFrom(camel)).toEqual({
      id: 'kXy12AbC',
      title: 'Pouring a cup of coffee',
      seconds: 7.97,
      width: 1080,
      height: 1920,
      still: 'https://cdn.coverr.co/videos/coverr-coffee/thumbnail?width=640',
      preview: 'https://cdn.coverr.co/videos/coverr-coffee/360p.mp4',
    });
    expect(stockVideoFrom({ ...camel, maxWidth: undefined, maxHeight: undefined })).toMatchObject({
      width: 1080,
      height: 1920,
    });
    // A paid one, which comes only to a key that may have it, is offered like the rest.
    expect(stockVideoFrom({ ...camel, isPremium: true })).toEqual(stockVideoFrom(camel));
    // Text that isn't a plain number is no length at all, never a guess.
    for (const odd of ['', 'long', '1e3', '-4', '12 s', '00:12', '1,5'])
      expect(stockVideoFrom(found({ duration: odd }))?.seconds, odd).toBe(0);
    // A song's length is read the same way.
    expect(stockSongFrom(song({ duration: '85.260000' }))).toMatchObject({ seconds: 85.3 });
  });

  it('shows the big still when there’s no small one, and has no copy to play when there’s none', () => {
    const v = stockVideoFrom(
      found({ thumbnail: null, urls: { mp4: 'https://cdn.coverr.co/a.mp4' } }),
    );
    expect(v?.still).toBe('https://cdn.coverr.co/videos/coverr-coffee/poster.jpg');
    expect(v).not.toHaveProperty('preview');
  });

  it('works its size out from its shape when the library gives no numbers', () => {
    expect(stockVideoFrom(found({ max_width: undefined, max_height: undefined }))).toMatchObject({
      width: 1920,
      height: 1080,
    });
    expect(
      stockVideoFrom(found({ max_width: 0, max_height: 0, aspect_ratio: '9:16' })),
    ).toMatchObject({ width: 1080, height: 1920 });
    expect(
      stockVideoFrom(
        found({ max_width: null, max_height: null, aspect_ratio: null, is_vertical: true }),
      ),
    ).toMatchObject({ width: 1080, height: 1920 });
  });

  it('is offered like the rest when it’s one of the library’s paid ones: those come only to a key that may have them', () => {
    expect(stockVideoFrom(found({ is_premium: true }))).toEqual(stockVideoFrom(found()));
  });

  it('is nothing without an id or a still, or with an address that isn’t a plain https one', () => {
    expect(stockVideoFrom(found({ id: undefined }))).toBeNull();
    expect(stockVideoFrom(found({ id: 'no spaces allowed' }))).toBeNull();
    expect(stockVideoFrom(found({ poster: null, thumbnail: null }))).toBeNull();
    for (const bad of [
      'http://cdn.coverr.co/a.jpg',
      'javascript:alert(1)',
      'https://cdn.coverr.co/a.jpg" onerror="x',
      'https://cdn.coverr.co/a b.jpg',
      'data:image/png;base64,AAAA',
    ]) {
      expect(STOCK_MEDIA_URL.test(bad), bad).toBe(false);
      expect(stockVideoFrom(found({ poster: bad, thumbnail: bad })), bad).toBeNull();
    }
    expect(stockVideoFrom(null)).toBeNull();
    expect(stockVideoFrom('a video')).toBeNull();
  });
});

describe('a free song a search found', () => {
  it('is its name, how long it is, what it’s like, and where to listen', () => {
    expect(stockSongFrom(song())).toEqual({
      id: 'sNg-0042',
      name: 'Morning Light',
      seconds: 85.3,
      genres: ['Ambient', 'Fantasy', 'Acoustic'],
      moods: ['Calm'],
      instruments: ['Piano'],
      tempo: 'Low',
      listen: 'https://cdn.coverr.co/audio/morning-light/preview.mp3',
    });
  });

  it('goes by its title when it has no name, and can’t be heard first when the library has no copy to play', () => {
    const s = stockSongFrom(song({ name: '', urls: {} }));
    expect(s?.name).toBe('Morning Light (full)');
    expect(s).not.toHaveProperty('listen');
  });

  it('is offered like the rest when it’s one of the library’s paid ones, and is nothing without a name', () => {
    expect(stockSongFrom(song({ isPremium: true }))).toEqual(stockSongFrom(song()));
    expect(stockSongFrom(song({ is_premium: true }))).toEqual(stockSongFrom(song()));
    expect(stockSongFrom(song({ name: '', title: '' }))).toBeNull();
  });

  it('offers the kinds of music and the instruments the songs so far are filed under, the most common first', () => {
    const songs = [
      { genres: ['Pop', 'Acoustic'], instruments: ['Guitar'] },
      { genres: ['Acoustic', 'Acoustic'], instruments: ['Piano', 'Guitar'] },
      { genres: ['Ambient', 'odd, one', 'a:b', '-Pop', ''], instruments: [] },
    ];
    expect(stockSongWords(songs, 'genres')).toEqual(['Acoustic', 'Ambient', 'Pop']);
    expect(stockSongWords(songs, 'instruments')).toEqual(['Guitar', 'Piano']);
    expect(stockSongWords(songs, 'genres', 1)).toEqual(['Acoustic']);
    expect(stockSongWords([], 'genres')).toEqual([]);
  });

  it('says what it’s like on one line', () => {
    expect(stockSongSays(stockSongFrom(song())!, '1 min 25 s')).toBe(
      'Ambient, Fantasy · Calm · 1 min 25 s',
    );
    expect(stockSongSays({ genres: [], moods: [] }, '40 s')).toBe('40 s');
  });
});

describe('what a search asks', () => {
  it('is a few words, a shape and a page, each with its usual', () => {
    expect(DesignVideosSearchInput.parse({})).toEqual({
      query: '',
      shape: 'any',
      sort: 'popular',
      aiMade: true,
      page: 1,
    });
    expect(
      DesignVideosSearchInput.parse({
        query: '  coffee ',
        shape: 'tall',
        category: 'cat-Food_1',
        sort: 'trending',
        aiMade: false,
        page: 3,
      }),
    ).toEqual({
      query: 'coffee',
      shape: 'tall',
      category: 'cat-Food_1',
      sort: 'trending',
      aiMade: false,
      page: 3,
    });
    expect(DesignMusicSearchInput.parse({ query: 'calm piano' })).toEqual({
      query: 'calm piano',
      genre: '',
      instrument: '',
      sort: 'popular',
      page: 1,
    });
    expect(
      DesignMusicSearchInput.parse({ genre: ' Hip Hop ', instrument: 'Piano', sort: 'date' }),
    ).toMatchObject({ genre: 'Hip Hop', instrument: 'Piano', sort: 'date' });
  });

  it('never asks with a word that would change what the library is asked', () => {
    for (const genre of ['Pop,is_premium:true', 'a:b', '-Pop', 'x'.repeat(41)])
      expect(DesignMusicSearchInput.safeParse({ genre }).success, genre).toBe(false);
    expect(DesignMusicSearchInput.safeParse({ instrument: 'Piano,Drums' }).success).toBe(false);
    expect(DesignMusicSearchInput.safeParse({ sort: 'trending' }).success).toBe(false);
    expect(DesignVideosSearchInput.safeParse({ category: '../videos' }).success).toBe(false);
    expect(DesignVideosSearchInput.safeParse({ sort: 'longest' }).success).toBe(false);
  });

  it('reads one of the library’s categories by its title, or its name', () => {
    expect(stockCategoryFrom({ id: 'cat-0001', name: 'business', title: 'Business' })).toEqual({
      id: 'cat-0001',
      name: 'Business',
    });
    expect(stockCategoryFrom({ id: 'cat-0002', name: 'food' })).toEqual({
      id: 'cat-0002',
      name: 'food',
    });
    expect(stockCategoryFrom({ id: 'cat-0003' })).toBeNull();
    expect(stockCategoryFrom({ title: 'No id' })).toBeNull();
    expect(stockCategoryFrom(null)).toBeNull();
  });

  it('never asks past the last page, for a shape there isn’t, or with a paragraph', () => {
    expect(DesignVideosSearchInput.safeParse({ page: STOCK_MEDIA_PAGES_MOST + 1 }).success).toBe(
      false,
    );
    expect(DesignVideosSearchInput.safeParse({ shape: 'square' }).success).toBe(false);
    expect(DesignMusicSearchInput.safeParse({ query: 'a'.repeat(81) }).success).toBe(false);
  });
});

const FILE = '0b0f6f0e-6c1c-4c57-9d59-6f1d0a2f8a31';
const STILL = '0b0f6f0e-6c1c-4c57-9d59-6f1d0a2f8a32';
const SONG = '0b0f6f0e-6c1c-4c57-9d59-6f1d0a2f8a33';
const DESIGN = '0b0f6f0e-6c1c-4c57-9d59-6f1d0a2f8a34';

/** A free video as bringing it in answers it. */
const coffee = (more: Partial<DesignClip> = {}): DesignClip => ({
  from: 'clip',
  file: FILE,
  poster: STILL,
  name: 'Pouring a cup of coffee.mp4',
  seconds: 11.63,
  width: 1920,
  height: 1080,
  stock: 'kXy12AbC',
  ...more,
});
/** A free song as bringing it in answers it. */
const light = (more: Partial<DesignSound> = {}): DesignSound => ({
  file: SONG,
  name: 'Morning Light.mp3',
  seconds: 85.3,
  stock: 'sNg-0042',
  ...more,
});

describe('one that’s brought in', () => {
  it('is asked for by its design, its kind and what the library knows it by', () => {
    const ask = { designId: DESIGN, kind: 'video', id: 'kXy12AbC' };
    expect(DesignStockKeepInput.parse(ask)).toEqual(ask);
    expect(DesignStockKeepInput.safeParse({ ...ask, kind: 'photo' }).success).toBe(false);
    const bad = DesignStockKeepInput.safeParse({ ...ask, id: '../etc/passwd' });
    expect(bad.success).toBe(false);
    expect(bad.error?.issues[0]?.message).toBe('Pick one from the list.');
  });

  it('answers a video as the clip a page holds, with where its file and its still are', () => {
    const place = (fileId: string) => ({
      fileId,
      bucket: 'attachments',
      objectPath: `ws/${fileId}`,
    });
    const out = { kind: 'video', clip: coffee(), files: [place(FILE), place(STILL)] };
    expect(DesignStockKeepOutput.parse(out)).toEqual(out);
    const sung = { kind: 'song', sound: light(), file: place(SONG) };
    expect(DesignStockKeepOutput.parse(sung)).toEqual(sung);
    // Never one in the other's shape.
    expect(DesignStockKeepOutput.safeParse({ kind: 'song', clip: coffee() }).success).toBe(false);
  });

  it('keeps what the library knows it by, through every tidy, and a person’s own says nothing', () => {
    expect(tidyClip(coffee({ start: 0, end: 11.63 }))).toEqual(coffee());
    expect(tidySound(light({ volume: 1 }))).toEqual(light());
    const { stock: _a, ...mine } = coffee();
    expect(tidyClip(mine)).not.toHaveProperty('stock');
    const { stock: _b, ...sung } = light();
    expect(tidySound(sung)).not.toHaveProperty('stock');
    // Only an id the library could have given.
    expect(DesignClip.safeParse(coffee({ stock: 'has spaces' })).success).toBe(false);
    expect(DesignSound.safeParse(light({ stock: 'x' })).success).toBe(false);
  });

  it('is named as a file by what it shows, with nothing a file’s name can’t hold', () => {
    expect(stockFileName('Pouring a cup of coffee', 'mp4')).toBe('Pouring a cup of coffee.mp4');
    expect(stockFileName('  Sun/rise: "over" the <hills>?  ', 'webm')).toBe(
      'Sun rise over the hills.webm',
    );
    expect(stockFileName('Ends with dots...', 'mp3')).toBe('Ends with dots.mp3');
    expect(stockFileName('', 'mp4')).toBe('Free one.mp4');
    expect(stockFileName('a'.repeat(300), 'mp3').length).toBeLessThanOrEqual(124);
  });
});

describe('the Assistant and one that’s brought in', () => {
  const W = DESIGN_STEP_WORDS;
  const PAGE = { width: 1080, height: 1080 };
  const ctx = (files?: readonly string[]): StepsContext => ({
    page: PAGE,
    kit: { color: '#e2572b', font: 'Poppins', logo: null },
    pictures: new Map(),
    ...(files ? { files: new Set(files) } : {}),
  });
  const step = (s: Partial<DesignStep>): DesignStep => s as DesignStep;
  const refused = (run: () => unknown): string => {
    try {
      run();
    } catch (err) {
      if (err instanceof StepRefused) return err.message;
      throw err;
    }
    throw new Error('It wasn’t refused.');
  };

  it('has a step for a song, and takes a video and a song exactly as they were answered', () => {
    expect(DESIGN_STEP_KINDS).toContain('add_sound');
    const read = DesignStep.parse({ do: 'add_clip', clip: coffee() });
    expect(read.clip).toEqual(coffee());
    expect(DesignStep.parse({ do: 'add_sound', sound: light() }).sound).toEqual(light());
    expect(DesignStep.safeParse({ do: 'add_clip', clip: { ...coffee(), file: 'x' } }).success).toBe(
      false,
    );
  });

  it('names the files to look up before the steps run, once each', () => {
    expect(
      fileIdsIn([
        step({ do: 'add_clip', clip: coffee() }),
        step({ do: 'add_frame', clip: coffee() }),
        step({ do: 'add_sound', sound: light() }),
        step({ do: 'add_words', text: 'Hello' }),
      ]),
    ).toEqual([FILE, STILL, SONG]);
    expect(fileIdsIn([step({ do: 'remove_sound' })])).toEqual([]);
  });

  it('puts a free video on a page, whole, and makes a short page as long as it', () => {
    const made = applySteps(blankDoc(), ctx([FILE, STILL]), [
      step({ do: 'add_clip', clip: coffee() }),
    ]);
    const put = made.doc.pages[0]!.layers[0]!;
    expect(put.kind === 'image' && put.picture).toEqual(coffee());
    expect(made.doc.pages[0]!.seconds).toBe(11.63);
    expect(made.said.join(' / ')).toContain('Add the video clip Pouring a cup of coffee.mp4');
    expect(made.added[0]).toMatchObject({ step: 1, thingId: put.id, page: 1 });
    // What it leaves is a drawing that's kept.
    expect(DesignDoc.safeParse(made.doc).success).toBe(true);
  });

  it('puts it on cut to the part the step says', () => {
    const made = applySteps(blankDoc(), ctx([FILE, STILL]), [
      step({ do: 'add_clip', clip: coffee(), clipFrom: 2, clipTo: 5 }),
    ]);
    const put = made.doc.pages[0]!.layers[0]!;
    expect(put.kind === 'image' && put.picture).toMatchObject({
      start: 2,
      end: 5,
      stock: 'kXy12AbC',
    });
    expect(made.doc.pages[0]!.seconds).toBeUndefined();
  });

  it('puts one in a frame, new or there already', () => {
    const framed = applySteps(blankDoc(), ctx([FILE, STILL]), [
      step({ do: 'add_frame', shape: 'ellipse', clip: coffee() }),
    ]);
    const frame = framed.doc.pages[0]!.layers[0]!;
    expect(frame.kind === 'image' && frame.inFrame).toBe(true);
    expect(frame.kind === 'image' && frame.picture).toEqual(coffee());

    const empty = applySteps(blankDoc(), ctx(), [step({ do: 'add_frame', shape: 'rect' })]);
    const filled = applySteps(empty.doc, ctx([FILE, STILL]), [
      step({ do: 'change', thingId: empty.added[0]!.thingId!, clip: coffee() }),
    ]);
    const now = filled.doc.pages[0]!.layers[0]!;
    expect(now.kind === 'image' && now.picture).toMatchObject({ from: 'clip', stock: 'kXy12AbC' });
  });

  it('refuses one whose files aren’t the business’s own design files, and says to bring it in', () => {
    for (const files of [[], [FILE], [STILL]]) {
      const said = refused(() =>
        applySteps(blankDoc(), ctx(files), [step({ do: 'add_clip', clip: coffee() })]),
      );
      expect(said).toContain(W.notBroughtIn('Pouring a cup of coffee.mp4'));
      expect(said).toContain('design_bring_in_free_media');
    }
    expect(
      refused(() => applySteps(blankDoc(), ctx([]), [step({ do: 'add_sound', sound: light() })])),
    ).toContain(W.notBroughtIn('Morning Light.mp3'));
  });

  it('refuses a step that says a clip two ways, a clip on a plain thing, and a song step with no song', () => {
    const doc = applySteps(blankDoc(), ctx(), [step({ do: 'add_clip', clip: coffee() })]).doc;
    const id = doc.pages[0]!.layers[0]!.id;
    expect(
      refused(() => applySteps(doc, ctx(), [step({ do: 'add_clip', clip: coffee(), clipOf: id })])),
    ).toContain(W.clipTwoWays);
    const worded = applySteps(blankDoc(), ctx(), [step({ do: 'add_words', text: 'Hello' })]);
    expect(
      refused(() =>
        applySteps(worded.doc, ctx(), [
          step({ do: 'change', thingId: worded.added[0]!.thingId!, clip: coffee() }),
        ]),
      ),
    ).toContain(W.clipOfFrame);
    expect(refused(() => applySteps(blankDoc(), ctx(), [step({ do: 'add_sound' })]))).toContain(
      W.soundNeeded,
    );
    expect(refused(() => applySteps(blankDoc(), ctx(), [step({ do: 'add_clip' })]))).toContain(
      'design_bring_in_free_media',
    );
  });

  it('puts a free song under the design, played the usual way, and says how it’s played in a later step', () => {
    const made = applySteps(blankDoc(), ctx([SONG]), [
      // Anything but which song it is, and how long, is left for change_sound.
      step({ do: 'add_sound', sound: light({ volume: 0.2, again: true }) }),
      step({ do: 'change_sound', volume: 40 }),
    ]);
    expect(made.doc.sound).toEqual(light({ volume: 0.4 }));
    expect(made.said).toEqual([
      'Play Morning Light.mp3 under the design',
      expect.stringContaining('Morning Light.mp3'),
    ]);
  });

  it('puts one in place of the sound that was there, and says which', () => {
    const sung = withSound(blankDoc(), { file: FILE, name: 'Jingle.mp3', seconds: 12 });
    const made = applySteps(sung, ctx([SONG]), [step({ do: 'add_sound', sound: light() })]);
    expect(made.doc.sound).toEqual(light());
    expect(made.said).toEqual(['Play Morning Light.mp3 under the design, in place of Jingle.mp3']);
  });

  it('reads a free one as free, and where from, and a person’s own as before', () => {
    const made = applySteps(blankDoc(), ctx(), [
      step({ do: 'add_clip', clip: coffee() }),
      step({ do: 'add_sound', sound: light() }),
    ]);
    const thing = outlineOf(made.doc).at(0)!.things[0]!;
    expect(thing).toMatchObject({ is: 'video', freeFrom: STOCK_MEDIA });
    expect(soundToRead(made.doc.sound!)).toMatchObject({ freeFrom: STOCK_MEDIA });
    expect(soundToRead({ file: FILE, name: 'Jingle.mp3', seconds: 12 })).not.toHaveProperty(
      'freeFrom',
    );
  });
});

describe('the words for free videos and music', () => {
  const F = DESIGN_WORDS.editor.stock;

  it('say where they come from, by the library’s own name and never as ours', () => {
    expect(STOCK_MEDIA).toBe('Coverr');
    expect(stockVideoCredit).toBe('Video from Coverr');
    expect(stockSongCredit).toBe('Music from Coverr');
    expect(STOCK_MEDIA_HREF).toMatch(/^https:\/\/coverr\.co\//);
    for (const name of [F.videos, F.music, F.yoursSound]) expect(name).not.toContain(STOCK_MEDIA);
  });

  it('say what’s wrong and what to do, in plain words', () => {
    const all = [
      STOCK_REFUSALS.off,
      STOCK_REFUSALS.busy,
      STOCK_REFUSALS.failed,
      STOCK_REFUSALS.gone,
      STOCK_REFUSALS.designGone,
      STOCK_REFUSALS.notYours,
      STOCK_REFUSALS.tooBig('“Sunrise”', 25),
      STOCK_REFUSALS.tooLong('“Sunrise”', '3 minutes'),
      STOCK_REFUSALS.unreadable('“Sunrise”'),
      F.videosFailed,
      F.musicFailed,
      F.notYours,
      F.failed,
    ];
    for (const said of all) {
      expect(said, said).toMatch(/[.!]$/);
      expect(said, said).not.toMatch(/'/);
      expect(said, said).not.toMatch(/\b(id|uuid|null|undefined|API|HTTP|\d{3} error)\b/);
    }
    expect(STOCK_REFUSALS.tooBig('“Sunrise”', 25)).toBe(
      '“Sunrise” is over 25 MB, which is the most a design keeps. Pick a shorter one.',
    );
    expect(STOCK_REFUSALS.tooLong('“Sunrise”', '3 minutes')).toContain('longer than 3 minutes');
    expect(STOCK_REFUSALS.notYours).toContain('Ask an owner');
    expect(STOCK_REFUSALS.off).toContain('of your own');
  });
});
