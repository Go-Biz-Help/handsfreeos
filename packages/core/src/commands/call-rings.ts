/**
 * Where calls ring for you (30 Nov 2026, the owner: "it should be able to ring cells and the app. the user chooses
 * which they want."): each person picks, for each business they're in, whether a customer's call rings HandsFreeOS
 * on a computer, the HandsFreeOS app on their phones, their own confirmed cell, or any mix. Kept in their own settings (`settings.calls`, inbox/call-rings.ts);
 * the worker reads it when a call comes in. Nobody picks for someone else, so there's no way to name another person.
 */
import { eq } from 'drizzle-orm';
import { userPhones, users } from '@hfos/db/schema';
import { HfosError } from '../errors';
import { requireHuman } from '../kernel/actor';
import { defineCommand } from '../kernel/define';
import { CALL_RINGS_WORDS, callRingsOf, withCallRings } from '../inbox/call-rings';
import { CallRingsSetInput, CallRingsSetOutput } from '../schemas/user-phone';

export const callRingsSet = defineCommand({
  name: 'call_rings.set',
  description:
    'Choose where customer calls to this business ring for you: HandsFreeOS on a computer (`computer`), the HandsFreeOS app on your phones (`app`, rings like a normal call on app 1.0.1 and later), your own confirmed cell (`cell`), or any mix. Just yours; each person picks their own. Leave one out to keep it. Your cell must be confirmed first (My cell phone).',
  risk: 1,
  input: CallRingsSetInput,
  output: CallRingsSetOutput,
  permission: 'inbox.use',
  scope: (i) => ({ kind: 'workspace', workspaceId: i.workspaceId }),
  emits: ['call_rings.changed'],
  async handler(ctx, input) {
    const me = requireHuman(ctx).userId;
    const workspaceId = ctx.scope.workspaceId!;
    // Locked until this saves: settings are written back whole (as user.update_profile does).
    const [current] = await ctx.tx.select().from(users).where(eq(users.id, me)).for('update');
    if (!current)
      throw HfosError.notFound(
        'We couldn’t find your account. Sign out, sign in again and try once more.',
      );
    const before = callRingsOf(current.settings, workspaceId);
    const next = {
      computer: input.computer ?? before.computer,
      app: input.app ?? before.app,
      cell: input.cell ?? before.cell,
    };
    if (input.cell === true) {
      const mine = await ctx.tx
        .select({ e164: userPhones.e164, verifiedAt: userPhones.verifiedAt })
        .from(userPhones)
        .where(eq(userPhones.userId, me));
      if (!mine.some((p) => p.verifiedAt))
        throw HfosError.rule(
          'cell_not_confirmed',
          409,
          CALL_RINGS_WORDS.notConfirmed(mine[0]?.e164 ?? null),
        );
    }
    const unchanged =
      next.computer === before.computer &&
      next.app === before.app &&
      next.cell === before.cell &&
      // A pick that was only the defaults is kept, so the team list can say they chose.
      (current.settings as { calls?: Record<string, unknown> }).calls?.[workspaceId] !== undefined;
    if (unchanged) return { rings: next, changed: false };
    await ctx.tx
      .update(users)
      .set({
        settings: {
          ...current.settings,
          calls: withCallRings(current.settings, workspaceId, next),
        },
      })
      .where(eq(users.id, me));
    await ctx.emit({
      type: 'call_rings.changed',
      entityType: 'user',
      entityId: me,
      payload: { computer: next.computer, app: next.app, cell: next.cell },
      before: { computer: before.computer, app: before.app, cell: before.cell },
      after: { computer: next.computer, app: next.app, cell: next.cell },
    });
    return { rings: next, changed: true };
  },
});
