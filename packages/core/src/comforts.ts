/**
 * Small comforts the owner asked for on 1 Dec 2026 ("build them all"), after a list of what top apps do and
 * HandsFreeOS didn't: a warning before unsaved changes are lost, the app's own "are you sure?" box, Undo, keyboard
 * shortcuts, copy buttons, recently opened things, a New button on every page. Their words live here so the web and
 * the phone say the same. Browser-safe.
 */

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
