/**
 * The Inbox's own folders, the web's and the phone's words for them (a customer, 1 Dec 2026: "As long as I can create
 * folders and filter what's in the inbox by email address that's basically all I need"; the owner, 2 Dec: "Like
 * Gmail"). Folders are the team's. Moving a conversation into one takes it out of the Inbox; a new message from the
 * customer brings it back to the Inbox, still in its folder. Browser-safe.
 */

/** As long as a folder's name may be (app.mail_folders). */
export const MAIL_FOLDER_NAME_MAX = 60;

export interface MailFolderCount {
  readonly id: string;
  readonly name: string;
  readonly count: number;
  readonly unread: number;
}

/**
 * What's wrong with a name typed for a folder, before it's sent, or null: blank, too long, or another folder's
 * (whatever its case), the server's own rules (mail_folder_name_taken) said the same way.
 */
export function mailFolderNameProblem(
  name: string,
  folders: readonly { readonly id: string; readonly name: string }[],
  except?: string,
): string | null {
  const tidy = name.trim();
  if (!tidy) return MAIL_FOLDER_WORDS.nameBlank;
  if (tidy.length > MAIL_FOLDER_NAME_MAX) return MAIL_FOLDER_WORDS.nameLong;
  const taken = folders.find(
    (f) => f.id !== except && f.name.trim().toLowerCase() === tidy.toLowerCase(),
  );
  return taken ? MAIL_FOLDER_WORDS.nameTaken(taken.name) : null;
}

const conversations = (n: number) => (n === 1 ? '1 conversation' : `${n} conversations`);

export const MAIL_FOLDER_WORDS = {
  /** The heading over the folders in the Show menu. */
  heading: 'Folders',
  inbox: 'Inbox',
  newFolder: 'New folder…',
  /** The line above a folder's list. */
  note: (name: string) =>
    `${name}: conversations moved here, out of the Inbox. When a customer writes again, theirs is back in the Inbox too, and stays here.`,
  back: 'Back to Inbox',
  rename: 'Rename',
  remove: 'Remove',
  /** Nothing in a folder yet. */
  emptyTitle: 'Nothing in this folder yet',
  emptyBody:
    'Open a conversation and press Move to folder, or pick some with Select and move them here.',
  /** The phone's, where a row's long press has Move to folder. */
  emptyBodyPhone:
    'Open a conversation and press Move to folder, or press and hold one in the Inbox and move it here.',
  // ---- making and renaming ----
  newTitle: 'New folder',
  renameTitle: 'Rename folder',
  about: 'Everyone on your team sees your folders and what’s in them.',
  name: 'Name',
  placeholder: 'Clients, Invoices, Vendors…',
  make: 'Make folder',
  makeAndMove: 'Make it and move',
  save: 'Save',
  nameBlank: 'Give the folder a name, like Clients or Invoices.',
  nameLong: `Keep a folder’s name to ${MAIL_FOLDER_NAME_MAX} characters.`,
  nameTaken: (name: string) =>
    `There’s a folder called ${name} already. Give this one another name.`,
  made: (name: string) => `Made ${name}.`,
  renamed: (name: string) => `Renamed it ${name}.`,
  // ---- taking one away ----
  removeTitle: (name: string) => `Remove ${name}?`,
  removeAbout: (count: number) =>
    count > 0
      ? `Its ${conversations(count)} go back to the Inbox. No messages are deleted.`
      : 'It’s empty, so nothing else changes.',
  removeConfirm: 'Remove folder',
  removed: (name: string, back: number) =>
    back > 0
      ? `Removed ${name}. Its ${conversations(back)} are back in the Inbox.`
      : `Removed ${name}.`,
  // ---- moving conversations ----
  moveTo: 'Move to folder',
  moveTitle: (count: number) =>
    count > 1 ? `Move ${conversations(count)} to a folder` : 'Move to folder',
  moveAbout: 'It leaves the Inbox until the customer writes again.',
  moveNone: 'No folders yet. Make one below.',
  moveToInbox: 'Move to Inbox',
  /** On the conversation, while it's in a folder. */
  inFolder: (name: string) => `In ${name}`,
  moved: (count: number, name: string) =>
    count > 1 ? `Moved ${conversations(count)} to ${name}.` : `Moved to ${name}.`,
  movedToInbox: (count: number) =>
    count > 1 ? `Moved ${conversations(count)} back to the Inbox.` : 'Moved back to the Inbox.',
  alreadyThere: (name: string) => `It’s in ${name} already.`,
  someFailed: (failed: number, of: number, why: string) => `${failed} of ${of} didn’t move. ${why}`,
} as const;
