/**
 * Reading Jobber.
 *
 * This is the only file in HandsFreeOS that knows what a Jobber record looks like. Everything past `normalize` is
 * the canonical shape (core's migrations/canonical.ts), and the import engine could not tell you which system it
 * came from.
 *
 * **How it signs in.** Jobber has one door: OAuth 2.0, the authorization code grant, at
 * `api.getjobber.com/api/oauth/authorize`, with PKCE when the engine hands us a challenge. What an app may read is
 * set on the app in Jobber's Developer Center, not asked for in the link, so a sign-in says nothing about what it
 * was granted: every category is asked, and a refusal is reported as a refusal rather than as an empty account. An
 * access token lasts an hour and is refreshed with the refresh token; Jobber turns a used refresh token off the
 * moment it hands out the next (refresh token rotation), so the engine refreshes one connection at a time
 * (engine/connection.ts) and always keeps the newest.
 *
 * **How it reads.** One GraphQL endpoint, pinned to a dated version (`X-JOBBER-GRAPHQL-VERSION`). Jobber charges
 * each query in points from a bucket of 10,000 per app and account that refills at 500 a second, so pages are
 * sized to cost a few thousand at most, the adapter waits when the bucket runs low, and a THROTTLED answer is
 * waited out and asked again. The bucket is this app's own: reading never eats into what the business's other
 * apps may spend.
 *
 * **Built to find out rather than to assume.** Jobber's schema moves with its versions, and one field it no longer
 * has fails the whole query. So before the first page the adapter asks Jobber which fields each type it reads
 * really has (introspection, once per adapter) and leaves out any it doesn't. A field it had to leave out is a
 * field whose data simply doesn't come, rather than a whole category failing on a name.
 *
 * **What it reads, and where each lands.**
 *   - Clients → customers (their emails, numbers, billing address and tags; other properties go in a note).
 *   - Team → team members, recognised by email.
 *   - Custom fields on clients → custom fields, with each client's values.
 *   - Products and services → products and prices.
 *   - Requests → leads, on a pipeline of Jobber's request stages; their assessments → appointments.
 *   - Quotes → estimates. Jobs → jobs. Visits → visits on those jobs. Invoices → invoices, paid as far as they were.
 *   - Notes on clients, requests, quotes, jobs and invoices → notes on the customer's timeline.
 *
 * Nothing here writes to Jobber. Every call is a read.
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

export const JOBBER_ADAPTER_VERSION = '1.0.0';

/** Jobber pins its API by date. The newest active version on 3 Dec 2026 (developer.getjobber.com/docs/changelog). */
export const JOBBER_API_VERSION = '2026-09-25';
const API_BASE = 'https://api.getjobber.com/api';
const GRAPHQL_URL = `${API_BASE}/graphql`;
const AUTHORIZE_URL = `${API_BASE}/oauth/authorize`;
const TOKEN_URL = `${API_BASE}/oauth/token`;

/** How many times a THROTTLED answer is waited out before the batch is left to the engine's own backoff. */
const THROTTLE_TRIES = 8;
/** How many times a dropped or busy request (timeout, 502, 503, 504) is asked again before the page fails. */
const NETWORK_TRIES = 3;
/** How many times a short 429 from Jobber's request limiter is waited out here. */
const RATE_LIMIT_TRIES = 3;
/**
 * The longest wait spent here. Anything longer goes back to the queue as a SourceRateLimitError, because the loop
 * running this batch also sends a business's texts and emails, and holding it for Jobber would hold those too.
 */
const SHORT_WAIT_MS = 10_000;
/** Below this many points left in the bucket, wait for it to refill a little before the next query. */
const BUCKET_FLOOR = 2_500;

export interface JobberConfig {
  readonly clientId: string;
  readonly clientSecret: string;
  /** Left empty, the adapter exists but refuses to sign in, and the screen says the app is not set up. */
  readonly configured: boolean;
}

export class JobberError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code:
      | 'not_configured'
      | 'exchange_failed'
      | 'reauth_required'
      | 'refresh_failed'
      | 'unauthorized'
      | 'disconnected'
      | 'forbidden'
      | 'throttled'
      | 'rate_limited'
      | 'http_error'
      | 'graphql'
      | 'same_page',
  ) {
    super(message);
    this.name = 'JobberError';
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * What a fallback must never swallow: a dead sign-in, which the screen has to ask about, and Jobber saying to wait,
 * which the engine turns into the batch going back in the queue.
 */
const mustPassOn = (e: unknown): boolean =>
  isSourceRateLimit(e) ||
  (e as JobberError).code === 'unauthorized' ||
  (e as JobberError).code === 'disconnected';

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
const asString = (v: unknown): string | null =>
  typeof v === 'string' && v.trim() ? v.trim() : null;
const asObject = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const nodesOf = (v: unknown): Record<string, unknown>[] => {
  const nodes = Array.isArray(v) ? v : asObject(v)['nodes'];
  return Array.isArray(nodes) ? (nodes as unknown[]).map(asObject) : [];
};
const idOf = (v: unknown): string | null => asString(asObject(v)['id']);
/** Jobber's money is dollars in a float. Here it is whole cents, never below nothing. */
const cents = (v: unknown): number => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.max(0, Math.round(n * 100)) : 0;
};
const isoOf = (v: unknown): string | null => asDate(v)?.toISOString() ?? null;
const dayOf = (v: unknown): string | null => isoOf(v)?.slice(0, 10) ?? null;

// ---------- reading the schema, so a field Jobber no longer has never fails a page ----------

/** One field of a selection: a scalar, an object with its own fields, or the fields only one type has. */
export type Field =
  | string
  | { readonly name: string; readonly args?: string; readonly sel: readonly Field[] }
  | { readonly on: string; readonly sel: readonly Field[] };

interface TypeInfo {
  readonly kind: string;
  /** Each field, and the named type it holds once its lists and non-nulls are taken off. */
  readonly fields: ReadonlyMap<string, string | null>;
  /** Each field's arguments, and the named type of each. */
  readonly args: ReadonlyMap<string, ReadonlyMap<string, string | null>>;
  readonly inputs: ReadonlySet<string>;
  readonly possible: ReadonlySet<string>;
}
/** What Jobber said about each type it was asked about. Null for a type it said doesn't exist. */
export type Schema = ReadonlyMap<string, TypeInfo | null>;

type IntroType = {
  name: string;
  kind: string;
  fields?: { name: string; type: IntroRef; args?: { name: string; type: IntroRef }[] }[] | null;
  inputFields?: { name: string }[] | null;
  possibleTypes?: { name: string }[] | null;
} | null;
type IntroRef = { kind: string; name: string | null; ofType?: IntroRef | null } | null;

const namedType = (t: IntroRef): string | null => {
  let at = t;
  for (let i = 0; at && i < 8; i++) {
    if (at.name) return at.name;
    at = at.ofType ?? null;
  }
  return null;
};

export function typeInfo(t: NonNullable<IntroType>): TypeInfo {
  const fields = new Map<string, string | null>();
  const args = new Map<string, Map<string, string | null>>();
  for (const f of t.fields ?? []) {
    fields.set(f.name, namedType(f.type));
    args.set(f.name, new Map((f.args ?? []).map((a) => [a.name, namedType(a.type)])));
  }
  return {
    kind: t.kind,
    fields,
    args,
    inputs: new Set((t.inputFields ?? []).map((f) => f.name)),
    possible: new Set((t.possibleTypes ?? []).map((p) => p.name)),
  };
}

/**
 * A selection as GraphQL, keeping only what the schema has. With no schema (Jobber would not say), everything is
 * asked for as written. Empty when nothing in it exists, which the caller treats as "leave this field out".
 */
export function render(type: string | null, sel: readonly Field[], schema: Schema | null): string {
  const info = type && schema ? schema.get(type) : undefined;
  const out: string[] = [];
  for (const f of sel) {
    if (typeof f === 'string') {
      if (f === '__typename' || !info || info.fields.has(f)) out.push(f);
      continue;
    }
    if ('on' in f) {
      const on = schema?.get(f.on);
      if (on === null) continue;
      if (info && f.on !== type && !info.possible.has(f.on)) continue;
      const inner = render(f.on, f.sel, schema);
      if (inner) out.push(`... on ${f.on} { ${inner} }`);
      continue;
    }
    if (info && !info.fields.has(f.name)) continue;
    const inner = render(info ? (info.fields.get(f.name) ?? null) : null, f.sel, schema);
    if (inner) out.push(`${f.name}${f.args ?? ''} { ${inner} }`);
  }
  return out.join(' ');
}

/** Every type a selection reaches that the schema hasn't been asked about yet. */
function typesToAsk(
  type: string | null,
  sel: readonly Field[],
  schema: Schema,
  out: Set<string>,
): void {
  if (!type) return;
  if (!schema.has(type)) {
    out.add(type);
    return;
  }
  const info = schema.get(type);
  if (!info) return;
  for (const f of sel) {
    if (typeof f === 'string') continue;
    if ('on' in f) typesToAsk(f.on, f.sel, schema, out);
    else if (info.fields.has(f.name))
      typesToAsk(info.fields.get(f.name) ?? null, f.sel, schema, out);
  }
}

const TYPE_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const INTRO_REF =
  'kind name ofType { kind name ofType { kind name ofType { kind name ofType { kind name } } } }';
const introQuery = (names: readonly string[]) =>
  `query { ${names
    .filter((n) => TYPE_NAME.test(n))
    .map(
      (n, i) =>
        `t${i}: __type(name: "${n}") { name kind fields(includeDeprecated: true) { name type { ${INTRO_REF} } args { name type { ${INTRO_REF} } } } inputFields { name } possibleTypes { name } }`,
    )
    .join(' ')} }`;

// ---------- what each category reads ----------

const ADDRESS: readonly Field[] = [
  'street1',
  'street2',
  'city',
  'province',
  'postalCode',
  'country',
];
const PAGE_INFO: Field = { name: 'pageInfo', sel: ['hasNextPage', 'endCursor'] };
const USER_REF: Field = { name: 'createdBy', sel: [{ on: 'User', sel: ['id'] }, 'id'] };
/** The value a custom field holds, whichever kind it is. Each kind names its value differently. */
const CUSTOM_VALUES: Field = {
  name: 'customFields',
  sel: [
    '__typename',
    ...[
      ['CustomFieldText', ['valueText']],
      ['CustomFieldNumeric', ['valueNumeric', 'unit']],
      ['CustomFieldTrueFalse', ['valueTrueFalse']],
      ['CustomFieldDropdown', ['valueDropdown']],
      ['CustomFieldLink', [{ name: 'valueLink', sel: ['text', 'url'] }, 'valueText', 'valueUrl']],
      ['CustomFieldArea', [{ name: 'valueArea', sel: ['length', 'width'] }, 'unit']],
    ].map(([on, value]) => ({
      on: on as string,
      sel: [
        'label',
        ...(value as Field[]),
        {
          name: 'customFieldConfiguration',
          sel: [{ on: 'CustomFieldConfigurationInterface', sel: ['id', 'name'] }, 'id', 'name'],
        },
      ] as Field[],
    })),
  ],
};
const LINE_ITEMS: Field = {
  name: 'lineItems',
  args: '(first: 50)',
  sel: [
    {
      name: 'nodes',
      sel: [
        'name',
        'description',
        'quantity',
        'unitPrice',
        'totalPrice',
        'taxable',
        'textOnly',
        { name: 'linkedProductOrService', sel: ['id'] },
      ],
    },
  ],
};
const CLIENT_REF: Field = {
  name: 'client',
  sel: [
    'id',
    { name: 'emails', sel: ['address', 'primary'] },
    { name: 'phones', sel: ['number', 'primary'] },
  ],
};
const PROPERTY_REF: Field = { name: 'property', sel: ['id', { name: 'address', sel: ADDRESS }] };
const NOTE: readonly Field[] = [
  '__typename',
  ...['ClientNote', 'JobNote', 'QuoteNote', 'RequestNote', 'InvoiceNote'].map((on) => ({
    on,
    sel: ['id', 'message', 'createdAt', USER_REF] as Field[],
  })),
];

/** One category's list: the root field, how much of it a page takes, and what each record carries. */
interface Listing {
  readonly root: string;
  readonly objectType: string;
  readonly pageSize: number;
  readonly node: readonly Field[];
  /** A filter, when the schema has it: the argument text, and the input field it needs. */
  readonly filter?: { readonly text: string; readonly needs: string };
}

const LISTINGS: Readonly<Record<string, Listing>> = {
  users: {
    root: 'users',
    objectType: 'user',
    pageSize: 50,
    node: [
      'id',
      { name: 'name', sel: ['first', 'last', 'full'] },
      { name: 'email', sel: ['raw'] },
      { name: 'phone', sel: ['raw', 'friendly'] },
      'isAccountOwner',
      'isAccountAdmin',
      'status',
      'createdAt',
    ],
  },
  custom_fields: {
    root: 'customFieldConfigurations',
    objectType: 'custom_field',
    pageSize: 100,
    node: [
      '__typename',
      ...[
        'CustomFieldConfigurationText',
        'CustomFieldConfigurationNumeric',
        'CustomFieldConfigurationTrueFalse',
        'CustomFieldConfigurationDropdown',
        'CustomFieldConfigurationLink',
        'CustomFieldConfigurationArea',
      ].map((on) => ({
        on,
        sel: [
          'id',
          'name',
          'appliesTo',
          'valueType',
          'sortOrder',
          'createdAt',
          'updatedAt',
          ...(on.endsWith('Dropdown') ? ['dropdownOptions'] : []),
        ] as Field[],
      })),
    ],
  },
  contacts: {
    root: 'clients',
    objectType: 'client',
    pageSize: 25,
    node: [
      'id',
      'firstName',
      'lastName',
      'companyName',
      'isCompany',
      'isLead',
      'isArchived',
      'title',
      'createdAt',
      'updatedAt',
      { name: 'emails', sel: ['address', 'primary', 'description'] },
      { name: 'phones', sel: ['number', 'primary', 'description', 'smsAllowed'] },
      { name: 'billingAddress', sel: ADDRESS },
      { name: 'tags', args: '(first: 25)', sel: [{ name: 'nodes', sel: ['label'] }] },
      {
        name: 'clientProperties',
        args: '(first: 10)',
        sel: [{ name: 'nodes', sel: ['id', { name: 'address', sel: ADDRESS }] }],
      },
      CUSTOM_VALUES,
    ],
  },
  products: {
    root: 'productOrServices',
    objectType: 'product',
    pageSize: 100,
    node: ['id', 'name', 'description', 'defaultUnitCost', 'category', 'taxable', 'visible'],
  },
  opportunities: {
    root: 'requests',
    objectType: 'request',
    pageSize: 50,
    node: [
      'id',
      'title',
      'requestStatus',
      'source',
      'createdAt',
      'updatedAt',
      'contactName',
      'companyName',
      'email',
      'phone',
      { name: 'client', sel: ['id'] },
      PROPERTY_REF,
    ],
  },
  appointments: {
    root: 'requests',
    objectType: 'request',
    pageSize: 50,
    node: [
      'id',
      'title',
      { name: 'client', sel: ['id'] },
      PROPERTY_REF,
      {
        name: 'assessment',
        sel: [
          'id',
          'title',
          'startAt',
          'endAt',
          'allDay',
          'isComplete',
          'instructions',
          { name: 'assignedUsers', args: '(first: 5)', sel: [{ name: 'nodes', sel: ['id'] }] },
        ],
      },
    ],
  },
  estimates: {
    root: 'quotes',
    objectType: 'quote',
    pageSize: 20,
    node: [
      'id',
      'quoteNumber',
      'title',
      'quoteStatus',
      'message',
      'createdAt',
      'updatedAt',
      'sentAt',
      'transitionedAt',
      CLIENT_REF,
      PROPERTY_REF,
      {
        name: 'amounts',
        sel: ['subtotal', 'discountAmount', 'taxAmount', 'total', 'depositAmount'],
      },
      LINE_ITEMS,
      { name: 'jobs', args: '(first: 1)', sel: [{ name: 'nodes', sel: ['id'] }] },
    ],
  },
  jobs: {
    root: 'jobs',
    objectType: 'job',
    pageSize: 25,
    node: [
      'id',
      'jobNumber',
      'title',
      'jobStatus',
      'jobType',
      'instructions',
      'startAt',
      'endAt',
      'completedAt',
      'createdAt',
      'updatedAt',
      'total',
      { name: 'client', sel: ['id'] },
      PROPERTY_REF,
      CUSTOM_VALUES,
    ],
  },
  visits: {
    root: 'visits',
    objectType: 'visit',
    pageSize: 50,
    node: [
      'id',
      'title',
      'startAt',
      'endAt',
      'allDay',
      'completedAt',
      'createdAt',
      'visitStatus',
      'instructions',
      { name: 'job', sel: ['id', 'jobNumber', 'title'] },
      { name: 'client', sel: ['id'] },
      PROPERTY_REF,
      { name: 'assignedUsers', args: '(first: 5)', sel: [{ name: 'nodes', sel: ['id'] }] },
    ],
    // A visit nobody has booked yet has no time to put it at. Asked for by both the count and the list, so the
    // two agree: the unbooked ones are on their job's notes, not in the diary.
    filter: { text: '(filter: { startAt: { after: "1990-01-01T00:00:00Z" } })', needs: 'startAt' },
  },
  invoices: {
    root: 'invoices',
    objectType: 'invoice',
    pageSize: 20,
    node: [
      'id',
      'invoiceNumber',
      'subject',
      'invoiceStatus',
      'message',
      'issuedDate',
      'dueDate',
      'receivedDate',
      'createdAt',
      'updatedAt',
      CLIENT_REF,
      {
        name: 'amounts',
        sel: [
          'subtotal',
          'discountAmount',
          'taxAmount',
          'total',
          'paymentsTotal',
          'invoiceBalance',
          'tipsTotal',
        ],
      },
      LINE_ITEMS,
      { name: 'jobs', args: '(first: 5)', sel: [{ name: 'nodes', sel: ['id', 'jobNumber'] }] },
    ],
  },
};

/**
 * Notes live on the thing they were written on, so they are read parent by parent: every client's, then every
 * request's, quote's, job's and invoice's. Each walk is a stage of one cursor.
 */
const NOTE_PARENTS: readonly {
  readonly root: string;
  readonly kind: string;
  readonly label: (p: Record<string, unknown>) => string | null;
  readonly sel: readonly Field[];
}[] = [
  { root: 'clients', kind: 'client', label: () => null, sel: ['id'] },
  {
    root: 'requests',
    kind: 'request',
    label: (p) => `Request${asString(p['title']) ? ` “${asString(p['title'])}”` : ''}`,
    sel: ['id', 'title', { name: 'client', sel: ['id'] }],
  },
  {
    root: 'quotes',
    kind: 'quote',
    label: (p) => `Quote #${asString(String(p['quoteNumber'] ?? '')) ?? '?'}`,
    sel: ['id', 'quoteNumber', { name: 'client', sel: ['id'] }],
  },
  {
    root: 'jobs',
    kind: 'job',
    label: (p) =>
      `Job #${p['jobNumber'] ?? '?'}${asString(p['title']) ? ` ${asString(p['title'])}` : ''}`,
    sel: ['id', 'jobNumber', 'title', { name: 'client', sel: ['id'] }],
  },
  {
    root: 'invoices',
    kind: 'invoice',
    label: (p) => `Invoice #${asString(String(p['invoiceNumber'] ?? '')) ?? '?'}`,
    sel: ['id', 'invoiceNumber', { name: 'client', sel: ['id'] }],
  },
];
const NOTE_PARENTS_PER_PAGE = 20;
const NOTES_PER_PARENT = 20;

/** The pipeline Jobber's requests stand in, and its stages: Jobber has the stages, not the board. */
export const REQUEST_PIPELINE_ID = 'jobber-requests';
const REQUEST_STAGES: readonly {
  readonly id: string;
  readonly name: string;
  readonly kind: 'open' | 'won' | 'lost';
  readonly statuses: readonly string[];
}[] = [
  { id: 'new', name: 'New', kind: 'open', statuses: ['new'] },
  { id: 'needs_approval', name: 'Needs approval', kind: 'open', statuses: ['needs_approval'] },
  {
    id: 'assessment',
    name: 'Assessment booked',
    kind: 'open',
    statuses: ['upcoming', 'today', 'overdue', 'unscheduled'],
  },
  { id: 'assessed', name: 'Assessment done', kind: 'open', statuses: ['assessment_completed'] },
  { id: 'converted', name: 'Became work', kind: 'won', statuses: ['converted', 'completed'] },
  { id: 'archived', name: 'Archived', kind: 'lost', statuses: ['archived'] },
];
/** The diary every visit and assessment lands in. Jobber keeps one schedule, not calendars. */
export const VISITS_CALENDAR_ID = 'jobber-schedule';

/** The categories this adapter reads, in the order the scan shows them. */
const CATEGORIES = [
  'users',
  'custom_fields',
  'contacts',
  'products',
  'pipelines',
  'opportunities',
  'calendars',
  'appointments',
  'estimates',
  'jobs',
  'visits',
  'invoices',
  'tasks',
] as const;

/**
 * Counts Jobber can't give for the account as a whole, and why. Said on the screen in place of a number.
 */
const CANNOT_COUNT: Readonly<Record<string, string>> = {
  appointments:
    'Jobber keeps each assessment on its request, so the number arrives as the requests are read.',
  tasks:
    'Jobber keeps notes on each client, request, quote, job and invoice, so the number arrives as those are read.',
};

/** What came of asking for one category's count. */
interface Probe {
  readonly count: number;
  readonly quality: CountQuality;
  readonly refused: boolean;
}

export function createJobberAdapter(config: JobberConfig): CrmSourceAdapter {
  /**
   * One GraphQL request, waiting out Jobber's limits rather than failing on them.
   *
   * A THROTTLED answer says how many points the query wanted and how many are left, so the wait is exactly as
   * long as the bucket takes to refill that far. A dropped connection or a busy answer is asked again a couple of
   * times: every call here is a read, so asking twice changes nothing over there.
   */
  const post = async <T>(
    token: string,
    query: string,
    variables: Record<string, unknown> = {},
  ): Promise<T> => {
    let throttled = 0;
    let limited = 0;
    for (let attempt = 1; ; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 60_000);
      let res: Response;
      try {
        res = await fetch(GRAPHQL_URL, {
          method: 'POST',
          headers: {
            authorization: `Bearer ${token}`,
            'X-JOBBER-GRAPHQL-VERSION': JOBBER_API_VERSION,
            'content-type': 'application/json',
            accept: 'application/json',
          },
          body: JSON.stringify({ query, variables }),
          signal: controller.signal,
        });
      } catch (e) {
        clearTimeout(timer);
        if (attempt < NETWORK_TRIES) {
          await sleep(2_000 * attempt);
          continue;
        }
        throw new JobberError(`Jobber didn’t answer (${(e as Error).message}).`, 0, 'http_error');
      }
      clearTimeout(timer);
      if (res.status === 429) {
        // Jobber's request limit: 2,500 in five minutes for this app and account.
        const after = Number(res.headers.get('retry-after'));
        const waitMs = Number.isFinite(after) && after > 0 ? after * 1000 : 5_000 * (limited + 1);
        if (waitMs <= SHORT_WAIT_MS && limited < RATE_LIMIT_TRIES) {
          limited += 1;
          await sleep(waitMs);
          continue;
        }
        throw new SourceRateLimitError('Jobber asked us to slow down.', Math.max(waitMs, 60_000));
      }
      if ([502, 503, 504].includes(res.status) && attempt < NETWORK_TRIES) {
        await sleep(2_000 * attempt);
        continue;
      }
      const text = await res.text();
      let body: {
        data?: T;
        errors?: { message?: string; extensions?: { code?: string } }[];
        extensions?: {
          cost?: {
            requestedQueryCost?: number;
            throttleStatus?: { currentlyAvailable?: number; restoreRate?: number };
          };
        };
        message?: string;
      } = {};
      try {
        body = text ? JSON.parse(text) : {};
      } catch {
        body = { message: text.slice(0, 200) };
      }
      if (res.status === 401) {
        const said = asString(body.message) ?? body.errors?.[0]?.message ?? '';
        throw new JobberError(
          /disconnected/i.test(said)
            ? 'The business disconnected HandsFreeOS from Jobber.'
            : 'Jobber didn’t accept the sign-in.',
          401,
          /disconnected/i.test(said) ? 'disconnected' : 'unauthorized',
        );
      }
      if (!res.ok)
        throw new JobberError(`Jobber answered ${res.status}.`, res.status, 'http_error');

      const cost = body.extensions?.cost;
      const left = cost?.throttleStatus?.currentlyAvailable;
      const rate = cost?.throttleStatus?.restoreRate || 500;
      if (body.errors?.some((e) => e.extensions?.code === 'THROTTLED')) {
        throttled += 1;
        const want = cost?.requestedQueryCost ?? BUCKET_FLOOR;
        const waitMs = (Math.max(0, want - (left ?? 0)) / rate) * 1000 + 1_000;
        if (waitMs > SHORT_WAIT_MS || throttled > THROTTLE_TRIES)
          throw new SourceRateLimitError(
            'Jobber’s points for this account are used up for now.',
            waitMs,
          );
        await sleep(waitMs);
        continue;
      }
      if (body.errors?.length) {
        const message = body.errors
          .map((e) => e.message ?? '')
          .filter(Boolean)
          .join('; ')
          .slice(0, 300);
        // "User has disconnected this app from their account. Please delete this token."
        if (/disconnected this app/i.test(message))
          throw new JobberError(
            'The business disconnected HandsFreeOS from Jobber.',
            401,
            'disconnected',
          );
        const refused =
          /access|permission|scope|not authori[sz]ed|unauthori[sz]ed|forbidden/i.test(message) ||
          body.errors.some((e) => /ACCESS|FORBIDDEN|UNAUTHORI/i.test(e.extensions?.code ?? ''));
        throw new JobberError(
          refused
            ? `Jobber wouldn’t let us read this: ${message}`
            : `Jobber refused the question: ${message}`,
          refused ? 403 : 400,
          refused ? 'forbidden' : 'graphql',
        );
      }
      // Leave room in the bucket: the next page waits for it to refill rather than being refused.
      if (typeof left === 'number' && left < BUCKET_FLOOR)
        await sleep(Math.min(10_000, ((BUCKET_FLOOR - left) / rate) * 1000));
      return (body.data ?? {}) as T;
    }
  };

  // ---------- the schema, asked for once ----------

  let schemaAsked: Promise<Schema | null> | null = null;
  /** Every selection this adapter makes, so the schema is asked about all of it at once. */
  const everything = (): { type: string; sel: readonly Field[] }[] => [
    {
      type: 'Query',
      sel: [
        ...Object.values(LISTINGS).map((l) => ({
          name: l.root,
          sel: [{ name: 'nodes', sel: l.node }, PAGE_INFO, 'totalCount'] as Field[],
        })),
        ...NOTE_PARENTS.map((p) => ({
          name: p.root,
          sel: [
            {
              name: 'nodes',
              sel: [...p.sel, { name: 'notes', sel: [{ name: 'nodes', sel: NOTE }, PAGE_INFO] }],
            },
            PAGE_INFO,
          ] as Field[],
        })),
        { name: 'account', sel: ['id', 'name'] },
      ],
    },
  ];
  const schemaFor = (token: string): Promise<Schema | null> => {
    schemaAsked ??= (async () => {
      const schema = new Map<string, TypeInfo | null>();
      try {
        for (let round = 0; round < 8; round++) {
          const ask = new Set<string>();
          for (const { type, sel } of everything()) typesToAsk(type, sel, schema, ask);
          // The filters' own input types, so a filter is only sent where it exists.
          for (const l of Object.values(LISTINGS)) {
            if (!l.filter) continue;
            const query = schema.get('Query');
            const filterType = query?.args.get(l.root)?.get('filter');
            if (filterType && !schema.has(filterType)) ask.add(filterType);
          }
          if (ask.size === 0) break;
          const names = [...ask].slice(0, 25);
          const data = await post<Record<string, IntroType>>(token, introQuery(names));
          names.forEach((n, i) => {
            const t = data[`t${i}`];
            schema.set(n, t ? typeInfo(t) : null);
          });
        }
        return schema.get('Query') ? schema : null;
      } catch (e) {
        // Jobber wouldn't say. Everything is asked for as written, and a page that fails says why.
        schemaAsked = null;
        if (mustPassOn(e)) throw e;
        return null;
      }
    })();
    return schemaAsked;
  };

  const filterFor = (schema: Schema | null, l: Listing): string => {
    if (!l.filter) return '';
    if (!schema) return l.filter.text;
    const filterType = schema.get('Query')?.args.get(l.root)?.get('filter');
    const info = filterType ? schema.get(filterType) : null;
    return info?.inputs.has(l.filter.needs) ? l.filter.text : '';
  };

  /** A page of one root list. */
  const listPage = async (
    token: string,
    l: Listing,
    options: ListOptions,
  ): Promise<{ nodes: Record<string, unknown>[]; next: string | null; total: number | null }> => {
    const schema = await schemaFor(token);
    const connection = schema?.get('Query')?.fields.get(l.root) ?? null;
    const node = render(
      connection && schema ? (schema.get(connection)?.fields.get('nodes') ?? null) : null,
      l.node,
      schema,
    );
    const after = asString(options.cursor?.['after']);
    const first = Math.max(1, Math.min(l.pageSize, options.limit ?? l.pageSize));
    const filter = filterFor(schema, l);
    const args = filter
      ? `${filter.slice(0, -1)}, first: $first, after: $after)`
      : '(first: $first, after: $after)';
    const data = await post<Record<string, unknown>>(
      token,
      `query Page($first: Int!, $after: String) { ${l.root}${args} { nodes { ${node || 'id'} } pageInfo { hasNextPage endCursor } } }`,
      { first, after },
    );
    const conn = asObject(data[l.root]);
    const info = asObject(conn['pageInfo']);
    const end = asString(info['endCursor']);
    if (info['hasNextPage'] === true && end && end === after)
      throw new JobberError(
        `Jobber handed back the same page of ${l.root} twice.`,
        500,
        'same_page',
      );
    return {
      nodes: nodesOf(conn),
      next: info['hasNextPage'] === true && end ? end : null,
      total: null,
    };
  };

  /** How many there are, from the list's own total, without reading any of them. */
  const probe = async (token: string, category: string): Promise<Probe> => {
    const l = LISTINGS[category];
    if (!l) return { count: 0, quality: 'unknown', refused: false };
    const schema = await schemaFor(token);
    const filter = filterFor(schema, l);
    const args = filter ? `${filter.slice(0, -1)}, first: 1)` : '(first: 1)';
    try {
      if (category === 'custom_fields') {
        // Only the fields on clients come across, so only those are counted.
        let after: string | null = null;
        let count = 0;
        for (let i = 0; i < 20; i++) {
          const page = await listPage(token, l, { cursor: after ? { after } : null });
          count += page.nodes.filter((n) => asString(n['appliesTo']) === 'ALL_CLIENTS').length;
          if (!page.next) break;
          after = page.next;
        }
        return { count, quality: 'complete', refused: false };
      }
      const data = await post<Record<string, unknown>>(
        token,
        `query Count { ${l.root}${args} { totalCount nodes { id } } }`,
      );
      const conn = asObject(data[l.root]);
      const total = conn['totalCount'];
      if (typeof total === 'number') return { count: total, quality: 'complete', refused: false };
      return {
        count: nodesOf(conn).length,
        quality: nodesOf(conn).length ? 'estimated' : 'complete',
        refused: false,
      };
    } catch (e) {
      if ((e as JobberError).code === 'forbidden')
        return { count: 0, quality: 'permission_limited', refused: true };
      throw e;
    }
  };

  /** Notes, parent by parent. The cursor says which kind of parent, and where in it. */
  const notePage = async (token: string, options: ListOptions): Promise<SourcePage> => {
    const schema = await schemaFor(token);
    let stage = Number(options.cursor?.['stage'] ?? 0);
    let after = asString(options.cursor?.['after']);
    for (; stage < NOTE_PARENTS.length; stage++, after = null) {
      const parent = NOTE_PARENTS[stage]!;
      const connection = schema?.get('Query')?.fields.get(parent.root) ?? null;
      const nodeType =
        connection && schema ? (schema.get(connection)?.fields.get('nodes') ?? null) : null;
      // Asked for only where this kind of record has notes at all.
      if (schema && nodeType && !schema.get(nodeType)?.fields.has('notes')) continue;
      const sel = render(
        nodeType,
        [
          ...parent.sel,
          {
            name: 'notes',
            args: `(first: ${NOTES_PER_PARENT})`,
            sel: [{ name: 'nodes', sel: NOTE }],
          },
        ],
        schema,
      );
      let data: Record<string, unknown>;
      try {
        data = await post<Record<string, unknown>>(
          token,
          `query Notes($first: Int!, $after: String) { ${parent.root}(first: $first, after: $after) { nodes { ${sel} } pageInfo { hasNextPage endCursor } } }`,
          { first: NOTE_PARENTS_PER_PAGE, after },
        );
      } catch (e) {
        // A kind of record this sign-in can't read has no notes we can read either: on to the next kind.
        if ((e as JobberError).code === 'forbidden') continue;
        throw e;
      }
      const conn = asObject(data[parent.root]);
      const records: SourceRecord[] = [];
      for (const p of nodesOf(conn)) {
        const clientId = parent.kind === 'client' ? idOf(p) : idOf(p['client']);
        const about = parent.label(p);
        for (const n of nodesOf(p['notes'])) {
          const id = asString(n['id']);
          if (!id || !asString(n['message'])) continue;
          records.push({
            objectType: 'note',
            objectId: id,
            parentObjectId: idOf(p),
            sourceCreatedAt: asDate(n['createdAt']),
            sourceUpdatedAt: asDate(n['createdAt']),
            payload: { ...n, __clientId: clientId, __about: about },
          });
        }
      }
      const info = asObject(conn['pageInfo']);
      const end = asString(info['endCursor']);
      if (info['hasNextPage'] === true && end && end !== after)
        return { records, cursor: { stage, after: end }, done: false };
      if (stage + 1 < NOTE_PARENTS.length)
        return { records, cursor: { stage: stage + 1, after: null }, done: false };
      return { records, cursor: null, done: true };
    }
    return { records: [], cursor: null, done: true };
  };

  const supportOf = (
    category: string,
    capability: MigrationCapability,
    countQuality: CountQuality,
  ): CategorySupport => ({
    category,
    capability,
    requiredScopes: [],
    missingScopes: [],
    countQuality,
    incremental: false,
    webhooks: false,
    stableIds: true,
    timestamps: { created: true, updated: true, deleted: false },
    mediaUrlTtlSeconds: null,
    limitations: CANNOT_COUNT[category] ? [CANNOT_COUNT[category]!] : undefined,
  });

  const exchange = async (body: Record<string, string>): Promise<Record<string, unknown>> => {
    const res = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        accept: 'application/json',
      },
      body: new URLSearchParams({
        client_id: config.clientId,
        client_secret: config.clientSecret,
        ...body,
      }).toString(),
    });
    const json = asObject(await res.json().catch(() => ({})));
    if (!res.ok || !asString(json['access_token'])) {
      const refresh = body['grant_type'] === 'refresh_token';
      throw new JobberError(
        refresh
          ? `Jobber would not refresh the sign-in (${res.status}).`
          : `Jobber refused the sign-in (${res.status}).`,
        res.status,
        refresh
          ? res.status === 400 || res.status === 401
            ? 'reauth_required'
            : 'refresh_failed'
          : 'exchange_failed',
      );
    }
    return json;
  };

  /** When the token stops working: Jobber says in seconds, and the token itself says in its `exp`. */
  const expiryOf = (json: Record<string, unknown>): Date | null => {
    const seconds = Number(json['expires_in']);
    if (Number.isFinite(seconds) && seconds > 0) return new Date(Date.now() + seconds * 1000);
    const token = asString(json['access_token']) ?? '';
    try {
      const exp = Number(
        JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8'))['exp'],
      );
      return Number.isFinite(exp) && exp > 0 ? new Date(exp * 1000) : null;
    } catch {
      return null;
    }
  };

  return {
    system: 'jobber',
    adapterVersion: JOBBER_ADAPTER_VERSION,
    // What an app may read is set on the app in Jobber's Developer Center, not asked for in the link, and the
    // sign-in hands back no list. Nothing is "missing" until Jobber refuses it.
    requestedScopes: [],

    authorizeUrl({ state, redirectUri, codeChallenge }) {
      if (!config.configured)
        throw new JobberError(
          'The Jobber app is not set up on this server.',
          500,
          'not_configured',
        );
      const params = new URLSearchParams({
        response_type: 'code',
        client_id: config.clientId,
        redirect_uri: redirectUri,
        state,
      });
      // Jobber recommends PKCE on every sign-in, and takes S256 only.
      if (codeChallenge) {
        params.set('code_challenge', codeChallenge);
        params.set('code_challenge_method', 'S256');
      }
      return `${AUTHORIZE_URL}?${params.toString()}`;
    },

    async exchangeCode({ code, redirectUri, codeVerifier }) {
      if (!config.configured)
        throw new JobberError(
          'The Jobber app is not set up on this server.',
          500,
          'not_configured',
        );
      const json = await exchange({
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirectUri,
        ...(codeVerifier ? { code_verifier: codeVerifier } : {}),
      });
      const accessToken = asString(json['access_token'])!;
      // Which Jobber account this is, and what it's called. Jobber lets every app ask, whatever it may read.
      const account = asObject(
        (await post<Record<string, unknown>>(accessToken, 'query Account { account { id name } }'))[
          'account'
        ],
      );
      return {
        id: '',
        system: 'jobber',
        installKind: 'location',
        authKind: 'oauth',
        externalAccountId: asString(account['id']),
        displayName: asString(account['name']),
        scopes: [],
        accessToken,
        refreshToken: asString(json['refresh_token']),
        expiresAt: expiryOf(json),
      } satisfies SourceConnection;
    },

    async refresh(connection) {
      if (!connection.refreshToken)
        throw new JobberError(
          'This connection has nothing to refresh with.',
          400,
          'reauth_required',
        );
      const json = await exchange({
        grant_type: 'refresh_token',
        refresh_token: connection.refreshToken,
      });
      return {
        ...connection,
        accessToken: asString(json['access_token'])!,
        // With rotation on (Jobber's default), the old refresh token is dead the moment this one is handed out,
        // so the new one is the only one worth keeping.
        refreshToken: asString(json['refresh_token']) ?? connection.refreshToken,
        expiresAt: expiryOf(json),
      };
    },

    async revoke(connection) {
      // Jobber shows the app as disconnected and ends its tokens. Best effort: a token already dead is fine.
      try {
        await post(
          connection.accessToken,
          'mutation Disconnect { appDisconnect { userErrors { message } } }',
        );
      } catch {
        /* already disconnected */
      }
    },

    async discoverScopes(connection) {
      // One sign-in is one Jobber account, which is one business.
      try {
        const data = await post<{ account?: { id?: string; name?: string } }>(
          connection.accessToken,
          'query Account { account { id name } }',
        );
        return [
          {
            externalScopeId: asString(data.account?.id) ?? connection.externalAccountId ?? 'jobber',
            name: asString(data.account?.name) ?? connection.displayName ?? 'This business',
          },
        ];
      } catch (e) {
        if (mustPassOn(e)) throw e;
        return [
          {
            externalScopeId: connection.externalAccountId ?? 'jobber',
            name: connection.displayName ?? 'This business',
          },
        ];
      }
    },

    async inspectCapabilities(connection) {
      const categories: CategorySupport[] = [];
      for (const category of CATEGORIES) {
        const ceiling = releaseCapability(migrationCategory(category)?.release ?? 'next');
        if (CANNOT_COUNT[category] || category === 'pipelines' || category === 'calendars') {
          categories.push(
            supportOf(category, ceiling, CANNOT_COUNT[category] ? 'not_enumerable' : 'complete'),
          );
          continue;
        }
        try {
          const p = await probe(connection.accessToken, category);
          categories.push(supportOf(category, p.refused ? 'not_available' : ceiling, p.quality));
        } catch {
          categories.push(supportOf(category, ceiling, 'unknown'));
        }
      }
      return {
        system: 'jobber',
        adapterVersion: JOBBER_ADAPTER_VERSION,
        categories,
        // Jobber's bucket: 10,000 points, back at 500 a second, per app and account. Its request limit is 2,500
        // in five minutes; a page here is one request.
        rateLimit: { requestsPerSecond: 4, burst: 20, dailyCap: null },
      };
    },

    async *scan(connection) {
      const token = connection.accessToken;
      for (const category of CATEGORIES) {
        const cat = migrationCategory(category);
        if (!cat) continue;
        const capability = releaseCapability(cat.release);
        const cannot = CANNOT_COUNT[category];
        if (cannot) {
          yield {
            category,
            count: 0,
            countQuality: 'not_enumerable',
            capability,
            notes: cannot,
            findings: [],
          } satisfies InventoryResult;
          continue;
        }
        // Made here rather than read: Jobber has the request stages and one schedule, not boards or calendars.
        if (category === 'pipelines' || category === 'calendars') {
          yield {
            category,
            count: 1,
            countQuality: 'complete',
            capability,
            notes:
              category === 'pipelines'
                ? 'Jobber has no pipelines. Your requests come across on one called Jobber requests, a column for each of Jobber’s request stages.'
                : 'Jobber keeps one schedule. Your visits and assessments come across on one calendar, Jobber schedule.',
            findings: [],
          } satisfies InventoryResult;
          continue;
        }
        const findings: SourceFinding[] = [];
        let count = 0;
        let quality: CountQuality = 'unknown';
        let cap: MigrationCapability = capability;
        try {
          const p = await probe(token, category);
          count = p.count;
          quality = p.quality;
          if (p.refused) {
            cap = 'not_available';
            findings.push({
              code: 'access.scope_missing',
              capability: 'not_available',
              severity: 'action',
              summary: `Jobber wouldn’t let us read ${cat.label.toLowerCase()}.`,
              whatImports: 'Nothing from this category.',
              whatChanges:
                'The count is unknown, not zero: we asked and were refused, so we won’t pretend there’s nothing there.',
              recommendedAction:
                'Ask an owner of HandsFreeOS to give the Jobber app read access to this, then connect Jobber again and scan again.',
            });
          }
        } catch (e) {
          const err = e as JobberError;
          if (mustPassOn(e)) throw e;
          const ourFault = err.code === 'graphql';
          findings.push({
            code: ourFault ? 'jobber.request_refused' : 'jobber.scan_failed',
            capability: cap,
            severity: 'review',
            summary: ourFault
              ? `Jobber refused the way we asked for ${cat.label.toLowerCase()}.`
              : `We couldn’t count ${cat.label.toLowerCase()} this time.`,
            whatChanges: ourFault
              ? 'The count is unknown, not zero. Nothing is wrong with your account: the question we asked was wrong.'
              : 'Scanning again usually settles it.',
            recommendedAction: ourFault ? 'Tell us. This one is ours to fix.' : null,
            detail: { message: err.message.slice(0, 200), status: err.status ?? null },
          });
        }
        if (category === 'custom_fields' && !findings.length)
          findings.push({
            code: 'jobber.custom_fields_on_clients_only',
            capability: 'needs_review',
            severity: 'info',
            summary:
              'Custom fields on clients come across as custom fields. Those on jobs come across in each job’s notes.',
            whatChanges:
              'Fields on properties, quotes and invoices stay in Jobber: there’s no field for them here yet.',
          });
        yield {
          category,
          count,
          countQuality: quality,
          capability: cap,
          notes: cat.release === 'ready' ? null : (cat.releaseNote ?? null),
          findings,
        } satisfies InventoryResult;
      }
    },

    async list(connection, _scope, category, options) {
      const token = connection.accessToken;
      if (category === 'pipelines')
        return options.cursor
          ? { records: [], cursor: null, done: true }
          : {
              records: [
                {
                  objectType: 'pipeline',
                  objectId: REQUEST_PIPELINE_ID,
                  payload: { id: REQUEST_PIPELINE_ID, name: 'Jobber requests' },
                },
              ],
              cursor: null,
              done: true,
            };
      if (category === 'calendars')
        return options.cursor
          ? { records: [], cursor: null, done: true }
          : {
              records: [
                {
                  objectType: 'calendar',
                  objectId: VISITS_CALENDAR_ID,
                  payload: { id: VISITS_CALENDAR_ID, name: 'Jobber schedule' },
                },
              ],
              cursor: null,
              done: true,
            };
      if (category === 'tasks') return notePage(token, options);
      const l = LISTINGS[category];
      if (!l) return { records: [], cursor: null, done: true };
      const page = await listPage(token, l, options);
      let nodes = page.nodes;
      // Only the fields on clients are custom fields here; the rest are said in a finding.
      if (category === 'custom_fields')
        nodes = nodes.filter((n) => asString(n['appliesTo']) === 'ALL_CLIENTS');
      // Only the requests that had an assessment booked have an appointment to bring.
      if (category === 'appointments')
        nodes = nodes.filter((n) => asDate(asObject(n['assessment'])['startAt']));
      const records: SourceRecord[] = nodes
        .filter((n) => asString(n['id']))
        .map((n) => {
          const id =
            category === 'appointments'
              ? (idOf(n['assessment']) ?? `${asString(n['id'])}:assessment`)
              : asString(n['id'])!;
          const payload =
            category === 'custom_fields'
              ? // The engine reads a field's key and type from these two (engine/run.ts `mappingContext`).
                { ...n, fieldKey: asString(n['name']), dataType: fieldType(n) }
              : n;
          return {
            objectType: category === 'appointments' ? 'assessment' : l.objectType,
            objectId: id,
            sourceCreatedAt: asDate(n['createdAt']),
            sourceUpdatedAt: asDate(n['updatedAt'] ?? n['createdAt']),
            payload,
          };
        });
      const newest = records.reduce<Date | null>(
        (at, r) => (r.sourceUpdatedAt && (!at || r.sourceUpdatedAt > at) ? r.sourceUpdatedAt : at),
        null,
      );
      return {
        records,
        cursor: page.next ? { after: page.next } : null,
        highWaterAt: newest,
        done: !page.next,
      };
    },

    normalize(record, context) {
      switch (record.objectType) {
        case 'user':
          return [userEnvelope(record, context)];
        case 'custom_field':
          return [customFieldEnvelope(record, context)];
        case 'client':
          return clientEnvelopes(record, context);
        case 'product':
          return [productEnvelope(record, context)];
        case 'pipeline':
          return [pipelineEnvelope(record, context)];
        case 'request':
          return [requestEnvelope(record, context)];
        case 'calendar':
          return [calendarEnvelope(record, context)];
        case 'assessment':
          return [assessmentEnvelope(record, context)];
        case 'quote':
          return [quoteEnvelope(record, context)];
        case 'job':
          return [jobEnvelope(record, context)];
        case 'visit':
          return [visitEnvelope(record, context)];
        case 'invoice':
          return [invoiceEnvelope(record, context)];
        case 'note':
          return noteEnvelopes(record, context);
        default:
          return [];
      }
    },
  };
}

// ---------- the mappers ----------
// Each takes Jobber's record and gives back HandsFreeOS's shape. What they don't use goes into
// `extensions.jobber`, because a field quietly dropped is a field nobody finds out about until they need it.

const envelopeOf = (
  record: SourceRecord,
  context: MappingContext,
  canonicalType: string,
  category: string,
  data: Record<string, unknown>,
  extensions: Record<string, unknown>,
  relationships: CanonicalEnvelope['relationships'] = [],
  overrides: { objectType?: string; objectId?: string } = {},
): CanonicalEnvelope => ({
  canonicalType,
  canonicalSchemaVersion: CANONICAL_SCHEMA_VERSION,
  category,
  source: {
    system: 'jobber',
    adapterVersion: JOBBER_ADAPTER_VERSION,
    installationId: context.installationId,
    locationId: context.locationId,
    objectType: overrides.objectType ?? record.objectType,
    objectId: overrides.objectId ?? record.objectId,
    parentObjectId: record.parentObjectId ?? null,
    sourceCreatedAt: record.sourceCreatedAt?.toISOString() ?? null,
    sourceUpdatedAt: record.sourceUpdatedAt?.toISOString() ?? null,
    sourceDeletedAt: null,
    retrievedAt: new Date().toISOString(),
    payloadChecksum: checksum(record.payload),
    payloadVersion: 1,
  },
  relationships,
  data,
  extensions: Object.keys(extensions).length ? { jobber: extensions } : {},
  warnings: [],
});

/** Fields a mapper has used; whatever is left is kept rather than dropped. */
const leftovers = (payload: Record<string, unknown>, used: readonly string[]) => {
  const rest: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(payload)) {
    if (used.includes(k) || k.startsWith('__')) continue;
    if (v === null || v === undefined || v === '') continue;
    rest[k] = v;
  }
  return rest;
};

const onClient = (
  clientId: string | null,
  required: boolean,
): CanonicalEnvelope['relationships'] =>
  clientId
    ? [
        {
          category: 'contacts',
          objectType: 'client',
          objectId: clientId,
          role: 'contact',
          required,
        },
      ]
    : [];

/** Jobber writes a country as its name. Here it is two letters, or nothing rather than a guess. */
const COUNTRIES: Readonly<Record<string, string>> = {
  'united states': 'US',
  'united states of america': 'US',
  usa: 'US',
  'u.s.': 'US',
  'u.s.a.': 'US',
  america: 'US',
  canada: 'CA',
  australia: 'AU',
  'new zealand': 'NZ',
  'united kingdom': 'GB',
  uk: 'GB',
  'great britain': 'GB',
  england: 'GB',
  ireland: 'IE',
  'south africa': 'ZA',
  mexico: 'MX',
  'puerto rico': 'PR',
};
export function countryCode(v: unknown): string | null {
  const s = asString(v);
  if (!s) return null;
  if (/^[A-Za-z]{2}$/.test(s)) return s.toUpperCase();
  return COUNTRIES[s.toLowerCase()] ?? null;
}

export function addressOf(v: unknown): {
  line1: string | null;
  line2: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  country: string | null;
} | null {
  const a = asObject(v);
  const out = {
    line1: asString(a['street1'] ?? a['street'])?.slice(0, 200) ?? null,
    line2: asString(a['street2'])?.slice(0, 200) ?? null,
    city: asString(a['city'])?.slice(0, 120) ?? null,
    state: asString(a['province'])?.slice(0, 120) ?? null,
    postalCode: asString(a['postalCode'])?.slice(0, 40) ?? null,
    country: countryCode(a['country']),
  };
  return out.line1 || out.city || out.postalCode ? out : null;
}

/** An address on one line, the way a crew reads it: "12 Elm St, Unit 4, Austin, TX 78701". */
export function addressLine(v: unknown): string | null {
  const a = addressOf(v);
  if (!a) return null;
  const tail = [a.state, a.postalCode].filter(Boolean).join(' ');
  return [a.line1, a.line2, a.city, tail].filter(Boolean).join(', ').slice(0, 500) || null;
}

/** One custom field's value, as text a person can read in a note. */
function customValue(v: Record<string, unknown>): string | number | boolean | null {
  if (typeof v['valueTrueFalse'] === 'boolean') return v['valueTrueFalse'];
  if (typeof v['valueNumeric'] === 'number') return v['valueNumeric'];
  const area = asObject(v['valueArea']);
  if (typeof area['length'] === 'number' || typeof area['width'] === 'number')
    return `${area['length'] ?? '?'} × ${area['width'] ?? '?'}${asString(v['unit']) ? ` ${asString(v['unit'])}` : ''}`;
  const link = asObject(v['valueLink']);
  const url = asString(link['url']) ?? asString(v['valueUrl']);
  if (url) return url;
  return asString(v['valueDropdown']) ?? asString(v['valueText']) ?? asString(link['text']);
}

function customFieldsOf(
  p: Record<string, unknown>,
): { id: string | null; label: string; value: string | number | boolean }[] {
  const list = Array.isArray(p['customFields'])
    ? (p['customFields'] as unknown[]).map(asObject)
    : [];
  return list
    .map((f) => {
      const conf = asObject(f['customFieldConfiguration']);
      const value = customValue(f);
      return {
        id: asString(conf['id']),
        label: asString(f['label']) ?? asString(conf['name']) ?? 'Field',
        value: value as string | number | boolean,
      };
    })
    .filter((f) => f.value !== null && f.value !== '');
}

/** Jobber's kinds of custom field, as the kinds here. */
function fieldType(p: Record<string, unknown>): string {
  const kind = `${asString(p['__typename']) ?? ''} ${asString(p['valueType']) ?? ''}`.toLowerCase();
  if (kind.includes('truefalse') || kind.includes('true_false') || kind.includes('boolean'))
    return 'boolean';
  if (kind.includes('numeric') || kind.includes('number')) return 'number';
  if (kind.includes('dropdown') || kind.includes('select')) return 'choice';
  if (kind.includes('link') || kind.includes('url')) return 'url';
  return 'text';
}

function userEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const name = asObject(p['name']);
  const status = (asString(p['status']) ?? '').toUpperCase();
  return envelopeOf(
    record,
    context,
    'user_identity',
    'users',
    {
      firstName: asString(name['first'])?.slice(0, 120) ?? null,
      lastName: asString(name['last'])?.slice(0, 120) ?? null,
      email: asString(asObject(p['email'])['raw'])?.slice(0, 320) ?? null,
      phone: asString(asObject(p['phone'])['raw'])?.slice(0, 40) ?? null,
      roleName:
        p['isAccountOwner'] === true ? 'Owner' : p['isAccountAdmin'] === true ? 'Admin' : 'Worker',
      active: status !== 'DEACTIVATED',
    },
    leftovers(p, [
      'id',
      'name',
      'email',
      'phone',
      'isAccountOwner',
      'isAccountAdmin',
      'status',
      'createdAt',
    ]),
  );
}

function customFieldEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const name = asString(p['name']) ?? 'Field';
  const options = Array.isArray(p['dropdownOptions'])
    ? (p['dropdownOptions'] as unknown[])
        .map(asString)
        .filter((o): o is string => !!o)
        .slice(0, 500)
    : [];
  return envelopeOf(
    record,
    context,
    'custom_field',
    'custom_fields',
    {
      name: name.slice(0, 1000),
      key: name.slice(0, 1000),
      type: fieldType(p),
      options: options.map((o) => o.slice(0, 200)),
      required: false,
      position: Math.max(0, Math.min(10_000, Number(p['sortOrder'] ?? 0) || 0)),
      appliesTo: 'contact',
    },
    leftovers(p, [
      'id',
      'name',
      'appliesTo',
      'valueType',
      'sortOrder',
      'dropdownOptions',
      'createdAt',
      'updatedAt',
      'fieldKey',
      'dataType',
    ]),
  );
}

const CLIENT_USED = [
  'id',
  'firstName',
  'lastName',
  'companyName',
  'isCompany',
  'isArchived',
  'createdAt',
  'updatedAt',
  'emails',
  'phones',
  'billingAddress',
  'tags',
  'clientProperties',
  'customFields',
];

/**
 * A client, as a customer — and, when they have places other than where the bill goes, a note saying where those
 * are, so the crew's addresses aren't lost with the properties Jobber kept them on.
 */
function clientEnvelopes(record: SourceRecord, context: MappingContext): CanonicalEnvelope[] {
  const p = record.payload;
  const emails = (Array.isArray(p['emails']) ? (p['emails'] as unknown[]) : [])
    .map(asObject)
    .filter((e) => asString(e['address']));
  const phones = (Array.isArray(p['phones']) ? (p['phones'] as unknown[]) : [])
    .map(asObject)
    .filter((e) => asString(e['number']));
  const mainEmail = emails.find((e) => e['primary'] === true) ?? emails[0];
  const mainPhone = phones.find((e) => e['primary'] === true) ?? phones[0];
  const properties = nodesOf(p['clientProperties']);
  const billing = addressOf(p['billingAddress']);
  const address = billing ?? addressOf(properties[0]?.['address']);
  const isCompany = p['isCompany'] === true;
  const company = asString(p['companyName']);

  // Only the values whose field came across (the owner, 2026-11-23: custom info comes only with Custom fields).
  const customFields: Record<string, unknown> = {};
  for (const f of customFieldsOf(p)) {
    const known = f.id ? context.customFields.get(f.id) : undefined;
    if (known) customFields[known.key] = f.value;
  }
  // Texts switched off for their main number over there stay off here.
  const consent =
    mainPhone && mainPhone['smsAllowed'] === false
      ? [
          {
            channel: 'sms',
            state: 'opted_out',
            reason: 'Texts were switched off for this number in Jobber.',
          },
        ]
      : [];

  const contact = envelopeOf(
    record,
    context,
    'contact',
    'contacts',
    {
      firstName: asString(p['firstName'])?.slice(0, 120) ?? null,
      lastName: asString(p['lastName'])?.slice(0, 120) ?? null,
      // A company with nobody named on it is called by the company's name.
      fullName:
        !asString(p['firstName']) && !asString(p['lastName']) && company
          ? company.slice(0, 240)
          : null,
      companyName: company?.slice(0, 200) ?? null,
      email: asString(mainEmail?.['address'])?.slice(0, 320) ?? null,
      phone: asString(mainPhone?.['number'])?.slice(0, 40) ?? null,
      endpoints: [
        ...emails.slice(0, 25).map((e) => ({
          kind: 'email',
          value: asString(e['address'])!.slice(0, 320),
          primary: e === mainEmail,
          label: asString(e['description'])?.slice(0, 60) ?? null,
        })),
        ...phones.slice(0, 25).map((e) => ({
          kind: 'phone',
          value: asString(e['number'])!.slice(0, 320),
          primary: e === mainPhone,
          label: asString(e['description'])?.slice(0, 60) ?? null,
        })),
      ],
      address,
      tags: nodesOf(p['tags'])
        .map((t) => asString(t['label']))
        .filter((t): t is string => !!t)
        .map((t) => t.slice(0, 60))
        .slice(0, 200),
      customFields,
      consent,
    },
    {
      ...leftovers(p, CLIENT_USED),
      ...(isCompany ? { isCompany } : {}),
      ...(p['isArchived'] === true ? { isArchived: true } : {}),
    },
  );

  // Every other place they have work done, by address.
  const billingLine = addressLine(p['billingAddress']);
  const others = properties
    .map((pr) => addressLine(pr['address']))
    .filter((a): a is string => !!a && a !== billingLine);
  if (others.length === 0) return [contact];
  const note = envelopeOf(
    record,
    context,
    'note',
    'contacts',
    {
      body: `${others.length === 1 ? 'Service address' : 'Service addresses'} in Jobber:\n${others
        .map((a) => `• ${a}`)
        .join('\n')}`.slice(0, 10_000),
      occurredAt: record.sourceCreatedAt?.toISOString() ?? new Date().toISOString(),
    },
    {},
    onClient(record.objectId, true),
    { objectType: 'client_properties', objectId: record.objectId },
  );
  return [contact, note];
}

function productEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  return envelopeOf(
    record,
    context,
    'product',
    'products',
    {
      name: (asString(p['name']) ?? 'Product').slice(0, 200),
      description: asString(p['description'])?.slice(0, 2000) ?? null,
      unitPriceCents: Math.min(100_000_000_000, cents(p['defaultUnitCost'])),
      unitLabel: 'each',
      taxable: p['taxable'] !== false,
      active: p['visible'] !== false,
    },
    leftovers(p, ['id', 'name', 'description', 'defaultUnitCost', 'taxable', 'visible']),
  );
}

function pipelineEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  return envelopeOf(
    record,
    context,
    'pipeline',
    'pipelines',
    {
      name: 'Jobber requests',
      position: 0,
      stages: REQUEST_STAGES.map((s, i) => ({
        name: s.name,
        kind: s.kind,
        position: i,
        sourceId: `${REQUEST_PIPELINE_ID}:${s.id}`,
      })),
    },
    {},
  );
}

export function requestStage(status: string | null): (typeof REQUEST_STAGES)[number] {
  const s = (status ?? 'new').toLowerCase();
  return REQUEST_STAGES.find((x) => x.statuses.includes(s)) ?? REQUEST_STAGES[0]!;
}

function requestEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const stage = requestStage(asString(p['requestStatus']));
  const where = addressLine(asObject(p['property'])['address']);
  return envelopeOf(
    record,
    context,
    'lead',
    'opportunities',
    {
      title: (asString(p['title']) ?? (where ? `Request at ${where}` : 'Request')).slice(0, 160),
      valueCents: 0,
      status: stage.kind === 'open' ? 'open' : stage.kind,
      source: asString(p['source'])?.slice(0, 200) ?? null,
      sourceStageId: `${REQUEST_PIPELINE_ID}:${stage.id}`,
      closedAt: stage.kind === 'open' ? null : (record.sourceUpdatedAt?.toISOString() ?? null),
      lostReason: stage.kind === 'lost' ? 'Archived in Jobber.' : null,
    },
    leftovers(p, ['id', 'title', 'requestStatus', 'source', 'createdAt', 'updatedAt', 'client']),
    [
      {
        category: 'pipelines',
        objectType: 'pipeline',
        objectId: REQUEST_PIPELINE_ID,
        role: 'pipeline',
        required: true,
      },
      ...onClient(idOf(p['client']), true),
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
      name: 'Jobber schedule',
      description: 'Your visits and assessments from Jobber.',
      timezone: context.timezone,
      minutes: 60,
      active: true,
    },
    {},
  );
}

/** Who went: the first person on it, when they have an account here. */
const firstAssignee = (v: unknown): CanonicalEnvelope['relationships'] => {
  const id = idOf(nodesOf(asObject(v)['nodes'] ? v : { nodes: v })[0]);
  return id
    ? [{ category: 'users', objectType: 'user', objectId: id, role: 'owner', required: false }]
    : [];
};

/** A start and an end, an hour after the start when the end is missing or before it. */
function timesOf(
  start: unknown,
  end: unknown,
  allDay: unknown,
): { startsAt: string; endsAt: string } | null {
  const s = asDate(start);
  if (!s) return null;
  let e = asDate(end);
  if (!e || e <= s) e = new Date(s.getTime() + (allDay === true ? 24 : 1) * 60 * 60 * 1000);
  return { startsAt: s.toISOString(), endsAt: e.toISOString() };
}

function assessmentEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const a = asObject(p['assessment']);
  const times = timesOf(a['startAt'], a['endAt'], a['allDay'])!;
  return envelopeOf(
    record,
    context,
    'appointment',
    'appointments',
    {
      title: (
        asString(a['title']) ??
        `Assessment${asString(p['title']) ? `: ${asString(p['title'])}` : ''}`
      ).slice(0, 200),
      ...times,
      status: a['isComplete'] === true ? 'completed' : 'scheduled',
      notes: asString(a['instructions'])?.slice(0, 5000) ?? null,
      where: addressLine(asObject(p['property'])['address']),
    },
    leftovers(a, [
      'id',
      'title',
      'startAt',
      'endAt',
      'allDay',
      'isComplete',
      'instructions',
      'assignedUsers',
    ]),
    [
      {
        category: 'calendars',
        objectType: 'calendar',
        objectId: VISITS_CALENDAR_ID,
        role: 'calendar',
        required: true,
      },
      ...onClient(idOf(p['client']), false),
      ...firstAssignee(a['assignedUsers']),
    ],
  );
}

/** The line items on a quote or an invoice, and the products they name. */
function linesOf(p: Record<string, unknown>) {
  const items = nodesOf(p['lineItems']).filter(
    (it) => it['textOnly'] !== true && asString(it['name']),
  );
  return {
    lines: items.slice(0, 200).map((it) => ({
      name: asString(it['name'])!.slice(0, 200),
      description: asString(it['description'])?.slice(0, 2000) ?? null,
      quantity: Math.min(1_000_000, Math.max(0.001, Number(it['quantity'] ?? 1) || 1)),
      unitLabel: 'each',
      unitPriceCents: Math.min(100_000_000_000, cents(it['unitPrice'])),
      taxable: it['taxable'] !== false,
    })),
    products: [
      ...new Set(
        items.map((it) => idOf(it['linkedProductOrService'])).filter((id): id is string => !!id),
      ),
    ]
      .slice(0, 100)
      .map((id) => ({
        category: 'products',
        objectType: 'product',
        objectId: id,
        role: 'product',
        required: false,
      })),
  };
}

const ESTIMATE_STATUS: Readonly<Record<string, string>> = {
  draft: 'draft',
  awaiting_response: 'sent',
  changes_requested: 'sent',
  approved: 'accepted',
  converted: 'accepted',
  // Archived without being approved: it went nowhere, which is what a quote that ran out is here.
  archived: 'expired',
};

function quoteEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const raw = (asString(p['quoteStatus']) ?? '').toLowerCase();
  const turnedIntoWork = nodesOf(p['jobs']).length > 0;
  const status =
    raw === 'archived' && turnedIntoWork ? 'accepted' : (ESTIMATE_STATUS[raw] ?? 'sent');
  const amounts = asObject(p['amounts']);
  const client = asObject(p['client']);
  const { lines, products } = linesOf(p);
  return envelopeOf(
    record,
    context,
    'estimate',
    'estimates',
    {
      customerEmail: emailOf(client),
      customerPhone: phoneOf(client),
      number: asString(String(p['quoteNumber'] ?? ''))?.slice(0, 40) ?? null,
      title: asString(p['title'])?.slice(0, 200) ?? null,
      notes: asString(p['message'])?.slice(0, 5000) ?? null,
      status,
      currency: 'USD',
      subtotalCents: cents(amounts['subtotal']),
      discountCents: cents(amounts['discountAmount']),
      taxCents: cents(amounts['taxAmount']),
      totalCents: cents(amounts['total']),
      issuedAt: isoOf(p['sentAt']) ?? record.sourceCreatedAt?.toISOString() ?? null,
      answeredAt: status === 'accepted' ? (isoOf(p['transitionedAt']) ?? null) : null,
      lines,
    },
    {
      ...leftovers(p, [
        'id',
        'quoteNumber',
        'title',
        'quoteStatus',
        'message',
        'createdAt',
        'updatedAt',
        'sentAt',
        'transitionedAt',
        'client',
        'amounts',
        'lineItems',
        'jobs',
      ]),
      ...(raw && raw !== status ? { quoteStatus: raw } : {}),
    },
    [...onClient(idOf(client), true), ...products],
  );
}

const emailOf = (client: Record<string, unknown>): string | null => {
  const emails = (Array.isArray(client['emails']) ? (client['emails'] as unknown[]) : []).map(
    asObject,
  );
  return (
    asString((emails.find((e) => e['primary'] === true) ?? emails[0])?.['address'])?.slice(
      0,
      320,
    ) ?? null
  );
};
const phoneOf = (client: Record<string, unknown>): string | null => {
  const phones = (Array.isArray(client['phones']) ? (client['phones'] as unknown[]) : []).map(
    asObject,
  );
  return (
    asString((phones.find((e) => e['primary'] === true) ?? phones[0])?.['number'])?.slice(0, 40) ??
    null
  );
};

/**
 * Jobber's job statuses, as a job's status here. Jobber's finer ones are about the office's to-do list ("requires
 * invoicing", "late", "action required"); the job itself is one of four things, and that is what it says here.
 */
export function jobStatus(
  raw: string | null,
  completedAt: unknown,
): 'scheduled' | 'in_progress' | 'done' | 'cancelled' {
  switch ((raw ?? '').toLowerCase()) {
    case 'requires_invoicing':
      return 'done';
    case 'archived':
      // Closed. Finished, when Jobber says when; otherwise closed without the work being done.
      return asDate(completedAt) ? 'done' : 'cancelled';
    case 'active':
      return 'in_progress';
    default:
      return asDate(completedAt) ? 'done' : 'scheduled';
  }
}

const JOB_STATUS_WORDS: Readonly<Record<string, string>> = {
  requires_invoicing: 'Requires invoicing',
  archived: 'Archived',
  late: 'Late',
  today: 'Today',
  upcoming: 'Upcoming',
  action_required: 'Action required',
  on_hold: 'On hold',
  unscheduled: 'Unscheduled',
  active: 'Active',
};

function jobEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const raw = asString(p['jobStatus']);
  const status = jobStatus(raw, p['completedAt']);
  const where = addressLine(asObject(p['property'])['address']);
  const recurring = (asString(p['jobType']) ?? '').toUpperCase() === 'RECURRING';
  // What the crew was told, and what the office kept on the job, in one note beside it.
  const lines = [
    asString(p['instructions']),
    where ? `Where: ${where}` : null,
    raw
      ? `In Jobber: ${JOB_STATUS_WORDS[raw.toLowerCase()] ?? raw}${recurring ? ', recurring' : ''}`
      : null,
    typeof p['total'] === 'number' && p['total'] > 0
      ? `Total: $${(p['total'] as number).toFixed(2)}`
      : null,
    ...customFieldsOf(p).map((f) => `${f.label}: ${String(f.value)}`),
  ].filter((l): l is string => !!l);
  return envelopeOf(
    record,
    context,
    'job',
    'jobs',
    {
      title: (asString(p['title']) ?? (where ? `Job at ${where}` : 'Job')).slice(0, 200),
      number: p['jobNumber'] != null ? String(p['jobNumber']).slice(0, 40) : null,
      status,
      notes: lines.length ? lines.join('\n').slice(0, 10_000) : null,
      closedAt:
        status === 'done' || status === 'cancelled' ? (isoOf(p['completedAt']) ?? null) : null,
    },
    leftovers(p, [
      'id',
      'jobNumber',
      'title',
      'jobStatus',
      'instructions',
      'completedAt',
      'createdAt',
      'updatedAt',
      'client',
      'property',
      'customFields',
      'total',
    ]),
    onClient(idOf(p['client']), true),
  );
}

const VISIT_STATUS = (p: Record<string, unknown>): 'scheduled' | 'completed' => {
  const raw = (asString(p['visitStatus']) ?? '').toUpperCase();
  return raw === 'COMPLETED' || asDate(p['completedAt']) ? 'completed' : 'scheduled';
};

function visitEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const job = asObject(p['job']);
  const times = timesOf(p['startAt'], p['endAt'], p['allDay']);
  const jobId = idOf(job);
  const title =
    asString(p['title']) ??
    asString(job['title']) ??
    (job['jobNumber'] != null ? `Job #${job['jobNumber']}` : 'Visit');
  return envelopeOf(
    record,
    context,
    'appointment',
    'visits',
    {
      title: title.slice(0, 200),
      // Only booked visits are listed (see LISTINGS.visits), so there is always a start.
      startsAt:
        times?.startsAt ?? record.sourceCreatedAt?.toISOString() ?? new Date().toISOString(),
      endsAt: times?.endsAt ?? record.sourceCreatedAt?.toISOString() ?? new Date().toISOString(),
      status: VISIT_STATUS(p),
      notes: asString(p['instructions'])?.slice(0, 5000) ?? null,
      where: addressLine(asObject(p['property'])['address']),
    },
    leftovers(p, [
      'id',
      'title',
      'startAt',
      'endAt',
      'allDay',
      'completedAt',
      'createdAt',
      'visitStatus',
      'instructions',
      'job',
      'client',
      'property',
      'assignedUsers',
    ]),
    [
      {
        category: 'calendars',
        objectType: 'calendar',
        objectId: VISITS_CALENDAR_ID,
        role: 'calendar',
        required: true,
      },
      ...(jobId
        ? [{ category: 'jobs', objectType: 'job', objectId: jobId, role: 'job', required: true }]
        : []),
      ...onClient(idOf(p['client']), false),
      ...firstAssignee(p['assignedUsers']),
    ],
  );
}

/**
 * Jobber's invoice statuses, as an invoice's here, once what was paid is known. Bad debt is a bill nobody will pay,
 * written off: void here, with the word kept beside it.
 */
export function invoiceStatus(
  raw: string | null,
  paidCents: number,
  totalCents: number,
): 'draft' | 'sent' | 'partly_paid' | 'paid' | 'void' {
  switch ((raw ?? '').toLowerCase()) {
    case 'draft':
      return 'draft';
    case 'paid':
      return 'paid';
    case 'bad_debt':
    case 'voided':
      return 'void';
    default:
      if (totalCents > 0 && paidCents >= totalCents) return 'paid';
      return paidCents > 0 ? 'partly_paid' : 'sent';
  }
}

function invoiceEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const raw = asString(p['invoiceStatus']);
  const amounts = asObject(p['amounts']);
  const total = cents(amounts['total']);
  const paid = Math.min(total, cents(amounts['paymentsTotal']));
  const status = invoiceStatus(raw, paid, total);
  const client = asObject(p['client']);
  const { lines, products } = linesOf(p);
  const jobs = nodesOf(p['jobs'])
    .map((j) => j['jobNumber'])
    .filter((n) => n != null);
  return envelopeOf(
    record,
    context,
    'invoice',
    'invoices',
    {
      customerEmail: emailOf(client),
      customerPhone: phoneOf(client),
      number: asString(String(p['invoiceNumber'] ?? ''))?.slice(0, 40) ?? null,
      title:
        (asString(p['subject']) ?? (jobs.length ? `Job #${jobs.join(', #')}` : null))?.slice(
          0,
          200,
        ) ?? null,
      notes: asString(p['message'])?.slice(0, 5000) ?? null,
      status,
      currency: 'USD',
      subtotalCents: cents(amounts['subtotal']),
      discountCents: cents(amounts['discountAmount']),
      taxCents: cents(amounts['taxAmount']),
      totalCents: total,
      paidCents: status === 'paid' ? total : paid,
      paidAt:
        status === 'paid' || paid > 0
          ? (isoOf(p['receivedDate']) ?? record.sourceUpdatedAt?.toISOString() ?? null)
          : null,
      issuedAt: isoOf(p['issuedDate']) ?? record.sourceCreatedAt?.toISOString() ?? null,
      dueOn: dayOf(p['dueDate']),
      lines,
    },
    {
      ...leftovers(p, [
        'id',
        'invoiceNumber',
        'subject',
        'invoiceStatus',
        'message',
        'issuedDate',
        'dueDate',
        'receivedDate',
        'createdAt',
        'updatedAt',
        'client',
        'amounts',
        'lineItems',
      ]),
      ...(raw && raw !== status ? { invoiceStatus: raw } : {}),
      ...(cents(amounts['tipsTotal']) ? { tipsCents: cents(amounts['tipsTotal']) } : {}),
    },
    [...onClient(idOf(client), true), ...products],
  );
}

/** A note, on the customer it is about, saying which request, quote, job or invoice it was written on. */
function noteEnvelopes(record: SourceRecord, context: MappingContext): CanonicalEnvelope[] {
  const p = record.payload;
  const message = asString(p['message']);
  const clientId = asString(p['__clientId']);
  if (!message || !clientId) return [];
  const about = asString(p['__about']);
  const authorId = idOf(p['createdBy']);
  return [
    envelopeOf(
      record,
      context,
      'note',
      'tasks',
      {
        body: (about ? `${about}:\n${message}` : message).slice(0, 10_000),
        occurredAt:
          isoOf(p['createdAt']) ??
          record.sourceCreatedAt?.toISOString() ??
          new Date().toISOString(),
      },
      leftovers(p, ['id', 'message', 'createdAt', 'createdBy', '__typename']),
      [
        ...onClient(clientId, true),
        ...(authorId
          ? [
              {
                category: 'users',
                objectType: 'user',
                objectId: authorId,
                role: 'owner',
                required: false,
              },
            ]
          : []),
      ],
    ),
  ];
}
