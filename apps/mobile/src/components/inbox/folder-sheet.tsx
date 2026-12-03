import { MAIL_FOLDER_WORDS, mailFolderNameProblem } from '@hfos/core';
import type { LucideIcon } from 'lucide-react-native';
import * as React from 'react';
import { Pressable, View } from 'react-native';

import { Folder, FolderPlus, Inbox } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Input } from '@/components/ui/input';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { makeFolder, moveToFolder } from '@/inbox/actions';
import { cn } from '@/lib/utils';

/**
 * Move to folder on the phone, as the web's (2 Dec 2026, "Like Gmail"): the business's folders to pick from, Move to
 * Inbox while it's in one, and a new folder made on the spot and moved into. Moving it takes it out of the Inbox until
 * the customer writes again.
 */
export function MoveToFolderSheet({
  open,
  onClose,
  workspaceId,
  folders,
  conversationIds,
  rows = 1,
  current,
  onMoved,
}: {
  open: boolean;
  onClose: () => void;
  workspaceId: string;
  folders: readonly { readonly id: string; readonly name: string }[];
  /** Every lane of the row picked: a customer's lanes move with their row. */
  conversationIds: readonly string[];
  /** How many rows that is, for the words. */
  rows?: number;
  /** The folder they're in, when they are. */
  current: string | null;
  onMoved?: () => void;
}) {
  const [busy, setBusy] = React.useState(false);
  const [making, setMaking] = React.useState(false);
  const [name, setName] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!open) {
      setMaking(false);
      setName('');
      setError(null);
    }
  }, [open]);

  async function go(folder: { id: string; name: string } | null) {
    setBusy(true);
    const moved = await moveToFolder(workspaceId, conversationIds, folder, rows);
    setBusy(false);
    if (moved > 0) {
      onClose();
      onMoved?.();
    }
  }

  async function make() {
    const problem = mailFolderNameProblem(name, folders);
    if (problem) return setError(problem);
    setBusy(true);
    try {
      const made = await makeFolder(workspaceId, name);
      setBusy(false);
      if (made) await go(made);
    } catch (e) {
      setBusy(false);
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={making ? MAIL_FOLDER_WORDS.newTitle : MAIL_FOLDER_WORDS.moveTitle(rows)}
      description={making ? MAIL_FOLDER_WORDS.about : MAIL_FOLDER_WORDS.moveAbout}
      scroll={folders.length > 5}
      testID="move-folder-sheet"
    >
      {making ? (
        <View className="mt-3 gap-3">
          <View className="gap-1.5">
            <Text className="text-[13px] font-medium text-text-2">{MAIL_FOLDER_WORDS.name}</Text>
            <Input
              value={name}
              onChangeText={(t) => {
                setName(t);
                setError(null);
              }}
              placeholder={MAIL_FOLDER_WORDS.placeholder}
              maxLength={80}
              autoFocus
              returnKeyType="done"
              onSubmitEditing={() => void make()}
              invalid={!!error}
              accessibilityLabel={MAIL_FOLDER_WORDS.name}
              testID="folder-name"
            />
            {error ? (
              <Text className="text-[13px] text-danger-text" testID="folder-name-error">
                {error}
              </Text>
            ) : null}
          </View>
          <Button loading={busy} onPress={() => void make()} testID="folder-save">
            {MAIL_FOLDER_WORDS.makeAndMove}
          </Button>
        </View>
      ) : (
        <View className="mt-2 overflow-hidden rounded-card border border-border bg-card">
          {current ? (
            <Choice
              icon={Inbox}
              label={MAIL_FOLDER_WORDS.moveToInbox}
              disabled={busy}
              onPress={() => void go(null)}
              testID="move-folder-inbox"
            />
          ) : null}
          {folders.length === 0 ? (
            <Text
              className={cn(
                'px-4 py-3 text-[14.5px] text-text-3',
                current && 'border-t border-border',
              )}
            >
              {MAIL_FOLDER_WORDS.moveNone}
            </Text>
          ) : (
            folders.map((f, i) => (
              <Choice
                key={f.id}
                icon={Folder}
                label={f.name}
                on={f.id === current}
                disabled={busy}
                divider={i > 0 || !!current}
                onPress={() => void go(f)}
                testID={`move-folder-${f.id}`}
              />
            ))
          )}
          <Choice
            icon={FolderPlus}
            label={MAIL_FOLDER_WORDS.newFolder}
            disabled={busy}
            divider
            accent
            onPress={() => setMaking(true)}
            testID="move-folder-new"
          />
        </View>
      )}
    </Sheet>
  );
}

function Choice({
  icon,
  label,
  on,
  disabled,
  divider,
  accent,
  onPress,
  testID,
}: {
  icon: LucideIcon;
  label: string;
  on?: boolean;
  disabled?: boolean;
  divider?: boolean;
  accent?: boolean;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      role="button"
      accessibilityState={{ selected: !!on, disabled: !!disabled || !!on }}
      disabled={disabled || on}
      onPress={onPress}
      testID={testID}
      className={cn(
        'min-h-12 flex-row items-center gap-3 px-4 active:bg-card-2',
        divider && 'border-t border-border',
        (disabled || on) && 'opacity-60',
      )}
    >
      <Icon as={icon} className={cn('size-[18px]', accent ? 'text-accent-text' : 'text-text-3')} />
      <Text
        numberOfLines={1}
        className={cn(
          'min-w-0 flex-1 text-base',
          on && 'font-semibold',
          accent && 'text-accent-text',
        )}
      >
        {label}
      </Text>
    </Pressable>
  );
}
