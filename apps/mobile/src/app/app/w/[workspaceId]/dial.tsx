import { router } from 'expo-router';
import * as React from 'react';

import { DialPad } from '@/components/calls/dial-pad';

/** A keypad that can't draw shows why, and the other screens still work. */
export { ScreenError as ErrorBoundary } from '@/components/shell/screen-error';

/** The keypad, over the business's screens; it closes once the call starts and the call screen takes over. */
export default function DialScreen() {
  return <DialPad onPlaced={() => (router.canGoBack() ? router.back() : undefined)} />;
}
