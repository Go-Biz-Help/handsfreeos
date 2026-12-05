/**
 * Add-on ideas (HANDSFREEOS_ADDON_TEAMWORK_IMPLEMENTATION_PLAN.md, round 2): what each add-on's AI leaves for the
 * team, the limits it works under, and the words Home, each add-on's Ideas list and Settings → Usage show. Browser-safe:
 * the web and the worker read the same words and numbers.
 *
 * An idea is kept in app.addon_ideas (20261027040700). Only the worker writes one (`addon_idea.keep`); people answer
 * it with Yes (`addon_idea.yes`, which runs what it suggests as them) or Not now (`addon_idea.not_now`). Someone sees
 * one only while they hold its add-on's permission and can see everything it was made from.
 */
import { money } from '../money/format';

/**
 * The starting limits from the plan, in one place so they're easy to change (the plan's section 8). Some are only read
 * once add-ons' AIs run (round 3).
 */
export const IDEA_LIMITS = {
  /** Looks one add-on's AI takes in one business in a day. */
  looksPerAddonPerDay: 12,
  /** Tool calls in one look. */
  toolCallsPerLook: 25,
  /** Ideas one look may leave. */
  ideasPerLook: 3,
  /** Hand-offs between AIs behind one idea. */
  handOffsPerIdea: 3,
  /** Pushes for urgent ideas one add-on sends one person in a day. */
  urgentPushesPerDay: 2,
  /** Days an unanswered idea waits before it goes. */
  expiresAfterDays: 14,
  /** Days an answered idea stays in its Ideas list, and keeps the AI from suggesting the same again. */
  answeredDaysShown: 30,
  /** The most of another add-on's brief an AI reads. */
  briefChars: 4000,
} as const;

/** The $1 a day for ideas, until the business changes it (`ai_ideas_daily_cap_cents`). */
export const DEFAULT_AI_IDEAS_DAILY_CAP_CENTS = 100;
/** The most it can be set to: the column's own bound, as the daily AI limit's is. */
export const MAX_AI_IDEAS_DAILY_CAP_CENTS = 100_000_000;

/** Where an idea stands. */
export const ADDON_IDEA_STATES = ['new', 'done', 'not_now', 'expired', 'failed'] as const;
export type AddonIdeaState = (typeof ADDON_IDEA_STATES)[number];

/** The rules a client branches on when answering an idea is refused. */
export const ADDON_IDEA_RULES = {
  /** Someone already answered it, or it went. */
  answered: 'addon_idea_answered',
  /** What it suggests isn't something the add-on may ask for any more. */
  actionGone: 'addon_idea_action_gone',
  /** The add-on's ideas are switched off here. */
  off: 'addon_ideas_off',
} as const;

/** Home's card, each add-on's Ideas list, its switch and the cap: the same words on every screen. */
export const ADDON_IDEA_WORDS = {
  homeTitle: 'Ideas from your add-ons',
  homeDetail: 'Your add-ons’ AIs noticed these. Say yes, and it’s done as you.',
  /** Each add-on's own page of them, in its menu: "AI ideas", since an add-on may have ideas of its own (posts). */
  listTitle: 'AI ideas',
  listDetail: (addon: string) =>
    `What ${addon}’s AI noticed and suggests. Yes does it as you; Not now sets it aside.`,
  empty: (addon: string) =>
    `No ideas from ${addon} yet. Its AI leaves one here when it notices something.`,
  answeredTitle: 'Answered in the last 30 days',
  ifYes: (what: string) => `If you say yes: ${what}`,
  steps: 'How it came about',
  yes: 'Yes',
  gotIt: 'Got it',
  notNow: 'Not now',
  urgent: 'Soon',
  from: (addon: string) => `From ${addon}`,
  answered: {
    done: 'Done',
    not_now: 'Set aside',
    expired: 'Went unanswered',
    failed: 'Couldn’t be done',
  } satisfies Record<Exclude<AddonIdeaState, 'new'>, string>,
  answeredBy: (state: string, who: string | null) => (who ? `${state} by ${who}` : state),
  didIt: (what: string) => `Done: ${what}`,
  setAside: 'Set aside. Its AI won’t suggest it again for a month.',
  gone: 'Someone already answered that idea.',
  paused: (capCents: number) =>
    `Ideas are paused until tomorrow. Today’s ${money(capCents)} for ideas is used up. Change it in Settings → Billing & Usage.`,
  off: (addon: string) =>
    `${addon}’s AI isn’t leaving ideas here. Turn them back on in its settings on the Add-ons page.`,
  // The switch, in each add-on's settings.
  switchLabel: 'Ideas from its AI',
  switchDetail:
    'Its AI looks around the business and leaves ideas on Home and in its Ideas list. It never contacts a customer or spends money without your Yes.',
  switched: (addon: string, on: boolean) =>
    on ? `${addon}’s AI will leave ideas again.` : `${addon}’s AI won’t leave ideas any more.`,
} as const;

/** The cap's words, on Settings → Billing & Usage beside the daily AI limit. */
export const AI_IDEAS_CAP_WORDS = {
  title: 'Ideas from add-ons',
  detail:
    'What your add-ons’ AIs may spend in a day looking around and leaving ideas. It’s part of the daily AI limit, not added to it. When it’s reached, ideas pause until midnight.',
  label: 'Spend up to',
  perDay: 'a day on ideas',
  today: (spentCents: number, capCents: number) =>
    `${money(spentCents)} of ${money(capCents)} used on ideas today`,
  saved: (capCents: number) =>
    capCents === 0
      ? 'Your add-ons’ AIs won’t look for ideas until you raise this.'
      : `Your add-ons’ AIs can now spend up to ${money(capCents)} a day on ideas.`,
  refused: 'Type an amount, like 1.',
} as const;

/** Whether today's ideas money is used up. */
export const ideasPaused = (spentCents: number, capCents: number): boolean =>
  spentCents >= capCents;
