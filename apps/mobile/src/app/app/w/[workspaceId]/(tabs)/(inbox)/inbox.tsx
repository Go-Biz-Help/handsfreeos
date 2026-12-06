import {
  ADDRESS_MENU_WORDS,
  boxLabel,
  BULK_WORDS,
  CALL_RINGS_WORDS,
  CONVERSATION_ACTIONS,
  CONVERSATION_DONE,
  COMPOSE_WORDS,
  holds,
  INBOX_SHOW_NOTES,
  INBOX_STATUS_HOME,
  inboxEmptyWords,
  INBOX_SHOW_LABELS,
  inboxShowOf,
  inboxShowPick,
  MAIL_FOLDER_WORDS,
  NEEDS_PERSON,
  OTHER_STATUSES_WORDS,
  ROW_MENU_WORDS,
  rowName,
  searchesOtherStatuses,
  unreadFilterLabel,
  type InboxBoxKey,
  type InboxShowKey,
  type InboxStatus,
} from '@hfos/core';
import { router, useIsFocused, type Href } from 'expo-router';
import * as React from 'react';
import { FlatList, Pressable, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ConversationPane } from '@/app/app/w/[workspaceId]/inbox/[conversationId]';

import { hasCallingKit } from '@/calls/kit';
import { useAiColors } from '@/components/drafts';
import {
  Archive,
  CheckCheck,
  CircleCheck,
  Folder,
  Grip,
  Inbox as InboxIcon,
  Mail,
  RotateCcw,
  Search,
  Sparkles,
  SquarePen,
  UserRound,
  X,
} from '@/components/icons';
import { AddressPicker } from '@/components/inbox/address-picker';
import { ConversationRow } from '@/components/inbox/conversation-row';
import { MoveToFolderSheet } from '@/components/inbox/folder-sheet';
import { useActionsSheet, type SheetAction } from '@/components/ui/actions-sheet';
import { Button } from '@/components/ui/button';
import { SwipeRow, type SwipeAction } from '@/components/ui/swipe-row';
import { conversationActions, moveToFolder } from '@/inbox/actions';
import { usePhoneDraftIds } from '@/inbox/drafts';
import { NewMessageSheet } from '@/components/inbox/new-message-sheet';
import { PHONE_SHOW, ShowPicker } from '@/components/inbox/show-picker';
import { businessHref, useBusiness } from '@/components/shell/business-context';
import type { ColumnAction, ColumnChoice } from '@/components/shell/duo-header';
import { Screen, useAppleBar } from '@/components/shell/screen';
import { SplitPanes } from '@/components/shell/split-panes';
import { FilterChip } from '@/components/ui/filter-chip';
import { Icon } from '@/components/ui/icon';
import { Input } from '@/components/ui/input';
import { Segmented } from '@/components/ui/segmented';
import { Text } from '@/components/ui/text';
import {
  useBusinessSettings,
  useInboxAddresses,
  useInboxList,
  useNow,
  useTeammate,
  type InboxItem,
} from '@/inbox/use-inbox';
import { useTwoPanes } from '@/lib/duo';
import { SearchEverythingRow } from '@/search/rows';

/** An Inbox that can't draw shows why, and the other tabs still work. */
export { ScreenError as ErrorBoundary } from '@/components/shell/screen-error';

/** A row of the list: a customer, or the line before a search's other statuses, or what's above it when nothing came first. */
type Entry = InboxItem | { readonly kind: 'heading' | 'none' };

/**
 * Inbox (the canvas's "The list"): Mine, Unassigned and All with their counts; one chip for what it shows (All, where
 * it starts, Open, Snoozed, Closed, Other mail or Spam, M19); Unread; the AI teammate's boxes; and the conversations,
 * newest first, read from the phone's copy with this phone's own changes over them. A search on one status lists that
 * status's matches, then the other statuses' under a line (Chris, 2026-12-02), as the web does. The list is
 * virtualized: only the rows on screen are drawn. Its box filters conversations, and ends the list with Search
 * everything for what was typed.
 *
 * The person's own mail is in the list beside the team's, each thread of theirs marked "Only you" (in Mine and All,
 * Other mail and Spam). It has no page of its own (Chris, 2026-11-11), as on the web.
 *
 * New message, in the top bar, texts or emails anyone, whether or not they've written before (2026-11-22), as the
 * web's does. Keypad beside it calls any number from the business number (app 1.0.1 and later, 30 Nov 2026). Neither
 * while viewing as a teammate, when nothing is changed.
 *
 * On the iPhone Duo's inner screen (src/lib/duo.ts) the conversation picked opens beside the list rather than over it,
 * as the design board has it: held sideways the list ends at the fold. Folded shut, it opens over the list again.
 */
export default function Inbox() {
  const { business, me, viewing } = useBusiness();
  const mayCompose = !viewing && holds(business, 'inbox.use');
  const [composing, setComposing] = React.useState(false);
  const [box, setBox] = React.useState<InboxBoxKey>('all');
  const [status, setStatus] = React.useState<InboxStatus>(INBOX_STATUS_HOME);
  const [unread, setUnread] = React.useState(false);
  // One of the business's folders (2 Dec 2026, "Like Gmail"), or one of its addresses (1 Dec): either narrows the list.
  const [folderId, setFolderId] = React.useState<string | null>(null);
  const [address, setAddress] = React.useState<string | null>(null);
  // The row whose Move to folder is open: every lane of it, and the folder it's in.
  const [moving, setMoving] = React.useState<{ ids: string[]; current: string | null } | null>(
    null,
  );
  const [typed, setTyped] = React.useState('');
  const [q, setQ] = React.useState('');
  React.useEffect(() => {
    const timer = setTimeout(() => setQ(typed.trim()), 300);
    return () => clearTimeout(timer);
  }, [typed]);
  const filter = React.useMemo(
    () => ({
      box,
      status,
      q,
      unread,
      ...(folderId ? { folderId } : {}),
      ...(address ? { address } : {}),
    }),
    [box, status, q, unread, folderId, address],
  );
  const { items, others, counts, folders, loading } = useInboxList(filter);
  const addresses = useInboxAddresses();
  const folder = folderId ? (folders.find((f) => f.id === folderId) ?? null) : null;
  // A folder taken away elsewhere: back to the Inbox.
  React.useEffect(() => {
    if (folderId && !loading && !folders.some((f) => f.id === folderId)) setFolderId(null);
  }, [folderId, folders, loading]);
  // The first part, then the other statuses under their line; a line above that when nothing came first.
  const entries = React.useMemo<readonly Entry[]>(
    () =>
      others.length && searchesOtherStatuses(box, status, q)
        ? [
            ...(items.length ? items : [{ kind: 'none' as const }]),
            { kind: 'heading' as const },
            ...others,
          ]
        : items,
    [items, others, box, status, q],
  );
  const { timeZone } = useBusinessSettings();
  const teammate = useTeammate();
  const now = useNow();
  const ai = useAiColors();
  const twoPanes = useTwoPanes();
  // On the iPhone Duo the filters are one Filter button in the column down the edge, not rows on the page.
  const appleBar = useAppleBar();
  // The conversation open beside the list, on the Duo's inner screen.
  const [picked, setPicked] = React.useState<{ id: string; lanes?: string } | null>(null);
  const push = React.useCallback(
    (id: string) => router.push(businessHref(business.id, `inbox/${id}`) as Href),
    [business.id],
  );
  const open = React.useCallback(
    (id: string) => (twoPanes ? setPicked({ id }) : push(id)),
    [twoPanes, push],
  );
  // Folded shut with one open beside the list: it stays open, over the list, as on any phone.
  const focused = useIsFocused();
  const wasTwoPanes = React.useRef(twoPanes);
  React.useEffect(() => {
    if (wasTwoPanes.current && !twoPanes && picked && focused) {
      push(picked.id);
      setPicked(null);
    }
    wasTwoPanes.current = twoPanes;
  }, [twoPanes, picked, focused, push]);
  const showTeammateBoxes = !!teammate || counts.needsPerson > 0 || counts.ai > 0;
  // Nothing to the address picked says so, with a way to put every address back, as the web does.
  const addressEmpty = !folderId && !!address && !q && !unread;
  const empty =
    folderId && !q && !unread
      ? { title: MAIL_FOLDER_WORDS.emptyTitle, body: MAIL_FOLDER_WORDS.emptyBodyPhone }
      : addressEmpty && address
        ? ADDRESS_MENU_WORDS.empty(address)
        : inboxEmptyWords(box, status, q, teammate?.name ?? 'The AI teammate', unread);
  const segmentBox = box === 'mine' || box === 'unassigned' ? box : 'all';
  // The counts are open conversations in the three boxes and Other mail; anywhere else the chip has no number. All
  // shows them too: new mail opens a snoozed or closed conversation again, so what's unread is nearly always open. A
  // folder says how many of its customers have something unread.
  const unreadCount = folder
    ? folder.unread
    : status !== 'open' && status !== 'all'
      ? null
      : box === 'mine' || box === 'unassigned' || box === 'all'
        ? counts.unread[box]
        : box === 'other'
          ? counts.mail.other
          : null;
  const show = inboxShowOf(box, status);
  const pickShow = (key: InboxShowKey) => {
    const next = inboxShowPick(key, box, 'all');
    setFolderId(null);
    setBox(next.box);
    setStatus(next.status);
  };
  const pickBox = (next: 'mine' | 'unassigned' | 'all') => {
    setFolderId(null);
    setBox(next);
  };

  // Replies started and not sent (1 Dec 2026): a Draft tag on their rows.
  const myDrafts = usePhoneDraftIds(me.user.id, business.id);

  // Swipe a row to close it (or open it again) or to mark it read or unread, and long-press it for both, without
  // opening it (1 Dec 2026, app 1.0.3). Not in a teammate's view: a view is for seeing.
  const actionsSheet = useActionsSheet('conversation-actions');
  const showActions = actionsSheet.show;
  const canAct = !viewing && holds(business, 'inbox.use');
  const rowActions = React.useCallback(
    (c: InboxItem['conversation']) => {
      const act = conversationActions({
        workspaceId: business.id,
        conversationId: c.id,
        myUserId: me.user.id,
      });
      const unread = (c.unreadTotal ?? c.unreadCount) > 0;
      const read: SwipeAction = unread
        ? {
            key: 'read',
            label: BULK_WORDS.markRead,
            icon: CheckCheck,
            tone: 'accent',
            onSwipe: () => void act.markRead(),
          }
        : {
            key: 'unread',
            label: BULK_WORDS.markUnread,
            icon: Mail,
            tone: 'accent',
            onSwipe: () => void act.markUnread(),
          };
      const close: SwipeAction =
        c.status === 'closed'
          ? {
              key: 'reopen',
              label: ROW_MENU_WORDS.reopen,
              icon: RotateCcw,
              tone: 'accent',
              onSwipe: () => void act.reopen(),
            }
          : {
              key: 'close',
              label: BULK_WORDS.close,
              icon: CircleCheck,
              tone: 'success',
              onSwipe: () => void act.close(CONVERSATION_DONE.closedShort),
            };
      return { read, close };
    },
    [business.id, me.user.id],
  );
  const longPress = React.useCallback(
    (c: InboxItem['conversation']) => {
      const { read, close } = rowActions(c);
      const asSheet = (a: SwipeAction): SheetAction => ({
        key: a.key,
        label: a.label,
        icon: a.icon,
        onPress: a.onSwipe,
      });
      const ids = (c.lanes ?? [c]).map((l) => l.id);
      const act = conversationActions({
        workspaceId: business.id,
        conversationId: c.id,
        myUserId: me.user.id,
      });
      showActions(rowName(c), [
        { key: 'open', label: ROW_MENU_WORDS.open, onPress: () => open(c.id) },
        asSheet(read),
        asSheet(close),
        {
          key: 'folder',
          label: MAIL_FOLDER_WORDS.moveTo,
          icon: Folder,
          onPress: () => setMoving({ ids, current: c.mailFolder?.id ?? null }),
        },
        ...(c.mailFolder
          ? [
              {
                key: 'to-inbox',
                label: MAIL_FOLDER_WORDS.moveToInbox,
                icon: InboxIcon,
                onPress: () => void moveToFolder(business.id, ids, null),
              },
            ]
          : []),
        {
          key: 'archive',
          label: CONVERSATION_ACTIONS.archiveButton,
          icon: Archive,
          onPress: () => void act.archive(),
        },
      ]);
    },
    [rowActions, showActions, open, business.id, me.user.id],
  );

  const renderItem = React.useCallback(
    ({ item }: { item: Entry }) => {
      if (!('conversation' in item)) {
        if (status === 'all') return null;
        return item.kind === 'heading' ? (
          <View
            className="flex-row items-center gap-3 px-3.5 pb-1.5 pt-4"
            accessibilityRole="header"
            testID="inbox-other-statuses"
          >
            <Text className="text-[12px] font-semibold uppercase tracking-[0.5px] text-text-3">
              {OTHER_STATUSES_WORDS.heading(status)}
            </Text>
            <View className="h-px flex-1 bg-border" />
          </View>
        ) : (
          <Text className="px-3.5 pb-1 pt-3 text-[14px] text-text-2" testID="inbox-none-in-status">
            {OTHER_STATUSES_WORDS.none(status, q)}
          </Text>
        );
      }
      const row = (
        <ConversationRow
          c={item.conversation}
          myUserId={me.user.id}
          waitThreshold={counts.waitingThresholdMinutes}
          timeZone={timeZone}
          draftWaiting={item.draftWaiting}
          hasDraft={myDrafts.has(item.conversation.id)}
          folderShown={folderId}
          now={now}
          onPress={open}
          onLongPress={canAct ? () => longPress(item.conversation) : undefined}
          picked={twoPanes && picked?.id === item.conversation.id}
        />
      );
      if (!canAct) return row;
      const { read, close } = rowActions(item.conversation);
      return (
        <SwipeRow left={read} right={close} testID={`conversation-swipe-${item.conversation.id}`}>
          {row}
        </SwipeRow>
      );
    },
    [
      me.user.id,
      counts.waitingThresholdMinutes,
      timeZone,
      folderId,
      now,
      open,
      myDrafts,
      canAct,
      rowActions,
      longPress,
      status,
      q,
      twoPanes,
      picked,
    ],
  );

  const actions = mayCompose
    ? [
        ...(hasCallingKit()
          ? [
              {
                label: CALL_RINGS_WORDS.app.dial.title,
                icon: Grip,
                sf: 'circle.grid.3x3' as const,
                onPress: () => router.push(businessHref(business.id, 'dial') as Href),
                testID: 'inbox-dial',
              },
            ]
          : []),
        {
          label: COMPOSE_WORDS.button,
          icon: SquarePen,
          sf: 'square.and.pencil' as const,
          onPress: () => setComposing(true),
          testID: 'inbox-new',
        },
      ]
    : undefined;

  // The Duo's Filter button: the same choices as the rows it stands for, each group a part of its menu.
  const addressList = address && !addresses.includes(address) ? [...addresses, address] : addresses;
  const filterChoices: ColumnChoice[] = [
    {
      label: 'Whose conversations',
      group: (['mine', 'unassigned', 'all'] as const).map((v) => ({
        label: boxLabel(v, counts.open[v]),
        on: !folderId && segmentBox === v,
        onPress: () => pickBox(v),
      })),
    },
    {
      label: 'Show',
      group: [
        ...PHONE_SHOW.map((key) => {
          const count = key === 'other' ? counts.mail.other : key === 'spam' ? counts.mail.spam : 0;
          const on = !folderId && key === show;
          return {
            label: count > 0 ? `${INBOX_SHOW_LABELS[key]} · ${count}` : INBOX_SHOW_LABELS[key],
            on,
            onPress: () => {
              if (!on) pickShow(key);
            },
          };
        }),
        ...folders.map((f) => ({
          label: f.name,
          sf: 'folder' as const,
          on: f.id === folderId,
          onPress: () => setFolderId(f.id),
        })),
      ],
    },
    ...(addresses.length > 1 || address
      ? [
          {
            label: ADDRESS_MENU_WORDS.title,
            group: [
              { label: ADDRESS_MENU_WORDS.all, on: !address, onPress: () => setAddress(null) },
              ...addressList.map((a) => ({
                label: a,
                on: a === address,
                onPress: () => setAddress(a),
              })),
            ],
          },
        ]
      : []),
    {
      label: 'Only',
      group: [
        {
          label: unreadFilterLabel(unreadCount),
          on: unread,
          onPress: () => setUnread(!unread),
        },
        ...(showTeammateBoxes && counts.needsPerson > 0
          ? [
              {
                label: `${NEEDS_PERSON} · ${counts.needsPerson}`,
                sf: 'person' as const,
                on: box === 'needs_person',
                onPress: () => setBox(box === 'needs_person' ? 'all' : 'needs_person'),
              },
            ]
          : []),
        ...(teammate
          ? [
              {
                label: `${teammate.name} · ${counts.ai}`,
                sf: 'sparkles' as const,
                on: box === 'ai',
                onPress: () => setBox(box === 'ai' ? 'all' : 'ai'),
              },
            ]
          : []),
      ],
    },
  ];
  const filtered =
    !!folderId ||
    !!address ||
    unread ||
    box !== 'all' ||
    show !== inboxShowOf('all', INBOX_STATUS_HOME);
  const column: ColumnAction[] | undefined = appleBar
    ? [
        ...(actions ?? []).map((a) => ({ ...a, keep: a.testID === 'inbox-new' })),
        {
          label: filtered ? 'Filter, on' : 'Filter',
          sf: filtered
            ? 'line.3.horizontal.decrease.circle.fill'
            : 'line.3.horizontal.decrease.circle',
          testID: 'inbox-filter',
          keep: true,
          choices: filterChoices,
        },
      ]
    : undefined;

  return (
    <Screen title="Inbox" testID="inbox" scroll={false} actions={actions} column={column}>
      <InboxPanes
        twoPanes={twoPanes}
        detail={
          picked ? (
            <ConversationPane
              conversationId={picked.id}
              lanes={picked.lanes}
              onPick={(id, lanes) => setPicked({ id, lanes })}
              onClose={() => setPicked(null)}
            />
          ) : (
            <View className="flex-1 items-center justify-center gap-2 px-8" testID="inbox-pick-one">
              <View className="size-12 items-center justify-center rounded-card bg-accent-soft">
                <Icon as={InboxIcon} className="size-6 text-accent-text" />
              </View>
              <Text className="text-center text-[15px] leading-[21px] text-text-2">
                Pick a conversation to read it here.
              </Text>
            </View>
          )
        }
      >
        <View className="gap-3 border-b border-border bg-card px-3.5 pb-3 pt-3">
          <Input
            value={typed}
            onChangeText={setTyped}
            placeholder="Search conversations"
            accessibilityLabel="Search conversations"
            returnKeyType="search"
            autoCorrect={false}
            testID="inbox-search"
            className="h-11"
            trailing={
              typed ? (
                <Pressable
                  role="button"
                  accessibilityLabel="Clear"
                  onPress={() => setTyped('')}
                  hitSlop={8}
                  className="size-11 items-center justify-center"
                >
                  <Icon as={X} className="size-4 text-text-3" />
                </Pressable>
              ) : (
                <View className="size-11 items-center justify-center">
                  <Icon as={Search} className="size-[18px] text-text-3" />
                </View>
              )
            }
          />
          {appleBar ? null : (
            <>
              <Segmented<'mine' | 'unassigned' | 'all'>
                label="Whose conversations"
                // Nothing picked while a folder is on screen: a folder lists everything in it, whoever has it.
                value={(folderId ? '' : segmentBox) as typeof segmentBox}
                onChange={pickBox}
                options={[
                  { value: 'mine', label: boxLabel('mine', counts.open.mine), testID: 'box-mine' },
                  {
                    value: 'unassigned',
                    label: boxLabel('unassigned', counts.open.unassigned),
                    testID: 'box-unassigned',
                  },
                  { value: 'all', label: boxLabel('all', counts.open.all), testID: 'box-all' },
                ]}
              />
              <View className="flex-row flex-wrap items-center gap-1.5">
                <ShowPicker
                  value={show}
                  counts={{ other: counts.mail.other, spam: counts.mail.spam }}
                  onPick={pickShow}
                  folders={folders}
                  folderId={folderId}
                  onPickFolder={setFolderId}
                />
                {addresses.length > 1 || address ? (
                  <AddressPicker addresses={addresses} value={address} onPick={setAddress} />
                ) : null}
                <View className="flex-1" />
                <FilterChip
                  label={unreadFilterLabel(unreadCount)}
                  on={unread}
                  onPress={() => setUnread(!unread)}
                  testID="filter-unread"
                />
                {showTeammateBoxes && counts.needsPerson > 0 ? (
                  <FilterChip
                    label={`${NEEDS_PERSON} · ${counts.needsPerson}`}
                    icon={<Icon as={UserRound} className="size-3.5 text-warning-text" />}
                    on={box === 'needs_person'}
                    onPress={() => setBox(box === 'needs_person' ? 'all' : 'needs_person')}
                    testID="box-needs_person"
                  />
                ) : null}
                {teammate ? (
                  <FilterChip
                    label={`${teammate.name} · ${counts.ai}`}
                    icon={<Sparkles size={14} color={ai.text} strokeWidth={1.5} />}
                    on={box === 'ai'}
                    onPress={() => setBox(box === 'ai' ? 'all' : 'ai')}
                    testID="box-ai"
                  />
                ) : null}
              </View>
            </>
          )}
        </View>
        {folderId ? (
          <View
            className="flex-row items-start gap-2.5 border-b border-border bg-card-2 px-3.5 py-2.5"
            testID="inbox-folder-note"
          >
            <Text className="min-w-0 flex-1 text-[13px] leading-[19px] text-text-2">
              {MAIL_FOLDER_WORDS.note(folder?.name ?? MAIL_FOLDER_WORDS.heading)}
            </Text>
            <Pressable
              role="button"
              onPress={() => setFolderId(null)}
              hitSlop={10}
              testID="inbox-folder-back"
            >
              <Text className="text-[13px] font-semibold text-accent-text">
                {MAIL_FOLDER_WORDS.back}
              </Text>
            </Pressable>
          </View>
        ) : show === 'other' || show === 'spam' ? (
          <View
            className="flex-row items-start gap-2.5 border-b border-border bg-card-2 px-3.5 py-2.5"
            testID="inbox-show-note"
          >
            <Text className="min-w-0 flex-1 text-[13px] leading-[19px] text-text-2">
              {INBOX_SHOW_NOTES[show]}
            </Text>
            <Pressable
              role="button"
              onPress={() => pickShow(INBOX_STATUS_HOME)}
              hitSlop={10}
              testID="inbox-show-back"
            >
              <Text className="text-[13px] font-semibold text-accent-text">
                {INBOX_SHOW_NOTES.back}
              </Text>
            </Pressable>
          </View>
        ) : null}
        <FlatList
          data={entries as Entry[]}
          keyExtractor={(item) => ('conversation' in item ? item.conversation.id : item.kind)}
          renderItem={renderItem}
          extraData={picked?.id}
          testID="conversation-list"
          initialNumToRender={12}
          windowSize={7}
          maxToRenderPerBatch={12}
          removeClippedSubviews
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerClassName="pb-6"
          ListFooterComponent={
            <SearchEverythingRow
              workspaceId={business.id}
              q={q}
              className="px-3.5"
              testID="inbox-search-everything"
            />
          }
          ListEmptyComponent={
            loading ? null : (
              <View className="items-center gap-2 px-8 py-12" testID="inbox-empty">
                <View className="size-12 items-center justify-center rounded-card bg-accent-soft">
                  <Icon as={InboxIcon} className="size-6 text-accent-text" />
                </View>
                <Text className="text-center text-[17px] font-semibold">{empty.title}</Text>
                <Text className="text-center text-[14.5px] leading-[21px] text-text-2">
                  {empty.body}
                </Text>
                {addressEmpty ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    className="mt-2"
                    onPress={() => setAddress(null)}
                    testID="inbox-address-show-all"
                  >
                    {ADDRESS_MENU_WORDS.showAll}
                  </Button>
                ) : null}
              </View>
            )
          }
        />
      </InboxPanes>
      {mayCompose ? (
        <NewMessageSheet open={composing} onClose={() => setComposing(false)} onOpened={open} />
      ) : null}
      {actionsSheet.sheet}
      {canAct ? (
        <MoveToFolderSheet
          open={!!moving}
          onClose={() => setMoving(null)}
          workspaceId={business.id}
          folders={folders}
          conversationIds={moving?.ids ?? []}
          current={moving?.current ?? null}
        />
      ) : null}
    </Screen>
  );
}

/**
 * The list alone, or the list and the conversation picked side by side (the Duo's inner screen). Held sideways the
 * list starts by ending at the fold, in the middle of the screen, so folding it a little never splits a conversation;
 * upright it starts a phone's list wide. The line between them drags either way (./split-panes.tsx).
 */
function InboxPanes({
  twoPanes,
  detail,
  children,
}: {
  twoPanes: boolean;
  detail: React.ReactNode;
  children: React.ReactNode;
}) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  if (!twoPanes) return <>{children}</>;
  const sideways = width > height;
  return (
    <SplitPanes
      name={sideways ? 'inbox-sideways' : 'inbox-upright'}
      direction="row"
      initial={sideways ? Math.round(width / 2) - insets.left : 300}
      min={260}
      label="Resize the list and the conversation"
      testID="inbox-panes"
      first={children}
      second={detail}
    />
  );
}
