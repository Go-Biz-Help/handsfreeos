/**
 * The person's own account, as Settings → Account shows it to them (get_settings, area my_account): their name and the
 * email they sign in with, the web app's appearance, every alert as it is set now, their side menu as it's drawn, the
 * businesses they're in with their role in each, About you, their cell, where customer calls ring for them, and the
 * phones their alerts reach.
 *
 * Only the rows their own screen shows. New support tickets is HandsFreeOS's own support people's alone: anyone else is
 * never told it exists (the owner, 2026-10-27). Daily agency digest is for an agency's owners and admins
 * (`managesAnAgency`), as the web's Account page and the phone's Notifications decide it.
 */
import {
  appVersionRings,
  APPEARANCE_LABELS,
  callRingsOf,
  callRingsShort,
  formatPhone,
  managesAnAgency,
  menuSummary,
  MY_CELL_WORDS,
  notificationStates,
  ROLE_LABELS,
  type CallRings,
  type WorkspaceRole,
} from '@hfos/core/server';
import type { Db } from '@hfos/db/client';
import { dayLabel } from './calendar-format';
import type { ToolContext } from './runtime';
import { menuHere, menuLayout } from './tools-extra';
import { query } from './tools-read';

interface MeRead {
  user: { fullName: string; email: string; settings: Record<string, unknown> };
  organizations: { id: string; name: string; role: string }[];
  workspaces: {
    id: string;
    organizationId: string;
    organizationName: string;
    name: string;
    role: string;
  }[];
}

/** call_rings.get, as far as this reads it. */
interface CallRingsRead {
  person: { name: string; yours: boolean };
  rings: CallRings;
}

/** Where the phone keeps its own look, which HandsFreeOS can't see or change. */
const PHONE_APPEARANCE =
  'This is the web app’s, saved to their account for every browser they sign in on. The phone app keeps its own on each phone, under More, then Settings, then Appearance, which HandsFreeOS can’t see or change.';

/**
 * Whether they answer HandsFreeOS support: only then is New support tickets one of their rows. A refusal is "no".
 */
const answersSupport = (db: Db, ctx: ToolContext) =>
  query<{ staff: unknown }>(db, ctx, 'platform.me').then(
    (m) => !!m.staff,
    () => false,
  );

/** Their side menu as Settings → Account's Side menu card and Edit menu show it in this business. */
async function sideMenuRead(db: Db, ctx: ToolContext) {
  const { menu, open } = await menuHere(db, ctx);
  return {
    summary: menuSummary(menu),
    asDrawn: menuLayout(menu, open),
    note: 'Top to bottom, groups with what is in them, then what is hidden. arrange_my_menu changes it, for them alone, on every computer they sign in on; the phone app has no side menu.',
  };
}

/** The `me` part of my_account: account.me read for the model, with what their own screen shows and nothing more. */
export async function meRead(v: unknown, db: Db, ctx: ToolContext): Promise<unknown> {
  const me = v as MeRead | null;
  if (!me?.user) return null;
  const [staff, sideMenu, box] = await Promise.all([
    answersSupport(db, ctx),
    sideMenuRead(db, ctx).catch(() => null),
    // Where calls ring for them; for the founder in a customer's business, its owner's, as the box shows it.
    query<CallRingsRead>(db, ctx, 'call_rings.get').catch(() => null),
  ]);
  const rings = box?.rings ?? callRingsOf(me.user.settings, ctx.workspaceId);
  const owners = box && !box.person.yours ? box.person.name : null;
  const agency = managesAnAgency({ organizations: me.organizations, businesses: me.workspaces });
  const roleOf = (role: string) => ROLE_LABELS[role as WorkspaceRole] ?? role;
  const theme = me.user.settings['theme'];
  return {
    fullName: me.user.fullName,
    email: me.user.email,
    emailNote:
      'The email they sign in with can’t be changed yet: it’s coming with the security settings.',
    appearance: {
      web: APPEARANCE_LABELS[theme === 'light' || theme === 'dark' ? theme : 'system'],
      note: PHONE_APPEARANCE,
    },
    alerts: notificationStates(me.user.settings).filter(
      (a) => (staff || !a.supportOnly) && (agency || !a.agencyOnly),
    ),
    alwaysOn: 'Safety check-in alerts always reach their phones; they can’t be turned off.',
    // Where customer calls to this business ring for them (call_rings.set, 30 Nov 2026): theirs alone, except for the
    // founder working in a customer's business, who sees and changes its owner's.
    whereCallsRing: {
      ...rings,
      says: callRingsShort(rings),
      ...(owners
        ? {
            whose: owners,
            note: `${owners}’s, the owner of this business: you’re working in it as its owner, so its Where calls ring for you box shows ${owners}’s picks, and do_call_rings_set changes them for ${owners} (computer, app, cell). Only ${owners} can add or confirm their cell, and sign in to the app on their phones. Everything on rings at the same time; the number’s own Other phones ring as well.`,
          }
        : {
            note: 'Just theirs, for this business. do_call_rings_set changes it (computer, app, cell): app rings the HandsFreeOS app on their phones like a normal call (app 1.0.1 and later, once it’s signed in and calls are turned on there); their cell must be confirmed under My cell phone first. Everything on rings at the same time; the number’s own Other phones ring as well.',
          }),
    },
    ...(sideMenu ? { sideMenu } : {}),
    // The businesses switcher's list: each one they're in, with their role, and the one asked from.
    businesses: me.workspaces.map((w) => ({
      name: w.name,
      organization: w.organizationName,
      role: roleOf(w.role),
      ...(w.id === ctx.workspaceId ? { current: true } : {}),
      link: `/app/w/${w.id}`,
    })),
    // Where they may add a business (Create workspace): the organizations they own or run.
    organizations: me.organizations.map((o) => ({ name: o.name, role: roleOf(o.role) })),
  };
}

/**
 * About you, as its box on Settings → Account holds it (docs/outreach.md, decision 165): their own words, for the AI
 * that writes as them. Theirs alone, so it's read only here, for the person asking.
 */
export function aboutYouRead(v: unknown): unknown {
  const about = (v as { about?: string } | null)?.about?.trim() ?? '';
  return {
    about: about || null,
    note: `${about ? 'Their own words.' : 'Nothing yet.'} The AI that writes their outreach messages and comments knows only this of them as a person: it uses it only when someone’s own post or message brings it up, and with nothing here it never says they share someone’s background. Only they see it. update_my_account (aboutYou) saves it whole, from what they say of themselves.`,
  };
}

/** My cell phone, as its card says it: the number, and Verified on a day, or Not verified yet. */
export function myCellRead(v: unknown, ctx: ToolContext): unknown {
  const phone = (v as { phone?: { e164: string; verifiedAt: string | null } | null } | null)?.phone;
  if (!phone)
    return {
      number: null,
      note: 'No cell yet. They add it and confirm it themselves, under My cell phone: settings_help has the steps.',
    };
  return {
    number: formatPhone(phone.e164),
    state: phone.verifiedAt
      ? `${MY_CELL_WORDS.verified} ${dayLabel(Date.parse(phone.verifiedAt), ctx.timezone)}`
      : MY_CELL_WORDS.notVerified,
  };
}

/**
 * The phones their alerts go to, as Settings → Account counts them: none means phone alerts reach nobody. Each says
 * whether it can ring for customers' calls (the app, 1.0.1 and later), as Where calls ring for you names them.
 */
export function phonesRead(v: unknown): unknown {
  const devices =
    (
      v as {
        devices?: {
          platform: string;
          deviceName: string | null;
          appVersion?: string;
          lastSeenAt: string;
        }[];
      }
    )?.devices ?? [];
  if (!devices.length)
    return {
      phones: [],
      note: 'No phone gets their alerts yet: they sign in on the HandsFreeOS phone app and allow notifications there (More, then Settings, then Notifications: This phone).',
    };
  return {
    phones: devices.map((d) => ({
      phone: d.deviceName ?? d.platform,
      lastSeenAt: d.lastSeenAt,
      canRingForCalls: appVersionRings(d.appVersion ?? '0'),
    })),
  };
}

/**
 * The computers their business alerts pop up on (20261027038400): each browser where they turned pop-ups on. Only
 * that browser can turn them on or off, so the note says where.
 */
export function computersRead(v: unknown): unknown {
  const computers =
    (v as { computers?: { deviceName: string | null; lastSeenAt: string }[] })?.computers ?? [];
  if (!computers.length)
    return {
      computers: [],
      note: 'No computer shows their alerts as pop-ups. On the computer they want them on, they press Turn on pop-ups on this computer under Notifications in Settings → Account, or Turn on under the bell, and allow it when the browser asks.',
    };
  return {
    computers: computers.map((c) => ({
      computer: c.deviceName ?? 'A browser',
      lastSeenAt: c.lastSeenAt,
    })),
    note: 'Pop-ups follow the same push switches as the phones, for business alerts. Only that browser can turn its own off: Turn off beside Pop-ups on this computer, in Settings → Account there.',
  };
}
