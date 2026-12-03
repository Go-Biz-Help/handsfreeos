/**
 * Reading HubSpot.
 *
 * The only file in HandsFreeOS that knows what a HubSpot payload looks like. Everything past `normalize` is the
 * canonical shape, exactly as it is for GoHighLevel, and the import engine cannot tell the two apart. Nothing
 * here writes to HubSpot: every call reads. Two of them are POSTs — HubSpot's search (for a count) and its token
 * check — because those take their question in a body, and neither changes anything over there.
 *
 * **One door: a key the business pastes.** HubSpot calls the current one a *service key* (Development → Keys →
 * Service keys), and the older one a *legacy private app* token (Development → Legacy apps → the app → Auth). New
 * private apps stopped on 26 October 2026, but the ones already made still work, so both are accepted. Both are a
 * bearer token for one HubSpot account, neither expires on its own, and neither says what it may read. So, like a
 * GoHighLevel private token, every category is asked and a refusal is reported as a refusal, never as an empty
 * account. HubSpot does not need an account ID beside the key: the key knows its account, and the account's
 * number is read back from it.
 *
 * **What HubSpot keeps that has a home here** (checked against HubSpot's API docs on 3 Dec 2026):
 *   - contacts, companies, deals (leads here) and the deal pipelines with their stages;
 *   - owners, who become the team, so their names stay on what they did;
 *   - custom contact, company and deal properties, which become custom fields with their values;
 *   - notes and tasks, on the contact, deal or company they are on;
 *   - files attached to notes, which land in the Files of the contact, deal or company the note is on;
 *   - logged emails, texts, WhatsApp and LinkedIn messages, and calls with their recordings;
 *   - meetings, which become visits on one calendar called “HubSpot meetings”;
 *   - products, with their prices.
 *
 * **One shape that does not match.** HubSpot has no threads for a customer's emails and calls: each one is its own
 * record, tied to the contacts it was with. A thread here is one customer on one channel, so this adapter makes the
 * threads itself — an email thread for each contact who has emails, a phone thread for each contact who has calls
 * or texts — and files every email, text and call in its contact's thread. The importer then puts a WhatsApp or
 * LinkedIn message in a chat thread of its own, as it does for GoHighLevel.
 *
 * What it does not read yet: forms, quotes, invoices, tickets, and files that are on neither a note nor an email.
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
import { htmlToText } from '../../email/render';

export const HUBSPOT_ADAPTER_VERSION = '1.0.0';

const API_BASE = 'https://api.hubapi.com';

/**
 * How many times one request is asked, in all, when HubSpot's ten-second limit says wait. After that the batch goes
 * back in the queue for a while, rather than holding the loop that also sends a business's texts and emails.
 */
const RATE_LIMIT_TRIES = 3;
/** How many times a request that timed out, dropped or met a busy HubSpot is asked, in all. */
const NETWORK_TRIES = 3;
/** How many signed links for one page's email attachments are asked for at once. */
const ATTACHMENT_CONCURRENCY = 4;
/** A list URL longer than this asks for the custom properties in a second request instead. */
const MAX_URL = 6_000;
/** How long the contact properties are remembered, so a page of contacts doesn't ask for them every time. */
const PROPERTIES_TTL_MS = 10 * 60_000;

export interface HubSpotConfig {
  /**
   * The gap kept between two requests on one key. A private app or service key on HubSpot's Free and Starter
   * plans may make 100 requests in ten seconds; 110 ms keeps one move under that with room for the business's own
   * apps. Search has a stricter limit of its own (five a second), so it keeps a wider gap. Zero in the tests.
   */
  readonly minGapMs?: number;
}

/**
 * The read access each category needs, as HubSpot names it when a key is made. Kept for the findings and for
 * what the connect screen tells a business to tick; never checked against the key, which reports nothing.
 * HubSpot files notes, tasks, calls, emails and meetings under contacts on a legacy private app, and lists them as
 * activities of their own on a service key, so the contacts scope is the one named here.
 */
export const HUBSPOT_SCOPES: Record<string, readonly string[]> = {
  users: ['crm.objects.owners.read'],
  custom_fields: [
    'crm.schemas.contacts.read',
    'crm.schemas.companies.read',
    'crm.schemas.deals.read',
  ],
  companies: ['crm.objects.companies.read'],
  contacts: ['crm.objects.contacts.read'],
  pipelines: ['crm.objects.deals.read'],
  opportunities: ['crm.objects.deals.read'],
  tasks: ['crm.objects.contacts.read'],
  conversations: ['crm.objects.contacts.read'],
  // Files on emails and notes are private and hidden in HubSpot's file manager, so a signed link to one needs both
  // file scopes; without them HubSpot answers as if the file were not there.
  messages: ['crm.objects.contacts.read', 'sales-email-read', 'files', 'files.ui_hidden.read'],
  calls: ['crm.objects.contacts.read'],
  calendars: ['crm.objects.contacts.read'],
  appointments: ['crm.objects.contacts.read'],
  products: ['e-commerce'],
  files: ['crm.objects.contacts.read', 'files', 'files.ui_hidden.read'],
};

// ---------- what is read, and how ----------

/** One kind of HubSpot record, as a list asks for it. */
interface ObjectSpec {
  /** HubSpot's name for it in a path: `/crm/v3/objects/{path}`. */
  readonly path: string;
  /** The source object type it is staged and mapped under here. */
  readonly objectType: string;
  readonly properties: readonly string[];
  readonly associations?: readonly string[];
}

const CONTACT_PROPS = [
  'firstname',
  'lastname',
  'email',
  'hs_additional_emails',
  'phone',
  'mobilephone',
  'address',
  'city',
  'state',
  'zip',
  'country',
  'company',
  'website',
  'jobtitle',
  'lifecyclestage',
  'hs_lead_status',
  'hubspot_owner_id',
  'associatedcompanyid',
  'hs_timezone',
  'hs_analytics_source',
  'hs_email_optout',
  'createdate',
  'lastmodifieddate',
] as const;

const SPECS = {
  contact: { path: 'contacts', objectType: 'contact', properties: CONTACT_PROPS },
  company: {
    path: 'companies',
    objectType: 'company',
    properties: [
      'name',
      'domain',
      'website',
      'phone',
      'address',
      'address2',
      'city',
      'state',
      'zip',
      'country',
      'industry',
      'description',
      'hubspot_owner_id',
      'createdate',
      'hs_lastmodifieddate',
    ],
  },
  deal: {
    path: 'deals',
    objectType: 'deal',
    properties: [
      'dealname',
      'amount',
      'deal_currency_code',
      'dealstage',
      'pipeline',
      'closedate',
      'hs_is_closed',
      'hs_is_closed_won',
      'closed_lost_reason',
      'hubspot_owner_id',
      'hs_analytics_source',
      'hs_v2_date_entered_current_stage',
      'createdate',
      'hs_lastmodifieddate',
    ],
    associations: ['contacts', 'companies'],
  },
  note: {
    path: 'notes',
    objectType: 'note',
    properties: ['hs_note_body', 'hs_timestamp', 'hubspot_owner_id', 'hs_attachment_ids'],
    associations: ['contacts', 'companies', 'deals'],
  },
  task: {
    path: 'tasks',
    objectType: 'task',
    properties: [
      'hs_task_subject',
      'hs_task_body',
      'hs_task_status',
      'hs_task_priority',
      'hs_task_type',
      'hs_task_completion_date',
      'hs_timestamp',
      'hubspot_owner_id',
    ],
    associations: ['contacts', 'companies', 'deals'],
  },
  email: {
    path: 'emails',
    objectType: 'email',
    properties: [
      'hs_email_subject',
      'hs_email_text',
      'hs_email_html',
      'hs_email_direction',
      'hs_email_status',
      'hs_email_headers',
      'hs_email_from_email',
      'hs_email_to_email',
      'hs_attachment_ids',
      'hs_timestamp',
      'hubspot_owner_id',
    ],
    associations: ['contacts'],
  },
  communication: {
    path: 'communications',
    objectType: 'communication',
    properties: [
      'hs_communication_channel_type',
      'hs_communication_body',
      'hs_communication_logged_from',
      'hs_timestamp',
      'hubspot_owner_id',
    ],
    associations: ['contacts'],
  },
  call: {
    path: 'calls',
    objectType: 'call',
    properties: [
      'hs_call_title',
      'hs_call_body',
      'hs_call_direction',
      'hs_call_duration',
      'hs_call_from_number',
      'hs_call_to_number',
      'hs_call_recording_url',
      'hs_call_status',
      'hs_call_disposition',
      'hs_call_has_voicemail',
      'hs_timestamp',
      'hubspot_owner_id',
    ],
    associations: ['contacts'],
  },
  meeting: {
    path: 'meetings',
    objectType: 'meeting',
    properties: [
      'hs_meeting_title',
      'hs_meeting_body',
      'hs_internal_meeting_notes',
      'hs_meeting_start_time',
      'hs_meeting_end_time',
      'hs_meeting_outcome',
      'hs_meeting_location',
      'hs_timestamp',
      'hubspot_owner_id',
    ],
    associations: ['contacts'],
  },
  product: {
    path: 'products',
    objectType: 'product',
    properties: [
      'name',
      'description',
      'price',
      'hs_sku',
      'recurringbillingfrequency',
      'hs_product_type',
      'createdate',
      'hs_lastmodifieddate',
    ],
  },
} satisfies Record<string, ObjectSpec>;

/** The record walks behind each category, in the order they are read. More than one is read one after another. */
const WALKS: Readonly<Record<string, readonly ObjectSpec[]>> = {
  companies: [SPECS.company],
  contacts: [SPECS.contact],
  opportunities: [SPECS.deal],
  tasks: [SPECS.note, SPECS.task],
  messages: [SPECS.email, SPECS.communication],
  calls: [SPECS.call],
  appointments: [SPECS.meeting],
  products: [SPECS.product],
};

/**
 * The walk behind Files: the notes, read again for the files on them. Each note with files gives one record per
 * file, on whatever the note was on.
 */
const NOTE_FILES: ObjectSpec = {
  path: 'notes',
  objectType: 'note',
  properties: ['hs_attachment_ids', 'hs_timestamp'],
  associations: ['contacts', 'companies', 'deals'],
};

/** The objects whose custom properties come across, by HubSpot's name, and what they are here. */
const CUSTOM_OBJECTS = [
  { object: 'contacts', appliesTo: 'contact' },
  { object: 'companies', appliesTo: 'company' },
  { object: 'deals', appliesTo: 'lead' },
] as const;

/** Every category this adapter counts, in the order the scan shows them. */
const SCANNED = [
  'users',
  'custom_fields',
  'companies',
  'contacts',
  'pipelines',
  'opportunities',
  'tasks',
  'conversations',
  'messages',
  'calls',
  'calendars',
  'appointments',
  'products',
  'files',
] as const;

/** The one calendar HubSpot's meetings land on. HubSpot keeps meetings on people, not on calendars. */
const MEETINGS_CALENDAR_ID = 'meetings';

/** Said under a category on the scan, where a plain count would leave a business guessing. */
const SCAN_NOTES: Readonly<Record<string, string>> = {
  conversations:
    'HubSpot keeps each email, call and text on the contact rather than in a thread, so they come across as one thread per contact per channel. The number arrives with them.',
  tasks:
    'Notes and tasks come across on the contact, deal or company they are on. One on none of those stays in HubSpot.',
  files:
    'Files attached to notes, counted by the notes that hold them: a note can hold more than one, so more may come across.',
  calendars:
    'Your HubSpot meetings come across on one calendar, “HubSpot meetings”, switched off until you set its hours.',
};

/** Why a count is missing, said in words rather than as a dash. */
const NOT_COUNTED: Readonly<Record<string, string>> = {
  conversations: SCAN_NOTES['conversations']!,
};

export class HubSpotError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
    readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = 'HubSpotError';
  }
}

/**
 * HubSpot saying wait, in the words the engine acts on: the batch goes back in the queue for a while instead of
 * using up a try. The daily allowance resets at midnight in the account's time zone, and the engine looks again
 * within the hour; the ten-second one has passed long before the batch comes round again.
 */
export function asWait(e: unknown): unknown {
  if (!(e instanceof HubSpotError)) return e;
  if (e.code === 'daily_limit') return new SourceRateLimitError(e.message, 3_600_000);
  if (e.code === 'rate_limited')
    return new SourceRateLimitError(
      'HubSpot asked us to slow down. The move carries on in a minute.',
      Math.max(e.retryAfterMs ?? 0, 30_000),
    );
  return e;
}

// ---------- small readers ----------

const checksum = (v: unknown) =>
  createHash('sha256')
    .update(JSON.stringify(v ?? null))
    .digest('hex')
    .slice(0, 32);

const asString = (v: unknown): string | null =>
  typeof v === 'string' && v.trim()
    ? v.trim()
    : typeof v === 'number' && Number.isFinite(v)
      ? String(v)
      : null;

/** A HubSpot moment, which arrives as an ISO string, as epoch milliseconds in a string, or as a bare date. */
const asDate = (v: unknown): Date | null => {
  const s = asString(v);
  if (!s) return null;
  const d = /^\d{12,14}$/.test(s) ? new Date(Number(s)) : new Date(s);
  return Number.isFinite(d.getTime()) && d.getTime() > 0 ? d : null;
};

const iso = (v: unknown): string | null => asDate(v)?.toISOString() ?? null;

const truthy = (v: unknown): boolean => v === true || asString(v)?.toLowerCase() === 'true';

/** HubSpot's semicolon lists ("a@x.com;b@y.com"), as a list. */
const semis = (v: unknown): string[] =>
  (asString(v) ?? '')
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);

/** Words, from HTML when it is HTML. HubSpot's notes, tasks and meeting bodies are written in a rich editor. */
const plain = (v: unknown): string | null => {
  const s = asString(v);
  if (!s) return null;
  return (/<[a-z][\s\S]*>/i.test(s) ? htmlToText(s) : s).trim() || null;
};

/** Dollars, as HubSpot keeps money, to whole cents. */
const cents = (v: unknown): number => {
  const n = Number(asString(v) ?? 0);
  return Number.isFinite(n) ? Math.max(0, Math.round(n * 100)) : 0;
};

/** "ORGANIC_SEARCH" as "Organic search". */
const humane = (v: unknown): string | null => {
  const s = asString(v);
  if (!s) return null;
  const words = s.replace(/[_-]+/g, ' ').toLowerCase().trim();
  return words ? words[0]!.toUpperCase() + words.slice(1) : null;
};

/**
 * HubSpot's own spelling of a time zone ("america_slash_new_york") as the IANA name ("America/New_York"), or
 * null when it is not one this runtime knows.
 */
export function hubspotTimezone(v: unknown): string | null {
  const s = asString(v);
  if (!s) return null;
  const name = s
    .split(/_slash_|\//)
    .map((part) =>
      part
        .split('_')
        .map((w) => (w ? w[0]!.toUpperCase() + w.slice(1) : w))
        .join('_'),
    )
    .join('/');
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: name });
    return name;
  } catch {
    return null;
  }
}

const COUNTRY_NAMES: Readonly<Record<string, string>> = {
  'united states': 'US',
  'united states of america': 'US',
  usa: 'US',
  'u.s.': 'US',
  'u.s.a.': 'US',
  america: 'US',
  canada: 'CA',
  mexico: 'MX',
  'united kingdom': 'GB',
  uk: 'GB',
  'great britain': 'GB',
  england: 'GB',
  scotland: 'GB',
  wales: 'GB',
  ireland: 'IE',
  australia: 'AU',
  'new zealand': 'NZ',
  'south africa': 'ZA',
  india: 'IN',
  philippines: 'PH',
  germany: 'DE',
  france: 'FR',
  spain: 'ES',
  italy: 'IT',
  netherlands: 'NL',
  'puerto rico': 'PR',
};

/**
 * A country as its two letters. HubSpot's country is whatever was typed ("United States"), and the first two
 * letters of that are "Un" — so a name is looked up, two letters are kept, and anything else is left out here and
 * kept in the record's extensions.
 */
export function countryCode(v: unknown): string | null {
  const s = asString(v);
  if (!s) return null;
  if (/^[a-z]{2}$/i.test(s)) return s.toUpperCase();
  return COUNTRY_NAMES[s.toLowerCase()] ?? null;
}

/** Ids of one kind of association on a listed record, without the duplicates HubSpot gives for labelled ones. */
type Linked = Readonly<Record<string, readonly string[]>>;

const ASSOCIATION_KEYS: Readonly<Record<string, string>> = {
  contact: 'contacts',
  company: 'companies',
  deal: 'deals',
  email: 'emails',
  call: 'calls',
  communication: 'communications',
  meeting: 'meetings',
  note: 'notes',
  task: 'tasks',
};

function linksOf(raw: unknown): Linked {
  const out: Record<string, string[]> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const results = (value as { results?: unknown } | null)?.results;
    if (!Array.isArray(results)) continue;
    const name = ASSOCIATION_KEYS[key] ?? key;
    const ids = results
      .map((r) => asString((r as Record<string, unknown> | null)?.['id']))
      .filter((id): id is string => !!id);
    out[name] = [...new Set([...(out[name] ?? []), ...ids])];
  }
  return out;
}

const firstLinked = (p: Record<string, unknown>, kind: string): string | null =>
  ((p['associations'] as Linked | undefined)?.[kind] ?? [])[0] ?? null;

/** Every item through `fn`, at most `size` at a time. */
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

// ---------- custom properties ----------

interface PropertyDef {
  readonly name: string;
  readonly label?: string;
  readonly type?: string;
  readonly fieldType?: string;
  readonly hubspotDefined?: boolean;
  readonly hidden?: boolean;
  readonly archived?: boolean;
  readonly calculated?: boolean;
  readonly showCurrencySymbol?: boolean;
  readonly displayOrder?: number;
  readonly options?: readonly {
    readonly label?: string;
    readonly value?: string;
    readonly hidden?: boolean;
  }[];
}

/** A property a business made, not one HubSpot ships with. */
const isCustom = (p: PropertyDef): boolean =>
  p.hubspotDefined !== true && p.hidden !== true && p.archived !== true && !!p.name;

/** HubSpot's property types, as the canonical field types. */
export function fieldTypeOf(p: PropertyDef): string | null {
  const type = (p.type ?? '').toLowerCase();
  const field = (p.fieldType ?? '').toLowerCase();
  if (field === 'booleancheckbox' || type === 'bool') return 'boolean';
  if (type === 'enumeration') return field === 'checkbox' ? 'multi_choice' : 'choice';
  if (type === 'number') return p.showCurrencySymbol ? 'money' : 'number';
  if (type === 'date') return 'date';
  if (type === 'datetime') return 'datetime';
  if (type === 'phone_number' || field === 'phonenumber') return 'phone';
  if (field === 'file') return 'file';
  if (field === 'textarea' || field === 'html') return 'long_text';
  if (type === 'string') return 'text';
  return null;
}

/**
 * A custom value as a person reads it. A choice is stored in HubSpot by its internal value ("option_2"), which
 * means nothing here, so it is turned into its label; several ticked arrive as "a;b" and become a list.
 */
function customValue(def: PropertyDef, raw: unknown): unknown {
  const s = asString(raw);
  if (s === null) return null;
  const labelOf = (v: string) => def.options?.find((o) => o.value === v)?.label?.trim() || v;
  const type = fieldTypeOf(def);
  if (type === 'boolean') return truthy(s);
  if (type === 'multi_choice') return semis(s).map(labelOf);
  if (type === 'choice') return labelOf(s);
  return s;
}

// ---------- the adapter ----------

export function createHubSpotAdapter(config: HubSpotConfig = {}): CrmSourceAdapter {
  const gap = config.minGapMs ?? 110;
  const searchGap = config.minGapMs ?? 220;
  /** When the next request on each key may go, so one move never spends a business's whole allowance. */
  const nextAt = new Map<string, number>();
  const pace = async (token: string, ms: number) => {
    if (ms <= 0) return;
    const now = Date.now();
    const at = Math.max(now, nextAt.get(token) ?? 0);
    nextAt.set(token, at + ms);
    if (at > now) await new Promise((r) => setTimeout(r, at - now));
  };

  const callOnce = async <T>(
    token: string,
    path: string,
    init: { readonly body?: unknown; readonly timeoutMs?: number; readonly search?: boolean },
  ): Promise<T> => {
    await pace(token, init.search ? searchGap : gap);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), init.timeoutMs ?? 30_000);
    try {
      const res = await fetch(`${API_BASE}${path}`, {
        method: init.body === undefined ? 'GET' : 'POST',
        headers: {
          authorization: `Bearer ${token}`,
          accept: 'application/json',
          ...(init.body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
        signal: controller.signal,
      });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        let said: { message?: string; category?: string; policyName?: string } = {};
        try {
          said = JSON.parse(text) as typeof said;
        } catch {
          // Not JSON: the status says enough.
        }
        const daily = res.status === 429 && /daily/i.test(said.policyName ?? said.message ?? '');
        const code =
          res.status === 401
            ? 'unauthorized'
            : res.status === 403
              ? 'forbidden'
              : res.status === 404
                ? 'not_found'
                : daily
                  ? 'daily_limit'
                  : res.status === 429
                    ? 'rate_limited'
                    : 'http_error';
        const retryAfter = Number(res.headers.get('retry-after'));
        throw new HubSpotError(
          daily
            ? 'HubSpot’s daily allowance for this account is used up. The move carries on once it resets, at midnight in the account’s time zone.'
            : `HubSpot answered ${res.status}${said.message ? `: ${said.message.slice(0, 200)}` : ''}`,
          res.status,
          code,
          Number.isFinite(retryAfter) && retryAfter > 0
            ? Math.min(retryAfter * 1000, 15_000)
            : undefined,
        );
      }
      return (await res.json()) as T;
    } finally {
      clearTimeout(timer);
    }
  };

  /**
   * One request, waiting out HubSpot's ten-second limit rather than failing on it, and asking again after a
   * dropped connection or a busy answer. Every call here reads, so asking twice changes nothing over there.
   * The daily limit is not waited out here: it lasts until midnight, and the batch's own backoff is the right
   * place for that.
   */
  const call = async <T>(
    token: string,
    path: string,
    init: { readonly body?: unknown; readonly timeoutMs?: number; readonly search?: boolean } = {},
  ): Promise<T> => {
    for (let attempt = 1; ; attempt++) {
      try {
        return await callOnce<T>(token, path, init);
      } catch (e) {
        const err = e as HubSpotError;
        const dropped = !(e instanceof HubSpotError) || [502, 503, 504].includes(err.status);
        if (dropped && attempt < NETWORK_TRIES) {
          await new Promise((r) => setTimeout(r, 1_000 * attempt));
          continue;
        }
        if (err.code !== 'rate_limited' || attempt >= RATE_LIMIT_TRIES) throw e;
        // The window is ten seconds; without a Retry-After, a little longer each time and never past it.
        await new Promise((r) =>
          setTimeout(r, err.retryAfterMs ?? Math.min(1_500 * attempt, 10_000)),
        );
      }
    }
  };

  /** An object's properties, remembered for a few minutes per key. */
  const propertyCache = new Map<string, { at: number; defs: readonly PropertyDef[] }>();
  const propertiesOf = async (token: string, object: string): Promise<readonly PropertyDef[]> => {
    const key = `${object}:${checksum(token)}`;
    const held = propertyCache.get(key);
    if (held && Date.now() - held.at < PROPERTIES_TTL_MS) return held.defs;
    const body = await call<{ results?: PropertyDef[] }>(
      token,
      `/crm/v3/properties/${encodeURIComponent(object)}?archived=false`,
    );
    const defs = (body.results ?? []).filter((d) => asString(d.name));
    propertyCache.set(key, { at: Date.now(), defs });
    return defs;
  };

  /**
   * The custom properties worth reading on contacts, companies or deals, and the definitions that explain them. A
   * key that cannot read an object's schema still reads the records: their custom values are then left out, and
   * the custom-fields scan says why.
   */
  const shapeOf = async (
    token: string,
    object: string,
  ): Promise<{ custom: readonly PropertyDef[]; byName: ReadonlyMap<string, PropertyDef> }> => {
    try {
      const defs = await propertiesOf(token, object);
      return {
        custom: defs.filter(isCustom),
        byName: new Map(defs.map((d) => [d.name, d])),
      };
    } catch (e) {
      if ((e as HubSpotError).code === 'forbidden') return { custom: [], byName: new Map() };
      throw e;
    }
  };

  interface WalkCursor {
    /** Which of the category's walks is being read. */
    phase?: number;
    /** HubSpot's own cursor inside it. */
    after?: string;
  }

  type Row = {
    id?: unknown;
    properties?: Record<string, unknown>;
    associations?: unknown;
    createdAt?: unknown;
    updatedAt?: unknown;
    archived?: unknown;
    archivedAt?: unknown;
  };

  const recordOf = (spec: ObjectSpec, row: Row, extra: Record<string, unknown> = {}) => {
    const id = asString(row.id);
    if (!id) return null;
    const props = row.properties ?? {};
    return {
      objectType: spec.objectType,
      objectId: id,
      sourceCreatedAt: asDate(row.createdAt) ?? asDate(props['createdate']),
      sourceUpdatedAt:
        asDate(row.updatedAt) ??
        asDate(props['hs_lastmodifieddate']) ??
        asDate(props['lastmodifieddate']),
      sourceDeletedAt: truthy(row.archived) ? asDate(row.archivedAt) : null,
      payload: { id, properties: props, associations: linksOf(row.associations), ...extra },
    } satisfies SourceRecord;
  };

  /** Whether a record falls inside the window the engine asked for. */
  const inWindow = (record: SourceRecord, options: ListOptions) => {
    const at = record.sourceUpdatedAt;
    if (options.until && at && at > options.until) return false;
    if (options.changedSince && at && at <= options.changedSince) return false;
    return true;
  };

  const newest = (records: readonly SourceRecord[]): Date | null =>
    records.reduce<Date | null>(
      (top, r) =>
        r.sourceUpdatedAt && (!top || r.sourceUpdatedAt > top) ? r.sourceUpdatedAt : top,
      null,
    );

  /** Signed links for the files an email carried, so the copier can fetch them while they work. */
  const attachmentsOf = async (token: string, ids: readonly string[]) => {
    const found = new Map<string, Record<string, unknown> | null>();
    await inPool([...new Set(ids)], ATTACHMENT_CONCURRENCY, async (id) => {
      const path = `/files/v3/files/${encodeURIComponent(id)}/signed-url`;
      try {
        // A week, so a big move's copier reaches it before it runs out; HubSpot's own default if it refuses that.
        const body = await call<Record<string, unknown>>(
          token,
          `${path}?expirationSeconds=604800`,
        ).catch((e: HubSpotError) =>
          e.status === 400 ? call<Record<string, unknown>>(token, path) : Promise.reject(e),
        );
        found.set(id, body);
      } catch {
        found.set(id, null);
      }
    });
    return found;
  };

  /**
   * One page of one category's walks. A category with two walks (notes, then tasks) reads the first to its end
   * and then the second; the cursor says which, and where inside it.
   */
  const walk = async (
    token: string,
    specs: readonly ObjectSpec[],
    options: ListOptions,
  ): Promise<SourcePage> => {
    const cursor = (options.cursor ?? {}) as WalkCursor;
    const phase = cursor.phase ?? 0;
    const spec = specs[phase];
    if (!spec) return { records: [], cursor: null, done: true };
    const limit = Math.max(1, Math.min(options.limit ?? 100, 100));

    const isContact = spec.objectType === 'contact';
    // The records custom properties come with. Notes read for their files carry none.
    const hasCustom = CUSTOM_OBJECTS.some((o) => o.object === spec.path);
    const shape = hasCustom ? await shapeOf(token, spec.path) : null;
    const customNames = shape?.custom.map((d) => d.name) ?? [];
    const query = (props: readonly string[]) => {
      const q = new URLSearchParams({ limit: String(limit), archived: 'false' });
      if (props.length) q.set('properties', props.join(','));
      if (spec.associations?.length) q.set('associations', spec.associations.join(','));
      if (cursor.after) q.set('after', cursor.after);
      return `/crm/v3/objects/${spec.path}?${q.toString()}`;
    };
    // A business with hundreds of custom properties would make the list's address too long for HubSpot, so
    // those are then asked for in a second request, by id, in a body.
    let path = query([...spec.properties, ...customNames]);
    const split = path.length > MAX_URL;
    if (split) path = query(spec.properties);

    const body = await call<{ results?: Row[]; paging?: { next?: { after?: unknown } } }>(
      token,
      path,
    );
    const rows = Array.isArray(body.results) ? body.results : [];

    let extraProps = new Map<string, Record<string, unknown>>();
    if (split && rows.length) {
      const read = await call<{ results?: Row[] }>(
        token,
        `/crm/v3/objects/${spec.path}/batch/read`,
        {
          body: {
            properties: customNames,
            inputs: rows.map((r) => ({ id: asString(r.id) })).filter((r) => r.id),
          },
        },
      );
      extraProps = new Map(
        (read.results ?? []).map((r) => [asString(r.id) ?? '', r.properties ?? {}]),
      );
    }

    let attachments = new Map<string, Record<string, unknown> | null>();
    if (spec.objectType === 'email') {
      const ids = rows.flatMap((r) => semis(r.properties?.['hs_attachment_ids']));
      if (ids.length) attachments = await attachmentsOf(token, ids);
    }

    const records: SourceRecord[] = [];
    for (const row of rows) {
      let extra: Record<string, unknown> = {};
      if (shape) {
        const all = {
          ...(row.properties ?? {}),
          ...(extraProps.get(asString(row.id) ?? '') ?? {}),
        };
        const custom: Record<string, unknown> = {};
        for (const def of shape.custom) {
          const value = customValue(def, all[def.name]);
          if (value !== null && value !== '' && !(Array.isArray(value) && value.length === 0))
            custom[def.name] = value;
        }
        const labels: Record<string, string> = {};
        for (const name of isContact ? ['lifecyclestage', 'hs_lead_status'] : []) {
          const v = asString(all[name]);
          const def = shape.byName.get(name);
          const label = v
            ? (def?.options?.find((o) => o.value === v)?.label?.trim() ?? null)
            : null;
          if (label) labels[name] = label;
        }
        const standard: Record<string, unknown> = {};
        for (const name of spec.properties) if (all[name] !== undefined) standard[name] = all[name];
        row.properties = standard;
        extra = isContact ? { custom, labels } : { custom };
      }
      if (spec.objectType === 'email') {
        const ids = semis(row.properties?.['hs_attachment_ids']);
        extra = {
          attachments: ids
            .map((id) => ({ id, file: attachments.get(id) ?? null }))
            .filter((a) => a.file)
            .map((a) => ({
              id: a.id,
              url: asString(a.file!['url']),
              name: [asString(a.file!['name']), asString(a.file!['extension'])]
                .filter(Boolean)
                .join('.'),
              type: asString(a.file!['type']),
              size: Number(a.file!['size']) || null,
            })),
          attachmentsMissing: ids.filter((id) => !attachments.get(id)).length,
        };
      }
      const record = recordOf(spec, row, extra);
      if (record && inWindow(record, options)) records.push(record);
    }

    const next = asString(body.paging?.next?.after);
    // A page that ends where the last one began is the same page again, not more records: stop rather than
    // count it twice.
    if (next && next !== cursor.after)
      return { records, cursor: { phase, after: next }, highWaterAt: newest(records), done: false };
    if (phase + 1 < specs.length)
      return { records, cursor: { phase: phase + 1 }, highWaterAt: newest(records), done: false };
    return { records, cursor: null, highWaterAt: newest(records), done: true };
  };

  /** The team: owners, then the archived ones, whose names are still on old records. */
  const ownerPage = async (token: string, options: ListOptions): Promise<SourcePage> => {
    const cursor = (options.cursor ?? {}) as WalkCursor;
    const phase = cursor.phase ?? 0;
    const q = new URLSearchParams({ limit: '100', archived: phase === 1 ? 'true' : 'false' });
    if (cursor.after) q.set('after', cursor.after);
    const body = await call<{
      results?: Record<string, unknown>[];
      paging?: { next?: { after?: unknown } };
    }>(token, `/crm/v3/owners?${q.toString()}`);
    const records: SourceRecord[] = (body.results ?? [])
      .map((o) => {
        const id = asString(o['id']);
        if (!id) return null;
        return {
          objectType: 'user',
          objectId: id,
          sourceCreatedAt: asDate(o['createdAt']),
          sourceUpdatedAt: asDate(o['updatedAt']),
          payload: { ...o, archived: phase === 1 || truthy(o['archived']) },
        } satisfies SourceRecord;
      })
      .filter((r): r is NonNullable<typeof r> => r !== null);
    const next = asString(body.paging?.next?.after);
    if (next && next !== cursor.after)
      return { records, cursor: { phase, after: next }, done: false };
    if (phase === 0) return { records, cursor: { phase: 1 }, done: false };
    return { records, cursor: null, done: true };
  };

  /** The custom contact, company and deal properties. A key that can read only some schemas brings those. */
  const customFieldPage = async (token: string): Promise<SourcePage> => {
    const records: SourceRecord[] = [];
    for (const { object, appliesTo } of CUSTOM_OBJECTS) {
      const { custom } = await shapeOf(token, object);
      for (const def of custom)
        records.push({
          objectType: 'custom_field',
          // Named by its object as well as its name, so a company property of the same name never collides.
          objectId: `${object}:${def.name}`,
          payload: {
            ...def,
            appliesTo,
            // The engine reads a field's key and type from these two, whatever the source.
            fieldKey: def.name,
            dataType: fieldTypeOf(def) ?? 'text',
          },
        });
    }
    return { records, cursor: null, done: true };
  };

  const pipelinePage = async (token: string): Promise<SourcePage> => {
    const body = await call<{ results?: Record<string, unknown>[] }>(
      token,
      '/crm/v3/pipelines/deals?archived=false',
    );
    return {
      records: (body.results ?? [])
        .filter((p) => asString(p['id']) && !truthy(p['archived']))
        .map((p) => ({
          objectType: 'pipeline',
          objectId: asString(p['id'])!,
          sourceCreatedAt: asDate(p['createdAt']),
          sourceUpdatedAt: asDate(p['updatedAt']),
          payload: p,
        })),
      cursor: null,
      done: true,
    };
  };

  const hasAny = async (token: string, path: string): Promise<boolean> => {
    const body = await call<{ results?: unknown[] }>(
      token,
      `/crm/v3/objects/${path}?limit=1&archived=false`,
    );
    return (body.results ?? []).length > 0;
  };

  /** The one calendar the meetings land on, when there are any meetings to land. */
  const calendarPage = async (token: string): Promise<SourcePage> => ({
    records: (await hasAny(token, 'meetings'))
      ? [
          {
            objectType: 'calendar',
            objectId: MEETINGS_CALENDAR_ID,
            payload: { name: 'HubSpot meetings' },
          },
        ]
      : [],
    cursor: null,
    done: true,
  });

  /**
   * The threads, made from the contacts. A contact with emails gets an email thread; one with calls or texts
   * gets a phone thread. Asked of the contacts rather than worked out from the emails so that each thread is
   * listed exactly once, however many emails it holds.
   */
  const conversationPage = async (token: string, options: ListOptions): Promise<SourcePage> => {
    const cursor = (options.cursor ?? {}) as WalkCursor;
    const q = new URLSearchParams({
      limit: String(Math.max(1, Math.min(options.limit ?? 100, 100))),
      archived: 'false',
      properties: 'firstname,lastname,email,phone,mobilephone,createdate',
      associations: 'emails,calls,communications',
    });
    if (cursor.after) q.set('after', cursor.after);
    const body = await call<{ results?: Row[]; paging?: { next?: { after?: unknown } } }>(
      token,
      `/crm/v3/objects/contacts?${q.toString()}`,
    );
    const records: SourceRecord[] = [];
    for (const row of body.results ?? []) {
      const id = asString(row.id);
      if (!id) continue;
      const linked = linksOf(row.associations);
      const props = row.properties ?? {};
      const base = {
        contactId: id,
        email: asString(props['email']),
        phone: asString(props['phone']) ?? asString(props['mobilephone']),
        name: [asString(props['firstname']), asString(props['lastname'])].filter(Boolean).join(' '),
      };
      // No last-changed time on purpose: the thread's newest message sets that as it arrives, so the inbox
      // orders a 2019 conversation by 2019 rather than by the day the contact was last edited.
      const createdAt = asDate(row.createdAt) ?? asDate(props['createdate']);
      if ((linked['emails'] ?? []).length > 0)
        records.push({
          objectType: 'conversation',
          objectId: `${id}:email`,
          sourceCreatedAt: createdAt,
          payload: { ...base, channel: 'email' },
        });
      if ((linked['calls'] ?? []).length + (linked['communications'] ?? []).length > 0)
        records.push({
          objectType: 'conversation',
          objectId: `${id}:phone`,
          sourceCreatedAt: createdAt,
          payload: { ...base, channel: 'phone' },
        });
    }
    const next = asString(body.paging?.next?.after);
    if (next && next !== cursor.after) return { records, cursor: { after: next }, done: false };
    return { records, cursor: null, done: true };
  };

  /**
   * The files on notes. The notes are walked again, reading only their files and what they are on, and each file
   * becomes a record of its own on that contact, deal or company, with a signed link the copier can fetch it from
   * for a week. A file HubSpot won't sign a link for is left out here, and the move's count comes up short by it.
   */
  const filePage = async (token: string, options: ListOptions): Promise<SourcePage> => {
    const page = await walk(token, [NOTE_FILES], options);
    const idsOf = (r: SourceRecord) =>
      semis(((r.payload['properties'] ?? {}) as Record<string, unknown>)['hs_attachment_ids']);
    const ids = page.records.flatMap(idsOf);
    const links = ids.length
      ? await attachmentsOf(token, ids)
      : new Map<string, Record<string, unknown> | null>();
    const records: SourceRecord[] = [];
    for (const note of page.records) {
      const props = (note.payload['properties'] ?? {}) as Record<string, unknown>;
      for (const fileId of idsOf(note)) {
        const file = links.get(fileId);
        const url = file ? asString(file['url']) : null;
        if (!file || !url) continue;
        const addedAt = asDate(props['hs_timestamp']) ?? note.sourceCreatedAt ?? null;
        records.push({
          objectType: 'note_file',
          // One file can be on two notes; each is its own file here, on its own record.
          objectId: `${note.objectId}:${fileId}`,
          parentObjectId: note.objectId,
          sourceCreatedAt: addedAt,
          sourceUpdatedAt: note.sourceUpdatedAt ?? null,
          payload: {
            noteId: note.objectId,
            fileId,
            url,
            name: [asString(file['name']), asString(file['extension'])].filter(Boolean).join('.'),
            size: Number(file['size']) || null,
            addedAt: addedAt?.toISOString() ?? null,
            associations: note.payload['associations'],
          },
        });
      }
    }
    return { ...page, records };
  };

  /**
   * How many notes hold files, which is as near as HubSpot comes to a count of the files; a note can hold more
   * than one. One file is asked for a link too, because HubSpot answers a key without the file scopes as if the
   * file weren't there, and that is better said on the scan than found out from a short count afterwards.
   */
  const fileCount = async (
    token: string,
  ): Promise<{
    count: number;
    quality: CountQuality;
    capability?: MigrationCapability;
    findings?: SourceFinding[];
  }> => {
    let body: { total?: unknown; results?: Row[] };
    try {
      body = await call(token, '/crm/v3/objects/notes/search', {
        body: {
          limit: 1,
          properties: ['hs_attachment_ids'],
          filterGroups: [
            { filters: [{ propertyName: 'hs_attachment_ids', operator: 'HAS_PROPERTY' }] },
          ],
        },
        search: true,
      });
    } catch (e) {
      // A refusal is said as one; anything else means HubSpot won't count these, which is not the same as none.
      if ((e as HubSpotError).code === 'forbidden') throw e;
      return { count: 0, quality: 'not_enumerable' };
    }
    const n = Number(body.total);
    const count = Number.isFinite(n) && n >= 0 ? n : 0;
    const first = semis(body.results?.[0]?.properties?.['hs_attachment_ids'])[0];
    if (!first) return { count, quality: 'estimated' };
    try {
      await call(token, `/files/v3/files/${encodeURIComponent(first)}/signed-url`);
      return { count, quality: 'estimated' };
    } catch (e) {
      const err = e as HubSpotError;
      if (err.code !== 'forbidden' && err.code !== 'not_found') throw e;
      return {
        count,
        quality: 'estimated',
        capability: 'action_required',
        findings: [
          {
            code: 'access.scope_missing',
            capability: 'action_required',
            severity: 'action',
            summary: 'HubSpot would not let this key fetch the files on your notes.',
            whatImports: 'The notes themselves, without their files.',
            whatChanges:
              'HubSpot keeps files on notes and emails hidden, and a key needs two file scopes to fetch them.',
            recommendedAction:
              'In HubSpot, edit the key and add files and files.ui_hidden.read, then scan again.',
            affectedCount: count,
            detail: { requiredScopes: HUBSPOT_SCOPES['files'] ?? [] },
          },
        ],
      };
    }
  };

  /** HubSpot's own total for one kind of record, from its search. Archived records are not counted. */
  const total = async (token: string, path: string): Promise<number> => {
    const body = await call<{ total?: unknown }>(token, `/crm/v3/objects/${path}/search`, {
      body: { limit: 1, properties: ['hs_object_id'] },
      search: true,
    });
    const n = Number(body.total);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  };

  /** How many of a category there are, and how far the number can be trusted. */
  const countOf = async (
    token: string,
    category: string,
  ): Promise<{
    count: number;
    quality: CountQuality;
    capability?: MigrationCapability;
    findings?: SourceFinding[];
  }> => {
    const walks = WALKS[category];
    if (walks) {
      let n = 0;
      for (const spec of walks) n += await total(token, spec.path);
      return { count: n, quality: 'complete' };
    }
    switch (category) {
      case 'users': {
        let n = 0;
        let cursor: Record<string, unknown> | null = null;
        for (let i = 0; i < 50; i++) {
          const page = await ownerPage(token, { cursor });
          n += page.records.length;
          if (page.done || !page.cursor) break;
          cursor = page.cursor;
        }
        return { count: n, quality: 'complete' };
      }
      case 'custom_fields': {
        // Contacts' first, and a refusal there is a refusal of the category. A key that can't read the company or
        // deal schemas still brings the contacts' fields, and is told what it is missing.
        let n = (await propertiesOf(token, 'contacts')).filter(isCustom).length;
        const refused: string[] = [];
        for (const object of ['companies', 'deals']) {
          try {
            n += (await propertiesOf(token, object)).filter(isCustom).length;
          } catch (e) {
            if ((e as HubSpotError).code !== 'forbidden') throw e;
            refused.push(object);
          }
        }
        return {
          count: n,
          // The fields it will bring, counted in full; the finding says what it won't.
          quality: 'complete',
          findings: refused.length
            ? [
                {
                  code: 'access.scope_missing',
                  capability: 'needs_review',
                  severity: 'action',
                  summary: `HubSpot would not let this key read the custom fields on ${refused.join(' or ')}.`,
                  whatImports: 'The custom fields it can read, with their values.',
                  whatChanges: `Custom info on ${refused.join(' and ')} stays in HubSpot.`,
                  recommendedAction: `In HubSpot, edit the key and add ${refused.map((o) => `crm.schemas.${o}.read`).join(' and ')}, then scan again.`,
                  detail: { requiredScopes: refused.map((o) => `crm.schemas.${o}.read`) },
                },
              ]
            : [],
        };
      }
      case 'pipelines':
        return { count: (await pipelinePage(token)).records.length, quality: 'complete' };
      case 'calendars':
        return { count: (await hasAny(token, 'meetings')) ? 1 : 0, quality: 'complete' };
      case 'files':
        return fileCount(token);
      default:
        return { count: 0, quality: 'not_enumerable' };
    }
  };

  /** A one-record read of a category, to find out whether this key may read it at all. */
  const probe = async (token: string, category: string): Promise<void> => {
    const walks = WALKS[category];
    if (walks) {
      for (const spec of walks) await hasAny(token, spec.path);
      return;
    }
    switch (category) {
      case 'users':
        await call(token, '/crm/v3/owners?limit=1');
        return;
      case 'custom_fields':
        await propertiesOf(token, 'contacts');
        return;
      case 'pipelines':
        await call(token, '/crm/v3/pipelines/deals');
        return;
      case 'conversations':
        await hasAny(token, 'contacts');
        return;
      case 'calendars':
        await hasAny(token, 'meetings');
        return;
      case 'files':
        await hasAny(token, 'notes');
        return;
    }
  };

  const refusedFinding = (category: string, label: string): SourceFinding => ({
    code: 'access.scope_missing',
    capability: 'not_available',
    severity: 'action',
    summary: `HubSpot would not let this key read ${label}.`,
    whatImports: 'Nothing from this category.',
    whatChanges:
      'The count is unknown, not zero: we asked and were refused, so we will not pretend there is nothing there.',
    recommendedAction: `In HubSpot, edit the key and add read access for ${label} (${(HUBSPOT_SCOPES[category] ?? []).join(', ')}), then scan again.`,
    detail: { requiredScopes: HUBSPOT_SCOPES[category] ?? [] },
  });

  const support = (
    category: string,
    capability: MigrationCapability,
    quality: CountQuality,
  ): CategorySupport => ({
    category,
    capability,
    requiredScopes: HUBSPOT_SCOPES[category] ?? [],
    missingScopes: quality === 'permission_limited' ? (HUBSPOT_SCOPES[category] ?? []) : [],
    countQuality: quality,
    incremental: false,
    webhooks: false,
    stableIds: true,
    timestamps: { created: true, updated: true, deleted: false },
    mediaUrlTtlSeconds: category === 'messages' || category === 'files' ? 604_800 : null,
    limitations: SCAN_NOTES[category] ? [SCAN_NOTES[category]!] : undefined,
  });

  const signInRefused = () =>
    new HubSpotError(
      'HubSpot connects with a key you make in your HubSpot account. Choose to paste a key instead.',
      400,
      'sign_in_unavailable',
    );

  return {
    system: 'hubspot',
    adapterVersion: HUBSPOT_ADAPTER_VERSION,
    requestedScopes: [...new Set(Object.values(HUBSPOT_SCOPES).flat())].sort(),

    // HubSpot's sign-in needs a public app listed with HubSpot. A key needs nothing, so it is the only door.
    authorizeUrl() {
      throw signInRefused();
    },
    async exchangeCode() {
      throw signInRefused();
    },

    /**
     * A service key, or a legacy private app's token, pasted. Proved before anything is stored: the account it
     * belongs to is read back from it, and then one contact — because a key that can read contacts is a key worth
     * keeping even when the account details are not among what it was given.
     */
    async connectWithToken({ token }) {
      const secret = token.trim();
      if (!secret) throw new HubSpotError('Paste the key from HubSpot.', 400, 'token_missing');
      if (/\s/.test(secret))
        throw new HubSpotError(
          'That looks like more than one value. Paste just the key.',
          400,
          'token_malformed',
        );
      const notAccepted = () =>
        new HubSpotError(
          'HubSpot didn’t accept that key. In HubSpot, open Development → Keys → Service keys, click the key, then Show and Copy, and paste it again.',
          401,
          'token_rejected',
        );

      let portalId: string | null = null;
      try {
        const info = await call<{ portalId?: unknown }>(secret, '/account-info/v3/details', {
          timeoutMs: 15_000,
        });
        portalId = asString(info.portalId);
      } catch (e) {
        if ((e as HubSpotError).code === 'unauthorized') throw notAccepted();
        // Refused or unavailable: the contacts below say whether the key is any good.
      }
      try {
        await call(secret, '/crm/v3/objects/contacts?limit=1&archived=false', {
          timeoutMs: 15_000,
        });
      } catch (e) {
        const err = e as HubSpotError;
        if (err.code === 'unauthorized') throw notAccepted();
        if (err.code === 'forbidden')
          throw new HubSpotError(
            'That key can’t read your contacts. In HubSpot, edit the key, add the contacts read access (crm.objects.contacts.read), save, and paste it again.',
            403,
            'token_rejected',
          );
        throw e;
      }
      if (!portalId) {
        // A legacy private app's token can say which account it belongs to on its own.
        try {
          const info = await call<{ hubId?: unknown }>(
            secret,
            '/oauth/v2/private-apps/get/access-token-info',
            { body: { tokenKey: secret }, timeoutMs: 15_000 },
          );
          portalId = asString(info.hubId);
        } catch {
          // Not one of those: the key itself names the account below.
        }
      }
      return {
        id: '',
        system: 'hubspot',
        installKind: 'location',
        authKind: 'private_token',
        // Never the key itself: a fingerprint of it, when HubSpot wouldn't say which account it is.
        externalAccountId: portalId ?? `key-${checksum(secret).slice(0, 16)}`,
        displayName: portalId ? `HubSpot account ${portalId}` : 'HubSpot',
        scopes: [],
        accessToken: secret,
        refreshToken: null,
        expiresAt: null,
      } satisfies SourceConnection;
    },

    async refresh() {
      throw new HubSpotError(
        'A HubSpot key doesn’t expire on its own. If it has stopped working, make a new one in HubSpot and paste it again.',
        400,
        'reauth_required',
      );
    },

    async discoverScopes(connection) {
      const id = connection.externalAccountId ?? 'hubspot';
      let timezone: string | null = null;
      try {
        const info = await call<{ timeZone?: unknown }>(
          connection.accessToken,
          '/account-info/v3/details',
        );
        timezone = asString(info.timeZone);
      } catch {
        // Not worth failing over: the business here has a time zone of its own.
      }
      return [
        {
          externalScopeId: id,
          name: connection.displayName ?? (/^\d+$/.test(id) ? `HubSpot account ${id}` : 'HubSpot'),
          timezone,
        },
      ];
    },

    async inspectCapabilities(connection) {
      const categories: CategorySupport[] = [];
      for (const category of SCANNED) {
        const ceiling = releaseCapability(migrationCategory(category)?.release ?? 'next');
        try {
          await probe(connection.accessToken, category);
          categories.push(
            support(
              category,
              ceiling,
              NOT_COUNTED[category]
                ? 'not_enumerable'
                : category === 'files'
                  ? 'estimated'
                  : 'complete',
            ),
          );
        } catch (e) {
          const err = e as HubSpotError;
          categories.push(
            err.code === 'forbidden' || err.code === 'unauthorized'
              ? support(category, 'not_available', 'permission_limited')
              : support(category, ceiling, 'unknown'),
          );
        }
      }
      return {
        system: 'hubspot',
        adapterVersion: HUBSPOT_ADAPTER_VERSION,
        categories,
        // HubSpot's smallest allowance, 100 requests in ten seconds, kept well under.
        rateLimit: { requestsPerSecond: 9, burst: 10, dailyCap: null },
      };
    },

    async *scan(connection) {
      const token = connection.accessToken;
      for (const category of SCANNED) {
        const cat = migrationCategory(category);
        if (!cat) continue;
        const notes =
          SCAN_NOTES[category] ?? (cat.release === 'ready' ? null : (cat.releaseNote ?? null));
        if (NOT_COUNTED[category]) {
          // Still asked, so a key that can't read contacts is told so here too.
          try {
            await probe(token, category);
          } catch (e) {
            if ((e as HubSpotError).code === 'forbidden') {
              yield {
                category,
                count: 0,
                countQuality: 'permission_limited',
                capability: 'not_available',
                notes,
                findings: [refusedFinding(category, cat.label.toLowerCase())],
              } satisfies InventoryResult;
              continue;
            }
          }
          yield {
            category,
            count: 0,
            countQuality: 'not_enumerable',
            capability: releaseCapability(cat.release),
            notes,
            findings: [],
          } satisfies InventoryResult;
          continue;
        }
        try {
          const found = await countOf(token, category);
          yield {
            category,
            count: found.count,
            countQuality: found.quality,
            capability: found.capability ?? releaseCapability(cat.release),
            notes,
            findings: found.findings ?? [],
          } satisfies InventoryResult;
        } catch (e) {
          const err = e as HubSpotError;
          if (err.code === 'forbidden') {
            yield {
              category,
              count: 0,
              countQuality: 'permission_limited',
              capability: 'not_available',
              notes,
              findings: [refusedFinding(category, cat.label.toLowerCase())],
            } satisfies InventoryResult;
            continue;
          }
          yield {
            category,
            count: 0,
            countQuality: 'unknown',
            capability: releaseCapability(cat.release),
            notes,
            findings: [
              {
                code: err.code === 'daily_limit' ? 'hubspot.daily_limit' : 'hubspot.scan_failed',
                capability: releaseCapability(cat.release),
                severity: 'review',
                summary:
                  err.code === 'daily_limit'
                    ? err.message
                    : `We could not count ${cat.label.toLowerCase()} this time.`,
                whatChanges: 'Scanning again usually settles it.',
                detail: { message: err.message.slice(0, 200), status: err.status ?? null },
              },
            ],
          } satisfies InventoryResult;
        }
      }
    },

    async list(connection, _scope, category, options) {
      const token = connection.accessToken;
      try {
        switch (category) {
          case 'users':
            return await ownerPage(token, options);
          case 'custom_fields':
            return await customFieldPage(token);
          case 'pipelines':
            return await pipelinePage(token);
          case 'calendars':
            return await calendarPage(token);
          case 'conversations':
            return await conversationPage(token, options);
          case 'files':
            return await filePage(token, options);
        }
        const specs = WALKS[category];
        if (!specs) return { records: [], cursor: null, done: true };
        return await walk(token, specs, options);
      } catch (e) {
        throw asWait(e);
      }
    },

    async getById(connection, _scope, objectType, objectId) {
      const spec =
        objectType === 'contact' ? SPECS.contact : objectType === 'company' ? SPECS.company : null;
      if (!spec) return null;
      try {
        const row = await call<Row>(
          connection.accessToken,
          `/crm/v3/objects/${spec.path}/${encodeURIComponent(objectId)}?properties=${spec.properties.join(',')}`,
        );
        return recordOf(spec, row);
      } catch (e) {
        if ((e as HubSpotError).code === 'not_found') return null;
        throw asWait(e);
      }
    },

    /**
     * A call recording kept by HubSpot's own calling is an API address and wants the key; one kept by a calling
     * app plugged into HubSpot is that app's address and must never be sent it. So the key goes to HubSpot's API
     * hosts and nowhere else. Signed file links need nothing.
     */
    mediaAuth(connection, _scope, locator): Readonly<Record<string, string>> {
      let host: string;
      try {
        host = new URL(locator).hostname.toLowerCase();
      } catch {
        return {};
      }
      const hubspotApi =
        /^api(-[a-z]{2}\d)?\.hubapi\.com$/.test(host) || host === 'api.hubspot.com';
      return hubspotApi ? { authorization: `Bearer ${connection.accessToken}` } : {};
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
        case 'deal':
          return [leadEnvelope(record, context)];
        case 'note':
          return [noteEnvelope(record, context)];
        case 'task':
          return [taskEnvelope(record, context)];
        case 'conversation':
          return [conversationEnvelope(record, context)];
        case 'email':
          return [emailEnvelope(record, context)];
        case 'communication':
          return [communicationEnvelope(record, context)];
        case 'call':
          return callEnvelopes(record, context);
        case 'calendar':
          return [calendarEnvelope(record, context)];
        case 'meeting':
          return [meetingEnvelope(record, context)];
        case 'product':
          return [productEnvelope(record, context)];
        case 'note_file':
          return [fileEnvelope(record, context)];
        default:
          return [];
      }
    },
  };
}

// ---------- the mappers ----------
// Each takes HubSpot's payload and gives back HandsFreeOS's shape. What a mapper does not use is kept in
// `extensions.hubspot`, so nothing HubSpot said is dropped without trace.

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
  objectType: string = record.objectType,
): CanonicalEnvelope => ({
  canonicalType,
  canonicalSchemaVersion: CANONICAL_SCHEMA_VERSION,
  category,
  source: {
    system: 'hubspot',
    adapterVersion: HUBSPOT_ADAPTER_VERSION,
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
  extensions: Object.keys(extensions).length ? { hubspot: extensions } : {},
  warnings,
});

const propsOf = (record: SourceRecord): Record<string, unknown> =>
  (record.payload['properties'] as Record<string, unknown> | undefined) ?? {};

/** The properties a mapper has not used, kept rather than dropped. */
const leftovers = (props: Record<string, unknown>, used: readonly string[]) => {
  const rest: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(props)) {
    if (used.includes(k) || v === null || v === undefined || v === '') continue;
    rest[k] = v;
  }
  return rest;
};

const ownerRef = (props: Record<string, unknown>): Relationships => {
  const owner = asString(props['hubspot_owner_id']);
  return owner
    ? [{ category: 'users', objectType: 'user', objectId: owner, role: 'owner', required: false }]
    : [];
};

const contactRef = (contactId: string | null): Relationships =>
  contactId
    ? [
        {
          category: 'contacts',
          objectType: 'contact',
          objectId: contactId,
          role: 'contact',
          required: true,
        },
      ]
    : [];

/**
 * What a note, a task or a file is on: its contact, its deal and its company, each when HubSpot has one. The
 * importer keeps every one of them that is here, so a note on a deal shows on the deal and on its customer.
 */
function recordRefs(payload: Record<string, unknown>): Relationships {
  const contact = firstLinked(payload, 'contacts');
  const deal = firstLinked(payload, 'deals');
  const company = firstLinked(payload, 'companies');
  const refs: Relationships = [];
  if (contact)
    refs.push({
      category: 'contacts',
      objectType: 'contact',
      objectId: contact,
      role: 'contact',
      required: !deal && !company,
    });
  if (deal)
    refs.push({
      category: 'opportunities',
      objectType: 'deal',
      objectId: deal,
      role: 'lead',
      required: false,
    });
  if (company)
    refs.push({
      category: 'companies',
      objectType: 'company',
      objectId: company,
      role: 'company',
      required: false,
    });
  return refs;
}

/** Said when an email, a call or a text HubSpot keeps only on a company or a deal has no customer to go on here. */
const NOT_ON_A_CONTACT: Warning = {
  code: 'hubspot.not_on_a_contact',
  field: 'associations',
  message:
    'Some emails, calls or texts were only on a company or a deal in HubSpot, not on a contact. A conversation here is with a customer, so those stay in HubSpot.',
};

/** Said when a note, a task or a file is on nothing at all in HubSpot. */
const ON_NOTHING: Warning = {
  code: 'hubspot.on_nothing',
  field: 'associations',
  message:
    'Some notes, tasks or files weren’t on any contact, deal or company in HubSpot, so there is nowhere to put them here and they stay in HubSpot.',
};

/**
 * A record's custom values, keyed the way their fields came across. Only for fields that came across, which is
 * only when Custom fields was ticked (the owner, 2026-11-23: custom info comes only with Custom fields); otherwise
 * one warning says they were left out.
 */
function customOf(
  record: SourceRecord,
  context: MappingContext,
  object: string,
  whose: string,
  warnings: Warning[],
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const custom = (record.payload['custom'] as Record<string, unknown> | undefined) ?? {};
  for (const [name, value] of Object.entries(custom)) {
    const known = context.customFields.get(`${object}:${name}`);
    if (known) {
      out[known.key] = value;
      continue;
    }
    if (!warnings.some((w) => w.code === 'mapping.unknown_custom_field'))
      warnings.push({
        code: 'mapping.unknown_custom_field',
        field: 'customFields',
        message: `${whose} custom info was left out, because Custom fields wasn’t ticked. Tick it on your next move to bring it.`,
      });
  }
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
      phone: null,
      roleName: null,
      active: !truthy(p['archived']),
    },
    leftovers(p, ['id', 'firstName', 'lastName', 'email', 'archived', 'createdAt', 'updatedAt']),
  );
}

function customFieldEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload as PropertyDef & Record<string, unknown>;
  const type = fieldTypeOf(p);
  return envelopeOf(
    record,
    context,
    'custom_field',
    'custom_fields',
    {
      name: asString(p.label) ?? p.name,
      key: p.name,
      type: type ?? 'text',
      options: (p.options ?? [])
        .filter((o) => o.hidden !== true)
        .map((o) => (asString(o.label) ?? asString(o.value) ?? '').slice(0, 200))
        .filter(Boolean)
        .slice(0, 500),
      required: false,
      position: Math.min(10_000, Math.max(0, Math.round(Number(p.displayOrder ?? 0) || 0))),
      appliesTo: asString(p['appliesTo']) ?? 'contact',
    },
    leftovers(p, [
      'name',
      'label',
      'type',
      'fieldType',
      'options',
      'displayOrder',
      'fieldKey',
      'dataType',
      'appliesTo',
      'hubspotDefined',
      'hidden',
      'archived',
    ]),
    type
      ? []
      : [
          {
            code: 'mapping.unknown_field_type',
            field: 'type',
            message: `"${p.type ?? 'unknown'}" is a field type we have no match for, so it comes across as plain text and the original is kept.`,
          },
        ],
  );
}

function companyEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = propsOf(record);
  const domain = asString(p['domain']);
  const name = asString(p['name']) ?? domain;
  const country = countryCode(p['country']);
  const warnings: Warning[] = name
    ? []
    : [
        {
          code: 'mapping.company_without_name',
          field: 'name',
          message: 'This company had no name in the old system.',
        },
      ];
  const customFields = customOf(record, context, 'companies', 'Companies’', warnings);
  return envelopeOf(
    record,
    context,
    'company',
    'companies',
    {
      name: (name ?? 'Unnamed company').slice(0, 200),
      email: null,
      phone: asString(p['phone'])?.slice(0, 40) ?? null,
      website:
        (asString(p['website']) ?? (domain ? `https://${domain}` : null))?.slice(0, 400) ?? null,
      address: {
        line1: asString(p['address'])?.slice(0, 200) ?? null,
        line2: asString(p['address2'])?.slice(0, 200) ?? null,
        city: asString(p['city'])?.slice(0, 120) ?? null,
        state: asString(p['state'])?.slice(0, 120) ?? null,
        postalCode: asString(p['zip'])?.slice(0, 40) ?? null,
        country,
      },
      tags: [],
      customFields,
    },
    {
      ...leftovers(p, [
        'name',
        'domain',
        'website',
        'phone',
        'address',
        'address2',
        'city',
        'state',
        'zip',
        ...(country ? ['country'] : []),
        'createdate',
        'hs_lastmodifieddate',
        'hs_object_id',
      ]),
    },
    warnings,
    ownerRef(p),
  );
}

function contactEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = propsOf(record);
  const warnings: Warning[] = [];
  const firstName = asString(p['firstname'])?.slice(0, 120) ?? null;
  const lastName = asString(p['lastname'])?.slice(0, 120) ?? null;
  const email = asString(p['email']);
  const phone = asString(p['phone']);
  const mobile = asString(p['mobilephone']);
  const endpoints: {
    kind: 'phone' | 'email';
    value: string;
    primary: boolean;
    label?: string;
  }[] = [];
  if (email) endpoints.push({ kind: 'email', value: email, primary: true });
  for (const extra of semis(p['hs_additional_emails']))
    if (extra.toLowerCase() !== email?.toLowerCase())
      endpoints.push({ kind: 'email', value: extra, primary: false });
  const mainPhone = phone ?? mobile;
  if (mainPhone) endpoints.push({ kind: 'phone', value: mainPhone, primary: true });
  if (phone && mobile && mobile !== phone)
    endpoints.push({ kind: 'phone', value: mobile, primary: false, label: 'mobile' });

  const customFields = customOf(record, context, 'contacts', 'Customers’', warnings);
  /*
   * A job title has no field of its own on a customer here. Named as a value with no field behind it, the
   * importer writes it into the customer's notes as "Job title: …" rather than dropping it — the same thing it
   * does with any value it has nowhere else to put.
   */
  const jobTitle = asString(p['jobtitle']);
  if (jobTitle) customFields['Job title'] = jobTitle.slice(0, 200);

  const labels = (record.payload['labels'] as Record<string, string> | undefined) ?? {};
  const lifecycle = labels['lifecyclestage'] ?? humane(p['lifecyclestage']);
  const relationships: Relationships = [...ownerRef(p)];
  const company = asString(p['associatedcompanyid']);
  if (company)
    relationships.push({
      category: 'companies',
      objectType: 'company',
      objectId: company,
      role: 'company',
      required: false,
    });
  const country = countryCode(p['country']);

  return envelopeOf(
    record,
    context,
    'contact',
    'contacts',
    {
      firstName,
      lastName,
      fullName: [firstName, lastName].filter(Boolean).join(' ') || null,
      companyName: asString(p['company'])?.slice(0, 200) ?? null,
      website: asString(p['website'])?.slice(0, 400) ?? null,
      email,
      phone: mainPhone?.slice(0, 40) ?? null,
      endpoints,
      address: {
        line1: asString(p['address'])?.slice(0, 200) ?? null,
        city: asString(p['city'])?.slice(0, 120) ?? null,
        state: asString(p['state'])?.slice(0, 120) ?? null,
        postalCode: asString(p['zip'])?.slice(0, 40) ?? null,
        country,
      },
      timezone: hubspotTimezone(p['hs_timezone']),
      source: humane(p['hs_analytics_source'])?.slice(0, 200) ?? null,
      // Where they are in the business's own funnel ("Lead", "Customer"), kept as a tag so it can be filtered on.
      tags: lifecycle ? [lifecycle.slice(0, 60)] : [],
      customFields,
      // Only what HubSpot says for certain: an unsubscribe from all email. Texting consent lives in subscription
      // types HubSpot doesn't hand over with the contact, so it is unknown rather than guessed.
      consent: [
        { channel: 'email', state: truthy(p['hs_email_optout']) ? 'opted_out' : 'unknown' },
      ],
    },
    {
      ...leftovers(p, [
        ...CONTACT_PROPS.filter((k) => k !== 'country' && k !== 'hs_lead_status'),
        ...(country ? ['country'] : []),
        'hs_object_id',
      ]),
      ...(labels['hs_lead_status'] ? { leadStatus: labels['hs_lead_status'] } : {}),
    },
    warnings,
    relationships,
  );
}

/** A stage's kind, from HubSpot's own flags when it has them, and from its name when it does not. */
function stageKind(stage: Record<string, unknown>, name: string): 'open' | 'won' | 'lost' {
  const meta = (stage['metadata'] ?? {}) as Record<string, unknown>;
  if (meta['isClosed'] !== undefined) {
    if (!truthy(meta['isClosed'])) return 'open';
    return Number(meta['probability']) >= 1 ? 'won' : 'lost';
  }
  const n = name.toLowerCase();
  if (/\b(won|sold|signed|closed[\s-]*won)\b/.test(n)) return 'won';
  if (/\b(lost|dead|closed[\s-]*lost|cancell?ed|abandoned|unqualified)\b/.test(n)) return 'lost';
  return 'open';
}

function pipelineEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const raw = Array.isArray(p['stages']) ? (p['stages'] as Record<string, unknown>[]) : [];
  const stages = raw
    .filter((s) => !truthy(s['archived']))
    .sort((a, b) => Number(a['displayOrder'] ?? 0) - Number(b['displayOrder'] ?? 0))
    .slice(0, 100)
    .map((s, i) => {
      const name = asString(s['label']) ?? `Stage ${i + 1}`;
      return {
        name: name.slice(0, 60),
        kind: stageKind(s, name),
        position: i,
        sourceId: asString(s['id']),
      };
    });
  return envelopeOf(
    record,
    context,
    'pipeline',
    'pipelines',
    {
      name: (asString(p['label']) ?? 'Pipeline').slice(0, 80),
      position: Math.max(0, Math.min(1000, Number(p['displayOrder'] ?? 0) || 0)),
      stages,
    },
    leftovers(p, ['id', 'label', 'displayOrder', 'stages', 'archived', 'createdAt', 'updatedAt']),
  );
}

function leadEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = propsOf(record);
  const won = truthy(p['hs_is_closed_won']);
  const closed = won || truthy(p['hs_is_closed']);
  const status = won ? 'won' : closed ? 'lost' : 'open';
  const contactId = firstLinked(record.payload, 'contacts');
  const companyId = firstLinked(record.payload, 'companies');
  // A deal belongs to its contact, or to its company when nobody is named on it.
  const relationships: Relationships = recordRefs(record.payload);
  const pipeline = asString(p['pipeline']);
  if (pipeline)
    relationships.push({
      category: 'pipelines',
      objectType: 'pipeline',
      objectId: pipeline,
      role: 'pipeline',
      required: true,
    });
  relationships.push(...ownerRef(p));
  const warnings: Warning[] = [];
  if (!contactId && !companyId)
    warnings.push({
      code: 'hubspot.deal_without_contact',
      field: 'associations',
      message:
        'Some deals had no contact or company on them in HubSpot. A lead here belongs to a customer or a company, so those stay in HubSpot until one is added to them there.',
    });
  const customFields = customOf(record, context, 'deals', 'Leads’', warnings);
  const currency = asString(p['deal_currency_code']);
  if (currency && currency.toUpperCase() !== 'USD')
    warnings.push({
      code: 'hubspot.deal_currency',
      field: 'deal_currency_code',
      message: `Some deals were in ${currency.toUpperCase()}; their amounts come across as the same number, and the currency is kept with them.`,
    });
  const closeDate = asDate(p['closedate']);
  return envelopeOf(
    record,
    context,
    'lead',
    'opportunities',
    {
      title: (asString(p['dealname']) ?? 'Deal').slice(0, 160),
      valueCents: cents(p['amount']),
      status,
      source: humane(p['hs_analytics_source'])?.slice(0, 200) ?? null,
      sourceStageId: asString(p['dealstage']),
      expectedCloseOn: !closed && closeDate ? closeDate.toISOString().slice(0, 10) : null,
      stageEnteredAt:
        iso(p['hs_v2_date_entered_current_stage']) ?? record.sourceCreatedAt?.toISOString() ?? null,
      closedAt: closed
        ? (closeDate?.toISOString() ?? record.sourceUpdatedAt?.toISOString() ?? null)
        : null,
      lostReason:
        status === 'lost' ? (asString(p['closed_lost_reason'])?.slice(0, 300) ?? null) : null,
      customFields,
    },
    {
      ...leftovers(p, [
        'dealname',
        'amount',
        'dealstage',
        'pipeline',
        'closedate',
        'hs_is_closed',
        'hs_is_closed_won',
        'closed_lost_reason',
        'hubspot_owner_id',
        'hs_analytics_source',
        'hs_v2_date_entered_current_stage',
        'createdate',
        'hs_lastmodifieddate',
        'hs_object_id',
      ]),
      associations: record.payload['associations'],
    },
    warnings,
    relationships,
  );
}

function noteEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = propsOf(record);
  const refs = recordRefs(record.payload);
  return envelopeOf(
    record,
    context,
    'note',
    'tasks',
    {
      body: (plain(p['hs_note_body']) ?? '(empty note)').slice(0, 10_000),
      occurredAt: (asDate(p['hs_timestamp']) ?? record.sourceCreatedAt ?? new Date()).toISOString(),
    },
    {
      // Its files, if any, come with Files, on the record the note is on.
      ...leftovers(p, ['hs_note_body', 'hs_timestamp', 'hubspot_owner_id', 'hs_object_id']),
      associations: record.payload['associations'],
    },
    refs.length ? [] : [ON_NOTHING],
    [...refs, ...ownerRef(p)],
  );
}

function taskEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = propsOf(record);
  const refs = recordRefs(record.payload);
  const done = (asString(p['hs_task_status']) ?? '').toUpperCase() === 'COMPLETED';
  return envelopeOf(
    record,
    context,
    'task',
    'tasks',
    {
      title: (asString(p['hs_task_subject']) ?? 'Task').slice(0, 200),
      notes: plain(p['hs_task_body'])?.slice(0, 10_000) ?? null,
      dueAt: iso(p['hs_timestamp']),
      doneAt: done
        ? (iso(p['hs_task_completion_date']) ??
          (record.sourceUpdatedAt ?? new Date()).toISOString())
        : null,
    },
    {
      ...leftovers(p, [
        'hs_task_subject',
        'hs_task_body',
        'hs_task_status',
        'hs_task_completion_date',
        'hs_timestamp',
        'hubspot_owner_id',
        'hs_object_id',
      ]),
      associations: record.payload['associations'],
    },
    refs.length ? [] : [ON_NOTHING],
    [...refs, ...ownerRef(p)],
  );
}

/** A file that was on a note, on the contact, deal or company the note was on. */
function fileEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const refs = recordRefs(p);
  const size = Number(p['size']);
  return envelopeOf(
    record,
    context,
    'file',
    'files',
    {
      url: asString(p['url'])!.slice(0, 4000),
      name: (asString(p['name']) ?? 'File').slice(0, 300),
      mime: null,
      sizeBytes: Number.isFinite(size) && size >= 0 ? Math.round(size) : null,
      addedAt: asString(p['addedAt']),
    },
    leftovers(p, ['url', 'name', 'size', 'addedAt', 'associations']),
    refs.length ? [] : [ON_NOTHING],
    refs,
  );
}

function conversationEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const email = asString(p['email']);
  const phone = asString(p['phone']);
  const isEmail = p['channel'] === 'email';
  const channel = isEmail ? 'email' : 'sms';
  return envelopeOf(
    record,
    context,
    'conversation',
    'conversations',
    {
      channel,
      channelName: null,
      counterpart:
        (isEmail ? (email ?? phone) : (phone ?? email)) ??
        asString(p['name']) ??
        asString(p['contactId']) ??
        'unknown',
      phone: phone?.slice(0, 40) ?? null,
      email: email?.slice(0, 320) ?? null,
      subject: null,
      // Open, as GoHighLevel's are: history in the inbox by its date, asking nobody for anything.
      status: 'open',
      startedAt: record.sourceCreatedAt?.toISOString() ?? null,
      lastMessageAt: null,
    },
    {},
    [],
    contactRef(asString(p['contactId'])),
  );
}

/** The thread an activity goes in: its contact's email thread or phone thread. */
const threadRef = (contactId: string | null, kind: 'email' | 'phone'): Relationships => [
  {
    category: 'conversations',
    objectType: 'conversation',
    objectId: contactId ? `${contactId}:${kind}` : '',
    role: 'conversation',
    required: true,
  },
];

const EMAIL_STATUS: Readonly<Record<string, 'sent' | 'delivered' | 'failed' | 'bounced'>> = {
  SENT: 'delivered',
  BOUNCED: 'bounced',
  FAILED: 'failed',
  SCHEDULED: 'sent',
  SENDING: 'sent',
};

function emailEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = propsOf(record);
  const contactId = firstLinked(record.payload, 'contacts');
  let headers: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(asString(p['hs_email_headers']) ?? '{}') as unknown;
    if (parsed && typeof parsed === 'object') headers = parsed as Record<string, unknown>;
  } catch {
    // Unreadable headers: the plain from and to below stand in.
  }
  const addressOf = (v: unknown) => asString((v as Record<string, unknown> | null)?.['email']);
  const from = addressOf(headers['from']) ?? asString(p['hs_email_from_email']);
  const to = Array.isArray(headers['to'])
    ? (headers['to'] as unknown[]).map(addressOf).filter((a): a is string => !!a)
    : semis(p['hs_email_to_email']);
  const rawStatus = (asString(p['hs_email_status']) ?? '').toUpperCase();
  const direction =
    (asString(p['hs_email_direction']) ?? '').toUpperCase() === 'INCOMING_EMAIL'
      ? 'inbound'
      : 'outbound';
  const attachments = Array.isArray(record.payload['attachments'])
    ? (record.payload['attachments'] as Record<string, unknown>[])
    : [];
  const missing = Number(record.payload['attachmentsMissing'] ?? 0);
  const warnings: Warning[] = [];
  if (!contactId) warnings.push(NOT_ON_A_CONTACT);
  if (missing > 0)
    warnings.push({
      code: 'hubspot.attachments_not_reached',
      field: 'hs_attachment_ids',
      message:
        'Some email attachments stayed in HubSpot, because the key can’t read files. Add the files and files.ui_hidden.read access to the key, then press Try again to bring them.',
    });
  const text = asString(p['hs_email_text']);
  const html = asString(p['hs_email_html']);
  if (!text && !html)
    warnings.push({
      code: 'hubspot.email_body_hidden',
      field: 'hs_email_text',
      message:
        'Some emails came across without their words. HubSpot shows an email’s words only to a key with the sales email read access (sales-email-read).',
    });
  return envelopeOf(
    record,
    context,
    'message',
    'messages',
    {
      channel: 'email',
      channelName: null,
      direction,
      status: direction === 'inbound' ? 'received' : (EMAIL_STATUS[rawStatus] ?? 'delivered'),
      subject: asString(p['hs_email_subject'])?.slice(0, 400) ?? null,
      body: text?.slice(0, 100_000) ?? null,
      bodyHtml: html?.slice(0, 400_000) ?? null,
      fromAddress: from?.slice(0, 320) ?? null,
      toAddresses: to.slice(0, 50).map((a) => a.slice(0, 320)),
      occurredAt: (asDate(p['hs_timestamp']) ?? record.sourceCreatedAt ?? new Date()).toISOString(),
      media: attachments
        .filter((a) => asString(a['url']))
        .slice(0, 50)
        .map((a) => ({
          url: asString(a['url'])!.slice(0, 2000),
          name: asString(a['name'])?.slice(0, 300) ?? null,
          mime: null,
          sizeBytes:
            Number.isFinite(Number(a['size'])) && Number(a['size']) > 0
              ? Math.round(Number(a['size']))
              : null,
        })),
      providerMessageId: record.objectId,
    },
    {
      ...leftovers(p, [
        'hs_email_subject',
        'hs_email_text',
        'hs_email_html',
        'hs_email_direction',
        'hs_email_status',
        'hs_email_headers',
        'hs_email_from_email',
        'hs_email_to_email',
        'hs_attachment_ids',
        'hs_timestamp',
        'hs_object_id',
      ]),
      ...(Array.isArray(headers['cc']) && (headers['cc'] as unknown[]).length
        ? { cc: (headers['cc'] as unknown[]).map(addressOf).filter(Boolean) }
        : {}),
    },
    warnings,
    threadRef(contactId, 'email'),
  );
}

const COMMUNICATION_CHANNELS: Readonly<
  Record<string, { channel: 'sms' | 'chat'; name: string | null }>
> = {
  SMS: { channel: 'sms', name: null },
  WHATS_APP: { channel: 'chat', name: 'whatsapp' },
  LINKEDIN_MESSAGE: { channel: 'chat', name: 'linkedin' },
};

function communicationEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = propsOf(record);
  const contactId = firstLinked(record.payload, 'contacts');
  const raw = (asString(p['hs_communication_channel_type']) ?? '').toUpperCase();
  const { channel, name } = COMMUNICATION_CHANNELS[raw] ?? {
    channel: 'chat' as const,
    name: raw ? raw.toLowerCase().replace(/_/g, ' ').slice(0, 40) : null,
  };
  const warnings: Warning[] = [
    {
      code: 'hubspot.direction_unknown',
      field: 'hs_communication_channel_type',
      message:
        'HubSpot doesn’t say which way a logged text, WhatsApp or LinkedIn message went, so each one shows as sent by you.',
    },
  ];
  if (!contactId) warnings.push(NOT_ON_A_CONTACT);
  return envelopeOf(
    record,
    context,
    'message',
    'messages',
    {
      channel,
      channelName: name,
      direction: 'outbound',
      status: 'delivered',
      subject: null,
      body: plain(p['hs_communication_body'])?.slice(0, 100_000) ?? null,
      bodyHtml: null,
      fromAddress: null,
      toAddresses: [],
      occurredAt: (asDate(p['hs_timestamp']) ?? record.sourceCreatedAt ?? new Date()).toISOString(),
      media: [],
      providerMessageId: record.objectId,
    },
    {
      ...leftovers(p, ['hs_communication_body', 'hs_timestamp', 'hs_object_id']),
      ...(name ? { realChannel: name } : {}),
    },
    warnings,
    threadRef(contactId, 'phone'),
  );
}

const CALL_STATUS: Readonly<
  Record<string, 'completed' | 'no_answer' | 'busy' | 'failed' | 'canceled'>
> = {
  COMPLETED: 'completed',
  NO_ANSWER: 'no_answer',
  BUSY: 'busy',
  FAILED: 'failed',
  CANCELED: 'canceled',
  MISSED: 'no_answer',
};

/** HubSpot's own call outcomes, by the id it keeps them under. Custom outcomes are the business's own. */
const DISPOSITIONS: Readonly<
  Record<string, { status?: 'no_answer' | 'busy'; voicemail?: boolean }>
> = {
  '9d9162e7-6cf3-4944-bf63-4dff82258764': { status: 'busy' },
  '73a0d17f-1163-4015-bdd5-ec830791da20': { status: 'no_answer' },
  'b2cf5968-551e-4856-9783-52b3da59a7d0': { voicemail: true },
};

/**
 * A call, and the notes somebody typed against it. A call here has no notes of its own, and in HubSpot those
 * notes are often the whole point ("left a message, try Tuesday"), so they come across as a note on the customer
 * beside the call rather than being lost.
 */
function callEnvelopes(record: SourceRecord, context: MappingContext): CanonicalEnvelope[] {
  const p = propsOf(record);
  const contactId = firstLinked(record.payload, 'contacts');
  const disposition = DISPOSITIONS[asString(p['hs_call_disposition']) ?? ''] ?? {};
  const rawStatus = (asString(p['hs_call_status']) ?? '').toUpperCase();
  const isVoicemail = truthy(p['hs_call_has_voicemail']) || disposition.voicemail === true;
  const ms = Number(asString(p['hs_call_duration']) ?? NaN);
  const duration = Number.isFinite(ms) && ms >= 0 ? Math.round(ms / 1000) : null;
  const startedAt = (
    asDate(p['hs_timestamp']) ??
    record.sourceCreatedAt ??
    new Date()
  ).toISOString();
  const call = envelopeOf(
    record,
    context,
    'call',
    'calls',
    {
      direction:
        (asString(p['hs_call_direction']) ?? '').toUpperCase() === 'INBOUND'
          ? 'inbound'
          : 'outbound',
      status: disposition.status ?? CALL_STATUS[rawStatus] ?? 'completed',
      fromNumber: asString(p['hs_call_from_number'])?.slice(0, 40) ?? null,
      toNumber: asString(p['hs_call_to_number'])?.slice(0, 40) ?? null,
      startedAt,
      endedAt: duration
        ? new Date(new Date(startedAt).getTime() + duration * 1000).toISOString()
        : null,
      durationSeconds: duration !== null ? Math.min(duration, 86_400) : null,
      isVoicemail,
      recordingUrl: asString(p['hs_call_recording_url'])?.slice(0, 2000) ?? null,
      recordingSeconds: duration !== null ? Math.min(duration, 86_400) : null,
      transcript: null,
      providerCallId: record.objectId,
    },
    leftovers(p, [
      'hs_call_direction',
      'hs_call_status',
      'hs_call_duration',
      'hs_call_from_number',
      'hs_call_to_number',
      'hs_call_recording_url',
      'hs_call_has_voicemail',
      'hs_timestamp',
      'hs_object_id',
    ]),
    contactId ? [] : [NOT_ON_A_CONTACT],
    threadRef(contactId, 'phone'),
  );
  const said = plain(p['hs_call_body']);
  if (!said || !contactId) return [call];
  const title = asString(p['hs_call_title']);
  const note = envelopeOf(
    record,
    context,
    'note',
    'calls',
    {
      body: `${title ? `Call: ${title}` : 'Call notes'}\n${said}`.slice(0, 10_000),
      occurredAt: startedAt,
    },
    {},
    [],
    [...contactRef(contactId), ...ownerRef(p)],
    // Its own source type, so the call and its notes are two records here and neither is taken for the other.
    'call_note',
  );
  return [call, note];
}

function calendarEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  return envelopeOf(
    record,
    context,
    'calendar',
    'calendars',
    {
      name: asString(record.payload['name']) ?? 'HubSpot meetings',
      description: 'Meetings brought across from HubSpot.',
      timezone: context.timezone,
      minutes: 30,
      active: true,
    },
    {},
  );
}

const MEETING_STATUS: Readonly<
  Record<string, 'scheduled' | 'completed' | 'cancelled' | 'no_show'>
> = {
  SCHEDULED: 'scheduled',
  COMPLETED: 'completed',
  RESCHEDULED: 'cancelled',
  CANCELED: 'cancelled',
  CANCELLED: 'cancelled',
  NO_SHOW: 'no_show',
};

function meetingEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = propsOf(record);
  const startsAt =
    asDate(p['hs_meeting_start_time']) ??
    asDate(p['hs_timestamp']) ??
    record.sourceCreatedAt ??
    new Date();
  const ends = asDate(p['hs_meeting_end_time']);
  const endsAt =
    ends && ends.getTime() > startsAt.getTime() ? ends : new Date(startsAt.getTime() + 30 * 60_000);
  const rawStatus = (asString(p['hs_meeting_outcome']) ?? '').toUpperCase().replace(/[\s-]+/g, '_');
  const contactId = firstLinked(record.payload, 'contacts');
  const relationships: Relationships = [
    {
      category: 'calendars',
      objectType: 'calendar',
      objectId: MEETINGS_CALENDAR_ID,
      role: 'calendar',
      required: true,
    },
    ...ownerRef(p),
  ];
  if (contactId)
    relationships.push({
      category: 'contacts',
      objectType: 'contact',
      objectId: contactId,
      role: 'contact',
      required: false,
    });
  const notes = [plain(p['hs_meeting_body']), plain(p['hs_internal_meeting_notes'])]
    .filter(Boolean)
    .join('\n\n');
  return envelopeOf(
    record,
    context,
    'appointment',
    'appointments',
    {
      title: (asString(p['hs_meeting_title']) ?? 'Meeting').slice(0, 200),
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
      status: MEETING_STATUS[rawStatus] ?? 'scheduled',
      notes: notes ? notes.slice(0, 5000) : null,
      where: asString(p['hs_meeting_location'])?.slice(0, 500) ?? null,
    },
    leftovers(p, [
      'hs_meeting_title',
      'hs_meeting_body',
      'hs_internal_meeting_notes',
      'hs_meeting_start_time',
      'hs_meeting_end_time',
      'hs_meeting_outcome',
      'hs_meeting_location',
      'hs_timestamp',
      'hubspot_owner_id',
      'hs_object_id',
    ]),
    ends
      ? []
      : [
          {
            code: 'mapping.appointment_length_assumed',
            field: 'hs_meeting_end_time',
            message:
              'HubSpot did not say how long some meetings were, so those come across as half an hour.',
          },
        ],
    relationships,
  );
}

function productEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = propsOf(record);
  const repeats = asString(p['recurringbillingfrequency']);
  return envelopeOf(
    record,
    context,
    'product',
    'products',
    {
      name: (asString(p['name']) ?? asString(p['hs_sku']) ?? 'Product').slice(0, 200),
      description: plain(p['description'])?.slice(0, 2000) ?? null,
      unitPriceCents: cents(p['price']),
      unitLabel: 'each',
      taxable: true,
      active: true,
      options: [],
    },
    leftovers(p, [
      'name',
      'description',
      'price',
      'createdate',
      'hs_lastmodifieddate',
      'hs_object_id',
    ]),
    repeats
      ? [
          {
            code: 'hubspot.product_repeats',
            field: 'recurringbillingfrequency',
            message:
              'Some products were billed on repeat in HubSpot. Each comes across at its price; how often it billed is kept with it.',
          },
        ]
      : [],
  );
}
