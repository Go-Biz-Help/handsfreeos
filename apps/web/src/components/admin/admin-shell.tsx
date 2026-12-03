'use client';
import {
  ADDON_OFFER_WORDS,
  BROADCAST_WORDS,
  deskSectionsFor,
  MONEY_WORDS,
  PRACTICE_WORDS,
  STAFF_ROLE_WORDS,
  type DeskSectionKey,
} from '@hfos/core';
import {
  ArrowLeft,
  Blocks,
  Bot,
  Bug,
  Building2,
  Clapperboard,
  CircleDollarSign,
  Handshake,
  HeartPulse,
  Inbox,
  Lightbulb,
  ListChecks,
  Megaphone,
  Menu,
  Package,
  MessageSquareQuote,
  Rocket,
  Tag,
  Ticket,
  Users,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { UserMenu } from '@/components/shell/user-menu';
import { Brand } from '@/components/ui/brand';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import type { Me } from '@/lib/api/types';
import { cn } from '@/lib/utils';

export interface AdminStaff {
  readonly role: 'agent' | 'lead' | 'admin';
  readonly displayName: string;
  readonly permissions: readonly string[];
}

/** The icon beside each of core's sections. */
const ICONS: Readonly<Record<DeskSectionKey, LucideIcon>> = {
  tickets: Inbox,
  ideas: Lightbulb,
  'add-ons': Blocks,
  businesses: Building2,
  'getting-started': ListChecks,
  health: HeartPulse,
  problems: Bug,
  assistant: Bot,
  rates: Tag,
  founding: Ticket,
  affiliates: Handshake,
  replies: MessageSquareQuote,
  staff: Users,
};

/** One of the web's own rows, which core's sections (and so the phone's Support desk) don't list. */
function WebOnlyLink({
  href,
  icon: Icon,
  testId,
  onNavigate,
  children,
}: {
  href: string;
  icon: LucideIcon;
  testId: string;
  onNavigate?: () => void;
  children: ReactNode;
}) {
  const on = usePathname().startsWith(href);
  return (
    <Link
      href={href}
      onClick={onNavigate}
      aria-current={on ? 'page' : undefined}
      data-testid={testId}
      className={cn(
        'flex h-10 items-center gap-2.5 rounded-control px-2.5 text-sm font-medium focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring md:h-9',
        on ? 'bg-accent-soft text-accent-text' : 'text-text-2 hover:bg-card-2 hover:text-text',
      )}
    >
      <Icon className="h-[18px] w-[18px] flex-none" strokeWidth={on ? 1.75 : 1.5} />
      {children}
    </Link>
  );
}

function AdminNav({
  permissions,
  onNavigate,
}: {
  permissions: readonly string[];
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  return (
    <nav aria-label="Support and admin" className="flex flex-col gap-0.5">
      {deskSectionsFor(permissions).map(({ key, label }) => {
        const href = `/admin/${key}`;
        const Icon = ICONS[key];
        const on = pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            aria-current={on ? 'page' : undefined}
            data-testid={`admin-nav-${key}`}
            className={cn(
              'flex h-10 items-center gap-2.5 rounded-control px-2.5 text-sm font-medium focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring md:h-9',
              on
                ? 'bg-accent-soft text-accent-text'
                : 'text-text-2 hover:bg-card-2 hover:text-text',
            )}
          >
            <Icon className="h-[18px] w-[18px] flex-none" strokeWidth={on ? 1.75 : 1.5} />
            {label}
          </Link>
        );
      })}
      {/* The web's own: the demo player plays on the web app only, so it isn't one of core's sections, which the
          phone's Support desk lists too. Every support person may play the scenes in a business of their own. */}
      <WebOnlyLink
        href="/admin/demo"
        icon={Clapperboard}
        testId="admin-nav-demo"
        onNavigate={onNavigate}
      >
        Demo player
      </WebOnlyLink>
      {/* Admin → Try onboarding (20261027027400): the practice sign-up runs on the web, so the phone doesn't list it
          either. The founder and staff admins only. */}
      {permissions.includes('platform.practice.use') ? (
        <WebOnlyLink href="/admin/try" icon={Rocket} testId="admin-nav-try" onNavigate={onNavigate}>
          {PRACTICE_WORDS.title}
        </WebOnlyLink>
      ) : null}
      {/* Admin → Add-on prices (20261027040200): what each add-on costs and who can add it, on the web only, like
          Money. Staff who manage add-ons. */}
      {permissions.includes('platform.addons.manage') ? (
        <WebOnlyLink
          href="/admin/addon-prices"
          icon={Package}
          testId="admin-nav-addon-prices"
          onNavigate={onNavigate}
        >
          {ADDON_OFFER_WORDS.title}
        </WebOnlyLink>
      ) : null}
      {/* Admin → Money (20261027039800): HandsFreeOS's own books, on the web only. Staff admins only. */}
      {permissions.includes('platform.money.manage') ? (
        <WebOnlyLink
          href="/admin/money"
          icon={CircleDollarSign}
          testId="admin-nav-money"
          onNavigate={onNavigate}
        >
          {MONEY_WORDS.title}
        </WebOnlyLink>
      ) : null}
      {/* Admin → Broadcasts (20261027039900): HandsFreeOS writing to the people who use it, on the web only. Staff
          admins only. */}
      {permissions.includes('platform.broadcasts.manage') ? (
        <WebOnlyLink
          href="/admin/broadcasts"
          icon={Megaphone}
          testId="admin-nav-broadcasts"
          onNavigate={onNavigate}
        >
          {BROADCAST_WORDS.title}
        </WebOnlyLink>
      ) : null}
    </nav>
  );
}

/** The way out of the Admin area, back to the business you came from. */
function BackToApp({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <Link
      href="/app"
      onClick={onNavigate}
      data-testid="admin-back-to-app"
      className="mb-1 flex h-10 items-center gap-2.5 rounded-control px-2.5 text-sm font-medium text-text-2 hover:bg-card-2 hover:text-text focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring md:h-9"
    >
      <ArrowLeft className="h-[18px] w-[18px] flex-none" strokeWidth={1.5} />
      Back to the app
    </Link>
  );
}

/** Where the menu sits in the side menu and the phone's drawer: it scrolls on its own, so a long one, or a short
 *  window, never pushes Back to the app and the account off the bottom. The padding leaves room for a focus ring
 *  the scroller would otherwise clip. */
const MENU_SCROLLER =
  '-mx-1 mt-2.5 min-h-0 flex-1 overflow-y-auto overscroll-contain px-1 py-0.5 [scrollbar-width:thin]';

/**
 * The support desk's own chrome. Deliberately unlike the app a customer sees — a different colour on the
 * badge, and the word "HandsFreeOS" rather than a business name — so nobody ever answers a ticket thinking
 * they are inside somebody's account.
 *
 * Back to the app is always in sight: pinned at the foot of the side menu, and of the phone's drawer. The side menu
 * is kept to the height of the window and pinned there (like the app's own sidebar): without that it grew with a long
 * page, so Back to the app sat at the bottom of the page and you had to scroll all the way down to reach it.
 */
export function AdminShell({
  me,
  staff,
  children,
}: {
  me: Me;
  staff: AdminStaff;
  children: ReactNode;
}) {
  const [drawer, setDrawer] = useState(false);
  const banner = (
    <div className="rounded-menu border border-border bg-card-2 px-2.5 py-2">
      <div className="text-sm font-semibold">HandsFreeOS</div>
      <div className="text-xs text-text-3">{STAFF_ROLE_WORDS[staff.role]}</div>
    </div>
  );
  return (
    <div className="flex min-h-screen bg-bg">
      <aside
        data-testid="admin-sidebar"
        className="sticky top-0 hidden max-h-[100dvh] w-60 flex-none flex-col border-r border-border bg-card px-3 pb-3 pt-4 md:flex"
      >
        <div className="flex-none">
          <div className="px-2.5 pb-3.5 pt-1">
            <Brand />
          </div>
          {banner}
        </div>
        <div className={MENU_SCROLLER}>
          <AdminNav permissions={staff.permissions} />
        </div>
        <div className="flex-none pt-2">
          <BackToApp />
          <UserMenu user={me.user} />
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 flex-none items-center gap-1 border-b border-border bg-card px-2 md:hidden">
          <button
            type="button"
            aria-label="Open menu"
            data-testid="admin-menu"
            onClick={() => setDrawer(true)}
            className="flex h-11 w-11 items-center justify-center rounded-control text-text-2 hover:bg-card-2"
          >
            <Menu className="h-5 w-5" strokeWidth={1.5} />
          </button>
          <span className="min-w-0 flex-1 truncate text-base font-semibold">
            HandsFreeOS support
          </span>
        </header>
        <main className="min-w-0 flex-1 px-4 pb-16 pt-4 md:px-8 md:py-7">{children}</main>
      </div>
      {/* The phone's drawer, and a narrow window's: the same menu, and the same way back pinned at its foot. */}
      <Sheet open={drawer} onOpenChange={setDrawer}>
        <SheetContent
          side="left"
          title="Menu"
          hideHeader
          className="overflow-y-hidden px-3 pb-4 pt-5"
        >
          <div className="flex-none">
            <div className="px-2.5 pb-3.5 pt-1">
              <Brand />
            </div>
            {banner}
          </div>
          <div data-testid="admin-drawer-menu" className={MENU_SCROLLER}>
            <AdminNav permissions={staff.permissions} onNavigate={() => setDrawer(false)} />
          </div>
          <div className="flex-none pt-2">
            <BackToApp onNavigate={() => setDrawer(false)} />
            <UserMenu user={me.user} />
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
