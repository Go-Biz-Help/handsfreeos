import { useSegments } from 'expo-router';
import { NativeTabs } from 'expo-router/unstable-native-tabs';
import * as React from 'react';

import { colors, fonts, useThemeName } from '@/theme';

import { stepsAside } from './duo-column';
import { TABS } from './tab-bar';

/**
 * The five tabs on the iPhone Duo, in Apple's own tab bar rather than the phone's (./tab-bar.tsx): iOS puts it in the
 * column down the edge (its "vertical tab bar") on the outer screen and on the inner one held sideways, and at the
 * bottom held upright (Apple's "Designing for iPhone Duo"). It does that only while the tabs reach that edge of the
 * screen, so no stack above them pads them clear of the column (src/lib/duo.ts). Each tab's screens keep clear of the
 * bar themselves (./screen.tsx), so iOS doesn't move their scrolling too.
 */
export function DuoTabs() {
  const theme = useThemeName();
  const hidden = useTabsStepAside();
  const c = colors[theme];
  const label = { fontFamily: fonts.sans, fontWeight: '500' } as const;
  return (
    <NativeTabs
      tintColor={c.accentText}
      iconColor={{ default: c.text3, selected: c.accentText }}
      labelStyle={{
        default: { ...label, color: c.text3 },
        selected: { ...label, color: c.accentText },
      }}
      badgeBackgroundColor={c.danger}
      minimizeBehavior="never"
      hidden={hidden}
      unstable_nativeProps={{ colorScheme: theme }}
    >
      {TABS.map((tab) => (
        <NativeTabs.Trigger
          key={tab.name}
          name={tab.name}
          testID={tab.testID}
          disableAutomaticContentInsets
        >
          <NativeTabs.Trigger.Icon sf={tab.sf} />
          <NativeTabs.Trigger.Label>{tab.label}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      ))}
    </NativeTabs>
  );
}

/**
 * Whether the tabs step aside: on a screen More opened (Money, Settings, an add-on), not on More's own list, so that
 * screen has the whole column for its buttons and Back brings the tabs back (the owner's pick, 6 Dec 2026). A screen
 * pushed over the tabs from one of those (a customer from Customers) leaves it as it was, so the tabs don't come back
 * under it and then leave again on the way back.
 */
export function useTabsStepAside(): boolean {
  const segments = useSegments() as readonly string[];
  const last = React.useRef(false);
  const at = segments.indexOf('(tabs)');
  if (at >= 0) last.current = stepsAside(segments.slice(at + 1));
  return last.current;
}
