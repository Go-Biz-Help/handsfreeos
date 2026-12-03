/**
 * Reading Pipedrive, against a stand-in that answers the way Pipedrive's v1 and v2 APIs do.
 *
 * No database: the adapter is the only thing under test, and `fetch` is the stand-in. What matters most is
 * covered here: the token goes in a header and never in the address, both kinds of paging carry on to the end
 * and stop on a repeated page, every task, note, deal and file keeps each record it hangs off (its person, deal,
 * lead or organization) without a customer made up for it, and what comes out is the canonical shape the
 * importers read.
 */
import {
  isSourceRateLimit,
  parseCanonical,
  type SourceConnection,
  type SourceScope,
} from '@hfos/core/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  asDate,
  countryCode,
  createPipedriveAdapter,
  isMeeting,
  LEADS_INBOX_PIPELINE,
  LEADS_INBOX_STAGE,
  MEETINGS_CALENDAR,
  plainValue,
  zonedIso,
} from '../src/migrations/adapters/pipedrive';

const TOKEN = 'test-token';
const connection: SourceConnection = {
  id: 'conn_1',
  system: 'pipedrive',
  installKind: 'location',
  authKind: 'private_token',
  externalAccountId: '777',
  displayName: 'Acme Roofing',
  scopes: [],
  accessToken: TOKEN,
  refreshToken: null,
  expiresAt: null,
};
const scope: SourceScope = { externalScopeId: '777', name: 'Acme Roofing' };
const context = {
  locationId: '777',
  installationId: '00000000-0000-4000-8000-000000000001',
  adapterVersion: '1.0.0',
  timezone: 'America/Chicago',
  defaultCountry: 'US',
  customFields: new Map<string, { key: string; type: string }>(),
};

type Answer = unknown | Response;

/** Every request the adapter made, and one answer for each. */
function serve(answer: (url: URL, headers: Headers) => Answer): { url: URL; headers: Headers }[] {
  const calls: { url: URL; headers: Headers }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      const headers = new Headers(init?.headers);
      calls.push({ url, headers });
      const body = answer(url, headers);
      if (body instanceof Response) return body;
      if (body === undefined) return new Response('{"success":false}', { status: 404 });
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }),
  );
  return calls;
}

const v2 = (data: unknown[], next: string | null = null) => ({
  success: true,
  data,
  additional_data: { next_cursor: next },
});
const v1 = (data: unknown[], more = false, nextStart?: number) => ({
  success: true,
  data,
  additional_data: { pagination: { more_items_in_collection: more, next_start: nextStart } },
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('connecting with an API token', () => {
  it('proves the token with /users/me, in a header, and takes the company it reaches', async () => {
    const calls = serve((url) =>
      url.pathname === '/v1/users/me'
        ? { success: true, data: { id: 1, company_id: 777, company_name: 'Acme Roofing' } }
        : undefined,
    );
    const adapter = createPipedriveAdapter();
    const made = await adapter.connectWithToken!({ token: ` ${TOKEN} `, accountId: '' });
    expect(made).toMatchObject({
      system: 'pipedrive',
      installKind: 'location',
      authKind: 'private_token',
      externalAccountId: '777',
      displayName: 'Acme Roofing',
      accessToken: TOKEN,
      scopes: [],
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.headers.get('x-api-token')).toBe(TOKEN);
    // Never in the address, where it would land in a log.
    expect(calls[0]!.url.toString()).not.toContain(TOKEN);
  });

  it('says plainly where to copy the token again when Pipedrive refuses it', async () => {
    serve(() => new Response('{"success":false,"error":"unauthorized"}', { status: 401 }));
    const adapter = createPipedriveAdapter();
    await expect(adapter.connectWithToken!({ token: TOKEN, accountId: '' })).rejects.toThrow(
      /Settings → Personal preferences → API/,
    );
  });

  it('refuses something that is plainly not one token before asking Pipedrive', async () => {
    const calls = serve(() => undefined);
    const adapter = createPipedriveAdapter();
    await expect(adapter.connectWithToken!({ token: 'abc def', accountId: '' })).rejects.toThrow(
      /more than one value/,
    );
    expect(calls).toHaveLength(0);
  });
});

describe('paging', () => {
  it('walks v2 people by cursor to the end, with their labels by name', async () => {
    const calls = serve((url) => {
      if (url.pathname === '/api/v2/personFields')
        return v2([
          {
            field_code: 'label_ids',
            field_name: 'Labels',
            field_type: 'set',
            is_custom_field: false,
            options: [
              { id: 5, label: 'Hot lead' },
              { id: 6, label: 'VIP' },
            ],
          },
        ]);
      if (url.pathname === '/api/v2/persons') {
        const cursor = url.searchParams.get('cursor');
        return cursor === 'p2'
          ? v2([{ id: 3, name: 'Cara Diaz', label_ids: [] }])
          : v2(
              [
                { id: 1, name: 'Ann Bell', label_ids: [5, 6] },
                { id: 2, name: 'Bob Ruiz', label_ids: [6] },
              ],
              'p2',
            );
      }
      return undefined;
    });
    const adapter = createPipedriveAdapter();
    const first = await adapter.list(connection, scope, 'contacts', { cursor: null });
    expect(first.records.map((r) => r.objectId)).toEqual(['1', '2']);
    expect(first.records[0]!.payload['__labels']).toEqual(['Hot lead', 'VIP']);
    expect(first.done).toBe(false);
    const second = await adapter.list(connection, scope, 'contacts', { cursor: first.cursor });
    expect(second.records.map((r) => r.objectId)).toEqual(['3']);
    expect(second.done).toBe(true);
    const asked = calls.filter((c) => c.url.pathname === '/api/v2/persons');
    expect(asked[0]!.url.searchParams.get('limit')).toBe('500');
    expect(asked[1]!.url.searchParams.get('cursor')).toBe('p2');
  });

  it('reads people without email marketing status on an account without Campaigns', async () => {
    serve((url) => {
      if (url.pathname === '/api/v2/personFields') return v2([]);
      if (url.pathname === '/api/v2/persons')
        return url.searchParams.get('include_fields')
          ? new Response('{"success":false,"error":"marketing_status not available"}', {
              status: 400,
            })
          : v2([{ id: 1, name: 'Ann Bell' }]);
      return undefined;
    });
    const adapter = createPipedriveAdapter();
    const got = await adapter.list(connection, scope, 'contacts', { cursor: null });
    expect(got.records).toHaveLength(1);
  });

  it('stops on a page Pipedrive hands back twice rather than reading it forever', async () => {
    serve((url) => {
      if (url.pathname === '/api/v2/personFields') return v2([]);
      if (url.pathname === '/api/v2/persons') return v2([{ id: 1, name: 'Ann' }], 'same');
      return undefined;
    });
    const adapter = createPipedriveAdapter();
    await expect(
      adapter.list(connection, scope, 'contacts', { cursor: { cursor: 'same' } }),
    ).rejects.toThrow(/same page/);
  });

  it('waits out a 429 and asks again', async () => {
    let tries = 0;
    serve((url) => {
      if (url.pathname === '/api/v2/products') {
        tries += 1;
        return tries === 1
          ? new Response('{"success":false}', { status: 429, headers: { 'retry-after': '0.01' } })
          : v2([{ id: 9, name: 'Roof inspection', prices: [{ price: 149.5, currency: 'USD' }] }]);
      }
      return undefined;
    });
    const adapter = createPipedriveAdapter();
    const got = await adapter.list(connection, scope, 'products', { cursor: null });
    expect(tries).toBe(2);
    expect(got.records).toHaveLength(1);
  });

  it('hands a long wait back to the engine rather than holding the loop', async () => {
    const calls = serve(
      () => new Response('{"success":false}', { status: 429, headers: { 'retry-after': '120' } }),
    );
    const adapter = createPipedriveAdapter();
    const err = await adapter
      .list(connection, scope, 'products', { cursor: null })
      .catch((e: unknown) => e);
    expect(isSourceRateLimit(err)).toBe(true);
    expect((err as { retryAfterMs: number }).retryAfterMs).toBe(120_000);
    expect(calls).toHaveLength(1);
  });

  it('says plainly when the company’s day of API is spent, and waits for the next day', async () => {
    const calls = serve(
      () =>
        new Response('{"success":false}', {
          status: 429,
          headers: { 'x-daily-ratelimit-token-remaining': '0', 'x-ratelimit-reset': '1' },
        }),
    );
    const adapter = createPipedriveAdapter();
    const err = await adapter
      .list(connection, scope, 'products', { cursor: null })
      .catch((e: unknown) => e);
    expect(isSourceRateLimit(err)).toBe(true);
    expect((err as Error).message).toMatch(/today’s share/);
    expect((err as { retryAfterMs: number }).retryAfterMs).toBeGreaterThan(0);
    expect(calls).toHaveLength(1);
  });
});

describe('deals and the Leads Inbox', () => {
  it('walks deals, archived deals, leads and archived leads in turn, never guessing a customer', async () => {
    const calls = serve((url) => {
      switch (url.pathname) {
        case '/api/v2/deals':
          return v2([
            {
              id: 10,
              title: 'New roof',
              person_id: 1,
              pipeline_id: 1,
              stage_id: 2,
              status: 'open',
              value: 12000,
            },
            // Nobody on it, only an organization: it belongs to that company.
            {
              id: 11,
              title: 'Gutters',
              person_id: null,
              org_id: 50,
              pipeline_id: 1,
              stage_id: 3,
              status: 'won',
              value: 800.25,
              won_time: '2025-03-01T10:00:00Z',
            },
          ]);
        case '/api/v2/deals/archived':
          return v2([
            {
              id: 12,
              title: 'Old job',
              person_id: 2,
              pipeline_id: 1,
              stage_id: 2,
              status: 'lost',
              lost_reason: 'Price',
            },
          ]);
        case '/v1/leads':
          return v1([
            {
              id: 'aaaa-bbbb',
              title: 'Website lead',
              person_id: 3,
              value: { amount: 500, currency: 'USD' },
              is_archived: false,
            },
          ]);
        case '/v1/leads/archived':
          return v1([{ id: 'cccc-dddd', title: 'Cold lead', person_id: 4, is_archived: true }]);
        default:
          return undefined;
      }
    });
    const adapter = createPipedriveAdapter();
    const seen: { type: string; id: string; person: unknown; org: unknown }[] = [];
    let cursor: Record<string, unknown> | null = null;
    for (let i = 0; i < 10; i++) {
      const got = await adapter.list(connection, scope, 'opportunities', { cursor });
      seen.push(
        ...got.records.map((r) => ({
          type: r.objectType,
          id: r.objectId,
          person: r.payload['person_id'] ?? null,
          org: r.payload['org_id'] ?? null,
        })),
      );
      if (got.done) break;
      cursor = got.cursor;
    }
    expect(seen).toEqual([
      { type: 'deal', id: '10', person: 1, org: null },
      { type: 'deal', id: '11', person: null, org: 50 },
      { type: 'deal', id: '12', person: 2, org: null },
      { type: 'lead', id: 'aaaa-bbbb', person: 3, org: null },
      { type: 'lead', id: 'cccc-dddd', person: 4, org: null },
    ]);
    // Nobody was looked up: a deal carries its own person and organization.
    expect(calls.filter((c) => c.url.pathname === '/api/v2/persons')).toHaveLength(0);
  });

  it('maps a won deal into its stage with its value in cents, and an inbox lead onto the Leads Inbox board', () => {
    const adapter = createPipedriveAdapter();
    const [deal] = adapter.normalize(
      {
        objectType: 'deal',
        objectId: '11',
        sourceCreatedAt: new Date('2025-01-01T00:00:00Z'),
        payload: {
          id: 11,
          title: 'Gutters',
          org_id: 50,
          pipeline_id: 1,
          stage_id: 3,
          status: 'won',
          value: 800.25,
          won_time: '2025-03-01T10:00:00Z',
          owner_id: 99,
          origin: 'WebForms',
        },
      },
      context,
    );
    expect(parseCanonical(deal!).ok).toBe(true);
    expect(deal!.data).toMatchObject({
      title: 'Gutters',
      valueCents: 80025,
      status: 'won',
      sourceStageId: '3',
      closedAt: '2025-03-01T10:00:00.000Z',
      source: 'Web Forms',
    });
    // On a company with nobody named: the company, and no customer made up for it.
    expect(deal!.relationships.some((r) => r.role === 'contact')).toBe(false);
    expect(deal!.relationships).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ role: 'company', objectType: 'organization', objectId: '50' }),
        expect.objectContaining({ role: 'pipeline', objectId: '1', required: true }),
        expect.objectContaining({ role: 'owner', objectType: 'user', objectId: '99' }),
      ]),
    );

    const [lead] = adapter.normalize(
      {
        objectType: 'lead',
        objectId: 'cccc-dddd',
        payload: {
          id: 'cccc-dddd',
          title: 'Cold lead',
          person_id: 4,
          organization_id: 51,
          is_archived: true,
        },
      },
      context,
    );
    expect(parseCanonical(lead!).ok).toBe(true);
    expect(lead!.data).toMatchObject({ status: 'abandoned', sourceStageId: LEADS_INBOX_STAGE });
    expect(lead!.relationships).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ role: 'contact', objectType: 'person', objectId: '4' }),
        expect.objectContaining({ role: 'company', objectType: 'organization', objectId: '51' }),
        expect.objectContaining({ role: 'pipeline', objectId: LEADS_INBOX_PIPELINE }),
      ]),
    );
  });

  it('brings pipelines with their stages in order, and a Leads Inbox board when there are leads', async () => {
    serve((url) => {
      switch (url.pathname) {
        case '/api/v2/pipelines':
          return v2([{ id: 1, name: 'Sales', order_nr: 1 }]);
        case '/api/v2/stages':
          return v2([
            { id: 3, name: 'Proposal', pipeline_id: 1, order_nr: 2 },
            { id: 2, name: 'Qualified', pipeline_id: 1, order_nr: 1 },
          ]);
        case '/v1/leads':
          return v1([{ id: 'aaaa' }]);
        default:
          return undefined;
      }
    });
    const adapter = createPipedriveAdapter();
    const got = await adapter.list(connection, scope, 'pipelines', { cursor: null });
    expect(got.records.map((r) => r.objectId)).toEqual(['1', LEADS_INBOX_PIPELINE]);
    const [sales] = adapter.normalize(got.records[0]!, context);
    expect(parseCanonical(sales!).ok).toBe(true);
    expect((sales!.data as { stages: { name: string; sourceId: string }[] }).stages).toEqual([
      expect.objectContaining({ name: 'Qualified', sourceId: '2' }),
      expect.objectContaining({ name: 'Proposal', sourceId: '3' }),
    ]);
  });
});

describe('activities, meetings and notes', () => {
  const activities = [
    {
      id: 100,
      type: 'call',
      subject: 'Call back',
      person_id: 1,
      due_date: '2025-05-02',
      due_time: '15:30',
      done: false,
    },
    {
      id: 101,
      type: 'meeting',
      subject: 'Site visit',
      deal_id: 10,
      due_date: '2025-05-03',
      due_time: '14:00',
      duration: '01:30',
      done: true,
      location: { value: '1 Main St' },
    },
    // A meeting with no time of day is something to do that day, not a booking.
    {
      id: 102,
      type: 'meeting',
      subject: 'Sometime Friday',
      org_id: 50,
      due_date: '2025-05-09',
      done: false,
    },
  ];
  const answer = (url: URL): Answer => {
    switch (url.pathname) {
      case '/api/v2/activities':
        return v2(activities);
      case '/api/v2/deals':
        // Asked for by id, in a batch.
        return url.searchParams.get('ids')?.split(',').includes('10')
          ? v2([{ id: 10, person_id: 5 }])
          : v2([]);
      case '/api/v2/deals/archived':
        return v2([]);
      case '/v1/notes':
        return v1([
          {
            id: 900,
            content: '<p>Called about the <b>quote</b></p>',
            deal_id: 10,
            deal: { title: 'New roof' },
            add_time: '2025-05-01 09:15:00',
            user_id: 99,
          },
        ]);
      default:
        return undefined;
    }
  };

  it('puts timed meetings on the calendar and everything else in tasks, then the notes', async () => {
    serve(answer);
    const adapter = createPipedriveAdapter();
    const meetings = await adapter.list(connection, scope, 'appointments', { cursor: null });
    expect(
      meetings.records.map((r) => [
        r.objectType,
        r.objectId,
        r.payload['__personId'],
        r.parentObjectId,
      ]),
    ).toEqual([['meeting', '101', '5', MEETINGS_CALENDAR]]);

    const todo = await adapter.list(connection, scope, 'tasks', { cursor: null });
    // The one on an organization alone names nobody, and comes on that company.
    expect(todo.records.map((r) => [r.objectType, r.objectId, r.payload['__personId']])).toEqual([
      ['activity', '100', '1'],
      ['activity', '102', null],
    ]);
    expect(todo.done).toBe(false);
    const notes = await adapter.list(connection, scope, 'tasks', { cursor: todo.cursor });
    expect(notes.records.map((r) => [r.objectType, r.objectId, r.payload['__personId']])).toEqual([
      ['note', '900', '5'],
    ]);
    expect(notes.done).toBe(true);
    // v1's "2025-05-01 09:15:00" is UTC, not the worker's own time.
    expect(notes.records[0]!.sourceCreatedAt?.toISOString()).toBe('2025-05-01T09:15:00.000Z');

    const calendar = await adapter.list(connection, scope, 'calendars', { cursor: null });
    expect(calendar.records.map((r) => r.objectId)).toEqual([MEETINGS_CALENDAR]);
  });

  it('maps a meeting at its UTC time and length, a call as a task, and a deal note with what it was about', () => {
    const adapter = createPipedriveAdapter();
    const [meeting] = adapter.normalize(
      {
        objectType: 'meeting',
        objectId: '101',
        parentObjectId: MEETINGS_CALENDAR,
        payload: { ...activities[1], __personId: '5' },
      },
      context,
    );
    expect(parseCanonical(meeting!).ok).toBe(true);
    expect(meeting!.data).toMatchObject({
      title: 'Site visit',
      startsAt: '2025-05-03T14:00:00.000Z',
      endsAt: '2025-05-03T15:30:00.000Z',
      status: 'completed',
      where: '1 Main St',
    });

    const [call] = adapter.normalize(
      { objectType: 'activity', objectId: '100', payload: { ...activities[0], __personId: '1' } },
      context,
    );
    expect(parseCanonical(call!).ok).toBe(true);
    expect(call!.data).toMatchObject({
      title: 'Call back',
      dueAt: '2025-05-02T15:30:00.000Z',
      doneAt: null,
    });

    const [allDay] = adapter.normalize(
      { objectType: 'activity', objectId: '102', payload: { ...activities[2], __personId: null } },
      context,
    );
    // No time of day: nine in the morning, business time (Chicago is UTC-5 in May).
    expect(allDay!.data['dueAt']).toBe('2025-05-09T14:00:00.000Z');
    expect(allDay!.relationships).toEqual([
      expect.objectContaining({ role: 'company', objectType: 'organization', objectId: '50' }),
    ]);

    const [note] = adapter.normalize(
      {
        objectType: 'note',
        objectId: '900',
        sourceCreatedAt: new Date('2025-05-01T09:15:00Z'),
        payload: {
          id: 900,
          content: '<p>Called about the <b>quote</b></p>',
          deal_id: 10,
          deal: { title: 'New roof' },
          user_id: 99,
          __personId: '5',
        },
      },
      context,
    );
    expect(parseCanonical(note!).ok).toBe(true);
    expect(note!.data['body']).toBe('About the deal “New roof”:\nCalled about the quote');
    expect(note!.relationships).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ role: 'contact', objectId: '5' }),
        expect.objectContaining({ role: 'lead', objectType: 'deal', objectId: '10' }),
        expect.objectContaining({ role: 'owner', objectId: '99' }),
      ]),
    );
  });
});

describe('people, companies and custom fields', () => {
  it('maps a person: main email and phone, the others kept, the country as a code, custom values by field', () => {
    const adapter = createPipedriveAdapter();
    const withFields = {
      ...context,
      customFields: new Map([
        ['person:a1b2c3d4e5f60718293a4b5c6d7e8f9012345678', { key: 'Roof type', type: 'choice' }],
      ]),
    };
    const [contact] = adapter.normalize(
      {
        objectType: 'person',
        objectId: '1',
        payload: {
          id: 1,
          name: 'ann bell',
          first_name: 'ann',
          last_name: 'bell',
          emails: [
            { value: 'old@example.com', primary: false, label: 'home' },
            { value: 'ann@example.com', primary: true, label: 'work' },
          ],
          phones: [{ value: '(312) 555-0100', primary: true, label: 'mobile' }],
          postal_address: {
            value: '123 Main St, Chicago',
            street_number: '123',
            route: 'Main St',
            locality: 'Chicago',
            admin_area_level_1: 'IL',
            postal_code: '60601',
            country: 'USA',
          },
          org_id: 50,
          owner_id: 99,
          marketing_status: 'unsubscribed',
          __labels: ['VIP'],
          custom_fields: {
            a1b2c3d4e5f60718293a4b5c6d7e8f9012345678: { id: 3, label: 'Shingle' },
            ffffffffffffffffffffffffffffffffffffffff: 'left out',
          },
        },
      },
      withFields,
    );
    expect(parseCanonical(contact!).ok).toBe(true);
    expect(contact!.data).toMatchObject({
      firstName: 'Ann',
      lastName: 'Bell',
      email: 'ann@example.com',
      phone: '(312) 555-0100',
      address: {
        line1: '123 Main St',
        city: 'Chicago',
        state: 'IL',
        postalCode: '60601',
        country: 'US',
      },
      tags: ['VIP'],
      customFields: { 'Roof type': 'Shingle' },
      consent: [{ channel: 'email', state: 'opted_out' }],
    });
    expect(
      (contact!.data['endpoints'] as { value: string; primary: boolean }[]).find(
        (e) => e.value === 'old@example.com',
      )?.primary,
    ).toBe(false);
    // The value whose field was not brought is left out, and said once.
    expect(contact!.warnings.map((w) => w.code)).toEqual(['mapping.unknown_custom_field']);
    expect(contact!.relationships).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ role: 'company', objectType: 'organization', objectId: '50' }),
        expect.objectContaining({ role: 'owner', objectId: '99' }),
      ]),
    );
  });

  it('lists custom fields from all three kinds, leaving out the ones that point at other records', async () => {
    serve((url) => {
      switch (url.pathname) {
        case '/api/v2/personFields':
          return v2([
            {
              field_code: 'name',
              field_name: 'Name',
              field_type: 'varchar',
              is_custom_field: false,
            },
            {
              field_code: 'aaa',
              field_name: 'Roof type',
              field_type: 'enum',
              is_custom_field: true,
              options: [{ id: 1, label: 'Shingle' }],
            },
            {
              field_code: 'bbb',
              field_name: 'Referred by',
              field_type: 'people',
              is_custom_field: true,
            },
          ]);
        case '/api/v2/organizationFields':
          return v2([
            {
              field_code: 'ccc',
              field_name: 'Crew size',
              field_type: 'int',
              is_custom_field: true,
            },
          ]);
        case '/api/v2/dealFields':
          return v2([
            {
              field_code: 'ddd',
              field_name: 'Permit date',
              field_type: 'date',
              is_custom_field: true,
            },
          ]);
        default:
          return undefined;
      }
    });
    const adapter = createPipedriveAdapter();
    const ids: string[] = [];
    let cursor: Record<string, unknown> | null = null;
    for (let i = 0; i < 6; i++) {
      const got = await adapter.list(connection, scope, 'custom_fields', { cursor });
      ids.push(...got.records.map((r) => r.objectId));
      for (const r of got.records) {
        const [env] = adapter.normalize(r, context);
        expect(parseCanonical(env!).ok).toBe(true);
      }
      if (got.done) break;
      cursor = got.cursor;
    }
    expect(ids).toEqual(['person:aaa', 'organization:ccc', 'deal:ddd']);
  });
});

describe('files', () => {
  it('lists the files kept on records, leaving out email attachments, and keeps each on what it hangs off', async () => {
    serve((url) =>
      url.pathname === '/v1/files'
        ? v1([
            {
              id: 300,
              file_name: 'contract.pdf',
              file_type: 'application/pdf',
              file_size: 2048,
              deal_id: 10,
              person_id: 1,
              org_id: 50,
              add_time: '2025-04-01 08:00:00',
            },
            // Came in with an email: it stays with that email over there.
            { id: 301, file_name: 'sig.png', mail_message_id: 'm1', person_id: 1 },
            // On nothing at all.
            { id: 302, file_name: 'loose.txt' },
          ])
        : undefined,
    );
    const adapter = createPipedriveAdapter();
    const got = await adapter.list(connection, scope, 'files', { cursor: null });
    expect(got.records.map((r) => r.objectId)).toEqual(['300']);
    const [file] = adapter.normalize(got.records[0]!, context);
    expect(parseCanonical(file!).ok).toBe(true);
    expect(file!.canonicalType).toBe('file');
    expect(file!.category).toBe('files');
    expect(file!.data).toMatchObject({
      url: 'https://api.pipedrive.com/v1/files/300/download',
      name: 'contract.pdf',
      mime: 'application/pdf',
      sizeBytes: 2048,
      addedAt: '2025-04-01T08:00:00.000Z',
    });
    expect(file!.relationships).toEqual([
      expect.objectContaining({ role: 'contact', objectType: 'person', objectId: '1' }),
      expect.objectContaining({ role: 'lead', objectType: 'deal', objectId: '10' }),
      expect.objectContaining({ role: 'company', objectType: 'organization', objectId: '50' }),
    ]);
  });
});

describe('the scan', () => {
  it('counts each category and says so when the token is not an admin’s', async () => {
    serve((url) => {
      switch (url.pathname) {
        case '/v1/users/me':
          return {
            success: true,
            data: {
              id: 1,
              company_id: 777,
              is_admin: false,
              access: [{ app: 'sales', admin: false }],
            },
          };
        case '/v1/users':
          return { success: true, data: [{ id: 1 }, { id: 2 }] };
        case '/api/v2/persons':
          return url.searchParams.get('cursor') ? v2([{ id: 3 }]) : v2([{ id: 1 }, { id: 2 }], 'n');
        case '/api/v2/activities':
          return v2([
            { id: 1, type: 'meeting', due_time: '10:00' },
            { id: 2, type: 'call' },
            { id: 3, type: 'task', is_deleted: true },
          ]);
        case '/v1/notes':
          return v1([{ id: 1 }, { id: 2, active_flag: false }]);
        default:
          return url.pathname.startsWith('/api/v2/') ? v2([]) : v1([]);
      }
    });
    const adapter = createPipedriveAdapter();
    const found = new Map<string, { count: number; codes: string[] }>();
    for await (const r of adapter.scan(connection, scope))
      found.set(r.category, { count: r.count, codes: (r.findings ?? []).map((f) => f.code) });
    expect(found.get('users')?.count).toBe(2);
    expect(found.get('contacts')).toEqual({ count: 3, codes: ['pipedrive.not_admin'] });
    expect(found.get('appointments')?.count).toBe(1);
    expect(found.get('calendars')?.count).toBe(1);
    // One call, one note: the deleted task and the deleted note are not counted.
    expect(found.get('tasks')?.count).toBe(2);
  });
});

describe('the small readers', () => {
  it('reads both versions’ dates as UTC', () => {
    expect(asDate('2025-01-01 10:20:00')?.toISOString()).toBe('2025-01-01T10:20:00.000Z');
    expect(asDate('2025-01-01T10:20:00Z')?.toISOString()).toBe('2025-01-01T10:20:00.000Z');
    expect(asDate('')).toBeNull();
  });

  it('turns typed country names into codes', () => {
    expect(countryCode('USA')).toBe('US');
    expect(countryCode('United States')).toBe('US');
    expect(countryCode('Germany')).toBe('DE');
    expect(countryCode('UK')).toBe('GB');
    expect(countryCode('Atlantis')).toBeNull();
  });

  it('reads custom values in whatever shape Pipedrive sent them', () => {
    expect(plainValue({ id: 1, label: 'Shingle' })).toBe('Shingle');
    expect(
      plainValue([
        { id: 1, label: 'A' },
        { id: 2, label: 'B' },
      ]),
    ).toEqual(['A', 'B']);
    expect(plainValue({ value: 1200, currency: 'USD' })).toBe(1200);
    expect(plainValue({ start: '2025-01-01', end: '2025-01-05' })).toBe('2025-01-01 – 2025-01-05');
    expect(plainValue('')).toBeNull();
  });

  it('knows a meeting from a thing to do', () => {
    expect(isMeeting({ type: 'meeting', due_time: '10:00' })).toBe(true);
    expect(isMeeting({ type: 'meeting' })).toBe(false);
    expect(isMeeting({ type: 'call', due_time: '10:00' })).toBe(false);
  });

  it('puts a time of day in the business’s own zone', () => {
    expect(zonedIso('2025-01-15', 9, 'America/Chicago')).toBe('2025-01-15T15:00:00.000Z');
    expect(zonedIso('nope', 9, 'America/Chicago')).toBeNull();
  });

  it('sends the token with a file download from Pipedrive, and nothing to anywhere else', () => {
    const adapter = createPipedriveAdapter();
    expect(
      adapter.mediaAuth!(connection, scope, 'https://api.pipedrive.com/v1/files/5/download'),
    ).toEqual({
      'x-api-token': TOKEN,
    });
    expect(adapter.mediaAuth!(connection, scope, 'https://example.com/a.png')).toEqual({});
  });
});
