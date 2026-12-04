/**
 * Contractor Operations' brief (HANDSFREEOS_ADDON_TEAMWORK_IMPLEMENTATION_PLAN.md): what other add-ons read first about
 * it. Open jobs by status, the ones late or due in the next week (the business's own today), and the jobs its budget
 * watch says are over budget or losing money, worst first.
 */
import { rows, sql } from '@hfos/db/client';
import { defineAddonQuery } from '../../server';
import { AddonBriefInput, AddonBriefOutput, briefLines, countOf } from '../../together';
import { contractorAddon } from '../manifest';
import { inWorkspace, timeZoneOf } from './common';

/** Its budget watch's levels, worst first, as a line names them. */
const MONEY_WORDS = {
  loss: 'losing money',
  over: 'over budget',
  under_margin: 'under its margin',
} as const;

export const contractorBrief = defineAddonQuery(contractorAddon, {
  name: 'contractor.brief',
  description:
    'What’s going on in Contractor Operations now, for other add-ons: open jobs, jobs due or late, and jobs over budget.',
  input: AddonBriefInput,
  output: AddonBriefOutput,
  permission: 'contractor.use',
  scope: inWorkspace,
  actors: ['human', 'system'],
  route: false,
  async handler(ctx, input) {
    const ws = input.workspaceId;
    const timeZone = await timeZoneOf(ctx);
    const [jobs] = await rows<{
      open: number;
      started: number;
      on_hold: number;
      late: number;
      due_soon: number;
    }>(
      ctx.tx,
      sql`with today as (select (now() at time zone ${timeZone})::date as d)
          select count(*)::int as open,
                 count(*) filter (where j.status = 'in_progress')::int as started,
                 count(*) filter (where j.status = 'on_hold')::int as on_hold,
                 count(*) filter (where j.due_on < (select d from today))::int as late,
                 count(*) filter (where j.due_on between (select d from today)
                                  and (select d from today) + 7)::int as due_soon
          from addon_contractor.jobs j
          join app.custom_records r on r.id = j.record_id
          where j.workspace_id = ${ws} and r.archived_at is null
            and j.status not in ('done', 'cancelled')`,
    );
    const open = jobs?.open ?? 0;
    if (open === 0) return briefLines(['No open jobs.']);
    const money = await rows<{ name: string; level: keyof typeof MONEY_WORDS; why: string | null }>(
      ctx.tx,
      sql`select r.name, b.level, b.why
          from addon_contractor.budget_watch b
          join addon_contractor.jobs j on j.workspace_id = b.workspace_id and j.record_id = b.record_id
          join app.custom_records r on r.id = b.record_id
          where b.workspace_id = ${ws} and b.level <> 'ok' and r.archived_at is null
            and j.status not in ('done', 'cancelled')
          order by case b.level when 'loss' then 0 when 'over' then 1 else 2 end, b.band desc, r.name
          limit 3`,
    );
    const late = jobs?.late ?? 0;
    const dueSoon = jobs?.due_soon ?? 0;
    return briefLines([
      `${countOf(open, 'open job', 'open jobs')}: ${jobs?.started ?? 0} in progress, ${jobs?.on_hold ?? 0} on hold.`,
      late > 0 && `${countOf(late, 'job is', 'jobs are')} past due.`,
      dueSoon > 0 && `${countOf(dueSoon, 'job is', 'jobs are')} due in the next 7 days.`,
      ...money.map((m) => `“${m.name}” is ${MONEY_WORDS[m.level]}${m.why ? `: ${m.why}` : '.'}`),
    ]);
  },
});

export const briefQueries = [contractorBrief] as const;
