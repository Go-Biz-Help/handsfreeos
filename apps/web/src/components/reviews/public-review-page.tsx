import { PublicFrame } from '@/components/booking/public-shell';
import { PublicReview } from '@/components/reviews/public-review';
import type { PublicReviewPage as Page } from '@/lib/api/public-reviews';

/**
 * The business's own review page around its card, for /r/<site> and a customer's personal link /r/<site>/<key>
 * (HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md parts 1 and 2).
 */
export function PublicReviewPage({ page, ask }: { page: Page; ask: string | null }) {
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
          // Only a link that checked out is tied to anyone; any other still opens the page.
          ask={ask && page.ask ? { token: ask, firstName: page.ask.firstName } : null}
        />
      </div>
    </PublicFrame>
  );
}
