import { BROADCAST_WORDS, firstNameOr } from '@hfos/core';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { BroadcastEditor } from '@/components/admin/broadcasts/broadcast-editor';
import { BroadcastResults } from '@/components/admin/broadcasts/broadcast-results';
import { apiServer, getMe, getPlatformMe, unwrapPage } from '@/lib/api/server';

export const metadata: Metadata = { title: BROADCAST_WORDS.title };

/**
 * Admin → Broadcasts → one broadcast (20261027039900). A draft, or a scheduled one, opens in the editor; once it
 * starts, the page shows how it went.
 */
export default async function BroadcastPage({
  params,
}: {
  params: Promise<{ broadcastId: string }>;
}) {
  const { broadcastId } = await params;
  const platform = await getPlatformMe();
  if (!platform?.staff?.permissions.includes('platform.broadcasts.manage')) notFound();
  const { api } = await apiServer();
  const [page, me] = await Promise.all([
    api.POST('/v1/queries/platform.broadcast', { body: { broadcastId } }).then(unwrapPage),
    getMe(),
  ]);
  const firstName = firstNameOr(me.user.fullName, '');
  const { broadcast } = page;
  if (broadcast.status === 'draft' || broadcast.status === 'scheduled')
    return (
      <BroadcastEditor
        key={`${broadcast.id}-${broadcast.status}-${broadcast.updatedAt}`}
        broadcast={broadcast}
        firstName={firstName}
        fromAddress={page.fromAddress}
        replyTo={page.replyTo}
      />
    );
  return <BroadcastResults page={page} firstName={firstName} />;
}
