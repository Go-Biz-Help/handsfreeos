'use client';
/**
 * Download (docs/designstudio.md, "Getting a file"): the design as a PNG or a JPG, drawn in the browser from the
 * same drawing the editor shows, so the file matches the screen. A design to post comes out at its own pixels; one to
 * print at up to 300 dots an inch. Save to Your pictures keeps it in the business's library, where a campaign email,
 * a form or a booking page can use it.
 */
import { fontsIn, type DesignDoc } from '@hfos/core/addons/design/doc';
import type { PageSize } from '@hfos/core/addons/design/layout';
import { DOWNLOAD_DPI, downloadSizeOf, type DesignMeasure } from '@hfos/core/addons/design/sizes';
import { DESIGN_WORDS, designFileName } from '@hfos/core/addons/design/words';
import { PICTURE_MAX_SIDE } from '@hfos/core';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { pictureActions } from '@/lib/picture-actions';
import { cn } from '@/lib/utils';
import { fontsReady } from './fonts';
import { srcOf } from './src';
import { drawFile } from './stage';

const L = DESIGN_WORDS.download;
type Kind = 'png' | 'jpg';

export function DownloadDialog({
  open,
  onOpenChange,
  workspaceId,
  name,
  size,
  sizeWords,
  page,
  doc,
  canKeep,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspaceId: string;
  name: string;
  size: DesignMeasure;
  /** "Flyer · 8.5 × 11 in". */
  sizeWords: string;
  page: PageSize;
  doc: DesignDoc;
  /** Whether the person may add to Your pictures. */
  canKeep: boolean;
}) {
  const [kind, setKind] = useState<Kind>('png');
  const [busy, setBusy] = useState<'download' | 'keep' | null>(null);
  const out = downloadSizeOf(size);

  const download = async () => {
    setBusy('download');
    try {
      await fontsReady(fontsIn(doc));
      const file = await drawFile(doc, page, srcOf, {
        scale: out.scale,
        type: kind === 'png' ? 'image/png' : 'image/jpeg',
        ...(kind === 'jpg' ? { quality: 0.92 } : {}),
      });
      const fileName = designFileName(name, kind);
      const url = URL.createObjectURL(file.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
      toast.success(L.done(fileName));
      onOpenChange(false);
    } catch {
      toast.error(L.failed);
    } finally {
      setBusy(null);
    }
  };

  const keep = async () => {
    setBusy('keep');
    try {
      await fontsReady(fontsIn(doc));
      // The library keeps a copy at most this many pixels on its longer side, so nothing bigger is sent.
      const scale = Math.min(out.scale, PICTURE_MAX_SIDE / Math.max(page.width, page.height));
      const file = await drawFile(doc, page, srcOf, { scale, type: 'image/png' });
      const fileName = designFileName(name, 'png');
      await pictureActions(workspaceId).upload(
        new File([file.blob], fileName, { type: 'image/png' }),
      );
      toast.success(L.kept(name));
      onOpenChange(false);
    } catch {
      toast.error(L.keepFailed);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => (busy ? undefined : onOpenChange(o))}>
      <DialogContent title={L.title} description={L.sub(name, sizeWords)}>
        <fieldset className="mt-4" disabled={!!busy}>
          <legend className="mb-2 text-[13px] font-medium text-text">{L.kind}</legend>
          <div className="grid grid-cols-2 gap-2">
            {(['png', 'jpg'] as const).map((k) => (
              <label
                key={k}
                className={cn(
                  'cursor-pointer rounded-control border px-3 py-2.5 focus-within:ring-[3px] focus-within:ring-ring',
                  kind === k ? 'border-accent bg-accent-soft' : 'border-border-strong hover:bg-card-2',
                )}
              >
                <input
                  type="radio"
                  name="design-file-kind"
                  className="sr-only"
                  checked={kind === k}
                  onChange={() => setKind(k)}
                  data-testid={`design-download-${k}`}
                />
                <span className="block text-sm font-semibold text-text">{L[k]}</span>
                <span className="block text-[12.5px] text-text-2">
                  {k === 'png' ? L.pngHint : L.jpgHint}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <p className="mt-3 text-[13px] text-text-2" data-testid="design-download-size">
          {L.comesOut(out.width, out.height, out.dpi)}
        </p>
        {out.dpi && out.dpi < DOWNLOAD_DPI ? (
          <p className="mt-1 text-[12.5px] text-text-3">{L.lessSharp(out.dpi)}</p>
        ) : null}
        <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
          {canKeep ? (
            <Button
              variant="secondary"
              loading={busy === 'keep'}
              disabled={!!busy}
              onClick={() => void keep()}
              data-testid="design-keep"
            >
              {busy === 'keep' ? L.keeping : L.keep}
            </Button>
          ) : null}
          <Button
            loading={busy === 'download'}
            disabled={!!busy}
            onClick={() => void download()}
            data-testid="design-download-go"
          >
            {busy === 'download' ? L.working : L.go(kind)}
          </Button>
        </div>
        <p className="mt-3 text-[12.5px] leading-snug text-text-3">
          {canKeep ? L.keepHint : L.keepNotYours}
        </p>
      </DialogContent>
    </Dialog>
  );
}
