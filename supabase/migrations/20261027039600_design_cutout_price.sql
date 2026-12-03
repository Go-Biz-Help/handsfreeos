-- =============================================================================
-- Design Studio: a removed background has a price of its own
-- (docs/designstudio.md, "AI pictures").
--
--        Remove background was charged as `ai.image`, 9 cents: the price of a
--        picture OpenAI makes, which costs about 6. A cut-out costs HandsFreeOS
--        $0.018 at fal.ai, so it gets its own line on the card at the usual
--        1.5x: **ai.cutout**, 3 cents.
--
--        Only adds a line. The worker that's running goes on charging `ai.image`
--        until the new one is deployed, and a picture made stays 9 cents.
-- =============================================================================

-- ---------- the card ----------
-- Mirrors core's USAGE_KEYS; packages/db/test/parity.test.ts asserts the two lists are identical. The key joins
-- whatever the check allows now, as 20261027026500 added ai.web_search.
do $$
declare
  allowed text[];
begin
  select array_agg(t.m[1] order by t.n) into allowed
  from pg_constraint c
  cross join lateral regexp_matches(pg_get_constraintdef(c.oid), '''([^'']+)''', 'g') with ordinality as t(m, n)
  where c.conrelid = 'platform.usage_rates'::regclass and c.conname = 'usage_rates_key_check';
  if allowed is null then
    raise exception 'platform.usage_rates has no usage_rates_key_check to add ai.cutout to';
  end if;
  allowed := allowed || array(select k from unnest(array['ai.cutout']) as k where k <> all (allowed));
  alter table platform.usage_rates drop constraint usage_rates_key_check;
  execute format(
    'alter table platform.usage_rates add constraint usage_rates_key_check check (key in (%s))',
    (select string_agg(quote_literal(k), ', ' order by i) from unnest(allowed) with ordinality as u(k, i))
  );
end $$;

-- Kept in step with core's SEED_RATES: what fal.ai charges for one cut-out ($0.018), at 1.5x, in whole cents.
insert into platform.usage_rates (version, key, unit, cost_micros, markup_bp, min_charge_cents, round_up_to, notes)
select live.version, 'ai.cutout', 'fee'::platform.usage_unit, 18000, 15000, 3, 'none',
  'One background taken away from a picture in Design Studio (fal.ai''s Bria RMBG 2.0, $0.018). Charged 3c.'
from (select coalesce(max(version), 1) as version from platform.usage_rates where effective_to is null) live
where not exists (select 1 from platform.usage_rates r where r.key = 'ai.cutout' and r.effective_to is null);
