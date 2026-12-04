import type { Metadata } from 'next';
import { PublicReviewPage } from '@/components/reviews/public-review-page';
import { getPublicReviewPage } from '@/lib/api/public-reviews';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ site: string }>;
}): Promise<Metadata> {
  const { site } = await params;
  try {
    const page = await getPublicReviewPage(site);
    return { title: `Review ${page.business.name}`, robots: { index: false } };
  } catch {
    return { title: 'Leave a review', robots: { index: false } };
  }
}

/**
 * The business's own review page: /r/<business>, on its pages' address or its own domain
 * (HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md part 1). Signed out, served by the worker. Kept out of search engines:
 * it's a page customers are sent to, not one to be found.
 */
export default async function ReviewPage({ params }: { params: Promise<{ site: string }> }) {
  const { site } = await params;
  const page = await getPublicReviewPage(site);
  return <PublicReviewPage page={page} ask={null} />;
}
