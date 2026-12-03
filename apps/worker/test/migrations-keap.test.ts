/**
 * Reading Keap, against a stand-in that answers the way Keap's REST API does.
 *
 * Keap connects with a key the owner pastes (a Personal Access Token or a Service Account Key). Its v2 lists page
 * by a token it hands back; its classic opportunities and the newer sales pipeline are two different places; and
 * an order's lines, tax and payments are spread over three answers. Each of those is checked here, and every
 * record the adapter maps is checked against HandsFreeOS's own shapes.
 *
 * No database: the adapter is the only thing under test, and `fetch` is the stand-in.
 */
import type {
  MappingContext,
  SourceConnection,
  SourceRecord,
  SourceScope,
} from '@hfos/core/server';
import { parseCanonical, SourceRateLimitError } from '@hfos/core/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createKeapAdapter } from '../src/migrations/adapters/keap';

const newAdapter = () => createKeapAdapter({ minGapMs: 0, sleep: async () => {} });

const connection = (accessToken = 'KeapAK-not-a-real-key'): SourceConnection => ({
  id: 'conn_1',
  system: 'keap',
  installKind: 'location',
  authKind: 'private_token',
  externalAccountId: 'ab123',
  scopes: [],
  accessToken,
  refreshToken: null,
  expiresAt: null,
});
const scope: SourceScope = { externalScopeId: 'ab123', name: 'One business' };

const context = (fields: [string, string][] = []): MappingContext => ({
  locationId: 'ab123',
  installationId: 'conn_1',
  adapterVersion: '1.0.0',
  timezone: 'America/Phoenix',
  defaultCountry: 'US',
  customFields: new Map(fields.map(([id, key]) => [id, { key, type: 'text' }])),
});

interface Seen {
  readonly url: URL;
  readonly headers: Record<string, string>;
}

/** Every request the adapter made, and one answer for each. A `Response` is given as it is. */
function serve(answer: (url: URL, headers: Record<string, string>) => unknown): Seen[] {
  const calls: Seen[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      const headers = { ...(init?.headers as Record<string, string> | undefined) };
      calls.push({ url, headers });
      const body = answer(url, headers);
      if (body instanceof Response) return body;
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }),
  );
  return calls;
}

const refused = (status: number, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify({ message: 'no' }), { status, headers });

/** A v2 list of `total` rows, `page_size` at a time, paged by the token Keap hands back. */
function v2List(key: string, total: number, row: (i: number) => Record<string, unknown>) {
  return (url: URL) => {
    const size = Number(url.searchParams.get('page_size') ?? 100);
    const from = Number(url.searchParams.get('page_token') ?? 0);
    const rows = Array.from({ length: Math.max(0, Math.min(size, total - from)) }, (_, k) =>
      row(from + k),
    );
    const next = from + rows.length;
    return { [key]: rows, next_page_token: next < total ? String(next) : '' };
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('connecting with a key', () => {
  it('takes a pasted key, names the business, and keeps the key as it was given', async () => {
    const calls = serve((url) => {
      if (url.pathname.endsWith('/v2/oauth/connect/userinfo'))
        return { tenant_id: 'ab123', email: 'owner@example.com' };
      if (url.pathname.endsWith('/v2/contacts')) return { contacts: [], next_page_token: '' };
      if (url.pathname.endsWith('/v2/businessProfile')) return { name: 'Sunny Pools' };
      return refused(404);
    });
    const got = await newAdapter().connectWithToken!({
      token: '  Bearer KeapAK-abc123  ',
      accountId: '',
    });
    expect(got).toMatchObject({
      system: 'keap',
      authKind: 'private_token',
      externalAccountId: 'ab123',
      displayName: 'Sunny Pools',
      accessToken: 'KeapAK-abc123',
      refreshToken: null,
      expiresAt: null,
    });
    expect(calls[0]!.headers['authorization']).toBe('Bearer KeapAK-abc123');
  });

  it('falls back to Keap’s own header when the bearer form is turned away, and keeps using it', async () => {
    const calls = serve((url, headers) => {
      if (headers['authorization']) return refused(401);
      if (headers['x-keap-api-key'] !== 'KeapAK-abc123') return refused(401);
      if (url.pathname.endsWith('/v2/oauth/connect/userinfo')) return { app_name: 'xy987' };
      if (url.pathname.endsWith('/v2/contacts')) return { contacts: [], next_page_token: '' };
      if (url.pathname.endsWith('/v2/businessProfile')) return { name: 'Sunny Pools' };
      if (url.pathname.endsWith('/v2/tags'))
        return { tags: [{ id: 1, name: 'VIP' }], next_page_token: '' };
      return refused(404);
    });
    const adapter = newAdapter();
    const got = await adapter.connectWithToken!({ token: 'KeapAK-abc123', accountId: '' });
    expect(got.externalAccountId).toBe('xy987');
    expect(got.accessToken).not.toBe('KeapAK-abc123');

    // Every later read sends the key the way Keap took it.
    const page = await adapter.list(got, scope, 'tags', {});
    expect(page.records.map((r) => r.payload['name'])).toEqual(['VIP']);
    expect(calls.at(-1)!.headers).toEqual(
      expect.objectContaining({ 'x-keap-api-key': 'KeapAK-abc123' }),
    );
    expect(calls.at(-1)!.headers['authorization']).toBeUndefined();
  });

  it('turns away a key Keap does not know, plainly', async () => {
    serve(() => refused(401));
    await expect(
      newAdapter().connectWithToken!({ token: 'KeapAK-wrong', accountId: '' }),
    ).rejects.toMatchObject({ code: 'token_rejected', message: /did not accept that key/ });
  });

  it('turns away a key that cannot read customers, and says which key to make', async () => {
    serve((url) => {
      if (url.pathname.endsWith('/v2/oauth/connect/userinfo')) return { tenant_id: 'ab123' };
      return refused(403);
    });
    await expect(
      newAdapter().connectWithToken!({ token: 'KeapAK-limited', accountId: '' }),
    ).rejects.toMatchObject({ code: 'token_rejected', message: /Service Account Key/ });
  });

  it('refuses an empty paste before asking Keap anything', async () => {
    const calls = serve(() => ({}));
    await expect(
      newAdapter().connectWithToken!({ token: '   ', accountId: '' }),
    ).rejects.toMatchObject({ code: 'token_missing' });
    expect(calls).toHaveLength(0);
  });

  it('gives a key that may not say whose it is an id of its own, the same every time', async () => {
    serve((url) => {
      if (url.pathname.endsWith('/v2/oauth/connect/userinfo')) return refused(403);
      if (url.pathname.endsWith('/v2/contacts')) return { contacts: [], next_page_token: '' };
      return refused(404);
    });
    const a = await newAdapter().connectWithToken!({ token: 'KeapAK-1', accountId: '' });
    const b = await newAdapter().connectWithToken!({ token: 'KeapAK-1', accountId: '' });
    expect(a.externalAccountId).toMatch(/^key-[0-9a-f]{16}$/);
    expect(a.externalAccountId).toBe(b.externalAccountId);
    expect(a.externalAccountId).not.toContain('KeapAK');
    expect(a.displayName).toBeNull();
  });

  it('never offers a sign-in page', () => {
    expect(() =>
      newAdapter().authorizeUrl({ state: 's', redirectUri: 'https://example.com/back' }),
    ).toThrow(/key/);
  });
});

describe('reading a page at a time', () => {
  it('walks every customer by the token Keap hands back, and names their tags', async () => {
    const contacts = v2List('contacts', 250, (i) => ({
      id: i + 1,
      given_name: `Customer ${i + 1}`,
      tag_ids: i === 0 ? [7, 8] : [],
      update_time: '2024-01-01T00:00:00Z',
    }));
    serve((url) => {
      if (url.pathname.endsWith('/v2/contacts')) return contacts(url);
      if (url.pathname.endsWith('/v2/tags'))
        return {
          tags: [
            { id: 7, name: 'VIP' },
            { id: 8, name: 'Pool' },
          ],
          next_page_token: '',
        };
      return refused(404);
    });
    const adapter = newAdapter();
    const ids: string[] = [];
    let cursor: Record<string, unknown> | null = null;
    let first: SourceRecord | undefined;
    for (let i = 0; i < 10; i++) {
      const page = await adapter.list(connection(), scope, 'contacts', { cursor, limit: 100 });
      first ??= page.records[0];
      ids.push(...page.records.map((r) => r.objectId));
      cursor = page.cursor ?? null;
      if (page.done) break;
    }
    expect(ids).toHaveLength(250);
    expect(new Set(ids).size).toBe(250);
    expect(first!.payload['__tagNames']).toEqual(['VIP', 'Pool']);
  });

  it('stops with a plain sentence when Keap hands back the same page again', async () => {
    serve((url) => ({
      contacts: [{ id: 1 }],
      next_page_token: url.searchParams.get('page_token') ?? 'same',
    }));
    const adapter = newAdapter();
    const first = await adapter.list(connection(), scope, 'contacts', {});
    await expect(
      adapter.list(connection(), scope, 'contacts', { cursor: first.cursor }),
    ).rejects.toMatchObject({ code: 'paging_stuck' });
  });

  it('waits out Keap’s limit instead of failing on it', async () => {
    let tries = 0;
    const waits: number[] = [];
    serve(() => {
      tries++;
      if (tries < 3) return refused(429, { 'retry-after': '2' });
      return { tags: [{ id: 1, name: 'VIP' }], next_page_token: '' };
    });
    const adapter = createKeapAdapter({
      minGapMs: 0,
      sleep: async (ms) => {
        waits.push(ms);
      },
    });
    const page = await adapter.list(connection(), scope, 'tags', {});
    expect(page.records).toHaveLength(1);
    expect(waits).toEqual([2000, 2000]);
  });

  it('brings tasks, then notes, and leaves a to-do with no customer in Keap', async () => {
    serve((url) => {
      if (url.pathname.endsWith('/v2/tasks'))
        return {
          tasks: [
            { id: 1, title: 'Call back', contact: { id: 42 } },
            { id: 2, title: 'Buy stamps' },
          ],
          next_page_token: '',
        };
      if (url.pathname.endsWith('/v2/notes'))
        return { notes: [{ id: 9, title: 'Left a message', contact_id: 42 }], next_page_token: '' };
      return refused(404);
    });
    const adapter = newAdapter();
    const tasks = await adapter.list(connection(), scope, 'tasks', {});
    expect(tasks.done).toBe(false);
    expect(tasks.records.map((r) => [r.objectType, r.objectId, r.parentObjectId])).toEqual([
      ['task', '1', '42'],
    ]);
    const notes = await adapter.list(connection(), scope, 'tasks', { cursor: tasks.cursor });
    expect(notes.done).toBe(true);
    expect(notes.records.map((r) => [r.objectType, r.objectId, r.parentObjectId])).toEqual([
      ['note', '9', '42'],
    ]);
  });

  it('brings the classic pipeline, then the newer ones, and their deals pipeline by pipeline', async () => {
    serve((url) => {
      const p = url.pathname;
      if (p.endsWith('/crm/rest/v2/opportunities/stages'))
        return {
          stages: [
            { id: 1, name: 'New', stage_order: 1 },
            { id: 2, name: 'Won', stage_order: 2 },
          ],
          next_page_token: '',
        };
      if (p.endsWith('/crm/rest/v2/opportunities'))
        return {
          opportunities: [{ id: 5, opportunity_title: 'Pool build', stage: { id: 1 } }],
          next_page_token: '',
        };
      if (p.endsWith('/services/v2/pipelines'))
        return { pipelines: [{ id: 'p1', name: 'Repairs' }], next_page_token: '' };
      if (p.endsWith('/services/v2/pipelines/p1/stages'))
        return { stages: [{ id: 's1', name: 'Quoted' }], next_page_token: '' };
      if (p.endsWith('/services/v2/pipelines/p1/deals'))
        return {
          deals: [{ id: 'd1', name: 'Pump fix', stage_id: 's1', contact_ids: ['42'] }],
          next_page_token: '',
        };
      return refused(404);
    });
    const adapter = newAdapter();

    const classic = await adapter.list(connection(), scope, 'pipelines', {});
    expect(classic.records.map((r) => r.objectId)).toEqual(['opportunities']);
    const newer = await adapter.list(connection(), scope, 'pipelines', { cursor: classic.cursor });
    expect(newer.done).toBe(true);
    expect(newer.records.map((r) => r.objectId)).toEqual(['deals-p1']);

    const opps = await adapter.list(connection(), scope, 'opportunities', {});
    expect(opps.records.map((r) => r.objectType)).toEqual(['opportunity']);
    const deals = await adapter.list(connection(), scope, 'opportunities', { cursor: opps.cursor });
    expect(deals.done).toBe(true);
    expect(deals.records.map((r) => [r.objectType, r.payload['__pipelineId']])).toEqual([
      ['deal', 'deals-p1'],
    ]);

    // The deal points at the stage the newer pipeline was given, so it lands where it was.
    const pipe = adapter.normalize(newer.records[0]!, context())[0]!;
    const deal = adapter.normalize(deals.records[0]!, context())[0]!;
    expect((pipe.data['stages'] as { sourceId: string }[])[0]!.sourceId).toBe('deals-s1');
    expect(deal.data['sourceStageId']).toBe('deals-s1');
    expect(deal.relationships).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ role: 'pipeline', objectId: 'deals-p1' }),
        expect.objectContaining({ role: 'contact', objectId: '42' }),
      ]),
    );
  });

  it('treats an account without the newer pipeline as having none', async () => {
    serve((url) => {
      if (url.pathname.endsWith('/v2/opportunities/stages'))
        return { stages: [{ id: 1, name: 'New' }], next_page_token: '' };
      return refused(403);
    });
    const adapter = newAdapter();
    const classic = await adapter.list(connection(), scope, 'pipelines', {});
    const newer = await adapter.list(connection(), scope, 'pipelines', { cursor: classic.cursor });
    expect(newer).toMatchObject({ records: [], done: true });
  });

  it('reads an order’s lines and the day it was paid, one payments request for the page', async () => {
    const calls = serve((url) => {
      const p = url.pathname;
      if (p.endsWith('/v2/orders'))
        return {
          orders: [
            { id: 11, total: { amount: 110 }, total_paid: { amount: 110 }, status: 'PAID' },
            { id: 12, total: { amount: 50 }, total_paid: { amount: 0 }, status: 'UNPAID' },
          ],
          next_page_token: '',
        };
      if (p.endsWith('/v2/orders/11'))
        return {
          order_items: [
            {
              name: 'Pool cleaning',
              quantity: 2,
              price_per_unit: { amount: 50 },
              item_type: 'SERVICE',
            },
            { name: 'Sales tax', quantity: 1, price_per_unit: { amount: 15 }, item_type: 'TAX' },
            {
              name: 'Spring deal',
              quantity: 1,
              price_per_unit: { amount: -5 },
              item_type: 'DISCOUNT',
            },
          ],
          contact: { id: 42, email: 'jo@example.com' },
        };
      if (p.endsWith('/v2/orders/12')) return { order_items: [], contact: { id: 43 } };
      if (p.endsWith('/v2/sales/payments'))
        return {
          payments: [{ order_id: 11, payment_time: '2024-03-02T15:00:00Z' }],
          next_page_token: '',
        };
      return refused(404);
    });
    const adapter = newAdapter();
    const page = await adapter.list(connection(), scope, 'invoices', {});
    expect(calls.filter((c) => c.url.pathname.endsWith('/v2/sales/payments'))).toHaveLength(1);
    expect(
      calls
        .find((c) => c.url.pathname.endsWith('/v2/sales/payments'))!
        .url.searchParams.get('filter'),
    ).toBe('order_ids==11');

    const [paid, open] = page.records.map((r) => adapter.normalize(r, context())[0]!);
    expect(paid!.data).toMatchObject({
      status: 'paid',
      subtotalCents: 10000,
      taxCents: 1500,
      discountCents: 500,
      totalCents: 11000,
      paidCents: 11000,
      paidAt: '2024-03-02T15:00:00.000Z',
      customerEmail: 'jo@example.com',
    });
    expect(paid!.data['lines']).toEqual([
      expect.objectContaining({ name: 'Pool cleaning', quantity: 2, unitPriceCents: 5000 }),
    ]);
    expect(open!.data).toMatchObject({ status: 'sent', paidCents: 0, paidAt: null });
  });
});

describe('the scan', () => {
  it('counts from v1’s totals, and says plainly when a key was refused', async () => {
    serve((url) => {
      const p = url.pathname;
      if (p.endsWith('/v1/contacts')) return { contacts: [], count: 1234 };
      if (p.endsWith('/v1/orders')) return refused(403);
      if (p.endsWith('/v2/contacts/model'))
        return { custom_fields: [{ id: 1, label: 'Pool size', field_type: 'Text' }] };
      return refused(404);
    });
    const found = new Map<string, { count: number; countQuality: string; codes: string[] }>();
    for await (const r of newAdapter().scan(connection(), scope)) {
      found.set(r.category, {
        count: r.count,
        countQuality: r.countQuality,
        codes: (r.findings ?? []).map((f) => f.code),
      });
    }
    expect(found.get('contacts')).toMatchObject({ count: 1234, countQuality: 'complete' });
    expect(found.get('custom_fields')).toMatchObject({ count: 1, countQuality: 'complete' });
    expect(found.get('invoices')).toMatchObject({
      count: 0,
      countQuality: 'permission_limited',
      codes: ['access.scope_missing'],
    });
  });
});

describe('mapping to HandsFreeOS', () => {
  const record = (
    objectType: string,
    payload: Record<string, unknown>,
    extra: Partial<SourceRecord> = {},
  ): SourceRecord => ({
    objectType,
    objectId: String(payload['id'] ?? '1'),
    sourceCreatedAt: new Date('2024-01-01T00:00:00Z'),
    sourceUpdatedAt: new Date('2024-02-01T00:00:00Z'),
    payload,
    ...extra,
  });

  it('maps a customer whole: main email and phone, address, tags, custom fields and their own notes', () => {
    const [env] = newAdapter().normalize(
      record('contact', {
        id: 42,
        given_name: 'jo',
        family_name: 'smith',
        email_addresses: [
          { email: 'other@example.com', field: 'EMAIL2' },
          { email: 'jo@example.com', field: 'EMAIL1', email_opt_status: 'NON_MARKETABLE' },
        ],
        phone_numbers: [{ number: '(602) 555-0100', number_e164: '+16025550100', field: 'PHONE1' }],
        addresses: [
          {
            field: 'BILLING',
            line1: '1 Main St',
            locality: 'Phoenix',
            region_code: 'US-AZ',
            postal_code: '85001',
            country_code: 'USA',
          },
        ],
        company: { id: 7, company_name: 'Smith Pools' },
        owner_id: 3,
        tag_ids: [1, 2],
        __tagNames: ['VIP', 'Pool'],
        custom_fields: [
          { id: 5, content: 'Large' },
          { id: 6, content: 'never brought' },
        ],
        notes: '<p>Gate code 1234</p>',
      }),
      context([['5', 'pool_size']]),
    );
    expect(parseCanonical(env!).issues).toEqual([]);
    expect(env!.data).toMatchObject({
      firstName: 'Jo',
      lastName: 'Smith',
      email: 'jo@example.com',
      phone: '+16025550100',
      companyName: 'Smith Pools',
      tags: ['VIP', 'Pool'],
      address: {
        line1: '1 Main St',
        city: 'Phoenix',
        state: 'AZ',
        postalCode: '85001',
        country: 'US',
      },
      customFields: { pool_size: 'Large', 'Notes in Keap': 'Gate code 1234' },
      consent: [expect.objectContaining({ channel: 'email', state: 'opted_out' })],
    });
    expect(env!.warnings.map((w) => w.code)).toContain('mapping.unknown_custom_field');
    expect(env!.relationships).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ role: 'owner', objectId: '3' }),
        expect.objectContaining({ role: 'company', objectId: '7' }),
      ]),
    );
  });

  it('says so when a customer’s tags could not be named, and keeps their ids', () => {
    const [env] = newAdapter().normalize(
      record('contact', { id: 1, given_name: 'Al', tag_ids: [1, 2] }),
      context(),
    );
    expect(env!.warnings.map((w) => w.code)).toContain('mapping.tags_not_named');
    expect(env!.extensions['keap']).toMatchObject({ tag_ids: [1, 2] });
  });

  it('gives each custom field the key the engine looks its values up by', () => {
    const [env] = newAdapter().normalize(
      record('custom_field', {
        id: 5,
        label: 'Pool size',
        field_type: 'Dropdown',
        options: [
          { id: 'a', label: 'Small' },
          { id: 'b', label: 'Large' },
        ],
        fieldKey: 'Poolsize',
        dataType: 'Dropdown',
        __position: 2,
      }),
      context(),
    );
    expect(parseCanonical(env!).issues).toEqual([]);
    expect(env!.data).toMatchObject({
      name: 'Pool size',
      key: 'Poolsize',
      type: 'choice',
      options: ['Small', 'Large'],
      position: 2,
      appliesTo: 'contact',
    });
  });

  it('reads won and lost from a classic stage’s name, and hangs the lead on the classic pipeline', () => {
    const adapter = newAdapter();
    const [won] = adapter.normalize(
      record('opportunity', {
        id: 5,
        opportunity_title: 'Pool build',
        stage: { id: 2, name: 'Closed Won' },
        contact: { id: 42 },
        projected_revenue_high: 12500,
      }),
      context(),
    );
    expect(parseCanonical(won!).issues).toEqual([]);
    expect(won!.data).toMatchObject({ status: 'won', valueCents: 1250000, sourceStageId: '2' });
    expect(won!.relationships).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ role: 'pipeline', objectId: 'opportunities', required: true }),
        expect.objectContaining({ role: 'contact', objectId: '42', required: true }),
      ]),
    );
  });

  it('maps every kind of record into a shape HandsFreeOS accepts', () => {
    const adapter = newAdapter();
    const records: SourceRecord[] = [
      record('company', { id: 7, company_name: 'Smith Pools', phone_number: { number: '602' } }),
      record('user', {
        id: 3,
        given_name: 'Dee',
        email_address: 'dee@example.com',
        status: 'Inactive',
      }),
      record('tag', { id: 1, name: 'VIP' }),
      record('pipeline', {
        id: 'opportunities',
        name: 'Opportunities',
        __classic: true,
        stages: [
          { id: 1, name: 'New', stage_order: 1 },
          { id: 2, name: 'Lost', stage_order: 2 },
        ],
      }),
      record('deal', { id: 'd1', name: 'Pump fix', status: 'WON', value: { amount: 300 } }),
      record('calendar', { name: 'Keap appointments' }, { objectId: 'appointments' }),
      record('appointment', {
        id: 8,
        title: 'Site visit',
        start_time: '2030-05-01T15:00:00Z',
        end_time: '2030-05-01T16:00:00Z',
        contact_id: 42,
      }),
      record('task', { id: 1, title: 'Call back', completed: true }, { parentObjectId: '42' }),
      record(
        'note',
        { id: 9, title: 'Left a message', text: 'Will call Tuesday' },
        { parentObjectId: '42' },
      ),
      record('product', {
        id: 4,
        name: 'Pool cleaning',
        price: 50,
        options: [
          {
            label: 'Size',
            values: [
              { label: 'Small', price_adjustment: 0 },
              { label: 'Large', price_adjustment: 25 },
            ],
          },
        ],
      }),
      record('subscription', {
        id: 6,
        contact_id: 42,
        billing_amount: 99,
        billing_cycle: 'MONTH',
        billing_frequency: 1,
        __productName: 'Weekly service',
        active: true,
        next_bill_date: '2030-01-01',
      }),
    ];
    for (const r of records) {
      const envs = adapter.normalize(r, context());
      expect(envs, r.objectType).toHaveLength(1);
      expect(parseCanonical(envs[0]!).issues, r.objectType).toEqual([]);
      expect(envs[0]!.source.system).toBe('keap');
    }
    const [product] = adapter.normalize(records[9]!, context());
    expect(product!.data['options']).toEqual([
      {
        name: 'Size',
        choices: [
          { label: 'Small', priceCents: 0 },
          { label: 'Large', priceCents: 2500 },
        ],
      },
    ]);
    const [note] = adapter.normalize(records[8]!, context());
    expect(note!.data['body']).toBe('Left a message\nWill call Tuesday');
  });
});

describe('appointments', () => {
  it('brings the appointments from Keap’s list, not the tasks it keeps beside them', async () => {
    serve((url) => {
      if (url.pathname.endsWith('/v2/taskAppointments'))
        return {
          taskAppointments: [
            {
              id: 1,
              title: 'Site visit',
              start_time: '2030-05-01T15:00:00Z',
              end_time: '2030-05-01T16:00:00Z',
            },
            { id: 2, title: 'Call back', due_time: '2030-05-02T15:00:00Z' },
            { id: 3, title: 'Send quote', start_time: '2030-05-03T15:00:00Z', object_type: 'Task' },
          ],
          next_page_token: '',
        };
      return refused(404);
    });
    const page = await newAdapter().list(connection(), scope, 'appointments', {});
    expect(page.records.map((r) => [r.objectId, r.parentObjectId])).toEqual([
      ['1', 'appointments'],
    ]);
  });

  it('reads Keap’s older appointments list where the newer one is not there, by offset', async () => {
    serve((url) => {
      if (url.pathname.endsWith('/v1/appointments')) {
        const offset = Number(url.searchParams.get('offset'));
        return {
          appointments:
            offset === 0
              ? [{ id: 1, title: 'A', start_date: '2024-01-01T10:00:00Z' }]
              : [{ id: 2, title: 'B', start_date: '2024-01-02T10:00:00Z' }],
          count: 2,
        };
      }
      return refused(404);
    });
    const adapter = newAdapter();
    const first = await adapter.list(connection(), scope, 'appointments', { limit: 1 });
    expect(first.done).toBe(false);
    const second = await adapter.list(connection(), scope, 'appointments', {
      limit: 1,
      cursor: first.cursor,
    });
    expect(second.done).toBe(true);
    expect([...first.records, ...second.records].map((r) => r.objectId)).toEqual(['1', '2']);
  });
});

describe('fitting the shared groundwork', () => {
  it('hands a long wait back to the engine instead of holding the loop', async () => {
    serve(() => refused(429, { 'retry-after': '3600' }));
    const err = await newAdapter()
      .list(connection(), scope, 'tags', {})
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(SourceRateLimitError);
    expect((err as SourceRateLimitError).retryAfterMs).toBe(3_600_000);
    expect((err as Error).message).toMatch(/carries on by itself/);
  });

  it('says when to try again if Keap is out of requests while connecting', async () => {
    serve(() => refused(429, { 'retry-after': '1800' }));
    await expect(
      newAdapter().connectWithToken!({ token: 'KeapAK-busy', accountId: '' }),
    ).rejects.toMatchObject({ code: 'rate_limited', message: /Try again in about 30 minutes/ });
  });

  it('brings custom fields from customers, companies and opportunities, each kept apart', async () => {
    serve((url) => {
      const p = url.pathname;
      if (p.endsWith('/v2/contacts/model'))
        return {
          custom_fields: [
            { id: 5, label: 'Pool size', field_name: 'Poolsize', field_type: 'Text' },
          ],
        };
      if (p.endsWith('/v2/companies/model'))
        return {
          custom_fields: [
            { id: 5, label: 'Fleet size', field_name: 'Fleet', field_type: 'WholeNumber' },
          ],
        };
      if (p.endsWith('/v2/opportunities/model')) return refused(403);
      return refused(404);
    });
    const adapter = newAdapter();
    const page = await adapter.list(connection(), scope, 'custom_fields', {});
    expect(
      page.records.map((r) => [r.objectId, r.payload['fieldKey'], r.payload['__appliesTo']]),
    ).toEqual([
      ['5', 'Poolsize', 'contact'],
      ['company-5', 'Fleet', 'company'],
    ]);
    const [company] = adapter.normalize(page.records[1]!, context());
    expect(parseCanonical(company!).issues).toEqual([]);
    expect(company!.data).toMatchObject({ appliesTo: 'company', key: 'Fleet' });
  });

  it('puts custom values on companies and leads by the key their field came with', () => {
    const adapter = newAdapter();
    const ctx = context([
      ['company-5', 'Fleet'],
      ['opportunity-7', 'Budget'],
      ['5', 'Poolsize'],
    ]);
    const [company] = adapter.normalize(
      {
        objectType: 'company',
        objectId: '9',
        payload: { id: 9, company_name: 'Smith Pools', custom_fields: [{ id: 5, content: 12 }] },
      },
      ctx,
    );
    const [lead] = adapter.normalize(
      {
        objectType: 'opportunity',
        objectId: '3',
        payload: {
          id: 3,
          opportunity_title: 'Pool build',
          contact: { id: 42 },
          custom_fields: [
            { id: 7, content: '5000' },
            { id: 8, content: 'not brought' },
          ],
        },
      },
      ctx,
    );
    expect(parseCanonical(company!).issues).toEqual([]);
    expect(parseCanonical(lead!).issues).toEqual([]);
    expect(company!.data['customFields']).toEqual({ Fleet: 12 });
    expect(lead!.data['customFields']).toEqual({ Budget: '5000' });
    expect(lead!.warnings.map((w) => w.code)).toEqual(['mapping.unknown_custom_field']);
  });

  it('asks for opportunities’ custom values, and reads them without where Keap refuses the question', async () => {
    const calls = serve((url) => {
      if (url.pathname.endsWith('/v2/opportunities')) {
        if (url.searchParams.get('fields')) return refused(400);
        return { opportunities: [{ id: 5, opportunity_title: 'Pool build' }], next_page_token: '' };
      }
      return refused(404);
    });
    const page = await newAdapter().list(connection(), scope, 'opportunities', {});
    expect(page.records.map((r) => r.objectId)).toEqual(['5']);
    const asked = calls.filter((c) => c.url.pathname.endsWith('/v2/opportunities'));
    expect(asked.map((c) => c.url.searchParams.get('fields'))).toEqual(['custom_fields', null]);
  });

  it('keeps a task on an opportunity with no customer, and hangs it on the lead', async () => {
    serve((url) => {
      if (url.pathname.endsWith('/v2/tasks'))
        return {
          tasks: [
            { id: 1, title: 'Send quote', opportunity_id: 5 },
            { id: 2, title: 'Buy stamps' },
          ],
          next_page_token: '',
        };
      return refused(404);
    });
    const adapter = newAdapter();
    const page = await adapter.list(connection(), scope, 'tasks', {});
    expect(page.records.map((r) => r.objectId)).toEqual(['1']);
    const [task] = adapter.normalize(page.records[0]!, context());
    expect(parseCanonical(task!).issues).toEqual([]);
    expect(task!.relationships).toEqual([
      expect.objectContaining({ role: 'lead', objectType: 'opportunity', objectId: '5' }),
    ]);
  });

  it('brings the files kept on contacts, not Keap’s own, and signs only Keap’s downloads', async () => {
    serve((url) => {
      if (url.pathname.endsWith('/v2/files'))
        return {
          files: [
            {
              id: 31,
              file_name: 'Contract.pdf',
              file_size: 2048,
              contact_id: 42,
              category: 'DOCUMENTS',
              file_box_type: 'CONTACT',
              created_time: '2024-02-01T10:00:00Z',
            },
            { id: 32, file_name: 'logo.png', category: 'LOGO', file_box_type: 'LOGO_THUMBNAIL' },
            { id: 33, file_name: 'thumb.png', contact_id: 42, file_box_type: 'RESAMPLED_IMAGE' },
          ],
          next_page_token: '',
        };
      return refused(404);
    });
    const adapter = newAdapter();
    const page = await adapter.list(connection(), scope, 'files', {});
    expect(page.records.map((r) => [r.objectId, r.parentObjectId])).toEqual([['31', '42']]);
    const [file] = adapter.normalize(page.records[0]!, context());
    expect(parseCanonical(file!).issues).toEqual([]);
    expect(file!).toMatchObject({
      canonicalType: 'file',
      category: 'files',
      data: {
        url: 'https://api.infusionsoft.com/crm/rest/v2/files/31:data',
        name: 'Contract.pdf',
        sizeBytes: 2048,
        addedAt: '2024-02-01T10:00:00.000Z',
      },
    });
    expect(file!.relationships).toEqual([
      expect.objectContaining({ role: 'contact', objectId: '42' }),
    ]);
    expect(adapter.mediaAuth!(connection('KeapAK-k'), scope, String(file!.data['url']))).toEqual({
      authorization: 'Bearer KeapAK-k',
    });
    expect(
      adapter.mediaAuth!(connection('KeapAK-k'), scope, 'https://elsewhere.test/a.pdf'),
    ).toEqual({});
  });
});

describe('words that came as HTML', () => {
  it('takes every tag off, even one split around another, and reads each entity once', () => {
    const [note] = newAdapter().normalize(
      {
        objectType: 'note',
        objectId: '9',
        parentObjectId: '42',
        sourceCreatedAt: new Date('2024-01-01T00:00:00Z'),
        payload: {
          id: 9,
          text: '<p>Gate &amp;lt;b&amp;gt; 1234 &#8212; ok</p><scr<i>ipt>alert(1)</script>',
        },
      },
      context(),
    );
    expect(note!.data['body']).toBe('Gate &lt;b&gt; 1234 — ok\nalert(1)');
  });
});
