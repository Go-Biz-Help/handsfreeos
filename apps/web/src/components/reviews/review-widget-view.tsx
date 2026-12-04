'use client';
/**
 * A layout of reviews as it shows on the business's website (HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md part 4): a
 * grid, a carousel, a list, a badge or a spotlight. The public page (/r/<site>/w/<id>) and the editor's preview both
 * draw this, inside a form's design (FormLookFrame), so the preview is what goes live.
 *
 * Honest by design (the owner, 2026-12-04): the top always says the true average and count for the sources shown,
 * and a layout that only shows some stars says so under it. Sizes follow the box it's in (container queries), not
 * the window, so it fits a narrow sidebar on a wide site and the editor's preview the same way.
 */
import {
  REVIEW_WIDGET_LAYOUT_WORDS,
  widgetHeadline,
  type ReviewSourceName,
  type ReviewWidgetLayoutName,
  type WidgetSummary,
} from '@hfos/core';
import { ChevronLeft, ChevronRight, Star, ThumbsDown, ThumbsUp } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { buttonClassName } from '@/components/ui/button';
import { useFormLook } from '@/components/forms/form-look';
import { cn } from '@/lib/utils';

/** One review as a website shows it: no contact details, nothing private, nothing hidden. */
export interface WidgetViewReview {
  readonly id: string;
  readonly provider: ReviewSourceName;
  readonly authorName: string | null;
  readonly authorPhotoUrl: string | null;
  readonly rating: number | null;
  readonly sentiment: 'positive' | 'negative' | null;
  readonly body: string | null;
  readonly postedAt: string;
  readonly url: string | null;
  readonly replyBody: string | null;
}

/** Where a review was left, as a visitor reads it; nothing for the business's own page. */
const SOURCE: Readonly<Record<ReviewSourceName, string | null>> = {
  google: 'Google',
  facebook: 'Facebook',
  own: null,
};

/** The same on the server and in the browser, so the page never redraws its dates. */
const dateOf = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });

/** Five stars, filled to the rating: whole for a review, to the tenth for an average. */
function Stars({ value, size = 'md' }: { value: number; size?: 'sm' | 'md' | 'lg' }) {
  const cls = size === 'lg' ? 'size-6' : size === 'sm' ? 'size-3.5' : 'size-4';
  const row = (lit: boolean) =>
    [1, 2, 3, 4, 5].map((n) => (
      <Star
        key={n}
        className={cn(
          cls,
          'shrink-0',
          lit ? 'fill-amber-400 text-amber-400' : 'fill-current text-[var(--card-3)]',
        )}
        aria-hidden
      />
    ));
  return (
    <span
      // As wide as its stars, never stretched by a column it's in: the fill is a share of this width.
      className="relative inline-flex w-fit shrink-0"
      role="img"
      aria-label={`${Number.isInteger(value) ? value : value.toFixed(1)} out of 5 stars`}
    >
      <span className="flex gap-0.5">{row(false)}</span>
      <span
        className="absolute inset-y-0 left-0 flex gap-0.5 overflow-hidden"
        style={{ width: `${Math.max(0, Math.min(1, value / 5)) * 100}%` }}
      >
        {row(true)}
      </span>
    </span>
  );
}

function Avatar({ review }: { review: WidgetViewReview }) {
  const name = review.authorName?.trim() || 'A customer';
  if (review.authorPhotoUrl)
    return (
      // A photo Google or Facebook already shows publicly: plain <img>, never sent our address.
      <img
        src={review.authorPhotoUrl}
        alt=""
        referrerPolicy="no-referrer"
        loading="lazy"
        className="size-9 shrink-0 rounded-full object-cover"
      />
    );
  return (
    <span
      className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent-soft text-[14px] font-semibold text-accent-text"
      aria-hidden
    >
      {name.charAt(0).toUpperCase()}
    </span>
  );
}

/** One review's card: who, when and where, the stars or the thumb, the words, and the business's answer. */
function ReviewCard({
  review,
  business,
  big = false,
}: {
  review: WidgetViewReview;
  business: string;
  big?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const words = review.body?.trim() ?? '';
  const long = words.length > (big ? 420 : 240);
  const source = SOURCE[review.provider];
  return (
    <article
      className={cn(
        'flex h-full flex-col gap-2.5 rounded-card border border-border bg-card text-left text-text',
        big ? 'p-5 @xl:p-7' : 'p-4',
      )}
      data-testid="widget-review"
    >
      <header className="flex items-center gap-2.5">
        <Avatar review={review} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14px] font-medium">
            {review.authorName?.trim() || 'A customer'}
          </p>
          <p className="text-[12px] text-text-3">
            {dateOf(review.postedAt)}
            {source ? (
              <>
                {' · '}
                {review.url ? (
                  <a
                    href={review.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline-offset-2 hover:underline"
                  >
                    on {source}
                  </a>
                ) : (
                  `on ${source}`
                )}
              </>
            ) : null}
          </p>
        </div>
      </header>
      {review.rating !== null ? (
        <Stars value={review.rating} size={big ? 'md' : 'sm'} />
      ) : review.sentiment ? (
        <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-text-2">
          {review.sentiment === 'positive' ? (
            <ThumbsUp className="size-4" aria-hidden />
          ) : (
            <ThumbsDown className="size-4" aria-hidden />
          )}
          {review.sentiment === 'positive' ? 'Recommends' : 'Doesn’t recommend'}
        </span>
      ) : null}
      {words ? (
        <div>
          <p
            className={cn(
              'whitespace-pre-line leading-relaxed',
              big ? 'text-[16px] @xl:text-[18px]' : 'text-[14px]',
              long && !open && (big ? 'line-clamp-6' : 'line-clamp-5'),
            )}
          >
            {words}
          </p>
          {long ? (
            <button
              type="button"
              className="mt-1 text-[13px] font-medium text-accent-text"
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
            >
              {open ? 'Show less' : 'Read more'}
            </button>
          ) : null}
        </div>
      ) : null}
      {review.replyBody ? (
        <div className="mt-auto border-l-2 border-border pl-3" data-testid="widget-reply">
          <p className="text-[12px] font-medium text-text-2">Reply from {business}</p>
          <p className="line-clamp-4 text-[13px] leading-relaxed text-text-2">{review.replyBody}</p>
        </div>
      ) : null}
    </article>
  );
}

/** Two round arrows for a row that slides or a review at a time. */
function Arrows({ onPrev, onNext }: { onPrev: () => void; onNext: () => void }) {
  const cls =
    'flex size-9 items-center justify-center rounded-full border border-border-strong bg-card text-text hover:bg-card-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]';
  return (
    <div className="flex gap-1.5">
      <button type="button" className={cls} onClick={onPrev} aria-label="Previous reviews">
        <ChevronLeft className="size-4" aria-hidden />
      </button>
      <button type="button" className={cls} onClick={onNext} aria-label="More reviews">
        <ChevronRight className="size-4" aria-hidden />
      </button>
    </div>
  );
}

function LeaveReview({ href }: { href: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener"
      className={buttonClassName({ size: 'sm' })}
      data-form-action=""
      data-testid="widget-leave-review"
    >
      Leave a review
    </a>
  );
}

/** The top of every layout but the badge: the true average and count, and what it's filtered to. */
function Top({
  summary,
  filter,
  leaveReviewHref,
  extra,
}: {
  summary: WidgetSummary;
  filter: string | null;
  leaveReviewHref: string | null;
  extra?: ReactNode;
}) {
  const head = widgetHeadline(summary);
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0" data-testid="widget-summary">
        {head.average !== null ? (
          <div className="flex items-center gap-2.5">
            <span className="text-[30px] font-semibold leading-none tracking-tight">
              {head.average}
            </span>
            <Stars value={summary.average ?? 0} size="lg" />
          </div>
        ) : null}
        {head.line ? (
          <p className={cn('text-[13px] text-text-2', head.average !== null && 'mt-1.5')}>
            {head.line}
          </p>
        ) : null}
        {filter ? (
          <p className="mt-0.5 text-[12px] text-text-3" data-testid="widget-filter">
            {filter}
          </p>
        ) : null}
      </div>
      <div className="flex items-center gap-2">
        {leaveReviewHref ? <LeaveReview href={leaveReviewHref} /> : null}
        {extra}
      </div>
    </div>
  );
}

/** A row of cards that slides, and its arrows (for the top). */
function useCarousel(reviews: readonly WidgetViewReview[], business: string) {
  const row = useRef<HTMLDivElement>(null);
  const slide = (dir: 1 | -1) => {
    const el = row.current;
    if (!el) return;
    const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 4;
    // Past the last one, back to the first; before the first, on to the last.
    if (dir === 1 && atEnd) el.scrollTo({ left: 0, behavior: 'smooth' });
    else if (dir === -1 && el.scrollLeft <= 4)
      el.scrollTo({ left: el.scrollWidth, behavior: 'smooth' });
    else el.scrollBy({ left: dir * el.clientWidth * 0.9, behavior: 'smooth' });
  };
  return {
    arrows: reviews.length > 1 ? <Arrows onPrev={() => slide(-1)} onNext={() => slide(1)} /> : null,
    body: (
      <div
        ref={row}
        className="-mx-1 flex snap-x snap-mandatory gap-3 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        data-testid="widget-carousel"
      >
        {reviews.map((r) => (
          <div
            key={r.id}
            className="w-[85%] shrink-0 snap-start @xl:w-[calc(50%-6px)] @4xl:w-[calc(33.333%-8px)]"
          >
            <ReviewCard review={r} business={business} />
          </div>
        ))}
      </div>
    ),
  };
}

/** One review at a time, moving on by itself unless the visitor is reading or prefers things still. */
function useSpotlight(reviews: readonly WidgetViewReview[], business: string) {
  const [at, setAt] = useState(0);
  const [held, setHeld] = useState(false);
  const n = reviews.length;
  useEffect(() => {
    if (n < 2 || held) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = window.setInterval(() => setAt((i) => (i + 1) % n), 8000);
    return () => window.clearInterval(t);
  }, [n, held]);
  const shown = reviews[Math.min(at, n - 1)];
  if (!shown) return { arrows: null, body: null };
  return {
    arrows:
      n > 1 ? (
        <Arrows
          onPrev={() => setAt((i) => (i - 1 + n) % n)}
          onNext={() => setAt((i) => (i + 1) % n)}
        />
      ) : null,
    body: (
      <div
        onMouseEnter={() => setHeld(true)}
        onMouseLeave={() => setHeld(false)}
        onFocus={() => setHeld(true)}
        onBlur={() => setHeld(false)}
        data-testid="widget-spotlight"
      >
        <div aria-live="polite">
          <ReviewCard key={shown.id} review={shown} business={business} big />
        </div>
        {n > 1 ? (
          <div className="mt-3 flex justify-center gap-1.5">
            {reviews.map((r, i) => (
              <button
                key={r.id}
                type="button"
                aria-label={`Review ${i + 1} of ${n}`}
                aria-current={i === at}
                onClick={() => setAt(i)}
                className={cn(
                  'h-1.5 rounded-full transition-all',
                  i === at ? 'w-5 bg-accent' : 'w-1.5 bg-[var(--card-3)]',
                )}
              />
            ))}
          </div>
        ) : null}
      </div>
    ),
  };
}

/** The badge: a small "4.9 ★ from 132 reviews" that opens all of them in a new tab. */
function WidgetBadge({
  summary,
  business,
  allHref,
  leaveReviewHref,
}: {
  summary: WidgetSummary;
  business: string;
  allHref: string | null;
  leaveReviewHref: string | null;
}) {
  const head = widgetHeadline(summary);
  const pill =
    'inline-flex max-w-full items-center gap-2.5 rounded-card border border-border bg-card px-4 py-2.5 text-text shadow-1';
  if (!head.line)
    return leaveReviewHref ? (
      <a href={leaveReviewHref} target="_blank" rel="noopener" className={pill}>
        <Star className="size-5 text-amber-400" aria-hidden />
        <span className="text-[14px] font-medium">Be the first to review {business}</span>
      </a>
    ) : null;
  const inside = (
    <>
      {head.average !== null ? (
        <>
          <span className="text-[20px] font-semibold leading-none">{head.average}</span>
          <Stars value={summary.average ?? 0} />
        </>
      ) : (
        <ThumbsUp className="size-5 text-accent-text" aria-hidden />
      )}
      <span className="min-w-0 truncate text-[13px] text-text-2">{head.line}</span>
    </>
  );
  return allHref ? (
    <a
      href={allHref}
      target="_blank"
      rel="noopener"
      className={cn(pill, 'hover:bg-card-2')}
      data-testid="widget-badge"
    >
      {inside}
    </a>
  ) : (
    <span className={pill} data-testid="widget-badge">
      {inside}
    </span>
  );
}

export function ReviewWidgetView({
  layout,
  reviews,
  summary,
  filter,
  business,
  leaveReviewHref,
  allHref = null,
}: {
  layout: ReviewWidgetLayoutName;
  reviews: readonly WidgetViewReview[];
  summary: WidgetSummary;
  /** "Showing reviews 4 stars and up", when it's filtered (core's widgetFilterWords). */
  filter: string | null;
  business: string;
  /** The business's own review page, when the layout has a Leave a review button. */
  leaveReviewHref: string | null;
  /** The badge's link: every review the layout shows, on a page of its own. */
  allHref?: string | null;
}) {
  const { bare } = useFormLook();
  const carousel = useCarousel(reviews, business);
  const spotlight = useSpotlight(reviews, business);
  if (layout === 'badge')
    return (
      <div className="@container p-1" data-testid="review-widget" data-layout={layout}>
        <WidgetBadge
          summary={summary}
          business={business}
          allHref={allHref}
          leaveReviewHref={leaveReviewHref}
        />
      </div>
    );
  const moving = layout === 'carousel' ? carousel : layout === 'spotlight' ? spotlight : null;
  return (
    <section
      className={cn(
        '@container flex w-full flex-col gap-[var(--form-gap,1.5rem)] rounded-card text-text',
        !bare && 'bg-[var(--form-surface)] p-4 @xl:p-6',
      )}
      aria-label={`Reviews of ${business}`}
      data-testid="review-widget"
      data-layout={layout}
    >
      <Top
        summary={summary}
        filter={filter}
        leaveReviewHref={leaveReviewHref}
        extra={moving?.arrows}
      />
      {reviews.length === 0 ? (
        <p
          className="rounded-card border border-dashed border-border-strong p-6 text-center text-[14px] text-text-2"
          data-testid="widget-empty"
        >
          No reviews to show here yet.
        </p>
      ) : moving ? (
        moving.body
      ) : (
        <div
          className={cn(
            'grid gap-3',
            layout === 'grid' && 'items-start @xl:grid-cols-2 @4xl:grid-cols-3',
          )}
        >
          {reviews.map((r) => (
            <ReviewCard key={r.id} review={r} business={business} />
          ))}
        </div>
      )}
    </section>
  );
}

/** The layouts in the order the editor offers them, with their words. */
export const WIDGET_LAYOUTS = (
  [
    'grid',
    'carousel',
    'list',
    'spotlight',
    'badge',
  ] as const satisfies readonly ReviewWidgetLayoutName[]
).map((value) => ({ value, ...REVIEW_WIDGET_LAYOUT_WORDS[value] }));
