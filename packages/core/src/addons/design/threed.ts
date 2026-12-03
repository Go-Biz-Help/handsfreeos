/**
 * A shape or words in 3D (docs/designstudio.md, "3D"): given depth, turned and tipped so a side of it shows, with a
 * soft shadow under it. This file is the numbers alone: how its face is drawn once it's turned, where its back sits
 * from its face, what color its sides are, and how soft its shadow is. `nodes.ts` draws it from them.
 *
 * It's drawn the way a plan is: nothing gets smaller further away. So a turned face is the same face made narrower
 * and slanted, and its depth is that face again and again on the way to where its back is. No camera, and nothing
 * for the worker to load: the browser and the worker draw it with the same few lines.
 *
 * Browser-safe and pure. Never reads `doc.ts`.
 */
import { mixColors } from '../../look/colour';

/** The most a face is turned to the side, or tipped up or down, in degrees: past it there'd be little face left. */
export const THREE_D_TURN_MOST = 60;

/** What 3D starts as: a little depth, showing below and to the right, over a soft shadow. */
export const THREE_D_NEW = { depth: 0.35, turn: -20, tilt: 15, shadow: 0.4 } as const;

/** A thing's 3D, as it's kept on it. */
export interface ThreeDSaid {
  /** How deep it is: 0 is thin, 1 as deep as it goes. */
  readonly depth: number;
  /** Degrees its face is turned: above 0 to the right, so its left side shows; below 0 to the left. */
  readonly turn: number;
  /** Degrees its face is tipped: above 0 up, so its underside shows; below 0 down. */
  readonly tilt: number;
  /** Its sides' color. Left out: its own color, darker (`threeDSide`). */
  readonly color?: string | undefined;
  /** The soft shadow under it: 0 is none, 1 a lot. */
  readonly shadow: number;
}

const within = (n: number, least: number, most: number): number =>
  Math.min(most, Math.max(least, Number.isFinite(n) ? n : 0));
const radians = (degrees: number): number =>
  (within(degrees, -THREE_D_TURN_MOST, THREE_D_TURN_MOST) * Math.PI) / 180;

/**
 * A face once it's turned and tipped, about its own middle: a spot `x` across and `y` down from the middle is drawn
 * `a * x` across and `b * x + d * y` down. Turned, it's narrower; tipped, shorter; both, slanted too.
 */
export interface ThreeDFace {
  readonly a: number;
  readonly b: number;
  readonly d: number;
}

export function threeDFace(turn: number, tilt: number): ThreeDFace {
  const t = radians(turn);
  const p = radians(tilt);
  return { a: Math.cos(t), b: Math.sin(t) * Math.sin(p), d: Math.cos(p) };
}

/**
 * How deep a thing is, in the page's units. `base` is what its depth is a share of: the size of its words, or a
 * shape's shorter side. So a thing made bigger is as deep as it looked before.
 */
export const threeDDeep = (depth: number, base: number): number =>
  Math.max(0, base) * (0.04 + 0.46 * within(depth, 0, 1));

/**
 * Where a thing's back sits from its face, on the page: the way its depth runs. A face turned to the right has its
 * back to its left, and one tipped up has its back below. Seen straight on, the back is right behind the face and no
 * depth shows.
 */
export function threeDBack(
  said: Pick<ThreeDSaid, 'depth' | 'turn' | 'tilt'>,
  base: number,
): { x: number; y: number } {
  const deep = threeDDeep(said.depth, base);
  const t = radians(said.turn);
  const p = radians(said.tilt);
  return { x: -deep * Math.sin(t), y: deep * Math.cos(t) * Math.sin(p) };
}

/** How bright a color is, 0 to 255, as an eye weighs it. */
function brightness(color: string): number {
  const n = Number.parseInt(color.slice(1), 16);
  return 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
}

/**
 * The color of a thing's sides when none is picked: its own color, darker, as a side out of the light is. A color
 * too dark to show a darker one beside it (black words) gets paler sides instead.
 */
export const threeDSide = (own: string): string =>
  brightness(own) < 45 ? mixColors(own, '#ffffff', 0.42) : mixColors(own, '#000000', 0.4);

/**
 * The soft shadow under a thing, in the page's units: how soft, how far below, and how much of it shows. Straight
 * below whichever way the thing faces, so it reads as lifted off the page. Nothing for none.
 */
export function threeDShadow(
  shadow: number,
  base: number,
): { blur: number; down: number; shows: number } | null {
  const much = within(shadow, 0, 1);
  if (!(much > 0) || !(base > 0)) return null;
  return {
    blur: base * (0.06 + 0.3 * much),
    down: base * (0.04 + 0.16 * much),
    shows: 0.18 + 0.4 * much,
  };
}
