import { can } from '@hfos/core';
import type { Metadata } from 'next';
import { ReviewsBoard } from '@/components/reviews/reviews-board';
import { PageHeader } from '@/components/shell/page-header';
import { apiServer, getWorkspace, unwrapPage } from '@/lib/api/server';
import { brandedOriginFor } from '@/lib/hosting/branded-origin';

export const metadata: Metadata = { title: 'Reviews' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * What customers said.
 *
 * Google's and Facebook's reviews are not HandsFreeOS's and never will be, which is the good news: a business that
 * leaves any system, this one included, takes none of them away. This screen reads them from where they live and
 * gives somewhere to answer. Reviews written on the business's own review page (/r/<site>) are kept here, beside
 * anything a customer told it privately (HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md part 1). Ask for reviews sends
 * customers their own link to it after a job, a payment, an order or a deal (part 2). On your website puts them on the
 * business's own site, in layouts it designs (part 4).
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
  const canEditLink = can(got.workspace.permissions, 'workspace.update');
  const [listed, askedFor, widgetsRes, brandedOrigin] = await Promise.all([
    api.POST('/v1/queries/review.list', { body: { workspaceId } }),
    api.POST('/v1/queries/review_ask.get', { body: { workspaceId } }),
    api.POST('/v1/queries/review_widget.list', { body: { workspaceId } }),
    brandedOriginFor(api, workspaceId),
  ]);
  const list = unwrapPage(listed);
  const asks = unwrapPage(askedFor);
  const { widgets } = unwrapPage(widgetsRes);
  return (
    <>
      <PageHeader
        title="Reviews"
        description="What customers said about you on your own review page, Google and Facebook, and somewhere to answer them. Google’s and Facebook’s reviews stay where people read them: this reads them from there."
      />
      <ReviewsBoard
        workspaceId={workspaceId}
        reviews={list.reviews}
        connections={list.connections}
        summary={list.summary}
        answerDrafts={list.answerDrafts}
        canManage={canManage}
        opened={opened}
        page={list.page}
        asks={asks}
        widgets={widgets}
        brandedOrigin={brandedOrigin}
        canEditLink={canEditLink}
      />
    </>
  );
}
