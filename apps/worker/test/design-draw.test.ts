/**
 * Drawing a design in the worker (apps/worker/src/addons/design/draw.ts): the same drawing code as the editor, on the
 * worker's own canvas. Each page comes out as a picture of the right size, in its own colors, with its words drawn; a
 * see-through PNG leaves the page's color out; a PDF has a page for each page, at its real size, and says where a
 * print shop cuts; and a picture that isn't the business's own is never read. So are an icon, a QR code a phone can
 * read, a cropped picture, one cut to a circle, words with an effect, curved and wavy words, a graphic in its colors,
 * a frame (empty, and with a picture that's never stretched), a photo grid, a chart with its bars and its words, a
 * table with its rows and its words, and a free photo from the photo library's own address and nowhere else. And a
 * page shown on a product: on every one of them, where core says it goes, in the color asked for. And a shape and
 * words in 3D: sides where the depth runs, the face in its own color over them, and a shadow under it. No database,
 * and no network: fonts come from the files the worker ships.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { PDFDocument } from 'pdf-lib';
import sharp from 'sharp';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CHART_KINDS, type ChartKind } from '@hfos/core/addons/design/charts';
import {
  blankDoc,
  TEXT_EFFECTS,
  type ChartLayer,
  type DesignDoc,
  type DesignPicture,
  type GraphicLayer,
  type ImageLayer,
  type ShapeLayer,
  type TableLayer,
  type TextEffect,
  type TextLayer,
} from '@hfos/core/addons/design/doc';
import { bendOf, bentTall, curvedTo, wavyTo } from '@hfos/core/addons/design/curve';
import { TABLE_LOOK_KEYS, type TableLookKey } from '@hfos/core/addons/design/drawn-tables';
import {
  FRAME_STARTERS,
  frameCropped,
  frameFilled,
  newFrame,
  newPhotoGrid,
} from '@hfos/core/addons/design/frames';
import { DESIGN_GRAPHICS } from '@hfos/core/addons/design/graphics';
import {
  MOCKUP_KEYS,
  MOCKUP_TALL,
  MOCKUP_WIDE,
  mockupPictureSide,
  mockupPlace,
  type MockupAsk,
} from '@hfos/core/addons/design/mockups';
import { designPdf, type PdfWriter } from '@hfos/core/addons/design/pdf';
import { STOCK_PHOTO_WIDEST, stockPhotoSrc } from '@hfos/core/addons/design/photos';
import { DRAWN_SHAPE_KEYS } from '@hfos/core/addons/design/shapes';
import { downloadSizeOf, pageSizeOf, workerSizeOf } from '@hfos/core/addons/design/sizes';
import { STARTERS, starterDoc, starterSize } from '@hfos/core/addons/design/starters/index';
import {
  cropped,
  newChart,
  newEffect,
  newGraphic,
  newIcon,
  newImage,
  newPage,
  newQr,
  newShape,
  newTable,
  newText,
  newThreeD,
  withBackground,
  withLayer,
  withPage,
} from '@hfos/core/addons/design/things';
import { threeDSide } from '@hfos/core/addons/design/threed';
import {
  drawOnProduct,
  drawPages,
  drawPdf,
  libraryPhoto,
  qrSquaresOf,
  type DrawDeps,
  type FontSource,
} from '../src/addons/design/draw';

const WS = '11111111-1111-4111-8111-111111111111';
const req = createRequire(import.meta.url);

/** Poppins from the files the worker ships, whichever font is asked for: enough to draw words with. */
const shipped: FontSource = async (face) => {
  const weight = [400, 600, 700].includes(face.weight) ? face.weight : 400;
  return readFileSync(
    req.resolve(`@fontsource/poppins/files/poppins-latin-${weight}-normal.woff2`),
  );
};

const deps = (download?: DrawDeps['store']['download'], photos?: DrawDeps['photos']): DrawDeps => ({
  workspaceId: WS,
  fonts: shipped,
  store: {
    download:
      download ??
      (async () => {
        throw new Error('no picture was expected');
      }),
  },
  photos:
    photos ??
    (async () => {
      throw new Error('no free photo was expected');
    }),
});

const CARD = { unit: 'in', width: 3.5, height: 2 } as const;
const POST = { unit: 'px', width: 1080, height: 1080 } as const;

/** A pixel of a picture, as [red, green, blue, alpha]. */
async function pixel(bytes: Buffer, x: number, y: number): Promise<number[]> {
  const { data, info } = await sharp(bytes)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const at = (y * info.width + x) * 4;
  return [...data.subarray(at, at + 4)];
}

/** How many pixels of a part of a picture are one color, near enough. */
async function count(
  bytes: Buffer,
  part: { left: number; top: number; width: number; height: number },
  [r, g, b]: readonly [number, number, number],
  within = 6,
): Promise<number> {
  const { data, info } = await sharp(bytes)
    .extract(part)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  let n = 0;
  for (let i = 0; i < data.length; i += info.channels)
    if (
      Math.abs(data[i]! - r) <= within &&
      Math.abs(data[i + 1]! - g) <= within &&
      Math.abs(data[i + 2]! - b) <= within
    )
      n += 1;
  return n;
}

/** A square post: an orange page, a blue box in its middle, and a heading. */
function post(): DesignDoc {
  const page = pageSizeOf(POST);
  let doc = withBackground(blankDoc(), '#e2572b');
  doc = withLayer(doc, {
    ...newShape(page, 'rect', '#1c7ed6'),
    x: 340,
    y: 340,
    width: 400,
    height: 400,
  });
  doc = withLayer(doc, {
    ...newText(page, 'heading', { text: 'Spring special', font: 'Poppins', color: '#ffffff' }),
    y: 80,
  });
  return doc;
}

describe('drawing a page', () => {
  it('draws a post at its own pixels, in its own colors', async () => {
    const [drawn] = await drawPages(
      { doc: post(), page: pageSizeOf(POST), scale: 1, type: 'image/png' },
      deps(),
    );
    expect(drawn).toMatchObject({ width: 1080, height: 1080 });
    const meta = await sharp(drawn!.bytes).metadata();
    expect(meta).toMatchObject({ format: 'png', width: 1080, height: 1080 });
    // The paper, then the box on it.
    expect(await pixel(drawn!.bytes, 10, 1000)).toEqual([226, 87, 43, 255]);
    expect(await pixel(drawn!.bytes, 540, 540)).toEqual([28, 126, 214, 255]);
  });

  it('draws a drawn shape by its outline: a triangle leaves its top corners to the page', async () => {
    const page = pageSizeOf(POST);
    const doc = withLayer(withBackground(blankDoc(), '#ffffff'), {
      ...newShape(page, 'triangle', '#1c7ed6'),
      x: 340,
      y: 340,
      width: 400,
      height: 400,
    });
    const [drawn] = await drawPages({ doc, page, scale: 1, type: 'image/png' }, deps());
    // Blue down its middle, from just under its point to its foot.
    expect(await pixel(drawn!.bytes, 540, 380)).toEqual([28, 126, 214, 255]);
    expect(await pixel(drawn!.bytes, 540, 730)).toEqual([28, 126, 214, 255]);
    expect(await pixel(drawn!.bytes, 360, 730)).toEqual([28, 126, 214, 255]);
    // And the page where a box would have had its top corners.
    expect(await pixel(drawn!.bytes, 350, 350)).toEqual([255, 255, 255, 255]);
    expect(await pixel(drawn!.bytes, 730, 350)).toEqual([255, 255, 255, 255]);
  });

  it('draws every drawn shape inside its box, filling a good part of it and never all of it', async () => {
    const page = pageSizeOf(POST);
    let doc = withBackground(blankDoc(), '#ffffff');
    DRAWN_SHAPE_KEYS.forEach((key, i) => {
      doc = withLayer(doc, {
        ...newShape(page, key, '#1c7ed6'),
        x: 40 + (i % 4) * 260,
        y: 40 + Math.floor(i / 4) * 260,
        width: 200,
        height: 200,
      });
    });
    const [drawn] = await drawPages({ doc, page, scale: 1, type: 'image/png' }, deps());
    for (const [i, key] of DRAWN_SHAPE_KEYS.entries()) {
      const left = 40 + (i % 4) * 260;
      const top = 40 + Math.floor(i / 4) * 260;
      const blue = await count(
        drawn!.bytes,
        { left, top, width: 200, height: 200 },
        [28, 126, 214],
      );
      expect(blue, key).toBeGreaterThan(200 * 200 * 0.25);
      expect(blue, key).toBeLessThan(200 * 200 * 0.9);
      // Nothing of it spills past its box.
      const around = await count(
        drawn!.bytes,
        { left: left - 20, top: top - 20, width: 240, height: 240 },
        [28, 126, 214],
      );
      expect(around - blue, key).toBeLessThan(40);
    }
  });

  it('draws its words: white letters where the heading is', async () => {
    const [drawn] = await drawPages(
      { doc: post(), page: pageSizeOf(POST), scale: 1, type: 'image/png' },
      deps(),
    );
    const { data, info } = await sharp(drawn!.bytes)
      .extract({ left: 108, top: 80, width: 864, height: 110 })
      .raw()
      .toBuffer({ resolveWithObject: true });
    let white = 0;
    for (let i = 0; i < data.length; i += info.channels)
      if (data[i]! > 240 && data[i + 1]! > 240 && data[i + 2]! > 240) white += 1;
    // A line of bold letters covers a good part of its band, and nowhere near all of it.
    expect(white).toBeGreaterThan(2000);
    expect(white).toBeLessThan((data.length / info.channels) * 0.6);
  });

  it('leaves the page’s own color out of a see-through PNG', async () => {
    const [drawn] = await drawPages(
      { doc: post(), page: pageSizeOf(POST), scale: 0.5, type: 'image/png', clear: true },
      deps(),
    );
    expect(drawn).toMatchObject({ width: 540, height: 540 });
    expect((await pixel(drawn!.bytes, 5, 500))[3]).toBe(0);
    expect(await pixel(drawn!.bytes, 270, 270)).toEqual([28, 126, 214, 255]);
  });

  it('draws each page of a design with more than one, and only the pages asked for', async () => {
    let doc = post();
    doc = withPage(doc, { ...newPage(), background: '#2f9e44' });
    const page = pageSizeOf(POST);
    const both = await drawPages({ doc, page, scale: 0.25, type: 'image/jpeg' }, deps());
    expect(both).toHaveLength(2);
    expect((await sharp(both[1]!.bytes).metadata()).format).toBe('jpeg');
    const [r, g, b] = await pixel(both[1]!.bytes, 100, 100);
    expect(Math.abs(r! - 47) + Math.abs(g! - 158) + Math.abs(b! - 68)).toBeLessThan(12);
    const second = await drawPages(
      { doc, page, scale: 0.25, type: 'image/png', pages: [1] },
      deps(),
    );
    expect(second).toHaveLength(1);
    expect(await pixel(second[0]!.bytes, 100, 100)).toEqual([47, 158, 68, 255]);
  });

  it('draws every ready-made template', async () => {
    const fill = {
      kit: { color: '#e2572b', font: 'Poppins', logo: null },
      business: {
        name: 'Bayou Plumbing',
        phone: '(504) 555-0142',
        website: 'bayouplumbing.example',
        address: '12 Canal St, New Orleans, LA 70130',
        license: 'LMP 4821',
      },
      industry: 'plumbing',
    };
    for (const def of STARTERS) {
      const size = starterSize(def);
      const page = pageSizeOf(size);
      const scale = 240 / Math.max(page.width, page.height);
      const [drawn] = await drawPages(
        { doc: starterDoc(def, fill), page, scale, type: 'image/jpeg', quality: 0.6 },
        deps(),
      );
      expect(Math.max(drawn!.width, drawn!.height), def.key).toBe(240);
    }
  }, 60_000);
});

describe('a design’s pictures', () => {
  const picture = `${WS}/22222222-2222-4222-8222-222222222222.webp`;
  const withPicture = (path: string): DesignDoc =>
    withLayer(blankDoc(), {
      id: 'aaaaaaaaaaaa',
      kind: 'image',
      x: 0,
      y: 0,
      width: 1080,
      height: 1080,
      rotation: 0,
      opacity: 1,
      locked: false,
      radius: 0,
      picture: { from: 'pictures', path, width: 8, height: 8 },
    });

  it('reads each from Storage once, and draws it', async () => {
    const green = await sharp({
      create: { width: 8, height: 8, channels: 3, background: '#2f9e44' },
    })
      .webp({ lossless: true })
      .toBuffer();
    const asked: string[] = [];
    const [drawn] = await drawPages(
      { doc: withPicture(picture), page: pageSizeOf(POST), scale: 0.1, type: 'image/png' },
      deps(async (bucket, path) => {
        asked.push(`${bucket}/${path}`);
        return green;
      }),
    );
    expect(asked).toEqual([`pictures/${picture}`]);
    expect(await pixel(drawn!.bytes, 50, 50)).toEqual([47, 158, 68, 255]);
  });

  it('never reads a picture that isn’t the business’s own', async () => {
    const theirs = `99999999-9999-4999-8999-999999999999/22222222-2222-4222-8222-222222222222.webp`;
    let asked = 0;
    await expect(
      drawPages(
        { doc: withPicture(theirs), page: pageSizeOf(POST), scale: 0.1, type: 'image/png' },
        deps(async () => {
          asked += 1;
          return Buffer.alloc(0);
        }),
      ),
    ).rejects.toThrow(/outside workspace/);
    expect(asked).toBe(0);
  });

  describe('a video clip', () => {
    const STILL = '0b0f6f0e-6c1c-4c57-9d59-6f1d0a2f8a22';
    const withClip = (): DesignDoc =>
      withLayer(blankDoc(), {
        ...newImage(pageSizeOf(POST), {
          from: 'clip',
          file: '0b0f6f0e-6c1c-4c57-9d59-6f1d0a2f8a21',
          poster: STILL,
          name: 'Kitchen before.mp4',
          seconds: 12,
          width: 8,
          height: 8,
        }),
        x: 0,
        y: 0,
        width: 1080,
        height: 1080,
      });

    it('is drawn as its still, read from where the design’s files are kept', async () => {
      const green = await sharp({
        create: { width: 8, height: 8, channels: 3, background: '#2f9e44' },
      })
        .jpeg({ quality: 100 })
        .toBuffer();
      const asked: string[] = [];
      const path = `${WS}/custom_record/33333333-3333-4333-8333-333333333333/still.jpg`;
      const [drawn] = await drawPages(
        { doc: withClip(), page: pageSizeOf(POST), scale: 0.1, type: 'image/png' },
        {
          ...deps(async (bucket, at) => {
            asked.push(`${bucket}/${at}`);
            return green;
          }),
          clipStills: new Map([[STILL, { bucket: 'attachments', objectPath: path }]]),
        },
      );
      expect(asked).toEqual([`attachments/${path}`]);
      const [r, g, b] = await pixel(drawn!.bytes, 50, 50);
      expect(Math.abs(r! - 47) + Math.abs(g! - 158) + Math.abs(b! - 68)).toBeLessThan(12);
    });

    it('never reads a still kept outside the business', async () => {
      let asked = 0;
      await expect(
        drawPages(
          { doc: withClip(), page: pageSizeOf(POST), scale: 0.1, type: 'image/png' },
          {
            ...deps(async () => {
              asked += 1;
              return Buffer.alloc(0);
            }),
            clipStills: new Map([
              [
                STILL,
                {
                  bucket: 'attachments',
                  objectPath: '99999999-9999-4999-8999-999999999999/custom_record/x/still.jpg',
                },
              ],
            ]),
          },
        ),
      ).rejects.toThrow(/outside workspace/);
      expect(asked).toBe(0);
    });

    it('is plain gray when its still isn’t there anymore, and the rest is still drawn', async () => {
      let asked = 0;
      const [drawn] = await drawPages(
        { doc: withClip(), page: pageSizeOf(POST), scale: 0.1, type: 'image/png' },
        deps(async () => {
          asked += 1;
          return Buffer.alloc(0);
        }),
      );
      expect(asked).toBe(0);
      expect(await pixel(drawn!.bytes, 50, 50)).toEqual([207, 211, 217, 255]);
    });
  });

  /** A picture with its left half green and its right half blue. */
  const halves = () =>
    sharp({ create: { width: 400, height: 400, channels: 3, background: '#2f9e44' } })
      .composite([
        {
          input: { create: { width: 200, height: 400, channels: 3, background: '#1c7ed6' } },
          left: 200,
          top: 0,
        },
      ])
      .png()
      .toBuffer();
  const whole = (more: Partial<ImageLayer> = {}): ImageLayer => ({
    ...newImage(pageSizeOf(POST), { from: 'pictures', path: picture, width: 400, height: 400 }),
    x: 0,
    y: 0,
    width: 1080,
    height: 1080,
    ...more,
  });

  it('draws only the part of a cropped picture that shows, as big as its box', async () => {
    const bytes = await halves();
    const one = async (layer: ImageLayer) =>
      (
        await drawPages(
          {
            doc: withLayer(blankDoc(), layer),
            page: pageSizeOf(POST),
            scale: 0.25,
            type: 'image/png',
          },
          deps(async () => bytes),
        )
      )[0]!.bytes;
    const uncut = await one(whole());
    expect(await pixel(uncut, 40, 135)).toEqual([47, 158, 68, 255]);
    expect(await pixel(uncut, 230, 135)).toEqual([28, 126, 214, 255]);
    // Its right half alone: blue from edge to edge of the same box.
    const right = await one(whole({ crop: { x: 0.5, y: 0, width: 0.5, height: 1 } }));
    expect(await pixel(right, 10, 135)).toEqual([28, 126, 214, 255]);
    expect(await pixel(right, 260, 135)).toEqual([28, 126, 214, 255]);
    // Cropped on the page as the editor does it: the box shrinks to the part, and the picture stays as big.
    const layer = whole();
    const cut = await one({ ...layer, ...cropped(layer, { x: 0, y: 0, width: 0.5, height: 1 }) });
    expect(await pixel(cut, 130, 135)).toEqual([47, 158, 68, 255]);
    expect(await pixel(cut, 140, 135)).toEqual([255, 255, 255, 255]);
  });

  it('cuts a picture to a circle: its middle shows, and the page shows at its corners', async () => {
    const green = await sharp({
      create: { width: 8, height: 8, channels: 3, background: '#2f9e44' },
    })
      .png()
      .toBuffer();
    const [drawn] = await drawPages(
      {
        doc: withLayer(withBackground(blankDoc(), '#e2572b'), whole({ frame: 'oval' })),
        page: pageSizeOf(POST),
        scale: 0.25,
        type: 'image/png',
      },
      deps(async () => green),
    );
    expect(await pixel(drawn!.bytes, 135, 135)).toEqual([47, 158, 68, 255]);
    expect(await pixel(drawn!.bytes, 135, 6)).toEqual([47, 158, 68, 255]);
    for (const [x, y] of [
      [8, 8],
      [262, 8],
      [8, 262],
      [262, 262],
    ] as const)
      expect(await pixel(drawn!.bytes, x, y), `${x},${y}`).toEqual([226, 87, 43, 255]);
  });
});

describe('a free photo', () => {
  const photo: DesignPicture = {
    from: 'stock',
    id: 'abcd1',
    url: 'https://images.unsplash.com/photo-abcd1?ixid=mark-abcd1&ixlib=rb-4.1.0',
    width: 4000,
    height: 3000,
    by: 'Ana Lima',
    byLink: 'https://unsplash.com/@analima',
  };
  const withPhoto = (): DesignDoc =>
    withLayer(blankDoc(), {
      ...newImage(pageSizeOf(POST), photo),
      x: 0,
      y: 0,
      width: 1080,
      height: 1080,
    });
  const blue = () =>
    sharp({ create: { width: 8, height: 6, channels: 3, background: '#1c7ed6' } })
      .jpeg()
      .toBuffer();
  afterEach(() => vi.unstubAllGlobals());

  it('comes from the photo library’s own address, sized for a page, and never from Storage', async () => {
    const asked: string[] = [];
    const bytes = await blue();
    const [drawn] = await drawPages(
      { doc: withPhoto(), page: pageSizeOf(POST), scale: 0.1, type: 'image/png' },
      deps(undefined, async (url) => {
        asked.push(url);
        return bytes;
      }),
    );
    expect(asked).toEqual([stockPhotoSrc(photo.url, STOCK_PHOTO_WIDEST)]);
    expect(asked[0]).toContain('ixid=mark-abcd1');
    expect(asked[0]).toContain(`w=${STOCK_PHOTO_WIDEST}`);
    const [r, g, b] = await pixel(drawn!.bytes, 50, 50);
    expect(Math.abs(r! - 28) + Math.abs(g! - 126) + Math.abs(b! - 214)).toBeLessThan(12);
  });

  it('is asked of the library alone: no other address, and no following it somewhere else', async () => {
    const asked: { url: string; init: RequestInit | undefined }[] = [];
    const bytes = await blue();
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      asked.push({ url: String(url), init });
      return new Response(new Uint8Array(bytes));
    });
    for (const elsewhere of [
      'https://example.com/photo.jpg',
      'http://images.unsplash.com/photo-abcd1',
      'https://images.unsplash.com.example.com/photo-abcd1',
      'https://plus.unsplash.com/premium_photo-abcd1',
    ])
      await expect(libraryPhoto(elsewhere), elsewhere).rejects.toThrow(/photo library/);
    expect(asked).toHaveLength(0);
    expect((await libraryPhoto(stockPhotoSrc(photo.url, 1200))).equals(bytes)).toBe(true);
    expect(asked).toHaveLength(1);
    expect(asked[0]!.init?.redirect).toBe('error');
  });

  it('fails the file when the library doesn’t hand the photo over', async () => {
    vi.stubGlobal('fetch', async () => new Response('gone', { status: 404 }));
    await expect(libraryPhoto(stockPhotoSrc(photo.url, 1200))).rejects.toThrow(/404/);
    await expect(
      drawPages(
        { doc: withPhoto(), page: pageSizeOf(POST), scale: 0.1, type: 'image/png' },
        { ...deps(), photos: libraryPhoto },
      ),
    ).rejects.toThrow(/404/);
  });
});

describe('icons and QR codes', () => {
  const page = pageSizeOf(POST);

  it('draws an icon as lines of its own color, inside its box', async () => {
    const doc = withLayer(blankDoc(), {
      ...newIcon(page, 'phone', '#e2572b'),
      x: 340,
      y: 340,
      width: 400,
      height: 400,
    });
    const [drawn] = await drawPages({ doc, page, scale: 1, type: 'image/png' }, deps());
    const orange = [226, 87, 43] as const;
    const inside = await count(
      drawn!.bytes,
      { left: 330, top: 330, width: 420, height: 420 },
      orange,
    );
    // Lines, not a filled box: a good many pixels, and nowhere near all of them.
    expect(inside).toBeGreaterThan(4000);
    expect(inside).toBeLessThan(400 * 400 * 0.5);
    const all = await count(drawn!.bytes, { left: 0, top: 0, width: 1080, height: 1080 }, orange);
    expect(all).toBe(inside);
  });

  it('draws a QR code square for square, with a quiet edge on its own paper', async () => {
    const link = 'https://bayouplumbing.example/book';
    const doc = withLayer(withBackground(blankDoc(), '#e2572b'), {
      ...newQr(page, link),
      x: 100,
      y: 100,
      width: 656,
      height: 656,
    });
    const [drawn] = await drawPages({ doc, page, scale: 1, type: 'image/png' }, deps());
    const squares = qrSquaresOf(link)!;
    const { data, info } = await sharp(drawn!.bytes)
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const at = (x: number, y: number) => {
      const i = (Math.round(y) * info.width + Math.round(x)) * info.channels;
      return [data[i], data[i + 1], data[i + 2]];
    };
    // Four squares of quiet edge on every side, then the code.
    const side = 656 / (squares.size + 8);
    let wrong = 0;
    for (let row = 0; row < squares.size; row++)
      for (let col = 0; col < squares.size; col++) {
        const [r, g, b] = at(100 + (col + 4.5) * side, 100 + (row + 4.5) * side);
        const dark = r! < 60 && g! < 60 && b! < 60;
        if (dark !== !!squares.data[row * squares.size + col]) wrong += 1;
      }
    expect(wrong).toBe(0);
    // The quiet edge is its paper, and the page shows past it.
    expect(at(100 + 2 * side, 100 + 2 * side)).toEqual([255, 255, 255]);
    expect(at(100 + 656 - 2 * side, 100 + 656 - 2 * side)).toEqual([255, 255, 255]);
    expect(at(50, 50)).toEqual([226, 87, 43]);
  });

  it('with nothing behind it, draws the code to the edges of its box on the page’s own color', async () => {
    const link = 'tel:+15045550142';
    const doc = withLayer(withBackground(blankDoc(), '#ffe8cc'), {
      ...newQr(page, link),
      x: 200,
      y: 200,
      width: 500,
      height: 500,
      color: '#1c7ed6',
      background: null,
    });
    const [drawn] = await drawPages({ doc, page, scale: 1, type: 'image/png' }, deps());
    const squares = qrSquaresOf(link)!;
    const side = 500 / squares.size;
    // The corner square of a code is always dark; the one inside its ring is always light.
    expect(
      await pixel(drawn!.bytes, Math.round(200 + side / 2), Math.round(200 + side / 2)),
    ).toEqual([28, 126, 214, 255]);
    expect(
      await pixel(drawn!.bytes, Math.round(200 + side * 1.5), Math.round(200 + side * 1.5)),
    ).toEqual([255, 232, 204, 255]);
  });

  it('makes no code of a link too long for one', () => {
    expect(qrSquaresOf(`https://example.com/${'a'.repeat(4000)}`)).toBeNull();
    expect(qrSquaresOf('https://bayouplumbing.example')?.size).toBeGreaterThan(20);
  });
});

describe('words with an effect', () => {
  const page = pageSizeOf(POST);
  const band = { left: 40, top: 40, width: 1000, height: 220 };
  const heading = (effect?: TextEffect, over: Partial<TextLayer> = {}): DesignDoc =>
    withLayer(withBackground(blankDoc(), '#2f9e44'), {
      ...newText(page, 'heading', { text: 'Spring special', font: 'Poppins', color: '#ffffff' }),
      y: 100,
      ...over,
      ...(effect ? { effect } : {}),
    });
  const draw = async (effect?: TextEffect, over?: Partial<TextLayer>) =>
    (await drawPages({ doc: heading(effect, over), page, scale: 1, type: 'image/png' }, deps()))[0]!
      .bytes;

  it('draws an outline around the letters, and leaves the letters whole', async () => {
    const plain = await draw();
    const outlined = await draw({ kind: 'outline', color: '#1c7ed6', amount: 0.5 });
    expect(await count(plain, band, [28, 126, 214])).toBe(0);
    expect(await count(outlined, band, [28, 126, 214])).toBeGreaterThan(3000);
    // The outline goes behind the letters: as much white as before, near enough.
    const white = await count(plain, band, [255, 255, 255]);
    expect(await count(outlined, band, [255, 255, 255])).toBeGreaterThan(white * 0.9);
  });

  it('draws a highlight as a band of color behind the line', async () => {
    const lit = await draw({ kind: 'highlight', color: '#f2c200', amount: 0.5 });
    const yellow = await count(lit, band, [242, 194, 0]);
    expect(yellow).toBeGreaterThan(20_000);
    // The words are still on it.
    expect(await count(lit, band, [255, 255, 255])).toBeGreaterThan(2000);
  });

  it('draws hollow letters as their edges only', async () => {
    const white = await count(await draw(), band, [255, 255, 255]);
    const hollow = await count(
      await draw({ kind: 'hollow', color: '#ffffff', amount: 0.3 }),
      band,
      [255, 255, 255],
    );
    expect(hollow).toBeGreaterThan(500);
    expect(hollow).toBeLessThan(white * 0.8);
  });

  it('draws a shadow and a glow in their own color, around the letters', async () => {
    const plain = await draw();
    const green = await count(plain, band, [47, 158, 68]);
    for (const kind of ['shadow', 'glow'] as const) {
      const drawn = await draw({ kind, color: '#1a1d23', amount: 0.8 });
      // Some of the page around the letters is darker than it was.
      expect(await count(drawn, band, [47, 158, 68]), kind).toBeLessThan(green - 2000);
    }
  });

  it('draws a soft shadow below the words, and a solid one with a hard edge', async () => {
    const green = await count(await draw(), band, [47, 158, 68]);
    const soft = await draw({ kind: 'soft', color: '#1a1d23', amount: 0.8 });
    expect(await count(soft, band, [47, 158, 68])).toBeLessThan(green - 2000);
    // A solid shadow is its own color whole, not a blur of it.
    const solid = await draw({ kind: 'solid', color: '#1c7ed6', amount: 0.5 });
    expect(await count(solid, band, [28, 126, 214])).toBeGreaterThan(3000);
    expect(await count(soft, band, [26, 29, 35])).toBe(0);
  });

  it('draws a block as one solid depth behind the letters, which stay whole', async () => {
    const white = await count(await draw(), band, [255, 255, 255]);
    const solid = await draw({ kind: 'solid', color: '#1c7ed6', amount: 0.5 });
    const block = await draw({ kind: 'block', color: '#1c7ed6', amount: 0.5 });
    // The depth joins the letters to their far edge: more of its color than a shadow the same way off.
    expect(await count(block, band, [28, 126, 214])).toBeGreaterThan(
      await count(solid, band, [28, 126, 214]),
    );
    expect(await count(block, band, [255, 255, 255])).toBeGreaterThan(white * 0.95);
    // Drawn bigger, it's still one depth: about as much of its color for the page's size.
    const big = (
      await drawPages(
        {
          doc: heading({ kind: 'block', color: '#1c7ed6', amount: 0.5 }),
          page,
          scale: 2,
          type: 'image/png',
        },
        deps(),
      )
    )[0]!.bytes;
    const twice = { left: 80, top: 80, width: 2000, height: 440 };
    const small = await count(block, band, [28, 126, 214]);
    expect(await count(big, twice, [28, 126, 214])).toBeGreaterThan(small * 3.6);
  });

  it('draws a trail as fainter copies, and a color split as two colors either side', async () => {
    const plain = await draw();
    const green = await count(plain, band, [47, 158, 68]);
    const white = await count(plain, band, [255, 255, 255]);
    const trail = await draw({ kind: 'trail', color: '#ffffff', amount: 0.8 });
    expect(await count(trail, band, [47, 158, 68])).toBeLessThan(green - 2000);
    expect(await count(trail, band, [255, 255, 255])).toBeGreaterThan(white * 0.95);
    const split = await draw({ kind: 'split', color: '#ff3d6e', amount: 0.8 });
    expect(await count(split, band, [255, 61, 110])).toBeGreaterThan(500);
    // Its opposite, on the other side.
    expect(await count(split, band, [0, 194, 145])).toBeGreaterThan(500);
    expect(await count(split, band, [255, 255, 255])).toBeGreaterThan(white * 0.95);
  });

  it('draws neon letters pale, glowing in the words’ own color', async () => {
    const pink = { color: '#e64980' };
    const plain = await draw(undefined, pink);
    const neon = await draw({ kind: 'neon', color: '#1a1d23', amount: 0.6 }, pink);
    // Pale in the middle of each letter, where plain words are their own color.
    expect(await count(plain, band, [248, 204, 219])).toBe(0);
    expect(await count(neon, band, [248, 204, 219])).toBeGreaterThan(2000);
    // The glow takes some of the page, and it isn't the effect's color that glows.
    expect(await count(neon, band, [47, 158, 68])).toBeLessThan(
      (await count(plain, band, [47, 158, 68])) - 2000,
    );
    expect(await count(neon, band, [26, 29, 35])).toBe(0);
  });

  it('draws a sticker’s edge all round the letters, and a shifted fill beside their outline', async () => {
    const plain = await draw();
    const white = await count(plain, band, [255, 255, 255]);
    const sticker = await draw({ kind: 'sticker', color: '#1c7ed6', amount: 0.5 });
    expect(await count(sticker, band, [28, 126, 214])).toBeGreaterThan(6000);
    expect(await count(sticker, band, [255, 255, 255])).toBeGreaterThan(white * 0.9);
    const shifted = await draw({ kind: 'shifted', color: '#1c7ed6', amount: 0.5 });
    expect(await count(shifted, band, [28, 126, 214])).toBeGreaterThan(3000);
    // The letters themselves are their edges only.
    const edges = await count(shifted, band, [255, 255, 255]);
    expect(edges).toBeGreaterThan(300);
    expect(edges).toBeLessThan(white * 0.8);
  });

  it('fades see-through words with copies as one thing: no copy shows through the letters', async () => {
    const faint = { opacity: 0.5 };
    const plain = await draw(undefined, faint);
    // What white letters half see-through come out as on this page.
    const half: [number, number, number] = [151, 207, 162];
    const letters = await count(plain, band, half, 3);
    expect(letters).toBeGreaterThan(2000);
    for (const kind of ['solid', 'block', 'trail', 'split'] as const) {
      const drawn = await draw({ kind, color: '#1c7ed6', amount: 0.8 }, faint);
      expect(await count(drawn, band, half, 3), kind).toBeGreaterThan(letters * 0.95);
    }
  });

  it('draws every effect as it first comes', async () => {
    for (const kind of TEXT_EFFECTS) {
      const drawn = await draw(newEffect(kind, '#ffffff'));
      expect((await sharp(drawn).metadata()).width, kind).toBe(1080);
    }
  });
});

describe('a shape and words in 3D', () => {
  const page = pageSizeOf(POST);
  const rgb = (hex: string): [number, number, number] => {
    const n = Number.parseInt(hex.slice(1), 16);
    return [n >> 16, (n >> 8) & 255, n & 255];
  };
  const PAPER = [226, 87, 43];
  const BLUE = [28, 126, 214];
  /** The post's blue box, 400 square in the middle of an orange page, in 3D or flat. */
  const boxed = (threeD?: ShapeLayer['threeD'], over: Partial<ShapeLayer> = {}): DesignDoc =>
    withLayer(withBackground(blankDoc(), '#e2572b'), {
      ...(newShape(page, 'rect', '#1c7ed6') as ShapeLayer),
      x: 340,
      y: 340,
      width: 400,
      height: 400,
      ...over,
      ...(threeD ? { threeD } : {}),
    });
  const draw = async (doc: DesignDoc, scale = 1) =>
    (await drawPages({ doc, page, scale, type: 'image/png' }, deps()))[0]!.bytes;
  const close = (got: number[], want: readonly number[], within = 4) =>
    got.slice(0, 3).every((c, i) => Math.abs(c - want[i]!) <= within);

  it('draws a box’s sides below and to its right, its face over them, and the face narrower than it lies flat', async () => {
    const flat = await draw(boxed());
    const solid = await draw(boxed({ ...newThreeD(), shadow: 0 }));
    const side = rgb(threeDSide('#1c7ed6'));
    // Flat: blue to its edge, and the page past it.
    expect(await pixel(flat, 735, 540)).toEqual([...BLUE, 255]);
    expect(await pixel(flat, 745, 540)).toEqual([...PAPER, 255]);
    expect(await pixel(flat, 345, 540)).toEqual([...BLUE, 255]);
    // In 3D: its face in the middle, its side past the face's right edge and under its foot, then the page.
    expect(await pixel(solid, 540, 540)).toEqual([...BLUE, 255]);
    // (A side is one color painted many times over, so it's its color to within a shade.)
    expect(close(await pixel(solid, 740, 540), side)).toBe(true);
    expect(close(await pixel(solid, 560, 735), side)).toBe(true);
    expect(await pixel(solid, 780, 540)).toEqual([...PAPER, 255]);
    // Turned, the face is narrower: where its left edge lay flat is the page now, and no side shows on that side.
    expect(await pixel(solid, 345, 540)).toEqual([...PAPER, 255]);
    expect(await count(solid, { left: 300, top: 400, width: 50, height: 200 }, side)).toBe(0);
    // Its top right corner is higher than its top left: turned left and tipped up.
    expect(await pixel(solid, 700, 345)).toEqual([...BLUE, 255]);
    expect(await pixel(solid, 380, 345)).toEqual([...PAPER, 255]);
  });

  it('runs the depth the other way for a face turned right and tipped down, in a side color that was picked', async () => {
    const solid = await draw(
      boxed({ depth: 0.6, turn: 35, tilt: -25, shadow: 0, color: '#f2c200' }),
    );
    const yellow = [242, 194, 0] as const;
    const above = { left: 300, top: 250, width: 480, height: 80 };
    const below = { left: 300, top: 780, width: 480, height: 80 };
    expect(await count(solid, above, yellow)).toBeGreaterThan(2000);
    expect(await count(solid, below, yellow)).toBe(0);
    expect(
      await count(solid, { left: 250, top: 400, width: 80, height: 200 }, yellow),
    ).toBeGreaterThan(2000);
    expect(await count(solid, { left: 760, top: 400, width: 80, height: 200 }, yellow)).toBe(0);
    expect(await pixel(solid, 540, 540)).toEqual([...BLUE, 255]);
  });

  it('shows no depth seen straight on, and draws the box where it lies', async () => {
    const straight = await draw(boxed({ depth: 1, turn: 0, tilt: 0, shadow: 0 }));
    const flat = await draw(boxed());
    for (const [x, y] of [
      [345, 345],
      [735, 735],
      [540, 540],
      [330, 540],
      [750, 540],
      [540, 750],
    ] as const)
      expect(await pixel(straight, x, y), `${x},${y}`).toEqual(await pixel(flat, x, y));
  });

  it('puts a soft shadow under it, darker the more there is, and none at none', async () => {
    const under = { left: 440, top: 790, width: 200, height: 40 };
    const none = await draw(boxed({ ...newThreeD(), shadow: 0 }));
    expect(await count(none, under, PAPER as never, 0)).toBe(200 * 40);
    const some = await draw(boxed({ ...newThreeD(), shadow: 0.3 }));
    const lots = await draw(boxed({ ...newThreeD(), shadow: 1 }));
    const [r1] = await pixel(some, 540, 800);
    const [r2] = await pixel(lots, 540, 800);
    expect(r1!).toBeLessThan(PAPER[0]! - 4);
    expect(r2!).toBeLessThan(r1! - 10);
    // The shadow is the whole thing's: none of it falls on the face.
    expect(await pixel(lots, 540, 540)).toEqual([...BLUE, 255]);
  });

  it('fades a see-through one as one thing: its sides never show through its face', async () => {
    const faint = await draw(boxed({ ...newThreeD(), shadow: 0 }, { opacity: 0.5 }));
    const side = rgb(threeDSide('#1c7ed6'));
    const half = (over: readonly number[]) => over.map((c, i) => (c + PAPER[i]!) / 2);
    expect(close(await pixel(faint, 540, 540), half(BLUE))).toBe(true);
    expect(close(await pixel(faint, 740, 540), half(side))).toBe(true);
  });

  it('draws a circle, a star and an outline alone in 3D too, each from its own outline', async () => {
    const side = rgb(threeDSide('#1c7ed6'));
    for (const shape of ['ellipse', 'star', 'heart'] as const) {
      const solid = await draw(boxed({ ...newThreeD(), shadow: 0 }, { shape }));
      expect(
        await count(solid, { left: 300, top: 300, width: 500, height: 500 }, side),
        shape,
      ).toBeGreaterThan(1500);
      // The corner of its box is the page: it's its own shape, not a box.
      expect(await pixel(solid, 350, 350), shape).toEqual([...PAPER, 255]);
    }
    const ring = await draw(
      boxed({ ...newThreeD(), shadow: 0 }, { fill: null, stroke: '#1c7ed6', strokeWidth: 20 }),
    );
    // Nothing inside an outline: the page shows through its middle.
    expect(await pixel(ring, 540, 540)).toEqual([...PAPER, 255]);
    expect(
      await count(ring, { left: 300, top: 300, width: 500, height: 500 }, side),
    ).toBeGreaterThan(1500);
  });

  it('draws words in 3D with their sides behind them, straight or curved, and without their effect', async () => {
    const band = { left: 0, top: 40, width: 1080, height: 420 };
    const heading = (over: Partial<TextLayer> = {}): DesignDoc =>
      withLayer(withBackground(blankDoc(), '#2f9e44'), {
        ...newText(page, 'heading', { text: 'Spring special', font: 'Poppins', color: '#ffffff' }),
        y: 120,
        ...over,
      });
    const threeD = { ...newThreeD(), depth: 0.6, shadow: 0, color: '#1c7ed6' };
    const plain = await draw(heading());
    const white = await count(plain, band, [255, 255, 255]);
    expect(await count(plain, band, BLUE as never)).toBe(0);
    const solid = await draw(heading({ threeD }));
    expect(await count(solid, band, BLUE as never)).toBeGreaterThan(3000);
    // The letters are whole over their sides: a little narrower for being turned, and no more.
    expect(await count(solid, band, [255, 255, 255])).toBeGreaterThan(white * 0.8);
    // An effect kept beside 3D isn't drawn: no yellow outline.
    const both = await draw(
      heading({ threeD, effect: { kind: 'outline', color: '#f2c200', amount: 0.8 } }),
    );
    expect(await count(both, band, [242, 194, 0])).toBe(0);
    expect(await count(both, band, BLUE as never)).toBeGreaterThan(3000);
    const straight = heading({ threeD }).pages[0]!.layers[0] as TextLayer;
    const curved = await draw(heading({ threeD, ...curvedTo(straight, 0.3, 40) }));
    expect(await count(curved, band, BLUE as never)).toBeGreaterThan(2000);
    expect(await count(curved, band, [255, 255, 255])).toBeGreaterThan(white * 0.7);
  });

  it('is as deep drawn twice as big: its sides are a part of the page, not a count of pixels', async () => {
    const side = rgb(threeDSide('#1c7ed6'));
    const one = await count(
      await draw(boxed({ ...newThreeD(), shadow: 0 })),
      { left: 300, top: 300, width: 500, height: 500 },
      side,
    );
    const two = await count(
      await draw(boxed({ ...newThreeD(), shadow: 0 }), 2),
      { left: 600, top: 600, width: 1000, height: 1000 },
      side,
    );
    expect(two / one).toBeGreaterThan(3.8);
    expect(two / one).toBeLessThan(4.2);
  });
});

describe('curved and wavy words', () => {
  const page = pageSizeOf(POST);
  const WHITE = [255, 255, 255] as const;
  /** White words on green, 800 wide in the middle of the page, their top at 400. */
  const straight = (over: Partial<TextLayer> = {}): TextLayer => ({
    ...newText(page, 'heading', { text: 'Spring special', font: 'Poppins', color: '#ffffff' }),
    x: 140,
    y: 400,
    width: 800,
    size: 90,
    lineHeight: 1.2,
    align: 'center',
    ...over,
  });
  const draw = async (l: TextLayer) =>
    (
      await drawPages(
        {
          doc: withLayer(withBackground(blankDoc(), '#2f9e44'), l),
          page,
          scale: 1,
          type: 'image/png',
        },
        deps(),
      )
    )[0]!.bytes;
  const all = { left: 0, top: 0, width: 1080, height: 1080 };

  /** How much of a part of a picture is one color, and how far down the page that ink sits on average. */
  async function ink(
    bytes: Buffer,
    part: { left: number; top: number; width: number; height: number },
    [r, g, b]: readonly [number, number, number] = WHITE,
  ): Promise<{ n: number; y: number }> {
    const { data, info } = await sharp(bytes)
      .extract(part)
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    let n = 0;
    let down = 0;
    for (let i = 0; i < data.length; i += info.channels)
      if (
        Math.abs(data[i]! - r) <= 6 &&
        Math.abs(data[i + 1]! - g) <= 6 &&
        Math.abs(data[i + 2]! - b) <= 6
      ) {
        n += 1;
        down += Math.floor(i / info.channels / info.width);
      }
    return { n, y: n ? part.top + down / n : Number.NaN };
  }
  /** A strip of the page from top to bottom, this far across. */
  const strip = (left: number, width: number) => ({
    left: Math.round(left),
    top: 0,
    width: Math.round(width),
    height: 1080,
  });

  it('bends words into an arch: every letter still there, the middle highest', async () => {
    const plain = await ink(await draw(straight()), all);
    const l = { ...straight(), ...curvedTo(straight(), 0.3) };
    const arch = await draw(l);
    const bent = await ink(arch, all);
    // The letters are turned, not stretched: as much ink as before, near enough.
    expect(bent.n).toBeGreaterThan(plain.n * 0.9);
    expect(bent.n).toBeLessThan(plain.n * 1.1);
    // The middle of the words sits higher than their ends, by a good part of a letter.
    const middle = await ink(arch, strip(500, 80));
    // The words are a little shorter than their arc: their ends are a little way in from the frame's.
    const left = await ink(arch, strip(l.x + 80, 100));
    const right = await ink(arch, strip(l.x + l.width - 180, 100));
    expect(left.n).toBeGreaterThan(300);
    expect(right.n).toBeGreaterThan(300);
    expect(left.y - middle.y).toBeGreaterThan(40);
    expect(right.y - middle.y).toBeGreaterThan(40);
    // And inside the frame the box says it fills: nothing above its top, nothing below its bottom.
    const tall = bentTall(bendOf(l.width, l)!, 90 * 1.2);
    expect((await ink(arch, { left: 0, top: 0, width: 1080, height: 396 })).n).toBe(0);
    expect(
      (await ink(arch, { left: 0, top: Math.ceil(400 + tall + 12), width: 1080, height: 300 })).n,
    ).toBe(0);
  });

  it('dips them the other way: the middle lowest', async () => {
    const l = { ...straight(), ...curvedTo(straight(), -0.3) };
    const dip = await draw(l);
    const middle = await ink(dip, strip(500, 80));
    const left = await ink(dip, strip(l.x + 80, 100));
    expect(left.n).toBeGreaterThan(300);
    expect(middle.y - left.y).toBeGreaterThan(40);
  });

  it('takes words all the way round a ring, and leaves its middle to the page', async () => {
    const l = {
      ...straight({ text: 'Bayou Plumbing · since 1998 · open late · ', size: 44 }),
      x: 340,
      y: 300,
      width: 400,
      curve: 1,
    };
    const ring = await draw(l);
    // Ink in every quarter of the ring's frame, which is as tall as it is wide.
    for (const [left, top] of [
      [340, 300],
      [540, 300],
      [340, 500],
      [540, 500],
    ] as const)
      expect(
        (await ink(ring, { left, top, width: 200, height: 200 })).n,
        `${left},${top}`,
      ).toBeGreaterThan(400);
    // None in its middle, and none outside it.
    expect((await ink(ring, { left: 460, top: 420, width: 160, height: 160 })).n).toBe(0);
    expect((await ink(ring, { left: 0, top: 0, width: 1080, height: 290 })).n).toBe(0);
    expect((await ink(ring, { left: 0, top: 712, width: 1080, height: 368 })).n).toBe(0);
  });

  it('sets wavy words along their waves: rising first, or falling first', async () => {
    const plain = await ink(await draw(straight()), all);
    const up = { ...straight(), ...wavyTo(straight(), 1, 1) };
    const wavy = await draw(up);
    expect((await ink(wavy, all)).n).toBeGreaterThan(plain.n * 0.9);
    // One wave across the box: its first half rides the crest, its second the trough.
    const first = await ink(wavy, strip(up.x + up.width * 0.15, up.width * 0.2));
    const second = await ink(wavy, strip(up.x + up.width * 0.65, up.width * 0.2));
    expect(first.n).toBeGreaterThan(300);
    expect(second.n).toBeGreaterThan(300);
    expect(second.y - first.y).toBeGreaterThan(40);
    const down = await draw({ ...straight(), ...wavyTo(straight(), -1, 1) });
    const firstDown = await ink(down, strip(up.x + up.width * 0.15, up.width * 0.2));
    const secondDown = await ink(down, strip(up.x + up.width * 0.65, up.width * 0.2));
    expect(firstDown.y - secondDown.y).toBeGreaterThan(40);
  });

  it('keeps an effect and an underline on bent words, each going round with them', async () => {
    const l = { ...straight(), ...curvedTo(straight(), 0.3) };
    const plain = await ink(await draw(l), all);
    const outlined = await draw({
      ...l,
      effect: { kind: 'outline', color: '#1c7ed6', amount: 0.5 },
    });
    expect((await ink(outlined, all, [28, 126, 214])).n).toBeGreaterThan(3000);
    // The outline goes behind every letter: as much white as before, near enough.
    expect((await ink(outlined, all)).n).toBeGreaterThan(plain.n * 0.9);
    const lit = await draw({
      ...{ ...straight(), ...wavyTo(straight(), 0.8, 2) },
      effect: { kind: 'highlight', color: '#f2c200', amount: 0.5 },
    });
    expect((await ink(lit, all, [242, 194, 0])).n).toBeGreaterThan(20_000);
    expect((await ink(lit, all)).n).toBeGreaterThan(plain.n * 0.9);
    // An underline is more ink, under the middle of the arch and not straight across.
    const under = await draw({ ...l, underline: true });
    expect((await ink(under, all)).n).toBeGreaterThan(plain.n + 1500);
    const middle = await ink(under, strip(520, 40));
    const side = await ink(under, strip(l.x + 110, 40));
    expect(side.y - middle.y).toBeGreaterThan(30);
  });

  it('fades see-through bent words as one thing: letters never show through each other', async () => {
    const l = { ...straight({ spacing: -0.08 }), ...curvedTo(straight({ spacing: -0.08 }), 0.4) };
    const solid = await ink(await draw(l), all);
    // What white letters half see-through come out as on this page: one shade, never a lighter one where two meet.
    const faint = await draw({ ...l, opacity: 0.5 });
    expect((await ink(faint, all, [151, 207, 162])).n).toBeGreaterThan(solid.n * 0.9);
    expect((await ink(faint, all, [203, 231, 209])).n).toBe(0);
  });
});

describe('graphics', () => {
  const page = pageSizeOf(POST);
  const ORANGE = [226, 87, 43] as const;
  const WHITE = [255, 255, 255] as const;
  const whole = { left: 0, top: 0, width: 1080, height: 1080 };
  const box = { left: 340, top: 340, width: 400, height: 400 };

  /** One graphic on a white page: in the middle, 400 square, unless said. */
  const one = (key: string, over: Partial<GraphicLayer> = {}): DesignDoc =>
    withLayer(blankDoc(), {
      ...newGraphic(page, key, '#e2572b'),
      x: box.left,
      y: box.top,
      width: box.width,
      height: box.height,
      ...over,
    });
  const png = async (doc: DesignDoc, scale = 1): Promise<Buffer> =>
    (await drawPages({ doc, page, scale, type: 'image/png' }, deps()))[0]!.bytes;

  it('draws a filled graphic in its color, in its box and nowhere else', async () => {
    const drawn = await png(one('blob'));
    const inside = await count(drawn, box, ORANGE);
    // A blob fills most of its box, and never its corners.
    expect(inside).toBeGreaterThan(400 * 400 * 0.55);
    expect(inside).toBeLessThan(400 * 400 * 0.9);
    expect(await count(drawn, whole, ORANGE)).toBe(inside);
    expect((await pixel(drawn, 343, 343)).slice(0, 3)).toEqual([...WHITE]);
    expect((await pixel(drawn, 540, 540)).slice(0, 3)).toEqual([...ORANGE]);
  });

  it('draws a second color where the graphic has one: its own unless another is said', async () => {
    // A burst seal: a star of the first color, and a ring inside it of the second, 35 of its 100 from the middle.
    const ring = [540 + 140, 540] as const;
    const plain = await png(one('seal-burst'));
    expect((await pixel(plain, 540, 540)).slice(0, 3)).toEqual([...ORANGE]);
    expect((await pixel(plain, ...ring)).slice(0, 3)).toEqual([...WHITE]);

    const blue = await png(one('seal-burst', { color2: '#1c7ed6' }));
    expect((await pixel(blue, 540, 540)).slice(0, 3)).toEqual([...ORANGE]);
    expect((await pixel(blue, ...ring)).slice(0, 3)).toEqual([28, 126, 214]);
    // A ring, not a disc: a line's worth of blue, and the star still orange inside it.
    const ringed = await count(blue, box, [28, 126, 214]);
    expect(ringed).toBeGreaterThan(3000);
    expect(ringed).toBeLessThan(12000);
  });

  it('draws a line as thick as its box makes it: half the size, a quarter of the ink', async () => {
    const big = await png(one('wavy-line', { x: 240, y: 490, width: 600, height: 100 }));
    const inked = await count(big, whole, ORANGE);
    // A line, not a filled band.
    expect(inked).toBeGreaterThan(6000);
    expect(inked).toBeLessThan(600 * 100 * 0.5);
    const small = await png(one('wavy-line', { x: 390, y: 515, width: 300, height: 50 }));
    const less = await count(small, whole, ORANGE);
    expect(less).toBeGreaterThan(inked * 0.2);
    expect(less).toBeLessThan(inked * 0.3);
  });

  it('deepens the parts a graphic shades, from the one color it was given', async () => {
    // A ribbon twice its drawn size: the band across the middle, and a tail at each end, a little deeper.
    const drawn = await png(one('ribbon', { x: 180, y: 440, width: 720, height: 200 }));
    expect((await pixel(drawn, 540, 500)).slice(0, 3)).toEqual([...ORANGE]);
    for (const x of [250, 830]) {
      const [r, g, b] = await pixel(drawn, x, 620);
      expect([r, g, b], String(x)).not.toEqual([...ORANGE]);
      expect([r, g, b], String(x)).not.toEqual([...WHITE]);
      expect(r, String(x)).toBeLessThan(ORANGE[0]);
      expect(r, String(x)).toBeGreaterThan(ORANGE[0] * 0.6);
      expect(g, String(x)).toBeLessThanOrEqual(ORANGE[1]);
      expect(b, String(x)).toBeLessThanOrEqual(ORANGE[2]);
    }
  });

  it('fades a see-through graphic as one thing: a part never shows through the one over it', async () => {
    const drawn = await png(
      one('ribbon', { x: 180, y: 440, width: 720, height: 200, opacity: 0.5 }),
    );
    // The band's middle, and the band where a tail runs under it: the same faded orange.
    const middle = await pixel(drawn, 540, 500);
    const over = await pixel(drawn, 300, 540);
    expect(middle[0]).toBeGreaterThan(236);
    expect(middle[0]).toBeLessThan(245);
    for (const i of [0, 1, 2])
      expect(Math.abs(over[i]! - middle[i]!), String(i)).toBeLessThanOrEqual(2);
  });

  it('turns with its box', async () => {
    // A half circle, flat side down; turned half way round about its top left corner, it is above and left of it.
    const drawn = await png(
      one('half-circle', { x: 540, y: 540, width: 400, height: 200, rotation: 180 }),
    );
    expect(
      await count(drawn, { left: 140, top: 340, width: 400, height: 200 }, ORANGE),
    ).toBeGreaterThan(400 * 200 * 0.6);
    expect(await count(drawn, { left: 540, top: 540, width: 400, height: 200 }, ORANGE)).toBe(0);
  });

  it('draws every graphic, each with something to show', async () => {
    for (const g of DESIGN_GRAPHICS) {
      const drawn = await png(withLayer(blankDoc(), newGraphic(page, g.key, '#e2572b')), 0.25);
      const blank = await count(drawn, { left: 0, top: 0, width: 270, height: 270 }, WHITE, 0);
      expect(270 * 270 - blank, g.key).toBeGreaterThan(40);
    }
  });
});

describe('frames and photo grids', () => {
  const page = pageSizeOf(POST);
  const ORANGE = [226, 87, 43] as const;
  const PALE = [221, 225, 231] as const;
  const GREEN = [47, 158, 68] as const;
  const BLUE = [28, 126, 214] as const;
  const path = `${WS}/22222222-2222-4222-8222-222222222222.webp`;
  const picture: DesignPicture = { from: 'pictures', path, width: 400, height: 400 };
  /** A green picture, 400 square, with a blue square half as big in its middle. */
  const target = () =>
    sharp({ create: { width: 400, height: 400, channels: 3, background: '#2f9e44' } })
      .composite([
        {
          input: { create: { width: 200, height: 200, channels: 3, background: '#1c7ed6' } },
          left: 100,
          top: 100,
        },
      ])
      .png()
      .toBuffer();
  /** Drawn at a quarter of its size, on an orange page, so a pixel here is four on the page. */
  const png = async (layers: DesignDoc['pages'][number]['layers']): Promise<Buffer> => {
    const bytes = await target();
    const doc = layers.reduce((d, l) => withLayer(d, l), withBackground(blankDoc(), '#e2572b'));
    return (
      await drawPages(
        { doc, page, scale: 0.25, type: 'image/png' },
        deps(async () => bytes),
      )
    )[0]!.bytes;
  };
  const rgb = async (bytes: Buffer, x: number, y: number) => (await pixel(bytes, x, y)).slice(0, 3);

  it('draws an empty frame as its shape in its pale fill, with no mark on it', async () => {
    const frame = { ...newFrame(page, 'ellipse'), x: 140, y: 140, width: 800, height: 800 };
    const drawn = await png([frame]);
    expect(await rgb(drawn, 135, 135)).toEqual([...PALE]);
    expect(await rgb(drawn, 135, 40)).toEqual([...PALE]);
    // A circle: the page shows at its box's corners.
    expect(await rgb(drawn, 40, 40)).toEqual([...ORANGE]);
    expect(await rgb(drawn, 230, 230)).toEqual([...ORANGE]);
    // Nothing but the pale fill inside: the small picture is the editor's alone.
    const middle = { left: 100, top: 100, width: 70, height: 70 };
    expect(await count(drawn, middle, PALE, 2)).toBe(70 * 70);
  });

  it('draws every shape of empty frame', async () => {
    for (const kind of FRAME_STARTERS) {
      const drawn = await png([newFrame(page, kind)]);
      const pale = await count(drawn, { left: 0, top: 0, width: 270, height: 270 }, PALE);
      expect(pale, kind).toBeGreaterThan(800);
      expect(await rgb(drawn, 4, 4), kind).toEqual([...ORANGE]);
    }
  });

  it('fills a frame with as much of its picture as fits, and never stretches it', async () => {
    const square = { ...newFrame(page, 'rect'), x: 0, y: 0, width: 1080, height: 1080 };
    // The frame's own shape as the picture's: all of it.
    const whole = await png([frameFilled(square, picture)]);
    expect(await rgb(whole, 20, 20)).toEqual([...GREEN]);
    expect(await rgb(whole, 135, 135)).toEqual([...BLUE]);
    expect(await rgb(whole, 135, 50)).toEqual([...GREEN]);
    // Twice as wide as tall: the picture's middle band, so the blue square reaches the frame's top and bottom
    // and is still a square. Stretched, it would stop a quarter of the way in from each.
    const wide = await png([frameFilled({ ...square, y: 270, height: 540 }, picture)]);
    expect(await rgb(wide, 135, 72)).toEqual([...BLUE]);
    expect(await rgb(wide, 135, 198)).toEqual([...BLUE]);
    expect(await rgb(wide, 40, 135)).toEqual([...GREEN]);
    expect(await rgb(wide, 230, 135)).toEqual([...GREEN]);
    expect(await count(wide, { left: 0, top: 68, width: 270, height: 134 }, BLUE)).toBeGreaterThan(
      134 * 130,
    );
    expect(await count(wide, { left: 0, top: 68, width: 270, height: 134 }, BLUE)).toBeLessThan(
      134 * 140,
    );
    // Outside the frame, the page.
    expect(await rgb(wide, 135, 30)).toEqual([...ORANGE]);
    // Twice as tall as wide: the picture's middle upright band.
    const tall = await png([frameFilled({ ...square, x: 270, width: 540 }, picture)]);
    expect(await rgb(tall, 72, 135)).toEqual([...BLUE]);
    expect(await rgb(tall, 198, 135)).toEqual([...BLUE]);
    expect(await rgb(tall, 135, 40)).toEqual([...GREEN]);
  });

  it('shows the part chosen, in the frame’s own shape', async () => {
    const frame = { ...newFrame(page, 'rect'), x: 0, y: 0, width: 1080, height: 1080 };
    // The picture's top left quarter: green, with the blue square's corner in its far corner.
    const part = frameCropped({ x: 0, y: 0, width: 0.5, height: 0.5 });
    const drawn = await png([{ ...frameFilled(frame, picture), ...part }]);
    expect(await rgb(drawn, 60, 60)).toEqual([...GREEN]);
    expect(await rgb(drawn, 200, 200)).toEqual([...BLUE]);
    expect(await rgb(drawn, 200, 60)).toEqual([...GREEN]);
  });

  it('cuts a frame’s picture to its shape, and a plain picture to a drawn shape too', async () => {
    const star = { ...newFrame(page, 'star'), x: 140, y: 140, width: 800, height: 800 };
    const framed = await png([frameFilled(star, picture)]);
    expect(await rgb(framed, 135, 135)).toEqual([...BLUE]);
    // Between two of the star's points, inside its box: the page.
    expect(await rgb(framed, 40, 40)).toEqual([...ORANGE]);
    expect(await rgb(framed, 230, 40)).toEqual([...ORANGE]);
    const plain: ImageLayer = {
      ...newImage(page, picture),
      x: 140,
      y: 140,
      width: 800,
      height: 800,
      frame: 'diamond',
    };
    const cut = await png([plain]);
    expect(await rgb(cut, 135, 135)).toEqual([...BLUE]);
    expect(await rgb(cut, 135, 60)).toEqual([...GREEN]);
    expect(await rgb(cut, 45, 45)).toEqual([...ORANGE]);
    expect(await rgb(cut, 225, 225)).toEqual([...ORANGE]);
  });

  it('draws a photo grid: a picture in one frame, the next still empty, the page between them', async () => {
    const [left, right] = newPhotoGrid(page, 'two-across', {
      x: 0,
      y: 0,
      width: 1080,
      height: 1080,
    });
    const drawn = await png([frameFilled(left!, picture), right!]);
    // The left frame is half as wide as tall: the picture's middle upright band, blue through its middle.
    expect(await rgb(drawn, 66, 135)).toEqual([...BLUE]);
    expect(await rgb(drawn, 66, 20)).toEqual([...GREEN]);
    expect(await rgb(drawn, 200, 135)).toEqual([...PALE]);
    // The gap between the two.
    expect(await rgb(drawn, 135, 135)).toEqual([...ORANGE]);
  });

  it('a see-through frame is still its picture, cut to its shape', async () => {
    const frame = {
      ...newFrame(page, 'ellipse'),
      x: 140,
      y: 140,
      width: 800,
      height: 800,
      opacity: 0.5,
    };
    const drawn = await png([frameFilled(frame, picture)]);
    // Half blue, half the orange page behind it.
    const [r, g, b] = await rgb(drawn, 135, 135);
    expect(r).toBeGreaterThan(110);
    expect(r).toBeLessThan(145);
    expect(g).toBeGreaterThan(95);
    expect(g).toBeLessThan(120);
    expect(b).toBeGreaterThan(115);
    expect(b).toBeLessThan(140);
    expect(await rgb(drawn, 40, 40)).toEqual([...ORANGE]);
  });
});

describe('charts', () => {
  const page = pageSizeOf(POST);
  const ORANGE = [226, 87, 43] as const;
  const WHITE = [255, 255, 255] as const;
  const INK = [26, 29, 35] as const;
  const whole = { left: 0, top: 0, width: 1080, height: 1080 };
  const box = { left: 240, top: 340, width: 600, height: 400 };

  /** One chart on a white page: in the middle, 600 by 400, with its starting numbers and no words, unless said. */
  const one = (kind: ChartKind, over: Partial<ChartLayer> = {}): DesignDoc =>
    withLayer(blankDoc(), {
      ...newChart(page, kind, { color: '#e2572b', font: 'Poppins' }),
      x: box.left,
      y: box.top,
      width: box.width,
      height: box.height,
      names: false,
      numbers: false,
      ...over,
    });
  const png = async (doc: DesignDoc, scale = 1): Promise<Buffer> =>
    (await drawPages({ doc, page, scale, type: 'image/png' }, deps()))[0]!.bytes;

  it('draws columns in its color, each as tall as its number, in its box and nowhere else', async () => {
    const drawn = await png(one('column'));
    // Spring 24, Summer 38, Fall 30, Winter 16, against a ruler to 40: four columns 96 wide in a box 400 tall.
    const inked = await count(drawn, box, ORANGE);
    const tall = (24 + 38 + 30 + 16) / 40;
    expect(inked).toBeGreaterThan(96 * 400 * tall * 0.93);
    expect(inked).toBeLessThan(96 * 400 * tall * 1.01);
    expect(await count(drawn, whole, ORANGE)).toBe(inked);
    // Summer's column reaches nearly to the top; Winter's is short, and the page shows above it.
    expect((await pixel(drawn, 240 + 225, 340 + 60)).slice(0, 3)).toEqual([...ORANGE]);
    expect((await pixel(drawn, 240 + 525, 340 + 300)).slice(0, 3)).toEqual([...ORANGE]);
    const above = await pixel(drawn, 240 + 525, 340 + 60);
    expect(above[0]).toBeGreaterThan(245);
    expect(above[2]).toBeGreaterThan(245);
  });

  it('writes its names and numbers in its ink and its font, and leaves them off when they’re hidden', async () => {
    // The bottom of the box is where the names go, under the columns.
    const names = { left: 240, top: 340 + 345, width: 600, height: 55 };
    const bare = await png(one('column'));
    expect(await count(bare, whole, INK, 30)).toBe(0);
    const worded = await png(one('column', { names: true, numbers: true }));
    expect(await count(worded, names, INK, 30)).toBeGreaterThan(400);
    // And its numbers over the columns: Summer's 38 sits above the tallest.
    const over = { left: 240 + 150, top: 340, width: 150, height: 60 };
    expect(await count(worded, over, INK, 30)).toBeGreaterThan(60);
    // In another color when it's said.
    const white = await png(
      withBackground(one('column', { names: true, numbers: true, ink: '#ffffff' }), '#101828'),
    );
    expect(await count(white, names, WHITE, 8)).toBeGreaterThan(400);
  });

  it('draws a pie as a whole circle of slices: the first in its color, the rest paler', async () => {
    const drawn = await png(one('pie'));
    // With no list beside it, the pie is in the middle of its box, 400 across.
    const r = 200;
    const blank = await count(drawn, box, WHITE, 2);
    const inked = 600 * 400 - blank;
    expect(inked).toBeGreaterThan(Math.PI * r * r * 0.96);
    expect(inked).toBeLessThan(Math.PI * r * r * 1.01);
    // Up and to the right of the middle is the first slice; left of it, a paler one.
    expect((await pixel(drawn, 540 + 100, 540 - 100)).slice(0, 3)).toEqual([...ORANGE]);
    const [pr, pg, pb] = await pixel(drawn, 540 - 100, 540 - 60);
    expect(pr).toBeGreaterThanOrEqual(ORANGE[0]);
    expect(pg).toBeGreaterThan(ORANGE[1] + 30);
    expect(pb).toBeGreaterThan(ORANGE[2] + 30);
    expect(pb).toBeLessThan(250);
    // The box's corners are the page.
    expect((await pixel(drawn, 245, 345)).slice(0, 3)).toEqual([...WHITE]);
    // A donut is the same with its middle left to the page.
    const donut = await png(one('donut'));
    expect((await pixel(donut, 540 + 30, 540 - 30)).slice(0, 3)).toEqual([...WHITE]);
    expect((await pixel(donut, 540 + 115, 540 - 115)).slice(0, 3)).toEqual([...ORANGE]);
  });

  it('fills a progress bar as far as its number, over a faint track the whole way', async () => {
    const bar = { left: 240, top: 480, width: 600, height: 120 };
    const drawn = await png(
      one('progress', { x: bar.left, y: bar.top, width: bar.width, height: bar.height }),
    );
    // 72 out of 100: solid for 432 of its 600, then the track, which is the same color a good deal fainter.
    expect((await pixel(drawn, 240 + 200, 540)).slice(0, 3)).toEqual([...ORANGE]);
    expect((await pixel(drawn, 240 + 400, 540)).slice(0, 3)).toEqual([...ORANGE]);
    const [tr, tg, tb] = await pixel(drawn, 240 + 520, 540);
    expect(tr).toBeGreaterThan(244);
    expect(tg).toBeGreaterThan(215);
    expect(tg).toBeLessThan(235);
    expect(tb).toBeGreaterThan(205);
    expect(tb).toBeLessThan(228);
    // Half as much is half as long.
    const half = await png(
      one('progress', {
        x: bar.left,
        y: bar.top,
        width: bar.width,
        height: bar.height,
        data: [{ label: '', value: 36 }],
      }),
    );
    const full = await count(drawn, bar, ORANGE);
    const less = await count(half, bar, ORANGE);
    expect(less / full).toBeGreaterThan(0.46);
    expect(less / full).toBeLessThan(0.54);
  });

  it('fills as many dots as its number says, of as many as it’s out of', async () => {
    const strip = { left: 240, top: 490, width: 600, height: 100 };
    const dots = (value: number) =>
      png(
        one('dots', {
          x: strip.left,
          y: strip.top,
          width: strip.width,
          height: strip.height,
          data: [{ label: '', value }],
          of: 10,
        }),
      );
    const nine = await count(await dots(9), strip, ORANGE);
    const three = await count(await dots(3), strip, ORANGE);
    expect(nine).toBeGreaterThan(0);
    expect(three / nine).toBeGreaterThan(0.31);
    expect(three / nine).toBeLessThan(0.36);
    expect(await count(await dots(0), strip, ORANGE)).toBe(0);
  });

  it('turns with its box', async () => {
    // Turned half way round about its top left corner, its columns are above and left of it, hanging down.
    const drawn = await png(one('column', { x: 840, y: 740, rotation: 180 }));
    const inked = await count(drawn, box, ORANGE);
    expect(inked).toBeGreaterThan(96 * 400 * 2.7 * 0.93);
    expect(await count(drawn, whole, ORANGE)).toBe(inked);
    // Summer's column, now second from the right, reaches nearly to the bottom of the box.
    expect((await pixel(drawn, 840 - 225, 740 - 60)).slice(0, 3)).toEqual([...ORANGE]);
  });

  it('draws every kind of chart, each with something to show', async () => {
    for (const kind of CHART_KINDS) {
      const l = { ...newChart(page, kind, { color: '#e2572b', font: 'Poppins' }) };
      const drawn = await png(withLayer(blankDoc(), l), 0.25);
      const blank = await count(drawn, { left: 0, top: 0, width: 270, height: 270 }, WHITE, 0);
      expect(270 * 270 - blank, kind).toBeGreaterThan(200);
    }
  });
});

describe('tables', () => {
  const page = pageSizeOf(POST);
  const BLUE = [29, 78, 216] as const;
  const WHITE = [255, 255, 255] as const;
  const INK = [26, 29, 35] as const;
  const whole = { left: 0, top: 0, width: 1080, height: 1080 };
  const PRICES = [
    ['Service', 'What you get', 'Price'],
    ['Mowing', 'Front and back', '$45'],
    ['Edging', 'Along the walk', '$15'],
  ];
  // Words 30 tall: a row of one line is 63.6 tall, so three rows are 190.8.
  const ROW = 63.6;
  const top = { left: 140, top: 300, width: 800, height: 63 };
  const rest = { left: 140, top: 365, width: 800, height: 126 };

  /** One table on a white page: three rows of three, 800 wide from (140, 300), as tall as its words need. */
  const one = (over: Partial<TableLayer> = {}, look: TableLookKey = 'band'): DesignDoc =>
    withLayer(blankDoc(), {
      ...newTable(page, look, { color: '#1d4ed8', font: 'Poppins', cells: PRICES }),
      x: 140,
      y: 300,
      width: 800,
      height: 191,
      size: 30,
      ...over,
    });
  const png = async (doc: DesignDoc, scale = 1): Promise<Buffer> =>
    (await drawPages({ doc, page, scale, type: 'image/png' }, deps()))[0]!.bytes;

  it('draws its heading as a band of its color with white words on it, and its other rows in ink', async () => {
    const drawn = await png(one());
    const band = await count(drawn, top, BLUE);
    expect(band).toBeGreaterThan(800 * 63 * 0.8);
    expect(band).toBeLessThan(800 * 63);
    // The band is the only thing in its color, and it's in the top row and nowhere else.
    expect(await count(drawn, whole, BLUE)).toBe(band);
    expect(await count(drawn, top, WHITE, 8)).toBeGreaterThan(1500);
    expect(await count(drawn, top, INK, 30)).toBe(0);
    // Under it, the words are in the table's ink, on the page.
    expect(await count(drawn, rest, INK, 30)).toBeGreaterThan(2500);
    expect((await pixel(drawn, 145, 400)).slice(0, 3)).toEqual([...WHITE]);
    // On a pale color white wouldn't read, so the heading's words are the table's ink there too.
    const pale = await png(one({ color: '#ffe066' }));
    expect(await count(pale, top, INK, 30)).toBeGreaterThan(1500);
    // And nothing is drawn past its last row.
    const under = { left: 0, top: 300 + 194, width: 1080, height: 300 };
    expect(await count(drawn, under, WHITE, 0)).toBe(1080 * 300);
  });

  it('is never shorter than its words: told to be shorter, it still shows every row', async () => {
    const drawn = await png(one({ height: 10 }));
    expect(await count(drawn, top, BLUE)).toBeGreaterThan(800 * 63 * 0.8);
    const last = { left: 140, top: Math.round(300 + ROW * 2) + 2, width: 800, height: 58 };
    expect(await count(drawn, last, INK, 30)).toBeGreaterThan(900);
  });

  it('given more room than its words need, its rows share it', async () => {
    // Twice as tall: every row is, so the band is too.
    const drawn = await png(one({ height: 382 }));
    const band = { left: 140, top: 300, width: 800, height: 127 };
    expect(await count(drawn, band, BLUE)).toBeGreaterThan(800 * 127 * 0.88);
    expect(await count(drawn, whole, BLUE)).toBe(await count(drawn, band, BLUE));
    // Its words sit in the middle of their taller rows: the last row's are well down the page.
    const last = { left: 140, top: 300 + 280, width: 800, height: 80 };
    expect(await count(drawn, last, INK, 30)).toBeGreaterThan(900);
  });

  it('tints every other row when it’s striped, and leaves the rows between to the page', async () => {
    const more = [...PRICES, ['Hedges', 'Up to 6 ft', '$60']];
    const drawn = await png(
      one({ cells: more, height: 255, header: 'none', lines: 'none', stripes: true }),
    );
    // With no heading, the second and the fourth rows are tinted: the table's color, a good deal paler.
    for (const row of [1, 3]) {
      const [r, g, b] = await pixel(drawn, 145, Math.round(300 + ROW * row + 8));
      expect(r).toBeGreaterThan(218);
      expect(r).toBeLessThan(238);
      expect(g).toBeGreaterThan(224);
      expect(g).toBeLessThan(244);
      expect(b).toBeGreaterThan(244);
    }
    for (const row of [0, 2])
      expect((await pixel(drawn, 145, Math.round(300 + ROW * row + 8))).slice(0, 3)).toEqual([
        ...WHITE,
      ]);
  });

  it('draws a line round every cell in a grid, and none when it has no lines', async () => {
    const bare = await png(one({ header: 'none', lines: 'none' }));
    const grid = await png(one({ header: 'none', lines: 'grid' }));
    // Its left edge, between the rows' words and clear of them: a firm line down it in a grid, the page without.
    const edge = { left: 140, top: 300, width: 2, height: 190 };
    expect(await count(bare, edge, WHITE, 0)).toBe(2 * 190);
    expect(await count(grid, edge, WHITE, 0)).toBeLessThan(2 * 190 * 0.2);
    // And a fainter one under each row, right across.
    const under = { left: 160, top: Math.round(300 + ROW) - 2, width: 760, height: 4 };
    expect(await count(bare, under, WHITE, 0)).toBe(760 * 4);
    expect(await count(grid, under, WHITE, 0)).toBeLessThan(760 * 3);
  });

  it('lines a column up where it’s told: prices on the right', async () => {
    // The last 60 across of the table, less the room a cell keeps round its words.
    const right = { left: 940 - 60, top: 365, width: 40, height: 126 };
    const left = await png(one({ lines: 'none' }));
    expect(await count(left, right, WHITE, 0)).toBe(40 * 126);
    const lined = await png(one({ lines: 'none', aligns: ['left', 'left', 'right'] }));
    expect(await count(lined, right, INK, 30)).toBeGreaterThan(150);
  });

  it('turns with its box', async () => {
    // Turned half way round about its top left corner, it's above and left of it, its band at the bottom.
    const drawn = await png(one({ x: 940, y: 491, rotation: 180 }));
    const band = { left: 140, top: 491 - 63, width: 800, height: 63 };
    const inked = await count(drawn, band, BLUE);
    expect(inked).toBeGreaterThan(800 * 63 * 0.8);
    expect(await count(drawn, whole, BLUE)).toBe(inked);
  });

  it('draws every ready-made table, each with something to show', async () => {
    for (const look of TABLE_LOOK_KEYS) {
      const l = newTable(page, look, { color: '#1d4ed8', font: 'Poppins' });
      const drawn = await png(withLayer(blankDoc(), l), 0.25);
      const blank = await count(drawn, { left: 0, top: 0, width: 270, height: 270 }, WHITE, 0);
      expect(270 * 270 - blank, look).toBeGreaterThan(200);
    }
  });
});

describe('a design as a PDF', () => {
  it('has a page for each page, at its real size', async () => {
    const page = pageSizeOf(CARD);
    let doc = withBackground(blankDoc(), '#1a1d23');
    doc = withLayer(
      doc,
      newText(page, 'heading', { text: 'Bayou Plumbing', font: 'Poppins', color: '#ffffff' }),
    );
    doc = withPage(doc, newPage(doc.pages[0]));
    const pdf = await drawPdf({ name: 'Business card', doc, size: CARD, page }, deps());
    expect(pdf.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    const read = await PDFDocument.load(pdf);
    expect(read.getTitle()).toBe('Business card');
    expect(read.getPageCount()).toBe(2);
    // 3.5 × 2 inches, in points.
    expect(read.getPage(0).getSize()).toEqual({ width: 252, height: 144 });
  });

  it('gives a page of another size its own size in the file', async () => {
    const page = pageSizeOf(CARD);
    let doc = withBackground(blankDoc(), '#1a1d23');
    // A postcard after the card: 6 × 4 inches.
    const postcard = { sizeKey: 'postcard', unit: 'in' as const, width: 6, height: 4 };
    doc = withPage(doc, { ...newPage(doc.pages[0]), size: postcard });
    const pdf = await drawPdf({ name: 'Card and postcard', doc, size: CARD, page }, deps());
    const read = await PDFDocument.load(pdf);
    expect(read.getPage(0).getSize()).toEqual({ width: 252, height: 144 });
    expect(read.getPage(1).getSize()).toEqual({ width: 432, height: 288 });
    // And as a picture, each page is its own shape: the postcard at 96 units an inch.
    const drawn = await drawPages({ doc, page, scale: 1, type: 'image/png' }, deps());
    expect(drawn.map((d) => [d.width, d.height])).toEqual([
      [336, 192],
      [576, 384],
    ]);
  });

  it('with a print shop’s edges, says where the cut is', async () => {
    // The same writer the browser's Download hands over, on a picture already run past the cut.
    const picture = await sharp({
      create: { width: 90, height: 54, channels: 3, background: '#e2572b' },
    })
      .jpeg()
      .toBuffer();
    const pdf = await designPdf((await import('pdf-lib')) as unknown as PdfWriter, {
      name: 'Business card',
      size: CARD,
      pages: [{ bytes: picture, type: 'image/jpeg' }],
      edges: true,
    });
    const page = (await PDFDocument.load(pdf)).getPage(0);
    // An eighth of an inch of picture past the cut and a quarter inch for the marks, on every side.
    expect(page.getSize()).toEqual({ width: 252 + 54, height: 144 + 54 });
    expect(page.getTrimBox()).toEqual({ x: 27, y: 27, width: 252, height: 144 });
    expect(page.getBleedBox()).toEqual({ x: 18, y: 18, width: 270, height: 162 });
  });
});

describe('a page on a product', () => {
  const ORANGE = [226, 87, 43] as const;
  const RED = [179, 38, 30] as const;
  /** The post on a product, half the scene's size: 800 by 600. */
  const on = (mockup: MockupAsk) =>
    drawOnProduct(
      {
        doc: post(),
        page: pageSizeOf(POST),
        pageNo: 0,
        pageScale: mockupPictureSide(mockup, 1080, 1080, 0.5) / 1080,
        mockup,
        scale: 0.5,
      },
      deps(),
    );
  const all = { left: 0, top: 0, width: MOCKUP_WIDE / 2, height: MOCKUP_TALL / 2 };

  it('is drawn on every product, where the design is said to go', async () => {
    for (const product of MOCKUP_KEYS) {
      const bytes = await on({ product });
      expect(await sharp(bytes).metadata()).toMatchObject({
        format: 'png',
        width: 800,
        height: 600,
      });
      // The post's own orange is on it: a little paler on cloth, a little darker in a fold.
      expect(await count(bytes, all, ORANGE, 45)).toBeGreaterThan(3000);
      // The mug's place is measured round it: its print is where the mug is, which the count above saw.
      if (product === 'mug') continue;
      const { design } = mockupPlace({ product }, 1080, 1080);
      const box = {
        left: Math.ceil(design.x / 2) + 8,
        top: Math.ceil(design.y / 2) + 8,
        width: Math.floor(design.width / 2) - 16,
        height: Math.floor(design.height / 2) - 16,
      };
      // Most of the box is the page's orange (the rest is its blue square and its heading)…
      expect(await count(bytes, box, ORANGE, 45)).toBeGreaterThan(box.width * box.height * 0.5);
    }
  }, 60_000);

  it('is drawn smaller at a smaller size', async () => {
    const big = await count(await on({ product: 'truck-door', size: 100 }), all, ORANGE, 45);
    const small = await count(await on({ product: 'truck-door', size: 50 }), all, ORANGE, 45);
    expect(small).toBeGreaterThan(big * 0.15);
    expect(small).toBeLessThan(big * 0.35);
  });

  it('draws the product in the color asked for, and leaves the room as it was', async () => {
    const white = await on({ product: 'shirt' });
    const red = await on({ product: 'shirt', color: '#b3261e' });
    expect(await count(white, all, RED, 40)).toBeLessThan(200);
    expect(await count(red, all, RED, 40)).toBeGreaterThan(20_000);
    // The wall behind it is the same wall.
    expect(await pixel(red, 6, 6)).toEqual(await pixel(white, 6, 6));
    // And the design is still on it.
    expect(await count(red, all, ORANGE, 45)).toBeGreaterThan(3000);
  });
});

describe('how big the worker draws', () => {
  it('draws a small design as sharp as a download, and holds a big one to fewer pixels', () => {
    expect(workerSizeOf(CARD).scale).toBe(downloadSizeOf(CARD).scale);
    expect(workerSizeOf(POST)).toMatchObject({ scale: 1, width: 1080, height: 1080 });
    const poster = workerSizeOf({ unit: 'in', width: 18, height: 24 });
    expect(poster.width * poster.height).toBeLessThanOrEqual(8_000_000 * 1.001);
    expect(poster.scale).toBeLessThan(downloadSizeOf({ unit: 'in', width: 18, height: 24 }).scale);
  });
});
