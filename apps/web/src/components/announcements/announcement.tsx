'use client';
/**
 * A message from HandsFreeOS (Admin → Broadcasts, 20261027039900), as the page its line under the bell opens: the
 * title, when it came, the whole message with its links clickable, and its button. The phone shows the same
 * (apps/mobile/src/app/app/announcements/[broadcastId].tsx).
 */
import {
  BROADCAST_WORDS as W,
  bellTime,
  broadcastLinkParts,
  broadcastParagraphs,
} from '@hfos/core';
import { ArrowLeft, Megaphone } from 'lucide-react';
import Link from 'next/link';
import { buttonClassName } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import type { Ok } from '@/lib/api/types';

type AnnouncementView = Ok<'/v1/queries/announcement.get'>['announcement'];

export function Announcement({
  announcement: a,
  back,
}: {
  announcement: AnnouncementView;
  back: string;
}) {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4" data-testid="announcement">
      <Link
        href={back}
        className="inline-flex w-fit items-center gap-1 text-[13px] text-text-2 hover:text-text"
      >
        <ArrowLeft className="h-4 w-4" />
        Home
      </Link>
      <Card className="flex flex-col gap-4 p-6">
        <div className="flex items-start gap-3">
          <span className="inline-flex h-9 w-9 flex-none items-center justify-center rounded-full bg-accent-soft text-accent-text">
            <Megaphone className="h-[18px] w-[18px]" />
          </span>
          <div className="min-w-0">
            <h1 className="text-[20px] font-semibold tracking-tight">{a.title}</h1>
            <p className="text-[13px] text-text-3" suppressHydrationWarning>
              {W.pageFrom} · {bellTime(a.sentAt, Date.now())}
            </p>
          </div>
        </div>
        <div className="flex flex-col gap-3 text-[15px] leading-relaxed">
          {broadcastParagraphs(a.body).map((p, i) => (
            <p key={i} className="whitespace-pre-line">
              {broadcastLinkParts(p).map((part, j) =>
                part.url ? (
                  <a
                    key={j}
                    href={part.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="break-all text-accent-text underline"
                  >
                    {part.text}
                  </a>
                ) : (
                  <span key={j}>{part.text}</span>
                ),
              )}
            </p>
          ))}
        </div>
        {a.buttonLabel && a.buttonUrl ? (
          <div>
            <a
              href={a.buttonUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonClassName({ variant: 'primary', size: 'md' })}
              data-testid="announcement-button"
            >
              {a.buttonLabel}
            </a>
          </div>
        ) : null}
      </Card>
    </div>
  );
}
