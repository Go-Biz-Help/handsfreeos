import * as React from 'react';
import { Dimensions, Platform, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/**
 * The iPhone Duo, Apple's folding iPhone (iOS 27). Both of its screens are close to square: the outer one is 466 × 678
 * points and the inner one 951 × 669, held either way. Every other iPhone is more than twice as tall as it is wide,
 * and a build made before Xcode 27.1 runs on the Duo in a 375 × 667 box, which is too tall to count. So a squarish
 * screen on iOS is the Duo running a build that fills it.
 *
 * On the Duo, iOS keeps a column down one edge for the time and signal, and for an app's bars (Apple's "vertical tab
 * bar" and "vertical toolbar"), on the outer screen and on the inner one held sideways; held upright there's none
 * (Apple's "Designing for iPhone Duo"). iOS moves only its own bars there, and only for a tab bar or a stack that
 * reaches that edge of the screen: one padded clear of the column keeps its bars along the top and bottom, which is
 * what happened in this app's first test builds. So on the Duo the tabs are Apple's (./components/shell/duo-tabs.tsx)
 * and so is the top bar in a tab (./components/shell/duo-header.tsx), and every stack above them hands the tabs the
 * whole width (`useDuoSides` is for the screens that aren't the tabs).
 */
const SQUARISH = 1.6;

/**
 * On the Duo the five tabs are Apple's own tab bar. Off, they're the phone's own bar, drawn in the column
 * (./components/shell/tab-bar.tsx): what the app falls back to if Apple's can't be used.
 */
export const DUO_APPLE_TABS = true;

let known: boolean | null = null;

export function isDuo(): boolean {
  if (known !== null) return known;
  if (Platform.OS !== 'ios') return (known = false);
  const { width, height } = Dimensions.get('screen');
  // Not measured yet (the app starting with no screen, for a call or a location ask): ask again next time.
  if (!width || !height) return false;
  return (known = Math.max(width, height) / Math.min(width, height) < SQUARISH);
}

/** For tests: say the phone is, or isn't, a Duo; `null` measures it again. */
export function setDuoForTests(value: boolean | null): void {
  known = value;
}

/**
 * Wide enough for two panes side by side (a list and the one picked): the Duo's inner screen, held either way. Not
 * its outer screen (466), nor half of the inner one in Split View (475), which keep one pane like any phone.
 */
export const TWO_PANE_WIDTH = 600;

export function useTwoPanes(): boolean {
  const { width } = useWindowDimensions();
  return isDuo() && width >= TWO_PANE_WIDTH;
}

/**
 * Room above what the app draws at the top on the Duo when the time and signal aren't there: on the outer screen and
 * the inner one held sideways they're in the column at the edge, the top's safe area is 0, and a bar drawn from the
 * very top sits against the screen's rounded edge. Apple's own top bar leaves about this much above its buttons there,
 * so the app's bars line up with it (owner, after the first test build: "the padding at the top of the page on some
 * pages is too small").
 */
export const DUO_TOP_ROOM = 20;

/** The top of the safe area as the app's own bars use it: on the Duo at least `DUO_TOP_ROOM`. */
export function duoTop(top: number): number {
  return isDuo() ? Math.max(top, DUO_TOP_ROOM) : top;
}

/** No other inset at a side of the Duo is this wide (rounded corners are a few points); the column is 84. */
const COLUMN_AT_LEAST = 40;

/**
 * Below the time, signal and battery at the top of the Duo's column: they end 160 points down on the outer screen
 * (they start below its camera) and 100 on the inner one, measured on the owner's Duo. No API gives it to the app.
 */
export const DUO_STATUS_ROOM = 164;

/**
 * The Duo's column, when iOS is keeping one: which edge it's on (the right, or the left for the app on the left of
 * Split View) and how wide. Null held upright on the inner screen, and on every other phone.
 */
export function useDuoColumn(): { edge: 'left' | 'right'; width: number } | null {
  const insets = useSafeAreaInsets();
  const edge =
    insets.right >= COLUMN_AT_LEAST ? 'right' : insets.left >= COLUMN_AT_LEAST ? 'left' : null;
  const width = edge ? insets[edge] : 0;
  return React.useMemo(() => (isDuo() && edge ? { edge, width } : null), [edge, width]);
}

/**
 * On the Duo, room at the sides for what iOS keeps there: the column down the right edge (the time, the signal and
 * Apple's bars) on the outer screen and the inner one held sideways. For a stack's screens that aren't in the tabs,
 * and for what the app draws over everything. Elsewhere nothing: the sides of other iPhones are clear.
 */
export function useDuoSides(): { paddingLeft?: number; paddingRight?: number } {
  const insets = useSafeAreaInsets();
  return isDuo() ? { paddingLeft: insets.left, paddingRight: insets.right } : {};
}
