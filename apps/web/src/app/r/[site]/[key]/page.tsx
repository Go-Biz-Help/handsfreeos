import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { PublicReviewPage } from '@/components/reviews/public-review-page';
import { getPublicReviewPage, isAskToken } from '@/lib/api/public-reviews';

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
 * A customer's personal link to the business's review page: /r/<business>/<key>, sent when the business asks them
 * for a review (HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md part 2). The same page, greeting them by first name and
 * tying what they write to the ask. Anything that isn't a link's shape goes to the plain page.
 */
export default async function PersonalReviewPage({
  params,
}: {
  params: Promise<{ site: string; key: string }>;
}) {
  const { site, key } = await params;
  if (!isAskToken(key)) redirect(`/r/${encodeURIComponent(site)}`);
  const page = await getPublicReviewPage(site, key);
  return <PublicReviewPage page={page} ask={key} />;
}
