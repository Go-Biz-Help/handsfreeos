import { callingKit } from './kit';

/**
 * Readies the calling kit as the app starts, before the screens load (`index.ts`): an iPhone woken by a customer's
 * call (PushKit) has to hand it to the phone's call screen at once, and the kit can only do that once it's started.
 */
void callingKit();
