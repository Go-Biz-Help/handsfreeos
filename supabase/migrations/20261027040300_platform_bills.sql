-- =============================================================================
-- Admin → Money, platform bills (20261027040300): what HandsFreeOS pays to run,
-- and Stripe's real fees, taken out of the profit or loss.
--
--        The owner, 3 Dec 2026: "the admin money page should also add my
--        vercel, supabase, fly.io, expo, and other platforms im being charged
--        for to calculate my cost it should also take out the stripe fees
--        from the final profit or loss lines".
--
--        - **Platform bills** (platform.platform_bills): what staff type in
--          for each service, a month, a year or once, from a date (and to one
--          when it stops). Admin → Money spreads each over the days it covers.
--        - **Read charges** (platform.platform_charges): what the worker reads
--          from a service's own billing. Vercel says its charges a day; Stripe
--          says the fee on every payment and its own monthly fees. A service's
--          readings count instead of its typed bill for the days they cover,
--          and Stripe's instead of the 2.9% + 30¢ estimate.
--        - **What has been read** (platform.platform_reads): the stretch each
--          service's readings cover, and why the last try failed, if it did.
--
--        The two readers gain the read charges: admin_money_lines as
--        `platform` and `stripe_fee` lines, admin_money_log as their own kinds.
--
-- Only adds: three tables, and two functions replaced with the same signature.
-- =============================================================================

-- ---------- what staff type in ----------
create table platform.platform_bills (
  id uuid primary key default gen_random_uuid(),
  -- One of the services Admin → Money names, or `custom.<name>` for anything else.
  service text not null check (
    service ~ '^(vercel|supabase|fly|expo|postmark|github|apple|google_play|cloudflare|custom\.[a-z0-9][a-z0-9-]{0,39})$'
  ),
  -- What a custom one is called; the named ones are named by core.
  name text not null default '' check (length(name) <= 60),
  amount_cents bigint not null check (amount_cents between 0 and 100000000),
  every text not null check (every in ('month', 'year', 'once')),
  starts_on date not null,
  -- The last day it was paid for; open while it still is.
  ends_on date check (ends_on is null or ends_on >= starts_on),
  note text not null default '' check (length(note) <= 300),
  recorded_by uuid references app.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index platform_bills_service_idx on platform.platform_bills (service, starts_on);

comment on table platform.platform_bills is
  'What HandsFreeOS pays to run (20261027040300, Admin → Money): hosting, the database, email, the app stores. Typed '
  'by staff, a month, a year or once; the page spreads each over the days it covers. Staff only.';

alter table platform.platform_bills enable row level security;
create policy platform_bills_staff on platform.platform_bills for all to authenticated
  using ((select private.staff_can('platform.money.manage')))
  with check ((select private.staff_can('platform.money.manage')));

grant select, insert, update, delete on platform.platform_bills to authenticated;
revoke all on platform.platform_bills from anon;

-- ---------- what the worker reads ----------
create table platform.platform_charges (
  id uuid primary key default gen_random_uuid(),
  service text not null check (service in ('vercel', 'stripe')),
  -- The service's own name for it: Stripe's balance transaction, or Vercel's day and product.
  ref text not null check (length(ref) between 1 and 200),
  charged_at timestamptz not null,
  -- Negative for a credit or a fee given back.
  amount_cents bigint not null check (abs(amount_cents) <= 100000000),
  what text not null default '' check (length(what) <= 120),
  read_at timestamptz not null default now(),
  unique (service, ref)
);

create index platform_charges_at_idx on platform.platform_charges (charged_at desc);

comment on table platform.platform_charges is
  'What a service HandsFreeOS pays says it charged (20261027040300, Admin → Money): Stripe''s fees, Vercel''s charges a '
  'day. Read by the worker every hour; counts instead of a typed bill (or the card-fee estimate) where it covers.';

alter table platform.platform_charges enable row level security;
create policy platform_charges_staff on platform.platform_charges for select to authenticated
  using ((select private.staff_can('platform.money.manage')));
create policy platform_charges_service on platform.platform_charges for all to service_actor
  using (true) with check (true);

grant select on platform.platform_charges to authenticated;
grant select, insert, update on platform.platform_charges to service_actor;
revoke all on platform.platform_charges from anon;

create table platform.platform_reads (
  service text primary key check (service in ('vercel', 'stripe')),
  -- The stretch its readings cover; null until one has been read.
  read_from timestamptz,
  read_through timestamptz,
  -- Why the last try failed, in the worker's words; empty when it worked.
  problem text not null default '' check (length(problem) <= 300),
  tried_at timestamptz not null default now()
);

comment on table platform.platform_reads is
  'How far each service''s readings in platform.platform_charges reach, and the last try''s trouble (20261027040300).';

alter table platform.platform_reads enable row level security;
create policy platform_reads_staff on platform.platform_reads for select to authenticated
  using ((select private.staff_can('platform.money.manage')));
create policy platform_reads_service on platform.platform_reads for all to service_actor
  using (true) with check (true);

grant select on platform.platform_reads to authenticated;
grant select, insert, update on platform.platform_reads to service_actor;
revoke all on platform.platform_reads from anon;

-- ---------- a stretch of time, a line per day and kind: now with the read charges ----------
-- As 20261027039800, plus `platform` (a service's read charges, item = the service) and `stripe_fee` (Stripe's fees).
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
    union all
    -- What a service said it charged us (Vercel), and Stripe's own fees.
    select c.charged_at, case when c.service = 'stripe' then 'stripe_fee' else 'platform' end,
      case when c.service = 'stripe' then '' else c.service end, null, false, 0, 0, c.amount_cents
    from platform.platform_charges c
    where c.amount_cents <> 0 and c.charged_at >= p_from and c.charged_at < p_to
  )
  select (l.at at time zone p_zone)::date, l.source, l.item, l.model, coalesce(l.own, false),
    count(*)::bigint, sum(l.in_c)::bigint, sum(l.charged_c)::bigint, sum(l.cost_c)::bigint
  from lines l
  group by 1, 2, 3, 4, 5;
end
$$;

revoke all on function private.admin_money_lines(timestamptz, timestamptz, text) from public;
grant execute on function private.admin_money_lines(timestamptz, timestamptz, text) to authenticated;

-- ---------- the log: now with Stripe's fees and the read charges ----------
-- As 20261027039800, plus the kinds `stripe_fee` (one per Stripe fee, detail = what Stripe called it) and `platform`
-- (a service's charge for a day and product, item = the service).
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
    union all
    select c.id, c.charged_at, case when c.service = 'stripe' then 'stripe_fee' else 'platform' end, null, null,
      c.service, null, c.what, 'paid', 0, 0, c.amount_cents
    from platform.platform_charges c
    where c.amount_cents <> 0
      and ((c.service = 'stripe' and 'stripe_fee' = any(p_kinds)) or (c.service <> 'stripe' and 'platform' = any(p_kinds)))
      and c.charged_at >= p_from and c.charged_at < p_to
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
