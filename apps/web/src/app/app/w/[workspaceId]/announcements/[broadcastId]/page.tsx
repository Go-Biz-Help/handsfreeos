import { BROADCAST_WORDS } from '@hfos/core';
import type { Metadata } from 'next';
import { Announcement } from '@/components/announcements/announcement';
import { apiServer, unwrapPage } from '@/lib/api/server';

export const metadata: Metadata = { title: BROADCAST_WORDS.pageFrom };

/**
 * A message from HandsFreeOS (Admin → Broadcasts, 20261027039900): what a broadcast's line under the bell opens. It
 * belongs to no business; it shows inside the one the person is in. Somebody it wasn't sent to gets the 404 page.
 */
export default async function AnnouncementPage({
  params,
}: {
  params: Promise<{ workspaceId: string; broadcastId: string }>;
}) {
  const { workspaceId, broadcastId } = await params;
  const { api } = await apiServer();
  const { announcement } = unwrapPage(
    await api.POST('/v1/queries/announcement.get', { body: { broadcastId } }),
  );
  return <Announcement announcement={announcement} back={`/app/w/${workspaceId}`} />;
}
