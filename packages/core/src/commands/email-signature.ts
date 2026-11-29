/**
 * A person's email signature (messaging/signature.ts, 20261027038000): Settings → Email's "Your email signature", the
 * Account page's for someone who can't open Settings → Email, and the Assistant asked by them. Theirs alone: RLS
 * shows and lets them change only their own, so it asks for the inbox, not for channels.
 *
 * The history says only that it changed and which boxes are filled, never the words.
 */
import { z } from 'zod';
import { requireHuman } from '../kernel/actor';
import { defineCommand } from '../kernel/define';
import {
  EmailSignatureHtml,
  EmailSignatureText,
  SIGNATURE_REMOVED_KINDS,
} from '../messaging/signature';
import { saveEmailSignature } from '../messaging/signature-store';
import { uuid } from '../schemas/common';

export const EmailSignatureSaveInput = z.object({
  workspaceId: uuid,
  /** The plain text one, as typed; empty for none. */
  text: EmailSignatureText.default(''),
  /** The HTML one, as pasted; empty for none. It's cleaned before it's kept. */
  html: EmailSignatureHtml.default(''),
  /** On every email they write; left out keeps what it was (on for a first one). */
  auto: z.boolean().optional(),
});

export const EmailSignatureOutput = z.object({
  text: z.string(),
  html: z.string(),
  auto: z.boolean(),
  /** False when both are empty: they have no signature now. */
  kept: z.boolean(),
  /** How many of each kind of thing cleaning took out of the HTML. */
  removed: z.object(
    Object.fromEntries(SIGNATURE_REMOVED_KINDS.map((k) => [k, z.number().int().optional()])) as {
      [K in (typeof SIGNATURE_REMOVED_KINDS)[number]]: z.ZodOptional<z.ZodNumber>;
    },
  ),
  changed: z.boolean(),
});

export const emailSignatureSave = defineCommand({
  name: 'email_signature.save',
  description:
    'Set your own email signature in this business: a plain text one, an HTML one, or both (the HTML is cleaned of anything email can’t carry safely), and whether it goes on every email you write. Both empty takes it off. It goes on emails you write, never on automatic ones or the AI teammate’s.',
  risk: 1,
  input: EmailSignatureSaveInput,
  output: EmailSignatureOutput,
  permission: 'inbox.use',
  scope: (i) => ({ kind: 'workspace', workspaceId: i.workspaceId }),
  emits: ['email_signature.changed'],
  async handler(ctx, input) {
    const userId = requireHuman(ctx).userId;
    const saved = await saveEmailSignature(ctx.tx, ctx.scope.workspaceId!, userId, input);
    if (saved.changed)
      await ctx.emit({
        type: 'email_signature.changed',
        entityType: 'user',
        entityId: userId,
        payload: { kept: saved.kept },
        after: {
          kept: saved.kept,
          text: !!saved.text,
          html: !!saved.html,
          auto: saved.auto,
        },
      });
    return saved;
  },
});
