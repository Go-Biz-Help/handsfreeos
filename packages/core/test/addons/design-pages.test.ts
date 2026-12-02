/**
 * Design Studio's sums and words (docs/designstudio.md), with no database: the sizes a design can be and how big its
 * download comes out; what a drawing may hold; where things sit, line up and snap on the page; what new words,
 * shapes and pictures start as; putting things in front of and behind each other; a design's pages, added, copied,
 * moved and removed; how its PDF is laid out, with a print shop's edges; and what a file and a time are called.
 */
import { describe, expect, it } from 'vitest';
import {
  blankDoc,
  DESIGN_LIMITS,
  designColorOf,
  DesignDoc,
  designFontHref,
  fontsIn,
  layerName,
  nearestWeight,
  picturesIn,
  startingFont,
  wordsIn,
} from '../../src/addons/design/doc';
import {
  alignOnPage,
  newPictureBox,
  snapTo,
  turnedBox,
  zoomStep,
  zoomToFit,
  ZOOM_MAX,
  ZOOM_MIN,
} from '../../src/addons/design/layout';
import { designPdf, type PdfWriter } from '../../src/addons/design/pdf';
import {
  BLEED_UNITS,
  DESIGN_SIZES,
  designSizeOf,
  downloadSizeOf,
  DOWNLOAD_MAX_PIXELS,
  groupOf,
  measureWords,
  ownSizeProblem,
  pageSizeOf,
  pdfPageOf,
  sizeWords,
  tidyMeasure,
  WORKER_MAX_PIXELS,
  workerSizeOf,
} from '../../src/addons/design/sizes';
import {
  canAddPage,
  canMove,
  copyOfLayer,
  copyOfPage,
  newImage,
  newPage,
  newShape,
  newText,
  onePage,
  pageAt,
  pageIndexOf,
  withBackground,
  withLayer,
  withLayerChanged,
  withLayerMoved,
  withoutLayer,
  withoutPage,
  withPage,
  withPageMoved,
} from '../../src/addons/design/things';
import { agoWords, designFileName, DESIGN_WORDS } from '../../src/addons/design/words';

const LETTER = { width: 816, height: 1056 };
const ids = (doc: DesignDoc) => doc.pages[0]!.layers.map((l) => l.id);

describe('sizes', () => {
  it('offers ready sizes once each, with a newsletter and an email header among them', () => {
    const keys = DESIGN_SIZES.map((s) => s.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(designSizeOf('newsletter')).toMatchObject({ unit: 'in', width: 8.5, height: 11 });
    expect(designSizeOf('email')).toMatchObject({ unit: 'px', width: 1200, height: 600 });
    expect(designSizeOf('nope')).toBeNull();
    expect(designSizeOf(null)).toBeNull();
  });

  it('lays a printed design out at 96 units an inch, and a post at its own pixels', () => {
    expect(pageSizeOf({ unit: 'in', width: 8.5, height: 11 })).toEqual(LETTER);
    expect(pageSizeOf({ unit: 'px', width: 1080, height: 1350 })).toEqual({
      width: 1080,
      height: 1350,
    });
  });

  it('says a size the way people do', () => {
    expect(measureWords({ unit: 'in', width: 8.5, height: 11 })).toBe('8.5 × 11 in');
    expect(measureWords({ unit: 'px', width: 1080, height: 1350 })).toBe('1080 × 1350');
    expect(sizeWords({ sizeKey: 'flyer', unit: 'in', width: 8.5, height: 11 })).toBe(
      'Flyer · 8.5 × 11 in',
    );
    expect(sizeWords({ sizeKey: null, unit: 'px', width: 800, height: 400 })).toBe(
      'Your own size · 800 × 400',
    );
    expect(groupOf({ sizeKey: 'email', unit: 'px', width: 1200, height: 600 })).toBe('post');
    expect(groupOf({ sizeKey: null, unit: 'in', width: 5, height: 7 })).toBe('print');
  });

  it('keeps a size typed in inside what can be drawn, and says the way out', () => {
    expect(ownSizeProblem({ unit: 'in', width: 5, height: 7 })).toBeNull();
    expect(ownSizeProblem({ unit: 'in', width: 0.5, height: 7 })).toMatch(
      /width from 1 to 48 inch/,
    );
    expect(ownSizeProblem({ unit: 'px', width: 800, height: 9000 })).toMatch(
      /height from 100 to 5,000 pixels/,
    );
    expect(ownSizeProblem({ unit: 'px', width: Number.NaN, height: 800 })).toMatch(/width/);
    expect(tidyMeasure({ unit: 'in', width: 4.254, height: 11 }).width).toBe(4.25);
    expect(tidyMeasure({ unit: 'px', width: 800.6, height: 400 }).width).toBe(801);
  });

  it('downloads a post at its own pixels and print at 300 dots an inch, or as sharp as a browser can draw', () => {
    expect(downloadSizeOf({ unit: 'px', width: 1080, height: 1350 })).toEqual({
      scale: 1,
      dpi: null,
      width: 1080,
      height: 1350,
    });
    expect(downloadSizeOf({ unit: 'in', width: 8.5, height: 11 })).toMatchObject({
      dpi: 300,
      width: 2550,
      height: 3300,
    });
    const poster = downloadSizeOf({ unit: 'in', width: 18, height: 24 });
    expect(poster.dpi).toBeLessThan(300);
    expect(poster.dpi).toBeGreaterThanOrEqual(96);
    expect(poster.width * poster.height).toBeLessThanOrEqual(DOWNLOAD_MAX_PIXELS);
    // The biggest size anyone can type still comes out, at the editor's own sharpness.
    expect(downloadSizeOf({ unit: 'in', width: 48, height: 48 }).dpi).toBe(96);
  });
});

describe('a drawing', () => {
  const heading = () => newText(LETTER, 'heading', { text: 'Hello', font: 'Hanken Grotesk' });

  it('starts as one blank white page, and holds words, pictures and shapes', () => {
    const doc = blankDoc();
    expect(DesignDoc.safeParse(doc).success).toBe(true);
    const full = withLayer(
      withLayer(withLayer(doc, heading()), newShape(LETTER, 'ellipse', '#2d69d8')),
      newShape(LETTER, 'line', '#1a1d23'),
    );
    expect(DesignDoc.safeParse(full).success).toBe(true);
  });

  it('refuses two things with one id, a color that isn’t one, and a font name that isn’t one', () => {
    const one = heading();
    const twice = withLayer(withLayer(blankDoc(), one), one);
    expect(DesignDoc.safeParse(twice).success).toBe(false);
    const red = withLayer(blankDoc(), { ...one, color: 'red' });
    expect(DesignDoc.safeParse(red).success).toBe(false);
    const font = withLayer(blankDoc(), { ...one, font: 'Arial"; } body { display: none' });
    expect(DesignDoc.safeParse(font).success).toBe(false);
    const script = withLayer(blankDoc(), {
      ...newShape(LETTER, 'rect', '#2d69d8'),
      fill: 'url(javascript:alert(1))',
    });
    expect(DesignDoc.safeParse(script).success).toBe(false);
  });

  it('takes a picture only from Your pictures or the brand kit’s logo', () => {
    const b = '11111111-1111-4111-8111-111111111111';
    const p = '22222222-2222-4222-8222-222222222222';
    const image = (picture: unknown) =>
      withLayer(blankDoc(), {
        ...newImage(LETTER, { from: 'pictures', path: `${b}/${p}.webp`, width: 800, height: 600 }),
        picture,
      } as never);
    expect(
      DesignDoc.safeParse(
        image({ from: 'pictures', path: `${b}/${p}.webp`, width: 800, height: 600 }),
      ).success,
    ).toBe(true);
    expect(
      DesignDoc.safeParse(
        image({ from: 'logo', path: `${b}/logo/${p}.png`, width: 400, height: 400 }),
      ).success,
    ).toBe(true);
    for (const path of [
      'https://example.com/a.png',
      `../${b}/${p}.webp`,
      `${b}/${p}.svg`,
      `${b}/${p}.webp?x=1`,
    ])
      expect(
        DesignDoc.safeParse(image({ from: 'pictures', path, width: 800, height: 600 })).success,
        path,
      ).toBe(false);
  });

  it('tidies a typed color, and knows what’s written and used on it', () => {
    expect(designColorOf('E2572B')).toBe('#e2572b');
    expect(designColorOf(' #e53 ')).toBe('#ee5533');
    expect(designColorOf('tomato')).toBeNull();
    const b = '11111111-1111-4111-8111-111111111111';
    const picture = {
      from: 'pictures' as const,
      path: `${b}/22222222-2222-4222-8222-222222222222.webp`,
      width: 800,
      height: 600,
    };
    const doc = [
      heading(),
      { ...heading(), id: 'bodybodybody', text: '  Call\n us  today ', weight: 400 as const },
      { ...heading(), id: 'emptyempty12', text: '   ' },
      newImage(LETTER, picture),
      newShape(LETTER, 'ellipse', '#2d69d8'),
    ].reduce((d, l) => withLayer(d, l), blankDoc());
    // Front first, a box to a line, empty boxes left out.
    expect(wordsIn(doc)).toEqual(['Call us today', 'Hello']);
    expect(picturesIn(doc)).toEqual([picture]);
    expect(fontsIn(doc)).toEqual([
      { font: 'Hanken Grotesk', weight: 700, italic: false },
      { font: 'Hanken Grotesk', weight: 400, italic: false },
    ]);
    expect(doc.pages[0]!.layers.map(layerName)).toEqual([
      'Hello',
      'Call us today',
      'Empty words',
      'Picture',
      'Circle',
    ]);
    expect(layerName({ ...heading(), text: 'x'.repeat(60) })).toHaveLength(40);
  });

  it('starts words in the brand kit’s font, in a weight that font has', () => {
    expect(startingFont(null)).toBe('Hanken Grotesk');
    expect(startingFont('Poppins')).toBe('Poppins');
    expect(startingFont('<b>')).toBe('Hanken Grotesk');
    expect(designFontHref('Hanken Grotesk')).toMatch(
      /^https:\/\/fonts\.googleapis\.com\/css2\?family=Hanken\+Grotesk:wght@[0-9;]+&display=swap$/,
    );
    // A font the list doesn't know is asked for in regular and bold alone.
    expect(nearestWeight('Some Brand Font', 600)).toBe(700);
    expect(nearestWeight('Some Brand Font', 500)).toBe(400);
  });
});

describe('where things sit', () => {
  it('finds the straight box a turned thing fills', () => {
    expect(turnedBox(10, 20, 100, 50, 0)).toEqual({ x: 10, y: 20, width: 100, height: 50 });
    const quarter = turnedBox(100, 100, 100, 50, 90);
    expect(quarter.x).toBeCloseTo(50);
    expect(quarter.y).toBeCloseTo(100);
    expect(quarter.width).toBeCloseTo(50);
    expect(quarter.height).toBeCloseTo(100);
  });

  it('lines a thing up with the page six ways', () => {
    const box = { x: 100, y: 200, width: 200, height: 100 };
    expect(alignOnPage(box, LETTER, 'left')).toEqual({ dx: -100, dy: 0 });
    expect(alignOnPage(box, LETTER, 'center')).toEqual({ dx: 208, dy: 0 });
    expect(alignOnPage(box, LETTER, 'right')).toEqual({ dx: 516, dy: 0 });
    expect(alignOnPage(box, LETTER, 'top')).toEqual({ dx: 0, dy: -200 });
    expect(alignOnPage(box, LETTER, 'middle')).toEqual({ dx: 0, dy: 278 });
    expect(alignOnPage(box, LETTER, 'bottom')).toEqual({ dx: 0, dy: 756 });
  });

  it('snaps a dragged thing to the page’s middle and to other things, each way on its own', () => {
    // Its middle is 4 from the page's: it snaps across, and moves freely down.
    const near = snapTo({ x: 304, y: 333, width: 200, height: 100 }, [], LETTER, 6);
    expect(near).toEqual({ dx: 4, dy: 0, guides: [{ axis: 'x', at: 408, pageCenter: true }] });
    // Too far from anything: left alone.
    expect(snapTo({ x: 150, y: 333, width: 200, height: 100 }, [], LETTER, 6)).toEqual({
      dx: 0,
      dy: 0,
      guides: [],
    });
    // Its left edge meets another thing's left edge.
    const other = { x: 60, y: 700, width: 120, height: 80 };
    const met = snapTo({ x: 63, y: 333, width: 200, height: 100 }, [other], LETTER, 6);
    expect(met.dx).toBe(-3);
    expect(met.guides).toEqual([{ axis: 'x', at: 60, pageCenter: false }]);
    // Centered both ways.
    const both = snapTo({ x: 306, y: 480, width: 200, height: 100 }, [], LETTER, 6);
    expect(both.guides.every((g) => g.pageCenter)).toBe(true);
    expect(both).toMatchObject({ dx: 2, dy: -2 });
  });

  it('zooms to show the whole page, and steps in and out between its limits', () => {
    expect(zoomToFit(LETTER, { width: 672, height: 776 }, 48)).toBe(0.64);
    expect(zoomToFit(LETTER, { width: 100, height: 100 }, 48)).toBe(ZOOM_MIN);
    expect(zoomToFit({ width: 100, height: 100 }, { width: 5000, height: 5000 }, 48)).toBe(
      ZOOM_MAX,
    );
    expect(zoomStep(0.64, 'in')).toBe(0.66);
    expect(zoomStep(0.64, 'out')).toBe(0.5);
    expect(zoomStep(1, 'in')).toBe(1.25);
    expect(zoomStep(ZOOM_MAX, 'in')).toBe(ZOOM_MAX);
    expect(zoomStep(ZOOM_MIN, 'out')).toBe(ZOOM_MIN);
  });
});

describe('new things', () => {
  it('start centered: words across the page, shapes and pictures in its middle', () => {
    const heading = newText(LETTER, 'heading', { text: 'Hi', font: 'Hanken Grotesk' });
    expect(Math.abs(heading.x + heading.width / 2 - LETTER.width / 2)).toBeLessThanOrEqual(1);
    expect(heading).toMatchObject({ align: 'center', weight: 700, color: '#1a1d23' });
    const body = newText(LETTER, 'body', { text: 'Hi', font: 'Hanken Grotesk' });
    expect(body.size).toBeLessThan(heading.size);
    expect(body.weight).toBe(400);

    const box = newShape(LETTER, 'rounded', '#e2572b');
    expect(box).toMatchObject({ shape: 'rect', fill: '#e2572b', stroke: null });
    expect(box.radius).toBeGreaterThan(0);
    expect(Math.abs(box.x + box.width / 2 - LETTER.width / 2)).toBeLessThanOrEqual(1);
    const line = newShape(LETTER, 'line', '#e2572b');
    expect(line).toMatchObject({ shape: 'line', fill: null, stroke: '#e2572b' });
    expect(line.strokeWidth).toBeGreaterThanOrEqual(2);

    // A photo fills up to six tenths of the page in its own shape; a logo starts at three.
    const photo = newPictureBox({ width: 1600, height: 1200 }, LETTER);
    expect(photo.width).toBe(Math.round(LETTER.width * 0.6));
    expect(photo.width / photo.height).toBeCloseTo(4 / 3, 1);
    expect(photo.x).toBe(Math.round((LETTER.width - photo.width) / 2));
    const b = '11111111-1111-4111-8111-111111111111';
    const logo = newImage(LETTER, {
      from: 'logo',
      path: `${b}/logo/${b}.png`,
      width: 500,
      height: 500,
    });
    expect(logo.width).toBe(Math.round(LETTER.width * 0.3));
  });

  it('a copy sits a little down and right of what it copies, unlocked, with an id of its own', () => {
    const shape = { ...newShape(LETTER, 'rect', '#2d69d8'), locked: true };
    const copy = copyOfLayer(shape, LETTER);
    expect(copy.id).not.toBe(shape.id);
    expect(copy.x).toBeGreaterThan(shape.x);
    expect(copy.y).toBeGreaterThan(shape.y);
    expect(copy.locked).toBe(false);
    expect(copy).toMatchObject({ kind: 'shape', width: shape.width, fill: '#2d69d8' });
  });
});

describe('changing a drawing', () => {
  const a = { ...newShape(LETTER, 'rect', '#111111'), id: 'aaaaaaaaaaaa' };
  const b = { ...newShape(LETTER, 'rect', '#222222'), id: 'bbbbbbbbbbbb' };
  const c = { ...newShape(LETTER, 'rect', '#333333'), id: 'cccccccccccc' };
  const doc = [a, b, c].reduce((d, l) => withLayer(d, l), blankDoc());

  it('never changes the drawing it was handed, which is what undo keeps', () => {
    const before = JSON.stringify(doc);
    withLayerChanged(doc, a.id, { x: 5 });
    withoutLayer(doc, b.id);
    withLayerMoved(doc, a.id, 'front');
    withBackground(doc, '#000000');
    expect(JSON.stringify(doc)).toBe(before);
  });

  it('changes one thing and keeps what it is', () => {
    const next = withLayerChanged(doc, b.id, { x: 5, id: 'zzzzzzzzzzzz', kind: 'text' });
    expect(next.pages[0]!.layers[1]).toMatchObject({ id: b.id, kind: 'shape', x: 5 });
    expect(ids(withoutLayer(doc, b.id))).toEqual([a.id, c.id]);
    expect(withBackground(doc, '#101010').pages[0]!.background).toBe('#101010');
  });

  it('moves a thing in front of or behind the others, a step or all the way', () => {
    expect(ids(withLayerMoved(doc, a.id, 'forward'))).toEqual([b.id, a.id, c.id]);
    expect(ids(withLayerMoved(doc, a.id, 'front'))).toEqual([b.id, c.id, a.id]);
    expect(ids(withLayerMoved(doc, c.id, 'back'))).toEqual([a.id, c.id, b.id]);
    expect(ids(withLayerMoved(doc, c.id, 'toBack'))).toEqual([c.id, a.id, b.id]);
    // The front one can't come forward, nor the back one go back.
    expect(canMove(doc, c.id, 'forward')).toBe(false);
    expect(canMove(doc, c.id, 'front')).toBe(false);
    expect(canMove(doc, c.id, 'back')).toBe(true);
    expect(canMove(doc, a.id, 'toBack')).toBe(false);
    expect(canMove(doc, a.id, 'forward')).toBe(true);
    expect(canMove(doc, 'nothere12345', 'front')).toBe(false);
    expect(ids(withLayerMoved(doc, c.id, 'front'))).toEqual(ids(doc));
  });
});

describe('pages', () => {
  const a = { ...newShape(LETTER, 'rect', '#111111'), id: 'aaaaaaaaaaaa' };
  const b = { ...newShape(LETTER, 'rect', '#222222'), id: 'bbbbbbbbbbbb' };
  const front = withBackground(withLayer(blankDoc(), a), '#2d69d8', true);
  const p1 = front.pages[0]!;
  const p2 = newPage(p1);
  const two = withLayer(withPage(front, p2), b, p2.id);
  const pageIds = (doc: DesignDoc) => doc.pages.map((p) => p.id);

  it('adds a blank page on the same paper, after the one showing', () => {
    expect(p2).toMatchObject({ background: '#2d69d8', backgroundFrom: 'brand', layers: [] });
    expect(p2.id).not.toBe(p1.id);
    expect(pageIds(two)).toEqual([p1.id, p2.id]);
    const p3 = newPage();
    expect(p3.background).toBe('#ffffff');
    expect(pageIds(withPage(two, p3, p1.id))).toEqual([p1.id, p3.id, p2.id]);
    expect(pageIds(withPage(two, p3))).toEqual([p1.id, p2.id, p3.id]);
    // The drawing still passes: every page and thing has an id of its own.
    expect(DesignDoc.safeParse(withPage(two, p3)).success).toBe(true);
  });

  it('puts a thing on the page that’s showing, and finds it there', () => {
    expect(two.pages[0]!.layers.map((l) => l.id)).toEqual([a.id]);
    expect(two.pages[1]!.layers.map((l) => l.id)).toEqual([b.id]);
    expect(pageIndexOf(two, b.id)).toBe(1);
    expect(pageIndexOf(two, 'nothere12345')).toBe(-1);
    expect(pageAt(two, p2.id)).toBe(1);
    // A page that's gone, or none named, is the first.
    expect(pageAt(two, 'nothere12345')).toBe(0);
    expect(pageAt(two, null)).toBe(0);
    // Changing, moving and removing a thing find its page on their own.
    expect(withLayerChanged(two, b.id, { x: 7 }).pages[1]!.layers[0]).toMatchObject({ x: 7 });
    expect(withoutLayer(two, b.id).pages[1]!.layers).toEqual([]);
    expect(withoutLayer(two, b.id).pages[0]!.layers).toHaveLength(1);
    expect(canMove(two, b.id, 'front')).toBe(false);
    // A page's color changes on that page alone, and stops following the brand kit.
    const dark = withBackground(two, '#101010', false, p2.id);
    expect(dark.pages.map((p) => p.background)).toEqual(['#2d69d8', '#101010']);
    expect(dark.pages[0]!.backgroundFrom).toBe('brand');
    expect(dark.pages[1]!.backgroundFrom).toBeUndefined();
  });

  it('copies a page with ids of its own, moves one, and removes one but never the last', () => {
    const copy = copyOfPage(two.pages[1]!);
    expect(copy.id).not.toBe(p2.id);
    expect(copy.layers[0]).toMatchObject({ kind: 'shape', fill: '#222222' });
    expect(copy.layers[0]!.id).not.toBe(b.id);
    const three = withPage(two, copy, p2.id);
    expect(DesignDoc.safeParse(three).success).toBe(true);
    expect(pageIds(withPageMoved(three, copy.id, -1))).toEqual([p1.id, copy.id, p2.id]);
    expect(pageIds(withPageMoved(three, p1.id, 1))).toEqual([p2.id, p1.id, copy.id]);
    // The first can't go earlier, nor the last later.
    expect(withPageMoved(three, p1.id, -1)).toBe(three);
    expect(withPageMoved(three, copy.id, 1)).toBe(three);
    expect(pageIds(withoutPage(three, p2.id))).toEqual([p1.id, copy.id]);
    expect(withoutPage(front, p1.id)).toBe(front);
    expect(withoutPage(three, 'nothere12345')).toBe(three);
    // One page of it on its own, for a picture of that page or an email made from it.
    expect(pageIds(onePage(three, 1))).toEqual([p2.id]);
    expect(pageIds(onePage(three, 9))).toEqual([p1.id]);
  });

  it('holds twelve pages and no more', () => {
    let full = front;
    for (let i = 1; i < DESIGN_LIMITS.pages; i++) full = withPage(full, newPage());
    expect(full.pages).toHaveLength(DESIGN_LIMITS.pages);
    expect(canAddPage(full)).toBe(false);
    expect(withPage(full, newPage())).toBe(full);
    expect(DesignDoc.safeParse(full).success).toBe(true);
    const over = DesignDoc.safeParse({ ...full, pages: [...full.pages, newPage()] });
    expect(over.success).toBe(false);
    expect(over.error?.issues[0]?.message).toBe(
      'A design holds up to 12 pages. Remove one to add another.',
    );
    expect(DESIGN_WORDS.editor.pages.full(DESIGN_LIMITS.pages)).toBe(
      over.error?.issues[0]?.message,
    );
    // What's written on every page is what search and the Assistant read.
    expect(
      wordsIn(withLayer(two, newText(LETTER, 'heading', { text: 'Back', font: 'Poppins' }), p2.id)),
    ).toEqual(['Back']);
  });
});

describe('a design as a PDF', () => {
  /** A stand-in for the PDF library: what was asked of it, to check the layout without drawing anything. */
  function fakeWriter() {
    const pages: {
      size: [number, number];
      images: Record<string, number>[];
      lines: Record<string, unknown>[];
      trim?: number[];
      bleed?: number[];
    }[] = [];
    const info: Record<string, string> = {};
    const writer: PdfWriter = {
      rgb: (r, g, b) => ({ r, g, b }),
      PDFDocument: {
        create: async () => ({
          setTitle: (t: string) => void (info['title'] = t),
          setCreator: (t: string) => void (info['creator'] = t),
          setProducer: (t: string) => void (info['producer'] = t),
          embedJpg: async (bytes: Uint8Array) => ({ type: 'jpg', bytes }),
          embedPng: async (bytes: Uint8Array) => ({ type: 'png', bytes }),
          addPage: (size: [number, number]) => {
            const page = { size, images: [], lines: [] } as (typeof pages)[number];
            pages.push(page);
            return {
              drawImage: (_image: unknown, at: Record<string, number>) => void page.images.push(at),
              drawLine: (line: Record<string, unknown>) => void page.lines.push(line),
              setTrimBox: (...box: number[]) => void (page.trim = box),
              setBleedBox: (...box: number[]) => void (page.bleed = box),
            };
          },
          save: async () => new Uint8Array([1, 2, 3]),
        }),
      } as unknown as PdfWriter['PDFDocument'],
    };
    return { writer, pages, info };
  }
  const picture = { bytes: new Uint8Array([9]), type: 'image/jpeg' as const };

  it('is measured in points: inches as they are, pixels at 96 an inch', () => {
    expect(pdfPageOf({ unit: 'in', width: 8.5, height: 11 })).toEqual({ width: 612, height: 792 });
    expect(pdfPageOf({ unit: 'px', width: 1080, height: 1350 })).toEqual({
      width: 810,
      height: 1012.5,
    });
    expect(BLEED_UNITS).toBe(12);
  });

  it('has a page for each page, at the design’s real size, named after it', async () => {
    const { writer, pages, info } = fakeWriter();
    const out = await designPdf(writer, {
      name: 'Fall flyer',
      size: { unit: 'in', width: 3.5, height: 2 },
      pages: [picture, picture],
    });
    expect(out).toEqual(new Uint8Array([1, 2, 3]));
    expect(info['title']).toBe('Fall flyer');
    expect(pages.map((p) => p.size)).toEqual([
      [252, 144],
      [252, 144],
    ]);
    expect(pages[0]!.images).toEqual([{ x: 0, y: 0, width: 252, height: 144 }]);
    expect(pages[0]!.lines).toEqual([]);
    expect(pages[0]!.trim).toBeUndefined();
  });

  it('with a print shop’s edges, runs past the cut by an eighth of an inch and marks every corner', async () => {
    const { writer, pages } = fakeWriter();
    await designPdf(writer, {
      name: 'Card',
      size: { unit: 'in', width: 3.5, height: 2 },
      pages: [picture],
      edges: true,
    });
    const [page] = pages;
    // A quarter inch of marks, then an eighth of picture past the cut, on every side.
    expect(page!.size).toEqual([252 + 2 * 27, 144 + 2 * 27]);
    expect(page!.images).toEqual([{ x: 18, y: 18, width: 252 + 18, height: 144 + 18 }]);
    expect(page!.trim).toEqual([27, 27, 252, 144]);
    expect(page!.bleed).toEqual([18, 18, 270, 162]);
    // Two marks at each corner, none of them touching what's kept after the cut.
    expect(page!.lines).toHaveLength(8);
    for (const line of page!.lines as {
      start: { x: number; y: number };
      end: { x: number; y: number };
    }[])
      for (const at of [line.start, line.end])
        expect(at.x < 27 - 2 || at.x > 279 + 2 || at.y < 27 - 2 || at.y > 171 + 2).toBe(true);
  });
});

describe('a file the worker draws', () => {
  it('comes out like a download, held to fewer pixels', () => {
    expect(workerSizeOf({ unit: 'px', width: 1080, height: 1080 })).toEqual({
      scale: 1,
      width: 1080,
      height: 1080,
    });
    const flyer = workerSizeOf({ unit: 'in', width: 8.5, height: 11 });
    expect(flyer.width * flyer.height).toBeLessThanOrEqual(WORKER_MAX_PIXELS * 1.001);
    expect(flyer.width / flyer.height).toBeCloseTo(8.5 / 11, 2);
    // A card is small enough to come out at a print shop's 300 dots an inch.
    expect(workerSizeOf({ unit: 'in', width: 3.5, height: 2 })).toMatchObject({
      width: 1050,
      height: 600,
    });
    const poster = workerSizeOf({ unit: 'in', width: 48, height: 48 });
    expect(poster.width * poster.height).toBeLessThanOrEqual(WORKER_MAX_PIXELS * 1.001);
  });
});

describe('words', () => {
  it('names a downloaded file after the design, without what a file name can’t hold', () => {
    expect(designFileName('Fall flyer', 'png')).toBe('Fall flyer.png');
    expect(designFileName('Fall flyer', 'pdf')).toBe('Fall flyer.pdf');
    expect(designFileName('Fall flyer', 'zip')).toBe('Fall flyer.zip');
    expect(designFileName('50% off: "today" / tomorrow?', 'jpg')).toBe(
      '50% off today tomorrow.jpg',
    );
    expect(designFileName('  ///  ', 'png')).toBe('Design.png');
    expect(designFileName('x'.repeat(200), 'png')).toHaveLength(84);
  });

  it('says how long ago a design changed', () => {
    const now = new Date('2026-12-01T18:00:00Z');
    const ago = (ms: number) => agoWords(new Date(now.getTime() - ms), now, 'America/Chicago');
    expect(ago(20_000)).toBe('just now');
    expect(ago(60_000)).toBe('a minute ago');
    expect(ago(5 * 60_000)).toBe('5 minutes ago');
    expect(ago(3_600_000)).toBe('an hour ago');
    expect(ago(5 * 3_600_000)).toBe('5 hours ago');
    expect(ago(30 * 3_600_000)).toBe('yesterday');
    expect(ago(7 * 24 * 3_600_000)).toBe('on Nov 24');
    expect(ago(400 * 24 * 3_600_000)).toBe('on Oct 27, 2025');
  });

  it('names the two new sizes for where they’re going, and promises nothing unbuilt', () => {
    expect(DESIGN_WORDS.newDesign.untitled('Newsletter')).toBe('Newsletter');
    expect(DESIGN_WORDS.newDesign.untitled(null)).toBe('Design');
    expect(DESIGN_WORDS.copy.name('x'.repeat(200))).toHaveLength(120);
    expect(DESIGN_WORDS.newDesign.ownHint('in')).toBe('From 1 to 48 inches each way.');
    expect(DESIGN_WORDS.newDesign.ownHint('px')).toBe('From 100 to 5,000 pixels each way.');
    // An email of only a picture often lands in spam: the Download box says so where a design is saved for one.
    expect(DESIGN_WORDS.download.keepHint).toMatch(/above some words and a button/);
  });
});
