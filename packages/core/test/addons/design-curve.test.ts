/**
 * Design Studio's part 13b (docs/designstudio.md, "Curved words"), with no database: words bent into an arch, a dip
 * or a full ring, and words set along waves. What's checked is what a person would notice: the box stays where it
 * is and words that fit it still fit, letters never crowd or run past the ends of their arc, bending and
 * straightening comes back to the same box, a bent box is still read by its frame on the page, every letter is the
 * engine's own drawing moved onto the arc, and the Assistant can ask for either.
 */
import { describe, expect, it } from 'vitest';
import {
  bendOf,
  bentSpot,
  bentTall,
  curvedTo,
  curveOf,
  fitWideOf,
  isBent,
  MOST_WAVES,
  spacingRadius,
  USUAL_WAVES,
  waveOf,
  wavesOf,
  wavyTo,
  wideForRoom,
  wrapAt,
  type Arc,
  type Waves,
} from '../../src/addons/design/curve';
import { blankDoc, DesignDoc, type DesignLayer, type TextLayer } from '../../src/addons/design/doc';
import { emailFromDesign } from '../../src/addons/design/email';
import {
  dressNode,
  makeNode,
  nodeBox,
  setWordsWide,
  wordsTallOf,
  wordsWide,
  type DrawnNode,
  type NodeKit,
} from '../../src/addons/design/nodes';
import { DesignStep as DesignStepSchema, type DesignStep } from '../../src/addons/design/schemas';
import { DESIGN_SIZES, pageSizeOf } from '../../src/addons/design/sizes';
import {
  applySteps,
  outlineOf,
  StepRefused,
  type StepsContext,
} from '../../src/addons/design/steps';
import {
  fitToWords,
  newEffect,
  newShape,
  newText,
  withLayer,
} from '../../src/addons/design/things';

const PAGE = pageSizeOf(DESIGN_SIZES.find((s) => s.key === 'square')!);

/** A heading 600 wide, its letters 80 tall and its lines 100: round numbers to reason with. */
const words = (over: Partial<TextLayer> = {}): TextLayer => ({
  ...newText(PAGE, 'heading', { text: 'Bayou Plumbing', font: 'Poppins' }),
  x: 200,
  y: 300,
  width: 600,
  size: 80,
  lineHeight: 1.25,
  align: 'center',
  ...over,
});
const LINE = 100;

const arc = (l: TextLayer): Arc => {
  const bend = bendOf(l.width, l);
  if (bend?.kind !== 'arc') throw new Error('not curved');
  return bend;
};
const waves = (l: TextLayer): Waves => {
  const bend = bendOf(l.width, l);
  if (bend?.kind !== 'waves') throw new Error('not wavy');
  return bend;
};

// ------------------------------------------------------------------------------------------------ what's kept

describe('how words say they bend', () => {
  it('a curve or a wave too slight to see is none, and neither goes past all the way', () => {
    expect(curveOf(undefined)).toBe(0);
    expect(curveOf(0.004)).toBe(0);
    expect(curveOf(0.3)).toBe(0.3);
    expect(curveOf(-7)).toBe(-1);
    expect(curveOf(Number.NaN)).toBe(0);
    expect(waveOf(null)).toBe(0);
    expect(waveOf(-0.5)).toBe(-0.5);
    expect(waveOf(3)).toBe(1);
  });

  it('a wavy box has a whole number of waves, two unless it says', () => {
    expect(wavesOf(undefined)).toBe(USUAL_WAVES);
    expect(USUAL_WAVES).toBe(2);
    expect(wavesOf(3.4)).toBe(3);
    expect(wavesOf(0.2)).toBe(1);
    expect(wavesOf(40)).toBe(MOST_WAVES);
  });

  it('a drawing keeps a curve, or a wave and its count, and refuses ones that mean nothing', () => {
    const keep = (over: Partial<TextLayer>) =>
      DesignDoc.safeParse(withLayer(blankDoc(), words(over)));
    expect(keep({ curve: 0.5 }).success).toBe(true);
    expect(keep({ curve: -1 }).success).toBe(true);
    expect(keep({ wave: -0.4, waves: 3 }).success).toBe(true);
    expect(keep({ curve: 1.5 }).success).toBe(false);
    expect(keep({ wave: 2 }).success).toBe(false);
    expect(keep({ wave: 0.5, waves: 0 }).success).toBe(false);
    expect(keep({ wave: 0.5, waves: 2.5 }).success).toBe(false);
    expect(keep({ wave: 0.5, waves: 9 }).success).toBe(false);
    // An older drawing has neither, and is straight.
    const old = DesignDoc.parse(withLayer(blankDoc(), words()));
    expect(isBent(old.pages[0]!.layers[0] as TextLayer)).toBe(false);
  });

  it('words are curved or wavy, never both: a box that says both is curved', () => {
    expect(isBent(words())).toBe(false);
    expect(isBent(words({ curve: 0.2 }))).toBe(true);
    expect(isBent(words({ wave: 0.2 }))).toBe(true);
    expect(bendOf(600, words({ curve: 0.2, wave: 0.9 }))?.kind).toBe('arc');
    expect(bendOf(600, words())).toBeNull();
  });
});

// ------------------------------------------------------------------------------------------------ an arc

describe('curved words', () => {
  it('go a share of the way round a circle: a quarter, half, all of it', () => {
    expect(arc(words({ curve: 0.25 })).sweep).toBeCloseTo(Math.PI / 2);
    expect(arc(words({ curve: 0.5 })).sweep).toBeCloseTo(Math.PI);
    expect(arc(words({ curve: 1 })).sweep).toBeCloseTo(2 * Math.PI);
    expect(arc(words({ curve: 0.3 })).up).toBe(true);
    expect(arc(words({ curve: -0.3 })).up).toBe(false);
  });

  it('keep their box’s width as the frame on the page: from half way round, the whole ring’s width', () => {
    // A quarter of the way round, the frame is the arc's chord.
    expect(arc(words({ curve: 0.25 })).outer).toBeCloseTo(600 / Math.SQRT2);
    // Half way and all the way, the ring is as wide as the box.
    expect(arc(words({ curve: 0.5 })).outer).toBeCloseTo(300);
    expect(arc(words({ curve: 1 })).outer).toBeCloseTo(300);
    expect(arc(words({ curve: -0.75 })).outer).toBeCloseTo(300);
  });

  it('are as tall as their arc’s frame: a full ring is as tall as it is wide', () => {
    expect(bentTall(arc(words({ curve: 1 })), LINE)).toBeCloseTo(600);
    expect(bentTall(arc(words({ curve: 0.5 })), LINE)).toBeCloseTo(300);
    // A gentle arch is a little taller than its line, and a steeper one taller still.
    const gentle = bentTall(arc(words({ curve: 0.1 })), LINE);
    const steeper = bentTall(arc(words({ curve: 0.3 })), LINE);
    expect(gentle).toBeGreaterThan(LINE);
    expect(steeper).toBeGreaterThan(gentle);
    // A dip is as tall as the arch the same way round.
    expect(bentTall(arc(words({ curve: -0.3 })), LINE)).toBeCloseTo(steeper);
  });

  it('put the middle of an arch highest and the middle of a dip lowest, upright there', () => {
    const up = arc(words({ curve: 0.3 }));
    const top = bentSpot(up, LINE, 0, 1, up.room / 2);
    expect(top.x).toBeCloseTo(300);
    expect(top.y).toBeCloseTo(LINE / 2);
    expect(top.turn).toBeCloseTo(0);
    const down = arc(words({ curve: -0.3 }));
    const low = bentSpot(down, LINE, 0, 1, down.room / 2);
    expect(low.x).toBeCloseTo(300);
    expect(low.y).toBeCloseTo(bentTall(down, LINE) - LINE / 2);
    expect(low.turn).toBeCloseTo(0);
  });

  it('turn each letter to stand on the arc: an arch’s first leans back, a dip’s leans forward', () => {
    const up = arc(words({ curve: 0.25 }));
    expect(bentSpot(up, LINE, 0, 1, 0).turn).toBeCloseTo(-up.sweep / 2);
    expect(bentSpot(up, LINE, 0, 1, up.room).turn).toBeCloseTo(up.sweep / 2);
    const down = arc(words({ curve: -0.25 }));
    expect(bentSpot(down, LINE, 0, 1, 0).turn).toBeCloseTo(down.sweep / 2);
    // A line as long as its room ends where the frame does.
    expect(bentSpot(up, LINE, 0, 1, 0).x).toBeGreaterThanOrEqual(0);
    expect(bentSpot(up, LINE, 0, 1, up.room).x).toBeLessThanOrEqual(600);
  });

  it('space letters where they’re closest together, so none crowd however tight the curve', () => {
    for (const curve of [0.2, 0.6, 1, -0.2, -0.6, -1]) {
      const bend = arc(words({ curve }));
      // Two spots a letter apart along the line, at the edge of the letters nearest the middle of the circle.
      const edge = bend.stand;
      const a = bentSpot(bend, LINE, 0, 1, 200, bend.up ? edge : -edge);
      const b = bentSpot(bend, LINE, 0, 1, 250, bend.up ? edge : -edge);
      const along = spacingRadius(bend, 0, 1) * Math.abs(b.turn - a.turn);
      expect(along, String(curve)).toBeCloseTo(50, 5);
      // At the letters' other edge they fan apart.
      const c = bentSpot(bend, LINE, 0, 1, 200, bend.up ? -edge : edge);
      const d = bentSpot(bend, LINE, 0, 1, 250, bend.up ? -edge : edge);
      expect(Math.hypot(d.x - c.x, d.y - c.y), String(curve)).toBeGreaterThan(50);
    }
  });

  it('put more lines inside the first, each on a smaller circle of its own', () => {
    const up = arc(words({ curve: 0.3 }));
    const first = bentSpot(up, 2 * LINE, 0, 2, up.room / 2);
    const second = bentSpot(up, 2 * LINE, 1, 2, up.room / 2);
    expect(second.y - first.y).toBeCloseTo(LINE);
    expect(spacingRadius(up, 1, 2)).toBeCloseTo(spacingRadius(up, 0, 2) - LINE);
    // A dip's last line is the one against the outer edge.
    const down = arc(words({ curve: -0.3 }));
    expect(spacingRadius(down, 1, 2)).toBeGreaterThan(spacingRadius(down, 0, 2));
  });

  it('have more room for a line than the frame is wide, found again from the room', () => {
    for (const curve of [0.05, 0.25, 0.5, 0.8, 1, -0.4, -1]) {
      const l = words({ curve });
      const bend = arc(l);
      expect(wideForRoom(bend.room, l), String(curve)).toBeCloseTo(600, 6);
    }
    expect(arc(words({ curve: 0.5 })).room).toBeGreaterThan(600);
    // Lines wrap a little past their room: a line drawn a letter at a time is a little longer.
    const bend = arc(words({ curve: 0.3 }));
    expect(wrapAt(bend)).toBeGreaterThan(bend.room);
    expect(wrapAt(bend)).toBeLessThan(bend.room * 1.1);
  });
});

// ------------------------------------------------------------------------------------------------ waves

describe('wavy words', () => {
  it('rise first, or fall first, and come back to their line at each end', () => {
    const up = waves(words({ wave: 1, waves: 2 }));
    expect(up.up).toBe(true);
    expect(up.count).toBe(2);
    const start = bentSpot(up, LINE, 0, 1, 0);
    const end = bentSpot(up, LINE, 0, 1, up.room);
    expect(start.x).toBeCloseTo(0);
    expect(end.x).toBeCloseTo(600, 3);
    expect(start.y).toBeCloseTo(up.high + LINE / 2);
    expect(end.y).toBeCloseTo(up.high + LINE / 2, 3);
    // Rising first: a little way along, the line is higher up the page, and leans back.
    const soon = bentSpot(up, LINE, 0, 1, 30);
    expect(soon.y).toBeLessThan(start.y);
    expect(soon.turn).toBeLessThan(0);
    const down = waves(words({ wave: -1, waves: 2 }));
    expect(down.up).toBe(false);
    expect(bentSpot(down, LINE, 0, 1, 30).y).toBeGreaterThan(start.y);
  });

  it('are as tall as their line and the waves above and below it', () => {
    const bend = waves(words({ wave: 0.8, waves: 1 }));
    expect(bentTall(bend, LINE)).toBeCloseTo(LINE + 2 * bend.high);
    // The crest of the first wave touches the top of the frame: the line's own top is there.
    let highest = Infinity;
    for (let along = 0; along <= bend.room; along += 2)
      highest = Math.min(highest, bentSpot(bend, LINE, 0, 1, along, -LINE / 2).y);
    expect(highest).toBeGreaterThan(-1);
    expect(highest).toBeLessThan(3);
  });

  it('keep letters as far apart along the wave as they are on a straight line', () => {
    const bend = waves(words({ wave: 1, waves: 3 }));
    for (let along = 0; along + 5 <= bend.room; along += 37) {
      const a = bentSpot(bend, LINE, 0, 1, along);
      const b = bentSpot(bend, LINE, 0, 1, along + 5);
      expect(Math.hypot(b.x - a.x, b.y - a.y), String(along)).toBeCloseTo(5, 1);
    }
  });

  it('are lower the more waves there are, and never too steep to read', () => {
    const highs = [1, 2, 4, 8].map((count) => waves(words({ wave: 1, waves: count })).high);
    expect(highs[0]).toBeGreaterThan(highs[1]!);
    expect(highs[1]).toBeGreaterThan(highs[2]!);
    expect(highs[2]).toBeGreaterThan(highs[3]!);
    for (const count of [1, 2, 3, 4, 6, 8])
      for (const size of [20, 80, 300]) {
        const bend = waves(words({ wave: 1, waves: count, size }));
        expect(bend.steep, `${count} of ${size}`).toBeLessThanOrEqual(0.65 + 1e-9);
        // A letter's size or less: the most they rise is seven tenths of it.
        expect(bend.high, `${count} of ${size}`).toBeLessThanOrEqual(0.7 * size + 1e-9);
      }
    // Half as wavy is half as high.
    expect(waves(words({ wave: 0.5, waves: 2 })).high).toBeCloseTo(highs[1]! / 2);
  });

  it('have a little more room than the frame is wide, found again from the room', () => {
    for (const wave of [0.1, 0.5, 1, -0.7])
      for (const count of [1, 2, 5, 8]) {
        const l = words({ wave, waves: count });
        const bend = waves(l);
        expect(bend.room).toBeGreaterThan(600);
        expect(bend.room).toBeLessThan(600 * 1.25);
        expect(wideForRoom(bend.room, l), `${wave} x ${count}`).toBeCloseTo(600, 3);
      }
  });

  it('put more lines under the first, on the same waves', () => {
    const bend = waves(words({ wave: 1, waves: 2 }));
    const first = bentSpot(bend, 2 * LINE, 0, 2, 140);
    const second = bentSpot(bend, 2 * LINE, 1, 2, 140);
    expect(second.x).toBeCloseTo(first.x);
    expect(second.y - first.y).toBeCloseTo(LINE);
    expect(second.turn).toBeCloseTo(first.turn);
  });
});

// ------------------------------------------------------------------------------------------------ bending a box

describe('bending a box of words', () => {
  it('keeps its lines’ room, so words that fit still fit, and comes back to the same box', () => {
    const start = words();
    for (const curve of [0.1, 0.35, 0.5, 0.9, 1, -0.2, -1]) {
      const bent = { ...start, ...curvedTo(start, curve) };
      expect(arc(bent).room, String(curve)).toBeCloseTo(600, 1);
      const back = { ...bent, ...curvedTo(bent, 0) };
      expect(back.width, String(curve)).toBeCloseTo(600, 1);
      expect(back.x, String(curve)).toBeCloseTo(200, 1);
      expect(back.curve).toBeUndefined();
    }
    for (const wave of [0.3, 1, -0.6]) {
      const bent = { ...start, ...wavyTo(start, wave, 3) };
      expect(waves(bent).room, String(wave)).toBeCloseTo(600, 1);
      const back = { ...bent, ...wavyTo(bent, 0) };
      expect(back.width, String(wave)).toBeCloseTo(600, 1);
      expect(back.wave).toBeUndefined();
      expect(back.waves).toBeUndefined();
    }
  });

  it('keeps the box where it is: its top, and its middle', () => {
    const start = words();
    for (const change of [curvedTo(start, 0.5), curvedTo(start, -1), wavyTo(start, 1)]) {
      expect(change.y).toBe(300);
      expect(change.x + change.width / 2).toBeCloseTo(500, 1);
    }
    // A turned box keeps the middle of its top edge.
    const turned = words({ rotation: 90 });
    const change = curvedTo(turned, 0.5);
    expect(change.x).toBeCloseTo(200, 1);
    expect(change.y + change.width / 2).toBeCloseTo(600, 1);
  });

  it('a full ring from a line of words is a ring those words go all the way round', () => {
    const start = words();
    const ring = { ...start, ...curvedTo(start, 1) };
    const bend = arc(ring);
    // The letters are spaced round a circle 600 round; the ring is that and the letters' own height.
    expect(spacingRadius(bend, 0, 1)).toBeCloseTo(600 / (2 * Math.PI), 1);
    expect(ring.width).toBeCloseTo(2 * (600 / (2 * Math.PI) + LINE / 2 + 0.35 * 80), 1);
    expect(bentTall(bend, LINE)).toBeCloseTo(ring.width, 1);
  });

  it('curved words stop being wavy, and wavy words stop being curved', () => {
    const wavy = { ...words(), ...wavyTo(words(), 0.8, 4) };
    expect(wavy).toMatchObject({ wave: 0.8, waves: 4 });
    expect(wavy.curve).toBeUndefined();
    const curved = { ...wavy, ...curvedTo(wavy, 0.4) };
    expect(curved.curve).toBe(0.4);
    expect(curved.wave).toBeUndefined();
    expect(curved.waves).toBeUndefined();
    expect(arc(curved).room).toBeCloseTo(600, 1);
    const again = { ...curved, ...wavyTo(curved, -0.5) };
    expect(again).toMatchObject({ wave: -0.5, waves: USUAL_WAVES });
    expect(again.curve).toBeUndefined();
    // How many waves, changed alone, keeps how wavy.
    const more = { ...again, ...wavyTo(again, again.wave!, 6) };
    expect(more).toMatchObject({ wave: -0.5, waves: 6 });
  });

  it('never makes a box narrower than a box of words may be, or wider than a page may be', () => {
    expect(curvedTo(words({ width: 30, size: 8 }), 1, 20).width).toBeGreaterThanOrEqual(20);
    expect(curvedTo(words({ width: 19_000 }), 0.02).width).toBeLessThanOrEqual(20_000);
  });

  it('fits a bent box to its words: room for its widest line, and its middle kept', () => {
    const curved = words({ curve: 0.4 });
    const fit = { ...curved, ...fitToWords(curved, 380) };
    expect(arc(fit).room).toBeGreaterThanOrEqual(380);
    expect(arc(fit).room).toBeLessThan(384);
    expect(fit.x + fit.width / 2).toBeCloseTo(500, 1);
    expect(fitWideOf(380, curved)).toBeCloseTo(wideForRoom(380, curved));
    const wavy = words({ wave: 1, waves: 2 });
    const fitted = { ...wavy, ...fitToWords(wavy, 380) };
    expect(waves(fitted).room).toBeGreaterThanOrEqual(380);
    expect(waves(fitted).room).toBeLessThan(384);
    // A straight box is fitted as it always was: by the edge its words line up on.
    const left = words({ align: 'left' });
    expect(fitToWords(left, 380)).toMatchObject({ x: 200, width: 381 });
  });
});

// ------------------------------------------------------------------------------------------------ a stand-in engine

/** A stand-in for the engine's pen: it knows where it is and how it's turned, and what it was asked to draw. */
class FakePen {
  readonly drawn: { what: string; color: unknown; width?: unknown; x: number; y: number }[] = [];
  readonly arcs: { x: number; y: number; radius: number; from: number; to: number }[] = [];
  readonly points: { x: number; y: number }[] = [];
  /** A point `x, y` drawn now lands at `a·x + c·y + e, b·x + d·y + f`. */
  private m = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
  private set: Record<string, unknown> = { globalAlpha: 1 };
  private kept: { m: FakePen['m']; set: Record<string, unknown> }[] = [];
  get globalAlpha() {
    return Number(this.set.globalAlpha);
  }
  save() {
    this.kept.push({ m: { ...this.m }, set: { ...this.set } });
  }
  restore() {
    const was = this.kept.pop();
    if (was) ({ m: this.m, set: this.set } = was);
  }
  translate(x: number, y: number) {
    const { a, b, c, d, e, f } = this.m;
    this.m = { a, b, c, d, e: a * x + c * y + e, f: b * x + d * y + f };
  }
  rotate(angle: number) {
    const { a, b, c, d, e, f } = this.m;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    this.m = {
      a: a * cos + c * sin,
      b: b * cos + d * sin,
      c: c * cos - a * sin,
      d: d * cos - b * sin,
      e,
      f,
    };
  }
  /** Where a point drawn now lands. */
  at(x: number, y: number) {
    const { a, b, c, d, e, f } = this.m;
    return { x: a * x + c * y + e, y: b * x + d * y + f };
  }
  setAttr(name: string, value: unknown) {
    this.set[name] = value;
  }
  getCanvas() {
    return { getPixelRatio: () => 1 };
  }
  fillStrokeShape(shape: FakeText) {
    this.note('fill', shape.attrs.fill);
  }
  _applyDecorationStyle(shape: FakeText) {
    this.set.strokeStyle = shape.attrs.fill;
    return true;
  }
  note(what: string, color?: unknown) {
    const here = this.at(0, 0);
    this.drawn.push({
      what,
      color: color ?? (what === 'fill' ? this.set.fillStyle : this.set.strokeStyle),
      ...(what === 'fill' ? {} : { width: this.set.lineWidth }),
      x: here.x,
      y: here.y,
    });
  }
  arc(x: number, y: number, radius: number, from: number, to: number) {
    this.arcs.push({ x, y, radius, from, to });
  }
  moveTo(x: number, y: number) {
    this.points.push({ x, y });
  }
  lineTo(x: number, y: number) {
    this.points.push({ x, y });
  }
  stroke() {
    this.note('stroke');
  }
  rect(x: number, y: number, width: number, height: number) {
    this.points.push({ x, y }, { x: x + width, y: y + height });
  }
  beginPath() {}
  closePath() {}
  bezierCurveTo() {}
  ellipse() {}
  clip() {}
  fill() {}
  fillRect() {}
  drawImage() {}
}

/** One letter as the engine says it before drawing it. */
interface Letter {
  x: number;
  width: number;
  lineIndex: number;
  context: FakePen;
}

/**
 * A stand-in for the engine's box of words: one line as long as it's told (`lineWide`), lined up in the box's own
 * width as the engine lines words up. It draws the way the engine does: asked for its drawing, it hands the pen its
 * words to fill and outline.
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
  get textArr() {
    return [{ width: this.n('lineWide') }];
  }
  x = () => this.n('x');
  y = () => this.n('y');
  width = () => this.n('width');
  height = () => this.n('fontSize') * this.n('lineHeight');
  scaleX = () => 1;
  scaleY = () => 1;
  rotation = () => this.n('rotation');
  getAbsoluteScale = () => ({ x: 1, y: 1 });
  measureSize = () => ({ fontBoundingBoxAscent: 80, fontBoundingBoxDescent: 20 });
  /** Where the engine starts the line, lined up in the room it was told of. */
  lineStarts() {
    const spare = this.width() - this.n('lineWide');
    return this.attrs.align === 'right' ? spare : this.attrs.align === 'center' ? spare / 2 : 0;
  }
  /** The engine about to draw one letter: `from` along its line, `wide` across. Answers where its middle lands. */
  letterLands(from: number, wide: number): { x: number; y: number; pen: FakePen } {
    const pen = new FakePen();
    const letter: Letter = { x: this.lineStarts() + from, width: wide, lineIndex: 0, context: pen };
    (this.attrs.charRenderFunc as (l: Letter) => void)(letter);
    // The engine draws the letter from its place on the straight line, half a line down.
    return { ...pen.at(letter.x + wide / 2, this.height() / 2), pen };
  }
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

/** A box of words dressed for the stand-in engine, its one line `lineWide` long. */
function dressed(l: TextLayer, lineWide: number): FakeText {
  const node = makeNode(FAKE, l) as unknown as FakeText;
  node.setAttrs({ lineWide });
  dressNode(node, l, none, () => undefined);
  return node;
}

/** What drawing a dressed box asks of the pen. */
function drawnBy(node: FakeText): FakePen {
  const pen = new FakePen();
  const draw = node.attrs.sceneFunc as ((pen: FakePen, shape: FakeText) => void) | undefined;
  if (draw) draw(pen, node);
  else node._sceneFunc(pen);
  return pen;
}

// ------------------------------------------------------------------------------------------------ how they're drawn

describe('how bent words are drawn', () => {
  it('a bent box tells the engine where its lines wrap, and is still read by its frame on the page', () => {
    const l = words({ curve: 0.4 });
    const node = dressed(l, 300);
    const bend = arc(l);
    expect(node.width()).toBeCloseTo(wrapAt(bend));
    expect(wordsWide(node)).toBe(600);
    expect(wordsTallOf(node)).toBeCloseTo(bentTall(bend, LINE));
    expect(nodeBox(node)).toMatchObject({ x: 200, y: 300, width: 600 });
    expect(nodeBox(node).height).toBeCloseTo(bentTall(bend, LINE));
    // The engine itself measures the box by the same frame: its handles, its snapping.
    const frame = (node.attrs.selfRectFunc as (n: FakeText) => { width: number; height: number })(
      node,
    );
    expect(frame.width).toBe(600);
    expect(frame.height).toBeCloseTo(bentTall(bend, LINE));
    // Wavy words the same.
    const wavy = words({ wave: 1, waves: 2 });
    const waved = dressed(wavy, 300);
    expect(waved.width()).toBeCloseTo(wrapAt(waves(wavy)));
    expect(wordsWide(waved)).toBe(600);
    expect(wordsTallOf(waved)).toBeCloseTo(LINE + 2 * waves(wavy).high);
    // Straight words are their own width, and as tall as the engine says.
    const straight = dressed(words(), 300);
    expect(straight.width()).toBe(600);
    expect(wordsWide(straight)).toBe(600);
    expect(wordsTallOf(straight)).toBe(LINE);
  });

  it('dragging a bent box’s side makes its frame that wide, and its arc goes with it', () => {
    const l = words({ curve: 0.4 });
    const node = dressed(l, 300);
    setWordsWide(node, 450);
    expect(wordsWide(node)).toBe(450);
    expect(node.width()).toBeCloseTo(wrapAt(arc({ ...l, width: 450 })));
    const straight = dressed(words(), 300);
    setWordsWide(straight, 450);
    expect(straight.width()).toBe(450);
  });

  it('each letter is the engine’s own, moved onto the arc: the middle one at the top, upright', () => {
    const l = words({ curve: 0.3 });
    const bend = arc(l);
    const node = dressed(l, 300);
    // The letter in the middle of a centered line lands in the middle of the frame, on the first line's circle.
    const mid = node.letterLands(140, 20);
    expect(mid.x).toBeCloseTo(300);
    expect(mid.y).toBeCloseTo(LINE / 2);
    // The first letter lands to the left and lower, the last to the right and lower, the same way down.
    const first = node.letterLands(0, 20);
    const last = node.letterLands(280, 20);
    expect(first.x).toBeLessThan(mid.x);
    expect(first.y).toBeGreaterThan(mid.y);
    expect(last.x).toBeCloseTo(600 - first.x);
    expect(last.y).toBeCloseTo(first.y);
    // And where the arc says: 10 along a 300 line centered in its room.
    const spot = bentSpot(bend, LINE, 0, 1, (bend.room - 300) / 2 + 10);
    expect(first.x).toBeCloseTo(spot.x);
    expect(first.y).toBeCloseTo(spot.y);
  });

  it('lines words up along the arc as the box says: left from its start, right to its end', () => {
    const left = words({ curve: 0.3, align: 'left' });
    const bend = arc(left);
    const start = dressed(left, 300).letterLands(0, 20);
    expect(start.x).toBeCloseTo(bentSpot(bend, LINE, 0, 1, 10).x);
    const right = words({ curve: 0.3, align: 'right' });
    const end = dressed(right, 300).letterLands(280, 20);
    expect(end.x).toBeCloseTo(bentSpot(bend, LINE, 0, 1, bend.room - 10).x);
  });

  it('a line a little longer than its arc is drawn together to fit, never past the ends', () => {
    const l = words({ curve: 0.5 });
    const bend = arc(l);
    // Longer than the arc, and short of where it would wrap.
    const long = bend.room * 1.05;
    expect(long).toBeLessThan(wrapAt(bend));
    const node = dressed(l, long);
    const first = node.letterLands(0, 0);
    const last = node.letterLands(long, 0);
    expect(first.x).toBeCloseTo(bentSpot(bend, LINE, 0, 1, 0).x);
    expect(last.x).toBeCloseTo(bentSpot(bend, LINE, 0, 1, bend.room).x);
    expect(last.y).toBeCloseTo(first.y);
  });

  it('wavy letters ride their wave: each where the wave is, turned the way it runs', () => {
    const l = words({ wave: 1, waves: 2, align: 'left' });
    const bend = waves(l);
    const node = dressed(l, 400);
    for (const from of [0, 90, 250, 380]) {
      const lands = node.letterLands(from, 20);
      const spot = bentSpot(bend, LINE, 0, 1, from + 10);
      expect(lands.x, String(from)).toBeCloseTo(spot.x);
      expect(lands.y, String(from)).toBeCloseTo(spot.y);
    }
  });

  it('plain bent words are every letter filled once, in the words’ own color', () => {
    const pen = drawnBy(dressed(words({ curve: 0.3, color: '#1c7ed6' }), 300));
    expect(pen.drawn.map((d) => [d.what, d.color])).toEqual([['fill', '#1c7ed6']]);
  });

  it('an outline goes behind every letter first, so a thick one never covers the letter before', () => {
    const l = words({ curve: 0.3, color: '#1c7ed6', effect: newEffect('outline', '#1c7ed6') });
    const pen = drawnBy(dressed(l, 300));
    expect(pen.drawn.map((d) => d.what)).toEqual(['edge', 'fill']);
    expect(pen.drawn[0]!.color).toBe(l.effect!.color);
    expect(pen.drawn[1]!.color).toBe('#1c7ed6');
    // Hollow letters are their edge alone.
    const hollow = words({ curve: 0.3, effect: newEffect('hollow', '#1a1d23') });
    expect(drawnBy(dressed(hollow, 300)).drawn.map((d) => d.what)).toEqual(['edge']);
    // Words drawn more than once still are, bent.
    const trail = words({ wave: 0.6, effect: newEffect('trail', '#1a1d23') });
    expect(drawnBy(dressed(trail, 300)).drawn.filter((d) => d.what === 'fill')).toHaveLength(4);
  });

  it('a bent underline goes round with its words: the engine’s straight one is off', () => {
    const l = words({ curve: 0.3, underline: true, color: '#1c7ed6' });
    const node = dressed(l, 300);
    expect(node.attrs.textDecoration).toBe('');
    const pen = drawnBy(node);
    expect(pen.drawn.map((d) => d.what)).toEqual(['stroke', 'fill']);
    expect(pen.drawn[0]).toMatchObject({ color: '#1c7ed6', width: 80 / 15 });
    // One arc, about the middle of the circle, under where the letters stand.
    const bend = arc(l);
    expect(pen.arcs).toHaveLength(1);
    expect(pen.arcs[0]!.x).toBeCloseTo(300);
    expect(pen.arcs[0]!.y).toBeCloseTo(bend.outer);
    expect(pen.arcs[0]!.radius).toBeLessThan(bend.outer - LINE / 2);
    // Along waves it's drawn in short pieces that follow them.
    const wavy = drawnBy(dressed(words({ wave: 1, underline: true }), 300));
    expect(wavy.arcs).toHaveLength(0);
    expect(wavy.points.length).toBeGreaterThan(20);
    // Straight words keep the engine's own.
    expect(dressed(words({ underline: true }), 300).attrs.textDecoration).toBe('underline');
  });

  it('a highlight’s band goes round with each line, behind the words', () => {
    const l = words({ curve: -0.3, effect: newEffect('highlight', '#1a1d23') });
    const pen = drawnBy(dressed(l, 300));
    expect(pen.drawn.map((d) => d.what)).toEqual(['stroke', 'fill']);
    expect(pen.drawn[0]).toMatchObject({ color: l.effect!.color, width: LINE + 1 });
  });

  it('straightening leaves nothing of the bend behind', () => {
    const node = dressed(words({ curve: 0.3, underline: true }), 300);
    dressNode(node, words({ underline: true }), none, () => undefined);
    expect(node.attrs).toMatchObject({ width: 600, textDecoration: 'underline' });
    for (const name of [
      'charRenderFunc',
      'selfRectFunc',
      'hitFunc',
      'sceneFunc',
      'curve',
      'wave',
      'waves',
      'frameWide',
      'under',
    ])
      expect(node.attrs[name], name).toBeUndefined();
    expect(node.attrs.strokeWidth).toBe(0);
    expect(wordsWide(node)).toBe(600);
  });
});

// ------------------------------------------------------------------------------------------------ an email

describe('Make it an email', () => {
  it('keeps bent words as a picture: an email’s own words are always straight', () => {
    const made = (over: Partial<TextLayer>) => {
      const l = { ...words({ x: 100, y: 100, size: 24, ...over }), id: 'aaaaaaaa01' };
      return emailFromDesign({
        doc: { v: 1, pages: [{ id: 'pppppppp01', background: '#ffffff', layers: [l] }] },
        page: { width: 816, height: 1056 },
        boxes: { aaaaaaaa01: { x: 100, y: 100, width: 600, height: 60 } },
        workspaceId: '11111111-2222-4333-8444-555555555555',
      });
    };
    expect(made({}).slices).toHaveLength(0);
    expect(made({ curve: 0.3 }).slices).toHaveLength(1);
    expect(made({ wave: 0.5 }).slices).toHaveLength(1);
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
  const start = withLayer(blankDoc(), words());
  const id = start.pages[0]!.layers[0]!.id;

  it('take a curve, how wavy and how many waves, and refuse ones that mean nothing', () => {
    const ok = (s: Record<string, unknown>) =>
      DesignStepSchema.safeParse({ do: 'change', thingId: 'thingid01', ...s }).success;
    expect(ok({ curve: 0.25 })).toBe(true);
    expect(ok({ curve: -1 })).toBe(true);
    expect(ok({ wave: 0.6, waves: 3 })).toBe(true);
    expect(ok({ curve: 2 })).toBe(false);
    expect(ok({ wave: -1.2 })).toBe(false);
    expect(ok({ waves: 0 })).toBe(false);
    expect(ok({ waves: 1.5 })).toBe(false);
  });

  it('curve words as the slider does: the box keeps its place and its lines their room', () => {
    const done = applySteps(start, ctx(), [step({ do: 'change', thingId: id, curve: 0.5 })]);
    const l = thing(done.doc, id) as TextLayer;
    const { x, y, width } = curvedTo(words(), 0.5, 20);
    expect(l).toMatchObject({ x, y, width, curve: 0.5 });
    expect(l.wave).toBeUndefined();
    expect(arc(l).room).toBeCloseTo(600, 1);
    expect(done.said[0]).toContain('how far its words curve');
    // Reading the design back says how far they curve.
    expect(JSON.stringify(outlineOf(done.doc))).toContain('"curve":0.5');
    // Straightened again.
    const back = applySteps(done.doc, ctx(), [step({ do: 'change', thingId: id, curve: 0 })]);
    expect((thing(back.doc, id) as TextLayer).curve).toBeUndefined();
    expect((thing(back.doc, id) as TextLayer).width).toBeCloseTo(600, 1);
  });

  it('make words wavy, with as many waves as said, and say so when the design is read back', () => {
    const done = applySteps(start, ctx(), [
      step({ do: 'change', thingId: id, wave: 0.8, waves: 3 }),
    ]);
    const l = thing(done.doc, id) as TextLayer;
    expect(l).toMatchObject({ wave: 0.8, waves: 3 });
    expect(done.said[0]).toContain('how wavy its words are');
    expect(JSON.stringify(outlineOf(done.doc))).toContain('"wave":0.8,"waves":3');
    // How many waves, said alone, is for words that are wavy already.
    const more = applySteps(done.doc, ctx(), [step({ do: 'change', thingId: id, waves: 5 })]);
    expect(thing(more.doc, id)).toMatchObject({ wave: 0.8, waves: 5 });
    // Curving them takes the waves off.
    const curved = applySteps(done.doc, ctx(), [step({ do: 'change', thingId: id, curve: -0.3 })]);
    expect(thing(curved.doc, id)).toMatchObject({ curve: -0.3 });
    expect((thing(curved.doc, id) as TextLayer).wave).toBeUndefined();
    expect((thing(curved.doc, id) as TextLayer).waves).toBeUndefined();
  });

  it('a width said in the same step is the bent box’s own', () => {
    const done = applySteps(start, ctx(), [
      step({ do: 'change', thingId: id, curve: 1, width: 400 }),
    ]);
    expect(thing(done.doc, id)).toMatchObject({ curve: 1, width: 400 });
  });

  it('refuse what can’t be done, and say what can', () => {
    const refused = (s: DesignStep, doc = start): string => {
      try {
        applySteps(doc, ctx(), [s]);
      } catch (err) {
        expect(err).toBeInstanceOf(StepRefused);
        return (err as StepRefused).why;
      }
      throw new Error('the step went through');
    };
    // Both at once.
    expect(refused(step({ do: 'change', thingId: id, curve: 0.3, wave: 0.5 }))).toContain(
      'never both',
    );
    // How many waves, for words that aren't wavy.
    expect(refused(step({ do: 'change', thingId: id, waves: 4 }))).toContain('aren’t wavy yet');
    // A shape has no words to bend.
    const box = withLayer(blankDoc(), newShape(PAGE, 'rect', '#1c7ed6'));
    const boxId = box.pages[0]!.layers[0]!.id;
    expect(refused(step({ do: 'change', thingId: boxId, curve: 0.3 }), box)).toContain('curve');
    expect(refused(step({ do: 'change', thingId: boxId, wave: 0.3 }), box)).toContain('wavy');
  });
});
