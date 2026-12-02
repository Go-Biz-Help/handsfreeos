/**
 * Design Studio's frames and photo grids (docs/designstudio.md, "Frames and photo grids").
 *
 * A frame is a shape that holds a picture. Empty, it's a shape marked `forPicture`: a pale box, circle or star that
 * waits for one. Filled, it's a picture marked `inFrame`, cut to that shape: the frame keeps its own box whatever
 * shape the picture is, and as much of the picture as fits fills it. Putting a picture in and taking it out change
 * which of the two the thing is; its id, its place, its size and its group stay.
 *
 * A photo grid is several box frames laid out together and grouped: two side by side, one big with two beside it,
 * four, nine. Nothing new is kept in a drawing for it: a group of frames.
 *
 * A grid's key is said to the Assistant: never rename or reuse one. Pure and browser-safe.
 */
import {
  newLayerId,
  tidy,
  type DesignLayer,
  type DesignPicture,
  type ImageLayer,
  type PictureCrop,
  type PictureFrame,
  type ShapeKind,
  type ShapeLayer,
} from './doc';
import type { Box, PageSize } from './layout';
import { DRAWN_SHAPE_KEYS } from './shapes';
import { newShape, SHAPE_STARTER_NAMES } from './things';

// ------------------------------------------------------------------------------------------------ frames

/** What an empty frame is filled with: pale, so it reads as a place for a picture and not as a thing of its own. */
export const FRAME_FILL = '#dde1e7';
/** The mark an empty frame carries on the page being worked on: never in a file. */
export const FRAME_MARK = '#8791a1';

/** The shapes a frame comes in: every shape but a line. */
export const FRAME_STARTERS = ['rect', 'rounded', 'ellipse', ...DRAWN_SHAPE_KEYS] as const;
export type FrameStarter = (typeof FRAME_STARTERS)[number];
export const isFrameStarter = (said: unknown): said is FrameStarter =>
  typeof said === 'string' && (FRAME_STARTERS as readonly string[]).includes(said);

/** What each is called on its tile and to a screen reader: "Circle frame". */
export const frameStarterName = (kind: FrameStarter): string =>
  `${SHAPE_STARTER_NAMES[kind]} frame`;

/** A frame with no picture in it yet, and one with a picture in it. */
export type EmptyFrame = ShapeLayer & { forPicture: true };
export type FilledFrame = ImageLayer & { inFrame: true };

/** A frame with no picture in it yet. */
export const isEmptyFrame = (l: DesignLayer | null | undefined): l is EmptyFrame =>
  !!l && l.kind === 'shape' && !!l.forPicture && l.shape !== 'line';
/** A frame with a picture in it. */
export const isFilledFrame = (l: DesignLayer | null | undefined): l is FilledFrame =>
  !!l && l.kind === 'image' && !!l.inFrame;
/** A frame, empty or filled: a picture put on it goes in it. */
export const isFrame = (l: DesignLayer | null | undefined): l is EmptyFrame | FilledFrame =>
  isEmptyFrame(l) || isFilledFrame(l);

/**
 * The frame a chosen picture goes in, by its id: the one frame picked, empty or filled, or the first empty frame
 * among several picked (a photo grid picked whole fills a frame at a time, in reading order). Null when the picture
 * is a new thing on the page instead. A locked frame is left as it is.
 */
export function frameToFill(picked: readonly DesignLayer[]): string | null {
  if (picked.length === 1) {
    const one = picked[0];
    return isFrame(one) && !one.locked ? one.id : null;
  }
  return picked.find((l) => isEmptyFrame(l) && !l.locked)?.id ?? null;
}

/**
 * A new empty frame in the middle of the page, four tenths of its shorter side: bigger than a new shape, since a
 * picture is what's looked at.
 */
export function newFrame(page: PageSize, kind: FrameStarter, count = 0): ShapeLayer {
  const made = newShape(page, kind, FRAME_FILL, count);
  const by = 4 / 3;
  const width = Math.max(8, Math.round(made.width * by));
  const height = Math.max(8, Math.round(made.height * by));
  return {
    ...made,
    x: Math.round(made.x - (width - made.width) / 2),
    y: tidy(made.y - (height - made.height) / 2),
    width,
    height,
    radius: Math.round(made.radius * by),
    forPicture: true,
  };
}

/** The shape a picture in a frame is cut to, for the shape its empty frame is. */
const cutOf = (shape: ShapeKind): PictureFrame | undefined =>
  shape === 'rect' || shape === 'line' ? undefined : shape === 'ellipse' ? 'oval' : shape;
/** And back: the shape an empty frame is, for what its picture was cut to. */
export const frameShapeOf = (frame: PictureFrame | undefined): ShapeKind =>
  !frame || frame === 'box' ? 'rect' : frame === 'oval' ? 'ellipse' : frame;
/** What a frame is cut to, empty or filled: "box", "oval", or a drawn shape's key. */
export const frameCutOf = (l: ShapeLayer | ImageLayer): PictureFrame =>
  (l.kind === 'image' ? l.frame : cutOf(l.shape)) ?? 'box';

/**
 * A frame with this picture in it: an empty frame filled, or a filled one with another picture in place of its own.
 * The thing keeps its id, its box, its turn and its group. The whole picture is what shows, as much of it as fits
 * (`frameShows`).
 */
export function frameFilled(l: ShapeLayer | ImageLayer, picture: DesignPicture): ImageLayer {
  if (l.kind === 'image') {
    const { crop: _crop, pictureFrom: _from, ...kept } = l;
    return { ...kept, picture, inFrame: true };
  }
  const {
    kind: _kind,
    shape,
    fill: _fill,
    fillFrom: _fillFrom,
    stroke: _stroke,
    strokeFrom: _strokeFrom,
    strokeWidth: _strokeWidth,
    forPicture: _forPicture,
    radius,
    ...kept
  } = l;
  const frame = cutOf(shape);
  return {
    ...kept,
    kind: 'image',
    picture,
    radius: shape === 'rect' ? radius : 0,
    ...(frame ? { frame } : {}),
    inFrame: true,
  };
}

/** A filled frame with its picture taken out: the empty frame it was, where it is. */
export function frameEmptied(l: ImageLayer): ShapeLayer {
  const {
    kind: _kind,
    picture: _picture,
    pictureFrom: _from,
    crop: _crop,
    frame,
    inFrame: _inFrame,
    radius,
    ...kept
  } = l;
  const shape = frameShapeOf(frame);
  return {
    ...kept,
    kind: 'shape',
    shape,
    fill: FRAME_FILL,
    stroke: null,
    strokeWidth: 0,
    radius: shape === 'rect' ? radius : 0,
    forPicture: true,
  };
}

const WHOLE: PictureCrop = { x: 0, y: 0, width: 1, height: 1 };

/**
 * The part of a picture a frame shows: the biggest part of what it's cropped to (all of it, uncropped) that is the
 * frame's own shape, about that part's middle. So a picture in a frame is never stretched, whatever shape the frame
 * is made, and a frame put back to the shape it was shows what it showed.
 *
 * `picture` is the picture's size in pixels, `ratio` the frame's width over its height.
 */
export function frameShows(
  picture: PageSize,
  ratio: number,
  crop: PictureCrop | null | undefined = WHOLE,
): PictureCrop {
  const from = crop ?? WHOLE;
  if (!(picture.width > 0 && picture.height > 0 && ratio > 0)) return from;
  const own = (from.width * picture.width) / (from.height * picture.height);
  const width = own > ratio ? (from.width * ratio) / own : from.width;
  const height = own > ratio ? from.height : (from.height * own) / ratio;
  return {
    x: from.x + (from.width - width) / 2,
    y: from.y + (from.height - height) / 2,
    width,
    height,
  };
}

const share = (n: number) => Math.round(Math.min(1, Math.max(0, n)) * 10_000) / 10_000;

/**
 * A picture in a frame with another part of it showing (null for all of it): only the part changes. The frame stays
 * the size and the shape it is, where it is, which is what makes it a frame.
 */
export function frameCropped(to: PictureCrop | null): { crop: PictureCrop | undefined } {
  if (!to) return { crop: undefined };
  const x = share(to.x);
  const y = share(to.y);
  const width = Math.max(0.01, Math.min(share(to.width), 1 - x));
  const height = Math.max(0.01, Math.min(share(to.height), 1 - y));
  const whole = x < 0.001 && y < 0.001 && width > 0.999 && height > 0.999;
  return { crop: whole ? undefined : { x, y, width, height } };
}

// ------------------------------------------------------------------------------------------------ photo grids

/** One frame of a grid, on a square one unit to a side: where its corner is, and how wide and tall it is. */
export type GridCell = readonly [x: number, y: number, width: number, height: number];

export interface PhotoGrid {
  /** What the Assistant asks for it by. Never renamed. */
  readonly key: PhotoGridKey;
  /** What it's called on its tile and to a screen reader. */
  readonly name: string;
  /** Its frames, in reading order: the one a first picture goes in comes first. */
  readonly cells: readonly GridCell[];
}

/** Rows of even columns: `rows(2, 2)` is four, `rows(1, 2)` one above two. */
const rows = (...across: number[]): GridCell[] =>
  across.flatMap((n, row) =>
    Array.from({ length: n }, (_, col): GridCell => [
      col / n,
      row / across.length,
      1 / n,
      1 / across.length,
    ]),
  );
/** Columns of even rows: `columns(1, 2)` is one beside two. */
const columns = (...down: number[]): GridCell[] =>
  down.flatMap((n, col) =>
    Array.from({ length: n }, (_, row): GridCell => [
      col / down.length,
      row / n,
      1 / down.length,
      1 / n,
    ]),
  );
/** A big frame taking `big` of the way along one side, and `n` small ones sharing the rest. */
const beside = (big: number, n: number, bigFirst: boolean): GridCell[] => {
  const small = Array.from({ length: n }, (_, i): GridCell => [
    bigFirst ? big : 0,
    i / n,
    1 - big,
    1 / n,
  ]);
  const one: GridCell = [bigFirst ? 0 : 1 - big, 0, big, 1];
  return bigFirst ? [one, ...small] : [...small, one];
};
const above = (big: number, n: number, bigFirst: boolean): GridCell[] => {
  const small = Array.from({ length: n }, (_, i): GridCell => [
    i / n,
    bigFirst ? big : 0,
    1 / n,
    1 - big,
  ]);
  const one: GridCell = [0, bigFirst ? 0 : 1 - big, 1, big];
  return bigFirst ? [one, ...small] : [...small, one];
};

/** Every grid's key, in the order the list shows them. */
export const PHOTO_GRID_KEYS = [
  'two-across',
  'two-down',
  'three-across',
  'three-down',
  'four',
  'big-left',
  'big-right',
  'big-top',
  'big-bottom',
  'big-top-three',
  'big-left-three',
  'one-two',
  'six',
  'nine',
] as const;
export type PhotoGridKey = (typeof PHOTO_GRID_KEYS)[number];

const GRID_DEFS: Readonly<Record<PhotoGridKey, readonly [name: string, cells: GridCell[]]>> = {
  'two-across': ['Two side by side', rows(2)],
  'two-down': ['Two, one above the other', rows(1, 1)],
  'three-across': ['Three side by side', rows(3)],
  'three-down': ['Three in a column', rows(1, 1, 1)],
  four: ['Four', rows(2, 2)],
  'big-left': ['One big, two beside it', beside(0.6, 2, true)],
  'big-right': ['Two, and one big beside them', beside(0.6, 2, false)],
  'big-top': ['One big, two under it', above(0.6, 2, true)],
  'big-bottom': ['Two, and one big under them', above(0.6, 2, false)],
  'big-top-three': ['One big, three under it', above(0.64, 3, true)],
  'big-left-three': ['One big, three beside it', beside(0.64, 3, true)],
  'one-two': ['One beside two columns', columns(1, 2, 2)],
  six: ['Six', rows(3, 3)],
  nine: ['Nine', rows(3, 3, 3)],
};

export const PHOTO_GRIDS: readonly PhotoGrid[] = PHOTO_GRID_KEYS.map((key) => ({
  key,
  name: GRID_DEFS[key][0],
  cells: GRID_DEFS[key][1],
}));

const GRID_BY_KEY: ReadonlyMap<string, PhotoGrid> = new Map(PHOTO_GRIDS.map((g) => [g.key, g]));
export const photoGrid = (key: string): PhotoGrid | null => GRID_BY_KEY.get(key) ?? null;
export const isPhotoGrid = (key: unknown): key is PhotoGridKey =>
  typeof key === 'string' && GRID_BY_KEY.has(key);

/** How far a new grid stays in from the page's edges, and how far apart its frames are: shares of its shorter side. */
const GRID_MARGIN = 0.05;
const GRID_GAP = 0.015;

/** Where a new grid goes when nobody says: the page, a little in from its edges. */
export function gridBoxOn(page: PageSize): Box {
  const edge = Math.round(Math.min(page.width, page.height) * GRID_MARGIN);
  return {
    x: edge,
    y: edge,
    width: Math.max(8, page.width - 2 * edge),
    height: Math.max(8, page.height - 2 * edge),
  };
}

/** Each frame of a grid as a box inside `box`, with an even gap between neighbors and none at the grid's own edges. */
export function gridBoxes(grid: PhotoGrid, box: Box): Box[] {
  const gap = Math.min(box.width, box.height) * GRID_GAP;
  const edge = (at: number) => (at > 0.001 && at < 0.999 ? gap / 2 : 0);
  return grid.cells.map(([cx, cy, cw, ch]) => {
    const left = box.x + cx * box.width + edge(cx);
    const top = box.y + cy * box.height + edge(cy);
    const right = box.x + (cx + cw) * box.width - edge(cx + cw);
    const bottom = box.y + (cy + ch) * box.height - edge(cy + ch);
    return {
      x: tidy(left),
      y: tidy(top),
      width: tidy(Math.max(1, right - left)),
      height: tidy(Math.max(1, bottom - top)),
    };
  });
}

/**
 * A new photo grid: its frames, empty, grouped so they're picked, moved and resized as one. It fills the page a
 * little in from the edges, or `box` when one is given.
 */
export function newPhotoGrid(page: PageSize, key: string, box?: Box): ShapeLayer[] {
  const grid = photoGrid(key);
  if (!grid) return [];
  const group = newLayerId();
  return gridBoxes(grid, box ?? gridBoxOn(page)).map((b) => ({
    id: newLayerId(),
    kind: 'shape' as const,
    shape: 'rect' as const,
    ...b,
    rotation: 0,
    opacity: 1,
    locked: false,
    ...(grid.cells.length > 1 ? { group } : {}),
    fill: FRAME_FILL,
    stroke: null,
    strokeWidth: 0,
    radius: 0,
    forPicture: true,
  }));
}
