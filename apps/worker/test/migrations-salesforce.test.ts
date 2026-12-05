/**
 * Reading Salesforce, against a stand-in that answers the way Salesforce's REST API does.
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
  createSalesforceAdapter,
  openSession,
  packSession,
} from '../src/migrations/adapters/salesforce';

const INSTANCE = 'https://acme.my.salesforce.com';
const config = {
  clientId: 'consumer-key',
  clientSecret: 'consumer-secret',
  configured: true,
};
const fresh = () => createSalesforceAdapter(config);

const connection: SourceConnection = {
  id: 'conn_1',
  system: 'salesforce',
  installKind: 'location',
  authKind: 'oauth',
  externalAccountId: '00D000000000001EAA',
  displayName: 'Acme Plumbing',
  scopes: ['api', 'refresh_token'],
  accessToken: packSession({ instance: INSTANCE, token: '00D!session' }),
  refreshToken: 'refresh-1',
  expiresAt: new Date(Date.now() + 10 * 60_000),
};
const scope: SourceScope = { externalScopeId: '00D000000000001EAA', name: 'Acme Plumbing' };

const context = (fields: Record<string, [string, string]> = {}): MappingContext => ({
  locationId: '00D000000000001EAA',
  installationId: '00000000-0000-4000-8000-000000000001',
  adapterVersion: '1.0.0',
  timezone: 'America/Chicago',
  defaultCountry: 'US',
  customFields: new Map(
    Object.entries(fields).map(([id, [key, type]]) => [id, { key, type }] as const),
  ),
});

interface Seen {
  readonly url: URL;
  readonly method: string;
  readonly body: string | null;
  readonly auth: string | null;
  /** The SOQL asked, when this was a query. */
  readonly soql: string | null;
}

/** Every request the adapter made, and one answer for each. */
function serve(answer: (seen: Seen) => unknown): Seen[] {
  const calls: Seen[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      const headers = new Headers(init?.headers);
      const seen: Seen = {
        url,
        method: init?.method ?? 'GET',
        body: init?.body ? String(init.body) : null,
        auth: headers.get('authorization'),
        soql: url.searchParams.get('q'),
      };
      calls.push(seen);
      const out = answer(seen);
      if (out instanceof Response) return out;
      return new Response(JSON.stringify(out ?? {}), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }),
  );
  return calls;
}

const refused = (status: number, errorCode: string, message = 'nope') =>
  new Response(JSON.stringify([{ message, errorCode }]), {
    status,
    headers: { 'content-type': 'application/json' },
  });

const rows = (records: Record<string, unknown>[]) => ({
  totalSize: records.length,
  done: true,
  records: records.map((r) => ({ attributes: { type: 'X', url: '/x' }, ...r })),
});

// Named here, not inline below, because the secret scan reads a time zone after "SidKey" as a key.
const CHICAGO = 'America/Chicago';

const ORG = rows([
  {
    Id: '00D000000000001EAA',
    Name: 'Acme Plumbing',
    TimeZoneSidKey: CHICAGO,
    DefaultLocaleSidKey: 'en_US',
  },
]);

/** Every envelope a record makes, each checked the way the engine checks it. */
function envelopes(
  record: SourceRecord,
  fields: Record<string, [string, string]> = {},
): CanonicalEnvelope[] {
  const out = fresh().normalize(record, context(fields));
  for (const e of out) {
    const checked = parseCanonical(e);
    expect(checked.issues, `${e.canonicalType} ${e.source.objectId}`).toEqual([]);
  }
  return [...out];
}

async function readAll(adapter: ReturnType<typeof fresh>, category: string) {
  const records: SourceRecord[] = [];
  let cursor: Record<string, unknown> | null = null;
  for (let pages = 1; ; pages++) {
    const page = await adapter.list(connection, scope, category, { cursor, limit: 2 });
    records.push(...page.records);
    if (page.done || !page.cursor) return { records, pages };
    cursor = page.cursor;
    if (pages > 50) throw new Error('never finished');
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('signing in to Salesforce', () => {
  it('sends people to Salesforce with PKCE and asks only to read and stay signed in', () => {
    const url = new URL(
      fresh().authorizeUrl({
        state: 'st',
        redirectUri: 'https://worker.example/migrations/callback',
        codeChallenge: 'challenge',
      }),
    );
    expect(url.origin + url.pathname).toBe(
      'https://login.salesforce.com/services/oauth2/authorize',
    );
    expect(Object.fromEntries(url.searchParams)).toEqual({
      response_type: 'code',
      client_id: 'consumer-key',
      redirect_uri: 'https://worker.example/migrations/callback',
      scope: 'api refresh_token',
      state: 'st',
      code_challenge: 'challenge',
      code_challenge_method: 'S256',
    });
    expect(() =>
      createSalesforceAdapter({ clientId: '', clientSecret: '', configured: false }).authorizeUrl({
        state: 's',
        redirectUri: 'r',
      }),
    ).toThrow(/isn’t set up on this server/);
  });

  it('exchanges the code with its verifier, and keeps the org’s address sealed with the token', async () => {
    const calls = serve((s) => {
      if (s.url.pathname === '/services/oauth2/token')
        return {
          access_token: '00D!abc',
          refresh_token: 'refresh-abc',
          instance_url: INSTANCE,
          id: 'https://login.salesforce.com/id/00D000000000001EAA/005000000000001AAA',
          scope: 'refresh_token api',
          token_type: 'Bearer',
        };
      if (s.soql?.startsWith('SELECT Id, Name, TimeZoneSidKey')) return ORG;
      throw new Error(`unexpected ${s.url}`);
    });
    const made = await fresh().exchangeCode({
      code: 'the-code',
      redirectUri: 'https://worker.example/migrations/callback',
      codeVerifier: 'the-verifier',
    });
    const form = new URLSearchParams(calls[0]!.body!);
    expect(Object.fromEntries(form)).toEqual({
      grant_type: 'authorization_code',
      code: 'the-code',
      client_id: 'consumer-key',
      client_secret: 'consumer-secret',
      redirect_uri: 'https://worker.example/migrations/callback',
      code_verifier: 'the-verifier',
    });
    expect(made).toMatchObject({
      system: 'salesforce',
      installKind: 'location',
      authKind: 'oauth',
      externalAccountId: '00D000000000001EAA',
      displayName: 'Acme Plumbing',
      refreshToken: 'refresh-abc',
      scopes: ['refresh_token', 'api'],
    });
    expect(openSession(made.accessToken)).toEqual({ instance: INSTANCE, token: '00D!abc' });
    // Salesforce never says when a token ends, so it is swapped before the shortest session can.
    expect(made.expiresAt!.getTime() - Date.now()).toBeLessThanOrEqual(14 * 60_000);
    expect(calls[1]!.url.origin).toBe(INSTANCE);
    expect(calls[1]!.auth).toBe('Bearer 00D!abc');
  });

  it('refuses an address that isn’t Salesforce’s, and says plainly when the code is refused', async () => {
    serve((s) =>
      s.url.pathname === '/services/oauth2/token'
        ? { access_token: 'x', instance_url: 'https://evil.example.com', id: '' }
        : ORG,
    );
    await expect(fresh().exchangeCode({ code: 'c', redirectUri: 'r' })).rejects.toThrow(
      /isn’t one of its own/,
    );
    serve(
      () =>
        new Response(
          JSON.stringify({ error: 'invalid_grant', error_description: 'authentication failure' }),
          { status: 400 },
        ),
    );
    await expect(fresh().exchangeCode({ code: 'c', redirectUri: 'r' })).rejects.toThrow(
      /didn’t accept that sign-in/,
    );
  });

  it('says what to do when the org has no API access', async () => {
    serve((s) =>
      s.url.pathname === '/services/oauth2/token'
        ? { access_token: 'x', instance_url: INSTANCE, id: '' }
        : refused(
            403,
            'API_DISABLED_FOR_ORG',
            'API is not enabled for this Organization or Partner',
          ),
    );
    await expect(fresh().exchangeCode({ code: 'c', redirectUri: 'r' })).rejects.toThrow(
      /API access is off/,
    );
  });

  it('keeps the newest refresh token, and asks once when two batches refresh together', async () => {
    let asked = 0;
    serve(() => {
      asked += 1;
      return {
        access_token: '00D!new',
        refresh_token: 'refresh-2',
        instance_url: INSTANCE,
      };
    });
    const adapter = fresh();
    const [a, b] = await Promise.all([adapter.refresh(connection), adapter.refresh(connection)]);
    expect(asked).toBe(1);
    expect(a.refreshToken).toBe('refresh-2');
    expect(b.refreshToken).toBe('refresh-2');
    expect(openSession(a.accessToken).token).toBe('00D!new');

    // An app that does not rotate them keeps the one it had.
    serve(() => ({ access_token: '00D!newer', instance_url: INSTANCE }));
    const kept = await fresh().refresh({ ...connection, refreshToken: 'refresh-9' });
    expect(kept.refreshToken).toBe('refresh-9');

    serve(
      () =>
        new Response(
          JSON.stringify({
            error: 'invalid_grant',
            error_description: 'expired access/refresh token',
          }),
          {
            status: 400,
          },
        ),
    );
    await expect(fresh().refresh({ ...connection, refreshToken: 'refresh-dead' })).rejects.toThrow(
      /signed HandsFreeOS out/,
    );
  });
});

describe('scanning a Salesforce org', () => {
  it('counts each category, and says which ones the person who signed in can’t see', async () => {
    serve((s) => {
      const q = s.soql ?? '';
      if (q.includes('IsPersonAccount')) return refused(400, 'INVALID_FIELD', 'No such column');
      if (q.startsWith('SELECT COUNT() FROM User'))
        return { totalSize: 3, done: true, records: [] };
      if (q.startsWith('SELECT COUNT() FROM Account'))
        return { totalSize: 12, done: true, records: [] };
      if (q.startsWith('SELECT COUNT() FROM Contact'))
        return { totalSize: 40, done: true, records: [] };
      if (q.startsWith('SELECT COUNT() FROM Lead'))
        return { totalSize: 5, done: true, records: [] };
      if (q.startsWith('SELECT COUNT() FROM Opportunity'))
        return refused(400, 'INVALID_TYPE', "sObject type 'Opportunity' is not supported.");
      if (q.startsWith('SELECT COUNT() FROM Task'))
        return { totalSize: 7, done: true, records: [] };
      if (q.startsWith('SELECT COUNT() FROM Note'))
        return { totalSize: 2, done: true, records: [] };
      if (q.startsWith('SELECT COUNT() FROM Event'))
        return { totalSize: 9, done: true, records: [] };
      if (q.startsWith('SELECT COUNT() FROM Attachment'))
        return { totalSize: 4, done: true, records: [] };
      if (q.startsWith('SELECT Id FROM')) return rows([]);
      if (s.url.pathname.endsWith('/describe'))
        return {
          fields: [
            { name: 'Region__c', label: 'Region', type: 'picklist', custom: true },
            { name: 'Score__c', label: 'Score', type: 'double', custom: true, calculated: true },
            { name: 'Name', label: 'Name', type: 'string', custom: false },
          ],
        };
      throw new Error(`unexpected ${q || s.url.pathname}`);
    });
    const out: InventoryResult[] = [];
    for await (const r of fresh().scan(connection, scope)) out.push(r);
    const by = Object.fromEntries(out.map((r) => [r.category, r]));
    expect(by['users']).toMatchObject({ count: 3, countQuality: 'complete' });
    // One custom field on each of the four objects; the formula field stays behind.
    expect(by['custom_fields']).toMatchObject({ count: 4 });
    expect(by['companies']).toMatchObject({ count: 12 });
    expect(by['contacts']).toMatchObject({ count: 45 });
    expect(by['opportunities']).toMatchObject({
      count: 0,
      countQuality: 'permission_limited',
      capability: 'not_available',
    });
    expect(by['opportunities']!.findings![0]!.summary).toMatch(/didn’t let us read/);
    expect(by['tasks']).toMatchObject({ count: 9, countQuality: 'estimated' });
    expect(by['appointments']).toMatchObject({ count: 9 });
    expect(by['files']).toMatchObject({ countQuality: 'not_enumerable' });
    expect(by['pipelines']).toMatchObject({ count: 1 });
  });

  it('waits once the org has used most of its daily allowance, leaving the rest for its other apps', async () => {
    serve(
      () =>
        new Response(JSON.stringify(rows([])), {
          status: 200,
          headers: {
            'content-type': 'application/json',
            'sforce-limit-info': 'api-usage=13000/15000',
          },
        }),
    );
    const adapter = fresh();
    await adapter.list(connection, scope, 'users', {});
    const err = await adapter.list(connection, scope, 'users', {}).catch((e: unknown) => e);
    expect(isSourceRateLimit(err)).toBe(true);
    expect((err as Error).message).toMatch(/87% of today’s API allowance/);
  });
});

describe('listing Salesforce records', () => {
  it('pages contacts and then unconverted leads by Id, the same way every time', async () => {
    const contacts = [
      {
        Id: '003000000000001AAA',
        FirstName: 'Ann',
        SystemModstamp: '2026-01-01T00:00:00.000+0000',
      },
      { Id: '003000000000002AAA', FirstName: 'Bo', SystemModstamp: '2026-01-02T00:00:00.000+0000' },
      { Id: '003000000000003AAA', FirstName: 'Cy', SystemModstamp: '2026-01-03T00:00:00.000+0000' },
    ];
    const leads = [{ Id: '00Q000000000001AAA', FirstName: 'Di', IsConverted: false }];
    const calls = serve((s) => {
      const q = s.soql ?? '';
      if (q.includes('IsPersonAccount')) return refused(400, 'INVALID_FIELD');
      const after = /Id > '([^']+)'/.exec(q)?.[1] ?? '';
      if (q.includes('FROM Contact')) return rows(contacts.filter((c) => c.Id > after).slice(0, 2));
      if (q.includes('FROM Lead')) return rows(leads.filter((c) => c.Id > after).slice(0, 2));
      throw new Error(`unexpected ${q}`);
    });
    const { records } = await readAll(fresh(), 'contacts');
    expect(records.map((r) => `${r.objectType}:${r.objectId}`)).toEqual([
      'contact:003000000000001AAA',
      'contact:003000000000002AAA',
      'contact:003000000000003AAA',
      'lead:00Q000000000001AAA',
    ]);
    const asked = calls.map((c) => c.soql).filter(Boolean);
    expect(asked).toContain('SELECT FIELDS(ALL) FROM Contact ORDER BY Id LIMIT 2');
    expect(asked).toContain(
      "SELECT FIELDS(ALL) FROM Contact WHERE Id > '003000000000002AAA' ORDER BY Id LIMIT 2",
    );
    expect(asked).toContain(
      'SELECT FIELDS(ALL) FROM Lead WHERE IsConverted = false ORDER BY Id LIMIT 2',
    );
    // Salesforce's own bookkeeping on each row is not kept.
    expect(records[0]!.payload).not.toHaveProperty('attributes');
  });

  it('leaves person accounts out of companies, and finds the person behind an opportunity on one', async () => {
    const calls = serve((s) => {
      const q = s.soql ?? '';
      if (q === 'SELECT Id FROM Account WHERE IsPersonAccount = true LIMIT 1') return rows([]);
      if (q.startsWith('SELECT FIELDS(ALL) FROM Account'))
        return rows([{ Id: '001000000000001AAA', Name: 'Acme' }]);
      if (q.startsWith('SELECT FIELDS(ALL) FROM Opportunity'))
        return rows([
          { Id: '006000000000001AAA', Name: 'Boiler', AccountId: '001000000000009AAA' },
        ]);
      if (q.startsWith('SELECT Id, PersonContactId FROM Account'))
        return rows([{ Id: '001000000000009AAA', PersonContactId: '003000000000009AAA' }]);
      throw new Error(`unexpected ${q}`);
    });
    const adapter = fresh();
    await adapter.list(connection, scope, 'companies', {});
    expect(calls.map((c) => c.soql)).toContain(
      'SELECT FIELDS(ALL) FROM Account WHERE IsPersonAccount = false ORDER BY Id LIMIT 200',
    );
    const page = await adapter.list(connection, scope, 'opportunities', {});
    expect(page.records[0]!.payload['personContactId']).toBe('003000000000009AAA');
    const [lead] = envelopes(page.records[0]!);
    expect(lead!.relationships.find((r) => r.role === 'contact')).toMatchObject({
      objectType: 'contact',
      objectId: '003000000000009AAA',
    });
  });

  it('only reads what changed since the last pass, and never past the watermark', async () => {
    const calls = serve(() => rows([]));
    await fresh().list(connection, scope, 'users', {
      changedSince: new Date('2026-11-01T00:00:00Z'),
      until: new Date('2026-12-01T00:00:00Z'),
    });
    expect(calls[0]!.soql).toBe(
      "SELECT Id, FirstName, LastName, Email, Phone, MobilePhone, Title, IsActive, UserType, Profile.Name, UserRole.Name, CreatedDate, SystemModstamp FROM User WHERE UserType = 'Standard' AND SystemModstamp > 2026-11-01T00:00:00.000Z AND SystemModstamp <= 2026-12-01T00:00:00.000Z ORDER BY Id LIMIT 200",
    );
  });

  it('finds files kept on records, with a link to their bytes that only the org’s own address gets the token for', async () => {
    serve((s) => {
      const q = s.soql ?? '';
      if (q.includes('IsPersonAccount')) return refused(400, 'INVALID_FIELD');
      if (q.startsWith('SELECT Id FROM Contact')) return rows([{ Id: '003000000000001AAA' }]);
      if (q.startsWith('SELECT Id FROM')) return rows([]);
      if (q.includes('FROM ContentDocumentLink'))
        return rows([
          {
            ContentDocumentId: '069000000000001AAA',
            LinkedEntityId: '003000000000001AAA',
            ContentDocument: {
              Title: 'Signed quote',
              FileExtension: 'pdf',
              FileType: 'PDF',
              ContentSize: 2048,
              LatestPublishedVersionId: '068000000000001AAA',
              CreatedDate: '2026-03-01T10:00:00.000+0000',
            },
          },
          {
            ContentDocumentId: '069000000000002AAA',
            LinkedEntityId: '003000000000001AAA',
            ContentDocument: {
              Title: 'Call notes',
              FileType: 'SNOTE',
              LatestPublishedVersionId: '068000000000002AAA',
            },
          },
        ]);
      if (q.startsWith('SELECT Id, Name, ContentType, BodyLength, ParentId'))
        return rows(
          q.includes('Id >')
            ? []
            : [
                {
                  Id: '00P000000000001AAA',
                  Name: 'photo.jpg',
                  ContentType: 'image/jpeg',
                  BodyLength: 99,
                  ParentId: '001000000000001AAA',
                },
                {
                  Id: '00P000000000002AAA',
                  Name: 'case.txt',
                  ContentType: 'text/plain',
                  BodyLength: 9,
                  ParentId: '500000000000001AAA',
                },
              ],
        );
      throw new Error(`unexpected ${q}`);
    });
    const adapter = fresh();
    const { records } = await readAll(adapter, 'files');
    // The enhanced note is a note, not a file; the attachment on a case has no home here.
    expect(records.map((r) => `${r.objectType}:${r.objectId}`)).toEqual([
      'content_document:069000000000001AAA',
      'attachment:00P000000000001AAA',
    ]);
    const [file] = envelopes(records[0]!);
    expect(file).toMatchObject({
      canonicalType: 'file',
      category: 'files',
      data: {
        url: `${INSTANCE}/services/data/v64.0/sobjects/ContentVersion/068000000000001AAA/VersionData`,
        name: 'Signed quote.pdf',
        sizeBytes: 2048,
      },
    });
    expect(file!.relationships[0]).toMatchObject({
      role: 'contact',
      objectId: '003000000000001AAA',
    });
    const [attachment] = envelopes(records[1]!);
    expect(attachment).toMatchObject({
      data: {
        url: `${INSTANCE}/services/data/v64.0/sobjects/Attachment/00P000000000001AAA/Body`,
        mime: 'image/jpeg',
      },
    });
    expect(attachment!.relationships[0]).toMatchObject({ role: 'company', objectType: 'account' });

    expect(adapter.mediaAuth!(connection, scope, file!.data['url'] as string)).toEqual({
      authorization: 'Bearer 00D!session',
    });
    expect(adapter.mediaAuth!(connection, scope, 'https://elsewhere.example.com/x')).toEqual({});
  });

  it('brings enhanced notes with their words, as plain text', async () => {
    serve((s) => {
      const q = s.soql ?? '';
      if (q.includes('IsPersonAccount')) return refused(400, 'INVALID_FIELD');
      if (q.startsWith('SELECT FIELDS(ALL) FROM Task') || q.startsWith('SELECT Id, Title, Body'))
        return rows([]);
      if (q.startsWith('SELECT Id FROM Lead')) return rows([{ Id: '00Q000000000001AAA' }]);
      if (q.startsWith('SELECT Id FROM')) return rows([]);
      if (q.includes('FROM ContentDocumentLink'))
        return rows([
          {
            ContentDocumentId: '069000000000002AAA',
            LinkedEntityId: '00Q000000000001AAA',
            ContentDocument: {
              Title: 'Visit',
              FileType: 'SNOTE',
              LatestPublishedVersionId: '068000000000002AAA',
            },
          },
        ]);
      if (s.url.pathname.endsWith('/068000000000002AAA/VersionData'))
        return new Response('<p>Wants a quote &amp; a visit</p><p>Tuesday</p>', { status: 200 });
      throw new Error(`unexpected ${q || s.url.pathname}`);
    });
    const { records } = await readAll(fresh(), 'tasks');
    expect(records).toHaveLength(1);
    const [note] = envelopes(records[0]!);
    expect(note).toMatchObject({
      canonicalType: 'note',
      data: { body: 'Visit\n\nWants a quote & a visit\n\nTuesday' },
    });
    expect(note!.relationships[0]).toMatchObject({ role: 'contact', objectType: 'lead' });
  });
});

describe('turning Salesforce records into HandsFreeOS’s shape', () => {
  const at = {
    sourceCreatedAt: new Date('2026-02-01T00:00:00Z'),
    sourceUpdatedAt: new Date('2026-02-02T00:00:00Z'),
  };

  it('a contact, with every phone and email, what they said about being contacted, and custom values', () => {
    const [e] = envelopes(
      {
        objectType: 'contact',
        objectId: '003000000000001AAA',
        ...at,
        payload: {
          Id: '003000000000001AAA',
          FirstName: 'Ann',
          LastName: 'Lee',
          Email: 'ann@example.com',
          Phone: '(312) 555-0100',
          MobilePhone: '312-555-0199',
          MailingStreet: '1 Main St\nSuite 4',
          MailingCity: 'Chicago',
          MailingState: 'IL',
          MailingPostalCode: '60601',
          MailingCountry: 'United States',
          LeadSource: 'Web',
          HasOptedOutOfEmail: true,
          DoNotCall: false,
          AccountId: '001000000000001AAA',
          OwnerId: '005000000000001AAA',
          Region__c: 'North',
          Services__c: 'Repair;Install',
          Hidden__c: 'not brought',
          Industry_Notes: null,
        },
      },
      {
        'Contact.Region__c': ['Region__c', 'choice'],
        'Contact.Services__c': ['Services__c', 'multi_choice'],
      },
    );
    expect(e!.data).toMatchObject({
      firstName: 'Ann',
      lastName: 'Lee',
      email: 'ann@example.com',
      phone: '312-555-0199',
      address: { line1: '1 Main St', line2: 'Suite 4', city: 'Chicago', country: 'US' },
      source: 'Web',
      customFields: { Region__c: 'North', Services__c: ['Repair', 'Install'] },
      consent: [{ channel: 'email', state: 'opted_out' }],
    });
    expect((e!.data['endpoints'] as unknown[]).length).toBe(3);
    expect(e!.relationships.map((r) => r.role)).toEqual(['company', 'owner']);
    expect(e!.extensions['salesforce'] ?? {}).not.toHaveProperty('Region__c');
  });

  it('a lead not yet converted, as a customer tagged with its status', () => {
    const [e] = envelopes({
      objectType: 'lead',
      objectId: '00Q000000000001AAA',
      ...at,
      payload: {
        FirstName: 'Di',
        LastName: 'Park',
        Company: 'Park Bakery',
        Status: 'Open - Not Contacted',
        Phone: '555-0101',
        Country: 'Canada',
      },
    });
    expect(e!.canonicalType).toBe('contact');
    expect(e!.data).toMatchObject({
      companyName: 'Park Bakery',
      tags: ['Salesforce lead', 'Lead: Open - Not Contacted'],
      address: { country: 'CA' },
    });
  });

  it('an account, with its billing address, as a company', () => {
    const [e] = envelopes(
      {
        objectType: 'account',
        objectId: '001000000000001AAA',
        ...at,
        payload: {
          Name: 'Acme',
          Phone: '555-0102',
          Website: 'acme.example',
          BillingStreet: '9 Elm',
          BillingCity: 'Austin',
          BillingCountryCode: 'US',
          Industry: 'Construction',
          Tier__c: 'Gold',
        },
      },
      { 'Account.Tier__c': ['Tier__c', 'choice'] },
    );
    expect(e!.data).toMatchObject({
      name: 'Acme',
      address: { line1: '9 Elm', city: 'Austin', country: 'US' },
      customFields: { Tier__c: 'Gold' },
    });
    expect(e!.extensions['salesforce']).toMatchObject({ Industry: 'Construction' });
  });

  it('the opportunity stages, as one pipeline whose closed stages stay won and lost', () => {
    const [e] = envelopes({
      objectType: 'pipeline',
      objectId: 'opportunities',
      payload: {
        name: 'Salesforce opportunities',
        stages: [
          { MasterLabel: 'Prospecting', ApiName: 'Prospecting', IsClosed: false, IsWon: false },
          { MasterLabel: 'Closed Won', ApiName: 'Closed Won', IsClosed: true, IsWon: true },
          { MasterLabel: 'Closed Lost', ApiName: 'Closed Lost', IsClosed: true, IsWon: false },
        ],
      },
    });
    expect(e!.data['stages']).toEqual([
      { name: 'Prospecting', kind: 'open', position: 0, sourceId: 'Prospecting' },
      { name: 'Closed Won', kind: 'won', position: 1, sourceId: 'Closed Won' },
      { name: 'Closed Lost', kind: 'lost', position: 2, sourceId: 'Closed Lost' },
    ]);
  });

  it('an opportunity, as a lead in its stage, worth what it was worth, on its company and contact', () => {
    const [e] = envelopes(
      {
        objectType: 'opportunity',
        objectId: '006000000000001AAA',
        ...at,
        payload: {
          Name: 'New boiler',
          Amount: 4250.5,
          StageName: 'Closed Won',
          IsClosed: true,
          IsWon: true,
          CloseDate: '2026-03-15',
          AccountId: '001000000000001AAA',
          ContactId: '003000000000001AAA',
          OwnerId: '005000000000001AAA',
          Budget__c: 5000,
        },
      },
      { 'Opportunity.Budget__c': ['Budget__c', 'money'] },
    );
    expect(e!.data).toMatchObject({
      title: 'New boiler',
      valueCents: 425050,
      status: 'won',
      sourceStageId: 'Closed Won',
      closedAt: '2026-03-15T12:00:00.000Z',
      expectedCloseOn: null,
      customFields: { Budget__c: 5000 },
    });
    expect(e!.relationships.map((r) => `${r.role}:${r.objectType}`)).toEqual([
      'pipeline:pipeline',
      'contact:contact',
      'company:account',
      'owner:user',
    ]);
  });

  it('a logged call is a note, and an open task stays a task with its due day', () => {
    const [call] = envelopes({
      objectType: 'task',
      objectId: '00T000000000001AAA',
      ...at,
      payload: {
        Subject: 'Call',
        Description: 'Left a voicemail',
        TaskSubtype: 'Call',
        IsClosed: true,
        CompletedDateTime: '2026-04-01T15:00:00.000+0000',
        WhoId: '003000000000001AAA',
        WhatId: '006000000000001AAA',
      },
    });
    expect(call).toMatchObject({
      canonicalType: 'note',
      data: { body: 'Call: Call\n\nLeft a voicemail', occurredAt: '2026-04-01T15:00:00.000Z' },
    });
    expect(call!.relationships.map((r) => r.role)).toEqual(['contact', 'lead']);

    const [task] = envelopes({
      objectType: 'task',
      objectId: '00T000000000002AAA',
      ...at,
      payload: {
        Subject: 'Send the quote',
        TaskSubtype: 'Task',
        IsClosed: false,
        ActivityDate: '2026-04-10',
        WhatId: '001000000000001AAA',
        OwnerId: '005000000000001AAA',
      },
    });
    expect(task).toMatchObject({
      canonicalType: 'task',
      data: { title: 'Send the quote', dueAt: '2026-04-10T12:00:00.000Z', doneAt: null },
    });
    expect(task!.relationships.map((r) => r.role)).toEqual(['company', 'owner']);
  });

  it('an event, as a visit on the Salesforce events calendar', () => {
    const [e] = envelopes({
      objectType: 'event',
      objectId: '00U000000000001AAA',
      ...at,
      payload: {
        Subject: 'Site visit',
        StartDateTime: '2030-05-01T14:00:00.000+0000',
        DurationInMinutes: 90,
        Location: '1 Main St',
        WhoId: '00Q000000000001AAA',
      },
    });
    expect(e).toMatchObject({
      canonicalType: 'appointment',
      data: {
        title: 'Site visit',
        startsAt: '2030-05-01T14:00:00.000Z',
        endsAt: '2030-05-01T15:30:00.000Z',
        status: 'scheduled',
        where: '1 Main St',
      },
    });
    expect(e!.relationships.map((r) => `${r.role}:${r.objectType}`)).toEqual([
      'calendar:calendar',
      'contact:lead',
    ]);
  });

  it('a custom field, with its choices, on the kind of record it belongs to here', () => {
    const [e] = envelopes({
      objectType: 'custom_field',
      objectId: 'Opportunity.Budget__c',
      payload: {
        object: 'Opportunity',
        name: 'Budget__c',
        label: 'Budget',
        type: 'currency',
        appliesTo: 'lead',
        position: 3,
        options: [],
        fieldKey: 'Budget__c',
        dataType: 'money',
      },
    });
    expect(e!.data).toEqual({
      name: 'Budget',
      key: 'Budget__c',
      type: 'money',
      options: [],
      required: false,
      position: 3,
      appliesTo: 'lead',
    });
  });

  it('small readers', () => {
    expect(countryCode('gb', 'whatever')).toBe('GB');
    expect(countryCode(null, 'USA')).toBe('US');
    expect(countryCode(null, 'Narnia')).toBeNull();
  });
});
