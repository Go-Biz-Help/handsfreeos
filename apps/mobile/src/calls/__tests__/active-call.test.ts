import { ActiveCalls, ENDED_SHOWN_MS, callDetailsOf, type KitCall } from '../active-call';

/**
 * The call this phone is on, for the call screen: who it is (what the worker sent with the call), connected and for
 * how long, Mute, Speaker, the keypad and Hang up, and "Call ended" for a moment once it's over.
 */

const PARAMS = {
  workspaceId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  lineName: 'Bella’s Salon',
  callerName: 'Jane Smith',
  from: '+15553301288',
  personId: 'pppppppp-pppp-4ppp-8ppp-pppppppppppp',
  leadTitle: 'New lead · Balayage',
  teammates: '2',
  displayName: 'Jane Smith',
};

class FakeCall implements KitCall {
  state = 'connecting';
  muted = false;
  digits: string[] = [];
  private listeners = new Map<string, ((...args: unknown[]) => void)[]>();
  constructor(private readonly params: Record<string, string> = {}) {}
  getSid = () => 'CA123';
  getState = () => this.state;
  getCustomParameters = () => this.params;
  getInitialConnectedTimestamp = () => undefined;
  isMuted = () => this.muted;
  mute = async (on: boolean) => {
    this.muted = on;
    return on;
  };
  sendDigits = async (d: string) => {
    this.digits.push(d);
  };
  disconnect = async () => {
    this.emit('disconnected');
  };
  on = (event: string, listener: (...args: unknown[]) => void) => {
    this.listeners.set(event, [...(this.listeners.get(event) ?? []), listener]);
    return this;
  };
  removeAllListeners = () => {
    this.listeners.clear();
    return this;
  };
  emit(event: string) {
    for (const l of this.listeners.get(event) ?? []) l();
  }
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

it('reads who it is from what came with the call, and leaves out what didn’t', () => {
  expect(callDetailsOf({ ...PARAMS, personId: '', leadTitle: ' ' })).toEqual({
    workspaceId: PARAMS.workspaceId,
    lineName: 'Bella’s Salon',
    callerName: 'Jane Smith',
    from: '+15553301288',
    personId: null,
    leadTitle: null,
  });
});

it('follows a call from answered to ended, with mute, speaker and keys', async () => {
  let speaker = false;
  const calls = new ActiveCalls(
    { speakerOn: async () => speaker, setSpeaker: async (on) => void (speaker = on) },
    undefined,
    () => 5_000,
  );
  const call = new FakeCall();
  calls.follow(call, PARAMS);
  expect(calls.getSnapshot()).toMatchObject({
    sid: 'CA123',
    stage: 'connecting',
    callerName: 'Jane Smith',
    connectedAt: null,
  });

  call.emit('connected');
  expect(calls.getSnapshot()).toMatchObject({ stage: 'connected', connectedAt: 5_000 });

  await calls.setMuted(true);
  expect(call.muted).toBe(true);
  expect(calls.getSnapshot()?.muted).toBe(true);
  await calls.setSpeaker(true);
  expect(speaker).toBe(true);
  expect(calls.getSnapshot()?.speaker).toBe(true);
  await calls.press('1');
  expect(call.digits).toEqual(['1']);

  call.emit('reconnecting');
  expect(calls.getSnapshot()?.stage).toBe('reconnecting');
  call.emit('reconnected');
  expect(calls.getSnapshot()?.stage).toBe('connected');

  await calls.hangUp();
  expect(calls.getSnapshot()?.stage).toBe('ended');
  jest.advanceTimersByTime(ENDED_SHOWN_MS);
  expect(calls.getSnapshot()).toBeNull();
});

it('picks up a call already under way, once', () => {
  const calls = new ActiveCalls(null);
  const call = new FakeCall(PARAMS);
  call.state = 'connected';
  calls.follow(call);
  calls.follow(call);
  expect(calls.getSnapshot()).toMatchObject({ stage: 'connected', lineName: 'Bella’s Salon' });
  expect(calls.getSnapshot()?.connectedAt).not.toBeNull();
});
