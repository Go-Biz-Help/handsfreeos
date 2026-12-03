/**
 * Reading ActiveCampaign.
 *
 * This is the only file in HandsFreeOS that knows what an ActiveCampaign payload looks like. Everything past
 * `normalize` is the canonical shape, so the import engine, the merge rules, "Try again", the checks and the
 * finished screen are the same ones a GoHighLevel move uses.
 *
 * **One door.** ActiveCampaign has no sign-in for this: a business copies its **API URL** and **API key** from
 * Settings → Developer and pastes both. The key belongs to the person whose Settings it came from and sees what
 * they see, and it never expires. The URL is the account (`https://acme.api-us1.com`), so it is what the
 * connection is known by, and the key is the only thing sealed.
 *
 * **What comes across.** The team (users), custom fields on contacts, deals and accounts with their values,
 * tags, lists, accounts (as companies), contacts, pipelines and their stages, deals (as leads, on their contact
 * and their account), and tasks and notes (on the contact, deal or account they were written on). A list is
 * not something HandsFreeOS has: a contact on one gets a tag named after it ("List: Newsletter"), and one who
 * unsubscribed from every list they were on comes across not wanting email. Notes on a contact's activity
 * entries and the automations are counted and said out loud, not brought. ActiveCampaign's API has no files
 * kept on records to bring.
 *
 * **What is verified and what is not.** The paths, fields and limits follow ActiveCampaign's published v3
 * reference (developers.activecampaign.com, read 3 Dec 2026). It has not been run against a real account from
 * this repository yet, so the adapter is built to find out rather than assume, the way GoHighLevel's is: the
 * scan asks each category and reports a refusal as a refusal; every mapper keeps what it did not use in
 * `extensions.activecampaign`; and every list walk checks its own count against the answer's total and stops a
 * batch outright when a page ends where the last one did. Every call in this file is a GET.
 *
 * **Its budget.** ActiveCampaign allows five requests a second per account, shared with whatever else the
 * business has plugged in. This stays at four, across every batch in the process, and waits out a short 429
 * for as long as the answer asks. One that keeps saying wait hands the batch back to the engine to try later
 * (`SourceRateLimitError`), rather than holding the loop that also sends the business's texts and emails.
 */
import { createHash } from 'node:crypto';
import type {
  CanonicalEnvelope,
  CategorySupport,
  CountQuality,
  CrmSourceAdapter,
  InventoryResult,
  ListOptions,
  MappingContext,
  MigrationCapability,
  SourceConnection,
  SourceFinding,
  SourcePage,
  SourceRecord,
} from '@hfos/core/server';
import {
  CANONICAL_SCHEMA_VERSION,
  migrationCategory,
  releaseCapability,
  SourceRateLimitError,
} from '@hfos/core/server';
import { htmlToText, nameCase } from './gohighlevel';

export const AC_ADAPTER_VERSION = '1.1.0';
const SYSTEM = 'activecampaign';

/** Under ActiveCampaign's five a second, so the business's own tools keep working while it moves. */
const REQUESTS_PER_SECOND = 4;
/** How many times one request is asked, in all, through 429s before the batch goes back to the engine. */
const RATE_LIMIT_TRIES = 4;
/** The longest one 429 is waited out here. A longer wait is the engine's to do, with the batch put back. */
const LONGEST_WAIT_MS = 10_000;
/** How many times a request that timed out or dropped is asked, in all, before the page fails. */
const NETWORK_TRIES = 3;
/** The most lists give in one answer. */
const PAGE = 100;
/**
 * Contacts read per page. Each one costs two more requests (its tags and its lists, which ActiveCampaign only
 * hands over one contact at a time), so a page is kept to what four requests a second finish in a few seconds.
 */
const CONTACTS_PER_PAGE = 20;
/** How many of one page's contacts are asked about at once. The rate limit spaces them either way. */
const CONCURRENCY = 4;
/** How long the tag and list names stay remembered for one account. */
const NAMES_TTL_MS = 10 * 60_000;

/**
 * The API URL a business pastes, as a host we will talk to. ActiveCampaign's own shapes only: the account name
 * and `api-us1.com` (another region's number where it has one), or `activehosted.com`. Anything else is
 * refused before a request goes out, because the key is sent wherever this points.
 */
const API_HOST = /^[a-z0-9][a-z0-9-]{0,62}\.(?:api-[a-z]{2}\d{1,2}\.com|activehosted\.com)$/;

export function apiHostOf(raw: string): string | null {
  let s = raw.trim().toLowerCase();
  if (!s) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//.test(s)) s = `https://${s}`;
  let url: URL;
  try {
    url = new URL(s);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (url.username || url.password || url.port) return null;
  const host = url.hostname.replace(/\.$/, '');
  return API_HOST.test(host) ? host : null;
}

/** "acme" for acme.api-us1.com: the nearest thing ActiveCampaign's API has to the account's name. */
const accountNameOf = (host: string) => host.split('.')[0] ?? host;

class AcError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
    /** How long ActiveCampaign asked us to wait, on a 429 that said. */
    readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = 'AcError';
  }
}

const checksum = (v: unknown) =>
  createHash('sha256')
    .update(JSON.stringify(v ?? null))
    .digest('hex')
    .slice(0, 32);

const asDate = (v: unknown): Date | null => {
  if (typeof v !== 'string' && typeof v !== 'number') return null;
  if (typeof v === 'string' && (!v.trim() || v.startsWith('0000-00-00'))) return null;
  const d = new Date(v);
  return Number.isFinite(d.getTime()) ? d : null;
};
const asString = (v: unknown): string | null => {
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  return typeof v === 'string' && v.trim() ? v.trim() : null;
};
/** An id ActiveCampaign uses for "none": empty, null or "0". */
const idOf = (v: unknown): string | null => {
  const s = asString(v);
  return s && s !== '0' ? s : null;
};
const rowsOf = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v)
    ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
    : [];
/** ActiveCampaign's totals are strings ("856") on most lists and numbers on a few. */
const totalOf = (body: Record<string, unknown>): number | undefined => {
  const meta = body['meta'];
  const v =
    meta && typeof meta === 'object' ? (meta as Record<string, unknown>)['total'] : undefined;
  const n = typeof v === 'string' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : undefined;
};
/** Text that may be the editor's HTML, as plain words. */
const plainText = (v: unknown): string | null => {
  const said = asString(v);
  if (!said) return null;
  return /<[a-z][^>]*>/i.test(said) ? htmlToText(said) || null : said;
};

/** A path with its query, brackets and all, spelled the way ActiveCampaign reads it. */
const withQuery = (path: string, query: Record<string, string | number | readonly string[]>) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (Array.isArray(v)) for (const one of v) q.append(k, one);
    else q.append(k, String(v));
  }
  const s = q.toString();
  return s ? `${path}${path.includes('?') ? '&' : '?'}${s}` : path;
};

/** Every item through `fn`, at most `size` at a time, in the order given. */
async function inPool<T, R>(
  items: readonly T[],
  size: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const lanes = Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]!);
    }
  });
  await Promise.all(lanes);
  return out;
}

/**
 * ActiveCampaign's contact field types, as far as they map. Anything not here comes across as text with a
 * finding, rather than being guessed at.
 */
const FIELD_TYPES: Readonly<Record<string, string>> = {
  text: 'text',
  textarea: 'long_text',
  hidden: 'text',
  date: 'date',
  datetime: 'datetime',
  dropdown: 'choice',
  radio: 'choice',
  listbox: 'multi_choice',
  checkbox: 'multi_choice',
  multiselect: 'multi_choice',
  number: 'number',
  currency: 'money',
};
/** The field types whose value is several choices, kept as `||one||two||`. */
const MANY_TYPES = new Set(['listbox', 'checkbox', 'multiselect']);

/** The key a contact field is known by: its personalization tag, which is what a business reads it as. */
const fieldKeyOf = (raw: Record<string, unknown>): string =>
  asString(raw['perstag']) ?? asString(raw['title']) ?? `field_${asString(raw['id']) ?? 'unknown'}`;

/**
 * Where each category is counted from: one record asked for, the total read off the answer. Automations are
 * counted and never brought; that is decided by the category's release in core's catalog, never here.
 */
const PROBES: Readonly<Record<string, readonly string[]>> = {
  users: ['/users'],
  custom_fields: ['/fields', '/dealCustomFieldMeta', '/accountCustomFieldMeta'],
  tags: ['/tags', '/lists'],
  companies: ['/accounts'],
  contacts: ['/contacts'],
  pipelines: ['/dealGroups'],
  opportunities: ['/deals'],
  tasks: ['/dealTasks', '/notes'],
  workflows: ['/automations'],
};

/** What to say when a key cannot see something: whose key it is decides what it sees. */
const WHOSE_KEY =
  'In ActiveCampaign, copy the API key from Settings → Developer while signed in as an admin, connect it from the Migrations page, then scan again.';

export interface ActiveCampaignOptions {
  /** Requests a second for one account. Tests raise it so nothing waits. */
  readonly requestsPerSecond?: number;
  /** How a wait is waited. Tests pass one that returns at once. */
  readonly sleep?: (ms: number) => Promise<void>;
}

interface Account {
  readonly host: string;
  readonly token: string;
}

interface Names {
  readonly at: number;
  readonly tags: ReadonlyMap<string, string>;
  readonly lists: ReadonlyMap<string, { readonly name: string; readonly channel: string | null }>;
}

export function createActiveCampaignAdapter(options: ActiveCampaignOptions = {}): CrmSourceAdapter {
  const perSecond = options.requestsPerSecond ?? REQUESTS_PER_SECOND;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));

  /**
   * One account's turn to ask. Every batch reading the same account in this process waits in the same line,
   * so four categories read at once still ask at four a second between them, not sixteen.
   */
  const nextSlot = new Map<string, number>();
  const waitTurn = async (host: string) => {
    if (!Number.isFinite(perSecond)) return;
    const now = Date.now();
    const at = Math.max(now, nextSlot.get(host) ?? 0);
    nextSlot.set(host, at + 1000 / perSecond);
    if (at > now) await sleep(at - now);
  };

  const callOnce = async <T>(account: Account, path: string, timeoutMs: number): Promise<T> => {
    await waitTurn(account.host);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`https://${account.host}/api/3${path}`, {
        method: 'GET',
        headers: { 'api-token': account.token, accept: 'application/json' },
        // Never followed: the key goes with the request, and only to the account's own address.
        redirect: 'manual',
        signal: controller.signal,
      });
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        const code =
          res.status === 401
            ? 'unauthorized'
            : res.status === 403
              ? 'forbidden'
              : res.status === 404
                ? 'not_found'
                : res.status === 429
                  ? 'rate_limited'
                  : res.status >= 300 && res.status < 400
                    ? 'redirected'
                    : 'http_error';
        // Seconds, as ActiveCampaign sends it. Kept whole: `call` decides what is waited here and what is not.
        const retryAfter = Number(res.headers.get('retry-after'));
        throw new AcError(
          `ActiveCampaign answered ${res.status}${body ? `: ${body.slice(0, 200)}` : ''}`,
          res.status,
          code,
          Number.isFinite(retryAfter) && retryAfter > 0
            ? Math.min(retryAfter * 1000, 3_600_000)
            : undefined,
        );
      }
      return (await res.json()) as T;
    } finally {
      clearTimeout(timer);
    }
  };

  /**
   * One GET, waiting out a short rate limit rather than failing on it, and asking again a couple of times when a
   * request timed out or the answer was a busy 502, 503 or 504. Every call here is a read, so asking twice
   * changes nothing over there. A 429 that asks for longer than we wait here, or keeps coming, puts the batch
   * back in the engine's queue for as long as ActiveCampaign asked, and is not counted as a failed try.
   */
  const call = async <T>(
    account: Account,
    path: string,
    init?: { readonly timeoutMs?: number; readonly once?: boolean },
  ): Promise<T> => {
    for (let attempt = 1; ; attempt++) {
      try {
        return await callOnce<T>(account, path, init?.timeoutMs ?? 30_000);
      } catch (e) {
        if (init?.once) throw e;
        const err = e as AcError;
        const dropped = !(e instanceof AcError) || [502, 503, 504].includes(err.status);
        if (dropped && attempt < NETWORK_TRIES) {
          await sleep(2_000 * attempt);
          continue;
        }
        if (!(e instanceof AcError) || err.code !== 'rate_limited') throw e;
        const wait = err.retryAfterMs ?? 2_000 * attempt;
        if (attempt >= RATE_LIMIT_TRIES || wait > LONGEST_WAIT_MS)
          throw new SourceRateLimitError(
            'ActiveCampaign asked us to slow down. The move picks up again on its own.',
            Math.max(wait, 30_000),
          );
        await sleep(wait);
      }
    }
  };

  /** The account a connection reads, checked again here: the key is only ever sent to ActiveCampaign. */
  const accountOf = (connection: SourceConnection): Account => {
    const host = apiHostOf(connection.externalAccountId ?? '');
    if (!host)
      throw new AcError(
        'This connection has no ActiveCampaign address on it. Connect it again from the Migrations page.',
        400,
        'not_connected',
      );
    return { host, token: connection.accessToken };
  };

  /**
   * Where an offset walk has got to: the offset, how many have been read (checked against the answer's own
   * total, so a page the source caps below what we asked for never reads as the end), and the id the last page
   * ended on (so a page that ends on it again — an offset the source ignored — is caught, not counted).
   */
  interface OffsetCursor {
    offset?: number;
    seen?: number;
    lastId?: string;
  }

  const offsetPage = async (
    account: Account,
    path: string,
    listKey: string,
    cursor: OffsetCursor | null | undefined,
    limit = PAGE,
  ): Promise<{
    body: Record<string, unknown>;
    list: Record<string, unknown>[];
    done: boolean;
    next: OffsetCursor | null;
  }> => {
    const offset = cursor?.offset ?? 0;
    const body = await call<Record<string, unknown>>(account, withQuery(path, { limit, offset }));
    const list = rowsOf(body[listKey]);
    const lastId = asString(list[list.length - 1]?.['id']);
    if (lastId && cursor?.lastId === lastId)
      throw new AcError(
        `ActiveCampaign handed back the same page of ${listKey} twice, so the rest cannot be read from here. This one is ours to fix.`,
        500,
        'paging_stuck',
      );
    const total = totalOf(body);
    const seen = (cursor?.seen ?? 0) + list.length;
    const done =
      list.length === 0 || (typeof total === 'number' ? seen >= total : list.length < limit);
    return {
      body,
      list,
      done,
      next: done ? null : { offset: offset + list.length, seen, lastId: lastId ?? undefined },
    };
  };

  /** Every row of a list, page by page. For the short ones only: tags, lists, stages. */
  const everything = async (account: Account, path: string, listKey: string) => {
    const out: Record<string, unknown>[] = [];
    let cursor: OffsetCursor | null = null;
    for (let pages = 0; pages < 200; pages++) {
      const got = await offsetPage(account, path, listKey, cursor);
      out.push(...got.list);
      if (got.done || !got.next) return out;
      cursor = got.next;
    }
    return out;
  };

  /**
   * The names behind the ids a contact's tags and lists are given by, remembered for a few minutes per account
   * rather than read again for every page of contacts. A tag made since is read for once more.
   */
  const names = new Map<string, Names>();
  const namesOf = async (account: Account, fresh = false): Promise<Names> => {
    const known = names.get(account.host);
    if (known && !fresh && Date.now() - known.at < NAMES_TTL_MS) return known;
    const tags = await everything(account, '/tags', 'tags').catch((e) => {
      if (e instanceof AcError && [401, 403, 404].includes(e.status))
        return [] as Record<string, unknown>[];
      throw e;
    });
    // Text lists as well as email ones: an unsubscribe from a text list is a "no" to texts.
    const lists = await everything(account, '/lists?filters%5Bchannel%5D=all', 'lists').catch(
      async (e) => {
        if (e instanceof AcError && (e.status === 400 || e.status === 422))
          return everything(account, '/lists', 'lists');
        if (e instanceof AcError && [401, 403, 404].includes(e.status))
          return [] as Record<string, unknown>[];
        throw e;
      },
    );
    const got: Names = {
      at: Date.now(),
      tags: new Map(
        tags
          .map((t) => [asString(t['id']) ?? '', asString(t['tag']) ?? ''] as const)
          .filter(([id, name]) => id && name),
      ),
      lists: new Map(
        lists
          .map(
            (l) =>
              [
                asString(l['id']) ?? '',
                { name: asString(l['name']) ?? '', channel: asString(l['channel']) },
              ] as const,
          )
          .filter(([id, l]) => id && l.name),
      ),
    };
    names.set(account.host, got);
    return got;
  };

  /** A request that may be refused for this one record without stopping the page. */
  const softly = async <T>(work: Promise<T>, otherwise: T): Promise<T> => {
    try {
      return await work;
    } catch (e) {
      if (e instanceof AcError && [400, 403, 404, 422].includes(e.status)) return otherwise;
      throw e;
    }
  };

  /**
   * A page of contacts, each with everything ActiveCampaign keeps beside it rather than on it: the values of
   * its custom fields (asked for the whole page at once), its tags and its lists (one contact at a time, the
   * only way the API hands them over), and the account it belongs to.
   *
   * Paged by id rather than by offset, which is what ActiveCampaign recommends for walking a big book: a
   * contact added or deleted while the move runs cannot shift the rest of the list under us.
   */
  const contactPage = async (account: Account, options: ListOptions): Promise<SourcePage> => {
    const cursor = (options.cursor ?? {}) as { after?: string };
    const after = cursor.after ?? '0';
    const body = await call<Record<string, unknown>>(
      account,
      withQuery('/contacts', { limit: CONTACTS_PER_PAGE, id_greater: after, 'orders[id]': 'ASC' }),
    );
    const list = rowsOf(body['contacts']);
    const ids = list.map((c) => asString(c['id'])).filter((id): id is string => !!id);
    const lastId = ids[ids.length - 1];
    if (lastId && Number(lastId) <= Number(after))
      throw new AcError(
        'ActiveCampaign handed back contacts we had already read, so the rest cannot be read from here. This one is ours to fix.',
        500,
        'paging_stuck',
      );

    // The page's custom-field values, all at once.
    const values = new Map<string, { field: string; value: unknown }[]>();
    if (ids.length > 0) {
      let at: OffsetCursor | null = null;
      for (let pages = 0; pages < 100; pages++) {
        const got: Awaited<ReturnType<typeof offsetPage>> | null = await softly(
          offsetPage(account, withQuery('/fieldValues', { 'contacts[]': ids }), 'fieldValues', at),
          null,
        );
        if (!got) break;
        for (const v of got.list) {
          const contact = asString(v['contact']);
          const field = asString(v['field']);
          if (!contact || !field) continue;
          const mine = values.get(contact) ?? [];
          mine.push({ field, value: v['value'] });
          values.set(contact, mine);
        }
        if (got.done || !got.next) break;
        at = got.next;
      }
    }

    let known = await namesOf(account);
    const extras = await inPool(list, CONCURRENCY, async (c) => {
      const id = asString(c['id']) ?? '';
      const tagRows = await softly(
        call<Record<string, unknown>>(account, `/contacts/${encodeURIComponent(id)}/contactTags`),
        {} as Record<string, unknown>,
      );
      const listRows = await softly(
        call<Record<string, unknown>>(account, `/contacts/${encodeURIComponent(id)}/contactLists`),
        {} as Record<string, unknown>,
      );
      // The contact says how many account links it has, when it says; asked only when it has one.
      const links = c['accountContacts'];
      const asks = !Array.isArray(links) || links.length > 0;
      const accountRows = asks
        ? await softly(
            call<Record<string, unknown>>(
              account,
              withQuery('/accountContacts', { 'filters[contact]': id }),
            ),
            {} as Record<string, unknown>,
          )
        : {};
      return {
        tagIds: rowsOf(tagRows['contactTags'])
          .map((t) => asString(t['tag']))
          .filter((t): t is string => !!t),
        lists: rowsOf(listRows['contactLists'])
          .map((l) => ({ list: asString(l['list']) ?? '', status: asString(l['status']) ?? '' }))
          .filter((l) => l.list),
        link: rowsOf(accountRows['accountContacts']).find((a) => asString(a['contact']) === id),
      };
    });
    // A tag or list made since the names were read: read them once more.
    if (
      extras.some(
        (x) =>
          x.tagIds.some((t) => !known.tags.has(t)) || x.lists.some((l) => !known.lists.has(l.list)),
      )
    )
      known = await namesOf(account, true);

    const records: SourceRecord[] = [];
    let highWaterAt: Date | null = null;
    list.forEach((raw, i) => {
      const id = asString(raw['id']);
      if (!id) return;
      if (!options.includeDeleted && asString(raw['deleted']) === '1') return;
      const updatedAt = asDate(raw['udate']) ?? asDate(raw['updated_timestamp']);
      const createdAt = asDate(raw['cdate']) ?? asDate(raw['created_timestamp']);
      if (options.until && updatedAt && updatedAt > options.until) return;
      if (options.changedSince && updatedAt && updatedAt <= options.changedSince) return;
      if (updatedAt && (!highWaterAt || updatedAt > highWaterAt)) highWaterAt = updatedAt;
      const x = extras[i]!;
      records.push({
        objectType: 'contact',
        objectId: id,
        sourceCreatedAt: createdAt,
        sourceUpdatedAt: updatedAt,
        sourceDeletedAt: asString(raw['deleted']) === '1' ? asDate(raw['deleted_at']) : null,
        payload: {
          ...raw,
          __tags: x.tagIds.map((t) => known.tags.get(t)).filter((t): t is string => !!t),
          __lists: x.lists.map((l) => ({
            id: l.list,
            name: known.lists.get(l.list)?.name ?? null,
            channel: known.lists.get(l.list)?.channel ?? null,
            status: l.status,
          })),
          __fieldValues: values.get(id) ?? [],
          __accountId: idOf(x.link?.['account']) ?? idOf(raw['organization']) ?? idOf(raw['orgid']),
          __jobTitle: asString(x.link?.['jobTitle']),
        },
      });
    });
    const total = totalOf(body);
    const done =
      list.length === 0 ||
      list.length < CONTACTS_PER_PAGE ||
      (typeof total === 'number' && total <= list.length);
    return {
      records,
      cursor: done || !lastId ? null : { after: lastId },
      highWaterAt,
      done: done || !lastId,
    };
  };

  /** One page of an ordinary list, each row a record of one type. */
  const plainPage = async (
    account: Account,
    path: string,
    listKey: string,
    objectType: string,
    options: ListOptions,
    shape?: (
      raw: Record<string, unknown>,
      body: Record<string, unknown>,
    ) => Record<string, unknown>,
    objectIdOf?: (raw: Record<string, unknown>) => string | null,
  ): Promise<SourcePage> => {
    const got = await offsetPage(account, path, listKey, options.cursor as OffsetCursor | null);
    const records: SourceRecord[] = [];
    let highWaterAt: Date | null = null;
    for (const raw of got.list) {
      const id = objectIdOf ? objectIdOf(raw) : asString(raw['id']);
      if (!id) continue;
      const updatedAt =
        asDate(raw['udate']) ??
        asDate(raw['mdate']) ??
        asDate(raw['updatedTimestamp']) ??
        asDate(raw['updated_timestamp']);
      const createdAt =
        asDate(raw['cdate']) ?? asDate(raw['createdTimestamp']) ?? asDate(raw['created_timestamp']);
      if (options.until && updatedAt && updatedAt > options.until) continue;
      if (options.changedSince && updatedAt && updatedAt <= options.changedSince) continue;
      if (updatedAt && (!highWaterAt || updatedAt > highWaterAt)) highWaterAt = updatedAt;
      records.push({
        objectType,
        objectId: id,
        sourceCreatedAt: createdAt,
        sourceUpdatedAt: updatedAt,
        payload: shape ? shape(raw, got.body) : raw,
      });
    }
    return {
      records,
      cursor: got.next as Record<string, unknown> | null,
      highWaterAt,
      done: got.done || !got.next,
    };
  };

  /**
   * Custom fields: the contact's, then the deal's (fields on a lead here), then the account's (on a company),
   * each with its options. A deal's and an account's are kept apart from a contact's by their ids (`deal-1`,
   * `account-1`), because ActiveCampaign numbers each kind from one. A plan without deals or accounts refuses
   * their fields, and that is no fields of that kind rather than a failed move.
   *
   * `fieldKey` and `dataType` ride on the payload under those names because the engine reads them back off the
   * staged copy to tell a record's values which field each belongs to (engine/run.ts `mappingContext`).
   */
  const fieldPage = async (account: Account, options: ListOptions): Promise<SourcePage> => {
    const cursor = (options.cursor ?? {}) as OffsetCursor & { on?: 'contact' | 'deal' | 'account' };
    const on = cursor.on ?? 'contact';
    const { on: _on, ...at } = cursor;
    const pageOptions = { ...options, cursor: at.offset !== undefined ? { ...at } : null };
    const got: SourcePage =
      on === 'contact'
        ? await plainPage(
            account,
            '/fields',
            'fields',
            'custom_field',
            pageOptions,
            (raw, body) => {
              const id = asString(raw['id']);
              const choices = rowsOf(body['fieldOptions'])
                .filter((o) => asString(o['field']) === id)
                .sort((a, b) => Number(a['orderid'] ?? 0) - Number(b['orderid'] ?? 0))
                .map((o) => asString(o['value']) ?? asString(o['label']))
                .filter((o): o is string => !!o);
              return {
                ...raw,
                fieldKey: fieldKeyOf(raw),
                dataType: asString(raw['type']) ?? 'text',
                __options: choices,
              };
            },
          )
        : ((await softly(
            plainPage(
              account,
              `/${on}CustomFieldMeta`,
              `${on}CustomFieldMeta`,
              'custom_field',
              pageOptions,
              (raw) => ({
                ...raw,
                fieldKey:
                  asString(raw['personalization']) ??
                  asString(raw['fieldLabel']) ??
                  `${on}_field_${asString(raw['id']) ?? 'unknown'}`,
                dataType: asString(raw['fieldType']) ?? 'text',
                __options: (Array.isArray(raw['fieldOptions']) ? raw['fieldOptions'] : [])
                  .map(asString)
                  .filter((o): o is string => !!o),
                __appliesTo: on === 'deal' ? 'lead' : 'company',
              }),
              (raw) => (asString(raw['id']) ? `${on}-${asString(raw['id'])}` : null),
            ),
            null,
          )) ?? { records: [], cursor: null, done: true });
    if (!got.done)
      return { ...got, cursor: { ...(got.cursor ?? {}), on } as Record<string, unknown> };
    const next = on === 'contact' ? 'deal' : on === 'deal' ? 'account' : null;
    return next ? { ...got, cursor: { on: next }, done: false } : got;
  };

  /**
   * Whether the account has custom fields on deals and on accounts, remembered for a few minutes. Their values
   * are asked for one record at a time (the only way ActiveCampaign hands them over), so an account with none
   * is not asked once per deal for nothing.
   */
  const otherFields = new Map<string, { at: number; deal: number; account: number }>();
  const otherFieldsOf = async (account: Account) => {
    const known = otherFields.get(account.host);
    if (known && Date.now() - known.at < NAMES_TTL_MS) return known;
    const got = {
      at: Date.now(),
      deal: (await countOf(account, '/dealCustomFieldMeta')) ?? 0,
      account: (await countOf(account, '/accountCustomFieldMeta')) ?? 0,
    };
    otherFields.set(account.host, got);
    return got;
  };

  /**
   * One deal's or one account's custom-field values, each kept by the field it belongs to as that field is known
   * here (`deal-1`, `account-1`). A row for another record (a filter the API ignored) is never taken for this
   * one's, and stops the asking.
   */
  const valuesOf = async (
    account: Account,
    kind: 'deal' | 'account',
    id: string,
  ): Promise<{ field: string; value: unknown }[]> => {
    const path =
      kind === 'deal'
        ? withQuery('/dealCustomFieldData', { 'filters[dealId]': id })
        : withQuery('/accountCustomFieldData', { 'filters[customerAccountId]': id });
    const listKey = `${kind}CustomFieldData`;
    const out: { field: string; value: unknown }[] = [];
    let at: OffsetCursor | null = null;
    for (let pages = 0; pages < 5; pages++) {
      const got: Awaited<ReturnType<typeof offsetPage>> | null = await softly(
        offsetPage(account, path, listKey, at),
        null,
      );
      if (!got) break;
      let strangers = false;
      for (const v of got.list) {
        if (asString(v[kind === 'deal' ? 'dealId' : 'accountId']) !== id) {
          strangers = true;
          continue;
        }
        const field =
          asString(v['customFieldId']) ?? asString(v[`${kind}CustomFieldMetumId`]) ?? null;
        if (field) out.push({ field: `${kind}-${field}`, value: v['fieldValue'] });
      }
      if (strangers || got.done || !got.next) break;
      at = got.next;
    }
    return out;
  };

  /** Accounts, each with its custom values when the account has fields on accounts at all. */
  const companyPage = async (account: Account, options: ListOptions): Promise<SourcePage> => {
    const got = await plainPage(account, '/accounts', 'accounts', 'company', options);
    if ((await otherFieldsOf(account)).account === 0) return got;
    const records = await inPool(got.records, CONCURRENCY, async (r) => ({
      ...r,
      payload: { ...r.payload, __fieldValues: await valuesOf(account, 'account', r.objectId) },
    }));
    return { ...got, records };
  };

  /**
   * Tags, then lists. A list is not something HandsFreeOS has; each one becomes a tag of its own name, so the
   * people on it can still be found together.
   */
  const tagPage = async (account: Account, options: ListOptions): Promise<SourcePage> => {
    const cursor = (options.cursor ?? {}) as OffsetCursor & { lists?: boolean };
    if (!cursor.lists) {
      const tags = await plainPage(
        account,
        '/tags',
        'tags',
        'tag',
        { ...options, cursor: cursor.offset !== undefined ? { ...cursor } : null },
        (raw) => ({ ...raw, __name: asString(raw['tag']) }),
        (raw) => (asString(raw['tagType']) === 'template' ? null : `tag-${asString(raw['id'])}`),
      );
      if (!tags.done) return tags;
      return { ...tags, cursor: { lists: true }, done: false };
    }
    const { lists: _phase, ...at } = cursor;
    const lists = await plainPage(
      account,
      '/lists?filters%5Bchannel%5D=all',
      'lists',
      'tag',
      { ...options, cursor: at.offset !== undefined ? { ...at } : null },
      (raw) => ({ ...raw, __name: listTagName(asString(raw['name']) ?? 'List') }),
      (raw) => (asString(raw['id']) ? `list-${asString(raw['id'])}` : null),
    ).catch(async (e) => {
      if (e instanceof AcError && (e.status === 400 || e.status === 422))
        return plainPage(
          account,
          '/lists',
          'lists',
          'tag',
          { ...options, cursor: at.offset !== undefined ? { ...at } : null },
          (raw) => ({ ...raw, __name: listTagName(asString(raw['name']) ?? 'List') }),
          (raw) => (asString(raw['id']) ? `list-${asString(raw['id'])}` : null),
        );
      throw e;
    });
    return lists.done
      ? lists
      : { ...lists, cursor: { ...(lists.cursor ?? {}), lists: true } as Record<string, unknown> };
  };

  /**
   * Pipelines, each with its stages in order. The stages usually come with the answer; a pipeline whose stages
   * did not is asked for them.
   */
  const pipelinePage = async (account: Account, options: ListOptions): Promise<SourcePage> => {
    const got = await plainPage(
      account,
      '/dealGroups',
      'dealGroups',
      'pipeline',
      options,
      (raw, body) => ({ ...raw, __sideStages: rowsOf(body['dealStages']) }),
    );
    const records = await inPool(got.records, CONCURRENCY, async (r) => {
      const wanted = (Array.isArray(r.payload['stages']) ? r.payload['stages'] : [])
        .map(asString)
        .filter((s): s is string => !!s);
      let stages = rowsOf(r.payload['__sideStages']).filter(
        (s) => asString(s['group']) === r.objectId,
      );
      if (stages.length === 0 || stages.length < wanted.length)
        stages = await softly(
          everything(
            account,
            withQuery('/dealStages', { 'filters[d_groupid]': r.objectId }),
            'dealStages',
          ),
          [] as Record<string, unknown>[],
        ).then((all) => all.filter((s) => asString(s['group']) === r.objectId));
      const { __sideStages: _side, ...payload } = r.payload;
      return {
        ...r,
        payload: {
          ...payload,
          __stages: stages.sort((a, b) => Number(a['order'] ?? 0) - Number(b['order'] ?? 0)),
        },
      };
    });
    return { ...got, records };
  };

  /**
   * Deals, each with its custom values when the account has fields on deals at all. A deal goes on its contact
   * and on its account, each when it names one; one that names only an account goes on that company here.
   */
  const dealPage = async (
    account: Account,
    options: ListOptions,
    withValues = true,
  ): Promise<SourcePage> => {
    // Deals the business can no longer see over there come back as an id and a title, marked disabled.
    const got = await plainPage(account, '/deals', 'deals', 'deal', options);
    if (!withValues || (await otherFieldsOf(account)).deal === 0) return got;
    const records = await inPool(got.records, CONCURRENCY, async (r) => ({
      ...r,
      payload: { ...r.payload, __fieldValues: await valuesOf(account, 'deal', r.objectId) },
    }));
    return { ...got, records };
  };

  /**
   * What a task or note is about, as the records it belongs on here. A contact's is theirs; a deal's goes on the
   * lead, and on the deal's contact and account; an account's goes on the company; a note on a task goes wherever
   * the task does. Notes on a contact's activity entries have nowhere to go, and are left out (the scan counts
   * them and says so).
   */
  interface About {
    readonly contact: string | null;
    readonly lead: string | null;
    readonly company: string | null;
    readonly dealTitle: string | null;
  }
  const aboutResolver = (account: Account) => {
    const deals = new Map<
      string,
      Promise<{ contact: string | null; company: string | null; title: string | null }>
    >();
    const tasks = new Map<string, Promise<{ reltype: string | null; relid: string | null }>>();
    const deal = (id: string) => {
      let got = deals.get(id);
      if (!got) {
        got = softly(
          call<Record<string, unknown>>(account, `/deals/${encodeURIComponent(id)}`).then((b) => {
            const d = (b['deal'] ?? {}) as Record<string, unknown>;
            return {
              contact: idOf(d['contact']),
              company: idOf(d['account']) ?? idOf(d['organization']),
              title: asString(d['title']),
            };
          }),
          { contact: null, company: null, title: null },
        );
        deals.set(id, got);
      }
      return got;
    };
    const task = (id: string) => {
      let got = tasks.get(id);
      if (!got) {
        got = softly(
          call<Record<string, unknown>>(account, `/dealTasks/${encodeURIComponent(id)}`).then(
            (b) => {
              const t = (b['dealTask'] ?? {}) as Record<string, unknown>;
              return { reltype: asString(t['reltype']), relid: idOf(t['relid']) };
            },
          ),
          { reltype: null, relid: null },
        );
        tasks.set(id, got);
      }
      return got;
    };
    const nobody: About = { contact: null, lead: null, company: null, dealTitle: null };
    const about = async (
      reltype: string | null,
      relid: string | null,
      depth = 0,
    ): Promise<About | null> => {
      if (!relid) return null;
      const kind = (reltype ?? '').toLowerCase();
      if (kind === 'subscriber' || kind === 'contact') return { ...nobody, contact: relid };
      if (kind === 'customeraccount' || kind === 'account') return { ...nobody, company: relid };
      if (kind === 'deal') {
        const d = await deal(relid);
        return { contact: d.contact, lead: relid, company: d.company, dealTitle: d.title };
      }
      if ((kind === 'dealtask' || kind === 'deal-task') && depth === 0) {
        const t = await task(relid);
        return about(t.reltype, t.relid, 1);
      }
      return null;
    };
    return about;
  };

  /** What a task or note was found to be about, as the payload carries it to its mapper. */
  const aboutPayload = (on: About | null) => ({
    __contactId: on?.contact ?? null,
    __leadId: on?.lead ?? null,
    __companyId: on?.company ?? null,
    __dealTitle: on?.dealTitle ?? null,
  });

  /**
   * Tasks, then notes, then the descriptions written on deals — all of them "what somebody wrote down and what
   * they still have to do", which is the one category here. A lead here has no description of its own, so a
   * deal's comes across as a note on the lead and its customer, named for the deal.
   */
  const taskPage = async (account: Account, options: ListOptions): Promise<SourcePage> => {
    const cursor = (options.cursor ?? {}) as OffsetCursor & {
      phase?: 'tasks' | 'notes' | 'descriptions';
    };
    const phase = cursor.phase ?? 'tasks';
    const { phase: _p, ...at } = cursor;
    const pageOptions = { ...options, cursor: at.offset !== undefined ? { ...at } : null };
    const about = aboutResolver(account);
    const onward = (
      page: SourcePage,
      next: 'notes' | 'descriptions' | null,
      records: SourceRecord[],
    ): SourcePage => {
      if (!page.done)
        return {
          ...page,
          records,
          cursor: { ...(page.cursor ?? {}), phase } as Record<string, unknown>,
        };
      if (!next) return { ...page, records, cursor: null, done: true };
      return { ...page, records, cursor: { phase: next }, done: false };
    };

    if (phase === 'tasks') {
      const got = await plainPage(account, '/dealTasks', 'dealTasks', 'task', pageOptions);
      const records = await inPool(got.records, CONCURRENCY, async (r) => {
        const on = await about(asString(r.payload['reltype']), idOf(r.payload['relid']));
        return {
          ...r,
          parentObjectId: on?.contact ?? null,
          payload: { ...r.payload, ...aboutPayload(on) },
        };
      });
      return onward(got, 'notes', records);
    }
    if (phase === 'notes') {
      const got = await plainPage(account, '/notes', 'notes', 'note', pageOptions);
      const kept = got.records.filter((r) => asString(r.payload['is_draft']) !== '1');
      const records = (
        await inPool(kept, CONCURRENCY, async (r) => {
          const on = await about(asString(r.payload['reltype']), idOf(r.payload['relid']));
          // A note on a contact's activity entry: nothing here for it to go on.
          if (!on) return null;
          return {
            ...r,
            parentObjectId: on.contact,
            payload: { ...r.payload, ...aboutPayload(on) },
          };
        })
      ).filter((r): r is NonNullable<typeof r> => !!r);
      return onward(got, 'descriptions', records);
    }
    // The deals again, for the words written on them. Their custom values are not wanted for that.
    const got = await dealPage(account, pageOptions, false);
    const records = got.records
      .filter((r) => plainText(r.payload['description']))
      .map((r) => ({
        ...r,
        objectType: 'deal_description',
        parentObjectId: idOf(r.payload['contact']),
      }));
    return onward(got, null, records);
  };

  /** Ask for one record. What comes back — an answer, a refusal, a 404 — is the capability. */
  const probe = async (
    account: Account,
    path: string,
  ): Promise<{
    capability: MigrationCapability;
    count: number;
    quality: CountQuality;
    refused?: boolean;
  }> => {
    try {
      const body = await call<Record<string, unknown>>(account, withQuery(path, { limit: 1 }), {
        timeoutMs: 15_000,
      });
      const total = totalOf(body);
      if (typeof total === 'number')
        return { capability: 'ready', count: total, quality: 'complete' };
      // No total: what came back is a floor, from the one record we asked for.
      const listKey = Object.keys(body).find((k) => k !== 'meta' && Array.isArray(body[k]));
      const n = listKey ? (body[listKey] as unknown[]).length : 0;
      return { capability: 'ready', count: n, quality: n === 0 ? 'complete' : 'estimated' };
    } catch (e) {
      const err = e as AcError;
      if (err.code === 'forbidden' || err.code === 'unauthorized')
        return {
          capability: 'not_available',
          count: 0,
          quality: 'permission_limited',
          refused: true,
        };
      if (err.code === 'not_found')
        return { capability: 'not_available', count: 0, quality: 'not_enumerable' };
      throw e;
    }
  };

  /** How many records one filtered question finds, or null when it cannot be asked. */
  const countOf = async (account: Account, path: string): Promise<number | null> => {
    try {
      const body = await call<Record<string, unknown>>(account, withQuery(path, { limit: 1 }), {
        timeoutMs: 15_000,
      });
      const total = totalOf(body);
      if (typeof total === 'number') return total;
      const listKey = Object.keys(body).find((k) => k !== 'meta' && Array.isArray(body[k]));
      return listKey ? (body[listKey] as unknown[]).length : 0;
    } catch (e) {
      // Being told to wait is not "none": the batch goes back to wait, rather than reading on without them.
      if (e instanceof SourceRateLimitError) throw e;
      return null;
    }
  };

  /** What the scan says about a category beyond its count: the things that will not come across as they were. */
  const scanFindings = async (account: Account, category: string): Promise<SourceFinding[]> => {
    const out: SourceFinding[] = [];
    if (category === 'tags') {
      const lists = await countOf(account, '/lists?filters%5Bchannel%5D=all');
      if (lists && lists > 0)
        out.push({
          code: 'activecampaign.lists_as_tags',
          capability: 'needs_review',
          severity: 'info',
          summary: `Your ${lists === 1 ? 'list comes' : `${lists} lists come`} across as tags.`,
          whatImports:
            'Each list as a tag of its own name ("List: Newsletter"), on everybody subscribed to it.',
          whatChanges:
            'HandsFreeOS keeps one book of customers and groups them with tags. Someone who unsubscribed from every list they were on comes across not wanting email.',
          affectedCount: lists,
        });
    }
    if (category === 'tasks') {
      const onActivities = (await countOf(account, '/notes?filters%5Breltype%5D=Activity')) ?? 0;
      if (onActivities > 0)
        out.push({
          code: 'activecampaign.activity_notes_stay',
          capability: 'not_supported',
          severity: 'review',
          summary: `${onActivities === 1 ? 'A note' : `${onActivities} notes`} written on entries in a contact’s activity stay in ActiveCampaign.`,
          whatImports:
            'Notes on contacts, deals and accounts, on the customer, lead or company they are about.',
          whatChanges:
            'A note here belongs to a customer, a lead or a company. ActiveCampaign doesn’t say which contact an activity entry was for, so these have nowhere to go.',
          affectedCount: onActivities,
        });
    }
    return out;
  };

  const supportOf = (
    category: string,
    capability: MigrationCapability,
    quality: CountQuality,
  ): CategorySupport => ({
    category,
    capability,
    requiredScopes: [],
    missingScopes: [],
    countQuality: quality,
    incremental: category === 'contacts',
    webhooks: false,
    stableIds: true,
    timestamps: { created: true, updated: true, deleted: category === 'contacts' },
    mediaUrlTtlSeconds: null,
    limitations:
      category === 'contacts'
        ? undefined
        : [
            'ActiveCampaign cannot be asked what changed here, so this category is re-read and compared.',
          ],
  });

  return {
    system: SYSTEM,
    adapterVersion: AC_ADAPTER_VERSION,
    requestedScopes: [],

    authorizeUrl() {
      throw new AcError(
        'ActiveCampaign connects with its API URL and key, not a sign-in.',
        400,
        'no_sign_in',
      );
    },

    async exchangeCode() {
      throw new AcError(
        'ActiveCampaign connects with its API URL and key, not a sign-in.',
        400,
        'no_sign_in',
      );
    },

    /**
     * The API key and the API URL, both from Settings → Developer in ActiveCampaign.
     *
     * Nothing is stored until the pair has been proved against the real account: the key is asked who it
     * belongs to, which every key may answer. A refusal says which half was wrong when that can be told.
     */
    async connectWithToken({ token, accountId }) {
      const secret = token.trim();
      if (!secret)
        throw new AcError(
          'Paste the API key from Settings → Developer in ActiveCampaign.',
          400,
          'token_missing',
        );
      if (/\s/.test(secret))
        throw new AcError(
          'That looks like more than one value. Paste just the API key.',
          400,
          'token_malformed',
        );
      if (!accountId.trim())
        throw new AcError(
          'Paste the API URL as well, from Settings → Developer in ActiveCampaign. It looks like https://youraccount.api-us1.com.',
          400,
          'location_missing',
        );
      const host = apiHostOf(accountId);
      if (!host)
        throw new AcError(
          'That isn’t an ActiveCampaign API URL. Copy it from Settings → Developer in ActiveCampaign; it looks like https://youraccount.api-us1.com.',
          400,
          'account_malformed',
        );
      try {
        await call(
          { host, token: secret },
          '/users/me',
          // Asked once: a wrong address should say so now, not after three tries.
          { timeoutMs: 15_000, once: true },
        );
      } catch (e) {
        if (e instanceof AcError && (e.code === 'unauthorized' || e.code === 'forbidden'))
          throw new AcError(
            'ActiveCampaign didn’t accept that API key. Copy it again from Settings → Developer, and check the API URL is the one shown beside it.',
            401,
            'token_rejected',
          );
        if (e instanceof AcError && e.code === 'rate_limited')
          throw new AcError(
            'ActiveCampaign is busy right now. Try again in a minute.',
            429,
            'rate_limited',
          );
        if (e instanceof AcError)
          throw new AcError(
            `ActiveCampaign didn’t answer at ${host}. Check the API URL is the one shown in Settings → Developer.`,
            e.status,
            'account_unreachable',
          );
        throw new AcError(
          `We couldn’t reach ${host}. Check the API URL is the one shown in Settings → Developer.`,
          502,
          'account_unreachable',
        );
      }
      return {
        id: '',
        system: SYSTEM,
        installKind: 'location',
        authKind: 'private_token',
        externalAccountId: host,
        displayName: accountNameOf(host),
        // A key never says what it may read. The scan finds out by asking.
        scopes: [],
        accessToken: secret,
        refreshToken: null,
        expiresAt: null,
      } satisfies SourceConnection;
    },

    async refresh() {
      throw new AcError(
        'An ActiveCampaign API key does not expire. If it has stopped working, copy it again from Settings → Developer and connect it again.',
        400,
        'reauth_required',
      );
    },

    /** One account, one business. */
    async discoverScopes(connection) {
      const { host } = accountOf(connection);
      return [{ externalScopeId: host, name: accountNameOf(host) }];
    },

    async inspectCapabilities(connection) {
      const account = accountOf(connection);
      const categories: CategorySupport[] = [];
      for (const [category, paths] of Object.entries(PROBES)) {
        const ceiling = releaseCapability(migrationCategory(category)?.release ?? 'next');
        try {
          const p = await probe(account, paths[0]!);
          categories.push(
            supportOf(
              category,
              p.capability === 'not_available' ? 'not_available' : ceiling,
              p.quality,
            ),
          );
        } catch {
          categories.push(supportOf(category, ceiling, 'unknown'));
        }
      }
      return {
        system: SYSTEM,
        adapterVersion: AC_ADAPTER_VERSION,
        categories,
        rateLimit: {
          requestsPerSecond: REQUESTS_PER_SECOND,
          burst: REQUESTS_PER_SECOND,
          dailyCap: null,
        },
      };
    },

    async *scan(connection) {
      const account = accountOf(connection);
      for (const [category, paths] of Object.entries(PROBES)) {
        const cat = migrationCategory(category);
        if (!cat) continue;
        let count = 0;
        let quality: CountQuality = 'complete';
        let capability: MigrationCapability = releaseCapability(cat.release);
        const findings: SourceFinding[] = [];
        try {
          for (const path of paths) {
            const p = await probe(account, path);
            // A second list that is refused (lists, beside tags) only costs its own count.
            if (p.capability === 'not_available' && path !== paths[0]) continue;
            count += p.count;
            if (p.quality !== 'complete') quality = p.quality;
            if (p.capability === 'not_available') {
              capability = 'not_available';
              if (p.refused)
                findings.push({
                  code: 'access.scope_missing',
                  capability: 'not_available',
                  severity: 'action',
                  summary: `ActiveCampaign would not let us read ${cat.label.toLowerCase()}.`,
                  whatImports: 'Nothing from this category.',
                  whatChanges:
                    category === 'companies'
                      ? 'Accounts are only on some ActiveCampaign plans. If yours has them, the key’s user cannot see them.'
                      : 'The count is unknown, not zero: we asked and were refused, so we will not pretend there is nothing there.',
                  recommendedAction: WHOSE_KEY,
                });
              break;
            }
          }
          if (capability !== 'not_available')
            findings.push(...(await scanFindings(account, category)));
        } catch (e) {
          quality = 'unknown';
          const err = e as AcError;
          const ourFault = err.status === 400 || err.status === 422;
          findings.push({
            code: ourFault ? 'activecampaign.request_refused' : 'activecampaign.scan_failed',
            capability,
            severity: 'review',
            summary: ourFault
              ? `ActiveCampaign refused the way we asked for ${cat.label.toLowerCase()}.`
              : `We could not count ${cat.label.toLowerCase()} this time.`,
            whatChanges: ourFault
              ? 'The count is unknown, not zero. Nothing is wrong with your account: the question we asked was wrong, and scanning again will ask it the same way.'
              : 'Scanning again usually settles it.',
            recommendedAction: ourFault
              ? 'Tell us — this one is ours to fix, and the scan is safe to leave as it is meanwhile.'
              : null,
            detail: { message: (e as Error).message.slice(0, 200), status: err.status ?? null },
          });
        }
        // Drafts and notes on activity entries are counted and left out; the words on deals come and are not.
        if (category === 'tasks' && quality === 'complete') quality = 'estimated';
        yield {
          category,
          count,
          countQuality: quality,
          capability,
          notes: cat.release === 'ready' ? null : (cat.releaseNote ?? null),
          findings,
        } satisfies InventoryResult;
      }
    },

    async list(connection, _scope, category, options) {
      const account = accountOf(connection);
      switch (category) {
        case 'users':
          return plainPage(account, '/users', 'users', 'user', options);
        case 'custom_fields':
          return fieldPage(account, options);
        case 'tags':
          return tagPage(account, options);
        case 'companies':
          return companyPage(account, options);
        case 'contacts':
          return contactPage(account, options);
        case 'pipelines':
          return pipelinePage(account, options);
        case 'opportunities':
          return dealPage(account, options);
        case 'tasks':
          return taskPage(account, options);
        default:
          return { records: [], cursor: null, done: true };
      }
    },

    normalize(record, context) {
      switch (record.objectType) {
        case 'user':
          return [userEnvelope(record, context)];
        case 'custom_field':
          return [customFieldEnvelope(record, context)];
        case 'tag':
          return [tagEnvelope(record, context)];
        case 'company':
          return [companyEnvelope(record, context)];
        case 'contact':
          return [contactEnvelope(record, context)];
        case 'pipeline':
          return [pipelineEnvelope(record, context)];
        case 'deal':
          return [leadEnvelope(record, context)];
        case 'task':
          return [taskEnvelope(record, context)];
        case 'note':
          return [noteEnvelope(record, context)];
        case 'deal_description':
          return [descriptionEnvelope(record, context)];
        default:
          return [];
      }
    },
  };
}

/** A list's tag: its name, said as a list, within the 60 characters a tag's name is given here. */
export function listTagName(name: string): string {
  return `List: ${name}`.slice(0, 60);
}

// ---------- the mappers ----------
// Each one takes ActiveCampaign's payload and gives back HandsFreeOS's shape. Everything they do not use goes
// into `extensions.activecampaign`, because a field quietly dropped is a field nobody finds out about until the
// day they need it.

type Warning = { code: string; field?: string | null; message: string };

const envelopeOf = (
  record: SourceRecord,
  context: MappingContext,
  canonicalType: string,
  category: string,
  data: Record<string, unknown>,
  extensions: Record<string, unknown>,
  warnings: Warning[],
  relationships: CanonicalEnvelope['relationships'] = [],
): CanonicalEnvelope => ({
  canonicalType,
  canonicalSchemaVersion: CANONICAL_SCHEMA_VERSION,
  category,
  source: {
    system: SYSTEM,
    adapterVersion: AC_ADAPTER_VERSION,
    installationId: context.installationId,
    locationId: context.locationId,
    objectType: record.objectType,
    objectId: record.objectId,
    parentObjectId: record.parentObjectId ?? null,
    sourceCreatedAt: record.sourceCreatedAt?.toISOString() ?? null,
    sourceUpdatedAt: record.sourceUpdatedAt?.toISOString() ?? null,
    sourceDeletedAt: record.sourceDeletedAt?.toISOString() ?? null,
    retrievedAt: new Date().toISOString(),
    payloadChecksum: checksum(record.payload),
    payloadVersion: 1,
  },
  relationships,
  data,
  extensions: Object.keys(extensions).length ? { activecampaign: extensions } : {},
  warnings,
});

/** Fields a mapper has used; whatever is left over is kept rather than dropped. Links and our own notes are not. */
const leftovers = (payload: Record<string, unknown>, used: readonly string[]) => {
  const rest: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(payload)) {
    if (used.includes(k) || k === 'links' || k.startsWith('__')) continue;
    if (v === null || v === undefined || v === '') continue;
    rest[k] = v;
  }
  return rest;
};

const owner = (id: string | null): CanonicalEnvelope['relationships'] =>
  id
    ? [{ category: 'users', objectType: 'user', objectId: id, role: 'owner', required: false }]
    : [];
const customer = (id: string | null, required = true): CanonicalEnvelope['relationships'] =>
  id
    ? [
        {
          category: 'contacts',
          objectType: 'contact',
          objectId: id,
          role: 'contact',
          required,
        },
      ]
    : [];
const onCompany = (id: string | null): CanonicalEnvelope['relationships'] =>
  id
    ? [
        {
          category: 'companies',
          objectType: 'company',
          objectId: id,
          role: 'company',
          required: false,
        },
      ]
    : [];
const onLead = (id: string | null): CanonicalEnvelope['relationships'] =>
  id
    ? [
        {
          category: 'opportunities',
          objectType: 'deal',
          objectId: id,
          role: 'lead',
          required: false,
        },
      ]
    : [];
/**
 * What a task or a note belongs on: its contact, its lead and its company, each when there is one. Any one of
 * them is enough here, so none is required while another is named.
 */
const belongsOn = (contact: string | null, lead: string | null, company: string | null) => [
  ...customer(contact, !lead && !company),
  ...onLead(lead),
  ...onCompany(company),
];

/**
 * A record's custom values, keyed the way their fields came across, from the `__fieldValues` the walk put on it.
 * Only for fields that came: with Custom fields not ticked none did, and that is said once on the record.
 * A deal's and an account's money is in cents over there and in dollars here.
 */
function customValuesOf(
  p: Record<string, unknown>,
  context: MappingContext,
  warnings: Warning[],
  whose: 'Customers’' | 'Leads’' | 'Companies’',
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  let leftOut = false;
  for (const v of (Array.isArray(p['__fieldValues']) ? p['__fieldValues'] : []) as {
    field?: string;
    value?: unknown;
  }[]) {
    if (v.value === null || v.value === undefined || v.value === '') continue;
    if (Array.isArray(v.value) && v.value.length === 0) continue;
    const known = v.field ? context.customFields.get(v.field) : undefined;
    if (!known) {
      leftOut = true;
      continue;
    }
    const inCents = whose !== 'Customers’' && known.type === 'currency';
    const n = inCents ? Number(v.value) : NaN;
    out[known.key] = inCents
      ? Number.isFinite(n)
        ? Math.round(n) / 100
        : v.value
      : fieldValueOf(known.type, v.value);
  }
  if (leftOut)
    warnings.push({
      code: 'mapping.unknown_custom_field',
      field: 'customFields',
      message: `${whose} custom info was left out, because Custom fields wasn’t ticked. Tick it on your next move to bring it.`,
    });
  return out;
}

function userEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  return envelopeOf(
    record,
    context,
    'user_identity',
    'users',
    {
      firstName: asString(p['firstName']),
      lastName: asString(p['lastName']),
      email: asString(p['email']),
      phone: asString(p['phone']),
      roleName: null,
      active: true,
    },
    leftovers(p, ['id', 'firstName', 'lastName', 'email', 'phone', 'signature']),
    [],
  );
}

/** What a deal's or an account's field is on here. A contact's field carries none, and is a customer's. */
const APPLIES_TO: Readonly<Record<string, 'contact' | 'lead' | 'company'>> = {
  lead: 'lead',
  company: 'company',
};

function customFieldEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  // A contact's field says `type`; a deal's and an account's say `fieldType`.
  const raw = asString(p['type']) ?? asString(p['fieldType']) ?? '';
  const type = FIELD_TYPES[raw];
  const required = asString(p['isrequired']) ?? asString(p['isRequired']);
  const position = Number(p['ordernum'] ?? p['displayOrder'] ?? 0);
  const warnings: Warning[] = type
    ? []
    : [
        {
          code: 'mapping.unknown_field_type',
          field: 'type',
          message: `"${raw || 'unknown'}" is a field type we have no match for, so it comes across as plain text and the original is kept.`,
        },
      ];
  return envelopeOf(
    record,
    context,
    'custom_field',
    'custom_fields',
    {
      name: (asString(p['title']) ?? asString(p['fieldLabel']) ?? 'Unnamed field').slice(0, 1000),
      key: asString(p['fieldKey']) ?? fieldKeyOf(p),
      type: type ?? 'text',
      options: (Array.isArray(p['__options']) ? p['__options'] : [])
        .map((o) => String(o).slice(0, 200))
        .slice(0, 500),
      required: required === '1' || required === 'true' || p['isRequired'] === true,
      position: Math.min(10_000, Math.max(0, Math.round(position) || 0)),
      appliesTo: APPLIES_TO[asString(p['__appliesTo']) ?? ''] ?? 'contact',
    },
    leftovers(p, [
      'id',
      'title',
      'type',
      'isrequired',
      'perstag',
      'ordernum',
      'options',
      'fieldKey',
      'dataType',
      'cdate',
      'udate',
      'fieldLabel',
      'fieldType',
      'fieldOptions',
      'isRequired',
      'displayOrder',
      'personalization',
      'createdTimestamp',
      'updatedTimestamp',
    ]),
    warnings,
  );
}

function tagEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const name = (asString(p['__name']) ?? asString(p['tag']) ?? 'Unnamed tag').slice(0, 60);
  return envelopeOf(
    record,
    context,
    'tag',
    'tags',
    { name, color: null },
    leftovers(p, ['id', 'tag', 'name', 'tagType', 'cdate', 'udate']),
    [],
  );
}

function companyEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const name = asString(p['name']);
  const warnings: Warning[] = name
    ? []
    : [
        {
          code: 'mapping.company_without_name',
          field: 'name',
          message: 'This account had no name in ActiveCampaign.',
        },
      ];
  const customFields = customValuesOf(p, context, warnings, 'Companies’');
  return envelopeOf(
    record,
    context,
    'company',
    'companies',
    {
      name: (name ?? 'Unnamed company').slice(0, 200),
      email: null,
      phone: null,
      website: asString(p['accountUrl'])?.slice(0, 400) ?? null,
      address: null,
      tags: [],
      customFields,
    },
    leftovers(p, [
      'id',
      'name',
      'accountUrl',
      'createdTimestamp',
      'updatedTimestamp',
      'contactCount',
      'dealCount',
    ]),
    warnings,
  );
}

/** A field value as its field holds it here: several choices as a list, the rest as they were written. */
function fieldValueOf(dataType: string, value: unknown): unknown {
  if (MANY_TYPES.has(dataType) && typeof value === 'string')
    return value
      .split('||')
      .map((v) => v.trim())
      .filter(Boolean);
  return value;
}

const CONTACT_USED = [
  'id',
  'email',
  'phone',
  'firstName',
  'lastName',
  'orgname',
  'orgid',
  'organization',
  'cdate',
  'udate',
  'deleted',
  'deleted_at',
  'sms_consent',
  'sms_consent_updated_at',
  'accountContacts',
  'created_timestamp',
  'updated_timestamp',
  // What ActiveCampaign works out for its own sending, not anything about the customer.
  'hash',
  'email_local',
  'email_domain',
  'gravatar',
  'scoreValues',
  'sentcnt',
  'socialdata_lastcheck',
  'rating_tstamp',
  'mpp_tracking',
  'best_send_hour',
  'created_utc_timestamp',
  'updated_utc_timestamp',
  'created_by',
  'updated_by',
  'adate',
  'edate',
];

function contactEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const firstName = nameCase(asString(p['firstName']));
  const lastName = nameCase(asString(p['lastName']));
  const email = asString(p['email']);
  const phone = asString(p['phone']);
  const warnings: Warning[] = [];
  const endpoints: { kind: 'phone' | 'email'; value: string; primary: boolean }[] = [];
  if (email) endpoints.push({ kind: 'email', value: email, primary: true });
  if (phone) endpoints.push({ kind: 'phone', value: phone, primary: true });

  /**
   * Lists. On one, they get its tag. What they did about email and texts is read off them too: someone who
   * unsubscribed from every email list they were on (and is on none) does not want email, and the same for
   * text lists. A bounce is the address, not the person, so it says nothing either way.
   */
  const lists = (Array.isArray(p['__lists']) ? p['__lists'] : []) as {
    name?: string | null;
    channel?: string | null;
    status?: string;
  }[];
  const listTags = lists
    .filter((l) => (l.status === '1' || l.status === '0') && l.name)
    .map((l) => listTagName(l.name!));
  const saidNo = (channel: 'email' | 'sms') => {
    const mine = lists.filter((l) => (l.channel ?? 'email') === channel);
    return (
      mine.some((l) => l.status === '2') && !mine.some((l) => l.status === '1' || l.status === '0')
    );
  };
  const consent: { channel: string; state: string; at?: string | null }[] = [
    { channel: 'email', state: saidNo('email') ? 'opted_out' : 'unknown' },
  ];
  // "1" when they agreed to marketing texts, "0" when they declined, nothing when never asked.
  const sms = asString(p['sms_consent']);
  const smsAt = asDate(p['sms_consent_updated_at'])?.toISOString() ?? null;
  consent.push(
    sms === '0' || saidNo('sms')
      ? { channel: 'sms', state: 'opted_out', at: sms === '0' ? smsAt : null }
      : sms === '1'
        ? { channel: 'sms', state: 'opted_in', at: smsAt }
        : { channel: 'sms', state: 'unknown' },
  );

  // Custom-field values, by the field each belongs to. Only the fields that came across; the rest is said once.
  const customFields = customValuesOf(p, context, warnings, 'Customers’');
  const relationships = onCompany(asString(p['__accountId']));
  const jobTitle = asString(p['__jobTitle']);

  return envelopeOf(
    record,
    context,
    'contact',
    'contacts',
    {
      firstName,
      lastName,
      fullName: [firstName, lastName].filter(Boolean).join(' ') || null,
      companyName: asString(p['orgname'])?.slice(0, 200) ?? null,
      website: null,
      email,
      phone,
      endpoints,
      address: null,
      timezone: null,
      source: null,
      tags: [
        ...new Set(
          [...(Array.isArray(p['__tags']) ? p['__tags'] : []).map(String), ...listTags]
            .map((t) => t.trim().slice(0, 60))
            .filter(Boolean),
        ),
      ],
      customFields,
      consent,
    },
    { ...leftovers(p, CONTACT_USED), ...(jobTitle ? { jobTitle } : {}) },
    warnings,
    relationships,
  );
}

/**
 * What a stage's name says about winning. ActiveCampaign says it on the deal instead (won, lost, open), so
 * most stages are open; one called "Won" or "Lost" is taken at its word.
 */
const STAGE_KIND = (name: string): 'open' | 'won' | 'lost' => {
  const n = name.toLowerCase();
  if (/\b(won|sold|signed|closed[\s-]*won)\b/.test(n)) return 'won';
  if (/\b(lost|dead|closed[\s-]*lost|cancell?ed|abandoned|unqualified|no[\s-]*sale)\b/.test(n))
    return 'lost';
  return 'open';
};

function pipelineEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const stages = rowsOf(p['__stages'])
    .map((st, i) => {
      const name = asString(st['title']) ?? `Stage ${i + 1}`;
      return {
        name: name.slice(0, 60),
        kind: STAGE_KIND(name),
        position: i,
        sourceId: asString(st['id']),
      };
    })
    .slice(0, 100);
  return envelopeOf(
    record,
    context,
    'pipeline',
    'pipelines',
    { name: (asString(p['title']) ?? 'Pipeline').slice(0, 80), position: 0, stages },
    leftovers(p, ['id', 'title', 'stages', 'cdate', 'udate']),
    [],
  );
}

const DEAL_STATUS: Readonly<Record<string, 'open' | 'won' | 'lost'>> = {
  '0': 'open',
  '1': 'won',
  '2': 'lost',
};

function leadEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const rawStatus = asString(p['status']) ?? '0';
  const status = DEAL_STATUS[rawStatus] ?? 'open';
  const warnings: Warning[] = [];
  if (!DEAL_STATUS[rawStatus])
    warnings.push({
      code: 'mapping.unknown_lead_status',
      field: 'status',
      message: `"${rawStatus}" is not a state HandsFreeOS keeps for a lead, so it comes across as still open and the original is kept.`,
    });
  // Cents already: ActiveCampaign keeps a deal's value as a whole number of cents ($456.78 is 45678).
  const value = Number(p['value'] ?? 0);
  const currency = (asString(p['currency']) ?? 'usd').toUpperCase();
  if (currency !== 'USD')
    warnings.push({
      code: 'mapping.lead_currency',
      field: 'currency',
      message: `Some deals were in ${currency}. Their values came across as the same number, not converted.`,
    });
  // Its contact and its account, each when it names one. One that names only an account goes on that company.
  const contact = idOf(p['contact']);
  const company = idOf(p['account']) ?? idOf(p['organization']);
  const customFields = customValuesOf(p, context, warnings, 'Leads’');
  const pipeline = idOf(p['group']);
  const relationships: CanonicalEnvelope['relationships'] = [
    ...customer(contact, !company),
    ...onCompany(company),
    ...(pipeline
      ? [
          {
            category: 'pipelines',
            objectType: 'pipeline',
            objectId: pipeline,
            role: 'pipeline',
            required: true,
          },
        ]
      : []),
    ...owner(idOf(p['owner'])),
  ];
  const closed = status !== 'open';
  return envelopeOf(
    record,
    context,
    'lead',
    'opportunities',
    {
      title: (asString(p['title']) ?? 'Lead').slice(0, 160),
      valueCents: Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0,
      status,
      source: null,
      sourceStageId: idOf(p['stage']),
      expectedCloseOn: null,
      stageEnteredAt: record.sourceCreatedAt?.toISOString() ?? null,
      closedAt: closed ? (record.sourceUpdatedAt?.toISOString() ?? null) : null,
      lostReason: null,
      customFields,
    },
    leftovers(p, [
      'id',
      'title',
      'value',
      'currency',
      'status',
      'contact',
      'account',
      'organization',
      'group',
      'stage',
      'owner',
      'cdate',
      'mdate',
      'nexttaskid',
      'nextdealid',
      'activitycount',
    ]),
    warnings,
    relationships,
  );
}

/** Which deal a task or note was on, said in the words it carries here. */
const onTheLead = (title: unknown): string | null => {
  const t = asString(title);
  return t ? `On the lead “${t}”.` : null;
};

function taskEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const done = asString(p['status']) === '1';
  const notes = [onTheLead(p['__dealTitle']), plainText(p['note'])].filter(Boolean).join('\n\n');
  return envelopeOf(
    record,
    context,
    'task',
    'tasks',
    {
      title: (asString(p['title']) ?? 'Task').slice(0, 200),
      notes: notes ? notes.slice(0, 10_000) : null,
      dueAt: asDate(p['duedate'])?.toISOString() ?? null,
      // When it was finished is not recorded; its last change stands in, and that it is finished is what matters.
      doneAt: done ? (record.sourceUpdatedAt ?? new Date()).toISOString() : null,
    },
    leftovers(p, [
      'id',
      'title',
      'note',
      'duedate',
      'status',
      'relid',
      'reltype',
      'assignee',
      'user',
      'owner',
      'cdate',
      'udate',
    ]),
    [],
    [
      ...belongsOn(asString(p['__contactId']), asString(p['__leadId']), asString(p['__companyId'])),
      ...owner(idOf(p['assignee']) ?? idOf(p['user'])),
    ],
  );
}

function noteEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const body = [onTheLead(p['__dealTitle']), plainText(p['note'])].filter(Boolean).join('\n\n');
  return envelopeOf(
    record,
    context,
    'note',
    'tasks',
    {
      body: body.slice(0, 10_000) || '(empty note)',
      occurredAt: (record.sourceCreatedAt ?? new Date()).toISOString(),
    },
    leftovers(p, [
      'id',
      'note',
      'relid',
      'reltype',
      'userid',
      'user',
      'owner',
      'is_draft',
      'cdate',
      'mdate',
    ]),
    [],
    [
      ...belongsOn(asString(p['__contactId']), asString(p['__leadId']), asString(p['__companyId'])),
      ...owner(idOf(p['userid'])),
    ],
  );
}

/** The words written on a deal, as a note on the lead and its customer, named for the deal. */
function descriptionEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const title = asString(p['title']) ?? 'Lead';
  const body = `About the lead “${title}”:\n\n${plainText(p['description']) ?? ''}`.trim();
  return envelopeOf(
    record,
    context,
    'note',
    'tasks',
    {
      body: body.slice(0, 10_000),
      occurredAt: (record.sourceCreatedAt ?? new Date()).toISOString(),
    },
    {},
    [],
    [
      ...belongsOn(
        idOf(p['contact']),
        record.objectId,
        idOf(p['account']) ?? idOf(p['organization']),
      ),
      ...owner(idOf(p['owner'])),
    ],
  );
}
