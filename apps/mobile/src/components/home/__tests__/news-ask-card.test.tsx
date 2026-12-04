import { useQuery } from '@powersync/react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { NewsAskCard } from '@/components/home/news-ask-card';
import { BusinessProvider } from '@/components/shell/business-context';
import { toast } from '@/components/ui/toast';
import { change } from '@/changes';
import type { Me } from '@/lib/businesses';
import type { RegistrationSnapshot } from '@/push/registration';

/**
 * Home's one-time ask about HandsFreeOS news (the owner, 4 Dec 2026): shown on a phone that gets notifications until
 * the person answers; Yes turns the news switch on and Not now leaves it off, each saving every push switch with
 * `newsAsked`, as Settings → Notifications saves them; a refusal keeps the card.
 */

jest.mock('@/changes', () => ({ change: jest.fn() }));
let mockRegistration: RegistrationSnapshot;
jest.mock('@/push/hooks', () => ({ usePushRegistration: () => mockRegistration }));

const DALE = '11111111-1111-4111-8111-111111111111';
const me: Me = {
  user: { id: DALE, email: 'dale@lonestarhvac.test', fullName: 'Dale Ramsey' },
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
  organizations: [],
  fetchedAt: 0,
};

let settings: Record<string, unknown> | null = {};

async function show() {
  jest.mocked(useQuery).mockImplementation(((sql: string) => ({
    data:
      sql.includes('my_profile') && settings !== null
        ? [{ settings: JSON.stringify(settings) }]
        : [],
    isLoading: false,
    isFetching: false,
  })) as never);
  await render(
    <BusinessProvider
      value={{ userId: DALE, me, business: me.businesses[0]!, openSwitcher: () => undefined }}
    >
      <NewsAskCard />
    </BusinessProvider>,
  );
}

beforeEach(() => {
  settings = {};
  mockRegistration = {
    status: 'registered',
    permission: 'granted',
    canAskAgain: true,
    token: 'ExponentPushToken[news-1]',
    registeredAt: 1,
    message: null,
  };
  jest.mocked(change).mockReset();
  jest.spyOn(toast, 'show').mockImplementation(() => 1);
  jest.spyOn(toast, 'error').mockImplementation(() => 1);
});

it('asks on a phone that gets notifications, and Yes turns HandsFreeOS news on', async () => {
  jest.mocked(change).mockResolvedValue({ id: 'c1', queued: false } as never);
  await show();
  expect(screen.getByText('Get HandsFreeOS news on your phone?')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('news-ask-yes'));
  await act(async () => undefined);
  const [name, input] = jest.mocked(change).mock.calls[0]!;
  expect(name).toBe('user.update_profile');
  const saved = (input as { settings: { push: Record<string, boolean>; newsAsked: boolean } })
    .settings;
  expect(saved.newsAsked).toBe(true);
  expect(saved.push.news).toBe(true);
  // Every switch goes with it, the rest as they were: payments still off, the others on.
  expect(saved.push.payment).toBe(false);
  expect(saved.push.urgent).toBe(true);
  expect(toast.show).toHaveBeenCalledWith('You’ll get HandsFreeOS news on your phone.');
  expect(screen.queryByTestId('news-ask')).toBeNull();
});

it('Not now leaves it off, and the ask doesn’t come back', async () => {
  jest.mocked(change).mockResolvedValue({ id: 'c1', queued: false } as never);
  settings = { push: { urgent: false } };
  await show();
  await fireEvent.press(screen.getByTestId('news-ask-no'));
  await act(async () => undefined);
  const input = jest.mocked(change).mock.calls[0]![1] as {
    settings: { push: Record<string, boolean>; newsAsked: boolean };
  };
  expect(input.settings.newsAsked).toBe(true);
  expect(input.settings.push).toMatchObject({ news: false, urgent: false });
  expect(screen.queryByTestId('news-ask')).toBeNull();
});

it('keeps the card when the save is refused', async () => {
  jest.mocked(change).mockRejectedValue(new Error('This needs signal.'));
  await show();
  await fireEvent.press(screen.getByTestId('news-ask-yes'));
  await act(async () => undefined);
  expect(toast.error).toHaveBeenCalledWith('This needs signal.');
  expect(screen.getByTestId('news-ask')).toBeTruthy();
});

it.each([
  ['once answered', { newsAsked: true }, 'registered'],
  ['when news is on already', { push: { news: true } }, 'registered'],
  ['before the profile is here', null, 'registered'],
  ['on a phone without notifications', {}, 'no-permission'],
] as const)('stays away %s', async (_, set, status) => {
  settings = set === null ? null : { ...set };
  mockRegistration = { ...mockRegistration, status };
  await show();
  expect(screen.queryByTestId('news-ask')).toBeNull();
});
