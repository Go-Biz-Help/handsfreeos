import { SEARCH_WORDS } from '@hfos/core';
import {
  router,
  useNavigation,
  type Href,
  type NativeStackHeaderItem,
  type NativeStackNavigationOptions,
} from 'expo-router';
import type { SFSymbol } from 'expo-symbols';
import * as React from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import BAR_MARK from '@/assets/images/handsfreeos-mark-bar.png';
import { Search } from '@/components/icons';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { businessMark } from '@/lib/utils';
import { colors, fonts, useThemeName } from '@/theme';

import { useTopBarGo, type Leading } from './app-bar';
import { bellBadge, useBell } from './bell';
import { BrandMark } from './brand';
import { businessHref } from './business-context';
import { columnRoom, fitColumn, uprightOpen } from './duo-column';

type Options = NativeStackNavigationOptions;
type Button = Extract<NativeStackHeaderItem, { type: 'button' }>;
type Menu = Extract<NativeStackHeaderItem, { type: 'menu' }>;
type MenuEntry = Menu['menu']['items'][number];

/**
 * One of a screen's own buttons in Apple's bar on the iPhone Duo, which iOS puts in the column down the edge (or, when
 * it doesn't fit, the "…" menu at its bottom). A top bar's `TopBarAction` (./app-bar.tsx) is one; a screen passes
 * more as `column` (./screen.tsx) to move its own rows of buttons off the page there.
 */
export interface ColumnAction {
  readonly label: string;
  readonly sf: SFSymbol;
  readonly onPress?: () => void;
  readonly testID: string;
  readonly disabled?: boolean;
  /** Deletes or cancels something: red, in the column and in the "…". */
  readonly destructive?: boolean;
  /** Comes before the bell, Ask HandsFreeOS and Search for a place in the column. With none marked, the last does. */
  readonly keep?: boolean;
  /** A menu of choices instead of a button (a filter, Text or Email), what's picked ticked. */
  readonly choices?: readonly ColumnChoice[];
}

/** One choice in a column button's menu, or a titled group of them. */
export type ColumnChoice =
  | {
      readonly label: string;
      readonly sf?: SFSymbol;
      readonly on?: boolean;
      readonly disabled?: boolean;
      readonly onPress: () => void;
    }
  | { readonly label: string; readonly group: readonly ColumnChoice[] };

/** One of Apple's buttons, before it's placed in the column or in the "…" menu (./duo-column.ts). */
type Item = {
  key: string;
  label: string;
  icon: NonNullable<Button['icon']>;
  onPress: () => void;
  extra?: Partial<Button>;
  disabled?: boolean;
  destructive?: boolean;
  /** Its menu, when it's a menu of choices rather than a button. */
  menu?: MenuEntry[];
};

/** Apple's top bar in the app's colours: also set by the stack before a screen hands it its buttons. */
export function appleBarLook(theme: ReturnType<typeof useThemeName>): Options {
  const c = colors[theme];
  return {
    headerLargeTitleEnabled: false,
    headerShadowVisible: true,
    headerBackButtonDisplayMode: 'minimal',
    headerStyle: { backgroundColor: c.card },
    headerTintColor: c.text2,
    headerTitleStyle: { color: c.text, fontFamily: fonts.sans, fontSize: 17, fontWeight: '600' },
  };
}

/** What a screen's buttons are, so Apple's bar is handed new ones only when they change. */
function keyOf(actions: readonly ColumnAction[] | undefined): string {
  const choice = (c: ColumnChoice): string =>
    'group' in c
      ? `${c.label}[${c.group.map(choice).join(',')}]`
      : `${c.label}${c.on ? '+' : ''}${c.disabled ? '-' : ''}`;
  return (actions ?? [])
    .map(
      (a) =>
        `${a.testID}${a.disabled ? '-' : ''}${a.destructive ? '!' : ''}${a.choices ? `{${a.choices.map(choice).join(',')}}` : ''}`,
    )
    .join(' ');
}

/** The choice at `path` in a column button's menu, as the screen drew it last. */
function choiceAt(choices: readonly ColumnChoice[] | undefined, path: readonly number[]) {
  let list = choices;
  let found: ColumnChoice | undefined;
  for (const i of path) {
    found = list?.[i];
    list = found && 'group' in found ? found.group : undefined;
  }
  return found && !('group' in found) ? found : undefined;
}

/**
 * Apple's own top bar, on every screen of the five tabs on the iPhone Duo, in place of the phone's (./app-bar.tsx):
 * the business mark or Back, the title, the screen's own buttons, the bell, Ask HandsFreeOS and Search everything.
 * Every button but the business mark is Apple's own with a symbol, which is what iOS can move into the column down
 * the edge with Back at its top (its "vertical toolbar", Apple's "Designing for iPhone Duo"), once the tab's stack
 * reaches that edge of the screen (src/lib/duo.ts). The business mark is the business's initials, drawn by the app as
 * on every other phone (owner, 5 Dec 2026: a building symbol there "looks like a building instead of the workspace
 * initials"), and so is a screen's `trailing`; what the app draws stays at the top.
 *
 * On a screen pushed over the tabs (`tabs: false`), the same bar, with Apple's Back at the top of the column and room
 * for more below it, since the tabs aren't there.
 *
 * The column holds only so many buttons (./duo-column.ts): the screen's main buttons (those marked `keep`, else its
 * last), the bell, Ask HandsFreeOS and Search, in that order, stay while they fit, and the rest go in a "…" menu at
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
  bell: withBell = true,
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
  /** The screen's own buttons: a top bar's `TopBarAction`s, or a screen's `column`. */
  actions?: readonly ColumnAction[];
  trailing?: React.ReactNode;
  ask?: boolean;
  /** The bell beside Ask HandsFreeOS: not on a conversation, which has none on any phone. */
  bell?: boolean;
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
  const actionKeys = keyOf(actions);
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
  // On a tab's first screen, with the column down the edge, Search everything (as a search bar) and Ask HandsFreeOS
  // sit at the top beside the title, in the room the column's buttons left there (the owner, 6 Dec 2026). They're
  // drawn by the app, so iOS leaves them at the top. Held upright there's no column and the bar along the top is full.
  // The whole row, business mark first, is one item at the bar's left, with no title of Apple's beside it. Not the
  // bar's title: iOS centres a drawn title whatever sits at its left (it covered the title's start, build of 6 Dec),
  // and gives it no size of its own on iOS 26, so it's drawn but takes no taps (Ask did nothing, owner 6 Dec 2026).
  // An item at the left is sized from what the app draws, and takes taps all across.
  const insets = useSafeAreaInsets();
  const topSearch =
    leftKind === 'business' && !subtitle && (doing || searching) && !uprightOpen({ width, height });
  const rowWidth = Math.max(
    TOP_SEARCH_LEAST,
    Math.round(width - insets.left - insets.right - 2 * TOP_BAR_MARGIN - TOP_BAR_SPARE),
  );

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
    // A column button's choices, each pressing what the screen drew last.
    const entries = (
      i: number,
      choices: readonly ColumnChoice[],
      path: readonly number[] = [],
    ): MenuEntry[] =>
      choices.map((c, j) =>
        'group' in c
          ? {
              type: 'submenu',
              label: c.label,
              inline: true,
              items: entries(i, c.group, [...path, j]),
            }
          : {
              type: 'action',
              label: c.label,
              ...(c.sf ? { icon: { type: 'sfSymbol' as const, name: c.sf } } : {}),
              ...(c.on ? { state: 'on' as const } : {}),
              ...(c.disabled ? { disabled: true } : {}),
              onPress: () =>
                choiceAt(latest.current.actions?.[i]?.choices, [...path, j])?.onPress(),
            },
      );
    const goBack = () => {
      const { ctx, back } = latest.current;
      if (router.canGoBack()) router.back();
      else if (back) router.replace(back);
      else if (ctx) router.replace(businessHref(ctx.business.id));
    };
    const left: NativeStackHeaderItem[] =
      leftKind === 'business' && topSearch
        ? [
            {
              type: 'custom',
              element: (
                <TopSearch
                  title={title ?? ''}
                  width={rowWidth}
                  name={name}
                  onSwitch={() => latest.current.ctx?.openSwitcher()}
                  onSearch={searching ? () => latest.current.go.search() : undefined}
                  onAsk={doing ? () => latest.current.go.ask() : undefined}
                />
              ),
              hidesSharedBackground: true,
            },
          ]
        : leftKind === 'business'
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
      onPress: () => latest.current.actions?.[i]?.onPress?.(),
      extra: { tintColor: a.destructive ? c.danger : c.accentText },
      disabled: a.disabled,
      destructive: a.destructive,
      menu: a.choices ? entries(i, a.choices) : undefined,
    }));
    const kept = page.filter((_, i) => actions?.[i]?.keep);
    const main = kept.length > 0 ? kept : page.slice(-1);
    const bellItem: Item | null =
      doing && withBell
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
    const askItem: Item | null =
      doing && !topSearch
        ? {
            key: 'ask-handsfreeos',
            label: 'Ask HandsFreeOS',
            icon: { type: 'image', source: BAR_MARK, tinted: false },
            onPress: () => latest.current.go.ask(),
          }
        : null;
    const searchItem: Item | null =
      searching && !topSearch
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
    // What stays when they don't all fit: the screen's main buttons, then the bell, Ask and Search.
    const importance = present([
      ...main,
      bellItem,
      askItem,
      searchItem,
      ...page.filter((i) => !main.includes(i)),
    ]);
    const { shown, more } = fitColumn(importance, room, order);
    const shownPage = shown.filter((i) => page.includes(i));
    const shownRest = shown.filter((i) => !page.includes(i));
    const toButton = (i: Item): NativeStackHeaderItem =>
      i.menu
        ? {
            type: 'menu',
            label: i.label,
            accessibilityLabel: i.label,
            identifier: i.key,
            icon: i.icon,
            ...(i.extra?.tintColor ? { tintColor: i.extra.tintColor } : {}),
            ...(i.disabled ? { disabled: true } : {}),
            menu: { title: i.label, items: i.menu },
          }
        : button(i.key, i.label, i.icon, i.onPress, {
            ...i.extra,
            ...(i.disabled ? { disabled: true } : {}),
          });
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
        items: more.map((i): MenuEntry =>
          i.menu
            ? { type: 'submenu', label: i.label, icon: i.icon, items: i.menu }
            : {
                type: 'action',
                label: i.label,
                icon: i.icon,
                onPress: i.onPress,
                ...(i.disabled ? { disabled: true } : {}),
                ...(i.destructive ? { destructive: true } : {}),
              },
        ),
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
      ...appleBarLook(theme),
      headerShown: true,
      title: title ?? '',
      // The title is in the row at the left (above), so Apple's stays empty.
      headerTitle: topSearch
        ? ''
        : subtitle
          ? () => <TitleWithSubtitle title={title} subtitle={subtitle} />
          : undefined,
      headerBackVisible: systemBack,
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
    withBell,
    topSearch,
    rowWidth,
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

/** Apple's bar keeps this much clear at each end; the drawn row spans the rest, less a little to spare. */
const TOP_BAR_MARGIN = 20;
/** Left over beside the row, so iOS never has to squeeze it (a squeezed item's far end takes no taps). */
const TOP_BAR_SPARE = 16;
const TOP_SEARCH_LEAST = 200;

/**
 * The business mark, the title, Search everything as a search bar and Ask HandsFreeOS, along the top of a tab's first
 * screen on the Duo. The search bar opens Search everything, as the magnifier does on other phones.
 */
function TopSearch({
  title,
  width,
  name,
  onSwitch,
  onSearch,
  onAsk,
}: {
  title: string;
  width: number;
  name: string;
  onSwitch: () => void;
  onSearch?: () => void;
  onAsk?: () => void;
}) {
  return (
    <View style={{ width }} className="flex-row items-center gap-2.5" testID="duo-top-search">
      <BusinessMark name={name} onPress={onSwitch} />
      <Text role="heading" numberOfLines={1} className="shrink text-[17px] font-semibold">
        {title}
      </Text>
      {onSearch ? (
        <Pressable
          role="button"
          accessibilityLabel={SEARCH_WORDS.box}
          testID="app-bar-search"
          onPress={onSearch}
          className="h-9 min-w-[120px] max-w-[440px] flex-1 flex-row items-center gap-2 rounded-full bg-card-2 px-3 active:opacity-80"
        >
          <Icon as={Search} className="size-4 text-text-3" />
          <Text numberOfLines={1} className="flex-1 text-[15px] text-text-3">
            {SEARCH_WORDS.box}
          </Text>
        </Pressable>
      ) : (
        <View className="flex-1" />
      )}
      {onAsk ? (
        <Pressable
          role="button"
          accessibilityLabel="Ask HandsFreeOS"
          testID="ask-handsfreeos"
          hitSlop={5}
          onPress={onAsk}
          className="size-9 items-center justify-center rounded-full bg-card-2 active:opacity-80"
        >
          <BrandMark size={22} />
        </Pressable>
      ) : null}
    </View>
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
