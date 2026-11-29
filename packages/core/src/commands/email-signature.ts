/**
 * Email signatures (messaging/signature.ts, 20261027038000).
 *
 * - `email_signature.save`, a person's own: Settings → Email's "Your email signature", the Account page's for someone
 *   who can't open Settings → Email, and the Assistant asked by them. Theirs alone: RLS shows and lets them change
 *   only their own, so it asks for the inbox, not for channels.
 * - `email_team_signature.save`, a team address's or shared mailbox's own, used by whoever writes from it: on the
 *   address in Settings → Email, so it asks for channels, as changing the address does.
 *
 * The history says only that it changed and which boxes are filled, never the words.
 */
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { emailAddresses, mailboxConnections, users } from '@hfos/db/schema';
import { HfosError } from '../errors';
import { requireHuman, userIdOf } from '../kernel/actor';
import { defineCommand } from '../kernel/define';
import {
  EmailSignatureHtml,
  EmailSignatureText,
  SIGNATURE_REMOVED_KINDS,
} from '../messaging/signature';
import { saveEmailSignature, saveTeamSignature } from '../messaging/signature-store';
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

/** How many of each kind of thing cleaning took out of the HTML. */
const Removed = z.object(
  Object.fromEntries(SIGNATURE_REMOVED_KINDS.map((k) => [k, z.number().int().optional()])) as {
    [K in (typeof SIGNATURE_REMOVED_KINDS)[number]]: z.ZodOptional<z.ZodNumber>;
  },
);

export const EmailSignatureOutput = z.object({
  text: z.string(),
  html: z.string(),
  auto: z.boolean(),
  /** False when both are empty: they have no signature now. */
  kept: z.boolean(),
  removed: Removed,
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

export const EmailTeamSignatureSaveInput = z.object({
  workspaceId: uuid,
  /** A team address (one nobody owns), or */
  emailAddressId: uuid.optional(),
  /** a shared mailbox. Exactly one of the two. */
  mailboxConnectionId: uuid.optional(),
  /** The plain text one, as typed; empty for none. */
  text: EmailSignatureText.default(''),
  /** The HTML one, as pasted; empty for none. It's cleaned before it's kept. */
  html: EmailSignatureHtml.default(''),
});

export const EmailTeamSignatureOutput = z.object({
  text: z.string(),
  html: z.string(),
  /** False when both are empty: it has no signature now. */
  kept: z.boolean(),
  removed: Removed,
  changed: z.boolean(),
});

export const emailTeamSignatureSave = defineCommand({
  name: 'email_team_signature.save',
  description:
    'Set the signature on a team address (one nobody owns, like office@) or a shared mailbox: a plain text one, an HTML one, or both (the HTML is cleaned of anything email can’t carry safely). It goes on every email anyone writes from it, in place of their own. Both empty takes it off. A person’s own address goes with their own signature instead.',
  risk: 1,
  input: EmailTeamSignatureSaveInput,
  output: EmailTeamSignatureOutput,
  permission: 'channels.manage',
  scope: (i) => ({ kind: 'workspace', workspaceId: i.workspaceId }),
  emits: ['email_team_signature.changed'],
  async handler(ctx, input) {
    const workspaceId = ctx.scope.workspaceId!;
    if (!input.emailAddressId === !input.mailboxConnectionId)
      throw HfosError.validation(
        [{ path: 'emailAddressId', message: 'Pick one address or one mailbox.' }],
        'Say which address or mailbox the signature is for: one of the two.',
      );
    const me = userIdOf(ctx.actor);
    const ownerName = async (userId: string) =>
      userId === me
        ? null
        : ((
            await ctx.tx.select({ name: users.fullName }).from(users).where(eq(users.id, userId))
          )[0]?.name?.trim() ?? null);
    let label: string;
    if (input.emailAddressId) {
      const [a] = await ctx.tx
        .select({ address: emailAddresses.address, ownerUserId: emailAddresses.ownerUserId })
        .from(emailAddresses)
        .where(
          and(
            eq(emailAddresses.id, input.emailAddressId),
            eq(emailAddresses.workspaceId, workspaceId),
          ),
        );
      if (!a)
        throw HfosError.notFound(
          'That address isn’t there anymore. It may have been removed. Refresh Settings → Email and try again.',
        );
      if (a.ownerUserId) {
        const name = await ownerName(a.ownerUserId);
        throw HfosError.rule(
          'email_signature_own_address',
          409,
          a.ownerUserId === me
            ? `${a.address} is your own address, so emails from it go with your own signature. Set it under Your email signature in Settings → Email.`
            : `${a.address} is ${name ? `${name}’s` : 'someone’s'} own address, so emails from it go with their own signature, which only they set.`,
        );
      }
      label = a.address;
    } else {
      const [m] = await ctx.tx
        .select({
          accountEmail: mailboxConnections.accountEmail,
          shared: mailboxConnections.shared,
          userId: mailboxConnections.userId,
        })
        .from(mailboxConnections)
        .where(
          and(
            eq(mailboxConnections.id, input.mailboxConnectionId!),
            eq(mailboxConnections.workspaceId, workspaceId),
          ),
        );
      if (!m)
        throw HfosError.notFound(
          'That mailbox isn’t connected anymore. Refresh Settings → Email and try again.',
        );
      const mailbox = m.accountEmail ?? 'That mailbox';
      if (!m.shared) {
        const name = m.userId ? await ownerName(m.userId) : null;
        throw HfosError.rule(
          'email_signature_own_mailbox',
          409,
          m.userId === me
            ? `${mailbox} is your own mailbox, so emails through it go with your own signature. Set it under Your email signature in Settings → Email.`
            : `${mailbox} is ${name ? `${name}’s` : 'someone’s'} own mailbox, so emails through it go with their own signature, which only they set.`,
        );
      }
      label = mailbox;
    }
    const of = input.emailAddressId
      ? { emailAddressId: input.emailAddressId }
      : { mailboxConnectionId: input.mailboxConnectionId! };
    const saved = await saveTeamSignature(ctx.tx, workspaceId, of, input);
    if (saved.changed)
      await ctx.emit({
        type: 'email_team_signature.changed',
        entityType: input.emailAddressId ? 'email_address' : 'mailbox_connection',
        entityId: input.emailAddressId ?? input.mailboxConnectionId!,
        payload: { kept: saved.kept },
        after: { address: label, kept: saved.kept, text: !!saved.text, html: !!saved.html },
      });
    return saved;
  },
});
