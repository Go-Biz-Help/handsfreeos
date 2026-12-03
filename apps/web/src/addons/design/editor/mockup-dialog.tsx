'use client';
/**
 * See it on a product (docs/designstudio.md, "On a product"): one page of the design on a T-shirt, a mug, a yard sign
 * and the rest, to show a customer before anything is printed. Every product is drawn by core's own code
 * (`@hfos/core/addons/design/mockups`), which the worker draws from too, so a picture the Assistant keeps matches the
 * one made here.
 *
 * The page is drawn once, the way a file of it is, and every product is drawn from that picture: picking another
 * product, a color or a size draws only the product again. The picture comes down as a PNG, or is kept in Your
 * pictures, where a campaign email, a form or a booking page can use it. Nothing here changes the design.
 */
import { fontsIn, type DesignDoc } from '@hfos/core/addons/design/doc';
import type { PageSize } from '@hfos/core/addons/design/layout';
import {
  drawMockup,
  MOCKUP_SIZE_LEAST,
  MOCKUP_SIZE_MOST,
  MOCKUP_TALL,
  MOCKUP_WIDE,
  MOCKUPS,
  mockupName,
  tidyMockup,
  type MockupAsk,
  type MockupKey,
  type MockupPen,
} from '@hfos/core/addons/design/mockups';
import { pageSizeOf, sizeOnPage, type DesignSizeKept } from '@hfos/core/addons/design/sizes';
import { DESIGN_WORDS, designPictureName } from '@hfos/core/addons/design/words';
import { PICTURE_MAX_SIDE } from '@hfos/core';
import { useEffect, useId, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { errorMessage } from '@/lib/api/client';
import { pictureActions } from '@/lib/picture-actions';
import { cn } from '@/lib/utils';
import { ColorPick } from './color';
import { fontsReady } from './fonts';
import { hand } from './save-file';
import { srcOf } from './src';
import { drawCanvas } from './stage';

const L = DESIGN_WORDS.mockup;
const D = DESIGN_WORDS.download;

/** How many pixels the page is drawn at on its longer side: sharp on the biggest picture made of it. */
const PAGE_SIDE = 2400;
/** How many times the scene each picture is: the one on screen, a tile, the file, and the one kept. */
const SHOWN = 0.8;
const TILE = 0.15;
const FILE = 2;
const KEPT = PICTURE_MAX_SIDE / MOCKUP_WIDE;

/** Draws a product on a canvas of its own, `scale` times the scene. */
function mockupOn(
  canvas: HTMLCanvasElement,
  ask: MockupAsk,
  scale: number,
  source: HTMLCanvasElement,
): void {
  canvas.width = Math.round(MOCKUP_WIDE * scale);
  canvas.height = Math.round(MOCKUP_TALL * scale);
  const pen = canvas.getContext('2d');
  if (!pen) throw new Error('no canvas to draw on');
  pen.imageSmoothingQuality = 'high';
  drawMockup(pen as unknown as MockupPen, ask, scale, {
    source,
    width: source.width,
    height: source.height,
  });
}

/** The page at a part of its size, for a small picture of it: halved at a time, so it stays smooth. */
function smaller(from: HTMLCanvasElement, side: number): HTMLCanvasElement {
  let at = from;
  while (Math.max(at.width, at.height) > side * 2) {
    const half = document.createElement('canvas');
    half.width = Math.max(1, Math.round(at.width / 2));
    half.height = Math.max(1, Math.round(at.height / 2));
    const pen = half.getContext('2d');
    if (!pen) return at;
    pen.imageSmoothingQuality = 'high';
    pen.drawImage(at, 0, 0, half.width, half.height);
    at = half;
  }
  return at;
}

const pngOf = (canvas: HTMLCanvasElement): Promise<Blob | null> =>
  new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));

export function MockupDialog({
  open,
  onOpenChange,
  workspaceId,
  name,
  size,
  page,
  doc,
  showing,
  canKeep,
  brandColor,
  moreColors,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspaceId: string;
  name: string;
  /** The design's size: what a page that says no size of its own is. */
  size: DesignSizeKept;
  /** The page the design's size makes. Each page is drawn at its own size. */
  page: PageSize;
  doc: DesignDoc;
  /** The page that's showing in the editor, counted from 0. */
  showing: number;
  /** Whether the person may add to Your pictures. */
  canKeep: boolean;
  /** The brand kit's color and its more colors, offered first for a product's color. */
  brandColor: string | null;
  moreColors: readonly string[];
}) {
  const sizeId = useId();
  const pageId = useId();
  const many = doc.pages.length;
  const [product, setProduct] = useState<MockupKey>('shirt');
  /** What each product was last given, so going back to one finds it as it was left. */
  const [colors, setColors] = useState<Partial<Record<MockupKey, string>>>({});
  const [sizes, setSizes] = useState<Partial<Record<MockupKey, number>>>({});
  /** The page picked here; until one is, the page that's showing in the editor. */
  const [pickedPage, setPickedPage] = useState<number | null>(null);
  const at = Math.min(pickedPage ?? showing, many - 1);
  /** The page as a picture: not drawn yet, drawn (with a small copy for the tiles), or it couldn't be. */
  const [drawn, setDrawn] = useState<
    { readonly full: HTMLCanvasElement; readonly small: HTMLCanvasElement } | 'failed' | null
  >(null);
  const [busy, setBusy] = useState<'download' | 'keep' | null>(null);
  const shown = useRef<HTMLCanvasElement>(null);

  const askOf = (key: MockupKey) =>
    tidyMockup({ product: key, color: colors[key], size: sizes[key] });
  const ask = askOf(product);
  const made = MOCKUPS.find((m) => m.key === product)!;

  // The page, drawn once for every product.
  useEffect(() => {
    if (!open) return;
    let on = true;
    setDrawn(null);
    void (async () => {
      try {
        await fontsReady(fontsIn(doc));
        const own = pageSizeOf(sizeOnPage(doc.pages[at], size));
        const full = await drawCanvas(doc, page, srcOf, {
          scale: PAGE_SIDE / Math.max(own.width, own.height),
          page: at,
        });
        if (on) setDrawn({ full, small: smaller(full, 320) });
      } catch {
        if (on) setDrawn('failed');
      }
    })();
    return () => {
      on = false;
    };
  }, [open, doc, page, size, at]);

  // The product that's picked, drawn big.
  const { color, size: part } = ask;
  useEffect(() => {
    if (!shown.current || !drawn || drawn === 'failed') return;
    mockupOn(shown.current, { product, color, size: part }, SHOWN, drawn.full);
  }, [drawn, product, color, part]);

  const fileName = designPictureName(mockupName(name, product), at + 1);

  const picture = async (scale: number): Promise<Blob> => {
    if (!drawn || drawn === 'failed') throw new Error('nothing to draw from');
    const canvas = document.createElement('canvas');
    mockupOn(canvas, ask, scale, drawn.full);
    const blob = await pngOf(canvas);
    if (!blob) throw new Error('nothing was drawn');
    return blob;
  };

  const download = async () => {
    setBusy('download');
    try {
      hand(await picture(FILE), fileName);
      toast.success(D.done(fileName));
    } catch {
      toast.error(L.drawFailed);
    } finally {
      setBusy(null);
    }
  };

  const keep = async () => {
    setBusy('keep');
    try {
      const blob = await picture(KEPT);
      await pictureActions(workspaceId).upload(new File([blob], fileName, { type: 'image/png' }));
      toast.success(D.kept(mockupName(name, product)));
    } catch (e) {
      toast.error(errorMessage(e) || D.keepFailed);
    } finally {
      setBusy(null);
    }
  };

  const ready = !!drawn && drawn !== 'failed';
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (busy) return;
        // It opens next on the page that's showing then, drawn as the design is then.
        if (!o) {
          setPickedPage(null);
          setDrawn(null);
        }
        onOpenChange(o);
      }}
    >
      <DialogContent
        title={L.title}
        description={L.sub(name)}
        className="max-h-[calc(100vh-32px)] w-[min(900px,calc(100vw-32px))] overflow-y-auto"
      >
        <fieldset className="mt-4" disabled={!!busy}>
          <legend className="mb-2 text-[13px] font-medium text-text">{L.product}</legend>
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
            {MOCKUPS.map((m) => (
              <label
                key={m.key}
                className={cn(
                  'cursor-pointer overflow-hidden rounded-control border focus-within:ring-[3px] focus-within:ring-ring',
                  product === m.key
                    ? 'border-accent bg-accent-soft'
                    : 'border-border-strong hover:bg-card-2',
                )}
              >
                <Tile ask={askOf(m.key)} source={ready ? drawn.small : null} />
                {/* Under the picture, clear of the tile's round corner. */}
                <input
                  type="radio"
                  name="design-mockup-product"
                  className="sr-only"
                  checked={product === m.key}
                  onChange={() => setProduct(m.key)}
                  data-testid={`design-mockup-${m.key}`}
                />
                <span className="block px-1.5 py-1 text-center text-[12px] font-medium leading-tight text-text">
                  {m.name}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="mt-4 grid gap-5 md:grid-cols-[minmax(0,1fr)_260px]">
          <div>
            <div className="relative aspect-[4/3] overflow-hidden rounded-control border border-border bg-card-2">
              <canvas
                ref={shown}
                role="img"
                aria-label={mockupName(name, product)}
                className={cn('h-full w-full', ready ? '' : 'invisible')}
                data-testid="design-mockup-shown"
                data-product={product}
                data-color={ask.color}
                data-size={ask.size}
              />
              {ready ? null : (
                <p
                  className={cn(
                    'absolute inset-0 flex items-center justify-center px-6 text-center text-[13px]',
                    drawn === 'failed' ? 'text-danger-text' : 'text-text-2',
                  )}
                  role={drawn === 'failed' ? 'alert' : 'status'}
                  data-testid="design-mockup-waiting"
                >
                  {drawn === 'failed' ? L.drawFailed : L.drawing}
                </p>
              )}
            </div>
            <p className="mt-2 text-[12.5px] text-text-3" data-testid="design-mockup-size-out">
              {L.comesOut(MOCKUP_WIDE * FILE, MOCKUP_TALL * FILE)}
            </p>
          </div>
          <div className="flex flex-col gap-4">
            {/* The color's own box is far down, and picking a product comes first: the cursor stays off it. */}
            <div data-no-autofocus>
              <ColorPick
                label={made.colorLabel}
                value={ask.color}
                onChange={(c) => c && setColors((was) => ({ ...was, [product]: c }))}
                brand={brandColor}
                more={moreColors}
                testId="design-mockup-color"
              />
            </div>
            <div>
              <div className="mb-1.5 flex items-baseline justify-between gap-2">
                <label htmlFor={sizeId} className="text-[12.5px] font-medium text-text">
                  {L.size}
                </label>
                <span className="text-[12.5px] tabular-nums text-text-2">
                  {L.sizeSays(ask.size)}
                </span>
              </div>
              <input
                id={sizeId}
                type="range"
                min={MOCKUP_SIZE_LEAST}
                max={MOCKUP_SIZE_MOST}
                step={5}
                value={ask.size}
                disabled={!!busy}
                onChange={(e) => setSizes((was) => ({ ...was, [product]: Number(e.target.value) }))}
                className="w-full accent-[var(--accent)]"
                data-testid="design-mockup-size"
              />
            </div>
            {many > 1 ? (
              <div>
                <label
                  htmlFor={pageId}
                  className="mb-1.5 block text-[12.5px] font-medium text-text"
                >
                  {L.page}
                </label>
                <select
                  id={pageId}
                  value={at}
                  disabled={!!busy}
                  onChange={(e) => setPickedPage(Number(e.target.value))}
                  className="h-9 w-full rounded-control border border-border-strong bg-card px-2 text-[13px] text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
                  data-testid="design-mockup-page"
                >
                  {doc.pages.map((p, i) => (
                    <option key={p.id} value={i}>
                      {L.pageN(i + 1)}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
          </div>
        </div>
        <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
          {canKeep ? (
            <Button
              variant="secondary"
              loading={busy === 'keep'}
              disabled={!!busy || !ready}
              onClick={() => void keep()}
              data-testid="design-mockup-keep"
            >
              {busy === 'keep' ? D.keeping : D.keep}
            </Button>
          ) : null}
          <Button
            loading={busy === 'download'}
            disabled={!!busy || !ready}
            onClick={() => void download()}
            data-testid="design-mockup-go"
          >
            {busy === 'download' ? L.working : L.go}
          </Button>
        </div>
        <p className="mt-3 text-[12.5px] leading-snug text-text-3">
          {L.note}
          {canKeep ? '' : ` ${D.keepNotYours}`}
        </p>
      </DialogContent>
    </Dialog>
  );
}

/** One product, small, with the page on it: what its tile shows. Bare until the page is drawn. */
function Tile({ ask, source }: { ask: Required<MockupAsk>; source: HTMLCanvasElement | null }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { product, color, size } = ask;
  useEffect(() => {
    const on = canvas.current;
    if (!on) return;
    // Twice the size it shows at, so it's sharp on a sharp screen.
    const scale = TILE * 2;
    if (source) {
      mockupOn(on, { product, color, size }, scale, source);
      return;
    }
    on.width = Math.round(MOCKUP_WIDE * scale);
    on.height = Math.round(MOCKUP_TALL * scale);
    const pen = on.getContext('2d');
    if (pen) drawMockup(pen as unknown as MockupPen, { product, color, size }, scale);
  }, [source, product, color, size]);
  return <canvas ref={canvas} aria-hidden className="block aspect-[4/3] w-full bg-card-2" />;
}
