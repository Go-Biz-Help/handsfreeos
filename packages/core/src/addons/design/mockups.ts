/**
 * A design shown on a product (docs/designstudio.md, "On a product"): a page of a design on a T-shirt, a mug, a yard
 * sign, a truck door and the rest, so a customer sees what it could look like before anything is printed.
 *
 * Every product is drawn here, by hand, with a canvas's own pen: its shape, its shading and the room it stands in.
 * Nothing is brought in, and no picture of a real product is used. The editor's window and the worker both draw
 * from this one list, so a picture saved by the Assistant matches the one a person downloads.
 *
 * A product's key is said to the Assistant and kept in what the worker is asked for: never rename or reuse one. A
 * new product goes at the end. Pure and browser-safe: it's handed a canvas to draw on and the page as a picture, and
 * never reads a drawing.
 */
import { mixColors } from '../../look/colour';

// ------------------------------------------------------------------------------------------------ the pen

/** A fade between colors, as a canvas makes one. */
export interface MockupFade {
  addColorStop(at: number, color: string): void;
}

/** The part of a canvas's 2D pen a product is drawn with. A browser's and the worker's both are one. */
export interface MockupPen {
  save(): void;
  restore(): void;
  beginPath(): void;
  closePath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  bezierCurveTo(ax: number, ay: number, bx: number, by: number, x: number, y: number): void;
  quadraticCurveTo(ax: number, ay: number, x: number, y: number): void;
  ellipse(
    x: number,
    y: number,
    rx: number,
    ry: number,
    turn: number,
    from: number,
    to: number,
    backward?: boolean,
  ): void;
  rect(x: number, y: number, w: number, h: number): void;
  fill(): void;
  stroke(): void;
  clip(): void;
  fillRect(x: number, y: number, w: number, h: number): void;
  translate(x: number, y: number): void;
  scale(x: number, y: number): void;
  rotate(by: number): void;
  transform(a: number, b: number, c: number, d: number, e: number, f: number): void;
  drawImage(picture: never, ...at: number[]): void;
  createLinearGradient(x0: number, y0: number, x1: number, y1: number): MockupFade;
  createRadialGradient(
    x0: number,
    y0: number,
    r0: number,
    x1: number,
    y1: number,
    r1: number,
  ): MockupFade;
  fillStyle: unknown;
  strokeStyle: unknown;
  lineWidth: number;
  lineCap: string;
  lineJoin: string;
  globalAlpha: number;
  globalCompositeOperation: string;
  shadowColor: string;
  shadowBlur: number;
  shadowOffsetX: number;
  shadowOffsetY: number;
  imageSmoothingEnabled: boolean;
}

// ------------------------------------------------------------------------------------------------ the list

export const MOCKUP_KEYS = [
  'shirt',
  'mug',
  'yard-sign',
  'truck-door',
  'tote',
  'poster',
  'cards',
] as const;
export type MockupKey = (typeof MOCKUP_KEYS)[number];

/** Every mockup is drawn on a scene this size, then scaled to the picture asked for. */
export const MOCKUP_WIDE = 1600;
export const MOCKUP_TALL = 1200;

/** How much of its place on the product a design takes, in percent. */
export const MOCKUP_SIZE_LEAST = 30;
export const MOCKUP_SIZE_MOST = 100;

export interface Mockup {
  readonly key: MockupKey;
  /** What a person calls it, on its tile. */
  readonly name: string;
  /** Where a design is when it's shown on it, after the design's name: "Spring flyer on a mug". */
  readonly on: string;
  /** What its color is called: "Shirt color". */
  readonly colorLabel: string;
  /** The color it's drawn in until one is picked. */
  readonly color: string;
  /**
   * Where the design goes on it. `fill`: the product takes the design's own shape, as a sign or a card does, and the
   * design covers it. Otherwise the design sits whole inside a part of the product.
   */
  readonly fill: boolean;
  /** How much of its place a design takes until a size is picked, in percent. */
  readonly size: number;
}

export const MOCKUPS: readonly Mockup[] = [
  {
    key: 'shirt',
    name: 'T-shirt',
    on: 'on a T-shirt',
    colorLabel: 'Shirt color',
    color: '#ffffff',
    fill: false,
    size: 85,
  },
  {
    key: 'mug',
    name: 'Mug',
    on: 'on a mug',
    colorLabel: 'Mug color',
    color: '#ffffff',
    fill: false,
    size: 85,
  },
  {
    key: 'yard-sign',
    name: 'Yard sign',
    on: 'on a yard sign',
    colorLabel: 'Sign color',
    color: '#ffffff',
    fill: true,
    size: 100,
  },
  {
    key: 'truck-door',
    name: 'Truck door',
    on: 'on a truck door',
    colorLabel: 'Truck color',
    color: '#ffffff',
    fill: false,
    size: 85,
  },
  {
    key: 'tote',
    name: 'Tote bag',
    on: 'on a tote bag',
    colorLabel: 'Bag color',
    color: '#efe6d2',
    fill: false,
    size: 85,
  },
  {
    key: 'poster',
    name: 'Framed poster',
    on: 'in a frame',
    colorLabel: 'Frame color',
    color: '#1c1d21',
    fill: true,
    size: 88,
  },
  {
    key: 'cards',
    name: 'Business cards',
    on: 'on business cards',
    colorLabel: 'Card color',
    color: '#ffffff',
    fill: true,
    size: 100,
  },
];

export const mockupOf = (key: string): Mockup | undefined => MOCKUPS.find((m) => m.key === key);

/** What a mockup is called: "Spring flyer on a mug". */
export const mockupName = (design: string, product: MockupKey): string =>
  `${design} ${mockupOf(product)?.on ?? ''}`.trim();

const HEX = /^#[0-9a-f]{6}$/i;

/** What a mockup is asked for with: which product, its color, and how big the design is on it. */
export interface MockupAsk {
  readonly product: MockupKey;
  /** #rrggbb. Left out, or not a color: the product's own. */
  readonly color?: string | undefined;
  /** 30 to 100. Left out: the product's usual. */
  readonly size?: number | undefined;
}

/** An ask with every part said: the product's own color and the usual size where none was. */
export function tidyMockup(ask: MockupAsk): Required<MockupAsk> {
  const product = mockupOf(ask.product) ?? MOCKUPS[0]!;
  const size = Number.isFinite(ask.size) ? Math.round(ask.size!) : product.size;
  return {
    product: product.key,
    color: ask.color && HEX.test(ask.color) ? ask.color.toLowerCase() : product.color,
    size: Math.max(MOCKUP_SIZE_LEAST, Math.min(MOCKUP_SIZE_MOST, size)),
  };
}

// ------------------------------------------------------------------------------------------------ small tools

const BLACK = '#000000';
const WHITE = '#ffffff';
const TAU = Math.PI * 2;

const ink = (alpha: number) => `rgba(0,0,0,${alpha})`;
const light = (alpha: number) => `rgba(255,255,255,${alpha})`;
const darker = (hex: string, by: number) => mixColors(hex, BLACK, by);
const lighter = (hex: string, by: number) => mixColors(hex, WHITE, by);

/** How light a color is, 0 to 1. */
function lightness(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
}

/** Adds an outline to the pen's path: M, L, C, Q and Z with their numbers, as an SVG path says them. */
function trace(pen: MockupPen, path: string): void {
  const parts = path.trim().split(/[\s,]+/);
  let i = 0;
  const n = () => Number(parts[i++]);
  while (i < parts.length) {
    const c = parts[i++];
    if (c === 'M') pen.moveTo(n(), n());
    else if (c === 'L') pen.lineTo(n(), n());
    else if (c === 'C') pen.bezierCurveTo(n(), n(), n(), n(), n(), n());
    else if (c === 'Q') pen.quadraticCurveTo(n(), n(), n(), n());
    else if (c === 'Z') pen.closePath();
  }
}

function fillPath(pen: MockupPen, path: string, style: unknown): void {
  pen.beginPath();
  trace(pen, path);
  pen.fillStyle = style;
  pen.fill();
}

function strokePath(pen: MockupPen, path: string, style: unknown, width: number): void {
  pen.beginPath();
  trace(pen, path);
  pen.strokeStyle = style;
  pen.lineWidth = width;
  pen.stroke();
}

function across(
  pen: MockupPen,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  stops: readonly (readonly [number, string])[],
): MockupFade {
  const fade = pen.createLinearGradient(x0, y0, x1, y1);
  for (const [at, color] of stops) fade.addColorStop(at, color);
  return fade;
}

/** A soft spot that fades to nothing at its edge: a shadow on the floor, a fold, a shine. */
function soft(
  pen: MockupPen,
  x: number,
  y: number,
  rx: number,
  ry: number,
  color: (alpha: number) => string,
  alpha: number,
  turn = 0,
): void {
  pen.save();
  pen.translate(x, y);
  pen.rotate(turn);
  pen.scale(1, ry / rx);
  const fade = pen.createRadialGradient(0, 0, 0, 0, 0, rx);
  fade.addColorStop(0, color(alpha));
  fade.addColorStop(0.6, color(alpha * 0.45));
  fade.addColorStop(1, color(0));
  pen.fillStyle = fade;
  pen.beginPath();
  pen.ellipse(0, 0, rx, rx, 0, 0, TAU);
  pen.fill();
  pen.restore();
}

function roundRect(pen: MockupPen, x: number, y: number, w: number, h: number, r: number): void {
  const k = Math.min(r, w / 2, h / 2);
  pen.moveTo(x + k, y);
  pen.lineTo(x + w - k, y);
  pen.quadraticCurveTo(x + w, y, x + w, y + k);
  pen.lineTo(x + w, y + h - k);
  pen.quadraticCurveTo(x + w, y + h, x + w - k, y + h);
  pen.lineTo(x + k, y + h);
  pen.quadraticCurveTo(x, y + h, x, y + h - k);
  pen.lineTo(x, y + k);
  pen.quadraticCurveTo(x, y, x + k, y);
  pen.closePath();
}

/** The room a product stands in: a wall that fades down to a floor or a table. */
function room(pen: MockupPen, wall: string, floor: string, at: number): void {
  pen.fillStyle = across(pen, 0, 0, 0, at, [
    [0, lighter(wall, 0.25)],
    [1, wall],
  ]);
  pen.fillRect(0, 0, MOCKUP_WIDE, at);
  pen.fillStyle = across(pen, 0, at, 0, MOCKUP_TALL, [
    [0, darker(floor, 0.06)],
    [0.15, floor],
    [1, lighter(floor, 0.12)],
  ]);
  pen.fillRect(0, at, MOCKUP_WIDE, MOCKUP_TALL - at);
}

// ------------------------------------------------------------------------------------------------ where the design goes

/** A box in the scene. */
export interface MockupBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** A shape kept between two others: how wide a product is for how tall, at its widest and its narrowest. */
const kept = (ratio: number, least: number, most: number) => Math.max(least, Math.min(most, ratio));

/** The biggest box of a shape (`ratio`: wide for tall) that fits in another, in its middle. */
function fitted(into: MockupBox, ratio: number, part = 1, top = false): MockupBox {
  const wide = Math.min(into.width, into.height * ratio) * part;
  const tall = wide / ratio;
  return {
    x: into.x + (into.width - wide) / 2,
    y: top ? into.y : into.y + (into.height - tall) / 2,
    width: wide,
    height: tall,
  };
}

/** The part of each product a design may take, at its biggest. */
const PLACES: Readonly<Record<MockupKey, MockupBox>> = {
  shirt: { x: 600, y: 340, width: 400, height: 520 },
  // Unrolled from the mug: how far round it, by how far down it.
  mug: { x: 0, y: 418, width: 520, height: 400 },
  'yard-sign': { x: 330, y: 170, width: 940, height: 640 },
  'truck-door': { x: 540, y: 590, width: 520, height: 350 },
  tote: { x: 570, y: 520, width: 460, height: 500 },
  poster: { x: 350, y: 110, width: 900, height: 800 },
  cards: { x: 330, y: 250, width: 940, height: 640 },
};

/** The mug, seen a little from above: its middle, how wide it is, and the rings of its top and its foot. */
const MUG = { x: 770, r: 285, top: 318, foot: 905, ringTop: 46, ringFoot: 56 } as const;

/**
 * Where a design lands on a product, for a design `wide` by `tall`: the box it takes in the scene, and for a product
 * that takes the design's own shape, the product's box too. On the mug the box is unrolled: `x` is how far round
 * from its middle.
 */
export function mockupPlace(
  ask: MockupAsk,
  wide: number,
  tall: number,
): { readonly design: MockupBox; readonly product: MockupBox | null } {
  const { product, size } = tidyMockup(ask);
  const ratio = wide > 0 && tall > 0 ? wide / tall : 1;
  const part = size / 100;
  const place = PLACES[product];
  if (product === 'yard-sign' || product === 'poster' || product === 'cards') {
    // The product is the design's own shape, within what such a thing is really made as.
    const shape =
      product === 'yard-sign'
        ? kept(ratio, 1, 2)
        : product === 'poster'
          ? kept(ratio, 0.56, 1.78)
          : kept(ratio, 1.4, 2);
    const body = fitted(place, shape);
    // A design of another shape sits whole on it, the product's color around it.
    return { design: fitted(body, ratio, part), product: body };
  }
  if (product === 'mug') {
    const box = fitted({ ...place, x: -place.width / 2 }, ratio, part);
    return { design: box, product: null };
  }
  return { design: fitted(place, ratio, part, product === 'shirt'), product: null };
}

/**
 * How many pixels the page should be drawn at on its longer side, for a mockup `scale` times the scene: about twice
 * what it takes there, so it stays sharp without being drawn bigger than anyone sees.
 */
export function mockupPictureSide(
  ask: MockupAsk,
  wide: number,
  tall: number,
  scale: number,
): number {
  const { design } = mockupPlace(ask, wide, tall);
  return Math.max(64, Math.ceil(Math.max(design.width, design.height) * scale * 2));
}

// ------------------------------------------------------------------------------------------------ the design, put on

interface Picture {
  readonly source: unknown;
  readonly width: number;
  readonly height: number;
}

const draw = (pen: MockupPen, picture: Picture, ...at: number[]) =>
  pen.drawImage(picture.source as never, ...at);

/** The design flat in a box. */
function flat(pen: MockupPen, picture: Picture, box: MockupBox): void {
  draw(pen, picture, 0, 0, picture.width, picture.height, box.x, box.y, box.width, box.height);
}

/** A point on the mug's front: `round` is how far round it from its middle, `down` how far down from the scene's top. */
function onMug(round: number, down: number): readonly [number, number] {
  const angle = round / MUG.r;
  const t = (down - MUG.top) / (MUG.foot - MUG.top);
  const ring = MUG.ringTop + (MUG.ringFoot - MUG.ringTop) * t;
  return [MUG.x + MUG.r * Math.sin(angle), down + ring * Math.cos(angle)];
}

/**
 * The design wrapped round the mug: cut into upright strips, each drawn where the mug's curve puts it. A strip is
 * narrow enough that its own lean is all the bending it needs.
 */
function wrapped(pen: MockupPen, picture: Picture, box: MockupBox): void {
  const strips = 72;
  for (let i = 0; i < strips; i += 1) {
    const u0 = i / strips;
    const u1 = (i + 1) / strips;
    const [x0, y0] = onMug(box.x + box.width * u0, box.y);
    const [x1, y1] = onMug(box.x + box.width * u1, box.y);
    const [, yFoot] = onMug(box.x + box.width * u0, box.y + box.height);
    const sx = picture.width * u0;
    const sw = picture.width * (u1 - u0);
    pen.save();
    // The strip's own corner goes to (x0, y0); across it leans with the curve, and down it stays upright.
    pen.transform((x1 - x0) / sw, (y1 - y0) / sw, 0, (yFoot - y0) / picture.height, x0, y0);
    // Each runs on under the next one, so no seam shows between two strips.
    const run = Math.min(sw * 1.7, picture.width - sx);
    draw(pen, picture, sx, 0, run, picture.height, 0, 0, run, picture.height);
    pen.restore();
  }
}

// ------------------------------------------------------------------------------------------------ the products

interface Scene {
  /** The room and the product, in its color, before the design is on it. */
  under(pen: MockupPen, color: string, body: MockupBox | null): void;
  /** Puts the pen's path round the part of the product a design can show on. */
  within(pen: MockupPen, body: MockupBox | null): void;
  /** Folds, shine and whatever sits in front of the design. */
  over(pen: MockupPen, color: string, body: MockupBox | null): void;
  /** How solid the design is on it: cloth lets a little of itself through. */
  readonly holds: number;
  /** How far the product is turned about its own middle, where it is. */
  readonly turn?: number;
}

const SHIRT =
  'M 668 196 C 720 262 880 262 932 196 L 1040 222 C 1130 250 1250 330 1330 452 L 1238 628 L 1118 560 C 1104 760 1108 940 1122 1096 C 960 1128 640 1128 478 1096 C 492 940 496 760 482 560 L 362 628 L 270 452 C 350 330 470 250 560 222 Z';

const shirt: Scene = {
  holds: 0.95,
  under(pen, color) {
    room(pen, '#e6e8ec', '#dcdfe4', 1200);
    soft(pen, 800, 660, 760, 560, light, 0.5);
    pen.save();
    pen.shadowColor = ink(0.22);
    pen.shadowBlur = 46;
    pen.shadowOffsetY = 22;
    fillPath(pen, SHIRT, color);
    pen.restore();
    // The inside of the back, seen through the neck, and the two bands of the collar.
    fillPath(
      pen,
      'M 668 196 C 720 228 880 228 932 196 C 880 262 720 262 668 196 Z',
      darker(color, 0.22),
    );
    pen.lineCap = 'round';
    strokePath(pen, 'M 668 198 C 720 230 880 230 932 198', darker(color, 0.1), 15);
    strokePath(pen, 'M 664 200 C 716 277 884 277 936 200', darker(color, 0.07), 22);
    strokePath(pen, 'M 664 200 C 716 277 884 277 936 200', darker(color, 0.16), 1.5);
  },
  within(pen) {
    trace(pen, SHIRT);
  },
  over(pen, color) {
    const dark = lightness(color) < 0.35;
    pen.save();
    pen.beginPath();
    trace(pen, SHIRT);
    pen.clip();
    pen.globalCompositeOperation = 'multiply';
    // Rounder at its sides than at its middle.
    soft(pen, 476, 840, 90, 380, ink, 0.22);
    soft(pen, 1124, 840, 90, 380, ink, 0.22);
    // Folds: under each arm, and two that hang from the chest.
    soft(pen, 540, 700, 60, 250, ink, 0.1, 0.1);
    soft(pen, 1060, 700, 60, 250, ink, 0.1, -0.1);
    soft(pen, 700, 960, 40, 240, ink, 0.06, 0.16);
    soft(pen, 930, 930, 36, 260, ink, 0.05, -0.12);
    soft(pen, 800, 1090, 330, 50, ink, 0.1);
    // Where each sleeve is sewn on, and the stitching along the hems.
    pen.lineCap = 'round';
    strokePath(pen, 'M 482 560 C 500 430 520 310 560 222', ink(0.05), 10);
    strokePath(pen, 'M 482 560 C 500 430 520 310 560 222', ink(0.13), 1.5);
    strokePath(pen, 'M 1118 560 C 1100 430 1080 310 1040 222', ink(0.05), 10);
    strokePath(pen, 'M 1118 560 C 1100 430 1080 310 1040 222', ink(0.13), 1.5);
    strokePath(pen, 'M 480 1074 C 640 1106 960 1106 1120 1074', ink(0.14), 2);
    strokePath(pen, 'M 281 474 L 370 608', ink(0.14), 2);
    strokePath(pen, 'M 1319 474 L 1230 608', ink(0.14), 2);
    pen.globalCompositeOperation = 'screen';
    // Light from above and a little to the left; a dark shirt needs more of it to show its shape.
    soft(pen, 660, 420, 300, 240, light, dark ? 0.16 : 0.1);
    soft(pen, 420, 380, 150, 110, light, dark ? 0.12 : 0.06, -0.5);
    soft(pen, 1180, 380, 150, 110, light, dark ? 0.1 : 0.05, 0.5);
    soft(pen, 840, 760, 90, 300, light, dark ? 0.07 : 0.04, 0.05);
    pen.restore();
    pen.lineJoin = 'round';
    strokePath(pen, SHIRT, ink(dark ? 0.3 : 0.12), 1.5);
  },
};

const mugBody = (pen: MockupPen) => {
  const { x, r, top, foot, ringTop, ringFoot } = MUG;
  pen.moveTo(x - r, top);
  pen.lineTo(x - r, foot);
  pen.ellipse(x, foot, r, ringFoot, 0, Math.PI, 0, true);
  pen.lineTo(x + r, top);
  pen.ellipse(x, top, r, ringTop, 0, 0, Math.PI, true);
  pen.closePath();
};
const MUG_HANDLE = 'M 1040 452 C 1300 420 1310 800 1040 792';

const mug: Scene = {
  holds: 1,
  under(pen, color) {
    const { x, r, top, foot, ringTop } = MUG;
    room(pen, '#e9ebee', '#d5d9de', 700);
    soft(pen, x + 40, foot + 54, r + 150, 64, ink, 0.34);
    soft(pen, x + 260, foot + 40, 330, 46, ink, 0.14);
    // The handle, behind the mug: round, so darker along its outside and its underside.
    pen.lineCap = 'butt';
    strokePath(pen, MUG_HANDLE, darker(color, 0.2), 58);
    strokePath(pen, MUG_HANDLE, color, 46);
    strokePath(pen, 'M 1040 470 C 1270 444 1282 780 1040 774', lighter(color, 0.5), 8);
    pen.beginPath();
    mugBody(pen);
    pen.fillStyle = color;
    pen.fill();
    // Inside it, darker toward the front where the light doesn't reach, and its lip.
    pen.beginPath();
    pen.ellipse(x, top, r - 12, ringTop - 7, 0, 0, TAU);
    pen.fillStyle = across(pen, 0, top - ringTop, 0, top + ringTop, [
      [0, darker(color, 0.12)],
      [1, darker(color, 0.42)],
    ]);
    pen.fill();
    pen.beginPath();
    pen.ellipse(x, top, r - 6, ringTop - 3.5, 0, 0, TAU);
    pen.strokeStyle = lighter(color, 0.6);
    pen.lineWidth = 6;
    pen.stroke();
  },
  within(pen) {
    // The design shows on the mug's side, never over its opening.
    const { x, r, top, foot, ringTop, ringFoot } = MUG;
    pen.moveTo(x - r, top);
    pen.lineTo(x - r, foot);
    pen.ellipse(x, foot, r, ringFoot, 0, Math.PI, 0, true);
    pen.lineTo(x + r, top);
    pen.ellipse(x, top, r, ringTop, 0, 0, Math.PI, false);
    pen.closePath();
  },
  over(pen, color) {
    const { x, r, top, foot, ringFoot } = MUG;
    const dark = lightness(color) < 0.35;
    pen.save();
    pen.beginPath();
    this.within(pen, null);
    pen.clip();
    pen.globalCompositeOperation = 'multiply';
    pen.fillStyle = across(pen, x - r, 0, x + r, 0, [
      [0, ink(0.34)],
      [0.1, ink(0.16)],
      [0.3, ink(0.02)],
      [0.55, ink(0)],
      [0.8, ink(0.1)],
      [0.93, ink(0.24)],
      [1, ink(0.4)],
    ]);
    pen.fillRect(x - r, top - 60, r * 2, foot - top + 140);
    soft(pen, x, foot + ringFoot, r, 40, ink, 0.2);
    pen.globalCompositeOperation = 'screen';
    pen.fillStyle = across(pen, x - r + 70, 0, x - r + 210, 0, [
      [0, light(0)],
      [0.5, light(dark ? 0.3 : 0.5)],
      [1, light(0)],
    ]);
    pen.fillRect(x - r + 70, top + 30, 140, foot - top - 10);
    pen.fillStyle = across(pen, x + r - 110, 0, x + r - 50, 0, [
      [0, light(0)],
      [0.5, light(dark ? 0.12 : 0.2)],
      [1, light(0)],
    ]);
    pen.fillRect(x + r - 110, top + 30, 60, foot - top - 10);
    pen.restore();
  },
};

const signBox = (body: MockupBox | null): MockupBox => body ?? PLACES['yard-sign'];

const yardSign: Scene = {
  holds: 1,
  under(pen, color, body) {
    const b = signBox(body);
    // Sky, a line of far trees, and a lawn.
    pen.fillStyle = across(pen, 0, 0, 0, 900, [
      [0, '#cfe3f5'],
      [1, '#f2f7fb'],
    ]);
    pen.fillRect(0, 0, MOCKUP_WIDE, 900);
    fillPath(
      pen,
      'M 0 850 C 120 800 220 830 330 812 C 470 780 560 826 700 806 C 860 780 980 822 1120 800 C 1260 776 1400 820 1600 792 L 1600 920 L 0 920 Z',
      '#b9d3b0',
    );
    pen.fillStyle = across(pen, 0, 880, 0, MOCKUP_TALL, [
      [0, '#86b765'],
      [1, '#5c9644'],
    ]);
    pen.fillRect(0, 880, MOCKUP_WIDE, MOCKUP_TALL - 880);
    soft(pen, 800, 1060, 700, 120, ink, 0.1);
    soft(pen, 830, 1040, b.width * 0.5, 34, ink, 0.3);
    // The wire stand: two legs into the ground, behind the sign.
    const legs = [b.x + b.width * 0.3, b.x + b.width * 0.7];
    pen.lineCap = 'round';
    for (const x of legs) {
      strokePath(pen, `M ${x} ${b.y + 40} L ${x} 1046`, '#7d848c', 9);
      strokePath(pen, `M ${x - 2} ${b.y + 40} L ${x - 2} 1046`, '#c3c8ce', 3);
    }
    pen.save();
    pen.shadowColor = ink(0.25);
    pen.shadowBlur = 26;
    pen.shadowOffsetY = 12;
    pen.beginPath();
    roundRect(pen, b.x, b.y, b.width, b.height, 10);
    pen.fillStyle = color;
    pen.fill();
    pen.restore();
  },
  within(pen, body) {
    const b = signBox(body);
    roundRect(pen, b.x, b.y, b.width, b.height, 10);
  },
  over(pen, _color, body) {
    const b = signBox(body);
    pen.save();
    pen.beginPath();
    roundRect(pen, b.x, b.y, b.width, b.height, 10);
    pen.clip();
    pen.globalCompositeOperation = 'multiply';
    // The ribs of the plastic it's printed on, and the day's light across it.
    pen.fillStyle = ink(0.035);
    for (let x = b.x + 7; x < b.x + b.width; x += 14) pen.fillRect(x, b.y, 1.5, b.height);
    pen.fillStyle = across(pen, b.x, b.y, b.x + b.width, b.y + b.height, [
      [0, ink(0)],
      [0.6, ink(0.02)],
      [1, ink(0.12)],
    ]);
    pen.fillRect(b.x, b.y, b.width, b.height);
    pen.globalCompositeOperation = 'screen';
    pen.fillStyle = across(pen, b.x, b.y, b.x + b.width * 0.7, b.y + b.height, [
      [0, light(0.16)],
      [0.5, light(0.03)],
      [1, light(0)],
    ]);
    pen.fillRect(b.x, b.y, b.width, b.height);
    pen.restore();
    pen.beginPath();
    roundRect(pen, b.x, b.y, b.width, b.height, 10);
    pen.strokeStyle = ink(0.16);
    pen.lineWidth = 1.5;
    pen.stroke();
    // Grass in front of the legs.
    pen.lineCap = 'round';
    for (const x of [b.x + b.width * 0.3, b.x + b.width * 0.7])
      for (let i = -3; i <= 3; i += 1)
        strokePath(
          pen,
          `M ${x + i * 9} 1056 Q ${x + i * 11} 1030 ${x + i * 15 + (i % 2 ? 4 : -4)} ${1004 + Math.abs(i) * 5}`,
          i % 2 ? '#4f8a3a' : '#6aa64d',
          4,
        );
  },
};

/** The truck's side, from the hood on the left to the start of its bed on the right. */
const TRUCK =
  'M -20 520 L 372 484 L 536 214 Q 548 192 574 192 L 1168 192 Q 1200 192 1208 222 L 1240 478 L 1620 478 L 1620 1010 L -20 1010 Z';
const TRUCK_GLASS =
  'M 470 470 L 584 262 Q 592 248 610 248 L 1088 248 Q 1106 248 1108 266 L 1122 470 Z';
const TRUCK_DOOR =
  'M 436 1000 L 436 520 L 572 240 Q 580 226 598 226 L 1100 226 Q 1124 226 1128 250 L 1150 520 L 1150 1000';

function wheel(pen: MockupPen, x: number, y: number): void {
  pen.beginPath();
  pen.ellipse(x, y, 204, 204, 0, 0, TAU);
  pen.fillStyle = '#101114';
  pen.fill();
  pen.beginPath();
  pen.ellipse(x, y, 172, 172, 0, 0, TAU);
  pen.fillStyle = '#26282c';
  pen.fill();
  pen.beginPath();
  pen.ellipse(x, y, 104, 104, 0, 0, TAU);
  pen.fillStyle = across(pen, x - 104, y - 104, x + 104, y + 104, [
    [0, '#d7dbe0'],
    [1, '#8b9199'],
  ]);
  pen.fill();
  pen.beginPath();
  pen.ellipse(x, y, 34, 34, 0, 0, TAU);
  pen.fillStyle = '#5d636b';
  pen.fill();
  pen.lineCap = 'round';
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * TAU + 0.3;
    strokePath(
      pen,
      `M ${x + Math.cos(a) * 44} ${y + Math.sin(a) * 44} L ${x + Math.cos(a) * 92} ${y + Math.sin(a) * 92}`,
      '#6c727a',
      14,
    );
  }
}

const truckDoor: Scene = {
  holds: 1,
  under(pen, color) {
    room(pen, '#dfe3e8', '#b4b9c0', 1090);
    soft(pen, 800, 1176, 900, 40, ink, 0.4);
    fillPath(pen, TRUCK, color);
    // Glass, with the day in it.
    fillPath(
      pen,
      TRUCK_GLASS,
      across(pen, 470, 248, 1122, 470, [
        [0, '#5d6b78'],
        [0.5, '#2c343d'],
        [1, '#1d2329'],
      ]),
    );
    pen.save();
    pen.beginPath();
    trace(pen, TRUCK_GLASS);
    pen.clip();
    fillPath(pen, 'M 640 230 L 760 230 L 620 480 L 500 480 Z', light(0.1));
    fillPath(pen, 'M 800 230 L 850 230 L 710 480 L 660 480 Z', light(0.07));
    pen.restore();
    strokePath(pen, TRUCK_GLASS, '#0f1114', 7);
  },
  within(pen) {
    trace(pen, TRUCK);
  },
  over(pen, color) {
    const dark = lightness(color) < 0.35;
    pen.save();
    pen.beginPath();
    trace(pen, TRUCK);
    pen.clip();
    pen.globalCompositeOperation = 'multiply';
    // Paint: darker toward the ground, with a crease along the side.
    pen.fillStyle = across(pen, 0, 470, 0, 1010, [
      [0, ink(0.02)],
      [0.14, ink(0)],
      [0.165, ink(0.1)],
      [0.24, ink(0.02)],
      [1, ink(0.24)],
    ]);
    pen.fillRect(-20, 470, 1640, 540);
    pen.fillStyle = across(pen, 0, 192, 0, 470, [
      [0, ink(0.14)],
      [1, ink(0.02)],
    ]);
    pen.fillRect(-20, 192, 1640, 278);
    pen.globalCompositeOperation = 'screen';
    pen.fillStyle = across(pen, 0, 520, 0, 558, [
      [0, light(0)],
      [0.75, light(dark ? 0.2 : 0.3)],
      [1, light(0)],
    ]);
    pen.fillRect(-20, 520, 1640, 38);
    pen.restore();
    strokePath(pen, TRUCK, ink(dark ? 0.5 : 0.22), 2);
    // The dark strip along its foot, and each wheel under its arch: after the paint's shading, which isn't theirs.
    pen.fillStyle = '#1b1d21';
    pen.fillRect(-20, 1010, 1640, 44);
    for (const x of [150, 1500]) {
      pen.save();
      pen.beginPath();
      pen.rect(-20, 700, 1640, 354);
      pen.clip();
      pen.beginPath();
      pen.ellipse(x, 1000, 222, 222, 0, 0, TAU);
      pen.fillStyle = '#15171a';
      pen.fill();
      pen.beginPath();
      pen.ellipse(x, 1000, 222, 222, 0, 0, TAU);
      pen.strokeStyle = darker(color, 0.25);
      pen.lineWidth = 10;
      pen.stroke();
      pen.restore();
      wheel(pen, x, 1000);
    }
    // The door's own outline, its handle and the mirror.
    pen.lineJoin = 'round';
    pen.lineCap = 'round';
    strokePath(pen, TRUCK_DOOR, ink(dark ? 0.75 : 0.42), 3.5);
    strokePath(pen, 'M 439 1000 L 439 522 L 574 244', light(dark ? 0.14 : 0.35), 1.5);
    pen.beginPath();
    roundRect(pen, 1030, 498, 92, 30, 13);
    pen.fillStyle = '#16181b';
    pen.fill();
    pen.beginPath();
    roundRect(pen, 1038, 504, 76, 9, 4);
    pen.fillStyle = '#5a6068';
    pen.fill();
    fillPath(
      pen,
      'M 398 410 Q 400 392 420 392 L 470 392 Q 486 392 484 410 L 478 476 Q 476 492 458 492 L 416 492 Q 400 492 399 476 Z',
      '#17191c',
    );
    fillPath(pen, 'M 408 412 L 474 412 L 469 474 L 410 474 Z', '#39424c');
  },
};

const TOTE =
  'M 486 432 L 1114 432 L 1136 1096 Q 1136 1112 1120 1112 L 480 1112 Q 464 1112 464 1096 Z';
const TOTE_STRAPS = [
  'M 610 440 C 600 120 990 120 990 440',
  'M 650 440 C 646 190 950 190 950 440',
] as const;

const tote: Scene = {
  holds: 0.94,
  under(pen, color) {
    room(pen, '#e8e6e1', '#dcd9d2', 1200);
    soft(pen, 800, 640, 760, 560, light, 0.45);
    // The far strap, then the bag, then the near one over its top.
    pen.lineCap = 'butt';
    strokePath(pen, TOTE_STRAPS[1], darker(color, 0.2), 30);
    pen.save();
    pen.shadowColor = ink(0.24);
    pen.shadowBlur = 44;
    pen.shadowOffsetY = 20;
    fillPath(pen, TOTE, color);
    pen.restore();
    strokePath(pen, TOTE_STRAPS[0], darker(color, 0.05), 34);
    strokePath(pen, 'M 596 440 C 586 104 1004 104 1004 440', ink(0.1), 2);
    strokePath(pen, 'M 624 440 C 616 136 976 136 976 440', ink(0.1), 2);
    // Where each end of the strap is sewn down.
    for (const x of [593, 973]) {
      pen.beginPath();
      pen.rect(x, 432, 34, 62);
      pen.fillStyle = darker(color, 0.05);
      pen.fill();
      strokePath(
        pen,
        `M ${x + 5} 440 L ${x + 29} 486 M ${x + 29} 440 L ${x + 5} 486`,
        ink(0.2),
        1.5,
      );
      strokePath(
        pen,
        `M ${x + 4} 438 L ${x + 30} 438 L ${x + 30} 488 L ${x + 4} 488 Z`,
        ink(0.2),
        1.5,
      );
    }
  },
  within(pen) {
    trace(pen, TOTE);
  },
  over(pen, color) {
    const dark = lightness(color) < 0.35;
    pen.save();
    pen.beginPath();
    trace(pen, TOTE);
    pen.clip();
    pen.globalCompositeOperation = 'multiply';
    pen.fillStyle = across(pen, 464, 0, 1136, 0, [
      [0, ink(0.16)],
      [0.1, ink(0.03)],
      [0.5, ink(0)],
      [0.9, ink(0.03)],
      [1, ink(0.16)],
    ]);
    pen.fillRect(464, 432, 672, 680);
    soft(pen, 620, 820, 46, 300, ink, 0.07, 0.08);
    soft(pen, 960, 760, 40, 320, ink, 0.06, -0.06);
    soft(pen, 800, 1100, 340, 44, ink, 0.12);
    // The hem along its top, and the weave of the cloth.
    strokePath(pen, 'M 484 470 L 1116 470', ink(0.16), 1.5);
    strokePath(pen, 'M 484 476 L 1116 476', ink(0.06), 5);
    pen.fillStyle = ink(0.02);
    for (let y = 440; y < 1112; y += 6) pen.fillRect(464, y, 672, 1.5);
    pen.globalCompositeOperation = 'screen';
    soft(pen, 720, 640, 260, 300, light, dark ? 0.14 : 0.08);
    pen.restore();
    pen.lineJoin = 'round';
    strokePath(pen, TOTE, ink(dark ? 0.3 : 0.14), 1.5);
  },
};

const FRAME = 26;
const frameBox = (body: MockupBox | null): MockupBox => body ?? PLACES.poster;

const poster: Scene = {
  holds: 1,
  under(pen, color, body) {
    const b = frameBox(body);
    room(pen, '#e7e2da', '#c9b79f', 1010);
    // A skirting board, and light falling across the wall from a window.
    pen.fillStyle = '#f4f1ec';
    pen.fillRect(0, 980, MOCKUP_WIDE, 34);
    pen.fillStyle = ink(0.08);
    pen.fillRect(0, 1012, MOCKUP_WIDE, 3);
    fillPath(pen, 'M 150 0 L 560 0 L 260 980 L 0 980 L 0 420 Z', light(0.16));
    fillPath(pen, 'M 700 0 L 860 0 L 560 980 L 400 980 Z', light(0.1));
    pen.save();
    pen.shadowColor = ink(0.3);
    pen.shadowBlur = 34;
    pen.shadowOffsetX = 10;
    pen.shadowOffsetY = 20;
    pen.fillStyle = color;
    pen.fillRect(b.x - FRAME, b.y - FRAME, b.width + FRAME * 2, b.height + FRAME * 2);
    pen.restore();
    // The frame's four sides, each catching the light its own way.
    const [l, t, r, m] = [b.x - FRAME, b.y - FRAME, b.x + b.width + FRAME, b.y + b.height + FRAME];
    fillPath(
      pen,
      `M ${l} ${t} L ${r} ${t} L ${r - FRAME} ${t + FRAME} L ${l + FRAME} ${t + FRAME} Z`,
      lighter(color, 0.16),
    );
    fillPath(
      pen,
      `M ${l} ${t} L ${l + FRAME} ${t + FRAME} L ${l + FRAME} ${m - FRAME} L ${l} ${m} Z`,
      lighter(color, 0.07),
    );
    fillPath(
      pen,
      `M ${r} ${t} L ${r} ${m} L ${r - FRAME} ${m - FRAME} L ${r - FRAME} ${t + FRAME} Z`,
      darker(color, 0.12),
    );
    fillPath(
      pen,
      `M ${l} ${m} L ${l + FRAME} ${m - FRAME} L ${r - FRAME} ${m - FRAME} L ${r} ${m} Z`,
      darker(color, 0.22),
    );
    pen.fillStyle = '#ffffff';
    pen.fillRect(b.x, b.y, b.width, b.height);
  },
  within(pen, body) {
    const b = frameBox(body);
    pen.rect(b.x, b.y, b.width, b.height);
  },
  over(pen, _color, body) {
    const b = frameBox(body);
    pen.save();
    pen.beginPath();
    pen.rect(b.x, b.y, b.width, b.height);
    pen.clip();
    // The frame's shadow on the print, and the glass over it.
    pen.fillStyle = across(pen, 0, b.y, 0, b.y + 22, [
      [0, ink(0.22)],
      [1, ink(0)],
    ]);
    pen.fillRect(b.x, b.y, b.width, 22);
    pen.fillStyle = across(pen, b.x, 0, b.x + 16, 0, [
      [0, ink(0.14)],
      [1, ink(0)],
    ]);
    pen.fillRect(b.x, b.y, 16, b.height);
    pen.globalCompositeOperation = 'screen';
    fillPath(
      pen,
      `M ${b.x + b.width * 0.55} ${b.y} L ${b.x + b.width * 0.9} ${b.y} L ${b.x + b.width * 0.5} ${b.y + b.height} L ${b.x + b.width * 0.15} ${b.y + b.height} Z`,
      light(0.07),
    );
    pen.restore();
  },
};

/** How far the cards are turned on the desk. */
const CARDS_TURN = -0.14;
const cardBox = (body: MockupBox | null): MockupBox => body ?? PLACES.cards;

/** Turns the pen about a box's middle. */
function turned(pen: MockupPen, b: MockupBox, turn: number): void {
  pen.translate(b.x + b.width / 2, b.y + b.height / 2);
  pen.rotate(turn);
  pen.translate(-(b.x + b.width / 2), -(b.y + b.height / 2));
}

function onDesk(pen: MockupPen, b: MockupBox, turn: number, then: () => void): void {
  pen.save();
  turned(pen, b, turn);
  then();
  pen.restore();
}

const cards: Scene = {
  holds: 1,
  turn: CARDS_TURN,
  under(pen, color, body) {
    const b = cardBox(body);
    // A desk seen from above, lit from its top left.
    pen.fillStyle = across(pen, 0, 0, MOCKUP_WIDE, MOCKUP_TALL, [
      [0, '#ece7df'],
      [1, '#d6cdc0'],
    ]);
    pen.fillRect(0, 0, MOCKUP_WIDE, MOCKUP_TALL);
    soft(pen, 420, 260, 900, 700, light, 0.35);
    // The rest of the stack, fanned out under the top card.
    const under = [
      [0.2, 46, 40],
      [0.06, 22, 22],
    ] as const;
    for (const [turn, dx, dy] of under)
      onDesk(pen, { ...b, x: b.x + dx, y: b.y + dy }, CARDS_TURN + turn, () => {
        pen.shadowColor = ink(0.22);
        pen.shadowBlur = 22;
        pen.shadowOffsetY = 10;
        pen.beginPath();
        roundRect(pen, b.x + dx, b.y + dy, b.width, b.height, 12);
        pen.fillStyle = darker(color, 0.04);
        pen.fill();
      });
    onDesk(pen, b, CARDS_TURN, () => {
      pen.shadowColor = ink(0.3);
      pen.shadowBlur = 34;
      pen.shadowOffsetX = 8;
      pen.shadowOffsetY = 18;
      pen.beginPath();
      roundRect(pen, b.x, b.y, b.width, b.height, 12);
      pen.fillStyle = color;
      pen.fill();
    });
  },
  within(pen, body) {
    const b = cardBox(body);
    roundRect(pen, b.x, b.y, b.width, b.height, 12);
  },
  over(pen, _color, body) {
    const b = cardBox(body);
    onDesk(pen, b, CARDS_TURN, () => {
      pen.beginPath();
      roundRect(pen, b.x, b.y, b.width, b.height, 12);
      pen.clip();
      pen.globalCompositeOperation = 'multiply';
      pen.fillStyle = across(pen, b.x, b.y, b.x + b.width, b.y + b.height, [
        [0, ink(0)],
        [1, ink(0.1)],
      ]);
      pen.fillRect(b.x, b.y, b.width, b.height);
      pen.globalCompositeOperation = 'screen';
      pen.fillStyle = across(pen, b.x, b.y, b.x + b.width * 0.6, b.y + b.height, [
        [0, light(0.12)],
        [1, light(0)],
      ]);
      pen.fillRect(b.x, b.y, b.width, b.height);
    });
  },
};

const SCENES: Readonly<Record<MockupKey, Scene>> = {
  shirt,
  mug,
  'yard-sign': yardSign,
  'truck-door': truckDoor,
  tote,
  poster,
  cards,
};

// ------------------------------------------------------------------------------------------------ drawing one

/** The shape a product is drawn at with no page on it: wide, then tall. */
const BARE: Readonly<Record<MockupKey, readonly [number, number]>> = {
  shirt: [1, 1],
  mug: [1, 1],
  'yard-sign': [4, 3],
  'truck-door': [1, 1],
  tote: [1, 1],
  poster: [3, 4],
  cards: [7, 4],
};

/**
 * Draws a mockup with a pen: the room, the product in its color, the design on it, then the product's folds and
 * shine over the design. The pen's canvas is `scale` times the scene. `picture` is the page as anything the canvas
 * can draw (another canvas, an image), with its size in its own pixels; left out, the product is drawn bare.
 */
export function drawMockup(
  pen: MockupPen,
  ask: MockupAsk,
  scale: number,
  picture?: { readonly source: unknown; readonly width: number; readonly height: number },
): void {
  const tidy = tidyMockup(ask);
  const scene = SCENES[tidy.product];
  pen.save();
  pen.scale(scale, scale);
  pen.imageSmoothingEnabled = true;
  pen.beginPath();
  pen.rect(0, 0, MOCKUP_WIDE, MOCKUP_TALL);
  pen.clip();
  // With no page to show, a product that takes the design's shape is drawn at a usual one.
  const [wide, tall] = picture ? [picture.width, picture.height] : BARE[tidy.product];
  const place = mockupPlace(tidy, wide, tall);
  const body = place.product;
  pen.save();
  scene.under(pen, tidy.color, body);
  pen.restore();
  if (picture) {
    pen.save();
    if (scene.turn && body) turned(pen, body, scene.turn);
    pen.beginPath();
    scene.within(pen, body);
    pen.clip();
    pen.globalAlpha = scene.holds;
    if (tidy.product === 'mug') wrapped(pen, picture, place.design);
    else flat(pen, picture, place.design);
    pen.restore();
  }
  pen.save();
  scene.over(pen, tidy.color, body);
  pen.restore();
  pen.restore();
}
