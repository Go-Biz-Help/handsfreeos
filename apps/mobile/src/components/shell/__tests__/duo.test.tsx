import { act, renderRouter, screen } from 'expo-router/testing-library';
import { router } from 'expo-router';
import * as React from 'react';
import { Dimensions, Platform, Text } from 'react-native';

import { isDuo, setDuoForTests } from '@/lib/duo';

import { Screen } from '../screen';
import { TabStack } from '../tab-stack';

/**
 * The iPhone Duo (owner's ask, 5 Dec 2026): Apple's tab bar and top-bar buttons go in the column down the right edge,
 * which only Apple's own bars can do. So on the Duo every screen in a tab hands its title and buttons to Apple's top
 * bar instead of drawing the phone's, and Back on a screen pushed over the first is Apple's own too (owner, after the
 * first test build: "its not putting the buttons in the side menu area"). Every other phone keeps the phone's own
 * everywhere.
 */

// The bell's own copy queries are the bell's tests' business (bell.test.tsx).
jest.mock('../bell', () => ({
  ...jest.requireActual<object>('../bell'),
  useBell: () => ({
    count: 0,
    label: 'Notifications',
    show: jest.fn(),
    sheet: null,
  }),
}));

const size = (width: number, height: number) =>
  jest.spyOn(Dimensions, 'get').mockReturnValue({ width, height, scale: 3, fontScale: 1 });

afterEach(() => {
  jest.restoreAllMocks();
  setDuoForTests(null);
});

describe('isDuo', () => {
  it('is the Duo when the screen is close to square: the outer screen, and the inner one either way', () => {
    for (const [width, height] of [
      [466, 678],
      [951, 669],
      [669, 951],
    ] as const) {
      setDuoForTests(null);
      size(width, height);
      expect(isDuo()).toBe(true);
    }
  });

  it('is not any other iPhone, nor the Duo running a build made before Xcode 27.1 (375 × 667)', () => {
    for (const [width, height] of [
      [393, 852],
      [440, 956],
      [375, 667],
    ] as const) {
      setDuoForTests(null);
      size(width, height);
      expect(isDuo()).toBe(false);
    }
  });

  it('is never an Android phone, however square', () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    size(951, 669);
    expect(isDuo()).toBe(false);
  });

  it('asks again while the screen is not measured yet', () => {
    size(0, 0);
    expect(isDuo()).toBe(false);
    size(466, 678);
    expect(isDuo()).toBe(true);
  });
});

function First() {
  return (
    <Screen title="Home" testID="home">
      <Text>Home page</Text>
    </Screen>
  );
}

function Pushed() {
  return (
    <Screen title="A lead" leading="back" testID="lead">
      <Text>Lead page</Text>
    </Screen>
  );
}

async function mount() {
  await renderRouter(
    {
      _layout: () => <TabStack first="index" />,
      index: First,
      lead: Pushed,
    },
    { initialUrl: '/' },
  );
}

it('on the Duo, gives every screen of a tab Apple’s top bar, the first and those pushed over it', async () => {
  setDuoForTests(true);
  await mount();
  expect(screen.getByText('Home page')).toBeOnTheScreen();
  expect(screen.queryByTestId('app-bar-title')).toBeNull();

  await act(async () => {
    router.push('/lead');
  });
  expect(await screen.findByText('Lead page')).toBeOnTheScreen();
  expect(screen.queryByTestId('back')).toBeNull();
  expect(screen.queryByTestId('app-bar-title')).toBeNull();
});

it('on every other phone, keeps the phone’s own Back on a screen pushed over the first', async () => {
  setDuoForTests(false);
  await mount();
  await act(async () => {
    router.push('/lead');
  });
  expect(await screen.findByText('Lead page')).toBeOnTheScreen();
  expect(screen.getByTestId('back')).toBeOnTheScreen();
  expect(screen.getByTestId('app-bar-title')).toHaveTextContent('A lead');
});

it('on every other phone, draws the phone’s own top bar on a tab’s first screen', async () => {
  setDuoForTests(false);
  await mount();
  expect(screen.getByText('Home page')).toBeOnTheScreen();
  expect(screen.getByTestId('app-bar-title')).toHaveTextContent('Home');
});
