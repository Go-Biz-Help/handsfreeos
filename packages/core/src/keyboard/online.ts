/**
 * What the HandsFreeOS keyboard goes online with (docs/phone-keyboard.md, "Going online"), once the person turns
 * Search everything on in Settings → Phone keyboard (the owner's pick, 1 December 2026: the keyboard may go online,
 * only for its own search and Ask box).
 *
 * Two things, kept apart on purpose:
 *
 * - **Where to ask** (`KeyboardOnline`, key `keyboard-online`): the servers' addresses, the public key Supabase asks
 *   every caller for, and the headers that say which app build is asking. Nothing secret, so it sits with the
 *   templates and links (the App Group on iPhone, the app's preferences on Android).
 * - **The keyboard's own sign-in** (`KeyboardSession`, key `keyboard-session`): a session apart from the app's, so
 *   neither renews the other's away. It is a sign-in, so it goes in the phone's keychain (iPhone, shared with the
 *   keyboard through the App Group) or under a key in the phone's key store (Android), never in the copy. The
 *   keyboard renews it there; the app writes it when the switch goes on and takes it away when it goes off or the
 *   person signs out.
 *
 * Browser-safe and pure: the app gathers what goes in, the native keyboards read it.
 */
import { APP_CLIENT, APP_HEADERS } from '../mobile';

/** Bumped when the shape changes: a keyboard reads only the versions it knows. */
export const KEYBOARD_ONLINE_VERSION = 1;

/** Where the keyboard asks, under the shared store (modules/hfos-shared). Nothing secret. */
export const KEYBOARD_ONLINE_KEY = 'keyboard-online';
/** The keyboard's own sign-in, in the phone's keychain or key store (`HfosShared.writeSecret`). */
export const KEYBOARD_SESSION_KEY = 'keyboard-session';

export interface KeyboardOnline {
  readonly v: typeof KEYBOARD_ONLINE_VERSION;
  /** Whose sign-in the keyboard was given: the app takes it away when someone else signs in. */
  readonly userId: string;
  /** No trailing slashes. */
  readonly api: string;
  readonly worker: string;
  /** Supabase Auth, where the keyboard renews its sign-in. */
  readonly auth: string;
  /** Supabase's publishable key: public, and asked of every caller. */
  readonly authKey: string;
  /** The web app, put in front of a page's path for a "HandsFreeOS link". */
  readonly web: string;
  /** Sent with every request, as the app sends them: which client and which build. */
  readonly headers: Readonly<Record<string, string>>;
}

export interface KeyboardOnlineInput {
  readonly userId: string;
  readonly apiUrl: string;
  readonly workerUrl: string;
  readonly supabaseUrl: string;
  readonly supabasePublishableKey: string;
  readonly webUrl: string;
  readonly appVersion: string;
}

/** Without the slashes at its end. A loop, not a pattern: `/+$` re-reads a long run of slashes from every one of them. */
function bare(url: string): string {
  let end = url.length;
  while (end > 0 && url[end - 1] === '/') end--;
  return url.slice(0, end);
}

/** Where the keyboard asks, or null when this build doesn't know where its servers are. */
export function buildKeyboardOnline(input: KeyboardOnlineInput): KeyboardOnline | null {
  if (!input.userId || !input.apiUrl || !input.workerUrl || !input.supabaseUrl) return null;
  if (!input.supabasePublishableKey) return null;
  return {
    v: KEYBOARD_ONLINE_VERSION,
    userId: input.userId,
    api: bare(input.apiUrl),
    worker: bare(input.workerUrl),
    auth: bare(input.supabaseUrl),
    authKey: input.supabasePublishableKey,
    web: bare(input.webUrl),
    headers: {
      [APP_HEADERS.client]: APP_CLIENT,
      [APP_HEADERS.appVersion]: input.appVersion,
    },
  };
}

/** Reads what was written before, or null for anything else (an older shape, a broken value, nothing). */
export function readKeyboardOnline(json: string | null): KeyboardOnline | null {
  if (!json) return null;
  try {
    const value = JSON.parse(json) as Partial<KeyboardOnline> | null;
    if (!value || value.v !== KEYBOARD_ONLINE_VERSION) return null;
    if (typeof value.userId !== 'string' || typeof value.api !== 'string') return null;
    return value as KeyboardOnline;
  } catch {
    return null;
  }
}

/**
 * The keyboard's own sign-in, as it sits in the keychain. Times are this phone's clock alone, never the server's:
 * `gotAt` is when the access token was got and `expiresIn` how long it lasts, so a phone whose clock is wrong still
 * renews once an hour, not on every search.
 */
export interface KeyboardSession {
  readonly v: typeof KEYBOARD_ONLINE_VERSION;
  readonly userId: string;
  readonly access: string;
  readonly refresh: string;
  /** Seconds the access token lasts from `gotAt`. */
  readonly expiresIn: number;
  /** When it was got, by this phone's clock, in milliseconds. */
  readonly gotAt: number;
}

export function buildKeyboardSession(input: {
  readonly userId: string;
  readonly accessToken: string;
  readonly refreshToken: string;
  readonly expiresIn: number;
  readonly now: number;
}): KeyboardSession {
  return {
    v: KEYBOARD_ONLINE_VERSION,
    userId: input.userId,
    access: input.accessToken,
    refresh: input.refreshToken,
    expiresIn: input.expiresIn,
    gotAt: input.now,
  };
}

export function readKeyboardSession(json: string | null): KeyboardSession | null {
  if (!json) return null;
  try {
    const value = JSON.parse(json) as Partial<KeyboardSession> | null;
    if (!value || value.v !== KEYBOARD_ONLINE_VERSION) return null;
    if (typeof value.access !== 'string' || typeof value.refresh !== 'string') return null;
    if (typeof value.userId !== 'string') return null;
    return value as KeyboardSession;
  } catch {
    return null;
  }
}
