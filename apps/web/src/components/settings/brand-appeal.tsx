'use client';
/**
 * A texting brand the carriers turned down over its legal name or EIN (Twilio's 30795), on Settings → Texting & calls.
 *
 * It's one of two things, and the IRS letter tells which (core's `messaging/irs-letter.ts`):
 *
 * - **A typo.** The name or EIN sent isn't the letter's, letter for letter. Fixing it and sending again is free (Twilio
 *   checks a brand again up to three times), and the worker puts the corrected details on the profile first.
 * - **A new EIN.** Everything matches, but the carriers' databases don't list the EIN yet (up to 90 days). Twilio's
 *   support checks the letter by hand: $10, 5 to 7 business days, filed by HandsFreeOS staff from the ticket this
 *   opens. Or the business waits until the EIN is 90 days old and sends it again for free.
 *
 * With the letter already sent alongside a new EIN, the ask opens on its own when the brand fails, with the $10 paid
 * up front with the registration (back on the balance if it isn't needed); this then only says where it stands.
 */
import {
  BRAND_APPEAL_CENTS,
  BRAND_APPEAL_TAKES,
  compareLegalName,
  dayWords,
  einReadyOn,
  formatEin,
  money,
  NEW_EIN_DAYS,
  takenForAppeal,
} from '@hfos/core';
import { CircleAlert, Clock } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Callout } from '@/components/crm/chips';
import { Button } from '@/components/ui/button';
import { apiBrowser, errorMessage, unwrap } from '@/lib/api/client';
import type { IrsLetter } from '@/lib/api/worker';
import { IrsLetterBox } from './irs-letter-box';

interface Appeal {
  readonly appealId: string;
  readonly status: 'waiting' | 'sent' | 'approved' | 'turned_down' | 'withdrawn';
  readonly automatic: boolean;
  readonly requestedAt: string;
  readonly sentAt: string | null;
  readonly decidedAt: string | null;
  readonly note: string | null;
  readonly ticketNumber: number | null;
  readonly feeDue: boolean;
}

/** Where an open or answered appeal stands, in a sentence or two. */
function AppealStatus({ appeal }: { appeal: Appeal }) {
  if (appeal.status === 'waiting')
    return (
      <Callout tone="info" icon={Clock} data-testid="appeal-waiting">
        {appeal.feeDue
          ? `We’ve asked for Twilio’s hand check of your IRS letter. Pay the ${money(BRAND_APPEAL_CENTS)} above and we send it to Twilio straight away.`
          : 'We’ve asked for Twilio’s hand check of your IRS letter. HandsFreeOS is sending it to Twilio now, and we’ll email you when it’s gone.'}
        {appeal.automatic
          ? ' We opened it on our own because your EIN is new and your letter was already here.'
          : ''}
      </Callout>
    );
  if (appeal.status === 'sent')
    return (
      <Callout tone="info" icon={Clock} data-testid="appeal-sent">
        Twilio is checking your IRS letter by hand. It takes {BRAND_APPEAL_TAKES}
        {appeal.sentAt ? ` from ${dayWords(appeal.sentAt.slice(0, 10))}` : ''}. Once it says yes,
        your texting registration goes on by itself, and we email you.
      </Callout>
    );
  if (appeal.status === 'turned_down')
    return (
      <Callout tone="danger" icon={CircleAlert} data-testid="appeal-turned-down">
        Twilio checked your letter and said no{appeal.note ? `: “${appeal.note}”` : '.'}
      </Callout>
    );
  return null;
}

export function TaxIdFix({
  workspaceId,
  submission,
  legalName,
  ein,
  ahead,
  onFix,
  onViewSent,
}: {
  workspaceId: string;
  /** What was sent last, to send again unchanged once the EIN is old enough. */
  submission: Record<string, unknown> | null;
  /** The legal name and EIN the carriers were sent. */
  legalName: string;
  ein: string | null;
  ahead: boolean;
  /** Opens the registration to fix the name or EIN and send it again. */
  onFix: () => void;
  onViewSent: () => void;
}) {
  const router = useRouter();
  const [letter, setLetter] = useState<IrsLetter | null>(null);
  const [appeal, setAppeal] = useState<Appeal | null>(null);
  // Its $10 was paid with a new EIN's registration, so asking costs nothing more.
  const [prepaid, setPrepaid] = useState(false);
  const [asking, setAsking] = useState(false);
  const [resending, setResending] = useState(false);
  const load = useCallback(async () => {
    const [l, a] = await Promise.allSettled([
      apiBrowser().POST('/v1/queries/registration.letter.get', { body: { workspaceId } }),
      apiBrowser().POST('/v1/queries/registration.appeal.get', { body: { workspaceId } }),
    ]);
    if (l.status === 'fulfilled') setLetter(unwrap(l.value).letter);
    if (a.status === 'fulfilled') {
      const got = unwrap(a.value);
      setAppeal(got.appeal);
      setPrepaid(got.prepaid);
    }
  }, [workspaceId]);
  useEffect(() => {
    void load();
  }, [load]);

  const reading = letter?.reading ?? null;
  const letterEin = formatEin(reading?.ein);
  const sentEin = formatEin(ein);
  const einOff = !!letterEin && letterEin !== sentEin;
  const nameOff = !!reading?.legalName && compareLegalName(legalName, reading.legalName) !== 'same';
  const usable = !!reading && takenForAppeal(reading.kind) && !!letterEin;
  const readyOn = reading?.issuedOn ? einReadyOn(reading.issuedOn) : null;
  const open = appeal && (appeal.status === 'waiting' || appeal.status === 'sent');

  const today = new Date().toISOString().slice(0, 10);
  const resend = async () => {
    if (!submission) return;
    setResending(true);
    try {
      const business = Object.fromEntries(
        Object.entries(submission).filter(([k]) => k !== 'forNumber'),
      ) as never;
      unwrap(
        await apiBrowser().POST('/v1/commands/registration.submit', {
          body: { workspaceId, kind: 'a2p_10dlc', business },
        }),
      );
      toast.success('Sent to the carriers');
      router.refresh();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setResending(false);
    }
  };

  const ask = async () => {
    if (!letter) return;
    setAsking(true);
    try {
      unwrap(
        await apiBrowser().POST('/v1/commands/registration.appeal.request', {
          body: { workspaceId, letterId: letter.letterId },
        }),
      );
      toast.success(
        prepaid
          ? 'Asked. It’s paid already, so we send it to Twilio straight away.'
          : 'Asked. Pay the fee above and we send it to Twilio.',
      );
      await load();
      router.refresh();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setAsking(false);
    }
  };

  return (
    <div data-testid="tax-id-fix">
      <h2 className="text-lg font-semibold tracking-tight">What to do</h2>
      <p className="mt-1 text-[13px] text-text-2">
        The carriers couldn’t match “{legalName}”{sentEin ? ` and EIN ${sentEin}` : ''} with IRS
        records. That’s either a typo, or an EIN so new their records don’t list it yet (that takes
        up to {NEW_EIN_DAYS} days). Your IRS letter tells which.
        {ahead ? '' : ' Calls keep working.'}
      </p>

      {appeal ? (
        <div className="mt-4">
          <AppealStatus appeal={appeal} />
        </div>
      ) : null}

      {open ? null : (
        <>
          <IrsLetterBox
            workspaceId={workspaceId}
            letter={letter}
            onRead={setLetter}
            className="mt-4"
          />

          {reading && !usable ? (
            <p className="mt-2 text-[13px] text-danger-text">
              {reading.kind === 'state'
                ? 'That’s your state’s paperwork. Twilio only takes the IRS letter with your EIN on it: a CP 575 or a 147C.'
                : 'Twilio only takes a CP 575 or 147C letter with your EIN on it. Add one of those.'}
            </p>
          ) : null}

          {usable && (einOff || nameOff) ? (
            <div className="mt-4" data-testid="tax-id-typo">
              <p className="text-[13px] font-medium">It’s a typo, so fixing it is free.</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[13px] text-text-2">
                {nameOff ? (
                  <li>
                    Your letter says “{reading!.legalName}”, and we sent “{legalName}”.
                  </li>
                ) : null}
                {einOff ? (
                  <li>
                    Your letter says {letterEin}, and we sent {sentEin ?? 'no EIN'}.
                  </li>
                ) : null}
              </ul>
              <p className="mt-1 text-[13px] text-text-2">
                Put them in exactly as the letter has them and send it again. Twilio checks a brand
                again for free up to three times.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button onClick={onFix} data-testid="fix-registration">
                  Fix and send again
                </Button>
                <Button variant="ghost" onClick={onViewSent}>
                  View what we sent
                </Button>
              </div>
            </div>
          ) : null}

          {usable && !einOff && !nameOff ? (
            <div className="mt-4" data-testid="tax-id-new-ein">
              <p className="text-[13px] font-medium">
                Everything matches your letter, so your EIN is too new for their records.
              </p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <div className="rounded-control border border-border p-3">
                  <p className="text-[13px] font-medium">Ask Twilio to check it by hand</p>
                  <p className="mt-1 text-[13px] text-text-2">
                    {prepaid
                      ? `We send your letter to Twilio. You paid the ${money(BRAND_APPEAL_CENTS)} with your registration, so there’s nothing more to pay. It takes ${BRAND_APPEAL_TAKES}, then your registration goes on by itself.`
                      : `We send your letter to Twilio. It costs ${money(BRAND_APPEAL_CENTS)} and takes ${BRAND_APPEAL_TAKES}, then your registration goes on by itself. Twilio keeps the ${money(BRAND_APPEAL_CENTS)} even if it says no.`}
                  </p>
                  <Button
                    size="sm"
                    className="mt-2"
                    loading={asking}
                    onClick={() => void ask()}
                    data-testid="ask-appeal"
                  >
                    {prepaid ? 'Ask Twilio (paid)' : `Ask Twilio (${money(BRAND_APPEAL_CENTS)})`}
                  </Button>
                </div>
                <div className="rounded-control border border-border p-3">
                  <p className="text-[13px] font-medium">
                    {readyOn ? `Wait for free until ${dayWords(readyOn)}` : 'Wait for free'}
                  </p>
                  <p className="mt-1 text-[13px] text-text-2">
                    Your EIN is {NEW_EIN_DAYS} days old then, so the carriers can find it. Send it
                    again that day from here: nothing needs changing.
                  </p>
                  {readyOn && readyOn <= today ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      className="mt-2"
                      loading={resending}
                      onClick={() => void resend()}
                      data-testid="resend-registration"
                    >
                      Send it again now
                    </Button>
                  ) : (
                    <Button size="sm" variant="ghost" className="mt-2" onClick={onViewSent}>
                      View what we sent
                    </Button>
                  )}
                </div>
              </div>
            </div>
          ) : null}

          {!letter ? (
            <div className="mt-4 flex flex-wrap gap-2">
              <Button variant="secondary" onClick={onFix} data-testid="fix-registration">
                Fix and send again
              </Button>
              <Button variant="ghost" onClick={onViewSent}>
                View what we sent
              </Button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
