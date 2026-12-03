/**
 * Drawing a design in the worker (docs/designstudio.md, "Files the worker draws"): the pages of a design as pictures,
 * or as one PDF, for wherever no browser is drawing — a design put on a customer, and later the Assistant and the
 * phone.
 *
 * It's the same drawing code the editor uses (`@hfos/core/addons/design/nodes`), handed the same engine, Konva, on
 * the worker's own canvas (@napi-rs/canvas) instead of the browser's. So a file drawn here is laid out the way the
 * screen shows it. What differs is only where things come from: fonts from Google as files (the browser gets them as
 * a stylesheet), pictures read from Storage with the worker's own key, after checking each is the business's, and a
 * free stock photo from the photo library's own address, where the screen shows it from too.
 */
import type * as CanvasLib from '@napi-rs/canvas';
import QRCode from 'qrcode';
import { fontsIn, type DesignDoc, type DesignPicture } from '@hfos/core/addons/design/doc';
import type { PageSize } from '@hfos/core/addons/design/layout';
import {
  drawMockup,
  MOCKUP_TALL,
  MOCKUP_WIDE,
  type MockupAsk,
  type MockupPen,
} from '@hfos/core/addons/design/mockups';
import {
  layOutPage,
  picturesReady,
  type DrawnStage,
  type PictureSource,
  type StageKit,
} from '@hfos/core/addons/design/nodes';
import { designPdf, type PdfWriter } from '@hfos/core/addons/design/pdf';
import {
  STOCK_PHOTO_URL,
  STOCK_PHOTO_WIDEST,
  stockPhotoSrc,
} from '@hfos/core/addons/design/photos';
import { workerSizeOf, type DesignMeasure } from '@hfos/core/addons/design/sizes';
import { LOOK_BUCKET, PICTURE_BUCKET } from '@hfos/core';
import { assertInWorkspace } from '../../handlers/file-removed';
import type { ObjectStore } from '../../storage';

type Canvas = typeof CanvasLib;
type DrawnCanvas = CanvasLib.Canvas;
type Stage = DrawnStage & { toCanvas(opts: { pixelRatio: number }): DrawnCanvas };

interface Engine {
  readonly canvas: Canvas;
  readonly kit: StageKit;
}
let engine: Promise<Engine> | null = null;

/** The drawing engine on the worker's own canvas, set up once: what `konva/skia-backend` does for its canvas. */
function loadEngine(): Promise<Engine> {
  engine ??= (async () => {
    const canvas = await import('@napi-rs/canvas');
    const g = globalThis as Record<string, unknown>;
    g['DOMMatrix'] ??= canvas.DOMMatrix;
    g['Path2D'] ??= canvas.Path2D;
    const { Konva } = await import('konva/lib/_CoreInternals.js');
    // Each shape adds itself to the engine as it loads. Only the ones a design is made of.
    await Promise.all([
      import('konva/lib/shapes/Text.js'),
      import('konva/lib/shapes/Image.js'),
      import('konva/lib/shapes/Rect.js'),
      import('konva/lib/shapes/Ellipse.js'),
      import('konva/lib/shapes/Line.js'),
    ]);
    const util = Konva.Util as unknown as Record<string, unknown>;
    util['createCanvasElement'] = () => {
      const node = canvas.createCanvas(300, 300) as unknown as Record<string, unknown>;
      node['style'] ??= {};
      return node;
    };
    util['createImageElement'] = () => new canvas.Image();
    return { canvas, kit: Konva as unknown as StageKit };
  })();
  return engine;
}

// ------------------------------------------------------------------------------------------------ fonts

export interface FontFace {
  readonly font: string;
  readonly weight: number;
  readonly italic: boolean;
}
/** One face of a font as a file (TrueType or OpenType); null when there's no such face. */
export type FontSource = (face: FontFace) => Promise<Buffer | null>;

const FONT_WAIT_MS = 15_000;

/** Google's own file for one face of one of its fonts. null when Google has no such face (no italic, say). */
export const googleFont: FontSource = async (face) => {
  const family = encodeURIComponent(face.font.trim()).replace(/%20/g, '+');
  const css = await fetch(
    `https://fonts.googleapis.com/css2?family=${family}:ital,wght@${face.italic ? 1 : 0},${face.weight}`,
    // Named plainly, Google answers with TrueType files, which the canvas reads.
    { headers: { 'user-agent': 'HandsFreeOS' }, signal: AbortSignal.timeout(FONT_WAIT_MS) },
  );
  if (css.status === 400 || css.status === 404) return null;
  if (!css.ok) throw new Error(`Google Fonts answered ${css.status} for ${face.font}`);
  const url = /url\((https:\/\/fonts\.gstatic\.com\/[^)\s]+)\)/.exec(await css.text())?.[1];
  if (!url) return null;
  const file = await fetch(url, { signal: AbortSignal.timeout(FONT_WAIT_MS) });
  if (!file.ok) throw new Error(`Google Fonts answered ${file.status} for ${face.font}’s file`);
  return Buffer.from(await file.arrayBuffer());
};

/** Faces already on the canvas, or on their way: each is fetched once for as long as the worker runs. */
const faces = new Map<string, Promise<void>>();

/**
 * Puts every font a drawing uses on the canvas before anything is measured in it. A face Google doesn't have falls
 * back to the font's upright one, then its regular weight: the words still come out in the right font.
 */
async function fontsReady(canvas: Canvas, doc: DesignDoc, source: FontSource): Promise<void> {
  const one = (face: FontFace): Promise<void> => {
    const key = `${face.font}|${face.weight}|${face.italic}`;
    let wait = faces.get(key);
    if (!wait) {
      wait = (async () => {
        const file =
          (await source(face)) ??
          (face.italic ? await source({ ...face, italic: false }) : null) ??
          (face.weight !== 400
            ? await source({ font: face.font, weight: 400, italic: false })
            : null);
        if (file) canvas.GlobalFonts.register(file, face.font);
      })();
      faces.set(key, wait);
      // One that failed (the network, say) is asked for again next time.
      wait.catch(() => faces.delete(key));
    }
    return wait;
  };
  await Promise.all(fontsIn(doc).map(one));
}

// ------------------------------------------------------------------------------------------------ pictures

/** A free stock photo's bytes, from the photo library's own address. */
export type PhotoSource = (url: string) => Promise<Buffer>;

const PHOTO_WAIT_MS = 30_000;
/** The most a stock photo may weigh as it comes: one sized for a page is a megabyte or two. */
const PHOTO_MOST_BYTES = 30_000_000;

/** The photo library's own copy, sized on the way. Only its own address is ever asked. */
export const libraryPhoto: PhotoSource = async (url) => {
  if (!STOCK_PHOTO_URL.test(url)) throw new Error('That isn’t a photo at the photo library.');
  const got = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(PHOTO_WAIT_MS) });
  if (!got.ok) throw new Error(`The photo library answered ${got.status} for a photo`);
  const bytes = Buffer.from(await got.arrayBuffer());
  if (bytes.length > PHOTO_MOST_BYTES)
    throw new Error('A photo from the photo library was too big');
  return bytes;
};

/** A QR code's squares, as the web and the phone make them; null when the link can't be made into one. */
export function qrSquaresOf(link: string): { size: number; data: Uint8Array } | null {
  try {
    const { size, data } = QRCode.create(link, { errorCorrectionLevel: 'M' }).modules;
    return { size, data };
  } catch {
    return null;
  }
}

/** A stock photo is known by its address at the library, marked so it's never read as a place in Storage. */
const STOCK = 'stock:';
/** A video clip's still is known by its file's id: where that's kept is looked up by whoever read the design. */
const STILL = 'clip-still:';

/** Where the stills of a design's video clips are kept, by the still's file id (docs/designstudio.md, "Video clips"). */
export type ClipStills = ReadonlyMap<
  string,
  { readonly bucket: string; readonly objectPath: string }
>;

/**
 * A design's pictures as the drawing code asks for them: each read from Storage, once, and only the business's own;
 * a free stock photo from the library; a video clip's still, which is what a file shows of a clip; and a QR code's
 * squares. A clip whose still isn't there (its file was deleted) is plain gray, so the rest is still drawn.
 */
function picturesFrom(
  canvas: Canvas,
  store: Pick<ObjectStore, 'download'>,
  workspaceId: string,
  photos: PhotoSource,
  clipStills: ClipStills,
): PictureSource {
  const have = new Map<string, unknown>();
  const srcOf = (p: DesignPicture): string =>
    p.from === 'stock'
      ? `${STOCK}${stockPhotoSrc(p.url, STOCK_PHOTO_WIDEST)}`
      : p.from === 'clip'
        ? `${STILL}${p.poster}`
        : `${p.from === 'logo' ? LOOK_BUCKET : PICTURE_BUCKET}/${p.path}`;
  return {
    srcOf,
    have: (src) => have.get(src),
    async load(src) {
      const had = have.get(src);
      if (had) return had;
      let bytes: Buffer;
      if (src.startsWith(STOCK)) bytes = await photos(src.slice(STOCK.length));
      else if (src.startsWith(STILL)) {
        const kept = clipStills.get(src.slice(STILL.length));
        if (!kept) {
          const blank = canvas.createCanvas(16, 9);
          const pen = blank.getContext('2d');
          pen.fillStyle = '#cfd3d9';
          pen.fillRect(0, 0, blank.width, blank.height);
          have.set(src, blank);
          return blank;
        }
        assertInWorkspace(kept.objectPath, workspaceId);
        bytes = await store.download(kept.bucket, kept.objectPath);
      } else {
        const cut = src.indexOf('/');
        const path = src.slice(cut + 1);
        assertInWorkspace(path, workspaceId);
        bytes = await store.download(src.slice(0, cut), path);
      }
      const image = await canvas.loadImage(bytes);
      have.set(src, image);
      return image;
    },
    qr: qrSquaresOf,
  };
}

// ------------------------------------------------------------------------------------------------ drawing

export interface DrawDeps {
  readonly store: Pick<ObjectStore, 'download'>;
  readonly workspaceId: string;
  /** Where fonts come from. Left out: Google. */
  readonly fonts?: FontSource;
  /** Where free stock photos come from. Left out: the photo library. */
  readonly photos?: PhotoSource;
  /** Where the stills of the design's video clips are kept. Left out: it has none, and a clip is drawn plain gray. */
  readonly clipStills?: ClipStills;
}

export interface DrawnPage {
  readonly bytes: Buffer;
  readonly width: number;
  readonly height: number;
}

/**
 * Draws pages of a design at `scale` times their size, each as a PNG or a JPG. Fonts and pictures are had first; one
 * that can't be had fails the lot, so a file is never missing something without saying. `page` is the design's page:
 * a page that says a size of its own is drawn at that size. `scale` is one number for every page drawn, or what to
 * draw each at, by where it is among the design's pages (counted from 0).
 */
export async function drawPages(
  input: {
    readonly doc: DesignDoc;
    readonly page: PageSize;
    readonly scale: number | ((index: number) => number);
    readonly type: 'image/png' | 'image/jpeg';
    /** JPG only, 0 to 1. */
    readonly quality?: number;
    /** Which pages, counted from 0. Left out: all of them. */
    readonly pages?: readonly number[];
    /** A see-through PNG: the page's own color is left out. */
    readonly clear?: boolean;
  },
  deps: DrawDeps,
): Promise<DrawnPage[]> {
  const { canvas, kit } = await loadEngine();
  await fontsReady(canvas, input.doc, deps.fonts ?? googleFont);
  const pictures = picturesFrom(
    canvas,
    deps.store,
    deps.workspaceId,
    deps.photos ?? libraryPhoto,
    deps.clipStills ?? new Map(),
  );
  const out: DrawnPage[] = [];
  for (const i of input.pages ?? input.doc.pages.map((_, n) => n)) {
    const page = input.doc.pages[i];
    if (!page) continue;
    await picturesReady(page, pictures);
    const { stage } = layOutPage<Stage>(kit, page, input.page, pictures, {
      paper: !(input.clear && input.type === 'image/png'),
    });
    try {
      const drawn = stage.toCanvas({
        pixelRatio: typeof input.scale === 'function' ? input.scale(i) : input.scale,
      });
      const bytes =
        input.type === 'image/png'
          ? await drawn.encode('png')
          : await drawn.encode('jpeg', Math.round((input.quality ?? 0.92) * 100));
      out.push({ bytes, width: drawn.width, height: drawn.height });
    } finally {
      stage.destroy();
    }
  }
  return out;
}

/**
 * One page of a design shown on a product (docs/designstudio.md, "On a product"), as a PNG: the page drawn as a file
 * of it is, `pageScale` times its size, then put on the product by core's own drawing of it, which the editor's
 * window draws from too. The picture is `scale` times the scene.
 */
export async function drawOnProduct(
  input: {
    readonly doc: DesignDoc;
    readonly page: PageSize;
    /** Which page, counted from 0. */
    readonly pageNo: number;
    readonly pageScale: number;
    readonly mockup: MockupAsk;
    readonly scale: number;
  },
  deps: DrawDeps,
): Promise<Buffer> {
  const [drawn] = await drawPages(
    {
      doc: input.doc,
      page: input.page,
      scale: input.pageScale,
      type: 'image/png',
      pages: [input.pageNo],
    },
    deps,
  );
  if (!drawn) throw new Error('that page isn’t in the design');
  const { canvas } = await loadEngine();
  const picture = await canvas.loadImage(drawn.bytes);
  const scene = canvas.createCanvas(
    Math.round(MOCKUP_WIDE * input.scale),
    Math.round(MOCKUP_TALL * input.scale),
  );
  const pen = scene.getContext('2d');
  pen.imageSmoothingQuality = 'high';
  drawMockup(pen as unknown as MockupPen, input.mockup, input.scale, {
    source: picture,
    width: drawn.width,
    height: drawn.height,
  });
  return scene.encode('png');
}

/**
 * A design as one PDF, a page of the file for each of its pages, at its real size: each page its own, where the
 * design's pages aren't all one size. `size` is the design's, and `page` the page it makes.
 */
export async function drawPdf(
  input: {
    readonly name: string;
    readonly doc: DesignDoc;
    readonly size: DesignMeasure;
    readonly page: PageSize;
  },
  deps: DrawDeps,
): Promise<Buffer> {
  const sizeOn = (index: number): DesignMeasure => input.doc.pages[index]?.size ?? input.size;
  const pages = await drawPages(
    {
      doc: input.doc,
      page: input.page,
      scale: (index) => workerSizeOf(sizeOn(index)).scale,
      type: 'image/jpeg',
      quality: 0.92,
    },
    deps,
  );
  const writer = (await import('pdf-lib')) as unknown as PdfWriter;
  const pdf = await designPdf(writer, {
    name: input.name,
    size: input.size,
    pages: pages.map((p, index) => ({
      bytes: p.bytes,
      type: 'image/jpeg' as const,
      size: sizeOn(index),
    })),
  });
  return Buffer.from(pdf);
}
