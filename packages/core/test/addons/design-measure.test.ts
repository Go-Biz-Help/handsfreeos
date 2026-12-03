/**
 * Size and place by numbers in Design Studio (docs/designstudio.md, "Size and place"), with no database: a size as
 * it's shown and typed, an angle typed in, a box of words fitted to its words, a shape that keeps its shape, a thing
 * held one way, and the Assistant's steps for each. What's checked is what a person would notice: a typed angle turns
 * a thing about its middle, fitting a box never moves its words, and a held thing stays put the way it's held.
 * Several things picked, or a group, take a size and an angle too: they grow, shrink and turn as one.
 */
import { describe, expect, it } from 'vitest';
import type { BrandKit } from '../../src/addons/design/brand';
import { blankDoc, DesignDoc, type DesignLayer } from '../../src/addons/design/doc';
import {
  tidyTurn,
  turnedAbout,
  turnedAboutMiddle,
  turnedBox,
  widthInPlace,
} from '../../src/addons/design/layout';
import type { DesignStep } from '../../src/addons/design/schemas';
import {
  DESIGN_SIZES,
  lengthTyped,
  pageSizeOf,
  shownLength,
  sizeShown,
} from '../../src/addons/design/sizes';
import { DESIGN_WORDS } from '../../src/addons/design/words';
import {
  applySteps,
  outlineOf,
  StepRefused,
  type StepsContext,
} from '../../src/addons/design/steps';
import {
  fitWidthOf,
  heldMove,
  keepsShape,
  MIN_TEXT_WIDTH,
  newIcon,
  newImage,
  newShape,
  newText,
  scaledAbout,
  scaleLimits,
  sizedTo,
  withLayers,
} from '../../src/addons/design/things';

const PAGE = pageSizeOf(DESIGN_SIZES.find((s) => s.key === 'square')!);
const KIT: BrandKit = { color: '#e2572b', font: 'Poppins', logo: null };
const ctx = (): StepsContext => ({ page: PAGE, kit: KIT, pictures: new Map() });
const step = (s: DesignStep): DesignStep => s;
const thing = (doc: DesignDoc, id: string): DesignLayer =>
  doc.pages.flatMap((p) => p.layers).find((l) => l.id === id)!;
const close = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(0.02);
const middleOf = (l: { x: number; y: number; width: number; height: number; rotation: number }) => {
  const box = turnedBox(l.x, l.y, l.width, l.height, l.rotation);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

describe('a size as a person reads it', () => {
  it('is whole pixels on a design to post, and inches on one to print', () => {
    expect(shownLength(320.4, 'px')).toBe(320);
    expect(shownLength(240, 'in')).toBe(2.5);
    expect(shownLength(100, 'in')).toBe(1.04);
    expect(sizeShown(320.4, 179.6, 'px')).toBe('320 × 180');
    expect(sizeShown(240, 120, 'in')).toBe('2.5 × 1.25 in');
    // A line has only a length.
    expect(sizeShown(540, null, 'px')).toBe('540');
  });

  it('goes back to the page’s own units when it’s typed', () => {
    expect(lengthTyped(320, 'px')).toBe(320);
    expect(lengthTyped(3.25, 'in')).toBe(312);
    expect(shownLength(lengthTyped(3.25, 'in'), 'in')).toBe(3.25);
  });

  it('reads either way on any page (Show sizes in): an inch is 96 pixels', () => {
    // A square post, read in inches; a flyer, read in pixels.
    const post = pageSizeOf(DESIGN_SIZES.find((s) => s.key === 'square')!);
    const flyer = pageSizeOf(DESIGN_SIZES.find((s) => s.key === 'flyer')!);
    expect(shownLength(post.width, 'in')).toBe(11.25);
    expect([shownLength(flyer.width, 'px'), shownLength(flyer.height, 'px')]).toEqual([816, 1056]);
    // Two inches typed on the post is 192 of its pixels, and reads as 2 again.
    expect(lengthTyped(2, 'in')).toBe(192);
    expect(shownLength(192, 'in')).toBe(2);
    // The words say which the page is measured in, and its size the other way.
    const P = DESIGN_WORDS.editor.panel;
    expect(P.sizePlace('in')).toBe('Size and place, in inches');
    expect(P.units).toEqual({ px: 'Pixels', in: 'Inches' });
    expect(P.showInNote('px')).toContain('measured in pixels');
    expect(P.showInNote('in')).toContain('measured in inches');
    expect(P.pageIn(816, 1056, 'px')).toBe('That’s 816 × 1056 pixels.');
    expect(P.pageIn(11.25, 11.25, 'in')).toBe('That’s 11.25 × 11.25 inches.');
  });
});

describe('an angle typed in', () => {
  it('is kept from just over -180 to 180', () => {
    expect(tidyTurn(0)).toBe(0);
    expect(tidyTurn(270)).toBe(-90);
    expect(tidyTurn(-270)).toBe(90);
    expect(tidyTurn(180)).toBe(180);
    expect(tidyTurn(-180)).toBe(180);
    expect(tidyTurn(360)).toBe(0);
    expect(Object.is(tidyTurn(-360), 0)).toBe(true);
  });

  it('turns a thing about its middle, as the round handle does', () => {
    const at = { x: 140, y: 520, width: 320, height: 180, rotation: 0 };
    const was = middleOf(at);
    for (const to of [30, 90, -45, 180]) {
      const now = { ...at, ...turnedAboutMiddle(at, to) };
      expect(now.rotation).toBe(tidyTurn(to));
      close(middleOf(now).x, was.x);
      close(middleOf(now).y, was.y);
    }
    // And back again: it sits exactly where it started.
    const turned = { ...at, ...turnedAboutMiddle(at, 56) };
    expect(turnedAboutMiddle(turned, 0)).toEqual({ x: 140, y: 520, rotation: 0 });
  });
});

describe('fitting a box to its words', () => {
  it('is as wide as the widest line and a little more, and never under the narrowest a box gets', () => {
    expect(fitWidthOf(460.2)).toBe(462);
    expect(fitWidthOf(3)).toBe(MIN_TEXT_WIDTH);
  });

  it('leaves the words where they are: centered ones keep their middle, right ones their right edge', () => {
    const at = { x: 140, y: 160, width: 800, rotation: 0 };
    expect(widthInPlace(at, 'left', 462)).toEqual({ x: 140, y: 160, width: 462 });
    expect(widthInPlace(at, 'center', 462)).toEqual({ x: 309, y: 160, width: 462 });
    expect(widthInPlace(at, 'right', 462)).toEqual({ x: 478, y: 160, width: 462 });
  });

  it('moves a turned box along its own line of words', () => {
    // Turned a quarter: the words run down the page, so the box moves down it.
    const moved = widthInPlace({ x: 500, y: 100, width: 400, rotation: 90 }, 'center', 200);
    close(moved.x, 500);
    close(moved.y, 200);
  });
});

describe('a size typed in', () => {
  const box = newShape(PAGE, 'rect', '#2d69d8');
  const words = newText(PAGE, 'heading', { text: 'Spring sale', font: 'Poppins' });

  it('sets a free shape’s width and height on their own', () => {
    expect(keepsShape(box)).toBe(false);
    expect(sizedTo({ ...box, width: 320, height: 180 }, { width: 400 })).toEqual({ width: 400 });
    expect(sizedTo({ ...box, width: 320, height: 180 }, { height: 90 })).toEqual({ height: 90 });
  });

  it('keeps a shape’s shape once it’s told to, whichever side is typed', () => {
    const kept = { ...box, width: 320, height: 180, lockRatio: true };
    expect(keepsShape(kept)).toBe(true);
    expect(sizedTo(kept, { width: 400 })).toEqual({ width: 400, height: 225 });
    expect(sizedTo(kept, { height: 90 })).toEqual({ width: 160, height: 90 });
  });

  it('always keeps a picture’s, an icon’s and a QR code’s shape', () => {
    const picture = {
      ...newImage(PAGE, {
        from: 'pictures',
        path: '11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222.webp',
        width: 1600,
        height: 1200,
      }),
      width: 400,
      height: 300,
    };
    expect(keepsShape(picture)).toBe(true);
    expect(sizedTo(picture, { height: 150 })).toEqual({ width: 200, height: 150 });
    expect(keepsShape(newIcon(PAGE, 'phone', '#1a1d23'))).toBe(true);
  });

  it('gives words a width alone, and a line a length', () => {
    expect(sizedTo(words, { width: 500, height: 300 })).toEqual({ width: 500 });
    expect(sizedTo(words, { width: 2 })).toEqual({ width: MIN_TEXT_WIDTH });
    expect(sizedTo(words, { height: 300 })).toEqual({});
    const line = newShape(PAGE, 'line', '#1a1d23');
    expect(keepsShape({ ...line, lockRatio: true })).toBe(false);
    expect(sizedTo(line, { width: 640, height: 50 })).toEqual({ width: 640 });
  });
});

describe('a size and an angle typed in for several things', () => {
  const box = { ...newShape(PAGE, 'rect', '#2d69d8'), x: 140, y: 520, width: 320, height: 180 };
  const circle = {
    ...newShape(PAGE, 'ellipse', '#f08c00'),
    x: 600,
    y: 520,
    width: 240,
    height: 240,
  };
  const words = {
    ...newText(PAGE, 'heading', { text: 'Spring sale', font: 'Poppins' }),
    x: 140,
    y: 800,
    width: 700,
    size: 92,
  };
  const line = { ...newShape(PAGE, 'line', '#1a1d23'), x: 140, y: 780, width: 700 };
  // The box they fill together starts at the box's corner.
  const corner = { x: 140, y: 520 };

  it('grows and shrinks each about the corner of the box they fill, keeping its shape', () => {
    expect(scaledAbout(box, 0.5, corner)).toEqual({ x: 140, y: 520, width: 160, height: 90 });
    expect(scaledAbout(circle, 0.5, corner)).toEqual({ x: 370, y: 520, width: 120, height: 120 });
    expect(scaledAbout(circle, 2, corner)).toEqual({ x: 1060, y: 520, width: 480, height: 480 });
  });

  it('grows words by their size, so their lines stay as they are, and a line by its length', () => {
    expect(scaledAbout(words, 0.5, corner)).toEqual({ x: 140, y: 660, width: 350, size: 46 });
    expect(scaledAbout(line, 0.5, corner)).toEqual({ x: 140, y: 650, width: 350 });
  });

  it('goes no smaller than the smallest of them can, and no bigger than the biggest', () => {
    const { least, most } = scaleLimits([box, circle, words, line]);
    // The words are the first to be as small as they get: 4 units tall.
    expect(least).toBeCloseTo(4 / 92, 6);
    expect(scaledAbout(words, least, corner).size).toBe(4);
    // And the first to be as big: 2,000 units tall.
    expect(most).toBeCloseTo(2000 / 92, 6);
    // Shapes on their own shrink to a unit on their shorter side.
    expect(scaleLimits([box, circle]).least).toBeCloseTo(1 / 180, 6);
    // Things already at a limit stay as they are, and never ask for less than nothing.
    const tiny = scaleLimits([{ ...box, width: 1, height: 1 }]);
    expect(tiny.least).toBe(1);
    expect(tiny.most).toBeGreaterThanOrEqual(1);
  });

  it('turns each about the middle of the box they fill, so they keep their places among themselves', () => {
    // The box they fill is 700 by 240 at 140, 520: its middle is 490, 640.
    const middle = { x: 490, y: 640 };
    const turnedBoxNow = turnedAbout(box, 90, middle);
    const turnedCircle = turnedAbout(circle, 90, middle);
    expect(turnedBoxNow).toEqual({ x: 610, y: 290, rotation: 90 });
    expect(turnedCircle).toEqual({ x: 610, y: 750, rotation: 90 });
    // A quarter turn stands the block on its end: what was 700 wide is 700 tall, about the same middle.
    const a = turnedBox(turnedBoxNow.x, turnedBoxNow.y, 320, 180, 90);
    const b = turnedBox(turnedCircle.x, turnedCircle.y, 240, 240, 90);
    const left = Math.min(a.x, b.x);
    const top = Math.min(a.y, b.y);
    const right = Math.max(a.x + a.width, b.x + b.width);
    const bottom = Math.max(a.y + a.height, b.y + b.height);
    close(right - left, 240);
    close(bottom - top, 700);
    close((left + right) / 2, middle.x);
    close((top + bottom) / 2, middle.y);
    // Turned back, each is where it was.
    expect(turnedAbout({ ...box, ...turnedBoxNow }, -90, middle)).toEqual({
      x: 140,
      y: 520,
      rotation: 0,
    });
  });

  it('adds the turn to each thing’s own angle, kept from just over -180 to 180', () => {
    const tilted = { ...box, rotation: 30 };
    expect(turnedAbout(tilted, 15, { x: 140, y: 520 })).toEqual({ x: 140, y: 520, rotation: 45 });
    expect(turnedAbout(tilted, 170, { x: 140, y: 520 }).rotation).toBe(-160);
  });
});

describe('a thing held one way', () => {
  it('goes nowhere the way it’s held, and freely the other', () => {
    expect(heldMove({}, 10, 5)).toEqual({ dx: 10, dy: 5 });
    expect(heldMove({ lockX: true }, 10, 5)).toEqual({ dx: 0, dy: 5 });
    expect(heldMove({ lockY: true }, 10, 5)).toEqual({ dx: 10, dy: 0 });
    expect(heldMove({ lockX: true, lockY: true }, 10, 5)).toEqual({ dx: 0, dy: 0 });
  });

  it('is kept in the drawing, and a drawing saved before it reads as it always did', () => {
    const box = newShape(PAGE, 'rect', '#2d69d8');
    const held = { ...box, lockX: true, lockY: true, lockTurn: true, lockRatio: true };
    const kept = DesignDoc.parse(withLayers(blankDoc(), [held]));
    expect(kept.pages[0]!.layers[0]).toMatchObject({
      lockX: true,
      lockY: true,
      lockTurn: true,
      lockRatio: true,
    });
    const old = DesignDoc.parse(withLayers(blankDoc(), [box])).pages[0]!.layers[0]!;
    expect('lockX' in old || 'lockTurn' in old || 'lockRatio' in old).toBe(false);
  });
});

describe('the Assistant’s steps for them', () => {
  const refusal = (fn: () => unknown): StepRefused => {
    try {
      fn();
    } catch (e) {
      if (e instanceof StepRefused) return e;
      throw e;
    }
    throw new Error('it went through');
  };
  function post() {
    const heading = newText(PAGE, 'heading', { text: 'Spring special', font: 'Poppins' });
    const box = { ...newShape(PAGE, 'rect', '#2d69d8'), width: 320, height: 180 };
    return { doc: withLayers(blankDoc(), [box, heading]), heading: heading.id, box: box.id };
  }

  it('holds a thing a way and lets it go, leaving no mark of it behind', () => {
    const { doc, box } = post();
    const held = applySteps(doc, ctx(), [
      step({ do: 'change', thingId: box, lockX: true, lockTurn: true, lockRatio: true }),
    ]);
    expect(DesignDoc.safeParse(held.doc).success).toBe(true);
    expect(thing(held.doc, box)).toMatchObject({ lockX: true, lockTurn: true, lockRatio: true });
    expect(thing(held.doc, box).lockY).toBeUndefined();
    // What the Assistant reads back says which ways.
    expect(outlineOf(held.doc)[0]!.things.find((t) => t.id === box)!.held).toEqual([
      'x',
      'turn',
      'ratio',
    ]);
    const free = applySteps(held.doc, ctx(), [
      step({ do: 'change', thingId: box, lockX: false, lockTurn: false, lockRatio: false }),
    ]);
    const now = thing(free.doc, box);
    expect('lockX' in now || 'lockTurn' in now || 'lockRatio' in now).toBe(false);
    expect(outlineOf(free.doc)[0]!.things.find((t) => t.id === box)!.held).toBeUndefined();
  });

  it('turns a thing about its middle, as the editor does, unless the step says where it goes', () => {
    const { doc, box } = post();
    const was = thing(doc, box) as Extract<DesignLayer, { kind: 'shape' }>;
    const turned = applySteps(doc, ctx(), [step({ do: 'change', thingId: box, rotation: 90 })]);
    const now = thing(turned.doc, box) as Extract<DesignLayer, { kind: 'shape' }>;
    expect(now.rotation).toBe(90);
    close(middleOf(now).x, middleOf(was).x);
    close(middleOf(now).y, middleOf(was).y);
    // Turned back, it's where it started.
    const back = applySteps(turned.doc, ctx(), [step({ do: 'change', thingId: box, rotation: 0 })]);
    expect(thing(back.doc, box)).toMatchObject({ x: was.x, y: was.y, rotation: 0 });
    // A place given in the same step is the place it gets.
    const placed = applySteps(doc, ctx(), [
      step({ do: 'change', thingId: box, rotation: 45, x: 100, y: 200 }),
    ]);
    expect(thing(placed.doc, box)).toMatchObject({ x: 100, y: 200, rotation: 45 });
  });

  it('refuses to keep the shape of words, which have none to keep', () => {
    const { doc, heading } = post();
    const no = refusal(() =>
      applySteps(doc, ctx(), [step({ do: 'change', thingId: heading, lockRatio: true })]),
    );
    expect(no.step).toBe(1);
    expect(no.message).toContain('box of words');
    // Words can still be held a way.
    const held = applySteps(doc, ctx(), [step({ do: 'change', thingId: heading, lockY: true })]);
    expect(thing(held.doc, heading).lockY).toBe(true);
  });
});
