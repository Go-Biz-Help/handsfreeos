/**
 * Reading Zoho CRM.
 *
 * The only file in HandsFreeOS that knows what a Zoho CRM payload looks like. Everything past `normalize` is the
 * canonical shape, exactly as it is for GoHighLevel, and the import engine cannot tell the two apart.
 *
 * **One door: a sign-in.** Zoho has no token a business pastes; it has OAuth, through a "server-based" client
 * HandsFreeOS registers once at api-console.zoho.com (`docs/operations.md`, "Zoho CRM"). The person signing in
 * sees one consent screen with every read-only scope below on it and approves them together, so what was asked
 * for is what was granted. What their own Zoho profile lets them see is a different question, and the scan finds
 * that out by asking: a module their profile hides comes back refused, and is reported as refused.
 *
 * **Zoho lives in several data centers.** An account in Europe signs in at accounts.zoho.eu and is read at
 * www.zohoapis.eu, and a code from one is worthless at another. The sign-in always starts at accounts.zoho.com;
 * Zoho sends the browser back with `location` and `accounts-server`, and the code is exchanged there. Those two
 * arrive through `callbackParams` and are checked against the list below, never trusted as a URL: a callback
 * anyone can type must not be able to send our client secret to a host of its choosing. Which data center an
 * account is in is kept in its `externalAccountId` (`eu:20123456`), because every request after the sign-in has
 * to go to the same place and nothing else on a connection is the adapter's to keep.
 *
 * **What maps to what.**
 *   Users → team. Leads and Contacts → customers (a lead is tagged "Zoho lead"). Accounts → companies.
 *   Deals → leads, in pipelines rebuilt from the Deals module's Pipeline and Stage pick lists, on their contact
 *   and their company. Tasks and Notes → tasks and notes. Calls → calls, with what was written about them as the
 *   call's summary. Meetings → appointments, on one calendar made for them. Attachments → files on the customer,
 *   company or deal. Custom fields on Leads, Contacts, Accounts and Deals → fields on customers, companies and
 *   leads. What was written about a customer (a description, a job title, a lead's status) → a note on them.
 *
 * A task or a note on an Account or a Deal sits on that company or lead here, and on the deal's contact too. A call
 * or a meeting belongs to a person only, so the list walk asks once which person that is — the deal's contact, or
 * the account's first contact — and the record says so in its own words ("On the deal “Roof repair”").
 *
 * **What is verified and what is not.** The endpoints, the token flow, the data centers, paging and the error
 * shapes follow Zoho's published v8 API (checked 3 Dec 2026). They have not been run against a live Zoho org
 * from this repository. So, as with GoHighLevel, the scan probes every category and reports what came back, and
 * every field the mappers do not use is kept in `extensions.zoho` rather than dropped.
 *
 * Nothing here ever writes to Zoho. Every request is a GET, apart from the sign-in's own token calls.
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
} from '@hfos/core/server';
import {
  CANONICAL_SCHEMA_VERSION,
  SourceRateLimitError,
  migrationCategory,
  releaseCapability,
} from '@hfos/core/server';

export const ZOHO_ADAPTER_VERSION = '1.0.0';
const SYSTEM = 'zoho';

/** Zoho pins its API by version in the path. Changing this is a mapping change, so it goes up with the version. */
const API_PATH = '/crm/v8';

export interface ZohoConfig {
  readonly clientId: string;
  readonly clientSecret: string;
  /** Left empty, the adapter exists but refuses to sign in, and the screen says the app is not set up. */
  readonly configured: boolean;
}

/**
 * Zoho's data centers: where each one signs in and where it is read. From Zoho's Multi-DC guide; the sign-in
 * always starts at the US one, and Zoho itself sends a person in another to their own.
 */
export const ZOHO_DATA_CENTERS: Readonly<
  Record<string, { readonly accounts: string; readonly api: string }>
> = {
  us: { accounts: 'https://accounts.zoho.com', api: 'https://www.zohoapis.com' },
  eu: { accounts: 'https://accounts.zoho.eu', api: 'https://www.zohoapis.eu' },
  in: { accounts: 'https://accounts.zoho.in', api: 'https://www.zohoapis.in' },
  au: { accounts: 'https://accounts.zoho.com.au', api: 'https://www.zohoapis.com.au' },
  jp: { accounts: 'https://accounts.zoho.jp', api: 'https://www.zohoapis.jp' },
  ca: { accounts: 'https://accounts.zohocloud.ca', api: 'https://www.zohoapis.ca' },
  sa: { accounts: 'https://accounts.zoho.sa', api: 'https://www.zohoapis.sa' },
  uk: { accounts: 'https://accounts.zoho.uk', api: 'https://www.zohoapis.uk' },
  cn: { accounts: 'https://accounts.zoho.com.cn', api: 'https://www.zohoapis.com.cn' },
};
const AUTHORIZE_URL = `${ZOHO_DATA_CENTERS['us']!.accounts}/oauth/v2/auth`;

/**
 * The data center a callback names, or null when it names none we know. `location` is the short code;
 * `accounts-server` is the same thing as a URL, and is only ever matched against the list, never fetched.
 */
export function dataCenterOf(params: Readonly<Record<string, string>> | undefined): string | null {
  if (!params) return null;
  const location = (params['location'] ?? '').trim().toLowerCase();
  if (location && ZOHO_DATA_CENTERS[location]) return location;
  const server = (params['accounts-server'] ?? '').trim().replace(/\/+$/, '').toLowerCase();
  if (!server) return null;
  for (const [dc, hosts] of Object.entries(ZOHO_DATA_CENTERS))
    if (hosts.accounts === server) return dc;
  return null;
}

/** `eu:20123456` → `eu`; anything else → `us`, which is where an account with no prefix can only be. */
export function dataCenterOfAccount(externalAccountId: string | null | undefined): string {
  const dc = (externalAccountId ?? '').split(':')[0] ?? '';
  return ZOHO_DATA_CENTERS[dc] ? dc : 'us';
}

/**
 * Every read-only scope the sign-in asks for, by category. Zoho's consent screen is all or nothing, so these are
 * granted together; they are kept per category so a refusal can say which one it was.
 */
export const ZOHO_SCOPES: Record<string, readonly string[]> = {
  locations: ['ZohoCRM.org.READ'],
  users: ['ZohoCRM.users.READ'],
  custom_fields: ['ZohoCRM.settings.fields.READ'],
  tags: ['ZohoCRM.settings.tags.READ'],
  companies: ['ZohoCRM.modules.accounts.READ'],
  contacts: ['ZohoCRM.modules.contacts.READ', 'ZohoCRM.modules.leads.READ'],
  pipelines: ['ZohoCRM.settings.fields.READ'],
  opportunities: ['ZohoCRM.modules.deals.READ'],
  tasks: ['ZohoCRM.modules.tasks.READ', 'ZohoCRM.modules.notes.READ'],
  calls: ['ZohoCRM.modules.calls.READ'],
  calendars: ['ZohoCRM.modules.events.READ'],
  appointments: ['ZohoCRM.modules.events.READ'],
  files: ['ZohoCRM.modules.attachments.READ'],
};
export const ZOHO_ALL_SCOPES: readonly string[] = [...new Set(Object.values(ZOHO_SCOPES).flat())];

/** How many requests one walk makes at once. Zoho allows 5 to 25 at a time per org, depending on its plan. */
const CONCURRENCY = 3;
/**
 * Tries after Zoho says "too many requests", and after a dropped or timed-out request. Only a few: a longer wait is
 * the engine's to make (`SourceRateLimitError`), because the loop running this batch also sends a business's texts.
 */
const RATE_LIMIT_TRIES = 3;
/** How long the engine waits after Zoho keeps saying "too many requests": a burst, or the day's credits used up. */
const BUSY_WAIT_MS = 5 * 60_000;
const OUT_OF_CREDITS_WAIT_MS = 60 * 60_000;
const NETWORK_TRIES = 3;
/** What Zoho will hand back in one page, and how many field names one request may name. */
const PER_PAGE = 200;
const MAX_FIELDS = 50;
/** Records fetched again by id when a module has more fields than one request may name. Zoho takes 100 ids. */
const IDS_PER_REQUEST = 100;
/** How long a module's field list is remembered between pages. */
const META_TTL_MS = 10 * 60_000;

/** One module the walks read, what it becomes, and the fields asked for when the module has them. */
interface ModuleSpec {
  readonly module: string;
  readonly objectType: string;
  readonly fields: readonly string[];
  /** Whether its custom fields' values come too (only the ones with a home here). */
  readonly customValues?: boolean;
  /** Which of its records are worth listing at all; the rest are never found, so never counted as missed. */
  readonly keep?: (raw: Record<string, unknown>) => boolean;
  /** A second read of a module another category counts, so the scan does not count it twice. */
  readonly uncounted?: boolean;
}

const LEADS: ModuleSpec = {
  module: 'Leads',
  objectType: 'lead',
  customValues: true,
  fields: [
    'First_Name',
    'Last_Name',
    'Full_Name',
    'Email',
    'Secondary_Email',
    'Phone',
    'Mobile',
    'Company',
    'Website',
    'Lead_Source',
    'Street',
    'City',
    'State',
    'Zip_Code',
    'Country',
    'Email_Opt_Out',
    'Owner',
    'Tag',
    'Created_Time',
    'Modified_Time',
  ],
};
const CONTACTS: ModuleSpec = {
  module: 'Contacts',
  objectType: 'contact',
  customValues: true,
  fields: [
    'First_Name',
    'Last_Name',
    'Full_Name',
    'Email',
    'Secondary_Email',
    'Phone',
    'Mobile',
    'Home_Phone',
    'Other_Phone',
    'Account_Name',
    'Lead_Source',
    'Mailing_Street',
    'Mailing_City',
    'Mailing_State',
    'Mailing_Zip',
    'Mailing_Country',
    'Email_Opt_Out',
    'Owner',
    'Tag',
    'Created_Time',
    'Modified_Time',
  ],
};
const ACCOUNTS: ModuleSpec = {
  module: 'Accounts',
  objectType: 'account',
  customValues: true,
  fields: [
    'Account_Name',
    'Phone',
    'Website',
    'Billing_Street',
    'Billing_City',
    'Billing_State',
    'Billing_Code',
    'Billing_Country',
    'Industry',
    'Description',
    'Owner',
    'Tag',
    'Created_Time',
    'Modified_Time',
  ],
};
const DEALS: ModuleSpec = {
  module: 'Deals',
  objectType: 'deal',
  customValues: true,
  fields: [
    'Deal_Name',
    'Amount',
    'Stage',
    'Pipeline',
    'Closing_Date',
    'Account_Name',
    'Contact_Name',
    'Lead_Source',
    'Probability',
    'Type',
    'Description',
    'Reason_For_Loss__s',
    'Owner',
    'Tag',
    'Created_Time',
    'Modified_Time',
  ],
};
const TASKS: ModuleSpec = {
  module: 'Tasks',
  objectType: 'task',
  fields: [
    'Subject',
    'Due_Date',
    'Status',
    'Priority',
    'Closed_Time',
    'Description',
    'Who_Id',
    'What_Id',
    'Owner',
    'Created_Time',
    'Modified_Time',
  ],
};
const NOTES: ModuleSpec = {
  module: 'Notes',
  objectType: 'note',
  fields: [
    'Note_Title',
    'Note_Content',
    'Parent_Id',
    'Owner',
    'Created_By',
    'Created_Time',
    'Modified_Time',
  ],
};
const CALLS: ModuleSpec = {
  module: 'Calls',
  objectType: 'call',
  fields: [
    'Subject',
    'Call_Type',
    'Call_Start_Time',
    'Call_Duration',
    'Call_Duration_in_seconds',
    'Call_Status',
    'Outgoing_Call_Status',
    'Call_Result',
    'Call_Purpose',
    'Call_Agenda',
    'Description',
    'Who_Id',
    'What_Id',
    'Owner',
    'Created_Time',
    'Modified_Time',
  ],
};
const EVENTS: ModuleSpec = {
  module: 'Events',
  objectType: 'event',
  fields: [
    'Event_Title',
    'Start_DateTime',
    'End_DateTime',
    'All_day',
    'Venue',
    'Description',
    'Who_Id',
    'What_Id',
    'Participants',
    'Owner',
    'Created_Time',
    'Modified_Time',
  ],
};

/**
 * What was written about a customer — a contact's job title and description, a lead's status and description —
 * as a note on their timeline. Read in the tasks walk, beside the other notes, so that each note is found and
 * counted as a note rather than as a second customer. Only people with something written come back.
 */
const hasWords = (raw: Record<string, unknown>) =>
  !!(
    asString(raw['Title']) ||
    asString(raw['Designation']) ||
    asString(raw['Lead_Status']) ||
    zohoText(raw['Description'])
  );
const CONTACT_ABOUT: ModuleSpec = {
  module: 'Contacts',
  objectType: 'contact_description',
  fields: ['Title', 'Description', 'Owner', 'Created_Time', 'Modified_Time'],
  keep: hasWords,
  uncounted: true,
};
const LEAD_ABOUT: ModuleSpec = {
  module: 'Leads',
  objectType: 'lead_description',
  fields: ['Designation', 'Lead_Status', 'Description', 'Owner', 'Created_Time', 'Modified_Time'],
  keep: hasWords,
  uncounted: true,
};

/** Which walk each category is, in the order its modules are read. */
const WALKS: Readonly<Record<string, readonly ModuleSpec[]>> = {
  companies: [ACCOUNTS],
  // Contacts first: they are the customers a business already won, and a lead with the same email then joins one.
  contacts: [CONTACTS, LEADS],
  opportunities: [DEALS],
  tasks: [TASKS, NOTES, CONTACT_ABOUT, LEAD_ABOUT],
  calls: [CALLS],
  appointments: [EVENTS],
};

/** The modules whose records can carry files, and what each one is here. */
const FILE_PARENTS: readonly ModuleSpec[] = [CONTACTS, LEADS, ACCOUNTS, DEALS];

/** What the source's own objects are, by module, for a relationship to point at. */
const OBJECT_OF_MODULE: Readonly<Record<string, { objectType: string; category: string }>> = {
  Leads: { objectType: 'lead', category: 'contacts' },
  Contacts: { objectType: 'contact', category: 'contacts' },
  Accounts: { objectType: 'account', category: 'companies' },
  Deals: { objectType: 'deal', category: 'opportunities' },
};

/** The one calendar Zoho's meetings land on: Zoho has no calendars, only meetings on people's own. */
const MEETINGS_CALENDAR_ID = 'zoho-meetings';

/**
 * Zoho's field types, as the canonical ones. Anything missing here — a lookup, a subform, a file upload — has no
 * honest shape on a customer field, and is said so in the scan rather than flattened into text.
 */
const FIELD_TYPES: Readonly<Record<string, string>> = {
  text: 'text',
  textarea: 'long_text',
  email: 'email',
  phone: 'phone',
  website: 'url',
  integer: 'number',
  bigint: 'number',
  double: 'number',
  decimal: 'number',
  percent: 'number',
  currency: 'money',
  date: 'date',
  datetime: 'datetime',
  boolean: 'boolean',
  picklist: 'choice',
  multiselectpicklist: 'multi_choice',
  autonumber: 'text',
  formula: 'text',
};

/** The modules whose custom fields come across, and what kind of record each one's fields are on here. */
const CUSTOM_FIELD_MODULES: readonly {
  module: string;
  appliesTo: 'contact' | 'company' | 'lead';
}[] = [
  { module: 'Contacts', appliesTo: 'contact' },
  { module: 'Leads', appliesTo: 'contact' },
  { module: 'Accounts', appliesTo: 'company' },
  { module: 'Deals', appliesTo: 'lead' },
];

class ZohoError extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** What it means here: `unauthorized`, `forbidden`, `rate_limited`, `not_found`, `token_expired`, `http_error`. */
    readonly code: string,
    /** Zoho's own code, such as `NO_PERMISSION` or `OAUTH_SCOPE_MISMATCH`. */
    readonly zohoCode?: string,
  ) {
    super(message);
    this.name = 'ZohoError';
  }
}

const checksum = (v: unknown) =>
  createHash('sha256')
    .update(JSON.stringify(v ?? null))
    .digest('hex');

const asString = (v: unknown): string | null =>
  typeof v === 'string' && v.trim() ? v.trim() : typeof v === 'number' ? String(v) : null;

const asDate = (v: unknown): Date | null => {
  if (typeof v !== 'string' || !v.trim()) return null;
  const d = new Date(v);
  return Number.isFinite(d.getTime()) ? d : null;
};

/**
 * A day with no time ("2026-05-01") as a moment that is that day everywhere a business is likely to be: noon UTC.
 * Midnight UTC would be the evening before in every American time zone.
 */
const dayAsMoment = (v: unknown): string | null => {
  const s = asString(v);
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return `${s}T12:00:00.000Z`;
  return asDate(s)?.toISOString() ?? null;
};

const asDay = (v: unknown): string | null => {
  const s = asString(v);
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  return null;
};

/** A lookup's id, from `{ id, name }`, which is how Zoho sends every link to another record. */
const idOf = (v: unknown): string | null =>
  asString((v as Record<string, unknown> | null | undefined)?.['id']);
const nameOf = (v: unknown): string | null =>
  asString((v as Record<string, unknown> | null | undefined)?.['name']);

/** Money over there is a number of currency units; here it is whole cents. */
const cents = (v: unknown): number => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? Math.max(0, Math.round(n * 100)) : 0;
};

const ENTITIES: Readonly<Record<string, string>> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  '#39': '’',
  apos: '’',
};

/**
 * Plain words from a note that may have been written in Zoho's rich editor. Tags are taken out until none are
 * left (one pass can leave a tag behind when two are nested), and entities are read once, in one pass, so
 * "&amp;lt;" stays the "&lt;" somebody typed. The result is text, shown as text.
 */
export function zohoText(v: unknown): string {
  const s = typeof v === 'string' ? v : '';
  if (!/<[a-z!/][^>]*>/i.test(s)) return s.trim();
  let text = s.replace(/<\s*br\s*\/?>/gi, '\n').replace(/<\/\s*(p|div|li|h[1-6])\s*>/gi, '\n');
  for (let before = ''; before !== text;) {
    before = text;
    text = text.replace(/<[^<>]*>/g, '');
  }
  return text
    .replace(/&(nbsp|amp|lt|gt|quot|#39|apos);/g, (_m, e: string) => ENTITIES[e] ?? '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const STAGE_KIND = (name: string, forecast?: string | null): 'open' | 'won' | 'lost' => {
  const f = (forecast ?? '').toLowerCase();
  if (f.includes('won')) return 'won';
  if (f.includes('lost')) return 'lost';
  const n = name.toLowerCase();
  if (/\b(won|closed[\s-]*won)\b/.test(n)) return 'won';
  if (/\b(lost|closed[\s-]*lost|dead)\b/.test(n)) return 'lost';
  return 'open';
};

/** Everything a list walk adds to a payload, under one key Zoho never uses. */
interface Added {
  /** The person this hangs off here, worked out from the record and whatever it is attached to. */
  customer?: { readonly type: 'contact' | 'lead'; readonly id: string } | null;
  /** What it was attached to in Zoho when that was not a person: said in the record's own words. */
  about?: string | null;
  /** The deal or the account it hangs off in Zoho, which are a lead and a company here. */
  deal?: string | null;
  account?: string | null;
  pipeline?: string | null;
  stage?: string | null;
  stageKind?: 'open' | 'won' | 'lost' | null;
  /** A file's download address, and what it belongs to. */
  url?: string | null;
  parentType?: string | null;
  parentId?: string | null;
}
const ADDED = '_hfos';
const added = (p: Record<string, unknown>): Added => (p[ADDED] ?? {}) as Added;

interface FieldMeta {
  readonly api_name: string;
  readonly field_label?: string;
  readonly display_label?: string;
  readonly data_type?: string;
  readonly custom_field?: boolean;
  readonly id?: string;
  readonly pick_list_values?: readonly Record<string, unknown>[];
}

interface Pipeline {
  readonly key: string;
  readonly name: string;
  readonly isDefault: boolean;
  readonly stages: readonly { name: string; kind: 'open' | 'won' | 'lost'; position: number }[];
}

/** Where a walk has got to: which module, and where in it. */
interface WalkCursor {
  m?: number;
  token?: string;
  page?: number;
  restarts?: number;
}

export function createZohoAdapter(config: ZohoConfig): CrmSourceAdapter {
  const apiOf = (connection: SourceConnection) =>
    ZOHO_DATA_CENTERS[dataCenterOfAccount(connection.externalAccountId)]!.api;

  /** One request, once. A 204 is Zoho's way of saying "nothing here", and reads as an empty answer. */
  const callOnce = async <T>(
    connection: SourceConnection,
    path: string,
    init?: { readonly timeoutMs?: number; readonly headers?: Record<string, string> },
  ): Promise<T> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), init?.timeoutMs ?? 30_000);
    try {
      const res = await fetch(`${apiOf(connection)}${API_PATH}${path}`, {
        method: 'GET',
        headers: {
          authorization: `Zoho-oauthtoken ${connection.accessToken}`,
          accept: 'application/json',
          ...(init?.headers ?? {}),
        },
        signal: controller.signal,
      });
      if (res.status === 204 || res.status === 304) return {} as T;
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        let zohoCode: string | undefined;
        let message = '';
        try {
          const body = JSON.parse(text) as { code?: string; message?: string };
          zohoCode = body.code;
          message = body.message ?? '';
        } catch {
          message = text.slice(0, 200);
        }
        // Zoho says how many credits are left once half the day's are gone. None left is a wait of hours.
        if (
          (res.status === 429 || zohoCode === 'TOO_MANY_REQUESTS') &&
          res.headers.get('x-api-credits-remaining')?.trim() === '0'
        )
          throw new SourceRateLimitError(
            'Zoho’s API allowance for today is used up. The move carries on when Zoho lets it.',
            OUT_OF_CREDITS_WAIT_MS,
          );
        const code =
          res.status === 429 || zohoCode === 'TOO_MANY_REQUESTS'
            ? 'rate_limited'
            : zohoCode === 'EXPIRED_VALUE' || zohoCode === 'TOKEN_BOUND_DATA_MISMATCH'
              ? 'token_expired'
              : zohoCode === 'NO_PERMISSION' ||
                  zohoCode === 'OAUTH_SCOPE_MISMATCH' ||
                  res.status === 403
                ? 'forbidden'
                : res.status === 401
                  ? 'unauthorized'
                  : res.status === 404 ||
                      zohoCode === 'INVALID_MODULE' ||
                      zohoCode === 'INVALID_URL_PATTERN'
                    ? 'not_found'
                    : 'http_error';
        throw new ZohoError(
          `Zoho answered ${res.status}${zohoCode ? ` ${zohoCode}` : ''}${message ? `: ${message.slice(0, 200)}` : ''}`,
          res.status,
          code,
          zohoCode,
        );
      }
      return (await res.json()) as T;
    } finally {
      clearTimeout(timer);
    }
  };

  /**
   * One GET, waiting out Zoho's limits rather than failing on them. Zoho says "too many requests" without saying
   * for how long, so the wait grows with each try. A dropped or timed-out request is asked again a couple of
   * times too: every request here is a read, so asking twice changes nothing over there.
   */
  const call = async <T>(
    connection: SourceConnection,
    path: string,
    init?: { readonly timeoutMs?: number; readonly headers?: Record<string, string> },
  ): Promise<T> => {
    for (let attempt = 1; ; attempt++) {
      try {
        return await callOnce<T>(connection, path, init);
      } catch (e) {
        if (e instanceof SourceRateLimitError) throw e;
        const err = e as ZohoError;
        const dropped = !(e instanceof ZohoError) || [500, 502, 503, 504].includes(err.status);
        if (dropped && attempt < NETWORK_TRIES) {
          await new Promise((r) => setTimeout(r, 2_000 * attempt));
          continue;
        }
        if (err.code !== 'rate_limited') throw e;
        if (attempt >= RATE_LIMIT_TRIES)
          throw new SourceRateLimitError(
            'Zoho asked us to slow down. The move carries on in a few minutes.',
            BUSY_WAIT_MS,
          );
        await new Promise((r) => setTimeout(r, 2_000 * attempt));
      }
    }
  };

  /** Every item through `fn`, at most a few at a time, in the order given. */
  const inPool = async <T, R>(items: readonly T[], fn: (item: T) => Promise<R>): Promise<R[]> => {
    const out: R[] = new Array(items.length);
    let next = 0;
    const lanes = Array.from({ length: Math.min(CONCURRENCY, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]!);
      }
    });
    await Promise.all(lanes);
    return out;
  };

  // ---------- what the account is shaped like, remembered between pages ----------

  const metaCache = new Map<string, { at: number; fields: Map<string, FieldMeta> | null }>();
  /**
   * A module's fields, by API name, or null when this sign-in may not read them. Zoho refuses a request that
   * names a field the module has not got, so the walks ask only for fields this account really has.
   */
  const moduleFields = async (
    connection: SourceConnection,
    module: string,
  ): Promise<Map<string, FieldMeta> | null> => {
    const key = `${connection.id}:${module}`;
    const hit = metaCache.get(key);
    if (hit && Date.now() - hit.at < META_TTL_MS) return hit.fields;
    let fields: Map<string, FieldMeta> | null = null;
    try {
      const body = await call<{ fields?: FieldMeta[] }>(
        connection,
        `/settings/fields?module=${encodeURIComponent(module)}`,
      );
      fields = new Map((body.fields ?? []).filter((f) => f.api_name).map((f) => [f.api_name, f]));
    } catch (e) {
      const err = e as ZohoError;
      if (!['forbidden', 'unauthorized', 'not_found'].includes(err.code)) throw e;
    }
    if (metaCache.size > 500) metaCache.clear();
    metaCache.set(key, { at: Date.now(), fields });
    return fields;
  };

  /** The custom fields with a home here: on a person, of a type a customer field can hold. */
  const customFieldsOf = (fields: Map<string, FieldMeta> | null): FieldMeta[] =>
    [...(fields?.values() ?? [])].filter(
      (f) => f.custom_field === true && FIELD_TYPES[f.data_type ?? ''] !== undefined,
    );

  /**
   * The Deals module's pipelines and their stages. A Zoho org with pipelines turned on has a Pipeline pick list
   * whose every value maps to its own stages; one without has only the Stage pick list, which becomes one
   * pipeline called Deals. A stage's kind comes from its forecast type ("Closed Won") where Zoho gives one.
   */
  const pipelinesOf = async (connection: SourceConnection): Promise<Pipeline[]> => {
    const fields = await moduleFields(connection, 'Deals');
    const stageOf = (v: Record<string, unknown>, i: number) => {
      const name = (asString(v['display_value']) ?? asString(v['actual_value']) ?? `Stage ${i + 1}`)
        .slice(0, 60)
        .trim();
      return {
        name,
        kind: STAGE_KIND(name, asString(v['forecast_type'])),
        position: Number(v['sequence_number'] ?? i) || i,
      };
    };
    const allStages = ((fields?.get('Stage')?.pick_list_values ?? []) as Record<string, unknown>[])
      .map(stageOf)
      .filter((s) => s.name);
    const values = (fields?.get('Pipeline')?.pick_list_values ?? []) as Record<string, unknown>[];
    const pipelines: Pipeline[] = values
      .map((v, i) => {
        const name = (asString(v['display_value']) ?? asString(v['actual_value']) ?? '').trim();
        const maps = Array.isArray(v['maps']) ? (v['maps'] as Record<string, unknown>[]) : [];
        return {
          key: pipelineKey(name),
          name: name.slice(0, 80),
          isDefault: v['default'] === true || i === 0,
          stages: maps.length ? maps.map(stageOf).filter((s) => s.name) : allStages,
        };
      })
      .filter((p) => p.name);
    if (pipelines.length > 0) {
      // Only one is the default, whatever the pick list says.
      const firstDefault = pipelines.findIndex((p) => p.isDefault && p !== pipelines[0]);
      return pipelines.map((p, i) => ({
        ...p,
        isDefault: firstDefault >= 0 ? i === firstDefault : i === 0,
      }));
    }
    return [{ key: pipelineKey('Deals'), name: 'Deals', isDefault: true, stages: allStages }];
  };

  // ---------- who a record is about ----------

  interface DealPeople {
    readonly name: string;
    readonly contact: string | null;
    readonly account: string | null;
  }
  const dealCache = new Map<string, DealPeople | null>();
  const accountCache = new Map<string, string | null>();
  const remember = <V>(cache: Map<string, V>, key: string, value: V) => {
    if (cache.size > 20_000) cache.clear();
    cache.set(key, value);
  };

  /**
   * An account's first contact, oldest first. Only for a call or a meeting on an account: those need a person
   * here, and a company has none of its own to give them.
   */
  const accountContact = async (
    connection: SourceConnection,
    accountId: string,
  ): Promise<string | null> => {
    const key = `${connection.id}:${accountId}`;
    if (accountCache.has(key)) return accountCache.get(key) ?? null;
    let found: string | null = null;
    try {
      const body = await call<{ data?: Record<string, unknown>[] }>(
        connection,
        `/Accounts/${encodeURIComponent(accountId)}/Contacts?fields=id,Full_Name&per_page=1&sort_by=Created_Time&sort_order=asc`,
      );
      found = asString(body.data?.[0]?.['id']);
    } catch (e) {
      if (!['forbidden', 'not_found'].includes((e as ZohoError).code)) throw e;
    }
    remember(accountCache, key, found);
    return found;
  };

  /** Each of these deals' name, contact and account, a hundred at a time, remembered. */
  const dealPeople = async (connection: SourceConnection, dealIds: readonly string[]) => {
    const missing = [...new Set(dealIds)].filter((id) => !dealCache.has(`${connection.id}:${id}`));
    for (let i = 0; i < missing.length; i += IDS_PER_REQUEST) {
      const ids = missing.slice(i, i + IDS_PER_REQUEST);
      let rows: Record<string, unknown>[] = [];
      try {
        const body = await call<{ data?: Record<string, unknown>[] }>(
          connection,
          `/Deals?ids=${ids.map(encodeURIComponent).join(',')}&fields=Deal_Name,Contact_Name,Account_Name`,
        );
        rows = body.data ?? [];
      } catch (e) {
        if (!['forbidden', 'not_found'].includes((e as ZohoError).code)) throw e;
      }
      for (const row of rows) {
        const id = asString(row['id']);
        if (!id) continue;
        remember(dealCache, `${connection.id}:${id}`, {
          name: asString(row['Deal_Name']) ?? 'Untitled',
          contact: idOf(row['Contact_Name']),
          account: idOf(row['Account_Name']),
        });
      }
      for (const id of ids)
        if (!dealCache.has(`${connection.id}:${id}`))
          remember(dealCache, `${connection.id}:${id}`, null);
    }
  };

  /** What a task, call, meeting or note hangs off in Zoho: the module and the record. */
  const attachedTo = (p: Record<string, unknown>) => {
    const parent = p['Parent_Id'] as Record<string, unknown> | null | undefined;
    if (parent && typeof parent === 'object')
      return {
        module: asString((parent['module'] as Record<string, unknown> | undefined)?.['api_name']),
        id: asString(parent['id']),
        name: asString(parent['name']),
      };
    return {
      module: asString(p['$se_module']),
      id: idOf(p['What_Id']),
      name: nameOf(p['What_Id']),
    };
  };

  /**
   * Who and what a task, call, meeting or note is about. Zoho puts a contact in `Who_Id` and anything else in
   * `What_Id` with its module beside it; a note has `Parent_Id` with the module inside.
   *
   * A deal is a lead here and an account a company, and a task or a note sits on them directly — and on the
   * deal's contact too, so it shows on the customer as well. A call and a meeting belong to a person only, so
   * `needPerson` finds one for them: the deal's contact, or the account's first contact.
   */
  const customerFor = async (
    connection: SourceConnection,
    p: Record<string, unknown>,
    needPerson: boolean,
  ): Promise<Pick<Added, 'customer' | 'about' | 'deal' | 'account'>> => {
    const who = idOf(p['Who_Id']);
    const target = attachedTo(p);
    const out: Pick<Added, 'customer' | 'about' | 'deal' | 'account'> = {
      customer: who ? { type: 'contact', id: who } : null,
      about: null,
      deal: null,
      account: null,
    };
    if (!target.id) {
      // A meeting can name its people only as participants.
      if (!out.customer && Array.isArray(p['Participants']))
        for (const one of p['Participants'] as Record<string, unknown>[]) {
          const kind = (asString(one['type']) ?? '').toLowerCase();
          const id = asString(one['participant']);
          if (id && (kind === 'contact' || kind === 'lead')) {
            out.customer = { type: kind, id };
            break;
          }
        }
      return out;
    }
    switch (target.module) {
      case 'Contacts':
        out.customer ??= { type: 'contact', id: target.id };
        break;
      case 'Leads':
        out.customer ??= { type: 'lead', id: target.id };
        break;
      case 'Deals': {
        await dealPeople(connection, [target.id]);
        const deal = dealCache.get(`${connection.id}:${target.id}`);
        out.deal = target.id;
        out.about = `On the deal “${deal?.name ?? target.name ?? 'Untitled'}”`;
        if (!out.customer && deal?.contact) out.customer = { type: 'contact', id: deal.contact };
        if (!out.customer && needPerson && deal?.account) {
          const first = await accountContact(connection, deal.account);
          if (first) out.customer = { type: 'contact', id: first };
        }
        break;
      }
      case 'Accounts': {
        out.account = target.id;
        if (!out.customer && needPerson) {
          const first = await accountContact(connection, target.id);
          if (first) out.customer = { type: 'contact', id: first };
          out.about = `About ${target.name ?? 'the company'}`;
        }
        break;
      }
      default:
        break;
    }
    return out;
  };

  // ---------- reading records a page at a time ----------

  /**
   * One page of a module. Zoho pages by `page` for its first 2,000 records and by `page_token` after that, and
   * the two cannot be mixed, so the walk follows `next_page_token` whenever Zoho hands one back and counts pages
   * otherwise. A token lasts a day and is bound to the question it answered: one that has run out sends the walk
   * back to the top, which re-reads what is already here and loses nothing (the source mapping skips it).
   */
  const modulePage = async (
    connection: SourceConnection,
    spec: ModuleSpec,
    cursor: WalkCursor,
    options: ListOptions,
  ): Promise<{ records: Record<string, unknown>[]; next: WalkCursor | null }> => {
    const meta = await moduleFields(connection, spec.module);
    const standard = meta ? spec.fields.filter((f) => meta.has(f)) : [...spec.fields];
    const custom = spec.customValues ? customFieldsOf(meta).map((f) => f.api_name) : [];
    const all = [...new Set(['id', ...standard, ...custom])];
    const chunks: string[][] = [];
    for (let i = 0; i < all.length; i += MAX_FIELDS) chunks.push(all.slice(i, i + MAX_FIELDS));
    const perPage = chunks.length > 1 ? IDS_PER_REQUEST : PER_PAGE;

    const params = new URLSearchParams({ fields: chunks[0]!.join(','), per_page: String(perPage) });
    if (cursor.token) params.set('page_token', cursor.token);
    else if (cursor.page && cursor.page > 1) params.set('page', String(cursor.page));
    // A converted lead is the contact it became, which the Contacts walk brings.
    if (spec.module === 'Leads') params.set('converted', 'false');
    const headers: Record<string, string> = {};
    // Zoho reads this as ISO 8601 to the second.
    if (options.changedSince)
      headers['If-Modified-Since'] = options.changedSince
        .toISOString()
        .replace(/\.\d{3}Z$/, '+00:00');

    let body: {
      data?: Record<string, unknown>[];
      info?: { more_records?: boolean; next_page_token?: string | null; page?: number };
    };
    try {
      body = await call(connection, `/${spec.module}?${params.toString()}`, { headers });
    } catch (e) {
      const err = e as ZohoError;
      if (err.code === 'token_expired' && (cursor.restarts ?? 0) < 2)
        return { records: [], next: { restarts: (cursor.restarts ?? 0) + 1 } };
      // Zoho reads no further than 100,000 records of one module through this list.
      if (err.zohoCode === 'PAGINATION_LIMIT_EXCEEDED') return { records: [], next: null };
      throw e;
    }
    const rows = body.data ?? [];

    // The rest of the fields, for a module with more than one request may name.
    if (chunks.length > 1 && rows.length > 0) {
      const byId = new Map(rows.map((r) => [asString(r['id']) ?? '', r]));
      const ids = [...byId.keys()].filter(Boolean);
      for (const chunk of chunks.slice(1)) {
        const extra = await call<{ data?: Record<string, unknown>[] }>(
          connection,
          `/${spec.module}?ids=${ids.map(encodeURIComponent).join(',')}&fields=${['id', ...chunk].join(',')}`,
        );
        for (const r of extra.data ?? []) {
          const into = byId.get(asString(r['id']) ?? '');
          if (into) Object.assign(into, r);
        }
      }
    }

    const more = body.info?.more_records === true && rows.length > 0;
    const next: WalkCursor | null = !more
      ? null
      : body.info?.next_page_token
        ? { token: body.info.next_page_token }
        : { page: (cursor.page ?? body.info?.page ?? 1) + 1 };
    return { records: rows, next };
  };

  const toRecord = (
    spec: ModuleSpec,
    raw: Record<string, unknown>,
    options: ListOptions,
  ): SourceRecord | null => {
    const id = asString(raw['id']);
    if (!id) return null;
    if (spec.keep && !spec.keep(raw)) return null;
    const updatedAt = asDate(raw['Modified_Time']);
    // The watermark is where the first import stops and the catch-up starts, so a record changed while we read
    // is picked up by exactly one of the two.
    if (options.until && updatedAt && updatedAt > options.until) return null;
    if (options.changedSince && updatedAt && updatedAt <= options.changedSince) return null;
    return {
      objectType: spec.objectType,
      objectId: id,
      sourceCreatedAt: asDate(raw['Created_Time']),
      sourceUpdatedAt: updatedAt,
      payload: raw,
    };
  };

  /** A walk across one or more modules, in order, with whatever each record needs worked out beside it. */
  const walk = async (
    connection: SourceConnection,
    specs: readonly ModuleSpec[],
    options: ListOptions,
    enrich?: (spec: ModuleSpec, records: SourceRecord[]) => Promise<void>,
  ): Promise<SourcePage> => {
    const cursor = (options.cursor ?? {}) as WalkCursor;
    const m = cursor.m ?? 0;
    const spec = specs[m];
    if (!spec) return { records: [], cursor: null, done: true };
    const { records: rows, next } = await modulePage(connection, spec, cursor, options);
    const records = rows
      .map((r) => toRecord(spec, r, options))
      .filter((r): r is SourceRecord => !!r);
    if (enrich && records.length > 0) await enrich(spec, records);
    let highWaterAt: Date | null = null;
    for (const r of records)
      if (r.sourceUpdatedAt && (!highWaterAt || r.sourceUpdatedAt > highWaterAt))
        highWaterAt = r.sourceUpdatedAt;
    const nextCursor = next ? { ...next, m } : m + 1 < specs.length ? { m: m + 1 } : null;
    return { records, cursor: nextCursor, highWaterAt, done: nextCursor === null };
  };

  /** Who each activity is about, written into its payload so the mapper never has to ask. */
  const enrichActivities = async (
    connection: SourceConnection,
    records: SourceRecord[],
    needPerson: boolean,
  ) => {
    // Every deal on the page in one go, rather than one request per task.
    const dealIds = records
      .map((r) => attachedTo(r.payload))
      .filter((t) => t.module === 'Deals' && t.id)
      .map((t) => t.id!);
    if (dealIds.length) await dealPeople(connection, dealIds);
    await inPool(records, async (r) => {
      const found = await customerFor(connection, r.payload, needPerson);
      (r.payload as Record<string, unknown>)[ADDED] = { ...added(r.payload), ...found };
    });
  };

  /** Which pipeline and stage each deal is in, and who and what it is for. */
  const enrichDeals = async (connection: SourceConnection, records: SourceRecord[]) => {
    const pipelines = await pipelinesOf(connection);
    const byKey = new Map(pipelines.map((p) => [p.key, p]));
    const fallback = pipelines.find((p) => p.isDefault) ?? pipelines[0]!;
    for (const r of records) {
      const p = r.payload;
      const named = nameOf(p['Pipeline']) ?? asString(p['Pipeline']);
      const pipeline = (named && byKey.get(pipelineKey(named))) || fallback;
      const stage = asString(p['Stage']) ?? '';
      const known = pipeline.stages.find((s) => s.name.toLowerCase() === stage.toLowerCase());
      const contact = idOf(p['Contact_Name']);
      (p as Record<string, unknown>)[ADDED] = {
        pipeline: pipeline.key,
        stage: stage || null,
        stageKind: known?.kind ?? (stage ? STAGE_KIND(stage) : 'open'),
        customer: contact ? { type: 'contact', id: contact } : null,
        account: idOf(p['Account_Name']),
      } satisfies Added;
    }
  };

  /**
   * Files, read record by record: Zoho lists a record's attachments only through the record. One page is a page
   * of records from one module, and each of them is asked for its files, a few at a time.
   */
  const filePage = async (
    connection: SourceConnection,
    options: ListOptions,
  ): Promise<SourcePage> => {
    const cursor = (options.cursor ?? {}) as WalkCursor;
    const m = cursor.m ?? 0;
    const spec = FILE_PARENTS[m];
    if (!spec) return { records: [], cursor: null, done: true };
    const idsOnly: ModuleSpec = { ...spec, fields: ['Created_Time'], customValues: false };
    const { records: parents, next } = await modulePage(
      connection,
      idsOnly,
      cursor,
      // Every record can have a file, whenever it was changed: the parents are not filtered by time.
      { ...options, changedSince: null, until: null },
    );
    const api = apiOf(connection);
    const lists = await inPool(parents, async (parent) => {
      const parentId = asString(parent['id']);
      if (!parentId) return [];
      try {
        const body = await call<{ data?: Record<string, unknown>[] }>(
          connection,
          `/${spec.module}/${encodeURIComponent(parentId)}/Attachments?fields=id,File_Name,Size,Created_Time,Modified_Time,Owner`,
        );
        return (body.data ?? []).map((a) => ({ parentId, a }));
      } catch (e) {
        if (['forbidden', 'not_found'].includes((e as ZohoError).code)) return [];
        throw e;
      }
    });
    const records: SourceRecord[] = [];
    for (const { parentId, a } of lists.flat()) {
      const id = asString(a['id']);
      if (!id) continue;
      const createdAt = asDate(a['Created_Time']);
      if (options.until && createdAt && createdAt > options.until) continue;
      if (options.changedSince && createdAt && createdAt <= options.changedSince) continue;
      records.push({
        objectType: 'attachment',
        objectId: id,
        parentObjectId: parentId,
        sourceCreatedAt: createdAt,
        sourceUpdatedAt: asDate(a['Modified_Time']),
        payload: {
          ...a,
          [ADDED]: {
            url: `${api}${API_PATH}/${spec.module}/${encodeURIComponent(parentId)}/Attachments/${encodeURIComponent(id)}`,
            parentType: spec.objectType,
            parentId,
          } satisfies Added,
        },
      });
    }
    const nextCursor = next ? { ...next, m } : m + 1 < FILE_PARENTS.length ? { m: m + 1 } : null;
    return { records, cursor: nextCursor, done: nextCursor === null };
  };

  // ---------- counting ----------

  /** A module's record count, from Zoho's own count. */
  const countOf = async (connection: SourceConnection, module: string): Promise<number> => {
    const body = await call<{ count?: number }>(connection, `/${module}/actions/count`, {
      timeoutMs: 15_000,
    });
    return Number(body.count ?? 0) || 0;
  };

  interface Probe {
    capability: MigrationCapability;
    count: number;
    quality: CountQuality;
    note?: string | null;
    findings?: SourceFinding[];
  }

  const refused = (label: string): Probe => ({
    capability: 'not_available',
    count: 0,
    quality: 'permission_limited',
    note: 'This sign-in was not allowed to see it.',
    findings: [
      {
        code: 'access.scope_missing',
        capability: 'not_available',
        severity: 'action',
        summary: `Zoho would not let us read ${label.toLowerCase()}.`,
        whatImports: 'Nothing from this category.',
        whatChanges:
          'The count is unknown, not zero: we asked and were refused, so we will not pretend there is nothing there.',
        recommendedAction:
          'In Zoho, the person who signed in needs a profile that can see this (an Administrator sees everything). Connect Zoho again signed in as someone who can, then look again.',
      },
    ],
  });

  /** Counting one category. A refusal is reported as one; anything else unexpected is thrown. */
  const probe = async (connection: SourceConnection, category: string): Promise<Probe> => {
    const label = migrationCategory(category)?.label ?? category;
    try {
      switch (category) {
        case 'users': {
          const body = await call<{ users?: unknown[]; info?: { more_records?: boolean } }>(
            connection,
            `/users?type=AllUsers&per_page=${PER_PAGE}`,
          );
          return {
            capability: 'ready',
            count: body.users?.length ?? 0,
            quality: body.info?.more_records ? 'estimated' : 'complete',
          };
        }
        case 'custom_fields': {
          let count = 0;
          let readable = false;
          const unhoused: string[] = [];
          for (const { module } of CUSTOM_FIELD_MODULES) {
            const fields = await moduleFields(connection, module);
            if (!fields) continue;
            readable = true;
            count += customFieldsOf(fields).length;
            for (const f of fields.values())
              if (f.custom_field === true && FIELD_TYPES[f.data_type ?? ''] === undefined)
                unhoused.push(f.field_label ?? f.api_name);
          }
          if (!readable) return refused(label);
          const findings: SourceFinding[] = [];
          if (unhoused.length)
            findings.push({
              code: 'zoho.custom_field_type',
              capability: 'needs_review',
              severity: 'review',
              summary: `${unhoused.length} custom field${unhoused.length === 1 ? ' is' : 's are'} a kind HandsFreeOS has no field for (lookups, subforms, file uploads).`,
              whatImports: 'Every other custom field and its values.',
              whatChanges: `${unhoused.slice(0, 5).join(', ')}${unhoused.length > 5 ? ' and others' : ''} stay in Zoho. Their values are kept with each record, so nothing is lost if we add a home later.`,
              affectedCount: unhoused.length,
            });
          return { capability: 'ready', count, quality: 'complete', findings };
        }
        case 'tags': {
          const names = new Set<string>();
          let readable = false;
          for (const module of ['Contacts', 'Leads', 'Accounts']) {
            try {
              const body = await call<{ tags?: { name?: string }[] }>(
                connection,
                `/settings/tags?module=${module}`,
              );
              readable = true;
              for (const t of body.tags ?? []) if (t.name) names.add(t.name.toLowerCase());
            } catch (e) {
              if (!['forbidden', 'not_found'].includes((e as ZohoError).code)) throw e;
            }
          }
          return readable
            ? { capability: 'ready', count: names.size, quality: 'complete' }
            : refused(label);
        }
        case 'pipelines': {
          const fields = await moduleFields(connection, 'Deals');
          if (!fields) return refused(label);
          const pipelines = await pipelinesOf(connection);
          return { capability: 'ready', count: pipelines.length, quality: 'complete' };
        }
        case 'conversations':
          return {
            capability: 'ready',
            count: 0,
            quality: 'complete',
            note: 'Zoho keeps calls on the customer rather than in threads, so there are no threads to bring. Calls still come.',
          };
        case 'calendars': {
          await countOf(connection, 'Events');
          return {
            capability: 'ready',
            count: 1,
            quality: 'complete',
            note: 'Zoho has no calendars of its own. Its meetings land on one calendar made for them, as a draft.',
          };
        }
        case 'files':
          return {
            capability: 'ready',
            count: 0,
            quality: 'not_enumerable',
            note: 'Zoho lists files only one record at a time, so the number arrives as the customers, companies and deals are read.',
          };
        default: {
          const specs = WALKS[category];
          if (!specs) return { capability: 'not_in_release', count: 0, quality: 'unknown' };
          let count = 0;
          let quality: CountQuality = 'complete';
          let readable = 0;
          for (const spec of specs) {
            if (spec.uncounted) continue;
            try {
              count += await countOf(connection, spec.module);
              readable += 1;
            } catch (e) {
              const err = e as ZohoError;
              if (err.code === 'forbidden' || err.code === 'unauthorized') {
                quality = 'permission_limited';
                continue;
              }
              // Some modules (Notes, on some plans) have no count: they are read and counted as they come.
              if (err.status === 400 || err.code === 'not_found') {
                quality = 'estimated';
                readable += 1;
                continue;
              }
              throw e;
            }
          }
          if (readable === 0) return refused(label);
          return { capability: 'ready', count, quality };
        }
      }
    } catch (e) {
      const err = e as ZohoError;
      if (err.code === 'forbidden' || err.code === 'unauthorized') return refused(label);
      if (err.code === 'not_found')
        return {
          capability: 'not_available',
          count: 0,
          quality: 'not_enumerable',
          note: 'This Zoho account has no way to list these.',
        };
      throw e;
    }
  };

  /** The categories this adapter reads, in the order the scan shows them. */
  const CATEGORIES = [
    'users',
    'custom_fields',
    'tags',
    'companies',
    'contacts',
    'pipelines',
    'opportunities',
    'tasks',
    'conversations',
    'calls',
    'calendars',
    'appointments',
    'files',
  ] as const;

  const supportOf = (category: string, capability: MigrationCapability): CategorySupport => ({
    category,
    capability,
    requiredScopes: ZOHO_SCOPES[category] ?? [],
    missingScopes: [],
    countQuality: category === 'files' ? 'not_enumerable' : 'unknown',
    incremental: !!WALKS[category],
    webhooks: false,
    stableIds: true,
    timestamps: { created: true, updated: true, deleted: false },
    mediaUrlTtlSeconds: null,
    limitations:
      category === 'files'
        ? [
            'Zoho lists files one record at a time, and only files: a link attached in Zoho stays there.',
          ]
        : undefined,
  });

  /** The sign-in's own token calls, at one data center. Zoho answers an error with a 200 and `error` in it. */
  const tokenCall = async (
    dc: string,
    params: Record<string, string>,
  ): Promise<{
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    api_domain?: string;
    error?: string;
  }> => {
    const res = await fetch(`${ZOHO_DATA_CENTERS[dc]!.accounts}/oauth/v2/token`, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        accept: 'application/json',
      },
      body: new URLSearchParams(params).toString(),
    });
    const body = (await res.json().catch(() => ({}))) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      api_domain?: string;
      error?: string;
    };
    if (!res.ok && !body.error) body.error = `http_${res.status}`;
    return body;
  };

  return {
    system: SYSTEM,
    adapterVersion: ZOHO_ADAPTER_VERSION,
    requestedScopes: ZOHO_ALL_SCOPES,

    authorizeUrl({ state, redirectUri }) {
      if (!config.configured)
        throw new ZohoError(
          'The Zoho CRM app is not set up on this server.',
          500,
          'not_configured',
        );
      const params = new URLSearchParams({
        response_type: 'code',
        client_id: config.clientId,
        scope: ZOHO_ALL_SCOPES.join(','),
        redirect_uri: redirectUri,
        // A refresh token, every time: an import outlives the hour an access token lasts.
        access_type: 'offline',
        prompt: 'consent',
        state,
      });
      return `${AUTHORIZE_URL}?${params.toString()}`;
    },

    async exchangeCode(input) {
      const { code, redirectUri } = input;
      const callbackParams = (input as { callbackParams?: Readonly<Record<string, string>> })
        .callbackParams;
      /**
       * The data center the callback named. Without one — a callback from before the worker passed them on —
       * each is tried in turn: a code is only known at its own data center, so the wrong one refuses it
       * without spending it.
       */
      const named = dataCenterOf(callbackParams);
      const tryAt = named ? [named] : Object.keys(ZOHO_DATA_CENTERS);
      let tokens: Awaited<ReturnType<typeof tokenCall>> | null = null;
      let dc = tryAt[0]!;
      for (const at of tryAt) {
        const body = await tokenCall(at, {
          grant_type: 'authorization_code',
          client_id: config.clientId,
          client_secret: config.clientSecret,
          redirect_uri: redirectUri,
          code,
        });
        if (body.access_token) {
          tokens = body;
          dc = at;
          break;
        }
        if (body.error && body.error !== 'invalid_code' && body.error !== 'invalid_client')
          throw new ZohoError(`Zoho would not finish the sign-in (${body.error}).`, 400, 'refused');
      }
      if (!tokens?.access_token)
        throw new ZohoError(
          'Zoho would not finish the sign-in. The code may have run out: start connecting again.',
          400,
          'refused',
        );
      const provisional: SourceConnection = {
        id: 'pending',
        system: SYSTEM,
        installKind: 'location',
        authKind: 'oauth',
        externalAccountId: `${dc}:pending`,
        scopes: ZOHO_ALL_SCOPES,
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token ?? null,
        expiresAt: tokens.expires_in ? new Date(Date.now() + tokens.expires_in * 1000) : null,
      };
      // Which org this is: the account, and the name every screen after this calls it.
      const org = await call<{ org?: Record<string, unknown>[] }>(provisional, '/org');
      const first = org.org?.[0];
      const orgId = asString(first?.['id']) ?? asString(first?.['zgid']);
      if (!orgId)
        throw new ZohoError('Zoho did not say which organization this is.', 400, 'no_org');
      return {
        ...provisional,
        externalAccountId: `${dc}:${orgId}`,
        displayName: asString(first?.['company_name']),
      };
    },

    async refresh(connection) {
      if (!connection.refreshToken)
        throw new ZohoError(
          'This connection has nothing to refresh with.',
          400,
          'no_refresh_token',
        );
      const dc = dataCenterOfAccount(connection.externalAccountId);
      // A busy moment at Zoho is not a dead sign-in, so it is asked again before giving up.
      for (let attempt = 1; ; attempt++) {
        let body: Awaited<ReturnType<typeof tokenCall>>;
        try {
          body = await tokenCall(dc, {
            grant_type: 'refresh_token',
            client_id: config.clientId,
            client_secret: config.clientSecret,
            refresh_token: connection.refreshToken,
          });
        } catch (e) {
          if (attempt < NETWORK_TRIES) {
            await new Promise((r) => setTimeout(r, 2_000 * attempt));
            continue;
          }
          throw e;
        }
        if (body.access_token)
          return {
            ...connection,
            accessToken: body.access_token,
            // Zoho keeps the refresh token; a refresh hands back only a new access token.
            refreshToken: body.refresh_token ?? connection.refreshToken,
            expiresAt: body.expires_in ? new Date(Date.now() + body.expires_in * 1000) : null,
          };
        const busy = !body.error || /too many|access denied|http_5/i.test(body.error);
        if (busy && attempt < NETWORK_TRIES) {
          await new Promise((r) => setTimeout(r, 5_000 * attempt));
          continue;
        }
        throw new ZohoError(
          `Zoho would not refresh the sign-in (${body.error ?? 'no answer'}).`,
          400,
          'reauth_required',
        );
      }
    },

    async discoverScopes(connection) {
      // A Zoho sign-in reaches one organization: the business.
      const body = await call<{ org?: Record<string, unknown>[] }>(connection, '/org');
      const org = body.org?.[0] ?? {};
      const id =
        asString(org['id']) ??
        asString(org['zgid']) ??
        (connection.externalAccountId ?? '').split(':')[1] ??
        'zoho';
      return [
        {
          externalScopeId: id,
          name: asString(org['company_name']) ?? 'This business',
          timezone: asString(org['time_zone']),
          descriptor: {
            country: asString(org['country_code']) ?? asString(org['country']),
            address: [org['street'], org['city'], org['state'], org['zip']]
              .map(asString)
              .filter(Boolean)
              .join(', '),
            phone: asString(org['phone']),
            website: asString(org['website']),
            currency: asString(org['currency']),
          },
        },
      ];
    },

    async inspectCapabilities(): Promise<CapabilityManifest> {
      // Nothing is asked here: the scan probes each category and says what came back. This is the static half.
      return {
        system: SYSTEM,
        adapterVersion: ZOHO_ADAPTER_VERSION,
        categories: CATEGORIES.filter((c) => migrationCategory(c)).map((c) =>
          supportOf(c, releaseCapability(migrationCategory(c)!.release)),
        ),
        // Zoho counts calls in credits per day and allows 5 to 25 at once; three at a time stays well inside.
        rateLimit: { requestsPerSecond: 5, burst: CONCURRENCY, dailyCap: null },
      };
    },

    async *scan(connection) {
      for (const category of CATEGORIES) {
        const cat = migrationCategory(category);
        // A category core does not have yet (files, until the shared file type lands) is not shown at all.
        if (!cat) continue;
        const ceiling = releaseCapability(cat.release);
        let result: InventoryResult;
        try {
          const p = await probe(connection, category);
          result = {
            category,
            count: p.count,
            countQuality: p.quality,
            capability: p.capability === 'not_available' ? 'not_available' : ceiling,
            notes: p.note ?? (cat.release === 'ready' ? null : (cat.releaseNote ?? null)),
            findings: p.findings ?? [],
          };
        } catch (e) {
          const err = e as ZohoError;
          result = {
            category,
            count: 0,
            countQuality: 'unknown',
            capability: ceiling,
            notes: null,
            findings: [
              {
                code: 'zoho.scan_failed',
                capability: ceiling,
                severity: 'review',
                summary: `We could not count ${cat.label.toLowerCase()} this time.`,
                whatChanges: 'Looking again usually settles it.',
                detail: {
                  message: (e as Error).message.slice(0, 200),
                  status: err.status ?? null,
                },
              },
            ],
          };
        }
        yield result;
      }
    },

    async list(connection, scope, category, options) {
      void scope;
      switch (category) {
        case 'users': {
          const page = ((options.cursor ?? {}) as WalkCursor).page ?? 1;
          const body = await call<{
            users?: Record<string, unknown>[];
            info?: { more_records?: boolean };
          }>(connection, `/users?type=AllUsers&per_page=${PER_PAGE}&page=${page}`);
          const records = (body.users ?? [])
            .map((u): SourceRecord | null => {
              const id = asString(u['id']);
              return id
                ? {
                    objectType: 'user',
                    objectId: id,
                    sourceCreatedAt: asDate(u['created_time']),
                    sourceUpdatedAt: asDate(u['Modified_Time']),
                    payload: u,
                  }
                : null;
            })
            .filter((r): r is SourceRecord => !!r);
          const more = body.info?.more_records === true && records.length > 0;
          return { records, cursor: more ? { page: page + 1 } : null, done: !more };
        }
        case 'custom_fields': {
          const records: SourceRecord[] = [];
          for (const { module, appliesTo } of CUSTOM_FIELD_MODULES) {
            const fields = await moduleFields(connection, module);
            customFieldsOf(fields).forEach((f, i) => {
              records.push({
                objectType: 'custom_field',
                objectId: `${module}.${f.api_name}`,
                payload: {
                  ...f,
                  module,
                  appliesTo,
                  // What the engine reads back when it maps a record's values (mappingContext).
                  fieldKey: f.api_name,
                  dataType: FIELD_TYPES[f.data_type ?? ''] ?? 'text',
                  position: i,
                },
              });
            });
          }
          return { records, cursor: null, done: true };
        }
        case 'tags': {
          const seen = new Set<string>();
          const records: SourceRecord[] = [];
          for (const module of ['Contacts', 'Leads', 'Accounts']) {
            let body: { tags?: Record<string, unknown>[] } = {};
            try {
              body = await call(connection, `/settings/tags?module=${module}`);
            } catch (e) {
              if (!['forbidden', 'not_found'].includes((e as ZohoError).code)) throw e;
            }
            for (const t of body.tags ?? []) {
              const name = asString(t['name']);
              const id = asString(t['id']);
              if (!name || !id || seen.has(name.toLowerCase())) continue;
              seen.add(name.toLowerCase());
              records.push({ objectType: 'tag', objectId: id, payload: t });
            }
          }
          return { records, cursor: null, done: true };
        }
        case 'pipelines': {
          const pipelines = await pipelinesOf(connection);
          return {
            records: pipelines.map((p, i) => ({
              objectType: 'pipeline',
              objectId: p.key,
              payload: { ...p, position: i },
            })),
            cursor: null,
            done: true,
          };
        }
        case 'calendars':
          return {
            records: [
              {
                objectType: 'calendar',
                objectId: MEETINGS_CALENDAR_ID,
                payload: { name: 'Meetings from Zoho CRM' },
              },
            ],
            cursor: null,
            done: true,
          };
        case 'opportunities':
          return walk(connection, WALKS['opportunities']!, options, (_spec, records) =>
            enrichDeals(connection, records),
          );
        case 'tasks':
        case 'calls':
        case 'appointments':
          return walk(connection, WALKS[category]!, options, (spec, records) =>
            // What was written about a customer is about that customer: nothing to work out. A task or a note
            // can sit on a deal or a company here; a call or a meeting needs a person.
            spec.uncounted
              ? Promise.resolve()
              : enrichActivities(connection, records, category !== 'tasks'),
          );
        case 'companies':
        case 'contacts':
          return walk(connection, WALKS[category]!, options);
        case 'files':
          return filePage(connection, options);
        default:
          // Conversations, and anything else Zoho has none of.
          return { records: [], cursor: null, done: true };
      }
    },

    async getById(connection, scope, objectType, objectId) {
      void scope;
      const module = Object.entries(OBJECT_OF_MODULE).find(
        ([, v]) => v.objectType === objectType,
      )?.[0];
      const spec = [LEADS, CONTACTS, ACCOUNTS, DEALS].find((s) => s.module === module);
      if (!spec) return null;
      const meta = await moduleFields(connection, spec.module);
      const fields = [
        'id',
        ...(meta ? spec.fields.filter((f) => meta.has(f)) : spec.fields),
        ...(spec.customValues ? customFieldsOf(meta).map((f) => f.api_name) : []),
      ].slice(0, MAX_FIELDS);
      try {
        const body = await call<{ data?: Record<string, unknown>[] }>(
          connection,
          `/${spec.module}/${encodeURIComponent(objectId)}?fields=${fields.join(',')}`,
        );
        const raw = body.data?.[0];
        return raw ? toRecord(spec, raw, {}) : null;
      } catch (e) {
        if ((e as ZohoError).code === 'not_found') return null;
        throw e;
      }
    },

    /**
     * A Zoho attachment is an API call, not a public link: without the account's token it answers 401. Only
     * Zoho's own API hosts get the token, so it can never be handed to anyone else's server.
     */
    mediaAuth(connection, scope, locator): Readonly<Record<string, string>> {
      void scope;
      let host: string;
      try {
        host = new URL(locator).origin;
      } catch {
        return {};
      }
      const ours = Object.values(ZOHO_DATA_CENTERS).some((d) => d.api === host);
      return ours ? { authorization: `Zoho-oauthtoken ${connection.accessToken}` } : {};
    },

    normalize(record, context) {
      switch (record.objectType) {
        case 'user':
          return [userEnvelope(record, context)];
        case 'custom_field':
          return [customFieldEnvelope(record, context)];
        case 'tag':
          return [tagEnvelope(record, context)];
        case 'account':
          return [companyEnvelope(record, context)];
        case 'contact':
        case 'lead':
          return [personEnvelope(record, context)];
        case 'contact_description':
        case 'lead_description':
          return aboutEnvelope(record, context);
        case 'pipeline':
          return [pipelineEnvelope(record, context)];
        case 'deal':
          return [dealEnvelope(record, context)];
        case 'task':
          return [taskEnvelope(record, context)];
        case 'note':
          return [noteEnvelope(record, context)];
        case 'call':
          return [callEnvelope(record, context)];
        case 'calendar':
          return [calendarEnvelope(record, context)];
        case 'event':
          return [eventEnvelope(record, context)];
        case 'attachment':
          return [fileEnvelope(record, context)];
        default:
          return [];
      }
    },
  };
}

/** A pipeline's id over here: its name, which is unique in Zoho's pick list and is what a deal names. */
export function pipelineKey(name: string): string {
  return `p:${name.trim().toLowerCase()}`;
}

const stageId = (pipeline: string, stage: string) => `${pipeline}::${stage.trim().toLowerCase()}`;

// ---------- the mappers ----------
// Each takes Zoho's payload and gives back HandsFreeOS's shape. Whatever they do not use goes into
// `extensions.zoho`, because a field quietly dropped is a field nobody finds out about until they need it.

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
  objectType: string = record.objectType,
): CanonicalEnvelope => ({
  canonicalType,
  canonicalSchemaVersion: CANONICAL_SCHEMA_VERSION,
  category,
  source: {
    system: SYSTEM,
    adapterVersion: ZOHO_ADAPTER_VERSION,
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
  extensions: Object.keys(extensions).length ? { zoho: extensions } : {},
  warnings,
});

/** Fields a mapper used; whatever is left is kept rather than dropped. Zoho's `$` keys are its own bookkeeping. */
const leftovers = (payload: Record<string, unknown>, used: readonly string[]) => {
  const rest: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(payload)) {
    if (used.includes(k) || k === ADDED || k.startsWith('$')) continue;
    if (v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0)) continue;
    rest[k] = v;
  }
  return rest;
};

const COMMON = ['id', 'Owner', 'Tag', 'Created_Time', 'Modified_Time', 'Created_By', 'Modified_By'];

const ownerRef = (
  p: Record<string, unknown>,
  key = 'Owner',
): CanonicalEnvelope['relationships'] => {
  const id = idOf(p[key]);
  return id
    ? [{ category: 'users', objectType: 'user', objectId: id, role: 'owner', required: false }]
    : [];
};

const customerRef = (
  customer: Added['customer'] | undefined,
  required = true,
): CanonicalEnvelope['relationships'] =>
  customer
    ? [
        {
          category: 'contacts',
          objectType: customer.type,
          objectId: customer.id,
          role: 'contact',
          required,
        },
      ]
    : [];

const tagsOf = (p: Record<string, unknown>): string[] =>
  (Array.isArray(p['Tag']) ? (p['Tag'] as unknown[]) : [])
    .map((t) => (typeof t === 'string' ? t : nameOf(t)))
    .filter((t): t is string => !!t);

const NOT_LINKED: Warning = {
  code: 'zoho.not_linked',
  field: 'What_Id',
  message:
    'In Zoho this wasn’t linked to a lead, a contact, a deal or an account, so there is nothing here to put it on.',
};

function userEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const status = (asString(p['status']) ?? 'active').toLowerCase();
  return envelopeOf(
    record,
    context,
    'user_identity',
    'users',
    {
      firstName: asString(p['first_name']),
      lastName: asString(p['last_name']) ?? asString(p['full_name']),
      email: asString(p['email']),
      phone: asString(p['phone']) ?? asString(p['mobile']),
      roleName: nameOf(p['profile']) ?? nameOf(p['role']),
      active: status === 'active',
    },
    leftovers(p, [
      'id',
      'first_name',
      'last_name',
      'full_name',
      'email',
      'phone',
      'mobile',
      'profile',
      'role',
      'status',
      'created_time',
      'Modified_Time',
    ]),
    [],
  );
}

function customFieldEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload as unknown as FieldMeta & {
    dataType?: string;
    position?: number;
    fieldKey?: string;
    appliesTo?: 'contact' | 'company' | 'lead';
  };
  const type = p.dataType ?? 'text';
  const options =
    type === 'choice' || type === 'multi_choice'
      ? (p.pick_list_values ?? [])
          .map((v) => asString(v['display_value']) ?? asString(v['actual_value']))
          .filter((v): v is string => !!v && v !== '-None-')
          .map((v) => v.slice(0, 200))
          .slice(0, 500)
      : [];
  return envelopeOf(
    record,
    context,
    'custom_field',
    'custom_fields',
    {
      name: (p.field_label ?? p.display_label ?? p.api_name).slice(0, 1000),
      key: (p.fieldKey ?? p.api_name).slice(0, 1000),
      type,
      options,
      required: false,
      position: Math.min(10_000, Math.max(0, Number(p.position ?? 0) || 0)),
      appliesTo: p.appliesTo ?? 'contact',
    },
    {},
    [],
  );
}

/**
 * A record's custom values, by the key its field was brought with, for the fields that came across. One that
 * didn't come is left out: custom info comes only with Custom fields (the owner, 2026-11-23), and a field that
 * came is in `context.customFields` under `<module>.<api name>`.
 */
function customValuesOf(
  p: Record<string, unknown>,
  module: string,
  context: MappingContext,
): { values: Record<string, unknown>; keys: string[] } {
  const values: Record<string, unknown> = {};
  const keys: string[] = [];
  for (const [key, value] of Object.entries(p)) {
    const known = context.customFields.get(`${module}.${key}`);
    if (!known) continue;
    keys.push(key);
    if (value === null || value === undefined || value === '') continue;
    // A lookup or a user is `{ id, name }` over there; here it is the name a person would read.
    values[known.key] =
      typeof value === 'object' && !Array.isArray(value)
        ? (nameOf(value) ?? JSON.stringify(value))
        : value;
  }
  return { values, keys };
}

const companyRef = (account: string | null | undefined): CanonicalEnvelope['relationships'] =>
  account
    ? [
        {
          category: 'companies',
          objectType: 'account',
          objectId: account,
          role: 'company',
          required: false,
        },
      ]
    : [];

const dealRef = (deal: string | null | undefined): CanonicalEnvelope['relationships'] =>
  deal
    ? [
        {
          category: 'opportunities',
          objectType: 'deal',
          objectId: deal,
          role: 'lead',
          required: false,
        },
      ]
    : [];

function tagEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  return envelopeOf(
    record,
    context,
    'tag',
    'tags',
    { name: (asString(p['name']) ?? 'Unnamed tag').slice(0, 60), color: null },
    {},
    [],
  );
}

function companyEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const name = asString(p['Account_Name']);
  const custom = customValuesOf(p, 'Accounts', context);
  return envelopeOf(
    record,
    context,
    'company',
    'companies',
    {
      name: (name ?? 'Unnamed company').slice(0, 200),
      email: null,
      phone: asString(p['Phone']),
      website: asString(p['Website'])?.slice(0, 400) ?? null,
      address: {
        line1: asString(p['Billing_Street'])?.slice(0, 200) ?? null,
        city: asString(p['Billing_City'])?.slice(0, 120) ?? null,
        state: asString(p['Billing_State'])?.slice(0, 120) ?? null,
        postalCode: asString(p['Billing_Code'])?.slice(0, 40) ?? null,
        country: countryCode(asString(p['Billing_Country'])),
      },
      tags: tagsOf(p).map((t) => t.slice(0, 60)),
      customFields: custom.values,
    },
    leftovers(p, [
      ...COMMON,
      'Account_Name',
      'Phone',
      'Website',
      'Billing_Street',
      'Billing_City',
      'Billing_State',
      'Billing_Code',
      'Billing_Country',
      ...custom.keys,
    ]),
    name
      ? []
      : [
          {
            code: 'mapping.company_without_name',
            field: 'Account_Name',
            message: 'This account had no name in Zoho.',
          },
        ],
    ownerRef(p),
  );
}

/** A two-letter country, when Zoho's free-typed one already is one; otherwise none rather than a guess. */
function countryCode(v: string | null): string | null {
  if (!v) return null;
  const s = v.trim();
  if (/^[A-Za-z]{2}$/.test(s)) return s.toUpperCase();
  const known: Record<string, string> = {
    'united states': 'US',
    'united states of america': 'US',
    usa: 'US',
    us: 'US',
    canada: 'CA',
    'united kingdom': 'GB',
    uk: 'GB',
    australia: 'AU',
    india: 'IN',
    mexico: 'MX',
    germany: 'DE',
    france: 'FR',
    spain: 'ES',
    ireland: 'IE',
    'new zealand': 'NZ',
  };
  return known[s.toLowerCase()] ?? null;
}

/**
 * A customer, from a Zoho contact or lead. A lead is tagged "Zoho lead" so a business can find who it had not won
 * yet. What was written about them comes separately, as a note (`aboutEnvelope`).
 */
function personEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const isLead = record.objectType === 'lead';
  const module = isLead ? 'Leads' : 'Contacts';
  const warnings: Warning[] = [];
  const email = asString(p['Email']);
  const phone = asString(p['Phone']) ?? asString(p['Mobile']);
  const endpoints: { kind: 'phone' | 'email'; value: string; primary: boolean; label?: string }[] =
    [];
  if (email) endpoints.push({ kind: 'email', value: email, primary: true });
  const second = asString(p['Secondary_Email']);
  if (second && second.toLowerCase() !== email?.toLowerCase())
    endpoints.push({ kind: 'email', value: second, primary: false });
  const numbers: [string, string][] = [
    ['Phone', 'work'],
    ['Mobile', 'mobile'],
    ['Home_Phone', 'home'],
    ['Other_Phone', 'other'],
  ];
  for (const [key, label] of numbers) {
    const value = asString(p[key]);
    if (!value) continue;
    endpoints.push({ kind: 'phone', value, primary: value === phone, label });
  }

  const custom = customValuesOf(p, module, context);

  const companyId = isLead ? null : idOf(p['Account_Name']);
  const relationships: CanonicalEnvelope['relationships'] = [...ownerRef(p)];
  if (companyId)
    relationships.push({
      category: 'companies',
      objectType: 'account',
      objectId: companyId,
      role: 'company',
      required: false,
    });

  const firstName = asString(p['First_Name']);
  const lastName = asString(p['Last_Name']);
  const optedOut = p['Email_Opt_Out'] === true;
  const tags = tagsOf(p);
  if (isLead) tags.push('Zoho lead');
  const prefix = isLead ? '' : 'Mailing_';
  const data = {
    firstName: firstName?.slice(0, 120) ?? null,
    lastName: lastName?.slice(0, 120) ?? null,
    fullName:
      [firstName, lastName].filter(Boolean).join(' ') ||
      asString(p['Full_Name'])?.slice(0, 240) ||
      null,
    companyName:
      (isLead ? asString(p['Company']) : nameOf(p['Account_Name']))?.slice(0, 200) ?? null,
    website: isLead ? (asString(p['Website'])?.slice(0, 400) ?? null) : null,
    email,
    phone,
    endpoints,
    address: {
      line1: asString(p[`${prefix}Street`])?.slice(0, 200) ?? null,
      city: asString(p[`${prefix}City`])?.slice(0, 120) ?? null,
      state: asString(p[`${prefix}State`])?.slice(0, 120) ?? null,
      postalCode: asString(p[isLead ? 'Zip_Code' : 'Mailing_Zip'])?.slice(0, 40) ?? null,
      country: countryCode(asString(p[`${prefix}Country`])),
    },
    source: asString(p['Lead_Source'])?.slice(0, 200) ?? null,
    tags: [...new Set(tags.map((t) => t.slice(0, 60)))],
    customFields: custom.values,
    // Zoho records an email opt-out and nothing about texts, so texting stays unknown rather than assumed.
    consent: [{ channel: 'email', state: optedOut ? 'opted_out' : 'unknown' }],
  };
  return envelopeOf(
    record,
    context,
    'contact',
    'contacts',
    data,
    leftovers(p, [
      ...COMMON,
      'First_Name',
      'Last_Name',
      'Full_Name',
      'Email',
      'Secondary_Email',
      'Phone',
      'Mobile',
      'Home_Phone',
      'Other_Phone',
      'Company',
      'Account_Name',
      'Website',
      'Lead_Source',
      'Street',
      'City',
      'State',
      'Zip_Code',
      'Country',
      'Mailing_Street',
      'Mailing_City',
      'Mailing_State',
      'Mailing_Zip',
      'Mailing_Country',
      'Email_Opt_Out',
      ...custom.keys,
    ]),
    warnings,
    relationships,
  );
}

/**
 * What was written about a customer in Zoho — a contact's job title, a lead's status, and their description — as
 * one note on their timeline, dated when they were added. The customer record here has no free-text box of its
 * own, and a note is where a business looks for this.
 */
function aboutEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope[] {
  const p = record.payload;
  const isLead = record.objectType === 'lead_description';
  const title = asString(p['Title']) ?? asString(p['Designation']);
  const lines = [
    isLead && asString(p['Lead_Status'])
      ? `Lead status in Zoho: ${asString(p['Lead_Status'])}`
      : null,
    title ? `Job title: ${title}` : null,
    zohoText(p['Description']) || null,
  ].filter((l): l is string => !!l);
  if (lines.length === 0) return [];
  return [
    envelopeOf(
      record,
      context,
      'note',
      'tasks',
      {
        body: lines.join('\n\n').slice(0, 10_000),
        occurredAt: (record.sourceCreatedAt ?? new Date()).toISOString(),
      },
      {},
      [],
      [
        {
          category: 'contacts',
          objectType: isLead ? 'lead' : 'contact',
          objectId: record.objectId,
          role: 'contact',
          required: true,
        },
        ...ownerRef(p),
      ],
    ),
  ];
}

function pipelineEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload as unknown as Pipeline & { position?: number };
  const stages = (p.stages ?? []).slice(0, 100).map((s, i) => ({
    name: s.name.slice(0, 60),
    kind: s.kind,
    position: i,
    sourceId: stageId(p.key, s.name),
  }));
  return envelopeOf(
    record,
    context,
    'pipeline',
    'pipelines',
    {
      name: (p.name || 'Deals').slice(0, 80),
      position: Math.min(1000, Number(p.position ?? 0) || 0),
      stages,
    },
    {},
    stages.length
      ? []
      : [
          {
            code: 'zoho.pipeline_without_stages',
            field: 'Stage',
            message: `Zoho gave no stages for “${p.name}”, so it comes across with a won and a lost stage only.`,
          },
        ],
  );
}

function dealEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const a = added(p);
  const kind = a.stageKind ?? 'open';
  const warnings: Warning[] = [];
  if (!a.customer && !a.account)
    warnings.push({
      code: 'zoho.deal_without_contact',
      field: 'Contact_Name',
      message:
        'This deal had no contact and no account in Zoho, so there is no customer or company here to put it on.',
    });
  const pipeline = a.pipeline ?? pipelineKey('Deals');
  const custom = customValuesOf(p, 'Deals', context);
  const closedOn = dayAsMoment(p['Closing_Date']);
  return envelopeOf(
    record,
    context,
    'lead',
    'opportunities',
    {
      title: (asString(p['Deal_Name']) ?? 'Deal').slice(0, 160),
      valueCents: cents(p['Amount']),
      status: kind,
      source: asString(p['Lead_Source'])?.slice(0, 200) ?? null,
      sourceStageId: a.stage ? stageId(pipeline, a.stage) : null,
      expectedCloseOn: asDay(p['Closing_Date']),
      stageEnteredAt: record.sourceCreatedAt?.toISOString() ?? null,
      closedAt:
        kind === 'open' ? null : (closedOn ?? record.sourceUpdatedAt?.toISOString() ?? null),
      lostReason:
        kind === 'lost' ? (asString(p['Reason_For_Loss__s'])?.slice(0, 300) ?? null) : null,
      customFields: custom.values,
    },
    leftovers(p, [
      ...COMMON,
      'Deal_Name',
      'Amount',
      'Stage',
      'Pipeline',
      'Closing_Date',
      'Contact_Name',
      'Account_Name',
      'Lead_Source',
      'Reason_For_Loss__s',
      ...custom.keys,
    ]),
    warnings,
    [
      ...customerRef(a.customer, false),
      ...companyRef(a.account),
      {
        category: 'pipelines',
        objectType: 'pipeline',
        objectId: pipeline,
        role: 'pipeline',
        required: true,
      },
      ...ownerRef(p),
    ],
  );
}

/** "On the deal “Roof repair”" before what was written, when it was about a deal or a company. */
const withAbout = (about: string | null | undefined, text: string | null): string | null => {
  const t = text?.trim() || null;
  if (!about) return t;
  return t ? `${about}:\n${t}` : `${about}.`;
};

function taskEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const a = added(p);
  const status = (asString(p['Status']) ?? '').toLowerCase();
  const done = status === 'completed' || status === 'complete' || status === 'done';
  return envelopeOf(
    record,
    context,
    'task',
    'tasks',
    {
      title: (asString(p['Subject']) ?? 'Task').slice(0, 200),
      notes: withAbout(a.about, zohoText(p['Description']))?.slice(0, 10_000) ?? null,
      dueAt: dayAsMoment(p['Due_Date']),
      doneAt: done
        ? (asDate(p['Closed_Time']) ?? record.sourceUpdatedAt ?? new Date()).toISOString()
        : null,
    },
    leftovers(p, [
      ...COMMON,
      'Subject',
      'Due_Date',
      'Status',
      'Closed_Time',
      'Description',
      'Who_Id',
      'What_Id',
    ]),
    a.customer || a.deal || a.account ? [] : [NOT_LINKED],
    [
      ...customerRef(a.customer, false),
      ...dealRef(a.deal),
      ...companyRef(a.account),
      ...ownerRef(p),
    ],
  );
}

function noteEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const a = added(p);
  const title = asString(p['Note_Title']);
  const content = zohoText(p['Note_Content']);
  const text = [title, content].filter(Boolean).join('\n');
  return envelopeOf(
    record,
    context,
    'note',
    'tasks',
    {
      body: (withAbout(a.about, text) ?? '(empty note)').slice(0, 10_000),
      occurredAt: (record.sourceCreatedAt ?? new Date()).toISOString(),
    },
    leftovers(p, [...COMMON, 'Note_Title', 'Note_Content', 'Parent_Id']),
    a.customer || a.deal || a.account ? [] : [NOT_LINKED],
    [
      ...customerRef(a.customer, false),
      ...dealRef(a.deal),
      ...companyRef(a.account),
      ...ownerRef(p),
    ],
  );
}

/** "12:30" or "1:02:03" as seconds. */
function durationSeconds(p: Record<string, unknown>): number | null {
  const exact = Number(p['Call_Duration_in_seconds']);
  if (Number.isFinite(exact) && exact >= 0) return Math.min(86_400, Math.round(exact));
  const s = asString(p['Call_Duration']);
  if (!s || !/^\d+(:\d+){0,2}$/.test(s)) return null;
  const total = s.split(':').reduce((sum, part) => sum * 60 + Number(part), 0);
  return Number.isFinite(total) ? Math.min(86_400, total) : null;
}

/**
 * A logged call. Zoho keeps what happened on a call as words — a subject, a result, a description — and here
 * those are the call's summary, which is the line its timeline shows. A call that was only ever scheduled has not
 * happened, so it comes across as a task to make the call instead.
 */
function callEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const a = added(p);
  const type = (asString(p['Call_Type']) ?? '').toLowerCase();
  const outgoing = (asString(p['Outgoing_Call_Status']) ?? '').toLowerCase();
  const startedAt =
    asDate(p['Call_Start_Time'])?.toISOString() ??
    record.sourceCreatedAt?.toISOString() ??
    new Date().toISOString();
  const subject = asString(p['Subject']);
  const used = [
    ...COMMON,
    'Subject',
    'Call_Type',
    'Call_Start_Time',
    'Call_Duration',
    'Call_Duration_in_seconds',
    'Call_Status',
    'Outgoing_Call_Status',
    'Call_Result',
    'Call_Purpose',
    'Call_Agenda',
    'Description',
    'Who_Id',
    'What_Id',
  ];
  const summary = withAbout(
    a.about,
    [
      subject,
      asString(p['Call_Purpose']) ? `Purpose: ${asString(p['Call_Purpose'])}` : null,
      asString(p['Call_Result']) ? `Result: ${asString(p['Call_Result'])}` : null,
      zohoText(p['Description']) || null,
    ]
      .filter(Boolean)
      .join('\n'),
  );
  if (outgoing === 'scheduled' || outgoing === 'overdue')
    return envelopeOf(
      record,
      context,
      'task',
      'calls',
      {
        title: `Call: ${subject ?? 'call back'}`.slice(0, 200),
        notes:
          withAbout(
            a.about,
            zohoText(p['Call_Agenda']) || zohoText(p['Description']) || null,
          )?.slice(0, 10_000) ?? null,
        dueAt: startedAt,
        doneAt: null,
      },
      leftovers(p, used),
      a.customer || a.deal || a.account ? [] : [NOT_LINKED],
      [
        ...customerRef(a.customer, false),
        ...dealRef(a.deal),
        ...companyRef(a.account),
        ...ownerRef(p),
      ],
    );
  const missed = type === 'missed';
  const status = outgoing === 'cancelled' ? 'canceled' : missed ? 'no_answer' : 'completed';
  const seconds = durationSeconds(p);
  return envelopeOf(
    record,
    context,
    'call',
    'calls',
    {
      direction: type === 'outbound' ? 'outbound' : 'inbound',
      status,
      fromNumber: null,
      toNumber: null,
      startedAt,
      answeredAt: status === 'completed' ? startedAt : null,
      endedAt:
        seconds !== null && status === 'completed'
          ? new Date(new Date(startedAt).getTime() + seconds * 1000).toISOString()
          : null,
      durationSeconds: status === 'completed' ? seconds : null,
      isVoicemail: false,
      recordingUrl: null,
      summary: summary?.slice(0, 4000) ?? null,
      providerCallId: null,
    },
    leftovers(p, used),
    a.customer ? [] : [NOT_LINKED],
    [...customerRef(a.customer), ...ownerRef(p)],
  );
}

function calendarEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  return envelopeOf(
    record,
    context,
    'calendar',
    'calendars',
    {
      name: asString(record.payload['name']) ?? 'Meetings from Zoho CRM',
      description: 'The meetings your team logged in Zoho CRM.',
      timezone: context.timezone,
      minutes: 60,
      active: true,
    },
    {},
    [],
  );
}

function eventEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const a = added(p);
  const start = asDate(p['Start_DateTime']) ?? record.sourceCreatedAt ?? new Date();
  let end = asDate(p['End_DateTime']);
  if (!end || end <= start) end = new Date(start.getTime() + 60 * 60_000);
  return envelopeOf(
    record,
    context,
    'appointment',
    'appointments',
    {
      title: (asString(p['Event_Title']) ?? 'Meeting').slice(0, 200),
      startsAt: start.toISOString(),
      endsAt: end.toISOString(),
      // Zoho records no attendance, so a meeting in the past is history and one ahead is still booked.
      status: end.getTime() < Date.now() ? 'completed' : 'scheduled',
      notes: withAbout(a.about, zohoText(p['Description']) || null)?.slice(0, 5000) ?? null,
      where: asString(p['Venue'])?.slice(0, 500) ?? null,
    },
    leftovers(p, [
      ...COMMON,
      'Event_Title',
      'Start_DateTime',
      'End_DateTime',
      'Venue',
      'Description',
      'Who_Id',
      'What_Id',
      'Participants',
    ]),
    [],
    [
      {
        category: 'calendars',
        objectType: 'calendar',
        objectId: MEETINGS_CALENDAR_ID,
        role: 'calendar',
        required: true,
      },
      ...customerRef(a.customer, false),
      ...ownerRef(p),
    ],
  );
}

/**
 * A file attached to a record in Zoho, as the shared file type (canonical `file`, category `files`). It names the
 * record it belongs to by role — a customer, a company or a deal — and the first of those here wins.
 */
function fileEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const a = added(p);
  const parentType = a.parentType ?? 'contact';
  const role = parentType === 'account' ? 'company' : parentType === 'deal' ? 'lead' : 'contact';
  const size = Number(p['Size']);
  return envelopeOf(
    record,
    context,
    'file',
    'files',
    {
      url: a.url ?? '',
      name: (asString(p['File_Name']) ?? 'file').slice(0, 300),
      mime: null,
      sizeBytes: Number.isFinite(size) && size >= 0 ? Math.round(size) : null,
      addedAt: record.sourceCreatedAt?.toISOString() ?? null,
    },
    leftovers(p, [...COMMON, 'File_Name', 'Size', 'Parent_Id']),
    [],
    [
      {
        category:
          Object.values(OBJECT_OF_MODULE).find((o) => o.objectType === parentType)?.category ??
          'contacts',
        objectType: parentType,
        objectId: a.parentId ?? record.parentObjectId ?? '',
        role,
        required: true,
      },
      ...ownerRef(p),
    ],
  );
}
