/**
 * The morning's tasks (the owner, 29 Nov 2026: "do tasks send reminders and alerts to the users? if not they need
 * to"). At 8 AM where the business is, everyone with tasks due today or overdue gets one push saying how many, with
 * the first few by name. A task due on a day with no time pings nowhere else, so this is how it reaches them; one
 * with a time later today still pings at that time too (task-due.ts).
 *
 * A task is whoever has it, else whoever made it, as tasks.due counts it, and only while they still work here. One
 * job per business, re-armed for the next 8 AM each time, like the morning summary, and once a day: a marker event
 * (`workspace.tasks_today_sent`) carries the day and who heard. A morning the worker missed by more than a few hours
 * is skipped: by the afternoon the task list has it, and a "due today" at night is only noise.
 *
 * The 7 AM morning summary lists the same tasks by email (attention/digest.ts, `tasksForMorning`).
 */
import { randomUUID } from 'node:crypto';
import {
  addDays,
  localDateOf,
  localInstant,
  taskDueBucket,
  uuidArray,
  type DueBucket,
} from '@hfos/core/server';
import { asWorker, rows, sql, type Tx } from '@hfos/db/client';
import type { BusinessPlanner } from '../attention/jobs';
import type { JobHandler } from '../jobs';
import { queuePush } from '../push/queue';
import { tenantOf } from '../services';
import { recordSystemEvent } from '../system-event';

export const TASKS_TODAY_JOB = 'tasks.today';
/** The marker of a morning told, with its day. */
export const TASKS_TODAY_SENT = 'workspace.tasks_today_sent';
export const tasksTodayKey = (workspaceId: string): string => `tasks-today:${workspaceId}`;
/** When the push goes, where the business is: an hour after the 7 AM morning summary. */
export const TASKS_TODAY_AT = '08:00';
/** A morning missed by more than this (the worker was down) is skipped. */
export const TASKS_TODAY_LATE_MS = 4 * 60 * 60_000;
/** Names in the push before "and 2 more". */
const NAMED = 3;
const PLAN_CHUNK = 2000;

/** The next 8 AM where the business is, after `now`. */
export function nextTasksTodayAt(now: number, timeZone: string): number {
  const today = localDateOf(now, timeZone);
  const at = localInstant(today, TASKS_TODAY_AT, timeZone);
  return at > now ? at : localInstant(addDays(today, 1), TASKS_TODAY_AT, timeZone);
}

/** Every business has its morning tasks push waiting, at its own next 8 AM; one already waiting stays as it is. */
export const ensureTasksToday: BusinessPlanner = async (tx, businesses, now) => {
  for (let i = 0; i < businesses.length; i += PLAN_CHUNK) {
    const chunk = businesses.slice(i, i + PLAN_CHUNK);
    const keys = chunk.map((b) => sql`${tasksTodayKey(b.workspaceId)}`);
    const times = chunk.map(
      (b) => sql`${new Date(nextTasksTodayAt(now, b.timeZone)).toISOString()}`,
    );
    await tx.execute(
      sql`insert into app.scheduled_jobs (organization_id, workspace_id, kind, dedupe_key, run_at, payload)
          select b.org, b.ws, ${TASKS_TODAY_JOB}, b.key, b.at::timestamptz, '{}'::jsonb
          from unnest(${uuidArray(chunk.map((b) => b.workspaceId))},
            ${uuidArray(chunk.map((b) => b.organizationId))},
            array[${sql.join(keys, sql`, `)}]::text[],
            array[${sql.join(times, sql`, `)}]::text[]) as b(ws, org, key, at)
          on conflict (kind, dedupe_key) where status = 'pending' and dedupe_key is not null do nothing`,
    );
  }
};

/** One open task due today or before, with whose it is. */
export interface MorningTask {
  readonly id: string;
  readonly title: string;
  readonly dueAt: Date;
  readonly allDay: boolean;
  /** Whoever has it, else whoever made it. */
  readonly userId: string;
  readonly bucket: Extract<DueBucket, 'overdue' | 'today'>;
  /** The customer it's about, if any: "Dale Burroughs". */
  readonly customer: string | null;
}

/**
 * Every open task in the business due today or overdue, as the task list groups them on the business's clock, for
 * the people who still work there. Today's first, soonest first; then the overdue ones, the latest first.
 */
export async function tasksForMorning(
  tx: Tx,
  scope: { readonly workspaceId: string; readonly organizationId: string },
  now: number,
  timeZone: string,
): Promise<MorningTask[]> {
  const tomorrow = localInstant(addDays(localDateOf(now, timeZone), 1), '00:00', timeZone);
  const list = await rows<{
    id: string;
    title: string;
    due_at: Date;
    all_day: boolean;
    user_id: string;
    customer: string | null;
  }>(
    tx,
    sql`select t.id, t.title, t.due_at, t.all_day, coalesce(t.assignee_user_id, t.created_by) as user_id,
          nullif(btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), '') as customer
        from app.tasks t left join app.people p on p.id = t.person_id
        where t.workspace_id = ${scope.workspaceId} and t.done_at is null and t.bin_item_id is null
          and t.due_at is not null and t.due_at < ${new Date(tomorrow).toISOString()}::timestamptz
          and coalesce(t.assignee_user_id, t.created_by) is not null
          -- Only while they still work here: a member, or an owner or admin of its organization (as membersOf).
          and (exists (select 1 from app.workspace_memberships wm
                       where wm.workspace_id = t.workspace_id
                         and wm.user_id = coalesce(t.assignee_user_id, t.created_by))
            or exists (select 1 from app.organization_memberships om
                       where om.organization_id = ${scope.organizationId}
                         and om.user_id = coalesce(t.assignee_user_id, t.created_by)
                         and om.role::text in ('owner', 'admin')))
        order by t.due_at, t.id`,
  );
  const at = new Date(now);
  const out: MorningTask[] = [];
  for (const r of list) {
    const bucket = taskDueBucket(
      { dueAt: r.due_at, allDay: r.all_day, doneAt: null },
      timeZone,
      at,
    );
    if (bucket !== 'overdue' && bucket !== 'today') continue;
    out.push({
      id: r.id,
      title: r.title,
      dueAt: new Date(r.due_at),
      allDay: r.all_day,
      userId: r.user_id,
      bucket,
      customer: r.customer,
    });
  }
  const today = out.filter((t) => t.bucket === 'today');
  const overdue = out.filter((t) => t.bucket === 'overdue').reverse();
  return [...today, ...overdue];
}

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "3 tasks due today · 1 overdue", "1 task due today", "2 overdue tasks". */
export function tasksTodayTitle(today: number, overdue: number): string {
  if (today === 0) return count(overdue, 'overdue task');
  const due = `${count(today, 'task')} due today`;
  return overdue > 0 ? `${due} · ${overdue} overdue` : due;
}

/** "Call Bob back · Send Dana the quote · Order filters · and 2 more". */
export function tasksTodayBody(tasks: readonly Pick<MorningTask, 'title'>[]): string {
  const named = tasks.slice(0, NAMED).map((t) => t.title.trim());
  const more = tasks.length - named.length;
  return more > 0 ? [...named, `and ${more} more`].join(' · ') : named.join(' · ');
}

/** `tasks.today`: one business's morning push about tasks, to each person who has some, then the next 8 AM. */
export const tasksTodayJob: JobHandler = async (ctx) => {
  const scope = tenantOf(ctx.scope);
  const now = ctx.now;
  const timeZone = await asWorker(ctx.db, scope, async (tx) => {
    const [w] = await rows<{ timezone: string }>(
      tx,
      sql`select timezone from app.workspaces where id = ${scope.workspaceId}`,
    );
    if (!w) return null;
    const tz = w.timezone || 'UTC';
    const day = localDateOf(now, tz);
    if (now - localInstant(day, TASKS_TODAY_AT, tz) > TASKS_TODAY_LATE_MS) return tz;
    const told = await rows(
      tx,
      sql`select 1 from app.events
          where workspace_id = ${scope.workspaceId} and created_at > now() - interval '48 hours'
            and event_type = ${TASKS_TODAY_SENT} and payload ->> 'day' = ${day}
          limit 1`,
    );
    if (told.length > 0) return tz;
    const tasks = await tasksForMorning(tx, scope, now, tz);
    if (tasks.length === 0) return tz;
    const byPerson = new Map<string, MorningTask[]>();
    for (const t of tasks) byPerson.set(t.userId, [...(byPerson.get(t.userId) ?? []), t]);
    for (const [userId, theirs] of byPerson) {
      const today = theirs.filter((t) => t.bucket === 'today').length;
      await queuePush(tx, scope, {
        key: `tasks-today:${scope.workspaceId}:${userId}:${day}`,
        category: 'tasks_today',
        userIds: [userId],
        title: tasksTodayTitle(today, theirs.length - today),
        about: 'Tasks',
        body: tasksTodayBody(theirs),
        path: `/app/w/${scope.workspaceId}/tasks`,
        refs: {},
        // Yesterday's, if it's still showing, gives way to today's.
        collapseId: `tasks-today-${scope.workspaceId}`,
      });
    }
    await recordSystemEvent(tx, {
      type: TASKS_TODAY_SENT,
      action: 'tasks.today',
      organizationId: scope.organizationId,
      workspaceId: scope.workspaceId,
      entityType: 'workspace',
      entityId: scope.workspaceId,
      payload: { day, userIds: [...byPerson.keys()], _broadcast: false },
      correlationId: randomUUID(),
      causationId: ctx.job.id,
    });
    return tz;
  });
  // The business is gone (its jobs go with it).
  if (!timeZone) return;
  return { rescheduleAt: new Date(nextTasksTodayAt(now, timeZone)) };
};
