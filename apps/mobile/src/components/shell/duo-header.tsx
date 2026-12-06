import { SEARCH_WORDS } from '@hfos/core';
import {
  router,
  useNavigation,
  type Href,
  type NativeStackHeaderItem,
  type NativeStackNavigationOptions,
} from 'expo-router';
import * as React from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';

import BAR_MARK from '@/assets/images/handsfreeos-mark-bar.png';
import { Text } from '@/components/ui/text';
import { businessMark } from '@/lib/utils';
import { colors, fonts, useThemeName } from '@/theme';

import { useTopBarGo, type Leading, type TopBarAction } from './app-bar';
import { bellBadge, useBell } from './bell';
import { businessHref } from './business-context';
import { columnRoom, fitColumn } from './duo-column';

type Options = NativeStackNavigationOptions;
type Button = Extract<NativeStackHeaderItem, { type: 'button' }>;
type Menu = Extract<NativeStackHeaderItem, { type: 'menu' }>;

/** One of Apple's buttons, before it's placed in the column or in the "…" menu (./duo-column.ts). */
type Item = {
  key: string;
  label: string;
  icon: NonNullable<Button['icon']>;
  onPress: () => void;
  extra?: Partial<Button>;
};

/**
 * Apple's own top bar, on every screen of the five tabs on the iPhone Duo, in place of the phone's (./app-bar.tsx):
 * the business mark or Back, the title, the screen's own buttons, the bell, Ask HandsFreeOS and Search everything.
 * Every button but the business mark is Apple's own with a symbol, which is what iOS can move into the column down
 * the edge with Back at its top (its "vertical toolbar", Apple's "Designing for iPhone Duo"), once the tab's stack
 * reaches that edge of the screen (src/lib/duo.ts). The business mark is the business's initials, drawn by the app as
 * on every other phone (owner, 5 Dec 2026: a building symbol there "looks like a building instead of the workspace
 * initials"), and so is a screen's `trailing`; what the app draws stays at the top.
 *
 * The column holds only so many buttons above the tabs (./duo-column.ts): the screen's main button (its last
 * action), the bell, Ask HandsFreeOS and Search, in that order, stay while they fit, and the rest go in a "…" menu at
 * the bottom, which wears the bell's count when the bell is in it.
 *
 * Returns what goes on the screen with it: the bell's sheet.
 */
export function useDuoHeader({
  title,
  subtitle,
  leading = 'business',
  first = true,
  back,
  actions,
  trailing,
  ask = true,
  search,
  tabs = true,
}: {
  title?: string;
  subtitle?: string;
  leading?: Leading;
  /** The tab's first screen, where the business switcher leads; on a screen pushed over it, Back does. */
  first?: boolean;
  /** Where Back goes when there's no screen to go back to (opened from a link). */
  back?: Href;
  actions?: readonly TopBarAction[];
  trailing?: React.ReactNode;
  ask?: boolean;
  search?: boolean;
  /** Apple's tab bar is below in the column, so fewer buttons fit there (./duo-column.ts). */
  tabs?: boolean;
}): React.ReactNode {
  const navigation = useNavigation<{ setOptions(options: Options): void; canGoBack(): boolean }>();
  const theme = useThemeName();
  const { width, height } = useWindowDimensions();
  const go = useTopBarGo();
  const bell = useBell();
  const ctx = go.ctx;
  // Not while viewing as a teammate (20261018000100), as in the phone's own top bar.
  const doing = ask && !!ctx && !ctx.viewing;
  const searching = (search ?? leading === 'business') && !!ctx;

  // Apple's bar keeps the buttons it was handed, so each press runs what the screen drew last.
  const latest = React.useRef({ go, bell, actions, ctx, back });
  latest.current = { go, bell, actions, ctx, back };

  // What the screen draws itself at the right goes in through a slot, so a new drawing doesn't hand Apple's bar a
  // whole new set of buttons each time.
  const [slot] = React.useState(createSlot);
  React.useLayoutEffect(() => slot.set(trailing));
  const hasTrailing = trailing != null && trailing !== false;

  const name = ctx?.business.name ?? '';
  const count = bell.count;
  const actionKeys = actions?.map((a) => a.testID).join(' ') ?? '';
  // Pushed over another screen of the tab: Apple's own Back, which iOS puts at the top of the column.
  const canGoBack = navigation.canGoBack();
  const leftKind: 'business' | 'back' | 'close' | 'none' =
    leading === 'none'
      ? 'none'
      : leading === 'close'
        ? 'close'
        : leading === 'business' && first
          ? name
            ? 'business'
            : 'none'
          : canGoBack
            ? 'none'
            : 'back';
  const systemBack = leading !== 'none' && leading !== 'close' && !first && canGoBack;
  // Back or Close sits at the top of the column, so one fewer of the others fits below it.
  const backInColumn = systemBack || leftKind === 'back' || leftKind === 'close';
  const room = columnRoom({ width, height, tabs }) - (backInColumn ? 1 : 0);

  React.useLayoutEffect(() => {
    const c = colors[theme];
    const button = (
      key: string,
      label: string,
      icon: NonNullable<Button['icon']>,
      onPress: () => void,
      extra?: Partial<Button>,
    ): Button => ({
      type: 'button',
      label,
      icon,
      onPress,
      accessibilityLabel: label,
      identifier: key,
      ...extra,
    });
    const goBack = () => {
      const { ctx, back } = latest.current;
      if (router.canGoBack()) router.back();
      else if (back) router.replace(back);
      else if (ctx) router.replace(businessHref(ctx.business.id));
    };
    const left: NativeStackHeaderItem[] =
      leftKind === 'business'
        ? [
            {
              type: 'custom',
              element: (
                <BusinessMark name={name} onPress={() => latest.current.ctx?.openSwitcher()} />
              ),
              hidesSharedBackground: true,
            },
          ]
        : leftKind === 'close'
          ? [button('close', 'Close', { type: 'sfSymbol', name: 'xmark' }, goBack)]
          : leftKind === 'back'
            ? [button('back', 'Back', { type: 'sfSymbol', name: 'chevron.backward' }, goBack)]
            : [];
    const page: Item[] = (actions ?? []).map((a, i) => ({
      key: a.testID,
      label: a.label,
      icon: { type: 'sfSymbol', name: a.sf },
      onPress: () => latest.current.actions?.[i]?.onPress(),
      extra: { tintColor: c.accentText },
    }));
    const bellItem: Item | null = doing
      ? {
          key: 'bell-button',
          label: latest.current.bell.label,
          icon: { type: 'sfSymbol', name: 'bell' },
          onPress: () => latest.current.bell.show(),
          extra:
            count > 0
              ? {
                  badge: {
                    value: bellBadge(count),
                    style: { backgroundColor: c.danger, color: c.onSolid },
                  },
                }
              : undefined,
        }
      : null;
    const askItem: Item | null = doing
      ? {
          key: 'ask-handsfreeos',
          label: 'Ask HandsFreeOS',
          icon: { type: 'image', source: BAR_MARK, tinted: false },
          onPress: () => latest.current.go.ask(),
        }
      : null;
    const searchItem: Item | null = searching
      ? {
          key: 'app-bar-search',
          label: SEARCH_WORDS.box,
          icon: { type: 'sfSymbol', name: 'magnifyingglass' },
          onPress: () => latest.current.go.search(),
        }
      : null;
    const present = (items: (Item | null | undefined)[]) =>
      items.filter((i): i is Item => i != null);
    // Left to right, as the phone's own top bar has them; top to bottom in the column.
    const order = present([...page, bellItem, askItem, searchItem]);
    // What stays when they don't all fit: the screen's main button (its last), then the bell, Ask and Search.
    const importance = present([page.at(-1), bellItem, askItem, searchItem, ...page.slice(0, -1)]);
    const { shown, more } = fitColumn(importance, room, order);
    const shownPage = shown.filter((i) => page.includes(i));
    const shownRest = shown.filter((i) => !page.includes(i));
    const toButton = (i: Item) => button(i.key, i.label, i.icon, i.onPress, i.extra);
    const moreMenu: Menu = {
      type: 'menu',
      label: 'More',
      accessibilityLabel: 'More buttons',
      identifier: 'duo-more',
      icon: { type: 'sfSymbol', name: 'ellipsis' },
      ...(bellItem && more.includes(bellItem) && count > 0
        ? {
            badge: {
              value: bellBadge(count),
              style: { backgroundColor: c.danger, color: c.onSolid },
            },
          }
        : {}),
      menu: {
        items: more.map((i) => ({
          type: 'action',
          label: i.label,
          icon: i.icon,
          onPress: i.onPress,
        })),
      },
    };
    const right: NativeStackHeaderItem[] = [
      ...shownPage.map(toButton),
      ...(hasTrailing
        ? [{ type: 'custom' as const, element: <Slot slot={slot} />, hidesSharedBackground: true }]
        : []),
      ...shownRest.map(toButton),
      ...(more.length > 0 ? [moreMenu] : []),
    ];
    navigation.setOptions({
      headerShown: true,
      title: title ?? '',
      headerTitle: subtitle
        ? () => <TitleWithSubtitle title={title} subtitle={subtitle} />
        : undefined,
      headerLargeTitleEnabled: false,
      headerShadowVisible: true,
      headerBackVisible: systemBack,
      headerBackButtonDisplayMode: 'minimal',
      headerStyle: { backgroundColor: c.card },
      headerTintColor: c.text2,
      headerTitleStyle: { color: c.text, fontFamily: fonts.sans, fontSize: 17, fontWeight: '600' },
      unstable_headerLeftItems: () => left,
      unstable_headerRightItems: () => right,
    });
    // `actions` by their buttons: a screen hands over new ones each time it draws.
  }, [
    navigation,
    theme,
    title,
    subtitle,
    actionKeys,
    hasTrailing,
    slot,
    doing,
    count,
    searching,
    name,
    leftKind,
    systemBack,
    room,
  ]);

  return doing ? bell.sheet : null;
}

type SlotStore = {
  get(): React.ReactNode;
  set(node: React.ReactNode): void;
  subscribe(listener: () => void): () => void;
};

function createSlot(): SlotStore {
  let node: React.ReactNode = null;
  const listeners = new Set<() => void>();
  return {
    get: () => node,
    set(next) {
      if (next === node) return;
      node = next;
      for (const listener of listeners) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

function Slot({ slot }: { slot: SlotStore }) {
  const node = React.useSyncExternalStore(slot.subscribe, slot.get, slot.get);
  return <View className="flex-row items-center">{node}</View>;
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
