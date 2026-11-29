/**
 * Keeping and reading a person's email signature (signature.ts, 20261027038000). Server-only: it cleans HTML with
 * sanitize-html. Each runs in the caller's transaction, as the person: row-level security lets them read and change
 * only their own.
 */
import { and, eq } from 'drizzle-orm';
import type { Tx } from '@hfos/db/client';
import { emailSignatures } from '@hfos/db/schema';
import { cleanSignatureHtml, signatureTextOfHtml } from './signature-clean';
import {
  cleanSignatureText,
  emailSignatureFilled,
  type EmailSignature,
  type MessageSignature,
  type SignatureRemovedKind,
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
