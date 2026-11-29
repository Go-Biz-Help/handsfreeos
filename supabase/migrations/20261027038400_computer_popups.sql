-- Pop-ups on the computer (the owner, 2026-11-29: "All 4, plus computer pop-ups" for task reminders).
--
-- app.web_push_subscriptions is one browser a person turned pop-ups on in, as the phone's push_devices is one app
-- install: the address its push service gave it (the endpoint) and the two keys a push to it is sealed with. The
-- worker sends a business's pushes to them beside the phones, under the same switches, and keeps each under the
-- person's bell as it does a phone's. Rows are turned off, never deleted.
--
-- private.web_push_key holds HandsFreeOS's own key for signing those pushes (VAPID). The worker makes it the first
-- time it starts and seals the private half with its own key (WORKER_ENCRYPTION_KEY) before it gets here, so the
-- database and its backups never see it. A browser needs the public half to sign up: private.web_push_public_key()
-- gives anyone signed in that, and nothing else.

create table app.web_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references app.users (id) on delete cascade,
  -- The push service's address for this browser: Google's, Mozilla's, Apple's or Microsoft's (core's
  -- WEB_PUSH_HOSTS says which; the worker checks again before sending to it).
  endpoint text not null check (endpoint ~ '^https://[^[:space:]]+$' and length(endpoint) <= 1000),
  -- The browser's public key (65 bytes) and its auth secret (16 bytes), base64url.
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{80,100}={0,2}$'),
  auth text not null check (auth ~ '^[A-Za-z0-9_-]{16,32}={0,2}$'),
  -- "Chrome on Mac", from the browser.
  device_name text check (device_name is null or length(btrim(device_name)) between 1 and 120),
  last_seen_at timestamptz not null default now(),
  -- person: turned off in Settings → Account; signed_out: the person signed out in this browser; gone: its push
  -- service says it's no longer there (the worker's); replaced: someone else turned pop-ups on in this browser.
  disabled_at timestamptz,
  disabled_reason text check (disabled_reason is null
    or disabled_reason in ('person', 'signed_out', 'gone', 'replaced')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((disabled_at is null) = (disabled_reason is null)),
  constraint web_push_subscriptions_user_endpoint_key unique (user_id, endpoint)
);
-- A browser is live for one person at a time.
create unique index web_push_subscriptions_live_endpoint_key on app.web_push_subscriptions (endpoint)
  where disabled_at is null;
create index web_push_subscriptions_user_idx on app.web_push_subscriptions (user_id) where disabled_at is null;
create trigger web_push_subscriptions_updated_at before update on app.web_push_subscriptions
  for each row execute function private.set_updated_at();
create trigger web_push_subscriptions_immutable before update on app.web_push_subscriptions
  for each row execute function private.forbid_tenant_column_change('user_id', 'endpoint');

comment on table app.web_push_subscriptions is
  'A browser a person turned computer pop-ups on in (20261027038400): the worker sends a business''s pushes to it beside their phones.';

-- People turn their own browsers off only as themselves ('person', 'signed_out'); the push service's answer and a
-- takeover are HandsFreeOS's. The database's clock stamps it. The test is on current_user, which no role can fake,
-- so this function must stay SECURITY INVOKER.
create or replace function private.guard_web_push_subscription()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user <> 'authenticated' then
    return new;
  end if;
  if new.disabled_reason is not null and new.disabled_reason not in ('person', 'signed_out')
     and new.disabled_reason is distinct from (case when tg_op = 'UPDATE' then old.disabled_reason end) then
    raise exception 'People turn pop-ups off only for themselves' using errcode = '42501', detail = 'web_push_reason';
  end if;
  if new.disabled_at is not null
     and (tg_op = 'INSERT' or old.disabled_at is null or new.disabled_reason is distinct from old.disabled_reason) then
    new.disabled_at := now();
  end if;
  return new;
end $$;
create trigger web_push_subscriptions_guard before insert or update on app.web_push_subscriptions
  for each row execute function private.guard_web_push_subscription();

-- Turning pop-ups on in a browser someone else used: their row for it is turned off, so this person's goes live.
-- Only the signed-in person's own browser is theirs to take.
create or replace function private.release_web_push_endpoint(p_endpoint text)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_count integer;
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '28000', detail = 'not_authenticated';
  end if;
  update app.web_push_subscriptions s set disabled_at = now(), disabled_reason = 'replaced'
  where s.endpoint = p_endpoint and s.disabled_at is null and s.user_id <> v_uid;
  get diagnostics v_count = row_count;
  return v_count;
end $$;

-- ---------- RLS: a person's own browsers; the worker, the browsers of the people in its scope ----------
alter table app.web_push_subscriptions enable row level security;

create policy web_push_subscriptions_select on app.web_push_subscriptions for select to authenticated
  using (user_id = (select auth.uid()));
create policy web_push_subscriptions_insert on app.web_push_subscriptions for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy web_push_subscriptions_update on app.web_push_subscriptions for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy web_push_subscriptions_service_select on app.web_push_subscriptions for select to service_actor
  using (user_id in (select private.system_scope_user_ids()));
create policy web_push_subscriptions_service_update on app.web_push_subscriptions for update to service_actor
  using (user_id in (select private.system_scope_user_ids()))
  with check (user_id in (select private.system_scope_user_ids()));

grant select, insert on app.web_push_subscriptions to authenticated;
grant update (p256dh, auth, device_name, last_seen_at, disabled_at, disabled_reason)
  on app.web_push_subscriptions to authenticated;
grant select, update on app.web_push_subscriptions to service_actor;
revoke all on app.web_push_subscriptions from anon;

-- ---------- HandsFreeOS's key for signing pushes to browsers ----------
create table private.web_push_key (
  -- One row, ever.
  id boolean primary key default true check (id),
  -- The public half, base64url (65 bytes uncompressed): browsers sign up with it.
  public_key text not null check (public_key ~ '^[A-Za-z0-9_-]{80,100}$'),
  -- The private half, sealed by the worker (crypto.ts): the database never sees it.
  private_key_sealed text not null check (length(private_key_sealed) between 20 and 2000),
  created_at timestamptz not null default now()
);
revoke all on private.web_push_key from public;
comment on table private.web_push_key is
  'HandsFreeOS''s key for signing pushes to browsers (VAPID, 20261027038400). The worker makes it once and seals the private half; nobody else writes it.';

-- The worker's: keep the key it made when there's none yet, and give back whichever is kept (two workers starting
-- at once agree on the first).
create or replace function private.keep_web_push_key(p_public text, p_sealed text)
returns table (public_key text, private_key_sealed text)
language plpgsql volatile security definer set search_path = '' as $$
begin
  insert into private.web_push_key (public_key, private_key_sealed) values (p_public, p_sealed)
  on conflict (id) do nothing;
  return query select k.public_key, k.private_key_sealed from private.web_push_key k;
end $$;

-- Anyone signed in: the public half, for a browser to sign up with. Null until the worker has started once.
create or replace function private.web_push_public_key()
returns text language plpgsql stable security definer set search_path = '' as $$
begin
  return (select k.public_key from private.web_push_key k);
end $$;

revoke all on function
  private.guard_web_push_subscription(), private.release_web_push_endpoint(text),
  private.keep_web_push_key(text, text), private.web_push_public_key()
  from public;
grant execute on function private.guard_web_push_subscription() to authenticated, service_actor;
grant execute on function private.release_web_push_endpoint(text) to authenticated;
grant execute on function private.keep_web_push_key(text, text) to service_actor;
grant execute on function private.web_push_public_key() to authenticated;
