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

// ---------- Ask HandsFreeOS on the keyboard (docs/phone-keyboard.md, "Ask HandsFreeOS") ----------

/** The most a question typed on the keyboard runs to, and the most of what was copied that goes with one. */
export const KEYBOARD_ASK_MAX = 600;
export const KEYBOARD_COPIED_MAX = 4000;

/**
 * A question from the keyboard's Ask box: `POST /v1/keyboard/ask` on the worker, answered by the same Assistant as in
 * the app, as that person. Only what they typed in the Ask box travels, and what they copied when they tapped Use
 * what I copied.
 */
export const KeyboardAskInput = z.object({
  workspaceId: uuid,
  /** The chat this sitting's questions are in: an answer's `threadId`, sent back with the next question. */
  threadId: uuid.optional(),
  text: z
    .string()
    .trim()
    .min(1, 'Type a question first.')
    .max(KEYBOARD_ASK_MAX, `Keep a question to ${KEYBOARD_ASK_MAX} characters.`),
  /** What they copied, sent only on their tap. The Assistant reads it for this question, and it isn't kept. */
  copied: z.string().trim().max(KEYBOARD_COPIED_MAX).optional(),
  /** Try again: the same question, wanted another way. */
  again: z.boolean().optional(),
});
export type KeyboardAskInput = z.infer<typeof KeyboardAskInput>;

/**
 * A card under an answer, as a keyboard draws it: a title and a few lines. The worker flattens the Assistant's own
 * cards into these (`keyboardAskCard`), so a new kind of card needs no new keyboard.
 */
export const KeyboardAskCard = z.object({
  /**
   * `confirm` waits for the person's Confirm or Cancel, `done` is something the Assistant did on its own, `info` is
   * something it looked up. A string, so a keyboard draws a kind it doesn't know as `info`.
   */
  kind: z.string(),
  /** A confirm card's tool call, which Confirm and Cancel answer (`/v1/assistant/tool-calls/:id/confirm`, `/cancel`). */
  id: uuid.nullable(),
  title: z.string(),
  /** Its lines, in order: "To: Mike Johnson", "Thu, Sep 24: 9:00 AM, 10:30 AM". A tap on one types it. */
  lines: z.array(z.string()),
  /** A confirm card's message, as it will be sent. */
  body: z.string().nullable(),
  /** What to know before saying yes: quiet hours, a clash. */
  warnings: z.array(z.string()),
  /** The Confirm button's words. Null when the card can't be answered on a keyboard, and then `note` says where. */
  confirm: z.string().nullable(),
  note: z.string().nullable(),
});
export type KeyboardAskCard = z.infer<typeof KeyboardAskCard>;

export const KeyboardAskAnswer = z.object({
  /** The chat it's in, for a follow-up. */
  threadId: uuid,
  /** The answer in plain words: what Insert types. */
  text: z.string(),
  cards: z.array(KeyboardAskCard),
});
export type KeyboardAskAnswer = z.infer<typeof KeyboardAskAnswer>;

/** What `POST /v1/keyboard/ask` streams, one `data:` line of JSON each. A keyboard skips a `type` it doesn't know. */
export const KeyboardAskEvent = z.discriminatedUnion('type', [
  /**
   * The answer has started: Stop reaches it by `runId` (`POST /v1/assistant/runs/:id/stop`), and `threadId` is the
   * chat it's in, so a question stopped and asked again stays in the same chat.
   */
  z.object({ type: z.literal('run'), runId: uuid, threadId: uuid }),
  /** What the Assistant is doing now: "Looking at the customer". */
  z.object({ type: z.literal('step'), label: z.string() }),
  z.object({ type: z.literal('answer'), answer: KeyboardAskAnswer }),
  /** Why there's no answer, in words to show. */
  z.object({ type: z.literal('error'), code: z.string(), message: z.string() }),
]);
export type KeyboardAskEvent = z.infer<typeof KeyboardAskEvent>;

/** The one-tap rewrites, by the id a keyboard sends. */
export const KEYBOARD_REWRITE_IDS = [
  'friendlier',
  'shorter',
  'professional',
  'spelling',
  'translate',
] as const;
export type KeyboardRewriteId = (typeof KEYBOARD_REWRITE_IDS)[number];

/**
 * A one-tap rewrite: `POST /v1/keyboard/rewrite` on the worker. The words are the Ask box's, the answer showing, or
 * what the person copied and chose to use: never what's typed in another app.
 */
export const KeyboardRewriteInput = z.object({
  workspaceId: uuid,
  text: z
    .string()
    .trim()
    .min(1, 'Type or copy some words to rewrite first.')
    .max(KEYBOARD_COPIED_MAX, 'That’s too long to rewrite here. Try a shorter piece of it.'),
  how: z.enum(KEYBOARD_REWRITE_IDS),
  /** For `translate`: the language's id, one of KEYBOARD_LANGUAGES. */
  language: z.string().max(12).optional(),
});
export type KeyboardRewriteInput = z.infer<typeof KeyboardRewriteInput>;

export const KeyboardRewriteOutput = z.object({ text: z.string() });
export type KeyboardRewriteOutput = z.infer<typeof KeyboardRewriteOutput>;
