'use client';
/**
 * Reviews → On your website (HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md part 4): the business's layouts of reviews,
 * each opening its editor, a New layout button, and the ones taken down, to put back.
 */
import { REVIEW_WIDGET_LAYOUT_WORDS } from '@hfos/core';
import { ChevronRight, LayoutGrid, Plus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { apiBrowser, errorMessage, unwrap } from '@/lib/api/client';
import type { ReviewWidgetRowOut } from '@/lib/api/types';

/** "1,204 views, 37 clicks", over the last 30 days. */
const seenWords = (seen: { views: number; clicks: number }) =>
  `${seen.views.toLocaleString('en-US')} ${seen.views === 1 ? 'view' : 'views'}, ${seen.clicks.toLocaleString('en-US')} ${seen.clicks === 1 ? 'click' : 'clicks'} in 30 days`;

/** Where a layout shows, as a person reads it: its first site, or that it's on none yet. */
function sitesWords(origins: readonly string[]): string {
  const hosts = [
    ...new Set(
      origins.map((o) => {
        try {
          return new URL(o).host.replace(/^www\./, '');
        } catch {
          return o;
        }
      }),
    ),
  ];
  if (!hosts.length) return 'Not on a website yet';
  return hosts.length === 1 ? `On ${hosts[0]}` : `On ${hosts[0]} and ${hosts.length - 1} more`;
}

export function ReviewWebsiteCard({
  workspaceId,
  widgets,
  canManage,
}: {
  workspaceId: string;
  widgets: readonly ReviewWidgetRowOut[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [showDown, setShowDown] = useState(false);
  const live = widgets.filter((w) => !w.archivedAt);
  const down = widgets.filter((w) => w.archivedAt);
  const base = `/app/w/${workspaceId}/reviews/website`;

  async function create() {
    setBusy('new');
    try {
      const out = unwrap(
        await apiBrowser().POST('/v1/commands/review_widget.create', {
          body: {
            workspaceId,
            name: live.length
              ? `Reviews on my website ${live.length + 1}`
              : 'Reviews on my website',
            layout: 'grid',
          },
        }),
      );
      router.push(`${base}/${out.widgetId}`);
    } catch (e) {
      toast.error(errorMessage(e));
      setBusy(null);
    }
  }

  async function putBack(id: string) {
    setBusy(id);
    try {
      unwrap(
        await apiBrowser().POST('/v1/commands/review_widget.archive', {
          body: { workspaceId, widgetId: id, archived: false },
        }),
      );
      toast.success('Back on your website, wherever its code is pasted.');
      router.refresh();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card className="space-y-3 p-4" data-testid="review-website-card">
      <div className="flex items-start gap-3">
        <LayoutGrid className="mt-0.5 size-5 shrink-0 text-text-3" strokeWidth={1.75} />
        <div className="min-w-0 flex-1">
          <h2 className="text-[14px] font-medium text-text">On your website</h2>
          <p className="mt-0.5 text-[12.5px] text-text-3">
            Show your reviews on your own site: a grid, a carousel, a list, a spotlight or a small
            badge, or a floating badge or pop-up in a corner of every page, in your colours. The
            average and count shown are always the true ones.
          </p>
        </div>
        {canManage ? (
          <Button
            size="sm"
            variant="secondary"
            loading={busy === 'new'}
            onClick={() => void create()}
            data-testid="review-website-new"
          >
            <Plus className="size-4" aria-hidden />
            New layout
          </Button>
        ) : null}
      </div>
      {live.length ? (
        <ul className="divide-y divide-border rounded-control border border-border">
          {live.map((w) => (
            <li key={w.id}>
              <Link
                href={`${base}/${w.id}`}
                className="flex items-center gap-3 px-3 py-2.5 hover:bg-card-2"
                data-testid="review-website-row"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13.5px] font-medium">{w.name}</span>
                  <span className="block truncate text-[12.5px] text-text-3">
                    {REVIEW_WIDGET_LAYOUT_WORDS[w.layout].label} · {sitesWords(w.embedOrigins)}
                    {w.seen.views ? ` · ${seenWords(w.seen)}` : ''}
                  </span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-text-3" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      {down.length ? (
        <div>
          <button
            type="button"
            className="text-[12.5px] font-medium text-text-2 hover:text-text"
            onClick={() => setShowDown((v) => !v)}
            aria-expanded={showDown}
          >
            {showDown ? 'Hide' : 'Show'} the {down.length === 1 ? 'one' : down.length} taken down
          </button>
          {showDown ? (
            <ul className="mt-2 flex flex-col gap-1.5">
              {down.map((w) => (
                <li key={w.id} className="flex items-center gap-3 text-[13px]">
                  <span className="min-w-0 flex-1 truncate text-text-2">{w.name}</span>
                  {canManage ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      loading={busy === w.id}
                      onClick={() => void putBack(w.id)}
                    >
                      Put back
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </Card>
  );
}
