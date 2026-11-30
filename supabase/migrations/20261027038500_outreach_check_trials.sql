-- =============================================================================
-- Social Outreach: a cheaper model tried beside the usual one on people checks (30 Nov 2026).
--
-- The owner's pick (30 Nov 2026), after the check reader's catch-up used the whole $20 daily AI limit: run Claude
-- Haiku next to the current model on 100 people, and switch only if its answers match.
--
--        `check_trials` keeps, for a check both models read, each model's answer and what it cost: the trial
--        model's (`model`, `answer`, `usage`, or `failure` when it couldn't answer) and the usual one's (`main_model`,
--        `main_answer`, `main_usage`). Only the usual answer is acted on; these rows are for comparing. The worker
--        writes them (apps/worker/src/addons/outreach/checks.ts, `CHECK_TRIAL`); nobody else does.
--
-- Only adds: nothing is dropped or changed.
-- =============================================================================

create table addon_outreach.check_trials (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references app.workspaces (id) on delete cascade,
  check_id uuid not null,
  model text not null check (char_length(model) between 1 and 100),
  answer jsonb,
  usage jsonb,
  failure text check (failure is null or char_length(failure) between 1 and 1000),
  main_model text not null check (char_length(main_model) between 1 and 100),
  main_answer jsonb not null,
  main_usage jsonb not null,
  created_at timestamptz not null default now(),
  unique (workspace_id, id),
  unique (workspace_id, check_id, model),
  foreign key (workspace_id, check_id) references addon_outreach.checks (workspace_id, id) on delete cascade,
  -- An answer, or why there wasn't one.
  check ((answer is null) = (failure is not null))
);

select private.addon_table_policies(
  'addon_outreach.check_trials', 'outreach.use', 'outreach.use', null);

-- Only the worker writes a trial down: a person can read one, never add or change it.
create policy check_trials_worker_writes on addon_outreach.check_trials as restrictive for insert to authenticated
  with check (false);
create policy check_trials_worker_changes on addon_outreach.check_trials as restrictive for update to authenticated
  using (false);
