/**
 * Admin → Money: what staff type in about HandsFreeOS's own costs.
 *
 * - **What's left with a provider** (20261027039800). Anthropic, OpenAI and Zoom don't let anyone ask for the balance, so
 *   staff type in what their billing page says after a top-up, and Admin → Money counts down from it by what we
 *   measure. Twilio, Deepgram and fal.ai are read by the worker every hour; typing one in still works, and counts until
 *   the next reading. Kept as it was typed, never changed: the newest is the one that counts.
 * - **Platform bills** (20261027040300): what HandsFreeOS pays to run, a month, a year or once, from a day. A new
 *   amount counts from the day picked: the bill before it ends the day before, and any that started on or after it is
 *   replaced. Stopping one ends it on the last day paid for. What a bill cost before stays as it was.
 */
import { rows, sql } from '@hfos/db/client';
import { HfosError } from '../errors';
import { requireHuman } from '../kernel/actor';
import { defineCommand } from '../kernel/define';
import {
  MONEY_PROVIDER_NAMES,
  customServiceKey,
  isPlatformService,
  moneyDayAfter,
  platformServiceName,
} from '../money/admin-money';
import {
  PlatformBillSetInput,
  PlatformBillSetOutput,
  PlatformBillStopInput,
  PlatformBillStopOutput,
  ProviderBalanceSetInput,
  ProviderBalanceSetOutput,
} from '../schemas/admin-money';

export const providerBalanceSet = defineCommand({
  name: 'platform.provider_balance.set',
  description:
    'Admin → Money → Set the balance: type in what HandsFreeOS has left with a provider it pays ahead (Anthropic, OpenAI, Twilio, Deepgram, fal.ai, or Zoom’s Developer Pack credits), as their billing page says now. The page counts down from it by what we measure, until a newer one is typed or read. It changes nothing at the provider.',
  risk: 1,
  input: ProviderBalanceSetInput,
  output: ProviderBalanceSetOutput,
  permission: 'platform.money.manage',
  scope: () => ({ kind: 'platform' as const }),
  emits: ['platform.provider_balance_set'],
  async handler(ctx, input) {
    const me = requireHuman(ctx).userId;
    const [row] = await rows<{ id: string; read_at: Date | string }>(
      ctx.tx,
      sql`insert into platform.provider_balances (provider, balance_cents, source, note, recorded_by)
          values (${input.provider}, ${input.balanceCents}, 'typed', ${input.note}, ${me})
          returning id, read_at`,
    );
    if (!row) throw HfosError.forbidden();
    const at = new Date(row.read_at).toISOString();
    await ctx.emit({
      type: 'platform.provider_balance_set',
      entityType: 'provider_balance',
      entityId: row.id,
      organizationId: null,
      workspaceId: null,
      payload: {
        provider: input.provider,
        name: MONEY_PROVIDER_NAMES[input.provider],
        balanceCents: input.balanceCents,
      },
      after: { provider: input.provider, balanceCents: input.balanceCents, note: input.note },
    });
    return { id: row.id, provider: input.provider, balanceCents: input.balanceCents, at };
  },
});

/** A custom service's name, from its newest bill. */
async function typedName(tx: Parameters<typeof rows>[0], service: string): Promise<string> {
  const [row] = await rows<{ name: string }>(
    tx,
    sql`select name from platform.platform_bills where service = ${service}
        order by starts_on desc, created_at desc limit 1`,
  );
  return row?.name ?? '';
}

export const platformBillSet = defineCommand({
  name: 'platform.bill.set',
  description:
    'Admin → Money → Platform bills → Set the bill: what HandsFreeOS pays a service to run (Vercel, Supabase, Fly.io, Expo, Postmark, GitHub, Apple Developer, Google Play, Cloudflare, LiveKit’s plan, Google Cloud for maps, Opinly, Coverr, or any other, named), a month, a year or one time, counted in the costs from startsOn. The bill before it ends the day before; one that started on or after startsOn is replaced. Leave service out and give name for a new one. It changes nothing at the service.',
  risk: 1,
  input: PlatformBillSetInput,
  output: PlatformBillSetOutput,
  permission: 'platform.money.manage',
  scope: () => ({ kind: 'platform' as const }),
  emits: ['platform.bill_set'],
  async handler(ctx, input) {
    const me = requireHuman(ctx).userId;
    const service = input.service ?? customServiceKey(input.name);
    if (!service)
      throw HfosError.rule(
        'bill_name',
        422,
        'Type what the bill is for with at least one letter or number, like Google Workspace.',
      );
    const name = isPlatformService(service)
      ? ''
      : input.name || (await typedName(ctx.tx, service)) || platformServiceName(service, '');
    // What it replaces: a bill that starts on or after this one's day, and the end of the one before.
    await ctx.tx.execute(
      sql`delete from platform.platform_bills where service = ${service} and starts_on >= ${input.startsOn}::date`,
    );
    await ctx.tx.execute(
      sql`update platform.platform_bills
          set ends_on = ${moneyDayAfter(input.startsOn, -1)}::date, updated_at = now()
          where service = ${service} and starts_on < ${input.startsOn}::date
            and (ends_on is null or ends_on >= ${input.startsOn}::date)`,
    );
    const [row] = await rows<{ id: string }>(
      ctx.tx,
      sql`insert into platform.platform_bills (service, name, amount_cents, every, starts_on, note, recorded_by)
          values (${service}, ${name}, ${input.amountCents}, ${input.every}, ${input.startsOn}::date, ${input.note}, ${me})
          returning id`,
    );
    if (!row) throw HfosError.forbidden();
    const shown = platformServiceName(service, name);
    await ctx.emit({
      type: 'platform.bill_set',
      entityType: 'platform_bill',
      entityId: row.id,
      organizationId: null,
      workspaceId: null,
      payload: { service, name: shown, amountCents: input.amountCents, every: input.every },
      after: {
        service,
        amountCents: input.amountCents,
        every: input.every,
        startsOn: input.startsOn,
        note: input.note,
      },
    });
    return {
      id: row.id,
      service,
      name: shown,
      amountCents: input.amountCents,
      every: input.every,
      startsOn: input.startsOn,
    };
  },
});

export const platformBillStop = defineCommand({
  name: 'platform.bill.stop',
  description:
    'Admin → Money → Platform bills → Stop: stop counting a platform bill HandsFreeOS no longer pays, after endsOn (the last day paid for). What it cost before stays in the books. It changes nothing at the service.',
  risk: 1,
  input: PlatformBillStopInput,
  output: PlatformBillStopOutput,
  permission: 'platform.money.manage',
  scope: () => ({ kind: 'platform' as const }),
  emits: ['platform.bill_stopped'],
  async handler(ctx, input) {
    const name = platformServiceName(input.service, await typedName(ctx.tx, input.service));
    const ended = await rows<{ id: string }>(
      ctx.tx,
      sql`update platform.platform_bills set ends_on = ${input.endsOn}::date, updated_at = now()
          where service = ${input.service} and starts_on <= ${input.endsOn}::date and every <> 'once'
            and (ends_on is null or ends_on > ${input.endsOn}::date)
          returning id`,
    );
    const dropped = await rows<{ id: string }>(
      ctx.tx,
      sql`delete from platform.platform_bills where service = ${input.service} and starts_on > ${input.endsOn}::date
          returning id`,
    );
    const first = ended[0] ?? dropped[0];
    if (!first)
      throw HfosError.rule(
        'bill_not_running',
        409,
        `${name} isn’t being counted after that day, so there’s nothing to stop. Pick a later day, or set its bill first.`,
      );
    await ctx.emit({
      type: 'platform.bill_stopped',
      entityType: 'platform_bill',
      entityId: first.id,
      organizationId: null,
      workspaceId: null,
      payload: { service: input.service, name, endsOn: input.endsOn },
      after: { service: input.service, endsOn: input.endsOn },
    });
    return { service: input.service, name, endsOn: input.endsOn };
  },
});

export const adminMoneyCommands = [providerBalanceSet, platformBillSet, platformBillStop];
