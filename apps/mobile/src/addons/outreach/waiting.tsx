import { TOUCHED_POSTS_WORDS } from '@hfos/core/addons/outreach/activity';
import { underAPost, wheelsWords } from '@hfos/core/addons/outreach/automation';
import { OUTREACH_WORDS as W } from '@hfos/core/addons/outreach/words';
import {
  chatUrlOn,
  networkOfUrl,
  networkOfWaiting,
  openChatWords,
  openPageWords,
  todayKindsOn,
} from '@hfos/core/addons/outreach/network-words';
import { COUNTRY_LIST_WORDS as CW } from '@hfos/core/addons/outreach/countries';
import { answersRequests, networkOfLink, PLATFORMS } from '@hfos/core/addons/outreach/networks';
import type { FriendAnswer } from '@hfos/core/addons/outreach/limits';
import {
  COMMENT_HOLD_WORDS,
  recentBubbles,
  RECENT_WORDS,
  SendText,
  type RecentMessage,
} from '@hfos/core/addons/outreach/sends';
import {
  approveAllFromPhone,
  type PhoneSend,
  type PhoneWaiting,
} from '@hfos/core/addons/outreach/views/waiting';
import type { WaitingOutput } from '@hfos/core/addons/outreach/waiting';
import { HANDS_OUTREACH_WORDS as HW, type HandsAsk } from '@hfos/core/addons/outreach/in-hands';
import { AUTOPILOT_WORDS, type AutopilotOutput } from '@hfos/core/addons/outreach/autopilot';
import {
  approveAllWords,
  approveCommentsWords,
  commentHoldShown,
  COMMENTS_TITLE,
  commentTitle,
  forumAnswer,
  forumAnswersLeftWords,
  moreWords,
  NEED_CLEARS,
  NEED_RETRY,
  needClearedWords,
  needPageOf,
  needRetryable,
  needTitle,
  needWhyWords,
  NEED_REPORT_WORDS,
  oneByOneWords,
  retriedWords,
  WAITING_KINDS,
  waitingWords,
  type NeedClear,
} from '@hfos/core/addons/outreach/waiting-words';
import { seenWords } from '@hfos/core/addons/outreach/live';
import {
  autopilotWaitingOf,
  NEEDS_PARTS,
  needsCountsOf,
  needsPartOpen,
  needsPartsShown,
  PAGE_PART_WORDS,
  type NeedsPart,
} from '@hfos/core/addons/outreach/page-parts';
import { router, type Href } from 'expo-router';
import * as React from 'react';
import { View, type ScrollView } from 'react-native';

import { staffCan, useKeptStaff } from '@/admin/staff';
import { change, ChangeError } from '@/changes';
import { Check, CheckCheck, ExternalLink, Pencil, RotateCcw, Trash, X } from '@/components/icons';
import { useBusinessIfAny } from '@/components/shell/business-context';
import { Screen } from '@/components/shell/screen';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FlashItem } from '@/components/ui/flash-item';
import { Input } from '@/components/ui/input';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { api, errorMessage, unwrap } from '@/lib/api';
import { SettingFlashContext, useSettingFlash } from '@/settings/use-setting-flash';

import {
  answerAutopilot,
  answerRequest,
  clearNeed,
  okAll,
  okSend,
  retrySteps,
  setAside,
  skipSend,
} from './actions';
import { AskLine, useAskActions, type AskActions } from './asks';
import { AutopilotList, type AutopilotAnswerOf } from './autopilot-list';
import { ChatBubbles } from './chat-bubbles';
import { useOutreachWaiting } from './copy';
import { PartsRow } from './frame';
import { NetworkName } from './networks';
import { PersonMenuScope, PersonName } from './person-menu';
import { PostQuote } from './post-quote';
import {
  NeedsSignal,
  Note,
  openOutreach,
  openOutside,
  openSettingsPart,
  useOutreachAnswer,
  useOutreachContext,
} from './kit';

/**
 * Needs you on the phone (decision 44, owner answer 19b), a part at a time since decision 193 (a row under the title,
 * as on the web), its own page since decision 127, second on the add-on's
 * first screen (./home.tsx) and where Today's count leads: the person's messages waiting for their OK come from
 * the phone's own copy, so they read, OK, change, skip and Approve all with no signal; each goes to HandsFreeOS when
 * the phone's back online. What they asked their computer that needs them there (decision 43, with **Carry on**,
 * **Skip** and **Stop**), the steps it needs them for and the friend requests to decide come from HandsFreeOS, with
 * signal, and the screen says so plainly without.
 *
 * Each card's name opens the person menu (decision 91, ./person-menu.tsx) inside the `PersonMenuScope` its screen puts
 * around it: their page first, then Contacts, Mark as client, Don't pitch, Never contact and the rest. Each card keeps
 * its own Open button.
 *
 * Comments on good posts (decision 92, Instagram's and Alignable's) wait among the messages, from the same copy, so they
 * too are OK'd, changed, skipped and Approved all with no signal: "Comment on Dana Reyes’s post", with the post's
 * first words above it and Open the post once HandsFreeOS has said them (the copy keeps no post; one the copy brings
 * while the screen is open has HandsFreeOS asked again, `unheardOf`). They're a part of their own, Comments to OK
 * (decision 196), with an Approve all of their own, which leaves an answer to a post asking for what the business
 * offers, and says why.
 */

type Asked = Extract<WaitingOutput['items'][number], { kind: 'ask' }>['ask'];
type Need = Extract<WaitingOutput['items'][number], { kind: 'need' }>['need'];
type Request = Extract<WaitingOutput['items'][number], { kind: 'request' }>['request'];

/**
 * What the server adds to the phone's list: what the computer needs them for, the steps, the friend requests, the
 * training wheels and the pushes.
 */
export interface WaitingFromServer {
  readonly asks: readonly Asked[];
  /** The asks about people in the person's hands (decision 182): left out by answers from before it. */
  readonly hands?: readonly HandsAsk[];
  readonly needs: readonly Need[];
  readonly requests: readonly Request[];
  readonly kinds: Pick<WaitingOutput['kinds'], 'ask' | 'need' | 'request'>;
  readonly wheels: WaitingOutput['wheels'];
  /** The networks whose comments wait under the comments-only hold now (decision 92's 13), for the hold's note. */
  readonly commentHolds?: WaitingOutput['commentHolds'];
  readonly pushes: WaitingOutput['pushes'];
  /** Each message's chat so far, by its id: with signal only, since the phone's copy doesn't keep chats. */
  readonly recent: ReadonlyMap<string, readonly RecentMessage[]>;
  /**
   * Each comment's post (decision 92), by its id: its first words and its link, with signal only, since the copy keeps
   * no post.
   */
  readonly posts?: ReadonlyMap<string, CommentPost>;
  /**
   * The messages and comments the answer listed, by id: one the phone's copy holds and this doesn't came after it, so
   * the screen asks again for its chat or post (`unheardOf`).
   */
  readonly sendIds?: ReadonlySet<string>;
}

/** A comment's post, as HandsFreeOS says it: its first words, the whole of it when they're cut short, and where it is. */
export interface CommentPost {
  readonly post: string | null;
  readonly postWhole?: string | null;
  readonly postUrl: string | null;
}

export function serverPart(answer: WaitingOutput): WaitingFromServer {
  return {
    recent: new Map(
      answer.items.flatMap((i) =>
        i.kind === 'reply' || i.kind === 'message' ? [[i.send.sendId, i.send.recent] as const] : [],
      ),
    ),
    posts: new Map(
      answer.items.flatMap((i) =>
        i.kind === 'message' && underAPost(i.send.kind)
          ? [
              [
                i.send.sendId,
                { post: i.send.post, postWhole: i.send.postWhole, postUrl: i.send.postUrl },
              ] as const,
            ]
          : [],
      ),
    ),
    sendIds: new Set(
      answer.items.flatMap((i) =>
        i.kind === 'reply' || i.kind === 'message' ? [i.send.sendId] : [],
      ),
    ),
    asks: answer.items.flatMap((i) => (i.kind === 'ask' ? [i.ask] : [])),
    hands: answer.hands ?? [],
    needs: answer.items.flatMap((i) => (i.kind === 'need' ? [i.need] : [])),
    requests: answer.items.flatMap((i) => (i.kind === 'request' ? [i.request] : [])),
    kinds: { ask: answer.kinds.ask, need: answer.kinds.need, request: answer.kinds.request },
    wheels: answer.wheels,
    commentHolds: answer.commentHolds,
    pushes: answer.pushes,
  };
}

/**
 * The messages and comments on the phone's list that HandsFreeOS's last answer didn't list, as one key ('' when none):
 * the copy brings a new one at once, but its chat so far, or a comment's post and link, come only from HandsFreeOS. Its
 * screen asks again when this changes, so a comment drafted while the screen was open shows its post and opens it, not
 * the person's page (the owner's report, 1 Nov 2026). Before the first answer, or from one that doesn't say, nothing.
 */
export function unheardOf(phone: PhoneWaiting, server: WaitingFromServer | null): string {
  const heard = server?.sendIds;
  if (!heard) return '';
  return [...phone.replies, ...phone.messages]
    .map((s) => s.sendId)
    .filter((id) => !heard.has(id))
    .sort()
    .join(',');
}

/** What a press says: done, or waiting on the phone for signal. */
const saidOf = (online: boolean, now: string, queued: string) => (online ? now : queued);

/** An OK, said: a message goes in its chat, a comment under its post on its network (decision 92). */
const okdWords = (send: Pick<PhoneSend, 'kind' | 'profileUrl'>) =>
  underAPost(send.kind) ? W.okdComment(PLATFORMS[networkOfUrl(send.profileUrl)]) : W.okd;

function failed(e: unknown) {
  toast.error(e instanceof ChangeError ? e.message : errorMessage(e));
}

/**
 * Needs you's screen (`?view=waiting`, `&part=` one of its parts): everything waiting on the person, a part at a time
 * (decision 193), a change in a person menu reloading it. Pressing a part switches it in place, so nothing loads again.
 * A push opens it at its part and the thing itself (`&item=`, decision 202), which is scrolled to and edged for a
 * moment; a push tapped with the screen open already moves it to its part.
 */
export function NeedsYouScreen({ part = null }: { part?: NeedsPart | null } = {}) {
  const ctx = useOutreachContext();
  const waiting = useWaitingProps();
  const [asked, setAsked] = React.useState<NeedsPart | null>(part);
  React.useEffect(() => setAsked(part), [part]);
  const flash = useSettingFlash('item');
  return (
    <PersonMenuScope
      workspaceId={ctx.workspaceId}
      online={ctx.online}
      writesContacts={ctx.writesContacts}
      onChanged={waiting.onRetry}
    >
      <SettingFlashContext.Provider value={flash.value}>
        <WaitingBody {...waiting} parts={{ asked, onPick: setAsked }} scrollRef={flash.scrollRef} />
      </SettingFlashContext.Provider>
    </PersonMenuScope>
  );
}

/** What needs the person and what its buttons do: for its own screen, and Today's count (./hub.tsx). */
export function useWaitingProps(): React.ComponentProps<typeof WaitingBody> {
  const ctx = useOutreachContext();
  const phone = useOutreachWaiting(ctx.workspaceId, ctx.userId);
  const answer = useOutreachAnswer(
    async () =>
      serverPart(
        unwrap(
          await api.POST('/v1/queries/outreach.waiting', {
            body: { workspaceId: ctx.workspaceId },
          }),
        ),
      ),
    `waiting:${ctx.workspaceId}`,
    W.rows.waiting,
  );
  const ws = ctx.workspaceId;
  // One the copy brought since HandsFreeOS last answered: ask again for its chat or post, once for each new one, and
  // only with signal (coming back, the answer is asked again anyway).
  const unheard = unheardOf(phone, answer.data);
  const online = React.useRef(ctx.online);
  online.current = ctx.online;
  const reload = answer.reload;
  React.useEffect(() => {
    if (unheard && online.current) reload();
  }, [unheard, reload]);
  const askActions = useAskActions(null, answer.reload);
  // Autopilot's day's list (decision 151), first: with signal, and nothing while it's off.
  const autopilot = useOutreachAnswer(
    async () =>
      unwrap(
        await api.POST('/v1/queries/outreach.autopilot', {
          body: { workspaceId: ws },
        }),
      ),
    `autopilot:${ws}`,
    W.rows.waiting,
  );
  const reloadAutopilot = autopilot.reload;
  // Whoever the country setting isn't sure of waits here for a pick (decision 128).
  const unsure = useOutreachAnswer(
    async () =>
      unwrap(
        await api.POST('/v1/queries/outreach.countries.skipped', {
          body: { workspaceId: ws, list: 'unsure', page: 1 },
        }),
      ),
    `countries-unsure:${ws}`,
    W.rows.waiting,
  );
  return {
    phone,
    server: answer.data,
    serverError: answer.error,
    online: ctx.online,
    timeZone: ctx.timeZone,
    now: Date.now(),
    onRetry: answer.reload,
    onOk: async (send, text) => {
      try {
        await okSend(ws, send.sendId, text);
        toast.show(saidOf(ctx.online, okdWords(send), W.okdQueued));
      } catch (e) {
        failed(e);
      }
    },
    onSkip: async (send) => {
      try {
        await skipSend(ws, send.sendId);
        toast.show(
          saidOf(ctx.online, underAPost(send.kind) ? W.commentSkipped : W.skipped, W.skippedQueued),
        );
      } catch (e) {
        failed(e);
      }
    },
    onOkAll: async (sends) => {
      try {
        await okAll(ws, sends);
        // The Comments part's (decision 196) says comments; any other, messages, or both together.
        const named = new Set(sends.map((s) => s.sendId));
        const posts = phone.messages.filter((m) => underAPost(m.kind) && named.has(m.sendId));
        const said =
          posts.length && posts.length === sends.length
            ? W.okdComments(sends.length)
            : W.okdAll(sends.length, posts.length > 0);
        toast.show(saidOf(ctx.online, said, W.okdQueued));
      } catch (e) {
        failed(e);
      }
    },
    onClear: async (need, how) => {
      try {
        await clearNeed(ws, need.needId, how);
        toast.show(saidOf(ctx.online, needClearedWords(how, 'done'), W.queued));
        answer.reload();
      } catch (e) {
        failed(e);
      }
    },
    // Retry, and Retry all, on any step (decisions 132 and 145): with signal, as it reaches them again.
    onRetrySends: async (needIds) => {
      try {
        const { retried, passed } = (await retrySteps(ws, needIds)).output;
        toast.show(retriedWords(retried.length, passed));
        answer.reload();
      } catch (e) {
        failed(e);
      }
    },
    onLeave: async (request) => {
      try {
        await setAside(ws, request.profileId);
        toast.show(saidOf(ctx.online, W.left(request.name), W.queued));
        answer.reload();
      } catch (e) {
        failed(e);
      }
    },
    // Confirm and Delete (decision 136): the extension does it.
    onAnswer: async (request, said) => {
      try {
        await answerRequest(ws, request.profileId, said);
        const done = said === 'confirm' ? W.confirming(request.name) : W.deleting(request.name);
        toast.show(saidOf(ctx.online, done, W.queued));
        answer.reload();
      } catch (e) {
        failed(e);
      }
    },
    autopilot: autopilot.data ?? null,
    // OK, Not today and Put back on Autopilot's list: with signal, since the list comes from HandsFreeOS.
    onAutopilot: async (said, profileIds) => {
      try {
        const out = await answerAutopilot(ws, said, profileIds);
        if (said === 'ok' && !profileIds) toast.show(AUTOPILOT_WORDS.okdCount(out.output.changed));
        reloadAutopilot();
      } catch (e) {
        failed(e);
      }
    },
    // In your hands (decision 182): give them back, or keep them till the next time. With signal only.
    onHands: async (ask, letAi) => {
      try {
        if (letAi)
          await change('outreach.hands.give_back', {
            workspaceId: ws,
            profileIds: [ask.profileId],
            all: false,
            mine: false,
          });
        else await change('outreach.hands.keep', { workspaceId: ws, profileId: ask.profileId });
        toast.show(letAi ? HW.gaveBack(1) : HW.kept(ask.name));
        answer.reload();
      } catch (e) {
        failed(e);
      }
    },
    // How the phone hears of it is on General.
    onSettings: () => openSettingsPart(ws, 'general'),
    askActions,
    unsure: unsure.data?.total
      ? { count: unsure.data.total, onOpen: () => openOutreach(ws, 'countries', 'show=unsure') }
      : null,
  };
}

export function WaitingBody({
  phone,
  server,
  serverError,
  online,
  timeZone,
  now,
  onRetry,
  onOk,
  onSkip,
  onOkAll,
  onClear,
  onRetrySends,
  onLeave,
  onAnswer,
  onSettings,
  askActions,
  unsure = null,
  autopilot = null,
  onAutopilot,
  onHands,
  parts,
  scrollRef,
}: {
  phone: PhoneWaiting;
  server: WaitingFromServer | null;
  serverError: string | null;
  online: boolean;
  timeZone: string;
  now: number;
  onRetry: () => void;
  onOk: (send: PhoneSend, text?: string) => void;
  onSkip: (send: PhoneSend) => void;
  onOkAll: (sends: { sendId: string }[]) => void;
  onClear: (need: Need, how: NeedClear) => void;
  /** Retry one step handed over, or every one (null): a message a few minutes after the one before (decision 145). */
  onRetrySends?: (needIds: string[] | null) => void;
  onLeave: (request: Request) => void;
  /** Confirm or Delete on a request to decide (decision 136), where the extension answers them. */
  onAnswer?: (request: Request, answer: FriendAnswer) => void;
  onSettings: () => void;
  /** Carry on, Skip and Stop, on what the computer needs them for. */
  askActions?: AskActions;
  /** How many the country setting isn't sure of, and opening them: null when none wait. */
  unsure?: { readonly count: number; readonly onOpen: () => void } | null;
  /** Autopilot's day's list (decision 151), first while anyone waits, else a line at the bottom (decision 160): null while it's off, or with no word from HandsFreeOS. */
  autopilot?: AutopilotOutput | null;
  onAutopilot?: AutopilotAnswerOf;
  /** Let the AI take it, or Keep it mine, on an ask about someone in the person's hands (decision 182). */
  onHands?: (ask: HandsAsk, letAi: boolean) => void;
  /**
   * Needs you's parts (decision 193): the one asked for (null for the first with anything in it), and pressing one.
   * Left out, every part shows, one after another.
   */
  parts?: { readonly asked: NeedsPart | null; readonly onPick: (part: NeedsPart) => void };
  /** The screen's scrolling, for a push opening it at one thing (decision 202). */
  scrollRef?: React.Ref<ScrollView>;
}) {
  const [changing, setChanging] = React.useState<PhoneSend | null>(null);
  // The messages and the comments are a part each (decision 196), each with its own Approve all.
  const messages = phone.messages.filter((s) => !underAPost(s.kind));
  const comments = phone.messages.filter((s) => underAPost(s.kind));
  const allMessages = approveAllFromPhone(phone, 'messages');
  const allComments = approveAllFromPhone(phone, 'comments');
  // Approve all leaves forum answers, and says why.
  const answers = comments.filter(forumAnswer).length;
  // A comment Approve all takes, on a network whose comments-only hold is on: the hold's note says what it is.
  const held = server ? commentHoldShown(comments, server.commentHolds) : false;
  const count =
    phone.kinds.reply.count +
    phone.kinds.message.count +
    (server
      ? server.kinds.ask.count +
        server.kinds.need.count +
        server.kinds.request.count +
        (server.hands?.length ?? 0)
      : 0);
  // Each part's count, from the phone's copy and, with signal, HandsFreeOS's answer: a part it hasn't heard of shows
  // only while it's open.
  const counts = needsCountsOf({
    kinds: {
      reply: phone.kinds.reply,
      message: phone.kinds.message,
      ...(server ? server.kinds : {}),
    },
    comments: phone.comments,
    ...(server ? { hands: server.hands?.length ?? 0 } : {}),
    autopilot: autopilotWaitingOf(autopilot),
    ...(unsure ? { unsure: unsure.count } : {}),
  });
  const open = parts ? needsPartOpen(parts.asked, counts) : null;
  const shows = (p: NeedsPart) => !parts || open === p;
  const shownParts = parts ? needsPartsShown(open, counts) : [];
  const emptied = open !== null && !(counts[open] ?? 0);
  const sendRow = (send: PhoneSend) => (
    <FlashItem key={send.sendId} ids={send.sendId}>
      <SendCard
        send={send}
        recent={server?.recent.get(send.sendId) ?? []}
        post={server?.posts?.get(send.sendId) ?? null}
        now={now}
        onOk={() => onOk(send)}
        onChange={() => setChanging(send)}
        onSkip={() => onSkip(send)}
      />
    </FlashItem>
  );
  return (
    <Screen
      title={W.rows.waiting}
      subtitle={server ? waitingWords(count) : W.waitingMore(count)}
      leading="back"
      testID="outreach-waiting"
      scrollRef={scrollRef}
      header={
        parts && shownParts.length ? (
          <PartsRow<NeedsPart>
            label={PAGE_PART_WORDS.needsLabel}
            parts={shownParts.map((p) => ({
              key: p,
              label: NEEDS_PARTS[p],
              count: counts[p] ?? 0,
              on: p === open,
            }))}
            onPick={parts.onPick}
            testIDOf={(p) => `needs-part-${p}`}
          />
        ) : undefined
      }
    >
      {!online ? (
        <Card className="px-4 py-3" testID="waiting-offline">
          <Note>{W.waitingOffline}</Note>
        </Card>
      ) : null}

      {autopilot && onAutopilot && shows('autopilot') ? (
        <AutopilotList list={autopilot} online={online} onAnswer={onAutopilot} place="top" />
      ) : null}

      {server?.asks.length && askActions && shows('ask') ? (
        <Group
          title={WAITING_KINDS.ask}
          count={server.kinds.ask.count}
          shown={server.asks.length}
          kind="ask"
          testID="waiting-ask"
        >
          {server.asks.map((ask) => (
            <FlashItem key={ask.askId} ids={ask.askId}>
              <AskLine
                asks={{ timezone: timeZone, computer: null, now: new Date(now).toISOString() }}
                ask={ask}
                actions={askActions}
                named
              />
            </FlashItem>
          ))}
        </Group>
      ) : null}

      {server?.hands?.length && onHands && shows('hands') ? (
        <View className="gap-2" testID="waiting-hands">
          <Text className="px-1 text-[15px] font-semibold">
            {HW.asksTitle}{' '}
            <Text className="text-text-3">· {server.hands.length.toLocaleString('en-US')}</Text>
          </Text>
          {server.hands.map((ask) => (
            <FlashItem key={ask.profileId} ids={ask.profileId}>
              <HandsAskCard ask={ask} online={online} onHands={onHands} />
            </FlashItem>
          ))}
        </View>
      ) : null}

      {phone.replies.length && shows('reply') ? (
        <Group
          title={WAITING_KINDS.reply}
          count={phone.kinds.reply.count}
          shown={phone.replies.length}
          kind="reply"
          note={W.repliesNote}
          testID="waiting-reply"
        >
          {phone.replies.map(sendRow)}
        </Group>
      ) : null}

      {messages.length && shows('message') ? (
        <Group
          title={WAITING_KINDS.message}
          count={counts.message ?? messages.length}
          shown={messages.length}
          kind="message"
          note={server?.wheels.on ? wheelsWords(server.wheels) : null}
          testID="waiting-message"
          action={
            allMessages.length >= 2 ? (
              <Button
                size="md"
                icon={CheckCheck}
                onPress={() => onOkAll(allMessages)}
                testID="waiting-approve-all"
              >
                {approveAllWords(allMessages.length)}
              </Button>
            ) : null
          }
        >
          {messages.map(sendRow)}
        </Group>
      ) : null}

      {comments.length && shows('comment') ? (
        <Group
          title={COMMENTS_TITLE}
          count={counts.comment ?? comments.length}
          shown={comments.length}
          kind="message"
          note={
            [
              held ? COMMENT_HOLD_WORDS : null,
              allComments.length >= 2 && answers ? forumAnswersLeftWords(answers) : null,
            ]
              .filter(Boolean)
              .join(' ') || null
          }
          testID="waiting-comments"
          action={
            allComments.length >= 2 ? (
              <Button
                size="md"
                icon={CheckCheck}
                onPress={() => onOkAll(allComments)}
                testID="waiting-approve-comments"
              >
                {approveCommentsWords(allComments.length)}
              </Button>
            ) : null
          }
        >
          {comments.map(sendRow)}
        </Group>
      ) : null}

      {server ? (
        <>
          {server.needs.length && shows('need') ? (
            <Group
              title={WAITING_KINDS.need}
              count={server.kinds.need.count}
              shown={server.needs.length}
              kind="need"
              testID="waiting-need"
              action={
                onRetrySends && server.needs.filter(needRetryable).length >= 2 ? (
                  <Button
                    size="md"
                    variant="ghost"
                    icon={RotateCcw}
                    onPress={() => onRetrySends(null)}
                    testID="waiting-retry-all"
                  >
                    {NEED_RETRY.all}
                  </Button>
                ) : null
              }
            >
              {server.needs.map((need) => (
                <FlashItem key={need.needId} ids={need.needId}>
                  <NeedCard
                    need={need}
                    when={seenWords(need.seenAt, timeZone, now)}
                    onClear={(how) => onClear(need, how)}
                    onRetry={
                      onRetrySends && needRetryable(need)
                        ? () => onRetrySends([need.needId])
                        : undefined
                    }
                  />
                </FlashItem>
              ))}
            </Group>
          ) : null}
          {server.requests.length && shows('request') ? (
            <Group
              title={WAITING_KINDS.request}
              count={server.kinds.request.count}
              shown={server.requests.length}
              kind="request"
              testID="waiting-request"
            >
              {server.requests.map((request) => (
                <FlashItem key={request.profileId} ids={request.profileId}>
                  <RequestCard
                    request={request}
                    when={seenWords(request.since, timeZone, now)}
                    onLeave={() => onLeave(request)}
                    onAnswer={onAnswer ? (said) => onAnswer(request, said) : undefined}
                  />
                </FlashItem>
              ))}
            </Group>
          ) : null}
        </>
      ) : online && serverError ? (
        <NeedsSignal words={serverError} onRetry={onRetry} testID="waiting-server-error" />
      ) : null}

      {unsure && shows('unsure') ? (
        <Card className="gap-1.5 px-4 py-3.5" testID="waiting-country-unsure">
          <Text className="text-[15px] font-semibold">{CW.unsureTitle}</Text>
          <Note>{`${CW.unsureNote} ${CW.unsureCount(unsure.count)}`}</Note>
          <Button
            variant="secondary"
            size="sm"
            className="self-start"
            onPress={unsure.onOpen}
            testID="waiting-country-unsure-open"
          >
            {CW.unsureOpen}
          </Button>
        </Card>
      ) : null}

      {count === 0 && (server || !online) ? (
        <Card className="gap-1.5 px-5 py-6" testID="waiting-empty">
          {/* With no word from HandsFreeOS, only the phone's messages are known: steps and requests may wait. */}
          <Text className="text-[16px] font-semibold">
            {server ? W.emptyTitle : W.waitingMore(0)}
          </Text>
          <Note>{W.emptyBody}</Note>
        </Card>
      ) : null}

      {emptied && count > 0 ? (
        <Card className="px-5 py-6" testID="waiting-part-empty">
          <Note>{PAGE_PART_WORDS.needsPartEmpty}</Note>
        </Card>
      ) : null}

      {/* Once nothing on Autopilot's list waits, it's one line here, at the bottom (decision 160). */}
      {autopilot && onAutopilot ? (
        <AutopilotList list={autopilot} online={online} onAnswer={onAutopilot} place="bottom" />
      ) : null}

      {server ? (
        <Card className="gap-2 px-4 py-3.5" testID="waiting-hear">
          <Text className="text-[15px] font-semibold">{W.hearTitle}</Text>
          <Note>{W.hearOfIt(server.pushes)}</Note>
          <Button
            variant="ghost"
            size="sm"
            className="self-start"
            onPress={onSettings}
            testID="waiting-settings"
          >
            {W.changeInSettings}
          </Button>
        </Card>
      ) : null}

      <ChangeSheet
        send={changing}
        onClose={() => setChanging(null)}
        onOk={(send, text) => {
          setChanging(null);
          onOk(send, text);
        }}
      />
    </Screen>
  );
}

/** An ask about someone in the person's hands (decision 182): what happened, and the two answers. */
function HandsAskCard({
  ask,
  online,
  onHands,
}: {
  ask: HandsAsk;
  online: boolean;
  onHands: (ask: HandsAsk, letAi: boolean) => void;
}) {
  return (
    <Card className="gap-2.5 px-4 py-3.5" testID="waiting-hands-ask">
      <View className="flex-row flex-wrap items-center gap-2">
        <PersonName
          who={{
            profileId: ask.profileId,
            name: ask.name,
            url: ask.url,
            platform: ask.platform,
            threadKey: ask.threadKey,
            personId: ask.personId,
          }}
        />
        <NetworkName platform={ask.platform} />
      </View>
      <Text className="text-[14px]">{HW.askTitle(ask.why, ask.name)}</Text>
      {ask.theirs ? (
        <Text className="rounded-control bg-card-2 px-3 py-2 text-[13px] text-text-2">
          “{ask.theirs}”
        </Text>
      ) : null}
      <Note>{HW.askBody(ask.why)}</Note>
      <View className="flex-row flex-wrap gap-2">
        <Button
          size="md"
          disabled={!online}
          onPress={() => onHands(ask, true)}
          testID="waiting-hands-let-ai"
        >
          {HW.letAi}
        </Button>
        <Button
          size="md"
          variant="secondary"
          disabled={!online}
          onPress={() => onHands(ask, false)}
          testID="waiting-hands-keep"
        >
          {HW.keepMine}
        </Button>
      </View>
    </Card>
  );
}

function Group({
  title,
  count,
  shown,
  kind,
  note,
  action,
  children,
  testID,
}: {
  title: string;
  count: number;
  shown: number;
  kind: 'ask' | 'reply' | 'message' | 'need' | 'request';
  note?: string | null;
  action?: React.ReactNode;
  children: React.ReactNode;
  testID: string;
}) {
  return (
    <View className="gap-2" testID={testID}>
      <View className="gap-1 px-1">
        <Text className="text-[15px] font-semibold">
          {title} <Text className="text-text-3">· {count.toLocaleString('en-US')}</Text>
        </Text>
        {note ? <Note>{note}</Note> : null}
      </View>
      {action}
      {children}
      {shown < count ? <Note>{moreWords(kind, count - shown)}</Note> : null}
    </View>
  );
}

function SendCard({
  send,
  recent,
  post,
  now,
  onOk,
  onChange,
  onSkip,
}: {
  send: PhoneSend;
  /** The chat so far, oldest first. */
  recent: readonly RecentMessage[];
  /** A comment's post, with signal (decision 92): null without, or for a message. */
  post: CommentPost | null;
  now: number;
  onOk: () => void;
  onChange: () => void;
  onSkip: () => void;
}) {
  // Each on its own network, as its profile's link says (the phone's copy keeps no more).
  const platform = networkOfUrl(send.profileUrl);
  const comment = underAPost(send.kind);
  const open = comment
    ? (post?.postUrl ?? send.profileUrl)
    : (chatUrlOn(platform, send.threadKey) ?? send.profileUrl);
  const why = oneByOneWords(send);
  return (
    <Card className="gap-2.5 px-4 py-3.5" testID={comment ? 'waiting-comment' : 'waiting-send'}>
      <View className="flex-row flex-wrap items-center gap-2">
        <PersonName
          who={{
            profileId: send.profileId,
            name: send.name,
            url: send.profileUrl,
            platform,
            threadKey: send.threadKey,
          }}
        />
        <NetworkName platform={platform} />
        {comment ? null : (
          <Text className="text-[12.5px] text-text-3">{todayKindsOn(platform)[send.kind]}</Text>
        )}
        {send.handedOver ? (
          <Badge variant="pending">
            <Text>{W.handedOver}</Text>
          </Badge>
        ) : null}
      </View>
      {comment ? (
        // "Comment on Dana Reyes’s post", then the post's first words above the comment (decision 92).
        <Text className="text-[14.5px] leading-[21px]" testID="waiting-comment-title">
          {commentTitle(send.name, send.kind)}
        </Text>
      ) : null}
      {comment && post?.post ? (
        // More shows the whole post when it's cut short (decision 141).
        <PostQuote
          post={post.post}
          whole={post.postWhole}
          className="border-l-2 border-border pl-3 text-[13.5px] leading-[19px] text-text-2"
          testID="waiting-comment-post"
        />
      ) : null}
      {recent.length ? (
        <View className="gap-1">
          <Note>{RECENT_WORDS.title}</Note>
          <ChatBubbles
            bubbles={recentBubbles(recent, now)}
            label={RECENT_WORDS.title}
            testID="waiting-chat-so-far"
          />
        </View>
      ) : null}
      {comment ? <Note>{W.yourComment}</Note> : null}
      <Text
        selectable
        className="rounded-control bg-card-2 px-3 py-2 text-[14.5px] leading-[21px]"
        testID="waiting-send-text"
      >
        {send.text}
      </Text>
      {why ? <Note>{why}</Note> : null}
      <View className="flex-row flex-wrap gap-2">
        <Button size="md" icon={Check} onPress={onOk} testID="waiting-ok">
          {W.ok}
        </Button>
        <Button
          size="md"
          variant="secondary"
          icon={Pencil}
          onPress={onChange}
          testID="waiting-change"
        >
          {W.change}
        </Button>
        <Button size="md" variant="ghost" icon={X} onPress={onSkip} testID="waiting-skip">
          {W.skip}
        </Button>
        {open ? (
          <Button
            size="md"
            variant="ghost"
            icon={ExternalLink}
            onPress={() => openOutside(open)}
            testID="waiting-open"
          >
            {comment && post?.postUrl
              ? TOUCHED_POSTS_WORDS.openPost
              : !comment && send.threadKey
                ? openChatWords(platform)
                : openPageWords(platform)}
          </Button>
        ) : null}
      </View>
    </Card>
  );
}

/** Change a message before the OK: the words, then OK and send. */
function ChangeSheet({
  send,
  onClose,
  onOk,
}: {
  send: PhoneSend | null;
  onClose: () => void;
  onOk: (send: PhoneSend, text: string) => void;
}) {
  const [text, setText] = React.useState('');
  const [problem, setProblem] = React.useState<string | null>(null);
  // The sheet stands on the keyboard, so the words being changed stay in view (the owner's report, 29 Oct 2026).
  React.useEffect(() => {
    if (send) setText(send.text);
    setProblem(null);
  }, [send]);
  const trimmed = text.trim();
  // Checked here, so a message HandsFreeOS would refuse never leaves the list to wait on the phone.
  const ok = () => {
    if (!send) return;
    const checked = SendText.safeParse(text);
    if (checked.success) onOk(send, checked.data);
    else setProblem(checked.error.issues[0]?.message ?? null);
  };
  return (
    <Sheet
      open={send !== null}
      onClose={onClose}
      title={
        send
          ? underAPost(send.kind)
            ? commentTitle(send.name, send.kind)
            : W.changeTitle(send.name)
          : undefined
      }
      description={W.changeHelp}
      testID="waiting-change-sheet"
    >
      <View className="gap-3">
        <Input
          value={text}
          onChangeText={(t) => {
            setText(t);
            setProblem(null);
          }}
          multiline
          autoFocus
          className="h-40 py-3"
          testID="waiting-change-text"
        />
        {problem ? (
          <Text className="text-[13px] leading-[18px] text-danger" testID="waiting-change-problem">
            {problem}
          </Text>
        ) : null}
        <Button disabled={!trimmed} onPress={ok} testID="waiting-change-ok">
          {send && underAPost(send.kind) ? W.ok : W.okChanged}
        </Button>
      </View>
    </Sheet>
  );
}

function NeedCard({
  need,
  when,
  onClear,
  onRetry,
}: {
  need: Need;
  when: string;
  onClear: (how: NeedClear) => void;
  /** Retry, on a step that can be tried again (decisions 132 and 145). */
  onRetry?: () => void;
}) {
  // Its profile's network, as HandsFreeOS says: its words, its label and its links are that network's.
  const platform = networkOfWaiting({ kind: 'need', need });
  const messenger = need.step === 'message' ? chatUrlOn(platform, need.threadKey) : null;
  // Only an address on a network the add-on knows opens: their page there, the post, or the chat.
  const page = need.url && networkOfLink(need.url) ? need.url : null;
  const why = needWhyWords(need.why);
  // HandsFreeOS staff only: the page the extension saw, and what the AI helper found (decision 142).
  const staffSees = staffCan(
    useKeptStaff(useBusinessIfAny()?.userId ?? ''),
    'platform.health.read',
  );
  return (
    <Card className="gap-2 px-4 py-3.5" testID="waiting-need-item">
      {/* The name on its own, so it can be a button with its own target; the step under it says it in words. */}
      <View className="flex-row flex-wrap items-center gap-2">
        <PersonName
          who={{
            profileId: need.profileId,
            name: need.name,
            // Their page: a comment's or a like's address is the post, and a message's may be the chat.
            url: needPageOf(need),
            platform,
            threadKey: need.threadKey,
          }}
        />
        <NetworkName platform={platform} />
      </View>
      <Text className="text-[14.5px] leading-[21px]" testID="waiting-need-title">
        {needTitle(need.step, need.name, platform)}
      </Text>
      <Note>{[why, when].filter(Boolean).join(' · ')}</Note>
      {need.text ? (
        <Text
          selectable
          className="rounded-control bg-card-2 px-3 py-2 text-[14px] leading-[20px]"
          testID="waiting-need-text"
        >
          {need.text}
        </Text>
      ) : null}
      <View className="flex-row flex-wrap gap-2">
        {onRetry ? (
          <Button
            size="md"
            variant="secondary"
            icon={RotateCcw}
            onPress={onRetry}
            testID="waiting-need-retry"
          >
            {NEED_RETRY.one}
          </Button>
        ) : null}
        <Button size="md" icon={Check} onPress={() => onClear('done')} testID="waiting-need-done">
          {NEED_CLEARS.done}
        </Button>
        <Button
          size="md"
          variant="ghost"
          icon={X}
          onPress={() => onClear('dismissed')}
          testID="waiting-need-dismiss"
        >
          {NEED_CLEARS.dismissed}
        </Button>
        {messenger || page ? (
          <Button
            size="md"
            variant="ghost"
            icon={ExternalLink}
            onPress={() => openOutside(messenger ?? page)}
            testID="waiting-need-open"
          >
            {messenger ? openChatWords(platform) : openPageWords(platform)}
          </Button>
        ) : null}
        {need.reportId && staffSees ? (
          <Button
            size="md"
            variant="ghost"
            onPress={() =>
              router.push(
                `/app/admin/problems?report=${encodeURIComponent(need.reportId!)}` as Href,
              )
            }
            testID="waiting-need-report"
          >
            {NEED_REPORT_WORDS}
          </Button>
        ) : null}
      </View>
    </Card>
  );
}

function RequestCard({
  request,
  when,
  onLeave,
  onAnswer,
}: {
  request: Request;
  when: string;
  onLeave: () => void;
  onAnswer?: (answer: FriendAnswer) => void;
}) {
  const platform = networkOfUrl(request.url);
  // Confirm and Delete where the extension answers requests (decision 136): what the AI says stands out.
  const answers = onAnswer && answersRequests(platform) ? onAnswer : null;
  return (
    <Card className="gap-2 px-4 py-3.5" testID="waiting-request-item">
      <View className="flex-row flex-wrap items-center gap-2">
        <PersonName
          who={{ profileId: request.profileId, name: request.name, url: request.url, platform }}
        />
        <NetworkName platform={platform} />
      </View>
      <Note>{W.asked(when, request.mutualFriends)}</Note>
      {request.why.length ? <Note>{request.why.join(' · ')}</Note> : null}
      <View className="flex-row flex-wrap gap-2">
        <Button
          size="md"
          variant="secondary"
          icon={ExternalLink}
          onPress={() => openOutside(request.url)}
          testID="waiting-request-open"
        >
          {openPageWords(platform)}
        </Button>
        {answers
          ? (['confirm', 'delete'] as const).map((said) => (
              <Button
                key={said}
                size="md"
                variant={request.said === said ? 'secondary' : 'ghost'}
                icon={said === 'confirm' ? Check : Trash}
                onPress={() => answers(said)}
                testID={`waiting-request-${said}`}
              >
                {said === 'confirm' ? W.confirmRequest : W.deleteRequest}
              </Button>
            ))
          : null}
        <Button size="md" variant="ghost" icon={X} onPress={onLeave} testID="waiting-request-leave">
          {W.leaveIt}
        </Button>
      </View>
    </Card>
  );
}
