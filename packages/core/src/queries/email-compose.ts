import { and, eq } from 'drizzle-orm';
import { conversations } from '@hfos/db/schema';
import { requirePerson } from '../crm/records';
import { HfosError } from '../errors';
import { defineQuery } from '../kernel/define';
import {
  activeSuppression,
  pickFromAddress,
  replySubject,
  sendableAddresses,
  sendableMailboxes,
  threadHeaders,
  workspaceAddresses,
} from '../messaging/email';
import { loadEmailSignature, teamSignatures } from '../messaging/signature-store';
import { latestConversation } from '../messaging/store';
import { EmailComposeOptionsInput, EmailComposeOptionsOutput } from '../schemas/message';

export const emailComposeOptions = defineQuery({
  name: 'email.compose_options',
  description:
    'What the composer needs to email a customer: their address, whether email to them is stopped, the addresses and mailboxes to send from, and the reply subject.',
  input: EmailComposeOptionsInput,
  output: EmailComposeOptionsOutput,
  permission: 'inbox.use',
  scope: (i) => ({ kind: 'workspace', workspaceId: i.workspaceId }),
  async handler(ctx, input) {
    const workspaceId = input.workspaceId;
    let to: string | null = null;
    let conversationId: string | null = null;
    let usedAddressId: string | null = null;
    // Answering in a named email thread: its privacy decides which addresses may answer (M19).
    let threadPrivateTo: string | null | undefined;
    if (input.conversationId) {
      const [c] = await ctx.tx
        .select()
        .from(conversations)
        .where(
          and(
            eq(conversations.id, input.conversationId),
            eq(conversations.workspaceId, workspaceId),
          ),
        );
      if (!c)
        throw HfosError.notFound(
          'That conversation isn’t there anymore. It may have been deleted. Refresh and try again.',
        );
      if (c.channel === 'email') {
        to = c.counterpart;
        conversationId = c.id;
        usedAddressId = c.emailAddressId;
        threadPrivateTo = c.privateTo;
      } else if (c.personId) {
        to = (await requirePerson(ctx.tx, workspaceId, c.personId)).email?.toLowerCase() ?? null;
      }
    } else {
      to = (await requirePerson(ctx.tx, workspaceId, input.personId!)).email?.toLowerCase() ?? null;
    }
    // A customer's text thread (or page) finds their email thread by address.
    if (to && !conversationId) {
      // The one they last wrote to, since a customer can have a mail thread on more than one of the
      // business's addresses (0089). Composing into the older of the two would answer them on an address
      // they have moved off.
      const c = await latestConversation(ctx.tx, workspaceId, 'email', to);
      if (c) {
        conversationId = c.id;
        usedAddressId = c.emailAddressId;
      }
    }
    const stopped = to ? await activeSuppression(ctx.tx, workspaceId, to) : null;
    const me = ctx.actor.type === 'human' ? ctx.actor.userId : null;
    // Never someone else's own address (M19). In a person's own thread, only its address answers; in a team
    // thread, only the team's; writing fresh, the team's and their own.
    const addresses = sendableAddresses(await workspaceAddresses(ctx.tx, workspaceId), me).filter(
      (a) =>
        threadPrivateTo === undefined ||
        (threadPrivateTo ? a.id === usedAddressId : !a.ownerUserId),
    );
    const mailboxes = await sendableMailboxes(ctx.tx, workspaceId, me);
    const thread = conversationId ? await threadHeaders(ctx.tx, conversationId) : null;
    // Which signature goes with each (messaging/signature.ts): a team one's own, always on; theirs on their own.
    const mine = me ? await loadEmailSignature(ctx.tx, workspaceId, me) : null;
    const teams = await teamSignatures(ctx.tx, workspaceId);
    const signatureOf = (id: string, team: boolean) => {
      const t = team ? teams.get(id) : null;
      return t ? { ...t, auto: true, team: true } : !team && mine ? { ...mine, team: false } : null;
    };
    return {
      to,
      conversationId,
      canEmail: {
        ok: !!to && !stopped,
        reason: !to ? ('no_email' as const) : stopped ? ('suppressed' as const) : null,
      },
      suppressed: stopped
        ? { reason: stopped.reason, since: stopped.createdAt.toISOString() }
        : null,
      addresses: addresses.map(({ id, address, displayName, isDefault, usable, ownerUserId }) => ({
        id,
        address,
        displayName,
        isDefault,
        usable,
        mine: ownerUserId !== null,
        signature: signatureOf(id, ownerUserId === null),
      })),
      fromAddressId: pickFromAddress(addresses, [usedAddressId])?.id ?? null,
      mailboxes: mailboxes.map(({ id, provider, accountEmail, displayName, shared }) => ({
        id,
        provider,
        accountEmail,
        displayName,
        signature: signatureOf(id, shared),
      })),
      replySubject: replySubject(thread?.subject),
      signature: mine,
    };
  },
});
