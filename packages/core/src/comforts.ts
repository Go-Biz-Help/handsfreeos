/**
 * Small comforts the owner asked for on 1 Dec 2026 ("build them all"), after a list of what top apps do and
 * HandsFreeOS didn't: a warning before unsaved changes are lost, the app's own "are you sure?" box, Undo, keyboard
 * shortcuts, copy buttons, recently opened things, a New button on every page. Their words live here so the web and
 * the phone say the same. Browser-safe.
 */
import type { WorkspacePermission } from './permissions';

/** Before leaving a page with changes that aren't saved. */
export const LEAVE_WORDS = {
  title: 'Leave without saving?',
  body: 'Your changes here aren’t saved yet. If you leave now, they’re lost.',
  leave: 'Leave',
  stay: 'Keep editing',
} as const;

/** The app's own "are you sure?" box, where a page asks before it goes ahead. */
export const ASK_FIRST_WORDS = {
  yes: 'OK',
  no: 'Cancel',
} as const;

/** Undo, on the note that says something happened. */
export const UNDO_WORDS = {
  undo: 'Undo',
  /** Something deleted and brought straight back. */
  restored: (what: string) => `${what} is back.`,
  restoredMany: (n: number) => `${n} are back.`,
  /** A task ticked done, ticked back. */
  reopened: 'Task is open again.',
} as const;

/** Copying a phone number, an email or an address with one click. */
export const COPY_WORDS = {
  copy: 'Copy',
  copyPhone: 'Copy phone number',
  copyEmail: 'Copy email address',
  copyAddress: 'Copy address',
  copied: 'Copied',
  copiedPhone: 'Phone number copied.',
  copiedEmail: 'Email address copied.',
  copiedAddress: 'Address copied.',
  /** The browser wouldn't let the page copy (an old browser, or permission refused). */
  failed: 'Your browser didn’t let us copy that. Select it and copy it yourself.',
  openMap: 'Open in Maps',
} as const;

/** A link to an address in the maps app: Apple Maps on an iPhone, iPad or Mac, Google Maps everywhere else. */
export function mapsHref(address: string, apple: boolean): string {
  const q = encodeURIComponent(address.trim());
  return apple
    ? `https://maps.apple.com/?q=${q}`
    : `https://www.google.com/maps/search/?api=1&query=${q}`;
}

/** What the ask-first box shows for a question written as one string ("Archive Widget? It stays on…"). */
export interface AskFirstWords {
  readonly title: string;
  readonly body?: string;
  readonly yes?: string;
  readonly no?: string;
  readonly danger: boolean;
}

/** Verbs a question can start with that make a good yes button, and whether each is hard to take back. */
const ASK_VERBS: Readonly<
  Record<string, { readonly yes: string; readonly no?: string; readonly danger: boolean }>
> = {
  archive: { yes: 'Archive', danger: false },
  // "Cancel the showing?" can't have a Cancel button that means the opposite.
  cancel: { yes: 'Cancel it', no: 'Keep it', danger: true },
  delete: { yes: 'Delete', danger: true },
  remove: { yes: 'Remove', danger: true },
  retire: { yes: 'Retire', danger: true },
  disconnect: { yes: 'Disconnect', danger: true },
  stop: { yes: 'Stop', danger: true },
  swap: { yes: 'Swap', danger: false },
  publish: { yes: 'Publish', danger: false },
  merge: { yes: 'Merge', danger: false },
};

/**
 * Splits a question written as one string into the box's title (up to the first question mark) and the rest, and
 * picks the yes button from its first word ("Archive Widget?" → Archive). One with no question mark is all title.
 */
export function askFirstOf(text: string): AskFirstWords {
  const t = text.trim();
  const q = t.search(/\?(\s|$)/);
  const title = q === -1 ? t : t.slice(0, q + 1);
  const body = q === -1 ? '' : t.slice(q + 1).trim();
  const verb =
    ASK_VERBS[
      title
        .split(/\s/)[0]!
        .toLowerCase()
        .replace(/[^a-z]/g, '')
    ];
  return {
    title,
    ...(body ? { body } : {}),
    ...(verb ? { yes: verb.yes } : {}),
    ...(verb?.no ? { no: verb.no } : {}),
    danger: verb?.danger ?? false,
  };
}

/** How Contacts' people are sorted (person.list's `sort`). */
export type ContactSort = 'name' | 'newest' | 'activity' | 'recent';

export const CONTACT_SORTS: readonly { readonly value: ContactSort; readonly label: string }[] = [
  { value: 'name', label: 'Name, A to Z' },
  { value: 'newest', label: 'Newest added' },
  { value: 'activity', label: 'Last heard from' },
  { value: 'recent', label: 'Recently changed' },
];

/** Reads a sort from an address; anything else is by name. */
export function contactSortOf(v: string | null | undefined): ContactSort {
  return CONTACT_SORTS.some((s) => s.value === v) ? (v as ContactSort) : 'name';
}

/**
 * Contacts remembers how it was last left, and keeps named views (1 Dec 2026). The filters are an address's query
 * (`show=clients&tag=…&sort=activity`), so a view is a link too. The search box isn't kept: a search is for now.
 */
export const CONTACT_VIEW_WORDS = {
  sort: 'Sort',
  views: 'Views',
  everyone: 'Everyone',
  save: 'Save this view…',
  saveTitle: 'Save this view',
  saveBody: 'Its filters and sort, under a name, in Views. Kept on this computer for you.',
  nameLabel: 'Name',
  namePlaceholder: 'e.g. Clients in Austin',
  saveButton: 'Save view',
  saved: (name: string) => `Saved “${name}” in Views.`,
  remove: (name: string) => `Remove “${name}”`,
  removed: (name: string) => `Removed “${name}” from Views.`,
  clear: 'Clear filters',
  nothingToSave: 'Pick a filter or a sort first: this is the whole list as it comes.',
} as const;

/** The most views one person keeps in one business. */
export const CONTACT_VIEWS_KEPT = 20;

/** The query words a view keeps: everything but the search box and the tab. */
const VIEW_PARAMS = ['show', 'tag', 'assigned', 'archived', 'sort'] as const;

/** The part of an address's query a view keeps, in a fixed order, or '' for the whole list as it comes. */
export function contactViewQuery(query: string): string {
  const from = new URLSearchParams(query.replace(/^\?/, ''));
  const out = new URLSearchParams();
  for (const k of VIEW_PARAMS) {
    const v = from.get(k);
    if (v && !(k === 'sort' && v === 'name')) out.set(k, v);
  }
  return out.toString();
}

/**
 * Recently viewed (1 Dec 2026): the customers, companies, invoices and estimates this person opened lately, newest
 * first, kept on the device. Search everything's box lists them when it's empty, above the recent searches.
 */
export type ViewedKind = 'person' | 'company' | 'invoice' | 'estimate';

export interface Viewed {
  readonly kind: ViewedKind;
  readonly id: string;
  /** What the row says: their name, or the invoice's number and who it's for. */
  readonly name: string;
  readonly href: string;
  /** When it was opened, in milliseconds. */
  readonly at: number;
}

export const VIEWED_KEPT = 8;

export const VIEWED_WORDS = {
  title: 'Recently viewed',
  kinds: { person: 'Contact', company: 'Company', invoice: 'Invoice', estimate: 'Estimate' },
} as const satisfies { title: string; kinds: Record<ViewedKind, string> };

const VIEWED_KINDS: readonly ViewedKind[] = ['person', 'company', 'invoice', 'estimate'];

/** The kept list as it reads back, dropping anything broken (an old copy, or one edited by hand). */
export function readViewed(raw: unknown): readonly Viewed[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (v): v is Viewed =>
        !!v &&
        typeof v === 'object' &&
        VIEWED_KINDS.includes(v.kind) &&
        typeof v.id === 'string' &&
        typeof v.name === 'string' &&
        !!v.name.trim() &&
        typeof v.href === 'string' &&
        v.href.startsWith('/') &&
        typeof v.at === 'number',
    )
    .slice(0, VIEWED_KEPT);
}

/** The list after opening one: it moves to the top (once), and the oldest past VIEWED_KEPT go. */
export function nextViewed(list: readonly Viewed[], opened: Viewed): readonly Viewed[] {
  const rest = list.filter((v) => !(v.kind === opened.kind && v.id === opened.id));
  return [opened, ...rest].slice(0, VIEWED_KEPT);
}

/**
 * "+ New" from any page (1 Dec 2026): the things a person makes most, each only for who may make it. The web opens
 * each where it's made (a contact on Contacts, a task on Tasks…); `N` opens the menu from the keyboard.
 */
export type NewThing = 'contact' | 'message' | 'task' | 'appointment' | 'invoice' | 'estimate';

export const NEW_THINGS: readonly {
  readonly key: NewThing;
  readonly needs: WorkspacePermission | null;
}[] = [
  { key: 'contact', needs: 'records.write' },
  { key: 'message', needs: 'inbox.use' },
  { key: 'task', needs: null },
  { key: 'appointment', needs: 'appointments.write' },
  { key: 'invoice', needs: 'money.bill' },
  { key: 'estimate', needs: 'money.bill' },
];

export const NEW_WORDS = {
  button: 'New',
  label: 'Make something new',
  things: {
    contact: 'Contact',
    message: 'Message',
    task: 'Task',
    appointment: 'Appointment',
    invoice: 'Invoice',
    estimate: 'Estimate',
  },
} as const satisfies { button: string; label: string; things: Record<NewThing, string> };

/** What this person may make from "+ New", in order. */
export const newThingsFor = (permissions: readonly string[]): readonly NewThing[] =>
  NEW_THINGS.filter((t) => !t.needs || permissions.includes(t.needs)).map((t) => t.key);

/**
 * Keyboard shortcuts on a computer (1 Dec 2026). Single keys, never while typing in a box: `G` then a letter goes to
 * a place in the menu, `J` and `K` move through a list (conversations in the Inbox, people in Contacts), `/` puts
 * the cursor in Search everything, `N` opens "+ New", and `?` lists them all.
 */
export const GO_KEYS = {
  h: { path: '', label: 'Home', needs: null },
  i: { path: '/inbox', label: 'Inbox', needs: 'inbox.use' },
  c: { path: '/customers', label: 'Contacts', needs: null },
  p: { path: '/pipeline', label: 'Pipeline', needs: null },
  a: { path: '/calendar', label: 'Calendar', needs: null },
  t: { path: '/tasks', label: 'Tasks', needs: null },
  m: { path: '/money', label: 'Money', needs: 'money.read' },
  s: { path: '/settings', label: 'Settings', needs: null },
} as const satisfies Record<
  string,
  { path: string; label: string; needs: WorkspacePermission | null }
>;
export type GoKey = keyof typeof GO_KEYS;

/** The place `G` then `key` opens for this person, or null (another key, or a place they can't open). */
export function goPathOf(key: string, permissions: readonly string[]): string | null {
  const place = (GO_KEYS as Record<string, { path: string; needs: string | null }>)[
    key.toLowerCase()
  ];
  if (!place || (place.needs && !permissions.includes(place.needs))) return null;
  return place.path;
}

export const SHORTCUT_WORDS = {
  title: 'Keyboard shortcuts',
  body: 'Press a key anywhere in the app, as long as you’re not typing in a box.',
  then: 'then',
  or: 'or',
  groups: [
    {
      title: 'Anywhere',
      rows: [
        { keys: ['/'], label: 'Search everything' },
        // `mod` is ⌘ on a Mac and Ctrl elsewhere: each screen draws its own.
        { keys: ['mod', 'K'], label: 'Search everything, even while typing' },
        { keys: ['mod', 'J'], label: 'Ask HandsFreeOS' },
        { keys: ['N'], label: 'New contact, task, appointment…' },
        { keys: ['?'], label: 'Show these shortcuts' },
        { keys: ['Esc'], label: 'Close a window or menu' },
      ],
    },
    {
      title: 'Lists',
      rows: [
        { keys: ['J', '↓'], label: 'Next conversation or person' },
        { keys: ['K', '↑'], label: 'Previous one' },
        { keys: ['↵'], label: 'Open it' },
      ],
    },
  ],
  goTitle: 'Go to',
} as const;

/** Acting on several rows at once (1 Dec 2026): the Inbox's, Tasks' and Invoices' Select. */
export const BULK_WORDS = {
  select: 'Select',
  done: 'Done',
  selectAll: 'Select all',
  selected: (n: number) => `${n} selected`,
  markRead: 'Mark read',
  markUnread: 'Mark unread',
  close: 'Close',
  complete: 'Mark done',
  markedRead: (n: number) =>
    n === 1 ? 'Marked 1 conversation read.' : `Marked ${n} conversations read.`,
  markedUnread: (n: number) =>
    n === 1 ? 'Marked 1 conversation unread.' : `Marked ${n} conversations unread.`,
  closed: (n: number) => (n === 1 ? 'Closed 1 conversation.' : `Closed ${n} conversations.`),
  completed: (n: number) => (n === 1 ? 'Marked 1 task done.' : `Marked ${n} tasks done.`),
  deleteTasksAsk: (n: number) => (n === 1 ? 'Delete 1 task?' : `Delete ${n} tasks?`),
  deleteTasksYes: (n: number) => (n === 1 ? 'Delete task' : `Delete ${n} tasks`),
  deletedTasks: (n: number) => (n === 1 ? 'Deleted 1 task.' : `Deleted ${n} tasks.`),
  /** Some went through and some didn't: how many, and why the first one didn't. */
  someFailed: (failed: number, total: number, why: string) =>
    `${failed} of ${total} didn’t change. ${why}`,
} as const;

/** Right-click and ⋯ menus on rows (1 Dec 2026): customers in Contacts, conversations in the Inbox. */
export const ROW_MENU_WORDS = {
  actionsFor: (name: string) => `Actions for ${name}`,
  open: 'Open',
  openNewTab: 'Open in a new tab',
  call: (phone: string) => `Call ${phone}`,
  email: 'Send an email',
  reopen: 'Reopen',
  delete: 'Delete…',
} as const;
