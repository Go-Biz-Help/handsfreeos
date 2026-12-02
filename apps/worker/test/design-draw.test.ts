/**
 * Drawing a design in the worker (apps/worker/src/addons/design/draw.ts): the same drawing code as the editor, on the
 * worker's own canvas. Each page comes out as a picture of the right size, in its own colors, with its words drawn; a
 * see-through PNG leaves the page's color out; a PDF has a page for each page, at its real size, and says where a
 * print shop cuts; and a picture that isn't the business's own is never read. No database, and no network: fonts come from the files the worker ships.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { PDFDocument } from 'pdf-lib';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { blankDoc, type DesignDoc } from '@hfos/core/addons/design/doc';
import { designPdf, type PdfWriter } from '@hfos/core/addons/design/pdf';
import { downloadSizeOf, pageSizeOf, workerSizeOf } from '@hfos/core/addons/design/sizes';
import { STARTERS, starterDoc, starterSize } from '@hfos/core/addons/design/starters/index';
import {
  newPage,
  newShape,
  newText,
  withBackground,
  withLayer,
  withPage,
} from '@hfos/core/addons/design/things';
import { drawPages, drawPdf, type DrawDeps, type FontSource } from '../src/addons/design/draw';

const WS = '11111111-1111-4111-8111-111111111111';
const req = createRequire(import.meta.url);

/** Poppins from the files the worker ships, whichever font is asked for: enough to draw words with. */
const shipped: FontSource = async (face) => {
  const weight = [400, 600, 700].includes(face.weight) ? face.weight : 400;
  return readFileSync(
    req.resolve(`@fontsource/poppins/files/poppins-latin-${weight}-normal.woff2`),
  );
};

const deps = (download?: DrawDeps['store']['download']): DrawDeps => ({
  workspaceId: WS,
  fonts: shipped,
  store: {
    download:
      download ??
      (async () => {
        throw new Error('no picture was expected');
      }),
  },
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
    const { scale } = workerSizeOf(CARD);
    const pdf = await drawPdf({ name: 'Business card', doc, size: CARD, page, scale }, deps());
    expect(pdf.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    const read = await PDFDocument.load(pdf);
    expect(read.getTitle()).toBe('Business card');
    expect(read.getPageCount()).toBe(2);
    // 3.5 × 2 inches, in points.
    expect(read.getPage(0).getSize()).toEqual({ width: 252, height: 144 });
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

describe('how big the worker draws', () => {
  it('draws a small design as sharp as a download, and holds a big one to fewer pixels', () => {
    expect(workerSizeOf(CARD).scale).toBe(downloadSizeOf(CARD).scale);
    expect(workerSizeOf(POST)).toMatchObject({ scale: 1, width: 1080, height: 1080 });
    const poster = workerSizeOf({ unit: 'in', width: 18, height: 24 });
    expect(poster.width * poster.height).toBeLessThanOrEqual(8_000_000 * 1.001);
    expect(poster.scale).toBeLessThan(downloadSizeOf({ unit: 'in', width: 18, height: 24 }).scale);
  });
});
