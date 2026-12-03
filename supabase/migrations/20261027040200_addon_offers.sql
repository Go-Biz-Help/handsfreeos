-- =============================================================================
-- Admin → Add-on prices: staff set what each add-on costs and whether it's on sale.
--
--        The owner, 3 Dec 2026: "need an admin page to price each of the add ons
--        monthly and yearly and add a trial period, make them live, promote
--        certain ones so they stay at the top of the add ons list and any other
--        features that may be useful for this".
--
--        Until now an add-on's price and trial were in code (each manifest's
--        `billing`), and it went on sale only when its catalogue status in code
--        said `available` (20261027028500). Now staff with
--        platform.addons.manage set them on Admin → Add-on prices:
--
--        - **platform.addon_offers**: one row per add-on staff have saved. Its
--          monthly price (none: free), its yearly price (none: monthly only),
--          its free trial, a sale (a lower monthly and yearly price, for the
--          first so many payments or for as long as they keep it, until a day
--          or until staff end it), whether it's promoted to the top of the
--          Add-ons list, its place in the list, and a short badge ("New"). An
--          add-on with no row costs what its manifest says, as before.
--        - **platform.addon_overrides can now go up** (it went only down): `available`
--          puts an add-on on sale whatever the code says, and `built` hides one the
--          code says is available (only businesses given it see it). `deprecated`
--          (stopped selling: those who have it keep it) and `unavailable` are as before.
--        - **app.addon_subscriptions** gains `period` (`month` or `year`: the business
--          picks when it adds one with a yearly price) and a sale price for its
--          first payments (`special_cents`, `special_payments_left`), spent one a
--          payment as the plan's own special amount is (20261027037800). A row keeps
--          the price it started at, so a change of price reaches new sign-ups only.
--          A yearly price can pass $1,000, so `price_cents` may go to $10,000.
--        - Making a free add-on paid leaves every business that has it now with it
--          free (a gift, said so in its note), so nothing of theirs turns off; making a
--          paid one free stops what anyone was paying for it (`made_free`).
--
-- Only adds and widens: a table, a column check widened on two tables, three new columns, new functions, one
-- function with a new overload beside the old (the running code calls the old), two redefined with the same shape.
-- =============================================================================

-- ---------- what staff set for each add-on ----------
create table platform.addon_offers (
  addon_id text primary key check (addon_id ~ '^[a-z]{2,16}$'),
  -- A month's price for the whole business. Null: the add-on is free.
  monthly_cents integer check (monthly_cents is null or monthly_cents between 50 and 100000),
  -- A year's price. Null: monthly only.
  yearly_cents integer check (yearly_cents is null or yearly_cents between 50 and 1000000),
  -- Days free the first time a business adds it (once per business).
  trial_days integer not null default 0 check (trial_days between 0 and 90),
  -- A sale: a lower price for new sign-ups while it lasts. Either price may be left out.
  sale_monthly_cents integer check (sale_monthly_cents is null or sale_monthly_cents between 0 and 100000),
  sale_yearly_cents integer check (sale_yearly_cents is null or sale_yearly_cents between 0 and 1000000),
  -- For how many payments a sign-up pays the sale price, then the regular one. Null: for as long as they keep it.
  sale_payments integer check (sale_payments is null or sale_payments between 1 and 36),
  -- When the sale stops taking sign-ups. Null: until staff end it.
  sale_ends_at timestamptz,
  -- Kept at the top of the Add-ons list, above the rest.
  promoted boolean not null default false,
  -- Its place in the list (lowest first), among the promoted ones or among the rest.
  position integer not null default 0 check (position between 0 and 10000),
  -- A few words beside its name on the Add-ons page ("New", "Most popular").
  badge text check (badge is null or length(btrim(badge)) between 1 and 24),
  updated_by uuid references app.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  check (yearly_cents is null or monthly_cents is not null),
  check (sale_monthly_cents is null or (monthly_cents is not null and sale_monthly_cents < monthly_cents)),
  check (sale_yearly_cents is null or (yearly_cents is not null and sale_yearly_cents < yearly_cents)),
  check (sale_payments is null or sale_monthly_cents is not null or sale_yearly_cents is not null)
);
create index addon_offers_updated_by_idx on platform.addon_offers (updated_by);

comment on table platform.addon_offers is
  'What an add-on costs and how it''s shown (20261027040200, Admin → Add-on prices): its monthly and yearly price, free trial, a sale, promoted, its place and a badge. An add-on with no row costs what its manifest says. Written by staff with platform.addons.manage.';

alter table platform.addon_offers enable row level security;
-- Anyone signed in reads it: every business's Add-ons page shows the prices. Only staff who manage add-ons write it.
create policy addon_offers_read on platform.addon_offers for select to authenticated using (true);
create policy addon_offers_staff_insert on platform.addon_offers for insert to authenticated
  with check ((select private.staff_can('platform.addons.manage')));
create policy addon_offers_staff_update on platform.addon_offers for update to authenticated
  using ((select private.staff_can('platform.addons.manage')))
  with check ((select private.staff_can('platform.addons.manage')));
-- The worker charges at these prices and the website prints them.
create policy addon_offers_service_read on platform.addon_offers for select to service_actor using (true);
grant select, insert, update on platform.addon_offers to authenticated;
grant select on platform.addon_offers to service_actor;
revoke all on platform.addon_offers from anon;

-- ---------- on sale, hidden or stopped: the override can now go up ----------
alter table platform.addon_overrides drop constraint addon_overrides_status_check;
alter table platform.addon_overrides add constraint addon_overrides_status_check
  check (status in ('built', 'available', 'deprecated', 'unavailable'));
comment on table platform.addon_overrides is
  'HandsFreeOS''s own word on where an add-on stands for every business, whatever the code says: available (on sale), built (hidden: only businesses given it), deprecated (stopped selling: those who have it keep it) or unavailable (runs nowhere). Staff with platform.addons.manage.';

-- ---------- paid yearly, or at a sale price for the first payments ----------
alter table app.addon_subscriptions
  add column period text not null default 'month' check (period in ('month', 'year')),
  add column special_cents integer check (special_cents is null or special_cents between 0 and 1000000),
  add column special_payments_left integer
    check (special_payments_left is null or special_payments_left between 0 and 36);
comment on column app.addon_subscriptions.period is
  'month or year: how often it''s charged (20261027040200). The business picks when it adds one with a yearly price.';
comment on column app.addon_subscriptions.special_cents is
  'A sale price charged instead of price_cents while special_payments_left is above zero (20261027040200).';

alter table app.addon_subscriptions drop constraint addon_subscriptions_price_cents_check;
alter table app.addon_subscriptions add constraint addon_subscriptions_price_cents_check
  check (price_cents between 0 and 1000000);
alter table app.addon_subscriptions drop constraint addon_subscriptions_end_reason_check;
alter table app.addon_subscriptions add constraint addon_subscriptions_end_reason_check
  check (end_reason is null or end_reason in ('turned_off', 'stopped', 'unpaid', 'gift', 'made_free'));

/** What the next payment of a subscription is: its sale price while it has sale payments left, else its price. */
create or replace function private.addon_charge_cents(p_price integer, p_special integer, p_left integer)
returns integer language plpgsql immutable set search_path = '' as $$
begin
  return case when p_special is not null and coalesce(p_left, 0) > 0 then p_special else p_price end;
end $$;
revoke all on function private.addon_charge_cents(integer, integer, integer) from public;
grant execute on function private.addon_charge_cents(integer, integer, integer) to authenticated, service_actor;

/**
 * A paid add-on is added or turned back on (inside `addon.install` / `addon.enable`), at a price, monthly or yearly,
 * with a sale price for its first payments when one is on: as `addon_billing_start(uuid, text, integer, integer)`,
 * which stays for the code running before this, and charges monthly.
 */
create or replace function private.addon_billing_start(
  p_ws uuid, p_addon text, p_price_cents integer, p_trial_days integer,
  p_period text, p_special_cents integer, p_special_payments integer)
returns table (status text, trial_ends_at timestamptz, next_charge_at timestamptz, charge_now boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
  v_row app.addon_subscriptions%rowtype;
  v_org uuid;
  v_period text := coalesce(p_period, 'month');
  v_special integer := case when p_special_cents is not null and coalesce(p_special_payments, 0) > 0
                            then p_special_cents end;
  v_left integer := case when p_special_cents is not null and coalesce(p_special_payments, 0) > 0
                         then p_special_payments end;
begin
  if v_user is null or not private.has_permission(p_ws, 'money.manage') then
    raise exception 'Only someone who manages money here can add a paid add-on'
      using errcode = '42501', detail = 'addon_billing_not_yours';
  end if;
  if v_period not in ('month', 'year') then
    raise exception 'Monthly or yearly' using errcode = '22023', detail = 'addon_period_unknown';
  end if;
  select * into v_row from app.addon_subscriptions s
  where s.workspace_id = p_ws and s.addon_id = p_addon for update;
  -- Turned off from the page and back on before it stopped: nothing changes but the stop.
  if found and v_row.status in ('trial', 'active', 'past_due') then
    update app.addon_subscriptions s
       set stop_at = null,
           next_charge_at = coalesce(s.next_charge_at, case when s.status = 'trial' then s.trial_ends_at
                                                            else s.paid_through end)
     where s.workspace_id = p_ws and s.addon_id = p_addon
    returning s.status, s.trial_ends_at, s.next_charge_at into v_row.status, v_row.trial_ends_at, v_row.next_charge_at;
    return query select v_row.status, v_row.trial_ends_at, v_row.next_charge_at, false;
    return;
  end if;
  if not private.addon_billing_has_card(p_ws) then
    raise exception 'Add a card first' using errcode = '23514', detail = 'addon_needs_card';
  end if;
  if not found then
    select w.organization_id into v_org from app.workspaces w where w.id = p_ws;
    insert into app.addon_subscriptions as s (workspace_id, organization_id, addon_id, status, price_cents,
      period, special_cents, special_payments_left, trial_started_at, trial_ends_at, next_charge_at, started_by)
    values (p_ws, v_org, p_addon, case when p_trial_days > 0 then 'trial' else 'active' end, p_price_cents,
      v_period, v_special, v_left,
      case when p_trial_days > 0 then now() end,
      case when p_trial_days > 0 then now() + make_interval(days => p_trial_days) end,
      case when p_trial_days > 0 then now() + make_interval(days => p_trial_days) else now() end,
      v_user)
    returning s.status, s.trial_ends_at, s.next_charge_at into v_row.status, v_row.trial_ends_at, v_row.next_charge_at;
    return query select v_row.status, v_row.trial_ends_at, v_row.next_charge_at, v_row.status = 'active';
    return;
  end if;
  -- Ended before. Its trial still running: it carries on, at the price picked now (nothing was paid yet). A month or
  -- year already paid: the next charge is when it runs out, as it was. A first trial never had: it starts now.
  -- Otherwise a payment is due now, at today's price.
  if v_row.trial_ends_at is not null and v_row.trial_ends_at > now() and v_row.charge_count = 0 then
    update app.addon_subscriptions s
       set status = 'trial', price_cents = p_price_cents, period = v_period, special_cents = v_special,
           special_payments_left = v_left, next_charge_at = s.trial_ends_at, stop_at = null, ended_at = null,
           end_reason = null, started_by = v_user, started_at = now()
     where s.workspace_id = p_ws and s.addon_id = p_addon;
  elsif v_row.paid_through is not null and v_row.paid_through > now() then
    update app.addon_subscriptions s
       set status = 'active', next_charge_at = s.paid_through, stop_at = null, ended_at = null, end_reason = null,
           failed_at = null, problem = null, retry_count = 0, retry_from = null, next_retry_at = null,
           started_by = v_user, started_at = now()
     where s.workspace_id = p_ws and s.addon_id = p_addon;
  elsif v_row.trial_started_at is null and p_trial_days > 0 then
    update app.addon_subscriptions s
       set status = 'trial', price_cents = p_price_cents, period = v_period, special_cents = v_special,
           special_payments_left = v_left, trial_started_at = now(),
           trial_ends_at = now() + make_interval(days => p_trial_days),
           next_charge_at = now() + make_interval(days => p_trial_days), stop_at = null, ended_at = null,
           end_reason = null, started_by = v_user, started_at = now()
     where s.workspace_id = p_ws and s.addon_id = p_addon;
  else
    update app.addon_subscriptions s
       set status = 'active', price_cents = p_price_cents, period = v_period, special_cents = v_special,
           special_payments_left = v_left, next_charge_at = now(), stop_at = null,
           ended_at = null, end_reason = null, failed_at = null, problem = null, retry_count = 0,
           retry_from = null, next_retry_at = null, started_by = v_user, started_at = now()
     where s.workspace_id = p_ws and s.addon_id = p_addon;
  end if;
  return query select s.status, s.trial_ends_at, s.next_charge_at,
                      s.status = 'active' and s.next_charge_at <= now()
               from app.addon_subscriptions s where s.workspace_id = p_ws and s.addon_id = p_addon;
end $$;

revoke all on function private.addon_billing_start(uuid, text, integer, integer, text, integer, integer) from public;
grant execute on function private.addon_billing_start(uuid, text, integer, integer, text, integer, integer)
  to authenticated;

/**
 * Keep it (`addon_billing.keep`): as before (20261027028500), and kept after a gift it's paid monthly at the price
 * it's given, with no sale price left over from before.
 */
create or replace function private.addon_billing_keep(p_ws uuid, p_addon text, p_price_cents integer)
returns timestamptz language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid := auth.uid();
  v_row app.addon_subscriptions%rowtype;
  v_until timestamptz;
  v_org uuid;
  v_next timestamptz;
begin
  if v_user is null or not private.has_permission(p_ws, 'money.manage') then
    raise exception 'Only someone who manages money here can keep a paid add-on'
      using errcode = '42501', detail = 'addon_billing_not_yours';
  end if;
  select g.free_until into v_until from platform.addon_grants g
  where g.workspace_id = p_ws and g.addon_id = p_addon and g.free_until > now();
  select * into v_row from app.addon_subscriptions s
  where s.workspace_id = p_ws and s.addon_id = p_addon for update;
  if v_until is not null then
    if not private.addon_billing_has_card(p_ws) then
      raise exception 'Add a card first' using errcode = '23514', detail = 'addon_needs_card';
    end if;
    if v_row.workspace_id is null then
      select w.organization_id into v_org from app.workspaces w where w.id = p_ws;
      insert into app.addon_subscriptions (workspace_id, organization_id, addon_id, status, price_cents,
        paid_through, next_charge_at, started_by)
      values (p_ws, v_org, p_addon, 'active', p_price_cents, v_until, v_until, v_user);
    else
      update app.addon_subscriptions s
         set status = 'active', price_cents = p_price_cents, period = 'month', special_cents = null,
             special_payments_left = null, paid_through = greatest(s.paid_through, v_until),
             next_charge_at = greatest(s.paid_through, v_until), stop_at = null, ended_at = null,
             end_reason = null, failed_at = null, problem = null, retry_count = 0, retry_from = null,
             next_retry_at = null, started_by = v_user, started_at = now()
       where s.workspace_id = p_ws and s.addon_id = p_addon;
    end if;
    select s.next_charge_at into v_next from app.addon_subscriptions s
    where s.workspace_id = p_ws and s.addon_id = p_addon;
    return v_next;
  end if;
  if v_row.workspace_id is null or v_row.status not in ('trial', 'active') or v_row.stop_at is null then
    raise exception 'It isn''t set to turn off' using errcode = '23514', detail = 'addon_billing_not_stopping';
  end if;
  update app.addon_subscriptions s set next_charge_at = s.stop_at, stop_at = null
   where s.workspace_id = p_ws and s.addon_id = p_addon
  returning s.next_charge_at into v_next;
  return v_next;
end $$;

-- ---------- a price put on or taken off ----------
/**
 * Staff gave a free add-on a price (`p_now_paid`): every business that has it now keeps it free, as a gift that
 * says why, so the worker never turns theirs off for not paying. Or staff made a paid one free: what anyone was paying
 * for it stops (`made_free`). Says how many businesses it touched.
 */
create or replace function private.addon_offer_price_moved(p_addon text, p_now_paid boolean)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_n integer;
begin
  if not private.staff_can('platform.addons.manage') then
    raise exception 'Only HandsFreeOS staff who manage add-ons can change what one costs'
      using errcode = '42501', detail = 'addon_offer_forbidden';
  end if;
  if p_now_paid then
    insert into platform.addon_grants (workspace_id, addon_id, note, granted_by)
    select i.workspace_id, i.addon_id, 'Had it before it had a price, so it stays free.', auth.uid()
    from app.addon_installations i
    where i.addon_id = p_addon and i.state in ('installing', 'enabled', 'disabled')
    on conflict (workspace_id, addon_id) do nothing;
  else
    update app.addon_subscriptions s
       set status = 'ended', next_charge_at = null, stop_at = null, failed_at = null, problem = null,
           retry_count = 0, retry_from = null, next_retry_at = null, ended_at = now(), end_reason = 'made_free'
     where s.addon_id = p_addon and s.status <> 'ended';
  end if;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

revoke all on function private.addon_offer_price_moved(text, boolean) from public;
grant execute on function private.addon_offer_price_moved(text, boolean) to authenticated;

-- ---------- how each add-on is doing, for Admin → Add-on prices ----------
/**
 * Per add-on, across every business but HandsFreeOS's own: how many have it on, are in a free trial, pay (and of
 * those, yearly), owe a failed payment, and have it free from HandsFreeOS, with what the payers bring in a month (a
 * yearly price over twelve). Staff who manage add-ons only.
 */
create or replace function private.addon_offer_counts()
returns table (addon_id text, running bigint, trial bigint, paying bigint, yearly bigint, past_due bigint,
               gifts bigint, monthly_cents bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.staff_can('platform.addons.manage') then
    raise exception 'Only HandsFreeOS staff who manage add-ons can read this.'
      using errcode = '42501', detail = 'addon_offer_forbidden';
  end if;
  return query
  with own as (select x.id from private.admin_money_own_ids() as x(id)),
  ids as (
    select i.addon_id from app.addon_installations i
    union select s.addon_id from app.addon_subscriptions s
    union select g.addon_id from platform.addon_grants g
  )
  select ids.addon_id,
    (select count(*) from app.addon_installations i
      where i.addon_id = ids.addon_id and i.state = 'enabled' and i.workspace_id not in (select o.id from own o)),
    (select count(*) from app.addon_subscriptions s
      where s.addon_id = ids.addon_id and s.status = 'trial' and s.workspace_id not in (select o.id from own o)),
    (select count(*) from app.addon_subscriptions s
      where s.addon_id = ids.addon_id and s.status in ('active', 'past_due')
        and s.workspace_id not in (select o.id from own o)),
    (select count(*) from app.addon_subscriptions s
      where s.addon_id = ids.addon_id and s.status in ('active', 'past_due') and s.period = 'year'
        and s.workspace_id not in (select o.id from own o)),
    (select count(*) from app.addon_subscriptions s
      where s.addon_id = ids.addon_id and s.status = 'past_due' and s.workspace_id not in (select o.id from own o)),
    (select count(*) from platform.addon_grants g
      where g.addon_id = ids.addon_id and (g.free_until is null or g.free_until > now())
        and g.workspace_id not in (select o.id from own o)),
    (select coalesce(sum(case when s.period = 'year'
                              then round(private.addon_charge_cents(s.price_cents, s.special_cents,
                                                                    s.special_payments_left) / 12.0)
                              else private.addon_charge_cents(s.price_cents, s.special_cents,
                                                              s.special_payments_left) end), 0)::bigint
      from app.addon_subscriptions s
      where s.addon_id = ids.addon_id and s.status in ('active', 'past_due')
        and s.workspace_id not in (select o.id from own o))
  from ids;
end $$;

revoke all on function private.addon_offer_counts() from public;
grant execute on function private.addon_offer_counts() to authenticated;

-- ---------- Admin → Money counts a yearly add-on as a twelfth a month ----------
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
  ), addon_lines as (
    select s.status,
      case when s.period = 'year'
           then round(private.addon_charge_cents(s.price_cents, s.special_cents, s.special_payments_left) / 12.0)
           else private.addon_charge_cents(s.price_cents, s.special_cents, s.special_payments_left)
      end::bigint as monthly
    from app.addon_subscriptions s
    where s.status <> 'ended' and s.workspace_id not in (select ow.id from own ow)
  ), wallets as (
    select w.balance_cents from app.usage_wallets w
    where w.stage <> 'agency' and w.workspace_id not in (select ow.id from own ow)
  )
  select pl.state, count(*)::bigint, coalesce(sum(pl.monthly), 0)::bigint from plan_lines pl group by pl.state
  union all
  select 'plan_stopping', count(*)::bigint, coalesce(sum(pl.monthly), 0)::bigint from plan_lines pl
    where pl.charge > 0 and pl.renewal_stopped_at is not null
  union all
  select 'addon_paying', count(*)::bigint, coalesce(sum(a.monthly), 0)::bigint from addon_lines a
    where a.status in ('active', 'past_due')
  union all
  select 'addon_trial', count(*)::bigint, coalesce(sum(a.monthly), 0)::bigint from addon_lines a
    where a.status = 'trial'
  union all
  select 'balances_held', count(*)::bigint, coalesce(sum(w.balance_cents), 0)::bigint from wallets w
    where w.balance_cents > 0
  union all
  select 'balances_owed', count(*)::bigint, coalesce(sum(-w.balance_cents), 0)::bigint from wallets w
    where w.balance_cents < 0;
end
$$;
