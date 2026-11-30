import { CALL_RINGS_WORDS, firstNameOf, formatPhone } from '@hfos/core';
import { router } from 'expo-router';
import * as React from 'react';
import { Modal, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { activeCalls } from '@/calls';
import type { ActiveCallView } from '@/calls/active-call';
import { Grip, Mic, MicOff, PhoneOff, Volume2 } from '@/components/icons';
import { businessHref } from '@/components/shell/business-context';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { cn, initials } from '@/lib/utils';

const W = CALL_RINGS_WORDS.app.call;

/** A phone's keypad: each key and its letters (the call screen's Keypad, and the keypad screen). */
export const KEYPAD_KEYS: readonly (readonly [string, string])[] = [
  ['1', ''],
  ['2', 'ABC'],
  ['3', 'DEF'],
  ['4', 'GHI'],
  ['5', 'JKL'],
  ['6', 'MNO'],
  ['7', 'PQRS'],
  ['8', 'TUV'],
  ['9', 'WXYZ'],
  ['*', ''],
  ['0', '+'],
  ['#', ''],
];

/** "0:42", "12:05", "1:02:09". */
export function callClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

function useClock(connectedAt: number | null): string | null {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    if (connectedAt === null) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [connectedAt]);
  return connectedAt === null ? null : callClock(now - connectedAt);
}

/** Who's on the other end: their name, else their number, else "A customer". */
const whoOf = (call: ActiveCallView) =>
  call.callerName ?? (call.from ? formatPhone(call.from) : W.unknown);

/**
 * The customer call this phone is on (calls ring the app, 30 Nov 2026; design: "Phone app · on the call"): the
 * business's line, that it's recorded, who it is and for how long, their lead, Mute, Keypad, Speaker and Hang up, and
 * their page. Over every screen while the call goes on; Open their page tucks it into a bar at the top, which brings
 * it back. The phone's own call screen answered it (an iPhone's, or Android's notification), and still works too.
 */
export function PhoneCallHost() {
  const call = React.useSyncExternalStore(activeCalls.subscribe, activeCalls.getSnapshot);
  const [tucked, setTucked] = React.useState(false);
  const sid = call?.sid ?? null;
  React.useEffect(() => setTucked(false), [sid]);
  if (!call) return null;
  if (tucked && call.stage !== 'ended')
    return <CallBar call={call} onPress={() => setTucked(false)} />;
  return (
    <Modal
      visible
      animationType="slide"
      onRequestClose={() => setTucked(true)}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <CallScreen
        call={call}
        onOpenPage={
          call.workspaceId && call.personId
            ? () => {
                setTucked(true);
                router.push(businessHref(call.workspaceId!, `customers/people/${call.personId!}`));
              }
            : null
        }
      />
    </Modal>
  );
}

function CallScreen({
  call,
  onOpenPage,
}: {
  call: ActiveCallView;
  onOpenPage: (() => void) | null;
}) {
  const insets = useSafeAreaInsets();
  const clock = useClock(call.stage === 'ended' ? null : call.connectedAt);
  const [keypad, setKeypad] = React.useState(false);
  const [typed, setTyped] = React.useState('');
  const live = call.stage === 'connected' || call.stage === 'reconnecting';
  const who = whoOf(call);
  const status =
    call.stage === 'ended'
      ? W.ended
      : call.stage === 'reconnecting'
        ? W.reconnecting
        : call.stage === 'connecting' || !clock
          ? call.outgoing
            ? W.calling
            : W.connecting
          : clock;

  return (
    <View
      className="flex-1 bg-bg px-6"
      style={{ paddingTop: insets.top + 12, paddingBottom: insets.bottom + 20 }}
      testID="phone-call"
    >
      <View className="flex-row items-center justify-between gap-3">
        <Text className="min-w-0 flex-1 text-[13.5px] font-medium text-text-2" numberOfLines={1}>
          {call.lineName ? W.line(call.lineName) : ''}
        </Text>
        <View
          className="flex-row items-center gap-1.5 rounded-full bg-danger-soft px-2.5 py-1"
          testID="phone-call-recording"
        >
          <View className="size-1.5 rounded-full bg-danger" />
          <Text className="text-[12px] font-semibold text-danger-text">{W.recording}</Text>
        </View>
      </View>

      {keypad ? (
        <View className="flex-1 items-center justify-center gap-5" testID="phone-call-keypad">
          <Text className="min-h-8 font-mono text-[26px] tracking-[2px]" numberOfLines={1}>
            {typed}
          </Text>
          <View className="w-[264px] flex-row flex-wrap justify-between gap-y-4">
            {KEYPAD_KEYS.map(([digit, letters]) => (
              <Pressable
                key={digit}
                accessibilityRole="button"
                accessibilityLabel={digit}
                onPress={() => {
                  setTyped((t) => (t + digit).slice(-24));
                  void activeCalls.press(digit);
                }}
                className="size-[72px] items-center justify-center rounded-full border border-border bg-card active:bg-card-2"
                testID={`phone-call-key-${digit === '*' ? 'star' : digit === '#' ? 'hash' : digit}`}
              >
                <Text className="text-[26px] leading-[30px]">{digit}</Text>
                {letters ? (
                  <Text className="text-[10px] font-semibold tracking-[1px] text-text-3">
                    {letters}
                  </Text>
                ) : null}
              </Pressable>
            ))}
          </View>
        </View>
      ) : (
        <View className="flex-1 items-center justify-center gap-2">
          <View className="mb-2 size-24 items-center justify-center rounded-full bg-accent-soft">
            <Text className="text-[32px] font-semibold text-accent-text">
              {call.callerName ? initials(call.callerName) : '#'}
            </Text>
          </View>
          <Text className="text-center text-[28px] font-semibold leading-[34px]" numberOfLines={2}>
            {who}
          </Text>
          {call.callerName && call.from ? (
            <Text className="font-mono text-[15px] text-text-2">{formatPhone(call.from)}</Text>
          ) : null}
          <Text
            className={cn(
              'mt-1 font-mono text-[15px]',
              call.stage === 'ended' ? 'text-danger-text' : 'text-text-2',
            )}
            testID="phone-call-status"
          >
            {status}
          </Text>
          {call.leadTitle ? (
            <View className="mt-5 self-stretch rounded-card border border-border bg-card px-4 py-3">
              <Text className="text-[14px] font-semibold" numberOfLines={2}>
                {call.leadTitle}
              </Text>
            </View>
          ) : null}
        </View>
      )}

      <View className="flex-row justify-around pb-8">
        <RoundKey
          icon={call.muted ? MicOff : Mic}
          label={call.muted ? W.unmute : W.mute}
          on={call.muted}
          disabled={!live}
          onPress={() => void activeCalls.setMuted(!call.muted)}
          testID="phone-call-mute"
        />
        <RoundKey
          icon={Grip}
          label={keypad ? W.hideKeypad : W.keypad}
          on={keypad}
          disabled={!live}
          onPress={() => setKeypad((k) => !k)}
          testID="phone-call-keypad-toggle"
        />
        <RoundKey
          icon={Volume2}
          label={W.speaker}
          on={call.speaker}
          disabled={!live}
          onPress={() => void activeCalls.setSpeaker(!call.speaker)}
          testID="phone-call-speaker"
        />
      </View>

      <View className="items-center gap-5">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={W.hangUp}
          disabled={call.stage === 'ended'}
          onPress={() => void activeCalls.hangUp()}
          className="size-[72px] items-center justify-center rounded-full bg-danger active:opacity-90 disabled:opacity-50"
          testID="phone-call-hang-up"
        >
          <Icon as={PhoneOff} className="size-[30px] text-on-solid" />
        </Pressable>
        {onOpenPage && call.callerName ? (
          <Pressable
            accessibilityRole="link"
            onPress={onOpenPage}
            hitSlop={8}
            testID="phone-call-open-page"
          >
            <Text className="text-[15px] font-medium text-accent-text">
              {W.openPage(firstNameOf(call.callerName))}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

function RoundKey({
  icon,
  label,
  on,
  disabled,
  onPress,
  testID,
}: {
  icon: typeof Mic;
  label: string;
  on: boolean;
  disabled: boolean;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: on, disabled }}
      disabled={disabled}
      onPress={onPress}
      className="items-center gap-2 disabled:opacity-50"
      testID={testID}
    >
      <View
        className={cn(
          'size-[60px] items-center justify-center rounded-full border',
          on ? 'border-text bg-text' : 'border-border bg-card',
        )}
      >
        <Icon as={icon} className={cn('size-[22px]', on ? 'text-bg' : 'text-text')} />
      </View>
      <Text className="text-[13px] text-text-2">{label}</Text>
    </Pressable>
  );
}

/** The call, tucked into a bar over the screens: who, for how long, and back to it. */
function CallBar({ call, onPress }: { call: ActiveCallView; onPress: () => void }) {
  const insets = useSafeAreaInsets();
  const clock = useClock(call.connectedAt);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={W.back}
      onPress={onPress}
      className="absolute left-0 right-0 top-0 flex-row items-center gap-2 bg-success px-4 pb-2"
      style={{ paddingTop: insets.top + 6 }}
      testID="phone-call-bar"
    >
      <Text className="min-w-0 flex-1 text-[14px] font-semibold text-on-solid" numberOfLines={1}>
        {`${whoOf(call)}${clock ? ` · ${clock}` : ''}`}
      </Text>
      <Text className="text-[13.5px] font-medium text-on-solid">{W.back}</Text>
    </Pressable>
  );
}
