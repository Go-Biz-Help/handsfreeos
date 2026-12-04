/**
 * Reading Freshsales, against a stand-in that answers the way its published API says it does.
 *
 * No database: the adapter is the only thing under test, and `fetch` is the stand-in. What is held here is what
 * would cost a business something if it went wrong: the key going anywhere but Freshworks, paging that never
 * ends or ends early, a deal landing without its customer, a refusal to be emailed lost, and an hourly cap
 * stopping a move instead of pausing it.
 */
import {
  isSourceRateLimit,
  LIVE_SOURCES,
  MIGRATION_SOURCE_DOORS,
  parseCanonical,
  PRIVATE_TOKEN_SOURCES,
  SIGN_IN_SOURCES,
  type CanonicalEnvelope,
  type MappingContext,
  type SourceConnection,
  type SourceRecord,
  type SourceScope,
} from '@hfos/core/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  APPOINTMENTS_CALENDAR_ID,
  countryCode,
  createFreshsalesAdapter,
  freshsalesApiBase,
  freshsalesHost,
  refused,
} from '../src/migrations/adapters/freshsales';

const HOST = 'acme.myfreshworks.com';
const connection: SourceConnection = {
  id: 'conn_1',
  system: 'freshsales',
  installKind: 'location',
  authKind: 'private_token',
  externalAccountId: HOST,
  scopes: [],
  accessToken: 'fs-not-a-real-key',
  refreshToken: null,
  expiresAt: null,
};
const scope: SourceScope = { externalScopeId: HOST, name: 'acme' };

const context = (fields: [string, { key: string; type: string }][] = []): MappingContext => ({
  locationId: HOST,
  installationId: '00000000-0000-4000-8000-000000000001',
  adapterVersion: '1.0.0',
  timezone: 'America/Chicago',
  defaultCountry: 'US',
  customFields: new Map(fields),
});

/** Every request the adapter made, and one answer for each. */
function serve(
  answer: (url: URL, init: RequestInit) => unknown,
): { url: URL; init: RequestInit }[] {
  const calls: { url: URL; init: RequestInit }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL, init: RequestInit = {}) => {
      const url = new URL(String(input));
      calls.push({ url, init });
      const body = answer(url, init);
      if (body instanceof Response) return body;
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }),
  );
  return calls;
}

const refuse = (status: number, message = 'nope') =>
  new Response(JSON.stringify({ errors: { code: status, message } }), { status });

/** The i-th contact, created a minute after the one before. */
const contact = (i: number) => ({
  id: i,
  first_name: `Customer`,
  last_name: `${i}`,
  email: `c${i}@example.com`,
  mobile_number: `+1512555${String(1000 + i).slice(-4)}`,
  created_at: new Date(Date.UTC(2020, 0, 1) + i * 60_000).toISOString(),
  updated_at: new Date(Date.UTC(2021, 0, 1) + i * 60_000).toISOString(),
});

/** A page of a list, the way Freshsales answers one: its rows and how many pages there are. */
function paged<T>(key: string, all: T[], url: URL) {
  const page = Number(url.searchParams.get('page') ?? 1);
  const per = Number(url.searchParams.get('per_page') ?? 25);
  return {
    [key]: all.slice((page - 1) * per, page * per),
    meta: { total: all.length, total_pages: Math.max(1, Math.ceil(all.length / per)) },
  };
}

/** A small Freshsales account: three contacts, two accounts, five deals in three views, tasks and appointments. */
function account(opts: { contacts?: number; refuseCompleted?: boolean } = {}) {
  const contacts = Array.from({ length: opts.contacts ?? 3 }, (_, k) => contact(k + 1));
  const deals = [
    {
      id: 1,
      name: 'New roof',
      amount: '12000.50',
      deal_stage_id: 100,
      owner_id: 900,
      custom_field: { cf_product: 'Metal roof' },
    },
    // On an account, with nobody named on it.
    { id: 2, name: 'Gutters', amount: 800, deal_stage_id: 100, sales_account_id: 502 },
    { id: 4, name: 'Siding', amount: '5000', deal_stage_id: 101, closed_date: '2024-03-01' },
    {
      id: 5,
      name: 'Windows',
      amount: '2500',
      deal_stage_id: 102,
      deal_reason_id: 7,
      closed_date: '2024-04-01',
    },
  ];
  const base = `/crm/sales/api`;
  return (url: URL): unknown => {
    const p = url.pathname.replace(base, '');
    const filter = url.searchParams.get('filter');
    if (p === '/contacts/filters')
      return {
        filters: [
          { id: 1, name: 'My Contacts' },
          { id: 4, name: 'All Contacts' },
        ],
      };
    if (p === '/sales_accounts/filters') return { filters: [{ id: 2, name: 'All Accounts' }] };
    // No "All deals": the account is read through its open, won and lost views.
    if (p === '/deals/filters')
      return {
        filters: [
          { id: 11, name: 'Open Deals' },
          { id: 12, name: 'My Deals' },
          { id: 16, name: 'Won Deals' },
          { id: 15, name: 'Lost Deals' },
        ],
      };
    if (p === '/contacts/view/4')
      return paged(
        'contacts',
        contacts.map((c) => ({
          ...c,
          ...(url.searchParams.get('include')?.includes('sales_accounts')
            ? { sales_accounts: [{ id: 501, name: 'Acme Roofing', is_primary: true }] }
            : {}),
        })),
        url,
      );
    if (p === '/sales_accounts/view/2')
      return paged(
        'sales_accounts',
        [
          {
            id: 501,
            name: 'Acme Roofing',
            country: 'United States',
            city: 'Austin',
            custom_field: { cf_region: 'North' },
          },
          { id: 502, name: 'Bolt Supply', country: 'Narnia' },
        ],
        url,
      );
    if (p === '/deals/view/11') return paged('deals', deals.slice(0, 2), url);
    if (p === '/deals/view/16') return paged('deals', [deals[2]], url);
    if (p === '/deals/view/15') return paged('deals', [deals[3]], url);
    if (p === '/sales_accounts/502') return { sales_account: { id: 502, name: 'Bolt Supply' } };
    const oneDeal = /^\/deals\/(\d+)$/.exec(p);
    if (oneDeal) {
      const id = Number(oneDeal[1]);
      const ids = id === 2 ? [] : id === 4 ? [2, 3] : [1];
      return {
        deal: { ...deals.find((d) => d.id === id), contact_ids: ids, deal_pipeline_id: 10 },
        contacts: ids.map((c) => ({ id: c })),
      };
    }
    if (p === '/selector/deal_pipelines')
      return { deal_pipelines: [{ id: 10, name: 'Sales', is_default: true }] };
    if (p === '/selector/deal_pipelines/10/deal_stages')
      return {
        deal_stages: [
          { id: 100, name: 'New', forecast_type: 'Open', position: 1 },
          { id: 101, name: 'Closed won', forecast_type: 'Won', position: 2 },
          { id: 102, name: 'Closed lost', forecast_type: 'Lost', position: 3 },
        ],
      };
    if (p === '/selector/deal_reasons')
      return { deal_reasons: [{ id: 7, name: 'Price is too high' }] };
    if (p === '/selector/lead_sources') return { lead_sources: [{ id: 3, name: 'Web form' }] };
    if (p === '/selector/owners')
      return { users: [{ id: 900, display_name: 'Ana Diaz', email: 'ana@acme.test' }] };
    if (p === '/settings/contacts/fields')
      return {
        fields: [
          { id: 1, name: 'first_name', label: 'First name', type: 'text', default: true },
          { id: 50, name: 'cf_budget', label: 'Budget', type: 'number', default: false },
          {
            id: 51,
            name: 'cf_plan',
            label: 'Plan',
            type: 'dropdown',
            default: false,
            choices: [{ value: 'Gold' }, { value: 'Silver' }],
          },
        ],
      };
    if (p === '/settings/sales_accounts/fields')
      return {
        fields: [
          { id: 1, name: 'name', label: 'Name', type: 'text', default: true },
          { id: 70, name: 'cf_region', label: 'Region', type: 'dropdown', default: false },
        ],
      };
    if (p === '/settings/deals/fields')
      return {
        fields: [{ id: 60, name: 'cf_product', label: 'Product', type: 'text', default: false }],
      };
    if (p === '/tasks' && filter === 'open')
      return paged(
        'tasks',
        [
          {
            id: 1,
            title: 'Call back',
            targetable_type: 'Contact',
            targetable_id: 1,
            owner_id: 900,
            status: 0,
            due_date: '2026-12-10T15:00:00Z',
          },
          {
            id: 2,
            title: 'Send quote',
            targetable_type: 'Deal',
            targetable_id: 1,
            targetable: { id: 1, type: 'Deal', name: 'New roof' },
            status: 0,
          },
        ],
        url,
      );
    if (p === '/tasks' && filter === 'completed' && opts.refuseCompleted !== false)
      return refuse(400, 'Invalid filter');
    if (p === '/tasks' && (filter === 'complete' || filter === 'completed'))
      return paged(
        'tasks',
        [
          { id: 3, title: 'Site visit', targetable_type: 'Contact', targetable_id: 2, status: 1 },
          {
            id: 4,
            title: 'Renew terms',
            targetable_type: 'SalesAccount',
            targetable_id: 502,
            status: 1,
          },
        ],
        url,
      );
    if (p === '/appointments' && filter === 'upcoming')
      return paged(
        'appointments',
        [
          {
            id: 70,
            title: 'Estimate',
            from_date: '2030-01-05T15:00:00Z',
            end_date: '2030-01-05T16:00:00Z',
            location: '12 Oak St',
            targetable_type: 'Deal',
            targetable_id: 4,
            creater_id: 900,
          },
        ],
        url,
      );
    if (p === '/appointments' && filter === 'past')
      return {
        appointments: [
          {
            id: 71,
            title: 'Walkthrough',
            from_date: '2023-05-01T15:00:00Z',
            end_date: '2023-05-01T16:00:00Z',
            appointment_attendee_ids: [9],
          },
        ],
        appointment_attendees: [{ id: 9, attendee_type: 'Contact', attendee_id: 3 }],
        meta: { total: 1 },
      };
    const withNotes = /^\/contacts\/(\d+)$/.exec(p);
    if (withNotes && url.searchParams.get('include') === 'notes') {
      const id = Number(withNotes[1]);
      return {
        contact: { id },
        notes:
          id === 2
            ? []
            : [
                {
                  id: 1000 + id,
                  description: '<p>Called <b>them</b> about the roof</p>',
                  creater_id: 900,
                  created_at: '2022-02-02T10:00:00Z',
                },
              ],
      };
    }
    return refuse(404, `no such path ${p}`);
  };
}

const adapter = () => createFreshsalesAdapter();

async function readAll(
  a: ReturnType<typeof createFreshsalesAdapter>,
  category: string,
): Promise<{ records: SourceRecord[]; pages: number }> {
  const records: SourceRecord[] = [];
  let cursor: Record<string, unknown> | null = null;
  for (let pages = 1; ; pages++) {
    const page = await a.list(connection, scope, category, { cursor, limit: 100 });
    records.push(...page.records);
    if (page.done) return { records, pages };
    cursor = page.cursor;
    if (pages > 50) throw new Error('never finished');
  }
}

/** Every envelope a record makes, each checked against its canonical shape the way the engine checks it. */
function envelopes(
  a: ReturnType<typeof createFreshsalesAdapter>,
  records: readonly SourceRecord[],
  ctx = context(),
): CanonicalEnvelope[] {
  const out = records.flatMap((r) => a.normalize(r, ctx));
  for (const e of out) {
    const checked = parseCanonical(e);
    expect(checked.issues, `${e.source.objectType} ${e.source.objectId}`).toEqual([]);
  }
  return out;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the Freshsales address', () => {
  it('reads whatever was pasted as the account’s host, and refuses anything that is not Freshworks', () => {
    expect(freshsalesHost('acme')).toBe(HOST);
    expect(freshsalesHost(' ACME.myfreshworks.com ')).toBe(HOST);
    expect(freshsalesHost('https://acme.myfreshworks.com/crm/sales/contacts/view/4?x=1')).toBe(
      HOST,
    );
    expect(freshsalesHost('acme.freshsales.io')).toBe('acme.freshsales.io');
    expect(freshsalesHost('widgetz.freshworks.com')).toBe('widgetz.freshworks.com');
    expect(freshsalesHost('evil.example.com')).toBeNull();
    expect(freshsalesHost('acme.myfreshworks.com.evil.com')).toBeNull();
    expect(freshsalesHost('')).toBeNull();
    expect(freshsalesApiBase(HOST)).toBe('https://acme.myfreshworks.com/crm/sales/api');
    expect(freshsalesApiBase('acme.freshsales.io')).toBe('https://acme.freshsales.io/api');
  });
});

describe('connecting with an API key', () => {
  it('is offered on the connect screen as a key and an address, with no sign-in', () => {
    expect(LIVE_SOURCES).toContain('freshsales');
    expect(PRIVATE_TOKEN_SOURCES).toContain('freshsales');
    expect(SIGN_IN_SOURCES).not.toContain('freshsales');
    expect(MIGRATION_SOURCE_DOORS.freshsales?.token?.account?.placeholder).toBe(
      'yourcompany.myfreshworks.com',
    );
  });

  it('proves the key against the account before keeping it, and sends it only as Freshsales asks', async () => {
    const calls = serve(account());
    const c = await adapter().connectWithToken!({ token: ' key-123 ', accountId: 'acme' });
    expect(c).toMatchObject({
      system: 'freshsales',
      authKind: 'private_token',
      installKind: 'location',
      externalAccountId: HOST,
      accessToken: 'key-123',
      displayName: 'acme',
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url.href).toBe('https://acme.myfreshworks.com/crm/sales/api/contacts/filters');
    expect((calls[0]!.init.headers as Record<string, string>)['authorization']).toBe(
      'Token token=key-123',
    );
    // Never followed somewhere else with the key on it.
    expect(calls[0]!.init.redirect).toBe('manual');
  });

  it('says which of the two was wrong, in words', async () => {
    serve(() => refuse(401, 'Unauthorized'));
    await expect(
      adapter().connectWithToken!({ token: 'bad-key', accountId: HOST }),
    ).rejects.toThrow(/didn’t accept that API key/);

    const calls = serve(() => ({}));
    await expect(
      adapter().connectWithToken!({ token: 'key-123', accountId: 'acme.example.com' }),
    ).rejects.toThrow(/isn’t a Freshsales address/);
    // Not even asked: the key never leaves for a host that is not Freshworks'.
    expect(calls).toHaveLength(0);

    await expect(adapter().connectWithToken!({ token: 'key-123', accountId: '' })).rejects.toThrow(
      /Paste your Freshsales address/,
    );

    serve(
      () =>
        new Response(null, {
          status: 301,
          headers: { location: 'https://acme.myfreshworks.com/crm/sales/api/contacts/filters' },
        }),
    );
    await expect(
      adapter().connectWithToken!({ token: 'key-123', accountId: 'acme.freshsales.io' }),
    ).rejects.toThrow(/now lives at acme\.myfreshworks\.com/);
  });
});

describe('reading Freshsales page by page', () => {
  it('pages contacts a hundred at a time, oldest first, and stops at the page count Freshsales gives', async () => {
    const calls = serve(account({ contacts: 250 }));
    const { records, pages } = await readAll(adapter(), 'contacts');
    expect(records).toHaveLength(250);
    expect(new Set(records.map((r) => r.objectId)).size).toBe(250);
    expect(pages).toBe(3);
    const lists = calls.filter((c) => c.url.pathname.endsWith('/contacts/view/4'));
    expect(lists.map((c) => c.url.searchParams.get('page'))).toEqual(['1', '2', '3']);
    expect(lists[0]!.url.searchParams.get('per_page')).toBe('100');
    expect(lists[0]!.url.searchParams.get('sort')).toBe('created_at');
    expect(lists[0]!.url.searchParams.get('sort_type')).toBe('asc');
  });

  it('asks again without the extras when a list refuses them, and plainly from then on', async () => {
    const inner = account({ contacts: 150 });
    const calls = serve((url) =>
      url.searchParams.has('include') && url.pathname.endsWith('/contacts/view/4')
        ? refuse(400, 'Invalid include')
        : inner(url),
    );
    const { records } = await readAll(adapter(), 'contacts');
    expect(records).toHaveLength(150);
    const lists = calls.filter((c) => c.url.pathname.endsWith('/contacts/view/4'));
    // The refused page once with the extras, then plainly; the second page plainly from the start.
    expect(lists.map((c) => c.url.searchParams.has('include'))).toEqual([true, false, false]);
  });

  it('stops rather than counting the same page forever when Freshsales ignores the page asked for', async () => {
    serve((url) =>
      url.pathname.endsWith('/filters')
        ? { filters: [{ id: 4, name: 'All Contacts' }] }
        : url.pathname.includes('/selector/')
          ? {}
          : { contacts: Array.from({ length: 100 }, (_, k) => contact(k + 1)) },
    );
    const a = adapter();
    const first = await a.list(connection, scope, 'contacts', { cursor: null, limit: 100 });
    expect(first.done).toBe(false);
    await expect(
      a.list(connection, scope, 'contacts', { cursor: first.cursor, limit: 100 }),
    ).rejects.toThrow(/same page of contacts twice/);
  });
});

describe('what comes across, and how', () => {
  it('brings contacts with every address and number, their account, their source and what they refused', async () => {
    serve(account());
    const a = adapter();
    const { records } = await readAll(a, 'contacts');
    const withConsent = {
      ...records[0]!,
      payload: {
        ...records[0]!.payload,
        work_number: '(512) 555-0199',
        emails: [
          { value: 'c1@example.com', is_primary: true },
          { value: 'billing@acme.test', is_primary: false, label: 'Work' },
        ],
        country: 'USA',
        lead_source_id: 3,
        tags: ['VIP', 'Roof'],
        subscription_status: 0,
        sms_subscription_status: [3],
        whatsapp_subscription_status: 1,
      },
    };
    // The lead source's name came from the selector while the page was read.
    const [e] = envelopes(a, [
      { ...withConsent, payload: { ...withConsent.payload, _hfos: { sourceName: 'Web form' } } },
    ]);
    expect(e!.canonicalType).toBe('contact');
    expect(e!.data).toMatchObject({
      firstName: 'Customer',
      lastName: '1',
      email: 'c1@example.com',
      companyName: 'Acme Roofing',
      source: 'Web form',
      tags: ['VIP', 'Roof'],
      address: { country: 'US' },
    });
    expect(e!.data['endpoints']).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'email', value: 'billing@acme.test', primary: false }),
        expect.objectContaining({ kind: 'phone', value: '(512) 555-0199', primary: false }),
      ]),
    );
    expect(e!.data['consent']).toEqual([
      { channel: 'email', state: 'opted_out' },
      { channel: 'sms', state: 'opted_out' },
      { channel: 'whatsapp', state: 'unknown' },
    ]);
    expect(e!.relationships).toEqual(
      expect.arrayContaining([expect.objectContaining({ role: 'company', objectId: '501' })]),
    );
  });

  it('reads a refusal the careful way, and nobody’s silence as one', () => {
    expect(refused(0)).toBe(true);
    expect(refused(3)).toBe(true);
    expect(refused(4)).toBe(true);
    expect(refused('Unsubscribed')).toBe(true);
    expect(refused(1)).toBe(false);
    expect(refused(2)).toBe(false);
    expect(refused(null)).toBeNull();
    expect(countryCode('United Kingdom')).toBe('GB');
    expect(countryCode('ca')).toBe('CA');
    expect(countryCode('Narnia')).toBeNull();
  });

  it('brings custom fields, and contacts’ values only for the fields that came across', async () => {
    serve(account());
    const a = adapter();
    const { records } = await readAll(a, 'custom_fields');
    // Freshsales' own fields are not custom; the contact, account and deal fields are.
    expect(records.map((r) => r.objectId)).toEqual([
      'contacts:50',
      'contacts:51',
      'sales_accounts:70',
      'deals:60',
    ]);
    // The engine reads each field's key and shape from these when it maps a value.
    expect(records.map((r) => [r.payload['fieldKey'], r.payload['dataType']])).toEqual([
      ['budget', 'number'],
      ['plan', 'choice'],
      ['region', 'choice'],
      ['product', 'text'],
    ]);
    const fields = envelopes(a, records);
    expect(fields.map((f) => f.data)).toEqual([
      expect.objectContaining({
        name: 'Budget',
        key: 'budget',
        type: 'number',
        appliesTo: 'contact',
      }),
      expect.objectContaining({
        name: 'Plan',
        key: 'plan',
        type: 'choice',
        options: ['Gold', 'Silver'],
      }),
      expect.objectContaining({ name: 'Region', key: 'region', appliesTo: 'company' }),
      expect.objectContaining({ name: 'Product', key: 'product', appliesTo: 'lead' }),
    ]);

    const person: SourceRecord = {
      objectType: 'contact',
      objectId: '1',
      payload: {
        ...contact(1),
        custom_field: { cf_budget: 5000, cf_plan: 'Gold', cf_unlisted: 'x' },
      },
    };
    const ticked = context([
      ['contacts:50', { key: 'budget', type: 'text' }],
      ['contacts:51', { key: 'plan', type: 'text' }],
      // A deal field with the same key is not a customer's field.
      ['deals:60', { key: 'unlisted', type: 'text' }],
    ]);
    const [withFields] = envelopes(a, [person], ticked);
    expect(withFields!.data['customFields']).toEqual({ budget: 5000, plan: 'Gold' });
    expect(withFields!.warnings.map((w) => w.code)).toEqual(['mapping.unknown_custom_field']);
    // Custom fields not ticked: nothing comes, and it is said once.
    const [without] = envelopes(a, [person]);
    expect(without!.data['customFields']).toEqual({});
  });

  it('brings accounts as companies, keeping a country it cannot read rather than cutting it short', async () => {
    serve(account());
    const a = adapter();
    const { records } = await readAll(a, 'companies');
    const out = envelopes(
      a,
      records,
      context([['sales_accounts:70', { key: 'region', type: 'choice' }]]),
    );
    expect(out.map((e) => e.data['name'])).toEqual(['Acme Roofing', 'Bolt Supply']);
    // Its custom values, for the account fields that came across.
    expect(out[0]!.data['customFields']).toEqual({ region: 'North' });
    expect(out[1]!.data['customFields']).toEqual({});
    // Custom fields not ticked: left out, and said.
    const [unticked] = envelopes(a, records.slice(0, 1));
    expect(unticked!.data['customFields']).toEqual({});
    expect(unticked!.warnings.map((w) => w.code)).toEqual(['mapping.unknown_custom_field']);
    expect(out[0]!.data['address']).toMatchObject({ city: 'Austin', country: 'US' });
    expect(out[1]!.data['address']).toMatchObject({ country: null });
    expect(out[1]!.extensions).toEqual({ freshsales: { country: 'Narnia' } });
  });

  it('brings pipelines with what each stage means, and deals on their first contact and account, won and lost where they belong', async () => {
    const calls = serve(account());
    const a = adapter();
    const pipes = envelopes(a, (await readAll(a, 'pipelines')).records);
    expect(pipes).toHaveLength(1);
    expect(pipes[0]!.data['stages']).toEqual([
      { name: 'New', kind: 'open', position: 1, sourceId: '100' },
      { name: 'Closed won', kind: 'won', position: 2, sourceId: '101' },
      { name: 'Closed lost', kind: 'lost', position: 3, sourceId: '102' },
    ]);

    const { records } = await readAll(a, 'opportunities');
    // Open, won and lost views in turn: every deal once.
    expect(records.map((r) => r.objectId)).toEqual(['1', '2', '4', '5']);
    // The views said nothing about contacts, so each deal was asked on its own.
    expect(calls.filter((c) => /\/deals\/\d+$/.test(c.url.pathname))).toHaveLength(4);
    const leads = envelopes(a, records, context([['deals:60', { key: 'product', type: 'text' }]]));
    const byId = new Map(leads.map((l) => [l.source.objectId, l]));
    expect(byId.get('1')!.data).toMatchObject({
      title: 'New roof',
      valueCents: 1_200_050,
      status: 'open',
      sourceStageId: '100',
      customFields: { product: 'Metal roof' },
    });
    expect(byId.get('1')!.relationships).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ role: 'contact', objectId: '1', required: false }),
        expect.objectContaining({ role: 'pipeline', objectId: '10', required: true }),
        expect.objectContaining({ role: 'owner', objectId: '900' }),
      ]),
    );
    // A deal on an account with nobody named on it comes on the account.
    expect(byId.get('2')!.relationships.some((r) => r.role === 'contact')).toBe(false);
    expect(byId.get('2')!.relationships).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ role: 'company', objectType: 'company', objectId: '502' }),
      ]),
    );
    expect(byId.get('4')!.data).toMatchObject({
      status: 'won',
      closedAt: '2024-03-01T00:00:00.000Z',
    });
    expect(byId.get('4')!.warnings.map((w) => w.code)).toEqual(['mapping.deal_more_contacts']);
    expect(byId.get('5')!.data).toMatchObject({ status: 'lost', lostReason: 'Price is too high' });
  });

  it('brings tasks from both lists, a deal’s task on the deal and its contact, then every contact’s notes', async () => {
    const calls = serve(account());
    const a = adapter();
    const { records } = await readAll(a, 'tasks');
    expect(records.map((r) => `${r.objectType}:${r.objectId}`)).toEqual([
      'task:1',
      'task:2',
      'task:3',
      'task:4',
      'note:1001',
      'note:1003',
    ]);
    // "completed" was refused (with the extras, then plainly) and its other spelling taken.
    expect(
      calls
        .filter((c) => c.url.pathname.endsWith('/tasks'))
        .map((c) => c.url.searchParams.get('filter')),
    ).toEqual(['open', 'completed', 'completed', 'complete']);
    const out = envelopes(a, records);
    const [call, quote, visit, renew, note] = out;
    expect(call!.relationships).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ role: 'contact', objectId: '1' }),
        expect.objectContaining({ role: 'owner', objectId: '900' }),
      ]),
    );
    expect(call!.data).toMatchObject({
      title: 'Call back',
      dueAt: '2026-12-10T15:00:00.000Z',
      doneAt: null,
    });
    // On the deal itself, and on its first contact too.
    expect(quote!.relationships).toEqual([
      expect.objectContaining({ role: 'contact', objectId: '1' }),
      expect.objectContaining({ role: 'lead', objectType: 'deal', objectId: '1' }),
    ]);
    expect(quote!.data['notes']).toBe('From the Freshsales deal “New roof”.');
    expect(visit!.data['doneAt']).not.toBeNull();
    // An account with nobody on it: the task is the company's.
    expect(renew!.relationships).toEqual([
      expect.objectContaining({ role: 'company', objectType: 'company', objectId: '502' }),
    ]);
    expect(renew!.data['notes']).toBe('From the Freshsales account “Bolt Supply”.');
    expect(note!.canonicalType).toBe('note');
    expect(note!.data).toMatchObject({
      body: 'Called them about the roof',
      occurredAt: '2022-02-02T10:00:00.000Z',
    });
    expect(note!.relationships).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ role: 'contact', objectId: '1', required: true }),
      ]),
    );
  });

  it('puts appointments on the one calendar they land on, on the contact who was coming', async () => {
    serve(account());
    const a = adapter();
    const calendars = envelopes(a, (await readAll(a, 'calendars')).records);
    expect(calendars).toHaveLength(1);
    expect(calendars[0]!.source.objectId).toBe(APPOINTMENTS_CALENDAR_ID);
    expect(calendars[0]!.data['name']).toBe('Freshsales appointments');

    const { records } = await readAll(a, 'appointments');
    const [estimate, walkthrough] = envelopes(a, records);
    expect(estimate!.data).toMatchObject({
      title: 'Estimate',
      status: 'scheduled',
      where: '12 Oak St',
    });
    expect(estimate!.relationships).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          role: 'calendar',
          objectId: APPOINTMENTS_CALENDAR_ID,
          required: true,
        }),
        // On a deal: the deal's first contact.
        expect.objectContaining({ role: 'contact', objectId: '2' }),
        expect.objectContaining({ role: 'owner', objectId: '900' }),
      ]),
    );
    expect(estimate!.data['notes']).toBe('From the Freshsales deal “Siding”.');
    // In the past, so it happened; its contact from among those coming.
    expect(walkthrough!.data['status']).toBe('completed');
    expect(walkthrough!.relationships).toEqual(
      expect.arrayContaining([expect.objectContaining({ role: 'contact', objectId: '3' })]),
    );
  });

  it('brings the team from the owners list', async () => {
    serve(account());
    const a = adapter();
    const [ana] = envelopes(a, (await readAll(a, 'users')).records);
    expect(ana!.data).toMatchObject({
      firstName: 'Ana',
      lastName: 'Diaz',
      email: 'ana@acme.test',
      active: true,
    });
  });
});

describe('the scan', () => {
  it('counts each category, says why notes are slow, and names what this move does not bring', async () => {
    serve(account({ contacts: 42 }));
    const found = [];
    for await (const r of adapter().scan(connection, scope)) found.push(r);
    const byCategory = new Map(found.map((r) => [r.category, r]));
    expect(byCategory.get('contacts')).toMatchObject({
      count: 42,
      countQuality: 'complete',
      capability: 'ready',
    });
    expect(byCategory.get('companies')!.count).toBe(2);
    expect(byCategory.get('opportunities')!.count).toBe(4);
    expect(byCategory.get('pipelines')!.count).toBe(1);
    expect(byCategory.get('calendars')!.count).toBe(1);
    expect(byCategory.get('appointments')!.count).toBe(2);
    expect(byCategory.get('tasks')!.count).toBe(4);
    expect(byCategory.get('custom_fields')!.count).toBe(4);
    expect(byCategory.get('users')!.count).toBe(1);
    expect(byCategory.get('tasks')!.findings!.map((f) => f.code)).toContain(
      'freshsales.notes_one_at_a_time',
    );
    expect(byCategory.get('conversations')).toMatchObject({
      capability: 'not_in_release',
      count: 0,
    });
  });

  it('reports a category the key may not read as refused, not as empty', async () => {
    const inner = account();
    serve((url) => (url.pathname.includes('/deals/') ? refuse(403, 'Access denied') : inner(url)));
    const found = [];
    for await (const r of adapter().scan(connection, scope)) found.push(r);
    const deals = found.find((r) => r.category === 'opportunities')!;
    expect(deals).toMatchObject({
      capability: 'not_available',
      countQuality: 'permission_limited',
    });
    expect(deals.findings![0]!.code).toBe('access.scope_missing');
  });
});

describe('Freshsales’ hourly cap', () => {
  it('hands a slow-down to the engine to wait out, longer each time in a row, and starts again after one goes through', async () => {
    let limited = true;
    const inner = account();
    serve((url) => (limited ? new Response('{}', { status: 429 }) : inner(url)));
    const a = adapter();
    const first = await a
      .list(connection, scope, 'users', { cursor: null })
      .catch((e: unknown) => e);
    expect(isSourceRateLimit(first)).toBe(true);
    expect((first as { retryAfterMs: number }).retryAfterMs).toBe(60_000);
    const second = await a
      .list(connection, scope, 'users', { cursor: null })
      .catch((e: unknown) => e);
    expect((second as { retryAfterMs: number }).retryAfterMs).toBe(120_000);

    limited = false;
    await a.list(connection, scope, 'users', { cursor: null });
    limited = true;
    const again = await a
      .list(connection, scope, 'users', { cursor: null })
      .catch((e: unknown) => e);
    expect((again as { retryAfterMs: number }).retryAfterMs).toBe(60_000);
  });

  it('waits out a short wait in place, and passes on a long one as Freshsales said it', async () => {
    let tries = 0;
    const inner = account();
    serve((url) =>
      tries++ === 0
        ? new Response('{}', { status: 429, headers: { 'retry-after': '1' } })
        : inner(url),
    );
    const page = await adapter().list(connection, scope, 'users', { cursor: null });
    expect(page.records).toHaveLength(1);

    serve(() => new Response('{}', { status: 429, headers: { 'retry-after': '1800' } }));
    const e = await adapter()
      .list(connection, scope, 'users', { cursor: null })
      .catch((x: unknown) => x);
    expect((e as { retryAfterMs: number }).retryAfterMs).toBe(1_800_000);
  });
});
