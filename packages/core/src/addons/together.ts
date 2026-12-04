/**
 * Add-ons working together (HANDSFREEOS_ADDON_TEAMWORK_IMPLEMENTATION_PLAN.md; the owner, 2026-12-04): an add-on reads
 * another's info through the queries that one shares, and asks it for a change through the commands it takes asks
 * for. Both go through the kernel, never another add-on's tables or files, so the owner add-on's rules, permissions,
 * privacy and on-or-off check apply unchanged, and one add-on can still be turned off, uninstalled or deleted without
 * breaking another.
 *
 * - **Reading** (`shares`): `askAddonQuery` runs a shared query inside the caller's own query or command, as the same
 *   person or system, in the same transaction (`executeQueryWithin`). A person needs that add-on's permission, as on
 *   its own screens; the system reads the whole business, as it does for the add-on itself.
 * - **The brief** (`<id>.brief`): every add-on with code shares one, the short "what's going on here now" its peers
 *   (and, later, their AIs) read first. It takes and answers core's own objects below, so any add-on reads any other's
 *   the same way.
 * - **Changing** (`takesAsks`): `askAddonCommand` runs a command the owner add-on takes asks for, inside the caller's
 *   command (`executeCommandWithin`). History names both: `_addon` the owner, `_askedBy` the add-on that asked.
 * - **From the worker**, where an add-on's jobs and subscribers run as the system acting for it: `askAddonQueryAs` and
 *   `askAddonCommandAs`, each in a transaction of its own.
 *
 * Nothing is shared that isn't declared: an operation an add-on doesn't list is refused (`addon_not_shared`), and a
 * turned-off add-on refuses everything as ever (`addon_inactive`).
 */
import type { Db } from '@hfos/db/client';
import { z } from 'zod';
import { HfosError } from '../errors';
import {
  executeCommand,
  executeCommandWithin,
  executeQuery,
  executeQueryWithin,
  type ExecuteResult,
} from '../kernel/execute';
import { boundRegistry, type Registry } from '../kernel/registry';
import type {
  Actor,
  CommandContext,
  CommandDef,
  QueryContext,
  QueryDef,
  RequestMeta,
} from '../kernel/types';
import { ADDON_CATALOG } from './catalog';
import type { Catalog } from './graph';
import type { AddonManifest } from './manifest';
import { addonRef, type AddonServerModule } from './server';
import { countOf } from '../calendar/format';

// ---------- the brief ----------

/** At most this many lines in a brief, each at most BRIEF_LINE_MAX characters: under 4,000 in all. */
export const BRIEF_LINES_MAX = 12;
export const BRIEF_LINE_MAX = 300;

/** What core asks an add-on's brief. Its query takes this very object (`addonTeamworkIssues`). */
export const AddonBriefInput = z.object({ workspaceId: z.uuid() });

/**
 * What an add-on's brief answers: what's going on in it now, most urgent first, in short plain lines another add-on's
 * AI reads as data. Empty when nothing is. Its query answers this very object (`addonTeamworkIssues`).
 */
export const AddonBriefOutput = z.object({
  lines: z.array(z.string().min(1).max(BRIEF_LINE_MAX)).max(BRIEF_LINES_MAX),
});
export type AddonBrief = z.output<typeof AddonBriefOutput>;

/** The name of an add-on's brief. */
export const briefQueryName = (addonId: string): `${string}.brief` => `${addonId}.brief`;

/**
 * A brief's lines, made safe to answer: spaces collapsed, empty ones dropped, each cut to BRIEF_LINE_MAX with an
 * ellipsis, at most BRIEF_LINES_MAX in the order given.
 */
export function briefLines(lines: readonly (string | null | undefined | false)[]): AddonBrief {
  const out: string[] = [];
  for (const line of lines) {
    if (!line) continue;
    const text = line.replace(/\s+/g, ' ').trim();
    if (!text) continue;
    out.push(
      text.length > BRIEF_LINE_MAX ? `${text.slice(0, BRIEF_LINE_MAX - 1).trimEnd()}…` : text,
    );
    if (out.length === BRIEF_LINES_MAX) break;
  }
  return { lines: out };
}

/**
 * The generator's brief until the add-on writes its own (the add-on teamwork plan, round 6): `addonTeamworkIssues`
 * refuses a brief that still answers with it, so a new add-on's tests fail until its brief says something real.
 */
export const unwrittenBrief = async (): Promise<AddonBrief> =>
  briefLines(['Nothing to say yet: this add-on’s brief isn’t written.']);

/** "Dana Reyes", "Dana Reyes and Sam Lee", "Dana Reyes, Sam Lee and 3 more": names in a brief's line. */
export function someNames(names: readonly string[], total = names.length, show = 2): string {
  const shown = names.slice(0, Math.min(show, names.length));
  const more = Math.max(0, total - shown.length);
  if (shown.length === 0) return '';
  if (more === 0)
    return shown.length === 1 ? shown[0]! : `${shown.slice(0, -1).join(', ')} and ${shown.at(-1)!}`;
  return `${shown.join(', ')} and ${more} more`;
}

/** "1 deal", "3 deals": core's own, so a brief counts the way every screen does. */
export { countOf };

// ---------- what an add-on shares ----------

/** The rule a client branches on when an add-on asks another for something that one doesn't share. */
export const ADDON_NOT_SHARED = 'addon_not_shared';

function notShared(owner: { readonly name: string } | undefined, name: string): HfosError {
  return HfosError.forbidden(
    owner
      ? `${owner.name} doesn’t share ${name} with other add-ons. Ask it through what it shares or takes asks for instead.`
      : `${name} isn’t an add-on’s operation, so no add-on can ask for it.`,
    ADDON_NOT_SHARED,
  );
}

/**
 * Another add-on's query or command that `asker` may run: one its owner lists under `shares` (a query) or `takesAsks`
 * (a command). Refused with `addon_not_shared` otherwise, and for anything of core's, which an add-on runs directly.
 * An add-on's own operations it runs itself, never through here.
 */
export function sharedOperation(
  registry: Pick<Registry, 'query' | 'command'>,
  catalog: Catalog,
  asker: Pick<AddonManifest, 'id'>,
  kind: 'query',
  name: string,
): QueryDef;
export function sharedOperation(
  registry: Pick<Registry, 'query' | 'command'>,
  catalog: Catalog,
  asker: Pick<AddonManifest, 'id'>,
  kind: 'command',
  name: string,
): CommandDef;
export function sharedOperation(
  registry: Pick<Registry, 'query' | 'command'>,
  catalog: Catalog,
  asker: Pick<AddonManifest, 'id'>,
  kind: 'query' | 'command',
  name: string,
): QueryDef | CommandDef {
  const op = kind === 'query' ? registry.query(name) : registry.command(name);
  const owner = op?.addon ? catalog.find((m) => m.id === op.addon!.id) : undefined;
  if (!op || !owner) throw notShared(undefined, name);
  if (owner.id === asker.id)
    throw new Error(`${asker.id} runs its own ${name} itself, not through another add-on’s door`);
  const listed = (kind === 'query' ? owner.shares : owner.takesAsks) ?? [];
  if (!listed.some((s) => s.name === name)) throw notShared(owner, name);
  return op;
}

function registryOrThrow(): Registry {
  const registry = boundRegistry();
  if (!registry) throw new Error('Ask another add-on only once @hfos/core/server has loaded.');
  return registry;
}

/**
 * Runs another add-on's shared query from inside one of `asker`'s queries or commands, as the same person or system
 * and in the same transaction. The owner add-on must be on (`addon_inactive`), and a person must hold its permission.
 * What comes back is the owner's to shape: check it with a schema of the asker's own.
 */
export async function askAddonQuery(
  ctx: QueryContext,
  asker: AddonManifest,
  name: string,
  input: unknown,
): Promise<unknown> {
  const query = sharedOperation(registryOrThrow(), ADDON_CATALOG, asker, 'query', name);
  return executeQueryWithin(ctx, query, input);
}

/** Another add-on's brief, from inside one of `asker`'s queries or commands. */
export async function askAddonBrief(
  ctx: QueryContext,
  asker: AddonManifest,
  addonId: string,
): Promise<AddonBrief> {
  const answer = await askAddonQuery(ctx, asker, briefQueryName(addonId), {
    workspaceId: ctx.scope.workspaceId,
  });
  return AddonBriefOutput.parse(answer);
}

/**
 * Asks another add-on to run one of the commands it takes asks for, from inside one of `asker`'s commands, as the same
 * person or system and in the same transaction (a savepoint: a refusal undoes only its own writes). The owner's
 * permission, rules and on-or-off check apply unchanged; its events carry `_askedBy`.
 */
export async function askAddonCommand(
  ctx: CommandContext,
  asker: AddonManifest,
  name: string,
  input: unknown,
): Promise<ExecuteResult<unknown>> {
  const cmd = sharedOperation(registryOrThrow(), ADDON_CATALOG, asker, 'command', name);
  return executeCommandWithin(
    { ...ctx, meta: { ...ctx.meta, askedBy: addonRef(asker) } },
    cmd,
    input,
  );
}

/** askAddonQuery from the worker: its own transaction, as `actor` (the system acting for `asker`). */
export async function askAddonQueryAs(
  db: Db,
  actor: Actor,
  asker: AddonManifest,
  name: string,
  input: unknown,
  meta: RequestMeta,
): Promise<unknown> {
  const query = sharedOperation(registryOrThrow(), ADDON_CATALOG, asker, 'query', name);
  return executeQuery(db, query, input, actor, meta);
}

/** askAddonCommand from the worker: its own transaction, as `actor` (the system acting for `asker`). */
export async function askAddonCommandAs(
  db: Db,
  actor: Actor,
  asker: AddonManifest,
  name: string,
  input: unknown,
  meta: RequestMeta,
): Promise<ExecuteResult<unknown>> {
  const cmd = sharedOperation(registryOrThrow(), ADDON_CATALOG, asker, 'command', name);
  return executeCommand(db, cmd, input, actor, { ...meta, askedBy: addonRef(asker) });
}

// ---------- the rules ----------

/**
 * Everything wrong with what a set of add-on modules share (checked by test/addons/together.test.ts on the real ones):
 *
 * - every add-on shares its brief, which takes and answers core's objects, for people and the system, asks one of its
 *   own permissions, is never a route of the API (`route: false`) and is never a tool of its own;
 * - each shared query is one of its own, which the system may run (an add-on's worker and AI run as the system), and
 *   never a customer's or a visitor's;
 * - each command it takes asks for is one of its own, a person's or the system's, risk 3 at most, never a customer's or
 *   a visitor's, and never one the Assistant may not run (deleting for good, what its extension sends in).
 */
export function addonTeamworkIssues(modules: readonly AddonServerModule[]): string[] {
  const issues: string[] = [];
  for (const { manifest: m, commands = [], queries = [], notForTheAssistant = {} } of modules) {
    const own = new Set(m.permissions.map((p) => p.key));
    const brief = briefQueryName(m.id);
    if (!m.shares?.some((s) => s.name === brief))
      issues.push(`${m.id} shares no brief: write ${brief} and list it under shares`);
    for (const s of m.shares ?? []) {
      const q = queries.find((op) => op.name === s.name);
      if (!q) {
        issues.push(`${m.id} shares ${s.name}, which isn't one of its queries`);
        continue;
      }
      const actors = q.actors ?? ['human'];
      if (!actors.includes('system'))
        issues.push(`${s.name} is shared, so the system runs it too: add 'system' to its actors`);
      if ((q.handler as unknown) === unwrittenBrief)
        issues.push(
          `${s.name} isn’t written yet: say in a few lines what’s going on in ${m.name} now`,
        );
      if (actors.includes('customer') || actors.includes('public'))
        issues.push(`${s.name} is a customer's or a visitor's, so it isn't shared`);
      if (s.name === brief) {
        if (q.input !== AddonBriefInput) issues.push(`${brief} takes core's AddonBriefInput`);
        if (q.output !== AddonBriefOutput) issues.push(`${brief} answers core's AddonBriefOutput`);
        if (!actors.includes('human')) issues.push(`${brief} is for people too`);
        if (!q.permission || !own.has(q.permission))
          issues.push(`${brief} asks one of ${m.id}'s own permissions`);
        if (q.route !== false) issues.push(`${brief} is never a route of the API: route: false`);
        if (q.ai) issues.push(`${brief} isn't a tool of its own`);
      }
    }
    for (const t of m.takesAsks ?? []) {
      const c = commands.find((op) => op.name === t.name);
      if (!c) {
        issues.push(`${m.id} takes asks for ${t.name}, which isn't one of its commands`);
        continue;
      }
      const actors = c.actors ?? ['human'];
      if (!actors.includes('human') && !actors.includes('system'))
        issues.push(`${t.name} takes asks, so a person or the system runs it`);
      if (actors.includes('customer') || actors.includes('public'))
        issues.push(`${t.name} is a customer's or a visitor's, so no add-on asks for it`);
      if (c.risk > 3) issues.push(`${t.name} is risk ${c.risk}, so no add-on asks for it`);
      if (t.name in notForTheAssistant)
        issues.push(`${t.name} is never the Assistant's to run, so no add-on asks for it either`);
    }
  }
  return issues;
}
