import { can, managesAnAgency } from '@hfos/core';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { ViewAsBanner } from '@/components/admin/view-as-banner';
import { PaymentGuard } from '@/components/billing/payment-guard';
import { TrialEndingNote } from '@/components/billing/trial-ending-note';
import { ForgetStaleView, TeammateViewBanner } from '@/components/view-as/teammate-view-banner';
import { ExtensionSignInPrompt } from '@/components/account/extension-sign-in-prompt';
import { AssistantPanel } from '@/components/assistant/assistant-panel';
import { AssistantProvider } from '@/components/assistant/assistant-provider';
import { CallOverlays } from '@/components/calls/call-overlays';
import { LazyDemoDirector } from '@/components/demo/lazy-demo-director';
import { Tour } from '@/components/onboarding/tour';
import { SearchProvider } from '@/components/search/search-provider';
import { PracticeBanner } from '@/components/practice/practice-banner';
import { KeyboardShortcuts } from '@/components/shell/keyboard-shortcuts';
import { RowMenuHost } from '@/components/ui/row-menu';
import { MenuEditor } from '@/components/shell/menu-editor';
import { MenuProvider } from '@/components/shell/menu-provider';
import { MobileShell } from '@/components/shell/mobile-shell';
import { NavigationProgress } from '@/components/shell/navigation-progress';
import { Sidebar } from '@/components/shell/sidebar';
import { SidebarSlot } from '@/components/shell/sidebar-slot';
import { ThemeSync } from '@/components/shell/theme-sync';
import { WorkspaceMain } from '@/components/shell/workspace-main';
import { WorkspaceShellProvider } from '@/components/shell/workspace-shell';
import {
  apiServer,
  getMe,
  getPlatformMe,
  getWorkspaceShell,
  unwrap,
  workspaceGet,
} from '@/lib/api/server';
import { foundingPlanHref } from '@/lib/founding-plan';
import { guideOf } from '@/lib/guide';
import { CallProvider } from '@/lib/calls/call-provider';
import { AttentionSummaryProvider } from '@/lib/realtime/attention-summary';
import { LiveProvider } from '@/lib/realtime/live-provider';
import { NotificationsProvider } from '@/lib/realtime/notifications-provider';
import { UnreadProvider } from '@/lib/realtime/unread-provider';
import { parseTheme } from '@/lib/theme';

/**
 * The shell of a business: the sidebar and the phone's bars around every page in it. A page that fails is caught
 * by this segment's error.tsx inside the shell, and one that isn't there by its not-found.tsx, so the menu always
 * stays (FE-1, FE-4); a business that isn't theirs to see is the app's own 404 (`getWorkspaceShell`).
 */
export default async function WorkspaceLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ workspaceId: string }>;
}) {
  const { workspaceId } = await params;
  // Recent searches are the signed-in person's own, even while they view the app as a teammate.
  const { signedInAs, userId } = await apiServer();
  const [me, { current, viewingAs, teammateView, staleView }, platform, workspace] =
    await Promise.all([
      getMe(),
      // The business as this person sees it, or a support person looking at it (M13) with the banner that says so,
      // or the founder working in it as its owner, or anyone viewing it as a teammate (20261018000100).
      getWorkspaceShell(workspaceId),
      // Whether they answer HandsFreeOS support: only then does the workspace switcher link to the admin area. Only a
      // hint, so a failure just leaves the link out; /admin asks again on every page.
      getPlatformMe(),
      // The business's settings, for the values Search everything's Settings group shows (quiet hours, opening
      // hours). Only a hint too: without them a setting is still found, just without its value. The page reads the
      // same answer (`workspaceGet`), so it is asked once for both.
      workspaceGet(workspaceId)
        .then(unwrap)
        .catch(() => null),
    ]);
  // A business made while founding spots are on sale picks one and pays before anything in it opens (20261027012700).
  // Its own people only: support looking in, and anyone viewing as a teammate, see it as it is.
  if (current.needsPlan && !viewingAs && !teammateView) redirect(foundingPlanHref(workspaceId));
  const staff = platform?.staff ?? null;
  return (
    <LiveProvider workspaceId={workspaceId}>
      {/* Inside LiveProvider: the shell is drawn again when an add-on is turned on or off (0108). */}
      <WorkspaceShellProvider
        workspaceId={workspaceId}
        addons={current.addons}
        permissions={current.permissions}
        // Only a hint as well: without it the Online place doesn't offer them, but one already chosen still shows.
        videoCalls={workspace?.workspace.videoCalls ?? false}
        staffPermissions={platform?.staff?.permissions ?? []}
        timeZone={current.timezone}
        userId={userId}
      >
        <UnreadProvider workspaceId={workspaceId}>
          {/* The urgent count on Home, in the sidebar and the phone's bottom bar. */}
          <AttentionSummaryProvider workspaceId={workspaceId}>
            {/* The bell's notifications: the signed-in person's own, so not while viewing as a teammate. */}
            <NotificationsProvider workspaceId={workspaceId} enabled={!teammateView}>
              <CallProvider workspaceId={workspaceId} workspaceName={current.name}>
                {/* Inside LiveProvider: pages refresh when the Assistant changes something. */}
                <AssistantProvider
                  key={workspaceId}
                  workspaceId={workspaceId}
                  workspaceName={current.name}
                  // A view is for seeing, and the Assistant is for doing; the teammate's chats are theirs.
                  enabled={can(current.permissions, 'assistant.use') && !teammateView}
                  consentNeeded={me.assistantConsent.needed}
                >
                  {/* Search everything: the sidebar's box and ⌘K, the Search page, and recent searches. */}
                  <SearchProvider
                    business={{
                      workspaceId,
                      userId: signedInAs,
                      name: current.name,
                      timeZone: current.timezone,
                      settings: workspace?.workspace.settings ?? null,
                      staff: !!platform?.staff,
                      agency: managesAnAgency({
                        organizations: me.organizations,
                        businesses: me.workspaces,
                      }),
                    }}
                  >
                    {/* The person's own side menu (settings.menu), so the sidebar and the drawer read the same one. */}
                    <MenuProvider settings={me.user.settings}>
                      <div className="flex min-h-screen flex-col bg-bg">
                        <ThemeSync
                          theme={parseTheme((me.user.settings as { theme?: unknown }).theme)}
                        />
                        {/* A move to another page shows at once that the click was heard. */}
                        <NavigationProgress />
                        {viewingAs ? (
                          <ViewAsBanner
                            workspaceId={workspaceId}
                            businessName={viewingAs.businessName}
                            expiresAt={viewingAs.expiresAt}
                            acting={viewingAs.acting}
                          />
                        ) : null}
                        {teammateView ? (
                          <TeammateViewBanner workspaceId={workspaceId} view={teammateView} />
                        ) : null}
                        {staleView ? <ForgetStaleView workspaceId={workspaceId} /> : null}
                        {/* A practice business (Admin → Try onboarding, 20261027027400): not real, when it goes,
                            and End practice. */}
                        {current.practiceEndsAt ? (
                          <PracticeBanner
                            workspaceId={workspaceId}
                            name={current.name}
                            endsAt={current.practiceEndsAt}
                          />
                        ) : null}
                        {/* A free trial's last days (20261027027000): when the card is charged, for whoever pays. */}
                        {!viewingAs && !teammateView ? (
                          <TrialEndingNote workspaceId={workspaceId} />
                        ) : null}
                        <div className="flex min-h-0 flex-1">
                          {/* Out of the way while a conversation is full screen or in its own window. */}
                          <SidebarSlot>
                            <Sidebar me={me} current={current} staff={staff} />
                          </SidebarSlot>
                          <div className="flex min-w-0 flex-1 flex-col">
                            <MobileShell me={me} current={current} staff={staff} />
                            <WorkspaceMain workspaceId={workspaceId}>{children}</WorkspaceMain>
                          </div>
                          <AssistantPanel />
                        </div>
                      </div>
                      <MenuEditor
                        workspaceId={workspaceId}
                        permissions={current.permissions}
                        addons={current.addons}
                      />
                    </MenuProvider>
                    <CallOverlays />
                    {/* Single-key shortcuts on a computer, and ? to list them (1 Dec 2026). */}
                    <KeyboardShortcuts />
                    {/* Right-click and ⋯ menus on rows (components/ui/row-menu.tsx). */}
                    <RowMenuHost />
                    {/* A plan payment that didn't go through puts the failed-payment page in front of every screen
                        (20261027023600): the business's own people only. */}
                    {!viewingAs && !teammateView ? (
                      <PaymentGuard workspaceId={workspaceId} />
                    ) : null}
                    {/* Signing in to the browser extension with this person's email: pick the number it shows. */}
                    <ExtensionSignInPrompt />
                    {/* The demo player, for HandsFreeOS staff in a business of their own, or the founder in one they've
                        opened as its owner (Admin → Demo player opens Bright Path Home Services). `?demo` opens it;
                        never in support's read-only look or a view as a teammate. */}
                    {staff && (!viewingAs || viewingAs.acting) && !teammateView ? (
                      <LazyDemoDirector
                        workspaceId={workspaceId}
                        businessName={current.name}
                        timeZone={current.timezone}
                        me={{ id: signedInAs, name: me.user.fullName }}
                        actingAsOwner={!!viewingAs?.acting}
                      />
                    ) : null}
                    {/* The tour of the menu: after the setup wizard, and from the card or Get help. */}
                    <Tour workspaceId={workspaceId} taken={guideOf(me, current).tourTaken} />
                  </SearchProvider>
                </AssistantProvider>
              </CallProvider>
            </NotificationsProvider>
          </AttentionSummaryProvider>
        </UnreadProvider>
      </WorkspaceShellProvider>
    </LiveProvider>
  );
}
