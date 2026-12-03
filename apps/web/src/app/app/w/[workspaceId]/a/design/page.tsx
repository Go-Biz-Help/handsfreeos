import { DESIGN_LIST } from '@hfos/core/addons/design/schemas';
import { DESIGN_GROUPS, type DesignGroup } from '@hfos/core/addons/design/sizes';
import { DESIGN_PAGES } from '@hfos/core/addons/design/pages';
import type { Metadata } from 'next';
import { addonPage } from '@/addons/gate';
import { DesignsHome } from '@/addons/design/designs-home';
import { apiServer, getWorkspace, unwrapPage } from '@/lib/api/server';

export const metadata: Metadata = { title: DESIGN_PAGES.designs };

/**
 * Design Studio's first page (its manifest's `ui.nav` points here): Designs, everything the business has made. It
 * opens through the gate: "not available here" while the add-on is off, and not found for someone without
 * `design.use`. What's shown is in the address (`?q=…&group=print&n=96`), so a saved link opens the same view.
 */
export default async function DesignsPage({
  params,
  searchParams,
}: {
  params: Promise<{ workspaceId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { workspaceId } = await params;
  const sp = await searchParams;
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k][0] : sp[k]);
  const wanted = one('group');
  const group = DESIGN_GROUPS.includes(wanted as DesignGroup) ? (wanted as DesignGroup) : null;
  const q = (one('q') ?? '').trim().slice(0, 100);
  const n = Number(one('n'));
  const limit = Number.isInteger(n)
    ? Math.min(DESIGN_LIST.most, Math.max(DESIGN_LIST.page, n))
    : DESIGN_LIST.page;
  return addonPage(workspaceId, 'design', 'design.use', async () => {
    const { api } = await apiServer();
    const [got, list] = await Promise.all([
      getWorkspace(workspaceId),
      api
        .POST('/v1/queries/design.design.list', {
          body: {
            workspaceId,
            show: 'designs',
            limit,
            ...(q ? { search: q } : {}),
            ...(group ? { group } : {}),
          },
        })
        .then(unwrapPage),
    ]);
    return (
      <DesignsHome
        workspaceId={workspaceId}
        show="designs"
        list={list}
        q={q}
        group={group}
        limit={limit}
        business={got.workspace.name}
        timeZone={got.workspace.timezone}
      />
    );
  });
}
