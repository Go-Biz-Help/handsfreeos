-- =============================================================================
-- Asking for reviews on their own (HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md,
-- part 2).
--
--        Reviews → Ask for reviews: off to start; which moments (a job marked
--        done, an invoice paid, an order done, a deal won); how long after;
--        and one reminder 3 days later to someone who hasn't opened it. A
--        customer's page has Ask for a review, to send one now.
--
--        Each ask is a row: who, what it came after, its link's public half,
--        when it went and how, when it was opened, and what came of it (a
--        review here, a trip to Google, or something told privately). The
--        link is /r/<site>/<public_ref><code>, its code signed by the worker
--        the way a booking's change-or-cancel link is (booking/links.ts), so
--        nothing secret is kept. A review that comes through one is a real
--        customer's: `reviews.ask_id`.
--
--        Every ask opens the business's own review page, where Google is
--        offered to everyone whatever stars they pick (the owner's pick,
--        2026-12-04).
-- =============================================================================

-- ---------- the settings ----------
create table app.review_ask_settings (
  workspace_id uuid primary key references app.workspaces (id) on delete cascade,
  turned_on boolean not null default false,
  moments text[] not null default array['appointment_completed']
    check (moments <@ array['appointment_completed', 'invoice_paid', 'order_done', 'lead_won']),
  -- How long after the moment, in minutes: 15 minutes to 7 days.
  delay_minutes integer not null default 120 check (delay_minutes between 15 and 10080),
  reminder boolean not null default true,
  updated_by uuid references app.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index review_ask_settings_updated_by_idx on app.review_ask_settings (updated_by)
  where updated_by is not null;
create trigger review_ask_settings_updated_at before update on app.review_ask_settings
  for each row execute function private.set_updated_at();
create trigger review_ask_settings_immutable before update on app.review_ask_settings
  for each row execute function private.forbid_tenant_column_change('workspace_id');

-- ---------- each ask ----------
create table app.review_asks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references app.workspaces (id) on delete cascade,
  person_id uuid not null references app.people (id) on delete cascade,
  -- What it came after, or `by_hand`: somebody pressed Ask for a review.
  moment text not null
    check (moment in ('appointment_completed', 'invoice_paid', 'order_done', 'lead_won', 'by_hand')),
  -- The appointment, invoice, order or lead it came after; none when asked by hand.
  source_id uuid,
  -- The link's public half: random and unique, not secret. The code after it is signed.
  public_ref text not null unique check (public_ref ~ '^[0-9A-Za-z]{8}$'),
  status text not null default 'waiting' check (status in ('waiting', 'sent', 'skipped')),
  -- When it goes (quiet hours can move it later).
  due_at timestamptz not null,
  channel text check (channel is null or channel in ('sms', 'email')),
  skip_reason text check (skip_reason is null or length(skip_reason) between 1 and 200),
  message_id uuid references app.messages (id) on delete set null,
  sent_at timestamptz,
  opened_at timestamptz,
  reminded_at timestamptz,
  outcome text check (outcome is null or outcome in ('posted', 'google', 'private')),
  outcome_at timestamptz,
  created_by uuid references app.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint review_asks_source check ((moment = 'by_hand') = (source_id is null)),
  constraint review_asks_sent check ((status = 'sent') = (sent_at is not null)),
  constraint review_asks_skipped check ((status = 'skipped') = (skip_reason is not null)),
  constraint review_asks_outcome check ((outcome is null) = (outcome_at is null))
);
-- One ask per moment per thing, whatever runs twice.
create unique index review_asks_one_per_moment on app.review_asks (workspace_id, moment, source_id)
  where source_id is not null;
create index review_asks_person_idx on app.review_asks (person_id, created_at desc);
create index review_asks_workspace_idx on app.review_asks (workspace_id, created_at desc);
create index review_asks_message_idx on app.review_asks (message_id) where message_id is not null;
create index review_asks_created_by_idx on app.review_asks (created_by) where created_by is not null;
create trigger review_asks_updated_at before update on app.review_asks
  for each row execute function private.set_updated_at();
create trigger review_asks_immutable before update on app.review_asks
  for each row execute function private.forbid_tenant_column_change('workspace_id', 'public_ref');

-- A review that came through an ask's link: a real customer's.
alter table app.reviews
  add column ask_id uuid references app.review_asks (id) on delete set null,
  add constraint reviews_ask_is_own check (ask_id is null or provider::text = 'own');
create index reviews_ask_idx on app.reviews (ask_id) where ask_id is not null;

-- Merging two customers (private.merge_people) moves the one's asks to the one kept.
create or replace function private.review_asks_follow_merge()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update app.review_asks a set person_id = new.merged_into_id
    where a.workspace_id = new.workspace_id and a.person_id = new.id;
  return null;
end;
$$;
revoke execute on function private.review_asks_follow_merge() from public;
create trigger people_review_asks_follow_merge after update of merged_into_id on app.people
  for each row when (old.merged_into_id is null and new.merged_into_id is not null)
  execute function private.review_asks_follow_merge();

-- ---------- RLS ----------
alter table app.review_ask_settings enable row level security;
alter table app.review_asks enable row level security;

-- The whole team sees whether asking is on and who was asked; changing it is for whoever manages reviews.
create policy review_ask_settings_select on app.review_ask_settings for select to authenticated
  using (workspace_id in (select private.accessible_workspace_ids()));
create policy review_ask_settings_insert on app.review_ask_settings for insert to authenticated
  with check (private.has_permission(workspace_id, 'reviews.manage'));
create policy review_ask_settings_update on app.review_ask_settings for update to authenticated
  using (private.has_permission(workspace_id, 'reviews.manage'))
  with check (private.has_permission(workspace_id, 'reviews.manage'));
create policy review_ask_settings_service_all on app.review_ask_settings for all to service_actor
  using (workspace_id = private.system_scope_workspace())
  with check (workspace_id = private.system_scope_workspace());

create policy review_asks_select on app.review_asks for select to authenticated
  using (workspace_id in (select private.accessible_workspace_ids()));
-- Ask for a review: a person adds one, waiting, by hand and in their own name. The worker does the rest.
create policy review_asks_insert on app.review_asks for insert to authenticated
  with check (private.has_permission(workspace_id, 'reviews.manage')
    and created_by = (select auth.uid()) and moment = 'by_hand' and status = 'waiting'
    and sent_at is null and opened_at is null and outcome is null and message_id is null);
create policy review_asks_service_all on app.review_asks for all to service_actor
  using (workspace_id = private.system_scope_workspace())
  with check (workspace_id = private.system_scope_workspace());

-- ---------- grants ----------
grant select, insert on app.review_ask_settings to authenticated;
grant update (turned_on, moments, delay_minutes, reminder, updated_by, updated_at)
  on app.review_ask_settings to authenticated;
grant select, insert on app.review_asks to authenticated;
grant select, insert, update, delete on app.review_ask_settings, app.review_asks to service_actor;
revoke all on app.review_ask_settings, app.review_asks from anon;
