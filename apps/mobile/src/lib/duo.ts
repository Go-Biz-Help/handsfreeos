import { Dimensions, Platform, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/**
 * The iPhone Duo, Apple's folding iPhone (iOS 27). Both of its screens are close to square: the outer one is 466 × 678
 * points and the inner one 951 × 669, held either way. Every other iPhone is more than twice as tall as it is wide,
 * and a build made before Xcode 27.1 runs on the Duo in a 375 × 667 box, which is too tall to count. So a squarish
 * screen on iOS is the Duo running a build that fills it.
 *
 * On the Duo, Apple's tab bar and the buttons of the top bar go in a column down the right edge, beside the time and
 * signal, on the outer screen and on the inner one held sideways; held upright they go back to the top and bottom
 * (Apple's "Designing for iPhone Duo"). iOS moves its own bars there itself, so the phone app uses them on the Duo
 * (./components/shell/duo-tabs.tsx, ./components/shell/duo-header.tsx) and keeps its own bars everywhere else.
 */
const SQUARISH = 1.6;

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

/**
 * On the Duo, room at the sides for what iOS keeps there: the column down the right edge (the time, the signal and
 * Apple's bars) on the outer screen and the inner one held sideways. For a stack's screens that aren't in the tabs,
 * and for what the app draws over everything. Elsewhere nothing: the sides of other iPhones are clear.
 */
export function useDuoSides(): { paddingLeft?: number; paddingRight?: number } {
  const insets = useSafeAreaInsets();
  return isDuo() ? { paddingLeft: insets.left, paddingRight: insets.right } : {};
}
