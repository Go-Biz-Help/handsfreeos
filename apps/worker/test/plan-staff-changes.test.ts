/**
 * Staff change a business's plan from its page in Admin (20261027037800, the owner's ask of 2026-11-29), end to end on
 * the stand-in provider:
 *
 * - a free trial's end moves (at the same hour) or ends now, and its first payment moves with it;
 * - the next payment moves to any day, and nothing is charged or given back for it;
 * - a new regular price is charged from the next payment;
 * - a special amount is charged for its payments ($0 lets them off), then the price comes back on its own;
 * - monthly ↔ yearly moves the spot to the other plan, and its next payment is that plan's, for a month or a year;
 * - each change is kept with why, emails the owners when ticked, and only staff may make it.
 */
import { createHash, randomUUID } from 'node:crypto';
import {
  billingGet,
  billingStaffSetPayDay,
  billingStaffSetPrice,
  billingStaffSetSpecial,
  billingStaffSetTrialEnd,
  billingStaffSwitchBilling,
  executeCommand,
  executeQuery,
  foundingStartCheckout,
  organizationCreate,
  platformBillingBusiness,
  staffPlanChangeWhat,
  staffPlanEmailLines,
  staffPlanNext,
  staffPlanScheduleLines,
  type HumanActor,
} from '@hfos/core/server';
import { rows, sql } from '@hfos/db/client';
import { closeTestDbs, createTestUser, testDbs, type TestUser } from '@hfos/db/testing';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { processDeliveries } from '../src/deliveries';
import { FOUNDING_JOBS } from '../src/founding/checkout';
import { planFoundingRenewals } from '../src/founding/checkout';
import { handlers } from '../src/handlers/index';
import { buildHttpServer } from '../src/http/server';
import { processJobs, type JobContext } from '../src/jobs';
import { processOnce } from '../src/outbox';
import { processors } from '../src/processors/index';
import { jobs } from '../src/scheduled';
import { waitForMail } from './booking-world';
import { testServices, type TestServices } from './helpers';

const WORKER_ID = `vitest-plan-staff-${process.pid}`;
const PAID = 'test_plan_staff_yearly';
const DAY = 86_400_000;

// ---------- the rules, with no database ----------

describe('the schedule staff see before saving', () => {
  it('adds months as the database does, the month’s last day when it’s shorter', () => {
    expect(staffPlanNext('2027-01-31T18:34:45.000Z', 'month')).toBe('2027-02-28T18:34:45.000Z');
    expect(staffPlanNext('2027-02-28T18:34:45.000Z', 'month')).toBe('2027-03-28T18:34:45.000Z');
    expect(staffPlanNext('2028-02-29T10:00:00.000Z', 'year')).toBe('2029-02-28T10:00:00.000Z');
  });

  it('lists each special payment, then the regular price from then on', () => {
    expect(
      staffPlanScheduleLines({
        nextPaymentAt: '2026-12-11T18:34:45.000Z',
        period: 'year',
        regularCents: 49_700,
        special: { cents: 24_700, paymentsLeft: 1 },
      }),
    ).toEqual(['Dec 11, 2026: $247', 'Dec 11, 2027 on: $497 a year']);
    expect(
      staffPlanScheduleLines({
        nextPaymentAt: '2026-12-11T18:34:45.000Z',
        period: 'month',
        regularCents: 9_700,
        special: { cents: 0, paymentsLeft: 4 },
      }),
    ).toEqual(['Dec 11, 2026 to Mar 11, 2027: free (4 payments)', 'Apr 11, 2027 on: $97 a month']);
    expect(
      staffPlanScheduleLines({
        nextPaymentAt: '2026-12-11T18:34:45.000Z',
        period: 'year',
        regularCents: 49_700,
        special: null,
      }),
    ).toEqual(['Dec 11, 2026: $497, then $497 a year']);
  });

  it('says what changed, for the history and the email', () => {
    expect(
      staffPlanChangeWhat(
        'trial_end',
        { endsAt: '2026-12-04T18:34:45.000Z' },
        { endsAt: '2026-12-11T18:34:45.000Z', ended: false },
      ),
    ).toBe('Moved the trial end from Dec 4, 2026 to Dec 11, 2026');
    expect(
      staffPlanChangeWhat('special', { cents: null, payments: 0 }, { cents: 0, payments: 3 }),
    ).toBe('Set a special amount: free for the next 3 payments');
    expect(
      staffPlanEmailLines({
        kind: 'special',
        before: { cents: null, payments: 0 },
        after: { cents: 24_700, payments: 1 },
        period: 'year',
        regularCents: 49_700,
        next: { cents: 24_700, at: '2026-12-11T18:34:45.000Z' },
        renewing: true,
      }).slice(0, 2),
    ).toEqual([
      'Your next HandsFreeOS payment is $247. After that, it goes back to $497 a year.',
      'Your next payment is $247 on Dec 11, 2026.',
    ]);
  });
});

// ---------- end to end ----------

const human = (u: TestUser): HumanActor => ({
  type: 'human',
  userId: u.id,
  email: u.email,
  claims: u.claims,
});
const meta = () => ({ correlationId: randomUUID(), channel: 'test' as const });
const api = () => testDbs().api.db;
const admin = () => testDbs().admin.db;

let owner: TestUser;
let staff: TestUser;
let workspaceId: string;
let organizationId: string;
let s: TestServices;
let app: FastifyInstance;

async function drain(timeoutMs = 15_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    // Staff changes are HandsFreeOS's events, with no business on their row.
    await rows(
      admin(),
      sql`update app.outbox set locked_at = now(), locked_by = ${WORKER_ID}
          where status = 'pending' and (workspace_id = ${workspaceId} or event_type = 'platform.plan_changed')`,
    );
    await rows(
      admin(),
      sql`update app.webhook_deliveries set locked_at = now(), locked_by = ${WORKER_ID}
          where status = 'pending' and workspace_id = ${workspaceId}`,
    );
    // Only what's due: a trial's reminder days from now stays waiting, as it would.
    await rows(
      admin(),
      sql`update app.scheduled_jobs set locked_at = now(), locked_by = ${WORKER_ID}
          where status = 'pending' and workspace_id = ${workspaceId} and run_at <= now()`,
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

/** A yearly seat, bought on Stripe's page. */
async function buy() {
  const token = `${randomUUID()}${randomUUID()}`.replaceAll('-', '');
  const [grant] = await rows<{ id: string }>(
    admin(),
    sql`insert into platform.founding_grants (offer_id, organization_id, expires_at)
        values (${PAID}, ${organizationId}::uuid, now() + interval '14 days') returning id`,
  );
  await admin().execute(
    sql`insert into platform.founding_applications
          (offer_id, business_name, contact_name, email, status, claim_token_hash, claim_expires_at, grant_id)
        values (${PAID}, 'Staff Plan HVAC', 'Dana', ${`${randomUUID()}@hfos.test`}, 'approved',
                ${createHash('sha256').update(token).digest()}, now() + interval '14 days', ${grant!.id}::uuid)`,
  );
  const { output } = await executeCommand(
    api(),
    foundingStartCheckout,
    { token, workspaceId },
    human(owner),
    meta(),
  );
  await drain();
  const page = s.payments.fake.checkouts().find((p) => p.checkoutId === output.checkoutId)!;
  await s.payments.fake.payCheckout(page.sessionRef);
  await drain();
  return grant!.id;
}

/** The seat as if it were 6 days into a 14-day free trial: its first payment is the day it ends. */
const inTrial = () =>
  admin().execute(
    sql`update app.workspace_plans
           set trial_ends_at = date_trunc('second', now()) + interval '8 days',
               current_period_end = date_trunc('second', now()) + interval '8 days', renewal_count = 0
         where workspace_id = ${workspaceId}`,
  );

async function planNow() {
  const [p] = await rows<{
    plan: string;
    price_cents: number;
    current_period_end: string;
    trial_ends_at: string | null;
    renewal_count: number;
    special_cents: number | null;
    special_payments_left: number;
    offer_id: string;
  }>(
    admin(),
    sql`select p.plan::text as plan, p.price_cents, p.current_period_end, p.trial_ends_at, p.renewal_count,
          p.special_cents, p.special_payments_left, g.offer_id
        from app.workspace_plans p join platform.founding_grants g on g.id = p.grant_id
        where p.workspace_id = ${workspaceId}`,
  );
  return {
    ...p!,
    current_period_end: new Date(p!.current_period_end).toISOString(),
    trial_ends_at: p!.trial_ends_at ? new Date(p!.trial_ends_at).toISOString() : null,
  };
}

const periodUp = () =>
  admin().execute(
    sql`update app.workspace_plans set current_period_end = now() - interval '1 minute'
        where workspace_id = ${workspaceId}`,
  );

/** A day `n` from today, UTC, as staff pick it. */
const dayOut = (n: number) => new Date(Date.now() + n * DAY).toISOString().slice(0, 10);

const staffDo = <I>(cmd: Parameters<typeof executeCommand>[1], input: I) =>
  executeCommand(api(), cmd as never, input as never, human(staff), meta());

beforeAll(async () => {
  [owner, staff] = await Promise.all([
    createTestUser('plan-staff-owner', { fullName: 'Dana Owner' }),
    createTestUser('plan-staff-staff', { fullName: 'Sam Staff' }),
  ]);
  const { output } = await executeCommand(
    api(),
    organizationCreate,
    { businessName: 'Staff Plan HVAC' },
    human(owner),
    meta(),
  );
  workspaceId = output.workspaceId;
  organizationId = output.organizationId;
  await admin().execute(
    sql`insert into platform.staff (user_id, role) values (${staff.id}, 'admin')
        on conflict (user_id) do update set role = 'admin', status = 'active'`,
  );
  s = testServices({});
  app = await buildHttpServer({
    ...s,
    httpDb: testDbs().worker.db,
    verifyToken: null,
    webOrigins: ['http://localhost:3000'],
  });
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
  await admin().execute(
    sql`update platform.founding_offers set status = 'closed' where id = ${PAID} and status = 'open'`,
  );
  await app?.close();
  await closeTestDbs();
});

beforeEach(async () => {
  await admin().execute(sql`delete from platform.plan_changes where workspace_id = ${workspaceId}`);
  await admin().execute(
    sql`delete from platform.founding_checkouts
        where organization_id = ${organizationId} or offer_id = ${PAID}`,
  );
  await admin().execute(sql`delete from platform.founding_applications where offer_id = ${PAID}`);
  await admin().execute(
    sql`delete from platform.founding_grants
        where organization_id = ${organizationId} or offer_id = ${PAID}`,
  );
  await admin().execute(sql`delete from platform.founding_offers where id = ${PAID}`);
  await admin().execute(sql`delete from app.workspace_plans where workspace_id = ${workspaceId}`);
  await admin().execute(sql`delete from app.plan_cards where workspace_id = ${workspaceId}`);
  await admin().execute(
    sql`insert into platform.founding_offers
          (id, name, seat_cap, price_cents, status, starting_credit_cents, show_counter, paid_yearly)
        values (${PAID}, 'Founding Customer', 5, 49700, 'open', 0, false, true)`,
  );
});

describe('when the free trial ends', () => {
  it('moves the trial and its first payment to another day, at the same hour, and emails the owners', async () => {
    const grantId = await buy();
    await inTrial();
    const was = await planNow();
    const { output } = (await staffDo(billingStaffSetTrialEnd, {
      workspaceId,
      endsOn: dayOut(20),
      note: 'Setup took longer',
      email: true,
    })) as { output: { nextPaymentAt: string | null } };
    const now = await planNow();
    expect(now.trial_ends_at!.slice(0, 10)).toBe(dayOut(20));
    expect(now.trial_ends_at!.slice(11)).toBe(was.trial_ends_at!.slice(11));
    expect(now.current_period_end).toBe(now.trial_ends_at);
    expect(output.nextPaymentAt).toBe(now.trial_ends_at);

    await drain();
    const mail = await waitForMail(
      owner.email,
      'Your HandsFreeOS plan for Staff Plan HVAC has changed',
    );
    expect(mail.text).toContain('Good news: your free trial of HandsFreeOS now ends on');
    // Its reminder is set for three days before the new end.
    const [job] = await rows<{ run_at: string }>(
      admin(),
      sql`select run_at from app.scheduled_jobs
          where kind = ${FOUNDING_JOBS.trialEnding} and dedupe_key like ${`%${grantId}:${now.trial_ends_at}`}`,
    );
    expect(new Date(job!.run_at).getTime()).toBe(new Date(now.trial_ends_at!).getTime() - 3 * DAY);

    // Staff see it, with why.
    const seen = await executeQuery(
      api(),
      platformBillingBusiness,
      { workspaceId },
      human(staff),
      meta(),
    );
    expect(seen.plan).toMatchObject({ changeable: true, inTrial: true, every: 'year' });
    expect(seen.changes[0]).toMatchObject({
      kind: 'trial_end',
      note: 'Setup took longer',
      emailed: true,
      changedBy: 'Sam Staff',
    });
  });

  it('ends the trial now, and the sweep charges the first payment', async () => {
    await buy();
    await inTrial();
    const before = s.payments.fake.platformCharges().length;
    await staffDo(billingStaffSetTrialEnd, { workspaceId, endsOn: 'now', email: false });
    await sweep();
    const charges = s.payments.fake.platformCharges().slice(before);
    expect(charges.map((c) => [c.amountCents, c.status])).toEqual([[49_700, 'succeeded']]);
    expect((await planNow()).renewal_count).toBe(1);
  });

  it('refuses once the trial is over, and a day too far out', async () => {
    await buy();
    await expect(
      staffDo(billingStaffSetTrialEnd, { workspaceId, endsOn: dayOut(10) }),
    ).rejects.toMatchObject({ rule: 'plan_staff_not_in_trial' });
    await inTrial();
    await expect(
      staffDo(billingStaffSetTrialEnd, { workspaceId, endsOn: dayOut(400) }),
    ).rejects.toMatchObject({ rule: 'plan_staff_bad_day' });
  });
});

describe('the next payment', () => {
  it('moves to any day without charging or giving anything back', async () => {
    await buy();
    const was = await planNow();
    const before = s.payments.fake.platformCharges().length;
    await staffDo(billingStaffSetPayDay, { workspaceId, day: dayOut(45), email: false });
    const now = await planNow();
    expect(now.current_period_end.slice(0, 10)).toBe(dayOut(45));
    expect(now.current_period_end.slice(11)).toBe(was.current_period_end.slice(11));
    await drain();
    expect(s.payments.fake.platformCharges()).toHaveLength(before);
    const [p] = await rows<{ pay_day_credit_cents: number }>(
      admin(),
      sql`select pay_day_credit_cents from app.workspace_plans where workspace_id = ${workspaceId}`,
    );
    expect(p!.pay_day_credit_cents).toBe(0);
  });

  it('is changed with the trial’s end while the trial runs, and not while a payment has failed', async () => {
    await buy();
    await inTrial();
    await expect(
      staffDo(billingStaffSetPayDay, { workspaceId, day: dayOut(30) }),
    ).rejects.toMatchObject({ rule: 'plan_staff_in_trial' });
    await admin().execute(
      sql`update app.workspace_plans set trial_ends_at = null, renewal_count = 1, status = 'past_due',
            renewal_failed_at = now() where workspace_id = ${workspaceId}`,
    );
    await expect(
      staffDo(billingStaffSetPayDay, { workspaceId, day: dayOut(30) }),
    ).rejects.toMatchObject({ rule: 'plan_staff_past_due' });
  });
});

describe('what they pay', () => {
  it('charges a new regular price from the next payment', async () => {
    await buy();
    await staffDo(billingStaffSetPrice, { workspaceId, priceCents: 39_700, email: false });
    const before = s.payments.fake.platformCharges().length;
    await periodUp();
    await sweep();
    expect(
      s.payments.fake
        .platformCharges()
        .slice(before)
        .map((c) => c.amountCents),
    ).toEqual([39_700]);
  });

  it('charges a special amount for its payments, lets $0 off, then the price comes back', async () => {
    await buy();
    await staffDo(billingStaffSetSpecial, {
      workspaceId,
      special: { cents: 0, payments: 2 },
      email: false,
    });
    // Billing & Usage shows the business what it'll pay next.
    const got = await executeQuery(api(), billingGet, { workspaceId }, human(owner), meta());
    expect(got.nextChargeCents).toBe(0);

    const before = s.payments.fake.platformCharges().length;
    await periodUp();
    await sweep();
    expect(await planNow()).toMatchObject({ renewal_count: 1, special_payments_left: 1 });
    await periodUp();
    await sweep();
    expect(await planNow()).toMatchObject({
      renewal_count: 2,
      special_payments_left: 0,
      special_cents: null,
    });
    expect(s.payments.fake.platformCharges()).toHaveLength(before);
    await periodUp();
    await sweep();
    expect(
      s.payments.fake
        .platformCharges()
        .slice(before)
        .map((c) => c.amountCents),
    ).toEqual([49_700]);
  });

  it('charges a special amount once, then the price, and can be taken off', async () => {
    await buy();
    await staffDo(billingStaffSetSpecial, {
      workspaceId,
      special: { cents: 24_700, payments: 1 },
      email: false,
    });
    const before = s.payments.fake.platformCharges().length;
    await periodUp();
    await sweep();
    expect(
      s.payments.fake
        .platformCharges()
        .slice(before)
        .map((c) => c.amountCents),
    ).toEqual([24_700]);
    await staffDo(billingStaffSetSpecial, {
      workspaceId,
      special: { cents: 100, payments: 3 },
      email: false,
    });
    await staffDo(billingStaffSetSpecial, { workspaceId, special: null, email: true });
    expect(await planNow()).toMatchObject({ special_payments_left: 0, special_cents: null });
    await drain();
    const mail = await waitForMail(
      owner.email,
      'Your HandsFreeOS plan for Staff Plan HVAC has changed',
    );
    expect(mail.text).toContain('Your HandsFreeOS payments are back to $497 a year.');
  });
});

describe('monthly or yearly', () => {
  it('moves the spot to the monthly plan, and its next payment is a month at that price', async () => {
    await buy();
    const [monthly] = await rows<{ id: string; price_cents: number }>(
      admin(),
      sql`select id, price_cents from platform.founding_offers
          where price_cents > 0 and billing = 'monthly'
          order by (id = 'monthly') desc, (status = 'open') desc, created_at limit 1`,
    );
    await staffDo(billingStaffSwitchBilling, { workspaceId, every: 'month', email: false });
    const now = await planNow();
    expect(now).toMatchObject({
      plan: 'monthly',
      offer_id: monthly!.id,
      price_cents: Number(monthly!.price_cents),
    });

    const before = s.payments.fake.platformCharges().length;
    await periodUp();
    const due = new Date((await planNow()).current_period_end);
    await sweep();
    expect(
      s.payments.fake
        .platformCharges()
        .slice(before)
        .map((c) => c.amountCents),
    ).toEqual([Number(monthly!.price_cents)]);
    // A month on, not a year.
    expect((await planNow()).current_period_end).toBe(staffPlanNext(due.toISOString(), 'month'));

    // And back to yearly, at a price staff give.
    await staffDo(billingStaffSwitchBilling, {
      workspaceId,
      every: 'year',
      priceCents: 45_000,
      email: false,
    });
    expect(await planNow()).toMatchObject({ plan: 'founding_lifetime', price_cents: 45_000 });
    await expect(
      staffDo(billingStaffSwitchBilling, { workspaceId, every: 'year' }),
    ).rejects.toMatchObject({ rule: 'plan_staff_same' });
  });
});

describe('who may', () => {
  it('is staff only, and only on a plan that renews by card', async () => {
    await expect(
      staffDo(billingStaffSetPrice, { workspaceId, priceCents: 39_700 }),
    ).rejects.toMatchObject({ rule: 'plan_staff_no_plan' });
    await buy();
    await expect(
      executeCommand(
        api(),
        billingStaffSetPrice,
        { workspaceId, priceCents: 100, note: '', email: false },
        human(owner),
        meta(),
      ),
    ).rejects.toMatchObject({ status: 404 });
  });
});
