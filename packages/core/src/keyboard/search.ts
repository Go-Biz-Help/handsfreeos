/**
 * A Search everything answer as the keyboard draws it (docs/phone-keyboard.md, "Search everything"): a short strip of
 * rows, best first, each with the details a tap can type. The owner's pick (1 December 2026): tapping a result offers
 * its details to choose from (a contact's phone, email, address or link; an invoice's pay link; a job's address),
 * never one fixed summary.
 *
 * The keyboard is native code that only draws, so everything a row says is worked out here: its line is Search
 * everything's own (`hitLines`), and each detail is ready to type. Two details aren't text yet. A customer's own link
 * is minted by the worker with a key the API never holds, so the row carries which link to ask for and the keyboard
 * asks on the tap. A page in HandsFreeOS is a web path, which the keyboard puts the web app's address in front of.
 *
 * Browser-safe and pure: `keyboard.search` gathers the answer and the whole addresses, this decides what they say.
 */
import { addressLine, type AddressParts } from '../crm/format';
import { money } from '../money/format';
import type { KeyboardDetail, KeyboardSearchOutput, KeyboardSearchRow } from '../schemas/keyboard';
import type { SearchEverythingOutput, SearchGroup, SearchHit } from '../schemas/search';
import { hitLines } from '../search/lines';
import { KEYBOARD_SEARCH_WORDS as W } from './words';

/** A keyboard shows a strip above its keys, not a page: a few of each kind, a dozen in all. */
export const KEYBOARD_SEARCH_LIMITS = { rows: 12, perKind: 3 } as const;

export interface KeyboardSearchExtras {
  /** Whole addresses for the contacts and companies found, by id: a hit carries only the street and the city. */
  readonly addresses: ReadonlyMap<string, AddressParts>;
  /** The companies' websites, by id. */
  readonly websites: ReadonlyMap<string, string>;
  /** Whether this person may give out a customer's own link (`money.bill`, as Copy link asks). */
  readonly mayBill: boolean;
  readonly timeZone: string;
  readonly now?: number;
}

const text = (label: string, value: string | null | undefined): KeyboardDetail[] => {
  const v = value?.trim();
  return v ? [{ label, shown: v, value: v, link: null, path: null }] : [];
};

/** The row's page in HandsFreeOS, last: for someone on the team, never a customer. */
const page = (hit: SearchHit): KeyboardDetail[] =>
  hit.href ? [{ label: W.page, shown: W.pageShown, value: null, link: null, path: hit.href }] : [];

const ICONS: Readonly<Record<string, string>> = {
  contacts: 'person',
  companies: 'building',
  leads: 'lead',
  money: 'money',
  messages: 'message',
  spam: 'message',
  calendar: 'calendar',
  tasks: 'task',
  notes: 'note',
  files: 'file',
  forms: 'form',
  knowledge: 'book',
};

/** What a row is, in a word or two: core's kinds by name, a business's own kinds and an add-on's by their group's. */
function whatOf(hit: SearchHit, group: SearchGroup): string {
  if (hit.kind === 'money') return W.money[hit.facts.docKind ?? 'invoice'];
  return W.what[hit.kind as keyof typeof W.what] ?? group.label ?? W.what.other;
}

function detailsOf(hit: SearchHit, x: KeyboardSearchExtras): KeyboardDetail[] {
  const f = hit.facts;
  switch (hit.kind) {
    case 'contacts':
    case 'companies': {
      const address = x.addresses.get(hit.id);
      return [
        ...text(W.name, hit.title),
        ...text(W.phone, f.phone),
        ...text(W.email, f.email),
        ...text(W.address, address ? addressLine(address) : f.where),
        ...text(W.website, x.websites.get(hit.id)),
        ...text(W.company, f.company),
        ...page(hit),
      ];
    }
    case 'money': {
      const doc = f.docKind === 'invoice' || f.docKind === 'estimate' ? f.docKind : null;
      // A draft has no page a customer can open, and a voided one's is withdrawn: Copy link refuses both.
      const sent = doc !== null && f.status !== 'draft' && f.status !== 'void';
      return [
        ...(sent && x.mayBill
          ? [
              {
                label: doc === 'invoice' ? W.payLink : W.estimateLink,
                shown: doc === 'invoice' ? W.payLinkShown : W.estimateLinkShown,
                value: null,
                link: { kind: doc, id: hit.id },
                path: null,
              },
            ]
          : []),
        ...text(W.number, hit.title),
        ...text(W.amount, hit.amount ? money(hit.amount.cents) : null),
        ...text(W.customer, f.customer),
        ...page(hit),
      ];
    }
    case 'calendar': {
      // Search everything's own line is the day, the hours and who's coming: the day and hours alone say when.
      const { who: _who, ...rest } = f;
      const when = hitLines({ ...hit, facts: rest }, x).line;
      return [
        ...text(W.address, f.where),
        ...text(W.when, when),
        ...text(W.name, hit.title),
        ...text(W.who, f.who),
        ...page(hit),
      ];
    }
    case 'leads':
      return [...text(W.name, hit.title), ...text(W.customer, f.customer), ...page(hit)];
    default:
      return [...text(W.name, hit.title), ...page(hit)];
  }
}

function rowOf(hit: SearchHit, group: SearchGroup, x: KeyboardSearchExtras): KeyboardSearchRow {
  const lines = hitLines(hit, x);
  return {
    key: `${hit.kind}:${hit.id}`,
    kind: hit.kind,
    icon: ICONS[hit.kind] ?? 'record',
    what: whatOf(hit, group),
    title: hit.title,
    line: [lines.line, lines.chip].filter(Boolean).join(' · ') || null,
    details: detailsOf(hit, x),
  };
}

/**
 * The keyboard's rows from an answer: the best match first, then each kind in the answer's own order. Archived
 * records and the Deleted bin stay off a keyboard, which has nowhere to restore one.
 */
export function keyboardSearchRows(
  answer: SearchEverythingOutput,
  extras: KeyboardSearchExtras,
  business: string,
): KeyboardSearchOutput {
  if (answer.tooShort) return { q: answer.q, rows: [], note: W.tooShort };
  const rows: KeyboardSearchRow[] = [];
  const seen = new Set<string>();
  const add = (hit: SearchHit, group: SearchGroup) => {
    const row = rowOf(hit, group, extras);
    if (seen.has(row.key) || rows.length >= KEYBOARD_SEARCH_LIMITS.rows) return;
    seen.add(row.key);
    rows.push(row);
  };
  const groupOfBest = answer.best
    ? answer.groups.find((g) => g.items.some((h) => h.id === answer.best!.id))
    : undefined;
  if (answer.best && groupOfBest) add(answer.best, groupOfBest);
  for (const group of answer.groups)
    for (const hit of group.items.slice(0, KEYBOARD_SEARCH_LIMITS.perKind)) add(hit, group);
  return {
    q: answer.q,
    rows,
    note: rows.length ? null : W.nothing(business, answer.q),
  };
}

/** The ids whose whole addresses `keyboard.search` reads before building the rows. */
export function keyboardAddressIds(answer: SearchEverythingOutput): {
  readonly people: string[];
  readonly companies: string[];
} {
  const of = (kind: string) => [
    ...new Set(
      answer.groups
        .filter((g) => g.kind === kind)
        .flatMap((g) => g.items.slice(0, KEYBOARD_SEARCH_LIMITS.perKind))
        .concat(answer.best?.kind === kind ? [answer.best] : [])
        .map((h) => h.id),
    ),
  ];
  return { people: of('contacts'), companies: of('companies') };
}
