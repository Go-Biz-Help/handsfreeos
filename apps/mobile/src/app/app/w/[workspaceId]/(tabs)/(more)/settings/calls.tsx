import { CALL_RINGS_WORDS as W, callRingsOf, formatPhone, type CallRings } from '@hfos/core';
import { useQuery } from '@powersync/react-native';
import { router } from 'expo-router';
import type { LucideIcon } from 'lucide-react-native';
import * as React from 'react';
import { Platform, Pressable, View } from 'react-native';

import { phoneCalls } from '@/calls';
import { askForMic, useMicPermission, usePhoneCalls } from '@/calls/hooks';
import { phoneStatus, type PhoneStatus } from '@/calls/status';
import { Laptop, PhoneCall, PhoneOff, Smartphone } from '@/components/icons';
import { businessHref, useBusiness } from '@/components/shell/business-context';
import { Screen } from '@/components/shell/screen';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { Switch } from '@/components/ui/switch';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { change } from '@/changes';
import { useMyCell } from '@/inbox/cell';
import { usePushRegistration } from '@/push/hooks';
import { settingsOf } from '@/push/switches';

/**
 * Where calls ring for you (30 Nov 2026, the owner: "it should be able to ring cells and the app. the user chooses
 * which they want."): whether a customer's call to this business rings this phone (the app, like a normal call, from
 * 1.0.1), HandsFreeOS on a computer, your own confirmed cell, or any mix. Just yours, as the web's Settings → Account
 * has it; it saves the moment it's flipped (call_rings.set), so it needs signal, and a change made on the web shows
 * here as your profile syncs. This phone asks for the microphone when it's turned on, and says whether it's ready to
 * ring. Your cell is the one under My cell phone, where it's added and confirmed with one call.
 */
export default function CallSettings() {
  const { business, userId } = useBusiness();
  const { cell } = useMyCell();
  const { data: profile } = useQuery<{ settings: string | null }>(
    'SELECT settings FROM my_profile WHERE id = ?',
    [userId],
  );
  const { data: numbers } = useQuery<{ e164: string }>(
    "SELECT e164 FROM phone_numbers WHERE workspace_id = ? AND status = 'active' LIMIT 1",
    [business.id],
  );
  const settings = profile[0]?.settings ?? null;
  const calls = usePhoneCalls();
  const mic = useMicPermission();
  const push = usePushRegistration();
  const synced = React.useMemo(
    () => callRingsOf(settingsOf(settings), business.id),
    [settings, business.id],
  );
  // What was just switched, shown until the profile syncs back with it.
  const [shown, setShown] = React.useState<CallRings | null>(null);
  const [busy, setBusy] = React.useState<keyof CallRings | null>(null);
  React.useEffect(() => {
    if (
      shown &&
      shown.computer === synced.computer &&
      shown.app === synced.app &&
      shown.cell === synced.cell
    )
      setShown(null);
  }, [shown, synced]);
  const rings = shown ?? synced;
  const confirmed = cell?.verifiedAt ? cell : null;
  const myCell = businessHref(business.id, 'settings/my-cell');

  const flip = async (part: keyof CallRings, on: boolean) => {
    setShown({ ...rings, [part]: on });
    setBusy(part);
    try {
      // Calls here need the microphone: asked as it's turned on (said no, it still rings, and the row says so).
      if (part === 'app' && on) await askForMic();
      const out = await change('call_rings.set', { workspaceId: business.id, [part]: on });
      setShown(out.output.rings);
      toast.show(
        part === 'computer'
          ? on
            ? W.saved.computerOn
            : W.saved.computerOff
          : part === 'app'
            ? on
              ? W.saved.appOnHere
              : W.saved.appOff
            : on && confirmed
              ? W.saved.cellOn(confirmed.e164)
              : W.saved.cellOff,
      );
      if (part === 'app') void phoneCalls.syncNow(business.id);
    } catch (error) {
      setShown(null);
      toast.error(error instanceof Error ? error.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen
      title={W.title}
      leading="back"
      back={businessHref(business.id, 'settings')}
      testID="call-settings"
      contentClassName="gap-3"
    >
      <View className="gap-1.5 px-1">
        <Badge variant="accent">{W.justYou}</Badge>
        <Text className="text-[13.5px] leading-[19px] text-text-2">{W.intro(business.name)}</Text>
      </View>

      <Card>
        {calls.available ? (
          <Row
            icon={PhoneCall}
            title={W.app.titleHere}
            hint={W.app.hintHere}
            status={
              rings.app
                ? phoneStatus(calls.businesses[business.id], {
                    mic,
                    notifications: Platform.OS === 'android' ? push.permission : 'granted',
                  })
                : null
            }
            control={
              <Switch
                label={W.app.switchLabelHere}
                checked={rings.app}
                disabled={busy !== null}
                onCheckedChange={(on) => void flip('app', on)}
                testID="call-rings-app"
              />
            }
          />
        ) : null}
        <Row
          icon={Laptop}
          title={W.computer.title}
          hint={W.computer.phoneHint}
          control={
            <Switch
              label={W.computer.switchLabel}
              checked={rings.computer}
              disabled={busy !== null}
              onCheckedChange={(on) => void flip('computer', on)}
              testID="call-rings-computer"
            />
          }
        />
        <Row
          icon={Smartphone}
          title={W.cell.title}
          number={cell ? formatPhone(cell.e164) : null}
          hint={confirmed ? W.cell.hint : cell ? W.cell.confirmHint(cell.e164) : W.cell.addHint}
          link={{
            label: confirmed ? W.cell.change : cell ? W.cell.confirm : W.cell.add,
            onPress: () => router.push(myCell),
          }}
          control={
            <Switch
              label={W.cell.switchLabel}
              checked={rings.cell}
              disabled={busy !== null || (!confirmed && !rings.cell)}
              onCheckedChange={(on) => void flip('cell', on)}
              testID="call-rings-cell"
            />
          }
          last
        />
      </Card>

      {!rings.computer && !rings.app && !rings.cell ? (
        <View
          className="flex-row items-start gap-2.5 rounded-card bg-warning-soft px-3.5 py-3"
          testID="call-rings-nothing"
        >
          <Icon as={PhoneOff} className="mt-0.5 size-4 text-warning-text" />
          <Text className="min-w-0 flex-1 text-[13.5px] leading-[19px] text-warning-text">
            {W.nothing}
          </Text>
        </View>
      ) : null}
      <Text className="px-1 text-[13px] leading-[18px] text-text-2">{W.footer}</Text>

      {numbers[0] ? (
        <View
          className="gap-1 rounded-card border border-border bg-card px-4 py-3.5"
          testID="call-rings-try"
        >
          <Text className="text-[15px] font-semibold">{W.app.tryIt.title}</Text>
          <Text className="text-[13px] leading-[18px] text-text-2">{W.app.tryIt.body}</Text>
          <Text className="font-mono text-[14px]">{formatPhone(numbers[0].e164)}</Text>
        </View>
      ) : null}
    </Screen>
  );
}

function Row({
  icon,
  title,
  number = null,
  hint,
  status = null,
  link,
  control,
  last = false,
}: {
  icon: LucideIcon;
  title: string;
  number?: string | null;
  hint: string;
  status?: PhoneStatus | null;
  link?: { readonly label: string; readonly onPress: () => void };
  control: React.ReactNode;
  last?: boolean;
}) {
  return (
    <View
      className={
        last
          ? 'flex-row items-start gap-3 px-4 py-3.5'
          : 'flex-row items-start gap-3 border-b border-border px-4 py-3.5'
      }
    >
      <View className="size-9 items-center justify-center rounded-[9px] bg-accent-soft">
        <Icon as={icon} className="size-[18px] text-accent-text" />
      </View>
      <View className="min-w-0 flex-1 gap-0.5">
        <Text className="text-[15px] font-semibold">
          {title}
          {number ? (
            <Text className="font-mono text-[13.5px] text-text-2">{`  ${number}`}</Text>
          ) : null}
        </Text>
        <Text className="text-[13px] leading-[18px] text-text-2">{hint}</Text>
        {status ? (
          <View className="mt-1 flex-row items-start gap-1.5" testID="call-rings-app-status">
            <View
              className={
                status.tone === 'ready'
                  ? 'mt-[5px] size-2 rounded-full bg-success'
                  : status.tone === 'problem'
                    ? 'mt-[5px] size-2 rounded-full bg-warning'
                    : 'mt-[5px] size-2 rounded-full bg-border-strong'
              }
            />
            <Text
              className={
                status.tone === 'ready'
                  ? 'min-w-0 flex-1 text-[13px] font-medium text-success-text'
                  : status.tone === 'problem'
                    ? 'min-w-0 flex-1 text-[13px] leading-[18px] text-warning-text'
                    : 'min-w-0 flex-1 text-[13px] leading-[18px] text-text-2'
              }
            >
              {status.text}
            </Text>
          </View>
        ) : null}
        {link ? (
          <Pressable
            onPress={link.onPress}
            accessibilityRole="link"
            hitSlop={8}
            className="mt-1.5 self-start"
            testID="call-rings-cell-link"
          >
            <Text className="text-[13.5px] font-medium text-accent-text">{link.label}</Text>
          </Pressable>
        ) : null}
      </View>
      <View className="pt-1">{control}</View>
    </View>
  );
}
