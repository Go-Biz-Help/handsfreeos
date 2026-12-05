/**
 * Add-on ideas (HANDSFREEOS_ADDON_TEAMWORK_IMPLEMENTATION_PLAN.md, round 2; 20261027040700): an add-on's AI keeps one
 * (`addon_idea.keep`, the worker acting for the add-on), and people answer it from Home or the add-on's Ideas list.
 *
 * - **Yes** (`addon_idea.yes`) runs what the idea suggests as the person who pressed it, with their permission checked
 *   then, like a Confirm card, and marks it done. If what it runs refuses, nothing changes and they see why. An idea
 *   with nothing to run is answered with Got it, which is the same command.
 * - **Not now** (`addon_idea.not_now`) sets it aside; its AI won't suggest the same again for a month.
 * - **The switch** (`addon.set_ideas`): each add-on's ideas, on or off here, in its settings.
 *
 * Who sees an idea, and so who may answer it, is the database's to decide: people who hold its add-on's permission and
 * can see everything it was made from.
 */
import { rows, sql } from '@hfos/db/client';
import { addonIdeas } from '@hfos/db/schema';
import { ADDON_CATALOG } from '../addons/catalog';
import { uuidArray } from '../calendar/load';
import { findAddon, type Catalog } from '../addons/graph';
import { ADDON_IDEA_RULES, ADDON_IDEA_WORDS, IDEA_LIMITS } from '../addons/ideas';
import type { AddonManifest } from '../addons/manifest';
import { addonRef } from '../addons/server';
import { briefQueryName, sharedOperation } from '../addons/together';
import { HfosError } from '../errors';
import { requireHuman } from '../kernel/actor';
import { defineCommand } from '../kernel/define';
import { executeCommandWithin } from '../kernel/execute';
import { boundRegistry, type Registry } from '../kernel/registry';
import type { CommandContext, CommandDef } from '../kernel/types';
import {
  AddonIdeaAnswerInput,
  AddonIdeaAnswerOutput,
  AddonIdeaKeepInput,
  AddonIdeaKeepOutput,
  AddonSetIdeasInput,
  AddonSetIdeasOutput,
} from '../schemas/addon-idea';

const inWorkspace = (i: { workspaceId: string }) => ({
  kind: 'workspace' as const,
  workspaceId: i.workspaceId,
});

function registryOrThrow(): Registry {
  const registry = boundRegistry();
  if (!registry) throw new Error('Ideas run commands only once @hfos/core/server has loaded.');
  return registry;
}

function actionGone(m: Pick<AddonManifest, 'name'> | undefined, what: string): HfosError {
  return HfosError.rule(
    ADDON_IDEA_RULES.actionGone,
    409,
    m
      ? `${m.name} can’t ${what.charAt(0).toLowerCase()}${what.slice(1)} any more, so that idea can’t be done. Set it aside with Not now.`
      : 'The add-on behind that idea isn’t offered any more, so it can’t be done. Set it aside with Not now.',
  );
}

/**
 * The command an idea of `m`'s may put on its Yes button: one of `m`'s own, or one another add-on takes asks for (its
 * `takesAsks`), that a person runs, risk 3 at most, and, once the add-on has an AI, one its `brain.suggests` names.
 * Refused with `addon_idea_action_gone` otherwise.
 */
export function ideaActionCommand(
  registry: Pick<Registry, 'query' | 'command'>,
  catalog: Catalog,
  m: AddonManifest,
  name: string,
  what: string,
): CommandDef {
  const cmd = registry.command(name);
  if (!cmd?.addon) throw actionGone(m, what);
  if (m.brain && !m.brain.suggests.includes(name)) throw actionGone(m, what);
  if (cmd.addon.id !== m.id) {
    try {
      sharedOperation(registry, catalog, m, 'command', name);
    } catch {
      throw actionGone(m, what);
    }
  }
  if (cmd.risk > 3 || !(cmd.actors ?? ['human']).includes('human')) throw actionGone(m, what);
  return cmd;
}

/** The add-on whose work this is, for the worker's commands: only an add-on's AI keeps an idea. */
function ideaAddon(ctx: CommandContext): AddonManifest {
  const m = ctx.addon ? findAddon(ADDON_CATALOG, ctx.addon.id) : undefined;
  if (!m) throw HfosError.forbidden('Only an add-on’s AI leaves ideas.');
  return m;
}

export const addonIdeaKeep = defineCommand({
  name: 'addon_idea.keep',
  description:
    'Keep an idea an add-on’s AI had, for the people who can see everything it was made from: a card on Home and a row in the add-on’s Ideas list. One like it answered in the last month isn’t kept again.',
  risk: 1,
  input: AddonIdeaKeepInput,
  output: AddonIdeaKeepOutput,
  permission: null,
  actors: ['system'],
  scope: inWorkspace,
  emits: ['addon_idea.kept'],
  async handler(ctx, input) {
    const m = ideaAddon(ctx);
    const ws = ctx.scope.workspaceId!;
    const registry = registryOrThrow();
    // Who sees its brief sees its ideas.
    const permission = registry.query(briefQueryName(m.id))?.permission;
    if (!permission) throw new Error(`${m.id} shares no brief, so nobody could see its ideas`);

    const [here] = await rows<{ ideas_on: boolean }>(
      ctx.tx,
      sql`select ideas_on from app.addon_installations where workspace_id = ${ws}::uuid and addon_id = ${m.id}`,
    );
    if (!here?.ideas_on)
      throw HfosError.rule(ADDON_IDEA_RULES.off, 409, ADDON_IDEA_WORDS.off(m.name));

    if (input.action) {
      const cmd = ideaActionCommand(
        registry,
        ADDON_CATALOG,
        m,
        input.action.name,
        input.action.what,
      );
      // What Yes will run must be something that command takes, here.
      const parsed = cmd.input.safeParse({ ...input.action.input, workspaceId: ws });
      if (!parsed.success)
        throw HfosError.validation(
          parsed.error.issues.map((i) => ({
            path: `action.input.${i.path.join('.')}`,
            message: i.message,
          })),
          `What ${m.name}’s idea would run isn’t something ${input.action.name} takes.`,
        );
    }

    // Everything it was made from is in this business.
    const { records, people, conversations } = input.sources;
    const [found] = await rows<{ records: number; people: number; conversations: number }>(
      ctx.tx,
      sql`select
            (select count(*)::int from app.custom_records r where r.workspace_id = ${ws}::uuid and r.id = any(${uuidArray(records)})) as records,
            (select count(*)::int from app.people p where p.workspace_id = ${ws}::uuid and p.id = any(${uuidArray(people)})) as people,
            (select count(*)::int from app.conversations c where c.workspace_id = ${ws}::uuid and c.id = any(${uuidArray(conversations)})) as conversations`,
    );
    if (
      found?.records !== new Set(records).size ||
      found.people !== new Set(people).size ||
      found.conversations !== new Set(conversations).size
    )
      throw HfosError.validation(
        [{ path: 'sources', message: 'Not in this business.' }],
        'Something that idea was made from isn’t in this business.',
      );

    // Untouched ones go after two weeks.
    await ctx.tx.execute(
      sql`update app.addon_ideas set state = 'expired'
          where workspace_id = ${ws}::uuid and state = 'new' and expires_at <= now()`,
    );

    // Never the same again within a month of an answer, or while one like it waits.
    if (input.likeKey) {
      const [like] = await rows<{ id: string }>(
        ctx.tx,
        sql`select id from app.addon_ideas
            where workspace_id = ${ws}::uuid and addon_id = ${m.id} and like_key = ${input.likeKey}
              and (state = 'new'
                   or (state in ('done', 'not_now', 'failed')
                       and answered_at > now() - make_interval(days => ${IDEA_LIMITS.answeredDaysShown})))
            limit 1`,
      );
      if (like) return { ideaId: null, why: 'repeat' as const };
    }

    const [kept] = await ctx.tx
      .insert(addonIdeas)
      .values({
        workspaceId: ws,
        addonId: m.id,
        permission,
        title: input.title,
        words: input.words,
        sourceRecordIds: [...new Set(records)],
        sourcePersonIds: [...new Set(people)],
        sourceConversationIds: [...new Set(conversations)],
        steps: input.steps,
        actionName: input.action?.name ?? null,
        actionInput: (input.action?.input ?? null) as Record<string, never> | null,
        actionWhat: input.action?.what ?? null,
        urgent: input.urgent,
        likeKey: input.likeKey,
        costCents: String(input.costCents),
        expiresAt: new Date(Date.now() + IDEA_LIMITS.expiresAfterDays * 86_400_000),
      })
      .returning({ id: addonIdeas.id });
    if (!kept) throw HfosError.internal();
    // Never the words: who may read them is the idea's own rule.
    await ctx.emit({
      type: 'addon_idea.kept',
      entityType: 'addon_idea',
      entityId: kept.id,
      payload: {
        ideaId: kept.id,
        addonId: m.id,
        urgent: input.urgent,
        action: input.action?.name ?? null,
      },
    });
    return { ideaId: kept.id, why: 'kept' as const };
  },
});

type IdeaRow = {
  id: string;
  addon_id: string;
  action_name: string | null;
  action_input: Record<string, unknown> | null;
  action_what: string | null;
};

/**
 * A new idea the person sees, held until their answer is kept, so two people pressing at once can't both answer it:
 * the second waits, then finds it answered. Row security decides both (seeing it, and answering a new one).
 */
async function claim(ctx: CommandContext, ideaId: string): Promise<IdeaRow> {
  requireHuman(ctx);
  const [idea] = await rows<IdeaRow>(
    ctx.tx,
    sql`select id, addon_id, action_name, action_input, action_what from app.addon_ideas
        where id = ${ideaId}::uuid and workspace_id = ${ctx.scope.workspaceId!}::uuid
          and state = 'new' and expires_at > now()
        for update`,
  );
  if (idea) return idea;
  const [seen] = await rows<{ id: string }>(
    ctx.tx,
    sql`select id from app.addon_ideas where id = ${ideaId}::uuid and workspace_id = ${ctx.scope.workspaceId!}::uuid`,
  );
  if (seen) throw HfosError.rule(ADDON_IDEA_RULES.answered, 409, ADDON_IDEA_WORDS.gone);
  throw HfosError.notFound(
    'That idea isn’t here any more. Its add-on may be off, or it was made from something you can’t see.',
  );
}

/** Keeps the person's answer, and tells the add-on (`addon_idea.answered`, delivered to it alone). */
async function answer(
  ctx: CommandContext,
  idea: IdeaRow,
  state: 'done' | 'not_now' | 'failed',
  outcome: string | null,
): Promise<{ ideaId: string; state: typeof state; outcome: string | null }> {
  await ctx.tx.execute(
    sql`update app.addon_ideas
        set state = ${state}, answered_by = ${requireHuman(ctx).userId}::uuid, answered_at = now(), outcome = ${outcome}
        where id = ${idea.id}::uuid`,
  );
  await ctx.emit({
    type: 'addon_idea.answered',
    entityType: 'addon_idea',
    entityId: idea.id,
    payload: { ideaId: idea.id, addonId: idea.addon_id, state, action: idea.action_name },
  });
  return { ideaId: idea.id, state, outcome };
}

export const addonIdeaYes = defineCommand({
  name: 'addon_idea.yes',
  description:
    'Say Yes to an idea an add-on’s AI left: what it suggests runs as you, then it’s done. An idea with nothing to run is just marked Got it. If what it runs is refused, nothing changes and you’re told why.',
  risk: 2,
  input: AddonIdeaAnswerInput,
  output: AddonIdeaAnswerOutput,
  // Seeing the idea takes its add-on's permission (the database checks), and what Yes runs checks its own.
  permission: 'workspace.read',
  scope: inWorkspace,
  emits: ['addon_idea.answered'],
  offline: 'online',
  async handler(ctx, input) {
    const idea = await claim(ctx, input.ideaId);
    if (!idea.action_name) return answer(ctx, idea, 'done', null);
    const what = idea.action_what ?? idea.action_name;
    const m = findAddon(ADDON_CATALOG, idea.addon_id);
    // What it suggests can't be done any more: it's answered, and says why.
    if (!m) return answer(ctx, idea, 'failed', actionGone(undefined, what).message);
    let cmd: CommandDef;
    try {
      cmd = ideaActionCommand(registryOrThrow(), ADDON_CATALOG, m, idea.action_name, what);
    } catch (e) {
      if (!(e instanceof HfosError)) throw e;
      return answer(ctx, idea, 'failed', e.message);
    }
    // As the person, with their permission checked now; another add-on's command hears who asked. A refusal undoes
    // the whole answer, so the idea stays for them to try again or set aside.
    await executeCommandWithin({ ...ctx, meta: { ...ctx.meta, askedBy: addonRef(m) } }, cmd, {
      ...idea.action_input,
      workspaceId: ctx.scope.workspaceId,
    });
    return answer(ctx, idea, 'done', ADDON_IDEA_WORDS.didIt(what));
  },
});

export const addonIdeaNotNow = defineCommand({
  name: 'addon_idea.not_now',
  description:
    'Set aside an idea an add-on’s AI left. Nothing runs, and its AI won’t suggest the same again for a month.',
  risk: 1,
  input: AddonIdeaAnswerInput,
  output: AddonIdeaAnswerOutput,
  permission: 'workspace.read',
  scope: inWorkspace,
  emits: ['addon_idea.answered'],
  async handler(ctx, input) {
    return answer(ctx, await claim(ctx, input.ideaId), 'not_now', null);
  },
});

export const addonSetIdeas = defineCommand({
  name: 'addon.set_ideas',
  description:
    'Turn an add-on’s ideas on or off here: whether its AI looks around the business and leaves ideas on Home and in its Ideas list.',
  risk: 1,
  input: AddonSetIdeasInput,
  output: AddonSetIdeasOutput,
  permission: 'addons.manage',
  scope: inWorkspace,
  emits: ['addon.ideas_switched'],
  async handler(ctx, input) {
    const m = findAddon(ADDON_CATALOG, input.addonId);
    if (!m)
      throw HfosError.notFound(
        'That add-on isn’t offered anymore. See the ones you can use in Add-ons, at the bottom of the side menu.',
      );
    const [here] = await rows<{ state: string; ideas_on: boolean }>(
      ctx.tx,
      sql`select state::text, ideas_on from app.addon_installations
          where workspace_id = ${ctx.scope.workspaceId!}::uuid and addon_id = ${m.id}`,
    );
    if (here?.state !== 'enabled') throw HfosError.addonInactive(m);
    if (here.ideas_on === input.on) return { addonId: m.id, on: input.on };
    await rows(
      ctx.tx,
      sql`select private.set_addon_ideas(${ctx.scope.workspaceId!}::uuid, ${m.id}, ${input.on})`,
    );
    await ctx.emit({
      type: 'addon.ideas_switched',
      entityType: 'addon',
      payload: { addonId: m.id, on: input.on },
      before: { on: here.ideas_on },
      after: { on: input.on },
    });
    return { addonId: m.id, on: input.on };
  },
});

export const addonIdeaCommands = [addonIdeaKeep, addonIdeaYes, addonIdeaNotNow, addonSetIdeas];
