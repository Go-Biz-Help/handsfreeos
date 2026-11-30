/**
 * Where calls ring for you (call_rings.set, 30 Nov 2026), as its box on Settings → Account and at the top of Settings →
 * Texting & calls shows it: whose it is, their pick for this business and their cell. Your own; for the founder working
 * in a customer's business as its owner, that business owner's, which they change for them (messaging/calls-person.ts).
 */
import { requireHuman } from '../kernel/actor';
import { defineQuery } from '../kernel/define';
import { callsPersonOf } from '../messaging/calls-person';
import { CallRingsGetInput, CallRingsGetOutput } from '../schemas/user-phone';

export const callRingsGet = defineQuery({
  name: 'call_rings.get',
  description:
    'Where customer calls to this business ring for you: HandsFreeOS on a computer, the HandsFreeOS app on your phones, your own cell, or any mix, and your cell with whether it’s confirmed. The founder working in a customer’s business sees its owner’s.',
  input: CallRingsGetInput,
  output: CallRingsGetOutput,
  permission: 'inbox.use',
  scope: (i) => ({ kind: 'workspace', workspaceId: i.workspaceId }),
  async handler(ctx, input) {
    const me = requireHuman(ctx).userId;
    const p = await callsPersonOf(ctx.tx, input.workspaceId, me);
    return {
      person: { userId: p.userId, name: p.name, yours: p.yours },
      rings: { computer: p.rings.computer, app: p.rings.app, cell: p.rings.cell },
      picked: p.picked,
      cell: p.cell,
    };
  },
});
