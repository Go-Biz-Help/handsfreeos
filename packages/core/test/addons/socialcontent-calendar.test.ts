/**
 * AI Social Media Content Creator's own posts (docs/socialcontent.md, "Making posts"; decisions 13 to 20): the
 * posting plan, the open days it leaves, what a post still needs before it can be OK'd, and checking what the AI
 * writes and designs. No database.
 */
import { describe, expect, it } from 'vitest';
import { ATTACHMENT_MAX_BYTES, FileBeginUploadInput } from '../../src/schemas/file';
import {
  AI_FORMATS,
  CALENDAR,
  DEFAULT_PLAN,
  canPostNow,
  canRedo,
  chainFor,
  firstPlannedNetwork,
  formatFor,
  placesFor,
  placesLeft,
  planOf,
  POSTING,
  postNowNeeds,
  postsAWeek,
  SHORT_POSTS,
  postText,
  redoTimes,
  stillNeeds,
  weekOf,
  withParagraphs,
  type ReadyCheck,
} from '../../src/addons/socialcontent/calendar';
import {
  clockOf,
  clockShown,
  dayShown,
  daysUntil,
  filledLine,
  planShown,
  postingLines,
  SOCIALCONTENT_WORDS as W,
  timeShown,
} from '../../src/addons/socialcontent/words';
import {
  checkedDesign,
  checkedPost,
  designOf,
  photoPromptFor,
  sceneWithoutWords,
  DESIGN_SYSTEM,
  clipWords,
  shortWords,
  tidyHashtags,
  WRITE_SCHEMA,
  WRITE_SYSTEM,
  type DesignAnswer,
  type WriteAnswer,
} from '../../src/addons/socialcontent/posts-ai';

/** Tuesday 10 November 2026, noon in Chicago. */
const NOW = Date.parse('2026-11-10T18:00:00Z');

describe('the posting plan', () => {
  it('fills in the default for anything missing or wrong', () => {
    expect(planOf(null)).toEqual(DEFAULT_PLAN);
    expect(planOf('junk')).toEqual(DEFAULT_PLAN);
    const plan = planOf({
      instagram: { mode: 'ai', perWeek: 99, perDay: 9, from: '25:00', to: '07:30' },
      facebook: {
        mode: 'mine',
        perWeek: -2,
        week: [['09:00', 'nope', '09:00'], [], [], [], [], [], []],
      },
      linkedin: { mode: 'ai', perWeek: 9, perDay: 1, from: '10:00', to: '10:30' },
    });
    expect(plan.instagram).toMatchObject({
      mode: 'ai',
      perWeek: CALENDAR.perWeekMost,
      perDay: CALENDAR.perDayMost,
      from: DEFAULT_PLAN.instagram.from,
      to: DEFAULT_PLAN.instagram.to,
    });
    expect(plan.facebook.mode).toBe('mine');
    expect(plan.facebook.perWeek).toBe(0);
    expect(plan.facebook.week[0]).toEqual(['09:00']);
    expect(postsAWeek(plan.facebook)).toBe(1);
    // 9 a week don't fit in 1 a day; hours under an hour apart go back to the default.
    expect(plan.linkedin).toMatchObject({ perWeek: 7, perDay: 1, from: '07:00', to: '20:00' });
  });

  it('turns a plan kept before 12 Nov into AI picks with its number, near its time, with its days for I pick', () => {
    const plan = planOf({
      instagram: { perWeek: 3, time: '09:00' },
      facebook: { perWeek: 2, time: '12:30' },
      linkedin: { perWeek: 0, time: '08:00' },
    });
    expect(plan.instagram).toEqual({
      mode: 'ai',
      perWeek: 3,
      perDay: null,
      from: '07:00',
      to: '20:00',
      time: '09:00',
      week: [[], ['09:00'], [], ['09:00'], [], ['09:00'], []],
    });
    expect(plan.facebook.week).toEqual(weekOf(2, '12:30'));
    expect(postsAWeek(plan.linkedin)).toBe(0);
  });

  it('starts Write a post on the first network with posts in the plan, else Instagram (the owner, 14 Nov)', () => {
    expect(firstPlannedNetwork(DEFAULT_PLAN)).toBe('instagram');
    const off = { ...DEFAULT_PLAN.instagram, perWeek: 0 };
    expect(firstPlannedNetwork({ ...DEFAULT_PLAN, instagram: off })).toBe('facebook');
    expect(
      firstPlannedNetwork({
        ...DEFAULT_PLAN,
        instagram: off,
        facebook: off,
        linkedin: off,
        threads: { mode: 'mine', perWeek: 0, week: weekOf(2, '10:00') } as typeof off,
      }),
    ).toBe('threads');
    expect(
      firstPlannedNetwork({ instagram: off, facebook: off, linkedin: off, threads: off, x: off }),
    ).toBe('instagram');
  });

  it('says how writing on several networks went, and which to try again (the owner, 14 Nov)', () => {
    expect(W.calendar.writeGo(1)).toBe('Write it');
    expect(W.calendar.writeGo(3)).toBe('Write 3 posts');
    expect(W.calendar.writtenMany(3, [])).toBe(
      'Written 3 posts, one for each network. They’re waiting for your OK.',
    );
    expect(W.calendar.writtenMany(2, ['Threads'])).toMatch(
      /^Written 2 posts, .* Threads didn’t work this time\. Press Write a post to try it again\.$/,
    );
    expect(W.calendar.writtenMany(1, ['Threads', 'X'])).toMatch(
      /^Written 1 post, .* Threads and X didn’t work this time\. Press Write a post to try them again\.$/,
    );
  });
});

describe('what a post still needs', () => {
  const ready: ReadyCheck = {
    network: 'instagram',
    format: 'photo',
    words: 'Three ways to save time this week.',
    slides: [],
    fileIds: ['f1'],
    videos: 0,
    postAt: '2026-11-11T15:00:00Z',
    facebookWhere: [],
  };

  it('needs nothing when it has words, a picture and a day', () => {
    expect(stillNeeds(ready)).toBeNull();
  });

  it('says the one thing missing, in words', () => {
    expect(stillNeeds({ ...ready, fileIds: [] })).toMatch(/no picture/);
    expect(stillNeeds({ ...ready, postAt: null })).toMatch(/no day/);
    expect(stillNeeds({ ...ready, format: 'text', words: '  ' })).toMatch(/no words/);
    expect(stillNeeds({ ...ready, format: 'carousel', slides: [{}], fileIds: ['f1'] })).toMatch(
      /at least 2/,
    );
    expect(
      stillNeeds({ ...ready, format: 'carousel', slides: [{}, {}], fileIds: ['f1', 'f2'] }),
    ).toBeNull();
  });

  it('needs the person’s own video for a video post (part 10)', () => {
    expect(stillNeeds({ ...ready, format: 'video', fileIds: [] })).toMatch(/no video yet/);
    expect(stillNeeds({ ...ready, format: 'video', fileIds: ['v1'], videos: 1 })).toBeNull();
    // The video is kept as a file on the post, as phones record it, up to 25 MB.
    for (const mimeType of ['video/mp4', 'video/quicktime', 'video/webm'])
      expect(
        FileBeginUploadInput.safeParse({
          workspaceId: '00000000-0000-4000-8000-000000000001',
          recordType: 'custom_record',
          recordId: '00000000-0000-4000-8000-000000000002',
          name: 'tip.mov',
          mimeType,
          sizeBytes: ATTACHMENT_MAX_BYTES,
        }).success,
      ).toBe(true);
  });

  it('asks for a day last, so a post with no day says nothing else is missing', () => {
    expect(stillNeeds({ ...ready, postAt: null, fileIds: [] })).toMatch(/no picture/);
    expect(stillNeeds({ ...ready, network: 'facebook', postAt: null, facebookWhere: [] })).toMatch(
      /where on Facebook/,
    );
  });

  it('puts a waiting post up now, saying what stops it instead of failing (the owner, 30 Nov)', () => {
    expect(canPostNow({ state: 'draft', network: 'instagram' })).toBe(true);
    expect(canPostNow({ state: 'ready', network: 'x' })).toBe(true);
    // Hidden, skipped, gone up, going up, didn't post (that's Try again), or a network it doesn't post on.
    expect(canPostNow({ state: 'draft', network: 'instagram', hidden: true })).toBe(false);
    for (const state of ['skipped', 'posted', 'posting', 'failed'] as const)
      expect(canPostNow({ state, network: 'instagram' })).toBe(false);
    expect(canPostNow({ state: 'draft', network: 'tiktok' })).toBe(false);

    const post = { format: 'photo' as const, pictureState: 'made' as const, pictures: [{}] };
    expect(postNowNeeds({ ...post, stillNeeds: null })).toBeNull();
    // Now is its day.
    expect(
      postNowNeeds({ ...post, stillNeeds: stillNeeds({ ...ready, postAt: null }) }),
    ).toBeNull();
    expect(postNowNeeds({ ...post, stillNeeds: stillNeeds({ ...ready, fileIds: [] }) })).toMatch(
      /no picture yet\. Make one, or add your own photo/,
    );
    // A picture still being made says so, not that it has none.
    expect(
      postNowNeeds({
        ...post,
        pictures: [],
        pictureState: 'making',
        stillNeeds: stillNeeds({ ...ready, fileIds: [] }),
      }),
    ).toBe('Its picture is still being made. Post it once it’s done, in a minute or two.');
  });

  it('asks where on Facebook, and for the Page’s link before posting to the Page', () => {
    const fb: ReadyCheck = { ...ready, network: 'facebook', facebookWhere: [] };
    expect(stillNeeds(fb)).toMatch(/where on Facebook/);
    expect(stillNeeds({ ...fb, facebookWhere: ['profile'] })).toBeNull();
    expect(stillNeeds({ ...fb, facebookWhere: ['profile', 'page'] })).toMatch(/Settings → Posting/);
    expect(
      stillNeeds({
        ...fb,
        facebookWhere: ['page'],
        facebookPage: 'https://www.facebook.com/example',
      }),
    ).toBeNull();
  });

  it('never posts words alone on Instagram', () => {
    expect(formatFor('instagram', 'text')).toBe('photo');
    expect(formatFor('linkedin', 'text')).toBe('text');
  });
});

const answer = (over: Partial<WriteAnswer> = {}): WriteAnswer => ({
  title: 'Save an hour a day',
  format: 'photo',
  hook: 'You’re losing an hour a day to texts.',
  words: 'Here’s how to get it back.\n\nSave this for later. #crm #automation',
  hashtags: ['#CRM', 'crm', 'small business', 'automation'],
  slides: [],
  picture: 'A phone full of unread texts on a desk.',
  pictureWay: 'photo',
  photoPrompt: 'A phone full of unread texts on a wooden desk, morning light.',
  angle: null,
  ...over,
});

describe('checking what the AI writes', () => {
  it('keeps hashtags apart from the words, tidied and once each', () => {
    const post = checkedPost(answer(), 'instagram')!;
    expect(post.words).toBe('Here’s how to get it back.\n\nSave this for later.');
    expect(post.hashtags).toEqual(['CRM', 'smallbusiness', 'automation']);
    expect(tidyHashtags(['a', 'b', 'c'], 2)).toEqual(['a', 'b']);
    // Instagram takes 5; Facebook keeps what the AI gave.
    const many = Array.from({ length: 10 }, (_, i) => `tag${i + 1}`);
    expect(checkedPost(answer({ hashtags: many }), 'instagram')!.hashtags).toHaveLength(5);
    expect(checkedPost(answer({ hashtags: many }), 'facebook')!.hashtags).toHaveLength(10);
  });

  it('keeps a post on X or Threads within what it takes, with its tag or two and its chain (decision 41)', () => {
    const long =
      'Texts pile up while you work. ' +
      'Answer them in one place and stop missing jobs. '.repeat(8);
    const onX = checkedPost(answer({ words: long, chain: ['Step one.', 'Step two.'] }), 'x')!;
    expect(onX.hashtags).toEqual(['CRM', 'smallbusiness']);
    expect(postText('x', onX.words, onX.hashtags).length).toBeLessThanOrEqual(280);
    expect(onX.words.endsWith('.')).toBe(true);
    expect(onX.chain).toEqual(['Step one.', 'Step two.']);
    const onThreads = checkedPost(answer({ format: 'carousel' }), 'threads')!;
    expect(onThreads.hashtags).toEqual(['CRM']);
    expect(onThreads.format).toBe('photo');
    expect(shortWords('linkedin', long, [])).toBe(long);
    expect(checkedPost(answer({ chain: ['More'] }), 'instagram')!.chain).toEqual([]);
  });

  it('turns words alone into a picture post on Instagram', () => {
    expect(checkedPost(answer({ format: 'text' }), 'instagram')!.format).toBe('photo');
    const onLinkedIn = checkedPost(answer({ format: 'text' }), 'linkedin')!;
    expect(onLinkedIn.format).toBe('text');
    expect(onLinkedIn.pictureWay).toBe('own');
  });

  it('designs a carousel’s slides, a photo under the first when asked, and makes one of fewer than 2 slides a picture post', () => {
    const two = checkedPost(
      answer({
        format: 'carousel',
        slides: [
          { heading: 'One', body: 'a' },
          { heading: 'Two', body: 'b' },
        ],
      }),
      'instagram',
    )!;
    expect(two.format).toBe('carousel');
    expect(two.slides).toHaveLength(2);
    expect(two.pictureWay).toBe('photo');
    const slides = [
      { heading: 'One', body: 'a' },
      { heading: 'Two', body: 'b' },
    ];
    expect(
      checkedPost(answer({ format: 'carousel', slides, pictureWay: 'own' }), 'instagram')!
        .pictureWay,
    ).toBe('design');
    const one = checkedPost(
      answer({ format: 'carousel', slides: [{ heading: 'One', body: 'a' }] }),
      'instagram',
    )!;
    expect(one.format).toBe('photo');
    expect(one.slides).toEqual([]);
  });

  it('designs the picture when a photo-style one has nothing to ask for', () => {
    expect(checkedPost(answer({ photoPrompt: null }), 'instagram')!.pictureWay).toBe('design');
    expect(checkedPost(answer(), 'instagram')!.pictureWay).toBe('photo');
  });

  it('never keeps a video: one the AI still answers with is a picture post (the owner, 11 Nov)', () => {
    expect(AI_FORMATS).not.toContain('video');
    expect((WRITE_SCHEMA['properties'] as { format: { enum: string[] } }).format.enum).toEqual([
      ...AI_FORMATS,
    ]);
    expect(WRITE_SYSTEM).toMatch(/Never a video/);
    const video = checkedPost(answer({ format: 'video' }), 'facebook')!;
    expect(video.format).toBe('photo');
    expect(video.pictureWay).toBe('photo');
    expect(video.script).toBeNull();
  });

  it('keeps nothing when the AI wrote nothing', () => {
    expect(checkedPost(answer({ words: '   ', slides: [] }), 'facebook')).toBeNull();
  });
});

const designPage = (over: Partial<DesignAnswer['pages'][number]> = {}) => ({
  layout: null,
  kicker: 'Tip 1',
  heading: 'Answer in five minutes',
  body: 'Leads go cold fast.',
  items: [],
  mark: null,
  footer: null,
  ...over,
});
const design = (over: Partial<DesignAnswer> = {}): DesignAnswer => ({
  style: 'split',
  font: null,
  background: '#ffffff',
  text: '#111111',
  accent: '#2d69d8',
  photo: false,
  pages: [designPage(), designPage({ kicker: 'Tip 2', heading: 'Follow up twice', body: null })],
  ...over,
});

describe('checking what the AI designs', () => {
  it('keeps a style it knows, colours that read, and only the pages wanted', () => {
    const d = checkedDesign(design({ style: 'wavy', text: '#fefefe' }), '#2d69d8', 1)!;
    expect(d.style).toBe('bold');
    // Near-white words on white don't read, so they become near black.
    expect(d.text).not.toBe('#fefefe');
    expect(d.pages).toHaveLength(1);
  });

  it('falls back to the business’s colour, and keeps nothing without a heading', () => {
    const d = checkedDesign(
      design({ style: 'bold', background: 'blue', accent: '' }),
      '#AA3300',
      2,
    )!;
    expect(d.background).toBe('#aa3300');
    expect(d.accent).toBe('#aa3300');
    expect(
      checkedDesign(
        design({ pages: [designPage({ kicker: null, heading: ' ', body: 'x' })] }),
        '#2d69d8',
        1,
      ),
    ).toBeNull();
  });

  it('reads a kept design back the same', () => {
    const d = checkedDesign(design(), '#2d69d8', 2)!;
    expect(designOf(JSON.parse(JSON.stringify(d)))).toEqual(d);
    expect(designOf(null)).toBeNull();
    expect(designOf({ pages: 'no' })).toBeNull();
  });

  it('asks the image AI for a lifelike picture with no words in it', () => {
    const prompt = photoPromptFor('A plumber fixing a sink.', 'make it brighter');
    expect(prompt).toContain('A plumber fixing a sink.');
    expect(prompt).toContain('Also: make it brighter');
    expect(prompt).toMatch(/No words, letters, logos/);
    expect(prompt).toMatch(/bottom third calm/);
    // A screen in use shows something, even when the scene asked for a blank one (the owner, 15 Nov).
    expect(prompt).toMatch(
      /never a blank white, grey or black screen, even if the scene above says so/,
    );
    expect(prompt).toMatch(/five fingers/);
    expect(prompt).toMatch(/no words, numbers, icons or notifications on it/);
  });

  it('leaves the words meant to go over a photo, and busy screens, out of what the photo is asked for', () => {
    // The owner's scenes of 16 Nov: the image AI drew these faint behind the page's own words.
    expect(
      sceneWithoutWords(
        'A contractor\'s phone lights up with a missed call on a workbench surrounded by tools and gloves, mid job site, with the words "Missed Call, 10:04 AM" overlaid.',
      ),
    ).toBe(
      "A contractor's phone lights up with a missed call on a workbench surrounded by tools and gloves, mid job site.",
    );
    expect(
      sceneWithoutWords(
        'A home service business owner stands in their workshop, looking at a laptop open on a workbench. The screen shows a CRM dashboard with automations already running. A few words are laid over the photo: "Ask this before you sign."',
      ),
    ).toBe(
      'A home service business owner stands in their workshop, looking at a laptop open on a workbench.',
    );
    expect(
      sceneWithoutWords(
        "A contractor sits in his truck cab, phone in hand, texting instead of digging through a cluttered app on a laptop beside him. The words 'Just send a message. It's handled.' sit across the bottom of the photo.",
      ),
    ).toBe(
      'A contractor sits in his truck cab, phone in hand, texting instead of digging through a cluttered app on a laptop beside him.',
    );
    expect(
      sceneWithoutWords(
        'A phone sitting on a dusty work truck dashboard, screen lit up showing a missed call, with the words ‘The silence after’ overlaid near the top.',
      ),
    ).toBe('A phone sitting on a dusty work truck dashboard.');
    // The subject stays even when it's a screen; what it may show is the photo prompt's.
    expect(
      sceneWithoutWords(
        "A contractor's phone lights up on a truck dashboard with a missed call notification, grease-stained work gloves resting nearby. Overlay text reads: 'Missed call ≠ lost lead.'",
      ),
    ).toBe(
      "A contractor's phone lights up on a truck dashboard with a missed call notification, grease-stained work gloves resting nearby.",
    );
    // A scene with no words in it is asked for as it was.
    const plain =
      "A person sitting on their couch in the evening, looking at their phone, waiting for a reply that hasn't come. Soft lamp light, a bit of worry on their face.";
    expect(sceneWithoutWords(plain)).toBe(plain);
    expect(
      photoPromptFor('A van outside a house. Overlay text reads "Book today."', null),
    ).not.toMatch(/Book today|Overlay/);
  });

  it('cuts words to their room at a sentence or a word, never in the middle of a word', () => {
    expect(
      clipWords(
        'Curious what this looks like for your business? Visit the link to set up a time.',
        60,
      ),
    ).toBe('Curious what this looks like for your business?');
    expect(
      clipWords('HandsFreeOS: visit the link to book a free walkthrough today, no pressure', 60),
    ).toBe('HandsFreeOS: visit the link to book a free walkthrough');
    expect(clipWords('Short enough.', 60)).toBe('Short enough.');
    expect(DESIGN_SYSTEM).toMatch(/a footer \(one short line, at most 60 characters\)/);
  });

  it('says beside a picture what the check still found, and what to do', () => {
    expect(W.post.pictureFlagged(['Faint text shows through. ', 'Six fingers'])).toBe(
      'The picture check still found: Faint text shows through; Six fingers. Press Make it again for a new one, or look closely before you OK it.',
    );
  });
});

describe('putting posts up (part 9)', () => {
  it('goes to the profile, the Page or both on Facebook, and the feed elsewhere', () => {
    expect(placesFor('facebook', ['page', 'profile'])).toEqual(['profile', 'page']);
    expect(placesFor('facebook', [])).toEqual(['profile']);
    expect(placesFor('linkedin', ['profile'])).toEqual(['feed']);
    expect(placesFor('instagram', [])).toEqual(['feed']);
  });

  it('never puts it up again where it went up already', () => {
    expect(placesLeft('facebook', ['profile', 'page'], [{ place: 'profile' }])).toEqual(['page']);
    expect(placesLeft('linkedin', [], [{ place: 'feed' }])).toEqual([]);
  });

  it('adds the hashtags after a blank line, and keeps within what the network takes', () => {
    expect(postText('facebook', '  Three ways to save time. ', ['crm', '#automation'])).toBe(
      'Three ways to save time.\n\n#crm #automation',
    );
    expect(postText('linkedin', 'Words only', [])).toBe('Words only');
    // Instagram takes 5 hashtags, counting any in the words: a caption with more goes up without its words.
    const ten = Array.from({ length: 10 }, (_, i) => `tag${i + 1}`);
    expect(postText('instagram', 'Save this.', ten)).toBe(
      'Save this.\n\n#tag1 #tag2 #tag3 #tag4 #tag5',
    );
    expect(postText('instagram', 'Save this #crm #leads.', ten)).toBe(
      'Save this #crm #leads.\n\n#tag1 #tag2 #tag3',
    );
    expect(postText('facebook', 'Words', ten).match(/#/g)).toHaveLength(10);
    const long = postText('linkedin', 'x'.repeat(3_500), ['tag']);
    expect(long.length).toBeLessThanOrEqual(POSTING.textMost.linkedin);
    expect(long.endsWith('…\n\n#tag')).toBe(true);
  });

  it('puts a blank line between paragraphs written a line apart (the owner, 15 Nov)', () => {
    // The Page post that went up as a wall of lines: one line break between paragraphs, and no blank line anywhere.
    const tight = 'Ever put off a call?\nMost owners do. \nHere’s the truth.';
    expect(postText('facebook', tight, ['crm'])).toBe(
      'Ever put off a call?\n\nMost owners do.\n\nHere’s the truth.\n\n#crm',
    );
    expect(withParagraphs('linkedin', tight)).toBe(
      'Ever put off a call?\n\nMost owners do.\n\nHere’s the truth.',
    );
    // Words spaced already keep short lines stacked on purpose.
    const stacked = 'So many buttons.\nSo many settings.\n\nHere’s the fix.';
    expect(withParagraphs('instagram', stacked)).toBe(stacked);
    expect(withParagraphs('facebook', 'One line')).toBe('One line');
    // Threads and X keep theirs: every character counts.
    expect(withParagraphs('x', tight)).toBe(tight);
    // What the AI writes is kept spaced, so the Calendar shows it the way it goes up.
    expect(checkedPost(answer({ words: tight }), 'facebook')!.words).toBe(
      'Ever put off a call?\n\nMost owners do.\n\nHere’s the truth.',
    );
    expect(WRITE_SYSTEM).toContain('blank line between paragraphs');
  });

  it('redoes posts that went up or didn’t, one at a time on each network (the owner, 15 Nov)', () => {
    expect(canRedo({ state: 'failed', network: 'facebook' })).toBe(true);
    expect(canRedo({ state: 'posted', network: 'instagram' })).toBe(true);
    for (const state of ['draft', 'ready', 'posting', 'skipped'] as const)
      expect(canRedo({ state, network: 'instagram' })).toBe(false);
    expect(canRedo({ state: 'failed', network: 'tiktok' })).toBe(false);
    const gap = 30 * 60_000;
    expect(POSTING.redoEveryMs).toBe(gap);
    expect(redoTimes(['instagram', 'facebook', 'instagram', 'instagram', 'facebook'], NOW)).toEqual(
      [NOW, NOW, NOW + gap, NOW + 2 * gap, NOW + gap],
    );
    expect(redoTimes([], NOW)).toEqual([]);
    expect(W.calendar.redoPosted(['Instagram', 'Facebook'])).toMatch(
      /Delete the old ones on Instagram and Facebook yourself/,
    );
    expect(W.calendar.redone(1, 0)).toBe(
      'It goes up again in a minute or two, from the computer that posts.',
    );
    expect(W.calendar.redone(4, 1)).toBe(
      '4 posts go up again from the computer that posts: the first in a minute or two, then one every 30 minutes on each network. 1 post couldn’t be redone. Open it to see what it needs.',
    );
    expect(W.calendar.redone(0, 2)).toBe(
      '2 posts couldn’t be redone. Open them to see what they need.',
    );
  });

  it('posts on Facebook and LinkedIn (part 9), Instagram (part 10), and Threads and X (decision 41)', () => {
    expect(POSTING.networks).toEqual(['facebook', 'linkedin', 'instagram', 'threads', 'x']);
  });

  it('says whose computer puts the OK’d posts up, and warns when it’s quiet or there’s none', () => {
    const name = (n: string) => n.toUpperCase();
    const base = { ready: 2, postsOn: ['facebook', 'linkedin'], posts: [] };
    expect(postingLines({ ...base, poster: null }, name).map((l) => l.warn)).toEqual([false, true]);
    const fresh = postingLines(
      {
        ...base,
        poster: { name: 'Sam', mine: false, seenAt: new Date(NOW - 60_000).toISOString() },
      },
      name,
      NOW,
    );
    expect(fresh).toHaveLength(2);
    expect(fresh[1]!.text).toMatch(/Sam’s computer/);
    const quiet = postingLines(
      {
        ...base,
        poster: { name: null, mine: true, seenAt: new Date(NOW - 3_600_000).toISOString() },
      },
      name,
      NOW,
    );
    expect(quiet.at(-1)!.warn).toBe(true);
    expect(quiet.at(-1)!.text).toMatch(/1 hour ago/);
    const later = postingLines(
      {
        ready: 0,
        poster: null,
        postsOn: ['facebook'],
        posts: [{ network: 'instagram', state: 'draft' }],
      },
      name,
      NOW,
    );
    expect(later).toEqual([
      { text: expect.stringMatching(/INSTAGRAM comes in a later update/), warn: false },
    ]);
  });
});

describe('the Calendar’s days and times, as the web and the phone both show them', () => {
  const now = Date.parse('2026-11-10T15:00:00.000Z');

  it('shows a clock, a time in the business’s zone, and picks the time back out', () => {
    expect(clockShown('09:00')).toBe('9:00 AM');
    expect(clockShown('00:30')).toBe('12:30 AM');
    expect(clockShown('17:45')).toBe('5:45 PM');
    expect(timeShown('2026-11-12T15:00:00.000Z', 'America/Chicago')).toBe('9:00 AM');
    expect(timeShown('2026-11-12T15:00:00.000Z', 'America/Chicago', true)).toBe(
      'Thu, Nov 12, 9:00 AM',
    );
    expect(clockOf('2026-11-12T15:00:00.000Z', 'America/Chicago')).toBe('09:00');
    expect(clockOf('2026-11-12T05:30:00.000Z', 'America/Chicago')).toBe('23:30');
  });

  it('names today and tomorrow, and other days by their weekday', () => {
    expect(dayShown('2026-11-10', '2026-11-10')).toBe('Today');
    expect(dayShown('2026-11-11', '2026-11-10')).toBe('Tomorrow');
    expect(dayShown('2026-11-13', '2026-11-10')).toBe('Friday, November 13');
  });

  it('says when it filled and fills again, or how to start', () => {
    expect(daysUntil('2026-11-16T15:00:00.000Z', now)).toBe('in 6 days');
    expect(daysUntil('2026-11-11T09:00:00.000Z', now)).toBe('tomorrow');
    expect(daysUntil('2026-11-10T09:00:00.000Z', now)).toBe('today');
    expect(filledLine({ filledAt: null, nextFillAt: null }, now)).toMatch(/Fill the calendar/);
    expect(
      filledLine(
        { filledAt: '2026-11-10T13:00:00.000Z', nextFillAt: '2026-11-16T15:00:00.000Z' },
        now,
      ),
    ).toMatch(/in 6 days/);
    // Filling on its own turned off (the owner, 11 Nov).
    expect(
      filledLine({ filledAt: '2026-11-10T13:00:00.000Z', nextFillAt: null, autoFill: false }, now),
    ).toMatch(/^Filled .* filling on its own is off/);
    expect(filledLine({ filledAt: null, nextFillAt: null, autoFill: false }, now)).toMatch(
      /^Filling on its own is off/,
    );
  });

  it('puts the plan in one line', () => {
    const name = (n: string) => n.charAt(0).toUpperCase() + n.slice(1);
    // An older API's plan, with one time.
    expect(
      planShown(
        { instagram: { perWeek: 3, time: '09:00' }, linkedin: { perWeek: 2, time: '08:00' } },
        ['instagram', 'facebook', 'linkedin'],
        name,
      ),
    ).toMatch(/^Your plan: Instagram.*3.*9:00 AM · Linkedin.*2.*8:00 AM\. /);
    const plan = planOf({
      instagram: { mode: 'ai', perWeek: 10, perDay: 2 },
      facebook: { mode: 'mine', week: [[], ['09:00', '17:00'], [], ['09:00'], [], [], []] },
      linkedin: { mode: 'ai', perWeek: 0 },
    });
    expect(planShown(plan, ['instagram', 'facebook', 'linkedin'], name)).toBe(
      'Your plan: Instagram: 10 posts a week, up to 2 a day, at the times the AI picks · Facebook: 3 posts a week at your times · Linkedin: off. Change the plan in Settings.',
    );
  });
});

describe('Threads and X (decision 41)', () => {
  const ready: ReadyCheck = {
    network: 'x',
    format: 'text',
    words: 'Three ways to save time this week.',
    slides: [],
    fileIds: [],
    videos: 0,
    postAt: '2026-11-11T15:00:00Z',
    facebookWhere: [],
  };

  it('takes 280 characters on X and 500 on Threads, with a tag or two', () => {
    expect(POSTING.textMost.x).toBe(280);
    expect(POSTING.textMost.threads).toBe(500);
    expect(SHORT_POSTS.tagsMost).toEqual({ threads: 1, x: 2 });
    expect(SHORT_POSTS.suggestedPerWeek).toBe(5);
    const long = postText('x', 'y'.repeat(400), ['crm']);
    expect(long.length).toBeLessThanOrEqual(280);
    expect(long.endsWith('…\n\n#crm')).toBe(true);
  });

  it('never makes a carousel there: a picture instead', () => {
    expect(formatFor('x', 'carousel')).toBe('photo');
    expect(formatFor('threads', 'carousel')).toBe('photo');
    expect(formatFor('instagram', 'carousel')).toBe('carousel');
    expect(formatFor('x', 'text')).toBe('text');
  });

  it('keeps a chain of up to 4 more posts, each within what the network takes, and none elsewhere', () => {
    const chain = chainFor('x', [' One ', '', 'z'.repeat(300), 'Three', 'Four', 'Five']);
    expect(chain).toHaveLength(SHORT_POSTS.chainMost);
    expect(chain[0]).toBe('One');
    expect(chain[1]!.length).toBeLessThanOrEqual(280);
    expect(chainFor('threads', ['More'])).toEqual(['More']);
    expect(chainFor('linkedin', ['More'])).toEqual([]);
  });

  it('won’t OK words and tags, or a post in the chain, longer than the network takes', () => {
    expect(stillNeeds(ready)).toBeNull();
    expect(stillNeeds({ ...ready, words: 'w'.repeat(275), hashtags: ['crm'] })).toMatch(
      /run past the 280 characters X takes/,
    );
    expect(stillNeeds({ ...ready, words: 'w'.repeat(270), hashtags: ['crm'] })).toBeNull();
    expect(stillNeeds({ ...ready, network: 'threads', chain: ['ok', 't'.repeat(501)] })).toMatch(
      /Post 3 in its chain runs past the 500 characters Threads takes/,
    );
    // Elsewhere the words are cut to fit when posted, as before.
    expect(stillNeeds({ ...ready, network: 'linkedin', words: 'w'.repeat(4_000) })).toBeNull();
  });
});
