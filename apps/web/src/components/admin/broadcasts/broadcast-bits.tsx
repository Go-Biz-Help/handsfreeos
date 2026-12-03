'use client';
/**
 * Admin → Broadcasts (20261027039900): the small pieces the list and one broadcast's page share. Every word comes from
 * core (`BROADCAST_WORDS`, broadcasts/words.ts).
 */
import { BROADCAST_WORDS, type BroadcastStatus } from '@hfos/core';
import { Badge, type BadgeVariant } from '@/components/ui/badge';

const STATUS_TONE: Readonly<Record<BroadcastStatus, BadgeVariant>> = {
  draft: 'gray',
  scheduled: 'accent',
  sending: 'pending',
  sent: 'ok',
  paused: 'danger',
};

export function StatusBadge({ status }: { status: BroadcastStatus }) {
  return (
    <Badge variant={STATUS_TONE[status]} data-testid="broadcast-status">
      {BROADCAST_WORDS.statuses[status]}
    </Badge>
  );
}

/** A day and time in the person's own zone: "Thu, Dec 3, 2:30 PM". */
export function whenWords(iso: string): string {
  const d = new Date(iso);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: sameYear ? undefined : 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

/** The time, worked out in the browser (the server's zone isn't theirs). */
export function When({ iso }: { iso: string }) {
  return <span suppressHydrationWarning>{whenWords(iso)}</span>;
}

/** What names a broadcast in the list: its subject, else its notification title, else "Untitled broadcast". */
export function broadcastName(b: { subject: string; title: string }): string {
  return b.subject.trim() || b.title.trim() || BROADCAST_WORDS.untitled;
}
