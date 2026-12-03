import { BROADCAST_WORDS, bellTime, broadcastParagraphs, type AnnouncementView } from '@hfos/core';
import * as WebBrowser from 'expo-web-browser';
import { useLocalSearchParams } from 'expo-router';
import * as React from 'react';
import { View } from 'react-native';

import { Screen } from '@/components/shell/screen';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { api, errorMessage, unwrap } from '@/lib/api';

type State =
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready'; readonly announcement: AnnouncementView }
  | { readonly kind: 'missing'; readonly said: string };

/**
 * A message from HandsFreeOS (Admin → Broadcasts, 20261027039900): what a broadcast's line under the bell opens, and
 * an important notice's push. It belongs to no business. Read online: it's the whole message, which the bell's line
 * only starts.
 */
export default function Announcement() {
  const { broadcastId } = useLocalSearchParams<{ broadcastId: string }>();
  const [state, setState] = React.useState<State>({ kind: 'loading' });

  React.useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const out = unwrap(
          await api.POST('/v1/queries/announcement.get', {
            body: { broadcastId: String(broadcastId) },
          }),
        );
        if (!cancelled) setState({ kind: 'ready', announcement: out.announcement });
      } catch (e) {
        if (!cancelled) setState({ kind: 'missing', said: errorMessage(e) });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [broadcastId]);

  return (
    <Screen title={BROADCAST_WORDS.pageFrom} back="/app" testID="announcement">
      <View className="gap-4 px-4 pb-10 pt-4">
        {state.kind === 'loading' ? <Text variant="muted">One moment…</Text> : null}
        {state.kind === 'missing' ? <Text variant="lead">{state.said}</Text> : null}
        {state.kind === 'ready' ? (
          <>
            <View className="gap-1">
              <Text variant="heading">{state.announcement.title}</Text>
              <Text variant="small">
                {BROADCAST_WORDS.pageFrom} · {bellTime(state.announcement.sentAt, Date.now())}
              </Text>
            </View>
            {broadcastParagraphs(state.announcement.body).map((p, i) => (
              <Text key={i} selectable className="leading-[22px]">
                {p}
              </Text>
            ))}
            {state.announcement.buttonLabel && state.announcement.buttonUrl ? (
              <Button
                onPress={() => void WebBrowser.openBrowserAsync(state.announcement.buttonUrl)}
                testID="announcement-button"
              >
                {state.announcement.buttonLabel}
              </Button>
            ) : null}
          </>
        ) : null}
      </View>
    </Screen>
  );
}
