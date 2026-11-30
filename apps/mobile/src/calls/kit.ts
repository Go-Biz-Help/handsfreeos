import type * as TwilioVoice from '@twilio/voice-react-native-sdk';
import type { Voice } from '@twilio/voice-react-native-sdk';
import { NativeModules, Platform } from 'react-native';

import { copyLogger } from '@/sync/logger';

/**
 * The calling kit (Twilio Voice's React Native SDK, from app 1.0.1) on its own, with nothing else of the app's, so
 * `index.ts` can ready it before anything else loads (./early.ts).
 */

export type Kit = typeof TwilioVoice;

export const log = (message: string, error?: unknown) =>
  copyLogger.log({ level: 40, message, error } as Parameters<typeof copyLogger.log>[0]);

/** Whether this build has the calling kit's native half (1.0.1 and later; never in tests). */
export const hasCallingKit = (): boolean => !!NativeModules['TwilioVoiceReactNative'];

let loading: Promise<{ readonly sdk: Kit; readonly voice: Voice } | null> | null = null;

/**
 * The calling kit, loaded and readied once: an iPhone's PushKit (so a call reaches the phone with the app closed),
 * and the name the phone's call screen shows (the caller, as the worker sends it).
 */
export function callingKit(): Promise<{ readonly sdk: Kit; readonly voice: Voice } | null> {
  loading ??= (async () => {
    if (!hasCallingKit()) return null;
    try {
      const sdk = await import('@twilio/voice-react-native-sdk');
      const voice = new sdk.Voice();
      if (Platform.OS === 'ios') await voice.initializePushRegistry();
      await voice.setIncomingCallContactHandleTemplate('${displayName}');
      return { sdk, voice };
    } catch (error) {
      log('Readying the calling kit', error);
      return null;
    }
  })();
  return loading;
}
