/**
 * The page in Design Studio's editor (docs/designstudio.md, "The editor"): the drawing engine's side of it. It draws a
 * design's drawing, lets a thing be picked, moved, resized and turned, snaps a dragged thing to the page and to the
 * others, and draws the same drawing off-screen for a download or a small picture, so a file always matches the
 * screen. Everything it's told and everything it says is in the page's own units; React owns the drawing itself
 * (./editor.tsx) and hands it here to draw.
 */
import {
  type DesignDoc,
  type DesignLayer,
  type DesignPicture,
  tidy,
} from '@hfos/core/addons/design/doc';
import {
  snapTo,
  turnedBox,
  ZOOM_MAX,
  ZOOM_MIN,
  zoomToFit,
  type Box,
  type PageSize,
  type SnapGuide,
} from '@hfos/core/addons/design/layout';
import Konva from 'konva';

type Shape = Konva.Shape;

/** How near, in screen pixels, a dragged thing snaps. */
const SNAP_PX = 6;
/** The room kept around the page, in screen pixels. */
export const PAGE_PAD = 48;
const MIN_SIDE = 4;
const MIN_TEXT_WIDTH = 20;

// ------------------------------------------------------------------------------------------------ pictures

const loaded = new Map<string, HTMLImageElement>();
const loading = new Map<string, Promise<HTMLImageElement>>();

/** A picture from Storage, asked for once and so that the page it's drawn on can still be saved as a file. */
export function loadPicture(src: string): Promise<HTMLImageElement> {
  const have = loaded.get(src);
  if (have) return Promise.resolve(have);
  let wait = loading.get(src);
  if (!wait) {
    wait = new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        loaded.set(src, img);
        loading.delete(src);
        resolve(img);
      };
      img.onerror = () => {
        loading.delete(src);
        reject(new Error(`picture ${src} didn’t load`));
      };
      img.src = src;
    });
    loading.set(src, wait);
  }
  return wait;
}

// ------------------------------------------------------------------------------------------------ a thing, drawn

export type SrcOf = (picture: DesignPicture) => string;

const classOf = (l: DesignLayer): string =>
  l.kind === 'text'
    ? 'Text'
    : l.kind === 'image'
      ? 'Image'
      : l.shape === 'rect'
        ? 'Rect'
        : l.shape === 'ellipse'
          ? 'Ellipse'
          : 'Line';

function make(l: DesignLayer): Shape {
  const base = { id: l.id, name: 'thing' };
  if (l.kind === 'text') return new Konva.Text({ ...base, wrap: 'word', padding: 0 });
  if (l.kind === 'image') return new Konva.Image({ ...base, image: undefined });
  if (l.shape === 'rect') return new Konva.Rect(base);
  if (l.shape === 'ellipse') return new Konva.Ellipse({ ...base, radiusX: 1, radiusY: 1 });
  return new Konva.Line({ ...base, lineCap: 'round' });
}

/** Puts a thing's every setting on its shape. `redraw` is asked for once a picture arrives. */
function dress(node: Shape, l: DesignLayer, srcOf: SrcOf, redraw: () => void): void {
  node.setAttrs({
    x: l.x,
    y: l.y,
    rotation: l.rotation,
    opacity: l.opacity,
    scaleX: 1,
    scaleY: 1,
  });
  if (l.kind === 'text') {
    (node as Konva.Text).setAttrs({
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
    const img = node as Konva.Image;
    img.width(l.width);
    img.height(l.height);
    img.cornerRadius(Math.min(l.radius, l.width / 2, l.height / 2));
    const src = srcOf(l.picture);
    if (img.getAttr('src') !== src) {
      img.setAttr('src', src);
      const have = loaded.get(src);
      img.image(have);
      if (!have)
        void loadPicture(src).then(
          (ready) => {
            if (img.getAttr('src') !== src) return;
            img.image(ready);
            redraw();
          },
          () => undefined,
        );
    }
    return;
  }
  const stroke = l.stroke && l.strokeWidth > 0 ? l.stroke : undefined;
  if (l.shape === 'line') {
    (node as Konva.Line).setAttrs({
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
    // An outline with nothing inside is still picked by clicking inside it: Konva's hit test fills every shape.
    strokeWidth: stroke ? l.strokeWidth : 0,
  };
  if (l.shape === 'rect') {
    (node as Konva.Rect).setAttrs({
      ...common,
      width: l.width,
      height: l.height,
      cornerRadius: Math.min(l.radius, l.width / 2, l.height / 2),
    });
    return;
  }
  // A circle is kept by the corner of its box, like everything else: its middle is half its size in.
  (node as Konva.Ellipse).setAttrs({
    ...common,
    radiusX: l.width / 2,
    radiusY: l.height / 2,
    offsetX: -l.width / 2,
    offsetY: -l.height / 2,
  });
}

/** The straight box a drawn thing fills on the page, turned as it is. */
function boxOf(node: Shape): Box {
  const line = node.getClassName() === 'Line';
  const width = line ? ((node as Konva.Line).points()[2] ?? 0) * node.scaleX() : node.width() * node.scaleX();
  const height = line ? 0 : node.height() * node.scaleY();
  return turnedBox(node.x(), node.y(), width, height, node.rotation());
}

const turn = (deg: number): number => {
  let d = deg % 360;
  if (d > 180) d -= 360;
  if (d <= -180) d += 360;
  return tidy(d);
};

// ------------------------------------------------------------------------------------------------ a file of it

export interface DrawnFile {
  readonly blob: Blob;
  readonly width: number;
  readonly height: number;
}

/**
 * Draws a design off-screen at `scale` times its page and answers it as a picture file: the same shapes, fonts and
 * pictures the editor shows. Its pictures are waited for first; one that can't load fails the whole drawing, so a
 * file is never missing something without saying.
 */
export async function drawFile(
  doc: DesignDoc,
  page: PageSize,
  srcOf: SrcOf,
  opts: { scale: number; type: 'image/png' | 'image/jpeg'; quality?: number },
): Promise<DrawnFile> {
  const first = doc.pages[0]!;
  await Promise.all(
    first.layers.flatMap((l) => (l.kind === 'image' ? [loadPicture(srcOf(l.picture))] : [])),
  );
  const holder = document.createElement('div');
  const stage = new Konva.Stage({ container: holder, width: page.width, height: page.height });
  try {
    const layer = new Konva.Layer({ listening: false });
    stage.add(layer);
    layer.add(
      new Konva.Rect({ width: page.width, height: page.height, fill: first.background }),
    );
    for (const l of first.layers) {
      const node = make(l);
      dress(node, l, srcOf, () => undefined);
      layer.add(node);
    }
    layer.draw();
    const blob = (await stage.toBlob({
      pixelRatio: opts.scale,
      mimeType: opts.type,
      ...(opts.quality === undefined ? {} : { quality: opts.quality }),
    })) as Blob | null;
    if (!blob) throw new Error('nothing was drawn');
    return {
      blob,
      width: Math.round(page.width * opts.scale),
      height: Math.round(page.height * opts.scale),
    };
  } finally {
    stage.destroy();
  }
}

/** A design laid out off-screen: where each thing really sits, and pictures of parts of it. */
export interface MeasuredDesign {
  /** Each thing's straight box on the page: a box of words as tall as its words, a turned thing as far as it reaches. */
  readonly boxes: Record<string, Box>;
  /** A part of the page as a PNG, `scale` times its size: everything on the page there, the page's colour too. */
  slice(box: Box, scale: number): Promise<Blob>;
  destroy(): void;
}

/**
 * Lays a design out off-screen, as the editor draws it, for Make it an email (../email/make-email.ts): it needs the
 * real height of each box of words, which only the drawing engine knows, and pictures of the parts that can't be
 * words or buttons in an email. Pictures are waited for first, as for a file.
 */
export async function measureDesign(
  doc: DesignDoc,
  page: PageSize,
  srcOf: SrcOf,
): Promise<MeasuredDesign> {
  const first = doc.pages[0]!;
  await Promise.all(
    first.layers.flatMap((l) => (l.kind === 'image' ? [loadPicture(srcOf(l.picture))] : [])),
  );
  const holder = document.createElement('div');
  const stage = new Konva.Stage({ container: holder, width: page.width, height: page.height });
  const layer = new Konva.Layer({ listening: false });
  stage.add(layer);
  layer.add(new Konva.Rect({ width: page.width, height: page.height, fill: first.background }));
  const boxes: Record<string, Box> = {};
  for (const l of first.layers) {
    const node = make(l);
    dress(node, l, srcOf, () => undefined);
    layer.add(node);
    boxes[l.id] = boxOf(node);
  }
  layer.draw();
  return {
    boxes,
    async slice(box, scale) {
      const blob = (await stage.toBlob({
        x: box.x,
        y: box.y,
        width: box.width,
        height: box.height,
        pixelRatio: scale,
        mimeType: 'image/png',
      })) as Blob | null;
      if (!blob) throw new Error('nothing was drawn');
      return blob;
    },
    destroy: () => stage.destroy(),
  };
}

// ------------------------------------------------------------------------------------------------ the page

export interface StageSays {
  /** A thing was picked, or nothing was (null). */
  picked(id: string | null): void;
  /** A thing was moved, resized or turned: what to change about it. */
  changed(id: string, patch: Record<string, number>): void;
  /** Words were double-clicked, to type over them. */
  editWords(id: string): void;
  /** What a dragged thing is lined up with, for the words under the page ("Centered on the page"). */
  guides(guides: readonly SnapGuide[]): void;
  /** The zoom changed from the page itself (pinch, or Ctrl and the wheel). */
  zoomed(zoom: number, fit: boolean): void;
  /** The page moved or changed size on screen, so anything laid over it has to follow. */
  placed(): void;
}

export class DesignStage {
  private readonly stage: Konva.Stage;
  private readonly main = new Konva.Layer();
  private readonly ui = new Konva.Layer();
  private readonly world = new Konva.Group();
  private readonly paper = new Konva.Rect({ name: 'paper', shadowColor: '#0f172a', shadowOpacity: 0.16, shadowBlur: 24, shadowOffsetY: 6 });
  private readonly things = new Konva.Group();
  private readonly frame: Konva.Transformer;
  private readonly lines = new Konva.Group({ listening: false });
  private readonly nodes = new Map<string, Shape>();
  private layers: readonly DesignLayer[] = [];
  private pickedId: string | null = null;
  private hiddenId: string | null = null;
  private zoom = 1;
  private fit = true;
  private panX = PAGE_PAD;
  private panY = PAGE_PAD;
  private readonly watch: ResizeObserver;
  private gone = false;
  private placedAt = '';

  constructor(
    private readonly holder: HTMLDivElement,
    private readonly page: PageSize,
    private readonly srcOf: SrcOf,
    private readonly says: StageSays,
    accent: string,
  ) {
    this.stage = new Konva.Stage({
      container: holder,
      width: Math.max(1, holder.clientWidth),
      height: Math.max(1, holder.clientHeight),
    });
    this.paper.size(page);
    this.things.clip({ x: 0, y: 0, width: page.width, height: page.height });
    this.world.add(this.paper, this.things);
    this.main.add(this.world);
    this.frame = new Konva.Transformer({
      flipEnabled: false,
      rotationSnaps: [0, 45, 90, 135, 180, 225, 270, 315],
      rotationSnapTolerance: 4,
      rotateAnchorOffset: 26,
      anchorSize: 10,
      anchorCornerRadius: 5,
      anchorFill: '#ffffff',
      anchorStroke: accent,
      borderStroke: accent,
      borderStrokeWidth: 1.5,
      boundBoxFunc: (was, next) =>
        Math.abs(next.width) < MIN_SIDE || Math.abs(next.height) < MIN_SIDE ? was : next,
    });
    this.ui.add(this.lines, this.frame);
    this.stage.add(this.main, this.ui);
    this.lines.setAttr('accent', accent);

    this.stage.on('mousedown touchstart', (e) => {
      if (e.target === this.stage || e.target === this.paper) this.says.picked(null);
    });
    this.stage.on('wheel', (e) => this.wheel(e.evt));
    this.watch = new ResizeObserver(() => this.resize());
    this.watch.observe(holder);
    this.place();
  }

  destroy(): void {
    this.gone = true;
    this.watch.disconnect();
    this.stage.destroy();
  }

  // ---------------------------------------------------------------- seeing the page

  private resize(): void {
    if (this.gone) return;
    this.stage.size({
      width: Math.max(1, this.holder.clientWidth),
      height: Math.max(1, this.holder.clientHeight),
    });
    if (this.fit) this.zoom = this.fitZoom();
    this.place();
    this.says.zoomed(this.zoom, this.fit);
  }

  private fitZoom(): number {
    return zoomToFit(this.page, { width: this.stage.width(), height: this.stage.height() }, PAGE_PAD);
  }

  /** Puts the page where the zoom and the scrolling say: in the middle when it fits, else as far as it's scrolled. */
  private place(): void {
    const vw = this.stage.width();
    const vh = this.stage.height();
    const cw = this.page.width * this.zoom;
    const ch = this.page.height * this.zoom;
    const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
    this.panX = cw + 2 * PAGE_PAD <= vw ? (vw - cw) / 2 : clamp(this.panX, vw - cw - PAGE_PAD, PAGE_PAD);
    this.panY = ch + 2 * PAGE_PAD <= vh ? (vh - ch) / 2 : clamp(this.panY, vh - ch - PAGE_PAD, PAGE_PAD);
    this.world.position({ x: this.panX, y: this.panY });
    this.world.scale({ x: this.zoom, y: this.zoom });
    for (const node of this.nodes.values())
      if (node.getClassName() === 'Line')
        node.setAttr('hitStrokeWidth', Math.max(node.getAttr('strokeWidth') as number, 16 / this.zoom));
    this.frame.forceUpdate();
    this.stage.batchDraw();
    const at = `${this.panX}|${this.panY}|${this.zoom}`;
    if (at !== this.placedAt) {
      this.placedAt = at;
      this.says.placed();
    }
  }

  setZoom(zoom: number): void {
    const next = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom));
    // Keeps the middle of what's on screen where it is.
    const cx = this.stage.width() / 2;
    const cy = this.stage.height() / 2;
    this.zoomAt(next, cx, cy);
  }

  zoomToFit(): void {
    this.fit = true;
    this.zoom = this.fitZoom();
    this.place();
    this.says.zoomed(this.zoom, true);
  }

  private zoomAt(next: number, sx: number, sy: number): void {
    const px = (sx - this.panX) / this.zoom;
    const py = (sy - this.panY) / this.zoom;
    this.zoom = next;
    this.fit = false;
    this.panX = sx - px * next;
    this.panY = sy - py * next;
    this.place();
    this.says.zoomed(this.zoom, false);
  }

  private wheel(e: WheelEvent): void {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) {
      const at = this.stage.getPointerPosition() ?? {
        x: this.stage.width() / 2,
        y: this.stage.height() / 2,
      };
      const next = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, this.zoom * Math.exp(-e.deltaY / 300)));
      this.zoomAt(Math.round(next * 100) / 100, at.x, at.y);
      return;
    }
    this.panX -= e.shiftKey ? e.deltaY : e.deltaX;
    this.panY -= e.shiftKey ? 0 : e.deltaY;
    this.place();
  }

  // ---------------------------------------------------------------- drawing it

  /** Draws the drawing as it is now: the page's color, each thing in order, what's picked, and what's being typed. */
  render(
    page: { background: string; layers: readonly DesignLayer[] },
    pickedId: string | null,
    editingId: string | null,
  ): void {
    if (this.gone) return;
    this.paper.fill(page.background);
    this.layers = page.layers;
    const seen = new Set<string>();
    page.layers.forEach((l, i) => {
      seen.add(l.id);
      let node = this.nodes.get(l.id);
      if (node && node.getClassName() !== classOf(l)) {
        node.destroy();
        node = undefined;
      }
      if (!node) {
        node = make(l);
        this.listen(node);
        this.nodes.set(l.id, node);
        this.things.add(node);
      }
      dress(node, l, this.srcOf, () => this.stage.batchDraw());
      node.draggable(!l.locked);
      node.listening(!l.locked);
      node.visible(l.id !== editingId);
      node.zIndex(i);
    });
    for (const [id, node] of this.nodes)
      if (!seen.has(id)) {
        node.destroy();
        this.nodes.delete(id);
      }
    this.pickedId = pickedId && seen.has(pickedId) ? pickedId : null;
    this.hiddenId = editingId;
    this.place();
    this.pick();
  }

  /** Draws the words again in a font that has just arrived: the engine measured them in a stand-in until then. */
  fontsArrived(): void {
    if (this.gone) return;
    for (const node of this.nodes.values())
      if (node.getClassName() === 'Text') {
        const text = node as Konva.Text;
        const family = text.fontFamily();
        text.fontFamily('');
        text.fontFamily(family);
      }
    this.frame.forceUpdate();
    this.stage.batchDraw();
  }

  /** Shows the frame around what's picked, with the handles its kind of thing has. */
  private pick(): void {
    const node = this.pickedId && this.pickedId !== this.hiddenId ? this.nodes.get(this.pickedId) : null;
    const layer = this.layers.find((l) => l.id === this.pickedId);
    if (!node || !layer) {
      this.frame.nodes([]);
      this.ui.batchDraw();
      return;
    }
    const line = layer.kind === 'shape' && layer.shape === 'line';
    const sides = ['middle-left', 'middle-right'];
    const corners = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];
    this.frame.setAttrs({
      resizeEnabled: !layer.locked,
      rotateEnabled: !layer.locked,
      keepRatio: layer.kind !== 'shape',
      ignoreStroke: !line,
      enabledAnchors: line
        ? sides
        : layer.kind === 'text'
          ? [...corners, ...sides]
          : layer.kind === 'image'
            ? corners
            : [...corners, ...sides, 'top-center', 'bottom-center'],
    });
    this.frame.nodes([node]);
    this.frame.moveToTop();
    this.ui.batchDraw();
  }

  private listen(node: Shape): void {
    const id = node.id();
    node.on('mousedown touchstart', () => this.says.picked(id));
    node.on('dblclick dbltap', () => {
      if (node.getClassName() === 'Text') this.says.editWords(id);
    });
    node.on('dragstart', () => this.says.picked(id));
    node.on('dragmove', () => this.snap(node));
    node.on('dragend', () => {
      this.showGuides([]);
      this.says.changed(id, { x: tidy(node.x()), y: tidy(node.y()) });
    });
    node.on('transform', () => this.reshape(node));
    node.on('transformend', () => {
      this.reshape(node);
      this.says.changed(id, this.shapeOf(node));
    });
  }

  /** As a handle is dragged, turns the engine's stretching into a real size, so outlines and corners don't stretch. */
  private reshape(node: Shape): void {
    const sx = node.scaleX();
    const sy = node.scaleY();
    if (sx === 1 && sy === 1) return;
    const kind = node.getClassName();
    if (kind === 'Text') {
      const text = node as Konva.Text;
      const side = (this.frame.getActiveAnchor() ?? '').startsWith('middle');
      if (side) text.width(Math.max(MIN_TEXT_WIDTH, text.width() * sx));
      else {
        const size = Math.min(2000, Math.max(4, text.fontSize() * sx));
        const by = size / text.fontSize();
        text.letterSpacing(text.letterSpacing() * by);
        text.fontSize(size);
        text.width(Math.max(MIN_TEXT_WIDTH, text.width() * by));
      }
    } else if (kind === 'Line') {
      const line = node as Konva.Line;
      line.points([0, 0, Math.max(MIN_SIDE, (line.points()[2] ?? 0) * sx), 0]);
    } else if (kind === 'Ellipse') {
      const oval = node as Konva.Ellipse;
      const rx = Math.max(MIN_SIDE / 2, oval.radiusX() * sx);
      const ry = Math.max(MIN_SIDE / 2, oval.radiusY() * sy);
      oval.setAttrs({ radiusX: rx, radiusY: ry, offsetX: -rx, offsetY: -ry });
    } else {
      node.width(Math.max(MIN_SIDE, node.width() * sx));
      node.height(Math.max(MIN_SIDE, node.height() * sy));
    }
    node.scaleX(1);
    node.scaleY(1);
  }

  /** What a resized or turned thing is now, as its drawing keeps it. */
  private shapeOf(node: Shape): Record<string, number> {
    const at = { x: tidy(node.x()), y: tidy(node.y()), rotation: turn(node.rotation()) };
    const kind = node.getClassName();
    if (kind === 'Text') {
      const text = node as Konva.Text;
      return { ...at, width: tidy(text.width()), size: tidy(text.fontSize()) };
    }
    if (kind === 'Line') return { ...at, width: tidy((node as Konva.Line).points()[2] ?? 0) };
    if (kind === 'Ellipse') {
      const oval = node as Konva.Ellipse;
      return { ...at, width: tidy(oval.radiusX() * 2), height: tidy(oval.radiusY() * 2) };
    }
    return { ...at, width: tidy(node.width()), height: tidy(node.height()) };
  }

  // ---------------------------------------------------------------- lining up

  private snap(node: Shape): void {
    const others = [...this.nodes.entries()]
      .filter(([id, n]) => id !== node.id() && n.visible())
      .map(([, n]) => boxOf(n));
    const got = snapTo(boxOf(node), others, this.page, SNAP_PX / this.zoom);
    if (got.dx) node.x(node.x() + got.dx);
    if (got.dy) node.y(node.y() + got.dy);
    this.showGuides(got.guides);
  }

  private showGuides(guides: readonly SnapGuide[]): void {
    this.lines.destroyChildren();
    const accent = this.lines.getAttr('accent') as string;
    for (const g of guides) {
      const at = g.axis === 'x' ? this.panX + g.at * this.zoom : this.panY + g.at * this.zoom;
      this.lines.add(
        new Konva.Line({
          points:
            g.axis === 'x' ? [at, 0, at, this.stage.height()] : [0, at, this.stage.width(), at],
          stroke: g.pageCenter ? '#d6336c' : accent,
          strokeWidth: 1,
          dash: g.pageCenter ? [] : [4, 4],
        }),
      );
    }
    this.ui.batchDraw();
    this.says.guides(guides);
  }

  // ---------------------------------------------------------------- asked by the editor

  /** The straight box a thing fills on the page now: its words as tall as they came out. */
  boxOf(id: string): Box | null {
    const node = this.nodes.get(id);
    return node ? boxOf(node) : null;
  }

  /** Where a thing's corner is on screen, inside the page's holder, and the zoom: for typing over its words. */
  screenOf(id: string): { left: number; top: number; zoom: number } | null {
    const node = this.nodes.get(id);
    if (!node) return null;
    return {
      left: this.panX + node.x() * this.zoom,
      top: this.panY + node.y() * this.zoom,
      zoom: this.zoom,
    };
  }

  /** How tall a box of words came out, in the page's units. */
  heightOf(id: string): number {
    return this.nodes.get(id)?.height() ?? 0;
  }
}
