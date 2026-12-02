/**
 * Admin → Money (20261027039800): typing in what's left with a provider HandsFreeOS pays ahead.
 *
 * Anthropic and OpenAI don't let anyone ask for the balance, so staff type in what their billing page says after a
 * top-up, and Admin → Money counts down from it by what we measure. Twilio, Deepgram and fal.ai are read by the worker
 * every hour; typing one in still works, and counts until the next reading. Kept as it was typed, never changed: the
 * newest is the one that counts.
 */
import { rows, sql } from '@hfos/db/client';
import { HfosError } from '../errors';
import { requireHuman } from '../kernel/actor';
import { defineCommand } from '../kernel/define';
import { MONEY_PROVIDER_NAMES } from '../money/admin-money';
import { ProviderBalanceSetInput, ProviderBalanceSetOutput } from '../schemas/admin-money';

export const providerBalanceSet = defineCommand({
  name: 'platform.provider_balance.set',
  description:
    'Admin → Money → Set the balance: type in what HandsFreeOS has left with a provider it pays ahead (Anthropic, OpenAI, Twilio, Deepgram or fal.ai), as their billing page says now. The page counts down from it by what we measure, until a newer one is typed or read. It changes nothing at the provider.',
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

export const adminMoneyCommands = [providerBalanceSet];
