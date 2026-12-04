import type { Metadata } from 'next';
import { PublicFrame } from '@/components/booking/public-shell';
import { PublicReview } from '@/components/reviews/public-review';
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
export default async function PublicReviewPage({ params }: { params: Promise<{ site: string }> }) {
  const { site } = await params;
  const page = await getPublicReviewPage(site);
  return (
    <PublicFrame
      business={{
        name: page.business.name,
        phone: null,
        phoneDisplay: null,
        look: page.business.look ?? undefined,
      }}
      byline="Reviews by HandsFreeOS"
    >
      <div className="w-full flex-1 px-4 py-8 sm:py-14">
        <PublicReview
          site={page.site}
          business={page.business.name}
          googleLink={page.googleLink}
          botCheck={page.botCheck}
        />
      </div>
    </PublicFrame>
  );
}
