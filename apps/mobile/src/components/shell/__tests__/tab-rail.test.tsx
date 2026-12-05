import { fireEvent, render, screen } from '@testing-library/react-native';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import * as React from 'react';
import { Dimensions } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { setDuoForTests } from '@/lib/duo';

import { TABS, TabBar, tabFrame } from '../tab-bar';

/**
 * The five tabs stand in the iPhone Duo's column, down the edge under the time, whenever iOS keeps one (owner,
 * 5 Dec 2026, after two test builds with Apple's own tab bar: "the bottom buttons (home, inbox, pipeline, etc) are
 * still not on the side"). Held upright on the inner screen there's no column and they're along the bottom, as on
 * every other phone.
 */

const OUTER = { width: 466, height: 678 };
const COLUMN = { top: 0, right: 84, bottom: 21, left: 0 };
const NONE = { top: 59, right: 0, bottom: 34, left: 0 };

afterEach(() => {
  jest.restoreAllMocks();
  setDuoForTests(null);
});

function mount(insets: typeof COLUMN, at = 0) {
  const navigate = jest.fn();
  const emit = jest.fn(() => ({ defaultPrevented: false }));
  const routes = TABS.map((tab) => ({ key: `${tab.name}-key`, name: tab.name }));
  const props = {
    state: { index: at, routes },
    navigation: { navigate, emit },
  } as unknown as BottomTabBarProps;
  return {
    navigate,
    emit,
    done: render(
      <SafeAreaInsetsContext.Provider value={insets}>
        <TabBar {...props} />
      </SafeAreaInsetsContext.Provider>,
    ),
  };
}

const onDuo = () => {
  setDuoForTests(true);
  jest.spyOn(Dimensions, 'get').mockReturnValue({ ...OUTER, scale: 3, fontScale: 1 });
};

it('stands in the column on the Duo, as wide as the column and clear of the time at its top', async () => {
  onDuo();
  await mount(COLUMN, 1).done;
  const rail = screen.getByTestId('tab-rail');
  expect(rail).toHaveStyle({ width: 84, paddingTop: 164 });
  for (const tab of TABS) expect(screen.getByTestId(tab.testID)).toBeOnTheScreen();
  expect(screen.getByTestId('tab-inbox')).toBeSelected();
  expect(screen.getByTestId('tab-home')).not.toBeSelected();
});

it('opens a tab from the column', async () => {
  onDuo();
  const { navigate, emit, done } = mount(COLUMN);
  await done;
  await fireEvent.press(screen.getByTestId('tab-pipeline'));
  expect(emit).toHaveBeenCalledWith(expect.objectContaining({ type: 'tabPress' }));
  expect(navigate).toHaveBeenCalledWith('(pipeline)', undefined);
});

it('is along the bottom on the Duo held upright, where iOS keeps no column', async () => {
  onDuo();
  await mount(NONE).done;
  expect(screen.queryByTestId('tab-rail')).toBeNull();
  expect(screen.getByTestId('tab-home')).toBeOnTheScreen();
});

it('is along the bottom on every other phone, whatever its sides', async () => {
  setDuoForTests(false);
  await mount({ top: 0, right: 59, bottom: 21, left: 59 }).done;
  expect(screen.queryByTestId('tab-rail')).toBeNull();
});

describe('tabFrame', () => {
  it('finds a tab in the bottom bar: a fifth of the width each, above the phone’s own inset', () => {
    expect(tabFrame(2, { width: 400, height: 800, bottom: 34, column: null })).toEqual({
      left: 160,
      top: 800 - 34 - 52,
      width: 80,
      height: 52,
    });
  });

  it('finds a tab in the column: in the middle of the screen’s height, below the time', () => {
    const column = { edge: 'right', width: 84 } as const;
    const first = tabFrame(0, { ...OUTER, bottom: 21, column });
    const last = tabFrame(4, { ...OUTER, bottom: 21, column });
    expect(first.left).toBe(466 - 84 + 12);
    expect(first.width).toBe(60);
    // Clear of the time and signal, which end 160 points down on the outer screen.
    expect(first.top).toBeGreaterThan(164);
    // The same room above the first as below the last.
    expect(first.top).toBeCloseTo(678 - (last.top + last.height));
  });

  it('finds the column on the left for the app on the left of Split View', () => {
    const frame = tabFrame(0, {
      width: 475,
      height: 669,
      bottom: 21,
      column: { edge: 'left', width: 84 },
    });
    expect(frame.left).toBe(12);
  });
});
