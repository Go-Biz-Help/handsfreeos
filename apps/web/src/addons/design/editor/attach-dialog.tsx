'use client';
/**
 * Put on a customer (docs/designstudio.md, "A design on a customer"): the design as a file on a customer's or a
 * company's page, under Files and on the timeline. HandsFreeOS draws the file from the design as it's saved now, so
 * what isn't saved yet is saved first. The design itself stays where it is.
 */
import { DESIGN_FILE_KINDS, type DesignFileKind } from '@hfos/core/addons/design/doc';
import { DESIGN_WORDS } from '@hfos/core/addons/design/words';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { RecordPicker, type PickedRecord } from '@/components/crm/record-picker';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { apiBrowser, errorMessage, unwrap } from '@/lib/api/client';
import { cn } from '@/lib/utils';

const L = DESIGN_WORDS.attach;

export function AttachDialog({
  open,
  onOpenChange,
  workspaceId,
  designId,
  name,
  pages,
  blanks,
  flush,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspaceId: string;
  designId: string;
  name: string;
  /** How many pages the design has. */
  pages: number;
  /** Whether its words hold a blank for a customer's details. */
  blanks: boolean;
  /** Saves what the editor hasn't saved yet. False when it couldn't. */
  flush: () => Promise<boolean>;
}) {
  const [on, setOn] = useState<PickedRecord | null>(null);
  const [kind, setKind] = useState<DesignFileKind>('pdf');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setOn(null);
    setKind('pdf');
    setError(null);
  }, [open]);

  const go = async () => {
    if (!on) {
      setError(L.pickFirst);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (!(await flush())) {
        setError(L.unsaved);
        return;
      }
      const out = unwrap(
        await apiBrowser().POST('/v1/commands/design.design.attach', {
          body: { workspaceId, designId, recordType: on.kind, recordId: on.id, kind },
        }),
      );
      toast.success(L.asked(out.fileName, out.onName));
      onOpenChange(false);
    } catch (e) {
      setError(errorMessage(e) || L.failed);
    } finally {
      setBusy(false);
    }
  };

  const hints: Readonly<Record<DesignFileKind, string>> = {
    pdf: L.pdfHint(pages),
    png: L.pngHint(pages),
  };

  return (
    <Dialog open={open} onOpenChange={(o) => (busy ? undefined : onOpenChange(o))}>
      <DialogContent title={L.title} description={L.sub(name)}>
        <Field label={L.who} htmlFor="design-attach-who" error={error} className="mt-4">
          <RecordPicker
            workspaceId={workspaceId}
            value={on}
            onChange={(r) => {
              setOn(r);
              setError(null);
            }}
            id="design-attach-who"
            addNew={false}
          />
        </Field>
        {blanks ? (
          <p
            className="mt-2 text-[12.5px] leading-snug text-text-3"
            data-testid="design-attach-blanks"
          >
            {L.blanks}
          </p>
        ) : null}
        <fieldset className="mt-4" disabled={busy}>
          <legend className="mb-2 text-[13px] font-medium text-text">{L.kind}</legend>
          <div className="grid grid-cols-2 gap-2">
            {DESIGN_FILE_KINDS.map((k) => (
              <label
                key={k}
                className={cn(
                  'cursor-pointer rounded-control border px-3 py-2.5 focus-within:ring-[3px] focus-within:ring-ring',
                  kind === k
                    ? 'border-accent bg-accent-soft'
                    : 'border-border-strong hover:bg-card-2',
                )}
              >
                <input
                  type="radio"
                  name="design-attach-kind"
                  className="sr-only"
                  checked={kind === k}
                  onChange={() => setKind(k)}
                  data-testid={`design-attach-${k}`}
                />
                <span className="block text-sm font-semibold text-text">{L[k]}</span>
                <span className="block text-[12.5px] leading-snug text-text-2">{hints[k]}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="mt-5 flex justify-end">
          <Button
            loading={busy}
            disabled={busy}
            onClick={() => void go()}
            data-testid="design-attach-go"
          >
            {busy ? L.working : L.go}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
