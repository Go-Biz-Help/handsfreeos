import { useRoute, type Href } from 'expo-router';
import * as React from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-screens/experimental';

import { CheckInBanner } from '@/components/safety/check-in-banner';
import { ViewStrip } from '@/components/view-as/view-strip';
import { isDuo } from '@/lib/duo';
import { cn } from '@/lib/utils';

import { AppBar, type Leading, type TopBarAction } from './app-bar';
import { useDuoHeader } from './duo-header';
import { StatusStrip } from './status-strip';
import { TabPlace } from './tab-stack';
import { touches } from './touches';

type ScreenProps = {
  title?: string;
  subtitle?: string;
  leading?: Leading;
  back?: Href;
  /** The screen's own buttons in the top bar, as pictures, so the iPhone Duo can show them in Apple's bar. */
  actions?: readonly TopBarAction[];
  trailing?: React.ReactNode;
  ask?: boolean;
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
 * On the iPhone Duo (src/lib/duo.ts) every screen in a tab shows Apple's top bar instead (./duo-header.tsx), so iOS
 * can put Back and the buttons in the column down the edge, and keeps clear of Apple's tab bar, wherever iOS has put
 * it, and of that column. Screens outside the tabs are kept clear of the column by the stack they're in.
 */
export function Screen(props: ScreenProps) {
  const place = React.useContext(TabPlace);
  if (props.embedded) return <PaneScreen {...props} />;
  if (!place || !isDuo()) return <PhoneScreen {...props} />;
  return <DuoTabScreen {...props} first={place.first} />;
}

/** In a tab on the Duo: Apple's top bar, with the business switcher on the tab's first screen and Back after it. */
function DuoTabScreen({ first, ...props }: ScreenProps & { first: string }) {
  const route = useRoute();
  const sheet = useDuoHeader({ ...props, first: route.name === first });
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
