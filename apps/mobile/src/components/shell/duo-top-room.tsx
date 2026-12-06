import * as React from 'react';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';

import { duoTop } from '@/lib/duo';

/**
 * Every top bar, sheet and full-screen view the app draws makes room for the time with the safe area's top
 * (`useSafeAreaInsets().top`). On the iPhone Duo, when the time is in the column at the edge, that top is 0, so this
 * hands everything below it a top of at least `DUO_TOP_ROOM` (src/lib/duo.ts) instead. Apple's own bars, and
 * react-native-screens' safe-area views, measure for themselves and don't read it. Every other phone gets the safe
 * area as it is.
 */
export function DuoTopRoom({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const top = duoTop(insets.top);
  const value = React.useMemo(
    () => ({ top, right: insets.right, bottom: insets.bottom, left: insets.left }),
    [top, insets.right, insets.bottom, insets.left],
  );
  // Always the same provider, so turning the phone never draws everything below it again.
  return <SafeAreaInsetsContext.Provider value={value}>{children}</SafeAreaInsetsContext.Provider>;
}
