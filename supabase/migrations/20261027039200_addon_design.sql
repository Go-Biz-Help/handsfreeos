-- =============================================================================
-- Design Studio (design), part 1: designs and the business's own templates
-- (HANDSFREEOS_DESIGN_STUDIO_IMPLEMENTATION_PLAN.md, docs/designstudio.md).
--
--        Started by `pnpm addon:new design`. The permission is its manifest's,
--        and exists only while it runs in a business; the parity test checks
--        the two lists match.
--
--        A **design** is a record of the add-on's kind `design_design`, so its
--        name, timeline, tasks, files and search are core's, and removing one
--        archives the record (an add-on's records are never deleted). This
--        table holds the rest: the size it was started in (a ready one by its
--        key, or the person's own, in pixels or inches), its drawing (`doc`:
--        the page and the words, pictures and shapes on it, checked by the
--        command that saves it), and `revision`, one more with every save, so
--        two windows can't overwrite each other.
--
--        A **template** is a design with `template` set: it's listed on
--        Templates, and a new design started from it is a copy.
--
--        `preview` is its small picture for the Designs page, a JPEG the
--        editor draws in the browser after a save, kept as the browser shows
--        it; `preview_revision` says which revision it shows.
-- =============================================================================

select private.register_addon_permissions('design', '[
  {"key": "design.use", "label": "Use Design Studio",
   "description": "See, make and change the business’s designs and templates. Removing one is for owners and admins.",
   "defaultRoles": ["admin", "member"]}
]'::jsonb);

select private.create_addon_schema('design');

create table addon_design.designs (
  record_id uuid primary key references app.custom_records (id) on delete cascade,
  workspace_id uuid not null references app.workspaces (id) on delete cascade,
  template boolean not null default false,
  -- The ready size it was started in; null for a size typed in.
  size_key text check (size_key is null or size_key ~ '^[a-z]{2,20}$'),
  unit text not null check (unit in ('px', 'in')),
  width numeric(8, 2) not null check (width > 0 and width <= 5000),
  height numeric(8, 2) not null check (height > 0 and height <= 5000),
  doc jsonb not null check (jsonb_typeof(doc) = 'object'),
  revision integer not null default 1 check (revision >= 1),
  preview text check (preview is null or length(preview) <= 150000),
  preview_revision integer,
  created_by uuid references app.users (id) on delete set null,
  edited_by uuid references app.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, record_id),
  check ((preview is null) = (preview_revision is null))
);
-- The Designs and Templates pages: a business's, the last changed first.
create index designs_list_idx on addon_design.designs (workspace_id, template, updated_at desc);
create index designs_created_by_idx on addon_design.designs (created_by) where created_by is not null;
create index designs_edited_by_idx on addon_design.designs (edited_by) where edited_by is not null;
select private.addon_table_policies('addon_design.designs', 'design.use', 'design.use', null, 'record_id');
