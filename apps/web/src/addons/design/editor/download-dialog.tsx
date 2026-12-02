'use client';
/**
 * Download (docs/designstudio.md, "Getting a file"): the design as a PNG, a JPG or a PDF, drawn in the browser from
 * the same drawing the editor shows, so the file matches the screen. A design to post comes out at its own pixels; one
 * to print at up to 300 dots an inch. A PNG can be see-through; a PDF holds every page, and for a print shop can carry
 * print edges. Pages that come down as pictures come in one zip. Save to Your pictures keeps the page that's showing
 * in the business's library, where a campaign email, a form or a booking page can use it.
 */
import { fontsIn, type DesignDoc } from '@hfos/core/addons/design/doc';
import type { PageSize } from '@hfos/core/addons/design/layout';
import { designPdf, type PdfWriter } from '@hfos/core/addons/design/pdf';
import {
  BLEED_UNITS,
  DOWNLOAD_DPI,
  downloadSizeOf,
  type DesignMeasure,
} from '@hfos/core/addons/design/sizes';
import { DESIGN_WORDS, designFileName } from '@hfos/core/addons/design/words';
import { PICTURE_MAX_SIDE } from '@hfos/core';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { pictureActions } from '@/lib/picture-actions';
import { cn } from '@/lib/utils';
import { fontsReady } from './fonts';
import { srcOf } from './src';
import { drawFile } from './stage';
import { makeZip } from './zip';

const L = DESIGN_WORDS.download;
const KINDS = ['png', 'jpg', 'pdf'] as const;
type Kind = (typeof KINDS)[number];
const HINTS: Readonly<Record<Kind, string>> = { png: L.pngHint, jpg: L.jpgHint, pdf: L.pdfHint };

const bytesOf = async (blob: Blob): Promise<Uint8Array> => new Uint8Array(await blob.arrayBuffer());

/** Hands a file to the browser to save. */
function hand(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function DownloadDialog({
  open,
  onOpenChange,
  workspaceId,
  name,
  size,
  sizeWords,
  page,
  doc,
  showing,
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
  /** The page that's showing in the editor, counted from 0. */
  showing: number;
  /** Whether the person may add to Your pictures. */
  canKeep: boolean;
}) {
  const [kind, setKind] = useState<Kind>('png');
  const [all, setAll] = useState(true);
  const [clear, setClear] = useState(false);
  const [edges, setEdges] = useState(false);
  const [busy, setBusy] = useState<'download' | 'keep' | null>(null);
  const out = downloadSizeOf(size);
  const many = doc.pages.length;
  const which = many > 1 && all ? doc.pages.map((_, i) => i) : [Math.min(showing, many - 1)];
  const print = size.unit === 'in';
  const withEdges = kind === 'pdf' && print && edges;

  const download = async () => {
    setBusy('download');
    try {
      await fontsReady(fontsIn(doc));
      if (kind === 'pdf') {
        const pictures = [];
        for (const i of which) {
          const file = await drawFile(doc, page, srcOf, {
            scale: out.scale,
            type: 'image/jpeg',
            quality: 0.92,
            page: i,
            ...(withEdges ? { bleed: BLEED_UNITS } : {}),
          });
          pictures.push({ bytes: await bytesOf(file.blob), type: 'image/jpeg' as const });
        }
        const lib = await import('pdf-lib');
        const pdf = await designPdf(lib as unknown as PdfWriter, {
          name,
          size,
          pages: pictures,
          edges: withEdges,
        });
        const fileName = designFileName(name, 'pdf');
        hand(new Blob([pdf as BlobPart], { type: 'application/pdf' }), fileName);
        toast.success(L.done(fileName));
      } else {
        const files = [];
        for (const i of which) {
          const file = await drawFile(doc, page, srcOf, {
            scale: out.scale,
            type: kind === 'png' ? 'image/png' : 'image/jpeg',
            ...(kind === 'jpg' ? { quality: 0.92 } : {}),
            page: i,
            clear: kind === 'png' && clear,
          });
          files.push({
            name: designFileName(which.length > 1 ? `${name} ${i + 1}` : name, kind),
            blob: file.blob,
          });
        }
        if (files.length === 1) {
          hand(files[0]!.blob, files[0]!.name);
          toast.success(L.done(files[0]!.name));
        } else {
          const zipName = designFileName(name, 'zip');
          const zipped = [];
          for (const f of files) zipped.push({ name: f.name, bytes: await bytesOf(f.blob) });
          hand(makeZip(zipped), zipName);
          toast.success(L.done(zipName));
        }
      }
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
      const file = await drawFile(doc, page, srcOf, {
        scale,
        type: 'image/png',
        page: Math.min(showing, many - 1),
      });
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
          <div className="grid grid-cols-3 gap-2">
            {KINDS.map((k) => (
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
                  name="design-file-kind"
                  className="sr-only"
                  checked={kind === k}
                  onChange={() => setKind(k)}
                  data-testid={`design-download-${k}`}
                />
                <span className="block text-sm font-semibold text-text">{L[k]}</span>
                <span className="block text-[12.5px] leading-snug text-text-2">{HINTS[k]}</span>
              </label>
            ))}
          </div>
        </fieldset>
        {many > 1 ? (
          <fieldset className="mt-4" disabled={!!busy}>
            <legend className="mb-2 text-[13px] font-medium text-text">{L.which}</legend>
            <div className="grid grid-cols-2 gap-2">
              {[true, false].map((every) => (
                <label
                  key={String(every)}
                  className={cn(
                    'cursor-pointer rounded-control border px-3 py-2 text-sm font-medium text-text focus-within:ring-[3px] focus-within:ring-ring',
                    all === every
                      ? 'border-accent bg-accent-soft'
                      : 'border-border-strong hover:bg-card-2',
                  )}
                >
                  <input
                    type="radio"
                    name="design-file-pages"
                    className="sr-only"
                    checked={all === every}
                    onChange={() => setAll(every)}
                    data-testid={every ? 'design-download-all' : 'design-download-this'}
                  />
                  {every ? L.allPages(many) : L.thisPage(Math.min(showing, many - 1) + 1)}
                </label>
              ))}
            </div>
          </fieldset>
        ) : null}
        {kind === 'png' ? (
          <div className="mt-4">
            <Checkbox
              label={L.clear}
              checked={clear}
              disabled={!!busy}
              onChange={(e) => setClear(e.target.checked)}
              data-testid="design-download-clear"
            />
            <p className="mt-1 pl-[28px] text-[12.5px] leading-snug text-text-3">{L.clearHint}</p>
          </div>
        ) : null}
        {kind === 'pdf' && print ? (
          <div className="mt-4">
            <Checkbox
              label={L.edges}
              checked={edges}
              disabled={!!busy}
              onChange={(e) => setEdges(e.target.checked)}
              data-testid="design-download-edges"
            />
            <p className="mt-1 pl-[28px] text-[12.5px] leading-snug text-text-3">{L.edgesHint}</p>
          </div>
        ) : null}
        <p className="mt-4 text-[13px] text-text-2" data-testid="design-download-size">
          {kind === 'pdf'
            ? L.pdfComesOut(which.length, out.dpi)
            : L.comesOut(out.width, out.height, out.dpi)}
          {kind !== 'pdf' && which.length > 1 ? ` · ${L.zipped(which.length)}` : ''}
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
