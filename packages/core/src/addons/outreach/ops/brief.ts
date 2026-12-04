/**
 * Social Outreach's brief (HANDSFREEOS_ADDON_TEAMWORK_IMPLEMENTATION_PLAN.md): what other add-ons read first about it.
 * The last 7 days: who wrote back (newest first) and how many new friends, then the messages waiting to go. Each
 * person's rows are their own, so a person reads their own; the system reads everyone's in the business.
 */
import { rows, sql } from '@hfos/db/client';
import { defineAddonQuery } from '../../server';
import { AddonBriefInput, AddonBriefOutput, briefLines, countOf, someNames } from '../../together';
import { outreachAddon } from '../manifest';
import { inWorkspace } from './common';

export const outreachBrief = defineAddonQuery(outreachAddon, {
  name: 'outreach.brief',
  description:
    'What’s going on in Social Outreach this week, for other add-ons: who wrote back, new friends, and messages waiting to go.',
  input: AddonBriefInput,
  output: AddonBriefOutput,
  permission: 'outreach.use',
  scope: inWorkspace,
  actors: ['human', 'system'],
  route: false,
  async handler(ctx, input) {
    const ws = input.workspaceId;
    const [counts] = await rows<{ wrote: number; friends: number; waiting: number }>(
      ctx.tx,
      sql`select
            (select count(distinct x.profile_id)::int from addon_outreach.replies x
              where x.workspace_id = ${ws} and x.created_at > now() - interval '7 days') as wrote,
            (select count(*)::int from addon_outreach.friends f
              where f.workspace_id = ${ws} and f.state = 'friends' and f.since > now() - interval '7 days') as friends,
            (select count(*)::int from addon_outreach.sends s
              where s.workspace_id = ${ws} and s.state = 'waiting') as waiting`,
    );
    const wrote = counts?.wrote ?? 0;
    const friends = counts?.friends ?? 0;
    const waiting = counts?.waiting ?? 0;
    const names = wrote
      ? await rows<{ name: string }>(
          ctx.tx,
          sql`select p.name from (
                select x.profile_id, max(x.created_at) as at from addon_outreach.replies x
                where x.workspace_id = ${ws} and x.created_at > now() - interval '7 days'
                group by x.profile_id
              ) w
              join addon_outreach.profiles p on p.id = w.profile_id
              order by w.at desc
              limit 2`,
        )
      : [];
    if (wrote + friends + waiting === 0)
      return briefLines(['Nothing new in Social Outreach this week.']);
    return briefLines([
      wrote > 0 &&
        `${countOf(wrote, 'person', 'people')} wrote back this week: ${someNames(
          names.map((n) => n.name),
          wrote,
        )}.`,
      friends > 0 && `${countOf(friends, 'new friend', 'new friends')} this week.`,
      waiting > 0 &&
        `${countOf(waiting, 'message waits', 'messages wait')} for a person to approve or send.`,
    ]);
  },
});

export const briefQueries = [outreachBrief] as const;
