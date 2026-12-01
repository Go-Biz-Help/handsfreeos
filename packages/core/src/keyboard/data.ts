/**
 * The copy of a business's templates and links that the HandsFreeOS keyboard reads (docs/phone-keyboard.md).
 *
 * The keyboard is native code (Swift on iPhone, Kotlin on Android) that only draws, and this copy never holds a
 * sign-in or a customer's details (what it goes online with, once the person lets it, is `online.ts`'s). So the app
 * works everything out here and writes the result where the keyboard can read it: the App Group on iPhone, the app's
 * own preferences on Android. Every template is split into parts ahead of time: the business's own details
 * and links are filled in already, a first name is a part the keyboard asks for (the owner's pick, 27 Nov 2026), and a
 * placeholder nothing on a phone can fill (a lead's title) stays as typed, named in the template's note. All the
 * keyboard does is join the parts.
 *
 * Browser-safe and pure: the phone gathers the rows, this decides what they say.
 */
import { formatPhone } from '../crm/phone';
import { publicFormPath } from '../forms/links';
import type { KeyboardBusinessGetOutput } from '../schemas/keyboard';
import { parseTag, render } from '../workflows/templates';
import { KEYBOARD_EMOJI, type KeyboardEmojiGroup } from './emoji';
import {
  KEYBOARD_NAME_FALLBACK,
  KEYBOARD_PANEL_WORDS,
  keyboardGapsNote,
  type KeyboardPanelWords,
} from './words';

/** Bumped when the shape changes: a keyboard reads only the versions it knows, and says to update the app. */
export const KEYBOARD_DATA_VERSION = 1;

/** Where the app keeps the copy, under the shared store (modules/hfos-shared). */
export const KEYBOARD_DATA_KEY = 'keyboard';
/** What the iPhone keyboard writes back when it opens with Full Access, so the setup screen can say it works. */
export const KEYBOARD_SEEN_KEY = 'keyboard-seen';
/** The person's choices for the keyboard on this phone (`KeyboardPrefs`): the app writes them, the keyboard reads them. */
export const KEYBOARD_PREFS_KEY = 'keyboard-prefs';

/**
 * Kept small on purpose: the App Group isn't the encrypted copy of the business, a keyboard has little memory, and
 * nobody scrolls past a couple of hundred templates on a keyboard.
 */
export const KEYBOARD_LIMITS = {
  templates: 200,
  templateChars: 4000,
  links: 80,
  businesses: 10,
} as const;

export type KeyboardPart =
  | { readonly text: string }
  /** A first name the keyboard asks for; `fallback` goes in when it's skipped. */
  | {
      readonly ask: 'first_name';
      readonly fallback: string;
      readonly transform: 'upper' | 'lower' | null;
    };

export interface KeyboardTemplate {
  readonly id: string;
  readonly name: string;
  /** Its folder in Settings → Templates; null for none. */
  readonly folder: string | null;
  readonly channel: 'sms' | 'email';
  readonly parts: readonly KeyboardPart[];
  /** True when one of the parts asks for a first name. */
  readonly asks: boolean;
  /** One line to show under the name, with the first name shown as its fallback. */
  readonly preview: string;
  /** "Fill in {{lead.title}} before you send it.", or null when nothing is left to fill. */
  readonly note: string | null;
  /**
   * What types it from the letters, after a slash: "/thanks" and a space puts the template in. Worked out from its
   * name (`keyboardShortcuts`); null when the name has no letters or numbers a keyboard can type.
   */
  readonly shortcut: string | null;
  /** Its name as plain lower-case words ("thanks for calling"): the start of any of them after a slash offers it. */
  readonly match: string;
}

export type KeyboardLinkKind = 'booking' | 'form' | 'review' | 'website';

export interface KeyboardLink {
  readonly kind: KeyboardLinkKind;
  readonly name: string;
  /** What it is, under its name: "Booking page", "Survey". */
  readonly detail: string;
  readonly url: string;
}

export interface KeyboardBusiness {
  readonly id: string;
  readonly name: string;
  readonly templates: readonly KeyboardTemplate[];
  readonly links: readonly KeyboardLink[];
  /** When the app last built it (ISO). */
  readonly updatedAt: string;
}

export interface KeyboardData {
  readonly v: typeof KEYBOARD_DATA_VERSION;
  /**
   * The business the app had open last. The keyboard starts on it the first time, then stays on its own business
   * until the person picks another there (the owner's pick, 1 December 2026), wherever the app goes.
   */
  readonly current: string | null;
  readonly businesses: readonly KeyboardBusiness[];
  readonly words: KeyboardPanelWords;
  /** The emoji behind the smiley key, with their search words. A copy written before 1.0.2 has none. */
  readonly emoji?: readonly KeyboardEmojiGroup[];
}

// ---------- what the phone gathers ----------

export interface KeyboardTemplateRow {
  readonly id: string;
  readonly name: string;
  readonly channel: string;
  readonly body: string;
  readonly folder: string | null;
  readonly archivedAt?: string | null;
}

export interface KeyboardCalendarRow {
  readonly name: string;
  readonly slug: string | null;
  readonly status: string;
  /** 1 or true when customers can book it themselves. */
  readonly public: boolean | number | null;
  readonly createdAt: string | null;
}

export interface KeyboardFormRow {
  readonly name: string;
  readonly slug: string | null;
  readonly mode: string;
}

export interface KeyboardBusinessInput {
  readonly id: string;
  /** The business's name (the workspace's). */
  readonly name: string;
  /** The workspace's settings: `website`, `links.review` (or the older `reviewUrl`). */
  readonly settings: unknown;
  /** Its booking site: the name customers see, its link name and whether it's on. */
  readonly site: {
    readonly slug: string | null;
    readonly name: string | null;
    readonly enabled: boolean;
  } | null;
  /** Where its public pages are: its own domain once one is serving, else HandsFreeOS's address. No trailing slash. */
  readonly origin: string;
  readonly phoneE164: string | null;
  readonly email: string | null;
  readonly calendars: readonly KeyboardCalendarRow[];
  readonly forms: readonly KeyboardFormRow[];
  /** Null when the templates couldn't be read (no signal, or no Inbox here): the business gets links only. */
  readonly templates: readonly KeyboardTemplateRow[] | null;
  readonly now: string;
}

const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
const record = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const truthy = (v: boolean | number | null) => v === true || v === 1;

/** The business's name as customers see it: its booking site's, else its own (as the worker's {{business.name}}). */
export function keyboardBusinessName(input: Pick<KeyboardBusinessInput, 'name' | 'site'>): string {
  return text(input.site?.name) ?? input.name;
}

/** The calendars customers can book, oldest first, as {{links.booking}} picks its main one (worker's RunData). */
function bookable(input: KeyboardBusinessInput) {
  if (!input.site?.enabled || !text(input.site.slug)) return [];
  return input.calendars
    .filter((c) => c.status === 'active' && truthy(c.public) && text(c.slug))
    .slice()
    .sort((a, b) => (a.createdAt ?? '').localeCompare(b.createdAt ?? ''));
}

/** Every link the keyboard offers for the business: booking pages, live forms, the review link and the website. */
export function keyboardLinks(input: KeyboardBusinessInput): KeyboardLink[] {
  const k = KEYBOARD_PANEL_WORDS.kinds;
  const links: KeyboardLink[] = [];
  const site = text(input.site?.slug);
  for (const c of bookable(input))
    links.push({
      kind: 'booking',
      name: c.name,
      detail: k.booking,
      url: `${input.origin}/book/${site}/${c.slug}`,
    });
  if (site)
    for (const f of [...input.forms].sort((a, b) => a.name.localeCompare(b.name))) {
      // A live poll is asked in a video call, never sent as a link (webinars, part 2).
      if (!text(f.slug) || f.mode === 'poll') continue;
      links.push({
        kind: 'form',
        name: f.name,
        detail: f.mode === 'survey' ? k.survey : f.mode === 'quiz' ? k.quiz : k.form,
        url: `${input.origin}${publicFormPath(site, f.slug!)}`,
      });
    }
  const settings = record(input.settings);
  const review = text(record(settings['links'])['review']) ?? text(settings['reviewUrl']);
  if (review) links.push({ kind: 'review', name: k.review, detail: review, url: review });
  const website = text(settings['website']);
  if (website) links.push({ kind: 'website', name: k.website, detail: website, url: website });
  return links.slice(0, KEYBOARD_LIMITS.links);
}

/** What a template's placeholders read on the keyboard, before any customer is known. */
function businessValues(input: KeyboardBusinessInput): Record<string, unknown> {
  const settings = record(input.settings);
  const [main] = bookable(input);
  const site = text(input.site?.slug);
  return {
    business: {
      name: keyboardBusinessName(input),
      phone: input.phoneE164 ? formatPhone(input.phoneE164) : null,
      email: input.email,
      website: text(settings['website']),
    },
    links: {
      booking: main && site ? `${input.origin}/book/${site}/${main.slug}` : null,
      review: text(record(settings['links'])['review']) ?? text(settings['reviewUrl']),
    },
  };
}

const TAG = /\{\{([^{}]*)\}\}/g;

/**
 * Splits a template's words into the keyboard's parts: the business's details filled in, a first name asked for,
 * and anything else that can't be known (a lead's title, an appointment's time) left as typed and named in `left`.
 */
export function keyboardParts(
  body: string,
  values: Record<string, unknown>,
): { readonly parts: KeyboardPart[]; readonly left: string[] } {
  const parts: KeyboardPart[] = [];
  const left: string[] = [];
  const pushText = (t: string) => {
    if (!t) return;
    const last = parts[parts.length - 1];
    if (last && 'text' in last) parts[parts.length - 1] = { text: last.text + t };
    else parts.push({ text: t });
  };
  let at = 0;
  for (const m of body.matchAll(TAG)) {
    pushText(body.slice(at, m.index));
    at = m.index + m[0].length;
    const tag = parseTag(m[1] ?? '');
    if (tag.valid && tag.path === 'person.first_name') {
      const fallback = tag.filters.find((f) => f.name === 'default')?.arg;
      const transform = [...tag.filters]
        .reverse()
        .find((f) => f.name === 'upper' || f.name === 'lower')?.name as
        'upper' | 'lower' | undefined;
      parts.push({
        ask: 'first_name',
        fallback: fallback && fallback.trim() ? fallback : KEYBOARD_NAME_FALLBACK,
        transform: transform ?? null,
      });
      continue;
    }
    const out = tag.valid ? render(m[0], values) : { text: '', missing: [tag.path] };
    if (out.missing.length || !tag.valid) {
      pushText(m[0]);
      for (const p of out.missing.length ? out.missing : [tag.path])
        if (!left.includes(p)) left.push(p);
    } else pushText(out.text);
  }
  pushText(body.slice(at));
  return { parts, left };
}

/** The words a template types with every first name as its fallback, on one line. */
function previewOf(parts: readonly KeyboardPart[]): string {
  const whole = parts.map((p) => ('text' in p ? p.text : p.fallback)).join('');
  return whole.replace(/\s+/g, ' ').trim();
}

/** What a shortcut starts with, and the most letters one has. The keyboards say the same. */
export const KEYBOARD_SHORTCUT = { starts: '/', max: 24, words: 6 } as const;

/** A name as the plain lower-case words a keyboard can type: "Thanks, José!" is thanks and jose. */
function plainWords(name: string): string[] {
  return (
    name
      .normalize('NFKD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .match(/[a-z0-9]+/g) ?? []
  );
}

/**
 * Each template's shortcut, from its name: its first word, or as many of its first words as it takes to be the only
 * one ("Appointment reminder" and "Appointment confirmed" are /appointmentreminder and /appointmentconfirmed, while
 * "Thanks" beside "Thanks for calling" stays /thanks). Renaming a template is how a business changes one. Two
 * templates with the same name are numbered, in an order that doesn't change as they're used.
 */
export function keyboardShortcuts(
  templates: readonly { readonly id: string; readonly name: string }[],
): Map<string, string> {
  const { max, words: most } = KEYBOARD_SHORTCUT;
  const keyAt = (words: readonly string[], n: number) => words.slice(0, n).join('').slice(0, max);
  const out = new Map<string, string>();
  const taken = new Set<string>();
  let open = templates
    .map((t) => ({ id: t.id, words: plainWords(t.name) }))
    .filter((t) => t.words.length > 0);
  for (let n = 1; open.length > 0 && n <= most; n++) {
    const count = new Map<string, number>();
    for (const t of open) count.set(keyAt(t.words, n), (count.get(keyAt(t.words, n)) ?? 0) + 1);
    const left: typeof open = [];
    for (const t of open) {
      const key = keyAt(t.words, n);
      // One letter is too easy to type by accident, while there are more words to add.
      const short = key.length < 2 && t.words.length > n;
      if (count.get(key) === 1 && !taken.has(key) && !short) {
        out.set(t.id, key);
        taken.add(key);
      } else left.push(t);
    }
    open = left;
  }
  for (const t of [...open].sort((a, b) => a.id.localeCompare(b.id))) {
    const base = keyAt(t.words, most);
    let key = base;
    for (let i = 2; taken.has(key); i++) key = `${base.slice(0, max - String(i).length)}${i}`;
    out.set(t.id, key);
    taken.add(key);
  }
  return out;
}

/** One business, as the keyboard holds it. */
export function buildKeyboardBusiness(input: KeyboardBusinessInput): KeyboardBusiness {
  const values = businessValues(input);
  const kept = (input.templates ?? [])
    .filter((t) => !t.archivedAt && (t.channel === 'sms' || t.channel === 'email') && t.body.trim())
    .slice(0, KEYBOARD_LIMITS.templates);
  const shortcuts = keyboardShortcuts(kept);
  const templates = kept.map((t): KeyboardTemplate => {
    const { parts, left } = keyboardParts(t.body.slice(0, KEYBOARD_LIMITS.templateChars), values);
    return {
      id: t.id,
      name: t.name,
      folder: text(t.folder),
      channel: t.channel as 'sms' | 'email',
      parts,
      asks: parts.some((p) => 'ask' in p),
      preview: previewOf(parts),
      note: left.length ? keyboardGapsNote(left) : null,
      shortcut: shortcuts.get(t.id) ?? null,
      match: plainWords(t.name).join(' ').slice(0, 120),
    };
  });
  return {
    id: input.id,
    name: keyboardBusinessName(input),
    templates,
    links: keyboardLinks(input),
    updatedAt: input.now,
  };
}

/**
 * The whole copy: the business just built goes first (it's the one open), the others the person opened on this phone
 * stay as they were, and any business they're no longer in is dropped.
 */
export function buildKeyboardData(
  previous: KeyboardData | null,
  business: KeyboardBusiness,
  stillMember: ReadonlySet<string>,
): KeyboardData {
  const others = (previous?.businesses ?? []).filter(
    (b) => b.id !== business.id && stillMember.has(b.id),
  );
  return {
    v: KEYBOARD_DATA_VERSION,
    current: business.id,
    businesses: [business, ...others].slice(0, KEYBOARD_LIMITS.businesses),
    words: KEYBOARD_PANEL_WORDS,
    emoji: KEYBOARD_EMOJI,
  };
}

/**
 * A business the phone hasn't open, from HandsFreeOS's answer (`keyboard.business`): the same rows the phone gathers
 * for the open one, with the business's own web address once one is serving, else HandsFreeOS's.
 */
export function keyboardInputFromAnswer(
  answer: KeyboardBusinessGetOutput,
  webUrl: string,
  now: string,
): KeyboardBusinessInput {
  return {
    id: answer.id,
    name: answer.name,
    settings: answer.settings,
    site: answer.site,
    origin: answer.domain ? `https://${answer.domain}` : webUrl,
    phoneE164: answer.phoneE164,
    email: answer.email,
    calendars: answer.calendars,
    forms: answer.forms,
    templates: answer.templates,
    now,
  };
}

/**
 * The person's other businesses, put into the copy (the owner, 1 December 2026: the keyboard's switcher has every
 * business they're in, opened on this phone or not). The open business stays first and as the phone built it; each
 * other replaces its older copy where it stood, and one the keyboard didn't have goes after the rest.
 */
export function withKeyboardBusinesses(
  data: KeyboardData,
  others: readonly KeyboardBusiness[],
): KeyboardData {
  const fresh = new Map(others.map((b) => [b.id, b]));
  const kept = data.businesses.map((b, i) => (i === 0 ? b : (fresh.get(b.id) ?? b)));
  const have = new Set(kept.map((b) => b.id));
  return {
    ...data,
    businesses: [...kept, ...others.filter((b) => !have.has(b.id))].slice(
      0,
      KEYBOARD_LIMITS.businesses,
    ),
  };
}

/** Reads a copy written before, or null for anything else (an older shape, a broken file). */
export function readKeyboardData(json: string | null): KeyboardData | null {
  if (!json) return null;
  try {
    const value = JSON.parse(json) as Partial<KeyboardData> | null;
    if (!value || value.v !== KEYBOARD_DATA_VERSION || !Array.isArray(value.businesses))
      return null;
    return value as KeyboardData;
  } catch {
    return null;
  }
}

/** Where the keyboard opens: on the templates and links, or on the letters. */
export type KeyboardOpensOn = 'content' | 'letters';

/**
 * The person's own choices for the keyboard on this phone. They're the phone's, not a business's, so they sit under
 * their own key, outside the copy of templates and links, and signing out leaves them alone.
 */
export interface KeyboardPrefs {
  readonly opensOn: KeyboardOpensOn;
  /** A click on each key. */
  readonly sounds: boolean;
  /** A small buzz on each key. */
  readonly buzz: boolean;
}

/**
 * Before anyone chooses: the templates and links first (the owner's pick, 1 December 2026), a buzz on each key as
 * the phone's own keyboard gives, and no click, so a keyboard nobody set up never makes a noise in a quiet room.
 */
export const KEYBOARD_PREFS_DEFAULT: KeyboardPrefs = {
  opensOn: 'content',
  sounds: false,
  buzz: true,
};

/** Reads the choices saved before; anything missing or unknown is its default. */
export function readKeyboardPrefs(json: string | null): KeyboardPrefs {
  if (!json) return KEYBOARD_PREFS_DEFAULT;
  try {
    const value = record(JSON.parse(json));
    return {
      opensOn: value['opensOn'] === 'letters' ? 'letters' : KEYBOARD_PREFS_DEFAULT.opensOn,
      sounds:
        typeof value['sounds'] === 'boolean' ? value['sounds'] : KEYBOARD_PREFS_DEFAULT.sounds,
      buzz: typeof value['buzz'] === 'boolean' ? value['buzz'] : KEYBOARD_PREFS_DEFAULT.buzz,
    };
  } catch {
    return KEYBOARD_PREFS_DEFAULT;
  }
}

/** What the iPhone keyboard last said when it opened with Full Access. */
export interface KeyboardSeen {
  readonly at: string;
  readonly fullAccess: boolean;
}

export function readKeyboardSeen(json: string | null): KeyboardSeen | null {
  if (!json) return null;
  try {
    const value = JSON.parse(json) as Partial<KeyboardSeen> | null;
    return value && typeof value.at === 'string'
      ? { at: value.at, fullAccess: value.fullAccess === true }
      : null;
  } catch {
    return null;
  }
}
