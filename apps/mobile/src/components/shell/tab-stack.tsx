import { Stack } from 'expo-router';
import * as React from 'react';

import { colors, useThemeName } from '@/theme';

import { DuoTopRoom } from './duo-top-room';

/**
 * Which tab a screen is in, and the route name of the tab's first screen. Null outside the five tabs (a screen pushed
 * over them, a full-screen modal). On the iPhone Duo the tab's first screen shows Apple's top bar instead of the
 * phone's own, so its buttons go where Apple puts them (./duo-header.tsx), and every screen in a tab keeps clear of
 * Apple's tab bar wherever it sits (./screen.tsx).
 */
export const TabPlace = React.createContext<{ readonly first: string } | null>(null);

type Listeners = React.ComponentProps<typeof Stack>['screenListeners'];

/**
 * A tab's own stack. Each of the five tabs has one, so Apple's top bar has somewhere to show on the Duo; elsewhere
 * there's no header, as before, and each screen draws the phone's own top bar.
 */
export function TabStack({
  first,
  screenListeners,
}: {
  first: string;
  screenListeners?: Listeners;
}) {
  const theme = useThemeName();
  const place = React.useMemo(() => ({ first }), [first]);
  return (
    <TabPlace.Provider value={place}>
      {/* Apple's tabs measure the safe area again for each tab, so the Duo's room at the top goes in again here. */}
      <DuoTopRoom>
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: colors[theme].bg },
          }}
          screenListeners={screenListeners}
        />
      </DuoTopRoom>
    </TabPlace.Provider>
  );
}
