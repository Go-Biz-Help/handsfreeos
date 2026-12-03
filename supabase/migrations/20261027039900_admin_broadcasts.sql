-- =============================================================================
-- Admin → Broadcasts (20261027039900): HandsFreeOS writing to the people who
-- use it, from the admin side.
--
--        The owner, 3 Dec 2026: "i want to be able to create broadcast
--        emails, and app notifications from the admin panel".
--
--        A broadcast is written once and goes as an email, as a notification
--        under the bell (web and phone), or both, to the people a staff admin
--        picks: owners only or whole teams, of every business, those in a
--        free trial, those on a paid plan, those with no plan, or businesses
--        picked by name. Practice businesses and businesses being deleted are
--        never in it.
--
--        - **Two kinds.** News (offers, what's new) honours unsubscribes and
--          shows under the bell only. An important notice (an outage, a price
--          or terms change) goes to everyone and also buzzes their phones
--          (the owner's pick, 3 Dec 2026: Apple allows promotional pushes
--          only to people who opted in).
--        - **Who got it is kept** (platform.broadcast_recipients), one row per
--          person, written as it starts to send, so a later sign-up never
--          gets an old broadcast and a retried send never emails anyone
--          twice. Nobody's address is copied: the worker reads it from their
--          account as it sends, so deleting an account leaves nothing here.
--        - **Unsubscribing** (platform.broadcast_unsubscribes) is the person's,
--          from the link in a news email or the mail app's own button. It
--          stops news emails only.
--        - **Staff admins** (`platform.broadcasts.manage`) write, send and read
--          them. The worker sends. A person reads one they were sent (or a
--          staff admin, a test) through private.announcement_for_me, which
--          gives the words alone.
--
-- Only adds: a staff permission, three tables, six functions.
-- =============================================================================

-- ---------- the staff permission ----------
insert into app.role_permissions (role, permission) values
  ('staff_admin', 'platform.broadcasts.manage');

-- ---------- a broadcast ----------
create table platform.broadcasts (
  id uuid primary key default gen_random_uuid(),
  -- news: offers and what's new (unsubscribes honoured, the bell only). notice: important, to everyone, phones too.
  kind text not null default 'news' check (kind in ('news', 'notice')),
  send_email boolean not null default true,
  send_app boolean not null default true,
  -- The email's subject and the name it's from (the address is HandsFreeOS's own; replies go to support).
  subject text not null default '' check (length(subject) <= 150),
  from_name text not null default 'HandsFreeOS' check (length(btrim(from_name)) between 1 and 60),
  -- The notification's title under the bell and on a phone; the subject when empty.
  title text not null default '' check (length(title) <= 64),
  -- The message, plain words in paragraphs, and an optional button under it.
  body text not null default '' check (length(body) <= 10000),
  button_label text not null default '' check (length(button_label) <= 40),
  button_url text not null default ''
    check (length(button_url) <= 2000 and (button_url = '' or button_url ~ '^https://[^\s]+$')),
  -- Who: owners (and agency owners) or everyone on the team, of which businesses.
  audience_people text not null default 'owners' check (audience_people in ('owners', 'everyone')),
  audience_businesses text not null default 'all'
    check (audience_businesses in ('all', 'trial', 'paying', 'no_plan', 'picked')),
  audience_workspace_ids uuid[] not null default '{}' check (cardinality(audience_workspace_ids) <= 500),
  -- draft → scheduled (Send, now or at a time) → sending → sent. paused: the email couldn't go (paused_reason);
  -- Send again picks up where it stopped. Cancel takes a scheduled one back to draft.
  status text not null default 'draft' check (status in ('draft', 'scheduled', 'sending', 'sent', 'paused')),
  send_at timestamptz,
  paused_reason text check (paused_reason is null or length(paused_reason) <= 500),
  started_at timestamptz,
  -- The bell rows (and a notice's push) were made: done once, however often the email part runs.
  app_done_at timestamptz,
  finished_at timestamptz,
  created_by uuid references app.users (id) on delete set null,
  updated_by uuid references app.users (id) on delete set null,
  sent_by uuid references app.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint broadcasts_goes_somewhere check (send_email or send_app),
  constraint broadcasts_scheduled_has_time check (status <> 'scheduled' or send_at is not null)
);

create index broadcasts_due_idx on platform.broadcasts (send_at) where status = 'scheduled';
create index broadcasts_created_idx on platform.broadcasts (created_at desc);
create trigger broadcasts_updated_at before update on platform.broadcasts
  for each row execute function private.set_updated_at();

comment on table platform.broadcasts is
  'Admin → Broadcasts (20261027039900): an email and/or a notification under the bell from HandsFreeOS to the people '
  'who use it, written and sent by staff admins. Staff only.';

alter table platform.broadcasts enable row level security;
create policy broadcasts_staff on platform.broadcasts for all to authenticated
  using ((select private.staff_can('platform.broadcasts.manage')))
  with check ((select private.staff_can('platform.broadcasts.manage')));
create policy broadcasts_service on platform.broadcasts for all to service_actor
  using (true) with check (true);

grant select, insert, update, delete on platform.broadcasts to authenticated;
grant select, update on platform.broadcasts to service_actor;
revoke all on platform.broadcasts from anon;

-- ---------- who it went to ----------
create table platform.broadcast_recipients (
  id uuid primary key default gen_random_uuid(),
  broadcast_id uuid not null references platform.broadcasts (id) on delete cascade,
  user_id uuid not null references app.users (id) on delete cascade,
  -- none: no email in this broadcast. waiting → sending → sent, or failed (email_error), or unsubscribed (news only),
  -- or skipped (their account was deleted before it went).
  email_status text not null default 'none'
    check (email_status in ('none', 'waiting', 'sending', 'sent', 'failed', 'unsubscribed', 'skipped')),
  email_error text check (email_error is null or length(email_error) <= 500),
  emailed_at timestamptz,
  provider_message_id text,
  -- Under their bell.
  notified_at timestamptz,
  created_at timestamptz not null default now(),
  constraint broadcast_recipients_once unique (broadcast_id, user_id)
);

create index broadcast_recipients_waiting_idx on platform.broadcast_recipients (broadcast_id)
  where email_status in ('waiting', 'sending');
create index broadcast_recipients_user_idx on platform.broadcast_recipients (user_id);

comment on table platform.broadcast_recipients is
  'Who each broadcast went to (20261027039900), written as it starts to send: one row per person, with how their '
  'email went. No address is copied here. Staff only.';

alter table platform.broadcast_recipients enable row level security;
create policy broadcast_recipients_staff on platform.broadcast_recipients for select to authenticated
  using ((select private.staff_can('platform.broadcasts.manage')));
create policy broadcast_recipients_service on platform.broadcast_recipients for all to service_actor
  using (true) with check (true);

grant select on platform.broadcast_recipients to authenticated;
grant select, insert, update on platform.broadcast_recipients to service_actor;
revoke all on platform.broadcast_recipients from anon;

-- ---------- who stopped news emails ----------
create table platform.broadcast_unsubscribes (
  user_id uuid primary key references app.users (id) on delete cascade,
  -- link: the page in the email's footer. one_click: the mail app's own Unsubscribe button.
  source text not null check (source in ('link', 'one_click')),
  -- The broadcast whose email it came from.
  broadcast_id uuid references platform.broadcasts (id) on delete set null,
  created_at timestamptz not null default now()
);

comment on table platform.broadcast_unsubscribes is
  'People who unsubscribed from HandsFreeOS''s news emails (20261027039900). Important notices still reach them.';

alter table platform.broadcast_unsubscribes enable row level security;
create policy broadcast_unsubscribes_staff on platform.broadcast_unsubscribes for select to authenticated
  using ((select private.staff_can('platform.broadcasts.manage')));
create policy broadcast_unsubscribes_service on platform.broadcast_unsubscribes for all to service_actor
  using (true) with check (true);

grant select on platform.broadcast_unsubscribes to authenticated;
grant select, insert on platform.broadcast_unsubscribes to service_actor;
revoke all on platform.broadcast_unsubscribes from anon;

-- ---------- who a broadcast is for ----------
-- The people a broadcast's audience names, once each: the members of the businesses it picks (owners, or everyone on
-- the team), and for owners the owners of the agency a business belongs to. Never a practice business, a business
-- being deleted or a deleted account. Read by the worker as it starts, and counted for staff as they write.
create or replace function private.broadcast_audience(p_people text, p_businesses text, p_workspaces uuid[])
returns table (user_id uuid)
language plpgsql stable security definer set search_path = '' as $$
begin
  return query
  with picked as (
    select w.id, w.organization_id from app.workspaces w
    join app.organizations o on o.id = w.organization_id
    left join app.workspace_plans p on p.workspace_id = w.id
    where o.practice_ends_at is null
      and w.deletion_requested_at is null
      and case p_businesses
        when 'all' then true
        when 'trial' then p.status is not null and p.status <> 'canceled' and p.trial_ends_at > now()
        when 'paying' then p.status is not null and p.status <> 'canceled' and p.price_cents > 0
          and (p.trial_ends_at is null or p.trial_ends_at <= now())
        when 'no_plan' then p.workspace_id is null or p.status = 'canceled'
        when 'picked' then w.id = any (coalesce(p_workspaces, '{}'))
        else false
      end
  ), people as (
    select m.user_id from app.workspace_memberships m
    join picked pk on pk.id = m.workspace_id
    where p_people = 'everyone' or m.role = 'owner'
    union
    select om.user_id from app.organization_memberships om
    join picked pk on pk.organization_id = om.organization_id
    where om.role = 'owner'
  )
  select distinct pe.user_id from people pe
  join app.users u on u.id = pe.user_id
  where u.deleted_at is null;
end
$$;

revoke all on function private.broadcast_audience(text, text, uuid[]) from public;
grant execute on function private.broadcast_audience(text, text, uuid[]) to service_actor;

-- How many people an audience names, and how many of them stopped news emails: for staff writing a broadcast.
create or replace function private.broadcast_audience_count(p_people text, p_businesses text, p_workspaces uuid[])
returns table (people bigint, unsubscribed bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.staff_can('platform.broadcasts.manage') then
    raise exception 'Only HandsFreeOS staff admins can write broadcasts.' using errcode = '42501';
  end if;
  return query
    select count(*)::bigint,
      count(*) filter (where exists (
        select 1 from platform.broadcast_unsubscribes x where x.user_id = a.user_id))::bigint
    from private.broadcast_audience(p_people, p_businesses, p_workspaces) a;
end
$$;

revoke all on function private.broadcast_audience_count(text, text, uuid[]) from public;
grant execute on function private.broadcast_audience_count(text, text, uuid[]) to authenticated;

-- The businesses staff can pick from, by name: every real business, with its owners' names to tell two apart.
create or replace function private.broadcast_businesses(p_search text, p_limit integer default 20)
returns table (id uuid, name text, owners text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.staff_can('platform.broadcasts.manage') then
    raise exception 'Only HandsFreeOS staff admins can write broadcasts.' using errcode = '42501';
  end if;
  return query
    select w.id, w.name,
      coalesce((select string_agg(nullif(btrim(u.full_name), ''), ', ' order by u.full_name)
        from app.workspace_memberships m join app.users u on u.id = m.user_id
        where m.workspace_id = w.id and m.role = 'owner' and u.deleted_at is null), '')
    from app.workspaces w
    join app.organizations o on o.id = w.organization_id
    where o.practice_ends_at is null and w.deletion_requested_at is null
      and (coalesce(btrim(p_search), '') = '' or w.name ilike '%' || btrim(p_search) || '%')
    order by w.name, w.id
    limit greatest(1, least(coalesce(p_limit, 20), 100));
end
$$;

revoke all on function private.broadcast_businesses(text, integer) from public;
grant execute on function private.broadcast_businesses(text, integer) to authenticated;

-- A broadcast starts sending: who it's for is written down once (a retried start adds nobody), and it is sending.
-- Answers how many people it is for. The worker's alone.
create or replace function private.broadcast_start(p_broadcast uuid)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  b platform.broadcasts;
  v_count integer;
begin
  select * into b from platform.broadcasts where id = p_broadcast for update;
  if not found or b.status not in ('scheduled', 'sending', 'paused') then
    return 0;
  end if;
  if b.started_at is null then
    insert into platform.broadcast_recipients (broadcast_id, user_id, email_status)
    select b.id, a.user_id, case when b.send_email then 'waiting' else 'none' end
    from private.broadcast_audience(b.audience_people, b.audience_businesses, b.audience_workspace_ids) a
    on conflict on constraint broadcast_recipients_once do nothing;
  end if;
  update platform.broadcasts
    set status = 'sending', started_at = coalesce(started_at, now()), paused_reason = null
    where id = b.id;
  select count(*) into v_count from platform.broadcast_recipients r where r.broadcast_id = b.id;
  return v_count;
end
$$;

revoke all on function private.broadcast_start(uuid) from public;
grant execute on function private.broadcast_start(uuid) to service_actor;

-- The people a broadcast's email goes to, as their accounts say now: the address, the first name for "Hi Dana,", and
-- whether they stopped news emails. A deleted account comes back with no address. The worker's alone: from no
-- business's scope it can't read anyone's account.
create or replace function private.broadcast_people(p_users uuid[])
returns table (user_id uuid, email text, first_name text, unsubscribed boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  return query
    select u.id,
      case when u.deleted_at is null then u.email::text end,
      split_part(btrim(u.full_name), ' ', 1),
      exists (select 1 from platform.broadcast_unsubscribes x where x.user_id = u.id)
    from app.users u
    where u.id = any (coalesce(p_users, '{}'));
end
$$;

revoke all on function private.broadcast_people(uuid[]) from public;
grant execute on function private.broadcast_people(uuid[]) to service_actor;

-- The broadcast a person was sent, its words alone, for the page its notification opens. A staff admin may read any
-- (a test lands under their own bell). Nothing for anyone else.
create or replace function private.announcement_for_me(p_broadcast uuid)
returns table (
  id uuid,
  kind text,
  subject text,
  title text,
  body text,
  button_label text,
  button_url text,
  sent_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
begin
  return query
    select b.id, b.kind, b.subject, b.title, b.body, b.button_label, b.button_url,
      coalesce(b.started_at, b.updated_at)
    from platform.broadcasts b
    where b.id = p_broadcast
      and (exists (select 1 from platform.broadcast_recipients r
                   where r.broadcast_id = b.id and r.user_id = (select auth.uid()))
           or private.staff_can('platform.broadcasts.manage'));
end
$$;

revoke all on function private.announcement_for_me(uuid) from public;
grant execute on function private.announcement_for_me(uuid) to authenticated;
