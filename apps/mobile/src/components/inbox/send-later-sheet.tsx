import {
  pickedSendTime,
  SEND_LATER_WORDS,
  sendLaterChoices,
  sendLaterStart,
  sendTimeLabels,
  stepSendTime,
} from '@hfos/core';
import type { LucideIcon } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, View } from 'react-native';

import { CalendarClock, ChevronLeft, ChevronRight, Clock } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';

/**
 * Send later on the phone, as the web's Send menu (a customer, 1 Dec 2026: "maybe a delay where you tell it what time
 * to send the email"): the next morning or afternoon where the business is, Monday morning, or a day and a time
 * stepped to. The email waits in the conversation with when it goes, and Cancel send puts its words back in the box.
 */
export function SendLaterSheet({
  open,
  onClose,
  timeZone,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  /** The business's: the times are on its clock. */
  timeZone: string;
  onPick: (at: Date) => void;
}) {
  const choices = React.useMemo(
    () => (open ? sendLaterChoices(timeZone) : []),
    [open, timeZone],
  );
  const [picking, setPicking] = React.useState(false);
  const [pick, setPick] = React.useState(() => sendLaterStart(timeZone));
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (open) {
      setPicking(false);
      setPick(sendLaterStart(timeZone));
      setError(null);
    }
  }, [open, timeZone]);
  const labels = sendTimeLabels(pick);
  const step = (by: { days?: number; minutes?: number }) => {
    setPick((p) => stepSendTime(p, by));
    setError(null);
  };
  const choose = (at: Date) => {
    onClose();
    onPick(at);
  };
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={picking ? SEND_LATER_WORDS.pick : SEND_LATER_WORDS.title}
      description={SEND_LATER_WORDS.zone(timeZone)}
      testID="send-later-sheet"
    >
      {picking ? (
        <View className="mt-3 gap-3">
          <Stepper
            label={SEND_LATER_WORDS.date}
            value={labels.day}
            back={SEND_LATER_WORDS.dayBefore}
            on={SEND_LATER_WORDS.dayAfter}
            onBack={() => step({ days: -1 })}
            onOn={() => step({ days: 1 })}
            testID="send-later-date"
          />
          <Stepper
            label={SEND_LATER_WORDS.time}
            value={labels.time}
            back={SEND_LATER_WORDS.earlier}
            on={SEND_LATER_WORDS.later}
            onBack={() => step({ minutes: -30 })}
            onOn={() => step({ minutes: 30 })}
            testID="send-later-time"
          />
          {error ? (
            <Text className="text-[13px] text-danger-text" testID="send-later-error">
              {error}
            </Text>
          ) : null}
          <Button
            onPress={() => {
              const out = pickedSendTime(pick.date, pick.time, timeZone);
              if (!out.ok) return setError(out.error);
              choose(out.at);
            }}
            testID="send-later-schedule"
          >
            {SEND_LATER_WORDS.schedule}
          </Button>
        </View>
      ) : (
        <View className="mt-2 gap-0.5">
          {choices.map((c) => (
            <Row
              key={c.key}
              icon={Clock}
              label={c.label}
              when={c.when}
              onPress={() => choose(c.at)}
              testID={`send-later-${c.key}`}
            />
          ))}
          <Row
            icon={CalendarClock}
            label={SEND_LATER_WORDS.pick}
            onPress={() => setPicking(true)}
            testID="send-later-pick"
          />
        </View>
      )}
    </Sheet>
  );
}

function Row({
  icon,
  label,
  when,
  onPress,
  testID,
}: {
  icon: LucideIcon;
  label: string;
  when?: string;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      role="button"
      onPress={onPress}
      className="min-h-12 flex-row items-center gap-3 rounded-menu px-2 active:bg-card-2"
      testID={testID}
    >
      <Icon as={icon} className="size-5 text-text-2" />
      <Text className="min-w-0 flex-1 text-[15px]">{label}</Text>
      {when ? <Text className="text-[13px] text-text-3">{when}</Text> : null}
    </Pressable>
  );
}

function Stepper({
  label,
  value,
  back,
  on,
  onBack,
  onOn,
  testID,
}: {
  label: string;
  value: string;
  back: string;
  on: string;
  onBack: () => void;
  onOn: () => void;
  testID: string;
}) {
  return (
    <View className="gap-1.5">
      <Text className="text-[13px] font-medium text-text-2">{label}</Text>
      <View className="h-12 flex-row items-center rounded-menu border border-border-strong bg-card">
        <Pressable
          role="button"
          accessibilityLabel={back}
          onPress={onBack}
          className="size-12 items-center justify-center active:bg-card-2"
          testID={`${testID}-back`}
        >
          <Icon as={ChevronLeft} className="size-5 text-text-2" />
        </Pressable>
        <Text className="min-w-0 flex-1 text-center text-base font-medium" testID={testID}>
          {value}
        </Text>
        <Pressable
          role="button"
          accessibilityLabel={on}
          onPress={onOn}
          className="size-12 items-center justify-center active:bg-card-2"
          testID={`${testID}-on`}
        >
          <Icon as={ChevronRight} className="size-5 text-text-2" />
        </Pressable>
      </View>
    </View>
  );
}
