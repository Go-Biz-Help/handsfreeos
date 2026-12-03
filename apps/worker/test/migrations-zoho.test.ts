/**
 * Reading Zoho CRM, against a stand-in that answers the way Zoho's v8 API is documented to.
 *
 * What matters most here is what would be invisible until a real business moved: a sign-in from Europe exchanged
 * at the European data center (and never at a host a callback names), a module read past its first 2,000 records,
 * a module with more fields than one request may name, and every record coming out in a shape the importers take.
 *
 * No database: the adapter is the only thing under test, and `fetch` is the stand-in.
 */
import type { SourceConnection, SourceRecord, SourceScope } from '@hfos/core/server';
import { isSourceRateLimit, parseCanonical } from '@hfos/core/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createZohoAdapter,
  dataCenterOf,
  dataCenterOfAccount,
  pipelineKey,
  ZOHO_ALL_SCOPES,
  ZOHO_DATA_CENTERS,
  zohoText,
} from '../src/migrations/adapters/zoho';

const configured = createZohoAdapter({
  clientId: '1000.CLIENT',
  clientSecret: 'shh',
  configured: true,
});

const connection: SourceConnection = {
  id: 'conn_z',
  system: 'zoho',
  installKind: 'location',
  authKind: 'oauth',
  externalAccountId: 'eu:20001',
  scopes: ZOHO_ALL_SCOPES,
  accessToken: 'zoho-not-a-real-token',
  refreshToken: 'zoho-refresh',
  expiresAt: null,
};
const scope: SourceScope = { externalScopeId: '20001', name: 'Acme Roofing' };
const context = {
  locationId: '20001',
  installationId: 'conn_z',
  adapterVersion: '1',
  timezone: 'Europe/Dublin',
  defaultCountry: 'IE',
  customFields: new Map<string, { key: string; type: string }>(),
};

interface Seen {
  url: URL;
  method: string;
  headers: Record<string, string>;
  body: string | null;
}

/** Every request the adapter made, and one answer for each. */
function serve(answer: (url: URL, seen: Seen) => unknown): Seen[] {
  const calls: Seen[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      const seen: Seen = {
        url,
        method: init?.method ?? 'GET',
        headers: Object.fromEntries(
          Object.entries((init?.headers ?? {}) as Record<string, string>).map(([k, v]) => [
            k.toLowerCase(),
            v,
          ]),
        ),
        body: typeof init?.body === 'string' ? init.body : null,
      };
      calls.push(seen);
      const body = answer(url, seen);
      if (body instanceof Response) return body;
      if (body === undefined) return new Response(null, { status: 204 });
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }),
  );
  return calls;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

/** A module's field list, the way `/settings/fields` sends it. */
const fieldsOf = (names: readonly string[], custom: readonly Record<string, unknown>[] = []) => ({
  fields: [
    ...names.map((api_name) => ({ api_name, data_type: 'text', custom_field: false })),
    ...custom,
  ],
});

const CONTACT_FIELDS = [
  'First_Name',
  'Last_Name',
  'Full_Name',
  'Email',
  'Phone',
  'Mobile',
  'Account_Name',
  'Title',
  'Description',
  'Owner',
  'Created_Time',
  'Modified_Time',
];

describe('which Zoho data center a sign-in belongs to', () => {
  it('reads the location, or the accounts server matched against the known list', () => {
    expect(dataCenterOf({ location: 'eu' })).toBe('eu');
    expect(dataCenterOf({ location: 'US' })).toBe('us');
    expect(dataCenterOf({ 'accounts-server': 'https://accounts.zoho.com.au' })).toBe('au');
    expect(dataCenterOf({ 'accounts-server': 'https://accounts.zoho.in/' })).toBe('in');
  });

  it('never takes a host it does not already know', () => {
    expect(dataCenterOf({ 'accounts-server': 'https://accounts.zoho.eu.evil.example' })).toBeNull();
    expect(dataCenterOf({ location: 'mars' })).toBeNull();
    expect(dataCenterOf({})).toBeNull();
    expect(dataCenterOf(undefined)).toBeNull();
  });

  it('keeps the data center in the account id, and an account without one is in the US', () => {
    expect(dataCenterOfAccount('eu:20001')).toBe('eu');
    expect(dataCenterOfAccount('20001')).toBe('us');
    expect(dataCenterOfAccount(null)).toBe('us');
  });
});

describe('signing in to Zoho', () => {
  it('asks for every read-only scope at once, with a refresh token', () => {
    const url = new URL(
      configured.authorizeUrl({
        state: 'st_1',
        redirectUri: 'https://hooks.handsfreeos.com/migrations/callback',
      }),
    );
    expect(url.origin).toBe('https://accounts.zoho.com');
    expect(url.pathname).toBe('/oauth/v2/auth');
    expect(url.searchParams.get('access_type')).toBe('offline');
    expect(url.searchParams.get('prompt')).toBe('consent');
    expect(url.searchParams.get('state')).toBe('st_1');
    const scopes = url.searchParams.get('scope')!.split(',');
    expect(scopes).toContain('ZohoCRM.modules.contacts.READ');
    expect(scopes).toContain('ZohoCRM.modules.attachments.READ');
    expect(scopes.every((s) => s.endsWith('.READ'))).toBe(true);
  });

  it('refuses to start when the app is not set up', () => {
    const bare = createZohoAdapter({ clientId: '', clientSecret: '', configured: false });
    expect(() => bare.authorizeUrl({ state: 's', redirectUri: 'https://x.test/cb' })).toThrow(
      /not set up/,
    );
  });

  it('exchanges the code at the data center the callback names, and names the org', async () => {
    const calls = serve((url) => {
      if (url.pathname === '/oauth/v2/token')
        return { access_token: 'at_eu', refresh_token: 'rt_eu', expires_in: 3600 };
      if (url.pathname === '/crm/v8/org')
        return { org: [{ id: '20001', company_name: 'Acme Roofing' }] };
      throw new Error(`unexpected ${url}`);
    });
    const result = await configured.exchangeCode({
      code: 'code_1',
      redirectUri: 'https://hooks.handsfreeos.com/migrations/callback',
      callbackParams: { location: 'eu', 'accounts-server': 'https://accounts.zoho.eu' },
    } as never);
    expect(calls[0]!.url.origin).toBe('https://accounts.zoho.eu');
    expect(calls[0]!.method).toBe('POST');
    expect(calls[0]!.body).toContain('grant_type=authorization_code');
    expect(calls[1]!.url.origin).toBe('https://www.zohoapis.eu');
    expect(calls[1]!.headers['authorization']).toBe('Zoho-oauthtoken at_eu');
    expect(result.externalAccountId).toBe('eu:20001');
    expect(result.displayName).toBe('Acme Roofing');
    expect(result.refreshToken).toBe('rt_eu');
  });

  it('never sends the secret to a host the callback made up; it tries Zoho’s own instead', async () => {
    const calls = serve((url) => {
      if (url.pathname === '/oauth/v2/token')
        return url.origin === 'https://accounts.zoho.in'
          ? { access_token: 'at_in', refresh_token: 'rt_in', expires_in: 3600 }
          : { error: 'invalid_code' };
      if (url.pathname === '/crm/v8/org')
        return { org: [{ id: '777', company_name: 'Mumbai Co' }] };
      throw new Error(`unexpected ${url}`);
    });
    const result = await configured.exchangeCode({
      code: 'code_2',
      redirectUri: 'https://hooks.handsfreeos.com/migrations/callback',
      callbackParams: { 'accounts-server': 'https://steal.example' },
    } as never);
    expect(calls.some((c) => c.url.hostname.includes('steal'))).toBe(false);
    const known = new Set(Object.values(ZOHO_DATA_CENTERS).map((d) => d.accounts));
    const tokenCalls = calls.filter((c) => c.url.pathname === '/oauth/v2/token');
    expect(tokenCalls.length).toBeGreaterThan(1);
    expect(tokenCalls.every((c) => known.has(c.url.origin))).toBe(true);
    expect(result.externalAccountId).toBe('in:777');
    const api = calls.find((c) => c.url.pathname === '/crm/v8/org')!;
    expect(api.url.origin).toBe('https://www.zohoapis.in');
  });

  it('keeps the refresh token when a refresh hands back only a new access token', async () => {
    const calls = serve(() => ({ access_token: 'at_new', expires_in: 3600 }));
    const next = await configured.refresh(connection);
    expect(calls[0]!.url.origin).toBe('https://accounts.zoho.eu');
    expect(next.accessToken).toBe('at_new');
    expect(next.refreshToken).toBe('zoho-refresh');
  });
});

describe('reading Zoho a page at a time', () => {
  it('pages by number, then by token once Zoho hands one back, and stops when there are no more', async () => {
    const contact = (i: number) => ({
      id: `c${i}`,
      First_Name: `Customer`,
      Last_Name: `${i}`,
      Modified_Time: '2025-01-01T10:00:00+00:00',
    });
    const calls = serve((url) => {
      if (url.pathname === '/crm/v8/settings/fields') return fieldsOf(CONTACT_FIELDS);
      if (url.pathname === '/crm/v8/Contacts') {
        const token = url.searchParams.get('page_token');
        const page = Number(url.searchParams.get('page') ?? 1);
        if (token === 'tok_3')
          return {
            data: Array.from({ length: 50 }, (_, k) => contact(400 + k)),
            info: { more_records: false },
          };
        return {
          data: Array.from({ length: 200 }, (_, k) => contact((page - 1) * 200 + k)),
          info: { more_records: true, page, next_page_token: page === 2 ? 'tok_3' : null },
        };
      }
      throw new Error(`unexpected ${url}`);
    });

    const seen: string[] = [];
    let cursor: Record<string, unknown> | null = null;
    for (let i = 0; i < 10; i++) {
      const page = await configured.list(connection, scope, 'contacts', { cursor });
      seen.push(...page.records.filter((r) => r.objectType === 'contact').map((r) => r.objectId));
      cursor = page.cursor;
      // Contacts done, the walk goes on to Leads; that is the next category's business here.
      if (!cursor || (cursor as { m?: number }).m === 1) break;
    }
    expect(seen).toHaveLength(450);
    expect(new Set(seen).size).toBe(450);
    const lists = calls.filter((c) => c.url.pathname === '/crm/v8/Contacts');
    expect(lists.map((c) => c.url.searchParams.get('page'))).toEqual([null, '2', null]);
    expect(lists[2]!.url.searchParams.get('page_token')).toBe('tok_3');
    // Every list names its fields, and only fields this account has.
    expect(lists[0]!.url.searchParams.get('fields')!.split(',')).toContain('Email');
    expect(lists[0]!.url.searchParams.get('fields')!.split(',')).not.toContain('Home_Phone');
    expect(lists[0]!.headers['authorization']).toBe('Zoho-oauthtoken zoho-not-a-real-token');
    expect(lists[0]!.url.origin).toBe('https://www.zohoapis.eu');
  });

  it('reads the rest of the fields by id when a module has more than 50', async () => {
    const custom = Array.from({ length: 60 }, (_, i) => ({
      api_name: `Custom_${i}`,
      field_label: `Custom ${i}`,
      data_type: 'text',
      custom_field: true,
    }));
    const calls = serve((url) => {
      if (url.pathname === '/crm/v8/settings/fields') return fieldsOf(CONTACT_FIELDS, custom);
      if (url.pathname === '/crm/v8/Contacts') {
        const fields = url.searchParams.get('fields')!.split(',');
        const row: Record<string, unknown> = { id: 'c1' };
        for (const f of fields) if (f !== 'id') row[f] = `${f} value`;
        row['Modified_Time'] = '2025-01-01T10:00:00+00:00';
        return url.searchParams.get('ids')
          ? { data: [row] }
          : { data: [row], info: { more_records: false } };
      }
      throw new Error(`unexpected ${url}`);
    });
    // Its own connection: a module's field list is remembered between pages, per connection.
    const page = await configured.list({ ...connection, id: 'conn_wide' }, scope, 'contacts', {});
    const lists = calls.filter((c) => c.url.pathname === '/crm/v8/Contacts');
    expect(lists).toHaveLength(2);
    expect(lists[0]!.url.searchParams.get('fields')!.split(',')).toHaveLength(50);
    expect(lists[0]!.url.searchParams.get('per_page')).toBe('100');
    expect(lists[1]!.url.searchParams.get('ids')).toBe('c1');
    const payload = page.records[0]!.payload;
    expect(payload['First_Name']).toBe('First_Name value');
    expect(payload['Custom_59']).toBe('Custom_59 value');
  });

  it('asks only for what changed, in a form Zoho reads, and never for converted leads', async () => {
    const calls = serve((url) => {
      if (url.pathname === '/crm/v8/settings/fields')
        return fieldsOf(['Last_Name', 'Modified_Time']);
      if (url.pathname === '/crm/v8/Leads') return undefined; // 204: nothing changed
      throw new Error(`unexpected ${url}`);
    });
    const page = await configured.list(connection, scope, 'contacts', {
      cursor: { m: 1 },
      changedSince: new Date('2026-11-01T08:30:00.123Z'),
    });
    expect(page.records).toHaveLength(0);
    expect(page.done).toBe(true);
    const leads = calls.find((c) => c.url.pathname === '/crm/v8/Leads')!;
    expect(leads.url.searchParams.get('converted')).toBe('false');
    expect(leads.headers['if-modified-since']).toBe('2026-11-01T08:30:00+00:00');
  });

  it('puts a note on a deal on the deal’s contact, and says it was about the deal', async () => {
    serve((url) => {
      if (url.pathname === '/crm/v8/settings/fields')
        return fieldsOf([
          'Note_Title',
          'Note_Content',
          'Parent_Id',
          'Created_Time',
          'Modified_Time',
        ]);
      if (url.pathname === '/crm/v8/Notes')
        return {
          data: [
            {
              id: 'n1',
              Note_Title: 'Called back',
              Note_Content: '<p>Wants the <b>metal</b> roof</p>',
              Parent_Id: {
                module: { api_name: 'Deals', id: 'mod' },
                id: 'd1',
                name: 'Roof repair',
              },
              Created_Time: '2025-03-01T09:00:00+00:00',
              Modified_Time: '2025-03-01T09:00:00+00:00',
            },
          ],
          info: { more_records: false },
        };
      if (url.pathname === '/crm/v8/Deals')
        return {
          data: [
            { id: 'd1', Deal_Name: 'Roof repair', Contact_Name: { id: 'c9', name: 'Pat Lee' } },
          ],
        };
      throw new Error(`unexpected ${url}`);
    });
    const page = await configured.list(connection, scope, 'tasks', { cursor: { m: 1 } });
    const [envelope] = configured.normalize(page.records[0]!, context);
    const checked = parseCanonical(envelope!);
    expect(checked.ok).toBe(true);
    expect(envelope!.canonicalType).toBe('note');
    expect(envelope!.relationships).toContainEqual(
      expect.objectContaining({ role: 'contact', objectType: 'contact', objectId: 'c9' }),
    );
    // And on the deal itself, which is a lead here.
    expect(envelope!.relationships).toContainEqual(
      expect.objectContaining({ role: 'lead', objectType: 'deal', objectId: 'd1' }),
    );
    expect((envelope!.data as { body: string }).body).toBe(
      'On the deal “Roof repair”:\nCalled back\nWants the metal roof',
    );
  });

  it('puts a task on an account on that company, and a call on an account on its first contact', async () => {
    const calls = serve((url) => {
      if (url.pathname === '/crm/v8/settings/fields')
        return fieldsOf([
          'Subject',
          'What_Id',
          'Who_Id',
          'Call_Type',
          'Created_Time',
          'Modified_Time',
        ]);
      if (url.pathname === '/crm/v8/Tasks' || url.pathname === '/crm/v8/Calls')
        return {
          data: [
            {
              id: url.pathname.endsWith('Tasks') ? 't1' : 'k1',
              Subject: 'Send brochure',
              Call_Type: 'Outbound',
              What_Id: { id: 'a1', name: 'Lee Homes' },
              $se_module: 'Accounts',
            },
          ],
          info: { more_records: false },
        };
      if (url.pathname === '/crm/v8/Accounts/a1/Contacts') return { data: [{ id: 'c5' }] };
      throw new Error(`unexpected ${url}`);
    });
    const tasks = await configured.list({ ...connection, id: 'conn_acct' }, scope, 'tasks', {});
    const [task] = configured.normalize(tasks.records[0]!, context);
    expect(parseCanonical(task!).ok).toBe(true);
    expect(task!.relationships.map((r) => [r.role, r.objectId])).toEqual([['company', 'a1']]);
    expect(task!.warnings).toEqual([]);
    // A task never asks who the company's people are.
    expect(calls.some((c) => c.url.pathname.endsWith('/Contacts'))).toBe(false);

    const callPage = await configured.list({ ...connection, id: 'conn_acct' }, scope, 'calls', {});
    const [call] = configured.normalize(callPage.records[0]!, context);
    expect(parseCanonical(call!).ok).toBe(true);
    expect(call!.relationships).toContainEqual(
      expect.objectContaining({ role: 'contact', objectType: 'contact', objectId: 'c5' }),
    );
    expect((call!.data as { summary: string }).summary).toBe('About Lee Homes:\nSend brochure');
  });

  it('hands a used-up day back to the engine to wait out, rather than waiting itself', async () => {
    serve(
      () =>
        new Response(JSON.stringify({ code: 'TOO_MANY_REQUESTS', message: 'limit' }), {
          status: 429,
          headers: { 'content-type': 'application/json', 'x-api-credits-remaining': '0' },
        }),
    );
    const err = await configured
      .list({ ...connection, id: 'conn_busy' }, scope, 'users', {})
      .catch((e: unknown) => e);
    expect(isSourceRateLimit(err)).toBe(true);
    expect((err as { retryAfterMs: number }).retryAfterMs).toBeGreaterThanOrEqual(30 * 60_000);
  });

  it('brings what was written about a customer as a note, and only for those with something written', async () => {
    serve((url) => {
      if (url.pathname === '/crm/v8/settings/fields') return fieldsOf(CONTACT_FIELDS);
      if (url.pathname === '/crm/v8/Contacts')
        return {
          data: [
            { id: 'c1', Title: 'Owner', Description: 'Met at the home show' },
            { id: 'c2', Title: null, Description: '' },
          ],
          info: { more_records: false },
        };
      throw new Error(`unexpected ${url}`);
    });
    const page = await configured.list(connection, scope, 'tasks', { cursor: { m: 2 } });
    expect(page.records.map((r) => r.objectId)).toEqual(['c1']);
    expect(page.records[0]!.objectType).toBe('contact_description');
    const [envelope] = configured.normalize(page.records[0]!, context);
    expect(parseCanonical(envelope!).ok).toBe(true);
    expect((envelope!.data as { body: string }).body).toBe(
      'Job title: Owner\n\nMet at the home show',
    );
    expect(envelope!.source.objectType).toBe('contact_description');
    expect(envelope!.relationships[0]).toMatchObject({
      role: 'contact',
      objectType: 'contact',
      objectId: 'c1',
    });
  });

  it('rebuilds pipelines from the Pipeline pick list, with stage kinds from their forecast type', async () => {
    serve((url) => {
      if (url.pathname === '/crm/v8/settings/fields')
        return {
          fields: [
            {
              api_name: 'Stage',
              data_type: 'picklist',
              pick_list_values: [
                { display_value: 'Qualification', forecast_type: 'Open' },
                { display_value: 'Closed Won', forecast_type: 'Closed Won' },
                { display_value: 'Closed Lost', forecast_type: 'Closed Lost' },
              ],
            },
            {
              api_name: 'Pipeline',
              data_type: 'picklist',
              pick_list_values: [
                {
                  display_value: 'Residential',
                  default: true,
                  maps: [
                    { display_value: 'Estimate sent', forecast_type: 'Open' },
                    { display_value: 'Signed', forecast_type: 'Closed Won' },
                  ],
                },
                { display_value: 'Commercial' },
              ],
            },
          ],
        };
      throw new Error(`unexpected ${url}`);
    });
    const page = await configured.list(connection, scope, 'pipelines', {});
    expect(page.records.map((r) => r.objectId)).toEqual([
      pipelineKey('Residential'),
      pipelineKey('Commercial'),
    ]);
    const [residential] = configured.normalize(page.records[0]!, context);
    expect(parseCanonical(residential!).ok).toBe(true);
    expect((residential!.data as { stages: unknown[] }).stages).toEqual([
      {
        name: 'Estimate sent',
        kind: 'open',
        position: 0,
        sourceId: 'p:residential::estimate sent',
      },
      { name: 'Signed', kind: 'won', position: 1, sourceId: 'p:residential::signed' },
    ]);
    // A pipeline with no stages of its own has the module's.
    const [commercial] = configured.normalize(page.records[1]!, context);
    expect((commercial!.data as { stages: { name: string }[] }).stages.map((s) => s.name)).toEqual([
      'Qualification',
      'Closed Won',
      'Closed Lost',
    ]);
  });
});

describe('what a Zoho record becomes', () => {
  const record = (
    objectType: string,
    payload: Record<string, unknown>,
    extra: Partial<SourceRecord> = {},
  ): SourceRecord => ({
    objectType,
    objectId: String(payload['id'] ?? 'x1'),
    sourceCreatedAt: new Date('2025-02-01T12:00:00Z'),
    sourceUpdatedAt: new Date('2025-02-02T12:00:00Z'),
    payload,
    ...extra,
  });

  it('makes a contact a customer, with their company, numbers and custom fields', () => {
    const ctx = {
      ...context,
      customFields: new Map([['Contacts.Roof_Type', { key: 'Roof_Type', type: 'choice' }]]),
    };
    const [envelope, ...rest] = configured.normalize(
      record('contact', {
        id: 'c1',
        First_Name: 'Pat',
        Last_Name: 'Lee',
        Email: 'pat@example.com',
        Phone: '+353 1 555 0100',
        Mobile: '+353 87 555 0101',
        Account_Name: { id: 'a1', name: 'Lee Homes' },
        Mailing_City: 'Cork',
        Mailing_Country: 'Ireland',
        Email_Opt_Out: true,
        Roof_Type: 'Slate',
        Tag: [{ name: 'VIP', id: 't1' }],
        Owner: { id: 'u1', name: 'Sam' },
        Industry_Code: 'R1',
      }),
      ctx,
    );
    expect(rest).toHaveLength(0);
    const checked = parseCanonical(envelope!);
    expect(checked.ok).toBe(true);
    const data = envelope!.data as Record<string, unknown>;
    expect(data['fullName']).toBe('Pat Lee');
    expect(data['companyName']).toBe('Lee Homes');
    expect(data['customFields']).toEqual({ Roof_Type: 'Slate' });
    expect(data['tags']).toEqual(['VIP']);
    expect(data['consent']).toEqual([{ channel: 'email', state: 'opted_out' }]);
    expect(data['address']).toMatchObject({ city: 'Cork' });
    expect((data['endpoints'] as unknown[]).length).toBe(3);
    expect(envelope!.relationships).toContainEqual(
      expect.objectContaining({ role: 'company', objectType: 'account', objectId: 'a1' }),
    );
    expect(envelope!.relationships).toContainEqual(
      expect.objectContaining({ role: 'owner', objectType: 'user', objectId: 'u1' }),
    );
    // A field nobody mapped is kept, not dropped.
    expect(envelope!.extensions).toEqual({ zoho: { Industry_Code: 'R1' } });
  });

  it('tags a lead so a business can find who it had not won yet', () => {
    const [envelope] = configured.normalize(
      record('lead', { id: 'l1', Last_Name: 'Ng', Company: 'Ng Bakery', Zip_Code: 'D02' }),
      context,
    );
    expect(parseCanonical(envelope!).ok).toBe(true);
    const data = envelope!.data as Record<string, unknown>;
    expect(data['tags']).toEqual(['Zoho lead']);
    expect(data['companyName']).toBe('Ng Bakery');
    expect(data['address']).toMatchObject({ postalCode: 'D02' });
  });

  it('makes a deal a lead in its pipeline’s stage, won when its stage was', () => {
    const [envelope] = configured.normalize(
      record('deal', {
        id: 'd1',
        Deal_Name: 'Roof repair',
        Amount: 12500.5,
        Stage: 'Signed',
        Closing_Date: '2025-04-30',
        Contact_Name: { id: 'c1', name: 'Pat Lee' },
        Account_Name: { id: 'a1', name: 'Lee Homes' },
        Roof_Area: 1800,
        _hfos: {
          pipeline: pipelineKey('Residential'),
          stage: 'Signed',
          stageKind: 'won',
          customer: { type: 'contact', id: 'c1' },
          account: 'a1',
        },
      }),
      {
        ...context,
        customFields: new Map([['Deals.Roof_Area', { key: 'Roof_Area', type: 'number' }]]),
      },
    );
    expect(parseCanonical(envelope!).ok).toBe(true);
    expect(envelope!.canonicalType).toBe('lead');
    expect(envelope!.data).toMatchObject({
      title: 'Roof repair',
      valueCents: 1250050,
      status: 'won',
      sourceStageId: 'p:residential::signed',
      expectedCloseOn: '2025-04-30',
      closedAt: '2025-04-30T12:00:00.000Z',
      customFields: { Roof_Area: 1800 },
    });
    expect(envelope!.relationships).toContainEqual(
      expect.objectContaining({ role: 'company', objectType: 'account', objectId: 'a1' }),
    );
    expect(envelope!.relationships).toContainEqual(
      expect.objectContaining({ role: 'pipeline', objectId: 'p:residential' }),
    );
    expect(envelope!.relationships).toContainEqual(
      expect.objectContaining({ role: 'contact', objectId: 'c1' }),
    );
  });

  it('makes a logged call a call with what was written as its summary', () => {
    const [envelope] = configured.normalize(
      record('call', {
        id: 'k1',
        Subject: 'Follow-up',
        Call_Type: 'Outbound',
        Call_Start_Time: '2025-03-04T15:00:00+00:00',
        Call_Duration: '04:30',
        Call_Result: 'Interested',
        Description: 'Send the quote Friday',
        _hfos: { customer: { type: 'lead', id: 'l1' } },
      }),
      context,
    );
    const checked = parseCanonical(envelope!);
    expect(checked.ok).toBe(true);
    expect(envelope!.canonicalType).toBe('call');
    expect(envelope!.data).toMatchObject({
      direction: 'outbound',
      status: 'completed',
      durationSeconds: 270,
      endedAt: '2025-03-04T15:04:30.000Z',
      summary: 'Follow-up\nResult: Interested\nSend the quote Friday',
    });
    // The summary survives the canonical check (it is part of the shared call shape).
    expect((checked as { data: Record<string, unknown> }).data['summary']).toBe(
      'Follow-up\nResult: Interested\nSend the quote Friday',
    );
    expect(envelope!.relationships).toContainEqual(
      expect.objectContaining({ role: 'contact', objectType: 'lead', objectId: 'l1' }),
    );
  });

  it('makes a call that was only scheduled a task to make it', () => {
    const [envelope] = configured.normalize(
      record('call', {
        id: 'k2',
        Subject: 'Check in',
        Call_Type: 'Outbound',
        Outgoing_Call_Status: 'Scheduled',
        Call_Start_Time: '2027-01-10T10:00:00+00:00',
        Call_Agenda: 'Ask about the gutters',
        _hfos: { customer: { type: 'contact', id: 'c1' } },
      }),
      context,
    );
    expect(parseCanonical(envelope!).ok).toBe(true);
    expect(envelope!.canonicalType).toBe('task');
    expect(envelope!.data).toMatchObject({
      title: 'Call: Check in',
      notes: 'Ask about the gutters',
      dueAt: '2027-01-10T10:00:00.000Z',
      doneAt: null,
    });
  });

  it('makes a meeting an appointment on the Zoho meetings calendar', () => {
    const [envelope] = configured.normalize(
      record('event', {
        id: 'e1',
        Event_Title: 'Site visit',
        Start_DateTime: '2025-05-01T09:00:00+01:00',
        End_DateTime: '2025-05-01T10:00:00+01:00',
        Venue: '12 Main St',
        _hfos: { customer: { type: 'contact', id: 'c1' } },
      }),
      context,
    );
    expect(parseCanonical(envelope!).ok).toBe(true);
    expect(envelope!.data).toMatchObject({
      title: 'Site visit',
      status: 'completed',
      where: '12 Main St',
    });
    expect(envelope!.relationships).toContainEqual(
      expect.objectContaining({ role: 'calendar', objectId: 'zoho-meetings' }),
    );
  });

  it('says so when a task has no customer to sit on', () => {
    const [envelope] = configured.normalize(
      record('task', { id: 't1', Subject: 'Order shingles', Status: 'Completed' }),
      context,
    );
    expect(parseCanonical(envelope!).ok).toBe(true);
    expect(envelope!.warnings.map((w) => w.code)).toEqual(['zoho.not_linked']);
    expect((envelope!.data as { doneAt: string | null }).doneAt).not.toBeNull();
  });

  it('makes an attachment a file on the record it hangs off', () => {
    const [envelope] = configured.normalize(
      record(
        'attachment',
        {
          id: 'f1',
          File_Name: 'quote.pdf',
          Size: '2048',
          _hfos: {
            url: 'https://www.zohoapis.eu/crm/v8/Deals/d1/Attachments/f1',
            parentType: 'deal',
            parentId: 'd1',
          },
        },
        { parentObjectId: 'd1' },
      ),
      context,
    );
    expect(envelope!.canonicalType).toBe('file');
    expect(envelope!.category).toBe('files');
    expect(envelope!.data).toMatchObject({ name: 'quote.pdf', sizeBytes: 2048 });
    expect(envelope!.relationships[0]).toMatchObject({
      category: 'opportunities',
      objectType: 'deal',
      objectId: 'd1',
      role: 'lead',
    });
  });
});

describe('downloading a Zoho attachment', () => {
  it('hands the token only to Zoho’s own API hosts', () => {
    expect(
      configured.mediaAuth!(
        connection,
        scope,
        'https://www.zohoapis.eu/crm/v8/Deals/d1/Attachments/f1',
      ),
    ).toEqual({ authorization: 'Zoho-oauthtoken zoho-not-a-real-token' });
    expect(configured.mediaAuth!(connection, scope, 'https://files.example.com/quote.pdf')).toEqual(
      {},
    );
    expect(
      configured.mediaAuth!(connection, scope, 'https://www.zohoapis.eu.example.com/x'),
    ).toEqual({});
    expect(configured.mediaAuth!(connection, scope, 'not a url')).toEqual({});
  });
});

describe('Zoho’s rich text', () => {
  it('reads as plain words', () => {
    expect(zohoText('<div>Line one<br/>Line two</div><p>Tom &amp; Jerry&#39;s</p>')).toBe(
      'Line one\nLine two\nTom & Jerry’s',
    );
    expect(zohoText('  just words  ')).toBe('just words');
    // Nested tags all go, and an escaped entity stays what was typed.
    expect(zohoText('<p>a<scr<b>ipt>b</p>')).toBe('ab');
    expect(zohoText('<p>Use &amp;lt;b&amp;gt; for bold</p>')).toBe('Use &lt;b&gt; for bold');
    expect(zohoText(null)).toBe('');
  });
});
