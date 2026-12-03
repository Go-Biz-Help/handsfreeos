/**
 * Waiting for you (docs/outreach.md, decisions 40 and 42): the shapes of the one list, the same in the extension, the
 * web and the phone, and of the operations on it (./ops/waiting.ts). Its words and rules are in ./waiting-words.ts,
 * which the extension reads without these.
 *
 * Browser-safe.
 */
import { z } from 'zod';
import { AskShown } from './asks';
import { clipLine } from './live';
import { PUSH_MODE_KEYS, WheelsState, WorkingHours } from './automation';
import { REQUEST_ANSWER_KEYS } from './checks';
import { FIT_LEVEL_KEYS } from './fit';
import { FRIEND_ANSWER_KEYS } from './limits';
import { PLATFORM_KEYS } from './networks';
import { HandsAsk } from './in-hands';
import { Send } from './sends';
import {
  NEED_CLEARS,
  NEED_STATES,
  NEED_STEPS,
  NOTED_NEED_STEPS,
  REQUEST_HELD,
  type NeedClear,
  type RequestHeld,
} from './waiting-words';

export * from './waiting-words';

export const WaitingInput = z.object({
  workspaceId: z.uuid(),
  /** False answers the counts alone, for a tab's label or a push. */
  items: z.boolean().default(true),
});
export type WaitingInput = z.input<typeof WaitingInput>;

/** A step the extension couldn't do, handed to the person. */
export const WaitingNeed = z.object({
  needId: z.uuid(),
  step: z.enum(NEED_STEPS),
  profileId: z.uuid(),
  postId: z.uuid().nullable(),
  sendId: z.uuid().nullable(),
  /** The network it's on: their profile's. Its words and its link are that network's. */
  platform: z.enum(PLATFORM_KEYS),
  /**
   * Who, and where to do it, on their network: the post, the chat, or else their page there (`needUrlOf`). Null only
   * for one whose profile has no address on its network.
   */
  name: z.string(),
  url: z.string().nullable(),
  /** Why it couldn't, in the extension's words. */
  why: z.string(),
  /**
   * For a message that didn't go: its words, and the chat when it's known. For a comment that didn't (decision 92):
   * its words.
   */
  text: z.string().nullable(),
  threadKey: z.string().nullable(),
  /** The last time it couldn't. */
  seenAt: z.iso.datetime(),
  /**
   * The problem report the extension sent with it (decision 142): HandsFreeOS staff open it from the card. Null for
   * one from before, or a message that didn't go. Reports go after 30 days, so it may be gone.
   */
  reportId: z.uuid().nullable(),
});
export type WaitingNeed = z.output<typeof WaitingNeed>;

const HELD_KEYS = Object.keys(REQUEST_HELD) as [RequestHeld, ...RequestHeld[]];

/** A friend request the person got that didn't fit a playbook, or isn't Today's to confirm: theirs to decide. */
export const WaitingRequest = z.object({
  profileId: z.uuid(),
  name: z.string(),
  url: z.string(),
  fit: z.enum(FIT_LEVEL_KEYS),
  /** Why it's theirs to decide (`requestWhy`). */
  why: z.array(z.string()),
  /** It fits well, but isn't Today's to confirm: why not (no playbook in use, or Don't pitch). */
  held: z.enum(HELD_KEYS).nullable(),
  /** When they asked. */
  since: z.iso.datetime(),
  mutualFriends: z.number().int().nullable(),
  /** What the AI says to do with it (decision 136), once it's read them: Confirm or Delete stands out for it. */
  said: z.enum(REQUEST_ANSWER_KEYS).nullable().default(null),
});
export type WaitingRequest = z.output<typeof WaitingRequest>;

export const WaitingItem = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('ask'), at: z.iso.datetime(), ask: AskShown }),
  z.object({ kind: z.literal('reply'), at: z.iso.datetime(), send: Send }),
  z.object({ kind: z.literal('message'), at: z.iso.datetime(), send: Send }),
  z.object({ kind: z.literal('need'), at: z.iso.datetime(), need: WaitingNeed }),
  z.object({ kind: z.literal('request'), at: z.iso.datetime(), request: WaitingRequest }),
]);
export type WaitingItem = z.output<typeof WaitingItem>;

const kind = z.object({
  count: z.number().int().min(0),
  /** When the newest one began to wait: null with none. */
  newestAt: z.iso.datetime().nullable(),
});

export const WaitingOutput = z.object({
  /** Everything waiting: what the icon, the tab and the Live tab show. */
  count: z.number().int().min(0),
  kinds: z.object({ ask: kind, reply: kind, message: kind, need: kind, request: kind }),
  /**
   * Of the messages to OK (`kinds.message`), how many are comments on posts or answers in groups: Needs you's Comments
   * part (decision 196), the rest its Messages. Left out by servers from before it.
   */
  comments: z.number().int().min(0).default(0),
  /** In the list's order (`WAITING_KIND_KEYS`): empty when only the counts were asked for. */
  items: z.array(WaitingItem),
  /**
   * The asks about people in the person's hands (decision 182, ./in-hands.ts): they wrote back, or the AI would have
   * followed up. Counted in `count`; empty when only the counts were asked for, and left out by builds from before it.
   */
  hands: z.array(HandsAsk).default([]),
  /** Their training wheels, for Approve all's words. */
  wheels: WheelsState,
  /**
   * The networks whose comments wait for an OK under the comments-only hold now (decision 92's 13), while a comment
   * waits: what says whether the hold's note shows (`commentHoldShown`), by each comment's own network. Empty when
   * only the counts were asked for.
   */
  commentHolds: z.array(z.enum(PLATFORM_KEYS)),
  /** How their phone hears of it, their working hours and the business's time zone: the pushes and pop-ups follow them. */
  pushes: z.enum(PUSH_MODE_KEYS),
  hours: WorkingHours,
  timezone: z.string(),
});
export type WaitingOutput = z.output<typeof WaitingOutput>;

/** The extension couldn't do a step on the person's list: it's handed to them. */
export const NeedNoteInput = z.object({
  workspaceId: z.uuid(),
  step: z.enum(NOTED_NEED_STEPS),
  profileId: z.uuid(),
  postId: z.uuid().nullable().default(null),
  name: z.string().trim().min(1).max(200),
  /** Where to do it: kept when it's on their profile's network, else their page there is, never refused. */
  url: z.string().trim().max(500).nullable().default(null),
  /** Why, in the extension's words: cut short, never refused. */
  why: z
    .string()
    .trim()
    .min(1)
    .transform((w) => clipLine(w)),
  /** The problem report it sent of the page (decision 142), for HandsFreeOS staff to open from Needs you. */
  reportId: z.uuid().nullable().default(null),
});
export type NeedNoteInput = z.input<typeof NeedNoteInput>;
export const NeedNoteOutput = z.object({
  /** Null when the person let the same step go lately: nothing is kept. */
  needId: z.uuid().nullable(),
  /** New to the list: the person hears of it as their pushes say. */
  fresh: z.boolean(),
});

const CLEAR_KEYS = Object.keys(NEED_CLEARS) as [NeedClear, ...NeedClear[]];

/** The person did a step themselves, or let it go. */
export const NeedClearInput = z.object({
  workspaceId: z.uuid(),
  needId: z.uuid(),
  how: z.enum(CLEAR_KEYS),
});
export type NeedClearInput = z.input<typeof NeedClearInput>;
export const NeedClearOutput = z.object({
  needId: z.uuid(),
  /** `open` when the extension couldn't do it again after the person pressed: it stays. */
  state: z.enum(NEED_STATES),
});

/** The most steps Retry all tries again at once: every one Steps it needs you for lists, and more. */
export const NEED_RETRY_MOST = 100;

/**
 * Retry, or Retry all, on steps handed to the person (decisions 132 and 145), from the web, the phone, the Assistant,
 * and the extension on its own after an update: the steps by their ids, or with none named every one that can be.
 */
export const NeedRetryInput = z.object({
  workspaceId: z.uuid(),
  needIds: z.array(z.uuid()).min(1).max(NEED_RETRY_MOST).nullable().default(null),
  /**
   * Whether messages and comments that didn't go are tried again too. False for the extension's own Retry all after an
   * update (decision 145): one that went after all would go twice, so those wait for the person's press; but one that
   * surely went nowhere (its box never found, or nothing sent: decision 200) goes again even so.
   */
  sends: z.boolean().default(true),
});
export type NeedRetryInput = z.input<typeof NeedRetryInput>;
export const NeedRetryOutput = z.object({
  /**
   * Each tried again: its step, and when it may go at the soonest (a message or comment that didn't go, a few minutes
   * apart), or when it went back on Today's list (any other step).
   */
  retried: z.array(z.object({ needId: z.uuid(), at: z.iso.datetime() })),
  /** Those that couldn't be: done since, a newer message to them waits already, or a step with nothing to go on. */
  passed: z.number().int().min(0),
});
export type NeedRetryOutput = z.output<typeof NeedRetryOutput>;

/** The person set a friend request aside: off Waiting for you until they ask again. */
export const RequestSetAsideInput = z.object({ workspaceId: z.uuid(), profileId: z.uuid() });
export type RequestSetAsideInput = z.input<typeof RequestSetAsideInput>;
export const RequestSetAsideOutput = z.object({ profileId: z.uuid() });

/** The person's Confirm or Delete on a friend request they got (decision 136): the extension does it. */
export const RequestAnswerInput = z.object({
  workspaceId: z.uuid(),
  profileId: z.uuid(),
  answer: z.enum(FRIEND_ANSWER_KEYS),
});
export type RequestAnswerInput = z.input<typeof RequestAnswerInput>;
export const RequestAnswerOutput = z.object({
  profileId: z.uuid(),
  answer: z.enum(FRIEND_ANSWER_KEYS),
});
