import { BROADCAST_WORDS } from '@hfos/core';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { BroadcastsList } from '@/components/admin/broadcasts/broadcasts-list';
import { apiServer, getPlatformMe, unwrapPage } from '@/lib/api/server';

export const metadata: Metadata = { title: BROADCAST_WORDS.title };

/**
 * Admin → Broadcasts (20261027039900): HandsFreeOS writing to the people who use it, as an email, a notification under
 * the bell, or both. Every broadcast, newest first. Staff admins only; anyone else in support gets the 404 page.
 */
export default async function AdminBroadcastsPage() {
  const platform = await getPlatformMe();
  if (!platform?.staff?.permissions.includes('platform.broadcasts.manage')) notFound();
  const { api } = await apiServer();
  const { broadcasts } = unwrapPage(
    await api.POST('/v1/queries/platform.broadcasts', { body: { limit: 100 } }),
  );
  return <BroadcastsList broadcasts={broadcasts} />;
}
