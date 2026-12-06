import { act, render } from '@testing-library/react-native';
import * as React from 'react';
import { Dimensions, Keyboard, Text, type EmitterSubscription } from 'react-native';

import { shortWhileTyping, useKeyboardHeight } from '@/components/shell/keyboard';

/**
 * How much of the screen the keyboard covers, as full screens lift their box by it. The owner, 4 Dec: in Ask
 * HandsFreeOS the HandsFreeOS keyboard hid the box and the Confirm card, because a keyboard from an app comes up at one
 * height and settles at its own a moment later, and only the first was heard.
 */

/** The keyboard's own events, caught as the hook listens for them, and sent as an iPhone sends them. */
function keyboard() {
  const heard: Record<string, ((e: unknown) => void)[]> = {};
  const spy = jest.spyOn(Keyboard, 'addListener').mockImplementation((name, fn) => {
    (heard[name] ??= []).push(fn as (e: unknown) => void);
    return {
      remove: () => {
        heard[name] = (heard[name] ?? []).filter((f) => f !== fn);
      },
    } as unknown as EmitterSubscription;
  });
  const bottom = Dimensions.get('screen').height;
  /** `top`: where the keyboard's frame starts, down from the top of the screen. */
  const send = async (name: string, height: number, top = bottom - height) => {
    await act(async () => {
      for (const fn of heard[name] ?? [])
        fn({
          duration: 250,
          easing: 'keyboard',
          endCoordinates: { height, width: 390, screenX: 0, screenY: top },
        });
    });
  };
  return { spy, send, bottom, listening: () => Object.values(heard).flat().length };
}

function Shows() {
  return <Text testID="height">{String(useKeyboardHeight())}</Text>;
}

describe('useKeyboardHeight', () => {
  it('follows a keyboard from an app as it settles at its own height', async () => {
    const k = keyboard();
    try {
      const view = await render(<Shows />);
      const height = () => view.getByTestId('height').props.children;
      // It comes up at the phone's usual height…
      await k.send('keyboardWillShow', 291);
      expect(height()).toBe('291');
      // …and the HandsFreeOS keyboard then grows to its own, said only as a change of frame.
      await k.send('keyboardWillChangeFrame', 382);
      expect(height()).toBe('382');
      await k.send('keyboardDidChangeFrame', 382);
      expect(height()).toBe('382');
      // On its way out its frame drops below the screen, whatever height it says.
      await k.send('keyboardWillChangeFrame', 382, k.bottom);
      expect(height()).toBe('0');
      await k.send('keyboardWillShow', 336);
      await k.send('keyboardWillHide', 336, k.bottom);
      expect(height()).toBe('0');
      await view.unmount();
      expect(k.listening()).toBe(0);
    } finally {
      k.spy.mockRestore();
    }
  });
});

describe('shortWhileTyping', () => {
  it('says a folded iPhone Duo is short with the keyboard up, a big iPhone isn’t, and neither is with it down', () => {
    expect(shortWhileTyping(303, 678)).toBe(true);
    expect(shortWhileTyping(346, 932)).toBe(false);
    expect(shortWhileTyping(0, 678)).toBe(false);
  });
});
