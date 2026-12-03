
-- =============================================================================
-- Design Studio (design), part 3: earlier versions, and when a person last
-- changed a design (HANDSFREEOS_DESIGN_STUDIO_IMPLEMENTATION_PLAN.md,
-- docs/designstudio.md).
--
--        **changed_at** is when a person last changed a design: what the
--        Designs page sorts by and says ("Changed 5 minutes ago"). The table's
--        `updated_at` is stamped by its trigger on every write, so the brand
--        kit's catch-up and keeping a small picture moved it too, and every
--        design that follows the kit read as changed just now. The commands
--        set `changed_at` themselves, only for a person's change. It starts as
--        each design's `updated_at`; the trigger is held still for that one
--        statement, so nothing reads as changed by this migration.
--
--        **design_versions** keeps a design's drawing as it was: at the end of
--        each sitting (kept as the next sitting's first save lands), and just
--        before an earlier version is brought back. The newest 30 of a design
--        are kept; the command that keeps one drops the oldest. A version goes
--        with its design.
--
--        Additive: the code running before this lands reads and writes the
--        table as it did.
-- =============================================================================

alter table addon_design.designs add column changed_at timestamptz;
alter table addon_design.designs disable trigger designs_updated_at;
update addon_design.designs set changed_at = updated_at;
alter table addon_design.designs enable trigger designs_updated_at;
alter table addon_design.designs
  alter column changed_at set default now(),
  alter column changed_at set not null;
-- The Designs and Templates pages: a business's, the last changed first.
create index designs_changed_idx on addon_design.designs (workspace_id, template, changed_at desc);

create table addon_design.design_versions (
  id uuid primary key default gen_random_uuid(),
  record_id uuid not null references addon_design.designs (record_id) on delete cascade,
  workspace_id uuid not null references app.workspaces (id) on delete cascade,
  -- The design's revision this drawing was.
  revision integer not null check (revision >= 1),
  doc jsonb not null check (jsonb_typeof(doc) = 'object'),
  -- Why it was kept: a sitting ended, or an earlier version was about to take its place.
  why text not null check (why in ('sitting', 'restore')),
  -- Who had changed it last, and when.
  saved_by uuid references app.users (id) on delete set null,
  saved_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique (record_id, revision)
);
create index design_versions_list_idx on addon_design.design_versions (record_id, saved_at desc);
create index design_versions_workspace_idx on addon_design.design_versions (workspace_id);
create index design_versions_saved_by_idx on addon_design.design_versions (saved_by) where saved_by is not null;
select private.addon_table_policies(
  'addon_design.design_versions', 'design.use', 'design.use', 'design.use', 'record_id');
