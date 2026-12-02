/**
 * The business's own Inbox folders (a customer, 1 Dec 2026: "As long as I can create folders and filter what's in the
 * inbox by email address that's basically all I need"), worked the way the owner chose on 2 Dec 2026, "Like Gmail":
 *
 * - Folders are the team's: everyone with the Inbox sees them, makes them, renames them and takes them away.
 * - Moving a conversation into one takes it out of the Inbox. A new message from the customer brings it back to the
 *   Inbox, and it stays in its folder (the receiving code clears `filed_at`, not `mail_folder_id`).
 * - Moving it back to the Inbox takes it out of the folder too.
 * - Taking a folder away puts its conversations back in the Inbox, in no folder.
 *
 * These are not Other mail and Spam (M19, `conversation.move`), which decide whether a thread wakes the AI teammate,
 * workflows and push. A folder only decides where a conversation is listed.
 */
import { and, eq, sql } from 'drizzle-orm';
import { conversations, mailFolders } from '@hfos/db/schema';
import { HfosError } from '../errors';
import { userIdOf } from '../kernel/actor';
import { defineCommand } from '../kernel/define';
import { changeMoment } from '../kernel/moment';
import type { CommandContext } from '../kernel/types';
import { loadConversation } from '../messaging/store';
import {
  ConversationFileInput,
  ConversationFileOutput,
  MailFolderCreateInput,
  MailFolderCreateOutput,
  MailFolderDeleteInput,
  MailFolderDeleteOutput,
  MailFolderRenameInput,
  MailFolderRenameOutput,
} from '../schemas/conversation';

const inWorkspace = (i: { workspaceId: string }) => ({
  kind: 'workspace' as const,
  workspaceId: i.workspaceId,
});

/** At most this many folders in a business: a list longer than this is a list nobody files into. */
export const MAIL_FOLDER_LIMIT = 100;

const folderGone = () =>
  HfosError.notFound(
    'That folder isn’t there anymore. Someone on your team may have taken it away. Refresh to see the folders you have.',
  );

async function loadFolder(ctx: CommandContext, folderId: string) {
  const [f] = await ctx.tx
    .select()
    .from(mailFolders)
    .where(and(eq(mailFolders.id, folderId), eq(mailFolders.workspaceId, ctx.scope.workspaceId!)));
  if (!f) throw folderGone();
  return f;
}

/** The business's folder with this name, whatever its case or spaces (mail_folders_name), other than `except`. */
async function sameName(ctx: CommandContext, name: string, except?: string) {
  const [f] = await ctx.tx
    .select({ id: mailFolders.id, name: mailFolders.name })
    .from(mailFolders)
    .where(
      and(
        eq(mailFolders.workspaceId, ctx.scope.workspaceId!),
        sql`lower(btrim(${mailFolders.name})) = lower(btrim(${name}))`,
        except ? sql`${mailFolders.id} <> ${except}` : undefined,
      ),
    );
  return f ?? null;
}

const nameTaken = (name: string) =>
  HfosError.rule(
    'mail_folder_name_taken',
    409,
    `There’s a folder called ${name} already. Give this one another name, or move conversations into ${name}.`,
  );

export const mailFolderCreate = defineCommand({
  name: 'mail_folder.create',
  description:
    'Make a folder in the Inbox ("Clients", "Invoices"), shared by the team, to move conversations into.',
  risk: 1,
  input: MailFolderCreateInput,
  output: MailFolderCreateOutput,
  permission: 'inbox.use',
  scope: inWorkspace,
  emits: ['mail_folder.created'],
  async handler(ctx, input) {
    const taken = await sameName(ctx, input.name);
    if (taken) throw nameTaken(taken.name);
    const [{ n }] = (await ctx.tx
      .select({ n: sql<number>`count(*)::int` })
      .from(mailFolders)
      .where(eq(mailFolders.workspaceId, ctx.scope.workspaceId!))) as [{ n: number }];
    if (n >= MAIL_FOLDER_LIMIT)
      throw HfosError.rule(
        'mail_folder_limit',
        409,
        `Your Inbox has ${MAIL_FOLDER_LIMIT} folders, which is as many as it holds. Take one away you don’t use, then make this one.`,
      );
    const [f] = await ctx.tx
      .insert(mailFolders)
      .values({
        workspaceId: ctx.scope.workspaceId!,
        name: input.name,
        createdBy: userIdOf(ctx.actor),
      })
      .returning({ id: mailFolders.id, name: mailFolders.name });
    await ctx.emit({
      type: 'mail_folder.created',
      entityType: 'mail_folder',
      entityId: f!.id,
      payload: { name: f!.name },
      after: { folder: f!.name },
    });
    return { folderId: f!.id, name: f!.name };
  },
});

export const mailFolderRename = defineCommand({
  name: 'mail_folder.rename',
  description: 'Rename one of the Inbox’s folders. The conversations in it stay there.',
  risk: 1,
  input: MailFolderRenameInput,
  output: MailFolderRenameOutput,
  permission: 'inbox.use',
  scope: inWorkspace,
  emits: ['mail_folder.renamed'],
  async handler(ctx, input) {
    const f = await loadFolder(ctx, input.folderId);
    if (f.name === input.name) return { folderId: f.id, name: f.name, changed: false };
    const taken = await sameName(ctx, input.name, f.id);
    if (taken) throw nameTaken(taken.name);
    await ctx.tx
      .update(mailFolders)
      .set({ name: input.name })
      .where(eq(mailFolders.id, f.id));
    await ctx.emit({
      type: 'mail_folder.renamed',
      entityType: 'mail_folder',
      entityId: f.id,
      payload: { from: f.name, to: input.name },
      before: { folder: f.name },
      after: { folder: input.name },
    });
    return { folderId: f.id, name: input.name, changed: true };
  },
});

export const mailFolderDelete = defineCommand({
  name: 'mail_folder.delete',
  description:
    'Take a folder away. Its conversations go back to the Inbox; none of their messages are deleted.',
  risk: 2,
  input: MailFolderDeleteInput,
  output: MailFolderDeleteOutput,
  permission: 'inbox.use',
  scope: inWorkspace,
  emits: ['mail_folder.deleted'],
  async handler(ctx, input) {
    const [f] = await ctx.tx
      .select()
      .from(mailFolders)
      .where(
        and(
          eq(mailFolders.id, input.folderId),
          eq(mailFolders.workspaceId, ctx.scope.workspaceId!),
        ),
      );
    if (!f) return { folderId: input.folderId, deleted: false, backInInbox: 0 };
    // Back to the Inbox first, filed or not, so nothing is left out of every box when the row goes. The foreign key's
    // `set null` would clear the folder, but not `filed_at`.
    const back = await ctx.tx
      .update(conversations)
      .set({ mailFolderId: null, filedAt: null })
      .where(
        and(eq(conversations.workspaceId, f.workspaceId), eq(conversations.mailFolderId, f.id)),
      )
      .returning({ id: conversations.id });
    await ctx.tx.delete(mailFolders).where(eq(mailFolders.id, f.id));
    await ctx.emit({
      type: 'mail_folder.deleted',
      entityType: 'mail_folder',
      entityId: f.id,
      payload: { name: f.name, backInInbox: back.length },
      before: { folder: f.name },
      after: { backInInbox: back.length },
    });
    return { folderId: f.id, deleted: true, backInInbox: back.length };
  },
});

export const conversationFile = defineCommand({
  name: 'conversation.move_to_folder',
  description:
    'Move a conversation into one of the Inbox’s folders, which takes it out of the Inbox until the customer writes again; or, with no folder, back to the Inbox and out of its folder.',
  risk: 1,
  input: ConversationFileInput,
  output: ConversationFileOutput,
  permission: 'inbox.use',
  scope: inWorkspace,
  emits: ['conversation.filed'],
  async handler(ctx, input) {
    const c = await loadConversation(ctx, input.conversationId);
    const to = input.folderId ? await loadFolder(ctx, input.folderId) : null;
    const from = c.mailFolderId
      ? await ctx.tx
          .select({ name: mailFolders.name })
          .from(mailFolders)
          .where(eq(mailFolders.id, c.mailFolderId))
          .then((r) => r[0]?.name ?? null)
      : null;
    // Already in that folder and out of the Inbox, or already in the Inbox in no folder.
    const already = to
      ? c.mailFolderId === to.id && c.filedAt !== null
      : c.mailFolderId === null && c.filedAt === null;
    if (already) return { conversationId: c.id, folderId: to?.id ?? null, changed: false };
    await ctx.tx
      .update(conversations)
      .set(
        to
          ? { mailFolderId: to.id, filedAt: changeMoment(ctx.meta) }
          : { mailFolderId: null, filedAt: null },
      )
      .where(eq(conversations.id, c.id));
    await ctx.emit({
      type: 'conversation.filed',
      entityType: 'conversation',
      entityId: c.id,
      payload: { from: c.mailFolderId, to: to?.id ?? null },
      before: { folder: from ?? 'the Inbox' },
      after: { folder: to?.name ?? 'the Inbox', with: c.counterpart },
    });
    return { conversationId: c.id, folderId: to?.id ?? null, changed: true };
  },
});

export const inboxFolderCommands = [
  mailFolderCreate,
  mailFolderRename,
  mailFolderDelete,
  conversationFile,
];
