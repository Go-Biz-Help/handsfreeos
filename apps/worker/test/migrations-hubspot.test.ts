/**
 * Reading HubSpot, against a stand-in that answers the way HubSpot's API does.
 *
 * No database: the adapter is the only thing under test, and `fetch` is the stand-in. Every envelope a mapper
 * makes is also put through core's own canonical check, so a shape the importers would refuse fails here first.
 */
import type {
  CanonicalEnvelope,
  InventoryResult,
  MappingContext,
  SourceConnection,
  SourceRecord,
  SourceScope,
} from '@hfos/core/server';
import { isSourceRateLimit, parseCanonical } from '@hfos/core/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  countryCode,
  createHubSpotAdapter,
  hubspotTimezone,
} from '../src/migrations/adapters/hubspot';

const adapter = createHubSpotAdapter({ minGapMs: 0 });

const connection: SourceConnection = {
  id: 'conn_1',
  system: 'hubspot',
  installKind: 'location',
  authKind: 'private_token',
  externalAccountId: '4242',
  displayName: 'HubSpot account 4242',
  scopes: [],
  accessToken: 'pat-na1-not-a-real-key',
  refreshToken: null,
  expiresAt: null,
};
const scope: SourceScope = { externalScopeId: '4242', name: 'HubSpot account 4242' };

const context = (fields: Record<string, string> = {}): MappingContext => ({
  locationId: '4242',
  installationId: '00000000-0000-4000-8000-000000000001',
  adapterVersion: '1.0.0',
  timezone: 'America/Chicago',
  defaultCountry: 'US',
  customFields: new Map(
    Object.entries(fields).map(([id, key]) => [id, { key, type: 'text' }] as const),
  ),
});

interface Seen {
  readonly url: URL;
  readonly method: string;
  readonly body: unknown;
}

/** Every request the adapter made, and one answer for each. */
function serve(answer: (url: URL, body: unknown, method: string) => unknown): Seen[] {
  const calls: Seen[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      const method = init?.method ?? 'GET';
      const body = init?.body ? (JSON.parse(String(init.body)) as unknown) : null;
      calls.push({ url, method, body });
      const out = answer(url, body, method);
      if (out instanceof Response) return out;
      return new Response(JSON.stringify(out ?? {}), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }),
  );
  return calls;
}

const refused = (status: number, message = 'nope') =>
  new Response(JSON.stringify({ status: 'error', message, category: 'MISSING_SCOPES' }), {
    status,
    headers: { 'content-type': 'application/json' },
  });

/** Every envelope a record makes, each checked the way the engine checks it. */
function envelopes(record: SourceRecord, fields: Record<string, string> = {}): CanonicalEnvelope[] {
  const out = adapter.normalize(record, context(fields));
  for (const e of out) {
    const checked = parseCanonical(e);
    expect(checked.issues, `${e.canonicalType} ${e.source.objectId}`).toEqual([]);
  }
  return [...out];
}

async function readAll(category: string) {
  const records: SourceRecord[] = [];
  let cursor: Record<string, unknown> | null = null;
  for (let pages = 1; ; pages++) {
    const page = await adapter.list(connection, scope, category, { cursor, limit: 100 });
    records.push(...page.records);
    if (page.done || !page.cursor) return { records, pages };
    cursor = page.cursor;
    if (pages > 50) throw new Error('never finished');
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('connecting HubSpot with a pasted key', () => {
  it('reads the account the key belongs to, and proves it can read contacts', async () => {
    const calls = serve((url) => {
      if (url.pathname === '/account-info/v3/details')
        return { portalId: 4242, timeZone: 'US/Central', companyCurrency: 'USD' };
      if (url.pathname === '/crm/v3/objects/contacts') return { results: [] };
      throw new Error(`unexpected ${url.pathname}`);
    });
    const made = await adapter.connectWithToken!({ token: '  pat-na1-abc  ', accountId: '' });
    expect(made).toMatchObject({
      system: 'hubspot',
      authKind: 'private_token',
      installKind: 'location',
      externalAccountId: '4242',
      displayName: 'HubSpot account 4242',
      accessToken: 'pat-na1-abc',
    });
    expect(calls[0]!.url.pathname).toBe('/account-info/v3/details');
    expect(calls.every((c) => c.method === 'GET')).toBe(true);
  });

  it('says plainly when HubSpot refuses the key, or when it cannot read contacts', async () => {
    serve(() => refused(401));
    await expect(adapter.connectWithToken!({ token: 'pat-na1-x', accountId: '' })).rejects.toThrow(
      /didn’t accept that key/,
    );
    serve((url) => (url.pathname === '/account-info/v3/details' ? { portalId: 1 } : refused(403)));
    await expect(adapter.connectWithToken!({ token: 'pat-na1-x', accountId: '' })).rejects.toThrow(
      /can’t read your contacts/,
    );
    await expect(
      adapter.connectWithToken!({ token: 'pat-na1-x pat-na1-y', accountId: '' }),
    ).rejects.toThrow(/more than one value/);
  });

  it('falls back to the token check for the account number, and never stores the key as the id', async () => {
    serve((url, body) => {
      if (url.pathname === '/account-info/v3/details') return refused(403);
      if (url.pathname === '/crm/v3/objects/contacts') return { results: [] };
      if (url.pathname === '/oauth/v2/private-apps/get/access-token-info')
        return (body as { tokenKey?: string }).tokenKey === 'pat-na1-legacy' ? { hubId: 77 } : {};
      throw new Error(`unexpected ${url.pathname}`);
    });
    const legacy = await adapter.connectWithToken!({ token: 'pat-na1-legacy', accountId: '' });
    expect(legacy.externalAccountId).toBe('77');
    const unknown = await adapter.connectWithToken!({ token: 'pat-na1-other', accountId: '' });
    expect(unknown.externalAccountId).toMatch(/^key-[0-9a-f]{16}$/);
    expect(unknown.externalAccountId).not.toContain('pat-na1');
  });
});

describe('reading HubSpot page by page', () => {
  const contact = (i: number) => ({
    id: String(i),
    properties: {
      firstname: `Customer`,
      lastname: String(i),
      email: `c${i}@example.com`,
      lifecyclestage: 'customer',
      roof_type: 'opt_2',
      services: 'a;b',
      createdate: '2021-03-04T05:06:07.000Z',
      lastmodifieddate: '2024-01-01T00:00:00.000Z',
    },
    createdAt: '2021-03-04T05:06:07.000Z',
    updatedAt: '2024-01-01T00:00:00.000Z',
  });
  const properties = {
    results: [
      {
        name: 'lifecyclestage',
        label: 'Lifecycle stage',
        type: 'enumeration',
        fieldType: 'radio',
        hubspotDefined: true,
        options: [{ label: 'Customer', value: 'customer' }],
      },
      {
        name: 'roof_type',
        label: 'Roof type',
        type: 'enumeration',
        fieldType: 'select',
        options: [
          { label: 'Shingle', value: 'opt_1' },
          { label: 'Metal', value: 'opt_2' },
        ],
      },
      {
        name: 'services',
        label: 'Services wanted',
        type: 'enumeration',
        fieldType: 'checkbox',
        options: [
          { label: 'Repair', value: 'a' },
          { label: 'Gutters', value: 'b' },
        ],
      },
      { name: 'secret_flag', label: 'Hidden', type: 'string', fieldType: 'text', hidden: true },
    ],
  };

  it('follows HubSpot’s cursor to the end, asking for the custom properties by name', async () => {
    const calls = serve((url) => {
      if (url.pathname === '/crm/v3/properties/contacts') return properties;
      const after = Number(url.searchParams.get('after') ?? 0);
      const limit = Number(url.searchParams.get('limit'));
      const rows = Array.from({ length: Math.min(limit, 250 - after) }, (_, k) =>
        contact(after + k),
      );
      return {
        results: rows,
        ...(after + rows.length < 250
          ? { paging: { next: { after: String(after + rows.length) } } }
          : {}),
      };
    });
    const { records, pages } = await readAll('contacts');
    expect(records).toHaveLength(250);
    expect(new Set(records.map((r) => r.objectId)).size).toBe(250);
    expect(pages).toBe(3);
    const list = calls.find((c) => c.url.pathname === '/crm/v3/objects/contacts')!;
    const asked = list.url.searchParams.get('properties')!.split(',');
    expect(asked).toEqual(expect.arrayContaining(['firstname', 'roof_type', 'services']));
    expect(asked).not.toContain('secret_flag');
    // The properties were asked for once, not once a page.
    expect(calls.filter((c) => c.url.pathname === '/crm/v3/properties/contacts')).toHaveLength(1);
    // Choices arrive as their labels, several ticked as a list; the funnel stage as its label.
    expect(records[0]!.payload).toMatchObject({
      custom: { roof_type: 'Metal', services: ['Repair', 'Gutters'] },
      labels: { lifecyclestage: 'Customer' },
    });
  });

  it('stops when HubSpot hands back the page it just gave, rather than counting it twice', async () => {
    serve((url) =>
      url.pathname === '/crm/v3/properties/contacts'
        ? properties
        : { results: [contact(1)], paging: { next: { after: 'same' } } },
    );
    const { records, pages } = await readAll('contacts');
    expect(pages).toBe(2);
    expect(records).toHaveLength(2);
  });

  it('reads notes to the end, then tasks, for the one category', async () => {
    const calls = serve((url) => {
      const kind = url.pathname.split('/').pop();
      const after = url.searchParams.get('after');
      if (kind === 'notes')
        return after
          ? { results: [{ id: 'n2', properties: { hs_note_body: '<p>Second</p>' } }] }
          : {
              results: [{ id: 'n1', properties: { hs_note_body: 'First' } }],
              paging: { next: { after: 'x' } },
            };
      return { results: [{ id: 't1', properties: { hs_task_subject: 'Call back' } }] };
    });
    const { records } = await readAll('tasks');
    expect(records.map((r) => `${r.objectType}:${r.objectId}`)).toEqual([
      'note:n1',
      'note:n2',
      'task:t1',
    ]);
    expect(calls[0]!.url.searchParams.get('associations')).toBe('contacts,companies,deals');
  });

  it('makes one email thread and one phone thread per contact, from what each contact has', async () => {
    serve(() => ({
      results: [
        {
          id: '7',
          properties: { email: 'ann@example.com', phone: '+15125550100', firstname: 'Ann' },
          associations: {
            emails: { results: [{ id: 'e1', type: 'contact_to_email' }] },
            calls: { results: [{ id: 'c1', type: 'contact_to_call' }] },
          },
        },
        { id: '8', properties: { email: 'bo@example.com' } },
        {
          id: '9',
          properties: { mobilephone: '+15125550199' },
          associations: { communications: { results: [{ id: 'm1', type: 'x' }] } },
        },
      ],
    }));
    const { records } = await readAll('conversations');
    expect(records.map((r) => r.objectId)).toEqual(['7:email', '7:phone', '9:phone']);
    const [thread] = envelopes(records[1]!);
    expect(thread!.data).toMatchObject({ channel: 'sms', counterpart: '+15125550100' });
    expect(thread!.relationships).toEqual([
      expect.objectContaining({ objectId: '7', role: 'contact' }),
    ]);
    // No last-changed time of its own: its newest message sets that.
    expect(thread!.data['lastMessageAt']).toBeNull();
  });

  it('asks HubSpot for signed links to an email’s attachments', async () => {
    serve((url) => {
      if (url.pathname.startsWith('/files/v3/files/f1/signed-url'))
        return {
          url: 'https://cdn.example.com/f1?sig=1',
          name: 'quote',
          extension: 'pdf',
          size: 1234,
        };
      if (url.pathname.startsWith('/files/v3/files/f2/signed-url')) return refused(403);
      if (url.pathname === '/crm/v3/objects/emails')
        return {
          results: [
            {
              id: 'em1',
              properties: { hs_attachment_ids: 'f1;f2', hs_email_subject: 'Quote' },
              associations: { contacts: { results: [{ id: '7', type: 'email_to_contact' }] } },
            },
          ],
        };
      return { results: [] };
    });
    const { records } = await readAll('messages');
    expect(records[0]!.payload).toMatchObject({
      attachments: [{ id: 'f1', url: 'https://cdn.example.com/f1?sig=1', name: 'quote.pdf' }],
      attachmentsMissing: 1,
    });
    const [message] = envelopes(records[0]!);
    expect(message!.data['media']).toEqual([
      { url: 'https://cdn.example.com/f1?sig=1', name: 'quote.pdf', mime: null, sizeBytes: 1234 },
    ]);
    expect(message!.warnings.map((w) => w.code)).toContain('hubspot.attachments_not_reached');
  });

  it('waits out HubSpot’s ten-second limit and asks again', async () => {
    let first = true;
    serve(() => {
      if (first) {
        first = false;
        return new Response('{}', { status: 429, headers: { 'retry-after': '0.01' } });
      }
      return { results: [{ id: 'p1', label: 'Sales', stages: [] }] };
    });
    const { records } = await readAll('pipelines');
    expect(records.map((r) => r.objectId)).toEqual(['p1']);
  });

  it('hands the batch back to wait when HubSpot keeps saying slow down, or the day’s allowance is spent', async () => {
    serve(() => new Response('{}', { status: 429, headers: { 'retry-after': '0.01' } }));
    const slow = await readAll('pipelines').catch((e: unknown) => e);
    expect(isSourceRateLimit(slow)).toBe(true);
    expect((slow as { retryAfterMs: number }).retryAfterMs).toBeGreaterThanOrEqual(30_000);
    serve(
      () =>
        new Response(
          JSON.stringify({ policyName: 'DAILY', message: 'You have reached your daily limit.' }),
          {
            status: 429,
          },
        ),
    );
    const daily = await readAll('pipelines').catch((e: unknown) => e);
    expect(isSourceRateLimit(daily)).toBe(true);
    expect((daily as { retryAfterMs: number }).retryAfterMs).toBe(3_600_000);
    expect((daily as Error).message).toMatch(/midnight/);
  });

  it('reads custom company and deal properties with their records', async () => {
    const fresh = createHubSpotAdapter({ minGapMs: 0 });
    const calls = serve((url) => {
      if (url.pathname === '/crm/v3/properties/companies')
        return {
          results: [
            { name: 'name', type: 'string', hubspotDefined: true },
            {
              name: 'tier',
              label: 'Tier',
              type: 'enumeration',
              fieldType: 'select',
              options: [{ label: 'Gold', value: 'g' }],
            },
          ],
        };
      if (url.pathname === '/crm/v3/properties/deals') return refused(403);
      if (url.pathname === '/crm/v3/properties/contacts') return { results: [] };
      if (url.pathname === '/crm/v3/objects/companies')
        return { results: [{ id: '555', properties: { name: 'Lee Roofing', tier: 'g' } }] };
      if (url.pathname === '/crm/v3/objects/deals')
        return { results: [{ id: 'd1', properties: { dealname: 'Roof', budget: '9' } }] };
      throw new Error(`unexpected ${url.pathname}`);
    });
    const company = await fresh.list(connection, scope, 'companies', { limit: 100 });
    expect(company.records[0]!.payload).toMatchObject({ custom: { tier: 'Gold' } });
    expect(
      calls
        .find((c) => c.url.pathname === '/crm/v3/objects/companies')!
        .url.searchParams.get('properties'),
    ).toContain('tier');
    // A key that can't read the deal schema still reads the deals, without their custom values.
    const deal = await fresh.list(connection, scope, 'opportunities', { limit: 100 });
    expect(deal.records[0]!.payload).toMatchObject({ custom: {} });
    // The fields themselves: one list, each named by its object, and on what it is on here.
    const fields = await fresh.list(connection, scope, 'custom_fields', { limit: 100 });
    expect(fields.records.map((r) => [r.objectId, r.payload['appliesTo']])).toEqual([
      ['companies:tier', 'company'],
    ]);
  });

  it('brings the files on notes, each on what its note was on, with a signed link', async () => {
    const calls = serve((url) => {
      if (url.pathname === '/crm/v3/objects/notes')
        return {
          results: [
            {
              id: 'n1',
              properties: { hs_attachment_ids: 'f1;f2', hs_timestamp: '2024-02-03T04:05:06Z' },
              associations: {
                deals: { results: [{ id: 'd1', type: 'note_to_deal' }] },
                companies: { results: [{ id: '555', type: 'note_to_company' }] },
              },
            },
            { id: 'n2', properties: { hs_note_body: 'no files' } },
          ],
        };
      if (url.pathname === '/files/v3/files/f1/signed-url')
        return {
          url: 'https://cdn.example.com/f1?sig=1',
          name: 'contract',
          extension: 'pdf',
          size: 2048,
        };
      // A key without the hidden-files scope: HubSpot answers as if the file weren't there.
      if (url.pathname === '/files/v3/files/f2/signed-url') return refused(404);
      throw new Error(`unexpected ${url.pathname}`);
    });
    const { records } = await readAll('files');
    expect(records.map((r) => `${r.objectType}:${r.objectId}`)).toEqual(['note_file:n1:f1']);
    const list = calls.find((c) => c.url.pathname === '/crm/v3/objects/notes')!;
    expect(list.url.searchParams.get('properties')).toBe('hs_attachment_ids,hs_timestamp');
    const [file] = envelopes(records[0]!);
    expect(file).toMatchObject({ canonicalType: 'file', category: 'files' });
    expect(file!.data).toEqual({
      url: 'https://cdn.example.com/f1?sig=1',
      name: 'contract.pdf',
      mime: null,
      sizeBytes: 2048,
      addedAt: '2024-02-03T04:05:06.000Z',
    });
    expect(file!.relationships.map((r) => `${r.role}:${r.objectType}:${r.objectId}`)).toEqual([
      'lead:deal:d1',
      'company:company:555',
    ]);
  });
});

describe('turning HubSpot records into HandsFreeOS ones', () => {
  const record = (
    objectType: string,
    payload: Record<string, unknown>,
    extra: Partial<SourceRecord> = {},
  ): SourceRecord => ({
    objectType,
    objectId: String(payload['id'] ?? 'x1'),
    sourceCreatedAt: new Date('2022-01-01T00:00:00Z'),
    sourceUpdatedAt: new Date('2023-01-01T00:00:00Z'),
    payload,
    ...extra,
  });

  it('brings a contact whole: names, numbers, address, owner, company and custom values', () => {
    const [e] = envelopes(
      record('contact', {
        id: '7',
        properties: {
          firstname: 'Ann',
          lastname: 'Lee',
          email: 'ann@example.com',
          hs_additional_emails: 'ann@work.com;ann@example.com',
          phone: '512-555-0100',
          mobilephone: '512-555-0199',
          address: '1 Main St',
          city: 'Austin',
          state: 'TX',
          zip: '78701',
          country: 'United States',
          company: 'Lee Roofing',
          jobtitle: 'Owner',
          hs_timezone: 'america_slash_chicago',
          hs_analytics_source: 'ORGANIC_SEARCH',
          hs_email_optout: 'true',
          hubspot_owner_id: '99',
          associatedcompanyid: '555',
          lifecyclestage: 'customer',
        },
        custom: { roof_type: 'Metal', not_brought: 'x' },
        labels: { lifecyclestage: 'Customer' },
      }),
      { 'contacts:roof_type': 'roof_type' },
    );
    expect(e!.data).toMatchObject({
      firstName: 'Ann',
      lastName: 'Lee',
      email: 'ann@example.com',
      phone: '512-555-0100',
      address: { line1: '1 Main St', city: 'Austin', postalCode: '78701', country: 'US' },
      timezone: 'America/Chicago',
      source: 'Organic search',
      companyName: 'Lee Roofing',
      tags: ['Customer'],
      customFields: { roof_type: 'Metal', 'Job title': 'Owner' },
      consent: [{ channel: 'email', state: 'opted_out' }],
    });
    expect(e!.data['endpoints']).toEqual([
      { kind: 'email', value: 'ann@example.com', primary: true },
      { kind: 'email', value: 'ann@work.com', primary: false },
      { kind: 'phone', value: '512-555-0100', primary: true },
      { kind: 'phone', value: '512-555-0199', primary: false, label: 'mobile' },
    ]);
    expect(e!.relationships).toEqual([
      expect.objectContaining({ category: 'users', objectId: '99', role: 'owner' }),
      expect.objectContaining({ category: 'companies', objectId: '555', role: 'company' }),
    ]);
    // A custom value whose field was not brought is left out, and said once.
    expect(e!.warnings.map((w) => w.code)).toEqual(['mapping.unknown_custom_field']);
    expect(e!.source).toMatchObject({ system: 'hubspot', objectType: 'contact', objectId: '7' });
  });

  it('turns a deal into a lead in the stage it was in, won or lost by HubSpot’s own flags', () => {
    const deal = (
      props: Record<string, unknown>,
      contacts: string[] = ['7'],
      companies: string[] = ['555'],
    ) =>
      envelopes(
        record('deal', {
          id: 'd1',
          properties: {
            dealname: 'New roof',
            amount: '12500.50',
            pipeline: 'default',
            dealstage: 'qualified',
            ...props,
          },
          associations: { contacts, companies },
        }),
      )[0]!;
    const open = deal({ closedate: '2026-12-20T00:00:00Z' });
    expect(open.data).toMatchObject({
      title: 'New roof',
      valueCents: 1_250_050,
      status: 'open',
      sourceStageId: 'qualified',
      expectedCloseOn: '2026-12-20',
    });
    expect(open.relationships.map((r) => r.role)).toEqual(['contact', 'company', 'pipeline']);
    expect(deal({ hs_is_closed: 'true', hs_is_closed_won: 'true' }).data['status']).toBe('won');
    const lost = deal({
      hs_is_closed: 'true',
      hs_is_closed_won: 'false',
      closed_lost_reason: 'Price',
    });
    expect(lost.data).toMatchObject({ status: 'lost', lostReason: 'Price' });
    // A deal on a company with nobody named on it goes on the company.
    const onCompany = deal({}, []);
    expect(onCompany.relationships.map((r) => r.role)).toEqual(['company', 'pipeline']);
    expect(onCompany.warnings).toEqual([]);
    expect(deal({}, [], []).warnings.map((w) => w.code)).toContain('hubspot.deal_without_contact');
  });

  it('brings custom values on companies and deals when their fields came across', () => {
    const [c] = envelopes(
      record('company', {
        id: '555',
        properties: { name: 'Lee Roofing' },
        custom: { tier: 'Gold' },
      }),
      { 'companies:tier': 'tier' },
    );
    expect(c!.data['customFields']).toEqual({ tier: 'Gold' });
    expect(c!.warnings).toEqual([]);
    const [d] = envelopes(
      record('deal', {
        id: 'd1',
        properties: { dealname: 'Roof', pipeline: 'default' },
        associations: { contacts: ['7'] },
        custom: { budget: '9000', ignored: 'x' },
      }),
      { 'deals:budget': 'budget' },
    );
    expect(d!.data['customFields']).toEqual({ budget: '9000' });
    // A value whose field wasn't brought is left out, and said once.
    expect(d!.warnings.map((w) => w.code)).toEqual(['mapping.unknown_custom_field']);
    expect(d!.warnings[0]!.message).toMatch(/^Leads’ custom info/);
  });

  it('reads a stage’s kind from HubSpot’s closed flag and probability', () => {
    const [p] = envelopes(
      record('pipeline', {
        id: 'default',
        label: 'Sales Pipeline',
        stages: [
          {
            id: 'won',
            label: 'Closed won',
            displayOrder: 2,
            metadata: { isClosed: 'true', probability: '1.0' },
          },
          {
            id: 'new',
            label: 'Appointment scheduled',
            displayOrder: 0,
            metadata: { isClosed: 'false', probability: '0.2' },
          },
          {
            id: 'gone',
            label: 'Ghosted',
            displayOrder: 3,
            metadata: { isClosed: 'true', probability: '0.0' },
          },
        ],
      }),
    );
    expect(p!.data['stages']).toEqual([
      { name: 'Appointment scheduled', kind: 'open', position: 0, sourceId: 'new' },
      { name: 'Closed won', kind: 'won', position: 1, sourceId: 'won' },
      { name: 'Ghosted', kind: 'lost', position: 2, sourceId: 'gone' },
    ]);
  });

  it('puts notes and tasks on their contact, deal or company, in words rather than HTML', () => {
    const [note] = envelopes(
      record('note', {
        id: 'n1',
        properties: {
          hs_note_body: '<p>Wants a <b>quote</b></p>',
          hs_timestamp: '2020-05-06T07:08:09Z',
          hubspot_owner_id: '99',
        },
        associations: { contacts: ['7'] },
      }),
    );
    expect(note!.data).toEqual({ body: 'Wants a quote', occurredAt: '2020-05-06T07:08:09.000Z' });
    expect(note!.relationships.map((r) => `${r.role}:${r.objectId}`)).toEqual([
      'contact:7',
      'owner:99',
    ]);
    const [task] = envelopes(
      record('task', {
        id: 't1',
        properties: {
          hs_task_subject: 'Call back',
          hs_task_status: 'COMPLETED',
          hs_timestamp: '1700000000000',
          hs_task_completion_date: '2023-11-15T00:00:00Z',
        },
        associations: { contacts: ['7'] },
      }),
    );
    expect(task!.data).toMatchObject({
      title: 'Call back',
      dueAt: new Date(1_700_000_000_000).toISOString(),
      doneAt: '2023-11-15T00:00:00.000Z',
    });
    // A note only on a deal and a company goes on both.
    const [onDeal] = envelopes(
      record('note', {
        id: 'n2',
        properties: { hs_note_body: 'x' },
        associations: { deals: ['d1'], companies: ['5'] },
      }),
    );
    expect(onDeal!.relationships.map((r) => `${r.role}:${r.objectType}:${r.objectId}`)).toEqual([
      'lead:deal:d1',
      'company:company:5',
    ]);
    expect(onDeal!.warnings).toEqual([]);
    // One on nothing at all says why it stays behind.
    const [orphan] = envelopes(
      record('task', { id: 't2', properties: { hs_task_subject: 'x' }, associations: {} }),
    );
    expect(orphan!.warnings.map((w) => w.code)).toEqual(['hubspot.on_nothing']);
  });

  it('files an email in its contact’s email thread, the right way round', () => {
    const [e] = envelopes(
      record('email', {
        id: 'em1',
        properties: {
          hs_email_direction: 'INCOMING_EMAIL',
          hs_email_status: 'SENT',
          hs_email_subject: 'Re: quote',
          hs_email_text: 'Sounds good',
          hs_email_headers: JSON.stringify({
            from: { email: 'ann@example.com' },
            to: [{ email: 'me@biz.com' }],
            cc: [{ email: 'boss@biz.com' }],
          }),
          hs_timestamp: '2021-02-03T04:05:06Z',
        },
        associations: { contacts: ['7'] },
      }),
    );
    expect(e!.data).toMatchObject({
      channel: 'email',
      direction: 'inbound',
      status: 'received',
      fromAddress: 'ann@example.com',
      toAddresses: ['me@biz.com'],
      body: 'Sounds good',
      occurredAt: '2021-02-03T04:05:06.000Z',
    });
    expect(e!.relationships).toEqual([
      expect.objectContaining({
        category: 'conversations',
        objectId: '7:email',
        role: 'conversation',
      }),
    ]);
    expect(e!.extensions).toMatchObject({ hubspot: { cc: ['boss@biz.com'] } });
  });

  it('keeps a WhatsApp message a WhatsApp message, in the contact’s phone thread', () => {
    const [m] = envelopes(
      record('communication', {
        id: 'm1',
        properties: {
          hs_communication_channel_type: 'WHATS_APP',
          hs_communication_body: '<p>On my way</p>',
        },
        associations: { contacts: ['9'] },
      }),
    );
    expect(m!.data).toMatchObject({ channel: 'chat', channelName: 'whatsapp', body: 'On my way' });
    expect(m!.relationships[0]!.objectId).toBe('9:phone');
  });

  it('brings a call with its length in seconds, and the notes typed against it as a note', () => {
    const out = envelopes(
      record('call', {
        id: 'c1',
        properties: {
          hs_call_direction: 'OUTBOUND',
          hs_call_duration: '95400',
          hs_call_disposition: 'b2cf5968-551e-4856-9783-52b3da59a7d0',
          hs_call_to_number: '+15125550100',
          hs_call_recording_url: 'https://api.hubapi.com/calling/v1/recordings/c1',
          hs_call_title: 'Follow-up',
          hs_call_body: '<p>Left a message, try Tuesday</p>',
          hs_timestamp: '2022-06-07T15:00:00Z',
        },
        associations: { contacts: ['7'] },
      }),
    );
    expect(out.map((e) => `${e.canonicalType}:${e.source.objectType}`)).toEqual([
      'call:call',
      'note:call_note',
    ]);
    expect(out[0]!.data).toMatchObject({
      direction: 'outbound',
      durationSeconds: 95,
      isVoicemail: true,
      endedAt: '2022-06-07T15:01:35.000Z',
      recordingUrl: 'https://api.hubapi.com/calling/v1/recordings/c1',
    });
    expect(out[0]!.relationships[0]!.objectId).toBe('7:phone');
    expect(out[1]!.data['body']).toBe('Call: Follow-up\nLeft a message, try Tuesday');
  });

  it('puts meetings on the one HubSpot meetings calendar', () => {
    const [cal] = envelopes(
      record('calendar', { name: 'HubSpot meetings' }, { objectId: 'meetings' }),
    );
    expect(cal!.data).toMatchObject({ name: 'HubSpot meetings', timezone: 'America/Chicago' });
    const [visit] = envelopes(
      record('meeting', {
        id: 'mt1',
        properties: {
          hs_meeting_title: 'Site visit',
          hs_meeting_start_time: '2026-12-10T15:00:00Z',
          hs_meeting_end_time: '2026-12-10T16:00:00Z',
          hs_meeting_outcome: 'NO_SHOW',
          hs_meeting_location: '1 Main St',
        },
        associations: { contacts: ['7'] },
      }),
    );
    expect(visit!.data).toMatchObject({
      title: 'Site visit',
      status: 'no_show',
      where: '1 Main St',
    });
    expect(visit!.relationships.map((r) => `${r.role}:${r.objectId}`)).toEqual([
      'calendar:meetings',
      'contact:7',
    ]);
  });

  it('makes custom fields of the business’s own contact properties', () => {
    const [f] = envelopes(
      record(
        'custom_field',
        {
          name: 'roof_type',
          label: 'Roof type',
          type: 'enumeration',
          fieldType: 'select',
          options: [
            { label: 'Shingle', value: 'opt_1' },
            { label: 'Old', value: 'opt_0', hidden: true },
          ],
          fieldKey: 'roof_type',
          dataType: 'choice',
        },
        { objectId: 'contacts:roof_type' },
      ),
    );
    expect(f!.data).toMatchObject({
      name: 'Roof type',
      key: 'roof_type',
      type: 'choice',
      options: ['Shingle'],
      appliesTo: 'contact',
    });
    const [onCompany] = envelopes(
      record(
        'custom_field',
        { name: 'tier', label: 'Tier', type: 'string', appliesTo: 'company', fieldKey: 'tier' },
        { objectId: 'companies:tier' },
      ),
    );
    expect(onCompany!.data).toMatchObject({ key: 'tier', type: 'text', appliesTo: 'company' });
  });

  it('reads a product’s price in cents and a company’s website from its domain', () => {
    const [p] = envelopes(
      record('product', { id: 'p1', properties: { name: 'Gutter guard', price: '49.99' } }),
    );
    expect(p!.data).toMatchObject({ name: 'Gutter guard', unitPriceCents: 4999 });
    const [c] = envelopes(
      record('company', { id: '555', properties: { domain: 'leeroofing.com', country: 'Narnia' } }),
    );
    expect(c!.data).toMatchObject({ name: 'leeroofing.com', website: 'https://leeroofing.com' });
    expect((c!.data['address'] as Record<string, unknown>)['country']).toBeNull();
    expect(c!.extensions).toMatchObject({ hubspot: { country: 'Narnia' } });
  });
});

describe('counting what is there', () => {
  it('counts with HubSpot’s search, and says out loud what the key may not read', async () => {
    const calls = serve((url, body) => {
      if (url.pathname.endsWith('/search')) {
        const kind = url.pathname.split('/')[4];
        if (kind === 'deals')
          return refused(403, 'This app hasn’t been granted all required scopes');
        // Files are counted by the notes that hold them.
        if ((body as { filterGroups?: unknown }).filterGroups)
          return { total: 2, results: [{ id: 'n1', properties: { hs_attachment_ids: 'f9' } }] };
        expect(body).toEqual({ limit: 1, properties: ['hs_object_id'] });
        return { total: kind === 'contacts' ? 856 : 3, results: [] };
      }
      if (url.pathname === '/files/v3/files/f9/signed-url') return refused(404);
      if (url.pathname === '/crm/v3/properties/deals') return refused(403);
      if (url.pathname === '/crm/v3/owners') return { results: [{ id: '1' }, { id: '2' }] };
      if (url.pathname.startsWith('/crm/v3/properties/'))
        return url.pathname.endsWith('contacts')
          ? {
              results: [
                { name: 'roof_type', type: 'string' },
                { name: 'email', hubspotDefined: true },
              ],
            }
          : { results: [{ name: 'deal_thing', type: 'string' }] };
      if (url.pathname === '/crm/v3/pipelines/deals') return refused(403);
      return { results: [{ id: 'm' }] };
    });
    // A fresh one, so the contact properties another test read aren't remembered here.
    const fresh = createHubSpotAdapter({ minGapMs: 0 });
    const found: InventoryResult[] = [];
    for await (const r of fresh.scan(connection, scope)) found.push(r);
    const by = new Map(found.map((r) => [r.category, r]));
    expect(by.get('contacts')).toMatchObject({
      count: 856,
      countQuality: 'complete',
      capability: 'ready',
    });
    expect(by.get('tasks')!.count).toBe(6);
    expect(by.get('users')!.count).toBe(4);
    // The contacts' field and the companies' one; the deals' schema was refused, and that is said.
    expect(by.get('custom_fields')).toMatchObject({ count: 2, countQuality: 'complete' });
    expect(by.get('custom_fields')!.findings?.[0]).toMatchObject({
      code: 'access.scope_missing',
      recommendedAction: expect.stringMatching(/crm\.schemas\.deals\.read/),
    });
    // A key without the file scopes is told so before anything moves.
    expect(by.get('files')).toMatchObject({
      count: 2,
      countQuality: 'estimated',
      capability: 'action_required',
    });
    expect(by.get('files')!.findings?.[0]?.recommendedAction).toMatch(/files\.ui_hidden\.read/);
    expect(by.get('opportunities')).toMatchObject({
      countQuality: 'permission_limited',
      capability: 'not_available',
    });
    expect(by.get('opportunities')!.findings?.[0]?.recommendedAction).toMatch(
      /crm\.objects\.deals\.read/,
    );
    expect(by.get('conversations')).toMatchObject({ countQuality: 'not_enumerable' });
    expect(by.get('calendars')!.count).toBe(1);
    // Nothing but reads: the searches are the only POSTs.
    expect(
      calls.filter((c) => c.method === 'POST').every((c) => c.url.pathname.endsWith('/search')),
    ).toBe(true);
  });
});

describe('the small things', () => {
  it('sends the key to HubSpot’s own API for a recording, and to nobody else', () => {
    const auth = (url: string) => adapter.mediaAuth!(connection, scope, url);
    expect(auth('https://api.hubapi.com/calling/v1/recordings/1')).toEqual({
      authorization: 'Bearer pat-na1-not-a-real-key',
    });
    expect(auth('https://api-eu1.hubapi.com/x')).toHaveProperty('authorization');
    expect(auth('https://recordings.aircall.io/1.mp3')).toEqual({});
    expect(auth('https://api.hubapi.com.evil.example/x')).toEqual({});
    expect(auth('not a url')).toEqual({});
  });

  it('reads HubSpot’s time zones and typed-out countries', () => {
    expect(hubspotTimezone('america_slash_new_york')).toBe('America/New_York');
    expect(hubspotTimezone('europe_slash_london')).toBe('Europe/London');
    expect(hubspotTimezone('nowhere_slash_special')).toBeNull();
    expect(countryCode('United States')).toBe('US');
    expect(countryCode('ca')).toBe('CA');
    expect(countryCode('Atlantis')).toBeNull();
  });
});
