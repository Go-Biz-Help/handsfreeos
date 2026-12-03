'use client';
/**
 * Crop (docs/designstudio.md, "Cropping a picture"): the whole picture, with a box over the part that shows. The box
 * is dragged to another part and its corners make it bigger or smaller, free or held to a shape (square, 4:5, 16:9,
 * a story). Nothing changes on the page until Crop is pressed, and then the picture stays as big as it was: only the
 * part that shows changes (`cropped`, in core). The keys work too: the arrows move the box, and with Shift they
 * change its size. A picture in a frame keeps its frame: the box is held to the frame's own shape, and only the part
 * of the picture inside it changes (`frameCropped`).
 */
import type { ImageLayer, PictureCrop } from '@hfos/core/addons/design/doc';
import { frameShows } from '@hfos/core/addons/design/frames';
import {
  CROP_SHAPE_NAMES,
  CROP_SHAPES,
  cropInShape,
  cropOf,
  cropShapeRatio,
  type CropShape,
} from '@hfos/core/addons/design/things';
import { DESIGN_WORDS } from '@hfos/core/addons/design/words';
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { useClipStill } from './clip';
import { srcOf } from './src';

const C = DESIGN_WORDS.editor.crop;

/** The smallest part that can show, as a share of the picture's side. */
const LEAST = 0.05;
/** The most room the picture gets in the box, in pixels. */
const ROOM = { width: 560, height: 400 };

const CORNERS = ['nw', 'ne', 'sw', 'se'] as const;
type Corner = (typeof CORNERS)[number];

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/**
 * The part that shows after a corner is dragged to a point (in shares of the picture), the opposite corner staying
 * put. `shape` holds it to a shape, as its width's share over its height's; null leaves it free.
 */
export function cropFromCorner(
  was: PictureCrop,
  corner: Corner,
  to: { x: number; y: number },
  shape: number | null,
): PictureCrop {
  const right = corner === 'ne' || corner === 'se';
  const down = corner === 'sw' || corner === 'se';
  // The corner that stays where it is.
  const ax = right ? was.x : was.x + was.width;
  const ay = down ? was.y : was.y + was.height;
  const mostW = right ? 1 - ax : ax;
  const mostH = down ? 1 - ay : ay;
  let width = clamp(right ? to.x - ax : ax - to.x, LEAST, mostW);
  let height = clamp(down ? to.y - ay : ay - to.y, LEAST, mostH);
  if (shape) {
    width = Math.min(width, mostH * shape);
    height = width / shape;
    if (height < LEAST) {
      height = Math.min(LEAST, mostH);
      width = height * shape;
    }
  }
  return {
    x: right ? ax : ax - width,
    y: down ? ay : ay - height,
    width,
    height,
  };
}

export function CropDialog({
  layer,
  onClose,
  onCrop,
}: {
  /** The picture being cropped; null while the box is closed. */
  layer: ImageLayer | null;
  onClose: () => void;
  /** The part to show from now on; null for all of it. */
  onCrop: (to: PictureCrop | null) => void;
}) {
  const [crop, setCrop] = useState<PictureCrop>({ x: 0, y: 0, width: 1, height: 1 });
  const [shape, setShape] = useState<CropShape>('free');
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const frame = useRef<HTMLDivElement>(null);
  const layerId = layer?.id ?? null;
  useEffect(() => {
    if (!layer) return;
    // A frame starts on what it shows now: as much of its picture as fits its shape.
    setCrop(
      layer.inFrame
        ? frameShows(layer.picture, layer.width / layer.height, layer.crop)
        : cropOf(layer),
    );
    setShape('free');
    setState('loading');
    // Only as a picture starts being cropped: not again as the page behind it changes.
  }, [layerId]);

  const picture = layer?.picture ?? null;
  // A video clip is cropped on its still, which is here as a file of its own.
  const still = useClipStill(picture?.from === 'clip' ? picture : null);
  const own = picture ? picture.width / picture.height : 1;
  // The picture as big as fits the room, in its own shape.
  const by = picture ? Math.min(ROOM.width / picture.width, ROOM.height / picture.height) : 1;
  const shown = picture
    ? { width: Math.round(picture.width * by), height: Math.round(picture.height * by) }
    : ROOM;
  /** The shape the box is held to, as its width's share over its height's. */
  const inFrame = !!layer?.inFrame;
  const held = (() => {
    if (layer && inFrame) return layer.width / layer.height / own;
    const ratio = picture ? cropShapeRatio(shape, picture) : null;
    return ratio ? ratio / own : null;
  })();

  const pickShape = (next: CropShape) => {
    setShape(next);
    const ratio = picture ? cropShapeRatio(next, picture) : null;
    if (picture && ratio) setCrop((was) => cropInShape(picture, ratio, was));
  };

  /** Where the pointer is on the picture, in shares of it. */
  const at = (e: { clientX: number; clientY: number }) => {
    const box = frame.current?.getBoundingClientRect();
    if (!box || !box.width || !box.height) return { x: 0, y: 0 };
    return {
      x: clamp((e.clientX - box.left) / box.width, 0, 1),
      y: clamp((e.clientY - box.top) / box.height, 0, 1),
    };
  };

  const drag = useRef<{
    from: { x: number; y: number };
    was: PictureCrop;
    corner: Corner | null;
  } | null>(null);
  const start = (e: ReactPointerEvent<HTMLElement>, corner: Corner | null) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { from: at(e), was: crop, corner };
  };
  const move = (e: ReactPointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d) return;
    const to = at(e);
    if (d.corner) setCrop(cropFromCorner(d.was, d.corner, to, held));
    else
      setCrop({
        ...d.was,
        x: clamp(d.was.x + to.x - d.from.x, 0, 1 - d.was.width),
        y: clamp(d.was.y + to.y - d.from.y, 0, 1 - d.was.height),
      });
  };
  const end = () => {
    drag.current = null;
  };

  const onKey = (e: React.KeyboardEvent) => {
    const step: Record<string, [number, number]> = {
      ArrowLeft: [-0.01, 0],
      ArrowRight: [0.01, 0],
      ArrowUp: [0, -0.01],
      ArrowDown: [0, 0.01],
    };
    const d = step[e.key];
    if (!d) return;
    e.preventDefault();
    setCrop((was) =>
      e.shiftKey
        ? // Bigger or smaller, from its bottom right corner.
          cropFromCorner(
            was,
            'se',
            {
              x: was.x + was.width + (d[0] || (held ? d[1] : 0)),
              y: was.y + was.height + (d[1] || (held ? d[0] : 0)),
            },
            held,
          )
        : {
            ...was,
            x: clamp(was.x + d[0], 0, 1 - was.width),
            y: clamp(was.y + d[1], 0, 1 - was.height),
          },
    );
  };

  const pct = (n: number) => `${n * 100}%`;
  return (
    <Dialog open={!!layer} onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent
        title={inFrame ? C.titleFrame : C.title}
        description={inFrame ? C.subFrame : C.sub}
        className="w-[min(640px,calc(100vw-32px))]"
        // The cursor starts on the box itself, so the arrow keys move it at once.
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          window.setTimeout(
            () => frame.current?.querySelector<HTMLElement>('[data-crop]')?.focus(),
            0,
          );
        }}
      >
        {inFrame ? null : (
          <fieldset className="mt-4">
            <legend className="mb-1.5 text-[12.5px] font-medium text-text">{C.shape}</legend>
            <div className="flex flex-wrap gap-1.5">
              {CROP_SHAPES.map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={shape === s}
                  onClick={() => pickShape(s)}
                  className={cn(
                    'h-7 rounded-full border px-2.5 text-[12.5px] font-medium focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring',
                    shape === s
                      ? 'border-accent-soft bg-accent-soft text-accent-text'
                      : 'border-border-strong bg-card text-text-2 hover:bg-card-2 hover:text-text',
                  )}
                  data-testid={`design-crop-shape-${s}`}
                >
                  {CROP_SHAPE_NAMES[s]}
                </button>
              ))}
            </div>
          </fieldset>
        )}
        <div className="mt-4 flex min-h-[200px] items-center justify-center rounded-control bg-card-2 p-3">
          {picture ? (
            <div
              ref={frame}
              className="relative touch-none select-none"
              style={{ width: shown.width, height: shown.height }}
              data-testid="design-crop-picture"
            >
              <div className="absolute inset-0 overflow-hidden">
                <img
                  src={picture.from === 'clip' ? (still ?? undefined) : srcOf(picture)}
                  alt=""
                  draggable={false}
                  onLoad={() => setState('ready')}
                  onError={() => setState('failed')}
                  className="block h-full w-full"
                />
                {state === 'ready' ? (
                  // What won't show is dimmed: a shadow far bigger than the picture, cut off at its edge.
                  <div
                    aria-hidden
                    className="pointer-events-none absolute"
                    style={{
                      left: pct(crop.x),
                      top: pct(crop.y),
                      width: pct(crop.width),
                      height: pct(crop.height),
                      boxShadow: '0 0 0 9999px rgba(15, 23, 42, 0.55)',
                    }}
                  />
                ) : null}
              </div>
              {state === 'ready' ? (
                <div
                  data-crop
                  role="group"
                  tabIndex={0}
                  aria-label={C.box}
                  onPointerDown={(e) => start(e, null)}
                  onPointerMove={move}
                  onPointerUp={end}
                  onPointerCancel={end}
                  onKeyDown={onKey}
                  className="absolute cursor-move border-2 border-white outline outline-1 outline-black/40 focus-visible:ring-[3px] focus-visible:ring-ring"
                  style={{
                    left: pct(crop.x),
                    top: pct(crop.y),
                    width: pct(crop.width),
                    height: pct(crop.height),
                  }}
                  data-testid="design-crop-box"
                >
                  {CORNERS.map((corner) => (
                    <span
                      key={corner}
                      aria-hidden
                      title={C.corner}
                      // Its moves reach the box, which follows them.
                      onPointerDown={(e) => start(e, corner)}
                      className={cn(
                        'absolute h-4 w-4 rounded-full border-2 border-white bg-accent',
                        corner[0] === 'n' ? '-top-2' : '-bottom-2',
                        corner[1] === 'w' ? '-left-2' : '-right-2',
                        corner === 'nw' || corner === 'se'
                          ? 'cursor-nwse-resize'
                          : 'cursor-nesw-resize',
                      )}
                      data-testid={`design-crop-${corner}`}
                    />
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
        {state !== 'ready' ? (
          <p
            className={cn(
              'mt-2 text-[12.5px]',
              state === 'failed' ? 'text-danger-text' : 'text-text-3',
            )}
            role={state === 'failed' ? 'alert' : 'status'}
          >
            {state === 'failed' ? C.loadFailed : C.loading}
          </p>
        ) : null}
        <div className="mt-5 flex justify-between gap-2">
          <Button
            variant="secondary"
            onClick={() => onCrop(null)}
            disabled={!layer?.crop}
            data-testid="design-crop-whole"
          >
            {inFrame ? C.wholeFrame : C.whole}
          </Button>
          <Button
            onClick={() => onCrop(crop)}
            disabled={state !== 'ready'}
            data-testid="design-crop-done"
          >
            {inFrame ? C.doneFrame : C.done}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
