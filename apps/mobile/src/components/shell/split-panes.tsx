import * as React from 'react';
import {
  Animated,
  PanResponder,
  View,
  type AccessibilityActionEvent,
  type LayoutChangeEvent,
} from 'react-native';

import { deviceStore } from '@/lib/device-store';
import { buzz } from '@/lib/haptics';
import { cn } from '@/lib/utils';

/** How wide the strip is that a finger can grab the line by, half on each side of it. */
const GRAB = 22;
/** How far one swipe up or down moves the line with VoiceOver. */
const STEP = 0.1;

const key = (name: string, direction: 'row' | 'column') => `split:${name}:${direction}`;

/**
 * Two panes side by side (`row`) or one above the other (`column`), with the line between them a finger can drag to
 * give one more room and the other less (the iPhone Duo's inner screen; owner, after the first test build: "the
 * different sides should be able to be resized by sliding from the separator line"). Where the line was left is kept
 * on the phone for each screen and each way it's held, as a share of the room, so it stays put when the phone turns
 * back. Neither pane gets smaller than `min`.
 */
export function SplitPanes({
  name,
  direction,
  initial,
  min = 240,
  first,
  second,
  label,
  testID,
}: {
  /** Which screen's line it is, for remembering where it was left. */
  name: string;
  direction: 'row' | 'column';
  /** Where the line starts, in points from the left or the top, when it hasn't been moved. */
  initial: number;
  min?: number;
  first: React.ReactNode;
  second: React.ReactNode;
  /** What VoiceOver calls the line: "Resize the list and the conversation". */
  label: string;
  testID?: string;
}) {
  const row = direction === 'row';
  const [total, setTotal] = React.useState(0);
  const [saved, setSaved] = React.useState(() => deviceStore.get<number>(key(name, direction)));
  const [dragging, setDragging] = React.useState(false);

  const clamp = React.useCallback(
    (size: number) => (total > min * 2 ? Math.min(Math.max(size, min), total - min) : size),
    [total, min],
  );
  const size = clamp(saved != null && total > 0 ? saved * total : initial);

  // The line follows the finger without drawing the panes again: only their size changes.
  const shown = React.useRef(new Animated.Value(size)).current;
  const now = React.useRef(size);
  React.useEffect(() => {
    now.current = size;
    shown.setValue(size);
  }, [size, shown]);

  const keep = React.useCallback(
    (next: number) => {
      if (total <= 0) return;
      const share = clamp(next) / total;
      deviceStore.set(key(name, direction), share);
      setSaved(share);
    },
    [clamp, total, name, direction],
  );

  const latest = React.useRef({ clamp, keep, row });
  latest.current = { clamp, keep, row };

  const pan = React.useMemo(() => {
    let start = 0;
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponderCapture: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        start = now.current;
        setDragging(true);
        buzz('select');
      },
      onPanResponderMove: (_, g) => {
        const { clamp, row } = latest.current;
        const next = clamp(start + (row ? g.dx : g.dy));
        now.current = next;
        shown.setValue(next);
      },
      onPanResponderRelease: () => {
        setDragging(false);
        latest.current.keep(now.current);
      },
      onPanResponderTerminate: () => {
        setDragging(false);
        latest.current.keep(now.current);
      },
    });
  }, [shown]);

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setTotal(Math.round(row ? width : height));
  };

  const onAccessibilityAction = (e: AccessibilityActionEvent) => {
    if (total <= 0) return;
    const by = e.nativeEvent.actionName === 'increment' ? STEP : -STEP;
    keep(now.current + by * total);
  };

  return (
    <View
      className={cn('flex-1', row ? 'flex-row' : 'flex-col')}
      onLayout={onLayout}
      testID={testID}
    >
      <Animated.View style={row ? { width: shown } : { height: shown }} className="overflow-hidden">
        {first}
      </Animated.View>
      <View className={cn(row ? 'w-px' : 'h-px', dragging ? 'bg-accent' : 'bg-border')} />
      <View className="min-h-0 min-w-0 flex-1">{second}</View>
      {/* Over the line, a little wider than it, so a finger finds it. */}
      <Animated.View
        {...pan.panHandlers}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={
          total > 0 ? { min: 0, max: 100, now: Math.round((size / total) * 100) } : undefined
        }
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={onAccessibilityAction}
        testID={testID ? `${testID}-line` : undefined}
        className={cn(
          'absolute items-center justify-center',
          row ? 'bottom-0 top-0' : 'left-0 right-0',
        )}
        style={
          row
            ? { width: GRAB, left: Animated.add(shown, -GRAB / 2) }
            : { height: GRAB, top: Animated.add(shown, -GRAB / 2) }
        }
      >
        <View
          className={cn(
            'rounded-full',
            row ? 'h-10 w-1.5' : 'h-1.5 w-10',
            dragging ? 'bg-accent' : 'bg-border-strong',
          )}
        />
      </Animated.View>
    </View>
  );
}
