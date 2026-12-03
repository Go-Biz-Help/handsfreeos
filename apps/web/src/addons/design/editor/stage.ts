/**
 * The page in Design Studio's editor (docs/designstudio.md, "The editor"): the drawing engine's side of it. It draws a
 * page of a design's drawing, lets one thing or several be picked (by a click, or by dragging a box round them),
 * moved, resized and turned (things in a group go together), asks for the menu on a right-click, shows a lock on a
 * locked thing that's picked, says how big a thing is as it's resized (in pixels or inches, as the person reads
 * sizes) and how far it's turned as it turns, says which cell of a table was double-clicked, holds a thing the way it's
 * locked, snaps a dragged thing to the page and to the others, and draws the same drawing off-screen for a download
 * or a small picture, so a file always matches the screen, and for a design that plays (`drawFilm`), so what moves is
 * what the page shows. How each thing is drawn is core's (`@hfos/core/addons/design/nodes`), which this file hands the engine to:
 * the worker draws from the same code. Everything it's told and everything it says is in the page's own units; React
 * owns the drawing itself (./editor.tsx) and hands it here to draw.
 */
import {
  type DesignDoc,
  type DesignLayer,
  type DesignPage,
  type DesignPicture,
  hasClip,
  type TextLayer,
  tidy,
} from '@hfos/core/addons/design/doc';
import {
  filmAt,
  filmOf,
  playSeconds,
  type Film,
  type FilmPage,
} from '@hfos/core/addons/design/film';
import {
  boxesTouch,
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
  tableCellAt,
  tableLayout,
  type TableLaid,
  type TableSpec,
} from '@hfos/core/addons/design/drawn-tables';
import type { ChartMeasure } from '@hfos/core/addons/design/charts';
import { fitIn, turnPlan, type PagePlaced } from '@hfos/core/addons/design/motion';
import {
  classOf,
  dressNode,
  fontMeasure,
  layOutPage,
  makeNode,
  nodeBox,
  picturesReady,
  posePage,
  setWordsWide,
  wordsTallOf,
  wordsWide,
  type ClipFrameOf,
  type LaidOutPage,
  type PictureSource,
  type QrSquares,
  type StageKit,
} from '@hfos/core/addons/design/nodes';
import { isEmptyFrame } from '@hfos/core/addons/design/frames';
import { sizeShown, type DesignUnit } from '@hfos/core/addons/design/sizes';
import { keepsShape, MIN_SIDE, MIN_TEXT_WIDTH } from '@hfos/core/addons/design/things';
import Konva from 'konva';
import QRCode from 'qrcode';
import { clipBlank, clipStillAddress, isClipStill } from './clip-files';

type Shape = Konva.Shape;

/** The drawing engine, handed to the one copy of the drawing code (core's ./nodes.ts). */
const KIT = Konva as unknown as StageKit;

/** How near, in screen pixels, a dragged thing snaps. */
const SNAP_PX = 6;
/** The room kept around the page, in screen pixels. */
export const PAGE_PAD = 48;
/** How far, in screen pixels, a press on empty paper has to be dragged before it's a box to pick with. */
const BAND_AFTER_PX = 4;
/** A closed padlock, drawn 24 across: the mark on a locked thing that's picked. */
const LOCK_MARK =
  'M5 11h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2zM7 11V7a5 5 0 0 1 10 0v4';

// ------------------------------------------------------------------------------------------------ pictures

const loaded = new Map<string, HTMLImageElement>();
const loading = new Map<string, Promise<HTMLImageElement>>();

/**
 * A picture from Storage, asked for once and so that the page it's drawn on can still be saved as a file. A video
 * clip's still is asked for by its file (./clip-files.ts): one that isn't there is plain gray, so a drawing with a
 * clip whose file was deleted still draws.
 */
export function loadPicture(src: string): Promise<HTMLImageElement> {
  const have = loaded.get(src);
  if (have) return Promise.resolve(have);
  let wait = loading.get(src);
  if (!wait) {
    const from = isClipStill(src)
      ? clipStillAddress(src).then((url) => url ?? clipBlank())
      : Promise.resolve(src);
    wait = from
      .then(
        (address) =>
          new Promise<HTMLImageElement>((resolve, reject) => {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => {
              loaded.set(src, img);
              resolve(img);
            };
            img.onerror = () => reject(new Error(`picture ${src} didn’t load`));
            img.src = address;
          }),
      )
      .finally(() => loading.delete(src));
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

// ------------------------------------------------------------------------------------------------ measuring words

let pen: CanvasRenderingContext2D | null | undefined;

/**
 * How wide words come out in a font, by a plain canvas of our own: what a table is laid out with here, the same sums
 * it's drawn by (core's `fontMeasure`). Undefined where there's no canvas, which leaves core's own guess.
 */
export function measureIn(font: string): ChartMeasure | undefined {
  if (pen === undefined)
    pen =
      typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  return pen ? fontMeasure(pen, font) : undefined;
}

/** A table laid out as the page draws it: where its rows and columns are, and how tall its words make it. */
export const tableLaid = (
  table: TableSpec & { readonly font: string },
  width: number,
  height: number,
): TableLaid | null => tableLayout(table, width, height, measureIn(table.font));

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

/**
 * One page of a design drawn off-screen on a canvas of its own, `scale` times its size: what a file of it is made
 * from, for something that draws the page onto another picture (a product, "On a product"). Its pictures are waited
 * for first, as for a file.
 */
export async function drawCanvas(
  doc: DesignDoc,
  page: PageSize,
  srcOf: SrcOf,
  opts: Pick<DrawOptions, 'scale' | 'page'>,
): Promise<HTMLCanvasElement> {
  const which = doc.pages[opts.page ?? 0] ?? doc.pages[0]!;
  const pictures = picturesFrom(srcOf);
  await picturesReady(which, pictures);
  const { stage } = layOutPage<Konva.Stage>(KIT, which, page, pictures, {
    paper: true,
    stage: { container: document.createElement('div') },
  });
  try {
    return stage.toCanvas({ pixelRatio: opts.scale });
  } finally {
    stage.destroy();
  }
}

// ------------------------------------------------------------------------------------------------ playing it

/** A design ready to play: any moment of it drawn on one canvas, from the same drawing a file is made from. */
export interface DrawnFilm {
  readonly film: Film;
  /** The frame every page is shown in, in the canvas's own pixels. */
  readonly width: number;
  readonly height: number;
  /** Draws what shows `t` seconds in, on a canvas `width` by `height`. */
  drawAt(t: number, onto: CanvasRenderingContext2D): void;
  destroy(): void;
}

/** One page of a film, laid out off-screen. */
interface FilmSheet {
  readonly at: FilmPage;
  readonly page: DesignPage;
  readonly laid: LaidOutPage<Konva.Stage>;
  readonly canvas: HTMLCanvasElement;
  /** Its size as it's drawn, and where it sits in the frame, in the canvas's pixels. */
  readonly width: number;
  readonly height: number;
  readonly left: number;
  readonly top: number;
  /** Whether anything on it moves: a page that's still is drawn once. */
  readonly moves: boolean;
  /** Whether it holds a video clip that plays: such a page is drawn again at every moment, whatever else is still. */
  readonly clips: boolean;
  /** Whether its own canvas is its full size just now, and the moment of the page drawn on it. */
  awake: boolean;
  shown: number | null;
}

/**
 * Makes a design ready to play (docs/designstudio.md, "Motion"): from the page named to the last, or that page alone.
 * Every page is laid out once, exactly as a file of it is (`layOutPage`), and a moment is those same shapes put where
 * core's sums say they are then (`posePage`): nothing is laid out again as it plays. `scale` is how many of the
 * canvas's pixels one of the first page's units takes; a video, which must be an exact size, says `size` instead and
 * the first page fills it. Its pictures are waited for first, as for a file.
 *
 * Only the pages showing keep a canvas of their full size: the rest wait at next to nothing, so a design of many big
 * pages plays in the room two of them take.
 */
export async function drawFilm(
  doc: DesignDoc,
  design: PageSize,
  srcOf: SrcOf,
  opts: ({ readonly scale: number } | { readonly size: { width: number; height: number } }) & {
    readonly from?: number;
    readonly only?: boolean;
    /** Each video clip's picture at a moment, from whoever plays the film. Left out, a clip shows its still. */
    readonly clipFrame?: ClipFrameOf;
  },
): Promise<DrawnFilm> {
  const film = filmOf(doc, design, opts);
  const pictures = picturesFrom(srcOf);
  await Promise.all(film.pages.map((p) => picturesReady(doc.pages[p.index]!, pictures)));
  const width =
    'size' in opts ? opts.size.width : Math.max(1, Math.round(film.frame.width * opts.scale));
  const height =
    'size' in opts ? opts.size.height : Math.max(1, Math.round(film.frame.height * opts.scale));
  // The frame is whole pixels, so each way has its own scale, a hair apart at most: the first page fills the frame
  // exactly, with no part-filled row along an edge for the black behind to show through.
  const sx = width / film.frame.width;
  const sy = height / film.frame.height;
  const sheets = film.pages.map((at): FilmSheet => {
    const page = doc.pages[at.index]!;
    // A page of another size sits whole in the middle of the frame.
    const fit = fitIn(at.size, film.frame);
    const laid = layOutPage<Konva.Stage>(KIT, page, design, pictures, {
      stage: { container: document.createElement('div') },
    });
    const layer = laid.stage.getLayers()[0]!;
    // One pixel of its canvas is one of the film's: the stage itself is what's made bigger or smaller, and fitted
    // to whole pixels as the frame is.
    const wide = Math.max(1, Math.round(at.size.width * fit.scale * sx));
    const tall = Math.max(1, Math.round(at.size.height * fit.scale * sy));
    layer.getCanvas().setPixelRatio(1);
    laid.stage.scale({ x: wide / at.size.width, y: tall / at.size.height });
    laid.stage.size({ width: 1, height: 1 });
    return {
      at,
      page,
      laid,
      canvas: layer.getNativeCanvasElement(),
      width: wide,
      height: tall,
      left: Math.round(fit.x * sx),
      top: Math.round(fit.y * sy),
      moves: page.layers.some((l) => !!l.motion),
      clips: !!opts.clipFrame && hasClip(page),
      awake: false,
      shown: null,
    };
  });
  const sheetOf = (at: FilmPage): FilmSheet => sheets[film.pages.indexOf(at)]!;
  /** A page as it is `t` seconds into its own time, on its own canvas. */
  const drawn = (at: FilmPage, t: number): FilmSheet => {
    const s = sheetOf(at);
    if (!s.awake) {
      // Its canvas is its full size again, which draws it as it was laid out.
      s.laid.stage.size({ width: s.width, height: s.height });
      s.awake = true;
      s.shown = null;
    }
    // A clip's picture can be a new one at the same moment (it was still on its way), so it's always asked again.
    if (s.clips || (s.moves && s.shown !== t)) {
      posePage(s.laid, s.page, s.at.size, t, playSeconds(s.at), opts.clipFrame);
      s.shown = t;
    }
    return s;
  };
  let gone = false;
  return {
    film,
    width,
    height,
    drawAt(t, onto) {
      if (gone) return;
      const put = (s: FilmSheet, how: PagePlaced): void => {
        onto.save();
        if (how.clip) {
          onto.beginPath();
          onto.rect(how.clip.x * sx, how.clip.y * sy, how.clip.width * sx, how.clip.height * sy);
          onto.clip();
        }
        onto.globalAlpha = how.alpha;
        onto.translate(how.x * sx, how.y * sy);
        onto.scale(how.scale, how.scale);
        onto.drawImage(s.canvas, s.left, s.top);
        onto.restore();
      };
      const now = filmAt(film, t);
      const showing: FilmSheet[] = [];
      onto.setTransform(1, 0, 0, 1, 0, 0);
      onto.globalAlpha = 1;
      // Black behind: what shows round a page that's another shape than the first.
      onto.fillStyle = '#000000';
      onto.fillRect(0, 0, width, height);
      if (now.turning) {
        const plan = turnPlan(now.turning.turn, now.turning.p, film.frame);
        const from = drawn(now.turning.from, now.turning.fromT);
        const to = drawn(now.page, now.t);
        showing.push(from, to);
        if (plan.top === 'to') {
          put(from, plan.from);
          put(to, plan.to);
        } else {
          put(to, plan.to);
          put(from, plan.from);
        }
      } else {
        const one = drawn(now.page, now.t);
        showing.push(one);
        put(one, { x: 0, y: 0, scale: 1, alpha: 1 });
      }
      for (const s of sheets)
        if (s.awake && !showing.includes(s)) {
          s.laid.stage.size({ width: 1, height: 1 });
          s.awake = false;
        }
    },
    destroy() {
      gone = true;
      for (const s of sheets) s.laid.stage.destroy();
    },
  };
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

/** How much of a tile's width its words may take: the rest is room for an effect that reaches past the letters. */
const SHOT_FILLS = 0.8;

/**
 * Boxes of words drawn small, each as a picture's address: the page's own drawing of them (core's ./nodes.ts), so
 * the tile for an effect or a ready-made look shows what the page will. Each is drawn on one line in the middle of
 * a tile `width` by `height`, as big as it says or as big as fits, on `paper` (left out: nothing behind it), at
 * twice the size for a sharp screen. Their fonts should be here first (./fonts.ts): one that isn't is drawn in a
 * stand-in.
 */
export function wordsShots(
  layers: readonly TextLayer[],
  tile: { readonly width: number; readonly height: number },
  paper?: string,
): string[] {
  const stage = new Konva.Stage({
    container: document.createElement('div'),
    width: tile.width,
    height: tile.height,
  });
  const layer = new Konva.Layer({ listening: false });
  stage.add(layer);
  const none = picturesFrom(() => '');
  try {
    if (paper) layer.add(new Konva.Rect({ width: tile.width, height: tile.height, fill: paper }));
    return layers.map((l) => {
      const node = makeNode(KIT, l) as unknown as Konva.Text;
      node.wrap('none');
      const dress = (size: number, width: number) =>
        dressNode(
          node,
          { ...l, size, x: 0, y: 0, rotation: 0, opacity: 1, width, align: 'center' },
          none,
          () => undefined,
        );
      // Measured in a box far wider than its words, since the engine cuts a line off at its box's edge.
      dress(l.size, 100_000);
      const wide = node.getTextWidth();
      const most = tile.width * SHOT_FILLS;
      dress(wide > most ? Math.max(4, (l.size * most) / wide) : l.size, tile.width);
      node.y((tile.height - node.height()) / 2);
      layer.add(node);
      layer.draw();
      const shot = stage.toDataURL({ pixelRatio: 2 });
      node.destroy();
      return shot;
    });
  } finally {
    stage.destroy();
  }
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
  /** An empty frame was double-clicked, to choose the picture that goes in it. */
  fillFrame(id: string): void;
  /** A table's cell was double-clicked, to type in it; or, while one is typed in, another was clicked. */
  editCell(id: string, row: number, col: number): void;
  /** What a dragged thing is lined up with, for the words under the page ("Centered on the page"). */
  guides(guides: readonly SnapGuide[]): void;
  /** The zoom changed from the page itself (pinch, or Ctrl and the wheel). */
  zoomed(zoom: number, fit: boolean): void;
  /** The page moved or changed size on screen, so anything laid over it has to follow. */
  placed(): void;
  /** A right-click (or a long press) on the page: the menu for what's picked, opened where it was pressed. */
  menu(at: { readonly x: number; readonly y: number }): void;
  /** The lock on what's picked and locked was pressed: unlock it, or every thing of a group locked whole. */
  unlock(ids: readonly string[]): void;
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
  /** The box dragged over empty paper to pick what it touches. */
  private readonly bandBox = new Konva.Rect({ listening: false, visible: false, strokeWidth: 1 });
  /** Where that drag was pressed, on screen; what was picked before it, when Shift adds to it. */
  private band: {
    readonly x: number;
    readonly y: number;
    readonly had: readonly string[];
    began: boolean;
  } | null = null;
  /** The lock shown at the corner of a locked thing that's picked: pressing it unlocks the thing. */
  private readonly lockTag = new Konva.Group({ visible: false, name: 'lock-tag' });
  private readonly nodes = new Map<string, Shape>();
  private layers: readonly DesignLayer[] = [];
  private pickedIds: readonly string[] = [];
  private hiddenId: string | null = null;
  /** The table being typed in: its cells are clicked to type in them, and it stays where it is. */
  private typingId: string | null = null;
  /** A picked thing that was pressed: let go without a drag, it alone (with its group) stays picked. */
  private narrowTo: string | null = null;
  /** What moved or changed size in this one drag, until it's all said together. */
  private pending: Record<string, Record<string, number>> | null = null;
  /** The move of the pointer that several things dragged together were last lined up for. */
  private linedFor: Event | null = null;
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
    /** The measure the size is said in as a thing is resized: the page's own until `showIn` says the other. */
    private unit: DesignUnit = 'px',
  ) {
    // Only the page being worked on marks an empty frame as a place for a picture: a file never does.
    this.pictures = { ...picturesFrom(srcOf), marks: true };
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
    this.bandBox.setAttrs({ stroke: accent, fill: `${accent}1f` });
    this.lockTag.add(
      new Konva.Circle({
        radius: 13,
        fill: '#ffffff',
        stroke: accent,
        strokeWidth: 1.5,
        shadowColor: '#0f172a',
        shadowOpacity: 0.18,
        shadowBlur: 6,
        shadowOffsetY: 1,
      }),
      new Konva.Path({
        data: LOCK_MARK,
        x: -7.2,
        y: -7.8,
        scale: { x: 0.6, y: 0.6 },
        stroke: accent,
        strokeWidth: 2.4,
        lineCap: 'round',
        lineJoin: 'round',
        listening: false,
      }),
    );
    this.lockTag.on('mouseenter', () => (this.stage.container().style.cursor = 'pointer'));
    this.lockTag.on('mouseleave', () => (this.stage.container().style.cursor = ''));
    this.lockTag.on('click tap', (e) => {
      // Only the main button unlocks: a right-click here is the menu's.
      if ((e.evt as MouseEvent).button) return;
      this.stage.container().style.cursor = '';
      if (this.pickedIds.length) this.says.unlock(this.pickedIds);
    });
    this.ui.add(this.lines, this.bandBox, this.frame, this.badge, this.lockTag);
    this.frame.on('transformstart', () => this.measure());
    this.frame.on('transformend', () => this.measured(null));
    this.stage.add(this.main, this.ui);
    this.lines.setAttr('accent', accent);

    this.stage.on('mousedown touchstart', (e) => {
      // The right button is the menu's (see `contextmenu`, below).
      if ((e.evt as MouseEvent).button === 2) return;
      const empty = e.target === this.stage || e.target === this.paper;
      // A locked thing can't be dragged, so a drag that starts on one draws the box too: a locked background
      // never gets in the way of picking what's on it.
      if (!empty && !this.lockedAt(e.target)) return;
      const more = !!(e.evt as MouseEvent).shiftKey;
      // Shift held: someone is adding to what's picked. Nothing is dropped.
      if (empty && !more) {
        this.pickedIds = [];
        this.pick();
        this.says.picked([]);
      }
      const at = this.stage.getPointerPosition();
      if (at) this.bandFrom(at, more ? this.pickedIds : []);
    });
    this.stage.on('contextmenu', (e) => {
      e.evt.preventDefault();
      const id = e.target.name() === 'thing' ? e.target.id() : null;
      // A handle of what's picked, or its lock, is still what's picked.
      const part = e.target.getParent();
      const onPicked = part === this.frame || part === this.lockTag;
      if (id) {
        if (!this.pickedIds.includes(id)) this.press(id, false);
      } else if (!onPicked && this.pickedIds.length) {
        // On empty paper: the page's own menu, with nothing picked.
        this.pickedIds = [];
        this.pick();
        this.says.picked([]);
      }
      this.narrowTo = null;
      this.says.menu({ x: (e.evt as MouseEvent).clientX, y: (e.evt as MouseEvent).clientY });
    });
    this.stage.on('wheel', (e) => this.wheel(e.evt));
    this.watch = new ResizeObserver(() => this.resize());
    this.watch.observe(holder);
    this.place();
  }

  destroy(): void {
    this.gone = true;
    this.bandOver();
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
    if (this.lockTag.visible()) this.tagLock(true);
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
    /** The cell of a table being typed in: its words are left off, since the box to type in shows them. */
    cell: { readonly id: string; readonly row: number; readonly col: number } | null = null,
  ): void {
    if (this.gone) return;
    this.paper.fill(page.background);
    this.layers = page.layers;
    this.typingId = cell?.id ?? null;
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
      if (l.kind === 'table') {
        node.setAttr('typing', cell?.id === l.id ? [cell.row, cell.col] : null);
        this.fitTable(node, l.height);
      }
      node.draggable(!l.locked && !(l.lockX && l.lockY) && l.id !== cell?.id);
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
      // A locked thing is still picked by a click, to see what it is and to unlock it. It just can't be dragged.
      node.listening(true);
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

  /** Says sizes in pixels or in inches from now on, as the person picked (Show sizes in). */
  showIn(unit: DesignUnit): void {
    this.unit = unit;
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
    // A table's words may come out wider or narrower in their own font, and so taller or shorter.
    for (const l of this.layers) {
      if (l.kind !== 'table') continue;
      const node = this.nodes.get(l.id);
      if (node) this.fitTable(node, l.height);
    }
    this.frame.forceUpdate();
    this.stage.batchDraw();
  }

  /**
   * Makes a table's box as tall as it's drawn: at least `least`, and as tall as its words need when that's more
   * (they're never cut off), so its frame and its handles sit round what shows.
   */
  private fitTable(node: Shape, least: number): void {
    const spec = node.getAttr('spec') as (TableSpec & { font: string }) | undefined;
    if (!spec?.cells) return;
    const laid = tableLaid(spec, node.width(), least);
    if (laid) node.height(Math.max(least, laid.ys[laid.ys.length - 1] ?? 0));
  }

  /** The cell of a table that the pointer is over; null off the table. */
  private cellAt(node: Shape): [row: number, col: number] | null {
    const spec = node.getAttr('spec') as (TableSpec & { font: string }) | undefined;
    const at = node.getRelativePointerPosition();
    if (!spec?.cells || !at) return null;
    const laid = tableLaid(spec, node.width(), node.height());
    return laid ? tableCellAt(laid, at.x, at.y) : null;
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
    const thing = this.layers.find((l) => l.id === id);
    const had = this.pickedIds.includes(id);
    this.narrowTo = null;
    if (thing?.locked) {
      // A locked thing is picked alone, and never joins what else is picked: nothing can be done to it with them.
      // A group locked whole is one locked thing: it's picked whole, and unlocked whole.
      const group = this.withItsGroup(id);
      const whole = group.every((g) => this.layers.find((l) => l.id === g)?.locked) ? group : [id];
      if (more || (had && this.pickedIds.length === whole.length)) return;
      this.pickedIds = whole;
      this.pick();
      this.says.picked(this.pickedIds);
      return;
    }
    const mine = this.withItsGroup(id);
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
      // A table grows and shrinks words and all from a corner, like a box of words; its sides only make it wider or
      // taller, unless it's told to keep its shape.
      const table = layer.kind === 'table';
      // A shape, a graphic and a picture in a frame, unless told to keep the shape they have.
      const free = !line && layer.kind !== 'text' && !table && !keepsShape(layer);
      this.frame.setAttrs({
        resizeEnabled: !layer.locked,
        rotateEnabled: !layer.locked && !layer.lockTurn,
        keepRatio: !free,
        ignoreStroke: !line,
        enabledAnchors: line
          ? sides
          : layer.kind === 'text'
            ? [...corners, ...sides]
            : free || (table && !keepsShape(layer))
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
    this.tagLock(layers.length > 0 && layers.every((l) => l.locked));
    this.ui.batchDraw();
  }

  /**
   * Shows the lock at the top right corner of what's picked when it's locked (one thing, or a group locked whole),
   * kept on screen; hides it otherwise.
   */
  private tagLock(show: boolean): void {
    if (!show || !this.frame.nodes().length) {
      this.lockTag.visible(false);
      return;
    }
    const around = this.frame.getClientRect();
    const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
    this.lockTag.position({
      x: clamp(around.x + around.width, 18, this.stage.width() - 18),
      y: clamp(around.y, 18, this.stage.height() - 18),
    });
    this.lockTag.visible(true);
    this.lockTag.moveToTop();
  }

  /** The id of the locked thing an event landed on; null for anything else. */
  private lockedAt(target: unknown): string | null {
    const node = target as Shape;
    if (typeof node?.name !== 'function' || node.name() !== 'thing') return null;
    const id = node.id();
    return this.layers.find((l) => l.id === id)?.locked ? id : null;
  }

  private listen(node: Shape): void {
    const id = node.id();
    node.on('mousedown touchstart', (e) => {
      // The right button opens the menu, which picks what it was pressed on itself.
      if ((e.evt as MouseEvent).button === 2) return;
      // A table being typed in: a press on another of its cells types there. The box being typed in keeps the keys.
      if (this.typingId === id) {
        const cell = this.cellAt(node);
        if (cell) {
          e.evt.preventDefault();
          this.says.editCell(id, cell[0], cell[1]);
        }
        return;
      }
      this.press(id, !!(e.evt as MouseEvent).shiftKey);
    });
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
      else if (layer.kind === 'table') {
        const cell = this.cellAt(node);
        if (cell) this.says.editCell(id, cell[0], cell[1]);
      } else if (isEmptyFrame(layer)) this.says.fillFrame(id);
      else if (layer.kind === 'image') this.says.cropPicture(id);
    });
    node.on('dragstart', () => {
      this.narrowTo = null;
    });
    node.on('dragmove', (e) => {
      const together = this.frame.nodes() as Shape[];
      if (together.length > 1) this.snapTogether(together, e.evt);
      else this.snap(node);
    });
    node.on('dragend', () => {
      this.linedFor = null;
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
      // A box of words' width is its frame's on the page: bent words' own width is the room on their arc.
      const wide = wordsWide(text);
      if (side) setWordsWide(text, Math.max(MIN_TEXT_WIDTH, wide * sx));
      else {
        const size = Math.min(2000, Math.max(4, text.fontSize() * sx));
        const by = size / text.fontSize();
        text.letterSpacing(text.letterSpacing() * by);
        text.fontSize(size);
        setWordsWide(text, Math.max(MIN_TEXT_WIDTH, wide * by));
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
      const spec = node.getAttr('spec') as (TableSpec & { font: string }) | undefined;
      if (spec?.cells) {
        // A table: a corner makes it bigger or smaller words and all; a side only makes it wider or taller, and
        // then it's as tall as its words need at its new width, or as tall as it's been made when that's more.
        const anchor = this.frame.getActiveAnchor() ?? '';
        const side = anchor.startsWith('middle') || anchor.endsWith('center');
        const width = Math.max(MIN_SIDE, node.width() * sx);
        const size = side ? spec.size : Math.min(2000, Math.max(4, spec.size * sx));
        if (!side) node.setAttr('spec', { ...spec, size });
        const was = this.layers.find((l) => l.id === node.id());
        const kept = was?.kind === 'table' ? was.height : node.height();
        const least = !side
          ? (node.height() * size) / spec.size
          : anchor.startsWith('middle')
            ? kept
            : node.height() * sy;
        node.width(width);
        this.fitTable(node, Math.max(MIN_SIDE, least));
      } else {
        node.width(Math.max(MIN_SIDE, node.width() * sx));
        node.height(Math.max(MIN_SIDE, node.height() * sy));
      }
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
      return { ...at, width: tidy(wordsWide(text)), size: tidy(text.fontSize()) };
    }
    if (kind === 'Line') return { ...at, width: tidy((node as Konva.Line).points()[2] ?? 0) };
    if (kind === 'Ellipse') {
      const oval = node as Konva.Ellipse;
      return { ...at, width: tidy(oval.radiusX() * 2), height: tidy(oval.radiusY() * 2) };
    }
    const spec = node.getAttr('spec') as (TableSpec & { font: string }) | undefined;
    return {
      ...at,
      width: tidy(node.width()),
      height: tidy(node.height()),
      // A table's words are a size of their own, which a corner changes.
      ...(spec?.cells ? { size: tidy(spec.size) } : {}),
    };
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
      // Several turn as one: their angle is the bottom one's, as the panel says it.
      return this.measured(`${Math.round(tidyTurn(first.rotation()))}°`);
    }
    if (nodes.length > 1) {
      const box = this.boxOfAll(nodes.map((n) => n.id()));
      return this.measured(box ? sizeShown(box.width, box.height, this.unit) : null);
    }
    const kind = first.getClassName();
    const now = this.shapeOf(first);
    // A line has only a length; a box of words is as tall as its words came out.
    const tall = kind === 'Line' ? null : kind === 'Text' ? wordsTallOf(first) : (now.height ?? 0);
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

  // ---------------------------------------------------------------- a box dragged to pick several

  /**
   * A press on empty paper (or on a locked thing, which can't be dragged): dragged from here it draws a box, and
   * whatever the box touches is picked, with its group, as the box grows. `had` is what stays picked whatever the
   * box touches: what was picked already, when Shift is held. The drag is followed on the window, so it carries on
   * past the page's edge.
   */
  private bandFrom(at: { x: number; y: number }, had: readonly string[]): void {
    this.bandOver();
    this.band = { x: at.x, y: at.y, had, began: false };
    window.addEventListener('mousemove', this.bandMoved);
    window.addEventListener('touchmove', this.bandMoved);
    window.addEventListener('mouseup', this.bandOver);
    window.addEventListener('touchend', this.bandOver);
    window.addEventListener('touchcancel', this.bandOver);
  }

  private readonly bandMoved = (e: MouseEvent | TouchEvent): void => {
    const band = this.band;
    if (!band || this.gone) return;
    const point = 'touches' in e ? e.touches[0] : e;
    if (!point) return;
    const edge = this.holder.getBoundingClientRect();
    const x = point.clientX - edge.left;
    const y = point.clientY - edge.top;
    // A click that wobbles a little isn't a box.
    if (!band.began && Math.hypot(x - band.x, y - band.y) < BAND_AFTER_PX) return;
    band.began = true;
    const box = {
      x: Math.min(x, band.x),
      y: Math.min(y, band.y),
      width: Math.abs(x - band.x),
      height: Math.abs(y - band.y),
    };
    this.bandBox.setAttrs({ ...box, visible: true });
    const ids = this.touchedBy(
      {
        x: (box.x - this.panX) / this.zoom,
        y: (box.y - this.panY) / this.zoom,
        width: box.width / this.zoom,
        height: box.height / this.zoom,
      },
      band.had,
    );
    if (ids.length !== this.pickedIds.length || ids.some((id, i) => id !== this.pickedIds[i])) {
      this.pickedIds = ids;
      this.pick();
      this.says.picked(ids);
    }
    this.ui.batchDraw();
  };

  private readonly bandOver = (): void => {
    window.removeEventListener('mousemove', this.bandMoved);
    window.removeEventListener('touchmove', this.bandMoved);
    window.removeEventListener('mouseup', this.bandOver);
    window.removeEventListener('touchend', this.bandOver);
    window.removeEventListener('touchcancel', this.bandOver);
    this.band = null;
    if (this.bandBox.visible()) {
      this.bandBox.visible(false);
      if (!this.gone) this.ui.batchDraw();
    }
  };

  /**
   * Everything a box on the page touches, bottom to top, each with its group, along with `had`. A locked thing is
   * left out, as it is from everything picked together.
   */
  private touchedBy(box: Box, had: readonly string[]): string[] {
    const touched = new Set<string>(had);
    for (const l of this.layers) {
      if (l.locked || l.id === this.hiddenId) continue;
      const node = this.nodes.get(l.id);
      if (!node) continue;
      if (boxesTouch(nodeBox(node), box)) for (const id of this.withItsGroup(l.id)) touched.add(id);
    }
    return this.layers.filter((l) => touched.has(l.id)).map((l) => l.id);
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

  /**
   * Several things dragged together (a group, or whatever is picked) snap as the one box they fill, and all move
   * by the same nudge, so they keep their places among themselves.
   */
  private snapTogether(nodes: readonly Shape[], evt: Event): void {
    // Each of them says it moved, for every move of the pointer: the first to say so settles it for them all.
    if (this.linedFor === evt) return;
    // Until the engine has started every one of them off, a nudge would be kept as that one's place among them.
    if (nodes.some((n) => !n.isDragging())) return;
    this.linedFor = evt;
    const ids = new Set(nodes.map((n) => n.id()));
    const box = this.boxOfAll([...ids]);
    if (!box) return;
    const others = [...this.nodes.entries()]
      .filter(([id, n]) => !ids.has(id) && n.visible())
      .map(([, n]) => nodeBox(n));
    const got = snapTo(box, others, this.page, SNAP_PX / this.zoom);
    // One of them held one way stays where it is that way, so the lot doesn't snap that way either.
    const held = this.layers.filter((l) => ids.has(l.id));
    const lockX = held.some((l) => l.lockX);
    const lockY = held.some((l) => l.lockY);
    const dx = lockX ? 0 : got.dx;
    const dy = lockY ? 0 : got.dy;
    if (dx || dy) for (const n of nodes) n.position({ x: n.x() + dx, y: n.y() + dy });
    this.showGuides(got.guides.filter((g) => (g.axis === 'x' ? !lockX : !lockY)));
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

  /** Where the page's own corner is on screen, inside its holder, and the zoom: for what's laid over all of it. */
  pageOnScreen(): { left: number; top: number; zoom: number } {
    return { left: this.panX, top: this.panY, zoom: this.zoom };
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

  /** How tall a thing came out, in the page's units: a box of words as tall as its words, or its arc. */
  heightOf(id: string): number {
    const node = this.nodes.get(id);
    if (!node) return 0;
    return node.getClassName() === 'Text' ? wordsTallOf(node) : node.height();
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
