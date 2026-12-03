/**
 * Reading Copper, against a stand-in that answers the way Copper's Developer API says it does.
 *
 * No database: the adapter is the only thing under test, and `fetch` is the stand-in. What matters most is
 * what the GoHighLevel adapter taught: paging is where an importer goes wrong quietly, so the walks are held
 * here page by page — people then leads, oldest first, and past Copper's 100,000-record ceiling — along with
 * the credential (an API key that only works with its user's email) and what each record becomes.
 */
import {
  parseCanonical,
  type CanonicalEnvelope,
  type MappingContext,
  type SourceConnection,
  type SourceRecord,
  type SourceScope,
} from '@hfos/core/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  closeDay,
  countryCode,
  createCopperAdapter,
  dayIn,
  packCopperKey,
  readFieldValues,
} from '../src/migrations/adapters/copper';

const adapter = createCopperAdapter({ minGapMs: 0 });

const connection: SourceConnection = {
  id: 'conn_1',
  system: 'copper',
  installKind: 'location',
  authKind: 'private_token',
  externalAccountId: '7001',
  scopes: [],
  accessToken: packCopperKey({ email: 'owner@example.com', apiKey: 'key-not-real' }),
  refreshToken: null,
  expiresAt: null,
};
const scope: SourceScope = {
  externalScopeId: '7001',
  name: 'Acme Roofing',
  timezone: 'America/Chicago',
};

const context = (fields: [string, { key: string; type: string }][] = []): MappingContext => ({
  locationId: '7001',
  installationId: '00000000-0000-4000-8000-000000000001',
  adapterVersion: '1.0.0',
  timezone: 'America/Chicago',
  defaultCountry: 'US',
  customFields: new Map(fields),
});

type Call = {
  path: string;
  method: string;
  body: Record<string, unknown> | null;
  headers: Headers;
};

/** Every request the adapter made, and one answer for each: a body, or `[body, total]` to send X-PW-TOTAL. */
function serve(answer: (call: Call) => unknown): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      const call: Call = {
        path: url.pathname.replace('/developer_api/v1', ''),
        method: init?.method ?? 'GET',
        body: init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null,
        headers: new Headers(init?.headers),
      };
      calls.push(call);
      const out = answer(call);
      if (out instanceof Response) return out;
      const [body, total] =
        Array.isArray(out) && out.length === 2 && typeof out[1] === 'number'
          ? (out as [unknown, number])
          : [out, null];
      return new Response(JSON.stringify(body ?? []), {
        status: 200,
        headers: {
          'content-type': 'application/json',
          ...(total === null ? {} : { 'x-pw-total': String(total) }),
        },
      });
    }),
  );
  return calls;
}

/** The lookups every walk reads once: field shapes, customer sources, loss reasons, contact types, activity kinds. */
const LOOKUPS: Record<string, unknown> = {
  '/custom_field_definitions': [
    {
      id: 11,
      name: 'Roof type',
      data_type: 'Dropdown',
      available_on: ['person', 'lead', 'company'],
      options: [
        { id: 101, name: 'Shingle', rank: 1 },
        { id: 102, name: 'Metal', rank: 2 },
      ],
    },
    { id: 12, name: 'Inspected on', data_type: 'Date', available_on: ['person'] },
    { id: 13, name: 'Related job', data_type: 'Connect', available_on: ['person'] },
    { id: 14, name: 'Project code', data_type: 'String', available_on: ['project'] },
  ],
  '/customer_sources': [{ id: 31, name: 'Referral' }],
  '/loss_reasons': [{ id: 41, name: 'Price' }],
  '/contact_types': [
    { id: 51, name: 'Current Customer' },
    { id: 52, name: 'Uncategorized' },
  ],
  '/activity_types': {
    user: [
      { id: 0, category: 'user', name: 'Note' },
      { id: 190711, category: 'user', name: 'Phone Call' },
    ],
    system: [{ id: 1, category: 'system', name: 'Property Changed' }],
  },
};

const person = (i: number, extra: Record<string, unknown> = {}) => ({
  id: i,
  name: `Person ${i}`,
  first_name: 'Person',
  last_name: String(i),
  emails: [{ email: `p${i}@example.com`, category: 'work' }],
  phone_numbers: [{ number: '(312) 555-0100', category: 'mobile' }],
  date_created: 1_600_000_000 + i,
  date_modified: 1_600_000_000 + i,
  ...extra,
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('connecting with an API key', () => {
  it('sends the key, the app name and the email on every request, and keeps the pair sealed as one', async () => {
    const calls = serve((c) =>
      c.path === '/account'
        ? { id: 7001, name: 'Acme Roofing', primary_timezone: 'America/Chicago' }
        : [],
    );
    const made = await adapter.connectWithToken!({
      token: '  abc123  ',
      accountId: 'Owner@Example.com ',
    });
    expect(calls[0]!.path).toBe('/account');
    expect(calls[0]!.headers.get('x-pw-accesstoken')).toBe('abc123');
    expect(calls[0]!.headers.get('x-pw-application')).toBe('developer_api');
    expect(calls[0]!.headers.get('x-pw-useremail')).toBe('Owner@Example.com');
    expect(made.externalAccountId).toBe('7001');
    expect(made.displayName).toBe('Acme Roofing');
    expect(made.authKind).toBe('private_token');
    expect(JSON.parse(made.accessToken)).toEqual({ email: 'Owner@Example.com', apiKey: 'abc123' });
  });

  it('names both likely mistakes when Copper refuses the pair', async () => {
    serve(() => new Response('{"message":"Unauthorized"}', { status: 401 }));
    await expect(
      adapter.connectWithToken!({ token: 'abc123', accountId: 'owner@example.com' }),
    ).rejects.toThrow(/didn’t accept that API key for owner@example\.com/);
  });

  it('asks for the email before trying anything, because Copper needs it with every key', async () => {
    const calls = serve(() => []);
    await expect(adapter.connectWithToken!({ token: 'abc123', accountId: '7001' })).rejects.toThrow(
      /email address you sign in to Copper with/,
    );
    expect(calls).toHaveLength(0);
  });

  it('finds the one business an account is, with its time zone', async () => {
    serve(() => ({ id: 7001, name: 'Acme Roofing', primary_timezone: 'America/Denver' }));
    expect(await adapter.discoverScopes(connection)).toEqual([
      { externalScopeId: '7001', name: 'Acme Roofing', timezone: 'America/Denver' },
    ]);
  });
});

describe('walking people and leads', () => {
  it('reads people oldest first, two hundred a page, then the leads Copper has not converted', async () => {
    const calls = serve((c) => {
      if (c.path in LOOKUPS) return LOOKUPS[c.path];
      if (c.path === '/people/search') {
        const page = Number(c.body!['page_number']);
        return page === 1 ? Array.from({ length: 200 }, (_, k) => person(k)) : [person(200)];
      }
      if (c.path === '/leads/search') return [{ id: 900, name: 'Lead One', status: 'New' }];
      return [];
    });
    const seen: SourceRecord[] = [];
    let cursor: Record<string, unknown> | null = null;
    for (let turn = 0; turn < 10; turn++) {
      const page = await adapter.list(connection, scope, 'contacts', { cursor });
      seen.push(...page.records);
      cursor = page.cursor;
      if (page.done) break;
    }
    expect(seen.filter((r) => r.objectType === 'person')).toHaveLength(201);
    expect(seen.filter((r) => r.objectType === 'lead').map((r) => r.objectId)).toEqual(['900']);
    const searches = calls.filter((c) => c.path === '/people/search');
    expect(searches.map((c) => c.body!['page_number'])).toEqual([1, 2]);
    expect(searches[0]!.body).toMatchObject({
      page_size: 200,
      sort_by: 'date_created',
      sort_direction: 'asc',
    });
    // Converted leads stay out: the person and the deal they became come across on their own.
    expect(calls.find((c) => c.path === '/leads/search')!.body).not.toHaveProperty(
      'include_converted_leads',
    );
    // The lookups are read once for the whole walk, not once a page.
    expect(calls.filter((c) => c.path === '/custom_field_definitions')).toHaveLength(1);
  });

  it('starts again from the last creation time at Copper’s 100,000-record ceiling, rather than stopping', async () => {
    const calls = serve((c) => {
      if (c.path in LOOKUPS) return LOOKUPS[c.path];
      if (c.path === '/people/search')
        return c.body!['minimum_created_date']
          ? [person(100_001)]
          : Array.from({ length: 200 }, (_, k) => person(99_800 + k));
      return [];
    });
    const last = await adapter.list(connection, scope, 'contacts', {
      cursor: { phase: 0, inner: { page: 500 } },
    });
    expect(last.done).toBe(false);
    expect(last.cursor).toMatchObject({ phase: 0, inner: { page: 1, after: 1_600_099_999 } });
    const next = await adapter.list(connection, scope, 'contacts', { cursor: last.cursor });
    expect(next.records.map((r) => r.objectId)).toEqual(['100001']);
    expect(calls.filter((c) => c.path === '/people/search').at(-1)!.body).toMatchObject({
      page_number: 1,
      minimum_created_date: 1_600_099_999,
    });
  });

  it('stops rather than count the same page twice', async () => {
    serve((c) => {
      if (c.path in LOOKUPS) return LOOKUPS[c.path];
      return Array.from({ length: 200 }, (_, k) => person(k));
    });
    const first = await adapter.list(connection, scope, 'contacts', { cursor: null });
    await expect(
      adapter.list(connection, scope, 'contacts', { cursor: first.cursor }),
    ).rejects.toThrow(/same page twice/);
  });
});

describe('what each record becomes', () => {
  /** One record read through the adapter, so its custom values are read the way a real walk reads them. */
  async function readOne(path: string, row: Record<string, unknown>, category: string) {
    serve((c) => {
      if (c.path in LOOKUPS) return LOOKUPS[c.path];
      if (c.path === path) return [row];
      return [];
    });
    let cursor: Record<string, unknown> | null = null;
    for (let turn = 0; turn < 10; turn++) {
      const page = await adapter.list(connection, scope, category, { cursor });
      if (page.records.length) return page.records[0]!;
      cursor = page.cursor;
      if (page.done) break;
    }
    throw new Error('nothing read');
  }

  const valid = (envelopes: readonly CanonicalEnvelope[]) => {
    for (const e of envelopes) expect(parseCanonical(e).issues).toEqual([]);
    return envelopes;
  };

  it('a person keeps every number and address, their company, owner, type and custom values', async () => {
    const rec = await readOne(
      '/people/search',
      person(5, {
        emails: [
          { email: 'ana@acme.test', category: 'work' },
          { email: 'ana@home.test', category: 'personal' },
        ],
        address: {
          street: '1 Main St',
          city: 'Austin',
          state: 'TX',
          postal_code: '78701',
          country: 'United States',
        },
        company_id: 77,
        company_name: 'Acme',
        assignee_id: 3,
        contact_type_id: 51,
        tags: ['vip'],
        custom_fields: [
          { custom_field_definition_id: 11, value: 102 },
          { custom_field_definition_id: 12, value: 1_515_744_000 },
          { custom_field_definition_id: 13, value: [5] },
        ],
      }),
      'contacts',
    );
    const [env] = valid(
      adapter.normalize(
        rec,
        context([
          ['11:contact', { key: 'Roof type', type: 'Dropdown' }],
          ['12:contact', { key: 'Inspected on', type: 'Date' }],
        ]),
      ),
    );
    expect(env!.canonicalType).toBe('contact');
    expect(env!.data).toMatchObject({
      firstName: 'Person',
      lastName: '5',
      email: 'ana@acme.test',
      phone: '(312) 555-0100',
      companyName: 'Acme',
      address: { line1: '1 Main St', city: 'Austin', country: 'US' },
      tags: ['vip', 'Current Customer'],
      // The dropdown's option id is its name; the date is the day it was in the business's own time zone.
      customFields: { 'Roof type': 'Metal', 'Inspected on': '2018-01-12' },
    });
    expect((env!.data['endpoints'] as unknown[]).length).toBe(3);
    expect(env!.relationships).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ role: 'owner', objectType: 'user', objectId: '3' }),
        expect.objectContaining({ role: 'company', objectType: 'company', objectId: '77' }),
      ]),
    );
  });

  it('custom info is left out, and said once, when Custom fields wasn’t ticked', async () => {
    const rec = await readOne(
      '/people/search',
      person(6, { custom_fields: [{ custom_field_definition_id: 11, value: 101 }] }),
      'contacts',
    );
    const [env] = valid(adapter.normalize(rec, context()));
    expect(env!.data['customFields']).toEqual({});
    expect(env!.warnings.map((w) => w.code)).toEqual(['mapping.unknown_custom_field']);
  });

  it('a lead is a customer tagged with its status, and its source', async () => {
    const rec = await readOne(
      '/leads/search',
      {
        id: 900,
        name: 'Lou Lead',
        first_name: 'Lou',
        last_name: 'Lead',
        email: { email: 'lou@example.com', category: 'work' },
        status: 'Unqualified',
        customer_source_id: 31,
        tags: [],
        date_created: 1_600_000_000,
      },
      'contacts',
    );
    expect(rec.objectType).toBe('lead');
    const [env] = valid(adapter.normalize(rec, context()));
    expect(env!.data).toMatchObject({
      email: 'lou@example.com',
      source: 'Referral',
      tags: ['Lead: Unqualified'],
    });
  });

  it('an opportunity is a lead in its pipeline and stage, worth whole cents, closed on its close date', async () => {
    const rec = await readOne(
      '/opportunities/search',
      {
        id: 300,
        name: 'New roof',
        status: 'Lost',
        monetary_value: 12_500.5,
        monetary_unit: 'USD',
        pipeline_id: 61,
        pipeline_stage_id: 62,
        primary_contact_id: 5,
        company_id: 77,
        assignee_id: 3,
        close_date: '1/16/2017',
        loss_reason_id: 41,
        customer_source_id: 31,
        custom_fields: [{ custom_field_definition_id: 11, value: 101 }],
        date_created: 1_480_000_000,
        date_modified: 1_490_000_000,
      },
      'opportunities',
    );
    const [env] = valid(
      adapter.normalize(rec, context([['11:lead', { key: 'Roof type', type: 'Dropdown' }]])),
    );
    expect(env!.canonicalType).toBe('lead');
    expect(env!.data).toMatchObject({
      title: 'New roof',
      valueCents: 1_250_050,
      status: 'lost',
      sourceStageId: '62',
      expectedCloseOn: '2017-01-16',
      closedAt: '2017-01-16T12:00:00.000Z',
      lostReason: 'Price',
      source: 'Referral',
      customFields: { 'Roof type': 'Shingle' },
    });
    expect(env!.relationships.map((r) => `${r.role}:${r.objectType}:${r.objectId}`)).toEqual([
      'pipeline:pipeline:61',
      'contact:person:5',
      'company:company:77',
      'owner:user:3',
    ]);
  });

  it('a pipeline keeps its stages in order, every one of them open', async () => {
    serve((c) =>
      c.path === '/pipelines'
        ? [
            {
              id: 61,
              name: 'Sales',
              type: 'opportunity',
              stages: [
                { id: 62, name: 'Quoted' },
                { id: 63, name: 'Closed Won' },
              ],
            },
            { id: 64, name: 'Installs', type: 'project', stages: [] },
          ]
        : [],
    );
    const page = await adapter.list(connection, scope, 'pipelines', { cursor: null });
    expect(page.records.map((r) => r.objectId)).toEqual(['61']);
    const [env] = valid(adapter.normalize(page.records[0]!, context()));
    expect(env!.data['stages']).toEqual([
      { name: 'Quoted', kind: 'open', position: 0, sourceId: '62' },
      { name: 'Closed Won', kind: 'open', position: 1, sourceId: '63' },
    ]);
  });

  it('a custom field lands once on each kind of record it is for, and Connect and project fields stay behind', async () => {
    serve((c) => LOOKUPS[c.path] ?? []);
    const page = await adapter.list(connection, scope, 'custom_fields', { cursor: null });
    expect(page.records.map((r) => r.objectId)).toEqual(['11:contact', '11:company', '12:contact']);
    const envs = valid(page.records.flatMap((r) => adapter.normalize(r, context())));
    expect(envs.map((e) => [e.data['appliesTo'], e.data['type']])).toEqual([
      ['contact', 'choice'],
      ['company', 'choice'],
      ['contact', 'date'],
    ]);
    expect(envs[0]!.data['options']).toEqual(['Shingle', 'Metal']);
    // What the engine's mapping context reads back: the key a value is filed under.
    expect(page.records[0]!.payload['fieldKey']).toBe('Roof type');
  });
});

describe('tasks, logged activities and Details', () => {
  it('ties each to its person, company or deal, follows a converted lead, and leaves the unlinked behind', async () => {
    const calls = serve((c) => {
      if (c.path in LOOKUPS) return LOOKUPS[c.path];
      if (c.path === '/tasks/search')
        return [
          {
            id: 1,
            name: 'Call back',
            related_resource: { id: 300, type: 'opportunity' },
            status: 'Open',
            due_date: 1_700_000_000,
            assignee_id: 3,
            date_created: 1_690_000_000,
          },
          {
            id: 2,
            name: 'Buy stamps',
            related_resource: { id: null, type: null },
            status: 'Open',
            date_created: 1_690_000_001,
          },
          {
            id: 3,
            name: 'Kickoff',
            related_resource: { id: 8, type: 'project' },
            status: 'Completed',
            completed_date: 1_695_000_000,
            date_created: 1_690_000_002,
          },
        ];
      if (c.path === '/opportunities/search')
        return [{ id: 300, primary_contact_id: 5, company_id: 77 }];
      if (c.path === '/activities/search')
        return [
          {
            id: 20,
            parent: { id: 900, type: 'lead' },
            type: { id: 190711, category: 'user' },
            details: 'Left a voicemail',
            user_id: 3,
            activity_date: 1_691_000_000,
          },
          {
            id: 21,
            parent: { id: 5, type: 'person' },
            type: { id: 0, category: 'user' },
            details: '',
            activity_date: 1_691_000_001,
          },
        ];
      if (c.path === '/leads/search' && c.body!['ids'])
        return [{ id: 900, converted_contact_id: 6 }];
      if (c.path === '/companies/search')
        return [{ id: 77, name: 'Acme', details: 'Owns 3 buildings', date_created: 1_500_000_000 }];
      return [];
    });
    const records: SourceRecord[] = [];
    let cursor: Record<string, unknown> | null = null;
    for (let turn = 0; turn < 20; turn++) {
      const page = await adapter.list(connection, scope, 'tasks', { cursor });
      records.push(...page.records);
      cursor = page.cursor;
      if (page.done) break;
    }
    expect(cursor).toBeNull();
    // One search for the deals on the page, not one request a task.
    expect(calls.filter((c) => c.path === '/opportunities/search' && c.body!['ids'])).toHaveLength(
      1,
    );
    // Only the kinds people log by hand: notes, calls, meetings. Not Copper's own history lines.
    expect(calls.find((c) => c.path === '/activities/search')!.body!['activity_types']).toEqual([
      { id: 0, category: 'user' },
      { id: 190711, category: 'user' },
    ]);

    const envs = records.flatMap((r) => adapter.normalize(r, context()));
    for (const e of envs) expect(parseCanonical(e).issues).toEqual([]);
    const byId = new Map(envs.map((e) => [`${e.source.objectType}:${e.source.objectId}`, e]));

    const task = byId.get('task:1')!;
    expect(task.canonicalType).toBe('task');
    expect(task.relationships.map((r) => `${r.role}:${r.objectType}:${r.objectId}`)).toEqual([
      'contact:person:5',
      'company:company:77',
      'lead:opportunity:300',
      'owner:user:3',
    ]);
    expect(byId.has('task:2')).toBe(false);
    expect(byId.has('task:3')).toBe(false);

    const call = byId.get('activity:20')!;
    expect(call.data['body']).toBe('Phone Call: Left a voicemail');
    expect(call.relationships[0]).toMatchObject({
      role: 'contact',
      objectType: 'person',
      objectId: '6',
    });
    // An empty note says nothing worth a line on the timeline.
    expect(byId.has('activity:21')).toBe(false);

    const details = byId.get('details:company:77')!;
    expect(details.data['body']).toBe('Details from Copper:\nOwns 3 buildings');
    expect(details.relationships).toEqual([
      expect.objectContaining({ role: 'company', objectType: 'company', objectId: '77' }),
    ]);
  });
});

describe('the scan', () => {
  it('counts each category from Copper’s own totals, and says what stays behind', async () => {
    serve((c) => {
      if (c.path in LOOKUPS) return LOOKUPS[c.path];
      if (c.path === '/users/search')
        return [{ id: 3, name: 'Sam Seller', email: 'sam@acme.test' }];
      if (c.path === '/tags')
        return [
          { name: 'vip', count: 4 },
          { name: 'VIP', count: 1 },
        ];
      if (c.path === '/pipelines')
        return [{ id: 61, name: 'Sales', type: 'opportunity', stages: [] }];
      if (c.path === '/companies/search') return [[], 40];
      if (c.path === '/people/search') return [[], 1_200];
      if (c.path === '/leads/search') return [[], 300];
      if (c.path === '/opportunities/search') return [[], 90];
      if (c.path === '/tasks/search') return [[], 15];
      if (c.path === '/activities/search') return [[], 700];
      return [];
    });
    const out = [];
    for await (const r of adapter.scan(connection, scope)) out.push(r);
    const counts = Object.fromEntries(out.map((r) => [r.category, r.count]));
    expect(counts).toEqual({
      users: 1,
      custom_fields: 3,
      tags: 1,
      companies: 40,
      contacts: 1_500,
      pipelines: 1,
      opportunities: 90,
      tasks: 715,
    });
    expect(out.find((r) => r.category === 'tasks')!.findings!.map((f) => f.code)).toEqual([
      'copper.activities_left_behind',
    ]);
  });

  it('says plainly when Copper refuses a category, rather than counting it as empty', async () => {
    serve((c) => {
      if (c.path in LOOKUPS) return LOOKUPS[c.path];
      if (c.path === '/opportunities/search') return new Response('{}', { status: 403 });
      return [[], 0];
    });
    const out = [];
    for await (const r of adapter.scan(connection, scope)) out.push(r);
    const opps = out.find((r) => r.category === 'opportunities')!;
    expect(opps).toMatchObject({ countQuality: 'permission_limited', capability: 'not_available' });
    expect(opps.findings![0]!.code).toBe('access.scope_missing');
  });
});

describe('Copper’s rate limit', () => {
  it('hands a long wait back to the engine instead of holding the loop', async () => {
    const calls = serve(
      () => new Response('{}', { status: 429, headers: { 'retry-after': '60' } }),
    );
    await expect(adapter.list(connection, scope, 'users', { cursor: null })).rejects.toMatchObject({
      name: 'SourceRateLimitError',
      retryAfterMs: 60_000,
    });
    expect(calls).toHaveLength(1);
  });
});

describe('small readers', () => {
  it('reads Copper’s close date, countries and custom values the way they are written', () => {
    expect(closeDay('1/6/2017')).toBe('2017-01-06');
    expect(closeDay('2017-01-06')).toBe('2017-01-06');
    expect(closeDay('soon')).toBeNull();
    expect(countryCode('United States')).toBe('US');
    expect(countryCode('ca')).toBe('CA');
    expect(countryCode('Narnia')).toBeNull();
    // Midnight in Chicago is still the same day there, not the next one in UTC.
    expect(dayIn('America/Chicago', new Date('2018-01-12T06:00:00Z'))).toBe('2018-01-12');
    const defs = new Map([
      [
        '1',
        {
          id: '1',
          name: 'Tags',
          dataType: 'MultiSelect',
          availableOn: ['person'],
          options: new Map([
            ['7', 'Red'],
            ['8', 'Blue'],
          ]),
        },
      ],
      [
        '2',
        {
          id: '2',
          name: 'Paid',
          dataType: 'Checkbox',
          availableOn: ['person'],
          options: new Map(),
        },
      ],
      [
        '3',
        {
          id: '3',
          name: 'Budget',
          dataType: 'Currency',
          availableOn: ['person'],
          options: new Map(),
        },
      ],
    ]);
    expect(
      readFieldValues(
        [
          { custom_field_definition_id: 1, value: [8, 7] },
          { custom_field_definition_id: 2, value: false },
          { custom_field_definition_id: 3, value: 1500.25 },
          { custom_field_definition_id: 9, value: 'no such field' },
        ],
        defs,
        'UTC',
      ),
    ).toEqual({ '1': ['Blue', 'Red'], '2': false, '3': 1500.25 });
  });
});
