import { ADDON_CATALOG, ADDON_IDEA_WORDS as W, findAddon } from '@hfos/core';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { addonPage } from '@/addons/gate';
import { AddonIdeasList } from '@/components/addons/ideas';
import { PageHeader } from '@/components/shell/page-header';
import { apiServer, unwrap } from '@/lib/api/server';

export const metadata: Metadata = { title: W.listTitle };

/**
 * An add-on's AI ideas (the add-on teamwork plan, round 2): what its AI noticed and suggests, new first, then the last
 * 30 days answered. Core's page, in every add-on's menu, so no add-on builds its own. It opens through the gate like
 * the add-on's own pages; which ideas show is the database's to say (the add-on's permission, and sight of everything
 * each was made from).
 */
export default async function AddonIdeasPage({
  params,
}: {
  params: Promise<{ workspaceId: string; addonId: string }>;
}) {
  const { workspaceId, addonId } = await params;
  const addon = findAddon(ADDON_CATALOG, addonId);
  if (!addon) notFound();
  return addonPage(workspaceId, addon.id, null, async () => {
    const { api } = await apiServer();
    const list = unwrap(
      await api.POST('/v1/queries/addon_idea.list', {
        body: { workspaceId, addonId: addon.id, only: 'all', limit: 100 },
      }),
    );
    return (
      <>
        <PageHeader title={W.listTitle} description={W.listDetail(addon.name)} />
        <AddonIdeasList workspaceId={workspaceId} addonName={addon.name} list={list} />
      </>
    );
  });
}
