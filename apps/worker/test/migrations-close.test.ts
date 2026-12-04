/**
 * Reading Close, against a stand-in that answers the way the real one does.
 *
 * Close pages its lists by offset and stops at 35,000, and its search pages with a cursor that lasts thirty
 * seconds. Neither survives a move that pauses overnight, so the adapter walks both by creation time instead.
 * These tests hold that walk to reading every record once, ties on the boundary included, and hold each
 * mapper to a shape the importers accept.
 *
 * No database: the adapter is the only thing under test, and `fetch` is the stand-in.
 */
import {
  isSourceRateLimit,
  parseCanonical,
  type InventoryResult,
  type MappingContext,
  type SourceConnection,
  type SourceRecord,
  type SourceScope,
} from '@hfos/core/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { closeDate, createCloseAdapter, micros } from '../src/migrations/adapters/close';

const KEY = 'api_not_a_real_key';
const BASIC = `Basic ${Buffer.from(`${KEY}:`).toString('base64')}`;

const connection: SourceConnection = {
  id: 'conn_1',
  system: 'close',
  installKind: 'location',
  authKind: 'private_token',
  externalAccountId: 'orga_1',
  scopes: [],
  accessToken: KEY,
  refreshToken: null,
  expiresAt: null,
};
const scope: SourceScope = { externalScopeId: 'orga_1', name: 'One business' };

const context = (customFields: MappingContext['customFields'] = new Map()): MappingContext => ({
  locationId: 'orga_1',
  installationId: 'conn_1',
  adapterVersion: '1',
  timezone: 'America/Chicago',
  defaultCountry: 'US',
  customFields,
});

interface Asked {
  readonly url: URL;
  readonly method: string;
  readonly body: Record<string, unknown> | null;
  readonly headers: Record<string, string>;
}

/** Every request the adapter made, and one answer for each. */
function serve(answer: (asked: Asked) => unknown): Asked[] {
  const calls: Asked[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL, init?: RequestInit) => {
      const asked: Asked = {
        url: new URL(String(input)),
        method: init?.method ?? 'GET',
        body: init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null,
        headers: (init?.headers ?? {}) as Record<string, string>,
      };
      calls.push(asked);
      const body = answer(asked);
      if (body instanceof Response) return body;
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

/** Close's times: an offset, and microseconds. */
const at = (second: number, micro = 0) =>
  `${new Date(Date.UTC(2024, 0, 1) + second * 1000).toISOString().slice(0, 19)}.${String(micro).padStart(6, '0')}+00:00`;

/** Newest first, the way Close lists, with a fixed order among records made at the same moment. */
const newestFirst = (a: Record<string, unknown>, b: Record<string, unknown>) =>
  micros(b['date_created'])! - micros(a['date_created'])! ||
  String(b['id']).localeCompare(String(a['id']));

/**
 * One of Close's list endpoints: newest first, `date_created__lt`, `_skip` and `_limit`, as it behaves. With
 * `rounding`, it compares times to the millisecond only, the way a database that drops microseconds would.
 */
function listLike(rows: Record<string, unknown>[], url: URL, rounding = false) {
  const lt = url.searchParams.get('date_created__lt');
  const skip = Number(url.searchParams.get('_skip') ?? 0);
  const limit = Number(url.searchParams.get('_limit') ?? 100);
  const time = (v: unknown) => (rounding ? Math.floor(micros(v)! / 1000) : micros(v)!);
  const kept = rows.filter((r) => !lt || time(r['date_created']) < time(lt)).sort(newestFirst);
  return { data: kept.slice(skip, skip + limit), has_more: skip + limit < kept.length };
}

type Q = Record<string, unknown>;

/** Close's search, for the few kinds of question the adapter asks of it. */
function searchLike(tables: Record<string, Record<string, unknown>[]>, body: Q, rounding = false) {
  const time = (v: unknown) => (rounding ? Math.floor(micros(v)! / 1000) : micros(v)!);
  const query = body['query'] as Q;
  const parts = (query['queries'] as Q[]) ?? [];
  const objectType = String(parts.find((q) => q['type'] === 'object_type')?.['object_type']);
  let rows = [...(tables[objectType] ?? [])];
  for (const part of parts) {
    if (part['type'] !== 'field_condition') continue;
    const field = String((part['field'] as Q)['field_name']);
    const condition = part['condition'] as Q;
    if (condition['type'] === 'moment_range') {
      const before = String((condition['before'] as Q)['value']);
      rows = rows.filter((r) => time(r[field]) < time(before));
    } else if (condition['type'] === 'reference') {
      const ids = condition['object_ids'] as string[];
      rows = rows.filter((r) => ids.includes(String(r[field])));
    } else if (condition['type'] === 'exists') {
      rows = rows.filter((r) => r[field] !== null && r[field] !== undefined);
    } else if (condition['type'] === 'number_range') {
      rows = rows.filter((r) => Number(r[field]) <= Number(condition['lte']));
    }
  }
  if (body['results_limit'] === 0) return { data: [], cursor: null, count: { total: rows.length } };
  const sort = (body['sort'] as Q[] | undefined)?.[0];
  rows.sort(sort?.['direction'] === 'asc' ? (a, b) => -newestFirst(a, b) : newestFirst);
  const from = Number(body['cursor'] ?? 0);
  const limit = Number(body['_limit'] ?? 200);
  const page = rows.slice(from, from + limit);
  return { data: page, cursor: from + limit < rows.length ? String(from + limit) : null };
}

const adapter = createCloseAdapter();

async function readAll(category: string, limit = 100, from = adapter) {
  const records: SourceRecord[] = [];
  let cursor: Record<string, unknown> | null = null;
  for (let page = 0; page < 200; page++) {
    const out = await from.list(connection, scope, category, { cursor, limit });
    records.push(...out.records);
    // The cursor is checkpointed as JSON between batches, so it has to come through that unchanged.
    cursor = out.cursor
      ? (JSON.parse(JSON.stringify(out.cursor)) as Record<string, unknown>)
      : null;
    if (out.done) return records;
  }
  throw new Error(`${category} never finished`);
}

describe('connecting a Close API key', () => {
  it('asks Close who the key belongs to, with the key as the user name, and keeps that organization', async () => {
    const calls = serve(() => ({
      id: 'user_1',
      first_name: 'Dana',
      organizations: [
        { id: 'orga_other', name: 'Old company' },
        { id: 'orga_1', name: 'Acme Roofing' },
      ],
      memberships: [{ organization_id: 'orga_1' }],
    }));
    const connected = await adapter.connectWithToken!({ token: `  ${KEY}  `, accountId: '' });
    expect(calls[0]!.url.pathname).toBe('/api/v1/me/');
    expect(calls[0]!.headers['authorization']).toBe(BASIC);
    expect(connected).toMatchObject({
      system: 'close',
      authKind: 'private_token',
      externalAccountId: 'orga_1',
      displayName: 'Acme Roofing',
      accessToken: KEY,
    });
  });

  it('says where to get a new key when Close turns this one down', async () => {
    serve(() => new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 }));
    await expect(adapter.connectWithToken!({ token: KEY, accountId: '' })).rejects.toThrow(
      /Settings → Developer → API Keys/,
    );
  });

  it('refuses two values pasted together before asking Close anything', async () => {
    const calls = serve(() => ({}));
    await expect(adapter.connectWithToken!({ token: 'one two', accountId: '' })).rejects.toThrow(
      /just the API key/,
    );
    expect(calls).toHaveLength(0);
  });
});

describe('walking a list by creation time', () => {
  // 230 calls, three or four to a second, so many pages end part way through a second.
  const calls = Array.from({ length: 230 }, (_, i) => ({
    id: `acti_${String(i).padStart(4, '0')}`,
    _type: 'Call',
    lead_id: `lead_${i % 7}`,
    contact_id: i % 5 === 0 ? null : `cont_${i % 7}`,
    direction: 'outbound',
    status: 'completed',
    disposition: 'answered',
    duration: 60,
    date_created: at(Math.floor(i / 3.5)),
  }));
  // Two calls made in the same second, a few microseconds apart: the walk must not round them together.
  calls.push(
    { ...calls[0]!, id: 'acti_close_a', date_created: at(999, 100) },
    { ...calls[0]!, id: 'acti_close_b', date_created: at(999, 104) },
  );
  // A text to a number that matches nobody in Close has no lead.
  calls.push({ ...calls[0]!, id: 'acti_nobody', lead_id: null as unknown as string });

  it.each([
    ['to the microsecond', false],
    ['to the millisecond', true],
  ])('reads every call once, however the pages fall, comparing %s', async (_, rounding) => {
    const asked = serve(({ url }) => {
      if (url.pathname === '/api/v1/contact/')
        return { data: [{ id: `cont_first_of_${url.searchParams.get('lead_id')}` }] };
      return listLike(calls, url, rounding);
    });
    const records = await readAll('calls', 25);
    const ids = records.map((r) => r.objectId);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toHaveLength(calls.length - 1);
    expect(ids).not.toContain('acti_nobody');
    const skips = asked
      .filter((a) => a.url.pathname === '/api/v1/activity/call/')
      .map((a) => Number(a.url.searchParams.get('_skip') ?? 0));
    expect(Math.max(...skips)).toBeLessThan(25);
    // A call that named no contact belongs to the first person on its lead.
    const noContact = records.find((r) => r.objectId === 'acti_0000')!;
    expect(noContact.parentObjectId).toBe('cont_first_of_lead_0');
    expect(records.find((r) => r.objectId === 'acti_0001')!.parentObjectId).toBe('cont_1');
  });

  it('waits out Close’s rate limit and carries on', async () => {
    let refused = 0;
    serve(({ url }) => {
      if (url.pathname === '/api/v1/activity/call/' && refused < 2) {
        refused += 1;
        return new Response(
          JSON.stringify({ error: { message: 'API call count exceeded', rate_reset: 0.01 } }),
          { status: 429 },
        );
      }
      if (url.pathname === '/api/v1/contact/') return { data: [{ id: 'cont_x' }] };
      return listLike(calls.slice(0, 10), url);
    });
    const records = await readAll('calls');
    expect(refused).toBe(2);
    expect(records).toHaveLength(10);
  });
});

describe('customers: leads and the people in them', () => {
  const field = {
    id: 'cf_size',
    name: 'Roof size',
    type: 'number',
    accepts_multiple_values: false,
  };
  const hidden = {
    id: 'cf_hidden',
    name: 'Zap id',
    type: 'hidden',
    accepts_multiple_values: false,
  };
  const leads = Array.from({ length: 9 }, (_, i) => ({
    id: `lead_${i}`,
    name: i === 2 ? 'Pat Lee' : `Company ${i}`,
    display_name: i === 2 ? 'Pat Lee' : `Company ${i}`,
    url: i === 0 ? 'https://company0.example' : null,
    description: i === 0 ? 'Met at the home show.' : null,
    status_id: 'stat_new',
    status_label: 'Potential',
    addresses:
      i === 0
        ? [{ address_1: '1 Main St', city: 'Austin', state: 'TX', zipcode: '78701', country: 'US' }]
        : [],
    // Leads 3, 4 and 5 were made at the same moment, which a page of two has to cut through, and 6 and 7 a
    // few microseconds apart.
    date_created: i >= 3 && i <= 5 ? at(3) : i === 6 || i === 7 ? at(6, 500 + i) : at(i),
    date_updated: at(100),
    last_communication_date: i % 2 === 0 ? at(200) : null,
    num_contacts: i === 7 ? 0 : 1,
    'custom.cf_size': i === 0 ? 2400 : null,
    'custom.cf_hidden': i === 0 ? 'zap_1' : null,
  }));
  const contacts = leads
    .filter((l) => l.id !== 'lead_7')
    .flatMap((l, i) => [
      {
        id: `cont_${l.id}_a`,
        lead_id: l.id,
        name: l.id === 'lead_2' ? 'Pat Lee' : `Person ${i}`,
        title: l.id === 'lead_0' ? 'Owner' : null,
        emails: [
          { email: `p${i}@example.com`, type: 'office', is_unsubscribed: l.id === 'lead_0' },
        ],
        phones: [{ phone: `+1512555${String(1000 + i)}`, type: 'mobile' }],
        urls: [],
        date_created: at(10 + i),
      },
      ...(l.id === 'lead_0'
        ? [
            {
              id: 'cont_lead_0_b',
              lead_id: l.id,
              name: 'Second Person',
              emails: [],
              phones: [],
              date_created: at(50),
            },
          ]
        : []),
    ]);

  const answerer =
    (rounding = false) =>
    ({ url, body }: Asked) => {
      if (url.pathname === '/api/v1/custom_field_schema/lead/') return { fields: [field, hidden] };
      if (url.pathname === '/api/v1/custom_field_schema/contact/') return { fields: [field] };
      if (url.pathname === '/api/v1/custom_field_schema/opportunity/') return { fields: [] };
      if (url.pathname === '/api/v1/user/') return { data: [], has_more: false };
      if (url.pathname === '/api/v1/data/search/')
        return searchLike({ lead: leads, contact: contacts }, body!, rounding);
      throw new Error(`Not stubbed: ${url.pathname}`);
    };
  const answer = answerer();

  it.each([
    ['to the microsecond', false],
    ['to the millisecond', true],
  ])('reads every lead once through search, two at a time, comparing %s', async (_, rounding) => {
    serve(answerer(rounding));
    const records = await readAll('contacts', 2);
    const ids = records.map((r) => r.objectId);
    expect(new Set(ids).size).toBe(ids.length);
    // Nine leads: eight with one person, one of those with two, and one with nobody (itself).
    expect(ids).toHaveLength(10);
    expect(ids).toContain('lead_7');
    const nobody = records.find((r) => r.objectId === 'lead_7')!;
    expect(nobody.payload).toMatchObject({ synthetic: true, lead: { id: 'lead_7', first: true } });
    const second = records.find((r) => r.objectId === 'cont_lead_0_b')!;
    expect((second.payload['lead'] as Record<string, unknown>)['first']).toBe(false);
    const first = records.find((r) => r.objectId === 'cont_lead_0_a')!;
    expect(first.payload['custom']).toEqual({ cf_size: 2400 });
    expect(first.payload['custom_left']).toEqual({ 'Zap id': 'zap_1' });
  });

  it('gives a thread only to people on leads that ever talked with the business', async () => {
    serve(answer);
    const records = await readAll('conversations', 3);
    const leadsTalked = new Set(records.map((r) => r.parentObjectId));
    expect([...leadsTalked].sort()).toEqual(['lead_0', 'lead_2', 'lead_4', 'lead_6', 'lead_8']);
    expect(records.every((r) => r.objectType === 'conversation')).toBe(true);
  });

  it('counts people plus the leads with nobody in them', async () => {
    serve((asked) =>
      asked.url.pathname === '/api/v1/data/search/' || asked.url.pathname.includes('custom_field')
        ? answer(asked)
        : { data: [], has_more: false },
    );
    const found: Record<string, number> = {};
    for await (const result of adapter.scan(connection, scope))
      found[result.category] = result.count;
    expect(found['contacts']).toBe(contacts.length + 1);
  });

  it('turns a person into a customer the importer takes', async () => {
    serve(answer);
    const records = await readAll('contacts');
    const fields = new Map([['cf_size', { key: 'Roof size', type: 'number' }]]);
    const [customer, note] = adapter.normalize(
      records.find((r) => r.objectId === 'cont_lead_0_a')!,
      context(fields),
    );
    expect(parseCanonical(customer!).issues).toEqual([]);
    expect(customer!.data).toMatchObject({
      fullName: 'Person 0',
      companyName: 'Company 0',
      website: 'https://company0.example',
      email: 'p0@example.com',
      phone: '+15125551000',
      tags: ['Potential'],
      customFields: { 'Roof size': 2400 },
      consent: [{ channel: 'email', state: 'opted_out' }],
      address: { line1: '1 Main St', city: 'Austin', postalCode: '78701', country: 'US' },
    });
    expect(customer!.warnings.map((w) => w.code)).toEqual(['mapping.custom_field_no_home']);
    // Their job title and the lead's description, said once on the lead's first person.
    expect(note!.source.objectType).toBe('contact_note');
    expect(note!.data['body']).toBe('Job title: Owner\n\nMet at the home show.');
    expect(parseCanonical(note!).ok).toBe(true);
  });

  it('keeps a household lead as a person with no company, and an empty lead as itself', async () => {
    serve(answer);
    const records = await readAll('contacts');
    const [pat] = adapter.normalize(
      records.find((r) => r.objectId === 'cont_lead_2_a')!,
      context(),
    );
    expect(pat!.data).toMatchObject({ fullName: 'Pat Lee', companyName: null });
    const [empty, ...rest] = adapter.normalize(
      records.find((r) => r.objectId === 'lead_7')!,
      context(),
    );
    expect(empty!.data).toMatchObject({
      fullName: 'Company 7',
      companyName: 'Company 7',
      email: null,
    });
    expect(rest).toHaveLength(0);
    expect(parseCanonical(empty!).issues).toEqual([]);
  });

  it('fetches one customer on its own the same way, for a deal that needs them', async () => {
    serve(({ url, ...rest }) => {
      if (url.pathname === '/api/v1/lead/lead_7/') return leads[7];
      return answer({ url, ...rest });
    });
    const record = await adapter.getById!(connection, scope, 'contact', 'lead_7');
    expect(record?.payload).toMatchObject({
      synthetic: true,
      lead_id: 'lead_7',
      lead: { first: true },
    });
  });
});

describe('the scan', () => {
  it('says a category the key may not read is unknown, not empty', async () => {
    serve(({ url, body }) => {
      if (url.pathname === '/api/v1/data/search/') {
        const types = JSON.stringify(body);
        if (types.includes('"activity.call"'))
          return new Response(JSON.stringify({ error: 'Forbidden' }), { status: 403 });
        return { data: [], cursor: null, count: { total: 4 } };
      }
      if (url.pathname.startsWith('/api/v1/custom_field_schema/')) return { fields: [] };
      return { data: [], has_more: false };
    });
    const found = new Map<string, InventoryResult>();
    for await (const result of adapter.scan(connection, scope)) found.set(result.category, result);
    expect(found.get('calls')).toMatchObject({ capability: 'not_available', count: 0 });
    expect(found.get('calls')!.findings?.map((f) => f.code)).toEqual(['access.scope_missing']);
    expect(found.get('opportunities')!.count).toBe(4);
    // Meetings are counted so nobody is surprised, and said to be not yet.
    expect(found.get('appointments')).toMatchObject({ capability: 'not_in_release', count: 4 });
  });
});

const record = (
  objectType: string,
  payload: Record<string, unknown>,
  parentObjectId = 'cont_1',
): SourceRecord => ({
  objectType,
  objectId: String(payload['id']),
  parentObjectId,
  sourceCreatedAt: closeDate(payload['activity_at'] ?? payload['date_created']),
  sourceUpdatedAt: closeDate(payload['date_updated']),
  payload,
});

describe('mapping activity', () => {
  it('files texts, emails and WhatsApp messages in the person’s thread, and leaves drafts out', () => {
    const [text] = adapter.normalize(
      record('message', {
        id: 'acti_sms',
        _type: 'SMS',
        direction: 'inbound',
        status: 'inbox',
        text: 'Can you come Tuesday?',
        local_phone: '+15125550000',
        remote_phone: '+15125551234',
        date_created: at(1),
        attachments: [
          {
            url: 'https://app.close.com/go/sms/1/',
            filename: 'roof.jpg',
            content_type: 'image/jpeg',
            size: 1200,
          },
        ],
      }),
      context(),
    );
    expect(parseCanonical(text!).issues).toEqual([]);
    expect(text!.data).toMatchObject({
      channel: 'sms',
      direction: 'inbound',
      status: 'received',
      fromAddress: '+15125551234',
      toAddresses: ['+15125550000'],
      media: [
        {
          url: 'https://app.close.com/go/sms/1/',
          name: 'roof.jpg',
          mime: 'image/jpeg',
          sizeBytes: 1200,
        },
      ],
    });
    expect(text!.relationships).toEqual([
      {
        category: 'conversations',
        objectType: 'conversation',
        objectId: 'cont_1',
        role: 'conversation',
        required: true,
      },
    ]);

    const [email] = adapter.normalize(
      record('message', {
        id: 'acti_email',
        _type: 'Email',
        direction: 'outgoing',
        status: 'sent',
        subject: 'Your quote',
        body_text: 'Attached.',
        sender: 'Dana Smith <dana@acme.example>',
        to: ['Pat Lee <pat@example.com>'],
        cc: ['office@example.com'],
        date_sent: '2024-02-01T10:00:00.123456',
        date_created: at(2),
        attachments: [
          { url: 'https://app.close.com/go/1/', filename: 'logo.png', inline_only: true },
        ],
      }),
      context(),
    );
    expect(parseCanonical(email!).issues).toEqual([]);
    expect(email!.data).toMatchObject({
      channel: 'email',
      direction: 'outbound',
      status: 'delivered',
      fromAddress: 'dana@acme.example',
      toAddresses: ['pat@example.com', 'office@example.com'],
      // A time Close gave with no offset is UTC, not the server's own time.
      occurredAt: '2024-02-01T10:00:00.123Z',
      media: [],
    });

    const [whatsapp] = adapter.normalize(
      record('message', {
        id: 'acti_wa',
        _type: 'WhatsAppMessage',
        direction: 'outbound',
        message_markdown: 'On my way',
        local_phone: '+15125550000',
        remote_phone: '+15125551234',
        date_created: at(3),
      }),
      context(),
    );
    expect(parseCanonical(whatsapp!).issues).toEqual([]);
    expect(whatsapp!.data).toMatchObject({
      channel: 'chat',
      channelName: 'whatsapp',
      body: 'On my way',
    });

    for (const status of ['draft', 'scheduled', 'outbox'])
      expect(
        adapter.normalize(
          record('message', { id: `acti_${status}`, _type: 'Email', status, date_created: at(4) }),
          context(),
        ),
      ).toEqual([]);
  });

  it('brings a voicemail with its recording, and the call’s note on the person', () => {
    const out = adapter.normalize(
      record('call', {
        id: 'acti_call',
        _type: 'Call',
        direction: 'inbound',
        status: 'completed',
        disposition: 'vm-left',
        duration: 0,
        voicemail_duration: 42,
        voicemail_url: 'https://api.close.com/api/v1/activity/call/acti_call/voicemail.mp3',
        local_phone: '+15125550000',
        remote_phone: '+15125551234',
        note: 'Wants a quote for gutters.',
        user_id: 'user_1',
        date_created: at(5),
      }),
      context(),
    );
    expect(out).toHaveLength(2);
    const [call, note] = out;
    expect(parseCanonical(call!).issues).toEqual([]);
    expect(call!.data).toMatchObject({
      direction: 'inbound',
      status: 'completed',
      isVoicemail: true,
      fromNumber: '+15125551234',
      toNumber: '+15125550000',
      recordingUrl: 'https://api.close.com/api/v1/activity/call/acti_call/voicemail.mp3',
      recordingSeconds: 42,
    });
    expect(note!.source.objectType).toBe('call_note');
    expect(note!.data['body']).toBe('Call note: Wants a quote for gutters.');
    expect(note!.relationships.map((r) => r.role)).toEqual(['contact', 'owner']);

    expect(
      adapter.normalize(
        record('call', { id: 'acti_ringing', status: 'in-progress', date_created: at(6) }),
        context(),
      ),
    ).toEqual([]);
  });

  it('brings a won deal in whole cents with its pipeline, and its note beside it', () => {
    const out = adapter.normalize(
      record(
        'opportunity',
        {
          id: 'oppo_1',
          lead_id: 'lead_0',
          lead_name: 'Company 0',
          customer_id: 'cont_lead_0_a',
          pipeline_id: 'pipe_1',
          status_id: 'stat_won',
          status_type: 'won',
          value: 125050,
          value_period: 'monthly',
          date_won: '2024-03-04',
          user_id: 'user_1',
          note: 'Signed after the second visit.',
          date_created: at(7),
          date_updated: at(8),
        },
        'lead_0',
      ),
      context(),
    );
    const [deal, note] = out;
    expect(parseCanonical(deal!).issues).toEqual([]);
    expect(deal!.data).toMatchObject({
      title: 'Company 0',
      valueCents: 125050,
      status: 'won',
      sourceStageId: 'stat_won',
      closedAt: '2024-03-04T12:00:00.000Z',
      expectedCloseOn: null,
    });
    expect(deal!.relationships.map((r) => [r.role, r.objectId])).toEqual([
      ['contact', 'cont_lead_0_a'],
      ['pipeline', 'pipe_1'],
      ['owner', 'user_1'],
    ]);
    expect(deal!.warnings.map((w) => w.code)).toEqual(['mapping.repeat_value']);
    expect(note!.source.objectType).toBe('opportunity_note');
    expect(parseCanonical(note!).ok).toBe(true);
  });

  it('maps pipelines by what each stage means, and fields by type', () => {
    const [pipeline] = adapter.normalize(
      {
        objectType: 'pipeline',
        objectId: 'pipe_1',
        payload: {
          id: 'pipe_1',
          name: 'Sales',
          position: 0,
          statuses: [
            { id: 'stat_a', label: 'Demo', type: 'active' },
            { id: 'stat_won', label: 'Closed', type: 'won' },
            { id: 'stat_lost', label: 'Gone quiet', type: 'lost' },
          ],
        },
      },
      context(),
    );
    expect(parseCanonical(pipeline!).issues).toEqual([]);
    expect((pipeline!.data['stages'] as { kind: string }[]).map((s) => s.kind)).toEqual([
      'open',
      'won',
      'lost',
    ]);

    const many = adapter.normalize(
      {
        objectType: 'custom_field',
        objectId: 'cf_m',
        payload: {
          id: 'cf_m',
          name: 'Services',
          type: 'choices',
          multiple: true,
          choices: ['Roof', 'Gutters'],
          position: 1,
        },
      },
      context(),
    )[0]!;
    expect(parseCanonical(many).issues).toEqual([]);
    expect(many.data).toMatchObject({
      key: 'Services',
      type: 'multi_choice',
      options: ['Roof', 'Gutters'],
    });
    const person = adapter.normalize(
      {
        objectType: 'custom_field',
        objectId: 'cf_u',
        payload: { id: 'cf_u', name: 'Setter', type: 'user' },
      },
      context(),
    )[0]!;
    expect(person.data['type']).toBe('text');
    expect(person.warnings.map((w) => w.code)).toEqual(['mapping.user_field_as_text']);
  });

  it('maps tasks and notes onto the person', () => {
    const [task] = adapter.normalize(
      record('task', {
        id: 'task_1',
        _type: 'lead',
        text: 'Call back about the estimate',
        date: '2024-04-01',
        is_complete: true,
        assigned_to: 'user_1',
        date_created: at(9),
        date_updated: at(10),
      }),
      context(),
    );
    expect(parseCanonical(task!).issues).toEqual([]);
    expect(task!.data).toMatchObject({
      title: 'Call back about the estimate',
      doneAt: closeDate(at(10))!.toISOString(),
    });
    const [note] = adapter.normalize(
      record('note', {
        id: 'acti_note',
        _type: 'Note',
        title: 'Site visit',
        note: 'Two layers of shingles.',
        date_created: at(11),
      }),
      context(),
    );
    expect(parseCanonical(note!).issues).toEqual([]);
    expect(note!.data['body']).toBe('Site visit\n\nTwo layers of shingles.');
    expect(
      adapter.normalize(record('note', { id: 'acti_empty', date_created: at(12) }), context()),
    ).toEqual([]);
  });
});

describe('files', () => {
  it('sends the key to Close and nowhere it sends us on to', () => {
    expect(
      adapter.mediaAuth!(
        connection,
        scope,
        'https://api.close.com/api/v1/activity/call/1/recording.mp3',
      ),
    ).toEqual({
      authorization: BASIC,
    });
    expect(adapter.mediaAuth!(connection, scope, 'https://app.close.com/go/1/')).toEqual({
      authorization: BASIC,
    });
    expect(
      adapter.mediaAuth!(connection, scope, 'https://s3.amazonaws.com/close-recordings/1.mp3'),
    ).toEqual({});
    expect(adapter.mediaAuth!(connection, scope, 'not a link')).toEqual({});
  });
});

describe('Close’s times', () => {
  it('reads a time with no offset as UTC and keeps microseconds apart', () => {
    expect(closeDate('2022-09-26T15:08:03.402869')!.toISOString()).toBe('2022-09-26T15:08:03.402Z');
    expect(
      micros('2024-01-01T00:00:00.000104+00:00')! - micros('2024-01-01T00:00:00.000100+00:00')!,
    ).toBe(4);
    expect(micros('2024-01-01T01:00:00+01:00')).toBe(micros('2024-01-01T00:00:00Z'));
  });
});

describe('waiting on Close', () => {
  it('hands a long wait to the engine rather than holding the batch', async () => {
    serve(
      () =>
        new Response(JSON.stringify({ error: { message: 'Slow down', rate_reset: 120 } }), {
          status: 429,
        }),
    );
    const error = await adapter
      .list(connection, scope, 'calls', { cursor: null, limit: 10 })
      .catch((e: unknown) => e);
    expect(isSourceRateLimit(error)).toBe(true);
    expect((error as { retryAfterMs: number }).retryAfterMs).toBe(120_000);
  });

  it('says to try again in a minute when connecting while Close is busy', async () => {
    serve(() => new Response('', { status: 429, headers: { 'retry-after': '90' } }));
    await expect(adapter.connectWithToken!({ token: KEY, accountId: '' })).rejects.toThrow(
      /Try again in a minute/,
    );
  });
});

describe('deals’ own custom fields', () => {
  const dealField = {
    id: 'cf_source',
    name: 'Deal source',
    type: 'choices',
    choices: ['Web', 'Referral'],
  };
  const shared = { id: 'cf_shared', name: 'Region', type: 'text' };

  it('stages a deal’s fields as fields on leads, under ids of their own', async () => {
    serve(({ url }) => {
      if (url.pathname === '/api/v1/custom_field_schema/lead/') return { fields: [shared] };
      if (url.pathname === '/api/v1/custom_field_schema/contact/') return { fields: [] };
      if (url.pathname === '/api/v1/custom_field_schema/opportunity/')
        return { fields: [dealField, shared] };
      throw new Error(`Not stubbed: ${url.pathname}`);
    });
    const fresh = createCloseAdapter();
    const records = await readAll('custom_fields', 100, fresh);
    expect(records.map((r) => r.objectId)).toEqual([
      'cf_shared',
      'opportunity:cf_source',
      'opportunity:cf_shared',
    ]);
    expect(records[1]!.payload).toMatchObject({
      fieldKey: 'Deal source',
      dataType: 'choice',
      appliesTo: 'lead',
    });
    const [field] = fresh.normalize(records[1]!, context());
    expect(parseCanonical(field!).issues).toEqual([]);
    expect(field!.data).toMatchObject({ key: 'Deal source', appliesTo: 'lead', type: 'choice' });
    const [onCustomer] = adapter.normalize(records[0]!, context());
    expect(onCustomer!.data['appliesTo']).toBe('contact');
  });

  it('puts a deal’s values on the lead here, by the field’s key', async () => {
    serve(({ url }) => {
      if (url.pathname === '/api/v1/custom_field_schema/opportunity/')
        return { fields: [dealField] };
      if (url.pathname === '/api/v1/user/') return { data: [], has_more: false };
      return listLike(
        [
          {
            id: 'oppo_9',
            lead_id: 'lead_9',
            contact_id: 'cont_9',
            lead_name: 'Company 9',
            pipeline_id: 'pipe_1',
            status_id: 'stat_a',
            status_type: 'active',
            value: 5000,
            'custom.cf_source': 'Referral',
            date_created: at(1),
          },
        ],
        url,
      );
    });
    // A fresh reader: Close's field lists and each lead's first person are remembered for a while.
    const fresh = createCloseAdapter();
    const [record] = await readAll('opportunities', 100, fresh);
    expect(record!.payload['custom']).toEqual({ cf_source: 'Referral' });
    expect(Object.keys(record!.payload).some((k) => k.startsWith('custom.'))).toBe(false);
    const fields = new Map([['opportunity:cf_source', { key: 'Deal source', type: 'choice' }]]);
    const [deal] = adapter.normalize(record!, context(fields));
    expect(parseCanonical(deal!).issues).toEqual([]);
    expect(deal!.data['customFields']).toEqual({ 'Deal source': 'Referral' });
    // Custom fields not ticked: the values stay behind, said once.
    const [bare] = adapter.normalize(record!, context());
    expect(bare!.data['customFields']).toEqual({});
    expect(bare!.warnings.map((w) => w.code)).toEqual(['mapping.unknown_custom_field']);
  });
});

describe('files kept on a lead', () => {
  const files = [
    {
      id: 'file_contract',
      lead_id: 'lead_1',
      name: 'contract.pdf',
      content_type: 'application/pdf',
      size: 48_213,
      download_url: 'https://app.close.com/go/file/file_contract/',
      last_object_type: 'lead',
      date_created: at(3),
    },
    {
      id: 'file_photo',
      lead_id: 'lead_2',
      name: 'roof.jpg',
      content_type: 'image/jpeg',
      size: 1200,
      download_url: 'https://app.close.com/go/file/file_photo/',
      last_object_type: 'activity.note',
      date_created: at(2),
    },
    {
      // Sent on an email: it comes with that email instead.
      id: 'file_attached',
      lead_id: 'lead_1',
      name: 'quote.pdf',
      download_url: 'https://app.close.com/go/file/file_attached/',
      last_object_type: 'activity.email',
      date_created: at(1),
    },
  ];

  it('brings each file once, on the lead’s first person, and leaves message attachments to their messages', async () => {
    serve(({ url, body }) => {
      if (url.pathname === '/api/v1/data/search/') return searchLike({ lead_file: files }, body!);
      if (url.pathname === '/api/v1/contact/')
        return url.searchParams.get('lead_id') === 'lead_1'
          ? { data: [{ id: 'cont_1' }] }
          : { data: [] };
      throw new Error(`Not stubbed: ${url.pathname}`);
    });
    const fresh = createCloseAdapter();
    const records = await readAll('files', 1, fresh);
    expect(records.map((r) => [r.objectId, r.parentObjectId])).toEqual([
      ['file_contract', 'cont_1'],
      // A lead with nobody on it: the lead itself is the customer.
      ['file_photo', 'lead_2'],
    ]);
    const [file] = adapter.normalize(records[0]!, context());
    expect(parseCanonical(file!).issues).toEqual([]);
    expect(file!.category).toBe('files');
    expect(file!.data).toMatchObject({
      url: 'https://app.close.com/go/file/file_contract/',
      name: 'contract.pdf',
      mime: 'application/pdf',
      sizeBytes: 48_213,
    });
    expect(file!.relationships).toEqual([
      {
        category: 'contacts',
        objectType: 'contact',
        objectId: 'cont_1',
        role: 'contact',
        required: true,
      },
    ]);
    // The key goes with the download, because the link is Close's own.
    expect(adapter.mediaAuth!(connection, scope, String(file!.data['url']))).toEqual({
      authorization: BASIC,
    });
  });
});
