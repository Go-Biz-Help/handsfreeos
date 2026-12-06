import * as React from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Keyboard,
  LayoutAnimation,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  TextInput,
  View,
  useWindowDimensions,
  type KeyboardEvent,
  type PanResponderGestureState,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { listenToKeyboard } from '@/components/shell/keyboard';
import { Text } from '@/components/ui/text';
import { ToastLayer } from '@/components/ui/toast';
import { isDuo } from '@/lib/duo';
import { cn } from '@/lib/utils';
import { shadows } from '@/theme/tokens';
import { useThemeName } from '@/theme';

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  /**
   * Called once the sheet is gone: its slide-down has finished and, on iOS, its modal has been dismissed. Anything
   * that opens another sheet (or anything else modal) waits for this, since iOS presents nothing while a modal is
   * still going.
   */
  onClosed?: () => void;
  title?: string;
  description?: React.ReactNode;
  children?: React.ReactNode;
  /**
   * Scrolls when its content is taller than most of the screen (a long list of businesses). Every sheet scrolls while
   * the keyboard is up, whatever this says, so the field being typed in can sit above it.
   */
  scroll?: boolean;
  testID?: string;
  className?: string;
}

/** How far a finger goes down before it's dragging the sheet rather than pressing what's under it. */
const DRAG_SLOP = 8;
/** Let go this far down (or a third of the way, for a short sheet) and it closes; short of that, it goes back up. */
const CLOSE_DISTANCE = 120;
/** Or let go still moving down this fast, in points a millisecond: a flick closes it from anywhere. */
const CLOSE_SPEED = 0.5;

/** One finger, going mostly down, past the slop. */
function draggingDown(g: PanResponderGestureState): boolean {
  return g.numberActiveTouches === 1 && g.dy > DRAG_SLOP && g.dy > Math.abs(g.dx) * 1.5;
}

/** Whether letting go with the sheet `dy` down, moving at `vy`, puts it away. */
function closesAt(dy: number, vy: number, sheetHeight: number): boolean {
  if (vy >= CLOSE_SPEED) return dy > 0;
  if (vy <= -CLOSE_SPEED) return false;
  return dy >= (sheetHeight > 0 ? Math.min(CLOSE_DISTANCE, sheetHeight / 3) : CLOSE_DISTANCE);
}

/**
 * How much of the screen the keyboard covers while the sheet is up, from the bottom of the screen: on Android the
 * phone's height leaves out the navigation bar, which is added back here (as `useKeyboardHeight`'s callers do). A
 * keyboard already up as the sheet opens counts too. `onShown` hears each time it comes up, or moves to another field.
 */
function useKeyboardLift(active: boolean, onShown: (e: KeyboardEvent) => void): number {
  const insets = useSafeAreaInsets();
  const [height, setHeight] = React.useState(0);
  const shown = React.useRef(onShown);
  shown.current = onShown;
  React.useEffect(() => {
    if (!active) {
      setHeight(0);
      return;
    }
    const ios = Platform.OS === 'ios';
    // On an iPhone the sheet rises with the keyboard, at its pace (as React Native's KeyboardAvoidingView does).
    const ease = (e: KeyboardEvent) => {
      if (!ios || !e.duration) return;
      const duration = Math.max(e.duration, 10);
      LayoutAnimation.configureNext({
        duration,
        update: { duration, type: LayoutAnimation.Types.keyboard },
      });
    };
    // Every show and change of size counts, as a keyboard from an app settles at its own height a moment later; the
    // field being typed in comes into view again each time it comes up, moves to another field, or grows.
    let last = Keyboard.isVisible() ? (Keyboard.metrics()?.height ?? 0) : 0;
    const stop = listenToKeyboard((cover, e, cameUp) => {
      if (cover !== last) {
        ease(e);
        setHeight(cover);
      }
      if (cover > 0 && (cameUp || cover !== last)) shown.current(e);
      last = cover;
    });
    if (last) setHeight(last);
    return stop;
  }, [active]);
  return height ? height + (Platform.OS === 'android' ? insets.bottom : 0) : 0;
}

function useReduceMotion(): boolean {
  const [reduce, setReduce] = React.useState(false);
  React.useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((v) => alive && setReduce(v));
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
  return reduce;
}

/** The widest a sheet gets on the iPhone Duo's inner screen: a phone's width and a bit, in the middle. */
const DUO_SHEET_WIDTH = 560;

/**
 * Where a sheet sits across the iPhone Duo (src/lib/duo.ts): clear of the column down the right edge, and no wider
 * than a phone's sheet and a bit on the inner screen, in the middle of what's left. Every other phone: edge to edge.
 */
function duoSheetSides(
  width: number,
  insets: { left: number; right: number },
): { left: number; right: number } | null {
  if (!isDuo()) return null;
  const room = width - insets.left - insets.right;
  const wide = Math.min(room, DUO_SHEET_WIDTH);
  const left = insets.left + (room - wide) / 2;
  return { left, right: width - left - wide };
}

/**
 * A bottom sheet, as the phone boards draw them and the web's sheet does at phone width: the scrim, a card with a
 * 16 px top radius and a grab handle, sliding up from the bottom. Tapping the scrim or the phone's back button
 * closes it, and so does dragging it down from anywhere on it, as the phone's own sheets do: a third of the way down
 * (120 points at most), or a flick. One that scrolls drags only once its list is back at the top, a list inside it
 * that starts scrolling takes the finger back, and so does the field being typed in. On Android a list long enough to scroll keeps a drag that starts on
 * it (the phone hands it the touch before the app can ask), so there its handle drags it. Built on React Native's
 * Modal, so it sits above everything, the tab bar included; a toast shown while it's open appears over it.
 *
 * The keyboard never covers what's being typed (the owner, 30 Nov: the Calendar's Write a post sheet hid its box). While
 * it's up the sheet stands on it, as tall as the screen allows, scrolls, and scrolls the field being typed in into view,
 * again as it grows; a tap on the sheet away from a button puts the keyboard away, and so does a drag down, before
 * a second one closes the sheet. A sheet needs nothing of its own for this: one that pads itself by the keyboard's
 * height would stand twice as high.
 *
 * Only one modal can be up at a time on iOS: a second one asked to present while the first is still being dismissed
 * never appears. So a sheet that leads to another (the conversation's Details and actions) opens the next from
 * `onClosed`, which fires once this one's modal is really gone. On iOS the Modal says when that is through
 * `onDismiss`; elsewhere the modal goes with the sheet's unmount, so it fires right after.
 */
function Sheet({
  open,
  onClose,
  onClosed,
  title,
  description,
  children,
  scroll,
  testID,
  className,
}: SheetProps) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const sides = duoSheetSides(width, insets);
  const theme = useThemeName();
  const reduceMotion = useReduceMotion();
  const [mounted, setMounted] = React.useState(open);
  const progress = React.useRef(new Animated.Value(open ? 1 : 0)).current;
  const closed = React.useRef(onClosed);
  closed.current = onClosed;
  // True while the modal is being dismissed on iOS, until it says it's gone.
  const dismissing = React.useRef(false);

  // How far a finger has dragged the sheet down, on top of its slide.
  const drag = React.useRef(new Animated.Value(0)).current;
  const sheetHeight = React.useRef(0);
  // How far its own list is scrolled: it drags down only from the top.
  const scrolled = React.useRef(0);
  // The finger went down on the field being typed in, whose own text it may be scrolling.
  const onField = React.useRef(false);
  // Let go on its way down: it carries on down at speed, rather than easing off as a tap on the scrim does.
  const flung = React.useRef(false);
  // Its content, which scrolls while the keyboard is up, and how tall that content is.
  const list = React.useRef<ScrollView>(null);
  const contentHeight = React.useRef(0);
  // Scrolls the field being typed in up above the keyboard, or down into view, once the sheet has moved.
  const reveal = React.useCallback(() => {
    const field = TextInput.State.currentlyFocusedInput();
    const view = list.current?.getNativeScrollRef();
    if (!field || !view) return;
    view.measureInWindow((_lx, top, _lw, tall) => {
      field.measureInWindow((_fx, y, _fw, h) => {
        // A field outside this sheet (on the screen under it) is left to its own screen.
        const from = top - scrolled.current;
        if (y < from - 1 || y + h > from + contentHeight.current + 1) return;
        const shownTop = top + 8;
        const shownBottom = top + tall - 8;
        // Its bottom, where the typing is, comes into view; its top, when it's below the top and fits.
        const by =
          y + h > shownBottom
            ? y + h - shownBottom
            : y < shownTop && h <= shownBottom - shownTop
              ? y - shownTop
              : 0;
        if (Math.abs(by) < 1) return;
        list.current?.scrollTo({ y: Math.max(0, scrolled.current + by), animated: true });
      });
    });
  }, []);
  const revealing = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const lift = useKeyboardLift(mounted, (e) => {
    // Once the sheet has risen with it; on the way, its layout below asks too.
    if (revealing.current) clearTimeout(revealing.current);
    revealing.current = setTimeout(reveal, (Platform.OS === 'ios' ? e.duration : 0) + 40);
  });
  React.useEffect(
    () => () => {
      if (revealing.current) clearTimeout(revealing.current);
    },
    [],
  );
  const typing = lift > 0;
  // The drag is set up once; this is what it reads as it goes.
  const latest = React.useRef({ open, onClose, reduceMotion, typing });
  latest.current = { open, onClose, reduceMotion, typing };
  const [pan] = React.useState(() => {
    const back = () =>
      (latest.current.reduceMotion
        ? Animated.timing(drag, { toValue: 0, duration: 0, useNativeDriver: true })
        : Animated.spring(drag, { toValue: 0, bounciness: 0, speed: 18, useNativeDriver: true })
      ).start();
    return PanResponder.create({
      onStartShouldSetPanResponderCapture: (e) => {
        const typing = TextInput.State.currentlyFocusedInput();
        onField.current = typing != null && e.target === typing;
        return false;
      },
      // Asked as the finger moves, after whatever it's on (a row, a field) has had the chance to keep it.
      onMoveShouldSetPanResponder: (_e, g) => {
        if (onField.current || scrolled.current > 0 || !draggingDown(g)) return false;
        // While typing, a drag down puts the keyboard away first, and leaves what's typed as it is.
        if (latest.current.typing) {
          Keyboard.dismiss();
          return false;
        }
        return true;
      },
      onPanResponderGrant: () => drag.stopAnimation(),
      onPanResponderMove: (_e, g) => drag.setValue(Math.max(0, g.dy)),
      onPanResponderRelease: (_e, g) => {
        if (!closesAt(g.dy, g.vy, sheetHeight.current)) {
          back();
          return;
        }
        flung.current = true;
        latest.current.onClose();
        // One whose owner keeps it open (it's still saving, say) goes back up.
        setTimeout(() => {
          if (!latest.current.open) return;
          flung.current = false;
          back();
        }, 0);
      },
      onPanResponderTerminate: back,
      // A list inside it that starts scrolling takes the finger back.
      onPanResponderTerminationRequest: () => true,
    });
  });

  React.useEffect(() => {
    if (open) {
      dismissing.current = false;
      flung.current = false;
      scrolled.current = 0;
      drag.setValue(0);
      setMounted(true);
    }
    const animation = Animated.timing(progress, {
      toValue: open ? 1 : 0,
      duration: reduceMotion ? 0 : open ? 240 : 180,
      easing: open || flung.current ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start(({ finished }) => {
      if (!finished || open) return;
      setMounted(false);
      drag.setValue(0);
      if (Platform.OS === 'ios') dismissing.current = true;
      else closed.current?.();
    });
    return () => animation.stop();
  }, [open, progress, drag, reduceMotion]);

  // The scrim thins as the sheet is dragged down, so it's gone as the sheet is.
  const scrim = React.useMemo(
    () =>
      Animated.multiply(
        progress,
        drag.interpolate({ inputRange: [0, height], outputRange: [1, 0], extrapolate: 'clamp' }),
      ),
    [progress, drag, height],
  );
  const slide = React.useMemo(
    () =>
      Animated.add(
        progress.interpolate({ inputRange: [0, 1], outputRange: [height * 0.6, 0] }),
        drag,
      ),
    [progress, drag, height],
  );

  // The keyboard gone, a sheet that doesn't scroll shows from its top again.
  React.useEffect(() => {
    if (typing || scroll) return;
    scrolled.current = 0;
    list.current?.scrollTo({ y: 0, animated: true });
  }, [typing, scroll]);

  const onDismiss = () => {
    if (!dismissing.current) return;
    dismissing.current = false;
    closed.current?.();
  };

  const body = (
    <>
      {title ? <Text variant="sheetTitle">{title}</Text> : null}
      {description ? (
        typeof description === 'string' ? (
          <Text className="mt-1 text-sm leading-5 text-text-2">{description}</Text>
        ) : (
          description
        )
      ) : null}
      {children}
    </>
  );

  return (
    <Modal
      transparent
      visible={mounted}
      animationType="none"
      onRequestClose={onClose}
      onDismiss={onDismiss}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <Animated.View className="absolute inset-0 bg-scrim" style={{ opacity: scrim }}>
        <Pressable
          className="flex-1"
          accessibilityLabel="Close"
          accessibilityRole="button"
          onPress={onClose}
          testID={testID ? `${testID}-scrim` : undefined}
        />
      </Animated.View>
      {/* The sheet, and a toast shown while it's open; screen readers stay in here and skip the scrim. */}
      <View className="absolute inset-0" pointerEvents="box-none" accessibilityViewIsModal>
        <Animated.View
          testID={testID}
          className={cn(
            'absolute bottom-0 rounded-t-2xl bg-card px-4 pt-2.5',
            !sides && 'left-0 right-0',
            className,
          )}
          style={{
            ...sides,
            // Standing on the keyboard, it may reach up to just under the status bar.
            maxHeight: typing ? height - insets.top - 8 : height * 0.9,
            paddingBottom: (typing ? lift : Math.max(insets.bottom, 12)) + 12,
            boxShadow: shadows[theme].shadow3,
            transform: [{ translateY: slide }],
          }}
          onLayout={(e) => {
            sheetHeight.current = e.nativeEvent.layout.height;
          }}
          {...pan.panHandlers}
        >
          <View className="mb-3 h-1 w-10 self-center rounded-full bg-border-strong" />
          {/* Always the same scroll view, so a field keeps the keyboard as the sheet starts and stops scrolling. */}
          <ScrollView
            ref={list}
            bounces={false}
            scrollEnabled={!!scroll || typing}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            scrollEventThrottle={16}
            onScroll={(e) => {
              scrolled.current = e.nativeEvent.contentOffset.y;
            }}
            onLayout={() => {
              if (latest.current.typing) reveal();
            }}
            onContentSizeChange={(_w, h) => {
              contentHeight.current = h;
              if (latest.current.typing) reveal();
            }}
            testID={testID && scroll ? `${testID}-scroll` : undefined}
          >
            {body}
          </ScrollView>
        </Animated.View>
        <ToastLayer />
      </View>
    </Modal>
  );
}

export { Sheet };
