import { getRecordingPermissionsAsync, requestRecordingPermissionsAsync } from 'expo-audio';
import * as React from 'react';
import { AppState } from 'react-native';

import { phoneCalls } from './index';
import type { PhoneCallsSnapshot } from './registration';

/** This phone's sign-up for each business's calls. */
export function usePhoneCalls(): PhoneCallsSnapshot {
  return React.useSyncExternalStore(
    phoneCalls.subscribe,
    phoneCalls.getSnapshot,
    phoneCalls.getSnapshot,
  );
}

export type MicPermission = 'granted' | 'denied' | 'undetermined';

/** Whether HandsFreeOS may use the microphone, read again whenever the app comes back to the front. */
export function useMicPermission(): MicPermission | null {
  const [permission, setPermission] = React.useState<MicPermission | null>(null);
  React.useEffect(() => {
    let alive = true;
    const read = () =>
      void getRecordingPermissionsAsync()
        .then((p) => {
          if (alive) setPermission(p.status as MicPermission);
        })
        .catch(() => undefined);
    read();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') read();
    });
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
  return permission;
}

/** Asks for the microphone (once the phone has asked, it answers with what was said). */
export async function askForMic(): Promise<MicPermission> {
  const p = await requestRecordingPermissionsAsync().catch(() => null);
  return (p?.status as MicPermission | undefined) ?? 'undetermined';
}
