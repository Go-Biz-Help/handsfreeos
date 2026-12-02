'use client';
import { MAIL_FOLDER_WORDS, mailFolderNameProblem, type MailFolderCount } from '@hfos/core';
import { Folder, FolderPlus, Inbox } from 'lucide-react';
import { useId, useState } from 'react';
import { toast } from 'sonner';
import { askFirst } from '@/components/ui/ask-first';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { apiBrowser, errorMessage, unwrap } from '@/lib/api/client';
import { cn } from '@/lib/utils';

/**
 * The Inbox's own folders on the web (a customer, 1 Dec 2026: "As long as I can create folders…"; the owner, 2 Dec:
 * "Like Gmail"): the team's, picked in the Show menu, made and renamed here, and conversations moved into one from a
 * conversation, a row's menu, or Select.
 */

/** Make a folder, or rename one. Resolves with the folder once it's saved. */
export function FolderNameDialog({
  workspaceId,
  open,
  onOpenChange,
  folders,
  renaming,
  onSaved,
}: {
  workspaceId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  folders: readonly MailFolderCount[];
  /** The folder being renamed; without it, a new one. */
  renaming?: { id: string; name: string } | null;
  onSaved: (folder: { id: string; name: string }) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open ? (
        <NameForm
          workspaceId={workspaceId}
          folders={folders}
          renaming={renaming ?? null}
          onSaved={(f) => {
            onOpenChange(false);
            onSaved(f);
          }}
        />
      ) : null}
    </Dialog>
  );
}

function NameForm({
  workspaceId,
  folders,
  renaming,
  onSaved,
}: {
  workspaceId: string;
  folders: readonly MailFolderCount[];
  renaming: { id: string; name: string } | null;
  onSaved: (folder: { id: string; name: string }) => void;
}) {
  const [name, setName] = useState(renaming?.name ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const id = useId();
  async function save() {
    const problem = mailFolderNameProblem(name, folders, renaming?.id);
    if (problem) return setError(problem);
    setBusy(true);
    try {
      const saved = renaming
        ? unwrap(
            await apiBrowser().POST('/v1/commands/mail_folder.rename', {
              body: { workspaceId, folderId: renaming.id, name: name.trim() },
            }),
          )
        : unwrap(
            await apiBrowser().POST('/v1/commands/mail_folder.create', {
              body: { workspaceId, name: name.trim() },
            }),
          );
      toast.success(
        renaming ? MAIL_FOLDER_WORDS.renamed(saved.name) : MAIL_FOLDER_WORDS.made(saved.name),
      );
      onSaved({ id: saved.folderId, name: saved.name });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <DialogContent
      title={renaming ? MAIL_FOLDER_WORDS.renameTitle : MAIL_FOLDER_WORDS.newTitle}
      description={MAIL_FOLDER_WORDS.about}
    >
      <form
        className="mt-4 flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Field label={MAIL_FOLDER_WORDS.name} htmlFor={id} error={error}>
          <Input
            id={id}
            value={name}
            maxLength={80}
            placeholder={MAIL_FOLDER_WORDS.placeholder}
            onChange={(e) => {
              setName(e.target.value);
              setError(null);
            }}
            aria-invalid={!!error || undefined}
            data-testid="folder-name"
          />
        </Field>
        <div className="flex justify-end">
          <Button type="submit" loading={busy} data-testid="folder-save">
            {renaming ? MAIL_FOLDER_WORDS.save : MAIL_FOLDER_WORDS.make}
          </Button>
        </div>
      </form>
    </DialogContent>
  );
}

/** Take a folder away, after asking. Its conversations go back to the Inbox. Resolves to whether it went. */
export async function removeFolder(workspaceId: string, folder: MailFolderCount): Promise<boolean> {
  const yes = await askFirst({
    title: MAIL_FOLDER_WORDS.removeTitle(folder.name),
    body: MAIL_FOLDER_WORDS.removeAbout(folder.count),
    yes: MAIL_FOLDER_WORDS.removeConfirm,
    danger: true,
  });
  if (!yes) return false;
  try {
    const out = unwrap(
      await apiBrowser().POST('/v1/commands/mail_folder.delete', {
        body: { workspaceId, folderId: folder.id },
      }),
    );
    toast.success(MAIL_FOLDER_WORDS.removed(folder.name, out.backInInbox));
    return true;
  } catch (e) {
    toast.error(errorMessage(e));
    return false;
  }
}

/**
 * Move conversations into a folder, or back to the Inbox. Each is its own command, so one refused leaves the rest
 * moved. Resolves to how many moved.
 */
export async function moveToFolder(
  workspaceId: string,
  conversationIds: readonly string[],
  folder: { id: string; name: string } | null,
  /** How many rows the person picked, for the words: a customer's lanes move with their row. */
  rows = conversationIds.length,
): Promise<number> {
  const out = await Promise.allSettled(
    conversationIds.map(async (conversationId) =>
      unwrap(
        await apiBrowser().POST('/v1/commands/conversation.move_to_folder', {
          body: { workspaceId, conversationId, folderId: folder?.id ?? null },
        }),
      ),
    ),
  );
  const failed = out.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
  const moved = out.length - failed.length;
  if (failed.length)
    toast.error(
      MAIL_FOLDER_WORDS.someFailed(failed.length, out.length, errorMessage(failed[0]!.reason)),
    );
  else if (folder) {
    const changed = out.some((r) => r.status === 'fulfilled' && r.value.changed);
    toast.success(
      changed
        ? MAIL_FOLDER_WORDS.moved(rows, folder.name)
        : MAIL_FOLDER_WORDS.alreadyThere(folder.name),
    );
  } else toast.success(MAIL_FOLDER_WORDS.movedToInbox(rows));
  return moved;
}

/**
 * "Move to folder": the business's folders to pick from, the Inbox when they're in one, and a new folder made on the
 * spot and moved into.
 */
export function MoveToFolderDialog({
  workspaceId,
  open,
  onOpenChange,
  folders,
  conversationIds,
  rows,
  current,
  onMoved,
}: {
  workspaceId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  folders: readonly MailFolderCount[];
  /** Every lane of the rows picked. */
  conversationIds: readonly string[];
  /** How many rows that is, for the words. */
  rows: number;
  /** The folder they're all in, when they are. */
  current: string | null;
  onMoved: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [making, setMaking] = useState(false);
  async function go(folder: { id: string; name: string } | null) {
    setBusy(true);
    const moved = await moveToFolder(workspaceId, conversationIds, folder, rows);
    setBusy(false);
    if (moved > 0) {
      onOpenChange(false);
      onMoved();
    }
  }
  return (
    <>
      <Dialog open={open && !making} onOpenChange={onOpenChange}>
        {open && !making ? (
          <DialogContent
            title={MAIL_FOLDER_WORDS.moveTitle(rows)}
            description={MAIL_FOLDER_WORDS.moveAbout}
          >
            <div className="mt-4 flex flex-col gap-1" data-testid="move-folder-list">
              {current ? (
                <FolderChoice
                  icon={Inbox}
                  label={MAIL_FOLDER_WORDS.moveToInbox}
                  disabled={busy}
                  onPick={() => void go(null)}
                  testId="move-folder-inbox"
                />
              ) : null}
              {folders.length === 0 ? (
                <p className="px-1 py-2 text-[13px] text-text-3">{MAIL_FOLDER_WORDS.moveNone}</p>
              ) : (
                folders.map((f) => (
                  <FolderChoice
                    key={f.id}
                    icon={Folder}
                    label={f.name}
                    on={f.id === current}
                    disabled={busy}
                    onPick={() => void go(f)}
                    testId={`move-folder-${f.id}`}
                  />
                ))
              )}
              <FolderChoice
                icon={FolderPlus}
                label={MAIL_FOLDER_WORDS.newFolder}
                disabled={busy}
                onPick={() => setMaking(true)}
                testId="move-folder-new"
                quiet
              />
            </div>
          </DialogContent>
        ) : null}
      </Dialog>
      <FolderNameDialog
        workspaceId={workspaceId}
        open={open && making}
        onOpenChange={(next) => {
          if (!next) setMaking(false);
        }}
        folders={folders}
        onSaved={(f) => {
          setMaking(false);
          void go(f);
        }}
      />
    </>
  );
}

function FolderChoice({
  icon: Icon,
  label,
  on,
  disabled,
  onPick,
  testId,
  quiet,
}: {
  icon: typeof Folder;
  label: string;
  on?: boolean;
  disabled?: boolean;
  onPick: () => void;
  testId: string;
  quiet?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled || on}
      aria-current={on || undefined}
      onClick={onPick}
      data-testid={testId}
      className={cn(
        'flex h-10 w-full items-center gap-2.5 rounded-control px-2.5 text-left text-sm outline-none transition-colors hover:bg-card-2 focus-visible:ring-[3px] focus-visible:ring-ring disabled:cursor-default disabled:opacity-60',
        on && 'bg-card-2 font-medium',
        quiet ? 'text-accent-text' : 'text-text',
      )}
    >
      <Icon className={cn('h-4 w-4 flex-none', quiet ? '' : 'text-text-3')} strokeWidth={1.5} />
      <span className="truncate">{label}</span>
    </button>
  );
}
