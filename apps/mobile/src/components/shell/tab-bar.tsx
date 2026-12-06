import type { BottomTabBarProps } from 'expo-router/js-tabs';
import type { SFSymbol } from 'expo-symbols';
import type { LucideIcon } from 'lucide-react-native';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CalendarDays, Ellipsis, House, Inbox, SquareKanban } from '@/components/icons';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { DUO_STATUS_ROOM, useDuoColumn } from '@/lib/duo';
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

/** In the bottom bar a tab is this tall, above the phone's own inset. */
const BAR_TAB = 52;
/** A tab in the column is this tall, and they sit this far apart, inside this much padding, this far from its sides. */
const RAIL_TAB = 56;
const RAIL_GAP = 4;
const RAIL_PAD = 6;
const RAIL_MARGIN = 5;
const RAIL_BORDER = 1;
const RAIL_HEIGHT =
  TABS.length * RAIL_TAB + (TABS.length - 1) * RAIL_GAP + (RAIL_PAD + RAIL_BORDER) * 2;

type Column = { edge: 'left' | 'right'; width: number } | null;

/** In the column, the tabs sit in the middle of the screen's height when that keeps them below the time. */
const railInMiddle = (height: number) => height >= DUO_STATUS_ROOM * 2 + RAIL_HEIGHT;

/**
 * Where a tab is on the screen, for what points at one (the tour, components/onboarding/phone-tour.tsx): in the bar
 * along the bottom, or in the iPhone Duo's column.
 */
export function tabFrame(
  index: number,
  screen: { width: number; height: number; bottom: number; column: Column },
): { left: number; top: number; width: number; height: number } {
  const { width, height, bottom, column } = screen;
  if (!column) {
    const tab = width / TABS.length;
    return {
      left: index * tab,
      top: height - Math.max(bottom, 6) - BAR_TAB,
      width: tab,
      height: BAR_TAB,
    };
  }
  const inside = RAIL_MARGIN + RAIL_BORDER + RAIL_PAD;
  const railTop = railInMiddle(height)
    ? (height - RAIL_HEIGHT) / 2
    : height - Math.max(bottom, 8) - RAIL_HEIGHT;
  return {
    left: (column.edge === 'right' ? width - column.width : 0) + inside,
    top: railTop + RAIL_BORDER + RAIL_PAD + index * (RAIL_TAB + RAIL_GAP),
    width: column.width - inside * 2,
    height: RAIL_TAB,
  };
}

/**
 * The five tabs, as the web's phone bottom bar draws them: Home, Inbox, Pipeline, Calendar and More, the chosen one in
 * the accent colour. The counts on Home and Inbox arrive with those screens.
 *
 * On the iPhone Duo, while iOS keeps its column down the edge (src/lib/duo.ts), they go in that column instead, one
 * above the other below the time and signal, in the middle of the screen's height when there's room: the tabs' layout
 * puts this bar at that side then (owner, 5 Dec 2026: "the bottom buttons are still not on the side").
 */
export function TabBar({ state, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const column = useDuoColumn();
  const { height } = useWindowDimensions();

  const tabs = state.routes.map((route, index) => {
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
          if (!focused && !event.defaultPrevented) navigation.navigate(route.name, route.params);
        }}
        className={cn(
          'items-center justify-center gap-[3px]',
          column
            ? cn('self-stretch rounded-[20px] active:bg-card-2', focused && 'bg-accent-soft-2')
            : 'flex-1',
        )}
        style={{ height: column ? RAIL_TAB : BAR_TAB }}
      >
        <Icon
          as={tab.icon}
          strokeWidth={focused ? 2 : 1.5}
          className={cn('size-6', focused ? 'text-accent-text' : 'text-text-3')}
        />
        <Text
          numberOfLines={1}
          // In the column a word has only the column's width, however large the phone's text is set.
          maxFontSizeMultiplier={column ? 1.15 : undefined}
          className={cn('text-[11px] font-medium', focused ? 'text-accent-text' : 'text-text-3')}
        >
          {tab.label}
        </Text>
      </Pressable>
    );
  });

  if (column) {
    // If the middle of the screen's height would put it under the time, as low as it goes.
    const middle = railInMiddle(height);
    return (
      <View
        className={cn('items-center bg-bg', middle ? 'justify-center' : 'justify-end')}
        style={{
          width: column.width,
          paddingTop: DUO_STATUS_ROOM,
          paddingBottom: middle ? DUO_STATUS_ROOM : Math.max(insets.bottom, 8),
        }}
        testID="tab-rail"
      >
        <View
          role="tablist"
          className="self-stretch rounded-[26px] border-border bg-card"
          style={{
            marginHorizontal: RAIL_MARGIN,
            borderWidth: RAIL_BORDER,
            padding: RAIL_PAD,
            gap: RAIL_GAP,
          }}
        >
          {tabs}
        </View>
      </View>
    );
  }

  return (
    <View
      role="tablist"
      className="flex-row border-t border-border bg-card"
      style={{ paddingBottom: Math.max(insets.bottom, 6) }}
    >
      {tabs}
    </View>
  );
}
