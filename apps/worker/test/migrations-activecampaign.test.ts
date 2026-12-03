/**
 * Reading ActiveCampaign, against a stand-in that answers the way its v3 API is documented to.
 *
 * No database: the adapter is the only thing under test, and `fetch` is the stand-in. What it holds is one
 * small account with something of everything: a contact on a tag, two lists and an account, custom fields on
 * contacts, deals and accounts with values on each, a deal that names only its account, tasks and notes on
 * contacts, deals, accounts and other tasks, a draft note and a note on an activity entry (both left out), and
 * 45 contacts so the walk takes three pages.
 */
import {
  parseCanonical,
  SourceRateLimitError,
  type CanonicalEnvelope,
  type MappingContext,
  type SourceConnection,
  type SourceRecord,
  type SourceScope,
} from '@hfos/core/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiHostOf, createActiveCampaignAdapter } from '../src/migrations/adapters/activecampaign';

const waits: number[] = [];
const adapter = createActiveCampaignAdapter({
  requestsPerSecond: Number.POSITIVE_INFINITY,
  sleep: async (ms) => {
    waits.push(ms);
  },
});

const HOST = 'acme.api-us1.com';
const connection: SourceConnection = {
  id: 'conn_1',
  system: 'activecampaign',
  installKind: 'location',
  authKind: 'private_token',
  externalAccountId: HOST,
  scopes: [],
  accessToken: 'ac-not-a-real-key',
  refreshToken: null,
  expiresAt: null,
};
const scope: SourceScope = { externalScopeId: HOST, name: 'acme' };

const at = (day: number) => new Date(Date.UTC(2021, 0, day, 15)).toISOString();

// ---------- the account ----------

const users = [{ id: '1', firstName: 'Dana', lastName: 'Ray', email: 'dana@acme.test', phone: '' }];
const fields = [
  {
    id: '1',
    title: 'Unit model',
    type: 'text',
    perstag: 'UNIT_MODEL',
    ordernum: '1',
    isrequired: '0',
  },
  {
    id: '2',
    title: 'Services',
    type: 'listbox',
    perstag: 'SERVICES',
    ordernum: '2',
    isrequired: '1',
  },
];
const fieldOptions = [
  { id: '9', field: '2', value: 'Gutters', label: 'Gutters', orderid: '2' },
  { id: '8', field: '2', value: 'Roofing', label: 'Roofing', orderid: '1' },
];
const tags = [
  { id: '10', tag: 'VIP', tagType: 'contact' },
  { id: '11', tag: 'An email template’s tag', tagType: 'template' },
];
const lists = [
  { id: '5', name: 'Newsletter', channel: 'email' },
  { id: '6', name: 'Text alerts', channel: 'sms' },
];
const contacts = Array.from({ length: 45 }, (_, k) => ({
  id: String(k + 1),
  firstName: k === 0 ? 'bobby' : `Customer`,
  lastName: k === 0 ? 'barber' : String(k + 1),
  email: `c${k + 1}@example.test`,
  phone: k === 0 ? '+15125550101' : '',
  cdate: at(1),
  udate: at(2),
  deleted: '0',
  orgname: k === 0 ? 'Acme Roofing' : '',
  sms_consent: k === 3 ? '1' : null,
  sms_consent_updated_at: k === 3 ? at(3) : null,
  // Only the first has an account link; the rest say so, and are not asked about it.
  accountContacts: k === 0 ? ['77'] : [],
}));
const contactTags: Record<string, { contact: string; tag: string }[]> = {
  '1': [{ contact: '1', tag: '10' }],
};
const contactLists: Record<string, { contact: string; list: string; status: string }[]> = {
  '1': [{ contact: '1', list: '5', status: '1' }],
  '2': [{ contact: '2', list: '5', status: '2' }],
  '3': [{ contact: '3', list: '6', status: '2' }],
};
const fieldValues = [
  { id: '1', contact: '1', field: '1', value: 'X100' },
  { id: '2', contact: '1', field: '2', value: '||Roofing||Gutters||' },
  { id: '3', contact: '30', field: '1', value: 'X200' },
];
const accounts = [{ id: '7', name: 'Acme Roofing', accountUrl: 'https://acme.test' }];
const dealFields = [
  {
    id: '1',
    fieldLabel: 'Forecast',
    fieldType: 'date',
    fieldOptions: null,
    personalization: 'FORECAST',
    isRequired: 0,
    displayOrder: 1,
  },
  {
    id: '2',
    fieldLabel: 'Trades',
    fieldType: 'multiselect',
    fieldOptions: ['Roof', 'Siding'],
    personalization: '',
    isRequired: 1,
    displayOrder: 2,
  },
];
const accountFields = [
  {
    id: '1',
    fieldLabel: 'Credit limit',
    fieldType: 'currency',
    fieldOptions: null,
    personalization: 'CREDIT_LIMIT',
    displayOrder: 1,
  },
];
const dealValues = [
  { id: '1', dealId: '100', customFieldId: 1, fieldValue: '2026-12-20' },
  { id: '2', dealId: '100', customFieldId: 2, fieldValue: ['Roof', 'Siding'] },
  { id: '3', dealId: '101', customFieldId: 1, fieldValue: '' },
];
const accountValues = [{ id: '1', accountId: '7', customFieldId: 1, fieldValue: 250000 }];
const accountContacts = [{ id: '77', account: '7', contact: '1', jobTitle: 'Owner' }];
const dealGroups = [{ id: '1', title: 'Sales', stages: ['2', '1'] }];
const dealStages = [
  { id: '2', group: '1', title: 'Won it', order: '2' },
  { id: '1', group: '1', title: 'New', order: '1' },
];
const deals = [
  {
    id: '100',
    title: 'Roof job',
    value: '45678',
    currency: 'usd',
    status: '1',
    contact: '1',
    account: '7',
    group: '1',
    stage: '2',
    owner: '1',
    cdate: at(4),
    mdate: at(9),
    description: '<p>Whole roof, <b>slate</b>.</p>',
  },
  {
    id: '101',
    title: 'Account only',
    value: '1000',
    currency: 'cad',
    status: '0',
    contact: '0',
    account: '7',
    group: '1',
    stage: '1',
    owner: '1',
    cdate: at(5),
    mdate: at(6),
    description: '',
  },
];
const dealTasks = [
  {
    id: '200',
    title: 'Call back',
    reltype: 'Subscriber',
    relid: '1',
    status: '0',
    duedate: '2026-12-10T15:00:00-06:00',
    assignee: '1',
    cdate: at(6),
    udate: at(6),
  },
  {
    id: '201',
    title: 'Send quote',
    reltype: 'Deal',
    relid: '100',
    status: '1',
    note: '<p>Quote <b>sent</b></p>',
    cdate: at(7),
    udate: at(8),
  },
];
const notes = [
  {
    id: '300',
    note: 'Likes mornings',
    reltype: 'Subscriber',
    relid: '1',
    userid: '1',
    cdate: at(3),
    is_draft: '0',
  },
  {
    id: '301',
    note: 'About the account',
    reltype: 'CustomerAccount',
    relid: '7',
    userid: '1',
    cdate: at(3),
    is_draft: '0',
  },
  {
    id: '302',
    note: 'Wants slate',
    reltype: 'Deal',
    relid: '100',
    userid: '1',
    cdate: at(4),
    is_draft: '0',
  },
  {
    id: '303',
    note: 'Half written',
    reltype: 'Subscriber',
    relid: '2',
    userid: '1',
    cdate: at(4),
    is_draft: '1',
  },
  {
    id: '304',
    note: 'Sent by email',
    reltype: 'DealTask',
    relid: '201',
    userid: '1',
    cdate: at(8),
    is_draft: '0',
  },
  {
    id: '305',
    note: 'On an email they opened',
    reltype: 'Activity',
    relid: '900',
    userid: '1',
    cdate: at(8),
    is_draft: '0',
  },
];

/** A list answered the documented way: `limit` and `offset`, and the total as a string under `meta`. */
const paged = (
  url: URL,
  key: string,
  all: readonly unknown[],
  extra: Record<string, unknown> = {},
) => {
  const limit = Math.min(Number(url.searchParams.get('limit') ?? 20), 100);
  const offset = Number(url.searchParams.get('offset') ?? 0);
  return {
    [key]: all.slice(offset, offset + limit),
    meta: { total: String(all.length) },
    ...extra,
  };
};

function account(url: URL): unknown {
  expect(url.host).toBe(HOST);
  const path = url.pathname.replace(/^\/api\/3/, '');
  const q = url.searchParams;
  let m: RegExpMatchArray | null;
  if (path === '/users/me') return { user: users[0] };
  if (path === '/users') return paged(url, 'users', users);
  if (path === '/fields') return paged(url, 'fields', fields, { fieldOptions });
  if (path === '/tags') return paged(url, 'tags', tags);
  if (path === '/lists') return paged(url, 'lists', lists);
  if (path === '/accounts') return paged(url, 'accounts', accounts);
  if (path === '/contacts') {
    const after = Number(q.get('id_greater') ?? 0);
    const limit = Number(q.get('limit') ?? 20);
    const rest = contacts.filter((c) => Number(c.id) > after);
    return { contacts: rest.slice(0, limit), meta: { total: String(rest.length) } };
  }
  if ((m = path.match(/^\/contacts\/(\d+)\/contactTags$/)))
    return { contactTags: contactTags[m[1]!] ?? [] };
  if ((m = path.match(/^\/contacts\/(\d+)\/contactLists$/)))
    return { contactLists: contactLists[m[1]!] ?? [] };
  if (path === '/fieldValues') {
    const wanted = new Set(q.getAll('contacts[]'));
    return paged(
      url,
      'fieldValues',
      fieldValues.filter((v) => wanted.has(v.contact)),
    );
  }
  if (path === '/accountContacts') {
    const contact = q.get('filters[contact]');
    const acct = q.get('filters[account]');
    return paged(
      url,
      'accountContacts',
      accountContacts.filter(
        (a) => (!contact || a.contact === contact) && (!acct || a.account === acct),
      ),
    );
  }
  if (path === '/dealGroups') return paged(url, 'dealGroups', dealGroups, { dealStages });
  if (path === '/dealStages') return paged(url, 'dealStages', dealStages);
  if (path === '/deals') return paged(url, 'deals', deals);
  if ((m = path.match(/^\/deals\/(\d+)$/))) return { deal: deals.find((d) => d.id === m![1]) };
  if (path === '/dealTasks') return paged(url, 'dealTasks', dealTasks);
  if ((m = path.match(/^\/dealTasks\/(\d+)$/)))
    return { dealTask: dealTasks.find((t) => t.id === m![1]) };
  if (path === '/notes') {
    const reltype = q.get('filters[reltype]');
    return paged(url, 'notes', reltype ? notes.filter((n) => n.reltype === reltype) : notes);
  }
  if (path === '/automations') return paged(url, 'automations', [{ id: '1' }, { id: '2' }]);
  if (path === '/dealCustomFieldMeta') return paged(url, 'dealCustomFieldMeta', dealFields);
  if (path === '/accountCustomFieldMeta')
    return paged(url, 'accountCustomFieldMeta', accountFields);
  if (path === '/dealCustomFieldData')
    return paged(
      url,
      'dealCustomFieldData',
      dealValues.filter((v) => v.dealId === q.get('filters[dealId]')),
    );
  if (path === '/accountCustomFieldData')
    return paged(
      url,
      'accountCustomFieldData',
      accountValues.filter((v) => v.accountId === q.get('filters[customerAccountId]')),
    );
  return new Response('{"message":"No Result found"}', { status: 404 });
}

/** Every request the adapter made, and one answer for each. */
function serve(
  answer: (url: URL, init?: RequestInit) => unknown,
): { url: URL; init?: RequestInit }[] {
  const calls: { url: URL; init?: RequestInit }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL, init?: RequestInit) => {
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

async function readAll(category: string, reader = adapter) {
  const records: SourceRecord[] = [];
  let cursor: Record<string, unknown> | null = null;
  let pages = 0;
  for (;;) {
    const page = await reader.list(connection, scope, category, { cursor, limit: 100 });
    pages += 1;
    records.push(...page.records);
    if (page.done || !page.cursor) return { records, pages };
    cursor = page.cursor;
    if (pages > 50) throw new Error('never finished');
  }
}

const context = (customFields: MappingContext['customFields'] = new Map()): MappingContext => ({
  locationId: HOST,
  installationId: '00000000-0000-4000-8000-000000000001',
  adapterVersion: adapter.adapterVersion,
  timezone: 'America/Chicago',
  defaultCountry: 'US',
  customFields,
});

/** Normalized, and checked against the canonical shapes the importers read. */
function shape(record: SourceRecord, ctx = context()): CanonicalEnvelope {
  const [envelope] = adapter.normalize(record, ctx);
  expect(envelope).toBeDefined();
  const checked = parseCanonical(envelope!);
  expect(checked.issues).toEqual([]);
  return { ...envelope!, data: checked.data };
}

afterEach(() => {
  vi.unstubAllGlobals();
  waits.length = 0;
});

describe('the API URL a business pastes', () => {
  it('is read as the account’s own address, however it was copied', () => {
    expect(apiHostOf('https://acme.api-us1.com')).toBe(HOST);
    expect(apiHostOf('  https://ACME.api-us1.com/api/3/  ')).toBe(HOST);
    expect(apiHostOf('acme.api-us1.com')).toBe(HOST);
    expect(apiHostOf('https://acme.activehosted.com/app/contacts')).toBe('acme.activehosted.com');
  });

  it('is refused when it points anywhere ActiveCampaign does not', () => {
    for (const bad of [
      '',
      'https://example.com',
      'https://acme.api-us1.com.evil.test',
      'https://user:pass@acme.api-us1.com',
      'https://acme.api-us1.com:8443',
      'http://169.254.169.254/latest',
      'ftp://acme.api-us1.com',
      'not a url at all',
    ])
      expect(apiHostOf(bad), bad).toBeNull();
  });
});

describe('connecting with the API URL and key', () => {
  it('proves the pair against the account before anything is kept', async () => {
    const calls = serve(account);
    const made = await adapter.connectWithToken!({
      token: ' ac-not-a-real-key ',
      accountId: 'https://acme.api-us1.com/',
    });
    expect(made).toMatchObject({
      system: 'activecampaign',
      authKind: 'private_token',
      installKind: 'location',
      externalAccountId: HOST,
      displayName: 'acme',
      accessToken: 'ac-not-a-real-key',
      scopes: [],
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url.toString()).toBe('https://acme.api-us1.com/api/3/users/me');
    expect((calls[0]!.init?.headers as Record<string, string>)['api-token']).toBe(
      'ac-not-a-real-key',
    );
  });

  it('refuses an address that is not ActiveCampaign’s without sending the key anywhere', async () => {
    const calls = serve(account);
    await expect(
      adapter.connectWithToken!({ token: 'ac-key', accountId: 'https://intranet.local' }),
    ).rejects.toThrow(/isn’t an ActiveCampaign API URL/);
    expect(calls).toHaveLength(0);
  });

  it('says plainly when ActiveCampaign does not accept the key', async () => {
    serve(() => new Response('{"message":"No Result found"}', { status: 403 }));
    await expect(adapter.connectWithToken!({ token: 'ac-wrong', accountId: HOST })).rejects.toThrow(
      /didn’t accept that API key/,
    );
  });

  it('is one account, one business', async () => {
    expect(await adapter.discoverScopes(connection)).toEqual([
      { externalScopeId: HOST, name: 'acme' },
    ]);
  });
});

describe('reading contacts', () => {
  it('walks every contact by id, twenty to a page, with its tags, lists, values and account', async () => {
    const calls = serve(account);
    const { records, pages } = await readAll('contacts');
    expect(records.map((r) => r.objectId)).toEqual(contacts.map((c) => c.id));
    expect(pages).toBe(3);
    const walks = calls.filter((c) => c.url.pathname === '/api/3/contacts');
    expect(walks.map((c) => c.url.searchParams.get('id_greater'))).toEqual(['0', '20', '40']);
    expect(walks.every((c) => c.url.searchParams.get('orders[id]') === 'ASC')).toBe(true);
    // Account links asked about only for the contact that has one.
    expect(calls.filter((c) => c.url.pathname === '/api/3/accountContacts')).toHaveLength(1);
    // The values for a page asked for at once.
    const valueAsks = calls.filter((c) => c.url.pathname === '/api/3/fieldValues');
    expect(valueAsks).toHaveLength(3);
    expect(valueAsks[0]!.url.searchParams.getAll('contacts[]')).toHaveLength(20);

    const first = records[0]!;
    expect(first.payload).toMatchObject({
      __tags: ['VIP'],
      __lists: [{ id: '5', name: 'Newsletter', channel: 'email', status: '1' }],
      __accountId: '7',
      __jobTitle: 'Owner',
    });
  });

  it('turns a contact into a customer, its lists into tags and its unsubscribes into a no', async () => {
    serve(account);
    const { records } = await readAll('contacts');
    const fieldsHere = new Map([
      ['1', { key: 'UNIT_MODEL', type: 'text' }],
      ['2', { key: 'SERVICES', type: 'listbox' }],
    ]);
    const bobby = shape(records[0]!, context(fieldsHere));
    expect(bobby.data).toMatchObject({
      firstName: 'Bobby',
      lastName: 'Barber',
      email: 'c1@example.test',
      phone: '+15125550101',
      companyName: 'Acme Roofing',
      tags: ['VIP', 'List: Newsletter'],
      customFields: { UNIT_MODEL: 'X100', SERVICES: ['Roofing', 'Gutters'] },
    });
    expect(bobby.relationships).toEqual([
      {
        category: 'companies',
        objectType: 'company',
        objectId: '7',
        role: 'company',
        required: false,
      },
    ]);
    expect(bobby.extensions).toMatchObject({ activecampaign: { jobTitle: 'Owner' } });
    expect(bobby.warnings).toEqual([]);

    const consentOf = (e: CanonicalEnvelope, channel: string) =>
      (e.data['consent'] as { channel: string; state: string }[]).find((c) => c.channel === channel)
        ?.state;
    expect(consentOf(bobby, 'email')).toBe('unknown');
    // Unsubscribed from the one email list they were on.
    expect(consentOf(shape(records[1]!), 'email')).toBe('opted_out');
    expect(shape(records[1]!).data['tags']).toEqual([]);
    // Unsubscribed from the text list: no texts, and email untouched.
    expect(consentOf(shape(records[2]!), 'sms')).toBe('opted_out');
    expect(consentOf(shape(records[2]!), 'email')).toBe('unknown');
    // Agreed to marketing texts, and said when.
    expect(consentOf(shape(records[3]!), 'sms')).toBe('opted_in');
  });

  it('leaves custom info out, said once, when Custom fields was not ticked', async () => {
    serve(account);
    const { records } = await readAll('contacts');
    const bobby = shape(records[0]!);
    expect(bobby.data['customFields']).toEqual({});
    expect(bobby.warnings.map((w) => w.code)).toContain('mapping.unknown_custom_field');
  });
});

describe('reading the rest', () => {
  it('brings the team', async () => {
    serve(account);
    const { records } = await readAll('users');
    expect(shape(records[0]!).data).toMatchObject({ firstName: 'Dana', email: 'dana@acme.test' });
  });

  it('brings contact, deal and account fields with their choices, keyed the way their values are', async () => {
    serve(account);
    const { records } = await readAll('custom_fields');
    expect(records.map((r) => r.objectId)).toEqual(['1', '2', 'deal-1', 'deal-2', 'account-1']);
    // What the engine reads back off the staged copy to match a value to its field.
    expect(records[1]!.payload).toMatchObject({ fieldKey: 'SERVICES', dataType: 'listbox' });
    expect(records[3]!.payload).toMatchObject({ fieldKey: 'Trades', dataType: 'multiselect' });
    expect(shape(records[0]!).data['appliesTo']).toBe('contact');
    expect(shape(records[2]!).data).toMatchObject({
      name: 'Forecast',
      key: 'FORECAST',
      type: 'date',
      appliesTo: 'lead',
      required: false,
    });
    expect(shape(records[3]!).data).toMatchObject({
      name: 'Trades',
      type: 'multi_choice',
      options: ['Roof', 'Siding'],
      required: true,
      position: 2,
      appliesTo: 'lead',
    });
    expect(shape(records[4]!).data).toMatchObject({
      name: 'Credit limit',
      key: 'CREDIT_LIMIT',
      type: 'money',
      appliesTo: 'company',
    });
    expect(shape(records[0]!).data).toMatchObject({
      name: 'Unit model',
      key: 'UNIT_MODEL',
      type: 'text',
    });
    expect(shape(records[1]!).data).toMatchObject({
      name: 'Services',
      key: 'SERVICES',
      type: 'multi_choice',
      options: ['Roofing', 'Gutters'],
      required: true,
    });
  });

  it('reads no deal or account fields from a plan that has none, and carries on', async () => {
    serve((url) =>
      url.pathname.endsWith('CustomFieldMeta') ? new Response('{}', { status: 403 }) : account(url),
    );
    const { records } = await readAll('custom_fields');
    expect(records.map((r) => r.objectId)).toEqual(['1', '2']);
  });

  it('brings tags, then each list as a tag, and no template tags', async () => {
    serve(account);
    const { records } = await readAll('tags');
    expect(records.map((r) => r.objectId)).toEqual(['tag-10', 'list-5', 'list-6']);
    expect(records.map((r) => shape(r).data['name'])).toEqual([
      'VIP',
      'List: Newsletter',
      'List: Text alerts',
    ]);
  });

  const fieldsHere = new Map([
    ['deal-1', { key: 'FORECAST', type: 'date' }],
    ['deal-2', { key: 'Trades', type: 'multiselect' }],
    ['account-1', { key: 'CREDIT_LIMIT', type: 'currency' }],
  ]);

  it('brings accounts as companies, with their custom values, money in dollars', async () => {
    const calls = serve(account);
    const { records } = await readAll('companies');
    const acme = shape(records[0]!, context(fieldsHere));
    expect(acme.data).toMatchObject({
      name: 'Acme Roofing',
      website: 'https://acme.test',
      customFields: { CREDIT_LIMIT: 2500 },
    });
    expect(acme.warnings).toEqual([]);
    expect(
      calls
        .filter((c) => c.url.pathname === '/api/3/accountCustomFieldData')
        .map((c) => c.url.searchParams.get('filters[customerAccountId]')),
    ).toEqual(['7']);
    // Custom fields not ticked: the values stay behind, said once.
    expect(shape(records[0]!).data['customFields']).toEqual({});
    expect(shape(records[0]!).warnings.map((w) => w.code)).toEqual([
      'mapping.unknown_custom_field',
    ]);
  });

  it('asks for no record’s values when the account has no fields of that kind', async () => {
    const calls = serve((url) =>
      url.pathname.endsWith('CustomFieldMeta') ? paged(url, 'none', []) : account(url),
    );
    // Its own reader: the shared one remembers that the account above has fields.
    const fresh = createActiveCampaignAdapter({ requestsPerSecond: Number.POSITIVE_INFINITY });
    await readAll('companies', fresh);
    await readAll('opportunities', fresh);
    expect(calls.filter((c) => c.url.pathname.endsWith('CustomFieldData'))).toEqual([]);
  });

  it('brings pipelines with their stages in order', async () => {
    serve(account);
    const { records } = await readAll('pipelines');
    expect(shape(records[0]!).data).toMatchObject({
      name: 'Sales',
      stages: [
        { name: 'New', kind: 'open', position: 0, sourceId: '1' },
        { name: 'Won it', kind: 'won', position: 1, sourceId: '2' },
      ],
    });
  });

  it('brings deals as leads, in cents, won or open, on their contact and account', async () => {
    const calls = serve(account);
    const { records } = await readAll('opportunities');
    const won = shape(records[0]!, context(fieldsHere));
    expect(won.data).toMatchObject({
      title: 'Roof job',
      valueCents: 45678,
      status: 'won',
      sourceStageId: '2',
      closedAt: at(9),
      customFields: { FORECAST: '2026-12-20', Trades: ['Roof', 'Siding'] },
    });
    expect(won.relationships.map((r) => [r.role, r.objectId])).toEqual([
      ['contact', '1'],
      ['company', '7'],
      ['pipeline', '1'],
      ['owner', '1'],
    ]);
    // Only an account named: it goes on that company, and nobody is guessed at.
    const onAccount = shape(records[1]!, context(fieldsHere));
    expect(onAccount.data).toMatchObject({
      valueCents: 1000,
      status: 'open',
      closedAt: null,
      customFields: {},
    });
    expect(onAccount.relationships.map((r) => [r.role, r.objectId])).toEqual([
      ['company', '7'],
      ['pipeline', '1'],
      ['owner', '1'],
    ]);
    expect(onAccount.warnings.map((w) => w.code)).toEqual(['mapping.lead_currency']);
    expect(calls.filter((c) => c.url.pathname === '/api/3/accountContacts')).toEqual([]);
    expect(
      calls
        .filter((c) => c.url.pathname === '/api/3/dealCustomFieldData')
        .map((c) => c.url.searchParams.get('filters[dealId]')),
    ).toEqual(['100', '101']);
  });

  it('never takes another deal’s values for this one’s, when a filter is ignored', async () => {
    serve((url) =>
      url.pathname === '/api/3/dealCustomFieldData'
        ? paged(url, 'dealCustomFieldData', dealValues)
        : account(url),
    );
    const { records } = await readAll('opportunities');
    expect(records[0]!.payload['__fieldValues']).toEqual([
      { field: 'deal-1', value: '2026-12-20' },
      { field: 'deal-2', value: ['Roof', 'Siding'] },
    ]);
    expect(records[1]!.payload['__fieldValues']).toEqual([{ field: 'deal-1', value: '' }]);
  });

  it('brings tasks, notes and the words on deals, each on what it is about', async () => {
    serve(account);
    const { records } = await readAll('tasks');
    expect(records.map((r) => `${r.objectType}:${r.objectId}`)).toEqual([
      'task:200',
      'task:201',
      'note:300',
      'note:301',
      'note:302',
      // 303 is a draft and 305 is on an activity entry: neither comes.
      'note:304',
      'deal_description:100',
    ]);
    const byId = new Map(records.map((r) => [`${r.objectType}:${r.objectId}`, shape(r)]));
    const contactOf = (e: CanonicalEnvelope) =>
      e.relationships.find((r) => r.role === 'contact')?.objectId;
    const onWhat = (e: CanonicalEnvelope) =>
      e.relationships.filter((r) => r.role !== 'owner').map((r) => [r.role, r.objectId]);
    expect(onWhat(byId.get('task:200')!)).toEqual([['contact', '1']]);
    expect(byId.get('task:200')!.relationships[0]!.required).toBe(true);
    // On a deal: the lead, its customer and its company.
    expect(onWhat(byId.get('task:201')!)).toEqual([
      ['contact', '1'],
      ['lead', '100'],
      ['company', '7'],
    ]);
    expect(byId.get('task:201')!.relationships.find((r) => r.role === 'lead')).toMatchObject({
      category: 'opportunities',
      objectType: 'deal',
    });
    // On an account: the company.
    expect(onWhat(byId.get('note:301')!)).toEqual([['company', '7']]);
    expect(byId.get('note:301')!.data['body']).toBe('About the account');
    expect(onWhat(byId.get('deal_description:100')!)).toEqual([
      ['contact', '1'],
      ['lead', '100'],
      ['company', '7'],
    ]);
    expect(byId.get('task:200')!.data).toMatchObject({ title: 'Call back', doneAt: null });
    expect(byId.get('task:200')!.data['dueAt']).toBe('2026-12-10T21:00:00.000Z');
    expect(byId.get('task:201')!.data).toMatchObject({
      title: 'Send quote',
      notes: 'On the lead “Roof job”.\n\nQuote sent',
      doneAt: at(8),
    });
    expect(contactOf(byId.get('task:201')!)).toBe('1');
    expect(byId.get('note:302')!.data['body']).toBe('On the lead “Roof job”.\n\nWants slate');
    // A note on a task goes where the task does.
    expect(contactOf(byId.get('note:304')!)).toBe('1');
    expect(byId.get('note:304')!.data['body']).toBe('On the lead “Roof job”.\n\nSent by email');
    expect(byId.get('deal_description:100')!.data['body']).toBe(
      'About the lead “Roof job”:\n\nWhole roof, slate.',
    );
    expect(byId.get('deal_description:100')!.canonicalType).toBe('note');
  });
});

describe('reading the account honestly', () => {
  it('counts what is there, and says what will not come across as it was', async () => {
    serve(account);
    const found = [];
    for await (const r of adapter.scan(connection, scope)) found.push(r);
    const by = new Map(found.map((r) => [r.category, r]));
    expect(by.get('contacts')).toMatchObject({
      count: 45,
      countQuality: 'complete',
      capability: 'ready',
    });
    expect(by.get('tags')).toMatchObject({ count: 4 });
    // Two on contacts, two on deals and one on accounts.
    expect(by.get('custom_fields')).toMatchObject({ count: 5, countQuality: 'complete' });
    expect(by.get('tasks')).toMatchObject({ count: 8, countQuality: 'estimated' });
    expect(by.get('workflows')).toMatchObject({ count: 2, capability: 'not_imported' });
    expect(by.get('tags')!.findings!.map((f) => f.code)).toEqual(['activecampaign.lists_as_tags']);
    expect(by.get('custom_fields')!.findings).toEqual([]);
    expect(by.get('tasks')!.findings!.map((f) => f.code)).toEqual([
      'activecampaign.activity_notes_stay',
    ]);
    expect(by.get('tasks')!.findings![0]!.affectedCount).toBe(1);
  });

  it('reports a refusal as a refusal, not as an empty account', async () => {
    serve((url) =>
      url.pathname === '/api/3/accounts' ? new Response('{}', { status: 403 }) : account(url),
    );
    const found = [];
    for await (const r of adapter.scan(connection, scope)) found.push(r);
    const companies = found.find((r) => r.category === 'companies')!;
    expect(companies).toMatchObject({
      capability: 'not_available',
      countQuality: 'permission_limited',
    });
    expect(companies.findings!.map((f) => f.code)).toEqual(['access.scope_missing']);
  });

  it('waits out a 429 for as long as ActiveCampaign asks', async () => {
    let first = true;
    serve((url) => {
      if (first) {
        first = false;
        return new Response('', { status: 429, headers: { 'retry-after': '3' } });
      }
      return account(url);
    });
    const { records } = await readAll('users');
    expect(records).toHaveLength(1);
    expect(waits).toEqual([3000]);
  });

  it('hands a long wait back to the engine, for as long as ActiveCampaign asked', async () => {
    serve(() => new Response('', { status: 429, headers: { 'retry-after': '120' } }));
    const refused = await readAll('users').catch((e: unknown) => e);
    expect(refused).toBeInstanceOf(SourceRateLimitError);
    expect((refused as SourceRateLimitError).retryAfterMs).toBe(120_000);
    expect(waits).toEqual([]);
  });

  it('hands the batch back when ActiveCampaign keeps saying wait', async () => {
    serve(() => new Response('', { status: 429, headers: { 'retry-after': '1' } }));
    const refused = await readAll('users').catch((e: unknown) => e);
    expect(refused).toBeInstanceOf(SourceRateLimitError);
    expect((refused as SourceRateLimitError).retryAfterMs).toBe(30_000);
    expect(waits).toEqual([1000, 1000, 1000]);
  });

  it('stops a batch, rather than counting forever, when a list ignores where to start', async () => {
    const many = Array.from({ length: 150 }, (_, k) => ({ id: String(k + 1), title: `Deal ${k}` }));
    serve((url) =>
      url.pathname === '/api/3/deals'
        ? { deals: many.slice(0, 100), meta: { total: '150' } }
        : account(url),
    );
    await expect(readAll('opportunities')).rejects.toThrow(/same page of deals twice/);
  });
});
