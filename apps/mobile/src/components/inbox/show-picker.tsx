import {
  INBOX_SHOW,
  INBOX_SHOW_LABELS,
  INBOX_SHOW_NOTES,
  MAIL_FOLDER_WORDS,
  unreadLabel,
  type InboxShowKey,
  type MailFolderCount,
} from '@hfos/core';
import * as React from 'react';
import { Pressable, View } from 'react-native';

import { Check, ChevronDown, Folder, Inbox, ShieldAlert } from '@/components/icons';
import { FilterChip } from '@/components/ui/filter-chip';
import { Icon } from '@/components/ui/icon';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

/** The phone's choices: the web's, less Archived, since archived conversations never reach the phone. */
export const PHONE_SHOW = INBOX_SHOW.filter((k) => k !== 'archived');
const ICONS: Partial<Record<InboxShowKey, typeof Inbox>> = { other: Inbox, spam: ShieldAlert };

/**
 * What the Inbox shows, from one chip (Chris, 2026-11-11), as the web's menu beside its search: All (where it starts,
 * 2026-12-02), Open, Snoozed and Closed, then Other mail and Spam, then the business's own folders (2 Dec 2026, "Like
 * Gmail"). The person's own mail is in each beside the team's, marked "Only you", so nothing here opens a page of its
 * own. A dot on the chip means something unread waits in Other mail.
 */
export function ShowPicker({
  value,
  counts,
  onPick,
  folders = [],
  folderId = null,
  onPickFolder,
}: {
  value: InboxShowKey;
  counts: { other: number; spam: number };
  onPick: (key: InboxShowKey) => void;
  folders?: readonly MailFolderCount[];
  /** The folder on screen, when one is. */
  folderId?: string | null;
  onPickFolder?: (folderId: string) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const inFolder = folderId ? (folders.find((f) => f.id === folderId) ?? null) : null;
  const put = value === 'other' || value === 'spam' || !!folderId;
  const PutIcon = folderId ? Folder : ICONS[value];
  const dot = counts.other > 0 && value !== 'other';
  return (
    <>
      <FilterChip
        label={folderId ? (inFolder?.name ?? MAIL_FOLDER_WORDS.heading) : INBOX_SHOW_LABELS[value]}
        on={put}
        onPress={() => setOpen(true)}
        accessibilityLabel={`Show: ${folderId ? (inFolder?.name ?? MAIL_FOLDER_WORDS.heading) : INBOX_SHOW_LABELS[value]}${dot ? `. ${INBOX_SHOW_NOTES.otherUnread}` : ''}`}
        icon={PutIcon ? <Icon as={PutIcon} className="size-3.5 text-accent-text" /> : undefined}
        trailing={
          <>
            {dot ? (
              <View className="size-[7px] rounded-full bg-accent" testID="inbox-show-dot" />
            ) : null}
            <Icon
              as={ChevronDown}
              className={cn('size-3.5', put ? 'text-accent-text' : 'text-text-3')}
            />
          </>
        }
        testID="inbox-show"
      />
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title="Show"
        scroll={folders.length > 3}
        testID="inbox-show-sheet"
      >
        <View className="mt-2 overflow-hidden rounded-card border border-border bg-card">
          {PHONE_SHOW.map((key, i) => {
            const on = !folderId && key === value;
            const KeyIcon = ICONS[key];
            const count = key === 'other' ? counts.other : key === 'spam' ? counts.spam : 0;
            return (
              <Pressable
                key={key}
                role="radio"
                accessibilityState={{ checked: on }}
                onPress={() => {
                  setOpen(false);
                  if (!on || folderId) onPick(key);
                }}
                testID={`inbox-show-${key}`}
                className={cn(
                  'min-h-12 flex-row items-center gap-3 px-4 active:bg-card-2',
                  i > 0 && 'border-t border-border',
                )}
              >
                {KeyIcon ? <Icon as={KeyIcon} className="size-[18px] text-text-3" /> : null}
                <Text className={cn('min-w-0 flex-1 text-base', on && 'font-semibold')}>
                  {INBOX_SHOW_LABELS[key]}
                </Text>
                {count > 0 ? (
                  <View
                    className={cn(
                      'h-[22px] min-w-[22px] items-center justify-center rounded-full px-1.5',
                      key === 'spam' ? 'bg-border' : 'bg-accent',
                    )}
                    testID={`inbox-show-${key}-count`}
                  >
                    <Text
                      className={cn(
                        'text-xs font-semibold',
                        key === 'spam' ? 'text-text-2' : 'text-white',
                      )}
                    >
                      {unreadLabel(count)}
                    </Text>
                  </View>
                ) : null}
                {on ? <Icon as={Check} className="size-[18px] text-accent-text" /> : null}
              </Pressable>
            );
          })}
        </View>
        {folders.length > 0 && onPickFolder ? (
          <>
            <Text className="mb-1.5 mt-4 px-1 text-[13px] font-semibold uppercase tracking-wide text-text-3">
              {MAIL_FOLDER_WORDS.heading}
            </Text>
            <View
              className="overflow-hidden rounded-card border border-border bg-card"
              testID="inbox-folders"
            >
              {folders.map((f, i) => {
                const on = f.id === folderId;
                return (
                  <Pressable
                    key={f.id}
                    role="radio"
                    accessibilityState={{ checked: on }}
                    onPress={() => {
                      setOpen(false);
                      if (!on) onPickFolder(f.id);
                    }}
                    testID={`inbox-folder-${f.id}`}
                    className={cn(
                      'min-h-12 flex-row items-center gap-3 px-4 active:bg-card-2',
                      i > 0 && 'border-t border-border',
                    )}
                  >
                    <Icon as={Folder} className="size-[18px] text-text-3" />
                    <Text
                      numberOfLines={1}
                      className={cn('min-w-0 flex-1 text-base', on && 'font-semibold')}
                    >
                      {f.name}
                    </Text>
                    {f.unread > 0 ? (
                      <View className="h-[22px] min-w-[22px] items-center justify-center rounded-full bg-accent px-1.5">
                        <Text className="text-xs font-semibold text-white">
                          {unreadLabel(f.unread)}
                        </Text>
                      </View>
                    ) : null}
                    {on ? <Icon as={Check} className="size-[18px] text-accent-text" /> : null}
                  </Pressable>
                );
              })}
            </View>
          </>
        ) : null}
      </Sheet>
    </>
  );
}
