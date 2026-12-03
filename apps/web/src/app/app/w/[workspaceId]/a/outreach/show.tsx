import { ASK_KINDS_FOR } from '@hfos/core/addons/outreach/asks';
import {
  networkOfWaiting,
  networkShown,
  networksShown,
} from '@hfos/core/addons/outreach/network-words';
import type { Platform } from '@hfos/core/addons/outreach/networks';
import type { TodayPart } from '@hfos/core/addons/outreach/page-parts';
import { notReadyWords } from '@hfos/core/addons/outreach/readiness';
import { isNetworkPart } from '@hfos/core/addons/outreach/settings-parts';
import { cookies } from 'next/headers';
import { netCookie, readOutreachAddress, type OutreachView } from '@/addons/outreach/address';
import { OutreachHome } from '@/addons/outreach/home';
import { BOARD_STAGES, boardOf } from '@/addons/outreach/board';
import type { PlaybookList, Setup } from '@/addons/outreach/types';
import {
  apiServer,
  errorMessage,
  getWorkspace,
  getWorkspaceShell,
  unwrap,
  unwrapPage,
} from '@/lib/api/server';

/** What a page's route hands on: its business, its query, and Settings' part from its path. */
export interface OutreachPageProps {
  readonly params: Promise<{ workspaceId: string; part?: string }>;
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** Find groups' box starts with the first playbook in use's first words to search for groups: '' with none. */
function searchWordsOf(list: PlaybookList | null): string {
  const inUse = list?.playbooks.find((p) => !p.archivedAt && p.details.groupWords.length);
  return (inUse?.details.groupWords[0] ?? '').replace(/[“”"]/g, '').trim();
}

/**
 * Social Outreach's pages (docs/outreach.md, decision 127), each its own route under `/a/outreach/` and one of the
 * side menu's pages (the manifest's `ui.nav`), drawn by `OutreachHome` (./address.ts says what each address shows):
 * **Needs you**, everything waiting on the person, a part at a time (decision 193); **Today**, what their computer is
 * doing on each network, with Start my day and Stop for today, its feed and, for owners and admins, the team's, and the
 * network shown's list (`?net=`, else the one picked last, else the first), a part at a time (decision 193); **People**, one list with a view for each kind (decision 128): everyone
 * reached by where they stand (a board for everyone in play), their friends, their chats as the AI read them, their
 * Partners list (decision 81) and who's left alone; **Find people**, what each way of finding people found this week,
 * and the groups; **Results**; **Playbooks**, with how each opener did; and **Settings**, every setting the extension
 * follows, a page for each part (`/settings/<part>`, decision 73), with anyone's for owners and admins (`?for=`). Each
 * route draws this inside the gate (`addonPage`): "not available here" while the add-on is off, and not found for
 * someone without `outreach.use`. Owners and admins (`outreach.manage`) write the playbooks and see everyone's
 * results (`?who=everyone`); anyone else asking for that sees their own. A first-timer is sent to the setup from the
 * bare address, as the side menu's row opens it (`./page.tsx`), never from a page: an old link forwarded here opens
 * the page it asked for.
 *
 * Each network the person works has its own day, list and lists first (Chris: each network on its own): Today asks
 * for each one's live view, for its card, and for the list of the one shown. People's lists are every network's, each
 * row naming its own, or one network's.
 */
export async function showOutreach(
  view: OutreachView,
  { params, searchParams }: OutreachPageProps,
) {
  const { workspaceId, part } = await params;
  const sp = await searchParams;
  const remembered = (await cookies()).get(netCookie(workspaceId))?.value ?? null;
  const shown = readOutreachAddress(view, sp, { part, remembered });
  const { api, userId } = await apiServer();
  // The business's name and what the person may do here. The gate this page opens through has already asked
  // (`getWorkspaceShell`, kept for the request), so a page never asks `workspace.get` again or waits on it: only
  // someone from HandsFreeOS looking in does, whose shell says more than the API will let them do.
  const workspace = getWorkspaceShell(workspaceId).then((shell) =>
    shell.viewingAs ? getWorkspace(workspaceId) : { workspace: shell.current },
  );
  // What the person asked their computer to do from here: each page its own kinds, Your computer all of them.
  const asksOf = (tab?: keyof typeof ASK_KINDS_FOR) =>
    api
      .POST('/v1/queries/outreach.asks', {
        body: { workspaceId, ...(tab ? { kinds: [...ASK_KINDS_FOR[tab]] } : {}) },
      })
      .then(unwrapPage);
  // What the person's computer is doing, and their day on a network: Today's cards, and Settings' Your computer. Left
  // out when it can't be had. Without its count of what waits for the person: these pages show that from
  // `outreach.waiting`, and six cards would each count it again.
  const liveOf = (platform?: Platform) =>
    api
      .POST('/v1/queries/outreach.live', {
        body: { workspaceId, waiting: false, ...(platform ? { platform } : {}) },
      })
      .then((r) => r.data ?? null)
      .catch(() => null);
  // A list narrowed to one network, when the address names one.
  const onNetwork = shown.net ? { platform: shown.net } : {};
  const activityOf = (everyone: boolean) =>
    api
      .POST('/v1/queries/outreach.activity', {
        body: { workspaceId, period: shown.period, everyone },
      })
      .then(unwrapPage);
  if (shown.view === 'setup') {
    // How far the setup has come, and each network's Get ready (decision 129): the networks the person works, each with
    // its profile's read and bio asked of their computer.
    const [got, setup] = await Promise.all([
      workspace,
      // openapi-fetch's reading drops a key typed only `null` (a main step's `net`), though the answer has it.
      api
        .POST('/v1/queries/outreach.setup', { body: { workspaceId } })
        .then((r) => unwrapPage(r) as Setup),
    ]);
    const nets = setup.networks.map((n) => n.platform);
    const [readies, asks] = await Promise.all([
      Promise.all(
        nets.map((platform) =>
          api
            .POST('/v1/queries/outreach.readiness', { body: { workspaceId, platform } })
            .then((r) => r.data ?? null)
            .catch(() => null),
        ),
      ),
      api
        .POST('/v1/queries/outreach.asks', {
          body: { workspaceId, kinds: ['profile_read', 'profile_edit', 'username_check'] },
        })
        .then((r) => r.data ?? null)
        .catch(() => null),
    ]);
    return (
      <OutreachHome
        workspaceId={workspaceId}
        businessName={got.workspace.name}
        canManage={got.workspace.permissions.includes('outreach.manage')}
        shown={{
          view: 'setup',
          setup,
          readiness: nets.flatMap((platform, i) =>
            readies[i] ? [{ platform, readiness: readies[i] }] : [],
          ),
          asks,
        }}
      />
    );
  }
  if (shown.view === 'needs') {
    // Everything waiting on the person, on every network: never narrowed, so nothing that needs them is hidden. One
    // part shows at a time (decision 193), each with its count on the row, so the page asks for all of it.
    // Autopilot's day's list first (decision 151): left out when it couldn't be had. How many the country setting
    // isn't sure of is its part's count: left out (the part shows only when it's asked for) when it can't be had.
    const [got, waiting, autopilot, unsure] = await Promise.all([
      workspace,
      api
        .POST('/v1/queries/outreach.waiting', { body: { workspaceId, items: true } })
        .then(unwrapPage),
      api
        .POST('/v1/queries/outreach.autopilot', { body: { workspaceId } })
        .then((r) => r.data ?? null)
        .catch(() => null),
      api
        .POST('/v1/queries/outreach.countries.skipped', {
          body: { workspaceId, list: 'unsure', page: 1 },
        })
        .then((r) => r.data?.total ?? null)
        .catch(() => null),
    ]);
    return (
      <OutreachHome
        workspaceId={workspaceId}
        businessName={got.workspace.name}
        canManage={got.workspace.permissions.includes('outreach.manage')}
        shown={{
          view: 'needs',
          waiting,
          autopilot,
          unsure,
          part: shown.needsPart,
          item: shown.item,
        }}
      />
    );
  }
  if (shown.view === 'settings') {
    const got = await workspace;
    const canManage = got.workspace.permissions.includes('outreach.manage');
    // Someone else's, for owners and admins; anyone else asking sees their own.
    const whose = canManage && shown.for ? shown.for : undefined;
    // Only Your computer shows the person's computers and the extension's download.
    const computer = shown.part === 'computer' && !whose;
    // A network's page asks the person's own computer to check it (decision 74), and says what to press when
    // Chrome hasn't let the extension on it. It has their profile there too, read and checked (decision 80).
    const network = isNetworkPart(shown.part) && !whose ? shown.part : null;
    const team = shown.part === 'team' && canManage;
    // Videos: the playbooks' short videos, which the library reads as until it's first saved (decision 154).
    const videos = shown.part === 'videos' && canManage;
    const [me, people, business, live, setup, asks, readiness, wheels, playbookList, here] =
      await Promise.all([
        api
          .POST('/v1/queries/outreach.automation', {
            body: { workspaceId, ...(whose ? { userId: whose } : {}) },
          })
          .then(unwrapPage),
        canManage
          ? api
              .POST('/v1/queries/outreach.automation.people', { body: { workspaceId } })
              .then(unwrapPage)
          : null,
        canManage
          ? api
              .POST('/v1/queries/addon.settings', { body: { workspaceId, addonId: 'outreach' } })
              .then(unwrapPage)
          : null,
        computer ? liveOf() : null,
        // Where the team gets the extension: the business's own link, read as everyone reads it.
        computer
          ? api
              .POST('/v1/queries/outreach.setup', { body: { workspaceId } })
              .then((r) => r.data ?? null)
              .catch(() => null)
          : null,
        // A network's own asks there; on Your computer, everything asked of it (decision 127: it was Today's Details).
        network || computer
          ? api
              .POST('/v1/queries/outreach.asks', {
                body: { workspaceId, ...(network ? { kinds: [...ASK_KINDS_FOR.settings] } : {}) },
              })
              .then((r) => r.data ?? null)
              .catch(() => null)
          : null,
        network
          ? api
              .POST('/v1/queries/outreach.readiness', { body: { workspaceId, platform: network } })
              .then((r) => r.data ?? null)
              .catch(() => null)
          : null,
        // Who's on training wheels, to end them early: Team's (decision 129; it was Today's).
        team
          ? api
              .POST('/v1/queries/outreach.wheels', { body: { workspaceId } })
              .then((r) => r.data ?? null)
              .catch(() => null)
          : null,
        videos
          ? api
              .POST('/v1/queries/outreach.playbook.list', { body: { workspaceId } })
              .then((r) => r.data ?? null)
              .catch(() => null)
          : null,
        // The status card at the top of a network's page (decision 170): its live view, and what waits on the person
        // there. Left out (no card) when any of it can't be had.
        network
          ? Promise.all([
              liveOf(network),
              api
                .POST('/v1/queries/outreach.waiting', { body: { workspaceId, items: true } })
                .then((r) => r.data ?? null),
              api
                .POST('/v1/queries/outreach.autopilot', { body: { workspaceId } })
                .then((r) => r.data ?? null),
            ])
              .then(([networkLive, waiting, autopilot]) =>
                networkLive && waiting
                  ? {
                      live: networkLive,
                      waiting: waiting.items.filter((i) => networkOfWaiting(i) === network).length,
                      people: (autopilot?.people ?? []).filter(
                        (p) => p.platform === network && p.state === 'waiting',
                      ).length,
                    }
                  : null,
              )
              .catch(() => null)
          : null,
      ]);
    const canStartFresh = got.workspace.permissions.includes('addons.purge');
    return (
      <OutreachHome
        workspaceId={workspaceId}
        businessName={got.workspace.name}
        canManage={canManage}
        canStartFresh={canStartFresh}
        shown={{
          view: 'settings',
          part: shown.part,
          me,
          mine: !whose,
          people,
          business: business?.settings ?? null,
          canStartFresh,
          live,
          extensionLink: setup?.extensionLink ?? null,
          asks,
          readiness,
          wheels,
          here,
          playbookVideos: (playbookList?.playbooks ?? [])
            .filter((p) => !p.archivedAt)
            .map((p) => ({ name: p.name, details: { videoLink: p.details.videoLink ?? null } })),
        }}
      />
    );
  }
  if (shown.view === 'pipeline') {
    // Everyone in play is a board: each column's first people come with the page, in the one answer.
    const onBoard = shown.stages === 'all' && !shown.search && shown.page === 1;
    const [got, pipeline, asks] = await Promise.all([
      workspace,
      api
        .POST('/v1/queries/outreach.stages', {
          body: {
            workspaceId,
            view: shown.stages,
            ...(shown.search ? { search: shown.search } : {}),
            page: shown.page,
            ...(onBoard ? { columns: [...BOARD_STAGES] } : {}),
            ...onNetwork,
          },
        })
        .then(unwrapPage),
      // Research on the rows, and Run now (decision 129): left out (the buttons wait) when it can't be had.
      asksOf('pipeline').catch(() => null),
    ]);
    // An API a deploy behind answers without the columns: the page is then the list, until it catches up.
    const board = onBoard && pipeline.columns ? boardOf(pipeline.columns) : null;
    return (
      <OutreachHome
        workspaceId={workspaceId}
        businessName={got.workspace.name}
        canManage={got.workspace.permissions.includes('outreach.manage')}
        shown={{
          view: 'pipeline',
          pipeline,
          board,
          show: shown.stages,
          search: shown.search,
          net: shown.net,
          asks,
        }}
      />
    );
  }
  if (shown.view === 'find') {
    // Find people (decision 128): what each way found this week, the groups' counts, the words the playbooks search
    // for, and what the person asked their computer to do (Find posts, the download file). The groups and the words
    // are left out when they can't be had, so the week still shows.
    const [got, week, groups, playbooks, asks] = await Promise.all([
      workspace,
      api
        .POST('/v1/queries/outreach.finds.week', { body: { workspaceId, ...onNetwork } })
        .then(unwrapPage),
      api
        .POST('/v1/queries/outreach.groups', { body: { workspaceId, view: 'work', page: 1 } })
        .then((r) => r.data ?? null)
        .catch(() => null),
      api
        .POST('/v1/queries/outreach.playbook.list', { body: { workspaceId } })
        .then((r) => r.data ?? null)
        .catch(() => null),
      asksOf(),
    ]);
    return (
      <OutreachHome
        workspaceId={workspaceId}
        businessName={got.workspace.name}
        canManage={got.workspace.permissions.includes('outreach.manage')}
        shown={{ view: 'find', week, groups, playbooks, asks, net: shown.net }}
      />
    );
  }
  if (shown.view === 'hands') {
    // In your hands (decision 182): the list loads itself.
    const got = await workspace;
    return (
      <OutreachHome
        workspaceId={workspaceId}
        businessName={got.workspace.name}
        canManage={got.workspace.permissions.includes('outreach.manage')}
        shown={{ view: 'hands', mine: shown.mine, me: userId ?? null }}
      />
    );
  }
  if (shown.view === 'skipped') {
    // Left alone's Skipped for country: the list loads itself, as it did under Friends. Run now's asks (decision 129)
    // are left out when they can't be had.
    const [got, asks] = await Promise.all([workspace, asksOf('people').catch(() => null)]);
    return (
      <OutreachHome
        workspaceId={workspaceId}
        businessName={got.workspace.name}
        canManage={got.workspace.permissions.includes('outreach.manage')}
        shown={{ view: 'skipped', asks }}
      />
    );
  }
  if (shown.view === 'groups' && shown.group) {
    // A group's own page (decision 103): a group no longer kept says so, with the way back, not a 404.
    const [got, people] = await Promise.all([
      workspace,
      api
        .POST('/v1/queries/outreach.group.people', {
          body: { workspaceId, groupId: shown.group, view: shown.outcome, page: shown.page },
        })
        .then((r) => ({ people: unwrap(r), problem: null }))
        .catch((e: unknown) => ({ people: null, problem: errorMessage(e) })),
    ]);
    return (
      <OutreachHome
        workspaceId={workspaceId}
        businessName={got.workspace.name}
        canManage={got.workspace.permissions.includes('outreach.manage')}
        shown={{
          view: 'group',
          groupId: shown.group,
          people: people.people,
          problem: people.problem,
          outcome: shown.outcome,
        }}
      />
    );
  }
  if (shown.view === 'groups') {
    const [got, groups, asks, playbooks] = await Promise.all([
      workspace,
      api
        .POST('/v1/queries/outreach.groups', {
          body: {
            workspaceId,
            view: shown.groups,
            ...(shown.search ? { search: shown.search } : {}),
            page: shown.page,
          },
        })
        .then(unwrapPage),
      asksOf('groups'),
      // Find groups starts from the first playbook in use's words to search for groups.
      api
        .POST('/v1/queries/outreach.playbook.list', { body: { workspaceId } })
        .then((r) => r.data ?? null)
        .catch(() => null),
    ]);
    return (
      <OutreachHome
        workspaceId={workspaceId}
        businessName={got.workspace.name}
        canManage={got.workspace.permissions.includes('outreach.manage')}
        shown={{
          view: 'groups',
          groups,
          show: shown.groups,
          search: shown.search,
          asks,
          searchWords: searchWordsOf(playbooks),
        }}
      />
    );
  }
  if (shown.view === 'friends') {
    const [got, friends, tidy, asks] = await Promise.all([
      workspace,
      api
        .POST('/v1/queries/outreach.friends', {
          body: {
            workspaceId,
            view: shown.show,
            ...(shown.search ? { search: shown.search } : {}),
            page: shown.page,
            ...onNetwork,
          },
        })
        .then(unwrapPage),
      // Tidying up on the network narrowed to, Facebook's when none: each network's limits are its own.
      api
        .POST('/v1/queries/outreach.friends.tidy', { body: { workspaceId, ...onNetwork } })
        .then(unwrapPage),
      asksOf('friends'),
    ]);
    return (
      <OutreachHome
        workspaceId={workspaceId}
        businessName={got.workspace.name}
        canManage={got.workspace.permissions.includes('outreach.manage')}
        shown={{
          view: 'friends',
          friends,
          tidy,
          show: shown.show,
          search: shown.search,
          net: shown.net,
          asks,
        }}
      />
    );
  }
  if (shown.view === 'chats') {
    const [got, chats, asks] = await Promise.all([
      workspace,
      api
        .POST('/v1/queries/outreach.chats', {
          body: {
            workspaceId,
            view: shown.chats,
            ...(shown.tag ? { tag: shown.tag } : {}),
            ...(shown.search ? { search: shown.search } : {}),
            page: shown.page,
            ...onNetwork,
          },
        })
        .then(unwrapPage),
      asksOf('chats'),
    ]);
    return (
      <OutreachHome
        workspaceId={workspaceId}
        businessName={got.workspace.name}
        canManage={got.workspace.permissions.includes('outreach.manage')}
        shown={{
          view: 'chats',
          asks,
          chats,
          show: shown.chats,
          tag: shown.tag,
          search: shown.search,
          net: shown.net,
        }}
      />
    );
  }
  if (shown.view === 'partners') {
    const [got, partners, asks] = await Promise.all([
      workspace,
      api
        .POST('/v1/queries/outreach.partners', {
          body: { workspaceId, view: shown.partners, page: shown.page, ...onNetwork },
        })
        .then(unwrapPage),
      // Run now's (decision 129): left out when it can't be had.
      asksOf('people').catch(() => null),
    ]);
    return (
      <OutreachHome
        workspaceId={workspaceId}
        businessName={got.workspace.name}
        canManage={got.workspace.permissions.includes('outreach.manage')}
        shown={{
          view: 'partners',
          partners,
          show: shown.partners,
          net: shown.net,
          page: shown.page,
          asks,
        }}
      />
    );
  }
  if (shown.view === 'playbooks') {
    const [got, list] = await Promise.all([
      workspace,
      api.POST('/v1/queries/outreach.playbook.list', { body: { workspaceId } }).then(unwrapPage),
    ]);
    const canManage = got.workspace.permissions.includes('outreach.manage');
    return (
      <OutreachHome
        workspaceId={workspaceId}
        businessName={got.workspace.name}
        canManage={canManage}
        shown={{ view: 'playbooks', list }}
      />
    );
  }
  if (shown.view === 'results') {
    // The three numbers (decision 70): left out when they can't be had, so the rest still shows.
    const trackingOf = (everyone: boolean) =>
      api
        .POST('/v1/queries/outreach.tracking', {
          body: { workspaceId, period: shown.period, everyone },
        })
        .then((r) => r.data ?? null)
        .catch(() => null);
    // Everyone's steps only for someone who may see them: anyone else asking sees their own.
    const got = await workspace;
    const canManage = got.workspace.permissions.includes('outreach.manage');
    const everyone = shown.everyone && canManage;
    // Which openers work (decision 129: it was under the playbooks): owners and admins see everyone's, anyone else
    // their own. Left out when it can't be had.
    const openersOf = (all: boolean) =>
      api
        .POST('/v1/queries/outreach.openers', { body: { workspaceId, everyone: all } })
        .then((r) => r.data ?? null)
        .catch(() => null);
    const [activity, tracking, openers] = await Promise.all([
      activityOf(everyone),
      trackingOf(everyone),
      openersOf(canManage),
    ]);
    return (
      <OutreachHome
        workspaceId={workspaceId}
        businessName={got.workspace.name}
        canManage={canManage}
        shown={{ view: 'results', activity, tracking, openers, period: shown.period }}
      />
    );
  }
  // Today.
  // These two are started now and awaited with the day's list below: the list waits only on the networks the person
  // works, never on them (speed audit, Nov 2026).
  const asked = asksOf('today');
  // Nothing awaits it till then, so a failure in between is never left unhandled: the await below still throws it.
  asked.catch(() => {});
  // What needs the person: its count leads to Needs you, and a message waiting there stays off the list here.
  const waits = api
    .POST('/v1/queries/outreach.waiting', { body: { workspaceId, items: true } })
    .then((r) => r.data ?? null)
    .catch(() => null);
  const [got, mine] = await Promise.all([
    workspace,
    // The networks the person works, for their cards and the list shown: Facebook's alone when they can't be had.
    api
      .POST('/v1/queries/outreach.automation', { body: { workspaceId } })
      .then((r) => r.data ?? null)
      .catch(() => null),
  ]);
  const nets: readonly Platform[] = mine
    ? networksShown(mine.settings, mine.rules.networksAllowed)
    : ['facebook'];
  const net = networkShown(nets, shown.net);
  // Get ready on each network: whether the person is ready there, and what holds its day, said beside its Start my
  // day (its own playbook counts; the profile never does, decision 90). The network shown's is the Get ready card's,
  // while anything is left on it, the profile's advice among them.
  const readinessOf = (platform: Platform) =>
    api
      .POST('/v1/queries/outreach.readiness', { body: { workspaceId, platform } })
      .then((r) => r.data ?? null)
      .catch(() => null);
  const canManage = got.workspace.permissions.includes('outreach.manage');
  // One part shows at a time (decision 193), and each asks only for what it shows. Every part has the day's list (its
  // count, Heads up, the events) and the network shown's live view (Done today's count and steps). Each network's card
  // is the Overview's: any other part asks for the network shown's alone.
  const todayPart: TodayPart =
    shown.todayPart === 'team' && !canManage ? 'overview' : shown.todayPart;
  const cards = todayPart === 'overview' ? nets : [net];
  // Get ready is the Overview's and the list's (decisions 63 and 90).
  const readyShown = todayPart === 'overview' || todayPart === 'list';
  const [today, lives, helpful, readies, refer, team, plan, asks, waiting] = await Promise.all([
    api
      .POST('/v1/queries/outreach.today', { body: { workspaceId, platform: net } })
      .then(unwrapPage),
    Promise.all(cards.map((p) => liveOf(p))),
    // The helpful post on the network shown: in a group on Facebook, on the person's own feed on LinkedIn.
    todayPart === 'posts'
      ? api
          .POST('/v1/queries/outreach.helpful', { body: { workspaceId, platform: net } })
          .then(unwrapPage)
      : null,
    readyShown ? Promise.all(cards.map((p) => readinessOf(p))) : [],
    // Referrals waiting for the person on the network shown (decision 174), and the asks after two (decision 185), on
    // the list: none when they can't be had.
    todayPart === 'list'
      ? api
          .POST('/v1/queries/outreach.referrals', { body: { workspaceId, platform: net } })
          .then((r) => ({ referrals: r.data?.referrals ?? [], asks: r.data?.asks ?? [] }))
          .catch(() => ({ referrals: [], asks: [] }))
      : { referrals: [], asks: [] },
    // Owners and admins see how each person's extension is doing on the network shown, never their lines or
    // messages (who's on training wheels is on Settings → Team, decision 129).
    todayPart === 'team'
      ? api
          .POST('/v1/queries/outreach.live.team', { body: { workspaceId, platform: net } })
          .then((r) => r.data ?? null)
          .catch(() => null)
      : null,
    // What their computer will do today on the network shown, and about when (decision 195): a line says so when it
    // can't be had.
    todayPart === 'plan'
      ? api
          .POST('/v1/queries/outreach.plan', { body: { workspaceId, platform: net } })
          .then((r) => r.data ?? null)
          .catch(() => null)
      : null,
    asked,
    waits,
  ]);
  const networks = cards.flatMap((platform, i) => {
    const live = lives[i];
    const r = readies[i] ?? null;
    const ready = platform === net ? today.ready : r?.ready;
    return live
      ? [{ platform, live, ready, held: ready === false && r ? notReadyWords(r) : null }]
      : [];
  });
  // Until the person is ready on the network shown, its Get ready shows in place of the day's list (decision 63);
  // once they are, it shows only while the profile there is left, as advice beside the list. Asked again only when
  // the first ask for it couldn't be had.
  const readiness = readyShown
    ? (readies[cards.indexOf(net)] ??
      (today.ready
        ? null
        : await api
            .POST('/v1/queries/outreach.readiness', { body: { workspaceId, platform: net } })
            .then(unwrapPage)) ??
      null)
    : null;
  return (
    <OutreachHome
      workspaceId={workspaceId}
      businessName={got.workspace.name}
      canManage={canManage}
      shown={{
        view: 'today',
        part: todayPart,
        item: shown.item,
        platform: net,
        nets,
        networks,
        today,
        plan,
        helpful,
        referrals: refer.referrals,
        referAsks: refer.asks,
        team,
        asks,
        waiting,
        readiness,
      }}
    />
  );
}
