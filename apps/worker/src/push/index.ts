/**
 * Push notifications in the worker (M10): the sender (Expo's service or the stand-in), the send and receipt jobs,
 * and the moments that queue a push. `createPush(env)` picks the sender as the other providers do. README.md is
 * the contract the phone app builds on.
 */
import type { WorkerEnv } from '../env';
import { createExpoPush } from './expo';
import { createFakePush, type FakePush } from './fake';
import type { PushProvider } from './provider';
import {
  createFakeWebPush,
  createWebPush,
  type FakeWebPush,
  type VapidKeys,
  type WebPushSender,
} from './web';

export * from './provider';
export { createFakePush, type FakePush, type FakePushSent } from './fake';
export {
  messageFor,
  noticeData,
  PUSH_TTL_SECONDS,
  PUSH_WORDS,
  webPopupFor,
  type PushNotice,
  type WebPopup,
} from './payload';
export {
  createFakeWebPush,
  ensureWebPushKey,
  type FakeWebPush,
  type FakeWebPushSent,
  type VapidKeys,
  type WebPushSender,
} from './web';
export {
  PUSH_JOBS,
  pushAudience,
  pushJobKey,
  queuePush,
  queueStaffPush,
  queuePersonalPush,
  staffPushAudience,
  type PushMoment,
  type PushSendPayload,
  type StaffPushMoment,
} from './queue';

export interface PushServices {
  /** Expo's service or the stand-in; null while push is off (production with no Expo access token yet). */
  readonly provider: PushProvider | null;
  /** Locally and in tests: the stand-in, whose `sent` the tests and GET /test/push/sent read. */
  readonly fake: FakePush | null;
  /**
   * Computer pop-ups (web.ts): the browsers' push services, or the stand-in locally and in tests. Null with push off
   * (PUSH_PROVIDER=none).
   */
  readonly web?: WebPushSender | null;
  /** Locally and in tests: the pop-ups' stand-in, whose `sent` the tests read. */
  readonly webFake?: FakeWebPush | null;
}

/** The stand-in (local development, tests and the seed). */
export function fakePushServices(): PushServices & {
  readonly fake: FakePush;
  readonly webFake: FakeWebPush;
} {
  const fake = createFakePush();
  const webFake = createFakeWebPush();
  return { provider: fake, fake, web: webFake, webFake };
}

/**
 * The senders the settings pick. Computer pop-ups go whenever push is on: they need no account anywhere, only
 * HandsFreeOS's own key (`keys`, which the worker makes the first time it starts) and its web address to sign with.
 */
export function createPush(env: WorkerEnv, keys: () => Promise<VapidKeys | null>): PushServices {
  if (env.pushProvider === 'fake') return fakePushServices();
  if (env.pushProvider === 'none') return { provider: null, fake: null, web: null };
  const web = createWebPush({ keys, subject: env.webUrl });
  if (env.pushProvider === 'expo' && env.expoAccessToken)
    return { provider: createExpoPush({ accessToken: env.expoAccessToken }), fake: null, web };
  return { provider: null, fake: null, web };
}
