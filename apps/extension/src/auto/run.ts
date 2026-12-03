/**
 * The extension on its own (docs/outreach.md, decisions 26 to 33), in the background worker: once the person picks
 * **Friend requests, likes and comments on their own** in the panel, it goes down their list for today
 * (packages/core/src/addons/outreach/today.ts) by itself, a step at a time: it confirms requests from people who fit
 * a playbook well, likes a post of someone's a day before their friend request, sends friend requests, and writes
 * comments on good posts with the AI's draft.
 *
 * Messages too, once the person picks a Sending choice (packages/core/src/addons/outreach/sends.ts): it looks each
 * person up on Facebook and drafts a first message, follow-up or reply with the AI, which then waits for their OK in
 * the panel or on the web (one tap, or Approve all), or goes as it is with Everything on its own once their training
 * wheels are off. A reply follows the person's Replies (decision 27): with (b) it goes when the AI found it simple,
 * with (c) always, but never to someone who needs them, who is handed over with a push instead. What's OK'd it sends in Messenger: in the chat when HandsFreeOS knows
 * it, else from their profile's Message; it notes it as its own, and says when one couldn't go and why.
 *
 * It goes in their working hours, in the business's time zone, at random times spread over the day, or straight away
 * at a person's pace once they press **Start my day** (./plan.ts). Each step wakes the background with an alarm, opens
 * the page in a window of its own beside the person's (../tab.ts), checks it's the right person and where things
 * stand, presses the button (../networks/facebook/auto.ts), checks it worked, and notes it in HandsFreeOS as the extension's
 * own (`auto`), which takes it off the list and counts it against the daily limits: the list only ever holds what
 * today's limits have room for. It stops for the day on any warning from Facebook, and when the person presses
 * **Stop for today**. It works only while someone is signed in with somewhere to save and noting is on, and only while
 * Chrome is open.
 *
 * Once a day, at the start of the working day or after Start my day, it first does the jobs that fill that list
 * (./daily.ts, decision 32): it checks their friend requests, saves their groups' members, finds posts and reads their
 * chats, one job a go, a few minutes apart; from 0.112.0 a step on the list goes after each (decision 123), so the
 * day's likes, requests and messages OK'd don't wait for the reading to finish. Then, in the working hours, every hour
 * or two, it looks at the newest posts at the top of their best groups (decision 49), between the day's steps; and when
 * the person lets it post on its own, it puts up today's helpful post once the AI has written it (decision 50).
 *
 * It tells HandsFreeOS what it's doing and each step it takes (../hfos/live.ts, decision 41), and follows the day
 * HandsFreeOS keeps: Start my day and Stop for today pressed in the app, on the phone or here. Only the person's most
 * recently used computer works; on any other it stands by and says why.
 *
 * It takes turns on Facebook with what the person asks of the extension from HandsFreeOS (../asks/run.ts, decision
 * 43), through ./turns.ts: an ask goes first, and the runner carries on after.
 *
 * HandsFreeOS says what's next (decision 195, step 2, from 0.160.0): once its own checks let it work, a go asks
 * HandsFreeOS for its next move (../hfos/plan.ts `planNext`) and does it (`asTold`), each move as its own go does it:
 * the same read, the same step on its list, the same wait, within every limit it keeps. A look for a referral to do
 * and today's helpful post are its own to try when they're sent: done, the go ends there; with none to do it asks
 * once more, for what goes meanwhile. It plans the go itself, by the same rules, as it always has, whenever
 * HandsFreeOS leaves the order to it, can't be reached in time, or sends a move it can't do.
 */
import {
  businessDay,
  workHours,
  workWindow,
  type MessageKind,
} from '@hfos/core/addons/outreach/automation';
import { ASK_FIRST_WORDS } from '@hfos/core/addons/outreach/asks';
import { LIST_MARKS_ON } from '@hfos/core/addons/outreach/lists';
import { standDownWords } from '@hfos/core/addons/outreach/live';
import { DAILY_STEPS, pastLimitWords, type DailyStep } from '@hfos/core/addons/outreach/limits';
import {
  fallbackLikePick,
  LIKE_POSTS_READ,
  likedText,
  LikePickInput,
  neverLike,
  type LikePickOutput,
} from '@hfos/core/addons/outreach/like-pick';
import { visitLine, visitPicks } from '@hfos/core/addons/outreach/keep-warm';
import { LOOKUP_LINES } from '@hfos/core/addons/outreach/today';
import { mentionParts } from '@hfos/core/addons/outreach/referrals';
import { buttonFor } from '@hfos/core/addons/outreach/helper';
import { BOX_SAID_NO, type ProblemHelper } from '@hfos/core/problem-report';
import { messageParts, partPauseMs } from '@hfos/core/addons/outreach/voice';
import {
  AUTO_PLANS,
  sameByKey,
  samePerson,
  withTheirName,
  type AutoJob,
} from '../networks/facebook/auto';
import { linesOf, pageHeading, POSTS_READ } from '../networks/facebook/lookup';
import type { FetchStep } from '../networks/facebook/fetch';
import { facebook } from '../networks/facebook/kit';
import { FRIENDSHIP_WORDS, NO_ADD_FRIEND } from '../networks/facebook/tidy';
import type { ProfileRef, ReadResult, ThreadRef } from '../networks/facebook/types';
import { lookForResearch, researchNext } from '../jobs/comment-research';
import { valueOf, type Hfos, type Job, type JobEnd } from '../jobs/job';
import { nameForms, sameName } from '../networks/facebook/people';
import { FACEBOOK, facebookUrl, profileFromUrl } from '../networks/facebook/urls';
import type {
  AutoStatus,
  Drafts,
  DueAsk,
  DueReferral,
  HfosAnswer,
  HfosAsk,
  ReadyShown,
  ReferralsDue,
  TodayList,
  TodayListItem,
  TodaySoFar,
} from '../hfos/messages';
import { config } from '../hfos/config';
import { follow, loadSettings } from '../hfos/follow';
import { chatCollect, NOTHING_TO_ANSWER, yoursLast } from '../hfos/saves';
import {
  beatSoon,
  dayChange,
  feed,
  jobKind,
  keptFor,
  liveNow,
  onWake,
  pressDay,
  outcomeKind,
  pressWaiting,
} from '../hfos/live';
import { isNoting, noteNeed, takeNote } from '../hfos/noting';
import { clearRetried, handsOver, retryAfterUpdate } from './retry';
import { answer, answerWith, api, call, Refused, savingTo } from '../hfos/session';
import { changeKept, planNext, type ToldNext } from '../hfos/plan';
import { awayNow } from '../away';
import { keepWarning, warnedNow, warningInput } from '../hfos/warned';
import { WorkTab } from '../tab';
import { WATCH_GROUPS } from '@hfos/core/addons/outreach/posts';
import { groupsToWork, watchPosts } from '../jobs/posts';
import { postHelpful } from '../jobs/helpful';
import {
  commentDoing,
  COMMENTS_CLOSED,
  draftComment,
  isCommentWork,
  LOOK_MS,
  NOTHING_TO_SAY,
  sendComment,
  type CommentOutcome,
  type LookingRunner,
} from './comments';
import { lookAtPost } from './post-look';
import { DAILY_DOING, DAILY_NAMES, postSender, runDaily, watchKeywords } from './daily';
import {
  beforeDay,
  beforeDayDoing,
  beforeDayLine,
  doBeforeDay,
  holdsTheDay,
  markOf,
  type BeforeDay,
} from './lists';
import { helpAfter, stepHelp } from './helper';
import { askInLine, inTurn } from './turns';
import {
  afterDaily,
  AGAIN_WORDS,
  answersAnyTime,
  AUTO_STATE_KEY,
  DAILY_JOBS,
  FINDING_JOBS,
  freshState,
  gapAfter,
  HELPFUL_AGAIN_MS,
  helpfulDue,
  referDue,
  REFER_AGAIN_MS,
  REFUSED_IN_A_ROW,
  refusedAfter,
  IDLE_MS,
  isState,
  listTurn,
  lookOutsideAt,
  needOf,
  nextDaily,
  nextRound,
  nextStart,
  nextWatch,
  repliedAfter,
  replyWaiting,
  roundDue,
  soonestAgain,
  STARTED_GAP_MS,
  stillReplied,
  watchDue,
  withReplied,
  workKey,
  withoutRequests,
  workLeft,
  type AutoKind,
  type AutoState,
  type DailyJob,
  type DoneKind,
  type Work,
  listSays,
  retryWake,
} from './plan';

export const AUTO_ALARM = 'hfos-auto';

/** While Facebook draws what a press opened. */
const SETTLE_MS = 1_500;
/** Messenger's page after Message, read again this often, this many times at most, till its chat shows who it's with. */
const CHAT_LOOK_MS = 500;
const CHAT_LOOKS = 8;
/** How long a button is looked for; the box asking to be sure, less. */
const WAIT_MS = 8_000;
const WAIT_OPTIONAL_MS = 3_000;
/** After something went wrong, it tries again this much later. */
const AGAIN_MS = 15 * 60_000;
/** While noting is off, or nobody has picked a business, it looks again this often. */
const LOOK_AGAIN_MS = 30 * 60_000;
/** While an ask the person made goes first, the runner looks again after this. */
const ASK_FIRST_MS = 2 * 60_000;

const tab = new WorkTab('window');
/** The runner's window's tab, while it's open: what the person sees there isn't theirs to note. */
export const runnerTabId = (): number | null => tab.tabId;
let busy = false;
/**
 * Stop for today was pressed (here, in the app or on the phone), or another computer works now: a once-a-day job
 * under way ends at its next page.
 */
let stopAsked = false;
/** A beat's answer asked it to end what it was doing while a go was under way: one more go once that ends. */
let haltAgain = false;
/** Someone wrote back while a go was under way (decision 125): one more go once that ends, for their reply. */
let repliedAgain = false;

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

// ------------------------------------------------------------------------------------------------- state

async function stateNow(): Promise<AutoState> {
  try {
    const value: unknown = (await chrome.storage.local.get(AUTO_STATE_KEY))[AUTO_STATE_KEY];
    return isState(value) ? value : freshState(null);
  } catch {
    return freshState(null);
  }
}

/** The last change to the state, which the next waits for: a job's progress lines never land over what came after. */
let writing: Promise<unknown> = Promise.resolve();

function setState(change: Partial<AutoState>): Promise<AutoState> {
  const write = writing.then(async () => {
    const next = { ...(await stateNow()), ...change };
    await chrome.storage.local.set({ [AUTO_STATE_KEY]: next });
    return next;
  });
  writing = write.catch(() => undefined);
  // HandsFreeOS hears what changed within a couple of seconds (../hfos/live.ts).
  beatSoon();
  return write;
}

/** A new line for the person; one that needs them says so (`needs`), and the next line clears it. */
const say = (line: string, more: Partial<AutoState> = {}) =>
  setState({ line, lineAt: Date.now(), needs: false, ...more });

/** Goes next at `when`, or not at all. */
async function goAt(when: number | null): Promise<void> {
  if (when === null) await chrome.alarms.clear(AUTO_ALARM);
  else await chrome.alarms.create(AUTO_ALARM, { when: Math.max(when, Date.now() + 30_000) });
  await setState({ nextAt: when });
}

async function closeWindow(): Promise<void> {
  await tab.close();
  await setState({ tabId: null });
}

// ------------------------------------------------------------------------------------------------- Facebook

/**
 * What a step came to: done, or passed over and why, with `need` when it's one the person can do themselves (a button
 * or box it couldn't find, a different page, Facebook not taking it: handed to them, decision 42); or a reason to stop
 * for the day.
 */
type Outcome =
  | { readonly done: true; readonly line: string; readonly helper?: ProblemHelper }
  | {
      readonly done: false;
      readonly line: string;
      readonly need?: true;
      /** Worth the AI helper's look though it isn't handed over: a like it couldn't press (decision 142). */
      readonly look?: true;
      /** Found done already (connected, asked, friends already): nothing's left to do, so it's no failure (decision 145). */
      readonly skip?: true;
      /**
       * Facebook didn't take it and said why in a box of its own over the page (decision 192): two friend requests in a
       * row like that, and it sends no more today.
       */
      readonly refused?: true;
      /** What the AI helper did inside the step, for its report (decision 142). */
      readonly helper?: ProblemHelper;
    }
  | { readonly stop: string };

async function read(): Promise<ReadResult> {
  const answered = await tab.ask({ type: 'hfos-read' });
  if (!answered.ok) throw new Error(answered.error);
  return answered.result;
}

/** Stops for the day on a warning on the page, noting it in HandsFreeOS once. */
async function warnedOn(page: ReadResult, businessId: string): Promise<string | null> {
  if (!page.warnings.length) return null;
  const fresh = await keepWarning(page.warnings);
  if (fresh.length)
    await answer({ type: 'hfos-warning', input: warningInput(businessId, fresh, page.url) });
  return `Stopped: Facebook says “${page.warnings[0]}”. The extension stops for today, and your daily limits are halved for a week.`;
}

/** Presses the way along a path, the furthest step on the page each time. Whether it got to the end. */
async function pressPath(steps: readonly FetchStep[]): Promise<boolean> {
  let from = 0;
  while (from < steps.length) {
    const went = await tab.ask({
      type: 'hfos-fetch-path',
      steps,
      from,
      waitMs: WAIT_MS,
      tidy: true,
    });
    if (!went.ok) throw new Error(went.error);
    if (went.at === undefined) return false;
    from = went.at + 1;
    await pause(SETTLE_MS);
  }
  return true;
}

/** The box asking to be sure, when Facebook shows one. */
async function sure(steps: readonly FetchStep[]): Promise<void> {
  for (const step of steps) {
    const went = await tab.ask({
      type: 'hfos-fetch-step',
      step,
      waitMs: step.optional ? WAIT_OPTIONAL_MS : WAIT_MS,
      tidy: true,
    });
    if (!went.ok) throw new Error(went.error);
    if (went.result === 'done') await pause(SETTLE_MS);
  }
}

const profileOf = (url: string | null): ProfileRef | null => {
  try {
    return url ? profileFromUrl(new URL(url)) : null;
  } catch {
    return null;
  }
};

/**
 * Who a step on the list is for, as HandsFreeOS keeps them: their profile's link, with their number when it's kept
 * too. Their chats link to them by it, and it stays theirs when their name or username changes.
 */
function keptOf(item: TodayListItem): ProfileRef | null {
  const kept = profileOf(item.profileUrl);
  const id = item.platformId ?? null;
  return kept && !kept.id && id && /^\d{1,20}$/.test(id) ? { ...kept, id } : kept;
}

/** What the runner says of a profile Facebook won't show. */
const PROFILE_UNAVAILABLE = 'Facebook says their profile isn’t available right now';
const POST_UNAVAILABLE = 'Facebook says it isn’t available any more';
/** What it says when Facebook's said no to friend requests too often in a row today (decision 192). */
const REQUESTS_OFF = `Facebook said no to ${REFUSED_IN_A_ROW} friend requests in a row, each in a box of its own, so no more friend requests today. Likes, comments and messages go on, and your limits stay as they are.`;

/**
 * Opens someone's profile and checks it's them: the page and its profile, and the profile to note the step against
 * (the one kept, with what the page added); or what stopped it.
 */
async function openProfile(
  item: TodayListItem,
  businessId: string,
): Promise<
  | { readonly page: ReadResult; readonly profile: ProfileRef; readonly noted: ProfileRef }
  | { readonly outcome: Outcome }
> {
  const want = keptOf(item);
  if (!want) return { outcome: { done: false, line: `${item.name}: no profile link kept` } };
  await tab.open(want.url);
  await setState({ tabId: tab.tabId });
  const page = await read();
  const stop = await warnedOn(page, businessId);
  if (stop) return { outcome: { stop } };
  // Facebook shows "This content isn't available right now" where their profile was: they blocked the person, or
  // closed or hid it. Nothing's left to try and nothing went wrong, so it isn't reported (the problem report of 13 Nov
  // 2026, a message that said it couldn't find Message on their profile).
  if (page.profile?.unavailable)
    return { outcome: { done: false, line: `${item.name}: ${PROFILE_UNAVAILABLE}`, skip: true } };
  const shown = page.profile?.profile ?? null;
  if (!page.profile || !shown || !samePerson(shown, page.profile.name, want, item.name))
    return {
      outcome: { done: false, line: `${item.name}: Facebook showed a different page`, need: true },
    };
  const noted = {
    id: want.id ?? shown.id,
    username: want.username ?? shown.username,
    url: want.url,
  };
  return { page, profile: shown, noted };
}

const now = () => new Date().toISOString();

/** Add friend, or Confirm their request, on their profile. */
async function onProfile(item: TodayListItem, job: AutoJob, businessId: string): Promise<Outcome> {
  const plan = AUTO_PLANS[job];
  const opened = await openProfile(item, businessId);
  if ('outcome' in opened) return opened.outcome;
  const { friendship } = opened.page.profile!;
  if (friendship === plan.after)
    return { done: false, line: `${item.name}: done already`, skip: true };
  // No Add friend at all, only Message or Follow: Facebook lets only friends of friends ask them, or only lets people
  // follow them. Nobody can send it, so it's passed over, with nothing for the AI helper or the person to do, and
  // HandsFreeOS remembers it so Today never picks them for one again (decision 156). Not remembered, it's still
  // passed over: the next pass that meets them says so again.
  if (friendship === 'unknown' && opened.page.profile!.noAddFriend && job === 'friend_request') {
    if (item.profileId)
      await call(
        api().POST('/v1/commands/outreach.request.closed', {
          body: { workspaceId: businessId, profileId: item.profileId },
        }),
        businessId,
      ).catch(() => undefined);
    return { done: false, line: `${item.name}: ${NO_ADD_FRIEND}`, skip: true };
  }
  // Facebook's buttons didn't say where things stand: maybe a new layout, so the AI helper looks and the step is the
  // person's (decision 145). Anywhere else Facebook says, there's nothing to do.
  if (friendship === 'unknown')
    return {
      done: false,
      line: `${item.name}: Facebook says ${FRIENDSHIP_WORDS.unknown}`,
      need: true,
    };
  if (friendship !== plan.before)
    return {
      done: false,
      line: `${item.name}: Facebook says ${FRIENDSHIP_WORDS[friendship]}`,
      skip: true,
    };
  const press = () => pressPath(withTheirName(plan.path, [opened.page.profile!.name, item.name]));
  const missing = `couldn’t find “${plan.path[0]!.words[0]}”`;
  // Its button moved, or something's over it: the AI helper finds it, on this page that's theirs (decision 142).
  const help = stepHelp(tab, answer as Hfos, {
    businessId,
    platform: facebook.platform,
    step: job,
    theirName: item.name,
    button: buttonFor(facebook.platform, job)!,
  });
  if (!(await press()) && !(await help.press(missing, press)))
    return {
      done: false,
      line: `${item.name}: ${missing}`,
      need: true,
      helper: await help.end(false),
    };
  await sure(plan.then);
  await pause(SETTLE_MS);
  const page = await read();
  const stop = await warnedOn(page, businessId);
  if (stop) return { stop };
  if (page.profile?.friendship !== plan.after) {
    // A box over the page that wasn't there before the press: Facebook's answer, a no (decision 192), in its words.
    const box = (page.boxes ?? []).find((words) => !(opened.page.boxes ?? []).includes(words));
    return {
      done: false,
      line: box
        ? `${item.name}: Facebook ${BOX_SAID_NO}: “${box}”`
        : `${item.name}: Facebook didn’t take it`,
      need: true,
      ...(box ? { refused: true as const } : {}),
      helper: await help.end(false),
    };
  }
  const helper = await help.end(true);
  const to = { name: page.profile.name ?? item.name, profile: opened.noted };
  if (job === 'confirm') {
    await takeNote({
      type: 'hfos-answered',
      answered: { answer: 'confirm', to, mutualFriends: page.profile.mutualFriends, auto: true },
      at: now(),
    });
    return { done: true, line: `Confirmed ${item.name}’s friend request`, helper };
  }
  await takeNote({
    type: 'hfos-noted',
    step: {
      kind: 'friend_request',
      to,
      group: null,
      postUrl: null,
      thread: null,
      replying: null,
      auto: true,
    },
    at: now(),
  });
  return { done: true, line: `Sent ${item.name} a friend request`, helper };
}

/** Comments the day's limit still has room for, as the list said this pass: a warm-up comment takes one. */
let commentsLeft = 0;

/**
 * Likes one of their latest posts, a day before their friend request (decision 33): the AI picks one to do with the
 * business, else about them, never one about grief, illness or trouble (`outreach.like.pick`; the words alone pick
 * when it can't be asked). None, or none fit: the request goes without. A post to do with the business gets the AI's
 * short comment under it too, while the day's comments have room (the main offer plan's warm-up).
 */
async function warmUp(item: TodayListItem, businessId: string): Promise<Outcome> {
  // A partner's warm-up comes before the ask about partnering (decision 81), not a friend request.
  const after =
    item.kind === 'partner_warm_up'
      ? { without: 'the ask about partnering goes without', next: 'the ask comes tomorrow' }
      : {
          without: 'their friend request goes without',
          next: 'their friend request comes tomorrow',
        };
  const opened = await openProfile(item, businessId);
  if ('outcome' in opened) return opened.outcome;
  const theirs = await tab.ask({
    type: 'hfos-their-posts',
    profile: opened.profile,
    most: LIKE_POSTS_READ,
  });
  if (!theirs.ok) throw new Error(theirs.error);
  /** `look`: worth the AI helper's look at what stopped it, though the step isn't handed over (decision 142). */
  const missed = async (line: string, look = false): Promise<Outcome> => {
    await call(
      api().POST('/v1/commands/outreach.warm_up.missed', {
        body: { workspaceId: businessId, profileId: item.profileId! },
      }),
      businessId,
    );
    return look ? { done: false, line, look } : { done: false, line };
  };
  // A visit while they decide on the request (decision 161): its new likes, and nothing after them.
  if (item.keepWarm) {
    const picks = visitPicks(theirs.posts, item.keepWarm.likes, neverLike);
    if (!picks.length) {
      // Nothing new to like: HandsFreeOS hears it, and it counts as the visit.
      const line = visitLine(item.name, facebook.platform, 0, item.keepWarm?.hi === true);
      await missed(line);
      return { done: true, line };
    }
    let liked = 0;
    for (const i of picks) {
      if (liked) await pause(SETTLE_MS);
      const post = theirs.posts[i]!;
      const went = await tab.ask({
        type: 'hfos-like-post',
        profile: opened.profile,
        index: i,
        url: post.url,
      });
      if (!went.ok) throw new Error(went.error);
      if (went.result === 'none' || went.result === 'not_sent') {
        if (liked) break;
        return missed(`Couldn’t like ${item.name}’s post on this visit`, true);
      }
      await pause(SETTLE_MS);
      const stop = await warnedOn(await read(), businessId);
      if (stop) return { stop };
      await takeNote({
        type: 'hfos-noted',
        step: {
          kind: 'like',
          to: { name: opened.page.profile!.name ?? item.name, profile: opened.noted },
          group: null,
          postUrl: went.postUrl ?? post.url ?? null,
          thread: null,
          replying: null,
          auto: true,
          postText: likedText(post),
        },
        at: now(),
      });
      liked++;
    }
    return {
      done: true,
      line: visitLine(item.name, facebook.platform, liked, item.keepWarm?.hi === true),
    };
  }
  if (!theirs.posts.length) {
    const line = `No post of ${item.name}’s to like: ${after.without}`;
    if (!theirs.none) return missed(line);
    // Facebook says they have no posts, or shows none with a Like: nothing's left to try, and nothing went wrong to
    // report (decision 145's skip).
    await missed(line);
    return { done: false, line, skip: true };
  }
  const posts = theirs.posts.map((p) => ({
    text: p.text,
    pictures: [...p.pictures],
    when: p.when,
  }));
  // One they liked already warms them up as well as a new one.
  const likedAlready = theirs.posts.findIndex((p) => p.liked);
  let pick: LikePickOutput;
  if (likedAlready >= 0)
    pick = { pick: likedAlready, about: null, why: null, by: 'words', comment: null };
  else {
    const asked = await answer({
      type: 'hfos-like-pick',
      workspaceId: businessId,
      input: { profileId: item.profileId!, posts },
    });
    pick = asked.ok
      ? (asked.value as LikePickOutput)
      : fallbackLikePick(LikePickInput.parse({ profileId: item.profileId!, posts }).posts);
  }
  if (pick.pick === null)
    return missed(`None of ${item.name}’s posts were right to like: ${after.without}`);
  const chosen = theirs.posts[pick.pick]!;
  const liked = await tab.ask({
    type: 'hfos-like-post',
    profile: opened.profile,
    index: pick.pick,
    url: chosen.url,
  });
  if (!liked.ok) throw new Error(liked.error);
  if (liked.result === 'none' || liked.result === 'not_sent')
    return missed(`Couldn’t like ${item.name}’s post: ${after.without}`, true);
  await pause(SETTLE_MS);
  const stop = await warnedOn(await read(), businessId);
  if (stop) return { stop };
  await takeNote({
    type: 'hfos-noted',
    step: {
      kind: 'like',
      to: { name: opened.page.profile!.name ?? item.name, profile: opened.noted },
      group: null,
      postUrl: liked.postUrl ?? chosen.url ?? null,
      thread: null,
      replying: null,
      auto: true,
      postText: likedText(chosen),
      why: pick.why,
    },
    at: now(),
  });
  const about = pick.why ? ` (${pick.why.replace(/[.!]$/, '')})` : '';
  const commented =
    pick.comment && commentsLeft > 0
      ? await warmComment(item, businessId, opened.noted, {
          url: liked.postUrl ?? chosen.url ?? null,
          text: pick.comment,
          postText: likedText(chosen),
        })
      : null;
  if (commented && 'stop' in commented) return commented;
  return {
    done: true,
    line:
      liked.result === 'already'
        ? `${item.name}’s post was liked already: ${after.next}`
        : commented
          ? `Liked and commented on a post of ${item.name}’s${about}: ${after.next}`
          : `Liked a post of ${item.name}’s${about}: ${after.next}`,
  };
}

/**
 * The warm-up comment under the post just liked, noted as a comment like any other (it counts against the day's
 * comments). Null when it couldn't go: the like stands on its own.
 */
async function warmComment(
  item: TodayListItem,
  businessId: string,
  author: ProfileRef,
  post: { readonly url: string | null; readonly text: string; readonly postText: string | null },
): Promise<{ readonly stop: string } | { readonly done: true } | null> {
  if (!post.url) return null;
  await tab.open(post.url);
  await setState({ tabId: tab.tabId });
  const stop = await warnedOn(await read(), businessId);
  if (stop) return { stop };
  const wrote = await tab.ask({ type: 'hfos-comment', text: post.text });
  if (!wrote.ok || wrote.result !== 'done') return null;
  await pause(SETTLE_MS);
  const after = await warnedOn(await read(), businessId);
  if (after) return { stop: after };
  commentsLeft--;
  await takeNote({
    type: 'hfos-noted',
    step: {
      kind: 'comment',
      to: { name: item.name, profile: author },
      group: null,
      postUrl: post.url,
      thread: null,
      replying: null,
      auto: true,
      postText: post.postText,
      commentText: post.text,
    },
    at: now(),
  });
  return { done: true };
}

/**
 * Writes the AI's comment under a good post in their groups (decision 20). From 0.144.0 the post's own page opens
 * first, and its picture or its video's frames go with the draft (decision 172), as on Instagram.
 */
async function comment(item: TodayListItem, businessId: string): Promise<Outcome> {
  const author = profileOf(item.profileUrl);
  if (!author || !item.postUrl || !item.postId)
    return { done: false, line: `${item.name}’s post: no link kept` };
  await tab.open(item.postUrl);
  await setState({ tabId: tab.tabId });
  const page = await read();
  const stop = await warnedOn(page, businessId);
  if (stop) return { stop };
  // Facebook shows "This content isn't available right now" where the post was: whoever wrote it deleted it, or hid
  // it, after it was found. Nothing's left to comment on and nothing went wrong, so nothing is drafted or reported
  // (the problem report of 21 Nov 2026, which said it couldn't find the box to comment in).
  if (page.unavailable)
    return { done: false, line: `${item.name}’s post: ${POST_UNAVAILABLE}`, skip: true };
  await pause(LOOK_MS);
  const look = await lookAtPost(commenting, { profile: author, postUrl: item.postUrl });
  const drafted = await answer({
    type: 'hfos-draft',
    workspaceId: businessId,
    input: { kind: 'comment', postId: item.postId, ...(look ? { look } : {}) },
  });
  if (!drafted.ok) return { done: false, line: `${item.name}’s post: ${drafted.problem.message}` };
  const text = (drafted.value as { drafts: readonly string[] }).drafts[0];
  // No comment is the right answer when there's nothing real to say (decision 165): no failure (from 0.141.3).
  if (!text) return { done: false, line: `${item.name}’s post: ${NOTHING_TO_SAY}`, skip: true };
  const wrote = await tab.ask({ type: 'hfos-comment', text });
  if (!wrote.ok) throw new Error(wrote.error);
  if (wrote.result === 'none')
    return {
      done: false,
      line: `${item.name}’s post: couldn’t find the box to comment in`,
      need: true,
    };
  // Whoever posted it limited who can comment: nobody can write there, so it's no failure (from 0.141.1).
  if (wrote.result === 'closed')
    return { done: false, line: `${item.name}’s post: ${COMMENTS_CLOSED}`, skip: true };
  if (wrote.result !== 'done')
    return {
      done: false,
      line: `${item.name}’s post: Facebook didn’t take the comment`,
      need: true,
    };
  await pause(SETTLE_MS);
  const after = await warnedOn(await read(), businessId);
  if (after) return { stop: after };
  await takeNote({
    type: 'hfos-noted',
    step: {
      kind: 'comment',
      to: { name: item.name, profile: author },
      group: null,
      postUrl: item.postUrl,
      thread: null,
      replying: null,
      auto: true,
      // The AI's words, not the person's: kept for the Results tab.
      postText: item.post,
      commentText: text,
    },
    at: now(),
  });
  const from = look ? (look.kind === 'video' ? ', from its video' : ', from its picture') : '';
  return { done: true, line: `Commented on ${item.name}’s post${from}` };
}

// ------------------------------------------------------------------------------------------------- messages

/**
 * What their profile and business page say, for the AI (decision 21), read in the runner's window; empty when it
 * couldn't look, which still lets the draft be written from what HandsFreeOS knows. A warning stops it.
 */
async function lookUpIn(
  item: TodayListItem,
  businessId: string,
): Promise<{ readonly lines: string[] } | { readonly stop: string }> {
  if (!item.profileUrl) return { lines: [] };
  const opened = await openProfile(item, businessId);
  if ('outcome' in opened) return 'stop' in opened.outcome ? opened.outcome : { lines: [] };
  const lines = linesOf(opened.page, null, POSTS_READ);
  const business = opened.page.pages?.[0];
  if (business?.profile) {
    await tab.open(business.profile.url);
    const page = await read();
    const stop = await warnedOn(page, businessId);
    if (stop) return { stop };
    lines.push(pageHeading(opened.page, business), ...linesOf(page, business.name, 1));
  }
  return { lines: [...new Set(lines.filter(Boolean))].slice(0, LOOKUP_LINES) };
}

/**
 * Their chat as it is now, before a reply to them is drafted (docs/outreach.md, decisions 65 to 67): opened in
 * Messenger and brought into HandsFreeOS, so the AI reads what they answered. A reply seen in the list carries no
 * words (src/hfos/replies.ts), so this is where they come from. One that can't be opened is drafted from what
 * HandsFreeOS has; a warning stops it.
 */
async function bringInChat(
  item: TodayListItem,
  businessId: string,
): Promise<{ readonly stop: string } | Outcome | null> {
  if (!item.threadKey) return null;
  const opened = await openChat(item, businessId);
  if ('outcome' in opened) return 'stop' in opened.outcome ? opened.outcome : null;
  const page = await read();
  const built = page.chat ? chatCollect(page.chat, new Date(), null) : null;
  if (built)
    await answer({
      type: 'hfos-collect-chats',
      input: { workspaceId: businessId, platform: facebook.platform, chats: [built] },
    });
  if (yoursLast(page.chat))
    return { done: false, line: `${item.name}: ${NOTHING_TO_ANSWER}`, skip: true };
  return null;
}

/**
 * Drafts a message to someone on the list with the AI, after looking them up (and, for a reply, bringing in their
 * chat), and hands it to HandsFreeOS: it waits for the person's OK, or goes as it is. A reply to someone who said yes
 * comes back as the next step, the video or the link, and goes as that.
 */
async function draftMessage(item: TodayListItem, businessId: string): Promise<Outcome> {
  if (item.kind === 'reply' || item.kind === 'partner_reply') {
    const stopped = await bringInChat(item, businessId);
    if (stopped) return stopped;
  }
  const looked = await lookUpIn(item, businessId);
  if ('stop' in looked) return looked;
  const drafted = await answer({
    type: 'hfos-draft',
    workspaceId: businessId,
    input: {
      kind: item.kind as MessageKind,
      profileId: item.profileId,
      chatId: item.chatId,
      lookup: looked.lines,
    },
  });
  if (!drafted.ok) return { done: false, line: `${item.name}: ${drafted.problem.message}` };
  const { drafts, opener, simple, unanswered, kind: draftedKind } = drafted.value as Drafts;
  // What the drafts are for: the kind asked for, or after a yes, the next step.
  const kind = (draftedKind ?? item.kind) as MessageKind;
  const text = drafts[0];
  if (!text) return { done: false, line: `${item.name}: the AI had nothing to write` };
  const queued = await call(
    api().POST('/v1/commands/outreach.send.queue', {
      body: {
        workspaceId: businessId,
        profileId: item.profileId!,
        kind,
        chatId: item.chatId,
        threadKey: item.threadKey,
        text,
        opener: kind === 'opener' ? opener : null,
        simple: kind === 'reply' && simple,
        // Something Knowledge doesn't answer: it waits for the person (decision 122).
        unanswered: kind === 'reply' ? (unanswered ?? null) : null,
      },
    }),
    businessId,
  );
  return {
    done: true,
    line:
      queued.state === 'approved'
        ? `Wrote a message to ${item.name}: it goes soon`
        : `Wrote a message to ${item.name}: it waits for your OK`,
  };
}

/**
 * Opens the chat with them: theirs in Messenger when it's known, else their profile's Message. With the name Facebook
 * showed for them, on the chat or their profile, checked as theirs. To send in (`sending`), a chat in Messenger counts
 * only when it links to them by a key HandsFreeOS keeps too, by number or by username: by its name alone it could be
 * someone else's with the same name, so their profile's Message opens their chat instead, and the chat kept is noted
 * with the message when it showed their name. One that links to someone else is someone else's.
 */
async function openChat(
  item: TodayListItem,
  businessId: string,
  sending = false,
): Promise<
  | {
      readonly profile: ProfileRef;
      readonly thread: ThreadRef | null;
      readonly name: string | null;
    }
  | { readonly outcome: Outcome }
> {
  const want = keptOf(item);
  let kept: ThreadRef | null = null;
  if (item.threadKey) {
    await tab.open(`${FACEBOOK}/messages/t/${encodeURIComponent(item.threadKey)}/`);
    await setState({ tabId: tab.tabId });
    const page = await read();
    const stop = await warnedOn(page, businessId);
    if (stop) return { outcome: { stop } };
    const chat = page.chat;
    const keyed = sameByKey(chat?.profile ?? null, want);
    const named = chat?.name != null && sameNames(chat.name, item.name);
    const profile = want ?? chat?.profile ?? null;
    const different = {
      outcome: { done: false, line: `${item.name}: Messenger showed a different chat` },
    };
    if (chat && profile && keyed) return { profile, thread: chat.thread, name: chat.name };
    if (!sending) {
      if (!chat || !(keyed ?? named) || !profile) return different;
      return { profile, thread: chat.thread, name: chat.name };
    }
    if (keyed === false) return different;
    if (chat && named) kept = chat.thread;
  }
  const opened = await openProfile(item, businessId);
  if ('outcome' in opened) return opened;
  // The chat windows open before it are noted first: none of those is taken for theirs by a name (../networks/facebook/auto.ts).
  const pressed = await tab.ask({ type: 'hfos-open-message', profile: opened.noted });
  if (!pressed.ok)
    return {
      outcome: { done: false, line: `${item.name}: couldn’t find “Message” on their profile` },
    };
  await pause(SETTLE_MS);
  let page = await read();
  // On Messenger's page, the chat may draw a while after its address shows: read again till it shows who it's with.
  for (let look = 0; page.kind === 'chat' && !page.chat?.profile && look < CHAT_LOOKS; look++) {
    await pause(CHAT_LOOK_MS);
    page = await read();
  }
  const stop = await warnedOn(page, businessId);
  if (stop) return { outcome: { stop } };
  const name = opened.page.profile!.name;
  // Message may take the tab to their chat in Messenger, which links to them by number: the chat their own profile's
  // Message opened, when it shows the name their profile does, so its key is theirs too.
  const chat = page.chat;
  const learned =
    chat?.profile &&
    name &&
    chat.name &&
    sameByKey(chat.profile, opened.noted) === null &&
    sameNames(chat.name, name)
      ? {
          ...opened.noted,
          id: opened.noted.id ?? chat.profile.id,
          username: opened.noted.username ?? chat.profile.username,
        }
      : opened.noted;
  return { profile: learned, thread: chat?.thread ?? kept, name };
}

/** Whether two names are the same person's as Facebook shows them: whole, or without a nickname. */
const sameNames = (a: string, b: string) =>
  nameForms(a).some((one) => nameForms(b).some((other) => sameName(one, other)));

/** Says how a send went in HandsFreeOS. One the person skipped meanwhile went anyway: nothing more to say. */
async function sendDone(sendId: string, businessId: string, sent: boolean, why: string | null) {
  try {
    await call(
      api().POST('/v1/commands/outreach.send.done', {
        body: { workspaceId: businessId, sendId, sent, why },
      }),
      businessId,
    );
  } catch (error) {
    if (!(error instanceof Refused) || error.problem.status !== 404) throw error;
  }
}

/**
 * Their number, from the chat window their profile's Message opened, checked on Facebook (the owner's report of
 * 30 Oct 2026): a small chat window links to someone by number, someone may be kept by username alone, and Facebook
 * puts no cursor in a window that opens while the runner's is behind the person's, so no window could count as theirs.
 * The number the one window that opened with their name links to is opened as a profile, and it's theirs only when
 * Facebook shows that profile at their username. Their Message is pressed again there, and the message goes only into
 * the window that links to them by that number. Null when it isn't shown to be theirs; a warning stops it.
 */
async function theirKey(
  them: ProfileRef,
  linked: ProfileRef,
  businessId: string,
): Promise<{ readonly profile: ProfileRef | null } | { readonly stop: string }> {
  if (!linked.id || linked.username || them.id || !them.username) return { profile: null };
  await tab.open(`${FACEBOOK}/profile.php?id=${encodeURIComponent(linked.id)}`);
  await setState({ tabId: tab.tabId });
  const page = await read();
  const stop = await warnedOn(page, businessId);
  if (stop) return { stop };
  const shown = page.profile?.profile ?? null;
  if (!shown || sameByKey(shown, them) !== true) return { profile: null };
  const profile = { ...them, id: linked.id };
  const pressed = await tab.ask({ type: 'hfos-open-message', profile });
  if (!pressed.ok) return { profile: null };
  await pause(SETTLE_MS);
  return { profile };
}

/** A message typed in their chat: sent (or partly, said in `partly`), not sent and why, or a warning that stopped it. */
type Typed =
  | {
      readonly sent: true;
      readonly profile: ProfileRef;
      readonly thread: ThreadRef | null;
      readonly partly: string | null;
    }
  | { readonly sent: false; readonly line: string; readonly skip?: true }
  | { readonly stop: string };

/**
 * Types a message in their chat in Messenger, opened as `openChat` checks it's theirs: as a few short texts, a few
 * seconds apart, when the person texts that way (@hfos/core/addons/outreach/voice), each part between blank lines its
 * own. Nothing is noted here.
 */
async function typeMessage(
  item: TodayListItem,
  text: string,
  businessId: string,
  split: boolean,
): Promise<Typed> {
  const chat = await openChat(item, businessId, true);
  if ('outcome' in chat) {
    const o = chat.outcome;
    if ('stop' in o) return o;
    return { sent: false, line: o.line, ...('skip' in o && o.skip === true ? { skip: true } : {}) };
  }
  const parts = messageParts(text, split);
  // Whose chat it goes in: the tab types only into one it shows is with them, by their profile, or by the name
  // Facebook showed for them where a chat links to nobody.
  const names = chat.name ? [chat.name] : [];
  let profile = chat.profile;
  // Once a text has gone, the message has: the rest is said, not tried again.
  let partly: string | null = null;
  for (const [i, part] of parts.entries()) {
    // The next text a few seconds after, as long as typing it takes.
    if (i > 0) await pause(partPauseMs(part, Math.random()));
    // After the last, the window it went in is closed, so they don't pile up from send to send.
    const close = i === parts.length - 1 ? ({ close: true } as const) : {};
    let wrote = await tab.ask({ type: 'hfos-message', text: part, profile, names, ...close });
    // The window their Message opened links to them by a key HandsFreeOS doesn't keep: that key, once Facebook shows
    // it's theirs, and only then is it asked again.
    if (i === 0 && wrote.ok && wrote.result === 'none' && wrote.linksTo) {
      const checked = await theirKey(profile, wrote.linksTo, businessId);
      if ('stop' in checked) return checked;
      if (!checked.profile)
        return {
          sent: false,
          line: `${item.name}: couldn’t make sure the chat that opened was theirs, so nothing was sent`,
        };
      profile = checked.profile;
      wrote = await tab.ask({ type: 'hfos-message', text: part, profile, names, ...close });
    }
    const why = !wrote.ok
      ? wrote.error
      : wrote.result === 'none'
        ? `couldn’t find a chat open with them${i === 0 ? ', so nothing was sent' : ''}`
        : wrote.result === 'not_theirs' && wrote.left
          ? `its typing went into ${wrote.left.with ? `the chat box with ${wrote.left.with}` : 'another chat’s box'} too and couldn’t be taken out, so delete it there before you send that chat${i === 0 ? '; nothing was sent' : ''}`
          : wrote.result === 'not_theirs'
            ? `its typing didn’t stay in their chat, so it took it out${i === 0 ? ' and sent nothing' : ''}`
            : wrote.result !== 'done'
              ? 'Facebook didn’t take the message'
              : null;
    if (why === null) continue;
    if (i === 0) return { sent: false, line: `${item.name}: ${why}` };
    partly = `Sent ${item.name} ${i} of ${parts.length} texts, then: ${why}`;
    break;
  }
  return { sent: true, profile, thread: chat.thread, partly };
}

/** A line about someone without their name in front, as HandsFreeOS keeps why. */
const withoutName = (line: string, name: string) => {
  const lead = `${name}: `;
  return line.startsWith(lead) ? line.slice(lead.length) : line;
};

/**
 * Sends a message OK'd (or let go as it is) in Messenger (`typeMessage`), and notes it as its own.
 */
async function sendMessage(
  item: TodayListItem,
  businessId: string,
  split: boolean,
): Promise<Outcome> {
  const send = item.send!;
  const typed = await typeMessage(item, send.text, businessId, split);
  if ('stop' in typed) return typed;
  if (!typed.sent) {
    await sendDone(send.sendId, businessId, false, withoutName(typed.line, item.name));
    return typed.skip
      ? { done: false, line: typed.line, skip: true }
      : { done: false, line: typed.line };
  }
  await takeNote({
    type: 'hfos-noted',
    step: {
      kind: 'message',
      to: { name: item.name, profile: typed.profile },
      group: null,
      postUrl: null,
      thread: typed.thread,
      replying: item.kind === 'reply' || item.kind === 'partner_reply',
      auto: true,
    },
    at: now(),
  });
  await sendDone(send.sendId, businessId, true, null);
  await pause(SETTLE_MS);
  const stop = await warnedOn(await read(), businessId);
  if (stop) return { stop };
  return { done: true, line: typed.partly ?? `Sent ${item.name} a message` };
}

// ------------------------------------------------------------------------------------------------- referrals

/**
 * Whom a referral or an ask after two is for, as the chat steps take someone on the list: their name, their profile
 * and number, and their chat when it's kept. Those steps read nothing else of it.
 */
const listItemOf = (who: DueReferral | DueAsk): TodayListItem =>
  ({
    kind: 'follow_up',
    name: who.name,
    profileId: who.profileId,
    profileUrl: who.profileUrl,
    platformId: who.platformId,
    threadKey: who.threadKey,
    chatId: null,
  }) as unknown as TodayListItem;

/** Notes a message it sent on its own, as `sendMessage` does. */
async function noteMessage(name: string, sent: Extract<Typed, { sent: true }>): Promise<void> {
  await takeNote({
    type: 'hfos-noted',
    step: {
      kind: 'message',
      to: { name, profile: sent.profile },
      group: null,
      postUrl: null,
      thread: sent.thread,
      replying: false,
      auto: true,
    },
    at: now(),
  });
}

/**
 * A referral done for the person (decision 185): the comment under the post, with whom it names typed as a tag, or
 * their name as plain words where Facebook won't list them (the owner's 1a), noted as a comment on the post's writer,
 * so it counts toward the day's comments (2a); then the heads-up in their chat, noted as a message. HandsFreeOS hears
 * how it went (`outreach.referral.posted`): what couldn't go waits on Today for the person, with why.
 */
async function refer(r: DueReferral, businessId: string, split: boolean): Promise<Outcome> {
  let commented = r.posted;
  let tagged = false;
  const said = (o: { noted?: boolean; skip?: boolean; more?: boolean; why?: string | null }) =>
    call(
      api().POST('/v1/commands/outreach.referral.posted', {
        body: {
          workspaceId: businessId,
          referralId: r.referralId,
          commented,
          tagged,
          noted: o.noted ?? false,
          skip: o.skip ?? false,
          more: o.more ?? false,
          why: o.why ? o.why.slice(0, 300) : null,
        },
      }),
      businessId,
    );
  const lead = `Referring ${r.name}`;
  if (!commented) {
    const writer = profileOf(r.writerUrl);
    if (!writer) {
      await said({ why: 'no link is kept for whoever wrote the post' });
      return { done: false, line: `${lead}: no link kept for the post’s writer` };
    }
    await tab.open(r.postUrl);
    await setState({ tabId: tab.tabId });
    const stop = await warnedOn(await read(), businessId);
    if (stop) return { stop };
    await pause(LOOK_MS);
    const parts = mentionParts(r.comment, r.name);
    const wrote = parts
      ? await tab.ask({ type: 'hfos-tag-comment', tag: { ...parts, name: r.name } })
      : await tab.ask({ type: 'hfos-comment', text: r.comment });
    if (!wrote.ok) {
      await said({ why: wrote.error });
      return { done: false, line: `${lead}: ${wrote.error}`, need: true };
    }
    // Whoever posted it limited who can comment: nothing to do there.
    if (wrote.result === 'closed') {
      await said({ skip: true, why: COMMENTS_CLOSED });
      return { done: false, line: `${lead}: the post ${COMMENTS_CLOSED}`, skip: true };
    }
    if (wrote.result !== 'done') {
      const why =
        wrote.result === 'none'
          ? 'it couldn’t find the box to comment in'
          : 'Facebook didn’t take the comment';
      await said({ why });
      return { done: false, line: `${lead}: ${why}`, need: true };
    }
    commented = true;
    tagged = wrote.tagged === true;
    await takeNote({
      type: 'hfos-noted',
      step: {
        kind: 'comment',
        to: { name: r.writer, profile: writer },
        group: null,
        postUrl: r.postUrl,
        thread: null,
        replying: null,
        auto: true,
        commentText: r.comment,
        why: `Referring ${r.name}`,
      },
      at: now(),
    });
    // Kept as posted at once: a computer that stops before the heads-up never posts the comment again.
    if (r.note) await said({ more: true });
    await pause(SETTLE_MS);
    const after = await warnedOn(await read(), businessId);
    if (after) {
      await said({ why: 'Facebook showed a warning, so the heads-up waits' });
      return { stop: after };
    }
  }
  const how = tagged ? 'tagged' : 'by name';
  if (!r.note) {
    await said({});
    return { done: true, line: `Referred ${r.name} on a post, ${how}` };
  }
  const typed = await typeMessage(listItemOf(r), r.note, businessId, split);
  if ('stop' in typed) {
    await said({ why: 'Facebook showed a warning, so the heads-up didn’t go' });
    return typed;
  }
  if (!typed.sent) {
    const why = withoutName(typed.line, r.name);
    await said({ why: `the heads-up: ${why}` });
    return { done: false, line: `Referred ${r.name}, but the heads-up: ${why}`, need: true };
  }
  await noteMessage(r.name, typed);
  await said({ noted: true });
  await pause(SETTLE_MS);
  const stop = await warnedOn(await read(), businessId);
  if (stop) return { stop };
  return { done: true, line: `Referred ${r.name} on a post, ${how}, and sent them the heads-up` };
}

/** The ask after two, sent for the person (decision 185); HandsFreeOS hears how it went (`outreach.refer_ask.sent`). */
async function askBack(a: DueAsk, businessId: string, split: boolean): Promise<Outcome> {
  const said = (sent: boolean, why: string | null) =>
    call(
      api().POST('/v1/commands/outreach.refer_ask.sent', {
        body: {
          workspaceId: businessId,
          askId: a.askId,
          sent,
          why: why ? why.slice(0, 300) : null,
        },
      }),
      businessId,
    );
  const typed = await typeMessage(listItemOf(a), a.text, businessId, split);
  if ('stop' in typed) {
    await said(false, 'Facebook showed a warning, so it didn’t go');
    return typed;
  }
  if (!typed.sent) {
    const why = withoutName(typed.line, a.name);
    await said(false, why);
    return { done: false, line: `Asking ${a.name} to send people your way: ${why}`, need: true };
  }
  await noteMessage(a.name, typed);
  await said(true, null);
  await pause(SETTLE_MS);
  const stop = await warnedOn(await read(), businessId);
  if (stop) return { stop };
  return { done: true, line: `Asked ${a.name} to send people your way` };
}

/**
 * The next referral or ask after two to do for the person, one a go (decision 185): null when there's none, or the
 * server is from before them.
 */
async function referNext(businessId: string, split: boolean): Promise<Outcome | null> {
  let due: ReferralsDue;
  try {
    due = await call(
      api().POST('/v1/queries/outreach.referrals.due', {
        body: { workspaceId: businessId, platform: 'facebook' },
      }),
      businessId,
    );
  } catch (error) {
    if (error instanceof Refused && error.problem.status === 404) return null;
    throw error;
  }
  const r = due.referrals[0];
  if (r) {
    await say(`Referring ${r.name} on a post…`, { working: true });
    return refer(r, businessId, split);
  }
  const a = due.asks[0];
  if (a) {
    await say(`Asking ${a.name} to send people your way…`, { working: true });
    return askBack(a, businessId, split);
  }
  return null;
}

function doItem(item: TodayListItem, businessId: string): Promise<Outcome> {
  switch (item.kind) {
    case 'confirm':
      return onProfile(item, 'confirm', businessId);
    case 'friend_request':
      return onProfile(item, 'friend_request', businessId);
    case 'warm_up':
    case 'partner_warm_up':
      return warmUp(item, businessId);
    default:
      return comment(item, businessId);
  }
}

const DOING: Record<AutoKind, string> = {
  confirm: 'Confirming the friend request from',
  warm_up: 'Liking a post of',
  friend_request: 'Sending a friend request to',
  comment: 'Commenting on a post of',
};

/** A step's kind as the day counts it: a partner's warm-up is a like (decision 81). */
const stepKind = (kind: TodayListItem['kind']): AutoKind =>
  kind === 'partner_warm_up' ? 'warm_up' : (kind as AutoKind);

const doing = (work: Work) =>
  commentDoing(work) ??
  (work.do === 'step'
    ? `${DOING[stepKind(work.item.kind)]} ${work.item.name}…`
    : work.do === 'draft'
      ? `Writing a message to ${work.item.name}…`
      : `Sending ${work.item.name} a message…`);

/** What a piece of work counts as, done: the day's reply in a group, once posted, as a comment. */
const doneAs = (work: Work): DoneKind =>
  work.do === 'step'
    ? stepKind(work.item.kind)
    : work.do === 'draft'
      ? 'drafted'
      : isCommentWork(work)
        ? 'comment'
        : 'sent';

/**
 * The day's reply under a question in one of the person's groups (decision 114): drafted from the post and posted
 * under it as a comment through `sends` is (./comments.ts), the post's own page looked at for a warning first.
 */
const commenting: LookingRunner = {
  platform: 'facebook',
  tab,
  async onPage(businessId) {
    await setState({ tabId: tab.tabId });
    const stop = await warnedOn(await read(), businessId);
    return stop ? { stop } : null;
  },
};

/** A comment's outcome as the runner's: Facebook never asks to sign in there, so it has no "again". */
const fromComment = (o: CommentOutcome): Outcome =>
  'again' in o ? { done: false, line: o.again } : o;

async function groupReply(work: Work, businessId: string): Promise<Outcome> {
  if (work.do === 'draft') return fromComment(await draftComment(work.item, businessId));
  const link = work.item.profileUrl ? facebookUrl(work.item.profileUrl) : null;
  return fromComment(
    await sendComment(work.item, link ? profileFromUrl(link) : null, businessId, commenting),
  );
}

/** Does a piece of work: a step on the list, a draft, or a send. */
export function doWork(work: Work, businessId: string, split: boolean): Promise<Outcome> {
  if (isCommentWork(work)) return groupReply(work, businessId);
  if (work.do === 'draft') return draftMessage(work.item, businessId);
  if (work.do === 'send') return sendMessage(work.item, businessId, split);
  return doItem(work.item, businessId);
}

/** A once-a-day job, in the runner's window, noting any warning it sees as the runner does. */
function jobFor(businessId: string): Job {
  return {
    tab,
    hfos: answer as Hfos,
    businessId,
    stopped: () => stopAsked,
    progress: (line) => void say(line, { working: true }).catch(() => undefined),
    async warn(words, url) {
      const fresh = await keepWarning(words);
      if (fresh.length)
        await answer({ type: 'hfos-warning', input: warningInput(businessId, fresh, url) });
    },
  };
}

/** Does a once-a-day job, and keeps how it went: a job that went wrong isn't tried again today. */
async function collect(kind: DailyJob, businessId: string): Promise<JobEnd> {
  await say(DAILY_DOING[kind], { working: true });
  let end: JobEnd;
  try {
    // A round of finding again asks for the next search words (decision 126).
    end = await runDaily(kind, { ...jobFor(businessId), round: (await stateNow()).round ?? 0 });
  } catch (error) {
    if (error instanceof Refused) throw error;
    end = {
      line: `${DAILY_NAMES[kind]}: ${error instanceof Error ? error.message : String(error)}`,
      warned: false,
    };
  } finally {
    await setState({ working: false, tabId: tab.tabId });
  }
  const state = await stateNow();
  await setState({
    // A batch of checks with more of today's room left: the next later on (decision 126).
    ...afterDaily(state, kind, end, Date.now(), Math.random()),
    // Find posts just read the groups: the newest posts wait an hour or so.
    ...(kind === 'posts' ? { watchAt: nextWatch(Date.now(), Math.random()) } : {}),
  });
  return end;
}

/**
 * Does what's due before the day (./lists.ts) and keeps how it went: a refresh that went wrong isn't tried again
 * today. The morning's friend requests, and the first check of friends, stand for today's once-a-day ones.
 */
async function beforeTheDay(step: BeforeDay, businessId: string): Promise<JobEnd> {
  const key = markOf(step);
  // The panel's live checklist shows the step under way, with the job's progress lines.
  await setState({ beforeNow: key });
  await say(beforeDayDoing(step), { working: true });
  let end: JobEnd;
  try {
    end = await doBeforeDay(step, jobFor(businessId));
  } catch (error) {
    if (error instanceof Refused) throw error;
    end = {
      line: error instanceof Error ? error.message : String(error),
      warned: false,
      failed: true,
    };
  } finally {
    await setState({ working: false, tabId: tab.tabId, beforeNow: null });
  }
  const state = await stateNow();
  const stands =
    !end.failed && (key === 'requests' || key === 'checks' || key === 'group_checks')
      ? afterDaily(state, key, end, Date.now(), Math.random())
      : {};
  const lists = await (answer as Hfos)({ type: 'hfos-lists', workspaceId: businessId });
  await setState({
    before: { ...state.before, [key]: end.line },
    ...stands,
    ...(lists.ok ? { lists: lists.value } : {}),
  });
  return end;
}

/**
 * The look at the newest posts in the best groups (decision 49), then Facebook's post search with the hour's keywords
 * (decision 198), even with no group to look at; and when the next is.
 */
async function watch(businessId: string): Promise<JobEnd> {
  await say('Looking at the newest posts in your groups…', { working: true });
  let end: JobEnd;
  try {
    const job = jobFor(businessId);
    const groups = await groupsToWork(job, WATCH_GROUPS);
    const inGroups =
      typeof groups === 'string'
        ? { line: groups, warned: false }
        : await watchPosts(job, groups, postSender(job, 'watch'));
    end = inGroups.warned || job.stopped() ? inGroups : await watchKeywords(job, inGroups);
  } catch (error) {
    if (error instanceof Refused) throw error;
    end = { line: error instanceof Error ? error.message : String(error), warned: false };
  } finally {
    await setState({
      working: false,
      tabId: tab.tabId,
      watchAt: nextWatch(Date.now(), Math.random()),
    });
  }
  return end;
}

// ------------------------------------------------------------------------------------------------- the day

/** The person's choices and the business's time zone, from HandsFreeOS, followed live from now on (../hfos/follow.ts). */
async function automationOf(businessId: string) {
  const found = await loadSettings(businessId);
  if (!found) throw new Error('Sign in to HandsFreeOS in the panel, and the extension carries on.');
  void follow(() => void tick()).catch(() => undefined);
  return found;
}

/** What's left on a list for the runner, in its order, with what the list says kept for its day (`listSays`). */
async function leftOf(
  list: TodayList,
  tried: readonly string[],
  replied: readonly string[] = [],
): Promise<Work[]> {
  // Whether Facebook needs more good fits today (decision 126): it finds people again once the day's reading is done.
  // And when a message tried again may go (decision 132): it looks again by then.
  const says = listSays(list);
  const kept = await stateNow();
  if (kept.more !== says.more || (kept.retryAt ?? null) !== says.retryAt) await setState(says);
  // No friend requests once Facebook's said no to too many in a row today (decision 192).
  return withoutRequests(workLeft(list, tried, replied), kept.requestsOff);
}

/** The list for today on Facebook, and what's left on it for the runner, in its order. */
async function listNow(
  businessId: string,
  tried: readonly string[],
  replied: readonly string[] = [],
): Promise<{ readonly list: TodayList; readonly left: Work[] }> {
  const list: TodayList = await call(
    api().POST('/v1/queries/outreach.today', { body: { workspaceId: businessId } }),
    businessId,
  );
  return { list, left: await leftOf(list, tried, replied) };
}

// ------------------------------------------------------------------------------------------------- a go's moves

/** The person's choices, as HandsFreeOS last said them. */
type Settings = Awaited<ReturnType<typeof automationOf>>['settings'];

/** What a go works with, once its own checks let it work. */
interface Going {
  readonly businessId: string;
  readonly settings: Settings;
  readonly timezone: string;
  /** From 0 to 1, the go's own: every wait it picks keeps one pace. */
  readonly random: number;
  /** When the go began. */
  readonly at: number;
  /** Today's working hours, and whether the go began in them. */
  readonly window: ReturnType<typeof workWindow>;
  readonly inHours: boolean;
}

/** When its next working hours start: where it goes next after a stop, a warning, or its hours' end. */
const tomorrowFor = (g: Going) => nextStart(g.settings.hours, g.timezone, g.at, g.random);
/**
 * The next go after a part of the day's reading, a referral, the helpful post or the newest posts: a person's pace,
 * as the list waits on these, or the wait HandsFreeOS sent with the move, never sooner than that pace's least.
 */
const goAfter = (g: Going, gap?: number) =>
  goAt(
    Date.now() +
      (gap === undefined
        ? gapAfter({ now: Date.now(), until: null, left: 0, started: true, random: g.random })
        : Math.max(gap, STARTED_GAP_MS.least)),
  );

/** Facebook warned: it stops for the day. */
async function warnedEnd(line: string, g: Going): Promise<void> {
  await closeWindow();
  await say(line, { stopped: 'warning' });
  return goAt(tomorrowFor(g));
}

/** Stop for today, pressed while a part of the go went: it ends there, till its next working hours. */
async function stoppedMeanwhile(g: Going): Promise<boolean> {
  if (!(await stateNow()).stopped) return false;
  await closeWindow();
  await goAt(tomorrowFor(g));
  return true;
}

/** A step before the day (their lists saved, the tidy-up, the first checks), and what follows it. */
async function beforeGo(before: BeforeDay, g: Going, gap?: number): Promise<void> {
  const end = await inTurn('runner', () => beforeTheDay(before, g.businessId));
  if (end.warned) return warnedEnd(end.line, g);
  const line = beforeDayLine(before, end);
  void feed(jobKind(end), line);
  if (((before.do === 'save' && before.first) || before.do === 'group_checks') && end.failed) {
    // The first time, the day waits for the lists and the groups: it tries again in a few minutes.
    await closeWindow();
    await say(
      `${line} Your day starts once your friends list, friend requests and groups are saved and checked, so it tries again in a few minutes.`,
      { needs: true },
    );
    return goAt(Date.now() + AGAIN_MS);
  }
  await say(line, { readLast: true });
  if (await stoppedMeanwhile(g)) return;
  return goAfter(g, gap);
}

/**
 * One of its once-a-day jobs, and what follows it. In its day it takes turns with the list (`turn`, decision 123);
 * outside its hours only a comment research reads, and the list has no turn to take.
 */
async function dailyGo(daily: DailyJob, g: Going, turn: boolean, gap?: number): Promise<void> {
  const end = await inTurn('runner', () => collect(daily, g.businessId));
  if (end.warned) return warnedEnd(end.line, g);
  const line = `${DAILY_NAMES[daily]}: ${end.line}`;
  await say(line, turn ? { readLast: true } : {});
  void feed(jobKind(end), line);
  if (turn && (await stoppedMeanwhile(g))) return;
  // A person's pace to the next: the list waits on these.
  return goAfter(g, gap);
}

/**
 * A referral or an ask after two to do for the person (decision 185): OK'd, or under Autopilot. One a go, looked for
 * every half hour; one done is a step, with a person's pace after it, and the go ends there (true). None to do: it
 * looks again in half an hour (`REFER_AGAIN_MS`), and the go goes on with what else there is (false).
 */
async function referGo(g: Going, gap?: number): Promise<boolean> {
  let end: Outcome | null;
  try {
    end = await inTurn('runner', () => referNext(g.businessId, g.settings.voice?.split ?? true));
  } finally {
    await setState({ working: false, tabId: tab.tabId });
  }
  await setState({ referAt: end ? Date.now() : Date.now() + REFER_AGAIN_MS });
  if (!end) return false;
  if ('stop' in end) {
    await warnedEnd(end.stop, g);
    return true;
  }
  await say(end.line);
  void feed(end.done ? 'done' : 'failed', end.line);
  await goAfter(g, gap);
  return true;
}

/**
 * Today's helpful post, put up on its own (decision 50), once the AI has written it. Up, or it couldn't go: done for
 * today, and the go ends there (true). None written yet: it looks again in a while (`HELPFUL_AGAIN_MS`), and the go
 * goes on with what else there is (false).
 */
async function postGo(g: Going, gap?: number): Promise<boolean> {
  await say('Looking for today’s helpful post…', { working: true });
  let end: Awaited<ReturnType<typeof postHelpful>>;
  try {
    end = await inTurn('runner', () => postHelpful(jobFor(g.businessId), null));
  } catch (error) {
    if (error instanceof Refused) throw error;
    end = { line: error instanceof Error ? error.message : String(error), warned: false };
  } finally {
    await setState({ working: false, tabId: tab.tabId });
  }
  const settled = end.posted === true || end.failed === true;
  await setState({ helpfulUp: settled, helpfulAt: Date.now() + HELPFUL_AGAIN_MS });
  if (end.warned) {
    await warnedEnd(end.line, g);
    return true;
  }
  if (!settled) return false;
  await say(`Helpful post: ${end.line}`);
  void feed(end.posted ? 'done' : 'failed', `Helpful post: ${end.line}`);
  await goAfter(g, gap);
  return true;
}

/** The newest posts at the top of their best groups (decision 49), and what follows the look. */
async function watchGo(g: Going, gap?: number): Promise<void> {
  const end = await inTurn('runner', () => watch(g.businessId));
  if (end.warned) return warnedEnd(end.line, g);
  await say(`Newest posts: ${end.line}`);
  void feed(jobKind(end), `Newest posts: ${end.line}`);
  if (await stoppedMeanwhile(g)) return;
  return goAfter(g, gap);
}

/**
 * Nothing's left for it now: it says so. In the hours it looks again within the hour, or when they end, the newest
 * posts, the next checks or a message tried again are due, whichever is first; outside them, at its next hours. Or
 * when HandsFreeOS said (`until`).
 */
async function idleGo(state: AutoState, g: Going, until?: number | null): Promise<void> {
  const { settings, at, inHours, window } = g;
  await closeWindow();
  // The checks' next batch, when one's to come today (decision 126).
  const again = settings.collect ? soonestAgain(await stateNow(), at) : null;
  await say(
    `${
      state.tried.length
        ? 'Done for today. It looks again later for new requests to confirm.'
        : 'Nothing on your list for it to do yet.'
    }${again !== null ? ` ${AGAIN_WORDS}` : ''}`,
  );
  const watchAt = settings.watchPosts ? ((await stateNow()).watchAt ?? null) : null;
  return goAt(
    until ??
      (inHours
        ? Math.min(
            at + IDLE_MS,
            window!.to,
            ...(watchAt !== null ? [Math.max(watchAt, at)] : []),
            ...(again !== null ? [again] : []),
            // A message tried again that waits its turn (decision 132).
            ...retryWake(await stateNow(), at),
          )
        : tomorrowFor(g)),
  );
}

// ------------------------------------------------------------------------------------------------- as it's told

const NOTING_OFF_WORDS =
  'Turn on “Note my steps on Facebook” in Social Outreach → Settings in HandsFreeOS: the extension works on its own only while it notes.';
const warnedWords = (warned: Awaited<ReturnType<typeof warnedNow>>) =>
  `Stopped: Facebook warned you today${warned ? ` (“${warned.words[0]}”)` : ''}. The extension stops until tomorrow.`;

/**
 * Waits as HandsFreeOS said (decision 195, step 2), as its own go waits: with its words where it has some, and
 * without a word outside its hours or after Stop for today. What HandsFreeOS knows and this computer doesn't yet (a
 * warning noted on another of their computers, Stop for today pressed a moment ago) holds it till it's asked again:
 * its own state is left to what this computer sees.
 */
async function waitAsTold(
  why: Exclude<Extract<ToldNext['move'], { do: 'wait' }>['why'], 'screen'>,
  until: number | null,
  g: Going,
  state: AutoState,
): Promise<void> {
  switch (why) {
    case 'off':
      await goAt(null);
      return closeWindow();
    case 'asks':
      await say(ASK_FIRST_WORDS);
      return goAt(until ?? g.at + ASK_FIRST_MS);
    case 'noting':
      await closeWindow();
      await say(NOTING_OFF_WORDS, { needs: true });
      return goAt(until ?? g.at + LOOK_AGAIN_MS);
    case 'warned':
      await closeWindow();
      await say(warnedWords(await warnedNow()));
      return goAt(until);
    case 'idle':
      return idleGo(state, g, until);
    case 'stopped':
    case 'hours':
      await closeWindow();
      return goAt(until);
  }
}

/**
 * Does the move HandsFreeOS sent (decision 195, step 2), each as its own go does it: the same read, the same step on
 * the list, at its own pace, within every limit it keeps. False for a move this build can't do as it stands (a job
 * that isn't Facebook's, a wait for the screen, which only Instagram, Threads and X keep, the newest posts outside
 * its hours, a piece of work that isn't on its list): the runner then plans the go itself. A look for a referral and
 * today's helpful post are the go's own to try (`go`, `referGo`, `postGo`), as the go goes on with nothing to do.
 */
async function asTold(
  told: ToldNext,
  g: Going,
  here: {
    readonly state: AutoState;
    /** In its day, where the day's reading takes turns with the list. */
    readonly turn: boolean;
  },
): Promise<boolean> {
  const { move, change } = told;
  const keep = async () => {
    if (change) await setState(changeKept(here.state, change));
  };
  switch (move.do) {
    case 'wait': {
      const { why } = move;
      // A save of their lists is tried here whenever it's due: it never waits for the screen.
      if (why === 'screen') return false;
      await keep();
      await waitAsTold(why, move.until, g, here.state);
      return true;
    }
    case 'before': {
      const step = move.step as BeforeDay;
      if (!LIST_MARKS_ON.facebook.includes(markOf(step))) return false;
      await keep();
      await beforeGo(step, g, move.gap);
      return true;
    }
    case 'daily': {
      const job = DAILY_JOBS.find((mine) => mine === move.job);
      if (!job) return false;
      await keep();
      await dailyGo(job, g, here.turn, move.gap);
      return true;
    }
    case 'watch': {
      // Only in the working hours (decision 49).
      if (!g.inHours) return false;
      await keep();
      await watchGo(g, move.gap);
      return true;
    }
    case 'work': {
      if (!told.list) return false;
      const all = await leftOf(told.list, here.state.tried, here.state.replied);
      // Outside its hours only a reply to someone who wrote back goes (decision 133).
      const left = move.answering ? all.filter(answersAnyTime) : all;
      const pick = left.find((work) => workKey(work) === move.key);
      if (!pick) return false;
      await keep();
      await workNext([pick, ...left.filter((work) => work !== pick)], told.list, {
        businessId: g.businessId,
        settings: g.settings,
        timezone: g.timezone,
        until: move.day.until,
        started: move.day.started,
        reading: move.reading,
      });
      return true;
    }
    default:
      return false;
  }
}

// ------------------------------------------------------------------------------------------------- a go

/**
 * One go: works out where things stand, does the next step when it's time, and sets when to go next. Its own checks
 * come first; then, free to work, it asks HandsFreeOS for its next move (decision 195, step 2) and does it
 * (`asTold`); and it plans the go itself, as it always has, whenever HandsFreeOS leaves the order to it, can't be
 * reached, or sends a move it can't do.
 */
async function go(): Promise<void> {
  // A stop asked for before this go is in the day it reads below; one asked for from here on ends a job under way.
  stopAsked = false;
  const to = await savingTo();
  if (!to) {
    await goAt(null);
    await closeWindow();
    return void (await say('Sign in to HandsFreeOS in the panel, and the extension carries on.'));
  }
  const { settings, timezone } = await automationOf(to.businessId);
  // Updated since it last went: what was handed over before is tried again, once (decision 145).
  await retryAfterUpdate(to.businessId);
  let state = await stateNow();
  const at = Date.now();
  const day = businessDay(at, timezone);
  if (state.day !== day) {
    stopAsked = false;
    state = await setState(freshState(day, state.tabId));
  }
  // HandsFreeOS keeps the day, pressed anywhere, and says whether this computer is the one that works (decision 41).
  // With no word from it ever, this goes on as it did before.
  const live = await liveNow(to);
  if (live) {
    const change = dayChange(state, live.day, await pressWaiting(to));
    if (change) {
      stopAsked = change.stopped != null;
      state = await setState(change);
    }
  }
  await tab.adopt(state.tabId);
  if (settings.sending === 'off') {
    await goAt(null);
    return closeWindow();
  }
  // Another computer of theirs works: this one stands by, and says why, until the person uses it again.
  if (live && !live.working) {
    await closeWindow();
    await say(standDownWords(live.workingName));
    return goAt(null);
  }
  const random = Math.random();
  // Every day while the person keeps working on other days, new messages only on their days (decision 139).
  const window = workWindow(workHours(settings.hours), timezone, at);
  const inHours = window !== null && at >= window.from && at < window.to;
  const g: Going = { businessId: to.businessId, settings, timezone, random, at, window, inHours };
  if (state.stopped) {
    await closeWindow();
    return goAt(tomorrowFor(g));
  }
  const warned = await warnedNow();
  if (warned) {
    await closeWindow();
    await say(warnedWords(warned), { stopped: 'warning' });
    return goAt(tomorrowFor(g));
  }
  if (!(await isNoting())) {
    await closeWindow();
    await say(NOTING_OFF_WORDS, { needs: true });
    return goAt(at + LOOK_AGAIN_MS);
  }
  const researchAsk = {
    hfos: answer as Hfos,
    businessId: to.businessId,
    platform: 'facebook',
    setState,
  } as const;
  /** Its next move, asked of HandsFreeOS: with where its day is up to now, and the go's own clock and pace. */
  const ask = async (now: AutoState, research: boolean) =>
    planNext('facebook', to, {
      state: now,
      now: at,
      random,
      // None of its reads is put off till they're away: its window is its own, beside theirs.
      here: { away: await awayNow(), passOver: [], research, asking: false },
    });
  if (!state.started && !inHours) {
    // Outside the hours a reply to someone who wrote back still goes, and nothing new does (decision 133). What the
    // person asked from HandsFreeOS goes first.
    if (askInLine()) return goAt(at + ASK_FIRST_MS);
    // A comment research this person started reads outside the hours too, as it only reads (decision 194).
    let reads = false;
    if (settings.collect) {
      const research = await researchNext({ ...researchAsk, state, now: at });
      state = research.state;
      reads = research.reads;
    }
    // Free to work: HandsFreeOS says what's next, where it decides (decision 195).
    const told = await ask(state, reads);
    if (told && (await asTold(told, g, { state, turn: false }))) return;
    // By itself, as it always has.
    const answering = await listNow(to.businessId, state.tried, state.replied);
    const answers = answering.left.filter(answersAnyTime);
    if (answers[0])
      return workNext(answers, answering.list, {
        businessId: to.businessId,
        settings,
        timezone,
        until: null,
        reading: false,
      });
    if (reads) return dailyGo('comment_research', g, false);
    await closeWindow();
    // A reply waiting for an OK goes once it's given, and one tried again at its turn: it looks again by then; and the
    // comment research's next batch.
    const latest = await stateNow();
    return goAt(
      lookForResearch(
        lookOutsideAt(replyWaiting(answering.list), at, tomorrowFor(g), retryWake(latest, at)),
        latest,
        at,
      ),
    );
  }

  // What the person asked from HandsFreeOS goes first (../asks/run.ts): the runner looks again in a couple of minutes.
  if (askInLine()) {
    await say(ASK_FIRST_WORDS);
    return goAt(at + ASK_FIRST_MS);
  }

  // Before the day, the person's own lists (./lists.ts): the first time, nothing else runs till they're saved; then
  // the requests each morning and the friends list weekly; and after the first full save, Tidy up and one check.
  const lists = valueOf(await (answer as Hfos)({ type: 'hfos-lists', workspaceId: to.businessId }));
  if (JSON.stringify(state.lists) !== JSON.stringify(lists)) state = await setState({ lists });
  // HandsFreeOS's own comment research (decision 172) is only for whoever of its staff started one: asked without a
  // word, and for anyone else it's done for the day before a line of it is ever shown. While one runs, its batch goes
  // first whenever it's due (decision 194).
  let reads = false;
  if (settings.collect) {
    const research = await researchNext({ ...researchAsk, state, now: at });
    state = research.state;
    reads = research.reads;
  }
  // Free to work: HandsFreeOS says what's next, where it decides (decision 195).
  let told = await ask(state, reads);
  // A look for a referral to do, and today's helpful post, are the go's own to try, in its hours, each once a go:
  // done, the go ends there. With none to do it looks again in a while, and HandsFreeOS is asked once more, for what
  // goes meanwhile.
  const looked = new Set<string>();
  while (
    told &&
    inHours &&
    (told.move.do === 'refer' || told.move.do === 'post') &&
    !looked.has(told.move.do)
  ) {
    const { move, change } = told;
    looked.add(move.do);
    if (change) await setState(changeKept(state, change));
    if (await (move.do === 'refer' ? referGo(g, move.gap) : postGo(g, move.gap))) return;
    state = await stateNow();
    told = await ask(state, reads);
  }
  if (told && (await asTold(told, g, { state, turn: true }))) return;

  // By itself, as it always has.
  const before = beforeDay(lists, state.before ?? {}, at, timezone);
  let daily: DailyJob | null = !settings.collect
    ? null
    : reads
      ? 'comment_research'
      : nextDaily(state, at);
  // Short of good fits once the day's reading is done (decision 126, answer 6a): it finds people again, with the next
  // search words, and checks them.
  if (settings.collect && !before && !daily && roundDue(state, at)) {
    state = await setState(nextRound(state, FINDING_JOBS, at));
    daily = nextDaily(state, at);
  }
  const reading = before !== null || daily !== null;
  const working = {
    businessId: to.businessId,
    settings,
    timezone,
    until: inHours ? window!.to : null,
    reading,
  };
  // The morning's reading and the list take turns (decision 123): a step on the list now, when there's one, after a
  // part of the reading went last.
  if (listTurn(state, reading, holdsTheDay(before))) {
    const { list, left } = await listNow(to.businessId, state.tried, state.replied);
    // Who wrote back and isn't on what's left gives the reading its turn back (decision 125).
    const replied = stillReplied(state.replied ?? [], left);
    if (replied.length !== (state.replied ?? []).length) state = await setState({ replied });
    if (left[0]) return workNext(left, list, working);
  }
  if (before) return beforeGo(before, g);
  if (daily) return dailyGo(daily, g, true);

  // A referral or an ask after two to do for the person (decision 185): one a go, in the working hours, looked for
  // every half hour. One HandsFreeOS sent this go for, with none to do, isn't looked for twice: it's due again later.
  if (inHours && referDue(state, at) && (await referGo(g))) return;

  // Today's helpful post, when the person lets it post on its own (decision 50): once the AI has written it. The
  // same holds for one looked for already this go.
  if (
    settings.posting === 'own' &&
    inHours &&
    (!settings.collect || state.daily?.helpful !== undefined) &&
    helpfulDue(state, at) &&
    (await postGo(g))
  )
    return;

  // In the working hours, every hour or so, the newest posts at the top of the best groups (decision 49), then the
  // hour's keywords on Facebook's post search (decision 198).
  if (settings.watchPosts && inHours && watchDue(state, at)) return watchGo(g);

  const { list, left } = await listNow(to.businessId, state.tried, state.replied);
  if (!left[0]) return idleGo(state, g);
  return workNext(left, list, working);
}

/**
 * Does the first of what's left on the list, notes how it went, and sets when to go next: in the hours, the day's
 * steps spread out over what's left of them; at a person's pace while the morning's reading is left (decision 123),
 * or after Start my day.
 */
async function workNext(
  left: readonly Work[],
  list: TodayList,
  at: {
    readonly businessId: string;
    readonly settings: Settings;
    readonly timezone: string;
    /** When the working hours end today: null outside them. */
    readonly until: number | null;
    /** Their day started by hand, as HandsFreeOS said with the move: left out, as this computer keeps it. */
    readonly started?: boolean;
    /** Some of the morning's reading is left: the list's turn goes back to it. */
    readonly reading: boolean;
  },
): Promise<void> {
  const work = left[0]!;
  const { businessId, settings } = at;
  const tomorrow = () => nextStart(settings.hours, at.timezone, Date.now(), Math.random());
  commentsLeft = Math.max(0, list.limits.comment.most - list.limits.comment.done);
  const { item } = work;
  await say(doing(work), { working: true, readLast: false });
  let outcome: Outcome;
  try {
    // A few texts unless they said otherwise; one HandsFreeOS from before the voice says nothing of it.
    outcome = await inTurn('runner', () => doWork(work, businessId, settings.voice?.split ?? true));
  } catch (error) {
    // The page went somewhere else, or the window was closed: passed over for today, not tried again and again.
    if (error instanceof Refused) throw error;
    outcome = {
      done: false,
      line: `${item.name}: ${error instanceof Error ? error.message : String(error)}`,
    };
  } finally {
    await setState({ working: false });
  }
  // A step that didn't go: the AI helper looks first, clearing the way and saying what it sees (decision 142); then
  // the page it ended on, outline, why and all, noted while the window still shows it (decision 74).
  const helped = await helpAfter({
    tab,
    hfos: answer as Hfos,
    businessId,
    platform: facebook.platform,
    work,
    job: work.do === 'step' ? work.item.kind : work.do,
    outcome,
    again:
      work.do === 'step'
        ? () => inTurn('runner', () => doWork(work, businessId, settings.voice?.split ?? true))
        : null,
    say: (line) => say(line, { working: true, readLast: false }),
  });
  outcome = helped.outcome;
  await setState({ working: false });
  const state = await stateNow();
  const kind = doneAs(work);
  const done =
    'done' in outcome && outcome.done
      ? { ...state.done, [kind]: (state.done[kind] ?? 0) + 1 }
      : state.done;
  // Friend requests Facebook said no to in a row: at two, no more today (decision 192).
  const refusedInRow = refusedAfter(state.refusedInRow ?? 0, work, outcome);
  const requestsOff = !state.requestsOff && refusedInRow >= REFUSED_IN_A_ROW;
  await setState({
    tried: [...state.tried, workKey(work)],
    done,
    replied: repliedAfter(state.replied ?? [], work),
    refusedInRow,
    ...(requestsOff ? { requestsOff: true } : {}),
  });
  if ('stop' in outcome) {
    await closeWindow();
    await say(outcome.stop, { stopped: 'warning' });
    return goAt(tomorrow());
  }
  await say(outcome.line);
  // One the person can do themselves, or one tried again that didn't go, goes to their Waiting for you; done another
  // day, or by them, it clears.
  const need =
    work.do === 'step' && handsOver(item, outcome)
      ? needOf(item, outcome.line, businessId, helped.reportId)
      : null;
  if (need) void noteNeed(need);
  // A step tried again that it found done already is cleared (decision 145).
  if (work.do === 'step') void clearRetried(item, outcome, businessId);
  // The feed of today's steps in HandsFreeOS. A stop on a warning isn't one: HandsFreeOS writes that line itself.
  void feed(outcomeKind(outcome), outcome.line);
  if (requestsOff) {
    await say(REQUESTS_OFF);
    void feed('job', REQUESTS_OFF);
  }
  // Stop for today, pressed while that step went.
  if ((await stateNow()).stopped) {
    await closeWindow();
    return goAt(tomorrow());
  }
  const gap = gapAfter({
    now: Date.now(),
    until: at.until,
    left: left.length - 1,
    // A person's pace while the morning's reading is left: the list's turn and the reading's go by turns.
    started: (at.started ?? state.started) || at.reading,
    random: Math.random(),
  });
  await goAt(Date.now() + gap);
}

/** The alarm went off, or something changed: one go, never two at once. */
export async function tick(): Promise<void> {
  if (busy) return;
  busy = true;
  try {
    await go();
  } catch (error) {
    const words =
      error instanceof Refused
        ? error.problem.message
        : error instanceof Error
          ? error.message
          : String(error);
    console.error('HandsFreeOS Social couldn’t work on its own', error);
    await setState({ working: false }).catch(() => undefined);
    await say(`Stopped for now: ${words} It tries again in a few minutes.`, { needs: true }).catch(
      () => undefined,
    );
    await goAt(Date.now() + AGAIN_MS).catch(() => undefined);
  } finally {
    // Its tab closes the moment the go's work is done; the next step opens a fresh one (decision 171).
    if (tab.tabId !== null) await closeWindow().catch(() => undefined);
    busy = false;
    // The day stopped, or another computer took over, while that go went: it looks again now, and stops or stands
    // by, rather than at the next step's time.
    if (haltAgain || repliedAgain) {
      haltAgain = false;
      repliedAgain = false;
      void tick();
    }
  }
}

/**
 * Someone wrote back on Facebook (decision 125, ../hfos/replies.ts): their reply is drafted next, now, before the
 * next step's time, or as soon as the go under way ends. The day's own rules still say whether it goes at all.
 */
export async function replied(profileIds: readonly string[]): Promise<void> {
  const state = await stateNow();
  await setState({ replied: withReplied(state.replied ?? [], profileIds) });
  if (busy) repliedAgain = true;
  else void tick();
}

// A beat's answer that moves the day, or which computer works, has it look again. One that ends what it's doing
// (stopped in the app or in the panel, or another computer works now) ends a once-a-day job under way at its next page, and has it
// look again as soon as the step under way is done.
onWake((halt) => {
  if (halt) stopAsked = true;
  if (!busy) return void tick();
  if (halt) haltAgain = true;
});

/** Makes sure it's going: when the background starts, there's an alarm unless it has stopped for good. */
export async function wake(): Promise<void> {
  const alarm = await chrome.alarms.get(AUTO_ALARM);
  if (!alarm) await tick();
}

// ------------------------------------------------------------------------------------------------- the panel

/** How many of the day's steps the panel lists under Done today. */
const DONE_SHOWN = 4;

/**
 * Today in HandsFreeOS (its live answer): each step against its daily limit, for Next up, and the newest steps, for
 * Done today. Null when HandsFreeOS can't say.
 */
async function todayOf(businessId: string): Promise<TodaySoFar | null> {
  try {
    const live = await call(
      api().POST('/v1/queries/outreach.live', { body: { workspaceId: businessId } }),
      businessId,
    );
    return {
      limits: live.limits,
      steps: live.steps.slice(0, DONE_SHOWN).map((s) => ({ at: s.at, line: s.line, kind: s.kind })),
    };
  } catch {
    return null;
  }
}

/** Get ready (decision 63): what's left before the extension reaches anyone for the person. Null when HandsFreeOS can't say. */
async function readyOf(businessId: string): Promise<ReadyShown | null> {
  try {
    const got = await call(
      api().POST('/v1/queries/outreach.readiness', { body: { workspaceId: businessId } }),
      businessId,
    );
    return {
      ready: got.ready,
      items: got.items.map((i) => ({ item: i.item, state: i.state, left: i.left })),
    };
  } catch {
    return null;
  }
}

/**
 * The warning when the person's own steps today go past a daily limit: the limits count, they don't stop, so the
 * panel says so where the steps happen. Null within them, or when HandsFreeOS can't say.
 */
function pastLimitOf(today: TodaySoFar | null): string | null {
  if (!today) return null;
  const counts = (pick: 'done' | 'most') =>
    Object.fromEntries(DAILY_STEPS.map((step) => [step, today.limits[step][pick]])) as Record<
      DailyStep,
      number
    >;
  return pastLimitWords(counts('done'), counts('most'));
}

async function status(): Promise<AutoStatus> {
  const noting = await isNoting();
  const to = await savingTo();
  const state = await stateNow();
  const webUrl = config.webUrl;
  const warned = (await warnedNow())?.words ?? null;
  const none = {
    automation: null,
    trouble: null,
    live: null,
    pastLimit: null,
    today: null,
    warned,
    noting,
    state,
    webUrl,
  };
  if (!to) return { ...none, businessId: null };
  const kept = await keptFor(to);
  const live = kept ? { working: kept.working, workingName: kept.workingName } : null;
  const today = todayOf(to.businessId);
  const ready = readyOf(to.businessId);
  try {
    const automation = await automationOf(to.businessId);
    const day = await today;
    return {
      ...none,
      automation,
      businessId: to.businessId,
      live,
      pastLimit: pastLimitOf(day),
      today: day,
      ready: await ready,
    };
  } catch (error) {
    if (!(error instanceof Refused)) throw error;
    return {
      ...none,
      trouble: error.problem.message,
      businessId: to.businessId,
      live,
      pastLimit: pastLimitOf(await today),
      today: await today,
    };
  }
}

/** The panel's asks about working on its own. Never throws: what went wrong comes back as a problem. */
export function answerAuto(
  ask: Extract<HfosAsk, { readonly type: 'hfos-auto' | 'hfos-auto-start' | 'hfos-auto-stop' }>,
): Promise<HfosAnswer<unknown>> {
  return answerWith(ask.type, async () => {
    switch (ask.type) {
      // Kept in HandsFreeOS, with this computer's id, which makes it the one that works. A start refused there (a
      // warning today, or nothing to do on its own) changes nothing here and the panel says why; a stop stops here
      // whatever HandsFreeOS says. With no connection, it waits to be sent and the day goes as pressed here meanwhile.
      case 'hfos-auto-start': {
        const pressed = await pressDay('start');
        if (pressed.kind === 'refused') throw new Refused(pressed.problem);
        stopAsked = false;
        await setState({ started: true, stopped: null });
        void tick();
        break;
      }
      case 'hfos-auto-stop': {
        await pressDay('stop');
        stopAsked = true;
        const { stopped } = await stateNow();
        await setState({ started: false, stopped: stopped === 'warning' ? 'warning' : 'person' });
        await say('Stopped for today. It starts again in your next working hours.');
        void tick();
        break;
      }
    }
    return status();
  });
}
