'use client';
/**
 * A ticket that's a business's ask for Twilio to check its IRS letter by hand (core's `registration-appeal.ts`): its
 * texting brand was turned down over its legal name or EIN, and the name and EIN match its letter, so the EIN is too
 * new for the carriers' databases. Twilio has no API for this and opens no ticket from an email, so staff file it in
 * Twilio's Help Center: **Open Twilio Help**, copy the words below into a ticket on the business's subaccount, attach
 * the letter, then press **Sent to Twilio**. When Twilio answers no, **Twilio said no** tells the business why. When it
 * says yes, the worker sees the brand approved on its next check and closes the appeal by itself. The commands check
 * support.reply themselves. The phone's Support desk shows the same (`apps/mobile/src/components/admin/appeal-card.tsx`),
 * with the words from core's `APPEAL_DESK_WORDS`.
 */
import {
  APPEAL_DESK_WORDS as W,
  appealFeeSettled,
  twilioTicketLink,
  type IrsLetterReading,
} from '@hfos/core';
import { Check, Copy, ExternalLink, Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Button, buttonClassName } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { apiBrowser, errorMessage, unwrap } from '@/lib/api/client';
import { irsLetterLink } from '@/lib/api/worker';

export interface RegistrationAppealView {
  readonly appealId: string;
  readonly status: 'waiting' | 'sent' | 'approved' | 'turned_down' | 'withdrawn';
  readonly automatic: boolean;
  readonly requestedAt: string;
  readonly sentAt: string | null;
  readonly decidedAt: string | null;
  readonly note: string | null;
  readonly workspaceId: string;
  readonly businessName: string;
  readonly legalName: string;
  readonly ein: string | null;
  readonly brandSid: string | null;
  readonly accountSid: string | null;
  readonly rejectionReason: string | null;
  readonly letterId: string;
  readonly letterName: string;
  readonly reading: IrsLetterReading;
  readonly feeStatus: string | null;
  readonly forTwilio: string;
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  if (children === '' || children === null) return null;
  return (
    <div className="border-b border-border py-2 last:border-0">
      <dt className="text-xs text-text-3">{label}</dt>
      <dd className="mt-0.5 whitespace-pre-line break-words text-[13px]">{children}</dd>
    </div>
  );
}

export function RegistrationAppealPanel({ appeal }: { appeal: RegistrationAppealView }) {
  const router = useRouter();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<'sent' | 'no' | 'letter' | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const r = appeal.reading;
  const paid = appealFeeSettled(appeal.feeStatus);

  async function openLetter() {
    setBusy('letter');
    try {
      const { url } = await irsLetterLink({
        workspaceId: appeal.workspaceId,
        letterId: appeal.letterId,
        appealId: appeal.appealId,
      });
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(appeal.forTwilio);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error(W.copyFailed);
    }
  }

  async function decide(what: 'sent' | 'no') {
    if (what === 'no' && !note.trim()) {
      setError(W.needsAnswer);
      return;
    }
    setBusy(what);
    setError(null);
    try {
      unwrap(
        await (apiBrowser().POST as (p: string, o: { body: unknown }) => Promise<never>)(
          what === 'sent'
            ? '/v1/commands/registration.appeal.mark_sent'
            : '/v1/commands/registration.appeal.turn_down',
          { body: { appealId: appeal.appealId, ...(note.trim() ? { note: note.trim() } : {}) } },
        ),
      );
      setNote('');
      router.refresh();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <section
      className="mt-5 rounded-card border border-border bg-card p-4"
      data-testid="registration-appeal-panel"
    >
      <h2 className="text-[15px] font-semibold">{W.title}</h2>
      <p className="mt-0.5 text-[13px] text-text-3">
        {W.about(appeal.businessName, appeal.automatic)}
      </p>
      <p
        className="mt-3 rounded-menu bg-card-2 px-3 py-2 text-[13px]"
        data-testid="registration-appeal-status"
      >
        {W.status[appeal.status]}
        {appeal.note ? ` ${W.note(appeal.note)}` : ''}
      </p>

      {appeal.status === 'waiting' ? (
        <>
          <ol className="mt-4 list-decimal space-y-1 pl-5 text-[13px] text-text-2">
            {W.steps(appeal.accountSid).map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <a
            href={twilioTicketLink(appeal.legalName, appeal.forTwilio)}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonClassName({ size: 'sm', variant: 'secondary', className: 'mt-2' })}
            data-testid="appeal-open-twilio"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            {W.openTwilio}
          </a>
        </>
      ) : null}

      <h3 className="mt-4 text-[13.5px] font-semibold">{W.letterHeading}</h3>
      <dl className="mt-1">
        <Row label={W.rows.letter}>{W.letterWords(r.kind, r.issuedOn)}</Row>
        <Row label={W.rows.nameOnIt}>{r.legalName ?? W.notFound}</Row>
        <Row label={W.rows.einOnIt}>{r.ein ?? W.notFound}</Row>
        <Row label={W.rows.nameSent}>{appeal.legalName}</Row>
        <Row label={W.rows.einSent}>{appeal.ein ?? ''}</Row>
        <Row label={W.rows.brand}>{appeal.brandSid ?? ''}</Row>
        <Row label={W.rows.subaccount}>{appeal.accountSid ?? ''}</Row>
        <Row label={W.rows.reason}>{appeal.rejectionReason ?? ''}</Row>
        <Row label={W.rows.fee}>
          {appeal.feeStatus ? (W.fee[appeal.feeStatus] ?? appeal.feeStatus) : W.noFee}
        </Row>
      </dl>
      <Button
        size="sm"
        variant="secondary"
        className="mt-2"
        onClick={() => void openLetter()}
        disabled={busy === 'letter'}
        data-testid="appeal-open-letter"
      >
        {busy === 'letter' ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : (
          <ExternalLink className="h-3.5 w-3.5" />
        )}
        {W.openLetter(appeal.letterName)}
      </Button>

      <div className="mt-4 flex items-center justify-between gap-2">
        <h3 className="text-[13.5px] font-semibold">{W.forTwilio}</h3>
        <Button size="sm" variant="ghost" onClick={() => void copy()} data-testid="appeal-copy">
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? W.copied : W.copy}
        </Button>
      </div>
      <pre className="mt-1 whitespace-pre-wrap break-words rounded-menu bg-card-2 p-3 text-[12.5px]">
        {appeal.forTwilio}
      </pre>

      {appeal.status === 'waiting' || appeal.status === 'sent' ? (
        <div className="mt-4">
          <Textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={3}
            placeholder={W.notePlaceholder(appeal.status)}
            data-testid="appeal-note"
          />
          {error ? <p className="mt-1.5 text-[13px] text-danger-text">{error}</p> : null}
          <div className="mt-2 flex flex-wrap gap-2">
            {appeal.status === 'waiting' ? (
              <Button
                onClick={() => void decide('sent')}
                loading={busy === 'sent'}
                disabled={!paid || busy !== null}
                data-testid="appeal-mark-sent"
              >
                {W.markSent}
              </Button>
            ) : null}
            <Button
              variant="secondary"
              onClick={() => void decide('no')}
              loading={busy === 'no'}
              disabled={busy !== null}
              data-testid="appeal-turn-down"
            >
              {W.turnDown}
            </Button>
          </div>
          {!paid ? <p className="mt-1.5 text-[12.5px] text-text-3">{W.waitsForFee}</p> : null}
        </div>
      ) : null}
    </section>
  );
}
