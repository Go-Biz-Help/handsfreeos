import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';
import { Text } from 'react-native';

import { deviceStore } from '@/lib/device-store';

import { SplitPanes } from '../split-panes';

/**
 * The line between the iPhone Duo's two panes drags (owner, after the first test build: "the different sides should
 * be able to be resized by sliding from the separator line"), and stays where it was left.
 */

jest.mock('@/lib/haptics', () => ({ buzz: jest.fn() }));

const KEY = 'split:test:row';

afterEach(() => deviceStore.remove(KEY));

async function mount() {
  await render(
    <SplitPanes
      name="test"
      direction="row"
      initial={400}
      min={200}
      label="Resize the list and the conversation"
      testID="panes"
      first={<Text>List</Text>}
      second={<Text>Conversation</Text>}
    />,
  );
  // As laid out on the inner screen held sideways, less the column at the edge.
  await fireEvent(screen.getByTestId('panes'), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width: 800, height: 600 } },
  });
}

const line = () => screen.getByTestId('panes-line');

/** A finger down on the line, moved `dx` across, and lifted. */
async function drag(dx: number) {
  const at = (x: number, t: number) => ({
    nativeEvent: { touches: [{}], changedTouches: [], pageX: x, pageY: 300, timestamp: t },
    touchHistory: {
      numberActiveTouches: 1,
      indexOfSingleActiveTouch: 0,
      mostRecentTimeStamp: t,
      touchBank: [
        {
          touchActive: true,
          startPageX: 400,
          startPageY: 300,
          startTimeStamp: 0,
          currentPageX: x,
          currentPageY: 300,
          currentTimeStamp: t,
          previousPageX: 400,
          previousPageY: 300,
          previousTimeStamp: 0,
        },
      ],
    },
  });
  await act(async () => {
    line().props.onResponderGrant(at(400, 0));
  });
  await act(async () => {
    line().props.onResponderMove(at(400 + dx, 16));
  });
  await act(async () => {
    line().props.onResponderRelease(at(400 + dx, 32));
  });
}

it('starts where the screen says, and says so to VoiceOver', async () => {
  await mount();
  expect(screen.getByText('List')).toBeOnTheScreen();
  expect(screen.getByText('Conversation')).toBeOnTheScreen();
  expect(line()).toHaveAccessibilityValue({ min: 0, max: 100, now: 50 });
  expect(screen.getByLabelText('Resize the list and the conversation')).toBeOnTheScreen();
});

it('moves with a finger, and keeps where it was left as a share of the room', async () => {
  await mount();
  await drag(-120);
  expect(deviceStore.get<number>(KEY)).toBeCloseTo(280 / 800);
  expect(line()).toHaveAccessibilityValue({ now: 35 });
});

it('never leaves either side smaller than its least', async () => {
  await mount();
  await drag(-1000);
  expect(deviceStore.get<number>(KEY)).toBeCloseTo(200 / 800);
  await drag(2000);
  expect(deviceStore.get<number>(KEY)).toBeCloseTo(600 / 800);
});

it('starts where it was left last time', async () => {
  deviceStore.set(KEY, 0.3);
  await mount();
  expect(line()).toHaveAccessibilityValue({ now: 30 });
});

it('moves a step at a time with VoiceOver', async () => {
  await mount();
  await fireEvent(line(), 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
  expect(line()).toHaveAccessibilityValue({ now: 60 });
  await fireEvent(line(), 'accessibilityAction', { nativeEvent: { actionName: 'decrement' } });
  await fireEvent(line(), 'accessibilityAction', { nativeEvent: { actionName: 'decrement' } });
  expect(line()).toHaveAccessibilityValue({ now: 40 });
});
