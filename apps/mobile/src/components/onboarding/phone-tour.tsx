import { TOUR_WORDS, tourStopWords, type TourStop } from '@hfos/core';
import * as React from 'react';
import { Modal, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useBusiness } from '@/components/shell/business-context';
import { tabFrame } from '@/components/shell/tab-bar';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { api } from '@/lib/api';
import { useDuoColumn } from '@/lib/duo';
import { cn } from '@/lib/utils';

/**
 * The tab bar's first four tabs, in order; More is the fifth. Ask HandsFreeOS isn't on the bar, so the phone's
 * tour leaves it out, as the web's does at phone width.
 */
const STOPS: readonly TourStop[] = ['home', 'inbox', 'pipeline', 'calendar'];
const EDGE = 16;
const GAP = 14;
/** Beside the iPhone Duo's column the card is this wide at most, and starts this far above the lit tab's top. */
const SIDE_CARD = 320;
const SIDE_LEAD = 20;

/**
 * The tour of the tab bar on the phone (HANDSFREEOS_ONBOARDING_IMPLEMENTATION_PLAN.md §6, boards 7 and 10): each
 * tab lit in turn, with a card above it, or beside it where the tabs stand in the iPhone Duo's column
 * (components/shell/tab-bar.tsx says where each tab is). Done or Skip tour records it as taken
 * (`onboarding.set_view`), so the card stops offering it, on the web too.
 */
export function PhoneTour({
  open,
  onClose,
  onTaken,
}: {
  open: boolean;
  onClose: () => void;
  /** Once it's recorded as taken. */
  onTaken: () => void;
}) {
  const { business } = useBusiness();
  const insets = useSafeAreaInsets();
  const column = useDuoColumn();
  const { width, height } = useWindowDimensions();
  const [at, setAt] = React.useState(0);

  React.useEffect(() => {
    if (open) setAt(0);
  }, [open]);

  const end = () => {
    onClose();
    void api
      .POST('/v1/commands/onboarding.set_view', {
        body: { workspaceId: business.id, tourDone: true },
      })
      // Taken either way: it's only offered, never opened by itself.
      .catch(() => undefined)
      .then(onTaken);
  };

  const stop = STOPS[at]!;
  const words = tourStopWords(stop);
  const last = at === STOPS.length - 1;
  // The lit tab, and the screen around it dimmed in four pieces. Placed from the bottom, as the bar is, so a phone
  // that measures its screen without its own bars (Android) lights the same spot.
  const lit = tabFrame(at, { width, height, bottom: insets.bottom, column });
  const under = height - lit.top - lit.height;
  const row = { bottom: under, height: lit.height };
  const arrow = 'absolute size-3.5 rotate-45 rounded-[2px] bg-card';
  const cardTop = Math.max(lit.top - SIDE_LEAD, EDGE);

  return (
    <Modal
      transparent
      visible={open}
      animationType="fade"
      onRequestClose={end}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <View
        className="absolute left-0 right-0 top-0 bg-scrim"
        style={{ bottom: under + lit.height }}
      />
      <View className="absolute bottom-0 left-0 right-0 bg-scrim" style={{ height: under }} />
      <View className="absolute left-0 bg-scrim" style={{ ...row, width: lit.left }} />
      <View className="absolute right-0 bg-scrim" style={{ ...row, left: lit.left + lit.width }} />
      <View
        pointerEvents="none"
        className="absolute rounded-[10px] border-2 border-accent"
        style={{ ...row, left: lit.left, width: lit.width }}
      />

      <View
        accessibilityViewIsModal
        testID="tour"
        className="absolute rounded-[14px] bg-card px-[18px] pb-3.5 pt-4"
        style={
          column
            ? {
                top: cardTop,
                width: Math.min(SIDE_CARD, width - column.width - EDGE - GAP),
                ...(column.edge === 'right'
                  ? { right: column.width + GAP }
                  : { left: column.width + GAP }),
              }
            : { bottom: under + lit.height + GAP, left: EDGE, right: EDGE }
        }
      >
        {column ? (
          <View
            className={cn(arrow, column.edge === 'right' ? '-right-[7px]' : '-left-[7px]')}
            style={{ top: lit.top - cardTop + lit.height / 2 - 7 }}
          />
        ) : (
          <View
            className={cn(arrow, '-bottom-[7px]')}
            style={{
              left: Math.min(
                Math.max(lit.left + lit.width / 2 - EDGE - 7, 16),
                width - 2 * EDGE - 30,
              ),
            }}
          />
        )}
        <View className="flex-row items-center justify-between">
          <Text className="text-[11.5px] font-semibold uppercase tracking-[0.5px] text-text-3">
            {TOUR_WORDS.position(at + 1, STOPS.length)}
          </Text>
          <Button variant="ghost" size="sm" onPress={end} testID="tour-skip">
            {TOUR_WORDS.skip}
          </Button>
        </View>
        <Text className="mt-0.5 text-[17px] font-semibold" testID={`tour-stop-${stop}`}>
          {words.title}
        </Text>
        <Text className="mt-1.5 text-[13.5px] leading-[19px] text-text-2">{words.body}</Text>
        <View className="mt-3.5 flex-row items-center justify-between">
          <View className="flex-row gap-[5px]" aria-hidden>
            {STOPS.map((s, j) => (
              <View
                key={s}
                className={cn(
                  'h-1.5 rounded-full',
                  j === at ? 'w-4 bg-accent' : 'w-1.5 bg-border-strong',
                )}
              />
            ))}
          </View>
          <View className="flex-row gap-1.5">
            {at > 0 ? (
              <Button variant="ghost" size="sm" onPress={() => setAt(at - 1)} testID="tour-back">
                {TOUR_WORDS.back}
              </Button>
            ) : null}
            <Button
              size="sm"
              onPress={() => (last ? end() : setAt(at + 1))}
              testID={last ? 'tour-done' : 'tour-next'}
            >
              {last ? TOUR_WORDS.done : TOUR_WORDS.next}
            </Button>
          </View>
        </View>
      </View>
    </Modal>
  );
}
