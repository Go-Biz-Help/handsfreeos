/**
 * Admin → Money (20261027039800): HandsFreeOS's own books, staff only (`platform.money.manage`).
 *
 * - `platform.money`: over a stretch of dates, what came in, what it cost and what's left, by provider, with a bar a
 *   day (or a month); and as things stand now, the plans and add-ons paying and what sits on businesses' balances.
 * - `platform.money_log`: every money event in those dates, newest first, a page at a time.
 * - `platform.provider_balances`: what's left with each provider HandsFreeOS pays ahead, its day's spend, and when it
 *   runs out.
 * - `platform.bills` (20261027040300): what HandsFreeOS pays to run, each service's bill as typed in or read, and how
 *   far Stripe's fees have been read. `platform.money` spreads the same bills over its days and takes them, with
 *   Stripe's fees, out of the profit.
 *
 * None of it is a business's to see, so the database's readers are `security definer` and check the permission
 * themselves (`private.admin_money_*`); the provider balances' own policy does the same. Core sorts the rows into
 * words (money/admin-money.ts).
 */
import { rows, sql } from '@hfos/db/client';
import { findAddon } from '../addons/graph';
import { ADDON_CATALOG } from '../addons/catalog';
import { HfosError } from '../errors';
import { defineQuery } from '../kernel/define';
import type { QueryContext } from '../kernel/types';
import {
  BALANCE_PAGES,
  BALANCE_PROVIDERS,
  BALANCE_READ,
  BALANCE_SPEND_DAYS,
  MONEY_LOG_VIEWS,
  MONEY_PROVIDER_NAMES,
  MONEY_SOURCES,
  MONEY_WORDS,
  PLATFORM_SERVICE_FOR,
  PLATFORM_SERVICE_PAGES,
  PLATFORM_SERVICES,
  balanceRunOut,
  balanceSpendPerDay,
  billMonthly,
  billOn,
  billOnDay,
  isPlatformService,
  moneyBooks,
  moneyDayAfter,
  moneyDays,
  moneyLogTag,
  moneyLogWhat,
  moneyProviderOf,
  moneyToday,
  platformServiceName,
  platformServiceReads,
  type BalanceProvider,
  type BillEvery,
  type MoneyBookLine,
  type MoneyLogKind,
  type MoneySource,
  type PlatformBill,
  type PlatformRead,
  type PlatformReadCover,
} from '../money/admin-money';
import {
  AdminMoneyGetInput,
  AdminMoneyGetOutput,
  AdminMoneyLogInput,
  AdminMoneyLogOutput,
  PlatformBillsInput,
  PlatformBillsOutput,
  ProviderBalancesInput,
  ProviderBalancesOutput,
} from '../schemas/admin-money';

const onPlatform = () => ({ kind: 'platform' as const });
const DAY = 86_400_000;

const addonName = (id: string): string => findAddon(ADDON_CATALOG, id)?.name ?? id;

const isSource = (s: string): s is MoneySource => (MONEY_SOURCES as readonly string[]).includes(s);

type LineRow = {
  day: Date | string;
  source: string;
  item: string;
  model: string | null;
  own: boolean;
  events: string | number;
  in_cents: string | number;
  charged_cents: string | number;
  cost_cents: string | number;
};

/** A date column as YYYY-MM-DD, whichever way the driver handed it over. */
const dayOf = (d: Date | string): string =>
  typeof d === 'string' ? d.slice(0, 10) : d.toISOString().slice(0, 10);

/** The database's lines over a stretch, as core's. */
async function booksLines(
  ctx: QueryContext,
  from: string,
  to: string,
  zone: string,
): Promise<MoneyBookLine[]> {
  const found = await rows<LineRow>(
    ctx.tx,
    sql`select * from private.admin_money_lines(${from}::timestamptz, ${to}::timestamptz, ${zone})`,
  );
  return found
    .filter((r) => isSource(r.source))
    .map((r) => ({
      day: dayOf(r.day),
      source: r.source as MoneySource,
      item: r.item ?? '',
      model: r.model,
      own: r.own,
      events: Number(r.events),
      inCents: Number(r.in_cents),
      chargedCents: Number(r.charged_cents),
      costCents: Number(r.cost_cents),
    }));
}

type BillRow = PlatformBill & {
  readonly id: string;
  readonly note: string;
  readonly byName: string | null;
};

type ReadRow = {
  service: PlatformRead;
  read_from: Date | string | null;
  read_through: Date | string | null;
  problem: string;
  tried_at: Date | string | null;
};

const isoOrNull = (d: Date | string | null): string | null =>
  d === null ? null : new Date(d).toISOString();

/**
 * Everything about the platform bills, as things stand: every bill typed in (oldest first, so a custom service's
 * newest name wins), how far each service's readings reach (as days where the person is), and what each read service
 * said over the last 30 days.
 */
async function platformState(ctx: QueryContext, zone: string, now: number) {
  const [billRows, reads, last30] = await Promise.all([
    rows<{
      id: string;
      service: string;
      name: string;
      amount_cents: string | number;
      every: BillEvery;
      starts_on: Date | string;
      ends_on: Date | string | null;
      note: string;
      by_name: string | null;
    }>(
      ctx.tx,
      sql`select b.id, b.service, b.name, b.amount_cents, b.every, b.starts_on, b.ends_on, b.note,
            nullif(coalesce(nullif(s.display_name, ''), u.full_name, ''), '') as by_name
          from platform.platform_bills b
          left join platform.staff s on s.user_id = b.recorded_by
          left join app.users u on u.id = b.recorded_by
          order by b.starts_on, b.created_at`,
    ),
    rows<ReadRow>(
      ctx.tx,
      sql`select service, read_from, read_through, problem, tried_at from platform.platform_reads`,
    ),
    rows<{ service: string; cents: string | number }>(
      ctx.tx,
      sql`select service, sum(amount_cents) as cents from platform.platform_charges
          where service <> 'stripe' and charged_at >= ${new Date(now - 30 * DAY).toISOString()}::timestamptz
          group by service`,
    ),
  ]);
  const bills: BillRow[] = billRows.map((r) => ({
    id: r.id,
    service: r.service,
    name: r.name,
    amountCents: Number(r.amount_cents),
    every: r.every,
    startsOn: dayOf(r.starts_on),
    endsOn: r.ends_on === null ? null : dayOf(r.ends_on),
    note: r.note,
    byName: r.by_name,
  }));
  const covers: PlatformReadCover[] = reads.map((r) => ({
    service: r.service,
    fromDay: r.read_from === null ? null : moneyToday(new Date(r.read_from).getTime(), zone),
    throughDay:
      r.read_through === null ? null : moneyToday(new Date(r.read_through).getTime(), zone),
  }));
  const today = moneyToday(now, zone);
  const readToday = (service: string) =>
    platformServiceReads(service) &&
    covers.some((c) => c.service === service && c.throughDay !== null && c.throughDay >= today);
  const readLast30 = (service: string) =>
    Number(last30.find((r) => r.service === service)?.cents ?? 0);
  /** What a service comes to a month now: what it read the last 30 days, or its bill in force. */
  const monthly = (service: string) => {
    if (readToday(service)) return readLast30(service);
    const bill = billOn(
      bills.filter((b) => b.service === service),
      today,
    );
    return bill ? billMonthly(bill) : 0;
  };
  const services = [...new Set([...PLATFORM_SERVICES, ...bills.map((b) => b.service)])] as string[];
  return { bills, reads, covers, today, readToday, readLast30, monthly, services };
}

export const platformMoney = defineQuery({
  name: 'platform.money',
  description:
    'Admin → Money: HandsFreeOS’s own books between two moments. Money in (plans, paid add-ons, balance top-ups and texting fees that reached Stripe), refunds, costs (what each provider cost for what was used, texting fees passed on, Stripe’s fees as Stripe says where they’ve been read and 2.9% + 30¢ a charge where not (cardFeesFrom), affiliates’ shares, and platform bills: Vercel, Supabase, Fly.io, Expo and the rest, as typed in or read, spread over the days they cover) and profit, with Stripe’s fees and platform bills taken out; what businesses were charged from their balances against what it cost, and what our own businesses used; each provider’s cost with what it was for; each platform bill; a bar a day (a month past 92 days). Also, as things stand now: paying, trial and behind plans and add-ons with what they bring in a month, platform bills a month, and what’s unused on businesses’ balances.',
  input: AdminMoneyGetInput,
  output: AdminMoneyGetOutput,
  permission: 'platform.money.manage',
  scope: onPlatform,
  async handler(ctx, input) {
    const [lines, now, state] = await Promise.all([
      booksLines(ctx, input.from, input.to, input.zone),
      rows<{ key: string; count: string | number; cents: string | number }>(
        ctx.tx,
        sql`select * from private.admin_money_now()`,
      ),
      platformState(ctx, input.zone, Date.now()),
    ]);
    const books = moneyBooks(lines, moneyDays(input.from, input.to, input.zone), {
      bills: state.bills,
      covers: state.covers,
    });
    const at = (key: string) => {
      const r = now.find((n) => n.key === key);
      return { count: Number(r?.count ?? 0), cents: Number(r?.cents ?? 0) };
    };
    const monthly = (key: string) => {
      const r = at(key);
      return { count: r.count, monthlyCents: r.cents };
    };
    const plans = {
      paying: monthly('plan_paying'),
      trial: monthly('plan_trial'),
      pastDue: monthly('plan_past_due'),
      free: { count: at('plan_free').count },
      stopping: monthly('plan_stopping'),
    };
    const addons = { paying: monthly('addon_paying'), trial: monthly('addon_trial') };
    return {
      from: input.from,
      to: input.to,
      zone: input.zone,
      inCents: books.inCents,
      refundsCents: books.refundsCents,
      costCents: books.costCents,
      profitCents: books.profitCents,
      incoming: books.incoming,
      costs: books.costs,
      usage: books.usage,
      credit: books.credit,
      cardFeesFrom: books.cardFeesFrom,
      platform: [...books.platform],
      providers: books.providers.map((p) => ({
        ...p,
        name: MONEY_PROVIDER_NAMES[p.provider],
        uses: [...p.uses],
      })),
      addons: books.addons.map((a) => ({ ...a, name: addonName(a.addonId) })),
      bucket: books.bucket,
      buckets: [...books.buckets],
      now: {
        plans,
        addons,
        monthlyCents: plans.paying.monthlyCents + addons.paying.monthlyCents,
        billsMonthlyCents: state.services.reduce((sum, s) => sum + state.monthly(s), 0),
        balances: { held: at('balances_held'), owed: at('balances_owed') },
      },
    };
  },
});

/** A page's last row, for the next: when it happened and its id. */
const cursorOf = (at: string, id: string) => `${at}|${id}`;
function parseCursor(cursor: string | undefined): { at: string; id: string } | null {
  if (!cursor) return null;
  const [at, id] = cursor.split('|');
  if (!at || !id || Number.isNaN(new Date(at).getTime()) || !/^[0-9a-f-]{36}$/i.test(id))
    throw HfosError.rule(
      'money_log_cursor',
      400,
      'That page of the money log is out of date. Reload the page and look again.',
    );
  return { at, id };
}

export const platformMoneyLog = defineQuery({
  name: 'platform.money_log',
  description:
    'Admin → Money → Money log: every money event between two moments, newest first, a page at a time (pass nextCursor back as cursor). view payments (plan payments and refunds, add-on months, top-ups and declined ones, texting fees, affiliates’ shares), usage (each use a business was charged for: the AI, texts, calls, numbers, speech, pictures, with its cost to us), credit (free credit put on balances) or everything. Each row says the business, what it was, and the money in, charged and cost.',
  input: AdminMoneyLogInput,
  output: AdminMoneyLogOutput,
  permission: 'platform.money.manage',
  scope: onPlatform,
  async handler(ctx, input) {
    const after = parseCursor(input.cursor);
    const kinds: readonly MoneyLogKind[] = MONEY_LOG_VIEWS[input.view];
    const found = await rows<{
      id: string;
      at: Date | string;
      kind: MoneyLogKind;
      workspace_id: string | null;
      business: string;
      item: string;
      model: string | null;
      detail: string;
      status: string;
      own: boolean;
      in_cents: string | number;
      charged_cents: string | number;
      cost_cents: string | number;
    }>(
      ctx.tx,
      sql`select * from private.admin_money_log(${input.from}::timestamptz, ${input.to}::timestamptz,
            ${sql`array[${sql.join(
              kinds.map((k) => sql`${k}`),
              sql`, `,
            )}]::text[]`},
            ${after?.at ?? null}::timestamptz, ${after?.id ?? null}::uuid, ${input.limit + 1})`,
    );
    const page = found.slice(0, input.limit);
    const last = page[page.length - 1];
    return {
      rows: page.map((r) => {
        const row = {
          kind: r.kind,
          item: r.item ?? '',
          model: r.model,
          detail: r.detail ?? '',
          status: r.status,
        };
        return {
          id: r.id,
          at: new Date(r.at).toISOString(),
          kind: r.kind,
          tag: moneyLogTag(row),
          what: moneyLogWhat(row, addonName),
          workspaceId: r.workspace_id,
          business:
            r.kind === 'stripe_fee' || r.kind === 'platform' ? MONEY_WORDS.ourselves : r.business,
          own: r.own,
          status: r.status,
          inCents: Number(r.in_cents),
          chargedCents: Number(r.charged_cents),
          costCents: Number(r.cost_cents),
        };
      }),
      nextCursor:
        found.length > input.limit && last
          ? cursorOf(new Date(last.at).toISOString(), last.id)
          : null,
    };
  },
});

/** What each provider cost between two moments, as we measured it. */
async function measuredByProvider(
  ctx: QueryContext,
  from: Date,
  to: Date,
): Promise<Map<string, number>> {
  const lines = await booksLines(ctx, from.toISOString(), to.toISOString(), 'UTC');
  const by = new Map<string, number>();
  for (const l of lines) {
    if (l.source !== 'usage' && l.source !== 'fee' && l.source !== 'fee_waived') continue;
    const provider = l.source === 'usage' ? moneyProviderOf(l.item, l.model) : 'twilio';
    by.set(provider, (by.get(provider) ?? 0) + l.costCents);
  }
  return by;
}

export const platformProviderBalances = defineQuery({
  name: 'platform.provider_balances',
  description:
    'Admin → Money → What’s left with each provider: Anthropic, OpenAI, Twilio, Deepgram, fal.ai and Zoom (its Developer Pack credits). Twilio, Deepgram and fal.ai are read every hour; Anthropic, OpenAI and Zoom are typed in by staff, and counted down from there by what we measured since. Each says what’s left, about how much a day goes (last 7 days), the date it runs out at that pace, and the date to top up by (3 days before).',
  input: ProviderBalancesInput,
  output: ProviderBalancesOutput,
  permission: 'platform.money.manage',
  scope: onPlatform,
  async handler(ctx, input) {
    const now = Date.now();
    const weekAgo = new Date(now - BALANCE_SPEND_DAYS * DAY);
    const [readings, latest, week] = await Promise.all([
      rows<{ provider: string; balance_cents: string | number; read_at: Date | string }>(
        ctx.tx,
        sql`select provider, balance_cents, read_at from platform.provider_balances
            where source = 'read' and read_at > ${weekAgo.toISOString()}::timestamptz
            order by read_at`,
      ),
      rows<{
        provider: string;
        balance_cents: string | number;
        source: 'read' | 'typed';
        read_at: Date | string;
        note: string;
        by_name: string | null;
      }>(
        ctx.tx,
        sql`select distinct on (b.provider) b.provider, b.balance_cents, b.source, b.read_at, b.note,
              nullif(coalesce(nullif(s.display_name, ''), u.full_name, ''), '') as by_name
            from platform.provider_balances b
            left join platform.staff s on s.user_id = b.recorded_by
            left join app.users u on u.id = b.recorded_by
            order by b.provider, b.read_at desc, b.created_at desc`,
      ),
      measuredByProvider(ctx, weekAgo, new Date(now)),
    ]);
    const providers = [];
    for (const provider of BALANCE_PROVIDERS) {
      const last = latest.find((l) => l.provider === provider) ?? null;
      const lastAt = last ? new Date(last.read_at).getTime() : null;
      let usedSince: number | null = null;
      if (last?.source === 'typed' && lastAt !== null)
        usedSince =
          (await measuredByProvider(ctx, new Date(lastAt), new Date(now))).get(provider) ?? 0;
      const left = last ? Number(last.balance_cents) - (usedSince ?? 0) : null;
      const fromReadings = balanceSpendPerDay(
        readings
          .filter((r) => r.provider === provider)
          .map((r) => ({ at: new Date(r.read_at).getTime(), cents: Number(r.balance_cents) })),
      );
      const measured = Math.round((week.get(provider) ?? 0) / BALANCE_SPEND_DAYS);
      const perDay = fromReadings ?? measured;
      providers.push({
        provider,
        name: MONEY_PROVIDER_NAMES[provider as BalanceProvider],
        readsHourly: BALANCE_READ.has(provider),
        billingUrl: BALANCE_PAGES[provider],
        latest: last
          ? {
              cents: Number(last.balance_cents),
              source: last.source,
              at: new Date(last.read_at).toISOString(),
              byName: last.source === 'typed' ? last.by_name : null,
              note: last.note,
            }
          : null,
        usedSinceCents: usedSince,
        leftCents: left,
        perDayCents: perDay,
        perDayFromReadings: fromReadings !== null,
        runOut: balanceRunOut(left, perDay, now, input.zone),
      });
    }
    return { providers };
  },
});

export const platformBills = defineQuery({
  name: 'platform.bills',
  description:
    'Admin → Money → Platform bills: what HandsFreeOS pays to run. Each service (Vercel, Supabase, Fly.io, Expo, Postmark, GitHub, Apple Developer, Google Play, Cloudflare, LiveKit, Google Cloud, Opinly, Coverr, and any other typed in) with its bill as typed (amount, a month, a year or one time, since when, by whom), whether it’s read from its own billing (Vercel) and how that went, what it came to over the last 30 days, and a month now. Also how far Stripe’s fees have been read from Stripe, and the month’s total.',
  input: PlatformBillsInput,
  output: PlatformBillsOutput,
  permission: 'platform.money.manage',
  scope: onPlatform,
  async handler(ctx, input) {
    const now = Date.now();
    const state = await platformState(ctx, input.zone, now);
    const readState = (service: PlatformRead) => {
      const r = state.reads.find((x) => x.service === service);
      return r
        ? { through: isoOrNull(r.read_through), problem: r.problem, triedAt: isoOrNull(r.tried_at) }
        : null;
    };
    const last30Days = Array.from({ length: 30 }, (_, i) => moneyDayAfter(state.today, -i));
    const services = state.services.map((service) => {
      const mine = state.bills.filter((b) => b.service === service);
      const inForce = billOn(mine, state.today);
      const bill = inForce ?? mine[mine.length - 1] ?? null;
      const named = isPlatformService(service);
      const reads = platformServiceReads(service);
      const typed30 = last30Days.reduce(
        (sum, d) => sum + mine.reduce((s, b) => s + billOnDay(b, d), 0),
        0,
      );
      return {
        service,
        name: platformServiceName(service, bill?.name),
        for: named ? PLATFORM_SERVICE_FOR[service] : '',
        billingUrl: named ? PLATFORM_SERVICE_PAGES[service] : null,
        custom: !named,
        reads,
        read: reads ? readState(service as PlatformRead) : null,
        bill: bill
          ? {
              id: bill.id,
              amountCents: bill.amountCents,
              every: bill.every,
              startsOn: bill.startsOn,
              endsOn: bill.endsOn,
              note: bill.note,
              byName: bill.byName,
              state:
                bill.every === 'once'
                  ? ('once' as const)
                  : bill.startsOn > state.today
                    ? ('starts' as const)
                    : bill.endsOn !== null && bill.endsOn < state.today
                      ? ('stopped' as const)
                      : ('on' as const),
            }
          : null,
        last30Cents: state.readToday(service) ? state.readLast30(service) : Math.round(typed30),
        monthlyCents: state.monthly(service),
      };
    });
    return {
      services,
      stripe: readState('stripe'),
      monthlyCents: services.reduce((sum, s) => sum + s.monthlyCents, 0),
    };
  },
});

export const adminMoneyQueries = [
  platformMoney,
  platformMoneyLog,
  platformProviderBalances,
  platformBills,
];
