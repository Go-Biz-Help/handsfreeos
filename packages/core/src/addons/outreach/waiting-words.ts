/**
 * Waiting for you (docs/outreach.md, decisions 40 and 42): the words and rules the web, the phone, the worker and the
 * extension all show and follow, once. One list, the same everywhere, of five kinds:
 *
 * - **Your computer needs you**: something the person asked of their computer from HandsFreeOS (./asks.ts) handed
 *   them a step it can't find, or waits for their password on Facebook. It pushed at once.
 * - **Replies handed over to you**: a reply the extension drafted that waits because it needs the person, with
 *   Replies (b) or (c) (./sends.ts, `handedOver`). Each waits for an OK of its own, never Approve all.
 * - **Messages to OK**: every other message waiting for the person's OK, and comments on good posts where a network's
 *   comments wait at first (decision 92). Approve all OKs them, except one to someone who needs the person, or an
 *   answer to an Alignable post asking for what the business offers (`needsYou`), which waits for an OK of its own
 *   too (`oneByOne`). Needs you shows the comments as a part of their own (decision 196, `COMMENTS_TITLE`), each part
 *   with its own Approve all; the count, the pushes and the extension keep them one kind.
 * - **Steps it needs you for**: a step the extension couldn't do there and then (a button or box it couldn't find, a
 *   different page, the network not taking it, a message that didn't go), handed to the person to do or let go. Each is
 *   marked with its network, in that network's words, and links to their page there (or the post, or the chat).
 * - **Friend requests to decide**: requests the person got in the last two weeks that Today doesn't have them confirm.
 *
 * How the phone hears of it is the person's `pushes` (./automation.ts): one bundled push at most every 2 hours in
 * their working hours (the default), or one for each; a reply handed over always pushes at once. The extension's
 * pop-ups follow the same rule on the computer, and its icon shows the number. Friend requests are never pushed:
 * Facebook tells people of those itself.
 *
 * Browser-safe and without zod of its own, and with nothing from ./sends.ts but its types, so the extension's pages
 * stay small: the schemas are in ./waiting.ts.
 */
import { inWorkingHours, nextInHours, underAPost, type WorkingHours } from './automation';
import type { RequestAnswer } from './checks';
import type { FitLevel } from './fit';
import { networkOfLink, NETWORKS, PLATFORMS, withArticle, type Platform } from './networks';

export const WAITING_KINDS = {
  ask: 'Your computer needs you',
  reply: 'Replies handed over to you',
  message: 'Messages to OK',
  need: 'Steps it needs you for',
  request: 'Friend requests to decide',
} as const;
export type WaitingKind = keyof typeof WAITING_KINDS;
/** The list's order. */
export const WAITING_KIND_KEYS = [
  'ask',
  'reply',
  'message',
  'need',
  'request',
] as const satisfies readonly WaitingKind[];
/**
 * What pushes and pop-ups tell of. Friend requests aren't: Facebook tells people of those itself. Nor is an ask that
 * needs the person (./asks.ts): it pushed at once on its own, and the computer it's on shows its own pop-up.
 */
export const NUDGE_KINDS = ['reply', 'message', 'need'] as const satisfies readonly WaitingKind[];
/**
 * What the bundled push tells of: messages and needs. A reply handed over pushed at once on its own (owner answer 15),
 * so it's never told again in a bundle, nor makes one go.
 */
export const BUNDLE_KINDS = ['message', 'need'] as const satisfies readonly WaitingKind[];

/** What the extension was doing: Today's kind for a step, or a message that didn't go. */
export const NEED_STEPS = ['confirm', 'friend_request', 'warm_up', 'comment', 'message'] as const;
export type NeedStep = (typeof NEED_STEPS)[number];
/** The steps the extension notes itself: a message that didn't go is HandsFreeOS's own (`outreach.send.done`). */
export const NOTED_NEED_STEPS = ['confirm', 'friend_request', 'warm_up', 'comment'] as const;
export const NEED_STATES = ['open', 'done', 'dismissed'] as const;
export type NeedState = (typeof NEED_STATES)[number];
/** How a person clears one: they did it, or let it go. */
export const NEED_CLEARS = { done: 'I did it', dismissed: 'Let it go' } as const;
export type NeedClear = keyof typeof NEED_CLEARS;

/** A need leaves the list a week after the extension last couldn't do it. */
export const NEED_SHOWN_DAYS = 7;
/** After Let it go, the same step for the same person isn't handed over again for a week. */
export const NEED_QUIET_DAYS = 7;
/**
 * An open need off the list (not seen for `NEED_SHOWN_DAYS`) this many days more goes (the worker's
 * `outreach.live_prune`): noted again after that, it's a new one, as it would be anyway.
 */
export const NEED_GONE_DAYS = 7;
/** Requests that came in the last two weeks. */
export const REQUEST_SHOWN_DAYS = 14;
/** Needs and requests listed (each counted in full); messages are listed up to `SENDS_MOST`. */
export const WAITING_SHOWN_MOST = 50;
/** Why a need couldn't be done, at most. */
export const NEED_WHY_MOST = 300;
/** The bundled push goes at most this often. */
export const BUNDLE_HOURS = 2;
/** It waits this long after the first new thing, to gather the rest into one. */
export const BUNDLE_GATHER_MINUTES = 10;
/** The extension's pop-ups at once with "one for each"; more go as one. */
export const EACH_POPUPS_MOST = 3;
/** The extension asks again this often with nothing heard on the live channel. */
export const WAITING_REFRESH_MINUTES = 10;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/**
 * A message that waits for an OK of its own: a reply handed over, or one to someone who needs the person, or a forum
 * answer.
 */
export const oneByOne = (send: {
  readonly handedOver: boolean;
  readonly needsYou: string | null;
}): boolean => send.handedOver || send.needsYou !== null;

/**
 * How many messages Approve all OKs, for its button: those listed that can go together, or, when more wait than are
 * listed, all the messages less those listed that wait on their own. Needs you on the web says it.
 */
export function approveAllCount(
  items: readonly {
    readonly kind: string;
    readonly send?: { readonly handedOver: boolean; readonly needsYou: string | null };
  }[],
  messages: number,
): number {
  const sends = items.filter((item) => item.kind === 'message' && item.send);
  const alone = sends.filter((item) => oneByOne(item.send!)).length;
  return Math.max(sends.length - alone, messages - alone);
}

/** Under a group cut short: "And 3 more: the oldest are listed first." Messages wait oldest first, the rest newest. */
export function moreWords(kind: WaitingKind, more: number): string {
  const first = kind === 'reply' || kind === 'message' ? 'oldest' : 'newest';
  return `And ${more.toLocaleString('en-US')} more: the ${first} are listed first.`;
}

/** What I did it or Let it go did: off the list, or still there when the extension couldn't do it again since. */
export function needClearedWords(how: NeedClear, state: NeedState): string {
  if (state === 'open')
    return 'The extension couldn’t do it again after you pressed, so it still waits for you.';
  return how === 'done'
    ? 'Done. It’s off your list.'
    : 'Let go. It won’t be handed to you for a week.';
}

/**
 * Retry, and Retry all, on a step handed to the person (decisions 132 and 145): a message or comment that didn't go goes
 * again, OK'd as it was, each a few minutes after the one before; any other step (a friend or connection request, a
 * confirm, a like before a request, a comment the extension writes itself) goes back on Today's list for the
 * extension's next go, ahead of new ones, and the list does them one at a time.
 */
export const NEED_RETRY = { one: 'Retry', all: 'Retry all' } as const;
/** The least and most minutes between one send tried again and the next: a person's pace, at random. */
export const RETRY_GAP_MINUTES = { least: 3, most: 7 } as const;
/**
 * A step put back on Today's list (decision 145) stays on it this long at most: off Steps it needs you for meanwhile.
 * Neither done nor handed back by then, it waits for the person again.
 */
export const NEED_RETRY_DAYS = 3;

/**
 * A step that didn't go goes back on its network's list on its own (decision 200) this many hours after: the next
 * day's go, whoever's computer works. Nobody presses Retry.
 */
export const NEED_AUTO_RETRY_HOURS = 20;
/**
 * It's tried again each day for this many days from the first time it didn't go (decision 200), and a message or
 * comment that went nowhere this many times at most. Still not done by then, it's let go on its own: never handed to
 * the person, as nothing they'd do by hand would go either (a network's limit, a page gone).
 */
export const NEED_AUTO_RETRY_DAYS = 5;

/**
 * Whether a message or comment that didn't go surely went nowhere, by the extension's own words for it (decision 200):
 * the comment's box was never found (what was typed, if anything, was taken out again), or it said nothing was sent.
 * Only those go again on their own: one that may have gone, sent again, would go twice, so it waits for the person.
 */
export const wentNowhere = (step: NeedStep, why: string | null | undefined): boolean => {
  const said = (why ?? '').trim().toLowerCase().replace(/'/g, '’');
  if (step === 'comment') return said.startsWith('couldn’t find the post’s own box');
  if (step === 'message') return /\bnothing was sent\b|\bsent nothing\b/.test(said);
  return false;
};

/**
 * The day's feed line when a step is let go on its own (decision 200), after its days of tries: "Let go of the friend
 * request to Dana Reyes on Facebook: it didn’t go in 5 days of tries (Facebook didn’t take it)."
 */
export function letGoLine(step: NeedStep, name: string, platform: Platform, why: string): string {
  const what: Record<NeedStep, string> = {
    confirm: `answering ${name}’s request`,
    friend_request: `the ${NETWORKS[platform].words.friendRequest} to ${name}`,
    warm_up: `liking ${name}’s post`,
    comment: `the comment on ${name}’s post`,
    message: `the message to ${name}`,
  };
  const said = why.trim().replace(/[.\s]+$/, '');
  return `Let go of ${what[step]} on ${NETWORKS[platform].name}: it didn’t go in ${NEED_AUTO_RETRY_DAYS} days of tries${said ? ` (${said})` : ''}.`;
}

/** Why a step tried again is on Today's list (decision 145), first among its reasons. */
export const RETRIED_WHY = 'Trying again: it didn’t go before';

/** The steps Today's list takes back (decision 145): all but a message, which goes again through its send. */
export const LIST_RETRY_STEPS = ['confirm', 'friend_request', 'warm_up', 'comment'] as const;

/**
 * Whether a step handed to the person can be tried again: a message or comment that didn't go, with its words; or a
 * step Today's list takes back, a comment with its post.
 */
export const needRetryable = (need: {
  readonly step: NeedStep;
  readonly sendId: string | null;
  readonly postId?: string | null;
}): boolean =>
  need.sendId !== null
    ? need.step === 'message' || need.step === 'comment'
    : need.step === 'confirm' ||
      need.step === 'friend_request' ||
      need.step === 'warm_up' ||
      (need.step === 'comment' && (need.postId ?? null) !== null);

/**
 * What Retry or Retry all did: how many go again, and how many couldn't, as it was done since or one already waits.
 * Messages go a few minutes apart, and the rest from Today's list, so it's always "on the extension's next go".
 */
export function retriedWords(retried: number, passed: number): string {
  const n = (count: number) => count.toLocaleString('en-US');
  const going =
    retried === 0
      ? 'Nothing to try again.'
      : retried === 1
        ? 'Trying it again on the extension’s next go.'
        : `Trying ${n(retried)} again on the extension’s next go, one at a time.`;
  if (!passed) return going;
  return `${going} ${n(passed)} ${passed === 1 ? 'wasn’t' : 'weren’t'} tried again: it was done since, or a newer message to them waits already.`;
}

/** Why the extension couldn't do a step, as a need shows it: its own words, with a capital to start. */
export const needWhyWords = (why: string): string =>
  why ? `${why[0]!.toUpperCase()}${why.slice(1)}` : why;

/**
 * HandsFreeOS staff only (decision 142): a need's link to the problem report the extension sent of the page, with what
 * the AI helper found. Shown to those who read the support desk's Problem reports, never to the business.
 */
export const NEED_REPORT_WORDS = 'See what it saw';

/** Where it opens: the report on the support desk. */
export const needReportHref = (reportId: string): string => `/admin/problems/${reportId}`;

/** A chat in Messenger, by the number in its link (`threadKey`): where to answer them. Null without one. */
export const messengerChatUrl = (threadKey: string | null): string | null =>
  threadKey ? `https://www.facebook.com/messages/t/${encodeURIComponent(threadKey)}` : null;

/**
 * What each network calls the steps that connect, either side of the person's name, where its kit's words don't say
 * it: saying yes to their ask on its own buttons (LinkedIn's Accept and Ignore), and asking to connect where "Send a
 * friend request" doesn't fit (a follow on Instagram).
 */
const NEED_CONNECT: Readonly<
  Record<
    Platform,
    { readonly confirm: readonly [string, string]; readonly request?: readonly [string, string] }
  >
> = {
  facebook: { confirm: ['Confirm or delete ', '’s friend request yourself'] },
  linkedin: { confirm: ['Accept or ignore ', '’s invitation to connect yourself'] },
  instagram: {
    confirm: ['Confirm or delete ', '’s follow request yourself'],
    request: ['Follow ', ' yourself'],
  },
  alignable: { confirm: ['Accept ', '’s connection request yourself'] },
  threads: {
    confirm: ['Confirm or delete ', '’s follow request yourself'],
    request: ['Follow ', ' yourself'],
  },
  x: {
    confirm: ['Accept or decline ', '’s follow request yourself'],
    request: ['Follow ', ' yourself'],
  },
};

/**
 * A step handed over, in its network's words, either side of the person's name, so a screen can put the name, the
 * person menu's button (decision 91), between the two parts: ["Send ", " a connection request yourself"] on Alignable.
 */
export function needTitleAround(step: NeedStep, platform: Platform): readonly [string, string] {
  switch (step) {
    case 'confirm':
      return NEED_CONNECT[platform].confirm;
    case 'friend_request':
      return (
        NEED_CONNECT[platform].request ?? [
          'Send ',
          ` ${withArticle(NETWORKS[platform].words.friendRequest)} yourself`,
        ]
      );
    case 'warm_up':
      return ['Like a post of ', '’s yourself'];
    case 'comment':
      return ['Comment on ', '’s post yourself'];
    case 'message':
      return ['Send ', ' the message yourself'];
  }
}

/**
 * "Confirm or delete Dana Reyes’s friend request yourself" on Facebook, "Send Dana Reyes an invitation to connect
 * yourself" on LinkedIn, "Follow Dana Reyes yourself" on Instagram: each network's own words.
 */
export function needTitle(step: NeedStep, name: string, platform: Platform): string {
  const [before, after] = needTitleAround(step, platform);
  return `${before}${name}${after}`;
}

/** A need's link, at most: as the database keeps it. */
const NEED_URL_MOST = 500;

/**
 * Where a step handed over opens (decision 42): the first address given that's on the person's own network (the
 * extension's, a comment's post, a message's chat), or else their page there, so every step links to where it's
 * done. Never an address on another network, which would open the wrong site. Null only with none on it.
 */
export function needUrlOf(
  platform: Platform,
  ...links: readonly (string | null | undefined)[]
): string | null {
  for (const link of links) {
    const url = link?.trim();
    if (url && url.length <= NEED_URL_MOST && networkOfLink(url) === platform) return url;
  }
  return null;
}

/**
 * A step handed over's address when it's their page, for the person menu's Open on {Network} (decision 91): never a
 * comment's or a like's post, nor a message's, which may be the chat. Null for those, and for an address on a network
 * the add-on doesn't know; the menu then takes their page from where they stand (`outreach.profile.marks`).
 */
export function needPageOf(need: {
  readonly url: string | null;
  readonly postId: string | null;
  readonly step: NeedStep;
}): string | null {
  if (need.postId !== null || need.step === 'message') return null;
  return need.url && networkOfLink(need.url) ? need.url : null;
}

/** Why a request that fits well is still the person's to decide, rather than Today's to confirm. */
export const REQUEST_HELD = {
  no_playbook: 'Fits, but the business has no playbook in use yet',
  dont_pitch: 'On Don’t pitch, or tagged Friend or family: yours to decide',
} as const;
export type RequestHeld = keyof typeof REQUEST_HELD;

/** What the AI says to do with a request (decision 136), before its line on why. */
export const REQUEST_SAID = {
  confirm: 'The AI says confirm',
  delete: 'The AI says delete',
  ask: 'The AI isn’t sure',
} as const satisfies Record<RequestAnswer, string>;

/**
 * Where the AI's read of a request stands (decision 136): it said (`read`), it's still to read them (`reading`, shown
 * once a day has gone by), it couldn't read them (`failed`), or it doesn't read them (`off`: all go one way, they're
 * on Don't pitch, or the network's requests are the person's).
 */
export type RequestRead = 'read' | 'reading' | 'failed' | 'off';

/** How long a new request waits off the list for the AI's read (decision 136) before it shows without one. */
export const REQUEST_READ_DAYS = 1;

/** Why one the AI would delete waits for the person instead (decision 136). */
export const REQUEST_KEPT = {
  never: 'It never deletes someone in Contacts, kept, chatted with, or a partner',
  no_playbook: 'With no playbook in use, it deletes nobody',
} as const;
export type RequestKept = keyof typeof REQUEST_KEPT;

/** The person's own press on a request (decision 136), as Today's step says it. */
export const REQUEST_PRESSED_WHY = {
  confirm: 'You pressed Confirm',
  delete: 'You pressed Delete',
} as const;

/**
 * Why a friend request is the person's to decide: what the AI said and why (decision 136), or where its read stands;
 * else how they fit, or that nothing does.
 */
export function requestWhy(
  reasons: readonly string[],
  level: FitLevel,
  held: RequestHeld | null = null,
  ai: {
    readonly read: RequestRead;
    readonly said: RequestAnswer | null;
    readonly why: string | null;
    readonly kept?: RequestKept | null;
  } = { read: 'off', said: null, why: null },
): string[] {
  if (ai.read === 'read' && ai.said) {
    const said = ai.why ? `${REQUEST_SAID[ai.said]}: ${ai.why}` : REQUEST_SAID[ai.said];
    return [said, ...(ai.kept ? [REQUEST_KEPT[ai.kept]] : [])];
  }
  if (ai.read === 'reading') return ['The AI hasn’t read their profile yet'];
  if (ai.read === 'failed') return ['The AI couldn’t read their profile'];
  const why = [...reasons];
  if (held) why.push(REQUEST_HELD[held]);
  else if (level !== 'skip' && !reasons.length)
    why.push('Nothing on their profile fits a playbook');
  return why;
}

/** "Nothing waits for you." · "1 thing waits for you." · "5 things wait for you." */
export function waitingWords(count: number): string {
  if (count <= 0) return 'Nothing waits for you.';
  return count === 1
    ? '1 thing waits for you.'
    : `${count.toLocaleString('en-US')} things wait for you.`;
}

/** The extension's icon: nothing for none, the number up to 99, then "99+". */
export const badgeText = (count: number): string =>
  count <= 0 ? '' : count > 99 ? '99+' : String(Math.floor(count));

/** How many of each kind wait, and when the newest of each began to. */
export type WaitingKinds = Record<
  WaitingKind,
  { readonly count: number; readonly newestAt: string | null }
>;

export const NO_KINDS: WaitingKinds = {
  ask: { count: 0, newestAt: null },
  reply: { count: 0, newestAt: null },
  message: { count: 0, newestAt: null },
  need: { count: 0, newestAt: null },
  request: { count: 0, newestAt: null },
};

/** Everything waiting. */
export const waitingCount = (kinds: WaitingKinds): number =>
  kinds.ask.count +
  kinds.reply.count +
  kinds.message.count +
  kinds.need.count +
  kinds.request.count;

/** What the bundled push tells of: messages and needs, not replies handed over (they pushed on their own). */
export const nudgeCount = (kinds: WaitingKinds): number =>
  BUNDLE_KINDS.reduce((n, kind) => n + kinds[kind].count, 0);

/** When the newest message or need began to wait (reached HandsFreeOS): null with none. */
export function newestNudgeAt(kinds: WaitingKinds): number | null {
  const times = BUNDLE_KINDS.map((kind) => kinds[kind].newestAt)
    .filter((at): at is string => at !== null)
    .map((at) => Date.parse(at));
  return times.length ? Math.max(...times) : null;
}

export interface BundleTiming {
  readonly now: number;
  /** When the person last got the bundled push. */
  readonly lastAt: number | null;
  readonly hours: WorkingHours;
  readonly timeZone: string;
}

/**
 * When the bundled push about something new should go: 10 minutes on, to gather the rest, and no sooner than 2 hours
 * after the last one; moved to the start of the person's next working hours when that falls outside them.
 */
export function bundleAt({ now, lastAt, hours, timeZone }: BundleTiming): number {
  const at = Math.max(
    now + BUNDLE_GATHER_MINUTES * MINUTE,
    lastAt === null ? -Infinity : lastAt + BUNDLE_HOURS * HOUR,
  );
  return nextInHours(hours, timeZone, at) ?? at;
}

/** Whether the bundled push may go now: in working hours, and 2 hours or more after the last one. */
export const bundleDue = ({ now, lastAt, hours, timeZone }: BundleTiming): boolean =>
  inWorkingHours(hours, timeZone, now) && (lastAt === null || now - lastAt >= BUNDLE_HOURS * HOUR);

const things = (n: number, one: string, many: string) =>
  n === 1 ? `1 ${one}` : `${n.toLocaleString('en-US')} ${many}`;

/**
 * Where the words are read (decision 146): the phone's push says "Tap to…", the extension's pop-up on the computer
 * "Click to…". Either opens Needs you, so the words never name a page.
 */
export type PushOn = 'phone' | 'computer';
const press = (on: PushOn) => (on === 'computer' ? 'Click' : 'Tap');

/**
 * A push's title (decision 146): the network and what happened, short enough that a phone never cuts it ("LinkedIn
 * message to OK"); "Message to OK" when the network isn't known.
 */
const titleOn = (platform: Platform | null, what: string): string =>
  platform ? `${PLATFORMS[platform]} ${what}` : `${what[0]!.toUpperCase()}${what.slice(1)}`;

/**
 * The bundled push (decision 146), messages first: "5 messages to OK", "And 2 steps for you. Tap to see them."; null
 * with nothing to tell. Replies handed over aren't in it, since each pushed at once on its own, unless `withReplies`
 * (the extension's first look after a sign-in, which tells of all that was there).
 */
export function bundlePushWords(
  kinds: WaitingKinds,
  withReplies = false,
  on: PushOn = 'phone',
): { title: string; body: string } | null {
  const messages = kinds.message.count + (withReplies ? kinds.reply.count : 0);
  const needs = kinds.need.count;
  if (messages)
    return {
      title: `${things(messages, 'message', 'messages')} to OK`,
      body: needs
        ? `And ${things(needs, 'step', 'steps')} for you. ${press(on)} to see them.`
        : `${press(on)} to OK, change or skip ${messages === 1 ? 'it' : 'them'}.`,
    };
  if (needs)
    return {
      title: `${things(needs, 'step', 'steps')} for you`,
      body:
        needs === 1
          ? `The extension couldn’t do it. Do it yourself, or let it go. ${press(on)} to see it.`
          : `The extension couldn’t do them. Do them yourself, or let them go. ${press(on)} to see them.`,
    };
  return null;
}

/** What pushes on its own with "one for each": a message or comment to OK, or a step handed to the person. */
export type EachPush =
  | {
      readonly kind: 'message' | 'comment';
      readonly name: string;
      /** The network it goes out on: null when it isn't known, and the title then names none. */
      readonly platform: Platform | null;
    }
  | {
      readonly kind: 'need';
      readonly name: string;
      readonly step: NeedStep;
      readonly platform: Platform;
    };

/**
 * A push for one message, comment or need, with "one for each" (decision 146): the network and what happened in the
 * title, who in the body, and what a tap does. "LinkedIn message to OK" / "To Dana Reyes. Tap to OK, change or skip
 * it."; a need says what to do in its network's words, never the extension's reason, which Needs you shows: "LinkedIn
 * step for you" / "Send Dana Reyes an invitation to connect yourself, or let it go. Tap to open it."
 */
export function eachPushWords(
  what: EachPush,
  on: PushOn = 'phone',
): { title: string; body: string } {
  if (what.kind === 'need')
    return {
      title: titleOn(what.platform, 'step for you'),
      body: `${needTitle(what.step, what.name, what.platform)}, or let it go. ${press(on)} to open it.`,
    };
  const ok = `${press(on)} to OK, change or skip it.`;
  return what.kind === 'message'
    ? { title: titleOn(what.platform, 'message to OK'), body: `To ${what.name}. ${ok}` }
    : { title: titleOn(what.platform, 'comment to OK'), body: `On ${what.name}’s post. ${ok}` };
}

/**
 * The push, and the extension's pop-up, for a reply handed over (decision 146): "Facebook reply needs you" / "From
 * Dana Reyes: they sound upset, so the AI’s answer waits for you. Tap to see it."
 */
export function handOverPushWords(
  name: string,
  why: string | null,
  platform: Platform | null = null,
  on: PushOn = 'phone',
): { title: string; body: string } {
  return {
    title: titleOn(platform, 'reply needs you'),
    body: `From ${name}: ${why || 'it isn’t a simple one'}, so the AI’s answer waits for you. ${press(on)} to see it.`,
  };
}

/**
 * Approve all's button: "Approve all 5 messages", or with comments among them (decision 92) "Approve all 5", since
 * they go together.
 */
export const approveAllWords = (count: number, comments = false) =>
  comments
    ? `Approve all ${count.toLocaleString('en-US')}`
    : `Approve all ${count.toLocaleString('en-US')} ${count === 1 ? 'message' : 'messages'}`;

/**
 * Needs you's Comments part (decision 196): the comments on posts and the answers in groups waiting for the OK, apart
 * from the messages. Its heading, and its Approve all's button: "Approve all 30 comments".
 */
export const COMMENTS_TITLE = 'Comments to OK';
export const approveCommentsWords = (count: number) =>
  `Approve all ${count.toLocaleString('en-US')} ${count === 1 ? 'comment' : 'comments'}`;

/**
 * A comment waiting's heading either side of the person's name, so a screen can put the name, the person menu's
 * button (decision 91), between the two parts.
 */
export const COMMENT_TITLE_AROUND = ['Comment on ', '’s post'] as const;
/** A reply in a group waiting's (decision 114), as `COMMENT_TITLE_AROUND`: "Answer Dana Reyes’s question". */
export const GROUP_REPLY_TITLE_AROUND = ['Answer ', '’s question'] as const;

/** The heading either side of the name for what goes under a post: a comment, or a reply in a group. */
export const postTitleAround = (kind: string) =>
  kind === 'group_reply' ? GROUP_REPLY_TITLE_AROUND : COMMENT_TITLE_AROUND;

/**
 * A comment waiting, as Waiting for you heads it, its post's first words above the comment: "Comment on Dana Reyes’s
 * post"; a reply in a group, "Answer Dana Reyes’s question".
 */
export const commentTitle = (name: string, kind = 'comment'): string => {
  const [before, after] = postTitleAround(kind);
  return `${before}${name}${after}`;
};

/**
 * Whether a send waiting is an answer to an Alignable post asking for what the business offers (decision 79): a
 * comment that waits for an OK of its own (`needsYou`, set for nothing else on a comment), which Approve all leaves.
 */
export const forumAnswer = (send: {
  readonly kind: string;
  readonly needsYou: string | null;
}): boolean => send.kind === 'comment' && send.needsYou !== null;

/**
 * Whether Approve all takes a comment among the messages waiting (decision 92), or a reply in a group (decision 114):
 * one that doesn't wait for an OK of its own (`oneByOne`, so never a forum answer). Its button and what it says after are "messages and comments" only then.
 * Today, Waiting for you and the phone all ask it.
 */
export const approveAllTakesComments = (
  sends: readonly {
    readonly kind: string;
    readonly handedOver: boolean;
    readonly needsYou: string | null;
  }[],
): boolean => sends.some((send) => underAPost(send.kind) && !oneByOne(send));

/**
 * Whether Messages to OK says what the comments-only hold is (decision 92's 13): while a comment Approve all takes
 * waits on a network whose hold HandsFreeOS says is on (`outreach.waiting`'s `commentHolds`). Each comment's own
 * network decides, never the training wheels Waiting for you shows; from a server before it said, never.
 */
export function commentHoldShown(
  sends: readonly {
    readonly kind: string;
    readonly handedOver: boolean;
    readonly needsYou: string | null;
    readonly profileUrl: string | null;
  }[],
  holds: readonly Platform[] | undefined,
): boolean {
  if (!holds?.length) return false;
  return sends.some((send) => {
    if (!underAPost(send.kind) || oneByOne(send) || !send.profileUrl) return false;
    const on = networkOfLink(send.profileUrl);
    return on !== null && holds.includes(on);
  });
}

/** Beside Approve all while forum answers wait among the messages: why it leaves them (decision 92). */
export const forumAnswersLeftWords = (count: number): string =>
  `Approve all leaves ${
    count === 1 ? 'the forum answer' : `the ${count.toLocaleString('en-US')} forum answers`
  }: an answer to a post asking for what you offer always waits for an OK of its own.`;

/** Why a message waits for an OK of its own, under it: "Handed over: they sound upset". */
export function oneByOneWords(send: {
  readonly handedOver: boolean;
  readonly needsYou: string | null;
}): string | null {
  if (send.handedOver)
    return `Handed over to you${send.needsYou ? `: ${send.needsYou}` : ': it isn’t a simple one'}.`;
  return send.needsYou ? `It waits for you on its own: ${send.needsYou}.` : null;
}
