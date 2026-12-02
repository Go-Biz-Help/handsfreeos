/**
 * The inbox's list, the same on the web and the phone (M10): the boxes (Mine, Unassigned, All, and the AI teammate's
 * two), what a row says (who, the latest message, when) and the chips under it (waiting, the teammate, a new number,
 * snoozed, closed), and what an empty list says. Browser-safe.
 */
import type { ConversationChannel } from '../schemas/conversation';
import { minutesWaiting, waitingFor, zonedWhen } from './time';

/** Every inbox box, the teammate's two and the email folders included. */
export type InboxBoxKey =
  'mine' | 'unassigned' | 'all' | 'needs_person' | 'ai' | 'archived' | 'other' | 'spam';
export const INBOX_BOXES: readonly InboxBoxKey[] = [
  'mine',
  'unassigned',
  'all',
  'needs_person',
  'ai',
  /** Put away. The only box that shows archived conversations; every other one hides them. */
  'archived',
  /** Email from people who aren't customers yet (M19). */
  'other',
  /** Email that looks like spam, deleted after 30 days (M19). */
  'spam',
];

/**
 * Whose mail a list shows (M19): the team's with the viewer's own mail among it (each of theirs marked "Only you"), or
 * the viewer's own mail alone ("My mail") — mail to an address that is theirs. The same boxes work over both.
 */
export type InboxMailbox = 'team' | 'mine';

/** What marks someone's own mail (M19), on its row in the list and inside the thread: only they see it. */
export const ONLY_YOU = 'Only you';

/** The email folders beside the Inbox (M19), and a person's own mail: "My mail · 2", "Other mail · 5", "Spam". */
export const MAIL_BOX_NAMES = { mine: 'My mail', other: 'Other mail', spam: 'Spam' } as const;
export function mailBoxLabel(box: keyof typeof MAIL_BOX_NAMES, count = 0): string {
  return count > 0 ? `${MAIL_BOX_NAMES[box]} · ${count}` : MAIL_BOX_NAMES[box];
}

export type ConversationStatus = 'open' | 'snoozed' | 'closed';
export const CONVERSATION_STATUSES: readonly ConversationStatus[] = ['open', 'snoozed', 'closed'];

export const STATUS_LABELS: Readonly<Record<ConversationStatus, string>> = {
  open: 'Open',
  snoozed: 'Snoozed',
  closed: 'Closed',
};

/**
 * Which statuses the list shows: one of them, or all three together (Chris, 2026-12-02: "we need to default to an All
 * that has closed, open, snoozed etc results in the list"). All is where the Inbox starts, on the web and the phone, so
 * a search finds a customer whatever their conversation's status. Archived, Other mail and Spam stay apart.
 */
export type InboxStatus = ConversationStatus | 'all';
export const INBOX_STATUSES: readonly InboxStatus[] = ['all', ...CONVERSATION_STATUSES];
/** Where the list starts, with nothing picked. */
export const INBOX_STATUS_HOME: InboxStatus = 'all';

/**
 * What the Inbox shows, picked in one place (Chris, 2026-11-11): the web's menu beside the search and the phone's
 * Show chip. All and the statuses come first, then where conversations are put away: Archived, and email's Other mail
 * and Spam (M19). The person's own mail is in every one of them beside the team's, marked "Only you", so it has no
 * page of its own. The phone has no Archived: archived conversations never reach it.
 */
export type InboxShowKey = InboxStatus | 'archived' | 'other' | 'spam';
export const INBOX_SHOW: readonly InboxShowKey[] = [
  'all',
  'open',
  'snoozed',
  'closed',
  'archived',
  'other',
  'spam',
];
export const INBOX_SHOW_LABELS: Readonly<Record<InboxShowKey, string>> = {
  all: 'All',
  ...STATUS_LABELS,
  archived: 'Archived',
  other: MAIL_BOX_NAMES.other,
  spam: MAIL_BOX_NAMES.spam,
};

/** Which choice a list is on: Other mail or Spam, Archived, or else its status (All among them). */
export function inboxShowOf(box: InboxBoxKey, status: InboxStatus): InboxShowKey {
  if (box === 'other' || box === 'spam' || box === 'archived') return box;
  return status;
}

/**
 * What picking a choice does to the list. Archived, Other mail and Spam are boxes of their own, their open
 * conversations. A status, or All, keeps the box showing (Mine stays Mine), unless that was one of those three: then
 * it's back to the person's usual box, `home`.
 */
export function inboxShowPick(
  key: InboxShowKey,
  box: InboxBoxKey,
  home: InboxBoxKey,
): { box: InboxBoxKey; status: InboxStatus } {
  if (key === 'archived' || key === 'other' || key === 'spam') return { box: key, status: 'open' };
  return { box: box === 'archived' || box === 'other' || box === 'spam' ? home : box, status: key };
}

/**
 * The Inbox narrowed to one of the business's email addresses (a customer, 1 Dec 2026: "I've got a blake@ and an
 * office@. Can I click on…"). Offered once the business has two or more; texts and chats step aside while it's on.
 */
export const ADDRESS_MENU_WORDS = {
  all: 'All addresses',
  /** The phone's sheet of them. */
  title: 'Show email to',
  /** The menu's name for a screen reader, with what it's on. */
  label: (on: string | null) => `Show email to: ${on ?? 'All addresses'}`,
  /** Under the list's filters while one is picked. */
  only: (address: string) => `Only email to ${address}`,
  clear: 'Show all',
  /** An empty list while one is picked: no mail to it has reached HandsFreeOS. */
  empty: (address: string) => ({
    title: `No email to ${address} yet`,
    body: 'Mail to this address shows here once it reaches HandsFreeOS. If some should be here, check Settings → Email.',
  }),
  /** The empty list's button that puts every address back. */
  showAll: 'Show all addresses',
} as const;

/** The two statuses besides one: Snoozed and Closed besides Open. */
export const otherStatuses = (picked: ConversationStatus): ConversationStatus[] =>
  CONVERSATION_STATUSES.filter((s) => s !== picked);

/**
 * Whether a search shows the other statuses' matches too (Chris, 2026-12-02): with one status picked, its matches come
 * first, and the matches in the other two follow under a line, so somebody looking for Blake while on Open still finds
 * him when his conversation is closed. Only a search, and only where statuses apply: not Archived, Other mail or Spam.
 */
export function searchesOtherStatuses(
  box: InboxBoxKey,
  status: InboxStatus,
  q: string,
): status is ConversationStatus {
  return status !== 'all' && !!q.trim() && box !== 'archived' && box !== 'other' && box !== 'spam';
}

/** What the list says around the other statuses' matches. */
export const OTHER_STATUSES_WORDS = {
  /** The line above them: "In Snoozed and Closed". */
  heading: (picked: ConversationStatus): string =>
    `In ${otherStatuses(picked)
      .map((s) => STATUS_LABELS[s])
      .join(' and ')}`,
  /** Above that line when nothing in the picked status matches: "Nothing open matches “Blake”." */
  none: (picked: ConversationStatus, q: string): string =>
    `Nothing ${STATUS_LABELS[picked].toLowerCase()} matches “${q}”.`,
} as const;

/** The line above Other mail and Spam: what's in it, and how a conversation gets out. */
export const INBOX_SHOW_NOTES = {
  other:
    'Email from people who aren’t customers yet, and mail you moved here. Open one and press Move to Inbox to bring it in.',
  spam: 'Email that looks like spam, the team’s and yours. It’s deleted after 30 days. Open one and press Not spam if it isn’t.',
  /** Back to the Inbox, as it starts: All. */
  back: 'Back to Inbox',
  /** What the dot on the menu means: something unread in Other mail. */
  otherUnread: 'Something unread in Other mail',
} as const;

/**
 * "Mine · 3".
 *
 * `narrowed` is a business that has said each person sees their own threads (M17). Then "All" is a promise
 * the box cannot keep — it holds what *this person* may see — so it reads "Everyone", which is true of the
 * people rather than of the threads, and is what a member pressing it is actually asking for.
 */
export function boxLabel(
  box: 'mine' | 'unassigned' | 'all',
  count: number,
  narrowed = false,
): string {
  const name =
    box === 'mine' ? 'Mine' : box === 'unassigned' ? 'Unassigned' : narrowed ? 'Everyone' : 'All';
  return `${name} · ${count}`;
}

/** "Needs a person" and the teammate's own box, by its name. */
export const NEEDS_PERSON = 'Needs a person';

export const firstName = (full: string): string => full.trim().split(/\s+/)[0] || full;

/** What a row needs to know about its conversation. */
export interface RowFacts {
  readonly channel: ConversationChannel;
  readonly counterpartDisplay: string;
  readonly status: ConversationStatus;
  readonly person: { readonly id: string; readonly fullName: string } | null;
  readonly unreadCount: number;
  readonly lastMessageAt: string | null;
  readonly lastPreview: string | null;
  readonly lastDirection: 'inbound' | 'outbound' | null;
  readonly lastSentBy: { readonly id: string; readonly fullName: string } | null;
  readonly awaitingReplySince: string | null;
  readonly snoozedUntil: string | null;
  readonly openLead: { readonly stageName: string } | null;
  readonly handledBy: 'none' | 'ai' | 'person';
  readonly teammate: { readonly name: string } | null;
  readonly needsPersonSince: string | null;
  readonly onSiteNow: boolean;
  /** The customer's lanes, so a row can say they also write to another of the business's lines (0089). */
  readonly lanes?: readonly { readonly channel: ConversationChannel }[];
  /** A customer this unlinked row looks like, offered rather than merged (0089). */
  readonly sameAs?: { readonly fullName: string } | null;
  /** Someone's own mail (M19): never a customer while it's theirs, so nothing offers to make it one. */
  readonly private?: boolean;
  /** The business's folder it is in (2 Dec 2026, "Like Gmail"), or null. */
  readonly mailFolder?: { readonly id: string; readonly name: string } | null;
}

/** Who a row is: the customer, or the number, address or chat visitor nobody has linked. */
export const rowName = (c: Pick<RowFacts, 'person' | 'counterpartDisplay'>): string =>
  c.person?.fullName ?? c.counterpartDisplay;

/** "You: …" and "Marco: …" for what the business sent; the customer's words as they are. */
export function previewLine(
  c: Pick<RowFacts, 'lastMessageAt' | 'lastPreview' | 'lastDirection' | 'lastSentBy'>,
  myUserId: string,
): string {
  if (!c.lastMessageAt) return 'No messages yet';
  const text = c.lastPreview ?? '';
  if (c.lastDirection !== 'outbound' || !c.lastSentBy) return text;
  return `${c.lastSentBy.id === myUserId ? 'You' : firstName(c.lastSentBy.fullName)}: ${text}`;
}

/** One chip under a row, in the order the row shows them. */
export type RowChip =
  | { readonly kind: 'private'; readonly label: string }
  | { readonly kind: 'needs_person'; readonly label: string }
  | { readonly kind: 'wait'; readonly minutes: number; readonly label: string }
  | { readonly kind: 'ai'; readonly label: string }
  | { readonly kind: 'on_site'; readonly label: string }
  | { readonly kind: 'stage'; readonly label: string }
  | { readonly kind: 'new_number'; readonly label: string }
  | { readonly kind: 'lanes'; readonly label: string }
  | { readonly kind: 'same_as'; readonly label: string }
  | { readonly kind: 'snoozed'; readonly label: string }
  | { readonly kind: 'closed'; readonly label: string }
  | { readonly kind: 'folder'; readonly label: string };

/**
 * What needs attention on a row: the viewer's own mail first ("Only you", M19: it sits among the team's threads, and
 * this is what tells them apart), how long the customer has waited (amber once past the reminder threshold), the AI
 * teammate ("Ava", "Ava · draft waiting", or "Needs a person" with how long since), a chat visitor still on the site,
 * the open lead's stage, a number that isn't a customer yet, snoozed or closed, and the folder it's in (as Gmail shows a
 * label) when the list isn't that folder's.
 */
export function conversationChips(
  c: RowFacts,
  opts: {
    /** Minutes a customer waits before the row says so (the business's reminder setting). */
    readonly waitThreshold: number;
    /** The teammate's reply waits for someone's OK. */
    readonly draftWaiting?: boolean;
    /** The business's time zone, for "Snoozed until 3:10 PM". */
    readonly timeZone: string;
    readonly now?: number;
    /**
     * How the teammate's chip names what it does: "Ava" on the web's narrow column, "Ava is handling" on the phone app
     * (its canvas). Either way a draft waiting reads "Ava · draft waiting".
     */
    readonly teammateChip?: 'name' | 'handling';
    /** The folder whose list this is, so its own rows don't each say so. */
    readonly folderShown?: string | null;
  },
): RowChip[] {
  const now = opts.now ?? Date.now();
  const chips: RowChip[] = [];
  if (c.private) chips.push({ kind: 'private', label: ONLY_YOU });
  const needsPerson = c.status === 'open' && !!c.needsPersonSince;
  const aiName = c.handledBy === 'ai' ? (c.teammate?.name ?? null) : null;
  const handedFor = needsPerson ? minutesWaiting(c.needsPersonSince, now) : null;
  const waited = c.status === 'open' ? minutesWaiting(c.awaitingReplySince, now) : null;
  const wait = (minutes: number): RowChip => ({
    kind: 'wait',
    minutes,
    label: waitingFor(minutes, { capital: true }),
  });
  if (needsPerson) {
    chips.push({ kind: 'needs_person', label: NEEDS_PERSON });
    if (handedFor !== null) chips.push(wait(handedFor));
  } else if (aiName)
    chips.push({
      kind: 'ai',
      label: opts.draftWaiting
        ? `${aiName} · draft waiting`
        : opts.teammateChip === 'handling'
          ? `${aiName} is handling`
          : aiName,
    });
  if (c.onSiteNow) chips.push({ kind: 'on_site', label: 'On the site now' });
  if (!needsPerson && waited !== null && waited >= opts.waitThreshold) chips.push(wait(waited));
  if (c.openLead) chips.push({ kind: 'stage', label: c.openLead.stageName });
  /**
   * The customer writes to the business in more than one place (0089).
   *
   * The row is the customer now, not the thread, so this is what tells somebody that opening it shows one of
   * several conversations — otherwise a row quietly hiding a second line looks like a row with one.
   * Counted by channel, because "2 lines" and "Text and email" answer different questions and only the
   * second is worth the width: which kinds of conversation this customer has.
   */
  const kinds = new Set((c.lanes ?? []).map((l) => l.channel));
  if ((c.lanes?.length ?? 0) > 1)
    chips.push({
      kind: 'lanes',
      label:
        kinds.size > 1
          ? [...kinds].map(channelWord).join(' · ')
          : `${c.lanes!.length} ${kinds.has('email') ? 'addresses' : 'lines'}`,
    });
  if (!c.person && c.channel !== 'chat' && c.channel !== 'portal' && !c.private) {
    // Offered, never taken: one click links them, and until somebody clicks, the row stays what it is.
    if (c.sameAs) chips.push({ kind: 'same_as', label: `Same as ${c.sameAs.fullName}?` });
    else
      chips.push({
        kind: 'new_number',
        label:
          c.channel === 'messenger' || c.channel === 'instagram'
            ? `New on ${channelWord(c.channel)}`
            : 'New number',
      });
  }
  if (c.status === 'snoozed' && c.snoozedUntil)
    chips.push({
      kind: 'snoozed',
      label: `Snoozed until ${zonedWhen(new Date(c.snoozedUntil), opts.timeZone, new Date(now))}`,
    });
  if (c.status === 'closed') chips.push({ kind: 'closed', label: 'Closed' });
  if (c.mailFolder && c.mailFolder.id !== opts.folderShown)
    chips.push({ kind: 'folder', label: c.mailFolder.name });
  return chips;
}

/** What a channel is called on a chip, and on the phone's row of a client's portal thread ("Portal"). */
export const channelWord = (channel: ConversationChannel): string =>
  channel === 'sms'
    ? 'Text'
    : channel === 'email'
      ? 'Email'
      : channel === 'portal'
        ? 'Portal'
        : channel === 'messenger'
          ? 'Messenger'
          : channel === 'instagram'
            ? 'Instagram'
            : 'Chat';

/** "Assigned to Marco Diaz", for the assignee's avatar on a row. */
export const assignedToLabel = (fullName: string): string => `Assigned to ${fullName}`;

/** The unread count on a row: "99+" past 99. */
export const unreadLabel = (count: number): string => (count > 99 ? '99+' : String(count));

/**
 * The "Unread" filter's label: "Unread · 3" when the count is known, "Unread" when it isn't (the badges count open
 * conversations in Mine, Unassigned and All, so a snoozed list or the teammate's boxes have no count to show).
 */
export const unreadFilterLabel = (count: number | null): string =>
  count === null ? 'Unread' : `Unread · ${count}`;

/** What an empty list says, for its box, status and search, and whether only unread ones were asked for. */
export function inboxEmptyWords(
  box: InboxBoxKey,
  status: InboxStatus,
  q: string,
  name: string,
  unread = false,
  mailbox: InboxMailbox = 'team',
): { title: string; body: string } {
  if (q)
    return {
      title: `Nothing matches “${q}”`,
      body: 'Try a name, a number or words from a message.',
    };
  if (unread)
    return {
      title: 'Nothing unread',
      body: 'You’ve read everything here. Turn off Unread to see the rest.',
    };
  if (box === 'needs_person')
    return {
      title: 'Nobody is waiting for a person',
      body: `Conversations ${name} hands to a person land here. They leave the box once someone replies.`,
    };
  if (box === 'ai')
    return {
      title: `${name} isn’t handling anything right now`,
      body: `Conversations ${name} answers show here, until someone takes one over.`,
    };
  if (box === 'other')
    return {
      title: 'No other mail',
      body:
        mailbox === 'mine'
          ? 'Mail you move out of your own inbox lands here.'
          : 'Email from people who aren’t customers yet lands here, so the Inbox stays for customers.',
    };
  if (box === 'spam')
    return {
      title: 'No spam',
      body: 'Email that looks like spam lands here, and is deleted after 30 days.',
    };
  if (box === 'archived')
    return {
      title: 'Nothing archived',
      body: 'Conversations you put away land here, and can be brought back any time.',
    };
  if (mailbox === 'mine' && (status === 'open' || status === 'all'))
    return {
      title: 'Nothing in your mail',
      body: 'Mail to your own address lands here. Only you see it, until you share a thread with the team.',
    };
  if (status === 'snoozed')
    return { title: 'Nothing snoozed', body: 'Conversations you snooze or close show up here.' };
  if (status === 'closed')
    return { title: 'Nothing closed yet', body: 'Conversations you snooze or close show up here.' };
  // All: open, snoozed and closed together, so an empty one has never had a conversation.
  if (status === 'all')
    return box === 'mine'
      ? {
          title: 'Nothing assigned to you yet',
          body: 'Conversations assigned to you show here, open or closed.',
        }
      : {
          title: 'No conversations yet',
          body: 'New texts, calls and emails land here as they arrive.',
        };
  return {
    title: box === 'mine' ? 'Nothing waiting on you' : 'All caught up',
    body: 'New texts, calls and emails land here as they arrive.',
  };
}
