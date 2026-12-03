/**
 * Design Studio's part 13 (docs/designstudio.md, "Word effects" and "Ready-made looks for words"), with no
 * database: the eight word effects added to the first five, and the ready-made looks for words. What's checked is
 * what a person would notice: an effect starts in a color that shows, words drawn more than once are the engine's
 * own drawing of them each time (so a file matches the screen), depth stays solid however big the page is drawn,
 * a look in the brand color follows the brand kit, and the Assistant can ask for a look by its key.
 */
import { describe, expect, it } from 'vitest';
import { withBrand, type BrandKit } from '../../src/addons/design/brand';
import {
  blankDoc,
  DesignDoc,
  TEXT_EFFECTS,
  type DesignLayer,
  type TextLayer,
} from '../../src/addons/design/doc';
import {
  newLookText,
  WORD_LOOK_KEYS,
  WORD_LOOK_NAMES,
  WORD_LOOKS,
  wordLook,
} from '../../src/addons/design/looks';
import { dressNode, makeNode, type DrawnNode, type NodeKit } from '../../src/addons/design/nodes';
import { DesignStep as DesignStepSchema, type DesignStep } from '../../src/addons/design/schemas';
import { DESIGN_SIZES, pageSizeOf } from '../../src/addons/design/sizes';
import { applySteps, outlineOf, type StepsContext } from '../../src/addons/design/steps';
import {
  effectHasColor,
  newEffect,
  newText,
  TEXT_EFFECT_NAMES,
  withLayer,
} from '../../src/addons/design/things';
import { isFontName } from '../../src/look/fonts';

const PAGE = pageSizeOf(DESIGN_SIZES.find((s) => s.key === 'square')!);
const KIT: BrandKit = { color: '#e2572b', font: 'Poppins', logo: null };
const NO_KIT: BrandKit = { color: null, font: null, logo: null };

const words = (color = '#1a1d23'): TextLayer =>
  newText(PAGE, 'heading', { text: 'Spring special', font: 'Poppins', color });

// ------------------------------------------------------------------------------------------------ a stand-in engine

/** What the stand-in pen was asked to draw: where, in what, how faint. */
interface Drawn {
  readonly what: 'fill' | 'edge' | 'underline';
  readonly x: number;
  readonly y: number;
  readonly color: unknown;
  readonly alpha: number;
  readonly width?: unknown;
}

/** A stand-in for the engine's pen: it remembers where it is and what it's set to, and what it was asked to draw. */
class FakePen {
  readonly drawn: Drawn[] = [];
  private at = { x: 0, y: 0 };
  private set: Record<string, unknown> = { globalAlpha: 1 };
  private kept: { at: { x: number; y: number }; set: Record<string, unknown> }[] = [];
  constructor(private readonly ratio = 1) {}
  get globalAlpha() {
    return Number(this.set.globalAlpha);
  }
  save() {
    this.kept.push({ at: { ...this.at }, set: { ...this.set } });
  }
  restore() {
    const was = this.kept.pop();
    if (was) ({ at: this.at, set: this.set } = was);
  }
  translate(x: number, y: number) {
    this.at = { x: this.at.x + x, y: this.at.y + y };
  }
  setAttr(name: string, value: unknown) {
    this.set[name] = value;
  }
  getCanvas() {
    return { getPixelRatio: () => this.ratio };
  }
  /** The engine's own filling and outlining of a thing, in the thing's own colors. */
  fillStrokeShape(shape: FakeText) {
    this.note('fill', shape.attrs.fill);
  }
  /** What the engine draws an underline in: the thing's own fill. */
  _applyDecorationStyle(shape: FakeText) {
    this.set.strokeStyle = shape.attrs.fill;
    return true;
  }
  note(what: Drawn['what'], color?: unknown) {
    this.drawn.push({
      what,
      x: this.at.x,
      y: this.at.y,
      color: color ?? (what === 'fill' ? this.set.fillStyle : this.set.strokeStyle),
      alpha: this.globalAlpha,
      ...(what === 'edge' ? { width: this.set.lineWidth } : {}),
    });
  }
  // The rest of a pen, which words never use.
  beginPath() {}
  closePath() {}
  moveTo() {}
  lineTo() {}
  bezierCurveTo() {}
  rect() {}
  ellipse() {}
  clip() {}
  fill() {}
  stroke() {}
  fillRect() {}
  drawImage() {}
}

/**
 * A stand-in for the engine's box of words. It draws the way the engine does: one line set down and handed to the
 * pen to fill and outline, then its underline in whatever the pen says words are drawn in.
 */
class FakeText implements DrawnNode {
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
    return 'Text';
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
  _sceneFunc(pen: FakePen) {
    pen.fillStrokeShape(this);
    if (this.attrs.textDecoration === 'underline' && pen._applyDecorationStyle(this))
      pen.note('underline');
  }
  _fillFunc(pen: FakePen) {
    pen.note('fill');
  }
  _strokeFunc(pen: FakePen) {
    pen.note('edge');
  }
}
const FAKE = { Text: FakeText } as unknown as NodeKit;
const none = {
  srcOf: () => '',
  have: () => undefined,
  load: () => Promise.resolve(undefined),
};

/** A box of words dressed for the stand-in engine, and what drawing it asks of the pen. */
function drawnWith(l: TextLayer, ratio = 1): { node: FakeText; drawn: Drawn[] } {
  const node = makeNode(FAKE, l) as unknown as FakeText;
  dressNode(node, l, none, () => undefined);
  const pen = new FakePen(ratio);
  const draw = node.attrs.sceneFunc as ((pen: FakePen, shape: FakeText) => void) | undefined;
  if (draw) draw(pen, node);
  else node._sceneFunc(pen);
  return { node, drawn: pen.drawn };
}

// ------------------------------------------------------------------------------------------------ the effects

describe('the word effects', () => {
  it('are the first five and eight more, each with a name and a key that’s kept', () => {
    // A key is kept in drawings and said to the Assistant: add to the end, never rename or reuse one.
    expect(TEXT_EFFECTS).toEqual([
      'shadow',
      'glow',
      'outline',
      'hollow',
      'highlight',
      'soft',
      'solid',
      'block',
      'trail',
      'split',
      'neon',
      'sticker',
      'shifted',
    ]);
    expect(Object.keys(TEXT_EFFECT_NAMES)).toEqual([...TEXT_EFFECTS]);
    expect(new Set(Object.values(TEXT_EFFECT_NAMES)).size).toBe(TEXT_EFFECTS.length);
  });

  it('each start in a color that shows on the words, and are kept in a drawing', () => {
    for (const color of ['#1a1d23', '#ffffff', '#e2572b'])
      for (const kind of TEXT_EFFECTS) {
        const fx = newEffect(kind, color);
        expect(fx.kind).toBe(kind);
        expect(fx.amount).toBeGreaterThan(0);
        const doc = withLayer(blankDoc(), { ...words(color), effect: fx });
        expect(DesignDoc.safeParse(doc).success, kind).toBe(true);
        // A hard-edged copy, an edge or a band never starts in the words' own color, where it wouldn't show.
        if (
          ['outline', 'highlight', 'solid', 'block', 'split', 'sticker', 'shifted'].includes(kind)
        )
          expect(fx.color, kind).not.toBe(color);
      }
    // A sticker's edge is pale round dark words, and dark round pale ones.
    expect(newEffect('sticker', '#1a1d23').color).toBe('#ffffff');
    expect(newEffect('sticker', '#ffffff').color).toBe('#1a1d23');
    // Hollow and neon letters are in the words' own color: there's none of the effect's to pick.
    expect(TEXT_EFFECTS.filter((k) => !effectHasColor(k))).toEqual(['hollow', 'neon']);
  });

  it('a soft shadow, neon and a sticker are the engine’s own settings', () => {
    const l = words('#e64980');
    const soft = drawnWith({ ...l, effect: { kind: 'soft', color: '#1a1d23', amount: 0.5 } }).node;
    expect(soft.attrs).toMatchObject({
      shadowEnabled: true,
      shadowColor: '#1a1d23',
      fill: '#e64980',
    });
    // Straight below, never to one side.
    expect(soft.attrs.shadowOffsetX).toBe(0);
    expect(Number(soft.attrs.shadowOffsetY)).toBeGreaterThan(0);
    expect(soft.attrs.sceneFunc).toBeUndefined();

    const neon = drawnWith({ ...l, effect: { kind: 'neon', color: '#1a1d23', amount: 0.5 } }).node;
    // Pale letters, edged and glowing in the words' own color: the effect's color isn't read.
    expect(neon.attrs).toMatchObject({
      shadowEnabled: true,
      shadowColor: '#e64980',
      stroke: '#e64980',
      fillAfterStrokeEnabled: true,
    });
    expect(neon.attrs.fill).not.toBe('#e64980');
    expect(JSON.stringify(neon.attrs)).not.toContain('#1a1d23');

    const sticker = drawnWith({
      ...l,
      effect: { kind: 'sticker', color: '#ffffff', amount: 0.5 },
    }).node;
    expect(sticker.attrs).toMatchObject({
      stroke: '#ffffff',
      fillAfterStrokeEnabled: true,
      shadowEnabled: true,
      fill: '#e64980',
    });
    // A thicker edge than an outline's at the same amount.
    const outline = drawnWith({
      ...l,
      effect: { kind: 'outline', color: '#ffffff', amount: 0.5 },
    }).node;
    expect(Number(sticker.attrs.strokeWidth)).toBeGreaterThan(Number(outline.attrs.strokeWidth));
  });

  it('a solid shadow, a trail and a color split are the words drawn again behind themselves', () => {
    const l = words('#1a1d23');
    const solid = drawnWith({ ...l, effect: { kind: 'solid', color: '#f2c200', amount: 0.5 } });
    expect(solid.drawn.map((d) => d.color)).toEqual(['#f2c200', '#1a1d23']);
    // The copy is down and to the right by the same step; the words are where they were.
    expect(solid.drawn[0]!.x).toBeGreaterThan(0);
    expect(solid.drawn[0]!.y).toBe(solid.drawn[0]!.x);
    expect(solid.drawn[1]).toMatchObject({ x: 0, y: 0, alpha: 1 });

    const trail = drawnWith({ ...l, effect: { kind: 'trail', color: '#1c7ed6', amount: 0.5 } });
    expect(trail.drawn.map((d) => d.color)).toEqual(['#1c7ed6', '#1c7ed6', '#1c7ed6', '#1a1d23']);
    // The furthest copy first and faintest; each nearer one shows more; the words whole.
    const far = trail.drawn.map((d) => d.x);
    expect(far[0]!).toBeGreaterThan(far[1]!);
    expect(far[1]!).toBeGreaterThan(far[2]!);
    expect(far[3]).toBe(0);
    const shows = trail.drawn.map((d) => d.alpha);
    expect(shows[0]!).toBeLessThan(shows[1]!);
    expect(shows[1]!).toBeLessThan(shows[2]!);
    expect(shows[3]).toBe(1);

    const split = drawnWith({ ...l, effect: { kind: 'split', color: '#ff3d6e', amount: 0.5 } });
    // One to the left in the effect's color, one as far to the right in its opposite, then the words.
    expect(split.drawn.map((d) => d.color)).toEqual(['#ff3d6e', '#00c291', '#1a1d23']);
    expect(split.drawn[0]!.x).toBeLessThan(0);
    expect(split.drawn[1]!.x).toBe(-split.drawn[0]!.x);
    expect(split.drawn.every((d) => d.y === 0)).toBe(true);
  });

  it('a block is one solid depth: a copy for every pixel of the way, however big it’s drawn', () => {
    const l: TextLayer = {
      ...words('#1a1d23'),
      size: 100,
      effect: { kind: 'block', color: '#f2c200', amount: 0.5 },
    };
    const once = drawnWith(l).drawn;
    const depth = once.filter((d) => d.color === '#f2c200');
    // 10.5 pixels deep at this size and amount: a copy for each, so no gap shows between them.
    expect(depth.length).toBe(11);
    const steps = depth.map((d) => d.x);
    for (let i = 1; i < steps.length; i++) {
      expect(steps[i - 1]! - steps[i]!).toBeLessThanOrEqual(1);
      expect(steps[i]!).toBeLessThan(steps[i - 1]!);
    }
    // The furthest is as far as the depth goes; the nearest is still behind the words, which come last.
    expect(steps[0]).toBeCloseTo(10.5);
    expect(steps.at(-1)!).toBeGreaterThan(0);
    expect(once.at(-1)).toMatchObject({ color: '#1a1d23', x: 0, y: 0 });
    // A file four times the size has four times the pixels to cover.
    expect(drawnWith(l, 4).drawn.filter((d) => d.color === '#f2c200').length).toBe(42);
    // Never more copies than would only slow the page.
    const huge = drawnWith({ ...l, size: 2000, effect: { ...l.effect!, amount: 1 } }, 4).drawn;
    expect(huge.length).toBe(201);
  });

  it('a shifted fill is the fill a step away, under the letters’ edge in the words’ own color', () => {
    const l = words('#1a1d23');
    const { drawn } = drawnWith({
      ...l,
      effect: { kind: 'shifted', color: '#f2c200', amount: 0.5 },
    });
    expect(drawn.map((d) => [d.what, d.color])).toEqual([
      ['fill', '#f2c200'],
      ['edge', '#1a1d23'],
    ]);
    expect(drawn[0]!.x).toBeGreaterThan(0);
    expect(drawn[1]).toMatchObject({ x: 0, y: 0 });
    expect(Number(drawn[1]!.width)).toBeGreaterThan(0);
  });

  it('every copy carries the words’ underline, in the copy’s own color', () => {
    const l: TextLayer = {
      ...words('#1a1d23'),
      underline: true,
      effect: { kind: 'solid', color: '#f2c200', amount: 0.5 },
    };
    const lines = drawnWith(l).drawn.filter((d) => d.what === 'underline');
    expect(lines.map((d) => d.color)).toEqual(['#f2c200', '#1a1d23']);
    expect(lines[0]!.x).toBeGreaterThan(0);
  });

  it('are sized from the words, and leave nothing behind once taken off', () => {
    const l = words('#1a1d23');
    for (const kind of ['solid', 'block', 'trail', 'split', 'shifted'] as const) {
      const small = drawnWith({ ...l, size: 40, effect: newEffect(kind, l.color) }).node;
      const big = drawnWith({ ...l, size: 80, effect: newEffect(kind, l.color) }).node;
      expect(Number(big.attrs.fxReach), kind).toBeCloseTo(2 * Number(small.attrs.fxReach));
      // More of it reaches further.
      const more = drawnWith({
        ...l,
        size: 40,
        effect: { ...newEffect(kind, l.color), amount: 1 },
      });
      expect(Number(more.node.attrs.fxReach), kind).toBeGreaterThan(Number(small.attrs.fxReach));
    }
    const node = makeNode(FAKE, l) as unknown as FakeText;
    for (const kind of TEXT_EFFECTS) {
      dressNode(node, { ...l, effect: newEffect(kind, l.color) }, none, () => undefined);
      dressNode(node, l, none, () => undefined);
      expect(node.attrs, kind).toMatchObject({
        fill: '#1a1d23',
        stroke: undefined,
        strokeWidth: 0,
        shadowEnabled: false,
        sceneFunc: undefined,
        fxKind: undefined,
        fxColor: undefined,
        fxReach: 0,
      });
    }
  });
});

// ------------------------------------------------------------------------------------------------ ready-made looks

describe('ready-made looks for words', () => {
  it('are these twelve, by keys that are kept', () => {
    // A key is said to the Assistant: add to the end, never rename or reuse one.
    expect(WORD_LOOK_KEYS).toEqual([
      'poster',
      'neon',
      'sticker',
      'elegant',
      'retro',
      'pop',
      'open',
      'marker',
      'speed',
      'colorsplit',
      'raised',
      'misprint',
    ]);
    expect(WORD_LOOKS.map((l) => l.key)).toEqual([...WORD_LOOK_KEYS]);
    expect(new Set(WORD_LOOKS.map((l) => l.name)).size).toBe(WORD_LOOKS.length);
    expect(WORD_LOOK_NAMES.poster).toBe('Poster');
    expect(wordLook('poster')?.font).toBe('Oswald');
    expect(wordLook('nope')).toBeUndefined();
  });

  it('each make words a drawing keeps: a font from the list, in a weight it has, with an effect', () => {
    for (const look of WORD_LOOKS) {
      expect(isFontName(look.font), look.key).toBe(true);
      // Short enough to read on a tile half the panel wide.
      expect(look.sample.length, look.key).toBeLessThanOrEqual(10);
      const made = newLookText(PAGE, look, KIT);
      expect(made).toMatchObject({
        kind: 'text',
        text: look.sample,
        font: look.font,
        weight: look.weight,
        italic: !!look.italic,
        effect: { kind: look.effect.kind, amount: look.effect.amount },
      });
      // Sized and placed like a heading: centered across the page.
      expect(made.size).toBe(words().size);
      expect(made.x + made.width / 2).toBeCloseTo(PAGE.width / 2);
      expect(DesignDoc.safeParse(withLayer(blankDoc(), made)).success, look.key).toBe(true);
    }
    // Between them they show most of the effects.
    expect(new Set(WORD_LOOKS.map((l) => l.effect.kind)).size).toBeGreaterThanOrEqual(10);
  });

  it('say their own words, or the ones asked for', () => {
    const look = wordLook('retro')!;
    expect(newLookText(PAGE, look, KIT).text).toBe('GOOD TIMES');
    const own = newLookText(PAGE, look, KIT, { text: 'Crawfish boil', kind: 'subheading' });
    expect(own.text).toBe('Crawfish boil');
    expect(own.size).toBeLessThan(newLookText(PAGE, look, KIT).size);
  });

  it('in the brand color are the kit’s color, and follow it from then on', () => {
    const sticker = newLookText(PAGE, wordLook('sticker')!, KIT);
    expect(sticker).toMatchObject({ color: '#e2572b', colorFrom: 'brand' });
    // Its edge is the look's own white, which follows nothing.
    expect(sticker.effect).toEqual({ kind: 'sticker', color: '#ffffff', amount: 0.35 });
    // A trail in the brand color follows it too.
    const speed = newLookText(PAGE, wordLook('speed')!, KIT);
    expect(speed.effect).toMatchObject({ color: '#e2572b', colorFrom: 'brand' });
    // The kit's color changes: so do they.
    const doc = withLayer(withLayer(blankDoc(), sticker), speed);
    const after = withBrand(doc, { ...KIT, color: '#1c7ed6' }, PAGE);
    const [a, b] = after.pages[0]!.layers as TextLayer[];
    expect(a!.color).toBe('#1c7ed6');
    expect(b!.effect!.color).toBe('#1c7ed6');
    // One in a color of its own stays as it is.
    const poster = newLookText(PAGE, wordLook('poster')!, KIT);
    expect(poster.colorFrom).toBeUndefined();
    // With no brand color yet, HandsFreeOS's own blue, and nothing to follow.
    const bare = newLookText(PAGE, wordLook('sticker')!, NO_KIT);
    expect(bare.color).toBe('#2d69d8');
    expect(bare.colorFrom).toBeUndefined();
  });
});

// ------------------------------------------------------------------------------------------------ the Assistant

describe('the Assistant’s steps', () => {
  const ctx = (): StepsContext => ({ page: PAGE, kit: KIT, pictures: new Map() });
  const step = (s: DesignStep): DesignStep => s;
  const thing = (doc: DesignDoc, id: string): DesignLayer =>
    doc.pages.flatMap((p) => p.layers).find((l) => l.id === id)!;

  it('take every effect by its key, and a look by its', () => {
    for (const kind of TEXT_EFFECTS)
      expect(
        DesignStepSchema.safeParse({ do: 'change', thingId: 'thingid01', effect: kind }).success,
        kind,
      ).toBe(true);
    for (const look of WORD_LOOK_KEYS)
      expect(
        DesignStepSchema.safeParse({ do: 'add_words', text: 'Hello', look }).success,
        look,
      ).toBe(true);
    expect(
      DesignStepSchema.safeParse({ do: 'add_words', text: 'Hello', look: 'magic' }).success,
    ).toBe(false);
  });

  it('put a new effect on words, in a color that suits them or the one said', () => {
    const start = withLayer(blankDoc(), words('#1a1d23'));
    const id = start.pages[0]!.layers[0]!.id;
    const on = applySteps(start, ctx(), [step({ do: 'change', thingId: id, effect: 'block' })]);
    expect((thing(on.doc, id) as TextLayer).effect).toEqual(newEffect('block', '#1a1d23'));
    const tuned = applySteps(on.doc, ctx(), [
      step({
        do: 'change',
        thingId: id,
        effect: 'sticker',
        effectColor: 'brand',
        effectAmount: 0.8,
      }),
    ]);
    expect((thing(tuned.doc, id) as TextLayer).effect).toEqual({
      kind: 'sticker',
      color: '#e2572b',
      colorFrom: 'brand',
      amount: 0.8,
    });
    // Reading the design back says which effect the words have.
    expect(JSON.stringify(outlineOf(tuned.doc))).toContain('"effect":"sticker"');
  });

  it('add words in a look: a headline unless the step says smaller, with anything else said winning', () => {
    const done = applySteps(blankDoc(), ctx(), [
      step({ do: 'add_words', text: 'Crawfish boil', look: 'poster' }),
      step({ do: 'add_words', text: 'This Saturday', look: 'marker', style: 'subheading' }),
      step({
        do: 'add_words',
        text: 'Free entry',
        look: 'sticker',
        color: '#1c7ed6',
        effect: 'none',
      }),
    ]);
    const [poster, marker, plain] = done.doc.pages[0]!.layers as TextLayer[];
    expect(poster).toMatchObject({
      text: 'Crawfish boil',
      font: 'Oswald',
      weight: 700,
      effect: { kind: 'block', color: '#f2c200' },
    });
    expect(poster!.size).toBe(words().size);
    expect(marker).toMatchObject({ font: 'Poppins', effect: { kind: 'highlight' } });
    expect(marker!.size).toBeLessThan(poster!.size);
    // Said in the same step: its color, and no effect.
    expect(plain).toMatchObject({ font: 'Nunito', color: '#1c7ed6' });
    expect(plain!.colorFrom).toBeUndefined();
    expect(plain!.effect).toBeUndefined();
    // The card says the look by its name.
    expect(done.said[0]).toContain('Poster look');
    expect(done.said[0]).toContain('Crawfish boil');
    // Plain words are still body words in the kit's font.
    const body = applySteps(blankDoc(), ctx(), [step({ do: 'add_words', text: 'Hello' })]);
    expect(body.doc.pages[0]!.layers[0]).toMatchObject({ font: 'Poppins', weight: 400 });
    expect((body.doc.pages[0]!.layers[0] as TextLayer).effect).toBeUndefined();
  });
});
