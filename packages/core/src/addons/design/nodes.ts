/**
 * How a design's things are drawn (docs/designstudio.md, "One copy of the drawing code"): each thing made into the
 * drawing engine's shape and dressed with its every setting, a page laid out off-screen, and the box a drawn thing
 * fills. The editor's page, a download, a small picture and a file the worker draws all come from here, so none of
 * them is ever drawn a second way.
 *
 * It names no engine: whoever draws hands theirs over (`NodeKit`). That is Konva, in the browser
 * (apps/web/src/addons/design/editor/stage.ts) and in the worker (apps/worker/src/addons/design/draw.ts), each on
 * its own kind of canvas. So core stays free of it, and the API never loads it. Browser-safe and pure.
 *
 * An icon, a QR code, a graphic, a picture cut to a shape or in a frame (./frames.ts), highlighted words and the
 * drawn shapes (a triangle, a star, an arrow: ./shapes.ts) are drawn by hand here, with the engine's pen (`Pen`): each is one of the engine's five shapes given
 * its own drawing, so the worker still loads only those five. Words drawn more than once (a solid shadow, depth,
 * a trail, a color split, a shifted fill) are the engine's own drawing of them, asked for once for each copy
 * (`drawWords`). A shape or words in 3D (./threed.ts) are drawn more than once too: the face again and again in its
 * sides' color, from where its back is to where it is, then the face itself, each one turned as the face is
 * (`drawSolidShape`, `drawSolidWords`). Curved and wavy words (./curve.ts) are the engine's own drawing too: it draws them a letter at a
 * time, and each letter is moved onto the arc or the wave and turned as it goes (`bendLetters`).
 *
 * A design that plays (./motion.ts) is the same drawing at each moment: a page laid out once, and its things put
 * where they are just then (`posePage`). Words that come in a letter, a word or a line at a time are the engine's
 * own letters too, each moved and faded as it's drawn (`playLetters`).
 */
import {
  chartWeights,
  threeDBase,
  threeDOf,
  type DesignLayer,
  type DesignPage,
  type DesignPicture,
  type PictureCrop,
  type TextLayer,
  type ThreeD,
} from './doc';
import { mixColors } from '../../look/colour';
import { chartMarks, type ChartMark, type ChartMeasure, type ChartSpec } from './charts';
import { clipAt, type ClipMoment, type DesignClip } from './clips';
import { tableMarks, type TableSpec } from './drawn-tables';
import {
  bendMiddle,
  bendOf,
  bentArc,
  bentSpot,
  bentTall,
  isBent,
  lineRadius,
  wrapAt,
  type Bend,
  type BentWords,
} from './curve';
import { FRAME_FILL, FRAME_MARK, frameShows } from './frames';
import { designGraphic, graphicInks, graphicPartColor } from './graphics';
import { ICON_GRID, ICON_LINE, iconStrokes } from './icons';
import { turnedBox, type Box, type PageSize } from './layout';
import {
  isWordMotion,
  letterPose,
  lettersAt,
  poseAt,
  posedAttrs,
  wordUnit,
  type LettersPlay,
  type MotionStage,
  type WordUnits,
} from './motion';
import { drawnShape } from './shapes';
import { pageSizeOn } from './sizes';
import { threeDBack, threeDFace, threeDShadow, threeDSide } from './threed';

/** A shape of the drawing engine's, as far as this file needs to know one. */
export interface DrawnNode {
  setAttrs(attrs: Record<string, unknown>): unknown;
  getAttr(name: string): unknown;
  getClassName(): string;
  x(): number;
  y(): number;
  width(): number;
  height(): number;
  scaleX(): number;
  scaleY(): number;
  rotation(): number;
  /** How many times its own size it's drawn, with everything it sits in counted. */
  getAbsoluteScale?(): { x: number; y: number };
}

type Maker<T = DrawnNode> = new (config: Record<string, unknown>) => T;

/** The engine's own shapes: what a thing on a page is made of. */
export interface NodeKit {
  readonly Text: Maker;
  readonly Image: Maker;
  readonly Rect: Maker;
  readonly Ellipse: Maker;
  readonly Line: Maker;
}

/** A page laid out off-screen, as far as this file needs to know one. */
export interface DrawnLayer {
  add(...nodes: unknown[]): unknown;
  draw(): unknown;
}
export interface DrawnStage {
  add(...layers: unknown[]): unknown;
  destroy(): unknown;
}
/** The engine whole: its shapes, and a stage with a layer to put them on. */
export interface StageKit extends NodeKit {
  readonly Stage: Maker<DrawnStage>;
  readonly Layer: Maker<DrawnLayer>;
}

/**
 * Where a design's pictures come from, for whoever is drawing: the browser asks Storage for each by its address, the
 * worker reads each from Storage itself.
 */
export interface PictureSource {
  /** What a picture is known by: its address. */
  srcOf(picture: DesignPicture): string;
  /** The picture, when it's already here. */
  have(src: string): unknown;
  /** The picture, once it's here. */
  load(src: string): Promise<unknown>;
  /**
   * A QR code's squares for a link; null when the link can't be made into one. Left out by whoever draws no QR
   * codes: one is then drawn as an empty box.
   */
  qr?(link: string): QrSquares | null;
  /**
   * Whether an empty frame (./frames.ts) carries its mark, a small picture in its middle that says a picture goes
   * there. The page being worked on does; a file, a small picture and anything the worker draws never do.
   */
  readonly marks?: boolean;
}

/** A QR code as its squares: `size` to a side, row by row, each dark or not. */
export interface QrSquares {
  readonly size: number;
  readonly data: ArrayLike<number | boolean>;
}

/**
 * The engine's pen, as far as this file draws with it: a canvas's own, with the engine's way of setting a style
 * (`setAttr`) and of finishing a shape so that it can be picked (`fillStrokeShape`).
 */
interface Pen {
  beginPath(): void;
  closePath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  bezierCurveTo(ax: number, ay: number, bx: number, by: number, x: number, y: number): void;
  rect(x: number, y: number, width: number, height: number): void;
  ellipse(
    x: number,
    y: number,
    radiusX: number,
    radiusY: number,
    turn: number,
    from: number,
    to: number,
    back?: boolean,
  ): void;
  clip(): void;
  fill(): void;
  stroke(): void;
  fillRect(x: number, y: number, width: number, height: number): void;
  drawImage(image: unknown, ...where: number[]): void;
  setAttr(name: string, value: unknown): void;
  fillStrokeShape(shape: unknown): void;
  save(): void;
  restore(): void;
  translate(x: number, y: number): void;
  rotate(angle: number): void;
  /** Draws from here on slanted and squeezed: `x` across is `a * x + c * y + e`, `y` down is `b * x + d * y + f`. */
  transform(a: number, b: number, c: number, d: number, e: number, f: number): void;
  arc(x: number, y: number, radius: number, from: number, to: number, back?: boolean): void;
  /** Words, in the font, lining up and baseline the pen is set to. */
  fillText(text: string, x: number, y: number): void;
  measureText(text: string): { width: number };
  /** How see-through the pen is drawing now. */
  readonly globalAlpha?: number;
  /** What it draws on: how many of its pixels make one of the page's. */
  getCanvas?(): { getPixelRatio?(): number } | undefined;
}
/** What a shape's own drawing is handed: the pen, and the shape. */
type Draw = (pen: Pen, shape: DrawnNode) => void;

const num = (node: DrawnNode, name: string): number => Number(node.getAttr(name) ?? 0);

/** Picked anywhere in its box: an icon's thin lines and a QR code's gaps would be hard to hit. */
const hitBox: Draw = (pen, shape) => {
  pen.beginPath();
  pen.rect(0, 0, shape.width(), shape.height());
  pen.closePath();
  pen.fillStrokeShape(shape);
};

/** An icon: its outline stretched to the box, as a round-ended line a twelfth of the box thick. */
const drawIcon: Draw = (pen, shape) => {
  const kx = shape.width() / ICON_GRID;
  const ky = shape.height() / ICON_GRID;
  pen.beginPath();
  for (const s of iconStrokes(String(shape.getAttr('icon') ?? ''))) {
    if (s[0] === 'M') pen.moveTo(s[1] * kx, s[2] * ky);
    else if (s[0] === 'L') pen.lineTo(s[1] * kx, s[2] * ky);
    else if (s[0] === 'C')
      pen.bezierCurveTo(s[1] * kx, s[2] * ky, s[3] * kx, s[4] * ky, s[5] * kx, s[6] * ky);
    else pen.closePath();
  }
  pen.setAttr('lineWidth', ICON_LINE * Math.min(kx, ky));
  pen.setAttr('lineCap', 'round');
  pen.setAttr('lineJoin', 'round');
  pen.setAttr('strokeStyle', String(shape.getAttr('ink') ?? '#000000'));
  pen.stroke();
};

/**
 * A graphic (./graphics.ts): each of its parts stretched to the box, bottom to top, filled or drawn as a round-ended
 * line in the color it's given. A line is as thick as its share of the box's shorter side, so a ribbon made longer
 * keeps its lines even.
 */
const drawGraphic: Draw = (pen, shape) => {
  const graphic = designGraphic(String(shape.getAttr('graphic') ?? ''));
  if (!graphic) return;
  const kx = shape.width();
  const ky = shape.height();
  const inks = (shape.getAttr('inks') as readonly string[] | undefined) ?? [];
  for (const part of graphic.parts) {
    pen.beginPath();
    for (const s of part.outline) {
      if (s[0] === 'M') pen.moveTo(s[1] * kx, s[2] * ky);
      else if (s[0] === 'L') pen.lineTo(s[1] * kx, s[2] * ky);
      else if (s[0] === 'C')
        pen.bezierCurveTo(s[1] * kx, s[2] * ky, s[3] * kx, s[4] * ky, s[5] * kx, s[6] * ky);
      else pen.closePath();
    }
    const color = graphicPartColor(part, inks);
    if (part.line) {
      pen.setAttr('lineWidth', part.line * Math.min(kx, ky));
      pen.setAttr('lineCap', 'round');
      pen.setAttr('lineJoin', 'round');
      pen.setAttr('strokeStyle', color);
      pen.stroke();
    } else {
      pen.setAttr('fillStyle', color);
      pen.fill();
    }
  }
};

/** A box with its corners rounded, as a path. */
function roundBox(pen: Pen, x: number, y: number, width: number, height: number, corners: number) {
  const r = Math.max(0, Math.min(corners, width / 2, height / 2));
  pen.beginPath();
  if (r > 0) {
    const quarter = Math.PI / 2;
    pen.moveTo(x + r, y);
    pen.lineTo(x + width - r, y);
    pen.arc(x + width - r, y + r, r, -quarter, 0);
    pen.lineTo(x + width, y + height - r);
    pen.arc(x + width - r, y + height - r, r, 0, quarter);
    pen.lineTo(x + r, y + height);
    pen.arc(x + r, y + height - r, r, quarter, 2 * quarter);
    pen.lineTo(x, y + r);
    pen.arc(x + r, y + r, r, 2 * quarter, 3 * quarter);
  } else pen.rect(x, y, width, height);
  pen.closePath();
}

/** The words `base` a chart asks for, as the canvas calls them. */
const CHART_BASE = { top: 'top', middle: 'middle', bottom: 'bottom' } as const;

/** A font at a size, as the canvas reads one: its regular weight, or its bold. */
function fontAt(
  font: string,
  weights: readonly number[],
): (size: number, strong: boolean) => string {
  const family = `"${font}", sans-serif`;
  const [regular, bold] = weights;
  return (size, strong) => `${strong ? bold : regular} ${Math.max(1, size)}px ${family}`;
}

/** The font a chart's or a table's words are in at a size. */
const marksFont = (
  shape: Pick<DrawnNode, 'getAttr'>,
): ((size: number, strong: boolean) => string) =>
  fontAt(
    String(shape.getAttr('font') ?? 'Inter'),
    (shape.getAttr('weights') as readonly number[] | undefined) ?? [400, 700],
  );

/** How wide words come out in a chart's or a table's own font, asked of the pen that draws them. */
function marksMeasure(
  pen: Pick<Pen, 'setAttr' | 'measureText'>,
  shape: Pick<DrawnNode, 'getAttr'>,
): ChartMeasure {
  const fontOf = marksFont(shape);
  return (text, size, strong) => {
    pen.setAttr('font', fontOf(size, strong));
    return pen.measureText(text).width;
  };
}

/**
 * The marks a chart or a table is made of (./charts.ts), each put on with the pen. `lay` lays the thing out with
 * the pen's own measure, so its words are measured in the very font they're drawn in.
 */
function drawMarks(
  pen: Pen,
  shape: Pick<DrawnNode, 'getAttr'>,
  lay: (measure: ChartMeasure) => ChartMark[],
): void {
  const fontOf = marksFont(shape);
  const shows = pen.globalAlpha ?? 1;
  for (const m of lay(marksMeasure(pen, shape))) {
    pen.setAttr('globalAlpha', shows * (m.alpha ?? 1));
    if (m.is === 'box') {
      roundBox(pen, m.x, m.y, m.width, m.height, m.radius);
      pen.setAttr('fillStyle', m.color);
      pen.fill();
    } else if (m.is === 'shape') {
      pen.beginPath();
      m.points.forEach(([x, y], i) => (i ? pen.lineTo(x, y) : pen.moveTo(x, y)));
      pen.closePath();
      pen.setAttr('fillStyle', m.color);
      pen.fill();
    } else if (m.is === 'line') {
      pen.beginPath();
      m.points.forEach(([x, y], i) => (i ? pen.lineTo(x, y) : pen.moveTo(x, y)));
      pen.setAttr('lineWidth', m.thick);
      pen.setAttr('lineCap', 'round');
      pen.setAttr('lineJoin', 'round');
      pen.setAttr('strokeStyle', m.color);
      pen.stroke();
    } else if (m.is === 'slice') {
      pen.beginPath();
      pen.arc(m.cx, m.cy, m.r, m.from, m.to);
      if (m.inner > 0) pen.arc(m.cx, m.cy, m.inner, m.to, m.from, true);
      else pen.lineTo(m.cx, m.cy);
      pen.closePath();
      pen.setAttr('fillStyle', m.color);
      pen.fill();
    } else if (m.is === 'arc') {
      const whole = m.to - m.from >= Math.PI * 2 - 0.0001;
      pen.beginPath();
      pen.arc(m.cx, m.cy, m.r, m.from, m.to);
      pen.setAttr('lineWidth', m.thick);
      pen.setAttr('lineCap', whole ? 'butt' : 'round');
      pen.setAttr('strokeStyle', m.color);
      pen.stroke();
    } else if (m.is === 'dot') {
      pen.beginPath();
      pen.arc(m.cx, m.cy, m.r, 0, Math.PI * 2);
      pen.closePath();
      pen.setAttr('fillStyle', m.color);
      pen.fill();
    } else {
      pen.setAttr('font', fontOf(m.size, m.bold));
      pen.setAttr('textAlign', m.align);
      pen.setAttr('textBaseline', CHART_BASE[m.base]);
      pen.setAttr('fillStyle', m.color);
      pen.fillText(m.text, m.x, m.y);
    }
  }
  pen.setAttr('globalAlpha', shows);
}

/**
 * A chart (./charts.ts): laid out in its box as it's drawn, and then each mark is put on with the pen. Nothing of
 * the layout is kept: a chart made wider is laid out again for its new box.
 */
const drawChart: Draw = (pen, shape) => {
  const spec = shape.getAttr('spec') as ChartSpec | undefined;
  if (!spec) return;
  drawMarks(pen, shape, (measure) => chartMarks(spec, shape.width(), shape.height(), measure));
};

/**
 * A table (./drawn-tables.ts): laid out in its box as it's drawn, like a chart. `typing` is the cell being typed in,
 * in the editor: its words are left off, so the ones being typed aren't drawn twice.
 */
const drawTable: Draw = (pen, shape) => {
  const spec = shape.getAttr('spec') as TableSpec | undefined;
  if (!spec) return;
  const typing = shape.getAttr('typing') as readonly [number, number] | null | undefined;
  drawMarks(pen, shape, (measure) =>
    tableMarks(spec, shape.width(), shape.height(), measure, typing),
  );
};

/**
 * How wide words come out in a font, asked of a plain canvas pen: the same sums a table and a chart are measured by
 * as they're drawn. The editor lays a table out with it, to find the cell under the pointer, to put a box to type
 * in over a cell, and to keep the table as tall as its words need (./drawn-tables.ts, `tableHeightAfter`).
 */
export function fontMeasure(
  pen: { font: string; measureText(text: string): { width: number } },
  font: string,
): ChartMeasure {
  const fontOf = fontAt(font, chartWeights(font));
  return (text, size, strong) => {
    pen.font = fontOf(size, strong);
    return pen.measureText(text).width;
  };
}

/**
 * A drawn shape: its outline stretched to the box, then filled and outlined like a box. Finished the engine's way,
 * so it's picked by its own shape: a click between a star's points goes through to what's behind.
 */
const drawShape: Draw = (pen, shape) => {
  const kx = shape.width();
  const ky = shape.height();
  pen.beginPath();
  for (const s of drawnShape(String(shape.getAttr('drawn') ?? ''))?.outline ?? []) {
    if (s[0] === 'M') pen.moveTo(s[1] * kx, s[2] * ky);
    else if (s[0] === 'L') pen.lineTo(s[1] * kx, s[2] * ky);
    else if (s[0] === 'C')
      pen.bezierCurveTo(s[1] * kx, s[2] * ky, s[3] * kx, s[4] * ky, s[5] * kx, s[6] * ky);
    else pen.closePath();
  }
  pen.fillStrokeShape(shape);
};

/**
 * The quiet edge a QR code needs around it to be read, in squares, as the standard asks: only where it has a color
 * of its own behind. With none, the page around it is its quiet edge.
 */
const QR_QUIET = 4;

/** A QR code: its paper, when it has one, with a quiet edge; then every dark square, filled in one go so none shows a seam. */
const drawQr: Draw = (pen, shape) => {
  const width = shape.width();
  const height = shape.height();
  const paper = shape.getAttr('paper') as string | null | undefined;
  const squares = shape.getAttr('squares') as QrSquares | null | undefined;
  if (paper) {
    pen.setAttr('fillStyle', paper);
    pen.fillRect(0, 0, width, height);
  }
  if (!squares) {
    // No code can be made (or nobody here makes them): an empty box, so the page still shows where it goes.
    pen.setAttr('strokeStyle', String(shape.getAttr('ink') ?? '#000000'));
    pen.setAttr('lineWidth', Math.max(1, Math.min(width, height) / 60));
    pen.beginPath();
    pen.rect(0, 0, width, height);
    pen.closePath();
    pen.stroke();
    return;
  }
  const quiet = paper ? QR_QUIET : 0;
  const across = squares.size + 2 * quiet;
  const cw = width / across;
  const ch = height / across;
  pen.beginPath();
  for (let row = 0; row < squares.size; row++) {
    for (let col = 0; col < squares.size; col++) {
      if (!squares.data[row * squares.size + col]) continue;
      // A run of dark squares along a row is one box.
      let end = col;
      while (end + 1 < squares.size && squares.data[row * squares.size + end + 1]) end++;
      pen.rect((col + quiet) * cw, (row + quiet) * ch, (end - col + 1) * cw, ch);
      col = end;
    }
  }
  pen.setAttr('fillStyle', String(shape.getAttr('ink') ?? '#000000'));
  pen.fill();
};

/** How big a picture is, in its own pixels as it came. */
function sizeOfImage(image: unknown): PageSize {
  const size = image as {
    naturalWidth?: number;
    naturalHeight?: number;
    videoWidth?: number;
    videoHeight?: number;
    width?: number;
    height?: number;
  };
  // A video clip's player, drawn as a picture while a design plays, says its size its own way.
  return {
    width: Number(size.naturalWidth || size.videoWidth || size.width || 0),
    height: Number(size.naturalHeight || size.videoHeight || size.height || 0),
  };
}

/**
 * The outline a picture is cut to, or an empty frame is, as a path on a box: a circle or oval as big as the box, a
 * drawn shape stretched to it, or the box itself with its corners rounded.
 */
function cutPath(pen: Pen, cut: unknown, width: number, height: number, corners: number): void {
  const outline = typeof cut === 'string' && cut !== 'oval' ? drawnShape(cut)?.outline : undefined;
  pen.beginPath();
  if (cut === 'oval') {
    pen.ellipse(width / 2, height / 2, width / 2, height / 2, 0, 0, Math.PI * 2, false);
  } else if (outline) {
    for (const s of outline) {
      if (s[0] === 'M') pen.moveTo(s[1] * width, s[2] * height);
      else if (s[0] === 'L') pen.lineTo(s[1] * width, s[2] * height);
      else if (s[0] === 'C')
        pen.bezierCurveTo(
          s[1] * width,
          s[2] * height,
          s[3] * width,
          s[4] * height,
          s[5] * width,
          s[6] * height,
        );
      else pen.closePath();
    }
  } else {
    const r = Math.max(0, Math.min(corners, width / 2, height / 2));
    if (r > 0) {
      const quarter = Math.PI / 2;
      pen.moveTo(r, 0);
      pen.lineTo(width - r, 0);
      pen.arc(width - r, r, r, -quarter, 0);
      pen.lineTo(width, height - r);
      pen.arc(width - r, height - r, r, 0, quarter);
      pen.lineTo(r, height);
      pen.arc(r, height - r, r, quarter, 2 * quarter);
      pen.lineTo(0, r);
      pen.arc(r, r, r, 2 * quarter, 3 * quarter);
    } else pen.rect(0, 0, width, height);
  }
  pen.closePath();
}

/**
 * A picture cut to a shape, or in a frame: the part of it that shows, drawn inside the outline. In a frame that part
 * is as much of the picture as fits the frame's own shape (`frameShows`), so it's never stretched; out of one, it's
 * the part the picture is cropped to, stretched to the box that part gave it. A frame whose picture isn't here yet is
 * the pale place it will fill.
 */
const drawCut: Draw = (pen, shape) => {
  const image = shape.getAttr('image');
  const inFrame = !!shape.getAttr('inFrame');
  if (!image && !inFrame) return;
  const width = shape.width();
  const height = shape.height();
  cutPath(pen, shape.getAttr('cut'), width, height, num(shape, 'corners'));
  if (!image) {
    pen.setAttr('fillStyle', FRAME_FILL);
    pen.fill();
    return;
  }
  pen.clip();
  if (inFrame) {
    const size = sizeOfImage(image);
    if (!(size.width > 0 && size.height > 0 && width > 0 && height > 0)) return;
    const shows = frameShows(
      size,
      width / height,
      shape.getAttr('shows') as PictureCrop | undefined,
    );
    pen.drawImage(
      image,
      shows.x * size.width,
      shows.y * size.height,
      shows.width * size.width,
      shows.height * size.height,
      0,
      0,
      width,
      height,
    );
    return;
  }
  const cw = num(shape, 'cropWidth');
  const ch = num(shape, 'cropHeight');
  if (cw > 0 && ch > 0)
    pen.drawImage(image, num(shape, 'cropX'), num(shape, 'cropY'), cw, ch, 0, 0, width, height);
  else pen.drawImage(image, 0, 0, width, height);
};

/**
 * An empty frame: its shape in its pale fill. On the page being worked on it carries a small picture in its middle
 * (`marks`), so it reads as a place for a picture; a file shows the shape alone.
 */
const drawEmptyFrame: Draw = (pen, shape) => {
  const width = shape.width();
  const height = shape.height();
  cutPath(pen, shape.getAttr('cut'), width, height, num(shape, 'corners'));
  pen.setAttr('fillStyle', String(shape.getAttr('frameFill') ?? FRAME_FILL));
  pen.fill();
  if (!shape.getAttr('marks')) return;
  // A small picture: a box, a sun in its corner, and hills along its foot.
  const side = Math.min(width, height) * 0.3;
  const tall = side * 0.78;
  const left = (width - side) / 2;
  const top = (height - tall) / 2;
  pen.setAttr('strokeStyle', FRAME_MARK);
  pen.setAttr('lineWidth', side * 0.07);
  pen.setAttr('lineCap', 'round');
  pen.setAttr('lineJoin', 'round');
  pen.beginPath();
  pen.rect(left, top, side, tall);
  pen.closePath();
  pen.stroke();
  pen.beginPath();
  pen.arc(left + side * 0.3, top + tall * 0.32, side * 0.09, 0, Math.PI * 2);
  pen.closePath();
  pen.stroke();
  pen.beginPath();
  pen.moveTo(left, top + tall * 0.8);
  pen.lineTo(left + side * 0.34, top + tall * 0.52);
  pen.lineTo(left + side * 0.56, top + tall * 0.74);
  pen.lineTo(left + side * 0.72, top + tall * 0.6);
  pen.lineTo(left + side, top + tall * 0.84);
  pen.stroke();
};

/** A line of words as the engine laid it out. */
interface DrawnLine {
  readonly width: number;
  readonly text?: string;
}
/** A box of words, as far as this file reads the engine's own: its lines, and its own drawing of them. */
type DrawnWords = DrawnNode & {
  readonly textArr?: readonly DrawnLine[];
  _sceneFunc?(pen: Pen): void;
  _fillFunc?(pen: Pen): void;
  _strokeFunc?(pen: Pen): void;
  measureSize?(text: string): {
    readonly fontBoundingBoxAscent?: number;
    readonly fontBoundingBoxDescent?: number;
  };
};

/** Where a line starts in the room its box gives it, lined up as the box says. */
const lineStart = (shape: DrawnNode, room: number, wide: number): number => {
  const align = String(shape.getAttr('align') ?? 'left');
  return align === 'right' ? room - wide : align === 'center' ? (room - wide) / 2 : 0;
};

// ------------------------------------------------------------------------------------------------ curved words

/** Bent words as they're drawn now: their arc or their waves, their lines, and how tall they'd be straight. */
interface BentNow {
  readonly bend: Bend;
  readonly lines: readonly DrawnLine[];
  readonly count: number;
  readonly tall: number;
}

/** What a box of words' bend is worked out from, as it stands on its shape. */
const wordsOn = (node: DrawnNode): BentWords => ({
  size: num(node, 'fontSize'),
  lineHeight: num(node, 'lineHeight'),
  curve: num(node, 'curve'),
  wave: num(node, 'wave'),
  waves: num(node, 'waves') || undefined,
});

/**
 * Where a bent line's words start along its room, and how far they're drawn together. A line may be a little longer
 * than its room before it wraps (`wrapAt`); one that is, is drawn together to fit, so words never run past the ends
 * of their arc or their waves.
 */
function lineFit(shape: DrawnNode, bend: Bend, wide: number): { start: number; squeeze: number } {
  const squeeze = wide > bend.room ? bend.room / wide : 1;
  return { start: lineStart(shape, bend.room, wide * squeeze), squeeze };
}

/** A box of words' bend as it stands on its shape; null for straight words, and for anything else. */
function bentNow(node: DrawnNode): BentNow | null {
  if (!node.getAttr('curve') && !node.getAttr('wave')) return null;
  const bend = bendOf(num(node, 'frameWide'), wordsOn(node));
  if (!bend) return null;
  const lines = (node as DrawnWords).textArr ?? [];
  const count = Math.max(1, lines.length);
  return { bend, lines, count, tall: count * bend.lineTall };
}

/** What the engine says of a letter it's about to draw: where on its straight line, and with which pen. */
interface DrawnLetter {
  readonly x: number;
  readonly width: number;
  readonly lineIndex: number;
  /** Which letter of its line it is, counted from 0. */
  readonly column: number;
  readonly context: Pen;
}

/** Moves the pen so the letter about to be drawn lands on the arc or the wave, standing on it. */
function ontoBend(node: DrawnNode, now: BentNow, letter: DrawnLetter): void {
  const wide = now.lines[letter.lineIndex]?.width ?? 0;
  const fit = lineFit(node, now.bend, wide);
  const drawn = letter.x + letter.width / 2;
  // The engine lined the words up in the room it was told of; here they're lined up along their arc's.
  const along = fit.start + (drawn - lineStart(node, node.width(), wide)) * fit.squeeze;
  const spot = bentSpot(now.bend, now.tall, letter.lineIndex, now.count, along);
  letter.context.translate(spot.x, spot.y);
  letter.context.rotate(spot.turn);
  // The engine draws from the letter's place on the straight line: the middle of that line is now on the arc.
  letter.context.translate(-drawn, -(letter.lineIndex + 0.5) * now.bend.lineTall);
}

/**
 * Moves the pen so the letter the engine is about to draw lands on the arc or the wave, standing on it. The engine asks before
 * each letter and puts the pen back after it, so the letter is its own drawing: its font, its fill and edge, its
 * spacing. Only where it lands changes.
 */
const bendLetters =
  (node: DrawnNode) =>
  (letter: DrawnLetter): void => {
    const now = bentNow(node);
    if (now) ontoBend(node, now, letter);
  };

// ------------------------------------------------------------------------------------------------ words that move

/** Words into letters the way the engine does it: an emoji made of several parts is one. */
const lettersOf: (text: string) => string[] = (() => {
  const Segmenter = (
    globalThis as {
      Intl?: {
        Segmenter?: new () => { segment(text: string): Iterable<{ readonly segment: string }> };
      };
    }
  ).Intl?.Segmenter;
  if (!Segmenter) return (text: string) => [...text];
  const segmenter = new Segmenter();
  return (text: string) => Array.from(segmenter.segment(text), (s) => s.segment);
})();

/** A box of words as the engine laid it out, counted: for words that come in a piece at a time. */
interface WordsLaid {
  readonly units: WordUnits;
  /** Each line's letters. */
  readonly letters: readonly (readonly string[])[];
  /** How many letters come before each line. */
  readonly before: readonly number[];
  /** Which word each letter of each line is in, counted from the first word of the box. */
  readonly wordOf: readonly (readonly number[])[];
  /** Where the engine's own drawing of a whole line puts each letter, from the line's start: worked out as asked. */
  readonly kerned: (number | undefined)[][];
}
/** Kept by the engine's own lines, which it makes afresh whenever the words are laid out again. */
const laidWords = new WeakMap<object, WordsLaid>();

function wordsLaid(node: DrawnNode): WordsLaid | null {
  const lines = (node as DrawnWords).textArr;
  if (!lines?.length) return null;
  const had = laidWords.get(lines);
  if (had) return had;
  const letters = lines.map((l) => lettersOf(l.text ?? ''));
  const before: number[] = [];
  const wordOf: number[][] = [];
  let count = 0;
  let word = -1;
  for (const line of letters) {
    before.push(count);
    count += line.length;
    // A line starts a word, whatever came before it; a gap ends one.
    let inWord = false;
    wordOf.push(
      line.map((letter) => {
        if (/^\s+$/.test(letter)) inWord = false;
        else if (!inWord) {
          inWord = true;
          word += 1;
        }
        return Math.max(0, word);
      }),
    );
  }
  const laid: WordsLaid = {
    units: { letters: Math.max(1, count), words: Math.max(1, word + 1), lines: lines.length },
    letters,
    before,
    wordOf,
    kerned: lines.map(() => []),
  };
  laidWords.set(lines, laid);
  return laid;
}

/**
 * How far along its line the engine's own drawing of the whole line puts a letter. A line drawn whole has its
 * letters tucked together where their shapes allow (an A under a V); drawn a letter at a time they aren't. So a
 * letter drawn on its own is moved to where it sits in the line: the words up to and with it, less the letter.
 */
function tuckedAt(laid: WordsLaid, letter: DrawnLetter): number {
  const line = laid.kerned[letter.lineIndex];
  const letters = laid.letters[letter.lineIndex];
  if (!line || !letters) return letter.x;
  let at = line[letter.column];
  if (at === undefined) {
    at =
      letter.context.measureText(letters.slice(0, letter.column + 1).join('')).width - letter.width;
    line[letter.column] = at;
  }
  return at;
}

/**
 * Draws words a letter at a time while they come in or go out a piece at a time (`letterPlay`: ./motion.ts): each
 * letter where its piece is just then, and as faint. Bent words are put on their arc or their waves first, so a
 * letter rises along its own upright. Straight words are laid out as the engine draws them whole, so each letter is
 * put back where the whole line has it (`tuckedAt`): nothing shifts as the words come to rest.
 */
const playLetters =
  (node: DrawnNode) =>
  (letter: DrawnLetter): void => {
    const now = bentNow(node);
    const laid = wordsLaid(node);
    if (now) ontoBend(node, now, letter);
    else if (laid && !num(node, 'letterSpacing')) {
      const lines = (node as DrawnWords).textArr ?? [];
      const start = lineStart(node, node.width(), lines[letter.lineIndex]?.width ?? 0);
      letter.context.translate(tuckedAt(laid, letter) - (letter.x - start), 0);
    }
    const play = node.getAttr('letterPlay') as LettersPlay | undefined;
    if (!play || !laid) return;
    const piece =
      play.kind === 'lines'
        ? letter.lineIndex
        : play.kind === 'words'
          ? (laid.wordOf[letter.lineIndex]?.[letter.column] ?? 0)
          : (laid.before[letter.lineIndex] ?? 0) + letter.column;
    const pose = letterPose(play, piece, laid.units[wordUnit(play.kind)], num(node, 'fontSize'));
    if (pose.dx || pose.dy) letter.context.translate(pose.dx, pose.dy);
    if (pose.alpha < 1)
      letter.context.setAttr('globalAlpha', (letter.context.globalAlpha ?? 1) * pose.alpha);
  };

/** The box bent words fill, for the engine: the frame of their arc or their waves, from the shape's own corner. */
const bentFrame = (node: DrawnNode): { x: number; y: number; width: number; height: number } => {
  const now = bentNow(node);
  return now
    ? { x: 0, y: 0, width: now.bend.wide, height: bentTall(now.bend, now.tall) }
    : { x: 0, y: 0, width: node.width(), height: node.height() };
};

/**
 * Curved words are picked on their arc, not anywhere in its frame: a ring of words round a logo lets a click through
 * to the logo. Wavy words are picked anywhere in their frame.
 */
const hitBent: Draw = (pen, shape) => {
  const now = bentNow(shape);
  if (!now) return hitBox(pen, shape);
  if (now.bend.kind === 'waves') {
    pen.beginPath();
    pen.rect(0, 0, now.bend.wide, bentTall(now.bend, now.tall));
    pen.closePath();
    return pen.fillStrokeShape(shape);
  }
  const middle = bendMiddle(now.bend, now.tall);
  const inner = Math.max(0, now.bend.outer - now.tall);
  const top = now.bend.up ? -Math.PI / 2 : Math.PI / 2;
  const half = now.bend.sweep / 2;
  pen.beginPath();
  pen.arc(middle.x, middle.y, now.bend.outer, top - half, top + half, false);
  if (inner > 0) pen.arc(middle.x, middle.y, inner, top + half, top - half, true);
  else pen.lineTo(middle.x, middle.y);
  pen.closePath();
  pen.fillStrokeShape(shape);
};

/**
 * A stroke along every bent line: as far along as its words go and `reach` more each end, `down` from its middle.
 * Round an arc it's one arc; along waves, short straight pieces too many to see.
 */
function strokeLines(
  pen: Pen,
  shape: DrawnNode,
  now: BentNow,
  ink: string,
  thick: number,
  reach: number,
  down: number,
): void {
  const { bend } = now;
  pen.setAttr('strokeStyle', ink);
  pen.setAttr('lineWidth', thick);
  pen.setAttr('lineCap', 'butt');
  pen.setAttr('lineJoin', 'round');
  now.lines.forEach((l, i) => {
    if (l.width <= 0) return;
    const fit = lineFit(shape, bend, l.width);
    const from = fit.start - reach;
    const to = fit.start + l.width * fit.squeeze + reach;
    if (bend.kind === 'waves') {
      const pieces = Math.max(2, Math.ceil((to - from) / Math.max(1, bend.lineTall / 16)));
      pen.beginPath();
      for (let p = 0; p <= pieces; p++) {
        const along = from + ((to - from) * p) / pieces;
        const spot = bentSpot(bend, now.tall, i, now.count, along, down);
        if (p) pen.lineTo(spot.x, spot.y);
        else pen.moveTo(spot.x, spot.y);
      }
      pen.stroke();
      return;
    }
    const middle = bendMiddle(bend, now.tall);
    const arc = bentArc(bend, i, now.count, from, to);
    const radius = lineRadius(bend, i, now.count) + (bend.up ? -down : down);
    if (radius <= 0) return;
    pen.beginPath();
    pen.arc(middle.x, middle.y, radius, arc.start, arc.end, arc.back);
    pen.stroke();
  });
}

/**
 * Bent words' underline: the engine's would be straight, so it's switched off for them and drawn here, where the
 * engine puts a straight one (a quarter of the size under where the letters stand, a fifteenth of it thick).
 */
function underlineBent(pen: Pen, shape: DrawnWords, now: BentNow, ink: string): void {
  const size = num(shape, 'fontSize');
  const letter = shape.measureSize?.('M');
  const stands =
    ((letter?.fontBoundingBoxAscent ?? size * 0.91) -
      (letter?.fontBoundingBoxDescent ?? size * 0.21)) /
    2;
  strokeLines(pen, shape, now, ink, size / 15, 0, stands + Math.round(size / 4));
}

/**
 * Highlighted words: a band of color behind each line, as wide as the line's words and a little more, then the words
 * as the engine draws them. Reads the engine's own lines (`textArr`); without them, one band behind the whole box.
 * Bent, each band goes round with its line.
 */
const drawHighlight: Draw = (pen, shape) => {
  const own = shape as DrawnWords;
  const size = num(shape, 'fontSize');
  const line = num(shape, 'lineHeight') * size;
  const width = shape.width();
  const reach = num(shape, 'bandReach');
  const band = String(shape.getAttr('band') ?? '#ffff00');
  const now = bentNow(shape);
  if (now) {
    strokeLines(pen, shape, now, band, line + 1, reach, 0);
    return drawWords(pen, shape, [{ fill: String(shape.getAttr('ink') ?? '#000000') }]);
  }
  pen.setAttr('fillStyle', band);
  const lines = own.textArr ?? [];
  if (!lines.length) pen.fillRect(-reach, 0, width + 2 * reach, shape.height());
  lines.forEach((l, i) => {
    if (l.width <= 0) return;
    // A hair taller than the line, so two lines' bands meet.
    pen.fillRect(
      lineStart(shape, width, l.width) - reach,
      i * line - 0.5,
      l.width + 2 * reach,
      line + 1,
    );
  });
  own._sceneFunc?.(pen);
};

/** One go at drawing a thing's words: where from their own place, in what, and how faint. */
interface WordsPass {
  readonly dx?: number;
  readonly dy?: number;
  /** What the letters are filled with. Left out: not filled. */
  readonly fill?: string;
  /** The letters' edge, and how thick. Left out: none. */
  readonly edge?: string;
  readonly edgeWidth?: number;
  /** How much of it shows, of what the thing itself does. Left out: all of it. */
  readonly alpha?: number;
}

/**
 * Draws a thing's words once for each pass, bottom one first, each the engine's own drawing of them (its lines,
 * spacing, lining up and underline) inked the pass's way instead of the thing's own.
 *
 * The engine draws words by setting each line down and asking the pen to fill and outline it (`fillStrokeShape`),
 * and its underline in whatever the pen says words are drawn in (`_applyDecorationStyle`). So each pass hands it a
 * pen that answers those two its own way, and is the same pen in everything else. Bent words' underline is drawn
 * here, in each pass's ink (`underlineBent`).
 */
function drawWords(pen: Pen, shape: DrawnNode, passes: readonly WordsPass[]): void {
  const own = shape as DrawnWords;
  const shows = pen.globalAlpha ?? 1;
  const now = bentNow(shape);
  const under = now && shape.getAttr('under') ? now : null;
  for (const pass of passes) {
    const inked = Object.create(pen, {
      fillStrokeShape: {
        value: () => {
          if (pass.edge && pass.edgeWidth) {
            pen.setAttr('strokeStyle', pass.edge);
            pen.setAttr('lineWidth', pass.edgeWidth);
            own._strokeFunc?.(pen);
          }
          if (pass.fill) {
            pen.setAttr('fillStyle', pass.fill);
            own._fillFunc?.(pen);
          }
        },
      },
      _applyDecorationStyle: {
        value: () => {
          pen.setAttr('strokeStyle', pass.fill ?? pass.edge);
          return true;
        },
      },
    }) as Pen;
    pen.save();
    if (pass.dx || pass.dy) pen.translate(pass.dx ?? 0, pass.dy ?? 0);
    if (pass.alpha !== undefined) pen.setAttr('globalAlpha', shows * pass.alpha);
    if (under) underlineBent(pen, own, under, pass.fill ?? pass.edge ?? '#000000');
    own._sceneFunc?.(inked);
    pen.restore();
  }
}

/** The color opposite one: what a color split puts on the other side. */
const oppositeOf = (color: string): string =>
  `#${(0xffffff ^ Number.parseInt(color.slice(1), 16)).toString(16).padStart(6, '0')}`;

/** The most copies a block's depth is made of: past this they'd only slow the page. */
const BLOCK_MOST = 200;

/**
 * How many copies a depth `reach` long is made of: one for every pixel of the way, however big the page is drawn,
 * so they read as one solid side.
 */
function depthSteps(pen: Pen, shape: DrawnNode, reach: number): number {
  const fine = (shape.getAbsoluteScale?.().x ?? 1) * (pen.getCanvas?.()?.getPixelRatio?.() ?? 1);
  return Math.min(BLOCK_MOST, Math.max(2, Math.ceil(reach * Math.abs(fine))));
}

/**
 * Words drawn more than once (`fxKind`): copies behind in the effect's color (`fxColor`), as far off as `fxReach`,
 * then the words themselves in their own.
 *
 * - `solid`: one, down and to the right: a shadow with a hard edge. A copy rather than the engine's own shadow,
 *   which would show through see-through letters.
 * - `block`: a copy for every pixel of the way from the far corner to the words, so they read as one solid depth
 *   however big the page is drawn.
 * - `trail`: three, each further off and fainter.
 * - `split`: one to the left, and one in the opposite color to the right.
 * - `shifted`: one, down and to the right, and over it the letters' edge alone.
 */
const drawEffect: Draw = (pen, shape) => {
  const kind = String(shape.getAttr('fxKind') ?? '');
  const ink = String(shape.getAttr('ink') ?? '#000000');
  const color = String(shape.getAttr('fxColor') ?? ink);
  const reach = num(shape, 'fxReach');
  const words: WordsPass = { fill: ink };
  if (kind === 'block') {
    const steps = depthSteps(pen, shape, reach);
    const depth = Array.from({ length: steps }, (_, i): WordsPass => {
      const off = (reach * (steps - i)) / steps;
      return { dx: off, dy: off, fill: color };
    });
    return drawWords(pen, shape, [...depth, words]);
  }
  if (kind === 'solid')
    return drawWords(pen, shape, [{ dx: reach, dy: reach, fill: color }, words]);
  if (kind === 'trail')
    return drawWords(pen, shape, [
      { dx: 3 * reach, dy: 3 * reach, fill: color, alpha: 0.18 },
      { dx: 2 * reach, dy: 2 * reach, fill: color, alpha: 0.34 },
      { dx: reach, dy: reach, fill: color, alpha: 0.55 },
      words,
    ]);
  if (kind === 'split')
    return drawWords(pen, shape, [
      { dx: -reach, fill: color },
      { dx: reach, fill: oppositeOf(color) },
      words,
    ]);
  if (kind === 'shifted')
    return drawWords(pen, shape, [
      { dx: reach, dy: reach, fill: color },
      { edge: ink, edgeWidth: num(shape, 'fxEdge') },
    ]);
  drawWords(pen, shape, [words]);
};

/**
 * Bent words with an edge, a fill, or both (`edgeInk`, `fillInk`): every letter's edge, then every letter's fill,
 * or the other way round (`edgeFirst`). The engine draws bent words a letter at a time, and left to itself it would
 * finish each letter before the next: a thick edge would then cover the letter before it.
 */
const drawPlain: Draw = (pen, shape) => {
  const edgeInk = shape.getAttr('edgeInk') as string | undefined;
  const fillInk = shape.getAttr('fillInk') as string | undefined;
  const wide = num(shape, 'edgeWide');
  const edge: WordsPass[] = edgeInk && wide > 0 ? [{ edge: edgeInk, edgeWidth: wide }] : [];
  const fill: WordsPass[] = fillInk ? [{ fill: fillInk }] : [];
  drawWords(pen, shape, shape.getAttr('edgeFirst') ? [...edge, ...fill] : [...fill, ...edge]);
};

// ------------------------------------------------------------------------------------------------ 3D

/**
 * A thing's 3D as its shape carries it (`solid`): its face as it's turned (./threed.ts), where its back sits from
 * its face, and its sides' color.
 */
interface Solid {
  readonly a: number;
  readonly b: number;
  readonly d: number;
  readonly dx: number;
  readonly dy: number;
  readonly side: string;
}

/**
 * What 3D puts on a shape or on words, as the engine's settings: `solid`, and the soft shadow under it, which is the
 * engine's own and falls from the whole of it, sides and all. Every one of them is named when there's no 3D, so a
 * thing made flat again keeps nothing of it.
 */
function solidAttrs(said: ThreeD | undefined, base: number, own: string): Record<string, unknown> {
  const flat = {
    solid: undefined,
    shadowEnabled: false,
    shadowColor: undefined,
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    shadowOpacity: 1,
  };
  if (!said) return flat;
  const back = threeDBack(said, base);
  const solid: Solid = {
    ...threeDFace(said.turn, said.tilt),
    dx: back.x,
    dy: back.y,
    side: said.color ?? threeDSide(own),
  };
  const shadow = threeDShadow(said.shadow, base);
  if (!shadow) return { ...flat, solid };
  return {
    ...flat,
    solid,
    shadowEnabled: true,
    shadowColor: '#000000',
    shadowBlur: shadow.blur,
    shadowOffsetY: shadow.down,
    shadowOpacity: shadow.shows,
  };
}

/** Turns the pen as a face is turned, about the face's middle, with the middle moved `dx` and `dy` from its place. */
function turnPen(pen: Pen, solid: Solid, mx: number, my: number, dx = 0, dy = 0): void {
  pen.translate(mx + dx, my + dy);
  pen.transform(solid.a, solid.b, 0, solid.d, 0, 0);
  pen.translate(-mx, -my);
}

/** A shape's own outline as a path, from its box's corner: a box and its corners, an oval, or a drawn shape. */
const outlineOf = (pen: Pen, shape: DrawnNode, width: number, height: number): void =>
  cutPath(
    pen,
    shape.getClassName() === 'Ellipse' ? 'oval' : shape.getAttr('drawn'),
    width,
    height,
    num(shape, 'cornerRadius'),
  );

/**
 * A shape in 3D: its outline in its sides' color, once for every pixel of the way from its back to its face, then
 * the face itself in its own fill and edge (`faceFill`, `faceEdge`). Each is the same outline, turned as the face is.
 * The shape's own fill and edge are never drawn: they're there so the engine draws all of this off to one side
 * first, and its shadow and its fading are the whole thing's.
 */
const drawSolidShape: Draw = (pen, shape) => {
  const solid = shape.getAttr('solid') as Solid | undefined;
  if (!solid) return;
  const width = shape.width();
  const height = shape.height();
  const fill = shape.getAttr('faceFill') as string | undefined;
  const edge = shape.getAttr('faceEdge') as string | undefined;
  const wide = edge ? num(shape, 'faceEdgeWide') : 0;
  const copy = (dx: number, dy: number, fillInk?: string, edgeInk?: string): void => {
    pen.save();
    turnPen(pen, solid, width / 2, height / 2, dx, dy);
    outlineOf(pen, shape, width, height);
    if (fillInk) {
      pen.setAttr('fillStyle', fillInk);
      pen.fill();
    }
    if (edgeInk && wide > 0) {
      pen.setAttr('strokeStyle', edgeInk);
      pen.setAttr('lineWidth', wide);
      pen.stroke();
    }
    pen.restore();
  };
  pen.save();
  // The engine draws an oval from its middle; everything here is from its box's corner.
  if (shape.getClassName() === 'Ellipse') pen.translate(-width / 2, -height / 2);
  const steps = depthSteps(pen, shape, Math.hypot(solid.dx, solid.dy));
  for (let i = steps; i >= 1; i--)
    copy((solid.dx * i) / steps, (solid.dy * i) / steps, fill && solid.side, edge && solid.side);
  copy(0, 0, fill, edge);
  pen.restore();
};

/** A 3D shape is picked on its face as it lies flat: the box its handles are on. */
const hitFlat: Draw = (pen, shape) => {
  const width = shape.width();
  const height = shape.height();
  pen.save();
  if (shape.getClassName() === 'Ellipse') pen.translate(-width / 2, -height / 2);
  outlineOf(pen, shape, width, height);
  pen.restore();
  pen.fillStrokeShape(shape);
};

/**
 * Words in 3D: the words in their sides' color, once for every pixel of the way from their back to their face, then
 * the words themselves (`drawWords`). The pen is turned once for all of them, so each copy's place is said as the
 * turned pen reads it.
 */
const drawSolidWords: Draw = (pen, shape) => {
  const solid = shape.getAttr('solid') as Solid | undefined;
  const words: WordsPass = { fill: String(shape.getAttr('ink') ?? '#000000') };
  if (!solid) return drawWords(pen, shape, [words]);
  const frame = bentFrame(shape);
  const steps = depthSteps(pen, shape, Math.hypot(solid.dx, solid.dy));
  const ux = solid.dx / solid.a;
  const uy = (solid.dy - solid.b * ux) / solid.d;
  pen.save();
  turnPen(pen, solid, frame.width / 2, frame.height / 2);
  drawWords(pen, shape, [
    ...Array.from({ length: steps }, (_, i): WordsPass => ({
      dx: (ux * (steps - i)) / steps,
      dy: (uy * (steps - i)) / steps,
      fill: solid.side,
    })),
    words,
  ]);
  pen.restore();
};

/** The part of a picture that shows, in the picture's own pixels as it came: every part of it when it isn't cropped. */
function cropAttrs(crop: PictureCrop | null | undefined, image: unknown): Record<string, unknown> {
  const none = { cropX: undefined, cropY: undefined, cropWidth: undefined, cropHeight: undefined };
  if (!crop || !image) return none;
  const { width, height } = sizeOfImage(image);
  if (!(width > 0 && height > 0)) return none;
  return {
    cropX: crop.x * width,
    cropY: crop.y * height,
    cropWidth: crop.width * width,
    cropHeight: crop.height * height,
  };
}

/** An edge too thin to see. See `again` in `effectAttrs`. */
const HAIR = 0.001;

/**
 * What an effect puts on words (docs/designstudio.md, "Word effects"), as the engine's settings; every one of them
 * named whatever the effect, so taking an effect off leaves nothing of it behind. Sized from the words' own size, so
 * an effect looks the same on a business card and a banner.
 */
function effectAttrs(l: TextLayer): Record<string, unknown> {
  const straight = straightEffectAttrs(l);
  if (!isBent(l)) return straight;
  /**
   * Bent words are drawn a letter at a time, so they're always drawn in passes (`drawWords`): each pass is every
   * letter, inked one way. They carry the edge too thin to see (see `again`), so a shadow or a glow is the whole
   * word's and never falls on the letter before, and see-through words fade as one.
   */
  const passes = {
    ink: l.color,
    stroke: l.color,
    strokeWidth: HAIR,
    fillAfterStrokeEnabled: false,
  };
  if (straight['sceneFunc']) return { ...straight, ...passes };
  return {
    ...straight,
    ...passes,
    sceneFunc: drawPlain,
    edgeInk: straight['stroke'],
    edgeWide: straight['strokeWidth'],
    edgeFirst: straight['fillAfterStrokeEnabled'] === true,
    // Hollow letters have no fill to draw: theirs is see-through, kept only so they're still picked.
    fillInk: l.effect?.kind === 'hollow' ? undefined : straight['fill'],
  };
}

/** What an effect puts on straight words, and on bent ones before their passes are worked out (`effectAttrs`). */
function straightEffectAttrs(l: TextLayer): Record<string, unknown> {
  const fx = l.effect;
  const much = fx?.amount ?? 0.5;
  const off = {
    fill: l.color,
    stroke: undefined,
    strokeWidth: 0,
    fillAfterStrokeEnabled: false,
    lineJoin: 'round',
    shadowEnabled: false,
    shadowColor: undefined,
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    shadowOpacity: 1,
    sceneFunc: undefined,
    band: undefined,
    bandReach: 0,
    fxKind: undefined,
    fxColor: undefined,
    fxReach: 0,
    fxEdge: 0,
    ink: undefined,
    edgeInk: undefined,
    edgeWide: 0,
    edgeFirst: false,
    fillInk: undefined,
    solid: undefined,
  };
  // Words in 3D show without an effect. They carry the edge too thin to see (see `again`), so the shadow under them
  // is the whole thing's, and see-through 3D words fade as one.
  if (l.threeD)
    return {
      ...off,
      ...solidAttrs(l.threeD, threeDBase(l).base, threeDBase(l).own),
      sceneFunc: drawSolidWords,
      ink: l.color,
      stroke: l.color,
      strokeWidth: HAIR,
    };
  if (!fx) return off;
  /**
   * Words drawn more than once. They carry an edge too thin to see, which is never drawn (each copy is inked its
   * own way): the engine draws a see-through thing that has both a fill and an edge off to one side first and then
   * fades it whole, so see-through words don't show their copies through themselves.
   */
  const again = (reach: number, edge = 0) => ({
    ...off,
    sceneFunc: drawEffect,
    fxKind: fx.kind,
    fxColor: fx.color,
    fxReach: reach,
    fxEdge: edge,
    ink: l.color,
    stroke: l.color,
    strokeWidth: HAIR,
  });
  switch (fx.kind) {
    case 'shadow':
      return {
        ...off,
        shadowEnabled: true,
        shadowColor: fx.color,
        shadowBlur: l.size * (0.04 + 0.16 * much),
        shadowOffsetX: l.size * (0.02 + 0.08 * much),
        shadowOffsetY: l.size * (0.02 + 0.08 * much),
        shadowOpacity: 0.45 + 0.4 * much,
      };
    case 'glow':
      return {
        ...off,
        shadowEnabled: true,
        shadowColor: fx.color,
        shadowBlur: l.size * (0.12 + 0.5 * much),
        shadowOpacity: 1,
      };
    case 'outline':
      // Drawn behind the letters, so a thick one never eats into them.
      return {
        ...off,
        stroke: fx.color,
        strokeWidth: l.size * (0.03 + 0.15 * much),
        fillAfterStrokeEnabled: true,
      };
    case 'hollow':
      // See-through rather than switched off: the engine picks a thing by filling it, and hollow words are still picked.
      return {
        ...off,
        fill: 'rgba(0,0,0,0)',
        stroke: l.color,
        strokeWidth: l.size * (0.012 + 0.05 * much),
      };
    case 'highlight':
      return { ...off, sceneFunc: drawHighlight, band: fx.color, bandReach: l.size * (0.08 + 0.3 * much) };
    case 'soft':
      // Straight below, wide and faint: the words look lifted off the page.
      return {
        ...off,
        shadowEnabled: true,
        shadowColor: fx.color,
        shadowBlur: l.size * (0.12 + 0.4 * much),
        shadowOffsetY: l.size * (0.05 + 0.12 * much),
        shadowOpacity: 0.3 + 0.35 * much,
      };
    case 'neon':
      // A lit tube: pale in the middle, its own color at the edge, and that color glowing round it.
      return {
        ...off,
        fill: mixColors(l.color, '#ffffff', 0.72),
        stroke: l.color,
        strokeWidth: l.size * 0.025,
        fillAfterStrokeEnabled: true,
        shadowEnabled: true,
        shadowColor: l.color,
        shadowBlur: l.size * (0.1 + 0.45 * much),
      };
    case 'sticker':
      // The edge goes behind the letters, like an outline; the shadow is the whole sticker's.
      return {
        ...off,
        stroke: fx.color,
        strokeWidth: l.size * (0.1 + 0.2 * much),
        fillAfterStrokeEnabled: true,
        shadowEnabled: true,
        shadowColor: '#000000',
        shadowBlur: l.size * 0.1,
        shadowOffsetY: l.size * 0.04,
        shadowOpacity: 0.3,
      };
    case 'solid':
      return again(l.size * (0.03 + 0.1 * much));
    case 'block':
      return again(l.size * (0.03 + 0.15 * much));
    case 'trail':
      return again(l.size * (0.015 + 0.06 * much));
    case 'split':
      return again(l.size * (0.01 + 0.06 * much));
    case 'shifted':
      return again(l.size * (0.02 + 0.1 * much), l.size * 0.03);
  }
}

export type NodeClass = 'Text' | 'Image' | 'Rect' | 'Ellipse' | 'Line';

/** Which of the engine's shapes a thing is drawn as. */
export const classOf = (l: DesignLayer): NodeClass =>
  l.kind === 'text'
    ? 'Text'
    : l.kind === 'image'
      ? 'Image'
      : l.kind === 'icon' ||
          l.kind === 'qr' ||
          l.kind === 'graphic' ||
          l.kind === 'chart' ||
          l.kind === 'table'
        ? 'Rect'
        : l.shape === 'line'
          ? 'Line'
          : // An empty frame of any shape: a box given that shape's drawing.
            l.forPicture
            ? 'Rect'
            : l.shape === 'ellipse'
              ? 'Ellipse'
              : // A box, and every drawn shape: a box given its own outline.
                'Rect';

/** A thing's shape, bare: `dressNode` puts its settings on. */
export function makeNode(kit: NodeKit, l: DesignLayer): DrawnNode {
  const base = { id: l.id, name: 'thing' };
  if (l.kind === 'text') return new kit.Text({ ...base, wrap: 'word', padding: 0 });
  if (l.kind === 'image') return new kit.Image({ ...base, image: undefined });
  if (l.kind === 'icon') return new kit.Rect({ ...base, sceneFunc: drawIcon, hitFunc: hitBox });
  if (l.kind === 'qr') return new kit.Rect({ ...base, sceneFunc: drawQr, hitFunc: hitBox });
  if (l.kind === 'graphic')
    return new kit.Rect({ ...base, sceneFunc: drawGraphic, hitFunc: hitBox });
  if (l.kind === 'chart') return new kit.Rect({ ...base, sceneFunc: drawChart, hitFunc: hitBox });
  if (l.kind === 'table') return new kit.Rect({ ...base, sceneFunc: drawTable, hitFunc: hitBox });
  if (l.forPicture && l.shape !== 'line') return new kit.Rect(base);
  if (l.shape === 'ellipse') return new kit.Ellipse({ ...base, radiusX: 1, radiusY: 1 });
  if (l.shape === 'line') return new kit.Line({ ...base, lineCap: 'round' });
  return new kit.Rect(base);
}

/** Puts a thing's every setting on its shape. `redraw` is asked for once a picture that wasn't here yet arrives. */
export function dressNode(
  node: DrawnNode,
  l: DesignLayer,
  pictures: PictureSource,
  redraw: () => void,
): void {
  node.setAttrs({
    x: l.x,
    y: l.y,
    rotation: l.rotation,
    opacity: l.opacity,
    scaleX: 1,
    scaleY: 1,
  });
  if (l.kind === 'text') {
    const bend = bendOf(l.width, l);
    // Before the words are laid out: the engine measures a line the way it will draw it, and bent words are drawn a
    // letter at a time.
    node.setAttrs({
      charRenderFunc: bend ? (node.getAttr('charRenderFunc') ?? bendLetters(node)) : undefined,
    });
    node.setAttrs({
      // Bent, the engine's own width is where a line wraps on its arc or its waves; the box's is kept beside it
      // (`frameWide`).
      width: bend ? wrapAt(bend) : l.width,
      text: l.text,
      fontFamily: l.font,
      fontSize: l.size,
      fontStyle: `${l.italic ? 'italic ' : ''}${l.weight}`,
      // The engine's underline is straight: bent words' is drawn with them (`underlineBent`).
      textDecoration: l.underline && !bend ? 'underline' : '',
      align: l.align,
      lineHeight: l.lineHeight,
      letterSpacing: l.spacing * l.size,
      ...effectAttrs(l),
      curve: bend?.kind === 'arc' ? l.curve : undefined,
      wave: bend?.kind === 'waves' ? l.wave : undefined,
      waves: bend?.kind === 'waves' ? bend.count : undefined,
      frameWide: bend ? l.width : undefined,
      under: bend ? l.underline : undefined,
      selfRectFunc: bend ? bentFrame : undefined,
      hitFunc: bend ? hitBent : undefined,
    });
    return;
  }
  if (l.kind === 'image') {
    // Cut to a circle or a drawn shape, or in a frame: this file draws it. Its own box, out of a frame, is the
    // engine's own picture, corners and all.
    const cut = l.frame && l.frame !== 'box' ? l.frame : undefined;
    const corners = cut ? 0 : Math.min(l.radius, l.width / 2, l.height / 2);
    node.setAttrs({
      width: l.width,
      height: l.height,
      cornerRadius: corners,
      cut,
      corners,
      inFrame: l.inFrame ? true : undefined,
      sceneFunc: cut || l.inFrame ? drawCut : undefined,
    });
    const src = pictures.srcOf(l.picture);
    if (node.getAttr('src') !== src) {
      const have = pictures.have(src);
      node.setAttrs({ src, image: have });
      if (!have)
        void pictures.load(src).then(
          (ready) => {
            if (node.getAttr('src') !== src) return;
            // Its crop is whatever the thing holds by now: it may have been cropped while the picture was coming.
            node.setAttrs({
              image: ready,
              ...cropAttrs(node.getAttr('shows') as PictureCrop | undefined, ready),
            });
            redraw();
          },
          () => undefined,
        );
    }
    node.setAttrs({ shows: l.crop, ...cropAttrs(l.crop, node.getAttr('image')) });
    return;
  }
  if (l.kind === 'icon') {
    node.setAttrs({ width: l.width, height: l.height, icon: l.icon, ink: l.color });
    return;
  }
  if (l.kind === 'qr') {
    if (node.getAttr('link') !== l.link)
      node.setAttrs({ link: l.link, squares: pictures.qr?.(l.link) ?? null });
    node.setAttrs({ width: l.width, height: l.height, ink: l.color, paper: l.background });
    return;
  }
  if (l.kind === 'graphic') {
    node.setAttrs({
      width: l.width,
      height: l.height,
      graphic: l.graphic,
      inks: graphicInks(l.graphic, l.color, l.color2, l.color3),
      // A fill and an edge too thin to see, neither of them drawn: with both, the engine draws a see-through
      // graphic off to one side and fades the result, so one part never shows through another.
      fill: l.color,
      stroke: l.color,
      strokeWidth: HAIR,
    });
    return;
  }
  if (l.kind === 'chart') {
    node.setAttrs({
      width: l.width,
      height: l.height,
      // The chart itself is what's laid out, each time it's drawn.
      spec: l,
      font: l.font,
      weights: chartWeights(l.font),
      // As for a graphic: a see-through chart fades as one thing, its bars never showing through its lines.
      fill: l.color,
      stroke: l.color,
      strokeWidth: HAIR,
    });
    return;
  }
  if (l.kind === 'table') {
    node.setAttrs({
      width: l.width,
      height: l.height,
      // The table itself is what's laid out, each time it's drawn.
      spec: l,
      font: l.font,
      weights: chartWeights(l.font),
      // As for a chart: see-through, it fades as one thing.
      fill: l.color,
      stroke: l.color,
      strokeWidth: HAIR,
    });
    return;
  }
  if (l.forPicture && l.shape !== 'line') {
    // An empty frame: a box given its shape's drawing, in its pale fill. Every setting a plain box could have left
    // is named, so nothing of one shows through.
    node.setAttrs({
      width: l.width,
      height: l.height,
      fill: undefined,
      stroke: undefined,
      strokeWidth: 0,
      cornerRadius: 0,
      drawn: undefined,
      lineJoin: undefined,
      frameFill: l.fill ?? FRAME_FILL,
      cut: l.shape === 'rect' ? undefined : l.shape === 'ellipse' ? 'oval' : l.shape,
      corners: l.shape === 'rect' ? Math.min(l.radius, l.width / 2, l.height / 2) : 0,
      marks: pictures.marks === true,
      sceneFunc: drawEmptyFrame,
      hitFunc: hitBox,
      // An empty frame is never 3D: nothing of a 3D shape it was made from is left on it.
      faceFill: undefined,
      faceEdge: undefined,
      faceEdgeWide: 0,
      ...solidAttrs(undefined, 0, '#000000'),
    });
    return;
  }
  const stroke = l.stroke && l.strokeWidth > 0 ? l.stroke : undefined;
  if (l.shape === 'line') {
    node.setAttrs({
      points: [0, 0, l.width, 0],
      stroke: l.stroke ?? l.fill ?? '#000000',
      strokeWidth: Math.max(1, l.strokeWidth),
      hitStrokeWidth: Math.max(l.strokeWidth, 16),
    });
    return;
  }
  const threeD = threeDOf(l);
  const side = threeD ? threeDBase(l) : null;
  const solid = solidAttrs(threeD, side?.base ?? 0, side?.own ?? '#000000');
  const sides = (solid['solid'] as Solid | undefined)?.side;
  const common = sides
    ? {
        // In 3D the shape draws itself (`drawSolidShape`), from the fill and edge kept beside its own. Its own are a
        // fill and an edge whatever it has, the edge too thin to see when it has none: with both, the engine draws
        // it off to one side first, so its shadow is the whole thing's and a see-through one fades as one.
        fill: l.fill ?? sides,
        stroke: stroke ?? sides,
        strokeWidth: stroke ? l.strokeWidth : HAIR,
        faceFill: l.fill ?? undefined,
        faceEdge: stroke,
        faceEdgeWide: stroke ? l.strokeWidth : 0,
        ...solid,
      }
    : {
        fill: l.fill ?? undefined,
        stroke,
        // An outline with nothing inside is still picked by clicking inside it: the engine's hit test fills every shape.
        strokeWidth: stroke ? l.strokeWidth : 0,
        faceFill: undefined,
        faceEdge: undefined,
        faceEdgeWide: 0,
        ...solid,
      };
  if (l.shape !== 'ellipse') {
    // A box, or a drawn shape: the same box with its own outline. Every setting named either way, so a box that
    // becomes a star (or back) keeps nothing of what it was.
    const drawn = l.shape === 'rect' ? undefined : l.shape;
    node.setAttrs({
      ...common,
      width: l.width,
      height: l.height,
      cornerRadius: drawn ? 0 : Math.min(l.radius, l.width / 2, l.height / 2),
      drawn,
      sceneFunc: sides ? drawSolidShape : drawn ? drawShape : undefined,
      hitFunc: sides ? hitFlat : undefined,
      lineJoin: drawn ? 'round' : undefined,
    });
    return;
  }
  // A circle is kept by the corner of its box, like everything else: its middle is half its size in.
  node.setAttrs({
    ...common,
    radiusX: l.width / 2,
    radiusY: l.height / 2,
    offsetX: -l.width / 2,
    offsetY: -l.height / 2,
    sceneFunc: sides ? drawSolidShape : undefined,
    hitFunc: sides ? hitFlat : undefined,
  });
}

/** How wide a box of words is on the page, as its drawing keeps it: a bent one's frame, not the room its lines have. */
export const wordsWide = (node: DrawnNode): number => bentNow(node)?.bend.wide ?? node.width();

/** How tall a box of words came out on the page: a bent one's frame. */
export const wordsTallOf = (node: DrawnNode): number => bentFrame(node).height;

/** Makes a box of words this wide on the page, as a handle is dragged: a bent one's arc or waves go with it. */
export function setWordsWide(node: DrawnNode, wide: number): void {
  const bend = bentNow(node) ? bendOf(wide, wordsOn(node)) : null;
  node.setAttrs(bend ? { frameWide: wide, width: wrapAt(bend) } : { width: wide });
}

/** The straight box a drawn thing fills on the page, turned as it is: a box of words as tall as its words came out. */
export function nodeBox(node: DrawnNode): Box {
  const kind = node.getClassName();
  const line = kind === 'Line';
  const words = kind === 'Text';
  const reach = line ? Number((node.getAttr('points') as number[] | undefined)?.[2] ?? 0) : 0;
  const width = (line ? reach : words ? wordsWide(node) : node.width()) * node.scaleX();
  const height = line ? 0 : (words ? wordsTallOf(node) : node.height()) * node.scaleY();
  return turnedBox(node.x(), node.y(), width, height, node.rotation());
}

/** Every picture a page holds, here before it's drawn: one that can't be had fails the lot. */
export const picturesReady = (page: DesignPage, pictures: PictureSource): Promise<unknown[]> =>
  Promise.all(
    page.layers.flatMap((l) =>
      l.kind === 'image' ? [pictures.load(pictures.srcOf(l.picture))] : [],
    ),
  );

/** A page laid out off-screen: its stage, to make a picture from, and where each thing really sits. */
export interface LaidOutPage<S extends DrawnStage = DrawnStage> {
  readonly stage: S;
  readonly boxes: Record<string, Box>;
  /** What its things are drawn on, and each thing's shape by its id: for a design that plays (`posePage`). */
  readonly layer: DrawnLayer;
  readonly nodes: Record<string, DrawnNode>;
}

/**
 * Lays one page out off-screen, exactly as the editor draws it: its paper, then each thing bottom to top. Its
 * pictures must be here already (`picturesReady`). `paper: false` leaves the page's own color out, for a see-through
 * picture. `stage` is anything more the engine's stage needs where it's drawn (the browser's wants an element to
 * sit in). `design` is the design's page: a page that says a size of its own is laid out at that size.
 */
export function layOutPage<S extends DrawnStage = DrawnStage>(
  kit: StageKit,
  page: DesignPage,
  design: PageSize,
  pictures: PictureSource,
  opts: { readonly paper?: boolean; readonly stage?: Record<string, unknown> } = {},
): LaidOutPage<S> {
  const size = pageSizeOn(page, design);
  const stage = new kit.Stage({ ...opts.stage, width: size.width, height: size.height });
  const layer = new kit.Layer({ listening: false });
  stage.add(layer);
  if (opts.paper !== false)
    layer.add(new kit.Rect({ width: size.width, height: size.height, fill: page.background }));
  const boxes: Record<string, Box> = {};
  const nodes: Record<string, DrawnNode> = {};
  for (const l of page.layers) {
    const node = makeNode(kit, l);
    dressNode(node, l, pictures, () => undefined);
    layer.add(node);
    boxes[l.id] = nodeBox(node);
    nodes[l.id] = node;
  }
  layer.draw();
  return { stage: stage as S, boxes, layer, nodes };
}

/** A drawn thing's own size at rest, before it's turned: a box of words as its words came out, a line with no height. */
function restSize(node: DrawnNode): { width: number; height: number } {
  const kind = node.getClassName();
  if (kind === 'Line')
    return { width: Number((node.getAttr('points') as number[] | undefined)?.[2] ?? 0), height: 0 };
  if (kind === 'Text') return { width: wordsWide(node), height: wordsTallOf(node) };
  return { width: node.width(), height: node.height() };
}

/**
 * A video clip's picture at a moment of the clip (./clips.ts), from whoever plays the design: anything the engine
 * draws as a picture (a canvas, a video's own player), or nothing where it isn't here, and the clip's still shows.
 */
export type ClipFrameOf = (
  thing: { readonly id: string; readonly clip: DesignClip },
  moment: ClipMoment,
) => unknown;

/**
 * Puts a laid-out page's things where they are `t` seconds into the page's own time (./motion.ts), and draws it.
 * `size` is the page's, and `seconds` how long it has to itself. A thing that doesn't move is left as it was laid
 * out. Asked again for another moment, it's the same page drawn again: nothing is laid out twice.
 *
 * A video clip shows the moment of itself its page has reached (`clipAt`), where `frameOf` has its picture: cropped
 * and cut as its still is, which it goes back to wherever there's none.
 */
export function posePage(
  laid: Pick<LaidOutPage, 'layer' | 'nodes'>,
  page: DesignPage,
  size: PageSize,
  t: number,
  seconds: number,
  frameOf?: ClipFrameOf,
): void {
  for (const l of page.layers) {
    const node = laid.nodes[l.id];
    if (node && frameOf && l.kind === 'image' && l.picture.from === 'clip') {
      const still: unknown = node.getAttr('still') ?? node.getAttr('image');
      const frame = frameOf({ id: l.id, clip: l.picture }, clipAt(l.picture, t)) ?? still;
      if (node.getAttr('image') !== frame)
        node.setAttrs({ still, image: frame, ...cropAttrs(l.crop, frame) });
    }
    if (!l.motion || !node) continue;
    const { width, height } = restSize(node);
    const words = l.kind === 'text';
    const units = words ? wordsLaid(node)?.units : undefined;
    const on: MotionStage = { page: size, seconds, width, height, ...(units ? { units } : {}) };
    const pose = posedAttrs(l, width, height, poseAt(l, t, on));
    node.setAttrs({ ...pose, visible: pose.opacity > 0 });
    if (!words || !(isWordMotion(l.motion.in) || isWordMotion(l.motion.out))) continue;
    // Its letters are drawn one at a time only while they're coming in or going out: at rest, and bent, words are
    // the engine's own drawing as ever. None of this lays the words out again.
    const play = lettersAt(l, t, on);
    const bent = !!bentNow(node);
    const letters =
      (node.getAttr('lettersPlayed') as ReturnType<typeof playLetters> | undefined) ??
      playLetters(node);
    node.setAttrs({
      lettersPlayed: letters,
      letterPlay: play ?? undefined,
      charRenderFunc: play || bent ? letters : undefined,
      // An underline would be there whole before its words: it comes back as they come to rest.
      ...(bent
        ? { under: play ? undefined : l.underline }
        : { textDecoration: l.underline && !play ? 'underline' : '' }),
    });
  }
  laid.layer.draw();
}
