import type { TaskOut } from '@hfos/core';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import * as React from 'react';

import { TodayPane } from '@/components/home/today-pane';
import { BusinessProvider } from '@/components/shell/business-context';
import type { Me } from '@/lib/businesses';
import { completeTask } from '@/tasks/actions';

/**
 * Today, beside Home on the iPhone Duo's inner screen (5 Dec 2026, the design board's "Home, open sideways"): the
 * day's appointments, then the person's own tasks that are late or due today, each opening what it opens elsewhere.
 */

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('@/tasks/actions', () => ({ completeTask: jest.fn(), reopenTask: jest.fn() }));
jest.mock('@/calendar/use-calendar', () => ({
  useCalendarZone: () => 'America/Chicago',
  useNow: () => Date.parse('2026-12-05T15:00:00.000Z'),
  useCalendarRange: () => ({}),
  useAgendaDay: () => ({ rows: [], onDay: [], marked: new Set() }),
}));

const task = (id: string, dueBucket: TaskOut['dueBucket'], title: string): TaskOut => ({
  id,
  title,
  notes: null,
  dueAt: '2026-12-05T15:00:00.000Z',
  allDay: false,
  remindBeforeMinutes: 0,
  dueBucket,
  assignee: { id: 'u1', fullName: 'Dale Porter' },
  person: null,
  company: null,
  lead: { id: 'l1', title: 'Roof replacement' },
  customRecord: null,
  doneAt: null,
  doneBy: null,
  createdBy: { id: 'u1', fullName: 'Dale Porter' },
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
});

jest.mock('@/tasks/use-tasks', () => ({
  useTasks: () => ({
    loading: false,
    open: [],
    groups: [
      { key: 'overdue', label: 'Overdue', tone: 'danger', items: [mockLate] },
      { key: 'today', label: 'Today', tone: 'accent', items: [mockToday] },
      { key: 'week', label: 'This week', tone: 'muted', items: [mockLater] },
    ],
    done: [],
    counts: { mine: 3, all: 3 },
    timeZone: 'America/Chicago',
    changes: [],
  }),
}));
const mockLate = task('t-late', 'overdue', 'Send the roof estimate');
const mockToday = task('t-today', 'today', 'Call Kim back');
const mockLater = task('t-later', 'week', 'Order shingles');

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

it('says nothing is booked, lists the late and due-today tasks only, and opens and completes them', async () => {
  await render(
    <BusinessProvider
      value={{ userId: DALE, me, business: me.businesses[0]!, openSwitcher: () => undefined }}
    >
      <TodayPane />
    </BusinessProvider>,
  );
  expect(screen.getByTestId('home-today-none')).toHaveTextContent(/Nothing booked/);
  expect(screen.getByTestId('task-row-t-late')).toBeTruthy();
  expect(screen.getByTestId('task-row-t-today')).toBeTruthy();
  expect(screen.queryByTestId('task-row-t-later')).toBeNull();

  await fireEvent.press(screen.getAllByTestId('task-title')[1]!);
  expect(router.push).toHaveBeenCalledWith(`/app/w/${me.businesses[0]!.id}/leads/l1`);

  await fireEvent.press(screen.getAllByTestId('task-toggle')[0]!);
  expect(completeTask).toHaveBeenCalledWith(me.businesses[0]!.id, 't-late', DALE);
});
