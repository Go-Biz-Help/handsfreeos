import { Stack } from 'expo-router';
import * as React from 'react';

import { colors, useThemeName } from '@/theme';

import { DuoTopRoom } from './duo-top-room';

/**
 * Which tab a screen is in, and the route name of the tab's first screen. Null outside the five tabs (a screen pushed
 * over them, a full-screen modal). On the iPhone Duo a tab's screens show Apple's top bar instead of the phone's own
 * (./duo-header.tsx).
 */
export const TabPlace = React.createContext<{ readonly first: string } | null>(null);

/**
 * A screen pushed over the five tabs (a conversation, a customer, an appointment), set by the business's stack
 * (app/w/[workspaceId]/_layout.tsx) around each of its screens but the tabs and its full-screen ones. On the iPhone
 * Duo those show Apple's top bar too, so their buttons can go in the column (./screen.tsx).
 */
export const OverTabs = React.createContext(false);

/**
 * The business's stack's `screenLayout`: every screen of it is over the tabs but the tabs themselves and those that
 * draw their whole screen, which say so with `headerShown: false` (the setups, Ask HandsFreeOS, Search, a call).
 */
export function overTabsLayout({
  route,
  options,
  children,
}: {
  route: { readonly name: string };
  options: { readonly headerShown?: boolean };
  children: React.ReactElement;
}) {
  return (
    <OverTabs.Provider value={route.name !== '(tabs)' && options.headerShown !== false}>
      {children}
    </OverTabs.Provider>
  );
}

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
