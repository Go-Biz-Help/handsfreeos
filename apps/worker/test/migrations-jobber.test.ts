/**
 * Reading Jobber, against a stand-in that answers its GraphQL the way the real one does.
 *
 * No database: the adapter is the only thing under test, and `fetch` is the stand-in. What matters most here is
 * what a business would notice: every page read once and in order, a "slow down" waited out rather than failing
 * the import, a field Jobber no longer has left out rather than failing every page, and each record arriving in
 * a shape HandsFreeOS accepts, jobs and their visits tied together.
 */
import {
  isSourceRateLimit,
  parseCanonical,
  type CanonicalEnvelope,
  type MappingContext,
  type SourceConnection,
  type SourceRecord,
  type SourceScope,
} from '@hfos/core/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  addressLine,
  countryCode,
  createJobberAdapter,
  invoiceStatus,
  JOBBER_API_VERSION,
  jobStatus,
  render,
  REQUEST_PIPELINE_ID,
  requestStage,
  typeInfo,
  VISITS_CALENDAR_ID,
  type Schema,
} from '../src/migrations/adapters/jobber';

const configured = { clientId: 'client-id', clientSecret: 'client-secret', configured: true };

const connection: SourceConnection = {
  id: 'conn_1',
  system: 'jobber',
  installKind: 'location',
  authKind: 'oauth',
  externalAccountId: 'acct_1',
  scopes: [],
  accessToken: 'not-a-real-token',
  refreshToken: 'not-a-real-refresh-token',
  expiresAt: null,
};
const scope: SourceScope = { externalScopeId: 'acct_1', name: 'Ace Plumbing' };

const context: MappingContext = {
  locationId: 'acct_1',
  installationId: 'conn_1',
  adapterVersion: '1.0.0',
  timezone: 'America/Chicago',
  defaultCountry: 'US',
  customFields: new Map([['cf_gate', { key: 'Gate code', type: 'text' }]]),
};

type Asked = { query: string; variables: Record<string, unknown>; headers: Headers };

/**
 * Jobber's GraphQL endpoint, answered by `answer`. Questions about the schema get "no such type" unless the
 * test says otherwise, so the adapter asks for everything as written.
 */
function serve(
  answer: (q: Asked) => unknown,
  schema: (name: string) => unknown = () => null,
): Asked[] {
  const asked: Asked[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      if (url.pathname === '/api/oauth/token') {
        const body = answer({
          query: 'token',
          variables: Object.fromEntries(new URLSearchParams(String(init?.body ?? ''))),
          headers: new Headers(init?.headers),
        });
        if (body instanceof Response) return body;
        return Response.json(body);
      }
      const { query, variables } = JSON.parse(String(init?.body ?? '{}')) as {
        query: string;
        variables?: Record<string, unknown>;
      };
      if (query.includes('__type(')) {
        const data: Record<string, unknown> = {};
        for (const m of query.matchAll(/(t\d+): __type\(name: "([A-Za-z_0-9]+)"\)/g))
          data[m[1]!] = schema(m[2]!);
        return Response.json({ data });
      }
      const q = { query, variables: variables ?? {}, headers: new Headers(init?.headers) };
      asked.push(q);
      const body = answer(q);
      if (body instanceof Response) return body;
      return Response.json(body);
    }),
  );
  return asked;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

/** A page of a root list, the way Jobber hands one back. */
const page = (root: string, nodes: unknown[], next: string | null, totalCount?: number) => ({
  data: {
    [root]: {
      nodes,
      pageInfo: { hasNextPage: next !== null, endCursor: next },
      ...(totalCount === undefined ? {} : { totalCount }),
    },
  },
});

/** Every envelope a record makes, each checked against the shape HandsFreeOS accepts. */
function normalized(record: SourceRecord): CanonicalEnvelope[] {
  const adapter = createJobberAdapter(configured);
  const out = [...adapter.normalize(record, context)];
  for (const e of out) {
    const checked = parseCanonical(e);
    expect(checked.issues, `${e.canonicalType} from ${record.objectType}`).toEqual([]);
  }
  return out;
}

const record = (objectType: string, payload: Record<string, unknown>): SourceRecord => ({
  objectType,
  objectId: String(payload['id']),
  sourceCreatedAt: new Date('2025-03-01T15:00:00Z'),
  sourceUpdatedAt: new Date('2025-04-01T15:00:00Z'),
  payload,
});

describe('reading Jobber a page at a time', () => {
  it('walks every page of clients once, in order, with the dated API version', async () => {
    const total = 60;
    const asked = serve(({ query, variables }) => {
      if (!query.includes('clients')) return { data: {} };
      const from = variables['after'] ? Number(String(variables['after']).replace('c', '')) : 0;
      const first = Number(variables['first']);
      const nodes = Array.from({ length: Math.max(0, Math.min(first, total - from)) }, (_, k) => ({
        id: `client_${from + k}`,
        firstName: `Customer ${from + k}`,
      }));
      return page('clients', nodes, from + first < total ? `c${from + first}` : null);
    });
    const adapter = createJobberAdapter(configured);
    const seen: string[] = [];
    let cursor: Record<string, unknown> | null = null;
    for (let i = 0; i < 10; i++) {
      const p = await adapter.list(connection, scope, 'contacts', { cursor });
      seen.push(...p.records.map((r) => r.objectId));
      if (p.done) break;
      cursor = p.cursor;
    }
    expect(seen).toHaveLength(total);
    expect(new Set(seen).size).toBe(total);
    expect(seen[0]).toBe('client_0');
    expect(seen.at(-1)).toBe(`client_${total - 1}`);
    expect(
      asked.every((q) => q.headers.get('X-JOBBER-GRAPHQL-VERSION') === JOBBER_API_VERSION),
    ).toBe(true);
    expect(asked.every((q) => q.headers.get('authorization') === 'Bearer not-a-real-token')).toBe(
      true,
    );
  });

  it('stops rather than reading the same page forever', async () => {
    serve(() => page('jobs', [{ id: 'job_1' }], 'same'));
    const adapter = createJobberAdapter(configured);
    await expect(
      adapter.list(connection, scope, 'jobs', { cursor: { after: 'same' } }),
    ).rejects.toMatchObject({ code: 'same_page' });
  });

  it('waits out a THROTTLED answer and asks again', async () => {
    let calls = 0;
    serve(({ query }) => {
      if (!query.includes('jobs')) return { data: {} };
      calls += 1;
      if (calls === 1)
        return {
          errors: [{ message: 'Throttled', extensions: { code: 'THROTTLED' } }],
          extensions: {
            cost: {
              requestedQueryCost: 600,
              throttleStatus: {
                currentlyAvailable: 500,
                maximumAvailable: 10_000,
                restoreRate: 500,
              },
            },
          },
        };
      return page('jobs', [{ id: 'job_1', title: 'Fix the sink' }], null);
    });
    const adapter = createJobberAdapter(configured);
    const p = await adapter.list(connection, scope, 'jobs', { cursor: null });
    expect(calls).toBe(2);
    expect(p.records.map((r) => r.objectId)).toEqual(['job_1']);
    expect(p.done).toBe(true);
  });

  it('hands a long wait back to the queue rather than holding the worker', async () => {
    serve(
      () =>
        new Response(JSON.stringify({ message: 'Too many requests' }), {
          status: 429,
          headers: { 'retry-after': '120' },
        }),
    );
    const adapter = createJobberAdapter(configured);
    const failed = await adapter.list(connection, scope, 'jobs', { cursor: null }).catch((e) => e);
    expect(isSourceRateLimit(failed)).toBe(true);
    expect(failed.retryAfterMs).toBe(120_000);
  });

  it('hands an empty points bucket back to the queue too', async () => {
    serve(({ query }) =>
      query.includes('jobs')
        ? {
            errors: [{ message: 'Throttled', extensions: { code: 'THROTTLED' } }],
            extensions: {
              cost: {
                requestedQueryCost: 9_000,
                throttleStatus: { currentlyAvailable: 0, restoreRate: 500 },
              },
            },
          }
        : { data: {} },
    );
    const adapter = createJobberAdapter(configured);
    const failed = await adapter.list(connection, scope, 'jobs', { cursor: null }).catch((e) => e);
    expect(isSourceRateLimit(failed)).toBe(true);
    // 9,000 points at 500 a second, and a second to spare.
    expect(failed.retryAfterMs).toBe(19_000);
  });

  it('says a refusal is a refusal, not an empty account', async () => {
    serve(({ query }) => {
      if (query.includes('invoices'))
        return { errors: [{ message: 'You do not have permission to access invoices' }] };
      if (query.includes('jobs')) return page('jobs', [], null, 7);
      return { data: {} };
    });
    const adapter = createJobberAdapter(configured);
    const results = [];
    for await (const r of adapter.scan(connection, scope)) results.push(r);
    const invoices = results.find((r) => r.category === 'invoices')!;
    expect(invoices.capability).toBe('not_available');
    expect(invoices.countQuality).toBe('permission_limited');
    expect((invoices.findings ?? []).map((f) => f.code)).toContain('access.scope_missing');
    const jobs = results.find((r) => r.category === 'jobs')!;
    expect(jobs.count).toBe(7);
    expect(jobs.countQuality).toBe('complete');
    // Counted as the parents are read, not guessed at.
    expect(results.find((r) => r.category === 'tasks')!.countQuality).toBe('not_enumerable');
  });

  it('turns a dead sign-in into a sign-in problem the screen can ask about', async () => {
    serve(() => new Response(JSON.stringify({ message: 'Unauthorized' }), { status: 401 }));
    const adapter = createJobberAdapter(configured);
    await expect(adapter.list(connection, scope, 'jobs', { cursor: null })).rejects.toMatchObject({
      code: 'unauthorized',
    });
  });

  it('leaves out a field Jobber no longer has, and a filter it doesn’t take', async () => {
    const asked = serve(
      ({ query }) => (query.includes('visits') ? page('visits', [], null) : { data: {} }),
      (name) => {
        const field = (
          n: string,
          type: string | null,
          args: { name: string; type: string }[] = [],
        ) => ({
          name: n,
          type: { kind: 'OBJECT', name: type },
          args: args.map((a) => ({ name: a.name, type: { kind: 'INPUT_OBJECT', name: a.type } })),
        });
        if (name === 'Query')
          return {
            name,
            kind: 'OBJECT',
            fields: [
              field('visits', 'VisitConnection', [
                { name: 'filter', type: 'VisitFilterAttributes' },
              ]),
            ],
          };
        if (name === 'VisitConnection')
          return {
            name,
            kind: 'OBJECT',
            fields: [
              field('nodes', 'Visit'),
              field('pageInfo', 'PageInfo'),
              field('totalCount', null),
            ],
          };
        if (name === 'Visit')
          return {
            name,
            kind: 'OBJECT',
            // No `visitStatus`, and no `assignedUsers`.
            fields: ['id', 'title', 'startAt', 'endAt']
              .map((n) => field(n, 'String'))
              .concat([field('job', 'Job')]),
          };
        if (name === 'Job')
          return { name, kind: 'OBJECT', fields: [field('id', 'ID'), field('title', 'String')] };
        if (name === 'VisitFilterAttributes')
          return { name, kind: 'INPUT_OBJECT', fields: null, inputFields: [{ name: 'status' }] };
        return null;
      },
    );
    const adapter = createJobberAdapter(configured);
    await adapter.list(connection, scope, 'visits', { cursor: null });
    const q = asked.find((a) => a.query.includes('visits'))!.query;
    expect(q).toContain('startAt');
    expect(q).toContain('job { id title }');
    expect(q).not.toContain('visitStatus');
    expect(q).not.toContain('assignedUsers');
    expect(q).not.toContain('jobNumber');
    // The schema has no startAt filter, so none is sent.
    expect(q).not.toContain('filter:');
  });

  it('makes one pipeline and one calendar, since Jobber has neither', async () => {
    serve(() => ({ data: {} }));
    const adapter = createJobberAdapter(configured);
    const pipelines = await adapter.list(connection, scope, 'pipelines', { cursor: null });
    expect(pipelines.records.map((r) => r.objectId)).toEqual([REQUEST_PIPELINE_ID]);
    expect(pipelines.done).toBe(true);
    const calendars = await adapter.list(connection, scope, 'calendars', { cursor: null });
    expect(calendars.records.map((r) => r.objectId)).toEqual([VISITS_CALENDAR_ID]);
    const [pipeline] = normalized(pipelines.records[0]!);
    expect((pipeline!.data['stages'] as { name: string }[]).map((s) => s.name)).toEqual([
      'New',
      'Needs approval',
      'Assessment booked',
      'Assessment done',
      'Became work',
      'Archived',
    ]);
    normalized(calendars.records[0]!);
  });

  it('reads notes parent by parent, tied to the customer they’re about', async () => {
    serve(({ query }) => {
      if (query.includes('clients('))
        return page(
          'clients',
          [
            {
              id: 'client_1',
              notes: {
                nodes: [
                  { id: 'n1', message: 'Dog in the yard', createdAt: '2025-01-02T10:00:00Z' },
                ],
              },
            },
          ],
          null,
        );
      if (query.includes('jobs('))
        return page(
          'jobs',
          [
            {
              id: 'job_1',
              jobNumber: 42,
              title: 'Water heater',
              client: { id: 'client_1' },
              notes: {
                nodes: [
                  {
                    id: 'n2',
                    message: 'Bring the long hose',
                    createdAt: '2025-01-03T10:00:00Z',
                    createdBy: { id: 'user_9' },
                  },
                ],
              },
            },
          ],
          null,
        );
      const root = /\{ (\w+)\(first/.exec(query)?.[1] ?? 'x';
      return page(root, [], null);
    });
    const adapter = createJobberAdapter(configured);
    const records: SourceRecord[] = [];
    let cursor: Record<string, unknown> | null = null;
    for (let i = 0; i < 10; i++) {
      const p = await adapter.list(connection, scope, 'tasks', { cursor });
      records.push(...p.records);
      if (p.done) break;
      cursor = p.cursor;
    }
    expect(records.map((r) => r.objectId)).toEqual(['n1', 'n2']);
    const [onJob] = normalized(records[1]!);
    expect(onJob!.data['body']).toBe('Job #42 Water heater:\nBring the long hose');
    expect(onJob!.relationships).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ objectType: 'client', objectId: 'client_1', required: true }),
        expect.objectContaining({ objectType: 'user', objectId: 'user_9', role: 'owner' }),
      ]),
    );
  });
});

describe('signing in to Jobber', () => {
  it('asks with PKCE, trades the code, and names the account', async () => {
    const adapter = createJobberAdapter(configured);
    const url = new URL(
      adapter.authorizeUrl({
        state: 'st',
        redirectUri: 'https://worker.example/migrations/callback',
        codeChallenge: 'challenge',
      } as Parameters<typeof adapter.authorizeUrl>[0]),
    );
    expect(url.origin + url.pathname).toBe('https://api.getjobber.com/api/oauth/authorize');
    expect(url.searchParams.get('client_id')).toBe('client-id');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');

    let tokenBody: Record<string, unknown> = {};
    serve(({ query, variables }) => {
      if (query === 'token') {
        tokenBody = variables;
        return { access_token: 'access', refresh_token: 'refresh-2', expires_in: 3600 };
      }
      return { data: { account: { id: 'acct_1', name: 'Ace Plumbing' } } };
    });
    const signedIn = await adapter.exchangeCode({
      code: 'the-code',
      redirectUri: 'https://worker.example/migrations/callback',
      codeVerifier: 'verifier',
    } as Parameters<typeof adapter.exchangeCode>[0]);
    expect(tokenBody).toMatchObject({
      grant_type: 'authorization_code',
      code: 'the-code',
      code_verifier: 'verifier',
      client_secret: 'client-secret',
    });
    expect(signedIn.externalAccountId).toBe('acct_1');
    expect(signedIn.displayName).toBe('Ace Plumbing');
    expect(signedIn.refreshToken).toBe('refresh-2');
    expect(signedIn.expiresAt!.getTime()).toBeGreaterThan(Date.now() + 3500_000);
  });

  it('keeps the newest refresh token, since Jobber turns the old one off', async () => {
    serve(({ query }) =>
      query === 'token'
        ? { access_token: 'access-3', refresh_token: 'refresh-3', expires_in: 3600 }
        : {},
    );
    const adapter = createJobberAdapter(configured);
    const next = await adapter.refresh(connection);
    expect(next.accessToken).toBe('access-3');
    expect(next.refreshToken).toBe('refresh-3');
  });

  it('asks for a new sign-in when the refresh token is refused', async () => {
    serve(() => new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 401 }));
    const adapter = createJobberAdapter(configured);
    await expect(adapter.refresh(connection)).rejects.toMatchObject({ code: 'reauth_required' });
  });

  it('says plainly when this server has no Jobber app', () => {
    const adapter = createJobberAdapter({ clientId: '', clientSecret: '', configured: false });
    expect(() =>
      adapter.authorizeUrl({ state: 's', redirectUri: 'https://x/cb' } as Parameters<
        typeof adapter.authorizeUrl
      >[0]),
    ).toThrow(/not set up/);
  });
});

describe('Jobber records, as HandsFreeOS records', () => {
  it('a client is a customer, with every place they have work done kept', () => {
    const [contact, note] = normalized(
      record('client', {
        id: 'client_1',
        firstName: 'Dana',
        lastName: 'Reyes',
        companyName: null,
        emails: [
          { address: 'dana@example.com', primary: false, description: 'Work' },
          { address: 'dana.home@example.com', primary: true },
        ],
        phones: [{ number: '(512) 555-0100', primary: true, smsAllowed: false }],
        billingAddress: {
          street1: '12 Elm St',
          city: 'Austin',
          province: 'TX',
          postalCode: '78701',
          country: 'United States',
        },
        tags: { nodes: [{ label: 'VIP' }] },
        clientProperties: {
          nodes: [
            {
              id: 'p1',
              address: {
                street1: '12 Elm St',
                city: 'Austin',
                province: 'TX',
                postalCode: '78701',
              },
            },
            {
              id: 'p2',
              address: {
                street1: '9 Oak Ave',
                city: 'Round Rock',
                province: 'TX',
                postalCode: '78664',
              },
            },
          ],
        },
        customFields: [
          {
            __typename: 'CustomFieldText',
            label: 'Gate code',
            valueText: '4321',
            customFieldConfiguration: { id: 'cf_gate', name: 'Gate code' },
          },
          {
            __typename: 'CustomFieldText',
            label: 'Not brought',
            valueText: 'x',
            customFieldConfiguration: { id: 'cf_other', name: 'Not brought' },
          },
        ],
        isLead: false,
      }),
    );
    expect(contact!.canonicalType).toBe('contact');
    expect(contact!.data).toMatchObject({
      firstName: 'Dana',
      lastName: 'Reyes',
      email: 'dana.home@example.com',
      phone: '(512) 555-0100',
      address: {
        line1: '12 Elm St',
        city: 'Austin',
        state: 'TX',
        postalCode: '78701',
        country: 'US',
      },
      tags: ['VIP'],
      customFields: { 'Gate code': '4321' },
    });
    expect(contact!.data['consent']).toEqual([
      expect.objectContaining({ channel: 'sms', state: 'opted_out' }),
    ]);
    expect(note!.canonicalType).toBe('note');
    expect(note!.source.objectType).toBe('client_properties');
    expect(note!.data['body']).toBe(
      'Service address in Jobber:\n• 9 Oak Ave, Round Rock, TX 78664',
    );
  });

  it('a company with nobody named on it goes by the company’s name', () => {
    const [contact] = normalized(
      record('client', { id: 'client_2', companyName: 'Hill Country HOA', isCompany: true }),
    );
    expect(contact!.data['fullName']).toBe('Hill Country HOA');
    expect(contact!.data['companyName']).toBe('Hill Country HOA');
  });

  it('a job keeps its number, what the crew was told, and where it stands', () => {
    const [job] = normalized(
      record('job', {
        id: 'job_1',
        jobNumber: 42,
        title: 'Water heater swap',
        jobStatus: 'requires_invoicing',
        jobType: 'ONE_OFF',
        instructions: 'Shut the gas off first.',
        completedAt: '2025-04-01T18:00:00Z',
        total: 1850,
        client: { id: 'client_1' },
        property: {
          address: { street1: '12 Elm St', city: 'Austin', province: 'TX', postalCode: '78701' },
        },
      }),
    );
    expect(job!.canonicalType).toBe('job');
    expect(job!.category).toBe('jobs');
    expect(job!.data).toMatchObject({
      title: 'Water heater swap',
      number: '42',
      status: 'done',
      closedAt: '2025-04-01T18:00:00.000Z',
    });
    expect(String(job!.data['notes'])).toContain('Shut the gas off first.');
    expect(String(job!.data['notes'])).toContain('Where: 12 Elm St, Austin, TX 78701');
    expect(String(job!.data['notes'])).toContain('In Jobber: Requires invoicing');
    expect(String(job!.data['notes'])).toContain('Total: $1850.00');
    expect(job!.relationships).toEqual([
      expect.objectContaining({ category: 'contacts', objectId: 'client_1', required: true }),
    ]);
  });

  it('a visit lands on the Jobber schedule, on the job it belongs to', () => {
    const [visit] = normalized(
      record('visit', {
        id: 'visit_1',
        title: null,
        startAt: '2025-04-02T14:00:00Z',
        endAt: '2025-04-02T13:00:00Z',
        visitStatus: 'COMPLETED',
        job: { id: 'job_1', jobNumber: 42, title: 'Water heater swap' },
        client: { id: 'client_1' },
        assignedUsers: { nodes: [{ id: 'user_1' }, { id: 'user_2' }] },
      }),
    );
    expect(visit!.canonicalType).toBe('appointment');
    expect(visit!.category).toBe('visits');
    expect(visit!.data).toMatchObject({
      title: 'Water heater swap',
      startsAt: '2025-04-02T14:00:00.000Z',
      // An end before the start becomes an hour after it.
      endsAt: '2025-04-02T15:00:00.000Z',
      status: 'completed',
    });
    expect(visit!.relationships).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ role: 'calendar', objectId: VISITS_CALENDAR_ID, required: true }),
        expect.objectContaining({
          role: 'job',
          category: 'jobs',
          objectId: 'job_1',
          required: true,
        }),
        expect.objectContaining({ role: 'owner', objectId: 'user_1' }),
      ]),
    );
  });

  it('a request is a lead on the Jobber requests pipeline, in its stage', () => {
    const [lead] = normalized(
      record('request', {
        id: 'req_1',
        title: 'Leaky faucet',
        requestStatus: 'converted',
        source: 'Online booking',
        client: { id: 'client_1' },
      }),
    );
    expect(lead!.canonicalType).toBe('lead');
    expect(lead!.data).toMatchObject({
      title: 'Leaky faucet',
      status: 'won',
      sourceStageId: `${REQUEST_PIPELINE_ID}:converted`,
    });
  });

  it('a request’s assessment is an appointment on the schedule', () => {
    const [appt] = normalized(
      record('assessment', {
        id: 'req_1',
        title: 'Leaky faucet',
        client: { id: 'client_1' },
        assessment: {
          id: 'as_1',
          startAt: '2025-04-05T15:00:00Z',
          endAt: '2025-04-05T16:00:00Z',
          isComplete: true,
        },
      }),
    );
    expect(appt!.data).toMatchObject({ title: 'Assessment: Leaky faucet', status: 'completed' });
  });

  it('a quote is an estimate with its lines and the products they name', () => {
    const [estimate] = normalized(
      record('quote', {
        id: 'q_1',
        quoteNumber: 17,
        title: 'New water heater',
        quoteStatus: 'archived',
        client: { id: 'client_1', emails: [{ address: 'dana@example.com', primary: true }] },
        amounts: { subtotal: 1700, discountAmount: 0, taxAmount: 150, total: 1850 },
        lineItems: {
          nodes: [
            {
              name: '50 gal heater',
              quantity: 1,
              unitPrice: 1200,
              linkedProductOrService: { id: 'prod_1' },
            },
            { name: 'Labor', quantity: 4, unitPrice: 125 },
            { name: 'Note to customer', textOnly: true },
          ],
        },
        jobs: { nodes: [{ id: 'job_1' }] },
      }),
    );
    expect(estimate!.data).toMatchObject({
      number: '17',
      // Archived after it became a job: it was accepted.
      status: 'accepted',
      totalCents: 185_000,
      customerEmail: 'dana@example.com',
    });
    expect((estimate!.data['lines'] as unknown[]).length).toBe(2);
    expect(estimate!.relationships).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ role: 'product', objectId: 'prod_1', required: false }),
      ]),
    );
  });

  it('an invoice keeps what was paid and when', () => {
    const [invoice] = normalized(
      record('invoice', {
        id: 'inv_1',
        invoiceNumber: 103,
        invoiceStatus: 'awaiting_payment',
        issuedDate: '2025-04-02T00:00:00Z',
        dueDate: '2025-04-16T00:00:00Z',
        client: { id: 'client_1' },
        amounts: { subtotal: 1700, taxAmount: 150, total: 1850, paymentsTotal: 500, tipsTotal: 20 },
        lineItems: { nodes: [{ name: 'Water heater swap', quantity: 1, unitPrice: 1700 }] },
        jobs: { nodes: [{ id: 'job_1', jobNumber: 42 }] },
      }),
    );
    expect(invoice!.data).toMatchObject({
      number: '103',
      title: 'Job #42',
      status: 'partly_paid',
      totalCents: 185_000,
      paidCents: 50_000,
      dueOn: '2025-04-16',
    });
    expect(invoice!.extensions).toMatchObject({
      jobber: { tipsCents: 2000, invoiceStatus: 'awaiting_payment' },
    });
  });

  it('a team member keeps their name and role', () => {
    const [user] = normalized(
      record('user', {
        id: 'user_1',
        name: { first: 'Sam', last: 'Ortiz' },
        email: { raw: 'sam@example.com' },
        isAccountAdmin: true,
        status: 'ACTIVATED',
      }),
    );
    expect(user!.data).toMatchObject({
      firstName: 'Sam',
      email: 'sam@example.com',
      roleName: 'Admin',
      active: true,
    });
  });

  it('a note with no customer to put it on is left out', () => {
    expect(normalized(record('note', { id: 'n9', message: 'Orphan' }))).toEqual([]);
  });
});

describe('the small rules', () => {
  it('job statuses', () => {
    expect(jobStatus('active', null)).toBe('in_progress');
    expect(jobStatus('upcoming', null)).toBe('scheduled');
    expect(jobStatus('late', null)).toBe('scheduled');
    expect(jobStatus('requires_invoicing', null)).toBe('done');
    expect(jobStatus('archived', '2025-01-01T00:00:00Z')).toBe('done');
    expect(jobStatus('archived', null)).toBe('cancelled');
    expect(jobStatus(null, '2025-01-01T00:00:00Z')).toBe('done');
  });

  it('invoice statuses', () => {
    expect(invoiceStatus('draft', 0, 100)).toBe('draft');
    expect(invoiceStatus('paid', 0, 100)).toBe('paid');
    expect(invoiceStatus('bad_debt', 0, 100)).toBe('void');
    expect(invoiceStatus('past_due', 100, 100)).toBe('paid');
    expect(invoiceStatus('past_due', 50, 100)).toBe('partly_paid');
    expect(invoiceStatus('awaiting_payment', 0, 100)).toBe('sent');
  });

  it('request stages', () => {
    expect(requestStage('new').name).toBe('New');
    expect(requestStage('today').name).toBe('Assessment booked');
    expect(requestStage('archived').kind).toBe('lost');
    expect(requestStage('something_new').name).toBe('New');
  });

  it('countries and addresses', () => {
    expect(countryCode('Canada')).toBe('CA');
    expect(countryCode('us')).toBe('US');
    expect(countryCode('Narnia')).toBeNull();
    expect(
      addressLine({
        street1: '1 Main',
        street2: 'Unit 4',
        city: 'Austin',
        province: 'TX',
        postalCode: '78701',
      }),
    ).toBe('1 Main, Unit 4, Austin, TX 78701');
    expect(addressLine({})).toBeNull();
  });

  it('a selection keeps only what the schema has', () => {
    const schema: Schema = new Map([
      [
        'Thing',
        typeInfo({
          name: 'Thing',
          kind: 'OBJECT',
          fields: [
            { name: 'id', type: { kind: 'SCALAR', name: 'ID' } },
            {
              name: 'owner',
              type: { kind: 'NON_NULL', name: null, ofType: { kind: 'OBJECT', name: 'User' } },
            },
          ],
          possibleTypes: null,
        }),
      ],
      [
        'User',
        typeInfo({
          name: 'User',
          kind: 'OBJECT',
          fields: [{ name: 'id', type: { kind: 'SCALAR', name: 'ID' } }],
        }),
      ],
      ['Gone', null],
    ]);
    expect(
      render(
        'Thing',
        ['id', 'missing', { name: 'owner', sel: ['id', 'name'] }, { on: 'Gone', sel: ['x'] }],
        schema,
      ),
    ).toBe('id owner { id }');
    // With no schema, everything as written.
    expect(render(null, ['id', { name: 'owner', sel: ['id'] }], null)).toBe('id owner { id }');
  });
});
