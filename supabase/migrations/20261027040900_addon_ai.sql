-- =============================================================================
-- Each add-on's own AI, held by staff (HANDSFREEOS_ADDON_TEAMWORK_IMPLEMENTATION_PLAN.md, round 3).
--
--        The owner decided (2026-12-04) that each add-on gets its own AI that
--        looks around the business when things happen and each morning, does
--        small inside work on its own (a task, a note, a draft) and leaves
--        ideas (round 2's app.addon_ideas). Core's worker runs every one the
--        same way, from the words in the add-on's manifest (`brain`).
--
--        **Staff hold every add-on's AI** until they turn it on, one switch
--        per add-on on Admin → Add-on prices: platform.addon_ai_switches. No
--        row, or off, and that add-on's AI looks nowhere. The plan's round 7
--        turns them on once all six add-ons' AIs are built, so nothing
--        half-built reaches a business.
--
--        **Each look is kept**: app.addon_ai_looks, one row per look in one
--        business, with why it ran (something happened, or the morning), how
--        it went (done, failed, or skipped and why), how many tools it used,
--        how much inside work it did, how many ideas it left and what it
--        cost. The worker alone writes and reads them: they count the day's
--        looks (12 an add-on), say where "what changed since its last look"
--        starts, and keep a look's own work from waking another look.
--
--        **What a look cost** is its AI use priced as the day's spending is
--        (private.ai_usage_cents), so each idea can say what it cost.
--
--        **Deleting an add-on's data** deletes its looks with its ideas.
--
-- Only adds: a table in each schema, a function, and one trigger function redefined with the same shape.
-- =============================================================================

-- ---------- 1. staff's switch for each add-on's AI ----------
create table platform.addon_ai_switches (
  addon_id text primary key check (addon_id ~ '^[a-z]{2,16}$'),
  ai_on boolean not null default false,
  set_by uuid references app.users (id) on delete set null,
  set_at timestamptz not null default now()
);
create index addon_ai_switches_set_by_idx on platform.addon_ai_switches (set_by);

comment on table platform.addon_ai_switches is
  'Whether HandsFreeOS lets an add-on''s AI look around and leave ideas (the add-on teamwork plan, round 3). No row, or off: it looks nowhere. Staff with platform.addons.manage, on Admin → Add-on prices.';

alter table platform.addon_ai_switches enable row level security;
-- Anyone signed in may read it, as they read the overrides: a screen may say an add-on's AI is still on its way.
create policy addon_ai_switches_read on platform.addon_ai_switches for select to authenticated using (true);
create policy addon_ai_switches_staff_insert on platform.addon_ai_switches for insert to authenticated
  with check ((select private.staff_can('platform.addons.manage')));
create policy addon_ai_switches_staff_update on platform.addon_ai_switches for update to authenticated
  using ((select private.staff_can('platform.addons.manage')))
  with check ((select private.staff_can('platform.addons.manage')));
-- The worker reads it before every look.
create policy addon_ai_switches_service_read on platform.addon_ai_switches for select to service_actor using (true);
grant select, insert, update on platform.addon_ai_switches to authenticated;
grant select on platform.addon_ai_switches to service_actor;
revoke all on platform.addon_ai_switches from anon;

-- ---------- 2. each look ----------
create table app.addon_ai_looks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references app.workspaces (id) on delete cascade,
  addon_id text not null check (addon_id ~ '^[a-z]{2,16}$'),
  -- Something it wakes on happened (gathered for 10 minutes), or the morning.
  why text not null check (why in ('event', 'morning')),
  state text not null default 'running' check (state in ('running', 'done', 'failed', 'skipped')),
  -- Why a look didn't run: staff hold its AI, the business turned its ideas off, its looks for the day are used,
  -- today's money for ideas or the daily AI limit is used up, or no AI is set up.
  skipped text check (skipped is null
    or skipped in ('held', 'ideas_off', 'looks_used', 'ideas_paused', 'no_room', 'no_ai')),
  check ((state = 'skipped') = (skipped is not null)),
  -- What it read of what changed: the events up to this moment. The next look reads from here on.
  changed_through timestamptz,
  tool_calls integer not null default 0 check (tool_calls between 0 and 1000),
  -- Inside work it did on its own (a task, a note, a draft), and the ideas it left.
  did integer not null default 0 check (did between 0 and 1000),
  ideas integer not null default 0 check (ideas between 0 and 100),
  cost_cents numeric(12, 4) not null default 0 check (cost_cents >= 0),
  -- What went wrong, in a line, for staff.
  error text check (error is null or length(error) <= 2000),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  check ((state = 'running') = (finished_at is null))
);
create index addon_ai_looks_addon_idx on app.addon_ai_looks (workspace_id, addon_id, started_at desc);
create trigger addon_ai_looks_immutable before update on app.addon_ai_looks
  for each row execute function private.forbid_tenant_column_change('workspace_id', 'addon_id');

comment on table app.addon_ai_looks is
  'One look an add-on''s AI took in a business (the add-on teamwork plan, round 3): why, how it went, what it used and cost. Only the worker reads and writes them.';

alter table app.addon_ai_looks enable row level security;
create policy addon_ai_looks_service_all on app.addon_ai_looks for all to service_actor
  using (workspace_id = (select private.system_scope_workspace()))
  with check (workspace_id = (select private.system_scope_workspace()));
grant select, insert, update, delete on app.addon_ai_looks to service_actor;
revoke all on app.addon_ai_looks from anon, authenticated;

-- ---------- 3. deleting an add-on's data deletes its looks too ----------
create or replace function private.addon_ideas_go_with_data()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from app.addon_ideas x where x.workspace_id = new.workspace_id and x.addon_id = new.addon_id;
  delete from app.addon_ai_looks l where l.workspace_id = new.workspace_id and l.addon_id = new.addon_id;
  return null;
end $$;

-- ---------- 4. what some AI use cost ----------
-- As private.ai_ideas_spend_today prices a day's ideas (20261027040700), for the AI use rows given: the worker's, in
-- the business it's scoped to, and nobody else's.
create or replace function private.ai_usage_cents(p_ids uuid[])
returns numeric language plpgsql stable security definer set search_path = '' as $$
declare
  v_ws uuid := private.system_scope_workspace();
  v_cents numeric;
begin
  if v_ws is null or current_setting('role', true) <> 'service_actor' then
    raise exception 'Only the worker prices its AI use' using errcode = '42501', detail = 'ai_usage_forbidden';
  end if;
  with rates as (
    select r.key, r.cost_micros::numeric * r.markup_bp / 10000 / 1000000 / 10000 as per_token
    from platform.usage_rates_live r
    where r.key like 'ai.%'
  ),
  used as (
    select case when u.model like 'claude-opus%' then 'ai.opus.' else 'ai.' end as family,
      u.input_tokens, u.output_tokens, u.cache_read_tokens, u.cache_write_tokens,
      least(u.cache_write_hour_tokens, u.cache_write_tokens) as cache_write_hour_tokens
    from app.ai_usage u
    where u.workspace_id = v_ws and u.id = any(p_ids)
  )
  select coalesce(sum(
      x.input_tokens * coalesce(ri.per_token, 0)
        + x.output_tokens * coalesce(ro.per_token, 0)
        + x.cache_read_tokens * coalesce(rr.per_token, 0)
        + (x.cache_write_tokens - x.cache_write_hour_tokens) * coalesce(rw.per_token, 0)
        + x.cache_write_hour_tokens * coalesce(rh.per_token, rw.per_token, 0)), 0)
    into v_cents
  from used x
  left join rates ri on ri.key = x.family || 'input.mtok'
  left join rates ro on ro.key = x.family || 'output.mtok'
  left join rates rr on rr.key = x.family || 'cache_read.mtok'
  left join rates rw on rw.key = x.family || 'cache_write.mtok'
  left join rates rh on rh.key = x.family || 'cache_write_1h.mtok';
  return v_cents;
end $$;
revoke all on function private.ai_usage_cents(uuid[]) from public;
grant execute on function private.ai_usage_cents(uuid[]) to service_actor;
