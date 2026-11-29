'use client';
/**
 * Computer pop-ups (the owner, 29 Nov 2026; 20261027038100): this browser signed up for the person's notifications,
 * so what reaches their phone also pops up on the computer, under the same Push switches. public/sw.js shows them.
 *
 * - **Turning on** asks the browser's permission, signs up with its push service using HandsFreeOS's public key
 *   (`web_push.key`), then hands what it got to `web_push.subscribe`.
 * - **Turning off**, and **signing out**, tell HandsFreeOS first (`web_push.unsubscribe`), then drop the sign-up.
 * - **Each visit** (`keepComputerPopups`, at most once a day) signs up again for whoever turned it on, so a browser
 *   stays on after its push service hands it a new address or HandsFreeOS's key changes. A sign-up left by someone
 *   else who used this browser is dropped, never handed to the person now signed in.
 */
import { apiBrowser, unwrap } from '@/lib/api/client';

export type PopupState = 'unsupported' | 'blocked' | 'off' | 'on';

export const POPUP_WORDS = {
  on: 'Pop-ups on this computer',
  turnOn: 'Turn on pop-ups on this computer',
  turnOff: 'Turn off',
  unsupported: 'This browser can’t show pop-ups',
  unsupportedWhy:
    'Pop-ups need Chrome, Edge, Firefox, or Safari 16 or later on a Mac. On an iPhone or iPad, use the HandsFreeOS app.',
  blocked:
    'Pop-ups are blocked for HandsFreeOS in this browser. Allow notifications for this site in the browser’s settings (the icon left of the address), then turn them on here.',
  denied:
    'The browser said no to pop-ups. To change that, allow notifications for this site in the browser’s settings, then try again.',
  notReady: 'Pop-ups aren’t ready yet. Try again in a minute.',
  turnedOn: 'Pop-ups are on for this computer.',
  turnedOff: 'Pop-ups are off for this computer.',
  bellAsk: 'Get these as pop-ups on this computer too.',
  bellButton: 'Turn on',
} as const;

const WHO = 'hfos.popups.user';
const CHECKED = 'hfos.popups.checked';
const DAY_MS = 24 * 60 * 60_000;

const read = (key: string): string | null => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string | null) => {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // A browser that keeps nothing still works: it just checks again next visit.
  }
};

export function popupsSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.isSecureContext &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

/** "Chrome on Mac", from the browser's own description of itself. */
export function computerName(ua: string = navigator.userAgent): string {
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /OPR\//.test(ua)
      ? 'Opera'
      : /Firefox\//.test(ua)
        ? 'Firefox'
        : /Chrome\//.test(ua)
          ? 'Chrome'
          : /Safari\//.test(ua)
            ? 'Safari'
            : 'Browser';
  const os = /Windows/.test(ua)
    ? 'Windows'
    : /CrOS/.test(ua)
      ? 'Chromebook'
      : /Android/.test(ua)
        ? 'Android'
        : /iPhone|iPad/.test(ua)
          ? 'iPhone'
          : /Mac OS X|Macintosh/.test(ua)
            ? 'Mac'
            : /Linux/.test(ua)
              ? 'Linux'
              : null;
  return os ? `${browser} on ${os}` : browser;
}

const bytesOf = (base64url: string): Uint8Array<ArrayBuffer> => {
  const padded = base64url.replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(padded + '='.repeat((4 - (padded.length % 4)) % 4));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
};

const sameKey = (a: ArrayBuffer | null | undefined, key: string): boolean => {
  if (!a) return false;
  const want = bytesOf(key);
  const got = new Uint8Array(a);
  return got.length === want.length && got.every((b, i) => b === want[i]);
};

async function existing(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.getRegistration('/');
  return reg ? reg.pushManager.getSubscription() : null;
}

/** Where pop-ups stand in this browser, for the person signed in. */
export async function popupState(userId: string): Promise<PopupState> {
  if (!popupsSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  if (Notification.permission !== 'granted') return 'off';
  const sub = await existing().catch(() => null);
  return sub && read(WHO) === userId ? 'on' : 'off';
}

async function publicKey(): Promise<string> {
  const { publicKey } = unwrap(await apiBrowser().POST('/v1/queries/web_push.key', { body: {} }));
  if (!publicKey) throw new Error(POPUP_WORDS.notReady);
  return publicKey;
}

/** Signs this browser up with its push service (again, if HandsFreeOS's key changed) and tells HandsFreeOS. */
async function signUp(userId: string, key: string): Promise<void> {
  const reg = await navigator.serviceWorker.register('/sw.js', {
    scope: '/',
    updateViaCache: 'none',
  });
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub.options.applicationServerKey, key)) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: bytesOf(key),
  });
  const json = sub.toJSON();
  unwrap(
    await apiBrowser().POST('/v1/commands/web_push.subscribe', {
      body: {
        endpoint: json.endpoint ?? sub.endpoint,
        keys: { p256dh: json.keys?.p256dh ?? '', auth: json.keys?.auth ?? '' },
        deviceName: computerName(),
      },
    }),
  );
  write(WHO, userId);
  write(CHECKED, String(Date.now()));
}

/** Turn pop-ups on: the browser asks first. Says how it ended. */
export async function turnOnPopups(userId: string): Promise<'on' | 'blocked' | 'off'> {
  if (!popupsSupported()) return 'off';
  const key = await publicKey();
  const answer =
    Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  if (answer === 'denied') return 'blocked';
  if (answer !== 'granted') return 'off';
  await signUp(userId, key);
  return 'on';
}

/** Turn pop-ups off here, or stop them because the person is signing out: HandsFreeOS first, then the browser. */
export async function turnOffPopups(reason: 'turned_off' | 'signed_out' = 'turned_off') {
  if (!popupsSupported()) return;
  const sub = await existing().catch(() => null);
  write(WHO, null);
  write(CHECKED, null);
  if (!sub) return;
  try {
    unwrap(
      await apiBrowser().POST('/v1/commands/web_push.unsubscribe', {
        body: { endpoint: sub.endpoint, reason },
      }),
    );
  } finally {
    await sub.unsubscribe().catch(() => undefined);
  }
}

/**
 * On each visit: keep this browser signed up for whoever turned pop-ups on here, at most once a day, and drop a
 * sign-up someone else left. Quiet: nothing here ever asks or shows anything.
 */
export async function keepComputerPopups(userId: string): Promise<void> {
  if (!popupsSupported() || Notification.permission !== 'granted') return;
  try {
    const sub = await existing();
    if (!sub) return;
    if (read(WHO) !== userId) {
      // Someone else's (they didn't sign out here): theirs stops, and this person starts with pop-ups off.
      await sub.unsubscribe();
      write(WHO, null);
      return;
    }
    if (Date.now() - Number(read(CHECKED) ?? 0) < DAY_MS) return;
    await signUp(userId, await publicKey());
  } catch {
    // Tried again on the next visit.
  }
}
