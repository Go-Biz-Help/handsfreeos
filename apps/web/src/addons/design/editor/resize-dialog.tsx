'use client';
/**
 * Change size (docs/designstudio.md, "Change size"): this design laid out for a page of another size, picked the way
 * a new design's size is. It changes the design itself, every page or only the one that's showing, as one change
 * that Undo takes back; or it makes a copy and leaves this one as it is. HandsFreeOS lays a copy out from the design
 * as it's saved now, so what isn't saved yet is saved first, and the copy opens in the editor.
 */
import type { DesignDoc } from '@hfos/core/addons/design/doc';
import { sizingLeavesRoom } from '@hfos/core/addons/design/resize';
import {
  sameMeasure,
  sameSizeKept,
  sizeOnPage,
  sizeWords,
  type DesignSizeKept,
} from '@hfos/core/addons/design/sizes';
import { DESIGN_REFUSALS, DESIGN_WORDS } from '@hfos/core/addons/design/words';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { ApiError, apiBrowser, errorMessage, unwrap } from '@/lib/api/client';
import { fieldErrors } from '@/lib/api/field-errors';
import { cn } from '@/lib/utils';
import { editorHref } from '../bits';
import { SIZE_START, sizeAsked, sizeMeasured, SizePicker, type SizeTyped } from '../size-picker';

const L = DESIGN_WORDS.resize;

/** What gets the new size: every page of this design, only the page that's showing, or a copy. */
export type ResizeWhat = 'all' | 'one' | 'copy';

export function ResizeDialog({
  open,
  onOpenChange,
  workspaceId,
  designId,
  size,
  doc,
  showing,
  start,
  here,
  flush,
  onChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspaceId: string;
  designId: string;
  /** The size of the page that's showing. */
  size: DesignSizeKept;
  /** The drawing as it is, every page saying its size. */
  doc: DesignDoc;
  /** The page that's showing, counted from 0. */
  showing: number;
  /** What it opens on. Only this page, asked of a design with one page, is the design. */
  start: 'all' | 'one';
  /**
   * Whether the design itself can change size. False when the API this editor reached doesn't keep a page's own size
   * yet (an editor a few minutes newer than its API, during a deploy): then only a copy is offered.
   */
  here: boolean;
  /** Saves what the editor hasn't saved yet. False when it couldn't. */
  flush: () => Promise<boolean>;
  /** Changes this design itself: every page, or only the one that's showing. */
  onChange: (to: DesignSizeKept, onlyThisPage: boolean) => void;
}) {
  const router = useRouter();
  const many = doc.pages.length;
  // It starts on a ready size this page isn't.
  const first = (): SizeTyped => {
    const asked = sizeMeasured(SIZE_START);
    return asked && sameMeasure(asked, size) ? { ...SIZE_START, pick: 'square' } : SIZE_START;
  };
  const [typed, setTyped] = useState<SizeTyped>(first);
  const [what, setWhat] = useState<ResizeWhat>(here ? 'all' : 'copy');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Each time it opens it starts over. The design doesn't change while it's open.
  const startOn: ResizeWhat = !here ? 'copy' : many > 1 ? start : 'all';
  const starting = useRef({ first, what: startOn });
  starting.current = { first, what: startOn };
  useEffect(() => {
    if (!open) return;
    setTyped(starting.current.first());
    setWhat(starting.current.what);
    setError(null);
  }, [open]);

  const measured = sizeMeasured(typed);
  const to: DesignSizeKept | null = measured
    ? { sizeKey: typed.pick === 'own' ? null : typed.pick, ...measured }
    : null;
  const only = what === 'one' ? showing : null;
  const asked = doc.pages.filter((_, i) => only === null || i === only);
  // Nothing to do: every page asked about is that size already. A copy the same size all through is the design again.
  const same =
    !!to &&
    asked.every((p) =>
      what === 'copy'
        ? sameMeasure(sizeOnPage(p, size), to)
        : sameSizeKept(sizeOnPage(p, size), to),
    );
  const sameWords =
    what === 'copy'
      ? DESIGN_REFUSALS.sameSize
      : what === 'one'
        ? DESIGN_REFUSALS.samePageSize(showing + 1)
        : DESIGN_REFUSALS.sameSizeHere;
  const room = !!to && !same && sizingLeavesRoom(doc, size, to, only);

  const go = async () => {
    const ask = sizeAsked(typed);
    if ('problem' in ask) {
      setError(ask.problem);
      return;
    }
    if (same || !to) {
      setError(sameWords);
      return;
    }
    if (what !== 'copy') {
      onChange(to, what === 'one');
      toast.success(L.changed(sizeWords(to), what === 'one' ? showing + 1 : null));
      onOpenChange(false);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (!(await flush())) {
        setError(L.unsaved);
        setBusy(false);
        return;
      }
      const made = unwrap(
        await apiBrowser().POST('/v1/commands/design.design.resize', {
          body: { workspaceId, designId, ...ask.size },
        }),
      );
      toast.success(L.done(made.name, made.template));
      onOpenChange(false);
      router.push(editorHref(workspaceId, made.designId));
    } catch (e) {
      const fe = fieldErrors(e);
      const said = fe.width ?? fe.height;
      // What's wrong with the size is said under it; anything else as it came.
      if (said) setError(said);
      else if (e instanceof ApiError && e.rule === 'design_size_same')
        setError(DESIGN_REFUSALS.sameSize);
      else toast.error(errorMessage(e));
      setBusy(false);
    }
  };

  const whats: readonly { key: ResizeWhat; label: string; hint: string }[] = [
    ...(here ? [{ key: 'all' as const, label: L.all(many), hint: L.allHint }] : []),
    ...(here && many > 1
      ? [{ key: 'one' as const, label: L.one(showing + 1), hint: L.oneHint }]
      : []),
    { key: 'copy', label: L.copy, hint: L.copyHint },
  ];

  return (
    <Dialog open={open} onOpenChange={(o) => (busy ? undefined : onOpenChange(o))}>
      <DialogContent
        title={L.title}
        description={L.sub}
        className="max-h-[92dvh] w-[min(840px,calc(100vw-32px))] overflow-y-auto"
      >
        <form
          className="mt-4"
          onSubmit={(e) => {
            e.preventDefault();
            void go();
          }}
        >
          <fieldset disabled={busy}>
            <SizePicker
              value={typed}
              onChange={(next) => {
                setTyped(next);
                setError(null);
              }}
              error={error ?? (same ? sameWords : undefined)}
            />
          </fieldset>
          <fieldset className="mb-4" disabled={busy}>
            <legend className="mb-2 text-[11.5px] font-semibold uppercase tracking-[0.06em] text-text-3">
              {L.what}
            </legend>
            <div
              className={cn('grid gap-2', whats.length > 2 ? 'sm:grid-cols-3' : 'sm:grid-cols-2')}
            >
              {whats.map((w) => (
                <label
                  key={w.key}
                  className={cn(
                    'cursor-pointer rounded-control border px-3 py-2.5 focus-within:ring-[3px] focus-within:ring-ring',
                    what === w.key
                      ? 'border-accent bg-accent-soft'
                      : 'border-border-strong hover:bg-card-2',
                  )}
                >
                  <input
                    type="radio"
                    name="design-resize-what"
                    className="sr-only"
                    checked={what === w.key}
                    onChange={() => {
                      setWhat(w.key);
                      setError(null);
                    }}
                    data-testid={`design-resize-${w.key}`}
                  />
                  <span className="block text-sm font-semibold text-text">{w.label}</span>
                  <span className="block text-[12.5px] leading-snug text-text-2">{w.hint}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <p className="text-[13px] leading-snug text-text-2">{L.how}</p>
          {room ? (
            <p
              className="mt-2 rounded-control bg-accent-soft px-3 py-2 text-[13px] leading-snug text-accent-text"
              data-testid="design-resize-room"
            >
              {what === 'copy' ? L.room : L.roomHere}
            </p>
          ) : null}
          <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
            <Button variant="ghost" disabled={busy} onClick={() => onOpenChange(false)}>
              {L.cancel}
            </Button>
            <Button type="submit" loading={busy} disabled={same} data-testid="design-resize-go">
              {busy ? L.working : what === 'copy' ? L.confirm : L.confirmHere}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
