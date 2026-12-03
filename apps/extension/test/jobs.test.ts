/**
 * The jobs the extension does on Facebook for the person, by a button in the panel or once a day on its own
 * (src/jobs/, src/auto/daily.ts; docs/outreach.md decision 32): what each opens, scrolls and saves, on made-up 2026
 * pages, and that any warning from Facebook stops it.
 */
import { describe, expect, it, vi } from 'vitest';
import { DAILY_JOBS, freshState, nextDaily } from '../src/auto/plan';
import { readPage } from '../src/networks/facebook/page';
import type { ChatSummary } from '../src/networks/facebook/types';
import type { HfosAsk } from '../src/hfos/messages';
import type { ChatMemory } from '../src/jobs/chats';
import type { Hfos, Job, JobTab } from '../src/jobs/job';
import type { BrowseAsk } from '../src/messages';
import { load } from './load';

// A person's pace is minutes; here, none.
vi.mock('../src/jobs/job', async (original) => ({
  ...(await original<object>()),
  pause: () => Promise.resolve(),
}));

const { readChats } = await import('../src/jobs/chats');
const { checkRequests, saveMembers, ADMIN_SCROLLS, FRIEND_REQUESTS, MEMBER_SCROLLS } =
  await import('../src/jobs/people');
const { findPosts, groupsToWork, newestUrl, recentPostSearch, watchPosts } =
  await import('../src/jobs/posts');
const { postSender } = await import('../src/auto/daily');
const { runDaily, watchKeywords } = await import('../src/auto/daily');

const FB = 'https://www.facebook.com';
const BUSINESS = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';

/** A tab that opens made-up pages by address, and scrolls as told: each scroll's answer in turn, then no more. */
function fakeTab(
  pages: (url: string) => string,
  scrolls: Partial<Record<BrowseAsk['type'], boolean[]>> = {},
) {
  let at = '';
  const opened: string[] = [];
  const asked: string[] = [];
  // Each page is made once: reading doesn't change it, and a list read to its end reads it 20 times or more.
  const made = new Map<string, Document>();
  const page = (name: string) => {
    const key = `${name} ${at}`;
    if (!made.has(key)) made.set(key, load(name, at));
    return made.get(key)!;
  };
  const tab = {
    async open(url: string) {
      at = url;
      opened.push(url);
    },
    async ask(message: { readonly type: string }) {
      asked.push(message.type);
      if (message.type === 'hfos-read') return { ok: true, result: readPage(page(pages(at)), at) };
      return { ok: scrolls[message.type as BrowseAsk['type']]?.shift() ?? false };
    },
  } as unknown as JobTab;
  return { tab, opened, asked, goTo: (url: string) => (at = url) };
}

/** HandsFreeOS, answering as a save would, and keeping what it was sent: Facebook's post search goes with `words`. */
function fakeHfos(groups: unknown[] = [], words: string[] = []) {
  const sent: HfosAsk[] = [];
  const hfos = (async (ask: HfosAsk) => {
    sent.push(ask);
    switch (ask.type) {
      case 'hfos-save-friends':
        return {
          ok: true,
          value: { saved: ask.input.people.length, added: ask.input.people.length, changed: 0 },
        };
      case 'hfos-save-group':
        return { ok: true, value: { people: ask.input.people?.length ?? 0, runsGroup: 0 } };
      case 'hfos-collect-chats':
        return { ok: true, value: { saved: 1, waiting: 1 } };
      case 'hfos-save-posts':
        return {
          ok: true,
          value: { posts: ask.input.posts.map(() => ({})), checking: ask.input.posts.length },
        };
      case 'hfos-groups':
        return { ok: true, value: { groups: ask.input.view === 'work' ? groups : [] } };
      case 'hfos-post-words':
        return { ok: true, value: { words, tags: [], places: [] } };
      default:
        throw new Error(`Not expected: ${ask.type}`);
    }
  }) as unknown as Hfos;
  return { hfos, sent };
}

function jobWith(tab: JobTab, hfos: Hfos, stopped = () => false) {
  const warned: string[][] = [];
  const lines: string[] = [];
  const job: Job = {
    tab,
    hfos,
    businessId: BUSINESS,
    stopped,
    progress: (line) => lines.push(line),
    warn: async (words) => void warned.push([...words]),
  };
  return { job, warned, lines };
}

const group = (id: string, more: Record<string, unknown> = {}) => ({
  groupId: '1a2b3c4d-5e6f-4a1b-8c2d-3e4f5a6b7c8d',
  name: `Group ${id}`,
  url: `${FB}/groups/${id}/`,
  joined: true,
  people: 0,
  adminsRead: false,
  replies: 0,
  demos: 0,
  ...more,
});

describe('the once-a-day jobs, in order', () => {
  it('checks requests, tidies, then groups, joins, members, posts, likes in groups, chats, events, followers, friends and partners, each once a day', () => {
    expect(DAILY_JOBS).toEqual([
      'requests',
      'tidy',
      'occasions',
      'group_checks',
      'join',
      'members',
      'posts',
      'active',
      'chats',
      'events',
      'followers',
      'checks',
      'partners',
      'helpful',
      'comment_research',
      'profile',
    ]);
    const fresh = freshState('2026-10-10');
    expect(nextDaily(fresh)).toBe('requests');
    expect(nextDaily({ daily: { requests: 'Saved 2.' } })).toBe('tidy');
    // Then today's birthdays (0.100.0, decision 108).
    expect(nextDaily({ daily: { requests: 'Saved 2.', tidy: 'Nothing to tidy up today.' } })).toBe(
      'occasions',
    );
    expect(
      nextDaily({
        daily: { requests: 'Saved 2.', tidy: 'Nothing to tidy up today.', occasions: '' },
      }),
    ).toBe('group_checks');
    expect(
      nextDaily({
        daily: {
          requests: '',
          tidy: '',
          occasions: '',
          group_checks: '',
          join: '',
          members: 'Saved 9.',
        },
      }),
    ).toBe('posts');
    // A state kept by 0.21 hasn't done the groups' jobs yet today: they come next.
    expect(
      nextDaily({
        daily: { requests: '', tidy: '', occasions: '', members: '', posts: '', chats: '' },
      }),
    ).toBe('group_checks');
    // A state kept before tidying on its own (0.97) tidies next, after the requests.
    expect(
      nextDaily({ daily: { requests: '', group_checks: '', join: '', members: '', posts: '' } }),
    ).toBe('tidy');
    expect(
      nextDaily({
        daily: {
          requests: '',
          tidy: '',
          occasions: '',
          group_checks: '',
          join: '',
          members: '',
          posts: '',
          active: '',
          chats: '',
          events: '',
          followers: '',
          checks: '',
          partners: '',
          helpful: '',
        },
      }),
    ).toBe('comment_research');
    // HandsFreeOS's own comment research (decision 172), then the profile: for anyone who didn't start one, the runner
    // marks the research done before its turn.
    expect(
      nextDaily({
        daily: {
          requests: '',
          tidy: '',
          occasions: '',
          group_checks: '',
          join: '',
          members: '',
          posts: '',
          active: '',
          chats: '',
          events: '',
          followers: '',
          checks: '',
          partners: '',
          helpful: '',
          comment_research: '',
        },
      }),
    ).toBe('profile');
    expect(
      nextDaily({
        daily: {
          requests: '',
          tidy: '',
          occasions: '',
          group_checks: '',
          join: '',
          members: '',
          posts: '',
          active: '',
          chats: '',
          events: '',
          followers: '',
          checks: '',
          partners: '',
          helpful: '',
          comment_research: '',
          profile: '',
        },
      }),
    ).toBeNull();
    // A state kept before partners (0.63) reads them next, after the checks.
    expect(
      nextDaily({
        daily: {
          requests: '',
          tidy: '',
          occasions: '',
          group_checks: '',
          join: '',
          members: '',
          posts: '',
          active: '',
          chats: '',
          events: '',
          followers: '',
          checks: '',
          helpful: '',
        },
      }),
    ).toBe('partners');
    // A state kept before the followers (0.105.0, decision 113) reads them next, before the checks.
    expect(
      nextDaily({
        daily: {
          requests: '',
          tidy: '',
          occasions: '',
          group_checks: '',
          join: '',
          members: '',
          posts: '',
          active: '',
          chats: '',
          events: '',
          checks: '',
          partners: '',
          helpful: '',
          profile: '',
        },
      }),
    ).toBe('followers');
    // A state kept before staying active in the groups (0.106.0, decision 114) does it next, after finding posts.
    expect(
      nextDaily({
        daily: {
          requests: '',
          tidy: '',
          occasions: '',
          group_checks: '',
          join: '',
          members: '',
          posts: '',
          chats: '',
          events: '',
          followers: '',
          checks: '',
          partners: '',
          helpful: '',
          profile: '',
        },
      }),
    ).toBe('active');
    // A state kept before the events near the person (0.150.0, decision 188) reads them next, before the followers.
    expect(
      nextDaily({
        daily: {
          requests: '',
          tidy: '',
          occasions: '',
          group_checks: '',
          join: '',
          members: '',
          posts: '',
          active: '',
          chats: '',
          followers: '',
          checks: '',
          partners: '',
          helpful: '',
          comment_research: '',
          profile: '',
        },
      }),
    ).toBe('events');
    // A state kept by 0.11 has none: it starts from the first.
    expect(nextDaily({})).toBe('requests');
  });
});

describe('checking friend requests', () => {
  it('loads the list a screen at a time and saves the requests they’ve got', async () => {
    const { tab, opened, asked } = fakeTab(() => 'friend-requests-2026.html', {
      'hfos-scroll-list': [true],
    });
    const { hfos, sent } = fakeHfos();
    const { job } = jobWith(tab, hfos);
    const end = await checkRequests(job);
    expect(opened).toEqual([FRIEND_REQUESTS]);
    expect(asked.filter((a) => a === 'hfos-scroll-list')).toHaveLength(2);
    const saves = sent.filter((a) => a.type === 'hfos-save-friends');
    expect(saves).toHaveLength(1);
    expect(saves[0]).toMatchObject({ input: { list: 'requests', workspaceId: BUSINESS } });
    // Each once, however many screens showed them; one answered already is left out.
    expect(
      (saves[0] as Extract<HfosAsk, { type: 'hfos-save-friends' }>).input.people.map((p) => p.name),
    ).toEqual(['Avery Lane', 'Quinn Harper', 'Rowan Blake']);
    expect(end).toEqual({ line: 'Saved 3 friend requests, 3 new.', warned: false, whole: true });
  });

  it('stops on a warning from Facebook, noting it, and saves nothing', async () => {
    const { tab } = fakeTab(() => 'warning.html');
    const { hfos, sent } = fakeHfos();
    const { job, warned } = jobWith(tab, hfos);
    const end = await checkRequests(job);
    expect(end.warned).toBe(true);
    expect(end.line).toContain('You’re Temporarily Blocked');
    expect(warned[0]).toContain('You’re Temporarily Blocked');
    expect(sent).toEqual([]);
  });
});

describe('saving group members', () => {
  const members = () => 'group-members-2026.html';

  it('saves a group’s admins first, read to the end, then its members', async () => {
    const { tab, opened } = fakeTab(members);
    const { hfos, sent } = fakeHfos();
    const { job } = jobWith(tab, hfos);
    const end = await saveMembers(job, [group('4455667788')]);
    expect(opened).toEqual([
      `${FB}/groups/4455667788/members/admins`,
      `${FB}/groups/4455667788/members/`,
    ]);
    const saves = sent.filter((a) => a.type === 'hfos-save-group') as Extract<
      HfosAsk,
      { type: 'hfos-save-group' }
    >[];
    expect(saves.map((s) => s.input.adminsPage)).toEqual([true, false]);
    expect(end.line).toBe('Saved 14 people from 1 group. Today suggests the ones who fit.');
  });

  it('leaves a group’s members for another day when its admins don’t load to the end', async () => {
    const { tab, opened } = fakeTab(members, {
      'hfos-scroll-list': Array<boolean>(ADMIN_SCROLLS + 1).fill(true),
    });
    const { hfos, sent } = fakeHfos();
    const { job } = jobWith(tab, hfos);
    await saveMembers(job, [group('4455667788')]);
    expect(opened).toEqual([`${FB}/groups/4455667788/members/admins`]);
    expect(sent).toEqual([]);
  });

  it('carries on further down a member list than the last read got, and notes where it got to', async () => {
    // Decision 148: it scrolls past the screens already read, saving nobody from them, then reads its own.
    const { tab, opened, asked } = fakeTab(members, {
      'hfos-scroll-list': Array<boolean>(3 + MEMBER_SCROLLS).fill(true),
    });
    const { hfos, sent } = fakeHfos();
    const { job } = jobWith(tab, hfos);
    const end = await saveMembers(job, [
      group('4455667788', { adminsRead: true, membersDepth: 3 }),
    ]);
    expect(opened).toEqual([`${FB}/groups/4455667788/members/`]);
    // The screens it read before, plus its own ten.
    expect(asked.filter((a) => a === 'hfos-scroll-list')).toHaveLength(3 + MEMBER_SCROLLS);
    const saves = sent.filter((a) => a.type === 'hfos-save-group') as Extract<
      HfosAsk,
      { type: 'hfos-save-group' }
    >[];
    expect(saves.at(-1)!.input.readTo).toBe(3 + MEMBER_SCROLLS);
    expect(end.line).toContain('carrying on further down one list');
  });

  it('starts a member list at the top again once it runs out', async () => {
    const { tab } = fakeTab(members, {
      'hfos-scroll-list': Array<boolean>(2).fill(true),
    });
    const { hfos, sent } = fakeHfos();
    const { job } = jobWith(tab, hfos);
    await saveMembers(job, [group('4455667788', { adminsRead: true, membersDepth: 5 })]);
    const saves = sent.filter((a) => a.type === 'hfos-save-group') as Extract<
      HfosAsk,
      { type: 'hfos-save-group' }
    >[];
    expect(saves.at(-1)!.input.readTo).toBe(0);
  });

  it('goes to the groups with the fewest saved first, a few a day, and only members once admins are read', async () => {
    const { tab, opened } = fakeTab(members);
    const { hfos } = fakeHfos();
    const { job } = jobWith(tab, hfos);
    await saveMembers(job, [
      group('111', { people: 90, adminsRead: true }),
      group('222', { people: 5, adminsRead: true }),
      group('333', { people: 400, adminsRead: true }),
      group('444', { people: 20, adminsRead: true }),
    ]);
    expect(opened).toEqual([
      `${FB}/groups/222/members/`,
      `${FB}/groups/444/members/`,
      `${FB}/groups/111/members/`,
    ]);
  });
});

describe('which groups it works', () => {
  it('works the groups whose people wrote back and booked demos most, and tries others too', async () => {
    const work = [
      group('fresh1'),
      group('replied', { replies: 3 }),
      group('fresh2'),
      group('booked', { replies: 1, demos: 1 }),
      group('notin', { joined: false, demos: 4 }),
    ];
    const maybe = [group('maybebooked', { demos: 2 }), group('maybefresh')];
    const hfos = (async (ask: HfosAsk) => ({
      ok: true,
      value: { groups: ask.type === 'hfos-groups' && ask.input.view === 'maybe' ? maybe : work },
    })) as unknown as Hfos;
    const { job } = jobWith(fakeTab(() => 'group-feed.html').tab, hfos);
    const picked = await groupsToWork(job, 5);
    expect(typeof picked === 'string' ? picked : picked.map((g) => g.name)).toEqual([
      'Group maybebooked',
      'Group booked',
      'Group replied',
      'Group fresh1',
      'Group fresh2',
    ]);
  });
});

describe('finding posts', () => {
  it('reads each group’s feed a screen at a time, till it ends', async () => {
    const { tab, opened, asked } = fakeTab(() => 'group-feed.html', {
      'hfos-scroll-feed': [true, false, true],
    });
    const { hfos } = fakeHfos();
    const { job } = jobWith(tab, hfos);
    const screens: number[] = [];
    const end = await findPosts(
      job,
      [group('texascontractors'), group('austinsmallbiz')],
      async (page) => {
        screens.push(page.posts?.length ?? 0);
        return 1;
      },
    );
    expect(opened).toEqual([`${FB}/groups/texascontractors/`, `${FB}/groups/austinsmallbiz/`]);
    expect(screens).toEqual([2, 2, 2, 2]);
    expect(asked.filter((a) => a === 'hfos-scroll-feed')).toHaveLength(4);
    expect(end.line).toBe(
      'Looked through 2 groups: 4 posts sent for the AI to check. The good ones go on your list for today.',
    );
  });

  it('sends each post once a day when it runs on its own', async () => {
    const { tab } = fakeTab(() => 'group-feed.html', { 'hfos-scroll-feed': [true] });
    const { hfos, sent } = fakeHfos([group('texascontractors')]);
    const { job } = jobWith(tab, hfos);
    const end = await runDaily('posts', job);
    const saves = sent.filter((a) => a.type === 'hfos-save-posts') as Extract<
      HfosAsk,
      { type: 'hfos-save-posts' }
    >[];
    expect(saves).toHaveLength(1);
    expect(saves[0]!.input.found).toBe('find');
    expect(end.line).toContain('2 posts sent for the AI to check');
  });

  it('looks at the newest posts at the top of each group, and sends them as found by the look', async () => {
    const { tab, opened, asked } = fakeTab(() => 'group-feed.html', {
      'hfos-scroll-feed': [true, true, true],
    });
    const { hfos, sent } = fakeHfos([group('texascontractors')]);
    const { job } = jobWith(tab, hfos);
    const end = await watchPosts(
      job,
      [group('texascontractors'), group('austinsmallbiz')],
      postSender(job, 'watch'),
    );
    // New posts first, Facebook's own sort; two screens of each, never more.
    expect(opened).toEqual([
      `${FB}/groups/texascontractors/?sorting_setting=CHRONOLOGICAL`,
      `${FB}/groups/austinsmallbiz/?sorting_setting=CHRONOLOGICAL`,
    ]);
    expect(asked.filter((a) => a === 'hfos-scroll-feed')).toHaveLength(2);
    const saves = sent.filter((a) => a.type === 'hfos-save-posts') as Extract<
      HfosAsk,
      { type: 'hfos-save-posts' }
    >[];
    // The made-up groups show the same posts: each is sent once a look.
    expect(saves.map((s) => s.input.found)).toEqual(['watch']);
    expect(end.line).toBe(
      'Looked at the newest posts in 2 groups: 2 posts sent for the AI to check. One asking for what you offer goes to your phone.',
    );
    expect(newestUrl(`${FB}/groups/123/?ref=share`)).toBe(
      `${FB}/groups/123/?ref=share&sorting_setting=CHRONOLOGICAL`,
    );
  });

  it('then searches Facebook’s posts with the day’s phrases, recent ones first, and sends them in no group (decision 141)', async () => {
    const { tab, opened, asked } = fakeTab(
      (url) => (url.includes('/search/posts/') ? 'feed-2026.html' : 'group-feed.html'),
      { 'hfos-scroll-feed': [false], 'hfos-scroll-page': [true, true, false] },
    );
    const { hfos, sent } = fakeHfos([group('texascontractors')], ['missed calls', 'slow season']);
    const { job } = jobWith(tab, hfos);
    const end = await runDaily('posts', job);
    expect(opened).toEqual([
      `${FB}/groups/texascontractors/`,
      recentPostSearch('missed calls'),
      recentPostSearch('slow season'),
    ]);
    expect(recentPostSearch('missed calls')).toMatch(
      /^https:\/\/www\.facebook\.com\/search\/posts\/\?q=missed%20calls&filters=/,
    );
    const words = sent.find((a) => a.type === 'hfos-post-words');
    expect(words).toMatchObject({ workspaceId: BUSINESS, platform: 'facebook' });
    // Three screens of the first, pointing at the times first; the second ends at its second screen.
    expect(asked.filter((a) => a === 'hfos-scroll-page')).toHaveLength(3);
    const saves = sent.filter((a) => a.type === 'hfos-save-posts') as Extract<
      HfosAsk,
      { type: 'hfos-save-posts' }
    >[];
    const searched = saves.filter((s) => s.input.found === 'search');
    expect(searched.length).toBeGreaterThan(0);
    for (const s of searched) expect(s.input).toMatchObject({ group: null, platform: 'facebook' });
    expect(searched[0]!.input.words).toBe('missed calls');
    expect(end.line).toMatch(
      /^Looked through 1 group: .+ The good ones go on your list for today\. Searched Facebook’s posts for 2 phrases: \d+ posts? sent for the AI to check\.$/,
    );
  });

  it('searches Facebook’s posts even with no good group, and searches nothing without phrases', async () => {
    const pages = (url: string) =>
      url.includes('/search/posts/') ? 'feed-2026.html' : 'group-feed.html';
    const none = fakeHfos([], ['missed calls']);
    const searched = await runDaily('posts', jobWith(fakeTab(pages).tab, none.hfos).job);
    expect(searched.line).toMatch(
      /^You’re not in any group marked Work these or Maybe yet\. Searched Facebook’s posts for 1 phrase: /,
    );
    const quiet = fakeTab(pages);
    const nothing = await runDaily('posts', jobWith(quiet.tab, fakeHfos([], []).hfos).job);
    expect(nothing).toEqual({
      line: 'You’re not in any group marked Work these or Maybe yet.',
      warned: false,
    });
    expect(quiet.opened).toEqual([]);
  });

  it('after the hourly look at the groups, searches Facebook’s posts with the hour’s keywords, two screens each (decision 198)', async () => {
    const { tab, opened, asked } = fakeTab(() => 'feed-2026.html', {
      'hfos-scroll-page': [true, true, true, true],
    });
    const { hfos, sent } = fakeHfos([], ['CRM', 'HubSpot']);
    const { job } = jobWith(tab, hfos);
    const groups = { line: 'Looked at the newest posts in 1 group: 0 posts sent.', warned: false };
    const end = await watchKeywords(job, groups);
    // HandsFreeOS is asked for the hour's keywords alone.
    expect(sent.find((a) => a.type === 'hfos-post-words')).toEqual({
      type: 'hfos-post-words',
      workspaceId: BUSINESS,
      platform: 'facebook',
      watch: true,
    });
    expect(opened).toEqual([recentPostSearch('CRM'), recentPostSearch('HubSpot')]);
    // Two screens of each: one scroll a search, never three screens as the day's search reads.
    expect(asked.filter((a) => a === 'hfos-scroll-page')).toHaveLength(2);
    const saves = sent.filter((a) => a.type === 'hfos-save-posts') as Extract<
      HfosAsk,
      { type: 'hfos-save-posts' }
    >[];
    expect(saves[0]!.input).toMatchObject({ found: 'search', words: 'CRM', group: null });
    expect(end.line).toMatch(
      /^Looked at the newest posts in 1 group: 0 posts sent\. Searched Facebook’s posts for 2 keywords: \d+ posts? sent for the AI to check\.$/,
    );
  });

  it('searches nothing on the hourly look without keywords', async () => {
    const quiet = fakeTab(() => 'feed-2026.html');
    const groups = { line: 'Looked at the newest posts in 1 group.', warned: false };
    const end = await watchKeywords(jobWith(quiet.tab, fakeHfos([], []).hfos).job, groups);
    expect(end).toBe(groups);
    expect(quiet.opened).toEqual([]);
  });

  it('says so when they’re in no good group', async () => {
    const { tab } = fakeTab(() => 'group-feed.html');
    const { hfos } = fakeHfos([]);
    const { job } = jobWith(tab, hfos);
    expect(await runDaily('members', job)).toEqual({
      line: 'You’re not in any group marked Work these or Maybe yet.',
      warned: false,
    });
  });
});

describe('reading chats', () => {
  it('opens the chats not read lately, one at a time, and sends each for the AI', async () => {
    const { tab, opened, goTo } = fakeTab(() => 'chat-2026.html');
    goTo(`${FB}/messages/t/100012345678901`);
    const { hfos, sent } = fakeHfos();
    const { job } = jobWith(tab, hfos);
    const remembered: string[] = [];
    const memory: ChatMemory = {
      lately: async (chat: ChatSummary) => chat.name === 'Ben Ortiz',
      remember: async (id) => void remembered.push(id),
    };
    const said: string[] = [];
    const end = await readChats(job, {
      most: 60,
      memory,
      said: (line) => said.push(line),
      again: 'The rest wait for tomorrow.',
    });
    expect(opened).toEqual([`${FB}/messages/t/100009000000002/`]);
    const collected = sent.filter((a) => a.type === 'hfos-collect-chats') as Extract<
      HfosAsk,
      { type: 'hfos-collect-chats' }
    >[];
    expect(collected.map((c) => c.input.chats[0]!.thread.id)).toEqual(['100009000000002']);
    expect(remembered).toEqual(['100009000000002']);
    expect(said).toEqual(['Sent the chat with Dana Reyes for the AI to read.']);
    expect(end).toEqual({
      line: 'Done: 1 chat sent for the AI to read. Chats read in the last day were left as they were.',
      warned: false,
    });
  });

  it('stops when told', async () => {
    const { tab, goTo } = fakeTab(() => 'chat-2026.html');
    goTo(`${FB}/messages/t/100012345678901`);
    const { hfos, sent } = fakeHfos();
    const { job } = jobWith(tab, hfos, () => true);
    const end = await readChats(job, {
      most: 60,
      memory: { lately: async () => false, remember: async () => undefined },
      again: '',
    });
    expect(sent).toEqual([]);
    expect(end.line).toBe('Stopped. 0 chats sent for the AI to read.');
  });
});
