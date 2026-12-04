import * as React from 'react';
import type {
  FlatList,
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
} from 'react-native';

/** How close to the bottom still counts as reading the newest. */
const NEAR_END = 48;

type ScrollEvent = NativeSyntheticEvent<NativeScrollEvent>;

/**
 * Keeps the chat's newest message and card in view while the person is reading them, as a phone's own messages do: when
 * the keyboard comes up and the chat gets shorter, and as an answer or a card comes in under the last one. Someone
 * who has scrolled up to read is left where they are, and what was just above the box stays just above it (the owner,
 * 4 Dec: the Confirm card sat under the keyboard in Ask HandsFreeOS). Only the person's own finger decides whether
 * they're reading the newest, so the chat's own scrolling never talks it out of following. Spread `list` onto the list.
 */
export function useStayAtNewest<T>(ref: React.RefObject<FlatList<T> | null>) {
  const atEnd = React.useRef(true);
  const offset = React.useRef(0);
  const tall = React.useRef(0);
  // The person's finger is moving the chat, or it's still gliding from a flick.
  const finger = React.useRef(false);

  return React.useMemo(() => {
    const read = (e: ScrollEvent) => {
      const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
      offset.current = contentOffset.y;
      if (finger.current)
        atEnd.current = contentOffset.y + layoutMeasurement.height >= contentSize.height - NEAR_END;
    };
    const list = {
      onScroll: read,
      scrollEventThrottle: 32,
      onScrollBeginDrag: (e: ScrollEvent) => {
        finger.current = true;
        read(e);
      },
      onScrollEndDrag: (e: ScrollEvent) => {
        read(e);
        finger.current = false;
      },
      onMomentumScrollBegin: () => {
        finger.current = true;
      },
      onMomentumScrollEnd: (e: ScrollEvent) => {
        read(e);
        finger.current = false;
      },
      onLayout: (e: LayoutChangeEvent) => {
        const now = e.nativeEvent.layout.height;
        const shorter = tall.current - now;
        tall.current = now;
        if (atEnd.current) ref.current?.scrollToEnd({ animated: false });
        // Shorter while reading further up: what sat at the bottom moves up with it, rather than under the keyboard.
        else if (shorter > 0)
          ref.current?.scrollToOffset({ offset: offset.current + shorter, animated: false });
      },
      onContentSizeChange: () => {
        if (atEnd.current) ref.current?.scrollToEnd({ animated: false });
      },
    };
    /** A question just sent, or a chat just opened: the newest again, wherever the person was. */
    const toEnd = () => {
      atEnd.current = true;
      ref.current?.scrollToEnd({ animated: true });
    };
    return { list, toEnd };
  }, [ref]);
}
