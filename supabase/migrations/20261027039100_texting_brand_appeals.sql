-- =============================================================================
-- Texting brands turned down over their EIN: the IRS letter, and the appeal.
--
--        Burroughs Digital LLC's brand came back on 30 Nov 2026 with "The
--        submitted legal company name does not match with US EIN" (Twilio's
--        30795): a new LLC, whose EIN the carriers' databases didn't list
--        yet. Twilio's fix is an identity appeal, where its support checks
--        the IRS letter (a CP 575 or 147C) by hand, in 5 to 7 business days,
--        for $10. There is no API for it, so HandsFreeOS staff file it.
--
--        **app.registration_letters** is each IRS letter a business added for
--        its texting registration: where the worker stored it (the
--        attachments bucket, under the business's own folder) and what the
--        AI read off it (kind, legal name, EIN, date). The registration's
--        checks compare the name and EIN with it, and a new EIN needs one to
--        send now. Only the worker writes it; people who manage the
--        business's channels read it. It holds the EIN, so it's not in the
--        powersync publication.
--
--        **app.registration_appeals** is each "ask Twilio to check it by
--        hand": the brand it's for, the letter, the support ticket it opened
--        and its $10 fee. It opens through private.open_registration_appeal(),
--        as the person or as the worker (when the brand fails and a letter is
--        already there). Staff mark it sent to Twilio, or turned down, through
--        private.decide_registration_appeal(), which checks support.reply for
--        itself; the worker marks it approved when the brand is.
--
--        private.registrations_to_check() now also names a business whose
--        appeal is with Twilio, so the three-hourly check asks about its brand.
-- =============================================================================

-- The AI's tokens reading a letter count as their own line on the business's statement.
alter type app.ai_usage_source add value if not exists 'irs_letter';

create table app.registration_letters (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references app.workspaces (id) on delete cascade,
  object_path text not null check (char_length(object_path) between 1 and 1000),
  name text not null check (char_length(name) between 1 and 255),
  mime_type text not null
    check (mime_type in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  size_bytes integer not null check (size_bytes > 0 and size_bytes <= 10485760),
  reading jsonb not null
    check (jsonb_typeof(reading) = 'object' and pg_column_size(reading) <= 8192),
  uploaded_by uuid references app.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index registration_letters_latest on app.registration_letters (workspace_id, created_at desc);
create trigger registration_letters_immutable before update on app.registration_letters
  for each row execute function private.forbid_tenant_column_change('workspace_id');

alter table app.registration_letters enable row level security;

create policy registration_letters_select on app.registration_letters for select to authenticated
  using (private.has_permission(workspace_id, 'channels.manage'));
create policy registration_letters_service_all on app.registration_letters for all to service_actor
  using (workspace_id = private.system_scope_workspace())
  with check (workspace_id = private.system_scope_workspace());

revoke all on app.registration_letters from public;
grant select on app.registration_letters to authenticated;
grant select, insert, update, delete on app.registration_letters to service_actor;

create type app.registration_appeal_status as enum ('waiting', 'sent', 'approved', 'turned_down', 'withdrawn');

create table app.registration_appeals (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references app.workspaces (id) on delete cascade,
  -- The brand step it's for.
  registration_id uuid not null references app.telephony_registrations (id) on delete cascade,
  letter_id uuid not null references app.registration_letters (id) on delete cascade,
  status app.registration_appeal_status not null default 'waiting',
  brand_sid text check (char_length(brand_sid) <= 64),
  -- Opened by the worker, because the letter was already there when the brand failed.
  automatic boolean not null default false,
  -- Its $10 (app.texting_fees), when it has one: HandsFreeOS's own business has none.
  fee_id uuid references app.texting_fees (id) on delete set null,
  -- The support desk's ticket. Not a foreign key, like app.registration_reviews: the desk is HandsFreeOS's own.
  ticket_id uuid,
  ticket_number bigint,
  requested_by uuid references app.users (id) on delete set null,
  requested_at timestamptz not null default now(),
  sent_by uuid references app.users (id) on delete set null,
  sent_at timestamptz,
  decided_at timestamptz,
  -- Staff's note: Twilio's case number when sent, Twilio's answer when turned down.
  note text check (char_length(note) <= 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- One open at a time: waiting for staff, or with Twilio.
create unique index registration_appeals_one_open on app.registration_appeals (workspace_id)
  where status in ('waiting', 'sent');
create index registration_appeals_latest on app.registration_appeals (workspace_id, requested_at desc);
create index registration_appeals_ticket on app.registration_appeals (ticket_id);

create trigger registration_appeals_updated_at before update on app.registration_appeals
  for each row execute function private.set_updated_at();
create trigger registration_appeals_immutable before update on app.registration_appeals
  for each row execute function private.forbid_tenant_column_change('workspace_id');

alter table app.registration_appeals enable row level security;

create policy registration_appeals_select on app.registration_appeals for select to authenticated
  using (private.has_permission(workspace_id, 'channels.manage'));
-- The business only ever withdraws one still waiting for staff (by sending the registration again).
create policy registration_appeals_withdraw on app.registration_appeals for update to authenticated
  using (private.has_permission(workspace_id, 'channels.manage') and status = 'waiting')
  with check (private.has_permission(workspace_id, 'channels.manage') and status = 'withdrawn');
create policy registration_appeals_service_all on app.registration_appeals for all to service_actor
  using (workspace_id = private.system_scope_workspace())
  with check (workspace_id = private.system_scope_workspace());

revoke all on app.registration_appeals from public;
grant select on app.registration_appeals to authenticated;
grant update (status) on app.registration_appeals to authenticated;
grant select, insert, update, delete on app.registration_appeals to service_actor;

-- Opens an appeal and its support ticket together: as the person (who must manage the business's channels), or as
-- the worker in the business's scope, when the ticket's requester is the person who added the letter.
create or replace function private.open_registration_appeal(
  p_workspace uuid,
  p_registration uuid,
  p_letter uuid,
  p_brand_sid text,
  p_fee uuid,
  p_requester uuid,
  p_subject text,
  p_body text
) returns table (appeal_id uuid, ticket_id uuid, ticket_number bigint)
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_automatic boolean := false;
  v_email extensions.citext;
  v_name text;
  v_org uuid;
  v_ticket uuid;
  v_number bigint;
  v_appeal uuid;
begin
  if v_user is not null then
    if not private.has_permission(p_workspace, 'channels.manage') then
      raise exception 'Not allowed' using errcode = '42501', detail = 'forbidden';
    end if;
  elsif private.system_scope_workspace() is distinct from p_workspace then
    raise exception 'Not allowed' using errcode = '42501', detail = 'forbidden';
  else
    v_user := p_requester;
    v_automatic := true;
  end if;
  if not exists (
    select 1 from app.telephony_registrations r
    where r.id = p_registration and r.workspace_id = p_workspace and r.kind = 'a2p_brand'
  ) or not exists (
    select 1 from app.registration_letters l where l.id = p_letter and l.workspace_id = p_workspace
  ) then
    raise exception 'Not found' using errcode = 'P0002', detail = 'not_found';
  end if;
  select u.email, u.full_name into v_email, v_name from app.users u where u.id = v_user;
  if v_email is null then
    raise exception 'No one to write to' using errcode = '42501', detail = 'no_user';
  end if;
  select w.organization_id into v_org from app.workspaces w where w.id = p_workspace;
  insert into platform.tickets (
    subject, channel, requester_email, requester_name, requester_user_id,
    workspace_id, organization_id, last_customer_at)
  values (
    left(coalesce(nullif(btrim(p_subject), ''), 'Appeal the texting brand'), 500), 'in_app', v_email,
    coalesce(v_name, ''), v_user, p_workspace, v_org, now())
  returning id, number into v_ticket, v_number;
  insert into platform.ticket_messages (ticket_id, author, body_text)
  values (v_ticket,
    (case when v_automatic then 'system' else 'customer' end)::platform.ticket_author,
    left(coalesce(p_body, ''), 100000));
  insert into app.registration_appeals (
    workspace_id, registration_id, letter_id, brand_sid, automatic, fee_id, ticket_id, ticket_number, requested_by)
  values (
    p_workspace, p_registration, p_letter, nullif(btrim(coalesce(p_brand_sid, '')), ''), v_automatic, p_fee,
    v_ticket, v_number, case when v_automatic then null else v_user end)
  returning id into v_appeal;
  insert into platform.ticket_events (ticket_id, kind, actor_user_id, data)
  values (v_ticket, 'opened', case when v_automatic then null else v_user end,
    jsonb_build_object('kind', 'registration_appeal', 'appealId', v_appeal));
  return query select v_appeal, v_ticket, v_number;
end $$;

-- Staff read the appeal a ticket is about: the business, its legal name and EIN as sent, the brand and subaccount
-- Twilio needs, the letter, and whether its $10 is paid.
create or replace function private.registration_appeal_for_staff(p_appeal uuid, p_ticket uuid default null)
returns table (
  id uuid,
  workspace_id uuid,
  business_name text,
  status app.registration_appeal_status,
  automatic boolean,
  legal_name text,
  ein text,
  brand_sid text,
  account_sid text,
  rejection_reason text,
  letter_id uuid,
  letter_name text,
  letter_reading jsonb,
  fee_status text,
  ticket_number bigint,
  requested_at timestamptz,
  sent_at timestamptz,
  decided_at timestamptz,
  note text
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.staff_can('support.read') then
    raise exception 'Not support staff' using errcode = '42501', detail = 'not_staff';
  end if;
  return query
    select a.id, a.workspace_id, w.name::text, a.status, a.automatic,
      r.submission ->> 'legalName', r.submission ->> 'ein',
      coalesce(a.brand_sid, r.provider_sid), t.account_sid, r.rejection_reason,
      l.id, l.name, l.reading, f.status::text, a.ticket_number, a.requested_at, a.sent_at, a.decided_at, a.note
    from app.registration_appeals a
    join app.workspaces w on w.id = a.workspace_id
    join app.telephony_registrations r on r.id = a.registration_id
    join app.registration_letters l on l.id = a.letter_id
    left join app.telephony_accounts t on t.workspace_id = a.workspace_id
    left join app.texting_fees f on f.id = a.fee_id
    where (p_appeal is not null and a.id = p_appeal)
       or (p_appeal is null and p_ticket is not null and a.ticket_id = p_ticket)
    order by a.requested_at desc
    limit 1;
end $$;

-- Staff say where the appeal stands: sent to Twilio (from waiting), or turned down by Twilio (from waiting or sent).
create or replace function private.decide_registration_appeal(
  p_appeal uuid,
  p_status app.registration_appeal_status,
  p_note text
)
returns table (
  workspace_id uuid,
  organization_id uuid,
  ticket_id uuid,
  status app.registration_appeal_status,
  decided boolean
)
language plpgsql security definer set search_path = '' as $$
declare
  v_row app.registration_appeals;
  v_ok boolean;
begin
  if not private.staff_can('support.reply') then
    raise exception 'Not support staff' using errcode = '42501', detail = 'not_staff';
  end if;
  if p_status not in ('sent', 'turned_down') then
    raise exception 'Mark it sent or turned down' using errcode = '22023', detail = 'bad_decision';
  end if;
  select * into v_row from app.registration_appeals a where a.id = p_appeal for update;
  if v_row.id is null then
    return;
  end if;
  v_ok := (p_status = 'sent' and v_row.status = 'waiting')
       or (p_status = 'turned_down' and v_row.status in ('waiting', 'sent'));
  if v_ok then
    update app.registration_appeals a
      set status = p_status,
          sent_by = case when p_status = 'sent' then auth.uid() else a.sent_by end,
          sent_at = case when p_status = 'sent' then now() else a.sent_at end,
          decided_at = case when p_status = 'turned_down' then now() else a.decided_at end,
          note = coalesce(nullif(btrim(coalesce(p_note, '')), ''), a.note)
      where a.id = p_appeal;
  end if;
  return query
    select v_row.workspace_id, w.organization_id, v_row.ticket_id,
      case when v_ok then p_status else v_row.status end, v_ok
    from app.workspaces w where w.id = v_row.workspace_id;
end $$;

revoke all on function private.open_registration_appeal(uuid, uuid, uuid, text, uuid, uuid, text, text) from public;
revoke all on function private.registration_appeal_for_staff(uuid, uuid) from public;
revoke all on function private.decide_registration_appeal(uuid, app.registration_appeal_status, text) from public;
grant execute on function private.open_registration_appeal(uuid, uuid, uuid, text, uuid, uuid, text, text)
  to authenticated, service_actor;
grant execute on function private.registration_appeal_for_staff(uuid, uuid) to authenticated;
grant execute on function private.decide_registration_appeal(uuid, app.registration_appeal_status, text)
  to authenticated;

-- Carried over from 20261027029100, with businesses whose appeal is with Twilio: their brand is asked about too.
create or replace function private.registrations_to_check()
returns table (workspace_id uuid, organization_id uuid)
language sql stable security definer set search_path = '' as $$
  select distinct r.workspace_id, w.organization_id
  from app.telephony_registrations r
  join app.workspaces w on w.id = r.workspace_id
  left join app.telephony_accounts a on a.workspace_id = r.workspace_id
  where (a.status is null or a.status <> 'closed')
    and (
      r.status in ('submitted', 'in_review')
      or (
        r.status = 'approved'
        and r.kind in ('a2p_brand', 'a2p_campaign', 'toll_free_verification')
        and r.provider_sid is not null
        and a.status is not null
      )
      or exists (
        select 1 from app.registration_appeals p
        where p.registration_id = r.id and p.status = 'sent'
      )
    )
$$;
revoke all on function private.registrations_to_check() from public;
grant execute on function private.registrations_to_check() to service_actor;
