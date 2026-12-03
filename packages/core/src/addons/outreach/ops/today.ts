/**
 * Today (../today.ts): the person's list for the day on a network, worked out each time it's asked for from the
 * groups, friends, chats, people found by topic and steps HandsFreeOS keeps. Nothing is saved: a step the person takes
 * is noted by the extension, and that takes it off the list.
 */
import { sql, type SQL } from 'drizzle-orm';
import type { z } from 'zod';
import { rows } from '@hfos/db/client';
import { HfosError } from '../../../errors';
import { intlTimeZone } from '../../../intl/engine-zones';
import { userIdOf } from '../../../kernel/actor';
import { EXTENSION_CLIENT } from '../../../mobile';
import { defineAddonQuery } from '../../server';
import {
  MESSAGE_KINDS,
  WARM_UP_WAIT_HOURS,
  WARM_UP_WINDOW_DAYS,
  autoKinds,
  businessLimitsOn,
  messageKinds,
  newMessagesWait,
  onlyMyGroups,
  readsRequests,
  requestAnswerOf,
  requestModeOf,
  underAPost,
  type RequestMode,
} from '../automation';
import { REPLY_STARTS } from '../alerts';
import { GROUP_REPLY_WORDS, groupRepliesOn, REPLY_KEPT_DAYS } from '../active';
import { demoLink, demoRef } from '../demos';
import { bookingPageOf } from '../meeting-times';
import { bestFit, type Fit, type FitPlaybook } from '../fit';
import type { GroupCheckState } from '../group-checks';
import { DAILY_STEPS, type DailyStep, type FriendAnswer } from '../limits';
import { autopilotSpares, waitsForPeopleOk } from '../autopilot';
import {
  answersRequests,
  inNetworkWords,
  networkLimitsNow,
  NETWORKS,
  WORKING_PLATFORMS,
} from '../networks';
import { todayAnswer } from '../ai-answers';
import { listWithoutOut } from '../plan-changes';
import { outreachAddon } from '../manifest';
import {
  ANSWERS,
  CONVERSATION_STEPS,
  type Answer,
  type ConversationStep,
  type FollowUpNext,
} from '../conversation';
import { paceOf, takesStep, type Platform } from '../playbooks';
import { hasWays } from '../script';
import {
  leftToday,
  RECOMMEND_PER_DAY,
  RECOMMEND_WORDS,
  requestsHeldOn,
  requestsLimitHeld,
  SAY_HI_WHY,
  stepOfItem,
  TODAY_KIND_KEYS,
  TODAY_LIMIT,
  TODAY_MOST,
  TODAY_WINDOW_DAYS,
  TodayInput,
  todayLimits,
  TodayOutput,
  TODAY_POST_MOST,
  demoWhen,
  withRetried,
  type TodayItem,
} from '../today';
import { FIELD_CHECK_SINCE, looksEnglish, POST_FRESH_DAYS } from '../posts';
import { LIST_RETRY_STEPS, needWhyWords, REQUEST_PRESSED_WHY, RETRIED_WHY } from '../waiting-words';
import { CALL_THANKS_DAYS, CALL_WORDS } from '../calls';
import { NEW_JOB_DAYS, OCCASION_WORDS, type OccasionKind } from '../occasions';
import { commentSendsOn, foundByTopicOn, ownSuggestions } from '../profile-parts';
import {
  FIND_FRESH_DAYS,
  FIND_HOW_KEYS,
  findFact,
  LEADERS_WAIT_DAYS,
  type FindHow,
} from '../finds';
import { RECONNECT_QUIET_DAYS, type CheckVerdict, type RequestAnswer } from '../checks';
import { FOLLOWER_WHY, FOLLOWERS_KEPT_DAYS } from '../followers';
import { EVENT_PEOPLE_KEPT_DAYS, eventWhy } from '../events-near';
import { type EngagementKind, WARM_LEAD_DAYS } from '../helpful';
import type { GroupResults } from '../results';
import { EVER, reachedPeople, resultsByGroup } from './activity';
import { automationOf } from './automation';
import { conversationPace } from './conversation';
import { partnerRoom, partnerToday } from './partners';
import {
  chatKey,
  contactable,
  countryLetsSql,
  countryUnsureSql,
  countryRuleOf,
  inPlay,
  inPlayAnyOwner,
  inWorkspace,
  isClient,
  notLater,
  notNever,
  notOthers,
  openToMe,
  outreachSettingsOf,
  pitchable,
  recentOf,
  requestable,
  requestAnswerColumns,
  type Ctx,
  ruledOut,
  zoneOf,
} from './common';
import { businessToday } from './day';
import { leadPathOf, localOf } from './local';
import { changesOf } from './plan-changes';
import { milesBetweenTowns } from './towns';
import {
  acceptedMine,
  connectedToMe,
  goalStock,
  introsOnly,
  knowsThem,
  myOwnProfile,
  perDayFor,
  reconnectReady,
  sayHiReady,
  stillToReach,
} from './checks';
import { goalFacts } from './goal';
import { fewAhead, goalTries, goalWhy } from '../goal';
import { foundByTopicSince, workingBuild } from './live';
import { visitsDue } from './keep-warm';
import {
  keepWarmOn,
  VISIT_GAP_DAYS,
  VISIT_LIKES,
  visitLikes,
  visitWhy,
  WARM_BEFORE_HI_DAYS,
  warmBeforeHiWhy,
  warmUpEnds,
} from '../keep-warm';
import { playbooksInUse } from './friends';
import { retrySince } from './needs';
import { readinessFor } from './readiness';
import { groupFitOf } from './group-checks';
import { sendsToday } from './sends';
import { heldAmong } from './in-hands';
import { oneOnOnesOf, oneOnOnesShown } from './calls';
import { todayEvents } from './events-near';
import { postParts } from '../sends';
import { requestsPauseOf } from './request-pause';
import { slowsNow, startOfToday, warningOf } from './tidy';
import { cancelMostNow } from '../tidy';

/**
 * How many more good posts the comment pick reads than it has room for, so posts it then leaves out (not in English,
 * where it can't tell where their writer lives: decision 198) don't leave the day short.
 */
const UNSURE_PLACE_SPARE = 10;

const DAY = 86_400_000;
const HOUR = 3_600_000;
/** A message the person wrote to someone themselves this lately puts their next follow-up off. */
const MANUAL_QUIET_HOURS = 20;

/**
 * A chat the AI read as come to a close (decision 134): they said no or not now (`not_interested`) and there's nothing
 * left to do (no next step), so their last message needs nothing back. A chat with no pitch read isn't: never null, so
 * `not` it keeps them. `c` is its alias.
 */
const closedChat = (c: string) =>
  sql`(${sql.raw(c)}.pitch is not distinct from 'not_interested' and ${sql.raw(c)}.next_step is null)`;

const NONE_DONE: Record<DailyStep, number> = {
  friend_request: 0,
  first_message: 0,
  follow_up: 0,
  comment: 0,
  like: 0,
};

/**
 * Each person's steps on a network since the start of today that count against its daily limits, as Today counts
 * them; the live view (./live.ts) counts with it too, so the two never disagree. Each network counts only its own
 * steps, against its own limits.
 */
export async function dayCounts(
  ctx: Ctx,
  userIds: readonly string[],
  platform: Platform,
  todayFrom: Date,
): Promise<Map<string, Record<DailyStep, number>>> {
  const counted = new Map(userIds.map((id) => [id, { ...NONE_DONE }]));
  if (!userIds.length) return counted;
  const found = await rows<{ user_id: string } & Record<DailyStep, number>>(
    ctx.tx,
    sql`select t.user_id, count(*) filter (where t.kind = 'friend_request')::int as friend_request,
          count(*) filter (where t.step = 'first_message')::int as first_message,
          count(*) filter (where t.step = 'follow_up')::int as follow_up,
          count(*) filter (where t.kind = 'comment')::int as comment,
          count(*) filter (where t.kind = 'like')::int as "like"
        from addon_outreach.touches t
        join addon_outreach.profiles p on p.id = t.profile_id
        where t.workspace_id = ${ctx.scope.workspaceId!} and p.platform = ${platform}
          and t.user_id = any (${`{${userIds.join(',')}}`}::uuid[])
          and t.at >= ${todayFrom.toISOString()}::timestamptz
        group by t.user_id`,
  );
  for (const { user_id, ...done } of found) counted.set(user_id, done);
  return counted;
}
/** The most people from groups weighed for requests at once. */
const CANDIDATES_MOST = 500;

export { notNever, pitchable };

/** A friend request the person got, as Today and Waiting for you weigh it. */
export type RequestGot = {
  readonly id: string;
  readonly name: string;
  readonly url: string;
  readonly intro: string[];
  readonly mutual_friends: number | null;
  readonly group_name: string | null;
};

/** How a request the person got fits the playbooks in use. */
export const requestFit = (playbooks: readonly FitPlaybook[], p: RequestGot): Fit =>
  bestFit(playbooks, { lines: p.intro, mutualFriends: p.mutual_friends, groupName: p.group_name });

/** A request the person got, with what's known of it besides its profile (`requestAnswerColumns`). */
export type RequestAnswered = RequestGot & {
  readonly pressed: FriendAnswer | null;
  readonly said: RequestAnswer | null;
  readonly said_why: string | null;
};

/**
 * The requests the person got that Today lists as **Confirm their request** (decisions 30, 121 and 136), the ones they
 * pressed Confirm on first, then the best fits, as many as Today lists of a kind; the rest on a later day. Waiting for
 * you (./waiting.ts) lists the ones that are theirs to decide. A partner's is confirmed like anyone's (decision 81), and
 * so is a client's (decision 91): saying yes to a request is no pitch (`openToMe`, not `inPlay`).
 *
 * Where the extension answers them (Facebook's, LinkedIn's and Alignable's), as the person picked and the AI says
 * (`requestAnswerOf`): everyone's when they confirm them all, nobody's when they delete them all, and only the ones they
 * pressed Confirm on when they leave them to themselves. Elsewhere, the good fits by the lines their list showed, for
 * the person to confirm.
 */
export async function requestsToConfirm(
  ctx: Ctx,
  me: string,
  playbooks: readonly FitPlaybook[],
  platform: Platform = 'facebook',
  mode: RequestMode = 'fits',
): Promise<{ readonly p: RequestAnswered; readonly fit: Fit }[]> {
  const answering = answersRequests(platform);
  const picked = answering ? mode : 'fits';
  // The business's country setting skips some (decision 61): they're on the Skipped for country list instead. One the
  // person pressed Confirm on goes whatever it says. Only the network's own requests are its to confirm.
  const lets = countryLetsSql(await countryRuleOf(ctx), 'p');
  const ruled = await ruledOut(ctx);
  const asked = await rows<RequestAnswered & { pitched: boolean }>(
    ctx.tx,
    sql`select * from (
          select p.id, p.name, p.url, p.intro, p.mutual_friends, g.name as group_name, f.since,
            ${requestAnswerColumns}, (${notNever(ruled, 'p')}) as pitched,
            (${openToMe(me, 'p')} and ${lets}) as open
          from addon_outreach.friends f
          join addon_outreach.profiles p on p.id = f.profile_id
          left join addon_outreach.groups g on g.id = p.group_id
          left join addon_outreach.checks ch on ch.profile_id = p.id and ch.user_id = ${me}
          where f.workspace_id = ${ctx.scope.workspaceId!} and f.user_id = ${me}
            and f.state = 'request_received' and p.platform = ${platform} and ${contactable(ruled, 'p')}
        ) r
        where r.pressed = 'confirm' or (r.open and r.pressed is null)
        order by (r.pressed = 'confirm') desc nulls last, r.since desc
        limit ${CANDIDATES_MOST}`,
  );
  return asked
    .map(({ pitched, ...p }) => {
      const fit = requestFit(playbooks, p);
      return {
        p,
        fit,
        answer: requestAnswerOf({
          mode: picked,
          pressed: answering ? p.pressed : null,
          pitched,
          playbooks: playbooks.length > 0,
          said: answering && readsRequests(picked) ? p.said : null,
          good: fit.level === 'good',
        }),
      };
    })
    .filter(({ answer }) => answer === 'confirm')
    .sort(
      (a, b) =>
        Number(b.p.pressed === 'confirm') - Number(a.p.pressed === 'confirm') ||
        Number(b.p.said === 'confirm') - Number(a.p.said === 'confirm') ||
        b.fit.score - a.fit.score ||
        a.p.name.localeCompare(b.p.name),
    )
    .slice(0, TODAY_MOST)
    .map(({ p, fit }) => ({ p, fit }));
}

export const today = defineAddonQuery(outreachAddon, {
  name: 'outreach.today',
  description:
    'The person’s list for today on a network (Facebook unless named), for them or the extension to do: requests they got from people who fit a playbook to confirm, posts to like before a friend request, friend requests to people found in the business’s groups who fit a playbook (never anyone who runs a group, is on Don’t pitch or is in Contacts) or, on Instagram, LinkedIn and Alignable, to people found by topic whom the AI checked as good fits from their own page, a first message to new friends who accepted, friends the AI found a good fit to reconnect with, people ready for the offer to pitch, follow-ups to likely prospects gone quiet, replies owed and posts to comment on; with today’s steps against the daily limits. Nobody marked not a fit, nor a client in Contacts, is reached but with a reply.',
  input: TodayInput,
  output: TodayOutput,
  permission: 'outreach.use',
  ai: {
    tool: 'outreach_today',
    description:
      'Today on a network (Facebook unless named): the person’s list for today, for them or the extension to do (requests to confirm, likes before a friend request, friend requests, first messages, reconnecting, the pitch, follow-ups, replies owed, posts to comment on, and partners’ steps), each with its links (their page, the post, and chatUrl for their chat); and why no new friend requests are on it (requestsHeld), the day’s goal, today’s steps against the daily limits, any warning, the training wheels and whether they’re ready. A long day reads a kind at a time with kind.',
    keywords: ['todays list', 'who to message', 'follow-ups', 'pitch', 'say hi', 'reconnect'],
    answer: todayAnswer,
  },
  // The worker asks on a person's behalf for the morning push (decision 22).
  actors: ['human', 'system'],
  scope: inWorkspace,
  async handler(ctx, input) {
    const { list: whole } = await todayFor(ctx, input);
    const list = await forRunner(ctx, input.platform, whole);
    if (!input.kind) return list;
    const ofKind = (items: readonly { kind: string }[] | undefined) =>
      (items ?? []).filter((i) => i.kind === input.kind);
    return { ...list, items: ofKind(list.items), partners: ofKind(list.partners) } as typeof list;
  },
});

/**
 * Today's list as the extension is given it (decision 195, step 3): without anyone whose row the person skipped on
 * today's Plan, or moved to a time still ahead (../plan-changes.ts). A runner then never sees them, whoever plans its
 * go and whatever its build. The web, the phone and the Assistant get the whole list, as before.
 */
async function forRunner(
  ctx: Ctx,
  platform: Platform,
  list: z.input<typeof TodayOutput>,
): Promise<z.input<typeof TodayOutput>> {
  const me = userIdOf(ctx.actor);
  if (!me || ctx.meta.channel !== EXTENSION_CLIENT) return list;
  const now = Date.now();
  const { today } = await businessToday(ctx, now);
  return listWithoutOut(list, await changesOf(ctx, me, platform, today), now);
}

/**
 * The person's list for today on a network, as `outreach.today` gives it. With `plan`, as Autopilot's day's list is
 * worked out from it (decision 151, ./autopilot.ts): nobody held for the day's OK, a few spares past each daily limit,
 * and the limits as they stand without them (`most`), to tell the spares.
 */
export async function todayFor(
  ctx: Ctx,
  input: z.output<typeof TodayInput>,
  plan = false,
): Promise<{ list: z.input<typeof TodayOutput>; most: Readonly<Record<DailyStep, number>> }> {
  const me = userIdOf(ctx.actor);
  if (!me) throw HfosError.forbidden('Only a person has a list for today.');
  const ws = ctx.scope.workspaceId!;
  const now = Date.now();
  // A network's cap on requests in any 7 days (LinkedIn's 80 invitations): today's limit never goes past what's left.
  const weekly = NETWORKS[input.platform].weeklyRequests;
  // What needs nothing from another read is asked together: the questions leave for the database at once, where each
  // used to wait for the answer before it (speed audit, Nov 2026). They're awaited together too, so one that fails
  // ends the day's list here, with nothing left asking behind it.
  const [
    ruled,
    todayStart,
    { settings: everything, choices: settings, wheels, fresh, slower, rules },
    sentThisWeek,
    readiness,
    [mine],
    paused,
    playbooks,
    countryRule,
  ] = await Promise.all([
    // Who the rules leave out, read once for every list below: building the day changes nobody's marks.
    ruledOut(ctx),
    startOfToday(ctx, now),
    // The person's choices, training wheels and limits on this network: each network's are its own.
    automationOf(ctx, me, now, input.platform),
    weekly === null
      ? null
      : rows<{ n: number }>(
          ctx.tx,
          sql`select count(*)::int as n from addon_outreach.touches t
                join addon_outreach.profiles p on p.id = t.profile_id
                where t.workspace_id = ${ws} and t.user_id = ${me} and t.kind = 'friend_request'
                  and p.platform = ${input.platform} and t.at >= ${new Date(now - 7 * DAY).toISOString()}::timestamptz`,
        ),
    // Until they're ready (decision 63), the list keeps only replies owed to people who wrote to them, and nothing is
    // done on its own: Get ready shows in place of the rest. Their profile never holds it (decision 90).
    readinessFor(ctx, me, input.platform),
    // No new friend requests while 200 of theirs wait for an answer there, or their friends there near its cap
    // (decision 97): nor the likes before them, as after a warning.
    // With how many of those the extension sent, and Cancel all's left (decision 121), for the note's buttons.
    rows<{
      waiting: number;
      friends: number;
      extension: number;
      cancelling: number;
    }>(
      ctx.tx,
      sql`select count(*) filter (where f.state = 'request_sent')::int as waiting,
              count(*) filter (where f.state = 'friends')::int as friends,
              count(*) filter (where f.state = 'request_sent' and exists (
                select 1 from addon_outreach.touches t where t.profile_id = p.id and t.user_id = ${me}
                  and t.kind = 'friend_request' and t.auto))::int as extension,
              count(*) filter (where f.state = 'request_sent' and f.cancel_at is not null
                and f.cancel_at >= f.since)::int as cancelling
            from addon_outreach.friends f
            join addon_outreach.profiles p on p.id = f.profile_id
            where f.workspace_id = ${ws} and f.user_id = ${me} and p.platform = ${input.platform}`,
    ),
    // The network said they reached their monthly limit there (decision 147): none till the day it ends, whatever
    // else would hold them, as only that day lets them start again.
    requestsPauseOf(ctx, me, input.platform, now),
    playbooksInUse(ctx, input.platform),
    countryRuleOf(ctx),
  ]);
  const todayFrom = todayStart.toISOString();
  // The network's own warning and steps: another network's never slow this one or use up its limits.
  const [warning, counts] = await Promise.all([
    warningOf(ctx, me, input.platform, todayStart, now),
    dayCounts(ctx, [me], input.platform, todayStart),
  ]);
  const done = counts.get(me)!;
  // Working only the groups they're in (decision 148): nobody found in another group is theirs to reach.
  const onlyMine = onlyMyGroups(settings);
  // The business's own on this network, halved after a warning there, on training wheels there, and while new there.
  const limits = todayLimits(
    done,
    networkLimitsNow(
      input.platform,
      slowsNow(warning, now) || slower,
      businessLimitsOn(rules, input.platform),
    ),
  );
  let week: { done: number; most: number } | null = null;
  if (weekly !== null) {
    week = { done: sentThisWeek?.[0]?.n ?? 0, most: weekly };
    const r = limits.friend_request;
    r.most = Math.min(r.most, r.done + Math.max(0, weekly - week.done));
  }
  // The limits as they stand; Autopilot's day's list (decision 151, answer 5a) has a few spares past each.
  const most = Object.fromEntries(DAILY_STEPS.map((step) => [step, limits[step].most])) as Record<
    DailyStep,
    number
  >;
  if (plan) for (const step of DAILY_STEPS) limits[step].most += autopilotSpares(most[step]);
  const ready = readiness.ready;
  // Their profile there, read on its own on the 1st: what the AI suggests waits for their OK (decision 99).
  const suggested = ownSuggestions(readiness.profileCheck);
  const profileOwn =
    suggested && readiness.profileCheck
      ? { at: readiness.profileCheck.at, parts: suggested }
      : null;
  const held = requestsHeldOn(input.platform, mine ?? { waiting: 0, friends: 0 });
  // Cancel all's pace now, for the note (decision 126, answer 9a).
  const requestsHeld = paused
    ? requestsLimitHeld(paused.day)
    : held && {
        ...held,
        cancelMost: cancelMostNow(input.platform, {
          going: held.cancelling > 0,
          waiting: mine?.waiting ?? 0,
          warned: slowsNow(warning, now),
          slower,
        }),
      };
  const requestsOff =
    (warning !== null && new Date(warning.requestsFrom).getTime() > now) || requestsHeld !== null;
  // Who the business's country setting lets be reached (decision 61): everything new on the list but a reply owed.
  // Only this network's people: every list of the day is one network's (Chris: each network on its own).
  const lets = sql`(${countryLetsSql(countryRule, 'p')} and p.platform = ${input.platform})`;
  // Under Autopilot (decision 151), nobody new is reached till the person OKs them on the day's list, nor anyone
  // further along till they're OK'd once: `reach` is `lets` with that. A reply owed, an answer to their comment, a
  // request to confirm and Recommend them go as ever. The day's list itself is worked out without it (`plan`).
  const gate = settings.autopilot === true && !plan;
  const autopilotOkd = (who: SQL) =>
    gate
      ? sql`(${who} and exists (select 1 from addon_outreach.autopilot_people ap
        where ap.workspace_id = ${ws} and ap.user_id = ${me} and ap.profile_id = p.id and ap.state = 'ok'))`
      : who;
  const reach = autopilotOkd(lets);
  // Someone the country setting can't place yet (decision 198, the owner's "Yes, for comments only"): only a comment
  // under their post asking for what the business offers goes, and only when the post is in English (below).
  const unsurePlace = autopilotOkd(
    sql`(${countryUnsureSql(countryRule, 'p')} and p.platform = ${input.platform})`,
  );
  // The soonest any playbook in use goes: a first message so many days after they accept, and a follow-up in a chat
  // that started another way so many quiet days after the person wrote.
  const paces = (playbooks.length ? playbooks.map((p) => p.details.pace) : [null]).map(paceOf);
  const pace = {
    messageAfterDays: Math.min(...paces.map((p) => p.messageAfterDays)),
    firstGap: Math.min(...paces.map((p) => p.followUpGaps[0] ?? 1)),
  };
  const ago = (days: number) => new Date(now - days * DAY).toISOString();
  const items: TodayItem[] = [];
  const item = (more: Partial<TodayItem> & Pick<TodayItem, 'kind' | 'name'>): TodayItem => ({
    profileId: null,
    profileUrl: null,
    chatId: null,
    threadKey: null,
    postId: null,
    postUrl: null,
    posted: null,
    post: null,
    postWhole: null,
    asking: false,
    why: [],
    summary: null,
    nextStep: null,
    playbookName: null,
    demoLink: null,
    videoLink: null,
    send: null,
    personId: null,
    demoBooked: false,
    partnerId: null,
    requests: false,
    recent: [],
    ...more,
  });
  // The demo link for a message (decision 24): the first playbook in use with a link, by name.
  const linked = [...playbooks]
    .sort((a, b) => a.name.localeCompare(b.name))
    .find((p) => p.details.link);
  // Their own Lead calendar comes first (decision 178), on the playbook link's address when that's one of the business's
  // booking pages; the playbook's link is the backup.
  const leadPath = linked && bookingPageOf(linked.details.link) ? await leadPathOf(ctx, me) : null;
  const bookLink =
    linked && leadPath
      ? `${new URL(linked.details.link!).origin}${leadPath}`
      : linked?.details.link;
  const demoFor = (profileId: string | null) =>
    bookLink && profileId ? demoLink(bookLink, demoRef(me, profileId)) : null;

  // Requests the person got to confirm, as they picked and the AI says (decisions 30, 121 and 136). The rest lately
  // are theirs to decide, in Waiting for you.
  for (const { p, fit } of await requestsToConfirm(
    ctx,
    me,
    playbooks,
    input.platform,
    requestModeOf(settings),
  ))
    items.push(
      item({
        kind: 'confirm',
        name: p.name,
        profileId: p.id,
        profileUrl: p.url,
        why: [
          inNetworkWords('Asked to be your friend', input.platform),
          ...(p.pressed === 'confirm'
            ? [REQUEST_PRESSED_WHY.confirm]
            : p.said === 'confirm' && p.said_why
              ? [p.said_why]
              : fit.reasons),
        ],
        playbookName: fit.playbookName,
      }),
    );

  // A follow network (Instagram's): a follow is its request, and someone among the person's followers follows them,
  // which says nothing of whether the person follows them back.
  const kit = NETWORKS[input.platform];
  const follows = kit.follows;

  // Warm leads (decision 50): people who reacted to or commented on the person's helpful posts lately. A comment
  // waits for an answer; someone not a friend yet goes first for a like back, then a friend request, as anyone does.
  // On a follow network, someone who followed the person is followed back at once: they made the first move.
  const warm = await rows<{
    id: string;
    name: string;
    url: string;
    friendship: string;
    kind: EngagementKind;
    comment: string | null;
    post_url: string | null;
    group_name: string | null;
    playbook_name: string | null;
    liked_at: Date | string | null;
    warm_up_missed_at: Date | string | null;
    request_closed: boolean;
    reached: boolean;
    answered: boolean;
    free: boolean;
  }>(
    ctx.tx,
    sql`select distinct on (e.profile_id, e.kind) p.id, p.name, p.url, p.friendship, e.kind, e.comment,
            h.post_url, g.name as group_name, pb.name as playbook_name, p.warm_up_missed_at,
            not ${requestable('p')} as request_closed,
            (select max(t.at) from addon_outreach.touches t
              where t.profile_id = p.id and t.user_id = ${me} and t.kind = 'like'
                and t.at >= ${ago(WARM_UP_WINDOW_DAYS)}::timestamptz) as liked_at,
            (exists (select 1 from addon_outreach.touches t
                where t.profile_id = p.id and t.kind = 'friend_request')
              or exists (select 1 from addon_outreach.friends f
                where f.profile_id = p.id and f.user_id = ${me}
                  ${follows ? sql`and f.state not in ('friends', 'request_received')` : sql``})) as reached,
            exists (select 1 from addon_outreach.touches t
              where t.user_id = ${me} and t.kind = 'comment' and h.post_url is not null
                and t.post_url = h.post_url and t.at >= e.seen_at) as answered,
            ${notOthers(ruled, me, 'p')} as free
          from addon_outreach.engagements e
          join addon_outreach.profiles p on p.id = e.profile_id
          left join addon_outreach.helpful h on h.id = e.helpful_id
          left join addon_outreach.groups g on g.id = h.group_id
          left join addon_outreach.playbooks pb on pb.id = h.playbook_id
          where e.workspace_id = ${ws} and e.user_id = ${me}
            and e.seen_at >= ${ago(WARM_LEAD_DAYS)}::timestamptz
            and p.friendship <> 'self' and ${pitchable(ruled, 'p')} and ${inPlayAnyOwner(ruled, me, 'p')} and ${lets}
            and not exists (select 1 from addon_outreach.group_people x
              where x.profile_id = p.id and x.runs_group)
          order by e.profile_id, e.kind, e.seen_at desc`,
  );
  // Where the post is: its group on Facebook, and the person's own feed elsewhere ("on LinkedIn"). Off any helpful
  // post, the network's own notifications said it (Alignable's): a recommendation, or their post or answer liked.
  const on = (w: (typeof warm)[number]) =>
    w.group_name
      ? ` in ${w.group_name}`
      : input.platform === 'facebook'
        ? ''
        : ` on ${NETWORKS[input.platform].name}`;
  const did = (w: (typeof warm)[number]) =>
    w.kind === 'recommend'
      ? `Recommended you${on(w)}`
      : w.kind === 'follow'
        ? `Followed you${on(w)}`
        : `${w.kind === 'comment' ? 'Commented on' : 'Reacted to'} your post${on(w)}`;
  // Only a comment under a helpful post the extension can open again is answered there.
  const answers = warm
    .filter((w) => w.kind === 'comment' && w.comment && w.post_url && !w.answered)
    .slice(0, leftToday(limits, 'warm_lead'));
  for (const w of answers)
    items.push(
      item({
        kind: 'warm_lead',
        name: w.name,
        profileId: w.id,
        profileUrl: w.url,
        postUrl: w.post_url,
        ...shownPost(w.comment!),
        why: [did(w)],
        playbookName: w.playbook_name,
      }),
    );
  // Each person once, the comment over the reaction (comments come first).
  const once = new Map<string, (typeof warm)[number]>();
  for (const w of warm) if (!once.has(w.id)) once.set(w.id, w);
  // Who followed the person, on a follow network: being among their followers isn't being followed back.
  const followedYou = new Set(warm.filter((w) => w.kind === 'follow').map((w) => w.id));
  // Another teammate's person (decision 107) is answered, and followed back, but never friended from here; nor is
  // someone whose page offers no friend request (decision 156).
  const toFriend = [...once.values()].filter(
    (w) =>
      (w.free || followedYou.has(w.id)) &&
      !w.reached &&
      !w.request_closed &&
      !(follows ? ['request_sent'] : ['friends', 'request_sent', 'request_received']).includes(
        w.friendship,
      ),
  );
  const warmIds = new Set(toFriend.map((w) => w.id));
  // Today's warm-ups that found nothing to like, or a like that wouldn't go, take the day's likes as a like does
  // (decision 138): their requests are ready now, and likes that keep failing no longer add new ones ahead of them.
  const [missed] = await rows<{ n: number }>(
    ctx.tx,
    sql`select count(*)::int as n from addon_outreach.profiles p
          where p.workspace_id = ${ws} and p.platform = ${input.platform}
            and p.warm_up_missed_at >= ${todayFrom}::timestamptz`,
  );
  const likeRoom = Math.max(0, leftToday(limits, 'warm_up') - (missed?.n ?? 0));
  // Warm-ups while they decide (decision 161, ../keep-warm.ts): whoever's waiting on the person's request here, in its
  // warm-up, gets a visit every few days at random that likes 1 or 2 of their newest posts (`visitLikes`), while the
  // person's warm-ups are on and their computer's build does visits (`keepWarmOn`). The day's likes go to them first,
  // a second one each only while there's room; the likes before new requests get what's left.
  const visitWeeks = (await outreachSettingsOf(ctx)).cancelRequestsAfterWeeks;
  const visits =
    settings.warmUp && likeRoom >= VISIT_LIKES.least && keepWarmOn(await workingBuild(ctx, me))
      ? await visitsDue(ctx, me, {
          platform: input.platform,
          weeks: visitWeeks,
          now,
          todayFrom: todayStart,
          allowed: sql`(${pitchable(ruled, 'p')} and ${contactable(ruled, 'p')} and ${inPlay(ruled, me, 'p')} and ${reach})`,
          most: Math.floor(likeRoom / VISIT_LIKES.least),
        })
      : [];
  const day = todayStart.toISOString().slice(0, 10);
  const likesFor = visits.map((v) => visitLikes(v.id, day));
  // Past the day's room, the visits with two drop to one, the last first.
  let over = likesFor.reduce((sum, n) => sum + n, 0) - likeRoom;
  for (let i = likesFor.length - 1; i >= 0 && over > 0; i--) {
    const cut = Math.min(over, likesFor[i]! - VISIT_LIKES.least);
    likesFor[i] = likesFor[i]! - cut;
    over -= cut;
  }
  visits.forEach((v, i) => {
    const until = warmUpEnds(v.since, v.warm_up_from, visitWeeks);
    items.push(
      item({
        kind: 'warm_up',
        name: v.name,
        profileId: v.id,
        profileUrl: v.url,
        why: visitWhy(input.platform, until),
        playbookName: v.playbook_name,
        keepWarm: { likes: likesFor[i]!, until: until.toISOString() },
      }),
    );
  });
  const warmUpLeft = Math.max(0, likeRoom - likesFor.reduce((sum, n) => sum + n, 0));
  let warmRequests = 0;
  let warmLikes = 0;
  if (!requestsOff)
    for (const w of toFriend) {
      const liked = w.liked_at === null ? null : new Date(w.liked_at).getTime();
      const followed = followedYou.has(w.id);
      const ready =
        followed ||
        !settings.warmUp ||
        w.warm_up_missed_at !== null ||
        (liked !== null && liked <= now - WARM_UP_WAIT_HOURS * HOUR);
      if (ready && warmRequests < leftToday(limits, 'friend_request')) {
        warmRequests++;
        items.push(
          item({
            kind: 'friend_request',
            name: w.name,
            profileId: w.id,
            profileUrl: w.url,
            why: [
              did(w),
              ...(followed && w.kind !== 'follow' ? [`Followed you${on(w)}`] : []),
              ...(liked !== null ? ['You liked a post of theirs back'] : []),
            ],
            playbookName: w.playbook_name,
          }),
        );
      } else if (!ready && liked === null && warmLikes < warmUpLeft) {
        warmLikes++;
        items.push(
          item({
            kind: 'warm_up',
            name: w.name,
            profileId: w.id,
            profileUrl: w.url,
            why: [did(w), 'Like one of theirs back: their friend request comes a day after'],
            playbookName: w.playbook_name,
          }),
        );
      }
    }

  // A network that checks people found by topic (decision 92, the kit's `foundChecksPerDay`), for a computer whose
  // build does (`FOUND_BY_TOPIC_SINCE`): its people are those found and checked good by the AI, below. An older
  // build, or a network that weighs people by the words they show (Facebook's), keeps the pick before it. The same
  // build drafts comments to wait in `sends` where the network's comments wait at first (`commentsWait`), and on
  // LinkedIn one from 0.99.0 (`commentSendsOn`, decision 102); an older one would take an OK'd comment for a
  // message, so it gets none.
  // On Facebook the same goes for the day's reply in a group (decision 114, `groupRepliesOn`).
  const build =
    kit.foundChecksPerDay !== null || kit.commentsWait === 'hold' || input.platform === 'facebook'
      ? await workingBuild(ctx, me)
      : null;
  const byTopic = kit.foundChecksPerDay !== null && foundByTopicOn(build);
  const commentSends = kit.commentsWait === 'hold' && commentSendsOn(input.platform, build);
  const groupReplies = input.platform === 'facebook' && groupRepliesOn(build);

  // People found by a search (the Instagram and Alignable plan's "people found by a search"): whoever wrote a post the
  // network's own search found, off any group, that the AI said was worth a comment. The comment, or a like, is their
  // warm-up: with Like a post first on, their request comes a day after it; before it, their post's comment is on the
  // list instead. Ahead of the groups' people, whom nothing has warmed yet. On a follow network (Instagram's, whose
  // hashtags and places its runner looks at), whose comments wait for the person, a like of theirs is on the list
  // too, for the runner to do: enough for tomorrow's follows, as the groups' people's are.
  //
  // For a build that finds people by topic, this pick only carries on with writers it warmed up already (a like or a
  // comment noted before the person switched to finding people by topic, their request not sent: decision 92's 11),
  // so nobody half-way through a warm-up is dropped; nobody new comes from it, and it lists no likes.
  let searchRequests = 0;
  let searchLikes = 0;
  // Writers this pick warmed up, ready or not, for a build that finds people by topic: the found pick leaves them to
  // it.
  const carried = new Set<string>();
  let carriedWaiting = 0;
  const searchLeft = Math.max(0, leftToday(limits, 'friend_request') - warmRequests);
  const searchLikesLeft =
    follows && settings.warmUp && !byTopic ? Math.max(0, warmUpLeft - warmLikes) : 0;
  if (playbooks.length && !requestsOff && (searchLeft || searchLikesLeft)) {
    const switched = byTopic ? await foundByTopicSince(ctx, me, input.platform) : null;
    const searched = await rows<{
      id: string;
      name: string;
      url: string;
      intro: string[];
      body: string;
      playbook_name: string | null;
      warmed_at: Date | string | null;
      warm_up_missed_at: Date | string | null;
    }>(
      ctx.tx,
      sql`select distinct on (p.id) p.id, p.name, p.url, p.intro, po.body, pb.name as playbook_name,
              p.warm_up_missed_at,
              (select max(t.at) from addon_outreach.touches t
                where t.profile_id = p.id and t.user_id = ${me} and t.kind in ('like', 'comment')
                  and t.at >= ${ago(WARM_UP_WINDOW_DAYS)}::timestamptz
                  ${
                    // For a build that finds people by topic, only a warm-up from before the person switched to it
                    // counts (`foundByTopicSince`): a like or a comment since, found or not (LinkedIn's comment on its
                    // own, or one OK'd), is no AI check. With no switch known yet, none does.
                    byTopic
                      ? sql`and t.at < ${switched?.toISOString() ?? null}::timestamptz`
                      : sql``
                  }) as warmed_at
            from addon_outreach.posts po
            join addon_outreach.profiles p on p.id = po.profile_id
            left join addon_outreach.playbooks pb on pb.id = po.playbook_id
            where po.workspace_id = ${ws} and po.group_id is null and po.check_state = 'good'
              and po.seen_at >= ${ago(WARM_UP_WINDOW_DAYS)}::timestamptz
            and p.person_id is null and ${pitchable(ruled, 'p')} and ${inPlay(ruled, me, 'p')} and ${reach}
              and p.friendship not in ('self', 'friends', 'request_sent', 'request_received')
              and ${requestable('p')} and not ${myOwnProfile(me)}
              and not exists (select 1 from addon_outreach.group_people x
                where x.profile_id = p.id and x.runs_group)
              and not exists (select 1 from addon_outreach.friends f
                where f.profile_id = p.id and f.user_id = ${me})
              and not exists (select 1 from addon_outreach.touches t
                where t.profile_id = p.id and t.kind = 'friend_request')
              ${
                // Someone found whom the AI checked good, or might fit, is the found pick's, below.
                byTopic
                  ? sql`and not exists (select 1 from addon_outreach.checks ch where ch.profile_id = p.id
                      and ch.user_id = ${me} and ch.via = 'found' and ch.verdict in ('good', 'maybe'))`
                  : sql``
              }
            order by p.id, po.seen_at desc
            limit ${CANDIDATES_MOST}`,
    );
    const fitted = searched.flatMap((p) => {
      if (warmIds.has(p.id)) return [];
      const warmedAt = p.warmed_at === null ? null : new Date(p.warmed_at).getTime();
      // A build that finds people by topic carries on only with those warmed up already.
      if (byTopic && warmedAt === null) return [];
      const fit = bestFit(playbooks, {
        lines: [p.body, ...p.intro],
        mutualFriends: null,
        groupName: null,
      });
      return fit.level === 'skip' ? [] : [{ p, fit, warmedAt, warmed: warmedAt !== null }];
    });
    fitted.sort((a, b) => b.fit.score - a.fit.score || a.p.name.localeCompare(b.p.name));
    if (byTopic) for (const { p } of fitted) carried.add(p.id);
    const ready = fitted.filter(
      ({ p, warmedAt }) =>
        !settings.warmUp ||
        p.warm_up_missed_at !== null ||
        (warmedAt !== null && warmedAt <= now - WARM_UP_WAIT_HOURS * HOUR),
    );
    if (byTopic) carriedWaiting = fitted.length - ready.length;
    if (searchLikesLeft) {
      // Enough warmed up for tomorrow's follows: those waiting, and those liked lately, count.
      const waiting = fitted.filter(
        ({ p, warmedAt }) =>
          warmedAt !== null &&
          p.warm_up_missed_at === null &&
          warmedAt > now - WARM_UP_WAIT_HOURS * HOUR,
      );
      const wanted = Math.max(0, limits.friend_request.most - waiting.length - warmLikes);
      const cold = fitted.filter(
        ({ p, warmedAt }) => warmedAt === null && p.warm_up_missed_at === null,
      );
      for (const { p, fit } of cold.slice(0, Math.min(searchLikesLeft, wanted))) {
        searchLikes++;
        warmIds.add(p.id);
        items.push(
          item({
            kind: 'warm_up',
            name: p.name,
            profileId: p.id,
            profileUrl: p.url,
            why: [
              `Wrote a post your search on ${kit.name} found`,
              ...fit.reasons,
              'Their friend request comes a day after',
            ],
            playbookName: fit.playbookName ?? p.playbook_name,
          }),
        );
      }
    }
    for (const { p, fit, warmed } of ready.slice(0, searchLeft)) {
      searchRequests++;
      warmIds.add(p.id);
      items.push(
        item({
          kind: 'friend_request',
          name: p.name,
          profileId: p.id,
          profileUrl: p.url,
          why: [
            `Wrote a post your search on ${NETWORKS[input.platform].name} found`,
            ...fit.reasons,
            ...(warmed ? ['You commented on or liked their post'] : []),
          ],
          playbookName: fit.playbookName ?? p.playbook_name,
        }),
      );
    }
  }

  // People found by topic (decision 92), for a build that finds them: the person's own finds on this network whose
  // AI check from their own page was good, found in the last two weeks and still someone to reach; a group's member
  // only once the group's leaders were read first. How they were found and what the AI saw say why. The warm-up is a
  // like on every network, and a poster's is the post it found; their request comes a day after it, or at once after
  // a warm-up missed. The list has likes enough for tomorrow's requests, as the groups' people's are.
  let foundRequests = 0;
  let foundLikes = 0;
  const foundLeft = Math.max(
    0,
    leftToday(limits, 'friend_request') - warmRequests - searchRequests,
  );
  const foundLikesLeft = settings.warmUp ? Math.max(0, warmUpLeft - warmLikes - searchLikes) : 0;
  if (byTopic && playbooks.length && !requestsOff && (foundLeft || foundLikesLeft)) {
    const good = (await foundGood(ctx, me, input.platform, reach, now, onlyMine)).filter(
      (p) => !warmIds.has(p.id) && !carried.has(p.id),
    );
    const likedBy = (p: FoundGood) => (p.liked_at === null ? null : new Date(p.liked_at).getTime());
    const ready = good.filter((p) => {
      const liked = likedBy(p);
      return (
        !settings.warmUp ||
        p.warm_up_missed_at !== null ||
        (liked !== null && liked <= now - WARM_UP_WAIT_HOURS * HOUR)
      );
    });
    for (const p of ready.slice(0, foundLeft)) {
      foundRequests++;
      warmIds.add(p.id);
      items.push(
        item({
          kind: 'friend_request',
          name: p.name,
          profileId: p.id,
          profileUrl: p.url,
          why: [
            ...foundWhy(p, input.platform),
            ...(settings.warmUp && likedBy(p) !== null
              ? [
                  !p.post_id
                    ? 'You liked a post of theirs'
                    : p.how === 'commented'
                      ? 'You liked their comment on the post it found'
                      : 'You liked the post it found',
                ]
              : []),
          ],
          playbookName: p.playbook_name,
        }),
      );
    }
    if (foundLikesLeft) {
      // Enough warmed up for tomorrow's requests: those waiting, the old pick's among them, and those liked lately.
      const waiting = good.filter((p) => {
        const liked = likedBy(p);
        return (
          liked !== null && p.warm_up_missed_at === null && liked > now - WARM_UP_WAIT_HOURS * HOUR
        );
      }).length;
      const wanted = Math.max(0, limits.friend_request.most - waiting - carriedWaiting - warmLikes);
      const cold = good.filter((p) => likedBy(p) === null && p.warm_up_missed_at === null);
      for (const p of cold.slice(0, Math.min(foundLikesLeft, wanted))) {
        foundLikes++;
        warmIds.add(p.id);
        // A poster's like goes on the post it found, which the item carries for the runner to open; a commenter's on
        // their comment there (decision 116).
        const found = p.post_id !== null && p.post_url !== null;
        const comment = found && p.how === 'commented';
        items.push(
          item({
            kind: 'warm_up',
            name: p.name,
            profileId: p.id,
            profileUrl: p.url,
            ...(found
              ? {
                  postId: p.post_id,
                  postUrl: p.post_url,
                  posted: p.posted,
                  ...(p.body === null ? {} : shownPost(p.body)),
                  ...(comment ? { likeComment: true } : {}),
                }
              : {}),
            why: [
              ...foundWhy(p, input.platform),
              comment
                ? 'Like their comment on the post it found: their friend request comes a day after'
                : found
                  ? 'Like the post it found: their friend request comes a day after'
                  : 'Their friend request comes a day after',
            ],
            playbookName: p.playbook_name,
          }),
        );
      }
    }
  }

  // The person's followers on Facebook (decision 113), and people hosting or going to events near them there (decision
  // 188): those who aren't friends, checked by the AI like friends, and good. Ahead of the groups' people, as they made
  // the first move or are close by. With Like a post first on, their request comes a
  // day after one of their posts was liked, or at once after a warm-up missed, and the list has likes for tomorrow's.
  let followerRequests = 0;
  let followerLikes = 0;
  const followersLeft = Math.max(
    0,
    leftToday(limits, 'friend_request') - warmRequests - searchRequests - foundRequests,
  );
  const followerLikesLeft = settings.warmUp
    ? Math.max(0, warmUpLeft - warmLikes - searchLikes - foundLikes)
    : 0;
  if (
    input.platform === 'facebook' &&
    playbooks.length &&
    !requestsOff &&
    (followersLeft || followerLikesLeft)
  ) {
    const good = (
      await rows<{
        id: string;
        name: string;
        url: string;
        check_why: string[];
        playbook_name: string | null;
        liked_at: Date | string | null;
        warm_up_missed_at: Date | string | null;
        follows: boolean;
        event_name: string | null;
        event_host: boolean | null;
      }>(
        ctx.tx,
        sql`select p.id, p.name, p.url, ch.why as check_why, pb.name as playbook_name, p.warm_up_missed_at,
                (select max(t.at) from addon_outreach.touches t
                  where t.profile_id = p.id and t.user_id = ${me} and t.kind = 'like'
                    and t.at >= ${ago(WARM_UP_WINDOW_DAYS)}::timestamptz) as liked_at,
                w.follows, ev.name as event_name, ev.host as event_host
              from (
                select x.profile_id, bool_or(x.follows) as follows from (
                  select fo.profile_id, true as follows from addon_outreach.followers fo
                  where fo.workspace_id = ${ws} and fo.user_id = ${me}
                    and fo.seen_at >= ${ago(FOLLOWERS_KEPT_DAYS)}::timestamptz
                  union all
                  select ep.profile_id, false as follows from addon_outreach.event_people ep
                  where ep.workspace_id = ${ws} and ep.user_id = ${me}
                    and ep.seen_at >= ${ago(EVENT_PEOPLE_KEPT_DAYS)}::timestamptz
                ) x group by x.profile_id
              ) w
              join addon_outreach.profiles p on p.id = w.profile_id
              join addon_outreach.checks ch on ch.profile_id = p.id and ch.user_id = ${me}
                and ch.verdict in ('good', 'maybe')
              left join addon_outreach.playbooks pb on pb.id = ch.playbook_id
              left join lateral (
                select e.name, ep.host from addon_outreach.event_people ep
                join addon_outreach.events e on e.id = ep.event_id
                where ep.profile_id = p.id and ep.user_id = ${me}
                  and ep.seen_at >= ${ago(EVENT_PEOPLE_KEPT_DAYS)}::timestamptz
                order by ep.host desc, ep.seen_at desc limit 1
              ) ev on true
              where p.platform = 'facebook'
              and not ${knowsThem(me)} and ${stillToReach(ruled, me)} and ${reach}
                and not exists (select 1 from addon_outreach.friends fr
                  where fr.profile_id = p.id and fr.user_id = ${me})
                and not exists (select 1 from addon_outreach.touches t
                  where t.profile_id = p.id and t.kind = 'friend_request')
              order by (ch.verdict = 'good') desc, ch.checked_at desc nulls last, p.id
              limit ${CANDIDATES_MOST}`,
      )
    ).filter((p) => !warmIds.has(p.id));
    const likedBy = (p: (typeof good)[number]) =>
      p.liked_at === null ? null : new Date(p.liked_at).getTime();
    const whyOf = (p: (typeof good)[number]) => [
      ...(p.follows ? [FOLLOWER_WHY] : []),
      ...(p.event_name ? [eventWhy(p.event_name, p.event_host ?? false)] : []),
      ...p.check_why.slice(0, FOUND_WHY_MOST),
    ];
    const ready = good.filter((p) => {
      const liked = likedBy(p);
      return (
        !settings.warmUp ||
        p.warm_up_missed_at !== null ||
        (liked !== null && liked <= now - WARM_UP_WAIT_HOURS * HOUR)
      );
    });
    for (const p of ready.slice(0, followersLeft)) {
      followerRequests++;
      warmIds.add(p.id);
      items.push(
        item({
          kind: 'friend_request',
          name: p.name,
          profileId: p.id,
          profileUrl: p.url,
          why: [
            ...whyOf(p),
            ...(settings.warmUp && likedBy(p) !== null ? ['You liked a post of theirs'] : []),
          ],
          playbookName: p.playbook_name,
        }),
      );
    }
    if (followerLikesLeft) {
      // Enough warmed up for tomorrow's requests: those waiting, and those liked lately, count.
      const waiting = good.filter((p) => {
        const liked = likedBy(p);
        return (
          liked !== null && p.warm_up_missed_at === null && liked > now - WARM_UP_WAIT_HOURS * HOUR
        );
      }).length;
      const wanted = Math.max(0, limits.friend_request.most - waiting - warmLikes - searchLikes);
      const cold = good.filter((p) => likedBy(p) === null && p.warm_up_missed_at === null);
      for (const p of cold.slice(0, Math.min(followerLikesLeft, wanted))) {
        followerLikes++;
        warmIds.add(p.id);
        items.push(
          item({
            kind: 'warm_up',
            name: p.name,
            profileId: p.id,
            profileUrl: p.url,
            why: [...whyOf(p), 'Their friend request comes a day after'],
            playbookName: p.playbook_name,
          }),
        );
      }
    }
  }

  // Friend requests: people found in the groups, the best fit first. With Like a post first on (decision 33),
  // someone's request waits a day after one of their posts was liked, and the list has likes for tomorrow's. Only on
  // a network that weighs people by the words they show (Facebook's): elsewhere a group's member reaches the list
  // only as someone found, after a good check (decision 92). The AI checks them too (decision 116): someone it says
  // doesn't fit is left off, and a good fit comes ahead, with what it said.
  const requestsLeft = Math.max(
    0,
    leftToday(limits, 'friend_request') -
      warmRequests -
      searchRequests -
      foundRequests -
      followerRequests,
  );
  const likesLeft = Math.max(0, warmUpLeft - warmLikes - searchLikes - foundLikes - followerLikes);
  if (
    kit.foundChecksPerDay === null &&
    playbooks.length &&
    !requestsOff &&
    (requestsLeft || (settings.warmUp && likesLeft))
  ) {
    // At most 500 are weighed: the people seen in a group most recently (the owner, 24 Nov 2026), as the AI's check
    // picks them (`membersNext`). They were the first 500 by id, so with more than that the rest were never weighed.
    const found = await rows<{
      id: string;
      name: string;
      url: string;
      intro: string[];
      mutual_friends: number | null;
      lines: string[];
      group_id: string;
      group_name: string | null;
      group_detail: string | null;
      group_members: number | null;
      group_privacy: 'public' | 'private' | null;
      check_state: GroupCheckState | null;
      check_why: string[];
      check_playbook_id: string | null;
      in_group: boolean;
      liked_at: Date | string | null;
      warm_up_missed_at: Date | string | null;
      verdict: CheckVerdict | null;
      verdict_why: string[] | null;
      verdict_playbook: string | null;
    }>(
      ctx.tx,
      sql`select * from (select distinct on (p.id) p.id, p.name, p.url, p.intro, p.mutual_friends, gp.lines,
              gp.seen_at,
              gp.group_id, g.name as group_name, g.detail as group_detail, g.members as group_members,
              g.privacy as group_privacy, p.warm_up_missed_at, g.check_state, g.check_why, g.check_playbook_id,
              exists (select 1 from addon_outreach.my_groups m
                where m.group_id = g.id and m.user_id = ${me} and m.joined) as in_group,
              (select max(t.at) from addon_outreach.touches t
                where t.profile_id = p.id and t.user_id = ${me} and t.kind = 'like'
                  and t.at >= ${ago(WARM_UP_WINDOW_DAYS)}::timestamptz) as liked_at,
              ch.verdict, ch.why as verdict_why, cpb.name as verdict_playbook
            from addon_outreach.group_people gp
            join addon_outreach.groups g on g.id = gp.group_id
            join addon_outreach.profiles p on p.id = gp.profile_id
            left join addon_outreach.checks ch on ch.profile_id = p.id and ch.user_id = ${me}
            left join addon_outreach.playbooks cpb on cpb.id = ch.playbook_id
            where gp.workspace_id = ${ws} and g.admins_read_at is not null and not gp.runs_group
              and ch.verdict is distinct from 'not'
              and ${
                onlyMine
                  ? sql`exists (select 1 from addon_outreach.my_groups m
                      where m.group_id = g.id and m.user_id = ${me} and m.joined)`
                  : sql`true`
              }
              and ${notOthers(ruled, me, 'g')}
            and p.person_id is null and ${pitchable(ruled, 'p')} and ${inPlay(ruled, me, 'p')} and ${reach}
              and p.friendship not in ('self', 'friends', 'request_sent', 'request_received')
              and ${requestable('p')} and not ${myOwnProfile(me)}
              and not exists (select 1 from addon_outreach.group_people x
                where x.profile_id = p.id and x.runs_group)
              and not exists (select 1 from addon_outreach.friends f
                where f.profile_id = p.id and f.user_id = ${me})
              and not exists (select 1 from addon_outreach.touches t
                where t.profile_id = p.id and t.kind = 'friend_request')
            order by p.id, gp.seen_at desc) seen
            order by seen.seen_at desc, seen.id
            limit ${CANDIDATES_MOST}`,
    );
    const fitted = found.flatMap((p) => {
      // A warm lead is on the list already, ahead of these.
      if (warmIds.has(p.id)) return [];
      // The AI's read of the group goes over its name (decision 48).
      const group = groupFitOf(playbooks, {
        name: p.group_name,
        detail: p.group_detail,
        members: p.group_members,
        privacy: p.group_privacy,
        joined: p.in_group,
        check_state: p.check_state,
        check_why: p.check_why,
        check_playbook_id: p.check_playbook_id,
        check_playbook: null,
      });
      if (group.verdict === 'skip') return [];
      const fit = bestFit(playbooks, {
        lines: [...p.lines, ...p.intro],
        mutualFriends: p.mutual_friends,
        groupName: p.group_name,
      });
      // A good check read their whole profile, over the lines under their name; a playbook's skip still wins.
      if (fit.level === 'skip') return [];
      return fit.level === 'unknown' && p.verdict !== 'good' ? [] : [{ p, fit }];
    });
    // Someone from a group whose people wrote back or booked demos comes ahead of others who fit as well (9a);
    // and the person's own groups, and those the AI says their people are in, before the rest (decision 48).
    const results = found.length
      ? resultsByGroup(await reachedPeople(ctx, { from: EVER, me, everyone: true }))
      : new Map<string, GroupResults>();
    const lift = (p: (typeof found)[number]) => {
      const r = results.get(p.group_id);
      return (
        (!r ? 0 : r.demos ? 2 : r.replies ? 1 : 0) +
        (p.in_group ? 1 : 0) +
        (p.check_state === 'good' ? 1 : 0) +
        (p.verdict === 'good' ? 2 : 0)
      );
    };
    // What the AI said of a good fit comes first (decision 116), and its playbook.
    const checkedWhy = (p: (typeof found)[number]) =>
      p.verdict === 'good' ? (p.verdict_why ?? []).slice(0, FOUND_WHY_MOST) : [];
    const playbookOf = (p: (typeof found)[number], fit: (typeof fitted)[number]['fit']) =>
      (p.verdict === 'good' ? p.verdict_playbook : null) ?? fit.playbookName;
    fitted.sort(
      (a, b) =>
        b.fit.score + lift(b.p) - (a.fit.score + lift(a.p)) || a.p.name.localeCompare(b.p.name),
    );
    const fromResults = (groupId: string) => {
      const r = results.get(groupId);
      return r?.demos
        ? ['Their group has brought demos']
        : r?.replies
          ? ['People from their group write back']
          : [];
    };
    const likedBy = (p: (typeof found)[number]) =>
      p.liked_at === null ? null : new Date(p.liked_at).getTime();
    const warmed = settings.warmUp
      ? fitted.filter(({ p }) => {
          const liked = likedBy(p);
          return (
            p.warm_up_missed_at !== null ||
            (liked !== null && liked <= now - WARM_UP_WAIT_HOURS * HOUR)
          );
        })
      : fitted;
    for (const { p, fit } of warmed.slice(0, requestsLeft))
      items.push(
        item({
          kind: 'friend_request',
          name: p.name,
          profileId: p.id,
          profileUrl: p.url,
          why: [
            ...checkedWhy(p),
            ...fit.reasons,
            ...fromResults(p.group_id),
            ...(settings.warmUp && likedBy(p) !== null ? ['You liked a post of theirs'] : []),
          ],
          playbookName: playbookOf(p, fit),
        }),
      );
    if (settings.warmUp) {
      // Enough warmed up for a day's requests: those waiting, and those liked lately, count.
      const waiting = fitted.filter(({ p }) => likedBy(p) !== null && p.warm_up_missed_at === null);
      const wanted = Math.max(
        0,
        limits.friend_request.most - waiting.length - warmLikes - searchLikes - followerLikes,
      );
      const cold = fitted.filter(({ p }) => likedBy(p) === null && p.warm_up_missed_at === null);
      for (const { p, fit } of cold.slice(0, Math.min(likesLeft, wanted)))
        items.push(
          item({
            kind: 'warm_up',
            name: p.name,
            profileId: p.id,
            profileUrl: p.url,
            why: [...checkedWhy(p), ...fit.reasons, 'Their friend request comes a day after'],
            playbookName: playbookOf(p, fit),
          }),
        );
    }
  }

  // First message (decision 65): new friends who accepted the person's request, without a message yet. On a follow
  // network (Instagram's) a follow-back is the accepting: someone they followed who's among their saved followers.
  // Then any other friend never talked to whom a check found fit, or might (decision 155): the person accepted their
  // request, connected on the network themselves, or has been friends a while. Never Reconnect's catch-up, which is for
  // a conversation had. Each waits the playbook's days after becoming friends, the good fits before the maybes.
  // While every playbook in use here starts with an introduction (decision 168, the owner's 3b), everyone who
  // connected with the person lately is greeted too, a check or not, unless a check found them not a fit.
  //
  // A few days of warm-up first (decision 183, the owner's 4b): while the person's warm-ups are on, a playbook here
  // warms up and their computer does visits, someone who accepted fast, or was a friend already, waits for Say hi till
  // their first like is `WARM_BEFORE_HI_DAYS` old, or a visit found nothing to like. Meanwhile a visit every few days at
  // random likes 1 or 2 of their newest posts, as for someone deciding on a request, with the day's likes left.
  const openersLeft = leftToday(limits, 'opener');
  if (openersLeft) {
    const intro = introsOnly(playbooks);
    const connected = intro ? connectedToMe(me) : sql`false`;
    const fresh = sql`((${acceptedMine(me)} or ${connected}) and f.since >= ${ago(TODAY_WINDOW_DAYS.opener)}::timestamptz)`;
    const warmFirst =
      settings.warmUp && takesStep(playbooks, 'engage') && keepWarmOn(await workingBuild(ctx, me));
    const firstLike = sql`(select min(t.at) from addon_outreach.touches t
        where t.profile_id = p.id and t.user_id = ${me} and t.kind = 'like')`;
    const warmedUp = warmFirst
      ? sql`(p.warm_up_missed_at is not null or coalesce(${firstLike} <= ${ago(WARM_BEFORE_HI_DAYS)}::timestamptz, false))`
      : sql`true`;
    const accepted = await rows<{
      id: string;
      name: string;
      url: string;
      since: Date | string;
      fresh: boolean;
      mine: boolean;
      theirs: boolean;
      followed: boolean;
      why: string[] | null;
      about: string | null;
      playbook_name: string | null;
    }>(
      ctx.tx,
      sql`select p.id, p.name, p.url, f.since, ${fresh} as fresh, ${acceptedMine(me)} as mine,
              (f.answer is not null or ch.request_answer is not null) as theirs,
              exists (select 1 from addon_outreach.engagements e
                where e.profile_id = p.id and e.user_id = ${me} and e.kind = 'follow') as followed,
              case when ch.verdict in ('good', 'maybe') then ch.why end as why,
              case when ch.verdict in ('good', 'maybe') then ch.about end as about,
              pb.name as playbook_name
            from addon_outreach.friends f
            join addon_outreach.profiles p on p.id = f.profile_id
            left join addon_outreach.checks ch on ch.profile_id = p.id and ch.user_id = ${me}
            left join addon_outreach.playbooks pb on pb.id = ch.playbook_id
            where f.workspace_id = ${ws} and f.since <= ${ago(pace.messageAfterDays)}::timestamptz
              and ${sayHiReady(ruled, me, ago(TODAY_WINDOW_DAYS.opener), reach, intro)}
              and ${warmedUp}
            order by ${fresh} desc, (ch.verdict = 'good') desc nulls last, f.since desc, p.id
            limit ${openersLeft}`,
    );
    // Those still warming up before it: a visit when it's due, the last one a random 1 to 3 days back (`visitsDue`'s
    // gap), with what's left of the day's likes.
    const likesTaken = items.reduce(
      (n, i) => n + (i.kind === 'warm_up' ? (i.keepWarm?.likes ?? 1) : 0),
      0,
    );
    const hiLikes = warmFirst ? Math.max(0, likeRoom - likesTaken) : 0;
    const span = VISIT_GAP_DAYS.most - VISIT_GAP_DAYS.least + 1;
    const warming =
      hiLikes >= VISIT_LIKES.least
        ? await rows<{
            id: string;
            name: string;
            url: string;
            first_like: Date | string | null;
            playbook_name: string | null;
          }>(
            ctx.tx,
            sql`select p.id, p.name, p.url, ${firstLike} as first_like, pb.name as playbook_name
                from addon_outreach.friends f
                join addon_outreach.profiles p on p.id = f.profile_id
                left join addon_outreach.checks ch on ch.profile_id = p.id and ch.user_id = ${me}
                left join addon_outreach.playbooks pb on pb.id = ch.playbook_id
                cross join lateral (select (select max(t.at) from addon_outreach.touches t
                    where t.profile_id = p.id and t.user_id = ${me} and t.kind = 'like') as visited) lv
                where f.workspace_id = ${ws}
                  and ${sayHiReady(ruled, me, ago(TODAY_WINDOW_DAYS.opener), reach, intro)}
                  and not ${warmedUp}
                  and (lv.visited is null
                    or lv.visited < ${todayStart.toISOString()}::timestamptz - make_interval(days =>
                      ${VISIT_GAP_DAYS.least - 1}::int
                        + mod(abs(hashtext(p.id::text || ':' || (lv.visited at time zone 'UTC')::date::text)::bigint),
                          ${span}::bigint)::int))
                order by ${fresh} desc, (ch.verdict = 'good') desc nulls last, f.since desc, p.id
                limit ${Math.floor(hiLikes / VISIT_LIKES.least)}`,
          )
        : [];
    let hiLeft = hiLikes;
    for (const w of warming) {
      const likes = Math.min(visitLikes(w.id, todayStart.toISOString().slice(0, 10)), hiLeft);
      if (likes < VISIT_LIKES.least) break;
      hiLeft -= likes;
      const hiFrom = new Date(
        (w.first_like === null ? now : new Date(w.first_like).getTime()) +
          WARM_BEFORE_HI_DAYS * DAY,
      );
      items.push(
        item({
          kind: 'warm_up',
          name: w.name,
          profileId: w.id,
          profileUrl: w.url,
          why: warmBeforeHiWhy(hiFrom),
          playbookName: w.playbook_name,
          keepWarm: { likes, until: hiFrom.toISOString(), hi: true },
        }),
      );
    }
    for (const p of accepted) {
      const when = dayWords(p.since, now);
      const how = p.mine
        ? follows
          ? SAY_HI_WHY.followedBack(when)
          : SAY_HI_WHY.accepted(when)
        : p.theirs
          ? SAY_HI_WHY.theirs(when)
          : p.followed
            ? SAY_HI_WHY.followed(when)
            : SAY_HI_WHY.known;
      items.push(
        item({
          kind: 'opener',
          name: p.name,
          profileId: p.id,
          profileUrl: p.url,
          // One who accepted the person's request lately says only that, as ever; anyone else, why the check found them.
          why: p.fresh ? [how] : [how, ...(p.why ?? [])],
          summary: p.about,
          playbookName: p.playbook_name,
          demoLink: demoFor(p.id),
        }),
      );
    }
  }

  // On a follow network (Instagram's), nobody who hasn't followed the person back gets a first message, however long
  // ago they were followed (decision 159): a message to them lands in their Requests, never their inbox, and their
  // follow-back is what starts it (above). Who doesn't follow back in the business's wait is unfollowed (./tidy.ts).

  // Send the link, follow-ups and check-ins share the follow-ups' limit, in that order (the main
  // offer plan's "The conversation", ../conversation.ts).
  let followLeft = leftToday(limits, 'follow_up');
  const nowAt = new Date(now).toISOString();
  // The latest chat with someone, for where it's going: the person's own.
  const latestChat = (p: string) => sql`left join lateral (
        select c.id, c.thread_key, c.summary, c.next_step, c.pitch, c.pitch_why, c.last_at, c.last_from_me
        from addon_outreach.file_chats c where c.profile_id = ${sql.raw(p)}.id and c.user_id = ${me}
        order by c.last_at desc limit 1
      ) c on true`;
  const notBooked = (p: string) => sql`not exists (select 1 from addon_outreach.demos d
        where d.profile_id = ${sql.raw(p)}.id and d.user_id = ${me} and d.undone_at is null)`;

  // After a demo booked through the person's link (decision 106): a short reminder the day before, on the business's
  // calendar, unless the person wrote to them since that day began there (however long the clocks make it); and after
  // a no-show lately, another time, until they book again or write, or the person writes to them or skips it. Anyone
  // owed a reply gets the reply instead.
  // First of the follow-ups' limit: they're due on the day.
  if (followLeft > 0) {
    const zone = await zoneOf(ctx);
    const demoed = await rows<{
      id: string;
      name: string;
      url: string;
      chat_id: string | null;
      thread_key: string | null;
      summary: string | null;
      next_step: string | null;
      starts_at: Date | string;
      missed: boolean;
    }>(
      ctx.tx,
      sql`select distinct on (p.id) p.id, p.name, p.url, c.id as chat_id, c.thread_key, c.summary, c.next_step,
              a.starts_at, (a.status = 'no_show' or aa.status = 'no_show') as missed
            from addon_outreach.demos d
            join addon_outreach.profiles p on p.id = d.profile_id
            join app.appointments a on a.id = d.appointment_id and a.bin_item_id is null
            join app.appointment_attendees aa on aa.appointment_id = a.id and aa.person_id = d.person_id
            ${latestChat('p')}
            where d.workspace_id = ${ws} and d.user_id = ${me} and d.how = 'link' and d.undone_at is null
            and ${pitchable(ruled, 'p')} and ${inPlayAnyOwner(ruled, me, 'p')} and ${reach}
              and ((a.status = 'scheduled' and aa.status = 'booked'
                  and (a.starts_at at time zone ${zone})::date
                    = (${nowAt}::timestamptz at time zone ${zone})::date + 1
                  and not exists (select 1 from addon_outreach.touches t
                    where t.profile_id = p.id and t.user_id = ${me} and t.kind = 'message'
                      and t.at >= ((a.starts_at at time zone ${zone})::date - 1)::timestamp at time zone ${zone}))
                or ((a.status = 'no_show' or aa.status = 'no_show')
                  and a.starts_at between ${ago(TODAY_WINDOW_DAYS.rebook)}::timestamptz and ${nowAt}::timestamptz
                  and not exists (select 1 from addon_outreach.touches t
                    where t.profile_id = p.id and t.user_id = ${me} and t.kind = 'message' and t.at > a.starts_at)
                  and not exists (select 1 from addon_outreach.sends s
                    where s.profile_id = p.id and s.user_id = ${me} and s.kind = 'rebook' and s.state = 'skipped'
                      and s.done_at > a.starts_at)
                  and not exists (select 1 from addon_outreach.demos d2
                    where d2.profile_id = p.id and d2.undone_at is null and d2.at > d.at)))
              and (c.id is null or c.last_from_me or c.last_at <= d.at)
              and not exists (select 1 from addon_outreach.replies r
                where r.profile_id = p.id and r.user_id = ${me} and r.seen_at > d.at
                  and not exists (select 1 from addon_outreach.touches t
                    where t.profile_id = p.id and t.user_id = ${me} and t.kind = 'message' and t.at > r.seen_at))
            order by p.id, a.starts_at desc`,
    );
    for (const p of demoed.slice(0, followLeft)) {
      const when = demoWhen(p.starts_at, intlTimeZone(zone));
      items.push(
        item({
          kind: p.missed ? 'rebook' : 'demo_reminder',
          name: p.name,
          profileId: p.id,
          profileUrl: p.url,
          chatId: p.chat_id,
          threadKey: p.thread_key,
          why: [p.missed ? `Missed their demo, ${when}` : `Their demo is tomorrow, ${when}`],
          summary: p.summary,
          nextStep: p.next_step,
          demoLink: p.missed ? demoFor(p.id) : null,
        }),
      );
    }
    followLeft -= Math.min(demoed.length, followLeft);
  }

  // After a networking call (decision 187, ../calls.ts): a thank-you, for a few days after it ended, unless the person
  // wrote to them since it began, or skipped it. Anyone owed a reply gets the reply instead. It always waits for the
  // person's OK (the owner's 5a), on the follow-ups' limit after the demos'.
  if (followLeft > 0) {
    const zone = await zoneOf(ctx);
    const listedNow = new Set(items.map((i) => i.profileId).filter(Boolean));
    const called = await rows<{
      id: string;
      name: string;
      url: string;
      chat_id: string | null;
      thread_key: string | null;
      summary: string | null;
      next_step: string | null;
      starts_at: Date | string;
    }>(
      ctx.tx,
      sql`select distinct on (p.id) p.id, p.name, p.url, c.id as chat_id, c.thread_key, c.summary, c.next_step,
              a.starts_at
            from addon_outreach.calls k
            join addon_outreach.profiles p on p.id = k.profile_id
            join app.appointments a on a.id = k.appointment_id and a.bin_item_id is null
            ${latestChat('p')}
            where k.workspace_id = ${ws} and k.user_id = ${me}
              and p.platform = ${input.platform} and ${contactable(ruled, 'p')} and not ${isClient(ruled, 'p')}
              and a.status in ('scheduled', 'completed')
              and a.ends_at <= ${nowAt}::timestamptz
              and a.ends_at >= ${ago(CALL_THANKS_DAYS)}::timestamptz
              and not exists (select 1 from app.appointment_attendees aa
                where aa.appointment_id = a.id and aa.person_id = k.person_id
                  and aa.status in ('cancelled', 'no_show'))
              and not exists (select 1 from addon_outreach.touches t
                where t.profile_id = p.id and t.user_id = ${me} and t.kind = 'message' and t.at >= a.starts_at)
              and not exists (select 1 from addon_outreach.sends s
                where s.profile_id = p.id and s.user_id = ${me} and s.kind = 'thank_you'
                  and s.state = 'skipped' and s.done_at >= a.starts_at)
              and (c.id is null or c.last_from_me or c.last_at <= a.starts_at)
              and not exists (select 1 from addon_outreach.replies r
                where r.profile_id = p.id and r.user_id = ${me} and r.seen_at > a.starts_at
                  and not exists (select 1 from addon_outreach.touches t
                    where t.profile_id = p.id and t.user_id = ${me} and t.kind = 'message' and t.at > r.seen_at))
            order by p.id, a.starts_at desc`,
    );
    const thanks = called.filter((p) => !listedNow.has(p.id)).slice(0, followLeft);
    for (const p of thanks)
      items.push(
        item({
          kind: 'thank_you',
          name: p.name,
          profileId: p.id,
          profileUrl: p.url,
          chatId: p.chat_id,
          threadKey: p.thread_key,
          why: [CALL_WORDS.thanksWhy(demoWhen(p.starts_at, intlTimeZone(zone)))],
          summary: p.summary,
          nextStep: p.next_step,
        }),
      );
    followLeft -= thanks.length;
  }

  // A birthday today, or a new job lately (decision 108, ../occasions.ts): what the person's computer read on
  // Facebook's Birthdays page or LinkedIn's Catch up, for someone they've chatted with or the AI found a fit for a
  // playbook. Not for a client, Don't pitch, Never contact or Not a fit, nor once the person wrote to them since it
  // was seen, or skipped its note. No link: it waits for the person's OK. Birthdays first, on the follow-ups' limit.
  if (followLeft > 0) {
    const zone = await zoneOf(ctx);
    const today = sql`(${nowAt}::timestamptz at time zone ${zone})::date`;
    const listedNow = new Set(items.map((i) => i.profileId).filter(Boolean));
    const noted = await rows<{
      id: string;
      name: string;
      url: string;
      chat_id: string | null;
      thread_key: string | null;
      summary: string | null;
      next_step: string | null;
      kind: OccasionKind;
      detail: string | null;
    }>(
      ctx.tx,
      sql`select distinct on (p.id) p.id, p.name, p.url, c.id as chat_id, c.thread_key, c.summary, c.next_step,
              o.kind, o.detail
            from (
              select o.profile_id, o.kind, min(o.seen_at) as since,
                (array_agg(o.detail order by o.seen_at desc) filter (where o.detail is not null))[1] as detail
              from addon_outreach.occasions o
              where o.workspace_id = ${ws} and o.user_id = ${me}
                and ((o.kind = 'birthday' and o.on_day = ${today})
                  or (o.kind = 'new_job' and o.on_day > ${today} - ${NEW_JOB_DAYS}::int))
              group by o.profile_id, o.kind
            ) o
            join addon_outreach.profiles p on p.id = o.profile_id
            ${latestChat('p')}
          where p.friendship <> 'self' and ${notNever(ruled, 'p')} and ${inPlay(ruled, me, 'p')} and ${reach}
              and (c.id is not null or exists (select 1 from addon_outreach.checks ch
                where ch.profile_id = p.id and ch.user_id = ${me} and ch.verdict = 'good'))
              and not exists (select 1 from addon_outreach.touches t
                where t.profile_id = p.id and t.user_id = ${me} and t.kind = 'message'
                  and t.at >= o.since - interval '12 hours')
              and not exists (select 1 from addon_outreach.sends s
                where s.profile_id = p.id and s.user_id = ${me} and s.kind = o.kind and s.state = 'skipped'
                  and s.done_at >= o.since - interval '12 hours')
            order by p.id, (o.kind = 'birthday') desc, o.since desc`,
    );
    const due = noted
      .filter((p) => !listedNow.has(p.id))
      .sort((a, b) => Number(b.kind === 'birthday') - Number(a.kind === 'birthday'))
      .slice(0, followLeft);
    for (const p of due)
      items.push(
        item({
          kind: p.kind,
          name: p.name,
          profileId: p.id,
          profileUrl: p.url,
          chatId: p.chat_id,
          threadKey: p.thread_key,
          why: [
            p.kind === 'birthday' ? OCCASION_WORDS.birthdayWhy : OCCASION_WORDS.newJobWhy(p.detail),
          ],
          summary: p.summary,
          nextStep: p.next_step,
        }),
      );
    followLeft -= due.length;
  }

  // Send the link (decisions 47, 66 and 153): someone who said yes to the first message, or to a video sent before the
  // library (decision 154, 3a: a yes no longer gets a video first); or, in a chat that started another way, whose chat
  // the AI read as ready for the offer, or the person marked ready. Until the link goes, they're booked or not a fit,
  // or the person writes to them again.
  if (followLeft > 0) {
    // Few can be ready, so the statement starts from them and not from every profile, whose latest chat it otherwise
    // looked up one by one (speed audit, Nov 2026): a chat read as ready, a mark, or a yes. The rules below, on the
    // latest chat among them, then say who is.
    const maybeReady = sql`(
        select c.profile_id from addon_outreach.file_chats c
          where c.workspace_id = ${ws} and c.user_id = ${me} and c.pitch = 'ready' and c.profile_id is not null
        union
        select s.profile_id from addon_outreach.stages s
          where s.workspace_id = ${ws} and s.user_id = ${me} and s.mark = 'ready'
        union
        select f.profile_id from addon_outreach.follow_ups f
          where f.workspace_id = ${ws} and f.user_id = ${me} and f.answer = 'yes' and f.stopped_at is null
            and f.step in ('first', 'video'))`;
    const ready = await rows<{
      id: string;
      name: string;
      url: string;
      chat_id: string | null;
      thread_key: string | null;
      summary: string | null;
      next_step: string | null;
      pitch_why: string | null;
      marked: boolean;
      step: ConversationStep | null;
      said_yes: boolean;
    }>(
      ctx.tx,
      sql`select p.id, p.name, p.url, c.id as chat_id, c.thread_key, c.summary, c.next_step, c.pitch_why,
              coalesce(s.mark = 'ready', false) as marked, f.step,
              coalesce(f.answer = 'yes' and f.stopped_at is null, false) as said_yes
            from addon_outreach.profiles p
            left join addon_outreach.stages s on s.profile_id = p.id and s.user_id = ${me}
            left join addon_outreach.follow_ups f on f.profile_id = p.id and f.user_id = ${me}
            ${latestChat('p')}
            where p.workspace_id = ${ws} and p.id in ${maybeReady}
            and p.friendship <> 'self' and ${pitchable(ruled, 'p')}
            and not ${isClient(ruled, 'p')} and ${notLater(me, 'p')} and ${reach}
              and (c.pitch = 'ready' or s.mark = 'ready'
                or (f.answer = 'yes' and f.stopped_at is null
                  and f.step in ('first', 'video')))
              and (s.id is null or (s.pitched_at is null and s.mark is distinct from 'lost'))
              and ${notBooked('p')}
              and not exists (select 1 from addon_outreach.touches t
                where t.profile_id = p.id and t.user_id = ${me} and t.kind = 'message'
                  and t.at > greatest(c.last_at, s.marked_at, f.answered_at))
            order by greatest(c.last_at, s.marked_at, f.answered_at) desc nulls last, p.id
            limit ${followLeft}`,
    );
    followLeft -= ready.length;
    for (const p of ready)
      items.push(
        item({
          kind: 'pitch',
          name: p.name,
          profileId: p.id,
          profileUrl: p.url,
          chatId: p.chat_id,
          threadKey: p.thread_key,
          why: [
            p.said_yes
              ? p.step === 'video'
                ? 'Said yes after your video'
                : 'Said yes to your first message'
              : p.marked
                ? 'You marked them ready'
                : (p.pitch_why ?? 'Ready for your offer'),
          ],
          summary: p.summary,
          nextStep: p.next_step,
          demoLink: demoFor(p.id),
        }),
      );
  }

  // Follow-ups and check-ins (decision 67): whoever went quiet after a step, when the next one is due, until they
  // answer, say no or are marked not a fit. A reply seen or a newer message of theirs waits for the person instead;
  // a message the person wrote to them themselves lately puts it off a day. On a follow network nothing more goes in
  // a chat they haven't answered or accepted: a message to their Requests waits there, one only.
  const answeredOrAccepted = follows
    ? sql`(f.answer is not null
          or exists (select 1 from addon_outreach.friends fr
            where fr.profile_id = p.id and fr.user_id = ${me} and fr.state = 'friends')
          or exists (select 1 from addon_outreach.replies r
            where r.profile_id = p.id and r.user_id = ${me}))`
    : sql`true`;
  if (followLeft > 0) {
    const quiet = await rows<{
      id: string;
      name: string;
      url: string;
      chat_id: string | null;
      thread_key: string | null;
      summary: string | null;
      next_step: string | null;
      next: FollowUpNext;
      step: ConversationStep;
      sent: number;
      last_at: Date | string;
      answer: Answer | null;
    }>(
      ctx.tx,
      sql`select p.id, p.name, p.url, c.id as chat_id, c.thread_key, c.summary, c.next_step, f.next, f.step,
              f.sent, f.last_at, f.answer
            from addon_outreach.follow_ups f join addon_outreach.profiles p on p.id = f.profile_id
            ${latestChat('p')}
            where f.workspace_id = ${ws} and f.user_id = ${me} and f.stopped_at is null
              and f.due_at <= ${nowAt}::timestamptz
            and ${pitchable(ruled, 'p')} and ${inPlay(ruled, me, 'p')} and ${reach} and ${notBooked('p')}
              and not exists (select 1 from addon_outreach.replies r
                where r.profile_id = f.profile_id and r.user_id = ${me} and r.seen_at > f.last_at)
              and (c.id is null or c.last_from_me or c.last_at <= f.last_at)
              and ${answeredOrAccepted}
              and not exists (select 1 from addon_outreach.touches t
                where t.profile_id = p.id and t.user_id = ${me} and t.kind = 'message'
                  and t.at > greatest(f.last_at, ${ago(MANUAL_QUIET_HOURS / 24)}::timestamptz))
            order by f.due_at, p.id
            limit ${followLeft}`,
    );
    followLeft -= quiet.length;
    // Which follow-up of how many, and since when a check-in's been quiet, on the business's calendar.
    const { followUps: of } = await conversationPace(ctx);
    const zone = quiet.length ? await zoneOf(ctx) : 'UTC';
    const day = (at: Date | string) =>
      new Date(at).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        timeZone: intlTimeZone(zone),
      });
    for (const f of quiet)
      items.push(
        item({
          kind: f.next,
          name: f.name,
          profileId: f.id,
          profileUrl: f.url,
          chatId: f.chat_id,
          threadKey: f.thread_key,
          why:
            f.next === 'check_in'
              ? [
                  f.answer === 'later' ? 'Said not now' : `No answer since ${day(f.last_at)}`,
                  'once a month',
                ]
              : f.step === 'intro'
                ? // The one nudge after an introduction (decision 173), never one of the follow-ups.
                  [`${CONVERSATION_STEPS[f.step]}, no answer yet`, 'one nudge']
                : [
                    `${CONVERSATION_STEPS[f.step]}, no answer yet`,
                    `${Math.min(f.sent + 1, of)} of ${of}`,
                  ],
          summary: f.summary,
          nextStep: f.next_step,
          demoLink: demoFor(f.id),
        }),
      );
  }
  const conversing = new Set(items.map((i) => i.profileId).filter(Boolean));

  // Follow-ups and replies in chats that started another way (Reconnect, the download file, someone who wrote
  // first): likely prospects whose chat's last message was the person's, a few quiet days ago, until their first
  // follow-up starts a conversation; and those who wrote last, lately, likely prospects or anyone who wrote after a
  // message, request or comment of the person's (decision 150, `REPLY_STARTS`). A client (decision 91) gets the
  // reply alone. Nobody the chat's read says turned the offer down gets a follow-up, and a chat read as come to a
  // close gets no reply (decision 134).
  const chats = await rows<{
    id: string;
    name: string;
    profile_id: string | null;
    url: string | null;
    thread_key: string | null;
    last_at: Date | string;
    last_from_me: boolean;
    summary: string | null;
    next_step: string | null;
  }>(
    ctx.tx,
    sql`select c.id, c.name, c.profile_id, p.url, c.thread_key, c.last_at, c.last_from_me, c.summary,
            c.next_step
          from addon_outreach.file_chats c left join addon_outreach.profiles p on p.id = c.profile_id
          where c.workspace_id = ${ws} and c.user_id = ${me} and c.read_state = 'read'
            and (c.prospect or (not c.last_from_me and exists (select 1 from addon_outreach.touches t
              where t.profile_id = c.profile_id and t.user_id = ${me}
                and t.kind in (${sql.join(
                  REPLY_STARTS.map((kind) => sql`${kind}`),
                  sql`, `,
                )})
                and t.at < c.last_at + interval '1 minute')))
            and c.platform = ${input.platform}
            and (p.id is null or (${pitchable(ruled, 'p')} and ${openToMe(me, 'p')}
              and (not c.last_from_me or (${reach} and not ${isClient(ruled, 'p')}))))
            and ((c.last_from_me and c.last_at between ${ago(TODAY_WINDOW_DAYS.follow_up)}::timestamptz
                  and ${ago(pace.firstGap)}::timestamptz
                  and c.pitch is distinct from 'not_interested'
                  and not exists (select 1 from addon_outreach.follow_ups f
                    where f.profile_id = c.profile_id and f.user_id = ${me}))
              or (not c.last_from_me and c.last_at >= ${ago(TODAY_WINDOW_DAYS.reply)}::timestamptz
                  and not ${closedChat('c')}))
            and not exists (select 1 from addon_outreach.touches t
              where t.profile_id = c.profile_id and t.user_id = ${me} and t.kind = 'message'
                and t.at > c.last_at)
          order by c.last_at desc limit ${TODAY_MOST * 2}`,
  );
  let replies = TODAY_MOST;
  for (const c of chats) {
    // Someone on the list already for the next step: that answers where the chat left off.
    if (c.profile_id && conversing.has(c.profile_id)) continue;
    const kind = c.last_from_me ? 'follow_up' : 'reply';
    if (kind === 'follow_up' ? followLeft-- <= 0 : replies-- <= 0) continue;
    items.push(
      item({
        kind,
        name: c.name,
        profileId: c.profile_id,
        profileUrl: c.url,
        chatId: c.id,
        threadKey: c.thread_key,
        why: [
          kind === 'reply'
            ? `They wrote ${dayWords(c.last_at, now)}`
            : `You wrote last, ${dayWords(c.last_at, now)}`,
        ],
        summary: c.summary,
        nextStep: c.next_step,
        demoLink: demoFor(c.profile_id),
      }),
    );
  }

  // Replies the extension saw (decision 22), for anyone not listed from their chat already, until the person
  // writes back: as the extension notes a message it sent, or as their chat, read since, shows the person's last or
  // reads as come to a close (decision 134). One seen by its name alone (Instagram's list) goes with their chat a read
  // kept, so the extension brings it in before the AI answers it, and finds the person's message last when it is.
  const listed = new Set(items.map((i) => i.profileId).filter(Boolean));
  const seen = await rows<{
    profile_id: string;
    name: string;
    url: string;
    thread_key: string | null;
    seen_at: Date | string;
  }>(
    ctx.tx,
    sql`select distinct on (r.profile_id) r.profile_id, p.name, p.url,
            coalesce(r.thread_key, (select c.thread_key from addon_outreach.file_chats c
              where c.workspace_id = ${ws} and c.user_id = ${me} and c.profile_id = r.profile_id
                and c.thread_key is not null
              order by c.last_at desc limit 1)) as thread_key,
            r.seen_at
          from addon_outreach.replies r join addon_outreach.profiles p on p.id = r.profile_id
          where r.workspace_id = ${ws} and r.user_id = ${me} and p.platform = ${input.platform}
            and r.seen_at >= ${ago(TODAY_WINDOW_DAYS.reply)}::timestamptz and ${pitchable(ruled, 'p')}
            and not exists (select 1 from addon_outreach.touches t
              where t.profile_id = r.profile_id and t.user_id = ${me} and t.kind = 'message'
                and t.at > r.seen_at)
            and not exists (select 1 from addon_outreach.file_chats c
              where c.profile_id = r.profile_id and c.user_id = ${me} and c.collected_at > r.seen_at
                and (c.last_from_me or (c.read_state = 'read' and ${closedChat('c')})))
          order by r.profile_id, r.seen_at desc`,
  );
  seen.sort((a, b) => new Date(b.seen_at).getTime() - new Date(a.seen_at).getTime());
  for (const r of seen) {
    if (listed.has(r.profile_id) || replies-- <= 0) continue;
    items.push(
      item({
        kind: 'reply',
        name: r.name,
        profileId: r.profile_id,
        profileUrl: r.url,
        threadKey: r.thread_key,
        why: [`Wrote back ${dayWords(r.seen_at, now)}`],
        demoLink: demoFor(r.profile_id),
      }),
    );
  }

  // Reconnect (decision 46): people the person has had a conversation with whom the AI found a good fit, once neither
  // side has written for a month, as Social Outreach's first message to them (decision 155, `reconnectReady`), and not
  // on the list already. They share the first messages' limit with Say hi, and anyone never talked to gets that.
  // Someone found by topic is one only once they're a friend or have chatted (decision 92, `knownCheck`). Those who
  // might fit come after the good fits, so they fill a day that's short (decision 126, answer 5a).
  const reconnectLeft = Math.max(
    0,
    leftToday(limits, 'reconnect') - items.filter((i) => i.kind === 'opener').length,
  );
  if (reconnectLeft) {
    const fits = await rows<{
      id: string;
      name: string;
      url: string;
      why: string[];
      about: string | null;
      next_step: string | null;
      playbook_name: string | null;
      chat_id: string | null;
      thread_key: string | null;
    }>(
      ctx.tx,
      sql`select p.id, p.name, p.url, ch.why, ch.about, ch.next_step, pb.name as playbook_name,
              c.id as chat_id, c.thread_key
            from addon_outreach.checks ch
            join addon_outreach.profiles p on p.id = ch.profile_id
            left join addon_outreach.playbooks pb on pb.id = ch.playbook_id
            left join lateral (
              select c.id, c.thread_key, c.last_at from addon_outreach.file_chats c
              where c.profile_id = p.id and c.user_id = ${me} order by c.last_at desc limit 1
            ) c on true
            where ch.workspace_id = ${ws} and ${reconnectReady(ruled, me, ago(RECONNECT_QUIET_DAYS), lets)}
            order by (ch.verdict = 'good') desc, ch.checked_at desc, p.id
            limit ${reconnectLeft + items.length}`,
    );
    const listedNow = new Set(items.map((i) => i.profileId).filter(Boolean));
    for (const p of fits.filter((f) => !listedNow.has(f.id)).slice(0, reconnectLeft))
      items.push(
        item({
          kind: 'reconnect',
          name: p.name,
          profileId: p.id,
          profileUrl: p.url,
          chatId: p.chat_id,
          threadKey: p.thread_key,
          why: p.why,
          summary: p.about,
          nextStep: p.next_step,
          playbookName: p.playbook_name,
          demoLink: demoFor(p.id),
        }),
      );
  }

  // Comments: posts in the groups the AI checked as good, from the last week: those asking for what the business
  // offers first (decision 49), then the newest. Where the network caps its answers to those (Alignable's forum, 2 a
  // day), only as many asking posts as are left of that today. Where its comments wait at first (Instagram's and
  // Alignable's), a build that finds people by topic drafts each to wait in `sends`, its post's, one open a writer
  // (decision 92; below).
  const commentsLeft = Math.max(0, leftToday(limits, 'comment') - answers.length);
  const answersCap = NETWORKS[input.platform].forumAnswersPerDay;
  let askingLeft = commentsLeft;
  if (commentsLeft && answersCap !== null) {
    const [answered] = await rows<{ n: number }>(
      ctx.tx,
      sql`select count(*)::int as n from addon_outreach.touches t
            join addon_outreach.profiles p on p.id = t.profile_id
            where t.workspace_id = ${ws} and t.user_id = ${me} and t.kind = 'comment'
              and p.platform = ${input.platform} and t.at >= ${todayFrom}::timestamptz
              and exists (select 1 from addon_outreach.posts po
                where po.user_id = ${me} and po.url = t.post_url and po.strong)`,
    );
    askingLeft = Math.min(commentsLeft, Math.max(0, answersCap - (answered?.n ?? 0)));
  }
  // The answers to someone who replied to the person's comment (decision 163): they go whatever the steps.
  const replyPosts = new Set<string>();
  if (commentsLeft) {
    const good = await rows<{
      id: string;
      url: string;
      posted: string | null;
      body: string;
      check_why: string | null;
      reply: boolean;
      profile_id: string;
      name: string;
      profile_url: string;
      group_name: string | null;
      playbook_name: string | null;
      strong: boolean;
      unsure_place: boolean;
    }>(
      ctx.tx,
      sql`select * from (select po.id, po.url, po.posted, po.body, po.check_why, po.strong, po.seen_at,
              po.found = 'reply' as reply,
              (po.found <> 'reply' and not ${reach}) as unsure_place,
              p.id as profile_id, p.name, p.url as profile_url, g.name as group_name, pb.name as playbook_name,
              row_number() over (partition by po.strong order by po.seen_at desc) as nth
            from addon_outreach.posts po
            join addon_outreach.profiles p on p.id = po.profile_id
            left join addon_outreach.groups g on g.id = po.group_id
            left join addon_outreach.playbooks pb on pb.id = po.playbook_id
            where po.workspace_id = ${ws} and po.user_id = ${me} and po.check_state = 'good'
              and po.skipped_at is null and po.seen_at >= ${ago(POST_FRESH_DAYS)}::timestamptz
              ${
                // One an older check called good waits for the check that knows the owner’s field (decision 143).
                sql`and (po.checked_at is null or po.checked_at >= ${FIELD_CHECK_SINCE}::timestamptz)`
              }
              and p.friendship <> 'self' and not ${myOwnProfile(me)}
            and ${pitchable(ruled, 'p')} and ${inPlay(ruled, me, 'p')} and ${notOthers(ruled, me, 'g')}
              -- A reply to the person's comment (decision 163) is an answer to them: Autopilot's list never holds it.
              -- One asking for what the business offers goes where the country setting can't place them (decision 198).
              and (po.found = 'reply' or ${reach} or (po.strong and ${unsurePlace}))
              and not exists (select 1 from addon_outreach.group_people x
                where x.profile_id = p.id and x.runs_group)
              and not exists (select 1 from addon_outreach.touches t
                where t.user_id = ${me} and t.kind = 'comment' and t.post_url = po.url)) good
            where not good.strong or good.nth <= ${askingLeft}
            order by good.reply desc, good.strong desc, good.seen_at desc
            limit ${commentsLeft + UNSURE_PLACE_SPARE}`,
    );
    // Where they live unknown: only a post in English (the owner's "make sure they are speaking english").
    const commentable = good
      .filter((po) => !po.unsure_place || looksEnglish(po.body))
      .slice(0, commentsLeft);
    for (const po of commentable) {
      if (po.reply) replyPosts.add(po.id);
      items.push(
        item({
          kind: 'comment',
          name: po.name,
          profileId: po.profile_id,
          profileUrl: po.profile_url,
          postId: po.id,
          postUrl: po.url,
          posted: po.posted,
          ...shownPost(po.body),
          asking: po.strong,
          why: [
            ...(po.check_why ? [po.check_why] : []),
            // A post off a group, from Facebook's or LinkedIn's post search (decision 141), is on the network itself.
            ...(po.group_name ? [`In ${po.group_name}`] : [`On ${NETWORKS[input.platform].name}`]),
          ],
          playbookName: po.playbook_name,
        }),
      );
    }
  }

  // The day's reply in one of the person's groups (decision 114): a question there their computer kept for it, in the
  // last few days, not answered, set aside or checked good for a comment (the comment pick has those), from someone
  // still to write to, in a group no teammate works. Within the comments left of today.
  const repliesLeft = Math.max(
    0,
    leftToday(limits, 'comment') - items.filter((i) => i.kind === 'comment').length,
  );
  if (groupReplies && repliesLeft) {
    const asked = await rows<{
      id: string;
      url: string;
      posted: string | null;
      body: string;
      profile_id: string;
      name: string;
      profile_url: string;
      group_name: string | null;
    }>(
      ctx.tx,
      sql`select po.id, po.url, po.posted, po.body, p.id as profile_id, p.name, p.url as profile_url,
              g.name as group_name
            from addon_outreach.posts po
            join addon_outreach.profiles p on p.id = po.profile_id
            left join addon_outreach.groups g on g.id = po.group_id
            where po.workspace_id = ${ws} and po.user_id = ${me} and po.reply_at is not null
              and po.reply_at >= ${ago(REPLY_KEPT_DAYS)}::timestamptz
              and po.skipped_at is null and po.check_state <> 'good'
              and p.friendship <> 'self' and not ${myOwnProfile(me)}
            and ${contactable(ruled, 'p')} and ${notOthers(ruled, me, 'p')} and ${notOthers(ruled, me, 'g')} and ${reach}
              and not exists (select 1 from addon_outreach.touches t
                where t.user_id = ${me} and t.kind = 'comment' and t.post_url = po.url)
            order by po.reply_at desc limit ${repliesLeft}`,
    );
    for (const po of asked)
      items.push(
        item({
          kind: 'group_reply',
          name: po.name,
          profileId: po.profile_id,
          profileUrl: po.profile_url,
          postId: po.id,
          postUrl: po.url,
          posted: po.posted,
          ...shownPost(po.body),
          why: [GROUP_REPLY_WORDS.asked(po.group_name)],
        }),
      );
  }

  // A business to recommend (the Instagram and Alignable plan's question 8), on a network with recommendations, one a
  // day and by hand only: a partner of theirs, or a customer they've done work for (a paid invoice or a job done),
  // never recommended by them before and never on Never contact. A different one each day, so one they'd rather not
  // waits. Vouching isn't pitching, so Don't pitch doesn't hold it back.
  if (NETWORKS[input.platform].recommends) {
    const [recommended] = await rows<{ n: number }>(
      ctx.tx,
      sql`select count(*)::int as n from addon_outreach.touches t
            join addon_outreach.profiles p on p.id = t.profile_id
            where t.workspace_id = ${ws} and t.user_id = ${me} and t.kind = 'recommend'
              and p.platform = ${input.platform} and t.at >= ${todayFrom}::timestamptz`,
    );
    const left = Math.max(0, RECOMMEND_PER_DAY - (recommended?.n ?? 0));
    const partnerOf = sql`exists (select 1 from addon_outreach.partners pa
        where pa.profile_id = p.id and pa.user_id = ${me} and pa.partner_at is not null)`;
    const vouched = left
      ? await rows<{ id: string; name: string; url: string; partner: boolean }>(
          ctx.tx,
          sql`select p.id, p.name, p.url, ${partnerOf} as partner
                from addon_outreach.profiles p
                where p.workspace_id = ${ws} and ${notNever(ruled, 'p')} and ${lets}
                  and (${partnerOf} or (p.person_id is not null and (
                    exists (select 1 from app.invoices i
                      where i.person_id = p.person_id and i.status = 'paid')
                    or exists (select 1 from app.jobs j
                      where j.person_id = p.person_id and j.status = 'done'))))
                  and not exists (select 1 from addon_outreach.touches t
                    where t.profile_id = p.id and t.user_id = ${me} and t.kind = 'recommend')
                order by md5(p.id::text || ${todayFrom}) limit ${left}`,
        )
      : [];
    for (const p of vouched)
      items.push(
        item({
          kind: 'recommend',
          name: p.name,
          profileId: p.id,
          profileUrl: p.url,
          why: [p.partner ? RECOMMEND_WORDS.partner : RECOMMEND_WORDS.customer],
          nextStep: RECOMMEND_WORDS.next,
        }),
      );
  }

  // Steps the person tried again from Steps it needs you for (decision 145), and those that go again on their own the
  // day after they didn't go (decision 200), once their time comes: first of their kind, within today's limits, with
  // the rest of a limit's kinds after them as far as it goes. A request or a like before one waits while new requests
  // are held; one to someone on Don't pitch, or a comment on a post gone, isn't offered.
  const retried = await rows<{
    id: string;
    step: (typeof LIST_RETRY_STEPS)[number];
    name: string;
    why: string;
    retry_at: Date | string;
    profile_id: string;
    profile_url: string;
    post_id: string | null;
    post_url: string | null;
    posted: string | null;
    body: string | null;
  }>(
    ctx.tx,
    sql`select n.id, n.step, n.name, n.why, n.retry_at, p.id as profile_id, p.url as profile_url,
            po.id as post_id, po.url as post_url, po.posted, po.body
          from addon_outreach.needs n
          join addon_outreach.profiles p on p.workspace_id = n.workspace_id and p.id = n.profile_id
          left join addon_outreach.posts po on po.workspace_id = n.workspace_id and po.id = n.post_id
          where n.workspace_id = ${ws} and n.user_id = ${me} and n.state = 'open' and n.send_id is null
            and n.retry_at >= ${retrySince(now)}::timestamptz
            and n.retry_at <= ${new Date(now).toISOString()}::timestamptz and p.platform = ${input.platform}
            and n.step in (${sql.join(
              LIST_RETRY_STEPS.filter(
                (step) => !requestsOff || (step !== 'friend_request' && step !== 'warm_up'),
              ).map((step) => sql`${step}`),
              sql`, `,
            )})
            and (n.step <> 'comment' or po.id is not null)
            and (n.step = 'confirm' or ${pitchable(ruled, 'p')})
          order by n.retry_at, n.seen_at, n.id
          limit ${TODAY_MOST}`,
  );
  items.splice(
    0,
    items.length,
    ...withRetried(
      items,
      retried.map((n) =>
        item({
          kind: n.step,
          name: n.name,
          profileId: n.profile_id,
          profileUrl: n.profile_url,
          ...(n.step === 'comment' && n.post_id
            ? {
                postId: n.post_id,
                postUrl: n.post_url,
                posted: n.posted,
                ...shownPost(n.body ?? ''),
              }
            : {}),
          why: [RETRIED_WHY, needWhyWords(n.why)],
          retry: { needId: n.id, at: new Date(n.retry_at).toISOString() },
        }),
      ),
      limits,
    ),
  );

  // A message's chat, where it's going, to see beside it.
  const isMessage = (i: TodayItem) => (MESSAGE_KINDS as readonly string[]).includes(i.kind);
  const profileIds = [...new Set(items.map((i) => i.profileId).filter((id) => id !== null))];
  // The list is worked out. What's read about it from here needs nothing from each other, so it's asked together: the
  // questions leave for the database at once, where each used to wait for the answer before it (speed audit, Nov 2026).
  const [
    readAdmins,
    drafted,
    known,
    recent,
    local,
    okd,
    inHands,
    stock,
    facts,
    callWeeks,
    events,
    zone,
  ] = await Promise.all([
    rows<{ id: string; name: string | null; url: string }>(
      ctx.tx,
      sql`select g.id, g.name, g.url from addon_outreach.groups g
            where g.workspace_id = ${ws} and g.platform = ${input.platform} and g.admins_read_at is null
              and exists (select 1 from addon_outreach.group_people gp
                where gp.group_id = g.id and not gp.runs_group)
            order by g.seen_at desc nulls last limit 10`,
    ),
    // The messages the extension drafted (../sends.ts): each with its item, and anyone skipped today off the list. A
    // comment drafted is its post's, and a writer with one open isn't offered a second till it's sent or skipped.
    sendsToday(ctx, me, todayFrom, new Date(now)),
    // Who's in Contacts already, and who the person marked as having booked a demo: the web's menu on each. What the
    // AI read in an answer of theirs not answered yet, for a reply's why, and whether they look more like a partner.
    profileIds.length
      ? rows<{
          id: string;
          person_id: string | null;
          platform_id: string | null;
          marked: boolean;
          answer: Answer | null;
          partner_hint: string | null;
          town: string | null;
        }>(
          ctx.tx,
          sql`select p.id, p.person_id, p.platform_id, p.town, exists (select 1 from addon_outreach.demos d
                  where d.profile_id = p.id and d.user_id = ${me} and d.how = 'marked' and d.undone_at is null) as marked,
                  (select f.answer from addon_outreach.follow_ups f
                    where f.profile_id = p.id and f.user_id = ${me} and f.answered_at >= f.last_at) as answer,
                  -- The check's word that they look more like a partner (decision 130), till they're on the person's
                  -- Partners list or said not to be one.
                  (select ch.partner_hint from addon_outreach.checks ch
                    where ch.profile_id = p.id and ch.user_id = ${me} and ch.partner_hint is not null
                      and not exists (select 1 from addon_outreach.partners pa
                        where pa.profile_id = p.id and pa.user_id = ${me}
                          and (pa.stage is not null or pa.fit = 'not'))) as partner_hint
                from addon_outreach.profiles p
                where p.workspace_id = ${ws} and p.id = any (${`{${profileIds.join(',')}}`}::uuid[])`,
        )
      : [],
    recentOf(ctx, me, items.filter(isMessage)),
    // Within a kind, while the person focuses on local groups (decision 177), people who work near them go first.
    localOf(ctx, me),
    // Under Autopilot, whatever's left for someone not OK'd yet waits for the day's list (decision 151): a step tried
    // again, a demo's reminder, a note for their day. Someone with nobody kept for them can't be on it, so waits too.
    gate ? okdAmong(ctx, me, items) : null,
    // Someone in a person's hands gets no message from the AI (decision 182): likes, comments and the rest still go.
    heldAmong(
      ctx,
      items.filter(isMessage).flatMap((i) => (i.profileId ? [i.profileId] : [])),
    ),
    // The day's goal (decision 126): the good fits ready, and what the day's checks and requests say of why it's short.
    goalStock(ctx, me, input.platform, now),
    goalFacts(ctx, me, input.platform, todayStart, now),
    // The person's 1-on-1s this week and last (decision 187, the owner's 6a), the same on every network's list.
    oneOnOnesOf(ctx.tx, ws, me, new Date(now)),
    // The events near them coming up (decision 188, the owner's 7a), on the networks whose events are read.
    input.platform === 'facebook' || input.platform === 'alignable'
      ? todayEvents(ctx, me, input.platform, now)
      : [],
    zoneOf(ctx),
  ]);
  const commentOpenElsewhere = (i: TodayItem) => {
    const on = i.kind === 'comment' ? drafted.commentOn(i.profileId) : undefined;
    return on !== undefined && on !== i.postId;
  };
  const sentOf = (i: TodayItem) =>
    drafted.open(i.profileId, i.kind, underAPost(i.kind) ? i.postId : null);
  const knownOf = new Map(known.map((k) => [k.id, k]));
  // A post asking for what the business offers tops the list (decision 49): answered fast, before anything else.
  // The rest go in the kinds' order (../today.ts `TODAY_KINDS`), each kind as it was worked out.
  const order = new Map(TODAY_KIND_KEYS.map((k, i) => [k, i] as const));
  const near = new Set(
    local.localFocus && local.town
      ? known
          .filter((k) => (milesBetweenTowns(local.town, k.town) ?? Infinity) <= local.radiusMiles)
          .map((k) => k.id)
      : [],
  );
  const isNear = (i: TodayItem) => Number(i.profileId !== null && near.has(i.profileId));
  const byKind = (a: TodayItem, b: TodayItem) =>
    order.get(a.kind)! - order.get(b.kind)! || isNear(b) - isNear(a);
  const passes = (i: Pick<TodayItem, 'kind' | 'profileId'>) =>
    okd === null || !waitsForPeopleOk(i.kind) || (i.profileId !== null && okd.has(i.profileId));
  // A step no playbook in use here ticks isn't done (decision 164): its kinds stay off the list. An answer to
  // someone who replied to the person's comment is a reply, so it goes whatever the steps.
  const onStep = (i: TodayItem) => {
    const step = stepOfItem(i);
    if (step === null || (i.postId !== null && replyPosts.has(i.postId))) return true;
    // A first message goes only from a playbook with a way ticked to start a chat (decision 183): a new one starts with
    // none, and starts no chat till one is.
    if (i.kind === 'opener' && playbooks.length)
      return playbooks.some((p) => p.details.steps.includes('message') && hasWays(p.details));
    return takesStep(playbooks, step);
  };
  const notHeld = (i: TodayItem) =>
    !(isMessage(i) && i.profileId !== null && inHands.has(i.profileId));
  const listedItems = [
    ...items.filter((i) => i.asking),
    ...items.filter((i) => !i.asking).sort(byKind),
  ]
    .filter(
      (i) =>
        passes(i) &&
        onStep(i) &&
        notHeld(i) &&
        !drafted.off(i.profileId, i.kind, underAPost(i.kind) ? i.postId : null) &&
        !commentOpenElsewhere(i),
    )
    .map((i) => {
      const send = sentOf(i);
      const k = i.profileId ? knownOf.get(i.profileId) : undefined;
      const answer = i.kind === 'reply' ? k?.answer : null;
      const why = answer ? [ANSWERS[answer], ...i.why] : i.why;
      return {
        ...i,
        // Each line in the network's own words: "Asked to be your connection" on LinkedIn.
        why: why.map((w) => inNetworkWords(w, input.platform)),
        personId: k?.person_id ?? null,
        // Their number on Facebook, once a step learned it: the extension knows their chats by it.
        ...(k?.platform_id ? { platformId: k.platform_id } : {}),
        demoBooked: k?.marked ?? false,
        ...(k?.partner_hint ? { partnerHint: k.partner_hint } : {}),
        recent: isMessage(i) ? (recent.get(chatKey(i)) ?? []) : [],
        ...(send ? { send } : {}),
      };
    });
  // The day's goal (decision 126): first messages sent and on the list against the limit, the good fits ready, and
  // why it's short. Those waiting for an OK count as found (answer 8a).
  const firsts = listedItems.filter((i) => TODAY_LIMIT[i.kind] === 'first_message');
  const short = Math.max(0, limits.first_message.most - limits.first_message.done - firsts.length);
  const requestsListed = listedItems.filter(
    (i) => i.kind === 'friend_request' || i.kind === 'warm_up',
  ).length;
  const requestsRoom = requestsOff ? 0 : leftToday(limits, 'friend_request');
  // More checks and searches today (answer 6a): ready, and under two days of good fits ready.
  const more =
    ready &&
    (fewAhead(stock.messages, limits.first_message.most) ||
      (!requestsOff && fewAhead(stock.requests, limits.friend_request.most)));
  // Partners' steps (decision 81), after the customers': within what those left of each daily limit. Asked with the
  // day's reads, which need nothing of them.
  const [partnersFound, reads] = await Promise.all([
    partnerToday(ctx, me, {
      platform: input.platform,
      now,
      todayFrom,
      left: partnerRoom(limits, listedItems),
    }),
    perDayFor(ctx, me, now, input.platform, more),
  ]);
  const partnerItems = partnersFound.filter((i) => !drafted.off(i.profileId, i.kind));
  const [partnersHeld, partnersOkd] = await Promise.all([
    heldAmong(
      ctx,
      partnerItems.filter(isMessage).flatMap((i) => (i.profileId ? [i.profileId] : [])),
    ),
    gate ? okdAmong(ctx, me, partnerItems) : null,
  ]);
  const partnersPass = partnerItems.filter(
    (i) =>
      !(isMessage(i) && i.profileId !== null && partnersHeld.has(i.profileId)) &&
      (partnersOkd === null ||
        !waitsForPeopleOk(i.kind) ||
        (i.profileId !== null && partnersOkd.has(i.profileId))),
  );
  const partnerRecent = await recentOf(ctx, me, partnersPass.filter(isMessage));
  const partnersListed = partnersPass.map((i) => {
    const send = drafted.open(i.profileId, i.kind);
    return {
      ...i,
      why: i.why.map((w) => inNetworkWords(w, input.platform)),
      recent: isMessage(i) ? (partnerRecent.get(chatKey(i)) ?? []) : [],
      ...(send ? { send } : {}),
    };
  });
  const why = goalWhy({
    short,
    ready,
    facts,
    checksRoom: reads.checks.room,
    requestsHeld: requestsOff,
    requests: { listed: requestsListed, left: requestsRoom },
  });
  const goal = {
    most: limits.first_message.most,
    done: limits.first_message.done,
    listed: firsts.length,
    waitingOk: firsts.filter((i) => i.send?.state === 'waiting').length,
    short,
    ahead: stock.messages,
    requests: { listed: requestsListed, left: requestsRoom },
    more,
    why,
    tries: goalTries(
      why,
      input.platform,
      WORKING_PLATFORMS.some((p) => !everything.networks[p].on),
      !onlyMine,
    ),
    facts,
  };
  const list = {
    limits,
    items: ready ? listedItems : listedItems.filter((i) => i.kind === 'reply'),
    partners: ready ? partnersListed : partnersListed.filter((i) => i.kind === 'partner_reply'),
    readAdmins: readAdmins.map((g) => ({ groupId: g.id, name: g.name, url: g.url })),
    hasPlaybook: playbooks.length > 0,
    warning,
    auto: ready ? autoKinds(settings, input.platform) : [],
    messages: [
      ...messageKinds(settings),
      // A comment on a good post goes through `sends` too where it waits at first, for a build that drafts it.
      ...(commentSends && messageKinds(settings).length ? (['comment'] as const) : []),
      // And the day's reply in a group on Facebook, for a build that posts it (decision 114).
      ...(groupReplies && messageKinds(settings).length ? (['group_reply'] as const) : []),
    ].filter((k) => ready || k === 'reply' || k === 'partner_reply'),
    sending: settings.sending,
    wheels,
    ready,
    week,
    fresh: settings.fullSpeed ? { ...fresh, on: false } : fresh,
    fullSpeed: settings.fullSpeed,
    newMessagesWait: newMessagesWait(everything.hours, zone, now),
    requestsHeld,
    profileOwn,
    goal,
    oneOnOnes: oneOnOnesShown(callWeeks)
      ? { week: callWeeks.week, lastWeek: callWeeks.lastWeek }
      : null,
    events,
    retryAt: drafted.retryAt(input.platform),
  };
  return { list, most };
}

/** A post as Today shows it: cut short at `TODAY_POST_MOST`, with the whole of it for More (decision 141). */
/** Which of these people the person OK'd on Autopilot's list (decision 151). */
async function okdAmong(
  ctx: Ctx,
  me: string,
  among: readonly { readonly profileId: string | null }[],
): Promise<ReadonlySet<string>> {
  const ids = [...new Set(among.map((i) => i.profileId).filter((id) => id !== null))];
  if (!ids.length) return new Set();
  const okd = await rows<{ profile_id: string }>(
    ctx.tx,
    sql`select profile_id from addon_outreach.autopilot_people
        where workspace_id = ${ctx.scope.workspaceId!} and user_id = ${me} and state = 'ok'
          and profile_id = any (${`{${ids.join(',')}}`}::uuid[])`,
  );
  return new Set(okd.map((o) => o.profile_id));
}

const shownPost = (body: string) => postParts(body, TODAY_POST_MOST);

/** Someone found by topic whose AI check was good (decision 92), as Today weighs them. */
type FoundGood = {
  readonly id: string;
  readonly name: string;
  readonly url: string;
  readonly how: FindHow;
  readonly words: string | null;
  readonly place: string | null;
  readonly group_name: string | null;
  readonly check_why: string[];
  readonly playbook_name: string | null;
  /** The post a poster wrote, which their like goes on, or a commenter's comment is on: null for anyone else. */
  readonly post_id: string | null;
  readonly post_url: string | null;
  readonly posted: string | null;
  readonly body: string | null;
  readonly liked_at: Date | string | null;
  readonly warm_up_missed_at: Date | string | null;
};

/**
 * The person's finds on a network whose check of them was good (decision 92): the check of someone found (`via =
 * 'found'`), found in the last two weeks, still someone to reach (as the old picks leave out: a friend, anyone asked
 * either way or sent a request by anyone, in Contacts, a client, left alone, running a group) and let through by the
 * country setting. A group's member only once its leaders were read first, or a week after the person joined it
 * (`LEADERS_WAIT_DAYS`). Writers first, then commenters, likers, members and search results; a post asking for what
 * the business offers first, then the latest checked.
 */
async function foundGood(
  ctx: Ctx,
  me: string,
  platform: Platform,
  lets: SQL,
  now: number,
  /** Only the groups the person is in (decision 148): a member found in any other group isn't theirs to reach. */
  onlyMine = false,
): Promise<FoundGood[]> {
  const ago = (days: number) => new Date(now - days * DAY).toISOString();
  const ruled = await ruledOut(ctx);
  return rows<FoundGood>(
    ctx.tx,
    sql`select p.id, p.name, p.url, f.how, f.words, f.place, g.name as group_name, ch.why as check_why,
          pb.name as playbook_name, po.id as post_id, po.url as post_url, po.posted, po.body,
          p.warm_up_missed_at,
          (select max(t.at) from addon_outreach.touches t
            where t.profile_id = p.id and t.user_id = ${me} and t.kind = 'like'
              and t.at >= ${ago(WARM_UP_WINDOW_DAYS)}::timestamptz) as liked_at
        from addon_outreach.finds f
        join addon_outreach.profiles p on p.id = f.profile_id
        join addon_outreach.checks ch on ch.profile_id = p.id and ch.user_id = ${me}
          and ch.via = 'found' and ch.verdict in ('good', 'maybe')
        left join addon_outreach.playbooks pb on pb.id = ch.playbook_id
        left join addon_outreach.groups g on g.id = f.group_id
        -- The post they wrote: their like goes on it. Someone who commented on it gets their comment liked there
        -- (decision 116), and someone who liked it one of their own posts.
        left join addon_outreach.posts po on po.id = f.post_id and f.how in ('posted', 'commented')
        where f.workspace_id = ${ctx.scope.workspaceId!} and f.user_id = ${me} and f.platform = ${platform}
          and f.found_at >= ${ago(FIND_FRESH_DAYS)}::timestamptz
          and ${stillToReach(ruled, me)} and ${lets}
          and not exists (select 1 from addon_outreach.friends fr
            where fr.profile_id = p.id and fr.user_id = ${me})
          and not exists (select 1 from addon_outreach.touches t
            where t.profile_id = p.id and t.kind = 'friend_request')
          and ${
            onlyMine
              ? sql`(f.how <> 'member' or exists (select 1 from addon_outreach.my_groups m
                  where m.group_id = g.id and m.user_id = ${me} and m.joined))`
              : sql`true`
          }
          and (f.how <> 'member' or g.admins_read_at is not null
            or exists (select 1 from addon_outreach.my_groups m
              left join addon_outreach.joins j on j.group_id = m.group_id and j.user_id = m.user_id
              where m.group_id = g.id and m.user_id = ${me} and m.joined
                and greatest(m.created_at, coalesce(j.asked_at, m.created_at))
                  <= ${ago(LEADERS_WAIT_DAYS)}::timestamptz))
        order by (ch.verdict = 'good') desc, array_position(${`{${FIND_HOW_KEYS.join(',')}}`}::text[], f.how),
          coalesce(po.strong, false) desc, ch.checked_at desc nulls last, p.id
        limit ${CANDIDATES_MOST}`,
  );
}

/** The AI's lines shown under someone found. */
const FOUND_WHY_MOST = 3;

/**
 * Why someone found by topic is on the list: how they were found ("Commented on a post under #austinroofing"), then
 * what the AI saw on their own page, up to 3 lines.
 */
const foundWhy = (p: FoundGood, platform: Platform): string[] => [
  findFact({ platform, how: p.how, words: p.words, place: p.place, group: p.group_name }),
  ...p.check_why.slice(0, FOUND_WHY_MOST),
];

/** "today", "yesterday", "4 days ago". */
function dayWords(at: Date | string, now: number): string {
  const days = Math.floor((now - new Date(at).getTime()) / DAY);
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
}

export const todayQueries = [today] as const;
