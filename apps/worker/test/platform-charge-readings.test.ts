/**
 * What Stripe and Vercel say they charged (Admin → Money, 20261027040300): Stripe's fees from its balance
 * transactions, Vercel's charges a day from its billing API, kept by the service's own name for each so a second
 * reading is the same row, how far each reading reaches, and one service's trouble holding up nobody else's.
 */
import { rows, sql } from '@hfos/db/client';
import { closeTestDbs, testDbs } from '@hfos/db/testing';
import { afterAll, describe, expect, it } from 'vitest';
import type { JobContext } from '../src/jobs';
import {
  createPlatformChargeReaders,
  readPlatformCharges,
  stripeFeeReader,
  vercelChargeReader,
  type PlatformChargeReader,
} from '../src/money/platform-charges';

interface Asked {
  readonly url: string;
  readonly headers: Record<string, string>;
}

/** A stand-in for fetch: answers each call in turn from `answers`, and keeps what it was asked. */
function fakeFetch(answers: { status?: number; body: unknown; text?: boolean }[]) {
  const asked: Asked[] = [];
  let i = 0;
  const f = (async (input: string | URL | Request, init?: RequestInit) => {
    asked.push({ url: String(input), headers: (init?.headers ?? {}) as Record<string, string> });
    const a = answers[i++] ?? { status: 500, body: {} };
    return new Response(a.text ? String(a.body) : JSON.stringify(a.body), {
      status: a.status ?? 200,
    });
  }) as typeof fetch;
  return { f, asked };
}

const since = new Date('2026-11-01T00:00:00Z');
const now = new Date('2026-11-03T15:30:00Z');

describe('reading Stripe’s fees', () => {
  it('keeps each transaction’s fee, all of a fee-kind one, page after page', async () => {
    const { f, asked } = fakeFetch([
      {
        body: {
          has_more: true,
          data: [
            {
              id: 'txn_1',
              type: 'charge',
              fee: 175,
              net: 4825,
              currency: 'usd',
              created: 1_762_100_000,
            },
            {
              id: 'txn_2',
              type: 'payout',
              fee: 0,
              net: -10_000,
              currency: 'usd',
              created: 1_762_090_000,
            },
          ],
        },
      },
      {
        body: {
          has_more: false,
          data: [
            {
              id: 'txn_3',
              type: 'stripe_fee',
              fee: 0,
              net: -200,
              currency: 'usd',
              description: 'Billing',
              created: 1_762_080_000,
            },
            {
              id: 'txn_4',
              type: 'charge',
              fee: 90,
              net: 910,
              currency: 'eur',
              created: 1_762_070_000,
            },
          ],
        },
      },
    ]);
    const reading = await stripeFeeReader('sk_live_x', f).read(since, now);
    expect(reading.charges).toEqual([
      {
        ref: 'txn_1',
        chargedAt: new Date(1_762_100_000_000),
        amountCents: 175,
        what: 'charge|',
      },
      {
        ref: 'txn_3',
        chargedAt: new Date(1_762_080_000_000),
        amountCents: 200,
        what: 'stripe_fee|Billing',
      },
    ]);
    expect(reading.from).toEqual(since);
    expect(asked).toHaveLength(2);
    expect(asked[0]!.headers['authorization']).toBe('Bearer sk_live_x');
    expect(asked[0]!.url).toContain(`created%5Bgte%5D=${Math.floor(since.getTime() / 1000)}`);
    expect(asked[1]!.url).toContain('starting_after=txn_2');
  });

  it('says what to fix when the key can’t read them', async () => {
    const { f } = fakeFetch([{ status: 403, body: {} }]);
    await expect(stripeFeeReader('rk_live_x', f).read(since, now)).rejects.toThrow(
      /can’t read balance transactions/,
    );
  });
});

describe('reading Vercel’s charges', () => {
  it('adds up a day’s rows a product, from midnight UTC of the first day', async () => {
    const rowsJsonl = [
      {
        BilledCost: '2.5',
        BillingCurrency: 'USD',
        ChargePeriodStart: '2026-11-01T07:00:00.000Z',
        ServiceName: 'Edge Requests',
      },
      {
        BilledCost: 0.25,
        BillingCurrency: 'USD',
        ChargePeriodStart: '2026-11-01T07:00:00.000Z',
        ServiceName: 'Edge Requests',
      },
      {
        BilledCost: '20',
        BillingCurrency: 'USD',
        ChargePeriodStart: '2026-11-02T08:00:00.000Z',
        ServiceName: 'Pro Plan',
      },
      {
        BilledCost: '-1',
        BillingCurrency: 'USD',
        ChargePeriodStart: '2026-11-02T08:00:00.000Z',
        ServiceName: 'Credit',
      },
    ]
      .map((r) => JSON.stringify(r))
      .join('\n');
    const { f, asked } = fakeFetch([{ body: `${rowsJsonl}\nnot json\n`, text: true }]);
    const reading = await vercelChargeReader('tok', 'team_1', f).read(
      new Date('2026-11-01T09:00:00Z'),
      now,
    );
    expect(reading.charges).toEqual([
      {
        ref: '2026-11-01T07:00:00.000Z|Edge Requests',
        chargedAt: new Date('2026-11-01T07:00:00.000Z'),
        amountCents: 275,
        what: 'Edge Requests',
      },
      {
        ref: '2026-11-02T08:00:00.000Z|Pro Plan',
        chargedAt: new Date('2026-11-02T08:00:00.000Z'),
        amountCents: 2000,
        what: 'Pro Plan',
      },
      {
        ref: '2026-11-02T08:00:00.000Z|Credit',
        chargedAt: new Date('2026-11-02T08:00:00.000Z'),
        amountCents: -100,
        what: 'Credit',
      },
    ]);
    const url = new URL(asked[0]!.url);
    expect(url.searchParams.get('teamId')).toBe('team_1');
    expect(url.searchParams.get('from')).toBe('2026-11-01T00:00:00.000Z');
    expect(url.searchParams.get('to')).toBe('2026-11-04T00:00:00.000Z');
    expect(asked[0]!.headers['authorization']).toBe('Bearer tok');
  });

  it('says who can make a token that sees billing when it’s refused', async () => {
    const { f } = fakeFetch([{ status: 403, body: {} }]);
    await expect(vercelChargeReader('tok', 'team_1', f).read(since, now)).rejects.toThrow(
      /team Owner or Billing member/,
    );
  });

  it('reads only what the worker holds real keys for', () => {
    const env = {
      paymentsProvider: 'real' as const,
      stripeSecretKey: 'sk_live_x',
      siteHost: 'vercel' as const,
      vercelToken: 'tok',
      vercelTeamId: 'team_1',
    };
    expect(createPlatformChargeReaders(env).map((r) => r.service)).toEqual(['stripe', 'vercel']);
    expect(
      createPlatformChargeReaders({ ...env, paymentsProvider: 'fake', siteHost: 'fake' }),
    ).toEqual([]);
    expect(
      createPlatformChargeReaders({ ...env, vercelTeamId: null }).map((r) => r.service),
    ).toEqual(['stripe']);
  });
});

describe('the hourly job', () => {
  const admin = () => testDbs().admin.db;
  const tag = `test-${Math.random().toString(36).slice(2, 10)}`;
  afterAll(async () => {
    await admin().execute(sql`delete from platform.platform_charges where ref like ${`${tag}%`}`);
    await admin().execute(sql`delete from platform.platform_reads`);
    await closeTestDbs();
  });

  const log = (warned: unknown[]) => ({
    warn: (o: unknown) => warned.push(o),
    info: () => {},
    error: () => {},
    debug: () => {},
  });
  const run = (readers: PlatformChargeReader[], at: number, warned: unknown[] = []) =>
    readPlatformCharges({
      db: testDbs().worker.db,
      log: log(warned),
      platformCharges: readers,
      job: { payload: {} },
      scope: {},
      attempt: 1,
      now: at,
    } as unknown as JobContext);

  it('keeps each charge once, replaces a revised day, and says why one couldn’t be read', async () => {
    await admin().execute(sql`delete from platform.platform_reads`);
    const at = Date.now();
    const day = new Date(at - 86_400_000);
    let vercelAmounts: [number, number] = [275, 50];
    const asked: Date[] = [];
    const vercel: PlatformChargeReader = {
      service: 'vercel',
      overlapMs: 3 * 86_400_000,
      replacesWindow: true,
      read: async (from, to) => {
        asked.push(from);
        return {
          charges: [
            {
              ref: `${tag}|edge`,
              chargedAt: day,
              amountCents: vercelAmounts[0],
              what: 'Edge Requests',
            },
            ...(vercelAmounts[1]
              ? [
                  {
                    ref: `${tag}|fn`,
                    chargedAt: day,
                    amountCents: vercelAmounts[1],
                    what: 'Functions',
                  },
                ]
              : []),
          ],
          from,
          through: to,
        };
      },
    };
    const stripe: PlatformChargeReader = {
      service: 'stripe',
      overlapMs: 2 * 86_400_000,
      replacesWindow: false,
      read: async () => {
        throw new Error('the Stripe key can’t read balance transactions');
      },
    };
    const warned: unknown[] = [];
    expect(await run([stripe, vercel], at, warned)).toEqual({
      rescheduleAt: new Date(at + 3_600_000),
    });
    expect(warned).toEqual([
      { service: 'stripe', err: 'the Stripe key can’t read balance transactions' },
    ]);
    // The first reading goes back to the first day anything was charged.
    expect(asked[0]).toEqual(new Date('2026-09-01T00:00:00Z'));

    // Read again an hour later: from three days before the last reading reached, the day revised.
    vercelAmounts = [300, 0];
    await run([vercel], at + 3_600_000);
    expect(asked[1]).toEqual(new Date(at - 3 * 86_400_000));
    const kept = await rows<{ ref: string; amount_cents: string | number }>(
      admin(),
      sql`select ref, amount_cents from platform.platform_charges where ref like ${`${tag}%`} order by ref`,
    );
    expect(kept.map((k) => [k.ref, Number(k.amount_cents)])).toEqual([
      [`${tag}|edge`, 300],
      [`${tag}|fn`, 0],
    ]);
    const reads = await rows<{
      service: string;
      problem: string;
      read_from: Date | null;
      read_through: Date | null;
    }>(
      admin(),
      sql`select service, problem, read_from, read_through from platform.platform_reads order by service`,
    );
    expect(reads.map((r) => [r.service, r.problem])).toEqual([
      ['stripe', 'the Stripe key can’t read balance transactions'],
      ['vercel', ''],
    ]);
    expect(reads[0]!.read_through).toBeNull();
    expect(new Date(reads[1]!.read_from!).toISOString()).toBe('2026-09-01T00:00:00.000Z');
    expect(new Date(reads[1]!.read_through!).getTime()).toBe(at + 3_600_000);
  });
});
