import { useRoute, type Href } from 'expo-router';
import * as React from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-screens/experimental';

import { CheckInBanner } from '@/components/safety/check-in-banner';
import { ViewStrip } from '@/components/view-as/view-strip';
import { isDuo } from '@/lib/duo';
import { cn } from '@/lib/utils';

import { AppBar, type Leading, type TopBarAction } from './app-bar';
import { useDuoHeader, type ColumnAction } from './duo-header';
import { StatusStrip } from './status-strip';
import { OverTabs, TabPlace } from './tab-stack';
import { touches } from './touches';

type ScreenProps = {
  title?: string;
  subtitle?: string;
  leading?: Leading;
  back?: Href;
  /** The screen's own buttons in the top bar, as pictures, so the iPhone Duo can show them in Apple's bar. */
  actions?: readonly TopBarAction[];
  trailing?: React.ReactNode;
  /**
   * On the iPhone Duo, Apple's bar takes these in place of `actions` and `trailing`, and iOS puts them in the column
   * down the edge: the screen's own rows of buttons, moved off the page (a customer's Call, Text, Email…). Pass them
   * only where `useAppleBar()` says the bar is Apple's, and leave the row off the page then.
   */
  column?: readonly ColumnAction[];
  ask?: boolean;
  /** Apple's bar on the iPhone Duo shows the bell with Ask HandsFreeOS unless this is false (a conversation has none). */
  bell?: boolean;
  /** Search everything's button in the top bar: on by default where the business mark leads. */
  search?: boolean;
  scroll?: boolean;
  contentClassName?: string;
  /** Sits between the strip and the scrolling content (Home's summary band). */
  header?: React.ReactNode;
  children?: React.ReactNode;
  testID?: string;
  /** The scrolling content, for a screen that scrolls to a row (settings search's flash). */
  scrollRef?: React.Ref<ScrollView>;
  /**
   * Drawn in a pane of another screen (a conversation beside the Inbox's list on the iPhone Duo): its own top bar,
   * without room for the time above it, and none of the strips, which the screen around it shows already.
   */
  embedded?: boolean;
};

/**
 * One screen of the signed-in app: the top bar, the status strip when there's something to say, then the content on
 * the page colour. Scrolls unless `scroll={false}`. It tells the strip when a finger is on the screen, so the strip
 * opens and closes only once the finger lifts.
 *
 * On the iPhone Duo (src/lib/duo.ts) every screen in a tab, and every screen pushed over the tabs, shows Apple's top
 * bar instead (./duo-header.tsx), so iOS can put its buttons in the column down the edge, and keeps clear of whatever
 * iOS keeps at the screen's edges. The business's full-screen ones (the setups, Ask HandsFreeOS, Search) keep the
 * phone's own, and the stack keeps them clear of the column.
 */
export function Screen(props: ScreenProps) {
  const place = React.useContext(TabPlace);
  const overTabs = React.useContext(OverTabs);
  if (props.embedded) return <PaneScreen {...props} />;
  if (isDuo() && place)
    return <DuoTabScreen {...props} first={place.first} stepAside={place.stepAside} />;
  if (isDuo() && overTabs) return <DuoPushedScreen {...props} />;
  return <PhoneScreen {...props} />;
}

/**
 * Whether the screen's top bar is Apple's (on the iPhone Duo, in a tab or over the tabs): a screen then hands its own
 * rows of buttons to `column` and leaves them off the page. Not in a pane of another screen (`embedded`).
 */
export function useAppleBar(embedded = false): boolean {
  const place = React.useContext(TabPlace);
  const overTabs = React.useContext(OverTabs);
  return isDuo() && !embedded && (place != null || overTabs);
}

/** What Apple's bar shows: the screen's `column` in place of its `actions` and what it draws at the right. */
function duoButtons(props: ScreenProps) {
  return props.column
    ? { ...props, actions: props.column, trailing: undefined }
    : { ...props, actions: props.actions };
}

/**
 * In a tab on the Duo: Apple's top bar, with the business switcher on the tab's first screen and Back after it. Where
 * the tabs step aside (More's screens past its list), the column below Back is the screen's own.
 */
function DuoTabScreen({
  first,
  stepAside,
  ...props
}: ScreenProps & { first: string; stepAside?: boolean }) {
  const route = useRoute();
  const isFirst = route.name === first;
  const sheet = useDuoHeader({
    ...duoButtons(props),
    first: isFirst,
    tabs: !(stepAside && !isFirst),
  });
  return (
    <Frame testID={props.testID}>
      {/* The stack keeps the content below Apple's top bar itself. */}
      <SafeAreaView edges={{ left: true, right: true, bottom: true }}>
        <Strips />
        <Body {...props} />
      </SafeAreaView>
      {sheet}
    </Frame>
  );
}

/**
 * Pushed over the tabs on the Duo: Apple's top bar with its Back, and the screen's buttons below it in the column,
 * where the tabs leave more room. The stack reaches the edge of the screen for that, so the screen keeps clear of the
 * column itself; the bottom is left as on any phone (a conversation's composer keeps above the home bar itself).
 */
function DuoPushedScreen(props: ScreenProps) {
  const sheet = useDuoHeader({ ...duoButtons(props), first: false, tabs: false });
  return (
    <Frame testID={props.testID}>
      <SafeAreaView edges={{ left: true, right: true }}>
        <Strips />
        <Body {...props} />
      </SafeAreaView>
      {sheet}
    </Frame>
  );
}

function PhoneScreen(props: ScreenProps) {
  return (
    <Frame testID={props.testID}>
      <AppBar
        title={props.title}
        subtitle={props.subtitle}
        leading={props.leading}
        back={props.back}
        actions={props.actions}
        trailing={props.trailing}
        ask={props.ask}
        search={props.search}
      />
      <Strips />
      <Body {...props} />
    </Frame>
  );
}

function PaneScreen(props: ScreenProps) {
  return (
    <Frame testID={props.testID}>
      <AppBar
        title={props.title}
        subtitle={props.subtitle}
        leading={props.leading}
        back={props.back}
        actions={props.actions}
        trailing={props.trailing}
        ask={props.ask}
        search={props.search}
        inset={false}
      />
      <Body {...props} />
    </Frame>
  );
}

function Frame({ testID, children }: { testID?: string; children: React.ReactNode }) {
  return (
    <View
      className="flex-1 bg-bg"
      testID={testID}
      onTouchStart={touches.start}
      onTouchEnd={touches.end}
      onTouchCancel={touches.end}
    >
      {children}
    </View>
  );
}

function Strips() {
  return (
    <>
      <StatusStrip />
      <ViewStrip />
      {/* Checked in for showing safety: on every screen until they check out (round six). */}
      <CheckInBanner />
    </>
  );
}

function Body({
  scroll = true,
  scrollRef,
  contentClassName,
  header,
  children,
}: Pick<ScreenProps, 'scroll' | 'scrollRef' | 'contentClassName' | 'header' | 'children'>) {
  return scroll ? (
    <ScrollView
      ref={scrollRef}
      className="flex-1"
      contentContainerClassName={cn('gap-3 p-3 pb-8', contentClassName)}
      keyboardShouldPersistTaps="handled"
    >
      {header}
      {children}
    </ScrollView>
  ) : (
    <View className={cn('flex-1', contentClassName)}>
      {header}
      {children}
    </View>
  );
}
