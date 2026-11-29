/**
 * Keeping and reading email signatures (signature.ts, 20261027038000): a person's own, and a team address's or shared
 * mailbox's. Server-only: it cleans HTML with sanitize-html. Each runs in the caller's transaction, as the person:
 * row-level security lets them read and change only their own, and a team one only with the right to manage email.
 */
import { and, eq } from 'drizzle-orm';
import type { Tx } from '@hfos/db/client';
import { emailAddresses, emailSignatures, mailboxConnections } from '@hfos/db/schema';
import { cleanSignatureHtml, signatureTextOfHtml } from './signature-clean';
import {
  cleanSignatureText,
  emailSignatureFilled,
  type EmailSignature,
  type MessageSignature,
  type SignatureRemovedKind,
  type TeamSignature,
} from './signature';

/** A person's signature in a business; null when they have none. */
export async function loadEmailSignature(
  tx: Tx,
  workspaceId: string,
  userId: string,
): Promise<EmailSignature | null> {
  const [row] = await tx
    .select({ text: emailSignatures.text, html: emailSignatures.html, auto: emailSignatures.auto })
    .from(emailSignatures)
    .where(and(eq(emailSignatures.workspaceId, workspaceId), eq(emailSignatures.userId, userId)));
  return row && emailSignatureFilled(row) ? row : null;
}

/** What saving gave back: what's kept now (empty when it was taken off), and what cleaning took out of the HTML. */
export interface SavedEmailSignature extends EmailSignature {
  /** False when both boxes were empty, so they have no signature now. */
  readonly kept: boolean;
  readonly removed: Partial<Record<SignatureRemovedKind, number>>;
  /** Whether anything changed. */
  readonly changed: boolean;
}

/**
 * Keeps a person's signature: the plain text as typed (tidied), the HTML cleaned. Both empty takes it off. Returns
 * what's kept, so the screen shows the cleaned HTML.
 */
export async function saveEmailSignature(
  tx: Tx,
  workspaceId: string,
  userId: string,
  input: { readonly text: string; readonly html: string; readonly auto?: boolean },
): Promise<SavedEmailSignature> {
  const before = await loadEmailSignature(tx, workspaceId, userId);
  const text = cleanSignatureText(input.text);
  const { html, removed } = cleanSignatureHtml(input.html);
  const auto = input.auto ?? before?.auto ?? true;
  if (!text && !html) {
    if (before)
      await tx
        .delete(emailSignatures)
        .where(
          and(eq(emailSignatures.workspaceId, workspaceId), eq(emailSignatures.userId, userId)),
        );
    return { text: '', html: '', auto, kept: false, removed, changed: !!before };
  }
  const changed = !before || before.text !== text || before.html !== html || before.auto !== auto;
  if (changed)
    await tx
      .insert(emailSignatures)
      .values({ workspaceId, userId, text, html, auto })
      .onConflictDoUpdate({
        target: [emailSignatures.workspaceId, emailSignatures.userId],
        set: { text, html, auto },
      });
  return { text, html, auto, kept: true, removed, changed };
}

/** A team address, or a shared mailbox: one of them, by its id. */
export type TeamSignatureOf =
  | { readonly emailAddressId: string; readonly mailboxConnectionId?: undefined }
  | { readonly mailboxConnectionId: string; readonly emailAddressId?: undefined };

/** A team address's or shared mailbox's own signature; null when it has none (or isn't there). */
export async function loadTeamSignature(
  tx: Tx,
  workspaceId: string,
  of: TeamSignatureOf,
): Promise<TeamSignature | null> {
  const [row] = of.emailAddressId
    ? await tx
        .select({ text: emailAddresses.signatureText, html: emailAddresses.signatureHtml })
        .from(emailAddresses)
        .where(
          and(
            eq(emailAddresses.id, of.emailAddressId),
            eq(emailAddresses.workspaceId, workspaceId),
          ),
        )
    : await tx
        .select({ text: mailboxConnections.signatureText, html: mailboxConnections.signatureHtml })
        .from(mailboxConnections)
        .where(
          and(
            eq(mailboxConnections.id, of.mailboxConnectionId!),
            eq(mailboxConnections.workspaceId, workspaceId),
          ),
        );
  return row && emailSignatureFilled(row) ? row : null;
}

/** What saving a team one gave back: what's kept now, and what cleaning took out of the HTML. */
export interface SavedTeamSignature extends TeamSignature {
  readonly kept: boolean;
  readonly removed: Partial<Record<SignatureRemovedKind, number>>;
  readonly changed: boolean;
}

/**
 * Keeps a team address's or shared mailbox's signature: the plain text tidied, the HTML cleaned. Both empty takes it
 * off. The caller has checked it's the team's (a person's own address keeps no signature of its own).
 */
export async function saveTeamSignature(
  tx: Tx,
  workspaceId: string,
  of: TeamSignatureOf,
  input: { readonly text: string; readonly html: string },
): Promise<SavedTeamSignature> {
  const before = await loadTeamSignature(tx, workspaceId, of);
  const text = cleanSignatureText(input.text);
  const { html, removed } = cleanSignatureHtml(input.html);
  const changed = (before?.text ?? '') !== text || (before?.html ?? '') !== html;
  if (changed) {
    const set = { signatureText: text, signatureHtml: html };
    if (of.emailAddressId)
      await tx
        .update(emailAddresses)
        .set(set)
        .where(
          and(
            eq(emailAddresses.id, of.emailAddressId),
            eq(emailAddresses.workspaceId, workspaceId),
          ),
        );
    else
      await tx
        .update(mailboxConnections)
        .set(set)
        .where(
          and(
            eq(mailboxConnections.id, of.mailboxConnectionId!),
            eq(mailboxConnections.workspaceId, workspaceId),
          ),
        );
  }
  return { text, html, kept: !!(text || html), removed, changed };
}

/** Every team address's and shared mailbox's own signature in a business, by the address's or mailbox's id. */
export async function teamSignatures(
  tx: Tx,
  workspaceId: string,
): Promise<ReadonlyMap<string, TeamSignature>> {
  const [addresses, mailboxes] = await Promise.all([
    tx
      .select({
        id: emailAddresses.id,
        text: emailAddresses.signatureText,
        html: emailAddresses.signatureHtml,
      })
      .from(emailAddresses)
      .where(eq(emailAddresses.workspaceId, workspaceId)),
    tx
      .select({
        id: mailboxConnections.id,
        text: mailboxConnections.signatureText,
        html: mailboxConnections.signatureHtml,
      })
      .from(mailboxConnections)
      .where(eq(mailboxConnections.workspaceId, workspaceId)),
  ]);
  return new Map(
    [...addresses, ...mailboxes]
      .filter((r) => emailSignatureFilled(r))
      .map((r) => [r.id, { text: r.text, html: r.html }] as const),
  );
}

/** Where an email goes from, as its signature sees it: one of the team's, or one of the person's own. */
export interface SignatureSender {
  readonly emailAddressId: string | null;
  readonly mailboxConnectionId: string | null;
  /** A team address (nobody's own) or a shared mailbox. */
  readonly team: boolean;
}

/**
 * The signature on an email a person writes, by where it goes from (the owner, 29 Nov 2026: "the individual emails
 * should have one for each person and the team emails should have one used for it"): a team address's or shared
 * mailbox's own, always on; on their own address or mailbox, theirs, as they set it. Null for none.
 */
export async function senderSignature(
  tx: Tx,
  workspaceId: string,
  userId: string,
  from: SignatureSender,
): Promise<EmailSignature | null> {
  if (!from.team) return loadEmailSignature(tx, workspaceId, userId);
  const team = from.emailAddressId
    ? await loadTeamSignature(tx, workspaceId, { emailAddressId: from.emailAddressId })
    : from.mailboxConnectionId
      ? await loadTeamSignature(tx, workspaceId, { mailboxConnectionId: from.mailboxConnectionId })
      : null;
  return team ? { ...team, auto: true } : null;
}

/**
 * What an email keeps of the signature it goes with: the plain text (made from the HTML when that's all they gave),
 * and the HTML (null: the plain text is drawn as HTML).
 */
export function messageSignatureOf(
  s: Pick<EmailSignature, 'text' | 'html'>,
): MessageSignature | null {
  if (!emailSignatureFilled(s)) return null;
  const html = s.html.trim() ? s.html.trim() : null;
  const text = s.text.trim() || (html ? signatureTextOfHtml(html) : '');
  return { text, html };
}

/**
 * The signature as the worker sends it, from what the email kept: its HTML cleaned once more (the column is written by
 * the API alone, but the worker never sends HTML it didn't check), and its plain text.
 */
export function sendableSignature(kept: unknown): MessageSignature | null {
  if (!kept || typeof kept !== 'object') return null;
  const k = kept as { text?: unknown; html?: unknown };
  const html = typeof k.html === 'string' ? cleanSignatureHtml(k.html).html : '';
  const text =
    typeof k.text === 'string' && k.text.trim()
      ? k.text.trim()
      : html
        ? signatureTextOfHtml(html)
        : '';
  if (!text && !html) return null;
  return { text, html: html || null };
}
