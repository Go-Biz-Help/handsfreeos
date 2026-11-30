import { CALL_RINGS_WORDS } from '@hfos/core';

import { ApiError } from '@/lib/api';
import type { SessionState } from '@/lib/auth/session';

import {
  PhoneCalls,
  SIGN_UP_AGAIN_MS,
  type AppVoiceToken,
  type PhoneCallsDeps,
} from '../registration';

/**
 * This phone signed up for customers' calls (calls ring the app, 30 Nov 2026): once for each business whose pick rings
 * the app, as the worker says with the token; asked again when a pick changes and twice a day; off again when the
 * pick goes off and at sign-out; quiet for a business with no number; saying so when HandsFreeOS hasn't set phones up.
 */

const DALE = '11111111-1111-4111-8111-111111111111';
const LONE_STAR = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const BELLA = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

class Watch {
  private readonly listeners = new Set<() => void>();
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  fire() {
    for (const listener of this.listeners) listener();
  }
}

function setup(options: { voice?: boolean; online?: boolean } = {}) {
  const kit: string[] = [];
  const asked: string[] = [];
  const values = new Map<string, unknown>();
  let session: SessionState = {
    status: 'signedIn',
    person: { userId: DALE, email: 'dale@lonestarhvac.test', name: 'Dale Ramsey' },
    expiresAt: 0,
  };
  let online = options.online ?? true;
  let now = 1_000_000;
  const rings: Record<string, boolean> = { [LONE_STAR]: true, [BELLA]: false };
  const refusals: Record<string, Error> = {};
  let provider = 'twilio';
  const sessionWatch = new Watch();
  const network = new Watch();
  const active = new Watch();

  const deps: PhoneCallsDeps = {
    voice:
      options.voice === false
        ? null
        : {
            register: async (token) => {
              kit.push(`register ${token}`);
            },
            unregister: async (token) => {
              kit.push(`unregister ${token}`);
            },
          },
    voiceToken: async (workspaceId): Promise<AppVoiceToken> => {
      asked.push(workspaceId);
      const refused = refusals[workspaceId];
      if (refused) throw refused;
      return {
        token: `token-${workspaceId.slice(0, 4)}`,
        provider,
        rings: rings[workspaceId] ?? false,
      };
    },
    businesses: () => [LONE_STAR, BELLA],
    session: { getState: () => session, subscribe: sessionWatch.subscribe },
    network: { online: () => online, subscribe: network.subscribe },
    appActive: { isActive: () => true, subscribe: active.subscribe },
    store: {
      get: <T>(key: string) => values.get(key) as T | undefined,
      set: (key, value) => values.set(key, value),
      remove: (key) => values.delete(key),
    },
    now: () => now,
  };
  const calls = new PhoneCalls(deps);
  return {
    calls,
    kit,
    asked,
    rings,
    refusals,
    status: (id: string) => calls.getSnapshot().businesses[id]?.status,
    message: (id: string) => calls.getSnapshot().businesses[id]?.message,
    later: (ms: number) => {
      now += ms;
    },
    goOffline: () => {
      online = false;
      network.fire();
    },
    goOnline: () => {
      online = true;
      network.fire();
    },
    comeToFront: () => active.fire(),
    useStandIn: () => {
      provider = 'fake';
    },
    signOut: () => {
      session = { status: 'signedOut', ended: false };
      sessionWatch.fire();
    },
  };
}

it('signs up for each business whose pick rings the app, once the picks are known', async () => {
  const t = setup();
  t.calls.start();
  await t.calls.settled();
  // The picks aren't read yet and nothing was signed up: nothing to ask.
  expect(t.asked).toEqual([]);

  await t.calls.picksChanged({ [LONE_STAR]: true, [BELLA]: false });
  expect(t.asked).toEqual([LONE_STAR]);
  expect(t.kit).toEqual(['register token-aaaa']);
  expect(t.status(LONE_STAR)).toBe('ready');
  expect(t.status(BELLA)).toBe('off');
  expect(t.calls.signedUp()).toEqual({ userId: DALE, at: { [LONE_STAR]: 1_000_000 } });

  // The same picks again (the profile synced something else): nothing new.
  await t.calls.picksChanged({ [LONE_STAR]: true, [BELLA]: false });
  t.comeToFront();
  await t.calls.settled();
  expect(t.kit).toEqual(['register token-aaaa']);
});

it('signs up again twice a day, when the app comes to the front', async () => {
  const t = setup();
  await t.calls.picksChanged({ [LONE_STAR]: true, [BELLA]: false });
  t.later(SIGN_UP_AGAIN_MS + 1);
  t.calls.start();
  await t.calls.settled();
  expect(t.kit).toEqual(['register token-aaaa', 'register token-aaaa']);
});

it('comes off a business when its pick goes off, here or on the web', async () => {
  const t = setup();
  await t.calls.picksChanged({ [LONE_STAR]: true, [BELLA]: false });
  t.rings[LONE_STAR] = false;
  await t.calls.picksChanged({ [LONE_STAR]: false, [BELLA]: false });
  expect(t.kit).toEqual(['register token-aaaa', 'unregister token-aaaa']);
  expect(t.status(LONE_STAR)).toBe('off');
  expect(t.calls.signedUp()?.at).toEqual({});
});

it('asks at once when the switch on this phone is flipped', async () => {
  const t = setup();
  t.rings[BELLA] = true;
  await t.calls.syncNow(BELLA);
  expect(t.kit).toEqual(['register token-bbbb']);
  expect(t.status(BELLA)).toBe('ready');
});

it('is quiet for a business with no number, and says so when phones aren’t set up', async () => {
  const t = setup();
  t.refusals[LONE_STAR] = new ApiError('No number', 409, 'conflict', null, 'no_number');
  t.refusals[BELLA] = new ApiError(
    'Calls can’t ring iPhones yet, because HandsFreeOS hasn’t finished setting that up.',
    409,
    'conflict',
    null,
    'app_calls_not_set_up',
  );
  await t.calls.picksChanged({ [LONE_STAR]: true, [BELLA]: true });
  expect(t.kit).toEqual([]);
  expect(t.status(LONE_STAR)).toBe('no-number');
  expect(t.status(BELLA)).toBe('not-set-up');
  expect(t.message(BELLA)).toContain('HandsFreeOS hasn’t finished setting that up');
});

it('waits for signal, then signs up', async () => {
  const t = setup({ online: false });
  t.calls.start();
  await t.calls.picksChanged({ [LONE_STAR]: true, [BELLA]: false });
  expect(t.status(LONE_STAR)).toBe('waiting-for-signal');
  t.goOnline();
  await t.calls.settled();
  expect(t.kit).toEqual(['register token-aaaa']);
  expect(t.status(LONE_STAR)).toBe('ready');
});

it('says this phone isn’t ready when the calling kit refuses', async () => {
  const t = setup();
  const calls = t.calls as unknown as { deps: PhoneCallsDeps };
  calls.deps.voice!.register = async () => {
    throw new Error('Firebase is not set up');
  };
  await t.calls.picksChanged({ [LONE_STAR]: true, [BELLA]: false });
  expect(t.status(LONE_STAR)).toBe('failed');
  expect(t.message(LONE_STAR)).toBe(CALL_RINGS_WORDS.app.notReady);
  expect(t.calls.signedUp()).toBeNull();
});

it('comes off every business at sign-out, while HandsFreeOS still knows who it is', async () => {
  const t = setup();
  t.rings[BELLA] = true;
  await t.calls.picksChanged({ [LONE_STAR]: true, [BELLA]: true });
  await t.calls.beforeSignOut();
  expect(t.kit.filter((k) => k.startsWith('unregister')).sort()).toEqual([
    'unregister token-aaaa',
    'unregister token-bbbb',
  ]);
  expect(t.calls.signedUp()).toBeNull();
  t.signOut();
  await t.calls.settled();
  expect(t.calls.getSnapshot().businesses).toEqual({});
});

it('signs nothing up with the stand-in carrier, and still says Ready', async () => {
  const t = setup();
  t.useStandIn();
  await t.calls.picksChanged({ [LONE_STAR]: true, [BELLA]: false });
  expect(t.kit).toEqual([]);
  expect(t.status(LONE_STAR)).toBe('ready');
});

it('does nothing in a build without the calling kit', async () => {
  const t = setup({ voice: false });
  await t.calls.picksChanged({ [LONE_STAR]: true, [BELLA]: false });
  expect(t.asked).toEqual([]);
  expect(t.calls.getSnapshot()).toEqual({ available: false, businesses: {} });
});
