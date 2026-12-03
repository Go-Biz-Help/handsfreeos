/**
 * Change size, and pages of different sizes (docs/designstudio.md, "Change size" and "Pages of different sizes"),
 * with no database. What's checked is what a person would notice: a page keeps the size it was given whatever the
 * other pages do, a size change lays out only the pages it was asked of, each from the size it was, and everything
 * that reads a design (the Assistant, a PDF, a new page) goes by each page's own size.
 */
import { describe, expect, it } from 'vitest';
import { withBrand, type BrandKit } from '../../src/addons/design/brand';
import {
  blankDoc,
  DesignDoc,
  PageOwnSize,
  type DesignLayer,
  type DesignPage,
  type ShapeLayer,
} from '../../src/addons/design/doc';
import { designPdf, type PdfWriter } from '../../src/addons/design/pdf';
import { wordsBoxes } from '../../src/addons/design/phone';
import {
  resizedDoc,
  sizingLeavesRoom,
  withPagesSized,
  withSizesSaid,
} from '../../src/addons/design/resize';
import type { DesignStep } from '../../src/addons/design/schemas';
import {
  pageSizeOf,
  pageSizeOn,
  sameMeasure,
  sameSizeKept,
  sizeOnPage,
  sizesOf,
  type DesignSizeKept,
} from '../../src/addons/design/sizes';
import { applySteps, outlineOf, type StepsContext } from '../../src/addons/design/steps';
import { copyOfPage, newPage, newText, withPage } from '../../src/addons/design/things';

const POST: DesignSizeKept = { sizeKey: 'post', unit: 'px', width: 1080, height: 1350 };
const SQUARE: DesignSizeKept = { sizeKey: 'square', unit: 'px', width: 1080, height: 1080 };
const STORY: DesignSizeKept = { sizeKey: 'story', unit: 'px', width: 1080, height: 1920 };
const FLYER: DesignSizeKept = { sizeKey: 'flyer', unit: 'in', width: 8.5, height: 11 };
const NEWSLETTER: DesignSizeKept = { sizeKey: 'newsletter', unit: 'in', width: 8.5, height: 11 };
const OWN: DesignSizeKept = { sizeKey: null, unit: 'in', width: 5, height: 7 };
const KIT: BrandKit = { color: '#e2572b', font: 'Poppins', logo: null };

const rect = (id: string, at: Partial<ShapeLayer> = {}): ShapeLayer => ({
  rotation: 0,
  opacity: 1,
  locked: false,
  id,
  kind: 'shape',
  shape: 'rect',
  x: 100,
  y: 100,
  width: 200,
  height: 100,
  fill: '#2d69d8',
  stroke: null,
  strokeWidth: 0,
  radius: 0,
  ...at,
});
const page = (id: string, layers: DesignLayer[], size?: DesignSizeKept): DesignPage => ({
  id,
  background: '#ffffff',
  layers,
  ...(size ? { size } : {}),
});
const drawing = (...pages: DesignPage[]): DesignDoc => DesignDoc.parse({ v: 1, pages });
const box = (d: DesignDoc, pageNo: number) => d.pages[pageNo]!.layers[0] as ShapeLayer;

describe('a page’s own size', () => {
  it('is a ready size or one typed in, kept with the page', () => {
    for (const size of [POST, STORY, FLYER, OWN])
      expect(PageOwnSize.safeParse(size).success, JSON.stringify(size)).toBe(true);
    const kept = drawing(page('pageone00001', [], STORY), page('pagetwo00001', []));
    expect(kept.pages[0]!.size).toEqual(STORY);
    // A page that says none is the design's: nothing is written on it.
    expect('size' in kept.pages[1]!).toBe(false);
  });

  it('refuses a ready size that isn’t that size, and one too small or too big to draw', () => {
    const said = (size: unknown) => PageOwnSize.safeParse(size).error?.issues[0]?.message ?? null;
    expect(said({ ...STORY, height: 1900 })).toContain('ready size');
    expect(said({ sizeKey: 'banner', unit: 'px', width: 1080, height: 1080 })).toContain('ready');
    expect(said({ sizeKey: null, unit: 'px', width: 50, height: 800 })).toBe(
      'Type a width from 100 to 5,000 pixels.',
    );
    expect(said({ sizeKey: null, unit: 'in', width: 8.5, height: 60 })).toBe(
      'Type a height from 1 to 48 inches.',
    );
  });

  it('is the design’s for a page that says none', () => {
    const d = drawing(page('pageone00001', []), page('pagetwo00001', [], STORY));
    expect(sizeOnPage(d.pages[0], POST)).toEqual(POST);
    expect(sizeOnPage(d.pages[1], POST)).toEqual(STORY);
    expect(pageSizeOn(d.pages[0], pageSizeOf(FLYER))).toEqual({ width: 816, height: 1056 });
    expect(pageSizeOn(d.pages[1], pageSizeOf(FLYER))).toEqual({ width: 1080, height: 1920 });
    expect(sizesOf(d.pages, POST)).toEqual([POST, STORY]);
    expect(sizesOf(drawing(page('pageone00001', [])).pages, POST)).toEqual([POST]);
  });

  it('tells the same page from the same name', () => {
    expect(sameMeasure(FLYER, NEWSLETTER)).toBe(true);
    expect(sameSizeKept(FLYER, NEWSLETTER)).toBe(false);
    expect(sameSizeKept(FLYER, { ...FLYER })).toBe(true);
    // 8.5 inches and 816 pixels make the same page in the editor, measured two ways.
    expect(sameMeasure(FLYER, { unit: 'px', width: 816, height: 1056 })).toBe(false);
  });

  it('goes with a new page and a copied one', () => {
    const story = page('pageone00001', [rect('boxone000001')], STORY);
    expect(newPage(story).size).toEqual(STORY);
    expect(copyOfPage(story).size).toEqual(STORY);
    expect('size' in newPage(page('pageone00001', []))).toBe(false);
    expect('size' in newPage()).toBe(false);
  });
});

describe('every page saying its size', () => {
  it('writes the design’s size on the pages that say none, and leaves the rest', () => {
    const d = drawing(page('pageone00001', []), page('pagetwo00001', [], STORY));
    const said = withSizesSaid(d, POST);
    expect(said.pages.map((p) => p.size)).toEqual([POST, STORY]);
    expect(said.pages[1]).toBe(d.pages[1]);
    expect(DesignDoc.safeParse(said).success).toBe(true);
    // Nothing to write: the very same drawing, so nothing reads as changed.
    expect(withSizesSaid(said, SQUARE)).toBe(said);
  });

  it('keeps only what a size is: nothing else of whatever said it', () => {
    const row = { ...POST, name: 'Spring post', revision: 4 } as DesignSizeKept;
    expect(withSizesSaid(drawing(page('pageone00001', [])), row).pages[0]!.size).toEqual(POST);
  });
});

describe('Change size', () => {
  const two = () =>
    drawing(
      page('pageone00001', [rect('boxone000001')]),
      page('pagetwo00001', [rect('boxtwo000001')], STORY),
    );

  it('makes every page the new size, each laid out from the size it was', () => {
    const sized = withPagesSized(two(), POST, SQUARE);
    expect(sized.pages.map((p) => p.size)).toEqual([SQUARE, SQUARE]);
    // A post made a square is 0.8 of itself, set in the middle; a story made a square is 0.5625 of itself.
    expect(box(sized, 0)).toMatchObject({ x: 188, y: 80, width: 160, height: 80 });
    expect(box(sized, 1)).toMatchObject({ x: 292.5, y: 56.25, width: 112.5, height: 56.25 });
    expect(DesignDoc.safeParse(sized).success).toBe(true);
  });

  it('makes only one page the new size, and the others say the size they were', () => {
    const d = two();
    const sized = withPagesSized(d, POST, SQUARE, 1);
    expect(sized.pages.map((p) => p.size)).toEqual([POST, SQUARE]);
    expect(box(sized, 0)).toEqual(box(d, 0));
    expect(box(sized, 1)).toMatchObject({ x: 292.5, y: 56.25, width: 112.5, height: 56.25 });
    // The first page: what the design's row will say.
    expect(withPagesSized(d, POST, FLYER, 0).pages.map((p) => p.size)).toEqual([FLYER, STORY]);
  });

  it('changes nothing where a page is that size already', () => {
    const said = withSizesSaid(two(), POST);
    expect(withPagesSized(said, POST, POST, 0)).toBe(said);
    expect(withPagesSized(said, POST, STORY, 1)).toBe(said);
    // Every page asked of, one already there: only the other is laid out again.
    const sized = withPagesSized(said, POST, STORY);
    expect(sized.pages[1]).toBe(said.pages[1]);
    expect(sized.pages[0]!.size).toEqual(STORY);
  });

  it('gives a page the same size under another name without moving a thing', () => {
    const d = drawing(page('pageone00001', [rect('boxone000001')], FLYER));
    const named = withPagesSized(d, FLYER, NEWSLETTER);
    expect(named.pages[0]!.size).toEqual(NEWSLETTER);
    expect(named.pages[0]!.layers).toBe(d.pages[0]!.layers);
  });

  it('turns a post into a page to print, measured in inches', () => {
    const sized = withPagesSized(drawing(page('pageone00001', [rect('boxone000001')])), POST, OWN);
    expect(sized.pages[0]!.size).toEqual(OWN);
    // 1080 × 1350 onto 480 × 672 units: 4/9 of itself, set in the middle top to bottom.
    const k = 480 / 1080;
    expect(box(sized, 0).width).toBeCloseTo(200 * k, 1);
    expect(box(sized, 0).x).toBeCloseTo(100 * k, 1);
    expect(box(sized, 0).y).toBeCloseTo((672 - 1350 * k) / 2 + 100 * k, 1);
  });

  it('says when a page will be left with room to use', () => {
    const d = two();
    expect(sizingLeavesRoom(d, POST, SQUARE)).toBe(true);
    // Only the post is asked of: a post fills a square well enough.
    expect(sizingLeavesRoom(d, POST, SQUARE, 0)).toBe(false);
    expect(sizingLeavesRoom(d, POST, SQUARE, 1)).toBe(true);
    // A page with nothing on it has nothing to move, so it never says so.
    const bare = drawing(page('pagebare1', []), page('pagebare2', [], STORY));
    expect(sizingLeavesRoom(bare, POST, SQUARE)).toBe(false);
  });

  it('a copy in another size has pages all that size, each laid out from its own', () => {
    const d = two();
    const copy = resizedDoc(d, pageSizeOf(POST), pageSizeOf(SQUARE));
    expect(copy.pages.every((p) => !('size' in p))).toBe(true);
    expect(box(copy, 0)).toMatchObject({ x: 188, y: 80, width: 160, height: 80 });
    expect(box(copy, 1)).toMatchObject({ x: 292.5, y: 56.25, width: 112.5, height: 56.25 });
    // A copy the design's own size still has the page of another size to lay out.
    const same = resizedDoc(d, pageSizeOf(POST), pageSizeOf(POST));
    expect(box(same, 0)).toEqual(box(d, 0));
    expect(box(same, 1).width).toBeCloseTo(200 * (1350 / 1920), 1);
  });
});

describe('what reads a design goes by each page’s size', () => {
  const ctx = (): StepsContext => ({ page: pageSizeOf(POST), kit: KIT, pictures: new Map() });
  const step = (s: DesignStep): DesignStep => s;
  const two = () => drawing(page('pageone00001', []), page('pagetwo00001', [], SQUARE));

  it('the Assistant puts a new thing in the middle of the page it’s for', () => {
    const done = applySteps(two(), ctx(), [
      step({ do: 'add_shape', shape: 'rect', page: 1 }),
      step({ do: 'add_shape', shape: 'rect', page: 2 }),
    ]);
    const [onPost, onSquare] = [box(done.doc, 0), box(done.doc, 1)];
    expect(onPost.y + onPost.height / 2).toBeCloseTo(1350 / 2, 0);
    expect(onSquare.y + onSquare.height / 2).toBeCloseTo(1080 / 2, 0);
  });

  it('the Assistant lines a thing up with its own page', () => {
    const d = drawing(
      page('pageone00001', [rect('boxone000001')]),
      page('pagetwo00001', [rect('boxtwo000001')], STORY),
    );
    const done = applySteps(d, ctx(), [
      step({ do: 'change', thingId: 'boxone000001', lineUp: 'bottom' }),
      step({ do: 'change', thingId: 'boxtwo000001', lineUp: 'bottom' }),
    ]);
    expect(box(done.doc, 0).y).toBe(1250);
    expect(box(done.doc, 1).y).toBe(1820);
  });

  it('a page the Assistant adds is the size of the page it comes after', () => {
    const done = applySteps(two(), ctx(), [step({ do: 'add_page', page: 2 })]);
    expect(done.doc.pages.map((p) => p.size)).toEqual([undefined, SQUARE, SQUARE]);
  });

  it('the Assistant reads a page of another size with its size', () => {
    const read = outlineOf(two());
    expect(read[0]).toEqual({ page: 1, color: '#ffffff', things: [] });
    expect(read[1]).toEqual({
      page: 2,
      size: 'Square post · 1080 × 1080',
      width: 1080,
      height: 1080,
      color: '#ffffff',
      things: [],
    });
  });

  it('a new logo is fitted to the page it’s on', () => {
    const logo = { path: 'ws/logo.png', width: 4000, height: 1000 };
    const old = {
      rotation: 0,
      opacity: 1,
      locked: false,
      id: 'logoone00001',
      kind: 'image' as const,
      x: 40,
      y: 40,
      width: 120,
      height: 120,
      radius: 0,
      picture: { from: 'logo' as const, path: 'ws/old.png', width: 500, height: 500 },
      pictureFrom: 'brand' as const,
    };
    const card: DesignSizeKept = { sizeKey: 'card', unit: 'in', width: 3.5, height: 2 };
    const d = {
      v: 1 as const,
      pages: [
        page('pageone00001', [old]),
        page('pagetwo00001', [{ ...old, id: 'logotwo00001' }], card),
      ],
    };
    const now = withBrand(d, { ...KIT, logo }, pageSizeOf(POST));
    // The same area, in the new logo's shape: 240 × 60. It fits the post, and is held to 90% of the card's width.
    expect(now.pages[0]!.layers[0]).toMatchObject({ width: 240, height: 60 });
    expect(now.pages[1]!.layers[0]).toMatchObject({ width: 240, height: 60 });
    const wide = withBrand(
      d,
      { ...KIT, logo: { ...logo, width: 9000, height: 100 } },
      pageSizeOf(POST),
    );
    expect(wide.pages[1]!.layers[0]!.width).toBeCloseTo(336 * 0.9, 1);
    expect(wide.pages[0]!.layers[0]!.width).toBeCloseTo(972, 0);
  });

  it('the phone reads a page’s words as big or small for that page', () => {
    const big = newText(pageSizeOf(POST), 'heading', { text: 'Open house', font: 'Poppins' });
    const d = drawing(
      page('pageone00001', [{ ...big, id: 'wordsone0001' }]),
      page('pagetwo00001', [{ ...big, id: 'wordstwo0001', size: 30 }], {
        sizeKey: 'card',
        unit: 'in',
        width: 3.5,
        height: 2,
      }),
    );
    // 30 units is small on a post, and a headline on a business card (192 units tall).
    expect(wordsBoxes(d, 1, pageSizeOf(POST))[0]!.kind).toBe('heading');
    expect(
      wordsBoxes(
        drawing(page('pageone00001', [{ ...big, id: 'wordsone0001', size: 30 }])),
        0,
        pageSizeOf(POST),
      )[0]!.kind,
    ).toBe('body');
  });

  it('a PDF gives each page its own size', async () => {
    const sizes: [number, number][] = [];
    const writer = {
      rgb: () => ({}),
      PDFDocument: {
        create: async () => ({
          setTitle: () => undefined,
          setCreator: () => undefined,
          setProducer: () => undefined,
          embedJpg: async () => ({ width: 1, height: 1 }),
          embedPng: async () => ({ width: 1, height: 1 }),
          addPage: (size: [number, number]) => {
            sizes.push(size);
            return {
              drawImage: () => undefined,
              drawLine: () => undefined,
              setTrimBox: () => undefined,
              setBleedBox: () => undefined,
            };
          },
          save: async () => new Uint8Array([1]),
        }),
      },
    } as unknown as PdfWriter;
    const picture = { bytes: new Uint8Array([9]), type: 'image/jpeg' as const };
    await designPdf(writer, {
      name: 'Card and postcard',
      size: { unit: 'in', width: 3.5, height: 2 },
      pages: [picture, { ...picture, size: { unit: 'in', width: 6, height: 4 } }],
    });
    expect(sizes).toEqual([
      [252, 144],
      [432, 288],
    ]);
  });

  it('a page added to a blank design in the editor is that page’s size', () => {
    const d = withSizesSaid(blankDoc(), FLYER);
    const more = withPage(d, newPage(d.pages[0]), d.pages[0]!.id);
    expect(more.pages.map((p) => p.size)).toEqual([FLYER, FLYER]);
  });
});
