import { SEARCH_WORDS } from '@hfos/core';
import {
  useNavigation,
  type NativeStackHeaderItem,
  type NativeStackNavigationOptions,
} from 'expo-router';
import * as React from 'react';
import { Pressable, View } from 'react-native';

import BAR_MARK from '@/assets/images/handsfreeos-mark-bar.png';
import { Text } from '@/components/ui/text';
import { businessMark } from '@/lib/utils';
import { colors, fonts, useThemeName } from '@/theme';

import { useTopBarGo, type TopBarAction } from './app-bar';
import { bellBadge, useBell } from './bell';

type Options = NativeStackNavigationOptions;

/**
 * Apple's own top bar, on the first screen of each tab on the iPhone Duo, in place of the phone's (./app-bar.tsx): the
 * business mark, the title, the screen's own buttons, the bell, Ask HandsFreeOS and Search everything. On the outer
 * screen and on the inner one held sideways, iOS moves the buttons into the column down the right edge, with the tab
 * bar; held upright they stay at the top (Apple's "Designing for iPhone Duo"). A bar the app draws can't move there.
 *
 * Returns what goes on the screen with it: the bell's sheet.
 */
export function useDuoHeader({
  title,
  subtitle,
  actions,
  trailing,
  ask = true,
  search = true,
}: {
  title?: string;
  subtitle?: string;
  actions?: readonly TopBarAction[];
  trailing?: React.ReactNode;
  ask?: boolean;
  search?: boolean;
}): React.ReactNode {
  const navigation = useNavigation<{ setOptions(options: Options): void }>();
  const theme = useThemeName();
  const go = useTopBarGo();
  const bell = useBell();
  const ctx = go.ctx;
  // Not while viewing as a teammate (20261018000100), as in the phone's own top bar.
  const doing = ask && !!ctx && !ctx.viewing;

  // Apple's bar keeps the buttons it was handed, so each press runs what the screen drew last.
  const latest = React.useRef({ go, bell, actions, ctx });
  latest.current = { go, bell, actions, ctx };

  const name = ctx?.business.name ?? '';
  const count = bell.count;
  const actionKeys = actions?.map((a) => a.testID).join(' ') ?? '';

  React.useLayoutEffect(() => {
    const c = colors[theme];
    const button = (
      key: string,
      label: string,
      icon: NonNullable<Extract<NativeStackHeaderItem, { type: 'button' }>['icon']>,
      onPress: () => void,
      extra?: Partial<Extract<NativeStackHeaderItem, { type: 'button' }>>,
    ): NativeStackHeaderItem => ({
      type: 'button',
      label,
      icon,
      onPress,
      accessibilityLabel: label,
      identifier: key,
      ...extra,
    });
    // Left to right, as the phone's own top bar has them.
    const right: NativeStackHeaderItem[] = [
      ...(actions ?? []).map((a, i) =>
        button(
          a.testID,
          a.label,
          { type: 'sfSymbol', name: a.sf },
          () => latest.current.actions?.[i]?.onPress(),
          { tintColor: c.accentText },
        ),
      ),
      ...(trailing
        ? [{ type: 'custom' as const, element: <>{trailing}</>, hidesSharedBackground: true }]
        : []),
      ...(doing
        ? [
            button(
              'bell-button',
              latest.current.bell.label,
              { type: 'sfSymbol', name: 'bell' },
              () => latest.current.bell.show(),
              count > 0
                ? {
                    badge: {
                      value: bellBadge(count),
                      style: { backgroundColor: c.danger, color: c.onSolid },
                    },
                  }
                : undefined,
            ),
            button(
              'ask-handsfreeos',
              'Ask HandsFreeOS',
              { type: 'image', source: BAR_MARK, tinted: false },
              () => latest.current.go.ask(),
            ),
          ]
        : []),
      ...(search && name
        ? [
            button(
              'app-bar-search',
              SEARCH_WORDS.box,
              { type: 'sfSymbol', name: 'magnifyingglass' },
              () => latest.current.go.search(),
            ),
          ]
        : []),
    ];
    navigation.setOptions({
      headerShown: true,
      title: title ?? '',
      headerTitle: subtitle
        ? () => <TitleWithSubtitle title={title} subtitle={subtitle} />
        : undefined,
      headerLargeTitleEnabled: false,
      headerShadowVisible: true,
      headerStyle: { backgroundColor: c.card },
      headerTintColor: c.text2,
      headerTitleStyle: { color: c.text, fontFamily: fonts.sans, fontSize: 17, fontWeight: '600' },
      unstable_headerLeftItems: () =>
        name
          ? [
              {
                type: 'custom',
                element: (
                  <BusinessMark name={name} onPress={() => latest.current.ctx?.openSwitcher()} />
                ),
                hidesSharedBackground: true,
              },
            ]
          : [],
      unstable_headerRightItems: () => right,
    });
    // `actions` by their buttons: a screen hands over new ones each time it draws.
  }, [navigation, theme, title, subtitle, actionKeys, trailing, doing, count, search, name]);

  return doing ? bell.sheet : null;
}

/** The business mark at the left, as on the phone's top bar: it opens the switcher. */
function BusinessMark({ name, onPress }: { name: string; onPress: () => void }) {
  return (
    <Pressable
      role="button"
      accessibilityLabel={`Switch business. Now: ${name}`}
      testID="business-mark"
      hitSlop={5}
      onPress={onPress}
      className="size-[34px] items-center justify-center rounded-[9px] bg-accent-soft-2 active:opacity-80"
    >
      <Text className="text-xs font-bold tracking-[0.3px] text-accent-text">
        {businessMark(name)}
      </Text>
    </Pressable>
  );
}

function TitleWithSubtitle({ title, subtitle }: { title?: string; subtitle: string }) {
  return (
    <View className="items-center">
      <Text role="heading" numberOfLines={1} className="text-[17px] font-semibold">
        {title ?? ''}
      </Text>
      <Text numberOfLines={1} className="text-xs text-text-3">
        {subtitle}
      </Text>
    </View>
  );
}
