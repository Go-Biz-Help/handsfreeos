/**
 * Design Studio's part 14 (docs/designstudio.md, "Graphics"), with no database: our own small drawings to dress a
 * page with. What's checked is what a person would notice: every graphic stays inside its box and uses only the
 * colors it says it has, a new one lands in the middle of the page in the brand color and as wide for its height
 * as it's drawn, its colors are the ones picked, a swap keeps its place, it's drawn part by part by the page's one
 * drawing code, and the Assistant can add one, recolor it and swap it.
 */
import { describe, expect, it } from 'vitest';
import { withBrand } from '../../src/addons/design/brand';
import {
  blankDoc,
  DesignDoc,
  layerName,
  type DesignLayer,
  type GraphicLayer,
} from '../../src/addons/design/doc';
import { emailFromDesign } from '../../src/addons/design/email';
import {
  DESIGN_GRAPHIC_GROUPS,
  DESIGN_GRAPHICS,
  designGraphic,
  designGraphicName,
  findDesignGraphics,
  GRAPHIC_COLORS_MOST,
  graphicColors,
  graphicInks,
  graphicPartColor,
  graphicTile,
  isDesignGraphic,
} from '../../src/addons/design/graphics';
import {
  classOf,
  dressNode,
  makeNode,
  nodeBox,
  type DrawnNode,
  type NodeKit,
} from '../../src/addons/design/nodes';
import { resizedDoc } from '../../src/addons/design/resize';
import { DesignStep as DesignStepSchema, type DesignStep } from '../../src/addons/design/schemas';
import { DESIGN_SIZES, pageSizeOf } from '../../src/addons/design/sizes';
import {
  applySteps,
  outlineOf,
  StepRefused,
  type StepsContext,
} from '../../src/addons/design/steps';
import {
  copyOfLayer,
  graphicSwapped,
  keepsShape,
  newGraphic,
  sizedTo,
  withLayer,
} from '../../src/addons/design/things';

const PAGE = pageSizeOf(DESIGN_SIZES.find((s) => s.key === 'square')!);
const BLUE = '#2d69d8';

const graphic = (key: string, over: Partial<GraphicLayer> = {}): GraphicLayer => ({
  ...newGraphic(PAGE, key, BLUE),
  ...over,
});

// ------------------------------------------------------------------------------------------------ the list

/**
 * Every graphic's key, as drawings keep it. A key is never renamed, reused or removed: a drawing that holds one the
 * list has lost can't be saved again. A new graphic is added here as well as to the list.
 */
const KEYS = [
  'seal-burst',
  'seal-scallop',
  'seal-dotted',
  'rosette',
  'price-tag',
  'ticket',
  'label-notched',
  'shield',
  'stamp',
  'check-seal',
  'ribbon',
  'ribbon-wavy',
  'corner-sash',
  'pennant',
  'bunting',
  'banner-hanging',
  'wavy-line',
  'zigzag-line',
  'dotted-line',
  'dashed-line',
  'double-line',
  'swoosh',
  'scribble-underline',
  'divider-diamond',
  'divider-star',
  'divider-dots',
  'brush-stroke',
  'blob',
  'blob-bean',
  'blob-wobbly',
  'arch',
  'half-circle',
  'quarter-circle',
  'sunburst',
  'slanted-bars',
  'dot-grid',
  'rings',
  'waves',
  'sparkles',
  'arrow-curved',
  'arrow-loop',
  'ring-drawn',
  'pop-lines',
  'shine-lines',
  'squiggle',
  'crown',
  'lightning',
  'hearts',
  'confetti',
  'five-stars',
  'cloud',
  'sun',
  'sprig',
  'flower',
  'snowflake',
  'corner-marks',
  'border-double',
  'border-stitched',
  'laurel',
];

describe('the graphics', () => {
  it('are the ones drawings may already hold: none renamed, none gone', () => {
    expect(DESIGN_GRAPHICS.map((g) => g.key)).toEqual(KEYS);
    expect(new Set(KEYS).size).toBe(KEYS.length);
  });

  it('each has a key, a name of its own, a kind, and several of every kind', () => {
    const names = new Set<string>();
    for (const g of DESIGN_GRAPHICS) {
      expect(g.key, g.key).toMatch(/^[a-z][a-z-]{1,30}[a-z]$/);
      expect(g.name.trim(), g.key).toBe(g.name);
      expect(names.has(g.name), g.name).toBe(false);
      names.add(g.name);
      expect(DESIGN_GRAPHIC_GROUPS, g.key).toContain(g.group);
      expect(g.words, g.key).toMatch(/^[a-z ]+$/);
      expect(g.aspect, g.key).toBeGreaterThan(0.3);
      expect(g.aspect, g.key).toBeLessThan(20);
    }
    for (const group of DESIGN_GRAPHIC_GROUPS)
      expect(DESIGN_GRAPHICS.filter((g) => g.group === group).length, group).toBeGreaterThanOrEqual(
        4,
      );
  });

  it('each stays inside its box, so nothing is cut off at the frame round it', () => {
    for (const g of DESIGN_GRAPHICS) {
      expect(g.parts.length, g.key).toBeGreaterThan(0);
      for (const part of g.parts) {
        // A line is drawn half its thickness either side of where it runs.
        const half = part.line ? part.line / 2 : 0;
        const shorter = Math.min(1, 1 / g.aspect);
        const longer = Math.min(1, g.aspect);
        for (const s of part.outline) {
          if (s[0] === 'Z') continue;
          const ends = s[0] === 'C' ? [s[5], s[6]] : [s[1], s[2]];
          // Half a line's thickness, as a share of each side: the shorter side is the one it's measured by.
          const slackX = 0.011 + half * (g.aspect >= 1 ? shorter : 1);
          const slackY = 0.011 + half * (g.aspect >= 1 ? 1 : longer);
          expect(ends[0]!, `${g.key} x`).toBeGreaterThanOrEqual(-slackX);
          expect(ends[0]!, `${g.key} x`).toBeLessThanOrEqual(1 + slackX);
          expect(ends[1]!, `${g.key} y`).toBeGreaterThanOrEqual(-slackY);
          expect(ends[1]!, `${g.key} y`).toBeLessThanOrEqual(1 + slackY);
        }
      }
    }
  });

  it('each uses only the colors it says it has, and every color it says it has', () => {
    for (const g of DESIGN_GRAPHICS) {
      const has = graphicColors(g.key);
      expect(has, g.key).toBe(1 + g.more.length);
      expect(has, g.key).toBeLessThanOrEqual(GRAPHIC_COLORS_MOST);
      const used = new Set(g.parts.map((p) => p.ink));
      expect([...used].sort(), g.key).toEqual(Array.from({ length: has }, (_, i) => i));
      for (const c of g.more) expect(c, g.key).toMatch(/^#[0-9a-f]{6}$/);
      for (const part of g.parts) {
        if (part.line !== undefined) {
          expect(part.line, g.key).toBeGreaterThan(0);
          expect(part.line, g.key).toBeLessThan(0.6);
        }
        if (part.shade !== undefined) expect(Math.abs(part.shade), g.key).toBeLessThanOrEqual(1);
      }
    }
  });

  it('are found by a plain word, by name first, and by their kind', () => {
    expect(findDesignGraphics('').length).toBe(DESIGN_GRAPHICS.length);
    expect(findDesignGraphics('ribbon')[0]!.key).toBe('ribbon');
    expect(findDesignGraphics('award').map((g) => g.key)).toEqual(
      expect.arrayContaining(['rosette', 'laurel']),
    );
    expect(findDesignGraphics('grand opening').map((g) => g.key)).toEqual(
      expect.arrayContaining(['bunting', 'confetti']),
    );
    expect(findDesignGraphics('zzz')).toEqual([]);
    const lines = findDesignGraphics('', 'lines');
    expect(lines.length).toBeGreaterThan(5);
    expect(lines.every((g) => g.group === 'lines')).toBe(true);
    expect(findDesignGraphics('star', 'lines').map((g) => g.key)).toEqual(['divider-star']);
  });

  it('are known by their keys, and anything else is no graphic', () => {
    expect(isDesignGraphic('ribbon')).toBe(true);
    expect(isDesignGraphic('Ribbon')).toBe(false);
    expect(isDesignGraphic(undefined)).toBe(false);
    expect(designGraphic('nope')).toBeNull();
    expect(designGraphicName('seal-burst')).toBe('Burst seal');
    expect(designGraphicName('nope')).toBe('Graphic');
  });
});

// ------------------------------------------------------------------------------------------------ colors

describe('a graphic’s colors', () => {
  it('are its main one, then the ones picked, else the ones it starts in', () => {
    expect(graphicInks('seal-burst', BLUE)).toEqual([BLUE, '#ffffff', BLUE]);
    expect(graphicInks('seal-burst', BLUE, '#000000')).toEqual([BLUE, '#000000', BLUE]);
    expect(graphicInks('bunting', BLUE)).toEqual([BLUE, '#f2c200', '#e03131']);
    expect(graphicInks('bunting', BLUE, null, '#111111')).toEqual([BLUE, '#f2c200', '#111111']);
    // One color: the others come out as it, and are never drawn.
    expect(graphicInks('ribbon', BLUE)).toEqual([BLUE, BLUE, BLUE]);
  });

  it('a part can be a deeper or a paler shade of its color: a ribbon’s tails are deeper than its band', () => {
    const ribbon = designGraphic('ribbon')!;
    const inks = graphicInks('ribbon', BLUE);
    const colors = ribbon.parts.map((p) => graphicPartColor(p, inks));
    const light = (hex: string) =>
      [1, 3, 5].reduce((n, i) => n + parseInt(hex.slice(i, i + 2), 16), 0);
    // Tails, tails, folds, band.
    expect(colors[3]).toBe(BLUE);
    expect(light(colors[0]!)).toBeLessThan(light(BLUE));
    expect(light(colors[2]!)).toBeLessThan(light(colors[0]!));
    // The back wave is paler than the front one.
    const waves = designGraphic('waves')!;
    expect(light(graphicPartColor(waves.parts[0]!, inks))).toBeGreaterThan(light(BLUE));
    expect(graphicPartColor(waves.parts[1]!, inks)).toBe(BLUE);
  });

  it('a tile is the graphic’s own parts, stretched to the tile and in the colors given', () => {
    const tile = graphicTile('seal-burst', 56, 56, graphicInks('seal-burst', BLUE));
    expect(tile).toHaveLength(2);
    expect(tile[0]).toMatchObject({ fill: BLUE });
    expect(tile[0]!.d.startsWith('M28 0')).toBe(true);
    expect(tile[1]).toMatchObject({ stroke: '#ffffff' });
    expect(tile[1]!.strokeWidth).toBeCloseTo(0.016 * 56, 1);
    expect(tile[1]!.fill).toBeUndefined();
    expect(graphicTile('nope', 56, 56, [BLUE])).toEqual([]);
  });
});

// ------------------------------------------------------------------------------------------------ on the page

describe('a new graphic', () => {
  it('lands in the middle of the page, as wide for its height as it’s drawn, in the color given', () => {
    const seal = newGraphic(PAGE, 'seal-burst', BLUE);
    expect(seal).toMatchObject({ kind: 'graphic', graphic: 'seal-burst', color: BLUE });
    expect(seal.width).toBe(324);
    expect(seal.height).toBe(324);
    expect(seal.x + seal.width / 2).toBeCloseTo(PAGE.width / 2, 0);
    expect(seal.y + seal.height / 2).toBeCloseTo(PAGE.height / 2, 0);
    expect(seal.colorFrom).toBeUndefined();
    expect(seal.color2).toBeUndefined();
    // A long one is six tenths of the page across.
    const ribbon = newGraphic(PAGE, 'ribbon', BLUE);
    expect(ribbon.width).toBe(648);
    expect(ribbon.width / ribbon.height).toBeCloseTo(3.6, 1);
    // A tall one is no wider than three tenths of the page's shorter side.
    const banner = newGraphic(PAGE, 'banner-hanging', BLUE);
    expect(banner.width).toBe(324);
    expect(banner.height).toBe(540);
  });

  it('in the brand color it follows the brand kit: its main color changes when the kit’s does', () => {
    const l = newGraphic(PAGE, 'bunting', '#e2572b', 0, true);
    expect(l.colorFrom).toBe('brand');
    const doc = withLayer(blankDoc(), { ...l, color2: '#111111' });
    const next = withBrand(doc, { color: '#0b7285', font: null, logo: null }, PAGE);
    expect(next.pages[0]!.layers[0]).toMatchObject({ color: '#0b7285', color2: '#111111' });
    // One in a color of its own stays as it is.
    const own = withLayer(blankDoc(), newGraphic(PAGE, 'bunting', '#e2572b'));
    expect(withBrand(own, { color: '#0b7285', font: null, logo: null }, PAGE)).toBe(own);
  });

  it('a seal starts keeping its shape and a ribbon doesn’t, and either can be told otherwise', () => {
    expect(newGraphic(PAGE, 'seal-burst', BLUE).lockRatio).toBe(true);
    expect(keepsShape(newGraphic(PAGE, 'seal-burst', BLUE))).toBe(true);
    expect(newGraphic(PAGE, 'ribbon', BLUE).lockRatio).toBeUndefined();
    expect(keepsShape(newGraphic(PAGE, 'ribbon', BLUE))).toBe(false);
    // A size typed for one that keeps its shape works out its other side; one that doesn't takes either alone.
    expect(sizedTo(graphic('seal-burst'), { width: 200 })).toEqual({ width: 200, height: 200 });
    expect(sizedTo(graphic('ribbon'), { width: 900 })).toEqual({ width: 900 });
    expect(sizedTo(graphic('ribbon', { lockRatio: true }), { width: 720 })).toEqual({
      width: 720,
      height: 200,
    });
  });

  it('is kept by a drawing, and one nobody knows is refused', () => {
    const keep = (l: GraphicLayer) => DesignDoc.safeParse(withLayer(blankDoc(), l));
    expect(keep(graphic('confetti', { color2: '#111111', color3: '#222222' })).success).toBe(true);
    expect(keep(graphic('ribbon')).success).toBe(true);
    expect(keep({ ...graphic('ribbon'), graphic: 'nope' }).success).toBe(false);
    expect(keep({ ...graphic('ribbon'), color2: 'red' }).success).toBe(false);
  });

  it('is called by its name in Layers, and a copy of it is the same graphic in the same colors', () => {
    const l = graphic('laurel', { color2: '#111111' });
    expect(layerName(l)).toBe('Laurel wreath');
    const copy = copyOfLayer(l, PAGE) as GraphicLayer;
    expect(copy).toMatchObject({ graphic: 'laurel', color: BLUE, color2: '#111111' });
    expect(copy.id).not.toBe(l.id);
  });

  it('resizes with the page it’s on', () => {
    const doc = withLayer(blankDoc(), graphic('seal-burst', { x: 100, y: 100 }));
    const twice = resizedDoc(doc, PAGE, { width: PAGE.width * 2, height: PAGE.height * 2 });
    expect(twice.pages[0]!.layers[0]).toMatchObject({ x: 200, y: 200, width: 648, height: 648 });
  });
});

describe('swapping a graphic for another', () => {
  it('keeps it as wide, in the new one’s shape, about its middle, and its other colors start again', () => {
    const was = graphic('seal-burst', {
      x: 300,
      y: 300,
      width: 360,
      height: 360,
      color2: '#111111',
    });
    const next = { ...was, ...graphicSwapped(was, 'ribbon') };
    expect(next.graphic).toBe('ribbon');
    expect(next.width).toBe(360);
    expect(next.height).toBe(100);
    expect(next.x).toBe(300);
    expect(next.y + next.height / 2).toBeCloseTo(480);
    expect(next.color).toBe(BLUE);
    expect(next.color2).toBeUndefined();
    // A ribbon stretches; a seal keeps its shape.
    expect(next.lockRatio).toBeUndefined();
    expect(graphicSwapped(next, 'shield').lockRatio).toBe(true);
  });

  it('a turned one keeps its middle too', () => {
    const was = graphic('seal-burst', { x: 500, y: 200, width: 200, height: 200, rotation: 90 });
    // Turned a quarter, its middle is 100 left of and 100 below its corner.
    const next = { ...was, ...graphicSwapped(was, 'ribbon') };
    const tall = next.height;
    const middle = { x: next.x - tall / 2, y: next.y + next.width / 2 };
    expect(middle.x).toBeCloseTo(400);
    expect(middle.y).toBeCloseTo(300);
  });
});

// ------------------------------------------------------------------------------------------------ drawing

interface Stroke {
  readonly what: 'fill' | 'line';
  readonly color: unknown;
  readonly thick?: number;
  /** Where its first point is. */
  readonly from: readonly [number, number];
  readonly points: number;
}

/** A pen that writes down what it's asked to fill and to draw, in what color. */
class FakePen {
  readonly drawn: Stroke[] = [];
  private set: Record<string, unknown> = {};
  private path: [number, number][] = [];
  beginPath() {
    this.path = [];
  }
  closePath() {}
  moveTo(x: number, y: number) {
    this.path.push([x, y]);
  }
  lineTo(x: number, y: number) {
    this.path.push([x, y]);
  }
  bezierCurveTo(_a: number, _b: number, _c: number, _d: number, x: number, y: number) {
    this.path.push([x, y]);
  }
  setAttr(name: string, value: unknown) {
    this.set[name] = value;
  }
  fill() {
    this.drawn.push({
      what: 'fill',
      color: this.set.fillStyle,
      from: this.path[0]!,
      points: this.path.length,
    });
  }
  stroke() {
    this.drawn.push({
      what: 'line',
      color: this.set.strokeStyle,
      thick: Number(this.set.lineWidth),
      from: this.path[0]!,
      points: this.path.length,
    });
  }
  rect() {}
  fillStrokeShape() {}
}

class FakeRect implements DrawnNode {
  readonly attrs: Record<string, unknown>;
  constructor(config: Record<string, unknown>) {
    this.attrs = { ...config };
  }
  setAttrs(attrs: Record<string, unknown>) {
    Object.assign(this.attrs, attrs);
  }
  getAttr(name: string) {
    return this.attrs[name];
  }
  getClassName() {
    return 'Rect';
  }
  private n(name: string) {
    return Number(this.attrs[name] ?? 0);
  }
  x = () => this.n('x');
  y = () => this.n('y');
  width = () => this.n('width');
  height = () => this.n('height');
  scaleX = () => 1;
  scaleY = () => 1;
  rotation = () => this.n('rotation');
  getAbsoluteScale = () => ({ x: 1, y: 1 });
}
const FAKE = { Rect: FakeRect } as unknown as NodeKit;
const none = {
  srcOf: () => '',
  have: () => undefined,
  load: () => Promise.reject(new Error('no pictures here')),
};

function dressed(l: GraphicLayer): FakeRect {
  const node = makeNode(FAKE, l) as FakeRect;
  dressNode(node, l, none, () => undefined);
  return node;
}
function drawnBy(node: FakeRect): Stroke[] {
  const pen = new FakePen();
  (node.attrs.sceneFunc as (pen: FakePen, shape: FakeRect) => void)(pen, node);
  return pen.drawn;
}

describe('how a graphic is drawn', () => {
  it('is a box told how to draw itself, read by its box on the page', () => {
    const l = graphic('seal-burst', { x: 40, y: 60, width: 200, height: 200 });
    expect(classOf(l)).toBe('Rect');
    const node = dressed(l);
    expect(nodeBox(node)).toMatchObject({ x: 40, y: 60, width: 200, height: 200 });
    expect(node.attrs).toMatchObject({ rotation: 0, graphic: 'seal-burst' });
    expect(dressed({ ...l, rotation: 15 }).attrs.rotation).toBe(15);
    expect(typeof node.attrs.sceneFunc).toBe('function');
    // Picked anywhere in its box: a wavy line's thin stroke would be hard to hit.
    expect(typeof node.attrs.hitFunc).toBe('function');
  });

  it('each part is drawn in turn, bottom first, stretched to the box and in its own color', () => {
    const drawn = drawnBy(dressed(graphic('seal-burst', { width: 200, height: 200 })));
    expect(drawn.map((d) => [d.what, d.color])).toEqual([
      ['fill', BLUE],
      ['line', '#ffffff'],
    ]);
    // The burst's first point is the top of the box, in the middle.
    expect(drawn[0]!.from[0]).toBeCloseTo(100);
    expect(drawn[0]!.from[1]).toBeCloseTo(0);
    expect(drawn[0]!.points).toBe(40);
    // The ring's line is its share of the box's side.
    expect(drawn[1]!.thick).toBeCloseTo(3.2);
  });

  it('the colors picked are the ones drawn', () => {
    const l = graphic('bunting', { color2: '#111111', color3: '#222222' });
    const colors = drawnBy(dressed(l)).map((d) => d.color);
    // Six flags in three colors by turns, then the string in a deeper shade of the first.
    expect(colors.slice(0, 6)).toEqual([BLUE, '#111111', '#222222', BLUE, '#111111', '#222222']);
    expect(colors[6]).not.toBe(BLUE);
  });

  it('a line stays even when the graphic is stretched: as thick as its share of the shorter side', () => {
    const base = drawnBy(dressed(graphic('wavy-line', { width: 600, height: 100 })))[0]!;
    const long = drawnBy(dressed(graphic('wavy-line', { width: 1200, height: 100 })))[0]!;
    const big = drawnBy(dressed(graphic('wavy-line', { width: 1200, height: 200 })))[0]!;
    expect(base.thick).toBeCloseTo(16);
    expect(long.thick).toBeCloseTo(16);
    expect(big.thick).toBeCloseTo(32);
  });

  it('a see-through graphic is set up to fade as one thing, so one part never shows through another', () => {
    const node = dressed(graphic('rosette', { opacity: 0.5 }));
    // A fill and an edge on the shape make the engine draw it to one side and fade the result.
    expect(node.attrs.fill).toBe(BLUE);
    expect(node.attrs.stroke).toBe(BLUE);
    expect(Number(node.attrs.strokeWidth)).toBeGreaterThan(0);
    expect(Number(node.attrs.strokeWidth)).toBeLessThan(0.01);
    expect(node.attrs.opacity).toBe(0.5);
  });

  it('a graphic nobody knows draws nothing, and doesn’t stop the page drawing', () => {
    const node = dressed(graphic('ribbon'));
    node.setAttrs({ graphic: 'nope' });
    expect(drawnBy(node)).toEqual([]);
  });
});

describe('Make it an email', () => {
  it('keeps a graphic as part of a picture: an email has no drawings of its own', () => {
    const l = {
      ...graphic('ribbon', { x: 100, y: 100, width: 600, height: 167 }),
      id: 'aaaaaaaa01',
    };
    const made = emailFromDesign({
      doc: { v: 1, pages: [{ id: 'pppppppp01', background: '#ffffff', layers: [l] }] },
      page: { width: 816, height: 1056 },
      boxes: { aaaaaaaa01: { x: 100, y: 100, width: 600, height: 167 } },
      workspaceId: '11111111-2222-4333-8444-555555555555',
    });
    expect(made.slices).toHaveLength(1);
  });
});

// ------------------------------------------------------------------------------------------------ the Assistant

describe('the Assistant’s steps', () => {
  const ctx = (): StepsContext => ({
    page: PAGE,
    kit: { color: '#e2572b', font: 'Poppins', logo: null },
    pictures: new Map(),
  });
  const step = (s: DesignStep): DesignStep => s;
  const thing = (doc: DesignDoc, id: string): DesignLayer =>
    doc.pages.flatMap((p) => p.layers).find((l) => l.id === id)!;
  const refused = (run: () => unknown): string => {
    try {
      run();
    } catch (err) {
      if (err instanceof StepRefused) return err.message;
      throw err;
    }
    throw new Error('not refused');
  };

  it('take a graphic by its key and its colors, and the step’s own words name every graphic', () => {
    const ok = (s: Record<string, unknown>) => DesignStepSchema.safeParse(s).success;
    expect(ok({ do: 'add_graphic', graphic: 'ribbon', color2: '#ffffff', color3: 'black' })).toBe(
      true,
    );
    expect(ok({ do: 'add_graphic', graphic: 'x'.repeat(41) })).toBe(false);
    const said = DesignStepSchema.shape.graphic.description ?? '';
    for (const g of DESIGN_GRAPHICS) expect(said, g.key).toContain(g.key);
  });

  it('add one in the brand color, which then follows the kit, and say what was added', () => {
    const done = applySteps(blankDoc(), ctx(), [step({ do: 'add_graphic', graphic: 'ribbon' })]);
    const l = done.doc.pages[0]!.layers[0] as GraphicLayer;
    expect(l).toMatchObject({
      kind: 'graphic',
      graphic: 'ribbon',
      color: '#e2572b',
      colorFrom: 'brand',
    });
    expect(done.said[0]).toBe('Add a graphic: Ribbon');
    expect(done.added[0]).toMatchObject({ thingId: l.id, page: 1 });
  });

  it('add one by a word for what it shows, with its colors, its size and its place', () => {
    const done = applySteps(blankDoc(), ctx(), [
      step({
        do: 'add_graphic',
        graphic: 'prize',
        color: '#111111',
        color2: 'white',
        x: 40,
        y: 50,
        width: 200,
      }),
    ]);
    const l = done.doc.pages[0]!.layers[0] as GraphicLayer;
    expect(l).toMatchObject({
      graphic: 'rosette',
      color: '#111111',
      color2: '#ffffff',
      x: 40,
      y: 50,
    });
    expect(l.colorFrom).toBeUndefined();
    // A rosette keeps its shape: its height follows the width said.
    expect(l.width).toBe(200);
    expect(l.height).toBeCloseTo(200 / designGraphic('rosette')!.aspect, 0);
  });

  it('say which graphic when none is said, and offer some when the word finds none', () => {
    expect(refused(() => applySteps(blankDoc(), ctx(), [step({ do: 'add_graphic' })]))).toContain(
      'Say which graphic',
    );
    const why = refused(() =>
      applySteps(blankDoc(), ctx(), [step({ do: 'add_graphic', graphic: 'spaceship' })]),
    );
    expect(why).toContain('No graphic here shows “spaceship”');
    expect(why).toContain('Ribbon');
  });

  const start = withLayer(
    blankDoc(),
    graphic('bunting', { x: 100, y: 100, width: 400, height: 100 }),
  );
  const id = start.pages[0]!.layers[0]!.id;

  it('recolor one: its main color, its second and its third', () => {
    const done = applySteps(start, ctx(), [
      step({ do: 'change', thingId: id, color: 'brand', color2: '#111111', color3: 'white' }),
    ]);
    expect(thing(done.doc, id)).toMatchObject({
      color: '#e2572b',
      colorFrom: 'brand',
      color2: '#111111',
      color3: '#ffffff',
    });
    expect(done.said[0]).toContain('its color');
    expect(done.said[0]).toContain('its other colors');
    // Reading the design back says what it is and every color it has.
    const read = JSON.stringify(outlineOf(done.doc));
    expect(read).toContain('"is":"graphic"');
    expect(read).toContain('"graphic":"bunting"');
    expect(read).toContain('"color2":"#111111"');
    expect(read).toContain('"color3":"#ffffff"');
  });

  it('refuse a color the graphic doesn’t have, saying how many it’s drawn in', () => {
    const ribbon = withLayer(blankDoc(), graphic('ribbon'));
    const ribbonId = ribbon.pages[0]!.layers[0]!.id;
    expect(
      refused(() =>
        applySteps(ribbon, ctx(), [step({ do: 'change', thingId: ribbonId, color2: 'white' })]),
      ),
    ).toContain('Ribbon is drawn in one color');
    const seal = withLayer(blankDoc(), graphic('seal-burst'));
    const sealId = seal.pages[0]!.layers[0]!.id;
    expect(
      refused(() =>
        applySteps(seal, ctx(), [step({ do: 'change', thingId: sealId, color3: 'white' })]),
      ),
    ).toContain('Burst seal is drawn in two colors');
    // A one-color graphic reads back with one color.
    expect(JSON.stringify(outlineOf(ribbon))).not.toContain('color2');
  });

  it('swap one for another where it sits, and refuse parts a graphic doesn’t have', () => {
    const done = applySteps(start, ctx(), [step({ do: 'change', thingId: id, graphic: 'ribbon' })]);
    const l = thing(done.doc, id) as GraphicLayer;
    expect(l).toMatchObject({ graphic: 'ribbon', width: 400, x: 100 });
    expect(l.height).toBeCloseTo(111.11, 1);
    expect(l.y + l.height / 2).toBeCloseTo(150, 1);
    expect(done.said[0]).toContain('which graphic it is');
    expect(
      refused(() => applySteps(start, ctx(), [step({ do: 'change', thingId: id, text: 'Hi' })])),
    ).toContain('That’s a graphic, so it has no words');
    expect(
      refused(() => applySteps(start, ctx(), [step({ do: 'change', thingId: id, fill: 'red' })])),
    ).toContain('That’s a graphic');
    // And a graphic's own parts are refused on something else.
    const box = applySteps(blankDoc(), ctx(), [step({ do: 'add_shape', shape: 'rect' })]);
    const boxId = box.added[0]!.thingId!;
    expect(
      refused(() =>
        applySteps(box.doc, ctx(), [step({ do: 'change', thingId: boxId, graphic: 'ribbon' })]),
      ),
    ).toContain('That’s a shape');
    expect(
      refused(() =>
        applySteps(box.doc, ctx(), [step({ do: 'change', thingId: boxId, color2: 'red' })]),
      ),
    ).toContain('That’s a shape');
  });

  it('resize one: a ribbon either way alone, a seal keeping its shape, and either told to keep it or let go', () => {
    const wide = applySteps(start, ctx(), [step({ do: 'change', thingId: id, width: 800 })]);
    expect(thing(wide.doc, id)).toMatchObject({ width: 800, height: 100 });
    const kept = applySteps(start, ctx(), [
      step({ do: 'change', thingId: id, lockRatio: true, width: 800 }),
    ]);
    expect(thing(kept.doc, id)).toMatchObject({ width: 800, height: 200, lockRatio: true });
    expect(JSON.stringify(outlineOf(kept.doc))).toContain('"ratio"');
    const seal = withLayer(blankDoc(), graphic('seal-burst'));
    const sealId = seal.pages[0]!.layers[0]!.id;
    const tall = applySteps(seal, ctx(), [step({ do: 'change', thingId: sealId, height: 100 })]);
    expect(thing(tall.doc, sealId)).toMatchObject({ width: 100, height: 100 });
    const free = applySteps(seal, ctx(), [
      step({ do: 'change', thingId: sealId, lockRatio: false, height: 100 }),
    ]);
    expect(thing(free.doc, sealId)).toMatchObject({ width: 324, height: 100 });
    expect((thing(free.doc, sealId) as GraphicLayer).lockRatio).toBeUndefined();
  });
});
