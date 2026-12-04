import { fmtDateLong } from '@hfos/core';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import type { PictureWords } from '@hfos/core/addons/socialcontent/picture-look';
import type { Creator, Post } from '@hfos/core/addons/socialcontent/shapes';
import * as React from 'react';

import { change } from '@/changes';
import { toast } from '@/components/ui/toast';
import { openWebPath } from '@/home/open';
import { workerPost } from '@/lib/worker';

import { CalendarBody, type WriteOutcome } from '../calendar';
import { CreatorsBody, creatorsActions, type CreatorsActions } from '../creators';
import { pageDetail, SocialcontentHomeBody } from '../home';
import { IdeasBody } from '../ideas';
import { SocialcontentMoreRow } from '../more';
import { draftOf, PostBody, saveInput, type PostActions, type PostDraft } from '../own-post';
import { PlaybookBody } from '../playbook';
import { SettingsBody, settingsActions, type SettingsActions } from '../settings';
import { StandoutsBody } from '../standouts';
import {
  ago,
  calendarView,
  content,
  creator,
  id,
  idea,
  ME,
  niche,
  NOW,
  overview,
  playbook,
  post,
  setupFacts,
  work,
  WS,
} from './mocks';

/**
 * AI Social Media Content Creator on the phone (docs/socialcontent.md, parts 5 and 12): its one row in More, its first
 * screen listing its pages, Creators (what it's doing, niches, the three lists and a creator's posts), Standouts with
 * their filters, the Playbook, Ideas, the Calendar and one of its posts, and Settings, where watching videos asks again
 * before it's turned on. Each says it needs signal when there's none.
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
jest.mock('@/lib/worker', () => ({ workerPost: jest.fn(async () => ({ added: 2 })) }));
jest.mock('@/home/open', () => ({ openWebPath: jest.fn() }));
jest.mock('expo-linking', () => ({ openURL: jest.fn(async () => true) }));
jest.mock('@/inbox/storage', () => ({
  signedUrl: jest.fn(async () => 'https://storage.test/picture.jpg'),
}));
jest.mock('@/components/shell/screen', () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  Screen: require('./mocks').TestScreen,
}));

beforeEach(() => {
  jest.mocked(openWebPath).mockClear();
  jest.mocked(change).mockClear();
  jest.mocked(workerPost).mockClear();
});

function creatorsActionsMock(): jest.Mocked<CreatorsActions> {
  return {
    findNow: jest.fn(),
    suggestNiches: jest.fn(),
    addNiche: jest.fn(async (_name: string) => true),
    decideNiche: jest.fn(),
    addCreator: jest.fn(async (_link: string) => true),
    decideCreator: jest.fn(),
    readAgain: jest.fn(),
    posts: jest.fn(async (_creator: Creator): Promise<readonly Post[] | null> => [post(10)]),
    openSettings: jest.fn(),
    openFix: jest.fn(),
  };
}

describe('its row in More and its first screen', () => {
  it('has one row in More, opening the add-on’s first screen', async () => {
    await render(<SocialcontentMoreRow workspaceId={WS} />);
    expect(screen.getByText('AI Social Media Content Creator')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('more-socialcontent-open'));
    expect(openWebPath).toHaveBeenCalledWith(`/app/w/${WS}/a/socialcontent`);
  });

  it('lists its six pages with their counts, and opens each', async () => {
    const onOpen = jest.fn();
    await render(<SocialcontentHomeBody overview={overview()} onOpen={onOpen} />);
    for (const page of ['creators', 'standouts', 'playbook', 'ideas', 'calendar', 'settings'])
      expect(screen.getByTestId(`socialcontent-open-${page}`)).toBeTruthy();
    expect(screen.getByText('1 creator studied · 2 to tick')).toBeTruthy();
    expect(screen.getByText('4 standouts')).toBeTruthy();
    expect(screen.queryByTestId('socialcontent-home-needs-reader')).toBeNull();
    expect(screen.getByText('Your own posts, two weeks ahead, and how they did')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('socialcontent-open-standouts'));
    expect(onOpen).toHaveBeenCalledWith('standouts');
    await fireEvent.press(screen.getByTestId('socialcontent-open-calendar'));
    expect(onOpen).toHaveBeenCalledWith('calendar');
  });

  it('still lists the pages with no signal, and says when no computer reads', async () => {
    expect(pageDetail('creators', null)).toBe('Your niches, and the creators found in them');
    await render(
      <SocialcontentHomeBody
        overview={overview({
          settings: { ...overview().settings, readerUserId: null, readerName: null },
        })}
        onOpen={jest.fn()}
      />,
    );
    expect(screen.getByTestId('socialcontent-home-needs-reader')).toHaveTextContent(
      /No computer reads the networks yet/,
    );
  });
});

describe('Creators', () => {
  const data = {
    overview: overview({
      work: [
        work(70, {
          state: 'taken',
          takenAt: ago(3),
          progress: { now: 'Searching Instagram for #crm', searched: ['#crm'], searches: 4 },
        }),
        work(71, {
          state: 'done',
          finishedAt: ago(30),
          progress: { profiles: 12, suggested: 3, didntFit: 9 },
        }),
      ],
      counts: { suggested: 2, studying: 1, skipped: 0, standouts: 4, waiting: 2 },
    }),
    niches: [
      niche(1, { name: 'CRM software', own: true, state: 'picked' }),
      niche(2, { name: 'Sales automation' }),
    ],
    creators: [
      creator(1),
      creator(2),
      creator(3, {
        state: 'studying',
        postsReadAt: ago(60),
        postsCount: 40,
        standoutsCount: 4,
      }),
    ],
  };
  const body = (props: Partial<React.ComponentProps<typeof CreatorsBody>> = {}) => (
    <CreatorsBody
      data={data}
      error={null}
      online
      busy={null}
      now={NOW}
      onRetry={jest.fn()}
      actions={creatorsActionsMock()}
      {...props}
    />
  );

  it('says what the reading computer is doing now and did lately', async () => {
    await render(body());
    expect(screen.getByTestId('socialcontent-reader')).toHaveTextContent(
      'Reading on Chris’s computer · checked in 2 minutes ago · extension 0.128.2',
    );
    expect(screen.getByTestId(`socialcontent-now-${id(70)}`)).toHaveTextContent(
      /Find creators for “CRM software” on Instagram.*Searching Instagram for #crm.*Searched 1 of 4: #crm/,
    );
    expect(screen.getByText('1 more thing waiting')).toBeTruthy();
    expect(screen.getByTestId(`socialcontent-lately-${id(71)}`)).toHaveTextContent(
      /Done · 30 minutes ago.*Read 12 profiles.*3 suggested, 9 didn’t fit/,
    );
  });

  it('shows how setting up on its own stands, and opens what writing waits on (decision 32)', async () => {
    const actions = creatorsActionsMock();
    await render(
      body({ actions, data: { ...data, overview: { ...data.overview, setup: setupFacts() } } }),
    );
    expect(screen.getByTestId('socialcontent-setup-niches')).toHaveTextContent(
      'Niches3 niches ticked to search.',
    );
    expect(screen.getByTestId('socialcontent-setup-pick')).toHaveTextContent(
      /Picking the best 10\s*Instagram 4 of 10\. More after the next search\./,
    );
    expect(screen.getByTestId('socialcontent-setup-write')).toHaveTextContent(
      /For your posts and messages in Settings → Main offer: 8 of 11 lists filled/,
    );
    await fireEvent.press(screen.getByTestId('socialcontent-setup-fix-write'));
    expect(actions.openFix).toHaveBeenCalledWith('main-offer-lists');
  });

  it('hides setting up once every step is done', async () => {
    const done = setupFacts({
      networks: [{ network: 'instagram', studying: 10, byAi: 8, pickable: 3 }],
      noted: 6,
      playbookAt: ago(600),
      filledAt: ago(60),
      listsFilled: 11,
    });
    await render(body({ data: { ...data, overview: { ...data.overview, setup: done } } }));
    expect(screen.queryByTestId('socialcontent-setup')).toBeNull();
  });

  it('says which creators the AI picked, how close they are and how their posts do', async () => {
    const picked = creator(4, {
      state: 'studying',
      pickedBy: 'ai',
      match: 8,
      matchWhy: 'Posts CRM tips for contractors.',
      engagement: 0.031,
    });
    await render(body({ data: { ...data, creators: [...data.creators, picked] } }));
    await fireEvent.press(screen.getByTestId('socialcontent-tab-studying'));
    const card = screen.getByTestId('socialcontent-creator-creator_4');
    expect(card).toHaveTextContent(/Picked by the AI/);
    expect(within(card).getByTestId('socialcontent-creator-match')).toHaveTextContent(
      '8 of 10 close: Posts CRM tips for contractors. · 3.1% likes and comments for their followers',
    );
  });

  it('opens on Suggested, and ticks, skips and studies creators', async () => {
    const actions = creatorsActionsMock();
    await render(body({ actions }));
    expect(screen.getByTestId('socialcontent-tab-suggested')).toHaveTextContent('Suggested (2)');
    const first = screen.getByTestId('socialcontent-creator-creator_1');
    expect(first).toHaveTextContent(/Posts short tips about sales follow-ups/);
    await fireEvent.press(within(first).getByTestId('socialcontent-creator-study'));
    expect(actions.decideCreator).toHaveBeenCalledWith(data.creators[0], true);
    await fireEvent.press(
      within(screen.getByTestId('socialcontent-creator-creator_2')).getByTestId(
        'socialcontent-creator-skip',
      ),
    );
    expect(actions.decideCreator).toHaveBeenLastCalledWith(data.creators[1], false);
  });

  it('shows a studied creator’s posts in a sheet, with how far past their normal each did', async () => {
    const actions = creatorsActionsMock();
    await render(body({ actions }));
    await fireEvent.press(screen.getByTestId('socialcontent-tab-studying'));
    const studied = screen.getByTestId('socialcontent-creator-creator_3');
    expect(within(studied).getByTestId('socialcontent-creator-read')).toHaveTextContent(
      '40 posts read · 4 standouts · read today',
    );
    await fireEvent.press(within(studied).getByTestId('socialcontent-creator-read-again'));
    expect(actions.readAgain).toHaveBeenCalledWith(data.creators[2]);
    await fireEvent.press(within(studied).getByTestId('socialcontent-creator-posts'));
    expect(actions.posts).toHaveBeenCalledWith(data.creators[2]);
    await waitFor(() => expect(screen.getByTestId('socialcontent-post-code10')).toBeTruthy());
    const card = screen.getByTestId('socialcontent-post-code10');
    expect(within(card).getByTestId('post-views')).toHaveTextContent(
      '31,000 views · 3.1 times their normal',
    );
    expect(card).toHaveTextContent(/Standout · On views/);
    expect(within(card).getByTestId('socialcontent-notes-code10')).toHaveTextContent(
      /A question in the first line stops the scroll/,
    );
  });

  it('suggests, adds, searches and skips niches', async () => {
    const actions = creatorsActionsMock();
    await render(body({ actions }));
    const niches = screen.getByTestId('socialcontent-niches');
    expect(niches).toHaveTextContent(/Your niche.*CRM software.*Similar niches.*Sales automation/);
    await fireEvent.press(within(niches).getByTestId('socialcontent-suggest-niches'));
    expect(actions.suggestNiches).toHaveBeenCalled();
    const [own, similar] = within(niches).getAllByTestId('socialcontent-niche');
    expect(within(own!).queryByTestId('socialcontent-niche-pick')).toBeNull();
    await fireEvent.press(within(similar!).getByTestId('socialcontent-niche-pick'));
    expect(actions.decideNiche).toHaveBeenCalledWith(data.niches[1], 'picked');
    await fireEvent.changeText(screen.getByTestId('socialcontent-add-niche'), 'Real estate tech');
    await fireEvent.press(screen.getByTestId('socialcontent-add-niche-go'));
    expect(actions.addNiche).toHaveBeenCalledWith('Real estate tech');
  });

  it('adds a creator from a link, then shows who’s studied', async () => {
    const actions = creatorsActionsMock();
    await render(body({ actions }));
    await fireEvent.changeText(
      screen.getByTestId('socialcontent-add-link'),
      ' https://www.instagram.com/newone/ ',
    );
    await fireEvent.press(screen.getByTestId('socialcontent-add-link-go'));
    expect(actions.addCreator).toHaveBeenCalledWith('https://www.instagram.com/newone/');
    await waitFor(() => expect(screen.getByTestId('socialcontent-creator-creator_3')).toBeTruthy());
  });

  it('can’t press anything with no signal, and says when nobody reads', async () => {
    await render(
      body({
        online: false,
        data: {
          ...data,
          overview: overview({
            settings: { ...overview().settings, readerUserId: null, readerName: null },
          }),
        },
      }),
    );
    expect(screen.getByTestId('socialcontent-find')).toBeDisabled();
    expect(screen.getByTestId('socialcontent-needs-reader')).toBeTruthy();
    expect(screen.queryByTestId('socialcontent-activity')).toBeNull();
  });

  it('says it needs signal with none, with Try again', async () => {
    const onRetry = jest.fn();
    await render(
      body({
        data: null,
        error: 'Creators needs signal. Try again when you’re back online.',
        onRetry,
      }),
    );
    expect(screen.getByTestId('socialcontent-creators-needs-signal')).toHaveTextContent(
      /Creators needs signal/,
    );
    await fireEvent.press(screen.getByTestId('socialcontent-retry'));
    expect(onRetry).toHaveBeenCalled();
  });

  it('sends each press as its command, or the worker’s action, and says how it went', async () => {
    const act = jest.fn(async (_key: string, run: () => Promise<unknown>, _done?: unknown) =>
      run(),
    );
    jest.mocked(change).mockResolvedValueOnce({
      id: 'c',
      queued: false,
      output: { networks: ['instagram'], niches: 2 },
    } as never);
    const actions = creatorsActions(WS, act as never);
    actions.findNow();
    await waitFor(() =>
      expect(change).toHaveBeenCalledWith('socialcontent.find.now', { workspaceId: WS }),
    );
    expect(act.mock.calls[0]![0]).toBe('find');
    const done = act.mock.calls[0]![2] as unknown as (out: unknown) => string;
    expect(done({ networks: ['instagram'], niches: 2 })).toBe(
      'Looking for creators on Instagram in 2 niches. Your reading computer works on it while Chrome is open.',
    );
    actions.suggestNiches();
    await waitFor(() =>
      expect(workerPost).toHaveBeenCalledWith(
        '/v1/addons/socialcontent/actions/socialcontent.niches.suggest',
        { workspaceId: WS, input: {} },
      ),
    );
    actions.decideCreator(creator(4), true);
    await waitFor(() =>
      expect(change).toHaveBeenCalledWith('socialcontent.creator.decide', {
        workspaceId: WS,
        creatorId: id(4),
        study: true,
      }),
    );
  });
});

describe('Standouts', () => {
  const studied = [
    creator(1, { state: 'studying' }),
    creator(2, { state: 'studying', network: 'linkedin', handle: 'li_two', shown: 'li_two' }),
  ];
  const body = (props: Partial<React.ComponentProps<typeof StandoutsBody>> = {}) => (
    <StandoutsBody
      data={{ posts: [post(1), post(2)], more: true, creators: studied }}
      error={null}
      online
      network={null}
      creatorId={null}
      loadingMore={false}
      onRetry={jest.fn()}
      onNetwork={jest.fn()}
      onCreator={jest.fn()}
      onMore={jest.fn()}
      {...props}
    />
  );

  it('lists the standouts, newest first, and shows more', async () => {
    const onMore = jest.fn();
    await render(body({ onMore }));
    expect(screen.getByTestId('socialcontent-post-code1')).toHaveTextContent(
      /Creator 1 · @creator_1 · Instagram · Video/,
    );
    await fireEvent.press(screen.getByTestId('socialcontent-standouts-more'));
    expect(onMore).toHaveBeenCalled();
  });

  it('keeps to a network, or to one creator picked from a sheet', async () => {
    const onNetwork = jest.fn();
    const onCreator = jest.fn();
    await render(body({ onNetwork, onCreator }));
    await fireEvent.press(screen.getByTestId('socialcontent-standouts-network-linkedin'));
    expect(onNetwork).toHaveBeenCalledWith('linkedin');
    await fireEvent.press(screen.getByTestId('socialcontent-standouts-creator'));
    await fireEvent.press(screen.getByTestId('socialcontent-standouts-pick-li_two'));
    expect(onCreator).toHaveBeenCalledWith(id(2));
  });

  it('says when there are none yet', async () => {
    await render(body({ data: { posts: [], more: false, creators: [] } }));
    expect(screen.getByTestId('socialcontent-standouts-none')).toHaveTextContent(
      /No standouts yet/,
    );
    expect(screen.queryByTestId('socialcontent-standouts-creator')).toBeNull();
  });
});

describe('the Playbook', () => {
  const examples = [
    {
      id: id(50),
      link: 'https://www.instagram.com/p/x/',
      network: 'instagram' as const,
      kind: 'video' as const,
      creatorShown: '@creator_1',
    },
  ];

  it('shows the summary, when it was written, and each thing to do with its standouts', async () => {
    const onWrite = jest.fn();
    await render(
      <PlaybookBody
        data={{ playbook: playbook(), examples }}
        error={null}
        online
        writing={false}
        onRetry={jest.fn()}
        onWrite={onWrite}
      />,
    );
    expect(screen.getByText('Short videos that open with a question do best.')).toBeTruthy();
    expect(screen.getByTestId('socialcontent-playbook-when')).toHaveTextContent(
      'Written 2 days ago from 4 standouts. 2 standouts noted since.',
    );
    expect(screen.getByTestId('socialcontent-playbook-section')).toHaveTextContent(
      /Hooks.*Open with a question.*It stops the scroll.*From.*@creator_1 · Video/,
    );
    await fireEvent.press(screen.getByTestId('socialcontent-playbook-write'));
    expect(onWrite).toHaveBeenCalled();
  });

  it('says there’s none yet, with nothing to write it from', async () => {
    await render(
      <PlaybookBody
        data={{
          playbook: playbook({ sections: [], writtenAt: null, noted: 0, standouts: 0 }),
          examples: [],
        }}
        error={null}
        online
        writing={false}
        onRetry={jest.fn()}
        onWrite={jest.fn()}
      />,
    );
    expect(screen.getByTestId('socialcontent-playbook-none')).toBeTruthy();
    expect(screen.queryByTestId('socialcontent-playbook-write')).toBeNull();
  });

  it('shows Your link at the top, and lets an owner save it and pick where it goes (the owner, 24 Nov)', async () => {
    const onRetry = jest.fn();
    const saved = {
      id: 'c',
      queued: false,
      output: { link: 'https://pipedreams.example/book', places: {}, carried: 2 },
    } as never;
    jest.mocked(change).mockResolvedValueOnce(saved).mockResolvedValueOnce(saved);
    await render(
      <PlaybookBody
        workspaceId={WS}
        data={{ playbook: playbook(), examples: [], link: null, mayManage: true }}
        error={null}
        online
        writing={false}
        onRetry={onRetry}
        onWrite={jest.fn()}
      />,
    );
    expect(screen.getByTestId('socialcontent-link')).toHaveTextContent(/Your link/);
    // Instagram's in the bio until picked; elsewhere in the post.
    expect(screen.getByTestId('socialcontent-link-instagram-bio')).toBeTruthy();
    await fireEvent.changeText(
      screen.getByTestId('socialcontent-link-input'),
      ' pipedreams.example/book ',
    );
    await fireEvent.press(screen.getByTestId('socialcontent-link-save'));
    await waitFor(() =>
      expect(change).toHaveBeenCalledWith('socialcontent.link.save', {
        workspaceId: WS,
        link: 'pipedreams.example/book',
      }),
    );
    await waitFor(() => expect(onRetry).toHaveBeenCalled());
    await fireEvent.press(screen.getByTestId('socialcontent-link-facebook-comment'));
    await waitFor(() =>
      expect(change).toHaveBeenCalledWith('socialcontent.link.save', {
        workspaceId: WS,
        places: { facebook: 'comment' },
      }),
    );
  });

  it('shows Your link to the team, for only owners and admins to change', async () => {
    await render(
      <PlaybookBody
        workspaceId={WS}
        data={{
          playbook: playbook(),
          examples: [],
          link: 'https://pipedreams.example/book',
          mayManage: false,
        }}
        error={null}
        online
        writing={false}
        onRetry={jest.fn()}
        onWrite={jest.fn()}
      />,
    );
    expect(screen.getByTestId('socialcontent-link-input')).toHaveProp(
      'value',
      'https://pipedreams.example/book',
    );
    expect(screen.getByTestId('socialcontent-link-input')).toHaveProp('editable', false);
    expect(screen.queryByTestId('socialcontent-link-remove')).toBeTruthy();
    expect(screen.getByTestId('socialcontent-link')).toHaveTextContent(
      /Only an owner or admin can change it/,
    );
  });
});

describe('Ideas', () => {
  it('opens on New, and saves, uses or skips an idea', async () => {
    const onDecide = jest.fn();
    const ideas = [idea(1), idea(2, { state: 'saved' })];
    await render(
      <IdeasBody
        data={{ ideas, examples: [], hasPlaybook: true }}
        error={null}
        online
        busy={null}
        onRetry={jest.fn()}
        onGet={jest.fn()}
        onDecide={onDecide}
      />,
    );
    expect(screen.getByTestId('socialcontent-ideas-tab-new')).toHaveTextContent('New (1)');
    const card = screen.getByTestId(`socialcontent-idea-${id(1)}`);
    expect(card).toHaveTextContent(/Idea 1.*Hook: “Still chasing leads by hand\?”/);
    await fireEvent.press(within(card).getByTestId('socialcontent-idea-saved'));
    expect(onDecide).toHaveBeenCalledWith(ideas[0], 'saved');
    await fireEvent.press(screen.getByTestId('socialcontent-ideas-tab-saved'));
    const saved = screen.getByTestId(`socialcontent-idea-${id(2)}`);
    expect(within(saved).queryByTestId('socialcontent-idea-saved')).toBeNull();
    await fireEvent.press(within(saved).getByTestId('socialcontent-idea-used'));
    expect(onDecide).toHaveBeenLastCalledWith(ideas[1], 'used');
  });

  it('says ideas come from the Playbook while there isn’t one', async () => {
    await render(
      <IdeasBody
        data={{ ideas: [], examples: [], hasPlaybook: false }}
        error={null}
        online
        busy={null}
        onRetry={jest.fn()}
        onGet={jest.fn()}
        onDecide={jest.fn()}
      />,
    );
    expect(screen.getByTestId('socialcontent-ideas-none')).toHaveTextContent(
      /Ideas come from the Playbook/,
    );
    expect(screen.queryByTestId('socialcontent-ideas-get')).toBeNull();
  });

  it('gets no ideas until the main offer is live (pick 7b)', async () => {
    await render(
      <IdeasBody
        data={{ ideas: [], examples: [], hasPlaybook: true, offerLive: false }}
        error={null}
        online
        busy={null}
        onRetry={jest.fn()}
        onGet={jest.fn()}
        onDecide={jest.fn()}
      />,
    );
    expect(screen.getByTestId('socialcontent-offer-not-live')).toBeTruthy();
    expect(screen.queryByTestId('socialcontent-ideas-get')).toBeNull();
  });
});

describe('Settings', () => {
  function settingsActionsMock(): jest.Mocked<SettingsActions> {
    return {
      setNetwork: jest.fn(),
      readOnMine: jest.fn(),
      stopReading: jest.fn(),
      watch: jest.fn(),
      tryWatching: jest.fn(),
      stop: jest.fn(),
      setPlan: jest.fn(),
      previewReshuffle: jest.fn().mockResolvedValue(null),
      reshuffle: jest.fn(),
      autoFill: jest.fn(),
      autoPick: jest.fn(),
      reviewPosts: jest.fn(),
      pictureLook: jest.fn(),
    };
  }
  const body = (props: Partial<React.ComponentProps<typeof SettingsBody>> = {}) => (
    <SettingsBody
      overview={overview({
        work: [work(80, { state: 'waiting' }), work(81, { state: 'done', finishedAt: ago(5) })],
      })}
      error={null}
      online
      busy={null}
      onRetry={jest.fn()}
      actions={settingsActionsMock()}
      {...props}
    />
  );

  it('asks again, saying it uses a lot more AI, before watching videos is turned on', async () => {
    const actions = settingsActionsMock();
    await render(body({ actions }));
    await fireEvent.press(screen.getByTestId('socialcontent-watch-on'));
    expect(actions.watch).not.toHaveBeenCalled();
    expect(screen.getByTestId('socialcontent-watch-sheet')).toHaveTextContent(
      /Turn on watching videos\?.*about 10 to 20 times as much/,
    );
    await fireEvent.press(screen.getByTestId('socialcontent-watch-yes'));
    expect(actions.watch).toHaveBeenCalledWith(true);
  });

  it('turns watching off straight away, and tries it on a few videos', async () => {
    const actions = settingsActionsMock();
    await render(
      body({
        actions,
        overview: overview({ settings: { ...overview().settings, watchVideos: true } }),
      }),
    );
    await fireEvent.press(screen.getByTestId('socialcontent-watch-on'));
    expect(actions.watch).toHaveBeenCalledWith(false);
    await fireEvent.press(screen.getByTestId('socialcontent-watch-try'));
    expect(actions.tryWatching).toHaveBeenCalled();
  });

  it('turns a network on, never the last one off, and stops waiting work', async () => {
    const actions = settingsActionsMock();
    await render(body({ actions }));
    expect(screen.getByTestId('socialcontent-network-instagram')).toBeDisabled();
    expect(screen.getByTestId('socialcontent-network-tiktok')).toBeDisabled();
    await fireEvent.press(screen.getByTestId('socialcontent-network-facebook'));
    expect(actions.setNetwork).toHaveBeenCalledWith('facebook', true);
    const waiting = screen.getByTestId(`socialcontent-work-${id(80)}`);
    await fireEvent.press(within(waiting).getByTestId('socialcontent-work-stop'));
    expect(actions.stop).toHaveBeenCalledWith(expect.objectContaining({ id: id(80) }));
    expect(
      within(screen.getByTestId(`socialcontent-work-${id(81)}`)).queryByTestId(
        'socialcontent-work-stop',
      ),
    ).toBeNull();
  });

  it('picks where the logo goes, the fonts and the layouts its pictures use (design tools, part 6)', async () => {
    const actions = settingsActionsMock();
    await render(body({ actions }));
    expect(screen.getByTestId('socialcontent-picture-look')).toHaveTextContent(
      /Your brand kit’s font is Lora, so pictures use Playfair Display, the nearest one\./,
    );
    await fireEvent.press(screen.getByTestId('socialcontent-picture-logo-last'));
    expect(actions.pictureLook).toHaveBeenCalledWith({ logo: 'last' });
    await fireEvent.press(screen.getByTestId('socialcontent-picture-fonts-picked'));
    expect(actions.pictureLook).toHaveBeenCalledWith({ fonts: ['classic'] });
    // Every layout to start with; the last photo layout left can't be taken off.
    expect(screen.queryByTestId('socialcontent-picture-layout-bold')).toBeNull();
    await fireEvent.press(screen.getByTestId('socialcontent-picture-layouts-picked'));
    await fireEvent.press(screen.getByTestId('socialcontent-picture-layout-quote'));
    expect(actions.pictureLook).toHaveBeenLastCalledWith({
      layouts: expect.not.arrayContaining(['quote']),
    });
    const picked = overview().settings;
    await render(
      body({
        actions,
        overview: overview({
          settings: {
            ...picked,
            pictureLook: { logo: 'never', fonts: ['loud'], layouts: ['clean', 'list', 'framed'] },
          },
        }),
      }),
    );
    expect(screen.getByTestId('socialcontent-picture-layout-framed')).toBeDisabled();
    expect(screen.getByTestId('socialcontent-picture-layout-clean')).toBeDisabled();
    expect(screen.getByTestId('socialcontent-picture-font-loud')).toBeDisabled();
    await fireEvent.press(screen.getByTestId('socialcontent-picture-layouts-all'));
    expect(actions.pictureLook).toHaveBeenLastCalledWith({ layouts: null });
  });

  it('leaves the settings to owners and admins, and says where the extension goes', async () => {
    await render(body({ overview: overview({ mayManage: false, readerIsMe: false }) }));
    expect(screen.getByTestId('socialcontent-reader')).toHaveTextContent(
      'Chris’s computer reads the networks.',
    );
    expect(screen.getByTestId('socialcontent-watch-on')).toBeDisabled();
    expect(screen.queryByTestId('socialcontent-read-on-mine')).toBeNull();
    expect(screen.queryByTestId('socialcontent-watch-try')).toBeNull();
    expect(
      screen.getAllByText('Only an owner or admin of this business changes these.').length,
    ).toBeGreaterThan(0);
    expect(screen.getByText(/Get the extension on that computer/)).toBeTruthy();
  });

  it('saves through the settings command, reading on this person’s computer', async () => {
    const act = jest.fn(async (_key: string, run: () => Promise<unknown>, _done?: unknown) =>
      run(),
    );
    const actions = settingsActions(WS, ME, ['instagram'], act as never);
    actions.setNetwork('facebook', true);
    actions.readOnMine();
    await waitFor(() => expect(change).toHaveBeenCalledTimes(2));
    expect(change).toHaveBeenCalledWith('socialcontent.settings.save', {
      workspaceId: WS,
      networks: ['instagram', 'facebook'],
    });
    expect(change).toHaveBeenCalledWith('socialcontent.settings.save', {
      workspaceId: WS,
      readerUserId: ME,
    });
    // The last network on is never turned off.
    actions.setNetwork('instagram', false);
    expect(change).toHaveBeenCalledTimes(2);
    // Only what changes on a network's plan is sent (decisions 21 to 24).
    actions.setPlan('linkedin', { mode: 'mine' });
    actions.autoFill(false);
    await waitFor(() => expect(change).toHaveBeenCalledTimes(4));
    expect(change).toHaveBeenCalledWith('socialcontent.settings.save', {
      workspaceId: WS,
      plan: { linkedin: { mode: 'mine' } },
    });
    expect(change).toHaveBeenCalledWith('socialcontent.settings.save', {
      workspaceId: WS,
      autoFill: false,
    });
  });

  it('changes each network’s plan: AI picks’ numbers and hours, and what it learned (decisions 21 to 26)', async () => {
    const actions = settingsActionsMock();
    await render(
      body({
        actions,
        overview: overview({
          learned: {
            instagram: { best: ['18:00', '09:00'], from: 'creators', own: 0, creators: 24 },
            facebook: { best: [], from: 'none', own: 0, creators: 0 },
            linkedin: { best: [], from: 'none', own: 0, creators: 0 },
            threads: { best: [], from: 'none', own: 0, creators: 0 },
            x: { best: [], from: 'none', own: 0, creators: 0 },
          },
        }),
      }),
    );
    expect(screen.getByTestId('socialcontent-learned-instagram')).toHaveTextContent(
      /^Best times so far: 6:00 PM and 9:00 AM, from 24 posts by the creators you study/,
    );
    expect(screen.getByTestId('socialcontent-learned-facebook')).toHaveTextContent(
      /^Nothing learned yet: it starts near 12:00 PM/,
    );
    await fireEvent.press(screen.getByTestId('socialcontent-plan-instagram-per-week-10'));
    expect(actions.setPlan).toHaveBeenCalledWith('instagram', { perWeek: 10 });
    await fireEvent.press(screen.getByTestId('socialcontent-plan-instagram-per-day-2'));
    expect(actions.setPlan).toHaveBeenCalledWith('instagram', { perDay: 2 });
    await fireEvent.press(screen.getByTestId('socialcontent-plan-instagram-from-08:00'));
    expect(actions.setPlan).toHaveBeenCalledWith('instagram', { from: '08:00' });
    await fireEvent.press(screen.getByTestId('socialcontent-plan-linkedin-mine'));
    expect(actions.setPlan).toHaveBeenCalledWith('linkedin', { mode: 'mine' });
    await fireEvent.press(screen.getByTestId('socialcontent-auto-fill'));
    expect(actions.autoFill).toHaveBeenCalledWith(false);
    // New 5-star reviews as posts (4 Dec): on until it's turned off.
    await fireEvent.press(screen.getByTestId('socialcontent-review-posts'));
    expect(actions.reviewPosts).toHaveBeenCalledWith(false);
  });

  it('asks whether to update the calendar now after posts a week change, saying how they’d move (the owner, 2 Dec)', async () => {
    const actions = settingsActionsMock();
    actions.setPlan.mockResolvedValue(true);
    actions.previewReshuffle.mockResolvedValue({
      network: 'instagram',
      waiting: 30,
      moving: 30,
      later: 30,
      lastNow: '2026-12-16',
      lastAfter: '2027-02-12',
      perWeek: 2,
    });
    await render(body({ actions }));
    // The hours alone don't change which days posts go: no question.
    await fireEvent.press(screen.getByTestId('socialcontent-plan-instagram-from-08:00'));
    await waitFor(() =>
      expect(actions.setPlan).toHaveBeenCalledWith('instagram', { from: '08:00' }),
    );
    expect(actions.previewReshuffle).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('socialcontent-plan-instagram-per-week-2'));
    await waitFor(() => expect(actions.previewReshuffle).toHaveBeenCalledWith('instagram'));
    await waitFor(() =>
      expect(screen.getByTestId('socialcontent-reshuffle-sheet')).toHaveTextContent(
        /Update your calendar now\?.*You have 30 Instagram posts waiting\. To fit 2 a week, 30 posts would move later.*Fri, Feb 12 instead of Wed, Dec 16.*Nothing is deleted/,
      ),
    );
    await fireEvent.press(screen.getByTestId('socialcontent-reshuffle-yes'));
    expect(actions.reshuffle).toHaveBeenCalledWith(['instagram']);
  });

  it('updates the calendar through its command, and asks how posts would move for the network changed', async () => {
    const act = jest.fn(async (_key: string, run: () => Promise<unknown>, _done?: unknown) =>
      run(),
    );
    const actions = settingsActions(WS, ME, ['instagram'], act as never);
    actions.reshuffle(['instagram']);
    await waitFor(() =>
      expect(change).toHaveBeenCalledWith('socialcontent.calendar.reshuffle', {
        workspaceId: WS,
        networks: ['instagram'],
      }),
    );
    expect(await actions.setPlan('instagram', { perWeek: 3 })).toBe(true);
  });

  it('starts Threads and X off, and turns one on at the 5 a week suggested (decision 41)', async () => {
    const actions = settingsActionsMock();
    await render(body({ actions }));
    expect(screen.getByTestId('socialcontent-plan-x-off')).toHaveTextContent(
      /^Off for now\. About 5 a week works well on X: short posts/,
    );
    expect(screen.getByTestId('socialcontent-plan-threads-off')).toBeTruthy();
    expect(screen.queryByTestId('socialcontent-plan-instagram-off')).toBeNull();
    await fireEvent.press(screen.getByTestId('socialcontent-plan-x-on'));
    expect(actions.setPlan).toHaveBeenCalledWith('x', { mode: 'ai', perWeek: 5 });
  });

  it('turns picking niches and creators on its own off (decisions 29 to 31)', async () => {
    const actions = settingsActionsMock();
    await render(body({ actions }));
    expect(screen.getByTestId('socialcontent-picking')).toHaveTextContent(
      /Pick niches and creators on its own|best 10 creators on each network/,
    );
    await fireEvent.press(screen.getByTestId('socialcontent-auto-pick'));
    expect(actions.autoPick).toHaveBeenCalledWith(false);
  });

  it('picks I pick’s times on each weekday, up to 3 a day, and takes one off', async () => {
    const actions = settingsActionsMock();
    const settings = overview().settings;
    const week = [[], ['09:00'], [], ['08:00', '12:00', '17:00'], [], [], []];
    await render(
      body({
        actions,
        overview: overview({
          settings: {
            ...settings,
            plan: { ...settings.plan, facebook: { ...settings.plan.facebook, mode: 'mine', week } },
          },
        }),
      }),
    );
    // Wednesday has its 3: no more to add there.
    expect(screen.queryByTestId('socialcontent-plan-facebook-3-add')).toBeNull();
    await fireEvent.press(screen.getByTestId('socialcontent-plan-facebook-1-add'));
    await fireEvent.press(screen.getByTestId('socialcontent-plan-facebook-add-07:30'));
    expect(actions.setPlan).toHaveBeenCalledWith('facebook', {
      week: [[], ['07:30', '09:00'], [], ['08:00', '12:00', '17:00'], [], [], []],
    });
    await fireEvent.press(screen.getByTestId('socialcontent-plan-facebook-3-12:00'));
    expect(actions.setPlan).toHaveBeenCalledWith('facebook', {
      week: [[], ['09:00'], [], ['08:00', '17:00'], [], [], []],
    });
  });

  it('leaves the plan to owners and admins', async () => {
    await render(body({ overview: overview({ mayManage: false }) }));
    expect(screen.getByTestId('socialcontent-plan-instagram-mine')).toBeDisabled();
    expect(screen.getByTestId('socialcontent-auto-fill')).toBeDisabled();
    expect(screen.getByTestId('socialcontent-review-posts')).toBeDisabled();
  });
});

describe('the Calendar', () => {
  const today = new Date(NOW).toISOString().slice(0, 10);
  const tomorrow = new Date(NOW + 24 * 60 * 60_000).toISOString().slice(0, 10);
  const went = content(32, {
    title: 'Three things to check',
    state: 'posted',
    postAt: ago(3 * 24 * 60),
    postedAt: ago(3 * 24 * 60),
    postedTo: [
      {
        place: 'feed',
        link: 'https://www.instagram.com/p/DAbc/',
        at: ago(3 * 24 * 60),
        comment: null,
      },
    ],
    numbers: {
      feed: { d2: { at: ago(24 * 60), days: 2, views: 820, likes: 41, comments: 3, shares: 2 } },
    },
  });
  const body = (props: Partial<React.ComponentProps<typeof CalendarBody>> = {}) => (
    <CalendarBody
      data={calendarView({
        posts: [content(30, { title: 'Porch season' })],
        undated: [content(31, { title: 'Moving checklist', postAt: null })],
        open: [
          { network: 'facebook', date: tomorrow, at: `${tomorrow}T12:00:00.000Z`, trying: false },
        ],
        recent: [went],
      })}
      error={null}
      online
      busy={null}
      now={NOW}
      onRetry={jest.fn()}
      onOpen={jest.fn()}
      onFill={jest.fn()}
      onAutoFill={jest.fn()}
      onOkWeek={jest.fn()}
      onWrite={jest.fn()}
      onWriteFor={jest.fn()}
      look="list"
      day={null}
      canRemove
      onGo={jest.fn()}
      onAct={jest.fn().mockResolvedValue({ done: 1, left: 0 })}
      onAsk={jest.fn().mockResolvedValue([])}
      onTryAgain={jest.fn()}
      onLookOne={jest.fn()}
      onMarkOne={jest.fn().mockResolvedValue({ done: 1, left: 0 })}
      onPostNow={jest.fn()}
      onPostWritten={jest.fn().mockResolvedValue(new Map())}
      {...props}
    />
  );

  it('shows its posts by day, the open days, posts with no day and what went up lately', async () => {
    const onOpen = jest.fn();
    const onWrite = jest.fn();
    await render(body({ onOpen, onWrite }));
    expect(screen.getByTestId('socialcontent-calendar-filled')).toHaveTextContent(
      /^Filled .* fills again in 5 days$/,
    );
    const day = screen.getByTestId(`socialcontent-day-${tomorrow}`);
    expect(within(day).getByText('Porch season')).toBeTruthy();
    expect(within(day).getByText('Facebook at 12:00 PM')).toBeTruthy();
    expect(screen.queryByTestId(`socialcontent-day-${today}`)).toBeNull();
    expect(
      within(screen.getByTestId('socialcontent-undated')).getByText('Moving checklist'),
    ).toBeTruthy();
    expect(screen.getByTestId(`socialcontent-post-${id(32)}-numbers`)).toHaveTextContent(
      'After 2 days: 820 views · 41 likes · 3 comments · 2 shares',
    );
    await fireEvent.press(screen.getByTestId(`socialcontent-post-${id(30)}`));
    expect(onOpen).toHaveBeenCalledWith(id(30));
    await fireEvent.press(screen.getByTestId(`socialcontent-open-write-facebook-${tomorrow}`));
    expect(onWrite).toHaveBeenCalledWith(
      'facebook',
      `${tomorrow}T12:00:00.000Z`,
      `open:facebook:${tomorrow}`,
    );
    // A tap anywhere on an open place writes it too (the owner, 15 Nov).
    onWrite.mockClear();
    await fireEvent.press(screen.getByTestId(`socialcontent-open-facebook-${tomorrow}`));
    expect(onWrite).toHaveBeenCalledWith(
      'facebook',
      `${tomorrow}T12:00:00.000Z`,
      `open:facebook:${tomorrow}`,
    );
  });

  it('offers to update the calendar when more posts wait than the plan has room for (the owner, 2 Dec)', async () => {
    const over = {
      waiting: 30,
      moving: 30,
      later: 30,
      lastNow: '2026-12-16',
      lastAfter: '2027-02-12',
      perWeek: 3,
    };
    const onReshuffle = jest.fn();
    await render(
      body({
        onReshuffle,
        data: calendarView({
          overPlan: [
            { network: 'instagram', ...over },
            { network: 'facebook', ...over },
          ],
        }),
      }),
    );
    expect(screen.getByTestId('socialcontent-calendar-over-plan')).toHaveTextContent(
      /^Instagram and Facebook have more posts waiting than your plan has room for\..*Nothing is deleted/,
    );
    await fireEvent.press(screen.getByTestId('socialcontent-calendar-reshuffle'));
    expect(onReshuffle).toHaveBeenCalledWith(['instagram', 'facebook']);
    await fireEvent.press(screen.getByTestId('socialcontent-calendar-reshuffle-later'));
    expect(screen.queryByTestId('socialcontent-calendar-over-plan')).toBeNull();
    // Nothing over the plan: no notice.
    await render(body({ onReshuffle }));
    expect(screen.queryByTestId('socialcontent-calendar-over-plan')).toBeNull();
  });

  it('shows Threads’ and X’s posts and open days (decision 41; the owner’s Calendar, 13 Nov)', async () => {
    await render(
      body({
        data: calendarView({
          posts: [
            content(33, { title: 'A thread on pricing', network: 'threads', format: 'text' }),
            content(34, { title: 'One quick tip', network: 'x', format: 'text', chain: ['More.'] }),
          ],
          open: [
            { network: 'threads', date: tomorrow, at: `${tomorrow}T15:00:00.000Z`, trying: false },
            { network: 'x', date: tomorrow, at: `${tomorrow}T16:00:00.000Z`, trying: false },
          ],
          postsOn: ['facebook', 'linkedin', 'instagram', 'threads', 'x'],
        }),
      }),
    );
    const day = screen.getByTestId(`socialcontent-day-${tomorrow}`);
    expect(within(day).getByText('A thread on pricing')).toBeTruthy();
    expect(within(day).getByText('One quick tip')).toBeTruthy();
    expect(within(day).getByText('Threads at 3:00 PM')).toBeTruthy();
    expect(within(day).getByText('X at 4:00 PM')).toBeTruthy();
  });

  it('fills, and OKs the week while there are drafts', async () => {
    const onFill = jest.fn();
    const onOkWeek = jest.fn();
    await render(body({ onFill, onOkWeek }));
    await fireEvent.press(screen.getByTestId('socialcontent-calendar-fill'));
    expect(onFill).toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('socialcontent-calendar-ok-week'));
    expect(onOkWeek).toHaveBeenCalled();
    await render(body({ data: calendarView({ posts: [content(30, { state: 'ready' })] }) }));
    expect(screen.queryByTestId('socialcontent-calendar-ok-week')).toBeNull();
  });

  it('asks which networks and how before writing a post, one for each network (the owner, 14 Nov)', async () => {
    const onWriteFor = jest.fn().mockResolvedValue({ written: { postId: id(40) } });
    await render(body({ onWriteFor }));
    await fireEvent.press(screen.getByTestId('socialcontent-calendar-write'));
    expect(onWriteFor).not.toHaveBeenCalled();
    expect(screen.getByTestId('socialcontent-write-sheet')).toHaveTextContent(
      /Which networks\?.*Threads keeps to 500 characters.*Instagram always gets a picture.*How should the AI write it\?/,
    );
    // It starts on the first network with posts in the plan, with the AI writing on its own.
    expect(screen.getByTestId('socialcontent-write-network-instagram')).toBeSelected();
    expect(screen.getByTestId('socialcontent-write-network-threads')).not.toBeSelected();
    expect(screen.getByTestId('socialcontent-write-auto')).toBeSelected();
    expect(screen.getByTestId('socialcontent-write-go')).toHaveTextContent('Write it');
    // Several at once: a post for each, in the networks' order.
    await fireEvent.press(screen.getByTestId('socialcontent-write-network-threads'));
    await fireEvent.press(screen.getByTestId('socialcontent-write-network-facebook'));
    expect(screen.getByTestId('socialcontent-write-go')).toHaveTextContent('Write 3 posts');
    await fireEvent.press(screen.getByTestId('socialcontent-write-go'));
    expect(onWriteFor).toHaveBeenCalledWith(['instagram', 'facebook', 'threads'], null);

    // With the person's direction, it needs what the post is about first.
    await render(body({ onWriteFor }));
    await fireEvent.press(screen.getByTestId('socialcontent-calendar-write'));
    await fireEvent.press(screen.getByTestId('socialcontent-write-network-instagram'));
    expect(screen.getByTestId('socialcontent-write-go')).toBeDisabled();
    await fireEvent.press(screen.getByTestId('socialcontent-write-network-x'));
    await fireEvent.press(screen.getByTestId('socialcontent-write-mine'));
    expect(screen.getByTestId('socialcontent-write-go')).toBeDisabled();
    await fireEvent.changeText(
      screen.getByTestId('socialcontent-write-about'),
      '  Our spring tune-up special  ',
    );
    await fireEvent.press(screen.getByTestId('socialcontent-write-go'));
    expect(onWriteFor).toHaveBeenLastCalledWith(['x'], 'Our spring tune-up special');
  });

  describe('after Write is pressed, says how it’s going (the owner, 30 Nov)', () => {
    const later = new Date(NOW + 10 * 24 * 60 * 60_000).toISOString().slice(0, 10);
    /** A write the test finishes when it likes. */
    const held = () => {
      let finish: (o: WriteOutcome) => void = () => {};
      const onWriteFor = jest.fn(
        () =>
          new Promise<WriteOutcome>((r) => {
            finish = r;
          }),
      );
      return { onWriteFor, finish: (o: WriteOutcome) => act(async () => finish(o)) };
    };
    const twoWritten: WriteOutcome = {
      written: {
        postId: id(40),
        postIds: [id(40), id(41)],
        missed: [],
        posts: [
          {
            postId: id(40),
            network: 'instagram',
            title: 'I Use What I Build',
            postAt: `${later}T18:00:00.000Z`,
            ownPhoto: true,
          },
          {
            postId: id(41),
            network: 'facebook',
            title: 'Builders Who Don’t Use Their Own CRM',
            postAt: `${later}T22:00:00.000Z`,
            ownPhoto: false,
          },
        ],
      },
    };
    const writeTwo = async () => {
      await fireEvent.press(screen.getByTestId('socialcontent-calendar-write'));
      await fireEvent.press(screen.getByTestId('socialcontent-write-network-facebook'));
      await fireEvent.press(screen.getByTestId('socialcontent-write-go'));
    };

    it('stays up while it writes, then shows each post, its day and what it needs', async () => {
      const w = held();
      const onOpen = jest.fn();
      const onGo = jest.fn();
      await render(body({ onWriteFor: w.onWriteFor, onOpen, onGo }));
      await writeTwo();
      expect(w.onWriteFor).toHaveBeenCalledWith(['instagram', 'facebook'], null);
      expect(screen.getByTestId('socialcontent-write-writing-title')).toHaveTextContent(
        'Writing 2 posts…',
      );
      expect(screen.getByTestId('socialcontent-write-writing')).toHaveTextContent(
        /For Instagram and Facebook\. The AI takes about a minute\. You can close this/,
      );
      await w.finish(twoWritten);
      expect(screen.getByTestId('socialcontent-write-written-title')).toHaveTextContent(
        '2 posts written',
      );
      const day = fmtDateLong(later);
      expect(screen.getByTestId('socialcontent-write-written-where')).toHaveTextContent(
        `They’re on your Calendar for ${day}, waiting for your OK. 1 of them uses your own photo: open it and press Add your photo before you OK it. Post now puts one up in a minute or two, from the computer that posts, without waiting for its day.`,
      );
      const first = screen.getByTestId(`socialcontent-written-${id(40)}`);
      expect(first).toHaveTextContent(
        /Instagram · .*6:00 PM.*Needs your photo.*I Use What I Build/,
      );
      expect(screen.getByTestId(`socialcontent-written-${id(41)}`)).not.toHaveTextContent(
        /Needs your photo/,
      );
      // See them on the Calendar shows their week.
      await fireEvent.press(screen.getByTestId('socialcontent-write-see'));
      expect(onGo).toHaveBeenCalledWith('week', later);
    });

    it('says which networks the AI missed, and tries just those again', async () => {
      const w = held();
      await render(body({ onWriteFor: w.onWriteFor }));
      await writeTwo();
      await w.finish({
        written: {
          ...twoWritten.written,
          missed: ['facebook'],
          posts: [twoWritten.written.posts![0]!],
        },
      } as WriteOutcome);
      expect(screen.getByTestId('socialcontent-write-missed')).toHaveTextContent(
        'Facebook didn’t work this time.Try it again',
      );
      await fireEvent.press(screen.getByTestId('socialcontent-write-missed-again'));
      expect(w.onWriteFor).toHaveBeenLastCalledWith(['facebook'], null);
      expect(screen.getByTestId('socialcontent-write-writing-title')).toHaveTextContent(
        'Writing your post…',
      );
    });

    it('says why when it’s refused, and tries again with the same choices', async () => {
      const w = held();
      await render(body({ onWriteFor: w.onWriteFor }));
      await writeTwo();
      await w.finish({
        refused: 'The AI didn’t write anything usable that time. Try again in a minute.',
      });
      expect(screen.getByTestId('socialcontent-write-refused-title')).toHaveTextContent(
        'The posts weren’t written',
      );
      expect(screen.getByTestId('socialcontent-write-refused-why')).toHaveTextContent(
        'The AI didn’t write anything usable that time. Try again in a minute.',
      );
      await fireEvent.press(screen.getByTestId('socialcontent-write-again'));
      expect(w.onWriteFor).toHaveBeenLastCalledWith(['instagram', 'facebook'], null);
      // Or back to the questions, the choices kept.
      await w.finish({ refused: 'No signal. Try again when you’re back online.' });
      await fireEvent.press(screen.getByTestId('socialcontent-write-change'));
      expect(screen.getByTestId('socialcontent-write-network-facebook')).toBeSelected();
      expect(screen.getByTestId('socialcontent-write-go')).toHaveTextContent('Write 2 posts');
    });

    it('closed while it writes, the button spins and a message says how it went', async () => {
      const shown = jest.spyOn(toast, 'show');
      const w = held();
      try {
        const props = { onWriteFor: w.onWriteFor };
        const { rerender } = await render(body(props));
        await writeTwo();
        await fireEvent.press(screen.getByTestId('socialcontent-write-close'));
        // The screen marks it as writing while the writing goes on.
        await rerender(body({ ...props, busy: 'write' }));
        expect(screen.getByTestId('socialcontent-calendar-write')).toHaveTextContent('Writing…');
        await w.finish(twoWritten);
        expect(shown).toHaveBeenCalledWith(
          `Written 2 posts for ${fmtDateLong(later)}, waiting for your OK. 1 post needs your photo.`,
        );
        // Opened again, it asks afresh.
        await rerender(body(props));
        await fireEvent.press(screen.getByTestId('socialcontent-calendar-write'));
        expect(screen.getByTestId('socialcontent-write-go')).toHaveTextContent('Write it');
      } finally {
        shown.mockRestore();
      }
    });

    it('puts what it wrote up now, one or all, and says how each went', async () => {
      const w = held();
      const onPostWritten = jest.fn(
        async (ids: readonly string[]) =>
          new Map<string, string | null>(
            ids.map((i) => [
              i,
              i === id(42)
                ? 'Pick where on Facebook it goes: your profile, your Page, or both.'
                : null,
            ]),
          ),
      );
      const third = {
        postId: id(42),
        network: 'linkedin' as const,
        title: 'Your CRM should know you',
        postAt: `${later}T15:00:00.000Z`,
        ownPhoto: false,
      };
      await render(body({ onWriteFor: w.onWriteFor, onPostWritten }));
      await writeTwo();
      await w.finish({
        written: { ...twoWritten.written, posts: [...twoWritten.written.posts!, third] },
      } as WriteOutcome);
      // The one waiting for the person's own photo has no Post now until it's on.
      expect(screen.queryByTestId(`socialcontent-written-${id(40)}-now`)).toBeNull();
      await fireEvent.press(screen.getByTestId(`socialcontent-written-${id(41)}-now`));
      expect(onPostWritten).toHaveBeenLastCalledWith([id(41)]);
      expect(screen.getByTestId(`socialcontent-written-${id(41)}-line`)).toHaveTextContent(
        'Going up in a minute or two.',
      );
      expect(screen.queryByTestId(`socialcontent-written-${id(41)}-now`)).toBeNull();
      // One left that can go: no Post all.
      expect(screen.queryByTestId('socialcontent-write-post-all')).toBeNull();
      await fireEvent.press(screen.getByTestId(`socialcontent-written-${id(42)}-now`));
      expect(screen.getByTestId(`socialcontent-written-${id(42)}-line`)).toHaveTextContent(
        'Pick where on Facebook it goes: your profile, your Page, or both.',
      );
      // Refused, it can be pressed again.
      expect(screen.getByTestId(`socialcontent-written-${id(42)}-now`)).toBeEnabled();
    });

    it('posts all that can go at once, and says what stops the rest', async () => {
      const w = held();
      const onPostWritten = jest.fn(
        async (ids: readonly string[]) => new Map<string, string | null>(ids.map((i) => [i, null])),
      );
      const own = twoWritten.written.posts![0]!;
      const fb = twoWritten.written.posts![1]!;
      const li = {
        postId: id(42),
        network: 'linkedin' as const,
        title: 'Your CRM should know you',
        postAt: `${later}T15:00:00.000Z`,
        ownPhoto: false,
      };
      const x = { ...li, postId: id(43), network: 'x' as const, title: 'Build it, use it' };
      // As the Calendar has them now: the photo's on the Instagram one, and the X one is too long.
      const data = calendarView({
        posts: [
          content(40, { pictures: [{ fileId: 'f1' } as never], postAt: own.postAt }),
          content(41, { network: 'facebook', postAt: fb.postAt }),
          content(42, { network: 'linkedin', format: 'text', postAt: li.postAt }),
          content(43, {
            network: 'x',
            format: 'text',
            postAt: x.postAt,
            stillNeeds:
              'Its words and tags run past the 280 characters X takes. Shorten them first.',
          }),
        ],
      });
      await render(body({ data, onWriteFor: w.onWriteFor, onPostWritten }));
      await writeTwo();
      await w.finish({
        written: { ...twoWritten.written, posts: [own, fb, li, x] },
      } as WriteOutcome);
      expect(screen.getByTestId(`socialcontent-written-${id(40)}`)).not.toHaveTextContent(
        /Needs your photo/,
      );
      expect(screen.getByTestId(`socialcontent-written-${id(43)}-line`)).toHaveTextContent(
        'Its words and tags run past the 280 characters X takes. Shorten them first.',
      );
      expect(screen.getByTestId(`socialcontent-written-${id(43)}-now`)).toBeDisabled();
      expect(screen.getByTestId('socialcontent-write-post-all')).toHaveTextContent(
        'Post all 3 now',
      );
      await fireEvent.press(screen.getByTestId('socialcontent-write-post-all'));
      expect(onPostWritten).toHaveBeenCalledWith([id(40), id(41), id(42)]);
      for (const n of [40, 41, 42])
        expect(screen.getByTestId(`socialcontent-written-${id(n)}-line`)).toHaveTextContent(
          'Going up in a minute or two.',
        );
      expect(screen.queryByTestId('socialcontent-write-post-all')).toBeNull();
    });
  });

  describe('Post now on its posts (the owner, 30 Nov)', () => {
    it('puts a waiting post up now, a draft or an OK’d one', async () => {
      const onPostNow = jest.fn();
      const okd = content(34, { title: 'Spring tune-up', state: 'ready' });
      await render(
        body({
          onPostNow,
          data: calendarView({
            posts: [content(30, { title: 'Porch season' }), okd],
            undated: [content(31, { title: 'Moving checklist', postAt: null })],
            recent: [went],
          }),
        }),
      );
      await fireEvent.press(screen.getByTestId(`socialcontent-post-${id(30)}-now`));
      expect(onPostNow).toHaveBeenLastCalledWith(id(30));
      await fireEvent.press(screen.getByTestId(`socialcontent-post-${id(34)}-now`));
      expect(onPostNow).toHaveBeenLastCalledWith(id(34));
      // One with no day yet can go now: now is its day.
      expect(screen.getByTestId(`socialcontent-post-${id(31)}-now`)).toBeEnabled();
      // What went up has none.
      expect(screen.queryByTestId(`socialcontent-post-${went.id}-now`)).toBeNull();
    });

    it('keeps it greyed, saying what’s missing, when a post can’t go yet', async () => {
      const noPhoto = content(30, {
        stillNeeds: 'It has no picture yet. Make one, or add your own photo.',
      });
      const making = content(31, { pictureState: 'making' });
      const lost = content(32, {
        state: 'ready',
        network: 'facebook',
        stillNeeds:
          'Add your Facebook Page’s link in Settings → Posting first, or post it to your profile only.',
      });
      const skipped = content(33, { state: 'skipped' });
      const hidden = content(34, { hidden: true });
      await render(
        body({ data: calendarView({ posts: [noPhoto, making, lost, skipped, hidden] }) }),
      );
      expect(screen.getByTestId(`socialcontent-post-${id(30)}`)).toHaveTextContent(
        /It has no picture yet\. Make one, or add your own photo\./,
      );
      expect(screen.getByTestId(`socialcontent-post-${id(30)}-now`)).toBeDisabled();
      expect(screen.getByTestId(`socialcontent-post-${id(31)}-now`)).toBeDisabled();
      expect(screen.getByTestId(`socialcontent-post-${id(32)}-now-needs`)).toHaveTextContent(
        'Add your Facebook Page’s link in Settings → Posting first, or post it to your profile only.',
      );
      expect(screen.getByTestId(`socialcontent-post-${id(32)}-now`)).toBeDisabled();
      expect(screen.queryByTestId(`socialcontent-post-${id(33)}-now`)).toBeNull();
    });
  });

  it('picks many posts and acts on them from the bar: OK, Redo, Check, Hide, More (the owner, 15 Nov)', async () => {
    const onAct = jest.fn().mockResolvedValue({ done: 2, left: 0 });
    const missed = content(33, {
      title: 'Leak or drip',
      network: 'facebook',
      state: 'failed',
      postAt: ago(2 * 24 * 60),
      failure: 'Facebook didn’t show the post going up.',
    });
    const waiting = content(30, { title: 'Porch season' });
    await render(body({ onAct, data: calendarView({ posts: [waiting], recent: [went, missed] }) }));
    // No ticks, and no bar, until Select is pressed.
    expect(screen.queryByTestId(`socialcontent-post-${went.id}-pick`)).toBeNull();
    expect(screen.queryByTestId('socialcontent-pick-bar')).toBeNull();
    await fireEvent.press(screen.getByTestId('socialcontent-calendar-select'));
    expect(screen.getByTestId('socialcontent-pick-count')).toHaveTextContent('0 picked');
    expect(screen.getByTestId('socialcontent-pick-ok')).toBeDisabled();
    // Everything under Lately, in one tick.
    await fireEvent.press(screen.getByTestId('socialcontent-pick-recent'));
    expect(screen.getByTestId(`socialcontent-post-${missed.id}-pick`)).toBeChecked();
    expect(screen.getByTestId('socialcontent-pick-count')).toHaveTextContent('2 picked');
    expect(screen.getByTestId('socialcontent-pick-summary')).toHaveTextContent(
      '2 past, 1 didn’t post',
    );
    // Redoing one that went up warns its old one is the person's to delete.
    expect(screen.getByTestId('socialcontent-pick-redo-posted')).toHaveTextContent(
      /Delete the old ones on Instagram yourself/,
    );
    // Each button takes only those it can act on.
    expect(screen.getByTestId('socialcontent-pick-ok')).toBeDisabled();
    await fireEvent.press(screen.getByTestId('socialcontent-pick-look'));
    expect(onAct).toHaveBeenLastCalledWith('look', [missed.id], undefined);
    // Done, what's picked is cleared; the day's own tick picks the one waiting.
    expect(await screen.findByText('0 picked')).toBeTruthy();
    await fireEvent.press(screen.getByTestId(`socialcontent-pick-day-${tomorrow}`));
    await fireEvent.press(screen.getByTestId('socialcontent-pick-ok'));
    expect(onAct).toHaveBeenLastCalledWith('ok', [waiting.id], undefined);
    // Delete is under More, and asks first, with Hide instead.
    await fireEvent.press(screen.getByTestId(`socialcontent-post-${went.id}-pick`));
    await fireEvent.press(screen.getByTestId('socialcontent-pick-more'));
    await fireEvent.press(screen.getByTestId('socialcontent-pick-remove'));
    expect(screen.getByTestId('socialcontent-pick-remove-sheet')).toHaveTextContent(
      /already up on Instagram\. Deleting here doesn’t take it down there/,
    );
    await fireEvent.press(screen.getByTestId('socialcontent-pick-remove-go'));
    expect(onAct).toHaveBeenLastCalledWith('remove', [went.id], undefined);
    // Cancel ends picking.
    await fireEvent.press(screen.getByTestId('socialcontent-pick-cancel'));
    expect(screen.queryByTestId('socialcontent-pick-bar')).toBeNull();
  });

  it('redoes waiting posts by having the AI write them again, after asking (the owner, 15 Nov)', async () => {
    const onAct = jest.fn().mockResolvedValue({ done: 1, left: 0 });
    const waiting = content(30, { title: 'Porch season' });
    await render(body({ onAct, data: calendarView({ posts: [waiting], recent: [went] }) }));
    await fireEvent.press(screen.getByTestId('socialcontent-calendar-select'));
    await fireEvent.press(screen.getByTestId(`socialcontent-pick-day-${tomorrow}`));
    await fireEvent.press(screen.getByTestId(`socialcontent-post-${went.id}-pick`));
    // One waiting and one that went up: Redo takes both.
    expect(screen.getByTestId('socialcontent-pick-redo')).toHaveTextContent(/2/);
    await fireEvent.press(screen.getByTestId('socialcontent-pick-redo'));
    expect(onAct).not.toHaveBeenCalled();
    expect(screen.getByTestId('socialcontent-pick-redo-sheet')).toHaveTextContent(
      /The AI writes it again in new words\. It waits for your OK again\./,
    );
    expect(screen.getByTestId('socialcontent-pick-redo-sheet')).toHaveTextContent(
      /1 post that went up or didn’t go up goes up again/,
    );
    await fireEvent.press(screen.getByTestId('socialcontent-pick-redo-go'));
    expect(onAct).toHaveBeenCalledWith('redo', [went.id]);
    expect(onAct).toHaveBeenLastCalledWith('rewrite', [waiting.id]);
    expect(await screen.findByText('0 picked')).toBeTruthy();
  });

  it('leaves Delete to owners and admins, and picks across any date from Pick', async () => {
    const onAsk = jest
      .fn()
      .mockResolvedValue([
        { id: id(70), title: 'Old one', state: 'posted', network: 'linkedin', hidden: false },
      ]);
    await render(body({ onAsk, canRemove: false }));
    await fireEvent.press(screen.getByTestId('socialcontent-calendar-select'));
    await fireEvent.press(screen.getByTestId('socialcontent-pick-menu'));
    await fireEvent.press(screen.getByTestId('socialcontent-pick-where-any'));
    await fireEvent.press(screen.getByTestId('socialcontent-pick-any-past'));
    expect(onAsk).toHaveBeenCalledWith('past', undefined);
    expect(await screen.findByText('1 picked')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('socialcontent-pick-more'));
    expect(screen.queryByTestId('socialcontent-pick-remove')).toBeNull();
    expect(screen.getByTestId('socialcontent-pick-more-sheet')).toHaveTextContent(
      /Only an owner or admin can delete posts/,
    );
  });

  it('shows a filter’s posts only, and hidden ones only under Hidden', async () => {
    const hidden = content(35, { title: 'Tucked away', hidden: true });
    await render(
      body({ data: calendarView({ posts: [content(30, { title: 'Porch season' }), hidden] }) }),
    );
    expect(screen.queryByText('Tucked away')).toBeNull();
    expect(screen.getByTestId('socialcontent-show-hidden')).toHaveTextContent('Hidden1');
    await fireEvent.press(screen.getByTestId('socialcontent-show-hidden'));
    expect(screen.getByText('Tucked away')).toBeTruthy();
    expect(screen.queryByText('Porch season')).toBeNull();
  });

  it('moves between List, Week and Month, a week or month at a time, and a Month day opens its week', async () => {
    const onGo = jest.fn();
    await render(body({ onGo }));
    await fireEvent.press(screen.getByTestId('socialcontent-look-week'));
    expect(onGo).toHaveBeenLastCalledWith('week', today);
    const monday = '2026-11-09';
    const week = calendarView({
      from: monday,
      days: 7,
      posts: [content(30, { title: 'Porch season' })],
    });
    await render(body({ onGo, look: 'week', day: monday, data: week }));
    expect(screen.getByTestId('socialcontent-week')).toBeTruthy();
    expect(screen.getByTestId('socialcontent-calendar-range')).toHaveTextContent('Nov 9 – 15');
    await fireEvent.press(screen.getByTestId('socialcontent-calendar-ahead'));
    expect(onGo).toHaveBeenLastCalledWith('week', '2026-11-16');
    const month = calendarView({ from: '2026-10-26', days: 42 });
    await render(body({ onGo, look: 'month', day: '2026-11-01', data: month }));
    expect(screen.getByTestId('socialcontent-calendar-range')).toHaveTextContent('November 2026');
    await fireEvent.press(screen.getByTestId('socialcontent-month-2026-11-18'));
    expect(onGo).toHaveBeenLastCalledWith('week', '2026-11-18');
    await fireEvent.press(screen.getByTestId('socialcontent-calendar-back'));
    expect(onGo).toHaveBeenLastCalledWith('month', '2026-10-01');
  });

  it('offers Try again, Check if it posted and Mark as posted on a post that didn’t post', async () => {
    const onTryAgain = jest.fn();
    const onLookOne = jest.fn();
    const onMarkOne = jest.fn().mockResolvedValue({ done: 1, left: 0 });
    const missed = content(33, {
      title: 'Leak or drip',
      network: 'facebook',
      state: 'failed',
      postAt: ago(2 * 24 * 60),
      failure: 'Facebook didn’t show the post going up.',
      lookAt: new Date(NOW + 8 * 60_000).toISOString(),
    });
    await render(
      body({ onTryAgain, onLookOne, onMarkOne, data: calendarView({ recent: [missed] }) }),
    );
    expect(screen.getByTestId(`socialcontent-post-${missed.id}-look-line`)).toHaveTextContent(
      /^It looks for it on its own at /,
    );
    await fireEvent.press(screen.getByTestId(`socialcontent-post-${missed.id}-again`));
    expect(onTryAgain).toHaveBeenCalledWith(missed.id);
    await fireEvent.press(screen.getByTestId(`socialcontent-post-${missed.id}-look`));
    expect(onLookOne).toHaveBeenCalledWith(missed.id);
    await fireEvent.press(screen.getByTestId(`socialcontent-post-${missed.id}-mark`));
    await fireEvent.changeText(
      screen.getByTestId('socialcontent-mark-link'),
      ' https://www.facebook.com/123 ',
    );
    await fireEvent.press(screen.getByTestId('socialcontent-mark-go'));
    expect(onMarkOne).toHaveBeenCalledWith(missed.id, 'https://www.facebook.com/123');
    // Looked for and not found: try again, check again, or mark it anyway.
    await render(
      body({
        data: calendarView({
          recent: [{ ...missed, lookAt: null, lookedAt: ago(5) }],
        }),
      }),
    );
    expect(screen.getByTestId(`socialcontent-post-${missed.id}-look-line`)).toHaveTextContent(
      /^It isn’t on Facebook\. Checked at /,
    );
    // It can look again (the owner, 17 Nov: posts the old check had missed showed no way to).
    expect(screen.getByTestId(`socialcontent-post-${missed.id}-look`)).toHaveTextContent(
      'Check again',
    );
    expect(screen.getByTestId(`socialcontent-post-${missed.id}-mark`)).toHaveTextContent(
      'Mark as posted anyway',
    );
  });

  it('stops filling on its own with its switch, and starts again (the owner, 11 Nov)', async () => {
    const onAutoFill = jest.fn();
    await render(body({ onAutoFill }));
    await fireEvent.press(screen.getByTestId('socialcontent-calendar-auto-fill'));
    expect(onAutoFill).toHaveBeenCalledWith(false);
    await render(body({ onAutoFill, data: calendarView({ autoFill: false, nextFillAt: null }) }));
    expect(screen.queryByTestId('socialcontent-calendar-fill')).toBeNull();
    expect(screen.getByTestId('socialcontent-calendar-filled')).toHaveTextContent(
      /^Filled .* filling on its own is off/,
    );
    await fireEvent.press(screen.getByTestId('socialcontent-calendar-auto-fill'));
    expect(onAutoFill).toHaveBeenCalledWith(true);
    // Only an owner or admin flips it; anyone else is told who can.
    await render(
      body({ data: calendarView({ autoFill: false, nextFillAt: null, mayManage: false }) }),
    );
    expect(screen.getByTestId('socialcontent-calendar-auto-fill')).toBeDisabled();
    expect(screen.getByTestId('socialcontent-calendar-filled')).toHaveTextContent(
      /An owner or admin can turn filling on its own back on\.$/,
    );
  });

  it('writes nothing until the main offer is live, and says where to put it live (pick 7b)', async () => {
    await render(body({ data: calendarView({ offerLive: false }) }));
    expect(screen.getByTestId('socialcontent-offer-not-live')).toHaveTextContent(
      /Your main offer isn’t live yet/,
    );
    expect(screen.queryByTestId('socialcontent-calendar-fill')).toBeNull();
    expect(screen.queryByTestId('socialcontent-calendar-write')).toBeNull();
    await render(body());
    expect(screen.queryByTestId('socialcontent-offer-not-live')).toBeNull();
  });

  it('says how to start when it’s empty, and can’t press anything with no signal', async () => {
    await render(body({ data: calendarView(), online: false }));
    expect(screen.getByTestId('socialcontent-calendar-empty')).toHaveTextContent(
      /Fill the calendar/,
    );
    expect(screen.getByTestId('socialcontent-calendar-fill')).toBeDisabled();
    expect(screen.getByTestId('socialcontent-calendar-write')).toBeDisabled();
    expect(screen.queryByTestId('socialcontent-write-about')).toBeNull();
  });

  it('says it needs signal with none, with Try again', async () => {
    const onRetry = jest.fn();
    await render(body({ data: null, error: 'The Calendar needs signal.', onRetry }));
    expect(screen.getByTestId('socialcontent-calendar-needs-signal')).toHaveTextContent(
      /^The Calendar needs signal\.Try again$/,
    );
    await fireEvent.press(screen.getByTestId('socialcontent-retry'));
    expect(onRetry).toHaveBeenCalled();
  });
});

describe('one of its posts', () => {
  function actionsMock(): jest.Mocked<PostActions> {
    return {
      save: jest.fn(async (_d: PostDraft): Promise<unknown> => undefined),
      approve: jest.fn(),
      postNow: jest.fn(),
      look: jest.fn(),
      mark: jest.fn(async (_link: string | null): Promise<unknown> => undefined),
      skip: jest.fn(),
      rewrite: jest.fn(),
      makePicture: jest.fn(),
      redraw: jest.fn(async (_pages: PictureWords[]): Promise<unknown> => ({ pictures: 1 })),
      ownPhoto: jest.fn(),
      add: jest.fn(),
      remove: jest.fn(),
      share: jest.fn(),
    };
  }
  const body = (props: Partial<React.ComponentProps<typeof PostBody>> = {}) => (
    <PostBody
      post={content(40, { title: 'Porch season' })}
      timeZone="UTC"
      facebookPage={null}
      error={null}
      online
      busy={null}
      uploading={false}
      onRetry={jest.fn()}
      actions={actionsMock()}
      {...props}
    />
  );

  it('picks where its link goes, and says when there’s no link yet or the first comment didn’t go (the owner, 24 Nov)', async () => {
    const actions = actionsMock();
    await render(body({ actions, post: content(42, { network: 'facebook' }), link: null }));
    await fireEvent.press(screen.getByTestId('socialcontent-post-link-comment'));
    expect(screen.getByTestId('socialcontent-post-link')).toHaveTextContent(
      /Add your link on the Playbook page first/,
    );
    await fireEvent.press(screen.getByTestId('socialcontent-post-save'));
    expect(actions.save).toHaveBeenCalledWith(expect.objectContaining({ linkPlace: 'comment' }));
    await render(
      body({
        link: 'https://pipedreams.example/book',
        post: content(43, {
          network: 'facebook',
          state: 'posted',
          linkPlace: 'comment',
          postedAt: ago(60),
          postedTo: [{ place: 'profile', link: null, at: ago(60), comment: false }],
        }),
      }),
    );
    expect(screen.getByTestId('socialcontent-post-comment-failed')).toHaveTextContent(
      /didn’t go up\. Add it yourself\. https:\/\/pipedreams\.example\/book/,
    );
  });

  it('OKs a draft, says what it still needs, and saves what’s changed instead', async () => {
    const actions = actionsMock();
    await render(
      body({ actions, post: content(40, { title: 'Porch season', stillNeeds: 'Add a picture.' }) }),
    );
    expect(screen.getByTestId('screen-title')).toHaveTextContent('Porch season');
    expect(screen.getByTestId('socialcontent-post-still-needs')).toHaveTextContent(
      'Add a picture.',
    );
    await fireEvent.press(screen.getByTestId('socialcontent-post-ok'));
    expect(actions.approve).toHaveBeenCalledWith(true);
    // Post it now waits for what it still needs (the owner, 30 Nov).
    expect(screen.getByTestId('socialcontent-post-now')).toBeDisabled();
    await fireEvent.changeText(screen.getByTestId('socialcontent-post-words'), 'New words.');
    expect(screen.queryByTestId('socialcontent-post-ok')).toBeNull();
    await fireEvent.press(screen.getByTestId('socialcontent-post-save'));
    expect(actions.save).toHaveBeenCalledWith(expect.objectContaining({ words: 'New words.' }));
  });

  it('puts a draft up now, which counts as its OK (the owner, 30 Nov)', async () => {
    const actions = actionsMock();
    await render(body({ actions, post: content(40, { title: 'Porch season' }) }));
    await fireEvent.press(screen.getByTestId('socialcontent-post-now'));
    expect(actions.postNow).toHaveBeenCalled();
  });

  it('counts an X post’s characters, edits the posts under it, and never offers a carousel there (decision 41)', async () => {
    const actions = actionsMock();
    await render(
      body({
        actions,
        post: content(41, { network: 'x', format: 'text', words: 'Short tip.', chain: ['More.'] }),
      }),
    );
    expect(screen.getByTestId('socialcontent-post-characters')).toHaveTextContent(
      '18 of 280 characters, with the tags',
    );
    expect(screen.queryByTestId('socialcontent-post-format-carousel')).toBeNull();
    expect(screen.getByTestId('socialcontent-post-chain-0')).toHaveProp('value', 'More.');
    await fireEvent.press(screen.getByTestId('socialcontent-post-chain-add'));
    await fireEvent.changeText(screen.getByTestId('socialcontent-post-chain-1'), 'Even more.');
    await fireEvent.press(screen.getByTestId('socialcontent-post-save'));
    expect(actions.save).toHaveBeenCalledWith(
      expect.objectContaining({ chain: ['More.', 'Even more.'] }),
    );
    const p = content(41, { network: 'x', chain: ['More.'] });
    expect(saveInput(p, { ...draftOf(p, 'UTC'), chain: ['More.', '  '] }, 'UTC').chain).toEqual([
      'More.',
    ]);
    const onInstagram = content(42, { chain: [] });
    expect(saveInput(onInstagram, draftOf(onInstagram, 'UTC'), 'UTC').chain).toEqual([]);
  });

  it('puts an OK’d post up now or takes the OK back, and skips or brings one back', async () => {
    const actions = actionsMock();
    await render(body({ actions, post: content(40, { state: 'ready', approvedAt: ago(5) }) }));
    await fireEvent.press(screen.getByTestId('socialcontent-post-now'));
    expect(actions.postNow).toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('socialcontent-post-unok'));
    expect(actions.approve).toHaveBeenCalledWith(false);
    await fireEvent.press(screen.getByTestId('socialcontent-post-skip'));
    expect(actions.skip).toHaveBeenCalledWith(true);
    await render(body({ actions, post: content(41, { state: 'skipped' }) }));
    await fireEvent.press(screen.getByTestId('socialcontent-post-restore'));
    expect(actions.skip).toHaveBeenCalledWith(false);
  });

  it('removes a post only for those who may, and only once asked (the owner, 11 Nov)', async () => {
    await render(body());
    expect(screen.queryByTestId('socialcontent-post-remove')).toBeNull();
    const onRemove = jest.fn();
    await render(body({ onRemove }));
    await fireEvent.press(screen.getByTestId('socialcontent-post-remove'));
    expect(onRemove).not.toHaveBeenCalled();
    expect(screen.getByTestId('socialcontent-post-remove-ask')).toHaveTextContent(
      /Its day opens up/,
    );
    await fireEvent.press(screen.getByTestId('socialcontent-post-remove-no'));
    expect(screen.queryByTestId('socialcontent-post-remove-ask')).toBeNull();
    await fireEvent.press(screen.getByTestId('socialcontent-post-remove'));
    await fireEvent.press(screen.getByTestId('socialcontent-post-remove-yes'));
    expect(onRemove).toHaveBeenCalledTimes(1);
    // A post that went up stays, with its numbers.
    await render(body({ onRemove, post: content(42, { state: 'posted', postedAt: ago(1) }) }));
    expect(screen.queryByTestId('socialcontent-post-remove')).toBeNull();
  });

  it('asks for the Facebook Page first, and takes the person’s video for a video post', async () => {
    const actions = actionsMock();
    await render(
      body({
        actions,
        post: content(40, { network: 'facebook', format: 'video', facebookWhere: ['page'] }),
      }),
    );
    expect(
      screen.getByText('Add your Facebook Page’s link in Settings → Posting first.'),
    ).toBeTruthy();
    await fireEvent.press(screen.getByTestId('socialcontent-post-add-video'));
    expect(actions.add).toHaveBeenCalledWith(true);
    expect(screen.getByTestId('socialcontent-post-add-video')).toHaveTextContent('Add your video');
  });

  it('makes its picture, adds the person’s photos, and has it written again', async () => {
    const actions = actionsMock();
    await render(body({ actions }));
    await fireEvent.press(screen.getByTestId('socialcontent-post-make-photo'));
    expect(actions.makePicture).toHaveBeenCalledWith('photo', '');
    await fireEvent.press(screen.getByTestId('socialcontent-post-add-photo'));
    expect(actions.add).toHaveBeenCalledWith(false);
    await fireEvent.changeText(screen.getByTestId('socialcontent-post-rewrite-ask'), 'Shorter');
    await fireEvent.press(screen.getByTestId('socialcontent-post-rewrite'));
    expect(actions.rewrite).toHaveBeenCalledWith('Shorter');
  });

  it('changes a drawn picture’s words by hand and draws it again (design tools, part 6)', async () => {
    const actions = actionsMock();
    const words = {
      layout: 'number' as const,
      kicker: null,
      heading: 'Of leaks start small',
      body: null,
      items: [],
      mark: '73%',
      footer: 'Porch Pros',
    };
    await render(body({ actions, post: content(40, { pictureWords: [words] }) }));
    await fireEvent.press(screen.getByTestId('socialcontent-change-words'));
    expect(screen.getByTestId('socialcontent-words-redraw')).toBeDisabled();
    // A big number's page has its number to change, and no items.
    expect(screen.queryByTestId('socialcontent-words-items-0')).toBeNull();
    await fireEvent.changeText(screen.getByTestId('socialcontent-words-mark-0'), '74%');
    await fireEvent.press(screen.getByTestId('socialcontent-words-redraw'));
    expect(actions.redraw).toHaveBeenCalledWith([{ ...words, mark: '74%' }]);
    await waitFor(() => expect(screen.queryByTestId('socialcontent-words-editor')).toBeNull());
  });

  it('puts words on the person’s own photo, and posts it plain again', async () => {
    const actions = actionsMock();
    const pic = {
      fileId: id(91),
      bucket: 'files',
      objectPath: 'w/1.jpg',
      name: 'Van',
      mimeType: 'image/jpeg',
    };
    await render(body({ actions, post: content(40, { pictureWay: 'own', pictures: [pic] }) }));
    await fireEvent.changeText(screen.getByTestId('socialcontent-post-picture-ask'), 'Bigger');
    await fireEvent.press(screen.getByTestId('socialcontent-words-on-photo'));
    expect(actions.ownPhoto).toHaveBeenCalledWith(true, 'Bigger');
    expect(screen.queryByTestId('socialcontent-plain-photo')).toBeNull();
    await render(
      body({
        actions,
        post: content(40, { pictureWay: 'own', pictures: [pic], ownPhotoId: id(92) }),
      }),
    );
    await fireEvent.press(screen.getByTestId('socialcontent-plain-photo'));
    expect(actions.ownPhoto).toHaveBeenCalledWith(false, '');
  });

  it('opens its pictures full screen, and goes between them (the owner, 11 Nov)', async () => {
    const pic = (n: number) => ({
      fileId: id(90 + n),
      bucket: 'files',
      objectPath: `w/${n}.png`,
      name: `Slide ${n}`,
      mimeType: 'image/png',
    });
    await render(body({ post: content(40, { format: 'carousel', pictures: [pic(1), pic(2)] }) }));
    expect(screen.queryByTestId('socialcontent-picture-viewer-count')).toBeNull();
    await fireEvent.press(screen.getByTestId(`socialcontent-post-picture-${id(92)}`));
    expect(screen.getByTestId('socialcontent-picture-viewer-count')).toHaveTextContent('2 of 2');
    expect(screen.getByTestId('socialcontent-picture-viewer-next')).toBeDisabled();
    await fireEvent.press(screen.getByTestId('socialcontent-picture-viewer-previous'));
    expect(screen.getByTestId('socialcontent-picture-viewer-count')).toHaveTextContent('1 of 2');
    await fireEvent.press(screen.getByTestId('socialcontent-picture-viewer-close'));
    expect(screen.queryByTestId('socialcontent-picture-viewer-count')).toBeNull();
  });

  it('shows where a post went up and how it did, with nothing left to change', async () => {
    await render(
      body({
        post: content(40, {
          state: 'posted',
          postedAt: ago(8 * 24 * 60),
          postedTo: [
            {
              place: 'feed',
              link: 'https://www.instagram.com/p/DAbc/',
              at: ago(60),
              comment: null,
            },
          ],
          numbers: {
            feed: {
              d2: { at: ago(60), days: 2, views: 820, likes: 41, comments: 3, shares: 2 },
              d7: { at: ago(30), days: 7, failure: 'Instagram didn’t show the post.' },
            },
          },
          doneWell: { place: 'feed', on: 'views', times: 3.2, at: ago(30) },
        }),
      }),
    );
    expect(screen.getByTestId('socialcontent-post-went')).toHaveTextContent(/Posted/);
    expect(screen.getByTestId('socialcontent-post-numbers')).toHaveTextContent(
      /After 2 days: 820 views.*After 7 days: couldn’t read its numbers.*It did well: 3.2 times your usual views/,
    );
    expect(screen.queryByTestId('socialcontent-post-actions')).toBeNull();
  });

  it('saves the day and time in the business’s time zone, and no day as none', () => {
    const p = content(40, { postAt: '2026-11-12T15:00:00.000Z' });
    const d = draftOf(p, 'America/Chicago');
    expect(d).toMatchObject({ day: '2026-11-12', time: '09:00' });
    expect(saveInput(p, { ...d, time: '10:30' }, 'America/Chicago')).toMatchObject({
      postId: id(40),
      postAt: '2026-11-12T16:30:00.000Z',
      hashtags: ['homes'],
      script: null,
    });
    expect(saveInput(p, { ...d, day: '' }, 'America/Chicago').postAt).toBeNull();
  });

  it('says it needs signal with none, with Try again', async () => {
    const onRetry = jest.fn();
    await render(body({ post: null, error: 'This post needs signal.', onRetry }));
    expect(screen.getByTestId('socialcontent-post-needs-signal')).toHaveTextContent(
      /^This post needs signal\.Try again$/,
    );
    await fireEvent.press(screen.getByTestId('socialcontent-retry'));
    expect(onRetry).toHaveBeenCalled();
  });
});
