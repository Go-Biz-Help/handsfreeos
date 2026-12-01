/**
 * Where things are, looked up instead of read every time (the owner's pick, 30 Nov 2026).
 *
 * The settings map and the places map are some 110,000 characters, and until now the Assistant's fixed instructions
 * held both whole, so every question paid to read every screen's buttons. Now the instructions hold a short list
 * (each place's name, the way there and what it's for: `settingsIndexText`, `placesIndexText`), and the `where_is`
 * tool hands back a place's whole line, word for word what the instructions used to say about it, when a question
 * needs what's on a screen or how to do something there. What sends people to the wrong screen stays in the
 * instructions whole: what's on every page, what isn't anywhere, and the same word in more than one place.
 *
 * Browser-safe and pure: the worker's tool and its prompt both read it.
 */

import {
  APP_PLACES,
  CUSTOMER_PAGES,
  EVERY_PAGE,
  LOOK_ALIKES,
  NOT_ANYWHERE,
  PHONE_APP,
  placeLine,
  placeWay,
} from './places-map';
import { settingsAreaLine, settingsAreas } from './settings-map';

interface Entry {
  /** The name the short list gives it, which `where_is` is asked with. */
  readonly name: string;
  /** Other names it answers to: a setup area's own key ("territories"). */
  readonly also: readonly string[];
  /** Its whole line, as the instructions used to say it. */
  readonly line: string;
  /** Its screen under /app/w/<workspaceId>, and the `?view=` it keeps, for its link (`screenLink`). */
  readonly path?: string;
  readonly view?: string;
}

/**
 * A place's screen in one business, as an answer links to it: `[Calendar](/app/w/…/calendar)` opens it in the app
 * (`answer-text.ts`), or on the phone the phone's own screen for it. None for one thing of many (an invoice, a lead,
 * whose link its own look-up gives), nor a page outside the business's own (the agency area, the guided setup), which
 * an answer can't link to.
 */
export function screenLink(workspaceId: string, path: string, view?: string): string | undefined {
  if (path.includes('[') || path.startsWith('/app/') || path.startsWith('/onboarding'))
    return undefined;
  return `/app/w/${workspaceId}${path}${view ? `?view=${view}` : ''}`;
}

/** The phone app and what customers see are a place each to look up, said as the instructions used to say them. */
const PHONE_ENTRY = 'The phone app';
const CUSTOMERS_ENTRY = 'What customers see';

const ENTRIES: readonly Entry[] = [
  ...settingsAreas().map((a) => ({
    name: a.label,
    also: [a.area],
    line: settingsAreaLine(a),
    path: a.path,
  })),
  ...APP_PLACES.map((p) => ({
    name: p.label,
    also: [],
    line: placeLine(p),
    path: p.path,
    ...(p.view ? { view: p.view } : {}),
  })),
  {
    name: PHONE_ENTRY,
    also: ['phone', 'phone app', 'mobile app'],
    line: [`${PHONE_ENTRY}:`, ...PHONE_APP.map((l) => `- ${l}.`)].join('\n'),
  },
  {
    name: CUSTOMERS_ENTRY,
    also: ['customer pages', 'what customers see'],
    line: [`${CUSTOMERS_ENTRY}:`, ...CUSTOMER_PAGES.map((l) => `- ${l}.`)].join('\n'),
  },
];

/** Names as people and the model write them: any case, straight or curly apostrophes, with or without "the". */
const plain = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[‘’`]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(?:the|a|an) /, '');

const BY_NAME: ReadonlyMap<string, Entry> = new Map(
  ENTRIES.flatMap((e) => [e.name, ...e.also].map((n) => [plain(n), e] as const)),
);

/** Words too common to tell one place from another. */
const COMMON = new Set(
  'a an and are can do does for from get go how i in is it its me my of on or see set the their them they this to up we what when where which who with you your'.split(
    ' ',
  ),
);

/** The words worth matching, each cut to its stem: "turning off quiet hours" → turn, off, quiet, hour. */
function wordsOf(s: string): string[] {
  const words = plain(s)
    .split(/[^a-z0-9']+/)
    .map((w) => w.replace(/'s$/, '').replace(/'/g, ''))
    .filter((w) => w.length > 1 && !COMMON.has(w))
    .map((w) => (w.length > 4 ? w.replace(/(?:ing|ed|es|s)$/, '') : w.replace(/s$/, '')));
  return [...new Set(words)];
}

/** Each place's words, its name's apart, and how many places have each word: a rare word says more. */
const WORDS = ENTRIES.map((e) => ({
  name: new Set(wordsOf(e.name)),
  line: new Set(wordsOf(e.line)),
}));
const RARITY: ReadonlyMap<string, number> = (() => {
  const seen = new Map<string, number>();
  for (const w of WORDS) for (const word of w.line) seen.set(word, (seen.get(word) ?? 0) + 1);
  return new Map([...seen].map(([word, n]) => [word, Math.log(1 + ENTRIES.length / n)]));
})();

/** The most places a search by words answers with: enough to find it, little enough to read. */
const BY_WORDS_AT_MOST = 3;

/** The places whose lines have most of the rarer words, best first; a word in a place's name counts three times. */
function byWords(words: string): Entry[] {
  const wanted = wordsOf(words);
  if (!wanted.length) return [];
  return ENTRIES.map((e, i) => {
    const has = WORDS[i]!;
    const score = wanted.reduce((n, w) => {
      const rare = RARITY.get(w) ?? 0;
      return n + (has.name.has(w) ? 3 * rare : 0) + (has.line.has(w) ? rare : 0);
    }, 0);
    return { e, i, score };
  })
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, BY_WORDS_AT_MOST)
    .map((s) => s.e);
}

export interface WhereIsAnswer {
  /** Each place found, as its whole line, in the order asked. */
  readonly places: readonly string[];
  /** Names asked for that no place has, which were looked for as words instead. */
  readonly notAPlace: readonly string[];
  /**
   * The link to each place found that has a screen of its own, in the business asked from (`screenLink`): an answer
   * writes the place's name as a link to it. Only when a business was given.
   */
  readonly links: readonly { readonly place: string; readonly link: string }[];
}

/**
 * What `where_is` answers: the places named (as the short list names them, or a setup area's key), then the places
 * that best match the words; a name that isn't a place is looked for as words too.
 */
export function whereIs(input: {
  readonly places?: readonly string[];
  readonly words?: string;
  /** The business asked from, for each place's link. */
  readonly workspaceId?: string;
}): WhereIsAnswer {
  const found: Entry[] = [];
  const notAPlace: string[] = [];
  const add = (e: Entry) => {
    if (!found.includes(e)) found.push(e);
  };
  for (const name of input.places ?? []) {
    const e = BY_NAME.get(plain(name));
    if (e) add(e);
    else {
      notAPlace.push(name);
      byWords(name).slice(0, 1).forEach(add);
    }
  }
  if (input.words) byWords(input.words).forEach(add);
  const workspaceId = input.workspaceId;
  const links = workspaceId
    ? found.flatMap((e) => {
        const link = e.path === undefined ? undefined : screenLink(workspaceId, e.path, e.view);
        return link ? [{ place: e.name, link }] : [];
      })
    : [];
  return { places: found.map((e) => e.line), notAPlace, links };
}

/** Every name `where_is` knows, as the short list gives them: for its tests and its description. */
export const whereIsNames = (): readonly string[] => ENTRIES.map((e) => e.name);

/**
 * The setup in short, for the fixed instructions: each area's name, its key, the way there and what it is. The rest of
 * each is `where_is`'s.
 */
export function settingsIndexText(): string {
  return settingsAreas()
    .map((a) => `- ${a.label} (${a.area}) is at ${a.where.join(' → ')}: ${a.what}.`)
    .join('\n');
}

/**
 * The everyday work in short, for the fixed instructions: each place's name, the way there and what it is, then the
 * phone app and what customers see as places to look up, then, whole, what is on every page, what isn't anywhere,
 * and the same word in more than one place.
 */
export function placesIndexText(): string {
  return [
    ...APP_PLACES.map((p) => `- ${p.label} is at ${placeWay(p)}: ${p.what}.`),
    `- ${PHONE_ENTRY}: what is on the phone app, a screen at a time, how to get it, and what is only on the web.`,
    `- ${CUSTOMERS_ENTRY}: the booking page, estimates, invoices, plans, forms, Your page, partners’ links, website chat, webinars, documents to sign, the customer portal and the business’s own web address, and where each is set up.`,
    'On every page:',
    ...EVERY_PAGE.map((l) => `- ${l}.`),
    `Not anywhere in HandsFreeOS: ${NOT_ANYWHERE.join('; ')}.`,
    'The same word in more than one place:',
    ...LOOK_ALIKES.map((l) => `- ${l}`),
  ].join('\n');
}
