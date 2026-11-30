/**
 * Reading GoHighLevel a page at a time, against a stand-in that answers the way the real one does.
 *
 * The first real account had 856 customers and the import counted to 7,700 before somebody paused it. The
 * contacts list pages by a pair — the last id and its `dateAdded` in epoch milliseconds — and given the id
 * alone, GoHighLevel hands back the first page again. The adapter was working the time out with `Number()`
 * on an ISO date, which is NaN, so it never sent one. Every category that hangs off customers then waited
 * on a category that never finished, which is why the invoices never came.
 *
 * No database: the adapter is the only thing under test, and `fetch` is the stand-in.
 */
import type { SourceConnection, SourceScope } from '@hfos/core/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createGoHighLevelAdapter,
  htmlToText,
  nameCase,
} from '../src/migrations/adapters/gohighlevel';
import { linkExpiry } from '../src/migrations/engine/media';

const adapter = createGoHighLevelAdapter({ clientId: '', clientSecret: '', configured: false });

const connection: SourceConnection = {
  id: 'conn_1',
  system: 'gohighlevel',
  installKind: 'location',
  authKind: 'private_token',
  externalAccountId: 'loc_1',
  scopes: [],
  accessToken: 'pit-not-a-real-token',
  refreshToken: null,
  expiresAt: null,
};
const scope: SourceScope = { externalScopeId: 'loc_1', name: 'One business' };

/** The i-th customer, added a second after the one before, the way an export is ordered. */
const addedAt = (i: number) => Date.UTC(2020, 0, 1) + i * 1000;
const customer = (i: number) => ({
  id: `con_${i}`,
  firstName: `Customer ${i}`,
  dateAdded: new Date(addedAt(i)).toISOString(),
});

/** Every request the adapter made, and one answer for each. */
function serve(answer: (url: URL) => unknown): URL[] {
  const calls: URL[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL) => {
      const url = new URL(String(input));
      calls.push(url);
      const body = answer(url);
      // An answer that is not a 200 is given whole.
      if (body instanceof Response) return body;
      // A string is a page, not JSON: a template's rendered copy.
      return new Response(typeof body === 'string' ? body : JSON.stringify(body), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }),
  );
  return calls;
}

/**
 * GoHighLevel's contacts list, as it behaves: `startAfterId` and `startAfter` together page; the id on its
 * own is ignored and the first page comes back.
 */
function contactsLike(total: number) {
  return (url: URL): unknown => {
    if (url.pathname.startsWith('/contacts/') && url.pathname.length > '/contacts/'.length) {
      const id = decodeURIComponent(url.pathname.slice('/contacts/'.length));
      const i = Number(id.replace('con_', ''));
      return { contact: customer(i) };
    }
    const limit = Number(url.searchParams.get('limit') ?? 20);
    const afterId = url.searchParams.get('startAfterId');
    const after = url.searchParams.get('startAfter');
    const from = afterId && after ? Number(afterId.replace('con_', '')) + 1 : 0;
    const contacts = Array.from({ length: Math.max(0, Math.min(limit, total - from)) }, (_, k) =>
      customer(from + k),
    );
    const last = contacts[contacts.length - 1];
    return {
      contacts,
      meta: {
        total,
        startAfterId: last?.id ?? null,
        startAfter: last ? addedAt(from + contacts.length - 1) : null,
      },
    };
  };
}

async function readAll(category: string, cursor: Record<string, unknown> | null = null) {
  const ids: string[] = [];
  let pages = 0;
  for (;;) {
    const page = await adapter.list(connection, scope, category, { cursor, limit: 100 });
    pages += 1;
    ids.push(...page.records.map((r) => r.objectId));
    if (page.done || !page.cursor) return { ids, pages };
    cursor = page.cursor;
    if (pages > 50) throw new Error('never finished');
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('reading GoHighLevel page by page', () => {
  it('pages customers by the id and the time GoHighLevel pairs it with, and stops at its total', async () => {
    const calls = serve(contactsLike(250));
    const { ids, pages } = await readAll('contacts');
    expect(ids).toHaveLength(250);
    expect(new Set(ids).size).toBe(250);
    // Three pages of a hundred, the last of them half full; the total says that is all.
    expect(pages).toBe(3);
    const second = calls[1]!;
    expect(second.searchParams.get('startAfterId')).toBe('con_99');
    expect(second.searchParams.get('startAfter')).toBe(String(addedAt(99)));
  });

  it('puts a walk saved with the id alone back where it stopped', async () => {
    // A checkpoint from before the fix: the id of the last customer read, and no time beside it.
    const calls = serve(contactsLike(150));
    const { ids } = await readAll('contacts', { startAfterId: 'con_99' });
    expect(ids).toEqual(Array.from({ length: 50 }, (_, k) => `con_${100 + k}`));
    // The time was asked for once, and the list was then asked for with the pair.
    expect(calls[0]!.pathname).toBe('/contacts/con_99');
    expect(calls[1]!.searchParams.get('startAfter')).toBe(String(addedAt(99)));
  });

  it('stops rather than counting the same page forever when the source ignores where it was asked to start', async () => {
    // A source that answers every request with its first page and never says how many there are.
    serve(() => ({ contacts: Array.from({ length: 100 }, (_, k) => customer(k)) }));
    const first = await adapter.list(connection, scope, 'contacts', { cursor: null, limit: 100 });
    expect(first.done).toBe(false);
    await expect(
      adapter.list(connection, scope, 'contacts', { cursor: first.cursor, limit: 100 }),
    ).rejects.toThrow(/same page/);
  });

  it('counts customers from the total the answer carries, not the one record it asked for', async () => {
    serve((url) => (url.pathname === '/contacts/' ? contactsLike(856)(url) : {}));
    const seen: { category: string; count: number; countQuality: string }[] = [];
    for await (const r of adapter.scan(connection, scope)) seen.push(r);
    const contacts = seen.find((r) => r.category === 'contacts');
    expect(contacts?.count).toBe(856);
    expect(contacts?.countQuality).toBe('complete');
  });

  it('pages conversations by the last message date and stops at the total', async () => {
    const total = 150;
    const lastMessageAt = (i: number) => Date.UTC(2024, 0, 1) - i * 60_000;
    const calls = serve((url) => {
      const limit = Number(url.searchParams.get('limit') ?? 20);
      const before = url.searchParams.get('startAfterDate');
      const from = before ? Math.round((Date.UTC(2024, 0, 1) - Number(before)) / 60_000) + 1 : 0;
      const conversations = Array.from(
        { length: Math.max(0, Math.min(limit, total - from)) },
        (_, k) => ({ id: `cnv_${from + k}`, lastMessageDate: lastMessageAt(from + k) }),
      );
      return { conversations, total };
    });
    const { ids, pages } = await readAll('conversations');
    expect(ids).toHaveLength(150);
    expect(new Set(ids).size).toBe(150);
    expect(pages).toBe(2);
    expect(calls[1]!.searchParams.get('startAfterDate')).toBe(String(lastMessageAt(99)));
  });

  it('pages forms by `skip`, which is the only word that list takes for it', async () => {
    const total = 130;
    const calls = serve((url) => {
      if (url.pathname === '/forms/submissions') return { submissions: [], meta: { total: 0 } };
      // What the real one answers to `offset`.
      if (url.searchParams.has('offset'))
        return { statusCode: 422, message: ['property offset should not exist'] };
      const skip = Number(url.searchParams.get('skip') ?? 0);
      const limit = Number(url.searchParams.get('limit') ?? 20);
      const forms = Array.from({ length: Math.max(0, Math.min(limit, total - skip)) }, (_, k) => ({
        id: `form_${skip + k}`,
        name: `Form ${skip + k}`,
      }));
      return { forms, total };
    });
    const { ids } = await readAll('forms');
    expect(ids).toHaveLength(130);
    expect(new Set(ids).size).toBe(130);
    expect(calls.some((c) => c.searchParams.has('offset'))).toBe(false);
  });

  it('reads a total given as `[{ total }]`, the way products and the email builder give it', async () => {
    serve((url) =>
      url.pathname === '/products/'
        ? { products: [{ _id: 'prod_1', name: 'SEO 500' }], total: [{ total: 26 }] }
        : {},
    );
    const seen: { category: string; count: number; countQuality: string }[] = [];
    for await (const r of adapter.scan(connection, scope)) seen.push(r);
    const products = seen.find((r) => r.category === 'products');
    expect(products?.count).toBe(26);
    expect(products?.countQuality).toBe('complete');
  });

  it('waits out a 429 and asks again rather than failing the batch', async () => {
    let refused = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        if (refused < 2) {
          refused += 1;
          return new Response('{}', { status: 429, headers: { 'retry-after': '0.01' } });
        }
        return new Response(JSON.stringify({ tags: [{ id: 'tag_1', name: 'vip' }] }), {
          status: 200,
        });
      }),
    );
    const page = await adapter.list(connection, scope, 'tags', { cursor: null, limit: 100 });
    expect(page.records.map((r) => r.objectId)).toEqual(['tag_1']);
    expect(refused).toBe(2);
  });

  it('brings an email template with the words from its rendered copy, and leaves folders out', async () => {
    const preview =
      'https://firebasestorage.googleapis.com/v0/b/highlevel-backend.appspot.com/o/t.html?alt=media';
    serve((url) =>
      url.hostname === 'firebasestorage.googleapis.com'
        ? '<html><head><style>p{}</style></head><body><p>Hi {{contact.first_name}},</p>' +
          '<p>Thanks &amp; see you soon.</p></body></html>'
        : {
            builders: [
              { id: 'tpl_1', name: 'Welcome', templateType: 'builder', previewUrl: preview },
              { id: 'tpl_2', name: 'Saved things', templateType: 'folder' },
            ],
            total: [{ total: 2 }],
          },
    );
    const page = await adapter.list(connection, scope, 'templates', { cursor: null, limit: 100 });
    expect(page.records.map((r) => r.objectId)).toEqual(['tpl_1']);
    const [envelope] = adapter.normalize(page.records[0]!, {
      locationId: 'loc_1',
      installationId: 'conn_1',
      adapterVersion: '1',
      timezone: 'America/Chicago',
      defaultCountry: 'US',
      customFields: new Map(),
    });
    expect((envelope!.data as { body: string }).body).toBe(
      'Hi {{contact.first_name}},\nThanks & see you soon.',
    );
  });

  it('asks for a rendered copy again when the first try does not come back', async () => {
    const preview =
      'https://firebasestorage.googleapis.com/v0/b/highlevel-backend.appspot.com/o/t.html?alt=media';
    let tries = 0;
    serve((url) => {
      if (url.hostname !== 'firebasestorage.googleapis.com')
        return {
          builders: [
            { id: 'tpl_1', name: 'Welcome', templateType: 'builder', previewUrl: preview },
          ],
          total: [{ total: 1 }],
        };
      tries += 1;
      return tries === 1
        ? new Response('upstream hiccup', { status: 503 })
        : '<html><body><p>Hello again.</p></body></html>';
    });
    const page = await adapter.list(connection, scope, 'templates', { cursor: null, limit: 100 });
    expect(page.records[0]!.payload['__previewText']).toBe('Hello again.');
    expect(tries).toBe(2);
  }, 15_000);

  it("never follows a template link to somewhere that is not HighLevel's storage", async () => {
    const calls = serve(() => ({
      builders: [
        { id: 'tpl_1', name: 'Odd', templateType: 'builder', previewUrl: 'https://example.com/x' },
      ],
    }));
    await adapter.list(connection, scope, 'templates', { cursor: null, limit: 100 });
    expect(calls.some((c) => c.hostname === 'example.com')).toBe(false);
  });

  it("leaves HighLevel's activity log out of the messages", async () => {
    serve((url) =>
      url.pathname === '/conversations/search'
        ? { conversations: [{ id: 'cnv_1', lastMessageDate: 1 }], total: 1 }
        : {
            messages: {
              messages: [
                { id: 'm1', messageType: 'TYPE_SMS', body: 'On our way', dateAdded: '2026-01-01' },
                { id: 'm2', messageType: 'TYPE_ACTIVITY_INVOICE', dateAdded: '2026-01-01' },
                { id: 'm3', messageType: 'TYPE_CALL', dateAdded: '2026-01-01' },
              ],
              nextPage: false,
            },
          },
    );
    const messages = await adapter.list(connection, scope, 'messages', {
      cursor: null,
      limit: 100,
    });
    expect(messages.records.map((r) => r.objectId)).toEqual(['m1']);
    const calls = await adapter.list(connection, scope, 'calls', { cursor: null, limit: 100 });
    expect(calls.records.map((r) => r.objectId)).toEqual(['m3']);
  });
});

describe('an email, as the words in it', () => {
  it('keeps where a link goes and drops what nobody reads', () => {
    expect(
      htmlToText(
        '<!--[if mso]>x<![endif]--><div>Book <a href="https://x.test/b">here</a><br>Thanks&nbsp;&#8212; Chris</div>',
      ),
    ).toBe('Book here (https://x.test/b)\nThanks — Chris');
  });
});

describe("a customer's name", () => {
  it("comes from what was typed, not HighLevel's lowercased copy", () => {
    const [envelope] = adapter.normalize(
      {
        objectType: 'contact',
        objectId: 'con_1',
        payload: {
          id: 'con_1',
          firstName: 'bobby',
          lastName: 'barber',
          firstNameRaw: 'Bobby',
          lastNameRaw: 'Barber',
          contactName: 'bobby barber',
        },
      },
      {
        locationId: 'loc_1',
        installationId: 'conn_1',
        adapterVersion: '1',
        timezone: 'America/Chicago',
        defaultCountry: 'US',
        customFields: new Map(),
      },
    );
    expect(envelope!.data).toMatchObject({
      firstName: 'Bobby',
      lastName: 'Barber',
      fullName: 'Bobby Barber',
    });
  });

  it('is capitalized when it was typed all in lowercase, and left alone otherwise', () => {
    expect(nameCase('david')).toBe('David');
    expect(nameCase("mary-jane o'brien")).toBe("Mary-Jane O'Brien");
    expect(nameCase('McDonald')).toBe('McDonald');
    expect(nameCase('NYC SEO PRO')).toBe('NYC SEO PRO');
    expect(nameCase('(805) 319-3388')).toBe('(805) 319-3388');
    expect(nameCase('bob@example.com')).toBe('bob@example.com');
    expect(nameCase(null)).toBeNull();
  });
});

describe('what a GoHighLevel thread is made of', () => {
  const context = {
    locationId: 'loc_1',
    installationId: 'conn_1',
    adapterVersion: '1',
    timezone: 'America/Chicago',
    defaultCountry: 'US',
    customFields: new Map(),
  };

  it('reads a TYPE_PHONE thread as a text thread, carrying the number and the address', () => {
    const [envelope] = adapter.normalize(
      {
        objectType: 'conversation',
        objectId: 'cnv_1',
        payload: {
          id: 'cnv_1',
          type: 'TYPE_PHONE',
          contactId: 'con_1',
          phone: '+15125550101',
          email: 'dave@example.com',
        },
      },
      context,
    );
    expect(envelope!.data).toMatchObject({
      channel: 'sms',
      counterpart: '+15125550101',
      phone: '+15125550101',
      email: 'dave@example.com',
    });
  });

  it("keeps an email's subject, and names the channel a chat came from", () => {
    const [email] = adapter.normalize(
      {
        objectType: 'message',
        objectId: 'm1',
        parentObjectId: 'cnv_1',
        payload: {
          id: 'm1',
          messageType: 'TYPE_EMAIL',
          direction: 'outbound',
          body: 'Here is your invoice.',
          meta: { email: { subject: 'Your invoice' } },
        },
      },
      context,
    );
    expect(email!.data).toMatchObject({ channel: 'email', subject: 'Your invoice' });
    const [facebook] = adapter.normalize(
      {
        objectType: 'message',
        objectId: 'm2',
        parentObjectId: 'cnv_1',
        payload: { id: 'm2', messageType: 'TYPE_FACEBOOK', direction: 'inbound', body: 'Hi' },
      },
      context,
    );
    expect(facebook!.data).toMatchObject({ channel: 'chat', channelName: 'facebook' });
  });

  it('files dialer and phone-menu calls as calls, and leaves chat notices out', async () => {
    serve((url) =>
      url.pathname === '/conversations/search'
        ? { conversations: [{ id: 'cnv_1', lastMessageDate: 1 }], total: 1 }
        : {
            messages: {
              messages: [
                { id: 'c1', messageType: 'TYPE_CUSTOM_CALL', dateAdded: '2026-01-01' },
                { id: 'c2', messageType: 'TYPE_IVR_CALL', dateAdded: '2026-01-01' },
                { id: 'n1', messageType: 'TYPE_LIVE_CHAT_INFO_MESSAGE', dateAdded: '2026-01-01' },
                { id: 'm1', messageType: 'TYPE_SMS_REACTION', dateAdded: '2026-01-01' },
              ],
              nextPage: false,
            },
          },
    );
    const calls = await adapter.list(connection, scope, 'calls', { cursor: null, limit: 100 });
    expect(calls.records.map((r) => r.objectId)).toEqual(['c1', 'c2']);
    const messages = await adapter.list(connection, scope, 'messages', {
      cursor: null,
      limit: 100,
    });
    expect(messages.records.map((r) => r.objectId)).toEqual(['m1']);
    const [reaction] = adapter.normalize(messages.records[0]!, context);
    expect(reaction!.data).toMatchObject({ channel: 'sms' });
  });

  it('asks for each email the list leaves without words, and brings each email of an exchange as itself', async () => {
    const emails: Record<string, Record<string, unknown>> = {
      em_1: {
        id: 'em_1',
        direction: 'inbound',
        dateAdded: '2026-01-02T10:00:00.000Z',
        from: 'Dave Smith <dave@example.com>',
        to: ['office@example.com'],
        subject: 'Question',
        body: '<p>Can you come <b>Tuesday</b>?</p>',
      },
      em_2: {
        id: 'em_2',
        direction: 'outbound',
        dateAdded: '2026-01-03T09:00:00.000Z',
        from: 'Office <office@example.com>',
        to: ['dave@example.com'],
        subject: 'Invoice',
        body: '<p>Here it is.</p>',
      },
      em_3: {
        id: 'em_3',
        direction: 'inbound',
        dateAdded: '2026-01-03T09:30:00.000Z',
        from: 'dave@example.com',
        to: ['office@example.com'],
        subject: 'Re: Invoice',
        body: 'Paid.',
      },
    };
    const asked = serve((url) => {
      if (url.pathname === '/conversations/search')
        return { conversations: [{ id: 'cnv_1', lastMessageDate: 1 }], total: 1 };
      if (url.pathname.startsWith('/conversations/messages/email/')) {
        const one = emails[decodeURIComponent(url.pathname.split('/').pop()!)];
        return one
          ? { emailMessage: one }
          : new Response(JSON.stringify({ message: 'Not found' }), { status: 404 });
      }
      const email = (id: string, ids: string[], extra: Record<string, unknown> = {}) => ({
        id,
        messageType: 'TYPE_EMAIL',
        dateAdded: '2026-01-02T10:00:00.000Z',
        ...extra,
        meta: { email: { messageIds: ids, direction: 'inbound', subject: `Listed ${id}` } },
      });
      return {
        messages: {
          messages: [
            // No words, and which way it went only under `meta.email`.
            email('m1', ['em_1']),
            // One entry for an exchange of two.
            email('m2', ['em_2', 'em_3']),
            // Its words are already here: nothing more to ask.
            email('m3', ['em_4'], { direction: 'outbound', body: 'See you then.' }),
            // One HighLevel no longer has: kept as it was listed.
            email('m4', ['em_gone']),
          ],
          nextPage: false,
        },
      };
    });
    const page = await adapter.list(connection, scope, 'messages', { cursor: null, limit: 100 });
    expect(page.records.map((r) => r.objectId)).toEqual(['m1', 'm2', 'em_3', 'm3', 'm4']);
    const lookedUp = asked
      .filter((u) => u.pathname.startsWith('/conversations/messages/email/'))
      .map((u) => u.pathname.split('/').pop());
    expect(lookedUp.sort()).toEqual(['em_1', 'em_2', 'em_3', 'em_gone']);

    const data = page.records.map((r) => adapter.normalize(r, context)[0]!.data);
    expect(data[0]).toMatchObject({
      direction: 'inbound',
      fromAddress: 'dave@example.com',
      toAddresses: ['office@example.com'],
      subject: 'Question',
      body: null,
      bodyHtml: '<p>Can you come <b>Tuesday</b>?</p>',
    });
    expect(data[1]).toMatchObject({
      direction: 'outbound',
      subject: 'Invoice',
      toAddresses: ['dave@example.com'],
      occurredAt: '2026-01-03T09:00:00.000Z',
      providerMessageId: 'm2',
    });
    expect(data[2]).toMatchObject({
      direction: 'inbound',
      subject: 'Re: Invoice',
      body: 'Paid.',
      bodyHtml: null,
      occurredAt: '2026-01-03T09:30:00.000Z',
      providerMessageId: 'em_3',
    });
    expect(data[3]).toMatchObject({ direction: 'outbound', body: 'See you then.' });
    // Its direction was only under `meta.email` too, and it was the customer's.
    expect(data[4]).toMatchObject({ direction: 'inbound', subject: 'Listed m4', body: null });
  });

  it('keeps a customer who texted STOP from being texted, whichever word HighLevel used for it', () => {
    const consent = (dndSettings: Record<string, unknown>, dnd = false) =>
      (
        adapter.normalize(
          {
            objectType: 'contact',
            objectId: 'con_1',
            payload: { id: 'con_1', firstName: 'Dave', phone: '+15125550101', dnd, dndSettings },
          },
          context,
        )[0]!.data as { consent: { channel: string; state: string }[] }
      ).consent.find((c) => c.channel === 'sms')!.state;
    expect(consent({ SMS: { status: 'permanent', message: 'STOP_KEYWORD' } })).toBe('opted_out');
    expect(consent({ SMS: { status: 'active' } })).toBe('opted_out');
    expect(consent({ SMS: { status: 'inactive' } })).toBe('unknown');
    expect(consent({})).toBe('unknown');
    expect(consent({}, true)).toBe('opted_out');
  });

  it('reads a booked call as a step on the way, and only a won or lost name as won or lost', () => {
    const [pipeline] = adapter.normalize(
      {
        objectType: 'pipeline',
        objectId: 'pip_1',
        payload: {
          id: 'pip_1',
          name: 'Prospect Funnel',
          stages: [
            { id: 'st_1', name: 'New Lead' },
            { id: 'st_2', name: 'Booked Call' },
            { id: 'st_3', name: 'Ai Booked Sales Call ' },
            { id: 'st_4', name: 'Signed Up For Service' },
            { id: 'st_5', name: 'Closed Lost' },
          ],
        },
      },
      context,
    );
    const stages = (pipeline!.data as { stages: { name: string; kind: string }[] }).stages;
    expect(stages.map((st) => st.kind)).toEqual(['open', 'open', 'open', 'won', 'lost']);
  });

  it('reads a plan whose first payment never went through as over, not as running', () => {
    const plan = (status: string) =>
      adapter.normalize(
        {
          objectType: 'subscription',
          objectId: `sub_${status}`,
          payload: { _id: `sub_${status}`, status, amount: 99, contactId: 'con_1' },
        },
        context,
      )[0]!.data as { status: string };
    expect(plan('incomplete_expired').status).toBe('cancelled');
    expect(plan('canceled').status).toBe('cancelled');
    expect(plan('active').status).toBe('active');
    expect(plan('past_due').status).toBe('past_due');
  });

  it('asks each product for its prices, which the list leaves off', async () => {
    serve((url) => {
      if (url.pathname === '/products/')
        return {
          products: [
            { _id: 'prd_1', name: 'SEO 500', hasPrices: false, availableInStore: false },
            { _id: 'prd_2', name: 'Free consult', hasPrices: false },
          ],
          total: [{ total: 2 }],
        };
      if (url.pathname === '/products/prd_1/price')
        return { prices: [{ _id: 'pr_1', name: '500', amount: 500, currency: 'USD' }], total: 1 };
      return { prices: [], total: 0 };
    });
    const page = await adapter.list(connection, scope, 'products', { cursor: null, limit: 100 });
    const data = page.records.map(
      (r) => adapter.normalize(r, context)[0]!.data as { name: string; unitPriceCents: number },
    );
    // Out of the online store, and still sold.
    expect(
      page.records.map(
        (r) => (adapter.normalize(r, context)[0]!.data as { active: boolean }).active,
      ),
    ).toEqual([true, true]);
    expect(data.map((d) => [d.name, d.unitPriceCents])).toEqual([
      ['SEO 500', 50_000],
      ['Free consult', 0],
    ]);
  });

  it('brings every price of a product as a choice, priced at the difference', () => {
    // 2026-11-23: "Local SEO Optimization" had 3 prices over there and came across with the first one only.
    type Product = {
      unitPriceCents: number;
      options: { name: string; choices: { label: string; priceCents: number }[] }[];
    };
    const [seo] = adapter.normalize(
      {
        objectType: 'product',
        objectId: 'prd_seo',
        parentObjectId: null,
        sourceCreatedAt: null,
        sourceUpdatedAt: null,
        sourceDeletedAt: null,
        payload: {
          _id: 'prd_seo',
          name: 'Local SEO Optimization',
          prices: [
            {
              _id: 'p1',
              name: 'Growth',
              amount: 997,
              type: 'recurring',
              recurring: { interval: 'month' },
            },
            {
              _id: 'p2',
              name: 'Starter',
              amount: 497,
              type: 'recurring',
              recurring: { interval: 'month' },
            },
            { _id: 'p3', name: 'Setup', amount: 1500, type: 'one_time' },
            { _id: 'p4', amount: 1500, type: 'one_time' },
            { _id: 'p5', name: 'setup', amount: 2000, type: 'one_time' },
          ],
        },
      },
      context,
    );
    const data = seo!.data as Product;
    // The cheapest is the product's price, and every price is a choice that adds what it costs more.
    expect(data.unitPriceCents).toBe(49_700);
    expect(data.options).toEqual([
      {
        name: 'Price',
        choices: [
          { label: 'Growth (a month)', priceCents: 50_000 },
          { label: 'Starter (a month)', priceCents: 0 },
          { label: 'Setup', priceCents: 100_300 },
          { label: '$1500.00', priceCents: 100_300 },
          { label: 'setup 2', priceCents: 150_300 },
        ],
      },
    ]);
    expect(seo!.warnings.map((w) => w.code)).toEqual(['mapping.prices_as_choices']);
    expect(seo!.warnings[0]!.message).toContain('each price is a choice under Price');

    // One kind of variant over there, a price for each: it reads as that kind, by its own names.
    const [shirt] = adapter.normalize(
      {
        objectType: 'product',
        objectId: 'prd_shirt',
        parentObjectId: null,
        sourceCreatedAt: null,
        sourceUpdatedAt: null,
        sourceDeletedAt: null,
        payload: {
          _id: 'prd_shirt',
          name: 'T-shirt',
          variants: [
            {
              id: 'v1',
              name: 'Size',
              options: [
                { id: 's', name: 'Small' },
                { id: 'l', name: 'Large' },
              ],
            },
          ],
          prices: [
            { _id: 'p1', name: 'T-shirt / Small', amount: 12, variantOptionIds: ['s'] },
            { _id: 'p2', name: 'T-shirt / Large', amount: 14, variantOptionIds: ['l'] },
          ],
        },
      },
      context,
    );
    expect((shirt!.data as Product).options).toEqual([
      {
        name: 'Size',
        choices: [
          { label: 'Small', priceCents: 0 },
          { label: 'Large', priceCents: 200 },
        ],
      },
    ]);

    // One price is the product's price, with no choices.
    const [one] = adapter.normalize(
      {
        objectType: 'product',
        objectId: 'prd_one',
        parentObjectId: null,
        sourceCreatedAt: null,
        sourceUpdatedAt: null,
        sourceDeletedAt: null,
        payload: {
          _id: 'prd_one',
          name: 'Audit',
          prices: [{ _id: 'p1', name: 'Audit', amount: 250 }],
        },
      },
      context,
    );
    expect(one!.data).toMatchObject({ unitPriceCents: 25_000, options: [] });
    expect(one!.warnings).toEqual([]);
  });

  it('names a plan and its billing from its recurring product, and says so when it bills weekly', () => {
    const plan = (every: Record<string, unknown>) =>
      adapter.normalize(
        {
          objectType: 'subscription',
          objectId: 'sub_1',
          payload: {
            _id: 'sub_1',
            status: 'active',
            amount: 300,
            contactId: 'con_1',
            subscriptionStartDate: '2026-03-11T15:42:10.871Z',
            recurringProduct: {
              product: { name: 'CRM Quarterly Partnership' },
              price: { recurring: every },
            },
          },
        },
        context,
      )[0]!;
    const quarterly = plan({ interval: 'month', intervalCount: 3 });
    expect(quarterly.data).toMatchObject({
      planName: 'CRM Quarterly Partnership',
      priceCents: 30_000,
      interval: 'month',
      intervalCount: 3,
      startedOn: '2026-03-11',
    });
    const weekly = plan({ interval: 'week', intervalCount: 2 });
    expect(weekly.data).toMatchObject({ interval: 'month', intervalCount: 1 });
    expect(weekly.warnings.map((w) => w.code)).toContain('mapping.plan_interval_narrowed');
  });

  it('brings a recurring invoice as a plan billed by invoice, with its next date and its tax', () => {
    const schedule = (extra: Record<string, unknown> = {}) =>
      adapter.normalize(
        {
          objectType: 'invoice_schedule',
          objectId: 'sch_1',
          payload: {
            _id: 'sch_1',
            name: 'Diamond SEO',
            status: 'active',
            liveMode: true,
            schedule: { rrule: { intervalType: 'monthly', interval: 1, startDate: '2025-01-29' } },
            items: [
              { name: 'SEO', qty: 1, amount: 1200, taxes: [{ name: 'Sales tax', rate: 8.25 }] },
              { name: 'Reporting', qty: 2, amount: 150 },
            ],
            discount: { type: 'fixed', value: 0 },
            total: 1599.0,
            contactDetails: { id: 'con_9', email: 'crystle@example.com', phoneNo: '+15125550199' },
            ...extra,
          },
        },
        context,
      );
    const [plan] = schedule();
    expect(plan!.canonicalType).toBe('subscription');
    expect(plan!.category).toBe('recurring_invoices');
    expect(plan!.data).toMatchObject({
      planName: 'Diamond SEO',
      priceCents: 150_000,
      interval: 'month',
      intervalCount: 1,
      status: 'active',
      startedOn: '2025-01-29',
      collection: 'invoice',
      taxable: true,
      taxRateBp: 825,
      externalId: null,
      customerEmail: 'crystle@example.com',
    });
    // The next 29th from today, counted from where it started: never a day that has gone.
    const next = (plan!.data as { nextBillingOn: string }).nextBillingOn;
    expect(next.slice(8)).toMatch(/^(29|28)$/);
    expect(next >= new Date().toISOString().slice(0, 10)).toBe(true);
    expect(plan!.warnings.map((w) => w.code)).toContain('mapping.schedule_lines_joined');
    expect(plan!.relationships[0]).toMatchObject({ objectType: 'contact', objectId: 'con_9' });

    // One that charged their card there says so; HighLevel's own next run wins when it names one.
    const soon = new Date(Date.now() + 3 * 86_400_000).toISOString();
    const [card] = schedule({
      autoPayment: { enable: true, type: 'card' },
      schedule: {
        executeAt: soon,
        rrule: { intervalType: 'monthly', interval: 1, startDate: '2025-01-29' },
      },
    });
    expect(card!.data).toMatchObject({ collection: 'card' });
    expect((card!.data as { nextBillingOn: string }).nextBillingOn).toBe(
      new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date(soon)),
    );

    // Over, whatever it was called, or run past its end date: history, with no next date.
    const [done] = schedule({ status: 'completed' });
    expect(done!.data).toMatchObject({ status: 'cancelled', nextBillingOn: null });
    const [ended] = schedule({
      schedule: {
        rrule: {
          intervalType: 'monthly',
          interval: 1,
          startDate: '2024-01-05',
          endDate: '2024-06-05',
        },
      },
    });
    expect(ended!.data).toMatchObject({ status: 'cancelled' });

    // A draft never sent anything, and a test-mode one never billed anybody: neither comes across.
    expect(schedule({ status: 'draft' })).toEqual([]);
    expect(schedule({ liveMode: false })).toEqual([]);
  });

  it('counts recurring invoices without drafts, asking with the offset the list insists on', async () => {
    const calls = serve((url) => {
      if (url.pathname === '/invoices/schedule')
        return {
          schedules: [
            { _id: 's1', status: 'active', liveMode: true },
            { _id: 's2', status: 'draft', liveMode: true },
            { _id: 's3', status: 'active', liveMode: true },
          ],
          total: 3,
        };
      return {};
    });
    const seen: { category: string; count: number; countQuality: string }[] = [];
    for await (const r of adapter.scan(connection, scope)) seen.push(r);
    expect(seen.find((r) => r.category === 'recurring_invoices')).toMatchObject({
      count: 2,
      countQuality: 'complete',
    });
    const asked = calls.find((c) => c.pathname === '/invoices/schedule')!;
    expect(asked.searchParams.get('offset')).toBe('0');
    expect(asked.searchParams.get('altId')).toBe('loc_1');
  });

  it('ties an invoice a recurring invoice raised to that plan', () => {
    const [bill] = adapter.normalize(
      {
        objectType: 'invoice',
        objectId: 'inv_9',
        payload: {
          _id: 'inv_9',
          status: 'paid',
          total: 1500,
          amountPaid: 1500,
          scheduleId: 'sch_1',
        },
      },
      context,
    );
    expect(bill!.data).toMatchObject({ planRef: 'sch_1' });
  });

  it('keeps a schedule on the last day of the month counting from the 31st', () => {
    const [plan] = adapter.normalize(
      {
        objectType: 'invoice_schedule',
        objectId: 'sch_2',
        payload: {
          _id: 'sch_2',
          name: 'Month-end retainer',
          status: 'active',
          liveMode: true,
          schedule: {
            rrule: {
              intervalType: 'monthly',
              interval: 1,
              startDate: '2026-02-10',
              dayOfMonth: -1,
            },
          },
          total: 500,
        },
      },
      context,
    );
    // February has no 31st, so it counts from the January one: still the last day, every month.
    expect(plan!.data).toMatchObject({ cycleAnchorOn: '2026-01-31' });
  });

  it('stops a switched-over recurring invoice there only when the sign-in may, and never a card plan', async () => {
    const asked: { url: URL; method: string; body: unknown }[] = [];
    let answer = 200;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL, init?: RequestInit) => {
        asked.push({
          url: new URL(String(input)),
          method: init?.method ?? 'GET',
          body: init?.body ? JSON.parse(String(init.body)) : null,
        });
        return new Response('{}', { status: answer });
      }),
    );
    const bill = {
      objectType: 'invoice_schedule',
      objectId: 'sch_1',
      planName: 'Diamond SEO',
      customerName: 'Crystle',
    };
    expect(await adapter.stopRepeatBill!(connection, scope, bill)).toEqual({ stopped: true });
    expect(asked[0]).toMatchObject({
      method: 'POST',
      body: { altId: 'loc_1', altType: 'location' },
    });
    expect(asked[0]!.url.pathname).toBe('/invoices/schedule/sch_1/cancel');
    // A token not allowed to write them is refused there, and that is the answer.
    answer = 401;
    expect(await adapter.stopRepeatBill!(connection, scope, bill)).toEqual({
      stopped: false,
      reason: 'not_allowed',
    });
    // A sign-in that says what it was granted, without the write, isn't even asked.
    const reader = {
      ...connection,
      authKind: 'oauth' as const,
      scopes: ['invoices/schedule.readonly'],
    };
    expect(await adapter.stopRepeatBill!(reader, scope, bill)).toEqual({
      stopped: false,
      reason: 'not_allowed',
    });
    // HighLevel's API can't cancel a payment plan.
    const card = { ...bill, objectType: 'subscription', objectId: 'sub_1' };
    expect(await adapter.stopRepeatBill!(connection, scope, card)).toEqual({
      stopped: false,
      reason: 'cannot',
    });
    expect(asked).toHaveLength(2);
    expect(adapter.repeatBillStopSteps!(card)).toContain('Payments → Subscriptions');
    expect(adapter.repeatBillStopSteps!(bill)).toContain('“Diamond SEO” for Crystle');
  });

  it('keeps a note as it was typed, a missed call as no time at all, and a product as its words', () => {
    const [note] = adapter.normalize(
      {
        objectType: 'note',
        objectId: 'n1',
        payload: {
          id: 'n1',
          body: '<p style="margin: 0px">HVAC Company</p>',
          bodyText: 'HVAC Company',
        },
      },
      context,
    );
    expect(note!.data).toMatchObject({ body: 'HVAC Company' });
    const [call] = adapter.normalize(
      {
        objectType: 'call',
        objectId: 'c1',
        parentObjectId: 'cnv_1',
        payload: {
          id: 'c1',
          messageType: 'TYPE_CALL',
          meta: { call: { status: 'no-answer', duration: 0 } },
        },
      },
      context,
    );
    expect(call!.data).toMatchObject({ durationSeconds: 0 });
    const [product] = adapter.normalize(
      {
        objectType: 'product',
        objectId: 'p1',
        payload: { _id: 'p1', name: 'Hosting', description: '<p>Monthly <b>hosting</b>.</p>' },
      },
      context,
    );
    expect(product!.data).toMatchObject({ description: 'Monthly hosting.' });
  });

  it('dates a paid invoice by its payment, not by the last time the invoice was touched', async () => {
    serve((url) =>
      url.pathname === '/payments/transactions'
        ? {
            data: [
              { entityId: 'inv_1', status: 'succeeded', createdAt: '2026-08-31T10:00:00.000Z' },
              { entityId: 'inv_1', status: 'failed', createdAt: '2026-09-02T10:00:00.000Z' },
            ],
            totalCount: 2,
          }
        : {
            invoices: [
              {
                _id: 'inv_1',
                status: 'paid',
                total: 299,
                amountPaid: 299,
                updatedAt: '2026-09-03T10:00:00.000Z',
              },
              {
                _id: 'inv_2',
                status: 'sent',
                total: 50,
                amountPaid: 0,
                updatedAt: '2026-09-03T10:00:00.000Z',
              },
            ],
            total: 2,
          },
    );
    const page = await adapter.list(connection, scope, 'invoices', { cursor: null, limit: 100 });
    const [paid, unpaid] = page.records.map(
      (r) => adapter.normalize(r, context)[0]!.data as { paidAt: string },
    );
    expect(paid!.paidAt).toBe('2026-08-31T10:00:00.000Z');
    expect(unpaid!.paidAt).toBe('2026-09-03T10:00:00.000Z');
  });

  it('carries on from the invoices into the money that never had one, as paid invoices', async () => {
    serve((url) => {
      if (url.pathname === '/payments/transactions')
        return url.searchParams.get('entityId')
          ? { data: [], totalCount: 0 }
          : {
              data: [
                {
                  _id: 'tx_order',
                  entityType: 'order',
                  entityId: 'ord_1',
                  status: 'succeeded',
                  amount: 300,
                  currency: 'usd',
                  subscriptionId: 'sub_stripe_1',
                  contactId: 'con_1',
                  contactEmail: 'dave@example.com',
                  createdAt: '2026-09-20T20:01:55.783Z',
                },
                {
                  _id: 'tx_manual',
                  entityType: 'manual',
                  status: 'succeeded',
                  amount: 1000,
                  contactId: 'con_1',
                  entitySourceMeta: { description: 'LeadFlow Setup Fee -  Joint' },
                  createdAt: '2026-03-01T10:00:00.000Z',
                },
                {
                  _id: 'tx_inv',
                  entityType: 'invoice',
                  status: 'succeeded',
                  amount: 50,
                  createdAt: '2026-01-01',
                },
                {
                  _id: 'tx_failed',
                  entityType: 'order',
                  status: 'failed',
                  amount: 300,
                  createdAt: '2026-01-01',
                },
                // A free sign-up: nothing moved.
                {
                  _id: 'tx_free',
                  entityType: 'order',
                  status: 'succeeded',
                  amount: 0,
                  createdAt: '2026-01-01',
                },
              ],
              totalCount: 5,
            };
      if (url.pathname === '/payments/orders/ord_1')
        return { items: [{ name: 'Marketing Automation - Monthly' }] };
      return { invoices: [], total: 0 };
    });
    const first = await adapter.list(connection, scope, 'invoices', { cursor: null, limit: 100 });
    expect(first.done).toBe(false);
    const second = await adapter.list(connection, scope, 'invoices', {
      cursor: first.cursor,
      limit: 100,
    });
    expect(second.done).toBe(true);
    expect(second.records.map((r) => [r.objectType, r.objectId])).toEqual([
      ['payment', 'tx_order'],
      ['payment', 'tx_manual'],
    ]);
    const [order, manual] = second.records.map((r) => adapter.normalize(r, context)[0]!);
    expect(order!.canonicalType).toBe('invoice');
    expect(order!.data).toMatchObject({
      title: 'Marketing Automation - Monthly',
      status: 'paid',
      totalCents: 30_000,
      paidCents: 30_000,
      paidAt: '2026-09-20T20:01:55.783Z',
      purpose: 'subscription',
      planRef: 'sub_stripe_1',
      customerEmail: 'dave@example.com',
    });
    expect(manual!.data).toMatchObject({
      title: 'LeadFlow Setup Fee - Joint',
      purpose: 'quick',
      totalCents: 100_000,
    });
  });

  it('counts invoices by asking the way the list insists on, with an offset', async () => {
    const calls = serve((url) => {
      if (url.pathname === '/invoices/' && !url.searchParams.has('offset'))
        return { statusCode: 422, message: ['offset should not be empty'] };
      if (url.pathname === '/invoices/') return { invoices: [{ _id: 'inv_1' }], total: 146 };
      if (url.pathname.endsWith('/tags'))
        return {
          tags: [
            { id: 't1', name: 'a' },
            { id: 't2', name: 'b' },
          ],
        };
      return {};
    });
    const seen: { category: string; count: number; countQuality: string }[] = [];
    for await (const r of adapter.scan(connection, scope)) seen.push(r);
    expect(seen.find((r) => r.category === 'invoices')).toMatchObject({
      count: 146,
      countQuality: 'complete',
    });
    // The tags list answers with every tag whatever the limit, so that is a whole count, not "at least".
    expect(seen.find((r) => r.category === 'tags')).toMatchObject({
      count: 2,
      countQuality: 'complete',
    });
    expect(calls.find((c) => c.pathname === '/invoices/')!.searchParams.get('offset')).toBe('0');
  });

  it('counts email templates without the folders they are listed among', async () => {
    serve((url) =>
      url.pathname === '/emails/builder'
        ? {
            builders: [
              { id: 't1', templateType: 'builder' },
              { id: 't2', templateType: 'builder' },
              { id: 'f1', templateType: 'folder' },
            ],
            total: [{ total: 3 }],
          }
        : {},
    );
    const seen: { category: string; count: number; countQuality: string }[] = [];
    for await (const r of adapter.scan(connection, scope)) seen.push(r);
    expect(seen.find((r) => r.category === 'templates')).toMatchObject({
      count: 2,
      countQuality: 'complete',
    });
  });

  it('asks again when HighLevel says its own command timed out, which it says with a 401', async () => {
    let answered = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        answered += 1;
        return answered === 1
          ? new Response(JSON.stringify({ statusCode: 401, message: 'Command timed out' }), {
              status: 401,
            })
          : new Response(JSON.stringify({ tags: [{ id: 'tag_1', name: 'vip' }] }), {
              status: 200,
            });
      }),
    );
    const page = await adapter.list(connection, scope, 'tags', { cursor: null, limit: 100 });
    expect(page.records.map((r) => r.objectId)).toEqual(['tag_1']);
    expect(answered).toBe(2);
  }, 15_000);

  it('asks again when a request times out, rather than failing the page', async () => {
    let dropped = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        if (dropped < 1) {
          dropped += 1;
          throw new TypeError('fetch failed');
        }
        return new Response(JSON.stringify({ tags: [{ id: 'tag_1', name: 'vip' }] }), {
          status: 200,
        });
      }),
    );
    const page = await adapter.list(connection, scope, 'tags', { cursor: null, limit: 100 });
    expect(page.records.map((r) => r.objectId)).toEqual(['tag_1']);
    expect(dropped).toBe(1);
  }, 15_000);
});

describe('a file behind a signed link', () => {
  it('knows when the link ran out, in the forms Google and Amazon sign them', () => {
    expect(
      linkExpiry(
        'https://storage.googleapis.com/highlevel-backend.appspot.com/receipts/r.pdf?GoogleAccessId=x&Expires=1749515963&Signature=y',
      )?.toISOString(),
    ).toBe('2025-06-10T00:39:23.000Z');
    expect(
      linkExpiry(
        'https://storage.googleapis.com/b/o.pdf?X-Goog-Date=20250101T000000Z&X-Goog-Expires=3600&X-Goog-Signature=z',
      )?.toISOString(),
    ).toBe('2025-01-01T01:00:00.000Z');
    expect(
      linkExpiry(
        'https://bucket.s3.amazonaws.com/o.pdf?X-Amz-Date=20250102T030405Z&X-Amz-Expires=60',
      ),
    ).toEqual(new Date('2025-01-02T03:05:05.000Z'));
    expect(linkExpiry('https://brand.example.com/photo.jpg')).toBeNull();
    expect(linkExpiry('not a link')).toBeNull();
  });
});
