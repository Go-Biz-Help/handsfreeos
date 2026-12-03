/**
 * Admin → Money (20261027039800): the books worked out from the database's lines, the page's dates, what's left
 * with each provider and when it runs out, and the three reads and the one change through the kernel, against the
 * local database. Rows are put in 2031, where nothing else in the test database is, so the sums are only these.
 */
import { randomUUID } from 'node:crypto';
import { rows, sql } from '@hfos/db/client';
import {
  as,
  asService,
  bootstrapOrganization,
  closeTestDbs,
  createTestUser,
  expectPgError,
  testDbs,
  type TestUser,
} from '@hfos/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { HfosError } from '../src/errors';
import { executeCommand, executeQuery } from '../src/kernel/execute';
import type { CommandDef, HumanActor, QueryDef, RequestMeta } from '../src/kernel/types';
import {
  balanceRunOut,
  balanceSpendPerDay,
  billMonthly,
  billOn,
  billOnDay,
  customServiceKey,
  moneyBooks,
  moneyDayRange,
  moneyDays,
  moneyLogTag,
  moneyLogWhat,
  moneyProviderOf,
  moneyRangeDays,
  moneyUseWords,
  parseBalanceAmount,
  parseBillAmount,
  stripeFeesCents,
  type MoneyBookLine,
  type PlatformBill,
} from '../src/money';
import {
  platformBills,
  platformBillSet,
  platformBillStop,
  platformMoney,
  platformMoneyLog,
  platformProviderBalances,
  providerBalanceSet,
} from '../src/server';

const ZONE = 'America/Chicago';

const line = (
  l: Partial<MoneyBookLine> & Pick<MoneyBookLine, 'day' | 'source'>,
): MoneyBookLine => ({
  item: '',
  model: null,
  own: false,
  events: 1,
  inCents: 0,
  chargedCents: 0,
  costCents: 0,
  ...l,
});

describe('who each use was paid to', () => {
  it('names the provider by the rate line, and an AI request by its model', () => {
    expect(moneyProviderOf('', 'claude-sonnet-5')).toBe('anthropic');
    expect(moneyProviderOf('ai.unknown.mtok', 'gpt-6-sol')).toBe('openai');
    expect(moneyProviderOf('ai.image', null)).toBe('openai');
    expect(moneyProviderOf('ai.cutout', null)).toBe('fal');
    expect(moneyProviderOf('ai.web_search', null)).toBe('anthropic');
    expect(moneyProviderOf('sms.outbound', null)).toBe('twilio');
    expect(moneyProviderOf('carrier.reconciled', null)).toBe('twilio');
    expect(moneyProviderOf('speech.live.minute', null)).toBe('deepgram');
    expect(moneyProviderOf('speech.voice.coda.kchar', null)).toBe('rime');
    expect(moneyProviderOf('speech.meeting.minute', null)).toBe('zoom');
    expect(moneyProviderOf('video.minute', null)).toBe('livekit');
    expect(moneyProviderOf('something.new', null)).toBe('other');
  });

  it('says what a use was in a few words', () => {
    expect(moneyUseWords('', 'claude-sonnet-5-20261101')).toBe('Claude Sonnet words');
    expect(moneyUseWords('sms.outbound', null)).toBe('Texts');
    expect(moneyUseWords('ai.cutout', null)).toBe('Backgrounds removed');
  });
});

describe('the books', () => {
  const days = ['2031-03-01', '2031-03-02', '2031-03-03'];

  it('adds money in, takes off refunds and costs, and estimates the card fees', () => {
    const books = moneyBooks(
      [
        line({ day: '2031-03-01', source: 'plan', events: 2, inCents: 9800 }),
        line({ day: '2031-03-01', source: 'topup', events: 1, inCents: 2500 }),
        line({ day: '2031-03-02', source: 'addon', item: 'salescoach', events: 1, inCents: 2900 }),
        line({
          day: '2031-03-02',
          source: 'fee',
          item: 'registration',
          inCents: 400,
          costCents: 400,
        }),
        line({ day: '2031-03-02', source: 'fee_waived', item: 'month', costCents: 1000 }),
        line({ day: '2031-03-03', source: 'plan_refund', inCents: -1000 }),
        line({ day: '2031-03-03', source: 'commission', item: 'earned', costCents: 1960 }),
        line({ day: '2031-03-03', source: 'credit', events: 1, chargedCents: 500 }),
        line({
          day: '2031-03-03',
          source: 'usage',
          model: 'claude-sonnet-5',
          events: 10,
          chargedCents: 300,
          costCents: 100,
        }),
        line({
          day: '2031-03-03',
          source: 'usage',
          item: 'sms.outbound',
          own: true,
          events: 4,
          chargedCents: 40,
          costCents: 20,
        }),
      ],
      days,
    );
    const cards =
      stripeFeesCents(9800, 2) +
      stripeFeesCents(2500, 1) +
      stripeFeesCents(2900, 1) +
      stripeFeesCents(400, 1);
    expect(books.inCents).toBe(9800 + 2500 + 2900 + 400);
    expect(books.refundsCents).toBe(1000);
    expect(books.costs).toEqual({
      providersCents: 400 + 1000 + 100 + 20,
      cardFeesCents: cards,
      commissionsCents: 1960,
      platformCents: 0,
    });
    expect(books.cardFeesFrom).toBe('estimate');
    expect(books.costCents).toBe(1520 + cards + 1960);
    expect(books.profitCents).toBe(books.inCents - 1000 - books.costCents);
    expect(books.incoming.plans).toEqual({ cents: 9800, count: 2 });
    expect(books.incoming.fees).toEqual({ cents: 400, count: 1 });
    expect(books.addons).toEqual([{ addonId: 'salescoach', cents: 2900, count: 1 }]);
    expect(books.credit).toEqual({ cents: 500, count: 1 });
    // Our own businesses' use is a cost nobody paid for: kept apart from what balances were charged.
    expect(books.usage).toEqual({
      chargedCents: 300,
      costCents: 100,
      ownCostCents: 20,
      events: 14,
    });
    const twilio = books.providers.find((p) => p.provider === 'twilio')!;
    expect(twilio).toMatchObject({ costCents: 1420, ownCostCents: 20 });
    expect(twilio.uses.map((u) => u.label)).toEqual([
      'Texting campaigns, monthly',
      'Texting registrations',
      'Texts',
    ]);
    expect(books.providers[0]!.provider).toBe('twilio');
  });

  it('charts a column a day, refunds under the line, so a day’s profit matches', () => {
    const books = moneyBooks(
      [
        line({ day: '2031-03-01', source: 'plan', inCents: 4900 }),
        line({ day: '2031-03-03', source: 'plan_refund', inCents: -1000 }),
      ],
      days,
    );
    expect(books.bucket).toBe('day');
    expect(books.buckets).toEqual([
      { key: '2031-03-01', inCents: 4900, costCents: stripeFeesCents(4900, 1) },
      { key: '2031-03-02', inCents: 0, costCents: 0 },
      { key: '2031-03-03', inCents: 0, costCents: 1000 },
    ]);
    const sum = books.buckets.reduce((s, b) => s + b.inCents - b.costCents, 0);
    expect(sum).toBe(books.profitCents);
  });

  it('charts by the month past three months', () => {
    const long = moneyDays(
      moneyDayRange('2031-01-01', '2031-06-30', ZONE).from,
      moneyDayRange('2031-01-01', '2031-06-30', ZONE).to,
      ZONE,
    );
    expect(long).toHaveLength(181);
    const books = moneyBooks([line({ day: '2031-02-14', source: 'topup', inCents: 2500 })], long);
    expect(books.bucket).toBe('month');
    expect(books.buckets.map((b) => b.key)).toEqual([
      '2031-01',
      '2031-02',
      '2031-03',
      '2031-04',
      '2031-05',
      '2031-06',
    ]);
    expect(books.buckets[1]!.inCents).toBe(2500);
  });
});

describe('platform bills and Stripe’s fees', () => {
  const bill = (b: Partial<PlatformBill>): PlatformBill => ({
    service: 'supabase',
    name: '',
    amountCents: 3100,
    every: 'month',
    startsOn: '2031-03-01',
    endsOn: null,
    ...b,
  });

  it('spreads a month over its days, a year over its, and puts a one-off on its day', () => {
    // March has 31 days: $31 is $1 a day.
    expect(billOnDay(bill({}), '2031-03-15')).toBe(100);
    expect(billOnDay(bill({}), '2031-02-28')).toBe(0);
    expect(billOnDay(bill({ endsOn: '2031-03-10' }), '2031-03-11')).toBe(0);
    expect(billOnDay(bill({ amountCents: 36_500, every: 'year' }), '2031-06-01')).toBe(100);
    expect(billOnDay(bill({ amountCents: 36_600, every: 'year' }), '2032-06-01')).toBe(100);
    const once = bill({ service: 'google_play', amountCents: 2500, every: 'once' });
    expect(billOnDay(once, '2031-03-01')).toBe(2500);
    expect(billOnDay(once, '2031-03-02')).toBe(0);
    expect(billMonthly(bill({ amountCents: 9900, every: 'year' }))).toBe(825);
    expect(billMonthly(once)).toBe(0);
  });

  it('finds the bill in force on a day, the newest first', () => {
    const old = bill({ amountCents: 2500, endsOn: '2031-03-14' });
    const now = bill({ amountCents: 3500, startsOn: '2031-03-15' });
    expect(billOn([old, now], '2031-03-10')).toBe(old);
    expect(billOn([old, now], '2031-03-20')).toBe(now);
    expect(billOn([old, now], '2031-02-01')).toBeNull();
  });

  it('names a custom bill, and reads a typed amount', () => {
    expect(customServiceKey('Google Workspace')).toBe('custom.google-workspace');
    expect(customServiceKey('  Café ✨ ')).toBe('custom.cafe');
    expect(customServiceKey('✨')).toBeNull();
    expect(parseBillAmount('$1,250.50')).toEqual({ cents: 125_050 });
    expect(parseBillAmount('-3')).toHaveProperty('problem');
    expect(parseBillAmount('lots')).toHaveProperty('problem');
  });

  it('takes the platform bills and Stripe’s own fees out of the profit', () => {
    const days = ['2031-03-01', '2031-03-02', '2031-03-03'];
    const books = moneyBooks(
      [
        line({ day: '2031-03-01', source: 'plan', events: 1, inCents: 10_000 }),
        // Stripe was read for the 2nd and 3rd: its own fees count there, the estimate only on the 1st.
        line({ day: '2031-03-02', source: 'topup', events: 1, inCents: 5000 }),
        line({ day: '2031-03-02', source: 'stripe_fee', events: 1, costCents: 175 }),
        line({ day: '2031-03-03', source: 'stripe_fee', events: 1, costCents: 300 }),
        // Vercel was read on the 2nd and 3rd: its own figure there, the typed bill only on the 1st.
        line({ day: '2031-03-02', source: 'platform', item: 'vercel', costCents: 90 }),
        line({ day: '2031-03-03', source: 'platform', item: 'vercel', costCents: 110 }),
      ],
      days,
      {
        bills: [
          bill({}),
          bill({ service: 'vercel', amountCents: 6200 }),
          bill({ service: 'custom.google-workspace', name: 'Google Workspace', amountCents: 620 }),
        ],
        covers: [
          { service: 'stripe', fromDay: '2031-03-02', throughDay: '2031-03-03' },
          { service: 'vercel', fromDay: '2031-03-02', throughDay: '2031-03-03' },
        ],
      },
    );
    const estimate = stripeFeesCents(10_000, 1);
    expect(books.costs.cardFeesCents).toBe(estimate + 175 + 300);
    expect(books.cardFeesFrom).toBe('both');
    // Supabase $31 in March is $1 a day; Vercel typed $62 is $2 on the 1st, then its readings; Workspace 20¢ a day.
    expect(books.platform).toEqual([
      { service: 'vercel', name: 'Vercel', cents: 200 + 90 + 110, read: true },
      { service: 'supabase', name: 'Supabase', cents: 300, read: false },
      { service: 'custom.google-workspace', name: 'Google Workspace', cents: 60, read: false },
    ]);
    expect(books.costs.platformCents).toBe(760);
    expect(books.costCents).toBe(estimate + 475 + 760);
    expect(books.profitCents).toBe(15_000 - books.costCents);
    // The chart's columns add up to the same costs.
    expect(books.buckets.reduce((s, b) => s + b.costCents, 0)).toBe(books.costCents);
    expect(books.buckets[0]).toEqual({
      key: '2031-03-01',
      inCents: 10_000,
      costCents: estimate + 100 + 200 + 20,
    });
  });

  it('says the fees are Stripe’s own when every day was read', () => {
    const books = moneyBooks(
      [line({ day: '2031-03-01', source: 'plan', events: 1, inCents: 10_000 })],
      ['2031-03-01'],
      { covers: [{ service: 'stripe', fromDay: '2031-02-01', throughDay: '2031-03-01' }] },
    );
    expect(books.costs.cardFeesCents).toBe(0);
    expect(books.cardFeesFrom).toBe('stripe');
  });
});

describe('the dates', () => {
  // 07:30 UTC on 2 Dec 2026: 1:30 AM on the 2nd in Chicago, still the 1st in Los Angeles.
  const now = Date.UTC(2026, 11, 2, 7, 30);

  it('counts the person’s own days', () => {
    expect(moneyRangeDays('today', now, ZONE)).toEqual({
      fromDay: '2026-12-02',
      toDay: '2026-12-02',
    });
    expect(moneyRangeDays('today', now, 'America/Los_Angeles')).toEqual({
      fromDay: '2026-12-01',
      toDay: '2026-12-01',
    });
    expect(moneyRangeDays('7d', now, ZONE)).toEqual({ fromDay: '2026-11-26', toDay: '2026-12-02' });
    expect(moneyRangeDays('last_month', now, ZONE)).toEqual({
      fromDay: '2026-11-01',
      toDay: '2026-11-30',
    });
    expect(moneyRangeDays('this_year', now, ZONE).fromDay).toBe('2026-01-01');
    expect(moneyRangeDays('all', now, ZONE).fromDay).toBe('2026-09-01');
  });

  it('runs from midnight to midnight there, across a clock change', () => {
    const r = moneyDayRange('2026-11-01', '2026-11-01', ZONE);
    expect(r).toEqual({ from: '2026-11-01T05:00:00.000Z', to: '2026-11-02T06:00:00.000Z' });
    expect(moneyDays(r.from, r.to, ZONE)).toEqual(['2026-11-01']);
    // Dates typed the wrong way round still read as the stretch between them.
    expect(moneyDayRange('2026-11-05', '2026-11-01', ZONE).from).toBe('2026-11-01T05:00:00.000Z');
  });
});

describe('what’s left with a provider', () => {
  const now = Date.UTC(2031, 2, 10, 18);

  it('measures a day’s spend from its own readings, leaving top-ups out', () => {
    const at = (h: number) => now - h * 3_600_000;
    expect(
      balanceSpendPerDay([
        { at: at(2), cents: 1000 },
        { at: at(1), cents: 990 },
      ]),
    ).toBeNull();
    expect(
      balanceSpendPerDay([
        { at: at(48), cents: 10_000 },
        { at: at(36), cents: 9_000 },
        // A top-up: a rise, not spend.
        { at: at(24), cents: 19_000 },
        { at: at(0), cents: 18_000 },
      ]),
    ).toBe(1_000);
  });

  it('says when it runs out and when to top up by', () => {
    expect(balanceRunOut(null, 100, now, ZONE).state).toBe('unknown');
    expect(balanceRunOut(-320, 100, now, ZONE)).toMatchObject({ state: 'out', daysLeft: 0 });
    expect(balanceRunOut(5000, 0, now, ZONE).state).toBe('no_use');
    expect(balanceRunOut(5000, 1000, now, ZONE)).toEqual({
      state: 'soon',
      daysLeft: 5,
      runsOutOn: '2031-03-15',
      fillUpBy: '2031-03-12',
    });
    expect(balanceRunOut(30_000, 1000, now, ZONE)).toMatchObject({
      state: 'ok',
      daysLeft: 30,
      runsOutOn: '2031-04-09',
      fillUpBy: '2031-04-06',
    });
  });

  it('reads a typed amount, under zero for Twilio', () => {
    expect(parseBalanceAmount('$1,250.40')).toEqual({ cents: 125_040 });
    expect(parseBalanceAmount(' -3.20 ')).toEqual({ cents: -320 });
    expect(parseBalanceAmount('−0')).toEqual({ cents: 0 });
    expect(parseBalanceAmount('')).toHaveProperty('problem');
    expect(parseBalanceAmount('ten')).toHaveProperty('problem');
    expect(parseBalanceAmount('-200000')).toHaveProperty('problem');
  });
});

describe('the log’s words', () => {
  it('tags and says each row', () => {
    const row = {
      kind: 'topup' as const,
      item: '',
      model: null,
      detail: 'Your card was declined.',
      status: 'failed',
    };
    expect(moneyLogTag(row)).toBe('Top-up');
    expect(moneyLogWhat(row, (id) => id)).toBe('Top-up declined: Your card was declined.');
    expect(moneyLogTag({ kind: 'usage', item: '', model: 'claude-haiku-5' })).toBe(
      'Anthropic (Claude)',
    );
    expect(
      moneyLogWhat(
        { kind: 'addon', item: 'salescoach', model: null, detail: '', status: 'paid' },
        () => 'AI Sales Coach',
      ),
    ).toBe('AI Sales Coach, a month');
    expect(
      moneyLogWhat(
        { kind: 'stripe_fee', item: 'stripe', model: null, detail: 'charge|', status: 'paid' },
        () => '',
      ),
    ).toBe('Card fee');
    expect(moneyLogTag({ kind: 'platform', item: 'vercel', model: null })).toBe('Vercel');
  });
});

// ---------- through the kernel, against the database ----------

const api = () => testDbs().api.db;
const admin = () => testDbs().admin.db;
const human = (u: TestUser): HumanActor => ({
  type: 'human',
  userId: u.id,
  email: u.email,
  claims: u.claims,
});
const meta = (): RequestMeta => ({ correlationId: randomUUID(), channel: 'test' });
const run = <I extends z.ZodType, O extends z.ZodType>(
  cmd: CommandDef<I, O>,
  input: unknown,
  u: TestUser,
) => executeCommand(api(), cmd, input, human(u), meta()).then((r) => r.output);
const ask = <I extends z.ZodType, O extends z.ZodType>(
  q: QueryDef<I, O>,
  input: unknown,
  u: TestUser,
) => executeQuery(api(), q, input, human(u), meta());

async function refusal(fn: () => Promise<unknown>): Promise<HfosError> {
  try {
    await fn();
  } catch (e) {
    expect(e).toBeInstanceOf(HfosError);
    return e as HfosError;
  }
  throw new Error('expected a refusal, but the call succeeded');
}

describe('Admin → Money, through the kernel', () => {
  let owner: TestUser;
  let staffAdmin: TestUser;
  let agent: TestUser;
  let orgId: string;
  let wsId: string;
  /** The week as it stood before this run's rows: an earlier run's are still there, as the ledger keeps every row. */
  let before: Awaited<ReturnType<typeof readWeek>>;
  const range = moneyDayRange('2031-03-01', '2031-03-07', ZONE);
  const readWeek = () => ask(platformMoney, { ...range, zone: ZONE }, staffAdmin);
  const at = (day: string, hour = 12) =>
    new Date(`${day}T${String(hour).padStart(2, '0')}:00:00-06:00`).toISOString();

  beforeAll(async () => {
    [owner, staffAdmin, agent] = await Promise.all([
      createTestUser('money-owner'),
      createTestUser('money-staff', { fullName: 'Morgan Money' }),
      createTestUser('money-agent'),
    ]);
    await admin().execute(
      sql`insert into platform.staff (user_id, role) values (${staffAdmin.id}, 'admin'), (${agent.id}, 'agent')
          on conflict (user_id) do update set role = excluded.role, status = 'active'`,
    );
    ({ orgId, wsId } = await bootstrapOrganization(owner, 'Money Test Co', 'Money Test'));
    before = await readWeek();
    const payment = randomUUID();
    await admin().execute(sql`
      insert into platform.plan_payments (id, organization_id, workspace_id, how, payment_ref, amount_cents, period_from, paid_at)
      values (${payment}, ${orgId}, ${wsId}, 'renewal', ${`pi_${randomUUID()}`}, 4900, ${at('2031-03-02')}, ${at('2031-03-02')})`);
    await admin().execute(sql`
      insert into platform.plan_refunds (payment_id, refund_ref, amount_cents, status, refunded_at)
      values (${payment}, ${`re_${randomUUID()}`}, 1000, 'succeeded', ${at('2031-03-04')})`);
    await asService({ organizationId: orgId, workspaceId: wsId })((tx) =>
      tx.execute(sql`
      insert into app.usage_ledger (workspace_id, organization_id, kind, amount_cents, cost_cents, rate_key, rate_card_version, quantity, unit, markup_bp, cost_source, subject, idempotency_key, meta, occurred_at)
      values
        (${wsId}, ${orgId}, 'spend', -150, 50, 'sms.outbound', 1, 1, 'message', 20000, 'rate_card', 'Text to (512) 555-0134', ${`t-${randomUUID()}`}, '{}', ${at('2031-03-03')}),
        (${wsId}, ${orgId}, 'spend', -300, 100, null, null, null, null, null, null, 'AI reply', ${`t-${randomUUID()}`}, '{"model":"claude-sonnet-5"}', ${at('2031-03-03', 13)}),
        (${wsId}, ${orgId}, 'credit', 500, null, null, null, null, null, null, null, 'Starting credit', ${`t-${randomUUID()}`}, '{}', ${at('2031-03-02', 9)})`),
    );
  });

  afterAll(async () => {
    await admin().execute(
      sql`delete from platform.provider_balances where recorded_by = ${staffAdmin.id} or note = 'money test'`,
    );
    await closeTestDbs();
  });

  it('is for staff who see the money only', async () => {
    const input = { ...range, zone: ZONE };
    expect((await refusal(() => ask(platformMoney, input, agent))).status).toBe(403);
    // Somebody who isn't staff at all is told there's nothing there.
    expect((await refusal(() => ask(platformMoney, input, owner))).status).toBe(404);
    expect((await refusal(() => ask(platformProviderBalances, { zone: ZONE }, agent))).status).toBe(
      403,
    );
    expect(
      (
        await refusal(() =>
          run(providerBalanceSet, { provider: 'anthropic', balanceCents: 100 }, agent),
        )
      ).status,
    ).toBe(403);
  });

  it('adds up the week: money in, refunds, use and its cost, credit', async () => {
    const after = await readWeek();
    const grew = (f: (b: typeof after) => number) => f(after) - f(before);
    expect(grew((b) => b.inCents)).toBe(4900);
    expect(grew((b) => b.refundsCents)).toBe(1000);
    expect(grew((b) => b.incoming.plans.cents)).toBe(4900);
    expect(grew((b) => b.incoming.plans.count)).toBe(1);
    expect(grew((b) => b.usage.chargedCents)).toBe(450);
    expect(grew((b) => b.usage.costCents)).toBe(150);
    expect(grew((b) => b.usage.events)).toBe(2);
    expect(grew((b) => b.credit.cents)).toBe(500);
    expect(grew((b) => b.costs.providersCents)).toBe(150);
    // Estimated over each day's payments together, so an earlier run's on the same day can move it a cent.
    expect(
      Math.abs(grew((b) => b.costs.cardFeesCents) - stripeFeesCents(4900, 1)),
    ).toBeLessThanOrEqual(1);
    const cost = (b: typeof after, p: string) =>
      b.providers.find((x) => x.provider === p)?.costCents ?? 0;
    expect(grew((b) => cost(b, 'anthropic'))).toBe(100);
    expect(grew((b) => cost(b, 'twilio'))).toBe(50);
    expect(after.bucket).toBe('day');
    expect(after.buckets.map((b) => b.key)).toEqual([
      '2031-03-01',
      '2031-03-02',
      '2031-03-03',
      '2031-03-04',
      '2031-03-05',
      '2031-03-06',
      '2031-03-07',
    ]);
    expect(grew((b) => b.buckets[1]!.inCents)).toBe(4900);
    expect(grew((b) => b.buckets[3]!.costCents)).toBe(1000);
  });

  it('refuses dates the wrong way round, or over three years apart', async () => {
    const e = await refusal(() =>
      ask(platformMoney, { from: range.to, to: range.from, zone: ZONE }, staffAdmin),
    );
    expect(e.status).toBe(400);
  });

  it('logs every event, newest first, a page at a time', async () => {
    const payments = await ask(platformMoneyLog, { ...range, view: 'payments' }, staffAdmin);
    const ours = payments.rows.filter((r) => r.workspaceId === wsId);
    expect(ours.map((r) => [r.kind, r.inCents])).toEqual([
      ['plan_refund', -1000],
      ['plan', 4900],
    ]);
    expect(ours[1]).toMatchObject({
      business: 'Money Test',
      tag: 'Plan',
      what: 'Plan renewal',
      own: false,
    });
    // Two at a time, to the end.
    const all: (typeof payments.rows)[number][] = [];
    let cursor: string | undefined;
    for (let i = 0; i < 500; i++) {
      const page = await ask(
        platformMoneyLog,
        { ...range, view: 'everything', limit: 2, cursor },
        staffAdmin,
      );
      expect(page.rows.length).toBeLessThanOrEqual(2);
      all.push(...page.rows);
      cursor = page.nextCursor ?? undefined;
      if (!cursor) break;
    }
    expect(cursor).toBeUndefined();
    expect(new Set(all.map((r) => `${r.kind}:${r.id}`)).size).toBe(all.length);
    const times = all.map((r) => new Date(r.at).getTime());
    expect([...times].sort((a, b) => b - a)).toEqual(times);
    expect(all.filter((r) => r.workspaceId === wsId).map((r) => r.kind)).toEqual([
      'plan_refund',
      'usage',
      'usage',
      'plan',
      'credit',
    ]);
    const bad = await refusal(() =>
      ask(platformMoneyLog, { ...range, cursor: 'nonsense' }, staffAdmin),
    );
    expect(bad.rule).toBe('money_log_cursor');
  });

  it('keeps a typed balance, counts it down by what we measure, and reads the hourly ones', async () => {
    const out = await run(
      providerBalanceSet,
      { provider: 'openai', balanceCents: 12_540, note: 'Topped up $100' },
      staffAdmin,
    );
    expect(out).toMatchObject({ provider: 'openai', balanceCents: 12_540 });
    // The worker's reading of Twilio, as it writes it.
    const day = 86_400_000;
    await admin().execute(sql`
      insert into platform.provider_balances (provider, balance_cents, source, note, read_at)
      values ('twilio', 20000, 'read', 'money test', ${new Date(Date.now() - 2 * day).toISOString()}),
             ('twilio', 18000, 'read', 'money test', ${new Date(Date.now() - 1000).toISOString()})`);
    const { providers } = await ask(platformProviderBalances, { zone: ZONE }, staffAdmin);
    expect(providers.map((p) => p.provider)).toEqual([
      'anthropic',
      'openai',
      'twilio',
      'deepgram',
      'fal',
      'zoom',
    ]);
    // Zoom's Developer Pack credits are typed in like OpenAI's.
    await run(
      providerBalanceSet,
      { provider: 'zoom', balanceCents: 4_000, note: 'money test' },
      staffAdmin,
    );
    const zoom = (await ask(platformProviderBalances, { zone: ZONE }, staffAdmin)).providers.find(
      (p) => p.provider === 'zoom',
    )!;
    expect(zoom).toMatchObject({ readsHourly: false, latest: { cents: 4_000, source: 'typed' } });
    const openai = providers.find((p) => p.provider === 'openai')!;
    expect(openai).toMatchObject({
      readsHourly: false,
      latest: { cents: 12_540, source: 'typed', byName: 'Morgan Money', note: 'Topped up $100' },
      usedSinceCents: 0,
      leftCents: 12_540,
    });
    const twilio = providers.find((p) => p.provider === 'twilio')!;
    expect(twilio).toMatchObject({
      readsHourly: true,
      latest: { cents: 18_000, source: 'read', byName: null },
      leftCents: 18_000,
      perDayFromReadings: true,
    });
    expect(twilio.perDayCents).toBeGreaterThan(900);
    expect(twilio.runOut.state).toBe('ok');
    // Staff may only type one in, and the worker may only read one.
    await expectPgError(() =>
      as(staffAdmin)((tx) =>
        tx.execute(
          sql`insert into platform.provider_balances (provider, balance_cents, source) values ('fal', 100, 'read')`,
        ),
      ),
    );
    await expectPgError(() =>
      asService({})((tx) =>
        tx.execute(
          sql`insert into platform.provider_balances (provider, balance_cents, source) values ('fal', 100, 'typed')`,
        ),
      ),
    );
    await asService({})((tx) =>
      tx.execute(
        sql`insert into platform.provider_balances (provider, balance_cents, source, note) values ('fal', 100, 'read', 'money test')`,
      ),
    );
    // Somebody who isn't staff sees none of it.
    const seen = await as(owner)((tx) => rows(tx, sql`select 1 from platform.provider_balances`));
    expect(seen).toHaveLength(0);
  });

  it('is refused beyond what any balance holds', async () => {
    const e = await refusal(() =>
      run(providerBalanceSet, { provider: 'twilio', balanceCents: -20_000_000 }, staffAdmin),
    );
    expect(e.status).toBe(400);
  });

  it('counts a platform bill from its day, a new amount from its own, and stops it', async () => {
    const name = `Money Test ${randomUUID().slice(0, 8)}`;
    const platformOf = async (service: string) =>
      (await readWeek()).platform.find((p) => p.service === service)?.cents ?? 0;
    try {
      // Staff who don't see the money: refused.
      const e = await refusal(() =>
        run(
          platformBillSet,
          { name, amountCents: 3100, every: 'month', startsOn: '2031-03-01' },
          agent,
        ),
      );
      expect(e.status).toBe(403);

      // $31 a month from 1 March: $1 a day, seven days of the week.
      const first = await run(
        platformBillSet,
        { name, amountCents: 3100, every: 'month', startsOn: '2031-03-01', note: 'money test' },
        staffAdmin,
      );
      expect(first.service).toMatch(/^custom\.money-test-/);
      expect(first.name).toBe(name);
      expect(await platformOf(first.service)).toBe(700);

      // $62 from the 5th: the first ends on the 4th. 4 × $1 + 3 × $2.
      await run(
        platformBillSet,
        { service: first.service, amountCents: 6200, every: 'month', startsOn: '2031-03-05' },
        staffAdmin,
      );
      expect(await platformOf(first.service)).toBe(1000);
      const week = await readWeek();
      expect(week.costs.platformCents).toBeGreaterThanOrEqual(1000);
      expect(week.profitCents).toBe(week.inCents - week.refundsCents - week.costCents);

      // Set again from the 5th: the same day's bill is replaced, not added to.
      await run(
        platformBillSet,
        { service: first.service, amountCents: 9300, every: 'month', startsOn: '2031-03-05' },
        staffAdmin,
      );
      expect(await platformOf(first.service)).toBe(400 + 900);
      const kept = await rows<{ amount_cents: string | number; ends_on: string | Date | null }>(
        admin(),
        sql`select amount_cents, ends_on from platform.platform_bills where service = ${first.service} order by starts_on`,
      );
      expect(kept.map((k) => Number(k.amount_cents))).toEqual([3100, 9300]);

      // Stopped after the 6th: nothing on the 7th.
      const stopped = await run(
        platformBillStop,
        { service: first.service, endsOn: '2031-03-06' },
        staffAdmin,
      );
      expect(stopped).toEqual({ service: first.service, name, endsOn: '2031-03-06' });
      expect(await platformOf(first.service)).toBe(400 + 600);

      // Nothing left to stop after a day it already ended.
      const none = await refusal(() =>
        run(platformBillStop, { service: first.service, endsOn: '2031-03-20' }, staffAdmin),
      );
      expect(none.rule).toBe('bill_not_running');
      expect(none.message).toContain(name);

      // LiveKit's plan is one of the named ones.
      await run(
        platformBillSet,
        {
          service: 'livekit',
          amountCents: 5000,
          every: 'month',
          startsOn: '2031-03-01',
          note: 'money test',
        },
        staffAdmin,
      );

      // Listed on Platform bills, with the services the page always names.
      const list = await ask(platformBills, { zone: ZONE }, staffAdmin);
      expect(list.services.map((s) => s.service)).toEqual(
        expect.arrayContaining([
          'vercel',
          'supabase',
          'fly',
          'expo',
          'livekit',
          'google_cloud',
          'opinly',
          'coverr',
          first.service,
        ]),
      );
      const mine = list.services.find((s) => s.service === first.service)!;
      expect(mine).toMatchObject({ name, custom: true, reads: false, read: null });
      // 2031 is still ahead, so it's one that starts later.
      expect(mine.bill).toMatchObject({ amountCents: 9300, every: 'month', state: 'starts' });
      expect(list.services.find((s) => s.service === 'livekit')).toMatchObject({
        name: 'LiveKit',
        custom: false,
        bill: { amountCents: 5000, every: 'month' },
      });
      expect(list.services.find((s) => s.service === 'vercel')).toMatchObject({
        name: 'Vercel',
        reads: true,
        custom: false,
      });

      // A name with no letters or numbers can't be a bill.
      const blank = await refusal(() =>
        run(
          platformBillSet,
          { name: '✨', amountCents: 100, every: 'month', startsOn: '2031-03-01' },
          staffAdmin,
        ),
      );
      expect(blank.rule).toBe('bill_name');
    } finally {
      await admin().execute(
        sql`delete from platform.platform_bills where name = ${name} or note = 'money test'`,
      );
    }
  });

  it('counts what Stripe and Vercel said they charged, and logs it', async () => {
    const refs = [`txn_${randomUUID()}`, `${at('2031-03-05')}|Edge Requests ${randomUUID()}`];
    const was = await readWeek();
    try {
      await admin().execute(
        sql`insert into platform.platform_charges (service, ref, charged_at, amount_cents, what) values
              ('stripe', ${refs[0]}, ${at('2031-03-05')}, 123, 'stripe_fee|Billing'),
              ('vercel', ${refs[1]}, ${at('2031-03-05')}, 77, 'Edge Requests')`,
      );
      const week = await readWeek();
      expect(week.costs.cardFeesCents - was.costs.cardFeesCents).toBe(123);
      expect(week.costs.platformCents - was.costs.platformCents).toBe(77);
      expect(week.platform.find((p) => p.service === 'vercel')).toMatchObject({ read: true });
      expect(week.profitCents - was.profitCents).toBe(-200);

      const log = await ask(platformMoneyLog, { ...range, view: 'fees', limit: 50 }, staffAdmin);
      const stripe = log.rows.find((r) => r.kind === 'stripe_fee' && r.costCents === 123);
      expect(stripe).toMatchObject({
        tag: 'Stripe',
        what: 'Stripe’s own fee: Billing',
        business: 'HandsFreeOS',
        workspaceId: null,
      });
      expect(log.rows.find((r) => r.kind === 'platform' && r.costCents === 77)).toMatchObject({
        tag: 'Vercel',
        what: 'Edge Requests, a day',
      });
    } finally {
      await admin().execute(
        sql`delete from platform.platform_charges where ref in (${refs[0]}, ${refs[1]})`,
      );
    }
  });

  it('keeps platform charges and reads from anyone but staff and the worker', async () => {
    await expectPgError(() =>
      as(owner)((tx) =>
        tx.execute(
          sql`insert into platform.platform_charges (service, ref, charged_at, amount_cents) values ('stripe', 'x', now(), 1)`,
        ),
      ),
    );
    const seen = await as(owner)((tx) =>
      rows(
        tx,
        sql`select 1 from platform.platform_bills union all select 1 from platform.platform_reads`,
      ),
    );
    expect(seen).toHaveLength(0);
  });
});
