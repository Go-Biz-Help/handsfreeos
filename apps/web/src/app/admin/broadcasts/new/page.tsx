import {
  BROADCAST_FROM_ADDRESS,
  BROADCAST_REPLY_TO,
  BROADCAST_WORDS,
  firstNameOr,
} from '@hfos/core';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { BroadcastEditor } from '@/components/admin/broadcasts/broadcast-editor';
import { getMe, getPlatformMe } from '@/lib/api/server';

export const metadata: Metadata = { title: BROADCAST_WORDS.newBroadcast };

/** Admin → Broadcasts → New broadcast (20261027039900): a blank draft. The first Save gives it its own page. */
export default async function NewBroadcastPage() {
  const platform = await getPlatformMe();
  if (!platform?.staff?.permissions.includes('platform.broadcasts.manage')) notFound();
  const me = await getMe();
  return (
    <BroadcastEditor
      broadcast={null}
      firstName={firstNameOr(me.user.fullName, '')}
      fromAddress={BROADCAST_FROM_ADDRESS}
      replyTo={BROADCAST_REPLY_TO}
    />
  );
}
