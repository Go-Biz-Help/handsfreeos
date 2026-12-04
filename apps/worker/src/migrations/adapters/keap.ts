/**
 * Reading Keap (formerly Infusionsoft).
 *
 * This is the only file in HandsFreeOS that knows what a Keap payload looks like. Everything past `normalize` is
 * the canonical shape, and the import engine could not tell you which CRM it came from — the same line the
 * GoHighLevel adapter holds, and the thing to protect in review.
 *
 * **The door.** A business connects Keap with a key it makes itself: a Personal Access Token or a Service Account
 * Key, both made in Keap under Settings → API. Either works for the whole Keap app it was made in, so there is no
 * second id to paste and one key is one business. A Service Account Key sees everything; a Personal Access Token
 * sees what the person who made it can see, which on a small account is the same thing. There is no sign-in door:
 * Keap's OAuth needs a registered developer app, and the owner's choice for GoHighLevel (2026-10-06) was a pasted
 * token over an app to approve and maintain. Keap documents the key as a bearer token; its help centre also shows
 * an `X-Keap-API-Key` header, so a key Keap refuses one way is tried the other once, when it is pasted, and the way
 * that worked is remembered with it.
 *
 * **What is verified and what is not.** The paths, filters and paging below follow Keap's published REST v2
 * reference (and v1 for the counts, where v2 has none). They have not been run against a live Keap account from
 * this repository. So, as with GoHighLevel, the adapter finds out rather than assumes: the scan asks before it
 * counts, a refusal is reported as a refusal rather than as an empty account, every mapper reads the spellings
 * Keap's own reference uses for the same thing in different places, and whatever a mapper does not understand is
 * kept in `extensions.keap` with a warning beside it. Nothing in this file writes to Keap: every call is a GET.
 *
 * **Its limits.** A key gets 10 requests a second, 240 a minute and 30,000 a day, and none of that can be raised.
 * Requests are paced under the minute limit here, a 429 is waited out, and the walks ask for a page of a hundred
 * at a time, so an ordinary account costs a few hundred requests.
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

export const KEAP_ADAPTER_VERSION = '1.0.0';

const API_BASE = 'https://api.infusionsoft.com';
const CRM = `${API_BASE}/crm/rest`;
/** Keap's newer sales pipeline lives behind its own base, beside the CRM's. */
const SERVICES = `${API_BASE}/services`;

/** How many times one request is asked again after a 429 before the batch is left to its own backoff. */
const RATE_LIMIT_TRIES = 6;
/**
 * The longest wait for Keap that is waited here. Its per-second and per-minute limits ask for a few seconds; a longer
 * ask is the day's 30,000 requests spent, and that goes back to the engine, which puts the batch back in the queue for
 * as long as Keap said rather than holding the loop that also sends a business's texts.
 */
const SHORT_WAIT_MS = 10_000;
/** How many times a request that timed out or dropped is asked, in all, before the page fails. */
const NETWORK_TRIES = 3;
/**
 * The gap between two requests with one key. Keap allows 240 a minute and will not raise it, so a request every
 * quarter of a second, and a little more, keeps a whole move inside it with room for the business's own tools.
 */
const MIN_GAP_MS = 260;
/** How many pages the scan reads to count a list Keap gives no total for, before it says "at least". */
const COUNT_PAGES = 10;
/** How many of one page's records are asked about at once when the list leaves something off. */
const DETAIL_CONCURRENCY = 3;

/** The id of the one pipeline Keap's classic opportunities live in, and of the one calendar its appointments do. */
const CLASSIC_PIPELINE_ID = 'opportunities';
const CALENDAR_ID = 'appointments';
/** A key Keap only accepted in its `X-Keap-API-Key` header carries this in front of it, and only here. */
const HEADER_KEY_PREFIX = 'x-keap-api-key:';
/** The Keap models whose custom fields come across, and what each is called here. */
const FIELD_MODELS = [
  ['contacts', 'contact'],
  ['companies', 'company'],
  ['opportunities', 'lead'],
] as const;
/** Before a field's Keap id, by what it is on, so ids from two models never meet. A customer's stay as they are. */
/** Keap's own files, in its file list beside the ones kept on contacts: on nobody, and never brought. */
const KEAP_OWN_FILES = new Set([
  'HIDDEN',
  'RESAMPLED_IMAGE',
  'TEMPLATE_THUMBNAIL',
  'LOGO_THUMBNAIL',
  'UNLAYER',
  'BRANDING_CENTER_LOGO',
  'STYLED_CART',
  'IMPORT',
]);
const FIELD_ID_PREFIX: Readonly<Record<'contact' | 'company' | 'lead', string>> = {
  contact: '',
  company: 'company-',
  lead: 'opportunity-',
};

export interface KeapConfig {
  /** Milliseconds between two requests with one key. Tests set 0. */
  readonly minGapMs?: number;
  /** How a wait is waited. Tests make it instant. */
  readonly sleep?: (ms: number) => Promise<void>;
}

class KeapError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
    /** How long Keap asked us to wait, on a 429 that said. */
    readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = 'KeapError';
  }
}

// ---------- small readers ----------

const checksum = (v: unknown) =>
  createHash('sha256')
    .update(JSON.stringify(v ?? null))
    .digest('hex')
    .slice(0, 32);

const asDate = (v: unknown): Date | null => {
  if (typeof v !== 'string' && typeof v !== 'number') return null;
  const d = new Date(v);
  return Number.isFinite(d.getTime()) ? d : null;
};
const asString = (v: unknown): string | null => {
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  return typeof v === 'string' && v.trim() ? v.trim() : null;
};
const asObject = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const asList = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v)
    ? (v.filter((x) => x && typeof x === 'object') as Record<string, unknown>[])
    : [];
const day = (v: unknown): string | null => asDate(v)?.toISOString().slice(0, 10) ?? null;
const iso = (v: unknown): string | null => asDate(v)?.toISOString() ?? null;

/**
 * Money, as Keap spells it, in whole cents. v2 wraps an amount as `{ amount, currency_code, formatted_amount }`;
 * older shapes and some fields give the number of dollars on its own. Half a cent has never existed, and a
 * negative amount is not a price.
 */
const dollars = (v: unknown): number => {
  const raw = v && typeof v === 'object' ? (v as Record<string, unknown>)['amount'] : v;
  const n = Number(raw ?? 0);
  return Number.isFinite(n) ? n : 0;
};
const cents = (v: unknown): number => Math.max(0, Math.round(dollars(v) * 100));
const currencyOf = (...vs: unknown[]): string => {
  for (const v of vs) {
    const c = asString(asObject(v)['currency_code']) ?? asString(asObject(v)['currency']);
    if (c && /^[A-Za-z]{3}$/.test(c)) return c.toUpperCase();
  }
  return 'USD';
};

/** How long a wait is, the way a person says it: "1 minute", "25 minutes", "3 hours". */
const waitWords = (ms: number): string => {
  const minutes = Math.max(1, Math.ceil(ms / 60_000));
  if (minutes < 90) return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
  return `${Math.round(minutes / 60)} hours`;
};

/** A name typed all in lowercase, capitalised the way a name is written; anything with a capital is left as typed. */
function nameCase(name: string | null): string | null {
  if (!name || name !== name.toLowerCase() || name.includes('@')) return name;
  return name.replace(
    /(^|[\s\-'’])(\p{Ll})/gu,
    (_m, before: string, letter: string) => before + letter.toUpperCase(),
  );
}

/** The named entities an editor writes, as the characters they stand for. */
const ENTITIES: Readonly<Record<string, string>> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

/**
 * Words that may have come as an editor's HTML, as the words. Tags come off until none is left (a tag split around
 * another, `<scr<b>ipt>`, is still a tag), and each entity is read once, in one pass, so `&amp;lt;` is the text
 * `&lt;` it was written as and never a `<`. What comes out is kept and shown as text, never as HTML.
 */
function htmlToText(html: string): string {
  let text = html.replace(/<\s*(br|\/p|\/div|\/li|\/h\d)\s*\/?>/gi, '\n');
  for (let before = ''; before !== text;) {
    before = text;
    text = text.replace(/<[^<>]*>/g, '');
  }
  return text
    .replace(/[<>]/g, '')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
      if (e[0] !== '#') return ENTITIES[e.toLowerCase()] ?? m;
      const code =
        e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m;
    })
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
const plainText = (v: unknown): string | null => {
  const s = asString(v);
  if (!s) return null;
  return /<[a-z!][\s\S]*>/i.test(s) ? htmlToText(s) || null : s;
};

/**
 * Keap's countries are ISO alpha-3 ("USA"); here they are alpha-2. The ones a business HandsFreeOS serves is
 * likely to have customers in; anything else is left out of the address and kept with the record.
 */
const ALPHA3: Readonly<Record<string, string>> = {
  USA: 'US',
  CAN: 'CA',
  MEX: 'MX',
  GBR: 'GB',
  IRL: 'IE',
  AUS: 'AU',
  NZL: 'NZ',
  ZAF: 'ZA',
  IND: 'IN',
  PHL: 'PH',
  DEU: 'DE',
  FRA: 'FR',
  ESP: 'ES',
  ITA: 'IT',
  NLD: 'NL',
  BEL: 'BE',
  CHE: 'CH',
  SWE: 'SE',
  NOR: 'NO',
  DNK: 'DK',
  BRA: 'BR',
  PRI: 'PR',
  JAM: 'JM',
  NGA: 'NG',
  SGP: 'SG',
  ARE: 'AE',
};
const countryOf = (v: unknown): string | null => {
  const c = asString(v)?.toUpperCase();
  if (!c) return null;
  if (/^[A-Z]{2}$/.test(c)) return c;
  return ALPHA3[c] ?? null;
};

/** One of Keap's addresses in the canonical shape. `region_code` is "US-AZ" where the region is "Arizona". */
function addressOf(a: Record<string, unknown>) {
  const code = asString(a['region_code']);
  const short = code && /^[A-Z]{2}-[A-Z0-9]{1,3}$/.test(code) ? code.split('-')[1]! : null;
  const postal =
    asString(a['postal_code']) ??
    [asString(a['zip_code']), asString(a['zip_four'])].filter(Boolean).join('-');
  return {
    line1: asString(a['line1'])?.slice(0, 200) ?? null,
    line2: asString(a['line2'])?.slice(0, 200) ?? null,
    city: asString(a['locality'])?.slice(0, 120) ?? null,
    state: (short ?? asString(a['region']))?.slice(0, 120) ?? null,
    postalCode: postal ? postal.slice(0, 40) : null,
    country: countryOf(a['country_code'] ?? a['country']),
  };
}

/** The first entry of a Keap list of addresses, numbers or emails that is the one it calls the main one. */
const mainOf = (
  list: readonly Record<string, unknown>[],
  ...fields: string[]
): Record<string, unknown> | undefined =>
  list.find((x) => fields.includes((asString(x['field']) ?? '').toUpperCase())) ?? list[0];

// ---------- the adapter ----------

export function createKeapAdapter(config: KeapConfig = {}): CrmSourceAdapter {
  const minGap = config.minGapMs ?? MIN_GAP_MS;
  const sleep = config.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  /** When the next request with each key may start, by a fingerprint of the key rather than the key itself. */
  const nextStart = new Map<string, number>();

  const pace = async (secret: string) => {
    if (minGap <= 0) return;
    const id = checksum(secret);
    const now = Date.now();
    const at = Math.max(now, nextStart.get(id) ?? 0);
    nextStart.set(id, at + minGap);
    if (at > now) await sleep(at - now);
  };

  /** The key as Keap wants it sent: a bearer token, unless it was only ever accepted in Keap's own header. */
  const authHeaders = (secret: string): Record<string, string> =>
    secret.startsWith(HEADER_KEY_PREFIX)
      ? { 'x-keap-api-key': secret.slice(HEADER_KEY_PREFIX.length) }
      : { authorization: `Bearer ${secret}` };

  const callOnce = async <T>(secret: string, url: string, timeoutMs = 30_000): Promise<T> => {
    await pace(secret);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        method: 'GET',
        headers: { ...authHeaders(secret), accept: 'application/json' },
        signal: controller.signal,
      });
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        const code =
          res.status === 401
            ? 'unauthorized'
            : res.status === 403
              ? 'forbidden'
              : res.status === 429
                ? 'rate_limited'
                : res.status === 404
                  ? 'not_found'
                  : 'http_error';
        // Seconds, as HTTP says it. A long one is handed to the engine rather than waited here (`call`).
        const retryAfter = Number(res.headers.get('retry-after'));
        throw new KeapError(
          `Keap answered ${res.status}${body ? `: ${body.slice(0, 200)}` : ''}`,
          res.status,
          code,
          Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : undefined,
        );
      }
      return (await res.json()) as T;
    } finally {
      clearTimeout(timer);
    }
  };

  /**
   * One GET, waiting out Keap's limits rather than failing on them. A request that timed out or dropped, or that
   * Keap answered with a busy 502-504, is asked again a couple of times: every call here is a read, so asking
   * twice changes nothing over there. A 429 is waited out as long as Keap asks, or a few seconds when it does not.
   */
  const call = async <T>(secret: string, url: string, timeoutMs?: number): Promise<T> => {
    for (let attempt = 1; ; attempt++) {
      try {
        return await callOnce<T>(secret, url, timeoutMs);
      } catch (e) {
        const err = e as KeapError;
        const dropped = !(e instanceof KeapError) || [502, 503, 504].includes(err.status);
        if (dropped && attempt < NETWORK_TRIES) {
          await sleep(2_000 * attempt);
          continue;
        }
        if (err.code !== 'rate_limited') throw e;
        const wait = err.retryAfterMs ?? 3_000 * attempt;
        if (wait > SHORT_WAIT_MS || attempt >= RATE_LIMIT_TRIES) {
          const after = Math.max(wait, 60_000);
          throw new SourceRateLimitError(
            `Keap says this key has used its requests for now. The move carries on by itself once Keap allows it, in about ${waitWords(after)}.`,
            after,
          );
        }
        await sleep(wait);
      }
    }
  };

  const join = (path: string, params: Record<string, string | number | undefined>) => {
    const q = Object.entries(params)
      .filter(([, v]) => v !== undefined && v !== '')
      .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
      .join('&');
    if (!q) return path;
    return `${path}${path.includes('?') ? '&' : '?'}${q}`;
  };

  /**
   * One page of a v2 list. Keap pages by a token it hands back as `next_page_token`; a page with no records, or no
   * token after it, is the end. A token that comes back as the one we just sent is the same page again, and
   * reading on would count it forever, so the batch stops with that sentence on it instead.
   */
  const v2Page = async (
    secret: string,
    url: string,
    listKey: string,
    pageToken: string | null | undefined,
    pageSize: number,
  ): Promise<{ list: Record<string, unknown>[]; next: string | null }> => {
    const body = await call<Record<string, unknown>>(
      secret,
      join(url, { page_size: pageSize, page_token: pageToken ?? undefined }),
    );
    const list = asList(body[listKey]);
    const token = asString(body['next_page_token']);
    if (token && pageToken && token === pageToken && list.length > 0)
      throw new KeapError(
        `Keap handed back the same page of ${listKey} twice, so the rest cannot be read from here. This one is ours to fix.`,
        500,
        'paging_stuck',
      );
    return { list, next: list.length > 0 && token ? token : null };
  };

  /** A raw Keap row as a record: its id, and the old system's own times, whichever spelling this list used. */
  const toRecord = (
    objectType: string,
    raw: Record<string, unknown>,
    extra: Partial<SourceRecord> = {},
  ): SourceRecord | null => {
    const id = asString(raw['id']) ?? asString(raw['stage_id']);
    if (!id) return null;
    const created = asDate(
      raw['create_time'] ??
        raw['created_time'] ??
        raw['creation_time'] ??
        raw['date_created'] ??
        raw['order_time'],
    );
    const updated =
      asDate(
        raw['update_time'] ??
          raw['updated_time'] ??
          raw['last_updated_time'] ??
          raw['modification_time'] ??
          raw['last_updated'],
      ) ?? created;
    return {
      objectType,
      objectId: id,
      sourceCreatedAt: created,
      sourceUpdatedAt: updated,
      payload: raw,
      ...extra,
    };
  };

  /** Records inside the import's window: never past the watermark, and only what changed when asked that. */
  const inWindow = (records: (SourceRecord | null)[], options: ListOptions) => {
    const out: SourceRecord[] = [];
    let highWaterAt: Date | null = null;
    for (const r of records) {
      if (!r) continue;
      const at = r.sourceUpdatedAt ?? null;
      if (options.until && at && at > options.until) continue;
      if (options.changedSince && at && at <= options.changedSince) continue;
      if (at && (!highWaterAt || at > highWaterAt)) highWaterAt = at;
      out.push(r);
    }
    return { records: out, highWaterAt };
  };

  const pageSizeOf = (options: ListOptions) => Math.max(1, Math.min(options.limit ?? 100, 1000));

  /** A plain v2 list, page by page, as records of one type. */
  const simplePage = async (
    secret: string,
    url: string,
    listKey: string,
    objectType: string,
    options: ListOptions,
    shape?: (raw: Record<string, unknown>) => Record<string, unknown> | null,
  ): Promise<SourcePage> => {
    const cursor = asObject(options.cursor);
    const { list, next } = await v2Page(
      secret,
      url,
      listKey,
      asString(cursor['token']),
      pageSizeOf(options),
    );
    const shaped = shape ? list.map(shape).filter((x): x is Record<string, unknown> => !!x) : list;
    const { records, highWaterAt } = inWindow(
      shaped.map((raw) => toRecord(objectType, raw)),
      options,
    );
    return {
      records,
      cursor: next ? { token: next } : null,
      highWaterAt,
      done: !next,
    };
  };

  // ---------- lookups a page needs that its list leaves out ----------

  /**
   * Keap's tags by id, read once per key and kept for the length of a move. A contact names its tags by id and a
   * customer here is tagged by name, so the contacts walk needs the whole list; it is usually a few hundred tags,
   * a page or two.
   */
  const tagNames = new Map<string, { at: number; names: Promise<Map<string, string>> }>();
  const tagsOf = (secret: string): Promise<Map<string, string>> => {
    const id = checksum(secret);
    const held = tagNames.get(id);
    if (held && Date.now() - held.at < 30 * 60_000) return held.names;
    const names = (async () => {
      const out = new Map<string, string>();
      let token: string | null = null;
      for (let i = 0; i < 200; i++) {
        const got: { list: Record<string, unknown>[]; next: string | null } = await v2Page(
          secret,
          `${CRM}/v2/tags`,
          'tags',
          token,
          1000,
        );
        for (const t of got.list) {
          const tid = asString(t['id']);
          const name = asString(t['name']);
          if (tid && name) out.set(tid, name);
        }
        token = got.next;
        if (!token) break;
      }
      return out;
    })();
    names.catch(() => tagNames.delete(id));
    tagNames.set(id, { at: Date.now(), names });
    return names;
  };

  /** One product's name, for a subscription that names only its product. Kept for the move. */
  const productNames = new Map<string, Promise<string | null>>();
  const productName = (secret: string, productId: string): Promise<string | null> => {
    const key = `${checksum(secret)}:${productId}`;
    let got = productNames.get(key);
    if (!got) {
      got = call<Record<string, unknown>>(
        secret,
        `${CRM}/v2/products/${encodeURIComponent(productId)}`,
      )
        .then((p) => asString(p['name']) ?? asString(p['product_name']))
        .catch(() => null);
      productNames.set(key, got);
    }
    return got;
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

  // ---------- the walks ----------

  const CONTACT_FIELDS = [
    'id',
    'given_name',
    'family_name',
    'middle_name',
    'preferred_name',
    'prefix',
    'suffix',
    'job_title',
    'company',
    'email_addresses',
    'phone_numbers',
    'fax_numbers',
    'addresses',
    'owner_id',
    'tag_ids',
    'custom_fields',
    'time_zone',
    'website',
    'notes',
    'source_type',
    'contact_type',
    'birth_date',
    'anniversary_date',
    'spouse_name',
    'social_accounts',
    'create_time',
    'update_time',
  ].join(',');

  const COMPANY_FIELDS = [
    'address',
    'custom_fields',
    'email_address',
    'fax_number',
    'phone_number',
    'website',
    'notes',
    'create_time',
    'update_time',
  ].join(',');

  /** Customers, each carrying its tags by name. */
  const contactPage = async (secret: string, options: ListOptions): Promise<SourcePage> => {
    const page = await simplePage(
      secret,
      join(`${CRM}/v2/contacts`, { fields: CONTACT_FIELDS, order_by: 'id asc' }),
      'contacts',
      'contact',
      options,
    );
    const wantsTags = page.records.some(
      (r) => Array.isArray(r.payload['tag_ids']) && r.payload['tag_ids'].length > 0,
    );
    if (!wantsTags) return page;
    let names: Map<string, string>;
    try {
      names = await tagsOf(secret);
    } catch {
      // A key that may not read the tag list still brings its customers; their tags are said to be missing.
      return page;
    }
    return {
      ...page,
      records: page.records.map((r) => ({
        ...r,
        payload: {
          ...r.payload,
          __tagNames: (Array.isArray(r.payload['tag_ids']) ? r.payload['tag_ids'] : [])
            .map((t) => names.get(String(t)))
            .filter((n): n is string => !!n),
        },
      })),
    };
  };

  /**
   * Keap's custom fields, from the models of the three records that carry them here: customers, companies and
   * opportunities, one answer each with every field. Each is given the key the engine looks values up by
   * (`fieldKey`, Keap's own `field_name`). Keap numbers each model's fields on their own, so a company's and an
   * opportunity's are kept under ids of their own (`FIELD_ID_PREFIX`) and never taken for a customer's.
   */
  const customFieldPage = async (secret: string): Promise<SourcePage> => {
    const records: SourceRecord[] = [];
    for (const [model, appliesTo] of FIELD_MODELS) {
      let body: Record<string, unknown>;
      try {
        body = await call<Record<string, unknown>>(secret, `${CRM}/v2/${model}/model`);
      } catch (e) {
        // A customer's fields are the ones a move is mostly about; a key that may not read the others still brings them.
        if (appliesTo !== 'contact' && e instanceof KeapError && [403, 404].includes(e.status))
          continue;
        throw e;
      }
      asList(body['custom_fields']).forEach((f, i) => {
        const id = asString(f['id']);
        if (!id) return;
        const r = toRecord('custom_field', {
          ...f,
          id: `${FIELD_ID_PREFIX[appliesTo]}${id}`,
          fieldKey: asString(f['field_name']) ?? asString(f['label']) ?? id,
          dataType: asString(f['field_type']),
          __appliesTo: appliesTo,
          __position: i,
        });
        if (r) records.push(r);
      });
    }
    return { records, cursor: null, highWaterAt: null, done: true };
  };

  /** The team, including people who have left: their names stay on what they did. */
  const userPage = (secret: string, options: ListOptions) =>
    simplePage(
      secret,
      join(`${CRM}/v2/users`, { filter: 'include_inactive==true' }),
      'users',
      'user',
      options,
    );

  /**
   * Pipelines. Keap has had two: the classic opportunities, which live in one board of stages for the whole
   * account, and the newer sales pipeline (Keap's Services API), which can have several. Both come across, the
   * classic one first. An account without the newer one answers that part with a refusal or a 404, which here is
   * simply "none".
   */
  const pipelinePage = async (secret: string, options: ListOptions): Promise<SourcePage> => {
    const cursor = asObject(options.cursor);
    if (cursor['phase'] !== 'deals') {
      const stages: Record<string, unknown>[] = [];
      let token: string | null = null;
      for (let i = 0; i < 20; i++) {
        let got: { list: Record<string, unknown>[]; next: string | null };
        try {
          got = await v2Page(
            secret,
            join(`${CRM}/v2/opportunities/stages`, { order_by: 'stage_order asc' }),
            'stages',
            token,
            100,
          );
        } catch (e) {
          if (e instanceof KeapError && ['forbidden', 'not_found'].includes(e.code)) break;
          throw e;
        }
        stages.push(...got.list);
        token = got.next;
        if (!token) break;
      }
      const records: SourceRecord[] = stages.length
        ? [
            {
              objectType: 'pipeline',
              objectId: CLASSIC_PIPELINE_ID,
              payload: { name: 'Opportunities', __classic: true, stages },
            },
          ]
        : [];
      return { records, cursor: { phase: 'deals' }, highWaterAt: null, done: false };
    }
    let listed: { list: Record<string, unknown>[]; next: string | null };
    try {
      listed = await v2Page(
        secret,
        `${SERVICES}/v2/pipelines`,
        'pipelines',
        asString(cursor['token']),
        pageSizeOf(options),
      );
    } catch (e) {
      if (e instanceof KeapError && ['forbidden', 'not_found', 'unauthorized'].includes(e.code))
        return { records: [], cursor: null, highWaterAt: null, done: true };
      throw e;
    }
    const records = await inPool(listed.list, DETAIL_CONCURRENCY, async (p) => {
      const id = asString(p['id']);
      if (!id) return null;
      const stages: Record<string, unknown>[] = [];
      let token: string | null = null;
      for (let i = 0; i < 20; i++) {
        const got: { list: Record<string, unknown>[]; next: string | null } = await v2Page(
          secret,
          `${SERVICES}/v2/pipelines/${encodeURIComponent(id)}/stages`,
          'stages',
          token,
          100,
        ).catch(() => ({ list: [], next: null }));
        stages.push(...got.list);
        token = got.next;
        if (!token) break;
      }
      return toRecord('pipeline', { ...p, id: `deals-${id}`, __dealsId: id, stages });
    });
    return {
      records: records.filter((r): r is SourceRecord => !!r),
      cursor: listed.next ? { phase: 'deals', token: listed.next } : null,
      highWaterAt: null,
      done: !listed.next,
    };
  };

  /**
   * Leads: the classic opportunities first, then the deals in each of the newer pipelines, pipeline by pipeline so
   * each deal knows which board it was on.
   */
  const leadPage = async (secret: string, options: ListOptions): Promise<SourcePage> => {
    const cursor = asObject(options.cursor);
    if (cursor['phase'] !== 'deals') {
      let page: SourcePage;
      const inner = { ...options, cursor: cursor['phase'] === 'classic' ? cursor : null };
      const read = (fields?: string) =>
        simplePage(
          secret,
          join(`${CRM}/v2/opportunities`, { fields }),
          'opportunities',
          'opportunity',
          inner,
        );
      try {
        // With their custom values, which the list leaves off unless asked. An account on Keap's legacy
        // opportunities may refuse the question; then they come without.
        page = await read('custom_fields').catch((e: unknown) => {
          if (e instanceof KeapError && e.status === 400) return read();
          throw e;
        });
      } catch (e) {
        if (!(e instanceof KeapError) || !['forbidden', 'not_found'].includes(e.code)) throw e;
        page = { records: [], cursor: null, highWaterAt: null, done: true };
      }
      return {
        ...page,
        cursor: page.done ? { phase: 'deals' } : { ...page.cursor, phase: 'classic' },
        done: false,
      };
    }
    let queue = Array.isArray(cursor['queue']) ? cursor['queue'].map(String) : null;
    if (!queue) {
      queue = [];
      let token: string | null = null;
      try {
        for (let i = 0; i < 50; i++) {
          const got: { list: Record<string, unknown>[]; next: string | null } = await v2Page(
            secret,
            `${SERVICES}/v2/pipelines`,
            'pipelines',
            token,
            100,
          );
          queue.push(...got.list.map((p) => asString(p['id'])).filter((x): x is string => !!x));
          token = got.next;
          if (!token) break;
        }
      } catch (e) {
        if (
          !(e instanceof KeapError) ||
          !['forbidden', 'not_found', 'unauthorized'].includes(e.code)
        )
          throw e;
        queue = [];
      }
    }
    const pipelineId = queue[0];
    if (!pipelineId) return { records: [], cursor: null, highWaterAt: null, done: true };
    const { list, next } = await v2Page(
      secret,
      `${SERVICES}/v2/pipelines/${encodeURIComponent(pipelineId)}/deals`,
      'deals',
      asString(cursor['token']),
      pageSizeOf(options),
    );
    const { records, highWaterAt } = inWindow(
      list.map((raw) =>
        toRecord(
          'deal',
          { ...raw, __pipelineId: `deals-${pipelineId}` },
          {
            sourceUpdatedAt: asDate(raw['stage_assignment_time'] ?? raw['closed_time']),
          },
        ),
      ),
      options,
    );
    const rest = next ? queue : queue.slice(1);
    const done = rest.length === 0;
    return {
      records,
      cursor: done ? null : { phase: 'deals', queue: rest, token: next ?? undefined },
      highWaterAt,
      done,
    };
  };

  /**
   * Keap keeps a calendar per person rather than calendars of its own, so a move brings one calendar here — "Keap
   * appointments" — and every appointment on it, each with who it was with. Brought only when there is an
   * appointment to put on it.
   */
  const calendarPage = async (secret: string): Promise<SourcePage> => {
    let any = false;
    try {
      any = (await appointmentsFirst(secret)).length > 0;
    } catch (e) {
      if (!(e instanceof KeapError) || !['forbidden', 'not_found'].includes(e.code)) throw e;
    }
    const records: SourceRecord[] = any
      ? [
          {
            objectType: 'calendar',
            objectId: CALENDAR_ID,
            payload: { name: 'Keap appointments' },
          },
        ]
      : [];
    return { records, cursor: null, highWaterAt: null, done: true };
  };

  /** The first page of appointments, from v2 when it answers and from v1 when it does not. */
  const appointmentsFirst = async (secret: string): Promise<Record<string, unknown>[]> => {
    try {
      return (await v2Page(secret, `${CRM}/v2/taskAppointments`, 'taskAppointments', null, 1)).list;
    } catch (e) {
      if (!(e instanceof KeapError) || e.code !== 'not_found') throw e;
      const body = await call<Record<string, unknown>>(
        secret,
        join(`${CRM}/v1/appointments`, { limit: 1, offset: 0 }),
      );
      return asList(body['appointments']);
    }
  };

  /**
   * Appointments. v2 lists every appointment in the account; where that list is not there yet the v1 one is read
   * instead, which pages by offset.
   */
  const appointmentPage = async (secret: string, options: ListOptions): Promise<SourcePage> => {
    const cursor = asObject(options.cursor);
    const shape = (raw: Record<string, unknown>) => ({ ...raw, calendarId: CALENDAR_ID });
    /**
     * Keap's v2 list is of "task appointments", the name its old database gave tasks and appointments alike. A row
     * with no start time, or that calls itself a task, is a task: those come across under Tasks and notes instead.
     */
    const onlyAppointments = (raw: Record<string, unknown>) =>
      !asDate(raw['start_time'] ?? raw['start_date']) ||
      /task/i.test(asString(raw['object_type']) ?? asString(raw['item_type']) ?? '')
        ? null
        : shape(raw);
    if (cursor['phase'] !== 'v1') {
      try {
        const page = await simplePage(
          secret,
          join(`${CRM}/v2/taskAppointments`, { order_by: 'start_time asc' }),
          'taskAppointments',
          'appointment',
          options,
          onlyAppointments,
        );
        return {
          ...page,
          records: page.records.map((r) => ({ ...r, parentObjectId: CALENDAR_ID })),
        };
      } catch (e) {
        if (!(e instanceof KeapError) || e.code !== 'not_found' || cursor['token']) throw e;
      }
    }
    const limit = pageSizeOf(options);
    const offset = Number(cursor['offset'] ?? 0) || 0;
    const body = await call<Record<string, unknown>>(
      secret,
      join(`${CRM}/v1/appointments`, { limit, offset }),
    );
    const list = asList(body['appointments']);
    const { records, highWaterAt } = inWindow(
      list.map((raw) =>
        toRecord('appointment', shape(raw), {
          parentObjectId: CALENDAR_ID,
          sourceUpdatedAt: asDate(raw['last_updated'] ?? raw['start_date']),
        }),
      ),
      options,
    );
    const total = Number(body['count']);
    const next = offset + list.length;
    const done =
      list.length === 0 || (Number.isFinite(total) ? next >= total : list.length < limit);
    return {
      records,
      cursor: done ? null : { phase: 'v1', offset: next },
      highWaterAt,
      done,
    };
  };

  /**
   * Tasks, then notes: both hang off a customer (a task may instead hang off an opportunity), and both come across
   * under "Tasks and notes". A task on neither is somebody's own to-do, which has nowhere to go here, so it is left
   * in Keap and the scan says so.
   */
  const taskPage = async (secret: string, options: ListOptions): Promise<SourcePage> => {
    const cursor = asObject(options.cursor);
    const notes = cursor['phase'] === 'notes';
    const inner = {
      ...options,
      cursor: asString(cursor['token']) ? { token: cursor['token'] } : null,
    };
    let page: SourcePage;
    try {
      page = notes
        ? await simplePage(secret, `${CRM}/v2/notes`, 'notes', 'note', inner)
        : await simplePage(secret, `${CRM}/v2/tasks`, 'tasks', 'task', inner);
    } catch (e) {
      // A key that may read one of the two still brings the other.
      if (!(e instanceof KeapError) || !['forbidden', 'not_found'].includes(e.code)) throw e;
      page = { records: [], cursor: null, highWaterAt: null, done: true };
    }
    const records = page.records.flatMap((r): SourceRecord[] => {
      const contactId =
        asString(r.payload['contact_id']) ?? asString(asObject(r.payload['contact'])['id']);
      if (contactId) return [{ ...r, parentObjectId: contactId }];
      return asString(r.payload['opportunity_id']) ? [{ ...r, parentObjectId: null }] : [];
    });
    if (!page.done)
      return {
        ...page,
        records,
        cursor: { ...page.cursor, phase: notes ? 'notes' : 'tasks' },
      };
    if (!notes) return { ...page, records, cursor: { phase: 'notes' }, done: false };
    return { ...page, records, cursor: null, done: true };
  };

  /** Products, each with its price and options, which the list may leave off. */
  const productPage = async (secret: string, options: ListOptions): Promise<SourcePage> => {
    const page = await simplePage(secret, `${CRM}/v2/products`, 'products', 'product', options);
    const records = await inPool(page.records, DETAIL_CONCURRENCY, async (r) => {
      const p = r.payload;
      if (p['price'] !== undefined && Array.isArray(p['options'])) return r;
      try {
        const whole = await call<Record<string, unknown>>(
          secret,
          `${CRM}/v2/products/${encodeURIComponent(r.objectId)}`,
        );
        return { ...r, payload: { ...p, ...whole } };
      } catch (e) {
        if (e instanceof KeapError && [400, 403, 404, 422].includes(e.status)) return r;
        throw e;
      }
    });
    return { ...page, records };
  };

  /**
   * Orders, which are Keap's invoices, each whole: its lines (read from the order itself when the list leaves them
   * off) and the day its money arrived, from the payments against it — one request for the page, not one an order.
   */
  const orderPage = async (secret: string, options: ListOptions): Promise<SourcePage> => {
    const page = await simplePage(
      secret,
      join(`${CRM}/v2/orders`, { order_by: 'id asc' }),
      'orders',
      'order',
      options,
    );
    const whole = await inPool(page.records, DETAIL_CONCURRENCY, async (r) => {
      if (Array.isArray(r.payload['order_items'])) return r;
      try {
        const order = await call<Record<string, unknown>>(
          secret,
          `${CRM}/v2/orders/${encodeURIComponent(r.objectId)}`,
        );
        return { ...r, payload: { ...r.payload, ...order } };
      } catch (e) {
        if (e instanceof KeapError && [400, 403, 404, 422].includes(e.status)) return r;
        throw e;
      }
    });
    const paidIds = whole.filter((r) => cents(r.payload['total_paid']) > 0).map((r) => r.objectId);
    const paidAt = new Map<string, string>();
    if (paidIds.length > 0) {
      try {
        let token: string | null = null;
        for (let i = 0; i < 20; i++) {
          const got: { list: Record<string, unknown>[]; next: string | null } = await v2Page(
            secret,
            join(`${CRM}/v2/sales/payments`, { filter: `order_ids==${paidIds.join(',')}` }),
            'payments',
            token,
            1000,
          );
          for (const pay of got.list) {
            const orderId = asString(pay['order_id']);
            const at = iso(pay['payment_time'] ?? pay['pay_time'] ?? pay['create_time']);
            if (orderId && at && (!paidAt.has(orderId) || at > paidAt.get(orderId)!))
              paidAt.set(orderId, at);
          }
          token = got.next;
          if (!token) break;
        }
      } catch (e) {
        // A key that may not read payments still brings the orders, dated as they were last changed.
        if (!(e instanceof KeapError) || ![400, 401, 403, 404, 422].includes(e.status)) throw e;
      }
    }
    return {
      ...page,
      records: whole.map((r) =>
        paidAt.has(r.objectId)
          ? { ...r, payload: { ...r.payload, __paidAt: paidAt.get(r.objectId) } }
          : r,
      ),
    };
  };

  /**
   * Files kept on a customer: the contracts, photos and documents in a contact's file box. Keap's file list also holds
   * its own images, templates and thumbnails, which are on nobody and stay where they are. The bytes are fetched
   * later by the engine's copier, from `fileEnvelope`'s address with `mediaAuth`'s key.
   */
  const filePage = async (secret: string, options: ListOptions): Promise<SourcePage> => {
    const page = await simplePage(secret, `${CRM}/v2/files`, 'files', 'file', options, (raw) => {
      const box = (asString(raw['file_box_type']) ?? '').toUpperCase();
      const kind = (asString(raw['category']) ?? '').toUpperCase();
      if (!asString(raw['contact_id']) || KEAP_OWN_FILES.has(box) || kind === 'HIDDEN') return null;
      return raw;
    });
    return {
      ...page,
      records: page.records.map((r) => ({
        ...r,
        parentObjectId: asString(r.payload['contact_id']),
      })),
    };
  };

  /** Subscriptions, each with the name of what it is for, which Keap keeps on the product. */
  const subscriptionPage = async (secret: string, options: ListOptions): Promise<SourcePage> => {
    const page = await simplePage(
      secret,
      `${CRM}/v2/subscriptions`,
      'subscriptions',
      'subscription',
      options,
    );
    const records = await inPool(page.records, DETAIL_CONCURRENCY, async (r) => {
      const productId = asString(r.payload['product_id']);
      if (!productId || asString(r.payload['__productName'])) return r;
      const name = await productName(secret, productId);
      return name ? { ...r, payload: { ...r.payload, __productName: name } } : r;
    });
    return { ...page, records };
  };

  // ---------- counting, for the scan ----------

  /** Where each category is counted: v1's `count` when it has one, else v2 read a few pages deep. */
  interface Counter {
    readonly v1?: { readonly path: string; readonly key: string };
    readonly v2?: { readonly url: string; readonly key: string };
  }
  const COUNTERS: Readonly<Record<string, readonly Counter[]>> = {
    users: [
      {
        v1: { path: '/v1/users', key: 'users' },
        v2: { url: join(`${CRM}/v2/users`, { filter: 'include_inactive==true' }), key: 'users' },
      },
    ],
    tags: [{ v1: { path: '/v1/tags', key: 'tags' }, v2: { url: `${CRM}/v2/tags`, key: 'tags' } }],
    companies: [
      {
        v1: { path: '/v1/companies', key: 'companies' },
        v2: { url: `${CRM}/v2/companies`, key: 'companies' },
      },
    ],
    contacts: [
      {
        v1: { path: '/v1/contacts', key: 'contacts' },
        v2: { url: `${CRM}/v2/contacts`, key: 'contacts' },
      },
    ],
    opportunities: [
      {
        v1: { path: '/v1/opportunities', key: 'opportunities' },
        v2: { url: `${CRM}/v2/opportunities`, key: 'opportunities' },
      },
    ],
    tasks: [
      { v1: { path: '/v1/tasks', key: 'tasks' }, v2: { url: `${CRM}/v2/tasks`, key: 'tasks' } },
      { v1: { path: '/v1/notes', key: 'notes' }, v2: { url: `${CRM}/v2/notes`, key: 'notes' } },
    ],
    products: [
      {
        v1: { path: '/v1/products', key: 'products' },
        v2: { url: `${CRM}/v2/products`, key: 'products' },
      },
    ],
    invoices: [
      { v1: { path: '/v1/orders', key: 'orders' }, v2: { url: `${CRM}/v2/orders`, key: 'orders' } },
    ],
    subscriptions: [
      {
        v1: { path: '/v1/subscriptions', key: 'subscriptions' },
        v2: { url: `${CRM}/v2/subscriptions`, key: 'subscriptions' },
      },
    ],
    appointments: [{ v2: { url: `${CRM}/v2/taskAppointments`, key: 'taskAppointments' } }],
    files: [{ v2: { url: `${CRM}/v2/files`, key: 'files' } }],
  };

  /** One counter's number, and how far it can be trusted. A refusal is thrown for the caller to read. */
  const countOne = async (
    secret: string,
    counter: Counter,
  ): Promise<{ count: number; quality: CountQuality }> => {
    if (counter.v1) {
      try {
        const body = await call<Record<string, unknown>>(
          secret,
          join(`${CRM}${counter.v1.path}`, { limit: 1, offset: 0 }),
          15_000,
        );
        const n = Number(body['count']);
        if (Number.isFinite(n) && n >= 0) return { count: n, quality: 'complete' };
      } catch (e) {
        // A refusal from v1 is a refusal from v2 too, and asking twice only spends the key's minute.
        if (e instanceof KeapError && ['unauthorized', 'forbidden'].includes(e.code)) throw e;
      }
    }
    if (!counter.v2) return { count: 0, quality: 'unknown' };
    let count = 0;
    let token: string | null = null;
    for (let i = 0; i < COUNT_PAGES; i++) {
      const got: { list: Record<string, unknown>[]; next: string | null } = await v2Page(
        secret,
        counter.v2.url,
        counter.v2.key,
        token,
        100,
      );
      count += got.list.length;
      token = got.next;
      if (!token) return { count, quality: 'complete' };
    }
    return { count, quality: 'estimated' };
  };

  /** The scan's answer for one category, with what to say when Keap refused or could not be asked. */
  const probe = async (
    secret: string,
    category: string,
  ): Promise<{
    capability: MigrationCapability | null;
    count: number;
    quality: CountQuality;
    refused?: boolean;
    failed?: KeapError | Error;
  }> => {
    try {
      if (category === 'custom_fields') {
        const page = await customFieldPage(secret);
        return { capability: null, count: page.records.length, quality: 'complete' };
      }
      if (category === 'calendars') {
        const any = (await appointmentsFirst(secret)).length > 0;
        return { capability: null, count: any ? 1 : 0, quality: 'complete' };
      }
      if (category === 'pipelines') {
        const classic = await v2Page(secret, `${CRM}/v2/opportunities/stages`, 'stages', null, 1)
          .then((p) => (p.list.length > 0 ? 1 : 0))
          .catch((e: unknown) => {
            if (e instanceof KeapError && e.code === 'not_found') return 0;
            throw e;
          });
        const newer = await countOne(secret, {
          v2: { url: `${SERVICES}/v2/pipelines`, key: 'pipelines' },
        }).catch(() => ({ count: 0, quality: 'complete' as CountQuality }));
        return { capability: null, count: classic + newer.count, quality: newer.quality };
      }
      const counters = COUNTERS[category];
      if (!counters) return { capability: null, count: 0, quality: 'unknown' };
      let count = 0;
      let quality: CountQuality = 'complete';
      for (const counter of counters) {
        const one = await countOne(secret, counter);
        count += one.count;
        if (one.quality !== 'complete') quality = one.quality;
      }
      if (category === 'opportunities') {
        // The newer pipeline's deals have no total; a first page of them is a floor.
        const deals = await countOne(secret, {
          v2: { url: `${SERVICES}/v2/deals`, key: 'deals' },
        }).catch(() => ({ count: 0, quality: 'complete' as CountQuality }));
        count += deals.count;
        if (deals.quality !== 'complete') quality = deals.quality;
      }
      return { capability: null, count, quality };
    } catch (e) {
      if (e instanceof KeapError && ['unauthorized', 'forbidden'].includes(e.code))
        return {
          capability: 'not_available',
          count: 0,
          quality: 'permission_limited',
          refused: true,
        };
      if (e instanceof KeapError && e.code === 'not_found')
        return { capability: 'not_available', count: 0, quality: 'not_enumerable' };
      return { capability: null, count: 0, quality: 'unknown', failed: e as Error };
    }
  };

  /** The categories Keap can fill, in the order the scan reports them. */
  const CATEGORIES = [
    'users',
    'custom_fields',
    'tags',
    'companies',
    'contacts',
    'pipelines',
    'opportunities',
    'calendars',
    'appointments',
    'tasks',
    'products',
    'invoices',
    'subscriptions',
    'files',
  ] as const;

  /** Said under a category's count when there is more to it than the number. */
  const NOTES: Readonly<Record<string, string>> = {
    calendars:
      'Keap keeps one calendar per person. Its appointments come across on one calendar here, each with who it was with; set its hours here once it arrives.',
    tasks:
      'Tasks and notes on a customer or an opportunity come across. A to-do on neither stays in Keap: there is nowhere here for it.',
    custom_fields:
      'The extra fields on your Keap contacts, companies and opportunities. Fields on orders and subscriptions stay with those records in the move report.',
    invoices: 'Keap’s orders, as invoices: what was billed, what was paid, and when.',
    subscriptions:
      'Each comes in as a plan, not started: Keap keeps billing it until you switch it over here.',
    files:
      'Files kept on your Keap contacts, copied onto each customer here. Keap’s count also takes in its own images and templates, which stay.',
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
    incremental: false,
    webhooks: false,
    stableIds: true,
    timestamps: { created: true, updated: true, deleted: false },
    mediaUrlTtlSeconds: null,
    limitations: ['Keap cannot be asked what changed, so this category is re-read and compared.'],
  });

  /** The pasted key, proved by reading with it (`connectWithToken`). */
  const connectWithKey = async (token: string): Promise<SourceConnection> => {
    const pasted = token.trim().replace(/^Bearer\s+/i, '');
    if (!pasted)
      throw new KeapError('Paste the key from Keap: Settings → API.', 400, 'token_missing');
    if (/\s/.test(pasted))
      throw new KeapError(
        'That looks like more than one value. Paste just the key.',
        400,
        'token_malformed',
      );

    /** Who the key is, asked the documented way first and Keap's other header second. */
    const whoAmI = async (secret: string) =>
      call<Record<string, unknown>>(secret, `${CRM}/v2/oauth/connect/userinfo`, 15_000);
    let secret = pasted;
    let me: Record<string, unknown> | null = null;
    try {
      me = await whoAmI(secret);
    } catch (e) {
      const err = e as KeapError;
      if (err.code === 'unauthorized') {
        try {
          me = await whoAmI(`${HEADER_KEY_PREFIX}${pasted}`);
          secret = `${HEADER_KEY_PREFIX}${pasted}`;
        } catch (e2) {
          if ((e2 as KeapError).code === 'unauthorized')
            throw new KeapError(
              'Keap did not accept that key. Copy it again from Settings → API in Keap — it is shown once, when it is made — and check it has not been revoked.',
              401,
              'token_rejected',
            );
          // Some other answer: the key may be fine and this one question not allowed. One contact decides.
        }
      } else if (!(e instanceof KeapError) || ![403, 404].includes(err.status)) throw e;
    }

    // Can it read customers? That is what a move is mostly made of.
    try {
      await call(secret, join(`${CRM}/v2/contacts`, { page_size: 1 }), 15_000);
    } catch (e) {
      const err = e as KeapError;
      if (err.code === 'unauthorized')
        throw new KeapError(
          'Keap did not accept that key. Copy it again from Settings → API in Keap and paste it here.',
          401,
          'token_rejected',
        );
      if (err.code === 'forbidden')
        throw new KeapError(
          'That key can’t read your Keap contacts. Make a Service Account Key (an admin can, under Settings → API), or a Personal Access Token as a user who can see every contact, and paste that.',
          403,
          'token_rejected',
        );
      throw e;
    }

    let displayName: string | null = null;
    try {
      const profile = await call<Record<string, unknown>>(
        secret,
        `${CRM}/v2/businessProfile`,
        15_000,
      );
      displayName = asString(profile['name']);
    } catch {
      // The business's name is a nicety: "Keap" says enough on every screen until the scan names it.
    }

    /**
     * The account's own id: the app (tenant) the key was made in, which is what one connection is. A key that
     * may not ask is given a fingerprint of itself instead — stable for that key, and saying nothing about it.
     */
    const tenant =
      asString(me?.['tenant_id']) ?? asString(me?.['app_name']) ?? asString(me?.['keap_id']);
    const accountId = tenant ?? `key-${checksum(pasted).slice(0, 16)}`;

    return {
      id: '',
      system: 'keap',
      installKind: 'location',
      authKind: 'private_token',
      externalAccountId: accountId,
      displayName,
      // A key never says what it may read. Empty is the honest answer; the scan finds out by asking.
      scopes: [],
      accessToken: secret,
      refreshToken: null,
      expiresAt: null,
    } satisfies SourceConnection;
  };

  /** The key as stored, and a plain refusal for a key Keap would not take. */
  const keyOf = (connection: SourceConnection) => connection.accessToken;

  return {
    system: 'keap',
    adapterVersion: KEAP_ADAPTER_VERSION,
    requestedScopes: [],

    authorizeUrl() {
      throw new KeapError(
        'Keap connects with a key here: make a Personal Access Token or Service Account Key in Keap under Settings → API, and paste it.',
        400,
        'not_configured',
      );
    },

    async exchangeCode() {
      throw new KeapError(
        'Keap connects with a key here, not a sign-in. Start again from Migrations and paste a key.',
        400,
        'not_configured',
      );
    },

    /**
     * A Personal Access Token or Service Account Key, pasted. Nothing is stored until it has read something real:
     * the account it belongs to (which also says what Keap calls the business), then one contact, because a key
     * that cannot read customers is not worth connecting. `accountId` is not asked for — the key is the account.
     */
    async connectWithToken(input) {
      try {
        return await connectWithKey(input.token);
      } catch (e) {
        // Out of requests while connecting: nothing is running yet to carry on by itself, so it says when to try.
        if (e instanceof SourceRateLimitError)
          throw new KeapError(
            `Keap says this key has used its requests for now. Try again in about ${waitWords(e.retryAfterMs)}.`,
            429,
            'rate_limited',
          );
        throw e;
      }
    },

    async refresh() {
      throw new KeapError(
        'A Keap key does not expire. If it has stopped working, make a new one in Keap under Settings → API and paste it again.',
        400,
        'reauth_required',
      );
    },

    /** One key is one Keap app, so there is one business to bring, named the way Keap names it. */
    async discoverScopes(connection) {
      const id = connection.externalAccountId ?? 'keap';
      try {
        const profile = await call<Record<string, unknown>>(
          keyOf(connection),
          `${CRM}/v2/businessProfile`,
          15_000,
        );
        const address = asObject(profile['address']);
        return [
          {
            externalScopeId: id,
            name: asString(profile['name']) ?? connection.displayName ?? 'Your Keap business',
            timezone: asString(profile['time_zone']),
            descriptor: {
              email: asString(profile['email']),
              phone: asString(profile['phone']),
              website: asString(profile['website']),
              address: Object.keys(address).length ? addressOf(address) : null,
              currency: asString(profile['currency_code']),
            },
          },
        ];
      } catch {
        return [{ externalScopeId: id, name: connection.displayName ?? 'Your Keap business' }];
      }
    },

    async inspectCapabilities(connection) {
      const secret = keyOf(connection);
      const categories: CategorySupport[] = [];
      for (const category of CATEGORIES) {
        const ceiling = releaseCapability(migrationCategory(category)?.release ?? 'next');
        const p = await probe(secret, category);
        categories.push(supportOf(category, p.capability ?? ceiling, p.quality));
      }
      return {
        system: 'keap',
        adapterVersion: KEAP_ADAPTER_VERSION,
        categories,
        // Keap's published limit for a key, kept under: 240 a minute, 30,000 a day.
        rateLimit: { requestsPerSecond: 3.5, burst: 10, dailyCap: 30_000 },
      };
    },

    async *scan(connection) {
      const secret = keyOf(connection);
      for (const category of CATEGORIES) {
        const cat = migrationCategory(category);
        if (!cat) continue;
        const p = await probe(secret, category);
        const findings: SourceFinding[] = [];
        if (p.refused)
          findings.push({
            code: 'access.scope_missing',
            capability: 'not_available',
            severity: 'action',
            summary: `Keap would not let this key read ${cat.label.toLowerCase()}.`,
            whatImports: 'Nothing from this category.',
            whatChanges:
              'The count is unknown, not zero: we asked and were refused, so we will not pretend there is nothing there.',
            recommendedAction:
              'In Keap, make a Service Account Key (Settings → API, as an admin), connect it from the Migrations page, then start the move again from there.',
          });
        if (p.failed) {
          const err = p.failed as KeapError;
          const ourFault = err.status === 400 || err.status === 422;
          findings.push({
            code: ourFault ? 'keap.request_refused' : 'keap.scan_failed',
            capability: releaseCapability(cat.release),
            severity: 'review',
            summary: ourFault
              ? `Keap refused the way we asked for ${cat.label.toLowerCase()}.`
              : `We could not count ${cat.label.toLowerCase()} this time.`,
            whatChanges: ourFault
              ? 'The count is unknown, not zero. Nothing is wrong with your account: the question we asked was wrong.'
              : 'Scanning again usually settles it.',
            recommendedAction: ourFault
              ? 'Tell us — this one is ours to fix, and the scan is safe to leave as it is meanwhile.'
              : null,
            detail: { message: err.message.slice(0, 200), status: err.status ?? null },
          });
        }
        yield {
          category,
          count: p.count,
          countQuality: p.quality,
          capability: p.capability ?? releaseCapability(cat.release),
          notes: p.refused
            ? 'This key was not given access to it.'
            : (NOTES[category] ?? (cat.release === 'ready' ? null : (cat.releaseNote ?? null))),
          findings,
        } satisfies InventoryResult;
      }
    },

    async list(connection, _scope, category, options) {
      const secret = keyOf(connection);
      switch (category) {
        case 'users':
          return userPage(secret, options);
        case 'custom_fields':
          return customFieldPage(secret);
        case 'tags':
          return simplePage(secret, `${CRM}/v2/tags`, 'tags', 'tag', options);
        case 'companies':
          return simplePage(
            secret,
            join(`${CRM}/v2/companies`, { fields: COMPANY_FIELDS, order_by: 'id asc' }),
            'companies',
            'company',
            options,
          );
        case 'contacts':
          return contactPage(secret, options);
        case 'pipelines':
          return pipelinePage(secret, options);
        case 'opportunities':
          return leadPage(secret, options);
        case 'calendars':
          return calendarPage(secret);
        case 'appointments':
          return appointmentPage(secret, options);
        case 'tasks':
          return taskPage(secret, options);
        case 'products':
          return productPage(secret, options);
        case 'invoices':
          return orderPage(secret, options);
        case 'subscriptions':
          return subscriptionPage(secret, options);
        case 'files':
          return filePage(secret, options);
        default:
          return { records: [], cursor: null, done: true };
      }
    },

    async getById(connection, _scope, objectType, objectId) {
      const url =
        objectType === 'contact'
          ? join(`${CRM}/v2/contacts/${encodeURIComponent(objectId)}`, { fields: CONTACT_FIELDS })
          : objectType === 'company'
            ? join(`${CRM}/v2/companies/${encodeURIComponent(objectId)}`, {
                fields: COMPANY_FIELDS,
              })
            : null;
      if (!url) return null;
      try {
        const raw = await call<Record<string, unknown>>(keyOf(connection), url);
        return toRecord(objectType, raw);
      } catch (e) {
        if ((e as KeapError).code === 'not_found') return null;
        throw e;
      }
    },

    /** The key, for a file's download from Keap, and for nowhere else. */
    mediaAuth(connection, _scope, locator) {
      let host = '';
      try {
        host = new URL(locator).host;
      } catch {
        return {};
      }
      return host === new URL(API_BASE).host ? authHeaders(keyOf(connection)) : {};
    },

    repeatBillStopSteps(bill) {
      const whose = bill.customerName ? `${bill.customerName}’s` : 'the customer’s';
      return `In Keap, open ${whose} contact record, go to their orders and subscriptions, find “${bill.planName}” and cancel it.`;
    },

    normalize(record, context) {
      switch (record.objectType) {
        case 'contact':
          return [contactEnvelope(record, context)];
        case 'company':
          return [companyEnvelope(record, context)];
        case 'user':
          return [userEnvelope(record, context)];
        case 'tag':
          return [tagEnvelope(record, context)];
        case 'custom_field':
          return customFieldEnvelope(record, context);
        case 'pipeline':
          return [pipelineEnvelope(record, context)];
        case 'opportunity':
          return [opportunityEnvelope(record, context)];
        case 'deal':
          return [dealEnvelope(record, context)];
        case 'calendar':
          return [calendarEnvelope(record, context)];
        case 'appointment':
          return [appointmentEnvelope(record, context)];
        case 'task':
          return [taskEnvelope(record, context)];
        case 'note':
          return [noteEnvelope(record, context)];
        case 'product':
          return [productEnvelope(record, context)];
        case 'order':
          return [orderEnvelope(record, context)];
        case 'subscription':
          return [subscriptionEnvelope(record, context)];
        case 'file':
          return [fileEnvelope(record, context)];
        default:
          return [];
      }
    },
  };
}

// ---------- the mappers ----------
// Each takes Keap's payload and gives back HandsFreeOS's shape. Whatever they do not use goes into
// `extensions.keap`, because a field quietly dropped is a field nobody finds out about until they need it.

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
    system: 'keap',
    adapterVersion: KEAP_ADAPTER_VERSION,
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
  extensions: Object.keys(extensions).length ? { keap: extensions } : {},
  warnings,
});

/** Fields a mapper has used; whatever is left over is kept rather than dropped. Our own `__` notes are not kept. */
const leftovers = (payload: Record<string, unknown>, used: readonly string[]) => {
  const rest: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(payload)) {
    if (used.includes(k) || k.startsWith('__')) continue;
    if (v === null || v === undefined || v === '') continue;
    if (Array.isArray(v) && v.length === 0) continue;
    rest[k] = v;
  }
  return rest;
};

const ref = (
  category: string,
  objectType: string,
  objectId: string | null,
  role: string,
  required = false,
): CanonicalEnvelope['relationships'] =>
  objectId ? [{ category, objectType, objectId, role, required }] : [];

/** The phone number to keep: the international form when Keap worked one out, else as typed. */
const numberOf = (p: Record<string, unknown>): string | null =>
  (asString(p['number_e164']) ?? asString(p['number']))?.slice(0, 40) ?? null;

/**
 * Whether a customer may be emailed, from what Keap keeps on the address. Keap's own word for an address that must
 * not be marketed to is "non-marketable"; an unsubscribe, a bounce, a spam complaint and a lockdown all say no.
 * Anything Keap says yes to is a yes; anything it is unsure of stays unknown here, the careful reading.
 */
function emailConsent(e: Record<string, unknown> | undefined) {
  if (!e) return { channel: 'email' as const, state: 'unknown' as const };
  const status = (asString(e['email_opt_status']) ?? asString(e['opt_status']) ?? '')
    .toLowerCase()
    .replace(/[\s_-]/g, '');
  const no =
    /nonmarketable|unsubscribed|optout|optedout|bounce|spam|lockdown|invalid|unengaged/.test(
      status,
    );
  const yes =
    e['is_opt_in'] === true ||
    /^(optin|optedin|marketable|confirmed|singleoptin|doubleoptin)$/.test(status);
  return {
    channel: 'email' as const,
    state: no ? ('opted_out' as const) : yes ? ('opted_in' as const) : ('unknown' as const),
    reason: asString(e['opt_in_reason'])?.slice(0, 200) ?? null,
  };
}

/**
 * A record's custom values, by the key its field came across with. Keap names each value's field by the field's id
 * within one model (`FIELD_ID_PREFIX` keeps the models apart). A value whose field did not come across is left out
 * and said once: custom info comes only with Custom fields (the owner, 2026-11-23).
 */
function customValues(
  p: Record<string, unknown>,
  context: MappingContext,
  on: 'contact' | 'company' | 'lead',
  warnings: Warning[],
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  let missing = false;
  for (const f of asList(p['custom_fields'])) {
    const id = asString(f['id']);
    const value = f['content'] ?? f['value'];
    if (!id || value === null || value === undefined || value === '') continue;
    const known = context.customFields.get(`${FIELD_ID_PREFIX[on]}${id}`);
    if (known) out[known.key] = value;
    else missing = true;
  }
  if (missing)
    warnings.push({
      code: 'mapping.unknown_custom_field',
      field: 'customFields',
      message: `${on === 'contact' ? 'Customers’' : on === 'company' ? 'Companies’' : 'Leads’'} custom info was left out, because Custom fields wasn’t ticked. Tick it on your next move to bring it.`,
    });
  return out;
}

const CONTACT_USED = [
  'id',
  'given_name',
  'family_name',
  'preferred_name',
  'company',
  'email_addresses',
  'phone_numbers',
  'addresses',
  'owner_id',
  'tag_ids',
  'custom_fields',
  'time_zone',
  'website',
  'notes',
  'create_time',
  'update_time',
];

function contactEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const warnings: Warning[] = [];
  const firstName = nameCase(asString(p['given_name']))?.slice(0, 120) ?? null;
  const lastName = nameCase(asString(p['family_name']))?.slice(0, 120) ?? null;

  const emails = asList(p['email_addresses']);
  const phones = asList(p['phone_numbers']);
  const mainEmail = mainOf(emails, 'EMAIL1');
  const mainPhone = mainOf(phones, 'PHONE1');
  const email = asString(mainEmail?.['email'])?.slice(0, 320) ?? null;
  const phone = mainPhone ? numberOf(mainPhone) : null;
  const endpoints: {
    kind: 'phone' | 'email';
    value: string;
    primary: boolean;
    label: string | null;
  }[] = [];
  for (const e of emails) {
    const value = asString(e['email']);
    if (value)
      endpoints.push({
        kind: 'email',
        value: value.slice(0, 320),
        primary: e === mainEmail,
        label: asString(e['field'])?.slice(0, 60) ?? null,
      });
  }
  for (const ph of phones) {
    const value = numberOf(ph);
    if (value)
      endpoints.push({
        kind: 'phone',
        value,
        primary: ph === mainPhone,
        label: (asString(ph['type']) ?? asString(ph['field']))?.slice(0, 60) ?? null,
      });
  }

  const addresses = asList(p['addresses']);
  const mainAddress = mainOf(addresses, 'BILLING');

  const customFields = customValues(p, context, 'contact', warnings);
  /**
   * Keap's "Person notes" box is a standard field people write a lot in, and a customer here has no box like it.
   * Given under a name no field here has, it lands in the customer's notes as "Notes in Keap: …", which is where
   * somebody looking for it would look.
   */
  const personNotes = plainText(p['notes']);
  if (personNotes) customFields['Notes in Keap'] = personNotes.slice(0, 4000);

  const company = asObject(p['company']);
  const companyId = asString(company['id']);
  const tagNames = Array.isArray(p['__tagNames']) ? (p['__tagNames'] as string[]) : [];
  const tagIds = Array.isArray(p['tag_ids']) ? p['tag_ids'] : [];
  if (tagIds.length > tagNames.length)
    warnings.push({
      code: 'mapping.tags_not_named',
      field: 'tag_ids',
      message:
        'Some of this customer’s Keap tags could not be read by name, so they did not come across. The tag ids are kept with the record.',
    });

  return envelopeOf(
    record,
    context,
    'contact',
    'contacts',
    {
      firstName,
      lastName,
      fullName:
        [firstName, lastName].filter(Boolean).join(' ') ||
        nameCase(asString(p['preferred_name']))?.slice(0, 240) ||
        null,
      companyName: asString(company['company_name'])?.slice(0, 200) ?? null,
      website: asString(p['website'])?.slice(0, 400) ?? null,
      email,
      phone,
      endpoints: endpoints.slice(0, 50),
      address: mainAddress ? addressOf(mainAddress) : null,
      timezone: asString(p['time_zone'])?.slice(0, 60) ?? null,
      source: null,
      tags: [...new Set(tagNames.map((t) => t.slice(0, 60)))].slice(0, 200),
      customFields,
      consent: [emailConsent(mainEmail)],
    },
    {
      ...leftovers(p, CONTACT_USED),
      ...(tagIds.length > tagNames.length ? { tag_ids: tagIds } : {}),
      ...(addresses.length > 1 ? { addresses } : {}),
    },
    warnings,
    [
      ...ref('users', 'user', asString(p['owner_id']), 'owner'),
      ...ref('companies', 'company', companyId, 'company'),
    ],
  );
}

const COMPANY_USED = [
  'id',
  'company_name',
  'custom_fields',
  'email_address',
  'phone_number',
  'website',
  'address',
  'create_time',
  'update_time',
];

function companyEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const name = asString(p['company_name']) ?? asString(p['name']);
  const address = asObject(p['address']);
  const warnings: Warning[] = name
    ? []
    : [
        {
          code: 'mapping.company_without_name',
          field: 'company_name',
          message: 'This company had no name in Keap.',
        },
      ];
  const customFields = customValues(p, context, 'company', warnings);
  return envelopeOf(
    record,
    context,
    'company',
    'companies',
    {
      name: (name ?? 'Unnamed company').slice(0, 200),
      email: asString(asObject(p['email_address'])['email'])?.slice(0, 320) ?? null,
      phone: numberOf(asObject(p['phone_number'])),
      website: asString(p['website'])?.slice(0, 400) ?? null,
      address: Object.keys(address).length ? addressOf(address) : null,
      tags: [],
      customFields,
    },
    leftovers(p, COMPANY_USED),
    warnings,
  );
}

function userEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const email =
    asString(mainOf(asList(p['email_addresses']), 'EMAIL1')?.['email']) ??
    asString(p['email_address']) ??
    asString(p['email']);
  const phone = mainOf(asList(p['phone_numbers']), 'PHONE1');
  const status = (asString(p['status']) ?? 'active').toLowerCase();
  return envelopeOf(
    record,
    context,
    'user_identity',
    'users',
    {
      firstName: asString(p['given_name'])?.slice(0, 120) ?? null,
      lastName: asString(p['family_name'])?.slice(0, 120) ?? null,
      email: email?.slice(0, 320) ?? null,
      phone: phone ? numberOf(phone) : null,
      // Keap's roles are admin or not; "admin" is matched to the nearest here, never upwards.
      roleName: p['admin'] === true ? 'admin' : 'user',
      active: status === 'active',
    },
    leftovers(p, [
      'id',
      'given_name',
      'family_name',
      'email_addresses',
      'email_address',
      'email',
      'phone_numbers',
      'admin',
      'status',
    ]),
    [],
  );
}

function tagEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  return envelopeOf(
    record,
    context,
    'tag',
    'tags',
    { name: (asString(p['name']) ?? 'Unnamed tag').slice(0, 60), color: null },
    leftovers(p, ['id', 'name']),
    [],
  );
}

/** Keap's field types, as far as they map. Anything else comes across as text, said and kept. */
const FIELD_TYPES: Readonly<Record<string, string>> = {
  TEXT: 'text',
  NAME: 'text',
  SOCIAL_SECURITY_NUMBER: 'text',
  STATE: 'text',
  TEXT_AREA: 'long_text',
  WHOLE_NUMBER: 'number',
  DECIMAL_NUMBER: 'number',
  PERCENT: 'number',
  YEAR: 'number',
  MONTH: 'number',
  DAY_OF_WEEK: 'number',
  CURRENCY: 'money',
  PHONE_NUMBER: 'phone',
  PHONE: 'phone',
  EMAIL: 'email',
  WEBSITE: 'url',
  DATE: 'date',
  DATE_TIME: 'datetime',
  YES_NO: 'boolean',
  DROPDOWN: 'choice',
  RADIO: 'choice',
  DRILLDOWN: 'choice',
  LIST_BOX: 'multi_choice',
  MULTI_SELECT: 'multi_choice',
  USER: 'text',
  USER_LIST_BOX: 'text',
};

function customFieldEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope[] {
  const p = record.payload;
  const raw = (asString(p['field_type']) ?? '').toUpperCase().replace(/[\s-]/g, '_');
  const type = FIELD_TYPES[raw];
  const label = asString(p['label']) ?? asString(p['field_name']) ?? 'Unnamed field';
  const options = asList(p['options'])
    .map((o) => asString(o['label']) ?? asString(o['id']))
    .filter((o): o is string => !!o)
    .map((o) => o.slice(0, 200))
    .slice(0, 500);
  return [
    envelopeOf(
      record,
      context,
      'custom_field',
      'custom_fields',
      {
        name: label.slice(0, 1000),
        key: (asString(p['fieldKey']) ?? record.objectId).slice(0, 1000),
        type: type ?? 'text',
        options,
        required: false,
        position: Math.min(10_000, Math.max(0, Number(p['__position'] ?? 0) || 0)),
        appliesTo: (['company', 'lead'] as const).find((t) => t === p['__appliesTo']) ?? 'contact',
      },
      leftovers(p, ['id', 'label', 'field_name', 'field_type', 'options', 'fieldKey', 'dataType']),
      type
        ? []
        : [
            {
              code: 'mapping.unknown_field_type',
              field: 'field_type',
              message: `"${raw || 'unknown'}" is a Keap field type we have no match for, so it comes across as plain text and the original is kept.`,
            },
          ],
    ),
  ];
}

/**
 * What a stage means, read from its name: Keap's classic stages carry no meaning of their own, and a board here
 * says winning with the stage. Only names that cannot mean anything else.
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
  const classic = p['__classic'] === true;
  const stages = asList(p['stages'])
    .map((st, i) => {
      const name = asString(st['name']) ?? asString(st['stage_name']) ?? `Stage ${i + 1}`;
      const id = asString(st['id']) ?? asString(st['stage_id']);
      const order = Number(st['stage_order'] ?? st['order'] ?? st['position'] ?? i);
      return {
        name: name.slice(0, 60),
        kind: STAGE_KIND(name),
        position: Math.max(0, Math.min(1000, Number.isFinite(order) ? Math.round(order) : i)),
        sourceId: id ? (classic ? id : `deals-${id}`) : null,
      };
    })
    .sort((a, b) => a.position - b.position)
    .map((s, i) => ({ ...s, position: i }))
    .slice(0, 100);
  return envelopeOf(
    record,
    context,
    'pipeline',
    'pipelines',
    {
      name: (asString(p['name']) ?? 'Pipeline').slice(0, 80),
      // The classic board first, then the newer ones in Keap's order.
      position: classic ? 0 : 1,
      stages,
    },
    leftovers(p, ['id', 'name', 'stages']),
    [],
  );
}

function opportunityEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const stage = asObject(p['stage']);
  const stageName = asString(stage['name']) ?? '';
  const stageId = asString(stage['id']) ?? asString(p['stage_id']);
  const kind = STAGE_KIND(stageName);
  const status = kind === 'won' ? 'won' : kind === 'lost' ? 'lost' : 'open';
  const contact = asObject(p['contact']);
  const contactId = asString(contact['id']) ?? asString(p['contact_id']);
  const owner = asString(asObject(p['user'])['id']) ?? asString(p['user_id']);
  // What it was worth: the high end of what Keap projected, which is what a pipeline's total adds up.
  const value = cents(p['projected_revenue_high']) || cents(p['projected_revenue_low']);
  const reasons = asObject(stage['reasons']);
  const notes = [asString(p['opportunity_notes']), asString(p['next_action_notes'])]
    .filter(Boolean)
    .join('\n');
  const warnings: Warning[] = [];
  const customFields = customValues(p, context, 'lead', warnings);
  return envelopeOf(
    record,
    context,
    'lead',
    'opportunities',
    {
      title: (asString(p['opportunity_title']) ?? asString(p['title']) ?? 'Lead').slice(0, 160),
      valueCents: Math.min(value, 1_000_000_000_000),
      status,
      source: asString(p['lead_source'])?.slice(0, 200) ?? null,
      sourceStageId: stageId,
      expectedCloseOn: day(p['estimated_close_time'] ?? p['estimated_close_date']),
      stageEnteredAt:
        iso(p['stage_entrance_time']) ?? record.sourceCreatedAt?.toISOString() ?? null,
      closedAt: status === 'open' ? null : (record.sourceUpdatedAt?.toISOString() ?? null),
      lostReason:
        status === 'lost'
          ? ((asString(reasons['lost']) ?? asString(p['objection']))?.slice(0, 300) ?? null)
          : null,
      customFields,
    },
    {
      ...leftovers(p, [
        'id',
        'custom_fields',
        'opportunity_title',
        'title',
        'stage',
        'stage_id',
        'contact',
        'contact_id',
        'user',
        'user_id',
        'projected_revenue_high',
        'projected_revenue_low',
        'lead_source',
        'estimated_close_time',
        'estimated_close_date',
        'stage_entrance_time',
        'created_time',
        'last_updated_time',
        'opportunity_notes',
        'next_action_notes',
      ]),
      ...(notes ? { notes } : {}),
    },
    warnings,
    [
      ...ref('contacts', 'contact', contactId, 'contact', true),
      ...ref('pipelines', 'pipeline', CLASSIC_PIPELINE_ID, 'pipeline', true),
      ...ref('users', 'user', owner, 'owner'),
    ],
  );
}

const DEAL_STATUS: Readonly<Record<string, 'open' | 'won' | 'lost' | 'abandoned'>> = {
  open: 'open',
  active: 'open',
  in_progress: 'open',
  won: 'won',
  closed_won: 'won',
  lost: 'lost',
  closed_lost: 'lost',
  abandoned: 'abandoned',
};

function dealEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const raw = (asString(p['status']) ?? 'open').toLowerCase().replace(/[\s-]/g, '_');
  const status = DEAL_STATUS[raw] ?? 'open';
  const contactIds = Array.isArray(p['contact_ids']) ? p['contact_ids'].map(String) : [];
  const owners = Array.isArray(p['owner_ids']) ? p['owner_ids'].map(String) : [];
  const stageId = asString(p['stage_id']);
  const value = asObject(p['value']);
  return envelopeOf(
    record,
    context,
    'lead',
    'opportunities',
    {
      title: (asString(p['name']) ?? 'Deal').slice(0, 160),
      valueCents: Math.min(cents(value['amount'] ?? p['value']), 1_000_000_000_000),
      status,
      source: null,
      sourceStageId: stageId ? `deals-${stageId}` : null,
      expectedCloseOn: day(p['estimated_close_time']),
      stageEnteredAt: iso(p['stage_assignment_time']),
      closedAt: status === 'open' ? null : iso(p['closed_time']),
      lostReason: null,
    },
    {
      ...leftovers(p, [
        'id',
        'name',
        'status',
        'contact_ids',
        'owner_ids',
        'stage_id',
        'value',
        'estimated_close_time',
        'stage_assignment_time',
        'closed_time',
      ]),
      ...(contactIds.length > 1 ? { otherContactIds: contactIds.slice(1) } : {}),
    },
    raw && !DEAL_STATUS[raw]
      ? [
          {
            code: 'mapping.unknown_lead_status',
            field: 'status',
            message: `"${raw}" is not a state HandsFreeOS keeps for a lead, so it comes across as still open and the original is kept.`,
          },
        ]
      : [],
    [
      ...ref('contacts', 'contact', contactIds[0] ?? null, 'contact', true),
      ...ref('pipelines', 'pipeline', asString(p['__pipelineId']), 'pipeline', true),
      ...ref('users', 'user', owners[0] ?? null, 'owner'),
    ],
  );
}

function calendarEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  return envelopeOf(
    record,
    context,
    'calendar',
    'calendars',
    {
      name: (asString(record.payload['name']) ?? 'Keap appointments').slice(0, 120),
      description: 'Appointments brought across from Keap.',
      timezone: context.timezone,
      minutes: 60,
      active: true,
    },
    {},
    [],
  );
}

function appointmentEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const startsAt =
    asDate(p['start_time'] ?? p['start_date']) ?? record.sourceCreatedAt ?? new Date();
  const ends = asDate(p['end_time'] ?? p['end_date']);
  const endsAt =
    ends && ends.getTime() > startsAt.getTime()
      ? ends
      : new Date(startsAt.getTime() + 60 * 60 * 1000);
  const user = p['user'];
  const owner =
    asString(p['user_id']) ??
    asString(p['assigned_to_user_id']) ??
    (typeof user === 'object' ? asString(asObject(user)['id']) : asString(user));
  const done = p['completed'] === true;
  const cancelled = /cancel/i.test(asString(p['status']) ?? '');
  return envelopeOf(
    record,
    context,
    'appointment',
    'appointments',
    {
      title: (asString(p['title']) ?? 'Appointment').slice(0, 200),
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
      status: cancelled
        ? 'cancelled'
        : done || endsAt.getTime() < Date.now()
          ? 'completed'
          : 'scheduled',
      notes: plainText(p['description'] ?? p['notes'])?.slice(0, 5000) ?? null,
      where: asString(p['location'])?.slice(0, 500) ?? null,
    },
    leftovers(p, [
      'id',
      'title',
      'start_time',
      'start_date',
      'end_time',
      'end_date',
      'description',
      'notes',
      'location',
      'contact_id',
      'user_id',
      'assigned_to_user_id',
      'user',
      'calendarId',
      'create_time',
      'update_time',
      'last_updated',
      'date_created',
    ]),
    ends
      ? []
      : [
          {
            code: 'mapping.appointment_length_assumed',
            field: 'end_time',
            message:
              'Keap did not say how long this appointment was, so it comes across as an hour and the original is kept.',
          },
        ],
    [
      ...ref('calendars', 'calendar', CALENDAR_ID, 'calendar', true),
      ...ref('contacts', 'contact', asString(p['contact_id']), 'contact'),
      ...ref('users', 'user', owner, 'owner'),
    ],
  );
}

function taskEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  // Keap says `completed` outright; an older row that leaves it off is done when it has a day it was done.
  const done =
    typeof p['completed'] === 'boolean' ? p['completed'] : !!asDate(p['completion_time']);
  return envelopeOf(
    record,
    context,
    'task',
    'tasks',
    {
      title: (asString(p['title']) ?? 'Task').slice(0, 200),
      notes: plainText(p['description'])?.slice(0, 10_000) ?? null,
      dueAt: iso(p['due_time'] ?? p['due_date']),
      doneAt: done
        ? (iso(p['completion_time'] ?? p['completion_date']) ??
          (record.sourceUpdatedAt ?? new Date()).toISOString())
        : null,
    },
    leftovers(p, [
      'id',
      'title',
      'description',
      'due_time',
      'due_date',
      'completed',
      'completion_time',
      'completion_date',
      'assigned_to_user_id',
      'contact_id',
      'opportunity_id',
      'create_time',
      'modification_time',
    ]),
    [],
    [
      ...ref('contacts', 'contact', record.parentObjectId ?? null, 'contact', !p['opportunity_id']),
      ...ref('opportunities', 'opportunity', asString(p['opportunity_id']), 'lead'),
      ...ref('users', 'user', asString(p['assigned_to_user_id']), 'owner'),
    ],
  );
}

function noteEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const title = asString(p['title']);
  const text = plainText(p['text'] ?? p['body']);
  // A note's title is often the whole of it ("Called, left a message"); with words under it, it heads them.
  const body = [title, text]
    .filter(Boolean)
    .join(title && text ? '\n' : '')
    .slice(0, 10_000);
  const author =
    asString(p['created_by_user_id']) ??
    asString(asObject(p['assigned_to_user'])['id']) ??
    asString(p['user_id']);
  return envelopeOf(
    record,
    context,
    'note',
    'tasks',
    {
      body: body || '(empty note)',
      occurredAt: (record.sourceCreatedAt ?? new Date()).toISOString(),
    },
    leftovers(p, [
      'id',
      'title',
      'text',
      'body',
      'contact_id',
      'created_by_user_id',
      'assigned_to_user',
      'user_id',
      'create_time',
      'update_time',
    ]),
    [],
    [
      ...ref('contacts', 'contact', record.parentObjectId ?? null, 'contact', true),
      ...ref('users', 'user', author, 'owner'),
    ],
  );
}

/** The most a choice may add or take off here, and how many one option holds (core's money/options.ts). */
const MAX_BUMP_CENTS = 10_000_000;
const MAX_CHOICES = 40;

function productEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const name = (asString(p['name']) ?? asString(p['product_name']) ?? 'Product').slice(0, 200);
  const warnings: Warning[] = [];
  /**
   * Keap's options (Size, Color) each list their values with what each adds to the price. Here a product holds up
   * to three options of up to forty choices, so those come across as they were; a value that took money off, or
   * added more than a choice may, is kept beside the product and said.
   */
  const options: { name: string; choices: { label: string; priceCents: number }[] }[] = [];
  for (const o of asList(p['options'])) {
    if (options.length >= 3) break;
    const values = asList(o['values'] ?? o['option_values']);
    const choices = values
      .map((v) => ({
        label: (asString(v['label']) ?? asString(v['name']) ?? '').slice(0, 60),
        priceCents: Math.round(dollars(v['price_adjustment'] ?? v['price']) * 100),
      }))
      .filter((c) => c.label && Math.abs(c.priceCents) <= MAX_BUMP_CENTS);
    const seen = new Set<string>();
    const distinct = choices.filter((c) => {
      const k = c.label.toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    const optionName = (asString(o['label']) ?? asString(o['name']) ?? 'Option').slice(0, 40);
    if (distinct.length === 0) continue;
    if (distinct.length < values.length)
      warnings.push({
        code: 'mapping.option_values_left',
        field: 'options',
        message: `Some of “${optionName}”’s values on “${name}” couldn’t be a choice here, and are kept beside it.`,
      });
    options.push({ name: optionName, choices: distinct.slice(0, MAX_CHOICES) });
  }
  const plans = asList(p['subscription_plans']);
  if (plans.length > 0)
    warnings.push({
      code: 'mapping.subscription_plans_kept',
      field: 'subscription_plans',
      message: `“${name}” had ${plans.length} subscription ${plans.length === 1 ? 'plan' : 'plans'} in Keap. The product comes across at its own price; each customer’s subscription comes across as a plan of its own.`,
    });
  return envelopeOf(
    record,
    context,
    'product',
    'products',
    {
      name,
      description:
        (plainText(p['short_description']) ?? plainText(p['description']))?.slice(0, 2000) ?? null,
      unitPriceCents: cents(p['price'] ?? p['product_price']),
      unitLabel: 'each',
      taxable: p['taxable'] !== false,
      active: p['active'] !== false && p['status'] !== 0,
      options,
    },
    leftovers(p, [
      'id',
      'name',
      'product_name',
      'short_description',
      'description',
      'price',
      'product_price',
      'taxable',
      'active',
      'options',
      'create_time',
      'update_time',
    ]),
    warnings,
  );
}

const ORDER_STATUS: Readonly<Record<string, 'draft' | 'sent' | 'partly_paid' | 'paid' | 'void'>> = {
  draft: 'draft',
  paid: 'paid',
  unpaid: 'sent',
  partial: 'partly_paid',
  partially_paid: 'partly_paid',
  void: 'void',
  voided: 'void',
  cancelled: 'void',
  canceled: 'void',
  refunded: 'paid',
};

/** Lines Keap keeps on an order that are not something bought: the tax, and money taken off. */
const TAX_LINES = new Set(['TAX']);
const OFF_LINES = new Set(['DISCOUNT', 'SPECIAL', 'PROMO', 'COUPON']);

function orderEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const items = asList(p['order_items']);
  const total = cents(p['total']);
  const paid = Math.min(cents(p['total_paid']), total);
  const due = cents(p['total_due']);
  const raw = (asString(p['status']) ?? '').toLowerCase().replace(/[\s-]/g, '_');
  /**
   * What the money says beats what the status word says: an order Keap calls unpaid with all of it paid is paid
   * here, and one with some paid is partly paid. A draft and a void stay what they are.
   */
  const named = ORDER_STATUS[raw];
  const status =
    named === 'draft' || named === 'void'
      ? named
      : total > 0 && paid >= total
        ? 'paid'
        : paid > 0 && (due > 0 || paid < total)
          ? 'partly_paid'
          : total === 0 && named === 'paid'
            ? 'paid'
            : (named ?? 'sent');
  let taxCents = 0;
  let discountCents = 0;
  const lines: {
    name: string;
    description: string | null;
    quantity: number;
    unitLabel: string;
    unitPriceCents: number;
    taxable: boolean;
  }[] = [];
  const productIds = new Set<string>();
  for (const it of items) {
    const kind = (asString(it['item_type']) ?? asString(it['type']) ?? 'PRODUCT').toUpperCase();
    const quantity = Math.max(0.001, Number(it['quantity'] ?? 1) || 1);
    const unit = dollars(it['price_per_unit'] ?? it['price']);
    const lineTotal = Math.round(unit * quantity * 100);
    if (TAX_LINES.has(kind)) {
      taxCents += Math.max(0, lineTotal);
      continue;
    }
    if (OFF_LINES.has(kind) || unit < 0) {
      discountCents += Math.abs(lineTotal);
      continue;
    }
    const product = asObject(it['product']);
    const productId = asString(product['id']) ?? asString(it['product_id']);
    if (productId) productIds.add(productId);
    lines.push({
      name: (asString(it['name']) ?? asString(product['name']) ?? 'Item').slice(0, 200),
      description: (asString(it['description']) ?? asString(it['notes']))?.slice(0, 2000) ?? null,
      quantity,
      unitLabel: 'each',
      unitPriceCents: Math.max(0, Math.round(unit * 100)),
      taxable: product['taxable'] !== false,
    });
    const off = cents(asObject(it['discount'])['amount'] ?? it['discount']);
    if (off > 0) discountCents += off;
  }
  const subtotal = lines.reduce((s, l) => s + Math.round(l.unitPriceCents * l.quantity), 0);
  const contact = asObject(p['contact']);
  const contactId = asString(contact['id']) ?? asString(p['contact_id']);
  const title = asString(p['title']);
  return envelopeOf(
    record,
    context,
    'invoice',
    'invoices',
    {
      customerEmail: asString(contact['email'])?.slice(0, 320) ?? null,
      customerPhone: null,
      number: (asString(p['invoice_number']) ?? record.objectId).slice(0, 40),
      title: title?.slice(0, 200) ?? null,
      notes: asString(p['notes'])?.slice(0, 5000) ?? null,
      status,
      currency: currencyOf(p['total'], p['total_paid']),
      subtotalCents: Math.min(subtotal || total, 100_000_000_000),
      discountCents: Math.min(discountCents, 100_000_000_000),
      taxCents: Math.min(taxCents, 100_000_000_000),
      totalCents: total,
      paidCents: paid,
      paidAt:
        paid > 0 ? (iso(p['__paidAt']) ?? record.sourceUpdatedAt?.toISOString() ?? null) : null,
      issuedAt:
        iso(p['order_time'] ?? p['creation_time']) ?? record.sourceCreatedAt?.toISOString() ?? null,
      dueOn: day(p['due_date']),
      terms: asString(p['terms'])?.slice(0, 2000) ?? null,
      lines: lines.slice(0, 200),
      purpose: 'standard',
    },
    leftovers(p, [
      'id',
      'invoice_number',
      'title',
      'notes',
      'status',
      'total',
      'total_paid',
      'total_due',
      'order_items',
      'contact',
      'contact_id',
      'order_time',
      'creation_time',
      'modification_time',
      'due_date',
      'terms',
    ]),
    [],
    [
      ...ref('contacts', 'contact', contactId, 'contact', true),
      ...[...productIds].slice(0, 100).flatMap((id) => ref('products', 'product', id, 'product')),
    ],
  );
}

const PLAN_CYCLE: Readonly<Record<string, 'day' | 'week' | 'month' | 'year'>> = {
  day: 'day',
  daily: 'day',
  week: 'week',
  weekly: 'week',
  month: 'month',
  monthly: 'month',
  year: 'year',
  yearly: 'year',
  annually: 'year',
};

function subscriptionEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const cycle =
    PLAN_CYCLE[
      (asString(p['billing_cycle']) ?? asString(p['cycle_type']) ?? 'month').toLowerCase()
    ] ?? 'month';
  const every = Math.max(
    1,
    Math.min(36, Math.round(Number(p['billing_frequency'] ?? p['frequency'] ?? 1)) || 1),
  );
  const ended =
    p['active'] === false || /inactive|cancel|stopped|ended/i.test(asString(p['status']) ?? '');
  const warnings: Warning[] =
    cycle === 'day' || cycle === 'week'
      ? [
          {
            code: 'mapping.plan_interval_narrowed',
            field: 'billing_cycle',
            message: `This plan billed every ${every > 1 ? `${every} ` : ''}${cycle}${every > 1 ? 's' : ''} in Keap; plans here run by the month, so it shows monthly.`,
          },
        ]
      : [];
  const quantity = Math.max(1, Number(p['quantity'] ?? 1) || 1);
  const name = asString(p['__productName']) ?? asString(p['subscription_plan_name']) ?? 'Plan';
  return envelopeOf(
    record,
    context,
    'subscription',
    'subscriptions',
    {
      customerEmail: null,
      customerPhone: null,
      planName: (quantity > 1 ? `${name} × ${quantity}` : name).slice(0, 160),
      priceCents: cents(p['billing_amount']),
      interval: cycle === 'year' ? 'year' : 'month',
      intervalCount: cycle === 'day' || cycle === 'week' ? 1 : every,
      status: ended ? 'cancelled' : 'active',
      startedOn: day(p['start_date']),
      currentPeriodStart: day(p['last_bill_date']),
      currentPeriodEnd: day(p['next_bill_date']),
      nextBillingOn: ended ? null : day(p['next_bill_date']),
      cancelledAt: ended
        ? (iso(p['end_date']) ?? record.sourceUpdatedAt?.toISOString() ?? null)
        : null,
      externalId: record.objectId,
      // Keap charges a card on file when the plan says so; otherwise it raises an order each time to be paid.
      collection: p['auto_charge'] === false ? 'invoice' : 'card',
      taxable: typeof p['allow_tax'] === 'boolean' ? p['allow_tax'] : null,
    },
    leftovers(p, [
      'id',
      'billing_cycle',
      'cycle_type',
      'billing_frequency',
      'frequency',
      'active',
      'status',
      'quantity',
      'subscription_plan_name',
      'billing_amount',
      'start_date',
      'last_bill_date',
      'next_bill_date',
      'end_date',
      'auto_charge',
      'allow_tax',
      'contact_id',
      'product_id',
      'modification_time',
    ]),
    warnings,
    [
      ...ref('contacts', 'contact', asString(p['contact_id']), 'contact', true),
      ...ref('products', 'product', asString(p['product_id']), 'product'),
    ],
  );
}

/**
 * A file kept on a contact, as the engine's file record: where its bytes are (Keap's download, which `mediaAuth`
 * signs), its name, and when it was put there. The copier works out what kind of file it is from what comes back.
 */
function fileEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const size = Number(p['file_size']);
  return envelopeOf(
    record,
    context,
    'file',
    'files',
    {
      url: `${CRM}/v2/files/${encodeURIComponent(record.objectId)}:data`,
      name: (asString(p['file_name']) ?? `Keap file ${record.objectId}`).slice(0, 300),
      mime: null,
      sizeBytes: Number.isFinite(size) && size >= 0 ? Math.round(size) : null,
      addedAt: iso(p['created_time'] ?? p['create_time']),
    },
    leftovers(p, ['id', 'file_name', 'file_size', 'contact_id', 'created_time', 'updated_time']),
    [],
    ref('contacts', 'contact', asString(p['contact_id']), 'contact', true),
  );
}
