/**
 * Reading Freshsales (Freshworks CRM).
 *
 * This is the only file in HandsFreeOS that knows what a Freshsales payload looks like. Everything past
 * `normalize` is the canonical shape, and the import engine could not tell you which CRM it came from.
 *
 * **One door.** A business pastes two things: its Freshsales address (`acme.myfreshworks.com`, or the older
 * `acme.freshsales.io`) and an API key from Profile settings → API settings. The key is a person's, not the
 * account's: it sees what that person may see, so the screen asks for an admin's. There is no sign-in, no
 * scope list and nothing to refresh. Every call in this file is a GET; nothing in Freshsales is ever changed.
 *
 * **What is verified and what is not.** The endpoints and fields follow Freshworks' published CRM API
 * (developers.freshworks.com/crm/api, read 3 Dec 2026). They have not been run against a live account from this
 * repository. Where the published API is vague the adapter asks in a way that cannot go wrong twice: an
 * `include` a list refuses is asked again without it, a filter word it refuses is tried under its other name,
 * and anything a mapper does not understand stays in `extensions.freshsales` rather than being dropped.
 *
 * **The hourly cap.** Freshsales allows about 1,000 requests an hour on its Growth plan (2,000 on Pro, 5,000 on
 * Enterprise). A 429 that a short wait does not clear becomes `SourceRateLimitError`, and the engine puts the
 * batch back in the queue for that long rather than failing it. Notes cost the most: Freshsales only hands them
 * over one contact at a time, so a big account's notes take hours, and the scan says so before anyone starts.
 *
 * **Where things land.**
 *   - Accounts are companies; contacts are customers, joined to their main account.
 *   - Deal pipelines and their stages are pipelines; deals are leads, on the deal's first contact and its
 *     account (either is enough).
 *   - Appointments land on one calendar, "Freshsales appointments", because Freshsales has no calendars.
 *   - Tasks and notes go on the contact they were for. A task on a deal or an account goes on that lead or
 *     company, and on its first contact too; an appointment on one goes on its first contact. Either way the
 *     deal or account is named.
 *   - Custom fields on contacts, accounts and deals come across as fields, with their values.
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
  SourceScope,
} from '@hfos/core/server';
import {
  CANONICAL_SCHEMA_VERSION,
  migrationCategory,
  releaseCapability,
  SourceRateLimitError,
} from '@hfos/core/server';
import { htmlToText } from '../../email/render';

export const FRESHSALES_ADAPTER_VERSION = '1.0.0';
const SYSTEM = 'freshsales';

/** The most a list page asks for. Freshsales' default is 25; 100 is the most any of its lists gives. */
const PER_PAGE = 100;
/** Contacts per page of the notes walk: one request each for their notes, so a page is small. */
const NOTES_PER_PAGE = 25;
/** How many of those are asked about at once. Freshsales also caps a minute at about 400 requests. */
const CONCURRENCY = 3;
/** Tries for a request that timed out, dropped, or met a busy server. Every call here is a read. */
const NETWORK_TRIES = 3;
/** A 429 that asks for this little is waited out in place; anything longer goes back to the queue. */
const SHORT_WAIT_MS = 15_000;
/** How long a batch waits when Freshsales says to slow down and not for how long: longer each time in a row. */
const WAIT_STEPS_MS = [60_000, 120_000, 300_000, 600_000, 900_000];
/** Lookups (views, pipelines, lead sources) are asked once in a while, not once a page. */
const LOOKUP_TTL_MS = 10 * 60_000;

/** The calendar every appointment lands on: Freshsales has appointments and no calendars. */
export const APPOINTMENTS_CALENDAR_ID = 'appointments';
const APPOINTMENTS_CALENDAR_NAME = 'Freshsales appointments';

class FreshsalesError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
  ) {
    super(message);
    this.name = 'FreshsalesError';
  }
}

// ---------- the address ----------

/**
 * The account's host from whatever was pasted: `acme`, `acme.myfreshworks.com`, the whole address bar
 * (`https://acme.myfreshworks.com/crm/sales/contacts/view/1`) or the older `acme.freshsales.io`. Null for
 * anything that is not a Freshworks address, because the API key is only ever sent to Freshworks.
 */
export function freshsalesHost(input: string): string | null {
  let v = input.trim().toLowerCase();
  if (!v) return null;
  v = v
    .replace(/^[a-z]+:\/\//, '')
    .replace(/[/?#].*$/, '')
    .replace(/:\d+$/, '');
  if (/^[a-z0-9][a-z0-9-]{0,62}$/.test(v)) v = `${v}.myfreshworks.com`;
  return /^[a-z0-9][a-z0-9-]{0,62}(\.[a-z0-9-]{1,30})?\.(myfreshworks\.com|freshworks\.com|freshsales\.io)$/.test(
    v,
  )
    ? v
    : null;
}

/** Where the API lives on that host. The older Freshsales addresses keep it at `/api`. */
export const freshsalesApiBase = (host: string): string =>
  host.endsWith('.freshsales.io') ? `https://${host}/api` : `https://${host}/crm/sales/api`;

// ---------- small readers ----------

const checksum = (v: unknown) =>
  createHash('sha256')
    .update(JSON.stringify(v ?? null))
    .digest('hex')
    .slice(0, 32);

const asString = (v: unknown): string | null =>
  typeof v === 'string' && v.trim() ? v.trim() : typeof v === 'number' ? String(v) : null;

/** An id as a string: Freshsales sends numbers. */
const idOf = (v: unknown): string | null =>
  typeof v === 'number' && Number.isFinite(v) ? String(v) : asString(v);

const asDate = (v: unknown): Date | null => {
  if (typeof v !== 'string' && typeof v !== 'number') return null;
  const d = new Date(v);
  return Number.isFinite(d.getTime()) ? d : null;
};

const asRecord = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

const asRows = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v)
    ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
    : [];

/** The list in an answer: under its own name, or the first list there is when Freshsales names it otherwise. */
function rowsIn(body: unknown, key: string): Record<string, unknown>[] {
  if (Array.isArray(body)) return asRows(body);
  const b = asRecord(body);
  if (Array.isArray(b[key])) return asRows(b[key]);
  for (const v of Object.values(b)) if (Array.isArray(v)) return asRows(v);
  return [];
}

/** Dollars over there, whole cents here. Freshsales sends an amount as a number or as "1200.0". */
const cents = (v: unknown): number => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? Math.max(0, Math.round(n * 100)) : 0;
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
 * A country as two letters. Freshsales keeps whatever was typed ("United States", "USA", "Canada"), and the
 * canonical shape holds a code; cutting a name to two letters turned "United Kingdom" into "UN". A name not
 * known here is left out of the address and kept in extensions.
 */
const COUNTRIES: Readonly<Record<string, string>> = {
  'united states': 'US',
  'united states of america': 'US',
  usa: 'US',
  'u.s.a.': 'US',
  'u.s.': 'US',
  america: 'US',
  canada: 'CA',
  mexico: 'MX',
  'united kingdom': 'GB',
  uk: 'GB',
  'great britain': 'GB',
  england: 'GB',
  ireland: 'IE',
  australia: 'AU',
  'new zealand': 'NZ',
  india: 'IN',
  germany: 'DE',
  france: 'FR',
  spain: 'ES',
  italy: 'IT',
  netherlands: 'NL',
  brazil: 'BR',
  'puerto rico': 'PR',
  philippines: 'PH',
  'south africa': 'ZA',
  singapore: 'SG',
  'united arab emirates': 'AE',
};
export function countryCode(v: unknown): string | null {
  const s = asString(v);
  if (!s) return null;
  if (/^[a-z]{2}$/i.test(s)) return s.toUpperCase();
  return COUNTRIES[s.toLowerCase()] ?? null;
}

/** A custom field's key here: `cf_preferred_time` over there is `preferred_time`. */
export const fieldKeyOf = (name: string): string => name.replace(/^cf_/, '') || name;

/** A stage's meaning, from what Freshsales says about it or else from its name. */
export function stageKind(stage: Record<string, unknown>): 'open' | 'won' | 'lost' {
  const forecast = (asString(stage['forecast_type']) ?? '').toLowerCase();
  if (forecast === 'won' || forecast === 'closed won') return 'won';
  if (forecast === 'lost' || forecast === 'closed lost') return 'lost';
  const n = (asString(stage['name']) ?? '').toLowerCase();
  if (/\b(won|sold|signed|closed[\s-]*won)\b/.test(n)) return 'won';
  if (/\b(lost|dead|closed[\s-]*lost|cancell?ed|abandoned|unqualified|no[\s-]*sale)\b/.test(n))
    return 'lost';
  return 'open';
}

/**
 * A subscription answer as a refusal or not. Freshsales numbers them: 1 subscribed, 0 unsubscribed, 2 not
 * subscribed, 3 reported as spam, 4 bounced. The last three that say "do not send" are read as opted out; a
 * value not known here is read the careful way too. Not subscribed is nobody's refusal.
 */
export function refused(v: unknown): boolean | null {
  const one = Array.isArray(v) ? v[0] : v;
  if (one === null || one === undefined || one === '') return null;
  const s = String(one).trim().toLowerCase();
  if (s === '1' || s === '2' || s === 'subscribed' || s === 'not subscribed' || s === 'true')
    return false;
  return true;
}

/** Freshsales' custom-field types, as far as they map. Anything else comes across as text, said out loud. */
const FIELD_TYPES: Readonly<Record<string, string>> = {
  text: 'text',
  textarea: 'long_text',
  paragraph: 'long_text',
  number: 'number',
  decimal: 'number',
  currency: 'money',
  date: 'date',
  date_time_split: 'datetime',
  datetime: 'datetime',
  dropdown: 'choice',
  radio: 'choice',
  checkbox: 'boolean',
  multi_select_dropdown: 'multi_choice',
  url: 'url',
  email: 'email',
  phone_number: 'phone',
  auto_complete: 'text',
};

/** Which kinds of record have fields, and what each becomes here. */
const FIELD_MODELS = [
  { model: 'contacts', appliesTo: 'contact' },
  { model: 'sales_accounts', appliesTo: 'company' },
  { model: 'deals', appliesTo: 'lead' },
] as const;

// ---------- the categories ----------

/** What the scan reports, in the order it reports it. */
const CATEGORIES = [
  'users',
  'custom_fields',
  'companies',
  'contacts',
  'pipelines',
  'calendars',
  'opportunities',
  'appointments',
  'tasks',
] as const;
type Category = (typeof CATEGORIES)[number];

/** Said about what Freshsales has and this move does not bring, so its absence is never a surprise. */
const NOT_BROUGHT: Readonly<Record<string, string>> = {
  conversations:
    'Emails, calls and other activities logged in Freshsales aren’t brought across by this move yet.',
};

/** Where a phase of a walk has got to. One shape for every category, so a saved cursor always reads back. */
interface Cursor {
  /** Which phase of a walk with several (tasks: open, then done, then notes). */
  phase?: number;
  /** Which of several views (deals, when an account has no "All deals" view). */
  view?: number;
  page?: number;
  /** The filter word Freshsales accepted for this phase, once one has been found. */
  word?: string;
  seen?: number;
  lastId?: string;
}

/** Filter words for the global task and appointment lists, each with its other spellings. */
const TASK_PHASES: readonly (readonly string[])[] = [['open'], ['completed', 'complete', 'done']];
const APPOINTMENT_PHASES: readonly (readonly string[])[] = [
  ['upcoming', 'open'],
  ['past', 'completed', 'complete'],
];

export function createFreshsalesAdapter(): CrmSourceAdapter {
  /** Lookups by host, so one page does not ask the same thing a hundred times. */
  const memo = new Map<string, { at: number; value: unknown }>();
  /** 429s in a row, by host: each wait longer than the last, until a request goes through. */
  const strikes = new Map<string, number>();
  /** Lists that refused an `include` or a sort, by host: asked plainly from then on. */
  const plain = new Set<string>();

  const remember = async <T>(key: string, fn: () => Promise<T>): Promise<T> => {
    const hit = memo.get(key);
    if (hit && Date.now() - hit.at < LOOKUP_TTL_MS) return hit.value as T;
    const value = await fn();
    memo.set(key, { at: Date.now(), value });
    return value;
  };

  /**
   * One GET. Timeouts, dropped connections and a busy server are asked again a couple of times; a 429 is
   * waited out here only when Freshsales asks for a short wait, and otherwise handed to the engine, which puts
   * the batch back in the queue for that long.
   */
  const call = async <T = Record<string, unknown>>(
    host: string,
    token: string,
    path: string,
    timeoutMs = 30_000,
  ): Promise<T> => {
    for (let attempt = 1; ; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      let res: Response;
      try {
        res = await fetch(`${freshsalesApiBase(host)}${path}`, {
          method: 'GET',
          headers: {
            authorization: `Token token=${token}`,
            accept: 'application/json',
            'content-type': 'application/json',
          },
          // Never followed: the key goes to the address the business gave and nowhere else.
          redirect: 'manual',
          signal: controller.signal,
        });
      } catch (e) {
        clearTimeout(timer);
        if (attempt < NETWORK_TRIES) {
          await new Promise((r) => setTimeout(r, 2_000 * attempt));
          continue;
        }
        throw new FreshsalesError(
          `We couldn’t reach Freshsales at ${host}${(e as Error).name === 'AbortError' ? ' in time' : ''}.`,
          0,
          'unreachable',
        );
      }
      clearTimeout(timer);
      if (res.ok) {
        strikes.delete(host);
        return (await res.json()) as T;
      }
      // An account Freshsales moved (the older freshsales.io addresses now point at myfreshworks.com) says
      // where it went. The key is not sent after it; the person is told the new address instead.
      if (res.status >= 300 && res.status < 400) {
        let moved: string | null = null;
        try {
          moved = freshsalesHost(
            new URL(res.headers.get('location') ?? '', `https://${host}`).host,
          );
        } catch {
          moved = null;
        }
        throw new FreshsalesError(
          moved && moved !== host
            ? `This Freshsales account now lives at ${moved}.`
            : `Freshsales sent us somewhere else from ${host}.`,
          res.status,
          moved && moved !== host ? `moved:${moved}` : 'moved',
        );
      }
      const body = await res.text().catch(() => '');
      if ([502, 503, 504].includes(res.status) && attempt < NETWORK_TRIES) {
        await new Promise((r) => setTimeout(r, 2_000 * attempt));
        continue;
      }
      if (res.status === 429) {
        const said = Number(res.headers.get('retry-after'));
        const saidMs = Number.isFinite(said) && said > 0 ? said * 1000 : null;
        if (saidMs !== null && saidMs <= SHORT_WAIT_MS && attempt < NETWORK_TRIES) {
          await new Promise((r) => setTimeout(r, saidMs));
          continue;
        }
        const n = strikes.get(host) ?? 0;
        strikes.set(host, n + 1);
        throw new SourceRateLimitError(
          'Freshsales asked us to slow down: it allows a set number of requests an hour. This carries on by itself.',
          saidMs ?? WAIT_STEPS_MS[Math.min(n, WAIT_STEPS_MS.length - 1)]!,
        );
      }
      // Freshsales' own words when it gives them, never the key: `{"errors": {"code", "message"}}`.
      let said = '';
      try {
        said = asString(asRecord(asRecord(JSON.parse(body))['errors'])['message']) ?? '';
      } catch {
        said = '';
      }
      const code =
        res.status === 401
          ? 'unauthorized'
          : res.status === 403
            ? 'forbidden'
            : res.status === 404
              ? 'not_found'
              : res.status === 400 || res.status === 422
                ? 'refused'
                : 'http_error';
      throw new FreshsalesError(
        `Freshsales answered ${res.status}${said ? `: ${said.slice(0, 200)}` : ''}`,
        res.status,
        code,
      );
    }
  };

  const hostOf = (connection: SourceConnection, scope?: SourceScope): string => {
    const host = freshsalesHost(scope?.externalScopeId ?? connection.externalAccountId ?? '');
    if (!host)
      throw new FreshsalesError(
        'This connection has no Freshsales address. Connect Freshsales again from Migrations.',
        400,
        'no_host',
      );
    return host;
  };

  // ---------- lookups ----------

  /** The saved views for one kind of record: Freshsales lists records only through a view. */
  const views = (host: string, token: string, resource: string) =>
    remember(`${host}:views:${resource}`, async () =>
      rowsIn(await call(host, token, `/${resource}/filters`), 'filters'),
    );

  /**
   * The views that between them hold every record of a kind. "All contacts" and "All accounts" do on their
   * own. Deals are the odd one: an account without an "All deals" view is read through its open, won and lost
   * views in turn, which between them are every deal.
   */
  const everyView = async (host: string, token: string, resource: string): Promise<string[]> => {
    const list = await views(host, token, resource);
    const named = (re: RegExp) =>
      list.find((v) => re.test((asString(v['name']) ?? '').trim().toLowerCase()));
    const noun = resource === 'sales_accounts' ? 'accounts' : resource;
    const all = named(new RegExp(`^all ${noun}$`)) ?? named(/^all\b/);
    if (all && idOf(all['id'])) return [idOf(all['id'])!];
    if (resource === 'deals') {
      const parts = [/^open deals$/, /^won deals$/, /^lost deals$/]
        .map((re) => idOf(named(re)?.['id']))
        .filter((x): x is string => !!x);
      if (parts.length === 3) return parts;
    }
    throw new FreshsalesError(
      `Freshsales has no view that lists every ${noun.replace(/s$/, '')} for this API key. Use an admin’s API key, or add an “All ${noun}” view in Freshsales.`,
      404,
      'no_view',
    );
  };

  /** A selector list (owners, lead sources, deal reasons), as id → row. Empty when Freshsales refuses it. */
  const selector = (host: string, token: string, name: string, key: string) =>
    remember(`${host}:selector:${name}`, async () => {
      try {
        const rows = rowsIn(await call(host, token, `/selector/${name}`), key);
        return new Map(rows.map((r) => [idOf(r['id']) ?? '', r] as const));
      } catch (e) {
        if (e instanceof SourceRateLimitError) throw e;
        return new Map<string, Record<string, unknown>>();
      }
    });

  /** The name a selector gives an id, when it gives one. */
  const nameIn = (rows: ReadonlyMap<string, Record<string, unknown>>, id: unknown) => {
    const row = rows.get(idOf(id) ?? '');
    return row
      ? (asString(row['name']) ?? asString(row['value']) ?? asString(row['display_name']))
      : null;
  };

  /**
   * The pipelines and their stages. An account from before pipelines has stages and no pipeline list; its
   * stages become one pipeline, "Deals", and every deal without a pipeline lands on it.
   */
  const pipelines = (host: string, token: string) =>
    remember(`${host}:pipelines`, async () => {
      let lines: Record<string, unknown>[] = [];
      try {
        lines = rowsIn(await call(host, token, '/selector/deal_pipelines'), 'deal_pipelines');
      } catch (e) {
        if (e instanceof SourceRateLimitError) throw e;
        lines = [];
      }
      const out: {
        id: string;
        name: string;
        position: number;
        isDefault: boolean;
        stages: Record<string, unknown>[];
      }[] = [];
      if (lines.length === 0) {
        const stages = rowsIn(await call(host, token, '/selector/deal_stages'), 'deal_stages');
        out.push({ id: 'default', name: 'Deals', position: 0, isDefault: true, stages });
      } else {
        for (const [i, line] of lines.entries()) {
          const id = idOf(line['id']);
          if (!id) continue;
          const stages = rowsIn(
            await call(
              host,
              token,
              `/selector/deal_pipelines/${encodeURIComponent(id)}/deal_stages`,
            ),
            'deal_stages',
          );
          out.push({
            id,
            name: asString(line['name']) ?? 'Pipeline',
            position: Number(line['position'] ?? i) || i,
            isDefault: line['is_default'] === true,
            stages,
          });
        }
      }
      const stageOf = new Map<
        string,
        { pipelineId: string; name: string; kind: 'open' | 'won' | 'lost' }
      >();
      for (const p of out)
        for (const st of p.stages) {
          const sid = idOf(st['id']);
          if (sid)
            stageOf.set(sid, {
              pipelineId: p.id,
              name: asString(st['name']) ?? 'Stage',
              kind: stageKind(st),
            });
        }
      const fallback = (out.find((p) => p.isDefault) ?? out[0])?.id ?? 'default';
      return { list: out, stageOf, fallback };
    });

  // ---------- reading a list a page at a time ----------

  /**
   * One page of a list. The sort keeps paging steady (new records land at the end, never in the middle), and
   * `include` asks Freshsales to send what a record points at alongside it. A list that refuses either is
   * asked again plainly, and plainly from then on.
   */
  const listPage = async (
    host: string,
    token: string,
    path: string,
    page: number,
    perPage: number,
    extra: string,
  ): Promise<Record<string, unknown>> => {
    const join = path.includes('?') ? '&' : '?';
    const base = `${path}${join}page=${page}&per_page=${perPage}`;
    const key = `${host}:${path.replace(/\d+/g, '#')}`;
    if (extra && !plain.has(key)) {
      try {
        return await call(host, token, `${base}${extra}`);
      } catch (e) {
        if (!(e instanceof FreshsalesError) || e.code !== 'refused') throw e;
      }
      // Asked again plainly. Only a plain answer proves it was the extras it minded: refused plainly too, it was
      // something else (a filter word it does not know), and the extras are asked for again next time.
      const body = await call(host, token, base);
      plain.add(key);
      return body;
    }
    return call(host, token, base);
  };

  /** How many a list holds, from its answer's `meta`, or undefined when it does not say. */
  const totalIn = (body: Record<string, unknown>): number | undefined => {
    const t = Number(asRecord(body['meta'])['total']);
    return Number.isFinite(t) && t >= 0 ? t : undefined;
  };

  /**
   * The end of a list. The answer's own page count or total decides when it carries one, so a page Freshsales
   * caps below what we asked for never reads as the last; a short page decides when it does not.
   */
  const pageDone = (
    body: Record<string, unknown>,
    got: number,
    seen: number,
    page: number,
    perPage: number,
  ) => {
    if (got === 0) return true;
    const pages = Number(asRecord(body['meta'])['total_pages']);
    if (Number.isFinite(pages) && pages > 0) return page >= pages;
    const total = totalIn(body);
    if (total !== undefined) return seen >= total;
    return got < perPage;
  };

  /** Stops the batch when a page ends where the last one did: reading on would count the same records forever. */
  const stuck = (lastId: string | null, cursor: Cursor, what: string) => {
    if (lastId && cursor.lastId && cursor.lastId === lastId)
      throw new FreshsalesError(
        `Freshsales handed back the same page of ${what} twice, so the rest cannot be read from here. This one is ours to fix.`,
        500,
        'paging_stuck',
      );
  };

  /** A record from a row, with the times Freshsales keeps. */
  const recordOf = (
    objectType: string,
    row: Record<string, unknown>,
    payload: Record<string, unknown> = row,
    parentObjectId: string | null = null,
  ): SourceRecord | null => {
    const id = idOf(row['id']);
    if (!id) return null;
    return {
      objectType,
      objectId: id,
      parentObjectId,
      sourceCreatedAt: asDate(row['created_at']),
      sourceUpdatedAt: asDate(row['updated_at']),
      sourceDeletedAt: null,
      payload,
    };
  };

  /**
   * One page of a record view (contacts, accounts, deals), walking several views in turn when it takes more
   * than one. Returns the rows and where to carry on from.
   */
  const viewPage = async (
    host: string,
    token: string,
    resource: string,
    options: ListOptions,
    include: string,
  ): Promise<{
    rows: Record<string, unknown>[];
    body: Record<string, unknown>;
    next: Cursor | null;
  }> => {
    const cursor = (options.cursor ?? {}) as Cursor;
    const viewIds = await everyView(host, token, resource);
    const v = Math.min(cursor.view ?? 0, viewIds.length - 1);
    const page = cursor.page ?? 1;
    const perPage = Math.min(options.limit ?? PER_PAGE, PER_PAGE);
    const body = await listPage(
      host,
      token,
      `/${resource}/view/${encodeURIComponent(viewIds[v]!)}`,
      page,
      perPage,
      `&sort=created_at&sort_type=asc${include ? `&include=${include}` : ''}`,
    );
    const rows = rowsIn(body, resource);
    const last = idOf(rows[rows.length - 1]?.['id']);
    stuck(last, cursor, resource.replace('_', ' '));
    const seen = (cursor.seen ?? 0) + rows.length;
    const done = pageDone(body, rows.length, seen, page, perPage);
    const next: Cursor | null = !done
      ? { view: v, page: page + 1, seen, lastId: last ?? undefined }
      : v + 1 < viewIds.length
        ? { view: v + 1, page: 1, seen: 0 }
        : null;
    return { rows, body, next };
  };

  /** The page an engine reads: records, where to carry on, and whether that was the end. */
  const pageOf = (records: SourceRecord[], next: Cursor | null): SourcePage => ({
    records,
    cursor: next as Record<string, unknown> | null,
    highWaterAt: records.reduce<Date | null>(
      (at, r) => (r.sourceUpdatedAt && (!at || r.sourceUpdatedAt > at) ? r.sourceUpdatedAt : at),
      null,
    ),
    done: next === null,
  });

  /**
   * The first contact of a deal or an account, for a task or an appointment that was on one: an appointment here
   * belongs to a customer, and a task shows on the customer as well as on the deal. Asked once per deal or account
   * a page, and only for those.
   */
  const firstContactOf = async (
    host: string,
    token: string,
    targetType: string,
    targetId: string,
    cache: Map<string, { contactId: string | null; name: string | null }>,
  ): Promise<{ contactId: string | null; name: string | null }> => {
    const key = `${targetType}:${targetId}`;
    const hit = cache.get(key);
    if (hit) return hit;
    const resource =
      targetType === 'Deal' ? 'deals' : targetType === 'SalesAccount' ? 'sales_accounts' : null;
    let found: { contactId: string | null; name: string | null } = { contactId: null, name: null };
    if (resource) {
      try {
        const body = await call(
          host,
          token,
          `/${resource}/${encodeURIComponent(targetId)}?include=contacts`,
        );
        const own = asRecord(body[resource === 'deals' ? 'deal' : 'sales_account']);
        found = {
          contactId: contactIdsOf(own, body)[0] ?? null,
          name: asString(own['name']),
        };
      } catch (e) {
        if (e instanceof SourceRateLimitError) throw e;
      }
    }
    cache.set(key, found);
    return found;
  };

  /** A deal's or account's contacts, however Freshsales sent them: ids on the record, or the contacts beside it. */
  const contactIdsOf = (own: Record<string, unknown>, body?: Record<string, unknown>): string[] => {
    if (Array.isArray(own['contact_ids']))
      return (own['contact_ids'] as unknown[]).map(idOf).filter((x): x is string => !!x);
    const embedded = asRows(own['contacts']).map((c) => idOf(c['id']));
    if (embedded.length) return embedded.filter((x): x is string => !!x);
    return body
      ? asRows(body['contacts'])
          .map((c) => idOf(c['id']))
          .filter((x): x is string => !!x)
      : [];
  };

  /** Whether a deal row already says who its contacts are, so it need not be asked again. */
  const saysContacts = (row: Record<string, unknown>) =>
    Array.isArray(row['contact_ids']) || Array.isArray(row['contacts']);

  // ---------- each category ----------

  const usersPage = async (host: string, token: string): Promise<SourcePage> => {
    const rows = rowsIn(await call(host, token, '/selector/owners'), 'users');
    return pageOf(
      rows.map((r) => recordOf('user', r)).filter((r): r is SourceRecord => !!r),
      null,
    );
  };

  const customFieldsPage = async (host: string, token: string): Promise<SourcePage> => {
    const records: SourceRecord[] = [];
    for (const { model, appliesTo } of FIELD_MODELS) {
      const rows = rowsIn(await call(host, token, `/settings/${model}/fields`), 'fields');
      for (const f of rows) {
        const id = idOf(f['id']);
        const name = asString(f['name']);
        // Only the business's own: Freshsales names those `cf_…`. Its built-in fields (name, email, owner)
        // come across as what they are.
        if (!id || !name || !name.startsWith('cf_')) continue;
        records.push({
          objectType: 'custom_field',
          objectId: `${model}:${id}`,
          sourceCreatedAt: asDate(f['created_at']),
          sourceUpdatedAt: asDate(f['updated_at']),
          // `fieldKey` and `dataType` are what the engine reads a custom field's key and shape from when it
          // maps a value.
          payload: {
            ...f,
            model,
            appliesTo,
            fieldKey: fieldKeyOf(name),
            dataType: FIELD_TYPES[(asString(f['type']) ?? '').toLowerCase()] ?? 'text',
          },
        });
      }
    }
    return pageOf(records, null);
  };

  const companiesPage = async (host: string, token: string, options: ListOptions) => {
    const { rows, next } = await viewPage(host, token, 'sales_accounts', options, '');
    return pageOf(
      rows.map((r) => recordOf('company', r)).filter((r): r is SourceRecord => !!r),
      next,
    );
  };

  const contactsPage = async (host: string, token: string, options: ListOptions) => {
    const { rows, next } = await viewPage(host, token, 'contacts', options, 'sales_accounts');
    const sources = await selector(host, token, 'lead_sources', 'lead_sources');
    const records: SourceRecord[] = [];
    for (const r of rows) {
      if (r['is_deleted'] === true && !options.includeDeleted) continue;
      const rec = recordOf('contact', r, {
        ...r,
        _hfos: { sourceName: nameIn(sources, r['lead_source_id']) },
      });
      if (rec) records.push(rec);
    }
    return pageOf(records, next);
  };

  const pipelinesPage = async (host: string, token: string): Promise<SourcePage> => {
    const { list } = await pipelines(host, token);
    return pageOf(
      list.map((p) => ({
        objectType: 'pipeline',
        objectId: p.id,
        payload: {
          id: p.id,
          name: p.name,
          position: p.position,
          stages: p.stages.map((st, i) => ({
            id: idOf(st['id']),
            name: asString(st['name']) ?? `Stage ${i + 1}`,
            position: Number(st['position'] ?? i) || i,
            kind: stageKind(st),
          })),
        },
      })),
      null,
    );
  };

  /** Whether the account has any appointments at all: the calendar they land on is made only if so. */
  const anyAppointments = async (host: string, token: string): Promise<boolean> => {
    for (const words of APPOINTMENT_PHASES) {
      const found = await filtered(host, token, 'appointments', words, undefined, 1, 1, '');
      if (found && rowsIn(found.body, 'appointments').length > 0) return true;
    }
    return false;
  };

  const calendarsPage = async (host: string, token: string): Promise<SourcePage> => {
    if (!(await anyAppointments(host, token))) return pageOf([], null);
    return pageOf(
      [
        {
          objectType: 'calendar',
          objectId: APPOINTMENTS_CALENDAR_ID,
          payload: { id: APPOINTMENTS_CALENDAR_ID, name: APPOINTMENTS_CALENDAR_NAME },
        },
      ],
      null,
    );
  };

  /**
   * One page of a filtered global list (tasks, appointments), trying the filter's other spellings until
   * Freshsales takes one. Null when it takes none: the scan has already said so.
   */
  const filtered = async (
    host: string,
    token: string,
    resource: 'tasks' | 'appointments',
    words: readonly string[],
    known: string | undefined,
    page: number,
    perPage: number,
    include: string,
  ): Promise<{ body: Record<string, unknown>; word: string } | null> => {
    for (const word of known ? [known] : words) {
      try {
        const body = await listPage(
          host,
          token,
          `/${resource}?filter=${encodeURIComponent(word)}`,
          page,
          perPage,
          include ? `&include=${include}` : '',
        );
        return { body, word };
      } catch (e) {
        if (e instanceof FreshsalesError && e.code === 'refused' && !known) continue;
        throw e;
      }
    }
    return null;
  };

  /**
   * Tasks and appointments: one global list per filter, each page given the contact it belongs on. A row on
   * a deal or an account also gets that record's first contact, and the record's id and name ride along.
   */
  const phasedPage = async (
    host: string,
    token: string,
    resource: 'tasks' | 'appointments',
    phases: readonly (readonly string[])[],
    options: ListOptions,
    include: string,
  ): Promise<{ records: SourceRecord[]; next: Cursor | null; phasesDone: boolean }> => {
    const cursor = (options.cursor ?? {}) as Cursor;
    const phase = cursor.phase ?? 0;
    if (phase >= phases.length) return { records: [], next: null, phasesDone: true };
    const page = cursor.page ?? 1;
    const perPage = Math.min(options.limit ?? PER_PAGE, PER_PAGE);
    const got = await filtered(
      host,
      token,
      resource,
      phases[phase]!,
      cursor.word,
      page,
      perPage,
      include,
    );
    const nextPhase: Cursor = { phase: phase + 1, page: 1, seen: 0 };
    if (!got) return { records: [], next: nextPhase, phasesDone: phase + 1 >= phases.length };
    const rows = rowsIn(got.body, resource);
    const last = idOf(rows[rows.length - 1]?.['id']);
    stuck(last, cursor, resource);
    const seen = (cursor.seen ?? 0) + rows.length;
    const done = pageDone(got.body, rows.length, seen, page, perPage);

    const cache = new Map<string, { contactId: string | null; name: string | null }>();
    const attendees = new Map(
      asRows(got.body['appointment_attendees']).map((a) => [idOf(a['id']) ?? '', a] as const),
    );
    const records: SourceRecord[] = [];
    for (const r of rows) {
      const targetType =
        asString(r['targetable_type']) ?? asString(asRecord(r['targetable'])['type']) ?? '';
      const targetId = idOf(r['targetable_id']) ?? idOf(asRecord(r['targetable'])['id']);
      let contactId = targetType === 'Contact' ? targetId : null;
      let about: string | null = null;
      if (!contactId && resource === 'appointments') {
        // Who was coming, when the appointment says: the first contact among its attendees.
        const own = asRows(r['appointment_attendees']);
        const listed = own.length
          ? own
          : (Array.isArray(r['appointment_attendee_ids'])
              ? (r['appointment_attendee_ids'] as unknown[])
              : []
            )
              .map((id) => attendees.get(idOf(id) ?? ''))
              .filter((a): a is Record<string, unknown> => !!a);
        const person = listed.find((a) => asString(a['attendee_type']) === 'Contact');
        contactId = idOf(person?.['attendee_id']);
      }
      if (!contactId && targetId && (targetType === 'Deal' || targetType === 'SalesAccount')) {
        const found = await firstContactOf(host, token, targetType, targetId, cache);
        contactId = found.contactId;
        about = found.name ?? asString(asRecord(r['targetable'])['name']);
      }
      const rec = recordOf(resource === 'tasks' ? 'task' : 'appointment', r, {
        ...r,
        _hfos: { contactId, targetType, targetId, about, phase: got.word },
      });
      if (rec) records.push(rec);
    }
    const next: Cursor | null = done
      ? nextPhase
      : { phase, page: page + 1, word: got.word, seen, lastId: last ?? undefined };
    return { records, next, phasesDone: done && phase + 1 >= phases.length };
  };

  const appointmentsPage = async (host: string, token: string, options: ListOptions) => {
    const { records, next, phasesDone } = await phasedPage(
      host,
      token,
      'appointments',
      APPOINTMENT_PHASES,
      options,
      'creater,targetable,appointment_attendees',
    );
    return pageOf(records, phasesDone ? null : next);
  };

  /**
   * Tasks, then notes. Tasks come from the global lists; notes only one contact at a time
   * (`GET /contacts/:id?include=notes` is the one way Freshsales hands them over), so the last phase walks
   * the contacts a small page at a time and asks each for its notes.
   */
  const tasksPage = async (
    host: string,
    token: string,
    options: ListOptions,
  ): Promise<SourcePage> => {
    const cursor = (options.cursor ?? {}) as Cursor;
    if ((cursor.phase ?? 0) < TASK_PHASES.length) {
      const { records, next } = await phasedPage(
        host,
        token,
        'tasks',
        TASK_PHASES,
        options,
        'targetable,owner',
      );
      return pageOf(records, next);
    }
    // The notes walk: the tasks phases are done.
    const { rows, next } = await viewPage(
      host,
      token,
      'contacts',
      {
        ...options,
        cursor: { view: cursor.view, page: cursor.page, seen: cursor.seen, lastId: cursor.lastId },
        limit: NOTES_PER_PAGE,
      },
      '',
    );
    const notes = await inPool(rows, CONCURRENCY, async (contact) => {
      const id = idOf(contact['id']);
      if (!id) return [];
      try {
        const body = await call(host, token, `/contacts/${encodeURIComponent(id)}?include=notes`);
        const list = asRows(body['notes']).length
          ? asRows(body['notes'])
          : asRows(asRecord(body['contact'])['notes']);
        return list
          .map((n) => recordOf('note', n, { ...n, contact_id: id }, id))
          .filter((r): r is SourceRecord => !!r);
      } catch (e) {
        // Gone since the page was read: nothing of theirs to bring.
        if (e instanceof FreshsalesError && e.code === 'not_found') return [];
        throw e;
      }
    });
    return pageOf(notes.flat(), next ? { ...next, phase: TASK_PHASES.length } : null);
  };

  /**
   * Deals, each knowing its stage, its pipeline and its contacts. The view is asked to send the contacts
   * along; a deal it does not say about is asked for them on its own, a few at a time.
   */
  const dealsPage = async (
    host: string,
    token: string,
    options: ListOptions,
  ): Promise<SourcePage> => {
    const { rows, next } = await viewPage(host, token, 'deals', options, 'contacts,sales_account');
    const [{ stageOf, fallback }, reasons, sources] = await Promise.all([
      pipelines(host, token),
      selector(host, token, 'deal_reasons', 'deal_reasons'),
      selector(host, token, 'lead_sources', 'lead_sources'),
    ]);
    const whole = await inPool(rows, CONCURRENCY, async (row) => {
      if (saysContacts(row)) return { row, contactIds: contactIdsOf(row) };
      const id = idOf(row['id']);
      if (!id) return { row, contactIds: [] as string[] };
      try {
        const body = await call(host, token, `/deals/${encodeURIComponent(id)}?include=contacts`);
        const own = asRecord(body['deal']);
        return { row: { ...row, ...own }, contactIds: contactIdsOf(own, body) };
      } catch (e) {
        if (e instanceof FreshsalesError && e.code === 'not_found')
          return { row, contactIds: [] as string[] };
        throw e;
      }
    });
    const records: SourceRecord[] = [];
    for (const { row, contactIds } of whole) {
      const stage = stageOf.get(idOf(row['deal_stage_id']) ?? '');
      const rec = recordOf('deal', row, {
        ...row,
        _hfos: {
          contactIds,
          pipelineId: idOf(row['deal_pipeline_id']) ?? stage?.pipelineId ?? fallback,
          stageName: stage?.name ?? null,
          stageKind: stage?.kind ?? null,
          reasonName: nameIn(reasons, row['deal_reason_id']),
          sourceName: nameIn(sources, row['lead_source_id']),
        },
      });
      if (rec) records.push(rec);
    }
    return pageOf(records, next);
  };

  // ---------- counting, for the scan ----------

  /** How many records a view holds, from one record's answer. */
  const viewCount = async (host: string, token: string, resource: string): Promise<number> => {
    let total = 0;
    for (const id of await everyView(host, token, resource)) {
      const body = await listPage(
        host,
        token,
        `/${resource}/view/${encodeURIComponent(id)}`,
        1,
        1,
        '',
      );
      total += totalIn(body) ?? rowsIn(body, resource).length;
    }
    return total;
  };

  /** How many a filtered global list holds, phase by phase; the phases Freshsales would not take, by name. */
  const phasedCount = async (
    host: string,
    token: string,
    resource: 'tasks' | 'appointments',
    phases: readonly (readonly string[])[],
  ): Promise<{ count: number; refused: string[] }> => {
    let count = 0;
    const refusedWords: string[] = [];
    for (const words of phases) {
      const got = await filtered(host, token, resource, words, undefined, 1, 1, '');
      if (!got) refusedWords.push(words[0]!);
      else count += totalIn(got.body) ?? rowsIn(got.body, resource).length;
    }
    return { count, refused: refusedWords };
  };

  type Counted = {
    count: number;
    quality: CountQuality;
    notes?: string | null;
    findings?: SourceFinding[];
  };

  const countOne = async (host: string, token: string, category: Category): Promise<Counted> => {
    switch (category) {
      case 'users':
        return {
          count: rowsIn(await call(host, token, '/selector/owners'), 'users').length,
          quality: 'complete',
        };
      case 'custom_fields':
        return { count: (await customFieldsPage(host, token)).records.length, quality: 'complete' };
      case 'companies':
        return { count: await viewCount(host, token, 'sales_accounts'), quality: 'complete' };
      case 'contacts':
        return { count: await viewCount(host, token, 'contacts'), quality: 'complete' };
      case 'pipelines':
        return { count: (await pipelines(host, token)).list.length, quality: 'complete' };
      case 'calendars': {
        const any = await anyAppointments(host, token);
        return {
          count: any ? 1 : 0,
          quality: 'complete',
          notes: any
            ? `Freshsales has no calendars. Its appointments land on one here, “${APPOINTMENTS_CALENDAR_NAME}”.`
            : 'Freshsales has no calendars, and this account has no appointments to put on one.',
        };
      }
      case 'opportunities':
        return { count: await viewCount(host, token, 'deals'), quality: 'complete' };
      case 'appointments': {
        const { count, refused: no } = await phasedCount(
          host,
          token,
          'appointments',
          APPOINTMENT_PHASES,
        );
        return {
          count,
          quality: no.length ? 'permission_limited' : 'complete',
          findings: no.length ? [refusedFilter('appointments', no)] : [],
        };
      }
      case 'tasks': {
        const { count, refused: no } = await phasedCount(host, token, 'tasks', TASK_PHASES);
        return {
          count,
          quality: no.length ? 'permission_limited' : 'complete',
          notes:
            'Tasks are counted. Notes come on top, counted as they arrive: Freshsales only hands them over one contact at a time.',
          findings: [
            ...(no.length ? [refusedFilter('tasks', no)] : []),
            {
              code: 'freshsales.notes_one_at_a_time',
              capability: 'ready',
              severity: 'info',
              summary:
                'Notes are read one contact at a time, so on a big account they take a few hours to come across.',
              whatImports: 'Every note written on a contact, with who wrote it and when.',
              whatChanges:
                'Freshsales allows about 1,000 requests an hour on most plans and has no list of notes, only each contact’s own. The move waits whenever Freshsales asks it to and carries on by itself. Notes written on a deal or an account aren’t brought: Freshsales’ API doesn’t hand those over.',
              sourceCapability: 'notes',
            },
          ],
        };
      }
    }
  };

  const refusedFilter = (what: string, words: string[]): SourceFinding => ({
    code: `freshsales.${what}_filter_refused`,
    capability: 'needs_review',
    severity: 'review',
    summary: `Freshsales wouldn’t list some ${what} (${words.join(', ')}), so those can’t come across.`,
    whatChanges: 'The count leaves them out. This one is ours to fix, not your account’s.',
    recommendedAction: 'Tell us, and scan again once it’s fixed.',
    sourceCapability: what,
    detail: { filters: words },
  });

  const scan = async function* (connection: SourceConnection, scope: SourceScope) {
    const host = hostOf(connection, scope);
    const token = connection.accessToken;
    for (const category of CATEGORIES) {
      const cat = migrationCategory(category);
      if (!cat) continue;
      let capability: MigrationCapability = releaseCapability(cat.release);
      let counted: Counted;
      try {
        counted = await countOne(host, token, category);
      } catch (e) {
        // A slow-down is waited out by the engine and the whole scan asked again.
        if (e instanceof SourceRateLimitError) throw e;
        const err = e as FreshsalesError;
        const denied =
          err.code === 'forbidden' || err.code === 'unauthorized' || err.code === 'no_view';
        if (denied) capability = 'not_available';
        counted = {
          count: 0,
          quality: denied ? 'permission_limited' : 'unknown',
          findings: [
            denied
              ? {
                  code: 'access.scope_missing',
                  capability: 'not_available',
                  severity: 'action',
                  summary: `Freshsales wouldn’t let this API key read ${cat.label.toLowerCase()}.`,
                  whatImports: 'Nothing from this category.',
                  whatChanges:
                    'The count is unknown, not zero: we asked and were refused, so we won’t pretend there’s nothing there.',
                  recommendedAction:
                    err.code === 'no_view'
                      ? err.message
                      : 'Connect Freshsales again with an admin’s API key (Profile settings → API settings), then scan again.',
                  detail: { status: err.status ?? null },
                }
              : {
                  code: 'freshsales.scan_failed',
                  capability,
                  severity: 'review',
                  summary: `We couldn’t count ${cat.label.toLowerCase()} this time.`,
                  whatChanges: 'Scanning again usually settles it.',
                  detail: {
                    message: (e as Error).message.slice(0, 200),
                    status: err.status ?? null,
                  },
                },
          ],
        };
      }
      yield {
        category,
        count: counted.count,
        countQuality: counted.quality,
        capability,
        notes: counted.notes ?? (cat.release === 'ready' ? null : (cat.releaseNote ?? null)),
        findings: counted.findings ?? [],
      } satisfies InventoryResult;
    }
    for (const [category, words] of Object.entries(NOT_BROUGHT)) {
      if (!migrationCategory(category)) continue;
      yield {
        category,
        count: 0,
        countQuality: 'unknown',
        capability: 'not_in_release',
        notes: words,
        findings: [],
      } satisfies InventoryResult;
    }
  };

  return {
    system: SYSTEM,
    adapterVersion: FRESHSALES_ADAPTER_VERSION,
    // A pasted API key has no scopes: it reads what its person can.
    requestedScopes: [],

    authorizeUrl() {
      throw new FreshsalesError(
        'Freshsales connects with an API key, not a sign-in. Paste one from Profile settings → API settings.',
        400,
        'no_sign_in',
      );
    },
    async exchangeCode() {
      throw new FreshsalesError(
        'Freshsales connects with an API key, not a sign-in.',
        400,
        'no_sign_in',
      );
    },

    /**
     * The address and the API key, proved against the real account before anything is stored: a key nobody
     * tried is a connection that fails in the middle of a move a week later.
     */
    async connectWithToken({ token, accountId }) {
      const key = token.trim();
      if (!key) throw new FreshsalesError('Paste your Freshsales API key.', 400, 'token_missing');
      if (/\s/.test(key))
        throw new FreshsalesError(
          'That looks like more than one value. Paste just the API key.',
          400,
          'token_malformed',
        );
      if (!accountId.trim())
        throw new FreshsalesError(
          'Paste your Freshsales address too, like yourcompany.myfreshworks.com. It’s in your browser’s address bar when you’re signed in.',
          400,
          'host_missing',
        );
      const host = freshsalesHost(accountId);
      if (!host)
        throw new FreshsalesError(
          `“${accountId.trim().slice(0, 80)}” isn’t a Freshsales address. Copy it from your browser’s address bar when you’re signed in: it ends in myfreshworks.com or freshsales.io.`,
          400,
          'host_malformed',
        );
      try {
        await call(host, key, '/contacts/filters', 15_000);
      } catch (e) {
        if (e instanceof SourceRateLimitError)
          throw new FreshsalesError(
            'Freshsales is busy with this account’s requests right now. Try again in a few minutes.',
            429,
            'rate_limited',
          );
        const err = e as FreshsalesError;
        if (err.code === 'unauthorized')
          throw new FreshsalesError(
            'Freshsales didn’t accept that API key. Copy it again from Profile settings → API settings in Freshsales.',
            401,
            'token_rejected',
          );
        if (err.code === 'forbidden')
          throw new FreshsalesError(
            'That API key can’t read contacts. Use an admin’s API key, from their Profile settings → API settings.',
            403,
            'token_rejected',
          );
        if (err.code?.startsWith('moved:'))
          throw new FreshsalesError(
            `Your Freshsales account now lives at ${err.code.slice('moved:'.length)}. Paste that address instead.`,
            400,
            'host_moved',
          );
        if (err.code === 'not_found' || err.code === 'unreachable' || err.code === 'moved')
          throw new FreshsalesError(
            `We couldn’t find a Freshsales account at ${host}. Check the address in your browser’s address bar when you’re signed in.`,
            404,
            'host_not_found',
          );
        throw e;
      }
      return {
        id: '',
        system: SYSTEM,
        installKind: 'location',
        authKind: 'private_token',
        externalAccountId: host,
        displayName: host.split('.')[0] ?? host,
        scopes: [],
        accessToken: key,
        refreshToken: null,
        expiresAt: null,
      } satisfies SourceConnection;
    },

    async refresh() {
      throw new FreshsalesError(
        'A Freshsales API key doesn’t expire. If it has stopped working, paste a new one from Profile settings → API settings.',
        400,
        'reauth_required',
      );
    },

    async discoverScopes(connection) {
      const host = hostOf(connection);
      return [{ externalScopeId: host, name: host.split('.')[0] ?? host, descriptor: { host } }];
    },

    async inspectCapabilities(connection, scope) {
      const host = hostOf(connection, scope);
      const categories: CategorySupport[] = [];
      for (const category of CATEGORIES) {
        const cat = migrationCategory(category);
        let capability: MigrationCapability = cat
          ? releaseCapability(cat.release)
          : 'not_in_release';
        let quality: CountQuality = 'complete';
        try {
          quality = (await countOne(host, connection.accessToken, category)).quality;
        } catch (e) {
          if (e instanceof SourceRateLimitError) throw e;
          const code = (e as FreshsalesError).code;
          if (code === 'forbidden' || code === 'unauthorized' || code === 'no_view') {
            capability = 'not_available';
            quality = 'permission_limited';
          } else quality = 'unknown';
        }
        categories.push({
          category,
          capability,
          requiredScopes: [],
          missingScopes: [],
          countQuality: quality,
          incremental: false,
          webhooks: false,
          stableIds: true,
          timestamps: { created: true, updated: true, deleted: false },
          limitations:
            category === 'tasks'
              ? [
                  'Notes are read one contact at a time; notes on deals and accounts are not in the API.',
                ]
              : category === 'calendars'
                ? [
                    `Freshsales has no calendars; appointments land on “${APPOINTMENTS_CALENDAR_NAME}”.`,
                  ]
                : undefined,
        });
      }
      return {
        system: SYSTEM,
        adapterVersion: FRESHSALES_ADAPTER_VERSION,
        categories,
        // Growth's allowance: 1,000 an hour, 400 a minute.
        rateLimit: { requestsPerSecond: 0.27, burst: 400, dailyCap: 24_000 },
      };
    },

    scan,

    async list(connection, scope, category, options) {
      const host = hostOf(connection, scope);
      const token = connection.accessToken;
      switch (category) {
        case 'users':
          return usersPage(host, token);
        case 'custom_fields':
          return customFieldsPage(host, token);
        case 'companies':
          return companiesPage(host, token, options);
        case 'contacts':
          return contactsPage(host, token, options);
        case 'pipelines':
          return pipelinesPage(host, token);
        case 'calendars':
          return calendarsPage(host, token);
        case 'opportunities':
          return dealsPage(host, token, options);
        case 'appointments':
          return appointmentsPage(host, token, options);
        case 'tasks':
          return tasksPage(host, token, options);
        default:
          return { records: [], cursor: null, done: true };
      }
    },

    async getById(connection, scope, objectType, objectId) {
      // Contacts and accounts only: a deal is whole only with what its page worked out (its stage, its
      // contacts), which one deal read on its own does not carry.
      const resource =
        objectType === 'contact' ? 'contacts' : objectType === 'company' ? 'sales_accounts' : null;
      if (!resource) return null;
      try {
        const body = await call(
          hostOf(connection, scope),
          connection.accessToken,
          `/${resource}/${encodeURIComponent(objectId)}`,
        );
        const raw = asRecord(body[resource === 'contacts' ? 'contact' : 'sales_account']);
        return recordOf(objectType, Object.keys(raw).length ? raw : body);
      } catch (e) {
        if (e instanceof FreshsalesError && e.code === 'not_found') return null;
        throw e;
      }
    },

    normalize(record, context) {
      switch (record.objectType) {
        case 'user':
          return [userEnvelope(record, context)];
        case 'custom_field':
          return [customFieldEnvelope(record, context)];
        case 'company':
          return [companyEnvelope(record, context)];
        case 'contact':
          return [contactEnvelope(record, context)];
        case 'pipeline':
          return [pipelineEnvelope(record, context)];
        case 'calendar':
          return [calendarEnvelope(record, context)];
        case 'deal':
          return [dealEnvelope(record, context)];
        case 'appointment':
          return [appointmentEnvelope(record, context)];
        case 'task':
          return [taskEnvelope(record, context)];
        case 'note': {
          const note = noteEnvelope(record, context);
          return note ? [note] : [];
        }
        default:
          return [];
      }
    },
  };
}

// ---------- the mappers ----------
// Each takes Freshsales' payload and gives back HandsFreeOS's shape. What they do not use stays in
// `extensions.freshsales`, because a field quietly dropped is a field nobody finds out about until they need it.

type Warning = { code: string; field?: string | null; message: string };
type Relationships = CanonicalEnvelope['relationships'];

const envelopeOf = (
  record: SourceRecord,
  context: MappingContext,
  canonicalType: string,
  category: string,
  data: Record<string, unknown>,
  extensions: Record<string, unknown>,
  warnings: Warning[] = [],
  relationships: Relationships = [],
): CanonicalEnvelope => ({
  canonicalType,
  canonicalSchemaVersion: CANONICAL_SCHEMA_VERSION,
  category,
  source: {
    system: SYSTEM,
    adapterVersion: FRESHSALES_ADAPTER_VERSION,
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
  extensions: Object.keys(extensions).length ? { freshsales: extensions } : {},
  warnings,
});

/** Fields a mapper has used; whatever is left over is kept rather than dropped. Ours (`_hfos`) never is. */
const leftovers = (payload: Record<string, unknown>, used: readonly string[]) => {
  const rest: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(payload)) {
    if (k === '_hfos' || used.includes(k)) continue;
    if (v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0)) continue;
    rest[k] = v;
  }
  return rest;
};

/** What the adapter worked out while reading, riding on the payload. */
const ours = (record: SourceRecord) => asRecord(record.payload['_hfos']);

const ref = (
  category: string,
  objectType: string,
  objectId: string,
  role: string,
  required = false,
) => ({
  category,
  objectType,
  objectId,
  role,
  required,
});

const ownerRef = (id: unknown): Relationships => {
  const owner = idOf(id);
  return owner ? [ref('users', 'user', owner, 'owner')] : [];
};

/** A name split once, at the first space, and no further: "Mary Jo Smith" is Mary and Jo Smith. */
const splitName = (full: string | null): { first: string | null; last: string | null } => {
  if (!full) return { first: null, last: null };
  const at = full.indexOf(' ');
  return at < 0
    ? { first: full, last: null }
    : { first: full.slice(0, at), last: full.slice(at + 1).trim() || null };
};

function userEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const { first, last } = splitName(asString(p['display_name']) ?? asString(p['name']));
  return envelopeOf(
    record,
    context,
    'user_identity',
    'users',
    {
      firstName: asString(p['first_name']) ?? first,
      lastName: asString(p['last_name']) ?? last,
      email: asString(p['email']),
      phone: asString(p['mobile_number']) ?? asString(p['work_number']),
      roleName: asString(p['role']) ?? null,
      active: p['is_active'] !== false && p['deleted'] !== true,
    },
    leftovers(p, [
      'id',
      'display_name',
      'name',
      'first_name',
      'last_name',
      'email',
      'mobile_number',
      'work_number',
      'is_active',
      'role',
    ]),
  );
}

function customFieldEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const raw = (asString(p['type']) ?? '').toLowerCase();
  const type = FIELD_TYPES[raw];
  const choices = asRows(p['choices'])
    .map((c) => asString(c['value']))
    .filter((v): v is string => !!v);
  // A checkbox's choices are "true" and "false": it is a yes or no, not a list.
  const options = type === 'boolean' ? [] : choices;
  return envelopeOf(
    record,
    context,
    'custom_field',
    'custom_fields',
    {
      name: asString(p['label']) ?? asString(p['name']) ?? 'Unnamed field',
      key: asString(p['fieldKey']) ?? fieldKeyOf(asString(p['name']) ?? record.objectId),
      type: type ?? 'text',
      options,
      required: p['required'] === true,
      position: Math.min(10_000, Math.max(0, Math.round(Number(p['position'] ?? 0) || 0))),
      appliesTo: asString(p['appliesTo']) ?? 'contact',
    },
    leftovers(p, [
      'id',
      'name',
      'label',
      'type',
      'choices',
      'required',
      'position',
      'appliesTo',
      'fieldKey',
      'model',
      'default',
      'base_model',
    ]),
    type
      ? []
      : [
          {
            code: 'mapping.unknown_field_type',
            field: 'type',
            message: `"${raw || 'unknown'}" is a Freshsales field type we have no match for, so it comes across as plain text and the original is kept.`,
          },
        ],
  );
}

/**
 * A record's custom values (`custom_field`, keyed `cf_…`), only for the fields of its kind that came across: the
 * owner's rule (2026-11-23) is that custom info comes only when Custom fields is ticked. `left` says some were
 * left out, for a warning.
 */
function customValues(
  p: Record<string, unknown>,
  context: MappingContext,
  model: (typeof FIELD_MODELS)[number]['model'],
): { values: Record<string, unknown>; left: boolean } {
  const known = new Set(
    [...context.customFields.entries()]
      .filter(([id]) => id.startsWith(`${model}:`))
      .map(([, f]) => f.key),
  );
  const values: Record<string, unknown> = {};
  let left = false;
  for (const [name, value] of Object.entries(asRecord(p['custom_field']))) {
    if (value === null || value === undefined || value === '') continue;
    const key = fieldKeyOf(name);
    if (known.has(key)) values[key] = value;
    else left = true;
  }
  return { values, left };
}

/** The warning for custom info a mapper left out, in the words for whose it was. */
const customLeftOut = (whose: string): Warning => ({
  code: 'mapping.unknown_custom_field',
  field: 'custom_field',
  message: `${whose} custom info was left out, because Custom fields wasn’t ticked. Tick it on your next move to bring it.`,
});

function addressOf(p: Record<string, unknown>) {
  return {
    line1: asString(p['address'])?.slice(0, 200) ?? null,
    city: asString(p['city'])?.slice(0, 120) ?? null,
    state: asString(p['state'])?.slice(0, 120) ?? null,
    postalCode: asString(p['zipcode'])?.slice(0, 40) ?? null,
    country: countryCode(p['country']),
  };
}

function companyEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const name = asString(p['name']);
  const { values: customFields, left } = customValues(p, context, 'sales_accounts');
  const warnings: Warning[] = left ? [customLeftOut('Accounts’')] : [];
  if (!name)
    warnings.push({
      code: 'mapping.company_without_name',
      field: 'name',
      message: 'This account had no name in Freshsales.',
    });
  return envelopeOf(
    record,
    context,
    'company',
    'companies',
    {
      name: name?.slice(0, 200) ?? 'Unnamed company',
      email: null,
      phone: asString(p['phone'])?.slice(0, 40) ?? null,
      website: asString(p['website'])?.slice(0, 400) ?? null,
      address: addressOf(p),
      tags: [],
      customFields,
    },
    leftovers(p, [
      'id',
      'name',
      'phone',
      'website',
      'address',
      'city',
      'state',
      'zipcode',
      ...(countryCode(p['country']) ? ['country'] : []),
      'custom_field',
      'created_at',
      'updated_at',
    ]),
    warnings,
  );
}

const CONTACT_USED = [
  'id',
  'first_name',
  'last_name',
  'display_name',
  'email',
  'emails',
  'mobile_number',
  'work_number',
  'phone_numbers',
  'address',
  'city',
  'state',
  'zipcode',
  'owner_id',
  'lead_source_id',
  'tags',
  'custom_field',
  'subscription_status',
  'sms_subscription_status',
  'whatsapp_subscription_status',
  'sales_accounts',
  'sales_account_id',
  'sales_account',
  'company',
  'created_at',
  'updated_at',
  'is_deleted',
];

function contactEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const warnings: Warning[] = [];

  // Every address and number. The main email is `email` (or the one marked main in `emails`); the main number
  // is the mobile, then the work number. The rest come too, as other emails and numbers.
  const endpoints: {
    kind: 'phone' | 'email';
    value: string;
    primary: boolean;
    label?: string | null;
  }[] = [];
  const emails = asRows(p['emails']);
  const email =
    asString(p['email']) ??
    asString(emails.find((e) => e['is_primary'] === true)?.['value']) ??
    asString(emails[0]?.['value']);
  if (email) endpoints.push({ kind: 'email', value: email, primary: true });
  for (const e of emails) {
    const v = asString(e['value']);
    if (v && v.toLowerCase() !== email?.toLowerCase())
      endpoints.push({
        kind: 'email',
        value: v,
        primary: false,
        label: asString(e['label'])?.slice(0, 60) ?? null,
      });
  }
  const mobile = asString(p['mobile_number']);
  const work = asString(p['work_number']);
  const phone = mobile ?? work;
  if (phone)
    endpoints.push({
      kind: 'phone',
      value: phone,
      primary: true,
      label: mobile ? 'mobile' : 'work',
    });
  if (mobile && work && work !== mobile)
    endpoints.push({ kind: 'phone', value: work, primary: false, label: 'work' });
  for (const n of Array.isArray(p['phone_numbers']) ? (p['phone_numbers'] as unknown[]) : []) {
    const v = asString(n) ?? asString(asRecord(n)['value']);
    if (v && v !== mobile && v !== work)
      endpoints.push({
        kind: 'phone',
        value: v,
        primary: false,
        label: asString(asRecord(n)['label'])?.slice(0, 60) ?? null,
      });
  }

  // What they agreed to. Freshsales keeps email, text and WhatsApp apart; a refusal on any is kept.
  const consent: { channel: 'email' | 'sms' | 'whatsapp'; state: 'unknown' | 'opted_out' }[] = [];
  for (const [key, channel] of [
    ['subscription_status', 'email'],
    ['sms_subscription_status', 'sms'],
    ['whatsapp_subscription_status', 'whatsapp'],
  ] as const) {
    const no = refused(p[key]);
    consent.push({ channel, state: no ? 'opted_out' : 'unknown' });
  }

  const { values: customFields, left } = customValues(p, context, 'contacts');
  if (left) warnings.push(customLeftOut('Customers’'));

  // Their main account: the one Freshsales marks main, else the first, else the older single account.
  const accounts = asRows(p['sales_accounts']);
  const main = accounts.find((a) => a['is_primary'] === true) ?? accounts[0] ?? null;
  const companyId =
    idOf(main?.['id']) ??
    idOf(p['sales_account_id']) ??
    idOf(asRecord(p['sales_account'])['id']) ??
    idOf(asRecord(p['company'])['id']);
  const companyName =
    asString(main?.['name']) ??
    asString(asRecord(p['sales_account'])['name']) ??
    asString(asRecord(p['company'])['name']);
  const website = asString(main?.['website']) ?? asString(asRecord(p['company'])['website']);

  const relationships: Relationships = [...ownerRef(p['owner_id'])];
  if (companyId) relationships.push(ref('companies', 'company', companyId, 'company'));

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
      fullName:
        ([first, last].filter(Boolean).join(' ') || asString(p['display_name']))?.slice(0, 240) ??
        null,
      companyName: companyName?.slice(0, 200) ?? null,
      website: website?.slice(0, 400) ?? null,
      email,
      phone: phone?.slice(0, 40) ?? null,
      endpoints: endpoints.slice(0, 50).map((e) => ({ ...e, value: e.value.slice(0, 320) })),
      address: addressOf(p),
      timezone: null,
      source: asString(ours(record)['sourceName'])?.slice(0, 200) ?? null,
      tags: (Array.isArray(p['tags']) ? (p['tags'] as unknown[]) : [])
        .map((t) => asString(t) ?? asString(asRecord(t)['name']))
        .filter((t): t is string => !!t)
        .slice(0, 200),
      customFields,
      consent,
    },
    leftovers(p, [...CONTACT_USED, ...(countryCode(p['country']) ? ['country'] : [])]),
    warnings,
    relationships,
  );
}

function pipelineEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const stages = asRows(p['stages'])
    .map((st, i) => ({
      name: (asString(st['name']) ?? `Stage ${i + 1}`).slice(0, 60),
      kind: st['kind'] === 'won' || st['kind'] === 'lost' ? st['kind'] : stageKind(st),
      position: Number(st['position'] ?? i) || i,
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
      position: Math.min(1000, Math.max(0, Number(p['position'] ?? 0) || 0)),
      stages,
    },
    {},
  );
}

function calendarEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  return envelopeOf(
    record,
    context,
    'calendar',
    'calendars',
    {
      name: asString(record.payload['name']) ?? APPOINTMENTS_CALENDAR_NAME,
      description: 'Appointments brought across from Freshsales.',
      timezone: context.timezone,
      minutes: 60,
      active: true,
    },
    {},
  );
}

function dealEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const h = ours(record);
  const kind = asString(h['stageKind']);
  const status: 'open' | 'won' | 'lost' =
    kind === 'won' ? 'won' : kind === 'lost' ? 'lost' : 'open';
  const contactIds = (Array.isArray(h['contactIds']) ? (h['contactIds'] as unknown[]) : [])
    .map(idOf)
    .filter((x): x is string => !!x);
  // Its first contact and its account. Either is enough here (a deal on an account with nobody named on it is
  // common in Freshsales), and both are kept when it has both.
  const companyId = idOf(p['sales_account_id']) ?? idOf(asRecord(p['sales_account'])['id']);
  const relationships: Relationships = [...ownerRef(p['owner_id'])];
  if (contactIds[0]) relationships.push(ref('contacts', 'contact', contactIds[0], 'contact'));
  if (companyId) relationships.push(ref('companies', 'company', companyId, 'company'));
  const pipelineId = idOf(h['pipelineId']);
  if (pipelineId) relationships.push(ref('pipelines', 'pipeline', pipelineId, 'pipeline', true));
  const { values: customFields, left } = customValues(p, context, 'deals');
  const warnings: Warning[] = left ? [customLeftOut('Deals’')] : [];
  if (contactIds.length > 1)
    warnings.push({
      code: 'mapping.deal_more_contacts',
      field: 'contacts',
      message:
        'Some deals had more than one contact. Each comes across on its first contact; the others are kept with the deal’s record.',
    });
  const closed = asDate(p['closed_date']);
  return envelopeOf(
    record,
    context,
    'lead',
    'opportunities',
    {
      title: (asString(p['name']) ?? 'Deal').slice(0, 160),
      valueCents: Math.min(1_000_000_000_000, cents(p['amount'] ?? p['base_currency_amount'])),
      status,
      source: asString(h['sourceName'])?.slice(0, 200) ?? null,
      sourceStageId: idOf(p['deal_stage_id']),
      expectedCloseOn: asDate(p['expected_close'])?.toISOString().slice(0, 10) ?? null,
      stageEnteredAt:
        asDate(p['stage_updated_time'])?.toISOString() ??
        record.sourceCreatedAt?.toISOString() ??
        null,
      closedAt:
        status === 'open' ? null : ((closed ?? record.sourceUpdatedAt)?.toISOString() ?? null),
      lostReason: status === 'lost' ? (asString(h['reasonName'])?.slice(0, 300) ?? null) : null,
      customFields,
    },
    {
      ...leftovers(p, [
        'id',
        'name',
        'amount',
        'base_currency_amount',
        'owner_id',
        'deal_stage_id',
        'deal_pipeline_id',
        'expected_close',
        'closed_date',
        'stage_updated_time',
        'lead_source_id',
        'deal_reason_id',
        'created_at',
        'updated_at',
        'contact_ids',
        'contacts',
        'sales_account_id',
        'custom_field',
      ]),
      ...(contactIds.length > 1 ? { contact_ids: contactIds } : {}),
    },
    warnings,
    relationships,
  );
}

/** The contact a task or appointment belongs on, as the walk worked it out. */
const onContact = (record: SourceRecord, required: boolean): Relationships => {
  const contactId = idOf(ours(record)['contactId']);
  return contactId ? [ref('contacts', 'contact', contactId, 'contact', required)] : [];
};

/**
 * The deal or account a task or note was on, as itself (2026-12-03): it shows on that lead or company here, and on
 * the contact too when there is one.
 */
const onRecord = (targetType: unknown, targetId: unknown): Relationships => {
  const id = idOf(targetId);
  if (!id) return [];
  if (targetType === 'Deal') return [ref('opportunities', 'deal', id, 'lead')];
  if (targetType === 'SalesAccount') return [ref('companies', 'company', id, 'company')];
  return [];
};

/** "From the Freshsales deal “Roof for Smith”", when a task or appointment was on a deal or an account. */
const aboutLine = (record: SourceRecord): string | null => {
  const h = ours(record);
  const about = asString(h['about']);
  const what =
    asString(h['targetType']) === 'Deal'
      ? 'deal'
      : asString(h['targetType']) === 'SalesAccount'
        ? 'account'
        : null;
  return about && what ? `From the Freshsales ${what} “${about}”.` : null;
};

function appointmentEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const starts = asDate(p['from_date']) ?? record.sourceCreatedAt ?? new Date();
  let ends = asDate(p['end_date']);
  if (!ends || ends <= starts)
    ends = new Date(starts.getTime() + (p['is_allday'] === true ? 86_400_000 : 3_600_000));
  const past = ends.getTime() < Date.now();
  const notes = [
    asString(p['description']) ? htmlToText(asString(p['description'])!) : null,
    aboutLine(record),
  ]
    .filter(Boolean)
    .join('\n\n');
  return envelopeOf(
    record,
    context,
    'appointment',
    'appointments',
    {
      title: (asString(p['title']) ?? 'Appointment').slice(0, 200),
      startsAt: starts.toISOString(),
      endsAt: ends.toISOString(),
      // A visit whose time has passed happened, as far as anybody can tell: Freshsales deletes a cancelled one.
      status: past ? 'completed' : 'scheduled',
      notes: notes ? notes.slice(0, 5000) : null,
      where: asString(p['location'])?.slice(0, 500) ?? null,
    },
    leftovers(p, [
      'id',
      'title',
      'from_date',
      'end_date',
      'is_allday',
      'description',
      'location',
      'creater_id',
      'targetable_type',
      'targetable_id',
      'targetable',
      'appointment_attendees',
      'appointment_attendee_ids',
      'created_at',
      'updated_at',
    ]),
    [],
    [
      ref('calendars', 'calendar', APPOINTMENTS_CALENDAR_ID, 'calendar', true),
      ...onContact(record, false),
      ...ownerRef(p['creater_id']),
    ],
  );
}

function taskEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const s = asString(p['status'])?.toLowerCase();
  const done =
    p['status'] === 1 || p['status'] === true || s === '1' || s === 'completed' || s === 'true';
  const notes = [
    asString(p['description']) ? htmlToText(asString(p['description'])!) : null,
    aboutLine(record),
  ]
    .filter(Boolean)
    .join('\n\n');
  return envelopeOf(
    record,
    context,
    'task',
    'tasks',
    {
      title: (asString(p['title']) ?? 'Task').slice(0, 200),
      notes: notes ? notes.slice(0, 10_000) : null,
      dueAt: asDate(p['due_date'])?.toISOString() ?? null,
      // Freshsales keeps no time a task was finished; its last change stands in for it.
      doneAt: done ? (record.sourceUpdatedAt ?? new Date()).toISOString() : null,
    },
    leftovers(p, [
      'id',
      'title',
      'description',
      'due_date',
      'status',
      'owner_id',
      'targetable_type',
      'targetable_id',
      'targetable',
      'created_at',
      'updated_at',
    ]),
    [],
    [
      ...onContact(record, false),
      ...onRecord(ours(record)['targetType'], ours(record)['targetId']),
      ...ownerRef(p['owner_id']),
    ],
  );
}

function noteEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope | null {
  const p = record.payload;
  const raw = asString(p['description']);
  const body = raw ? htmlToText(raw).trim().slice(0, 10_000) : '';
  // A note with nothing in it has nothing to say.
  if (!body) return null;
  const contactId = record.parentObjectId ?? idOf(p['contact_id']);
  return envelopeOf(
    record,
    context,
    'note',
    'tasks',
    { body, occurredAt: (record.sourceCreatedAt ?? new Date()).toISOString() },
    leftovers(p, [
      'id',
      'description',
      'creater_id',
      'contact_id',
      'created_at',
      'updated_at',
      'targetable_id',
      'targetable_type',
    ]),
    [],
    [
      ...(contactId ? [ref('contacts', 'contact', contactId, 'contact', true)] : []),
      ...ownerRef(p['creater_id']),
    ],
  );
}
