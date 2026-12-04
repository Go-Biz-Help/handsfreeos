/**
 * AI Sales Coach's brief (HANDSFREEOS_ADDON_TEAMWORK_IMPLEMENTATION_PLAN.md): what other add-ons read first about it.
 * The last 7 days' coached calls, the better answers it learned that wait for a person (the most-won first), and the
 * reply ideas it offered in conversations.
 */
import { rows, sql } from '@hfos/db/client';
import { defineAddonQuery } from '../../server';
import { AddonBriefInput, AddonBriefOutput, briefLines, countOf } from '../../together';
import { salescoachAddon } from '../manifest';
import { inWorkspace } from './playbooks';

export const salescoachBrief = defineAddonQuery(salescoachAddon, {
  name: 'salescoach.brief',
  description:
    'What’s going on in AI Sales Coach this week, for other add-ons: calls coached, better answers waiting, reply ideas offered.',
  input: AddonBriefInput,
  output: AddonBriefOutput,
  permission: 'salescoach.use',
  scope: inWorkspace,
  actors: ['human', 'system'],
  route: false,
  async handler(ctx, input) {
    const ws = input.workspaceId;
    const [counts] = await rows<{
      calls: number;
      done: number;
      lessons: number;
      ideas: number;
    }>(
      ctx.tx,
      sql`select
            (select count(*)::int from addon_salescoach.calls c
              where c.workspace_id = ${ws} and c.started_at > now() - interval '7 days') as calls,
            (select count(*)::int from addon_salescoach.calls c
              where c.workspace_id = ${ws} and c.started_at > now() - interval '7 days'
                and c.state = 'done') as done,
            (select count(*)::int from addon_salescoach.lessons l
              where l.workspace_id = ${ws} and l.state = 'open') as lessons,
            (select count(*)::int from addon_salescoach.suggestions s
              where s.workspace_id = ${ws} and s.created_at > now() - interval '7 days') as ideas`,
    );
    const calls = counts?.calls ?? 0;
    const lessons = counts?.lessons ?? 0;
    const ideas = counts?.ideas ?? 0;
    const [top] = lessons
      ? await rows<{ objection: string }>(
          ctx.tx,
          sql`select l.objection from addon_salescoach.lessons l
              where l.workspace_id = ${ws} and l.state = 'open'
              order by l.wins desc, l.created_at desc
              limit 1`,
        )
      : [];
    if (calls + lessons + ideas === 0)
      return briefLines(['No coached calls or lessons this week.']);
    return briefLines([
      calls > 0 &&
        `${countOf(calls, 'call', 'calls')} coached this week, ${counts?.done ?? 0} finished.`,
      lessons > 0 &&
        `${countOf(lessons, 'better answer waits', 'better answers wait')} for a person to look at${
          top ? `, like one for “${top.objection}”` : ''
        }.`,
      ideas > 0 &&
        `${countOf(ideas, 'reply idea', 'reply ideas')} offered in conversations this week.`,
    ]);
  },
});

export const briefQueries = [salescoachBrief] as const;
