/**
 * The business's own posts and its calendar (HANDSFREEOS_CONTENT_CREATOR_IMPLEMENTATION_PLAN.md, "Making and posting
 * the business's own content", decisions 13 to 20; docs/socialcontent.md, "Making posts"): the plan in Settings (how
 * many posts a week on each network, and the time), the slots it makes in the next two weeks, and what a post needs
 * before it can be OK'd. The numbers live once, here, so the web, the phone and the worker agree.
 *
 * Browser-safe and pure.
 */
import { isClock, parseClock } from '../../calendar/engine/zoned';
import type { ContentNetwork } from './networks';
import { linkRoom, mentionsLink, type LinkPlace } from './links';

/**
 * The networks it writes posts for (part 8; Threads and X from decision 41); posting through the extension comes in
 * parts 9 and 10.
 */
export const POSTING_NETWORKS = ['instagram', 'facebook', 'linkedin', 'threads', 'x'] as const;
export type PostingNetwork = (typeof POSTING_NETWORKS)[number];
export const isPostingNetwork = (n: unknown): n is PostingNetwork =>
  typeof n === 'string' && (POSTING_NETWORKS as readonly string[]).includes(n);

/**
 * The shapes of the pictures the AI makes, width to height, each 1080 wide. Instagram's have their own shape (the
 * owner, 15 Nov: "the system is still creating non 1:1 images for instagram", then "apparently 3:4 is the default
 * for instagram now"); every other network's are the 4:5 portrait. Each page of a carousel is the same shape, as
 * Instagram wants.
 */
export const PICTURE_SHAPES = ['4:5', '3:4', '1:1'] as const;
export type PictureShape = (typeof PICTURE_SHAPES)[number];
export const PICTURE_SIZES: Readonly<Record<PictureShape, { width: number; height: number }>> = {
  '4:5': { width: 1080, height: 1350 },
  '3:4': { width: 1080, height: 1440 },
  '1:1': { width: 1080, height: 1080 },
};
/** Instagram's shape: its profile grid and feed show 3:4 whole. */
export const INSTAGRAM_PICTURE_SHAPE: PictureShape = '3:4';
export const pictureShapeOf = (network: string): PictureShape =>
  network === 'instagram' ? INSTAGRAM_PICTURE_SHAPE : '4:5';

/** What a post is: a picture, a carousel of slides, a video, or words alone (Facebook and LinkedIn only). */
export const CONTENT_FORMATS = ['photo', 'carousel', 'video', 'text'] as const;
export type ContentFormat = (typeof CONTENT_FORMATS)[number];

/**
 * The formats the AI writes: words with pictures, or words alone, never a video (the owner, 11 Nov). A video post is
 * only ever the person's own, when they pick Video on a post and add their video.
 */
export const AI_FORMATS = ['photo', 'carousel', 'text'] as const satisfies readonly ContentFormat[];
export type AiFormat = (typeof AI_FORMATS)[number];

/**
 * How its picture is made (decision 14): **designed** by Claude (words on it, in the business's colour), a
 * **photo**-style picture from OpenAI, or the person's **own**.
 */
export const PICTURE_WAYS = ['design', 'photo', 'own'] as const;
export type PictureWay = (typeof PICTURE_WAYS)[number];
export const PICTURE_STATES = ['none', 'waiting', 'making', 'made', 'failed'] as const;
export type PictureState = (typeof PICTURE_STATES)[number];

/** A draft waits for an OK; an OK'd one is ready; then it's posted (parts 9 and 10), or skipped. */
export const CONTENT_STATES = ['draft', 'ready', 'posting', 'posted', 'failed', 'skipped'] as const;
export type ContentState = (typeof CONTENT_STATES)[number];

/** Where a Facebook post goes (decision 17). */
export const FACEBOOK_WHERE = ['profile', 'page'] as const;
export type FacebookWhere = (typeof FACEBOOK_WHERE)[number];

/**
 * Where one post goes up on its network (part 9): Facebook's on the person's profile, the business's Page, or both
 * (decision 17); LinkedIn's and Instagram's (part 10) on the person's own feed.
 */
export const POST_PLACES = ['profile', 'page', 'feed'] as const;
export type PostPlace = (typeof POST_PLACES)[number];

/** Each place a post went up so far: its link when the network showed one, and when. */
export interface PostedTo {
  readonly place: PostPlace;
  readonly link: string | null;
  readonly at: string;
  /** Whether its first comment with the business's link went up there (docs/socialcontent.md, "Your link"). */
  readonly comment?: boolean | null;
}

/** The places one post goes up, in the order the extension puts it up. */
export function placesFor(
  network: ContentNetwork,
  facebookWhere: readonly FacebookWhere[],
): PostPlace[] {
  if (network !== 'facebook') return ['feed'];
  const where = FACEBOOK_WHERE.filter((w) => facebookWhere.includes(w));
  return where.length ? where : ['profile'];
}

/** The places still to go: those it went up in already are never put up again. */
export function placesLeft(
  network: ContentNetwork,
  facebookWhere: readonly FacebookWhere[],
  postedTo: readonly Pick<PostedTo, 'place'>[],
): PostPlace[] {
  const done = new Set(postedTo.map((p) => p.place));
  return placesFor(network, facebookWhere).filter((p) => !done.has(p));
}

/**
 * Posting through the extension (parts 9 and 10). The extension posts on the networks its build can; HandsFreeOS hands
 * an OK'd post to the business's reading computer once its time comes.
 */
export const POSTING = {
  /**
   * The networks the extension posts on: Facebook and LinkedIn (part 9), Instagram (part 10), and Threads and X
   * (decision 41).
   */
  networks: ['facebook', 'linkedin', 'instagram', 'threads', 'x'] as readonly PostingNetwork[],
  /**
   * A post the computer took to put up that hasn't said how it went after this is marked as didn't post, and never
   * tried again on its own: it may have gone up.
   */
  postingForMs: 20 * 60_000,
  /** An OK'd post still waiting this long after its time is marked as didn't post: the posting computer wasn't on. */
  lateMs: 24 * 3_600_000,
  /**
   * The most characters each network takes in a post, hashtags and all: X's 280 is what a free account may post
   * (decision 41).
   */
  textMost: {
    instagram: 2_200,
    facebook: 60_000,
    linkedin: 3_000,
    threads: 500,
    x: 280,
  } as Readonly<Record<PostingNetwork, number>>,
  /**
   * Redo (the owner, 15 Nov): posts that came out wrong or didn't go up, picked on the Calendar, go up again one at a
   * time on each network, this far apart, so a network never sees a burst of them. Any number may be picked (the
   * owner's OK of the design, 15 Nov: no 30 cap); the screens send them this many at a time.
   */
  redoEveryMs: 30 * 60_000,
  redoMost: 500,
} as const;

/**
 * Check if it posted (the owner, 15 Nov): the reading computer looks on the network for a post that didn't post, by its
 * first words, as a person would. Once on its own this long after one that may have gone up is marked as didn't post
 * (Facebook can still be publishing when the extension gives up), and whenever a person asks. A look handed out is put
 * off this long, so one never answered is simply asked again.
 */
export const LOOK = {
  afterFailMs: 10 * 60_000,
  takenMs: 30 * 60_000,
} as const;

/**
 * Picking many posts on the Calendar (the owner, 15 Nov): a picking command takes up to `most` posts at a time (the
 * screens send more in turns), and a pick across any date lists up to `listMost`.
 */
export const PICKING = { most: 500, listMost: 2_000 } as const;

/** Whether a post can be looked for, or marked as posted by hand: it didn't post. */
export const canLook = (c: { state: ContentState; network: string }): boolean =>
  c.state === 'failed' && isPostingNetwork(c.network) && POSTING.networks.includes(c.network);

/**
 * Whether a post waiting to go up can be redone by being written again (the owner, 15 Nov): a draft or OK'd one, not
 * hidden. The AI writes it over in new words, and its OK is taken back.
 */
export const canRewrite = (c: {
  state: ContentState;
  network: string;
  hidden?: boolean;
}): boolean =>
  (c.state === 'draft' || c.state === 'ready') && !c.hidden && isPostingNetwork(c.network);

/** Posts written again from Redo are written this far apart, so the AI isn't asked for them all at once. */
export const REWRITE_GAP_MS = 20_000;

/** Whether a post can be redone: it went up (it goes up again) or didn't go up (it's tried again). */
export const canRedo = (c: { state: ContentState; network: string }): boolean =>
  (c.state === 'posted' || c.state === 'failed') &&
  isPostingNetwork(c.network) &&
  POSTING.networks.includes(c.network);

/**
 * When each redone post goes, in the order given: the first on each network now, the next on that network
 * `POSTING.redoEveryMs` later, and so on, so the networks each get theirs one at a time.
 */
export function redoTimes(networks: readonly string[], now: number): number[] {
  const seen = new Map<string, number>();
  return networks.map((n) => {
    const k = seen.get(n) ?? 0;
    seen.set(n, k + 1);
    return now + k * POSTING.redoEveryMs;
  });
}

/**
 * Threads and X (decision 41): short posts, a picture about half the time, and now and then a chain of posts for a
 * longer tip (the first post, then up to 4 more under it, each within the network's characters). The first carries
 * the picture and the tags: one topic tag on Threads, 1 or 2 hashtags on X.
 */
export const SHORT_NETWORKS = ['threads', 'x'] as const satisfies readonly PostingNetwork[];
export type ShortNetwork = (typeof SHORT_NETWORKS)[number];
export const isShortNetwork = (n: unknown): n is ShortNetwork =>
  typeof n === 'string' && (SHORT_NETWORKS as readonly string[]).includes(n);

export const SHORT_POSTS = {
  /** The most posts under the first in a chain. */
  chainMost: 4,
  /** The most tags a post carries: Threads takes one topic. */
  tagsMost: { threads: 1, x: 2 } as Readonly<Record<ShortNetwork, number>>,
  /** Posts a week to suggest when the person turns one on (they start off). */
  suggestedPerWeek: 5,
} as const;

/** The posts under the first that a network takes: none but on Threads and X. */
export function chainFor(network: ContentNetwork, chain: readonly string[]): string[] {
  if (!isShortNetwork(network)) return [];
  const most = POSTING.textMost[network];
  return chain
    .map((t) => t.trim())
    .filter(Boolean)
    .map((t) => (t.length > most ? `${t.slice(0, most - 1).trimEnd()}…` : t))
    .slice(0, SHORT_POSTS.chainMost);
}

/**
 * The most hashtags a network takes on a post. Instagram takes 5 since December 2025, and a caption with more goes up
 * without its words: the owner's first Instagram post from HandsFreeOS, with 10, went up with its picture alone
 * (14 Nov 2026). Threads takes one topic; X, 1 or 2 (decision 41).
 */
export const HASHTAGS_MOST: Readonly<Partial<Record<PostingNetwork, number>>> = {
  instagram: 5,
  ...SHORT_POSTS.tagsMost,
};

const tagsLine = (hashtags: readonly string[]) =>
  hashtags
    .map((t) => t.replace(/^#+/, '').trim())
    .filter(Boolean)
    .map((t) => `#${t}`)
    .join(' ');

/** Hashtags written into the words themselves. */
const tagsIn = (words: string): number => words.match(/(^|\s)#[\p{L}\p{N}_]+/gu)?.length ?? 0;

/** The hashtags that go up on the network with these words: as many as it takes, counting any in the words. */
export function tagsFor(
  network: PostingNetwork,
  words: string,
  hashtags: readonly string[],
): readonly string[] {
  const most = HASHTAGS_MOST[network];
  if (most === undefined) return hashtags;
  const kept = hashtags.filter((t) => t.replace(/^#+/, '').trim());
  return kept.slice(0, Math.max(0, most - tagsIn(words)));
}

/** How long a post's words and tags run as they go up: Threads and X count it (decision 41). */
export function postLength(words: string, hashtags: readonly string[]): number {
  const tags = tagsLine(hashtags);
  return words.trim().length + (tags ? tags.length + 2 : 0);
}

/**
 * The words with a blank line between paragraphs (decision 158; the owner, 15 Nov: a Page post "didn’t have line
 * spaces"). Words with line breaks but no blank line anywhere were written a line to a paragraph, so each break
 * becomes a blank line. Words with a blank line somewhere keep their spacing as written, short lines stacked on
 * purpose included. Threads and X keep theirs too: every character counts there.
 */
export function withParagraphs(network: string, words: string): string {
  if (isShortNetwork(network) || !words.includes('\n') || /\n[ \t]*\n/.test(words)) return words;
  return words.replace(/[ \t]*\n[ \t]*/g, '\n\n');
}

/**
 * The words as they go up: the post's words, a blank line between paragraphs (`withParagraphs`), then a blank line
 * and its hashtags, each with its #, no more of them than the network takes (`HASHTAGS_MOST`). Kept within what the
 * network takes, cutting the words (never a hashtag in half) when they'd run over. A post whose link goes in the post
 * (docs/socialcontent.md, "Your link") has it on a line of its own after the words, before the hashtags, never cut,
 * unless the words hold it already.
 */
export function postText(
  network: PostingNetwork,
  words: string,
  hashtags: readonly string[],
  link: { readonly place: LinkPlace; readonly link: string } | null = null,
): string {
  const tags = tagsLine(tagsFor(network, words, hashtags));
  const most = POSTING.textMost[network];
  const linkLine = link?.place === 'post' && !words.includes(link.link) ? link.link : '';
  const tail = [linkLine, tags]
    .filter(Boolean)
    .map((t) => `\n\n${t}`)
    .join('');
  const room = Math.max(0, most - tail.length);
  const spaced = withParagraphs(network, words.trim());
  const body =
    spaced.length > room ? `${spaced.slice(0, Math.max(0, room - 1)).trimEnd()}…` : spaced;
  return body ? `${body}${tail}`.slice(0, most) : tail.trim().slice(0, most);
}

export const CALENDAR = {
  /** How far ahead it fills (decision 18). */
  days: 14,
  /**
   * The most posts in one day on one network, whoever picks the times (decision 21): more than that from one account
   * risks a network's limits.
   */
  perDayMost: 3,
  /** The most posts a week on one network: three a day. */
  perWeekMost: 21,
  /** A carousel's slides, and a post's pictures. */
  slidesMost: 10,
  picturesMost: 10,
  /** How often it fills on its own. */
  everyDays: 7,
  /** AI picks' hours are at least this far apart (decision 24). */
  windowLeastMinutes: 60,
  /** What the person tells the AI a post is about, or what to change when it's written again. */
  askMost: 500,
  /**
   * Today's open places show on the Calendar (never filled on its own) while their time is at least this far off, so
   * a post written there can still be OK'd before it goes (the owner, 15 Nov: a deleted post's place stays).
   */
  todayLeadMs: 30 * 60_000,
} as const;

/** Each network's plan is one of these (decision 21): the AI picks the days and times, or the person does. */
export const PLAN_MODES = ['ai', 'mine'] as const;
export type PlanMode = (typeof PLAN_MODES)[number];

export interface NetworkPlan {
  /** **AI picks** (`ai`) or **I pick** (`mine`). */
  readonly mode: PlanMode;
  /** AI picks: posts a week, 0 to 21 (decision 22). */
  readonly perWeek: number;
  /** AI picks: the most in one day, 1 to 3; null spreads them out, one a day until there are more posts than days. */
  readonly perDay: number | null;
  /** AI picks: the hours it may post between, 'HH:MM' in the business's time zone (decision 24). */
  readonly from: string;
  readonly to: string;
  /** AI picks: the time it starts near while it has learned nothing (the plan's one time before 12 Nov). */
  readonly time: string;
  /** I pick: each weekday's times, Sunday first, soonest first; up to 3 a day. */
  readonly week: string[][];
}
/** The plan as kept in `settings.plan`: before 12 Nov each network held only `{ perWeek, time }`. */
export type CalendarPlan = Readonly<Partial<Record<PostingNetwork, Partial<NetworkPlan>>>>;

/** Which weekdays (0 is Sunday) a number of posts a week lands on: spread out, weekdays first. */
export const WEEKDAYS_FOR: Readonly<Record<number, readonly number[]>> = {
  0: [],
  1: [3],
  2: [2, 4],
  3: [1, 3, 5],
  4: [1, 2, 4, 5],
  5: [1, 2, 3, 4, 5],
  6: [1, 2, 3, 4, 5, 6],
  7: [0, 1, 2, 3, 4, 5, 6],
};

/** A week of times, Sunday first, from a number a week at one time, on the days WEEKDAYS_FOR spreads them over. */
export function weekOf(perWeek: number, time: string): string[][] {
  const days = WEEKDAYS_FOR[Math.max(0, Math.min(7, Math.round(perWeek)))] ?? [];
  return Array.from({ length: 7 }, (_, d) => (days.includes(d) ? [time] : []));
}

/** Posts a week on one network as its plan stands: the AI's number, or the times the person picked. */
export function postsAWeek(p: NetworkPlan): number {
  return p.mode === 'mine' ? p.week.reduce((n, d) => n + d.length, 0) : p.perWeek;
}

/**
 * The network a post is written for when nobody says: the first with posts in the plan, else Instagram. Write a post
 * starts on it, and the worker uses it when it's given none.
 */
export function firstPlannedNetwork(
  plan: Readonly<Record<PostingNetwork, NetworkPlan>>,
): PostingNetwork {
  return POSTING_NETWORKS.find((n) => postsAWeek(plan[n]) > 0) ?? 'instagram';
}

const aiPicks = (perWeek: number, time: string): NetworkPlan => ({
  mode: 'ai',
  perWeek,
  perDay: null,
  from: '07:00',
  to: '20:00',
  time,
  week: weekOf(perWeek, time),
});

/**
 * The plan until someone changes it: AI picks on each network, 3, 3 and 2 a week (the example the owner picked from on
 * 10 Nov), between 7 AM and 8 PM (decision 24). Switched to I pick, each starts from the days and time it had before.
 * Threads and X start off, at 0 a week, till the person turns them on (decision 41: 5 a week suggested).
 */
export const DEFAULT_PLAN: Readonly<Record<PostingNetwork, NetworkPlan>> = {
  instagram: aiPicks(3, '09:00'),
  facebook: aiPicks(3, '12:00'),
  linkedin: aiPicks(2, '08:00'),
  threads: aiPicks(0, '10:00'),
  x: aiPicks(0, '11:00'),
};

const clamp = (n: unknown, low: number, high: number, fallback: number): number =>
  typeof n === 'number' && Number.isFinite(n)
    ? Math.max(low, Math.min(high, Math.round(n)))
    : fallback;

const isTime = (v: unknown): v is string => typeof v === 'string' && isClock(v) && v !== '24:00';

/**
 * One network's plan as kept, each part checked, the fallback's where it says nothing usable. A plan kept before 12 Nov
 * (`{ perWeek, time }`) becomes AI picks with its number, starting near its time, with its days for I pick.
 */
export function networkPlanOf(raw: unknown, fallback: NetworkPlan): NetworkPlan {
  const p =
    raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
  if (!p) return fallback;
  const perDay = !('perDay' in p)
    ? fallback.perDay
    : p['perDay'] === null
      ? null
      : clamp(p['perDay'], 1, CALENDAR.perDayMost, 1);
  const perWeek = Math.min(
    clamp(p['perWeek'], 0, CALENDAR.perWeekMost, fallback.perWeek),
    7 * (perDay ?? CALENDAR.perDayMost),
  );
  const time = isTime(p['time']) ? p['time'] : fallback.time;
  let from = isTime(p['from']) ? p['from'] : fallback.from;
  let to = isTime(p['to']) ? p['to'] : fallback.to;
  if (parseClock(to) - parseClock(from) < CALENDAR.windowLeastMinutes) {
    from = fallback.from;
    to = fallback.to;
  }
  const kept = p['week'];
  const week =
    Array.isArray(kept) && kept.length === 7
      ? kept.map((d: unknown) =>
          Array.isArray(d)
            ? [...new Set(d.filter(isTime))].sort().slice(0, CALENDAR.perDayMost)
            : [],
        )
      : 'week' in p
        ? fallback.week.map((d) => [...d])
        : weekOf(perWeek, time);
  return { mode: p['mode'] === 'mine' ? 'mine' : 'ai', perWeek, perDay, from, to, time, week };
}

/** The plan as kept (settings.plan): each posting network's, the default where it says nothing. */
export function planOf(raw: unknown): Record<PostingNetwork, NetworkPlan> {
  const kept = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const out = {} as Record<PostingNetwork, NetworkPlan>;
  for (const n of POSTING_NETWORKS)
    out[n] = networkPlanOf((kept as Record<string, unknown>)[n], DEFAULT_PLAN[n]);
  return out;
}

/**
 * The format a network can take: Instagram always needs a picture or a video; Threads and X take one picture, never a
 * carousel of slides (decision 41).
 */
export function formatFor(network: ContentNetwork, format: ContentFormat): ContentFormat {
  if (network === 'instagram' && format === 'text') return 'photo';
  if (isShortNetwork(network) && format === 'carousel') return 'photo';
  return format;
}

/** Whether a format shows pictures (a video's cover is the network's to pick). */
export const hasPictures = (format: ContentFormat): boolean =>
  format === 'photo' || format === 'carousel';

export interface ReadyCheck {
  readonly network: ContentNetwork;
  readonly format: ContentFormat;
  readonly words: string;
  readonly slides: readonly unknown[];
  readonly fileIds: readonly string[];
  /** How many of its files are videos: a video post goes up with the person's own video (part 10). */
  readonly videos: number;
  readonly postAt: string | Date | number | null;
  readonly facebookWhere: readonly FacebookWhere[];
  /** The business's Facebook Page's link, when it has one (Settings → Posting). */
  readonly facebookPage?: string | null;
  /** Threads and X (decision 41): its tags and the posts under it, which must fit what the network takes. */
  readonly hashtags?: readonly string[];
  readonly chain?: readonly string[];
  /**
   * Where its link goes, when it points people to the business's link, and the business's link from the Playbook
   * page (docs/socialcontent.md, "Your link"). Given, a post never promises a link it won't have.
   */
  readonly linkPlace?: LinkPlace | null;
  readonly link?: string | null;
}

/**
 * What's still missing before a post can be OK'd, in words to show; null when nothing is. A video needs the person's
 * own video, recorded from the script and added to the post (part 10).
 */
export function stillNeeds(c: ReadyCheck): string | null {
  if (!c.words.trim() && c.format === 'text') return 'It has no words yet. Write them first.';
  if (c.link !== undefined) {
    if (c.linkPlace && !c.link)
      return 'It points people to your link, but there’s no link yet. Add yours on the Playbook page, or take the link off this post.';
    if (!c.linkPlace && [c.words, ...(c.chain ?? [])].some(mentionsLink))
      return c.link
        ? 'Its words point people to a link, but it carries none. Pick where its link goes on this post, or take that out of its words.'
        : 'Its words point people to a link, but there’s no link yet. Add yours on the Playbook page, or take that out of its words.';
  }
  if (isShortNetwork(c.network)) {
    const most = POSTING.textMost[c.network];
    const name = c.network === 'x' ? 'X' : 'Threads';
    const room =
      c.link && c.words.includes(c.link) ? 0 : linkRoom(c.linkPlace ?? null, c.link ?? null);
    if (postLength(c.words, c.hashtags ?? []) + room > most)
      return room
        ? `Its words, link and tags run past the ${most} characters ${name} takes. Shorten them first.`
        : `Its words and tags run past the ${most} characters ${name} takes. Shorten them first.`;
    const long = (c.chain ?? []).findIndex((t) => t.trim().length > most);
    if (long >= 0)
      return `Post ${long + 2} in its chain runs past the ${most} characters ${name} takes. Shorten it first.`;
  }
  if (c.format === 'carousel' && c.slides.length < 2 && c.fileIds.length < 2)
    return 'A carousel needs at least 2 slides. Add slides or pictures first.';
  if (hasPictures(c.format) && c.fileIds.length === 0)
    return 'It has no picture yet. Make one, or add your own photo.';
  if (c.format === 'video' && c.videos === 0)
    return 'It has no video yet. Record it from the script, then add it with Add your video.';
  if (c.network === 'facebook' && c.facebookWhere.length === 0)
    return 'Pick where on Facebook it goes: your profile, your Page, or both.';
  if (c.network === 'facebook' && c.facebookWhere.includes('page') && !c.facebookPage)
    return 'Add your Facebook Page’s link in Settings → Posting first, or post it to your profile only.';
  // Asked last, so a post with no day says nothing else is missing: Post now gives it today.
  if (c.postAt === null) return NO_DAY;
  return null;
}

const NO_DAY = 'It has no day to go yet. Pick when it goes first.';

/**
 * Post now (the owner, 30 Nov: "a post now option on the posts in the content calendar, especially after we use the
 * write post feature"): a post waiting to go up, a draft or an OK'd one, on a network the extension posts on, and not
 * hidden. Pressing it counts as the OK (decision 15). A post that didn't post has Try again instead.
 */
export const canPostNow = (c: {
  state: ContentState;
  network: string;
  hidden?: boolean;
}): boolean =>
  (c.state === 'draft' || c.state === 'ready') &&
  !c.hidden &&
  isPostingNetwork(c.network) &&
  POSTING.networks.includes(c.network);

/**
 * What stops a post going up now, in words to show; null when nothing does. Its picture still being made, or what
 * `stillNeeds` says it's missing, except a day, since now is its time. The screens show this in place of a Post now
 * that would only be refused (the owner, 30 Nov: a post needing a photo says so instead of failing).
 */
export function postNowNeeds(c: {
  readonly format: ContentFormat;
  readonly stillNeeds: string | null;
  readonly pictureState: PictureState;
  readonly pictures: readonly unknown[];
}): string | null {
  if (
    hasPictures(c.format) &&
    c.pictures.length === 0 &&
    (c.pictureState === 'waiting' || c.pictureState === 'making')
  )
    return 'Its picture is still being made. Post it once it’s done, in a minute or two.';
  return c.stillNeeds === NO_DAY ? null : c.stillNeeds;
}
