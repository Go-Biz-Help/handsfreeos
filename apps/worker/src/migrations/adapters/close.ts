/**
 * Reading Close (close.com).
 *
 * This is the only file in HandsFreeOS that knows what a Close payload looks like. Everything past `normalize`
 * is the canonical shape, and the import engine cannot tell which CRM it came from.
 *
 * **One door.** A business makes an API key in Close under Settings → Developer → API Keys and pastes it here.
 * A key belongs to one person in one Close organization, so it reaches exactly that organization: one
 * sub-account, in this platform's words. It never expires, and it says nothing about what it may read until it
 * is refused, so every category is asked rather than assumed. Every call in this file reads. The one POST,
 * `/data/search/`, is Close's search: it "doesn't change any data".
 *
 * **How Close's records become ours.**
 *   - A Close *lead* is a company or a household, and the people in it are its *contacts*. Each contact
 *     becomes a customer here, with the lead's name as their company when it is a company name rather than
 *     their own. A lead with nobody in it still becomes a customer, named for the lead, so its deals, notes and
 *     tasks have somebody to belong to.
 *   - A lead's status ("Potential", "Qualified", "Customer") becomes a tag on each of its people.
 *   - Lead and contact custom fields both become fields on the customer, because that is where people look.
 *   - Opportunities become leads here, in the pipeline and stage they were in, with their own custom fields
 *     as fields on leads. Close has no title on an opportunity, so each is named for its lead.
 *   - Close has no conversation object. Each person on a lead that ever had a call, email, text or WhatsApp
 *     message gets one thread, and the importer files each message in the thread for its own channel.
 *   - Calls, emails, texts and WhatsApp messages, notes and lead tasks come across. Call notes, opportunity
 *     notes, job titles and lead descriptions arrive as notes on the customer, so nothing typed is lost.
 *   - Files kept on a lead (on the lead, a note or a deal) become files on the lead's first person. One that
 *     was last sent on a text or an email comes with that message instead.
 *   - Close's rate limit is waited out briefly here; a longer wait goes back to the engine, which puts the
 *     batch back in the queue for as long as Close asked (SourceRateLimitError).
 *
 * **Paging.** Close caps how far `_skip` may go (35,000 for some organizations, less for others), so a long
 * list is never paged by offset. Every walk here is by creation time, newest first, and keeps where it got to
 * as a millisecond plus the few records already read in it. The skip stays small however big the account is,
 * a page read twice is the same page, and it holds whether Close compares times to the millisecond or finer.
 *
 * Checked against developer.close.com on 2026-12-03. Not yet run against a real Close account from here.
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
  isSourceRateLimit,
  migrationCategory,
  releaseCapability,
  SourceRateLimitError,
} from '@hfos/core/server';

export const CLOSE_ADAPTER_VERSION = '1.0.0';

const SYSTEM = 'close';
const API_BASE = 'https://api.close.com/api/v1';
/** Close's own hosts. A file or a recording behind one of these needs the key; anywhere else, nothing. */
const CLOSE_HOSTS = new Set(['api.close.com', 'app.close.com']);

/**
 * Tries on a 429 before handing the wait to the engine: a short wait is waited out here, a long one puts the batch
 * back in the queue for as long as Close asked (SourceRateLimitError), because the loop that runs a batch also
 * sends a business's texts and emails.
 */
const RATE_LIMIT_TRIES = 3;
/** The longest one wait here; anything longer goes back to the engine. */
const RATE_LIMIT_WAIT_MAX_MS = 10_000;
/** Tries on a dropped connection or a busy answer (502, 503, 504). Every call here reads, so asking twice is safe. */
const NETWORK_TRIES = 3;
/** The most a list endpoint gives at once. */
const PAGE_MAX = 100;
/** The most Close's search gives in one page. */
const SEARCH_PAGE_MAX = 200;
/** How long a looked-up list (custom fields, users, statuses) is trusted before it is read again. */
const CACHE_MS = 10 * 60 * 1000;

class CloseError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
    /** How long Close asked us to wait, on a 429 that said. */
    readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = 'CloseError';
  }
}

type Row = Record<string, unknown>;

// ---------- small readers ----------

const asString = (v: unknown): string | null =>
  typeof v === 'string' && v.trim() ? v.trim() : null;

const asRows = (v: unknown): Row[] =>
  Array.isArray(v) ? (v.filter((x) => x && typeof x === 'object') as Row[]) : [];

/**
 * A moment from Close. Most of its times carry an offset ("…333000+00:00"); a few of the newer objects carry
 * none ("2022-09-26T15:08:03.402869"), and Close means UTC by those. JavaScript would read them as local time.
 */
export const closeDate = (v: unknown): Date | null => {
  const s = asString(v);
  if (!s) return null;
  const naive = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(s);
  const d = new Date(naive ? `${s}Z` : s);
  return Number.isFinite(d.getTime()) ? d : null;
};

const iso = (v: unknown): string | null => closeDate(v)?.toISOString() ?? null;

/**
 * A creation time in microseconds since 1970, so two of Close's times compare exactly. Some of its objects
 * keep microseconds and JavaScript's Date keeps milliseconds; a walk that rounded them would stop on the
 * boundary between two records a few microseconds apart and read one of them twice, or not at all.
 */
export const micros = (v: unknown): number | null => {
  const s = asString(v);
  if (!s) return null;
  const m = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?)(?:\.(\d+))?(Z|[+-]\d{2}:?\d{2})?$/.exec(s);
  if (!m) {
    const d = closeDate(s);
    return d ? d.getTime() * 1000 : null;
  }
  const whole = Date.parse(`${m[1]}${m[3] ?? 'Z'}`);
  if (!Number.isFinite(whole)) return null;
  const frac = Number(((m[2] ?? '') + '000000').slice(0, 6));
  return whole * 1000 + frac;
};

/** The millisecond a time falls in. */
const milli = (v: unknown): number | null => {
  const at = micros(v);
  return at === null ? null : Math.floor(at / 1000);
};

/**
 * Where a walk got to: the start of the millisecond after the last record read, as "created before this".
 * A whole millisecond, so the mark means the same thing whether Close keeps microseconds or rounds them off.
 */
const markAfter = (ms: number): string => new Date(ms + 1).toISOString();

const checksum = (v: unknown) =>
  createHash('sha256')
    .update(JSON.stringify(v ?? null))
    .digest('hex')
    .slice(0, 32);

/** "Chris Evans <chris@example.com>", or an address on its own, as the address alone. */
const addressOf = (v: unknown): string | null => {
  const said = asString(v);
  if (!said) return null;
  return (/<([^<>\s]+)>/.exec(said)?.[1] ?? said).replace(/^"|"$/g, '').trim() || null;
};

// ---------- what Close calls each of our categories ----------

/**
 * The categories this adapter reads, in the order the scan shows them. Anything not here is a thing Close does
 * not have (invoices, forms, products) and is left off the screen rather than shown as an empty row.
 */
const READS = [
  'users',
  'custom_fields',
  'tags',
  'contacts',
  'pipelines',
  'conversations',
  'opportunities',
  'tasks',
  'templates',
  'messages',
  'calls',
  'files',
] as const;

/** Counted so nobody is surprised, and not brought across in this release. */
const COUNTED_ONLY: Readonly<
  Record<string, { readonly objectType: string; readonly note: string }>
> = {
  appointments: {
    objectType: 'activity.meeting',
    note: 'Close’s meetings aren’t brought across yet. They usually live in your Google or Outlook calendar, which you can connect here under Settings → Calendars.',
  },
};

/** The custom-field types that have somewhere to go here, and what each becomes. */
const FIELD_TYPES: Readonly<Record<string, string>> = {
  text: 'text',
  textarea: 'long_text',
  number: 'number',
  date: 'date',
  datetime: 'datetime',
  choices: 'choice',
  // A person in Close; their name here, since the people of one system are not the people of the other.
  user: 'text',
};

/**
 * Field types that point at something only Close has (one of its contacts, a custom object) or that Close
 * itself never shows anybody (`hidden`, kept for its own integrations). Their values stay in the staged copy.
 */
const FIELD_TYPES_LEFT: readonly string[] = ['contact', 'custom_object', 'hidden'];

interface CloseField {
  readonly id: string;
  readonly name: string;
  readonly type: string;
  readonly multiple: boolean;
  readonly choices: readonly string[];
  readonly description: string | null;
  readonly on: 'lead' | 'contact' | 'opportunity';
}

/** The type a Close field becomes here. */
const fieldTypeHere = (type: string, multiple: boolean): string =>
  type === 'choices' && multiple ? 'multi_choice' : (FIELD_TYPES[type] ?? 'text');

/**
 * A deal's fields are fields on leads here, and may share an id with a field on contacts (Close's shared fields),
 * so each is staged under an id of its own.
 */
const dealFieldId = (id: string) => `opportunity:${id}`;

// ---------- the adapter ----------

/** A short, stable name for a key, for keeping a cache apart from another business's. Never the key itself. */
const keyId = (token: string) => checksum(`close:${token}`).slice(0, 16);

interface Cached<T> {
  readonly at: number;
  readonly value: T;
}

interface WalkCursor {
  /** Which list, for a category read from more than one (messages: texts, then emails, then WhatsApp). */
  phase?: string;
  /** Created before this: the start of the millisecond after the last record read. */
  before?: string;
  /** How many records in the millisecond just under `before` have been read already. */
  skip?: number;
  /** For a walk through Close's search: the ids already read in the millisecond just under `before`. */
  seen?: string[];
}

export function createCloseAdapter(): CrmSourceAdapter {
  /**
   * One request, waiting out Close's rate limit rather than failing on it. Close answers a 429 with how long
   * to wait (`rate_reset`, and `retry-after` as a whole number); the request waits that long, a couple of
   * times, and then hands the wait to the engine, which puts the batch back for as long as Close asked.
   */
  const call = async <T>(
    token: string,
    path: string,
    init?: { readonly body?: unknown; readonly timeoutMs?: number },
  ): Promise<T> => {
    for (let attempt = 1; ; attempt++) {
      try {
        return await callOnce<T>(token, path, init);
      } catch (e) {
        const err = e as CloseError;
        const dropped = !(e instanceof CloseError) || [502, 503, 504].includes(err.status);
        if (dropped && attempt < NETWORK_TRIES) {
          await new Promise((r) => setTimeout(r, 2_000 * attempt));
          continue;
        }
        if (err.code !== 'rate_limited') throw e;
        const wait = err.retryAfterMs ?? 2_000 * attempt;
        if (attempt >= RATE_LIMIT_TRIES || wait > RATE_LIMIT_WAIT_MAX_MS)
          throw new SourceRateLimitError('Close asked us to slow down for a while.', wait);
        await new Promise((r) => setTimeout(r, wait));
      }
    }
  };

  const callOnce = async <T>(
    token: string,
    path: string,
    init?: { readonly body?: unknown; readonly timeoutMs?: number },
  ): Promise<T> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), init?.timeoutMs ?? 30_000);
    try {
      const res = await fetch(`${API_BASE}${path}`, {
        method: init?.body === undefined ? 'GET' : 'POST',
        headers: {
          // The key is the user name and the password is empty: Close's basic authentication.
          authorization: `Basic ${Buffer.from(`${token}:`).toString('base64')}`,
          accept: 'application/json',
          ...(init?.body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        body: init?.body === undefined ? undefined : JSON.stringify(init.body),
        signal: controller.signal,
      });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        let parsed: Row | null = null;
        try {
          parsed = text ? (JSON.parse(text) as Row) : null;
        } catch {
          parsed = null;
        }
        const errorBody = (parsed?.['error'] ?? null) as Row | string | null;
        const said =
          typeof errorBody === 'string'
            ? errorBody
            : (asString((errorBody as Row | null)?.['message']) ?? text.slice(0, 200));
        const code =
          res.status === 401
            ? 'unauthorized'
            : res.status === 403
              ? asString(parsed?.['error_code']) === 'insufficient_scope'
                ? 'insufficient_scope'
                : asString(parsed?.['error_code']) === 'inactive_api_key'
                  ? 'inactive_api_key'
                  : 'forbidden'
              : res.status === 429
                ? 'rate_limited'
                : res.status === 404
                  ? 'not_found'
                  : 'http_error';
        // `rate_reset` is the more exact of the two, Close says. It is a number of seconds ("rate_reset":
        // 0.734); a string is read the same way.
        const saidReset = (errorBody as Row | null)?.['rate_reset'];
        const reset =
          Number(typeof saidReset === 'number' ? saidReset : (asString(saidReset) ?? NaN)) ||
          Number(res.headers.get('retry-after'));
        throw new CloseError(
          `Close answered ${res.status}${said ? `: ${said.slice(0, 200)}` : ''}`,
          res.status,
          code,
          Number.isFinite(reset) && reset > 0 ? Math.ceil(reset * 1000) : undefined,
        );
      }
      return (await res.json()) as T;
    } finally {
      clearTimeout(timer);
    }
  };

  // ---------- things read once and kept a while ----------

  const caches = new Map<string, Cached<unknown>>();
  const remembered = async <T>(key: string, read: () => Promise<T>): Promise<T> => {
    const hit = caches.get(key) as Cached<T> | undefined;
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
    const value = await read();
    if (caches.size > 500) caches.clear();
    caches.set(key, { at: Date.now(), value });
    return value;
  };

  /** Every page of a short list that pages by offset (users, templates). Never long enough for Close's cap. */
  const everyPage = async (token: string, path: string, most = 50): Promise<Row[]> => {
    const out: Row[] = [];
    const join = path.includes('?') ? '&' : '?';
    for (let page = 0; page < most; page++) {
      const body = await call<{ data?: unknown; has_more?: boolean }>(
        token,
        `${path}${join}_limit=${PAGE_MAX}&_skip=${page * PAGE_MAX}`,
      );
      const rows = asRows(body.data);
      out.push(...rows);
      if (!body.has_more || rows.length === 0) break;
    }
    return out;
  };

  /** The custom fields on one kind of record, regular and shared alike, in the order Close shows them. */
  const fieldsOn = (token: string, on: CloseField['on']): Promise<CloseField[]> =>
    remembered(`${keyId(token)}:fields:${on}`, async () => {
      const body = await call<{ fields?: unknown }>(token, `/custom_field_schema/${on}/`);
      return asRows(body.fields)
        .map((f): CloseField | null => {
          const id = asString(f['id']);
          if (!id) return null;
          return {
            id,
            name: asString(f['name']) ?? 'Unnamed field',
            type: asString(f['type']) ?? 'text',
            multiple: f['accepts_multiple_values'] === true,
            choices: Array.isArray(f['choices'])
              ? (f['choices'] as unknown[]).map(String).filter(Boolean)
              : [],
            description: asString(f['description']),
            on,
          };
        })
        .filter((f): f is CloseField => !!f);
    });

  /** Close's users by id, with the name each goes by. */
  const usersOf = (token: string): Promise<Map<string, string>> =>
    remembered(`${keyId(token)}:users`, async () => {
      const rows = await everyPage(token, '/user/');
      return new Map(
        rows
          .map((u) => {
            const id = asString(u['id']);
            const name =
              [asString(u['first_name']), asString(u['last_name'])].filter(Boolean).join(' ') ||
              asString(u['email']);
            return id && name ? ([id, name] as const) : null;
          })
          .filter((x): x is readonly [string, string] => !!x),
      );
    });

  /** Which pipeline each opportunity status belongs to, for an opportunity that did not say. */
  const pipelineOfStatus = (token: string): Promise<Map<string, string>> =>
    remembered(`${keyId(token)}:pipelines`, async () => {
      const body = await call<{ data?: unknown }>(token, '/pipeline/');
      const out = new Map<string, string>();
      for (const p of asRows(body.data)) {
        const id = asString(p['id']);
        if (!id) continue;
        for (const s of asRows(p['statuses'])) {
          const sid = asString(s['id']);
          if (sid) out.set(sid, id);
        }
      }
      return out;
    });

  /**
   * The customer a record on a lead belongs to when Close did not name one: the lead's first contact, or the
   * lead itself when it has nobody (a lead with nobody in it comes across as one customer under its own id).
   */
  const firstContacts = new Map<string, string>();
  const firstContactOf = async (token: string, leadId: string): Promise<string> => {
    const key = `${keyId(token)}:${leadId}`;
    const known = firstContacts.get(key);
    if (known) return known;
    const body = await call<{ data?: unknown }>(
      token,
      `/contact/?lead_id=${encodeURIComponent(leadId)}&_limit=1&_fields=id`,
    );
    const id = asString(asRows(body.data)[0]?.['id']) ?? leadId;
    if (firstContacts.size > 20_000) firstContacts.clear();
    firstContacts.set(key, id);
    return id;
  };

  // ---------- walking a list ----------

  /**
   * One page of a list endpoint, newest first, from where the last one stopped.
   *
   * The mark is a millisecond and how many records in it were already read; the next page asks for everything
   * created before the end of that millisecond and skips just those. So `_skip` is never more than a page or
   * two, wherever the walk is, and Close's cap on it never comes into play.
   */
  const walkList = async (
    token: string,
    path: string,
    params: Readonly<Record<string, string>>,
    cursor: WalkCursor,
    limit: number,
  ): Promise<{ rows: Row[]; next: WalkCursor | null }> => {
    const q = new URLSearchParams(params);
    q.set('_limit', String(limit));
    if (cursor.skip) q.set('_skip', String(cursor.skip));
    if (cursor.before) q.set('date_created__lt', cursor.before);
    const body = await call<{ data?: unknown; has_more?: boolean }>(token, `${path}?${q}`);
    const rows = asRows(body.data);
    if (rows.length === 0) return { rows, next: null };
    const lastMs = milli(rows[rows.length - 1]!['date_created']);
    let next: WalkCursor;
    if (lastMs === null) {
      // A record with no time at all (never seen, but possible): carry on by offset from the same mark.
      next = { before: cursor.before, skip: (cursor.skip ?? 0) + rows.length };
    } else {
      const before = markAfter(lastMs);
      const inLast = rows.filter((r) => milli(r['date_created']) === lastMs).length;
      next = { before, skip: (cursor.before === before ? (cursor.skip ?? 0) : 0) + inLast };
    }
    return { rows, next: body.has_more === true ? next : null };
  };

  const search = (token: string, body: Row) =>
    call<{ data?: unknown; cursor?: string | null; count?: { total?: number } }>(
      token,
      '/data/search/',
      { body },
    );

  const objectQuery = (objectType: string) => ({ type: 'object_type', object_type: objectType });

  /** How many records of one kind match, without reading any of them. */
  const countOf = async (
    token: string,
    objectType: string,
    extra: readonly unknown[] = [],
  ): Promise<number> => {
    const body = await search(token, {
      query: { type: 'and', queries: [objectQuery(objectType), ...extra] },
      results_limit: 0,
      include_counts: true,
    });
    const total = body.count?.total;
    return typeof total === 'number' && Number.isFinite(total) ? total : 0;
  };

  /**
   * One page from Close's search, newest first, from where the last one stopped.
   *
   * Search pages with a cursor that lasts thirty seconds and stops at 10,000 results, so neither can be what
   * a migration that pauses and resumes keeps. Each page is its own search instead — "created before this
   * moment" — and the few records in the last millisecond already read are kept by id and left out. Close's
   * own cursor is used only inside one call, to get past a page where every record was one of those.
   */
  const walkSearch = async (
    token: string,
    objectType: string,
    extra: readonly unknown[],
    fields: readonly string[],
    cursor: WalkCursor,
    limit: number,
  ): Promise<{ rows: Row[]; next: WalkCursor | null }> => {
    const queries: unknown[] = [objectQuery(objectType), ...extra];
    if (cursor.before)
      queries.push({
        type: 'field_condition',
        field: { type: 'regular_field', object_type: objectType, field_name: 'date_created' },
        condition: { type: 'moment_range', before: { type: 'fixed_utc', value: cursor.before } },
      });
    const request: Row = {
      query: { type: 'and', queries },
      sort: [
        {
          direction: 'desc',
          field: { type: 'regular_field', object_type: objectType, field_name: 'date_created' },
        },
      ],
      _limit: Math.min(limit, SEARCH_PAGE_MAX),
      _fields: { [objectType]: [...fields] },
    };
    const seen = new Set(cursor.seen ?? []);
    let fresh: Row[] = [];
    let last = true;
    let searchCursor: string | null = null;
    for (let turn = 0; turn < 50; turn++) {
      const body = await search(
        token,
        searchCursor ? { ...request, cursor: searchCursor } : request,
      );
      const rows = asRows(body.data);
      fresh = rows.filter((r) => !seen.has(String(r['id'])));
      searchCursor = asString(body.cursor);
      last = !searchCursor;
      if (fresh.length > 0 || last) break;
    }
    if (fresh.length === 0) return { rows: [], next: null };
    const lastMs = milli(fresh[fresh.length - 1]!['date_created']);
    const before = lastMs === null ? cursor.before : markAfter(lastMs);
    const inLast = fresh
      .filter((r) => lastMs === null || milli(r['date_created']) === lastMs)
      .map((r) => String(r['id']));
    const next: WalkCursor = {
      before,
      seen: (cursor.before === before ? [...seen, ...inLast] : inLast).slice(-2_000),
    };
    return { rows: fresh, next: last ? null : next };
  };

  // ---------- customers: leads and the people in them ----------

  const LEAD_FIELDS = [
    'id',
    'name',
    'display_name',
    'url',
    'description',
    'status_id',
    'status_label',
    'addresses',
    'date_created',
    'date_updated',
    'created_by',
  ];
  const CONTACT_FIELDS = [
    'id',
    'lead_id',
    'name',
    'title',
    'emails',
    'phones',
    'urls',
    'timezone',
    'date_created',
    'date_updated',
    'created_by',
  ];

  /** A custom value, from whichever spelling the answer used (`custom.cf_…` or a `custom` object). */
  const customValue = (row: Row, id: string): unknown =>
    row[`custom.${id}`] ?? (row['custom'] as Row | undefined)?.[id];

  /**
   * The custom values on a record, by Close's field id, ready for the customer: a person's id as their name,
   * the fields with nowhere to go set aside, and every empty value left out.
   */
  const valuesOf = (
    row: Row,
    fields: readonly CloseField[],
    users: ReadonlyMap<string, string>,
  ): { kept: Row; left: Row } => {
    const kept: Row = {};
    const left: Row = {};
    for (const f of fields) {
      let v = customValue(row, f.id);
      if (v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0))
        continue;
      if (FIELD_TYPES_LEFT.includes(f.type) || !FIELD_TYPES[f.type]) {
        left[f.name] = v;
        continue;
      }
      if (f.type === 'user')
        v = Array.isArray(v)
          ? v.map((x) => users.get(String(x)) ?? String(x)).join(', ')
          : (users.get(String(v)) ?? String(v));
      kept[f.id] = v;
    }
    return { kept, left };
  };

  /**
   * One page of customers: a page of leads, and every person on them. A lead with nobody on it is one record
   * under the lead's own id. Each record carries what it needs of its lead, because it is staged and may be
   * imported later on its own (when only the deals were ticked, a customer comes when a deal needs them).
   */
  const customerPage = async (
    token: string,
    options: ListOptions,
    leadFilter: readonly unknown[],
  ): Promise<{ records: Row[]; next: WalkCursor | null }> => {
    const [leadFields, contactFields, users] = await Promise.all([
      fieldsOn(token, 'lead'),
      fieldsOn(token, 'contact'),
      usersOf(token),
    ]);
    const cursor = (options.cursor ?? {}) as WalkCursor;
    const { rows: leads, next } = await walkSearch(
      token,
      'lead',
      leadFilter,
      [...LEAD_FIELDS, ...leadFields.map((f) => `custom.${f.id}`)],
      cursor,
      Math.min(options.limit ?? PAGE_MAX, PAGE_MAX),
    );
    const leadIds = leads.map((l) => asString(l['id'])).filter((x): x is string => !!x);
    const people = new Map<string, Row[]>();
    if (leadIds.length > 0) {
      const request: Row = {
        query: {
          type: 'and',
          queries: [
            objectQuery('contact'),
            {
              type: 'field_condition',
              field: { type: 'regular_field', object_type: 'contact', field_name: 'lead_id' },
              condition: { type: 'reference', reference_type: 'lead', object_ids: leadIds },
            },
          ],
        },
        // Oldest first, so the first person on a lead is the one Close lists first.
        sort: [
          {
            direction: 'asc',
            field: { type: 'regular_field', object_type: 'contact', field_name: 'date_created' },
          },
        ],
        _limit: SEARCH_PAGE_MAX,
        _fields: { contact: [...CONTACT_FIELDS, ...contactFields.map((f) => `custom.${f.id}`)] },
      };
      let searchCursor: string | null = null;
      for (let turn = 0; turn < 100; turn++) {
        const body = await search(
          token,
          searchCursor ? { ...request, cursor: searchCursor } : request,
        );
        for (const c of asRows(body.data)) {
          const lead = asString(c['lead_id']);
          if (!lead) continue;
          people.set(lead, [...(people.get(lead) ?? []), c]);
        }
        searchCursor = asString(body.cursor);
        if (!searchCursor) break;
      }
    }

    const records: Row[] = [];
    for (const lead of leads) {
      const leadId = asString(lead['id']);
      if (!leadId) continue;
      const leadValues = valuesOf(lead, leadFields, users);
      const summary: Row = {
        id: leadId,
        name: asString(lead['name']),
        display_name: asString(lead['display_name']),
        url: asString(lead['url']),
        description: asString(lead['description']),
        status_id: asString(lead['status_id']),
        status_label: asString(lead['status_label']),
        addresses: asRows(lead['addresses']),
        date_created: lead['date_created'] ?? null,
      };
      const onLead = people.get(leadId) ?? [];
      if (onLead.length === 0) {
        records.push({
          id: leadId,
          lead_id: leadId,
          name: null,
          synthetic: true,
          date_created: lead['date_created'] ?? null,
          date_updated: lead['date_updated'] ?? null,
          custom: leadValues.kept,
          custom_left: leadValues.left,
          lead: { ...summary, first: true },
        });
        continue;
      }
      onLead.forEach((person, i) => {
        const own = valuesOf(person, contactFields, users);
        const rest: Row = {};
        for (const [k, v] of Object.entries(person)) if (!k.startsWith('custom')) rest[k] = v;
        records.push({
          ...rest,
          // The person's own value wins over the lead's, for a shared field on both.
          custom: { ...leadValues.kept, ...own.kept },
          custom_left: { ...leadValues.left, ...own.left },
          lead: { ...summary, first: i === 0 },
        });
      });
    }
    return { records, next };
  };

  const customerRecord = (row: Row, objectType: 'contact' | 'conversation'): SourceRecord => ({
    objectType,
    objectId: String(row['id']),
    parentObjectId: asString(row['lead_id']),
    sourceCreatedAt: closeDate(row['date_created']),
    sourceUpdatedAt: closeDate(row['date_updated']),
    payload: row,
  });

  const FILE_FIELDS = [
    'id',
    'lead_id',
    'name',
    'content_type',
    'size',
    'download_url',
    'last_object_type',
    'last_object_id',
    'is_pinned',
    'date_created',
    'date_updated',
  ];

  /** Leads that ever had a call, an email, a text or a WhatsApp message: the ones whose people get a thread. */
  const TALKED = [
    {
      type: 'field_condition',
      field: { type: 'regular_field', object_type: 'lead', field_name: 'last_communication_date' },
      condition: { type: 'exists' },
    },
  ];

  // ---------- activities ----------

  /** Where one activity belongs: its contact, or the lead's first one when Close did not say. */
  const belongsTo = async (token: string, row: Row): Promise<string | null> => {
    const contact = asString(row['contact_id']);
    if (contact) return contact;
    const lead = asString(row['lead_id']);
    return lead ? firstContactOf(token, lead) : null;
  };

  const activityRecord = (
    row: Row,
    objectType: string,
    parentObjectId: string | null,
  ): SourceRecord => ({
    objectType,
    objectId: String(row['id']),
    parentObjectId,
    sourceCreatedAt: closeDate(row['activity_at'] ?? row['date_created']),
    sourceUpdatedAt: closeDate(row['date_updated']),
    payload: row,
  });

  /** A list read from several of Close's endpoints one after the other, each walked to its end. */
  const phased = async (
    token: string,
    options: ListOptions,
    phases: readonly {
      readonly name: string;
      readonly path: string;
      readonly params?: Readonly<Record<string, string>>;
      readonly objectType: string;
    }[],
  ): Promise<SourcePage> => {
    const cursor = (options.cursor ?? {}) as WalkCursor;
    const at = Math.max(
      0,
      phases.findIndex((p) => p.name === (cursor.phase ?? phases[0]!.name)),
    );
    const phase = phases[at]!;
    const { rows, next } = await walkList(
      token,
      phase.path,
      phase.params ?? {},
      cursor.phase === phase.name ? cursor : {},
      Math.min(options.limit ?? PAGE_MAX, PAGE_MAX),
    );
    const records: SourceRecord[] = [];
    for (const row of rows) {
      if (!asString(row['id'])) continue;
      // A text or a call to a number that matches nobody in Close has no lead, and nobody here to belong to.
      if (!asString(row['lead_id'])) continue;
      records.push(activityRecord(row, phase.objectType, await belongsTo(token, row)));
    }
    const following = phases[at + 1];
    const cursorNext: WalkCursor | null = next
      ? { ...next, phase: phase.name }
      : following
        ? { phase: following.name }
        : null;
    return {
      records,
      cursor: cursorNext as Record<string, unknown> | null,
      done: cursorNext === null,
    };
  };

  // ---------- the scan ----------

  interface Probe {
    readonly count: number;
    readonly quality: CountQuality;
  }

  /** The fields that come across, each once: a customer's (lead and contact fields), then a deal's. */
  const importableFields = async (
    token: string,
  ): Promise<{ readonly id: string; readonly field: CloseField }[]> => {
    const [lead, contact, deal] = await Promise.all([
      fieldsOn(token, 'lead'),
      fieldsOn(token, 'contact'),
      fieldsOn(token, 'opportunity'),
    ]);
    const byId = new Map<string, CloseField>();
    // A shared field on both leads and contacts is one field here, on the customer.
    for (const f of [...contact, ...lead])
      if (FIELD_TYPES[f.type] && !byId.has(f.id)) byId.set(f.id, f);
    for (const f of deal)
      if (FIELD_TYPES[f.type] && !byId.has(dealFieldId(f.id))) byId.set(dealFieldId(f.id), f);
    return [...byId].map(([id, field]) => ({ id, field }));
  };

  const probe = async (token: string, category: string): Promise<Probe> => {
    switch (category) {
      case 'users':
        return { count: (await everyPage(token, '/user/', 20)).length, quality: 'complete' };
      case 'custom_fields':
        return { count: (await importableFields(token)).length, quality: 'complete' };
      case 'tags': {
        const body = await call<{ data?: unknown }>(token, '/status/lead/');
        return { count: asRows(body.data).length, quality: 'complete' };
      }
      case 'pipelines': {
        const body = await call<{ data?: unknown }>(token, '/pipeline/');
        return { count: asRows(body.data).length, quality: 'complete' };
      }
      case 'contacts': {
        const people = await countOf(token, 'contact');
        try {
          const empty = await countOf(token, 'lead', [
            {
              type: 'field_condition',
              field: { type: 'regular_field', object_type: 'lead', field_name: 'num_contacts' },
              condition: { type: 'number_range', lte: 0 },
            },
          ]);
          return { count: people + empty, quality: 'complete' };
        } catch {
          return { count: people, quality: 'estimated' };
        }
      }
      case 'conversations':
        return {
          count: await countOf(token, 'contact', [
            {
              type: 'has_related',
              this_object_type: 'contact',
              related_object_type: 'lead',
              related_query: TALKED[0],
            },
          ]),
          quality: 'estimated',
        };
      case 'opportunities':
        return { count: await countOf(token, 'opportunity'), quality: 'complete' };
      case 'tasks':
        return {
          count: (await countOf(token, 'task.lead')) + (await countOf(token, 'activity.note')),
          quality: 'complete',
        };
      case 'templates': {
        const emails = await everyPage(token, '/email_template/', 20);
        const texts = await everyPage(token, '/sms_template/', 20).catch(() => []);
        return { count: emails.length + texts.length, quality: 'complete' };
      }
      case 'messages':
        // Drafts and anything still waiting to go are counted by Close and left out by us, so this is "about".
        return {
          count:
            (await countOf(token, 'activity.sms')) +
            (await countOf(token, 'activity.email')) +
            (await countOf(token, 'activity.whatsapp_message').catch(() => 0)),
          quality: 'estimated',
        };
      case 'calls':
        return { count: await countOf(token, 'activity.call'), quality: 'complete' };
      case 'files':
        // Close counts a text's or an email's attachments among a lead's files too; those come with their
        // messages instead, so this is "about".
        return { count: await countOf(token, 'lead_file'), quality: 'estimated' };
      default:
        return { count: 0, quality: 'unknown' };
    }
  };

  const support = (
    category: string,
    capability: MigrationCapability,
    quality: CountQuality,
    limitations?: readonly string[],
  ): CategorySupport => ({
    category,
    capability,
    requiredScopes: [],
    missingScopes: [],
    countQuality: quality,
    incremental: false,
    webhooks: false,
    stableIds: true,
    timestamps: { created: true, updated: true, deleted: false },
    // Recordings and attachments sit behind Close's own sign-in, and each request is sent on to a link that
    // works for a short while. Asking again gives a new one, so nothing has to hurry.
    mediaUrlTtlSeconds: null,
    limitations,
  });

  return {
    system: SYSTEM,
    adapterVersion: CLOSE_ADAPTER_VERSION,
    requestedScopes: [],

    authorizeUrl() {
      throw new CloseError(
        'Close connects with an API key here, not a sign-in.',
        400,
        'not_supported',
      );
    },

    async exchangeCode() {
      throw new CloseError(
        'Close connects with an API key here, not a sign-in.',
        400,
        'not_supported',
      );
    },

    /**
     * An API key, made in Close under Settings → Developer → API Keys. No account id is needed: a key belongs
     * to one organization, and Close says which when asked who it is. Nothing is stored until Close has
     * answered with it.
     */
    async connectWithToken({ token, accountId }) {
      const secret = token.trim();
      if (!secret)
        throw new CloseError(
          'Paste the API key from Close: Settings → Developer → API Keys.',
          400,
          'token_missing',
        );
      if (/\s/.test(secret))
        throw new CloseError(
          'That looks like more than one value. Paste just the API key.',
          400,
          'token_malformed',
        );
      let me: Row;
      try {
        me = await call<Row>(secret, '/me/', { timeoutMs: 15_000 });
      } catch (e) {
        if (isSourceRateLimit(e))
          throw new CloseError(
            'Close is busy and asked us to wait. Try again in a minute.',
            429,
            'rate_limited',
          );
        const err = e as CloseError;
        if (err.code === 'unauthorized')
          throw new CloseError(
            'Close didn’t accept that API key. Copy it again from Settings → Developer → API Keys in Close, or make a new one there.',
            401,
            'token_rejected',
          );
        if (err.code === 'inactive_api_key')
          throw new CloseError(
            'That API key has been turned off in Close. Make a new one under Settings → Developer → API Keys and paste it here.',
            403,
            'token_rejected',
          );
        if (err.code === 'forbidden' || err.code === 'insufficient_scope')
          throw new CloseError(
            'Close wouldn’t let that API key read your account. Make a key with read access under Settings → Developer → API Keys and paste it here.',
            403,
            'token_rejected',
          );
        throw e;
      }
      const orgs = asRows(me['organizations']);
      const memberOf = asRows(me['memberships'])
        .map((m) => asString(m['organization_id']))
        .filter((x): x is string => !!x);
      const wanted = accountId?.trim();
      const org =
        (wanted ? orgs.find((o) => asString(o['id']) === wanted) : undefined) ??
        orgs.find((o) => memberOf.includes(String(o['id']))) ??
        orgs[0];
      const orgId = asString(org?.['id']) ?? memberOf[0] ?? null;
      if (!orgId)
        throw new CloseError(
          'Close answered, but didn’t say which organization that API key belongs to. Make the key while signed in to the organization you’re moving, then paste it again.',
          400,
          'token_rejected',
        );
      return {
        id: '',
        system: SYSTEM,
        installKind: 'location',
        authKind: 'private_token',
        externalAccountId: orgId,
        displayName: asString(org?.['name']),
        // A key never says what it may read. Empty is the honest answer, and the scan asks.
        scopes: [],
        accessToken: secret,
        refreshToken: null,
        expiresAt: null,
      } satisfies SourceConnection;
    },

    async refresh() {
      throw new CloseError(
        'A Close API key doesn’t expire. If it has stopped working, make a new one in Close under Settings → Developer → API Keys and connect it again.',
        400,
        'reauth_required',
      );
    },

    async discoverScopes(connection) {
      const id = connection.externalAccountId ?? '';
      try {
        const me = await call<Row>(connection.accessToken, '/me/');
        const org = asRows(me['organizations']).find((o) => asString(o['id']) === id);
        return [
          {
            externalScopeId: id,
            name: asString(org?.['name']) ?? connection.displayName ?? 'Your Close account',
            // Close keeps no time zone on the organization; the person whose key this is had one.
            timezone: asString(me['last_used_timezone']),
          },
        ];
      } catch {
        return [{ externalScopeId: id, name: connection.displayName ?? 'Your Close account' }];
      }
    },

    async inspectCapabilities() {
      const categories: CategorySupport[] = READS.map((category) =>
        support(
          category,
          releaseCapability(migrationCategory(category)?.release ?? 'next'),
          'unknown',
        ),
      );
      for (const [category, { note }] of Object.entries(COUNTED_ONLY))
        categories.push(support(category, 'not_in_release', 'unknown', [note]));
      return {
        system: SYSTEM,
        adapterVersion: CLOSE_ADAPTER_VERSION,
        categories,
        // Close allows a key about a third of its organization's limit; this keeps well under it.
        rateLimit: { requestsPerSecond: 5, burst: 20, dailyCap: null },
      };
    },

    async *scan(connection, scope) {
      const token = scope.accessToken ?? connection.accessToken;
      for (const category of READS) {
        const cat = migrationCategory(category);
        if (!cat) continue;
        let count = 0;
        let quality: CountQuality = 'unknown';
        let capability: MigrationCapability = releaseCapability(cat.release);
        const findings: SourceFinding[] = [];
        try {
          const p = await probe(token, category);
          count = p.count;
          quality = p.quality;
        } catch (e) {
          const err = e as CloseError;
          if (
            err.code === 'forbidden' ||
            err.code === 'insufficient_scope' ||
            err.code === 'unauthorized'
          ) {
            capability = 'not_available';
            quality = 'permission_limited';
            findings.push({
              code: 'access.scope_missing',
              capability: 'not_available',
              severity: 'action',
              summary: `Close wouldn’t let this API key read ${cat.label.toLowerCase()}.`,
              whatImports: 'Nothing from this category.',
              whatChanges:
                'The count is unknown, not zero: we asked and were refused, so we won’t pretend there’s nothing there.',
              recommendedAction:
                'In Close, make an API key with read access under Settings → Developer → API Keys, connect it here, then start the move again.',
              detail: { status: err.status ?? null },
            });
          } else {
            const ourFault = err.status === 400 || err.status === 422;
            findings.push({
              code: ourFault ? 'close.request_refused' : 'close.scan_failed',
              capability,
              severity: 'review',
              summary: ourFault
                ? `Close refused the way we asked for ${cat.label.toLowerCase()}.`
                : `We couldn’t count ${cat.label.toLowerCase()} this time.`,
              whatChanges: ourFault
                ? 'The count is unknown, not zero. Nothing is wrong with your account: the question we asked was wrong.'
                : 'Scanning again usually settles it.',
              recommendedAction: ourFault
                ? 'Tell us — this one is ours to fix, and the scan is safe to leave as it is meanwhile.'
                : null,
              detail: { message: (e as Error).message.slice(0, 200), status: err.status ?? null },
            });
          }
        }
        yield {
          category,
          count,
          countQuality: quality,
          capability,
          notes: cat.release === 'ready' ? null : (cat.releaseNote ?? null),
          findings,
        } satisfies InventoryResult;
      }
      for (const [category, { objectType, note }] of Object.entries(COUNTED_ONLY)) {
        let count = 0;
        let quality: CountQuality = 'unknown';
        try {
          count = await countOf(token, objectType);
          quality = 'complete';
        } catch {
          quality = 'unknown';
        }
        yield {
          category,
          count,
          countQuality: quality,
          capability: 'not_in_release',
          notes: note,
          findings: [],
        } satisfies InventoryResult;
      }
    },

    async list(connection, scope, category, options) {
      const token = scope.accessToken ?? connection.accessToken;
      const limit = Math.min(options.limit ?? PAGE_MAX, PAGE_MAX);
      switch (category) {
        case 'users': {
          const skip = Number((options.cursor as { skip?: number } | null)?.skip ?? 0);
          const body = await call<{ data?: unknown; has_more?: boolean }>(
            token,
            `/user/?_limit=${limit}&_skip=${skip}`,
          );
          const rows = asRows(body.data);
          const more = body.has_more === true && rows.length > 0;
          return {
            records: rows
              .filter((u) => asString(u['id']))
              .map((u) => ({
                objectType: 'user',
                objectId: String(u['id']),
                sourceCreatedAt: closeDate(u['date_created']),
                sourceUpdatedAt: closeDate(u['date_updated']),
                payload: u,
              })),
            cursor: more ? { skip: skip + rows.length } : null,
            done: !more,
          };
        }
        case 'custom_fields': {
          const fields = await importableFields(token);
          return {
            records: fields.map(({ id, field }, i) => ({
              objectType: 'custom_field',
              objectId: id,
              payload: {
                ...field,
                position: i,
                // What the engine files each value under, and the shape it holds (the mapping context reads both).
                fieldKey: field.name,
                dataType: fieldTypeHere(field.type, field.multiple),
                appliesTo: field.on === 'opportunity' ? 'lead' : 'contact',
              },
            })),
            cursor: null,
            done: true,
          };
        }
        case 'tags': {
          const body = await call<{ data?: unknown }>(token, '/status/lead/');
          return {
            records: asRows(body.data)
              .filter((s) => asString(s['id']) && asString(s['label']))
              .map((s) => ({ objectType: 'lead_status', objectId: String(s['id']), payload: s })),
            cursor: null,
            done: true,
          };
        }
        case 'pipelines': {
          const body = await call<{ data?: unknown }>(token, '/pipeline/');
          return {
            records: asRows(body.data)
              .filter((p) => asString(p['id']))
              .map((p, i) => ({
                objectType: 'pipeline',
                objectId: String(p['id']),
                sourceCreatedAt: closeDate(p['date_created']),
                sourceUpdatedAt: closeDate(p['date_updated']),
                payload: { ...p, position: i },
              })),
            cursor: null,
            done: true,
          };
        }
        case 'contacts': {
          const { records, next } = await customerPage(token, options, []);
          return {
            records: records.map((r) => customerRecord(r, 'contact')),
            cursor: next as Record<string, unknown> | null,
            done: next === null,
          };
        }
        case 'conversations': {
          const { records, next } = await customerPage(token, options, TALKED);
          return {
            records: records.map((r) => customerRecord(r, 'conversation')),
            cursor: next as Record<string, unknown> | null,
            done: next === null,
          };
        }
        case 'opportunities': {
          const cursor = (options.cursor ?? {}) as WalkCursor;
          const { rows, next } = await walkList(
            token,
            '/opportunity/',
            { _order_by: '-date_created' },
            cursor,
            limit,
          );
          const [pipelines, fields, users] = await Promise.all([
            rows.some((r) => !asString(r['pipeline_id']))
              ? pipelineOfStatus(token)
              : new Map<string, string>(),
            rows.length ? fieldsOn(token, 'opportunity') : [],
            rows.length ? usersOf(token) : new Map<string, string>(),
          ]);
          const records: SourceRecord[] = [];
          for (const row of rows) {
            if (!asString(row['id']) || !asString(row['lead_id'])) continue;
            const status = asString(row['status_id']);
            const values = valuesOf(row, fields, users);
            const rest: Row = {};
            for (const [k, v] of Object.entries(row)) if (!k.startsWith('custom')) rest[k] = v;
            const payload: Row = {
              ...rest,
              custom: values.kept,
              custom_left: values.left,
              pipeline_id:
                asString(row['pipeline_id']) ?? (status ? (pipelines.get(status) ?? null) : null),
              customer_id: await belongsTo(token, row),
            };
            records.push({
              objectType: 'opportunity',
              objectId: String(row['id']),
              parentObjectId: asString(row['lead_id']),
              sourceCreatedAt: closeDate(row['date_created']),
              sourceUpdatedAt: closeDate(row['date_updated']),
              payload,
            });
          }
          return {
            records,
            cursor: next as Record<string, unknown> | null,
            done: next === null,
          };
        }
        case 'tasks':
          // Lead tasks are the to-dos people wrote. Close's other kinds (a missed call, an email to answer) are
          // its own reminders about activity that comes across anyway, and are not brought.
          return phased(token, options, [
            {
              name: 'tasks',
              path: '/task/',
              params: { _type: 'lead', _order_by: '-date_created' },
              objectType: 'task',
            },
            { name: 'notes', path: '/activity/note/', objectType: 'note' },
          ]);
        case 'messages':
          return phased(token, options, [
            { name: 'sms', path: '/activity/sms/', objectType: 'message' },
            { name: 'email', path: '/activity/email/', objectType: 'message' },
            { name: 'whatsapp', path: '/activity/whatsapp_message/', objectType: 'message' },
          ]);
        case 'calls':
          return phased(token, options, [
            { name: 'calls', path: '/activity/call/', objectType: 'call' },
          ]);
        case 'files': {
          const { rows, next } = await walkSearch(
            token,
            'lead_file',
            [],
            FILE_FIELDS,
            (options.cursor ?? {}) as WalkCursor,
            limit,
          );
          const records: SourceRecord[] = [];
          for (const row of rows) {
            const lead = asString(row['lead_id']);
            if (!asString(row['id']) || !lead || !asString(row['download_url'])) continue;
            // A file last sent on a text, an email or a WhatsApp message comes with that message, as a photo on
            // a text does, so it is not brought twice.
            if (CAME_WITH_MESSAGE.includes(asString(row['last_object_type']) ?? '')) continue;
            records.push({
              objectType: 'lead_file',
              objectId: String(row['id']),
              // On the lead's first person, like a note on the lead.
              parentObjectId: await firstContactOf(token, lead),
              sourceCreatedAt: closeDate(row['date_created']),
              sourceUpdatedAt: closeDate(row['date_updated']),
              payload: row,
            });
          }
          return {
            records,
            cursor: next as Record<string, unknown> | null,
            done: next === null,
          };
        }
        case 'templates': {
          const cursor = (options.cursor ?? {}) as { phase?: string; skip?: number };
          const phase = cursor.phase === 'sms' ? 'sms' : 'email';
          const skip = Number(cursor.skip ?? 0);
          const path = phase === 'email' ? '/email_template/' : '/sms_template/';
          let rows: Row[] = [];
          let more = false;
          try {
            const body = await call<{ data?: unknown; has_more?: boolean }>(
              token,
              `${path}?_limit=${limit}&_skip=${skip}`,
            );
            rows = asRows(body.data);
            more = body.has_more === true && rows.length > 0;
          } catch (e) {
            // A key that may read email templates and not text ones still brings the email ones.
            if (phase === 'email') throw e;
          }
          const next = more
            ? { phase, skip: skip + rows.length }
            : phase === 'email'
              ? { phase: 'sms', skip: 0 }
              : null;
          return {
            records: rows
              .filter((t) => asString(t['id']))
              .map((t) => ({
                objectType: phase === 'email' ? 'email_template' : 'sms_template',
                objectId: String(t['id']),
                sourceCreatedAt: closeDate(t['date_created']),
                sourceUpdatedAt: closeDate(t['date_updated']),
                payload: t,
              })),
            cursor: next,
            done: next === null,
          };
        }
        default:
          return { records: [], cursor: null, done: true };
      }
    },

    async getById(connection, scope, objectType, objectId) {
      if (objectType !== 'contact') return null;
      const token = scope.accessToken ?? connection.accessToken;
      try {
        const [leadFields, contactFields, users] = await Promise.all([
          fieldsOn(token, 'lead'),
          fieldsOn(token, 'contact'),
          usersOf(token),
        ]);
        const person = objectId.startsWith('lead_')
          ? null
          : await call<Row>(token, `/contact/${encodeURIComponent(objectId)}/`);
        const leadId = person ? asString(person['lead_id']) : objectId;
        if (!leadId) return null;
        const lead = await call<Row>(token, `/lead/${encodeURIComponent(leadId)}/`);
        const leadValues = valuesOf(lead, leadFields, users);
        const own = person ? valuesOf(person, contactFields, users) : { kept: {}, left: {} };
        const firstId = asString(asRows(lead['contacts'])[0]?.['id']);
        const rest: Row = {};
        if (person)
          for (const [k, v] of Object.entries(person)) if (!k.startsWith('custom')) rest[k] = v;
        const payload: Row = {
          ...(person
            ? rest
            : {
                id: leadId,
                lead_id: leadId,
                name: null,
                synthetic: true,
                date_created: lead['date_created'] ?? null,
                date_updated: lead['date_updated'] ?? null,
              }),
          custom: { ...leadValues.kept, ...own.kept },
          custom_left: { ...leadValues.left, ...own.left },
          lead: {
            id: leadId,
            name: asString(lead['name']),
            display_name: asString(lead['display_name']),
            url: asString(lead['url']),
            description: asString(lead['description']),
            status_id: asString(lead['status_id']),
            status_label: asString(lead['status_label']),
            addresses: asRows(lead['addresses']),
            date_created: lead['date_created'] ?? null,
            first: !person || !firstId || firstId === objectId,
          },
        };
        return customerRecord(payload, 'contact');
      } catch (e) {
        if ((e as CloseError).code === 'not_found') return null;
        throw e;
      }
    },

    /**
     * Close keeps recordings, voicemails and attachments behind its own sign-in, and each such link answers
     * with a short-lived link somewhere else. The key goes to Close and to nowhere it sends us on to.
     */
    mediaAuth(connection, scope, locator): Readonly<Record<string, string>> {
      let host: string;
      try {
        host = new URL(locator).hostname.toLowerCase();
      } catch {
        return {};
      }
      if (!CLOSE_HOSTS.has(host)) return {};
      const token = scope.accessToken ?? connection.accessToken;
      return { authorization: `Basic ${Buffer.from(`${token}:`).toString('base64')}` };
    },

    normalize(record, context) {
      switch (record.objectType) {
        case 'user':
          return [userEnvelope(record, context)];
        case 'custom_field':
          return [customFieldEnvelope(record, context)];
        case 'lead_status':
          return [tagEnvelope(record, context)];
        case 'pipeline':
          return [pipelineEnvelope(record, context)];
        case 'contact':
          return contactEnvelopes(record, context);
        case 'conversation':
          return [conversationEnvelope(record, context)];
        case 'opportunity':
          return opportunityEnvelopes(record, context);
        case 'task':
          return [taskEnvelope(record, context)];
        case 'note':
          return noteEnvelopes(record, context);
        case 'message':
          return messageEnvelopes(record, context);
        case 'call':
          return callEnvelopes(record, context);
        case 'email_template':
        case 'sms_template':
          return [templateEnvelope(record, context)];
        case 'lead_file':
          return fileEnvelopes(record, context);
        default:
          return [];
      }
    },
  };
}

// ---------- the mappers ----------
// Each takes Close's payload and gives back HandsFreeOS's shape. What a mapper does not use is kept in
// `extensions.close`, so a field we read wrongly is visible in the staged record rather than lost.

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
  /** For a second record made from the same one (a call's note): its own type, so it has its own mapping. */
  objectType: string = record.objectType,
): CanonicalEnvelope => ({
  canonicalType,
  canonicalSchemaVersion: CANONICAL_SCHEMA_VERSION,
  category,
  source: {
    system: SYSTEM,
    adapterVersion: CLOSE_ADAPTER_VERSION,
    installationId: context.installationId,
    locationId: context.locationId,
    objectType,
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
  extensions: Object.keys(extensions).length ? { close: extensions } : {},
  warnings,
});

/** Fields a mapper has used; whatever is left is kept rather than dropped. */
const leftovers = (payload: Record<string, unknown>, used: readonly string[]) => {
  const rest: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(payload)) {
    if (used.includes(k)) continue;
    if (v === null || v === undefined || v === '') continue;
    if (Array.isArray(v) && v.length === 0) continue;
    rest[k] = v;
  }
  return rest;
};

const customerRef = (objectId: string | null | undefined, required = true) =>
  objectId
    ? [
        {
          category: 'contacts',
          objectType: 'contact',
          objectId,
          role: 'contact',
          required,
        },
      ]
    : [];

const userRef = (objectId: string | null | undefined, role = 'owner') =>
  objectId ? [{ category: 'users', objectType: 'user', objectId, role, required: false }] : [];

function userEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  return envelopeOf(
    record,
    context,
    'user_identity',
    'users',
    {
      firstName: asString(p['first_name']),
      lastName: asString(p['last_name']),
      email: asString(p['email']),
      phone: asString(p['phone']),
      roleName: null,
      active: true,
    },
    leftovers(p, ['id', 'first_name', 'last_name', 'email', 'phone', 'image', 'organizations']),
    [],
  );
}

function customFieldEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const closeType = asString(p['type']) ?? 'text';
  const type = fieldTypeHere(closeType, p['multiple'] === true);
  const name = asString(p['name']) ?? 'Unnamed field';
  const warnings: Warning[] =
    closeType === 'user'
      ? [
          {
            code: 'mapping.user_field_as_text',
            field: 'type',
            message: `“${name}” named a person in Close. It comes across as their name, as text.`,
          },
        ]
      : [];
  return envelopeOf(
    record,
    context,
    'custom_field',
    'custom_fields',
    {
      name,
      // Its name, because that is the key the values on each record are filed under (the staged `fieldKey`).
      // Two fields of one name on a lead and a contact are one field here.
      key: asString(p['fieldKey']) ?? name,
      type,
      options: type === 'choice' || type === 'multi_choice' ? (p['choices'] as string[]) : [],
      required: false,
      position: Math.min(10_000, Math.max(0, Number(p['position'] ?? 0) || 0)),
      // A customer's fields (Close's lead and contact fields), or a deal's, which are fields on leads here.
      appliesTo: asString(p['appliesTo']) === 'lead' ? 'lead' : 'contact',
    },
    leftovers(p, [
      'id',
      'name',
      'type',
      'multiple',
      'choices',
      'position',
      'fieldKey',
      'dataType',
      'appliesTo',
    ]),
    warnings,
  );
}

/** Close's badge colours, as a colour a tag here can carry. */
const STATUS_COLORS: Readonly<Record<string, string>> = {
  blue: '#3b82f6',
  gray: '#6b7280',
  green: '#22c55e',
  magenta: '#d946ef',
  orange: '#f97316',
  purple: '#8b5cf6',
  teal: '#14b8a6',
  yellow: '#eab308',
};

function tagEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  return envelopeOf(
    record,
    context,
    'tag',
    'tags',
    {
      name: (asString(p['label']) ?? 'Lead status').slice(0, 60),
      color: STATUS_COLORS[asString(p['color']) ?? ''] ?? null,
    },
    leftovers(p, ['id', 'label', 'color', 'organization_id']),
    [],
  );
}

function pipelineEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const stages = asRows(p['statuses'])
    .map((s, i) => {
      const type = asString(s['type']);
      return {
        name: (asString(s['label']) ?? `Stage ${i + 1}`).slice(0, 60),
        // Close says what each stage means, so nothing is guessed from its name.
        kind:
          type === 'won'
            ? ('won' as const)
            : type === 'lost'
              ? ('lost' as const)
              : ('open' as const),
        position: i,
        sourceId: asString(s['id']),
      };
    })
    .slice(0, 100);
  return envelopeOf(
    record,
    context,
    'pipeline',
    'pipelines',
    {
      name: (asString(p['name']) ?? 'Pipeline').slice(0, 80),
      position: Math.min(1000, Number(p['position'] ?? 0) || 0),
      stages,
    },
    leftovers(p, ['id', 'name', 'statuses', 'position', 'organization_id']),
    [],
  );
}

const CONTACT_USED = [
  'id',
  'lead_id',
  'name',
  'title',
  'emails',
  'phones',
  'urls',
  'timezone',
  'date_created',
  'date_updated',
  'custom',
  'custom_left',
  'lead',
  'synthetic',
  'display_name',
  'organization_id',
];

/**
 * A customer, and a note beside them when there is something typed about them that has no field here: their
 * job title, and (on the lead's first person only, so it is said once) the lead's description.
 */
function contactEnvelopes(record: SourceRecord, context: MappingContext): CanonicalEnvelope[] {
  const p = record.payload;
  const lead = (p['lead'] ?? {}) as Row;
  const synthetic = p['synthetic'] === true;
  const leadName = asString(lead['name']);
  const own = synthetic ? null : asString(p['name']);
  const warnings: Warning[] = [];

  const emails = asRows(p['emails']);
  const phones = asRows(p['phones']);
  const endpoints: {
    kind: 'phone' | 'email';
    value: string;
    primary: boolean;
    label: string | null;
  }[] = [];
  emails.forEach((e, i) => {
    const value = asString(e['email']);
    if (value)
      endpoints.push({ kind: 'email', value, primary: i === 0, label: asString(e['type']) });
  });
  phones.forEach((ph, i) => {
    const value = asString(ph['phone']);
    if (value)
      endpoints.push({ kind: 'phone', value, primary: i === 0, label: asString(ph['type']) });
  });
  const email = endpoints.find((e) => e.kind === 'email')?.value ?? null;
  const phone = endpoints.find((e) => e.kind === 'phone')?.value ?? null;

  /**
   * The lead's name is their company when it is a company: set, and not just the person's own name again (a
   * lead in Close is often a household named for the one person in it). A lead with nobody in it is named for
   * itself, as the customer and as their company.
   */
  const companyName =
    leadName && (!own || leadName.toLowerCase() !== own.toLowerCase())
      ? leadName.slice(0, 200)
      : null;
  const fullName = own ?? (synthetic ? (asString(lead['display_name']) ?? leadName) : null);

  // Email addresses that unsubscribed from bulk email in Close: no marketing email here either.
  const unsubscribed = emails.some((e) => e['is_unsubscribed'] === true);
  const consent = [
    {
      channel: 'email' as const,
      state: unsubscribed ? ('opted_out' as const) : ('unknown' as const),
    },
  ];

  const customFields: Record<string, unknown> = {};
  for (const [id, value] of Object.entries((p['custom'] ?? {}) as Row)) {
    const known = context.customFields.get(id);
    if (!known) {
      // Said once for the move, the way the other sources say it: `field` is what findings are grouped by.
      if (!warnings.some((w) => w.code === 'mapping.unknown_custom_field'))
        warnings.push({
          code: 'mapping.unknown_custom_field',
          field: 'customFields',
          message:
            'Customers’ custom info was left out, because Custom fields wasn’t ticked. Tick it on your next move to bring it.',
        });
      continue;
    }
    customFields[known.key] = value;
  }
  if (Object.keys((p['custom_left'] ?? {}) as Row).length > 0)
    warnings.push({
      code: 'mapping.custom_field_no_home',
      field: 'custom_left',
      message:
        'Some Close fields point at things only Close has (another contact, a custom object) or are hidden in Close itself. Their values are kept with the move but not shown on customers.',
    });

  const address = asRows(lead['addresses'])[0];
  const status = asString(lead['status_label']);
  const urls = asRows(p['urls']);
  const relationships: CanonicalEnvelope['relationships'] = [];
  const out: CanonicalEnvelope[] = [
    envelopeOf(
      record,
      context,
      'contact',
      'contacts',
      {
        firstName: null,
        lastName: null,
        // Close keeps one name, as typed. The importer splits it at the first space and no further.
        fullName: fullName?.slice(0, 240) ?? null,
        companyName,
        website: (asString(lead['url']) ?? asString(urls[0]?.['url']))?.slice(0, 400) ?? null,
        email,
        phone,
        endpoints: endpoints.slice(0, 50),
        address: address
          ? {
              line1: asString(address['address_1'])?.slice(0, 200) ?? null,
              line2: asString(address['address_2'])?.slice(0, 200) ?? null,
              city: asString(address['city'])?.slice(0, 120) ?? null,
              state: asString(address['state'])?.slice(0, 120) ?? null,
              postalCode: asString(address['zipcode'])?.slice(0, 40) ?? null,
              country: asString(address['country'])?.slice(0, 2) ?? null,
            }
          : null,
        timezone: asString(p['timezone']),
        source: null,
        // The lead's status, as a tag: the nearest thing here to where a lead stood in Close.
        tags: status ? [status.slice(0, 60)] : [],
        customFields,
        consent,
      },
      {
        ...leftovers(p, CONTACT_USED),
        ...(Object.keys((p['custom_left'] ?? {}) as Row).length
          ? { fieldsWithNoHome: p['custom_left'] }
          : {}),
        ...(asRows(lead['addresses']).length > 1
          ? { otherAddresses: asRows(lead['addresses']).slice(1) }
          : {}),
        leadId: asString(lead['id']),
      },
      warnings,
      relationships,
    ),
  ];

  const title = synthetic ? null : asString(p['title']);
  const about = lead['first'] === true ? asString(lead['description']) : null;
  if (title || about)
    out.push(
      envelopeOf(
        record,
        context,
        'note',
        'tasks',
        {
          body: [title ? `Job title: ${title}` : null, about]
            .filter(Boolean)
            .join('\n\n')
            .slice(0, 10_000),
          occurredAt: (record.sourceCreatedAt ?? new Date()).toISOString(),
        },
        {},
        [],
        customerRef(record.objectId),
        'contact_note',
      ),
    );
  return out;
}

/**
 * One thread per person on a lead that ever talked with the business. Who it is with travels both ways — the
 * number and the address — so the importer can file each text, email and call in the thread for its channel.
 */
function conversationEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const phone = asString(asRows(p['phones'])[0]?.['phone']);
  const email = asString(asRows(p['emails'])[0]?.['email']);
  const channel = phone ? ('sms' as const) : email ? ('email' as const) : ('chat' as const);
  const lead = (p['lead'] ?? {}) as Row;
  return envelopeOf(
    record,
    context,
    'conversation',
    'conversations',
    {
      channel,
      channelName: null,
      counterpart: (
        phone ??
        email ??
        asString(p['name']) ??
        asString(lead['display_name']) ??
        record.objectId
      ).slice(0, 320),
      phone: phone?.slice(0, 40) ?? null,
      email: email?.slice(0, 320) ?? null,
      subject: null,
      // In the inbox, like every other source's history: the importer writes no unread count and no waiting
      // clock, so an old thread sits by its date and asks nobody for anything.
      status: 'open',
      startedAt: record.sourceCreatedAt?.toISOString() ?? null,
      lastMessageAt: null,
    },
    {},
    [],
    customerRef(record.objectId),
  );
}

const OPPORTUNITY_USED = [
  'id',
  'lead_id',
  'lead_name',
  'contact_id',
  'contact_name',
  'customer_id',
  'value',
  'value_period',
  'value_currency',
  'value_formatted',
  'status_id',
  'status_type',
  'status_label',
  'status_display_name',
  'pipeline_id',
  'pipeline_name',
  'user_id',
  'user_name',
  'date_won',
  'date_lost',
  'date_created',
  'date_updated',
  'note',
  'note_html',
  'organization_id',
  'annualized_value',
  'annualized_expected_value',
  'expected_value',
  'custom',
  'custom_left',
];

/** A deal, and its note beside it on the customer when it had one. */
function opportunityEnvelopes(record: SourceRecord, context: MappingContext): CanonicalEnvelope[] {
  const p = record.payload;
  const type = asString(p['status_type']);
  const status =
    type === 'won' ? ('won' as const) : type === 'lost' ? ('lost' as const) : ('open' as const);
  // Close keeps money in whole cents already.
  const value = Number(p['value'] ?? 0);
  const period = asString(p['value_period']);
  const warnings: Warning[] = [];
  if (period === 'monthly' || period === 'annual')
    warnings.push({
      code: 'mapping.repeat_value',
      field: 'value_period',
      message: `Some deals were worth an amount ${period === 'monthly' ? 'each month' : 'each year'} in Close. Each comes across worth that one amount.`,
    });
  // A deal's custom values, filed by the key of a field brought for leads; left out when Custom fields wasn't
  // ticked, the way a customer's are.
  const customFields: Record<string, unknown> = {};
  for (const [id, v] of Object.entries((p['custom'] ?? {}) as Row)) {
    const known = context.customFields.get(dealFieldId(id));
    if (known) customFields[known.key] = v;
    else if (!warnings.some((w) => w.code === 'mapping.unknown_custom_field'))
      warnings.push({
        code: 'mapping.unknown_custom_field',
        field: 'customFields',
        message:
          'Deals’ custom info was left out, because Custom fields wasn’t ticked. Tick it on your next move to bring it.',
      });
  }
  const left = (p['custom_left'] ?? {}) as Row;
  if (Object.keys(left).length > 0)
    warnings.push({
      code: 'mapping.custom_field_no_home',
      field: 'custom_left',
      message:
        'Some Close fields on deals point at things only Close has (a contact, a custom object) or are hidden in Close itself. Their values are kept with the move but not shown on leads.',
    });
  const customer = asString(p['customer_id']);
  const pipeline = asString(p['pipeline_id']);
  const relationships: CanonicalEnvelope['relationships'] = [
    ...customerRef(customer),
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
    ...userRef(asString(p['user_id'])),
  ];
  // `date_won` is the day it was won, or the day it is expected to close while it is still open.
  const wonOn = asString(p['date_won'])?.slice(0, 10) ?? null;
  const out: CanonicalEnvelope[] = [
    envelopeOf(
      record,
      context,
      'lead',
      'opportunities',
      {
        // Close's opportunities have no name of their own; the lead's is what Close shows beside each one.
        title: (asString(p['lead_name']) ?? asString(p['contact_name']) ?? 'Deal').slice(0, 160),
        valueCents: Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0,
        status,
        source: null,
        sourceStageId: asString(p['status_id']),
        expectedCloseOn: status === 'open' ? wonOn : null,
        stageEnteredAt: record.sourceCreatedAt?.toISOString() ?? null,
        closedAt:
          status === 'won'
            ? wonOn
              ? `${wonOn}T12:00:00.000Z`
              : (record.sourceUpdatedAt?.toISOString() ?? null)
            : status === 'lost'
              ? (iso(p['date_lost']) ?? record.sourceUpdatedAt?.toISOString() ?? null)
              : null,
        lostReason: null,
        customFields,
      },
      {
        ...leftovers(p, OPPORTUNITY_USED),
        ...(Object.keys(left).length ? { fieldsWithNoHome: left } : {}),
      },
      warnings,
      relationships,
    ),
  ];
  const note = asString(p['note']);
  if (note && customer)
    out.push(
      envelopeOf(
        record,
        context,
        'note',
        'tasks',
        {
          body: `Deal note: ${note}`.slice(0, 10_000),
          occurredAt: (
            record.sourceUpdatedAt ??
            record.sourceCreatedAt ??
            new Date()
          ).toISOString(),
        },
        {},
        [],
        [...customerRef(customer), ...userRef(asString(p['user_id']))],
        'opportunity_note',
      ),
    );
  return out;
}

function taskEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const text = asString(p['text']) ?? 'Task';
  const dateless = p['is_dateless'] === true;
  return envelopeOf(
    record,
    context,
    'task',
    'tasks',
    {
      title: text.slice(0, 200),
      // A long task keeps every word: the title is its start and the notes are the whole of it.
      notes: text.length > 200 ? text.slice(0, 10_000) : null,
      dueAt: dateless ? null : iso(p['date']),
      // Close doesn't say when a task was ticked off; its last change stands in, and that it is done is what matters.
      doneAt:
        p['is_complete'] === true
          ? (record.sourceUpdatedAt ?? record.sourceCreatedAt ?? new Date()).toISOString()
          : null,
    },
    leftovers(p, [
      'id',
      '_type',
      'text',
      'date',
      'is_dateless',
      'is_complete',
      'assigned_to',
      'assigned_to_name',
      'contact_id',
      'contact_name',
      'lead_id',
      'lead_name',
      'date_created',
      'date_updated',
      'organization_id',
      'view',
      'created_by',
      'created_by_name',
      'updated_by',
      'updated_by_name',
    ]),
    [],
    [...customerRef(record.parentObjectId), ...userRef(asString(p['assigned_to']))],
  );
}

function noteEnvelopes(record: SourceRecord, context: MappingContext): CanonicalEnvelope[] {
  const p = record.payload;
  const title = asString(p['title']);
  const text = asString(p['note']);
  const body = [title, text].filter(Boolean).join('\n\n');
  if (!body) return [];
  return [
    envelopeOf(
      record,
      context,
      'note',
      'tasks',
      {
        body: body.slice(0, 10_000),
        occurredAt: (record.sourceCreatedAt ?? new Date()).toISOString(),
      },
      leftovers(p, [
        'id',
        '_type',
        'title',
        'note',
        'note_html',
        'contact_id',
        'lead_id',
        'user_id',
        'user_name',
        'activity_at',
        'date_created',
        'date_updated',
        'organization_id',
        'created_by',
        'created_by_name',
        'updated_by',
        'updated_by_name',
        'users',
        'note_mentions',
      ]),
      [],
      [
        ...customerRef(record.parentObjectId),
        ...userRef(asString(p['user_id']) ?? asString(p['created_by'])),
      ],
    ),
  ];
}

/** Close's states for a text or an email, as HandsFreeOS keeps them. Drafts and the outbox are not history. */
const MESSAGE_STATUS: Readonly<Record<string, 'received' | 'delivered' | 'failed'>> = {
  inbox: 'received',
  sent: 'delivered',
  error: 'failed',
};
const NOT_SENT: readonly string[] = ['draft', 'scheduled', 'outbox'];

const conversationRef = (record: SourceRecord) => [
  {
    category: 'conversations',
    objectType: 'conversation',
    objectId: record.parentObjectId ?? '',
    role: 'conversation',
    required: true,
  },
];

const MESSAGE_USED = [
  'id',
  '_type',
  'direction',
  'status',
  'text',
  'subject',
  'body_text',
  'body_html',
  'sender',
  'to',
  'cc',
  'attachments',
  'local_phone',
  'remote_phone',
  'date_sent',
  'activity_at',
  'date_created',
  'date_updated',
  'contact_id',
  'lead_id',
  'organization_id',
  'message_markdown',
  'message_html',
];

function messageEnvelopes(record: SourceRecord, context: MappingContext): CanonicalEnvelope[] {
  const p = record.payload;
  const kind = (asString(p['_type']) ?? '').toLowerCase();
  const rawStatus = (asString(p['status']) ?? '').toLowerCase();
  if (NOT_SENT.includes(rawStatus)) return [];
  const rawDirection = (asString(p['direction']) ?? '').toLowerCase();
  const inbound =
    rawDirection === 'inbound' ||
    rawDirection === 'incoming' ||
    (!rawDirection && rawStatus === 'inbox');
  const direction = inbound ? ('inbound' as const) : ('outbound' as const);
  const status = MESSAGE_STATUS[rawStatus] ?? (inbound ? 'received' : 'delivered');
  const occurredAt = (
    closeDate(p['date_sent']) ??
    closeDate(p['activity_at']) ??
    record.sourceCreatedAt ??
    new Date()
  ).toISOString();
  const media = asRows(p['attachments'])
    .filter((a) => a['inline_only'] !== true && asString(a['url']))
    .map((a) => ({
      url: String(a['url']).slice(0, 2000),
      name: asString(a['filename'])?.slice(0, 300) ?? null,
      mime: asString(a['content_type'])?.slice(0, 120) ?? null,
      sizeBytes: Number.isFinite(Number(a['size']))
        ? Math.max(0, Math.round(Number(a['size'])))
        : null,
    }))
    .slice(0, 50);

  const local = asString(p['local_phone']);
  const remote = asString(p['remote_phone']);
  let data: Record<string, unknown>;
  if (kind === 'email') {
    const to = [
      ...(Array.isArray(p['to']) ? (p['to'] as unknown[]) : []),
      ...(Array.isArray(p['cc']) ? (p['cc'] as unknown[]) : []),
    ]
      .map(addressOf)
      .filter((a): a is string => !!a)
      .slice(0, 50);
    data = {
      channel: 'email',
      channelName: null,
      direction,
      status,
      subject: asString(p['subject'])?.slice(0, 400) ?? null,
      body: asString(p['body_text']),
      bodyHtml: asString(p['body_html']),
      fromAddress: addressOf(p['sender']),
      toAddresses: to,
      occurredAt,
      media,
      providerMessageId: record.objectId,
    };
  } else if (kind.startsWith('whatsapp')) {
    data = {
      channel: 'chat',
      channelName: 'whatsapp',
      direction,
      status,
      subject: null,
      body: asString(p['text']) ?? asString(p['message_markdown']),
      bodyHtml: null,
      fromAddress: inbound ? remote : local,
      toAddresses: [inbound ? local : remote].filter((x): x is string => !!x),
      occurredAt,
      media,
      providerMessageId: record.objectId,
    };
  } else {
    data = {
      channel: 'sms',
      channelName: null,
      direction,
      status,
      subject: null,
      body: asString(p['text']),
      bodyHtml: null,
      fromAddress: inbound ? remote : local,
      toAddresses: [inbound ? local : remote].filter((x): x is string => !!x),
      occurredAt,
      media,
      providerMessageId: record.objectId,
    };
  }
  return [
    envelopeOf(
      record,
      context,
      'message',
      'messages',
      data,
      leftovers(p, MESSAGE_USED),
      [],
      conversationRef(record),
    ),
  ];
}

/**
 * How a call ended, from Close's `disposition` when it has one and its `status` when it has not. A call that
 * reached somebody's voicemail and left nothing is a call nobody answered; one where a message was left is a
 * voicemail.
 */
const CALL_DISPOSITION: Readonly<
  Record<string, 'completed' | 'no_answer' | 'busy' | 'failed' | 'canceled'>
> = {
  answered: 'completed',
  'no-answer': 'no_answer',
  'vm-answer': 'no_answer',
  'vm-left': 'completed',
  busy: 'busy',
  blocked: 'failed',
  error: 'failed',
  abandoned: 'canceled',
};
const CALL_STATUS: Readonly<
  Record<string, 'completed' | 'no_answer' | 'busy' | 'failed' | 'canceled'>
> = {
  completed: 'completed',
  'no-answer': 'no_answer',
  busy: 'busy',
  failed: 'failed',
  cancel: 'canceled',
  timeout: 'no_answer',
};

/** A call, and what somebody wrote about it as a note beside it on the customer. */
function callEnvelopes(record: SourceRecord, context: MappingContext): CanonicalEnvelope[] {
  const p = record.payload;
  const inbound = (asString(p['direction']) ?? '').toLowerCase() === 'inbound';
  const disposition = (asString(p['disposition']) ?? '').toLowerCase();
  const rawStatus = (asString(p['status']) ?? '').toLowerCase();
  // Still ringing when it was read: not history yet.
  if (rawStatus === 'created' || rawStatus === 'in-progress') return [];
  const status = CALL_DISPOSITION[disposition] ?? CALL_STATUS[rawStatus] ?? 'completed';
  const voicemailSeconds = Number(p['voicemail_duration'] ?? 0);
  const isVoicemail =
    disposition === 'vm-left' ||
    (inbound && Number.isFinite(voicemailSeconds) && voicemailSeconds > 0);
  const said = Number(p['duration']);
  const duration = Number.isFinite(said) && said >= 0 ? Math.min(86_400, Math.round(said)) : null;
  const startedAt = (record.sourceCreatedAt ?? new Date()).toISOString();
  const answeredAt = iso(p['date_answered']);
  const local = asString(p['local_phone']);
  const remote = asString(p['remote_phone']) ?? asString(p['phone']);
  const recording = asString(p['recording_url']) ?? asString(p['voicemail_url']);
  const recordingSaid = asString(p['recording_url'])
    ? Number(p['recording_duration'])
    : voicemailSeconds;
  const out: CanonicalEnvelope[] = [
    envelopeOf(
      record,
      context,
      'call',
      'calls',
      {
        direction: inbound ? 'inbound' : 'outbound',
        status,
        fromNumber: (inbound ? remote : local)?.slice(0, 40) ?? null,
        toNumber: (inbound ? local : remote)?.slice(0, 40) ?? null,
        startedAt,
        answeredAt,
        endedAt: duration
          ? new Date(new Date(answeredAt ?? startedAt).getTime() + duration * 1000).toISOString()
          : null,
        durationSeconds: duration,
        isVoicemail,
        recordingUrl: recording?.slice(0, 2000) ?? null,
        recordingSeconds:
          Number.isFinite(recordingSaid) && recordingSaid > 0
            ? Math.min(86_400, Math.round(recordingSaid))
            : null,
        transcript: null,
        providerCallId: record.objectId,
      },
      leftovers(p, [
        'id',
        '_type',
        'direction',
        'disposition',
        'status',
        'duration',
        'voicemail_duration',
        'date_answered',
        'local_phone',
        'remote_phone',
        'phone',
        'recording_url',
        'voicemail_url',
        'recording_duration',
        'note',
        'note_html',
        'activity_at',
        'date_created',
        'date_updated',
        'contact_id',
        'lead_id',
        'organization_id',
      ]),
      [],
      conversationRef(record),
    ),
  ];
  const note = asString(p['note']);
  // The thread is the person, so the call's note goes on the same person its thread is with.
  if (note && record.parentObjectId)
    out.push(
      envelopeOf(
        record,
        context,
        'note',
        'tasks',
        {
          body: `Call note: ${note}`.slice(0, 10_000),
          occurredAt: startedAt,
        },
        {},
        [],
        [...customerRef(record.parentObjectId), ...userRef(asString(p['user_id']))],
        'call_note',
      ),
    );
  return out;
}

/** Where a file was last attached when it arrives with a message rather than on its own. */
const CAME_WITH_MESSAGE: readonly string[] = [
  'activity.email',
  'activity.sms',
  'activity.whatsapp_message',
];

/** A file kept on a lead in Close (on the lead itself, a note or a deal), as a file on the lead's first person. */
function fileEnvelopes(record: SourceRecord, context: MappingContext): CanonicalEnvelope[] {
  const p = record.payload;
  const url = asString(p['download_url']);
  if (!url || !record.parentObjectId) return [];
  const size = Number(p['size']);
  return [
    envelopeOf(
      record,
      context,
      'file',
      'files',
      {
        url: url.slice(0, 4000),
        name: (asString(p['name']) ?? 'File').slice(0, 300),
        mime: asString(p['content_type'])?.slice(0, 200) ?? null,
        sizeBytes: Number.isFinite(size) && size >= 0 ? Math.round(size) : null,
        addedAt: iso(p['date_created']),
      },
      leftovers(p, [
        'id',
        'lead_id',
        'name',
        'content_type',
        'size',
        'download_url',
        'date_created',
        'date_updated',
        'organization_id',
        'checksum',
        'thumbnail_url',
        'updated_by',
      ]),
      [],
      customerRef(record.parentObjectId),
    ),
  ];
}

function templateEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const email = record.objectType === 'email_template';
  return envelopeOf(
    record,
    context,
    'template',
    'templates',
    {
      name: (asString(p['name']) ?? 'Template').slice(0, 120),
      channel: email ? 'email' : 'sms',
      subject: email ? (asString(p['subject'])?.slice(0, 200) ?? null) : null,
      body: ((email ? asString(p['body']) : asString(p['text'])) ?? '').slice(0, 20_000),
      folder: null,
    },
    leftovers(p, ['id', 'name', 'subject', 'body', 'text', 'organization_id']),
    [],
  );
}
