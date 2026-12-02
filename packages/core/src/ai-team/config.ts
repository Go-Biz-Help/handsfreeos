/**
 * The AI teammate's settings document (`TeammateConfig`, version 1). One teammate per business: skills that
 * switch on and off (reply to leads, answer questions, qualify, book, follow up) on the channels it works,
 * within its hours, autonomy, limits and hand-off rules. Presets only prefill it. Browser-safe, so the
 * builder validates with the same schema the server saves with.
 *
 * Not in here, on purpose: the status (off, training, automatic) and the training-wheels counts. They live
 * on the `ai_teammates` row and only a database function changes them, so restoring a revision never
 * resets progress.
 */
import { z } from 'zod';
import { mergePatch, WeeklyHours } from '../calendar/config';
import { QUIET_FIRST_MESSAGE_WINDOW_MS } from '../messaging/quiet-hours';
import { NotifyWho } from '../workflows/actions';
import { PHONE_VOICES } from './voices';

export const TEAMMATE_CONFIG_VERSION = 5;

const id = z.uuid();
const uniqueList = (list: readonly string[]) => new Set(list).size === list.length;
const uniqueWords = (list: readonly string[]) =>
  new Set(list.map((s) => s.toLowerCase())).size === list.length;

export const TEAMMATE_CHANNELS = ['sms', 'email', 'chat'] as const;
export type TeammateChannel = (typeof TEAMMATE_CHANNELS)[number];

export const TEAMMATE_SKILLS = ['respond', 'answer', 'qualify', 'book', 'followUp'] as const;
export type TeammateSkill = (typeof TEAMMATE_SKILLS)[number];

// ---- Identity ----

export const DISCLOSURE_MODES = ['first_message', 'when_asked'] as const;
export type DisclosureMode = (typeof DISCLOSURE_MODES)[number];

/** The start of its first text to a customer, as its settings and quick setup show it. */
export function firstTextPreview(
  name: string,
  disclosure: DisclosureMode,
  business: string,
): string {
  const who =
    disclosure === 'first_message'
      ? `${name}, the AI assistant at ${business}`
      : `${name} at ${business}`;
  return `Hi Mike, this is ${who}. How can I help?`;
}

const Identity = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Name your teammate.')
    .max(40, 'Keep it under 40 characters.')
    .default('Ava'),
  /** Says it's AI in its first message, or only when asked. Either way it never claims to be a person. */
  disclosure: z.enum(DISCLOSURE_MODES).default('first_message'),
  /** How it signs texts and emails; empty uses the business profile's signature. */
  signature: z.string().trim().max(120).default(''),
  /** Voice notes on top of the business profile's tone of voice. */
  toneNote: z.string().trim().max(300).default(''),
});

// ---- Channels ----

const Channels = z.object({
  sms: z.boolean().default(true),
  email: z.boolean().default(true),
  chat: z.boolean().default(false),
  /** The address it emails from. */
  emailAddressId: id.nullable().default(null),
  /** The website chat widget it answers. */
  widgetId: id.nullable().default(null),
});

// ---- Skills ----

/** How long the first message to a new lead waits: seconds to days (the owner, 25 Nov 2026). */
export const NEW_LEAD_WAIT_UNITS = ['seconds', 'minutes', 'hours', 'days'] as const;
export type NewLeadWaitUnit = (typeof NEW_LEAD_WAIT_UNITS)[number];
const WAIT_UNIT_SECONDS: Readonly<Record<NewLeadWaitUnit, number>> = {
  seconds: 1,
  minutes: 60,
  hours: 3_600,
  days: 86_400,
};
export const NEW_LEAD_WAIT_MAX_DAYS = 30;

export const NewLeadWait = z
  .object({
    after: z.int().min(0, 'Can’t be less than 0.'),
    unit: z.enum(NEW_LEAD_WAIT_UNITS),
  })
  .refine((w) => w.after * WAIT_UNIT_SECONDS[w.unit] <= NEW_LEAD_WAIT_MAX_DAYS * 86_400, {
    message: `At most ${NEW_LEAD_WAIT_MAX_DAYS} days.`,
    path: ['after'],
  });
export type NewLeadWait = z.infer<typeof NewLeadWait>;

/** Eight seconds, for every business (the owner, 25 Nov 2026). */
export const DEFAULT_NEW_LEAD_WAIT: NewLeadWait = { after: 8, unit: 'seconds' };

/**
 * Outside the teammate's working hours (Hours) and the business's quiet hours: `same` sends on the same wait, at
 * any hour, to a lead who came in on their own; `wait` holds it until working hours start and quiet hours end.
 * A lead someone typed in always waits for quiet hours to end.
 */
export const NEW_LEAD_AFTER_HOURS = ['same', 'wait'] as const;
export type NewLeadAfterHours = (typeof NEW_LEAD_AFTER_HOURS)[number];
export const NEW_LEAD_AFTER_HOURS_NAMES: Readonly<Record<NewLeadAfterHours, string>> = {
  same: 'sends on the same wait',
  wait: 'waits for working hours',
};

/** The wait in milliseconds. */
export const newLeadWaitMs = (w: NewLeadWait): number => w.after * WAIT_UNIT_SECONDS[w.unit] * 1000;

/** "8 seconds", "1 minute", "2 days"; "no wait" for 0. */
export function newLeadWaitWords(w: NewLeadWait): string {
  if (w.after === 0) return 'no wait';
  return `${w.after} ${w.after === 1 ? w.unit.slice(0, -1) : w.unit}`;
}

/**
 * How long after a lead came in on its own its greeting may still go in quiet hours: the wait plus
 * QUIET_FIRST_MESSAGE_WINDOW_MS, or null when the business holds it for working hours.
 */
export function newLeadQuietWindowMs(newLeads: {
  readonly wait: NewLeadWait;
  readonly afterHours: NewLeadAfterHours;
}): number | null {
  return newLeads.afterHours === 'wait'
    ? null
    : newLeadWaitMs(newLeads.wait) + QUIET_FIRST_MESSAGE_WINDOW_MS;
}

const Respond = z.object({
  /**
   * The switch on the whole section: off, new leads get no first message. Replies to people who write in don’t
   * depend on it (channels, hours and status decide those).
   */
  enabled: z.boolean().default(true),
  /** Messages new leads first: a text when consent allows it, otherwise an email. */
  newLeads: z
    .object({
      enabled: z.boolean().default(true),
      channel: z.enum(['sms', 'email']).default('sms'),
      /**
       * How long after the lead comes in: 8 seconds unless the business picks another wait, from none to 30 days.
       * A workflow that started on the same lead still gets its first steps in first (ai-team/outreach.ts).
       */
      wait: NewLeadWait.default(() => ({ ...DEFAULT_NEW_LEAD_WAIT })),
      afterHours: z.enum(NEW_LEAD_AFTER_HOURS).default('same'),
    })
    .prefault({}),
});

export const UNSURE_ACTIONS = ['hand_off', 'take_message'] as const;
export type UnsureAction = (typeof UNSURE_ACTIONS)[number];

const Answer = z.object({
  /** Answers questions from the knowledge base. */
  enabled: z.boolean().default(true),
  /** A question the knowledge doesn't answer: hand to a person, or say someone will follow up and leave a task. */
  whenUnsure: z.enum(UNSURE_ACTIONS).default('hand_off'),
});

/**
 * `file`: something the customer sends rather than says, like a photo of their electric bill. It goes on the lead's
 * Files, and counts as answered once it's there (20261018000400).
 */
export const QUESTION_KINDS = ['text', 'choice', 'yes_no', 'number', 'file'] as const;
export type QuestionKind = (typeof QUESTION_KINDS)[number];

const choiceText = z.string().trim().min(1).max(100);

export const NotAFitIf = z.object({
  /** choice and yes/no: answers that rule the lead out ('yes' or 'no' for a yes/no question). */
  answers: z
    .array(choiceText)
    .max(20)
    .default(() => []),
  /** number: an answer below this rules the lead out. */
  below: z.number().nullable().default(null),
  /** number: an answer above this rules the lead out. */
  above: z.number().nullable().default(null),
});
export type NotAFitIf = z.infer<typeof NotAFitIf>;

export const QualifyingQuestion = z
  .object({
    id: z.string().trim().min(1).max(40),
    question: z.string().trim().min(1, 'Write the question.').max(200),
    kind: z.enum(QUESTION_KINDS).default('text'),
    /** choice: what they can pick from. */
    options: z
      .array(choiceText)
      .max(20)
      .default(() => []),
    /** Needed before the lead counts as qualified. */
    required: z.boolean().default(true),
    notAFitIf: NotAFitIf.prefault({}),
    /** file: who hears the moment it arrives; null tells no one. */
    notify: NotifyWho.nullable().default(null),
  })
  .superRefine((q, ctx) => {
    const add = (message: string, path: (string | number)[]) =>
      ctx.addIssue({ code: 'custom', message, path });
    const { answers, below, above } = q.notAFitIf;
    if (q.kind === 'choice' && q.options.length < 2) add('Add at least two choices.', ['options']);
    if (!uniqueWords(q.options)) add('Each choice once.', ['options']);
    if (q.kind === 'choice' && answers.some((a) => !q.options.includes(a)))
      add('Pick from the choices.', ['notAFitIf', 'answers']);
    if (
      q.kind === 'yes_no' &&
      (answers.length > 1 || answers.some((a) => a !== 'yes' && a !== 'no'))
    )
      add('Pick yes or no.', ['notAFitIf', 'answers']);
    if ((q.kind === 'text' || q.kind === 'number' || q.kind === 'file') && answers.length)
      add('Only choice and yes/no questions rule a lead out by its answer.', [
        'notAFitIf',
        'answers',
      ]);
    if (q.kind !== 'number' && (below !== null || above !== null))
      add('Only number questions have a range.', ['notAFitIf']);
    if (below !== null && above !== null && below > above)
      add('The low end is above the high end.', ['notAFitIf', 'above']);
    if (q.kind !== 'file' && q.notify !== null)
      add('Only a file question tells anyone when it’s answered.', ['notify']);
  });
export type QualifyingQuestion = z.infer<typeof QualifyingQuestion>;
export type QualifyingQuestionInput = z.input<typeof QualifyingQuestion>;

const Qualify = z.object({
  enabled: z.boolean().default(false),
  questions: z
    .array(QualifyingQuestion)
    .max(10, 'At most 10 questions.')
    .refine((list) => uniqueList(list.map((q) => q.id)), {
      error: 'Each question needs its own id.',
    })
    .default(() => []),
  /** When every required answer is in and none rules the lead out (`lead.qualified`). */
  whenQualified: z
    .object({
      /** Move the lead to this stage; null leaves it where it is. */
      stageId: id.nullable().default(null),
      /** Who hears about it; null tells no one. */
      notify: NotifyWho.nullable().default(null),
      /** Then offer times to book from the calendars in Book. Only matters while Book is on. */
      offerTimes: z.boolean().default(true),
    })
    .prefault({}),
  /**
   * When an answer rules the lead out. It never marks the lead lost for that (even with Deals on, it marks one
   * lost only when the customer says they don't want it), so a person decides.
   */
  whenNotAFit: z
    .object({
      /** Tell the team: a task for the lead's assignee (else the customer's owner), "Not a fit: … Mark the lead lost?". */
      tellTeam: z.boolean().default(true),
    })
    .prefault({}),
});

const Book = z.object({
  enabled: z.boolean().default(false),
  /** The only calendars it may book on; the booking commands check this list again. */
  calendarIds: z
    .array(id)
    .max(20)
    .refine(uniqueList, { error: 'Each calendar once.' })
    .default(() => []),
  reschedule: z.boolean().default(true),
  cancel: z.boolean().default(true),
  /** Puts a customer on the waitlist of one of its calendars that keeps one, when nothing open suits them. */
  waitlist: z.boolean().default(true),
  /** Books repeat visits, only on its calendars that let customers repeat. */
  repeats: z.boolean().default(false),
  /** Checks the customer's ZIP code against the business's service areas before offering times. */
  serviceArea: z.boolean().default(true),
});

/**
 * Deals (M18): open a lead for a customer who has none, set what it's worth, and mark it won or lost. Off, it
 * still moves an open lead between open stages when it qualifies.
 */
const Deals = z.object({
  enabled: z.boolean().default(false),
});

/**
 * M18: the customer's photos. It looks at the ones they send (a few a reply), says what they show in a note
 * for the team, whether it looks like work the business does, and asks for a better one when it can't tell.
 * `priceRanges`: it may say a rough range from what it sees, only from the price list and Knowledge, and only
 * where prices are allowed; never a quote.
 */
const Photos = z.object({
  enabled: z.boolean().default(true),
  priceRanges: z.boolean().default(false),
});

/**
 * Round seven: the add-ons it uses in a customer's conversation, each off until an owner turns it on (and offered
 * only while the add-on runs and says what its teammate may do). It looks things up as the customer on its own and
 * asks a person on their team before anything is done.
 */
const Addons = z
  .record(
    z.string().regex(/^[a-z]{2,16}$/, 'An add-on’s id.'),
    z.object({ on: z.boolean().default(false) }),
  )
  .refine((r) => Object.keys(r).length <= 50, { error: 'Up to 50 add-ons.' });

/** Whether it uses this add-on's tools: an owner turned it on. */
export const teammateUsesAddon = (config: TeammateConfig, addonId: string): boolean =>
  config.addons[addonId]?.on === true;

/** The units a follow-up's time is set in. A month is 30 days and a year 365. */
export const FOLLOW_UP_UNITS = ['minutes', 'hours', 'days', 'weeks', 'months', 'years'] as const;
export type FollowUpUnit = (typeof FOLLOW_UP_UNITS)[number];
export const FOLLOW_UP_UNIT_MINUTES: Readonly<Record<FollowUpUnit, number>> = {
  minutes: 1,
  hours: 60,
  days: 24 * 60,
  weeks: 7 * 24 * 60,
  months: 30 * 24 * 60,
  years: 365 * 24 * 60,
};
/** The soonest a follow-up may go after the message they didn't answer, and the latest. */
export const FOLLOW_UP_MIN_MINUTES = 5;
export const FOLLOW_UP_MAX_MINUTES = 5 * FOLLOW_UP_UNIT_MINUTES.years;
export const FOLLOW_UP_MAX_STEPS = 20;

/** One follow-up: this long after the message they didn't answer, in the unit the owner picked. */
export const FollowUpStep = z.object({
  after: z.int().min(1, 'At least 1.'),
  unit: z.enum(FOLLOW_UP_UNITS),
});
export type FollowUpStep = z.infer<typeof FollowUpStep>;

export const followUpStepMinutes = (s: FollowUpStep): number =>
  s.after * FOLLOW_UP_UNIT_MINUTES[s.unit];

const BETWEEN_UNITS: readonly FollowUpUnit[] = ['years', 'months', 'days', 'hours', 'minutes'];

/**
 * A time for a follow-up dragged in between two others: a round number in the coarsest unit that fits strictly
 * between them, a little nearer the later one (15 minutes and 1 day give 4 hours). With nothing after, up to four
 * times the one before; with nothing before, from the soonest a follow-up may go. Null when no whole minute fits.
 */
export function followUpStepBetween(
  before: FollowUpStep | undefined,
  after: FollowUpStep | undefined,
): FollowUpStep | null {
  const lo = before ? followUpStepMinutes(before) : FOLLOW_UP_MIN_MINUTES - 1;
  const hi = after
    ? followUpStepMinutes(after)
    : Math.min(FOLLOW_UP_MAX_MINUTES + 1, Math.max(lo, 1) * 4);
  if (hi - lo < 2) return null;
  const target = Math.max(lo, 1) ** 0.4 * hi ** 0.6;
  for (const unit of BETWEEN_UNITS) {
    const n = Math.round(target / FOLLOW_UP_UNIT_MINUTES[unit]);
    const m = n * FOLLOW_UP_UNIT_MINUTES[unit];
    if (n >= 1 && m > lo && m < hi && m >= FOLLOW_UP_MIN_MINUTES && m <= FOLLOW_UP_MAX_MINUTES)
      return { after: n, unit };
  }
  const n = Math.floor((lo + hi) / 2);
  return n > lo && n < hi && n >= FOLLOW_UP_MIN_MINUTES ? { after: n, unit: 'minutes' } : null;
}

/** The ladder in time order, soonest first: the order a schedule is kept and shown in, whatever order it was typed in. */
export const sortFollowUpLadder = (ladder: readonly FollowUpStep[]): FollowUpStep[] =>
  [...ladder].sort((a, b) => followUpStepMinutes(a) - followUpStepMinutes(b));

/**
 * When follow-ups go after the message they didn't answer: 4 hours, then days 1, 2, 4, 7, 10, 14, 21 and 30
 * (Chris's ladder). Then the repeats below.
 */
export const DEFAULT_FOLLOW_UP_LADDER: readonly FollowUpStep[] = [
  { after: 4, unit: 'hours' },
  ...[1, 2, 4, 7, 10, 14, 21, 30].map((after) => ({ after, unit: 'days' as const })),
];

/**
 * Repeats: after the ladder's last step, one every `every` for `for`, then the next repeat from there. "Once a
 * month for 6 months, then every 6 months for 10 years." How many a repeat sends counts a month as a twelfth of a
 * year, so every week for 6 months is 26 and every month for a year 12; each goes `every` after the one before,
 * in the units above (a month is 30 days).
 */
export const FOLLOW_UP_REPEAT_UNITS = ['weeks', 'months', 'years'] as const;
export type FollowUpRepeatUnit = (typeof FOLLOW_UP_REPEAT_UNITS)[number];
/** The most repeats one schedule stacks, and the most follow-ups they send between them. */
export const FOLLOW_UP_MAX_REPEATS = 5;
export const FOLLOW_UP_MAX_REPEAT_SENDS = 150;
/** The longest a repeat's `every` may be, and its `for`. */
export const FOLLOW_UP_REPEAT_MAX_EVERY_MINUTES = 5 * FOLLOW_UP_UNIT_MINUTES.years;
export const FOLLOW_UP_REPEAT_MAX_FOR_MINUTES = 20 * FOLLOW_UP_UNIT_MINUTES.years;

/** A stretch of time in a repeat: "6 months". */
export const FollowUpSpan = z.object({
  n: z.int().min(1, 'At least 1.'),
  unit: z.enum(FOLLOW_UP_REPEAT_UNITS),
});
export type FollowUpSpan = z.infer<typeof FollowUpSpan>;

/** One repeat: a follow-up every `every`, for `for`. */
export const FollowUpRepeat = z.object({ every: FollowUpSpan, for: FollowUpSpan });
export type FollowUpRepeat = z.infer<typeof FollowUpRepeat>;

export const followUpSpanMinutes = (s: FollowUpSpan): number =>
  s.n * FOLLOW_UP_UNIT_MINUTES[s.unit];

const SPAN_DAYS: Readonly<Record<FollowUpRepeatUnit, number>> = {
  weeks: 7,
  months: 365 / 12,
  years: 365,
};
const spanDays = (s: FollowUpSpan) => s.n * SPAN_DAYS[s.unit];

/** How many follow-ups a repeat sends: as many `every`s as fit in `for`. */
export const followUpRepeatCount = (r: FollowUpRepeat): number =>
  Math.floor(spanDays(r.for) / spanDays(r.every) + 1e-9);

/** What's wrong with repeat `i` of a list being edited, or null. The schema refuses the same things. */
export function followUpRepeatProblem(
  repeats: readonly FollowUpRepeat[],
  i: number,
): string | null {
  const r = repeats[i]!;
  if (!Number.isInteger(r.every.n) || r.every.n < 1 || !Number.isInteger(r.for.n) || r.for.n < 1)
    return 'Use whole numbers, 1 or more.';
  if (followUpSpanMinutes(r.every) > FOLLOW_UP_REPEAT_MAX_EVERY_MINUTES)
    return 'Every 5 years at most.';
  if (followUpSpanMinutes(r.for) > FOLLOW_UP_REPEAT_MAX_FOR_MINUTES) return 'For 20 years at most.';
  if (followUpRepeatCount(r) < 1)
    return `Every ${followUpSpanWords(r.every)} for ${followUpSpanWords(r.for)} sends nothing. Make “for” ${followUpSpanWords(r.every)} or longer.`;
  const sends = repeats.reduce((n, x) => n + followUpRepeatCount(x), 0);
  if (sends > FOLLOW_UP_MAX_REPEAT_SENDS && i === repeats.length - 1)
    return `That’s ${sends} follow-ups in these repeats. Keep it to ${FOLLOW_UP_MAX_REPEAT_SENDS} or fewer: go less often or for less time.`;
  return null;
}

export const DEFAULT_FOLLOW_UP_REPEATS: readonly FollowUpRepeat[] = [
  { every: { n: 1, unit: 'months' }, for: { n: 6, unit: 'months' } },
];

const FollowUp = z.object({
  /** Nudges a customer who stops replying, on the ladder below. */
  enabled: z.boolean().default(true),
  /** Also follows up a new lead who never answered its first message, from what they sent when they came in. */
  neverReplied: z.boolean().default(true),
  /** When it offered times and heard nothing, the first follow-up comes sooner and says which are still open. */
  chaseTimes: z.boolean().default(true),
  /** One per follow-up, each later than the last (the screen and the Assistant sort them first). */
  ladder: z
    .array(
      FollowUpStep.refine((s) => followUpStepMinutes(s) >= FOLLOW_UP_MIN_MINUTES, {
        error: `At least ${FOLLOW_UP_MIN_MINUTES} minutes.`,
      }).refine((s) => followUpStepMinutes(s) <= FOLLOW_UP_MAX_MINUTES, {
        error: 'At most 5 years.',
      }),
    )
    .min(1, 'At least one follow-up.')
    .max(FOLLOW_UP_MAX_STEPS, `At most ${FOLLOW_UP_MAX_STEPS} follow-ups.`)
    .refine(
      (l) => l.every((s, i) => i === 0 || followUpStepMinutes(s) > followUpStepMinutes(l[i - 1]!)),
      { error: 'No two follow-ups can go at the same time, and each comes after the one before.' },
    )
    .default(() => DEFAULT_FOLLOW_UP_LADDER.map((s) => ({ ...s }))),
  /** Then these, one after another, after the ladder's last step (none: it stops there). */
  repeats: z
    .array(FollowUpRepeat)
    .max(FOLLOW_UP_MAX_REPEATS, `Up to ${FOLLOW_UP_MAX_REPEATS} repeats.`)
    .superRefine((list, ctx) => {
      list.forEach((_, i) => {
        const problem = followUpRepeatProblem(list, i);
        if (problem) ctx.addIssue({ code: 'custom', message: problem, path: [i] });
      });
    })
    .default(() =>
      DEFAULT_FOLLOW_UP_REPEATS.map((r) => ({ every: { ...r.every }, for: { ...r.for } })),
    ),
});

// ---- Hours ----

export const HOURS_MODES = ['always', 'after_hours', 'custom'] as const;
export type HoursMode = (typeof HOURS_MODES)[number];

const WEEKDAYS_9_TO_5: WeeklyHours = [1, 2, 3, 4, 5].map((day) => ({
  day,
  start: '09:00',
  end: '17:00',
}));

const Hours = z
  .object({
    /** always; after_hours: only while the business is closed; custom: the hours below. */
    mode: z.enum(HOURS_MODES).default('always'),
    /** custom: when it works, in the workspace's time zone. */
    custom: WeeklyHours.default(() => WEEKDAYS_9_TO_5.map((h) => ({ ...h }))),
  })
  .refine((h) => h.mode !== 'custom' || h.custom.length > 0, {
    error: 'Add the hours it works.',
    path: ['custom'],
  });

// ---- Autonomy, limits, money ----

export const APPROVALS_NEEDED_MIN = 5;
export const APPROVALS_NEEDED_MAX = 200;

const Autonomy = z.object({
  /** Training wheels: approvals before it turns automatic. The counts live on the teammate, not here. */
  approvalsNeeded: z
    .int()
    .min(APPROVALS_NEEDED_MIN, `At least ${APPROVALS_NEEDED_MIN}.`)
    .max(APPROVALS_NEEDED_MAX, `At most ${APPROVALS_NEEDED_MAX}.`)
    .default(20),
  /** A draft nobody decides in this long hands the conversation to a person. */
  draftExpiresMinutes: z.int().min(15).max(1440).default(120),
});

const Limits = z.object({
  repliesPerConversationPerDay: z.int().min(1).max(50).default(12),
  /** Tool steps per reply; past it, it stops and hands off. */
  toolRounds: z.int().min(1).max(12).default(6),
  /** The most of the business's daily AI limit it may use, so the Assistant and workflows keep working. */
  dailySharePercent: z.int().min(10).max(100).default(60),
});

/** off; send_only: it sends quotes the team made; build: it also puts one together from the price list. */
export const QUOTE_MODES = ['off', 'send_only', 'build'] as const;
export type QuoteMode = (typeof QUOTE_MODES)[number];

/**
 * Money (M18 adds everything but discounts). Anything that asks the customer for money, or promises them a
 * price, waits for an owner's or admin's OK in every mode; look-ups run at once.
 */
const Money = z.object({
  /** never; with_approval: it may propose one and a person decides. Refunds always go to a person. */
  discounts: z.enum(['never', 'with_approval']).default('never'),
  maxPercent: z.int().min(1).max(50).default(10),
  /** Tells the customer what they owe and what they paid, and resends a bill's pay link (with approval). */
  bills: z.boolean().default(false),
  /** Puts a new bill together from the price list (with approval). */
  newBills: z.boolean().default(false),
  quotes: z.enum(QUOTE_MODES).default('off'),
  /** Offers the business's maintenance plans; signing a customer up waits for approval. */
  plans: z.boolean().default(false),
});

// ---- Hand-off ----

/** The slot in the hand-off message the worker fills with when they'll hear back. */
export const EXPECTATION_SLOT = '{expectation}';

/**
 * Topics it always hands to a person, whatever the settings (core's guardrails find them): Hand-off's locked chips,
 * and what the Assistant says of them.
 */
export const BUILT_IN_HANDOFF_TOPICS = [
  'Refunds',
  'Legal threats',
  'Complaints',
  'Cancelling service',
] as const;

const onlyExpectationSlot = (s: string) =>
  (s.match(/\{[^{}]*\}/g) ?? []).every((m) => m === EXPECTATION_SLOT);

const HandOff = z.object({
  /** Hand over when the customer sounds frustrated. Asking for a person always hands over. */
  onFrustration: z.boolean().default(true),
  /** Topics besides the built-in ones (legal threats, complaints, refunds, cancelling service). */
  sensitiveTopics: z
    .array(z.string().trim().min(2).max(60))
    .max(20)
    .refine(uniqueWords, { error: 'Each topic once.' })
    .default(() => []),
  notify: NotifyWho.default({ kind: 'admins' }),
  /**
   * How the people it notifies hear about it: the phone app, a text to the cell they verified, and email.
   * Email stays on for a teammate saved before M18, so nobody stops hearing without choosing to; new
   * teammates start with it off (`teammateConfigFromPreset`).
   */
  alerts: z
    .object({
      push: z.boolean().default(true),
      text: z.boolean().default(true),
      email: z.boolean().default(true),
    })
    .prefault({}),
  /** What the customer is told; {expectation} becomes when they'll hear back. */
  tellCustomer: z
    .string()
    .trim()
    .min(1, 'Write what the customer is told.')
    .max(300)
    .refine(onlyExpectationSlot, { error: 'Only {expectation} can be filled in.' })
    // Straight apostrophes: a curly one sends a text in the slower encoding.
    .default("Thanks for your patience. I've passed this to our team, and {expectation}."),
});

// ---- Phone (M18 step 5) ----

/** no_answer: after the team's phones ring out; after_hours: while the business is closed; always: every call. */
export const PHONE_ANSWER_MODES = ['no_answer', 'after_hours', 'always'] as const;
export type PhoneAnswerMode = (typeof PHONE_ANSWER_MODES)[number];

/**
 * The model that thinks on a business's calls, when HandsFreeOS support picked one for it in /admin (the column
 * app.workspaces.phone_model; null is the worker's VOICE_MODEL). Only support sets it, so it isn't in the settings
 * document a business edits.
 */
export const PHONE_MODELS = ['claude-haiku-4-5'] as const;
export type PhoneModel = (typeof PHONE_MODELS)[number];
export const PHONE_MODEL_LABELS: Readonly<Record<PhoneModel, string>> = {
  'claude-haiku-4-5': 'Claude Haiku 4.5 (older)',
};

/**
 * Who hears the caller on a business's calls, when HandsFreeOS support picked one for it in /admin (the column
 * app.workspaces.phone_listener; null is the worker's VOICE_LISTENER): Deepgram's Nova-3, which ends a turn after a
 * short pause, or Flux, which decides from what they said and how. Only support sets it, like the phone model.
 */
export const PHONE_LISTENERS = ['nova-3', 'flux'] as const;
export type PhoneListener = (typeof PHONE_LISTENERS)[number];
export const PHONE_LISTENER_LABELS: Readonly<Record<PhoneListener, string>> = {
  'nova-3': 'Nova-3',
  flux: 'Flux (on trial)',
};

// How it sounds on a call: PHONE_VOICES, every provider's voices in one list (voices.ts). Each has an English and a
// Spanish speaker, so it can answer in the caller's language.

const Phone = z.object({
  /** Answers the business's phone numbers live, with the same tools, holds and hand-off as text. */
  enabled: z.boolean().default(false),
  answer: z.enum(PHONE_ANSWER_MODES).default('no_answer'),
  voice: z.enum(PHONE_VOICES).default('warm'),
  /** What it says when it picks up; empty says "Thanks for calling {business}, this is {name}…". */
  greeting: z.string().trim().max(200).default(''),
});

// ---- The document ----

export const TeammateConfig = z.object({
  version: z.literal(TEAMMATE_CONFIG_VERSION),
  identity: Identity.prefault({}),
  channels: Channels.prefault({}),
  respond: Respond.prefault({}),
  answer: Answer.prefault({}),
  qualify: Qualify.prefault({}),
  book: Book.prefault({}),
  deals: Deals.prefault({}),
  photos: Photos.prefault({}),
  followUp: FollowUp.prefault({}),
  hours: Hours.prefault({}),
  autonomy: Autonomy.prefault({}),
  limits: Limits.prefault({}),
  money: Money.prefault({}),
  handOff: HandOff.prefault({}),
  phone: Phone.prefault({}),
  addons: Addons.default({}),
});
export type TeammateConfig = z.infer<typeof TeammateConfig>;
export type TeammateConfigInput = z.input<typeof TeammateConfig>;
export type TeammateModule = Exclude<keyof TeammateConfig, 'version'>;

type Patch<T> = T extends readonly unknown[]
  ? T
  : T extends object
    ? { [K in keyof T]?: Patch<T[K]> }
    : T;
/** A partial settings document: objects merge, arrays and null replace. */
export type TeammatePatch = Patch<Omit<TeammateConfigInput, 'version'>>;

// ---- Versions ----

export type TeammateConfigUpgrade = (doc: Record<string, unknown>) => Record<string, unknown>;

/**
 * Step n turns a version n document into version n + 1.
 * - 1 → 2 (Automations): follow-ups move from "up to 5 nudges a day apart" to the ladder, and are on for every
 *   business (Chris's call: the old default was off, and nobody could tell a choice from a default).
 * - 2 → 3: each follow-up keeps its own unit (minutes to years) instead of a count of hours. Whole days stay days
 *   and the rest hours, so the schedule reads as it did.
 * - 3 → 4: the first message to a new lead waits seconds to days instead of a count of minutes. The old default,
 *   a minute, becomes the new one, 8 seconds, for every business (the owner, 25 Nov 2026: nobody could tell a
 *   choice from a default); whole hours stay hours and the rest minutes.
 * - 4 → 5: "then once a month for n months" becomes the first of a list of repeats (every 1 month for n months),
 *   or none when it was 0, so the schedule goes as it did.
 */
export const TEAMMATE_CONFIG_UPGRADES: Readonly<Record<number, TeammateConfigUpgrade>> = {
  1: (doc) => ({
    ...doc,
    followUp: {
      enabled: true,
      neverReplied: true,
      chaseTimes: true,
      ladderHours: [4, 24, 48, 96, 168, 240, 336, 504, 720],
      monthlyForMonths: 6,
    },
  }),
  2: (doc) => {
    const f = doc['followUp'];
    if (!isPlainObject(f) || !Array.isArray(f['ladderHours'])) return doc;
    const { ladderHours, ...rest } = f;
    return {
      ...doc,
      followUp: {
        ...rest,
        ladder: (ladderHours as unknown[]).map((h) =>
          typeof h === 'number' && h % 24 === 0
            ? { after: h / 24, unit: 'days' }
            : { after: h, unit: 'hours' },
        ),
      },
    };
  },
  3: (doc) => {
    const r = doc['respond'];
    if (!isPlainObject(r) || !isPlainObject(r['newLeads'])) return doc;
    const { delayMinutes, ...rest } = r['newLeads'];
    const m = typeof delayMinutes === 'number' && Number.isInteger(delayMinutes) ? delayMinutes : 1;
    const wait =
      m === 1
        ? { ...DEFAULT_NEW_LEAD_WAIT }
        : m <= 0
          ? { after: 0, unit: 'seconds' }
          : m % 60 === 0
            ? { after: m / 60, unit: 'hours' }
            : { after: m, unit: 'minutes' };
    return { ...doc, respond: { ...r, newLeads: { ...rest, wait } } };
  },
  4: (doc) => {
    const f = doc['followUp'];
    if (!isPlainObject(f) || !('monthlyForMonths' in f)) return doc;
    const { monthlyForMonths, ...rest } = f;
    const n =
      typeof monthlyForMonths === 'number' && Number.isInteger(monthlyForMonths)
        ? monthlyForMonths
        : 0;
    return {
      ...doc,
      followUp: {
        ...rest,
        repeats: n > 0 ? [{ every: { n: 1, unit: 'months' }, for: { n, unit: 'months' } }] : [],
      },
    };
  },
};

type FollowUpSchedule = {
  readonly ladder: readonly FollowUpStep[];
  readonly repeats: readonly FollowUpRepeat[];
};

/** Every follow-up's time after the unanswered message, in minutes: the ladder, then each repeat's in turn. */
export function followUpScheduleMinutes(f: FollowUpSchedule): number[] {
  const out = f.ladder.map(followUpStepMinutes);
  let at = out[out.length - 1] ?? 0;
  for (const r of f.repeats) {
    const every = followUpSpanMinutes(r.every);
    for (let k = followUpRepeatCount(r); k > 0; k--) out.push((at += every));
  }
  return out;
}

const UNIT_ONE: Readonly<Record<FollowUpUnit, string>> = {
  minutes: 'minute',
  hours: 'hour',
  days: 'day',
  weeks: 'week',
  months: 'month',
  years: 'year',
};

/** "1 day", "3 weeks". */
export const followUpStepWords = (s: FollowUpStep): string =>
  `${s.after} ${s.after === 1 ? UNIT_ONE[s.unit] : s.unit}`;

const andList = (xs: readonly (string | number)[]): string =>
  xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;

/**
 * The ladder in plain words, each run of one unit together: "4 hours, then days 1, 2, 4, 7, 10, 14, 21 and 30".
 * Minutes and hours read as how long after, in one run ("15 minutes, 4 hours"), days and longer as which one
 * ("weeks 2 and 3").
 */
export function followUpLadderWords(ladder: readonly FollowUpStep[]): string {
  const runOf = (u: FollowUpUnit) => (u === 'minutes' ? 'hours' : u);
  const runs: FollowUpStep[][] = [];
  for (const s of ladder) {
    const run = runs[runs.length - 1];
    if (run && runOf(run[0]!.unit) === runOf(s.unit)) run.push(s);
    else runs.push([s]);
  }
  return runs
    .map((run) => {
      const unit = run[0]!.unit;
      if (unit === 'minutes' || unit === 'hours') return run.map(followUpStepWords).join(', ');
      const n = run.map((s) => s.after);
      return `${n.length === 1 ? UNIT_ONE[unit] : unit} ${andList(n)}`;
    })
    .join(', then ');
}

/** "6 months", "1 year". */
export const followUpSpanWords = (s: FollowUpSpan): string =>
  `${s.n} ${s.n === 1 ? UNIT_ONE[s.unit] : s.unit}`;

/** "once a month for 6 months", "every 6 months for 10 years". */
export const followUpRepeatWords = (r: FollowUpRepeat): string =>
  `${r.every.n === 1 ? `once a ${UNIT_ONE[r.every.unit]}` : `every ${followUpSpanWords(r.every)}`} for ${followUpSpanWords(r.for)}`;

/**
 * The whole schedule in plain words: "4 hours, then days 1, 2, 4, 7, 10, 14, 21 and 30, then once a month for
 * 6 months, then every 6 months for 10 years".
 */
export const followUpScheduleWords = (f: FollowUpSchedule): string =>
  [followUpLadderWords(f.ladder), ...f.repeats.map(followUpRepeatWords)].join(', then ');

/** When follow-up `n` (1-based) is due after the message they didn't answer, or null when there's none left. */
export function followUpDueAt(f: FollowUpSchedule, anchorAt: number, n: number): number | null {
  const minutes = followUpScheduleMinutes(f)[n - 1];
  return minutes === undefined ? null : anchorAt + minutes * 60_000;
}

export class TeammateConfigVersionError extends Error {
  constructor(readonly version: number) {
    super(`These AI teammate settings (version ${version}) are newer than this app understands.`);
    this.name = 'TeammateConfigVersionError';
  }
}

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Runs the pure upgrade steps up to the current version. A document without a version is version 1. */
export function upgradeTeammateConfig(
  raw: unknown,
  steps: Readonly<Record<number, TeammateConfigUpgrade>> = TEAMMATE_CONFIG_UPGRADES,
  target: number = TEAMMATE_CONFIG_VERSION,
): Record<string, unknown> {
  let doc: Record<string, unknown> = isPlainObject(raw) ? { ...raw } : {};
  let version = typeof doc.version === 'number' && Number.isInteger(doc.version) ? doc.version : 1;
  if (version > target) throw new TeammateConfigVersionError(version);
  while (version < target) {
    const step = steps[version];
    if (!step) throw new Error(`No upgrade from AI teammate settings version ${version}.`);
    doc = step(doc);
    version += 1;
  }
  return { ...doc, version };
}

/** Upgrades and validates a stored or submitted document, filling every default. Throws a ZodError when invalid. */
export function parseTeammateConfig(raw: unknown): TeammateConfig {
  return TeammateConfig.parse(upgradeTeammateConfig(raw));
}

/** Every setting at its default. */
export function emptyTeammateConfig(): TeammateConfig {
  return TeammateConfig.parse({ version: TEAMMATE_CONFIG_VERSION });
}

/** Applies a patch and validates the result (new list items get their defaults). Throws a ZodError when invalid. */
export function applyTeammatePatch(config: TeammateConfig, patch: TeammatePatch): TeammateConfig {
  return TeammateConfig.parse({ ...mergePatch(config, patch), version: config.version });
}

// ---- Qualifying ----

export interface QualificationResult {
  /** qualified: every required answer is in and none rules them out (`lead.qualified`). */
  readonly status: 'qualified' | 'not_a_fit' | 'incomplete';
  /** Required questions still without an answer. */
  readonly missing: readonly string[];
  /** Questions whose answer rules the lead out. */
  readonly notAFit: readonly string[];
}

const YES = /^(y|yes|yeah|yep|yup|sure|correct|true|i do|we do|i am|we are)\b/;
const NO = /^(n|no|nope|nah|false|not really|i don't|i do not|we don't|we do not)\b/;

function yesNo(answer: string): 'yes' | 'no' | null {
  const a = answer.trim().toLowerCase().replace(/’/g, "'");
  if (NO.test(a)) return 'no';
  if (YES.test(a)) return 'yes';
  return null;
}

function numberIn(answer: string): number | null {
  const m = answer.replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
  if (!m) return null;
  const n = Number(m[0]);
  return /\d\s*k\b/i.test(answer) ? n * 1000 : n;
}

/**
 * Where a lead stands on the qualifying questions, from the answers recorded so far (question id →
 * the customer's answer in words). A choice matches its option ignoring case; yes/no reads "yes", "yeah",
 * "no", "nope"…; a number is the first number in the answer ("$5k" is 5000). Unknown ids are ignored.
 */
export function qualificationOf(
  questions: readonly QualifyingQuestion[],
  answers: Readonly<Record<string, string | null | undefined>>,
): QualificationResult {
  const missing: string[] = [];
  const notAFit: string[] = [];
  for (const q of questions) {
    const answer = answers[q.id]?.trim() ?? '';
    if (!answer) {
      if (q.required) missing.push(q.id);
      continue;
    }
    const rule = q.notAFitIf;
    let out = false;
    if (q.kind === 'choice') {
      const picked = q.options.find((o) => o.toLowerCase() === answer.toLowerCase());
      out = picked !== undefined && rule.answers.includes(picked);
    } else if (q.kind === 'yes_no') {
      const yn = yesNo(answer);
      out = yn !== null && rule.answers.includes(yn);
    } else if (q.kind === 'number') {
      const n = numberIn(answer);
      out =
        n !== null &&
        ((rule.below !== null && n < rule.below) || (rule.above !== null && n > rule.above));
    }
    if (out) notAFit.push(q.id);
  }
  const status = notAFit.length ? 'not_a_fit' : missing.length ? 'incomplete' : 'qualified';
  return { status, missing, notAFit };
}
