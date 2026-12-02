/**
 * A customer's details on a design, and one design made for each of many (docs/designstudio.md, "One for each
 * customer"). A box of words can hold a blank, written the way the rest of HandsFreeOS writes one:
 * `{{person.first_name}}`, or `{{person.first_name | default:"friend"}}` to say what to write for someone who has
 * none. It's filled when the design is made for somebody: as a file on their page, or once for each of a list. Until
 * then it shows as typed.
 *
 * Pure: the editor, the server and the worker all fill a drawing with this, so a file says what the box showed.
 */
import { parseTag, render } from '../../workflows/templates';
import type { DesignDoc } from './doc';

/** How many a design is made for in one go, and how many pages a browser draws for them. */
export const DESIGN_MANY = {
  /** Customers, companies, leads or records in one go. */
  most: 100,
  /** Pages in one download: each one's copy counts every page of the design. */
  pages: 200,
} as const;

export interface DesignBlank {
  /** What's written between the braces. Kept in saved drawings: never rename or reuse one. */
  readonly path: string;
  readonly label: string;
  /** What stands in for it where nobody is picked yet. */
  readonly example: string;
  /** Offered in the editor's lists. The others are typed, or put there by the Assistant. */
  readonly offered: boolean;
}

const blank = (path: string, label: string, example: string, offered = true): DesignBlank => ({
  path,
  label,
  example,
  offered,
});

/**
 * Every blank a design can hold. The first six are core's own (`TEMPLATE_VARIABLES`), so a design made into a campaign
 * email keeps them and the campaign fills them.
 */
export const DESIGN_BLANKS: readonly DesignBlank[] = [
  blank('person.first_name', 'First name', 'Maria'),
  blank('person.last_name', 'Last name', 'Lopez'),
  blank('person.name', 'Full name', 'Maria Lopez'),
  blank('person.email', 'Email', 'maria@example.com'),
  blank('person.phone', 'Phone', '(214) 555-0142'),
  blank('person.address', 'Street address', '120 Elm St'),
  blank('person.city', 'City', 'Dallas'),
  blank('person.state', 'State', 'TX'),
  blank('person.zip', 'ZIP code', '75201'),
  blank('company.name', 'Company', 'Lopez Bakery'),
  blank('lead.title', 'Lead', 'AC replacement', false),
  blank('record.name', 'Record', 'Job 1042', false),
];

const KNOWN: ReadonlyMap<string, DesignBlank> = new Map(DESIGN_BLANKS.map((b) => [b.path, b]));

/** The blanks a campaign email fills by itself: core's own. Any other is left out of a design made into an email. */
export const EMAIL_BLANKS: ReadonlySet<string> = new Set([
  'person.first_name',
  'person.last_name',
  'person.name',
  'person.email',
  'person.phone',
  'person.city',
]);

/** A blank as it's written in a box of words. */
export const blankTag = (path: string): string => `{{${path}}}`;

/** A name and where their mail goes, a line each: what a postcard's back or an envelope carries. */
export const MAILING_ADDRESS = [
  blankTag('person.name'),
  blankTag('person.address'),
  `${blankTag('person.city')}, ${blankTag('person.state')} ${blankTag('person.zip')}`,
].join('\n');

/** Some words with a blank added at their end: where the editor's list puts one, for the person to move by typing. */
export function wordsWithBlank(text: string, path: string, most: number): string {
  const gap = !text || /\s$/.test(text) ? '' : ' ';
  const added = `${text}${gap}${blankTag(path)}`;
  return added.length > most ? text : added;
}

/** What a blank is called: "First name". */
export const blankLabel = (path: string): string => KNOWN.get(path)?.label ?? path;

/** What each blank is filled with, by what's between its braces. One left out, or empty, is one they haven't got. */
export type DesignFillValues = Readonly<Record<string, string | null | undefined>>;

/** Every blank's example: what a design reads like before anyone is picked. */
export const BLANK_EXAMPLES: DesignFillValues = Object.fromEntries(
  DESIGN_BLANKS.map((b) => [b.path, b.example]),
);

const TAG = /\{\{([^{}]*)\}\}/g;

/** The blank a pair of braces holds, when it's one of ours and written right. Anything else is left as typed. */
function blankIn(inner: string): string | null {
  const tag = parseTag(inner);
  return tag.valid && KNOWN.has(tag.path) ? tag.path : null;
}

/** The blanks in some words, each once, in the order they're met. */
export function blanksInWords(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(TAG)) {
    const path = blankIn(m[1]!);
    if (path && !out.includes(path)) out.push(path);
  }
  return out;
}

/** The blanks a drawing holds, each once. None means every copy of it would come out the same. */
export function blanksIn(doc: DesignDoc): string[] {
  const out: string[] = [];
  for (const page of doc.pages)
    for (const l of page.layers)
      if (l.kind === 'text')
        for (const path of blanksInWords(l.text)) if (!out.includes(path)) out.push(path);
  return out;
}

const LETTER_OR_NUMBER = /[\p{L}\p{N}]/u;

/**
 * Some words with their blanks filled. A blank with no value and no default leaves nothing behind: the spaces around
 * it close up, a comma left hanging before a full stop or at the start goes, and a line left with no letter or number
 * on it is taken out, so an address with no street doesn't print an empty line. A line with nothing missing comes out
 * exactly as typed.
 */
export function fillWords(
  text: string,
  values: DesignFillValues,
): { text: string; missing: string[] } {
  const missing: string[] = [];
  const lines: string[] = [];
  for (const line of text.split('\n')) {
    let short = false;
    const filled = line.replace(TAG, (whole, inner: string) => {
      const path = blankIn(inner);
      if (!path) return whole;
      const got = render(whole, values);
      if (got.missing.length) {
        short = true;
        if (!missing.includes(path)) missing.push(path);
      }
      return got.text;
    });
    if (!short) {
      lines.push(filled);
      continue;
    }
    const tidy = filled
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/ +([,.!?;:])/g, '$1')
      .replace(/,([.!?;:])/g, '$1')
      .replace(/^[\s,;:]+/, '')
      .trimEnd();
    if (LETTER_OR_NUMBER.test(tidy)) lines.push(tidy);
  }
  return { text: lines.join('\n'), missing };
}

/** A drawing with every blank filled for one customer, and which blanks they had nothing for. Drawn, never saved. */
export function filledDoc(
  doc: DesignDoc,
  values: DesignFillValues,
): { doc: DesignDoc; missing: string[] } {
  const missing: string[] = [];
  const pages = doc.pages.map((page) => ({
    ...page,
    layers: page.layers.map((l) => {
      if (l.kind !== 'text' || !l.text.includes('{{')) return l;
      const got = fillWords(l.text, values);
      for (const path of got.missing) if (!missing.includes(path)) missing.push(path);
      return got.text === l.text ? l : { ...l, text: got.text };
    }),
  }));
  return { doc: { ...doc, pages }, missing };
}

/**
 * A box's words as a campaign email can send them: core's own blanks stay, for the campaign to fill for each person,
 * and any other is taken out, since a campaign would stop at a blank it doesn't know.
 */
export function wordsForEmail(text: string): string {
  if (!text.includes('{{')) return text;
  // The ones that stay are set aside, the rest are filled with nothing, and the ones set aside come back as typed.
  const kept: string[] = [];
  const marked = text.replace(TAG, (whole, inner: string) => {
    const path = blankIn(inner);
    if (!path || !EMAIL_BLANKS.has(path)) return whole;
    kept.push(whole);
    return `\uE000${kept.length - 1}\uE000`;
  });
  return fillWords(marked, {}).text.replace(
    /\uE000(\d+)\uE000/g,
    (_mark, at: string) => kept[Number(at)]!,
  );
}
