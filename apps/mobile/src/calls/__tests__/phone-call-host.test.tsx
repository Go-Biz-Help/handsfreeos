import { CALL_RINGS_WORDS } from '@hfos/core';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import * as React from 'react';

import { activeCalls } from '@/calls';
import { ENDED_SHOWN_MS, type KitCall } from '@/calls/active-call';
import { PhoneCallHost, callClock } from '@/components/calls/phone-call-host';

/**
 * The call screen (design: "Phone app · on the call"): the business's line, Recording, who's calling and for how
 * long, their lead, Mute, Keypad, Speaker, Hang up, and their page, which tucks the call into a bar at the top.
 */

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => true },
}));

const W = CALL_RINGS_WORDS.app.call;
const BELLA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const JANE = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

class FakeCall implements KitCall {
  state = 'connected';
  muted = false;
  digits: string[] = [];
  hungUp = false;
  private listeners = new Map<string, ((...args: unknown[]) => void)[]>();
  getSid = () => 'CA42';
  getState = () => this.state;
  getCustomParameters = () => ({});
  getInitialConnectedTimestamp = () => new Date(Date.now() - 42_000);
  isMuted = () => this.muted;
  mute = async (on: boolean) => {
    this.muted = on;
    return on;
  };
  sendDigits = async (d: string) => {
    this.digits.push(d);
  };
  disconnect = async () => {
    this.hungUp = true;
    for (const l of this.listeners.get('disconnected') ?? []) l();
  };
  on = (event: string, listener: (...args: unknown[]) => void) => {
    this.listeners.set(event, [...(this.listeners.get(event) ?? []), listener]);
    return this;
  };
  removeAllListeners = () => {
    this.listeners.clear();
    return this;
  };
}

it('words a call’s length like a phone does', () => {
  expect(callClock(42_000)).toBe('0:42');
  expect(callClock(725_000)).toBe('12:05');
  expect(callClock(3_729_000)).toBe('1:02:09');
});

it('shows the call, mutes, types keys, opens the customer’s page and hangs up', async () => {
  await render(<PhoneCallHost />);
  expect(screen.queryByTestId('phone-call')).toBeNull();

  // The clock held still while the call is shown, so a slow run can't tick it past 0:42 between reads.
  const clock = jest.spyOn(Date, 'now').mockReturnValue(1_764_620_000_000);
  const call = new FakeCall();
  await act(async () => {
    activeCalls.follow(call, {
      workspaceId: BELLA,
      lineName: 'Bella’s Salon',
      callerName: 'Jane Smith',
      from: '+12565550117',
      personId: JANE,
      leadTitle: 'New lead · Balayage',
    });
  });
  const shown = await screen.findByTestId('phone-call');
  expect(shown).toHaveTextContent('Bella’s Salon line', { exact: false });
  expect(shown).toHaveTextContent(W.recording, { exact: false });
  expect(shown).toHaveTextContent('Jane Smith', { exact: false });
  expect(shown).toHaveTextContent('(256) 555-0117', { exact: false });
  expect(shown).toHaveTextContent('New lead · Balayage', { exact: false });
  expect(screen.getByTestId('phone-call-status')).toHaveTextContent('0:42');

  await fireEvent.press(screen.getByTestId('phone-call-mute'));
  expect(call.muted).toBe(true);
  expect(screen.getByTestId('phone-call-mute')).toHaveTextContent(W.unmute);

  await fireEvent.press(screen.getByTestId('phone-call-keypad-toggle'));
  await fireEvent.press(screen.getByTestId('phone-call-key-1'));
  await fireEvent.press(screen.getByTestId('phone-call-key-hash'));
  expect(call.digits).toEqual(['1', '#']);
  await fireEvent.press(screen.getByTestId('phone-call-keypad-toggle'));

  await fireEvent.press(screen.getByTestId('phone-call-open-page'));
  expect(router.push).toHaveBeenCalledWith(`/app/w/${BELLA}/customers/people/${JANE}`);
  expect(screen.queryByTestId('phone-call')).toBeNull();
  const bar = screen.getByTestId('phone-call-bar');
  expect(bar).toHaveTextContent('Jane Smith · 0:42', { exact: false });
  clock.mockRestore();
  await fireEvent.press(bar);

  await fireEvent.press(await screen.findByTestId('phone-call-hang-up'));
  expect(call.hungUp).toBe(true);
  expect(screen.getByTestId('phone-call-status')).toHaveTextContent(W.ended);
  // "Call ended" for a moment, then the screen goes.
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ENDED_SHOWN_MS + 50));
  });
  expect(screen.queryByTestId('phone-call')).toBeNull();
});
