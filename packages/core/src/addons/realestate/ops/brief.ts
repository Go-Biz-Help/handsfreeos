/**
 * Real Estate Agent's brief (HANDSFREEOS_ADDON_TEAMWORK_IMPLEMENTATION_PLAN.md): what other add-ons read first about
 * it. Open deals by side, then Today's own lists (`realestate.today`): what's at risk, what's overdue and what's due
 * today. As a person, only the deals they see; as the system, every deal.
 */
import { rows, sql } from '@hfos/db/client';
import { defineAddonQuery } from '../../server';
import { AddonBriefInput, AddonBriefOutput, briefLines, countOf, someNames } from '../../together';
import { realestateAddon } from '../manifest';
import { inWorkspace } from './common';
import { coordinateToday } from './coordinate';

export const realestateBrief = defineAddonQuery(realestateAddon, {
  name: 'realestate.brief',
  description:
    'What’s going on in Real Estate Agent now, for other add-ons: open deals, and what’s at risk, overdue and due today.',
  input: AddonBriefInput,
  output: AddonBriefOutput,
  permission: 'realestate.use',
  scope: inWorkspace,
  actors: ['human', 'system'],
  route: false,
  async handler(ctx, input) {
    const [deals] = await rows<{ buying: number; listing: number }>(
      ctx.tx,
      sql`select count(*) filter (where d.side = 'buyer')::int as buying,
                 count(*) filter (where d.side = 'listing')::int as listing
          from addon_realestate.deals d
          join app.custom_records r on r.id = d.record_id
          where d.workspace_id = ${input.workspaceId} and r.archived_at is null and d.outcome is null`,
    );
    const buying = deals?.buying ?? 0;
    const listing = deals?.listing ?? 0;
    if (buying + listing === 0) return briefLines(['No open deals.']);
    const today = await coordinateToday.handler(ctx, { workspaceId: input.workspaceId });
    const first = today.overdue[0];
    const quoted = (name: string) => `“${name}”`;
    return briefLines([
      `Open deals: ${buying} buying and ${listing} listing.`,
      ...today.atRisk.slice(0, 3).map((r) => `${quoted(r.dealName)} is at risk: ${r.words}`),
      today.atRisk.length > 3 &&
        `${countOf(today.atRisk.length - 3, 'more deal is', 'more deals are')} at risk.`,
      first &&
        `${countOf(today.overdue.length, 'duty is', 'duties are')} overdue, the first ${quoted(first.title)} on ${quoted(first.dealName)}.`,
      today.dueToday.length > 0 &&
        `${countOf(today.dueToday.length, 'duty is', 'duties are')} due today, on ${someNames(
          [...new Set(today.dueToday.map((d) => d.dealName))].map(quoted),
          new Set(today.dueToday.map((d) => d.dealId)).size,
        )}.`,
    ]);
  },
});

export const briefQueries = [realestateBrief] as const;
