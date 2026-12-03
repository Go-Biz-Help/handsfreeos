/**
 * Reading Housecall Pro, against a stand-in that answers the way its published API says it does.
 *
 * No database: the adapter is the only thing under test, and `fetch` is the stand-in. Every envelope that comes out
 * is checked against core's canonical shapes, which is what the import engine checks before it writes anything.
 */
import {
  CANONICAL_TYPES,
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
  createHousecallProAdapter,
  HCP_JOBS_CALENDAR_ID,
  utc,
} from '../src/migrations/adapters/housecall-pro';

const adapter = createHousecallProAdapter({ sleep: async () => {} });

const connection: SourceConnection = {
  id: 'conn_1',
  system: 'housecall_pro',
  installKind: 'location',
  authKind: 'private_token',
  externalAccountId: 'co_main',
  scopes: [],
  accessToken: 'hcp-not-a-real-key',
  refreshToken: null,
  expiresAt: null,
};
const scope: SourceScope = { externalScopeId: 'co_main', name: 'Main Street Plumbing' };
const context: MappingContext = {
  locationId: 'co_main',
  installationId: '7f1c2a8e-4b3d-4c5e-9f6a-1b2c3d4e5f60',
  adapterVersion: '1.0.0',
  timezone: 'America/Chicago',
  defaultCountry: 'US',
  customFields: new Map(),
};

interface Call {
  readonly url: URL;
  readonly headers: Record<string, string>;
}

/** Every request the adapter made, and one answer for each. */
function serve(answer: (url: URL) => unknown): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      calls.push({ url, headers: { ...(init?.headers as Record<string, string>) } });
      const body = answer(url);
      if (body instanceof Response) return body;
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }),
  );
  return calls;
}

/** A list, paged the way Housecall Pro pages: page and page_size in, totals out. */
function paged(key: string, all: readonly Record<string, unknown>[], url: URL) {
  const page = Number(url.searchParams.get('page') ?? 1);
  const size = Number(url.searchParams.get('page_size') ?? 10);
  return {
    page,
    page_size: size,
    total_items: all.length,
    total_pages: Math.ceil(all.length / size),
    [key]: all.slice((page - 1) * size, page * size),
  };
}

async function readAll(category: string, s: SourceScope = scope) {
  const records: SourceRecord[] = [];
  let cursor: Record<string, unknown> | null = null;
  for (let pages = 1; ; pages++) {
    const page = await adapter.list(connection, s, category, { cursor, limit: 100 });
    records.push(...page.records);
    if (page.done || !page.cursor) return { records, pages };
    cursor = page.cursor;
    if (pages > 50) throw new Error('never finished');
  }
}

/** Each envelope as the engine would take it: refused if core's shape refuses it. */
function shaped(envelopes: readonly CanonicalEnvelope[]) {
  for (const e of envelopes) {
    expect(CANONICAL_TYPES).toHaveProperty(e.canonicalType);
    const checked = parseCanonical(e);
    expect(checked.issues).toEqual([]);
  }
  return envelopes;
}

const normalized = (records: readonly SourceRecord[]) =>
  shaped(records.flatMap((r) => adapter.normalize(r, context)));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('connecting Housecall Pro with an API key', () => {
  it('proves the key on the company it belongs to, sent as a Token rather than a Bearer', async () => {
    const calls = serve(() => ({
      id: 'co_main',
      name: 'Main Street Plumbing',
      time_zone: 'America/Chicago',
    }));
    const made = await adapter.connectWithToken!({ token: '  abc123  ', accountId: '' });
    expect(calls[0]!.url.pathname).toBe('/company');
    expect(calls[0]!.headers['authorization']).toBe('Token abc123');
    expect(made.externalAccountId).toBe('co_main');
    expect(made.displayName).toBe('Main Street Plumbing');
    expect(made.authKind).toBe('private_token');
  });

  it('says where to get a key when Housecall Pro does not accept it', async () => {
    serve(() => new Response('{"error":"unauthorized"}', { status: 401 }));
    await expect(adapter.connectWithToken!({ token: 'nope', accountId: '' })).rejects.toThrow(
      /API Key Management/,
    );
  });

  it('names the MAX plan and the admin rule when the key is turned away', async () => {
    serve(() => new Response('{}', { status: 403 }));
    await expect(adapter.connectWithToken!({ token: 'nope', accountId: '' })).rejects.toThrow(
      /MAX plan.*admin/,
    );
  });

  it('is offered on the screen as a pasted key only, with the MAX plan said up front', () => {
    expect(LIVE_SOURCES).toContain('housecall_pro');
    expect(PRIVATE_TOKEN_SOURCES).toContain('housecall_pro');
    expect(SIGN_IN_SOURCES).not.toContain('housecall_pro');
    const door = MIGRATION_SOURCE_DOORS.housecall_pro!;
    expect(door.token?.account).toBeNull();
    expect(door.blurb).toMatch(/MAX plan/);
    expect(door.token?.hint).toMatch(/API Key Management.*admin.*MAX plan/);
  });

  it('never repeats Housecall Pro’s own answer when the key could not be tried', async () => {
    serve(() => new Response('internal error echoing Token abc123', { status: 500 }));
    const err = (await adapter.connectWithToken!({ token: 'abc123', accountId: '' }).catch(
      (e: unknown) => e,
    )) as Error;
    expect(err.message).toMatch(/Wait a minute/);
    expect(err.message).not.toMatch(/abc123/);
  });

  it('refuses two values pasted as one before asking anyone', async () => {
    const calls = serve(() => ({}));
    await expect(adapter.connectWithToken!({ token: 'abc def', accountId: '' })).rejects.toThrow(
      /just the API key/,
    );
    expect(calls).toHaveLength(0);
  });
});

describe('the locations a key reaches', () => {
  it('finds the company and each location under it, and names the location on every read', async () => {
    serve((url) => {
      if (url.pathname === '/company')
        return {
          id: 'co_main',
          name: 'Main Street Plumbing',
          time_zone: 'America/Chicago',
          locations: [
            { id: 'co_main', name: 'Main Street Plumbing' },
            { id: 'co_north', name: 'North Side', time_zone: 'America/Chicago' },
          ],
        };
      return paged('tags', [], url);
    });
    const scopes = await adapter.discoverScopes(connection);
    expect(scopes.map((s) => s.externalScopeId)).toEqual(['co_main', 'co_north']);

    const calls = serve((url) => paged('tags', [], url));
    await adapter.list(connection, scopes[1]!, 'tags', { limit: 100 });
    await adapter.list(connection, scopes[0]!, 'tags', { limit: 100 });
    expect(calls[0]!.headers['x-company-id']).toBe('co_north');
    expect(calls[1]!.headers['x-company-id']).toBeUndefined();
  });
});

describe('reading page by page', () => {
  const customers = Array.from({ length: 250 }, (_, i) => ({
    id: `cus_${i}`,
    first_name: `Customer`,
    last_name: `${i}`,
    created_at: new Date(Date.UTC(2020, 0, 1) + i * 1000).toISOString(),
  }));

  it('reads every customer once, oldest first, and stops at the last page', async () => {
    const calls = serve((url) => paged('customers', customers, url));
    const { records, pages } = await readAll('contacts');
    expect(records).toHaveLength(250);
    expect(new Set(records.map((r) => r.objectId)).size).toBe(250);
    expect(pages).toBe(3);
    expect(calls[0]!.url.searchParams.get('sort_by')).toBe('created_at');
    expect(calls[0]!.url.searchParams.get('sort_direction')).toBe('asc');
    expect(calls[2]!.url.searchParams.get('page')).toBe('3');
  });

  it('stops the batch when a page comes back that ended where the last one did', async () => {
    serve((url) => ({ ...paged('customers', customers, url), customers: customers.slice(0, 100) }));
    await expect(readAll('contacts')).rejects.toThrow(/same page/);
  });

  it('waits out a rate limit rather than failing the page', async () => {
    let first = true;
    serve((url) => {
      if (first) {
        first = false;
        return new Response('slow down', { status: 429, headers: { 'retry-after': '1' } });
      }
      return paged('customers', customers.slice(0, 5), url);
    });
    const { records } = await readAll('contacts');
    expect(records).toHaveLength(5);
  });

  it('hands a long wait back to the engine rather than sitting on it', async () => {
    const calls = serve(
      () => new Response('slow down', { status: 429, headers: { 'retry-after': '120' } }),
    );
    const err = await adapter
      .list(connection, scope, 'contacts', { limit: 100 })
      .catch((e: unknown) => e);
    expect(isSourceRateLimit(err)).toBe(true);
    expect((err as { retryAfterMs: number }).retryAfterMs).toBe(120_000);
    expect(calls).toHaveLength(1);
  });

  it('gives up waiting in place after a few short tries', async () => {
    const calls = serve(() => new Response('slow down', { status: 429 }));
    const err = await adapter
      .list(connection, scope, 'contacts', { limit: 100 })
      .catch((e: unknown) => e);
    expect(isSourceRateLimit(err)).toBe(true);
    expect(calls).toHaveLength(3);
  });

  it('lets a scan wait when Housecall Pro is busy, rather than calling the count unknown', async () => {
    serve(() => new Response('slow down', { status: 429, headers: { 'retry-after': '90' } }));
    const err = await adapter.inspectCapabilities(connection, scope).catch((e: unknown) => e);
    expect(isSourceRateLimit(err)).toBe(true);
  });

  it('reads the price book’s services and then its materials', async () => {
    serve((url) => {
      if (url.pathname.endsWith('/services'))
        return {
          ...paged(
            'data',
            [{ uuid: 'svc_1', name: 'Drain clean', price: 12900, taxable: true }],
            url,
          ),
        };
      const p = paged(
        'data',
        [{ uuid: 'mat_1', name: 'P-trap', price: 1450, unit_of_measure: 'each' }],
        url,
      );
      return { data: p['data'], page: 1, page_size: 100, total_count: 1, total_pages_count: 1 };
    });
    const { records } = await readAll('products');
    expect(records.map((r) => r.objectId)).toEqual(['svc_1', 'mat_1']);
    const products = normalized(records);
    expect(products.map((p) => p.data['unitPriceCents'])).toEqual([12900, 1450]);
  });
});

describe('the scan', () => {
  it('counts each list by its own total, and says why some numbers are what they are', async () => {
    serve((url) => {
      const totals: Record<string, number> = {
        '/employees': 4,
        '/tags': 9,
        '/customers': 812,
        '/api/price_book/services': 30,
        '/jobs': 1500,
        '/estimates': 220,
        '/invoices': 1400,
      };
      if (url.pathname === '/api/price_book/materials')
        return { data: [], total_count: 12, total_pages_count: 12 };
      return { total_items: totals[url.pathname] ?? 0, total_pages: 1, page: 1 };
    });
    const found: Record<string, { count: number; quality: string; notes?: string | null }> = {};
    for await (const r of adapter.scan(connection, scope))
      found[r.category] = { count: r.count, quality: r.countQuality, notes: r.notes };
    expect(found['contacts']).toMatchObject({ count: 812, quality: 'complete' });
    expect(found['products']).toMatchObject({ count: 42, quality: 'complete' });
    expect(found['jobs']).toMatchObject({ count: 1500, quality: 'complete' });
    expect(found['visits']).toMatchObject({ count: 1500, quality: 'estimated' });
    expect(found['calendars']).toMatchObject({ count: 1 });
    expect(found['calendars']!.notes).toMatch(/Housecall Pro jobs/);
    expect(found['tasks']).toMatchObject({ quality: 'not_enumerable' });
    expect(found['invoices']).toMatchObject({ count: 1400 });
  });

  it('reports a refusal as a refusal, not as an empty account', async () => {
    serve((url) =>
      url.pathname === '/invoices'
        ? new Response('{}', { status: 403 })
        : { total_items: 1, total_pages: 1, page: 1 },
    );
    const results = [];
    for await (const r of adapter.scan(connection, scope)) results.push(r);
    const invoices = results.find((r) => r.category === 'invoices')!;
    expect(invoices.capability).toBe('not_available');
    expect(invoices.countQuality).toBe('permission_limited');
    expect(invoices.findings?.[0]?.recommendedAction).toMatch(/MAX plan/);
  });
});

describe('customers', () => {
  it('brings every number and address, the careful reading of notifications, and do-not-service', () => {
    const [envelope] = normalized([
      {
        objectType: 'contact',
        objectId: 'cus_1',
        payload: {
          id: 'cus_1',
          first_name: 'Dana',
          last_name: 'Reyes',
          email: 'dana@example.com',
          mobile_number: '(312) 555-0101',
          home_number: '312-555-0199',
          company: 'Reyes Bakery',
          notifications_enabled: false,
          do_not_service: true,
          tags: ['VIP', 'Maintenance plan'],
          lead_source: 'Google',
          addresses: [
            {
              id: 'adr_b',
              type: 'billing',
              street: 'PO Box 9',
              city: 'Chicago',
              state: 'IL',
              zip: '60601',
            },
            {
              id: 'adr_s',
              type: 'service',
              street: '12 Oak St',
              street_line_2: 'Unit 3',
              city: 'Chicago',
              state: 'IL',
              zip: '60614',
              country: 'USA',
            },
            {
              id: 'adr_s2',
              type: 'service',
              street: '40 Elm Ave',
              city: 'Evanston',
              state: 'IL',
              zip: '60201',
            },
          ],
          company_id: 'co_main',
        },
      },
    ]);
    const d = envelope!.data as Record<string, unknown>;
    expect(d['phone']).toBe('(312) 555-0101');
    expect(d['address']).toMatchObject({
      line1: '12 Oak St, Unit 3',
      postalCode: '60614',
      country: 'US',
    });
    expect(d['customFields']).toEqual({
      'Billing address': 'PO Box 9, Chicago, IL 60601',
      'Another address': '40 Elm Ave, Evanston, IL 60201',
    });
    expect(d['consent']).toEqual([{ channel: 'sms', state: 'opted_out' }]);
    expect(d['tags']).toEqual(['VIP', 'Maintenance plan', 'Do not service']);
    expect(d['source']).toBe('Google');
    expect(d['companyName']).toBe('Reyes Bakery');
    expect(envelope!.extensions).toEqual({});
  });
});

describe('jobs and their visits', () => {
  const job = {
    id: 'job_1',
    invoice_number: '1042',
    description: 'Water heater swap',
    work_status: 'complete rated',
    customer: { id: 'cus_1', first_name: 'Dana' },
    address: { street: '12 Oak St', city: 'Chicago', state: 'IL', zip: '60614' },
    assigned_employees: [{ id: 'emp_7' }],
    work_timestamps: { completed_at: '2026-03-02T19:10:00Z' },
    schedule: { scheduled_start: '2026-03-02T15:00:00', scheduled_end: '2026-03-02T18:00:00' },
    notes: [{ id: 'note_1', content: 'Old tank was 12 years' }],
    created_at: '2026-02-20T10:00:00Z',
    updated_at: '2026-03-02T19:10:00Z',
  };

  it('makes a job for the customer, done, with when it was finished', async () => {
    serve((url) => paged('jobs', [job], url));
    const { records } = await readAll('jobs');
    const [envelope] = normalized(records);
    expect(envelope!.canonicalType).toBe('job');
    expect(envelope!.data).toMatchObject({
      title: 'Water heater swap',
      number: '1042',
      status: 'done',
      closedAt: '2026-03-02T19:10:00.000Z',
    });
    expect(envelope!.relationships).toContainEqual(
      expect.objectContaining({ role: 'contact', objectId: 'cus_1', required: true }),
    );
    expect(envelope!.relationships).toContainEqual(
      expect.objectContaining({ role: 'owner', objectId: 'emp_7' }),
    );
  });

  it('reads a schedule with no zone as UTC, on the jobs calendar, inside its job', async () => {
    const calls = serve((url) => paged('jobs', [job], url));
    const { records } = await readAll('visits');
    expect(calls[0]!.url.searchParams.get('expand[]')).toBe('appointments');
    const [visit] = normalized(records);
    expect(visit!.category).toBe('visits');
    expect(visit!.data).toMatchObject({
      title: '#1042 Water heater swap',
      startsAt: '2026-03-02T15:00:00.000Z',
      endsAt: '2026-03-02T18:00:00.000Z',
      status: 'completed',
      where: '12 Oak St, Chicago, IL 60614',
    });
    expect(visit!.relationships).toContainEqual(
      expect.objectContaining({ role: 'calendar', objectId: HCP_JOBS_CALENDAR_ID }),
    );
    expect(visit!.relationships).toContainEqual(
      expect.objectContaining({
        role: 'job',
        objectType: 'job',
        objectId: 'job_1',
        required: true,
      }),
    );
  });

  it('makes one visit for each appointment when the job lists them, and none for a job never scheduled', async () => {
    serve((url) =>
      paged(
        'jobs',
        [
          {
            ...job,
            work_status: 'scheduled',
            schedule: {
              scheduled_start: '2026-04-01T14:00:00',
              appointments: [
                {
                  id: 'apt_1',
                  start_time: '2026-04-01T14:00:00Z',
                  end_time: '2026-04-01T16:00:00Z',
                  dispatched_employees_ids: ['emp_9'],
                },
                {
                  id: 'apt_2',
                  start_time: '2026-04-03T14:00:00Z',
                  end_time: '2026-04-03T15:00:00Z',
                },
              ],
            },
          },
          {
            ...job,
            id: 'job_2',
            work_status: 'needs scheduling',
            schedule: { scheduled_start: null },
          },
        ],
        url,
      ),
    );
    const { records } = await readAll('visits');
    expect(records.map((r) => r.objectId)).toEqual(['appointment:apt_1', 'appointment:apt_2']);
    const visits = normalized(records);
    expect(visits[0]!.relationships).toContainEqual(
      expect.objectContaining({ role: 'owner', objectId: 'emp_9' }),
    );
    expect(visits.map((v) => v.data['status'])).toEqual(['scheduled', 'scheduled']);
  });

  it('brings the calendar the visits land on, made up once with the same id', async () => {
    const { records } = await readAll('calendars');
    expect(records.map((r) => r.objectId)).toEqual([HCP_JOBS_CALENDAR_ID]);
    const [calendar] = normalized(records);
    expect(calendar!.data).toMatchObject({
      name: 'Housecall Pro jobs',
      timezone: 'America/Chicago',
    });
  });
});

describe('estimates', () => {
  it('makes one estimate for each option, with its lines, its own number and what the customer said', async () => {
    serve((url) => {
      if (url.pathname === '/estimates')
        return paged(
          'estimates',
          [
            {
              id: 'est_1',
              estimate_number: '553',
              work_status: 'scheduled',
              customer: { id: 'cus_1', email: 'dana@example.com' },
              created_at: '2026-01-05T16:00:00Z',
              options: [
                {
                  id: 'opt_good',
                  name: 'Good',
                  option_number: '553',
                  total_amount: 120000,
                  approval_status: 'declined',
                  approval_status_updated_at: '2026-01-07T12:00:00Z',
                },
                {
                  id: 'opt_best',
                  name: 'Best',
                  option_number: '553',
                  total_amount: 214500,
                  approval_status: 'approved',
                  approval_status_updated_at: '2026-01-07T12:05:00Z',
                  message_from_pro: 'Includes a 10-year warranty.',
                },
              ],
            },
          ],
          url,
        );
      const option = url.pathname.split('/')[4];
      return {
        page: 1,
        total_pages: 1,
        line_items:
          option === 'opt_best'
            ? [
                { name: 'Tankless heater', unit_price: 180000, quantity: 1, taxable: true },
                { name: 'Labor', unit_price: 25000, quantity: 2, kind: 'labor' },
                { name: 'Spring deal', unit_price: -15000, quantity: 1, kind: 'fixed discount' },
              ]
            : [{ name: 'Tank heater', unit_price: 120000, quantity: 1 }],
      };
    });
    const { records } = await readAll('estimates');
    const [good, best] = normalized(records);
    expect(good!.data).toMatchObject({
      number: '553-1',
      title: 'Good',
      status: 'declined',
      totalCents: 120000,
    });
    expect(best!.data).toMatchObject({
      number: '553-2',
      title: 'Best',
      status: 'accepted',
      notes: 'Includes a 10-year warranty.',
      subtotalCents: 230000,
      discountCents: 15000,
      totalCents: 214500,
      answeredAt: '2026-01-07T12:05:00.000Z',
    });
    expect((best!.data['lines'] as unknown[]).length).toBe(2);
    expect(best!.relationships).toContainEqual(
      expect.objectContaining({ role: 'contact', objectId: 'cus_1' }),
    );
  });
});

describe('invoices', () => {
  it('finds each invoice’s customer through its job, and keeps what was paid', async () => {
    const calls = serve((url) => {
      if (url.pathname === '/invoices')
        return paged(
          'invoices',
          [
            {
              id: 'inv_1',
              job_id: 'job_1',
              invoice_number: '1042',
              status: 'paid',
              amount: 214500,
              subtotal: 200000,
              due_amount: 0,
              sent_at: '2026-03-02T20:00:00Z',
              paid_at: '2026-03-03T09:00:00Z',
              due_at: '2026-03-16T00:00:00Z',
              items: [
                { name: 'Tankless heater', unit_price: 180000, qty_in_hundredths: 100 },
                { name: 'Labor', unit_price: 10000, qty_in_hundredths: 200 },
              ],
              taxes: [{ name: 'IL', amount: 14500 }],
              discounts: [],
            },
            {
              id: 'inv_2',
              job_id: 'job_1',
              invoice_number: '1042-2',
              status: 'open',
              amount: 5000,
              due_amount: 5000,
              sent_at: null,
            },
          ],
          url,
        );
      return {
        id: 'job_1',
        description: 'Water heater swap',
        customer: { id: 'cus_1', email: 'dana@example.com' },
      };
    });
    const { records } = await readAll('invoices');
    // The one job both are on is asked for once.
    expect(calls.filter((c) => c.url.pathname === '/jobs/job_1')).toHaveLength(1);
    const [paid, open] = normalized(records);
    expect(paid!.data).toMatchObject({
      number: '1042',
      title: 'Water heater swap',
      status: 'paid',
      totalCents: 214500,
      paidCents: 214500,
      taxCents: 14500,
      paidAt: '2026-03-03T09:00:00.000Z',
      dueOn: '2026-03-16',
      customerEmail: 'dana@example.com',
    });
    expect((paid!.data['lines'] as { quantity: number }[]).map((l) => l.quantity)).toEqual([1, 2]);
    expect(paid!.relationships).toContainEqual(
      expect.objectContaining({ role: 'contact', objectId: 'cus_1', required: true }),
    );
    // Never sent: the job's bill-to-be, not money owed.
    expect(open!.data['status']).toBe('draft');
  });
});

describe('notes', () => {
  it('reads the notes box on each customer and every note on each job, on the customer’s timeline', async () => {
    serve((url) => {
      if (url.pathname === '/customers')
        return paged(
          'customers',
          [
            { id: 'cus_1', notes: 'Gate code 4411', updated_at: '2025-06-01T12:00:00Z' },
            { id: 'cus_2', notes: '' },
          ],
          url,
        );
      return paged(
        'jobs',
        [
          {
            id: 'job_1',
            invoice_number: '1042',
            description: 'Water heater swap',
            customer: { id: 'cus_1' },
            schedule: { scheduled_start: '2026-03-02T15:00:00' },
            notes: [{ id: 'note_1', content: 'Old tank was 12 years' }],
          },
        ],
        url,
      );
    });
    const { records } = await readAll('tasks');
    expect(records.map((r) => r.objectId)).toEqual(['customer:cus_1', 'job-note:note_1']);
    const [onCustomer, onJob] = normalized(records);
    expect(onCustomer!.data).toMatchObject({
      body: 'Gate code 4411',
      occurredAt: '2025-06-01T12:00:00.000Z',
    });
    expect(onJob!.data).toMatchObject({
      body: 'Job #1042 (Water heater swap): Old tank was 12 years',
      occurredAt: '2026-03-02T15:00:00.000Z',
    });
    expect(onJob!.relationships).toContainEqual(
      expect.objectContaining({ role: 'contact', objectId: 'cus_1' }),
    );
  });
});

describe('times', () => {
  it('reads a time with no zone as UTC and leaves one with a zone alone', () => {
    expect(utc('2023-03-23T15:30:00')?.toISOString()).toBe('2023-03-23T15:30:00.000Z');
    expect(utc('2023-03-23T15:30:00-05:00')?.toISOString()).toBe('2023-03-23T20:30:00.000Z');
    expect(utc('')).toBeNull();
  });
});
