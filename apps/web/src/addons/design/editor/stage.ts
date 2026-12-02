/**
 * The page in Design Studio's editor (docs/designstudio.md, "The editor"): the drawing engine's side of it. It draws a
 * page of a design's drawing, lets one thing or several be picked, moved, resized and turned (things in a group go
 * together), says how big a thing is as it's resized and how far it's turned as it turns, holds a thing the way it's
 * locked, snaps a dragged thing to the page and to the others, and draws the same drawing off-screen for a download
 * or a small picture, so a file always matches the screen. How each thing is drawn is core's (`@hfos/core/addons/design/nodes`), which this file hands the engine to:
 * the worker draws from the same code. Everything it's told and everything it says is in the page's own units; React
 * owns the drawing itself (./editor.tsx) and hands it here to draw.
 */
import {
  type DesignDoc,
  type DesignLayer,
  type DesignPicture,
  tidy,
} from '@hfos/core/addons/design/doc';
import {
  snapTo,
  tidyTurn,
  ZOOM_MAX,
  ZOOM_MIN,
  zoomToFit,
  type Box,
  type PageSize,
  type SnapGuide,
} from '@hfos/core/addons/design/layout';
import {
  classOf,
  dressNode,
  layOutPage,
  makeNode,
  nodeBox,
  picturesReady,
  type PictureSource,
  type QrSquares,
  type StageKit,
} from '@hfos/core/addons/design/nodes';
import { sizeShown, type DesignUnit } from '@hfos/core/addons/design/sizes';
import { MIN_SIDE, MIN_TEXT_WIDTH } from '@hfos/core/addons/design/things';
import Konva from 'konva';
import QRCode from 'qrcode';

type Shape = Konva.Shape;

/** The drawing engine, handed to the one copy of the drawing code (core's ./nodes.ts). */
const KIT = Konva as unknown as StageKit;

/** How near, in screen pixels, a dragged thing snaps. */
const SNAP_PX = 6;
/** The room kept around the page, in screen pixels. */
export const PAGE_PAD = 48;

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

export type SrcOf = (picture: DesignPicture) => string;

const codes = new Map<string, QrSquares | null>();

/** A QR code's squares, made once for each link; null when the link can't be made into one. */
function qrSquaresOf(link: string): QrSquares | null {
  if (!codes.has(link)) {
    let made: QrSquares | null = null;
    try {
      const { size, data } = QRCode.create(link, { errorCorrectionLevel: 'M' }).modules;
      made = { size, data };
    } catch {
      made = null;
    }
    if (codes.size > 200) codes.clear();
    codes.set(link, made);
  }
  return codes.get(link) ?? null;
}

/**
 * A design's pictures as the drawing code asks for them: each by its address (Storage's, or the photo library's for
 * a free photo), and a QR code's squares.
 */
const picturesFrom = (srcOf: SrcOf): PictureSource => ({
  srcOf,
  have: (src) => loaded.get(src),
  load: loadPicture,
  qr: qrSquaresOf,
});

// ------------------------------------------------------------------------------------------------ a file of it

export interface DrawnFile {
  readonly blob: Blob;
  readonly width: number;
  readonly height: number;
}

export interface DrawOptions {
  readonly scale: number;
  readonly type: 'image/png' | 'image/jpeg';
  readonly quality?: number;
  /** Which page, counted from 0. Left out: the first. */
  readonly page?: number;
  /** A see-through picture: the page's own color is left out (a PNG only). */
  readonly clear?: boolean;
  /**
   * Print edges: how far, in the page's own units, the picture runs past the cut on every side. The page's edges
   * are mirrored outward, so whatever touches an edge carries on past it.
   */
  readonly bleed?: number;
}

/** A canvas with `from` in its middle and its edges mirrored `by` pixels outward on every side. */
function mirroredOut(from: HTMLCanvasElement, by: number): HTMLCanvasElement {
  const w = from.width;
  const h = from.height;
  const out = document.createElement('canvas');
  out.width = w + 2 * by;
  out.height = h + 2 * by;
  const ctx = out.getContext('2d');
  if (!ctx) throw new Error('no canvas to draw on');
  // Nine copies: the page itself, and around it the page flipped over each edge it shares.
  for (const i of [-1, 0, 1])
    for (const j of [-1, 0, 1]) {
      ctx.save();
      ctx.translate(by + (i === 1 ? 2 * w : 0), by + (j === 1 ? 2 * h : 0));
      ctx.scale(i === 0 ? 1 : -1, j === 0 ? 1 : -1);
      ctx.drawImage(from, 0, 0);
      ctx.restore();
    }
  return out;
}

const blobOf = (canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob | null> =>
  new Promise((resolve) => canvas.toBlob(resolve, type, quality));

/**
 * Draws one page of a design off-screen at `scale` times its size and answers it as a picture file: the same shapes,
 * fonts and pictures the editor shows. Its pictures are waited for first; one that can't load fails the whole
 * drawing, so a file is never missing something without saying.
 */
export async function drawFile(
  doc: DesignDoc,
  page: PageSize,
  srcOf: SrcOf,
  opts: DrawOptions,
): Promise<DrawnFile> {
  const which = doc.pages[opts.page ?? 0] ?? doc.pages[0]!;
  const pictures = picturesFrom(srcOf);
  await picturesReady(which, pictures);
  const { stage } = layOutPage<Konva.Stage>(KIT, which, page, pictures, {
    paper: !(opts.clear && opts.type === 'image/png'),
    stage: { container: document.createElement('div') },
  });
  try {
    const bleed = Math.max(0, Math.round((opts.bleed ?? 0) * opts.scale));
    const drawn = stage.toCanvas({ pixelRatio: opts.scale });
    const canvas = bleed ? mirroredOut(drawn, bleed) : drawn;
    const blob = await blobOf(canvas, opts.type, opts.quality);
    if (!blob) throw new Error('nothing was drawn');
    return { blob, width: canvas.width, height: canvas.height };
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
 * Lays a design's first page out off-screen, as the editor draws it, for Make it an email (../email/make-email.ts):
 * it needs the real height of each box of words, which only the drawing engine knows, and pictures of the parts that
 * can't be words or buttons in an email. Pictures are waited for first, as for a file. For another page, hand it the
 * design narrowed to that page (`onePage`).
 */
export async function measureDesign(
  doc: DesignDoc,
  page: PageSize,
  srcOf: SrcOf,
): Promise<MeasuredDesign> {
  const first = doc.pages[0]!;
  const pictures = picturesFrom(srcOf);
  await picturesReady(first, pictures);
  const { stage, boxes } = layOutPage<Konva.Stage>(KIT, first, page, pictures, {
    stage: { container: document.createElement('div') },
  });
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
  /** What's picked now: nothing, one thing, or several. */
  picked(ids: readonly string[]): void;
  /** Things were moved, resized or turned: what to change about each, all as one change. */
  changed(patches: Readonly<Record<string, Record<string, number>>>): void;
  /** Words were double-clicked, to type over them. */
  editWords(id: string): void;
  /** A picture was double-clicked, to choose the part of it that shows. */
  cropPicture(id: string): void;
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
  private readonly paper = new Konva.Rect({
    name: 'paper',
    shadowColor: '#0f172a',
    shadowOpacity: 0.16,
    shadowBlur: 24,
    shadowOffsetY: 6,
  });
  private readonly things = new Konva.Group();
  private readonly frame: Konva.Transformer;
  private readonly lines = new Konva.Group({ listening: false });
  /** The size of what's being resized, or how far it's turned, said beside it while a handle is dragged. */
  private readonly badge = new Konva.Label({ listening: false, visible: false, name: 'measure' });
  private readonly badgeWords = new Konva.Text({
    fontFamily: 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif',
    fontSize: 12,
    fontStyle: '600',
    fill: '#ffffff',
    padding: 6,
  });
  private readonly nodes = new Map<string, Shape>();
  private layers: readonly DesignLayer[] = [];
  private pickedIds: readonly string[] = [];
  private hiddenId: string | null = null;
  /** A picked thing that was pressed: let go without a drag, it alone (with its group) stays picked. */
  private narrowTo: string | null = null;
  /** What moved or changed size in this one drag, until it's all said together. */
  private pending: Record<string, Record<string, number>> | null = null;
  private zoom = 1;
  private fit = true;
  private panX = PAGE_PAD;
  private panY = PAGE_PAD;
  private readonly watch: ResizeObserver;
  private gone = false;
  private placedAt = '';
  private readonly pictures: PictureSource;

  constructor(
    private readonly holder: HTMLDivElement,
    private readonly page: PageSize,
    srcOf: SrcOf,
    private readonly says: StageSays,
    accent: string,
    /** What the design is measured in, for the size said as a thing is resized. */
    private readonly unit: DesignUnit = 'px',
  ) {
    this.pictures = picturesFrom(srcOf);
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
    this.badge.add(
      new Konva.Tag({ fill: '#0f172a', cornerRadius: 6, opacity: 0.94 }),
      this.badgeWords,
    );
    this.ui.add(this.lines, this.frame, this.badge);
    this.frame.on('transformstart', () => this.measure());
    this.frame.on('transformend', () => this.measured(null));
    this.stage.add(this.main, this.ui);
    this.lines.setAttr('accent', accent);

    this.stage.on('mousedown touchstart', (e) => {
      if (e.target !== this.stage && e.target !== this.paper) return;
      // Shift held: someone is adding to what's picked, and missed. Nothing is dropped.
      if ((e.evt as MouseEvent).shiftKey) return;
      this.pickedIds = [];
      this.pick();
      this.says.picked([]);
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
    return zoomToFit(
      this.page,
      { width: this.stage.width(), height: this.stage.height() },
      PAGE_PAD,
    );
  }

  /** Puts the page where the zoom and the scrolling say: in the middle when it fits, else as far as it's scrolled. */
  private place(): void {
    const vw = this.stage.width();
    const vh = this.stage.height();
    const cw = this.page.width * this.zoom;
    const ch = this.page.height * this.zoom;
    const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
    this.panX =
      cw + 2 * PAGE_PAD <= vw ? (vw - cw) / 2 : clamp(this.panX, vw - cw - PAGE_PAD, PAGE_PAD);
    this.panY =
      ch + 2 * PAGE_PAD <= vh ? (vh - ch) / 2 : clamp(this.panY, vh - ch - PAGE_PAD, PAGE_PAD);
    this.world.position({ x: this.panX, y: this.panY });
    this.world.scale({ x: this.zoom, y: this.zoom });
    for (const node of this.nodes.values())
      if (node.getClassName() === 'Line')
        node.setAttr(
          'hitStrokeWidth',
          Math.max(node.getAttr('strokeWidth') as number, 16 / this.zoom),
        );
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
    pickedIds: readonly string[],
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
        node = makeNode(KIT, l) as unknown as Shape;
        this.listen(node);
        this.nodes.set(l.id, node);
        this.things.add(node);
      }
      dressNode(node, l, this.pictures, () => this.stage.batchDraw());
      node.draggable(!l.locked && !(l.lockX && l.lockY));
      // Held one way: a drag leaves it where it is that way, whatever is dragged along with it.
      node.setAttr(
        'dragBoundFunc',
        l.lockX || l.lockY
          ? (at: { x: number; y: number }) => ({
              x: l.lockX ? this.panX + l.x * this.zoom : at.x,
              y: l.lockY ? this.panY + l.y * this.zoom : at.y,
            })
          : undefined,
      );
      node.listening(!l.locked);
      node.visible(l.id !== editingId);
      node.zIndex(i);
    });
    for (const [id, node] of this.nodes)
      if (!seen.has(id)) {
        node.destroy();
        this.nodes.delete(id);
      }
    this.pickedIds = pickedIds.filter((id) => seen.has(id));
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

  /** A thing with whatever it's grouped with on this page. */
  private withItsGroup(id: string): string[] {
    const thing = this.layers.find((l) => l.id === id);
    if (!thing) return [];
    return thing.group ? this.layers.filter((l) => l.group === thing.group).map((l) => l.id) : [id];
  }

  /**
   * A thing was pressed. On its own it's picked with its group, in place of what was; with Shift it joins what's
   * picked, or leaves it. Pressing something already picked keeps everything picked, so several can be dragged
   * together. Done here, at once, so a drag that starts on the press already carries everything picked.
   */
  private press(id: string, more: boolean): void {
    const mine = this.withItsGroup(id);
    const had = this.pickedIds.includes(id);
    this.narrowTo = null;
    if (more)
      this.pickedIds = had
        ? this.pickedIds.filter((p) => !mine.includes(p))
        : [...this.pickedIds, ...mine.filter((m) => !this.pickedIds.includes(m))];
    else if (!had) this.pickedIds = mine;
    else if (this.pickedIds.length > mine.length) this.narrowTo = id;
    // Kept bottom to top, as the page holds them.
    const picked = new Set(this.pickedIds);
    this.pickedIds = this.layers.filter((l) => picked.has(l.id)).map((l) => l.id);
    this.pick();
    this.says.picked(this.pickedIds);
  }

  /** Shows the frame around what's picked, with the handles its kind of thing has. */
  private pick(): void {
    const layers = this.layers.filter(
      (l) => this.pickedIds.includes(l.id) && l.id !== this.hiddenId && this.nodes.has(l.id),
    );
    const sides = ['middle-left', 'middle-right'];
    const corners = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];
    let framed: Shape[] = [];
    if (layers.length === 1) {
      const layer = layers[0]!;
      const line = layer.kind === 'shape' && layer.shape === 'line';
      const free = layer.kind === 'shape' && !layer.lockRatio;
      this.frame.setAttrs({
        resizeEnabled: !layer.locked,
        rotateEnabled: !layer.locked && !layer.lockTurn,
        keepRatio: !free,
        ignoreStroke: !line,
        enabledAnchors: line
          ? sides
          : layer.kind === 'text'
            ? [...corners, ...sides]
            : free
              ? [...corners, ...sides, 'top-center', 'bottom-center']
              : // A picture, an icon, a QR code and a shape told to keep theirs.
                corners,
      });
      framed = [this.nodes.get(layer.id)!];
    } else if (layers.length > 1) {
      // Several: they grow and shrink together from a corner, keeping their shapes. A locked one stays where it is.
      const free = layers.filter((l) => !l.locked);
      this.frame.setAttrs({
        resizeEnabled: free.length > 0,
        // One that can't be turned keeps the lot from turning: they turn as one or not at all.
        rotateEnabled: free.length > 0 && !free.some((l) => l.lockTurn),
        keepRatio: true,
        ignoreStroke: true,
        enabledAnchors: corners,
      });
      framed = (free.length ? free : layers).map((l) => this.nodes.get(l.id)!);
    }
    const now = this.frame.nodes();
    if (now.length !== framed.length || now.some((n, i) => n !== framed[i]))
      this.frame.nodes(framed);
    else this.frame.forceUpdate();
    this.frame.moveToTop();
    this.ui.batchDraw();
  }

  private listen(node: Shape): void {
    const id = node.id();
    node.on('mousedown touchstart', (e) => this.press(id, !!(e.evt as MouseEvent).shiftKey));
    node.on('click tap', () => {
      // Let go without a drag on one of several picked: that one is what's wanted.
      if (this.narrowTo !== id) return;
      this.narrowTo = null;
      this.pickedIds = this.withItsGroup(id);
      this.pick();
      this.says.picked(this.pickedIds);
    });
    node.on('dblclick dbltap', () => {
      const layer = this.layers.find((l) => l.id === id);
      if (!layer || layer.locked) return;
      if (layer.kind === 'text') this.says.editWords(id);
      else if (layer.kind === 'image') this.says.cropPicture(id);
    });
    node.on('dragstart', () => {
      this.narrowTo = null;
    });
    node.on('dragmove', () => {
      // Several dragged together keep their places among themselves: only one thing on its own snaps.
      if (this.frame.nodes().length > 1) return;
      this.snap(node);
    });
    node.on('dragend', () => {
      this.showGuides([]);
      this.note(id, { x: tidy(node.x()), y: tidy(node.y()) });
    });
    node.on('transform', () => {
      this.reshape(node);
      this.measure();
    });
    node.on('transformend', () => {
      this.reshape(node);
      this.note(id, this.shapeOf(node));
    });
  }

  /**
   * Keeps what one thing became in a drag until everything in that drag has said its part, then says it all at
   * once: several things moved together are one change, and one step back for Undo.
   */
  private note(id: string, patch: Record<string, number>): void {
    if (!this.pending) {
      this.pending = {};
      queueMicrotask(() => {
        const all = this.pending;
        this.pending = null;
        if (all && !this.gone) this.says.changed(all);
      });
    }
    this.pending[id] = { ...this.pending[id], ...patch };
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
    const at = { x: tidy(node.x()), y: tidy(node.y()), rotation: tidyTurn(node.rotation()) };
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

  // ---------------------------------------------------------------- its size and its turn, said as it changes

  /**
   * Says how big what's being resized is now ("320 × 180"), or how far it's turned ("45°") while the round handle
   * is dragged: under the frame, or over it where there's no room under.
   */
  private measure(): void {
    const nodes = this.frame.nodes() as Shape[];
    const first = nodes[0];
    if (!first) return this.measured(null);
    if (this.frame.getActiveAnchor() === 'rotater') {
      const turned = nodes.length === 1 ? first.rotation() : this.frame.rotation();
      return this.measured(`${Math.round(tidyTurn(turned))}°`);
    }
    if (nodes.length > 1) {
      const box = this.boxOfAll(nodes.map((n) => n.id()));
      return this.measured(box ? sizeShown(box.width, box.height, this.unit) : null);
    }
    const kind = first.getClassName();
    const now = this.shapeOf(first);
    // A line has only a length; a box of words is as tall as its words came out.
    const tall = kind === 'Line' ? null : kind === 'Text' ? first.height() : (now.height ?? 0);
    this.measured(sizeShown((now.width ?? 0) * first.scaleX(), scaled(tall, first), this.unit));
  }

  private measured(words: string | null): void {
    if (!words) {
      if (this.badge.visible()) {
        this.badge.visible(false);
        this.ui.batchDraw();
      }
      return;
    }
    this.badgeWords.text(words);
    const around = this.frame.getClientRect();
    const wide = this.badge.width();
    const tall = this.badge.height();
    const under = around.y + around.height + 8;
    const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
    this.badge.position({
      x: clamp(around.x + around.width / 2 - wide / 2, 4, this.stage.width() - wide - 4),
      y: under + tall + 4 <= this.stage.height() ? under : Math.max(4, around.y - tall - 8),
    });
    this.badge.visible(true);
    this.badge.moveToTop();
    this.ui.batchDraw();
  }

  // ---------------------------------------------------------------- lining up

  private snap(node: Shape): void {
    const held = this.layers.find((l) => l.id === node.id());
    const others = [...this.nodes.entries()]
      .filter(([id, n]) => id !== node.id() && n.visible())
      .map(([, n]) => nodeBox(n));
    const got = snapTo(nodeBox(node), others, this.page, SNAP_PX / this.zoom);
    // Held one way, it doesn't snap that way either.
    if (got.dx && !held?.lockX) node.x(node.x() + got.dx);
    if (got.dy && !held?.lockY) node.y(node.y() + got.dy);
    this.showGuides(got.guides.filter((g) => (g.axis === 'x' ? !held?.lockX : !held?.lockY)));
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
    return node ? nodeBox(node) : null;
  }

  /** The straight box several things fill together; null when none of them is on the page. */
  boxOfAll(ids: readonly string[]): Box | null {
    const boxes = ids.flatMap((id) => {
      const box = this.boxOf(id);
      return box ? [box] : [];
    });
    if (!boxes.length) return null;
    const x = Math.min(...boxes.map((b) => b.x));
    const y = Math.min(...boxes.map((b) => b.y));
    return {
      x,
      y,
      width: Math.max(...boxes.map((b) => b.x + b.width)) - x,
      height: Math.max(...boxes.map((b) => b.y + b.height)) - y,
    };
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

  /**
   * How wide a box's words really are: its widest line as it's drawn, in the page's units. Null for anything but
   * words, and for a box with none.
   */
  wordsWidthOf(id: string): number | null {
    const node = this.nodes.get(id);
    if (!node || node.getClassName() !== 'Text') return null;
    const lines = (node as Konva.Text).textArr ?? [];
    const widest = Math.max(0, ...lines.map((l) => l.width));
    return widest > 0 ? widest : null;
  }
}

/** A height as it is mid-drag, before the engine's stretching is made a real size. */
const scaled = (tall: number | null, node: Shape): number | null =>
  tall === null ? null : tall * node.scaleY();
