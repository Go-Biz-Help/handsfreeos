import { z } from 'zod';
import { uuid } from './common';

/**
 * What the HandsFreeOS keyboard asks for once the person lets it go online (docs/phone-keyboard.md, "Going online"):
 * a search of the business it is on, answered as rows it only has to draw, and the templates and links of a business
 * the phone hasn't opened. Both are look-ups: nothing typed is stored, and what's typed travels in the body.
 *
 * The keyboard is native code that ships in an app build people keep for weeks, so these only grow: every answer
 * field a keyboard reads stays, kinds and icons are strings, and a row it can't place it draws plainly.
 */

export const KeyboardSearchInput = z.object({
  workspaceId: uuid,
  q: z.string().trim().max(120, 'Keep a search to 120 characters.'),
});
export type KeyboardSearchInput = z.infer<typeof KeyboardSearchInput>;

/** One thing a result can type: a phone number, an address, a link. */
export const KeyboardDetail = z.object({
  /** "Phone", "Email", "Address", "Pay link". */
  label: z.string(),
  /** What the line shows under its label. */
  shown: z.string(),
  /** What a tap types. Null when it has to be fetched first (`link`) or is a page in HandsFreeOS (`path`). */
  value: z.string().nullable(),
  /** A customer's own link, asked of the worker on the tap (`POST /v1/money/link`), never before. */
  link: z.object({ kind: z.enum(['invoice', 'estimate']), id: uuid }).nullable(),
  /** A page in HandsFreeOS, as a web path: the keyboard puts the web app's address in front of it. */
  path: z.string().nullable(),
});
export type KeyboardDetail = z.infer<typeof KeyboardDetail>;

export const KeyboardSearchRow = z.object({
  /** `<kind>:<id>`, the same across answers. */
  key: z.string(),
  /** The search kind it came from: `contacts`, `money`, `record.pets`. */
  kind: z.string(),
  /** The picture it gets: person, building, lead, money, message, calendar, task, note, file, form, book, record. */
  icon: z.string(),
  /** What it is, in a word or two: "Contact", "Invoice". */
  what: z.string(),
  title: z.string(),
  /** The grey line under the title, as Search everything prints it. */
  line: z.string().nullable(),
  /** What tapping it offers to type, in order. Never empty. */
  details: z.array(KeyboardDetail),
});
export type KeyboardSearchRow = z.infer<typeof KeyboardSearchRow>;

export const KeyboardSearchOutput = z.object({
  q: z.string(),
  /** Best first, a handful at most: a keyboard shows a strip, not a page. */
  rows: z.array(KeyboardSearchRow),
  /** What to say when there are no rows: too short to search, or nothing found. */
  note: z.string().nullable(),
});
export type KeyboardSearchOutput = z.infer<typeof KeyboardSearchOutput>;

export const KeyboardBusinessGetInput = z.object({ workspaceId: uuid });
export type KeyboardBusinessGetInput = z.infer<typeof KeyboardBusinessGetInput>;

/**
 * A business's rows as the phone gathers them for the one it has open (`KeyboardBusinessInput`), for a business it
 * doesn't: the phone builds the keyboard's copy from either the same way (`buildKeyboardBusiness`).
 */
export const KeyboardBusinessGetOutput = z.object({
  id: uuid,
  name: z.string(),
  settings: z.unknown(),
  site: z
    .object({ slug: z.string().nullable(), name: z.string().nullable(), enabled: z.boolean() })
    .nullable(),
  /** Its own web address once one is serving, without `https://`; null for HandsFreeOS's. */
  domain: z.string().nullable(),
  phoneE164: z.string().nullable(),
  email: z.string().nullable(),
  calendars: z.array(
    z.object({
      name: z.string(),
      slug: z.string().nullable(),
      status: z.string(),
      public: z.boolean(),
      createdAt: z.string().nullable(),
    }),
  ),
  forms: z.array(z.object({ name: z.string(), slug: z.string().nullable(), mode: z.string() })),
  /** Null when this person can't use the Inbox there: the keyboard shows that business's links only. */
  templates: z
    .array(
      z.object({
        id: uuid,
        name: z.string(),
        channel: z.string(),
        body: z.string(),
        folder: z.string().nullable(),
      }),
    )
    .nullable(),
});
export type KeyboardBusinessGetOutput = z.infer<typeof KeyboardBusinessGetOutput>;
