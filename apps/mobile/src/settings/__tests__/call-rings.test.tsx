import { CALL_RINGS_WORDS } from '@hfos/core';
import { useQuery } from '@powersync/react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import * as React from 'react';

import CallSettings from '@/app/app/w/[workspaceId]/(tabs)/(more)/settings/calls';
import Settings from '@/app/app/w/[workspaceId]/(tabs)/(more)/settings';
import { phoneCalls } from '@/calls';
import { askForMic } from '@/calls/hooks';
import { change } from '@/changes';
import { BusinessProvider } from '@/components/shell/business-context';
import { toast } from '@/components/ui/toast';
import type { Business, Me } from '@/lib/businesses';

/**
 * Where calls ring for you on the phone (30 Nov 2026): a row in Settings for whoever works the inbox once the business
 * has a number, and its screen, where this phone (app 1.0.1), your own computer and cell are switched
 * (call_rings.set). This phone asks for the microphone as it's turned on and says whether it's ready. Your cell can't
 * be switched on until it's confirmed under My cell phone.
 */

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => true },
  useLocalSearchParams: () => ({}),
  usePathname: () => '/',
}));
jest.mock('@powersync/react-native', () => ({
  ...jest.requireActual<object>('@powersync/common'),
  useQuery: jest.fn(),
  usePowerSync: () => ({ getOptional: jest.fn(async () => null) }),
}));
jest.mock('@/changes', () => ({
  ...jest.requireActual<object>('@/changes'),
  change: jest.fn(),
}));
const mockCalls = {
  snapshot: { available: false, businesses: {} as Record<string, unknown> },
  mic: 'granted' as string | null,
};
jest.mock('@/calls/hooks', () => ({
  usePhoneCalls: () => mockCalls.snapshot,
  useMicPermission: () => mockCalls.mic,
  askForMic: jest.fn(async () => 'granted'),
}));
jest.mock('@/calls', () => ({ phoneCalls: { syncNow: jest.fn(async () => undefined) } }));
jest.mock('@/components/shell/status-strip', () => ({ StatusStrip: () => null }));
jest.mock('@/components/shell/up-to-date', () => ({ UpToDate: () => null }));
jest.mock('@/lib/api', () => ({
  ...jest.requireActual<object>('@/lib/api'),
  api: { POST: jest.fn(async () => ({ data: {}, response: new Response(null, { status: 200 }) })) },
}));

const DALE = '11111111-1111-4111-8111-111111111111';
const LONE_STAR = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

/** The phone's copy: Dale's profile, his cell (when he has one) and the business's number. */
function copy(opts: { cell: 'none' | 'confirmed' | 'waiting'; picked?: object }) {
  (useQuery as jest.Mock).mockImplementation((sql: string) => {
    const rows = sql.includes('FROM my_profile')
      ? [{ settings: JSON.stringify({ calls: opts.picked ? { [LONE_STAR]: opts.picked } : {} }) }]
      : sql.includes('FROM user_phones')
        ? opts.cell === 'none'
          ? []
          : [
              {
                id: 'cell',
                e164: '+12565550117',
                verified_at: opts.cell === 'confirmed' ? '2026-11-30T07:00:00Z' : null,
                last_verification_at: null,
              },
            ]
        : sql.includes('FROM phone_numbers')
          ? [{ e164: '+17196232211', status: 'active' }]
          : [];
    return { data: rows, isLoading: false, isFetching: false };
  });
}

async function show(screenToShow: React.ReactNode, permissions = ['workspace.read', 'inbox.use']) {
  const business: Business = {
    id: LONE_STAR,
    name: 'Lone Star HVAC & Roofing',
    organizationId: 'org',
    organizationName: 'Lone Star HVAC & Roofing',
    role: 'member',
    timezone: 'America/Chicago',
    permissions,
  };
  const me: Me = {
    user: { id: DALE, email: 'dale@lonestarhvac.test', fullName: 'Dale Ramsey' },
    businesses: [business],
    organizations: [],
    fetchedAt: 0,
  };
  await render(
    <BusinessProvider value={{ userId: DALE, me, business, openSwitcher: () => undefined }}>
      {screenToShow}
    </BusinessProvider>,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  mockCalls.snapshot = { available: false, businesses: {} };
  mockCalls.mic = 'granted';
  jest.spyOn(toast, 'show').mockImplementation(() => 1);
  jest.spyOn(toast, 'error').mockImplementation(() => 1);
});

it('shows Where calls ring for you in Settings, with your pick, and opens its screen', async () => {
  copy({ cell: 'confirmed', picked: { computer: true, cell: true } });
  await show(<Settings />);
  const row = await screen.findByTestId('setting-call-rings');
  expect(row).toHaveTextContent(CALL_RINGS_WORDS.title, { exact: false });
  expect(row).toHaveTextContent('Computer and cell', { exact: false });
  await fireEvent.press(row);
  expect(router.push).toHaveBeenCalledWith(`/app/w/${LONE_STAR}/settings/calls`);
});

it('has no row for someone without the inbox', async () => {
  copy({ cell: 'none' });
  await show(<Settings />, ['workspace.read']);
  expect(await screen.findByTestId('settings')).toBeTruthy();
  expect(screen.queryByTestId('setting-call-rings')).toBeNull();
});

it('switches your computer off, and your confirmed cell on', async () => {
  copy({ cell: 'confirmed' });
  (change as jest.Mock)
    .mockResolvedValueOnce({
      id: 'a',
      queued: false,
      output: { rings: { computer: false, cell: false }, changed: true },
    })
    .mockResolvedValueOnce({
      id: 'b',
      queued: false,
      output: { rings: { computer: false, cell: true }, changed: true },
    });
  await show(<CallSettings />);
  expect(await screen.findByTestId('call-rings-computer')).toBeChecked();
  await fireEvent(screen.getByTestId('call-rings-computer'), 'checkedChange', false);
  expect(change).toHaveBeenCalledWith('call_rings.set', {
    workspaceId: LONE_STAR,
    computer: false,
  });
  expect(toast.show).toHaveBeenCalledWith(CALL_RINGS_WORDS.saved.computerOff);
  // Both off: nothing rings for you.
  expect(await screen.findByTestId('call-rings-nothing')).toHaveTextContent(
    CALL_RINGS_WORDS.nothing,
  );
  await fireEvent(screen.getByTestId('call-rings-cell'), 'checkedChange', true);
  expect(change).toHaveBeenLastCalledWith('call_rings.set', { workspaceId: LONE_STAR, cell: true });
  expect(toast.show).toHaveBeenLastCalledWith('(256) 555-0117 rings for calls now');
  expect(screen.getByTestId('call-rings-cell-link')).toHaveTextContent(
    CALL_RINGS_WORDS.cell.change,
  );
});

it('keeps the cell switch off until the cell is confirmed, and says how', async () => {
  copy({ cell: 'waiting' });
  await show(<CallSettings />);
  expect(await screen.findByTestId('call-rings-cell')).toBeDisabled();
  expect(screen.getByTestId('call-settings')).toHaveTextContent('isn’t confirmed yet', {
    exact: false,
  });
  await fireEvent.press(screen.getByTestId('call-rings-cell-link'));
  expect(router.push).toHaveBeenCalledWith(`/app/w/${LONE_STAR}/settings/my-cell`);
});

it('has no This phone row in a build that can’t ring', async () => {
  copy({ cell: 'none' });
  await show(<CallSettings />);
  expect(await screen.findByTestId('call-rings-computer')).toBeTruthy();
  expect(screen.queryByTestId('call-rings-app')).toBeNull();
  // Try it: the business's number, to call from another phone.
  expect(screen.getByTestId('call-rings-try')).toHaveTextContent('(719) 623-2211', {
    exact: false,
  });
});

it('turns this phone on, asking for the microphone first, and says when it’s ready', async () => {
  mockCalls.snapshot = { available: true, businesses: {} };
  copy({ cell: 'none' });
  (change as jest.Mock).mockResolvedValueOnce({
    id: 'a',
    queued: false,
    output: { rings: { computer: true, app: true, cell: false }, changed: true },
  });
  await show(<CallSettings />);
  const app = await screen.findByTestId('call-rings-app');
  expect(app).not.toBeChecked();
  expect(screen.getByTestId('call-settings')).toHaveTextContent(CALL_RINGS_WORDS.app.titleHere, {
    exact: false,
  });
  await fireEvent(app, 'checkedChange', true);
  expect(askForMic).toHaveBeenCalled();
  expect(change).toHaveBeenCalledWith('call_rings.set', { workspaceId: LONE_STAR, app: true });
  expect(toast.show).toHaveBeenCalledWith(CALL_RINGS_WORDS.saved.appOnHere);
  expect(phoneCalls.syncNow).toHaveBeenCalledWith(LONE_STAR);
  expect(await screen.findByTestId('call-rings-app-status')).toHaveTextContent(
    CALL_RINGS_WORDS.app.signingUp,
  );
});

it('says Ready, or what’s in the way: the microphone, or HandsFreeOS not set up yet', async () => {
  copy({ cell: 'none', picked: { computer: true, app: true, cell: false } });
  mockCalls.snapshot = {
    available: true,
    businesses: { [LONE_STAR]: { status: 'ready', message: null } },
  };
  await show(<CallSettings />);
  expect(await screen.findByTestId('call-rings-app')).toBeChecked();
  expect(screen.getByTestId('call-rings-app-status')).toHaveTextContent(CALL_RINGS_WORDS.app.ready);
  await screen.unmount();

  mockCalls.mic = 'denied';
  await show(<CallSettings />);
  expect(await screen.findByTestId('call-rings-app-status')).toHaveTextContent(
    CALL_RINGS_WORDS.app.noMic,
  );
  await screen.unmount();

  mockCalls.mic = 'granted';
  mockCalls.snapshot = {
    available: true,
    businesses: {
      [LONE_STAR]: { status: 'not-set-up', message: 'Calls can’t ring iPhones yet.' },
    },
  };
  await show(<CallSettings />);
  expect(await screen.findByTestId('call-rings-app-status')).toHaveTextContent(
    'Calls can’t ring iPhones yet.',
  );
});
