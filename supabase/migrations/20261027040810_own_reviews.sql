-- =============================================================================
-- Reviews on the business's own page (HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md,
-- part 1).
--
--        A customer opens /r/<site>, picks stars, and either posts a review
--        there (provider 'own'), goes to Google, or, with 1 to 3 stars, tells
--        the business privately first (the owner's pick, 2026-12-04: Google is
--        offered to everyone, and low stars also get a private box).
--
--        An own review has no connection: nothing is read from anywhere.
--        `shared` false is the private kind, which the business sees and no
--        website ever shows. The reviewer's email and phone are kept for the
--        business alone, to get back to them. A review can be hidden from the
--        business's website with a reason, and shown again; it's never
--        deleted here, and the business's team still sees it.
--
--        Only the worker writes one (review.submit_own, as the system), from
--        the signed-out page. `private.review_route` finds the business by its
--        pages' name, as `private.form_route` does for a form.
-- =============================================================================

-- A place reviews are read from is Google or Facebook, never the business's own page.
alter table app.review_connections
  add constraint review_connections_not_own check (provider::text <> 'own');

alter table app.reviews alter column connection_id drop not null;

alter table app.reviews
  -- Read from a connection, or written on the business's own page: never both, never neither.
  add constraint reviews_own_has_no_connection
    check ((provider::text = 'own') = (connection_id is null)),
  -- False: told privately, for the business only. Only the business's own page can be told privately.
  add column shared boolean not null default true,
  add constraint reviews_private_is_own check (shared or provider::text = 'own'),
  -- How to get back to them, as they gave it on the page. The business's alone: no website shows it.
  add column contact_email text
    check (contact_email is null or length(btrim(contact_email)) between 3 and 320),
  add column contact_phone text
    check (contact_phone is null or length(btrim(contact_phone)) between 4 and 40),
  -- Kept off the business's website, with why. The review itself stays, for the team.
  add column hidden_at timestamptz,
  add column hidden_reason text check (hidden_reason is null
    or hidden_reason in ('spam', 'rude', 'not_about_us', 'private_info', 'not_a_customer')),
  add column hidden_by uuid references app.users (id) on delete set null,
  add constraint reviews_hidden_has_reason check ((hidden_at is null) = (hidden_reason is null)),
  -- Only reviews written on the business's own page can be hidden from its website this way.
  add constraint reviews_hide_own_only check (hidden_at is null or provider::text = 'own');

create index reviews_hidden_by_idx on app.reviews (hidden_by) where hidden_by is not null;

-- An own review has no connection to check against.
create or replace function private.check_review_refs()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_ws uuid;
begin
  if new.connection_id is null then
    return new;
  end if;
  select c.workspace_id into v_ws from app.review_connections c where c.id = new.connection_id;
  if v_ws is distinct from new.workspace_id then
    raise exception 'That connection belongs to another business'
      using errcode = '23514', detail = 'cross_workspace';
  end if;
  return new;
end $$;

-- What a customer wrote stays theirs: a browser may answer a review, and hide or show one, nothing more.
grant update (hidden_at, hidden_reason, hidden_by) on app.reviews to authenticated;

-- ---------- the business behind /r/<site> ----------
create function private.review_route(p_site_slug text)
returns table (workspace_id uuid, organization_id uuid, timezone text, site_name text, site_slug text)
language plpgsql stable security definer set search_path = '' as $$
begin
  -- citext's own equality (case-insensitive, and the unique index's), named because search_path is empty.
  return query
    select w.id, w.organization_id, w.timezone, s.name, s.slug::text
    from app.booking_sites s
    join app.workspaces w on w.id = s.workspace_id
    where s.slug operator(extensions.=) p_site_slug::extensions.citext
      and w.deletion_requested_at is null;
end $$;

revoke all on function private.review_route(text) from public, anon, authenticated;
grant execute on function private.review_route(text) to service_actor;
