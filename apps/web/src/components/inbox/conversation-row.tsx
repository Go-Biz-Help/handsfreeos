'use client';
import {
  assignedToLabel,
  conversationChips,
  MY_DRAFT_WORDS,
  listTime,
  previewLine,
  ROW_MENU_WORDS,
  rowName,
  type RowChip,
} from '@hfos/core';
import {
  AlarmClock,
  DoorOpen,
  Folder,
  Layers,
  Lock,
  Mail,
  MessageCircle,
  PencilLine,
} from 'lucide-react';
import Link from 'next/link';
import { onRowContextMenu, RowMenuButton, type RowMenuItem } from '@/components/ui/row-menu';
import { StageBadge } from '@/components/crm/chips';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import type { ConversationSummary } from '@/lib/api/types';
import { cn } from '@/lib/utils';
import { AiTag, NeedTag, SiteTag, WebsiteIcon } from './ai-bits';
import { ContactAvatar, CountBadge, Pill, WaitChip } from './bits';
import { SocialMark } from './social-bits';

/** One chip under a row, as core words it. */
function Chip({ chip }: { chip: RowChip }) {
  switch (chip.kind) {
    case 'private':
      // The person's own mail among the team's (M19): the lock the thread shows inside, on the row.
      return (
        <Pill icon={Lock} testId="row-private">
          {chip.label}
        </Pill>
      );
    case 'needs_person':
      return <NeedTag />;
    case 'wait':
      return <WaitChip minutes={chip.minutes} />;
    case 'ai':
      return <AiTag>{chip.label}</AiTag>;
    case 'on_site':
      return <SiteTag testId="row-on-site-now" />;
    case 'stage':
      return (
        <StageBadge
          name={chip.label}
          kind="open"
          className="hidden h-5 text-[11.5px] md:inline-flex"
        />
      );
    case 'new_number':
      return <Pill>{chip.label}</Pill>;
    case 'lanes':
      return (
        <Pill icon={Layers} testId="row-lanes">
          {chip.label}
        </Pill>
      );
    case 'same_as':
      return (
        <Badge variant="member" data-testid="row-same-as">
          {chip.label}
        </Badge>
      );
    case 'snoozed':
      return <Pill icon={AlarmClock}>{chip.label}</Pill>;
    case 'closed':
      return <Badge variant="ok">{chip.label}</Badge>;
    case 'folder':
      return (
        <Pill icon={Folder} testId="row-folder">
          {chip.label}
        </Pill>
      );
  }
}

/**
 * Customer or number, the latest message, and what needs attention: wait, the AI teammate ("Ava", "Ava · draft
 * waiting", "Needs a person"), a chat visitor still on the site, stage, owner, unread. While the list is picking
 * rows to delete (`pick`), a tick box stands where the picture was and pressing the row ticks it.
 */
export function ConversationRow({
  c,
  href,
  selected,
  myUserId,
  waitThreshold,
  timezone,
  onOpen,
  draftWaiting = false,
  hasDraft = false,
  pick,
  menu,
  folderShown = null,
}: {
  c: ConversationSummary;
  href: string;
  selected: boolean;
  myUserId: string;
  waitThreshold: number;
  timezone: string;
  onOpen?: () => void;
  /** The teammate's reply waits for someone's OK. */
  draftWaiting?: boolean;
  /** The person started a reply here and hasn't sent it (kept on this device, `lib/inbox-drafts.ts`). */
  hasDraft?: boolean;
  /** Picking rows to delete: whether this one is ticked, and ticking it. */
  pick?: { readonly on: boolean; readonly toggle: (shift: boolean) => void };
  /** Its right-click and ⋯ menu (components/ui/row-menu.tsx). */
  menu?: () => readonly RowMenuItem[];
  /** The folder whose list this is, so its rows don't each name it. */
  folderShown?: string | null;
}) {
  const unread = c.unreadTotal > 0;
  const chips = conversationChips(c, {
    waitThreshold,
    draftWaiting,
    timeZone: timezone,
    folderShown,
  });
  const row =
    'flex w-full gap-3 border-b border-border px-3.5 py-3 text-left transition-colors max-md:min-h-[76px] md:px-4';
  const body = (
    <div className="min-w-0 flex-1">
      <div className="flex items-center gap-1.5">
        <span className={cn('truncate text-sm', unread ? 'font-semibold' : 'font-medium')}>
          {rowName(c)}
        </span>
        {c.channel === 'email' ? (
          <Mail
            className="h-3.5 w-3.5 flex-none text-text-3"
            strokeWidth={1.5}
            aria-label="Email"
          />
        ) : c.channel === 'chat' ? (
          <WebsiteIcon />
        ) : c.channel === 'portal' ? (
          <DoorOpen
            className="h-3.5 w-3.5 flex-none text-text-3"
            strokeWidth={1.5}
            aria-label="Client portal"
          />
        ) : c.channel === 'messenger' || c.channel === 'instagram' ? (
          <SocialMark channel={c.channel} className="text-text-3" />
        ) : (
          <MessageCircle
            className="hidden h-3.5 w-3.5 flex-none text-text-3 md:block"
            strokeWidth={1.5}
            aria-label="Text messages"
          />
        )}
        <span
          className={cn(
            'ml-auto whitespace-nowrap text-xs',
            unread ? 'font-semibold text-accent-text' : 'text-text-3',
          )}
        >
          {listTime(c.lastMessageAt ?? c.createdAt)}
        </span>
      </div>
      <p
        className={cn(
          'mt-0.5 line-clamp-2 text-[13px] leading-[1.4]',
          unread ? 'text-text' : 'text-text-2',
        )}
      >
        {previewLine(c, myUserId)}
      </p>
      <div className="mt-[7px] flex min-h-5 items-center gap-1.5">
        {hasDraft ? (
          <Pill icon={PencilLine} className="text-danger-text" testId="row-my-draft">
            <span title={MY_DRAFT_WORDS.rowTitle}>{MY_DRAFT_WORDS.tag}</span>
          </Pill>
        ) : null}
        {chips.map((chip, i) => (
          <Chip key={i} chip={chip} />
        ))}
        <span className="flex-1" />
        {c.assignee ? (
          <span title={assignedToLabel(c.assignee.fullName)}>
            <Avatar name={c.assignee.fullName} seed={c.assignee.id} size="sm" />
          </span>
        ) : null}
        <CountBadge count={c.unreadTotal} />
      </div>
    </div>
  );
  if (pick)
    return (
      <label
        data-testid={`conversation-pick-${c.id}`}
        className={cn(row, 'cursor-pointer', pick.on ? 'bg-accent-soft' : 'hover:bg-card-2')}
      >
        <span className="flex h-8 w-8 flex-none items-center justify-center">
          <input
            type="checkbox"
            checked={pick.on}
            onChange={(e) => pick.toggle((e.nativeEvent as MouseEvent).shiftKey === true)}
            aria-label={`Select ${rowName(c)}`}
            className="h-[18px] w-[18px] cursor-pointer accent-accent"
          />
        </span>
        {body}
      </label>
    );
  const link = (
    <Link
      href={href}
      onClick={onOpen}
      onContextMenu={menu ? onRowContextMenu(menu) : undefined}
      aria-current={selected ? 'page' : undefined}
      // J and K open the next and the one before (keyboard-shortcuts.tsx).
      data-nav-row="open"
      data-testid={`conversation-row-${c.id}`}
      className={cn(row, selected ? 'bg-accent-soft' : 'hover:bg-card-2')}
    >
      <ContactAvatar
        person={c.person}
        chat={c.channel === 'chat'}
        social={c.channel === 'messenger' || c.channel === 'instagram' ? c.channel : null}
      />
      {body}
    </Link>
  );
  if (!menu) return link;
  // The ⋯ sits over the row's right edge on hover (a computer), beside the Link rather than in it.
  return (
    <div className="group/row relative">
      {link}
      <RowMenuButton
        items={menu}
        label={ROW_MENU_WORDS.actionsFor(rowName(c))}
        className="absolute bottom-2 right-2 hidden bg-card shadow-1 focus-visible:flex md:group-hover/row:inline-flex"
        testId={`conversation-menu-${c.id}`}
      />
    </div>
  );
}
