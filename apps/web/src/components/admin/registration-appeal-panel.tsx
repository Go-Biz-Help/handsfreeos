'use client';
/**
 * A ticket that's a business's ask for Twilio to check its IRS letter by hand (core's `registration-appeal.ts`): its
 * texting brand was turned down over its legal name or EIN, and the name and EIN match its letter, so the EIN is too
 * new for the carriers' databases. Twilio has no API for this, so staff file it with Twilio Support: open the letter,
 * copy the words below into a ticket on the business's subaccount, attach the letter, then press **Sent to Twilio**.
 * When Twilio answers no, **Twilio said no** tells the business why. When it says yes, the worker sees the brand
 * approved on its next check and closes the appeal by itself. The commands check support.reply themselves.
 */
import { dayWords, IRS_LETTER_KIND_WORDS, type IrsLetterReading } from '@hfos/core';
import { Check, Copy, ExternalLink, Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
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

const STATUS_WORDS: Record<RegistrationAppealView['status'], string> = {
  waiting: 'Waiting to go to Twilio.',
  sent: 'Sent to Twilio. The brand is checked every three hours, and it goes on by itself once approved.',
  approved: 'Twilio approved the brand. The registration went on by itself.',
  turned_down: 'Twilio said no. The business was told why.',
  withdrawn:
    'The business fixed its details and sent it again instead, so there’s nothing to file.',
};

const FEE_WORDS: Record<string, string> = {
  pending: 'Not paid yet. File it once it’s paid.',
  paid: 'Paid.',
  waived: 'Waived (HandsFreeOS’s own business).',
  failed: 'The card was declined. Wait for the business to pay.',
  cancelled: 'Cancelled.',
};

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
  const paid =
    appeal.feeStatus === null || appeal.feeStatus === 'paid' || appeal.feeStatus === 'waived';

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
      toast.error('Couldn’t copy. Select the words and copy them yourself.');
    }
  }

  async function decide(what: 'sent' | 'no') {
    if (what === 'no' && !note.trim()) {
      setError('Say what Twilio answered: it goes to the business on this ticket.');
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
      <h2 className="text-[15px] font-semibold">Ask Twilio to check an IRS letter by hand</h2>
      <p className="mt-0.5 text-[13px] text-text-3">
        {appeal.businessName} · brand turned down over its EIN
        {appeal.automatic ? ' · opened on its own' : ''}
      </p>
      <p
        className="mt-3 rounded-menu bg-card-2 px-3 py-2 text-[13px]"
        data-testid="registration-appeal-status"
      >
        {STATUS_WORDS[appeal.status]}
        {appeal.note ? ` Note: ${appeal.note}` : ''}
      </p>

      {appeal.status === 'waiting' ? (
        <ol className="mt-4 list-decimal space-y-1 pl-5 text-[13px] text-text-2">
          <li>Check the letter below matches the legal name and EIN sent.</li>
          <li>
            In Twilio, open subaccount {appeal.accountSid ?? '(not set up)'} and open a support
            ticket at help.twilio.com: an identity status appeal for the brand.
          </li>
          <li>Paste the words below and attach the letter.</li>
          <li>Press Sent to Twilio, with Twilio’s case number.</li>
        </ol>
      ) : null}

      <h3 className="mt-4 text-[13.5px] font-semibold">The IRS letter</h3>
      <dl className="mt-1">
        <Row label="Letter">
          {IRS_LETTER_KIND_WORDS[r.kind]}
          {r.issuedOn ? `, dated ${dayWords(r.issuedOn)}` : ''}
        </Row>
        <Row label="Name on it">{r.legalName ?? 'Not found'}</Row>
        <Row label="EIN on it">{r.ein ?? 'Not found'}</Row>
        <Row label="Legal name sent">{appeal.legalName}</Row>
        <Row label="EIN sent">{appeal.ein ?? ''}</Row>
        <Row label="Brand">{appeal.brandSid ?? ''}</Row>
        <Row label="Subaccount">{appeal.accountSid ?? ''}</Row>
        <Row label="The carriers’ reason">{appeal.rejectionReason ?? ''}</Row>
        <Row label="The $10">
          {appeal.feeStatus ? (FEE_WORDS[appeal.feeStatus] ?? appeal.feeStatus) : 'None'}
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
        Open {appeal.letterName}
      </Button>

      <div className="mt-4 flex items-center justify-between gap-2">
        <h3 className="text-[13.5px] font-semibold">For the Twilio ticket</h3>
        <Button size="sm" variant="ghost" onClick={() => void copy()} data-testid="appeal-copy">
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? 'Copied' : 'Copy'}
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
            placeholder={
              appeal.status === 'waiting'
                ? 'Twilio’s case number (for us), or Twilio’s answer if it said no (goes to the business)'
                : 'Twilio’s answer, if it said no (goes to the business)'
            }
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
                Sent to Twilio
              </Button>
            ) : null}
            <Button
              variant="secondary"
              onClick={() => void decide('no')}
              loading={busy === 'no'}
              disabled={busy !== null}
              data-testid="appeal-turn-down"
            >
              Twilio said no
            </Button>
          </div>
          {!paid ? (
            <p className="mt-1.5 text-[12.5px] text-text-3">
              Sent to Twilio waits for the $10: Twilio charges it when the ticket is filed.
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
