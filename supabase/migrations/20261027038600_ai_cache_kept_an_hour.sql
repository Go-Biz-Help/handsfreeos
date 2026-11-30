-- =============================================================================
-- What the AI keeps for an hour (the owner's pick, 30 November 2026).
--
-- Ask HandsFreeOS keeps its instructions, tools and the business's details in
-- Claude's cache for an hour instead of five minutes, so a question that comes
-- more than five minutes after the last one reads them back instead of paying
-- to write them all again. Writing what's kept an hour costs twice the input
-- price, not a quarter more, so it has a line of its own on the card at the
-- usual 1.5x, and the tokens are counted apart so the daily AI limit prices
-- them the same way the statement does.
--
--   1. Two new lines: `ai.cache_write_1h.mtok` and `ai.opus.cache_write_1h.mtok`.
--   2. `cache_write_hour_tokens` on app.ai_usage and app.assistant_runs: the part
--      of `cache_write_tokens` that was kept an hour (never more than it).
--   3. private.ai_spend_today prices that part from the hour's line.
--
-- Additive only: code that doesn't know the column leaves it at 0, and a 0 prices
-- exactly as before.
-- =============================================================================

-- ---------- 1. the card ----------
-- Mirrors core's USAGE_KEYS; packages/db/test/parity.test.ts asserts the two lists are identical. Added to whatever
-- the constraint holds now, as 20261027026500 added ai.web_search.
do $$
declare
  allowed text[];
begin
  select array(
    select (regexp_matches(pg_get_constraintdef(c.oid), '''([^'']+)''', 'g'))[1]
  ) into allowed
  from pg_constraint c
  where c.conrelid = 'platform.usage_rates'::regclass and c.conname = 'usage_rates_key_check';
  if allowed is null then
    raise exception 'platform.usage_rates has no usage_rates_key_check to add the hour''s cache lines to';
  end if;
  allowed := allowed || array(
    select k from unnest(array['ai.cache_write_1h.mtok', 'ai.opus.cache_write_1h.mtok']) as k
    where k <> all (allowed));
  alter table platform.usage_rates drop constraint usage_rates_key_check;
  execute format(
    'alter table platform.usage_rates add constraint usage_rates_key_check check (key in (%s))',
    (select string_agg(quote_literal(k), ', ' order by i) from unnest(allowed) with ordinality as u(k, i))
  );
end $$;

-- Kept in step with core's SEED_RATES: Anthropic's list price for a cache write kept an hour (twice input), at 1.5x.
insert into platform.usage_rates (version, key, unit, cost_micros, markup_bp, min_charge_cents, round_up_to, notes)
select live.version, v.key, 'mtok', v.cost_micros, 15000, 0, 'none', v.notes
from (select coalesce(max(version), 1) as version from platform.usage_rates where effective_to is null) live,
  (values
    ('ai.cache_write_1h.mtok', 4000000::bigint,
      'claude-sonnet-5 cache write kept for an hour, twice input. Charged $6.00.'),
    ('ai.opus.cache_write_1h.mtok', 8000000::bigint,
      'Ask HandsFreeOS (claude-opus-5-5) cache write kept for an hour, twice input. Charged $12.00.')
  ) as v (key, cost_micros, notes)
where not exists (
  select 1 from platform.usage_rates r where r.key = v.key and r.effective_to is null
);

-- ---------- 2. the tokens kept an hour ----------
alter table app.ai_usage
  add column cache_write_hour_tokens integer not null default 0 check (cache_write_hour_tokens >= 0);
alter table app.assistant_runs
  add column cache_write_hour_tokens integer not null default 0 check (cache_write_hour_tokens >= 0);

comment on column app.ai_usage.cache_write_hour_tokens is
  'Of cache_write_tokens, those written to be kept an hour, priced from the card''s cache_write_1h line.';
comment on column app.assistant_runs.cache_write_hour_tokens is
  'Of cache_write_tokens, those written to be kept an hour, priced from the card''s cache_write_1h line.';

-- ---------- 3. what today's AI comes to ----------
-- As 20261027012500 left it, with the writes kept an hour priced from their own line. A row from before this, or
-- from code that doesn't know the column, has 0 there and prices exactly as before.
create or replace function private.ai_spend_today(p_workspace uuid, p_teammate uuid default null)
returns table (limit_cents bigint, spent_cents numeric, teammate_cents numeric)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_tz text;
  v_since timestamptz;
begin
  -- The same door as private.ai_tokens_today: a person reads the businesses their JWT gives them, the worker
  -- the one its system scope names.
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
    -- Cents per token: micro-dollars per million tokens, marked up, per token, in cents.
    select r.key, r.cost_micros::numeric * r.markup_bp / 10000 / 1000000 / 10000 as per_token
    from platform.usage_rates_live r
    where r.key like 'ai.%'
  ),
  used as (
    select case when u.model like 'claude-opus%' then 'ai.opus.' else 'ai.' end as family,
      u.source::text as source, u.teammate_id,
      u.input_tokens, u.output_tokens, u.cache_read_tokens, u.cache_write_tokens,
      least(u.cache_write_hour_tokens, u.cache_write_tokens) as cache_write_hour_tokens
    from app.ai_usage u
    where u.workspace_id = p_workspace and u.created_at >= v_since
    union all
    select case when r.model like 'claude-opus%' then 'ai.opus.' else 'ai.' end,
      'assistant_run', null::uuid,
      r.input_tokens, r.output_tokens, r.cache_read_tokens, r.cache_write_tokens,
      least(r.cache_write_hour_tokens, r.cache_write_tokens)
    from app.assistant_runs r
    where r.workspace_id = p_workspace and r.started_at >= v_since
  ),
  priced as (
    select x.source, x.teammate_id,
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
    coalesce((select w.ai_daily_limit_cents from app.usage_wallets w where w.workspace_id = p_workspace), 1000)::bigint,
    coalesce(sum(p.cents), 0)::numeric,
    coalesce(sum(p.cents) filter (
      where p.source = 'teammate' and p_teammate is not null and p.teammate_id = p_teammate), 0)::numeric
  from priced p;
end $$;

revoke all on function private.ai_spend_today(uuid, uuid) from public;
grant execute on function private.ai_spend_today(uuid, uuid) to authenticated, service_actor;
