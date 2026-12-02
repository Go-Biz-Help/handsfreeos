import { PAGE_DRAW_ACTION, wordsBoxes } from '@hfos/core/addons/design/phone';
import { DESIGN_WORDS as W } from '@hfos/core/addons/design/words';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as Sharing from 'expo-sharing';
import * as React from 'react';

import { change } from '@/changes';
import { toast } from '@/components/ui/toast';
import { openWebPath } from '@/home/open';
import { workerPost } from '@/lib/worker';

import { DesignScreen, DesignView } from '../design';
import { DesignsView, type DesignsData } from '../designs';
import { useDesignAnswer } from '../kit';
import { DesignMoreRow } from '../more';
import {
  ago,
  BACK,
  BODY,
  design,
  drawn,
  flyerDoc,
  FOOT,
  HEAD,
  id,
  NOW,
  PAGE,
  row,
  WS,
} from './mocks';

/**
 * Design Studio on the phone (docs/designstudio.md, "On the phone"): its one row in More, Designs with each design's
 * small picture, and one design: its page as the worker drew it, its other pages, Share, and its words, changed in
 * steps with Undo. Each says it needs signal when there's none.
 */

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn() },
  useLocalSearchParams: () => ({}),
}));
jest.mock('@powersync/react-native', () => ({
  ...jest.requireActual<object>('@powersync/common'),
  useQuery: jest.fn(() => ({ data: [], isLoading: false, isFetching: false })),
}));
jest.mock('@/changes', () => ({
  change: jest.fn(async () => ({ id: 'change-1', queued: false, output: {} })),
  ChangeError: class extends Error {},
}));
jest.mock('@/lib/worker', () => ({ workerPost: jest.fn() }));
jest.mock('@/home/open', () => ({ openWebPath: jest.fn() }));
jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn(async () => true),
  shareAsync: jest.fn(async () => undefined),
}));
jest.mock('@/components/shell/screen', () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  Screen: require('./mocks').TestScreen,
}));
jest.mock('../kit', () => ({
  ...jest.requireActual<object>('../kit'),
  useDesignContext: () => ({
    workspaceId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    timeZone: 'UTC',
    online: true,
  }),
  useDesignAnswer: jest.fn(),
}));

const show = jest.spyOn(toast, 'show');
const error = jest.spyOn(toast, 'error');

beforeEach(() => {
  jest.mocked(openWebPath).mockClear();
  jest.mocked(change).mockClear();
  jest.mocked(workerPost).mockReset();
  jest.mocked(Sharing.shareAsync).mockClear();
  jest.mocked(Sharing.isAvailableAsync).mockResolvedValue(true);
  show.mockClear();
  error.mockClear();
});

// A toast left up keeps its timer running past the test.
afterEach(() => toast.dismiss());

describe('its row in More', () => {
  it('opens Designs', async () => {
    await render(<DesignMoreRow workspaceId={WS} />);
    expect(screen.getByText(W.title)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('more-design-open'));
    expect(openWebPath).toHaveBeenCalledWith(`/app/w/${WS}/a/design`);
  });
});

describe('Designs', () => {
  const noop = () => undefined;
  const view = (
    data: DesignsData | null,
    over: Partial<React.ComponentProps<typeof DesignsView>> = {},
  ) => (
    <DesignsView
      data={data}
      error={null}
      loading={false}
      typed=""
      search=""
      timeZone="UTC"
      now={NOW}
      onType={noop}
      onOpen={noop}
      onMore={noop}
      onRetry={noop}
      {...over}
    />
  );

  it('lists each design with its small picture, its size and when it changed', async () => {
    const onOpen = jest.fn();
    const designs = [
      row(1, { name: 'Spring flyer' }),
      row(2, { name: 'Proof card', pages: 2, previewRevision: null, updatedAt: ago(3) }),
    ];
    await render(
      view({ designs, total: 2, pictures: { [id(1)]: 'data:image/jpeg;base64,AAAA' } }, { onOpen }),
    );
    expect(screen.getByText(W.phone.intro)).toBeTruthy();
    expect(screen.getByText('Spring flyer')).toBeTruthy();
    expect(screen.getByText('Changed an hour ago')).toBeTruthy();
    expect(screen.getByText('Flyer · 8.5 × 11 in · 2 pages')).toBeTruthy();
    expect(screen.getByText('Changed 3 minutes ago')).toBeTruthy();
    // One has its small picture; the other says to open it, which draws one.
    expect(screen.getAllByTestId('design-tile-picture')).toHaveLength(1);
    expect(screen.getByText(W.phone.noPicture)).toBeTruthy();
    // Everything matching is on screen, so there's no more to show.
    expect(screen.queryByTestId('design-more')).toBeNull();
    await fireEvent.press(screen.getByLabelText('Open Proof card'));
    expect(onOpen).toHaveBeenCalledWith(designs[1]);
  });

  it('offers more when there are more, and searches by name', async () => {
    const onMore = jest.fn();
    const onType = jest.fn();
    await render(view({ designs: [row(1)], total: 30, pictures: {} }, { onMore, onType }));
    await fireEvent.press(screen.getByTestId('design-more'));
    expect(onMore).toHaveBeenCalled();
    await fireEvent.changeText(screen.getByTestId('design-search'), 'card');
    expect(onType).toHaveBeenCalledWith('card');
  });

  it('says where designs are started when there are none, and when no name matches', async () => {
    const { rerender } = await render(view({ designs: [], total: 0, pictures: {} }));
    expect(screen.getByText(W.phone.emptyTitle)).toBeTruthy();
    expect(screen.getByText(W.phone.empty)).toBeTruthy();
    // With nothing to search, there's no search box.
    expect(screen.queryByTestId('design-search')).toBeNull();
    await rerender(view({ designs: [], total: 0, pictures: {} }, { typed: 'zzz', search: 'zzz' }));
    expect(screen.getByText(W.phone.noMatch('zzz'))).toBeTruthy();
    expect(screen.getByTestId('design-search')).toBeTruthy();
  });

  it('says it needs signal, with Try again', async () => {
    const onRetry = jest.fn();
    await render(view(null, { error: W.phone.needsSignal(W.title), onRetry }));
    expect(screen.getByText(W.phone.needsSignal(W.title))).toBeTruthy();
    await fireEvent.press(screen.getByTestId('design-retry'));
    expect(onRetry).toHaveBeenCalled();
  });
});

describe('one design', () => {
  const noop = () => undefined;
  const view = (over: Partial<React.ComponentProps<typeof DesignView>> = {}) => (
    <DesignView
      design={design()}
      error={null}
      loading={false}
      pageNo={1}
      picture={drawn()}
      pictureError={null}
      typed={{}}
      busy={null}
      online
      timeZone="UTC"
      now={NOW}
      onPage={noop}
      onType={noop}
      onSave={noop}
      onShare={noop}
      onRetry={noop}
      onRetryPicture={noop}
      {...over}
    />
  );

  it('shows the page as the worker drew it, and says so while it’s being drawn', async () => {
    const { rerender } = await render(view());
    expect(screen.getByTestId('screen-title').props.children).toBe('Spring flyer');
    expect(screen.getByLabelText('Spring flyer, page 1 of 2').props.source).toEqual({
      uri: 'data:image/jpeg;base64,AAAA',
    });
    expect(screen.getByText('Changed an hour ago by Chris')).toBeTruthy();
    await rerender(view({ picture: null }));
    expect(screen.getByText(W.phone.drawing)).toBeTruthy();
    // A page that couldn't be drawn says why, and can be tried again.
    const onRetryPicture = jest.fn();
    await rerender(view({ picture: null, pictureError: 'It couldn’t be drawn.', onRetryPicture }));
    await fireEvent.press(screen.getByTestId('design-page-retry'));
    expect(onRetryPicture).toHaveBeenCalled();
  });

  it('turns its pages, and has none to turn with one page', async () => {
    const onPage = jest.fn();
    const { rerender } = await render(view({ onPage }));
    expect(screen.getByText('Page 1 of 2')).toBeTruthy();
    expect(screen.getByTestId('design-page-before').props.accessibilityState?.disabled).toBe(true);
    await fireEvent.press(screen.getByTestId('design-page-next'));
    expect(onPage).toHaveBeenCalledWith(2);
    // Sharing says it's this page that goes.
    expect(screen.getByText(W.phone.sharePage)).toBeTruthy();
    const one = flyerDoc();
    await rerender(view({ design: design({ pages: 1, doc: { ...one, pages: [one.pages[0]!] } }) }));
    expect(screen.queryByTestId('design-pager')).toBeNull();
    expect(screen.getByText(W.phone.share)).toBeTruthy();
  });

  it('lists the page’s words as they’re read, a locked box only to read', async () => {
    await render(view());
    const order = screen.getAllByTestId(/^design-words-input-/).map((n) => n.props.value);
    expect(order).toEqual(['Spring sale', 'Free estimates', 'License 12345']);
    expect(screen.getByText(W.phone.words.kinds.heading)).toBeTruthy();
    expect(screen.getByTestId(`design-words-input-${FOOT}`).props.editable).toBe(false);
    expect(screen.getByText(W.phone.words.locked)).toBeTruthy();
    // Nothing's been typed, so there's nothing to save.
    expect(screen.getByTestId('design-words-save').props.accessibilityState?.disabled).toBe(true);
  });

  it('saves what was typed on every page, and not an empty box', async () => {
    const onType = jest.fn();
    const onSave = jest.fn();
    const { rerender } = await render(view({ onType, onSave }));
    await fireEvent.changeText(screen.getByTestId(`design-words-input-${HEAD}`), 'Summer sale');
    expect(onType).toHaveBeenCalledWith(HEAD, 'Summer sale');
    // Words typed on the second page still count while the first is on screen.
    await rerender(view({ onSave, typed: { [BACK]: 'Thanks a lot' } }));
    await fireEvent.press(screen.getByTestId('design-words-save'));
    const all = flyerDoc().pages.flatMap((_, i) => wordsBoxes(flyerDoc(), i, PAGE));
    expect(onSave).toHaveBeenCalledWith(all);
    await rerender(view({ onSave, typed: { [BODY]: '  ' } }));
    expect(screen.getByText(W.phone.words.empty)).toBeTruthy();
    expect(screen.getByTestId('design-words-save').props.accessibilityState?.disabled).toBe(true);
  });

  it('says so when a page has no words', async () => {
    const doc = flyerDoc();
    await render(
      view({ design: design({ doc: { ...doc, pages: [{ ...doc.pages[0]!, layers: [] }] } }) }),
    );
    expect(screen.getByText(W.phone.words.none)).toBeTruthy();
    expect(screen.queryByTestId('design-words-save')).toBeNull();
  });

  it('says it needs signal when the design couldn’t be read', async () => {
    await render(view({ design: null, error: W.phone.needsSignal(W.title) }));
    expect(screen.getByText(W.phone.needsSignal(W.title))).toBeTruthy();
    expect(screen.queryByTestId('design-share')).toBeNull();
  });
});

describe('one design, with HandsFreeOS behind it', () => {
  const reload = jest.fn();
  const answers = (page = drawn()) =>
    jest.mocked(useDesignAnswer).mockImplementation(((_load: unknown, key: string) => ({
      data: key.startsWith('design-page:') ? page : design(),
      loading: false,
      error: null,
      at: NOW,
      reload,
    })) as never);

  beforeEach(() => reload.mockClear());

  it('changes the words in steps, and Undo puts them back', async () => {
    answers();
    await render(<DesignScreen designId={id(1)} />);
    await fireEvent.changeText(screen.getByTestId(`design-words-input-${HEAD}`), 'Summer sale');
    await fireEvent.press(screen.getByTestId('design-words-save'));
    await waitFor(() => expect(show).toHaveBeenCalled());
    expect(change).toHaveBeenCalledWith('design.design.change', {
      workspaceId: WS,
      designId: id(1),
      steps: [{ do: 'change', thingId: HEAD, text: 'Summer sale' }],
    });
    expect(reload).toHaveBeenCalled();
    const [said, options] = show.mock.calls[0]!;
    expect(said).toBe(W.phone.words.saved(1));
    expect(options?.action?.label).toBe(W.phone.words.undo);
    await act(async () => options!.action!.onPress());
    await waitFor(() => expect(show).toHaveBeenLastCalledWith(W.phone.words.undone));
    expect(change).toHaveBeenLastCalledWith('design.design.change', {
      workspaceId: WS,
      designId: id(1),
      steps: [{ do: 'change', thingId: HEAD, text: 'Spring sale' }],
    });
  });

  it('says why when a change is refused, and shows the design as it is now', async () => {
    answers();
    jest.mocked(change).mockRejectedValueOnce(new Error('boom'));
    await render(<DesignScreen designId={id(1)} />);
    await fireEvent.changeText(screen.getByTestId(`design-words-input-${BODY}`), 'Free quotes');
    await fireEvent.press(screen.getByTestId('design-words-save'));
    await waitFor(() => expect(error).toHaveBeenCalled());
    expect(show).not.toHaveBeenCalledWith(W.phone.words.saved(1), expect.anything());
    expect(reload).toHaveBeenCalled();
  });

  it('shares the page on screen as a sharper picture', async () => {
    answers();
    jest
      .mocked(workerPost)
      .mockResolvedValue(drawn({ mimeType: 'image/png', fileName: 'Spring flyer 1.png' }));
    await render(<DesignScreen designId={id(1)} page="1" />);
    await fireEvent.press(screen.getByTestId('design-share'));
    await waitFor(() => expect(Sharing.shareAsync).toHaveBeenCalled());
    expect(workerPost).toHaveBeenCalledWith(`/v1/addons/design/actions/${PAGE_DRAW_ACTION}`, {
      workspaceId: WS,
      input: { designId: id(1), page: 1, for: 'share' },
    });
    const [uri, options] = jest.mocked(Sharing.shareAsync).mock.calls[0]!;
    expect(uri).toContain('Spring flyer 1.png');
    expect(options).toMatchObject({ mimeType: 'image/png', UTI: 'public.png' });
  });

  it('says what to do on a phone that can’t share files', async () => {
    answers();
    jest.mocked(workerPost).mockResolvedValue(drawn());
    jest.mocked(Sharing.isAvailableAsync).mockResolvedValue(false);
    await render(<DesignScreen designId={id(1)} />);
    await fireEvent.press(screen.getByTestId('design-share'));
    await waitFor(() => expect(error).toHaveBeenCalledWith(W.phone.noSharing));
    expect(Sharing.shareAsync).not.toHaveBeenCalled();
  });
});
