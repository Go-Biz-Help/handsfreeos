/**
 * Admin → Broadcasts (20261027039900): HandsFreeOS writing to the people who use it, as an email, a notification
 * under the bell (web and phone), or both. The words, the limits and the choices, for the admin page, the page a
 * notification opens, the worker and the Assistant. Browser-safe.
 *
 * - **News** (offers, what's new): the email carries an unsubscribe link and the company's postal address (CAN-SPAM),
 *   and skips anyone who unsubscribed. It shows under the bell, and on the phones of people who turned HandsFreeOS
 *   news on (the owner's pick, 4 Dec 2026: off until they say yes, as Apple wants for promotional pushes).
 * - **Important notice** (an outage, a price or terms change): to everyone, and it buzzes their phones too.
 */

export const BROADCAST_KINDS = ['news', 'notice'] as const;
export type BroadcastKind = (typeof BROADCAST_KINDS)[number];

/** Who in each business: its owners (and its agency's owners), or everyone on its team. */
export const BROADCAST_PEOPLE = ['owners', 'everyone'] as const;
export type BroadcastPeople = (typeof BROADCAST_PEOPLE)[number];

/** Which businesses. Practice businesses and businesses being deleted are never in any of them. */
export const BROADCAST_BUSINESSES = ['all', 'trial', 'paying', 'no_plan', 'picked'] as const;
export type BroadcastBusinesses = (typeof BROADCAST_BUSINESSES)[number];

export const BROADCAST_STATUSES = ['draft', 'scheduled', 'sending', 'sent', 'paused'] as const;
export type BroadcastStatus = (typeof BROADCAST_STATUSES)[number];

/** How an email to one person went. */
export const BROADCAST_EMAIL_STATUSES = [
  'none',
  'waiting',
  'sending',
  'sent',
  'failed',
  'unsubscribed',
  'skipped',
] as const;
export type BroadcastEmailStatus = (typeof BROADCAST_EMAIL_STATUSES)[number];

export const BROADCAST_LIMITS = {
  subject: 150,
  fromName: 60,
  /** A phone's lock screen cuts a title off about here (push.ts PUSH_TEXT_MAX). */
  title: 64,
  /** What fits in the bell's three lines and on a lock screen under the title (the owner, 4 Dec 2026). */
  notificationText: 120,
  body: 10_000,
  buttonLabel: 40,
  buttonUrl: 2000,
  workspaces: 500,
} as const;

/** The name a broadcast email is from unless staff type another. */
export const BROADCAST_FROM_NAME = 'HandsFreeOS';
/** The address it's from, on HandsFreeOS's own domain: `hello@handsfreeos.com`. Replies go to support. */
export const BROADCAST_FROM_LOCAL = 'hello';
/** HandsFreeOS's own mail domain, as support mail goes from it (`support@handsfreeos.com`). */
export const BROADCAST_MAIL_DOMAIN = 'handsfreeos.com';
export const BROADCAST_FROM_ADDRESS = `${BROADCAST_FROM_LOCAL}@${BROADCAST_MAIL_DOMAIN}`;
export const BROADCAST_REPLY_TO = `support@${BROADCAST_MAIL_DOMAIN}`;

/**
 * The company's postal address, which US law (CAN-SPAM) wants on every email that promotes something: so on news, as
 * one small line at the very bottom, and never on an important notice (the owner asked for less of it, 4 Dec 2026).
 * It's under the name people know, the DBA HandsFreeOS, not the legal Go Biz Help LLC (the owner's ask, 4 Dec 2026).
 * The street address is the website's (apps/site/src/content/site.ts `company`), Twilio's and Stripe's: change them
 * together.
 */
export const HANDSFREEOS_POSTAL_ADDRESS = [
  'HandsFreeOS',
  '8000 Madison Blvd Ste D102 # 287',
  'Madison, AL 35758',
] as const;
/** The address as the one line at the foot of a news email. */
export const HANDSFREEOS_POSTAL_LINE = HANDSFREEOS_POSTAL_ADDRESS.join(', ');

/** Where a broadcast's notification opens, on the web and the phone: it names no business. */
export const ANNOUNCEMENT_PATH = '/app/announcements/';
export const announcementPath = (broadcastId: string): string =>
  `${ANNOUNCEMENT_PATH}${broadcastId}`;
/** One line under each person's bell per broadcast (`collapse_key`), and one notification on a phone. */
export const broadcastCollapseId = (broadcastId: string): string => `broadcast-${broadcastId}`;
/** A test's own line, under the tester's bell alone, so the real one still comes new. */
export const broadcastTestCollapseId = (broadcastId: string): string =>
  `broadcast-test-${broadcastId}`;

export const BROADCAST_WORDS = {
  title: 'Broadcasts',
  intro:
    'Write to the people who use HandsFreeOS: an email, a notification under the bell on the web and the phone, or both.',
  newBroadcast: 'New broadcast',
  none: 'No broadcasts yet. Press New broadcast to write the first one.',
  untitled: 'Untitled broadcast',
  kinds: {
    news: {
      label: 'News',
      about:
        'Offers and what’s new. The email has an unsubscribe link and skips anyone who unsubscribed. It shows under the bell, and on the phones of people who turned on HandsFreeOS news.',
    },
    notice: {
      label: 'Important notice',
      about:
        'Something everyone must know, like an outage or a change to prices or terms. It goes to everyone, unsubscribed or not, and buzzes their phones too. Never use it for an offer.',
    },
  } satisfies Record<BroadcastKind, { label: string; about: string }>,
  people: {
    owners: 'Owners',
    everyone: 'Everyone on the team',
  } satisfies Record<BroadcastPeople, string>,
  businesses: {
    all: 'Every business',
    trial: 'In a free trial',
    paying: 'On a paid plan',
    no_plan: 'No plan, or it ended',
    picked: 'Businesses I pick',
  } satisfies Record<BroadcastBusinesses, string>,
  statuses: {
    draft: 'Draft',
    scheduled: 'Scheduled',
    sending: 'Sending',
    sent: 'Sent',
    paused: 'Paused',
  } satisfies Record<BroadcastStatus, string>,
  emailStatuses: {
    none: 'No email',
    waiting: 'Waiting',
    sending: 'Sending',
    sent: 'Sent',
    failed: 'Didn’t go',
    unsubscribed: 'Unsubscribed',
    skipped: 'Skipped',
  } satisfies Record<BroadcastEmailStatus, string>,
  /** Why an email was skipped, under the person's row in How it went. */
  skippedDeleted: 'The account was deleted.',
  /**
   * An account on HandsFreeOS's own mail domain (an app@ or test address): mail to it lands in HandsFreeOS's own
   * inbox as a new email from "support" (the owner, 4 Dec 2026: "yes skip"). The notification still goes.
   */
  skippedOwnAddress: (domain: string) =>
    `It’s one of our own ${domain} addresses, so the email would only land in HandsFreeOS’s own inbox.`,
  sendAs: 'Send as',
  email: 'Email',
  app: 'Notification under the bell, and on phones with HandsFreeOS news on',
  appNotice: 'Notification under the bell, and on their phones',
  subject: 'Subject',
  fromName: 'From',
  fromAbout: (address: string, replyTo: string) =>
    `Sent from ${address}. Replies go to ${replyTo} and land on the support desk.`,
  notificationTitle: 'Notification title',
  notificationTitleAbout: 'What the bell and a phone show first. Left empty, the subject.',
  notificationText: 'Notification text',
  notificationTextAbout:
    'A short line under the title, on the bell and on phones. Left empty, the start of the message, cut short. The email has the whole message.',
  notificationTextCount: (n: number, max: number) => `${n} of ${max}`,
  body: 'Message',
  bodyAbout:
    'Plain words. Leave an empty line between paragraphs. Links you type become clickable. The email starts with “Hi” and their first name.',
  button: 'Button (optional)',
  buttonLabel: 'Button words',
  buttonUrl: 'Button link',
  buttonUrlAbout: 'A full web address, starting https://',
  who: 'Who gets it',
  whoPeople: 'Who in each business',
  whoBusinesses: 'Which businesses',
  whoPicked: 'Find a business',
  whoNone: 'Pick at least one business.',
  whoAbout: 'Practice businesses and businesses being deleted are never included.',
  count: (people: number, unsubscribed: number, kind: BroadcastKind, email: boolean) => {
    const base = `${people === 1 ? '1 person' : `${people.toLocaleString('en-US')} people`}`;
    if (!email || kind === 'notice' || unsubscribed === 0) return `Goes to ${base}.`;
    return `Goes to ${base}. ${unsubscribed === 1 ? '1 of them unsubscribed' : `${unsubscribed} of them unsubscribed`}, so the email skips them.`;
  },
  preview: 'Preview',
  previewEmail: 'Email',
  previewApp: 'Notification',
  save: 'Save draft',
  saved: 'Saved.',
  test: 'Send me a test',
  tested: 'Test sent to you. Check your email, the bell and your phone.',
  send: 'Send…',
  sendNow: 'Send now',
  sendLater: 'Send at a time',
  sendAt: 'When',
  sendConfirm: (people: number) =>
    `Send this to ${people === 1 ? '1 person' : `${people.toLocaleString('en-US')} people`}? Once it starts, it can’t be taken back.`,
  scheduledFor: (when: string) => `Goes out ${when}.`,
  cancel: 'Don’t send yet',
  cancelled: 'Back to a draft. Nothing went.',
  sendAgain: 'Send again',
  remove: 'Delete draft',
  removeConfirm: 'Delete this draft? This can’t be undone.',
  removed: 'Draft deleted.',
  back: 'All broadcasts',
  results: 'How it went',
  recipients: 'People',
  emailsSent: 'Emails sent',
  emailsFailed: 'Didn’t go',
  emailsUnsubscribed: 'Unsubscribed',
  underBell: 'Under the bell',
  locked: 'It’s sending or sent, so it can’t be changed.',
  sendTitle: 'Send this broadcast',
  sendGo: 'Send',
  schedule: 'Schedule',
  sendAtMissing: 'Pick the day and time it goes out.',
  sendAtPast: 'Pick a time from now on.',
  scheduled: (when: string) => `Scheduled. It goes out ${when}.`,
  sending: 'Sending. The bell gets it first, then the emails go out in batches.',
  sentAt: (when: string) => `Sent ${when}.`,
  paused: 'Paused',
  pausedAbout:
    'Fix what’s below, then press Send again. It picks up where it stopped, and nobody gets it twice.',
  sentAgain: 'Sending again.',
  sentNow: 'Sending now.',
  pickedNone: 'No businesses picked yet.',
  pickedSearch: 'Type part of a business name',
  pickedAdd: 'Add',
  pickedRemove: (name: string) => `Take off ${name}`,
  pickedNoMatch: 'No business has that in its name.',
  counting: 'Counting…',
  listWhat: 'Broadcast',
  listStatus: 'Status',
  listPeople: 'People',
  listWhen: 'When',
  colName: 'Name',
  colEmail: 'Email address',
  colEmailStatus: 'Email',
  colBell: 'Bell',
  recipientsNone: 'The list fills in as it starts.',
  recipientsFirst: (shown: number, all: number) =>
    `Showing ${shown.toLocaleString('en-US')} of ${all.toLocaleString('en-US')}, the ones that didn’t go first.`,
  wroteBy: (name: string) => `Written by ${name}`,
  sentBy: (name: string) => `Sent by ${name}`,
  bodyPlaceholder: 'We just added…',
  /** Write with AI (./write.ts): above the boxes, and the AI's version under it. */
  ai: {
    title: 'Write with AI',
    askWrite: 'What do you want to tell people?',
    askImprove: 'What should change? (optional)',
    placeholderWrite:
      'Like: Tell owners the calendar now books video calls. Friendly, short, and link to https://handsfreeos.com/blog',
    placeholderImprove: 'Like: Make it shorter and add that it’s free for every plan',
    write: 'Write it',
    improve: 'Improve it',
    quick: {
      shorter: 'Shorter',
      friendlier: 'Friendlier',
      clearer: 'Clearer',
      spelling: 'Fix spelling',
    },
    writing: 'Writing…',
    yours: 'The AI’s version',
    yoursAbout:
      'Nothing changes until you press Use this. Check every fact, and fill in anything in [brackets].',
    use: 'Use this',
    again: 'Try again',
    keep: 'Keep mine',
    used: 'Put in the boxes. Save when you’re happy with it.',
    needAsk: 'Say what you want to tell people, in a few words.',
    needText: 'Write something first, or say what you want and press Write it.',
  },
  previewTo: (firstName: string) => `As ${firstName || 'someone'} sees it.`,
  /** The page a notification opens. */
  pageFrom: 'From HandsFreeOS',
  pageGone: 'This message isn’t here any more.',
} as const;

/** The paragraphs of a message: split at empty lines, each trimmed, empty ones dropped. */
export function broadcastParagraphs(body: string): string[] {
  return body
    .replace(/\r\n?/g, '\n')
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
}

/** A web address in a message, as the email and the page a notification opens make clickable. */
export const BROADCAST_LINK = /\bhttps?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]]/g;

export interface BroadcastTextPart {
  readonly text: string;
  /** Set on a link: where it goes (the same as its text). */
  readonly url?: string;
}

/** A paragraph split into its words and its links, for the page a notification opens. */
export function broadcastLinkParts(paragraph: string): BroadcastTextPart[] {
  const parts: BroadcastTextPart[] = [];
  let last = 0;
  for (const m of paragraph.matchAll(BROADCAST_LINK)) {
    const at = m.index ?? 0;
    if (at > last) parts.push({ text: paragraph.slice(last, at) });
    parts.push({ text: m[0], url: m[0] });
    last = at + m[0].length;
  }
  if (last < paragraph.length) parts.push({ text: paragraph.slice(last) });
  return parts;
}

/** What the bell and a phone show first: the title, else the subject, else "From HandsFreeOS". */
export function broadcastNotificationTitle(b: { title: string; subject: string }): string {
  return b.title.trim() || b.subject.trim() || BROADCAST_WORDS.pageFrom;
}

/**
 * The words under the notification's title, on the bell and on phones: its own notification text, else the start of
 * the message, cut at a word to what fits (the owner, 4 Dec 2026: "the notification should be shorter so it fits").
 */
export function broadcastNotificationBody(b: { notificationText: string; body: string }): string {
  const own = b.notificationText.replace(/\s+/g, ' ').trim();
  if (own) return own;
  const flat = b.body.replace(/\s+/g, ' ').trim();
  const max = BROADCAST_LIMITS.notificationText;
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:.]+$/, '')}…`;
}

/**
 * What a broadcast still needs before it can go, in the words the page shows; null when it's ready. The audience is
 * checked apart, since a test needs none.
 */
export function broadcastNotReady(b: {
  kind: BroadcastKind;
  sendEmail: boolean;
  sendApp: boolean;
  subject: string;
  body: string;
  buttonLabel: string;
  buttonUrl: string;
}): string | null {
  if (!b.sendEmail && !b.sendApp)
    return 'Tick Email, a notification under the bell, or both, under Send as.';
  if (b.sendEmail && !b.subject.trim()) return 'Give the email a subject.';
  if (!b.body.trim()) return 'Write the message first.';
  if (b.buttonLabel.trim() && !b.buttonUrl.trim())
    return 'Give the button a link, starting https://, or clear its words.';
  if (b.buttonUrl.trim() && !b.buttonLabel.trim())
    return 'Give the button some words, like “See what’s new”, or clear its link.';
  return null;
}
