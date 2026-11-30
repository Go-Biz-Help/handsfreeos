import { CALL_RINGS_WORDS, callRingsOf, type CallRings } from '@hfos/core';
import { useQuery } from '@powersync/react-native';
import * as React from 'react';
import { View } from 'react-native';

import { phoneCalls } from '@/calls';
import { askForMic, usePhoneCalls } from '@/calls/hooks';
import { Mic, PhoneCall, Smartphone, Voicemail } from '@/components/icons';
import { useBusiness } from '@/components/shell/business-context';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { change } from '@/changes';
import { config } from '@/lib/config';
import { deviceStore } from '@/lib/device-store';
import { settingsOf } from '@/push/switches';

const W = CALL_RINGS_WORDS.app;

/** Shown once per person on this phone (whichever business it was in), as "Not now" or turning calls on. */
const seenKey = (userId: string) => `person.${userId}.calls.turnOnSeen`;
/** Test builds show it only when a flow asks (the flows' businesses have numbers, and it would cover them). */
export const TEST_SHOW_TURN_ON_KEY = 'test.calls.showTurnOn';

/**
 * Calls can ring this phone now (calls ring the app, 30 Nov 2026; design: "Phone app · after the update, once"): the
 * first time someone who works the inbox opens a business with a number on an app that can ring, and they haven't
 * picked the app yet, it offers to turn it on. Turning on asks for the microphone, then picks the app for this
 * business (call_rings.set) and signs this phone up. "Not now" leaves it, and Settings → Calls has it any time.
 */
export function TurnOnCalls() {
  const { business, userId, viewing } = useBusiness();
  const calls = usePhoneCalls();
  const [seen, setSeen] = React.useState(() => deviceStore.get<boolean>(seenKey(userId)) === true);
  const [busy, setBusy] = React.useState(false);
  const { data: profile } = useQuery<{ settings: string | null }>(
    'SELECT settings FROM my_profile WHERE id = ?',
    [userId],
  );
  const { data: numbers } = useQuery<{ e164: string }>(
    "SELECT e164 FROM phone_numbers WHERE workspace_id = ? AND status = 'active' LIMIT 1",
    [business.id],
  );
  const rings: CallRings | null = profile[0]
    ? callRingsOf(settingsOf(profile[0].settings), business.id)
    : null;
  const offered =
    calls.available &&
    !viewing &&
    !!business.permissions?.includes('inbox.use') &&
    !!numbers[0] &&
    rings !== null &&
    !rings.app &&
    (!config.e2e || deviceStore.get<boolean>(TEST_SHOW_TURN_ON_KEY) === true);
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => {
    if (offered && !seen) setOpen(true);
  }, [offered, seen]);

  const done = () => {
    deviceStore.set(seenKey(userId), true);
    setSeen(true);
    setOpen(false);
  };

  const turnOn = async () => {
    setBusy(true);
    try {
      await askForMic();
      await change('call_rings.set', { workspaceId: business.id, app: true });
      toast.show(CALL_RINGS_WORDS.saved.appOnHere);
      void phoneCalls.syncNow(business.id);
      done();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const points = [
    { icon: Mic, title: W.turnOn.micTitle, body: W.turnOn.micBody },
    { icon: Voicemail, title: W.turnOn.savedTitle, body: W.turnOn.savedBody },
    ...(rings?.cell
      ? [{ icon: Smartphone, title: W.turnOn.cellTitle, body: W.turnOn.cellBody }]
      : []),
  ];

  return (
    <Sheet open={open} onClose={done} testID="turn-on-calls">
      <View className="gap-5">
        <View className="gap-3">
          <View className="size-12 items-center justify-center rounded-[12px] bg-accent-soft">
            <Icon as={PhoneCall} className="size-6 text-accent-text" />
          </View>
          <Text variant="sheetTitle">{W.turnOn.title}</Text>
          <Text className="text-[14.5px] leading-[21px] text-text-2">
            {W.turnOn.body(business.name)}
          </Text>
        </View>
        <View className="gap-3.5">
          {points.map((p) => (
            <View key={p.title} className="flex-row items-start gap-3">
              <View className="size-8 items-center justify-center rounded-[8px] bg-card-2">
                <Icon as={p.icon} className="size-4 text-text-2" />
              </View>
              <View className="min-w-0 flex-1 gap-0.5">
                <Text className="text-[14.5px] font-semibold">{p.title}</Text>
                <Text className="text-[13.5px] leading-[19px] text-text-2">{p.body}</Text>
              </View>
            </View>
          ))}
        </View>
        <View className="gap-2">
          <Button loading={busy} onPress={() => void turnOn()} testID="turn-on-calls-go">
            {W.turnOn.go}
          </Button>
          <Button variant="ghost" disabled={busy} onPress={done} testID="turn-on-calls-later">
            {W.turnOn.later}
          </Button>
        </View>
      </View>
    </Sheet>
  );
}
