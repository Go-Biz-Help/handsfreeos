/**
 * Messages the extension sends on its own (../sends.ts, docs/outreach.md decisions 26 and 27), comments on good posts
 * where a network's comments wait at first (decision 92), and on Facebook the day's reply to a question in one of the
 * person's groups (decision 114): each drafted one waits for the person's OK or goes as it is, and the extension says
 * when it went. Each person's are their own.
 */
import {
  and,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  notInArray,
  or,
  sql,
} from 'drizzle-orm';
import { rows } from '@hfos/db/client';
import { HfosError } from '../../../errors';
import { requireHuman, userIdOf } from '../../../kernel/actor';
import type { CommandContext } from '../../../kernel/types';
import { changeMoment } from '../../../kernel/moment';
import { FRESH_MINUTES } from '../../../mobile';
import { defineAddonCommand, defineAddonQuery } from '../../server';
import { outreachAddon } from '../manifest';
import { GROUP_REPLIES_SINCE, groupRepliesOn } from '../active';
import { AUTOPILOT_WORDS, waitsForPeopleOk } from '../autopilot';
import {
  MESSAGE_KINDS,
  POST_SEND_KINDS,
  underAPost,
  type PostSendKind,
  type SendKind,
} from '../automation';
import { chatUrlOn } from '../network-words';
import { FOLLOW_PLATFORMS, NETWORKS, PLATFORMS, type Platform } from '../networks';
import { type DraftOpener, kindStartsAChat } from '../openers';
import {
  changed,
  COMMENT_NEEDS_YOU,
  commentHoldOn,
  goesAsItIs,
  handedOver,
  postParts,
  SEND_POST_MOST,
  REBOOK_NEEDS_YOU,
  replyNeedsYou,
  RULES_VERSION,
  SEND_REWRITTEN,
  SendApproveInput,
  SendApproveOutput,
  SendDoneInput,
  SendDoneOutput,
  SendQueueInput,
  SendQueueOutput,
  SendRetryInput,
  SendRetryOutput,
  SENDS_MOST,
  SendSkipInput,
  SendSkipOutput,
  SendsInput,
  SendsOutput,
  type ApproveOnly,
  type RecentMessage,
  type Send,
} from '../sends';
import { PARTNER_WORDS } from '../partners';
import { KNOWS_WORDS } from '../knows';
import { isClientSkipped, type ClientCause } from '../person-menu';
import { commentSendsOn, LINKEDIN_COMMENTS_WAIT_SINCE } from '../profile-parts';
import { OUTREACH_WORDS } from '../words';
import { heldForOthers } from '../owners';
import { fileChats, needs, openerUses, playbooks, posts, profiles, sends } from '../tables';
import {
  letGoLine,
  NEED_AUTO_RETRY_DAYS,
  NEED_AUTO_RETRY_HOURS,
  RETRY_GAP_MINUTES,
  wentNowhere,
} from '../waiting-words';
import { CALL_WORDS } from '../calls';
import { OCCASION_WORDS } from '../occasions';
import { isOccasionKind, isPartnerKind } from '../today';
import { automationOf, countWheels } from './automation';
import { heldAmong, heldOffKind, heldRefusal, heldSql } from './in-hands';
import { noteSent, offerVersionFor } from './conversation';
import { approveTimes, attachTimes } from './meeting-times';
import {
  chatKey,
  clientCauseOf,
  contactable,
  inWorkspace,
  isClient,
  outreachWrote,
  recentOf,
  talkedWith,
  type ChatRef,
  type Ctx,
  LOOKED_UP,
} from './common';
import { tally } from './tallies';
import { workingBuild } from './live';
import { writeLine } from './day';
import { openNeed } from './needs';
import { someoneElses } from './owners';
import { notePartnerSent } from './partners';
import { notePitched } from './stages';

type Row = typeof sends.$inferSelect;

const gone = () =>
  HfosError.notFound(
    'That message isn’t waiting any more: it was sent, skipped, or the person was removed. Refresh your list for today.',
  );

/** The person's sends, with who each is to and a comment's post, the oldest first. */
export async function listed(ctx: Ctx, where: ReturnType<typeof and>): Promise<Send[]> {
  const found = await ctx.tx
    .select({
      s: sends,
      name: profiles.name,
      url: profiles.url,
      postUrl: posts.url,
      postBody: posts.body,
    })
    .from(sends)
    .innerJoin(profiles, eq(profiles.id, sends.profileId))
    .leftJoin(posts, eq(posts.id, sends.postId))
    .where(where)
    .orderBy(sends.createdAt)
    .limit(SENDS_MOST);
  // Each one's chat, where it's going (the person's own: sends are only ever listed for whose they are).
  const recent = new Map<string, RecentMessage[]>();
  for (const userId of new Set(found.map(({ s }) => s.userId)))
    for (const [key, messages] of await recentOf(
      ctx,
      userId,
      found.filter(({ s }) => s.userId === userId).map(({ s }) => refOf(s)),
    ))
      recent.set(`${userId}/${key}`, messages);
  return found.map(({ s, name, url, postUrl, postBody }) => ({
    sendId: s.id,
    kind: s.kind,
    profileId: s.profileId,
    name,
    profileUrl: url,
    chatId: s.chatId,
    threadKey: s.threadKey,
    text: s.text,
    state: s.state,
    why: s.why,
    opener: s.opener,
    handedOver: s.handedOver,
    needsYou: s.needsYou,
    createdAt: s.createdAt.toISOString(),
    // A comment, or a reply in a group, has no chat: its post shows above it instead.
    recent: underAPost(s.kind) ? [] : (recent.get(`${s.userId}/${chatKey(refOf(s))}`) ?? []),
    postId: s.postId,
    postUrl: s.postId ? postUrl : null,
    // Its first words, and the whole post for More when they're cut short (decision 141).
    ...(s.postId && postBody !== null
      ? postParts(postBody, SEND_POST_MOST)
      : { post: null, postWhole: null }),
  }));
}

const refOf = (s: { chatId: string | null; profileId: string }): ChatRef => ({
  chatId: s.chatId,
  profileId: s.profileId,
});

export const mine = (ctx: Ctx, me: string) =>
  and(eq(sends.workspaceId, ctx.scope.workspaceId!), eq(sends.userId, me));

/**
 * Drafted under the AI's rules as they are (../sends.ts `RULES_VERSION`, decision 157): one waiting or OK'd under older
 * rules is never sent, OK'd or listed, till it's written again.
 */
export const draftedNow = gte(sends.rulesVersion, RULES_VERSION);

/**
 * A send that may go: a comment or a reply in a group, or a message to someone nobody has in their hands (decision
 * 182). One to someone held is skipped as they're taken; this keeps one from before (their customer taken in Contacts)
 * off every list and OK.
 */
export const notHeldNow = sql`(${sends.kind} not in (${sql.join(
  MESSAGE_KINDS.map((k) => sql`${k}`),
  sql`, `,
)}) or not exists (select 1 from addon_outreach.profiles hp where hp.id = ${sends.profileId} and ${heldSql('hp')}))`;

/**
 * Needs you's two parts of the messages waiting (decision 196): the comments on posts and answers in groups
 * (`underAPost`), or the messages. Null for both.
 */
export const sortOf = (only: ApproveOnly | null) =>
  only === 'comments'
    ? inArray(sends.kind, [...POST_SEND_KINDS])
    : only === 'messages'
      ? notInArray(sends.kind, [...POST_SEND_KINDS])
      : undefined;

/**
 * Whether a comment of the person's on a network waits for their OK under the comments-only hold (../sends.ts
 * `commentHoldOn`, decision 92's 13), from their own sends there: when the first comment was drafted, and how many
 * they OK'd themselves (one that went on its own was OK'd as it was queued). On Facebook, whose comments on good posts
 * are steps of their own, the hold is the replies' in groups (decision 114), from those alone. Never on a network
 * whose comments don't go through `sends`.
 */
export async function commentHoldOf(ctx: Ctx, me: string, platform: Platform): Promise<boolean> {
  if (NETWORKS[platform].commentsWait !== 'hold' && platform !== 'facebook') return false;
  const [kept] = await rows<{ first_at: Date | string | null; okd: number }>(
    ctx.tx,
    sql`select min(s.created_at) as first_at,
          (count(*) filter (where s.approved_at > s.created_at))::int as okd
        from addon_outreach.sends s
        join addon_outreach.profiles p on p.id = s.profile_id
        where s.workspace_id = ${ctx.scope.workspaceId!} and s.user_id = ${me}
          and s.kind in ('comment', 'group_reply') and p.platform = ${platform}`,
  );
  return commentHoldOn({
    firstAt: kept?.first_at ? new Date(kept.first_at).getTime() : null,
    okd: kept?.okd ?? 0,
    now: Date.now(),
  });
}

/**
 * The post a comment or a reply in a group goes under, as `outreach.send.queue` takes it. A comment's (decision 92): a
 * good post of the person's, by that profile, on a network whose comments go through `sends`. A reply's in a group
 * (decision 114): a question of theirs on Facebook the person's computer kept for the day's reply, while that computer
 * posts replies. Neither commented on nor skipped. Refused otherwise, saying which.
 */
async function postOf(
  ctx: Ctx,
  me: string,
  profile: { readonly id: string; readonly name: string; readonly platform: Platform },
  postId: string,
  kind: PostSendKind,
): Promise<{ readonly id: string; readonly strong: boolean; readonly answer: boolean }> {
  const reply = kind === 'group_reply';
  if (reply && profile.platform !== 'facebook')
    throw HfosError.rule(
      'outreach_group_reply_post',
      422,
      `Replies in your groups are only on Facebook, and ${profile.name} is on ${PLATFORMS[profile.platform]}. Refresh your list for today.`,
    );
  if (reply && !groupRepliesOn(await workingBuild(ctx, me)))
    throw HfosError.rule(
      'outreach_group_reply_build',
      422,
      `Replies in your groups wait for your OK from extension ${GROUP_REPLIES_SINCE}, and the computer working for you has an older one or none. Update the extension on it, then try again.`,
    );
  const kit = NETWORKS[profile.platform];
  if (!reply && kit.commentsWait !== 'hold')
    throw HfosError.rule(
      'outreach_comment_network',
      422,
      `Comments on ${PLATFORMS[profile.platform]} aren’t kept to wait for your OK: the extension posts them as a step on Today, or you do. Update the extension if this keeps happening.`,
    );
  // LinkedIn's wait only from the build that posts them (decision 102): an older one would send it as a message.
  if (
    !reply &&
    profile.platform === 'linkedin' &&
    !commentSendsOn('linkedin', await workingBuild(ctx, me))
  )
    throw HfosError.rule(
      'outreach_comment_network',
      422,
      `Comments on LinkedIn wait for your OK from extension ${LINKEDIN_COMMENTS_WAIT_SINCE}, and the computer working for you has an older one or none. Update the extension on it, then try again.`,
    );
  const [post] = await rows<{
    id: string;
    profile_id: string;
    check_state: string;
    kept: boolean;
    skipped: boolean;
    commented: boolean;
    strong: boolean;
    answer: boolean;
  }>(
    ctx.tx,
    sql`select po.id, po.profile_id, po.check_state, po.reply_at is not null as kept,
          po.skipped_at is not null as skipped, po.strong, po.found = 'reply' as answer,
          exists (select 1 from addon_outreach.touches t
            where t.user_id = ${me} and t.kind = 'comment' and t.post_url = po.url) as commented
        from addon_outreach.posts po
        where po.workspace_id = ${ctx.scope.workspaceId!} and po.id = ${postId} and po.user_id = ${me}`,
  );
  if (!post || post.profile_id !== profile.id || (reply ? !post.kept : post.check_state !== 'good'))
    throw reply
      ? HfosError.rule(
          'outreach_group_reply_post',
          422,
          `That post isn’t a question of ${profile.name}’s that HandsFreeOS kept for you to answer. Refresh your list for today.`,
        )
      : HfosError.rule(
          'outreach_comment_post',
          422,
          `That post isn’t a good post of ${profile.name}’s that HandsFreeOS kept for you to comment on. Refresh your list for today.`,
        );
  if (post.skipped || post.commented)
    throw HfosError.rule(
      'outreach_comment_done',
      409,
      post.commented
        ? `You commented on ${profile.name}’s post already, so no other ${reply ? 'reply' : 'comment'} goes there. Refresh your list for today.`
        : `You skipped ${profile.name}’s post, so no ${reply ? 'reply' : 'comment'} goes there. Refresh your list for today.`,
    );
  // A reply in a group is help, never an answer to someone asking for what the business offers. An answer to a reply
  // under the person's comment on Threads or X (decision 163) is `answer`.
  return { id: post.id, strong: !reply && post.strong, answer: !reply && post.answer };
}

/**
 * A comment closed without going (skipped, or not posted): its post is set aside, so Today never drafts it again
 * (decision 92's 16).
 */
async function setPostAside(ctx: CommandContext, row: Row, at: Date): Promise<void> {
  if (!underAPost(row.kind) || !row.postId) return;
  await ctx.tx
    .update(posts)
    .set({ skippedAt: at })
    .where(and(eq(posts.id, row.postId), isNull(posts.skippedAt)));
}

/**
 * Catch-ups drafted for someone Reconnect no longer takes (decision 155, answer 3a): someone the person never had a
 * conversation with, or whom Social Outreach wrote to before. The person's own still waiting for an OK goes, and one
 * OK'd is skipped, so the Say hi first message comes instead when they're never talked to. Run as each draft is queued,
 * so those drafted before the change go within the day, whatever drafted them.
 */
async function dropStaleCatchUps(ctx: CommandContext, me: string, at: Date): Promise<void> {
  const stale = sql`s.workspace_id = ${ctx.scope.workspaceId!} and s.user_id = ${me} and s.kind = 'reconnect'
    and exists (select 1 from addon_outreach.profiles p
      where p.id = s.profile_id and (not ${talkedWith(me)} or ${outreachWrote}))`;
  await rows(
    ctx.tx,
    sql`delete from addon_outreach.sends s where ${stale} and s.state = 'waiting'`,
  );
  await rows(
    ctx.tx,
    sql`update addon_outreach.sends s set state = 'skipped', done_at = ${at.toISOString()}::timestamptz,
            updated_at = ${at.toISOString()}::timestamptz
          where ${stale} and s.state = 'approved'`,
  );
}

/**
 * On a follow network (Instagram's), someone who doesn't follow the person back, and never wrote to them (a reply seen,
 * or a message of theirs in a chat kept), is never written to (decision 159): a message lands in their Requests, never their inbox, and their follow-back is the
 * trigger. `p` is the profile.
 */
const notFollowingBack = (me: string) => sql`(p.platform::text in (${sql.join(
  FOLLOW_PLATFORMS.map((f) => sql`${f}`),
  sql`, `,
)}) and not exists (select 1 from addon_outreach.friends f
    where f.profile_id = p.id and f.user_id = ${me} and f.state = 'friends')
  and not exists (select 1 from addon_outreach.replies r where r.profile_id = p.id and r.user_id = ${me})
  and not ${talkedWith(me)})`;

/**
 * Messages to someone who doesn't follow the person back (decision 159), drafted before it, chiefly Instagram's one
 * message to their Requests: the person's own still waiting for an OK go, and one OK'd is skipped. Run as each draft
 * is queued, as `dropStaleCatchUps` is. A comment under their post isn't one.
 */
async function dropNotFollowing(ctx: CommandContext, me: string, at: Date): Promise<void> {
  const unfollowed = sql`s.workspace_id = ${ctx.scope.workspaceId!} and s.user_id = ${me} and s.post_id is null
    and exists (select 1 from addon_outreach.profiles p where p.id = s.profile_id and ${notFollowingBack(me)})`;
  await rows(
    ctx.tx,
    sql`delete from addon_outreach.sends s where ${unfollowed} and s.state = 'waiting'`,
  );
  await rows(
    ctx.tx,
    sql`update addon_outreach.sends s set state = 'skipped', done_at = ${at.toISOString()}::timestamptz,
            updated_at = ${at.toISOString()}::timestamptz
          where ${unfollowed} and s.state = 'approved'`,
  );
}

/**
 * First messages drafted under other ways than their playbook ticks now (decisions 168 and 183, the owner's 5a then):
 * the ways it had ticked when it was drafted (the draft's opener's `ways`), or for one drafted before them its own way
 * alone, differ from the ways it ticks now (its `ways`, or for one saved before them the way `opens` says). The
 * person's own still waiting for an OK go, and one OK'd is skipped, so Today lists them again and the next draft picks
 * from the ways the playbook has now. Run as each draft is queued, as `dropStaleCatchUps` is.
 */
async function dropOtherOpening(ctx: CommandContext, me: string, at: Date): Promise<void> {
  // The way a first message's opener kind went: the business's own messages and old AI styles were the pitch.
  const wayOfKind = sql`case when (s.opener ->> 'kind') in ('own', 'style') then 'pitch'
      else s.opener ->> 'kind' end`;
  const drafted = sql`coalesce(s.opener -> 'ways', jsonb_build_array(${wayOfKind}))`;
  const ticked = sql`coalesce(pb.details -> 'ways',
      jsonb_build_array(case when pb.details ->> 'opens' = 'intro' then 'intro' else 'pitch' end))`;
  const other = sql`s.workspace_id = ${ctx.scope.workspaceId!} and s.user_id = ${me} and s.kind = 'opener'
    and s.opener is not null and exists (select 1 from addon_outreach.playbooks pb
      where pb.workspace_id = s.workspace_id and pb.id::text = s.opener ->> 'playbookId'
        and not (${drafted} @> ${ticked} and ${ticked} @> ${drafted}))`;
  await rows(
    ctx.tx,
    sql`delete from addon_outreach.sends s where ${other} and s.state = 'waiting'`,
  );
  await rows(
    ctx.tx,
    sql`update addon_outreach.sends s set state = 'skipped', done_at = ${at.toISOString()}::timestamptz,
            updated_at = ${at.toISOString()}::timestamptz
          where ${other} and s.state = 'approved'`,
  );
}

/**
 * Messages drafted under older rules (decision 157, ../sends.ts `RULES_VERSION`): the person's own still waiting for an
 * OK, or OK'd and not yet sent, go, so Today lists them again and the extension writes them under the rules as they
 * are. Run as each draft is queued, as `dropStaleCatchUps` is; till then nothing lists, OKs or sends them.
 */
async function rewriteOlder(ctx: CommandContext, me: string): Promise<void> {
  await ctx.tx
    .delete(sends)
    .where(
      and(
        mine(ctx, me),
        inArray(sends.state, ['waiting', 'approved']),
        lt(sends.rulesVersion, RULES_VERSION),
      ),
    );
}

export const sendQueue = defineAddonCommand(outreachAddon, {
  name: 'outreach.send.queue',
  description:
    'The extension drafted a message to someone on the person’s list for today: a first message, a follow-up or a reply; or, on Instagram, LinkedIn and Alignable, a comment on a good post of theirs; or, on Facebook, the day’s reply to a question asked in one of the person’s groups. It waits for the person’s OK, or, when they chose for messages to go on their own and their training wheels are off, goes as it is; a comment or a reply in a group goes on its own once the person has OK’d 25 there and a week has gone by, and an answer to an Alignable post asking for what the business offers always waits, as do a message offering another time after a missed demo, a birthday or new-job note, and a reply to something the business’s Knowledge doesn’t answer. A message already drafted for them comes back instead. A client in Contacts gets only replies.',
  risk: 0,
  input: SendQueueInput,
  output: SendQueueOutput,
  permission: 'outreach.use',
  scope: inWorkspace,
  emits: ['outreach.send.queued', 'outreach.times.check'],
  async handler(ctx, input) {
    const me = requireHuman(ctx).userId;
    const ws = ctx.scope.workspaceId!;
    await dropStaleCatchUps(ctx, me, changeMoment(ctx.meta));
    await dropNotFollowing(ctx, me, changeMoment(ctx.meta));
    await dropOtherOpening(ctx, me, changeMoment(ctx.meta));
    await rewriteOlder(ctx, me);
    const open = () =>
      listed(
        ctx,
        and(
          mine(ctx, me),
          eq(sends.profileId, input.profileId),
          eq(sends.kind, input.kind),
          inArray(sends.state, ['waiting', 'approved']),
        ),
      );
    const [had] = await open();
    if (had) return had;
    const outreach = isClientSkipped(input.kind);
    const [profile] = await rows<{
      id: string;
      name: string;
      platform: Platform;
      off: boolean;
      not_following: boolean;
      client: boolean;
      client_cause: ClientCause | null;
    }>(
      ctx.tx,
      sql`select p.id, p.name, p.platform, not ${contactable(LOOKED_UP, 'p')} as off,
            ${notFollowingBack(me)} as not_following,
            ${outreach ? isClient(LOOKED_UP, 'p') : sql`false`} as client,
            ${outreach ? clientCauseOf('p') : sql`null`} as client_cause
          from addon_outreach.profiles p
          where p.workspace_id = ${ws} and p.id = ${input.profileId}`,
    );
    if (!profile)
      throw HfosError.notFound(
        'That person isn’t kept in Social Outreach any more. Refresh your list for today.',
      );
    // Never contact: nothing goes to them, not even a reply.
    if (profile.off)
      throw HfosError.rule(
        'outreach_never_contact',
        422,
        `${profile.name} is on the Never contact list, so no message goes to them. To write to them, take them off it in Social Outreach → People → Friends.`,
      );
    // On a follow network (Instagram's), a message only once they follow the person back, or wrote to them (decision
    // 159): before that it would land in their Requests, never their inbox. A comment under their post can go.
    if (profile.not_following && !underAPost(input.kind))
      throw HfosError.rule(
        'outreach_not_following',
        422,
        `${profile.name} doesn’t follow you back on ${PLATFORMS[profile.platform]}, so no message goes to them: it would land in their Requests, not their inbox. Their first message comes once they follow you back.`,
      );
    // A client gets no outreach (decision 91), only replies, and a partner's messages stay: Today never lists them, so
    // this holds whatever drafted it.
    if (profile.client)
      throw HfosError.rule(
        'outreach_client',
        422,
        OUTREACH_WORDS.person.clientNoOutreach(profile.name, profile.client_cause),
      );
    // Someone another teammate reached first (decision 107) gets no outreach from the person: a reply they're owed
    // still goes, and so do a booked demo's messages.
    const reachedBy = heldForOthers(input.kind) ? await someoneElses(ctx, me, profile.id) : null;
    if (reachedBy)
      throw HfosError.rule(
        'outreach_someone_elses',
        409,
        `${reachedBy.name} reached ${profile.name} first, so no message goes to them from you. Only your replies to them do. To work with them yourself, ask an owner of this business to give them to you from the menu on their name in Social Outreach.`,
      );
    // Someone in a person's hands (decision 182) gets no message from the AI, not even a reply: a comment still goes.
    if (heldOffKind(input.kind) && (await heldAmong(ctx, [profile.id])).has(profile.id))
      throw heldRefusal(profile.name);
    // A comment needs its post: a good one of theirs, kept for the person, on a network whose comments wait at first; a
    // reply in a group, the question kept for it.
    const post =
      underAPost(input.kind) && input.postId
        ? await postOf(ctx, me, profile, input.postId, input.kind)
        : null;
    // A reply listed from the extension's sighting names no chat: it's theirs latest, as the runner just brought it in
    // and the AI drafted from it (decision 150), so what they wrote is known.
    const [chat] =
      input.chatId && !post
        ? await ctx.tx
            .select({ id: fileChats.id, userId: fileChats.userId, recent: fileChats.recent })
            .from(fileChats)
            .where(and(eq(fileChats.workspaceId, ws), eq(fileChats.id, input.chatId)))
        : !post && (input.kind === 'reply' || input.kind === 'partner_reply')
          ? await ctx.tx
              .select({ id: fileChats.id, userId: fileChats.userId, recent: fileChats.recent })
              .from(fileChats)
              .where(
                and(
                  eq(fileChats.workspaceId, ws),
                  eq(fileChats.userId, me),
                  eq(fileChats.profileId, profile.id),
                ),
              )
              .orderBy(desc(fileChats.lastAt))
              .limit(1)
          : [];
    // The person's choices and training wheels on the network the message goes on: each network's are its own.
    const { choices: settings, wheels } = await automationOf(ctx, me, Date.now(), profile.platform);
    // Autopilot on the network the message goes on (decision 170: each network has its own).
    const autopilot = settings.autopilot === true;
    // Under Autopilot (decision 151), nothing goes to someone the person hasn't OK'd on a day's list but an answer to
    // them: Today doesn't list them, so this holds whatever drafted it.
    const [okd] =
      autopilot && waitsForPeopleOk(input.kind)
        ? await rows<{ ok: boolean }>(
            ctx.tx,
            sql`select true as ok from addon_outreach.autopilot_people
                where workspace_id = ${ws} and user_id = ${me} and profile_id = ${profile.id} and state = 'ok'`,
          )
        : [{ ok: true }];
    const at = changeMoment(ctx.meta);
    // A reply goes on its own only to what HandsFreeOS saw them write, and never to someone who needs the person.
    const theirs =
      chat?.userId === me
        ? ([...chat.recent].reverse().find((m) => !m.fromMe)?.text ?? null)
        : null;
    const partner = isPartnerKind(input.kind);
    // A partner's message waits for an OK of its own, never Approve all (decision 81), and so does an answer to a post
    // asking for what the business offers where the network keeps those apart (Alignable's forum, decision 79),
    // another time after a no-show (decision 106), and a birthday or new-job note (decision 108). Under Autopilot none
    // of those does (decision 151, answer 1a): a partner's reply waits only as a reply does, when it needs them.
    const replying = input.kind === 'reply' || (autopilot && input.kind === 'partner_reply');
    const needsYou = !okd
      ? AUTOPILOT_WORDS.notOkd
      : // The thank-you after a networking call always waits, Autopilot's too (decision 187, the owner's 5a).
        input.kind === 'thank_you'
        ? CALL_WORDS.thanksNeedsYou
        : partner && !replying
          ? autopilot
            ? null
            : PARTNER_WORDS.needsYou
          : input.kind === 'rebook'
            ? autopilot
              ? null
              : REBOOK_NEEDS_YOU
            : isOccasionKind(input.kind)
              ? autopilot
                ? null
                : OCCASION_WORDS.needsYou
              : post
                ? post.answer
                  ? // They answered the person's comment (decision 163, 8a): the answer waits, Autopilot's too.
                    COMMENT_NEEDS_YOU.reply
                  : post.strong &&
                      NETWORKS[profile.platform].forumAnswersPerDay !== null &&
                      !autopilot
                    ? COMMENT_NEEDS_YOU.answer
                    : null
                : !replying
                  ? null
                  : theirs === null
                    ? 'HandsFreeOS hasn’t seen what they wrote'
                    : // Something they asked that the business's Knowledge doesn't answer (decision 122): the person's.
                      (replyNeedsYou(theirs) ??
                      (input.unanswered ? KNOWS_WORDS.needsYou(input.unanswered) : null));
    const goes = goesAsItIs({
      sending: settings.sending,
      replies: settings.replies,
      wheels: wheels.on,
      kind: input.kind,
      simple: input.simple,
      needsYou,
      held: post ? await commentHoldOf(ctx, me, profile.platform) : false,
      autopilot,
    });
    const handOver = handedOver({
      sending: settings.sending,
      replies: settings.replies,
      wheels: wheels.on,
      kind: input.kind,
      goes,
    });
    // Two drafts for them at once: the second finds the first.
    const [made] = await ctx.tx
      .insert(sends)
      .values({
        workspaceId: ws,
        userId: me,
        profileId: profile.id,
        kind: input.kind,
        chatId: chat?.id ?? null,
        threadKey: input.threadKey,
        text: input.text,
        drafted: input.text,
        opener: input.kind === 'opener' ? input.opener : null,
        postId: post?.id ?? null,
        state: goes ? 'approved' : 'waiting',
        approvedAt: goes ? at : null,
        // Waits for an OK of its own (Waiting for you): handed over, or to someone who needs the person.
        handedOver: handOver,
        needsYou,
        // The main offer's version it goes with: the one they were first pitched with, or the live one, Reconnect's
        // too since it asks the first message's question (decision 152). A comment is public, and goes with none.
        offerVersion: partner || post ? null : await offerVersionFor(ctx, me, profile.id),
        // Drafted under the rules as they are (decision 157).
        rulesVersion: RULES_VERSION,
        createdAt: at,
        updatedAt: at,
      })
      .onConflictDoNothing()
      .returning({ id: sends.id });
    // Each message or comment drafted counts (decision 140).
    if (made) await tally(ctx, me, profile.platform, 'drafted', 1, at);
    // The times its draft offers, or the booking it makes (decision 149): checked again before it goes.
    if (made)
      await attachTimes(ctx, me, {
        sendId: made.id,
        profileId: profile.id,
        text: input.text,
        goes,
      });
    if (made)
      await ctx.emit({
        type: 'outreach.send.queued',
        entityType: 'outreach_profile',
        entityId: profile.id,
        payload: {
          kind: input.kind,
          waits: !goes,
          // Whose it is: their phone hears it waits as their pushes say (the worker's waiting.ts).
          userId: me,
          // Which: the push opens Needs you at it (decision 202).
          sendId: made.id,
          // A reply the person counted on going: their phone hears why it came to them at once (the worker's alerts).
          ...(handOver ? { handOver: true, why: needsYou } : {}),
        },
      });
    const [now] = await open();
    if (!now) throw gone();
    return now;
  },
});

export const sendApprove = defineAddonCommand(outreachAddon, {
  name: 'outreach.send.approve',
  description:
    'The person OKs messages and comments the extension drafted, as they are or changed; with none named, every one waiting (Approve all), or only the messages or only the comments (only: Needs you’s Messages and Comments parts each have their own Approve all), except replies handed over to them, messages to someone who needs them and answers to Alignable posts asking for what the business offers, which wait to be OK’d one at a time. The extension sends them. On training wheels, each message counts toward coming off them; each comment counts toward the comments’ own wait.',
  risk: 1,
  input: SendApproveInput,
  output: SendApproveOutput,
  permission: 'outreach.use',
  ai: {
    tool: 'outreach_approve_messages',
    autonomy: 'confirm',
    keywords: ['approve all', 'send messages', 'ok messages', 'approve message'],
  },
  scope: inWorkspace,
  // It reaches a prospect: an OK that waited on the phone goes by itself for 30 minutes, and asks "Still send?" after
  // (decision 44). The contract may grow it to `anytime` one day, never back.
  offline: { freshMinutes: FRESH_MINUTES },
  emits: ['outreach.send.approved', 'outreach.times.check'],
  async handler(ctx, input) {
    const me = requireHuman(ctx).userId;
    const named = input.sends ? new Map(input.sends.map((s) => [s.sendId, s.text])) : null;
    if (named && !named.size) throw gone();
    // A reply handed over, or a message to someone who needs the person, waits for an OK of its own (`oneByOne`,
    // decisions 27 and 42): only one named alone, without `partial`, is OK'd. Approve all, named (the phone's, any
    // build) or not, passes over them, so no client can OK them in bulk.
    const alone = named?.size === 1 && !input.partial;
    // Someone in a person's hands gets no message from the AI (decision 182): one OK'd alone says so; Approve all passes
    // over them.
    if (alone) {
      const [held] = await rows<{ name: string }>(
        ctx.tx,
        sql`select p.name from addon_outreach.sends s
            join addon_outreach.profiles p on p.id = s.profile_id
            where s.workspace_id = ${ctx.scope.workspaceId!} and s.user_id = ${me}
              and s.id = any (${`{${[...named!.keys()].join(',')}}`}::uuid[])
              and s.state = 'waiting' and ${heldSql('p')}
              and s.kind in (${sql.join(
                MESSAGE_KINDS.map((k) => sql`${k}`),
                sql`, `,
              )})`,
      );
      if (held) throw heldRefusal(held.name);
    }
    const waiting: Row[] = await ctx.tx
      .select()
      .from(sends)
      .where(
        and(
          mine(ctx, me),
          eq(sends.state, 'waiting'),
          // One drafted under older rules is written again first (decision 157).
          draftedNow,
          notHeldNow,
          // Approve all on one part of Needs you (decision 196): its messages, or its comments.
          named ? inArray(sends.id, [...named.keys()]) : sortOf(input.only),
          ...(alone ? [] : [eq(sends.handedOver, false), isNull(sends.needsYou)]),
        ),
      )
      .orderBy(sends.createdAt)
      .limit(SENDS_MOST);
    // The phone's Approve all names what it showed: those handled elsewhere since are passed over (`partial`).
    if (named && waiting.length < named.size && !input.partial) {
      // Drafted under older rules, it's written again instead (decision 157).
      const [older] = await ctx.tx
        .select({ id: sends.id })
        .from(sends)
        .where(
          and(
            mine(ctx, me),
            eq(sends.state, 'waiting'),
            inArray(sends.id, [...named.keys()]),
            lt(sends.rulesVersion, RULES_VERSION),
          ),
        )
        .limit(1);
      if (older) throw HfosError.rule('outreach_send_rewritten', 409, SEND_REWRITTEN);
      const [oneOfTheirOwn] = await ctx.tx
        .select({ id: sends.id })
        .from(sends)
        .where(
          and(
            mine(ctx, me),
            eq(sends.state, 'waiting'),
            inArray(sends.id, [...named.keys()]),
            or(eq(sends.handedOver, true), isNotNull(sends.needsYou)),
          ),
        )
        .limit(1);
      if (oneOfTheirOwn)
        throw HfosError.rule(
          'outreach_send_one_by_one',
          409,
          'A reply handed over to you, a message to someone who needs you, or an answer to an Alignable post asking for what you offer, waits for an OK of its own. OK each one on its own, under Needs you on Today.',
        );
      throw gone();
    }
    const at = changeMoment(ctx.meta);
    const edits: boolean[] = [];
    for (const s of waiting) {
      const text = named?.get(s.id) ?? s.text;
      edits.push(changed(s.drafted, text));
      await ctx.tx
        .update(sends)
        .set({ text, state: 'approved', approvedAt: at, updatedAt: at })
        .where(eq(sends.id, s.id));
      await ctx.emit({
        type: 'outreach.send.approved',
        entityType: 'outreach_profile',
        entityId: s.profileId,
        payload: { kind: s.kind, changed: edits[edits.length - 1] },
      });
    }
    // Their times are checked again, and their bookings made, before they go (decision 149).
    await approveTimes(
      ctx,
      me,
      waiting.map((s) => s.id),
    );
    // Each network's training wheels count its own messages OK'd; a comment counts toward its own hold instead, from
    // `sends` (`commentHoldOf`).
    const platforms = waiting.length
      ? await ctx.tx
          .select({ id: profiles.id, platform: profiles.platform })
          .from(profiles)
          .where(inArray(profiles.id, [...new Set(waiting.map((s) => s.profileId))]))
      : [];
    const platformOf = new Map(platforms.map((p) => [p.id, p.platform]));
    const byNetwork = new Map<Platform, boolean[]>();
    waiting.forEach((s, i) => {
      if (underAPost(s.kind)) return;
      const platform = platformOf.get(s.profileId) ?? 'facebook';
      byNetwork.set(platform, [...(byNetwork.get(platform) ?? []), edits[i]!]);
    });
    let wheels = null;
    for (const [platform, changes] of byNetwork) {
      const state = await countWheels(ctx, me, changes, platform);
      if (!wheels || platform === 'facebook') wheels = state;
    }
    return {
      approved: waiting.map((s) => s.id),
      wheels: wheels ?? (await countWheels(ctx, me, [])),
    };
  },
});

export const sendSkip = defineAddonCommand(outreachAddon, {
  name: 'outreach.send.skip',
  description:
    'The person skips a message the extension drafted: it isn’t sent, and the person is off their list for today. A comment skipped sets its post aside for good.',
  risk: 0,
  input: SendSkipInput,
  output: SendSkipOutput,
  permission: 'outreach.use',
  ai: {
    tool: 'outreach_skip_message',
    keywords: ['skip message', 'dont send'],
  },
  scope: inWorkspace,
  // It reaches nobody, so a skip made on the phone with no signal waits as long as it takes (decision 44).
  offline: 'anytime',
  emits: ['outreach.send.skipped'],
  async handler(ctx, input) {
    const me = requireHuman(ctx).userId;
    const at = changeMoment(ctx.meta);
    // The newer press wins: a skip that waited never undoes an OK given after it was pressed.
    const [okd] = await ctx.tx
      .select({ approvedAt: sends.approvedAt })
      .from(sends)
      .where(and(mine(ctx, me), eq(sends.id, input.sendId), eq(sends.state, 'approved')));
    if (okd?.approvedAt && okd.approvedAt > at)
      throw HfosError.rule(
        'outreach_send_okd_since',
        409,
        'You OK’d that message after you skipped it, so the OK stands and the extension sends it. To hold it, press Stop for today on the Live tab: nothing more goes out until tomorrow.',
      );
    const [row] = await ctx.tx
      .update(sends)
      .set({ state: 'skipped', doneAt: at, updatedAt: at })
      .where(
        and(
          mine(ctx, me),
          eq(sends.id, input.sendId),
          inArray(sends.state, ['waiting', 'approved']),
        ),
      )
      .returning();
    if (!row) throw gone();
    // A comment skipped stays skipped: its post isn't drafted again (decision 92's 16).
    await setPostAside(ctx, row, at);
    await ctx.emit({
      type: 'outreach.send.skipped',
      entityType: 'outreach_profile',
      entityId: row.profileId,
      payload: { kind: row.kind },
    });
    return { sendId: row.id };
  },
});

/** The opener a first message went with (decision 23), for the results card. */
async function noteOpener(ctx: Ctx, me: string, row: Row, opener: DraftOpener) {
  const ws = ctx.scope.workspaceId!;
  const [playbook] = await ctx.tx
    .select({ id: playbooks.id })
    .from(playbooks)
    .where(and(eq(playbooks.workspaceId, ws), eq(playbooks.id, opener.playbookId)));
  if (!playbook) return;
  const use = {
    playbookId: playbook.id,
    kind: opener.kind,
    text: opener.text,
    usedAt: row.approvedAt ?? row.createdAt,
  };
  await ctx.tx
    .insert(openerUses)
    .values({ workspaceId: ws, userId: me, profileId: row.profileId, ...use })
    .onConflictDoUpdate({
      target: [openerUses.workspaceId, openerUses.userId, openerUses.profileId],
      set: use,
    });
}

export const sendDone = defineAddonCommand(outreachAddon, {
  name: 'outreach.send.done',
  description:
    'The extension sent an OK’d message in Messenger, or posted an OK’d comment, or couldn’t, and why. The message or comment itself is noted as a step, as any other. One that couldn’t go waits for the person in Needs you, with its words, to send themselves; a comment’s post is then set aside, so it isn’t drafted again.',
  risk: 0,
  input: SendDoneInput,
  output: SendDoneOutput,
  permission: 'outreach.use',
  scope: inWorkspace,
  emits: ['outreach.send.done', 'outreach.need.noted', 'outreach.send.approved'],
  async handler(ctx, input) {
    const me = requireHuman(ctx).userId;
    const at = changeMoment(ctx.meta);
    const state = input.sent ? ('sent' as const) : ('failed' as const);
    const [row] = await ctx.tx
      .update(sends)
      .set({ state, why: input.sent ? null : input.why, doneAt: at, updatedAt: at })
      .where(and(mine(ctx, me), eq(sends.id, input.sendId), eq(sends.state, 'approved')))
      .returning();
    if (!row) throw gone();
    if (underAPost(row.kind)) {
      await commentDone(ctx, me, row, input, at);
      return { sendId: row.id, state };
    }
    if (input.sent && row.kind === 'opener' && row.opener)
      await noteOpener(ctx, me, row, row.opener);
    // A pitch that went moves them on to pitched (decision 47).
    if (input.sent && row.kind === 'pitch') await notePitched(ctx, me, row.profileId, at);
    // Where their conversation is now: a step, a follow-up, a check-in or a reply (decisions 65 to 67); a partner's
    // moves them along the Partners list instead (decision 81).
    if (input.sent && isPartnerKind(row.kind))
      await notePartnerSent(ctx, me, { profileId: row.profileId, kind: row.kind, at });
    else if (input.sent)
      await noteSent(ctx, me, {
        profileId: row.profileId,
        kind: row.kind,
        at,
        offerVersion: row.offerVersion,
        // A first message that started a chat (the introduction, decision 168, or another way that starts one, decision
        // 183): check-ins follow, not follow-ups.
        ...(row.kind === 'opener'
          ? { intro: row.opener ? kindStartsAChat(row.opener.kind) : false }
          : {}),
      });
    // One that didn't go goes again on its own when it surely went nowhere (decision 200); else it's the person's to
    // send: it waits in Waiting for you with its words.
    if (!input.sent) {
      const [to] = await ctx.tx
        .select({ name: profiles.name, url: profiles.url, platform: profiles.platform })
        .from(profiles)
        .where(eq(profiles.id, row.profileId));
      if (to && !(await goesAgainOnItsOwn(ctx, me, row, 'message', input.why, to, at)))
        await openNeed(
          ctx,
          me,
          {
            step: 'message',
            profileId: row.profileId,
            profile: { platform: to.platform, url: to.url },
            sendId: row.id,
            name: to.name,
            // Their chat on their own network, else their page there.
            url: chatUrlOn(to.platform, row.threadKey),
            why: input.why || 'it didn’t go',
          },
          at,
        );
    }
    await ctx.emit({
      type: 'outreach.send.done',
      entityType: 'outreach_profile',
      entityId: row.profileId,
      payload: { kind: row.kind, sent: input.sent },
    });
    return { sendId: row.id, state };
  },
});

/**
 * A comment the extension posted, or couldn't (decision 92): one posted moves nobody's conversation on, as a message's
 * does; one that didn't go sets its post aside and, unless it goes again on its own (decision 200), waits for the
 * person in Waiting for you, with its words and its post.
 */
async function commentDone(
  ctx: CommandContext,
  me: string,
  row: Row,
  input: { readonly sent: boolean; readonly why: string | null },
  at: Date,
): Promise<void> {
  if (!input.sent) {
    await setPostAside(ctx, row, at);
    const [to] = await ctx.tx
      .select({ name: profiles.name, url: profiles.url, platform: profiles.platform })
      .from(profiles)
      .where(eq(profiles.id, row.profileId));
    const [post] = row.postId
      ? await ctx.tx.select({ url: posts.url }).from(posts).where(eq(posts.id, row.postId))
      : [];
    if (to && !(await goesAgainOnItsOwn(ctx, me, row, 'comment', input.why, to, at)))
      await openNeed(
        ctx,
        me,
        {
          step: 'comment',
          profileId: row.profileId,
          profile: { platform: to.platform, url: to.url },
          postId: row.postId,
          postUrl: post?.url ?? null,
          sendId: row.id,
          name: to.name,
          url: post?.url ?? null,
          why: input.why || 'it didn’t go',
        },
        at,
      );
  }
  await ctx.emit({
    type: 'outreach.send.done',
    entityType: 'outreach_profile',
    entityId: row.profileId,
    payload: { kind: row.kind, sent: input.sent },
  });
}

export const sendsList = defineAddonQuery(outreachAddon, {
  name: 'outreach.sends',
  description:
    'The person’s messages and comments the extension drafted that wait for their OK, and those OK’d it’s about to send; with their training wheels.',
  input: SendsInput,
  output: SendsOutput,
  permission: 'outreach.use',
  ai: {
    tool: 'outreach_messages_to_ok',
    keywords: ['drafted messages', 'waiting for my ok', 'approve'],
  },
  scope: inWorkspace,
  async handler(ctx) {
    const me = userIdOf(ctx.actor);
    if (!me) throw HfosError.forbidden('Only a person has messages of their own to send.');
    const { wheels } = await automationOf(ctx, me);
    return {
      sends: await listed(
        ctx,
        and(mine(ctx, me), inArray(sends.state, ['waiting', 'approved']), draftedNow, notHeldNow),
      ),
      wheels,
    };
  },
});

const RETRY_GAP_MS = {
  least: RETRY_GAP_MINUTES.least * 60_000,
  most: RETRY_GAP_MINUTES.most * 60_000,
};

export const sendRetry = defineAddonCommand(outreachAddon, {
  name: 'outreach.send.retry',
  description:
    'The person tries again messages and comments the extension couldn’t send, from Steps it needs you for: one (Retry), or with none named every one there (Retry all). Each goes again as it was, OK’d, a few minutes after the one before at random, so they never all go at once; its step leaves the list, and comes back if it can’t go again. One with a newer message to them waiting already, or that went since, is passed over.',
  risk: 1,
  input: SendRetryInput,
  output: SendRetryOutput,
  permission: 'outreach.use',
  ai: {
    tool: 'outreach_retry_messages',
    autonomy: 'confirm',
    keywords: ['retry', 'try again', 'resend', 'retry all', 'send again'],
  },
  scope: inWorkspace,
  emits: ['outreach.send.approved', 'outreach.need.cleared'],
  async handler(ctx, input) {
    const me = requireHuman(ctx).userId;
    const ws = ctx.scope.workspaceId!;
    const at = changeMoment(ctx.meta);
    // The steps handed over for a message or comment that didn't go, oldest first: the first goes again first.
    const open = await ctx.tx
      .select()
      .from(needs)
      .where(
        and(
          eq(needs.workspaceId, ws),
          eq(needs.userId, me),
          eq(needs.state, 'open'),
          inArray(needs.step, ['message', 'comment']),
          isNotNull(needs.sendId),
          ...(input.needIds ? [inArray(needs.id, input.needIds)] : []),
        ),
      )
      .orderBy(needs.seenAt)
      .limit(SENDS_MOST);
    if (input.needIds && !open.length)
      throw HfosError.notFound(
        'That isn’t waiting for you any more: it was done, let go or tried again. Refresh Needs you.',
      );
    return sendsAgain(ctx, me, open, at);
  },
});

/**
 * Tries again the messages and comments that didn't go, for the steps handed over for them (`open`, oldest first): each
 * a new send, OK'd as it was, a few minutes after the one before at random from `at`; its step done. One with a newer
 * message to them open already, or whose send isn't one that failed, is passed over. Retry's (`outreach.send.retry`)
 * and Retry all's on every step (`outreach.need.retry`, ./waiting.ts).
 */
export async function sendsAgain(
  ctx: CommandContext,
  me: string,
  open: readonly (typeof needs.$inferSelect)[],
  at: Date,
): Promise<{ retried: { needId: string; sendId: string; at: string }[]; passed: number }> {
  const failed: Row[] = open.length
    ? await ctx.tx
        .select()
        .from(sends)
        .where(
          and(
            mine(ctx, me),
            eq(sends.state, 'failed'),
            inArray(
              sends.id,
              open.map((need) => need.sendId!),
            ),
          ),
        )
    : [];
  const failedOf = new Map(failed.map((row) => [row.id, row]));
  const retried: { needId: string; sendId: string; at: string }[] = [];
  let passed = 0;
  let next = at.getTime();
  for (const need of open) {
    const row = failedOf.get(need.sendId!);
    if (!row) {
      passed++;
      continue;
    }
    const notBefore = new Date(next);
    const made = await sendOnceMore(ctx, me, row, notBefore, at);
    if (!made) {
      passed++;
      continue;
    }
    await ctx.tx
      .update(needs)
      .set({ state: 'done', clearedAt: at, updatedAt: new Date() })
      .where(eq(needs.id, need.id));
    await ctx.emit({
      type: 'outreach.need.cleared',
      entityType: 'outreach_need',
      entityId: need.id,
      payload: { userId: me, how: 'done', step: need.step },
    });
    retried.push({ needId: need.id, sendId: made, at: notBefore.toISOString() });
    next += RETRY_GAP_MS.least + Math.random() * (RETRY_GAP_MS.most - RETRY_GAP_MS.least);
  }
  return { retried, passed };
}

/**
 * A message or comment that didn't go, as a new send OK'd as it was, that may go from `notBefore` (the extension tries
 * each send once a day, by its own id): its id, or null when one is open to them already (a newer draft, or one tried
 * again), which is theirs instead. A comment's post, set aside when it didn't go, is back on the list, unless the
 * person set it aside since.
 */
async function sendOnceMore(
  ctx: CommandContext,
  me: string,
  row: Row,
  notBefore: Date,
  at: Date,
): Promise<string | null> {
  const [made] = await ctx.tx
    .insert(sends)
    .values({
      workspaceId: ctx.scope.workspaceId!,
      userId: me,
      profileId: row.profileId,
      kind: row.kind,
      chatId: row.chatId,
      threadKey: row.threadKey,
      text: row.text,
      drafted: row.drafted,
      opener: row.opener,
      state: 'approved',
      handedOver: row.handedOver,
      needsYou: row.needsYou,
      offerVersion: row.offerVersion,
      postId: row.postId,
      approvedAt: at,
      notBefore,
      // Drafted under older rules, it's written again instead (decision 157).
      rulesVersion: row.rulesVersion,
    })
    .onConflictDoNothing()
    .returning({ id: sends.id });
  if (!made) return null;
  if (underAPost(row.kind) && row.postId && row.doneAt)
    await ctx.tx
      .update(posts)
      .set({ skippedAt: null })
      .where(and(eq(posts.id, row.postId), eq(posts.skippedAt, row.doneAt)));
  await ctx.emit({
    type: 'outreach.send.approved',
    entityType: 'outreach_profile',
    entityId: row.profileId,
    payload: { kind: row.kind, changed: false },
  });
  return made.id;
}

/**
 * A message or comment that didn't go, and surely went nowhere (`wentNowhere`: its box never found, or nothing sent),
 * goes again on its own the next day (decision 200), `NEED_AUTO_RETRY_HOURS` from now, as Retry would send it; tried
 * so `NEED_AUTO_RETRY_DAYS` times in as many days, it's let go instead, with a line in the day's feed. Either way it
 * isn't handed to the person: true. One that may have gone would go twice: false, for the caller to hand it over.
 */
async function goesAgainOnItsOwn(
  ctx: CommandContext,
  me: string,
  row: Row,
  step: 'message' | 'comment',
  why: string | null,
  to: { readonly name: string; readonly platform: Platform },
  at: Date,
): Promise<boolean> {
  if (!wentNowhere(step, why)) return false;
  const since = new Date(at.getTime() - NEED_AUTO_RETRY_DAYS * 86_400_000).toISOString();
  // How many times it didn't go lately, this one too: a comment by its post, a message by its person and kind.
  const [tried] = await rows<{ n: number }>(
    ctx.tx,
    sql`select count(*)::int as n from addon_outreach.sends s
        where s.workspace_id = ${ctx.scope.workspaceId!} and s.user_id = ${me} and s.state = 'failed'
          and s.kind = ${row.kind} and s.done_at >= ${since}::timestamptz
          and ${underAPost(row.kind) && row.postId ? sql`s.post_id = ${row.postId}` : sql`s.profile_id = ${row.profileId}`}`,
  );
  if ((tried?.n ?? 0) < NEED_AUTO_RETRY_DAYS) {
    await sendOnceMore(
      ctx,
      me,
      row,
      new Date(at.getTime() + NEED_AUTO_RETRY_HOURS * 3_600_000),
      at,
    );
    return true;
  }
  await writeLine(ctx, me, at, 'passed', letGoLine(step, to.name, to.platform, why ?? ''));
  return true;
}

/**
 * Today's sends for the list for today (./today.ts): those open, by profile and kind (a comment by its post), and the
 * people skipped or not sent to today, who are off the list until tomorrow (a comment's post alone). And each writer's
 * comment open, on whichever post: one at a time (decision 92's 17). One tried again keeps its person off the list
 * till it may go (decision 132): `retryAt` says when the next does, on a network.
 */
export async function sendsToday(ctx: Ctx, me: string, todayFrom: string, now: Date = new Date()) {
  const found = await rows<{
    id: string;
    profile_id: string;
    kind: SendKind;
    post_id: string | null;
    state: Send['state'];
    text: string;
    handed_over: boolean;
    needs_you: string | null;
    not_before: Date | string | null;
    platform: Platform | null;
    times_held: boolean;
  }>(
    ctx.tx,
    sql`select s.id, s.profile_id, s.kind, s.post_id, s.state, s.text, s.handed_over, s.needs_you, s.not_before,
          p.platform,
          -- OK'd, it waits while its times are checked again and its booking made (decision 149).
          exists (select 1 from addon_outreach.time_offers o
            where o.send_id = s.id and o.state in ('drafted', 'checking')) as times_held
        from addon_outreach.sends s left join addon_outreach.profiles p on p.id = s.profile_id
        where s.workspace_id = ${ctx.scope.workspaceId} and s.user_id = ${me}
          -- One drafted under older rules is written again: it's as good as not drafted (decision 157).
          and ((s.state in ('waiting', 'approved') and s.rules_version >= ${RULES_VERSION})
            or (s.state in ('skipped', 'failed') and s.done_at >= ${todayFrom}::timestamptz))`,
  );
  // A comment or a reply in a group is its post's; anything else is its person's and kind's.
  const key = (profileId: string, kind: string, postId: string | null) =>
    underAPost(kind) ? `${kind}:${postId}` : `${profileId}:${kind}`;
  const open = new Map<
    string,
    {
      sendId: string;
      state: 'waiting' | 'approved';
      text: string;
      handedOver: boolean;
      needsYou: string | null;
    }
  >();
  const off = new Set<string>();
  const held = new Set<string>();
  const retryAt = new Map<Platform, number>();
  const commentOn = new Map<string, string | null>();
  for (const s of found)
    if (s.state === 'waiting' || s.state === 'approved') {
      const goes = s.not_before === null ? null : new Date(s.not_before).getTime();
      if (s.state === 'approved' && goes !== null && goes > now.getTime()) {
        held.add(key(s.profile_id, s.kind, s.post_id));
        if (s.platform) retryAt.set(s.platform, Math.min(goes, retryAt.get(s.platform) ?? goes));
      }
      if (s.state === 'approved' && s.times_held) held.add(key(s.profile_id, s.kind, s.post_id));
      open.set(key(s.profile_id, s.kind, s.post_id), {
        sendId: s.id,
        state: s.state,
        text: s.text,
        handedOver: s.handed_over,
        needsYou: s.needs_you,
      });
      if (s.kind === 'comment') commentOn.set(s.profile_id, s.post_id);
    } else off.add(key(s.profile_id, s.kind, s.post_id));
  return {
    open: (profileId: string | null, kind: string, postId: string | null = null) =>
      profileId ? (open.get(key(profileId, kind, postId)) ?? null) : null,
    off: (profileId: string | null, kind: string, postId: string | null = null) =>
      profileId !== null &&
      (held.has(key(profileId, kind, postId)) ||
        (off.has(key(profileId, kind, postId)) && !open.has(key(profileId, kind, postId)))),
    /** When the next send tried again on a network may go: null with none waiting there. */
    retryAt: (platform: Platform): string | null => {
      const goes = retryAt.get(platform);
      return goes === undefined ? null : new Date(goes).toISOString();
    },
    /** The post a writer's comment open is on: undefined with none. */
    commentOn: (profileId: string | null) =>
      profileId === null ? undefined : commentOn.get(profileId),
  };
}

export const sendCommands = [sendQueue, sendApprove, sendSkip, sendDone, sendRetry] as const;
export const sendQueries = [sendsList] as const;
