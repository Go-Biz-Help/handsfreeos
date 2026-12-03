/**
 * Tasks due (the owner, 25 Nov 2026, reminders first): a task with a time pings whoever has it at that time, with Done
 * and In 1 hour. "Remind me at 3 PM to call Bob" is such a task, which the Assistant makes (create_task).
 *
 * Or earlier, when the task says so (the owner, 29 Nov 2026; `remind_before_minutes`, 20261027038300): 15 minutes,
 * an hour or a day before, "Due today at 3:00 PM" with Done and Open (`task_soon`). One ping either way. An early one
 * whose moment had already gone when the task was set or changed (made 10 minutes ahead with "1 hour before", or
 * moved on by In 1 hour when it reminds an hour or more before) pings at the time instead.
 *
 * Armed whenever a task is made, changed or reopened with a time still ahead; the job reads the task again when it
 * runs, so one ticked off, moved, taken off its time or put in the Deleted bin since says nothing, and one moved later
 * waits for its new time. A task due on a day, with no time, never pings at a time: the 8 AM push lists it
 * (tasks-today.ts), as do the morning email and Home.
 */
import { scheduleJob, whenFrom } from '@hfos/core/server';
import { asWorker, rows, sql } from '@hfos/db/client';
import type { EventHandler } from '../handlers/types';
import type { JobHandler } from '../jobs';
import { PUSH_JOBS, pushJobKey, queuePush } from '../push/queue';
import { tenantOf } from '../services';

export const TASK_DUE_JOB = 'tasks.due';
export const taskDueKey = (taskId: string): string => `task-due:${taskId}`;
/** A task's ping this late (the worker was down for it) is left out: the task list has it, and it's old news. */
export const TASK_DUE_LATE_MS = 2 * 60 * 60_000;
/** Early by less than this, it goes now rather than waiting again. */
const EARLY_MS = 30_000;
/**
 * An early ping whose moment went by more than this before the job ran (the task was set or changed after it, or the
 * worker was down) waits for the time itself instead.
 */
const SOON_LATE_MS = 5 * 60_000;

const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);

interface DueTask extends Record<string, unknown> {
  title: string;
  due_at: Date | null;
  all_day: boolean;
  remind_before_minutes: number;
  tz: string;
  done_at: Date | null;
  bin_item_id: string | null;
  assignee_user_id: string | null;
  created_by: string | null;
  person_id: string | null;
  lead_id: string | null;
  customer: string | null;
}

/** A task made, changed or reopened: its ping at its time, when it has one still ahead. */
export const onArmTaskDue: EventHandler = async (ctx) => {
  const taskId = ctx.event.entityId;
  if (!taskId) return;
  const scope = tenantOf(ctx.scope);
  const [t] = await rows<{
    due_at: Date | null;
    all_day: boolean;
    done_at: Date | null;
    remind_before_minutes: number;
  }>(
    ctx.tx,
    sql`select due_at, all_day, done_at, remind_before_minutes from app.tasks
        where id = ${taskId} and workspace_id = ${scope.workspaceId} and bin_item_id is null`,
  );
  if (!t?.due_at || t.all_day || t.done_at) return;
  const due = new Date(t.due_at).getTime();
  const setAt = ctx.event.createdAt.getTime();
  // Already past when it was set: nobody needs a ping for a time that's gone.
  if (due < setAt - 60_000) return;
  // Its early moment, unless that had already gone when the task was set: then the time itself.
  const early = due - Number(t.remind_before_minutes ?? 0) * 60_000;
  await scheduleJob(
    ctx.tx,
    {
      kind: TASK_DUE_JOB,
      dedupeKey: taskDueKey(taskId),
      runAt: new Date(early > setAt + 60_000 ? early : due),
      payload: { taskId },
      workspaceId: scope.workspaceId,
      organizationId: scope.organizationId,
    },
    { pullEarlier: true },
  );
};

export const taskDueJob: JobHandler = async (ctx) => {
  const taskId = str((ctx.job.payload ?? {})['taskId']);
  if (!taskId) return;
  const scope = tenantOf(ctx.scope);
  return asWorker(ctx.db, scope, async (tx) => {
    const [t] = await rows<DueTask>(
      tx,
      sql`select t.title, t.due_at, t.all_day, t.remind_before_minutes, t.done_at, t.bin_item_id,
            t.assignee_user_id, t.created_by, t.person_id, t.lead_id, w.timezone as tz,
            nullif(btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), '') as customer
          from app.tasks t
          join app.workspaces w on w.id = t.workspace_id
          left join app.people p on p.id = t.person_id
          where t.id = ${taskId} and t.workspace_id = ${scope.workspaceId}`,
    );
    if (!t?.due_at || t.all_day || t.done_at || t.bin_item_id) return;
    const due = new Date(t.due_at).getTime();
    const before = Number(t.remind_before_minutes ?? 0) * 60_000;
    const early = due - before;
    // Not yet (moved later since it was armed, or reminding earlier than it did): wait for its moment.
    if (ctx.now < early - EARLY_MS) return { rescheduleAt: new Date(early) };
    // At its time: the ping at its time, whatever it said before.
    const atTime = ctx.now >= due - EARLY_MS;
    if (atTime && ctx.now - due > TASK_DUE_LATE_MS) return;
    // Before its time, its early moment long gone: the time itself instead.
    if (!atTime && ctx.now - early > SOON_LATE_MS) return { rescheduleAt: new Date(due) };
    // At its time after an early ping for this same time went (the task was edited since): one ping is enough.
    if (atTime && before > 0) {
      const [pinged] = await rows(
        tx,
        sql`select 1 from app.scheduled_jobs
            where kind = ${PUSH_JOBS.send} and workspace_id = ${scope.workspaceId}
              and dedupe_key like ${`${pushJobKey(`${taskDueKey(taskId)}:${due}`)}:%`}
            limit 1`,
      );
      if (pinged) return;
    }
    // Whoever has it, else whoever made it; either only while they still work here.
    const [who] = await rows<{ id: string }>(
      tx,
      sql`select u.id from (values (${t.assignee_user_id ?? t.created_by}::uuid)) as u(id)
          where u.id is not null and (
            exists (select 1 from app.workspace_memberships wm
                    where wm.workspace_id = ${scope.workspaceId} and wm.user_id = u.id)
            or exists (select 1 from app.organization_memberships om
                       join app.workspaces w on w.organization_id = om.organization_id
                       where w.id = ${scope.workspaceId} and om.user_id = u.id))`,
    );
    if (!who) return;
    await queuePush(tx, scope, {
      // One ping for each time it's due: a task moved to a new time pings again then.
      key: `${taskDueKey(taskId)}:${due}${atTime ? '' : `:${before}`}`,
      category: atTime ? 'task_due' : 'task_soon',
      userIds: [who.id],
      title: atTime ? 'Reminder' : `Due ${whenFrom(due, ctx.now, t.tz || 'UTC')}`,
      about: 'Task',
      body: t.customer ? `${t.title} · ${t.customer}` : t.title,
      // The task itself, opened on Tasks (`?task=`), not the list.
      path: `/app/w/${scope.workspaceId}/tasks?task=${taskId}`,
      refs: {
        taskId,
        ...(t.person_id ? { personId: t.person_id } : {}),
        ...(t.lead_id ? { leadId: t.lead_id } : {}),
      },
      collapseId: `task-${taskId}`,
    });
  });
};
