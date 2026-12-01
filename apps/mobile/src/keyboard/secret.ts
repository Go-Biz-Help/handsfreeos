import { KEYBOARD_SESSION_KEY } from '@hfos/core';
import { Platform } from 'react-native';

import HfosKeyboard from '../../modules/hfos-keyboard';
import HfosShared from '../../modules/hfos-shared';

/**
 * Where the keyboard's own sign-in is kept on this phone (docs/phone-keyboard.md, "Going online"): the iPhone's
 * keychain, shared with the keyboard through the App Group (modules/hfos-shared), or sealed under a key in Android's
 * key store by the module that holds its keyboard (modules/hfos-keyboard). Never the copy of templates and links,
 * and never the app's own secure storage, which the keyboard can't read.
 */
const store = () => (Platform.OS === 'ios' ? HfosShared : HfosKeyboard);

/** Whether this build can keep a sign-in for the keyboard at all (an older native build can't). */
export function canKeepKeyboardSecret(): boolean {
  const s = store();
  return typeof s?.writeSecret === 'function' && typeof s.readSecret === 'function';
}

/** Saves the keyboard's sign-in, or removes it with null. False when this phone couldn't. */
export function writeKeyboardSecret(json: string | null): boolean {
  try {
    return store()?.writeSecret?.(KEYBOARD_SESSION_KEY, json) ?? false;
  } catch {
    return false;
  }
}

export function readKeyboardSecret(): string | null {
  try {
    return store()?.readSecret?.(KEYBOARD_SESSION_KEY) ?? null;
  } catch {
    return null;
  }
}
