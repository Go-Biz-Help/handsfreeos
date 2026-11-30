import { appCallIdentity } from '@hfos/core';
import type { AudioDevice, Call, CallInvite } from '@twilio/voice-react-native-sdk';
import { AppState, Platform } from 'react-native';

import { session } from '@/lib/auth';
import { cachedMe } from '@/lib/businesses';
import { deviceStore } from '@/lib/device-store';
import { networkSnapshot, subscribeNetwork } from '@/lib/network';
import { workerPost } from '@/lib/worker';

import { ActiveCalls, type CallAudio, type KitCall } from './active-call';
import { callingKit, hasCallingKit, log, type Kit } from './kit';
import { PhoneCalls, type AppVoiceToken } from './registration';

export { callingKit, hasCallingKit };

/**
 * Customers' calls on this phone (calls ring the app, 30 Nov 2026), wired to the calling kit (Twilio Voice's React
 * Native SDK, from app 1.0.1): signing this phone up (./registration.ts), and following the call it's on
 * (./active-call.ts) for the call screen. `index.ts` readies the kit before anything else loads, so a call that
 * wakes the app (an iPhone's PushKit) is shown at once; `startApp` starts the rest.
 */

async function audioDevices(): Promise<{
  readonly speaker: AudioDevice | undefined;
  readonly earpiece: AudioDevice | undefined;
  readonly selected: AudioDevice | undefined;
}> {
  const kit = await callingKit();
  if (!kit) return { speaker: undefined, earpiece: undefined, selected: undefined };
  const { audioDevices: all, selectedDevice } = await kit.voice.getAudioDevices();
  const { Type } = kit.sdk.AudioDevice;
  return {
    speaker: all.find((d) => d.type === Type.Speaker),
    earpiece: all.find((d) => d.type === Type.Earpiece),
    selected: selectedDevice,
  };
}

const audio: CallAudio = {
  speakerOn: async () => {
    const { speaker, selected } = await audioDevices();
    return !!speaker && selected?.uuid === speaker.uuid;
  },
  setSpeaker: async (on) => {
    const { speaker, earpiece } = await audioDevices();
    const device = on ? speaker : earpiece;
    if (device) await device.select();
  },
};

/** The customer call this phone is on, for the call screen. */
export const activeCalls = new ActiveCalls(audio, log);

/** This phone's sign-up for each business's calls, for Settings → Calls. */
export const phoneCalls = new PhoneCalls({
  voice: hasCallingKit()
    ? {
        register: async (token) => {
          const kit = await callingKit();
          if (!kit) throw new Error('The calling kit didn’t start.');
          await kit.voice.register(token);
        },
        unregister: async (token) => {
          const kit = await callingKit();
          if (kit) await kit.voice.unregister(token);
        },
      }
    : null,
  voiceToken: (workspaceId) =>
    workerPost<AppVoiceToken>('/v1/telephony/voice-token', {
      workspaceId,
      // Every build of the app (the development one too) is signed for the App Store's push service.
      app: { platform: Platform.OS === 'ios' ? 'ios' : 'android', sandbox: false },
    }),
  businesses: (userId) =>
    (cachedMe(userId)?.businesses ?? [])
      .filter((b) => b.permissions?.includes('inbox.use'))
      .map((b) => b.id),
  session,
  network: { online: () => networkSnapshot().online, subscribe: subscribeNetwork },
  appActive: {
    isActive: () => AppState.currentState === 'active',
    subscribe: (listener) => {
      const sub = AppState.addEventListener('change', (state) => {
        if (state === 'active') listener();
      });
      return () => sub.remove();
    },
  },
  store: deviceStore,
  log,
});

/** Whether a call is for whoever is signed in here: a phone still signed up under someone else declines theirs. */
export function isForMe(to: string | undefined): boolean {
  const state = session.getState();
  if (state.status !== 'signedIn') return false;
  return (to ?? '').replace(/^client:/, '') === appCallIdentity(state.person.userId);
}

function followInvite(sdk: Kit, invite: CallInvite) {
  if (!isForMe(invite.getTo())) {
    void invite.reject().catch((error: unknown) => log('Declining a call for someone else', error));
    return;
  }
  const params = invite.getCustomParameters();
  invite.on(sdk.CallInvite.Event.Accepted, (call: Call) =>
    activeCalls.follow(call as unknown as KitCall, params),
  );
}

let started = false;

/**
 * Once the app has started: follows calls that come in while it's open, picks up one already under way (answered on
 * the phone's own call screen before the app opened), and keeps this phone's sign-up in line with the person's picks.
 */
export function startPhoneCalls(): void {
  if (started || !hasCallingKit()) return;
  started = true;
  phoneCalls.start();
  void (async () => {
    const kit = await callingKit();
    if (!kit) return;
    // The kit's own type names its listener where it means the invite.
    kit.voice.on(kit.sdk.Voice.Event.CallInvite, (invite: unknown) =>
      followInvite(kit.sdk, invite as CallInvite),
    );
    kit.voice.on(kit.sdk.Voice.Event.Error, (error) => log('The calling kit', error));
    for (const invite of (await kit.voice.getCallInvites()).values()) followInvite(kit.sdk, invite);
    for (const call of (await kit.voice.getCalls()).values())
      if (call.getState() !== kit.sdk.Call.State.Disconnected)
        activeCalls.follow(call as unknown as KitCall);
  })().catch((error: unknown) => log('Starting calls on this phone', error));
}

/** Signing out: this phone comes off every business's calls while HandsFreeOS still knows who they are. */
export function phoneCallsBeforeSignOut(): Promise<void> {
  return phoneCalls.beforeSignOut();
}
