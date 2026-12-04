'use client';
/**
 * A layout of reviews as it shows on the business's website (HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md part 4): a
 * grid, a carousel, a list, a badge or a spotlight in one spot on a page; or, in a corner of every page, a floating
 * badge that opens the reviews or a pop-up of recent ones (the embedding extras). The public page (/r/<site>/w/<id>)
 * and the editor's preview both draw this, inside a form's design (FormLookFrame), so the preview is what goes live.
 *
 * Honest by design (the owner, 2026-12-04): the top always says the true average and count for the sources shown,
 * and a layout that only shows some stars says so under it. Sizes follow the box it's in (container queries), not
 * the window, so it fits a narrow sidebar on a wide site and the editor's preview the same way.
 */
import {
  isCornerLayout,
  REVIEW_WIDGET_LAYOUT_WORDS,
  widgetHeadline,
  type ReviewSourceName,
  type ReviewWidgetCornerName,
  type ReviewWidgetLayoutName,
  type WidgetSummary,
} from '@hfos/core';
import { ChevronLeft, ChevronRight, Star, ThumbsDown, ThumbsUp, X } from 'lucide-react';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { buttonClassName } from '@/components/ui/button';
import { useFormLook } from '@/components/forms/form-look';
import { REVIEW_FLOAT_MESSAGE } from '@/lib/reviews/float-script';
import { cn } from '@/lib/utils';

/**
 * Counts a click through a layout on a website: Leave a review, a review on Google or Facebook, opening a badge. The
 * public page sets it (widget-counts.tsx); the editor's preview counts nothing.
 */
export const WidgetClickContext = createContext<() => void>(() => undefined);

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
  const clicked = useContext(WidgetClickContext);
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
                    onClick={clicked}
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
  const clicked = useContext(WidgetClickContext);
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener"
      className={buttonClassName({ size: 'sm' })}
      data-form-action=""
      data-testid="widget-leave-review"
      onClick={clicked}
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
  const clicked = useContext(WidgetClickContext);
  const head = widgetHeadline(summary);
  const pill =
    'inline-flex max-w-full items-center gap-2.5 rounded-card border border-border bg-card px-4 py-2.5 text-text shadow-1';
  if (!head.line)
    return leaveReviewHref ? (
      <a href={leaveReviewHref} target="_blank" rel="noopener" className={pill} onClick={clicked}>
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
      onClick={clicked}
    >
      {inside}
    </a>
  ) : (
    <span className={pill} data-testid="widget-badge">
      {inside}
    </span>
  );
}

/** The open reviews of a floating badge or a pop-up: the true average and count, and every review it shows. */
function CornerPanel({
  reviews,
  summary,
  filter,
  business,
  leaveReviewHref,
  onClose,
  framed,
}: {
  reviews: readonly WidgetViewReview[];
  summary: WidgetSummary;
  filter: string | null;
  business: string;
  leaveReviewHref: string | null;
  onClose: () => void;
  framed: boolean;
}) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => close.current?.focus(), []);
  return (
    <div
      role="dialog"
      aria-label={`Reviews of ${business}`}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
      className={cn(
        'flex flex-col overflow-hidden rounded-card border border-border bg-[var(--bg)] text-left text-text shadow-3',
        framed ? 'h-full w-full' : 'h-[420px] w-[360px] max-w-full',
      )}
      data-testid="widget-corner-panel"
    >
      <div className="flex items-start gap-2 border-b border-border p-4">
        <div className="min-w-0 flex-1">
          <Top summary={summary} filter={filter} leaveReviewHref={leaveReviewHref} />
        </div>
        <button
          ref={close}
          type="button"
          onClick={onClose}
          aria-label="Close the reviews"
          className="flex size-8 shrink-0 items-center justify-center rounded-full text-text-2 hover:bg-card-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          data-testid="widget-corner-close"
        >
          <X className="size-4" aria-hidden />
        </button>
      </div>
      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        {reviews.length ? (
          reviews.map((r) => <ReviewCard key={r.id} review={r} business={business} />)
        ) : (
          <p className="text-center text-[14px] text-text-2">No reviews to show here yet.</p>
        )}
      </div>
    </div>
  );
}

/** One recent review, small, for the pop-up: who, the stars, the start of what they said, and the true average. */
function PopupCard({
  review,
  summary,
  onOpen,
  onClose,
  onHold,
}: {
  review: WidgetViewReview;
  summary: WidgetSummary;
  onOpen: () => void;
  onClose: () => void;
  onHold: (held: boolean) => void;
}) {
  const head = widgetHeadline(summary);
  const source = SOURCE[review.provider];
  const words = review.body?.trim() ?? '';
  return (
    <div
      className="relative w-[300px] max-w-full rounded-card border border-border bg-card text-left text-text shadow-3"
      onMouseEnter={() => onHold(true)}
      onMouseLeave={() => onHold(false)}
      onFocus={() => onHold(true)}
      onBlur={() => onHold(false)}
      data-testid="widget-popup"
    >
      <button
        type="button"
        onClick={onOpen}
        aria-haspopup="dialog"
        className="block w-full rounded-card p-3.5 pr-10 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
      >
        <span className="flex items-center gap-2.5">
          <Avatar review={review} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[14px] font-medium">
              {review.authorName?.trim() || 'A customer'}
            </span>
            <span className="flex items-center gap-1.5 text-[12px] text-text-3">
              {review.rating !== null ? (
                <Stars value={review.rating} size="sm" />
              ) : review.sentiment === 'positive' ? (
                'Recommends'
              ) : (
                'Doesn’t recommend'
              )}
              {source ? <span>on {source}</span> : null}
            </span>
          </span>
        </span>
        {words ? (
          <span className="mt-2 line-clamp-3 block text-[13px] leading-relaxed">“{words}”</span>
        ) : null}
        {head.line ? (
          <span className="mt-2 block text-[11.5px] text-text-3" data-testid="widget-popup-summary">
            {head.average !== null ? `${head.average} ★ ` : ''}
            {head.line}
          </span>
        ) : null}
      </button>
      <button
        type="button"
        onClick={onClose}
        aria-label="Close"
        className="absolute right-1.5 top-1.5 flex size-8 items-center justify-center rounded-full text-text-3 hover:bg-card-2 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
        data-testid="widget-popup-close"
      >
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}

/**
 * A floating badge or a pop-up, in a corner. On the business's site (`framed`, in the frame lib/reviews/float-script.ts
 * fixes to the corner) it says how big it is whenever that changes, so the frame is just that size and the rest of
 * the page stays clickable; the pop-up waits a few seconds before it shows, and once closed it's gone for the visit.
 * In the editor's preview it sits in the corner of a stand-in page instead.
 */
function CornerWidget({
  layout,
  corner,
  reviews,
  summary,
  filter,
  business,
  leaveReviewHref,
  framed,
}: {
  layout: 'floating' | 'popup';
  corner: ReviewWidgetCornerName;
  reviews: readonly WidgetViewReview[];
  summary: WidgetSummary;
  filter: string | null;
  business: string;
  leaveReviewHref: string | null;
  framed: boolean;
}) {
  const clicked = useContext(WidgetClickContext);
  const [open, setOpen] = useState(false);
  const [closed, setClosed] = useState(false);
  const [ready, setReady] = useState(!framed || layout !== 'popup');
  const [at, setAt] = useState(0);
  const [held, setHeld] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const n = reviews.length;
  const head = widgetHeadline(summary);

  // On the site, the pop-up waits a moment, so it isn't the first thing in a visitor's face.
  useEffect(() => {
    if (ready) return;
    const t = window.setTimeout(() => setReady(true), 3000);
    return () => window.clearTimeout(t);
  }, [ready]);
  // The next recent review every 8 seconds, unless it's being read or the visitor prefers things still.
  useEffect(() => {
    if (layout !== 'popup' || open || held || n < 2) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = window.setInterval(() => setAt((i) => (i + 1) % n), 8000);
    return () => window.clearInterval(t);
  }, [layout, open, held, n]);
  // In the site's corner frame: its size, its corner, and whether it was closed, whenever any changes.
  useEffect(() => {
    if (!framed || window.parent === window) return;
    const el = root.current;
    const send = () => {
      const box = el?.getBoundingClientRect();
      window.parent.postMessage(
        {
          type: REVIEW_FLOAT_MESSAGE,
          width: open ? 400 : Math.ceil(box?.width ?? 0),
          height: open ? 640 : Math.ceil(box?.height ?? 0),
          corner,
          closed,
        },
        '*',
      );
    };
    send();
    if (!el || open || closed) return;
    const observer = new ResizeObserver(send);
    observer.observe(el);
    void document.fonts?.ready.then(send);
    return () => observer.disconnect();
  }, [framed, open, closed, ready, at, corner]);

  const openReviews = () => {
    setOpen(true);
    clicked();
  };
  const shown = reviews[Math.min(at, n - 1)];
  let inside: ReactNode = null;
  if (open)
    inside = (
      <CornerPanel
        reviews={reviews}
        summary={summary}
        filter={filter}
        business={business}
        leaveReviewHref={leaveReviewHref}
        onClose={() => setOpen(false)}
        framed={framed}
      />
    );
  else if (layout === 'floating')
    inside = head.line ? (
      <button
        type="button"
        onClick={openReviews}
        aria-haspopup="dialog"
        className="inline-flex items-center gap-2.5 whitespace-nowrap rounded-card border border-border bg-card px-4 py-2.5 text-text shadow-3 hover:bg-card-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
        data-testid="widget-floating-badge"
      >
        {head.average !== null ? (
          <>
            <span className="text-[18px] font-semibold leading-none">{head.average}</span>
            <Stars value={summary.average ?? 0} size="sm" />
          </>
        ) : (
          <ThumbsUp className="size-5 text-accent-text" aria-hidden />
        )}
        <span className="text-[13px] text-text-2">{head.line}</span>
      </button>
    ) : (
      <WidgetBadge
        summary={summary}
        business={business}
        allHref={null}
        leaveReviewHref={leaveReviewHref}
      />
    );
  else if (ready && !closed && shown)
    inside = (
      <PopupCard
        key={shown.id}
        review={shown}
        summary={summary}
        onOpen={openReviews}
        onClose={() => setClosed(true)}
        onHold={setHeld}
      />
    );

  if (framed)
    return (
      <div
        ref={root}
        className={cn(
          'fixed bottom-0 p-2',
          open ? 'inset-x-0 top-0' : 'w-max',
          corner === 'left' ? 'left-0' : 'right-0',
        )}
        data-testid="review-widget"
        data-layout={layout}
      >
        {inside}
      </div>
    );
  // The editor's preview: a stand-in page, with it in its corner.
  return (
    <div
      className="@container relative min-h-[480px] w-full"
      data-testid="review-widget"
      data-layout={layout}
    >
      <div className="mx-auto max-w-[520px] space-y-3 px-6 pt-8 opacity-60" aria-hidden>
        <div className="h-5 w-1/2 rounded bg-[var(--card-3)]" />
        <div className="h-3 w-full rounded bg-[var(--card-3)]" />
        <div className="h-3 w-5/6 rounded bg-[var(--card-3)]" />
        <div className="h-3 w-2/3 rounded bg-[var(--card-3)]" />
      </div>
      <div
        className={cn(
          'absolute bottom-3 max-w-[calc(100%-24px)]',
          corner === 'left' ? 'left-3' : 'right-3',
        )}
      >
        {inside ??
          (closed ? (
            <button
              type="button"
              className="text-[13px] font-medium text-accent-text"
              onClick={() => setClosed(false)}
              data-testid="widget-popup-again"
            >
              Closed. Visitors don’t see it again until their next visit. Show it again here
            </button>
          ) : (
            <p className="text-[13px] text-text-3">No reviews to pop up yet.</p>
          ))}
      </div>
    </div>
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
  corner = 'right',
  framed = false,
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
  /** Which corner a floating badge or a pop-up sits in. */
  corner?: ReviewWidgetCornerName;
  /** In the frame lib/reviews/float-script.ts fixes to a corner of the business's site, rather than the preview. */
  framed?: boolean;
}) {
  const { bare } = useFormLook();
  const carousel = useCarousel(reviews, business);
  const spotlight = useSpotlight(reviews, business);
  if (layout === 'floating' || layout === 'popup')
    return (
      <CornerWidget
        layout={layout}
        corner={corner}
        reviews={reviews}
        summary={summary}
        filter={filter}
        business={business}
        leaveReviewHref={leaveReviewHref}
        framed={framed}
      />
    );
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
    'floating',
    'popup',
  ] as const satisfies readonly ReviewWidgetLayoutName[]
).map((value) => ({ value, corner: isCornerLayout(value), ...REVIEW_WIDGET_LAYOUT_WORDS[value] }));
