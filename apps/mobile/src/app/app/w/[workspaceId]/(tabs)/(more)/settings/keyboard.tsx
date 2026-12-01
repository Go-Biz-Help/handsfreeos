import { KEYBOARD_SETUP_WORDS, relativeTimeAgo, type KeyboardPrefs } from '@hfos/core';
import * as React from 'react';
import { AppState, Linking, Platform, View } from 'react-native';

import { CircleCheck, Info, Keyboard, RefreshCw } from '@/components/icons';
import { businessHref, useBusiness } from '@/components/shell/business-context';
import { Screen } from '@/components/shell/screen';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { Segmented } from '@/components/ui/segmented';
import { Switch } from '@/components/ui/switch';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { ApiError } from '@/lib/api';
import {
  keyboardState,
  openKeyboardSettings,
  showKeyboardPicker,
  type KeyboardState,
} from '@/keyboard/device';
import {
  canConnectKeyboard,
  connectKeyboard,
  disconnectKeyboard,
  keyboardOnlineState,
} from '@/keyboard/online';
import {
  readKeyboardSeenStamp,
  readStoredKeyboard,
  readStoredKeyboardPrefs,
  refreshKeyboard,
  storeKeyboardPrefs,
  useKeyboardStatus,
} from '@/keyboard/store';

const W = KEYBOARD_SETUP_WORDS;

/**
 * Settings → Phone keyboard (docs/phone-keyboard.md): whether the HandsFreeOS keyboard is on, the steps to turn it on
 * (iOS's Settings, Android's keyboard list), the person's own choices for it (where it opens, key sounds, key buzz),
 * whether it may go online to search everything, what's on it, and why the phone's warning about keyboards is safe
 * here. Everything on it is about this phone, so nothing here is a command, and the Assistant can only explain it.
 */
export default function KeyboardSettings() {
  const { business, me } = useBusiness();
  const status = useKeyboardStatus();
  const ios = Platform.OS === 'ios';
  const [state, setState] = React.useState<KeyboardState | null>(() => keyboardState());
  const [seen, setSeen] = React.useState(() => readKeyboardSeenStamp());

  // Back from the phone's settings: read where the keyboard stands again.
  React.useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (next !== 'active') return;
      setState(keyboardState());
      setSeen(readKeyboardSeenStamp());
    });
    return () => sub.remove();
  }, []);

  // Read again whenever the copy, or one of the choices below, is saved.
  const stored = React.useMemo(() => readStoredKeyboard(), [status.version]);
  const prefs = React.useMemo(() => readStoredKeyboardPrefs(), [status.version]);
  const choose = (change: Partial<KeyboardPrefs>) => {
    if (!storeKeyboardPrefs(change)) toast.show(W.notSaved);
  };
  const onIt = stored?.businesses.find((b) => b.id === business.id) ?? null;

  // Search everything: the keyboard's own sign-in, given when the switch goes on and taken away when it goes off.
  const online = React.useMemo(() => keyboardOnlineState(), [status.version]);
  const [connecting, setConnecting] = React.useState(false);
  const connect = async () => {
    setConnecting(true);
    try {
      await connectKeyboard();
    } catch (e) {
      // The worker's own words when it refused (too many tries, say); else no signal, or this phone couldn't keep it.
      toast.show(e instanceof ApiError && e.status !== 401 ? e.message : W.onlineFailed);
    } finally {
      setConnecting(false);
    }
  };
  const setOnline = (on: boolean) => {
    if (on) void connect();
    else disconnectKeyboard();
  };

  const working = ios ? !!seen?.fullAccess : !!state?.enabled;
  const statusLine = ios
    ? seen?.fullAccess
      ? W.status.iosWorking
      : W.status.iosNotSeen
    : state?.current
      ? W.status.androidCurrent
      : state?.enabled
        ? W.status.androidOn
        : W.status.androidOff;

  const steps = ios ? W.iosSteps : W.androidSteps;

  const update = async () => {
    await refreshKeyboard();
    toast.show(W.updatedToast);
  };

  return (
    <Screen
      title={W.title}
      leading="back"
      back={businessHref(business.id, 'settings')}
      testID="keyboard-settings"
      contentClassName="gap-3"
    >
      <Text variant="lead">{W.intro}</Text>

      <View
        className={`flex-row items-start gap-2 rounded-card px-3.5 py-3 ${working ? 'bg-success-soft' : 'bg-accent-soft'}`}
        testID="keyboard-status"
      >
        <Icon
          as={working ? CircleCheck : Keyboard}
          className={`mt-0.5 size-4 ${working ? 'text-success-text' : 'text-accent-text'}`}
        />
        <Text
          className={`min-w-0 flex-1 text-[14px] leading-[20px] ${working ? 'text-success-text' : 'text-accent-text'}`}
        >
          {statusLine}
        </Text>
      </View>

      <Card className="gap-2.5 px-4 py-3.5">
        {steps.map((step, i) => (
          <View key={step} className="flex-row gap-2.5">
            <Text className="w-5 text-[14px] font-semibold text-text-2">{i + 1}.</Text>
            <Text className="min-w-0 flex-1 text-[14px] leading-[20px]">{step}</Text>
          </View>
        ))}
      </Card>

      {ios ? (
        <Button onPress={() => void Linking.openSettings()} testID="keyboard-open-settings">
          {W.openSettings}
        </Button>
      ) : (
        <View className="gap-2">
          <Button
            variant={state?.enabled ? 'secondary' : 'primary'}
            onPress={() => {
              openKeyboardSettings();
            }}
            testID="keyboard-turn-on"
          >
            {W.turnOn}
          </Button>
          {state?.enabled ? (
            <Button
              onPress={() => {
                showKeyboardPicker();
              }}
              testID="keyboard-switch"
            >
              {W.switchKeyboard}
            </Button>
          ) : null}
        </View>
      )}

      <Text variant="group" className="mt-2 px-1">
        {W.yoursTitle}
      </Text>
      <Card testID="keyboard-yours">
        <View className="gap-2 border-b border-border px-4 py-3.5">
          <Text className="text-[15px] font-semibold">{W.opensOn}</Text>
          <Segmented
            label={W.opensOn}
            value={prefs.opensOn}
            onChange={(opensOn) => choose({ opensOn })}
            options={[
              { value: 'content', label: W.opensOnContent, testID: 'keyboard-opens-content' },
              { value: 'letters', label: W.opensOnLetters, testID: 'keyboard-opens-letters' },
            ]}
            testID="keyboard-opens-on"
          />
          <Text className="text-[13px] leading-[18px] text-text-2">
            {W.opensOnHint[prefs.opensOn]}
          </Text>
        </View>
        <Choice
          title={W.sounds}
          hint={W.soundsHint}
          checked={prefs.sounds}
          onChange={(sounds) => choose({ sounds })}
          testID="keyboard-sounds"
        />
        <Choice
          title={W.buzz}
          hint={W.buzzHint}
          checked={prefs.buzz}
          onChange={(buzz) => choose({ buzz })}
          testID="keyboard-buzz"
          last={!ios}
        />
        {ios ? (
          <Text className="px-4 py-3 text-[13px] leading-[18px] text-text-2">
            {W.feedbackNeedsAccess}
          </Text>
        ) : null}
      </Card>

      <Text variant="group" className="mt-2 px-1">
        {W.onlineTitle}
      </Text>
      <Card testID="keyboard-online">
        {canConnectKeyboard() ? (
          <>
            <Choice
              title={W.online}
              hint={W.onlineHint}
              checked={online !== 'off' || connecting}
              onChange={setOnline}
              testID="keyboard-search-everything"
            />
            <View className="gap-2 px-4 py-3">
              {online === 'on' ? (
                <Text className="text-[13px] leading-[18px] text-success-text">{W.onlineOn}</Text>
              ) : online === 'lost' && !connecting ? (
                <>
                  <Text className="text-[13px] leading-[18px] text-warning-text">
                    {W.onlineLost}
                  </Text>
                  <Button
                    variant="secondary"
                    size="md"
                    className="self-start"
                    onPress={() => void connect()}
                    testID="keyboard-connect-again"
                  >
                    {W.onlineConnect}
                  </Button>
                </>
              ) : null}
              <Text className="text-[13px] leading-[18px] text-text-2">{W.onlineHow}</Text>
              <Text className="text-[13px] leading-[18px] text-text-2">{W.onlineAsk}</Text>
              {ios ? (
                <Text className="text-[13px] leading-[18px] text-text-2">
                  {W.onlineNeedsAccess}
                </Text>
              ) : null}
            </View>
          </>
        ) : (
          <Text className="px-4 py-3.5 text-[14px] leading-[20px] text-text-2">
            {W.onlineNotHere}
          </Text>
        )}
      </Card>

      <Text variant="group" className="mt-2 px-1">
        {W.onItTitle}
      </Text>
      <Card className="gap-1.5 px-4 py-3.5" testID="keyboard-on-it">
        <Text className="text-[14px] leading-[20px]">
          {onIt ? W.onIt(onIt.templates.length, onIt.links.length, onIt.name) : W.nothingYet}
        </Text>
        {onIt ? <Text variant="small">{W.updated(relativeTimeAgo(onIt.updatedAt))}</Text> : null}
        {status.problem === 'signal' ? (
          <Text className="text-[13px] leading-[18px] text-warning-text">
            {W.templatesNeedSignal}
          </Text>
        ) : status.problem === 'not_yours' ? (
          <Text className="text-[13px] leading-[18px] text-text-2">{W.templatesNotYours}</Text>
        ) : null}
        {me.businesses.length > 1 ? (
          <Text className="text-[13px] leading-[18px] text-text-2">{W.otherBusinesses}</Text>
        ) : null}
        <Button
          variant="secondary"
          size="md"
          icon={RefreshCw}
          className="mt-1.5 self-start"
          loading={status.refreshing}
          onPress={() => void update()}
          testID="keyboard-update"
        >
          {status.refreshing ? W.updating : W.update}
        </Button>
      </Card>

      <Text variant="group" className="mt-2 px-1">
        {W.tipsTitle}
      </Text>
      <Card className="gap-2 px-4 py-3.5" testID="keyboard-tips">
        {W.tips.map((tip) => (
          <View key={tip} className="flex-row gap-2.5">
            <Text className="text-[14px] leading-[20px] text-text-2">•</Text>
            <Text className="min-w-0 flex-1 text-[14px] leading-[20px]">{tip}</Text>
          </View>
        ))}
        {ios ? (
          <Text className="text-[13px] leading-[18px] text-text-2">{W.pasteAsksIos}</Text>
        ) : null}
      </Card>

      <Text variant="group" className="mt-2 px-1">
        {W.privacyTitle}
      </Text>
      <View className="flex-row items-start gap-2 px-1">
        <Icon as={Info} className="mt-0.5 size-4 text-text-3" />
        <Text className="min-w-0 flex-1 text-[13px] leading-[19px] text-text-2">
          {ios ? W.privacyIos : W.privacyAndroid}
        </Text>
      </View>
    </Screen>
  );
}

/** One of the keyboard's on/off choices: its name, what it does, and the switch. */
function Choice({
  title,
  hint,
  checked,
  onChange,
  testID,
  last = false,
}: {
  title: string;
  hint: string;
  checked: boolean;
  onChange: (on: boolean) => void;
  testID: string;
  last?: boolean;
}) {
  return (
    <View
      className={
        last
          ? 'flex-row items-center gap-3 px-4 py-3.5'
          : 'flex-row items-center gap-3 border-b border-border px-4 py-3.5'
      }
    >
      <View className="min-w-0 flex-1 gap-0.5">
        <Text className="text-[15px] font-semibold">{title}</Text>
        <Text className="text-[13px] leading-[18px] text-text-2">{hint}</Text>
      </View>
      <Switch label={title} checked={checked} onCheckedChange={onChange} testID={testID} />
    </View>
  );
}
