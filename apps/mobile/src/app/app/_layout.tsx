import { Stack } from 'expo-router';

import { CallPicksWatcher } from '@/components/calls/call-picks-watcher';
import { PhoneCallHost } from '@/components/calls/phone-call-host';
import { PhoneCopyGate } from '@/components/copy/copy-gate';
import { LinkGate } from '@/components/links/link-gate';
import { useSession } from '@/lib/auth';
import { useDuoSides } from '@/lib/duo';
import { colors, useThemeName } from '@/theme';

/**
 * The signed-in app, mirroring the web's /app, reading the person's copy of their businesses on this phone. Links and
 * notifications open here once the copy is open and the app unlocked, and so does the customer call this phone is on
 * (calls ring the app, 1.0.1), over every screen.
 */
export default function AppLayout() {
  const theme = useThemeName();
  const state = useSession();
  const sides = useDuoSides();
  return (
    <PhoneCopyGate>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors[theme].bg, ...sides },
        }}
      >
        {/*
          Keeps clear of the iPhone Duo's column itself (src/lib/duo.ts): its tabs reach the edge. The route is `w`,
          the businesses' own layout (w/_layout.tsx): padded here, the tabs stop short of the edge and iOS leaves
          Apple's tab bar along the bottom.
        */}
        <Stack.Screen name="w" options={{ contentStyle: { backgroundColor: colors[theme].bg } }} />
      </Stack>
      <LinkGate />
      {state.status === 'signedIn' ? <CallPicksWatcher userId={state.person.userId} /> : null}
      <PhoneCallHost />
    </PhoneCopyGate>
  );
}
