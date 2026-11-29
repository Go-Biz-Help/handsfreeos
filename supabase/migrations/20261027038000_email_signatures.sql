-- =============================================================================
-- Email signatures (the owner, 29 Nov 2026: "users need to be able to add a custom
-- email signature and a custom html email signature. should be in the email
-- settings and in the email setup cards of it as well but not required").
--        Then (29 Nov): "the individual emails should have one for each person
--        and the team emails should have one used for it".
--        - app.email_signatures: one person's signature in one business, for
--          the emails they write from their own address or their own mailbox.
--          A plain text one, an HTML one (the API cleans it before it is kept,
--          and the worker cleans it again before it sends), and whether it goes
--          on every email they write. Theirs alone to read and change, as their
--          Assistant routines are. Leaving the business, or deleting their
--          account, takes it away with their membership.
--        - signature_text and signature_html on app.email_addresses and
--          app.mailbox_connections: a team address's (or shared mailbox's) own
--          signature, used by whoever writes from it. Everyone here reads it,
--          as they read the address; those who manage email change it, as they
--          change the address. A person's own address keeps them empty.
--        - app.messages.signature: the signature an email went with, as it was
--          when it went ({ text, html }), so the thread shows what was sent and
--          a retry sends the same. Only an email a person wrote has one. The
--          phone's sync streams name their columns, so nothing changes there.
-- =============================================================================

create table app.email_signatures (
  workspace_id uuid not null references app.workspaces (id) on delete cascade,
  user_id uuid not null references app.users (id) on delete cascade,
  -- As typed; empty when they gave none.
  text text not null default '' check (char_length(text) <= 2000),
  -- Cleaned HTML; empty when they gave none.
  html text not null default '' check (char_length(html) <= 50000),
  -- On every email they write (they can still leave it off one); off, they add it to the ones they choose.
  auto boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);
comment on table app.email_signatures is
  'A person''s email signature in one business: plain text, HTML (cleaned), and whether it goes on every email they write. Theirs alone to read and change.';
create trigger email_signatures_updated_at before update on app.email_signatures
  for each row execute function private.set_updated_at();
create trigger email_signatures_immutable before update on app.email_signatures
  for each row execute function private.forbid_tenant_column_change('workspace_id', 'user_id');

alter table app.email_signatures enable row level security;
create policy email_signatures_select on app.email_signatures for select to authenticated
  using (user_id = (select auth.uid()) and workspace_id in (select private.accessible_workspace_ids()));
create policy email_signatures_insert on app.email_signatures for insert to authenticated
  with check (user_id = (select auth.uid()) and private.has_permission(workspace_id, 'inbox.use'));
create policy email_signatures_update on app.email_signatures for update to authenticated
  using (user_id = (select auth.uid()) and private.has_permission(workspace_id, 'inbox.use'))
  with check (user_id = (select auth.uid()));
-- Taking it off never needs more than being here.
create policy email_signatures_delete on app.email_signatures for delete to authenticated
  using (user_id = (select auth.uid()) and workspace_id in (select private.accessible_workspace_ids()));
create policy email_signatures_service_all on app.email_signatures for all to service_actor
  using (workspace_id = private.system_scope_workspace())
  with check (workspace_id = private.system_scope_workspace());

grant select, insert, delete on app.email_signatures to authenticated;
grant update (text, html, auto) on app.email_signatures to authenticated;
grant select, insert, update, delete on app.email_signatures to service_actor;
revoke all on app.email_signatures from anon;

-- ---------- leaving takes it away ----------
-- A person who leaves a business (or deletes their account: private.anonymize_user removes their memberships) leaves
-- no signature of theirs behind in it.
create or replace function private.email_signature_leaves()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from app.email_signatures s where s.workspace_id = old.workspace_id and s.user_id = old.user_id;
  return old;
end $$;
revoke all on function private.email_signature_leaves() from public;
create trigger workspace_memberships_email_signature_leaves after delete on app.workspace_memberships
  for each row execute function private.email_signature_leaves();

-- ---------- a team address's own signature ----------
alter table app.email_addresses
  add column signature_text text not null default '' check (char_length(signature_text) <= 2000),
  add column signature_html text not null default '' check (char_length(signature_html) <= 50000);
comment on column app.email_addresses.signature_text is
  'A team address''s own plain text signature, used by whoever writes from it. Empty for none, and on a person''s own address.';
comment on column app.email_addresses.signature_html is
  'A team address''s own HTML signature (cleaned by the API), used by whoever writes from it. Empty for none.';
grant update (signature_text, signature_html) on app.email_addresses to authenticated;

alter table app.mailbox_connections
  add column signature_text text not null default '' check (char_length(signature_text) <= 2000),
  add column signature_html text not null default '' check (char_length(signature_html) <= 50000);
comment on column app.mailbox_connections.signature_text is
  'A shared mailbox''s own plain text signature, used by whoever writes from it. Empty for none.';
comment on column app.mailbox_connections.signature_html is
  'A shared mailbox''s own HTML signature (cleaned by the API), used by whoever writes from it. Empty for none.';
grant select (signature_text, signature_html), update (signature_text, signature_html)
  on app.mailbox_connections to authenticated;

-- ---------- the signature an email went with ----------
alter table app.messages
  add column signature jsonb check (signature is null or jsonb_typeof(signature) = 'object');
comment on column app.messages.signature is
  'The signature a person''s email went with, as it was then: { text, html } (html null when it had none).';
