/**
 * Asking customers for a review on their own (HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md, part 2): the settings'
 * defaults, the words on Reviews → Ask for reviews, and the text and email that go. Browser-safe, so the screen, the
 * worker and the Assistant say the same thing.
 *
 * Every ask goes to the business's own review page through the customer's personal link, where Google is offered to
 * everyone whatever stars they pick (the owner's pick, 2026-12-04). Nothing here ever asks only happy customers.
 */
import { formatDate } from '../crm/format';
import type {
  ReviewAskMomentName,
  ReviewAskOutcomeName,
  ReviewAskSettingsShape,
  ReviewAskSourceName,
} from '../schemas/review';

/** Off until the business turns it on; after a job is marked done, two hours later, with one reminder. */
export const DEFAULT_REVIEW_ASK_SETTINGS: ReviewAskSettingsShape = {
  on: false,
  moments: ['appointment_completed'],
  delayMinutes: 120,
  reminder: true,
};

/** Never the same customer more than once in this many days, by any moment. */
export const REVIEW_ASK_GAP_DAYS = 90;
/** The reminder to someone who hasn't opened their link, this many days after it went. */
export const REVIEW_ASK_REMINDER_DAYS = 3;
/** Asked by hand: not again while one is waiting, or within this many days of the last. */
export const REVIEW_ASK_BY_HAND_GAP_DAYS = 3;
/**
 * After a job is marked done, Automations' "Thank-you after the job" goes at two hours. With it on, the ask waits at
 * least this long so the customer isn't sent two messages in a row.
 */
export const REVIEW_ASK_AFTER_THANK_YOU_MINUTES = 24 * 60;

export const REVIEW_ASK_MOMENT_WORDS: Readonly<Record<ReviewAskMomentName, string>> = {
  appointment_completed: 'A job or appointment is marked done',
  invoice_paid: 'An invoice is paid',
  order_done: 'An order is done',
  lead_won: 'A deal is won',
};

/** Where an ask came from, in a list. */
export const REVIEW_ASK_SOURCE_WORDS: Readonly<Record<ReviewAskSourceName, string>> = {
  appointment_completed: 'After a job',
  invoice_paid: 'After paying',
  order_done: 'After an order',
  lead_won: 'After a deal',
  by_hand: 'Asked by hand',
};

export const REVIEW_ASK_OUTCOME_WORDS: Readonly<Record<ReviewAskOutcomeName, string>> = {
  posted: 'Posted a review',
  google: 'Went to Google',
  private: 'Told you privately',
};

/** The waits offered, in minutes. */
export const REVIEW_ASK_DELAYS: readonly { readonly minutes: number; readonly label: string }[] = [
  { minutes: 60, label: '1 hour later' },
  { minutes: 120, label: '2 hours later' },
  { minutes: 240, label: '4 hours later' },
  { minutes: 24 * 60, label: 'The next day' },
  { minutes: 3 * 24 * 60, label: '3 days later' },
];

/** The settings as stored, with every gap filled from the defaults and anything unknown dropped. */
export function reviewAskSettingsOf(row: Partial<ReviewAskSettingsShape> | null | undefined) {
  const d = DEFAULT_REVIEW_ASK_SETTINGS;
  if (!row) return { ...d, moments: [...d.moments] };
  return {
    on: row.on ?? d.on,
    moments: [...new Set(row.moments ?? d.moments)].filter((m) => m in REVIEW_ASK_MOMENT_WORDS),
    delayMinutes: row.delayMinutes ?? d.delayMinutes,
    reminder: row.reminder ?? d.reminder,
  } satisfies ReviewAskSettingsShape;
}

/** What's said in the text, or the email, that asks. `first` is the customer's first name, when there is one. */
export function reviewAskText(p: {
  readonly business: string;
  readonly first: string | null;
  readonly link: string;
  readonly reminder?: boolean;
}): string {
  const hi = p.first ? `Hi ${p.first}, ` : 'Hi, ';
  return p.reminder
    ? `${hi}a quick reminder from ${p.business}: we’d love to hear how we did. It takes a minute: ${p.link}`
    : `${hi}thanks for choosing ${p.business}! How did we do? Tap to leave a quick review: ${p.link}`;
}

export function reviewAskEmail(p: {
  readonly business: string;
  readonly first: string | null;
  readonly link: string;
  readonly reminder?: boolean;
}): { readonly subject: string; readonly body: string } {
  const hi = p.first ? `Hi ${p.first},` : 'Hi,';
  return p.reminder
    ? {
        subject: `How did ${p.business} do?`,
        body: `${hi}\n\nJust a quick reminder: we’d love to hear how we did. It takes a minute.\n\n${p.link}\n\nThank you,\n${p.business}`,
      }
    : {
        subject: `How did ${p.business} do?`,
        body: `${hi}\n\nThanks for choosing ${p.business}. Would you tell us how we did? Pick your stars here, it takes a minute:\n\n${p.link}\n\nThank you,\n${p.business}`,
      };
}

/** Why nobody was asked, in words for the list on Reviews. */
export const REVIEW_ASK_SKIP_WORDS: Readonly<Record<string, string>> = {
  asking_off: 'Asking for reviews was turned off',
  moment_off: 'Not asked after this',
  asked_lately: `Asked in the last ${REVIEW_ASK_GAP_DAYS} days`,
  reviewed: 'Already left a review',
  no_contact: 'No phone or email',
  archived: 'Customer archived',
  no_review_page: 'Your pages don’t have a web address yet',
  opted_out: 'Said STOP to texts, and has no email',
  no_consent: 'Hasn’t agreed to texts, and has no email',
  texting_not_ready: 'Texting isn’t set up, and they have no email',
  recipient_suppressed: 'Their email stopped taking mail',
  email_domain_unverified: 'Your email address isn’t set up to send yet',
  invalid_contact: 'Their phone or email doesn’t look right',
};

/** The delay as a choice reads, or "N minutes later" for a wait set some other way (the Assistant can). */
export function reviewAskDelayWords(minutes: number): string {
  const offered = REVIEW_ASK_DELAYS.find((d) => d.minutes === minutes);
  if (offered) return offered.label;
  if (minutes % (24 * 60) === 0) return `${minutes / (24 * 60)} days later`;
  if (minutes % 60 === 0) return `${minutes / 60} hours later`;
  return `${minutes} minutes later`;
}

/** One ask, in a line for the list on Reviews: when it goes, why it didn't, or how it went. */
export function reviewAskStatusWords(
  a: {
    readonly status: 'waiting' | 'sent' | 'skipped';
    readonly dueAt: string;
    readonly channel: 'sms' | 'email' | null;
    readonly skipReason: string | null;
    readonly sentAt: string | null;
    readonly openedAt: string | null;
    readonly remindedAt: string | null;
    readonly outcome: ReviewAskOutcomeName | null;
  },
  timeZone?: string,
): string {
  if (a.status === 'waiting') return `Goes ${formatDate(a.dueAt, { time: true, timeZone })}`;
  if (a.status === 'skipped')
    return `Not sent: ${(a.skipReason && REVIEW_ASK_SKIP_WORDS[a.skipReason]) || 'it couldn’t go'}`;
  const sent = `Sent ${formatDate(a.sentAt, { timeZone })} by ${a.channel === 'email' ? 'email' : 'text'}`;
  if (a.outcome) return `${sent} · ${REVIEW_ASK_OUTCOME_WORDS[a.outcome]}`;
  if (a.openedAt) return `${sent} · Opened`;
  if (a.remindedAt) return `${sent} · Reminded, not opened yet`;
  return `${sent} · Not opened yet`;
}
