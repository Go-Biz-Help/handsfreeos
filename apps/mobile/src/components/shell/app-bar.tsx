import { SEARCH_WORDS } from '@hfos/core';
import { router, type Href } from 'expo-router';
import type { SFSymbol } from 'expo-symbols';
import type { LucideIcon } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ChevronLeft, Search, X } from '@/components/icons';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { businessMark, cn } from '@/lib/utils';

import { askHref, usePhonePageRecord, usePhoneScreenPath } from '@/assistant/page-record';
import { searchScreenHref } from '@/search/href';

import { BellButton } from './bell';
import { BrandMark } from './brand';
import { businessHref, useOptionalBusiness } from './business-context';

export type Leading = 'business' | 'back' | 'close' | 'none';

/**
 * A button of the screen's own in the top bar, beside the bell (Inbox's New message). Given as a picture rather than
 * drawn, so on the iPhone Duo Apple's top bar can show it, and iOS can move it to the side column (./duo-header.tsx).
 */
export interface TopBarAction {
  readonly label: string;
  readonly icon: LucideIcon;
  /** The same picture from Apple's symbols, for the Duo. */
  readonly sf: SFSymbol;
  readonly onPress: () => void;
  readonly testID: string;
}

/** Where the top bar's own buttons go: Ask HandsFreeOS, with what's on screen, and Search everything. */
export function useTopBarGo() {
  const ctx = useOptionalBusiness();
  // Ask HandsFreeOS is asked from somewhere: the customer, lead or conversation on screen goes with the question.
  const record = usePhonePageRecord(ctx?.business.id ?? '');
  // And the screen itself, so it knows which page or setting is open.
  const screen = usePhoneScreenPath(ctx?.business.id ?? '');
  return {
    ctx,
    ask: () => {
      if (ctx) router.push(askHref(ctx.business.id, record, screen) as Href);
    },
    search: () => {
      if (ctx) router.push(searchScreenHref(ctx.business.id) as Href);
    },
  };
}

/**
 * The top bar of every screen, as the phone boards draw it: the business mark at the left (it opens the switcher),
 * or Back or Close on a screen opened from another; the title; and Ask HandsFreeOS at the right, always one tap away,
 * with the bell beside it for the person's notifications and the add-ons' alerts still open (./bell.tsx), then Search
 * everything on a business's own screens (design/m10, the top bar).
 */
export function AppBar({
  title,
  subtitle,
  leading = 'business',
  back,
  actions,
  trailing,
  ask = true,
  search,
  inset = true,
  testID,
}: {
  title?: string;
  /** A second line under the title: "New customer · made 9:51 AM". */
  subtitle?: string;
  leading?: Leading;
  /** Where Back goes when there's no screen to go back to (opened from a link). */
  back?: Href;
  actions?: readonly TopBarAction[];
  trailing?: React.ReactNode;
  ask?: boolean;
  /** Search everything's button: on by default where the business mark leads. */
  search?: boolean;
  /** Room for the time and signal above it: not in a pane of another screen, which has it already. */
  inset?: boolean;
  testID?: string;
}) {
  const insets = useSafeAreaInsets();
  const go = useTopBarGo();
  const ctx = go.ctx;
  const goBack = () => {
    if (router.canGoBack()) router.back();
    else if (back) router.replace(back);
    else if (ctx) router.replace(businessHref(ctx.business.id));
  };
  return (
    <View
      className="border-b border-border bg-card"
      style={{ paddingTop: inset ? insets.top : 0 }}
      testID={testID}
    >
      <View
        className={cn(
          'h-[52px] flex-row items-center pr-1.5',
          leading === 'business' ? 'pl-3' : leading === 'none' ? 'pl-4' : 'pl-0.5',
        )}
      >
        {leading === 'business' && ctx ? (
          <Pressable
            role="button"
            accessibilityLabel={`Switch business. Now: ${ctx.business.name}`}
            testID="business-mark"
            hitSlop={5}
            onPress={ctx.openSwitcher}
            className="mr-2.5 size-[34px] items-center justify-center rounded-[9px] bg-accent-soft-2 active:opacity-80"
          >
            <Text className="text-xs font-bold tracking-[0.3px] text-accent-text">
              {businessMark(ctx.business.name)}
            </Text>
          </Pressable>
        ) : leading === 'back' || leading === 'close' ? (
          <Pressable
            role="button"
            accessibilityLabel={leading === 'back' ? 'Back' : 'Close'}
            testID={leading === 'back' ? 'back' : 'close'}
            onPress={goBack}
            className="size-11 items-center justify-center rounded-full active:bg-card-2"
          >
            <Icon as={leading === 'back' ? ChevronLeft : X} className="size-[22px] text-text-2" />
          </Pressable>
        ) : null}
        <View className="min-w-0 flex-1">
          <Text
            role="heading"
            numberOfLines={1}
            className="text-[17px] font-semibold tracking-[-0.17px]"
            testID="app-bar-title"
          >
            {title ?? ''}
          </Text>
          {subtitle ? (
            <Text numberOfLines={1} className="text-xs text-text-3" testID="app-bar-subtitle">
              {subtitle}
            </Text>
          ) : null}
        </View>
        {actions?.map((a) => (
          <Pressable
            key={a.testID}
            role="button"
            accessibilityLabel={a.label}
            onPress={a.onPress}
            testID={a.testID}
            className="size-11 items-center justify-center rounded-full active:bg-card-2"
          >
            <Icon as={a.icon} className="size-[22px] text-accent" />
          </Pressable>
        ))}
        {trailing}
        {/* Not while viewing as a teammate (20261018000100): the Assistant is for doing, and their chats are theirs. */}
        {ask && ctx && !ctx.viewing ? <BellButton /> : null}
        {ask && ctx && !ctx.viewing ? (
          <Pressable
            role="button"
            accessibilityLabel="Ask HandsFreeOS"
            testID="ask-handsfreeos"
            onPress={go.ask}
            className="size-11 items-center justify-center rounded-full active:bg-card-2"
          >
            <BrandMark size={24} />
          </Pressable>
        ) : null}
        {/* Also while viewing as a teammate: their answers follow the view, as everything else on screen does. */}
        {(search ?? leading === 'business') && ctx ? (
          <Pressable
            role="button"
            accessibilityLabel={SEARCH_WORDS.box}
            testID="app-bar-search"
            onPress={go.search}
            className="size-11 items-center justify-center rounded-full active:bg-card-2"
          >
            <Icon as={Search} className="size-[22px] text-text-2" />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}
