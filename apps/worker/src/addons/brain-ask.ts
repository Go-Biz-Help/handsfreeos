/**
 * An add-on's AI asked a question for a person (HANDSFREEOS_ADDON_TEAMWORK_IMPLEMENTATION_PLAN.md, section 7, round
 * 5): Ask HandsFreeOS's `ask_addon_ai`. People chat only with the Assistant, which asks the add-on's AI for them.
 *
 * - **Who can be asked**: an AI another could hand work to (built, with an AI, on here, its AI turned on by staff),
 *   whose brief the person may read (`askableAddonAis`). The business's ideas switch for it doesn't stop it: that
 *   switch stops its looks, not its answers.
 * - **As the person**: its brief and its `reads` (those people may run) go through the kernel as the person, so their
 *   permissions, the add-on check and row security decide what it sees. Nothing it reads shows them anything they
 *   couldn't see already, so its answer needs no sources.
 * - **Never a change**: it has no inside work, no hand-offs and no ideas. What should change comes as the Assistant's
 *   own cards.
 * - **Whose money**: the business's daily AI limit, as the person's own questions are, never today's money for ideas.
 *   Each turn is AI in an add-on (`addon`), named by the add-on and the person who asked.
 */
import type { AiMessage, AiProvider, AiToolCall, AiUsage } from '@hfos/ai';
import {
  ADDON_AI,
  askableAddonAis,
  briefQueryName,
  executeQuery,
  findAddon,
  HfosError,
  loadAiOn,
  type AddonManifest,
  type Catalog,
  type HumanActor,
  type QueryDef,
  type Registry,
  type RequestMeta,
} from '@hfos/core/server';
import { asWorker, type Db } from '@hfos/db/client';
import type { Logger } from 'pino';
import { aiBudget, recordAndChargeAi } from '../ai/budget';
import { runToolLoop, toolErrorContent, type ToolLoopAnswer } from '../ai/tool-loop';
import type { WalletDeps } from '../money/wallet';
import type { TenantScope } from '../services';
import { brainTools, localTimeWords, toolAnswer, withoutScope, type BrainTool } from './brain';
import { askedSystem, cut, handOffBrainContext } from './brain-prompt';

export interface AskAddonAiDeps {
  readonly db: Db;
  readonly log: Logger;
  readonly wallet: WalletDeps;
  /** The add-on AIs' model; none where no AI is set up. */
  readonly provider: AiProvider | null;
}

export interface AskAddonAiInput {
  readonly actor: HumanActor;
  readonly scope: TenantScope;
  /** The add-on's id, as the model gives it. */
  readonly addon: string;
  readonly question: string;
  /** The Assistant's run: every look-up the AI makes carries it. */
  readonly correlationId: string;
}

/** What the AI said, for the Assistant to pass on. */
export interface AddonAiReply {
  readonly from: string;
  readonly answer: string;
  readonly cutShort?: true;
}

interface Here {
  readonly name: string;
  readonly timezone: string;
  readonly addons: readonly string[];
  readonly permissions: readonly string[];
}

/** The business as the person sees it: its name and time zone, the add-ons on here, and what they may do. */
async function hereFor(
  db: Db,
  registry: Registry,
  input: AskAddonAiInput,
  meta: RequestMeta,
): Promise<Here> {
  const get = registry.query('workspace.get');
  if (!get) throw new Error('workspace.get isn’t registered');
  const { workspace } = (await executeQuery(
    db,
    get,
    { workspaceId: input.scope.workspaceId },
    input.actor,
    meta,
  )) as { workspace: Here };
  return workspace;
}

/** Why `named` can't be asked by this person here, in words that say who can change that. */
function whyNotAskable(
  catalog: Catalog,
  registry: Registry,
  addon: string,
  here: Here,
  aiOn: ReadonlySet<string>,
): HfosError {
  const named = findAddon(catalog, addon);
  if (!named?.brain || named.catalog.status === 'planned')
    return HfosError.rule(
      'addon_ai_unknown',
      404,
      `There’s no add-on AI called “${addon}”. Ask one listed under Add-on AIs you can ask.`,
    );
  if (!here.addons.includes(named.id))
    return HfosError.rule(
      'addon_ai_off',
      409,
      `${named.name} isn’t on in this business, so its AI can’t answer. An owner or admin can turn it on in Add-ons, at the bottom of the side menu.`,
    );
  if (!aiOn.has(named.id))
    return HfosError.rule(
      'addon_ai_held',
      409,
      `${named.name}’s AI isn’t ready yet, so it can’t answer questions. HandsFreeOS turns it on once it’s finished.`,
    );
  const key = registry.query(briefQueryName(named.id))?.permission;
  const label = named.permissions.find((p) => p.key === key)?.label;
  return HfosError.rule(
    'addon_ai_forbidden',
    403,
    `You don’t have access to ${named.name}, so its AI can’t answer you. An owner or admin can give you ${label ? `“${label}”` : 'access'} in Settings → Team.`,
  );
}

/** The add-on's brief, read as the person, in one line; null when it can't be read. */
async function briefAsPerson(
  deps: AskAddonAiDeps,
  registry: Registry,
  m: AddonManifest,
  input: AskAddonAiInput,
  meta: RequestMeta,
): Promise<string | null> {
  const brief = registry.query(briefQueryName(m.id));
  if (!brief) return null;
  try {
    const out = (await executeQuery(
      deps.db,
      brief,
      { workspaceId: input.scope.workspaceId },
      input.actor,
      meta,
    )) as { lines?: unknown };
    const lines = Array.isArray(out?.lines) ? out.lines.filter((l) => typeof l === 'string') : [];
    return cut(lines.join(' · ') || 'Nothing to say yet.', ADDON_AI.briefChars);
  } catch (e) {
    deps.log.warn({ err: e, addon: m.id }, 'an add-on AI couldn’t read its brief for a question');
    return null;
  }
}

/** What the model said in its last turn, the one that ended without a tool: its answer. */
function lastWords(messages: readonly AiMessage[]): string {
  const last = messages[messages.length - 1];
  if (last?.role !== 'assistant') return '';
  const content = last.content;
  return (
    typeof content === 'string'
      ? content
      : content.flatMap((c) => (c.type === 'text' ? [c.text] : [])).join('\n')
  ).trim();
}

/** Its reads a person may run: the system-only ones would be refused as the person anyway. */
const peopleReads = (tools: readonly BrainTool[]) =>
  tools.filter((t) => t.kind === 'read' && (t.op.actors ?? ['human']).includes('human'));

/**
 * `ask_addon_ai`: the add-on's AI answers the person's question from its brief and its reads, as them, and changes
 * nothing. Throws a refusal in plain words when it can't be asked, or there's no room for AI today.
 */
export async function askAddonAi(
  deps: AskAddonAiDeps,
  catalog: Catalog,
  registry: Registry,
  input: AskAddonAiInput,
): Promise<AddonAiReply> {
  const { db, log, provider } = deps;
  const meta: RequestMeta = { correlationId: input.correlationId, channel: 'assistant' };
  if (!provider)
    throw HfosError.rule(
      'ai_unavailable',
      503,
      'Add-on AIs can’t answer right now. Try again in a minute.',
    );
  const here = await hereFor(db, registry, input, meta);
  const aiOn = await asWorker(db, input.scope, (tx) => loadAiOn(tx));
  const m = askableAddonAis(registry, catalog, here.addons, aiOn, here.permissions).find(
    (a) => a.id === input.addon,
  );
  if (!m) throw whyNotAskable(catalog, registry, input.addon, here, aiOn);
  const noRoom = await aiBudget.noRoom(db, input.scope, log);
  if (noRoom) throw HfosError.rule(noRoom.code, 402, noRoom.message);

  const tools = peopleReads(brainTools(registry, catalog, m));
  const byName = new Map(tools.map((t) => [t.def.name, t]));
  let calls = 0;

  const execute = async (call: AiToolCall): Promise<ToolLoopAnswer> => {
    calls += 1;
    if (calls > ADDON_AI.askedToolCalls)
      return {
        content: {
          error: `That’s the ${ADDON_AI.askedToolCalls} tool calls a question may use. Answer with what you have.`,
        },
        isError: true,
      };
    const tool = byName.get(call.name);
    if (!tool) return { content: { error: `There’s no tool called ${call.name}.` }, isError: true };
    try {
      const args = {
        ...withoutScope(call.arguments),
        workspaceId: input.scope.workspaceId,
        ...(tool.scopeKeys.includes('organizationId')
          ? { organizationId: input.scope.organizationId }
          : {}),
      };
      return toolAnswer(await executeQuery(db, tool.op as QueryDef, args, input.actor, meta));
    } catch (e) {
      if (!(e instanceof HfosError))
        log.warn({ err: e, tool: call.name, addon: m.id }, 'an add-on AI’s look-up failed');
      return { content: toolErrorContent(e), isError: true };
    }
  };

  const result = await runToolLoop({
    provider,
    system: askedSystem(m),
    context: handOffBrainContext({
      business: here.name,
      localTime: localTimeWords(new Date(), here.timezone || 'UTC'),
      ownBrief: await briefAsPerson(deps, registry, m, input, meta),
      helpers: [],
    }),
    cacheHour: true,
    messages: [{ role: 'user', content: `Someone on the team asks you: ${input.question}` }],
    tools: tools.map((t) => t.def),
    together: () => true,
    maxRounds: ADDON_AI.askedRounds,
    maxTokens: ADDON_AI.maxTokens,
    execute,
    onTurnUsage: (usage: AiUsage) =>
      recordAndChargeAi(deps, input.scope, {
        source: 'addon',
        addonId: m.id,
        userId: input.actor.userId,
        model: provider.model,
        usage,
        subject: `${m.name}’s AI answering a question`,
      }),
    checkBudget: async () => (await aiBudget.noRoom(db, input.scope, log)) === null,
  });

  const said = result.stoppedBy === 'end_turn' ? lastWords(result.messages) : '';
  if (!said) {
    if (result.stoppedBy === 'budget') {
      const why = await aiBudget.noRoom(db, input.scope, log);
      throw HfosError.rule(
        why?.code ?? 'budget_reached',
        402,
        why?.message ?? 'Today’s AI is used up.',
      );
    }
    if (result.stoppedBy === 'error' || result.stoppedBy === 'aborted') {
      log.error({ err: result.error, addon: m.id }, 'an add-on AI couldn’t answer a question');
      throw HfosError.rule(
        'addon_ai_failed',
        503,
        `${m.name}’s AI couldn’t answer this time. Try again in a minute.`,
      );
    }
    throw HfosError.rule(
      'addon_ai_no_answer',
      502,
      `${m.name}’s AI didn’t answer. Try asking a little differently.`,
    );
  }
  return said.length > ADDON_AI.replyChars
    ? { from: m.name, answer: cut(said, ADDON_AI.replyChars), cutShort: true }
    : { from: m.name, answer: said };
}
