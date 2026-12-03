import {
  KEYBOARD_DATA_KEY,
  KEYBOARD_ONLINE_KEY,
  KEYBOARD_SESSION_KEY,
  readKeyboardOnline,
  readKeyboardSession,
} from '@hfos/core';
import { useQuery } from '@powersync/react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as React from 'react';

import KeyboardSettings from '@/app/app/w/[workspaceId]/(tabs)/(more)/settings/keyboard';
import { BusinessProvider } from '@/components/shell/business-context';
import { toast } from '@/components/ui/toast';
import { KeepKeyboardFresh } from '@/keyboard/keep-fresh';
import {
  keepKeyboardConnected,
  keyboardOnlineState,
  resetKeyboardConnectTries,
} from '@/keyboard/online';
import { forgetKeyboard, readStoredKeyboard } from '@/keyboard/store';
import { api } from '@/lib/api';
import type { Me } from '@/lib/businesses';
import { workerPost } from '@/lib/worker';

import HfosShared from '../../../modules/hfos-shared';

/**
 * Search everything on the keyboard (docs/phone-keyboard.md, "Going online"): off until the person turns it on; on
 * gives the keyboard a sign-in of its own, in the phone's keychain and never in the copy; off, or signing out, takes
 * it away and ends that session alone; a sign-in that ended is given again when the app is next open; and the
 * person's other businesses reach the keyboard's copy from HandsFreeOS.
 */

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), replace: jest.fn(), push: jest.fn(), canGoBack: () => true },
  useLocalSearchParams: () => ({}),
  usePathname: () => '/',
}));
jest.mock('@/components/shell/status-strip', () => ({ StatusStrip: () => null }));
jest.mock('@/lib/grants', () => ({ useGrants: () => ({ role: 'owner', permissions: null }) }));
jest.mock('@/lib/api', () => {
  class ApiError extends Error {
    readonly status: number;
    constructor(message: string, code: number) {
      super(message);
      this.status = code;
    }
  }
  return {
    ApiError,
    api: { POST: jest.fn() },
    unwrap: (result: { data?: unknown; error?: unknown }) => {
      if (result.error) throw result.error;
      return result.data;
    },
  };
});
jest.mock('@/lib/worker', () => ({ workerPost: jest.fn() }));
// A store build knows where the worker is; the tests' build is given no address for it.
jest.mock('@/lib/config', () => {
  const actual: { config: Record<string, unknown> } = jest.requireActual('@/lib/config');
  return { ...actual, config: { ...actual.config, workerUrl: 'http://worker.test' } };
});

const DALE = '11111111-1111-4111-8111-111111111111';
let mockSignedInAs: string | null = DALE;
jest.mock('@/lib/auth', () => ({
  session: {
    getState: () =>
      mockSignedInAs
        ? { status: 'signedIn', person: { userId: mockSignedInAs } }
        : { status: 'signedOut' },
    accessToken: async () => 'app-token',
  },
}));

/** Supabase Auth, as the app's throwaway client sees it: redeeming the one-time sign-in, and ending a session. */
const mockVerifyOtp = jest.fn();
const mockSetSession = jest.fn(async () => ({ error: null }));
const mockSignOut = jest.fn(async () => ({ error: null }));
jest.mock('@supabase/supabase-js', () => ({
  createClient: jest.fn(() => ({
    auth: { verifyOtp: mockVerifyOtp, setSession: mockSetSession, signOut: mockSignOut },
  })),
}));

const { ApiError } = jest.requireMock<{
  ApiError: new (message: string, status: number) => Error;
}>('@/lib/api');

const LONE_STAR = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ROOFING = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const business = (id: string, name: string) => ({
  id,
  name,
  organizationId: 'org',
  organizationName: 'Lone Star',
  role: 'owner' as const,
  timezone: 'America/Chicago',
});
const me: Me = {
  user: { id: DALE, email: 'dale@lonestarhvac.test', fullName: 'Dale Ramsey' },
  businesses: [business(LONE_STAR, 'Lone Star HVAC'), business(ROOFING, 'Lone Star Roofing')],
  organizations: [{ id: 'org', name: 'Lone Star', role: 'owner' }],
  fetchedAt: 0,
};

const post = api.POST as unknown as jest.Mock<Promise<unknown>, [string, { body: unknown }?]>;
const worker = jest.mocked(workerPost);

function inBusiness(children: React.ReactNode) {
  return (
    <BusinessProvider
      value={{ userId: DALE, me, business: me.businesses[0]!, openSwitcher: () => undefined }}
    >
      {children}
    </BusinessProvider>
  );
}

const session = (userId = DALE) => ({
  data: {
    session: {
      access_token: 'kb-access',
      refresh_token: 'kb-refresh',
      expires_in: 3600,
      user: { id: userId },
    },
  },
  error: null,
});

const secret = () => readKeyboardSession(HfosShared.readSecret!(KEYBOARD_SESSION_KEY));
const online = () => readKeyboardOnline(HfosShared.read(KEYBOARD_ONLINE_KEY));

beforeEach(() => {
  mockSignedInAs = DALE;
  forgetKeyboard();
  resetKeyboardConnectTries();
  jest.clearAllMocks();
  worker.mockResolvedValue({ tokenHash: 'one-time' });
  mockVerifyOtp.mockResolvedValue(session());
  jest.spyOn(toast, 'show').mockImplementation(() => 1);
  jest.mocked(useQuery).mockImplementation(((sql: string) => ({
    data: sql.includes('FROM workspaces') ? [{ name: 'Lone Star HVAC', settings: '{}' }] : [],
    isLoading: false,
    isFetching: false,
  })) as never);
  post.mockImplementation(async (path: string, options?: { body: unknown }) => {
    if (path === '/v1/queries/template.list') return { data: { templates: [] } };
    if (path === '/v1/queries/keyboard.business')
      return {
        data: {
          id: (options!.body as { workspaceId: string }).workspaceId,
          name: 'Lone Star Roofing LLC',
          settings: { website: 'https://roofing.test' },
          site: { slug: 'roofing', name: 'Lone Star Roofing', enabled: true },
          domain: 'book.roofing.test',
          phoneE164: null,
          email: null,
          calendars: [
            {
              name: 'Inspections',
              slug: 'inspect',
              status: 'active',
              public: true,
              createdAt: null,
            },
          ],
          forms: [],
          templates: [
            {
              id: 't9',
              name: 'Roof quote',
              channel: 'sms',
              body: 'Your quote is ready.',
              folder: null,
            },
          ],
        },
      };
    return { data: { domain: null } };
  });
});

describe('Search everything on the keyboard', () => {
  it('is off until the person turns it on, and the keyboard holds no sign-in', async () => {
    const view = await render(inBusiness(<KeyboardSettings />));
    expect(screen.getByTestId('keyboard-search-everything')).not.toBeChecked();
    expect(keyboardOnlineState()).toBe('off');
    expect(secret()).toBeNull();
    expect(worker).not.toHaveBeenCalled();
    view.unmount();
  });

  it('gives the keyboard a sign-in of its own, in the keychain and never in the copy', async () => {
    const view = await render(inBusiness(<KeyboardSettings />));
    await act(async () => {
      fireEvent.press(screen.getByTestId('keyboard-search-everything'));
    });
    await waitFor(() => expect(keyboardOnlineState()).toBe('on'));
    expect(worker).toHaveBeenCalledWith('/v1/keyboard/sign-in', {});
    expect(mockVerifyOtp).toHaveBeenCalledWith({ token_hash: 'one-time', type: 'email' });
    expect(secret()).toMatchObject({
      userId: DALE,
      access: 'kb-access',
      refresh: 'kb-refresh',
      expiresIn: 3600,
    });
    // Where to ask sits with the templates and links; it holds no sign-in.
    const where = online()!;
    expect(where).toMatchObject({ userId: DALE, auth: 'http://supabase.test' });
    expect(where.headers['x-hfos-client']).toBe('mobile');
    expect(JSON.stringify(where)).not.toContain('kb-');
    expect(HfosShared.read(KEYBOARD_DATA_KEY) ?? '').not.toContain('kb-');
    expect(screen.getByTestId('keyboard-online')).toHaveTextContent(/sees only what you can see/);
    expect(screen.getByTestId('keyboard-search-everything')).toBeChecked();
    view.unmount();
  });

  it('takes it away when the switch goes off, and ends that session alone', async () => {
    const view = await render(inBusiness(<KeyboardSettings />));
    await act(async () => {
      fireEvent.press(screen.getByTestId('keyboard-search-everything'));
    });
    await waitFor(() => expect(keyboardOnlineState()).toBe('on'));
    await act(async () => {
      fireEvent.press(screen.getByTestId('keyboard-search-everything'));
    });
    expect(keyboardOnlineState()).toBe('off');
    expect(secret()).toBeNull();
    expect(online()).toBeNull();
    await waitFor(() => expect(mockSignOut).toHaveBeenCalledWith({ scope: 'local' }));
    expect(mockSetSession).toHaveBeenCalledWith({
      access_token: 'kb-access',
      refresh_token: 'kb-refresh',
    });
    view.unmount();
  });

  it('takes it away when the person signs out', async () => {
    const view = await render(inBusiness(<KeyboardSettings />));
    await act(async () => {
      fireEvent.press(screen.getByTestId('keyboard-search-everything'));
    });
    await waitFor(() => expect(keyboardOnlineState()).toBe('on'));
    await act(async () => {
      forgetKeyboard();
    });
    expect(secret()).toBeNull();
    expect(online()).toBeNull();
    view.unmount();
  });

  it('says so in the worker’s words when it’s refused, and stays off', async () => {
    worker.mockRejectedValue(
      new ApiError('Wait ten minutes, then turn Search everything on again.', 429),
    );
    const view = await render(inBusiness(<KeyboardSettings />));
    await act(async () => {
      fireEvent.press(screen.getByTestId('keyboard-search-everything'));
    });
    await waitFor(() =>
      expect(toast.show).toHaveBeenCalledWith(
        'Wait ten minutes, then turn Search everything on again.',
      ),
    );
    expect(keyboardOnlineState()).toBe('off');
    expect(secret()).toBeNull();
    view.unmount();
  });

  it('keeps nothing when the sign-in that came back is someone else’s', async () => {
    mockVerifyOtp.mockResolvedValue(session('99999999-9999-4999-8999-999999999999'));
    const view = await render(inBusiness(<KeyboardSettings />));
    await act(async () => {
      fireEvent.press(screen.getByTestId('keyboard-search-everything'));
    });
    await waitFor(() => expect(toast.show).toHaveBeenCalled());
    expect(secret()).toBeNull();
    expect(online()).toBeNull();
    expect(mockSignOut).toHaveBeenCalledWith({ scope: 'local' });
    view.unmount();
  });

  it('gives a new sign-in when the keyboard’s ended, and none to the next person', async () => {
    const view = await render(inBusiness(<KeyboardSettings />));
    await act(async () => {
      fireEvent.press(screen.getByTestId('keyboard-search-everything'));
    });
    await waitFor(() => expect(keyboardOnlineState()).toBe('on'));
    // Supabase refused it, so the keyboard removed it: the switch is still on.
    HfosShared.writeSecret!(KEYBOARD_SESSION_KEY, null);
    expect(keyboardOnlineState()).toBe('lost');
    worker.mockClear();
    await act(async () => {
      await keepKeyboardConnected();
    });
    expect(worker).toHaveBeenCalledTimes(1);
    expect(keyboardOnlineState()).toBe('on');
    // Someone else signs in on this phone: the switch was the first person's.
    mockSignedInAs = '22222222-2222-4222-8222-222222222222';
    await act(async () => {
      await keepKeyboardConnected();
    });
    expect(keyboardOnlineState()).toBe('off');
    expect(secret()).toBeNull();
    view.unmount();
  });
});

describe('Every business on the keyboard', () => {
  it('adds the person’s other businesses from HandsFreeOS, after the open one', async () => {
    const view = await render(inBusiness(<KeepKeyboardFresh />));
    await waitFor(() => expect(readStoredKeyboard()?.businesses).toHaveLength(2));
    const [open, other] = readStoredKeyboard()!.businesses;
    expect(open!.id).toBe(LONE_STAR);
    expect(other).toMatchObject({ id: ROOFING, name: 'Lone Star Roofing' });
    expect(other!.templates.map((t) => t.name)).toEqual(['Roof quote']);
    // On its own web address, since one is serving.
    expect(other!.links.find((l) => l.kind === 'booking')!.url).toBe(
      'https://book.roofing.test/book/roofing/inspect',
    );
    expect(post).toHaveBeenCalledWith('/v1/queries/keyboard.business', {
      body: { workspaceId: ROOFING },
    });
    view.unmount();
  });

  it('keeps the copy it had of a business it couldn’t fetch', async () => {
    const view = await render(inBusiness(<KeepKeyboardFresh />));
    await waitFor(() => expect(readStoredKeyboard()?.businesses).toHaveLength(2));
    view.unmount();
    post.mockImplementation(async (path: string) => {
      if (path === '/v1/queries/keyboard.business') throw new TypeError('Network request failed');
      return path === '/v1/queries/template.list'
        ? { data: { templates: [] } }
        : { data: { domain: null } };
    });
    const again = await render(inBusiness(<KeepKeyboardFresh />));
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith('/v1/queries/keyboard.business', expect.anything()),
    );
    expect(readStoredKeyboard()!.businesses.map((b) => b.id)).toEqual([LONE_STAR, ROOFING]);
    again.unmount();
  });
});
