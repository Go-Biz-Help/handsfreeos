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
 * An icon, a QR code, a picture in an oval, highlighted words and the drawn shapes (a triangle, a star, an arrow:
 * ./shapes.ts) are drawn by hand here, with the engine's pen (`Pen`): each is one of the engine's five shapes given
 * its own drawing, so the worker still loads only those five. Words drawn more than once (a solid shadow, depth,
 * a trail, a color split, a shifted fill) are the engine's own drawing of them, asked for once for each copy
 * (`drawWords`).
 */
import type { DesignLayer, DesignPage, DesignPicture, PictureCrop, TextLayer } from './doc';
import { mixColors } from '../../look/colour';
import { ICON_GRID, ICON_LINE, iconStrokes } from './icons';
import { turnedBox, type Box, type PageSize } from './layout';
import { drawnShape } from './shapes';
import { pageSizeOn } from './sizes';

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

/** A picture in an oval: the part of it that shows, cut to a circle or oval as big as its box. */
const drawOval: Draw = (pen, shape) => {
  const image = shape.getAttr('image');
  if (!image) return;
  const width = shape.width();
  const height = shape.height();
  pen.beginPath();
  pen.ellipse(width / 2, height / 2, width / 2, height / 2, 0, 0, Math.PI * 2, false);
  pen.closePath();
  pen.clip();
  const cw = num(shape, 'cropWidth');
  const ch = num(shape, 'cropHeight');
  if (cw > 0 && ch > 0)
    pen.drawImage(image, num(shape, 'cropX'), num(shape, 'cropY'), cw, ch, 0, 0, width, height);
  else pen.drawImage(image, 0, 0, width, height);
};

/**
 * Highlighted words: a band of color behind each line, as wide as the line's words and a little more, then the words
 * as the engine draws them. Reads the engine's own lines (`textArr`); without them, one band behind the whole box.
 */
const drawHighlight: Draw = (pen, shape) => {
  const own = shape as DrawnNode & {
    readonly textArr?: readonly { readonly width: number }[];
    _sceneFunc?(pen: Pen): void;
  };
  const size = num(shape, 'fontSize');
  const line = num(shape, 'lineHeight') * size;
  const width = shape.width();
  const reach = num(shape, 'bandReach');
  const align = String(shape.getAttr('align') ?? 'left');
  pen.setAttr('fillStyle', String(shape.getAttr('band') ?? '#ffff00'));
  const lines = own.textArr ?? [];
  if (!lines.length) pen.fillRect(-reach, 0, width + 2 * reach, shape.height());
  lines.forEach((l, i) => {
    if (l.width <= 0) return;
    const x = align === 'right' ? width - l.width : align === 'center' ? (width - l.width) / 2 : 0;
    // A hair taller than the line, so two lines' bands meet.
    pen.fillRect(x - reach, i * line - 0.5, l.width + 2 * reach, line + 1);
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
 * pen that answers those two its own way, and is the same pen in everything else.
 */
function drawWords(pen: Pen, shape: DrawnNode, passes: readonly WordsPass[]): void {
  const own = shape as DrawnNode & {
    _sceneFunc?(pen: Pen): void;
    _fillFunc?(pen: Pen): void;
    _strokeFunc?(pen: Pen): void;
  };
  const shows = pen.globalAlpha ?? 1;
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
    const fine = (shape.getAbsoluteScale?.().x ?? 1) * (pen.getCanvas?.()?.getPixelRatio?.() ?? 1);
    const steps = Math.min(BLOCK_MOST, Math.max(2, Math.ceil(reach * Math.abs(fine))));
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

/** The part of a picture that shows, in the picture's own pixels as it came: every part of it when it isn't cropped. */
function cropAttrs(crop: PictureCrop | null | undefined, image: unknown): Record<string, unknown> {
  const none = { cropX: undefined, cropY: undefined, cropWidth: undefined, cropHeight: undefined };
  if (!crop || !image) return none;
  const size = image as { naturalWidth?: number; naturalHeight?: number; width?: number; height?: number };
  const width = Number(size.naturalWidth || size.width || 0);
  const height = Number(size.naturalHeight || size.height || 0);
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
      : l.kind === 'icon' || l.kind === 'qr'
        ? 'Rect'
        : l.shape === 'ellipse'
          ? 'Ellipse'
          : l.shape === 'line'
            ? 'Line'
            : // A box, and every drawn shape: a box given its own outline.
              'Rect';

/** A thing's shape, bare: `dressNode` puts its settings on. */
export function makeNode(kit: NodeKit, l: DesignLayer): DrawnNode {
  const base = { id: l.id, name: 'thing' };
  if (l.kind === 'text') return new kit.Text({ ...base, wrap: 'word', padding: 0 });
  if (l.kind === 'image') return new kit.Image({ ...base, image: undefined });
  if (l.kind === 'icon') return new kit.Rect({ ...base, sceneFunc: drawIcon, hitFunc: hitBox });
  if (l.kind === 'qr') return new kit.Rect({ ...base, sceneFunc: drawQr, hitFunc: hitBox });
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
    node.setAttrs({
      width: l.width,
      text: l.text,
      fontFamily: l.font,
      fontSize: l.size,
      fontStyle: `${l.italic ? 'italic ' : ''}${l.weight}`,
      textDecoration: l.underline ? 'underline' : '',
      align: l.align,
      lineHeight: l.lineHeight,
      letterSpacing: l.spacing * l.size,
      ...effectAttrs(l),
    });
    return;
  }
  if (l.kind === 'image') {
    const oval = l.frame === 'oval';
    node.setAttrs({
      width: l.width,
      height: l.height,
      cornerRadius: oval ? 0 : Math.min(l.radius, l.width / 2, l.height / 2),
      sceneFunc: oval ? drawOval : undefined,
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
  const common = {
    fill: l.fill ?? undefined,
    stroke,
    // An outline with nothing inside is still picked by clicking inside it: the engine's hit test fills every shape.
    strokeWidth: stroke ? l.strokeWidth : 0,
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
      sceneFunc: drawn ? drawShape : undefined,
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
  });
}

/** The straight box a drawn thing fills on the page, turned as it is: a box of words as tall as its words came out. */
export function nodeBox(node: DrawnNode): Box {
  const line = node.getClassName() === 'Line';
  const reach = line ? Number((node.getAttr('points') as number[] | undefined)?.[2] ?? 0) : 0;
  const width = line ? reach * node.scaleX() : node.width() * node.scaleX();
  const height = line ? 0 : node.height() * node.scaleY();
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
  for (const l of page.layers) {
    const node = makeNode(kit, l);
    dressNode(node, l, pictures, () => undefined);
    layer.add(node);
    boxes[l.id] = nodeBox(node);
  }
  layer.draw();
  return { stage: stage as S, boxes };
}
