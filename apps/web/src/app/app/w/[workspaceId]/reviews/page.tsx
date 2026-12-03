import { can } from '@hfos/core';
import type { Metadata } from 'next';
import { ReviewsBoard } from '@/components/reviews/reviews-board';
import { PageHeader } from '@/components/shell/page-header';
import { apiServer, getWorkspace, unwrapPage } from '@/lib/api/server';

export const metadata: Metadata = { title: 'Reviews' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * What customers said in public.
 *
 * These are not HandsFreeOS's reviews and never will be: they belong to Google and Facebook, which is the
 * good news — a business that leaves any system, this one included, takes none of them away. This screen
 * reads them from where they live and gives somewhere to answer.
 */
export default async function ReviewsPage({
  params,
  searchParams,
}: {
  params: Promise<{ workspaceId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { workspaceId } = await params;
  // A low-star review's notification opens at it (`?review=`), ringed.
  const asked = (await searchParams).review;
  const opened = typeof asked === 'string' && UUID.test(asked) ? asked.toLowerCase() : null;
  const { api } = await apiServer();
  const got = await getWorkspace(workspaceId);
  const canManage = can(got.workspace.permissions, 'reviews.manage');
  const list = unwrapPage(await api.POST('/v1/queries/review.list', { body: { workspaceId } }));
  return (
    <>
      <PageHeader
        title="Reviews"
        description="What customers said about you on Google and Facebook, and somewhere to answer them. The reviews stay where people read them — this reads them from there."
      />
      <ReviewsBoard
        workspaceId={workspaceId}
        reviews={list.reviews}
        connections={list.connections}
        summary={list.summary}
        canManage={canManage}
        opened={opened}
      />
    </>
  );
}
