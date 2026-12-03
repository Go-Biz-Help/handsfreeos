'use client';
/**
 * Admin → Broadcasts (20261027039900): every broadcast, newest first. Each row says what it is, where it stands, how
 * many people it's for and how its emails went, and opens it.
 */
import { BROADCAST_WORDS } from '@hfos/core';
import { Bell, Mail, Plus } from 'lucide-react';
import Link from 'next/link';
import { ButtonLink } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import type { Ok } from '@/lib/api/types';
import { broadcastName, StatusBadge, When } from './broadcast-bits';

type Row = Ok<'/v1/queries/platform.broadcasts'>['broadcasts'][number];

function whenOf(b: Row): string | null {
  if (b.status === 'sent') return b.finishedAt ?? b.startedAt;
  if (b.status === 'scheduled' || b.status === 'sending' || b.status === 'paused')
    return b.sendAt ?? b.startedAt;
  return b.updatedAt;
}

export function BroadcastsList({ broadcasts }: { broadcasts: readonly Row[] }) {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5" data-testid="admin-broadcasts">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[22px] font-semibold tracking-tight">{BROADCAST_WORDS.title}</h1>
          <p className="mt-1 max-w-[60ch] text-[14px] text-text-2">{BROADCAST_WORDS.intro}</p>
        </div>
        <ButtonLink href="/admin/broadcasts/new" variant="primary" data-testid="broadcast-new">
          <Plus className="h-4 w-4" />
          {BROADCAST_WORDS.newBroadcast}
        </ButtonLink>
      </div>
      {broadcasts.length === 0 ? (
        <EmptyState dashed title={BROADCAST_WORDS.title}>
          {BROADCAST_WORDS.none}
        </EmptyState>
      ) : (
        <Card className="overflow-hidden p-0">
          <table className="w-full text-left text-[14px]" data-testid="broadcast-list">
            <thead className="border-b border-border bg-card-2 text-[12px] uppercase tracking-wide text-text-3">
              <tr>
                <th className="px-4 py-2.5 font-medium">{BROADCAST_WORDS.listWhat}</th>
                <th className="px-4 py-2.5 font-medium">{BROADCAST_WORDS.listStatus}</th>
                <th className="hidden px-4 py-2.5 font-medium md:table-cell">
                  {BROADCAST_WORDS.listPeople}
                </th>
                <th className="hidden px-4 py-2.5 font-medium md:table-cell">
                  {BROADCAST_WORDS.listWhen}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {broadcasts.map((b) => {
                const when = whenOf(b);
                return (
                  <tr key={b.id} className="hover:bg-card-2" data-testid="broadcast-row">
                    <td className="px-4 py-3">
                      <Link
                        href={`/admin/broadcasts/${b.id}`}
                        className="flex min-w-0 items-center gap-2 font-medium hover:underline"
                      >
                        <span className="truncate">{broadcastName(b)}</span>
                      </Link>
                      <div className="mt-0.5 flex items-center gap-2 text-[12.5px] text-text-3">
                        <span>{BROADCAST_WORDS.kinds[b.kind].label}</span>
                        {b.sendEmail ? <Mail className="h-3.5 w-3.5" aria-label="Email" /> : null}
                        {b.sendApp ? <Bell className="h-3.5 w-3.5" aria-label="Bell" /> : null}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={b.status} />
                    </td>
                    <td className="hidden px-4 py-3 font-mono text-[13px] md:table-cell">
                      {b.counts.recipients > 0 ? (
                        <>
                          {b.counts.recipients.toLocaleString('en-US')}
                          {b.sendEmail ? (
                            <span className="ml-2 text-text-3">
                              {b.counts.emailed.toLocaleString('en-US')} ✉
                              {b.counts.failed > 0 ? (
                                <span className="ml-1 text-danger-text">
                                  · {b.counts.failed.toLocaleString('en-US')} ✕
                                </span>
                              ) : null}
                            </span>
                          ) : null}
                        </>
                      ) : (
                        <span className="text-text-3">—</span>
                      )}
                    </td>
                    <td className="hidden px-4 py-3 text-[13px] text-text-2 md:table-cell">
                      {when ? <When iso={when} /> : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
