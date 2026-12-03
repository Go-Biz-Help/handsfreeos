/**
 * 3D shapes and words in Design Studio (docs/designstudio.md, "3D"), with no database: the numbers (./threed.ts),
 * what a drawing may keep, how a 3D thing is drawn, and the Assistant's steps. What's checked is what a person would
 * notice: a thing seen straight on shows no depth, its depth runs away from the way it faces, its sides are a shade
 * of its own color, the face is drawn last and in its own colors, words in 3D show without an effect, and a thing
 * made flat again keeps nothing of it.
 */
import { describe, expect, it } from 'vitest';
import {
  blankDoc,
  DesignDoc,
  takesThreeD,
  ThreeD,
  threeDBase,
  threeDOf,
  type DesignLayer,
  type DesignPicture,
  type ShapeLayer,
  type TextLayer,
} from '../../src/addons/design/doc';
import { emailFromDesign } from '../../src/addons/design/email';
import { dressNode, makeNode, type DrawnNode, type NodeKit } from '../../src/addons/design/nodes';
import { DesignStep } from '../../src/addons/design/schemas';
import { DESIGN_SIZES, pageSizeOf } from '../../src/addons/design/sizes';
import {
  applySteps,
  outlineOf,
  StepRefused,
  type StepsContext,
} from '../../src/addons/design/steps';
import {
  newEffect,
  newImage,
  newShape,
  newText,
  newThreeD,
  withLayers,
} from '../../src/addons/design/things';
import {
  THREE_D_NEW,
  THREE_D_TURN_MOST,
  threeDBack,
  threeDDeep,
  threeDFace,
  threeDShadow,
  threeDSide,
} from '../../src/addons/design/threed';
import type { BrandKit } from '../../src/addons/design/brand';

const WS = '11111111-1111-4111-8111-111111111111';
const PAGE = pageSizeOf(DESIGN_SIZES.find((s) => s.key === 'square')!);
const KIT: BrandKit = { color: '#e2572b', font: 'Poppins', logo: null };
const OWN: DesignPicture = {
  from: 'pictures',
  path: `${WS}/22222222-2222-4222-8222-222222222222.webp`,
  width: 1600,
  height: 1200,
};
const OWN_ID = '22222222-2222-4222-8222-222222222222';
const thing = (doc: DesignDoc, id: string): DesignLayer =>
  doc.pages.flatMap((p) => p.layers).find((l) => l.id === id)!;
const near = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(1e-9);

// ------------------------------------------------------------------------------------------------ the numbers

describe('3D’s numbers', () => {
  it('leave a face as it is seen straight on, and make it narrower, shorter and slanted as it turns and tips', () => {
    expect(threeDFace(0, 0)).toEqual({ a: 1, b: 0, d: 1 });
    const turned = threeDFace(60, 0);
    near(turned.a, 0.5);
    near(turned.b, 0);
    near(turned.d, 1);
    const tipped = threeDFace(0, -60);
    near(tipped.a, 1);
    near(tipped.d, 0.5);
    // Both: slanted too. Turned left and tipped up, its right side rises.
    expect(threeDFace(-20, 15).b).toBeLessThan(0);
    expect(threeDFace(20, 15).b).toBeGreaterThan(0);
    // Never past its most, whatever is asked: there's always a face left.
    expect(threeDFace(500, -500)).toEqual(threeDFace(THREE_D_TURN_MOST, -THREE_D_TURN_MOST));
    expect(threeDFace(Number.NaN, 0)).toEqual({ a: 1, b: 0, d: 1 });
  });

  it('put the back behind the face: away from the way it faces, and nowhere to be seen straight on', () => {
    const base = 200;
    expect(threeDBack({ depth: 1, turn: 0, tilt: 0 }, base)).toEqual({ x: -0, y: 0 });
    // Turned to the left, its depth shows on its right; to the right, on its left.
    expect(threeDBack({ depth: 0.5, turn: -30, tilt: 0 }, base).x).toBeGreaterThan(0);
    expect(threeDBack({ depth: 0.5, turn: 30, tilt: 0 }, base).x).toBeLessThan(0);
    // Tipped up, its depth shows below; tipped down, above.
    expect(threeDBack({ depth: 0.5, turn: 0, tilt: 30 }, base).y).toBeGreaterThan(0);
    expect(threeDBack({ depth: 0.5, turn: 0, tilt: -30 }, base).y).toBeLessThan(0);
    // What it starts as: below and to the right, as most depth is drawn.
    const starts = threeDBack(THREE_D_NEW, base);
    expect(starts.x).toBeGreaterThan(0);
    expect(starts.y).toBeGreaterThan(0);
    // Never further than it is deep.
    for (const turn of [-60, -20, 0, 35, 60])
      for (const tilt of [-60, 0, 15, 60]) {
        const back = threeDBack({ depth: 0.7, turn, tilt }, base);
        expect(Math.hypot(back.x, back.y)).toBeLessThanOrEqual(threeDDeep(0.7, base) + 1e-9);
      }
  });

  it('make depth a share of the thing’s own size, with a little even at none', () => {
    expect(threeDDeep(0, 100)).toBeGreaterThan(0);
    expect(threeDDeep(1, 100)).toBe(50);
    expect(threeDDeep(0.5, 200)).toBe(2 * threeDDeep(0.5, 100));
    expect(threeDDeep(7, 100)).toBe(threeDDeep(1, 100));
    expect(threeDDeep(0.5, -3)).toBe(0);
  });

  it('give sides a darker shade of the thing’s own color, and a paler one where it’s nearly black', () => {
    const bright = (c: string) => {
      const n = Number.parseInt(c.slice(1), 16);
      return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
    };
    for (const own of ['#e2572b', '#ffffff', '#f2c200', '#1f3a6e', '#2f9e44']) {
      expect(threeDSide(own), own).toMatch(/^#[0-9a-f]{6}$/);
      expect(bright(threeDSide(own)), own).toBeLessThan(bright(own));
    }
    for (const own of ['#000000', '#1c1d21'])
      expect(bright(threeDSide(own)), own).toBeGreaterThan(bright(own) + 40);
  });

  it('give a shadow that’s softer, lower and darker the more of it there is, and none at none', () => {
    expect(threeDShadow(0, 200)).toBeNull();
    expect(threeDShadow(0.5, 0)).toBeNull();
    const some = threeDShadow(0.3, 200)!;
    const lots = threeDShadow(1, 200)!;
    expect(lots.blur).toBeGreaterThan(some.blur);
    expect(lots.down).toBeGreaterThan(some.down);
    expect(lots.shows).toBeGreaterThan(some.shows);
    expect(lots.shows).toBeLessThan(1);
  });
});

// ------------------------------------------------------------------------------------------------ in a drawing

const box = (over: Partial<ShapeLayer> = {}): ShapeLayer => ({
  ...(newShape(PAGE, 'rect', '#1c7ed6') as ShapeLayer),
  x: 100,
  y: 100,
  width: 400,
  height: 200,
  ...over,
});
const heading = (over: Partial<TextLayer> = {}): TextLayer => ({
  ...newText(PAGE, 'heading', { text: 'Spring special', font: 'Poppins', color: '#1a1d23' }),
  ...over,
});

describe('3D in a drawing', () => {
  it('is kept on a shape and on words, starts as a little depth below and to the right, and stays in its limits', () => {
    expect(ThreeD.parse({})).toEqual(THREE_D_NEW);
    expect(newThreeD()).toEqual(THREE_D_NEW);
    const doc = withLayers(blankDoc(), [
      { ...box(), threeD: newThreeD() },
      { ...heading(), threeD: { ...newThreeD(), color: '#f2c200' } },
    ]);
    const kept = DesignDoc.parse(doc);
    expect((kept.pages[0]!.layers[0] as ShapeLayer).threeD).toEqual(THREE_D_NEW);
    expect((kept.pages[0]!.layers[1] as TextLayer).threeD?.color).toBe('#f2c200');
    for (const bad of [
      { depth: 1.2 },
      { turn: 61 },
      { tilt: -61 },
      { shadow: -0.1 },
      { color: 'red' },
    ])
      expect(ThreeD.safeParse({ ...THREE_D_NEW, ...bad }).success, JSON.stringify(bad)).toBe(false);
    // An older drawing has none, and is flat.
    expect(
      (DesignDoc.parse(withLayers(blankDoc(), [box()])).pages[0]!.layers[0] as ShapeLayer).threeD,
    ).toBeUndefined();
  });

  it('is for words and for any shape but a line or an empty frame', () => {
    expect(takesThreeD(box())).toBe(true);
    expect(takesThreeD(box({ shape: 'ellipse' }))).toBe(true);
    expect(takesThreeD(box({ shape: 'star' }))).toBe(true);
    expect(takesThreeD(heading())).toBe(true);
    expect(takesThreeD(box({ shape: 'line' }))).toBe(false);
    expect(takesThreeD(box({ forPicture: true }))).toBe(false);
    expect(takesThreeD(newImage(PAGE, OWN))).toBe(false);
    // Carried by one that can't be 3D, it isn't read.
    expect(threeDOf(box({ shape: 'line', threeD: newThreeD() }))).toBeUndefined();
    expect(threeDOf(box({ forPicture: true, threeD: newThreeD() }))).toBeUndefined();
    expect(threeDOf(box({ threeD: newThreeD() }))).toEqual(THREE_D_NEW);
  });

  it('measures depth by words’ size or a shape’s shorter side, and shades its fill, or its outline with none', () => {
    expect(threeDBase(heading({ size: 90 }))).toEqual({ base: 90, own: '#1a1d23' });
    expect(threeDBase(box())).toEqual({ base: 200, own: '#1c7ed6' });
    expect(threeDBase(box({ fill: null, stroke: '#e2572b', strokeWidth: 6 })).own).toBe('#e2572b');
  });
});

// ------------------------------------------------------------------------------------------------ drawn

class FakeNode implements DrawnNode {
  attrs: Record<string, unknown> = {};
  constructor(
    private readonly kind: string,
    config: Record<string, unknown>,
  ) {
    Object.assign(this.attrs, config);
  }
  setAttrs(attrs: Record<string, unknown>) {
    Object.assign(this.attrs, attrs);
  }
  getAttr(name: string) {
    return this.attrs[name];
  }
  getClassName() {
    return this.kind;
  }
  private n(name: string) {
    return Number(this.attrs[name] ?? 0);
  }
  x = () => this.n('x');
  y = () => this.n('y');
  // The engine says an oval's size from its radius.
  width = () => (this.kind === 'Ellipse' ? 2 * this.n('radiusX') : this.n('width'));
  height = () => (this.kind === 'Ellipse' ? 2 * this.n('radiusY') : this.n('height'));
  scaleX = () => 1;
  scaleY = () => 1;
  rotation = () => this.n('rotation');
}
const kindOf = (kind: string) =>
  class extends FakeNode {
    constructor(config: Record<string, unknown>) {
      super(kind, config);
    }
  };
const FAKE: NodeKit = {
  Text: kindOf('Text'),
  Image: kindOf('Image'),
  Rect: kindOf('Rect'),
  Ellipse: kindOf('Ellipse'),
  Line: kindOf('Line'),
};
const pictures = {
  srcOf: (p: DesignPicture) => (p.from === 'pictures' ? p.path : ''),
  have: () => ({ naturalWidth: 1600, naturalHeight: 1200 }),
  load: () => Promise.resolve({}),
};
const drawn = (l: DesignLayer) => {
  const node = makeNode(FAKE, l) as FakeNode;
  dressNode(node, l, pictures, () => undefined);
  return node;
};

/** A pen that keeps what it was asked: each call by name, and what it was filling and edging with just then. */
function recordingPen() {
  const calls: { name: string; args: unknown[]; fill?: unknown; edge?: unknown }[] = [];
  const set: Record<string, unknown> = {};
  const pen = new Proxy(
    {},
    {
      get: (_t, name: string) => {
        if (name === 'setAttr') return (key: string, value: unknown) => void (set[key] = value);
        if (name === 'getCanvas') return () => ({ getPixelRatio: () => 1 });
        if (name === 'globalAlpha') return 1;
        return (...args: unknown[]) =>
          void calls.push({ name, args, fill: set['fillStyle'], edge: set['strokeStyle'] });
      },
    },
  );
  return { pen, calls };
}
type Draw = (pen: unknown, shape: unknown) => void;

describe('how a 3D thing is drawn', () => {
  it('draws a box’s sides from its back to its face, then the face in its own fill, each turned as the face is', () => {
    const l = box({ threeD: newThreeD() });
    const node = drawn(l);
    const solid = node.attrs.solid as { a: number; dx: number; dy: number; side: string };
    expect(solid.side).toBe(threeDSide('#1c7ed6'));
    expect(solid.dx).toBeGreaterThan(0);
    expect(solid.dy).toBeGreaterThan(0);
    near(solid.a, threeDFace(THREE_D_NEW.turn, THREE_D_NEW.tilt).a);
    const { pen, calls } = recordingPen();
    (node.attrs.sceneFunc as Draw)(pen, node);
    const fills = calls.filter((c) => c.name === 'fill');
    // One for every pixel of the way, and the face.
    const reach = Math.hypot(solid.dx, solid.dy);
    expect(fills.length).toBe(Math.ceil(reach) + 1);
    expect(fills.slice(0, -1).every((f) => f.fill === solid.side)).toBe(true);
    expect(fills.at(-1)!.fill).toBe('#1c7ed6');
    // No outline, so no edge is drawn: the one it carries is only there for the engine.
    expect(calls.some((c) => c.name === 'stroke')).toBe(false);
    // Every copy is turned the same way, about the face's middle; the furthest is first, and the face is in its place.
    const turns = calls.filter((c) => c.name === 'transform');
    expect(turns.length).toBe(fills.length);
    expect(new Set(turns.map((t) => JSON.stringify(t.args))).size).toBe(1);
    const places = calls.filter((c) => c.name === 'translate' && c.args[0] !== -200);
    near(places[0]!.args[0] as number, 200 + solid.dx);
    near(places[0]!.args[1] as number, 100 + solid.dy);
    expect(places.at(-1)!.args).toEqual([200, 100]);
    // Everything it saved, it put back.
    expect(calls.filter((c) => c.name === 'save').length).toBe(
      calls.filter((c) => c.name === 'restore').length,
    );
  });

  it('gives the engine a fill and an edge whatever the shape has, so its shadow and its fading are the whole thing’s', () => {
    const filled = drawn(box({ threeD: newThreeD() }));
    expect(filled.attrs).toMatchObject({
      fill: '#1c7ed6',
      faceFill: '#1c7ed6',
      faceEdge: undefined,
      shadowEnabled: true,
      shadowColor: '#000000',
      shadowOffsetX: 0,
    });
    expect(filled.attrs.stroke).toBe(threeDSide('#1c7ed6'));
    expect(Number(filled.attrs.strokeWidth)).toBeGreaterThan(0);
    expect(Number(filled.attrs.strokeWidth)).toBeLessThan(0.01);
    expect(Number(filled.attrs.shadowOffsetY)).toBeGreaterThan(0);
    expect(typeof filled.attrs.hitFunc).toBe('function');
    // An outline alone: its sides are a shade of the outline, and only edges are drawn.
    const hollow = drawn(
      box({ fill: null, stroke: '#e2572b', strokeWidth: 8, threeD: { ...newThreeD(), shadow: 0 } }),
    );
    expect(hollow.attrs).toMatchObject({
      fill: threeDSide('#e2572b'),
      stroke: '#e2572b',
      strokeWidth: 8,
      faceFill: undefined,
      faceEdge: '#e2572b',
      faceEdgeWide: 8,
      shadowEnabled: false,
    });
    const { pen, calls } = recordingPen();
    (hollow.attrs.sceneFunc as Draw)(pen, hollow);
    expect(calls.some((c) => c.name === 'fill')).toBe(false);
    const edges = calls.filter((c) => c.name === 'stroke');
    expect(edges.length).toBeGreaterThan(2);
    expect(edges.at(-1)!.edge).toBe('#e2572b');
    expect(edges[0]!.edge).toBe(threeDSide('#e2572b'));
    // A side color picked is the one drawn.
    const picked = drawn(box({ threeD: { ...newThreeD(), color: '#f2c200' } }));
    expect((picked.attrs.solid as { side: string }).side).toBe('#f2c200');
  });

  it('draws a circle and a star the same way, from their own outlines', () => {
    for (const shape of ['ellipse', 'star'] as const) {
      const node = drawn(box({ shape, threeD: newThreeD() }));
      const { pen, calls } = recordingPen();
      (node.attrs.sceneFunc as Draw)(pen, node);
      const fills = calls.filter((c) => c.name === 'fill');
      expect(fills.length, shape).toBeGreaterThan(2);
      expect(fills.at(-1)!.fill, shape).toBe('#1c7ed6');
      expect(
        calls.some((c) => c.name === (shape === 'ellipse' ? 'ellipse' : 'lineTo')),
        shape,
      ).toBe(true);
      // The engine draws an oval from its middle: here it's moved to its box's corner first, like the rest.
      expect(calls[0]!.name, shape).toBe('save');
      expect(calls[1]!.name, shape).toBe(shape === 'ellipse' ? 'translate' : 'save');
      if (shape === 'ellipse') expect(calls[1]!.args).toEqual([-200, -100]);
    }
  });

  it('leaves nothing of it on a shape made flat again, or made a line’s or a frame’s', () => {
    const l = box({ threeD: newThreeD() });
    const node = drawn(l);
    dressNode(node, { ...l, threeD: undefined }, pictures, () => undefined);
    expect(node.attrs).toMatchObject({
      fill: '#1c7ed6',
      stroke: undefined,
      strokeWidth: 0,
      solid: undefined,
      faceFill: undefined,
      sceneFunc: undefined,
      hitFunc: undefined,
      shadowEnabled: false,
      shadowBlur: 0,
      shadowOffsetY: 0,
    });
    const oval = drawn(box({ shape: 'ellipse', threeD: newThreeD() }));
    dressNode(oval, box({ shape: 'ellipse' }), pictures, () => undefined);
    expect(oval.attrs).toMatchObject({
      sceneFunc: undefined,
      hitFunc: undefined,
      solid: undefined,
    });
    // An empty frame is never 3D, whatever it carries.
    const frame = drawn(l);
    dressNode(frame, { ...l, forPicture: true }, pictures, () => undefined);
    expect(frame.attrs).toMatchObject({ solid: undefined, shadowEnabled: false });
    expect(frame.attrs.sceneFunc).not.toBe(node.attrs.sceneFunc ?? 'none');
  });

  it('draws words in 3D without their effect, and plain again once they’re flat', () => {
    const l = heading({ size: 100 });
    const node = drawn({ ...l, effect: newEffect('outline', l.color), threeD: newThreeD() });
    expect(node.attrs).toMatchObject({
      ink: '#1a1d23',
      fill: '#1a1d23',
      stroke: '#1a1d23',
      fillAfterStrokeEnabled: false,
      fxKind: undefined,
      shadowEnabled: true,
    });
    expect(typeof node.attrs.sceneFunc).toBe('function');
    expect((node.attrs.solid as { side: string }).side).toBe(threeDSide('#1a1d23'));
    // As deep as its words' size makes it, however wide its box.
    const back = threeDBack(THREE_D_NEW, 100);
    near((node.attrs.solid as { dx: number }).dx, back.x);
    near((node.attrs.solid as { dy: number }).dy, back.y);
    dressNode(node, { ...l, effect: newEffect('outline', l.color) }, pictures, () => undefined);
    expect(node.attrs).toMatchObject({
      solid: undefined,
      sceneFunc: undefined,
      stroke: '#ffffff',
      shadowEnabled: false,
    });
    dressNode(node, l, pictures, () => undefined);
    expect(node.attrs).toMatchObject({ solid: undefined, strokeWidth: 0, shadowEnabled: false });
  });
});

// ------------------------------------------------------------------------------------------------ the Assistant

const ctx = (over: Partial<StepsContext> = {}): StepsContext => ({
  page: PAGE,
  kit: KIT,
  pictures: new Map([[OWN_ID, OWN]]),
  ...over,
});
const step = (s: DesignStep): DesignStep => s;
const refusal = (fn: () => unknown): StepRefused => {
  try {
    fn();
  } catch (e) {
    if (e instanceof StepRefused) return e;
    throw e;
  }
  throw new Error('it went through');
};

describe('the Assistant’s steps for 3D', () => {
  function post() {
    const words = heading();
    const shape = box();
    const line = box({ shape: 'line', fill: null, stroke: '#1a1d23', strokeWidth: 4 });
    const photo = { ...newImage(PAGE, OWN), x: 100, y: 400, width: 400, height: 300 };
    return {
      doc: withLayers(blankDoc(), [photo, shape, line, words]),
      words: words.id,
      shape: shape.id,
      line: line.id,
      photo: photo.id,
    };
  }

  it('makes a shape 3D, tunes it a part at a time, and makes it flat again', () => {
    const { doc, shape } = post();
    const on = applySteps(doc, ctx(), [step({ do: 'change', thingId: shape, threeD: true })]);
    expect((thing(on.doc, shape) as ShapeLayer).threeD).toEqual(THREE_D_NEW);
    expect(on.said.join(' ')).toContain('its 3D');
    // Only how deep, and its sides' color: the rest stays.
    const more = applySteps(on.doc, ctx(), [
      step({ do: 'change', thingId: shape, threeDDepth: 0.8, threeDColor: 'brand' }),
    ]);
    expect((thing(more.doc, shape) as ShapeLayer).threeD).toEqual({
      ...THREE_D_NEW,
      depth: 0.8,
      color: '#e2572b',
    });
    const turned = applySteps(more.doc, ctx(), [
      step({ do: 'change', thingId: shape, threeDTurn: 40, threeDTilt: -30, threeDShadow: 0 }),
    ]);
    expect((thing(turned.doc, shape) as ShapeLayer).threeD).toEqual({
      depth: 0.8,
      turn: 40,
      tilt: -30,
      shadow: 0,
      color: '#e2572b',
    });
    // Its own color again.
    const own = applySteps(turned.doc, ctx(), [
      step({ do: 'change', thingId: shape, threeDColor: 'none' }),
    ]);
    expect((thing(own.doc, shape) as ShapeLayer).threeD).not.toHaveProperty('color');
    expect(DesignDoc.safeParse(own.doc).success).toBe(true);
    // What a design read out says of it.
    const read = outlineOf(own.doc)[0]!.things.find((t) => t.id === shape)!;
    expect(read.threeD).toEqual({ depth: 0.8, turn: 40, tilt: -30, shadow: 0 });
    const off = applySteps(own.doc, ctx(), [step({ do: 'change', thingId: shape, threeD: false })]);
    expect((thing(off.doc, shape) as ShapeLayer).threeD).toBeUndefined();
    expect(outlineOf(off.doc)[0]!.things.find((t) => t.id === shape)).not.toHaveProperty('threeD');
  });

  it('makes a flat thing 3D when only a part of it is said, and refuses to set a part while taking it off', () => {
    const { doc, shape } = post();
    const on = applySteps(doc, ctx(), [step({ do: 'change', thingId: shape, threeDTurn: 30 })]);
    expect((thing(on.doc, shape) as ShapeLayer).threeD).toEqual({ ...THREE_D_NEW, turn: 30 });
    const no = refusal(() =>
      applySteps(on.doc, ctx(), [
        step({ do: 'change', thingId: shape, threeD: false, threeDDepth: 0.5 }),
      ]),
    );
    expect(no.step).toBe(1);
    expect(no.message).toContain('flat again');
    expect(
      refusal(() =>
        applySteps(doc, ctx(), [step({ do: 'change', thingId: shape, threeDColor: 'sparkly' })]),
      ).message,
    ).toContain('sparkly');
  });

  it('takes words’ effect off when they’re made 3D, makes them flat for an effect, and won’t do both at once', () => {
    const { doc, words } = post();
    const fx = applySteps(doc, ctx(), [step({ do: 'change', thingId: words, effect: 'outline' })]);
    const on = applySteps(fx.doc, ctx(), [step({ do: 'change', thingId: words, threeD: true })]);
    expect((thing(on.doc, words) as TextLayer).threeD).toEqual(THREE_D_NEW);
    expect((thing(on.doc, words) as TextLayer).effect).toBeUndefined();
    expect(outlineOf(on.doc)[0]!.things.find((t) => t.id === words)).toMatchObject({
      threeD: { depth: THREE_D_NEW.depth },
    });
    const back = applySteps(on.doc, ctx(), [
      step({ do: 'change', thingId: words, effect: 'glow' }),
    ]);
    expect((thing(back.doc, words) as TextLayer).effect?.kind).toBe('glow');
    expect((thing(back.doc, words) as TextLayer).threeD).toBeUndefined();
    // Taking an effect off leaves 3D alone.
    const none = applySteps(on.doc, ctx(), [
      step({ do: 'change', thingId: words, effect: 'none' }),
    ]);
    expect((thing(none.doc, words) as TextLayer).threeD).toEqual(THREE_D_NEW);
    const both = refusal(() =>
      applySteps(doc, ctx(), [
        step({ do: 'change', thingId: words, threeD: true, effect: 'glow' }),
      ]),
    );
    expect(both.step).toBe(1);
    expect(both.message).toContain('without an effect');
  });

  it('refuses 3D on a picture and on a line, saying what it’s for', () => {
    const { doc, photo, line } = post();
    for (const id of [photo, line]) {
      const no = refusal(() =>
        applySteps(doc, ctx(), [step({ do: 'change', thingId: id, threeD: true })]),
      );
      expect(no.step).toBe(1);
      expect(no.message).toContain('3D');
    }
  });

  it('takes its parts only inside their limits', () => {
    const ok = { do: 'change', thingId: 'abcdefghijkl' };
    expect(DesignStep.safeParse({ ...ok, threeD: true, threeDTurn: -60 }).success).toBe(true);
    for (const bad of [
      { threeDDepth: 1.5 },
      { threeDTurn: 90 },
      { threeDTilt: -75 },
      { threeDShadow: 2 },
      { threeD: 'yes' },
    ])
      expect(DesignStep.safeParse({ ...ok, ...bad }).success, JSON.stringify(bad)).toBe(false);
  });
});

// ------------------------------------------------------------------------------------------------ in an email

describe('3D in an email', () => {
  const base = { rotation: 0, opacity: 1, locked: false };
  const words = (over: Partial<TextLayer> = {}): TextLayer => ({
    ...base,
    id: 'aaaaaaaa01',
    kind: 'text',
    x: 48,
    y: 60,
    width: 720,
    text: 'Spring is here',
    font: 'Poppins',
    size: 32,
    weight: 700,
    italic: false,
    underline: false,
    align: 'left',
    color: '#191d25',
    lineHeight: 1.2,
    spacing: 0,
    ...over,
  });
  const plan = (layers: DesignLayer[]) =>
    emailFromDesign({
      doc: { v: 1, pages: [{ id: 'pppppppp01', background: '#ffffff', layers }] },
      page: { width: 816, height: 1056 },
      boxes: Object.fromEntries(
        layers.map((l) => [
          l.id,
          { x: l.x, y: l.y, width: l.width, height: l.kind === 'text' ? 40 : l.height },
        ]),
      ),
      workspaceId: WS,
    });

  it('keeps words in 3D, and a box in 3D, as pictures of themselves', () => {
    expect(plan([words()]).blocks.map((b) => b.kind)).toContain('words');
    const solid = plan([words({ threeD: newThreeD() })]);
    expect(solid.blocks.map((b) => b.kind)).not.toContain('words');
    expect(solid.slices.length).toBe(1);
    // A wide flat box is a band of color behind its rows; in 3D it's drawn, sides and all.
    const band: ShapeLayer = {
      ...base,
      id: 'aaaaaaaa02',
      kind: 'shape',
      shape: 'rect',
      x: 0,
      y: 0,
      width: 816,
      height: 200,
      fill: '#0e7490',
      stroke: null,
      strokeWidth: 0,
      radius: 0,
    };
    expect(plan([band, words({ color: '#ffffff' })]).slices.length).toBe(0);
    expect(
      plan([{ ...band, threeD: newThreeD() }, words({ color: '#ffffff' })]).slices.length,
    ).toBe(1);
  });
});
