/**
 * Reading Salesforce.
 *
 * The only file in HandsFreeOS that knows what a Salesforce record looks like. Everything past `normalize` is the
 * canonical shape, exactly as it is for GoHighLevel, and the import engine cannot tell the two apart. Nothing here
 * writes to Salesforce: every request reads, apart from the sign-in itself and handing a sign-in back.
 *
 * **One door: signing in.** Salesforce has no key a business can paste, so a person signs in to their own org
 * through HandsFreeOS's app, with PKCE, which Salesforce has required of new apps since 2026. The sign-in answers
 * with the org's own address (`instance_url`) beside the token, and every later request goes there. The two are
 * sealed together as the access token, so nothing else in HandsFreeOS has to know Salesforce works that way.
 *
 * **Tokens.** Salesforce never says when an access token runs out: that is each org's session timeout, fifteen
 * minutes at the least. So a token is treated as good for fourteen, and the engine swaps it for a fresh one before
 * then. An app may be set to hand out a new refresh token every time one is used, so a refresh is never asked for
 * twice at once from here, and the newest refresh token is always the one kept.
 *
 * **What comes across** (checked against Salesforce's REST API docs on 3 Dec 2026):
 *   - users, so their names stay on what they did;
 *   - custom fields on accounts, contacts, leads and opportunities, with their values;
 *   - accounts, as companies (person accounts come across as the customer they are, not as a company);
 *   - contacts, and leads not yet converted, as customers (a lead is tagged with its status);
 *   - opportunities, as leads here, in one pipeline made from the org's opportunity stages;
 *   - tasks, notes and enhanced notes on a contact, lead, account or opportunity (a logged call or email is a note);
 *   - events, as visits on one calendar called “Salesforce events”;
 *   - files and attachments kept on a contact, lead, account or opportunity.
 *
 * Every list pages by record Id with `Id > last ORDER BY Id`, so a page asked for twice is the same page, and a move
 * that stopped carries on from the last Id it saved. Each page is 200 records, the most `FIELDS(ALL)` allows.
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
  SourceRateLimitError,
  migrationCategory,
  releaseCapability,
} from '@hfos/core/server';
import { htmlToText } from '../../email/render';

export const SALESFORCE_ADAPTER_VERSION = '1.0.0';

/** The REST API version asked for. Every org has had it since Summer '25, so none is too old for it. */
const API = 'v64.0';
/** The most `FIELDS(ALL)` returns in one query, and so one page. */
const PAGE = 200;
/** How long a token is trusted for. The shortest session timeout an org can set is fifteen minutes. */
const TOKEN_LIFE_MS = 14 * 60_000;
/** How many times a request that dropped, or met a busy Salesforce, is asked, in all. */
const NETWORK_TRIES = 3;
/** How many note bodies are fetched at once. */
const NOTE_CONCURRENCY = 4;
/**
 * The share of the org's daily API allowance a move may use before it waits. The rest is the business's own:
 * the apps it has plugged into Salesforce stop working for the day when the allowance runs out.
 */
const DAILY_SHARE = 0.8;
/** How long a move waits when the allowance is mostly used, before it looks again. */
const DAILY_WAIT_MS = 30 * 60_000;

export interface SalesforceConfig {
  /** HandsFreeOS's app in Salesforce: its Consumer Key and Consumer Secret. */
  readonly clientId: string;
  readonly clientSecret: string;
  /** Where people sign in. `https://test.salesforce.com` reads a sandbox instead. */
  readonly loginUrl?: string;
  readonly configured: boolean;
}

/** What the sign-in asks for: reading through the API, and staying signed in while the move runs. */
export const SALESFORCE_SCOPES: readonly string[] = ['api', 'refresh_token'];

export class SalesforceError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
  ) {
    super(message);
    this.name = 'SalesforceError';
  }
}

// ---------- the org's address, sealed with its token ----------

interface Session {
  readonly instance: string;
  readonly token: string;
}

/** Salesforce's own hosts. A token is never sent anywhere else, whatever an answer says. */
const SALESFORCE_HOST =
  /(^|\.)(salesforce\.com|force\.com|cloudforce\.com|database\.com|salesforce\.mil|sfcrmproducts\.cn)$/;

function instanceOf(raw: unknown): string {
  try {
    const url = new URL(String(raw));
    if (url.protocol === 'https:' && SALESFORCE_HOST.test(url.hostname.toLowerCase()))
      return url.origin;
  } catch {
    // Not an address at all.
  }
  throw new SalesforceError(
    'Salesforce answered with an address that isn’t one of its own, so nothing was kept. Try connecting again.',
    502,
    'bad_instance',
  );
}

export const packSession = (s: Session): string =>
  JSON.stringify({ v: 1, instance: s.instance, token: s.token });

export function openSession(accessToken: string): Session {
  try {
    const parsed = JSON.parse(accessToken) as { instance?: unknown; token?: unknown };
    if (typeof parsed.token === 'string' && parsed.token)
      return { instance: instanceOf(parsed.instance), token: parsed.token };
  } catch {
    // Falls through to the plain words below.
  }
  throw new SalesforceError(
    'This Salesforce sign-in is from an older version. Connect Salesforce again.',
    401,
    'reauth_required',
  );
}

// ---------- small readers ----------

const checksum = (v: unknown) =>
  createHash('sha256')
    .update(typeof v === 'string' ? v : JSON.stringify(v))
    .digest('hex');

const asString = (v: unknown): string | null => {
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t ? t : null;
};

const asDate = (v: unknown): Date | null => {
  const s = asString(v);
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
};

/** A date with no time (a task's due day, an opportunity's close day), at noon UTC so it is that day nearly everywhere. */
const dayAt = (v: unknown): string | null => {
  const s = asString(v);
  return s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T12:00:00.000Z` : null;
};

const truthy = (v: unknown): boolean => v === true || asString(v)?.toLowerCase() === 'true';

const cents = (v: unknown): number => {
  const n = typeof v === 'number' ? v : Number(asString(v) ?? '');
  return Number.isFinite(n) && n > 0 ? Math.min(Math.round(n * 100), 1_000_000_000_000) : 0;
};

/** A record Id, checked before it goes into a query. */
const ID = /^[a-zA-Z0-9]{15,18}$/;
const quoteIds = (ids: readonly string[]) =>
  ids
    .filter((id) => ID.test(id))
    .map((id) => `'${id}'`)
    .join(',');

/** What kind of record an Id is, by its first three characters. */
const KIND_BY_PREFIX: Readonly<
  Record<string, 'account' | 'contact' | 'lead' | 'opportunity' | 'user'>
> = {
  '001': 'account',
  '003': 'contact',
  '00Q': 'lead',
  '006': 'opportunity',
  '005': 'user',
};
const kindOf = (id: unknown) => {
  const s = asString(id);
  return s && ID.test(s) ? (KIND_BY_PREFIX[s.slice(0, 3)] ?? null) : null;
};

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
  germany: 'DE',
  france: 'FR',
  spain: 'ES',
  italy: 'IT',
  india: 'IN',
  philippines: 'PH',
  'south africa': 'ZA',
  netherlands: 'NL',
  brazil: 'BR',
};

/** A two-letter country, from the org's country code when it keeps one, or the name typed in. */
export function countryCode(code: unknown, name: unknown): string | null {
  const c = asString(code);
  if (c && /^[a-z]{2}$/i.test(c)) return c.toUpperCase();
  const n = asString(name);
  if (!n) return null;
  if (/^[a-z]{2}$/i.test(n)) return n.toUpperCase();
  return COUNTRY_NAMES[n.toLowerCase()] ?? null;
}

/** A street that may be several lines, as its first line and the rest. */
const streetLines = (v: unknown): { line1: string | null; line2: string | null } => {
  const lines = (asString(v) ?? '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  return {
    line1: lines[0]?.slice(0, 200) ?? null,
    line2: lines.slice(1).join(', ').slice(0, 200) || null,
  };
};

async function inPool<T, R>(
  items: readonly T[],
  size: number,
  work: (item: T) => Promise<R>,
): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await work(items[i]!);
      }
    }),
  );
  return out;
}

// ---------- what is read, and how ----------

type Row = Record<string, unknown> & { Id?: unknown; attributes?: unknown };

/** One walk through one kind of Salesforce record. */
interface Walk {
  /** The source object type it is staged and mapped under here. */
  readonly objectType: string;
  /** Salesforce's name for it. */
  readonly from: string;
  readonly fields: string;
  /** Narrows what is read: a fixed filter, or one that depends on what the org has switched on. */
  readonly where?: (org: OrgShape) => string | null;
  /** Whether `where` needs to know the org's shape, which costs a request the first time. */
  readonly asksOrg?: boolean;
  /** The field that says when a record last changed. */
  readonly changed?: string;
}

/** What one org has switched on that changes how it is read. */
interface OrgShape {
  readonly personAccounts: boolean;
}
const NO_EXTRAS: OrgShape = { personAccounts: false };

const USER_FIELDS =
  'Id, FirstName, LastName, Email, Phone, MobilePhone, Title, IsActive, UserType, Profile.Name, UserRole.Name, CreatedDate, SystemModstamp';

const WALKS = {
  user: {
    objectType: 'user',
    from: 'User',
    fields: USER_FIELDS,
    where: () => "UserType = 'Standard'",
  },
  account: {
    objectType: 'account',
    from: 'Account',
    fields: 'FIELDS(ALL)',
    where: (org) => (org.personAccounts ? 'IsPersonAccount = false' : ''),
    asksOrg: true,
  },
  contact: { objectType: 'contact', from: 'Contact', fields: 'FIELDS(ALL)' },
  lead: {
    objectType: 'lead',
    from: 'Lead',
    fields: 'FIELDS(ALL)',
    where: () => 'IsConverted = false',
  },
  opportunity: { objectType: 'opportunity', from: 'Opportunity', fields: 'FIELDS(ALL)' },
  task: {
    objectType: 'task',
    from: 'Task',
    fields: 'FIELDS(ALL)',
    // A task tied to nothing is somebody's own to-do, with no customer to go on here.
    where: () => '(WhoId != null OR WhatId != null) AND IsRecurrence = false',
  },
  note: {
    objectType: 'note',
    from: 'Note',
    fields:
      'Id, Title, Body, ParentId, OwnerId, IsPrivate, CreatedDate, LastModifiedDate, SystemModstamp',
  },
  event: {
    objectType: 'event',
    from: 'Event',
    fields: 'FIELDS(ALL)',
    // An invitee's copy of an event, and the head of a repeating series, are not visits of their own.
    where: () => 'IsChild = false AND IsRecurrence = false',
  },
  attachment: {
    objectType: 'attachment',
    from: 'Attachment',
    fields:
      'Id, Name, ContentType, BodyLength, ParentId, OwnerId, IsPrivate, CreatedDate, SystemModstamp',
  },
} satisfies Record<string, Walk>;

/** The records whose files and enhanced notes are looked for, in the order a file finds its home. */
const PARENTS: readonly Walk[] = [
  { ...WALKS.contact, fields: 'Id' },
  { ...WALKS.lead, fields: 'Id' },
  { ...WALKS.account, fields: 'Id' },
  { ...WALKS.opportunity, fields: 'Id' },
];

/** The objects custom fields are read from, and what each is here. */
const FIELD_OBJECTS: readonly (readonly [string, 'company' | 'contact' | 'lead'])[] = [
  ['Account', 'company'],
  ['Contact', 'contact'],
  ['Lead', 'contact'],
  ['Opportunity', 'lead'],
];

/** Salesforce's field types, as the canonical ones. Lookups, formulas and compound fields have no value of their own. */
const FIELD_TYPES: Readonly<Record<string, string>> = {
  string: 'text',
  textarea: 'long_text',
  picklist: 'choice',
  multipicklist: 'multi_choice',
  combobox: 'choice',
  boolean: 'boolean',
  int: 'number',
  long: 'number',
  double: 'number',
  percent: 'number',
  currency: 'money',
  date: 'date',
  datetime: 'datetime',
  time: 'text',
  phone: 'phone',
  email: 'email',
  url: 'url',
  encryptedstring: 'text',
};

/** Every category this adapter counts, in the order the scan shows them. */
const SCANNED = [
  'users',
  'custom_fields',
  'companies',
  'contacts',
  'pipelines',
  'opportunities',
  'tasks',
  'calendars',
  'appointments',
  'files',
] as const;

/** The one pipeline every opportunity lands in, and the one calendar every event lands on. */
const PIPELINE_ID = 'opportunities';
const CALENDAR_ID = 'events';

/** Said under a category on the scan, where a plain count would leave a business guessing. */
const SCAN_NOTES: Readonly<Record<string, string>> = {
  contacts:
    'Contacts, and leads not yet converted. A lead comes across as a customer tagged with its lead status.',
  pipelines:
    'Your opportunity stages come across as one pipeline. Closed won and closed lost stages stay won and lost.',
  tasks:
    'Tasks, notes and enhanced notes on a contact, lead, account or opportunity. Logged calls and emails come across as notes. Enhanced notes are counted as they come across.',
  calendars:
    'Your Salesforce events come across on one calendar, “Salesforce events”, until you set its hours.',
  files:
    'Files and attachments kept on a contact, lead, account or opportunity. Salesforce can’t count these ahead, so the number arrives with them.',
};

// ---------- the adapter ----------

export function createSalesforceAdapter(config: SalesforceConfig): CrmSourceAdapter {
  const loginUrl = (config.loginUrl || 'https://login.salesforce.com').replace(/\/+$/, '');

  const notConfigured = () =>
    new SalesforceError('Salesforce isn’t set up on this server yet.', 501, 'sign_in_unavailable');

  /** The org's daily allowance as Salesforce last reported it, so a move stops short of using it up. */
  const usage = new Map<string, { used: number; max: number; at: number }>();

  const readUsage = (instance: string, header: string | null) => {
    const m = /api-usage=(\d+)\/(\d+)/.exec(header ?? '');
    if (m) usage.set(instance, { used: Number(m[1]), max: Number(m[2]), at: Date.now() });
  };

  const waitIfSpent = (instance: string) => {
    const u = usage.get(instance);
    if (!u || u.max <= 0 || Date.now() - u.at > DAILY_WAIT_MS) return;
    if (u.used / u.max >= DAILY_SHARE)
      throw new SourceRateLimitError(
        `Salesforce has used ${Math.round((u.used / u.max) * 100)}% of today’s API allowance for this org, so the move waits and leaves the rest for your other apps.`,
        DAILY_WAIT_MS,
      );
  };

  const callOnce = async (
    session: Session,
    path: string,
    timeoutMs: number,
    accept: string,
  ): Promise<Response> => {
    waitIfSpent(session.instance);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${session.instance}${path}`, {
        headers: { authorization: `Bearer ${session.token}`, accept },
        signal: controller.signal,
      });
      readUsage(session.instance, res.headers.get('sforce-limit-info'));
      if (res.ok) return res;
      const text = await res.text().catch(() => '');
      let said: { message?: string; errorCode?: string } = {};
      try {
        const parsed = JSON.parse(text) as unknown;
        said = (Array.isArray(parsed) ? parsed[0] : parsed) as typeof said;
      } catch {
        // Not JSON: the status says enough.
      }
      const errorCode = said?.errorCode ?? '';
      if (errorCode === 'REQUEST_LIMIT_EXCEEDED')
        throw new SourceRateLimitError(
          'Salesforce’s API allowance for this org is used up for now. The move carries on once some of it frees up.',
          60 * 60_000,
        );
      if (errorCode === 'API_DISABLED_FOR_ORG' || errorCode === 'API_CURRENTLY_DISABLED')
        throw new SalesforceError(
          'This Salesforce org doesn’t let other apps read it: API access is off. It comes with Enterprise, Unlimited, Developer and Pro Suite, or as an add-on from Salesforce for other editions. Ask Salesforce to turn it on, then connect again.',
          403,
          'api_disabled',
        );
      const code =
        res.status === 401 || errorCode === 'INVALID_SESSION_ID'
          ? 'unauthorized'
          : res.status === 403 ||
              errorCode === 'INSUFFICIENT_ACCESS' ||
              errorCode === 'INVALID_TYPE' ||
              errorCode === 'INSUFFICIENT_ACCESS_OR_READONLY'
            ? 'forbidden'
            : res.status === 404
              ? 'not_found'
              : errorCode === 'INVALID_FIELD'
                ? 'invalid_field'
                : 'http_error';
      throw new SalesforceError(
        `Salesforce answered ${res.status}${said?.message ? `: ${said.message.slice(0, 200)}` : ''}`,
        res.status,
        code,
      );
    } finally {
      clearTimeout(timer);
    }
  };

  /** One request, asked again after a dropped connection or a busy answer. Every one of them reads. */
  const fetchOk = async (
    session: Session,
    path: string,
    { timeoutMs = 60_000, accept = 'application/json' } = {},
  ): Promise<Response> => {
    for (let attempt = 1; ; attempt++) {
      try {
        return await callOnce(session, path, timeoutMs, accept);
      } catch (e) {
        const dropped =
          !(e instanceof SalesforceError) &&
          !(e instanceof SourceRateLimitError) &&
          !(e instanceof Error && e.name === 'SourceRateLimitError');
        const busy = e instanceof SalesforceError && [500, 502, 503, 504].includes(e.status);
        if ((dropped || busy) && attempt < NETWORK_TRIES) {
          await new Promise((r) => setTimeout(r, 1_000 * attempt));
          continue;
        }
        throw e;
      }
    }
  };

  const call = async <T>(session: Session, path: string): Promise<T> =>
    (await (await fetchOk(session, path)).json()) as T;

  const query = async (session: Session, soql: string) =>
    call<{ totalSize?: number; done?: boolean; records?: Row[] }>(
      session,
      `/services/data/${API}/query?q=${encodeURIComponent(soql)}`,
    );

  const count = async (session: Session, soql: string): Promise<number> =>
    Number((await query(session, soql)).totalSize ?? 0);

  // ---------- the org ----------

  const orgShapes = new Map<string, OrgShape>();
  /** Whether this org has person accounts, asked once: the field only exists where they are switched on. */
  const orgShape = async (session: Session): Promise<OrgShape> => {
    const held = orgShapes.get(session.instance);
    if (held) return held;
    let personAccounts = false;
    try {
      await query(session, 'SELECT Id FROM Account WHERE IsPersonAccount = true LIMIT 1');
      personAccounts = true;
    } catch (e) {
      if (!(e instanceof SalesforceError) || !['invalid_field', 'http_error'].includes(e.code))
        throw e;
    }
    const shape = { personAccounts };
    orgShapes.set(session.instance, shape);
    return shape;
  };

  /** The contact behind each person account named, for an opportunity, task or file kept on the account. */
  const personContacts = async (
    session: Session,
    accountIds: readonly string[],
  ): Promise<ReadonlyMap<string, string>> => {
    const ids = quoteIds([...new Set(accountIds)]);
    if (!ids || !(await orgShape(session)).personAccounts) return new Map();
    const found = await query(
      session,
      `SELECT Id, PersonContactId FROM Account WHERE IsPersonAccount = true AND Id IN (${ids})`,
    );
    return new Map(
      (found.records ?? []).flatMap((r) => {
        const id = asString(r.Id);
        const contact = asString(r['PersonContactId']);
        return id && contact ? [[id, contact] as const] : [];
      }),
    );
  };

  const orgDetails = async (session: Session) => {
    const found = await query(
      session,
      'SELECT Id, Name, TimeZoneSidKey, DefaultLocaleSidKey FROM Organization LIMIT 1',
    );
    const org = found.records?.[0] ?? {};
    return {
      id: asString(org.Id),
      name: asString(org['Name']),
      timezone: asString(org['TimeZoneSidKey']),
    };
  };

  // ---------- signing in ----------

  const tokenRequest = async (form: Record<string, string>) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30_000);
    try {
      const res = await fetch(`${loginUrl}/services/oauth2/token`, {
        method: 'POST',
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
          accept: 'application/json',
        },
        body: new URLSearchParams(form).toString(),
        signal: controller.signal,
      });
      const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok || !asString(body['access_token'])) {
        const error = asString(body['error']) ?? '';
        const said = asString(body['error_description']) ?? '';
        // Never the body itself in the words: a failed exchange can carry the code.
        if (error === 'invalid_grant' && /expired|revoked|inactive/i.test(said))
          throw new SalesforceError(
            'Salesforce has signed HandsFreeOS out of this org. Connect Salesforce again.',
            401,
            'reauth_required',
          );
        if (error === 'invalid_grant')
          throw new SalesforceError(
            'Salesforce didn’t accept that sign-in. It may have taken too long. Start connecting Salesforce again.',
            400,
            'sign_in_refused',
          );
        if (error === 'invalid_client_id' || error === 'invalid_client')
          throw new SalesforceError(
            'Salesforce doesn’t know this server’s app. Ask HandsFreeOS support to check the Salesforce app’s Consumer Key and Secret.',
            400,
            'sign_in_unavailable',
          );
        throw new SalesforceError(
          `Salesforce didn’t finish the sign-in (${error || res.status}). Start connecting Salesforce again.`,
          res.status || 502,
          'sign_in_refused',
        );
      }
      return body;
    } finally {
      clearTimeout(timer);
    }
  };

  /**
   * Refreshes in flight, and the last few answers, by refresh token. An app set to rotate refresh tokens takes the
   * old one back the moment it is used, so two batches refreshing at once must share one answer, not ask twice.
   */
  const refreshing = new Map<string, Promise<SourceConnection>>();

  return {
    system: 'salesforce',
    adapterVersion: SALESFORCE_ADAPTER_VERSION,
    requestedScopes: SALESFORCE_SCOPES,

    authorizeUrl({ state, redirectUri, codeChallenge }) {
      if (!config.configured) throw notConfigured();
      const url = new URL(`${loginUrl}/services/oauth2/authorize`);
      url.searchParams.set('response_type', 'code');
      url.searchParams.set('client_id', config.clientId);
      url.searchParams.set('redirect_uri', redirectUri);
      url.searchParams.set('scope', SALESFORCE_SCOPES.join(' '));
      url.searchParams.set('state', state);
      if (codeChallenge) {
        url.searchParams.set('code_challenge', codeChallenge);
        url.searchParams.set('code_challenge_method', 'S256');
      }
      return url.toString();
    },

    async exchangeCode({ code, redirectUri, codeVerifier }) {
      if (!config.configured) throw notConfigured();
      const body = await tokenRequest({
        grant_type: 'authorization_code',
        code,
        client_id: config.clientId,
        client_secret: config.clientSecret,
        redirect_uri: redirectUri,
        ...(codeVerifier ? { code_verifier: codeVerifier } : {}),
      });
      const session = {
        instance: instanceOf(body['instance_url']),
        token: asString(body['access_token'])!,
      };
      // The identity address ends in the org's Id and the person's: …/id/00D…/005….
      const identity = (asString(body['id']) ?? '').split('/').filter(Boolean);
      const org = await orgDetails(session);
      const orgId = org.id ?? identity.at(-2) ?? null;
      return {
        id: '',
        system: 'salesforce',
        installKind: 'location',
        authKind: 'oauth',
        externalAccountId: orgId,
        displayName: org.name ?? 'Salesforce',
        scopes: (asString(body['scope']) ?? '').split(/\s+/).filter(Boolean),
        accessToken: packSession(session),
        refreshToken: asString(body['refresh_token']),
        expiresAt: new Date(Date.now() + TOKEN_LIFE_MS),
      } satisfies SourceConnection;
    },

    async refresh(connection) {
      if (!config.configured) throw notConfigured();
      const refreshToken = connection.refreshToken;
      if (!refreshToken)
        throw new SalesforceError(
          'This Salesforce sign-in can’t renew itself. Connect Salesforce again.',
          401,
          'reauth_required',
        );
      const key = checksum(refreshToken);
      const inFlight = refreshing.get(key);
      if (inFlight) return { ...(await inFlight), id: connection.id };
      const work = (async () => {
        const body = await tokenRequest({
          grant_type: 'refresh_token',
          refresh_token: refreshToken,
          client_id: config.clientId,
          client_secret: config.clientSecret,
        });
        const previous = openSession(connection.accessToken);
        return {
          ...connection,
          accessToken: packSession({
            instance: body['instance_url'] ? instanceOf(body['instance_url']) : previous.instance,
            token: asString(body['access_token'])!,
          }),
          // An app that rotates them hands back a new one, and the old one stops working.
          refreshToken: asString(body['refresh_token']) ?? refreshToken,
          expiresAt: new Date(Date.now() + TOKEN_LIFE_MS),
        } satisfies SourceConnection;
      })();
      refreshing.set(key, work);
      try {
        return await work;
      } finally {
        // Kept a little longer, so a batch that read the old token a moment ago gets this answer too.
        setTimeout(() => refreshing.delete(key), 2 * 60_000).unref?.();
      }
    },

    async revoke(connection) {
      const token = connection.refreshToken ?? openSession(connection.accessToken).token;
      await fetch(`${loginUrl}/services/oauth2/revoke`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token }).toString(),
      }).catch(() => undefined);
    },

    async discoverScopes(connection) {
      const session = openSession(connection.accessToken);
      let org: Awaited<ReturnType<typeof orgDetails>> = { id: null, name: null, timezone: null };
      try {
        org = await orgDetails(session);
      } catch (e) {
        if (e instanceof SalesforceError && e.code === 'api_disabled') throw e;
        // Not worth failing over: the Id is known from the sign-in, and the business here has a time zone.
      }
      const id = connection.externalAccountId ?? org.id ?? 'salesforce';
      return [
        {
          externalScopeId: id,
          name: org.name ?? connection.displayName ?? 'Salesforce',
          timezone: org.timezone,
        },
      ];
    },

    async inspectCapabilities(connection) {
      const session = openSession(connection.accessToken);
      const categories: CategorySupport[] = [];
      for (const category of SCANNED) {
        const ceiling = releaseCapability(migrationCategory(category)?.release ?? 'next');
        try {
          await probe(session, category);
          categories.push(support(category, ceiling, qualityOf(category)));
        } catch (e) {
          const err = e as SalesforceError;
          if (err.code === 'api_disabled') throw e;
          categories.push(
            err.code === 'forbidden' || err.code === 'unauthorized'
              ? support(category, 'not_available', 'permission_limited')
              : support(category, ceiling, 'unknown'),
          );
        }
      }
      return {
        system: 'salesforce',
        adapterVersion: SALESFORCE_ADAPTER_VERSION,
        categories,
        // Salesforce limits a day's requests, not a second's; the allowance is watched on every answer instead.
        rateLimit: { requestsPerSecond: 10, burst: 10, dailyCap: null },
      };
    },

    async *scan(connection) {
      const session = openSession(connection.accessToken);
      for (const category of SCANNED) {
        const cat = migrationCategory(category);
        if (!cat) continue;
        const notes =
          SCAN_NOTES[category] ?? (cat.release === 'ready' ? null : (cat.releaseNote ?? null));
        try {
          const found = await countOf(session, category);
          yield {
            category,
            count: found,
            countQuality: qualityOf(category),
            capability: releaseCapability(cat.release),
            notes,
            findings: [],
          } satisfies InventoryResult;
        } catch (e) {
          const err = e as SalesforceError;
          if (err.code === 'api_disabled') throw e;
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
          const waiting = e instanceof Error && e.name === 'SourceRateLimitError';
          yield {
            category,
            count: 0,
            countQuality: 'unknown',
            capability: releaseCapability(cat.release),
            notes,
            findings: [
              {
                code: waiting ? 'salesforce.daily_limit' : 'salesforce.scan_failed',
                capability: releaseCapability(cat.release),
                severity: 'review',
                summary: waiting
                  ? (e as Error).message
                  : `We could not count ${cat.label.toLowerCase()} this time.`,
                whatChanges: 'Scanning again usually settles it.',
                detail: { message: (e as Error).message.slice(0, 200), status: err.status ?? null },
              },
            ],
          } satisfies InventoryResult;
        }
      }
    },

    async list(connection, _scope, category, options) {
      const session = openSession(connection.accessToken);
      switch (category) {
        case 'users':
          return walkPage(session, [WALKS.user], options);
        case 'custom_fields':
          return customFieldPage(session);
        case 'companies':
          return walkPage(session, [WALKS.account], options);
        case 'contacts':
          return walkPage(session, [WALKS.contact, WALKS.lead], options);
        case 'pipelines':
          return pipelinePage(session);
        case 'opportunities':
          return walkPage(session, [WALKS.opportunity], options, withPersonContacts('AccountId'));
        case 'tasks':
          return taskPage(session, options);
        case 'calendars':
          return {
            records: [
              {
                objectType: 'calendar',
                objectId: CALENDAR_ID,
                payload: { id: CALENDAR_ID, name: 'Salesforce events' },
              },
            ],
            cursor: null,
            done: true,
          };
        case 'appointments':
          return walkPage(session, [WALKS.event], options, withPersonContacts('WhatId'));
        case 'files':
          return filePage(session, options);
        default:
          return { records: [], cursor: null, done: true };
      }
    },

    async getById(connection, _scope, objectType, objectId) {
      const from: Readonly<Record<string, string>> = {
        account: 'Account',
        contact: 'Contact',
        lead: 'Lead',
        opportunity: 'Opportunity',
        task: 'Task',
        event: 'Event',
        note: 'Note',
      };
      const sobject = from[objectType];
      if (!sobject || !ID.test(objectId)) return null;
      try {
        const row = await call<Row>(
          openSession(connection.accessToken),
          `/services/data/${API}/sobjects/${sobject}/${objectId}`,
        );
        return recordOf(objectType, row);
      } catch (e) {
        if ((e as SalesforceError).code === 'not_found') return null;
        throw e;
      }
    },

    /**
     * A file's bytes are read from the org's own address with the sign-in, and nothing is sent anywhere else.
     */
    mediaAuth(connection, _scope, locator): Readonly<Record<string, string>> {
      let session: Session;
      let host: string;
      try {
        session = openSession(connection.accessToken);
        host = new URL(locator).origin;
      } catch {
        return {};
      }
      return host === session.instance ? { authorization: `Bearer ${session.token}` } : {};
    },

    normalize(record, context) {
      switch (record.objectType) {
        case 'user':
          return [userEnvelope(record, context)];
        case 'custom_field':
          return [customFieldEnvelope(record, context)];
        case 'account':
          return [companyEnvelope(record, context)];
        case 'contact':
          return [contactEnvelope(record, context)];
        case 'lead':
          return [leadPersonEnvelope(record, context)];
        case 'pipeline':
          return [pipelineEnvelope(record, context)];
        case 'opportunity':
          return [opportunityEnvelope(record, context)];
        case 'task':
          return [taskEnvelope(record, context)];
        case 'note':
          return [noteEnvelope(record, context)];
        case 'content_note':
          return [contentNoteEnvelope(record, context)];
        case 'calendar':
          return [calendarEnvelope(record, context)];
        case 'event':
          return [eventEnvelope(record, context)];
        case 'content_document':
        case 'attachment':
          return [fileEnvelope(record, context)];
        default:
          return [];
      }
    },
  };

  // ---------- walking ----------

  type WalkCursor = {
    /** Which of the category's walks is being read. */
    phase?: number;
    /** The last record Id read in it. */
    after?: string;
  };

  /** The query for one page of one walk, or null when the walk has nothing to read in this org. */
  async function pageQuery(
    session: Session,
    spec: Walk,
    after: string | undefined,
    options: ListOptions,
    limit: number,
  ): Promise<string> {
    const filters: string[] = [];
    const extra = spec.where?.(spec.asksOrg ? await orgShape(session) : NO_EXTRAS);
    if (extra) filters.push(extra);
    if (after && ID.test(after)) filters.push(`Id > '${after}'`);
    const changed = spec.changed ?? 'SystemModstamp';
    if (options.changedSince) filters.push(`${changed} > ${options.changedSince.toISOString()}`);
    if (options.until) filters.push(`${changed} <= ${options.until.toISOString()}`);
    return `SELECT ${spec.fields} FROM ${spec.from}${filters.length ? ` WHERE ${filters.join(' AND ')}` : ''} ORDER BY Id LIMIT ${limit}`;
  }

  /** One page of rows from the category's walks, and where to carry on from. */
  async function rowsPage(
    session: Session,
    specs: readonly Walk[],
    options: ListOptions,
  ): Promise<{ spec: Walk; rows: Row[]; cursor: WalkCursor | null }> {
    const at = (options.cursor ?? {}) as WalkCursor;
    const phase = Math.max(0, Math.min(specs.length - 1, Number(at.phase ?? 0) || 0));
    const spec = specs[phase]!;
    const limit = Math.max(1, Math.min(PAGE, options.limit ?? PAGE));
    const found = await query(session, await pageQuery(session, spec, at.after, options, limit));
    const rows = found.records ?? [];
    const last = asString(rows.at(-1)?.Id);
    const cursor: WalkCursor | null =
      rows.length >= limit && last
        ? { phase, after: last }
        : phase + 1 < specs.length
          ? { phase: phase + 1 }
          : null;
    return { spec, rows, cursor };
  }

  function recordOf(objectType: string, row: Row, extra: Record<string, unknown> = {}) {
    const id = asString(row.Id);
    if (!id) return null;
    const { attributes: _attributes, ...payload } = row;
    return {
      objectType,
      objectId: id,
      sourceCreatedAt: asDate(row['CreatedDate']),
      sourceUpdatedAt: asDate(row['SystemModstamp']) ?? asDate(row['LastModifiedDate']),
      sourceDeletedAt: null,
      payload: { ...payload, ...extra },
    } satisfies SourceRecord;
  }

  function newest(records: readonly SourceRecord[]): Date | null {
    return records.reduce<Date | null>(
      (top, r) =>
        r.sourceUpdatedAt && (!top || r.sourceUpdatedAt > top) ? r.sourceUpdatedAt : top,
      null,
    );
  }

  type Enrich = (
    session: Session,
    rows: readonly Row[],
  ) => Promise<(row: Row) => Record<string, unknown>>;

  /** The contact behind a person account the row points at, under `personContactId`. */
  function withPersonContacts(field: string): Enrich {
    return async (session, rows) => {
      const accounts = rows
        .map((r) => asString(r[field]))
        .filter((id): id is string => kindOf(id) === 'account');
      const people = await personContacts(session, accounts);
      return (row) => {
        const contact = people.get(asString(row[field]) ?? '');
        return contact ? { personContactId: contact } : {};
      };
    };
  }

  async function walkPage(
    session: Session,
    specs: readonly Walk[],
    options: ListOptions,
    enrich?: Enrich,
  ): Promise<SourcePage> {
    const { spec, rows, cursor } = await rowsPage(session, specs, options);
    const extra = enrich ? await enrich(session, rows) : () => ({});
    const records = rows.flatMap((r) => {
      const rec = recordOf(spec.objectType, r, extra(r));
      return rec ? [rec] : [];
    });
    return {
      records,
      cursor: cursor as Record<string, unknown> | null,
      highWaterAt: newest(records),
      done: cursor === null,
    };
  }

  // ---------- the pages that are not a plain walk ----------

  async function customFieldPage(session: Session): Promise<SourcePage> {
    const records: SourceRecord[] = [];
    for (const [sobject, appliesTo] of FIELD_OBJECTS) {
      let fields: Row[] = [];
      try {
        const described = await call<{ fields?: Row[] }>(
          session,
          `/services/data/${API}/sobjects/${sobject}/describe`,
        );
        fields = described.fields ?? [];
      } catch (e) {
        // An object this person can't see has no fields to bring.
        if ((e as SalesforceError).code === 'forbidden') continue;
        throw e;
      }
      let position = 0;
      for (const f of fields) {
        const name = asString(f['name']);
        const type = asString(f['type']) ?? '';
        if (!name || !truthy(f['custom']) || truthy(f['calculated']) || !FIELD_TYPES[type])
          continue;
        const html = asString(f['extraTypeInfo']) === 'richtextarea';
        const long = type === 'textarea' && (Number(f['length']) || 0) <= 255 && !html;
        records.push({
          objectType: 'custom_field',
          objectId: `${sobject}.${name}`,
          payload: {
            object: sobject,
            name,
            label: asString(f['label']) ?? name,
            type,
            appliesTo,
            position: position++,
            options: Array.isArray(f['picklistValues'])
              ? (f['picklistValues'] as Row[])
                  .filter((p) => p['active'] !== false)
                  .map((p) => asString(p['label']) ?? asString(p['value']))
                  .filter((v): v is string => !!v)
              : [],
            richText: html,
            // What the engine reads back while it maps a record: the key the values go under, and the type.
            fieldKey: name,
            dataType: long ? 'text' : FIELD_TYPES[type],
          },
        });
      }
    }
    return { records, cursor: null, done: true };
  }

  async function pipelinePage(session: Session): Promise<SourcePage> {
    const found = await query(
      session,
      'SELECT Id, MasterLabel, ApiName, IsActive, IsClosed, IsWon, SortOrder FROM OpportunityStage ORDER BY SortOrder',
    );
    let used = new Set<string>();
    try {
      const inUse = await query(
        session,
        'SELECT StageName FROM Opportunity GROUP BY StageName LIMIT 200',
      );
      used = new Set(
        (inUse.records ?? []).map((r) => asString(r['StageName'])).filter((s): s is string => !!s),
      );
    } catch {
      // Without it, every stage comes, switched off or not.
      used = new Set(
        (found.records ?? []).map(
          (r) => asString(r['ApiName']) ?? asString(r['MasterLabel']) ?? '',
        ),
      );
    }
    // A stage switched off comes only when an opportunity is still in it.
    const stages = (found.records ?? [])
      .filter(
        (s) =>
          truthy(s['IsActive']) ||
          used.has(asString(s['ApiName']) ?? asString(s['MasterLabel']) ?? ''),
      )
      .map(({ attributes: _a, ...s }) => s);
    return {
      records: [
        {
          objectType: 'pipeline',
          objectId: PIPELINE_ID,
          payload: { id: PIPELINE_ID, name: 'Salesforce opportunities', stages },
        },
      ],
      cursor: null,
      done: true,
    };
  }

  /**
   * Files or enhanced notes kept on a page of contacts, leads, accounts or opportunities. Salesforce only answers
   * "which files are on these records", never "every file", so the records are walked and their files asked for.
   */
  async function linkedDocuments(
    session: Session,
    phase: number,
    options: ListOptions,
    notes: boolean,
  ): Promise<{
    links: Row[];
    parentKind: string;
    people: ReadonlyMap<string, string>;
    cursor: WalkCursor | null;
  }> {
    // Every record is looked at, not only the ones that changed: a new file on an old customer is still new.
    const parents = await rowsPage(session, PARENTS, {
      cursor: { ...(options.cursor ?? {}), phase },
      limit: options.limit,
    });
    const ids = quoteIds(parents.rows.map((r) => asString(r.Id) ?? ''));
    let links: Row[] = [];
    if (ids) {
      const found = await query(
        session,
        `SELECT ContentDocumentId, LinkedEntityId, ContentDocument.Title, ContentDocument.FileExtension, ContentDocument.FileType, ContentDocument.ContentSize, ContentDocument.LatestPublishedVersionId, ContentDocument.CreatedDate, ContentDocument.LastModifiedDate, ContentDocument.OwnerId FROM ContentDocumentLink WHERE LinkedEntityId IN (${ids})`,
      );
      links = (found.records ?? []).filter((l) => {
        const doc = (l['ContentDocument'] ?? {}) as Row;
        return (asString(doc['FileType']) === 'SNOTE') === notes;
      });
    }
    const parentKind = parents.spec.objectType;
    const people =
      parentKind === 'account'
        ? await personContacts(
            session,
            links.map((l) => asString(l['LinkedEntityId']) ?? ''),
          )
        : new Map<string, string>();
    return { links, parentKind, people, cursor: parents.cursor };
  }

  /** A link from a file or note to the record it was kept on, as the kind of record it is here. */
  function linkOf(parentKind: string, entityId: string, people: ReadonlyMap<string, string>) {
    const person = people.get(entityId);
    return person ? { kind: 'contact', id: person } : { kind: parentKind, id: entityId };
  }

  /**
   * Tasks, then classic notes, then enhanced notes on each kind of record in turn. The cursor's phase counts
   * through all of them: 0 tasks, 1 notes, 2 to 5 the enhanced notes on contacts, leads, accounts, opportunities.
   */
  async function taskPage(session: Session, options: ListOptions): Promise<SourcePage> {
    const at = (options.cursor ?? {}) as WalkCursor;
    const phase = Math.max(0, Number(at.phase ?? 0) || 0);
    if (phase === 0) {
      const page = await walkPage(
        session,
        [WALKS.task],
        { ...options, cursor: at },
        withPersonContacts('WhatId'),
      );
      return { ...page, cursor: page.cursor ?? { phase: 1 }, done: false };
    }
    if (phase === 1) {
      let page: SourcePage;
      try {
        page = await walkPage(session, [WALKS.note], { ...options, cursor: { after: at.after } });
      } catch (e) {
        // An org with classic notes switched off has none to bring.
        if ((e as SalesforceError).code !== 'forbidden') throw e;
        page = { records: [], cursor: null, done: true };
      }
      return {
        ...page,
        cursor: page.cursor ? { phase: 1, after: (page.cursor as WalkCursor).after } : { phase: 2 },
        done: false,
      };
    }
    const sub = phase - 2;
    let found: Awaited<ReturnType<typeof linkedDocuments>>;
    try {
      found = await linkedDocuments(
        session,
        sub,
        { ...options, cursor: { after: at.after } },
        true,
      );
    } catch (e) {
      if ((e as SalesforceError).code !== 'forbidden') throw e;
      found = {
        links: [],
        parentKind: '',
        people: new Map(),
        cursor: sub + 1 < PARENTS.length ? { phase: sub + 1 } : null,
      };
    }
    const seen = new Set<string>();
    const wanted = found.links.filter((l) => {
      const id = asString(l['ContentDocumentId']);
      if (!id || seen.has(id)) return false;
      seen.add(id);
      return true;
    });
    const bodies = await inPool(wanted, NOTE_CONCURRENCY, async (l) => {
      const version = asString(((l['ContentDocument'] ?? {}) as Row)['LatestPublishedVersionId']);
      if (!version || !ID.test(version)) return '';
      try {
        const res = await fetchOk(
          session,
          `/services/data/${API}/sobjects/ContentVersion/${version}/VersionData`,
          { accept: '*/*' },
        );
        return htmlToText(await res.text());
      } catch (e) {
        if ((e as SalesforceError).code === 'not_found') return '';
        throw e;
      }
    });
    const records = wanted.flatMap((l, i): SourceRecord[] => {
      const doc = (l['ContentDocument'] ?? {}) as Row;
      const id = asString(l['ContentDocumentId'])!;
      return [
        {
          objectType: 'content_note',
          objectId: id,
          sourceCreatedAt: asDate(doc['CreatedDate']),
          sourceUpdatedAt: asDate(doc['LastModifiedDate']),
          payload: {
            id,
            title: asString(doc['Title']),
            body: bodies[i] ?? '',
            ownerId: asString(doc['OwnerId']),
            link: linkOf(found.parentKind, asString(l['LinkedEntityId']) ?? '', found.people),
          },
        },
      ];
    });
    const next: WalkCursor | null = found.cursor
      ? { phase: 2 + (found.cursor.phase ?? sub), after: found.cursor.after }
      : null;
    return {
      records,
      cursor: next as Record<string, unknown> | null,
      highWaterAt: newest(records),
      done: next === null,
    };
  }

  /**
   * Files on each kind of record in turn, then classic attachments. Phases 0 to 3 are the files on contacts, leads,
   * accounts and opportunities; 4 is attachments.
   */
  async function filePage(session: Session, options: ListOptions): Promise<SourcePage> {
    const at = (options.cursor ?? {}) as WalkCursor;
    const phase = Math.max(0, Number(at.phase ?? 0) || 0);
    if (phase >= PARENTS.length) {
      let page: SourcePage;
      try {
        page = await walkPage(
          session,
          [WALKS.attachment],
          { ...options, cursor: { after: at.after } },
          async (s, rows) => {
            const people = await personContacts(
              s,
              rows.map((r) => asString(r['ParentId']) ?? ''),
            );
            return (row) => {
              const parent = asString(row['ParentId']) ?? '';
              const kind = kindOf(parent);
              const id = asString(row.Id) ?? '';
              return {
                url: `${session.instance}/services/data/${API}/sobjects/Attachment/${id}/Body`,
                link: kind ? linkOf(kind, parent, people) : null,
              };
            };
          },
        );
      } catch (e) {
        if ((e as SalesforceError).code !== 'forbidden') throw e;
        page = { records: [], cursor: null, done: true };
      }
      // An attachment on anything but a contact, lead, account or opportunity has no home here.
      const records = page.records.filter((r) => r.payload['link']);
      return {
        ...page,
        records,
        cursor: page.cursor
          ? { phase: PARENTS.length, after: (page.cursor as WalkCursor).after }
          : null,
      };
    }
    let found: Awaited<ReturnType<typeof linkedDocuments>>;
    try {
      found = await linkedDocuments(
        session,
        phase,
        { ...options, cursor: { after: at.after } },
        false,
      );
    } catch (e) {
      if ((e as SalesforceError).code !== 'forbidden') throw e;
      found = { links: [], parentKind: '', people: new Map(), cursor: { phase: phase + 1 } };
    }
    const seen = new Set<string>();
    const records = found.links.flatMap((l): SourceRecord[] => {
      const id = asString(l['ContentDocumentId']);
      const doc = (l['ContentDocument'] ?? {}) as Row;
      const version = asString(doc['LatestPublishedVersionId']);
      if (!id || !version || !ID.test(version) || seen.has(id)) return [];
      seen.add(id);
      return [
        {
          objectType: 'content_document',
          objectId: id,
          sourceCreatedAt: asDate(doc['CreatedDate']),
          sourceUpdatedAt: asDate(doc['LastModifiedDate']),
          payload: {
            id,
            title: asString(doc['Title']),
            extension: asString(doc['FileExtension']),
            fileType: asString(doc['FileType']),
            size: Number(doc['ContentSize']) || null,
            versionId: version,
            url: `${session.instance}/services/data/${API}/sobjects/ContentVersion/${version}/VersionData`,
            link: linkOf(found.parentKind, asString(l['LinkedEntityId']) ?? '', found.people),
          },
        },
      ];
    });
    // Past the last kind of record, the attachments come next.
    const next: WalkCursor = found.cursor
      ? { phase: found.cursor.phase ?? phase, after: found.cursor.after }
      : { phase: PARENTS.length };
    return {
      records,
      cursor: next as Record<string, unknown>,
      highWaterAt: newest(records),
      done: false,
    };
  }

  // ---------- counting ----------

  async function where(session: Session, spec: Walk): Promise<string> {
    const extra = spec.where?.(spec.asksOrg ? await orgShape(session) : NO_EXTRAS);
    return extra ? ` WHERE ${extra}` : '';
  }

  async function countOf(session: Session, category: string): Promise<number> {
    const of = async (spec: Walk) =>
      count(session, `SELECT COUNT() FROM ${spec.from}${await where(session, spec)}`);
    /** A count that may be refused without the rest being wrong: classic notes, attachments. */
    const maybe = async (spec: Walk) => {
      try {
        return await of(spec);
      } catch (e) {
        if ((e as SalesforceError).code === 'forbidden') return 0;
        throw e;
      }
    };
    switch (category) {
      case 'users':
        return of(WALKS.user);
      case 'custom_fields':
        return (await customFieldPage(session)).records.length;
      case 'companies':
        return of(WALKS.account);
      case 'contacts':
        return (await of(WALKS.contact)) + (await of(WALKS.lead));
      case 'pipelines':
        await query(session, 'SELECT Id FROM OpportunityStage LIMIT 1');
        return 1;
      case 'opportunities':
        return of(WALKS.opportunity);
      case 'tasks':
        return (await of(WALKS.task)) + (await maybe(WALKS.note));
      case 'calendars':
        await query(session, 'SELECT Id FROM Event LIMIT 1');
        return 1;
      case 'appointments':
        return of(WALKS.event);
      case 'files':
        // Files can't be counted ahead; the attachments can, and say whether the rest will be readable.
        await query(session, 'SELECT Id FROM Contact LIMIT 1');
        return maybe(WALKS.attachment);
      default:
        return 0;
    }
  }

  /** Whether a category can be read at all, as cheaply as Salesforce allows. */
  async function probe(session: Session, category: string): Promise<void> {
    const from: Readonly<Record<string, string>> = {
      users: 'User',
      custom_fields: 'Contact',
      companies: 'Account',
      contacts: 'Contact',
      pipelines: 'OpportunityStage',
      opportunities: 'Opportunity',
      tasks: 'Task',
      calendars: 'Event',
      appointments: 'Event',
      files: 'Contact',
    };
    await query(session, `SELECT Id FROM ${from[category] ?? 'Organization'} LIMIT 1`);
  }

  function qualityOf(category: string): CountQuality {
    if (category === 'files') return 'not_enumerable';
    if (category === 'tasks') return 'estimated';
    return 'complete';
  }

  function refusedFinding(category: string, label: string): SourceFinding {
    return {
      code: 'salesforce.not_allowed',
      capability: 'not_available',
      severity: 'action',
      summary: `Salesforce didn’t let us read your ${label}.`,
      whatChanges:
        'The person who signed in can’t see these in Salesforce. Sign in as a Salesforce admin, or give this person read access to them, and scan again.',
      recommendedAction: 'Connect Salesforce again as an admin.',
      sourceCapability: category,
    };
  }

  function support(
    category: string,
    capability: MigrationCapability,
    quality: CountQuality,
  ): CategorySupport {
    return {
      category,
      capability,
      requiredScopes: ['api'],
      missingScopes: [],
      countQuality: quality,
      incremental: true,
      webhooks: false,
      stableIds: true,
      timestamps: { created: true, updated: true, deleted: false },
      mediaUrlTtlSeconds: null,
      limitations: SCAN_NOTES[category] ? [SCAN_NOTES[category]!] : undefined,
    };
  }
}

// ---------- the mappers ----------
// Each takes Salesforce's record and gives back HandsFreeOS's shape. What a mapper does not use is kept in
// `extensions.salesforce`, so nothing Salesforce said is dropped without trace.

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
    system: 'salesforce',
    adapterVersion: SALESFORCE_ADAPTER_VERSION,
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
  extensions: Object.keys(extensions).length ? { salesforce: extensions } : {},
  warnings,
});

/** What a mapper has not used, kept rather than dropped. Empty values and the system's own bookkeeping go. */
const BOOKKEEPING = new Set([
  'Id',
  'IsDeleted',
  'CreatedDate',
  'CreatedById',
  'LastModifiedDate',
  'LastModifiedById',
  'SystemModstamp',
  'LastViewedDate',
  'LastReferencedDate',
  'LastActivityDate',
  'PhotoUrl',
  'Jigsaw',
  'JigsawContactId',
  'JigsawCompanyId',
  'CleanStatus',
]);
const leftovers = (p: Record<string, unknown>, used: readonly string[]) => {
  const rest: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(p)) {
    if (
      used.includes(k) ||
      BOOKKEEPING.has(k) ||
      v === null ||
      v === undefined ||
      v === '' ||
      v === false
    )
      continue;
    rest[k] = v;
  }
  return rest;
};

const ownerRef = (ownerId: unknown): Relationships =>
  kindOf(ownerId) === 'user'
    ? [
        {
          category: 'users',
          objectType: 'user',
          objectId: asString(ownerId)!,
          role: 'owner',
          required: false,
        },
      ]
    : [];

/**
 * The relationship to whatever an Id points at, as the role it plays here: a contact or a Salesforce lead is the
 * customer, an account the company, an opportunity the lead.
 */
const refTo = (id: unknown): Relationships => {
  const s = asString(id);
  switch (kindOf(s)) {
    case 'contact':
      return [
        {
          category: 'contacts',
          objectType: 'contact',
          objectId: s!,
          role: 'contact',
          required: false,
        },
      ];
    case 'lead':
      return [
        {
          category: 'contacts',
          objectType: 'lead',
          objectId: s!,
          role: 'contact',
          required: false,
        },
      ];
    case 'account':
      return [
        {
          category: 'companies',
          objectType: 'account',
          objectId: s!,
          role: 'company',
          required: false,
        },
      ];
    case 'opportunity':
      return [
        {
          category: 'opportunities',
          objectType: 'opportunity',
          objectId: s!,
          role: 'lead',
          required: false,
        },
      ];
    default:
      return [];
  }
};

/** Relationships with one of each role at most, the first named winning. */
const oneOfEach = (...groups: Relationships[]): Relationships => {
  const seen = new Set<string>();
  return groups.flat().filter((r) => {
    if (seen.has(r.role)) return false;
    seen.add(r.role);
    return true;
  });
};

/** A record's custom values, by the key each field was brought with. Only fields brought across are filled. */
function customValues(
  record: SourceRecord,
  context: MappingContext,
  sobject: string,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const prefix = `${sobject}.`;
  for (const [id, field] of context.customFields) {
    if (!id.startsWith(prefix)) continue;
    const raw = record.payload[id.slice(prefix.length)];
    if (raw === null || raw === undefined || raw === '') continue;
    out[field.key] =
      field.type === 'multi_choice' && typeof raw === 'string'
        ? raw
            .split(';')
            .map((v) => v.trim())
            .filter(Boolean)
        : typeof raw === 'string' && /<[a-z][^>]*>/i.test(raw)
          ? htmlToText(raw)
          : raw;
  }
  return out;
}

/** The custom fields a mapper reads as values, so they are not kept twice in the extensions. */
const customNames = (p: Record<string, unknown>) => Object.keys(p).filter((k) => k.endsWith('__c'));

function userEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const profile = (p['Profile'] ?? {}) as Row;
  const role = (p['UserRole'] ?? {}) as Row;
  return envelopeOf(
    record,
    context,
    'user_identity',
    'users',
    {
      firstName: asString(p['FirstName'])?.slice(0, 120) ?? null,
      lastName: asString(p['LastName'])?.slice(0, 120) ?? null,
      email: asString(p['Email']),
      phone: (asString(p['MobilePhone']) ?? asString(p['Phone']))?.slice(0, 40) ?? null,
      roleName: (asString(role['Name']) ?? asString(profile['Name']))?.slice(0, 120) ?? null,
      active: truthy(p['IsActive']),
    },
    leftovers(p, [
      'FirstName',
      'LastName',
      'Email',
      'Phone',
      'MobilePhone',
      'IsActive',
      'UserType',
      'Profile',
      'UserRole',
    ]),
  );
}

function customFieldEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const type = asString(p['dataType']) ?? 'text';
  const options = Array.isArray(p['options'])
    ? (p['options'] as unknown[])
        .map((o) => asString(o)?.slice(0, 200))
        .filter((o): o is string => !!o)
        .slice(0, 500)
    : [];
  return envelopeOf(
    record,
    context,
    'custom_field',
    'custom_fields',
    {
      name: asString(p['label']) ?? asString(p['name']) ?? record.objectId,
      key: asString(p['fieldKey']) ?? record.objectId,
      type,
      options,
      required: false,
      position: Math.min(10_000, Math.max(0, Number(p['position']) || 0)),
      appliesTo: asString(p['appliesTo']) ?? 'contact',
    },
    { object: p['object'], salesforceType: p['type'] },
    truthy(p['richText'])
      ? [
          {
            code: 'salesforce.rich_text_field',
            field: asString(p['name']),
            message:
              'A rich text field comes across as plain words; its formatting and pictures stay in Salesforce.',
          },
        ]
      : [],
  );
}

function companyEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const name = asString(p['Name']);
  const billing = !!(asString(p['BillingStreet']) ?? asString(p['BillingCity']));
  const a = (k: string) => p[`${billing ? 'Billing' : 'Shipping'}${k}`];
  return envelopeOf(
    record,
    context,
    'company',
    'companies',
    {
      name: (name ?? 'Unnamed company').slice(0, 200),
      email: null,
      phone: asString(p['Phone'])?.slice(0, 40) ?? null,
      website: asString(p['Website'])?.slice(0, 400) ?? null,
      address: {
        ...streetLines(a('Street')),
        city: asString(a('City'))?.slice(0, 120) ?? null,
        state: asString(a('State'))?.slice(0, 120) ?? null,
        postalCode: asString(a('PostalCode'))?.slice(0, 40) ?? null,
        country: countryCode(a('CountryCode'), a('Country')),
      },
      tags: [],
      customFields: customValues(record, context, 'Account'),
    },
    leftovers(p, [
      'Name',
      'Phone',
      'Website',
      'OwnerId',
      ...['Street', 'City', 'State', 'PostalCode', 'CountryCode', 'Address'].map(
        (k) => `${billing ? 'Billing' : 'Shipping'}${k}`,
      ),
      ...customNames(p),
    ]),
    name
      ? []
      : [
          {
            code: 'mapping.company_without_name',
            field: 'Name',
            message: 'This company had no name in the old system.',
          },
        ],
    ownerRef(p['OwnerId']),
  );
}

type Endpoint = { kind: 'phone' | 'email'; value: string; primary: boolean; label?: string };

/** A person's phones and emails, the main one first, each once. */
function endpointsOf(
  p: Record<string, unknown>,
  phones: readonly (readonly [string, string])[],
  emails: readonly string[],
) {
  const endpoints: Endpoint[] = [];
  const seen = new Set<string>();
  for (const key of emails) {
    const v = asString(p[key]);
    if (!v || seen.has(v.toLowerCase())) continue;
    seen.add(v.toLowerCase());
    endpoints.push({
      kind: 'email',
      value: v.slice(0, 320),
      primary: !endpoints.some((e) => e.kind === 'email'),
    });
  }
  for (const [key, label] of phones) {
    const v = asString(p[key]);
    if (!v || seen.has(v.replace(/\D/g, ''))) continue;
    seen.add(v.replace(/\D/g, ''));
    endpoints.push({
      kind: 'phone',
      value: v.slice(0, 40),
      primary: !endpoints.some((e) => e.kind === 'phone'),
      label,
    });
  }
  return endpoints;
}

/** What a customer said about being emailed or called, as Salesforce keeps it. */
function consentOf(p: Record<string, unknown>) {
  const consent: { channel: 'email' | 'call'; state: 'opted_out'; reason: string }[] = [];
  if (truthy(p['HasOptedOutOfEmail']))
    consent.push({ channel: 'email', state: 'opted_out', reason: 'Email Opt Out in Salesforce' });
  if (truthy(p['DoNotCall']))
    consent.push({ channel: 'call', state: 'opted_out', reason: 'Do Not Call in Salesforce' });
  return consent;
}

function contactEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const endpoints = endpointsOf(
    p,
    [
      ['MobilePhone', 'mobile'],
      ['Phone', 'work'],
      ['HomePhone', 'home'],
      ['OtherPhone', 'other'],
    ],
    ['Email'],
  );
  const person = truthy(p['IsPersonAccount']);
  return envelopeOf(
    record,
    context,
    'contact',
    'contacts',
    {
      firstName: asString(p['FirstName'])?.slice(0, 120) ?? null,
      lastName: asString(p['LastName'])?.slice(0, 120) ?? null,
      email: endpoints.find((e) => e.kind === 'email')?.value ?? null,
      phone: endpoints.find((e) => e.kind === 'phone')?.value ?? null,
      endpoints,
      address: {
        ...streetLines(p['MailingStreet']),
        city: asString(p['MailingCity'])?.slice(0, 120) ?? null,
        state: asString(p['MailingState'])?.slice(0, 120) ?? null,
        postalCode: asString(p['MailingPostalCode'])?.slice(0, 40) ?? null,
        country: countryCode(p['MailingCountryCode'], p['MailingCountry']),
      },
      source: asString(p['LeadSource'])?.slice(0, 200) ?? null,
      tags: [],
      customFields: customValues(record, context, 'Contact'),
      consent: consentOf(p),
      notes: asString(p['Description'])?.slice(0, 4000) ?? null,
    },
    leftovers(p, [
      'FirstName',
      'LastName',
      'Name',
      'Email',
      'MobilePhone',
      'Phone',
      'HomePhone',
      'OtherPhone',
      'MailingStreet',
      'MailingCity',
      'MailingState',
      'MailingPostalCode',
      'MailingCountry',
      'MailingCountryCode',
      'MailingAddress',
      'LeadSource',
      'Description',
      'HasOptedOutOfEmail',
      'DoNotCall',
      'OwnerId',
      'AccountId',
      ...customNames(p),
    ]),
    [],
    // A person account's contact is the customer; its account is them too, not a company they work for.
    oneOfEach(person ? [] : refTo(p['AccountId']), ownerRef(p['OwnerId'])),
  );
}

/** A Salesforce lead not yet converted: a customer here, tagged so the business can find its leads. */
function leadPersonEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const endpoints = endpointsOf(
    p,
    [
      ['MobilePhone', 'mobile'],
      ['Phone', 'work'],
    ],
    ['Email'],
  );
  const status = asString(p['Status']);
  return envelopeOf(
    record,
    context,
    'contact',
    'contacts',
    {
      firstName: asString(p['FirstName'])?.slice(0, 120) ?? null,
      lastName: asString(p['LastName'])?.slice(0, 120) ?? null,
      companyName: asString(p['Company'])?.slice(0, 200) ?? null,
      website: asString(p['Website'])?.slice(0, 400) ?? null,
      email: endpoints.find((e) => e.kind === 'email')?.value ?? null,
      phone: endpoints.find((e) => e.kind === 'phone')?.value ?? null,
      endpoints,
      address: {
        ...streetLines(p['Street']),
        city: asString(p['City'])?.slice(0, 120) ?? null,
        state: asString(p['State'])?.slice(0, 120) ?? null,
        postalCode: asString(p['PostalCode'])?.slice(0, 40) ?? null,
        country: countryCode(p['CountryCode'], p['Country']),
      },
      source: asString(p['LeadSource'])?.slice(0, 200) ?? null,
      tags: ['Salesforce lead', ...(status ? [`Lead: ${status}`.slice(0, 60)] : [])],
      customFields: customValues(record, context, 'Lead'),
      consent: consentOf(p),
      notes: asString(p['Description'])?.slice(0, 4000) ?? null,
    },
    leftovers(p, [
      'FirstName',
      'LastName',
      'Name',
      'Company',
      'Website',
      'Email',
      'MobilePhone',
      'Phone',
      'Street',
      'City',
      'State',
      'PostalCode',
      'Country',
      'CountryCode',
      'Address',
      'LeadSource',
      'Status',
      'Description',
      'HasOptedOutOfEmail',
      'DoNotCall',
      'OwnerId',
      'IsConverted',
      ...customNames(p),
    ]),
    [],
    ownerRef(p['OwnerId']),
  );
}

function pipelineEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const raw = Array.isArray(record.payload['stages']) ? (record.payload['stages'] as Row[]) : [];
  const stages = raw.slice(0, 100).map((s, i) => {
    const name = asString(s['MasterLabel']) ?? asString(s['ApiName']) ?? `Stage ${i + 1}`;
    return {
      name: name.slice(0, 60),
      kind: truthy(s['IsClosed'])
        ? truthy(s['IsWon'])
          ? ('won' as const)
          : ('lost' as const)
        : ('open' as const),
      position: i,
      // An opportunity names its stage by this, its API name.
      sourceId: asString(s['ApiName']) ?? name,
    };
  });
  return envelopeOf(
    record,
    context,
    'pipeline',
    'pipelines',
    { name: asString(record.payload['name']) ?? 'Salesforce opportunities', position: 0, stages },
    {},
    raw.length > 100
      ? [
          {
            code: 'salesforce.too_many_stages',
            field: 'stages',
            message: 'Only the first 100 opportunity stages come across.',
          },
        ]
      : [],
  );
}

function opportunityEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const closed = truthy(p['IsClosed']);
  const won = closed && truthy(p['IsWon']);
  const closeOn = asString(p['CloseDate']);
  const warnings: Warning[] = [];
  const currency = asString(p['CurrencyIsoCode']);
  if (currency && currency.toUpperCase() !== 'USD')
    warnings.push({
      code: 'salesforce.opportunity_currency',
      field: 'CurrencyIsoCode',
      message: `Some opportunities were in ${currency.toUpperCase()}; their amounts come across as the same number, and the currency is kept with them.`,
    });
  return envelopeOf(
    record,
    context,
    'lead',
    'opportunities',
    {
      title: (asString(p['Name']) ?? 'Opportunity').slice(0, 160),
      valueCents: cents(p['Amount']),
      status: won ? 'won' : closed ? 'lost' : 'open',
      source: asString(p['LeadSource'])?.slice(0, 200) ?? null,
      sourceStageId: asString(p['StageName']),
      expectedCloseOn: !closed && closeOn && /^\d{4}-\d{2}-\d{2}$/.test(closeOn) ? closeOn : null,
      stageEnteredAt: record.sourceCreatedAt?.toISOString() ?? null,
      closedAt: closed ? (dayAt(closeOn) ?? record.sourceUpdatedAt?.toISOString() ?? null) : null,
      lostReason: null,
      customFields: customValues(record, context, 'Opportunity'),
    },
    leftovers(p, [
      'Name',
      'Amount',
      'IsClosed',
      'IsWon',
      'CloseDate',
      'StageName',
      'LeadSource',
      'OwnerId',
      'AccountId',
      'ContactId',
      ...customNames(p),
    ]),
    warnings,
    oneOfEach(
      [
        {
          category: 'pipelines',
          objectType: 'pipeline',
          objectId: PIPELINE_ID,
          role: 'pipeline',
          required: true,
        },
      ],
      refTo(p['ContactId']),
      refTo(p['personContactId']),
      refTo(p['AccountId']),
      ownerRef(p['OwnerId']),
    ),
  );
}

/** A logged call or email is history, not something to do. */
const LOGGED: Readonly<Record<string, string>> = {
  Call: 'Call',
  Email: 'Email',
  ListEmail: 'Email',
  LinkedIn: 'LinkedIn message',
  Cadence: 'Sales step',
};

function taskEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const closed = truthy(p['IsClosed']);
  const subject = asString(p['Subject']);
  const description = asString(p['Description']);
  const relationships = oneOfEach(
    refTo(p['WhoId']),
    refTo(p['personContactId']),
    refTo(p['WhatId']),
    ownerRef(p['OwnerId']),
  );
  const used = [
    'Subject',
    'Description',
    'ActivityDate',
    'CompletedDateTime',
    'IsClosed',
    'Status',
    'TaskSubtype',
    'WhoId',
    'WhatId',
    'OwnerId',
  ];
  const logged = LOGGED[asString(p['TaskSubtype']) ?? ''];
  if (closed && logged) {
    const body = [`${logged}: ${subject ?? '(no subject)'}`, description]
      .filter(Boolean)
      .join('\n\n');
    return envelopeOf(
      record,
      context,
      'note',
      'tasks',
      {
        body: body.slice(0, 10_000),
        occurredAt:
          asDate(p['CompletedDateTime'])?.toISOString() ??
          dayAt(p['ActivityDate']) ??
          (record.sourceCreatedAt ?? new Date()).toISOString(),
      },
      leftovers(p, used),
      [],
      relationships,
    );
  }
  return envelopeOf(
    record,
    context,
    'task',
    'tasks',
    {
      title: (subject ?? 'Task').slice(0, 200),
      notes: description?.slice(0, 10_000) ?? null,
      dueAt: dayAt(p['ActivityDate']),
      doneAt: closed
        ? (asDate(p['CompletedDateTime']) ?? record.sourceUpdatedAt ?? new Date()).toISOString()
        : null,
    },
    leftovers(p, used),
    [],
    relationships,
  );
}

function noteEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const body = [asString(p['Title']), asString(p['Body'])].filter(Boolean).join('\n\n');
  return envelopeOf(
    record,
    context,
    'note',
    'tasks',
    {
      body: (body || '(empty note)').slice(0, 10_000),
      occurredAt: (record.sourceCreatedAt ?? new Date()).toISOString(),
    },
    leftovers(p, ['Title', 'Body', 'ParentId', 'OwnerId']),
    [],
    oneOfEach(refTo(p['ParentId']), ownerRef(p['OwnerId'])),
  );
}

/** The record a file or enhanced note was found on, as a relationship. */
const linkRef = (link: unknown): Relationships => {
  const l = (link ?? {}) as { id?: unknown };
  return refTo(l.id);
};

function contentNoteEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const title = asString(p['title']);
  const text = asString(p['body']);
  // An untitled enhanced note is called that by Salesforce, which is not worth repeating above its words.
  const body = [title && title !== 'Untitled Note' ? title : null, text]
    .filter(Boolean)
    .join('\n\n');
  return envelopeOf(
    record,
    context,
    'note',
    'tasks',
    {
      body: (body || '(empty note)').slice(0, 10_000),
      occurredAt: (record.sourceCreatedAt ?? new Date()).toISOString(),
    },
    {},
    [],
    oneOfEach(linkRef(p['link']), ownerRef(p['ownerId'])),
  );
}

function calendarEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  return envelopeOf(
    record,
    context,
    'calendar',
    'calendars',
    {
      name: asString(record.payload['name']) ?? 'Salesforce events',
      description: 'Events brought across from Salesforce.',
      timezone: context.timezone,
      minutes: 60,
      active: true,
    },
    {},
  );
}

function eventEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const startsAt =
    asDate(p['StartDateTime']) ??
    asDate(p['ActivityDateTime']) ??
    asDate(dayAt(p['ActivityDate'])) ??
    record.sourceCreatedAt ??
    new Date();
  const minutes = Number(p['DurationInMinutes']);
  const ends = asDate(p['EndDateTime']);
  const endsAt =
    ends && ends.getTime() > startsAt.getTime()
      ? ends
      : new Date(
          startsAt.getTime() + (Number.isFinite(minutes) && minutes > 0 ? minutes : 60) * 60_000,
        );
  return envelopeOf(
    record,
    context,
    'appointment',
    'appointments',
    {
      title: (asString(p['Subject']) ?? 'Event').slice(0, 200),
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
      // Salesforce keeps no outcome for an event: one that has happened is taken to have happened.
      status: endsAt.getTime() < Date.now() ? 'completed' : 'scheduled',
      notes: asString(p['Description'])?.slice(0, 5000) ?? null,
      where: asString(p['Location'])?.slice(0, 500) ?? null,
    },
    leftovers(p, [
      'Subject',
      'StartDateTime',
      'EndDateTime',
      'ActivityDateTime',
      'ActivityDate',
      'DurationInMinutes',
      'Description',
      'Location',
      'WhoId',
      'WhatId',
      'OwnerId',
    ]),
    [],
    oneOfEach(
      [
        {
          category: 'calendars',
          objectType: 'calendar',
          objectId: CALENDAR_ID,
          role: 'calendar',
          required: true,
        },
      ],
      refTo(p['WhoId']),
      refTo(p['personContactId']),
      refTo(p['WhatId']),
      ownerRef(p['OwnerId']),
    ),
  );
}

function fileEnvelope(record: SourceRecord, context: MappingContext): CanonicalEnvelope {
  const p = record.payload;
  const attachment = record.objectType === 'attachment';
  const title = attachment ? asString(p['Name']) : asString(p['title']);
  const extension = attachment ? null : asString(p['extension']);
  const name =
    title && extension && !title.toLowerCase().endsWith(`.${extension.toLowerCase()}`)
      ? `${title}.${extension}`
      : (title ?? 'File');
  const size = Number(attachment ? p['BodyLength'] : p['size']);
  return envelopeOf(
    record,
    context,
    'file',
    'files',
    {
      url: asString(p['url'])!,
      name: name.slice(0, 300),
      mime: attachment ? (asString(p['ContentType'])?.slice(0, 200) ?? null) : null,
      sizeBytes: Number.isFinite(size) && size >= 0 ? Math.round(size) : null,
      addedAt: record.sourceCreatedAt?.toISOString() ?? null,
    },
    attachment ? { kind: 'attachment' } : { kind: 'file', fileType: p['fileType'] ?? null },
    [],
    oneOfEach(linkRef(p['link']), ownerRef(attachment ? p['OwnerId'] : null)),
  );
}
