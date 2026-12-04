/**
 * Each add-on's own AI, run by core (HANDSFREEOS_ADDON_TEAMWORK_IMPLEMENTATION_PLAN.md, round 3). An add-on writes
 * words in its manifest (`brain`); this runs every one the same way.
 *
 * - **When it looks.** One of the events its `brain.wakesOn` names happens in a business: a look 10 minutes later,
 *   and whatever else happens meanwhile joins it (one waiting look per add-on per business, `addonAiLookKey`). And
 *   each morning at 6:30 where the business is (`addon_ai.morning`), before the 7 AM summary. Its looks are add-on
 *   jobs (scheduleAddonJob), so turning the add-on off cancels them.
 * - **Whether it may.** Staff turned its AI on (platform.addon_ai_switches), the business has its ideas on, it has
 *   looks left today (12), and today's money for ideas and the business's daily AI limit both have room. Each look's
 *   row (app.addon_ai_looks) says how it went, or why it was skipped.
 * - **What it reads.** Its job, what woke it, what changed since its last look (from the business's events, one plain
 *   line each, written by code), its own brief and the other add-ons' briefs, and the ideas it left in the last 30
 *   days with how people answered.
 * - **What it does.** Its `reads` and `doesAlone` (risk 0–1), as the system acting for it, and at most three ideas
 *   (`addon_idea.keep`), within 25 tool calls. Everything it runs carries the look's id as its correlation, so its own
 *   work never wakes another look.
 * - **Hand-offs** (round 4). It may ask another add-on's AI for one piece of work (`hand_off`): that AI works with
 *   its own reads and inside work, may pass a piece on (never back to one already asked), and hands back what it made
 *   with what it read (`hand_back`). The idea it goes into shows each step and names every source. At most three in a
 *   look, inside the look's 25 tool calls, each turn charged as ideas in the name of the AI that took it.
 * - **Mistakes.** A look that fails is kept as failed and never retried: the next event or morning looks again.
 * - **Urgent ideas** (round 6) go to the phones of those who may see them, while the business is open, at most two a
 *   day from one add-on to one person (brain-push.ts).
 */
import { randomUUID } from 'node:crypto';
import type { AiProvider, AiToolCall, AiToolDefinition, AiUsage } from '@hfos/ai';
import {
  ADDON_AI,
  ADDON_AI_JOBS,
  addDays,
  addonAiLookKey,
  addonAiMorningKey,
  addonRef,
  brainOperation,
  brainToolName,
  briefQueryName,
  changedLines,
  changedTypes,
  executeCommand,
  executeQuery,
  findAddon,
  handOffAskedWords,
  handOffCandidates,
  handOffDidWords,
  HfosError,
  IDEA_SOURCES_MAX,
  localDateOf,
  localInstant,
  loadAiOn,
  mergeIdeaSources,
  modelInput,
  registry as coreRegistry,
  toolInputSchema,
  uuidArray,
  type AddonAiLookWhy,
  type AddonAiSkipped,
  type AddonManifest,
  type Catalog,
  type ChangedEvent,
  type CommandDef,
  type IdeaSources,
  type QueryDef,
  type Registry,
  type RequestMeta,
} from '@hfos/core/server';
import { asWorker, rows, sql, type Tx } from '@hfos/db/client';
import { z } from 'zod';
import { aiBudget, recordAndChargeAi } from '../ai/budget';
import { runToolLoop, toolErrorContent, type ToolLoopAnswer } from '../ai/tool-loop';
import type { BusinessPlanner } from '../attention/jobs';
import type { EventHandler } from '../handlers/types';
import type { JobContext, JobHandler } from '../jobs';
import { tenantOf, type TenantScope } from '../services';
import { ideaPushJob, onIdeaKept } from './brain-push';
import { addonActor } from './context';
import { scheduleAddonJob } from './queue';
import {
  brainContext,
  brainSystem,
  cut,
  handOffBrainContext,
  handOffSystem,
  type RecentIdea,
} from './brain-prompt';

const DAY_MS = 86_400_000;
/** A morning the worker missed by more than this (it was down) is skipped: the next event or morning looks. */
export const ADDON_AI_MORNING_LATE_MS = 4 * 60 * 60_000;
/** How long a look's row is kept. */
const LOOKS_KEPT_DAYS = 90;
/** Morning looks of several add-ons in one business start this far apart. */
const MORNING_SPREAD_MS = 60_000;
const PLAN_CHUNK = 2000;
const LEAVE_IDEA = 'leave_idea';
const HAND_OFF = 'hand_off';
const HAND_BACK = 'hand_back';

/** The next 6:30 AM where the business is, after `now`. */
export function nextAddonAiMorning(now: number, timeZone: string): number {
  const today = localDateOf(now, timeZone);
  const at = localInstant(today, ADDON_AI.morningAt, timeZone);
  return at > now ? at : localInstant(addDays(today, 1), ADDON_AI.morningAt, timeZone);
}

/** The add-ons with an AI: built, with a `brain`. */
const brainsOf = (catalog: Catalog): AddonManifest[] =>
  catalog.filter((m) => m.brain && m.catalog.status !== 'planned');

/**
 * The add-ons among `ids` whose AI may look in the business now: on there (and not switched off by HandsFreeOS), its
 * ideas on, and staff turned its AI on. In a transaction scoped to the business.
 */
async function readyHere(
  tx: Tx,
  workspaceId: string,
  ids: readonly string[],
): Promise<{ addon_id: string; generation: number }[]> {
  if (ids.length === 0) return [];
  return rows<{ addon_id: string; generation: number }>(
    tx,
    sql`select i.addon_id, i.generation from app.addon_installations i
        where i.workspace_id = ${workspaceId}::uuid and i.state = 'enabled' and i.ideas_on
          and i.addon_id = any (${`{${ids.join(',')}}`}::text[])
          and not exists (select 1 from platform.addon_overrides o
                          where o.addon_id = i.addon_id and o.status = 'unavailable')
          and exists (select 1 from platform.addon_ai_switches s where s.addon_id = i.addon_id and s.ai_on)
        order by i.addon_id`,
  );
}

/** The add-on AIs of one catalogue: what wakes them, their looks, and each business's morning. */
export function addonBrainWorker(catalog: Catalog, registry: Registry = coreRegistry) {
  const brains = brainsOf(catalog);
  const wokenBy = new Map<string, string[]>();
  for (const m of brains)
    for (const t of m.brain!.wakesOn) wokenBy.set(t, [...(wokenBy.get(t) ?? []), m.id]);

  /** Something an AI watches for happened: its look, 10 minutes from now, unless one is already waiting. */
  const wake =
    (eventType: string, ids: readonly string[]): EventHandler =>
    async (ctx) => {
      const { workspaceId, organizationId } = ctx.scope;
      if (!workspaceId || !organizationId) return;
      // A look's own work never wakes a look: no AI talks itself, or another, into a loop.
      const [fromLook] = await rows<{ yes: boolean }>(
        ctx.tx,
        sql`select exists (select 1 from app.addon_ai_looks l where l.id = ${ctx.event.correlationId}::uuid) as yes`,
      );
      if (fromLook?.yes) return;
      for (const r of await readyHere(ctx.tx, workspaceId, ids))
        await scheduleAddonJob(
          ctx.tx,
          { id: r.addon_id, generation: r.generation },
          {
            kind: ADDON_AI_JOBS.look,
            dedupeKey: addonAiLookKey(r.addon_id),
            runAt: new Date(Date.now() + ADDON_AI.gatherMinutes * 60_000),
            payload: { why: 'event', eventType, eventId: ctx.event.id },
            workspaceId,
            organizationId,
          },
        );
    };

  /** Every business has its morning waiting while any add-on's AI is on; one already waiting stays as it is. */
  const planMornings: BusinessPlanner = async (tx, businesses, now) => {
    if (brains.length === 0 || businesses.length === 0) return;
    const on = await loadAiOn(tx);
    if (!brains.some((m) => on.has(m.id))) return;
    for (let i = 0; i < businesses.length; i += PLAN_CHUNK) {
      const chunk = businesses.slice(i, i + PLAN_CHUNK);
      const keys = chunk.map((b) => sql`${addonAiMorningKey(b.workspaceId)}`);
      const times = chunk.map(
        (b) => sql`${new Date(nextAddonAiMorning(now, b.timeZone)).toISOString()}`,
      );
      await tx.execute(
        sql`insert into app.scheduled_jobs (organization_id, workspace_id, kind, dedupe_key, run_at, payload)
            select b.org, b.ws, ${ADDON_AI_JOBS.morning}, b.key, b.at::timestamptz, '{}'::jsonb
            from unnest(${uuidArray(chunk.map((b) => b.workspaceId))},
              ${uuidArray(chunk.map((b) => b.organizationId))},
              array[${sql.join(keys, sql`, `)}]::text[],
              array[${sql.join(times, sql`, `)}]::text[]) as b(ws, org, key, at)
            on conflict (kind, dedupe_key) where status = 'pending' and dedupe_key is not null do nothing`,
      );
    }
  };

  /** One business's morning: a look for each add-on whose AI may look there, then the next morning. */
  const morning: JobHandler = async (ctx) => {
    const scope = tenantOf(ctx.scope);
    const late = ctx.now - new Date(ctx.job.runAt).getTime() > ADDON_AI_MORNING_LATE_MS;
    const tz = await asWorker(ctx.db, scope, async (tx) => {
      const [ws] = await rows<{ timezone: string | null }>(
        tx,
        sql`select timezone from app.workspaces where id = ${scope.workspaceId}::uuid`,
      );
      if (!ws) return null;
      // Old looks go; a quarter of a year is plenty for staff to see how they went.
      await tx.execute(
        sql`delete from app.addon_ai_looks
            where workspace_id = ${scope.workspaceId}::uuid
              and started_at < now() - make_interval(days => ${LOOKS_KEPT_DAYS})`,
      );
      if (late) return ws.timezone || 'UTC';
      const ready = await readyHere(
        tx,
        scope.workspaceId,
        brains.map((m) => m.id),
      );
      for (const [i, r] of ready.entries())
        await scheduleAddonJob(
          tx,
          { id: r.addon_id, generation: r.generation },
          {
            kind: ADDON_AI_JOBS.look,
            dedupeKey: addonAiLookKey(r.addon_id),
            runAt: new Date(ctx.now + i * MORNING_SPREAD_MS),
            payload: { why: 'morning' },
            workspaceId: scope.workspaceId,
            organizationId: scope.organizationId,
          },
          { pullEarlier: true },
        );
      return ws.timezone || 'UTC';
    });
    // The business is gone.
    if (tz === null) return;
    // No add-on's AI is on anywhere: the planner queues the morning again once one is.
    const on = await asWorker(ctx.db, scope, (tx) => loadAiOn(tx));
    if (!brains.some((m) => on.has(m.id))) return;
    return { rescheduleAt: new Date(nextAddonAiMorning(ctx.now, tz)) };
  };

  return {
    /** Event type → the add-ons whose AI wakes on it, for the handler map. */
    wokenBy: wokenBy as ReadonlyMap<string, readonly string[]>,
    wake,
    /** An urgent idea kept: its push (brain-push.ts). */
    onIdeaKept,
    planMornings,
    jobs: {
      [ADDON_AI_JOBS.look]: lookJob(catalog, registry),
      [ADDON_AI_JOBS.morning]: morning,
      [ADDON_AI_JOBS.push]: ideaPushJob(catalog),
    },
  };
}

// ---------- one look ----------

/** Why a look can't run now, or null when it can. In a transaction scoped to the business. */
async function whyNot(
  tx: Tx,
  scope: TenantScope,
  m: AddonManifest,
): Promise<AddonAiSkipped | null> {
  const [row] = await rows<{
    held: boolean;
    ideas_on: boolean | null;
    looks: number;
    cap_cents: string | number;
    spent_cents: string | number;
  }>(
    tx,
    sql`select
          not exists (select 1 from platform.addon_ai_switches s where s.addon_id = ${m.id} and s.ai_on) as held,
          (select i.ideas_on from app.addon_installations i
            where i.workspace_id = ${scope.workspaceId}::uuid and i.addon_id = ${m.id}) as ideas_on,
          (select count(*)::int from app.addon_ai_looks l, app.workspaces w
            where w.id = ${scope.workspaceId}::uuid and l.workspace_id = w.id and l.addon_id = ${m.id}
              and l.state <> 'skipped'
              and l.started_at >= date_trunc('day', now() at time zone coalesce(w.timezone, 'UTC'))
                                    at time zone coalesce(w.timezone, 'UTC')) as looks,
          t.cap_cents, t.spent_cents
        from private.ai_ideas_spend_today(${scope.workspaceId}::uuid) t`,
  );
  if (!row || row.held) return 'held';
  if (!row.ideas_on) return 'ideas_off';
  if (row.looks >= ADDON_AI.looksPerAddonPerDay) return 'looks_used';
  if (Number(row.spent_cents) >= Number(row.cap_cents)) return 'ideas_paused';
  return null;
}

/** Whether another model call fits: today's money for ideas, the daily AI limit and the balance. */
async function roomFor(ctx: JobContext, scope: TenantScope): Promise<boolean> {
  const [t] = await asWorker(ctx.db, scope, (tx) =>
    rows<{ cap_cents: string | number; spent_cents: string | number }>(
      tx,
      sql`select cap_cents, spent_cents from private.ai_ideas_spend_today(${scope.workspaceId}::uuid)`,
    ),
  );
  if (!t || Number(t.spent_cents) >= Number(t.cap_cents)) return false;
  return (await aiBudget.noRoom(ctx.db, scope, ctx.log)) === null;
}

/** A tool's answer as the model reads it: JSON, cut to what a look reads back. */
export function toolAnswer(result: unknown): ToolLoopAnswer {
  const text = JSON.stringify(result ?? null);
  return {
    content:
      text.length > ADDON_AI.answerChars
        ? { cut: true, start: text.slice(0, ADDON_AI.answerChars) }
        : result,
  };
}

/** One of its operations as a tool. */
export interface BrainTool {
  readonly def: AiToolDefinition;
  readonly op: QueryDef | CommandDef;
  readonly kind: 'read' | 'do';
  readonly shared: boolean;
  readonly scopeKeys: readonly string[];
}

export function brainTools(registry: Registry, catalog: Catalog, m: AddonManifest): BrainTool[] {
  const out: BrainTool[] = [];
  const add = (kind: 'read' | 'do', name: string) => {
    const found =
      kind === 'read'
        ? brainOperation(registry, catalog, m, 'query', name)
        : brainOperation(registry, catalog, m, 'command', name);
    const input = found ? modelInput(found.op.input) : null;
    // addonBrainIssues (and its test) keeps these from happening; a look just goes without.
    if (!found || !input) return;
    out.push({
      def: {
        name: brainToolName(kind, name),
        description: (found.op.ai?.description ?? found.op.description).slice(0, 1000),
        inputSchema: toolInputSchema({ input: input.input }),
      },
      op: found.op,
      kind,
      shared: found.owner === 'shared',
      scopeKeys: input.scope,
    });
  };
  for (const name of m.brain!.reads) add('read', name);
  for (const name of m.brain!.doesAlone) add('do', name);
  return out;
}

const sourceIds = () => z.array(z.string()).max(IDEA_SOURCES_MAX).default([]);
const sourcesInput = (what: string) =>
  z
    .object({ records: sourceIds(), people: sourceIds(), conversations: sourceIds() })
    .default({ records: [], people: [], conversations: [] })
    .describe(what);

const yesWords = () => z.string().min(1).max(200).describe('The Yes button’s few words.');

/**
 * The Yes buttons an AI may put on an idea, each with what its command takes (without the business), for leave_idea's
 * schema: the model sees each action's own input, so the first idea it leaves is one the command takes. Parsing stays
 * loose (`leaveIdeaInput`); `addon_idea.keep` holds the input to the command's own schema before it's kept.
 */
function yesButtons(registry: Registry, catalog: Catalog, m: AddonManifest): z.ZodObject[] {
  return m.brain!.suggests.flatMap((name) => {
    const found = brainOperation(registry, catalog, m, 'command', name);
    const input = found ? modelInput(found.op.input) : null;
    if (!found || !input) return [];
    return [
      z
        .object({ name: z.literal(name), input: input.input, what: yesWords() })
        .describe(cut(found.op.ai?.description ?? found.op.description, 400)),
    ];
  });
}

/** leave_idea as the model sees it: its input, with each Yes button's own. */
export function leaveIdeaDefinition(
  registry: Registry,
  catalog: Catalog,
  m: AddonManifest,
  canHandOff: boolean,
): AiToolDefinition {
  const input = leaveIdeaInput(m, canHandOff);
  const buttons = yesButtons(registry, catalog, m);
  const [first, ...more] = buttons;
  const shown = first
    ? input.extend({
        action: (more.length ? z.union([first, ...more]) : first)
          .nullable()
          .default(null)
          .describe('What Yes runs, as the person who presses it. Null: only something to know.'),
      })
    : input;
  return {
    name: LEAVE_IDEA,
    description: `Leave an idea for the team, on Home and in ${m.name}’s Ideas list. At most ${ADDON_AI.ideasPerLook} a look; most looks leave none.`,
    inputSchema: toolInputSchema({ input: shown }),
  };
}

/** leave_idea's input, as it's parsed: each Yes button's input is checked by its command when the idea is kept. */
function leaveIdeaInput(m: AddonManifest, canHandOff: boolean) {
  const suggests = m.brain!.suggests;
  return z.object({
    title: z.string().min(1).max(200).describe('One short line.'),
    words: z
      .string()
      .min(1)
      .max(1000)
      .describe('One or two plain sentences: what you noticed and why it matters.'),
    sources: sourcesInput(
      'Every record, customer (person) and conversation you read to have it, by id.',
    ),
    ...(suggests.length
      ? {
          action: z
            .object({
              name: z.enum(suggests as [string, ...string[]]),
              input: z
                .record(z.string(), z.unknown())
                .describe('What that action takes, without the business.'),
              what: yesWords(),
            })
            .nullable()
            .default(null)
            .describe('What Yes runs, as the person who presses it. Null: only something to know.'),
        }
      : {}),
    ...(canHandOff
      ? {
          hand_offs: z
            .array(z.string())
            .max(ADDON_AI.handOffsPerIdea)
            .default([])
            .describe(
              'The hand_off ids behind this idea, in the order you made them: the idea shows who did what.',
            ),
        }
      : {}),
    urgent: z
      .boolean()
      .default(false)
      .describe('Only for something due within 24 hours, or a customer waiting.'),
    like_key: z
      .string()
      .min(1)
      .max(200)
      .describe('A short name for what it’s about, the same each time you notice the same thing.'),
  });
}

/** hand_off's input: another add-on's AI, and the one piece of work asked of it. */
const handOffInput = z.object({
  addon: z.string().min(1).max(40).describe('The add-on’s id, as Who can help shows it.'),
  ask: z.string().min(1).max(ADDON_AI.askChars).describe('What you need from it, in one sentence.'),
  about: z
    .string()
    .max(ADDON_AI.aboutChars)
    .default('')
    .describe('What it needs to know to do it: names, dates, and the ids shown in brackets.'),
});

/** hand_back's input: what the AI that was asked made, and what it made it from. */
const handBackInput = z.object({
  made: z
    .string()
    .min(1)
    .max(ADDON_AI.madeChars)
    .describe(
      'What you made or found, in a few plain lines, with the ids in brackets of anything you made. If you couldn’t do it, why.',
    ),
  did: z
    .string()
    .min(1)
    .max(300)
    .describe(
      'One short line a person reads among the idea’s steps ("Wrote a draft Just Listed post").',
    ),
  sources: sourcesInput(
    'Every record, customer (person) and conversation you read or made it from, by id.',
  ),
});

const HAND_OFF_DEFINITION: AiToolDefinition = {
  name: HAND_OFF,
  description: `Ask another add-on’s AI (one listed under Who can help) for one piece of work it does better: it works with its own tools and hands back what it made. At most ${ADDON_AI.handOffsPerIdea} in a look.`,
  inputSchema: toolInputSchema({ input: handOffInput }),
};
const HAND_BACK_DEFINITION: AiToolDefinition = {
  name: HAND_BACK,
  description:
    'Hand back what you made to the AI that asked, once, when you’re done (or can’t do it). This ends your part.',
  inputSchema: toolInputSchema({ input: handBackInput }),
};

/** One step of how an idea came about. */
interface IdeaStep {
  readonly addonId: string;
  readonly did: string;
}

/** A hand-off done: its steps (any it passed on included), what it was made from, and what came back. */
interface HandOffRecord {
  readonly id: string;
  readonly steps: readonly IdeaStep[];
  readonly sources: IdeaSources;
  readonly made: string;
}

/** What one look shares with the hand-offs it makes: one set of limits, what it did and what it cost. */
interface LookRun {
  readonly ctx: JobContext;
  readonly scope: TenantScope;
  readonly catalog: Catalog;
  readonly registry: Registry;
  readonly provider: AiProvider;
  /** Its correlation is the look's id, so nothing it or its helpers do wakes a look. */
  readonly meta: RequestMeta;
  calls: number;
  did: number;
  handOffsLeft: number;
  readonly usageIds: string[];
}

/** The answer when a look has made all the tool calls it may: the loop stops. */
function overCalls(run: LookRun): ToolLoopAnswer | null {
  run.calls += 1;
  return run.calls > ADDON_AI.toolCallsPerLook
    ? {
        content: {
          error: `That’s the ${ADDON_AI.toolCallsPerLook} tool calls a look may make. Stop here.`,
        },
        isError: true,
        stop: true,
      }
    : null;
}

const invalid = (error: z.ZodError): ToolLoopAnswer => ({
  content: { error: error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') },
  isError: true,
});

/**
 * One of `m`'s reads or inside work, as the system acting for it. `askedFor` is the AI that handed it this work, so
 * what it changes says who asked; a read of what another add-on shares names `m` as the one asking.
 */
async function runBrainTool(
  run: LookRun,
  m: AddonManifest,
  tool: BrainTool,
  args: Record<string, unknown>,
  askedFor: AddonManifest | null,
): Promise<ToolLoopAnswer> {
  const input = {
    ...withoutScope(args),
    workspaceId: run.scope.workspaceId,
    ...(tool.scopeKeys.includes('organizationId')
      ? { organizationId: run.scope.organizationId }
      : {}),
  };
  const asked = tool.shared
    ? { ...run.meta, askedBy: addonRef(m) }
    : askedFor
      ? { ...run.meta, askedBy: addonRef(askedFor) }
      : run.meta;
  const actor = addonActor(run.scope, m);
  if (tool.kind === 'read')
    return toolAnswer(await executeQuery(run.ctx.db, tool.op as QueryDef, input, actor, asked));
  const { output } = await executeCommand(run.ctx.db, tool.op as CommandDef, input, actor, asked);
  run.did += 1;
  return toolAnswer(output);
}

/** Charges one model turn to the business as ideas, named by the add-on whose AI took it. */
const chargeTurn = (run: LookRun, m: AddonManifest) => async (usage: AiUsage) => {
  const id = await recordAndChargeAi(run.ctx, run.scope, {
    source: 'ideas',
    addonId: m.id,
    model: run.provider.model,
    usage,
  });
  if (id) run.usageIds.push(id);
};

/** The add-ons running in the business, and those whose AI staff turned on. */
async function helpersHere(
  run: LookRun,
): Promise<{ running: string[]; aiOn: ReadonlySet<string> }> {
  return asWorker(run.ctx.db, run.scope, async (tx) => {
    const running = await rows<{ addon_id: string }>(
      tx,
      sql`select unnest(private.active_addons(${run.scope.workspaceId}::uuid)) as addon_id`,
    );
    return { running: running.map((r) => r.addon_id), aiOn: await loadAiOn(tx) };
  });
}

/**
 * `hand_off`: the last AI in `chain` asks another add-on's AI for one piece of work. That AI works with its own reads
 * and inside work, may pass a piece on itself (never back to one already asked), and hands back what it made; its
 * turns are charged as ideas in its name. A record only when it handed something back.
 */
async function handOff(
  run: LookRun,
  chain: readonly AddonManifest[],
  args: Record<string, unknown>,
): Promise<{ answer: ToolLoopAnswer; record?: HandOffRecord }> {
  const fail = (error: string) => ({ answer: { content: { error }, isError: true } });
  if (run.handOffsLeft <= 0)
    return fail(
      `That’s the ${ADDON_AI.handOffsPerIdea} hand-offs a look may make. Do the rest yourself.`,
    );
  const parsed = handOffInput.safeParse(args);
  if (!parsed.success) return { answer: invalid(parsed.error) };
  const { addon, ask, about } = parsed.data;
  const asker = chain[chain.length - 1]!;
  const chainIds = chain.map((c) => c.id);
  const here = await helpersHere(run);
  const helper = handOffCandidates(run.catalog, chainIds, here.running, here.aiOn).find(
    (o) => o.id === addon,
  );
  if (!helper) {
    const named = findAddon(run.catalog, addon);
    if (named && chainIds.includes(named.id))
      return fail(
        `${named.name}’s AI is already part of this. Hand work to one not asked yet, or do it yourself.`,
      );
    if (!named?.brain)
      return fail(`There’s no add-on AI called ${addon}. Pick one under Who can help.`);
    return fail(
      `${named.name} isn’t on in this business, or its AI is held. Pick one under Who can help.`,
    );
  }
  if (!(await roomFor(run.ctx, run.scope)))
    return fail('Today’s money for ideas, or the AI limit, is used up. Stop here.');
  run.handOffsLeft -= 1;

  const nextChain = [...chain, helper];
  const onward = handOffCandidates(
    run.catalog,
    nextChain.map((c) => c.id),
    here.running,
    here.aiOn,
  );
  const canHandOn = run.handOffsLeft > 0 && onward.length > 0;
  const tools = brainTools(run.registry, run.catalog, helper);
  const byName = new Map(tools.map((t) => [t.def.name, t]));
  const nested: HandOffRecord[] = [];
  let handedBack: z.output<typeof handBackInput> | null = null;

  const execute = async (call: AiToolCall): Promise<ToolLoopAnswer> => {
    const over = overCalls(run);
    if (over) return over;
    try {
      if (call.name === HAND_BACK) {
        if (handedBack)
          return { content: { error: 'You’ve handed back already.' }, isError: true, stop: true };
        const back = handBackInput.safeParse(call.arguments);
        if (!back.success) return invalid(back.error);
        handedBack = back.data;
        return { content: { handed_back: true }, stop: true };
      }
      if (call.name === HAND_OFF && canHandOn) {
        const r = await handOff(run, nextChain, call.arguments);
        if (r.record) nested.push(r.record);
        return r.answer;
      }
      const tool = byName.get(call.name);
      if (!tool)
        return { content: { error: `There’s no tool called ${call.name}.` }, isError: true };
      return await runBrainTool(run, helper, tool, call.arguments, asker);
    } catch (e) {
      if (!(e instanceof HfosError))
        run.ctx.log.warn({ err: e, tool: call.name, addon: helper.id }, 'a hand-off’s tool failed');
      return { content: toolErrorContent(e), isError: true };
    }
  };

  let stoppedBy: string;
  try {
    const context = await handOffContext(run, helper, canHandOn ? onward : []);
    const result = await runToolLoop({
      provider: run.provider,
      system: handOffSystem(helper, canHandOn),
      context,
      cacheHour: true,
      messages: [
        {
          role: 'user',
          content: `${asker.name}’s AI asks you: ${ask}\n\nWhat it says you need to know (data): ${about.trim() || 'Nothing more.'}`,
        },
      ],
      tools: [
        ...tools.map((t) => t.def),
        HAND_BACK_DEFINITION,
        ...(canHandOn ? [HAND_OFF_DEFINITION] : []),
      ],
      maxRounds: ADDON_AI.handOffRounds,
      maxTokens: ADDON_AI.maxTokens,
      execute,
      onTurnUsage: chargeTurn(run, helper),
      checkBudget: () => roomFor(run.ctx, run.scope),
    });
    stoppedBy = result.stoppedBy;
  } catch (e) {
    run.ctx.log.error({ err: e, addon: helper.id }, 'a hand-off failed');
    stoppedBy = 'error';
  }
  const back = handedBack as z.output<typeof handBackInput> | null;
  if (!back)
    return fail(
      stoppedBy === 'budget'
        ? `${helper.name}’s AI stopped: today’s money for ideas ran out.`
        : `${helper.name}’s AI didn’t hand anything back.`,
    );
  const sources = mergeIdeaSources(back.sources, ...nested.map((n) => n.sources));
  if (!sources)
    return fail(
      `${helper.name}’s AI read more than an idea can name (${IDEA_SOURCES_MAX} of each kind). Ask for something smaller.`,
    );
  const record: HandOffRecord = {
    id: randomUUID(),
    steps: [
      { addonId: asker.id, did: handOffAskedWords(helper.name, ask) },
      ...nested.flatMap((n) => n.steps),
      { addonId: helper.id, did: handOffDidWords(back.did) },
    ],
    sources,
    made: back.made,
  };
  return {
    answer: { content: { hand_off: record.id, from: helper.name, made: record.made } },
    record,
  };
}

/** `addon_ai.look`: one add-on's AI taking one look in one business. */
export function lookJob(catalog: Catalog, registry: Registry): JobHandler {
  return async (ctx) => {
    const m = ctx.job.addonId ? findAddon(catalog, ctx.job.addonId) : undefined;
    if (!m?.brain) return;
    const scope = tenantOf(ctx.scope);
    const why: AddonAiLookWhy = ctx.job.payload['why'] === 'morning' ? 'morning' : 'event';
    const wokenBy =
      typeof ctx.job.payload['eventType'] === 'string' ? ctx.job.payload['eventType'] : null;

    // Whether it may look now, and its row: running, or skipped and why.
    const provider = ctx.ai.provider;
    const start = await asWorker(ctx.db, scope, async (tx) => {
      let skipped = await whyNot(tx, scope, m);
      if (!skipped && !provider) skipped = 'no_ai';
      const [look] = await rows<{ id: string; started_at: Date }>(
        tx,
        skipped
          ? sql`insert into app.addon_ai_looks (workspace_id, addon_id, why, state, skipped, finished_at)
                values (${scope.workspaceId}::uuid, ${m.id}, ${why}, 'skipped', ${skipped}, now())
                returning id, started_at`
          : sql`insert into app.addon_ai_looks (workspace_id, addon_id, why)
                values (${scope.workspaceId}::uuid, ${m.id}, ${why})
                returning id, started_at`,
      );
      return { skipped, look: look! };
    });
    if (start.skipped || !provider) return;
    const lookId = start.look.id;
    const startedAt = new Date(start.look.started_at);

    const run: LookRun = {
      ctx,
      scope,
      catalog,
      registry,
      provider,
      meta: { correlationId: lookId, causationId: ctx.job.id, channel: 'worker' },
      calls: 0,
      did: 0,
      handOffsLeft: ADDON_AI.handOffsPerIdea,
      usageIds: [],
    };
    const kept: string[] = [];
    /** Hand-offs it made, until an idea takes them. */
    const handOffs = new Map<string, HandOffRecord>();
    let error: string | null = null;
    let failed = false;
    try {
      if (!(await roomFor(ctx, scope))) {
        await finish(ctx, scope, lookId, { skipped: 'no_room' });
        return;
      }
      const actor = addonActor(scope, m);
      const { context, helpers } = await lookContext(run, m, { why, wokenBy, startedAt });
      const canHandOff = helpers.length > 0;
      const tools = brainTools(registry, catalog, m);
      const ideaInput = leaveIdeaInput(m, canHandOff);
      const definitions: AiToolDefinition[] = [
        ...tools.map((t) => t.def),
        leaveIdeaDefinition(registry, catalog, m, canHandOff),
        ...(canHandOff ? [HAND_OFF_DEFINITION] : []),
      ];
      const byName = new Map(tools.map((t) => [t.def.name, t]));

      const leaveIdea = async (args: Record<string, unknown>): Promise<ToolLoopAnswer> => {
        if (kept.length >= ADDON_AI.ideasPerLook)
          return {
            content: { error: `You’ve left ${ADDON_AI.ideasPerLook} ideas, the most a look may.` },
            isError: true,
          };
        const parsed = ideaInput.safeParse(args);
        if (!parsed.success) return invalid(parsed.error);
        const a = parsed.data as z.output<typeof ideaInput> & {
          action?: { name: string; input: Record<string, unknown>; what: string } | null;
          hand_offs?: string[];
        };
        const behind: HandOffRecord[] = [];
        for (const id of new Set(a.hand_offs ?? [])) {
          const h = handOffs.get(id);
          if (!h)
            return {
              content: {
                error: `There’s no hand-off ${id} waiting: use the ids hand_off gave you, each in one idea.`,
              },
              isError: true,
            };
          behind.push(h);
        }
        const sources = mergeIdeaSources(a.sources, ...behind.map((h) => h.sources));
        if (!sources)
          return {
            content: {
              error: `An idea names at most ${IDEA_SOURCES_MAX} of each kind of source. Leave a narrower idea.`,
            },
            isError: true,
          };
        const { output } = await executeCommand(
          ctx.db,
          requireCommand(registry, 'addon_idea.keep'),
          {
            workspaceId: scope.workspaceId,
            title: a.title,
            words: a.words,
            sources,
            steps: behind.flatMap((h) => h.steps),
            action: a.action
              ? { name: a.action.name, input: withoutScope(a.action.input), what: a.action.what }
              : null,
            urgent: a.urgent,
            likeKey: a.like_key,
          },
          actor,
          run.meta,
        );
        const out = output as { ideaId: string | null; why: 'kept' | 'repeat' };
        if (!out.ideaId)
          return {
            content: {
              kept: false,
              why: 'One like it is still waiting, or was answered in the last month.',
            },
          };
        kept.push(out.ideaId);
        for (const h of behind) handOffs.delete(h.id);
        return { content: { kept: true } };
      };

      const execute = async (call: AiToolCall): Promise<ToolLoopAnswer> => {
        const over = overCalls(run);
        if (over) return over;
        try {
          if (call.name === LEAVE_IDEA) return await leaveIdea(call.arguments);
          if (call.name === HAND_OFF && canHandOff) {
            const r = await handOff(run, [m], call.arguments);
            if (r.record) handOffs.set(r.record.id, r.record);
            return r.answer;
          }
          const tool = byName.get(call.name);
          if (!tool)
            return { content: { error: `There’s no tool called ${call.name}.` }, isError: true };
          return await runBrainTool(run, m, tool, call.arguments, null);
        } catch (e) {
          if (!(e instanceof HfosError))
            ctx.log.warn({ err: e, tool: call.name }, 'an add-on AI’s tool failed');
          return { content: toolErrorContent(e), isError: true };
        }
      };

      const result = await runToolLoop({
        provider,
        system: brainSystem(m, m.brain.suggests.length > 0, canHandOff),
        context,
        cacheHour: true,
        messages: [{ role: 'user', content: 'Take your look.' }],
        tools: definitions,
        maxRounds: ADDON_AI.maxRounds,
        maxTokens: ADDON_AI.maxTokens,
        execute,
        onTurnUsage: chargeTurn(run, m),
        checkBudget: () => roomFor(ctx, scope),
      });
      if (result.stoppedBy === 'error' || result.stoppedBy === 'aborted') {
        failed = true;
        error =
          result.error instanceof Error ? result.error.message : 'The AI couldn’t finish its look.';
      } else if (result.stoppedBy === 'budget')
        error = 'Stopped: today’s money for ideas, or the AI limit, ran out.';
      else if (result.stoppedBy === 'max_rounds')
        error = 'Stopped at the most rounds a look takes.';
    } catch (e) {
      failed = true;
      error = e instanceof Error ? e.message : String(e);
      ctx.log.error({ err: e, addon: m.id }, 'an add-on AI’s look failed');
    }
    await finish(ctx, scope, lookId, {
      failed,
      error,
      calls: run.calls,
      did: run.did,
      kept,
      usageIds: run.usageIds,
      changedThrough: startedAt,
    });
  };
}

/** The look's row brought to how it ended, with what it cost; each idea it left carries its share. */
async function finish(
  ctx: JobContext,
  scope: TenantScope,
  lookId: string,
  end:
    | { readonly skipped: AddonAiSkipped }
    | {
        readonly failed: boolean;
        readonly error: string | null;
        readonly calls: number;
        readonly did: number;
        readonly kept: readonly string[];
        readonly usageIds: readonly string[];
        readonly changedThrough: Date;
      },
): Promise<void> {
  await asWorker(ctx.db, scope, async (tx) => {
    if ('skipped' in end) {
      await tx.execute(
        sql`update app.addon_ai_looks set state = 'skipped', skipped = ${end.skipped}, finished_at = now()
            where id = ${lookId}::uuid`,
      );
      return;
    }
    const [priced] = await rows<{ cents: string | number }>(
      tx,
      sql`select private.ai_usage_cents(${uuidArray([...end.usageIds])}) as cents`,
    );
    const cents = Number(priced?.cents ?? 0);
    await tx.execute(
      sql`update app.addon_ai_looks set
            state = ${end.failed ? 'failed' : 'done'}, error = ${end.error ? end.error.slice(0, 2000) : null},
            tool_calls = ${Math.min(end.calls, 1000)}, did = ${Math.min(end.did, 1000)}, ideas = ${end.kept.length},
            cost_cents = ${cents}, changed_through = ${end.failed ? null : end.changedThrough.toISOString()}::timestamptz,
            finished_at = now()
          where id = ${lookId}::uuid`,
    );
    if (end.kept.length && cents > 0)
      await tx.execute(
        sql`update app.addon_ideas set cost_cents = ${cents / end.kept.length}
            where id = any (${uuidArray([...end.kept])})`,
      );
  });
}

/** The arguments without the business's ids: the look puts its own on, last. */
export function withoutScope(args: Record<string, unknown>): Record<string, unknown> {
  const { workspaceId: _w, organizationId: _o, ...rest } = args;
  return rest;
}

function requireCommand(registry: Registry, name: string): CommandDef {
  const cmd = registry.command(name);
  if (!cmd) throw new Error(`${name} isn’t registered`);
  return cmd;
}

export const localTimeWords = (at: Date, timeZone: string) =>
  new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(at);

/** `owner`'s brief as `reader`'s AI reads it, in one line, or null when it can't be read. */
async function readBrief(
  run: LookRun,
  reader: AddonManifest,
  owner: AddonManifest,
): Promise<string | null> {
  try {
    const found = brainOperation(
      run.registry,
      run.catalog,
      reader,
      'query',
      briefQueryName(owner.id),
    );
    if (!found) return null;
    const meta = found.owner === 'shared' ? { ...run.meta, askedBy: addonRef(reader) } : run.meta;
    const out = (await executeQuery(
      run.ctx.db,
      found.op,
      { workspaceId: run.scope.workspaceId },
      addonActor(run.scope, reader),
      meta,
    )) as { lines?: unknown };
    const lines = Array.isArray(out?.lines) ? out.lines.filter((l) => typeof l === 'string') : [];
    return cut(lines.join(' · ') || 'Nothing to say yet.', ADDON_AI.briefChars);
  } catch (e) {
    run.ctx.log.warn(
      { err: e, addon: reader.id, brief: owner.id },
      'an add-on AI couldn’t read a brief',
    );
    return null;
  }
}

/** What an AI that's asked for help reads: the business, the time, its own brief and who it may pass work on to. */
async function handOffContext(
  run: LookRun,
  helper: AddonManifest,
  onward: readonly AddonManifest[],
): Promise<string> {
  const [ws] = await asWorker(run.ctx.db, run.scope, (tx) =>
    rows<{ name: string; timezone: string | null }>(
      tx,
      sql`select name, timezone from app.workspaces where id = ${run.scope.workspaceId}::uuid`,
    ),
  );
  return handOffBrainContext({
    business: ws?.name ?? 'This business',
    localTime: localTimeWords(new Date(), ws?.timezone || 'UTC'),
    ownBrief: await readBrief(run, helper, helper),
    helpers: onward.map(helperLine),
  });
}

const helperLine = (o: AddonManifest) => ({ id: o.id, name: o.name, job: o.brain!.job });

/**
 * What changes each look: the time, why, what changed since its last look, the briefs, who it may hand work to and
 * its recent ideas.
 */
async function lookContext(
  run: LookRun,
  m: AddonManifest,
  input: {
    readonly why: AddonAiLookWhy;
    readonly wokenBy: string | null;
    readonly startedAt: Date;
  },
): Promise<{ context: string; helpers: AddonManifest[] }> {
  const { ctx, scope, catalog } = run;
  const types = changedTypes(m);
  const facts = await asWorker(ctx.db, scope, async (tx) => {
    const [ws] = await rows<{ name: string; timezone: string | null; since: Date | null }>(
      tx,
      sql`select w.name, w.timezone,
            (select max(l.changed_through) from app.addon_ai_looks l
              where l.workspace_id = w.id and l.addon_id = ${m.id} and l.state = 'done') as since
          from app.workspaces w where w.id = ${scope.workspaceId}::uuid`,
    );
    const floor = new Date(input.startedAt.getTime() - ADDON_AI.firstLookDays * DAY_MS);
    const since = ws?.since && new Date(ws.since) > floor ? new Date(ws.since) : floor;
    const events = await rows<{
      event_type: string;
      entity_type: string;
      entity_id: string | null;
      payload: Record<string, unknown> | null;
      created_at: Date;
      addon_id: string | null;
    }>(
      tx,
      sql`select e.event_type, e.entity_type, e.entity_id, e.payload, e.created_at, e.addon_id
          from app.events e
          where e.workspace_id = ${scope.workspaceId}::uuid
            and e.created_at > ${since.toISOString()}::timestamptz
            and e.created_at <= ${input.startedAt.toISOString()}::timestamptz
            and e.event_type = any (${`{${types.join(',')}}`}::text[])
            -- What it did itself, in its own looks or when another AI handed it work, it knows.
            and not exists (select 1 from app.addon_ai_looks l
                            where l.id = e.correlation_id and (l.addon_id = ${m.id} or e.addon_id = ${m.id}))
          order by e.created_at desc
          limit 200`,
    );
    const recent = await rows<{
      title: string;
      like_key: string | null;
      state: string;
      created_at: Date;
    }>(
      tx,
      sql`select title, like_key, state, created_at from app.addon_ideas
          where workspace_id = ${scope.workspaceId}::uuid and addon_id = ${m.id}
            and created_at > now() - make_interval(days => ${ADDON_AI.answeredDaysShown})
          order by created_at desc
          limit 40`,
    );
    const running = await rows<{ addon_id: string }>(
      tx,
      sql`select unnest(private.active_addons(${scope.workspaceId}::uuid)) as addon_id`,
    );
    return {
      ws,
      since,
      events,
      recent,
      running: running.map((r) => r.addon_id),
      aiOn: await loadAiOn(tx),
    };
  });

  const now = input.startedAt.getTime();
  const changed: ChangedEvent[] = facts.events.map((e) => ({
    eventType: e.event_type,
    entityType: e.entity_type,
    entityId: e.entity_id,
    payload: e.payload ?? {},
    createdAt: new Date(e.created_at),
    addonId: e.addon_id,
  }));
  const tz = facts.ws?.timezone || 'UTC';

  const others = catalog.filter((o) => o.id !== m.id && facts.running.includes(o.id));
  const [ownBrief, ...otherBriefs] = await Promise.all([
    readBrief(run, m, m),
    ...others.map((o) => readBrief(run, m, o)),
  ]);
  const helpers = handOffCandidates(catalog, [m.id], facts.running, facts.aiOn);

  const recent: RecentIdea[] = facts.recent.map((r) => ({
    title: r.title,
    likeKey: r.like_key,
    state: r.state,
    createdAt: new Date(r.created_at),
  }));
  const context = brainContext({
    business: facts.ws?.name ?? 'This business',
    localTime: localTimeWords(input.startedAt, tz),
    why: input.why,
    wokenBy: input.wokenBy,
    changed: changedLines(changed, catalog, now).map((l) => l.line),
    since: new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(facts.since),
    ownBrief,
    otherBriefs: others.flatMap((o, i) => {
      const brief = otherBriefs[i];
      return brief ? [{ name: o.name, brief }] : [];
    }),
    helpers: helpers.map(helperLine),
    recent,
  });
  return { context, helpers };
}
