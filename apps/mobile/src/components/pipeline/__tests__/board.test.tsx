import { fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';
import { Dimensions } from 'react-native';

import Pipeline from '@/app/app/w/[workspaceId]/(tabs)/(pipeline)/pipeline';
import { BusinessProvider } from '@/components/shell/business-context';
import type { Me } from '@/lib/businesses';
import { setDuoForTests } from '@/lib/duo';

/**
 * The Pipeline tab on the iPhone Duo's inner screen (5 Dec 2026): a board fits, so every stage is a column side by
 * side, as on the web, in place of one stage at a time with chips. The outer screen and every other phone keep the
 * chips.
 */

jest.mock('expo-router', () => ({
  router: { push: jest.fn() },
  useLocalSearchParams: () => ({}),
  usePathname: () => '/',
}));
jest.mock('@/components/shell/status-strip', () => ({ StatusStrip: () => null }));
jest.mock('@/pipeline/use-pipeline', () => {
  const stage = (id: string, name: string, kind: 'open' | 'won' | 'lost') => ({
    id,
    name,
    kind,
    position: 0,
    leads: [],
    count: 0,
    valueCents: 0,
  });
  return {
    useBoard: () => ({
      loading: false,
      pipelines: [{ id: 'p1', name: 'Sales' }],
      pipeline: { id: 'p1', name: 'Sales' },
      stages: [
        stage('s-new', 'New', 'open'),
        stage('s-quoted', 'Quoted', 'open'),
        stage('s-won', 'Won', 'won'),
      ],
      openCount: 0,
      openValueCents: 0,
    }),
  };
});

const DALE = '11111111-1111-4111-8111-111111111111';
const me: Me = {
  user: { id: DALE, email: 'dale@lonestarhvac.test', fullName: 'Dale Porter' },
  businesses: [
    {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      name: 'Lone Star HVAC & Roofing',
      organizationId: 'org',
      organizationName: 'Lone Star HVAC & Roofing',
      role: 'owner',
      timezone: 'America/Chicago',
    },
  ],
  organizations: [{ id: 'org', name: 'Lone Star HVAC & Roofing', role: 'owner' }],
  fetchedAt: 0,
};

const mount = () =>
  render(
    <BusinessProvider
      value={{ userId: DALE, me, business: me.businesses[0]!, openSwitcher: () => undefined }}
    >
      <Pipeline />
    </BusinessProvider>,
  );

let size: jest.SpyInstance | undefined;
const held = (width: number, height: number) => {
  size = jest.spyOn(Dimensions, 'get').mockReturnValue({ width, height, scale: 3, fontScale: 1 });
};

afterEach(() => {
  size?.mockRestore();
  setDuoForTests(null);
});

it('shows every stage as a column on the Duo’s inner screen', async () => {
  setDuoForTests(true);
  held(951, 669);
  await mount();
  const board = screen.getByTestId('pipeline-board');
  await fireEvent(board, 'layout', { nativeEvent: { layout: { width: 855, height: 600 } } });
  for (const id of ['s-new', 's-quoted', 's-won'])
    expect(screen.getByTestId(`pipeline-column-${id}`)).toBeTruthy();
  expect(screen.getAllByTestId('stage-empty')).toHaveLength(3);
  expect(screen.queryByTestId('pipeline-list')).toBeNull();
});

it('keeps one stage at a time on the outer screen', async () => {
  setDuoForTests(true);
  held(466, 678);
  await mount();
  expect(screen.queryByTestId('pipeline-board')).toBeNull();
  expect(screen.getByTestId('pipeline-list')).toBeTruthy();
});
