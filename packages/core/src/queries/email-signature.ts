/**
 * A person's own email signature in this business (messaging/signature.ts), for Settings → Email, the Account page,
 * the guided setup and the Assistant. Theirs alone: RLS shows nobody else's.
 */
import { z } from 'zod';
import { requireHuman } from '../kernel/actor';
import { defineQuery } from '../kernel/define';
import { NO_EMAIL_SIGNATURE } from '../messaging/signature';
import { loadEmailSignature } from '../messaging/signature-store';
import { uuid } from '../schemas/common';

export const EmailSignatureGetInput = z.object({ workspaceId: uuid });
export const EmailSignatureGetOutput = z.object({
  text: z.string(),
  html: z.string(),
  auto: z.boolean(),
  /** They have one. */
  saved: z.boolean(),
});

export const emailSignatureGet = defineQuery({
  name: 'email_signature.get',
  description:
    'Your own email signature in this business: its plain text and HTML (empty when you have none), and whether it goes on every email you write.',
  input: EmailSignatureGetInput,
  output: EmailSignatureGetOutput,
  permission: 'inbox.use',
  scope: (i) => ({ kind: 'workspace', workspaceId: i.workspaceId }),
  async handler(ctx, input) {
    const userId = requireHuman(ctx).userId;
    const sig = await loadEmailSignature(ctx.tx, input.workspaceId, userId);
    return { ...(sig ?? NO_EMAIL_SIGNATURE), saved: !!sig };
  },
});
