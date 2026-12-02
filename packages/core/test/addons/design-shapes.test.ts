/**
 * More shapes in Design Studio (docs/designstudio.md, "Shapes"), with no database: the drawn shapes' outlines, how a
 * new one starts, the Assistant's step for one, and what a box dragged on the page picks. What's checked is what a
 * person would notice: a saved star is still a star, every shape fills the box it's given, a star starts regular and
 * an arrow long, and a box dragged over a thing's corner picks it.
 */
import { describe, expect, it } from 'vitest';
import type { BrandKit } from '../../src/addons/design/brand';
import { blankDoc, DesignDoc, layerName, SHAPES } from '../../src/addons/design/doc';
import { boxesTouch } from '../../src/addons/design/layout';
import type { DesignStep } from '../../src/addons/design/schemas';
import {
  DRAWN_SHAPE_KEYS,
  DRAWN_SHAPES,
  drawnShape,
  isDrawnShape,
  shapePath,
} from '../../src/addons/design/shapes';
import { DESIGN_SIZES, pageSizeOf } from '../../src/addons/design/sizes';
import { applySteps, outlineOf, type StepsContext } from '../../src/addons/design/steps';
import {
  keepsShape,
  newShape,
  SHAPE_STARTER_NAMES,
  SHAPE_STARTERS,
  withLayers,
} from '../../src/addons/design/things';
import { DESIGN_STEP_WORDS } from '../../src/addons/design/words';

const PAGE = pageSizeOf(DESIGN_SIZES.find((s) => s.key === 'square')!);
const KIT: BrandKit = { color: '#e2572b', font: 'Poppins', logo: null };
const ctx = (): StepsContext => ({ page: PAGE, kit: KIT, pictures: new Map() });
const step = (s: DesignStep): DesignStep => s;

describe('the drawn shapes', () => {
  it('keep the keys saved drawings know them by: a new one goes at the end, none is renamed', () => {
    expect(DRAWN_SHAPE_KEYS.slice(0, 16)).toEqual([
      'triangle',
      'right-triangle',
      'diamond',
      'pentagon',
      'hexagon',
      'octagon',
      'star',
      'burst',
      'arrow',
      'double-arrow',
      'chevron',
      'heart',
      'speech-bubble',
      'plus',
      'parallelogram',
      'trapezoid',
    ]);
    // A box, a circle and a line are what they always were, and come first.
    expect(SHAPES.slice(0, 3)).toEqual(['rect', 'ellipse', 'line']);
    expect(SHAPES.slice(3)).toEqual([...DRAWN_SHAPE_KEYS]);
    expect(DRAWN_SHAPES.map((s) => s.key)).toEqual([...DRAWN_SHAPE_KEYS]);
  });

  it('each has a name, and an outline that starts, closes and fills the box it’s given', () => {
    for (const shape of DRAWN_SHAPES) {
      expect(shape.name.length, shape.key).toBeGreaterThan(2);
      expect(shape.aspect, shape.key).toBeGreaterThan(0.4);
      expect(shape.aspect, shape.key).toBeLessThan(2.5);
      expect(shape.outline[0]![0], shape.key).toBe('M');
      expect(shape.outline.at(-1), shape.key).toEqual(['Z']);
      // Where each stroke ends: inside the square, and reaching all four of its edges.
      const ends = shape.outline.flatMap((s) =>
        s[0] === 'Z' ? [] : [s[0] === 'C' ? ([s[5], s[6]] as const) : ([s[1], s[2]] as const)],
      );
      // A curve's pulls stay inside it too, so no curve bulges out of the box.
      const all = shape.outline.flatMap((s) => (s[0] === 'Z' ? [] : (s.slice(1) as number[])));
      for (const n of all) {
        expect(n, shape.key).toBeGreaterThanOrEqual(0);
        expect(n, shape.key).toBeLessThanOrEqual(1);
      }
      const xs = ends.map((p) => p[0]);
      const ys = ends.map((p) => p[1]);
      expect([Math.min(...xs), Math.max(...xs)], shape.key).toEqual([0, 1]);
      expect([Math.min(...ys), Math.max(...ys)], shape.key).toEqual([0, 1]);
    }
  });

  it('are found by key, and a box, a circle and a line aren’t among them', () => {
    expect(drawnShape('star')?.name).toBe('Star');
    expect(isDrawnShape('heart')).toBe(true);
    for (const plain of ['rect', 'ellipse', 'line', 'rounded', 'nothing'])
      expect(isDrawnShape(plain), plain).toBe(false);
    expect(drawnShape('rect')).toBeUndefined();
  });

  it('give a tile its outline, stretched to the tile', () => {
    expect(shapePath('triangle', 40, 20)).toBe('M20 0L40 20L0 20Z');
    expect(shapePath('heart', 100, 100)).toMatch(/^M50 100C.+Z$/);
    expect(shapePath('rect', 40, 20)).toBe('');
  });
});

describe('a new drawn shape', () => {
  it('is offered after the box, the rounded box, the circle and the line', () => {
    expect(SHAPE_STARTERS.slice(0, 4)).toEqual(['rect', 'rounded', 'ellipse', 'line']);
    expect(SHAPE_STARTERS.slice(4)).toEqual([...DRAWN_SHAPE_KEYS]);
    for (const key of SHAPE_STARTERS) expect(SHAPE_STARTER_NAMES[key], key).toBeTruthy();
  });

  it('starts as wide for its height as it’s meant to look, in the middle of the page', () => {
    const star = newShape(PAGE, 'star', '#2d69d8');
    expect(star).toMatchObject({ shape: 'star', fill: '#2d69d8', stroke: null, radius: 0 });
    expect(Math.abs(star.width / star.height - drawnShape('star')!.aspect)).toBeLessThan(0.01);
    expect(Math.abs(star.x + star.width / 2 - PAGE.width / 2)).toBeLessThanOrEqual(1);
    const arrow = newShape(PAGE, 'arrow', '#2d69d8');
    expect(arrow.width).toBeGreaterThan(arrow.height * 1.5);
  });

  it('keeps its shape when squashing would spoil it, until it’s told otherwise', () => {
    for (const key of ['star', 'burst', 'heart', 'plus', 'pentagon', 'hexagon', 'octagon'] as const)
      expect(keepsShape(newShape(PAGE, key, '#2d69d8')), key).toBe(true);
    for (const key of ['triangle', 'arrow', 'speech-bubble', 'trapezoid', 'rect'] as const)
      expect(keepsShape(newShape(PAGE, key, '#2d69d8')), key).toBe(false);
    // And it's only a start: Keep shape lets a star go.
    const star = { ...newShape(PAGE, 'star', '#2d69d8'), lockRatio: false };
    expect(keepsShape(star)).toBe(false);
  });

  it('is kept in the drawing, and named in Layers', () => {
    const heart = newShape(PAGE, 'heart', '#e03131');
    const kept = DesignDoc.parse(withLayers(blankDoc(), [heart])).pages[0]!.layers[0]!;
    expect(kept).toMatchObject({ kind: 'shape', shape: 'heart', lockRatio: true });
    expect(layerName(kept)).toBe('Heart');
    expect(layerName(newShape(PAGE, 'double-arrow', '#e03131'))).toBe('Two-way arrow');
    // A shape nobody knows is refused, not drawn as a box.
    const odd = withLayers(blankDoc(), [{ ...heart, shape: 'blob' as never }]);
    expect(DesignDoc.safeParse(odd).success).toBe(false);
  });
});

describe('the Assistant’s step for one', () => {
  it('adds a drawn shape in the brand color, and reads it back by its key', () => {
    const made = applySteps(blankDoc(), ctx(), [
      step({ do: 'add_shape', shape: 'star' }),
      step({ do: 'add_shape', shape: 'arrow', color: '#1c7ed6' }),
    ]);
    expect(DesignDoc.safeParse(made.doc).success).toBe(true);
    const [star, arrow] = made.doc.pages[0]!.layers as Extract<
      DesignDoc['pages'][number]['layers'][number],
      { kind: 'shape' }
    >[];
    expect(star).toMatchObject({ shape: 'star', fill: KIT.color, fillFrom: 'brand' });
    expect(arrow).toMatchObject({ shape: 'arrow', fill: '#1c7ed6' });
    expect(outlineOf(made.doc)[0]!.things.map((t) => t.is)).toEqual(['star', 'arrow']);
  });

  it('says what it adds in a person’s words', () => {
    const W = DESIGN_STEP_WORDS;
    expect(W.addShape('star')).toBe('Add a star');
    expect(W.addShape('arrow')).toBe('Add an arrow');
    expect(W.addShape('octagon')).toBe('Add an octagon');
    expect(W.addShape('parallelogram')).toBe('Add a slanted box');
    expect(W.addShape('rect')).toBe('Add a box');
  });
});

describe('a box dragged on the page', () => {
  const thing = { x: 100, y: 100, width: 200, height: 100 };

  it('picks what it touches, however little of it', () => {
    expect(boxesTouch({ x: 0, y: 0, width: 110, height: 110 }, thing)).toBe(true);
    expect(boxesTouch({ x: 290, y: 190, width: 400, height: 400 }, thing)).toBe(true);
    // Wholly inside the thing, and the thing wholly inside it.
    expect(boxesTouch({ x: 150, y: 120, width: 10, height: 10 }, thing)).toBe(true);
    expect(boxesTouch({ x: 0, y: 0, width: 1000, height: 1000 }, thing)).toBe(true);
  });

  it('leaves alone what it stops short of', () => {
    expect(boxesTouch({ x: 0, y: 0, width: 90, height: 500 }, thing)).toBe(false);
    expect(boxesTouch({ x: 0, y: 0, width: 500, height: 90 }, thing)).toBe(false);
    expect(boxesTouch({ x: 310, y: 0, width: 50, height: 500 }, thing)).toBe(false);
    expect(boxesTouch({ x: 0, y: 210, width: 500, height: 50 }, thing)).toBe(false);
  });
});
