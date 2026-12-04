/**
 * Design Studio's brief (HANDSFREEOS_ADDON_TEAMWORK_IMPLEMENTATION_PLAN.md): what other add-ons read first about it.
 * How many designs the business has, the ones changed this week (newest first), and the pictures the AI is making or
 * couldn't make.
 */
import { rows, sql } from '@hfos/db/client';
import { defineAddonQuery } from '../../server';
import { AddonBriefInput, AddonBriefOutput, briefLines, countOf, someNames } from '../../together';
import { designAddon } from '../manifest';
import { inWorkspace } from './common';

export const designBrief = defineAddonQuery(designAddon, {
  name: 'design.brief',
  description:
    'What’s going on in Design Studio now, for other add-ons: designs made and edited lately, and pictures the AI is making.',
  input: AddonBriefInput,
  output: AddonBriefOutput,
  permission: 'design.use',
  scope: inWorkspace,
  actors: ['human', 'system'],
  route: false,
  async handler(ctx, input) {
    const ws = input.workspaceId;
    const [counts] = await rows<{ designs: number; edited: number; making: number; failed: number }>(
      ctx.tx,
      sql`select
            (select count(*)::int from addon_design.designs d
               join app.custom_records r on r.id = d.record_id
              where d.workspace_id = ${ws} and not d.template and r.archived_at is null) as designs,
            (select count(*)::int from addon_design.designs d
               join app.custom_records r on r.id = d.record_id
              where d.workspace_id = ${ws} and not d.template and r.archived_at is null
                and d.updated_at > now() - interval '7 days') as edited,
            (select count(*)::int from addon_design.picture_asks p
              where p.workspace_id = ${ws} and p.status = 'waiting') as making,
            (select count(*)::int from addon_design.picture_asks p
              where p.workspace_id = ${ws} and p.status = 'failed'
                and p.asked_at > now() - interval '7 days') as failed`,
    );
    const designs = counts?.designs ?? 0;
    const edited = counts?.edited ?? 0;
    const making = counts?.making ?? 0;
    const failed = counts?.failed ?? 0;
    if (designs + making + failed === 0) return briefLines(['No designs yet.']);
    const latest = edited
      ? await rows<{ name: string }>(
          ctx.tx,
          sql`select r.name from addon_design.designs d
              join app.custom_records r on r.id = d.record_id
              where d.workspace_id = ${ws} and not d.template and r.archived_at is null
                and d.updated_at > now() - interval '7 days'
              order by d.updated_at desc
              limit 2`,
        )
      : [];
    return briefLines([
      `${countOf(designs, 'design', 'designs')} in all.`,
      edited > 0 &&
        `${countOf(edited, 'design', 'designs')} changed this week: ${someNames(
          latest.map((d) => d.name),
          edited,
        )}.`,
      making > 0 && `The AI is making ${countOf(making, 'picture', 'pictures')}.`,
      failed > 0 && `${countOf(failed, 'picture', 'pictures')} the AI couldn’t make this week.`,
    ]);
  },
});

export const briefQueries = [designBrief] as const;
