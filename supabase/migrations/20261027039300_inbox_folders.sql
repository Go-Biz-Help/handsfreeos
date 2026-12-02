-- =============================================================================
-- Folders in the Inbox (a customer, 1 Dec 2026: "As long as I can create folders
-- and filter what's in the inbox by email address that's basically all I need").
--        The owner chose how they work on 2 Dec 2026, "Like Gmail":
--        - app.mail_folders: the business's folders, shared by everyone on the
--          team. Everyone with the Inbox reads them, makes them, renames them and
--          takes them away, as they file conversations.
--        - app.conversations.mail_folder_id: the folder a conversation is in.
--        - app.conversations.filed_at: set when it was moved there, which takes
--          it out of the Inbox. A new message from the customer brings it back
--          to the Inbox (filed_at goes back to null) and it stays in its folder,
--          as Gmail's labels do. Moving it back to the Inbox takes it out of the
--          folder too.
--        Taking a folder away leaves its conversations in the Inbox, out of any
--        folder: the command does that before it deletes the row, and the
--        foreign key's `set null` is only the last word. Nothing else changes:
--        the column names a folder, and `folder` (Other mail, Spam) stays what
--        it was.
-- =============================================================================

create table app.mail_folders (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references app.workspaces (id) on delete cascade,
  -- What the team calls it: "Clients", "Invoices", "Vendors".
  name text not null check (length(btrim(name)) between 1 and 60),
  created_by uuid references app.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table app.mail_folders is
  'The business''s Inbox folders (20261027039300), shared by the team. A conversation in one is out of the Inbox until its customer writes again.';
-- Two folders with the same name are two folders nobody can tell apart.
create unique index mail_folders_name on app.mail_folders (workspace_id, lower(btrim(name)));
create index mail_folders_created_by_idx on app.mail_folders (created_by);
create trigger mail_folders_updated_at before update on app.mail_folders
  for each row execute function private.set_updated_at();
create trigger mail_folders_immutable before update on app.mail_folders
  for each row execute function private.forbid_tenant_column_change('workspace_id', 'created_by');

alter table app.mail_folders enable row level security;
create policy mail_folders_select on app.mail_folders for select to authenticated
  using (workspace_id in (select private.accessible_workspace_ids()));
create policy mail_folders_insert on app.mail_folders for insert to authenticated
  with check (private.has_permission(workspace_id, 'inbox.use') and created_by = (select auth.uid()));
create policy mail_folders_update on app.mail_folders for update to authenticated
  using (private.has_permission(workspace_id, 'inbox.use'))
  with check (private.has_permission(workspace_id, 'inbox.use'));
create policy mail_folders_delete on app.mail_folders for delete to authenticated
  using (private.has_permission(workspace_id, 'inbox.use'));
create policy mail_folders_service_all on app.mail_folders for all to service_actor
  using (workspace_id = private.system_scope_workspace())
  with check (workspace_id = private.system_scope_workspace());

revoke all on app.mail_folders from public, anon;
grant select, insert, delete on app.mail_folders to authenticated;
grant update (name) on app.mail_folders to authenticated;
grant select, insert, update, delete on app.mail_folders to service_actor;

-- ---------- a conversation's folder ----------
alter table app.conversations
  add column mail_folder_id uuid references app.mail_folders (id) on delete set null,
  add column filed_at timestamptz;
comment on column app.conversations.mail_folder_id is
  'The Inbox folder it is in (app.mail_folders), or null. conversation.move_to_folder sets it.';
comment on column app.conversations.filed_at is
  'When it was moved into its folder, which took it out of the Inbox; null while it shows in the Inbox. A new message from the customer sets it back to null, and the folder stays.';
-- A folder lists its conversations newest first, as the Inbox does.
create index conversations_mail_folder_idx on app.conversations (workspace_id, mail_folder_id, last_message_at desc)
  where mail_folder_id is not null;

-- ---------- on the phone ----------
-- The phone lists the folders and keeps a filed conversation out of its Inbox (apps/sync/sync-config.yaml,
-- business_v1); the conversations' two new columns ride on the table already published.
grant select on app.mail_folders to hfos_sync;
alter publication powersync add table app.mail_folders;
