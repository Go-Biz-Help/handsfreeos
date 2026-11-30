import { CALL_RINGS_WORDS } from '@hfos/core';
import { useQuery } from '@powersync/react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { phoneCalls } from '@/calls';
import { askForMic } from '@/calls/hooks';
import { change } from '@/changes';
import { TurnOnCalls } from '@/components/calls/turn-on-calls';
import { BusinessProvider } from '@/components/shell/business-context';
import { toast } from '@/components/ui/toast';
import type { Business, Me } from '@/lib/businesses';
import { deviceStore } from '@/lib/device-store';

/**
 * Calls can ring this phone now (design: "Phone app · after the update, once"): offered once, to someone who works the
 * inbox of a business with a number, on an app that can ring, who hasn't picked the app yet. Turning on asks for the
 * microphone, picks the app (call_rings.set) and signs this phone up; Not now leaves it for Settings → Calls.
 */

jest.mock('@powersync/react-native', () => ({
  ...jest.requireActual<object>('@powersync/common'),
  useQuery: jest.fn(),
}));
jest.mock('@/changes', () => ({ ...jest.requireActual<object>('@/changes'), change: jest.fn() }));
const mockCalls = { available: true };
jest.mock('@/calls/hooks', () => ({
  usePhoneCalls: () => ({ available: mockCalls.available, businesses: {} }),
  askForMic: jest.fn(async () => 'granted'),
}));
jest.mock('@/calls', () => ({ phoneCalls: { syncNow: jest.fn(async () => undefined) } }));

const DALE = '11111111-1111-4111-8111-111111111111';
const LONE_STAR = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const T = CALL_RINGS_WORDS.app.turnOn;

function copy(opts: { picked?: object; number?: boolean } = {}) {
  (useQuery as jest.Mock).mockImplementation((sql: string) => ({
    data: sql.includes('FROM my_profile')
      ? [{ settings: JSON.stringify({ calls: opts.picked ? { [LONE_STAR]: opts.picked } : {} }) }]
      : sql.includes('FROM phone_numbers') && opts.number !== false
        ? [{ e164: '+17196232211' }]
        : [],
    isLoading: false,
  }));
}

async function show(permissions = ['workspace.read', 'inbox.use']) {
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
      <TurnOnCalls />
    </BusinessProvider>,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  deviceStore.remove(`person.${DALE}.calls.turnOnSeen`);
  mockCalls.available = true;
  jest.spyOn(toast, 'show').mockImplementation(() => 1);
});

it('offers it once, and turns calls on here: the microphone, the pick, then signing up', async () => {
  copy({ picked: { computer: true, cell: true } });
  (change as jest.Mock).mockResolvedValueOnce({
    id: 'a',
    queued: false,
    output: { rings: { computer: true, app: true, cell: true }, changed: true },
  });
  await show();
  const sheet = await screen.findByTestId('turn-on-calls');
  expect(sheet).toHaveTextContent(T.title, { exact: false });
  expect(sheet).toHaveTextContent(T.body('Lone Star HVAC & Roofing'), { exact: false });
  // Their cell was picked before: it keeps ringing too.
  expect(sheet).toHaveTextContent(T.cellTitle, { exact: false });
  await fireEvent.press(screen.getByTestId('turn-on-calls-go'));
  expect(askForMic).toHaveBeenCalled();
  expect(change).toHaveBeenCalledWith('call_rings.set', { workspaceId: LONE_STAR, app: true });
  expect(phoneCalls.syncNow).toHaveBeenCalledWith(LONE_STAR);
  expect(toast.show).toHaveBeenCalledWith(CALL_RINGS_WORDS.saved.appOnHere);
  expect(deviceStore.get(`person.${DALE}.calls.turnOnSeen`)).toBe(true);
});

it('Not now leaves it, and it isn’t offered again', async () => {
  copy();
  await show();
  expect(await screen.findByTestId('turn-on-calls')).not.toHaveTextContent(T.cellTitle, {
    exact: false,
  });
  await fireEvent.press(screen.getByTestId('turn-on-calls-later'));
  expect(change).not.toHaveBeenCalled();
  await screen.unmount();
  await show();
  expect(screen.queryByTestId('turn-on-calls-go')).toBeNull();
});

it('isn’t offered with no number, without the inbox, on an app that can’t ring, or once picked', async () => {
  copy({ number: false });
  await show();
  expect(screen.queryByTestId('turn-on-calls-go')).toBeNull();
  await screen.unmount();

  copy();
  await show(['workspace.read']);
  expect(screen.queryByTestId('turn-on-calls-go')).toBeNull();
  await screen.unmount();

  mockCalls.available = false;
  await show();
  expect(screen.queryByTestId('turn-on-calls-go')).toBeNull();
  await screen.unmount();

  mockCalls.available = true;
  copy({ picked: { computer: false, app: true, cell: false } });
  await show();
  expect(screen.queryByTestId('turn-on-calls-go')).toBeNull();
});
