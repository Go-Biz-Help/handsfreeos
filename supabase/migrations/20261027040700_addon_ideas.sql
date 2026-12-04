-- =============================================================================
-- A place for add-on ideas (HANDSFREEOS_ADDON_TEAMWORK_IMPLEMENTATION_PLAN.md, round 2).
--
--        The owner decided (2026-12-04) that each add-on gets its own AI that
--        looks around the business and leaves ideas for the team: a card on
--        Home with Yes and Not now, and an Ideas list on the add-on's page.
--        This round builds where those ideas live and how people answer them.
--        No AI writes one yet (round 3).
--
--        **An idea.** app.addon_ideas: the add-on, its title and words, what
--        it read to have it (its sources: records, customers, conversations),
--        what pressing Yes runs (one command and its input, or nothing, when
--        it's only something to know), urgent or not, its state, who answered
--        and when, and what it cost. Only the worker writes one.
--
--        **Who sees one** (the owner's answer 2): people who hold the add-on's
--        permission and can already see every one of its sources, by those
--        tables' own row security. Someone who can't see one source never
--        learns the idea exists. While the add-on is off, its permission is
--        nobody's, so its ideas are hidden too.
--
--        **Answering.** A person who sees a new idea marks it done, not now or
--        failed, as themselves; nothing else about it can change.
--
--        **What it costs.** AI spent on ideas is counted apart (ai_usage_source
--        `ideas`, with the add-on), inside the daily AI limit, under its own
--        cap: ai_ideas_daily_cap_cents, $1 a day unless the business changes it.
--        private.ai_ideas_spend_today says where today stands.
--
--        **The switch.** Each add-on's ideas are on (ideas_on) until someone who
--        manages add-ons turns them off.
--
--        **Deleting an add-on's data** deletes its ideas.
-- =============================================================================

-- ---------- 1. AI spent on ideas, counted apart ----------
alter type app.ai_usage_source add value if not exists 'ideas';

-- An add-on's AI use names the add-on; so does what its AI spends on ideas.
alter table app.ai_usage drop constraint ai_usage_addon_check;
alter table app.ai_usage add constraint ai_usage_addon_check
  check ((source::text in ('addon', 'ideas')) = (addon_id is not null)) not valid;
alter table app.ai_usage validate constraint ai_usage_addon_check;

-- ---------- 2. the $1 a day for ideas ----------
alter table app.usage_wallets
  add column ai_ideas_daily_cap_cents bigint not null default 100
    check (ai_ideas_daily_cap_cents >= 0 and ai_ideas_daily_cap_cents <= 100000000);
comment on column app.usage_wallets.ai_ideas_daily_cap_cents is
  'The most the add-ons'' AIs may spend on ideas in a day, in cents, inside ai_daily_limit_cents. $1 until the business changes it.';

-- ---------- 3. each add-on's ideas switch ----------
alter table app.addon_installations add column ideas_on boolean not null default true;
comment on column app.addon_installations.ideas_on is
  'Whether the add-on''s AI looks around and leaves ideas here. On until someone who manages add-ons turns it off.';

create or replace function private.set_addon_ideas(p_ws uuid, p_addon text, p_on boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not private.has_permission(p_ws, 'addons.manage') then
    raise exception 'You can''t change this add-on''s settings' using errcode = '42501',
      detail = 'addon_settings_forbidden';
  end if;
  update app.addon_installations i set ideas_on = p_on, changed_by = auth.uid(), changed_at = now()
  where i.workspace_id = p_ws and i.addon_id = p_addon and i.state = 'enabled';
  if not found then
    raise exception 'That add-on isn''t on here' using errcode = '23514', detail = 'addon_inactive';
  end if;
  return p_on;
end $$;
revoke execute on function private.set_addon_ideas(uuid, text, boolean) from public;
grant execute on function private.set_addon_ideas(uuid, text, boolean) to authenticated;

-- ---------- 4. ideas ----------
create table app.addon_ideas (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references app.workspaces (id) on delete cascade,
  addon_id text not null check (addon_id ~ '^[a-z]{2,16}$'),
  -- The add-on permission it takes to see it.
  permission text not null,
  title text not null check (length(btrim(title)) between 1 and 200),
  words text not null check (length(btrim(words)) between 1 and 1000),
  -- What the AI read to have it: a person sees the idea only if they see every one of these.
  source_record_ids uuid[] not null default '{}' check (cardinality(source_record_ids) <= 50),
  source_person_ids uuid[] not null default '{}' check (cardinality(source_person_ids) <= 50),
  source_conversation_ids uuid[] not null default '{}' check (cardinality(source_conversation_ids) <= 50),
  -- How it came about, step by step, once AIs hand work to each other (round 4).
  steps jsonb not null default '[]'::jsonb
    check (jsonb_typeof(steps) = 'array' and pg_column_size(steps) <= 16384),
  -- What Yes runs, as the person who presses it: one command, its input, and the button's words. None: Got it.
  action_name text check (action_name is null or action_name ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$'),
  action_input jsonb check (action_input is null
    or (jsonb_typeof(action_input) = 'object' and pg_column_size(action_input) <= 16384)),
  action_what text check (action_what is null or length(btrim(action_what)) between 1 and 200),
  check ((action_name is null) = (action_input is null) and (action_name is null) = (action_what is null)),
  urgent boolean not null default false,
  -- The AI's own name for what it's about, so it never suggests the same thing twice in a month.
  like_key text check (like_key is null or length(like_key) between 1 and 200),
  state text not null default 'new' check (state in ('new', 'done', 'not_now', 'expired', 'failed')),
  answered_by uuid references app.users (id) on delete set null,
  answered_at timestamptz,
  check ((state in ('new', 'expired')) = (answered_at is null)),
  -- What happened when Yes was pressed, in plain words.
  outcome text check (outcome is null or length(outcome) <= 500),
  cost_cents numeric(12, 4) not null default 0 check (cost_cents >= 0),
  expires_at timestamptz not null default now() + interval '14 days',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (permission like addon_id || '.%')
);
create index addon_ideas_addon_idx on app.addon_ideas (workspace_id, addon_id, created_at desc);
create index addon_ideas_new_idx on app.addon_ideas (workspace_id, created_at desc) where state = 'new';
create index addon_ideas_like_idx on app.addon_ideas (workspace_id, addon_id, like_key) where like_key is not null;
create index addon_ideas_answered_by_idx on app.addon_ideas (answered_by) where answered_by is not null;
create trigger addon_ideas_updated_at before update on app.addon_ideas
  for each row execute function private.set_updated_at();
create trigger addon_ideas_immutable before update on app.addon_ideas
  for each row execute function private.forbid_tenant_column_change('workspace_id', 'addon_id');

comment on table app.addon_ideas is
  'An idea an add-on''s AI left for the team: a Home card and a row in the add-on''s Ideas list (the add-on teamwork plan, round 2). Only the worker writes one; people answer it.';

-- Whether the person asking can see every one of an idea's sources, by those tables' own row security: it runs as
-- them, never as its owner.
create or replace function private.addon_idea_sources_seen(p_records uuid[], p_people uuid[], p_conversations uuid[])
returns boolean language plpgsql stable security invoker set search_path = '' as $$
begin
  return not exists (select 1 from unnest(p_records) s (id)
                     where not exists (select 1 from app.custom_records r where r.id = s.id))
     and not exists (select 1 from unnest(p_people) s (id)
                     where not exists (select 1 from app.people p where p.id = s.id))
     and not exists (select 1 from unnest(p_conversations) s (id)
                     where not exists (select 1 from app.conversations c where c.id = s.id));
end $$;
grant execute on function private.addon_idea_sources_seen(uuid[], uuid[], uuid[]) to authenticated, service_actor;

alter table app.addon_ideas enable row level security;
-- The worker alone writes ideas, and keeps a new one only while the add-on may write here.
create policy addon_ideas_service_all on app.addon_ideas for all to service_actor
  using (workspace_id = (select private.system_scope_workspace()))
  with check (workspace_id = (select private.system_scope_workspace())
              and (state <> 'new' or private.addon_writable(workspace_id, addon_id)));
grant select, insert, update, delete on app.addon_ideas to service_actor;
revoke all on app.addon_ideas from anon, authenticated;

-- People see an idea when they hold its add-on's permission (nobody does while the add-on is off) and see all it
-- was made from.
grant select on app.addon_ideas to authenticated;
create policy addon_ideas_select on app.addon_ideas for select to authenticated
  using (workspace_id in (select private.accessible_workspace_ids())
         and private.has_permission(workspace_id, permission)
         and private.addon_idea_sources_seen(source_record_ids, source_person_ids, source_conversation_ids));

-- And answer a new one they see, as themselves: done, not now, or failed with what happened.
grant update (state, answered_by, answered_at, outcome) on app.addon_ideas to authenticated;
create policy addon_ideas_answer on app.addon_ideas for update to authenticated
  using (state = 'new' and expires_at > now()
         and workspace_id in (select private.accessible_workspace_ids())
         and private.has_permission(workspace_id, permission)
         and private.addon_idea_sources_seen(source_record_ids, source_person_ids, source_conversation_ids))
  with check (state in ('done', 'not_now', 'failed') and answered_by = (select auth.uid()));

-- Deleting an add-on's data deletes its ideas.
create or replace function private.addon_ideas_go_with_data()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from app.addon_ideas x where x.workspace_id = new.workspace_id and x.addon_id = new.addon_id;
  return null;
end $$;
create trigger addon_installations_ideas_purged after update of state on app.addon_installations
  for each row when (new.state = 'purging' and old.state is distinct from new.state)
  execute function private.addon_ideas_go_with_data();

-- ---------- 5. where today's ideas money stands ----------
-- As private.ai_spend_today prices a day's AI (20261027038600), for what the add-ons' AIs spent on ideas only.
create or replace function private.ai_ideas_spend_today(p_workspace uuid)
returns table (cap_cents bigint, spent_cents numeric)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_tz text;
  v_since timestamptz;
begin
  if p_workspace is null or not coalesce(
    p_workspace in (select private.accessible_workspace_ids())
    or ((select auth.uid()) is null and p_workspace = private.system_scope_workspace()),
    false
  ) then
    raise exception 'Only the business''s own people can read its AI use'
      using errcode = '42501', detail = 'ai_usage_forbidden';
  end if;
  select w.timezone into v_tz from app.workspaces w where w.id = p_workspace;
  v_tz := coalesce(v_tz, 'UTC');
  v_since := date_trunc('day', now() at time zone v_tz) at time zone v_tz;
  return query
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
    where u.workspace_id = p_workspace and u.created_at >= v_since and u.source::text = 'ideas'
  ),
  priced as (
    select
      x.input_tokens * coalesce(ri.per_token, 0)
        + x.output_tokens * coalesce(ro.per_token, 0)
        + x.cache_read_tokens * coalesce(rr.per_token, 0)
        + (x.cache_write_tokens - x.cache_write_hour_tokens) * coalesce(rw.per_token, 0)
        + x.cache_write_hour_tokens * coalesce(rh.per_token, rw.per_token, 0) as cents
    from used x
    left join rates ri on ri.key = x.family || 'input.mtok'
    left join rates ro on ro.key = x.family || 'output.mtok'
    left join rates rr on rr.key = x.family || 'cache_read.mtok'
    left join rates rw on rw.key = x.family || 'cache_write.mtok'
    left join rates rh on rh.key = x.family || 'cache_write_1h.mtok'
  )
  select
    coalesce((select w.ai_ideas_daily_cap_cents from app.usage_wallets w where w.workspace_id = p_workspace), 100)::bigint,
    coalesce(sum(p.cents), 0)::numeric
  from priced p;
end $$;

revoke all on function private.ai_ideas_spend_today(uuid) from public;
grant execute on function private.ai_ideas_spend_today(uuid) to authenticated, service_actor;
