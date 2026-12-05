import { can, lookColorsOf, lookKitOf, lookOf } from '@hfos/core';
import { ChevronLeft } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ReviewWidgetEditor } from '@/components/reviews/review-widget-editor';
import { PageHeader } from '@/components/shell/page-header';
import { apiServer, getWorkspace } from '@/lib/api/server';
import { brandedOriginFor } from '@/lib/hosting/branded-origin';
import { logoSrc } from '@/lib/look';

export const metadata: Metadata = { title: 'Reviews on your website' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * One layout of reviews for the business's website (Reviews → On your website, HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md
 * part 4): its choices, its look, the code to paste, and a preview of what the site shows.
 */
export default async function ReviewWidgetPage({
  params,
}: {
  params: Promise<{ workspaceId: string; widgetId: string }>;
}) {
  const { workspaceId, widgetId } = await params;
  if (!UUID.test(widgetId)) notFound();
  const { api } = await apiServer();
  const got = await getWorkspace(workspaceId);
  const [res, brandedOrigin, members] = await Promise.all([
    api.POST('/v1/queries/review_widget.get', { body: { workspaceId, widgetId } }),
    brandedOriginFor(api, workspaceId),
    // The team's first names for That mention: customers name who helped them. Only for those who may see the team.
    can(got.workspace.permissions, 'members.read')
      ? api.POST('/v1/queries/workspace.members', { body: { workspaceId } })
      : null,
  ]);
  if (!res.data) notFound();
  const team = [
    ...new Set(
      (members?.data?.members ?? [])
        .map((m) => m.fullName.trim().split(/\s+/)[0] ?? '')
        .filter((n) => n.length > 1),
    ),
  ].sort((a, b) => a.localeCompare(b));
  // The business's logo, colour and brand kit (Settings → Workspace), which the layout follows until its look says otherwise.
  const settings = (got.workspace.settings ?? {}) as Record<string, unknown>;
  const look = lookOf(settings);
  return (
    <>
      <Link
        href={`/app/w/${workspaceId}/reviews`}
        className="mb-2 inline-flex items-center gap-1 text-[13px] font-medium text-text-2 hover:text-text"
      >
        <ChevronLeft className="size-4" aria-hidden /> Reviews
      </Link>
      <PageHeader
        title={res.data.widget.name}
        description="Reviews on your own website. Pick a layout and which reviews, make it look like your site, then paste its code there."
      />
      <ReviewWidgetEditor
        // A fresh start after each save, from what was saved.
        key={res.data.widget.updatedAt}
        workspaceId={workspaceId}
        initial={res.data}
        business={got.workspace.name}
        brandedOrigin={brandedOrigin}
        canManage={can(got.workspace.permissions, 'reviews.manage')}
        team={team}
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
