'use client';
/**
 * Admin → Broadcasts (20261027039900): a broadcast as people get it. The email exactly as core builds it for the worker
 * (`broadcastEmail`, broadcasts/email.ts), in a box that runs nothing, and the line under the bell. Shown beside the
 * editor as it's written, and on a sent one's page.
 */
import {
  BROADCAST_FROM_NAME,
  BROADCAST_WORDS as W,
  broadcastEmail,
  broadcastNotificationBody,
  broadcastNotificationTitle,
  type BroadcastKind,
} from '@hfos/core';
import { Bell } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Card } from '@/components/ui/card';
import { Hint } from '@/components/ui/field';
import { Segmented } from '@/components/ui/segmented';
import { cn } from '@/lib/utils';

export interface Previewed {
  readonly kind: BroadcastKind;
  readonly sendEmail: boolean;
  readonly sendApp: boolean;
  readonly subject: string;
  readonly fromName: string;
  readonly title: string;
  readonly notificationText: string;
  readonly body: string;
  readonly buttonLabel: string;
  readonly buttonUrl: string;
}

export function BroadcastPreview({
  broadcast: b,
  firstName,
  fromAddress,
  className,
}: {
  broadcast: Previewed;
  firstName: string;
  fromAddress: string;
  className?: string;
}) {
  const [pick, setPick] = useState<'email' | 'app'>(b.sendEmail ? 'email' : 'app');
  const email = useMemo(
    () =>
      broadcastEmail({
        kind: b.kind,
        subject: b.subject,
        body: b.body,
        buttonLabel: b.buttonLabel,
        buttonUrl: b.buttonUrl,
        firstName,
        unsubscribeUrl: b.kind === 'news' ? '#' : null,
      }),
    [b.kind, b.subject, b.body, b.buttonLabel, b.buttonUrl, firstName],
  );
  const options = [
    ...(b.sendEmail ? [{ value: 'email' as const, label: W.previewEmail }] : []),
    ...(b.sendApp ? [{ value: 'app' as const, label: W.previewApp }] : []),
  ];
  const shown = options.some((o) => o.value === pick) ? pick : (options[0]?.value ?? null);

  return (
    <div className={cn('flex min-w-0 flex-col gap-3', className)} data-testid="broadcast-preview">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[15px] font-semibold">{W.preview}</h2>
        {options.length > 1 && shown ? (
          <Segmented value={shown} onChange={setPick} options={options} ariaLabel={W.preview} />
        ) : null}
      </div>
      {shown === 'email' ? (
        <Card className="overflow-hidden p-0" data-testid="broadcast-preview-email">
          <div className="border-b border-border px-4 py-3 text-[13px]">
            <p className="truncate">
              <span className="text-text-3">{W.fromName}: </span>
              {b.fromName || BROADCAST_FROM_NAME} &lt;{fromAddress}&gt;
            </p>
            <p className="truncate font-semibold">{email.subject || '—'}</p>
          </div>
          <iframe
            title={W.previewEmail}
            srcDoc={email.html}
            sandbox=""
            className="block h-[520px] w-full bg-white"
          />
        </Card>
      ) : shown === 'app' ? (
        <Card className="p-3" data-testid="broadcast-preview-app">
          <div className="flex gap-3 rounded-menu bg-card-2 p-3">
            <span className="mt-0.5 inline-flex h-8 w-8 flex-none items-center justify-center rounded-full bg-accent-soft text-accent-text">
              <Bell className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="text-[12px] text-text-3">{W.pageFrom}</p>
              <p className="truncate text-[14px] font-semibold">{broadcastNotificationTitle(b)}</p>
              <p className="line-clamp-3 text-[13px] text-text-2">
                {broadcastNotificationBody(b) || '—'}
              </p>
            </div>
          </div>
        </Card>
      ) : null}
      <Hint className="mt-0">{W.previewTo(firstName)}</Hint>
    </div>
  );
}
