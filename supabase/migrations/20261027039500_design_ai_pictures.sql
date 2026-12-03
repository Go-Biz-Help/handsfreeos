-- =============================================================================
-- Design Studio (design), part 6: AI pictures
-- (HANDSFREEOS_DESIGN_STUDIO_IMPLEMENTATION_PLAN.md, docs/designstudio.md).
--
--        **picture_asks** keeps what a person asked the AI for: a picture made
--        from a few words (`make`), or a picture from Your pictures with its
--        background taken away (`cutout`). The worker makes it in a job of its
--        own, keeps it in Your pictures with core's `picture.store`, and says
--        here how it ended: `ready`, or `failed` with why, in words for the
--        person. The editor reads the ask until it's done.
--
--        An ask's id is the id the picture has in Your pictures, made when it
--        was asked for, so a job tried again keeps one picture.
--
--        Additive: a new table, which nothing running before this reads.
-- =============================================================================

create table addon_design.picture_asks (
  -- Also the id of the picture it makes in Your pictures.
  id uuid primary key,
  workspace_id uuid not null references app.workspaces (id) on delete cascade,
  kind text not null check (kind in ('make', 'cutout')),
  -- make: what the picture should show. cutout: the name of the picture it's cut from.
  ask text not null check (char_length(ask) between 1 and 600),
  -- make: the shape it's drawn in.
  shape text check (shape in ('square', 'wide', 'tall')),
  -- cutout: where the picture it's cut from is kept, in the pictures bucket.
  source_path text check (source_path is null or char_length(source_path) <= 200),
  -- What the picture is called in Your pictures.
  name text not null check (char_length(name) between 1 and 200),
  status text not null default 'waiting' check (status in ('waiting', 'ready', 'failed')),
  -- Why it couldn't be made, in words for the person.
  problem text check (problem is null or char_length(problem) <= 400),
  -- How big it came out, in pixels.
  width integer check (width is null or width between 1 and 10000),
  height integer check (height is null or height between 1 and 10000),
  asked_by uuid references app.users (id) on delete set null,
  asked_at timestamptz not null default now(),
  done_at timestamptz,
  check ((kind = 'make') = (shape is not null)),
  check ((kind = 'cutout') = (source_path is not null)),
  check ((status = 'waiting') = (done_at is null)),
  check (status = 'failed' or problem is null)
);
-- The newest in a business, and the ones still waiting.
create index picture_asks_recent_idx on addon_design.picture_asks (workspace_id, asked_at desc);
create index picture_asks_asked_by_idx on addon_design.picture_asks (asked_by) where asked_by is not null;
select private.addon_table_policies('addon_design.picture_asks', 'design.use', 'design.use');
