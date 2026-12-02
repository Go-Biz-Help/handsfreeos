'use client';
import {
  ADDRESS_MENU_WORDS,
  BIN_WORDS,
  BULK_WORDS,
  boxLabel,
  can,
  composerDraftKey,
  INBOX_BOXES,
  INBOX_SHOW_NOTES,
  INBOX_STATUS_HOME,
  INBOX_STATUSES,
  inboxEmptyWords,
  inboxShowOf,
  inboxShowPick,
  MAIL_FOLDER_WORDS,
  OTHER_STATUSES_WORDS,
  ROW_MENU_WORDS,
  rowName,
  searchesOtherStatuses,
  unreadFilterLabel,
  unreadLabel,
  type InboxBoxKey,
  type InboxShowKey,
  type InboxStatus,
  type MailFolderCount,
} from '@hfos/core';
import {
  CheckCheck,
  CircleCheck,
  ExternalLink,
  FolderInput,
  Inbox as InboxIcon,
  Mail,
  Search,
  SquarePen,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { DeleteDialog } from '@/components/bin/delete-dialog';
import { useWorkspaceShell } from '@/components/shell/workspace-shell';
import { type RowMenuItem } from '@/components/ui/row-menu';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Segmented } from '@/components/ui/segmented';
import {
  useConversationsWithDrafts,
  useTeammateBrief,
  type TeammateBrief,
} from '@/lib/ai-team/use-inbox';
import { apiBrowser, errorMessage, unwrap } from '@/lib/api/client';
import type { ConversationSummary } from '@/lib/api/types';
import { useConversationFocus } from '@/lib/conversation-focus';
import { useDraftScopes } from '@/lib/inbox-drafts';
import { useUnread } from '@/lib/realtime/unread-provider';
import { useTicks } from '@/lib/ticks';
import { cn } from '@/lib/utils';
import { TeammateBoxes } from './ai-bits';
import { ConversationRow } from './conversation-row';
import { useInboxList } from './hooks';
import { NewMessageDialog } from './new-message-dialog';
import { AddressMenu } from './address-menu';
import { FolderNameDialog, moveToFolder, MoveToFolderDialog, removeFolder } from './folder-bits';
import { ShowMenu } from './show-menu';

interface InboxContextValue {
  readonly workspaceId: string;
  readonly myUserId: string;
  /** What the business lets them do (0106), as workspace.get gives it. */
  readonly permissions: readonly string[];
  readonly members: { id: string; fullName: string }[];
  readonly timezone: string;
  /** Refetch the list after this browser changed a conversation (own changes don't come back live). */
  readonly reloadList: () => void;
  readonly patchRow: (id: string, change: Partial<ConversationSummary>) => void;
  /** The list's filters as a query string, carried on links between conversations. */
  readonly listQuery: string;
  /** The business's AI teammate: null when there isn't one, undefined until known. */
  readonly teammate: TeammateBrief | null | undefined;
}

const InboxContext = createContext<InboxContextValue | null>(null);

export function useInbox(): InboxContextValue {
  const value = useContext(InboxContext);
  if (!value) throw new Error('useInbox is only available inside the inbox');
  return value;
}

/**
 * The inbox frame: the conversation list on the left (the whole screen on a phone) and the open conversation
 * beside it. Filters live in the URL so they survive moving between conversations and reloads.
 */
export function InboxShell({
  workspaceId,
  myUserId,
  permissions,
  members,
  timezone,
  narrowed,
  children,
}: {
  workspaceId: string;
  myUserId: string;
  permissions: readonly string[];
  members: { id: string; fullName: string }[];
  timezone: string;
  /** The business says each person sees their own threads (M17). Changes two words and one default. */
  narrowed: boolean;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const params = useSearchParams();
  const base = `/app/w/${workspaceId}/inbox`;
  // Replies the person started and hasn't sent: a Draft tag on their rows.
  const draftScopes = useDraftScopes(useWorkspaceShell().userId, workspaceId);
  const selectedId = pathname.startsWith(`${base}/`)
    ? (pathname.slice(base.length + 1).split('/')[0] ?? null)
    : null;
  const boxParam = params.get('box') ?? '';
  const statusParam = params.get('status') ?? '';
  // Where a person lands with nothing in the address bar. Someone who sees only their own threads in a business
  // that has narrowed its inbox (everyone who doesn't set up the channels, 0106) lands on them, because that is
  // what they came for; everybody else lands where they always have. Nothing is hidden either way — pressing
  // Everyone still shows them what they may see.
  // The person's own mail (M19) is in the list beside the team's, each thread of theirs marked "Only you", in every
  // box it belongs in: there's no page of its own (Chris, 2026-11-11), so an old `?mail=mine` link shows everything.
  const home: InboxBoxKey = narrowed && !can(permissions, 'channels.manage') ? 'mine' : 'all';
  const box: InboxBoxKey = (INBOX_BOXES as readonly string[]).includes(boxParam)
    ? (boxParam as InboxBoxKey)
    : home;
  // All, open, snoozed and closed together, unless one is picked (Chris, 2026-12-02).
  const status: InboxStatus = (INBOX_STATUSES as readonly string[]).includes(statusParam)
    ? (statusParam as InboxStatus)
    : INBOX_STATUS_HOME;
  const q = params.get('q') ?? '';
  const unread = params.get('unread') === '1';
  // One of the business's email addresses, from the address menu: only its email shows.
  const address = params.get('address')?.trim().toLowerCase() || null;
  // One of the business's folders (2 Dec 2026, "Like Gmail"), from the Show menu: everything in it, whatever the box
  // and status.
  const folderId = params.get('folder') || null;
  // Archived is chosen where the statuses are, because that is where somebody looks for a thread they put away —
  // but it is a box, not a status: an archived conversation keeps the status it had.
  const archivedView = !folderId && statusParam === 'archived';
  const [search, setSearch] = useState(q);
  const [newOpen, setNewOpen] = useState(false);
  // The open conversation full screen, or in a window of its own: the list steps aside (lib/conversation-focus.ts).
  const focus = useConversationFocus();
  // `status` still goes with it: the archived box ignores it server-side, since a thread keeps the status it had.
  const list = useInboxList(workspaceId, {
    box: archivedView ? ('archived' as InboxBoxKey) : box,
    status,
    ...(q ? { q } : {}),
    ...(unread ? { unread } : {}),
    ...(address ? { address } : {}),
    ...(folderId ? { folderId } : {}),
  });
  // A search with one status picked: its matches first, then, under a line, the other statuses' (Chris, 2026-12-02).
  // A customer the first part shows isn't in the second. A folder lists everything in it already, whatever the status.
  const split = !archivedView && !folderId && searchesOtherStatuses(box, status, q);
  const others = useInboxList(
    workspaceId,
    {
      box,
      status,
      otherStatuses: true,
      ...(q ? { q } : {}),
      ...(unread ? { unread } : {}),
      ...(address ? { address } : {}),
    },
    !split,
  );
  // Both parts of a split search hear this browser's own changes: a conversation reopened moves from one to the other.
  const { reload: reloadMain, patch: patchMain } = list;
  const { reload: reloadOthers, patch: patchOthers } = others;
  const reloadList = useCallback(() => {
    reloadMain();
    reloadOthers();
  }, [reloadMain, reloadOthers]);
  const patchRow = useCallback(
    (id: string, change: Partial<ConversationSummary>) => {
      patchMain(id, change);
      patchOthers(id, change);
    },
    [patchMain, patchOthers],
  );
  const { summary, refresh: refreshUnread } = useUnread();
  const folders: readonly MailFolderCount[] = summary?.folders ?? [];
  const folder = folderId ? (folders.find((f) => f.id === folderId) ?? null) : null;
  // Move to folder, from Select or a row's menu: the rows, with every lane each carries.
  const [moving, setMoving] = useState<ConversationSummary[] | null>(null);
  // New folder, or renaming the one showing.
  const [naming, setNaming] = useState<{ renaming: MailFolderCount | null } | null>(null);
  const counts = summary?.open ?? { mine: 0, unassigned: 0, all: 0 };
  const waitThreshold = summary?.waitingThresholdMinutes ?? 10;
  const teammate = useTeammateBrief(workspaceId);
  // Select: pick rows (Shift-click picks a run), then mark them read or unread, close them, or delete them for good
  // (records.delete), each with every lane it carries, as it shows them.
  const canDelete = can(permissions, 'records.delete');
  const [picking, setPicking] = useState(false);
  const ticks = useTicks([...list.items, ...others.items].map((c) => c.id));
  const [deleting, setDeleting] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const picked = [...list.items, ...others.items].filter((c) => ticks.ticked.has(c.id));
  const laneIds = (c: ConversationSummary) => (c.lanes?.length ? c.lanes.map((l) => l.id) : [c.id]);
  const stopPicking = () => {
    setPicking(false);
    ticks.clear();
  };
  /** One conversation deleted from its row's menu, rather than the ones picked. */
  const [deletingOne, setDeletingOne] = useState<ConversationSummary | null>(null);
  /**
   * One change to every picked conversation (or one row's, from its menu): each its own command, so one refused
   * leaves the rest done.
   */
  async function bulk(what: 'read' | 'unread' | 'close', rows: ConversationSummary[] = picked) {
    const ids = rows.flatMap(laneIds);
    const one = async (conversationId: string) => {
      const body = { workspaceId, conversationId };
      if (what === 'read')
        return unwrap(await apiBrowser().POST('/v1/commands/conversation.mark_read', { body }));
      if (what === 'unread')
        return unwrap(await apiBrowser().POST('/v1/commands/conversation.mark_unread', { body }));
      return unwrap(await apiBrowser().POST('/v1/commands/conversation.close', { body }));
    };
    setBulkBusy(true);
    const out = await Promise.allSettled(ids.map(one));
    setBulkBusy(false);
    const failed = out.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
    if (failed.length === 0)
      toast.success(
        what === 'read'
          ? BULK_WORDS.markedRead(rows.length)
          : what === 'unread'
            ? BULK_WORDS.markedUnread(rows.length)
            : BULK_WORDS.closed(rows.length),
      );
    else
      toast.error(
        BULK_WORDS.someFailed(failed.length, ids.length, errorMessage(failed[0]!.reason)),
      );
    refreshUnread();
    reloadList();
    if (rows === picked) stopPicking();
  }
  /** A row's right-click and ⋯: open it in a new tab, mark it read or unread, close it, or delete it. */
  const menuOf = (c: ConversationSummary): RowMenuItem[] => [
    {
      key: 'open-tab',
      label: ROW_MENU_WORDS.openNewTab,
      icon: ExternalLink,
      href: `${base}/${c.id}${listQuery}`,
      newTab: true,
    },
    'separator',
    c.unreadTotal > 0
      ? {
          key: 'read',
          label: BULK_WORDS.markRead,
          icon: CheckCheck,
          onSelect: () => void bulk('read', [c]),
        }
      : {
          key: 'unread',
          label: BULK_WORDS.markUnread,
          icon: Mail,
          onSelect: () => void bulk('unread', [c]),
        },
    ...(c.status === 'open'
      ? [
          {
            key: 'close',
            label: BULK_WORDS.close,
            icon: CircleCheck,
            onSelect: () => void bulk('close', [c]),
          },
        ]
      : []),
    {
      key: 'move-folder',
      label: `${MAIL_FOLDER_WORDS.moveTo}…`,
      icon: FolderInput,
      onSelect: () => setMoving([c]),
    },
    ...(c.mailFolder
      ? [
          {
            key: 'move-inbox',
            label: MAIL_FOLDER_WORDS.moveToInbox,
            icon: InboxIcon,
            onSelect: () =>
              void moveToFolder(workspaceId, laneIds(c), null).then(() => {
                refreshUnread();
                reloadList();
              }),
          },
        ]
      : []),
    ...(canDelete
      ? [
          'separator' as const,
          {
            key: 'delete',
            label: ROW_MENU_WORDS.delete,
            icon: Trash2,
            danger: true,
            onSelect: () => setDeletingOne(c),
          },
        ]
      : []),
  ];
  const withDrafts = useConversationsWithDrafts(workspaceId, !!teammate);
  const needsPerson = summary?.needsPerson ?? 0;
  const aiCount = summary?.ai ?? 0;
  // The teammate's boxes: once there's a teammate, or while anything is in them.
  const showBoxes = !!teammate || needsPerson > 0 || aiCount > 0;
  const mail = summary?.mail ?? { mine: 0, other: 0, spam: 0, own: false };
  const addresses = summary?.addresses ?? [];
  // The badges count open conversations in the three boxes and Other mail; anywhere else the chip has no number. All
  // shows them too: new mail opens a snoozed or closed conversation again, so what's unread is nearly always open. A
  // folder says how many of its customers have something unread.
  const unreadCount = folderId
    ? (folder?.unread ?? null)
    : (status !== 'open' && status !== 'all') || archivedView
      ? null
      : box === 'mine' || box === 'unassigned' || box === 'all'
        ? (summary?.unread[box] ?? null)
        : box === 'other'
          ? mail.other
          : null;
  // What the Show menu is on, and picking another: a status keeps the box, Archived, Other mail and Spam are boxes
  // of their own (Archived rides on `status`, where it always has).
  const show: InboxShowKey = archivedView ? 'archived' : inboxShowOf(box, status);

  const listQuery = useMemo(() => {
    const p = new URLSearchParams();
    if (box !== 'all') p.set('box', box);
    if (archivedView) p.set('status', 'archived');
    else if (status !== INBOX_STATUS_HOME) p.set('status', status);
    if (q) p.set('q', q);
    if (unread) p.set('unread', '1');
    if (address) p.set('address', address);
    if (folderId) p.set('folder', folderId);
    const s = p.toString();
    return s ? `?${s}` : '';
  }, [box, status, q, archivedView, unread, address, folderId]);

  const setFilter = useCallback(
    (change: Record<string, string | null>) => {
      const p = new URLSearchParams(params.toString());
      for (const [k, v] of Object.entries(change)) {
        if (v) p.set(k, v);
        else p.delete(k);
      }
      p.delete('new');
      p.delete('mail');
      const s = p.toString();
      // Only the address changes: the list is the browser's own and reads it (useInboxList), and Next's router hears
      // of it too. Asked to go there, the router had the server draw the open conversation's page again for every
      // box, switch and pause in typing: five look-ups for a page that had not changed.
      window.history.replaceState(null, '', `${pathname}${s ? `?${s}` : ''}`);
    },
    [params, pathname],
  );
  const pickShow = (key: InboxShowKey) => {
    const next = inboxShowPick(key, archivedView ? 'archived' : box, home);
    if (next.box === 'archived') setFilter({ status: 'archived', box: null, folder: null });
    else
      setFilter({
        box: next.box === home ? null : next.box,
        status: next.status === INBOX_STATUS_HOME ? null : next.status,
        folder: null,
      });
  };
  /** A folder's list: everything in it, so the box and status step aside. */
  const pickFolder = (f: { id: string }) => setFilter({ folder: f.id, box: null, status: null });

  // Search as you type, a beat after the last key; follow searches started elsewhere (the phone's top bar).
  useEffect(() => {
    if (search.trim() === q) return;
    const timer = setTimeout(() => setFilter({ q: search.trim() || null }), 300);
    return () => clearTimeout(timer);
  }, [search, q, setFilter]);
  const [lastQ, setLastQ] = useState(q);
  if (lastQ !== q) {
    setLastQ(q);
    setSearch(q);
  }

  // "New message" from the phone's top bar arrives as ?new=1.
  useEffect(() => {
    if (params.get('new') !== '1') return;
    setNewOpen(true);
    setFilter({});
  }, [params, setFilter]);

  const value = useMemo<InboxContextValue>(
    () => ({
      workspaceId,
      myUserId,
      permissions,
      members,
      timezone,
      reloadList,
      patchRow,
      listQuery,
      teammate,
    }),
    [
      workspaceId,
      myUserId,
      permissions,
      members,
      timezone,
      reloadList,
      patchRow,
      listQuery,
      teammate,
    ],
  );
  const row = (c: ConversationSummary) => (
    <ConversationRow
      key={c.id}
      c={c}
      href={`${base}/${c.id}${listQuery}`}
      selected={c.id === selectedId}
      myUserId={myUserId}
      waitThreshold={waitThreshold}
      timezone={timezone}
      onOpen={() => patchRow(c.id, { unreadCount: 0 })}
      draftWaiting={withDrafts.has(c.id)}
      hasDraft={c.id !== selectedId && draftScopes.has(composerDraftKey.conversation(c.id))}
      menu={picking ? undefined : () => menuOf(c)}
      folderShown={folderId}
      pick={
        picking
          ? {
              on: ticks.ticked.has(c.id),
              toggle: (shift) => ticks.tick(c.id, !ticks.ticked.has(c.id), shift),
            }
          : undefined
      }
    />
  );
  // Nothing to the address picked says so, with a way to put every address back, rather than "No conversations yet".
  const addressEmpty = !folderId && !!address && !q && !unread;
  const empty =
    folderId && !q && !unread
      ? { title: MAIL_FOLDER_WORDS.emptyTitle, body: MAIL_FOLDER_WORDS.emptyBody }
      : addressEmpty && address
        ? ADDRESS_MENU_WORDS.empty(address)
        : inboxEmptyWords(
            archivedView ? 'archived' : box,
            status,
            q,
            teammate?.name ?? 'The AI teammate',
            unread,
          );

  return (
    <InboxContext.Provider value={value}>
      <div
        className={cn('flex min-h-0 md:h-dvh', selectedId ? 'h-dvh' : 'h-[calc(100dvh-3.5rem)]')}
        data-testid="inbox"
      >
        <section
          aria-label="Conversations"
          className={cn(
            'min-h-0 w-full flex-col border-r border-border bg-card md:flex md:w-[340px] md:flex-none',
            selectedId ? 'hidden' : 'flex',
            focus && 'md:hidden',
          )}
        >
          <div className="flex flex-col gap-3 border-b border-border px-3.5 py-3 md:px-4 md:pb-3 md:pt-[18px]">
            <div className="hidden items-center justify-between md:flex">
              <h1 className="text-lg font-semibold tracking-tight">Inbox</h1>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setNewOpen(true)}
                data-testid="inbox-new"
              >
                <SquarePen className="h-3.5 w-3.5" strokeWidth={1.5} />
                New message
              </Button>
            </div>
            <Segmented
              fill
              ariaLabel="Whose conversations"
              className="max-md:[&>button]:h-9"
              value={folderId ? '' : box}
              onChange={(v) => setFilter({ box: v === home ? null : v, folder: null })}
              options={[
                { value: 'mine', label: boxLabel('mine', counts.mine), testId: 'box-mine' },
                {
                  value: 'unassigned',
                  label: boxLabel('unassigned', counts.unassigned),
                  testId: 'box-unassigned',
                },
                {
                  value: 'all',
                  label: boxLabel('all', counts.all, narrowed),
                  testId: 'box-all',
                },
              ]}
            />
            {showBoxes ? (
              <TeammateBoxes
                box={folderId ? 'all' : box}
                name={teammate?.name ?? null}
                needsPerson={needsPerson}
                ai={aiCount}
                onPick={(b) => setFilter({ box: b === home ? null : b, folder: null })}
              />
            ) : null}
            {/* Unread and Select on top, the search and the Show menu under them. At phone width the search is in the
                top bar, so the Show menu moves up beside Unread. */}
            <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-3">
              <UnreadToggle
                on={unread}
                count={unreadCount}
                onToggle={() => setFilter({ unread: unread ? null : '1' })}
                className="col-start-1 row-start-1"
              />
              <ShowMenu
                value={show}
                counts={{ other: mail.other, spam: mail.spam }}
                onPick={pickShow}
                folders={folders}
                folderId={folderId}
                onPickFolder={pickFolder}
                onNewFolder={() => setNaming({ renaming: null })}
                className="col-start-2 row-start-1 justify-self-start md:col-start-3 md:row-start-2"
              />
              {addresses.length > 1 || address ? (
                <AddressMenu
                  addresses={addresses}
                  value={address}
                  onPick={(a) => setFilter({ address: a })}
                  className="col-span-3 col-start-1 row-start-2 justify-self-start md:col-span-1 md:col-start-2 md:row-start-1"
                />
              ) : null}
              <Button
                variant="ghost"
                size="sm"
                aria-pressed={picking}
                onClick={() => (picking ? stopPicking() : setPicking(true))}
                className="col-start-3 row-start-1 justify-self-end"
                data-testid="inbox-pick"
              >
                {picking ? BULK_WORDS.done : BULK_WORDS.select}
              </Button>
              <div className="relative col-span-2 col-start-1 row-start-2 hidden md:block">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-text-3"
                  strokeWidth={1.5}
                />
                <Input
                  // A conversation that's open has its own message box for the cursor.
                  focusOnOpen={!selectedId}
                  inputSize="sm"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search conversations"
                  aria-label="Search conversations"
                  className="pl-[34px]"
                  data-testid="inbox-search"
                />
              </div>
            </div>
            {q ? (
              <div className="flex items-center justify-between gap-2 text-[13px] text-text-2 md:hidden">
                <span className="truncate">Showing “{q}”</span>
                <button
                  type="button"
                  className="font-medium text-accent-text"
                  onClick={() => setFilter({ q: null })}
                >
                  Clear
                </button>
              </div>
            ) : null}
          </div>
          {show === 'other' || show === 'spam' ? (
            <div
              className="flex items-start gap-2.5 border-b border-border bg-card-2 px-3.5 py-2.5 md:px-4"
              data-testid="inbox-show-note"
            >
              <p className="min-w-0 flex-1 text-[12.5px] leading-[1.45] text-text-2">
                {INBOX_SHOW_NOTES[show]}
              </p>
              <button
                type="button"
                className="flex-none pt-px text-[12.5px] font-semibold text-accent-text hover:underline"
                onClick={() => pickShow(INBOX_STATUS_HOME)}
                data-testid="inbox-show-back"
              >
                {INBOX_SHOW_NOTES.back}
              </button>
            </div>
          ) : null}
          {folderId ? (
            <div
              className="flex flex-col gap-1.5 border-b border-border bg-card-2 px-3.5 py-2.5 md:px-4"
              data-testid="inbox-folder-note"
            >
              <p className="text-[12.5px] leading-[1.45] text-text-2">
                {MAIL_FOLDER_WORDS.note(folder?.name ?? MAIL_FOLDER_WORDS.heading)}
              </p>
              <div className="flex items-center gap-3 text-[12.5px] font-semibold">
                {folder ? (
                  <>
                    <button
                      type="button"
                      className="text-accent-text hover:underline"
                      onClick={() => setNaming({ renaming: folder })}
                      data-testid="inbox-folder-rename"
                    >
                      {MAIL_FOLDER_WORDS.rename}
                    </button>
                    <button
                      type="button"
                      className="text-danger-text hover:underline"
                      onClick={() =>
                        void removeFolder(workspaceId, folder).then((gone) => {
                          if (!gone) return;
                          refreshUnread();
                          setFilter({ folder: null });
                        })
                      }
                      data-testid="inbox-folder-remove"
                    >
                      {MAIL_FOLDER_WORDS.remove}
                    </button>
                  </>
                ) : null}
                <span className="flex-1" />
                <button
                  type="button"
                  className="text-accent-text hover:underline"
                  onClick={() => setFilter({ folder: null })}
                  data-testid="inbox-folder-back"
                >
                  {MAIL_FOLDER_WORDS.back}
                </button>
              </div>
            </div>
          ) : null}
          <div
            className="min-h-0 flex-1 overflow-y-auto pb-[76px] md:pb-0"
            data-testid="conversation-list"
            aria-busy={list.loading}
          >
            {picking ? (
              <div
                className="sticky top-0 z-10 flex items-center gap-2 border-b border-border bg-card px-3.5 py-2 text-[13px] md:px-4"
                data-testid="inbox-picked"
              >
                <input
                  type="checkbox"
                  checked={ticks.all}
                  onChange={(e) => ticks.setAll(e.target.checked)}
                  aria-label={BULK_WORDS.selectAll}
                  className="h-[18px] w-[18px] cursor-pointer accent-accent"
                  data-testid="inbox-pick-all"
                />
                <span className="font-medium">{BULK_WORDS.selected(picked.length)}</span>
                <span className="flex-1" />
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={picked.length === 0 || bulkBusy}
                  onClick={() => void bulk('read')}
                  title={BULK_WORDS.markRead}
                  aria-label={BULK_WORDS.markRead}
                  data-testid="inbox-mark-read"
                >
                  <CheckCheck className="h-3.5 w-3.5" strokeWidth={1.5} />
                  <span className="hidden lg:inline">{BULK_WORDS.markRead}</span>
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={picked.length === 0 || bulkBusy}
                  onClick={() => void bulk('unread')}
                  title={BULK_WORDS.markUnread}
                  aria-label={BULK_WORDS.markUnread}
                  data-testid="inbox-mark-unread"
                >
                  <Mail className="h-3.5 w-3.5" strokeWidth={1.5} />
                  <span className="hidden lg:inline">{BULK_WORDS.markUnread}</span>
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={picked.length === 0 || bulkBusy}
                  onClick={() => void bulk('close')}
                  title={BULK_WORDS.close}
                  aria-label={BULK_WORDS.close}
                  data-testid="inbox-close-picked"
                >
                  <CircleCheck className="h-3.5 w-3.5" strokeWidth={1.5} />
                  <span className="hidden lg:inline">{BULK_WORDS.close}</span>
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={picked.length === 0 || bulkBusy}
                  onClick={() => setMoving(picked)}
                  title={MAIL_FOLDER_WORDS.moveTo}
                  aria-label={MAIL_FOLDER_WORDS.moveTo}
                  data-testid="inbox-move-picked"
                >
                  <FolderInput className="h-3.5 w-3.5" strokeWidth={1.5} />
                  <span className="hidden lg:inline">{MAIL_FOLDER_WORDS.moveTo}</span>
                </Button>
                {canDelete ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    className="text-danger-text hover:text-danger-text"
                    disabled={picked.length === 0 || bulkBusy}
                    onClick={() => setDeleting(true)}
                    data-testid="inbox-delete"
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                    {BIN_WORDS.menu}
                  </Button>
                ) : null}
              </div>
            ) : null}
            {list.items.length === 0 ? (
              list.loading || (split && others.loading) ? (
                <div className="px-4 py-6 text-center text-[13px] text-text-3">
                  Loading conversations…
                </div>
              ) : list.error ? (
                <EmptyState title="The inbox didn’t load">{list.error}</EmptyState>
              ) : split && others.items.length > 0 ? (
                <p
                  className="px-3.5 pb-1 pt-3 text-[13px] text-text-2 md:px-4"
                  data-testid="inbox-none-in-status"
                >
                  {OTHER_STATUSES_WORDS.none(status, q)}
                </p>
              ) : (
                <EmptyState
                  title={empty.title}
                  className="[overflow-wrap:anywhere]"
                  actions={
                    addressEmpty ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setFilter({ address: null })}
                        data-testid="inbox-address-show-all"
                      >
                        {ADDRESS_MENU_WORDS.showAll}
                      </Button>
                    ) : null
                  }
                >
                  {empty.body}
                </EmptyState>
              )
            ) : (
              list.items.map(row)
            )}
            {list.hasMore ? (
              <div className="flex justify-center p-3">
                <Button
                  variant="ghost"
                  size="sm"
                  loading={list.loadingMore}
                  onClick={() => void list.loadMore()}
                >
                  Show more
                </Button>
              </div>
            ) : null}
            {split && others.items.length > 0 ? (
              <section
                aria-labelledby="inbox-other-statuses"
                data-testid="inbox-other-statuses-list"
              >
                <h2
                  id="inbox-other-statuses"
                  className="flex items-center gap-3 px-3.5 pb-1.5 pt-4 text-[11.5px] font-semibold uppercase tracking-[0.04em] text-text-3 after:h-px after:flex-1 after:bg-border md:px-4"
                  data-testid="inbox-other-statuses"
                >
                  {OTHER_STATUSES_WORDS.heading(status)}
                </h2>
                {others.items.map(row)}
                {others.hasMore ? (
                  <div className="flex justify-center p-3">
                    <Button
                      variant="ghost"
                      size="sm"
                      loading={others.loadingMore}
                      onClick={() => void others.loadMore()}
                    >
                      Show more
                    </Button>
                  </div>
                ) : null}
              </section>
            ) : null}
          </div>
        </section>
        <div
          className={cn('min-w-0 flex-1 flex-col bg-bg md:flex', selectedId ? 'flex' : 'hidden')}
        >
          {children}
        </div>
      </div>
      <NewMessageDialog
        workspaceId={workspaceId}
        open={newOpen}
        onOpenChange={setNewOpen}
        onOpened={(id) => router.push(`${base}/${id}${listQuery}`)}
      />
      <MoveToFolderDialog
        workspaceId={workspaceId}
        open={moving !== null}
        onOpenChange={(next) => {
          if (!next) setMoving(null);
        }}
        folders={folders}
        conversationIds={(moving ?? []).flatMap(laneIds)}
        rows={moving?.length ?? 0}
        current={
          moving?.length && moving.every((c) => c.mailFolder?.id === moving[0]!.mailFolder?.id)
            ? (moving[0]!.mailFolder?.id ?? null)
            : null
        }
        onMoved={() => {
          if (moving === picked) stopPicking();
          refreshUnread();
          reloadList();
        }}
      />
      <FolderNameDialog
        workspaceId={workspaceId}
        open={naming !== null}
        onOpenChange={(next) => {
          if (!next) setNaming(null);
        }}
        folders={folders}
        renaming={naming?.renaming ?? null}
        onSaved={(f) => {
          refreshUnread();
          // A new folder opens, so the next thing is moving conversations into it.
          if (!naming?.renaming) pickFolder(f);
        }}
      />
      {canDelete ? (
        <DeleteDialog
          workspaceId={workspaceId}
          kind="conversation"
          ids={(deletingOne ? [deletingOne] : picked).flatMap(laneIds)}
          names={(deletingOne ? [deletingOne] : picked).flatMap((c) =>
            laneIds(c).map(() => rowName(c)),
          )}
          open={deleting || deletingOne !== null}
          onOpenChange={(next) => {
            if (next) return;
            setDeleting(false);
            setDeletingOne(null);
          }}
          onDeleted={(ids) => {
            if (!deletingOne) stopPicking();
            reloadList();
            // The open one went too: back to the list.
            if (selectedId && ids.includes(selectedId)) router.push(`${base}${listQuery}`);
          }}
        />
      ) : null}
    </InboxContext.Provider>
  );
}

/**
 * "Unread": narrows whichever box and status is showing to the customers with something unread, so a thread marked
 * unread months down the list is one click away rather than hundreds of rows.
 */
function UnreadToggle({
  on,
  count,
  onToggle,
  className,
}: {
  on: boolean;
  /** Null where the badges have no count for the list showing. */
  count: number | null;
  onToggle: () => void;
  className?: string;
}) {
  return (
    <div className={cn('flex', className)}>
      <button
        type="button"
        aria-pressed={on}
        onClick={onToggle}
        data-testid="filter-unread"
        aria-label={unreadFilterLabel(count)}
        className={cn(
          'flex h-8 items-center gap-[7px] whitespace-nowrap rounded-control border pl-2.5 pr-2 text-[13px] font-medium transition-colors max-md:h-9',
          on
            ? 'border-accent bg-accent-soft text-accent-text'
            : 'border-border bg-card text-text-2 hover:text-text',
        )}
      >
        <span
          aria-hidden
          className={cn(
            'h-2 w-2 flex-none rounded-full',
            on || count ? 'bg-accent' : 'bg-border-strong',
          )}
        />
        Unread
        {count ? (
          <span
            aria-hidden
            data-testid="filter-unread-count"
            className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-accent px-[5px] text-[11px] font-semibold leading-none text-white"
          >
            {unreadLabel(count)}
          </span>
        ) : null}
      </button>
    </div>
  );
}
