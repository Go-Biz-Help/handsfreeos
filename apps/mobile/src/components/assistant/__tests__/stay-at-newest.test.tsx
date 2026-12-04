import { act, fireEvent, render } from '@testing-library/react-native';
import * as React from 'react';
import { FlatList, Text } from 'react-native';

import { useStayAtNewest } from '../stay-at-newest';

/**
 * The owner, 4 Dec: in Ask HandsFreeOS the Confirm card sat under the keyboard. The chat keeps its newest message and
 * card in view while they're being read, and leaves someone who has scrolled up where they are.
 */

const ROWS = ['Now create the flyer', 'I’ve set up the flyer again.', 'Make HandsFreeOS flyer?'];

function Chat({ onNewest }: { onNewest?: (toEnd: () => void) => void }) {
  const ref = React.useRef<FlatList<string>>(null);
  const newest = useStayAtNewest(ref);
  onNewest?.(newest.toEnd);
  return (
    <FlatList
      ref={ref}
      data={ROWS}
      keyExtractor={(row) => row}
      renderItem={({ item }) => <Text>{item}</Text>}
      testID="chat"
      {...newest.list}
    />
  );
}

/** A scroll of the chat to `y`, 1,000 points of chat in a window `tall` points high. */
const at = (y: number, tall = 600) => ({
  nativeEvent: {
    contentOffset: { x: 0, y },
    layoutMeasurement: { width: 390, height: tall },
    contentSize: { width: 390, height: 1000 },
  },
});
const layout = (height: number) => ({
  nativeEvent: { layout: { x: 0, y: 0, width: 390, height } },
});

describe('useStayAtNewest', () => {
  let toEnd: jest.SpyInstance;
  let toOffset: jest.SpyInstance;
  beforeEach(() => {
    toEnd = jest.spyOn(FlatList.prototype, 'scrollToEnd').mockImplementation(() => {});
    toOffset = jest.spyOn(FlatList.prototype, 'scrollToOffset').mockImplementation(() => {});
  });
  afterEach(() => {
    toEnd.mockRestore();
    toOffset.mockRestore();
  });

  it('keeps the newest card above the keyboard as the chat gets shorter, and as more comes in', async () => {
    const view = await render(<Chat />);
    const chat = view.getByTestId('chat');
    await fireEvent(chat, 'layout', layout(700));
    toEnd.mockClear();
    // The keyboard comes up: the chat is 300 points shorter, and the newest stays in view.
    await fireEvent(chat, 'layout', layout(400));
    expect(toEnd).toHaveBeenCalledWith({ animated: false });
    // A card comes in under the last answer.
    toEnd.mockClear();
    await fireEvent(chat, 'contentSizeChange', 390, 1200);
    expect(toEnd).toHaveBeenCalledWith({ animated: false });
  });

  it('leaves someone reading further up where they are, with what was at the bottom still showing', async () => {
    const view = await render(<Chat />);
    const chat = view.getByTestId('chat');
    await fireEvent(chat, 'layout', layout(600));
    // The person drags up to read an earlier answer.
    await fireEvent(chat, 'scrollBeginDrag', at(380));
    await fireEvent(chat, 'scroll', at(200));
    await fireEvent(chat, 'scrollEndDrag', at(100));
    toEnd.mockClear();
    // The chat's own scrolling (an answer streaming in) never pulls them down.
    await fireEvent(chat, 'contentSizeChange', 390, 1100);
    expect(toEnd).not.toHaveBeenCalled();
    // The keyboard comes up: the chat moves up by as much as it shrank, so nothing slides under the box.
    await fireEvent(chat, 'layout', layout(300));
    expect(toEnd).not.toHaveBeenCalled();
    expect(toOffset).toHaveBeenLastCalledWith({ offset: 400, animated: false });
  });

  it('follows again once they’re back at the bottom, or send a question', async () => {
    let jump = () => {};
    const view = await render(<Chat onNewest={(fn) => (jump = fn)} />);
    const chat = view.getByTestId('chat');
    await fireEvent(chat, 'layout', layout(600));
    await fireEvent(chat, 'scrollBeginDrag', at(300));
    await fireEvent(chat, 'scrollEndDrag', at(100));
    // Sent: the newest again, wherever they were.
    await act(async () => jump());
    expect(toEnd).toHaveBeenLastCalledWith({ animated: true });
    toEnd.mockClear();
    await fireEvent(chat, 'contentSizeChange', 390, 1100);
    expect(toEnd).toHaveBeenCalledWith({ animated: false });
    // Up again, then a flick back down to the bottom.
    await fireEvent(chat, 'scrollBeginDrag', at(300));
    await fireEvent(chat, 'scrollEndDrag', at(100));
    await fireEvent(chat, 'momentumScrollBegin', at(100));
    await fireEvent(chat, 'momentumScrollEnd', at(390));
    toEnd.mockClear();
    await fireEvent(chat, 'contentSizeChange', 390, 1200);
    expect(toEnd).toHaveBeenCalledWith({ animated: false });
  });
});
