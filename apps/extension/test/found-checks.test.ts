/**
 * Checking the people found by topic (src/jobs/found-checks.ts; docs/outreach.md, decision 92): HandsFreeOS says who's
 * next and how many today has room for, each one's page is read by the network's own reader, and the lines go for the
 * AI's found check, each cut to what HandsFreeOS takes; someone the network didn't show goes as missing, someone whose
 * look HandsFreeOS turns away is passed over, a warning stops the day, and the person is told why when nobody waits.
 * On made-up people.
 */
import { CheckLookInput } from '@hfos/core/addons/outreach/checks';
import { LOOKUP_LINE_MOST, LOOKUP_LINES } from '@hfos/core/addons/outreach/today';
import { describe, expect, it, vi } from 'vitest';
import type { HfosAsk } from '../src/hfos/messages';
import type { ReadThem, Who } from '../src/jobs/checks';
import type { Hfos, Job, JobTab } from '../src/jobs/job';

// A person's pace between people, skipped.
const paused: number[] = [];
vi.mock('../src/jobs/job', async (original) => ({
  ...(await original<object>()),
  pause: (ms: number) => {
    paused.push(ms);
    return Promise.resolve();
  },
}));

const { checkFound, FOUND_DAY_MOST } = await import('../src/jobs/found-checks');
const { profileLines } = await import('../src/jobs/follows/read');

const BUSINESS = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
const IG = 'https://www.instagram.com';

let n = 0;
const person = (name: string, url: string) => ({
  profileId: `d0d0d0d0-0000-4000-8000-${String(++n).padStart(12, '0')}`,
  name,
  url,
  how: 'liked' as const,
  words: 'sourdough',
  postUrl: `${IG}/p/C0ffee12345/`,
});

const KIM = person('Kim Baker', `${IG}/kim_bakes/`);
const LEO = person('Leo Park', `${IG}/leo.parks/`);
const ANA = person('Ana Moss', `${IG}/ana_moss_cakes/`);

/** HandsFreeOS: who's next, and each look taken. */
function hfosWith(next: { people: unknown[]; today?: number; perDay?: number }, sent: HfosAsk[]) {
  return (async (ask: HfosAsk) => {
    sent.push(ask);
    if (ask.type === 'hfos-finds-next')
      return { ok: true, value: { today: 0, perDay: 30, ...next } };
    if (ask.type === 'hfos-check-look')
      return { ok: true, value: { profileId: ask.input.profileId, fit: 'waiting' } };
    throw new Error(`Not expected: ${ask.type}`);
  }) as unknown as Hfos;
}

function jobWith(hfos: Hfos, stopAfter = Infinity): Job {
  let asked = 0;
  return {
    tab: {} as JobTab,
    hfos,
    businessId: BUSINESS,
    stopped: () => asked++ >= stopAfter,
    progress: () => undefined,
    warn: async () => undefined,
  };
}

/** A network's reader: lines for each, missing for whom it didn't show, a warning's end where one stops the day. */
const reader =
  (read: Record<string, ReadThem | Error>) =>
  async (_job: Job, who: Who): Promise<ReadThem> => {
    const got = read[who.url];
    if (!got) throw new Error(`Not expected: ${who.url}`);
    if (got instanceof Error) throw got;
    return got;
  };

const lines = (name: string): ReadThem => ({
  lines: [`${name}`, 'Home baker in Springfield'],
  missing: false,
  followers: null,
});

const looks = (sent: HfosAsk[]) =>
  sent
    .filter((a): a is Extract<HfosAsk, { type: 'hfos-check-look' }> => a.type === 'hfos-check-look')
    .map((a) => a.input);

describe('checking the people found by topic', () => {
  it('asks for up to the most a business may set a day, which HandsFreeOS cuts to the day’s room', () => {
    expect(FOUND_DAY_MOST).toBe(100);
  });

  it('asks again past one ask’s 40 for the rest of the day’s room, till an ask comes back short (decision 116)', async () => {
    paused.length = 0;
    const sent: HfosAsk[] = [];
    const forty = Array.from({ length: 40 }, (_, i) => person(`Person ${i}`, `${IG}/p${i}/`));
    const two = [KIM, LEO];
    let asks = 0;
    const hfos = (async (ask: HfosAsk) => {
      sent.push(ask);
      if (ask.type === 'hfos-finds-next')
        return {
          ok: true,
          value: { today: 0, perDay: 60, people: asks++ === 0 ? forty : two },
        };
      return { ok: true, value: { profileId: 'x', fit: 'waiting' } };
    }) as unknown as Hfos;
    const read = async (): Promise<ReadThem> => lines('Someone');
    const end = await checkFound(jobWith(hfos), { platform: 'alignable', read });
    expect(
      sent
        .filter((a) => a.type === 'hfos-finds-next')
        .map((a) => (a.input as { most: number }).most),
    ).toEqual([40, 40]);
    expect(looks(sent)).toHaveLength(42);
    expect(paused).toHaveLength(41);
    expect(end.line).toBe(
      'Done. Checked 42 people found by topic for the AI. The good fits come onto Today once it has read them.',
    );
  });

  // Decision 184 (20 Nov 2026): LinkedIn showed its security check 2 minutes after 42 profiles read 15 to 30 seconds apart.
  it('goes a minute or two apart on LinkedIn, a few at a time, and says more come later while today has room', async () => {
    paused.length = 0;
    const sent: HfosAsk[] = [];
    const LI = 'https://www.linkedin.com';
    const ten = Array.from({ length: 10 }, (_, i) => person(`Person ${i}`, `${LI}/in/p-${i}/`));
    const read = async (): Promise<ReadThem> => lines('Someone');
    const end = await checkFound(
      jobWith(hfosWith({ people: ten, today: 0, perDay: 30 }, sent)),
      { platform: 'linkedin', read },
      10,
    );
    expect(
      sent
        .filter((a) => a.type === 'hfos-finds-next')
        .map((a) => (a.input as { most: number }).most),
    ).toEqual([10]);
    expect(looks(sent)).toHaveLength(10);
    expect(paused).toHaveLength(9);
    expect(paused.every((ms) => ms >= 60_000 && ms <= 120_000)).toBe(true);
    expect(end).toMatchObject({ again: true });
    // The day's last few: nothing comes back later.
    const last: HfosAsk[] = [];
    const lastEnd = await checkFound(
      jobWith(hfosWith({ people: ten, today: 20, perDay: 30 }, last)),
      { platform: 'linkedin', read },
      10,
    );
    expect(lastEnd.again).toBeUndefined();
  });

  it('keeps its 15 to 30 seconds and a day’s at once elsewhere', async () => {
    paused.length = 0;
    const read = async (): Promise<ReadThem> => lines('Someone');
    const end = await checkFound(jobWith(hfosWith({ people: [KIM, LEO, ANA] }, [])), {
      platform: 'instagram',
      read,
    });
    expect(paused).toHaveLength(2);
    expect(paused.every((ms) => ms >= 15_000 && ms <= 30_000)).toBe(true);
    expect(end.again).toBeUndefined();
  });

  it('reads each one by the network’s reader and sends the lines for the AI’s found check', async () => {
    paused.length = 0;
    const sent: HfosAsk[] = [];
    const end = await checkFound(jobWith(hfosWith({ people: [KIM, LEO, ANA] }, sent)), {
      platform: 'instagram',
      read: reader({
        [KIM.url]: lines('Kim Baker'),
        [LEO.url]: { lines: [], missing: true, followers: null },
        // The network went elsewhere: tried again in a week, as missing.
        [ANA.url]: new Error('Went elsewhere'),
      }),
    });
    expect(sent[0]).toEqual({
      type: 'hfos-finds-next',
      input: { workspaceId: BUSINESS, platform: 'instagram', most: 40 },
    });
    expect(looks(sent)).toEqual([
      {
        workspaceId: BUSINESS,
        profileId: KIM.profileId,
        lines: ['Kim Baker', 'Home baker in Springfield'],
        missing: false,
      },
      { workspaceId: BUSINESS, profileId: LEO.profileId, lines: [], missing: true },
      { workspaceId: BUSINESS, profileId: ANA.profileId, lines: [], missing: true },
    ]);
    // A person's pace between them, none after the last.
    expect(paused).toHaveLength(2);
    for (const ms of paused) {
      expect(ms).toBeGreaterThanOrEqual(15_000);
      expect(ms).toBeLessThanOrEqual(30_000);
    }
    expect(end).toEqual({
      line: 'Done. Checked 1 person found by topic for the AI. Instagram didn’t show 2 accounts. The good fits come onto Today once it has read them.',
      warned: false,
    });
  });

  it('asks for no more than it was told, and never none', async () => {
    const sent: HfosAsk[] = [];
    await checkFound(
      jobWith(hfosWith({ people: [] }, sent)),
      { platform: 'alignable', read: reader({}) },
      0,
    );
    expect(sent[0]).toMatchObject({ input: { platform: 'alignable', most: 1 } });
  });

  it('stops for the day on a warning, saying what it checked first', async () => {
    const sent: HfosAsk[] = [];
    const end = await checkFound(jobWith(hfosWith({ people: [KIM, LEO, ANA] }, sent)), {
      platform: 'instagram',
      read: reader({
        [KIM.url]: lines('Kim Baker'),
        [LEO.url]: { end: { line: 'Instagram warned you: stopped for today.', warned: true } },
      }),
    });
    expect(looks(sent).map((l) => l.profileId)).toEqual([KIM.profileId]);
    expect(end).toEqual({
      line: 'Instagram warned you: stopped for today. Checked 1 person found by topic for the AI. The good fits come onto Today once it has read them.',
      warned: true,
    });
  });

  it('stops when the person stops it, saying what it checked', async () => {
    const sent: HfosAsk[] = [];
    const end = await checkFound(jobWith(hfosWith({ people: [KIM, LEO] }, sent), 1), {
      platform: 'linkedin',
      read: reader({ [KIM.url]: lines('Kim Baker'), [LEO.url]: lines('Leo Park') }),
    });
    expect(looks(sent)).toHaveLength(1);
    expect(end.line).toBe(
      'Stopped. Checked 1 person found by topic for the AI. The good fits come onto Today once it has read them.',
    );
  });

  it('says why when nobody’s listed: today’s all checked, or nobody waits', async () => {
    const full = await checkFound(jobWith(hfosWith({ people: [], today: 30, perDay: 30 }, [])), {
      platform: 'instagram',
      read: reader({}),
    });
    expect(full).toEqual({
      line: 'That’s today’s 30 people found on Instagram. It carries on tomorrow.',
      warned: false,
    });
    const none = await checkFound(jobWith(hfosWith({ people: [], today: 4, perDay: 30 }, [])), {
      platform: 'alignable',
      read: reader({}),
    });
    expect(none.line).toBe(
      'Nobody found on Alignable waits for a check, or the good fits found wait for their likes first.',
    );
  });
});

// 29 Nov 2026: Threads' found check ended every time on "Some fields need attention", since a post went as 306
// characters and a bio whole, past the 300 a line HandsFreeOS takes. 46 found, 3 looked at, none read by the AI.
describe('a look HandsFreeOS can take', () => {
  const TH = 'https://www.threads.com';
  const post = (text: string) => ({
    url: `${TH}/@kim.bakes/post/C0ffee`,
    author: { username: 'kim.bakes', url: `${TH}/@kim.bakes` },
    name: null,
    text,
    at: null,
    when: null,
    likes: null,
    replies: null,
    liked: null,
    replyingTo: [],
  });

  it('cuts every line of a Threads or X profile to what HandsFreeOS takes', () => {
    const lines = profileLines({
      username: 'kim.bakes',
      url: `${TH}/@kim.bakes`,
      name: 'Kim Baker',
      bio: 'Sourdough every Saturday.\n'.repeat(20),
      links: [`https://kimbakes.example/${'menu/'.repeat(80)}`, '   '],
      followers: 1234,
      following: null,
      followsYou: null,
      posts: [
        post('Fresh loaves are out of the oven and ready for pickup this morning. '.repeat(8)),
        post('Thank you, Springfield!'),
        post('   '),
        post('Open late on Friday.'),
        post('A fourth with words.'),
        post('A fifth, never read.'),
      ],
    });
    expect(lines.every((l) => l.length <= LOOKUP_LINE_MOST)).toBe(true);
    expect(lines.map((l) => l.slice(0, 10))).toEqual([
      'Name: Kim ',
      'Username: ',
      'Bio: Sourd',
      'https://ki',
      'Followers:',
      'Post: Fres',
      'Post: Than',
      'Post: Open',
      'Post: A fo',
    ]);
    expect(lines[2]).not.toContain('\n');
    expect(lines[5]).toHaveLength(LOOKUP_LINE_MOST);
    expect(lines[5]!.endsWith('…')).toBe(true);
    const id = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
    expect(CheckLookInput.safeParse({ workspaceId: id, profileId: id, lines }).success).toBe(true);
  });

  it('cuts what any network’s reader gave before it goes: each line short, none blank or twice, a check’s worth', async () => {
    const sent: HfosAsk[] = [];
    const long = 'Home baker in Springfield, '.repeat(20);
    await checkFound(jobWith(hfosWith({ people: [KIM] }, sent)), {
      platform: 'threads',
      read: reader({
        [KIM.url]: {
          lines: [long, '  ', long, ...Array.from({ length: 40 }, (_, i) => `Line ${i}`)],
          missing: false,
          followers: null,
        },
      }),
    });
    const [look] = looks(sent);
    expect(look!.lines).toHaveLength(LOOKUP_LINES);
    expect(look!.lines![0]).toHaveLength(LOOKUP_LINE_MOST);
    expect(look!.lines![1]).toBe('Line 0');
    expect(CheckLookInput.safeParse(look).success).toBe(true);
  });

  it('passes over someone whose look HandsFreeOS turns away, sent as not shown, and checks the rest', async () => {
    const sent: HfosAsk[] = [];
    const hfos = (async (ask: HfosAsk) => {
      sent.push(ask);
      if (ask.type === 'hfos-finds-next')
        return { ok: true, value: { today: 0, perDay: 30, people: [KIM, LEO, ANA] } };
      if (
        ask.type === 'hfos-check-look' &&
        ask.input.profileId === KIM.profileId &&
        !ask.input.missing
      )
        return {
          ok: false,
          problem: {
            message: 'Some fields need attention. Fix the ones marked and try again.',
            rule: null,
            status: 400,
            recheck: false,
          },
        };
      if (ask.type === 'hfos-check-look' && ask.input.profileId === ANA.profileId)
        return {
          ok: false,
          problem: {
            message: 'That person isn’t kept here anymore. Check your friends again.',
            rule: null,
            status: 404,
            recheck: false,
          },
        };
      return { ok: true, value: { checkId: 'x', verdict: 'waiting' } };
    }) as unknown as Hfos;
    const end = await checkFound(jobWith(hfos), {
      platform: 'threads',
      read: reader({
        [KIM.url]: lines('Kim Baker'),
        [LEO.url]: lines('Leo Park'),
        [ANA.url]: lines('Ana Moss'),
      }),
    });
    expect(looks(sent).map((l) => [l.profileId, l.missing])).toEqual([
      [KIM.profileId, false],
      // Sent again as not shown: tried another week, never first in line each time.
      [KIM.profileId, true],
      [LEO.profileId, false],
      [ANA.profileId, false],
      [ANA.profileId, true],
    ]);
    expect(end).toEqual({
      line: 'Done. Checked 1 person found by topic for the AI. HandsFreeOS couldn’t take 2 people’s pages, so it went on to the next. The good fits come onto Today once it has read them.',
      warned: false,
    });
  });

  it('still ends the job when the sign-in ended or Social Outreach was turned off', async () => {
    for (const problem of [
      { message: 'Your HandsFreeOS sign-in ended.', rule: null, status: 401, recheck: true },
      { message: 'Social Outreach is off.', rule: 'addon_inactive', status: 404, recheck: true },
    ]) {
      const sent: HfosAsk[] = [];
      const hfos = (async (ask: HfosAsk) => {
        sent.push(ask);
        if (ask.type === 'hfos-finds-next')
          return { ok: true, value: { today: 0, perDay: 30, people: [KIM, LEO] } };
        return { ok: false, problem };
      }) as unknown as Hfos;
      await expect(
        checkFound(jobWith(hfos), {
          platform: 'threads',
          read: reader({ [KIM.url]: lines('Kim Baker'), [LEO.url]: lines('Leo Park') }),
        }),
      ).rejects.toThrow(problem.message);
      expect(looks(sent)).toHaveLength(1);
    }
  });
});
