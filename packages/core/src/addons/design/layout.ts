/**
 * Where things sit on a design's page (docs/designstudio.md, "Lining things up"): the box a turned thing fills, lining
 * one up with the page, the guides a thing snaps to as it's dragged, how big a new picture starts, and how far the
 * editor zooms to show a whole page. Browser-safe and pure, so the same sums run wherever a design is laid out.
 */

/** A box on the page with its sides straight up and down: where a thing reaches once it's turned. */
export interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface PageSize {
  readonly width: number;
  readonly height: number;
}

/**
 * Whether two straight boxes share any of the page. Edges that meet count, so a line (a box with no height) is
 * caught by a box dragged over it.
 */
export const boxesTouch = (a: Box, b: Box): boolean =>
  a.x <= b.x + b.width && a.x + a.width >= b.x && a.y <= b.y + b.height && a.y + a.height >= b.y;

/** The straight box a thing fills when it's turned `rotation` degrees about its top left corner. */
export function turnedBox(
  x: number,
  y: number,
  width: number,
  height: number,
  rotation: number,
): Box {
  if (!rotation) return { x, y, width, height };
  const r = (rotation * Math.PI) / 180;
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  const xs = [0, width * cos, width * cos - height * sin, -height * sin];
  const ys = [0, width * sin, width * sin + height * cos, height * cos];
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  return {
    x: x + left,
    y: y + top,
    width: Math.max(...xs) - left,
    height: Math.max(...ys) - top,
  };
}

/** An angle as a drawing keeps it: from just over -180 up to 180 degrees, to two decimals. */
export function tidyTurn(degrees: number): number {
  let d = degrees % 360;
  if (d > 180) d -= 360;
  if (d <= -180) d += 360;
  return Math.round(d * 100) / 100 || 0;
}

/**
 * Where a thing's corner goes when it's turned to another angle about its own middle, as the page's round handle
 * turns it. A thing is kept by its top left corner and turns about it, so a typed angle moves the corner to keep
 * the middle where it was.
 */
export function turnedAboutMiddle(
  at: { x: number; y: number; width: number; height: number; rotation: number },
  to: number,
): { x: number; y: number; rotation: number } {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const hw = at.width / 2;
  const hh = at.height / 2;
  const was = rad(at.rotation);
  const cx = at.x + hw * Math.cos(was) - hh * Math.sin(was);
  const cy = at.y + hw * Math.sin(was) + hh * Math.cos(was);
  const now = rad(to);
  const round = (n: number) => Math.round(n * 100) / 100;
  return {
    x: round(cx - (hw * Math.cos(now) - hh * Math.sin(now))),
    y: round(cy - (hw * Math.sin(now) + hh * Math.cos(now))),
    rotation: tidyTurn(to),
  };
}

/**
 * A thing turned by so many degrees about a point on the page, as a change to it: how several things turn as one,
 * about the middle of the box they fill. Its corner swings round the point and its own angle grows by as much, so
 * things keep their places among themselves.
 */
export function turnedAbout(
  at: { x: number; y: number; rotation: number },
  by: number,
  about: { x: number; y: number },
): { x: number; y: number; rotation: number } {
  const rad = (by * Math.PI) / 180;
  const dx = at.x - about.x;
  const dy = at.y - about.y;
  const round = (n: number) => Math.round(n * 100) / 100 || 0;
  return {
    x: round(about.x + dx * Math.cos(rad) - dy * Math.sin(rad)),
    y: round(about.y + dx * Math.sin(rad) + dy * Math.cos(rad)),
    rotation: tidyTurn(at.rotation + by),
  };
}

/**
 * A box of words made narrower or wider with its words left where they are on the page: centered words keep their
 * middle, words lined up on the right keep their right edge. The box may be turned.
 */
export function widthInPlace(
  at: { x: number; y: number; width: number; rotation: number },
  align: 'left' | 'center' | 'right',
  width: number,
): { x: number; y: number; width: number } {
  const slack = at.width - width;
  const along = align === 'center' ? slack / 2 : align === 'right' ? slack : 0;
  const r = (at.rotation * Math.PI) / 180;
  const round = (n: number) => Math.round(n * 100) / 100;
  return {
    x: round(at.x + along * Math.cos(r)),
    y: round(at.y + along * Math.sin(r)),
    width: round(width),
  };
}

/** The six ways to line a thing up on the page, as the editor's buttons name them. */
export const PAGE_ALIGNS = ['left', 'center', 'right', 'top', 'middle', 'bottom'] as const;
export type PageAlign = (typeof PAGE_ALIGNS)[number];

/** How far to move a thing so its box lines up with the page that way. */
export function alignOnPage(box: Box, page: PageSize, how: PageAlign): { dx: number; dy: number } {
  switch (how) {
    case 'left':
      return { dx: -box.x, dy: 0 };
    case 'center':
      return { dx: (page.width - box.width) / 2 - box.x, dy: 0 };
    case 'right':
      return { dx: page.width - box.width - box.x, dy: 0 };
    case 'top':
      return { dx: 0, dy: -box.y };
    case 'middle':
      return { dx: 0, dy: (page.height - box.height) / 2 - box.y };
    case 'bottom':
      return { dx: 0, dy: page.height - box.height - box.y };
  }
}

/** A guide drawn while a thing is dragged: a line down the page at `at` (`x`) or across it (`y`). */
export interface SnapGuide {
  readonly axis: 'x' | 'y';
  readonly at: number;
  /** The page's own middle, which the editor says in words ("Centered on the page"). */
  readonly pageCenter: boolean;
}

interface Stop {
  readonly at: number;
  readonly pageCenter: boolean;
}

function nearest(
  edges: readonly number[],
  stops: readonly Stop[],
  within: number,
): { move: number; stop: Stop } | null {
  let best: { move: number; stop: Stop } | null = null;
  for (const stop of stops)
    for (const edge of edges) {
      const move = stop.at - edge;
      if (Math.abs(move) > within) continue;
      // The page's middle wins a tie: it's what people most often mean.
      if (
        !best ||
        Math.abs(move) < Math.abs(best.move) ||
        (Math.abs(move) === Math.abs(best.move) && stop.pageCenter && !best.stop.pageCenter)
      )
        best = { move, stop };
    }
  return best;
}

/**
 * Snapping: how far to nudge a dragged thing so one of its edges or its middle meets the page's edges or middle, or
 * another thing's, when it's within `within` units of one, and the guides to draw for what it met. Each way is
 * decided on its own, so a thing can snap across while still moving freely down.
 */
export function snapTo(
  box: Box,
  others: readonly Box[],
  page: PageSize,
  within: number,
): { dx: number; dy: number; guides: SnapGuide[] } {
  const xs: Stop[] = [
    { at: 0, pageCenter: false },
    { at: page.width / 2, pageCenter: true },
    { at: page.width, pageCenter: false },
  ];
  const ys: Stop[] = [
    { at: 0, pageCenter: false },
    { at: page.height / 2, pageCenter: true },
    { at: page.height, pageCenter: false },
  ];
  for (const o of others) {
    for (const at of [o.x, o.x + o.width / 2, o.x + o.width]) xs.push({ at, pageCenter: false });
    for (const at of [o.y, o.y + o.height / 2, o.y + o.height]) ys.push({ at, pageCenter: false });
  }
  const x = nearest([box.x, box.x + box.width / 2, box.x + box.width], xs, within);
  const y = nearest([box.y, box.y + box.height / 2, box.y + box.height], ys, within);
  const guides: SnapGuide[] = [];
  if (x) guides.push({ axis: 'x', at: x.stop.at, pageCenter: x.stop.pageCenter });
  if (y) guides.push({ axis: 'y', at: y.stop.at, pageCenter: y.stop.pageCenter });
  return { dx: x?.move ?? 0, dy: y?.move ?? 0, guides };
}

/** The share of the page a new picture fills at most, each way. */
const NEW_PICTURE_SHARE = 0.6;

/**
 * A new picture's box: its own shape, as big as fits in six tenths of the page (or the `share` given: a logo starts
 * smaller), in the middle of it.
 */
export function newPictureBox(
  picture: PageSize,
  page: PageSize,
  share: number = NEW_PICTURE_SHARE,
): Box {
  const scale = Math.min(
    (page.width * share) / picture.width,
    (page.height * share) / picture.height,
  );
  const width = Math.max(1, Math.round(picture.width * scale));
  const height = Math.max(1, Math.round(picture.height * scale));
  return {
    x: Math.round((page.width - width) / 2),
    y: Math.round((page.height - height) / 2),
    width,
    height,
  };
}

/** The zooms the editor's − and + step through. */
export const ZOOM_STEPS = [0.1, 0.25, 0.33, 0.5, 0.66, 0.75, 1, 1.25, 1.5, 2, 3, 4] as const;
export const ZOOM_MIN = ZOOM_STEPS[0];
export const ZOOM_MAX = ZOOM_STEPS[ZOOM_STEPS.length - 1]!;

/** The zoom that shows the whole page in the space the editor has, with `pad` units of room around it. */
export function zoomToFit(page: PageSize, space: PageSize, pad: number): number {
  const zoom = Math.min(
    (space.width - 2 * pad) / page.width,
    (space.height - 2 * pad) / page.height,
  );
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(zoom * 100) / 100));
}

/** The next zoom up or down from where the editor is. */
export function zoomStep(zoom: number, way: 'in' | 'out'): number {
  if (way === 'in') return ZOOM_STEPS.find((z) => z > zoom + 0.001) ?? ZOOM_MAX;
  return [...ZOOM_STEPS].reverse().find((z) => z < zoom - 0.001) ?? ZOOM_MIN;
}
