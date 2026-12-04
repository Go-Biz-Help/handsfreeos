import { isCornerLayout, reviewPagePath, widgetFilterWords } from '@hfos/core';
import type { Metadata } from 'next';
import { PublicFrame } from '@/components/booking/public-shell';
import { EmbedHeight } from '@/components/forms/embed-height';
import { FormLookFrame } from '@/components/forms/form-look';
import { ReviewWidgetView } from '@/components/reviews/review-widget-view';
import { WidgetCounts } from '@/components/reviews/widget-counts';
import { getPublicReviewWidget } from '@/lib/api/public-reviews';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ site: string; widget: string }>;
}): Promise<Metadata> {
  const { site, widget } = await params;
  try {
    const page = await getPublicReviewWidget(site, widget);
    return { title: `Reviews of ${page.business.name}`, robots: { index: false } };
  } catch {
    return { title: 'Reviews', robots: { index: false } };
  }
}

/**
 * A layout of reviews (HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md part 4): /r/<business>/w/<layout>. Embedded on the
 * business's own website (`?embed=1`, framed only by the sites it listed: lib/reviews/frame.ts), it has no frame of
 * ours and says how tall it is, like a form. Opened on its own (a badge opens it, `?show=all`), it's every review the
 * layout shows, as a list, on the business's page. Kept out of search engines: the business's own site is where these
 * reviews belong.
 *
 * A floating badge or a pop-up (`&float=1`, from lib/reviews/float-script.ts) sits in a corner of the site and says
 * how big it is instead. Embedded the in-page way (code pasted before it was switched to one), a floating badge shows
 * as the badge and a pop-up as the spotlight, so the site never shows an empty box. Seen on a website, it counts its
 * views and clicks (widget-counts.tsx).
 */
export default async function ReviewWidgetPage({
  params,
  searchParams,
}: {
  params: Promise<{ site: string; widget: string }>;
  searchParams: Promise<{ embed?: string; show?: string; float?: string }>;
}) {
  const { site, widget } = await params;
  const { embed, float } = await searchParams;
  const page = await getPublicReviewWidget(site, widget);
  const look = page.business.look ?? null;
  const embedded = embed === '1';
  const w = page.widget;
  const corner = isCornerLayout(w.layout);
  const framed = embedded && float === '1' && corner;
  const self = `/r/${encodeURIComponent(page.site)}/w/${w.id}`;
  // On its own page, a badge's reviews (and a corner layout's) are a list.
  const layout = !embedded
    ? w.layout === 'badge' || corner
      ? 'list'
      : w.layout
    : framed
      ? w.layout
      : w.layout === 'floating'
        ? 'badge'
        : w.layout === 'popup'
          ? 'spotlight'
          : w.layout;
  const view = (
    <FormLookFrame
      design={w.design}
      businessColor={look?.color ?? null}
      kit={look}
      logo={look?.logo ?? null}
      embedded={embedded}
      className="w-full"
    >
      <WidgetCounts site={page.site} widgetId={w.id}>
        <ReviewWidgetView
          layout={layout}
          reviews={page.reviews}
          summary={page.summary}
          filter={widgetFilterWords(w)}
          business={page.business.name}
          leaveReviewHref={w.leaveReview ? reviewPagePath(page.site) : null}
          allHref={`${self}?show=all`}
          corner={w.corner}
          framed={framed}
        />
      </WidgetCounts>
    </FormLookFrame>
  );
  // In a corner of the business's site: see-through, light, and as big as the frame the script there keeps it.
  if (framed)
    return (
      <>
        <style>
          {
            'html,body{background:transparent!important;color-scheme:light!important;overflow:hidden}'
          }
        </style>
        {view}
      </>
    );
  // Embedded on the business's own site: see-through, light, and sized to fit, as a form is (f/[site]/[slug]).
  if (embedded)
    return (
      <>
        <style>{'html,body{background:transparent!important;color-scheme:light!important}'}</style>
        <EmbedHeight>{view}</EmbedHeight>
      </>
    );
  return (
    <PublicFrame
      business={{
        name: page.business.name,
        phone: null,
        phoneDisplay: null,
        look: look ?? undefined,
      }}
      byline="Reviews by HandsFreeOS"
    >
      <div className="mx-auto w-full max-w-[1100px] flex-1 px-4 py-8 sm:py-12">{view}</div>
    </PublicFrame>
  );
}
