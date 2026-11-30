/**
 * Paying for a founding seat (0093), end to end on the stand-in provider: somebody presses Pay, the worker makes
 * the Stripe page, the page is paid, Stripe's signed event arrives at our own account's endpoint, and the seat
 * goes active with its plan. And the other ways it goes: the page lapses, an event is forged, an event signed
 * for the Connect endpoint is sent here instead.
 *
 * The first block needs no database: it checks what the real Stripe adapter sends and accepts, over a stubbed
 * fetch — our own money needs only our own key, carries no business's account, and our own events are verified
 * with their own secret.
 */
import { createHash, randomUUID } from 'node:crypto';
import {
  balanceHeadline,
  billingStatus,
  executeCommand,
  executeQuery,
  foundingBuy,
  foundingMine,
  foundingPayRenewal,
  foundingSetRenewing,
  foundingStartCheckout,
  organizationCreate,
  walletGet,
  type HumanActor,
} from '@hfos/core/server';
import { rows, sql } from '@hfos/db/client';
import { closeTestDbs, createTestUser, testDbs, type TestUser } from '@hfos/db/testing';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { processDeliveries } from '../src/deliveries';
import { foundingRenewalFailedEmail, foundingRenewedEmail } from '../src/emails/templates';
import {
  planFoundingRenewals,
  SELF_SERVE_PAGE_MINUTES,
  sendTrialEnding,
} from '../src/founding/checkout';
import { handlers } from '../src/handlers/index';
import { buildHttpServer } from '../src/http/server';
import { processJobs, type JobContext } from '../src/jobs';
import { runRecharge, sweepWallet } from '../src/money/recharge';
import { processOnce } from '../src/outbox';
import {
  FAKE_CARDS,
  FAKE_STRIPE_PLATFORM_WEBHOOK_SECRET,
  FAKE_STRIPE_WEBHOOK_SECRET,
} from '../src/payments/fake';
import { hmacHex } from '../src/payments/provider';
import {
  createStripePayments,
  readStripeCheckoutEvent,
  readStripeRefundEvent,
} from '../src/payments/stripe';
import type { Opinly } from '../src/opinly';
import { processors } from '../src/processors/index';
import { jobs } from '../src/scheduled';
import { testServices, type TestServices } from './helpers';

const WORKER_ID = `vitest-founding-checkout-${process.pid}`;

// ---------- the Stripe adapter, over a stubbed fetch ----------

function stripeWatching(opts: { clientId?: string | null; platformWebhookSecret?: string | null }) {
  const calls: { url: string; headers: Record<string, string>; body: string }[] = [];
  const fetchStub = async (url: string | URL, init?: RequestInit): Promise<Response> => {
    calls.push({
      url: String(url),
      headers: Object.fromEntries(
        Object.entries((init?.headers ?? {}) as Record<string, string>).map(([k, v]) => [
          k.toLowerCase(),
          v,
        ]),
      ),
      body: String(init?.body ?? ''),
    });
    return new Response(
      JSON.stringify({
        id: 'cs_test_1',
        url: 'https://checkout.stripe.com/c/pay/cs_test_1',
        expires_at: 1_900_000_000,
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  };
  const provider = createStripePayments({
    clientId: opts.clientId ?? null,
    secretKey: 'sk_test_ours',
    publishableKey: null,
    webhookSecret: 'whsec_connect',
    platformWebhookSecret: opts.platformWebhookSecret ?? null,
    fetch: fetchStub as typeof fetch,
  });
  return { provider, calls };
}

const checkoutInput = {
  checkoutId: '7b0d7e3e-6c61-4f0e-9d0a-3d1f5b0b8a11',
  amountCents: 49_700,
  productName: 'HandsFreeOS — Founding Customer',
  description: 'Paid once.',
  successUrl: 'https://app.test/founding/checkout/x?back=paid',
  cancelUrl: 'https://app.test/founding/checkout/x?back=cancel',
  customerEmail: 'dana@example.com',
  metadata: { workspace_id: 'ws-1' },
  idempotencyKey: 'founding-checkout-x',
};

const signed = (secret: string, body: string, at = Date.now()) => {
  const t = Math.floor(at / 1000);
  return { 'stripe-signature': `t=${t},v1=${hmacHex(secret, `${t}.${body}`)}` };
};

describe('Stripe Checkout, in our own account', () => {
  it('needs only our own key — not the Connect client id — and carries no business account', async () => {
    const { provider, calls } = stripeWatching({ clientId: null });
    const page = await provider.platform.createCheckout(checkoutInput);
    expect(page).toEqual({
      sessionRef: 'cs_test_1',
      url: 'https://checkout.stripe.com/c/pay/cs_test_1',
      expiresAt: new Date(1_900_000_000 * 1000).toISOString(),
    });
    expect(calls).toHaveLength(1);
    const call = calls[0]!;
    expect(call.url).toBe('https://api.stripe.com/v1/checkout/sessions');
    expect(call.headers).not.toHaveProperty('stripe-account');
    expect(call.headers['authorization']).toBe('Bearer sk_test_ours');
    expect(call.headers['idempotency-key']).toBe('founding-checkout-x');
    const form = new URLSearchParams(call.body);
    expect(form.get('mode')).toBe('payment');
    expect(form.get('payment_method_types[0]')).toBe('card');
    expect(form.get('line_items[0][price_data][unit_amount]')).toBe('49700');
    expect(form.get('line_items[0][price_data][currency]')).toBe('usd');
    expect(form.get('client_reference_id')).toBe(checkoutInput.checkoutId);
    expect(form.get('metadata[founding_checkout_id]')).toBe(checkoutInput.checkoutId);
    expect(form.get('payment_intent_data[metadata][founding_checkout_id]')).toBe(
      checkoutInput.checkoutId,
    );
    expect(form.get('customer_email')).toBe('dana@example.com');
  });

  it('makes a free trial’s page in setup mode: it keeps the card and charges nothing', async () => {
    const { provider, calls } = stripeWatching({ clientId: null });
    await provider.platform.createCheckout({
      ...checkoutInput,
      amountCents: 7_760,
      productName: 'HandsFreeOS — Founding Monthly: 14 days free',
      description: 'Nothing is charged today.',
      saveCard: true,
      setupOnly: true,
    });
    const form = new URLSearchParams(calls[0]!.body);
    expect(form.get('mode')).toBe('setup');
    expect(form.get('currency')).toBe('usd');
    expect(form.get('customer_creation')).toBe('always');
    expect(form.get('setup_intent_data[metadata][founding_checkout_id]')).toBe(
      checkoutInput.checkoutId,
    );
    expect(form.get('custom_text[submit][message]')).toBe('Nothing is charged today.');
    // Nothing to pay: no lines, and nothing for a payment.
    expect([...form.keys()].some((k) => k.startsWith('line_items'))).toBe(false);
    expect([...form.keys()].some((k) => k.startsWith('payment_intent_data'))).toBe(false);
  });

  it("verifies our own account's events with their own secret, and nothing else", () => {
    const { provider } = stripeWatching({ platformWebhookSecret: 'whsec_platform' });
    const body = JSON.stringify({ id: 'evt_1', type: 'checkout.session.completed' });
    const verify = (headers: Record<string, string>) =>
      provider.platform.webhooks.verify({ rawBody: body, headers, url: 'https://x' });
    expect(provider.platform.webhooks.configured).toBe(true);
    expect(verify(signed('whsec_platform', body))).toBe(true);
    // Signed for the Connect endpoint, sent to ours: refused.
    expect(verify(signed('whsec_connect', body))).toBe(false);
    // An old signature is a replay.
    expect(verify(signed('whsec_platform', body, Date.now() - 10 * 60_000))).toBe(false);
    expect(verify({})).toBe(false);
  });

  it('verifies nothing until the secret is on the server', () => {
    const { provider } = stripeWatching({ platformWebhookSecret: null });
    const body = '{}';
    expect(provider.platform.webhooks.configured).toBe(false);
    expect(
      provider.platform.webhooks.verify({
        rawBody: body,
        headers: signed('whsec_platform', body),
        url: 'https://x',
      }),
    ).toBe(false);
  });

  it('reads a checkout event, and never one from a connected account', () => {
    const event = (extra: Record<string, unknown>) =>
      JSON.stringify({
        id: 'evt_1',
        type: 'checkout.session.completed',
        data: {
          object: {
            id: 'cs_1',
            metadata: { founding_checkout_id: 'co_1' },
            payment_status: 'paid',
            payment_intent: 'pi_1',
            amount_total: 49_700,
          },
        },
        ...extra,
      });
    expect(readStripeCheckoutEvent(event({}))).toEqual({
      id: 'evt_1',
      type: 'checkout.session.completed',
      sessionRef: 'cs_1',
      checkoutId: 'co_1',
      rcsRequestId: null,
      renewalFor: null,
      textingFeeId: null,
      customerRef: null,
      paymentStatus: 'paid',
      paymentRef: 'pi_1',
      amountTotal: 49_700,
    });
    expect(readStripeCheckoutEvent(event({ account: 'acct_somebody' }))).toBeNull();
    expect(readStripeCheckoutEvent(event({ type: 'payment_intent.succeeded' }))).toBeNull();
    expect(readStripeCheckoutEvent('not json')).toBeNull();
  });

  it('reads a refund event, and never one from a connected account', () => {
    const event = (extra: Record<string, unknown>, refund: Record<string, unknown> = {}) =>
      JSON.stringify({
        id: 'evt_2',
        type: 'refund.updated',
        data: {
          object: {
            id: 're_1',
            object: 'refund',
            payment_intent: 'pi_1',
            amount: 10_000,
            status: 'requires_action',
            created: 1_900_000_000,
            ...refund,
          },
        },
        ...extra,
      });
    expect(readStripeRefundEvent(event({}))).toEqual({
      id: 'evt_2',
      type: 'refund.updated',
      refundRef: 're_1',
      paymentRef: 'pi_1',
      amountCents: 10_000,
      status: 'pending',
      refundedAt: new Date(1_900_000_000 * 1000).toISOString(),
    });
    expect(readStripeRefundEvent(event({}, { status: 'canceled' }))?.status).toBe('canceled');
    expect(readStripeRefundEvent(event({ account: 'acct_somebody' }))).toBeNull();
    expect(readStripeRefundEvent(event({ type: 'charge.refunded' }))).toBeNull();
    expect(readStripeRefundEvent(event({}, { payment_intent: null }))).toBeNull();
    expect(readStripeRefundEvent('not json')).toBeNull();
  });
});

// ---------- the whole loop, on the stand-in ----------

const PAID = 'test_worker_paid';
const MONTHLY = 'test_worker_monthly';
const actor = (u: TestUser): HumanActor => ({
  type: 'human',
  userId: u.id,
  email: u.email,
  claims: u.claims,
});
const meta = () => ({ correlationId: randomUUID(), channel: 'test' as const });
const api = () => testDbs().api.db;
const admin = () => testDbs().admin.db;

let owner: TestUser;
let workspaceId: string;
let organizationId: string;
let s: TestServices;
let app: FastifyInstance;

/** What the website's analytics was told: the stand-in for Opinly's API, as though OPINLY_API_KEY were set. */
const reported: { event: string; properties: Record<string, unknown>; opts: object }[] = [];
const opinly: Opinly = {
  track: async (event, properties, opts) => {
    reported.push({ event, properties, opts });
    return { ok: true };
  },
};

async function drain(timeoutMs = 15_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    for (const table of ['outbox', 'webhook_deliveries', 'scheduled_jobs'])
      await rows(
        admin(),
        sql`update ${sql.raw(`app.${table}`)} set locked_at = now(), locked_by = ${WORKER_ID}
            where status = 'pending' and workspace_id = ${workspaceId}`,
      );
    const d = { ...s, workerId: WORKER_ID, batchSize: 200, reservedOnly: true };
    const passes = [
      await processOnce({ ...d, handlers }),
      await processDeliveries({ ...d, processors }),
      await processJobs({ ...d, jobs }),
    ];
    if (!passes.some((p) => p.claimed > 0)) return;
    if (Date.now() > deadline) throw new Error('the worker did not finish in time');
  }
}

/** An approval as founding.approve writes it, with the link's token kept. */
async function approve(): Promise<{ token: string; grantId: string; email: string }> {
  const token = `${randomUUID()}${randomUUID()}`.replaceAll('-', '');
  const email = `${randomUUID()}@hfos.test`;
  const [grant] = await rows<{ id: string }>(
    admin(),
    sql`insert into platform.founding_grants (offer_id, organization_id, expires_at)
        values (${PAID}, ${organizationId}::uuid, now() + interval '14 days') returning id`,
  );
  await admin().execute(
    sql`insert into platform.founding_applications
          (offer_id, business_name, contact_name, email, status, claim_token_hash, claim_expires_at, grant_id)
        values (${PAID}, 'Checkout HVAC', 'Dana', ${email}, 'approved',
                ${createHash('sha256').update(token).digest()}, now() + interval '14 days', ${grant!.id}::uuid)`,
  );
  return { token, grantId: grant!.id, email };
}

async function checkout(checkoutId: string) {
  const [c] = await rows<{
    status: string;
    session_ref: string | null;
    session_url: string | null;
    payment_ref: string | null;
    problem: string;
  }>(
    admin(),
    sql`select status::text as status, session_ref, session_url, payment_ref, problem
        from platform.founding_checkouts where id = ${checkoutId}::uuid`,
  );
  return c!;
}

async function startPaying(): Promise<{ checkoutId: string; grantId: string; email: string }> {
  const { token, grantId, email } = await approve();
  const { output } = await executeCommand(
    api(),
    foundingStartCheckout,
    { token, workspaceId },
    actor(owner),
    meta(),
  );
  await drain();
  return { checkoutId: output.checkoutId, grantId, email };
}

beforeAll(async () => {
  owner = await createTestUser('founding-checkout-owner');
  const { output } = await executeCommand(
    api(),
    organizationCreate,
    { businessName: 'Checkout HVAC' },
    actor(owner),
    meta(),
  );
  workspaceId = output.workspaceId;
  organizationId = output.organizationId;
  s = testServices({ opinly });
  app = await buildHttpServer({
    ...s,
    httpDb: testDbs().worker.db,
    verifyToken: null,
    webOrigins: ['http://localhost:3000'],
  });
  // The stand-in's events arrive at this server's own routes, signed as Stripe signs them.
  s.payments.fake.setDeliver(async (delivery) => {
    const url = new URL(delivery.url);
    const res = await app.inject({
      method: 'POST',
      url: `${url.pathname}${url.search}`,
      headers: { 'content-type': 'application/json', ...delivery.headers },
      payload: delivery.body,
    });
    return { ok: res.statusCode >= 200 && res.statusCode < 300 };
  });
});
afterAll(async () => {
  // Off sale afterwards: an open paid offer makes every business made after it pick a plan first (20261027012700).
  await admin().execute(
    sql`update platform.founding_offers set status = 'closed'
        where id in (${PAID}, ${MONTHLY}) and status = 'open'`,
  );
  await app?.close();
  await closeTestDbs();
});

beforeEach(async () => {
  reported.length = 0;
  await admin().execute(sql`delete from platform.founding_checkouts where offer_id = ${PAID}`);
  await admin().execute(sql`delete from platform.founding_applications where offer_id = ${PAID}`);
  await admin().execute(sql`delete from platform.founding_grants where offer_id = ${PAID}`);
  await admin().execute(sql`delete from platform.founding_offers where id = ${PAID}`);
  await admin().execute(sql`delete from app.workspace_plans where workspace_id = ${workspaceId}`);
  await admin().execute(sql`delete from app.plan_cards where workspace_id = ${workspaceId}`);
  await admin().execute(
    sql`delete from app.plan_time_requests where workspace_id = ${workspaceId}`,
  );
  await admin().execute(
    sql`insert into platform.founding_offers
          (id, name, seat_cap, price_cents, status, starting_credit_cents, show_counter)
        values (${PAID}, 'Founding Customer', 5, 49700, 'open', 1000, false)`,
  );
});

describe('paying for a seat', () => {
  it('makes the page, and turns the seat on when Stripe says it is paid', async () => {
    const { checkoutId, grantId } = await startPaying();
    const opened = await checkout(checkoutId);
    expect(opened.status).toBe('open');
    expect(opened.session_url).toContain('/payments/fake/checkout/');

    const page = s.payments.fake.checkouts().find((p) => p.checkoutId === checkoutId)!;
    expect(page.amountCents).toBe(49_700);
    expect(page.successUrl).toBe(`http://localhost:3000/founding/checkout/${checkoutId}?back=paid`);
    await s.payments.fake.payCheckout(page.sessionRef);
    await drain();

    const paid = await checkout(checkoutId);
    expect(paid).toMatchObject({ status: 'paid', payment_ref: page.paymentRef, problem: '' });
    const [grant] = await rows<{ status: string }>(
      admin(),
      sql`select status::text as status from platform.founding_grants where id = ${grantId}::uuid`,
    );
    expect(grant!.status).toBe('active');
    const [plan] = await rows<{ plan: string }>(
      admin(),
      sql`select plan::text as plan from app.workspace_plans where workspace_id = ${workspaceId}`,
    );
    expect(plan!.plan).toBe('founding_lifetime');
    // The money is ours: a platform charge, in no business's account.
    expect(s.payments.fake.platformCharges().some((c) => c.id === page.paymentRef)).toBe(true);
  });

  it("tells the website's analytics when the page opens, then once what was taken, with the address the application used", async () => {
    const { checkoutId, email } = await startPaying();
    const seat = { value: 497, currency: 'USD', offer: PAID };
    // Before any money only that somebody is at the till. (The owner's sign-up, from making the business, is
    // reported too, and is not what this test is about.)
    expect(reported.filter((r) => r.event !== 'sign_up')).toEqual([
      {
        event: 'begin_checkout',
        properties: {
          ...seat,
          items: [{ item_id: PAID, item_name: 'Founding Customer', price: 497, quantity: 1 }],
        },
        opts: { externalEventId: `begin_checkout:${checkoutId}`, email },
      },
    ]);
    const page = s.payments.fake.checkouts().find((p) => p.checkoutId === checkoutId)!;
    await s.payments.fake.payCheckout(page.sessionRef);
    await drain();
    // The owner pays from an account under another address; the website only ever saw the application's.
    expect(owner.email).not.toBe(email);
    expect(reported.filter((r) => r.event === 'purchase')).toEqual([
      { event: 'purchase', properties: seat, opts: { externalEventId: checkoutId, email } },
    ]);
  });

  it("pays on the stand-in's own page the way a person would, and lands back in the app", async () => {
    const { checkoutId } = await startPaying();
    const page = new URL((await checkout(checkoutId)).session_url!);
    const rendered = await app.inject({ method: 'GET', url: page.pathname });
    expect(rendered.statusCode).toBe(200);
    expect(rendered.body).toContain('Pay $497.00');

    const paid = await app.inject({
      method: 'POST',
      url: page.pathname,
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      payload: 'decision=pay',
    });
    expect(paid.statusCode).toBe(302);
    expect(paid.headers.location).toBe(
      `http://localhost:3000/founding/checkout/${checkoutId}?back=paid`,
    );
    await drain();
    expect((await checkout(checkoutId)).status).toBe('paid');

    // A used page says so rather than taking the money twice.
    expect((await app.inject({ method: 'GET', url: page.pathname })).statusCode).toBe(400);
  });

  it('closes the checkout when its page lapses, and keeps the seat reserved', async () => {
    const { checkoutId, grantId } = await startPaying();
    const page = s.payments.fake.checkouts().find((p) => p.checkoutId === checkoutId)!;
    await s.payments.fake.expireCheckout(page.sessionRef);
    await drain();
    expect((await checkout(checkoutId)).status).toBe('expired');
    expect(reported.filter((r) => r.event === 'purchase')).toEqual([]);
    const [grant] = await rows<{ status: string }>(
      admin(),
      sql`select status::text as status from platform.founding_grants where id = ${grantId}::uuid`,
    );
    expect(grant!.status).toBe('reserved');
  });

  it('refuses an event that is unsigned, forged, or signed for the Connect endpoint', async () => {
    const { checkoutId } = await startPaying();
    const body = JSON.stringify({
      id: `evt_${randomUUID()}`,
      type: 'checkout.session.completed',
      created: Math.floor(Date.now() / 1000),
      data: {
        object: {
          id: 'cs_forged',
          metadata: { founding_checkout_id: checkoutId },
          payment_status: 'paid',
          payment_intent: 'pi_forged',
          amount_total: 49_700,
        },
      },
    });
    const send = (headers: Record<string, string>) =>
      app.inject({
        method: 'POST',
        url: '/webhooks/stripe/platform',
        headers: { 'content-type': 'application/json', ...headers },
        payload: body,
      });
    expect((await send({})).statusCode).toBe(403);
    expect((await send(signed('whsec_somebody_else', body))).statusCode).toBe(403);
    expect((await send(signed(FAKE_STRIPE_WEBHOOK_SECRET, body))).statusCode).toBe(403);
    await drain();
    expect((await checkout(checkoutId)).status).toBe('open');

    // The same bytes, properly signed for our own account, are believed — once, however often they come.
    const good = signed(FAKE_STRIPE_PLATFORM_WEBHOOK_SECRET, body);
    expect((await send(good)).statusCode).toBe(200);
    expect((await send(good)).statusCode).toBe(200);
    await drain();
    expect((await checkout(checkoutId)).status).toBe('paid');
    const [deliveries] = await rows<{ n: number | string }>(
      admin(),
      sql`select count(*) as n from app.webhook_deliveries
          where kind = 'founding_checkout' and workspace_id = ${workspaceId}
            and dedupe_key = ${JSON.parse(body).id}`,
    );
    expect(Number(deliveries!.n)).toBe(1);
  });

  it('answers an event about a checkout nobody here has with a 200, and does nothing', async () => {
    const body = JSON.stringify({
      id: `evt_${randomUUID()}`,
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_elsewhere',
          metadata: { founding_checkout_id: randomUUID() },
          payment_status: 'paid',
          amount_total: 100,
        },
      },
    });
    const res = await app.inject({
      method: 'POST',
      url: '/webhooks/stripe/platform',
      headers: {
        'content-type': 'application/json',
        ...signed(FAKE_STRIPE_PLATFORM_WEBHOOK_SECRET, body),
      },
      payload: body,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ ignored: true });
  });
});

// ---------- the $497 seat, paid by the year ----------

describe('a seat paid by the year', () => {
  beforeEach(async () => {
    await admin().execute(
      sql`update platform.founding_offers set paid_yearly = true, starting_credit_cents = 0 where id = ${PAID}`,
    );
  });

  const planNow = async () => {
    const [p] = await rows<{
      status: string;
      price_cents: number;
      current_period_end: string | null;
      stripe_card_id: string | null;
      renewal_count: number;
      renewal_problem: string | null;
      grant_id: string | null;
    }>(
      admin(),
      sql`select status::text as status, price_cents, current_period_end::text as current_period_end,
            stripe_card_id, renewal_count, renewal_problem, grant_id
          from app.workspace_plans where workspace_id = ${workspaceId}`,
    );
    return p!;
  };

  /** The hourly sweep, run now, after the year is made to be up. */
  const aYearLater = async () => {
    await admin().execute(
      sql`update app.workspace_plans set current_period_end = now() - interval '1 minute'
          where workspace_id = ${workspaceId}`,
    );
    await sweep();
  };
  const sweep = async () => {
    await planFoundingRenewals({
      ...s,
      job: { payload: {} },
      scope: {},
      attempt: 1,
      now: Date.now(),
    } as unknown as JobContext);
    await drain();
  };

  async function buy(instrument?: string) {
    const { checkoutId, grantId } = await startPaying();
    const page = s.payments.fake.checkouts().find((p) => p.checkoutId === checkoutId)!;
    // The page says what the money is for, and keeps the card for next year.
    expect(page).toMatchObject({ amountCents: 49_700, saveCard: true });
    expect(page.productName).toContain('the first year');
    await s.payments.fake.payCheckout(page.sessionRef, instrument ? { instrument } : {});
    await drain();
    return { grantId, page };
  }

  it('keeps the card, and charges it once a year later however often the sweep runs', async () => {
    const { page } = await buy();
    const bought = await planNow();
    expect(bought).toMatchObject({ status: 'active', price_cents: 49_700, renewal_count: 0 });
    expect(bought.stripe_card_id).toBe(page.cardRef);
    expect(new Date(bought.current_period_end!).getTime()).toBeGreaterThan(
      Date.now() + 360 * 86_400_000,
    );

    const before = s.payments.fake.platformCharges().length;
    await aYearLater();
    const renewed = await planNow();
    expect(renewed.renewal_count).toBe(1);
    expect(new Date(renewed.current_period_end!).getTime()).toBeGreaterThan(Date.now());
    expect(
      s.payments.fake
        .platformCharges()
        .slice(before)
        .map((c) => [c.amountCents, c.status]),
    ).toEqual([[49_700, 'succeeded']]);
    // The sweep again, with the new year not up: nothing more is charged.
    await sweep();
    expect(s.payments.fake.platformCharges().slice(before)).toHaveLength(1);
  });

  it('keeps the seat on when the card refuses, and renews on another card from Settings', async () => {
    const { grantId } = await buy(FAKE_CARDS.failsOffSession);
    await aYearLater();
    const refused = await planNow();
    expect(refused).toMatchObject({ status: 'past_due', renewal_count: 0 });
    expect(refused.renewal_problem).toBeTruthy();
    const [g] = await rows<{ status: string }>(
      admin(),
      sql`select status::text as status from platform.founding_grants where id = ${grantId}::uuid`,
    );
    expect(g!.status).toBe('active');
    // Not tried again until its daily retry is due (20261027023600).
    const charged = s.payments.fake.platformCharges().length;
    await sweep();
    expect(s.payments.fake.platformCharges()).toHaveLength(charged);

    const asked = await executeCommand(
      api(),
      foundingPayRenewal,
      { workspaceId },
      actor(owner),
      meta(),
    );
    await drain();
    const page = s.payments.fake.checkouts().find((p) => p.checkoutId === asked.output.checkoutId)!;
    expect(page).toMatchObject({ amountCents: 49_700, saveCard: true });
    expect(page.productName).toContain('another year');
    await s.payments.fake.payCheckout(page.sessionRef);
    await drain();
    const renewed = await planNow();
    expect(renewed).toMatchObject({ status: 'active', renewal_count: 1, renewal_problem: null });
    expect(renewed.stripe_card_id).toBe(page.cardRef);
  });

  it('gives the seat back when its year is up, once somebody stopped it renewing', async () => {
    const { grantId } = await buy();
    await executeCommand(
      api(),
      foundingSetRenewing,
      { workspaceId, renewing: false },
      actor(owner),
      meta(),
    );
    const before = s.payments.fake.platformCharges().length;
    await aYearLater();
    expect(s.payments.fake.platformCharges()).toHaveLength(before);
    const [g] = await rows<{ status: string }>(
      admin(),
      sql`select status::text as status from platform.founding_grants where id = ${grantId}::uuid`,
    );
    expect(g!.status).toBe('revoked');
    expect((await planNow()).status).toBe('canceled');
  });
});

// ---------- a spot the business buys itself, paid by the month (20261027012700) ----------

describe('a spot bought from the plan page, paid by the month', () => {
  beforeEach(async () => {
    await admin().execute(sql`delete from platform.founding_checkouts where offer_id = ${MONTHLY}`);
    await admin().execute(sql`delete from platform.founding_grants where offer_id = ${MONTHLY}`);
    await admin().execute(sql`delete from platform.founding_offers where id = ${MONTHLY}`);
    await admin().execute(
      sql`insert into platform.founding_offers
            (id, name, seat_cap, price_cents, status, billing, starting_credit_cents, show_counter)
          values (${MONTHLY}, 'Founding Monthly', 1000, 9700, 'open', 'monthly', 0, true)`,
    );
  });

  const planNow = async () => {
    const [p] = await rows<{
      plan: string;
      status: string;
      price_cents: number;
      current_period_end: string | null;
      stripe_card_id: string | null;
      renewal_count: number;
    }>(
      admin(),
      sql`select plan::text as plan, status::text as status, price_cents,
            current_period_end::text as current_period_end, stripe_card_id, renewal_count
          from app.workspace_plans where workspace_id = ${workspaceId}`,
    );
    return p!;
  };

  it('makes a short page that keeps the card, and charges it again a month later', async () => {
    const { output } = await executeCommand(
      api(),
      foundingBuy,
      { workspaceId, offerId: MONTHLY },
      actor(owner),
      meta(),
    );
    await drain();
    const page = s.payments.fake.checkouts().find((p) => p.checkoutId === output.checkoutId)!;
    expect(page).toMatchObject({ amountCents: 9_700, saveCard: true });
    expect(page.productName).toContain('the first month');
    // The spot is held for an hour, so the page closes well inside it.
    const minutes = (new Date(page.expiresAt).getTime() - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(SELF_SERVE_PAGE_MINUTES - 2);
    expect(minutes).toBeLessThanOrEqual(SELF_SERVE_PAGE_MINUTES);

    await s.payments.fake.payCheckout(page.sessionRef);
    await drain();
    const bought = await planNow();
    expect(bought).toMatchObject({
      plan: 'monthly',
      status: 'active',
      price_cents: 9_700,
      renewal_count: 0,
    });
    expect(bought.stripe_card_id).toBe(page.cardRef);
    const days = (new Date(bought.current_period_end!).getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(27);
    expect(days).toBeLessThan(32);

    // A month later, the hourly sweep charges the card it kept, once.
    await admin().execute(
      sql`update app.workspace_plans set current_period_end = now() - interval '1 minute'
          where workspace_id = ${workspaceId}`,
    );
    const before = s.payments.fake.platformCharges().length;
    const sweep = async () => {
      await planFoundingRenewals({
        ...s,
        job: { payload: {} },
        scope: {},
        attempt: 1,
        now: Date.now(),
      } as unknown as JobContext);
      await drain();
    };
    await sweep();
    await sweep();
    expect(
      s.payments.fake
        .platformCharges()
        .slice(before)
        .map((c) => [c.amountCents, c.status, c.description]),
    ).toEqual([[9_700, 'succeeded', expect.stringContaining('another month')]]);
    const renewed = await planNow();
    expect(renewed.renewal_count).toBe(1);
    const ahead = (new Date(renewed.current_period_end!).getTime() - Date.now()) / 86_400_000;
    expect(ahead).toBeGreaterThan(27);
    expect(ahead).toBeLessThan(32);
  });
});

// ---------- what an affiliate earns on it (20261027014200) ----------

describe('what the affiliate who sent the business earns', () => {
  let affiliateId: string;

  beforeEach(async () => {
    await admin().execute(
      sql`update platform.founding_offers set paid_yearly = true, starting_credit_cents = 0 where id = ${PAID}`,
    );
    // The monthly spot bought above is this business's too: one seat a business.
    await admin().execute(sql`delete from platform.founding_checkouts where offer_id = ${MONTHLY}`);
    await admin().execute(sql`delete from platform.founding_grants where offer_id = ${MONTHLY}`);
    await admin().execute(
      sql`delete from platform.plan_payments where organization_id = ${organizationId}::uuid`,
    );
    const them = await createTestUser(`founding-affiliate-${randomUUID().slice(0, 8)}`);
    const [a] = await rows<{ id: string }>(
      admin(),
      sql`insert into platform.affiliates (user_id, code, status, name)
          values (${them.id}::uuid, ${`aff-${randomUUID().slice(0, 8)}`}, 'approved', 'Sam Seller')
          returning id`,
    );
    affiliateId = a!.id;
    await admin().execute(
      sql`insert into platform.affiliate_referrals (organization_id, affiliate_id, how, referred_at)
          values (${organizationId}::uuid, ${affiliateId}::uuid, 'link', now() - interval '1 day')
          on conflict (organization_id) do update
            set affiliate_id = excluded.affiliate_id, referred_at = excluded.referred_at`,
    );
  });

  const commissions = () =>
    rows<{ kind: string; amount_cents: string; base_cents: string; payable_at: string }>(
      admin(),
      sql`select kind, amount_cents::text, base_cents::text, payable_at::text
          from platform.affiliate_commissions where affiliate_id = ${affiliateId}::uuid
          order by created_at, kind`,
    );
  const payments = () =>
    rows<{ how: string; amount_cents: number; payment_ref: string }>(
      admin(),
      sql`select how, amount_cents, payment_ref from platform.plan_payments
          where organization_id = ${organizationId}::uuid order by created_at`,
    );
  const sweep = async () => {
    await admin().execute(
      sql`update app.workspace_plans set current_period_end = now() - interval '1 minute'
          where workspace_id = ${workspaceId}`,
    );
    await planFoundingRenewals({
      ...s,
      job: { payload: {} },
      scope: {},
      attempt: 1,
      now: Date.now(),
    } as unknown as JobContext);
    await drain();
  };
  async function buy() {
    const { checkoutId } = await startPaying();
    const page = s.payments.fake.checkouts().find((p) => p.checkoutId === checkoutId)!;
    await s.payments.fake.payCheckout(page.sessionRef);
    await drain();
    return page;
  }

  it('earns 40% of each payment in the first 12 months, free to pay out 30 days later', async () => {
    const page = await buy();
    expect(await payments()).toEqual([
      { how: 'checkout', amount_cents: 49_700, payment_ref: page.paymentRef },
    ]);
    const [first] = await commissions();
    expect(first).toMatchObject({ kind: 'earned', amount_cents: '19880', base_cents: '49700' });
    const days = (new Date(first!.payable_at).getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(29.9);
    expect(days).toBeLessThan(30.1);

    // The year renews on the card it kept: inside its first 12 months, so it earns again.
    await sweep();
    expect((await payments()).map((p) => p.how)).toEqual(['checkout', 'renewal']);
    expect((await commissions()).map((c) => c.amount_cents)).toEqual(['19880', '19880']);

    // Once the business is past its first 12 months, what it pays is kept and earns nothing.
    await admin().execute(
      sql`update platform.plan_payments set period_from = period_from - interval '13 months'
          where organization_id = ${organizationId}::uuid and how = 'checkout'`,
    );
    await sweep();
    expect(await payments()).toHaveLength(3);
    expect(await commissions()).toHaveLength(2);
  });

  it('takes back the share of a refund, and gives it back when the bank turns the refund down', async () => {
    const page = await buy();
    const refund = await s.payments.fake.dashboardRefund(page.paymentRef!, 10_000);
    await drain();
    expect((await commissions()).map((c) => [c.kind, c.amount_cents])).toEqual([
      ['earned', '19880'],
      ['taken_back', '-4000'],
    ]);
    // Heard again: nothing more.
    const again = s.payments.fake
      .webhooks()
      .filter((w) => w.type === 'refund.created')
      .at(-1)!;
    await app.inject({
      method: 'POST',
      url: '/webhooks/stripe/platform',
      headers: { 'content-type': 'application/json', ...again.headers },
      payload: again.body,
    });
    await drain();
    expect(await commissions()).toHaveLength(2);

    await s.payments.fake.settleRefund(refund!.id, 'failed');
    await drain();
    expect((await commissions()).map((c) => [c.kind, c.amount_cents])).toEqual([
      ['earned', '19880'],
      ['taken_back', '-4000'],
      ['given_back', '4000'],
    ]);
    const [kept] = await rows<{ status: string }>(
      admin(),
      sql`select status from platform.plan_refunds where refund_ref = ${refund!.id}`,
    );
    expect(kept!.status).toBe('failed');
  });

  it('never takes back more than was earned on the payment', async () => {
    const page = await buy();
    await s.payments.fake.dashboardRefund(page.paymentRef!, 40_000);
    await s.payments.fake.dashboardRefund(page.paymentRef!, 9_700);
    await drain();
    const all = await commissions();
    expect(all.map((c) => c.kind)).toEqual(['earned', 'taken_back', 'taken_back']);
    expect(all.reduce((sum, c) => sum + Number(c.amount_cents), 0)).toBe(0);
  });

  it('earns nothing for a paused affiliate, and a refund then takes nothing back', async () => {
    await admin().execute(
      sql`update platform.affiliates set status = 'paused' where id = ${affiliateId}::uuid`,
    );
    const page = await buy();
    expect(await payments()).toHaveLength(1);
    await s.payments.fake.dashboardRefund(page.paymentRef!, 49_700);
    await drain();
    expect(await commissions()).toEqual([]);
    const [kept] = await rows<{ status: string; amount_cents: number }>(
      admin(),
      sql`select r.status, r.amount_cents from platform.plan_refunds r
          join platform.plan_payments p on p.id = r.payment_id
          where p.payment_ref = ${page.paymentRef}`,
    );
    expect(kept).toEqual({ status: 'succeeded', amount_cents: 49_700 });
  });
});

// ---------- a discount or trial code (20261027014300) ----------

describe('a spot bought with a code', () => {
  let affiliateId: string;
  let seq = 0;

  const newAffiliate = async (name: string) => {
    const them = await createTestUser(`founding-code-${randomUUID().slice(0, 8)}`);
    const [a] = await rows<{ id: string }>(
      admin(),
      sql`insert into platform.affiliates (user_id, code, status, name)
          values (${them.id}::uuid, ${`aff-${randomUUID().slice(0, 8)}`}, 'approved', ${name})
          returning id`,
    );
    return a!.id;
  };

  beforeEach(async () => {
    await admin().execute(sql`delete from platform.founding_checkouts where offer_id = ${MONTHLY}`);
    await admin().execute(sql`delete from platform.founding_grants where offer_id = ${MONTHLY}`);
    await admin().execute(
      sql`delete from platform.plan_payments where organization_id = ${organizationId}::uuid`,
    );
    await admin().execute(
      sql`delete from platform.affiliate_referrals where organization_id = ${organizationId}::uuid`,
    );
    await admin().execute(
      sql`insert into platform.founding_offers
            (id, name, seat_cap, price_cents, status, billing, starting_credit_cents, show_counter)
          values (${MONTHLY}, 'Founding Monthly', 1000, 9700, 'open', 'monthly', 0, true)
          on conflict (id) do update set status = 'open', price_cents = 9700, billing = 'monthly'`,
    );
    affiliateId = await newAffiliate('Cody Coder');
  });

  /** A code of the affiliate's for the monthly plan: what it takes off, how long, and any trial. */
  const makeCode = async (bp: number | null, months: number | null, trial: number | null) => {
    const code = `code-${process.pid}-${++seq}-${randomUUID().slice(0, 4)}`;
    await admin().execute(
      sql`insert into platform.affiliate_codes (affiliate_id, code, offer_id, percent_off_bp, discount_months, trial_days)
          values (${affiliateId}::uuid, ${code}, ${MONTHLY}, ${bp}::integer, ${months}::integer, ${trial}::integer)`,
    );
    return code;
  };
  const buyWith = async (code: string) => {
    const { output } = await executeCommand(
      api(),
      foundingBuy,
      { workspaceId, offerId: MONTHLY, code },
      actor(owner),
      meta(),
    );
    await drain();
    return s.payments.fake.checkouts().find((p) => p.checkoutId === output.checkoutId)!;
  };
  const planNow = async () => {
    const [p] = await rows<{
      plan: string;
      status: string;
      price_cents: number;
      discount_cents: number;
      discount_until: string | null;
      trial_ends_at: string | null;
      current_period_end: string | null;
      stripe_card_id: string | null;
      renewal_count: number;
      grant_id: string;
    }>(
      admin(),
      sql`select plan::text as plan, status::text as status, price_cents, discount_cents,
            discount_until::text as discount_until, trial_ends_at::text as trial_ends_at,
            current_period_end::text as current_period_end, stripe_card_id, renewal_count, grant_id
          from app.workspace_plans where workspace_id = ${workspaceId}`,
    );
    return p!;
  };
  const daysFromNow = (iso: string | null) => (new Date(iso!).getTime() - Date.now()) / 86_400_000;
  const sweep = async () => {
    await admin().execute(
      sql`update app.workspace_plans set current_period_end = now() - interval '1 minute'
          where workspace_id = ${workspaceId}`,
    );
    await planFoundingRenewals({
      ...s,
      job: { payload: {} },
      scope: {},
      attempt: 1,
      now: Date.now(),
    } as unknown as JobContext);
    await drain();
  };
  const commissionsOf = (id: string) =>
    rows<{ kind: string; amount_cents: string; base_cents: string }>(
      admin(),
      sql`select kind, amount_cents::text, base_cents::text from platform.affiliate_commissions
          where affiliate_id = ${id}::uuid order by created_at`,
    );
  const creditedTo = async () =>
    (
      await rows<{ affiliate_id: string; how: string }>(
        admin(),
        sql`select affiliate_id::text, how from platform.affiliate_referrals
            where organization_id = ${organizationId}::uuid`,
      )
    )[0] ?? null;
  const usesOf = async (code: string) =>
    (
      await rows<{ paid_uses: number }>(
        admin(),
        sql`select paid_uses from platform.affiliate_codes where code = ${code}`,
      )
    )[0]!.paid_uses;

  it('a free trial keeps the card and charges nothing; the trial’s end charges the discount, and its end the full price', async () => {
    const code = await makeCode(2000, 2, 14);
    const page = await buyWith(code);
    expect(page).toMatchObject({ setupOnly: true, saveCard: true, amountCents: 7_760 });
    expect(page.productName).toContain('14 days free');
    expect(page.description).toContain('Your plan isn’t charged today');
    expect(page.description).toContain('$77.60 a month for the first 2 months, then $97 a month');

    const charged = s.payments.fake.platformCharges().length;
    await s.payments.fake.payCheckout(page.sessionRef);
    await drain();
    expect(s.payments.fake.platformCharges()).toHaveLength(charged);
    const trial = await planNow();
    expect(trial).toMatchObject({
      plan: 'monthly',
      status: 'active',
      price_cents: 9_700,
      discount_cents: 1_940,
      stripe_card_id: page.cardRef,
      renewal_count: 0,
    });
    expect(trial.stripe_card_id).toBeTruthy();
    expect(daysFromNow(trial.trial_ends_at)).toBeGreaterThan(13.9);
    expect(daysFromNow(trial.trial_ends_at)).toBeLessThan(14.1);
    expect(trial.current_period_end).toBe(trial.trial_ends_at);
    // Two months of discount, counted from the first payment, when the trial ends.
    expect(daysFromNow(trial.discount_until)).toBeGreaterThan(14 + 58);
    expect(daysFromNow(trial.discount_until)).toBeLessThan(14 + 63);

    // The code's affiliate sent the business, though nothing is paid yet, so nothing is earned yet.
    expect(await creditedTo()).toEqual({ affiliate_id: affiliateId, how: 'code' });
    expect(await usesOf(code)).toBe(1);
    expect(await commissionsOf(affiliateId)).toEqual([]);
    // What the business's Settings say: the trial, and what it'll be charged when it ends.
    const mine = await executeQuery(api(), foundingMine, { workspaceId }, actor(owner), meta());
    expect(mine.nextChargeCents).toBe(7_760);
    expect(daysFromNow(mine.trialEndsAt)).toBeGreaterThan(13.9);

    // The trial ends: the sweep charges the discounted price, and the affiliate earns their share of what was paid.
    await sweep();
    expect(
      s.payments.fake
        .platformCharges()
        .slice(charged)
        .map((c) => [c.amountCents, c.status]),
    ).toEqual([[7_760, 'succeeded']]);
    expect(await commissionsOf(affiliateId)).toEqual([
      { kind: 'earned', amount_cents: '3104', base_cents: '7760' },
    ]);
    const after = await executeQuery(api(), foundingMine, { workspaceId }, actor(owner), meta());
    expect(after.trialEndsAt).toBeNull();

    // Past the discount's months, the full price.
    await admin().execute(
      sql`update app.workspace_plans set discount_until = now() - interval '1 hour'
          where workspace_id = ${workspaceId}`,
    );
    await sweep();
    expect(
      s.payments.fake
        .platformCharges()
        .slice(charged)
        .map((c) => c.amountCents),
    ).toEqual([7_760, 9_700]);
  });

  it('a discount comes off the first page and every month; a business somebody already sent stays theirs', async () => {
    const sentBy = await newAffiliate('Lee Linker');
    await admin().execute(
      sql`insert into platform.affiliate_referrals (organization_id, affiliate_id, how, referred_at)
          values (${organizationId}::uuid, ${sentBy}::uuid, 'link', now() - interval '1 day')`,
    );
    const code = await makeCode(1000, null, null);
    const page = await buyWith(code);
    expect(page).toMatchObject({ setupOnly: false, amountCents: 8_730 });
    expect(page.productName).toContain('the first month');
    expect(page.description).toContain('$87.30 a month');
    const charged = s.payments.fake.platformCharges().length;
    await s.payments.fake.payCheckout(page.sessionRef);
    await drain();
    expect(await planNow()).toMatchObject({
      price_cents: 9_700,
      discount_cents: 970,
      discount_until: null,
      trial_ends_at: null,
    });
    expect(await creditedTo()).toEqual({ affiliate_id: sentBy, how: 'link' });
    expect(await usesOf(code)).toBe(1);
    // The discount is shared: the share is of what was paid.
    expect(await commissionsOf(sentBy)).toEqual([
      { kind: 'earned', amount_cents: '3492', base_cents: '8730' },
    ]);
    expect(await commissionsOf(affiliateId)).toEqual([]);
    // For good: the next month is discounted too.
    await sweep();
    expect(
      s.payments.fake
        .platformCharges()
        .slice(charged)
        .map((c) => c.amountCents),
    ).toEqual([8_730, 8_730]);
  });

  it('stopping it renewing during the trial gives the spot back when the trial ends, and charges nothing', async () => {
    const page = await buyWith(await makeCode(null, null, 7));
    expect(page).toMatchObject({ setupOnly: true, amountCents: 9_700 });
    await s.payments.fake.payCheckout(page.sessionRef);
    await drain();
    const { grant_id } = await planNow();
    await executeCommand(
      api(),
      foundingSetRenewing,
      { workspaceId, renewing: false },
      actor(owner),
      meta(),
    );
    const charged = s.payments.fake.platformCharges().length;
    await sweep();
    expect(s.payments.fake.platformCharges()).toHaveLength(charged);
    const [g] = await rows<{ status: string }>(
      admin(),
      sql`select status::text as status from platform.founding_grants where id = ${grant_id}::uuid`,
    );
    expect(g!.status).toBe('revoked');
    expect((await planNow()).status).toBe('canceled');
  });

  it('the plan’s own free trial needs no code, and its owners hear three days before it ends', async () => {
    // One free trial a person and a business (20261027027000): start this owner and business with none used.
    await admin().execute(
      sql`delete from platform.founding_checkouts
          where organization_id = ${organizationId}::uuid or requested_by = ${owner.id}::uuid`,
    );
    await admin().execute(
      sql`update platform.founding_offers set trial_days = 14 where id = ${MONTHLY}`,
    );
    try {
      const { output } = await executeCommand(
        api(),
        foundingBuy,
        { workspaceId, offerId: MONTHLY },
        actor(owner),
        meta(),
      );
      await drain();
      const page = s.payments.fake.checkouts().find((p) => p.checkoutId === output.checkoutId)!;
      expect(page).toMatchObject({ setupOnly: true, saveCard: true, amountCents: 9_700 });
      expect(page.productName).toContain('14 days free');
      expect(page.description).toContain('Your plan isn’t charged today');

      const charged = s.payments.fake.platformCharges().length;
      await s.payments.fake.payCheckout(page.sessionRef);
      await drain();
      expect(s.payments.fake.platformCharges()).toHaveLength(charged);
      const trial = await planNow();
      expect(trial).toMatchObject({ plan: 'monthly', status: 'active', price_cents: 9_700 });
      expect(daysFromNow(trial.trial_ends_at)).toBeGreaterThan(13.9);
      expect(daysFromNow(trial.trial_ends_at)).toBeLessThan(14.1);

      // The trial's card now pays the balance too, with automatic top-up on. Every business starts with $5 against a
      // $10 floor; put this one under its floor, whatever the tests before it spent. The plan waits for the trial to
      // end, the balance doesn't (the owner's call, 29 Nov): the hourly top-up charges the card like anyone's.
      await admin().execute(
        sql`update app.usage_wallets set floor_cents = balance_cents + 1000
            where workspace_id = ${workspaceId}::uuid`,
      );
      const [wallet] = await rows<{ auto_topup: boolean; has_card: boolean }>(
        admin(),
        sql`select auto_topup, method_token is not null as has_card
            from app.usage_wallets where workspace_id = ${workspaceId}::uuid`,
      );
      expect(wallet).toEqual({ auto_topup: true, has_card: true });
      const topUps = async () =>
        (
          await rows<{ n: number }>(
            admin(),
            sql`select count(*)::int as n from app.wallet_recharges where workspace_id = ${workspaceId}::uuid`,
          )
        )[0]?.n ?? 0;
      const topUpsBefore = await topUps();
      const walletOn = {
        ...s,
        wallet: { ...s.wallet, mode: 'on' },
        scope: { workspaceId, organizationId },
        attempt: 1,
        now: Date.now(),
      };
      // And Billing & Usage says one is coming, as it does for any business.
      const shown = await executeQuery(api(), walletGet, { workspaceId }, actor(owner), meta());
      expect(balanceHeadline(shown).headline).toBe('Topping up shortly');
      await sweepWallet({ ...walletOn, job: { payload: {} } } as unknown as JobContext);
      expect(await topUps()).toBe(topUpsBefore + 1);
      const [started] = await rows<{ id: string }>(
        admin(),
        sql`select id from app.wallet_recharges
            where workspace_id = ${workspaceId}::uuid and status = 'pending'`,
      );
      await runRecharge({
        ...walletOn,
        job: { payload: { rechargeId: started!.id, warnFirst: false } },
      } as unknown as JobContext);
      const [done] = await rows<{ status: string }>(
        admin(),
        sql`select status::text as status from app.wallet_recharges where id = ${started!.id}::uuid`,
      );
      expect(done).toEqual({ status: 'succeeded' });
      expect(s.payments.fake.platformCharges()).toHaveLength(charged + 1);
      expect(s.payments.fake.platformCharges().at(-1)).toMatchObject({
        description: 'HandsFreeOS usage top-up',
        status: 'succeeded',
      });

      // One email, set for three days before the trial ends.
      const queued = await rows<{ run_at: Date; payload: { grantId: string; endsAt: string } }>(
        admin(),
        sql`select run_at, payload from app.scheduled_jobs
            where kind = 'founding.trial_ending' and status = 'pending'
              and workspace_id = ${workspaceId}::uuid and payload ->> 'grantId' = ${trial.grant_id}`,
      );
      expect(queued).toHaveLength(1);
      expect(daysFromNow(new Date(queued[0]!.run_at).toISOString())).toBeGreaterThan(10.9);
      expect(daysFromNow(new Date(queued[0]!.run_at).toISOString())).toBeLessThan(11.1);

      const sent: { to: string; subject: string; text: string }[] = [];
      const run = (payload: { grantId: string; endsAt: string }) =>
        sendTrialEnding({
          ...s,
          mailer: {
            send: async (m: { to: string; subject: string; text: string }) => void sent.push(m),
          },
          job: { payload },
          scope: { workspaceId, organizationId },
          attempt: 1,
          now: Date.now(),
        } as unknown as JobContext);
      await run(queued[0]!.payload);
      expect(sent).toHaveLength(1);
      expect(sent[0]!.to).toBe(owner.email);
      expect(sent[0]!.subject).toContain('free trial');
      expect(sent[0]!.text).toContain('$97');
      expect(sent[0]!.text).toContain('Settings → Billing & Usage');

      // In its last days the web app says it too, to whoever pays.
      await admin().execute(
        sql`update app.workspace_plans
               set trial_ends_at = now() + interval '2 days', current_period_end = now() + interval '2 days'
             where workspace_id = ${workspaceId}`,
      );
      const ending = await executeQuery(
        api(),
        billingStatus,
        { workspaceId },
        actor(owner),
        meta(),
      );
      expect(ending.trialEnding).toMatchObject({ chargeCents: 9_700 });
      expect(daysFromNow(ending.trialEnding!.endsAt)).toBeLessThan(2.1);

      // Stopped renewing: no email, and no note.
      await executeCommand(
        api(),
        foundingSetRenewing,
        { workspaceId, renewing: false },
        actor(owner),
        meta(),
      );
      sent.length = 0;
      await run({ grantId: trial.grant_id, endsAt: ending.trialEnding!.endsAt });
      expect(sent).toEqual([]);
      const stopped = await executeQuery(
        api(),
        billingStatus,
        { workspaceId },
        actor(owner),
        meta(),
      );
      expect(stopped.trialEnding).toBeNull();
    } finally {
      await admin().execute(
        sql`update platform.founding_offers set trial_days = null where id = ${MONTHLY}`,
      );
    }
  });
});

describe('the renewal emails', () => {
  it('say a month for a monthly spot and a year for a yearly one', () => {
    const renewed = (period: 'month' | 'year') =>
      foundingRenewedEmail({
        business: 'Checkout HVAC',
        offer: 'Founding Monthly',
        paid: '$97',
        until: 'Dec 27, 2026',
        link: 'https://app.test/settings',
        period,
      });
    expect(renewed('month').text).toContain('another month of HandsFreeOS');
    expect(renewed('year').text).toContain('another year of HandsFreeOS');
    const refused = foundingRenewalFailedEmail({
      business: 'Checkout HVAC',
      offer: 'Founding Monthly',
      amount: '$97',
      reason: 'Your card was declined.',
      link: 'https://app.test/settings',
      period: 'month',
    });
    expect(refused.text).toContain('the monthly $97');
    // Backups were tried, they'll be tried again daily, and the fix is on Settings → Billing & Usage (20261027023600).
    expect(refused.text).toContain('once a day');
    expect(refused.text).toContain('Settings → Billing & Usage');
    // A daily try that failed says it's still owed, and the last one that nothing more is tried.
    const again = (lastRetry: boolean) =>
      foundingRenewalFailedEmail({
        business: 'Checkout HVAC',
        offer: 'Founding Monthly',
        amount: '$97',
        reason: 'Your card was declined.',
        link: 'https://app.test/settings',
        period: 'month',
        again: true,
        lastRetry,
      });
    expect(again(false).subject).toContain('still hasn’t gone through');
    expect(again(false).text).toContain('tried again and still couldn’t take the monthly $97');
    expect(again(false).text).toContain('once a day');
    expect(again(true).text).toContain('our last try');
    expect(again(true).text).not.toContain('once a day');
  });
});
