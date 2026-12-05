-- =============================================================================
-- Pushes for urgent ideas (HANDSFREEOS_ADDON_TEAMWORK_IMPLEMENTATION_PLAN.md, round 6).
--
--        An add-on's AI may mark an idea urgent only for something due within
--        24 hours, or a customer waiting. The plan sends those to phones:
--        while the business is open, through each person's add-ons switch,
--        only to people who can see the idea, and at most two a day from one
--        add-on to one person.
--
--        **Who it went to, and when**, kept on the idea: pushed_to and
--        pushed_at. The worker counts a person's pushes from an add-on today
--        from them, and an idea pushed once is never pushed again.
--
-- Only adds: two columns, with defaults, and an index.
-- =============================================================================

alter table app.addon_ideas
  add column pushed_at timestamptz,
  add column pushed_to uuid[] not null default '{}' check (cardinality(pushed_to) <= 500);

comment on column app.addon_ideas.pushed_at is
  'When the worker pushed this urgent idea to phones (round 6 of the add-on teamwork plan); null when it hasn''t.';
comment on column app.addon_ideas.pushed_to is
  'Who the push went to: the people who could see it, with their add-ons switch and a phone on, under the day''s two.';

-- Today's pushes from one add-on in a business.
create index addon_ideas_pushed_idx on app.addon_ideas (workspace_id, addon_id, pushed_at)
  where pushed_at is not null;
