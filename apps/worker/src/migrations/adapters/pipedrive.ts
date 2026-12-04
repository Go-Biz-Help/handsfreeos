/**
 * Reading Pipedrive.
 *
 * This is the only file in HandsFreeOS that knows what a Pipedrive payload looks like. Everything past
 * `normalize` is the canonical shape, the same one GoHighLevel's adapter hands over, and the import engine
 * cannot tell the two apart.
 *
 * **One door.** A business connects Pipedrive with its personal API token (Settings → Personal preferences →
 * API). The token is the person's own: it sees what that person may see, it reaches one company, it never
 * expires and it says nothing about what it may read. So nothing here asks for an account id, and the scan
 * says so out loud when the token's owner is not an admin, because an admin's token is the one that sees
 * everybody's records.
 *
 * **Two API versions, on purpose.** Pipedrive retired the v1 lists of people, organizations, deals,
 * activities, products, pipelines and stages in 2026; those are read from v2 (`/api/v2`, cursor paging, up to
 * 500 a page). Notes, files, users and the Leads Inbox have no v2 list, so those stay on v1 (`/v1`, start and
 * limit paging). Both take the token in the `x-api-token` header, never in the address, so it never lands in
 * a log line.
 *
 * **What maps where.**
 *   - People → contacts, organizations → companies, with their labels as tags and their custom fields.
 *   - Pipelines and their stages → pipelines. Deals (and archived deals) → leads in their stage.
 *   - The Leads Inbox → leads too, in a pipeline of their own called "Leads Inbox", because a lead here
 *     always lives on a board.
 *   - Activities that are meetings at a time of day → appointments, on one calendar made for them. Every
 *     other activity (calls, tasks, deadlines, emails to send) → a task. Notes → notes on the timeline.
 *   - Products → products, at their first price.
 *   - Files on a person, organization, deal or lead → files on that record.
 *
 * In Pipedrive a deal can sit on an organization with nobody named, and an activity or a note can hang off a
 * deal, a lead or an organization alone. Here a lead may belong to a company, and a task or a note to a lead
 * or a company, so each keeps every link it has. The walk adds the one thing Pipedrive leaves out: the person
 * on the deal or lead an activity or note hangs off, so it shows on that customer too. It never guesses a
 * customer from an organization's people.
 *
 * Nothing here writes to Pipedrive. Every call is a GET.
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
import { htmlToText, nameCase } from './gohighlevel';

export const PIPEDRIVE_ADAPTER_VERSION = '1.0.0';
const SYSTEM = 'pipedrive';

const API_ORIGIN = 'https://api.pipedrive.com';
const V1 = `${API_ORIGIN}/v1`;
const V2 = `${API_ORIGIN}/api/v2`;

/** v2 lists take up to 500 a page; v1's files list stops at 100 and the others at 500. */
const V2_PAGE = 500;
const V1_PAGE = 500;
const FILES_PAGE = 100;
/** How far the scan pages to count one list before it says "at least" instead of a number. */
const COUNT_PAGES = 40;

/**
 * A token gets 20 requests every two seconds on Pipedrive's smallest plan, and a company shares one daily
 * budget. A short 429 is waited out here (as long as Pipedrive says, or a couple of seconds) and asked again a
 * few times; a long one, or a day's budget spent, goes back to the engine as a `SourceRateLimitError`, which
 * puts the batch back in the queue for later instead of holding the loop. A request that timed out or met a
 * busy server is asked again too. Every call is a read, so asking twice changes nothing over there.
 */
const RATE_LIMIT_TRIES = 6;
/** The longest 429 waited out in place. Anything longer is the engine's to wait. */
const LONGEST_WAIT_HERE_MS = 30_000;
const NETWORK_TRIES = 3;
const LOOKUP_CONCURRENCY = 4;
/** How long a company's list of labels is trusted before it is read again. */
const LABELS_FOR_MS = 5 * 60_000;

/** The synthetic records a Pipedrive account needs here and does not have there. */
export const LEADS_INBOX_PIPELINE = 'leads-inbox';
export const LEADS_INBOX_STAGE = 'leads-inbox:new';
export const MEETINGS_CALENDAR = 'pipedrive-meetings';

/** Activity types that are a meeting at a time, not a thing to do. Pipedrive's own keys. */
const MEETING_TYPES = new Set(['meeting', 'lunch']);

/** The three kinds of record Pipedrive keeps custom fields on, and what each is called here. */
const FIELD_ENTITIES = [
  { entity: 'person', path: '/personFields', appliesTo: 'contact' },
  { entity: 'organization', path: '/organizationFields', appliesTo: 'company' },
  { entity: 'deal', path: '/dealFields', appliesTo: 'lead' },
] as const;
type FieldEntity = (typeof FIELD_ENTITIES)[number]['entity'];

/**
 * Pipedrive's field types, as far as they map. A field that points at another Pipedrive record (a person, an
 * organization, a user, a deal) is not brought: its value is Pipedrive's own id for that record, which means
 * nothing here, and the scan says how many were left for that reason.
 */
const FIELD_TYPES: Readonly<Record<string, string>> = {
  varchar: 'text',
  varchar_auto: 'text',
  varchar_options: 'text',
  text: 'long_text',
  int: 'number',
  double: 'number',
  monetary: 'money',
  date: 'date',
  daterange: 'text',
  time: 'text',
  timerange: 'text',
  enum: 'choice',
  set: 'multi_choice',
  phone: 'phone',
  address: 'text',
  boolean: 'boolean',
};
const REFERENCE_FIELD_TYPES = new Set([
  'user',
  'org',
  'people',
  'deal',
  'deals',
  'lead',
  'stage',
  'project',
  'activity',
  'picture',
  'json',
  'status',
  'visible_to',
  'price_list',
  'billing_frequency',
  'projects_board',
  'projects_phase',
]);

class PipedriveError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
    readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = 'PipedriveError';
  }
}

// ---------- small readers ----------

const checksum = (v: unknown) =>
  createHash('sha256')
    .update(JSON.stringify(v ?? null))
    .digest('hex')
    .slice(0, 32);

const asString = (v: unknown): string | null =>
  typeof v === 'string' && v.trim() ? v.trim() : typeof v === 'number' ? String(v) : null;

const asId = (v: unknown): string | null => {
  if (typeof v === 'number' && Number.isFinite(v) && v > 0) return String(v);
  if (typeof v === 'string' && v.trim()) return v.trim();
  // v1 sometimes hands a linked record over whole: `{ value: 12, name: "…" }`.
  if (v && typeof v === 'object') return asId((v as Record<string, unknown>)['value']);
  return null;
};

/**
 * A moment, from either version's spelling. v2 sends RFC 3339 ("2025-01-01T10:20:00Z"); v1 sends
 * "2025-01-01 10:20:00", which is UTC and which `new Date` would read as the worker's own local time.
 */
export const asDate = (v: unknown): Date | null => {
  if (typeof v !== 'string' || !v.trim()) return null;
  const s = v.trim();
  const iso = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(s) ? `${s.replace(' ', 'T')}Z` : s;
  const d = new Date(iso);
  return Number.isFinite(d.getTime()) ? d : null;
};

const list = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v)
    ? (v.filter((x) => x && typeof x === 'object') as Record<string, unknown>[])
    : [];

/** Money over there is a number of currency units; here it is whole cents. */
const cents = (v: unknown): number => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? Math.max(0, Math.round(n * 100)) : 0;
};

/** A custom value as words or a number, whatever shape Pipedrive sent it in. */
export function plainValue(v: unknown): unknown {
  if (v === null || v === undefined || v === '') return null;
  if (Array.isArray(v)) {
    const out = v.map(plainValue).filter((x) => x !== null && x !== '');
    return out.length ? out : null;
  }
  if (typeof v === 'object') {
    const o = v as Record<string, unknown>;
    // A choice, with `include_option_labels`: `{ id, label }`.
    if (typeof o['label'] === 'string') return o['label'];
    // Money: `{ value, currency }`. An address: `{ value: "123 Main St, …", … }`.
    if ('value' in o && o['value'] !== null && typeof o['value'] !== 'object') return o['value'];
    // A range: `{ start, end }` or `{ from, until }`.
    const from = asString(o['start'] ?? o['from']);
    const until = asString(o['end'] ?? o['until']);
    if (from || until) return [from, until].filter(Boolean).join(' – ');
    if (typeof o['name'] === 'string') return o['name'];
    return null;
  }
  return v;
}

/** The ISO country code for whatever a person typed: "USA", "United States", "us", "Deutschland". */
const COUNTRY_CODES: ReadonlyMap<string, string> = (() => {
  const map = new Map<string, string>();
  const names = new Intl.DisplayNames(['en'], { type: 'region' });
  const A = 'A'.charCodeAt(0);
  for (let i = 0; i < 26; i++)
    for (let j = 0; j < 26; j++) {
      const code = String.fromCharCode(A + i) + String.fromCharCode(A + j);
      let name: string | undefined;
      try {
        name = names.of(code);
      } catch {
        name = undefined;
      }
      if (name && name !== code) map.set(name.toLowerCase(), code);
      map.set(code.toLowerCase(), code);
    }
  for (const [alias, code] of Object.entries({
    usa: 'US',
    'u.s.': 'US',
    'u.s.a.': 'US',
    'united states of america': 'US',
    america: 'US',
    uk: 'GB',
    'u.k.': 'GB',
    'great britain': 'GB',
    england: 'GB',
    scotland: 'GB',
    wales: 'GB',
    'northern ireland': 'GB',
  }))
    map.set(alias, code);
  return map;
})();
export const countryCode = (v: unknown): string | null =>
  COUNTRY_CODES.get((asString(v) ?? '').toLowerCase()) ?? null;

/** An address as Pipedrive keeps it, in parts and in one line. */
function addressOf(raw: unknown) {
  const a = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const street = [asString(a['street_number']), asString(a['route'])].filter(Boolean).join(' ');
  const whole = asString(a['value']);
  const line1 = street || (whole && !asString(a['locality']) ? whole : null) || whole;
  return {
    line1: line1?.slice(0, 200) ?? null,
    line2: asString(a['subpremise'])?.slice(0, 200) ?? null,
    city: (asString(a['locality']) ?? asString(a['sublocality']))?.slice(0, 120) ?? null,
    state: asString(a['admin_area_level_1'])?.slice(0, 120) ?? null,
    postalCode: asString(a['postal_code'])?.slice(0, 40) ?? null,
    country: countryCode(a['country']),
  };
}

/** Midday-ish in the business's own time zone, for a due date with no time on it. */
export function zonedIso(day: string, hour: number, timeZone: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const guess = new Date(`${day}T${String(hour).padStart(2, '0')}:00:00Z`);
  if (!Number.isFinite(guess.getTime())) return null;
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).formatToParts(guess);
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
    const asIfUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'));
    return new Date(guess.getTime() - (asIfUtc - guess.getTime())).toISOString();
  } catch {
    return guess.toISOString();
  }
}

/** When an activity is, as a moment. Pipedrive keeps `due_time` in UTC. */
function activityStart(p: Record<string, unknown>, timeZone: string): string | null {
  const day = asString(p['due_date']);
  if (!day) return null;
  const time = asString(p['due_time']);
  if (time && /^\d{1,2}:\d{2}(:\d{2})?$/.test(time)) {
    const [h, m] = time.split(':');
    const d = new Date(`${day}T${h!.padStart(2, '0')}:${m}:00Z`);
    return Number.isFinite(d.getTime()) ? d.toISOString() : null;
  }
  return zonedIso(day, 9, timeZone);
}

/**
 * How long until midnight UTC, taken as when Pipedrive's day starts again. Pipedrive doesn't say which midnight,
 * and it needn't be exact: the engine asks again within the hour whatever this says.
 */
const untilMidnightUtc = (now = new Date()): number => {
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  return Math.max(60_000, next - now.getTime());
};

/** "01:30" as minutes. */
const durationMinutes = (v: unknown): number | null => {
  const s = asString(v);
  if (!s) return null;
  const m = /^(\d{1,3}):(\d{2})(?::\d{2})?$/.exec(s);
  if (!m) return null;
  const total = Number(m[1]) * 60 + Number(m[2]);
  return total > 0 ? total : null;
};

export const isMeeting = (p: Record<string, unknown>): boolean =>
  MEETING_TYPES.has((asString(p['type']) ?? '').toLowerCase()) && !!asString(p['due_time']);

/** Custom-field keys on a v1 lead are its own top-level keys: 40-character hashes. */
const HASH_KEY = /^[0-9a-f]{40}$/;

// ---------- the adapter ----------

export function createPipedriveAdapter(): CrmSourceAdapter {
  const callOnce = async <T>(token: string, url: string, timeoutMs = 30_000): Promise<T> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        method: 'GET',
        headers: { 'x-api-token': token, accept: 'application/json' },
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
                  : res.status === 410
                    ? 'gone'
                    : 'http_error';
        // Pipedrive says how long to wait as `retry-after` or `x-ratelimit-reset`, in seconds. A company
        // whose day's budget is spent says so in its daily headers, and waits until Pipedrive's midnight.
        const wait = Number(res.headers.get('retry-after') ?? res.headers.get('x-ratelimit-reset'));
        const dayLeft = ['x-daily-ratelimit-token-remaining', 'x-daily-requests-left']
          .map((h) => res.headers.get(h))
          .find((v) => v !== null);
        const daySpent = res.status === 429 && dayLeft !== undefined && Number(dayLeft) <= 0;
        throw new PipedriveError(
          `Pipedrive answered ${res.status}${body ? `: ${body.slice(0, 200)}` : ''}`,
          res.status,
          daySpent ? 'day_spent' : code,
          daySpent
            ? untilMidnightUtc()
            : Number.isFinite(wait) && wait > 0
              ? wait * 1000
              : undefined,
        );
      }
      return (await res.json()) as T;
    } finally {
      clearTimeout(timer);
    }
  };

  const call = async <T>(token: string, url: string, timeoutMs?: number): Promise<T> => {
    for (let attempt = 1; ; attempt++) {
      try {
        return await callOnce<T>(token, url, timeoutMs);
      } catch (e) {
        const err = e as PipedriveError;
        const dropped = !(e instanceof PipedriveError) || [502, 503, 504].includes(err.status);
        if (dropped && attempt < NETWORK_TRIES) {
          await new Promise((r) => setTimeout(r, 2_000 * attempt));
          continue;
        }
        if (err.code === 'day_spent')
          throw new SourceRateLimitError(
            'Pipedrive says this company has used today’s share of its API. The move carries on by itself once Pipedrive allows more, usually after midnight.',
            err.retryAfterMs ?? 3_600_000,
          );
        if (err.code !== 'rate_limited') throw e;
        const wait = err.retryAfterMs ?? 2_000 * attempt;
        if (wait > LONGEST_WAIT_HERE_MS || attempt >= RATE_LIMIT_TRIES)
          throw new SourceRateLimitError(
            'Pipedrive asked us to slow down for a while. The move carries on by itself in a few minutes.',
            Math.max(wait, 60_000),
          );
        await new Promise((r) => setTimeout(r, wait));
      }
    }
  };

  const withParams = (base: string, params: Record<string, string | number | null | undefined>) => {
    const url = new URL(base);
    for (const [k, v] of Object.entries(params))
      if (v !== null && v !== undefined && v !== '') url.searchParams.set(k, String(v));
    return url.toString();
  };

  /** One page of a v2 list, and where the next one starts. */
  const v2Page = async (
    token: string,
    path: string,
    cursor: string | null,
    params: Record<string, string | number | null | undefined> = {},
    limit = V2_PAGE,
  ): Promise<{ rows: Record<string, unknown>[]; next: string | null }> => {
    const body = await call<{
      data?: unknown;
      additional_data?: { next_cursor?: string | null };
    }>(token, withParams(`${V2}${path}`, { ...params, limit, cursor }));
    const rows = list(body.data);
    const next = asString(body.additional_data?.next_cursor);
    // A cursor that comes back as the one we sent is the same page again: stop rather than read it forever.
    if (next && next === cursor)
      throw new PipedriveError(
        `Pipedrive handed back the same page of ${path.slice(1)} twice, so the rest cannot be read from here. This one is ours to fix.`,
        500,
        'paging_stuck',
      );
    return { rows, next: rows.length ? next : null };
  };

  /** One page of a v1 list, and where the next one starts. */
  const v1Page = async (
    token: string,
    path: string,
    start: number,
    params: Record<string, string | number | null | undefined> = {},
    limit = V1_PAGE,
  ): Promise<{ rows: Record<string, unknown>[]; next: number | null }> => {
    const body = await call<{
      data?: unknown;
      additional_data?: {
        pagination?: { more_items_in_collection?: boolean; next_start?: number };
        more_items_in_collection?: boolean;
      };
    }>(token, withParams(`${V1}${path}`, { ...params, start, limit }));
    const rows = list(body.data);
    const paging = body.additional_data?.pagination ?? body.additional_data ?? {};
    const more = paging.more_items_in_collection === true && rows.length > 0;
    const nextStart =
      typeof (paging as { next_start?: number }).next_start === 'number'
        ? (paging as { next_start: number }).next_start
        : start + rows.length;
    return { rows, next: more && nextStart > start ? nextStart : null };
  };

  /** Every row of a v2 list, for the small ones (pipelines, stages, fields). */
  const v2All = async (
    token: string,
    path: string,
    params: Record<string, string | number | null | undefined> = {},
  ): Promise<Record<string, unknown>[]> => {
    const out: Record<string, unknown>[] = [];
    let cursor: string | null = null;
    for (let i = 0; i < 200; i++) {
      const got = await v2Page(token, path, cursor, params);
      out.push(...got.rows);
      if (!got.next) break;
      cursor = got.next;
    }
    return out;
  };

  /** How many rows a list holds, up to `COUNT_PAGES` pages; past that, a floor. */
  const countList = async (
    walk: (
      page: number,
      at: string | number | null,
    ) => Promise<{ n: number; next: string | number | null }>,
  ): Promise<{ count: number; quality: CountQuality }> => {
    let count = 0;
    let at: string | number | null = null;
    for (let page = 0; page < COUNT_PAGES; page++) {
      const got = await walk(page, at);
      count += got.n;
      if (got.next === null) return { count, quality: 'complete' };
      at = got.next;
    }
    return { count, quality: 'estimated' };
  };

  // ---------- looking things up while walking ----------

  /**
   * What was learned about deals, organizations and leads while walking, so a thousand notes on one deal ask
   * Pipedrive about that deal once. Bounded, and keyed by the token's fingerprint so two companies never share.
   */
  const memo = new Map<string, string | null>();
  const remember = (key: string, value: string | null) => {
    if (memo.size > 20_000) memo.delete(memo.keys().next().value as string);
    memo.set(key, value);
  };
  const tokenKey = (token: string) => checksum(token).slice(0, 12);

  /** The person on each deal, a hundred deals a request. */
  const learnDeals = async (token: string, ids: readonly string[]): Promise<void> => {
    const unknown = [...new Set(ids)].filter((id) => !memo.has(`${tokenKey(token)}:deal:${id}`));
    for (let i = 0; i < unknown.length; i += 100) {
      const batch = unknown.slice(i, i + 100);
      const found = new Map<string, Record<string, unknown>>();
      for (const path of ['/deals', '/deals/archived']) {
        const missing = batch.filter((id) => !found.has(id));
        if (missing.length === 0) break;
        try {
          const got = await v2Page(token, path, null, { ids: missing.join(',') }, 100);
          for (const d of got.rows) {
            const id = asId(d['id']);
            if (id) found.set(id, d);
          }
        } catch (e) {
          if (!(e instanceof PipedriveError) || ![400, 403, 404].includes(e.status)) throw e;
        }
      }
      for (const id of batch)
        remember(`${tokenKey(token)}:deal:${id}`, asId(found.get(id)?.['person_id']));
    }
  };

  /** The person on a Leads Inbox lead. */
  const personOfLead = async (token: string, leadId: string): Promise<string | null> => {
    const key = `${tokenKey(token)}:lead:${leadId}`;
    if (memo.has(key)) return memo.get(key) ?? null;
    let person: string | null = null;
    try {
      const body = await call<{ data?: Record<string, unknown> }>(
        token,
        `${V1}/leads/${encodeURIComponent(leadId)}`,
      );
      person = asId(body.data?.['person_id']);
    } catch (e) {
      if (!(e instanceof PipedriveError) || ![400, 403, 404].includes(e.status)) throw e;
    }
    remember(key, person);
    return person;
  };

  /**
   * The customer an activity or a note is about. Its own person first; then the main participant of an
   * activity; then the person on its deal or lead. Null when Pipedrive names nobody: the row still comes, on
   * its deal, lead or organization.
   */
  const customerOf = async (
    token: string,
    row: Record<string, unknown>,
  ): Promise<string | null> => {
    const own = asId(row['person_id']);
    if (own) return own;
    const participants = list(row['participants']);
    const main =
      asId(participants.find((x) => x['primary'] === true)?.['person_id']) ??
      asId(participants[0]?.['person_id']);
    if (main) return main;
    const deal = asId(row['deal_id']);
    if (deal) {
      const key = `${tokenKey(token)}:deal:${deal}`;
      if (!memo.has(key)) await learnDeals(token, [deal]);
      const person = memo.get(key) ?? null;
      if (person) return person;
    }
    const lead = asString(row['lead_id']);
    return lead ? personOfLead(token, lead) : null;
  };

  /** Every row on a page with its customer found, a few lookups at once and deals asked for in batches. */
  const withCustomers = async (
    token: string,
    rows: readonly Record<string, unknown>[],
  ): Promise<Record<string, unknown>[]> => {
    await learnDeals(
      token,
      rows
        .filter((r) => !asId(r['person_id']) && asId(r['deal_id']))
        .map((r) => asId(r['deal_id'])!),
    );
    const out: Record<string, unknown>[] = new Array(rows.length);
    let next = 0;
    await Promise.all(
      Array.from({ length: Math.min(LOOKUP_CONCURRENCY, rows.length) }, async () => {
        while (next < rows.length) {
          const i = next++;
          const row = rows[i]!;
          out[i] = { ...row, __personId: await customerOf(token, row) };
        }
      }),
    );
    return out;
  };

  /** Labels by id, for people or organizations: the options of their `label_ids` field. */
  const labelsOf = async (token: string, entity: 'person' | 'organization') => {
    // Asked once every few minutes rather than once a page: a list of labels does not change mid-move.
    const key = `${tokenKey(token)}:${entity}`;
    const kept = labelCache.get(key);
    if (kept && Date.now() - kept.at < LABELS_FOR_MS) return kept.labels;
    const path = entity === 'person' ? '/personFields' : '/organizationFields';
    const fields = await v2All(token, path);
    const field = fields.find((f) => asString(f['field_code']) === 'label_ids');
    const labels = new Map(
      list(field?.['options'])
        .map((o) => [asId(o['id']), asString(o['label'])] as const)
        .filter((x): x is readonly [string, string] => !!x[0] && !!x[1]),
    );
    if (labelCache.size > 1_000) labelCache.clear();
    labelCache.set(key, { at: Date.now(), labels });
    return labels;
  };
  const labelCache = new Map<string, { at: number; labels: Map<string, string> }>();

  /** Does the account have Campaigns? Only then may a person's email marketing status be asked for. */
  const campaigns = new Map<string, boolean>();

  // ---------- the walks ----------

  const record = (
    objectType: string,
    raw: Record<string, unknown>,
    options: ListOptions,
    extra: Partial<SourceRecord> = {},
  ): SourceRecord | null => {
    const id = asId(raw['id']);
    if (!id) return null;
    const updatedAt = asDate(raw['update_time']);
    const createdAt = asDate(raw['add_time']);
    if (options.until && updatedAt && updatedAt > options.until) return null;
    if (options.changedSince && updatedAt && updatedAt <= options.changedSince) return null;
    return {
      objectType,
      objectId: id,
      sourceCreatedAt: createdAt,
      sourceUpdatedAt: updatedAt ?? createdAt,
      payload: raw,
      ...extra,
    };
  };

  const highWater = (records: readonly SourceRecord[]): Date | null =>
    records.reduce<Date | null>(
      (hw, r) => (r.sourceUpdatedAt && (!hw || r.sourceUpdatedAt > hw) ? r.sourceUpdatedAt : hw),
      null,
    );

  const page = (records: (SourceRecord | null)[], cursor: Record<string, unknown> | null) => {
    const kept = records.filter((r): r is SourceRecord => !!r);
    return { records: kept, cursor, highWaterAt: highWater(kept), done: cursor === null };
  };

  /** People, with their labels by name, and their email consent where the account has Campaigns. */
  const contactPage = async (token: string, options: ListOptions): Promise<SourcePage> => {
    const cursor = asString((options.cursor ?? {})['cursor']);
    const key = tokenKey(token);
    const base = { include_labels: 'true', include_option_labels: 'true', sort_by: 'id' };
    let got;
    if (campaigns.get(key) !== false) {
      try {
        got = await v2Page(token, '/persons', cursor, {
          ...base,
          include_fields: 'marketing_status',
        });
        campaigns.set(key, true);
      } catch (e) {
        if (!(e instanceof PipedriveError) || e.status !== 400) throw e;
        campaigns.set(key, false);
      }
    }
    got ??= await v2Page(token, '/persons', cursor, base);
    const labels = await labelsOf(token, 'person');
    return page(
      got.rows.map((raw) =>
        record(
          'person',
          {
            ...raw,
            __labels: (Array.isArray(raw['label_ids']) ? raw['label_ids'] : [])
              .map((id) => labels.get(String(id)))
              .filter(Boolean),
          },
          options,
        ),
      ),
      got.next ? { cursor: got.next } : null,
    );
  };

  const companyPage = async (token: string, options: ListOptions): Promise<SourcePage> => {
    const cursor = asString((options.cursor ?? {})['cursor']);
    const got = await v2Page(token, '/organizations', cursor, {
      include_option_labels: 'true',
      sort_by: 'id',
    });
    const labels = await labelsOf(token, 'organization');
    return page(
      got.rows.map((raw) =>
        record(
          'organization',
          {
            ...raw,
            __labels: (Array.isArray(raw['label_ids']) ? raw['label_ids'] : [])
              .map((id) => labels.get(String(id)))
              .filter(Boolean),
          },
          options,
        ),
      ),
      got.next ? { cursor: got.next } : null,
    );
  };

  /** The fields people, organizations and deals carry, one kind after another. */
  const customFieldPage = async (token: string, options: ListOptions): Promise<SourcePage> => {
    const c = (options.cursor ?? {}) as { entity?: number; cursor?: string | null };
    const index = c.entity ?? 0;
    const which = FIELD_ENTITIES[index];
    if (!which) return { records: [], cursor: null, done: true };
    const got = await v2Page(token, which.path, c.cursor ?? null);
    const records = got.rows
      .filter((f) => f['is_custom_field'] === true)
      .filter((f) => !REFERENCE_FIELD_TYPES.has(asString(f['field_type']) ?? ''))
      .map((f): SourceRecord | null => {
        const code = asString(f['field_code']);
        if (!code) return null;
        const name = asString(f['field_name']) ?? code;
        const type = asString(f['field_type']) ?? 'varchar';
        return {
          objectType: 'custom_field',
          objectId: `${which.entity}:${code}`,
          // `fieldKey` and `dataType` are what the engine reads back when it maps a value to its field.
          payload: {
            ...f,
            entity: which.entity,
            appliesTo: which.appliesTo,
            fieldKey: name,
            dataType: FIELD_TYPES[type] ?? 'text',
          },
        };
      });
    const next = got.next
      ? { entity: index, cursor: got.next }
      : index + 1 < FIELD_ENTITIES.length
        ? { entity: index + 1, cursor: null }
        : null;
    return page(records, next);
  };

  /** The labels people and organizations wear, as tags. One read, every label. */
  const tagPage = async (token: string): Promise<SourcePage> => {
    const records: SourceRecord[] = [];
    const seen = new Set<string>();
    for (const entity of ['person', 'organization'] as const) {
      for (const [id, label] of await labelsOf(token, entity)) {
        if (seen.has(label.toLowerCase())) continue;
        seen.add(label.toLowerCase());
        records.push({
          objectType: 'label',
          objectId: `${entity}:${id}`,
          payload: { id, label, entity },
        });
      }
    }
    return { records, cursor: null, done: true };
  };

  /** Every pipeline with its stages, and the Leads Inbox as a pipeline of its own when there are leads. */
  const pipelinePage = async (token: string): Promise<SourcePage> => {
    const [pipelines, stages, leads] = await Promise.all([
      v2All(token, '/pipelines'),
      v2All(token, '/stages'),
      hasLeads(token),
    ]);
    const records: SourceRecord[] = [];
    for (const p of pipelines) {
      if (p['is_deleted'] === true) continue;
      const id = asId(p['id']);
      if (!id) continue;
      const own = stages
        .filter((s) => asId(s['pipeline_id']) === id && s['is_deleted'] !== true)
        .sort((a, b) => Number(a['order_nr'] ?? 0) - Number(b['order_nr'] ?? 0));
      records.push({
        objectType: 'pipeline',
        objectId: id,
        sourceCreatedAt: asDate(p['add_time']),
        sourceUpdatedAt: asDate(p['update_time']),
        payload: { ...p, __stages: own },
      });
    }
    if (leads)
      records.push({
        objectType: 'pipeline',
        objectId: LEADS_INBOX_PIPELINE,
        payload: { id: LEADS_INBOX_PIPELINE, name: 'Leads Inbox', __synthetic: true },
      });
    return { records, cursor: null, done: true };
  };

  /** Whether the Leads Inbox has anything in it, kept or archived. */
  const hasLeads = async (token: string): Promise<boolean> => {
    for (const path of ['/leads', '/leads/archived']) {
      try {
        const got = await v1Page(token, path, 0, {}, 1);
        if (got.rows.length > 0) return true;
      } catch (e) {
        if (!(e instanceof PipedriveError) || ![400, 403, 404, 410].includes(e.status)) throw e;
      }
    }
    return false;
  };

  /**
   * Deals, then archived deals, then the Leads Inbox, then archived leads: one walk, so a pipeline's history is
   * whole whichever drawer Pipedrive keeps it in.
   */
  const DEAL_PHASES = [
    { phase: 'deals', path: '/deals', v: 2 },
    { phase: 'archived', path: '/deals/archived', v: 2 },
    { phase: 'leads', path: '/leads', v: 1 },
    { phase: 'archived_leads', path: '/leads/archived', v: 1 },
  ] as const;
  const dealPage = async (token: string, options: ListOptions): Promise<SourcePage> => {
    const c = (options.cursor ?? {}) as { phase?: number; cursor?: string | null; start?: number };
    const index = c.phase ?? 0;
    const which = DEAL_PHASES[index];
    if (!which) return { records: [], cursor: null, done: true };
    let rows: Record<string, unknown>[] = [];
    let next: Record<string, unknown> | null = null;
    try {
      if (which.v === 2) {
        const got = await v2Page(token, which.path, c.cursor ?? null, {
          include_option_labels: 'true',
          sort_by: 'id',
        });
        rows = got.rows;
        if (got.next) next = { phase: index, cursor: got.next };
      } else {
        const got = await v1Page(token, which.path, c.start ?? 0);
        rows = got.rows;
        if (got.next !== null) next = { phase: index, start: got.next };
      }
    } catch (e) {
      // An account without the Leads Inbox, or a token that may not see it, still brings its deals.
      if (!(which.v === 1 && e instanceof PipedriveError && [403, 404, 410].includes(e.status)))
        throw e;
    }
    next ??= index + 1 < DEAL_PHASES.length ? { phase: index + 1 } : null;
    const objectType = which.v === 2 ? 'deal' : 'lead';
    // A deal carries its own person and organization, so nothing more is looked up for it.
    return page(
      rows.filter((r) => r['is_deleted'] !== true).map((raw) => record(objectType, raw, options)),
      next,
    );
  };

  /** Activities, all of them, each with its customer. `want` picks meetings or the rest. */
  const activityPage = async (
    token: string,
    options: ListOptions,
    want: 'meetings' | 'todo',
    cursorIn: string | null,
  ): Promise<{ records: SourceRecord[]; next: string | null }> => {
    const got = await v2Page(token, '/activities', cursorIn, { sort_by: 'id' });
    const chosen = got.rows.filter(
      (r) => r['is_deleted'] !== true && (want === 'meetings' ? isMeeting(r) : !isMeeting(r)),
    );
    const found = await withCustomers(token, chosen);
    return {
      records: found
        .map((raw) => record(want === 'meetings' ? 'meeting' : 'activity', raw, options))
        .filter((r): r is SourceRecord => !!r),
      next: got.next,
    };
  };

  const appointmentPage = async (token: string, options: ListOptions): Promise<SourcePage> => {
    const cursor = asString((options.cursor ?? {})['cursor']);
    const got = await activityPage(token, options, 'meetings', cursor);
    const records = got.records.map((r) => ({ ...r, parentObjectId: MEETINGS_CALENDAR }));
    return page(records, got.next ? { cursor: got.next } : null);
  };

  /** The one calendar the meetings land on, made only when there is a meeting to put on it. */
  const calendarPage = async (token: string): Promise<SourcePage> => {
    let cursor: string | null = null;
    for (let i = 0; i < 200; i++) {
      const got = await v2Page(token, '/activities', cursor, { sort_by: 'id' });
      if (got.rows.some((r) => r['is_deleted'] !== true && isMeeting(r)))
        return {
          records: [
            {
              objectType: 'calendar',
              objectId: MEETINGS_CALENDAR,
              payload: {
                id: MEETINGS_CALENDAR,
                name: 'Meetings from Pipedrive',
                __synthetic: true,
              },
            },
          ],
          cursor: null,
          done: true,
        };
      if (!got.next) break;
      cursor = got.next;
    }
    return { records: [], cursor: null, done: true };
  };

  /** Tasks and notes: every activity that is not a meeting, then every note. */
  const taskPage = async (token: string, options: ListOptions): Promise<SourcePage> => {
    const c = (options.cursor ?? {}) as {
      phase?: 'activities' | 'notes';
      cursor?: string;
      start?: number;
    };
    if ((c.phase ?? 'activities') === 'activities') {
      const got = await activityPage(token, options, 'todo', c.cursor ?? null);
      return page(
        got.records,
        got.next ? { phase: 'activities', cursor: got.next } : { phase: 'notes', start: 0 },
      );
    }
    const got = await v1Page(token, '/notes', c.start ?? 0, { sort: 'id ASC' });
    const found = await withCustomers(
      token,
      got.rows.filter((r) => r['active_flag'] !== false),
    );
    return page(
      found.map((raw) => record('note', raw, options)),
      got.next !== null ? { phase: 'notes', start: got.next } : null,
    );
  };

  const productPage = async (token: string, options: ListOptions): Promise<SourcePage> => {
    const cursor = asString((options.cursor ?? {})['cursor']);
    const got = await v2Page(token, '/products', cursor, { sort_by: 'id' });
    return page(
      got.rows
        .filter((r) => r['is_deleted'] !== true)
        .map((raw) => record('product', raw, options)),
      got.next ? { cursor: got.next } : null,
    );
  };

  /** Files kept on a person, an organization, a deal or a lead. Others (on a product, a mail) have no home. */
  const fileOnRecord = (r: Record<string, unknown>) =>
    r['active_flag'] !== false &&
    !asString(r['mail_message_id']) &&
    r['inline_flag'] !== true &&
    !!(asId(r['deal_id']) || asId(r['person_id']) || asId(r['org_id']) || asString(r['lead_id']));

  const filePage = async (token: string, options: ListOptions): Promise<SourcePage> => {
    const start = Number((options.cursor ?? {})['start'] ?? 0) || 0;
    const got = await v1Page(token, '/files', start, { sort: 'id' }, FILES_PAGE);
    return page(
      got.rows.filter(fileOnRecord).map((raw) => record('file', raw, options)),
      got.next !== null ? { start: got.next } : null,
    );
  };

  // ---------- counting ----------

  const countV2 = (token: string, path: string, keep?: (r: Record<string, unknown>) => boolean) =>
    countList(async (_page, at) => {
      const got = await v2Page(token, path, (at as string | null) ?? null, { sort_by: 'id' });
      return { n: keep ? got.rows.filter(keep).length : got.rows.length, next: got.next };
    });

  const countV1 = (
    token: string,
    path: string,
    keep?: (r: Record<string, unknown>) => boolean,
    limit = V1_PAGE,
  ) =>
    countList(async (_page, at) => {
      const got = await v1Page(token, path, (at as number | null) ?? 0, {}, limit);
      return { n: keep ? got.rows.filter(keep).length : got.rows.length, next: got.next };
    });

  /** One walk over the activities for both counts, because the scan should not read them twice. */
  const countActivities = async (token: string) => {
    let meetings = 0;
    let todo = 0;
    let cursor: string | null = null;
    let complete = false;
    for (let i = 0; i < COUNT_PAGES; i++) {
      const got = await v2Page(token, '/activities', cursor, { sort_by: 'id' });
      for (const r of got.rows) {
        if (r['is_deleted'] === true) continue;
        if (isMeeting(r)) meetings += 1;
        else todo += 1;
      }
      if (!got.next) {
        complete = true;
        break;
      }
      cursor = got.next;
    }
    const quality: CountQuality = complete ? 'complete' : 'estimated';
    return { meetings, todo, quality };
  };

  // ---------- what this adapter reads, by category ----------

  /** The categories a Pipedrive account fills, in the order the scan reports them. */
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
    'files',
  ] as const;

  /** Said in place of a count where Pipedrive has something we do not bring. */
  const NOT_BROUGHT: Readonly<Record<string, string>> = {
    conversations:
      'Emails synced into Pipedrive stay there. Pipedrive only shares the mailbox of the person whose token this is, so connect your email here instead and new mail arrives on its own.',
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
    incremental: [
      'contacts',
      'companies',
      'opportunities',
      'appointments',
      'tasks',
      'products',
    ].includes(category),
    webhooks: false,
    stableIds: true,
    timestamps: { created: true, updated: true, deleted: false },
    mediaUrlTtlSeconds: null,
  });

  /** Who the token belongs to, and the company it reaches. */
  const whoAmI = async (token: string) => {
    const body = await call<{ data?: Record<string, unknown> }>(token, `${V1}/users/me`, 15_000);
    const me = body.data ?? {};
    const admin =
      me['is_admin'] === true ||
      me['is_admin'] === 1 ||
      list(me['access']).some((a) => asString(a['app']) === 'sales' && a['admin'] === true);
    return {
      companyId: asId(me['company_id']),
      companyName: asString(me['company_name']),
      timezone: asString(me['timezone_name']),
      admin,
    };
  };

  return {
    system: SYSTEM,
    adapterVersion: PIPEDRIVE_ADAPTER_VERSION,
    requestedScopes: [],

    authorizeUrl() {
      throw new PipedriveError(
        'Pipedrive connects with an API token here. Paste the token from Pipedrive instead of signing in.',
        400,
        'not_configured',
      );
    },
    async exchangeCode() {
      throw new PipedriveError(
        'Pipedrive connects with an API token here. Paste the token from Pipedrive instead of signing in.',
        400,
        'not_configured',
      );
    },

    /**
     * A personal API token, from Pipedrive's Settings → Personal preferences → API. Proved against the real
     * account before anything is stored: `GET /v1/users/me` says whose token it is and which company it
     * reaches, and that company is the one business this connection moves. No account id is asked for —
     * a Pipedrive token reaches exactly one company, so anything typed there is ignored.
     */
    async connectWithToken({ token }) {
      const secret = token.trim();
      if (!secret)
        throw new PipedriveError(
          'Paste your API token from Pipedrive: Settings → Personal preferences → API.',
          400,
          'token_missing',
        );
      if (/\s/.test(secret))
        throw new PipedriveError(
          'That looks like more than one value. Paste just the API token.',
          400,
          'token_malformed',
        );
      let me;
      try {
        me = await whoAmI(secret);
      } catch (e) {
        const err = e as PipedriveError;
        if (err.code === 'unauthorized' || err.code === 'forbidden')
          throw new PipedriveError(
            'Pipedrive didn’t accept that token. Copy it again from Settings → Personal preferences → API in Pipedrive.',
            401,
            'token_rejected',
          );
        throw e;
      }
      if (!me.companyId)
        throw new PipedriveError(
          'Pipedrive accepted the token but didn’t say which company it belongs to. Try again in a minute.',
          502,
          'token_rejected',
        );
      return {
        id: '',
        system: SYSTEM,
        installKind: 'location',
        authKind: 'private_token',
        externalAccountId: me.companyId,
        displayName: me.companyName,
        // A Pipedrive token never says what it may read. The scan finds out by reading.
        scopes: [],
        accessToken: secret,
        refreshToken: null,
        expiresAt: null,
      } satisfies SourceConnection;
    },

    async refresh() {
      throw new PipedriveError(
        'A Pipedrive API token does not expire. If it has stopped working, copy it again from Settings → Personal preferences → API and connect again.',
        400,
        'reauth_required',
      );
    },

    async discoverScopes(connection) {
      const id = connection.externalAccountId ?? '';
      try {
        const me = await whoAmI(connection.accessToken);
        return [
          {
            externalScopeId: me.companyId ?? id,
            name: me.companyName ?? connection.displayName ?? 'This business',
            timezone: me.timezone,
          },
        ];
      } catch {
        return [{ externalScopeId: id, name: connection.displayName ?? 'This business' }];
      }
    },

    async inspectCapabilities(_connection, _scope) {
      const categories: CategorySupport[] = [];
      for (const category of CATEGORIES) {
        const cat = migrationCategory(category);
        if (!cat) continue;
        categories.push(supportOf(category, releaseCapability(cat.release), 'complete'));
      }
      for (const category of Object.keys(NOT_BROUGHT)) {
        if (!migrationCategory(category)) continue;
        categories.push({
          ...supportOf(category, 'not_in_release', 'not_enumerable'),
          limitations: [NOT_BROUGHT[category]!],
        });
      }
      return {
        system: SYSTEM,
        adapterVersion: PIPEDRIVE_ADAPTER_VERSION,
        categories,
        // Well under the smallest plan's 20 requests every two seconds, so the move never spends the
        // business's own budget for the day.
        rateLimit: { requestsPerSecond: 5, burst: 10, dailyCap: null },
      };
    },

    async *scan(connection, _scope) {
      const token = connection.accessToken;
      const me = await whoAmI(token).catch(() => null);
      let activities: Awaited<ReturnType<typeof countActivities>> | null = null;
      const activityCounts = async () => (activities ??= await countActivities(token));

      for (const category of CATEGORIES) {
        const cat = migrationCategory(category);
        if (!cat) continue;
        const findings: SourceFinding[] = [];
        let count = 0;
        let quality: CountQuality = 'complete';
        let capability: MigrationCapability = releaseCapability(cat.release);
        try {
          switch (category) {
            case 'users': {
              const body = await call<{ data?: unknown }>(token, `${V1}/users`);
              count = list(body.data).length;
              break;
            }
            case 'custom_fields': {
              let skipped = 0;
              for (const which of FIELD_ENTITIES) {
                for (const f of await v2All(token, which.path)) {
                  if (f['is_custom_field'] !== true) continue;
                  if (REFERENCE_FIELD_TYPES.has(asString(f['field_type']) ?? '')) skipped += 1;
                  else count += 1;
                }
              }
              if (skipped > 0)
                findings.push({
                  code: 'pipedrive.reference_fields',
                  capability: 'not_supported',
                  severity: 'info',
                  summary: `${skipped} custom field${skipped === 1 ? '' : 's'} point at other Pipedrive records, and stay behind.`,
                  whatImports: 'Every other custom field and its values.',
                  whatChanges:
                    'A field that picks a person, an organization, a deal or a user holds Pipedrive’s own number for it, which means nothing here. The links that matter (whose deal, which company) come across as links.',
                  affectedCount: skipped,
                });
              break;
            }
            case 'tags': {
              const names = new Set<string>();
              for (const entity of ['person', 'organization'] as const)
                for (const label of (await labelsOf(token, entity)).values())
                  names.add(label.toLowerCase());
              count = names.size;
              break;
            }
            case 'companies':
              ({ count, quality } = await countV2(token, '/organizations'));
              break;
            case 'contacts':
              ({ count, quality } = await countV2(token, '/persons'));
              if (me && !me.admin)
                findings.push({
                  code: 'pipedrive.not_admin',
                  capability: 'needs_review',
                  severity: 'action',
                  summary: 'This token belongs to someone who isn’t a Pipedrive admin.',
                  whatImports: 'Only what that person can see in Pipedrive.',
                  whatChanges:
                    'A Pipedrive token sees what its owner sees. Records that are private to other people are not counted here and will not come across.',
                  recommendedAction:
                    'To bring everything, connect again with an admin’s API token (Settings → Personal preferences → API, signed in as the admin).',
                });
              break;
            case 'pipelines': {
              const pipelines = await v2All(token, '/pipelines');
              count =
                pipelines.filter((p) => p['is_deleted'] !== true).length +
                ((await hasLeads(token)) ? 1 : 0);
              break;
            }
            case 'opportunities': {
              const parts = await Promise.all([
                countV2(token, '/deals', (r) => r['is_deleted'] !== true),
                countV2(token, '/deals/archived', (r) => r['is_deleted'] !== true),
                countV1(token, '/leads').catch(() => ({ count: 0, quality: 'complete' as const })),
                countV1(token, '/leads/archived').catch(() => ({
                  count: 0,
                  quality: 'complete' as const,
                })),
              ]);
              count = parts.reduce((n, p) => n + p.count, 0);
              quality = parts.every((p) => p.quality === 'complete') ? 'complete' : 'estimated';
              break;
            }
            case 'calendars': {
              const a = await activityCounts();
              count = a.meetings > 0 ? 1 : 0;
              quality = a.meetings > 0 || a.quality === 'complete' ? 'complete' : 'estimated';
              break;
            }
            case 'appointments': {
              const a = await activityCounts();
              count = a.meetings;
              quality = a.quality;
              break;
            }
            case 'tasks': {
              const a = await activityCounts();
              const notes = await countV1(token, '/notes', (r) => r['active_flag'] !== false);
              count = a.todo + notes.count;
              quality =
                a.quality === 'complete' && notes.quality === 'complete' ? 'complete' : 'estimated';
              break;
            }
            case 'products':
              ({ count, quality } = await countV2(
                token,
                '/products',
                (r) => r['is_deleted'] !== true,
              ));
              break;
            case 'files':
              ({ count, quality } = await countV1(token, '/files', fileOnRecord, FILES_PAGE));
              break;
          }
        } catch (e) {
          // Pipedrive asking us to wait is not a count that failed: the engine runs the scan again later.
          if (isSourceRateLimit(e)) throw e;
          const err = e as PipedriveError;
          quality =
            err.code === 'forbidden' || err.code === 'unauthorized'
              ? 'permission_limited'
              : 'unknown';
          if (quality === 'permission_limited') capability = 'not_available';
          findings.push({
            code:
              quality === 'permission_limited' ? 'access.scope_missing' : 'pipedrive.scan_failed',
            capability,
            severity: quality === 'permission_limited' ? 'action' : 'review',
            summary:
              quality === 'permission_limited'
                ? `Pipedrive would not let this token read ${cat.label.toLowerCase()}.`
                : `We could not count ${cat.label.toLowerCase()} this time.`,
            whatChanges:
              quality === 'permission_limited'
                ? 'The count is unknown, not zero: we asked and were refused, so we will not pretend there is nothing there.'
                : 'Scanning again usually settles it.',
            recommendedAction:
              quality === 'permission_limited'
                ? 'Connect again with an admin’s API token, then scan again.'
                : null,
            detail: { message: (e as Error).message.slice(0, 200), status: err.status ?? null },
          });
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

      for (const [category, why] of Object.entries(NOT_BROUGHT)) {
        if (!migrationCategory(category)) continue;
        yield {
          category,
          count: 0,
          countQuality: 'not_enumerable',
          capability: 'not_in_release',
          notes: why,
          findings: [],
        } satisfies InventoryResult;
      }
    },

    async list(connection, _scope, category, options) {
      const token = connection.accessToken;
      switch (category) {
        case 'users': {
          const body = await call<{ data?: unknown }>(token, `${V1}/users`);
          return page(
            list(body.data).map((raw) => record('user', raw, {})),
            null,
          );
        }
        case 'custom_fields':
          return customFieldPage(token, options);
        case 'tags':
          return tagPage(token);
        case 'companies':
          return companyPage(token, options);
        case 'contacts':
          return contactPage(token, options);
        case 'pipelines':
          return pipelinePage(token);
        case 'opportunities':
          return dealPage(token, options);
        case 'calendars':
          return calendarPage(token);
        case 'appointments':
          return appointmentPage(token, options);
        case 'tasks':
          return taskPage(token, options);
        case 'products':
          return productPage(token, options);
        case 'files':
          return filePage(token, options);
        default:
          return { records: [], cursor: null, done: true };
      }
    },

    async getById(connection, _scope, objectType, objectId) {
      const path =
        objectType === 'person'
          ? `/persons/${encodeURIComponent(objectId)}`
          : objectType === 'organization'
            ? `/organizations/${encodeURIComponent(objectId)}`
            : null;
      if (!path) return null;
      try {
        const body = await call<{ data?: Record<string, unknown> }>(
          connection.accessToken,
          withParams(`${V2}${path}`, { include_option_labels: 'true' }),
        );
        return body.data ? record(objectType, body.data, {}) : null;
      } catch (e) {
        if ((e as PipedriveError).code === 'not_found') return null;
        throw e;
      }
    },

    /** A file's download wants the token, like every other call; anything off Pipedrive's API needs nothing. */
    mediaAuth(connection, _scope, locator): Readonly<Record<string, string>> {
      if (!locator.startsWith(`${API_ORIGIN}/`)) return {};
      return { 'x-api-token': connection.accessToken };
    },

    normalize(record, context) {
      switch (record.objectType) {
        case 'user':
          return [userEnvelope(record, context)];
        case 'custom_field':
          return [customFieldEnvelope(record, context)];
        case 'label':
          return [tagEnvelope(record, context)];
        case 'organization':
          return [companyEnvelope(record, context)];
        case 'person':
          return [contactEnvelope(record, context)];
        case 'pipeline':
          return [pipelineEnvelope(record, context)];
        case 'deal':
          return [dealEnvelope(record, context)];
        case 'lead':
          return [inboxLeadEnvelope(record, context)];
        case 'calendar':
          return [calendarEnvelope(record, context)];
        case 'meeting':
          return [meetingEnvelope(record, context)];
        case 'activity':
          return [activityEnvelope(record, context)];
        case 'note':
          return [noteEnvelope(record, context)];
        case 'product':
          return [productEnvelope(record, context)];
        case 'file':
          return [fileEnvelope(record, context)];
        default:
          return [];
      }
    },
  };
}

// ---------- the mappers ----------
// Pipedrive's payload in, HandsFreeOS's shape out. Whatever a mapper does not use goes into
// `extensions.pipedrive`, because a field quietly dropped is a field nobody finds out about until they need it.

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
    adapterVersion: PIPEDRIVE_ADAPTER_VERSION,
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
  extensions: Object.keys(extensions).length ? { pipedrive: extensions } : {},
  warnings,
});

/** What a mapper did not use, minus the empties and our own `__` notes. */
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

const ownerRef = (id: unknown): CanonicalEnvelope['relationships'] => {
  const owner = asId(id);
  return owner
    ? [{ category: 'users', objectType: 'user', objectId: owner, role: 'owner', required: false }]
    : [];
};

const customerRef = (p: Record<string, unknown>): CanonicalEnvelope['relationships'] => {
  const person = asId(p['__personId']) ?? asId(p['person_id']);
  return person
    ? [
        {
          category: 'contacts',
          objectType: 'person',
          objectId: person,
          role: 'contact',
          required: false,
        },
      ]
    : [];
};

const companyRef = (id: unknown): CanonicalEnvelope['relationships'] => {
  const org = asId(id);
  return org
    ? [
        {
          category: 'companies',
          objectType: 'organization',
          objectId: org,
          role: 'company',
          required: false,
        },
      ]
    : [];
};

/** The deal or Leads Inbox lead a row hangs off. Both are leads here. */
const leadRef = (p: Record<string, unknown>): CanonicalEnvelope['relationships'] => {
  const deal = asId(p['deal_id']);
  const lead = asString(p['lead_id']);
  return [
    ...(deal
      ? [
          {
            category: 'opportunities',
            objectType: 'deal',
            objectId: deal,
            role: 'lead',
            required: false,
          },
        ]
      : []),
    ...(lead
      ? [
          {
            category: 'opportunities',
            objectType: 'lead',
            objectId: lead,
            role: 'lead',
            required: false,
          },
        ]
      : []),
  ];
};

/**
 * Everything a task, a note or a file is on: its customer, its deal or lead, and its organization. The
 * importer keeps each one that came across, so a note on a deal shows on the deal and on its person.
 */
const onRefs = (p: Record<string, unknown>): CanonicalEnvelope['relationships'] => [
  ...customerRef(p),
  ...leadRef(p),
  ...companyRef(p['org_id'] ?? p['organization_id']),
];

/**
 * Custom values, keyed the way the custom-field importer keyed their fields. A value whose field did not come
 * across is left out, once a move rather than once a field: the owner's rule (2026-11-23) is that custom info
 * comes only when Custom fields is ticked.
 */
function customValues(
  entries: readonly (readonly [string, unknown])[],
  entity: FieldEntity,
  context: MappingContext,
  warnings: Warning[],
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  let missing = false;
  for (const [code, raw] of entries) {
    const value = plainValue(raw);
    if (value === null) continue;
    const known = context.customFields.get(`${entity}:${code}`);
    if (!known) {
      missing = true;
      continue;
    }
    out[known.key] = value;
  }
  if (missing)
    warnings.push({
      code: 'mapping.unknown_custom_field',
      field: 'customFields',
      message:
        'Custom info was left out, because Custom fields wasn’t ticked. Tick it on your next move to bring it.',
    });
  return out;
}

const customEntries = (p: Record<string, unknown>) =>
  Object.entries((p['custom_fields'] ?? {}) as Record<string, unknown>);

function userEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const name = asString(p['name']) ?? '';
  const [first, ...rest] = name.split(/\s+/).filter(Boolean);
  const admin =
    p['is_admin'] === true ||
    p['is_admin'] === 1 ||
    list(p['access']).some((a) => asString(a['app']) === 'sales' && a['admin'] === true);
  return envelopeOf(
    record,
    context,
    'user_identity',
    'users',
    {
      firstName: first ?? null,
      lastName: rest.join(' ') || null,
      email: asString(p['email']),
      phone: asString(p['phone']),
      roleName: admin ? 'admin' : 'user',
      active: p['active_flag'] !== false && p['is_deleted'] !== true,
    },
    leftovers(p, [
      'id',
      'name',
      'email',
      'phone',
      'is_admin',
      'access',
      'active_flag',
      'is_deleted',
    ]),
    [],
  );
}

function customFieldEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const raw = asString(p['field_type']) ?? '';
  const type = FIELD_TYPES[raw];
  const warnings: Warning[] = type
    ? []
    : [
        {
          code: 'mapping.unknown_field_type',
          field: 'field_type',
          message: `"${raw || 'unknown'}" is a field type we have no match for, so it comes across as plain text and the original is kept.`,
        },
      ];
  const name = asString(p['field_name']) ?? 'Unnamed field';
  return envelopeOf(
    record,
    context,
    'custom_field',
    'custom_fields',
    {
      name,
      // The same key the engine reads back as `fieldKey`, so a value finds its field.
      key: asString(p['fieldKey']) ?? name,
      type: type ?? 'text',
      options: list(p['options'])
        .map((o) => asString(o['label']))
        .filter((o): o is string => !!o)
        .map((o) => o.slice(0, 200)),
      required: (p['required_fields'] as { enabled?: boolean } | undefined)?.enabled === true,
      position: 0,
      appliesTo: asString(p['appliesTo']) ?? 'contact',
    },
    leftovers(p, [
      'field_name',
      'field_code',
      'field_type',
      'options',
      'required_fields',
      'is_custom_field',
      'entity',
      'appliesTo',
      'fieldKey',
      'dataType',
    ]),
    warnings,
  );
}

function tagEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  return envelopeOf(
    record,
    context,
    'tag',
    'tags',
    { name: (asString(p['label']) ?? 'Unnamed label').slice(0, 60), color: null },
    {},
    [],
  );
}

function companyEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const warnings: Warning[] = [];
  const name = asString(p['name']);
  if (!name)
    warnings.push({
      code: 'mapping.company_without_name',
      field: 'name',
      message: 'This organization had no name in Pipedrive.',
    });
  return envelopeOf(
    record,
    context,
    'company',
    'companies',
    {
      name: (name ?? 'Unnamed company').slice(0, 200),
      email: null,
      phone: null,
      website: asString(p['website'])?.slice(0, 400) ?? null,
      address: addressOf(p['address']),
      tags: (Array.isArray(p['__labels']) ? p['__labels'] : [])
        .map((t) => String(t).slice(0, 60))
        .filter(Boolean),
      customFields: customValues(customEntries(p), 'organization', context, warnings),
    },
    leftovers(p, [
      'id',
      'name',
      'website',
      'address',
      'label_ids',
      'custom_fields',
      'add_time',
      'update_time',
      'is_deleted',
    ]),
    warnings,
    ownerRef(p['owner_id']),
  );
}

function contactEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const warnings: Warning[] = [];
  const firstName = nameCase(asString(p['first_name']));
  const lastName = nameCase(asString(p['last_name']));
  const endpoints: {
    kind: 'phone' | 'email';
    value: string;
    primary: boolean;
    label?: string | null;
  }[] = [];
  const take = (kind: 'phone' | 'email', raw: unknown) => {
    const all = list(raw)
      .map((e) => ({
        value: asString(e['value']),
        primary: e['primary'] === true,
        label: asString(e['label']),
      }))
      .filter((e): e is { value: string; primary: boolean; label: string | null } => !!e.value);
    // One main one, the one Pipedrive calls primary or else the first.
    const main = all.find((e) => e.primary) ?? all[0];
    for (const e of all)
      endpoints.push({
        kind,
        value: e.value.slice(0, 320),
        primary: e === main,
        label: e.label?.slice(0, 60) ?? null,
      });
    return main?.value ?? null;
  };
  const email = take('email', p['emails']);
  const phone = take('phone', p['phones']);

  const marketing = (asString(p['marketing_status']) ?? '').toLowerCase();
  const consent = [
    {
      channel: 'email' as const,
      state: marketing === 'unsubscribed' ? ('opted_out' as const) : ('unknown' as const),
    },
  ];

  const relationships: CanonicalEnvelope['relationships'] = [...ownerRef(p['owner_id'])];
  const org = asId(p['org_id']);
  if (org)
    relationships.push({
      category: 'companies',
      objectType: 'organization',
      objectId: org,
      role: 'company',
      required: false,
    });

  return envelopeOf(
    record,
    context,
    'contact',
    'contacts',
    {
      firstName,
      lastName,
      fullName: [firstName, lastName].filter(Boolean).join(' ') || nameCase(asString(p['name'])),
      email,
      phone: phone?.slice(0, 40) ?? null,
      endpoints,
      address: addressOf(p['postal_address']),
      tags: (Array.isArray(p['__labels']) ? p['__labels'] : [])
        .map((t) => String(t).slice(0, 60))
        .filter(Boolean),
      customFields: customValues(customEntries(p), 'person', context, warnings),
      consent,
      notes: asString(p['notes'])?.slice(0, 4000) ?? null,
    },
    leftovers(p, [
      'id',
      'name',
      'first_name',
      'last_name',
      'emails',
      'phones',
      'postal_address',
      'owner_id',
      'org_id',
      'label_ids',
      'labels',
      'custom_fields',
      'marketing_status',
      'notes',
      'add_time',
      'update_time',
      'is_deleted',
    ]),
    warnings,
    relationships,
  );
}

function pipelineEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const synthetic = p['__synthetic'] === true;
  const stages = synthetic
    ? [{ name: 'New lead', kind: 'open' as const, position: 0, sourceId: LEADS_INBOX_STAGE }]
    : list(p['__stages'])
        .map((s, i) => ({
          name: (asString(s['name']) ?? `Stage ${i + 1}`).slice(0, 60),
          // Pipedrive's stages are all steps along the way; whether a deal was won is on the deal. The
          // importer adds the won and lost stages a board here needs.
          kind: 'open' as const,
          position: i,
          sourceId: asId(s['id']),
        }))
        .slice(0, 100);
  return envelopeOf(
    record,
    context,
    'pipeline',
    'pipelines',
    {
      name: (asString(p['name']) ?? 'Pipeline').slice(0, 80),
      position: synthetic ? 1000 : Math.max(0, Math.min(1000, Number(p['order_nr'] ?? 0) || 0)),
      stages,
    },
    synthetic
      ? {}
      : leftovers(p, ['id', 'name', 'order_nr', 'add_time', 'update_time', 'is_deleted']),
    [],
  );
}

const DEAL_STATUS: Readonly<Record<string, 'open' | 'won' | 'lost'>> = {
  open: 'open',
  won: 'won',
  lost: 'lost',
};

/** What Pipedrive calls where a deal came from, in words, or nothing when it only says "typed in". */
const originWords = (v: unknown): string | null => {
  const s = asString(v);
  if (!s || /^manually[\s_]?created$/i.test(s)) return null;
  return s.replace(/([a-z])([A-Z])/g, '$1 $2').slice(0, 200);
};

function dealEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const warnings: Warning[] = [];
  const rawStatus = (asString(p['status']) ?? 'open').toLowerCase();
  const status = DEAL_STATUS[rawStatus] ?? 'open';
  if (!DEAL_STATUS[rawStatus])
    warnings.push({
      code: 'mapping.unknown_lead_status',
      field: 'status',
      message: `"${rawStatus}" is not a state HandsFreeOS keeps for a lead, so it comes across as still open and the original is kept.`,
    });
  // A deal on an organization with nobody named belongs to that company here.
  const relationships: CanonicalEnvelope['relationships'] = [
    ...customerRef(p),
    ...companyRef(p['org_id']),
  ];
  const pipeline = asId(p['pipeline_id']);
  if (pipeline)
    relationships.push({
      category: 'pipelines',
      objectType: 'pipeline',
      objectId: pipeline,
      role: 'pipeline',
      required: true,
    });
  relationships.push(...ownerRef(p['owner_id']));
  const closed = status !== 'open';
  return envelopeOf(
    record,
    context,
    'lead',
    'opportunities',
    {
      title: (asString(p['title']) ?? 'Deal').slice(0, 160),
      valueCents: cents(p['value']),
      status,
      source: originWords(p['origin']),
      sourceStageId: asId(p['stage_id']),
      expectedCloseOn: asString(p['expected_close_date'])?.slice(0, 10) ?? null,
      stageEnteredAt:
        asDate(p['stage_change_time'])?.toISOString() ??
        record.sourceCreatedAt?.toISOString() ??
        null,
      closedAt: closed
        ? ((
            asDate(p['won_time']) ??
            asDate(p['lost_time']) ??
            asDate(p['close_time']) ??
            record.sourceUpdatedAt
          )?.toISOString() ?? null)
        : null,
      lostReason: asString(p['lost_reason'])?.slice(0, 300) ?? null,
      customFields: customValues(customEntries(p), 'deal', context, warnings),
    },
    leftovers(p, [
      'id',
      'title',
      'value',
      'status',
      'origin',
      'stage_id',
      'pipeline_id',
      'person_id',
      'org_id',
      'owner_id',
      'expected_close_date',
      'stage_change_time',
      'won_time',
      'lost_time',
      'close_time',
      'lost_reason',
      'custom_fields',
      'add_time',
      'update_time',
      'is_deleted',
    ]),
    warnings,
    relationships,
  );
}

/** A lead in Pipedrive's Leads Inbox: a lead here too, on the board made for them. */
function inboxLeadEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const warnings: Warning[] = [];
  const value = (p['value'] ?? {}) as Record<string, unknown>;
  const relationships: CanonicalEnvelope['relationships'] = [
    ...customerRef(p),
    ...companyRef(p['organization_id']),
    {
      category: 'pipelines',
      objectType: 'pipeline',
      objectId: LEADS_INBOX_PIPELINE,
      role: 'pipeline',
      required: true,
    },
    ...ownerRef(p['owner_id']),
  ];
  const archived = p['is_archived'] === true;
  return envelopeOf(
    record,
    context,
    'lead',
    'opportunities',
    {
      title: (asString(p['title']) ?? 'Lead').slice(0, 160),
      valueCents: cents(value['amount']),
      status: archived ? 'abandoned' : 'open',
      source: asString(p['source_name'])?.slice(0, 200) ?? originWords(p['origin']),
      sourceStageId: LEADS_INBOX_STAGE,
      expectedCloseOn: asString(p['expected_close_date'])?.slice(0, 10) ?? null,
      stageEnteredAt: record.sourceCreatedAt?.toISOString() ?? null,
      closedAt: archived ? (record.sourceUpdatedAt?.toISOString() ?? null) : null,
      lostReason: archived ? (asString(p['archive_reason'])?.slice(0, 300) ?? null) : null,
      customFields: customValues(
        Object.entries(p).filter(([k]) => HASH_KEY.test(k)),
        'deal',
        context,
        warnings,
      ),
    },
    leftovers(p, [
      'id',
      'title',
      'value',
      'is_archived',
      'archive_reason',
      'source_name',
      'origin',
      'person_id',
      'organization_id',
      'owner_id',
      'expected_close_date',
      'add_time',
      'update_time',
      ...Object.keys(p).filter((k) => HASH_KEY.test(k)),
    ]),
    warnings,
    relationships,
  );
}

function calendarEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  return envelopeOf(
    record,
    context,
    'calendar',
    'calendars',
    {
      name: 'Meetings from Pipedrive',
      description:
        'The meetings from Pipedrive, at the times they were booked for. Set its hours here before you take bookings on it.',
      timezone: context.timezone,
      minutes: 60,
      active: true,
    },
    {},
    [],
  );
}

const MEETING_USED = [
  'id',
  'subject',
  'type',
  'due_date',
  'due_time',
  'duration',
  'done',
  'note',
  'location',
  'person_id',
  'participants',
  'owner_id',
  'add_time',
  'update_time',
  'is_deleted',
  'marked_as_done_time',
];

function meetingEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const warnings: Warning[] = [];
  const startsAt =
    activityStart(p, context.timezone) ??
    record.sourceCreatedAt?.toISOString() ??
    new Date().toISOString();
  let minutes = durationMinutes(p['duration']);
  if (!minutes) {
    minutes = 60;
    warnings.push({
      code: 'mapping.appointment_length_assumed',
      field: 'duration',
      message:
        'Pipedrive did not say how long this meeting was, so it comes across as an hour and the original is kept.',
    });
  }
  const endsAt = new Date(new Date(startsAt).getTime() + minutes * 60_000).toISOString();
  const where =
    asString((p['location'] as Record<string, unknown> | null)?.['value']) ??
    asString(p['conference_meeting_url']);
  const relationships: CanonicalEnvelope['relationships'] = [
    {
      category: 'calendars',
      objectType: 'calendar',
      objectId: MEETINGS_CALENDAR,
      role: 'calendar',
      required: true,
    },
    ...customerRef(p),
    ...ownerRef(p['owner_id']),
  ];
  return envelopeOf(
    record,
    context,
    'appointment',
    'appointments',
    {
      title: (asString(p['subject']) ?? 'Meeting').slice(0, 200),
      startsAt,
      endsAt,
      status: p['done'] === true ? 'completed' : 'scheduled',
      notes: htmlToText(asString(p['note']) ?? '').slice(0, 5000) || null,
      where: where?.slice(0, 500) ?? null,
    },
    leftovers(p, [...MEETING_USED, 'conference_meeting_url']),
    warnings,
    relationships,
  );
}

/** "call" → "Call", "follow_up" → "Follow up". */
const typeWords = (v: unknown): string => {
  const s = (asString(v) ?? 'task').replace(/[_-]+/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
};

function activityEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const done = p['done'] === true;
  const notes = [htmlToText(asString(p['note']) ?? ''), asString(p['public_description'])]
    .filter(Boolean)
    .join('\n\n');
  return envelopeOf(
    record,
    context,
    'task',
    'tasks',
    {
      title: (asString(p['subject']) ?? typeWords(p['type'])).slice(0, 200),
      notes: notes.slice(0, 10_000) || null,
      dueAt: activityStart(p, context.timezone),
      doneAt: done
        ? (asDate(p['marked_as_done_time']) ?? record.sourceUpdatedAt ?? new Date()).toISOString()
        : null,
    },
    leftovers(p, [...MEETING_USED, 'public_description']),
    [],
    [...onRefs(p), ...ownerRef(p['owner_id'])],
  );
}

function noteEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const text = htmlToText(asString(p['content']) ?? '');
  // A note on a deal or an organization lands on the customer's timeline here, so it says what it was about.
  const deal = asString((p['deal'] as Record<string, unknown> | null)?.['title']);
  const org = asString((p['organization'] as Record<string, unknown> | null)?.['name']);
  const about =
    deal && !asId(p['person_id'])
      ? `About the deal “${deal}”:\n`
      : org && !asId(p['person_id']) && !asId(p['deal_id'])
        ? `About ${org}:\n`
        : '';
  return envelopeOf(
    record,
    context,
    'note',
    'tasks',
    {
      body: (about + text).slice(0, 10_000) || '(empty note)',
      occurredAt: (record.sourceCreatedAt ?? new Date()).toISOString(),
    },
    leftovers(p, [
      'id',
      'content',
      'person_id',
      'deal_id',
      'org_id',
      'lead_id',
      'user_id',
      'person',
      'deal',
      'organization',
      'user',
      'add_time',
      'update_time',
      'active_flag',
      'last_update_user_id',
    ]),
    [],
    [...onRefs(p), ...ownerRef(p['user_id'])],
  );
}

function productEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const prices = list(p['prices']);
  const warnings: Warning[] =
    new Set(prices.map((x) => asString(x['currency']))).size > 1
      ? [
          {
            code: 'mapping.product_currencies',
            field: 'prices',
            message:
              'This product had prices in more than one currency in Pipedrive. It comes across at the first one, and the others are kept.',
          },
        ]
      : [];
  return envelopeOf(
    record,
    context,
    'product',
    'products',
    {
      name: (asString(p['name']) ?? 'Product').slice(0, 200),
      description: asString(p['description'])?.slice(0, 2000) ?? null,
      unitPriceCents: cents(prices[0]?.['price']),
      unitLabel: (asString(p['unit']) ?? 'each').slice(0, 40),
      taxable: Number(p['tax'] ?? 0) > 0,
      active: p['is_deleted'] !== true,
    },
    leftovers(p, [
      'id',
      'name',
      'description',
      'unit',
      'tax',
      'is_deleted',
      'add_time',
      'update_time',
    ]),
    warnings,
  );
}

/**
 * A file on a record. The engine copies it here with the token (`mediaAuth`) and keeps it on the record it
 * points at: the person first, then the deal or lead, then the organization, the first that came across.
 */
function fileEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const relationships = onRefs(p);
  const size = Number(p['file_size']);
  return envelopeOf(
    record,
    context,
    'file',
    'files',
    {
      url: `${V1}/files/${encodeURIComponent(record.objectId)}/download`,
      name: (asString(p['file_name']) ?? asString(p['name']) ?? `File ${record.objectId}`).slice(
        0,
        300,
      ),
      mime: asString(p['file_type'])?.includes('/') ? asString(p['file_type']) : null,
      sizeBytes: Number.isFinite(size) && size >= 0 ? Math.round(size) : null,
      addedAt: record.sourceCreatedAt?.toISOString() ?? null,
    },
    leftovers(p, [
      'id',
      'file_name',
      'name',
      'file_type',
      'file_size',
      'deal_id',
      'lead_id',
      'person_id',
      'org_id',
      'add_time',
      'update_time',
      'active_flag',
      'url',
    ]),
    [],
    relationships,
  );
}
