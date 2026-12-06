import * as React from 'react';
import { Dimensions, Keyboard, Platform, type KeyboardEvent } from 'react-native';

/**
 * How much of the screen a keyboard event says the keyboard covers, from the bottom: none once its frame is below the
 * screen, as it is on the way out. On Android the height leaves out the navigation bar, which the caller adds back.
 */
export function keyboardCover(e: KeyboardEvent): number {
  const { height, screenY } = e.endCoordinates;
  if (Platform.OS !== 'ios') return height;
  return Math.max(0, Math.min(height, Dimensions.get('screen').height - screenY));
}

/**
 * Hears the keyboard come up, go away and change size, with how much of the screen it covers each time.
 *
 * An iPhone's own keyboard says its size as it comes up. A keyboard from an app, such as the HandsFreeOS keyboard, often
 * doesn't: it comes up at one height and settles at its own a moment later, and that comes only as a change of frame
 * (the owner, 4 Dec: Ask HandsFreeOS left its box and its Confirm card under the HandsFreeOS keyboard). So on an iPhone
 * every show and every change counts, and the last one wins. Android says each new size as it shows.
 */
export function listenToKeyboard(
  heard: (cover: number, e: KeyboardEvent, shown: boolean) => void,
): () => void {
  const ios = Platform.OS === 'ios';
  // `shown`: the keyboard came up, or moved to another field, rather than only changing size.
  const showing = ios ? 'keyboardWillShow' : 'keyboardDidShow';
  const subs = [
    ...(ios
      ? ([
          'keyboardWillShow',
          'keyboardDidShow',
          'keyboardWillChangeFrame',
          'keyboardDidChangeFrame',
        ] as const)
      : (['keyboardDidShow'] as const)
    ).map((name) =>
      Keyboard.addListener(name, (e) => heard(keyboardCover(e), e, name === showing)),
    ),
    ...(ios
      ? (['keyboardWillHide', 'keyboardDidHide'] as const)
      : (['keyboardDidHide'] as const)
    ).map((name) => Keyboard.addListener(name, (e) => heard(0, e, false))),
  ];
  return () => subs.forEach((s) => s.remove());
}

/**
 * How much of the screen the keyboard covers, so the conversation lifts its composer above it. Android apps draw edge
 * to edge, so the window no longer shrinks for the keyboard; on an iPhone KeyboardAvoidingView left the box behind the
 * keyboard inside the screen's frame. Both phones measure it the same way here instead. On Android the height leaves out
 * the navigation bar, which the caller adds back. A sheet needs none of this: the kit's `Sheet` stands on the keyboard
 * itself, and padding its content by this height too would lift it twice.
 */
export function useKeyboardHeight(): number {
  const [height, setHeight] = React.useState(0);
  React.useEffect(() => listenToKeyboard((cover) => setHeight(cover)), []);
  return height;
}

/**
 * Below this much room over the keyboard, a full screen's notes above its list step out while typing, so the box stays
 * in sight (points; a folded iPhone Duo leaves about 375, an iPhone 17 Pro Max about 590). The owner, 6 Dec 2026, on a
 * conversation on the Duo: "the text doesnt go higher than the keyboard so you cant see what you are typing".
 */
export const TYPING_ROOM = 480;

/** Whether the keyboard is up and leaves less than `TYPING_ROOM` above it on a window this tall. */
export function shortWhileTyping(keyboard: number, windowHeight: number): boolean {
  return keyboard > 0 && windowHeight - keyboard < TYPING_ROOM;
}
