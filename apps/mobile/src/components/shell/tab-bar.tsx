import type { BottomTabBarProps } from 'expo-router/js-tabs';
import type { SFSymbol } from 'expo-symbols';
import type { LucideIcon } from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CalendarDays, Ellipsis, House, Inbox, SquareKanban } from '@/components/icons';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

export interface Tab {
  /** The tab's route: each tab is a stack of its own (./tab-stack.tsx), named for its folder. */
  readonly name: string;
  readonly label: string;
  readonly icon: LucideIcon;
  /** The same picture from Apple's symbols, for Apple's own tab bar on the iPhone Duo (./duo-tabs.tsx). */
  readonly sf: { readonly default: SFSymbol; readonly selected: SFSymbol };
  readonly testID: string;
}

export const TABS: readonly Tab[] = [
  {
    name: '(home)',
    label: 'Home',
    icon: House,
    sf: { default: 'house', selected: 'house.fill' },
    testID: 'tab-home',
  },
  {
    name: '(inbox)',
    label: 'Inbox',
    icon: Inbox,
    sf: { default: 'tray', selected: 'tray.fill' },
    testID: 'tab-inbox',
  },
  {
    name: '(pipeline)',
    label: 'Pipeline',
    icon: SquareKanban,
    sf: { default: 'rectangle.split.3x1', selected: 'rectangle.split.3x1.fill' },
    testID: 'tab-pipeline',
  },
  {
    name: '(calendar)',
    label: 'Calendar',
    icon: CalendarDays,
    sf: { default: 'calendar', selected: 'calendar' },
    testID: 'tab-calendar',
  },
  {
    name: '(more)',
    label: 'More',
    icon: Ellipsis,
    sf: { default: 'ellipsis', selected: 'ellipsis' },
    testID: 'tab-more',
  },
];

/**
 * The five tabs, as the web's phone bottom bar draws them: Home, Inbox, Pipeline, Calendar and More, the chosen one in
 * the accent colour. The counts on Home and Inbox arrive with those screens.
 */
export function TabBar({ state, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  return (
    <View
      role="tablist"
      className="flex-row border-t border-border bg-card"
      style={{ paddingBottom: Math.max(insets.bottom, 6) }}
    >
      {state.routes.map((route, index) => {
        const tab = TABS.find((t) => t.name === route.name);
        if (!tab) return null;
        const focused = state.index === index;
        return (
          <Pressable
            key={route.key}
            role="tab"
            accessibilityLabel={tab.label}
            accessibilityState={{ selected: focused }}
            testID={tab.testID}
            onPress={() => {
              const event = navigation.emit({
                type: 'tabPress',
                target: route.key,
                canPreventDefault: true,
              });
              if (!focused && !event.defaultPrevented)
                navigation.navigate(route.name, route.params);
            }}
            className="h-[52px] flex-1 items-center justify-center gap-[3px]"
          >
            <Icon
              as={tab.icon}
              strokeWidth={focused ? 2 : 1.5}
              className={cn('size-6', focused ? 'text-accent-text' : 'text-text-3')}
            />
            <Text
              className={cn(
                'text-[11px] font-medium',
                focused ? 'text-accent-text' : 'text-text-3',
              )}
            >
              {tab.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
