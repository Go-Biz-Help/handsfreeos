import * as React from 'react';
import { Animated, PanResponder, View, type AccessibilityActionEvent } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';

import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { buzz } from '@/lib/haptics';
import { useColors } from '@/theme';

/**
 * A row that does something when swiped (1 Dec 2026, app 1.0.3, from the owner's list of small comforts), as a mail
 * app's do: swipe a conversation to close it or mark it read, swipe a task to finish it. Past the point where letting
 * go acts, the phone buzzes once and the colour fills; short of it, the row slides back and nothing happens. A screen
 * reader offers the same as actions on the row, and a long press on it offers them in a menu too.
 */
export interface SwipeAction {
  readonly key: string;
  readonly label: string;
  readonly icon: LucideIcon;
  readonly tone: 'accent' | 'success' | 'danger';
  readonly onSwipe: () => void;
}

/** How far the row goes before letting go acts. */
const ACT_AT = 96;
/** How far a finger goes sideways, and how much more than up or down, before the row moves rather than the list. */
const SLOP = 12;

export function SwipeRow({
  left,
  right,
  children,
  background = 'card',
  testID,
}: {
  /** Shown when swiping to the right, from the row's left edge. */
  left?: SwipeAction | null;
  /** Shown when swiping to the left, from its right edge. */
  right?: SwipeAction | null;
  children: React.ReactNode;
  /** What's behind the row where it is (a card's colour, or the page's), so the colour shows only beside it. */
  background?: 'card' | 'bg';
  testID?: string;
}) {
  const colors = useColors();
  const x = React.useRef(new Animated.Value(0)).current;
  const [side, setSide] = React.useState<'left' | 'right' | null>(null);
  const past = React.useRef(false);
  const actions = React.useRef({ left, right });
  actions.current = { left, right };

  const responder = React.useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_, g) => {
          const { left: l, right: r } = actions.current;
          if (Math.abs(g.dx) < SLOP || Math.abs(g.dx) < Math.abs(g.dy) * 2) return false;
          return g.dx > 0 ? !!l : !!r;
        },
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          past.current = false;
        },
        onPanResponderMove: (_, g) => {
          const { left: l, right: r } = actions.current;
          const dx = (g.dx > 0 && !l) || (g.dx < 0 && !r) ? 0 : g.dx;
          x.setValue(dx);
          setSide(dx > 0 ? 'left' : dx < 0 ? 'right' : null);
          const nowPast = Math.abs(dx) >= ACT_AT;
          if (nowPast !== past.current) {
            past.current = nowPast;
            if (nowPast) buzz('select');
          }
        },
        onPanResponderRelease: (_, g) => {
          const { left: l, right: r } = actions.current;
          const action = g.dx > 0 ? l : r;
          if (past.current && action) {
            buzz('done');
            action.onSwipe();
          }
          past.current = false;
          Animated.spring(x, { toValue: 0, useNativeDriver: true, bounciness: 0 }).start(() =>
            setSide(null),
          );
        },
        onPanResponderTerminate: () => {
          past.current = false;
          Animated.spring(x, { toValue: 0, useNativeDriver: true, bounciness: 0 }).start(() =>
            setSide(null),
          );
        },
      }),
    [x],
  );

  const shown = side === 'left' ? left : side === 'right' ? right : null;
  const a11y = [left, right].filter((a): a is SwipeAction => !!a);
  const onAccessibilityAction = (e: AccessibilityActionEvent) =>
    a11y.find((a) => a.key === e.nativeEvent.actionName)?.onSwipe();

  return (
    <View
      testID={testID}
      accessibilityActions={a11y.map((a) => ({ name: a.key, label: a.label }))}
      onAccessibilityAction={onAccessibilityAction}
    >
      {shown ? (
        <View
          className="absolute inset-0 flex-row items-center px-6"
          style={{
            backgroundColor: colors[shown.tone],
            justifyContent: side === 'left' ? 'flex-start' : 'flex-end',
          }}
          testID={`swipe-${shown.key}`}
        >
          <View className="items-center gap-1">
            <Icon as={shown.icon} className="size-5 text-white" strokeWidth={2} />
            <Text className="text-xs font-semibold text-white">{shown.label}</Text>
          </View>
        </View>
      ) : null}
      <Animated.View
        style={{ transform: [{ translateX: x }], backgroundColor: colors[background] }}
        {...responder.panHandlers}
      >
        {children}
      </Animated.View>
    </View>
  );
}
