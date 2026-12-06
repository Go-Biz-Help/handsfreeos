import { fireEvent, render, renderHook, screen } from '@testing-library/react-native';
import type { NativeStackHeaderItem } from 'expo-router';
import type * as React from 'react';
import { Dimensions } from 'react-native';

import { recordColumn } from '@/components/customers/bits';

import { columnRoom, fitColumn, stepsAside } from '../duo-column';
import { useDuoHeader, type ColumnAction } from '../duo-header';

/**
 * The iPhone Duo's column holds only so many of Apple's buttons above the tabs; the rest go in a "…" menu (owner,
 * 6 Dec 2026, on the Inbox: "the buttons in the vertical tab bar are running into each other").
 */

const OUTER = { width: 466, height: 678 };
const SIDEWAYS = { width: 951, height: 669 };
const UPRIGHT = { width: 669, height: 951 };

describe('columnRoom', () => {
  it('holds two above the tabs on the outer screen, three on the inner one held sideways', () => {
    expect(columnRoom({ ...OUTER, tabs: true })).toBe(2);
    expect(columnRoom({ ...SIDEWAYS, tabs: true })).toBe(3);
    // Each half of Split View is as narrow as the outer screen.
    expect(columnRoom({ width: 475, height: 669, tabs: true })).toBe(2);
  });

  it('holds far more with no tabs below, and held upright as many as fit in the bar along the top', () => {
    expect(columnRoom({ ...OUTER, tabs: false })).toBe(6);
    expect(columnRoom({ ...SIDEWAYS, tabs: false })).toBe(7);
    expect(columnRoom({ ...UPRIGHT, tabs: true })).toBe(8);
    expect(columnRoom({ ...UPRIGHT, tabs: false })).toBe(8);
  });
});

describe('stepsAside', () => {
  it('moves the tabs aside on a screen More opened, not on More’s list or another tab', () => {
    expect(stepsAside(['(more)', 'money'])).toBe(true);
    expect(stepsAside(['(more)', 'settings', 'calls'])).toBe(true);
    expect(stepsAside(['(more)', 'a', 'design'])).toBe(true);
    expect(stepsAside(['(more)', 'more'])).toBe(false);
    expect(stepsAside(['(more)'])).toBe(false);
    expect(stepsAside(['(inbox)', 'inbox'])).toBe(false);
    expect(stepsAside(['(home)'])).toBe(false);
  });
});

describe('fitColumn', () => {
  it('keeps them all, in their order, when they fit', () => {
    expect(fitColumn(['b', 'a'], 3, ['a', 'b'])).toEqual({ shown: ['a', 'b'], more: [] });
  });

  it('keeps the most important, in their order, and leaves the last place for the "…"', () => {
    expect(
      fitColumn(['new', 'bell', 'ask', 'search', 'dial'], 3, [
        'dial',
        'new',
        'bell',
        'ask',
        'search',
      ]),
    ).toEqual({
      shown: ['new', 'bell'],
      more: ['ask', 'search', 'dial'],
    });
  });

  it('puts everything in the "…" when only it fits', () => {
    expect(fitColumn(['bell', 'ask'], 1)).toEqual({ shown: [], more: ['bell', 'ask'] });
  });
});

// The top bar itself, with what it hands Apple's bar caught.
const mockSetOptions = jest.fn();
let mockCanGoBack = false;
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useNavigation: () => ({ setOptions: mockSetOptions, canGoBack: () => mockCanGoBack }),
}));
const mockGo = {
  ctx: { business: { id: 'b1', name: 'Hands Free' }, viewing: false, openSwitcher: jest.fn() },
  ask: jest.fn(),
  search: jest.fn(),
};
jest.mock('../app-bar', () => ({
  ...jest.requireActual<object>('../app-bar'),
  useTopBarGo: () => mockGo,
}));
jest.mock('../bell', () => ({
  ...jest.requireActual<object>('../bell'),
  useBell: () => ({ count: 12, label: 'Notifications, 12 new', show: jest.fn(), sheet: null }),
}));

const ACTIONS = [
  {
    label: 'Dial',
    icon: () => null,
    sf: 'circle.grid.3x3',
    onPress: jest.fn(),
    testID: 'inbox-dial',
  },
  {
    label: 'New message',
    icon: () => null,
    sf: 'square.and.pencil',
    onPress: jest.fn(),
    testID: 'inbox-new',
  },
] as const;

async function rightItems(
  size: { width: number; height: number },
  first = true,
  more: Partial<Parameters<typeof useDuoHeader>[0]> = {},
) {
  jest.spyOn(Dimensions, 'get').mockReturnValue({ ...size, scale: 3, fontScale: 1 });
  mockSetOptions.mockClear();
  mockCanGoBack = !first;
  await renderHook(() =>
    useDuoHeader({ title: 'Inbox', actions: [...ACTIONS] as never, first, ...more }),
  );
  return lastOptions().unstable_headerRightItems();
}

const lastOptions = () =>
  mockSetOptions.mock.calls.at(-1)![0] as {
    unstable_headerRightItems: () => NativeStackHeaderItem[];
    unstable_headerLeftItems: () => NativeStackHeaderItem[];
    headerTitle?: string | (() => React.ReactElement);
  };

const names = (items: NativeStackHeaderItem[]) =>
  items.map((i) => (i.type === 'button' || i.type === 'menu' ? i.identifier : i.type));

afterEach(() => jest.restoreAllMocks());

it('on the outer screen, keeps the main button and puts the rest, bell and all, in the "…", with its count', async () => {
  const items = await rightItems(OUTER);
  expect(names(items)).toEqual(['inbox-new', 'duo-more']);
  const more = items[1] as Extract<NativeStackHeaderItem, { type: 'menu' }>;
  expect(more.badge?.value).toBe('9+');
  // Ask HandsFreeOS and Search everything are at the top beside the title, not in the column.
  expect(more.menu.items.map((i) => i.label)).toEqual(['Notifications, 12 new', 'Dial']);
});

it('held sideways, keeps them all in the column, the bell too', async () => {
  const items = await rightItems(SIDEWAYS);
  expect(names(items)).toEqual(['inbox-dial', 'inbox-new', 'bell-button']);
});

// The row at the top: one item at the bar's left, drawn by the app.
const topRow = () => {
  const left = lastOptions().unstable_headerLeftItems();
  expect(left).toHaveLength(1);
  const [row] = left;
  if (row?.type !== 'custom') throw new Error('The row at the top isn’t drawn by the app');
  return row.element as React.ReactElement;
};

it('puts Search everything, as a search bar, and Ask HandsFreeOS at the top of a tab’s first screen', async () => {
  await rightItems(OUTER);
  await render(topRow());
  expect(screen.getByTestId('duo-top-search')).toHaveTextContent(/Inbox/);
  expect(screen.getByTestId('app-bar-search')).toHaveTextContent('Search everything');
  expect(screen.getByTestId('ask-handsfreeos')).toBeTruthy();
});

it('puts that row, business mark first, at the bar’s left rather than as its title, so every part of it takes taps', async () => {
  await rightItems(OUTER);
  // Apple's title stays empty: the row has the title.
  expect(lastOptions().headerTitle).toBe('');
  await render(topRow());
  expect(screen.getByTestId('duo-top-search')).toContainElement(
    screen.getByTestId('business-mark'),
  );
  // The row spans the bar between its margins, less a little to spare (466 wide, no column in the test: 466 - 2 × 20 - 16).
  expect(screen.getByTestId('duo-top-search')).toHaveStyle({ width: 410 });
  // Ask HandsFreeOS and the search bar each do their job.
  await fireEvent.press(screen.getByTestId('ask-handsfreeos'));
  expect(mockGo.ask).toHaveBeenCalledTimes(1);
  await fireEvent.press(screen.getByTestId('app-bar-search'));
  expect(mockGo.search).toHaveBeenCalledTimes(1);
  // Held upright the title is Apple's own, and the mark alone is at the bar's left.
  await rightItems(UPRIGHT);
  expect(lastOptions().headerTitle).toBeUndefined();
  expect(names(lastOptions().unstable_headerLeftItems())).toEqual(['custom']);
});

it('leaves them in the column on a screen pushed over the first, and in the bar held upright', async () => {
  await rightItems(SIDEWAYS, false);
  expect(lastOptions().headerTitle).toBeUndefined();
  await rightItems(UPRIGHT);
  expect(lastOptions().headerTitle).toBeUndefined();
});

it('leaves a place for Back at the top of the column on a screen pushed over the first', async () => {
  expect(names(await rightItems(SIDEWAYS, false))).toEqual(['inbox-new', 'duo-more']);
});

it('held upright, where the buttons are in the bar along the top, keeps them all in the phone’s order', async () => {
  expect(names(await rightItems(UPRIGHT))).toEqual([
    'inbox-dial',
    'inbox-new',
    'bell-button',
    'ask-handsfreeos',
    'app-bar-search',
  ]);
});

type Menu = Extract<NativeStackHeaderItem, { type: 'menu' }>;

// A customer's screen, pushed over the tabs (owner, 6 Dec 2026: "taking some of the buttons and putting them in that
// vertical tab bar"): Call, Text, Email and Book keep their places; the rest go in the "…".
const button = (testID: string, keep = false): ColumnAction => ({
  label: testID,
  sf: 'circle',
  onPress: jest.fn(),
  testID,
  keep,
});
const RECORD: ColumnAction[] = [
  button('record-call', true),
  { ...button('record-text', true), disabled: true },
  button('record-email', true),
  button('record-book', true),
  button('record-note'),
  button('record-photo'),
  button('record-task'),
];
const pushed = (size: { width: number; height: number }, actions = RECORD, more = {}) =>
  rightItems(size, false, { actions, leading: 'back', tabs: false, ...more });

it('over the tabs, keeps a customer’s Call, Text, Email and Book under Back, and the rest in the "…"', async () => {
  const items = await pushed(OUTER);
  expect(names(items)).toEqual([
    'record-call',
    'record-text',
    'record-email',
    'record-book',
    'duo-more',
  ]);
  // Text with no number to text stays, greyed out.
  expect((items[1] as Extract<NativeStackHeaderItem, { type: 'button' }>).disabled).toBe(true);
  expect((items[4] as Menu).menu.items.map((i) => i.label)).toEqual([
    'Notifications, 12 new',
    'Ask HandsFreeOS',
    'record-note',
    'record-photo',
    'record-task',
  ]);
});

it('over the tabs held sideways, has room for the bell as well', async () => {
  expect(names(await pushed(SIDEWAYS))).toEqual([
    'record-call',
    'record-text',
    'record-email',
    'record-book',
    'bell-button',
    'duo-more',
  ]);
});

it('leaves the bell out where the screen says so (a conversation)', async () => {
  const items = await pushed(SIDEWAYS, [button('thread-call', true)], { bell: false });
  expect(names(items)).toEqual(['thread-call', 'ask-handsfreeos']);
});

it('shows a button with choices as a menu, what’s picked ticked, and as a menu of its own in the "…"', async () => {
  const pickText = jest.fn();
  const pickEmail = jest.fn();
  const mode: ColumnAction = {
    label: 'Text or email',
    sf: 'message',
    testID: 'composer-mode',
    choices: [
      { label: 'Text', on: true, onPress: pickText },
      { label: 'Email', onPress: pickEmail },
    ],
  };
  const sideways = await pushed(SIDEWAYS, [button('thread-call', true), mode]);
  const menu = sideways.find((i) => i.type === 'menu' && i.identifier === 'composer-mode') as Menu;
  expect(menu.menu.items.map((i) => [i.label, 'state' in i ? i.state : undefined])).toEqual([
    ['Text', 'on'],
    ['Email', undefined],
  ]);
  const email = menu.menu.items[1] as Extract<Menu['menu']['items'][number], { type: 'action' }>;
  email.onPress();
  expect(pickEmail).toHaveBeenCalled();

  // On the outer screen with more buttons than fit, it goes in the "…" as a menu of its own.
  const outer = await pushed(OUTER, [...RECORD, mode]);
  const more = outer.at(-1) as Menu;
  const inMore = more.menu.items.find((i) => i.label === 'Text or email');
  expect(inMore).toMatchObject({ type: 'submenu' });
});

it('hands a customer’s rows of buttons to the column, Call, Text, Email and Book first, each with Apple’s symbol', () => {
  const press = jest.fn();
  const column = recordColumn([
    { key: 'call', label: 'Call', icon: () => null, onPress: press, primary: true, disabled: true },
    { key: 'text', label: 'Text', icon: () => null, onPress: press, primary: true },
    { key: 'book', label: 'Book', icon: () => null, onPress: press },
    { key: 'note', label: 'Note', icon: () => null, onPress: press },
  ] as never);
  expect(column.map((a) => [a.testID, a.sf, !!a.keep, !!a.disabled])).toEqual([
    ['record-call', 'phone', true, true],
    ['record-text', 'message', true, false],
    ['record-book', 'calendar.badge.plus', true, false],
    ['record-note', 'note.text', false, false],
  ]);
});

it('shows a filter’s groups as parts of its menu, each choice ticked as it stands', async () => {
  const mine = jest.fn();
  const filter: ColumnAction = {
    label: 'Filter',
    sf: 'line.3.horizontal.decrease.circle',
    testID: 'inbox-filter',
    keep: true,
    choices: [
      {
        label: 'Whose conversations',
        group: [
          { label: 'Mine · 3', onPress: mine },
          { label: 'All · 9', on: true, onPress: jest.fn() },
        ],
      },
      { label: 'Only', group: [{ label: 'Unread', on: true, onPress: jest.fn() }] },
    ],
  };
  const items = await rightItems(SIDEWAYS, true, { actions: [filter] });
  const menu = items.find((i) => i.type === 'menu' && i.identifier === 'inbox-filter') as Menu;
  expect(menu.menu.items.map((g) => [g.type, g.label, 'inline' in g && g.inline])).toEqual([
    ['submenu', 'Whose conversations', true],
    ['submenu', 'Only', true],
  ]);
  const whose = menu.menu.items[0] as Extract<Menu['menu']['items'][number], { type: 'submenu' }>;
  expect(whose.items.map((c) => [c.label, 'state' in c ? c.state : undefined])).toEqual([
    ['Mine · 3', undefined],
    ['All · 9', 'on'],
  ]);
  (whose.items[0] as Extract<Menu['menu']['items'][number], { type: 'action' }>).onPress();
  expect(mine).toHaveBeenCalled();
});
