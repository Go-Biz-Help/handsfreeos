-- =============================================================================
-- Reviews on the business's own website (HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md, part 4).
--
--        Reviews → On your website: layouts a business puts on its site with one
--        snippet. Each is a row: its name, its layout (grid, carousel, list,
--        badge, spotlight), what it shows (which sources, at least how many
--        stars, only ones with words, how many, the ones picked to go first),
--        a Leave a review button, its design (a form's FormDesign: colours,
--        font, corners, text size), and the sites allowed to show it.
--
--        The public page is /r/<site>/w/<id>, framed only by those sites
--        (lib/reviews/frame.ts). Honest by design (the owner, 2026-12-04): a
--        layout filters what it shows by stars, but its average and count are
--        always the true ones for the sources it shows. Private feedback never
--        shows, and neither does anything hidden from the website.
-- =============================================================================

create table app.review_widgets (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references app.workspaces (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 80),
  layout text not null default 'grid'
    check (layout in ('grid', 'carousel', 'list', 'badge', 'spotlight')),
  sources text[] not null default array['google', 'facebook', 'own']
    check (cardinality(sources) between 1 and 3 and sources <@ array['google', 'facebook', 'own']),
  -- At least this many stars; a Facebook recommendation counts as passing, a "doesn't recommend" only at 1.
  min_stars integer not null default 1 check (min_stars between 1 and 5),
  words_only boolean not null default false,
  max_count integer not null default 12 check (max_count between 1 and 50),
  -- Picked to show first, in this order.
  pinned uuid[] not null default '{}' check (cardinality(pinned) <= 20),
  leave_review boolean not null default true,
  -- A form's design (core's forms/design.ts); null follows the business's colour and brand kit.
  design jsonb check (design is null or jsonb_typeof(design) = 'object'),
  -- The sites allowed to show it (exact origins, each with its www twin). Empty: only HandsFreeOS's own pages.
  embed_origins text[] not null default '{}' check (cardinality(embed_origins) <= 20),
  archived_at timestamptz,
  created_by uuid references app.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index review_widgets_workspace_idx on app.review_widgets (workspace_id, created_at desc);
create index review_widgets_created_by_idx on app.review_widgets (created_by) where created_by is not null;
create trigger review_widgets_updated_at before update on app.review_widgets
  for each row execute function private.set_updated_at();
create trigger review_widgets_immutable before update on app.review_widgets
  for each row execute function private.forbid_tenant_column_change('workspace_id');

-- ---------- RLS ----------
alter table app.review_widgets enable row level security;

-- The whole team sees them; making and changing them is for whoever manages reviews.
create policy review_widgets_select on app.review_widgets for select to authenticated
  using (workspace_id in (select private.accessible_workspace_ids()));
create policy review_widgets_insert on app.review_widgets for insert to authenticated
  with check (private.has_permission(workspace_id, 'reviews.manage')
    and created_by = (select auth.uid()));
create policy review_widgets_update on app.review_widgets for update to authenticated
  using (private.has_permission(workspace_id, 'reviews.manage'))
  with check (private.has_permission(workspace_id, 'reviews.manage'));
-- The worker reads one for its public page, in that business's scope.
create policy review_widgets_service_all on app.review_widgets for all to service_actor
  using (workspace_id = private.system_scope_workspace())
  with check (workspace_id = private.system_scope_workspace());

-- ---------- grants ----------
grant select, insert on app.review_widgets to authenticated;
grant update (name, layout, sources, min_stars, words_only, max_count, pinned, leave_review, design,
  embed_origins, archived_at, updated_at) on app.review_widgets to authenticated;
grant select, insert, update, delete on app.review_widgets to service_actor;
revoke all on app.review_widgets from anon;
