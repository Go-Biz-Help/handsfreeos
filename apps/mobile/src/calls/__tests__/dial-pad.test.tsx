import { CALL_RINGS_WORDS } from '@hfos/core';
import { useQuery } from '@powersync/react-native';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as React from 'react';
import { Linking } from 'react-native';

import { placeCall } from '@/calls';
import { askForMic } from '@/calls/hooks';
import { DialPad, typeKey } from '@/components/calls/dial-pad';
import { BusinessProvider } from '@/components/shell/business-context';
import { ApiError } from '@/lib/api';
import type { Business, Me } from '@/lib/businesses';

/**
 * The keypad (the owner, 30 Nov 2026: "need a dialer in the phone app"): the number groups as it's typed and names the
 * customer it belongs to; Call asks for the microphone and calls from the business number; and each reason it can't
 * says what to do.
 */

jest.mock('@powersync/react-native', () => ({
  ...jest.requireActual<object>('@powersync/common'),
  useQuery: jest.fn(),
}));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => true },
}));
jest.mock('@/calls', () => ({ placeCall: jest.fn(async () => undefined) }));
jest.mock('@/calls/hooks', () => ({ askForMic: jest.fn(async () => 'granted') }));
jest.mock('@/calls/kit', () => ({ log: jest.fn() }));
let mockOnline = true;
jest.mock('@/lib/network', () => ({
  ...jest.requireActual<object>('@/lib/network'),
  networkSnapshot: () => ({ online: mockOnline, lastOnlineAt: 0 }),
}));

const D = CALL_RINGS_WORDS.app.dial;
const DALE = '11111111-1111-4111-8111-111111111111';
const LONE_STAR = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const JANE = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

function copy(opts: { number?: 'active' | 'provisioning' | null } = {}) {
  const status = opts.number === undefined ? 'active' : opts.number;
  (useQuery as jest.Mock).mockImplementation((sql: string, params: unknown[]) => ({
    data: sql.includes('FROM phone_numbers')
      ? status
        ? [{ e164: '+17196232211', status }]
        : []
      : sql.includes('FROM people') && params[1] === '+12565550144'
        ? [{ id: JANE, first_name: 'Jane', last_name: 'Cooper' }]
        : [],
    isLoading: false,
  }));
}

async function show(onPlaced = jest.fn()) {
  const business: Business = {
    id: LONE_STAR,
    name: 'Lone Star HVAC',
    organizationId: 'org',
    organizationName: 'Lone Star HVAC',
    role: 'member',
    timezone: 'America/Chicago',
    permissions: ['workspace.read', 'inbox.use'],
  };
  const me: Me = {
    user: { id: DALE, email: 'dale@lonestarhvac.test', fullName: 'Dale Ramsey' },
    businesses: [business],
    organizations: [],
    fetchedAt: 0,
  };
  await render(
    <BusinessProvider value={{ userId: DALE, me, business, openSwitcher: () => undefined }}>
      <DialPad onPlaced={onPlaced} />
    </BusinessProvider>,
  );
  return onPlaced;
}

async function dial(digits: string) {
  for (const d of digits) await fireEvent.press(screen.getByTestId(`dial-key-${d}`));
}

beforeEach(() => {
  jest.clearAllMocks();
  mockOnline = true;
  copy();
});

it('types like a phone: a + only first, and no more digits than a number has', () => {
  expect(typeKey('', '+')).toBe('+');
  expect(typeKey('44', '+')).toBe('44');
  expect(typeKey('', '7')).toBe('7');
  expect(typeKey('123456789012345', '6')).toBe('123456789012345');
});

it('says which number it calls from, groups the number as it fills in, and names whose it is', async () => {
  await show();
  expect(screen.getByTestId('dial-from')).toHaveTextContent(D.from('+17196232211'));
  await dial('256555');
  expect(screen.getByTestId('dial-number')).toHaveTextContent('(256) 555');
  await dial('0144');
  expect(screen.getByTestId('dial-number')).toHaveTextContent('(256) 555-0144');
  expect(screen.getByTestId('dial-name')).toHaveTextContent('Jane Cooper');
  // Delete takes the last digit back off, and the name with it.
  await fireEvent.press(screen.getByTestId('dial-erase'));
  expect(screen.getByTestId('dial-number')).toHaveTextContent('(256) 555-014');
  expect(screen.getByTestId('dial-name')).toHaveTextContent('');
});

it('asks for the microphone, then calls from the business number and hands over to the call screen', async () => {
  const onPlaced = await show();
  await dial('2565550144');
  await fireEvent.press(screen.getByTestId('dial-call'));
  await waitFor(() => expect(onPlaced).toHaveBeenCalled());
  expect(askForMic).toHaveBeenCalled();
  expect(placeCall).toHaveBeenCalledWith({
    workspaceId: LONE_STAR,
    toPhone: '+12565550144',
    lineName: 'Lone Star HVAC line',
    callerName: 'Jane Cooper',
    personId: JANE,
  });
});

it('calls a number nobody has yet, by its number', async () => {
  const onPlaced = await show();
  await dial('9185103253');
  await fireEvent.press(screen.getByTestId('dial-call'));
  await waitFor(() => expect(onPlaced).toHaveBeenCalled());
  expect(placeCall).toHaveBeenCalledWith(
    expect.objectContaining({ toPhone: '+19185103253', callerName: null, personId: null }),
  );
});

it('says what to do when it can’t call', async () => {
  await show();
  // Not a whole number.
  await dial('256');
  await fireEvent.press(screen.getByTestId('dial-call'));
  expect(screen.getByTestId('dial-problem')).toHaveTextContent(D.notANumber);
  expect(placeCall).not.toHaveBeenCalled();
  // No signal.
  mockOnline = false;
  await dial('5550144');
  await fireEvent.press(screen.getByTestId('dial-call'));
  expect(screen.getByTestId('dial-problem')).toHaveTextContent(D.offline);
  // The microphone refused: the phone's own Settings turns it back on.
  mockOnline = true;
  (askForMic as jest.Mock).mockResolvedValueOnce('denied');
  const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
  await fireEvent.press(screen.getByTestId('dial-call'));
  await waitFor(() =>
    expect(screen.getByTestId('dial-problem')).toHaveTextContent(D.micDenied, { exact: false }),
  );
  await fireEvent.press(screen.getByTestId('dial-open-settings'));
  expect(openSettings).toHaveBeenCalled();
  expect(placeCall).not.toHaveBeenCalled();
  // HandsFreeOS refused it: its own words.
  (placeCall as jest.Mock).mockRejectedValueOnce(
    new ApiError('The business’s usage balance is empty.', 409, 'rule', 'final', 'wallet_empty'),
  );
  await fireEvent.press(screen.getByTestId('dial-call'));
  await waitFor(() =>
    expect(screen.getByTestId('dial-problem')).toHaveTextContent(
      'The business’s usage balance is empty.',
    ),
  );
  // The calling kit couldn't start it.
  (placeCall as jest.Mock).mockRejectedValueOnce(new Error('native'));
  await fireEvent.press(screen.getByTestId('dial-call'));
  await waitFor(() => expect(screen.getByTestId('dial-problem')).toHaveTextContent(D.failed));
});

it('says so when the business has no number, or one still being set up', async () => {
  copy({ number: null });
  await show();
  await dial('2565550144');
  await fireEvent.press(screen.getByTestId('dial-call'));
  expect(screen.getByTestId('dial-problem')).toHaveTextContent(D.noNumber);
  copy({ number: 'provisioning' });
  await fireEvent.press(screen.getByTestId('dial-key-5'));
  await fireEvent.press(screen.getByTestId('dial-erase'));
  await fireEvent.press(screen.getByTestId('dial-call'));
  await waitFor(() => expect(screen.getByTestId('dial-problem')).toHaveTextContent(D.notReady));
  expect(placeCall).not.toHaveBeenCalled();
});
