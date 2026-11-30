/**
 * A person's own email signature in this business (messaging/signature.ts), for Settings → Email, the Account page,
 * the guided setup and the Assistant. Theirs alone: RLS shows nobody else's. Given an address, the one an email from it
 * goes with: a team address's own (the owner, 29 Nov 2026), or theirs; the phone's composer asks it that way.
 */
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { emailAddresses } from '@hfos/db/schema';
import { requireHuman } from '../kernel/actor';
import { defineQuery } from '../kernel/define';
import { NO_EMAIL_SIGNATURE } from '../messaging/signature';
import { loadEmailSignature, senderSignature } from '../messaging/signature-store';
import { uuid } from '../schemas/common';

export const EmailSignatureGetInput = z.object({
  workspaceId: uuid,
  /** The address an email goes from: a team one's own signature comes back instead of theirs. */
  emailAddressId: uuid.optional(),
});
export const EmailSignatureGetOutput = z.object({
  text: z.string(),
  html: z.string(),
  auto: z.boolean(),
  /** They have one (or the team address does). */
  saved: z.boolean(),
  /** It's the team address's own, on every email from it. */
  team: z.boolean().optional(),
});

export const emailSignatureGet = defineQuery({
  name: 'email_signature.get',
  description:
    'Your own email signature in this business: its plain text and HTML (empty when you have none), and whether it goes on every email you write. Given emailAddressId, the signature an email from that address goes with: a team address’s own (team true), or yours.',
  input: EmailSignatureGetInput,
  output: EmailSignatureGetOutput,
  permission: 'inbox.use',
  scope: (i) => ({ kind: 'workspace', workspaceId: i.workspaceId }),
  async handler(ctx, input) {
    const userId = requireHuman(ctx).userId;
    if (input.emailAddressId) {
      const [address] = await ctx.tx
        .select({ ownerUserId: emailAddresses.ownerUserId })
        .from(emailAddresses)
        .where(
          and(
            eq(emailAddresses.id, input.emailAddressId),
            eq(emailAddresses.workspaceId, input.workspaceId),
          ),
        );
      if (address && !address.ownerUserId) {
        const team = await senderSignature(ctx.tx, input.workspaceId, userId, {
          emailAddressId: input.emailAddressId,
          mailboxConnectionId: null,
          team: true,
        });
        return { ...(team ?? NO_EMAIL_SIGNATURE), saved: !!team, team: true };
      }
    }
    const sig = await loadEmailSignature(ctx.tx, input.workspaceId, userId);
    return { ...(sig ?? NO_EMAIL_SIGNATURE), saved: !!sig, team: false };
  },
});
