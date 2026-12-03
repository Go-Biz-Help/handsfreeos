/**
 * A broadcast's email (Admin → Broadcasts, 20261027039900): its subject, plain text and HTML, the same whether the
 * worker sends it or the admin page previews it. HandsFreeOS's own look, as every email it sends its customers
 * (apps/worker/src/emails/templates.ts): the wordmark, "Hi" and their first name, the message in paragraphs with its
 * links made clickable, the button, and the footer. A news email's footer has the unsubscribe link and the company's
 * postal address (CAN-SPAM); an important notice's says why it came to everyone. Browser-safe.
 */
import {
  BROADCAST_LINK,
  BROADCAST_WORDS,
  broadcastParagraphs,
  HANDSFREEOS_POSTAL_ADDRESS,
  type BroadcastKind,
} from './words';

export interface BroadcastEmailInput {
  readonly kind: BroadcastKind;
  readonly subject: string;
  readonly body: string;
  readonly buttonLabel: string;
  readonly buttonUrl: string;
  /** The person's first name, for "Hi Dana,"; empty for "Hi,". */
  readonly firstName: string;
  /** The unsubscribe page for a news email (`/u/<token>`); null in a preview or a notice. */
  readonly unsubscribeUrl: string | null;
  /** A test sent to the staff member writing it: "[Test]" before the subject, and a line saying so. */
  readonly test?: boolean;
}

export interface BroadcastEmail {
  readonly subject: string;
  readonly text: string;
  readonly html: string;
}

const escapeHtml = (s: string): string =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

const BLUE = '#2d69d8';

/** A paragraph's words, escaped, its links clickable and its line breaks kept. */
function paragraphHtml(text: string): string {
  let out = '';
  let last = 0;
  for (const m of text.matchAll(BROADCAST_LINK)) {
    const at = m.index ?? 0;
    out += escapeHtml(text.slice(last, at));
    const url = m[0];
    out += `<a href="${escapeHtml(url)}" style="color: ${BLUE};">${escapeHtml(url)}</a>`;
    last = at + url.length;
  }
  out += escapeHtml(text.slice(last));
  return `<p style="font-size: 15px; line-height: 1.5; margin: 0 0 14px;">${out.replace(/\n/g, '<br>')}</p>`;
}

export const BROADCAST_FOOTER = {
  news: 'You get these as someone who uses HandsFreeOS.',
  unsubscribe: 'Unsubscribe',
  notice:
    'This is an important notice about your HandsFreeOS account, so it goes to everyone who uses it, whatever their email settings.',
  test: 'This is a test only you were sent. The unsubscribe link works in the real email.',
} as const;

export function broadcastEmail(input: BroadcastEmailInput): BroadcastEmail {
  const subject = `${input.test ? '[Test] ' : ''}${input.subject.trim() || BROADCAST_WORDS.untitled}`;
  const hello = input.firstName.trim() ? `Hi ${input.firstName.trim()},` : 'Hi,';
  const paragraphs = broadcastParagraphs(input.body);
  const button =
    input.buttonLabel.trim() && input.buttonUrl.trim()
      ? { label: input.buttonLabel.trim(), url: input.buttonUrl.trim() }
      : null;
  const footer =
    input.kind === 'news'
      ? [BROADCAST_FOOTER.news, ...HANDSFREEOS_POSTAL_ADDRESS]
      : [BROADCAST_FOOTER.notice, ...HANDSFREEOS_POSTAL_ADDRESS];

  const text = [
    hello,
    '',
    ...paragraphs.flatMap((p) => [p, '']),
    ...(button ? [`${button.label}: ${button.url}`, ''] : []),
    '--',
    ...footer,
    ...(input.kind === 'news' && input.unsubscribeUrl
      ? ['', `${BROADCAST_FOOTER.unsubscribe}: ${input.unsubscribeUrl}`]
      : []),
    ...(input.test ? ['', BROADCAST_FOOTER.test] : []),
  ].join('\n');

  const preheader = paragraphs[0]
    ? `<div style="display: none; max-height: 0; overflow: hidden; opacity: 0;">${escapeHtml(
        paragraphs[0].replace(/\s+/g, ' ').slice(0, 140),
      )}</div>`
    : '';
  const small = (inner: string) =>
    `<p style="font-size: 12px; color: #5b616a; line-height: 1.5; margin: 0 0 6px;">${inner}</p>`;
  const html =
    `<div style="font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; color: #191d25; background: #ffffff; max-width: 560px; padding: 32px 36px;">` +
    preheader +
    `<div style="margin-bottom: 20px; font-size: 14px; font-weight: 600;">HandsFree<span style="color: ${BLUE};">OS</span></div>` +
    paragraphHtml(hello) +
    paragraphs.map(paragraphHtml).join('') +
    (button
      ? `<p style="margin: 24px 0;"><a href="${escapeHtml(button.url)}" style="display: inline-block; background: ${BLUE}; color: #ffffff; text-decoration: none; padding: 12px 18px; border-radius: 8px; font-weight: 600;">${escapeHtml(button.label)}</a></p>`
      : '') +
    `<div style="border-top: 1px solid #e3e6eb; margin-top: 28px; padding-top: 14px;">` +
    small(escapeHtml(footer[0]!)) +
    small(footer.slice(1).map(escapeHtml).join('<br>')) +
    (input.kind === 'news' && input.unsubscribeUrl
      ? small(
          `<a href="${escapeHtml(input.unsubscribeUrl)}" style="color: #5b616a;">${BROADCAST_FOOTER.unsubscribe}</a>`,
        )
      : '') +
    (input.test ? small(escapeHtml(BROADCAST_FOOTER.test)) : '') +
    `</div></div>`;
  return { subject, text, html };
}
