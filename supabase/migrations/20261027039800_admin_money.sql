-- =============================================================================
-- Admin → Money (20261027039800): HandsFreeOS's own books on one page.
--
--        The owner, 2 Dec 2026: "an admin page that helps me know what's going
--        on financially with the business": what the APIs cost us, the
--        top-ups and balance charges, paid add-ons, plans, the revenue from
--        all of it, a log of every money event, and how much is left with
--        each provider and when it runs out.
--
--        Everything it reads is already kept: plan payments and refunds
--        (platform.plan_payments, plan_refunds), add-on charges
--        (app.addon_charges), top-ups (app.wallet_recharges), texting fees
--        (app.texting_fees), affiliate shares (platform.affiliate_commissions)
--        and every use a business is charged for, with what it cost us
--        (app.usage_ledger). Three staff-only readers put them side by side;
--        none of them is a business's to see, so each is `security definer`
--        and checks `platform.money.manage` for itself.
--
--        What's new is `platform.provider_balances`: what HandsFreeOS has left
--        with each provider it pays ahead. The worker reads Twilio's,
--        Deepgram's and fal.ai's hourly; Anthropic and OpenAI have no way to
--        ask, so staff type theirs in after they top up, and the page counts
--        down from there by what we've measured since.
--
-- Only adds: a staff permission, a table, an index, three functions.
-- =============================================================================

-- ---------- the staff permission ----------
insert into app.role_permissions (role, permission) values
  ('staff_admin', 'platform.money.manage');

-- ---------- what is left with each provider ----------
create table platform.provider_balances (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (provider in ('twilio', 'deepgram', 'fal', 'anthropic', 'openai')),
  -- What the provider said is left, or what staff typed. Twilio's can dip under zero.
  balance_cents bigint not null check (abs(balance_cents) <= 100000000000),
  -- read: the worker asked the provider. typed: staff wrote it in (Admin → Money → Set the balance).
  source text not null check (source in ('read', 'typed')),
  note text not null default '' check (length(note) <= 300),
  -- When it was true: now for a reading, or the moment staff saved it.
  read_at timestamptz not null default now(),
  recorded_by uuid references app.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create index provider_balances_latest_idx on platform.provider_balances (provider, read_at desc);

comment on table platform.provider_balances is
  'What HandsFreeOS has left with each provider it pays ahead (20261027039800): read hourly by the worker where the '
  'provider says (Twilio, Deepgram, fal.ai), typed by staff where it doesn''t (Anthropic, OpenAI). Staff only.';

alter table platform.provider_balances enable row level security;
create policy provider_balances_staff on platform.provider_balances for all to authenticated
  using ((select private.staff_can('platform.money.manage')))
  with check ((select private.staff_can('platform.money.manage')) and source = 'typed');
-- The worker writes its readings, and clears the ones older than 120 days.
create policy provider_balances_service on platform.provider_balances for all to service_actor
  using (true)
  with check (source = 'read');

grant select, insert on platform.provider_balances to authenticated;
grant select, insert, delete on platform.provider_balances to service_actor;
revoke all on platform.provider_balances from anon;

-- Admin → Money reads the ledger by when, across every business: without this it reads all of it each time.
create index usage_ledger_occurred_idx on app.usage_ledger (occurred_at desc);

-- ---------- which businesses are HandsFreeOS's own ----------
-- What our own businesses use (an agency-paid balance, or a practice business from Admin → Try onboarding) is a cost
-- with no money coming in, so the page counts it apart.
create or replace function private.admin_money_own_ids()
returns setof uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  return query
    select w.id from app.workspaces w
    join app.organizations o on o.id = w.organization_id
    left join app.usage_wallets uw on uw.workspace_id = w.id
    where uw.stage = 'agency' or o.practice_ends_at is not null;
end
$$;

revoke all on function private.admin_money_own_ids() from public;
grant execute on function private.admin_money_own_ids() to authenticated;

-- ---------- a stretch of time, a line per day and kind ----------
-- Every money event between p_from and p_to, added up by the day it fell on where the person looking is (p_zone),
-- by kind, by what it was (the plan, the add-on, the rate line), by the AI model, and by whether it was one of our own
-- businesses. Core works out the totals, the providers and the chart from these: the words and the sums are its.
--
-- in_cents is money that came in (negative going back out); charged_cents is what a balance was charged, or the free
-- credit given; cost_cents is what it cost HandsFreeOS.
create or replace function private.admin_money_lines(p_from timestamptz, p_to timestamptz, p_zone text)
returns table (
  day date,
  source text,
  item text,
  model text,
  own boolean,
  events bigint,
  in_cents bigint,
  charged_cents bigint,
  cost_cents bigint
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.staff_can('platform.money.manage') then
    raise exception 'Only HandsFreeOS staff who see the money can read this.' using errcode = '42501';
  end if;
  return query
  with own as (select x.id from private.admin_money_own_ids() as x(id)),
  lines as (
    select p.paid_at as at, 'plan'::text as source, coalesce(p.offer_id, '') as item, null::text as model,
      p.workspace_id in (select ow.id from own ow) as own,
      p.amount_cents::bigint as in_c, 0::bigint as charged_c, 0::bigint as cost_c
    from platform.plan_payments p
    where p.paid_at >= p_from and p.paid_at < p_to
    union all
    select r.refunded_at, 'plan_refund', coalesce(p.offer_id, ''), null, false, -r.amount_cents::bigint, 0, 0
    from platform.plan_refunds r join platform.plan_payments p on p.id = r.payment_id
    where r.status = 'succeeded' and r.refunded_at >= p_from and r.refunded_at < p_to
    union all
    select c.charged_at, 'addon', c.addon_id, null, c.workspace_id in (select ow.id from own ow),
      c.amount_cents::bigint, 0, 0
    from app.addon_charges c
    where c.amount_cents > 0 and c.charged_at >= p_from and c.charged_at < p_to
    union all
    select r.succeeded_at, 'topup', '', null, r.workspace_id in (select ow.id from own ow), r.amount_cents, 0, 0
    from app.wallet_recharges r
    where r.status = 'succeeded' and r.succeeded_at >= p_from and r.succeeded_at < p_to
    union all
    -- Texting fees are Twilio's, passed on at cost: in and out the same.
    select f.paid_at, 'fee', f.purpose::text, null, f.workspace_id in (select ow.id from own ow),
      coalesce(f.paid_cents, f.amount_cents)::bigint, 0, coalesce(f.paid_cents, f.amount_cents)::bigint
    from app.texting_fees f
    where f.status = 'paid' and f.paid_at >= p_from and f.paid_at < p_to
    union all
    -- Waived (paying online wasn't on): it went to the carriers anyway, so Twilio charged us.
    select coalesce(f.closed_at, f.created_at), 'fee_waived', f.purpose::text, null,
      f.workspace_id in (select ow.id from own ow), 0, 0, f.amount_cents::bigint
    from app.texting_fees f
    where f.status = 'waived' and coalesce(f.closed_at, f.created_at) >= p_from
      and coalesce(f.closed_at, f.created_at) < p_to
    union all
    -- Use, priced: an AI request's four parts share one row with no rate line, named by its model. The carrier's
    -- nightly corrections are Twilio's.
    select l.occurred_at, 'usage',
      coalesce(l.rate_key, case when l.cost_source = 'reconciled' then 'carrier.reconciled' else '' end),
      l.meta->>'model', l.workspace_id in (select ow.id from own ow),
      0, -l.amount_cents, coalesce(l.cost_cents, 0)
    from app.usage_ledger l
    where l.kind in ('spend', 'adjustment') and l.occurred_at >= p_from and l.occurred_at < p_to
    union all
    select l.occurred_at, 'credit', '', null, l.workspace_id in (select ow.id from own ow), 0, l.amount_cents, 0
    from app.usage_ledger l
    where l.kind = 'credit' and l.occurred_at >= p_from and l.occurred_at < p_to
    union all
    select l.occurred_at, 'wallet_refund', '', null, l.workspace_id in (select ow.id from own ow), l.amount_cents, 0, 0
    from app.usage_ledger l
    where l.kind = 'refund' and l.occurred_at >= p_from and l.occurred_at < p_to
    union all
    -- What affiliates earned on plan payments, and took back on refunds (negative).
    select c.earned_at, 'commission', c.kind, null, false, 0, 0, c.amount_cents
    from platform.affiliate_commissions c
    where c.earned_at >= p_from and c.earned_at < p_to
  )
  select (l.at at time zone p_zone)::date, l.source, l.item, l.model, coalesce(l.own, false),
    count(*)::bigint, sum(l.in_c)::bigint, sum(l.charged_c)::bigint, sum(l.cost_c)::bigint
  from lines l
  group by 1, 2, 3, 4, 5;
end
$$;

revoke all on function private.admin_money_lines(timestamptz, timestamptz, text) from public;
grant execute on function private.admin_money_lines(timestamptz, timestamptz, text) to authenticated;

-- ---------- the log: every money event, newest first ----------
-- One row per event, a page at a time (p_before_at and p_before_id are the last row of the page before). p_kinds
-- picks which: plan, plan_refund, addon, topup, fee, commission, credit, usage. A declined top-up and a failed or
-- waived texting fee are listed with nothing in.
create or replace function private.admin_money_log(
  p_from timestamptz,
  p_to timestamptz,
  p_kinds text[],
  p_before_at timestamptz,
  p_before_id uuid,
  p_limit int
)
returns table (
  id uuid,
  at timestamptz,
  kind text,
  workspace_id uuid,
  business text,
  item text,
  model text,
  detail text,
  status text,
  own boolean,
  in_cents bigint,
  charged_cents bigint,
  cost_cents bigint
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.staff_can('platform.money.manage') then
    raise exception 'Only HandsFreeOS staff who see the money can read this.' using errcode = '42501';
  end if;
  return query
  with own as (select x.id from private.admin_money_own_ids() as x(id)),
  lines as (
    select p.id, p.paid_at as at, 'plan'::text as kind, p.workspace_id, null::uuid as org,
      coalesce(p.offer_id, '') as item, null::text as model, p.how as detail, 'paid'::text as status,
      p.amount_cents::bigint as in_c, 0::bigint as charged_c, 0::bigint as cost_c
    from platform.plan_payments p
    where 'plan' = any(p_kinds) and p.paid_at >= p_from and p.paid_at < p_to
    union all
    select r.id, r.refunded_at, 'plan_refund', p.workspace_id, null, coalesce(p.offer_id, ''), null, '', r.status,
      case when r.status = 'succeeded' then -r.amount_cents::bigint else 0 end, 0, 0
    from platform.plan_refunds r join platform.plan_payments p on p.id = r.payment_id
    where 'plan_refund' = any(p_kinds) and r.refunded_at >= p_from and r.refunded_at < p_to
    union all
    select c.id, c.charged_at, 'addon', c.workspace_id, null, c.addon_id, null, '', 'paid',
      c.amount_cents::bigint, 0, 0
    from app.addon_charges c
    where 'addon' = any(p_kinds) and c.amount_cents > 0 and c.charged_at >= p_from and c.charged_at < p_to
    union all
    select r.id, coalesce(r.succeeded_at, r.updated_at), 'topup', r.workspace_id, null, '', null,
      coalesce(r.failure_message, ''), r.status::text,
      case when r.status = 'succeeded' then r.amount_cents else 0 end, 0, 0
    from app.wallet_recharges r
    where 'topup' = any(p_kinds) and r.status in ('succeeded', 'failed')
      and coalesce(r.succeeded_at, r.updated_at) >= p_from and coalesce(r.succeeded_at, r.updated_at) < p_to
    union all
    select f.id, coalesce(f.paid_at, f.closed_at, f.created_at), 'fee', f.workspace_id, null, f.purpose::text,
      null, f.problem, f.status::text,
      case when f.status = 'paid' then coalesce(f.paid_cents, f.amount_cents)::bigint else 0 end, 0,
      case when f.status in ('paid', 'waived') then coalesce(f.paid_cents, f.amount_cents)::bigint else 0 end
    from app.texting_fees f
    where 'fee' = any(p_kinds) and f.status in ('paid', 'waived', 'failed')
      and coalesce(f.paid_at, f.closed_at, f.created_at) >= p_from
      and coalesce(f.paid_at, f.closed_at, f.created_at) < p_to
    union all
    select c.id, c.earned_at, 'commission', null, c.organization_id, c.kind, null, a.name, 'paid', 0, 0,
      c.amount_cents
    from platform.affiliate_commissions c join platform.affiliates a on a.id = c.affiliate_id
    where 'commission' = any(p_kinds) and c.earned_at >= p_from and c.earned_at < p_to
    union all
    select l.id, l.occurred_at, 'credit', l.workspace_id, null, '', null, l.subject, 'paid', 0, l.amount_cents, 0
    from app.usage_ledger l
    where 'credit' = any(p_kinds) and l.kind = 'credit' and l.occurred_at >= p_from and l.occurred_at < p_to
    union all
    select l.id, l.occurred_at, 'usage', l.workspace_id, null,
      coalesce(l.rate_key, case when l.cost_source = 'reconciled' then 'carrier.reconciled' else '' end),
      l.meta->>'model', l.subject, 'paid', 0, -l.amount_cents, coalesce(l.cost_cents, 0)
    from app.usage_ledger l
    where 'usage' = any(p_kinds) and l.kind in ('spend', 'adjustment')
      and l.occurred_at >= p_from and l.occurred_at < p_to
  )
  select l.id, l.at, l.kind, l.workspace_id,
    coalesce(w.name, o.name, ''),
    l.item, l.model, coalesce(l.detail, ''), l.status,
    coalesce(l.workspace_id in (select ow.id from own ow), false),
    l.in_c, l.charged_c, l.cost_c
  from lines l
  left join app.workspaces w on w.id = l.workspace_id
  left join app.organizations o on o.id = l.org
  where p_before_at is null or (l.at, l.id) < (p_before_at, p_before_id)
  order by l.at desc, l.id desc
  limit least(greatest(coalesce(p_limit, 50), 1), 500);
end
$$;

revoke all on function private.admin_money_log(timestamptz, timestamptz, text[], timestamptz, uuid, int) from public;
grant execute on function private.admin_money_log(timestamptz, timestamptz, text[], timestamptz, uuid, int)
  to authenticated;

-- ---------- right now: plans, add-ons and balances ----------
-- Counts and money as they stand, our own businesses left out. A plan's or add-on's `cents` is what it brings in a
-- month (a yearly plan's charge over twelve); a balance's is what businesses have paid us ahead (held) or owe (owed).
-- A plan is in one of paying, trial, past_due or free; stopping counts those of them whose renewal was turned off.
create or replace function private.admin_money_now()
returns table (key text, count bigint, cents bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.staff_can('platform.money.manage') then
    raise exception 'Only HandsFreeOS staff who see the money can read this.' using errcode = '42501';
  end if;
  return query
  with own as (select x.id from private.admin_money_own_ids() as x(id)),
  plans as (
    select p.status, p.renewal_stopped_at,
      coalesce(private.founding_charge_cents(p.workspace_id), 0)::bigint as charge,
      private.founding_period(g.offer_id) as period,
      (p.trial_ends_at is not null and p.trial_ends_at > now()) as in_trial,
      (p.renewal_failed_at is not null or p.status in ('past_due', 'grace')) as behind
    from app.workspace_plans p
    left join platform.founding_grants g on g.id = p.grant_id
    where p.status <> 'canceled' and p.workspace_id not in (select ow.id from own ow)
  ), plan_lines as (
    select pl.*,
      case when pl.period is null then 0::bigint
           when pl.period >= interval '1 year' then round(pl.charge / 12.0)::bigint
           else pl.charge end as monthly,
      case when pl.charge = 0 then 'plan_free'
           when pl.in_trial then 'plan_trial'
           when pl.behind then 'plan_past_due'
           else 'plan_paying' end as state
    from plans pl
  ), wallets as (
    select w.balance_cents from app.usage_wallets w
    where w.stage <> 'agency' and w.workspace_id not in (select ow.id from own ow)
  )
  select pl.state, count(*)::bigint, coalesce(sum(pl.monthly), 0)::bigint from plan_lines pl group by pl.state
  union all
  select 'plan_stopping', count(*)::bigint, coalesce(sum(pl.monthly), 0)::bigint from plan_lines pl
    where pl.charge > 0 and pl.renewal_stopped_at is not null
  union all
  select 'addon_paying', count(*)::bigint, coalesce(sum(s.price_cents), 0)::bigint from app.addon_subscriptions s
    where s.status in ('active', 'past_due') and s.workspace_id not in (select ow.id from own ow)
  union all
  select 'addon_trial', count(*)::bigint, coalesce(sum(s.price_cents), 0)::bigint from app.addon_subscriptions s
    where s.status = 'trial' and s.workspace_id not in (select ow.id from own ow)
  union all
  select 'balances_held', count(*)::bigint, coalesce(sum(w.balance_cents), 0)::bigint from wallets w
    where w.balance_cents > 0
  union all
  select 'balances_owed', count(*)::bigint, coalesce(sum(-w.balance_cents), 0)::bigint from wallets w
    where w.balance_cents < 0;
end
$$;

revoke all on function private.admin_money_now() from public;
grant execute on function private.admin_money_now() to authenticated;
