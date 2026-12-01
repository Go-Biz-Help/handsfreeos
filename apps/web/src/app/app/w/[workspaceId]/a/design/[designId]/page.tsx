import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { addonPage } from '@/addons/gate';
import { OpenEditor } from '@/addons/design/editor/open';
import { apiServer, unwrapPage } from '@/lib/api/server';

export const metadata: Metadata = { title: 'Design' };

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * One design, in the editor: full screen, over the business's menu. A design that isn't here, or was removed, is the
 * business's not-found page. The brand kit and the business's details are read once, as it opens.
 */
export default async function DesignEditorPage({
  params,
}: {
  params: Promise<{ workspaceId: string; designId: string }>;
}) {
  const { workspaceId, designId } = await params;
  if (!ID.test(designId)) notFound();
  return addonPage(workspaceId, 'design', 'design.use', async () => {
    const { api } = await apiServer();
    const [design, kit] = await Promise.all([
      api
        .POST('/v1/queries/design.design.get', { body: { workspaceId, designId } })
        .then(unwrapPage),
      api.POST('/v1/queries/design.kit.get', { body: { workspaceId } }).then(unwrapPage),
    ]);
    return <OpenEditor workspaceId={workspaceId} design={design} kit={kit} />;
  });
}
