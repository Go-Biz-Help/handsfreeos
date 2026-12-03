import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getMe, getPlatformMe } from '@/lib/api/server';
import { WORKSPACE_COOKIE } from '@/lib/workspace-cookie';

/**
 * Where a message from HandsFreeOS points (Admin → Broadcasts, 20261027039900: `/app/announcements/<id>`). It belongs
 * to no business, so it opens in the one the person was last in, the way /app does. Somebody who works here and in no
 * business reads it on the admin side instead.
 */
export default async function AnnouncementLinkPage({
  params,
}: {
  params: Promise<{ broadcastId: string }>;
}) {
  const { broadcastId } = await params;
  const me = await getMe();
  if (me.workspaces.length === 0) {
    const platform = await getPlatformMe();
    redirect(
      platform?.staff?.permissions.includes('platform.broadcasts.manage')
        ? `/admin/broadcasts/${broadcastId}`
        : '/onboarding',
    );
  }
  const last = (await cookies()).get(WORKSPACE_COOKIE)?.value;
  const target = me.workspaces.find((w) => w.id === last) ?? me.workspaces[0]!;
  redirect(`/app/w/${target.id}/announcements/${broadcastId}`);
}
