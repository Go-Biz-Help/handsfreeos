/**
 * Make it another size (docs/designstudio.md, "Make it another size"), with no database: a drawing laid out again
 * for a page of another size. What's checked is what a person would notice: everything keeps its place beside
 * everything else, words keep their lines, what reached an edge still does, a picture is never squashed, and what
 * comes out is a drawing the editor can keep.
 */
import { describe, expect, it } from 'vitest';
import {
  DesignDoc,
  type DesignLayer,
  type ImageLayer,
  type ShapeLayer,
  type TextLayer,
} from '../../src/addons/design/doc';
import {
  resizedDoc,
  resizeLeavesRoom,
  resizeScale,
  samePage,
} from '../../src/addons/design/resize';
import { DESIGN_SIZES, pageSizeOf } from '../../src/addons/design/sizes';
import {
  starterDoc,
  STARTERS,
  starterSize,
  type StarterFill,
} from '../../src/addons/design/starters';
import { cropOf } from '../../src/addons/design/things';

const WS = '11111111-1111-4111-8111-111111111111';
const POST = { width: 1080, height: 1350 };
const SQUARE = { width: 1080, height: 1080 };
const STORY = { width: 1080, height: 1920 };
const WIDE = { width: 1200, height: 630 };
/** A flyer, in the editor's own units: 96 to an inch. */
const FLYER = { width: 816, height: 1056 };

const base = { rotation: 0, opacity: 1, locked: false };
const rect = (id: string, at: Partial<ShapeLayer>): ShapeLayer => ({
  ...base,
  id,
  kind: 'shape',
  shape: 'rect',
  x: 0,
  y: 0,
  width: 100,
  height: 100,
  fill: '#2d69d8',
  stroke: null,
  strokeWidth: 0,
  radius: 0,
  ...at,
});
const words = (id: string, at: Partial<TextLayer>): TextLayer => ({
  ...base,
  id,
  kind: 'text',
  x: 100,
  y: 100,
  width: 400,
  text: 'Spring tune-up special',
  font: 'Inter',
  size: 60,
  weight: 700,
  italic: false,
  underline: false,
  align: 'left',
  color: '#1a1d23',
  lineHeight: 1.2,
  spacing: 0,
  ...at,
});
const photo = (id: string, at: Partial<ImageLayer>): ImageLayer => ({
  ...base,
  id,
  kind: 'image',
  x: 0,
  y: 0,
  width: 1080,
  height: 1350,
  picture: {
    from: 'pictures',
    path: '11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222.webp',
    width: 1600,
    height: 2000,
  },
  radius: 0,
  ...at,
});
const doc = (...layers: DesignLayer[]): DesignDoc =>
  DesignDoc.parse({ v: 1, pages: [{ id: 'pageone00001', background: '#ffffff', layers }] });
const on = (d: DesignDoc, id: string) => d.pages[0]!.layers.find((l) => l.id === id)!;
/** The part of a picture that shows, as its shape on the page: wide over tall, in the picture's own pixels. */
const shows = (l: ImageLayer) => {
  const c = cropOf(l);
  return (c.width * l.picture.width) / (c.height * l.picture.height);
};

describe('how much bigger or smaller', () => {
  it('fits the whole page on the new one', () => {
    expect(resizeScale(POST, SQUARE)).toBe(0.8);
    expect(resizeScale(SQUARE, POST)).toBe(1);
    expect(resizeScale(STORY, WIDE)).toBeCloseTo(0.328, 3);
    // A post made into a flyer: pixels into the editor's units for paper.
    expect(resizeScale(POST, FLYER)).toBeCloseTo(0.7556, 3);
  });

  it('knows the same size, and a page that leaves room', () => {
    expect(samePage(POST, { width: 1080.2, height: 1349.8 })).toBe(true);
    expect(samePage(POST, SQUARE)).toBe(false);
    expect(resizeLeavesRoom(POST, SQUARE)).toBe(false);
    expect(resizeLeavesRoom(STORY, WIDE)).toBe(true);
    expect(resizeLeavesRoom(SQUARE, STORY)).toBe(true);
  });

  it('leaves a drawing alone when the page is the same size', () => {
    const d = doc(words('headline0001', {}));
    expect(resizedDoc(d, POST, { ...POST })).toBe(d);
  });
});

describe('everything keeps its place', () => {
  const d = doc(
    rect('panel0000001', { x: 90, y: 200, width: 900, height: 500, radius: 40, strokeWidth: 10 }),
    words('headline0001', { x: 140, y: 260, width: 800, size: 80 }),
    words('smallwords01', { x: 140, y: 480, width: 500, size: 30, weight: 400 }),
  );

  it('makes a post a square: smaller all together, set in the middle', () => {
    const out = resizedDoc(d, POST, SQUARE);
    // 0.8 of the size, and the 216 units left over shared between the two sides.
    expect(on(out, 'panel0000001')).toMatchObject({
      x: 108 + 72,
      y: 160,
      width: 720,
      height: 400,
      radius: 32,
      strokeWidth: 8,
    });
    expect(on(out, 'headline0001')).toMatchObject({ x: 108 + 112, y: 208, width: 640, size: 64 });
    expect(on(out, 'smallwords01')).toMatchObject({ x: 108 + 112, y: 384, width: 400, size: 24 });
  });

  it('keeps things lined up with each other, and words on their lines', () => {
    for (const to of [SQUARE, STORY, WIDE, FLYER]) {
      const out = resizedDoc(d, POST, to);
      const s = resizeScale(POST, to);
      const head = on(out, 'headline0001') as TextLayer;
      const small = on(out, 'smallwords01') as TextLayer;
      const panel = on(out, 'panel0000001') as ShapeLayer;
      // Both boxes of words still start at the same place across the page.
      expect(head.x).toBeCloseTo(small.x, 1);
      // As far in from the panel's corner as before, for their size.
      expect(head.x - panel.x).toBeCloseTo(50 * s, 1);
      expect(head.y - panel.y).toBeCloseTo(60 * s, 1);
      // The box is as wide as before for the size of its letters, so the words break where they did.
      expect(head.width / head.size).toBeCloseTo(800 / 80, 1);
      expect(small.width / small.size).toBeCloseTo(500 / 30, 1);
    }
  });

  it('makes a square a story: the same size, moved down to the middle', () => {
    const out = resizedDoc(d, SQUARE, STORY);
    expect(on(out, 'panel0000001')).toMatchObject({ x: 90, y: 200 + 420, width: 900, height: 500 });
    expect(on(out, 'headline0001')).toMatchObject({ x: 140, y: 260 + 420, size: 80 });
  });

  it('keeps a turned thing turned, a group together and a lock on', () => {
    const turned = doc(
      rect('tiltedbox001', { x: 300, y: 300, rotation: 30, group: 'groupone0001', locked: true }),
      words('tiltedword01', { x: 320, y: 320, rotation: 30, group: 'groupone0001' }),
    );
    const out = resizedDoc(turned, POST, SQUARE);
    expect(on(out, 'tiltedbox001')).toMatchObject({
      rotation: 30,
      group: 'groupone0001',
      locked: true,
      x: 108 + 240,
      y: 240,
      width: 80,
      height: 80,
    });
    expect(on(out, 'tiltedword01')).toMatchObject({ rotation: 30, group: 'groupone0001' });
  });

  it('keeps icons and QR codes square', () => {
    const d2 = doc(
      {
        ...base,
        id: 'iconone00001',
        kind: 'icon',
        icon: 'phone',
        x: 100,
        y: 100,
        width: 120,
        height: 120,
        color: '#1a1d23',
      },
      {
        ...base,
        id: 'qrcode000001',
        kind: 'qr',
        link: 'https://example.com',
        x: 0,
        y: 1150,
        width: 200,
        height: 200,
        color: '#000000',
        background: '#ffffff',
      },
    );
    const out = resizedDoc(d2, POST, WIDE);
    for (const id of ['iconone00001', 'qrcode000001']) {
      const l = on(out, id) as { width: number; height: number };
      expect(l.width).toBeCloseTo(l.height, 2);
    }
    // A QR code in the corner isn't stretched to the edge: it would stop scanning.
    expect((on(out, 'qrcode000001') as { x: number }).x).toBeGreaterThan(100);
  });
});

describe('what reached an edge still does', () => {
  it('stretches a background to every edge of a wider page', () => {
    const out = resizedDoc(doc(rect('background01', { width: 1080, height: 1350 })), POST, WIDE);
    expect(on(out, 'background01')).toMatchObject({ x: 0, y: 0, width: 1200, height: 630 });
  });

  it('stretches a band across the top, and leaves its other side where it was', () => {
    const d = doc(
      rect('topband00001', { width: 1080, height: 300 }),
      words('onband000001', { x: 60, y: 100, width: 900, size: 70 }),
    );
    // A story is taller: the band reaches up to the new top, and still ends where the words expect it to.
    const tall = resizedDoc(d, POST, STORY);
    const band = on(tall, 'topband00001') as ShapeLayer;
    expect(band).toMatchObject({ x: 0, y: 0, width: 1080 });
    expect(band.y + band.height).toBeCloseTo(285 + 300, 1);
    const over = on(tall, 'onband000001') as TextLayer;
    expect(over.y).toBeGreaterThan(band.y);
    expect(over.y + over.size * 1.2).toBeLessThan(band.y + band.height);
    // A wide post is wider: the band reaches both sides.
    const wide = resizedDoc(d, POST, WIDE);
    expect(on(wide, 'topband00001')).toMatchObject({ x: 0, y: 0, width: 1200, height: 140 });
  });

  it('keeps what ran past the edge running past it', () => {
    const out = resizedDoc(
      doc(rect('bleeding0001', { x: -20, y: -20, width: 1120, height: 1390 })),
      POST,
      STORY,
    );
    expect(on(out, 'bleeding0001')).toMatchObject({ x: -20, y: -20, width: 1120, height: 1960 });
  });

  it('stretches a line along the page, never thicker', () => {
    const out = resizedDoc(
      doc(
        rect('ruleacross01', {
          shape: 'line',
          x: 0,
          y: 0,
          width: 1080,
          height: 8,
          fill: null,
          stroke: '#1a1d23',
          strokeWidth: 8,
        }),
      ),
      POST,
      STORY,
    );
    expect(on(out, 'ruleacross01')).toMatchObject({ x: 0, y: 285, width: 1080, height: 8 });
  });

  it('never stretches words, or a thing that’s turned', () => {
    const d = doc(
      words('edgewords001', { x: 0, y: 0, width: 1080 }),
      rect('turnedband01', { width: 1080, height: 200, rotation: 2 }),
    );
    const out = resizedDoc(d, POST, WIDE);
    const s = resizeScale(POST, WIDE);
    expect((on(out, 'edgewords001') as TextLayer).width).toBeCloseTo(1080 * s, 1);
    expect((on(out, 'turnedband01') as ShapeLayer).width).toBeCloseTo(1080 * s, 1);
  });
});

describe('a picture is never squashed', () => {
  it('shows the middle of a photo that fills a wider page', () => {
    const out = resizedDoc(doc(photo('fullphoto001', {})), POST, WIDE);
    const l = on(out, 'fullphoto001') as ImageLayer;
    expect(l).toMatchObject({ x: 0, y: 0, width: 1200, height: 630 });
    // What shows is the box's shape, taken from the middle of the photo, the whole way across.
    expect(shows(l)).toBeCloseTo(1200 / 630, 2);
    expect(l.crop!.x).toBe(0);
    expect(l.crop!.width).toBe(1);
    expect(l.crop!.y + l.crop!.height / 2).toBeCloseTo(0.5, 3);
  });

  it('shows the middle of a photo that fills a taller page', () => {
    const out = resizedDoc(doc(photo('fullphoto001', {})), POST, STORY);
    const l = on(out, 'fullphoto001') as ImageLayer;
    expect(l).toMatchObject({ x: 0, y: 0, width: 1080, height: 1920 });
    expect(shows(l)).toBeCloseTo(1080 / 1920, 2);
    expect(l.crop!.y).toBe(0);
    expect(l.crop!.height).toBe(1);
    expect(l.crop!.x + l.crop!.width / 2).toBeCloseTo(0.5, 3);
  });

  it('keeps inside the part a cropped photo already showed', () => {
    const cropped = photo('fullphoto001', {
      picture: {
        from: 'pictures',
        path: '11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222.webp',
        width: 2000,
        height: 2000,
      },
      // The right half of a square photo, a little in from its top and bottom: the page's shape.
      crop: { x: 0.5, y: 0.1875, width: 0.5, height: 0.625 },
    });
    const out = resizedDoc(doc(cropped), POST, SQUARE);
    const l = on(out, 'fullphoto001') as ImageLayer;
    expect(l).toMatchObject({ x: 0, y: 0, width: 1080, height: 1080 });
    expect(shows(l)).toBeCloseTo(1, 2);
    expect(l.crop!.x).toBeGreaterThanOrEqual(0.5);
    expect(l.crop!.x + l.crop!.width).toBeLessThanOrEqual(1.0001);
    expect(l.crop!.y).toBeGreaterThanOrEqual(0.1875);
    expect(l.crop!.y + l.crop!.height).toBeLessThanOrEqual(0.8126);
  });

  it('leaves a photo in the page alone but for its size', () => {
    const d = doc(photo('smallphoto01', { x: 200, y: 300, width: 400, height: 500 }));
    const out = resizedDoc(d, POST, WIDE);
    const l = on(out, 'smallphoto01') as ImageLayer;
    expect(l.crop).toBeUndefined();
    expect(l.width / l.height).toBeCloseTo(400 / 500, 2);
  });

  it('never stretches a picture cut to a circle', () => {
    const d = doc(photo('roundphoto01', { width: 1080, height: 1080, frame: 'oval' }));
    const out = resizedDoc(d, SQUARE, STORY);
    expect(on(out, 'roundphoto01')).toMatchObject({ x: 0, y: 420, width: 1080, height: 1080 });
  });
});

describe('every ready-made template, in every ready size', () => {
  const fill = {
    business: {
      name: 'Bayou Plumbing Co.',
      phone: '(504) 555-0142',
      website: 'bayouplumbing.example',
      address: '218 Canal St, New Orleans, LA 70130',
      license: 'LMP 4471',
    },
    kit: {
      color: '#e2572b',
      font: 'Poppins',
      logo: {
        path: `${WS}/logo/22222222-2222-4222-8222-222222222222.png`,
        width: 640,
        height: 160,
      },
    },
    industry: 'plumbing',
  } satisfies StarterFill;

  it('comes out as a drawing the editor can keep, with nothing lost', () => {
    let checked = 0;
    for (const starter of STARTERS) {
      const from = pageSizeOf(starterSize(starter));
      const made = starterDoc(starter, fill);
      for (const to of DESIGN_SIZES) {
        const out = resizedDoc(made, from, pageSizeOf(to));
        const read = DesignDoc.safeParse(out);
        expect(read.success, `${starter.key} as ${to.key}`).toBe(true);
        expect(out.pages.map((p) => p.layers.map((l) => l.id))).toEqual(
          made.pages.map((p) => p.layers.map((l) => l.id)),
        );
        // Nothing is left off the page: every thing still starts inside it, or runs past an edge it reached.
        for (const p of out.pages)
          for (const l of p.layers) {
            expect(l.x, `${starter.key} as ${to.key}`).toBeLessThan(pageSizeOf(to).width);
            expect(l.y, `${starter.key} as ${to.key}`).toBeLessThan(pageSizeOf(to).height);
          }
        checked += 1;
      }
    }
    expect(checked).toBe(STARTERS.length * DESIGN_SIZES.length);
  });
});
