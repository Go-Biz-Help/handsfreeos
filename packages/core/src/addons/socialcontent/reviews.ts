/**
 * Posts from 5-star reviews (docs/socialcontent.md, "Posts from 5-star reviews"; HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md,
 * "Extras", the owner's yes of 4 Dec 2026). A new public 5-star review with words is drawn by Design Studio from its
 * review template, one picture for each shape the plan's networks take, and the add-on writes a post around it for
 * each network with posts in the plan: waiting for an OK, like every post.
 *
 * What's worked out here: which networks and shapes, when each post goes, and what the writer is told. Pure and
 * browser-safe.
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
  PICTURE_SIZES,
  pictureShapeOf,
  POSTING_NETWORKS,
  postsAWeek,
  type NetworkPlan,
  type PostingNetwork,
} from './calendar';
import type { Slot, TakenPost } from './schedule';
import { reviewQuoteShown } from '../../reviews/quote';

export const REVIEW_POSTS = {
  /** The plan's own open place is taken when it's this many days off or nearer. */
  withinDays: 3,
  /** Past that, the soonest day with room in this many from tomorrow. With none, it waits with no day. */
  days: 7,
  /** The earliest and latest hour it's put at on I pick, when it isn't in an open place (AI picks keeps to its hours). */
  earliestHour: 7,
  latestHour: 20,
  /** The most of a review's words the writer is shown. */
  quoteMost: 280,
} as const;

/** A network a review post is written for, and the size of its picture. */
export interface ReviewPostNetwork {
  readonly network: PostingNetwork;
  readonly width: number;
  readonly height: number;
}

/** The networks with posts in the plan, each with the picture size it takes (Instagram 3:4, the rest 4:5). */
export function reviewPostNetworks(
  plan: Readonly<Record<PostingNetwork, NetworkPlan>>,
): ReviewPostNetwork[] {
  return POSTING_NETWORKS.filter((n) => postsAWeek(plan[n]) > 0).map((network) => ({
    network,
    ...PICTURE_SIZES[pictureShapeOf(network)],
  }));
}

/** The picture sizes those networks take, each once, in the networks' order: what Design Studio is asked to draw. */
export function reviewPostSizes(
  networks: readonly ReviewPostNetwork[],
): { width: number; height: number }[] {
  const out: { width: number; height: number }[] = [];
  for (const n of networks)
    if (!out.some((s) => s.width === n.width && s.height === n.height))
      out.push({ width: n.width, height: n.height });
  return out;
}

const clockOf = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/**
 * When a review's post goes on its network: the plan's next open place when one is within `withinDays`, so it takes
 * the place a post would have had; otherwise the soonest day from tomorrow on which the network has fewer than the
 * most a day (decision 21), at the plan's time that day, an hour later (then earlier) while another post on the
 * network is within the hour, inside the hours AI picks posts between (decision 24). A busy calendar is filled two weeks ahead, and a thank-you can't wait that long. Null
 * when no day in `days` has room: the post waits with no day for a person to give it one.
 */
export function reviewPostAt(input: {
  readonly network: PostingNetwork;
  readonly plan: NetworkPlan;
  /** The plan's open places, soonest first (schedule.ts's openSlots). */
  readonly slots: readonly Slot[];
  /** Every post on the calendar. */
  readonly taken: readonly TakenPost[];
  readonly timeZone: string;
  readonly now: number;
}): number | null {
  const { network, plan, timeZone, now } = input;
  const today = localDateOf(now, timeZone);
  const soon = addDays(today, REVIEW_POSTS.withinDays);
  const open = input.slots.find((s) => s.network === network && s.date <= soon && s.at > now);
  if (open) return open.at;
  const busy = input.taken.flatMap((t) => {
    if (t.network !== network || t.postAt === null || t.state === 'skipped') return [];
    const at = new Date(t.postAt).getTime();
    if (!Number.isFinite(at)) return [];
    const p = zonedParts(at, timeZone);
    return [{ date: localDateOf(at, timeZone), minutes: p.hour * 60 + p.minute }];
  });
  for (let d = 1; d <= REVIEW_POSTS.days; d++) {
    const date = addDays(today, d);
    const day = busy.filter((b) => b.date === date);
    if (day.length >= CALENDAR.perDayMost) continue;
    const planned =
      plan.mode === 'mine' ? (plan.week[weekdayOf(date)]?.[0] ?? plan.time) : plan.time;
    // AI picks keeps to the hours the plan posts between (decision 24); I pick, to the day's ordinary hours.
    const [low, high] =
      plan.mode === 'ai'
        ? [parseClock(plan.from), parseClock(plan.to)]
        : [REVIEW_POSTS.earliestHour * 60, REVIEW_POSTS.latestHour * 60];
    const start = Math.min(Math.max(Math.floor(parseClock(planned) / 60) * 60, low), high);
    const hours: number[] = [];
    for (let m = start; m <= high; m += 60) hours.push(m);
    for (let m = start - 60; m >= low; m -= 60) hours.push(m);
    const free = hours.find((m) =>
      day.every((b) => Math.abs(b.minutes - m) >= CALENDAR.windowLeastMinutes),
    );
    if (free !== undefined) return localInstant(date, clockOf(free), timeZone);
  }
  return null;
}

/**
 * What the writer is told the post is about, as a person's "My direction" is (`ask`, at most `CALENDAR.askMost`):
 * a thank-you for the review, which the picture already shows, never a copy of it, and never a word of theirs
 * changed or added to.
 */
export function reviewPostAsk(r: {
  readonly firstName: string | null;
  readonly body: string;
  readonly provider: 'google' | 'own';
}): string {
  const who = r.firstName ?? 'a customer';
  const where = r.provider === 'google' ? 'on Google' : 'on our review page';
  const head = `Thank ${who} for the 5-star review they left ${where}. The picture already shows it, so don’t copy it out: say what it means to us, in our voice, and quote no more than a few of their words, exactly. Their review:`;
  const room = CALENDAR.askMost - head.length - 3;
  return `${head} “${reviewQuoteShown(r.body, Math.min(REVIEW_POSTS.quoteMost, room))}”`;
}
