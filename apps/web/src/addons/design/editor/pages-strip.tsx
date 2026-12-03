'use client';
/**
 * A design's pages, in a strip under the page (docs/designstudio.md, "Pages"): both sides of a card, a carousel's
 * slides, a newsletter's pages. Click one to work on it; add, copy, move and remove from the buttons beside them. Each
 * shows a small picture of itself, drawn from the same drawing as everything else, a moment after it changes.
 */
import { DESIGN_LIMITS, type DesignDoc, type DesignPage } from '@hfos/core/addons/design/doc';
import type { PageSize } from '@hfos/core/addons/design/layout';
import { pageSizeOn } from '@hfos/core/addons/design/sizes';
import { DESIGN_WORDS } from '@hfos/core/addons/design/words';
import { ChevronLeft, ChevronRight, Copy, Plus, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { srcOf } from './src';
import { drawFile } from './stage';

const W = DESIGN_WORDS.editor.pages;

/** How tall a page's small picture is in the strip, in pixels, and how sharp it's drawn. */
const TILE = 52;
const SHARP = 2;
/** How long a page is left alone after a change before its small picture is drawn again. */
const DRAW_AFTER_MS = 500;

export interface PagesActions {
  show(pageId: string): void;
  add(): void;
  copy(): void;
  remove(): void;
  move(by: -1 | 1): void;
}

export function PagesStrip({
  doc,
  page,
  showing,
  fontsTick,
  actions,
}: {
  doc: DesignDoc;
  /** The design's page: what a page that says no size of its own is. Each is shown in its own shape. */
  page: PageSize;
  /** Which page is showing, counted from 0. */
  showing: number;
  /** One more whenever fonts arrive, so the pictures are drawn again in them. */
  fontsTick: number;
  actions: PagesActions;
}) {
  const many = doc.pages.length;
  const full = many >= DESIGN_LIMITS.pages;
  return (
    <div
      className="flex h-[84px] flex-none items-center gap-2 border-t border-border bg-card px-3"
      data-testid="design-pages"
    >
      <ol
        aria-label={W.label}
        className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto py-2 pl-0.5"
      >
        {doc.pages.map((p, i) => (
          <li key={p.id} className="flex-none">
            <button
              type="button"
              onClick={() => actions.show(p.id)}
              aria-label={W.of(i + 1, many)}
              aria-current={i === showing ? 'page' : undefined}
              className={cn(
                'group flex flex-col items-center gap-1 rounded-[6px] p-1 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
                i === showing ? 'bg-accent-soft' : 'hover:bg-card-2',
              )}
              data-testid={`design-page-${i + 1}`}
            >
              <PageThumb page={p} size={page} fontsTick={fontsTick} picked={i === showing} />
              <span
                className={cn(
                  'text-[11px] leading-none tabular-nums',
                  i === showing ? 'font-semibold text-accent-text' : 'text-text-3',
                )}
              >
                {i + 1}
              </span>
            </button>
          </li>
        ))}
      </ol>
      <div className="flex flex-none items-center gap-0.5">
        {many > 1 ? (
          <>
            <StripButton
              label={W.earlier}
              disabled={showing === 0}
              onClick={() => actions.move(-1)}
              testId="design-page-earlier"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden />
            </StripButton>
            <StripButton
              label={W.later}
              disabled={showing >= many - 1}
              onClick={() => actions.move(1)}
              testId="design-page-later"
            >
              <ChevronRight className="h-4 w-4" aria-hidden />
            </StripButton>
          </>
        ) : null}
        <StripButton
          label={W.copy}
          disabled={full}
          onClick={actions.copy}
          testId="design-page-copy"
        >
          <Copy className="h-4 w-4" aria-hidden />
        </StripButton>
        {many > 1 ? (
          <StripButton label={W.remove} onClick={actions.remove} testId="design-page-remove">
            <Trash2 className="h-4 w-4" aria-hidden />
          </StripButton>
        ) : null}
        <button
          type="button"
          onClick={actions.add}
          aria-disabled={full}
          title={full ? W.full(DESIGN_LIMITS.pages) : undefined}
          className={cn(
            'ml-1 flex h-8 items-center gap-1.5 rounded-control border border-border-strong px-2.5 text-[13px] font-medium text-text hover:bg-card-2 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
            full && 'opacity-50',
          )}
          data-testid="design-page-add"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden />
          {W.add}
        </button>
      </div>
    </div>
  );
}

/** One page's small picture: its paper's own color at once, and the page drawn on it a moment after it changes. */
function PageThumb({
  page,
  size: design,
  fontsTick,
  picked,
}: {
  page: DesignPage;
  size: PageSize;
  fontsTick: number;
  picked: boolean;
}) {
  const [picture, setPicture] = useState<string | null>(null);
  // Its own size, when it says one.
  const own = pageSizeOn(page, design);
  const size = useMemo(() => ({ width: own.width, height: own.height }), [own.width, own.height]);
  useEffect(() => {
    let on = true;
    const t = window.setTimeout(
      () => {
        const scale = (TILE * SHARP) / Math.max(size.width, size.height);
        void drawFile({ v: 1, pages: [page] }, size, srcOf, {
          scale,
          type: 'image/jpeg',
          quality: 0.7,
        }).then(
          (file) => {
            if (!on) return;
            const url = URL.createObjectURL(file.blob);
            setPicture((was) => {
              if (was) URL.revokeObjectURL(was);
              return url;
            });
          },
          // A picture on it didn't load: its paper's color stands in.
          () => undefined,
        );
      },
      picture ? DRAW_AFTER_MS : 0,
    );
    return () => {
      on = false;
      window.clearTimeout(t);
    };
    // Drawn again when the page changes or its fonts arrive; `picture` only says whether it's the first time.
  }, [page, size, fontsTick]);
  useEffect(
    () => () => {
      setPicture((was) => {
        if (was) URL.revokeObjectURL(was);
        return null;
      });
    },
    [],
  );
  // In its own shape: as tall as the strip's tiles, or as wide as a wide one may be.
  const fit = Math.min((TILE * 1.35) / size.width, TILE / size.height);
  const w = size.width * fit;
  const h = size.height * fit;
  return (
    <span
      className={cn(
        'block overflow-hidden rounded-[2px] ring-1',
        picked ? 'ring-2 ring-accent' : 'ring-black/10',
      )}
      style={{
        width: Math.max(18, w),
        height: Math.max(14, Math.min(TILE, h)),
        background: page.background,
      }}
    >
      {picture ? (
        <img src={picture} alt="" className="h-full w-full object-cover" draggable={false} />
      ) : null}
    </span>
  );
}

function StripButton({
  label,
  disabled,
  onClick,
  testId,
  children,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  testId: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="flex h-8 w-8 items-center justify-center rounded-control text-text-2 hover:bg-card-2 hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40"
      data-testid={testId}
    >
      {children}
    </button>
  );
}
