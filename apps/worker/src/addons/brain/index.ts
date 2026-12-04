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
 * - **Mistakes.** A look that fails is kept as failed and never retried: the next event or morning looks again.
 */
import type { AiToolCall, AiToolDefinition } from '@hfos/ai';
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
  HfosError,
  localDateOf,
  localInstant,
  loadAiOn,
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
  type QueryDef,
  type Registry,
  type RequestMeta,
} from '@hfos/core/server';
import { asWorker, rows, sql, type Tx } from '@hfos/db/client';
import { z } from 'zod';
import { aiBudget, recordAndChargeAi } from '../../ai/budget';
import { runToolLoop, toolErrorContent, type ToolLoopAnswer } from '../../ai/tool-loop';
import type { BusinessPlanner } from '../../attention/jobs';
import type { EventHandler } from '../../handlers/types';
import type { JobContext, JobHandler } from '../../jobs';
import { tenantOf, type TenantScope } from '../../services';
import { addonActor } from '../context';
import { scheduleAddonJob } from '../queue';
import { brainContext, brainSystem, cut, type RecentIdea } from './prompt';

const DAY_MS = 86_400_000;
/** A morning the worker missed by more than this (it was down) is skipped: the next event or morning looks. */
export const ADDON_AI_MORNING_LATE_MS = 4 * 60 * 60_000;
/** How long a look's row is kept. */
const LOOKS_KEPT_DAYS = 90;
/** Morning looks of several add-ons in one business start this far apart. */
const MORNING_SPREAD_MS = 60_000;
const PLAN_CHUNK = 2000;
const LEAVE_IDEA = 'leave_idea';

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
    planMornings,
    jobs: {
      [ADDON_AI_JOBS.look]: lookJob(catalog, registry),
      [ADDON_AI_JOBS.morning]: morning,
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
function answer(result: unknown): ToolLoopAnswer {
  const text = JSON.stringify(result ?? null);
  return {
    content:
      text.length > ADDON_AI.answerChars
        ? { cut: true, start: text.slice(0, ADDON_AI.answerChars) }
        : result,
  };
}

/** One of its operations as a tool. */
interface BrainTool {
  readonly def: AiToolDefinition;
  readonly op: QueryDef | CommandDef;
  readonly kind: 'read' | 'do';
  readonly shared: boolean;
  readonly scopeKeys: readonly string[];
}

function brainTools(registry: Registry, catalog: Catalog, m: AddonManifest): BrainTool[] {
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

/** leave_idea's input, as the model writes it. */
function leaveIdeaInput(m: AddonManifest) {
  const ids = z.array(z.string()).max(50).default([]);
  const suggests = m.brain!.suggests;
  return z.object({
    title: z.string().min(1).max(200).describe('One short line.'),
    words: z
      .string()
      .min(1)
      .max(1000)
      .describe('One or two plain sentences: what you noticed and why it matters.'),
    sources: z
      .object({ records: ids, people: ids, conversations: ids })
      .describe('Every record, customer (person) and conversation you read to have it, by id.'),
    ...(suggests.length
      ? {
          action: z
            .object({
              name: z.enum(suggests as [string, ...string[]]),
              input: z
                .record(z.string(), z.unknown())
                .describe('What that action takes, without the business.'),
              what: z.string().min(1).max(200).describe('The Yes button’s few words.'),
            })
            .nullable()
            .default(null)
            .describe('What Yes runs, as the person who presses it. Null: only something to know.'),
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

    const usageIds: string[] = [];
    const kept: string[] = [];
    let calls = 0;
    let did = 0;
    let error: string | null = null;
    let failed = false;
    try {
      if (!(await roomFor(ctx, scope))) {
        await finish(ctx, scope, lookId, { skipped: 'no_room' });
        return;
      }
      const actor = addonActor(scope, m);
      const meta: RequestMeta = {
        correlationId: lookId,
        causationId: ctx.job.id,
        channel: 'worker',
      };
      const ids = { workspaceId: scope.workspaceId, organizationId: scope.organizationId };
      const context = await lookContext(ctx, scope, catalog, registry, m, {
        why,
        wokenBy,
        startedAt,
        actor,
        meta,
      });
      const tools = brainTools(registry, catalog, m);
      const ideaInput = leaveIdeaInput(m);
      const definitions: AiToolDefinition[] = [
        ...tools.map((t) => t.def),
        {
          name: LEAVE_IDEA,
          description: `Leave an idea for the team, on Home and in ${m.name}’s Ideas list. At most ${ADDON_AI.ideasPerLook} a look; most looks leave none.`,
          inputSchema: toolInputSchema({ input: ideaInput }),
        },
      ];
      const byName = new Map(tools.map((t) => [t.def.name, t]));

      const execute = async (call: AiToolCall): Promise<ToolLoopAnswer> => {
        calls += 1;
        if (calls > ADDON_AI.toolCallsPerLook)
          return {
            content: {
              error: `That’s the ${ADDON_AI.toolCallsPerLook} tool calls a look may make. Stop here.`,
            },
            isError: true,
            stop: true,
          };
        try {
          if (call.name === LEAVE_IDEA) {
            if (kept.length >= ADDON_AI.ideasPerLook)
              return {
                content: {
                  error: `You’ve left ${ADDON_AI.ideasPerLook} ideas, the most a look may.`,
                },
                isError: true,
              };
            const parsed = ideaInput.safeParse(call.arguments);
            if (!parsed.success)
              return {
                content: {
                  error: parsed.error.issues
                    .map((i) => `${i.path.join('.')}: ${i.message}`)
                    .join('; '),
                },
                isError: true,
              };
            const a = parsed.data as z.output<typeof ideaInput> & {
              action?: { name: string; input: Record<string, unknown>; what: string } | null;
            };
            const { output } = await executeCommand(
              ctx.db,
              requireCommand(registry, 'addon_idea.keep'),
              {
                workspaceId: scope.workspaceId,
                title: a.title,
                words: a.words,
                sources: a.sources,
                action: a.action
                  ? {
                      name: a.action.name,
                      input: withoutScope(a.action.input),
                      what: a.action.what,
                    }
                  : null,
                urgent: a.urgent,
                likeKey: a.like_key,
              },
              actor,
              meta,
            );
            const out = output as { ideaId: string | null; why: 'kept' | 'repeat' };
            if (out.ideaId) kept.push(out.ideaId);
            return {
              content:
                out.why === 'kept'
                  ? { kept: true }
                  : {
                      kept: false,
                      why: 'One like it is still waiting, or was answered in the last month.',
                    },
            };
          }
          const tool = byName.get(call.name);
          if (!tool)
            return { content: { error: `There’s no tool called ${call.name}.` }, isError: true };
          const input = {
            ...withoutScope(call.arguments),
            workspaceId: ids.workspaceId,
            ...(tool.scopeKeys.includes('organizationId')
              ? { organizationId: ids.organizationId }
              : {}),
          };
          const asked = tool.shared ? { ...meta, askedBy: addonRef(m) } : meta;
          if (tool.kind === 'read')
            return answer(await executeQuery(ctx.db, tool.op as QueryDef, input, actor, asked));
          const { output } = await executeCommand(
            ctx.db,
            tool.op as CommandDef,
            input,
            actor,
            asked,
          );
          did += 1;
          return answer(output);
        } catch (e) {
          if (!(e instanceof HfosError))
            ctx.log.warn({ err: e, tool: call.name }, 'an add-on AI’s tool failed');
          return { content: toolErrorContent(e), isError: true };
        }
      };

      const result = await runToolLoop({
        provider,
        system: brainSystem(m, m.brain.suggests.length > 0),
        context,
        cacheHour: true,
        messages: [{ role: 'user', content: 'Take your look.' }],
        tools: definitions,
        maxRounds: ADDON_AI.maxRounds,
        maxTokens: ADDON_AI.maxTokens,
        execute,
        onTurnUsage: async (usage) => {
          const id = await recordAndChargeAi(ctx, scope, {
            source: 'ideas',
            addonId: m.id,
            model: provider.model,
            usage,
          });
          if (id) usageIds.push(id);
        },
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
      calls,
      did,
      kept,
      usageIds,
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
function withoutScope(args: Record<string, unknown>): Record<string, unknown> {
  const { workspaceId: _w, organizationId: _o, ...rest } = args;
  return rest;
}

function requireCommand(registry: Registry, name: string): CommandDef {
  const cmd = registry.command(name);
  if (!cmd) throw new Error(`${name} isn’t registered`);
  return cmd;
}

/** What changes each look: the time, why, what changed since its last look, the briefs and its recent ideas. */
async function lookContext(
  ctx: JobContext,
  scope: TenantScope,
  catalog: Catalog,
  registry: Registry,
  m: AddonManifest,
  input: {
    readonly why: AddonAiLookWhy;
    readonly wokenBy: string | null;
    readonly startedAt: Date;
    readonly actor: ReturnType<typeof addonActor>;
    readonly meta: RequestMeta;
  },
): Promise<string> {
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
            -- What its own looks did, it knows.
            and not exists (select 1 from app.addon_ai_looks l where l.id = e.correlation_id and l.addon_id = ${m.id})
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
    return { ws, since, events, recent, running: running.map((r) => r.addon_id) };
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

  const briefOf = async (owner: AddonManifest): Promise<string | null> => {
    try {
      const name = briefQueryName(owner.id);
      const found = brainOperation(registry, catalog, m, 'query', name);
      if (!found) return null;
      const meta = found.owner === 'shared' ? { ...input.meta, askedBy: addonRef(m) } : input.meta;
      const out = (await executeQuery(
        ctx.db,
        found.op,
        { workspaceId: scope.workspaceId },
        input.actor,
        meta,
      )) as { lines?: unknown };
      const lines = Array.isArray(out?.lines) ? out.lines.filter((l) => typeof l === 'string') : [];
      return cut(lines.join(' · ') || 'Nothing to say yet.', ADDON_AI.briefChars);
    } catch (e) {
      ctx.log.warn({ err: e, addon: m.id, brief: owner.id }, 'an add-on AI couldn’t read a brief');
      return null;
    }
  };
  const others = catalog.filter((o) => o.id !== m.id && facts.running.includes(o.id));
  const [ownBrief, ...otherBriefs] = await Promise.all([briefOf(m), ...others.map(briefOf)]);

  const recent: RecentIdea[] = facts.recent.map((r) => ({
    title: r.title,
    likeKey: r.like_key,
    state: r.state,
    createdAt: new Date(r.created_at),
  }));
  return brainContext({
    business: facts.ws?.name ?? 'This business',
    localTime: new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(input.startedAt),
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
    recent,
  });
}
