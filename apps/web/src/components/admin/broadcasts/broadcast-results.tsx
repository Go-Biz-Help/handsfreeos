'use client';
/**
 * Admin → Broadcasts → one that's sending, sent or paused (20261027039900): how it went. How many people it's for,
 * how many have it under their bell, how many emails went, didn't go or were skipped as unsubscribed, and each person
 * with how their email went. It can't be changed now. A paused one (the email couldn't go) says why, and Send again
 * picks up where it stopped. While it's sending, the page checks again every few seconds.
 */
import { BROADCAST_WORDS as W, type BroadcastEmailStatus } from '@hfos/core';
import { ArrowLeft, Check } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Badge, type BadgeVariant } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FieldError } from '@/components/ui/field';
import { apiBrowser, errorMessage, unwrap } from '@/lib/api/client';
import type { Ok } from '@/lib/api/types';
import { cn } from '@/lib/utils';
import { broadcastName, StatusBadge, When, whenWords } from './broadcast-bits';
import { BroadcastPreview } from './broadcast-preview';

type Page = Ok<'/v1/queries/platform.broadcast'>;

const EMAIL_TONE: Readonly<Record<BroadcastEmailStatus, BadgeVariant>> = {
  none: 'gray',
  waiting: 'gray',
  sending: 'pending',
  sent: 'ok',
  failed: 'danger',
  unsubscribed: 'gray',
  skipped: 'gray',
};

function Tile({
  label,
  value,
  tone,
  testId,
}: {
  label: string;
  value: number;
  tone?: 'bad';
  testId: string;
}) {
  return (
    <Card className="p-4" data-testid={testId}>
      <p className="text-[12px] font-medium uppercase tracking-wide text-text-3">{label}</p>
      <p
        className={cn(
          'mt-1 font-mono text-[26px] font-semibold leading-tight',
          tone === 'bad' && value > 0 && 'text-danger-text',
        )}
      >
        {value.toLocaleString('en-US')}
      </p>
    </Card>
  );
}

export function BroadcastResults({ page, firstName }: { page: Page; firstName: string }) {
  const router = useRouter();
  const { broadcast: b, counts, recipients } = page;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // While it's going out, the numbers move: look again every few seconds.
  useEffect(() => {
    if (b.status !== 'sending') return;
    const timer = setInterval(() => router.refresh(), 4000);
    return () => clearInterval(timer);
  }, [b.status, router]);

  const sendAgain = async () => {
    setBusy(true);
    setError(null);
    try {
      unwrap(
        await apiBrowser().POST('/v1/commands/platform.broadcast.send', {
          body: { broadcastId: b.id },
        }),
      );
      toast.success(W.sentAgain);
      router.refresh();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5" data-testid="broadcast-results">
      <div className="flex flex-col gap-2">
        <Link
          href="/admin/broadcasts"
          className="inline-flex w-fit items-center gap-1 text-[13px] text-text-2 hover:text-text"
        >
          <ArrowLeft className="h-4 w-4" />
          {W.back}
        </Link>
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="min-w-0 truncate text-[22px] font-semibold tracking-tight">
            {broadcastName(b)}
          </h1>
          <StatusBadge status={b.status} />
        </div>
        <p className="text-[13px] text-text-3">
          {W.kinds[b.kind].label}
          {b.sentBy ? ` · ${W.sentBy(b.sentBy)}` : null}
          {b.createdBy && b.createdBy !== b.sentBy ? ` · ${W.wroteBy(b.createdBy)}` : null}
        </p>
      </div>

      {b.status === 'paused' ? (
        <Card
          className="flex flex-col gap-3 border-danger bg-danger-soft p-4"
          data-testid="broadcast-paused"
        >
          <div>
            <p className="text-[14px] font-semibold text-danger-text">{W.paused}</p>
            {b.pausedReason ? <p className="mt-1 text-[14px]">{b.pausedReason}</p> : null}
            <p className="mt-1 text-[13px] text-text-2">{W.pausedAbout}</p>
          </div>
          <div>
            <Button
              onClick={() => void sendAgain()}
              loading={busy}
              data-testid="broadcast-send-again"
            >
              {W.sendAgain}
            </Button>
          </div>
          <FieldError>{error}</FieldError>
        </Card>
      ) : b.status === 'sending' ? (
        <Card className="border-accent bg-accent-soft p-4 text-[14px]">{W.sending}</Card>
      ) : b.finishedAt ? (
        <p className="text-[14px] text-text-2" suppressHydrationWarning>
          {W.sentAt(whenWords(b.finishedAt))}
        </p>
      ) : null}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Tile label={W.recipients} value={counts.recipients} testId="broadcast-count-people" />
        {b.sendApp ? (
          <Tile label={W.underBell} value={counts.notified} testId="broadcast-count-bell" />
        ) : null}
        {b.sendEmail ? (
          <>
            <Tile label={W.emailsSent} value={counts.emailed} testId="broadcast-count-sent" />
            <Tile
              label={W.emailsFailed}
              value={counts.failed}
              tone="bad"
              testId="broadcast-count-failed"
            />
            <Tile
              label={W.emailsUnsubscribed}
              value={counts.unsubscribed}
              testId="broadcast-count-unsubscribed"
            />
          </>
        ) : null}
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)]">
        <Card className="min-w-0 overflow-hidden p-0">
          <h2 className="border-b border-border px-4 py-3 text-[15px] font-semibold">
            {W.recipients}
          </h2>
          {recipients.length === 0 ? (
            <p className="px-4 py-6 text-[14px] text-text-2">{W.recipientsNone}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13.5px]" data-testid="broadcast-recipients">
                <thead className="bg-card-2 text-[12px] uppercase tracking-wide text-text-3">
                  <tr>
                    <th className="px-4 py-2 font-medium">{W.colName}</th>
                    {b.sendEmail ? (
                      <th className="px-4 py-2 font-medium">{W.colEmailStatus}</th>
                    ) : null}
                    {b.sendApp ? <th className="px-4 py-2 font-medium">{W.colBell}</th> : null}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {recipients.map((r) => (
                    <tr key={r.userId} data-testid="broadcast-recipient">
                      <td className="px-4 py-2.5">
                        <p className="truncate">{r.name || r.email || '—'}</p>
                        {r.name && r.email ? (
                          <p className="truncate text-[12.5px] text-text-3">{r.email}</p>
                        ) : null}
                      </td>
                      {b.sendEmail ? (
                        <td className="px-4 py-2.5">
                          <Badge variant={EMAIL_TONE[r.emailStatus]}>
                            {W.emailStatuses[r.emailStatus]}
                          </Badge>
                          {r.emailError ? (
                            <p
                              className={cn(
                                'mt-1 max-w-[40ch] text-[12.5px]',
                                r.emailStatus === 'failed' ? 'text-danger-text' : 'text-text-3',
                              )}
                            >
                              {r.emailError}
                            </p>
                          ) : r.emailedAt ? (
                            <p className="mt-1 text-[12.5px] text-text-3">
                              <When iso={r.emailedAt} />
                            </p>
                          ) : null}
                        </td>
                      ) : null}
                      {b.sendApp ? (
                        <td className="px-4 py-2.5">
                          {r.notifiedAt ? (
                            <Check
                              className="h-4 w-4 text-success-text"
                              aria-label="Under the bell"
                            />
                          ) : (
                            <span className="text-text-3">—</span>
                          )}
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
              {counts.recipients > recipients.length ? (
                <p className="border-t border-border px-4 py-2.5 text-[12.5px] text-text-3">
                  {W.recipientsFirst(recipients.length, counts.recipients)}
                </p>
              ) : null}
            </div>
          )}
        </Card>
        <BroadcastPreview
          broadcast={b}
          firstName={firstName}
          fromAddress={page.fromAddress}
          className="lg:sticky lg:top-4 lg:self-start"
        />
      </div>
    </div>
  );
}
