import { CALL_RINGS_WORDS as W } from '@hfos/core';

import type { PhoneCallState } from './registration';

/** What this phone's row says under its switch: Ready, or what's in the way. */
export interface PhoneStatus {
  readonly tone: 'ready' | 'waiting' | 'problem';
  readonly text: string;
}

export function phoneStatus(
  state: PhoneCallState | undefined,
  phone: { readonly mic: string | null; readonly notifications: string | null },
): PhoneStatus | null {
  if (phone.mic === 'denied') return { tone: 'problem', text: W.app.noMic };
  if (phone.notifications === 'denied') return { tone: 'problem', text: W.app.noNotifications };
  switch (state?.status) {
    case 'ready':
      return { tone: 'ready', text: W.app.ready };
    case 'not-set-up':
    case 'failed':
      return { tone: 'problem', text: state.message ?? W.app.notReady };
    case 'waiting-for-signal':
      return { tone: 'waiting', text: W.app.notReady };
    case 'signing-up':
    case undefined:
      return { tone: 'waiting', text: W.app.signingUp };
    default:
      return null;
  }
}
