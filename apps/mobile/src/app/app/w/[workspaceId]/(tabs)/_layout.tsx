import { Tabs } from 'expo-router/js-tabs';
import * as React from 'react';

import { BusinessCopyGate } from '@/components/copy/copy-gate';
import { TABS, TabBar } from '@/components/shell/tab-bar';
import { useDuoColumn } from '@/lib/duo';
import { useLock } from '@/lib/lock';
import { pushRegistration } from '@/push/device';

/**
 * Home, Inbox, Pipeline, Calendar and More (§42), once the business's copy is on the phone. The first time they show
 * after signing in is when the phone asks to send notifications (on Android 13 and later, POST_NOTIFICATIONS). On the
 * iPhone Duo the tab bar stands in the column iOS keeps down the edge, whenever there is one (src/lib/duo.ts).
 */
export default function TabsLayout() {
  const column = useDuoColumn();
  return (
    <BusinessCopyGate>
      <AskForNotifications />
      <Tabs
        tabBar={(props) => <TabBar {...props} />}
        screenOptions={{ headerShown: false, tabBarPosition: column?.edge ?? 'bottom' }}
      >
        {TABS.map((tab) => (
          <Tabs.Screen key={tab.name} name={tab.name} options={{ title: tab.label }} />
        ))}
      </Tabs>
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
