/**
 * When the business's own posts go (HANDSFREEOS_CONTENT_CREATOR_IMPLEMENTATION_PLAN.md, decisions 21 to 27;
 * docs/socialcontent.md, "The schedule"): the plan's open slots over the next two weeks, the hours AI picks posts at,
 * and what it learned about the hours from the creators' posts and then the business's own.
 *
 * - **I pick** puts a post at each time the person ticked on each day.
 * - **AI picks** spreads the week's posts over its days, then puts each at the best hour it knows between the plan's
 *   hours, and about 1 in 5 at the hour it knows least about, so it keeps learning (decision 26).
 * - **What it learned** is each hour's average "times its normal" (decision 23): views where the network shows them,
 *   otherwise likes plus comments, against the normal around it. Before its own posts tell, the creators' best posts'
 *   hours lead (decision 25); from 10 of its own posts with numbers on a network, only its own count there.
 *
 * Everything is worked out again from the posts each time, so the web, the phone and the worker agree, and the same
 * day gives the same hours. Pure and browser-safe.
 */
import {
  addDays,
  localDateOf,
  localInstant,
  parseClock,
  weekdayOf,
  zonedParts,
} from '../../calendar/engine/zoned';
import {
  CALENDAR,
  POSTING_NETWORKS,
  postsAWeek,
  WEEKDAYS_FOR,
  type ContentState,
  type NetworkPlan,
  type PostedTo,
  type PostingNetwork,
} from './calendar';
import type { ContentNetwork } from './networks';
import { firstUp, hasNumbers, type OwnNumbers, type OwnNumbersRead } from './own';

export const SCHEDULE = {
  /** About 1 in this many of the AI's times is the hour it knows least about (decision 26). */
  tryEvery: 5,
  /** On a day with more than one post, the AI's hours are this far apart when the plan's hours have room. */
  gapHours: 2,
  /** Its own posts with numbers on a network before the creators' hours stop counting there (decision 25). */
  ownEnough: 10,
  /** One of its own posts counts as much as this many of the creators'. */
  ownWeight: 3,
  /** The creators' posts on the same network it needs before the others' are left out. */
  sameNetworkEnough: 20,
  /** An hour is trusted once this much went up in it (a post at an hour next to it counts half). */
  trustWeight: 2,
  /**
   * Each hour starts as if one post did its normal there (1 times), so an hour with little to go on stays near normal
   * and the hour the posts went up at leads the ones beside it.
   */
  priorWeight: 1,
  /** The most times its normal one post counts for, so one post that took off doesn't decide alone. */
  timesMost: 5,
  /** How many of its own latest posts make its normal, and how few will do. */
  normalOf: 30,
  normalLeast: 3,
  /** A post going up sooner than this is never moved to a better time: the computer may be putting it up. */
  moveLeadMs: 30 * 60_000,
} as const;

/** Where the AI's hours come from now. */
export const TIMES_FROM = ['own', 'both', 'creators', 'none'] as const;
export type TimesFrom = (typeof TIMES_FROM)[number];

/** What it learned about the hours of the day on one network, in the business's time zone. */
export interface NetworkTimes {
  /** Each hour's average times-its-normal, 0 to 23; null where too little went up to tell. */
  readonly hours: readonly (number | null)[];
  /** How many posts it learned from went up in each hour. */
  readonly counts: readonly number[];
  /** How many of its own posts, and of the creators', it learned from. */
  readonly own: number;
  readonly creators: number;
  readonly from: TimesFrom;
}
export type LearnedTimes = Readonly<Partial<Record<PostingNetwork, NetworkTimes>>>;

/** One post it learns from: when it went up, and how many times its normal it did. */
export interface TimeSample {
  readonly network: string;
  readonly at: number;
  readonly times: number;
  readonly own: boolean;
}

const hourOf = (at: number, timeZone: string) => zonedParts(at, timeZone).hour;
const round2 = (n: number) => Math.round(n * 100) / 100;

/** What the posts say about each hour on each posting network (decisions 23 and 25). */
export function learnTimes(samples: readonly TimeSample[], timeZone: string): LearnedTimes {
  const creatorsAll = samples.filter((s) => !s.own);
  const out: Partial<Record<PostingNetwork, NetworkTimes>> = {};
  for (const n of POSTING_NETWORKS) {
    const own = samples.filter((s) => s.own && s.network === n);
    const same = creatorsAll.filter((s) => s.network === n);
    const creators = same.length >= SCHEDULE.sameNetworkEnough ? same : creatorsAll;
    const withCreators = own.length < SCHEDULE.ownEnough;
    const used: [TimeSample, number][] = [
      ...own.map((s): [TimeSample, number] => [s, SCHEDULE.ownWeight]),
      ...(withCreators ? creators.map((s): [TimeSample, number] => [s, 1]) : []),
    ];
    const sum = Array<number>(24).fill(0);
    const weight = Array<number>(24).fill(0);
    const counts = Array<number>(24).fill(0);
    for (const [s, w] of used) {
      if (!Number.isFinite(s.at) || !Number.isFinite(s.times)) continue;
      const h = hourOf(s.at, timeZone);
      const times = Math.max(0, Math.min(SCHEDULE.timesMost, s.times));
      counts[h]!++;
      for (const d of [-1, 0, 1]) {
        const k = (h + d + 24) % 24;
        const f = d === 0 ? 1 : 0.5;
        sum[k]! += w * f * times;
        weight[k]! += w * f;
      }
    }
    out[n] = {
      hours: weight.map((wt, k) =>
        wt >= SCHEDULE.trustWeight
          ? round2((sum[k]! + SCHEDULE.priorWeight) / (wt + SCHEDULE.priorWeight))
          : null,
      ),
      counts,
      own: own.length,
      creators: withCreators ? creators.length : 0,
      from:
        own.length && withCreators && creators.length
          ? 'both'
          : own.length
            ? 'own'
            : creators.length
              ? 'creators'
              : 'none',
    };
  }
  return out;
}

const median = (xs: readonly number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

/** The number a read counts by (decision 23): views where the network showed them, otherwise likes plus comments. */
function activityOf(r: OwnNumbersRead): { on: 'views' | 'engagement'; value: number } | null {
  if (!hasNumbers(r)) return null;
  if (r.views !== null) return { on: 'views', value: r.views };
  if (r.likes === null && r.comments === null) return null;
  return { on: 'engagement', value: (r.likes ?? 0) + (r.comments ?? 0) };
}

/** One of the business's own posts that went up, with its numbers. */
export interface OwnPostTimes {
  readonly network: string;
  readonly postedTo: readonly PostedTo[];
  readonly numbers: OwnNumbers;
}

/**
 * The business's own posts as posts to learn from: each place's latest read (7 days, else 2) against the middle of
 * the same read of its own latest posts in that place, on the same number; a post's times is its places' average.
 * Newest first in, as the normal is its latest posts'.
 */
export function ownSamples(posts: readonly OwnPostTimes[]): TimeSample[] {
  type One = { post: number; key: string; value: number };
  const ones: One[] = [];
  posts.forEach((p, i) => {
    for (const place of p.postedTo) {
      const reads = p.numbers[place.place];
      const read = reads?.d7 && hasNumbers(reads.d7) ? 'd7' : 'd2';
      const r = reads?.[read];
      const a = r ? activityOf(r) : null;
      if (a)
        ones.push({ post: i, key: `${p.network}|${place.place}|${read}|${a.on}`, value: a.value });
    }
  });
  const normal = new Map<string, number>();
  for (const key of new Set(ones.map((o) => o.key))) {
    const latest = ones.filter((o) => o.key === key).slice(0, SCHEDULE.normalOf);
    if (latest.length >= SCHEDULE.normalLeast) normal.set(key, median(latest.map((o) => o.value)));
  }
  const out: TimeSample[] = [];
  posts.forEach((p, i) => {
    const ratios = ones
      .filter((o) => o.post === i && (normal.get(o.key) ?? 0) > 0)
      .map((o) => o.value / normal.get(o.key)!);
    const at = firstUp(p.postedTo);
    if (ratios.length && at !== null)
      out.push({
        network: p.network,
        at,
        times: ratios.reduce((a, b) => a + b, 0) / ratios.length,
        own: true,
      });
  });
  return out;
}

/** The whole hours AI picks may post at on a network (decision 24), soonest first. */
export function windowHours(plan: Pick<NetworkPlan, 'from' | 'to'>): number[] {
  const first = Math.ceil(parseClock(plan.from) / 60);
  const last = Math.min(23, Math.floor(parseClock(plan.to) / 60));
  const out: number[] = [];
  for (let h = first; h <= last; h++) out.push(h);
  return out.length ? out : [Math.min(23, first)];
}

/** The plan's hours, best first: the ones it trusts by how they did, then the rest nearest the plan's time. */
export function rankedHours(plan: NetworkPlan, times: NetworkTimes | undefined): number[] {
  const hours = windowHours(plan);
  const near = Math.max(hours[0]!, Math.min(hours.at(-1)!, parseClock(plan.time) / 60));
  const score = (h: number) => times?.hours[h] ?? null;
  return [...hours].sort((a, b) => {
    const sa = score(a);
    const sb = score(b);
    if (sa !== null && sb !== null && sa !== sb) return sb - sa;
    if (sa !== null && sb === null) return -1;
    if (sa === null && sb !== null) return 1;
    return Math.abs(a - near) - Math.abs(b - near) || a - b;
  });
}

/** A number from words that's the same every time, so the same day picks the same hours on the web and the worker. */
export function seedOf(words: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < words.length; i++) {
    h ^= words.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** One hour the AI picked for a post, and whether it's an hour it's trying out to keep learning. */
export interface PickedTime {
  readonly time: string;
  readonly trying: boolean;
}

const clockOfHour = (h: number) => `${String(h).padStart(2, '0')}:00`;

/**
 * The AI's hours for `count` posts on one network on one day, around the hours already taken that day: the best it
 * knows, apart from each other when the plan's hours have room; and about 1 in 5 the hour it knows least about
 * (decision 26). `first` is how many posts that day came before them, so the same post keeps the same hour. `from`
 * leaves out the hours before it (today's gone ones); with none left there are none.
 */
export function timesFor(
  network: PostingNetwork,
  date: string,
  plan: NetworkPlan,
  times: NetworkTimes | undefined,
  count: number,
  taken: readonly number[] = [],
  first = taken.length,
  from = 0,
): PickedTime[] {
  const ranked = rankedHours(plan, times).filter((h) => h >= from);
  if (!ranked.length) return [];
  const used = [...taken];
  const out: PickedTime[] = [];
  for (let i = 0; i < count; i++) {
    const seed = seedOf(`${network}:${date}:${first + i}`);
    let hour: number | null = null;
    let trying = false;
    if (seed % SCHEDULE.tryEvery === 0) {
      const pool = ranked.slice(1).filter((h) => !used.includes(h));
      if (pool.length) {
        const least = Math.min(...pool.map((h) => times?.counts[h] ?? 0));
        const fewest = pool.filter((h) => (times?.counts[h] ?? 0) === least);
        hour = fewest[Math.floor(seed / SCHEDULE.tryEvery) % fewest.length]!;
        trying = true;
      }
    }
    hour ??=
      ranked.find(
        (h) => !used.includes(h) && used.every((u) => Math.abs(u - h) >= SCHEDULE.gapHours),
      ) ??
      ranked.find((h) => !used.includes(h)) ??
      ranked[0]!;
    used.push(hour);
    out.push({ time: clockOfHour(hour), trying });
  }
  return out;
}

export interface Slot {
  readonly network: PostingNetwork;
  /** The local date, YYYY-MM-DD. */
  readonly date: string;
  /** When it goes, as an instant. */
  readonly at: number;
  /** An hour AI picks is trying out, to keep learning (decision 26). */
  readonly trying: boolean;
}

/** A post already on the calendar: a skipped one leaves its place open. */
export interface TakenPost {
  readonly network: ContentNetwork | string;
  readonly postAt: number | Date | string | null;
  readonly state: ContentState;
}

interface Busy {
  readonly network: string;
  readonly date: string;
  /** Minutes past midnight, in the business's time zone. */
  readonly minutes: number;
}

const instant = (t: number | Date | string) =>
  t instanceof Date ? t.getTime() : typeof t === 'number' ? t : Date.parse(t);

function busyOf(taken: readonly TakenPost[], timeZone: string): Busy[] {
  return taken.flatMap((t) => {
    if (t.postAt === null || t.state === 'skipped') return [];
    const at = instant(t.postAt);
    if (!Number.isFinite(at)) return [];
    const p = zonedParts(at, timeZone);
    return [
      { network: t.network, date: localDateOf(at, timeZone), minutes: p.hour * 60 + p.minute },
    ];
  });
}

/** How many posts AI picks puts on each weekday (0 is Sunday): spread out, weekdays first, then two a day and so on. */
export function perWeekday(perWeek: number): number[] {
  const base = Math.floor(perWeek / 7);
  const extra = WEEKDAYS_FOR[perWeek - base * 7] ?? [];
  return Array.from({ length: 7 }, (_, d) => base + (extra.includes(d) ? 1 : 0));
}

/** The Monday a date's week starts on. */
export const mondayOf = (date: string): string => addDays(date, -((weekdayOf(date) + 6) % 7));

/**
 * The plan's open slots from tomorrow through the next two weeks, in the business's time zone, soonest first. Today
 * is left out when filling: a post written now still needs an OK before it goes. The Calendar asks for today too
 * (`today`), so a place opened by deleting or skipping today's post shows, ready for Write one, while its time is at
 * least `CALENDAR.todayLeadMs` off (the owner, 15 Nov).
 *
 * - **I pick:** each time ticked on each day, less one for each post that day (the nearest time).
 * - **AI picks:** each week (Monday to Sunday) gets its posts a week, spread over its days; each post already in that
 *   week takes the place of the nearest spread day's, so a post moved by hand isn't written again; spread days already
 *   past are let go. Each open one gets the AI's hour for that day.
 */
export function openSlots(input: {
  readonly plan: Readonly<Record<PostingNetwork, NetworkPlan>>;
  readonly times: LearnedTimes;
  readonly taken: readonly TakenPost[];
  readonly timeZone: string;
  readonly now: number;
  readonly days?: number;
  /** Today's slots too, those at least `CALENDAR.todayLeadMs` off (the Calendar's, never filling's). */
  readonly today?: boolean;
}): Slot[] {
  const { plan, times, timeZone } = input;
  const days = input.days ?? CALENDAR.days;
  const today = localDateOf(input.now, timeZone);
  const start = input.today ? 0 : 1;
  const first = addDays(today, start);
  const last = addDays(today, days);
  const busy = busyOf(input.taken, timeZone);
  const out: Slot[] = [];
  for (const network of POSTING_NETWORKS) {
    const p = plan[network];
    const mine = busy.filter((b) => b.network === network);
    if (p.mode === 'mine') {
      for (let d = start; d <= days; d++) {
        const date = addDays(today, d);
        const left = [...(p.week[weekdayOf(date)] ?? [])].map(parseClock);
        for (const b of mine.filter((x) => x.date === date)) {
          if (!left.length) break;
          let at = 0;
          left.forEach((m, i) => {
            if (Math.abs(m - b.minutes) < Math.abs(left[at]! - b.minutes)) at = i;
          });
          left.splice(at, 1);
        }
        for (const m of left) {
          const clock = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
          out.push({ network, date, at: localInstant(date, clock, timeZone), trying: false });
        }
      }
      continue;
    }
    if (p.perWeek <= 0) continue;
    const spread = perWeekday(p.perWeek);
    for (let week = mondayOf(first); week <= last; week = addDays(week, 7)) {
      const dates = Array.from({ length: 7 }, (_, i) => addDays(week, i));
      const left = dates.map((date) => spread[weekdayOf(date)]!);
      for (const b of mine
        .filter((x) => x.date >= dates[0]! && x.date <= dates[6]!)
        .sort((a, b) => a.date.localeCompare(b.date) || a.minutes - b.minutes)) {
        const i = dates.indexOf(b.date);
        let at = -1;
        for (let j = 0; j < 7; j++)
          if (left[j]! > 0 && (at < 0 || Math.abs(j - i) < Math.abs(at - i))) at = j;
        if (at >= 0) left[at]!--;
      }
      dates.forEach((date, i) => {
        if (date < first || date > last || left[i]! <= 0) return;
        const taken = mine.filter((x) => x.date === date).map((x) => Math.floor(x.minutes / 60));
        for (const t of timesFor(network, date, p, times[network], left[i]!, taken))
          out.push({
            network,
            date,
            at: localInstant(date, t.time, timeZone),
            trying: t.trying,
          });
      });
    }
  }
  const soonest = input.now + CALENDAR.todayLeadMs;
  return out
    .filter((slot) => slot.date !== today || slot.at >= soonest)
    .sort((a, b) => a.at - b.at);
}

/** A post on the calendar that AI picks may move: who set its time, and its state. */
export interface MovablePost extends TakenPost {
  readonly id: string;
  /** Whether the AI set its time (when it wrote it into a slot) or a person did. */
  readonly placedBy: 'ai' | 'person';
}

/**
 * Where AI picks' posts that haven't gone up belong now (decision 27): on each day, the posts the AI placed get the
 * AI's hours for that day, around the ones a person placed or that are going up. OK'd ones move too; a post a person
 * set the time of never does, nor one going up within half an hour. Only those whose time changes.
 */
export function movesFor(input: {
  readonly plan: Readonly<Record<PostingNetwork, NetworkPlan>>;
  readonly times: LearnedTimes;
  readonly posts: readonly MovablePost[];
  readonly timeZone: string;
  readonly now: number;
}): { id: string; from: number; to: number }[] {
  const { plan, times, timeZone, now } = input;
  const soon = now + SCHEDULE.moveLeadMs;
  const out: { id: string; from: number; to: number }[] = [];
  for (const network of POSTING_NETWORKS) {
    const p = plan[network];
    if (p.mode !== 'ai') continue;
    const on = input.posts.filter(
      (x) => x.network === network && x.postAt !== null && x.state !== 'skipped',
    );
    const movable = (x: MovablePost) =>
      x.placedBy === 'ai' &&
      (x.state === 'draft' || x.state === 'ready') &&
      instant(x.postAt!) > soon;
    const byDay = new Map<string, MovablePost[]>();
    for (const x of on) {
      const date = localDateOf(instant(x.postAt!), timeZone);
      byDay.set(date, [...(byDay.get(date) ?? []), x]);
    }
    for (const [date, all] of byDay) {
      const moving = all.filter(movable).sort((a, b) => instant(a.postAt!) - instant(b.postAt!));
      if (!moving.length) continue;
      const fixed = all
        .filter((x) => !movable(x))
        .map((x) => zonedParts(instant(x.postAt!), timeZone).hour);
      const picked = timesFor(network, date, p, times[network], moving.length, fixed)
        .map((t) => localInstant(date, t.time, timeZone))
        .sort((a, b) => a - b);
      moving.forEach((x, i) => {
        const to = picked[i]!;
        const from = instant(x.postAt!);
        if (to !== from && to > soon) out.push({ id: x.id, from, to });
      });
    }
  }
  return out;
}

/**
 * Update the calendar (the owner, 2 Dec: "there should be a prompt that asks do i want to update the calendar
 * immediately and if i say yes it should just reshuffle some of the existing posts into the future. if it were the
 * other way around it would condense them"): what one network's waiting posts come to when laid out again on its plan.
 */
export interface ReshuffleNetwork {
  readonly network: PostingNetwork;
  /** Posts waiting to go up that the AI placed: the ones it lays out again. */
  readonly waiting: number;
  /** How many of them go to another day, and how many of those to a later one (more than the plan has room for). */
  readonly moving: number;
  readonly later: number;
  /** The last day a waiting post goes now, and after; YYYY-MM-DD, null with none. */
  readonly lastNow: string | null;
  readonly lastAfter: string | null;
  /** Posts a week in the plan. */
  readonly perWeek: number;
}

export interface Reshuffle {
  /** Each post that changes time: its network, the time it has and the time it gets. */
  readonly moves: readonly { id: string; network: PostingNetwork; from: number; to: number }[];
  /** The networks with waiting posts, in POSTING_NETWORKS's order. */
  readonly networks: readonly ReshuffleNetwork[];
}

/**
 * Whether a change to a network's plan changes which days its posts go (posts a week, AI picks or I pick, or I pick's
 * times), so the screens ask whether to update the calendar now. The hours alone are `movesFor`'s, on their own.
 */
export const changesPostDays = (change: Partial<NetworkPlan>): boolean =>
  change.perWeek !== undefined || change.mode !== undefined || change.week !== undefined;

const HOURS = Array.from({ length: 24 }, (_, h) => h);

/** It lays posts out at most this many weeks ahead; any left after stay where they are. */
export const RESHUFFLE_WEEKS_MOST = 520;

const clockOfMinutes = (m: number) =>
  `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/**
 * The plan's places on one week's days, around the posts that hold theirs (as `openSlots` counts them): AI picks' each
 * week's posts a week spread over its days, each post already in the week taking the nearest spread day's place; I
 * pick's times on each day, less the nearest one for each post already that day. Minutes past midnight for I pick;
 * how many for AI picks.
 */
function weekPlaces(
  p: NetworkPlan,
  dates: readonly string[],
  held: readonly Busy[],
): { count: number; minutes: number[] }[] {
  if (p.mode === 'mine')
    return dates.map((date) => {
      const left = [...(p.week[weekdayOf(date)] ?? [])].map(parseClock);
      for (const b of held.filter((x) => x.date === date)) {
        if (!left.length) break;
        let at = 0;
        left.forEach((m, i) => {
          if (Math.abs(m - b.minutes) < Math.abs(left[at]! - b.minutes)) at = i;
        });
        left.splice(at, 1);
      }
      return { count: left.length, minutes: left.sort((a, b) => a - b) };
    });
  const spread = perWeekday(p.perWeek);
  const left = dates.map((date) => spread[weekdayOf(date)]!);
  for (const b of held
    .filter((x) => x.date >= dates[0]! && x.date <= dates[6]!)
    .sort((a, b) => a.date.localeCompare(b.date) || a.minutes - b.minutes)) {
    const i = dates.indexOf(b.date);
    let at = -1;
    for (let j = 0; j < 7; j++)
      if (left[j]! > 0 && (at < 0 || Math.abs(j - i) < Math.abs(at - i))) at = j;
    if (at >= 0) left[at]!--;
  }
  return left.map((count) => ({ count, minutes: [] }));
}

/**
 * Update the calendar: each network's waiting posts the AI placed, laid out again on its plan in the order they were
 * in, from today on, as if the plan had always been this one (the owner, 2 Dec: "if it would have posted 1 post on mon,
 * wed, fri. it should just now post one on wed and fri ignoring monday and tues"): what already went up, is going up or
 * didn't go stays where it is, earlier days' count for nothing and today's fill only today's places, so this week's
 * places still ahead are filled like any other week's. Fewer a week spreads them further out; more a week packs them
 * closer, and the open days after them fill as usual. Nothing is deleted, and OK'd posts keep their OK. A post a person
 * set the time of and one going up within half an hour hold their places and count toward their week (decision 27);
 * skipped and hidden ones don't count. A day never gets more than 3 with what went up that day (decision 21). Each
 * day's hours are the AI's for that day (`timesFor`), as `movesFor` would put them, so the two agree; I pick's are the
 * person's times. A network with no posts a week keeps its posts where they are.
 */
export function reshuffleFor(input: {
  readonly plan: Readonly<Record<PostingNetwork, NetworkPlan>>;
  readonly times: LearnedTimes;
  readonly posts: readonly MovablePost[];
  readonly timeZone: string;
  readonly now: number;
  /** Only these networks; all when left out. */
  readonly networks?: readonly PostingNetwork[];
}): Reshuffle {
  const { plan, times, timeZone, now } = input;
  const soon = now + SCHEDULE.moveLeadMs;
  const today = localDateOf(now, timeZone);
  const moves: { id: string; network: PostingNetwork; from: number; to: number }[] = [];
  const networks: ReshuffleNetwork[] = [];
  for (const network of POSTING_NETWORKS) {
    if (input.networks && !input.networks.includes(network)) continue;
    const p = plan[network];
    const on = input.posts.filter(
      (x) => x.network === network && x.postAt !== null && x.state !== 'skipped',
    );
    const movable = (x: MovablePost) =>
      x.placedBy === 'ai' &&
      (x.state === 'draft' || x.state === 'ready') &&
      instant(x.postAt!) > soon;
    const waiting = on
      .filter(movable)
      .map((x) => ({ id: x.id, from: instant(x.postAt!) }))
      .sort((a, b) => a.from - b.from || a.id.localeCompare(b.id));
    if (!waiting.length) continue;
    // What went up, is going up or didn't go is the past: it stays, but the plan starts again around it. Earlier
    // days' don't count at all; today's fill today's own places, never another day's.
    const happened = (x: MovablePost) =>
      (x.state !== 'draft' && x.state !== 'ready') || instant(x.postAt!) <= now;
    const held = busyOf(
      on.filter((x) => !movable(x) && !happened(x)),
      timeZone,
    );
    const past = busyOf(on.filter(happened), timeZone);
    const pastToday = past.filter((b) => b.date === today);
    const perWeek = postsAWeek(p);
    const to = new Map<string, number>();
    let k = 0;
    for (
      let week = mondayOf(today), w = 0;
      perWeek > 0 && k < waiting.length && w < RESHUFFLE_WEEKS_MOST;
      week = addDays(week, 7), w++
    ) {
      const dates = Array.from({ length: 7 }, (_, i) => addDays(week, i));
      // I pick's times are each day's own, so today's past posts take today's nearest; AI picks' would take the
      // nearest spread day's, so they come off today's alone.
      const places = weekPlaces(p, dates, p.mode === 'mine' ? [...held, ...pastToday] : held);
      dates.forEach((date, i) => {
        const onDay = (b: Busy) => b.date === date;
        const room = Math.min(
          places[i]!.count - (p.mode === 'ai' && date === today ? pastToday.length : 0),
          CALENDAR.perDayMost - held.filter(onDay).length - past.filter(onDay).length,
        );
        if (date < today || room <= 0 || k >= waiting.length) return;
        const want = Math.min(room, waiting.length - k);
        let ats: number[];
        if (p.mode === 'mine') {
          ats = places[i]!.minutes.map((m) => localInstant(date, clockOfMinutes(m), timeZone));
        } else {
          const taken = [...held, ...past].filter(onDay).map((b) => Math.floor(b.minutes / 60));
          // Today's place goes at the best hour still more than half an hour off (the owner, 2 Dec: "post one on wed"),
          // where `movesFor` leaves it, as the hour it would pick has gone.
          const from =
            date === today
              ? (HOURS.find((h) => localInstant(date, clockOfHour(h), timeZone) > soon) ?? 24)
              : 0;
          ats = timesFor(network, date, p, times[network], want, taken, taken.length, from).map(
            (t) => localInstant(date, t.time, timeZone),
          );
        }
        for (const at of ats
          .filter((a) => a > soon)
          .sort((a, b) => a - b)
          .slice(0, want))
          to.set(waiting[k++]!.id, at);
      });
    }
    let moving = 0;
    let later = 0;
    let lastNow: number | null = null;
    let lastAfter: number | null = null;
    for (const x of waiting) {
      const after = to.get(x.id) ?? x.from;
      lastNow = Math.max(lastNow ?? x.from, x.from);
      lastAfter = Math.max(lastAfter ?? after, after);
      if (after === x.from) continue;
      moves.push({ id: x.id, network, from: x.from, to: after });
      const was = localDateOf(x.from, timeZone);
      const day = localDateOf(after, timeZone);
      if (day !== was) {
        moving++;
        if (day > was) later++;
      }
    }
    networks.push({
      network,
      waiting: waiting.length,
      moving,
      later,
      lastNow: lastNow === null ? null : localDateOf(lastNow, timeZone),
      lastAfter: lastAfter === null ? null : localDateOf(lastAfter, timeZone),
      perWeek,
    });
  }
  return { moves, networks };
}

/** What AI picks learned on a network, in a few facts the pages show: its best hours between the plan's, and from what. */
export interface LearnedShown {
  /** Up to 3 best hours it trusts, 'HH:00', best first. */
  readonly best: string[];
  readonly from: TimesFrom;
  readonly own: number;
  readonly creators: number;
}

export function learnedShown(
  plan: Readonly<Record<PostingNetwork, NetworkPlan>>,
  times: LearnedTimes,
): Record<PostingNetwork, LearnedShown> {
  const out = {} as Record<PostingNetwork, LearnedShown>;
  for (const n of POSTING_NETWORKS) {
    const t = times[n];
    out[n] = {
      best: rankedHours(plan[n], t)
        .filter((h) => t?.hours[h] != null)
        .slice(0, 3)
        .map(clockOfHour),
      from: t?.from ?? 'none',
      own: t?.own ?? 0,
      creators: t?.creators ?? 0,
    };
  }
  return out;
}
