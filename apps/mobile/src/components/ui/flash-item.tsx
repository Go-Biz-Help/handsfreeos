import * as React from 'react';
import { View } from 'react-native';

import { SettingFlashContext, useFlashRow } from '@/settings/use-setting-flash';

/**
 * A card a notification can open at (docs/outreach.md decision 202): the screen gives `useSettingFlash('item')`'s
 * scroll and context, and the card naming the address's `?item=` is scrolled to and edged in the accent colour for a
 * moment, over the card so nothing moves. `ids` is what the card stands for: one id (a send, a need, a person), or
 * several when it's more than one thing (a row on Today's list is its person, its post and its chat).
 */
export function FlashItem({
  ids,
  children,
}: {
  ids: string | readonly (string | null | undefined)[];
  children: React.ReactNode;
}) {
  const { flashing } = React.useContext(SettingFlashContext);
  const all = typeof ids === 'string' ? [ids] : ids;
  // The one asked for, when this card stands for it; else its first, which nothing asked for.
  const key = (flashing && all.find((id) => id === flashing.key)) || all.find(Boolean) || undefined;
  const flash = useFlashRow(key ?? undefined);
  return (
    <View ref={flash.ref} onLayout={flash.onLayout}>
      {children}
      {flash.lit ? (
        <View
          pointerEvents="none"
          className="absolute inset-0 rounded-card border-2 border-accent"
          testID={`flash-${key}`}
        />
      ) : null}
    </View>
  );
}
