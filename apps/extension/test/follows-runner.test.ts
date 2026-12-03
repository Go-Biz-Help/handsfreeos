/**
 * Threads' and X's runners (src/auto/follows.ts, decision 163), with the extension's storage, HandsFreeOS and the
 * network's tab stood in for, on pages written here by hand in the shape X draws, of made-up accounts. Its tab presses
 * by X's own kit (src/networks/follows/). What it does on its list: the warm-up (the post someone was found by liked
 * first on its own page, or their reply to a good post, found under it and liked on its own page), the follow on their
 * own profile, and a comment posted only once OK'd, only in the post's own box; never a message on X, and on Threads
 * (decision 167) a message drafted from their profile and sent only in their own chat. Every hour: its search,
 * only the posts under 2 days old sent for the AI's check, and the replies to the person's comments from their
 * mentions. Each step is noted as the extension's own, as the network's.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TodayListItem } from '../src/hfos/messages';

const X = 'https://x.com';
const DANA = `${X}/dana_reyes`;
const POST = `${DANA}/status/1111`;
const ME = { userId: 'u-casey', businessId: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d' };
const PROFILE_ID = '1b2c3d4e-5f60-4718-8293-a4b5c6d7e8f9';
const POST_ID = '3c4d5e6f-7081-4293-a4b5-c6d7e8f90a1b';

vi.setConfig({ testTimeout: 30_000 });

const world = vi.hoisted(() => ({
  pages: (_url: string): string | null => null,
  behave: (_doc: Document, _url: string): void => undefined,
  opened: [] as string[],
  noted: [] as { note: unknown; platform: unknown }[],
  asked: [] as { type: string; input?: unknown }[],
  posted: [] as { path: string; body: Record<string, unknown> }[],
  hfos: {} as Record<string, (ask: Record<string, unknown>) => unknown>,
}));

vi.mock('../src/hfos/session', () => {
  class Refused extends Error {
    constructor(readonly problem: { readonly message: string; readonly status?: number | null }) {
      super(problem.message);
    }
  }
  return {
    Refused,
    savingTo: async () => ME,
    answer: async (ask: { type: string; input?: unknown }) => {
      world.asked.push(ask);
      const found = world.hfos[ask.type];
      return { ok: true, value: found ? found(ask as Record<string, unknown>) : {} };
    },
    answerWith: async (_t: string, fn: () => Promise<unknown>) => ({ ok: true, value: await fn() }),
    api: () => ({
      POST: async (path: string, options: { body: Record<string, unknown> }) => {
        world.posted.push({ path, body: options.body });
        return { data: {}, response: { ok: true, status: 200 } };
      },
    }),
    call: async (request: Promise<{ data?: unknown }>) => (await request).data,
  };
});
vi.mock('../src/hfos/follow', () => ({
  SETTINGS_KEY: 'hfos.settings',
  follow: async () => undefined,
  loadSettings: async () => null,
}));
vi.mock('../src/hfos/noting', async (original) => ({
  ...(await original<object>()),
  isNoting: async () => true,
  takeNote: async (note: unknown, platform: unknown) => void world.noted.push({ note, platform }),
  noteNeed: async () => undefined,
}));
vi.mock('../src/hfos/waiting', () => ({
  POPUP_ID: 'hfos-waiting',
  popUp: async () => undefined,
  waitingSoon: () => undefined,
}));
vi.mock('../src/hfos/looked', () => ({ noteWarnings: async () => undefined }));
vi.mock('../src/auto/run', () => ({ tick: async () => undefined }));
vi.mock('../src/jobs/job', async (original) => ({
  ...(await original<object>()),
  pause: () => Promise.resolve(),
}));
// The network's tab: each address opens its page, which its kit reads and presses on as the tab's script does.
vi.mock('../src/tab', async () => {
  const { JSDOM: Dom } = await import('jsdom');
  const { kitOf } = await import('../src/networks');
  return {
    WorkTab: class {
      private doc: Document | null = null;
      private at = '';
      get tabId() {
        return this.doc ? 9 : null;
      }
      async adopt() {}
      async focus() {}
      async loaded() {}
      async keepInFront() {}
      async close() {
        this.doc = null;
      }
      async inFront<T>(work: () => Promise<T>) {
        return work();
      }
      async open(url: string) {
        world.opened.push(url);
        const html = world.pages(url);
        if (html === null) throw new Error(`No page for ${url}`);
        this.at = url;
        this.doc = new Dom(`<!doctype html><html><body>${html}</body></html>`, {
          url,
        }).window.document;
        world.behave(this.doc, url);
        return 9;
      }
      async ask(message: { readonly type: string }) {
        const doc = this.doc;
        if (!doc) return { ok: false, error: 'The tab was closed.' };
        const kit = kitOf(this.at)!;
        if (message.type === 'hfos-read') return { ok: true, result: kit.readPage(doc, this.at) };
        const here = globalThis as { location?: unknown; document?: unknown };
        here.location = new URL(this.at);
        here.document = doc;
        try {
          return (
            (await kit.work!(message)) ?? { ok: false, error: `Not expected: ${message.type}` }
          );
        } finally {
          delete here.location;
          delete here.document;
        }
      }
    },
  };
});

const store = new Map<string, unknown>();
beforeAll(() => {
  vi.stubGlobal('chrome', {
    storage: {
      local: {
        get: async (keys: string | string[]) =>
          Object.fromEntries(
            [keys]
              .flat()
              .filter((k) => store.has(k))
              .map((k) => [k, store.get(k)]),
          ),
        set: async (values: Record<string, unknown>) => {
          for (const [k, v] of Object.entries(values)) store.set(k, JSON.parse(JSON.stringify(v)));
        },
        remove: async (keys: string | string[]) => {
          for (const k of [keys].flat()) store.delete(k);
        },
      },
      onChanged: { addListener: () => undefined },
    },
    runtime: { getManifest: () => ({ version: '0.137.0' }) },
    alarms: { get: async () => undefined, create: async () => undefined, clear: async () => true },
    notifications: { clear: async () => true },
  });
});
afterAll(() => vi.unstubAllGlobals());

const { FOLLOW_RUNNERS, followWorkLeft, nextFollowDaily, nextSearch, searchDue } =
  await import('../src/auto/follows');
const runner = FOLLOW_RUNNERS.x;

// ------------------------------------------------------------------------------------------------- X's pages

const MENU = `<nav><a data-testid="AppTabBar_Profile_Link" href="/casey_owner">Profile</a></nav>`;
const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
const tweet = (
  handle: string,
  id: string,
  text: string,
  { at = hoursAgo(2), liked = false, replying = '' } = {},
) => `<article data-testid="tweet">
  <div data-testid="User-Name"><a href="/${handle}"><span>${handle.replace('_', ' ')}</span></a>
    <a href="/${handle}/status/${id}"><time datetime="${at}">2h</time></a></div>
  ${replying ? `<div>Replying to <a href="/${replying}">@${replying}</a></div>` : ''}
  <div data-testid="tweetText">${text}</div>
  <div role="group"><button data-testid="reply" aria-label="Reply"></button>
    <button data-testid="${liked ? 'unlike' : 'like'}" aria-label="Like"></button></div></article>`;
const column = (inner: string) => `${MENU}<div data-testid="primaryColumn">${inner}</div>`;
const FOLLOW = '<button data-testid="77-follow">Follow</button>';
const FOLLOWING = '<button data-testid="77-unfollow">Following</button>';
const profile = (button: string) =>
  column(`<div><div>${button}</div>
    <div data-testid="UserName"><div><span>Dana Reyes</span></div><div><span>@dana_reyes</span></div></div>
    <div data-testid="UserDescription">Realtor in Austin.</div>
    <div><a href="/dana_reyes/followers"><span>320</span> Followers</a></div></div>
    ${tweet('dana_reyes', '2222', 'Just listed in Hyde Park')}
    ${tweet('dana_reyes', '3333', 'Market update for November')}`);
const BOX = `<div><div data-testid="tweetTextarea_0"><div contenteditable="true" role="textbox"></div></div>
  <button data-testid="tweetButtonInline">Reply</button></div>`;

/** Like buttons say Liked once pressed; Follow says Following; the reply box sends what's typed in it. */
function pressesWork(doc: Document): void {
  for (const like of doc.querySelectorAll('[data-testid="like"]'))
    like.addEventListener('click', () => like.setAttribute('data-testid', 'unlike'));
  const follow = doc.querySelector('[data-testid="77-follow"]');
  follow?.addEventListener('click', () => (follow.outerHTML = FOLLOWING));
  const box = doc.querySelector<HTMLElement>('[contenteditable="true"]');
  if (box) {
    doc.execCommand = (_c: string, _u?: boolean, words?: string) => {
      box.textContent = words ?? '';
      return true;
    };
    doc.querySelector('[data-testid="tweetButtonInline"]')!.addEventListener('click', () => {
      world.asked.push({ type: 'sent-on-x', input: box.textContent });
      box.textContent = '';
    });
  }
}

const item = (more: Partial<TodayListItem>): TodayListItem =>
  ({
    kind: 'warm_up',
    name: 'Dana Reyes',
    profileId: PROFILE_ID,
    profileUrl: DANA,
    chatId: null,
    threadKey: null,
    postId: null,
    postUrl: null,
    posted: null,
    post: null,
    asking: false,
    why: [],
    summary: null,
    nextStep: null,
    playbookName: null,
    demoLink: null,
    videoLink: null,
    personId: null,
    demoBooked: false,
    send: null,
    recent: [],
    ...more,
  }) as TodayListItem;

const noted = () =>
  world.noted.map(({ note, platform }) => {
    const step = (note as { step: { kind: string; auto: boolean; postUrl: string | null } }).step;
    return { kind: step.kind, auto: step.auto, postUrl: step.postUrl, platform };
  });

beforeEach(() => {
  store.clear();
  world.opened.length = 0;
  world.noted.length = 0;
  world.asked.length = 0;
  world.posted.length = 0;
  world.hfos = {};
  world.pages = () => null;
  world.behave = pressesWork;
});

// ------------------------------------------------------------------------------------------------- the list

describe('what it does on X’s list', () => {
  it('warms up and follows on its own, drafts and sends comments, and never a message', () => {
    const send = {
      sendId: 's1',
      state: 'approved' as const,
      text: 'Nice',
      handedOver: false,
      needsYou: null,
    };
    const list = {
      items: [
        item({ kind: 'friend_request' }),
        item({ kind: 'warm_up', name: 'Sam Lee', profileId: 'p-sam' }),
        item({
          kind: 'comment',
          name: 'Avery Lane',
          profileId: 'p-avery',
          postId: POST_ID,
          postUrl: POST,
        }),
        item({
          kind: 'comment',
          name: 'Lee Park',
          profileId: 'p-lee',
          postId: 'p2',
          postUrl: POST,
          send,
        }),
        item({ kind: 'opener', name: 'Jo Day', profileId: 'p-jo' }),
      ],
      auto: ['warm_up', 'friend_request', 'confirm'],
      messages: ['comment', 'opener'],
      sending: 'steps',
    } as never;
    // What's OK'd goes first, as on every network.
    expect(followWorkLeft(list, []).map((w) => [w.do, w.item.kind, w.item.name])).toEqual([
      ['send', 'comment', 'Lee Park'],
      ['step', 'friend_request', 'Dana Reyes'],
      ['step', 'warm_up', 'Sam Lee'],
      ['draft', 'comment', 'Avery Lane'],
    ]);
  });

  it('does its once-a-day jobs in order, and searches every hour', () => {
    expect(nextFollowDaily('x', { daily: {} })).toBe('requests');
    expect(nextFollowDaily('x', { daily: { requests: 'a' } })).toBe('follow_backs');
    expect(nextFollowDaily('x', { daily: { requests: 'a', follow_backs: 'b' } })).toBe('tidy');
    const read = { requests: 'a', follow_backs: 'b', tidy: 'c' };
    // No chats on X: nothing is written in anyone's messages there.
    expect(nextFollowDaily('x', { daily: read })).toBe('post_people');
    expect(nextFollowDaily('x', { daily: { ...read, post_people: 'd' } })).toBe('found_checks');
    // Then HandsFreeOS's own comment research (decision 172), marked done before its turn for anyone who didn't
    // start one, and the profile.
    const found = { ...read, post_people: 'd', found_checks: 'e' };
    expect(nextFollowDaily('x', { daily: found })).toBe('comment_research');
    expect(nextFollowDaily('x', { daily: { ...found, comment_research: 'r' } })).toBe('profile');
    expect(
      nextFollowDaily('x', { daily: { ...found, comment_research: 'r', profile: 'f' } }),
    ).toBeNull();
    // Threads' chats are read after the tidy-up (decision 167).
    expect(nextFollowDaily('threads', { daily: read })).toBe('chats');
    expect(nextFollowDaily('threads', { daily: { ...read, chats: 'g' } })).toBe('post_people');
    const at = Date.parse('2026-11-13T15:00:00Z');
    expect(searchDue({ watchAt: null }, at)).toBe(true);
    expect(searchDue({ watchAt: at + 1 }, at)).toBe(false);
    for (const random of [0, 0.5, 1]) {
      const next = nextSearch('x', at, random) - at;
      expect(next).toBeGreaterThanOrEqual(54 * 60_000);
      expect(next).toBeLessThanOrEqual(66 * 60_000);
    }
  });

  it('likes the post someone was found by first, on its own page, then follows the next day', async () => {
    world.pages = (url) =>
      url === POST
        ? column(tweet('dana_reyes', '1111', 'Who do you use for a CRM?'))
        : url === DANA
          ? profile(FOLLOW)
          : null;
    const warm = await runner.doWork(
      { do: 'step', item: item({ postUrl: POST, post: 'Who do you use for a CRM?' }) },
      ME.businessId,
      0,
    );
    expect(warm).toEqual({
      done: true,
      line: 'Liked Dana Reyes’s post it found: the follow comes tomorrow',
    });
    expect(world.opened).toEqual([POST]);
    const follow = await runner.doWork(
      { do: 'step', item: item({ kind: 'friend_request' }) },
      ME.businessId,
    );
    expect(follow).toMatchObject({ done: true, line: 'Followed Dana Reyes' });
    expect(noted()).toEqual([
      { kind: 'like', auto: true, postUrl: POST, platform: 'x' },
      { kind: 'friend_request', auto: true, postUrl: null, platform: 'x' },
    ]);
  });

  it('passes over an account X says doesn’t exist, with nothing for the person, and never picks them again', async () => {
    // Decision 200: the network's own refusal is passed over quietly, never handed to the person.
    world.pages = (url) =>
      url === DANA
        ? `${MENU}<main role="main">${column(`<div><span>@dana_reyes</span></div>
            <div><span>This account doesn’t exist</span><span>Try searching for another.</span></div>`)}
            <aside><span>Who to follow</span></aside></main>`
        : null;
    expect(
      await runner.doWork({ do: 'step', item: item({ kind: 'friend_request' }) }, ME.businessId),
    ).toEqual({
      done: false,
      line: 'Dana Reyes: X says their account isn’t there any more',
      skip: true,
    });
    expect(world.posted).toEqual([
      {
        path: '/v1/commands/outreach.request.closed',
        body: { workspaceId: ME.businessId, profileId: PROFILE_ID },
      },
    ]);
    expect(noted()).toEqual([]);
  });

  it('likes their reply to a good post on the reply’s own page, then one of their latest while likes have room', async () => {
    const REPLY = `${DANA}/status/4444`;
    const GOOD = `${X}/sam_lee/status/9999`;
    world.pages = (url) =>
      url === GOOD
        ? column(
            `${tweet('sam_lee', '9999', 'Best CRM for a small team?')}${tweet('dana_reyes', '4444', 'Following this', { replying: 'sam_lee' })}`,
          )
        : url === REPLY
          ? column(tweet('dana_reyes', '4444', 'Following this', { replying: 'sam_lee' }))
          : url === DANA
            ? profile(FOLLOW)
            : url === `${DANA}/status/2222`
              ? column(tweet('dana_reyes', '2222', 'Just listed in Hyde Park'))
              : null;
    const warm = await runner.doWork(
      {
        do: 'step',
        item: item({ postUrl: GOOD, likeComment: true, post: 'Best CRM for a small team?' }),
      },
      ME.businessId,
      5,
    );
    expect(warm).toEqual({
      done: true,
      line: 'Liked Dana Reyes’s reply it found and a post of theirs: the follow comes tomorrow',
    });
    expect(noted().map((n) => n.postUrl)).toEqual([REPLY, `${DANA}/status/2222`]);
  });

  it('posts a comment once it’s OK’d, only in the post’s own box, and says it went', async () => {
    world.pages = (url) =>
      url === POST ? column(`${tweet('dana_reyes', '1111', 'Who do you use?')}${BOX}`) : null;
    const text = 'We text your leads for you. Happy to show you how.';
    const went = await runner.doWork(
      {
        do: 'send',
        item: item({
          kind: 'comment',
          postId: POST_ID,
          postUrl: POST,
          send: { sendId: 'send-1', state: 'approved', text, handedOver: false, needsYou: null },
        } as Partial<TodayListItem>),
      },
      ME.businessId,
    );
    expect(went).toEqual({ done: true, line: 'Commented on Dana Reyes’s post' });
    expect(world.asked.filter((a) => a.type === 'sent-on-x').map((a) => a.input)).toEqual([text]);
    expect(
      world.posted.find((p) => p.path === '/v1/commands/outreach.send.done')?.body,
    ).toMatchObject({
      sendId: 'send-1',
      sent: true,
    });
    expect(noted()).toEqual([{ kind: 'comment', auto: true, postUrl: POST, platform: 'x' }]);
  });
});

// ------------------------------------------------------------------------------------------------- Threads' messages

describe('Threads’ messages (decision 167)', () => {
  const TH = 'https://www.threads.com';
  const DANA_TH = `${TH}/@dana.reyes`;
  const KEY = '340282366841710301';
  const CHAT = `${TH}/messages/t/${KEY}/`;
  const TH_MENU = `<nav><a href="/" aria-label="Home">Home</a><a href="/@casey.owner" aria-label="Profile">Profile</a></nav>`;
  const threadsRunner = FOLLOW_RUNNERS.threads;

  /** Dana's profile, following each other: Message shows beside Following, unless `message` is off. */
  const danaProfile = ({ message = true } = {}) =>
    `${TH_MENU}<main><div><h1>Dana Reyes</h1><span dir="auto">dana.reyes</span>
      <span dir="auto">Realtor in Austin</span>
      <div role="button"><span>1,204 followers</span></div>
      <div role="button">Following</div>${message ? '<div role="button">Message</div>' : ''}</div></main>`;

  /** Dana's chat, as Messenger's shape draws it: her header, the rows, and its box with Send once it has words. */
  const danaChat = `${TH_MENU}<main>
    <div role="navigation" aria-label="Chats">
      <a href="/messages/t/${KEY}/"><span title="Dana Reyes">Dana Reyes</span><span>Sounds great</span><abbr>3h</abbr></a>
      <a href="/messages/t/340282366841710302/"><span title="Sam Lee">Sam Lee</span><span>You: Thanks</span><abbr>1d</abbr></a></div>
    <div><div role="banner"><a href="/@dana.reyes"><h2>Dana Reyes</h2></a></div>
      <div role="grid" aria-label="Messages in conversation with Dana Reyes">
        <div role="row"><div><h4>Dana Reyes sent</h4><div dir="auto">Sounds great</div></div></div></div>
      <div><div role="textbox" contenteditable="true" aria-label="Write a message..."><p><br></p></div><div class="send"></div></div>
    </div></main>`;

  /** The chat's box sends what's typed in it with Send, and says what went. */
  function chatWorks(doc: Document): void {
    const box = doc.querySelector<HTMLElement>('[role="textbox"]');
    const send = doc.querySelector('.send');
    if (!box || !send) return;
    doc.execCommand = (command: string, _u?: boolean, words?: string) => {
      if (command === 'insertText') box.textContent = words ?? '';
      if (command === 'delete') box.textContent = '';
      send.innerHTML = box.textContent ? '<div role="button" aria-label="Send">Send</div>' : '';
      send.querySelector('[role="button"]')?.addEventListener('click', () => {
        world.asked.push({ type: 'sent-on-threads', input: box.textContent });
        box.innerHTML = '<p><br></p>';
        send.innerHTML = '';
      });
      return true;
    };
  }

  it('drafts and sends messages there, as on Instagram, and X still never one', () => {
    const send = {
      sendId: 's2',
      state: 'approved' as const,
      text: 'Hi Jo',
      handedOver: false,
      needsYou: null,
    };
    const list = {
      items: [
        item({ kind: 'friend_request' }),
        item({ kind: 'opener', name: 'Jo Day', profileId: 'p-jo', send }),
        item({ kind: 'opener', name: 'Ari Moss', profileId: 'p-ari' }),
      ],
      auto: ['warm_up', 'friend_request'],
      messages: ['opener', 'follow_up', 'reply'],
      sending: 'steps',
    } as never;
    expect(followWorkLeft(list, [], [], true).map((w) => [w.do, w.item.name])).toEqual([
      ['send', 'Jo Day'],
      ['step', 'Dana Reyes'],
      ['draft', 'Ari Moss'],
    ]);
    expect(followWorkLeft(list, []).map((w) => [w.do, w.item.name])).toEqual([
      ['step', 'Dana Reyes'],
    ]);
  });

  it('writes a first message with the AI from their profile, for HandsFreeOS to hold or send', async () => {
    world.pages = (url) => (url === DANA_TH ? danaProfile() : null);
    world.hfos['hfos-draft'] = () => ({
      drafts: ['Hi Dana, loved your take on open houses.'],
      opener: 'curious',
      simple: false,
      unanswered: null,
      kind: 'opener',
    });
    const out = await threadsRunner.doWork(
      { do: 'draft', item: item({ kind: 'opener', profileUrl: DANA_TH }) },
      ME.businessId,
    );
    expect(out).toEqual({
      done: true,
      line: 'Wrote a message to Dana Reyes: it waits for your OK',
    });
    expect(world.opened).toEqual([DANA_TH]);
    const drafted = world.asked.find((a) => a.type === 'hfos-draft') as { input?: unknown };
    expect(drafted.input).toMatchObject({ kind: 'opener', profileId: PROFILE_ID });
    expect(
      (drafted.input as { lookup: string[] }).lookup.some((l) => l.includes('Realtor in Austin')),
    ).toBe(true);
    expect(
      world.posted.find((p) => p.path === '/v1/commands/outreach.send.queue')?.body,
    ).toMatchObject({
      profileId: PROFILE_ID,
      kind: 'opener',
      text: 'Hi Dana, loved your take on open houses.',
      opener: 'curious',
    });
  });

  it('sends one OK’d in their chat, opened by its number, and notes it as Threads’', async () => {
    world.pages = (url) => (url === CHAT ? danaChat : null);
    world.behave = chatWorks;
    const text = 'Tuesday at 2 works for me.';
    const out = await threadsRunner.doWork(
      {
        do: 'send',
        item: item({
          kind: 'reply',
          profileUrl: DANA_TH,
          threadKey: KEY,
          send: { sendId: 'send-2', state: 'approved', text, handedOver: false, needsYou: null },
        } as Partial<TodayListItem>),
      },
      ME.businessId,
      0,
      false,
    );
    expect(out).toEqual({ done: true, line: 'Sent Dana Reyes a message' });
    expect(world.opened[0]).toBe(CHAT);
    expect(world.asked.filter((a) => a.type === 'sent-on-threads').map((a) => a.input)).toEqual([
      text,
    ]);
    const step = (world.noted[0]!.note as { step: Record<string, unknown> }).step;
    expect(step).toMatchObject({
      kind: 'message',
      auto: true,
      replying: true,
      thread: { id: KEY, url: CHAT },
    });
    expect(world.noted[0]!.platform).toBe('threads');
    expect(
      world.posted.find((p) => p.path === '/v1/commands/outreach.send.done')?.body,
    ).toMatchObject({ sendId: 'send-2', sent: true });
  });

  it('says when their profile shows no Message, and sends nothing', async () => {
    world.pages = (url) => (url === DANA_TH ? danaProfile({ message: false }) : null);
    const out = await threadsRunner.doWork(
      {
        do: 'send',
        item: item({
          kind: 'opener',
          profileUrl: DANA_TH,
          send: {
            sendId: 'send-3',
            state: 'approved',
            text: 'Hi',
            handedOver: false,
            needsYou: null,
          },
        } as Partial<TodayListItem>),
      },
      ME.businessId,
    );
    expect(out).toEqual({
      done: false,
      line: 'Dana Reyes: couldn’t find Message on their profile',
    });
    expect(
      world.posted.find((p) => p.path === '/v1/commands/outreach.send.done')?.body,
    ).toMatchObject({
      sendId: 'send-3',
      sent: false,
      why: 'couldn’t find Message on their profile',
    });
    expect(world.noted).toEqual([]);
  });
});

describe('X’s hourly search', () => {
  it('sends only the posts under 2 days old, never the person’s own, then reads replies to their comments', async () => {
    const SEARCH = `${X}/search?q=${encodeURIComponent('crm for realtors')}&src=typed_query&f=live`;
    world.pages = (url) =>
      url === SEARCH
        ? column(
            `${tweet('dana_reyes', '1111', 'Which CRM texts leads for realtors?')}${tweet('casey_owner', '1212', 'Our CRM texts leads')}${tweet('sam_lee', '1313', 'Old question', { at: hoursAgo(60) })}`,
          )
        : url === `${X}/notifications/mentions`
          ? column(tweet('avery_lane', '1414', 'Yes, I’d love a demo', { replying: 'casey_owner' }))
          : null;
    world.hfos = {
      'hfos-post-words': () => ({ words: ['crm for realtors'] }),
      'hfos-save-posts': () => ({ checking: 1 }),
      'hfos-comment-replies': () => ({ kept: 1 }),
    };
    const end = await runner.searchHour(ME.businessId);
    expect(end.warned).toBe(false);
    const saved = world.asked.find((a) => a.type === 'hfos-save-posts')?.input as {
      posts: { url: string }[];
      words: string | null;
    };
    expect(saved.posts.map((p) => p.url)).toEqual([`${X}/dana_reyes/status/1111`]);
    const replies = world.asked.find((a) => a.type === 'hfos-comment-replies')?.input as {
      replies: { url: string; toComment: boolean }[];
    };
    expect(replies.replies).toEqual([
      expect.objectContaining({ url: `${X}/avery_lane/status/1414`, toComment: true }),
    ]);
    expect(end.line).toContain('1 post sent for the AI to check');
    expect(end.line).toContain('1 new reply to your comments on X');
    // Its next look is an hour on.
    const state = store.get('hfos.auto.x') as { watchAt: number };
    expect(state.watchAt - Date.now()).toBeGreaterThan(50 * 60_000);
  });
});
