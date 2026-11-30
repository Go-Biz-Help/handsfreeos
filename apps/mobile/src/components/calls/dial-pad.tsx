import { CALL_RINGS_WORDS, formatAsTyped, normalizePhone } from '@hfos/core';
import { useQuery } from '@powersync/react-native';
import { router } from 'expo-router';
import * as React from 'react';
import { Linking, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { placeCall } from '@/calls';
import { askForMic } from '@/calls/hooks';
import { log } from '@/calls/kit';
import { KEYPAD_KEYS } from '@/components/calls/phone-call-host';
import { Delete, Phone, X } from '@/components/icons';
import { useBusiness } from '@/components/shell/business-context';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { useBusinessNumber } from '@/inbox/cell';
import { ApiError, errorMessage } from '@/lib/api';
import { networkSnapshot } from '@/lib/network';

const D = CALL_RINGS_WORDS.app.dial;
const LINE = CALL_RINGS_WORDS.app.call;

/** E.164's longest number. */
const MOST_DIGITS = 15;

/** What's typed after one more key: a + only first (a long press on 0), and no more digits than a number has. */
export function typeKey(typed: string, key: string): string {
  if (key === '+') return typed ? typed : '+';
  if (typed.replace(/\D/g, '').length >= MOST_DIGITS) return typed;
  return typed + key;
}

interface Problem {
  readonly text: string;
  /** The microphone was refused: the phone's own Settings is where it's turned back on. */
  readonly settings?: boolean;
}

/**
 * The keypad (the owner, 30 Nov 2026: "need a dialer in the phone app"): type any number and call it from the business
 * number, over the internet from this phone (`placeCall`), so the customer sees the business and the call is recorded
 * and saved like any other. The number groups as it's typed, and names the customer it belongs to. The call screen
 * takes over once it starts.
 */
export function DialPad({ onPlaced }: { readonly onPlaced: () => void }) {
  const insets = useSafeAreaInsets();
  const { business } = useBusiness();
  const number = useBusinessNumber(business.id);
  const [typed, setTyped] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [problem, setProblem] = React.useState<Problem | null>(null);
  const e164 = normalizePhone(typed);
  const { data: matches } = useQuery<{
    id: string;
    first_name: string | null;
    last_name: string | null;
  }>(
    `SELECT id, first_name, last_name FROM people
     WHERE workspace_id = ? AND phone_e164 = ? AND archived_at IS NULL LIMIT 1`,
    [business.id, e164 ?? ''],
  );
  const match = e164 ? matches[0] : undefined;
  const name = match
    ? [match.first_name, match.last_name].filter(Boolean).join(' ').trim() || null
    : null;

  const type = (key: string) => {
    setProblem(null);
    setTyped((t) => typeKey(t, key));
  };
  const erase = () => {
    setProblem(null);
    setTyped((t) => t.slice(0, -1));
  };

  async function call() {
    if (busy) return;
    if (!number) return setProblem({ text: D.noNumber });
    if (!number.active) return setProblem({ text: D.notReady });
    if (!e164) return setProblem({ text: D.notANumber });
    if (!networkSnapshot().online) return setProblem({ text: D.offline });
    setBusy(true);
    setProblem(null);
    try {
      if ((await askForMic()) !== 'granted') {
        setProblem({ text: D.micDenied, settings: true });
        return;
      }
      await placeCall({
        workspaceId: business.id,
        toPhone: e164,
        lineName: LINE.line(business.name),
        callerName: name,
        personId: match?.id ?? null,
      });
      onPlaced();
    } catch (error) {
      if (!(error instanceof ApiError)) log('Placing a call from the keypad', error);
      setProblem({ text: error instanceof ApiError ? errorMessage(error) : D.failed });
    } finally {
      setBusy(false);
    }
  }

  return (
    <View
      className="flex-1 bg-bg px-6"
      style={{ paddingTop: insets.top + 12, paddingBottom: insets.bottom + 24 }}
      testID="dial"
    >
      <View className="flex-row items-center justify-between gap-3">
        <Text
          className="min-w-0 flex-1 text-[13.5px] font-medium text-text-2"
          numberOfLines={1}
          testID="dial-from"
        >
          {number ? D.from(number.e164) : ''}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={D.close}
          onPress={() => (router.canGoBack() ? router.back() : undefined)}
          hitSlop={8}
          className="size-11 items-center justify-center rounded-full active:bg-card-2"
          testID="dial-close"
        >
          <Icon as={X} className="size-[22px] text-text-2" />
        </Pressable>
      </View>

      <View className="flex-1 items-center justify-center gap-1.5">
        <Text
          className="min-h-11 font-mono text-[32px] tracking-[1px]"
          numberOfLines={1}
          adjustsFontSizeToFit
          testID="dial-number"
        >
          {formatAsTyped(typed)}
        </Text>
        <Text
          className="min-h-5 text-[15px] font-medium text-accent-text"
          numberOfLines={1}
          testID="dial-name"
        >
          {name ?? ''}
        </Text>
      </View>

      {problem ? (
        <View
          className="mb-4 rounded-card border border-border bg-card px-4 py-3"
          testID="dial-problem"
        >
          <Text className="text-[14px] text-danger-text">{problem.text}</Text>
          {problem.settings ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => void Linking.openSettings()}
              hitSlop={8}
              testID="dial-open-settings"
            >
              <Text className="mt-1.5 text-[14px] font-semibold text-accent-text">
                {D.openSettings}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      <View className="w-[264px] flex-row flex-wrap justify-between gap-y-4 self-center">
        {KEYPAD_KEYS.map(([digit, letters]) => (
          <Pressable
            key={digit}
            accessibilityRole="button"
            accessibilityLabel={digit}
            onPress={() => type(digit)}
            onLongPress={digit === '0' ? () => type('+') : undefined}
            className="size-[72px] items-center justify-center rounded-full border border-border bg-card active:bg-card-2"
            testID={`dial-key-${digit === '*' ? 'star' : digit === '#' ? 'hash' : digit}`}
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

      <View className="mt-6 w-[264px] flex-row items-center justify-between self-center">
        <View className="size-[72px]" />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={D.call}
          accessibilityState={{ busy, disabled: busy }}
          disabled={busy}
          onPress={() => void call()}
          className="size-[72px] items-center justify-center rounded-full bg-success active:opacity-90 disabled:opacity-50"
          testID="dial-call"
        >
          <Icon as={Phone} className="size-[30px] text-on-solid" />
        </Pressable>
        {typed ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={D.erase}
            onPress={erase}
            onLongPress={() => setTyped('')}
            className="size-[72px] items-center justify-center rounded-full active:bg-card-2"
            testID="dial-erase"
          >
            <Icon as={Delete} className="size-[26px] text-text-2" />
          </Pressable>
        ) : (
          <View className="size-[72px]" />
        )}
      </View>
    </View>
  );
}
