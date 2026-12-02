'use client';
/**
 * Make it another size (docs/designstudio.md, "Make it another size"): a copy of this design laid out for a page of
 * another size, picked the way a new design's size is. HandsFreeOS lays the copy out from the design as it's saved
 * now, so what isn't saved yet is saved first. The copy opens in the editor; this design stays as it is.
 */
import { resizeLeavesRoom, samePage } from '@hfos/core/addons/design/resize';
import { pageSizeOf, type DesignUnit } from '@hfos/core/addons/design/sizes';
import { DESIGN_REFUSALS, DESIGN_WORDS } from '@hfos/core/addons/design/words';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { ApiError, apiBrowser, errorMessage, unwrap } from '@/lib/api/client';
import { fieldErrors } from '@/lib/api/field-errors';
import { editorHref } from '../bits';
import { SIZE_START, sizeAsked, sizeMeasured, SizePicker, type SizeTyped } from '../size-picker';

const L = DESIGN_WORDS.resize;

export function ResizeDialog({
  open,
  onOpenChange,
  workspaceId,
  designId,
  size,
  flush,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspaceId: string;
  designId: string;
  /** The size this design is. */
  size: { unit: DesignUnit; width: number; height: number };
  /** Saves what the editor hasn't saved yet. False when it couldn't. */
  flush: () => Promise<boolean>;
}) {
  const router = useRouter();
  // It starts on a ready size this design isn't.
  const start = (): SizeTyped => {
    const asked = sizeMeasured(SIZE_START);
    const same = !!asked && asked.unit === size.unit && samePage(pageSizeOf(asked), pageSizeOf(size));
    return same ? { ...SIZE_START, pick: 'square' } : SIZE_START;
  };
  const [typed, setTyped] = useState<SizeTyped>(start);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Each time it opens it starts over. The design's size doesn't change while it's open.
  const starting = useRef(start);
  starting.current = start;
  useEffect(() => {
    if (!open) return;
    setTyped(starting.current());
    setError(null);
  }, [open]);

  const to = sizeMeasured(typed);
  const same = !!to && to.unit === size.unit && samePage(pageSizeOf(to), pageSizeOf(size));
  const room = !!to && !same && resizeLeavesRoom(pageSizeOf(size), pageSizeOf(to));

  const go = async () => {
    const asked = sizeAsked(typed);
    if ('problem' in asked) {
      setError(asked.problem);
      return;
    }
    if (same) {
      setError(DESIGN_REFUSALS.sameSize);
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
          body: { workspaceId, designId, ...asked.size },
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
              error={error ?? (same ? DESIGN_REFUSALS.sameSize : undefined)}
            />
          </fieldset>
          <p className="text-[13px] leading-snug text-text-2">{L.how}</p>
          {room ? (
            <p
              className="mt-2 rounded-control bg-accent-soft px-3 py-2 text-[13px] leading-snug text-accent-text"
              data-testid="design-resize-room"
            >
              {L.room}
            </p>
          ) : null}
          <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
            <Button variant="ghost" disabled={busy} onClick={() => onOpenChange(false)}>
              {L.cancel}
            </Button>
            <Button type="submit" loading={busy} disabled={same} data-testid="design-resize-go">
              {busy ? L.working : L.confirm}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
