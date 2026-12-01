import { COPY_WORDS } from '@hfos/core';
import * as Clipboard from 'expo-clipboard';

import { toast } from '@/components/ui/toast';

import { buzz } from './haptics';

/** Copies a phone number, email or address and says so (1 Dec 2026, app 1.0.3): a long press on it does this. */
export async function copyText(value: string, done: string): Promise<void> {
  try {
    await Clipboard.setStringAsync(value);
    buzz('select');
    toast.show(done);
  } catch {
    toast.error(COPY_WORDS.failed);
  }
}
