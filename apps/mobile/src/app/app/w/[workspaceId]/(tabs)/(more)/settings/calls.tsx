import { CALL_RINGS_WORDS as W, callRingsOf, formatPhone, type CallRings } from '@hfos/core';
import { useQuery } from '@powersync/react-native';
import { router } from 'expo-router';
import type { LucideIcon } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, View } from 'react-native';

import { Laptop, PhoneOff, Smartphone } from '@/components/icons';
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
import { settingsOf } from '@/push/switches';

/**
 * Where calls ring for you (30 Nov 2026, the owner: "it should be able to ring cells and the app. the user chooses
 * which they want."): whether a customer's call to this business rings HandsFreeOS on a computer for you, your own
 * confirmed cell, or both. Just yours, as the web's Settings → Account has it; it saves the moment it's flipped
 * (call_rings.set), so it needs signal, and a change made on the web shows here as your profile syncs. Your cell is
 * the one under My cell phone, where it's added and confirmed with one call.
 */
export default function CallSettings() {
  const { business, userId } = useBusiness();
  const { cell } = useMyCell();
  const { data: profile } = useQuery<{ settings: string | null }>(
    'SELECT settings FROM my_profile WHERE id = ?',
    [userId],
  );
  const settings = profile[0]?.settings ?? null;
  const synced = React.useMemo(
    () => callRingsOf(settingsOf(settings), business.id),
    [settings, business.id],
  );
  // What was just switched, shown until the profile syncs back with it.
  const [shown, setShown] = React.useState<CallRings | null>(null);
  const [busy, setBusy] = React.useState<keyof CallRings | null>(null);
  React.useEffect(() => {
    if (shown && shown.computer === synced.computer && shown.cell === synced.cell) setShown(null);
  }, [shown, synced]);
  const rings = shown ?? synced;
  const confirmed = cell?.verifiedAt ? cell : null;
  const myCell = businessHref(business.id, 'settings/my-cell');

  const flip = async (part: keyof CallRings, on: boolean) => {
    setShown({ ...rings, [part]: on });
    setBusy(part);
    try {
      const out = await change('call_rings.set', { workspaceId: business.id, [part]: on });
      setShown(out.output.rings);
      toast.show(
        part === 'computer'
          ? on
            ? W.saved.computerOn
            : W.saved.computerOff
          : on && confirmed
            ? W.saved.cellOn(confirmed.e164)
            : W.saved.cellOff,
      );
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

      {!rings.computer && !rings.cell ? (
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
    </Screen>
  );
}

function Row({
  icon,
  title,
  number = null,
  hint,
  link,
  control,
  last = false,
}: {
  icon: LucideIcon;
  title: string;
  number?: string | null;
  hint: string;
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
