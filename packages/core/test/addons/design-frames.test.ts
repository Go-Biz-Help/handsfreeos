/**
 * Design Studio's part 14b (docs/designstudio.md, "Frames and photo grids"), with no database: a shape that holds a
 * picture, and several of them laid out together. What's checked is what a person would notice: an empty frame is a
 * pale shape that waits for a picture, a picture put in it keeps the frame's place and its shape and is never
 * stretched, taking it out leaves the frame, a grid's frames fill their box with even gaps and are one group, a
 * picture chosen goes in the frame that's picked, and the Assistant can add a frame or a grid, fill them, swap a
 * picture and take one out.
 */
import { describe, expect, it } from 'vitest';
import {
  blankDoc,
  DesignDoc,
  layerName,
  type DesignLayer,
  type DesignPicture,
  type ImageLayer,
  type ShapeLayer,
} from '../../src/addons/design/doc';
import { emailFromDesign } from '../../src/addons/design/email';
import {
  FRAME_FILL,
  FRAME_STARTERS,
  frameCropped,
  frameCutOf,
  frameEmptied,
  frameFilled,
  frameShows,
  frameStarterName,
  frameToFill,
  gridBoxes,
  gridBoxOn,
  isEmptyFrame,
  isFilledFrame,
  isFrame,
  newFrame,
  newPhotoGrid,
  PHOTO_GRIDS,
  photoGrid,
} from '../../src/addons/design/frames';
import {
  classOf,
  dressNode,
  makeNode,
  nodeBox,
  type DrawnNode,
  type NodeKit,
  type PictureSource,
} from '../../src/addons/design/nodes';
import { resizedDoc } from '../../src/addons/design/resize';
import { DesignStep as DesignStepSchema, type DesignStep } from '../../src/addons/design/schemas';
import { DESIGN_SIZES, pageSizeOf } from '../../src/addons/design/sizes';
import {
  applySteps,
  outlineOf,
  pictureIdsIn,
  StepRefused,
  type StepsContext,
} from '../../src/addons/design/steps';
import {
  copyOfLayer,
  keepsShape,
  newImage,
  newShape,
  SHAPE_STARTERS,
  sizedTo,
  withLayerReplaced,
  withLayers,
} from '../../src/addons/design/things';

const PAGE = pageSizeOf(DESIGN_SIZES.find((s) => s.key === 'square')!);

/** A wide photo and a tall one, as Your pictures keeps them. */
const WIDE: DesignPicture = {
  from: 'pictures',
  path: '11111111-2222-4333-8444-555555555555/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee.webp',
  width: 2000,
  height: 1000,
};
const TALL: DesignPicture = { ...WIDE, width: 900, height: 1800 };

// ------------------------------------------------------------------------------------------------ the lists

/**
 * Every photo grid's key, as the Assistant asks for one. A key is never renamed or reused: a step written for one
 * has to mean the same grid tomorrow. A new grid is added here as well as to the list.
 */
const GRID_KEYS = [
  'two-across',
  'two-down',
  'three-across',
  'three-down',
  'four',
  'big-left',
  'big-right',
  'big-top',
  'big-bottom',
  'big-top-three',
  'big-left-three',
  'one-two',
  'six',
  'nine',
];

describe('the frames and the photo grids', () => {
  it('a frame comes in every shape but a line, each with a name', () => {
    expect([...FRAME_STARTERS].sort()).toEqual(SHAPE_STARTERS.filter((s) => s !== 'line').sort());
    expect(frameStarterName('ellipse')).toBe('Circle frame');
    expect(frameStarterName('rounded')).toBe('Rounded box frame');
    for (const kind of FRAME_STARTERS) expect(frameStarterName(kind)).toMatch(/\S frame$/);
  });

  it('the grids keep their keys, and each has a name of its own', () => {
    expect(PHOTO_GRIDS.map((g) => g.key)).toEqual(GRID_KEYS);
    expect(new Set(PHOTO_GRIDS.map((g) => g.name)).size).toBe(PHOTO_GRIDS.length);
    expect(photoGrid('four')?.cells).toHaveLength(4);
    expect(photoGrid('nope')).toBeNull();
  });

  it('a grid’s frames cover its square exactly: none overlaps another, none runs past the edge', () => {
    for (const grid of PHOTO_GRIDS) {
      expect(grid.cells.length, grid.key).toBeGreaterThan(1);
      let area = 0;
      for (const [x, y, w, h] of grid.cells) {
        expect(x, grid.key).toBeGreaterThanOrEqual(0);
        expect(y, grid.key).toBeGreaterThanOrEqual(0);
        expect(x + w, grid.key).toBeLessThanOrEqual(1.000001);
        expect(y + h, grid.key).toBeLessThanOrEqual(1.000001);
        area += w * h;
      }
      expect(area, grid.key).toBeCloseTo(1, 6);
      // No two share any room.
      grid.cells.forEach((a, i) =>
        grid.cells.slice(i + 1).forEach((b) => {
          const wide = Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]);
          const tall = Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]);
          expect(wide > 1e-6 && tall > 1e-6, grid.key).toBe(false);
        }),
      );
    }
  });
});

// ------------------------------------------------------------------------------------------------ a frame

describe('a new frame', () => {
  it('is a pale shape in the middle of the page that waits for a picture, bigger than a new shape', () => {
    const frame = newFrame(PAGE, 'rect');
    const shape = newShape(PAGE, 'rect', '#2d69d8');
    expect(frame).toMatchObject({
      kind: 'shape',
      shape: 'rect',
      fill: FRAME_FILL,
      forPicture: true,
    });
    expect(frame.stroke).toBeNull();
    expect(frame.width).toBeGreaterThan(shape.width);
    expect(frame.x + frame.width / 2).toBeCloseTo(PAGE.width / 2, 0);
    expect(frame.y + frame.height / 2).toBeCloseTo(PAGE.height / 2, 0);
    expect(isEmptyFrame(frame)).toBe(true);
    expect(isFrame(frame)).toBe(true);
    expect(isFilledFrame(frame)).toBe(false);
    expect(layerName(frame)).toBe('Empty frame');
    // A plain shape is no frame, and a line can't be one.
    expect(isFrame(shape)).toBe(false);
    expect(isFrame({ ...newShape(PAGE, 'line', '#000000'), forPicture: true })).toBe(false);
  });

  it('comes in each shape, as wide for its height as that shape starts, and a drawing keeps it', () => {
    for (const kind of FRAME_STARTERS) {
      const frame = newFrame(PAGE, kind);
      const shape = newShape(PAGE, kind, '#000000');
      expect(frame.shape, kind).toBe(shape.shape);
      expect(frame.width / frame.height, kind).toBeCloseTo(shape.width / shape.height, 1);
      const doc = withLayers(blankDoc(), [frame]);
      expect(DesignDoc.safeParse(doc).success, kind).toBe(true);
    }
    expect(newFrame(PAGE, 'rounded').radius).toBeGreaterThan(0);
  });
});

describe('a picture in a frame', () => {
  it('takes the frame’s place: the same thing, where it was, as big, turned as far, in its group', () => {
    const frame: ShapeLayer = {
      ...newFrame(PAGE, 'ellipse'),
      x: 100,
      y: 200,
      width: 300,
      height: 400,
      rotation: 15,
      group: 'gggggggg01',
      lockX: true,
    };
    const filled = frameFilled(frame, WIDE);
    expect(filled).toMatchObject({
      id: frame.id,
      kind: 'image',
      x: 100,
      y: 200,
      width: 300,
      height: 400,
      rotation: 15,
      group: 'gggggggg01',
      lockX: true,
      picture: WIDE,
      frame: 'oval',
      inFrame: true,
    });
    expect(filled).not.toHaveProperty('fill');
    expect(filled).not.toHaveProperty('forPicture');
    expect(isFilledFrame(filled)).toBe(true);
    expect(DesignDoc.safeParse(withLayers(blankDoc(), [filled])).success).toBe(true);
  });

  it('is cut to the frame’s shape: a box keeps its corners, a circle is an oval, a star a star', () => {
    const box = frameFilled(newFrame(PAGE, 'rounded'), WIDE);
    expect(box.frame).toBeUndefined();
    expect(box.radius).toBeGreaterThan(0);
    expect(frameCutOf(box)).toBe('box');
    expect(frameFilled(newFrame(PAGE, 'ellipse'), WIDE).frame).toBe('oval');
    const star = frameFilled(newFrame(PAGE, 'star'), WIDE);
    expect(star.frame).toBe('star');
    expect(star.radius).toBe(0);
    expect(frameCutOf(newFrame(PAGE, 'heart'))).toBe('heart');
  });

  it('taken out, leaves the empty frame it was, and another picture goes in the same way', () => {
    for (const kind of FRAME_STARTERS) {
      const frame = { ...newFrame(PAGE, kind), x: 40, y: 50, rotation: 30 };
      const back = frameEmptied(frameFilled(frame, WIDE));
      expect(back, kind).toEqual(frame);
    }
    const filled = { ...frameFilled(newFrame(PAGE, 'rect'), WIDE), crop: undefined };
    const cropped: ImageLayer = { ...filled, crop: { x: 0.1, y: 0.1, width: 0.5, height: 0.5 } };
    const swapped = frameFilled(cropped, TALL);
    // The new picture shows from its middle: the old one's part was of the old one.
    expect(swapped.picture).toEqual(TALL);
    expect(swapped.crop).toBeUndefined();
    expect(swapped).toMatchObject({
      id: filled.id,
      x: filled.x,
      width: filled.width,
      inFrame: true,
    });
  });

  it('a picture put in a frame stops following the brand kit’s logo: it’s the one chosen', () => {
    const logo = newImage(PAGE, { from: 'logo', path: 'a/b.png', width: 400, height: 200 });
    const framed = frameFilled({ ...logo, inFrame: true }, WIDE);
    expect(framed).not.toHaveProperty('pictureFrom');
  });

  it('is swapped in a drawing under the same id, on whichever page it’s on', () => {
    const frame = newFrame(PAGE, 'rect');
    const doc = withLayers(blankDoc(), [newShape(PAGE, 'rect', '#000000'), frame]);
    const next = withLayerReplaced(doc, frame.id, frameFilled(frame, WIDE));
    expect(next.pages[0]!.layers.map((l) => l.kind)).toEqual(['shape', 'image']);
    expect(next.pages[0]!.layers[1]!.id).toBe(frame.id);
    expect(withLayerReplaced(doc, 'nope', frame)).toEqual(doc);
  });
});

describe('what a frame shows of its picture', () => {
  it('as much of the picture as fits the frame’s shape, about its middle, so it’s never stretched', () => {
    // A wide photo in a square frame: the middle square.
    expect(frameShows(WIDE, 1)).toEqual({ x: 0.25, y: 0, width: 0.5, height: 1 });
    // A tall photo in a wide frame: a band across its middle.
    const band = frameShows(TALL, 2);
    expect(band.width).toBe(1);
    expect(band.height).toBeCloseTo(0.25);
    expect(band.y).toBeCloseTo(0.375);
    // The part shown is always the frame's own shape, in the picture's pixels.
    for (const ratio of [0.3, 0.8, 1, 1.5, 4]) {
      const part = frameShows(WIDE, ratio);
      expect((part.width * WIDE.width) / (part.height * WIDE.height)).toBeCloseTo(ratio, 6);
      expect(part.x).toBeGreaterThanOrEqual(0);
      expect(part.x + part.width).toBeLessThanOrEqual(1.000001);
    }
  });

  it('a frame the picture’s own shape shows all of it', () => {
    expect(frameShows(WIDE, 2)).toEqual({ x: 0, y: 0, width: 1, height: 1 });
  });

  it('stays inside the part chosen, and a frame put back to the shape it was shows what it showed', () => {
    const part = { x: 0.5, y: 0.2, width: 0.4, height: 0.4 };
    // That part is 800 by 400 pixels: in a square frame its middle 400 by 400.
    expect(frameShows(WIDE, 1, part)).toEqual({ x: 0.6, y: 0.2, width: 0.2, height: 0.4 });
    // Nothing is kept when a frame changes shape, so there's nothing to drift.
    expect(frameShows(WIDE, 2, part)).toEqual(part);
  });

  it('a part chosen changes only the part: the frame stays the size and the shape it is', () => {
    expect(frameCropped(null)).toEqual({ crop: undefined });
    expect(frameCropped({ x: 0, y: 0, width: 1, height: 1 })).toEqual({ crop: undefined });
    expect(frameCropped({ x: 0.25, y: 0, width: 0.5, height: 1 })).toEqual({
      crop: { x: 0.25, y: 0, width: 0.5, height: 1 },
    });
    // Never past the picture's edge.
    const past = frameCropped({ x: 0.8, y: 0.9, width: 0.5, height: 0.5 }).crop!;
    expect(past.x + past.width).toBeLessThanOrEqual(1.000001);
    expect(past.y + past.height).toBeLessThanOrEqual(1.000001);
    expect(Object.keys(frameCropped(null))).toEqual(['crop']);
  });

  it('a frame is any shape it’s made, unless it’s told to keep the one it has', () => {
    const filled = { ...frameFilled(newFrame(PAGE, 'rect'), WIDE), width: 400, height: 400 };
    expect(keepsShape(filled)).toBe(false);
    expect(sizedTo(filled, { width: 800 })).toEqual({ width: 800 });
    expect(sizedTo(filled, { height: 100 })).toEqual({ height: 100 });
    const held = { ...filled, lockRatio: true };
    expect(keepsShape(held)).toBe(true);
    expect(sizedTo(held, { width: 800 })).toEqual({ width: 800, height: 800 });
    // A plain picture still keeps its own shape, always.
    expect(keepsShape(newImage(PAGE, WIDE))).toBe(true);
  });
});

// ------------------------------------------------------------------------------------------------ photo grids

describe('a photo grid', () => {
  it('fills the page a little in from its edges, its frames an even gap apart', () => {
    const box = gridBoxOn(PAGE);
    expect(box.x).toBeGreaterThan(0);
    expect(box.x * 2 + box.width).toBe(PAGE.width);
    const [a, b] = gridBoxes(photoGrid('two-across')!, box);
    // The outer edges are the grid's own; the gap sits between the two.
    expect(a!.x).toBe(box.x);
    expect(b!.x + b!.width).toBeCloseTo(box.x + box.width, 0);
    expect(a!.width).toBeCloseTo(b!.width, 0);
    const gap = b!.x - (a!.x + a!.width);
    expect(gap).toBeGreaterThan(4);
    // The same gap everywhere, across and down.
    const nine = gridBoxes(photoGrid('nine')!, box);
    expect(nine[1]!.x - (nine[0]!.x + nine[0]!.width)).toBeCloseTo(gap, 0);
    expect(nine[3]!.y - (nine[0]!.y + nine[0]!.height)).toBeCloseTo(gap, 0);
  });

  it('is its frames, empty, in reading order and in one group', () => {
    const cells = newPhotoGrid(PAGE, 'big-left');
    expect(cells).toHaveLength(3);
    expect(cells.every((c) => isEmptyFrame(c) && c.shape === 'rect')).toBe(true);
    expect(new Set(cells.map((c) => c.group)).size).toBe(1);
    expect(cells[0]!.group).toBeTruthy();
    expect(new Set(cells.map((c) => c.id)).size).toBe(3);
    // The big one first, at the left; the two beside it one above the other.
    expect(cells[0]!.width).toBeGreaterThan(cells[1]!.width);
    expect(cells[0]!.x).toBeLessThan(cells[1]!.x);
    expect(cells[1]!.y).toBeLessThan(cells[2]!.y);
    expect(DesignDoc.safeParse(withLayers(blankDoc(), cells)).success).toBe(true);
    // Two grids are two groups.
    expect(newPhotoGrid(PAGE, 'four')[0]!.group).not.toBe(cells[0]!.group);
  });

  it('goes in a box of its own when one is given, and a key nobody knows is no grid', () => {
    const cells = newPhotoGrid(PAGE, 'two-down', { x: 100, y: 100, width: 400, height: 600 });
    expect(cells[0]).toMatchObject({ x: 100, y: 100, width: 400 });
    expect(cells[1]!.y + cells[1]!.height).toBeCloseTo(700, 0);
    expect(newPhotoGrid(PAGE, 'nope')).toEqual([]);
  });

  it('a copy of a grid’s frame is a frame too', () => {
    const [cell] = newPhotoGrid(PAGE, 'four');
    expect(isEmptyFrame(copyOfLayer(cell!, PAGE))).toBe(true);
    expect(isFilledFrame(copyOfLayer(frameFilled(cell!, WIDE), PAGE))).toBe(true);
  });
});

describe('where a chosen picture goes', () => {
  const empty = newFrame(PAGE, 'rect');
  const filled = frameFilled(newFrame(PAGE, 'star'), WIDE);
  const shape = newShape(PAGE, 'rect', '#000000');

  it('in the frame that’s picked, empty or filled', () => {
    expect(frameToFill([empty])).toBe(empty.id);
    expect(frameToFill([filled])).toBe(filled.id);
  });

  it('on the page as a new picture with nothing picked, or anything else', () => {
    expect(frameToFill([])).toBeNull();
    expect(frameToFill([shape])).toBeNull();
    expect(frameToFill([newImage(PAGE, WIDE)])).toBeNull();
    expect(frameToFill([{ ...empty, locked: true }])).toBeNull();
  });

  it('in a picked grid’s next empty frame, in reading order, until it’s full', () => {
    const cells = newPhotoGrid(PAGE, 'three-across');
    expect(frameToFill(cells)).toBe(cells[0]!.id);
    const one = [frameFilled(cells[0]!, WIDE), cells[1]!, cells[2]!];
    expect(frameToFill(one)).toBe(cells[1]!.id);
    const full = cells.map((c) => frameFilled(c, WIDE));
    // Full: the next picture is a new one on the page, never a swap nobody asked for.
    expect(frameToFill(full)).toBeNull();
  });
});

// ------------------------------------------------------------------------------------------------ how it's drawn

interface Drawn {
  readonly what: 'fill' | 'line' | 'clip' | 'picture';
  readonly color?: unknown;
  readonly points?: number;
  readonly part?: readonly number[];
}

/** A pen that writes down what it's asked to do. */
class FakePen {
  readonly drawn: Drawn[] = [];
  private set: Record<string, unknown> = {};
  private points = 0;
  beginPath() {
    this.points = 0;
  }
  closePath() {}
  moveTo() {
    this.points += 1;
  }
  lineTo() {
    this.points += 1;
  }
  bezierCurveTo() {
    this.points += 1;
  }
  arc() {
    this.points += 1;
  }
  ellipse() {
    this.points += 1;
  }
  rect() {
    this.points += 4;
  }
  setAttr(name: string, value: unknown) {
    this.set[name] = value;
  }
  fill() {
    this.drawn.push({ what: 'fill', color: this.set.fillStyle, points: this.points });
  }
  stroke() {
    this.drawn.push({ what: 'line', color: this.set.strokeStyle, points: this.points });
  }
  clip() {
    this.drawn.push({ what: 'clip', points: this.points });
  }
  drawImage(_image: unknown, ...part: number[]) {
    this.drawn.push({ what: 'picture', part });
  }
  fillStrokeShape() {}
}

class FakeNode implements DrawnNode {
  readonly attrs: Record<string, unknown>;
  constructor(
    config: Record<string, unknown>,
    private readonly className = 'Rect',
  ) {
    this.attrs = { ...config };
  }
  setAttrs(attrs: Record<string, unknown>) {
    Object.assign(this.attrs, attrs);
  }
  getAttr(name: string) {
    return this.attrs[name];
  }
  getClassName() {
    return this.className;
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
class FakeImage extends FakeNode {
  constructor(config: Record<string, unknown>) {
    super(config, 'Image');
  }
}
const FAKE = { Rect: FakeNode, Image: FakeImage } as unknown as NodeKit;

/** The pictures a page has: the wide photo, here already, 2000 by 1000. */
const here = (marks: boolean): PictureSource => ({
  srcOf: () => 'wide.jpg',
  have: () => ({ naturalWidth: 2000, naturalHeight: 1000 }) as never,
  load: () => Promise.reject(new Error('already here')),
  ...(marks ? { marks: true } : {}),
});
const coming: PictureSource = {
  srcOf: () => 'wide.jpg',
  have: () => undefined,
  load: () => new Promise(() => undefined),
};

function dressed(l: DesignLayer, pictures: PictureSource = here(false)): FakeNode {
  const node = makeNode(FAKE, l) as FakeNode;
  dressNode(node, l, pictures, () => undefined);
  return node;
}
function drawnBy(node: FakeNode): Drawn[] {
  const pen = new FakePen();
  (node.attrs.sceneFunc as (pen: FakePen, shape: FakeNode) => void)(pen, node);
  return pen.drawn;
}

describe('how a frame is drawn', () => {
  it('an empty frame is its shape in its pale fill, read by its box, whatever shape it is', () => {
    for (const kind of FRAME_STARTERS) {
      const frame = { ...newFrame(PAGE, kind), x: 40, y: 60, width: 300, height: 200 };
      expect(classOf(frame), kind).toBe('Rect');
      const node = dressed(frame);
      expect(nodeBox(node), kind).toMatchObject({ x: 40, y: 60, width: 300, height: 200 });
      const drawn = drawnBy(node);
      expect(drawn, kind).toHaveLength(1);
      expect(drawn[0], kind).toMatchObject({ what: 'fill', color: FRAME_FILL });
      // Picked anywhere in its box.
      expect(typeof node.attrs.hitFunc, kind).toBe('function');
    }
  });

  it('carries a small picture mark on the page being worked on, and never in a file', () => {
    const frame = newFrame(PAGE, 'rect');
    expect(drawnBy(dressed(frame, here(false))).filter((d) => d.what === 'line')).toHaveLength(0);
    const marked = drawnBy(dressed(frame, here(true)));
    expect(marked[0]).toMatchObject({ what: 'fill', color: FRAME_FILL });
    expect(marked.filter((d) => d.what === 'line').length).toBeGreaterThan(0);
  });

  it('a plain shape is drawn as it always was: no frame’s drawing on it', () => {
    const node = dressed(newShape(PAGE, 'rect', '#2d69d8'));
    expect(node.attrs.sceneFunc).toBeUndefined();
    expect(node.attrs.fill).toBe('#2d69d8');
  });

  it('a filled frame draws the part of its picture that fits, inside its shape, across its whole box', () => {
    const filled = { ...frameFilled(newFrame(PAGE, 'star'), WIDE), width: 300, height: 300 };
    expect(classOf(filled)).toBe('Image');
    const drawn = drawnBy(dressed(filled));
    expect(drawn.map((d) => d.what)).toEqual(['clip', 'picture']);
    // The middle 1000 by 1000 of the photo, onto the 300 by 300 box.
    expect(drawn[1]!.part).toEqual([500, 0, 1000, 1000, 0, 0, 300, 300]);
    // Made wider, it shows more of the photo and stretches nothing.
    const wide = drawnBy(dressed({ ...filled, width: 600 }));
    expect(wide[1]!.part).toEqual([0, 0, 2000, 1000, 0, 0, 600, 300]);
  });

  it('a part chosen is the part drawn', () => {
    const filled = {
      ...frameFilled(newFrame(PAGE, 'rect'), WIDE),
      width: 200,
      height: 200,
      crop: { x: 0, y: 0, width: 0.5, height: 1 },
    };
    expect(drawnBy(dressed(filled))[1]!.part).toEqual([0, 0, 1000, 1000, 0, 0, 200, 200]);
  });

  it('a filled frame whose picture hasn’t come yet is the pale place it will fill', () => {
    const filled = frameFilled(newFrame(PAGE, 'ellipse'), WIDE);
    const drawn = drawnBy(dressed(filled, coming));
    expect(drawn).toEqual([{ what: 'fill', color: FRAME_FILL, points: 1 }]);
  });

  it('a plain picture can be cut to a drawn shape too, and still shows the part it’s cropped to', () => {
    const picture: ImageLayer = { ...newImage(PAGE, WIDE), frame: 'heart' };
    const drawn = drawnBy(dressed(picture));
    expect(drawn.map((d) => d.what)).toEqual(['clip', 'picture']);
    expect(drawn[0]!.points).toBeGreaterThan(3);
    // A plain box is the engine's own picture, as before.
    expect(dressed(newImage(PAGE, WIDE)).attrs.sceneFunc).toBeUndefined();
  });
});

// ------------------------------------------------------------------------------------------------ other sizes, email

describe('a copy in another size', () => {
  it('a frame that reached the page’s edges still does, and its picture isn’t cropped for it', () => {
    const story = pageSizeOf(DESIGN_SIZES.find((s) => s.key === 'story')!);
    const filled: ImageLayer = {
      ...frameFilled(newFrame(PAGE, 'rect'), WIDE),
      x: 0,
      y: 0,
      width: PAGE.width,
      height: PAGE.height,
    };
    const doc = withLayers(blankDoc(), [filled]);
    const [made] = resizedDoc(doc, PAGE, story).pages[0]!.layers as ImageLayer[];
    expect(made).toMatchObject({ x: 0, y: 0, width: story.width, height: story.height });
    expect(made!.inFrame).toBe(true);
    // Nothing is worked out for the new shape: the frame shows what fits it when it's drawn.
    expect(made!.crop).toBeUndefined();
  });
});

describe('Make it an email', () => {
  it('keeps a picture in a frame as part of a picture: an email would show it whole and stretched', () => {
    const l = { ...frameFilled(newFrame(PAGE, 'rect'), WIDE), id: 'aaaaaaaa01' };
    const made = emailFromDesign({
      doc: { v: 1, pages: [{ id: 'pppppppp01', background: '#ffffff', layers: [l] }] },
      page: { width: 816, height: 1056 },
      boxes: { aaaaaaaa01: { x: l.x, y: l.y, width: l.width, height: l.height } },
      workspaceId: '11111111-2222-4333-8444-555555555555',
    });
    expect(made.slices).toHaveLength(1);
  });

  it('an empty frame is a picture of the page too, never a band of color or a button', () => {
    // As wide as the page: a plain box this wide would be a band behind the rows it reaches.
    const wide: ShapeLayer = {
      ...newFrame(PAGE, 'rect'),
      id: 'aaaaaaaa01',
      x: 0,
      y: 100,
      width: PAGE.width,
      height: 300,
    };
    const one = emailFromDesign({
      doc: { v: 1, pages: [{ id: 'pppppppp01', background: '#ffffff', layers: [wide] }] },
      page: PAGE,
      boxes: { aaaaaaaa01: { x: wide.x, y: wide.y, width: wide.width, height: wide.height } },
      workspaceId: '11111111-2222-4333-8444-555555555555',
    });
    expect(one.slices).toHaveLength(1);
    // The same box, not a frame, is only a band: nothing is drawn for it.
    const { forPicture: _forPicture, ...plain } = wide;
    const band = emailFromDesign({
      doc: { v: 1, pages: [{ id: 'pppppppp01', background: '#ffffff', layers: [plain] }] },
      page: PAGE,
      boxes: { aaaaaaaa01: { x: wide.x, y: wide.y, width: wide.width, height: wide.height } },
      workspaceId: '11111111-2222-4333-8444-555555555555',
    });
    expect(band.slices).toHaveLength(0);
    expect(one.buttons).toHaveLength(0);
  });
});

// ------------------------------------------------------------------------------------------------ the Assistant

describe('the Assistant’s steps', () => {
  const WIDE_ID = '11111111-1111-4111-8111-111111111111';
  const TALL_ID = '22222222-2222-4222-8222-222222222222';
  const ctx = (): StepsContext => ({
    page: PAGE,
    kit: { color: '#e2572b', font: 'Poppins', logo: null },
    pictures: new Map([
      [WIDE_ID, WIDE],
      [TALL_ID, TALL],
    ]),
  });
  const PHOTO = {
    id: 'abc123',
    url: 'https://images.unsplash.com/photo-123?ixid=abc',
    width: 4000,
    height: 3000,
    by: 'Sam Lee',
    byLink: 'https://unsplash.com/@samlee',
  };
  const step = (s: DesignStep): DesignStep => s;
  const things = (doc: DesignDoc): DesignLayer[] => doc.pages.flatMap((p) => p.layers);
  const thing = (doc: DesignDoc, id: string): DesignLayer => things(doc).find((l) => l.id === id)!;
  const refused = (run: () => unknown): string => {
    try {
      run();
    } catch (err) {
      if (err instanceof StepRefused) return err.message;
      throw err;
    }
    throw new Error('not refused');
  };
  const emptyFrame = (shape: NonNullable<DesignStep['shape']> = 'rect') => {
    const done = applySteps(blankDoc(), ctx(), [step({ do: 'add_frame', shape })]);
    return { doc: done.doc, id: done.added[0]!.thingId! };
  };

  it('take a frame and a grid, and the step’s own words name every grid', () => {
    const ok = (s: Record<string, unknown>) => DesignStepSchema.safeParse(s).success;
    expect(ok({ do: 'add_frame', shape: 'star', pictureId: WIDE_ID })).toBe(true);
    expect(ok({ do: 'add_grid', grid: 'four', pictureIds: [WIDE_ID, TALL_ID] })).toBe(true);
    expect(ok({ do: 'add_grid', grid: 'seven' })).toBe(false);
    expect(ok({ do: 'change', thingId: 'x', takeOut: true })).toBe(true);
    expect(ok({ do: 'change', thingId: 'x', frame: 'heart' })).toBe(true);
    const said = DesignStepSchema.shape.grid.description ?? '';
    for (const g of PHOTO_GRIDS) expect(said, g.key).toContain(g.key);
  });

  it('add an empty frame, and say so', () => {
    const done = applySteps(blankDoc(), ctx(), [step({ do: 'add_frame', shape: 'ellipse' })]);
    expect(done.said).toEqual(['Add a circle frame']);
    const l = thing(done.doc, done.added[0]!.thingId!);
    expect(isEmptyFrame(l)).toBe(true);
    expect(l).toMatchObject({ shape: 'ellipse', fill: FRAME_FILL });
    // Left out, it's a box.
    expect(applySteps(blankDoc(), ctx(), [step({ do: 'add_frame' })]).said).toEqual([
      'Add a box frame',
    ]);
  });

  it('add a frame with one of Your pictures or a free photo in it at once, where the step says', () => {
    const done = applySteps(blankDoc(), ctx(), [
      step({ do: 'add_frame', shape: 'star', pictureId: WIDE_ID, x: 10, y: 20, width: 300 }),
      step({ do: 'add_frame', shape: 'rect', photo: PHOTO, page: 1 }),
    ]);
    expect(done.said).toEqual([
      'Add a star frame with a picture in it',
      'Add a box frame with a picture in it',
    ]);
    const star = thing(done.doc, done.added[0]!.thingId!) as ImageLayer;
    expect(star).toMatchObject({ kind: 'image', inFrame: true, frame: 'star', x: 10, y: 20 });
    expect(star.picture).toEqual(WIDE);
    expect(star.width).toBe(300);
    const photo = thing(done.doc, done.added[1]!.thingId!) as ImageLayer;
    expect(photo.picture).toMatchObject({ from: 'stock', id: 'abc123', by: 'Sam Lee' });
    expect(photo.inFrame).toBe(true);
    expect(DesignDoc.safeParse(done.doc).success).toBe(true);
  });

  it('refuse a frame that’s a line, a picture that isn’t there, and a color on an empty frame', () => {
    expect(
      refused(() => applySteps(blankDoc(), ctx(), [step({ do: 'add_frame', shape: 'line' })])),
    ).toContain('can’t be a line');
    expect(
      refused(() =>
        applySteps(blankDoc(), ctx(), [
          step({ do: 'add_frame', pictureId: '33333333-3333-4333-8333-333333333333' }),
        ]),
      ),
    ).toContain('isn’t in Your pictures');
    const { doc, id } = emptyFrame();
    const why = refused(() =>
      applySteps(doc, ctx(), [step({ do: 'change', thingId: id, color: 'brand' })]),
    );
    expect(why).toContain('empty frame');
    expect(why).toContain('Put a picture in it');
    expect(
      refused(() => applySteps(doc, ctx(), [step({ do: 'change', thingId: id, fill: 'none' })])),
    ).toContain('empty frame');
  });

  it('put a picture in an empty frame: the same thing, where it was, now a picture', () => {
    const { doc, id } = emptyFrame('ellipse');
    const was = thing(doc, id) as ShapeLayer;
    const done = applySteps(doc, ctx(), [step({ do: 'change', thingId: id, pictureId: WIDE_ID })]);
    expect(done.said).toEqual(['Change “Empty frame”: its picture']);
    const now = thing(done.doc, id) as ImageLayer;
    expect(now).toMatchObject({ kind: 'image', inFrame: true, frame: 'oval', picture: WIDE });
    expect(now).toMatchObject({ x: was.x, y: was.y, width: was.width, height: was.height });
    expect(things(done.doc)).toHaveLength(1);
    // A free photo goes in the same way.
    const photo = applySteps(doc, ctx(), [step({ do: 'change', thingId: id, photo: PHOTO })]);
    expect((thing(photo.doc, id) as ImageLayer).picture.from).toBe('stock');
  });

  it('swap a frame’s picture and keep its box, where a plain picture takes the new one’s shape', () => {
    const { doc, id } = emptyFrame();
    const filled = applySteps(doc, ctx(), [
      step({ do: 'change', thingId: id, pictureId: WIDE_ID, width: 400, height: 400 }),
    ]);
    const swapped = applySteps(filled.doc, ctx(), [
      step({ do: 'change', thingId: id, pictureId: TALL_ID }),
    ]);
    expect(thing(swapped.doc, id)).toMatchObject({ width: 400, height: 400, picture: TALL });
    const plain = applySteps(blankDoc(), ctx(), [
      step({ do: 'add_picture', pictureId: WIDE_ID, width: 400 }),
    ]);
    const plainId = plain.added[0]!.thingId!;
    const other = applySteps(plain.doc, ctx(), [
      step({ do: 'change', thingId: plainId, pictureId: TALL_ID }),
    ]);
    expect(thing(other.doc, plainId)).toMatchObject({ width: 400, height: 800 });
  });

  it('take a picture out and leave the empty frame, and refuse when there’s none to take', () => {
    const { doc, id } = emptyFrame('star');
    const filled = applySteps(doc, ctx(), [
      step({ do: 'change', thingId: id, pictureId: WIDE_ID }),
    ]);
    const done = applySteps(filled.doc, ctx(), [
      step({ do: 'change', thingId: id, takeOut: true }),
    ]);
    expect(done.said).toEqual(['Change “Picture”: its picture, taken out']);
    expect(thing(done.doc, id)).toEqual(thing(doc, id));
    expect(
      refused(() => applySteps(doc, ctx(), [step({ do: 'change', thingId: id, takeOut: true })])),
    ).toContain('empty already');
    const box = applySteps(blankDoc(), ctx(), [step({ do: 'add_shape', shape: 'rect' })]);
    expect(
      refused(() =>
        applySteps(box.doc, ctx(), [
          step({ do: 'change', thingId: box.added[0]!.thingId!, takeOut: true }),
        ]),
      ),
    ).toContain('isn’t a frame with a picture in it');
  });

  it('make a frame any shape, hold it to the one it has, and show it from its middle again', () => {
    const { doc, id } = emptyFrame();
    const filled = applySteps(doc, ctx(), [
      step({ do: 'change', thingId: id, pictureId: WIDE_ID, width: 400, height: 400 }),
    ]).doc;
    // Free: each side as said.
    const wide = applySteps(filled, ctx(), [step({ do: 'change', thingId: id, width: 800 })]);
    expect(thing(wide.doc, id)).toMatchObject({ width: 800, height: 400 });
    // Held: the other side follows.
    const held = applySteps(filled, ctx(), [
      step({ do: 'change', thingId: id, lockRatio: true, width: 800 }),
    ]);
    expect(thing(held.doc, id)).toMatchObject({ width: 800, height: 800, lockRatio: true });
    expect(JSON.stringify(outlineOf(held.doc))).toContain('"ratio"');
    // Its part: only "whole", since the frame's own sides decide its shape.
    expect(
      refused(() =>
        applySteps(filled, ctx(), [step({ do: 'change', thingId: id, crop: 'square' })]),
      ),
    ).toContain('as much of itself as fits');
    const cropped = applySteps(filled, ctx(), [step({ do: 'change', thingId: id, crop: 'whole' })]);
    expect(thing(cropped.doc, id)).toMatchObject({ width: 400, height: 400 });
    expect((thing(cropped.doc, id) as ImageLayer).crop).toBeUndefined();
  });

  it('change the shape a frame is, empty or filled, and cut a plain picture to a drawn shape', () => {
    const { doc, id } = emptyFrame('rounded');
    const star = applySteps(doc, ctx(), [step({ do: 'change', thingId: id, frame: 'star' })]);
    expect(thing(star.doc, id)).toMatchObject({ shape: 'star', radius: 0, forPicture: true });
    const filled = applySteps(star.doc, ctx(), [
      step({ do: 'change', thingId: id, pictureId: WIDE_ID }),
    ]);
    expect((thing(filled.doc, id) as ImageLayer).frame).toBe('star');
    const box = applySteps(filled.doc, ctx(), [step({ do: 'change', thingId: id, frame: 'box' })]);
    expect((thing(box.doc, id) as ImageLayer).frame).toBeUndefined();
    expect((thing(box.doc, id) as ImageLayer).inFrame).toBe(true);
    const plain = applySteps(blankDoc(), ctx(), [
      step({ do: 'add_picture', pictureId: WIDE_ID, frame: 'heart' }),
    ]);
    const heart = thing(plain.doc, plain.added[0]!.thingId!) as ImageLayer;
    expect(heart.frame).toBe('heart');
    expect(heart.inFrame).toBeUndefined();
    expect(DesignDoc.safeParse(plain.doc).success).toBe(true);
  });

  it('copy a frame with another picture in the copy', () => {
    const { doc, id } = emptyFrame();
    const done = applySteps(doc, ctx(), [step({ do: 'copy', thingId: id, pictureId: TALL_ID })]);
    expect(isEmptyFrame(thing(done.doc, id))).toBe(true);
    const copy = thing(done.doc, done.added[0]!.thingId!) as ImageLayer;
    expect(copy).toMatchObject({ kind: 'image', inFrame: true, picture: TALL });
    expect(copy.id).not.toBe(id);
  });

  it('add a photo grid: its frames grouped, in reading order, each one told of', () => {
    const done = applySteps(blankDoc(), ctx(), [step({ do: 'add_grid', grid: 'big-left' })]);
    expect(done.said).toEqual(['Add a photo grid: one big, two beside it']);
    expect(done.added).toHaveLength(3);
    const cells = done.added.map((a) => thing(done.doc, a.thingId!));
    expect(cells.every(isEmptyFrame)).toBe(true);
    expect(new Set(cells.map((c) => c.group)).size).toBe(1);
    // In the drawing in the order they were made, so the first is the first to fill.
    expect(things(done.doc).map((l) => l.id)).toEqual(cells.map((c) => c.id));
    expect(DesignDoc.safeParse(done.doc).success).toBe(true);
  });

  it('fill a grid as it’s added: Your pictures first, then free photos, frames left over empty', () => {
    const done = applySteps(blankDoc(), ctx(), [
      step({ do: 'add_grid', grid: 'four', pictureIds: [WIDE_ID, TALL_ID], photos: [PHOTO] }),
    ]);
    expect(done.said).toEqual(['Add a photo grid with 3 pictures in it: four']);
    const cells = done.added.map((a) => thing(done.doc, a.thingId!));
    expect((cells[0] as ImageLayer).picture).toEqual(WIDE);
    expect((cells[1] as ImageLayer).picture).toEqual(TALL);
    expect((cells[2] as ImageLayer).picture.from).toBe('stock');
    expect(isEmptyFrame(cells[3])).toBe(true);
    expect(new Set(cells.map((c) => c.group)).size).toBe(1);
    expect(
      pictureIdsIn([step({ do: 'add_grid', grid: 'four', pictureIds: [WIDE_ID, TALL_ID] })]),
    ).toEqual([WIDE_ID, TALL_ID]);
  });

  it('refuse a grid nobody named, more pictures than frames, and one the page has no room for', () => {
    const none = refused(() => applySteps(blankDoc(), ctx(), [step({ do: 'add_grid' })]));
    expect(none).toContain('two-across');
    expect(none).toContain('nine');
    expect(
      refused(() =>
        applySteps(blankDoc(), ctx(), [
          step({ do: 'add_grid', grid: 'two-across', pictureIds: [WIDE_ID, TALL_ID, WIDE_ID] }),
        ]),
      ),
    ).toContain('has 2 frames');
    let doc = blankDoc();
    for (let i = 0; i < 22; i += 1)
      doc = applySteps(doc, ctx(), [step({ do: 'add_grid', grid: 'nine' })]).doc;
    expect(things(doc).length).toBe(198);
    // Room for two more things, and this grid is three.
    expect(
      refused(() => applySteps(doc, ctx(), [step({ do: 'add_grid', grid: 'three-across' })])),
    ).toContain('holds up to');
    // The drawing given is never changed by a change that's refused.
    expect(things(doc).length).toBe(198);
    expect(
      applySteps(doc, ctx(), [step({ do: 'add_grid', grid: 'two-across' })]).added,
    ).toHaveLength(2);
  });

  it('put a grid in a box of its own, round its corners, and send it behind the rest as one', () => {
    const start = applySteps(blankDoc(), ctx(), [step({ do: 'add_words', text: 'Our work' })]);
    const done = applySteps(start.doc, ctx(), [
      step({
        do: 'add_grid',
        grid: 'two-across',
        x: 100,
        y: 200,
        width: 600,
        height: 300,
        radius: 24,
        order: 'toBack',
      }),
    ]);
    const cells = done.added.map((a) => thing(done.doc, a.thingId!));
    expect(cells[0]).toMatchObject({ x: 100, y: 200, height: 300, radius: 24 });
    expect(cells[1]!.x + cells[1]!.width).toBeCloseTo(700, 0);
    // Behind the words, and still first before second.
    expect(things(done.doc).map((l) => l.id)).toEqual([
      cells[0]!.id,
      cells[1]!.id,
      start.added[0]!.thingId,
    ]);
    // A corner said alone leaves the grid running to the far edges, the same way in.
    const corner = applySteps(blankDoc(), ctx(), [
      step({ do: 'add_grid', grid: 'two-down', x: 300, y: 400 }),
    ]);
    const last = thing(corner.doc, corner.added[1]!.thingId!) as ShapeLayer;
    const edge = gridBoxOn(PAGE).x;
    expect(last.x + last.width).toBeCloseTo(PAGE.width - edge, 0);
    expect(last.y + last.height).toBeCloseTo(PAGE.height - edge, 0);
  });

  it('read a frame for what it is: empty or filled, and the shape it’s cut to', () => {
    const { doc, id } = emptyFrame('heart');
    const empty = outlineOf(doc)[0]!.things[0]!;
    expect(empty).toMatchObject({ id, is: 'frame', frame: 'heart', empty: true });
    expect(empty).not.toHaveProperty('color');
    const filled = applySteps(doc, ctx(), [step({ do: 'change', thingId: id, photo: PHOTO })]);
    const read = outlineOf(filled.doc)[0]!.things[0]!;
    expect(read).toMatchObject({ id, is: 'photo', inFrame: true, frame: 'heart', by: 'Sam Lee' });
    // A box frame says so, where a plain picture in its box says nothing.
    const box = applySteps(blankDoc(), ctx(), [step({ do: 'add_frame', pictureId: WIDE_ID })]);
    expect(outlineOf(box.doc)[0]!.things[0]).toMatchObject({ inFrame: true, frame: 'box' });
    const plain = applySteps(blankDoc(), ctx(), [step({ do: 'add_picture', pictureId: WIDE_ID })]);
    expect(outlineOf(plain.doc)[0]!.things[0]).not.toHaveProperty('frame');
    // A grid's frames read as one group.
    const grid = applySteps(blankDoc(), ctx(), [step({ do: 'add_grid', grid: 'four' })]);
    const groups = outlineOf(grid.doc)[0]!.things.map((t) => t.group);
    expect(new Set(groups).size).toBe(1);
    expect(groups[0]).toBeTruthy();
  });
});
