/**
 * Reading Copper.
 *
 * This is the only file in HandsFreeOS that knows what a Copper payload looks like. Everything past `normalize`
 * is the canonical shape, exactly as it is for GoHighLevel, and the import engine cannot tell the two apart.
 *
 * **How it connects.** Copper has no sign-in for an app like ours: a business makes an API key in Copper
 * (Settings → Integrations → API Keys) and pastes it here with the email address of the Copper user it belongs
 * to. Every request carries both (`X-PW-AccessToken`, `X-PW-UserEmail`), so both are sealed together as this
 * connection's one token. They never leave the worker, and they are never logged.
 *
 * **Read-only.** Copper's searches are POSTs, but they only read. Nothing in this file creates, changes or
 * deletes anything in Copper.
 *
 * **What comes across, and as what.**
 *   - People are customers. Copper's *leads* (people not yet qualified) are customers too, tagged
 *     "Lead: <status>" so they can be found; a lead Copper has already converted is left out, because the
 *     person and the deal it became come across on their own.
 *   - Companies are companies; opportunities are leads in a pipeline (HandsFreeOS calls a deal a lead).
 *   - Pipelines keep their stages in order. Copper decides won and lost with a status on the deal, not a stage,
 *     so every stage is an open one and the importer adds Won and Lost.
 *   - Tasks are tasks. Notes, calls and meetings somebody logged are notes on the customer's timeline, each
 *     saying what kind it was. The free-text "Details" on a person, lead, company or deal becomes a note too.
 *   - Custom fields come across as fields, on customers, companies or leads, with their values.
 *
 * **What does not**, and is said so on the scan: emails Copper synced from a mailbox and the changes Copper
 * logs by itself (a stage moving, a field edited), tasks linked to nothing or to a project, projects, and
 * "Connect" fields (a link from one record to another, which a field here cannot hold).
 *
 * **Verified against** Copper's published Developer API v1 (developer.copper.com, read 3 Dec 2026): the
 * headers, the 200-a-page search with its 100,000-record ceiling, the 180-requests-a-minute limit, and the
 * shapes below. It has not been run against a live Copper account from this repository, so it is built the
 * same careful way as GoHighLevel's: whatever a mapper does not use is kept in `extensions.copper`, and a
 * refusal is reported as a refusal rather than as an empty account.
 */
import { createHash } from 'node:crypto';
import type {
  CanonicalEnvelope,
  CapabilityManifest,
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
  SourceScope,
} from '@hfos/core/server';
import {
  CANONICAL_SCHEMA_VERSION,
  migrationCategory,
  releaseCapability,
  SourceRateLimitError,
} from '@hfos/core/server';

export const COPPER_ADAPTER_VERSION = '1.0.0';
const SYSTEM = 'copper';
const API_BASE = 'https://api.copper.com/developer_api/v1';

/** Copper's largest page. */
const PAGE_SIZE = 200;
/** Copper stops any search at its first 100,000 records, however it is paged. */
const SEARCH_CAP = 100_000;
/**
 * Copper allows 180 requests a minute per account. One every 350 ms is 171, so one move never uses up a
 * business's whole allowance, and a 429 is waited out anyway.
 */
const MIN_GAP_MS = 350;
/**
 * A 429 is waited out here only when Copper asks for a few seconds. A longer wait goes back to the engine as a
 * `SourceRateLimitError`, which puts the batch back in the queue rather than holding the loop that also sends a
 * business's texts and emails.
 */
const SHORT_WAIT_MS = 5_000;
const RATE_LIMIT_TRIES = 3;
/** Copper's window is a minute; when it doesn't say how long, the batch waits that long. */
const RATE_LIMIT_WINDOW_MS = 60_000;
const NETWORK_TRIES = 3;
/** Field shapes, customer sources and the rest are read once every few minutes, not once a page. */
const LOOKUP_TTL_MS = 10 * 60_000;

// ---------- the credential ----------

/** What a Copper connection's sealed token holds: the API key and the email of the user it belongs to. */
export interface CopperKey {
  readonly email: string;
  readonly apiKey: string;
}

/** Both halves in the one sealed value, because neither works without the other. */
export const packCopperKey = (key: CopperKey): string =>
  JSON.stringify({ email: key.email, apiKey: key.apiKey });

function unpackCopperKey(token: string): CopperKey {
  try {
    const parsed = JSON.parse(token) as Partial<CopperKey>;
    if (parsed.email && parsed.apiKey) return { email: parsed.email, apiKey: parsed.apiKey };
  } catch {
    // Falls through to the plain refusal below.
  }
  throw new CopperError(
    'This Copper connection is missing its API key. Connect Copper again from Migrations.',
    401,
    'unauthorized',
  );
}

const EMAIL_LIKE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// ---------- small readers ----------

class CopperError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code:
      | 'unauthorized'
      | 'forbidden'
      | 'not_found'
      | 'rate_limited'
      | 'http_error'
      | 'bad_input'
      | 'repeated_page',
    readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = 'CopperError';
  }
}

type Row = Record<string, unknown>;

const checksum = (v: unknown) =>
  createHash('sha256')
    .update(JSON.stringify(v ?? null))
    .digest('hex')
    .slice(0, 32);

const asString = (v: unknown): string | null =>
  typeof v === 'string' && v.trim() ? v.trim() : null;

/** Copper's ids are numbers; ours are strings. */
const idOf = (v: unknown): string | null =>
  typeof v === 'number' && Number.isFinite(v) ? String(v) : asString(v);

/** Copper's moments are Unix seconds. A thirteen-digit one is read as milliseconds rather than the year 50,000. */
export const fromUnix = (v: unknown): Date | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : NaN;
  if (!Number.isFinite(n) || n <= 0) return null;
  const d = new Date(n > 1e12 ? n : n * 1000);
  return Number.isFinite(d.getTime()) ? d : null;
};

const unixOf = (v: unknown): number | null => {
  const d = fromUnix(v);
  return d ? Math.floor(d.getTime() / 1000) : null;
};

/** The day a moment falls on in the business's own time zone, as `YYYY-MM-DD`. */
export function dayIn(timeZone: string | null | undefined, at: Date): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: timeZone || 'UTC',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(at);
  } catch {
    return at.toISOString().slice(0, 10);
  }
}

/** Copper's close date is `M/D/YYYY`, written out. Anything else is left as nothing rather than guessed at. */
export function closeDay(v: unknown): string | null {
  const s = asString(v);
  if (!s) return null;
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (us) return `${us[3]}-${us[1]!.padStart(2, '0')}-${us[2]!.padStart(2, '0')}`;
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  return null;
}

/** Whole cents from an amount in currency units. Money is never a float here. */
const centsOf = (v: unknown): number => {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.round(n * 100)) : 0;
};

/**
 * A country as two letters. Copper keeps whatever was typed ("United States", "USA", "us"); cutting that to
 * two characters made "Un". The usual spellings are read; anything else is left out and kept in extensions.
 */
const COUNTRY_NAMES: Readonly<Record<string, string>> = {
  'united states': 'US',
  'united states of america': 'US',
  usa: 'US',
  'u.s.': 'US',
  'u.s.a.': 'US',
  america: 'US',
  canada: 'CA',
  'united kingdom': 'GB',
  uk: 'GB',
  'great britain': 'GB',
  england: 'GB',
  australia: 'AU',
  'new zealand': 'NZ',
  ireland: 'IE',
  mexico: 'MX',
};
export function countryCode(v: unknown): string | null {
  const s = asString(v);
  if (!s) return null;
  if (/^[a-z]{2}$/i.test(s)) return s.toUpperCase();
  return COUNTRY_NAMES[s.toLowerCase()] ?? null;
}

/** First and last from one name, split once at the last space, never guessed at further. */
function splitName(name: string | null): { first: string | null; last: string | null } {
  if (!name) return { first: null, last: null };
  const at = name.lastIndexOf(' ');
  if (at <= 0) return { first: name, last: null };
  return { first: name.slice(0, at).trim() || null, last: name.slice(at + 1).trim() || null };
}

const listOf = (v: unknown): Row[] =>
  Array.isArray(v) ? (v.filter((x) => x && typeof x === 'object') as Row[]) : [];

/** Fields a mapper has used; whatever is left over is kept rather than dropped. */
const leftovers = (payload: Row, used: readonly string[]) => {
  const rest: Row = {};
  for (const [k, v] of Object.entries(payload)) {
    if (used.includes(k) || k.startsWith('__')) continue;
    if (v === null || v === undefined || v === '') continue;
    if (Array.isArray(v) && v.length === 0) continue;
    rest[k] = v;
  }
  return rest;
};

// ---------- custom fields ----------

/** Copper's field types, as far as they map. A Connect field links two records and is not a value at all. */
const FIELD_TYPES: Readonly<Record<string, string>> = {
  String: 'text',
  Text: 'long_text',
  Dropdown: 'choice',
  MultiSelect: 'multi_choice',
  Date: 'date',
  Checkbox: 'boolean',
  Float: 'number',
  Percentage: 'number',
  Currency: 'money',
  URL: 'url',
};

/** Which of HandsFreeOS's records a Copper field lands on. Projects and tasks have no fields here. */
const FIELD_ENTITY: Readonly<Record<string, 'contact' | 'company' | 'lead'>> = {
  person: 'contact',
  lead: 'contact',
  company: 'company',
  opportunity: 'lead',
};

/** The source id a field's shape is kept under: one per Copper field and per kind of record it lands on. */
const fieldSourceId = (definitionId: string, entity: 'contact' | 'company' | 'lead') =>
  `${definitionId}:${entity}`;

interface FieldDefinition {
  readonly id: string;
  readonly name: string;
  readonly dataType: string;
  readonly availableOn: readonly string[];
  readonly options: ReadonlyMap<string, string>;
}

/**
 * A record's custom-field values, read into plain values by the field's id: a dropdown's option id is its
 * name, a date is the day it falls on in the business's time zone, a checkbox is true or false. Done while
 * reading, because only here are the field shapes and their options to hand.
 */
export function readFieldValues(
  raw: unknown,
  definitions: ReadonlyMap<string, FieldDefinition>,
  timeZone: string | null | undefined,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of listOf(raw)) {
    const id = idOf(f['custom_field_definition_id']);
    const def = id ? definitions.get(id) : undefined;
    const value = f['value'];
    if (!id || !def || value === null || value === undefined || value === '') continue;
    switch (def.dataType) {
      case 'Dropdown': {
        const name = def.options.get(String(value));
        if (name) out[id] = name;
        break;
      }
      case 'MultiSelect': {
        const names = (Array.isArray(value) ? value : [value])
          .map((v) => def.options.get(String(v)))
          .filter((n): n is string => !!n);
        if (names.length) out[id] = names;
        break;
      }
      case 'Date': {
        const at = fromUnix(value);
        if (at) out[id] = dayIn(timeZone, at);
        break;
      }
      case 'Checkbox':
        out[id] = value === true || value === 'true' || value === 1;
        break;
      case 'Float':
      case 'Percentage':
      case 'Currency': {
        const n = typeof value === 'number' ? value : Number(value);
        if (Number.isFinite(n)) out[id] = n;
        break;
      }
      case 'Connect':
        break;
      default:
        if (Array.isArray(value)) {
          if (value.length) out[id] = value.map(String).join(', ');
        } else out[id] = typeof value === 'string' ? value : String(value);
    }
  }
  return out;
}

/** The read values, keyed by the field as it was brought across. A value whose field didn't come is left out. */
function customValues(
  payload: Row,
  context: MappingContext,
  entity: 'contact' | 'company' | 'lead',
  warnings: { code: string; field?: string | null; message: string }[],
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const values = (payload['__fields'] ?? {}) as Record<string, unknown>;
  for (const [definitionId, value] of Object.entries(values)) {
    const known = context.customFields.get(fieldSourceId(definitionId, entity));
    if (!known) {
      // The owner's rule (2026-11-23): custom info comes only when Custom fields is ticked. Said once for the
      // move, not once a field: `field` is what findings are grouped by.
      warnings.push({
        code: 'mapping.unknown_custom_field',
        field: 'custom_fields',
        message:
          'Custom info was left out, because Custom fields wasn’t ticked. Tick it on your next move to bring it.',
      });
      continue;
    }
    out[known.key] = value;
  }
  return out;
}

// ---------- the categories ----------

/** The categories Copper has something for, in the order the scan lists them. */
const CATEGORIES = [
  'users',
  'custom_fields',
  'tags',
  'companies',
  'contacts',
  'pipelines',
  'opportunities',
  'tasks',
] as const;
type CopperCategory = (typeof CATEGORIES)[number];

/** What each category is called in a sentence. */
const CATEGORY_WORDS: Readonly<Record<CopperCategory, string>> = {
  users: 'your team',
  custom_fields: 'custom fields',
  tags: 'tags',
  companies: 'companies',
  contacts: 'people and leads',
  pipelines: 'pipelines',
  opportunities: 'opportunities',
  tasks: 'tasks and activities',
};

/** The kinds of record whose Details become a note, walked after the tasks and the logged activities. */
const DETAIL_KINDS = ['person', 'lead', 'company', 'opportunity'] as const;
type DetailKind = (typeof DETAIL_KINDS)[number];
const SEARCH_PATH: Readonly<Record<DetailKind, string>> = {
  person: '/people/search',
  lead: '/leads/search',
  company: '/companies/search',
  opportunity: '/opportunities/search',
};
const GET_PATH: Readonly<Record<DetailKind, string>> = {
  person: '/people',
  lead: '/leads',
  company: '/companies',
  opportunity: '/opportunities',
};

/** The tasks category walks these in turn: Copper's tasks, then what people logged, then each kind's Details. */
const TASK_PHASES = [
  'tasks',
  'activities',
  ...DETAIL_KINDS.map((k) => `details:${k}` as const),
] as const;

/** Said on the scan, so nobody goes looking for what was never coming. */
const TASKS_LEFT_BEHIND: SourceFinding = {
  code: 'copper.activities_left_behind',
  capability: 'needs_review',
  severity: 'info',
  summary:
    'Notes, calls and meetings your team logged in Copper come across as notes. Synced emails and the changes Copper logs by itself don’t.',
  whatImports:
    'Every task linked to a person, lead, company or opportunity, every note, call and meeting somebody logged, and the Details written on each record.',
  whatChanges:
    'Emails Copper copied in from a mailbox, and its own history lines like “stage changed”, stay in Copper. So do tasks linked to nothing or to a project, because there is nowhere here to put them yet.',
  recommendedAction: null,
};

// ---------- the adapter ----------

interface Lookups {
  readonly fields: ReadonlyMap<string, FieldDefinition>;
  readonly sources: ReadonlyMap<string, string>;
  readonly lossReasons: ReadonlyMap<string, string>;
  readonly contactTypes: ReadonlyMap<string, string>;
  /** The kinds of activity people log by hand: Note is always id 0; the rest are the account's own. */
  readonly activityTypes: ReadonlyMap<string, string>;
}

/** Where a search has got to: the page, and the creation time the current stretch of 100,000 started from. */
interface SearchCursor {
  page: number;
  after?: number;
  before?: number;
  lastId?: string;
}

/** Links a task, an activity or some Details point at, worked out while reading so `normalize` needs nothing. */
interface Links {
  contact?: { type: 'person' | 'lead'; id: string } | null;
  company?: string | null;
  opportunity?: string | null;
}

export interface CopperAdapterOptions {
  /** The pause between two requests for one account. The tests set it to nothing. */
  readonly minGapMs?: number;
}

export function createCopperAdapter(options: CopperAdapterOptions = {}): CrmSourceAdapter {
  const gap = options.minGapMs ?? MIN_GAP_MS;
  /** When the next request for each account may go, so one move stays under Copper's limit. */
  const nextSlot = new Map<string, number>();
  const lookupCache = new Map<string, { at: number; value: Promise<Lookups> }>();

  const throttle = async (key: CopperKey) => {
    const slotKey = key.email.toLowerCase();
    const now = Date.now();
    const at = Math.max(now, nextSlot.get(slotKey) ?? 0);
    nextSlot.set(slotKey, at + gap);
    if (at > now) await new Promise((r) => setTimeout(r, at - now));
  };

  const callOnce = async <T>(
    key: CopperKey,
    path: string,
    init: { readonly body?: unknown; readonly timeoutMs?: number },
  ): Promise<{ body: T; total: number | null }> => {
    await throttle(key);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), init.timeoutMs ?? 30_000);
    try {
      const res = await fetch(`${API_BASE}${path}`, {
        method: init.body === undefined ? 'GET' : 'POST',
        headers: {
          'X-PW-AccessToken': key.apiKey,
          'X-PW-Application': 'developer_api',
          'X-PW-UserEmail': key.email,
          'Content-Type': 'application/json',
          accept: 'application/json',
        },
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
        signal: controller.signal,
      });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        const code =
          res.status === 401
            ? 'unauthorized'
            : res.status === 403
              ? 'forbidden'
              : res.status === 404
                ? 'not_found'
                : res.status === 429
                  ? 'rate_limited'
                  : res.status === 400 || res.status === 422
                    ? 'bad_input'
                    : 'http_error';
        const retryAfter = Number(res.headers.get('retry-after'));
        throw new CopperError(
          `Copper answered ${res.status}${text ? `: ${text.slice(0, 200)}` : ''}`,
          res.status,
          code,
          // Seconds, as Copper sends it. A long one is the engine's to wait out, not this loop's.
          Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : undefined,
        );
      }
      const total = Number(res.headers.get('x-pw-total'));
      return {
        body: (await res.json()) as T,
        total: res.headers.has('x-pw-total') && Number.isFinite(total) ? total : null,
      };
    } finally {
      clearTimeout(timer);
    }
  };

  /** One request, waiting out Copper's limit and a dropped connection rather than failing on them. */
  const call = async <T>(
    key: CopperKey,
    path: string,
    init: { readonly body?: unknown; readonly timeoutMs?: number } = {},
  ): Promise<{ body: T; total: number | null }> => {
    for (let attempt = 1; ; attempt++) {
      try {
        return await callOnce<T>(key, path, init);
      } catch (e) {
        const err = e as CopperError;
        const dropped = !(e instanceof CopperError) || [502, 503, 504].includes(err.status);
        if (dropped && attempt < NETWORK_TRIES) {
          await new Promise((r) => setTimeout(r, 2_000 * attempt));
          continue;
        }
        if (err.code !== 'rate_limited') throw e;
        const wait = err.retryAfterMs ?? 2_000 * attempt;
        if (attempt >= RATE_LIMIT_TRIES || wait > SHORT_WAIT_MS)
          throw new SourceRateLimitError(
            'Copper asked us to slow down. The move carries on by itself in a minute.',
            err.retryAfterMs ?? RATE_LIMIT_WINDOW_MS,
          );
        await new Promise((r) => setTimeout(r, wait));
      }
    }
  };

  const keyOf = (connection: SourceConnection) => unpackCopperKey(connection.accessToken);

  /** A small list that may be refused (a plan without leads, a user who can't see sources): empty, then. */
  const optional = async <T>(key: CopperKey, path: string): Promise<T | null> => {
    try {
      return (await call<T>(key, path)).body;
    } catch (e) {
      if (e instanceof CopperError && ['forbidden', 'not_found', 'bad_input'].includes(e.code))
        return null;
      throw e;
    }
  };

  const namesById = (rows: unknown): Map<string, string> =>
    new Map(
      listOf(rows)
        .map((r) => [idOf(r['id']), asString(r['name'])] as const)
        .filter((p): p is readonly [string, string] => !!p[0] && !!p[1]),
    );

  const loadLookups = async (key: CopperKey): Promise<Lookups> => {
    const [defs, sources, losses, types, activityTypes] = await Promise.all([
      optional<Row[]>(key, '/custom_field_definitions'),
      optional<Row[]>(key, '/customer_sources'),
      optional<Row[]>(key, '/loss_reasons'),
      optional<Row[]>(key, '/contact_types'),
      optional<{ user?: Row[] }>(key, '/activity_types'),
    ]);
    const fields = new Map<string, FieldDefinition>();
    for (const d of listOf(defs)) {
      const id = idOf(d['id']);
      const name = asString(d['name']);
      if (!id || !name) continue;
      fields.set(id, {
        id,
        name,
        dataType: asString(d['data_type']) ?? 'String',
        availableOn: (Array.isArray(d['available_on']) ? d['available_on'] : []).map(String),
        options: namesById(d['options']),
      });
    }
    const userTypes = namesById(activityTypes?.user);
    // Note is hard-coded as id 0 in every account; it is the one that matters most, so it is never missing.
    if (!userTypes.has('0')) userTypes.set('0', 'Note');
    return {
      fields,
      sources: namesById(sources),
      lossReasons: namesById(losses),
      contactTypes: namesById(types),
      activityTypes: userTypes,
    };
  };

  /**
   * The lookups for one account, read once and kept for a few minutes. A failed read is not kept. Keyed by the
   * pair itself, in this process's memory only: hashing the key would only dress it up as something stored.
   */
  const lookups = (key: CopperKey): Promise<Lookups> => {
    const cacheKey = `${key.email.toLowerCase()}\n${key.apiKey}`;
    const hit = lookupCache.get(cacheKey);
    if (hit && Date.now() - hit.at < LOOKUP_TTL_MS) return hit.value;
    const value = loadLookups(key);
    lookupCache.set(cacheKey, { at: Date.now(), value });
    value.catch(() => lookupCache.delete(cacheKey));
    return value;
  };

  /**
   * One page of a search, oldest first.
   *
   * Sorted by when each record was made, because that never changes while we read: sorted by name or by last
   * change, a record edited mid-walk moves pages and is read twice or not at all. Copper stops every search at
   * 100,000 records, so at the end of each stretch the walk starts again from the last creation time it saw;
   * the few records made in that same second are read twice, and the source mapping makes the second time a
   * no-op.
   */
  const searchPage = async (
    key: CopperKey,
    path: string,
    filters: Row,
    cursor: SearchCursor | null,
  ): Promise<{ rows: Row[]; next: SearchCursor | null; total: number | null }> => {
    const at: SearchCursor = cursor ?? { page: 1 };
    const { body, total } = await call<Row[]>(key, path, {
      body: {
        ...filters,
        page_size: PAGE_SIZE,
        page_number: at.page,
        sort_by: 'date_created',
        sort_direction: 'asc',
        ...(at.after ? { minimum_created_date: at.after } : {}),
      },
    });
    const rows = listOf(body);
    const last = rows[rows.length - 1];
    const lastId = last ? (idOf(last['id']) ?? undefined) : undefined;
    // A full page that ends where the last one did is the last one again. Reading on would count the same
    // records forever, so the batch stops with this sentence, which is ours to fix.
    if (lastId && at.lastId === lastId && rows.length === PAGE_SIZE)
      throw new CopperError(
        `Copper handed back the same page twice reading ${path}. We stopped rather than count the same records again.`,
        500,
        'repeated_page',
      );
    if (rows.length < PAGE_SIZE) return { rows, next: null, total };
    if (at.page * PAGE_SIZE < SEARCH_CAP)
      return { rows, next: { page: at.page + 1, after: at.after, lastId }, total };
    const after = unixOf(last?.['date_created']);
    if (!after || after === at.after)
      throw new CopperError(
        `More than ${SEARCH_CAP.toLocaleString('en-US')} records in Copper share one creation time, so we can't page past them.`,
        500,
        'repeated_page',
      );
    return { rows, next: { page: 1, after, lastId }, total };
  };

  /**
   * One page of logged activities. Copper offers no sort for these, so the stretch past 100,000 is walked
   * backwards by date instead (newest first is how Copper hands them out), and the guard stops a walk that
   * would not move.
   */
  const activityPage = async (
    key: CopperKey,
    types: ReadonlyMap<string, string>,
    cursor: SearchCursor | null,
  ): Promise<{ rows: Row[]; next: SearchCursor | null; total: number | null }> => {
    const at: SearchCursor = cursor ?? { page: 1 };
    const { body, total } = await call<Row[]>(key, '/activities/search', {
      body: {
        activity_types: [...types.keys()].map((id) => ({ id: Number(id), category: 'user' })),
        page_size: PAGE_SIZE,
        page_number: at.page,
        ...(at.before ? { maximum_activity_date: at.before } : {}),
      },
    });
    const rows = listOf(body);
    const last = rows[rows.length - 1];
    const lastId = last ? (idOf(last['id']) ?? undefined) : undefined;
    if (lastId && at.lastId === lastId && rows.length === PAGE_SIZE)
      throw new CopperError(
        'Copper handed back the same page of activities twice. We stopped rather than count the same notes again.',
        500,
        'repeated_page',
      );
    if (rows.length < PAGE_SIZE) return { rows, next: null, total };
    if (at.page * PAGE_SIZE < SEARCH_CAP)
      return { rows, next: { page: at.page + 1, before: at.before, lastId }, total };
    const oldest = Math.min(
      ...rows.map((r) => unixOf(r['activity_date']) ?? Number.POSITIVE_INFINITY),
    );
    if (!Number.isFinite(oldest) || (at.before !== undefined && oldest >= at.before))
      throw new CopperError(
        `Copper has more than ${SEARCH_CAP.toLocaleString('en-US')} activities in one stretch we can't page past.`,
        500,
        'repeated_page',
      );
    return { rows, next: { page: 1, before: oldest, lastId }, total };
  };

  const record = (objectType: string, raw: Row, payload: Row = raw): SourceRecord | null => {
    const id = idOf(raw['id']);
    if (!id) return null;
    return {
      objectType,
      objectId: id,
      sourceCreatedAt: fromUnix(raw['date_created']),
      sourceUpdatedAt: fromUnix(raw['date_modified']) ?? fromUnix(raw['date_created']),
      payload,
    };
  };

  /** What a list call's options leave in: only changes since the last read, when one is asked for. */
  const keep = (r: SourceRecord, options: ListOptions) =>
    !options.changedSince || !r.sourceUpdatedAt || r.sourceUpdatedAt > options.changedSince;

  const highWater = (records: readonly SourceRecord[]): Date | null =>
    records.reduce<Date | null>(
      (max, r) =>
        r.sourceUpdatedAt && (!max || r.sourceUpdatedAt > max) ? r.sourceUpdatedAt : max,
      null,
    );

  /** A record with its custom values read and its looked-up names beside it. */
  const enrich = (raw: Row, l: Lookups, timeZone: string | null | undefined): Row => ({
    ...raw,
    __fields: readFieldValues(raw['custom_fields'], l.fields, timeZone),
    __source: l.sources.get(idOf(raw['customer_source_id']) ?? '') ?? null,
    __lossReason: l.lossReasons.get(idOf(raw['loss_reason_id']) ?? '') ?? null,
    __contactType: l.contactTypes.get(idOf(raw['contact_type_id']) ?? '') ?? null,
  });

  /**
   * Whose a task or a logged activity is, for a page of them at once. A deal's note belongs to the deal and to
   * its main contact; a lead Copper converted has become a person, and its note follows them. One search for
   * the deals and one for the leads on the page, not one request a row.
   */
  const linksFor = async (
    key: CopperKey,
    parents: readonly { type: string; id: string }[],
  ): Promise<(p: { type: string; id: string } | null) => Links | null> => {
    const oppIds = [...new Set(parents.filter((p) => p.type === 'opportunity').map((p) => p.id))];
    const leadIds = [...new Set(parents.filter((p) => p.type === 'lead').map((p) => p.id))];
    const opps = new Map<string, Row>();
    const leads = new Map<string, Row>();
    for (let i = 0; i < oppIds.length; i += PAGE_SIZE) {
      const { body } = await call<Row[]>(key, '/opportunities/search', {
        body: { ids: oppIds.slice(i, i + PAGE_SIZE).map(Number), page_size: PAGE_SIZE },
      });
      for (const o of listOf(body)) if (idOf(o['id'])) opps.set(idOf(o['id'])!, o);
    }
    for (let i = 0; i < leadIds.length; i += PAGE_SIZE) {
      try {
        const { body } = await call<Row[]>(key, '/leads/search', {
          body: {
            ids: leadIds.slice(i, i + PAGE_SIZE).map(Number),
            page_size: PAGE_SIZE,
            include_converted_leads: true,
          },
        });
        for (const l of listOf(body)) if (idOf(l['id'])) leads.set(idOf(l['id'])!, l);
      } catch (e) {
        if (!(e instanceof CopperError) || e.code !== 'forbidden') throw e;
      }
    }
    return (p) => {
      if (!p) return null;
      switch (p.type) {
        case 'person':
          return { contact: { type: 'person', id: p.id } };
        case 'company':
          return { company: p.id };
        case 'lead': {
          const converted = idOf(leads.get(p.id)?.['converted_contact_id']);
          return {
            contact: converted ? { type: 'person', id: converted } : { type: 'lead', id: p.id },
          };
        }
        case 'opportunity': {
          const o = opps.get(p.id);
          const person = idOf(o?.['primary_contact_id']);
          return {
            opportunity: p.id,
            contact: person ? { type: 'person', id: person } : null,
            company: idOf(o?.['company_id']),
          };
        }
        default:
          // A project, or another task: nowhere here for it.
          return null;
      }
    };
  };

  const parentOf = (v: unknown): { type: string; id: string } | null => {
    const p = (v ?? {}) as Row;
    const type = asString(p['type']);
    const id = idOf(p['id']);
    return type && id ? { type, id } : null;
  };

  // ---------- each category's walk ----------

  const usersPage = async (key: CopperKey, options: ListOptions): Promise<SourcePage> => {
    const page = Number((options.cursor as { page?: number } | null)?.page ?? 1);
    const { body } = await call<Row[]>(key, '/users/search', {
      body: { page_size: PAGE_SIZE, page_number: page },
    });
    const rows = listOf(body);
    const records = rows
      .map((r) => record('user', r))
      .filter((r): r is SourceRecord => !!r && keep(r, options));
    const done = rows.length < PAGE_SIZE;
    return { records, cursor: done ? null : { page: page + 1 }, highWaterAt: null, done };
  };

  /** One record per Copper field and per kind of record here it lands on, so each has a field of its own. */
  const fieldsPage = async (key: CopperKey): Promise<SourcePage> => {
    const l = await lookups(key);
    const records: SourceRecord[] = [];
    let position = 0;
    for (const def of l.fields.values()) {
      position += 1;
      if (!FIELD_TYPES[def.dataType]) continue;
      const entities = [
        ...new Set(def.availableOn.map((on) => FIELD_ENTITY[on]).filter((e) => !!e)),
      ] as ('contact' | 'company' | 'lead')[];
      for (const entity of entities)
        records.push({
          objectType: 'custom_field',
          objectId: fieldSourceId(def.id, entity),
          payload: {
            id: def.id,
            name: def.name,
            data_type: def.dataType,
            available_on: def.availableOn,
            options: [...def.options.values()],
            // Read by the engine's mapping context: the key a value is filed under, and the field's type.
            fieldKey: def.name,
            dataType: def.dataType,
            __entity: entity,
            __position: position,
          },
        });
    }
    return { records, cursor: null, highWaterAt: null, done: true };
  };

  const tagsPage = async (key: CopperKey): Promise<SourcePage> => {
    const tags = (await optional<unknown[]>(key, '/tags')) ?? [];
    const seen = new Set<string>();
    const records: SourceRecord[] = [];
    for (const t of tags) {
      const name = typeof t === 'string' ? asString(t) : asString((t as Row)?.['name']);
      if (!name || seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase());
      records.push({ objectType: 'tag', objectId: name.toLowerCase(), payload: { name } });
    }
    return { records, cursor: null, highWaterAt: null, done: true };
  };

  const pipelinesPage = async (key: CopperKey): Promise<SourcePage> => {
    const { body } = await call<Row[]>(key, '/pipelines');
    // Projects have pipelines of their own in some accounts; only the ones deals move through come across.
    const records = listOf(body)
      .filter((p) => !p['type'] || p['type'] === 'opportunity')
      .map((p, i) => record('pipeline', p, { ...p, __position: i }))
      .filter((r): r is SourceRecord => !!r);
    return { records, cursor: null, highWaterAt: null, done: true };
  };

  /** Companies, or opportunities: one search, each record read with its custom values. */
  const simplePage = async (
    key: CopperKey,
    scope: SourceScope,
    kind: 'company' | 'opportunity',
    options: ListOptions,
  ): Promise<SourcePage> => {
    const l = await lookups(key);
    const { rows, next } = await searchPage(
      key,
      SEARCH_PATH[kind],
      {},
      (options.cursor as SearchCursor | null) ?? null,
    );
    const records = rows
      .map((r) => record(kind, r, enrich(r, l, scope.timezone)))
      .filter((r): r is SourceRecord => !!r && keep(r, options));
    return {
      records,
      cursor: next as Record<string, unknown> | null,
      highWaterAt: highWater(records),
      done: next === null,
    };
  };

  /** People, then leads that haven't been converted, under one cursor. */
  const contactsPage = async (
    key: CopperKey,
    scope: SourceScope,
    options: ListOptions,
  ): Promise<SourcePage> => {
    const cursor = (options.cursor ?? {}) as { phase?: number; inner?: SearchCursor | null };
    const phase = cursor.phase ?? 0;
    const kind = phase === 0 ? 'person' : 'lead';
    const l = await lookups(key);
    let rows: Row[] = [];
    let next: SearchCursor | null = null;
    try {
      ({ rows, next } = await searchPage(key, SEARCH_PATH[kind], {}, cursor.inner ?? null));
    } catch (e) {
      // An account with leads switched off refuses the leads search; its people are the whole list.
      if (!(
        kind === 'lead' &&
        e instanceof CopperError &&
        ['forbidden', 'bad_input', 'not_found'].includes(e.code)
      ))
        throw e;
    }
    const records = rows
      .map((r) => record(kind, r, enrich(r, l, scope.timezone)))
      .filter((r): r is SourceRecord => !!r && keep(r, options));
    const done = next === null && phase === 1;
    return {
      records,
      cursor: done ? null : next ? { phase, inner: next } : { phase: phase + 1, inner: null },
      highWaterAt: highWater(records),
      done,
    };
  };

  /** Tasks, then logged activities, then each kind's Details, under one cursor. */
  const tasksPage = async (key: CopperKey, options: ListOptions): Promise<SourcePage> => {
    const cursor = (options.cursor ?? {}) as { phase?: number; inner?: SearchCursor | null };
    const phase = cursor.phase ?? 0;
    const name = TASK_PHASES[phase];
    if (!name) return { records: [], cursor: null, highWaterAt: null, done: true };
    const l = await lookups(key);
    let rows: Row[] = [];
    let next: SearchCursor | null = null;
    let records: SourceRecord[] = [];

    if (name === 'tasks' || name === 'activities') {
      ({ rows, next } =
        name === 'tasks'
          ? await searchPage(key, '/tasks/search', {}, cursor.inner ?? null)
          : await activityPage(key, l.activityTypes, cursor.inner ?? null));
      const parentKey = name === 'tasks' ? 'related_resource' : 'parent';
      const resolve = await linksFor(
        key,
        rows
          .map((r) => parentOf(r[parentKey]))
          .filter((p): p is { type: string; id: string } => !!p),
      );
      records = rows
        .map((r) => {
          const links = resolve(parentOf(r[parentKey]));
          const typeName =
            name === 'activities'
              ? (l.activityTypes.get(idOf((r['type'] as Row | undefined)?.['id']) ?? '') ?? null)
              : null;
          return record(name === 'tasks' ? 'task' : 'activity', r, {
            ...r,
            __links: links,
            ...(typeName ? { __typeName: typeName } : {}),
          });
        })
        .filter((r): r is SourceRecord => !!r && keep(r, options));
    } else {
      const kind = name.slice('details:'.length) as DetailKind;
      try {
        ({ rows, next } = await searchPage(key, SEARCH_PATH[kind], {}, cursor.inner ?? null));
      } catch (e) {
        if (!(
          kind === 'lead' &&
          e instanceof CopperError &&
          ['forbidden', 'bad_input', 'not_found'].includes(e.code)
        ))
          throw e;
      }
      records = rows
        .filter((r) => asString(r['details']))
        .map((r): SourceRecord | null => {
          const id = idOf(r['id']);
          if (!id) return null;
          const links: Links =
            kind === 'person'
              ? { contact: { type: 'person', id } }
              : kind === 'lead'
                ? { contact: { type: 'lead', id } }
                : kind === 'company'
                  ? { company: id }
                  : {
                      opportunity: id,
                      contact: idOf(r['primary_contact_id'])
                        ? { type: 'person', id: idOf(r['primary_contact_id'])! }
                        : null,
                      company: idOf(r['company_id']),
                    };
          return {
            objectType: 'details',
            objectId: `${kind}:${id}`,
            parentObjectId: id,
            sourceCreatedAt: fromUnix(r['date_created']),
            sourceUpdatedAt: fromUnix(r['date_modified']) ?? fromUnix(r['date_created']),
            payload: {
              kind,
              id,
              name: asString(r['name']),
              details: asString(r['details']),
              date_created: r['date_created'] ?? null,
              date_modified: r['date_modified'] ?? null,
              __links: links,
            },
          };
        })
        .filter((r): r is SourceRecord => !!r && keep(r, options));
    }

    const last = phase === TASK_PHASES.length - 1;
    const done = next === null && last;
    return {
      records,
      cursor: done ? null : next ? { phase, inner: next } : { phase: phase + 1, inner: null },
      highWaterAt: highWater(records),
      done,
    };
  };

  // ---------- counting ----------

  /** How many there are of one search, from Copper's own total, asking for a single record. */
  const searchTotal = async (key: CopperKey, path: string, filters: Row = {}): Promise<number> => {
    const { body, total } = await call<Row[]>(key, path, {
      body: { ...filters, page_size: 1, page_number: 1 },
      timeoutMs: 15_000,
    });
    return total ?? listOf(body).length;
  };

  const count = async (
    key: CopperKey,
    category: CopperCategory,
  ): Promise<{ count: number; quality: CountQuality }> => {
    switch (category) {
      case 'users': {
        let n = 0;
        for (let page = 1; page < 50; page++) {
          const { body } = await call<Row[]>(key, '/users/search', {
            body: { page_size: PAGE_SIZE, page_number: page },
          });
          n += listOf(body).length;
          if (listOf(body).length < PAGE_SIZE) break;
        }
        return { count: n, quality: 'complete' };
      }
      case 'custom_fields':
        return { count: (await fieldsPage(key)).records.length, quality: 'complete' };
      case 'tags':
        return { count: (await tagsPage(key)).records.length, quality: 'complete' };
      case 'pipelines':
        return { count: (await pipelinesPage(key)).records.length, quality: 'complete' };
      case 'companies':
        // Copper's total is "at most this many"; it is exact in practice, but said honestly.
        return { count: await searchTotal(key, '/companies/search'), quality: 'estimated' };
      case 'opportunities':
        return { count: await searchTotal(key, '/opportunities/search'), quality: 'estimated' };
      case 'contacts': {
        const people = await searchTotal(key, '/people/search');
        let leads = 0;
        try {
          leads = await searchTotal(key, '/leads/search');
        } catch (e) {
          if (
            !(e instanceof CopperError) ||
            !['forbidden', 'bad_input', 'not_found'].includes(e.code)
          )
            throw e;
        }
        return { count: people + leads, quality: 'estimated' };
      }
      case 'tasks': {
        const l = await lookups(key);
        const tasks = await searchTotal(key, '/tasks/search');
        const activities = await searchTotal(key, '/activities/search', {
          activity_types: [...l.activityTypes.keys()].map((id) => ({
            id: Number(id),
            category: 'user',
          })),
        });
        // The Details notes aren't counted ahead: only reading every record finds which have any.
        return { count: tasks + activities, quality: 'estimated' };
      }
    }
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
    // People and companies can't be asked "what changed since?", so a later read compares instead.
    incremental: false,
    webhooks: false,
    stableIds: true,
    timestamps: { created: true, updated: true, deleted: false },
    mediaUrlTtlSeconds: null,
    limitations:
      category === 'tasks'
        ? [
            'Synced emails, Copper’s own history lines, and tasks linked to nothing or to a project are not brought across.',
          ]
        : undefined,
  });

  return {
    system: SYSTEM,
    adapterVersion: COPPER_ADAPTER_VERSION,
    // An API key reaches whatever its user can see; there are no scopes to ask for.
    requestedScopes: [],

    authorizeUrl() {
      throw new CopperError(
        'Copper connects with an API key, not a sign-in. Choose Copper and paste the key instead.',
        400,
        'bad_input',
      );
    },
    async exchangeCode() {
      throw new CopperError(
        'Copper connects with an API key, not a sign-in. Choose Copper and paste the key instead.',
        400,
        'bad_input',
      );
    },

    /**
     * The API key, with the email of the Copper user it belongs to.
     *
     * Proved against the real account before anything is stored: one read of the account itself, which also
     * says what it is called. The two likely mistakes are a key copied short and the wrong email, and Copper
     * answers both with a 401, so the refusal names both.
     */
    async connectWithToken({ token, accountId }) {
      const apiKey = token.trim();
      const email = accountId.trim();
      if (!apiKey)
        throw new CopperError(
          'Paste the API key from Copper: Settings → Integrations → API Keys.',
          400,
          'bad_input',
        );
      if (/\s/.test(apiKey))
        throw new CopperError(
          'That looks like more than one value. Paste just the API key.',
          400,
          'bad_input',
        );
      if (!EMAIL_LIKE.test(email))
        throw new CopperError(
          'Type the email address you sign in to Copper with. Copper needs it with every API key.',
          400,
          'bad_input',
        );
      const key: CopperKey = { email, apiKey };
      let account: Row;
      try {
        account = (await call<Row>(key, '/account', { timeoutMs: 15_000 })).body;
      } catch (e) {
        const err = e as CopperError;
        if (err.code === 'unauthorized' || err.code === 'forbidden')
          throw new CopperError(
            `Copper didn’t accept that API key for ${email}. Check the key was copied whole, and that the email is the one whose key it is (Settings → Integrations → API Keys shows both).`,
            401,
            'unauthorized',
          );
        throw new CopperError(
          'We couldn’t reach Copper just now. Try again in a minute.',
          502,
          'http_error',
        );
      }
      const accountId_ = idOf(account['id']);
      if (!accountId_)
        throw new CopperError(
          'Copper answered, but not with an account. Try again in a minute.',
          502,
          'http_error',
        );
      return {
        id: '',
        system: SYSTEM,
        installKind: 'location',
        authKind: 'private_token',
        externalAccountId: accountId_,
        displayName: asString(account['name']),
        scopes: [],
        accessToken: packCopperKey(key),
        refreshToken: null,
        expiresAt: null,
      } satisfies SourceConnection;
    },

    async refresh() {
      throw new CopperError(
        'A Copper API key does not expire. If it has stopped working, make a new one in Copper and connect it again.',
        400,
        'unauthorized',
      );
    },

    /** One Copper account is one business. */
    async discoverScopes(connection) {
      const key = keyOf(connection);
      try {
        const { body } = await call<Row>(key, '/account');
        return [
          {
            externalScopeId: idOf(body['id']) ?? connection.externalAccountId ?? 'copper',
            name: asString(body['name']) ?? 'This business',
            timezone: asString(body['primary_timezone']),
          },
        ];
      } catch (e) {
        if (e instanceof CopperError && e.code === 'unauthorized') throw e;
        return [
          { externalScopeId: connection.externalAccountId ?? 'copper', name: 'This business' },
        ];
      }
    },

    async inspectCapabilities(connection): Promise<CapabilityManifest> {
      const key = keyOf(connection);
      const categories: CategorySupport[] = [];
      for (const category of CATEGORIES) {
        // A category is never more ready than its release in core's catalog.
        const ceiling = releaseCapability(migrationCategory(category)?.release ?? 'next');
        try {
          const c = await count(key, category);
          categories.push(supportOf(category, ceiling, c.quality));
        } catch (e) {
          const refused =
            e instanceof CopperError && (e.code === 'forbidden' || e.code === 'unauthorized');
          categories.push(
            supportOf(
              category,
              refused ? 'not_available' : ceiling,
              refused ? 'permission_limited' : 'unknown',
            ),
          );
        }
      }
      return {
        system: SYSTEM,
        adapterVersion: COPPER_ADAPTER_VERSION,
        categories,
        rateLimit: { requestsPerSecond: 2, burst: 5, dailyCap: null },
      };
    },

    async *scan(connection) {
      const key = keyOf(connection);
      for (const category of CATEGORIES) {
        const cat = migrationCategory(category);
        if (!cat) continue;
        const capability = releaseCapability(cat.release);
        const findings: SourceFinding[] = category === 'tasks' ? [TASKS_LEFT_BEHIND] : [];
        try {
          const c = await count(key, category);
          yield {
            category,
            count: c.count,
            countQuality: c.quality,
            capability,
            notes: cat.release === 'ready' ? null : (cat.releaseNote ?? null),
            findings,
          } satisfies InventoryResult;
        } catch (e) {
          const err = e as CopperError;
          const refused = err.code === 'forbidden' || err.code === 'unauthorized';
          yield {
            category,
            count: 0,
            countQuality: refused ? 'permission_limited' : 'unknown',
            capability: refused ? 'not_available' : capability,
            notes: refused ? 'Copper would not let this API key read it.' : null,
            findings: [
              ...findings,
              refused
                ? {
                    code: 'access.scope_missing',
                    capability: 'not_available',
                    severity: 'action',
                    summary: `Copper would not let us read ${CATEGORY_WORDS[category]}.`,
                    whatImports: 'Nothing from this category.',
                    whatChanges:
                      'The count is unknown, not zero: we asked and were refused, so we won’t pretend there’s nothing there.',
                    recommendedAction:
                      'Make the API key as a Copper admin (Settings → Integrations → API Keys), connect it again, then scan again.',
                  }
                : {
                    code: 'copper.scan_failed',
                    capability,
                    severity: 'review',
                    summary: `We couldn’t count ${CATEGORY_WORDS[category]} this time.`,
                    whatChanges: 'Scanning again usually settles it.',
                    recommendedAction: null,
                    detail: {
                      message: (e as Error).message.slice(0, 200),
                      status: err.status ?? null,
                    },
                  },
            ],
          } satisfies InventoryResult;
        }
      }
    },

    async list(connection, scope, category, options) {
      const key = keyOf(connection);
      switch (category) {
        case 'users':
          return usersPage(key, options);
        case 'custom_fields':
          return fieldsPage(key);
        case 'tags':
          return tagsPage(key);
        case 'pipelines':
          return pipelinesPage(key);
        case 'companies':
          return simplePage(key, scope, 'company', options);
        case 'opportunities':
          return simplePage(key, scope, 'opportunity', options);
        case 'contacts':
          return contactsPage(key, scope, options);
        case 'tasks':
          return tasksPage(key, options);
        default:
          // Nothing in Copper for it (the business itself, calendars, money): done at once.
          return { records: [], cursor: null, highWaterAt: null, done: true };
      }
    },

    async getById(connection, scope, objectType, objectId) {
      if (!(DETAIL_KINDS as readonly string[]).includes(objectType)) return null;
      const key = keyOf(connection);
      try {
        const { body } = await call<Row>(
          key,
          `${GET_PATH[objectType as DetailKind]}/${encodeURIComponent(objectId)}`,
        );
        return record(objectType, body, enrich(body, await lookups(key), scope.timezone));
      } catch (e) {
        if (e instanceof CopperError && e.code === 'not_found') return null;
        throw e;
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
        case 'person':
          return [personEnvelope(record, context)];
        case 'lead':
          return [leadPersonEnvelope(record, context)];
        case 'pipeline':
          return [pipelineEnvelope(record, context)];
        case 'opportunity':
          return [opportunityEnvelope(record, context)];
        case 'task':
          return taskEnvelope(record, context);
        case 'activity':
          return activityEnvelope(record, context);
        case 'details':
          return detailsEnvelope(record, context);
        default:
          return [];
      }
    },
  };
}

// ---------- the mappers ----------
// Each takes Copper's payload and gives back HandsFreeOS's shape. What they don't use goes into
// `extensions.copper`, because a field quietly dropped is a field nobody finds out about until they need it.

type Warning = { code: string; field?: string | null; message: string };
type Ref = CanonicalEnvelope['relationships'][number];

const envelopeOf = (
  record: SourceRecord,
  context: MappingContext,
  canonicalType: string,
  category: string,
  data: Record<string, unknown>,
  extensions: Record<string, unknown>,
  warnings: Warning[] = [],
  relationships: Ref[] = [],
): CanonicalEnvelope => ({
  canonicalType,
  canonicalSchemaVersion: CANONICAL_SCHEMA_VERSION,
  category,
  source: {
    system: SYSTEM,
    adapterVersion: COPPER_ADAPTER_VERSION,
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
  extensions: Object.keys(extensions).length ? { copper: extensions } : {},
  // One of each, because the engine raises each as a finding.
  warnings: warnings.filter(
    (w, i) => warnings.findIndex((x) => x.code === w.code && x.field === w.field) === i,
  ),
});

const ownerRef = (v: unknown): Ref[] => {
  const id = idOf(v);
  return id
    ? [{ category: 'users', objectType: 'user', objectId: id, role: 'owner', required: false }]
    : [];
};

/** The links worked out while reading, as relationships. Each is optional: one of them is enough. */
const linkRefs = (v: unknown): Ref[] => {
  const links = (v ?? null) as Links | null;
  if (!links) return [];
  const refs: Ref[] = [];
  if (links.contact)
    refs.push({
      category: 'contacts',
      objectType: links.contact.type,
      objectId: links.contact.id,
      role: 'contact',
      required: false,
    });
  if (links.company)
    refs.push({
      category: 'companies',
      objectType: 'company',
      objectId: links.company,
      role: 'company',
      required: false,
    });
  if (links.opportunity)
    refs.push({
      category: 'opportunities',
      objectType: 'opportunity',
      objectId: links.opportunity,
      role: 'lead',
      required: false,
    });
  return refs;
};

const addressOf = (v: unknown) => {
  const a = (v ?? {}) as Row;
  return {
    line1: asString(a['street'])?.slice(0, 200) ?? null,
    city: asString(a['city'])?.slice(0, 120) ?? null,
    state: asString(a['state'])?.slice(0, 120) ?? null,
    postalCode: asString(a['postal_code'])?.slice(0, 40) ?? null,
    country: countryCode(a['country']),
  };
};

const firstUrl = (v: unknown): string | null =>
  listOf(v)
    .map((w) => asString(w['url']))
    .find((u): u is string => !!u)
    ?.slice(0, 400) ?? null;

function userEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const { first, last } = splitName(asString(p['name']));
  return envelopeOf(
    record,
    context,
    'user_identity',
    'users',
    {
      firstName: first?.slice(0, 120) ?? null,
      lastName: last?.slice(0, 120) ?? null,
      email: asString(p['email']),
      phone: null,
      roleName: null,
      active: true,
    },
    leftovers(p, ['id', 'name', 'email']),
  );
}

function customFieldEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const dataType = asString(p['data_type']) ?? '';
  const options = (Array.isArray(p['options']) ? p['options'] : []).map(String).slice(0, 500);
  return envelopeOf(
    record,
    context,
    'custom_field',
    'custom_fields',
    {
      name: asString(p['name']) ?? 'Unnamed field',
      key: asString(p['fieldKey']) ?? asString(p['name']) ?? record.objectId,
      type: FIELD_TYPES[dataType] ?? 'text',
      options,
      required: false,
      position: Math.min(10_000, Math.max(0, Number(p['__position'] ?? 0) || 0)),
      appliesTo: (asString(p['__entity']) ?? 'contact') as 'contact' | 'company' | 'lead',
    },
    leftovers(p, ['id', 'name', 'data_type', 'options', 'fieldKey', 'dataType']),
  );
}

function tagEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const name = asString(record.payload['name']) ?? record.objectId;
  return envelopeOf(record, context, 'tag', 'tags', { name: name.slice(0, 60), color: null }, {});
}

function companyEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const warnings: Warning[] = [];
  const phone = listOf(p['phone_numbers'])
    .map((n) => asString(n['number']))
    .find((n): n is string => !!n);
  const domain = asString(p['email_domain']);
  return envelopeOf(
    record,
    context,
    'company',
    'companies',
    {
      name: (asString(p['name']) ?? 'Unnamed company').slice(0, 200),
      email: null,
      phone: phone?.slice(0, 40) ?? null,
      website: firstUrl(p['websites']) ?? (domain ? domain.slice(0, 400) : null),
      address: addressOf(p['address']),
      tags: (Array.isArray(p['tags']) ? p['tags'] : [])
        .map((t) => String(t).trim().slice(0, 60))
        .filter(Boolean),
      customFields: customValues(p, context, 'company', warnings),
    },
    leftovers(p, [
      'id',
      'name',
      'phone_numbers',
      'websites',
      'email_domain',
      'address',
      'tags',
      'custom_fields',
      'assignee_id',
      'date_created',
      'date_modified',
    ]),
    warnings,
    ownerRef(p['assignee_id']),
  );
}

/** Every number and address a person or lead had, the first of each the main one. */
function endpointsOf(emails: Row[], phones: Row[]) {
  const endpoints: {
    kind: 'phone' | 'email';
    value: string;
    primary: boolean;
    label: string | null;
  }[] = [];
  emails.forEach((e, i) => {
    const value = asString(e['email']);
    if (value)
      endpoints.push({
        kind: 'email',
        value: value.slice(0, 320),
        primary: i === 0,
        label: asString(e['category'])?.slice(0, 60) ?? null,
      });
  });
  phones.forEach((n, i) => {
    const value = asString(n['number']);
    if (value)
      endpoints.push({
        kind: 'phone',
        value: value.slice(0, 320),
        primary: i === 0,
        label: asString(n['category'])?.slice(0, 60) ?? null,
      });
  });
  return endpoints.slice(0, 50);
}

const tagsOf = (p: Row, extra: (string | null)[]): string[] =>
  [
    ...new Set(
      [...(Array.isArray(p['tags']) ? p['tags'] : []).map(String), ...extra]
        .map((t) => (t ?? '').trim().slice(0, 60))
        .filter(Boolean),
    ),
  ].slice(0, 200);

const PERSON_USED = [
  'id',
  'name',
  'first_name',
  'last_name',
  'emails',
  'phone_numbers',
  'address',
  'websites',
  'tags',
  'custom_fields',
  'assignee_id',
  'company_id',
  'company_name',
  'contact_type_id',
  'details',
  'date_created',
  'date_modified',
];

function personEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const warnings: Warning[] = [];
  const endpoints = endpointsOf(listOf(p['emails']), listOf(p['phone_numbers']));
  const email = endpoints.find((e) => e.kind === 'email' && e.primary)?.value ?? null;
  const phone = endpoints.find((e) => e.kind === 'phone' && e.primary)?.value.slice(0, 40) ?? null;
  const relationships = ownerRef(p['assignee_id']);
  const company = idOf(p['company_id']);
  if (company)
    relationships.push({
      category: 'companies',
      objectType: 'company',
      objectId: company,
      role: 'company',
      required: false,
    });
  const first = asString(p['first_name']);
  const last = asString(p['last_name']);
  return envelopeOf(
    record,
    context,
    'contact',
    'contacts',
    {
      firstName: first?.slice(0, 120) ?? null,
      lastName: last?.slice(0, 120) ?? null,
      fullName: (asString(p['name']) ?? ([first, last].filter(Boolean).join(' ') || null))?.slice(
        0,
        240,
      ),
      companyName: asString(p['company_name'])?.slice(0, 200) ?? null,
      website: firstUrl(p['websites']),
      email,
      phone,
      endpoints,
      address: addressOf(p['address']),
      timezone: null,
      source: null,
      // Copper's contact type ("Current Customer", "Potential Customer") is how a business sorts people, and
      // a tag is how it does here. "Uncategorized" says nothing, so it isn't one.
      tags: tagsOf(p, [
        asString(p['__contactType'])?.toLowerCase() === 'uncategorized'
          ? null
          : asString(p['__contactType']),
      ]),
      customFields: customValues(p, context, 'contact', warnings),
      consent: [],
    },
    leftovers(p, PERSON_USED),
    warnings,
    relationships,
  );
}

/**
 * A Copper lead, as a customer here. Its status rides along as a tag ("Lead: New", "Lead: Unqualified"), so
 * the people a business hadn't qualified yet are still one search away rather than mixed in unmarked.
 */
function leadPersonEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const warnings: Warning[] = [];
  const single = p['email'] && typeof p['email'] === 'object' ? [p['email'] as Row] : [];
  const endpoints = endpointsOf(single, listOf(p['phone_numbers']));
  const email = endpoints.find((e) => e.kind === 'email' && e.primary)?.value ?? null;
  const phone = endpoints.find((e) => e.kind === 'phone' && e.primary)?.value.slice(0, 40) ?? null;
  const first = asString(p['first_name']);
  const last = asString(p['last_name']);
  const status = asString(p['status']);
  return envelopeOf(
    record,
    context,
    'contact',
    'contacts',
    {
      firstName: first?.slice(0, 120) ?? null,
      lastName: last?.slice(0, 120) ?? null,
      fullName: (asString(p['name']) ?? ([first, last].filter(Boolean).join(' ') || null))?.slice(
        0,
        240,
      ),
      companyName: asString(p['company_name'])?.slice(0, 200) ?? null,
      website: firstUrl(p['websites']),
      email,
      phone,
      endpoints,
      address: addressOf(p['address']),
      timezone: null,
      source: asString(p['__source'])?.slice(0, 200) ?? null,
      tags: tagsOf(p, [status ? `Lead: ${status}` : 'Lead']),
      customFields: customValues(p, context, 'contact', warnings),
      consent: [],
    },
    leftovers(p, [...PERSON_USED, 'email', 'status', 'status_id', 'customer_source_id']),
    warnings,
    ownerRef(p['assignee_id']),
  );
}

function pipelineEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const stages = listOf(p['stages'])
    .map((st, i) => ({
      name: (asString(st['name']) ?? `Stage ${i + 1}`).slice(0, 60),
      // Copper says won and lost with a status on the deal, never with a stage: every stage is an open one,
      // and the importer adds Won and Lost.
      kind: 'open' as const,
      position: i,
      sourceId: idOf(st['id']),
    }))
    .slice(0, 100);
  return envelopeOf(
    record,
    context,
    'pipeline',
    'pipelines',
    {
      name: (asString(p['name']) ?? 'Pipeline').slice(0, 80),
      position: Math.min(1000, Math.max(0, Number(p['__position'] ?? 0) || 0)),
      stages,
    },
    leftovers(p, ['id', 'name', 'stages']),
  );
}

const DEAL_STATUS: Readonly<Record<string, 'open' | 'won' | 'lost' | 'abandoned'>> = {
  open: 'open',
  won: 'won',
  lost: 'lost',
  abandoned: 'abandoned',
};

function opportunityEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const warnings: Warning[] = [];
  const rawStatus = (asString(p['status']) ?? 'open').toLowerCase();
  const status = DEAL_STATUS[rawStatus] ?? 'open';
  if (!DEAL_STATUS[rawStatus])
    warnings.push({
      code: 'mapping.unknown_lead_status',
      field: 'status',
      message: `“${rawStatus}” is not a state HandsFreeOS keeps for a lead, so it comes across as still open and the original is kept.`,
    });
  const unit = asString(p['monetary_unit']);
  if (unit && unit.toUpperCase() !== 'USD')
    warnings.push({
      code: 'copper.deal_currency',
      field: 'monetary_unit',
      message: `Some deals were in ${unit.toUpperCase()} in Copper. Their amounts came across as the same number, without changing the currency.`,
    });
  const relationships: Ref[] = [];
  const pipeline = idOf(p['pipeline_id']);
  if (pipeline)
    relationships.push({
      category: 'pipelines',
      objectType: 'pipeline',
      objectId: pipeline,
      role: 'pipeline',
      required: true,
    });
  const person = idOf(p['primary_contact_id']);
  if (person)
    relationships.push({
      category: 'contacts',
      objectType: 'person',
      objectId: person,
      role: 'contact',
      required: false,
    });
  const company = idOf(p['company_id']);
  if (company)
    relationships.push({
      category: 'companies',
      objectType: 'company',
      objectId: company,
      role: 'company',
      required: false,
    });
  relationships.push(...ownerRef(p['assignee_id']));
  const closeOn = closeDay(p['close_date']);
  const closed = status !== 'open';
  return envelopeOf(
    record,
    context,
    'lead',
    'opportunities',
    {
      title: (asString(p['name']) ?? 'Opportunity').slice(0, 160),
      valueCents: centsOf(p['monetary_value']),
      status,
      source: asString(p['__source'])?.slice(0, 200) ?? null,
      sourceStageId: idOf(p['pipeline_stage_id']),
      expectedCloseOn: closeOn,
      stageEnteredAt:
        fromUnix(p['date_stage_changed'])?.toISOString() ??
        record.sourceCreatedAt?.toISOString() ??
        null,
      // Copper's reports count a won deal on its close date, so that is when it closed here too; a deal with
      // none falls back to its last change.
      closedAt: closed
        ? closeOn
          ? `${closeOn}T12:00:00.000Z`
          : (record.sourceUpdatedAt?.toISOString() ?? null)
        : null,
      lostReason: asString(p['__lossReason'])?.slice(0, 300) ?? null,
      customFields: customValues(p, context, 'lead', warnings),
    },
    leftovers(p, [
      'id',
      'name',
      'status',
      'monetary_value',
      'customer_source_id',
      'pipeline_id',
      'pipeline_stage_id',
      'primary_contact_id',
      'company_id',
      'company_name',
      'assignee_id',
      'close_date',
      'date_stage_changed',
      'loss_reason_id',
      'custom_fields',
      'date_created',
      'date_modified',
    ]),
    warnings,
    relationships,
  );
}

function taskEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope[] {
  const p = record.payload;
  const links = linkRefs(p['__links']);
  // Linked to nothing, or to a project: there is nowhere here for it yet, and the scan says so.
  if (links.length === 0) return [];
  const completed =
    fromUnix(p['completed_date']) ??
    ((asString(p['status']) ?? '').toLowerCase() === 'completed'
      ? (record.sourceUpdatedAt ?? new Date())
      : null);
  return [
    envelopeOf(
      record,
      context,
      'task',
      'tasks',
      {
        title: (asString(p['name']) ?? 'Task').slice(0, 200),
        notes: asString(p['details'])?.slice(0, 10_000) ?? null,
        dueAt: fromUnix(p['due_date'])?.toISOString() ?? null,
        doneAt: completed?.toISOString() ?? null,
      },
      leftovers(p, [
        'id',
        'name',
        'details',
        'due_date',
        'completed_date',
        'status',
        'assignee_id',
        'related_resource',
        'date_created',
        'date_modified',
      ]),
      [],
      [...links, ...ownerRef(p['assignee_id'])],
    ),
  ];
}

/**
 * A note, a call or a meeting somebody logged. Each lands on the timeline as a note, and says which it was
 * when it wasn't a note, so "Phone Call: left a voicemail about the quote" reads the way it happened.
 */
function activityEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope[] {
  const p = record.payload;
  const links = linkRefs(p['__links']);
  if (links.length === 0) return [];
  const kind = asString(p['__typeName']) ?? 'Note';
  const details = asString(p['details']);
  const isNote = kind.toLowerCase() === 'note';
  if (!details && isNote) return [];
  const body = isNote ? details! : details ? `${kind}: ${details}` : `${kind} logged in Copper.`;
  const at = fromUnix(p['activity_date']) ?? record.sourceCreatedAt ?? new Date();
  return [
    envelopeOf(
      record,
      context,
      'note',
      'tasks',
      { body: body.slice(0, 10_000), occurredAt: at.toISOString() },
      leftovers(p, [
        'id',
        'details',
        'activity_date',
        'user_id',
        'parent',
        'type',
        'date_created',
        'date_modified',
      ]),
      [],
      [...links, ...ownerRef(p['user_id'])],
    ),
  ];
}

/** The Details written on a person, lead, company or deal, as a note dated when the record was made. */
function detailsEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope[] {
  const p = record.payload;
  const links = linkRefs(p['__links']);
  const details = asString(p['details']);
  if (!details || links.length === 0) return [];
  return [
    envelopeOf(
      record,
      context,
      'note',
      'tasks',
      {
        body: `Details from Copper:\n${details}`.slice(0, 10_000),
        occurredAt: (record.sourceCreatedAt ?? new Date()).toISOString(),
      },
      {},
      [],
      links,
    ),
  ];
}
