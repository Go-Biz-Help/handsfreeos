import {
  buildKeyboardOnline,
  buildKeyboardSession,
  KEYBOARD_ONLINE_KEY,
  readKeyboardOnline,
  readKeyboardSession,
  type KeyboardOnline,
} from '@hfos/core';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { appVersion } from '@/lib/app-version';
import { session } from '@/lib/auth';
import { config } from '@/lib/config';
import { appFetch } from '@/lib/network';
import { workerPost } from '@/lib/worker';

import HfosShared from '../../modules/hfos-shared';

import { canKeepKeyboardSecret, readKeyboardSecret, writeKeyboardSecret } from './secret';

/**
 * Search everything on the keyboard (docs/phone-keyboard.md, "Going online"). Off until the person turns it on in
 * Settings → Phone keyboard, on this phone. Turning it on gives the keyboard a sign-in of its own: the worker hands
 * the app a one-time sign-in for the person (`POST /v1/keyboard/sign-in`), the app redeems it with Supabase Auth, and
 * keeps the session where only the keyboard reads it (`secret.ts`), with where to ask beside the templates and links.
 * Turning it off, signing out, or another person signing in takes both away and ends that session.
 *
 * The keyboard renews its sign-in itself. When Supabase refuses one (Sign out everywhere, or months unused) the
 * keyboard removes it and says to open the app; the app then connects it again without being asked
 * (`keepKeyboardConnected`), as long as the switch is still on.
 */

/** Told when Search everything goes on or off, so the Phone keyboard screen reads it again (`store.ts` listens). */
let changed: () => void = () => undefined;
export function onKeyboardOnlineChange(listener: () => void): void {
  changed = listener;
}
const publishKeyboardChange = () => changed();

/** A client that keeps nothing: the keyboard's session never mixes with the app's own. */
function throwaway(): SupabaseClient {
  return createClient(config.supabaseUrl, config.supabasePublishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: appFetch },
  });
}

export type KeyboardOnlineState =
  /** The switch is off. */
  | 'off'
  /** On, and the keyboard holds a sign-in. */
  | 'on'
  /** On, but the keyboard's sign-in ended: the app connects it again when it can. */
  | 'lost';

function stored(): KeyboardOnline | null {
  try {
    return readKeyboardOnline(HfosShared.read(KEYBOARD_ONLINE_KEY));
  } catch {
    return null;
  }
}

export function keyboardOnlineState(): KeyboardOnlineState {
  if (!stored()) return 'off';
  return readKeyboardSession(readKeyboardSecret()) ? 'on' : 'lost';
}

/** Whether this build can connect the keyboard: it knows where its servers are, and can keep a sign-in for it. */
export function canConnectKeyboard(): boolean {
  return canKeepKeyboardSecret() && Boolean(config.workerUrl && config.supabaseUrl);
}

export class KeyboardConnectError extends Error {}

let connecting: Promise<void> | null = null;

/**
 * Gives the keyboard its own sign-in, for the person signed in to the app now. Throws when it couldn't: the worker's
 * own words (an ApiError), no signal (a TypeError), or a `KeyboardConnectError` when this phone couldn't keep it.
 */
export function connectKeyboard(): Promise<void> {
  connecting ??= connect().finally(() => {
    connecting = null;
  });
  return connecting;
}

async function connect(): Promise<void> {
  const state = session.getState();
  if (state.status !== 'signedIn' || !canConnectKeyboard()) throw new KeyboardConnectError();
  const online = buildKeyboardOnline({
    userId: state.person.userId,
    apiUrl: config.apiUrl,
    workerUrl: config.workerUrl,
    supabaseUrl: config.supabaseUrl,
    supabasePublishableKey: config.supabasePublishableKey,
    webUrl: config.webUrl,
    appVersion: appVersion(),
  });
  if (!online) throw new KeyboardConnectError();
  const { tokenHash } = await workerPost<{ tokenHash: string }>('/v1/keyboard/sign-in', {});
  const client = throwaway();
  const redeemed = await client.auth.verifyOtp({ token_hash: tokenHash, type: 'email' });
  const made = redeemed.data.session;
  if (redeemed.error || !made) throw new KeyboardConnectError();
  // Whoever is signed in now, and nobody else: the app may have changed hands while this was on its way.
  const now = session.getState();
  const same =
    now.status === 'signedIn' &&
    now.person.userId === state.person.userId &&
    made.user.id === state.person.userId;
  const kept =
    same &&
    writeKeyboardSecret(
      JSON.stringify(
        buildKeyboardSession({
          userId: made.user.id,
          accessToken: made.access_token,
          refreshToken: made.refresh_token,
          expiresIn: made.expires_in,
          now: Date.now(),
        }),
      ),
    );
  if (!kept || !HfosShared.write(KEYBOARD_ONLINE_KEY, JSON.stringify(online))) {
    writeKeyboardSecret(null);
    // A session nobody holds is still a session: end it.
    await client.auth.signOut({ scope: 'local' }).catch(() => undefined);
    publishKeyboardChange();
    throw new KeyboardConnectError();
  }
  publishKeyboardChange();
}

/**
 * Takes the keyboard's sign-in away, here at once and at Supabase when there's signal: the switch going off, the
 * person signing out, or someone else signing in. The app's own sign-in is another session, and stays.
 */
export function disconnectKeyboard(): void {
  const had = readKeyboardSession(readKeyboardSecret());
  writeKeyboardSecret(null);
  try {
    HfosShared.write(KEYBOARD_ONLINE_KEY, null);
  } catch {
    // No App Group (a build without the keyboard): there was nothing to take away.
  }
  publishKeyboardChange();
  if (!had) return;
  void (async () => {
    try {
      const client = throwaway();
      // Renews it first when it has run out, so there is a session to end.
      const set = await client.auth.setSession({
        access_token: had.access,
        refresh_token: had.refresh,
      });
      if (!set.error) await client.auth.signOut({ scope: 'local' });
    } catch {
      // No signal: nothing on this phone holds it anymore, and it ends with the person's other sessions.
    }
  })();
}

/** How long to leave it after a try that didn't connect, so a phone with no signal doesn't ask on every screen. */
const RETRY_MS = 10 * 60_000;
let triedAt = 0;

/**
 * While the switch is on: gives the keyboard a new sign-in when its own ended, takes it away when it belongs to
 * someone who is no longer signed in here, and keeps where to ask current (a new build's version). Called as a
 * business opens and when the app comes back to the front. Never throws.
 */
export async function keepKeyboardConnected(): Promise<void> {
  const online = stored();
  if (!online) return;
  const state = session.getState();
  if (state.status !== 'signedIn') return;
  if (online.userId !== state.person.userId) {
    disconnectKeyboard();
    return;
  }
  const lost = !readKeyboardSession(readKeyboardSecret());
  if (lost) {
    if (Date.now() - triedAt < RETRY_MS) return;
    triedAt = Date.now();
    await connectKeyboard().catch(() => undefined);
    return;
  }
  const current = buildKeyboardOnline({
    userId: state.person.userId,
    apiUrl: config.apiUrl,
    workerUrl: config.workerUrl,
    supabaseUrl: config.supabaseUrl,
    supabasePublishableKey: config.supabasePublishableKey,
    webUrl: config.webUrl,
    appVersion: appVersion(),
  });
  if (current && JSON.stringify(current) !== JSON.stringify(online)) {
    try {
      HfosShared.write(KEYBOARD_ONLINE_KEY, JSON.stringify(current));
    } catch {
      // The next time, then.
    }
  }
}

/** Tests only: forget the last try. */
export function resetKeyboardConnectTries(): void {
  triedAt = 0;
}
