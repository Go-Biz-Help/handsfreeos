-- =============================================================================
-- Staff change a business's plan from its page in Admin (the owner's ask, 2026-11-29).
--
--        **What staff may change**, on a plan that renews by card: when its free trial ends (or end it now),
--        the day of its next payment, its regular price, a special amount for its next few payments, and
--        whether it's billed by the month or the year. None of them charges anybody on the spot: the hourly
--        sweep charges what's due, as it always has.
--
--        **A special amount** is `special_cents` for the next `special_payments_left` payments. While any are
--        left, it's the charge instead of the price (and any code's discount): `private.founding_charge_cents`
--        and `private.plan_period_cents` say so, so the worker, the screens and the payment-day sums all agree.
--        Each payment uses one up, whichever way it's paid (a renewal, a retry, or a page of its own), because
--        a trigger counts them off `renewal_count`. A spot that moves to another grant loses it.
--
--        **What staff changed, and why**, is kept in `platform.plan_changes`, read only by staff: the business
--        sees the new numbers on Settings → Billing & Usage, and an email when staff tick the box.
--
--        **Only adds.** Nothing the running code calls changes shape: until the new code is up, nobody can set a
--        special amount, so the charge is the same sum as before.
-- =============================================================================

-- ---------- a special amount ----------
alter table app.workspace_plans
  /** What each of the next few payments is, set by staff; null when there's none. */
  add column special_cents integer check (special_cents is null or special_cents between 0 and 10000000),
  /** How many payments the special amount is still for. */
  add column special_payments_left integer not null default 0
    check (special_payments_left between 0 and 120),
  add constraint workspace_plans_special_has_amount
    check (special_payments_left = 0 or special_cents is not null);

comment on column app.workspace_plans.special_cents is
  'Staff: what each of the next few payments is instead of the price (20261027037800). Null when there is none.';
comment on column app.workspace_plans.special_payments_left is
  'Staff: how many payments special_cents is still for; each payment, however it is paid, uses one up.';

/**
 * Each payment uses one up: the renewal count goes up whenever a month or year is paid, whether by the worker
 * (`founding.record_renewal`) or on a page of its own (`private.founding_checkout_paid`). A spot that moves to
 * another grant starts again with none.
 */
create or replace function private.plan_spend_special()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.grant_id is distinct from old.grant_id then
    new.special_cents := null;
    new.special_payments_left := 0;
  elsif new.renewal_count > old.renewal_count and new.special_payments_left > 0 then
    new.special_payments_left := greatest(new.special_payments_left - (new.renewal_count - old.renewal_count), 0);
    if new.special_payments_left = 0 then
      new.special_cents := null;
    end if;
  end if;
  return new;
end $$;

revoke all on function private.plan_spend_special() from public;

create trigger workspace_plans_spend_special before update of renewal_count, grant_id on app.workspace_plans
  for each row execute function private.plan_spend_special();

-- ---------- what a month or year costs ----------
/**
 * 20261027023600's charge, with a special amount winning while it lasts: then it's what's charged, instead of the
 * price less any code's discount. What moving the payment day earlier took off still comes off. Never below nothing.
 */
create or replace function private.founding_charge_cents(p_workspace uuid)
returns integer
language sql stable security definer set search_path = '' as $$
  select greatest(
           case when p.special_payments_left > 0 then coalesce(p.special_cents, 0)
                else p.price_cents
                     - case when p.discount_cents > 0
                             and (p.discount_until is null or p.current_period_end < p.discount_until)
                            then p.discount_cents else 0 end
           end
           - p.pay_day_credit_cents, 0)
  from app.workspace_plans p where p.workspace_id = p_workspace
$$;

/** The charge before any payment-day credit, with the special amount as above. The payment-day sums use it. */
create or replace function private.plan_period_cents(p_workspace uuid)
returns integer
language sql stable security definer set search_path = '' as $$
  select greatest(
           case when p.special_payments_left > 0 then coalesce(p.special_cents, 0)
                else p.price_cents
                     - case when p.discount_cents > 0
                             and (p.discount_until is null or p.current_period_end < p.discount_until)
                            then p.discount_cents else 0 end
           end, 0)
  from app.workspace_plans p where p.workspace_id = p_workspace
$$;

-- ---------- what staff changed ----------
create table platform.plan_changes (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references app.workspaces (id) on delete cascade,
  -- trial_end, pay_day, price, special or billing.
  kind text not null check (kind in ('trial_end', 'pay_day', 'price', 'special', 'billing')),
  -- What it was and what it is now, as the words on the page need them.
  before jsonb not null default '{}'::jsonb,
  after jsonb not null default '{}'::jsonb,
  -- Why, in staff's words. Only staff see it.
  note text not null default '' check (length(note) <= 500),
  -- The business's owners and admins were emailed about it.
  emailed boolean not null default false,
  changed_by uuid references app.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create index plan_changes_workspace_idx on platform.plan_changes (workspace_id, created_at desc);

comment on table platform.plan_changes is
  'Staff changes to a business''s plan (20261027037800): a trial''s end, the payment day, the price, a special '
  'amount, monthly or yearly. Staff only; the business sees the plan itself on Settings → Billing & Usage.';

alter table platform.plan_changes enable row level security;
create policy plan_changes_staff on platform.plan_changes for all to authenticated
  using ((select private.staff_can('platform.founding.manage')))
  with check ((select private.staff_can('platform.founding.manage')));

grant select, insert on platform.plan_changes to authenticated;
revoke all on platform.plan_changes from anon;
