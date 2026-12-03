/**
 * What the services HandsFreeOS runs on say they charged (20261027040300, Admin → Money), read every hour.
 *
 * - **Stripe's fees.** Every balance transaction on HandsFreeOS's own Stripe account says the fee Stripe kept on it:
 *   a card payment's, a payout's. Stripe's own monthly fees (Billing, Connect accounts, Radar) are transactions of
 *   their own, all fee. Each is one row, by its transaction id, so a reading twice is the same row. Admin → Money then
 *   takes these out of the profit instead of its 2.9% + 30¢ estimate, for the days they cover.
 * - **Vercel's charges**, from its billing API: a figure a day and product (FOCUS rows, `BilledCost`), with the token
 *   the worker already holds for branded domains. A token made by someone who can't see the team's billing is
 *   refused: the page then says why, and the bill typed in counts instead. Vercel can still revise a day for a while,
 *   so each reading replaces the days it covers.
 *
 * The first reading goes back to the first day anything was charged (MONEY_FIRST_DAY); after that, each reads a
 * couple of days back from where the last one reached. How far each reaches, and the last try's trouble, is kept in
 * `platform.platform_reads`. One service's trouble never stops the other's: it's asked again next hour.
 */
import { MONEY_FIRST_DAY } from '@hfos/core';
import { asWorker, rows, sql } from '@hfos/db/client';
import type { WorkerEnv } from '../env';
import type { JobHandler, JobMap } from '../jobs';
import { errorMessage } from '../outbox';
import { STRIPE_API_VERSION } from '../payments/stripe';

export const PLATFORM_CHARGE_JOBS = {
  /** Global, hourly: Stripe's fees and Vercel's charges, where the worker can read them. */
  read: 'platform_charges.read',
} as const;
export const PLATFORM_CHARGE_KEY = 'sweep:platform_charges';

const HOUR = 3_600_000;
const DAY = 86_400_000;
const WAIT_MS = 30_000;
/** Stripe's list, a page at a time; past this many pages it carries on next hour from where it got to. */
const MOST_PAGES = 100;
const CHUNK = 200;

export type ChargeService = 'stripe' | 'vercel';

/** One charge as the service said it. */
export interface PlatformCharge {
  /** The service's own name for it, the same each time it's read. */
  readonly ref: string;
  readonly chargedAt: Date;
  /** Negative for a credit or a fee given back. */
  readonly amountCents: number;
  readonly what: string;
}

export interface PlatformChargeReading {
  readonly charges: readonly PlatformCharge[];
  /** How far back the reading reached: where it was asked from, or later when a long list was cut short. */
  readonly from: Date;
  readonly through: Date;
}

export interface PlatformChargeReader {
  readonly service: ChargeService;
  /** How far back from the last reading each one starts, for what the service adds or revises late. */
  readonly overlapMs: number;
  /** A reading is the whole truth for the days it covers: a charge it no longer lists is gone. */
  readonly replacesWindow: boolean;
  read(since: Date, now: Date): Promise<PlatformChargeReading>;
}

type Fetch = typeof fetch;

const record = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const whole = (v: unknown): number => {
  const n = typeof v === 'string' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? Math.round(n) : 0;
};

/** What a refusal means, for the page: who can fix it, and how. */
function refused(service: ChargeService, status: number): Error {
  if (service === 'stripe')
    return new Error(
      status === 401 || status === 403
        ? 'the Stripe key can’t read balance transactions (a restricted key needs Balance read)'
        : `Stripe answered ${status}`,
    );
  if (status === 401 || status === 403)
    return new Error(
      'the Vercel token can’t see the team’s billing (make one as a team Owner or Billing member)',
    );
  if (status === 404) return new Error('Vercel says billing data isn’t on for this team yet');
  return new Error(`Vercel answered ${status}`);
}

/** Stripe's kinds of transaction that are all fee: Stripe's own monthly charges, and the tax and exchange on them. */
const ALL_FEE = new Set(['stripe_fee', 'stripe_fx_fee', 'tax_fee']);

export function stripeFeeReader(secretKey: string, f: Fetch = fetch): PlatformChargeReader {
  return {
    service: 'stripe',
    overlapMs: 2 * DAY,
    replacesWindow: false,
    async read(since, now) {
      const charges: PlatformCharge[] = [];
      let after: string | null = null;
      let lastCreated = Math.floor(now.getTime() / 1000);
      let from = since;
      for (let page = 0; ; page++) {
        if (page >= MOST_PAGES) {
          // Cut short: Stripe lists newest first, so this reading reaches back only as far as the last one listed.
          from = new Date(lastCreated * 1000);
          break;
        }
        const q = new URLSearchParams({
          limit: '100',
          'created[gte]': String(Math.floor(since.getTime() / 1000)),
          'created[lte]': String(Math.floor(now.getTime() / 1000)),
        });
        if (after) q.set('starting_after', after);
        const res = await f(`https://api.stripe.com/v1/balance_transactions?${q}`, {
          headers: {
            authorization: `Bearer ${secretKey}`,
            'stripe-version': STRIPE_API_VERSION,
            accept: 'application/json',
          },
          signal: AbortSignal.timeout(WAIT_MS),
        });
        if (!res.ok) throw refused('stripe', res.status);
        const body = record(await res.json());
        const data = Array.isArray(body['data']) ? body['data'] : [];
        for (const raw of data) {
          const t = record(raw);
          const id = str(t['id']);
          if (!id) continue;
          if (str(t['currency']) && str(t['currency']).toLowerCase() !== 'usd') continue;
          const type = str(t['type']);
          // A fee-kind transaction is fee through and through; any other carries its fee beside the money.
          const cents = ALL_FEE.has(type) ? -whole(t['net']) : whole(t['fee']);
          if (!cents) continue;
          charges.push({
            ref: id,
            chargedAt: new Date(whole(t['created']) * 1000),
            amountCents: cents,
            what: `${type}|${str(t['description'])}`.slice(0, 120),
          });
        }
        const last = record(data[data.length - 1]);
        if (body['has_more'] !== true || !str(last['id'])) break;
        after = str(last['id']);
        lastCreated = whole(last['created']);
      }
      return { charges, from, through: now };
    },
  };
}

/** Midnight UTC of a moment's date. */
const utcDay = (d: Date): Date =>
  new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

export function vercelChargeReader(
  token: string,
  teamId: string,
  f: Fetch = fetch,
): PlatformChargeReader {
  return {
    service: 'vercel',
    overlapMs: 3 * DAY,
    replacesWindow: true,
    async read(since, now) {
      // Its days start at midnight in Los Angeles; asking from midnight UTC takes in the whole of the first.
      const earliest = new Date(now.getTime() - 360 * DAY);
      const from = utcDay(since < earliest ? earliest : since);
      const to = new Date(utcDay(now).getTime() + DAY);
      const q = new URLSearchParams({
        teamId,
        from: from.toISOString(),
        to: to.toISOString(),
      });
      const res = await f(`https://api.vercel.com/v1/billing/charges?${q}`, {
        headers: {
          authorization: `Bearer ${token}`,
          accept: 'application/jsonl, application/json',
        },
        signal: AbortSignal.timeout(WAIT_MS),
      });
      if (!res.ok) throw refused('vercel', res.status);
      const byDay = new Map<string, { at: Date; cents: number; what: string }>();
      for (const line of (await res.text()).split('\n')) {
        const t = line.trim();
        if (!t) continue;
        let row: Record<string, unknown>;
        try {
          row = record(JSON.parse(t));
        } catch {
          continue;
        }
        const currency = str(row['BillingCurrency']);
        if (currency && currency.toUpperCase() !== 'USD') continue;
        const start = str(row['ChargePeriodStart']);
        const at = new Date(start);
        if (!start || Number.isNaN(at.getTime())) continue;
        const cost = Number(row['BilledCost']);
        if (!Number.isFinite(cost)) continue;
        const what = (str(row['ServiceName']) || str(row['ChargeDescription']) || 'Vercel').slice(
          0,
          120,
        );
        const ref = `${at.toISOString()}|${what}`.slice(0, 200);
        const sum = byDay.get(ref) ?? { at, cents: 0, what };
        sum.cents += cost * 100;
        byDay.set(ref, sum);
      }
      return {
        charges: [...byDay.entries()].map(([ref, s]) => ({
          ref,
          chargedAt: s.at,
          amountCents: Math.round(s.cents),
          what: s.what,
        })),
        from,
        through: now,
      };
    },
  };
}

/** The services this worker can read, from its keys: none in development, where payments and hosting are stand-ins. */
export function createPlatformChargeReaders(
  env: Pick<
    WorkerEnv,
    'paymentsProvider' | 'stripeSecretKey' | 'siteHost' | 'vercelToken' | 'vercelTeamId'
  >,
  f: Fetch = fetch,
): PlatformChargeReader[] {
  const out: PlatformChargeReader[] = [];
  if (env.paymentsProvider === 'real' && env.stripeSecretKey)
    out.push(stripeFeeReader(env.stripeSecretKey, f));
  if (env.siteHost === 'vercel' && env.vercelToken && env.vercelTeamId)
    out.push(vercelChargeReader(env.vercelToken, env.vercelTeamId, f));
  return out;
}

const FIRST = new Date(`${MONEY_FIRST_DAY}T00:00:00Z`);

/** Hourly, for the whole server: each service read from where its last reading reached, a little back. */
export const readPlatformCharges: JobHandler = async (ctx) => {
  const again = { rescheduleAt: new Date(ctx.now + HOUR) };
  const readers = ctx.platformCharges ?? [];
  const now = new Date(ctx.now);
  for (const reader of readers) {
    try {
      const [last] = await asWorker(ctx.db, {}, (tx) =>
        rows<{ read_through: Date | string | null }>(
          tx,
          sql`select read_through from platform.platform_reads where service = ${reader.service}`,
        ),
      );
      const through = last?.read_through ? new Date(last.read_through) : null;
      const back = through ? new Date(through.getTime() - reader.overlapMs) : FIRST;
      const since = back < FIRST ? FIRST : back;
      const reading = await reader.read(since, now);
      await asWorker(ctx.db, {}, async (tx) => {
        for (let i = 0; i < reading.charges.length; i += CHUNK) {
          const chunk = reading.charges.slice(i, i + CHUNK);
          await tx.execute(
            sql`insert into platform.platform_charges (service, ref, charged_at, amount_cents, what)
                values ${sql.join(
                  chunk.map(
                    (c) =>
                      sql`(${reader.service}, ${c.ref}, ${c.chargedAt.toISOString()}::timestamptz, ${c.amountCents}, ${c.what})`,
                  ),
                  sql`, `,
                )}
                on conflict (service, ref) do update
                  set amount_cents = excluded.amount_cents, charged_at = excluded.charged_at,
                      what = excluded.what, read_at = now()`,
          );
        }
        if (reader.replacesWindow) {
          // What the service no longer lists for the days it just covered came to nothing after all.
          const refs = reading.charges.map((c) => c.ref);
          await tx.execute(
            sql`update platform.platform_charges set amount_cents = 0, read_at = now()
                where service = ${reader.service} and amount_cents <> 0
                  and charged_at >= ${since.toISOString()}::timestamptz
                  ${
                    refs.length
                      ? sql`and ref not in (${sql.join(
                          refs.map((r) => sql`${r}`),
                          sql`, `,
                        )})`
                      : sql``
                  }`,
          );
        }
        await tx.execute(
          sql`insert into platform.platform_reads (service, read_from, read_through, problem, tried_at)
              values (${reader.service}, ${reading.from.toISOString()}::timestamptz, ${reading.through.toISOString()}::timestamptz, '', now())
              on conflict (service) do update
                set read_from = least(coalesce(platform.platform_reads.read_from, excluded.read_from), excluded.read_from),
                    read_through = excluded.read_through, problem = '', tried_at = now()`,
        );
      });
      ctx.log.info(
        { service: reader.service, charges: reading.charges.length },
        'platform charges read',
      );
    } catch (e) {
      const problem = errorMessage(e).slice(0, 300);
      ctx.log.warn({ service: reader.service, err: problem }, 'platform charges could not be read');
      await asWorker(ctx.db, {}, (tx) =>
        tx.execute(
          sql`insert into platform.platform_reads (service, problem, tried_at)
              values (${reader.service}, ${problem}, now())
              on conflict (service) do update set problem = excluded.problem, tried_at = now()`,
        ),
      );
    }
  }
  return again;
};

export const platformChargeJobs: JobMap = {
  [PLATFORM_CHARGE_JOBS.read]: readPlatformCharges,
};
