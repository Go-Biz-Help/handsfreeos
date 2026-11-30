-- =============================================================================
-- Each business's email goes out through its own Postmark server (Chris asked
-- for it, 2026-11-29: one business's mail must not put the others at risk).
--
--        Postmark pauses sending per server (or per stream), and advises a
--        server per customer for a platform that sends on its customers'
--        behalf. Until now every business sent through the one shared server,
--        so one business's bounces or spam complaints counted against all.
--
--        The worker makes a business's server the first time it sends an
--        email, with our events webhook on its streams, and keeps its token
--        here, sealed as every provider secret is. Until the server is ready,
--        and whenever Postmark has no room for another, the business keeps
--        sending through the shared server (docs/operations.md, "Postmark
--        Part O").
--
--        A row only the worker writes, as `telephony_accounts` is: people see
--        whether it's ready, never its token. It goes with the business when
--        the business is deleted.
-- =============================================================================

create table app.email_servers (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null unique references app.workspaces (id) on delete cascade,
  -- Postmark's id for the server, once it's made.
  provider_server_id text unique,
  -- Its server token, sealed (the worker's sealer), and the key that sealed it.
  token_enc text,
  key_id text,
  -- Its Broadcasts stream for campaign email; null sends campaigns through the shared server's.
  broadcast_stream text,
  -- Which events webhook it was hooked up with (a digest of its address and credentials): one hooked up with an
  -- older one, before the webhook password changed, is hooked up again.
  hook_digest text,
  -- opening: being made, or to be made again; ready: mail goes through it; full: Postmark had no room.
  status text not null default 'opening' check (status in ('opening', 'ready', 'full')),
  last_error text,
  -- When the worker last tried to make it: a business turned away as full is tried again a day later.
  checked_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger email_servers_updated_at before update on app.email_servers
  for each row execute function private.set_updated_at();
create trigger email_servers_immutable before update on app.email_servers
  for each row execute function private.forbid_tenant_column_change('workspace_id');

alter table app.email_servers enable row level security;

create policy email_servers_select on app.email_servers for select to authenticated
  using (workspace_id in (select private.accessible_workspace_ids()));
create policy email_servers_service_all on app.email_servers for all to service_actor
  using (workspace_id = private.system_scope_workspace())
  with check (workspace_id = private.system_scope_workspace());

grant select (id, workspace_id, status, last_error, checked_at, created_at, updated_at)
  on app.email_servers to authenticated;
grant select, insert, update on app.email_servers to service_actor;
revoke all on app.email_servers from anon;
