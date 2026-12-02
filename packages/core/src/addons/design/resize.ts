/**
 * Make it another size (docs/designstudio.md, "Make it another size"): a design's drawing laid out again for a page
 * of another size. Browser-safe and pure, so the same sums run for the editor's button and the Assistant.
 *
 * Nothing is rearranged, so nothing comes out broken:
 *
 * - **Every page is made bigger or smaller, all together,** until it fits the new page, and set in its middle. Words
 *   keep their lines, and everything keeps its place beside everything else.
 * - **Whatever reached an edge of the old page reaches the same edge of the new one:** a background, a band of
 *   color, a photo to the edge. Only that side moves, so nothing on top of it is left hanging.
 * - **A picture stretched that way shows a little less of itself** rather than being squashed: the middle of what
 *   it showed, in the box's new shape.
 *
 * When the new page is a very different shape (a story made into a wide post), that leaves room at the sides for the
 * person to use. It never moves things about by guesswork.
 */
import { tidy, type DesignDoc, type DesignLayer, type ImageLayer, type PictureCrop } from './doc';
import type { PageSize } from './layout';
import { cropOf } from './things';

/** How much bigger or smaller everything is drawn on the new page: 0.5 is half the size. */
export const resizeScale = (from: PageSize, to: PageSize): number =>
  Math.min(to.width / from.width, to.height / from.height);

/** Whether two pages are the same size, to the unit. */
export const samePage = (a: PageSize, b: PageSize): boolean =>
  Math.round(a.width) === Math.round(b.width) && Math.round(a.height) === Math.round(b.height);

const within = (n: number, least: number, most: number) => Math.min(most, Math.max(least, n));
const share4 = (n: number) => Math.round(n * 10_000) / 10_000;

/** A shape or a picture standing straight may be stretched to the page's edge; words, icons and QR codes never. */
const stretches = (l: DesignLayer): boolean =>
  (l.kind === 'shape' || (l.kind === 'image' && l.frame !== 'oval')) && !l.rotation;

/**
 * The part of a picture that shows once its box changed shape: the middle of what showed before, as wide or as tall
 * as the new box needs, so the picture is never squashed. Undefined when that's every part of it.
 */
function cropFor(
  l: ImageLayer,
  was: { width: number; height: number },
  now: { width: number; height: number },
): PictureCrop | undefined {
  const c = cropOf(l);
  const before = was.width / was.height;
  const after = now.width / now.height;
  // The same shape as before, near enough: what showed still shows.
  if (Math.abs(after / before - 1) < 0.002) return l.crop;
  const next =
    after > before
      ? (() => {
          const height = Math.max(0.01, (c.height * before) / after);
          return { x: c.x, y: c.y + (c.height - height) / 2, width: c.width, height };
        })()
      : (() => {
          const width = Math.max(0.01, (c.width * after) / before);
          return { x: c.x + (c.width - width) / 2, y: c.y, width, height: c.height };
        })();
  const whole = next.x < 0.001 && next.y < 0.001 && next.width > 0.999 && next.height > 0.999;
  return whole
    ? undefined
    : {
        x: share4(next.x),
        y: share4(next.y),
        width: share4(next.width),
        height: share4(next.height),
      };
}

/** One thing on the new page. */
function resizedLayer(l: DesignLayer, from: PageSize, to: PageSize): DesignLayer {
  const s = resizeScale(from, to);
  const ox = (to.width - from.width * s) / 2;
  const oy = (to.height - from.height * s) / 2;
  const x = tidy(ox + l.x * s);
  const y = tidy(oy + l.y * s);
  const side = (n: number) => tidy(within(n * s, 1, 20_000));

  if (l.kind === 'text')
    return { ...l, x, y, width: side(l.width), size: tidy(within(l.size * s, 4, 2000)) };
  if (l.kind === 'icon' || l.kind === 'qr')
    return { ...l, x, y, width: side(l.width), height: side(l.height) };

  const round = { radius: tidy(Math.max(0, l.radius * s)) };
  const line =
    l.kind === 'shape' ? { strokeWidth: tidy(within(l.strokeWidth * s, 0, 400)) } : {};
  if (!stretches(l))
    return { ...l, ...round, ...line, x, y, width: side(l.width), height: side(l.height) };

  // A side that reached the old page's edge (or ran past it) reaches the new page's, as far past as it ran.
  const near = Math.max(1, Math.min(from.width, from.height) * 0.004);
  const right = l.x + l.width;
  const bottom = l.y + l.height;
  let x0 = ox + l.x * s;
  let x1 = ox + right * s;
  let y0 = oy + l.y * s;
  let y1 = oy + bottom * s;
  if (l.x <= near) x0 = Math.min(0, l.x * s);
  if (right >= from.width - near) x1 = to.width + Math.max(0, (right - from.width) * s);
  // A line is as thick as it's drawn: it grows along the page, never across it.
  const flat = l.kind === 'shape' && l.shape === 'line';
  if (!flat) {
    if (l.y <= near) y0 = Math.min(0, l.y * s);
    if (bottom >= from.height - near) y1 = to.height + Math.max(0, (bottom - from.height) * s);
  }
  const box = {
    x: tidy(x0),
    y: tidy(y0),
    width: tidy(within(x1 - x0, 1, 20_000)),
    height: tidy(within(y1 - y0, 1, 20_000)),
  };
  if (l.kind === 'shape') return { ...l, ...round, ...line, ...box };
  const { crop: _was, ...rest } = l;
  const crop = cropFor(l, { width: l.width, height: l.height }, box);
  return { ...rest, ...round, ...box, ...(crop ? { crop } : {}) };
}

/** A design's drawing laid out again, page by page, for a page of another size. */
export function resizedDoc(doc: DesignDoc, from: PageSize, to: PageSize): DesignDoc {
  if (samePage(from, to)) return doc;
  return {
    ...doc,
    pages: doc.pages.map((p) => ({
      ...p,
      layers: p.layers.map((l) => resizedLayer(l, from, to)),
    })),
  };
}

/**
 * Whether everything still sits on the new page the way it sat on the old one: false when the new page is so
 * different a shape that the design fills under two thirds of it, so the screen can say there's room to use.
 */
export function resizeLeavesRoom(from: PageSize, to: PageSize): boolean {
  const s = resizeScale(from, to);
  return (from.width * s * from.height * s) / (to.width * to.height) < 0.66;
}
