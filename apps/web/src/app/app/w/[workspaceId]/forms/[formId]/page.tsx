import { can, lookColorsOf, lookKitOf, lookOf } from '@hfos/core';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { FormEditor } from '@/components/forms/editor';
import { FormNameHeader } from '@/components/forms/name-header';
import { apiServer, getWorkspace } from '@/lib/api/server';
import { brandedOriginFor } from '@/lib/hosting/branded-origin';
import { logoSrc } from '@/lib/look';

export const metadata: Metadata = { title: 'Form' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * One form: its questions, and what a customer would see. `?response=<id>` opens on its Results with that response
 * open, where a search result's `answers/<id>` lands.
 */
export default async function FormPage({
  params,
  searchParams,
}: {
  params: Promise<{ workspaceId: string; formId: string }>;
  searchParams: Promise<{ response?: string | string[] }>;
}) {
  const { workspaceId, formId } = await params;
  const { response } = await searchParams;
  const openResponse = typeof response === 'string' && UUID.test(response) ? response : null;
  const { api } = await apiServer();
  const got = await getWorkspace(workspaceId);
  const canManage = can(got.workspace.permissions, 'forms.manage');
  const [formRes, catalogsRes, resultsRes, siteRes, brandedOrigin] = await Promise.all([
    api.POST('/v1/queries/form.get', { body: { workspaceId, formId } }),
    api.POST('/v1/queries/form.catalogs', { body: { workspaceId } }),
    api.POST('/v1/queries/form.results', { body: { workspaceId, formId } }),
    api.POST('/v1/queries/booking_site.get', { body: { workspaceId } }),
    brandedOriginFor(api, workspaceId),
  ]);
  if (!formRes.data) notFound();
  // The business's logo and colour (Settings → Workspace), which the form follows until its design says otherwise.
  const settings = (got.workspace.settings ?? {}) as Record<string, unknown>;
  const look = lookOf(settings);
  return (
    <>
      <FormNameHeader workspaceId={workspaceId} form={formRes.data.form} canManage={canManage} />
      <FormEditor
        workspaceId={workspaceId}
        initial={formRes.data}
        catalogs={catalogsRes.data ?? null}
        results={resultsRes.data ?? null}
        siteSlug={siteRes.data?.site?.slug ?? null}
        canManage={canManage}
        brandedOrigin={brandedOrigin}
        timeZone={got.workspace.timezone}
        openResponse={openResponse}
        brand={{
          website: typeof settings['website'] === 'string' ? settings['website'] || null : null,
          color: look.color?.hex ?? null,
          kit: lookKitOf(look),
          colors: lookColorsOf(look),
          logo: look.logo
            ? { url: logoSrc(look.logo.path), width: look.logo.width, height: look.logo.height }
            : null,
        }}
      />
    </>
  );
}
