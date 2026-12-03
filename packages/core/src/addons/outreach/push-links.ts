/**
 * Where each of Social Outreach's pushes opens (docs/outreach.md, decision 202): straight at what it's about, never a
 * page's first part. The owner, 3 Dec 2026, tapping "Threads comment to OK" and landing on Needs you's In your hands:
 * "every notification should take you directly to what it’s referencing".
 *
 * - **Needs you** (`?view=waiting`): the part the thing waits in (`&part=`, decision 193), and the thing itself
 *   (`&item=`): a message, comment or reply handed over by its send, a step by its need, an ask of the computer by its
 *   ask, and someone in the person's hands by their profile. The bundled push opens the part of what it counts first.
 * - **Today** (`?view=today`): its network (`&net=`, Facebook's too now, so the network picked last on the web never
 *   stands in for it), the part (`&part=`: Your list for
 *   who wrote back, the morning's list, a post asking for what the business offers and a referral) and the row
 *   (`&item=`: the person's profile on the list, or the referral).
 *
 * The addresses stay the old `?view=` ones, which every phone build and the web's forwarding read (decision 59): a
 * build from before `item` opens the right part and leaves the item unmarked. Pages read `item` and bring that card
 * into view, marked for a few seconds. Browser-safe and pure.
 */
import type { Platform } from './networks';
import type { NeedsPart, TodayPart } from './page-parts';
import type { WaitingKinds } from './waiting-words';

const BASE = '/a/outreach';

/** Joins the address's query, leaving out what's empty. */
function at(view: string, query: Readonly<Record<string, string | null | undefined>>): string {
  const params = new URLSearchParams({ view });
  for (const [key, value] of Object.entries(query)) if (value) params.set(key, value);
  return `${BASE}?${params.toString()}`;
}

/** Needs you, at a part and the thing waiting there: `/a/outreach?view=waiting&part=comment&item=<sendId>`. */
export const needsYouHref = (part: NeedsPart | null = null, item: string | null = null): string =>
  at('waiting', { part, item });

/** Today on a network, at a part and a row: `/a/outreach?view=today&net=linkedin&part=list&item=<profileId>`. */
export function todayHref(
  to: {
    readonly net?: Platform | null;
    readonly part?: TodayPart | null;
    readonly item?: string | null;
  } = {},
): string {
  return at('today', {
    net: to.net,
    part: to.part && to.part !== 'overview' ? to.part : null,
    item: to.item,
  });
}

/**
 * The part a bundled push opens (`bundlePushWords`): the messages when it counts any (the comments when they're all
 * comments, decision 196), else the steps; null with neither, for the first with anything.
 */
export function bundlePart(
  kinds: Pick<WaitingKinds, 'message' | 'need'>,
  comments = 0,
): NeedsPart | null {
  const messages = kinds.message.count;
  if (messages) return comments >= messages ? 'comment' : 'message';
  return kinds.need.count ? 'need' : null;
}

/** A thing's id from an address (`?item=`): an id, or null for anything else. */
const ITEM = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const readItem = (s: string | null | undefined): string | null =>
  s && ITEM.test(s) ? s.toLowerCase() : null;
