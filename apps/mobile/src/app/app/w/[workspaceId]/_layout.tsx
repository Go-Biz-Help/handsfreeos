import { Redirect, Stack, useLocalSearchParams } from 'expo-router';
import * as React from 'react';

import { TurnOnCalls } from '@/components/calls/turn-on-calls';
import { AskFromNotification } from '@/components/changes/ask-from-notification';
import { FixOnTheWeb, usePaymentBlock } from '@/components/billing/fix-on-web';
import { OpenBusiness } from '@/components/copy/copy-gate';
import { FinishOnTheWeb } from '@/components/founding/finish-on-web';
import { DemoPlayerBar } from '@/components/demo/demo-player';
import { CallSheetHost } from '@/components/inbox/call-sheet';
import { BusinessProvider } from '@/components/shell/business-context';
import { BusinessSwitcher } from '@/components/shell/business-switcher';
import { appleBarLook } from '@/components/shell/duo-header';
import { overTabsLayout } from '@/components/shell/tab-stack';
import { KeepKeyboardFresh } from '@/keyboard/keep-fresh';
import { useSession } from '@/lib/auth';
import { rememberOpened, useMe } from '@/lib/businesses';
import { isDuo, useDuoSides } from '@/lib/duo';
import { colors, useThemeName } from '@/theme';
import { KeepWidgetsFresh } from '@/widgets/keep-fresh';
import { KeepViewFresh } from '@/components/view-as/view-strip';
import { useView } from '@/view-as/state';

/** A business screen that can't draw shows why instead of closing the app. */
export { ScreenError as ErrorBoundary } from '@/components/shell/screen-error';

/**
 * One business, as /app/w/<business> on the web: its tabs, Ask HandsFreeOS, Search everything, the AI teammate's test
 * console and quick setup, setting the business up, Changes on this phone, (test builds) This phone's copy, and a
 * HandsFreeOS video call. The call sheet sits over all of them (`startCall`), and so does the demo player while a scene
 * plays here (src/demo). The keyboard's copy of this business is kept up to date from here (src/keyboard).
 */
export default function BusinessLayout() {
  const state = useSession();
  if (state.status !== 'signedIn') return null;
  return <Business userId={state.person.userId} />;
}

function Business({ userId }: { userId: string }) {
  const { workspaceId } = useLocalSearchParams<{ workspaceId: string }>();
  const { me } = useMe(userId);
  const theme = useThemeName();
  const sides = useDuoSides();
  const [switcher, setSwitcher] = React.useState(false);
  const business = me?.businesses.find((b) => b.id === workspaceId) ?? null;
  const view = useView(userId, workspaceId);

  React.useEffect(() => {
    if (business) rememberOpened(userId, business.id);
  }, [business, userId]);
  // A plan payment that didn't go through (20261027023600): fixed on the web, never here. Support viewing as a
  // teammate sees the business as it is.
  const payment = usePaymentBlock(workspaceId, !!business && !business.needsPlan && !view);

  const value = React.useMemo(() => {
    if (!me || !business) return null;
    const openSwitcher = () => setSwitcher(true);
    if (!view) return { userId, me, business, openSwitcher, viewing: null };
    // Viewing as a teammate (20261018000100): the screens are for them, with their role and what they may do.
    return {
      userId,
      me: {
        ...me,
        user: { id: view.person.userId, email: view.person.email, fullName: view.person.fullName },
      },
      business: { ...business, role: view.person.role, permissions: view.person.permissions },
      openSwitcher,
      viewing: view,
    };
  }, [me, business, userId, view]);

  // Not one of this person's businesses (removed, or a link from someone else's): open theirs instead.
  if (!me || !business || !value) return <Redirect href="/app" />;
  const bg = colors[theme].bg;
  // Clear of the iPhone Duo's column (src/lib/duo.ts), where iOS keeps the time and its bars: what draws its own
  // whole screen (the setups, Ask HandsFreeOS, Search, the dial pad, a call).
  const own = { headerShown: false, contentStyle: { backgroundColor: bg, ...sides } };
  const full = { ...own, presentation: 'fullScreenModal' as const };
  // A screen pushed over the tabs on the Duo shows Apple's top bar and reaches the edge, so iOS puts its Back and its
  // buttons in the column (Screen, src/components/shell/screen.tsx, keeps its content clear of it). The bar is up
  // from the start, empty, so it doesn't drop in once the screen has drawn.
  const pushed = isDuo()
    ? {
        ...appleBarLook(theme),
        headerShown: true,
        title: '',
        contentStyle: { backgroundColor: bg },
      }
    : own;
  // Made while founding spots are on sale, and not paid for yet: it's finished on the web (20261027012700). Support
  // viewing as a teammate sees it as it is.
  const unpaid = business.needsPlan === true && !view;

  return (
    <BusinessProvider value={value}>
      {unpaid ? (
        <FinishOnTheWeb />
      ) : payment.block ? (
        <FixOnTheWeb
          block={payment.block}
          askWho={payment.status?.askWho ?? null}
          canManage={payment.status?.canManage ?? false}
          onSkip={payment.skip}
          onCheck={payment.check}
        />
      ) : (
        <>
          <OpenBusiness businessId={business.id} />
          {/* The keyboard's templates and links, and the home-screen widgets, are the signed-in person's own, so not
              while viewing as a teammate. */}
          {view ? (
            <KeepViewFresh view={view} />
          ) : (
            <>
              <KeepKeyboardFresh />
              <KeepWidgetsFresh />
            </>
          )}
          <Stack
            screenOptions={pushed}
            // Which screens are over the tabs, where Screen shows Apple's top bar on the Duo.
            screenLayout={overTabsLayout}
          >
            {/* The tabs reach the edge: their bar goes in the column, and each tab keeps clear of it (src/lib/duo.ts). */}
            <Stack.Screen
              name="(tabs)"
              options={{ headerShown: false, contentStyle: { backgroundColor: bg } }}
            />
            <Stack.Screen name="ask" options={full} />
            <Stack.Screen name="search" options={full} />
            <Stack.Screen name="ai-test" options={full} />
            <Stack.Screen name="ai-setup" options={full} />
            <Stack.Screen name="setup" options={full} />
            <Stack.Screen name="email-setup" options={full} />
            <Stack.Screen name="phone-setup" options={full} />
            <Stack.Screen name="payments-setup" options={full} />
            <Stack.Screen name="chat-setup" options={full} />
            <Stack.Screen name="facebook-setup" options={full} />
            <Stack.Screen name="my-calendar-setup" options={full} />
            <Stack.Screen name="changes" options={full} />
            <Stack.Screen name="phone-copy" options={full} />
            <Stack.Screen name="dial" options={full} />
            {/* A pushed screen rather than a modal, so notes about the call show over it; nothing swipes it away. */}
            <Stack.Screen
              name="call/[callId]"
              options={{ ...own, animation: 'slide_from_bottom', gestureEnabled: false }}
            />
          </Stack>
          <AskFromNotification />
          <CallSheetHost />
          {/* Calls can ring this phone now: offered once (app 1.0.1). */}
          <TurnOnCalls />
          {/* A demo scene playing here (Admin → Demo player): its player, over every screen. */}
          <DemoPlayerBar />
        </>
      )}
      <BusinessSwitcher
        open={switcher}
        onClose={() => setSwitcher(false)}
        userId={userId}
        me={me}
        currentId={business.id}
      />
    </BusinessProvider>
  );
}
