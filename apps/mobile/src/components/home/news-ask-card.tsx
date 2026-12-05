import { NEWS_ASK, NEWS_ASKED_KEY, newsAskDue, pushSwitchesOf } from '@hfos/core';
import { useQuery } from '@powersync/react-native';
import * as React from 'react';
import { View } from 'react-native';

import { change } from '@/changes';
import { Megaphone } from '@/components/icons';
import { useBusiness } from '@/components/shell/business-context';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { cn } from '@/lib/utils';
import { usePushRegistration } from '@/push/hooks';
import { settingsOf } from '@/push/switches';

/**
 * Home's one-time ask about HandsFreeOS news (the owner, 4 Dec 2026): a news broadcast from Admin → Broadcasts buzzes
 * only the phones of people who said yes, since Apple allows a promotional push only to people who opted in, in the app.
 * Shown on a phone that gets notifications, until they answer (`newsAsked`), unless news is on already. Yes turns the
 * `news` switch on, Not now leaves it off; either way it's theirs to change in Settings → Notifications. The words are
 * core's (`NEWS_ASK`).
 */
export function NewsAskCard({ className }: { className?: string }) {
  const { userId } = useBusiness();
  const registration = usePushRegistration();
  const { data: profile } = useQuery<{ settings: string | null }>(
    'SELECT settings FROM my_profile WHERE id = ?',
    [userId],
  );
  const settings = React.useMemo(() => settingsOf(profile[0]?.settings ?? null), [profile]);
  // Answered here: hidden at once, before the profile syncs back with it.
  const [answered, setAnswered] = React.useState(false);
  const [busy, setBusy] = React.useState<'yes' | 'no' | null>(null);

  if (answered || profile.length === 0 || registration.status !== 'registered') return null;
  if (!newsAskDue(settings)) return null;

  const answer = async (yes: boolean) => {
    setBusy(yes ? 'yes' : 'no');
    try {
      // Every push switch goes with it, as Settings → Notifications saves them.
      await change('user.update_profile', {
        settings: { push: { ...pushSwitchesOf(settings), news: yes }, [NEWS_ASKED_KEY]: true },
      });
      setAnswered(true);
      toast.show(yes ? NEWS_ASK.saidYes : NEWS_ASK.saidNo);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card className={cn('gap-3 px-3.5 py-3', className)} testID="news-ask">
      <View className="flex-row items-start gap-3">
        <View className="size-9 items-center justify-center rounded-[10px] bg-accent-soft">
          <Icon as={Megaphone} className="size-[18px] text-accent-text" />
        </View>
        <View className="min-w-0 flex-1 gap-0.5">
          <Text className="text-[15px] font-semibold">{NEWS_ASK.title}</Text>
          <Text className="text-[13.5px] leading-[19px] text-text-2">{NEWS_ASK.body}</Text>
        </View>
      </View>
      <View className="flex-row flex-wrap items-center gap-2">
        <Button
          size="sm"
          onPress={() => void answer(true)}
          loading={busy === 'yes'}
          disabled={busy === 'no'}
          testID="news-ask-yes"
        >
          {NEWS_ASK.yes}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onPress={() => void answer(false)}
          loading={busy === 'no'}
          disabled={busy === 'yes'}
          testID="news-ask-no"
        >
          {NEWS_ASK.no}
        </Button>
      </View>
    </Card>
  );
}
