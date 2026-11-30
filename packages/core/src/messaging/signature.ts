/**
 * Email signatures (the owner, 29 Nov 2026: "users need to be able to add a custom email signature and a custom html
 * email signature. should be in the email settings and in the email setup cards of it as well but not required").
 * Browser-safe: Settings → Email, the Account page, the guided setup, the composers and the command all work from
 * these.
 *
 * Then (29 Nov): "the individual emails should have one for each person and the team emails should have one used for
 * it". So which one an email gets follows where it goes from (`senderSignature` in signature-store.ts):
 *
 * - **A team address, or a shared mailbox, has its own** (`signature_text` and `signature_html` on the address or the
 *   mailbox): whoever writes from office@ signs as the team. Everyone reads it; those who manage email change it, in
 *   Settings → Email on the address itself.
 * - **Each person has their own**, in each business (`app.email_signatures`), for their own address and their own
 *   mailbox: a plain text one, an HTML one, or both. Theirs alone to read and change.
 * - **It goes on the emails people write**, on the web, the phone, or through the Assistant asked by them. Never on an
 *   email HandsFreeOS sends by itself (a booking confirmation, an invoice, a campaign), nor on the AI teammate's own
 *   answers.
 * - **Every email they write, unless they say otherwise** (`auto`, a person's own; a team one is always on): the
 *   composer's Signature button leaves it off one email, or (with `auto` off) puts it on one.
 * - **The HTML one is cleaned** before it's kept (signature-clean.ts, server-only), and again by the worker before it
 *   sends. Only what email can carry safely stays: no scripts, forms, frames or click actions, links that are web,
 *   mail or phone links, and pictures from an https:// link.
 * - **The email keeps what it went with** (`messages.signature`), so the thread shows what was sent.
 */
import { z } from 'zod';

/** The longest plain text signature, and its most lines. */
export const EMAIL_SIGNATURE_TEXT_MAX = 2000;
export const EMAIL_SIGNATURE_TEXT_LINES_MAX = 30;
/** The longest HTML signature, as pasted (a signature maker's tables and inline styles run long). */
export const EMAIL_SIGNATURE_HTML_MAX = 50_000;

/** A person's signature in a business. Empty strings when they gave none. */
export interface EmailSignature {
  readonly text: string;
  readonly html: string;
  /** On every email they write, unless they leave it off one. */
  readonly auto: boolean;
}

/** What an email went with, kept on it: its plain text, and its HTML (null: the plain text drawn as HTML). */
export interface MessageSignature {
  readonly text: string;
  readonly html: string | null;
}

/** A team address's or shared mailbox's own signature: on every email written from it. Empty strings for none. */
export interface TeamSignature {
  readonly text: string;
  readonly html: string;
}

/** Nothing saved: no signature, and on by default once there is one. */
export const NO_EMAIL_SIGNATURE: EmailSignature = { text: '', html: '', auto: true };

/** Whether a signature has anything in it. */
export const emailSignatureFilled = (s: Pick<EmailSignature, 'text' | 'html'> | null | undefined) =>
  !!s && (!!s.text.trim() || !!s.html.trim());

/**
 * A plain text signature as it's kept: Windows line ends made plain, trailing spaces and blank lines at either end
 * gone, and two or more blank lines in a row kept as one. No end-anchored patterns: they run slow on long runs of
 * spaces.
 */
export function cleanSignatureText(typed: string): string {
  const lines = typed
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.trimEnd());
  let start = 0;
  let end = lines.length;
  while (start < end && !lines[start]) start += 1;
  while (end > start && !lines[end - 1]) end -= 1;
  return lines
    .slice(start, end)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n');
}

/** What the composer's Signature button starts as: on with `auto`, off without; nothing without a signature. */
export const signatureStartsOn = (s: EmailSignature | null | undefined): boolean =>
  emailSignatureFilled(s) && !!s?.auto;

/** An email's plain text with its signature under the usual "-- " line, which mail apps know a signature by. */
export function withSignatureText(
  body: string,
  signature: MessageSignature | null | undefined,
): string {
  const sig = signature?.text.trim();
  if (!sig) return body;
  return `${body.trimEnd()}\n\n-- \n${sig}`;
}

/** The kinds of thing cleaning takes out of an HTML signature, for "We took out …". */
export const SIGNATURE_REMOVED_KINDS = [
  'script',
  'style',
  'form',
  'frame',
  'action',
  'link',
  'picture',
  'other',
] as const;
export type SignatureRemovedKind = (typeof SIGNATURE_REMOVED_KINDS)[number];

const REMOVED_WORDS: Readonly<Record<SignatureRemovedKind, readonly [string, string]>> = {
  script: ['a script', 'scripts'],
  style: ['a style block', 'style blocks'],
  form: ['a form', 'forms'],
  frame: ['a frame', 'frames'],
  action: ['a click action', 'click actions'],
  link: [
    'a link that isn’t a web, email or phone link',
    'links that aren’t web, email or phone links',
  ],
  picture: ['a picture without an https:// link', 'pictures without an https:// link'],
  other: ['a part email can’t show', 'parts email can’t show'],
};

/** "a script and 2 click actions". */
function removedList(removed: Readonly<Partial<Record<SignatureRemovedKind, number>>>): string {
  const parts = SIGNATURE_REMOVED_KINDS.filter((k) => (removed[k] ?? 0) > 0).map((k) => {
    const n = removed[k]!;
    const [one, many] = REMOVED_WORDS[k];
    return n === 1 ? one : `${n} ${many}`;
  });
  if (parts.length <= 1) return parts[0] ?? '';
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

/** "a@x.com, b@x.com and 2 more". */
function addressList(addresses: readonly string[]): string {
  const shown = addresses.slice(0, 3);
  const more = addresses.length - shown.length;
  if (more > 0) return `${shown.join(', ')} and ${more} more`;
  if (shown.length <= 1) return shown[0] ?? 'it';
  return `${shown.slice(0, -1).join(', ')} and ${shown.at(-1)}`;
}

/** The words for signatures, as the web and the phone show them. */
export const EMAIL_SIGNATURE_WORDS = {
  title: 'Your email signature',
  about:
    'It goes at the bottom of the emails you write from your own address or your own mailbox. Only yours: everyone on the team sets their own. Team addresses have their own signature, under Your addresses. Both boxes are optional.',
  textLabel: 'Plain text signature',
  textHelp: 'Just type it. Web links turn clickable on their own.',
  textPlaceholder: 'Your name\nYour job, Your business\nYour phone number',
  htmlLabel: 'HTML signature',
  htmlHelp: 'Paste it from your signature maker',
  htmlPlaceholder: '<table>…</table>',
  optional: 'optional',
  preview: 'How customers see it',
  previewHtml: 'HTML',
  previewText: 'Plain text',
  previewWords: 'Your email’s words go here…',
  previewNote:
    'Most mail apps show the HTML one. The plain text one is for the few that can’t. Fill in only one and it’s used for both.',
  previewEmpty: 'Type a signature to see it here.',
  auto: 'Add it to every email I write',
  autoHelp: 'you can still leave it off one email',
  save: 'Save signature',
  remove: 'Remove it',
  saved: 'Signature saved.',
  removed: 'Signature removed.',
  /** What cleaning took out, after a save. */
  tookOut: (removed: Readonly<Partial<Record<SignatureRemovedKind, number>>>): string | null => {
    const list = removedList(removed);
    if (!list) return null;
    const n = Object.values(removed).reduce((a, b) => a + (b ?? 0), 0);
    return `We took out ${n === 1 ? '1 thing' : `${n} things`} email can’t carry safely: ${list}. The rest is kept as you pasted it.`;
  },
  pictures: 'Pictures need a web link that starts with https://.',
  /** A team address's own signature, in Settings → Email on the address. */
  teamLabel: 'Signature',
  teamNone: 'No signature yet',
  teamAdd: 'Add a signature',
  teamChange: 'Change',
  teamTitle: (address: string) => `Signature for ${address}`,
  teamAbout: (address: string) =>
    `It goes at the bottom of every email anyone on the team writes from ${address}. Both boxes are optional.`,
  teamSaved: (address: string) => `Signature saved for ${address}.`,
  teamRemoved: (address: string) => `Signature removed from ${address}.`,
  cancel: 'Cancel',
  /** The composer's button. */
  chip: 'Signature',
  chipOn: 'Press it to leave your signature off this one',
  chipOnTeam: (address: string) =>
    `The team’s signature for ${address}. Press it to leave it off this one`,
  chipOff: 'No signature on this one',
  chipOnPhone: 'Tap to leave it off this one',
  /** Under a sent email that went with one. */
  sentWith: 'Signature',
  /** The Account page, for someone who can't open Settings → Email. */
  accountAbout:
    'It goes at the bottom of the emails you write from your own address or your own mailbox. Only yours: everyone on the team sets their own. Team addresses have the team’s signature.',
  /** The guided setup's optional question. */
  guidedKicker: 'Optional',
  guidedQuestion: 'Want a signature on your emails?',
  guidedAbout:
    'It goes at the bottom of the emails you write. You can skip this and add one later in Settings → Email.',
  guidedTeam: 'Team signature',
  guidedTeamFor: (addresses: readonly string[]) =>
    `On emails anyone sends from ${addressList(addresses)}.`,
  guidedMine: 'Your signature',
  guidedMineFor: (addresses: readonly string[]) =>
    `On emails you send from ${addressList(addresses)}. Only yours.`,
  guidedHtmlToggle: 'I have an HTML signature too',
  guidedHtmlAbout:
    'Paste the code from your signature maker. You’ll see how it looks before anything is saved.',
  guidedPhoneHtml:
    'The phone shows the plain text one. See the HTML one on the web, in Settings → Email.',
  guidedPhoneHtmlKept:
    'Your HTML one is kept as it is. See it, or change it, on the web in Settings → Email.',
  skip: 'Skip this',
  /** "Your email so far" and Check it over. */
  sideLabel: 'Signature',
  sideTeam: 'Team',
  sideMine: 'Yours',
  sideNone: 'None',
  sideSkipped: 'Skipped',
  sidePlain: 'Plain text',
  sideHtml: 'HTML',
  sideBoth: 'Plain text and HTML',
  /** The guided setup kept them only as answers until now. */
  reviewSaved: 'Saved when you press Set it up.',
} as const;

/** "Plain text and HTML", "HTML", "Plain text" or "None", for a signature's two boxes. */
export function emailSignatureKindWords(s: Pick<EmailSignature, 'text' | 'html'>): string {
  const t = !!s.text.trim();
  const h = !!s.html.trim();
  const W = EMAIL_SIGNATURE_WORDS;
  return t && h ? W.sideBoth : h ? W.sideHtml : t ? W.sidePlain : W.sideNone;
}

// ---------- what the command takes ----------

export const EmailSignatureText = z
  .string()
  .max(
    EMAIL_SIGNATURE_TEXT_MAX,
    `Keep the plain text signature under ${EMAIL_SIGNATURE_TEXT_MAX} characters.`,
  )
  .transform(cleanSignatureText)
  .refine(
    (t) => t.split('\n').length <= EMAIL_SIGNATURE_TEXT_LINES_MAX,
    `Keep the plain text signature to ${EMAIL_SIGNATURE_TEXT_LINES_MAX} lines or fewer.`,
  );

export const EmailSignatureHtml = z
  .string()
  .max(
    EMAIL_SIGNATURE_HTML_MAX,
    'That HTML signature is too long to keep. Take out pictures pasted into it (use a web link to each instead), then try again.',
  );
