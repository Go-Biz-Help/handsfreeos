/**
 * What's left with Twilio, Deepgram and fal.ai (Admin → Money, 20261027039800): each provider asked as its API says,
 * the answer kept in cents, one provider's trouble holding up nobody else's, and old readings cleared.
 */
import { rows, sql } from '@hfos/db/client';
import { closeTestDbs, testDbs } from '@hfos/db/testing';
import { afterAll, describe, expect, it } from 'vitest';
import type { JobContext } from '../src/jobs';
import {
  centsOf,
  createProviderBalanceReaders,
  deepgramBalanceReader,
  falBalanceReader,
  readProviderBalances,
  twilioBalanceReader,
  type ProviderBalanceReader,
} from '../src/money/provider-balances';

interface Asked {
  readonly url: string;
  readonly headers: Record<string, string>;
}

/** A stand-in for fetch: answers each URL from `answers`, and keeps what it was asked. */
function fakeFetch(answers: Record<string, { status?: number; body: unknown }>) {
  const asked: Asked[] = [];
  const f = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    asked.push({ url, headers: (init?.headers ?? {}) as Record<string, string> });
    const a = answers[url];
    if (!a) return new Response('not found', { status: 404 });
    return new Response(JSON.stringify(a.body), {
      status: a.status ?? 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;
  return { f, asked };
}

describe('reading a provider’s balance', () => {
  it('turns dollars, as a number or words, into cents', () => {
    expect(centsOf('12.34')).toBe(1234);
    expect(centsOf(' -3.2 ')).toBe(-320);
    expect(centsOf(87.01)).toBe(8701);
    expect(() => centsOf(null)).toThrow();
    expect(() => centsOf('lots')).toThrow();
  });

  it('asks Twilio with the account’s own sid and token', async () => {
    const { f, asked } = fakeFetch({
      'https://api.twilio.com/2010-04-01/Accounts/AC123/Balance.json': {
        body: { account_sid: 'AC123', balance: '152.48', currency: 'USD' },
      },
    });
    expect(await twilioBalanceReader('AC123', 'secret', f).read()).toBe(15_248);
    expect(asked[0]!.headers['authorization']).toBe(
      `Basic ${Buffer.from('AC123:secret').toString('base64')}`,
    );
  });

  it('adds up every project the Deepgram key sees, in dollars only', async () => {
    const { f, asked } = fakeFetch({
      'https://api.deepgram.com/v1/projects': {
        body: { projects: [{ project_id: 'p1' }, { project_id: 'p2' }] },
      },
      'https://api.deepgram.com/v1/projects/p1/balances': {
        body: {
          balances: [
            { balance_id: 'b1', amount: 120.5, units: 'usd' },
            { balance_id: 'b2', amount: 999, units: 'hour' },
          ],
        },
      },
      'https://api.deepgram.com/v1/projects/p2/balances': {
        body: { balances: [{ balance_id: 'b3', amount: 4.25, units: 'usd' }] },
      },
    });
    expect(await deepgramBalanceReader('dg-key', f).read()).toBe(12_475);
    expect(asked.every((a) => a.headers['authorization'] === 'Token dg-key')).toBe(true);
  });

  it('says so when the Deepgram key sees no project', async () => {
    const { f } = fakeFetch({ 'https://api.deepgram.com/v1/projects': { body: { projects: [] } } });
    await expect(deepgramBalanceReader('dg-key', f).read()).rejects.toThrow(/no project/);
  });

  it('reads fal.ai’s credits, and says who refused when its key can’t see billing', async () => {
    const url = 'https://api.fal.ai/v1/account/billing?expand=credits';
    const ok = fakeFetch({
      [url]: { body: { credits: { current_balance: 37.9, currency: 'USD' } } },
    });
    expect(await falBalanceReader('fal-key', ok.f).read()).toBe(3790);
    expect(ok.asked[0]!.headers['authorization']).toBe('Key fal-key');
    const refused = fakeFetch({ [url]: { status: 403, body: { detail: 'Forbidden' } } });
    await expect(falBalanceReader('fal-key', refused.f).read()).rejects.toThrow(
      'api.fal.ai answered 403',
    );
  });

  it('asks only the providers whose keys the worker holds', () => {
    const env = {
      telephonyProvider: 'twilio' as const,
      twilioAccountSid: 'AC1',
      twilioAuthToken: 't',
      deepgramApiKey: null,
      addonPlatformKeys: { 'design.fal': { key: ' fal ' } },
    };
    expect(createProviderBalanceReaders(env).map((r) => r.provider)).toEqual(['twilio', 'fal']);
    expect(
      createProviderBalanceReaders({ ...env, telephonyProvider: 'fake', addonPlatformKeys: {} }),
    ).toEqual([]);
  });
});

describe('the hourly job', () => {
  const admin = () => testDbs().admin.db;
  afterAll(async () => {
    await admin().execute(
      sql`delete from platform.provider_balances where note = 'old test reading'`,
    );
    await closeTestDbs();
  });

  it('keeps each reading, carries on past one that fails, and clears readings past 120 days', async () => {
    const now = Date.now();
    await admin().execute(
      sql`insert into platform.provider_balances (provider, balance_cents, source, note, read_at)
          values ('deepgram', 1, 'read', 'old test reading', now() - interval '121 days')`,
    );
    const marker = 1_234_567 + Math.floor(Math.random() * 1000);
    const readers: ProviderBalanceReader[] = [
      {
        provider: 'twilio',
        read: async () => {
          throw new Error('api.twilio.com answered 503');
        },
      },
      { provider: 'fal', read: async () => marker },
    ];
    const warned: unknown[] = [];
    const log = {
      warn: (o: unknown) => warned.push(o),
      info: () => {},
      error: () => {},
      debug: () => {},
    };
    const out = await readProviderBalances({
      db: testDbs().worker.db,
      log,
      providerBalances: readers,
      job: { payload: {} },
      scope: {},
      attempt: 1,
      now,
    } as unknown as JobContext);
    expect(out).toEqual({ rescheduleAt: new Date(now + 3_600_000) });
    expect(warned).toEqual([{ provider: 'twilio', err: 'api.twilio.com answered 503' }]);
    const kept = await rows<{ source: string }>(
      admin(),
      sql`select source from platform.provider_balances where provider = 'fal' and balance_cents = ${marker}`,
    );
    expect(kept).toEqual([{ source: 'read' }]);
    const old = await rows(
      admin(),
      sql`select 1 from platform.provider_balances where note = 'old test reading'`,
    );
    expect(old).toHaveLength(0);
    await admin().execute(
      sql`delete from platform.provider_balances where provider = 'fal' and balance_cents = ${marker}`,
    );
  });
});
