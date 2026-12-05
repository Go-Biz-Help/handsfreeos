import { rows, sql } from '@hfos/db/client';
import { workspaceTimezone } from '../crm/records';
import { taskDueBucket } from '../crm/task-words';
import { defineQuery } from '../kernel/define';
import { decodeTimeCursor, page } from '../kernel/pagination';
import { TaskListInput, TaskListOutput } from '../schemas/task';

type Row = {
  id: string;
  title: string;
  notes: string | null;
  due_at: Date | null;
  all_day: boolean;
  remind_before_minutes: number;
  assignee_id: string | null;
  assignee_name: string | null;
  person_id: string | null;
  person_name: string | null;
  person_archived: Date | null;
  company_id: string | null;
  company_name: string | null;
  company_archived: Date | null;
  lead_id: string | null;
  lead_title: string | null;
  custom_record_id: string | null;
  custom_record_name: string | null;
  custom_record_archived: Date | null;
  custom_record_type_id: string | null;
  custom_record_kind: string | null;
  custom_record_icon: string | null;
  done_at: Date | null;
  done_by: string | null;
  done_by_name: string | null;
  created_by: string | null;
  created_by_name: string | null;
  created_at: Date;
  updated_at: Date;
  sort_key: string;
};

export const taskList = defineQuery({
  name: 'task.list',
  description:
    'Tasks for you or everyone, open or done, with due buckets in the workspace’s time zone.',
  input: TaskListInput,
  output: TaskListOutput,
  permission: 'records.read',
  // The add-on’s AI reads it too, as the system (the add-on teamwork plan, round 6).
  actors: ['human', 'system'],
  scope: (i) => ({ kind: 'workspace', workspaceId: i.workspaceId }),
  async handler(ctx, input) {
    const tz = await workspaceTimezone(ctx.tx, input.workspaceId);
    // The system has no tasks of its own: an add-on's AI asking for "mine" gets everyone's.
    const me = ctx.actor.type === 'human' ? ctx.actor.userId : null;
    const cursor = decodeTimeCursor(input.cursor);
    const now = new Date();
    const doneOrder = input.status === 'done';
    const list = await rows<Row>(
      ctx.tx,
      sql`select x.*, to_char(x.sort_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as sort_key from (
          select t.id, t.title, t.notes, t.due_at, t.all_day, t.remind_before_minutes,
            t.assignee_user_id as assignee_id, coalesce(nullif(a.full_name, ''), a.email::text) as assignee_name,
            t.person_id, btrim(p.first_name || ' ' || p.last_name) as person_name, p.archived_at as person_archived,
            t.company_id, c.name as company_name, c.archived_at as company_archived,
            t.lead_id, l.title as lead_title,
            t.custom_record_id, cr.name as custom_record_name, cr.archived_at as custom_record_archived,
            cr.type_id as custom_record_type_id, crt.singular as custom_record_kind, crt.icon as custom_record_icon,
            t.done_at, t.done_by, coalesce(nullif(d.full_name, ''), d.email::text) as done_by_name,
            t.created_by, coalesce(nullif(cb.full_name, ''), cb.email::text) as created_by_name,
            t.created_at, t.updated_at,
            -- An undated task sorts last on a real date, not 'infinity': to_char() makes that null, and a null key
            -- neither pages nor makes a cursor.
            ${doneOrder ? sql`coalesce(t.done_at, t.created_at)` : sql`coalesce(t.due_at, timestamptz '9999-12-31 00:00:00+00')`} as sort_at
          from app.tasks t
          left join app.users a on a.id = t.assignee_user_id
          left join app.users d on d.id = t.done_by
          left join app.users cb on cb.id = t.created_by
          left join app.people p on p.id = t.person_id
          left join app.companies c on c.id = t.company_id
          left join app.leads l on l.id = t.lead_id
          left join app.custom_records cr on cr.id = t.custom_record_id
          left join app.custom_record_types crt on crt.id = cr.type_id
          where t.workspace_id = ${input.workspaceId}
            ${input.scope === 'mine' && me ? sql`and (t.assignee_user_id = ${me} or (t.assignee_user_id is null and t.created_by = ${me}))` : sql``}
            ${input.status === 'open' ? sql`and t.done_at is null` : input.status === 'done' ? sql`and t.done_at is not null` : sql``}
            ${input.assigneeUserId ? sql`and t.assignee_user_id = ${input.assigneeUserId}` : sql``}
            ${input.personId ? sql`and t.person_id = ${input.personId}` : sql``}
            ${input.companyId ? sql`and t.company_id = ${input.companyId}` : sql``}
            ${input.leadId ? sql`and t.lead_id = ${input.leadId}` : sql``}
            ${input.customRecordId ? sql`and t.custom_record_id = ${input.customRecordId}` : sql``}
            ${input.taskId ? sql`and t.id = ${input.taskId}` : sql``}
        ) x
        ${cursor ? (doneOrder ? sql`where (x.sort_at, x.id) < (${cursor.sort}::timestamptz, ${cursor.id}::uuid)` : sql`where (x.sort_at, x.id) > (${cursor.sort}::timestamptz, ${cursor.id}::uuid)`) : sql``}
        order by ${doneOrder ? sql`x.sort_at desc, x.id desc` : sql`x.sort_at, x.id`}
        limit ${input.limit + 1}`,
    );
    const result = page(list, input.limit, (r) => ({ sort: r.sort_key, id: r.id }));
    const iso = (d: Date | null) => (d ? new Date(d).toISOString() : null);
    return {
      timezone: tz,
      nextCursor: result.nextCursor,
      items: result.items.map((r) => ({
        id: r.id,
        title: r.title,
        notes: r.notes,
        dueAt: iso(r.due_at),
        allDay: r.all_day,
        remindBeforeMinutes: Number(r.remind_before_minutes ?? 0),
        // The rule is core's, so a phone working it out from its own copy lands on the same group.
        dueBucket: taskDueBucket(
          { dueAt: r.due_at, allDay: r.all_day, doneAt: r.done_at },
          tz,
          now,
        ),
        assignee: r.assignee_id
          ? { id: r.assignee_id, fullName: r.assignee_name ?? 'Former member' }
          : null,
        person: r.person_id
          ? { id: r.person_id, fullName: r.person_name ?? '', archived: !!r.person_archived }
          : null,
        company: r.company_id
          ? { id: r.company_id, name: r.company_name ?? '', archived: !!r.company_archived }
          : null,
        lead: r.lead_id ? { id: r.lead_id, title: r.lead_title ?? '' } : null,
        customRecord:
          r.custom_record_id && r.custom_record_type_id
            ? {
                id: r.custom_record_id,
                name: r.custom_record_name ?? '',
                archived: !!r.custom_record_archived,
                typeId: r.custom_record_type_id,
                kind: r.custom_record_kind ?? '',
                icon: r.custom_record_icon ?? 'box',
              }
            : null,
        doneAt: iso(r.done_at),
        doneBy: r.done_by ? { id: r.done_by, fullName: r.done_by_name ?? 'Former member' } : null,
        createdBy: r.created_by
          ? { id: r.created_by, fullName: r.created_by_name ?? 'Former member' }
          : null,
        createdAt: new Date(r.created_at).toISOString(),
        updatedAt: new Date(r.updated_at).toISOString(),
      })),
    };
  },
});
