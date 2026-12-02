/**
 * How a design's things are drawn (docs/designstudio.md, "One copy of the drawing code"): each thing made into the
 * drawing engine's shape and dressed with its every setting, a page laid out off-screen, and the box a drawn thing
 * fills. The editor's page, a download, a small picture and a file the worker draws all come from here, so none of
 * them is ever drawn a second way.
 *
 * It names no engine: whoever draws hands theirs over (`NodeKit`). That is Konva, in the browser
 * (apps/web/src/addons/design/editor/stage.ts) and in the worker (apps/worker/src/addons/design/draw.ts), each on
 * its own kind of canvas. So core stays free of it, and the API never loads it. Browser-safe and pure.
 */
import type { DesignLayer, DesignPage, DesignPicture } from './doc';
import { turnedBox, type Box, type PageSize } from './layout';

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
}

export type NodeClass = 'Text' | 'Image' | 'Rect' | 'Ellipse' | 'Line';

/** Which of the engine's shapes a thing is drawn as. */
export const classOf = (l: DesignLayer): NodeClass =>
  l.kind === 'text'
    ? 'Text'
    : l.kind === 'image'
      ? 'Image'
      : l.shape === 'rect'
        ? 'Rect'
        : l.shape === 'ellipse'
          ? 'Ellipse'
          : 'Line';

/** A thing's shape, bare: `dressNode` puts its settings on. */
export function makeNode(kit: NodeKit, l: DesignLayer): DrawnNode {
  const base = { id: l.id, name: 'thing' };
  if (l.kind === 'text') return new kit.Text({ ...base, wrap: 'word', padding: 0 });
  if (l.kind === 'image') return new kit.Image({ ...base, image: undefined });
  if (l.shape === 'rect') return new kit.Rect(base);
  if (l.shape === 'ellipse') return new kit.Ellipse({ ...base, radiusX: 1, radiusY: 1 });
  return new kit.Line({ ...base, lineCap: 'round' });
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
      fill: l.color,
      lineHeight: l.lineHeight,
      letterSpacing: l.spacing * l.size,
    });
    return;
  }
  if (l.kind === 'image') {
    node.setAttrs({
      width: l.width,
      height: l.height,
      cornerRadius: Math.min(l.radius, l.width / 2, l.height / 2),
    });
    const src = pictures.srcOf(l.picture);
    if (node.getAttr('src') !== src) {
      const have = pictures.have(src);
      node.setAttrs({ src, image: have });
      if (!have)
        void pictures.load(src).then(
          (ready) => {
            if (node.getAttr('src') !== src) return;
            node.setAttrs({ image: ready });
            redraw();
          },
          () => undefined,
        );
    }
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
  if (l.shape === 'rect') {
    node.setAttrs({
      ...common,
      width: l.width,
      height: l.height,
      cornerRadius: Math.min(l.radius, l.width / 2, l.height / 2),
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
 * sit in).
 */
export function layOutPage<S extends DrawnStage = DrawnStage>(
  kit: StageKit,
  page: DesignPage,
  size: PageSize,
  pictures: PictureSource,
  opts: { readonly paper?: boolean; readonly stage?: Record<string, unknown> } = {},
): LaidOutPage<S> {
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
