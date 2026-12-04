/**
 * Ideas from add-ons' AIs (HANDSFREEOS_ADDON_TEAMWORK_IMPLEMENTATION_PLAN.md, round 2): Home's card asks for every
 * add-on's new ones, and each add-on's Ideas list for its own, new first, then the last 30 days answered. Row security
 * keeps each to the people who hold its add-on's permission and see everything it was made from.
 */
import { rows, sql } from '@hfos/db/client';
import { ADDON_CATALOG } from '../addons/catalog';
import { findAddon } from '../addons/graph';
import { IDEA_LIMITS, ideasPaused, type AddonIdeaState } from '../addons/ideas';
import { requireHuman } from '../kernel/actor';
import { defineQuery } from '../kernel/define';
import { AddonIdeaListInput, AddonIdeaListOutput, type AddonIdeaRow } from '../schemas/addon-idea';

type Row = {
  id: string;
  addon_id: string;
  title: string;
  words: string;
  urgent: boolean;
  state: AddonIdeaState;
  action_what: string | null;
  steps: AddonIdeaRow['steps'];
  created_at: string;
  answered_at: string | null;
  answered_by: string | null;
  outcome: string | null;
};

export const addonIdeaList = defineQuery({
  name: 'addon_idea.list',
  description:
    'Ideas your add-ons’ AIs left: every add-on’s new ones (Home), or one add-on’s, new first, then the last 30 days answered (its Ideas list). Each says what Yes would do, if anything. Also today’s ideas money, and whether ideas are paused.',
  input: AddonIdeaListInput,
  output: AddonIdeaListOutput,
  // Each idea takes its add-on's permission and sight of its sources: the database decides.
  permission: 'workspace.read',
  scope: (i) => ({ kind: 'workspace' as const, workspaceId: i.workspaceId }),
  async handler(ctx, input) {
    requireHuman(ctx);
    const ws = input.workspaceId;
    const days = IDEA_LIMITS.answeredDaysShown;
    const [ideas, [money], [here]] = await Promise.all([
      rows<Row>(
        ctx.tx,
        sql`select i.id, i.addon_id, i.title, i.words, i.urgent,
                   case when i.state = 'new' and i.expires_at <= now() then 'expired' else i.state end as state,
                   i.action_what, i.steps, i.created_at::text, i.answered_at::text, i.outcome,
                   coalesce(nullif(trim(u.full_name), ''), u.email::text) as answered_by
            from app.addon_ideas i
            left join app.users u on u.id = i.answered_by
            where i.workspace_id = ${ws}::uuid
              ${input.addonId ? sql`and i.addon_id = ${input.addonId}` : sql``}
              and ((i.state = 'new' and i.expires_at > now())
                   ${
                     input.only === 'all'
                       ? sql`or coalesce(i.answered_at, i.expires_at) > now() - make_interval(days => ${days})`
                       : sql``
                   })
            order by (i.state = 'new' and i.expires_at > now()) desc,
                     case when i.state = 'new' then i.urgent else false end desc,
                     coalesce(i.answered_at, i.created_at) desc
            limit ${input.limit}`,
      ),
      rows<{ cap_cents: string; spent_cents: string }>(
        ctx.tx,
        sql`select cap_cents::text, spent_cents::text from private.ai_ideas_spend_today(${ws}::uuid)`,
      ),
      input.addonId
        ? rows<{ state: string; ideas_on: boolean }>(
            ctx.tx,
            sql`select state::text, ideas_on from app.addon_installations
                where workspace_id = ${ws}::uuid and addon_id = ${input.addonId}`,
          )
        : Promise.resolve([]),
    ]);
    const capCents = Number(money?.cap_cents ?? 0);
    const spent = Number(money?.spent_cents ?? 0);
    return {
      ideas: ideas.map((r) => ({
        id: r.id,
        addonId: r.addon_id,
        addonName: findAddon(ADDON_CATALOG, r.addon_id)?.name ?? r.addon_id,
        title: r.title,
        words: r.words,
        urgent: r.urgent,
        state: r.state,
        yesWhat: r.action_what,
        steps: r.steps,
        createdAt: new Date(r.created_at).toISOString(),
        answeredAt: r.answered_at ? new Date(r.answered_at).toISOString() : null,
        answeredBy: r.answered_by,
        outcome: r.outcome,
      })),
      capCents,
      spentTodayCents: Math.round(spent),
      paused: ideasPaused(spent, capCents),
      on: input.addonId ? here?.state === 'enabled' && here.ideas_on : null,
    };
  },
});

export const addonIdeaQueries = [addonIdeaList];
