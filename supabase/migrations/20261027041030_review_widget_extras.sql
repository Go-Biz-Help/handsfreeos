-- =============================================================================
-- Reviews on the business's website, the extras (HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md, "Embedding extras").
--
--        Two layouts that sit in a corner of every page of the business's
--        site rather than in one spot: a floating badge that opens the
--        reviews, and a pop-up that shows recent reviews one at a time. Which
--        corner is `corner`.
--
--        `keywords`: show only reviews that mention one of these words, or a
--        team member's name. Like the star filter, it never changes the
--        average and count a layout shows (the owner, 2026-12-04).
--
--        app.review_widget_days: how often each layout was seen on a website
--        and clicked, one row a day. Only the worker writes it, from the
--        layout's own page on the business's site; the team reads it.
-- =============================================================================

alter table app.review_widgets
  drop constraint review_widgets_layout_check,
  add constraint review_widgets_layout_check
    check (layout in ('grid', 'carousel', 'list', 'badge', 'spotlight', 'floating', 'popup')),
  add column corner text not null default 'right' check (corner in ('left', 'right')),
  add column keywords text[] not null default '{}' check (cardinality(keywords) <= 10);

grant update (corner, keywords) on app.review_widgets to authenticated;

create table app.review_widget_days (
  widget_id uuid not null references app.review_widgets (id) on delete cascade,
  workspace_id uuid not null references app.workspaces (id) on delete cascade,
  -- The day in UTC.
  day date not null,
  -- Times it showed on a website.
  views integer not null default 0 check (views >= 0),
  -- Times someone clicked through it: Leave a review, a review on Google or Facebook, or opening a badge.
  clicks integer not null default 0 check (clicks >= 0),
  primary key (widget_id, day)
);
create index review_widget_days_workspace_idx on app.review_widget_days (workspace_id, day desc);

-- ---------- RLS ----------
alter table app.review_widget_days enable row level security;

-- The whole team sees them, like the layouts.
create policy review_widget_days_select on app.review_widget_days for select to authenticated
  using (workspace_id in (select private.accessible_workspace_ids()));
-- The worker counts them for the public page, in that business's scope.
create policy review_widget_days_service_all on app.review_widget_days for all to service_actor
  using (workspace_id = private.system_scope_workspace())
  with check (workspace_id = private.system_scope_workspace());

-- ---------- grants ----------
grant select on app.review_widget_days to authenticated;
grant select, insert, update on app.review_widget_days to service_actor;
revoke all on app.review_widget_days from anon;
