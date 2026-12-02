'use client';
import {
  deliveryWords,
  emailSender,
  emailStatusLine,
  FAILED_STATUSES,
  MAIL_BODY_WORDS,
  offersReplyAll,
  REPLY_WORDS,
  SEND_LATER_WORDS,
  THREAD_WORDS,
  writtenEmailHtml,
} from '@hfos/core';
import { useMemo } from 'react';
import { CheckCheck, CircleAlert, Clock, Reply, ReplyAll } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { ThreadItem } from '@/lib/api/types';
import { cn } from '@/lib/utils';
import { AttachmentChip } from './attachment-chip';
import { MailBody } from './mail-body';

/** An email's width beside the list, and with the conversation full screen or in its own window. */
const MAIL_NARROW = 'w-[520px] max-w-full max-md:w-full';
const MAIL_WIDE = 'w-[760px] max-w-full max-md:w-full';

/**
 * An email in the conversation: subject, who and from which address, the body (received HTML in a sandboxed
 * frame), attachments, and where an email we sent is. `compact` is the record page's sheet; `wide` is a conversation
 * full screen or in a window of its own, where there's room for an email as it was laid out.
 */
export function MailCard({
  item,
  time,
  customerName,
  compact,
  wide,
  onRetry,
  timeZone,
  onCancelScheduled,
  customer = null,
  onReply,
}: {
  item: ThreadItem;
  time: string;
  /** The customer's full name, for what they sent. */
  customerName: string | null;
  compact?: boolean;
  wide?: boolean;
  onRetry?: (messageId: string) => void;
  /** The business's time zone: an email sent later says when it goes on the business's clock. */
  timeZone?: string;
  /** Cancel send on an email waiting to go. */
  onCancelScheduled?: (messageId: string) => void;
  /** The customer's address, which Reply all leaves out (the reply goes to them). */
  customer?: string | null;
  /** Reply or Reply all on this email (the owner, 2 Dec 2026). */
  onReply?: (item: ThreadItem, all: boolean) => void;
}) {
  const out = item.direction === 'outbound';
  // Send later: it waits, with when it goes and Cancel send, until then.
  const waiting = out && item.scheduledFor ? item.scheduledFor : null;
  const state = out && !waiting ? emailStatusLine(item) : null;
  const failed = out && FAILED_STATUSES.has(item.status);
  // Reply on what reached someone: anything received, and what we sent that isn't waiting or failed.
  const canReply = !!onReply && !compact && !waiting && !failed && item.status !== 'bounced';
  const replyAll = canReply && offersReplyAll(item, customer);
  const bad = !!state?.bad;
  // The AI teammate's email reads "Ava (AI)", with "approved by Chris" when a person's OK sent it.
  const sender = emailSender(item, customerName);
  const fromLine = [
    sender,
    item.fromAddress,
    out && item.via ? `sent through ${item.via === 'microsoft' ? 'Outlook' : 'Gmail'}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const subject = item.subject || THREAD_WORDS.noSubject;
  // An email a person or the AI teammate wrote shows as it was delivered: its words and its signature, in the same
  // HTML the customer got (a customer, 1 Dec 2026: "How do I make sure that it looked right?"). One HandsFreeOS sent
  // by itself (a confirmation, an invoice) wore the business's look, so it stays as its words.
  const written = out && (!!item.sentBy || !!item.teammate);
  const delivered = useMemo(
    () => (written ? writtenEmailHtml(item.body ?? '', item.signature) : null),
    [written, item.body, item.signature],
  );
  return (
    <div
      data-testid={`message-${item.id}`}
      data-kind="email"
      data-direction={item.direction}
      data-status={waiting ? 'scheduled' : item.status}
      className={cn(
        'mt-2 flex flex-col gap-[3px]',
        out ? 'items-end self-end' : 'self-start',
        compact ? 'w-full max-w-[92%]' : 'max-w-[88%] max-md:max-w-[94%]',
      )}
    >
      <article
        className={cn(
          'flex flex-col gap-2 rounded-dialog border bg-card px-4 py-3.5',
          compact ? 'w-full' : wide ? MAIL_WIDE : MAIL_NARROW,
          bad
            ? 'border-danger-soft'
            : waiting
              ? 'border-dashed border-[color-mix(in_oklab,var(--accent)_55%,transparent)]'
              : out
                ? 'border-[color-mix(in_oklab,var(--accent)_35%,var(--border))]'
                : 'border-border',
        )}
      >
        {/* Desktop: subject and from line, time at the right. Phones: the time joins the from line. */}
        <header className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[13px] font-medium [overflow-wrap:anywhere]">{subject}</div>
            {compact ? null : (
              <div className="truncate text-xs text-text-3">
                <span className="max-md:hidden">{fromLine}</span>
                <span className="md:hidden">
                  {sender} · {time}
                </span>
              </div>
            )}
          </div>
          <time
            dateTime={item.occurredAt}
            className={cn('whitespace-nowrap text-xs text-text-3', compact ? '' : 'max-md:hidden')}
          >
            {time}
          </time>
        </header>
        {delivered ? (
          <MailBody
            html={delivered}
            media={item.media}
            title={
              waiting ? MAIL_BODY_WORDS.asItWillGo(subject) : MAIL_BODY_WORDS.asDelivered(subject)
            }
            imagesOn
          />
        ) : item.bodyHtml ? (
          // A received email, or one sent from the person's Gmail or Outlook itself: the HTML it came with.
          <MailBody html={item.bodyHtml} media={item.media} title={`Email from ${sender}`} />
        ) : (
          <div
            className={cn(
              'whitespace-pre-wrap text-[13.5px] leading-[1.5] [overflow-wrap:anywhere]',
              bad ? 'text-text-2' : 'text-text',
            )}
          >
            {item.body}
          </div>
        )}
        {/* The sender's own signature, as it went with this email (20261027038000), when the email isn't drawn
            as it was delivered (which carries it). */}
        {out && !delivered && item.signature?.text ? (
          <div
            data-testid="sent-signature"
            className="whitespace-pre-wrap border-t border-dashed border-border pt-2 text-[12.5px] leading-[1.5] text-text-3 [overflow-wrap:anywhere]"
          >
            {item.signature.text}
          </div>
        ) : null}
        {item.media.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {item.media.map((m) => (
              <AttachmentChip key={m.objectPath} file={m} />
            ))}
          </div>
        ) : null}
        {canReply ? (
          <div
            className="-mb-1 flex flex-wrap gap-1.5 pt-0.5"
            data-testid={`mail-reply-${item.id}`}
          >
            <Button
              variant="secondary"
              size="sm"
              className="h-7 px-2.5 text-xs"
              onClick={() => onReply?.(item, false)}
              data-testid={`reply-${item.id}`}
            >
              <Reply className="h-3.5 w-3.5" strokeWidth={1.75} />
              {REPLY_WORDS.reply}
            </Button>
            {replyAll ? (
              <Button
                variant="secondary"
                size="sm"
                className="h-7 px-2.5 text-xs"
                onClick={() => onReply?.(item, true)}
                data-testid={`reply-all-${item.id}`}
              >
                <ReplyAll className="h-3.5 w-3.5" strokeWidth={1.75} />
                {REPLY_WORDS.replyAll}
              </Button>
            ) : null}
          </div>
        ) : null}
      </article>
      {waiting ? (
        <div className="flex flex-wrap items-center justify-end gap-x-[5px] px-1 text-[11.5px] text-text-3">
          <Clock className="h-3 w-3 text-accent-text" strokeWidth={1.75} />
          <span data-testid={`held-${item.id}`}>
            {SEND_LATER_WORDS.line(item.sentBy, waiting, timeZone ?? 'UTC')}
          </span>
          {onCancelScheduled ? (
            <Button
              variant="ghost"
              className="h-6 px-1.5 text-xs"
              onClick={() => onCancelScheduled(item.id)}
              data-testid={`cancel-held-${item.id}`}
            >
              {SEND_LATER_WORDS.cancel}
            </Button>
          ) : null}
        </div>
      ) : null}
      {out && !compact && !waiting ? (
        <div className="flex items-center gap-[5px] whitespace-nowrap px-1 text-[11.5px] text-text-3 max-md:hidden">
          {bad ? (
            <span className="inline-flex items-center gap-[3px] font-medium text-danger-text">
              <CircleAlert className="h-3.5 w-3.5" strokeWidth={1.75} />
              {state?.text}
            </span>
          ) : item.status === 'delivered' ? (
            <span className="inline-flex items-center gap-[3px] text-success-text">
              <CheckCheck className="h-3.5 w-3.5" strokeWidth={1.75} />
              {state?.text}
            </span>
          ) : (
            <span>{state?.text}</span>
          )}
          {/* A soft failure can go again; a bounce or a complaint can't (the address is stopped). */}
          {failed && onRetry ? (
            <Button
              variant="ghost"
              className="h-6 px-1.5 text-xs"
              onClick={() => onRetry(item.id)}
              data-testid={`retry-${item.id}`}
            >
              {THREAD_WORDS.tryAgain}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** An email on its way: the card at once, replaced by the stored message when it arrives. */
export function PendingMailCard({
  subject,
  from,
  body,
  compact,
  wide,
}: {
  subject: string;
  from: string;
  body: string;
  compact?: boolean;
  wide?: boolean;
}) {
  return (
    <div
      data-testid="pending-email"
      className={cn(
        'mt-2 flex flex-col items-end gap-[3px] self-end',
        compact ? 'w-full max-w-[92%]' : 'max-w-[88%] max-md:max-w-[94%]',
      )}
    >
      <article
        className={cn(
          'flex flex-col gap-2 rounded-dialog border border-[color-mix(in_oklab,var(--accent)_35%,var(--border))] bg-card px-4 py-3.5',
          compact ? 'w-full' : wide ? MAIL_WIDE : MAIL_NARROW,
        )}
      >
        <header className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[13px] font-medium [overflow-wrap:anywhere]">{subject}</div>
            {compact ? null : <div className="truncate text-xs text-text-3">You · {from}</div>}
          </div>
          <span className="whitespace-nowrap text-xs text-text-3">Now</span>
        </header>
        <div className="whitespace-pre-wrap text-[13.5px] leading-[1.5] text-text [overflow-wrap:anywhere]">
          {body}
        </div>
      </article>
      {compact ? null : (
        <div className="px-1 text-[11.5px] text-text-3 max-md:hidden">
          {deliveryWords('sending')}
        </div>
      )}
    </div>
  );
}
