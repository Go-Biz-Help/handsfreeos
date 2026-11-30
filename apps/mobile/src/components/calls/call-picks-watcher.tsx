import { callRingsOf } from '@hfos/core';
import { useQuery } from '@powersync/react-native';
import * as React from 'react';

import { hasCallingKit, phoneCalls } from '@/calls';
import { cachedMe } from '@/lib/businesses';
import { settingsOf } from '@/push/switches';

/**
 * Keeps this phone's sign-up for calls in line with the person's picks (calls ring the app, 30 Nov 2026): whenever
 * their profile syncs with a change (the app turned on or off here or on the web), the businesses whose pick differs
 * are asked about at once. Nothing until the profile is on the phone, so a copy still opening doesn't look like
 * everything was turned off.
 */
export function CallPicksWatcher({ userId }: { userId: string }) {
  const { data } = useQuery<{ settings: string | null }>(
    'SELECT settings FROM my_profile WHERE id = ?',
    [userId],
  );
  const loaded = data.length > 0;
  const settings = data[0]?.settings ?? null;
  React.useEffect(() => {
    if (!loaded || !hasCallingKit()) return;
    const mine = settingsOf(settings);
    const picks = Object.fromEntries(
      (cachedMe(userId)?.businesses ?? []).map((b) => [b.id, callRingsOf(mine, b.id).app]),
    );
    void phoneCalls.picksChanged(picks);
  }, [loaded, settings, userId]);
  return null;
}
