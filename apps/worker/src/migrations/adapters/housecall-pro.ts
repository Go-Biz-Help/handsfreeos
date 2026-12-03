/**
 * Reading Housecall Pro.
 *
 * This is the only file in HandsFreeOS that knows what a Housecall Pro payload looks like. Everything past
 * `normalize` is the canonical shape, exactly as it is for GoHighLevel, and the import engine cannot tell the two
 * apart.
 *
 * **The door.** Housecall Pro offers a sign-in only to its official integration partners, so a business connects
 * with an **API key** it makes itself: My Apps → All Apps → API Key Management → Generate API Key. Two things
 * about that key are worth saying on the screen, because both stop people: only an admin can make one, and the
 * API exists only on Housecall Pro's MAX plan. The key reaches the company it was made in and every location
 * under it, and it never expires. It is sent as `Authorization: Token <key>` — "Token", not "Bearer", which is
 * what Housecall Pro's own docs warn about.
 *
 * **What comes across** (docs.housecallpro.com, the v1 public API, read 3 Dec 2026):
 *   - the team (`/employees`), tags (`/tags`) and the price book (`/api/price_book/services` and `/materials`);
 *   - customers (`/customers`) with every address they have, their numbers, tags and where they came from;
 *   - jobs (`/jobs`), each with its visits — the job's own schedule, or each appointment on it — on one calendar,
 *     because Housecall Pro has no calendars of its own;
 *   - estimates (`/estimates`), one here for each option over there, with the option's lines;
 *   - invoices (`/invoices`), with their lines, taxes, discounts and what was paid;
 *   - the notes on each customer and on each job, on the customer's timeline.
 *
 * Money is whole cents on both sides, so nothing here multiplies by a hundred. Times are UTC, and the schedule's
 * are written without a zone (`2023-03-23T15:30:00`), so `utc()` reads them as UTC rather than as the worker's own
 * clock.
 *
 * **Several locations.** A key made at a company with locations under it reaches all of them, and each is asked for
 * with an `X-Company-Id` header. So each location is its own sub-account here, and lands in the business someone
 * chooses for it, just as a GoHighLevel agency's sub-accounts do.
 *
 * **What is verified and what is not.** The endpoints, the fields and the header follow Housecall Pro's published
 * OpenAPI file. They have not been run against a live account from this repository, which needs one on the MAX
 * plan. So, as with GoHighLevel, nothing is assumed: the scan asks each list for its own total, a refusal is
 * reported as a refusal and not as an empty account, a page that ends where the last one did stops the batch
 * rather than counting the same records again, and whatever a mapper does not use is kept in
 * `extensions.housecall_pro` rather than dropped. Every call in this file is a GET.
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
  isSourceRateLimit,
  migrationCategory,
  releaseCapability,
  SourceRateLimitError,
} from '@hfos/core/server';

export const HCP_ADAPTER_VERSION = '1.0.0';
const SYSTEM = 'housecall_pro';
const API_BASE = 'https://api.housecallpro.com';

/** The most one page asks for. Housecall Pro documents no ceiling; a hundred is what its own tools use. */
const PAGE_SIZE = 100;

/** How many of one page's records are asked about at once, when the list leaves something off. */
const DETAIL_CONCURRENCY = 4;

/**
 * How many times one request is asked, in all, when Housecall Pro says to slow down for a few seconds. A longer
 * wait, or one more 429, goes back to the engine as a `SourceRateLimitError`, which puts the batch back in the
 * queue for as long as was asked: an adapter never sits on a long wait itself, because the loop running its batch
 * also sends a business's texts and emails.
 */
const RATE_LIMIT_TRIES = 3;

/** The longest wait sat out here, in place. Anything longer is the engine's to wait. */
const SHORT_WAIT_MS = 10_000;

/** How long the engine is asked to wait when Housecall Pro said to slow down without saying for how long. */
const DEFAULT_RATE_WAIT_MS = 60_000;

/** How many times a request that timed out, dropped, or met a busy server is asked, in all. */
const NETWORK_TRIES = 3;

/**
 * The one calendar a business's jobs land on. Housecall Pro schedules jobs, not calendars, so this is made up
 * here: one record, always the same id, so a second move from the same account finds it rather than making
 * another.
 */
export const HCP_JOBS_CALENDAR_ID = 'housecall-pro-jobs';
const HCP_JOBS_CALENDAR_NAME = 'Housecall Pro jobs';

/** Where the key is made, said the same way everywhere. */
export const HCP_KEY_STEPS =
  'In Housecall Pro, open My Apps → All Apps → API Key Management, click Generate API Key, choose Read-only, and copy the key.';

class HcpError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
    /** How long Housecall Pro asked us to wait, on a 429 that said. */
    readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = 'HcpError';
  }
}

// ---------- small readers ----------

const checksum = (v: unknown) =>
  createHash('sha256')
    .update(JSON.stringify(v ?? null))
    .digest('hex')
    .slice(0, 32);

const asString = (v: unknown): string | null =>
  typeof v === 'string' && v.trim() ? v.trim() : null;

const asRecord = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

const asList = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v)
    ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
    : [];

/**
 * A moment, read as UTC when it carries no zone. Housecall Pro writes `created_at` with one and a job's schedule
 * without (`2023-03-23T15:30:00`, "in UTC" says the spec), and `new Date()` would read the second as the worker's
 * local time.
 */
export function utc(v: unknown): Date | null {
  if (typeof v !== 'string' && typeof v !== 'number') return null;
  let s = String(v).trim();
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(s)) s += 'Z';
  const d = new Date(s);
  return Number.isFinite(d.getTime()) ? d : null;
}

/** Whole cents, never below nothing. Housecall Pro already counts in cents. */
const cents = (v: unknown): number => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0;
};

const sum = (items: readonly Record<string, unknown>[], key: string) =>
  items.reduce((t, it) => t + cents(it[key]), 0);

/** Two letters for a country, from however it was typed. Anything not recognised is left out, not guessed. */
export function countryCode(v: unknown): string | null {
  const s = asString(v);
  if (!s) return null;
  if (/^[A-Za-z]{2}$/.test(s)) return s.toUpperCase();
  const known: Record<string, string> = {
    usa: 'US',
    'united states': 'US',
    'united states of america': 'US',
    can: 'CA',
    canada: 'CA',
    mex: 'MX',
    mexico: 'MX',
    aus: 'AU',
    australia: 'AU',
    gbr: 'GB',
    'united kingdom': 'GB',
  };
  return known[s.toLowerCase()] ?? null;
}

/** An address as one line, for a visit's place and for the notes. */
export function addressLine(a: Record<string, unknown>): string | null {
  const street = [asString(a['street']), asString(a['street_line_2'])].filter(Boolean).join(', ');
  const cityState = [asString(a['city']), asString(a['state'])].filter(Boolean).join(', ');
  const tail = [cityState, asString(a['zip'])].filter(Boolean).join(' ');
  const line = [street, tail].filter(Boolean).join(', ');
  return line || null;
}

/** Fields a mapper has used; whatever is left over is kept rather than dropped. */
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

// ---------- the lists ----------

/** One list over there: where it is, where its records sit in the answer, and where its totals do. */
interface Walk {
  readonly path: string;
  readonly listKey: string;
  readonly idKey: string;
  readonly objectType: string;
  /** The price book's materials report their totals under other names than every other list. */
  readonly totalKey?: string;
  readonly pagesKey?: string;
  /** Whether it takes `sort_by=created_at&sort_direction=asc`, which keeps a page where it is while new ones arrive. */
  readonly sorted?: boolean;
}

const WALKS = {
  employees: {
    path: '/employees',
    listKey: 'employees',
    idKey: 'id',
    objectType: 'user',
    sorted: true,
  },
  tags: { path: '/tags', listKey: 'tags', idKey: 'id', objectType: 'tag', sorted: true },
  customers: {
    path: '/customers?expand[]=do_not_service',
    listKey: 'customers',
    idKey: 'id',
    objectType: 'contact',
    sorted: true,
  },
  services: {
    path: '/api/price_book/services',
    listKey: 'data',
    idKey: 'uuid',
    objectType: 'product',
  },
  materials: {
    path: '/api/price_book/materials',
    listKey: 'data',
    idKey: 'uuid',
    objectType: 'product',
    totalKey: 'total_count',
    pagesKey: 'total_pages_count',
  },
  jobs: { path: '/jobs', listKey: 'jobs', idKey: 'id', objectType: 'job', sorted: true },
  visits: {
    path: '/jobs?expand[]=appointments',
    listKey: 'jobs',
    idKey: 'id',
    objectType: 'job',
    sorted: true,
  },
  estimates: {
    path: '/estimates',
    listKey: 'estimates',
    idKey: 'id',
    objectType: 'estimate',
    sorted: true,
  },
  invoices: {
    path: '/invoices',
    listKey: 'invoices',
    idKey: 'id',
    objectType: 'invoice',
    sorted: true,
  },
} as const satisfies Record<string, Walk>;
type WalkName = keyof typeof WALKS;

/**
 * Which lists each category reads, in order, and how sure its count can be. A category that reads two lists (the
 * price book, notes) walks them one after the other, and the cursor says which it is on.
 */
const CATEGORIES: Readonly<
  Record<string, { readonly walks: readonly WalkName[]; readonly countQuality: CountQuality }>
> = {
  users: { walks: ['employees'], countQuality: 'complete' },
  tags: { walks: ['tags'], countQuality: 'complete' },
  contacts: { walks: ['customers'], countQuality: 'complete' },
  products: { walks: ['services', 'materials'], countQuality: 'complete' },
  calendars: { walks: [], countQuality: 'complete' },
  jobs: { walks: ['jobs'], countQuality: 'complete' },
  // One visit for each scheduled job, and one for each extra appointment on it: about the number of jobs.
  visits: { walks: ['visits'], countQuality: 'estimated' },
  // One estimate here for each option over there, so the number of estimates is a floor.
  estimates: { walks: ['estimates'], countQuality: 'estimated' },
  invoices: { walks: ['invoices'], countQuality: 'complete' },
  // Notes live on each customer and each job, so they are only known by reading them all.
  tasks: { walks: ['customers', 'jobs'], countQuality: 'not_enumerable' },
};

/** Said on the scan beside a category whose number needs a word of explanation. */
const SCAN_NOTES: Readonly<Record<string, string>> = {
  calendars: `Housecall Pro schedules jobs rather than calendars, so your jobs’ visits come across on one calendar called “${HCP_JOBS_CALENDAR_NAME}”.`,
  visits: 'One visit for each scheduled job, and one for each extra appointment on it.',
  estimates:
    'An estimate with several options comes across as one estimate for each option, so this may grow.',
  tasks:
    'Housecall Pro keeps notes on each customer and each job, so they are counted as they come across.',
};

/** Where a walk has got to: which list, which page, and how many records it has seen against the total. */
interface Cursor {
  walk?: number;
  page?: number;
  seen?: number;
  /** The id the last page ended on, so a page that ends on it again is caught rather than counted. */
  lastId?: string;
}

/** A page of one list, as Housecall Pro answered it. */
interface RawPage {
  readonly rows: Record<string, unknown>[];
  readonly done: boolean;
  readonly next: Cursor | null;
  readonly total?: number;
}

export interface HousecallProAdapterOptions {
  /** Waits between tries; the tests make it instant. */
  readonly sleep?: (ms: number) => Promise<void>;
}

export function createHousecallProAdapter(
  options: HousecallProAdapterOptions = {},
): CrmSourceAdapter {
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));

  /**
   * The header that says which location a request is for. The company the key was made in is asked for plainly;
   * a location under it is named, as Housecall Pro's multi-location guide says to.
   */
  const headersFor = (connection: SourceConnection, scope?: SourceScope) => {
    const headers: Record<string, string> = {
      authorization: `Token ${connection.accessToken}`,
      accept: 'application/json',
    };
    if (
      scope &&
      connection.externalAccountId &&
      scope.externalScopeId !== connection.externalAccountId
    )
      headers['x-company-id'] = scope.externalScopeId;
    return headers;
  };

  const callOnce = async <T>(headers: Record<string, string>, path: string): Promise<T> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30_000);
    try {
      const res = await fetch(`${API_BASE}${path}`, {
        method: 'GET',
        headers,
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
                  : 'http_error';
        const retryAfter = Number(res.headers.get('retry-after'));
        throw new HcpError(
          `Housecall Pro answered ${res.status}${body ? `: ${body.slice(0, 200)}` : ''}`,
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
   * One GET, waiting out a short rate limit and a dropped connection rather than failing on either. Every call
   * here is a read, so asking twice changes nothing over there.
   */
  const call = async <T>(headers: Record<string, string>, path: string): Promise<T> => {
    for (let attempt = 1; ; attempt++) {
      try {
        return await callOnce<T>(headers, path);
      } catch (e) {
        const err = e as HcpError;
        const dropped = !(e instanceof HcpError) || [502, 503, 504].includes(err.status);
        if (dropped && attempt < NETWORK_TRIES) {
          await sleep(2_000 * attempt);
          continue;
        }
        if (err.code !== 'rate_limited') throw e;
        const wait = err.retryAfterMs ?? 2_000 * attempt;
        if (attempt >= RATE_LIMIT_TRIES || wait > SHORT_WAIT_MS)
          throw new SourceRateLimitError(
            'Housecall Pro asked us to slow down. The move carries on by itself once it lets us.',
            err.retryAfterMs ?? DEFAULT_RATE_WAIT_MS,
          );
        await sleep(wait);
      }
    }
  };

  /** One page of one list. */
  const rawPage = async (
    headers: Record<string, string>,
    walk: Walk,
    cursor: Cursor,
    limit: number,
  ): Promise<RawPage> => {
    const page = cursor.page ?? 1;
    const join = walk.path.includes('?') ? '&' : '?';
    const sort = walk.sorted ? '&sort_by=created_at&sort_direction=asc' : '';
    const body = await call<Record<string, unknown>>(
      headers,
      `${walk.path}${join}page=${page}&page_size=${limit}${sort}`,
    );
    const rows = asList(body[walk.listKey]);
    const last = rows[rows.length - 1];
    const lastId = last ? asString(last[walk.idKey]) : null;
    /**
     * A page that ends where the last one ended is the last one again: the list ignored the page we asked for.
     * Reading on would count the same records forever, so the batch stops with this sentence on it.
     */
    if (lastId && cursor.lastId && lastId === cursor.lastId)
      throw new HcpError(
        `Housecall Pro handed back the same page of ${walk.objectType} records twice, so the rest can’t be read from here. This one is ours to fix.`,
        500,
        'paging_stuck',
      );
    const totalRaw = Number(body[walk.totalKey ?? 'total_items']);
    const pagesRaw = Number(body[walk.pagesKey ?? 'total_pages']);
    const total = Number.isFinite(totalRaw) && totalRaw >= 0 ? totalRaw : undefined;
    const pages = Number.isFinite(pagesRaw) && pagesRaw >= 0 ? pagesRaw : undefined;
    const seen = (cursor.seen ?? 0) + rows.length;
    // The answer's own page count decides when it has one, then its total, then a short page.
    const done =
      rows.length === 0 ||
      (pages !== undefined
        ? page >= pages
        : total !== undefined
          ? seen >= total
          : rows.length < limit);
    return {
      rows,
      done,
      total,
      next: done ? null : { page: page + 1, seen, lastId: lastId ?? undefined },
    };
  };

  /** How many records a list holds, by asking for one. */
  const countOf = async (headers: Record<string, string>, walk: Walk): Promise<number> => {
    const p = await rawPage(headers, walk, {}, 1);
    return p.total ?? p.rows.length;
  };

  /**
   * The customer on each invoice. An invoice names its job and not its customer, so each job on the page is asked
   * for once, a few at a time. A job that has gone leaves its invoices to be matched by nothing, and the importer
   * sets those aside with that reason.
   */
  const customersForInvoices = async (
    headers: Record<string, string>,
    invoices: readonly Record<string, unknown>[],
  ): Promise<Map<string, Record<string, unknown> | null>> => {
    const jobIds = [
      ...new Set(invoices.map((i) => asString(i['job_id'])).filter((x): x is string => !!x)),
    ];
    const found = new Map<string, Record<string, unknown> | null>();
    await inPool(jobIds, DETAIL_CONCURRENCY, async (id) => {
      try {
        found.set(
          id,
          await call<Record<string, unknown>>(headers, `/jobs/${encodeURIComponent(id)}`),
        );
      } catch (e) {
        if ((e as HcpError).code === 'not_found') found.set(id, null);
        else throw e;
      }
    });
    return found;
  };

  /** An option's lines. A refusal leaves the estimate with its total only, said in a warning, rather than failing the page. */
  const optionLines = async (
    headers: Record<string, string>,
    estimateId: string,
    optionId: string,
  ): Promise<Record<string, unknown>[] | null> => {
    const lines: Record<string, unknown>[] = [];
    try {
      for (let page = 1; page <= 20; page++) {
        const body = await call<Record<string, unknown>>(
          headers,
          `/estimates/${encodeURIComponent(estimateId)}/options/${encodeURIComponent(optionId)}/line_items?page=${page}&page_size=${PAGE_SIZE}`,
        );
        const rows = asList(body['line_items'] ?? body['data']);
        lines.push(...rows);
        const pages = Number(body['total_pages']);
        if (rows.length === 0 || !Number.isFinite(pages) || page >= pages) break;
      }
      return lines;
    } catch (e) {
      const code = (e as HcpError).code;
      if (code === 'not_found' || code === 'forbidden') return null;
      throw e;
    }
  };

  /** What one page of a list becomes: the records the engine stages, one or several per row. */
  const recordsOf = async (
    headers: Record<string, string>,
    category: string,
    walkName: WalkName,
    rows: readonly Record<string, unknown>[],
  ): Promise<SourceRecord[]> => {
    const out: SourceRecord[] = [];
    const base = (raw: Record<string, unknown>) => ({
      sourceCreatedAt: utc(raw['created_at']),
      sourceUpdatedAt: utc(raw['updated_at']),
    });

    // Notes: the customer's own notes box, and each note on a job.
    if (category === 'tasks') {
      for (const raw of rows) {
        const id = asString(raw['id']);
        if (!id) continue;
        if (walkName === 'customers') {
          const body = asString(raw['notes']);
          if (body)
            out.push({
              objectType: 'note',
              objectId: `customer:${id}`,
              parentObjectId: id,
              ...base(raw),
              payload: {
                content: body,
                __on: 'customer',
                __at: raw['updated_at'] ?? raw['created_at'],
              },
            });
          continue;
        }
        const customerId = asString(asRecord(raw['customer'])['id']);
        if (!customerId) continue;
        for (const note of asList(raw['notes'])) {
          const noteId = asString(note['id']);
          if (!noteId || !asString(note['content'])) continue;
          out.push({
            objectType: 'note',
            objectId: `job-note:${noteId}`,
            parentObjectId: customerId,
            ...base(raw),
            payload: {
              ...note,
              __on: 'job',
              __jobNumber: raw['invoice_number'] ?? null,
              __jobTitle: raw['description'] ?? null,
              __at:
                asRecord(raw['schedule'])['scheduled_start'] ??
                raw['created_at'] ??
                raw['updated_at'],
            },
          });
        }
      }
      return out;
    }

    // Visits: each appointment on a job, or the job's own schedule when it has none listed.
    if (category === 'visits') {
      for (const raw of rows) {
        const id = asString(raw['id']);
        if (!id) continue;
        const job = { ...raw };
        delete job['notes'];
        const schedule = asRecord(raw['schedule']);
        const appointments = asList(schedule['appointments'] ?? raw['appointments']);
        if (appointments.length > 0) {
          for (const a of appointments) {
            const aid = asString(a['id']);
            if (!aid) continue;
            out.push({
              objectType: 'visit',
              objectId: `appointment:${aid}`,
              parentObjectId: id,
              ...base(raw),
              payload: { ...a, __kind: 'appointment', __job: job },
            });
          }
          continue;
        }
        if (!utc(schedule['scheduled_start'])) continue;
        out.push({
          objectType: 'visit',
          objectId: `job:${id}`,
          parentObjectId: id,
          ...base(raw),
          payload: { ...schedule, __kind: 'schedule', __job: job },
        });
      }
      return out;
    }

    // Estimates: one here for each option over there, with its lines.
    if (category === 'estimates') {
      const options: {
        estimate: Record<string, unknown>;
        option: Record<string, unknown>;
        index: number;
        of: number;
      }[] = [];
      for (const raw of rows) {
        const each = asList(raw['options']);
        each.forEach((option, index) =>
          options.push({ estimate: raw, option, index, of: each.length }),
        );
      }
      const lines = await inPool(options, DETAIL_CONCURRENCY, ({ estimate, option }) => {
        const eid = asString(estimate['id']);
        const oid = asString(option['id']);
        return eid && oid ? optionLines(headers, eid, oid) : Promise.resolve(null);
      });
      options.forEach(({ estimate, option, index, of }, i) => {
        const oid = asString(option['id']);
        if (!oid) return;
        const parent = { ...estimate };
        delete parent['options'];
        out.push({
          objectType: 'estimate_option',
          objectId: oid,
          parentObjectId: asString(estimate['id']),
          sourceCreatedAt: utc(option['created_at'] ?? estimate['created_at']),
          sourceUpdatedAt: utc(option['updated_at'] ?? estimate['updated_at']),
          payload: { ...option, __estimate: parent, __index: index, __of: of, __lines: lines[i] },
        });
      });
      return out;
    }

    // Invoices, each with the customer its job was for.
    if (category === 'invoices') {
      const jobs = await customersForInvoices(headers, rows);
      for (const raw of rows) {
        const id = asString(raw['id']);
        if (!id) continue;
        const job = jobs.get(asString(raw['job_id']) ?? '') ?? null;
        out.push({
          objectType: 'invoice',
          objectId: id,
          sourceCreatedAt: utc(raw['created_at'] ?? raw['invoice_date']),
          sourceUpdatedAt: utc(raw['updated_at']),
          payload: {
            ...raw,
            __customer: job ? asRecord(job['customer']) : null,
            __job: job
              ? {
                  id: job['id'] ?? null,
                  invoice_number: job['invoice_number'] ?? null,
                  description: job['description'] ?? null,
                  address: job['address'] ?? null,
                }
              : null,
          },
        });
      }
      return out;
    }

    const walk = WALKS[walkName];
    for (const raw of rows) {
      const id = asString(raw[walk.idKey]);
      if (!id) continue;
      out.push({
        objectType: walk.objectType,
        objectId: id,
        ...base(raw),
        payload: walkName === 'materials' ? { ...raw, __kind: 'material' } : raw,
      });
    }
    return out;
  };

  const ceilingOf = (category: string): MigrationCapability =>
    releaseCapability(migrationCategory(category)?.release ?? 'next');

  /** What reading one category found: its number, how sure it is, and anything worth saying. */
  const probe = async (
    connection: SourceConnection,
    scope: SourceScope,
    category: string,
  ): Promise<InventoryResult> => {
    const plan = CATEGORIES[category]!;
    const capability = ceilingOf(category);
    const notes = SCAN_NOTES[category] ?? null;
    if (category === 'calendars')
      return { category, count: 1, countQuality: 'complete', capability, notes, findings: [] };
    const headers = headersFor(connection, scope);
    try {
      if (plan.countQuality === 'not_enumerable') {
        // Asked once, so a refusal is said now rather than half way through the move.
        await countOf(headers, WALKS[plan.walks[0]!]);
        return {
          category,
          count: 0,
          countQuality: 'not_enumerable',
          capability,
          notes,
          findings: [],
        };
      }
      let count = 0;
      for (const w of plan.walks) count += await countOf(headers, WALKS[w]);
      return { category, count, countQuality: plan.countQuality, capability, notes, findings: [] };
    } catch (e) {
      // Busy, not broken: the scan's batch goes back in the queue and counts this category when it may.
      if (isSourceRateLimit(e)) throw e;
      const err = e as HcpError;
      const label = migrationCategory(category)?.label.toLowerCase() ?? category;
      if (err.code === 'unauthorized' || err.code === 'forbidden') {
        const finding: SourceFinding = {
          code: 'access.scope_missing',
          capability: 'not_available',
          severity: 'action',
          summary: `Housecall Pro wouldn’t let this key read ${label}.`,
          whatImports: 'Nothing from this category.',
          whatChanges:
            'The count is unknown, not zero: we asked and were turned away, so we won’t pretend there’s nothing there.',
          recommendedAction: `Check the key was made by an admin, on the MAX plan. ${HCP_KEY_STEPS} Then connect it again from Migrations.`,
          detail: { status: err.status },
        };
        return {
          category,
          count: 0,
          countQuality: 'permission_limited',
          capability: 'not_available',
          notes: 'This key wasn’t allowed to read it.',
          findings: [finding],
        };
      }
      // 400 and 422 mean Housecall Pro understood the question and refused its shape: ours to fix.
      const ourFault = err.status === 400 || err.status === 422;
      return {
        category,
        count: 0,
        countQuality: 'unknown',
        capability,
        notes,
        findings: [
          {
            code: ourFault ? 'housecall_pro.request_refused' : 'housecall_pro.scan_failed',
            capability,
            severity: 'review',
            summary: ourFault
              ? `Housecall Pro refused the way we asked for ${label}.`
              : `We couldn’t count ${label} this time.`,
            whatChanges: ourFault
              ? 'The count is unknown, not zero. Nothing is wrong with your account: the question we asked was wrong.'
              : 'Scanning again usually settles it.',
            recommendedAction: ourFault
              ? 'Tell us — this one is ours to fix, and the scan is safe to leave as it is meanwhile.'
              : null,
            detail: { message: (e as Error).message.slice(0, 200), status: err.status ?? null },
          },
        ],
      };
    }
  };

  /** The categories this adapter reads that core's catalog knows today. Jobs and visits arrive with core's own. */
  const categories = () => Object.keys(CATEGORIES).filter((c) => migrationCategory(c));

  return {
    system: SYSTEM,
    adapterVersion: HCP_ADAPTER_VERSION,
    // An API key carries no scopes: it reaches everything its company has, or nothing.
    requestedScopes: [],

    authorizeUrl() {
      throw new HcpError(
        'Housecall Pro offers sign-in only to its own partners. Connect it with an API key instead.',
        400,
        'sign_in_unavailable',
      );
    },
    async exchangeCode() {
      throw new HcpError(
        'Housecall Pro offers sign-in only to its own partners. Connect it with an API key instead.',
        400,
        'sign_in_unavailable',
      );
    },

    /**
     * The key, proved before anything is stored: one read of the company it belongs to, which also says what the
     * business is called. Housecall Pro needs no account id beside the key, so whatever came with it is ignored.
     */
    async connectWithToken({ token }) {
      const secret = token.trim().replace(/^token\s+/i, '');
      if (!secret)
        throw new HcpError(
          `Paste the API key from Housecall Pro. ${HCP_KEY_STEPS}`,
          400,
          'token_missing',
        );
      if (/\s/.test(secret))
        throw new HcpError(
          'That looks like more than one value. Paste just the API key.',
          400,
          'token_malformed',
        );
      let company: Record<string, unknown>;
      try {
        company = await call<Record<string, unknown>>(
          { authorization: `Token ${secret}`, accept: 'application/json' },
          '/company',
        );
      } catch (e) {
        const err = e as HcpError;
        if (err.code === 'unauthorized')
          throw new HcpError(
            `Housecall Pro didn’t accept that API key. Copy it again: ${HCP_KEY_STEPS}`,
            401,
            'token_rejected',
          );
        if (err.code === 'forbidden')
          throw new HcpError(
            'Housecall Pro turned that key away. Its API works only on the MAX plan, and only an admin can make a key. Check both in Housecall Pro, then paste a new key.',
            403,
            'token_rejected',
          );
        if (isSourceRateLimit(e))
          throw new HcpError(
            'Housecall Pro asked us to slow down. Wait a minute, then paste the key again.',
            429,
            'rate_limited',
          );
        // Never Housecall Pro's own answer: it can echo what was sent, and that was a live key.
        throw new HcpError(
          'Housecall Pro didn’t answer properly just now. Wait a minute, then paste the key again.',
          502,
          'source_unavailable',
        );
      }
      const id = asString(company['id']);
      if (!id)
        throw new HcpError(
          'Housecall Pro answered without saying which company that key belongs to. Try again in a minute.',
          502,
          'company_missing',
        );
      return {
        id: '',
        system: SYSTEM,
        installKind: 'location',
        authKind: 'private_token',
        externalAccountId: id,
        displayName: asString(company['name']),
        scopes: [],
        accessToken: secret,
        refreshToken: null,
        expiresAt: null,
      } satisfies SourceConnection;
    },

    async refresh() {
      throw new HcpError(
        `A Housecall Pro API key doesn’t expire. If it has stopped working, make a new one and connect it again. ${HCP_KEY_STEPS}`,
        400,
        'reauth_required',
      );
    },

    /** The company the key was made in, and every location under it, each its own sub-account here. */
    async discoverScopes(connection) {
      const company = await call<Record<string, unknown>>(headersFor(connection), '/company');
      const main: SourceScope = {
        externalScopeId: asString(company['id']) ?? connection.externalAccountId ?? '',
        name: asString(company['name']) ?? connection.displayName ?? 'This business',
        timezone: asString(company['time_zone']),
        descriptor: { address: addressLine(asRecord(company['address'])) },
      };
      const scopes = [main];
      for (const loc of asList(company['locations'])) {
        const id = asString(loc['id']);
        if (!id || scopes.some((s) => s.externalScopeId === id)) continue;
        scopes.push({
          externalScopeId: id,
          name: asString(loc['name']) ?? 'Unnamed location',
          timezone: asString(loc['time_zone']),
          descriptor: { address: addressLine(asRecord(loc['address'])) },
        });
      }
      return scopes.filter((s) => s.externalScopeId);
    },

    async inspectCapabilities(connection, scope): Promise<CapabilityManifest> {
      const out: CategorySupport[] = [];
      for (const category of categories()) {
        const found = await probe(connection, scope, category);
        out.push({
          category,
          capability: found.capability,
          requiredScopes: [],
          missingScopes: [],
          countQuality: found.countQuality,
          incremental: false,
          webhooks: false,
          stableIds: true,
          timestamps: { created: true, updated: category !== 'invoices', deleted: false },
          limitations: found.notes ? [found.notes] : undefined,
        });
      }
      return {
        system: SYSTEM,
        adapterVersion: HCP_ADAPTER_VERSION,
        categories: out,
        // Housecall Pro publishes no number; kept gentle so a move never costs a business its own integrations.
        rateLimit: { requestsPerSecond: 4, burst: 20, dailyCap: null },
      };
    },

    async *scan(connection, scope) {
      for (const category of categories()) yield await probe(connection, scope, category);
    },

    async list(connection, scope, category, opts: ListOptions): Promise<SourcePage> {
      const plan = CATEGORIES[category];
      if (!plan) return { records: [], cursor: null, done: true };
      // The one calendar the jobs land on, made up here because Housecall Pro has none.
      if (category === 'calendars')
        return {
          records: [
            {
              objectType: 'calendar',
              objectId: HCP_JOBS_CALENDAR_ID,
              payload: { name: HCP_JOBS_CALENDAR_NAME },
            },
          ],
          cursor: null,
          done: true,
        };
      const headers = headersFor(connection, scope);
      const cursor = (opts.cursor ?? {}) as Cursor;
      const at = cursor.walk ?? 0;
      const walkName = plan.walks[at];
      if (!walkName) return { records: [], cursor: null, done: true };
      const limit = Math.max(1, Math.min(opts.limit ?? PAGE_SIZE, PAGE_SIZE));
      const page = await rawPage(headers, WALKS[walkName], cursor, limit);
      const records = await recordsOf(headers, category, walkName, page.rows);
      let highWaterAt: Date | null = null;
      for (const r of records)
        if (r.sourceUpdatedAt && (!highWaterAt || r.sourceUpdatedAt > highWaterAt))
          highWaterAt = r.sourceUpdatedAt;
      // The end of this list: on to the next one, if the category reads another.
      if (page.done) {
        const more = at + 1 < plan.walks.length;
        return { records, cursor: more ? { walk: at + 1 } : null, done: !more, highWaterAt };
      }
      return { records, cursor: { ...page.next, walk: at }, done: false, highWaterAt };
    },

    async getById(connection, scope, objectType, objectId) {
      if (objectType !== 'contact') return null;
      try {
        const raw = await call<Record<string, unknown>>(
          headersFor(connection, scope),
          `/customers/${encodeURIComponent(objectId)}?expand[]=do_not_service`,
        );
        return {
          objectType,
          objectId,
          sourceCreatedAt: utc(raw['created_at']),
          sourceUpdatedAt: utc(raw['updated_at']),
          payload: raw,
        };
      } catch (e) {
        if ((e as HcpError).code === 'not_found') return null;
        throw e;
      }
    },

    normalize(record, context) {
      switch (record.objectType) {
        case 'contact':
          return [contactEnvelope(record, context)];
        case 'user':
          return [userEnvelope(record, context)];
        case 'tag':
          return [tagEnvelope(record, context)];
        case 'product':
          return [productEnvelope(record, context)];
        case 'calendar':
          return [calendarEnvelope(record, context)];
        case 'job':
          return [jobEnvelope(record, context)];
        case 'visit':
          return visitEnvelope(record, context);
        case 'estimate_option':
          return [estimateEnvelope(record, context)];
        case 'invoice':
          return [invoiceEnvelope(record, context)];
        case 'note':
          return [noteEnvelope(record, context)];
        default:
          return [];
      }
    },
  };
}

// ---------- the mappers ----------
// Each takes Housecall Pro's payload and gives back HandsFreeOS's shape. Whatever they don't use goes into
// `extensions.housecall_pro`, because a field quietly dropped is a field nobody finds out about until they need it.

type Warning = { code: string; field?: string | null; message: string };
type Ref = CanonicalEnvelope['relationships'][number];

const envelopeOf = (
  record: SourceRecord,
  context: MappingContext,
  canonicalType: string,
  category: string,
  data: Record<string, unknown>,
  extensions: Record<string, unknown>,
  warnings: Warning[],
  relationships: Ref[] = [],
  objectId: string = record.objectId,
): CanonicalEnvelope => ({
  canonicalType,
  canonicalSchemaVersion: CANONICAL_SCHEMA_VERSION,
  category,
  source: {
    system: SYSTEM,
    adapterVersion: HCP_ADAPTER_VERSION,
    installationId: context.installationId,
    locationId: context.locationId,
    objectType: record.objectType,
    objectId,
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
  extensions: Object.keys(extensions).length ? { [SYSTEM]: extensions } : {},
  warnings,
});

const contactRef = (id: string | null, required: boolean): Ref[] =>
  id
    ? [{ category: 'contacts', objectType: 'contact', objectId: id, role: 'contact', required }]
    : [];

const ownerRef = (id: string | null): Ref[] =>
  id
    ? [{ category: 'users', objectType: 'user', objectId: id, role: 'owner', required: false }]
    : [];

/** The first person on a job, who it is theirs to do. */
const firstEmployee = (job: Record<string, unknown>): string | null =>
  asString(asList(job['assigned_employees'])[0]?.['id']);

const CONTACT_USED = [
  'id',
  'first_name',
  'last_name',
  'email',
  'mobile_number',
  'home_number',
  'work_number',
  'company',
  'addresses',
  'tags',
  'lead_source',
  'notes',
  'notifications_enabled',
  'do_not_service',
  'created_at',
  'updated_at',
  // The business itself, on every record: who the customer belongs to, not who they work for.
  'company_id',
  'company_name',
];

function contactEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const warnings: Warning[] = [];
  const email = asString(p['email']);
  // The mobile is the number a text reaches, so it is the main one when there is one.
  const numbers = (
    [
      ['mobile_number', 'Mobile'],
      ['home_number', 'Home'],
      ['work_number', 'Work'],
    ] as const
  )
    .map(([key, label]) => ({ value: asString(p[key]), label }))
    .filter((n): n is { value: string; label: 'Mobile' | 'Home' | 'Work' } => !!n.value);
  const phone = numbers[0]?.value ?? null;
  const endpoints = [
    ...(email ? [{ kind: 'email' as const, value: email, primary: true, label: null }] : []),
    ...numbers.map((n, i) => ({
      kind: 'phone' as const,
      value: n.value,
      primary: i === 0,
      label: n.label,
    })),
  ];

  // Every address they have. The first place the work happens is the one on the customer; the rest are kept on
  // the customer too, in the notes the importer writes from whatever has no field of its own, so none is lost.
  const addresses = asList(p['addresses']);
  const main = addresses.find((a) => asString(a['type']) === 'service') ?? addresses[0] ?? null;
  const extra: Record<string, unknown> = {};
  let n = 0;
  for (const a of addresses) {
    if (a === main) continue;
    const line = addressLine(a);
    if (!line) continue;
    n += 1;
    const kind = asString(a['type']) === 'billing' ? 'Billing address' : 'Another address';
    const key = extra[kind] === undefined ? kind : `${kind} (${n})`;
    extra[key] = line;
  }

  // Housecall Pro's own switch for its texts and emails about jobs. Off means this customer asked not to hear,
  // and texting is the one with the law behind it, so texts stay off here too. Email isn't put on the
  // do-not-email list for a switch that may only ever have meant "no reminders".
  const consent =
    p['notifications_enabled'] === false
      ? [{ channel: 'sms' as const, state: 'opted_out' as const }]
      : [];
  if (p['notifications_enabled'] === false)
    warnings.push({
      code: 'mapping.notifications_off',
      field: 'notifications_enabled',
      message:
        'Customers who had Housecall Pro’s notifications turned off come across marked as not wanting texts.',
    });

  const tags = (Array.isArray(p['tags']) ? p['tags'] : [])
    .map((t) => (typeof t === 'string' ? t.trim() : asString(asRecord(t)['name'])))
    .filter((t): t is string => !!t)
    .map((t) => t.slice(0, 60));
  if (p['do_not_service'] === true) tags.push('Do not service');

  const firstName = asString(p['first_name']);
  const lastName = asString(p['last_name']);
  const companyName = asString(p['company']);
  return envelopeOf(
    record,
    context,
    'contact',
    'contacts',
    {
      firstName: firstName?.slice(0, 120) ?? null,
      lastName: lastName?.slice(0, 120) ?? null,
      fullName: [firstName, lastName].filter(Boolean).join(' ').slice(0, 240) || null,
      companyName: companyName?.slice(0, 200) ?? null,
      email: email?.slice(0, 320) ?? null,
      phone: phone?.slice(0, 40) ?? null,
      endpoints,
      address: main
        ? {
            line1:
              [asString(main['street']), asString(main['street_line_2'])]
                .filter(Boolean)
                .join(', ')
                .slice(0, 200) || null,
            city: asString(main['city'])?.slice(0, 120) ?? null,
            state: asString(main['state'])?.slice(0, 120) ?? null,
            postalCode: asString(main['zip'])?.slice(0, 40) ?? null,
            country: countryCode(main['country']),
          }
        : null,
      source: asString(p['lead_source'])?.slice(0, 200) ?? null,
      tags: [...new Set(tags)],
      customFields: extra,
      consent,
    },
    leftovers(p, CONTACT_USED),
    warnings,
  );
}

function userEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const admin = asRecord(p['permissions'])['is_admin'] === true;
  return envelopeOf(
    record,
    context,
    'user_identity',
    'users',
    {
      firstName: asString(p['first_name'])?.slice(0, 120) ?? null,
      lastName: asString(p['last_name'])?.slice(0, 120) ?? null,
      email: asString(p['email'])?.slice(0, 320) ?? null,
      phone: asString(p['mobile_number'])?.slice(0, 40) ?? null,
      roleName: admin ? 'admin' : (asString(p['role'])?.slice(0, 120) ?? null),
      active: true,
    },
    leftovers(p, [
      'id',
      'first_name',
      'last_name',
      'email',
      'mobile_number',
      'role',
      'permissions',
      'company_id',
      'company_name',
      'created_at',
      'updated_at',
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
    leftovers(p, ['id', 'name', 'created_at', 'updated_at']),
    [],
  );
}

/** A service or a material from the price book, as something the business sells. */
function productEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const unit = asString(p['unit_of_measure']);
  return envelopeOf(
    record,
    context,
    'product',
    'products',
    {
      name: (asString(p['name']) ?? 'Unnamed item').slice(0, 200),
      description: asString(p['description'])?.slice(0, 2000) ?? null,
      unitPriceCents: cents(p['price']),
      unitLabel: (unit ?? 'each').slice(0, 40),
      taxable: p['taxable'] !== false,
      active: true,
    },
    leftovers(p, ['uuid', 'name', 'description', 'price', 'unit_of_measure', 'taxable', 'object']),
    [],
  );
}

function calendarEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  return envelopeOf(
    record,
    context,
    'calendar',
    'calendars',
    {
      name: HCP_JOBS_CALENDAR_NAME,
      description: 'Every job’s visits, brought across from Housecall Pro.',
      timezone: context.timezone,
      minutes: 60,
      active: true,
    },
    {},
    [],
  );
}

/** What Housecall Pro calls where a job stands, and what that is here. */
const JOB_STATUS: Readonly<Record<string, 'scheduled' | 'in_progress' | 'done' | 'cancelled'>> = {
  'needs scheduling': 'scheduled',
  unscheduled: 'scheduled',
  scheduled: 'scheduled',
  'in progress': 'in_progress',
  'complete rated': 'done',
  'complete unrated': 'done',
  complete: 'done',
  completed: 'done',
  'user canceled': 'cancelled',
  'pro canceled': 'cancelled',
  canceled: 'cancelled',
  cancelled: 'cancelled',
};

export const jobStatus = (raw: unknown) =>
  JOB_STATUS[(asString(raw) ?? '').toLowerCase().replace(/[_\s]+/g, ' ')] ?? 'scheduled';

/** What a job is for: what somebody wrote, or its type. The importer puts its number in front. */
const jobName = (job: Record<string, unknown>): string =>
  (
    asString(job['description']) ??
    asString(asRecord(asRecord(job['job_fields'])['job_type'])['name']) ??
    'Job'
  ).slice(0, 200);

/** A job as the office knows it, "#1042 Spring cleanup", for its visits on the calendar. */
const jobTitle = (job: Record<string, unknown>): string => {
  const name = jobName(job);
  const number = asString(job['invoice_number']);
  return (number && !name.includes(number) ? `#${number} ${name}` : name).slice(0, 200);
};

function jobEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const customerId = asString(asRecord(p['customer'])['id']);
  const status = jobStatus(p['work_status']);
  const closed =
    status === 'done'
      ? utc(asRecord(p['work_timestamps'])['completed_at'])
      : status === 'cancelled'
        ? (utc(p['canceled_at']) ?? utc(p['deleted_at']))
        : null;
  return envelopeOf(
    record,
    context,
    'job',
    'jobs',
    {
      title: jobName(p),
      status,
      number: asString(p['invoice_number'])?.slice(0, 40) ?? null,
      customerNote: null,
      // The notes written on a job come across one by one with Tasks and notes, on the customer's timeline.
      notes: null,
      closedAt: closed?.toISOString() ?? null,
    },
    leftovers(p, [
      'id',
      'description',
      'invoice_number',
      'work_status',
      'customer',
      'notes',
      'assigned_employees',
      'canceled_at',
      'deleted_at',
      'created_at',
      'updated_at',
      'company_id',
      'company_name',
    ]),
    [],
    [...contactRef(customerId, true), ...ownerRef(firstEmployee(p))],
  );
}

/**
 * A visit: one appointment on a job, or the job's own schedule when it lists none. It sits on the one calendar the
 * jobs land on, inside its job. A visit with no time is not a visit, so it is left out rather than invented.
 */
function visitEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope[] {
  const p = record.payload;
  const job = asRecord(p['__job']);
  const jobId = asString(job['id']) ?? record.parentObjectId ?? null;
  const warnings: Warning[] = [];
  let starts: Date | null;
  let ends: Date | null;
  let owner: string | null;
  if (p['__kind'] === 'appointment') {
    starts = utc(p['start_time']) ?? utc(p['start_date']);
    ends = utc(p['end_time']);
    owner = asString(
      (Array.isArray(p['dispatched_employees_ids']) ? p['dispatched_employees_ids'] : [])[0],
    );
  } else {
    // The `_local` times carry their offset, so they are the safer read; the plain ones are UTC with no zone.
    starts = utc(p['scheduled_start_local']) ?? utc(p['scheduled_start']);
    ends = utc(p['scheduled_end_local']) ?? utc(p['scheduled_end']);
    owner = null;
  }
  if (!starts) return [];
  if (!ends || ends.getTime() <= starts.getTime()) {
    ends = new Date(starts.getTime() + 60 * 60 * 1000);
    warnings.push({
      code: 'mapping.appointment_length_assumed',
      field: 'scheduled_end',
      message:
        'Housecall Pro didn’t say how long some visits were, so they come across as an hour and the original is kept.',
    });
  }
  const status = jobStatus(job['work_status']);
  const customerId = asString(asRecord(job['customer'])['id']);
  return [
    envelopeOf(
      record,
      context,
      'appointment',
      'visits',
      {
        title: jobTitle(job),
        startsAt: starts.toISOString(),
        endsAt: ends.toISOString(),
        status:
          status === 'done' ? 'completed' : status === 'cancelled' ? 'cancelled' : 'scheduled',
        notes: null,
        where: addressLine(asRecord(job['address']))?.slice(0, 500) ?? null,
      },
      leftovers(p, [
        'id',
        'start_time',
        'end_time',
        'start_date',
        'scheduled_start',
        'scheduled_end',
        'scheduled_start_local',
        'scheduled_end_local',
        'dispatched_employees_ids',
      ]),
      warnings,
      [
        {
          category: 'calendars',
          objectType: 'calendar',
          objectId: HCP_JOBS_CALENDAR_ID,
          role: 'calendar',
          required: true,
        },
        ...(jobId
          ? [{ category: 'jobs', objectType: 'job', objectId: jobId, role: 'job', required: true }]
          : []),
        ...contactRef(customerId, false),
        ...ownerRef(owner ?? firstEmployee(job)),
      ],
    ),
  ];
}

/** Where an option stands with the customer. */
export function estimateStatus(
  option: Record<string, unknown>,
  estimate: Record<string, unknown>,
): 'sent' | 'accepted' | 'declined' | 'expired' | 'void' {
  const approval = (asString(option['approval_status']) ?? '').toLowerCase();
  if (approval.includes('declin') || approval.includes('reject')) return 'declined';
  if (approval.includes('approv') || approval.includes('accept')) return 'accepted';
  if (approval.includes('expir')) return 'expired';
  const work = (asString(estimate['work_status']) ?? '').toLowerCase();
  if (work.includes('cancel')) return 'void';
  return 'sent';
}

/** A line read from Housecall Pro: dropped when it is really a discount, which is counted on its own. */
const isDiscount = (line: Record<string, unknown>) =>
  /discount/i.test(asString(line['kind']) ?? asString(line['type']) ?? '') ||
  Number(line['unit_price'] ?? 0) < 0 ||
  Number(line['amount'] ?? 0) < 0;

function estimateEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const estimate = asRecord(p['__estimate']);
  const customer = asRecord(estimate['customer']);
  const rawLines = Array.isArray(p['__lines']) ? asList(p['__lines']) : null;
  const warnings: Warning[] = [];
  const status = estimateStatus(p, estimate);
  const number = asString(estimate['estimate_number']);
  const of = Number(p['__of'] ?? 1) || 1;
  const index = Number(p['__index'] ?? 0) || 0;
  // One estimate for each option, so each needs its own number. Housecall Pro's own option number when it has one.
  const optionNumber = asString(p['option_number']);
  const ownNumber =
    of > 1
      ? optionNumber && optionNumber !== number
        ? optionNumber
        : number
          ? `${number}-${index + 1}`
          : null
      : number;
  if (of > 1)
    warnings.push({
      code: 'mapping.estimate_options_split',
      field: 'options',
      message:
        'Estimates with several options come across as one estimate for each option, numbered -1, -2 and so on.',
    });
  const lines = (rawLines ?? []).filter((l) => !isDiscount(l));
  const discount = (rawLines ?? [])
    .filter(isDiscount)
    .reduce(
      (t, l) => t + Math.abs(Math.round(Number(l['amount'] ?? l['unit_price'] ?? 0) || 0)),
      0,
    );
  if (rawLines === null)
    warnings.push({
      code: 'mapping.estimate_lines_unread',
      field: 'line_items',
      message:
        'The lines on some estimates couldn’t be read, so those come across with their total only.',
    });
  const total = cents(p['total_amount']);
  const subtotal = rawLines
    ? lines.reduce(
        (t, l) => t + Math.round(cents(l['unit_price']) * (Number(l['quantity'] ?? 1) || 1)),
        0,
      )
    : total;
  const answered = status === 'accepted' || status === 'declined';
  const name = asString(p['name']);
  return envelopeOf(
    record,
    context,
    'estimate',
    'estimates',
    {
      customerEmail: asString(customer['email'])?.slice(0, 320) ?? null,
      customerPhone: asString(customer['mobile_number'])?.slice(0, 40) ?? null,
      number: ownNumber?.slice(0, 40) ?? null,
      title: (name ?? (of > 1 ? `Option ${index + 1}` : null))?.slice(0, 200) ?? null,
      // What the business wrote to the customer on it. Its own notes stay in extensions: they were never theirs to read.
      notes: asString(p['message_from_pro'])?.slice(0, 5000) ?? null,
      status,
      currency: 'USD',
      subtotalCents: subtotal,
      discountCents: discount,
      taxCents: Math.max(0, total - Math.max(0, subtotal - discount)),
      totalCents: total,
      issuedAt:
        utc(estimate['created_at'])?.toISOString() ?? record.sourceCreatedAt?.toISOString() ?? null,
      answeredAt: answered
        ? (
            utc(p['approval_status_updated_at']) ??
            record.sourceUpdatedAt ??
            new Date()
          ).toISOString()
        : null,
      lines: lines.slice(0, 200).map((l) => ({
        name: (asString(l['name']) ?? 'Item').slice(0, 200),
        description: asString(l['description'])?.slice(0, 2000) ?? null,
        quantity: Math.min(1_000_000, Math.max(0.001, Number(l['quantity'] ?? 1) || 1)),
        unitLabel: (asString(l['unit_of_measure']) ?? 'each').slice(0, 40),
        unitPriceCents: cents(l['unit_price']),
        taxable: l['taxable'] !== false,
      })),
    },
    {
      ...leftovers(p, [
        'id',
        'name',
        'option_number',
        'total_amount',
        'approval_status',
        'approval_status_updated_at',
        'message_from_pro',
        'created_at',
        'updated_at',
      ]),
      estimate: leftovers(estimate, ['customer', 'company_id', 'company_name']),
    },
    warnings,
    contactRef(asString(customer['id']), true),
  );
}

/** What Housecall Pro calls where an invoice stands. */
export function invoiceStatus(
  p: Record<string, unknown>,
): 'draft' | 'sent' | 'partly_paid' | 'paid' | 'void' {
  const raw = (asString(p['status']) ?? '').toLowerCase();
  const total = cents(p['amount']);
  const due = cents(p['due_amount']);
  if (raw === 'voided' || raw === 'canceled' || raw === 'cancelled') return 'void';
  if (raw === 'paid') return due > 0 && due < total ? 'partly_paid' : 'paid';
  if (due < total && total > 0) return 'partly_paid';
  // An open invoice nobody sent is the job's bill-to-be, not money owed, so it isn't chased as though it were.
  if (raw === 'open' && !asString(p['sent_at'])) return 'draft';
  return 'sent';
}

function invoiceEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const customer = p['__customer'] ? asRecord(p['__customer']) : null;
  const job = p['__job'] ? asRecord(p['__job']) : null;
  const items = asList(p['items']);
  const payments = asList(p['payments']);
  const status = invoiceStatus(p);
  const total = cents(p['amount']);
  const paid = Math.min(total, Math.max(0, total - cents(p['due_amount'])));
  const lastPayment = payments
    .map((x) => utc(x['paid_at']))
    .filter((d): d is Date => !!d)
    .sort((a, b) => b.getTime() - a.getTime())[0];
  const warnings: Warning[] = [];
  if ((asString(p['status']) ?? '').toLowerCase() === 'uncollectible')
    warnings.push({
      code: 'mapping.invoice_uncollectible',
      field: 'status',
      message:
        'Invoices marked uncollectible in Housecall Pro come across as still owed; mark them off here if you’ve given up on them.',
    });
  return envelopeOf(
    record,
    context,
    'invoice',
    'invoices',
    {
      customerEmail: asString(customer?.['email'])?.slice(0, 320) ?? null,
      customerPhone: asString(customer?.['mobile_number'])?.slice(0, 40) ?? null,
      number: asString(p['invoice_number'])?.slice(0, 40) ?? null,
      title: asString(job?.['description'])?.slice(0, 200) ?? null,
      status,
      currency: 'USD',
      subtotalCents: cents(p['subtotal'] ?? p['amount']),
      discountCents: sum(asList(p['discounts']), 'amount'),
      taxCents: sum(asList(p['taxes']), 'amount'),
      totalCents: total,
      paidCents: paid,
      paidAt: (utc(p['paid_at']) ?? lastPayment)?.toISOString() ?? null,
      issuedAt:
        (utc(p['sent_at']) ?? utc(p['invoice_date']) ?? record.sourceCreatedAt)?.toISOString() ??
        null,
      dueOn: utc(p['due_at'])?.toISOString().slice(0, 10) ?? null,
      lines: items
        .filter((it) => !isDiscount(it))
        .slice(0, 200)
        .map((it) => ({
          name: (asString(it['name']) ?? 'Item').slice(0, 200),
          description: asString(it['description'])?.slice(0, 2000) ?? null,
          quantity: Math.min(
            1_000_000,
            Math.max(
              0.001,
              it['qty_in_hundredths'] != null ? Number(it['qty_in_hundredths']) / 100 : 1,
            ),
          ),
          unitLabel: 'each',
          unitPriceCents: cents(it['unit_price']),
          taxable: true,
        })),
    },
    leftovers(p, [
      'id',
      'invoice_number',
      'status',
      'amount',
      'subtotal',
      'due_amount',
      'discounts',
      'taxes',
      'items',
      'paid_at',
      'sent_at',
      'invoice_date',
      'due_at',
      'job_id',
      'created_at',
      'updated_at',
    ]),
    warnings,
    [
      ...contactRef(asString(customer?.['id']), true),
      ...(job && asString(job['id'])
        ? [
            {
              category: 'jobs',
              objectType: 'job',
              objectId: asString(job['id'])!,
              role: 'job',
              required: false,
            },
          ]
        : []),
    ],
  );
}

/** A note on a customer, or on one of their jobs, on the customer's timeline at the time it belongs to. */
function noteEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const content = asString(p['content']) ?? '';
  const number = asString(p['__jobNumber']);
  const title = asString(p['__jobTitle']);
  const on =
    p['__on'] === 'job'
      ? number
        ? `Job #${number}${title ? ` (${title})` : ''}: `
        : 'On a job: '
      : '';
  const at = utc(p['__at']) ?? record.sourceUpdatedAt ?? record.sourceCreatedAt ?? new Date();
  return envelopeOf(
    record,
    context,
    'note',
    'tasks',
    { body: `${on}${content}`.slice(0, 10_000) || '(empty note)', occurredAt: at.toISOString() },
    leftovers(p, ['id', 'content']),
    [],
    contactRef(record.parentObjectId ?? null, true),
  );
}
