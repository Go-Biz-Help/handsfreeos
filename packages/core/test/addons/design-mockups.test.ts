/**
 * Design Studio's part 21 (docs/designstudio.md, "On a product"), with no database, no browser and no canvas: a page
 * of a design shown on a T-shirt, a mug, a yard sign and the rest. What's checked is what a person would notice: the
 * products offered and what each is called; a design keeps its shape on every one of them and stays on the product;
 * a smaller size is smaller, in the same place; a sign, a poster and a card take the design's own shape; the product
 * is drawn in the color asked for, with the design on it and its folds and shine over the design; and the Assistant
 * asks for one with words it's told.
 */
import { describe, expect, it } from 'vitest';
import {
  drawMockup,
  MOCKUP_KEYS,
  MOCKUP_SIZE_LEAST,
  MOCKUP_SIZE_MOST,
  MOCKUP_TALL,
  MOCKUP_WIDE,
  MOCKUPS,
  mockupName,
  mockupOf,
  mockupPictureSide,
  mockupPlace,
  tidyMockup,
  type MockupKey,
  type MockupPen,
} from '../../src/addons/design/mockups';
import { DesignKeepPictureInput } from '../../src/addons/design/schemas';
import { DESIGN_REFUSALS, DESIGN_WORDS, designPictureName } from '../../src/addons/design/words';

const WS = '00000000-0000-4000-8000-000000000001';
const DESIGN = '00000000-0000-4000-8000-000000000002';

/** Shapes a design comes in: a square post, a flyer, a wide banner, a story, a business card. */
const SHAPES: readonly (readonly [number, number])[] = [
  [1080, 1080],
  [816, 1056],
  [1920, 600],
  [1080, 1920],
  [1050, 600],
];

type Call = readonly [string, ...unknown[]];

/** A pen that draws nothing and remembers everything it was asked to. */
function recordingPen(): { pen: MockupPen; calls: Call[] } {
  const calls: Call[] = [];
  const state: Record<string, unknown> = {
    fillStyle: '#000000',
    strokeStyle: '#000000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    shadowColor: 'transparent',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    imageSmoothingEnabled: true,
  };
  const kept: Record<string, unknown>[] = [];
  const fade = (kind: string, at: number[]) => {
    const stops: [number, string][] = [];
    const made = { kind, at, stops, addColorStop: (n: number, c: string) => stops.push([n, c]) };
    calls.push(['fade', made]);
    return made;
  };
  const pen = new Proxy(state, {
    get(target, key: string) {
      if (key in target) return target[key];
      if (key === 'save')
        return () => {
          kept.push({ ...target });
          calls.push(['save']);
        };
      if (key === 'restore')
        return () => {
          Object.assign(target, kept.pop());
          calls.push(['restore']);
        };
      if (key === 'createLinearGradient') return (...at: number[]) => fade('across', at);
      if (key === 'createRadialGradient') return (...at: number[]) => fade('round', at);
      if (key === 'drawImage')
        return (...args: unknown[]) =>
          calls.push(['drawImage', ...args, { alpha: target['globalAlpha'] }]);
      if (key === 'fill' || key === 'fillRect')
        return (...args: unknown[]) =>
          calls.push([
            key,
            ...args,
            { style: target['fillStyle'], over: target['globalCompositeOperation'] },
          ]);
      return (...args: unknown[]) => calls.push([key, ...args]);
    },
    set(target, key: string, value) {
      target[key] = value;
      return true;
    },
  }) as unknown as MockupPen;
  return { pen, calls };
}

const PICTURE = { source: { is: 'the page' }, width: 800, height: 1000 };
const named = (calls: readonly Call[], name: string) => calls.filter((c) => c[0] === name);
/** Every color a drawing was filled or faded with. */
const colorsIn = (calls: readonly Call[]): Set<string> => {
  const out = new Set<string>();
  for (const c of calls) {
    const last = c[c.length - 1] as { style?: unknown; stops?: [number, string][] } | undefined;
    if (typeof last?.style === 'string') out.add(last.style);
    for (const [, color] of last?.stops ?? []) out.add(color);
  }
  return out;
};

describe('the products', () => {
  it('are these seven, each with a name, where a design is on it, and a color of its own', () => {
    // A key is said to the Assistant and kept in what the worker is asked for: never renamed, a new one at the end.
    expect(MOCKUP_KEYS).toEqual([
      'shirt',
      'mug',
      'yard-sign',
      'truck-door',
      'tote',
      'poster',
      'cards',
    ]);
    expect(MOCKUPS.map((m) => m.key)).toEqual([...MOCKUP_KEYS]);
    expect(MOCKUPS.map((m) => m.name)).toEqual([
      'T-shirt',
      'Mug',
      'Yard sign',
      'Truck door',
      'Tote bag',
      'Framed poster',
      'Business cards',
    ]);
    for (const m of MOCKUPS) {
      expect(m.colorLabel).toMatch(/ color$/);
      expect(m.color).toMatch(/^#[0-9a-f]{6}$/);
      expect(m.size).toBeGreaterThanOrEqual(MOCKUP_SIZE_LEAST);
      expect(m.size).toBeLessThanOrEqual(MOCKUP_SIZE_MOST);
      expect(mockupOf(m.key)).toBe(m);
    }
    expect(mockupOf('hoodie')).toBeUndefined();
  });

  it('name a picture for what it shows', () => {
    expect(mockupName('Spring flyer', 'mug')).toBe('Spring flyer on a mug');
    expect(mockupName('Spring flyer', 'poster')).toBe('Spring flyer in a frame');
    expect(mockupName('Our card', 'cards')).toBe('Our card on business cards');
    // As a file in Your pictures, and past the first page.
    expect(designPictureName(mockupName('Spring flyer', 'shirt'), 1)).toBe(
      'Spring flyer on a T-shirt.png',
    );
    expect(designPictureName(mockupName('Spring flyer', 'tote'), 2)).toBe(
      'Spring flyer on a tote bag page 2.png',
    );
  });

  it('come in their own color and a usual size until one is picked', () => {
    expect(tidyMockup({ product: 'tote' })).toEqual({
      product: 'tote',
      color: '#efe6d2',
      size: 85,
    });
    expect(tidyMockup({ product: 'shirt', color: '#1F3A6E', size: 62.4 })).toEqual({
      product: 'shirt',
      color: '#1f3a6e',
      size: 62,
    });
    // Something that isn't a color is the product's own; a size past either end is the end.
    expect(tidyMockup({ product: 'mug', color: 'navy', size: 5 })).toEqual({
      product: 'mug',
      color: '#ffffff',
      size: MOCKUP_SIZE_LEAST,
    });
    expect(tidyMockup({ product: 'mug', size: 400 }).size).toBe(MOCKUP_SIZE_MOST);
    expect(tidyMockup({ product: 'mug', size: Number.NaN }).size).toBe(85);
  });
});

describe('where a design goes', () => {
  it('keeps its shape on every product, and stays on the scene', () => {
    for (const key of MOCKUP_KEYS)
      for (const [wide, tall] of SHAPES) {
        const { design } = mockupPlace({ product: key, size: 100 }, wide, tall);
        expect(design.width / design.height).toBeCloseTo(wide / tall, 6);
        expect(design.width).toBeGreaterThan(40);
        expect(design.height).toBeGreaterThan(40);
        // The mug's box is unrolled: measured round it from its middle, so it's about nothing.
        if (key === 'mug') {
          expect(design.x + design.width / 2).toBeCloseTo(0, 6);
          continue;
        }
        expect(design.x).toBeGreaterThanOrEqual(0);
        expect(design.y).toBeGreaterThanOrEqual(0);
        expect(design.x + design.width).toBeLessThanOrEqual(MOCKUP_WIDE);
        expect(design.y + design.height).toBeLessThanOrEqual(MOCKUP_TALL);
      }
  });

  it('is smaller at a smaller size, about the same middle', () => {
    for (const key of MOCKUP_KEYS) {
      const big = mockupPlace({ product: key, size: 100 }, 816, 1056).design;
      const small = mockupPlace({ product: key, size: 50 }, 816, 1056).design;
      expect(small.width).toBeCloseTo(big.width / 2, 6);
      expect(small.height).toBeCloseTo(big.height / 2, 6);
      expect(small.x + small.width / 2).toBeCloseTo(big.x + big.width / 2, 6);
      // A shirt's print hangs from the chest: it gets shorter, never lower.
      if (key === 'shirt') expect(small.y).toBeCloseTo(big.y, 6);
      else expect(small.y + small.height / 2).toBeCloseTo(big.y + big.height / 2, 6);
    }
  });

  it('gives a sign, a poster and a card the design’s own shape, within what such a thing is made as', () => {
    // A yard sign for a design 4 wide by 3 tall is 4 by 3, and the design covers it.
    const sign = mockupPlace({ product: 'yard-sign' }, 2400, 1800);
    expect(sign.product).not.toBeNull();
    expect(sign.product!.width / sign.product!.height).toBeCloseTo(4 / 3, 6);
    expect(sign.design).toEqual(sign.product);
    // A tall story on a sign: no sign is that tall, so the sign is square and the story sits whole on it.
    const story = mockupPlace({ product: 'yard-sign' }, 1080, 1920);
    expect(story.product!.width / story.product!.height).toBeCloseTo(1, 6);
    expect(story.design.height).toBeCloseTo(story.product!.height, 6);
    expect(story.design.width).toBeLessThan(story.product!.width);
    // A square post on business cards: a card stays a card, and the post sits whole on it.
    const card = mockupPlace({ product: 'cards' }, 1080, 1080);
    expect(card.product!.width / card.product!.height).toBeCloseTo(1.4, 6);
    expect(card.design.x).toBeGreaterThanOrEqual(card.product!.x);
    expect(card.design.x + card.design.width).toBeLessThanOrEqual(
      card.product!.x + card.product!.width,
    );
    // The others have a place of their own, whatever the design's shape.
    for (const key of ['shirt', 'mug', 'truck-door', 'tote'] satisfies MockupKey[])
      expect(mockupPlace({ product: key }, 1080, 1080).product).toBeNull();
  });

  it('says how sharp the page needs to be drawn', () => {
    const { design } = mockupPlace({ product: 'poster' }, 816, 1056);
    expect(mockupPictureSide({ product: 'poster' }, 816, 1056, 1)).toBe(
      Math.ceil(Math.max(design.width, design.height) * 2),
    );
    expect(mockupPictureSide({ product: 'poster' }, 816, 1056, 2)).toBeGreaterThan(
      mockupPictureSide({ product: 'poster' }, 816, 1056, 1),
    );
    expect(mockupPictureSide({ product: 'mug', size: 30 }, 1, 1, 0.01)).toBe(64);
  });
});

describe('drawing one', () => {
  it('draws the product, then the design on it, then its folds and shine over the design', () => {
    for (const key of MOCKUP_KEYS) {
      const { pen, calls } = recordingPen();
      drawMockup(pen, { product: key }, 1.25, PICTURE);
      // The scene is scaled to the picture asked for, and everything is put back as it was found.
      expect(calls[0]).toEqual(['save']);
      expect(calls[1]).toEqual(['scale', 1.25, 1.25]);
      expect(named(calls, 'save').length).toBe(named(calls, 'restore').length);
      const drawn = calls.flatMap((c, i) => (c[0] === 'drawImage' ? [i] : []));
      expect(drawn.length).toBeGreaterThan(0);
      for (const i of drawn) expect(calls[i]![1]).toBe(PICTURE.source);
      // Something is filled before the design (the room and the product) and after it (its shading).
      const filled = calls.flatMap((c, i) => (c[0] === 'fill' || c[0] === 'fillRect' ? [i] : []));
      expect(filled[0]).toBeLessThan(drawn[0]!);
      expect(filled[filled.length - 1]).toBeGreaterThan(drawn[drawn.length - 1]!);
      // It's cut to the part of the product that's printed: a clip comes between the product and the design.
      const clips = calls.flatMap((c, i) => (c[0] === 'clip' ? [i] : []));
      expect(clips.some((i) => i > filled[0]! && i < drawn[0]!)).toBe(true);
    }
  });

  it('puts a flat design where it’s said to go, whole', () => {
    for (const key of MOCKUP_KEYS.filter((k) => k !== 'mug')) {
      const { pen, calls } = recordingPen();
      drawMockup(pen, { product: key, size: 70 }, 1, PICTURE);
      const { design } = mockupPlace({ product: key, size: 70 }, PICTURE.width, PICTURE.height);
      const drawn = named(calls, 'drawImage');
      expect(drawn).toHaveLength(1);
      expect(drawn[0]!.slice(2, 10)).toEqual([
        0,
        0,
        PICTURE.width,
        PICTURE.height,
        design.x,
        design.y,
        design.width,
        design.height,
      ]);
    }
  });

  it('wraps a design round a mug in upright strips, each from inside the page', () => {
    const { pen, calls } = recordingPen();
    drawMockup(pen, { product: 'mug' }, 1, PICTURE);
    const strips = named(calls, 'drawImage');
    expect(strips.length).toBeGreaterThan(40);
    let last = -1;
    for (const s of strips) {
      const [sx, sy, sw, sh] = s.slice(2, 6) as number[];
      expect(sx).toBeGreaterThanOrEqual(0);
      expect(sx! + sw!).toBeLessThanOrEqual(PICTURE.width + 1e-6);
      expect([sy, sh]).toEqual([0, PICTURE.height]);
      // Left to right across the page, none skipped.
      expect(sx).toBeGreaterThan(last);
      last = sx!;
    }
  });

  it('prints on cloth a little see-through, and on a sign or a card not at all', () => {
    const alphaOn = (key: MockupKey) => {
      const { pen, calls } = recordingPen();
      drawMockup(pen, { product: key }, 1, PICTURE);
      return (named(calls, 'drawImage')[0]!.at(-1) as { alpha: number }).alpha;
    };
    expect(alphaOn('shirt')).toBeLessThan(1);
    expect(alphaOn('shirt')).toBeGreaterThan(0.85);
    expect(alphaOn('tote')).toBeLessThan(1);
    expect(alphaOn('yard-sign')).toBe(1);
    expect(alphaOn('cards')).toBe(1);
  });

  it('draws the product in the color asked for', () => {
    for (const key of MOCKUP_KEYS) {
      const own = recordingPen();
      drawMockup(own.pen, { product: key }, 1, PICTURE);
      const red = recordingPen();
      drawMockup(red.pen, { product: key, color: '#b3261e' }, 1, PICTURE);
      // Nothing is red until red is asked for, and then the product is.
      expect(colorsIn(own.calls).has('#b3261e')).toBe(false);
      expect(colorsIn(red.calls).has('#b3261e')).toBe(true);
      // The same ask draws the same picture, every time.
      const again = recordingPen();
      drawMockup(again.pen, { product: key, color: '#b3261e' }, 1, PICTURE);
      expect(JSON.stringify(again.calls)).toBe(JSON.stringify(red.calls));
    }
  });

  it('draws a product bare when there’s no page yet', () => {
    for (const key of MOCKUP_KEYS) {
      const { pen, calls } = recordingPen();
      drawMockup(pen, { product: key }, 0.3);
      expect(named(calls, 'drawImage')).toHaveLength(0);
      expect(named(calls, 'fill').length).toBeGreaterThan(0);
      expect(named(calls, 'save').length).toBe(named(calls, 'restore').length);
    }
  });
});

describe('asked for in words', () => {
  const ask = (more: Record<string, unknown>) =>
    DesignKeepPictureInput.safeParse({ workspaceId: WS, designId: DESIGN, ...more });

  it('takes a product, its color and how big the design is', () => {
    const plain = ask({});
    expect(plain.success && plain.data).toMatchObject({ page: 1 });
    expect(plain.success && plain.data.onProduct).toBeUndefined();
    const mug = ask({ onProduct: 'mug', productColor: ' #1f3a6e ', designSize: 60, page: 2 });
    expect(mug.success && mug.data).toMatchObject({
      onProduct: 'mug',
      productColor: '#1f3a6e',
      designSize: 60,
      page: 2,
    });
    for (const key of MOCKUP_KEYS) expect(ask({ onProduct: key }).success).toBe(true);
    // A product that isn't one, and a size past either end, are turned down before anything is asked for.
    expect(ask({ onProduct: 'hoodie' }).success).toBe(false);
    expect(ask({ onProduct: 'mug', designSize: 10 }).success).toBe(false);
    expect(ask({ onProduct: 'mug', designSize: 120 }).success).toBe(false);
  });

  it('is told every product by its key and its name', () => {
    const said = DesignKeepPictureInput.shape.onProduct.description ?? '';
    for (const m of MOCKUPS) {
      expect(said).toContain(m.key);
      expect(said).toContain(m.name.toLowerCase());
    }
  });

  it('says what to do when a color or a product is missing', () => {
    expect(DESIGN_REFUSALS.mockupNotAColor('navy')).toMatch(/“navy” isn’t a color.*hex.*brand/);
    expect(DESIGN_REFUSALS.mockupNoProduct(MOCKUP_KEYS)).toMatch(/onProduct: shirt, mug/);
    // The window's own words.
    expect(DESIGN_WORDS.mockup.open).toBe('See it on a product');
    expect(DESIGN_WORDS.mockup.comesOut(3200, 2400)).toBe(
      'Downloads as a PNG, 3,200 × 2,400 pixels.',
    );
  });
});
