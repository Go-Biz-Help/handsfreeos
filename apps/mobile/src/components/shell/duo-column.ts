/**
 * How many of Apple's buttons fit in the iPhone Duo's column (its "vertical toolbar"), and which go in a "…" menu.
 *
 * iOS stacks a screen's top-bar buttons down the column under the time, and Apple's tab bar sits at the bottom of the
 * same column. iOS should fold the buttons that don't fit into a "…" of its own, but with the tabs inside a native
 * stack, as Expo Router puts them, it doesn't: it lays the buttons out as if the tabs weren't there and they run under
 * the tabs (react-native-screens issue 5353; the owner's Inbox, 6 Dec 2026: the bell half under Home, Ask and Search
 * hidden). So the app hands iOS only as many as fit and puts the rest in a "…" menu itself.
 *
 * Measured on the owner's Duo (6 Dec 2026): buttons sit about 50 points apart; the tab bar's top is about 390 points
 * down; the time and signal end about 164 points down on the outer screen and 105 on the inner one, and a Live
 * Activity above them (the owner's car charging) adds about 95. With one showing, two buttons fit above the tabs on
 * the outer screen and three on the inner one; that's what the app keeps to, so they never touch the tabs. With no
 * tabs below (a screen opened over them) the column holds far more.
 */

/** Wider than this, the Duo is open; the outer screen and each half of Split View are narrower. */
const OPEN_AT_LEAST = 600;

/**
 * How many buttons the column holds on a screen this size, with Apple's tab bar below them or not. Held upright on
 * the inner screen there's no column (the buttons are in the bar along the top, with room for all of them).
 */
export function columnRoom({
  width,
  height,
  tabs,
}: {
  width: number;
  height: number;
  tabs: boolean;
}): number {
  const open = width >= OPEN_AT_LEAST;
  if (open && height > width) return Infinity;
  if (tabs) return open ? 3 : 2;
  return open ? 7 : 6;
}

/**
 * The buttons that stay in the column and the ones that go in the "…" menu. `items` come in order of importance;
 * when they don't all fit, the last place holds the "…", so one fewer stays. What stays keeps its place in `order`.
 */
export function fitColumn<T>(
  items: readonly T[],
  room: number,
  order: readonly T[] = items,
): { shown: T[]; more: T[] } {
  if (items.length <= room) return { shown: order.filter((i) => items.includes(i)), more: [] };
  const keep = new Set(items.slice(0, Math.max(room - 1, 0)));
  return {
    shown: order.filter((i) => keep.has(i)),
    more: items.filter((i) => !keep.has(i)),
  };
}
