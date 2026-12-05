import { Tabs } from 'expo-router/js-tabs';
import * as React from 'react';

import { BusinessCopyGate } from '@/components/copy/copy-gate';
import { DuoTabs } from '@/components/shell/duo-tabs';
import { TABS, TabBar } from '@/components/shell/tab-bar';
import { isDuo } from '@/lib/duo';
import { useLock } from '@/lib/lock';
import { pushRegistration } from '@/push/device';

/**
 * Home, Inbox, Pipeline, Calendar and More (§42), once the business's copy is on the phone. The first time they show
 * after signing in is when the phone asks to send notifications (on Android 13 and later, POST_NOTIFICATIONS). On the
 * iPhone Duo they're in Apple's own tab bar, which iOS moves to the side column (src/lib/duo.ts).
 */
export default function TabsLayout() {
  // Decided once: switching tab bars would start every tab again.
  const [duo] = React.useState(isDuo);
  return (
    <BusinessCopyGate>
      <AskForNotifications />
      {duo ? (
        <DuoTabs />
      ) : (
        <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false }}>
          {TABS.map((tab) => (
            <Tabs.Screen key={tab.name} name={tab.name} options={{ title: tab.label }} />
          ))}
        </Tabs>
      )}
    </BusinessCopyGate>
  );
}

/** Asks once, when the business's screens first show and the app is unlocked (the phone remembers the answer). */
function AskForNotifications() {
  const { locked } = useLock();
  React.useEffect(() => {
    if (!locked) void pushRegistration.askOnce();
  }, [locked]);
  return null;
}
