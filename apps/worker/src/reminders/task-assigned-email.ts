/**
 * Someone gave you a task (the owner, 29 Nov 2026): an email to the new assignee, beside the `assigned` push, with
 * what it is, when it's due and who it's about. Only when a person gave it to someone else: a task you take yourself
 * needs no email, and the ones the AI makes from calls and messages (automations/conversation-tasks.ts) push only,
 * since there can be many. A task already done, in the Deleted bin, or for someone who no longer works here, says
 * nothing. Settings → Account's "Assigned to you" turns it off (users.settings.notifications.taskAssignedEmail, on
 * unless turned off).
 *
 * A marker event (task.assignee_emailed, caused by the event it answers) keeps a retry from sending twice; it commits
 * on its own, as the booking email's does, so a later handler failing can't take it back.
 */
import { randomUUID } from 'node:crypto';
import { dayLabel, whenLabel } from '@hfos/core/server';
import { asWorker, rows, sql } from '@hfos/db/client';
import { taskAssignedEmail } from '../emails/templates';
import type { EventHandler } from '../handlers/types';
import { errorMessage } from '../outbox';
import { payloadOf, personActor, stillHere, userName } from '../push/moment';
import { tenantOf } from '../services';
import { recordSystemEvent } from '../system-event';

export const TASK_ASSIGNEE_EMAILED = 'task.assignee_emailed';

const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);

export const onTaskAssignedEmail: EventHandler = async (ctx) => {
  const taskId = ctx.event.entityId;
  if (!taskId) return;
  const p = payloadOf(ctx);
  if (
    ctx.event.eventType === 'task.updated' &&
    !(Array.isArray(p['fields']) && p['fields'].includes('assigneeUserId'))
  )
    return;
  const by = personActor(ctx);
  if (!by) return;
  const scope = tenantOf(ctx.scope);
  const [done] = await rows(
    ctx.tx,
    sql`select 1 from app.events
        where causation_id = ${ctx.event.id} and event_type = ${TASK_ASSIGNEE_EMAILED}
        limit 1`,
  );
  if (done) return;
  const [t] = await rows<{
    title: string;
    notes: string | null;
    due_at: Date | null;
    all_day: boolean;
    assignee_user_id: string | null;
    done_at: Date | null;
    bin_item_id: string | null;
    person: string | null;
    company: string | null;
    lead: string | null;
    business: string;
    tz: string;
  }>(
    ctx.tx,
    sql`select t.title, t.notes, t.due_at, t.all_day, t.assignee_user_id, t.done_at, t.bin_item_id,
          nullif(btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), '') as person,
          c.name as company, l.title as lead, w.name as business, w.timezone as tz
        from app.tasks t
        join app.workspaces w on w.id = t.workspace_id
        left join app.people p on p.id = t.person_id
        left join app.companies c on c.id = t.company_id
        left join app.leads l on l.id = t.lead_id
        where t.id = ${taskId} and t.workspace_id = ${scope.workspaceId}`,
  );
  // Given to someone else, still to do, and to whom the event says (a later change may have moved it on again).
  const assignee = t?.assignee_user_id ?? null;
  if (!t || !assignee || assignee === by || t.done_at || t.bin_item_id) return;
  if (str(p['assigneeUserId']) && str(p['assigneeUserId']) !== assignee) return;
  if ((await stillHere(ctx.tx, scope.workspaceId, [assignee])).length === 0) return;
  const [u] = await rows<{ email: string; wants: boolean }>(
    ctx.tx,
    sql`select email::text as email,
          coalesce((settings -> 'notifications' ->> 'taskAssignedEmail')::boolean, true) as wants
        from app.users where id = ${assignee} and deleted_at is null`,
  );
  if (!u?.wants || !u.email) return;
  const tz = t.tz || 'UTC';
  const due = t.due_at ? new Date(t.due_at).getTime() : null;
  const mail = taskAssignedEmail({
    by: await userName(ctx.tx, by),
    business: t.business,
    title: t.title,
    due: due === null ? null : t.all_day ? dayLabel(due, tz) : whenLabel(due, tz),
    about: [t.person ?? t.company, t.lead].filter(Boolean).join(' · ') || null,
    notes: t.notes,
    // The task itself (`?task=`), as its push opens it.
    link: `${ctx.webUrl}/app/w/${scope.workspaceId}/tasks?task=${taskId}`,
  });
  try {
    await ctx.mailer.send({ to: u.email, ...mail });
  } catch (e) {
    // The push went; an email that can't go isn't worth holding the task's other work for.
    ctx.log.warn(
      { err: errorMessage(e), taskId },
      'could not email someone the task they were given',
    );
    return;
  }
  await asWorker(ctx.db, scope, (tx) =>
    recordSystemEvent(tx, {
      type: TASK_ASSIGNEE_EMAILED,
      action: 'task.assignee_email',
      organizationId: scope.organizationId,
      workspaceId: scope.workspaceId,
      entityType: 'task',
      entityId: taskId,
      payload: { userId: assignee, _broadcast: false },
      after: { title: t.title },
      correlationId: ctx.event.correlationId ?? randomUUID(),
      causationId: ctx.event.id,
    }),
  );
};
