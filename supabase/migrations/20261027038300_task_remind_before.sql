-- =============================================================================
-- Remind me before a task's time (the owner, 2026-11-29: "do tasks send
-- reminders and alerts to the users? if not they need to").
--
--        A task with a time pings whoever has it at that time (tasks.due,
--        20261027036600). Now it can ping earlier instead: 15 minutes, an
--        hour or a day before, as the task says. 0 is at the time, as every
--        task did until now, so nothing changes for the tasks already there.
--
--        The worker arms the ping at the due time less this many minutes
--        (apps/worker/src/reminders/task-due.ts). A task due on a day with
--        no time never pings at a time, whatever this says: the 8 AM push
--        lists it.
--
--        Added only: the running code never names it. The phone doesn't
--        keep it (no screen there sets a time on a task yet), so the sync
--        streams don't change.
-- =============================================================================

alter table app.tasks
  add column remind_before_minutes integer not null default 0
    constraint tasks_remind_before_minutes_check
      check (remind_before_minutes between 0 and 10080);

comment on column app.tasks.remind_before_minutes is
  'How many minutes before its time a task with a time pings whoever has it: 0 at the time (the default), 15, 60 or 1440 from the screens, any up to a week from the Assistant. Ignored for a task due on a day with no time.';
