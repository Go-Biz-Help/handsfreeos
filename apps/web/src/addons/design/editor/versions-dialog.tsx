'use client';
/**
 * Earlier versions (docs/designstudio.md, "Earlier versions"): a design as it was, the newest first. Pick one to see
 * it, drawn from the same drawing code as everything else, and bring it back: it takes the place of what's there now,
 * which is kept as a version first, so nothing is lost by looking back.
 */
import { DESIGN_LIMITS, type DesignDoc } from '@hfos/core/addons/design/doc';
import type { PageSize } from '@hfos/core/addons/design/layout';
import { withSizesSaid } from '@hfos/core/addons/design/resize';
import { pageSizeOf, pageSizeOn } from '@hfos/core/addons/design/sizes';
import { agoWords, DESIGN_WORDS } from '@hfos/core/addons/design/words';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { apiBrowser, errorMessage, unwrap } from '@/lib/api/client';
import { cn } from '@/lib/utils';
import { DesignPicture } from '../bits';
import { drawSmall } from '../draw';
import type { DesignVersion } from '../types';
import { noteClipFiles } from './clip-files';

const L = DESIGN_WORDS.versions;

export function VersionsDialog({
  open,
  onOpenChange,
  workspaceId,
  designId,
  name,
  page,
  timeZone,
  flush,
  onRestored,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspaceId: string;
  designId: string;
  name: string;
  page: PageSize;
  timeZone: string;
  /** Saves what the editor hasn't saved yet. False when it couldn't. */
  flush: () => Promise<boolean>;
  /** An earlier version came back: the design's drawing, every page saying its size, and its revision now. */
  onRestored: (back: { doc: DesignDoc; revision: number }) => void;
}) {
  const [list, setList] = useState<DesignVersion[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [pictures, setPictures] = useState<Record<string, string | 'failed'>>({});
  /** Each drawn version's first page, which may not be the size the page showing is. */
  const [shapes, setShapes] = useState<Record<string, PageSize>>({});
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => new Date());

  // Read when the list loads, never a reason to load it again.
  const flushNow = useRef(flush);
  flushNow.current = flush;

  useEffect(() => {
    if (!open) return;
    let on = true;
    setList(null);
    setFailed(false);
    setPickedId(null);
    setPictures({});
    setShapes({});
    setNow(new Date());
    void (async () => {
      try {
        // What isn't saved yet is saved first: that save is what keeps the drawing as it was left, so a change made
        // a moment ago would otherwise open a list without it. A save that can't be made still lists what's kept.
        await flushNow.current().catch(() => false);
        if (!on) return;
        const got = unwrap(
          await apiBrowser().POST('/v1/queries/design.version.list', {
            body: { workspaceId, designId },
          }),
        );
        if (!on) return;
        setList(got.versions);
        setPickedId(got.versions[0]?.id ?? null);
      } catch {
        if (on) setFailed(true);
      }
    })();
    return () => {
      on = false;
    };
  }, [open, workspaceId, designId]);

  // The one that's picked, drawn: its first page, as a small picture.
  useEffect(() => {
    if (!open || !pickedId || pictures[pickedId]) return;
    let on = true;
    void (async () => {
      try {
        const got = unwrap(
          await apiBrowser().POST('/v1/queries/design.version.get', {
            body: { workspaceId, designId, versionId: pickedId },
          }),
        );
        // Where the clips it had are kept, for its small picture here and for the page if it's brought back.
        noteClipFiles(got.clipFiles ?? []);
        const doc = got.doc as unknown as DesignDoc;
        // A page of it that says no size is the design's size as it is now.
        const design = pageSizeOf(got);
        const first = pageSizeOn(doc.pages[0], design);
        if (on) setShapes((s) => ({ ...s, [pickedId]: first }));
        const picture = await drawSmall(doc, design);
        if (on) setPictures((p) => ({ ...p, [pickedId]: picture }));
      } catch {
        if (on) setPictures((p) => ({ ...p, [pickedId]: 'failed' }));
      }
    })();
    return () => {
      on = false;
    };
  }, [open, pickedId, pictures, workspaceId, designId]);

  const picked = list?.find((v) => v.id === pickedId) ?? null;
  const picture = pickedId ? pictures[pickedId] : undefined;

  const restore = async () => {
    if (!picked) return;
    setBusy(true);
    try {
      // What's on the page now is kept as a version first, so it has to be saved first.
      if (!(await flush())) {
        toast.error(L.unsaved);
        return;
      }
      const back = unwrap(
        await apiBrowser().POST('/v1/commands/design.version.restore', {
          body: { workspaceId, designId, versionId: picked.id },
        }),
      );
      onRestored({
        doc: withSizesSaid(back.doc as unknown as DesignDoc, {
          sizeKey: back.sizeKey,
          unit: back.unit,
          width: back.width,
          height: back.height,
        }),
        revision: back.revision,
      });
      toast.success(L.restored(name));
      onOpenChange(false);
    } catch (e) {
      toast.error(errorMessage(e) || L.failed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => (busy ? undefined : onOpenChange(o))}>
      <DialogContent
        title={L.title}
        description={L.sub(name)}
        className="w-[min(680px,calc(100vw-32px))]"
      >
        {failed ? (
          <p className="mt-4 text-sm text-danger-text" role="alert">
            {L.loadFailed}
          </p>
        ) : !list ? (
          <p className="mt-4 text-sm text-text-2" role="status">
            {L.loading}
          </p>
        ) : !list.length ? (
          <div className="mt-4 rounded-control border border-border bg-card-2 px-4 py-6 text-center">
            <p className="text-sm font-semibold text-text">{L.emptyTitle}</p>
            <p className="mt-1 text-[13px] text-text-2">{L.empty}</p>
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-[minmax(0,1fr)_240px] gap-4">
            <ul
              aria-label={L.listLabel}
              className="max-h-[340px] space-y-1 overflow-y-auto pr-1"
              data-testid="design-version-list"
            >
              {list.map((v) => (
                <li key={v.id}>
                  <button
                    type="button"
                    onClick={() => setPickedId(v.id)}
                    aria-pressed={v.id === pickedId}
                    disabled={busy}
                    className={cn(
                      'w-full rounded-control border px-3 py-2 text-left focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
                      v.id === pickedId
                        ? 'border-accent bg-accent-soft'
                        : 'border-transparent hover:bg-card-2',
                    )}
                    data-testid="design-version"
                  >
                    <span className="block text-sm font-medium text-text">
                      {agoWords(new Date(v.savedAt), now, timeZone)} · {L.by(v.savedBy)}
                    </span>
                    <span className="block text-[12.5px] text-text-2">
                      {L.whys[v.why]}
                      {v.pages > 1 ? ` · ${L.pages(v.pages)}` : ''}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <div>
              <DesignPicture
                width={(pickedId ? shapes[pickedId] : null)?.width ?? page.width}
                height={(pickedId ? shapes[pickedId] : null)?.height ?? page.height}
                picture={picture && picture !== 'failed' ? picture : null}
                empty={picture === 'failed' ? L.drawFailed : L.drawing}
                className="rounded-control"
              />
            </div>
          </div>
        )}
        <div className="mt-5 flex items-center justify-between gap-3">
          <p className="text-[12.5px] text-text-3">{L.kept(DESIGN_LIMITS.versions)}</p>
          <Button
            loading={busy}
            disabled={busy || !picked}
            onClick={() => void restore()}
            data-testid="design-version-restore"
          >
            {busy ? L.restoring : L.restore}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
