import { DESIGN_LIST } from '@hfos/core/addons/design/schemas';
import { DESIGN_GROUPS, type DesignGroup } from '@hfos/core/addons/design/sizes';
import { STARTER_KINDS, type StarterKind } from '@hfos/core/addons/design/starters/def';
import { DESIGN_PAGES } from '@hfos/core/addons/design/pages';
import type { Metadata } from 'next';
import { addonPage } from '@/addons/gate';
import { DesignsHome } from '@/addons/design/designs-home';
import { TemplatesHome } from '@/addons/design/templates-home';
import { apiServer, getWorkspace, unwrapPage } from '@/lib/api/server';

export const metadata: Metadata = { title: DESIGN_PAGES.templates };

/**
 * Templates. The ready-made ones first: starters from HandsFreeOS, already in the business's logo, color, font and
 * details, every one or one kind of them (`?kind=flyer`). Under Your templates (`?show=yours`), the designs the
 * business saved to start from again, like each month's newsletter. Use this template makes a design from one and
 * opens it; the template stays as it was.
 */
export default async function DesignTemplatesPage({
  params,
  searchParams,
}: {
  params: Promise<{ workspaceId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { workspaceId } = await params;
  const sp = await searchParams;
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k][0] : sp[k]);

  if (one('show') !== 'yours') {
    const wanted = one('kind');
    const kind = STARTER_KINDS.includes(wanted as StarterKind) ? (wanted as StarterKind) : null;
    return addonPage(workspaceId, 'design', 'design.use', async () => {
      const { api } = await apiServer();
      const kit = await api
        .POST('/v1/queries/design.kit.get', { body: { workspaceId } })
        .then(unwrapPage);
      return <TemplatesHome workspaceId={workspaceId} kit={kit} kind={kind} />;
    });
  }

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
            show: 'templates',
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
        show="templates"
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
