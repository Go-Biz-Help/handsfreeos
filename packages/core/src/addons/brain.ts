/**
 * Each add-on's own AI (HANDSFREEOS_ADDON_TEAMWORK_IMPLEMENTATION_PLAN.md, round 3): what it may read and do, the
 * limits it works under, and the short list of what changed since its last look. Core's worker runs every one the same
 * way (apps/worker/src/addons/brain.ts): an add-on writes words in its manifest (`brain`), never a loop.
 *
 * - **What it may use** is named in its `brain`, and `addonBrainIssues` holds each name to the plan's rules: look-ups
 *   the system may run; work alone only at risk 0–1 (a task, a note, a draft); Yes buttons only at risk 2–3, and only
 *   its own commands or another add-on's `takesAsks`. Another add-on's operations only through what it shares. Its own
 *   look-ups need no narrower permission than its brief's, since everyone who may read that sees its ideas (round 6).
 * - **What changed since its last look** (the owner, 2026-12-04) is written by code from the business's events, one
 *   plain line each (`changedLine`), with the customer, record or conversation each is about, so an idea made from one
 *   can name it among its sources. No AI writes it and no AI sends another one anything.
 * - **Staff hold every add-on's AI** until they turn it on on Admin → Add-on prices (`platform.addon_ai_switches`),
 *   so nothing half-built reaches a business (the plan's round 7).
 * - **Hand-offs** (round 4): during a look an AI may ask another add-on's AI for one piece of work. That AI works with
 *   its own `reads` and `doesAlone`, hands back what it made, and the idea it goes into shows each step. At most
 *   three in a look, never back to an AI already asked along the way, and only to an add-on that's on in the business
 *   with its AI on (`handOffCandidates`).
 * - **Asked by a person** (round 5): Ask HandsFreeOS may ask an add-on's AI a question for the person it's helping
 *   (`ask_addon_ai`). That AI answers from its brief and its `reads`, run as that person, with their permissions and
 *   what they may see, and never changes anything. Only an AI another could hand work to, and only when the person
 *   may read the add-on's brief (`askableAddonAis`).
 */
import type { Registry } from '../kernel/registry';
import type { CommandDef, QueryDef } from '../kernel/types';
import { modelInput } from './ai';
import type { Catalog } from './graph';
import { IDEA_LIMITS } from './ideas';
import type { AddonManifest } from './manifest';
import type { AddonServerModule } from './server';
import { briefQueryName, sharedOperation } from './together';

/** How looks run: the plan's starting numbers beside IDEA_LIMITS, in one place so they're easy to change. */
export const ADDON_AI = {
  /** Events this close together make one look: ten new contacts are one look, not ten. */
  gatherMinutes: 10,
  /** The morning look, where the business is: before the 7 AM summary. */
  morningAt: '06:30',
  /** How far back the first look in a business (or one after a week away) reads what changed. */
  firstLookDays: 7,
  /** Lines of what changed since its last look, newest first. */
  changedLinesMax: 30,
  /** Rounds of tool calls in one look (each round may hold several calls; IDEA_LIMITS caps the calls). */
  maxRounds: 12,
  /** Per model call. */
  maxTokens: 4000,
  /** The most of a tool's answer the AI reads back, in characters. */
  answerChars: 6000,
  /** Rounds of tool calls in one hand-off: one piece of work, so fewer than a look. */
  handOffRounds: 6,
  /** What a hand-off asks for, in characters: one sentence. */
  askChars: 300,
  /** What the AI asked needs to know, in characters. */
  aboutChars: 1500,
  /** What a hand-off hands back, in characters. */
  madeChars: 2000,
  /** Rounds of tool calls when Ask HandsFreeOS asks an AI a question for a person (round 5). */
  askedRounds: 6,
  /** Tool calls when it's asked a question: a question is smaller than a look. */
  askedToolCalls: 12,
  /** The most of its answer Ask HandsFreeOS reads, in characters. */
  replyChars: 4000,
  ...IDEA_LIMITS,
} as const;

/** Core's jobs for add-ons' AIs: one look per add-on per business at a time, and each business's morning. */
export const ADDON_AI_JOBS = {
  /** One add-on's AI taking a look in one business (queued with scheduleAddonJob, so turning it off cancels it). */
  look: 'addon_ai.look',
  /** One business's morning: a look for each add-on whose AI runs there. */
  morning: 'addon_ai.morning',
  /** One urgent idea, pushed to the phones of those who may see it, while the business is open (round 6). */
  push: 'addon_ai.push',
} as const;

/** One look waiting per add-on per business: events while it waits join it. */
export const addonAiLookKey = (addonId: string): string => `ai-look:${addonId}`;
export const addonAiMorningKey = (workspaceId: string): string => `ai-morning:${workspaceId}`;
/** One push per urgent idea. */
export const addonIdeaPushKey = (ideaId: string): string => `idea-push:${ideaId}`;

/** Why a look ran, or why it didn't. */
export const ADDON_AI_LOOK_WHY = ['event', 'morning'] as const;
export type AddonAiLookWhy = (typeof ADDON_AI_LOOK_WHY)[number];
export const ADDON_AI_LOOK_STATES = ['running', 'done', 'failed', 'skipped'] as const;
export type AddonAiLookState = (typeof ADDON_AI_LOOK_STATES)[number];
/** Why a look was skipped, kept on its row so staff can see it. */
export const ADDON_AI_SKIPPED = [
  // Staff hold its AI, or the business turned its ideas off, since the look was queued.
  'held',
  'ideas_off',
  // Its 12 looks for the day are used.
  'looks_used',
  // Today's $1 for ideas, or the business's whole daily AI limit or balance, is used up.
  'ideas_paused',
  'no_room',
  // No AI is set up here (local, without a key).
  'no_ai',
] as const;
export type AddonAiSkipped = (typeof ADDON_AI_SKIPPED)[number];

// ---------- what a brain may name ----------

/** Whose an operation in a brain is. */
export type BrainOwner = 'own' | 'shared' | 'core';

/** One name in a brain, found: the operation, and whose it is. */
export interface BrainOperation<Op extends QueryDef | CommandDef> {
  readonly op: Op;
  readonly owner: BrainOwner;
}

/**
 * A name in `m`'s brain as the operation it runs: one of `m`'s own, one another add-on shares with it (`shares` for a
 * query, `takesAsks` for a command), or one of core's. Null when it's none of those.
 */
export function brainOperation(
  registry: Pick<Registry, 'query' | 'command'>,
  catalog: Catalog,
  m: AddonManifest,
  kind: 'query',
  name: string,
): BrainOperation<QueryDef> | null;
export function brainOperation(
  registry: Pick<Registry, 'query' | 'command'>,
  catalog: Catalog,
  m: AddonManifest,
  kind: 'command',
  name: string,
): BrainOperation<CommandDef> | null;
export function brainOperation(
  registry: Pick<Registry, 'query' | 'command'>,
  catalog: Catalog,
  m: AddonManifest,
  kind: 'query' | 'command',
  name: string,
): BrainOperation<QueryDef | CommandDef> | null {
  const op = kind === 'query' ? registry.query(name) : registry.command(name);
  if (!op) return null;
  if (!op.addon) return { op, owner: 'core' };
  if (op.addon.id === m.id) return { op, owner: 'own' };
  try {
    return kind === 'query'
      ? { op: sharedOperation(registry, catalog, m, 'query', name), owner: 'shared' }
      : { op: sharedOperation(registry, catalog, m, 'command', name), owner: 'shared' };
  } catch {
    return null;
  }
}

const actorsOf = (op: QueryDef | CommandDef) => op.actors ?? ['human'];

/**
 * Everything wrong with the add-ons' AIs (test/addons/brain.test.ts runs it on the real ones):
 *
 * - it wakes on events something emits;
 * - it reads look-ups the system may run in one business: its own, another add-on's shared ones, or core's;
 * - it does alone only commands of risk 0 or 1 the system may run in one business (a task, a note, a draft), its own,
 *   another add-on's `takesAsks`, or core's, and never one the Assistant may not run;
 * - its Yes buttons are commands of risk 2 or 3 a person runs, its own or another add-on's `takesAsks`;
 * - it shares a brief, so people (and other AIs) can see what it's about, and its ideas have someone to show to.
 */
export function addonBrainIssues(
  registry: Pick<Registry, 'query' | 'command' | 'commands'>,
  catalog: Catalog,
  modules: readonly AddonServerModule[] = [],
): string[] {
  const issues: string[] = [];
  const emitted = new Set(registry.commands.flatMap((c) => c.emits));
  const never = new Set(modules.flatMap((x) => Object.keys(x.notForTheAssistant ?? {})));
  for (const m of catalog) {
    const b = m.brain;
    if (!b) continue;
    const brief = registry.query(briefQueryName(m.id));
    if (!brief) issues.push(`${m.id} has an AI but shares no brief: write ${briefQueryName(m.id)}`);
    for (const e of b.wakesOn)
      if (!emitted.has(e)) issues.push(`${m.id}'s AI wakes on ${e}, which nothing emits`);
    for (const name of b.reads) {
      const found = brainOperation(registry, catalog, m, 'query', name);
      if (!found) {
        issues.push(
          `${m.id}'s AI reads ${name}, which isn't its own, shared with it, or core's look-up`,
        );
        continue;
      }
      const actors = actorsOf(found.op);
      if (!actors.includes('system'))
        issues.push(`${m.id}'s AI reads ${name}, which the system can't run`);
      // Its ideas show to everyone who may read its brief: what it reads of its own needs nothing narrower.
      if (
        found.owner === 'own' &&
        brief &&
        found.op.permission &&
        found.op.permission !== brief.permission
      )
        issues.push(
          `${m.id}'s AI reads ${name}, which needs ${found.op.permission}: its ideas show to everyone with ${brief.permission ?? 'access'}, so it reads only what they may`,
        );
      if (!modelInput(found.op.input))
        issues.push(`${m.id}'s AI reads ${name}, which doesn't take one business's workspaceId`);
    }
    for (const name of b.doesAlone) {
      const found = brainOperation(registry, catalog, m, 'command', name);
      if (!found) {
        issues.push(
          `${m.id}'s AI does ${name}, which isn't its own, asked of another add-on, or core's command`,
        );
        continue;
      }
      if (found.op.risk > 1)
        issues.push(`${m.id}'s AI does ${name} alone, but it's risk ${found.op.risk}: suggest it`);
      if (!actorsOf(found.op).includes('system'))
        issues.push(`${m.id}'s AI does ${name}, which the system can't run`);
      if (!modelInput(found.op.input))
        issues.push(`${m.id}'s AI does ${name}, which doesn't take one business's workspaceId`);
      if (never.has(name))
        issues.push(`${name} is never the Assistant's to run, so no AI does it alone either`);
    }
    for (const name of b.suggests) {
      const found = brainOperation(registry, catalog, m, 'command', name);
      if (!found || found.owner === 'core') {
        issues.push(
          `${m.id}'s AI suggests ${name}, which isn't its own command or one another add-on takes asks for`,
        );
        continue;
      }
      if (found.op.risk < 2 || found.op.risk > 3)
        issues.push(
          `${m.id}'s AI suggests ${name}, which is risk ${found.op.risk}: only risk 2–3 waits for a Yes`,
        );
      if (!actorsOf(found.op).includes('human'))
        issues.push(`${m.id}'s AI suggests ${name}, which a person can't run`);
      if (never.has(name))
        issues.push(`${name} is never the Assistant's to run, so no AI suggests it either`);
    }
  }
  return issues;
}

/** An operation as one of the look's tools: `read_…` for a look-up, `do_…` for work, dots as underscores. */
export const brainToolName = (kind: 'read' | 'do', name: string): string =>
  `${kind}_${name.replace(/[^a-zA-Z0-9_]/g, '_')}`.slice(0, 64);

// ---------- what changed since its last look ----------

/**
 * Core's own events every AI hears about, whatever it wakes on: the moments a business would tell its whole team.
 * Each one's words lead its line.
 */
export const CORE_NOTABLE_EVENTS: Readonly<Record<string, string>> = {
  'person.created': 'New contact',
  'lead.created': 'New lead',
  'appointment.booked': 'Appointment booked',
  'estimate.accepted': 'Estimate accepted',
  'invoice.paid': 'Invoice paid',
  'form.submitted': 'Form filled in',
  'call.missed': 'Missed call',
};

/** One event, as the look reads it from app.events. */
export interface ChangedEvent {
  readonly eventType: string;
  readonly entityType: string;
  readonly entityId: string | null;
  readonly payload: Record<string, unknown>;
  readonly createdAt: Date;
  /** The add-on that caused it, when one did. */
  readonly addonId: string | null;
}

/** What an idea made from a line counts among its sources. */
export interface ChangedAbout {
  readonly records: readonly string[];
  readonly people: readonly string[];
  readonly conversations: readonly string[];
}

/** One line of what changed, and what it's about. */
export interface ChangedLine {
  readonly line: string;
  readonly about: ChangedAbout;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isId = (v: unknown): v is string => typeof v === 'string' && UUID.test(v);
const ids = (v: unknown): string[] => (Array.isArray(v) ? v.filter(isId) : isId(v) ? [v] : []);

/** The first short words an event's payload names it by: a name, a title, a number. */
function nameOf(p: Record<string, unknown>): string | null {
  for (const key of ['name', 'title', 'label', 'subject', 'displayName']) {
    const v = p[key];
    if (typeof v === 'string' && v.trim()) {
      const t = v.trim().replace(/\s+/g, ' ');
      return t.length > 80 ? `${t.slice(0, 79)}…` : t;
    }
  }
  const n = p['number'];
  if (typeof n === 'string' || typeof n === 'number') return `#${n}`;
  return null;
}

/** How long ago, shortly: "just now", "12 min ago", "3 h ago", "2 days ago". */
export function agoWords(at: number, now: number): string {
  const min = Math.max(0, Math.round((now - at) / 60_000));
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 36) return `${h} h ago`;
  const d = Math.round(h / 24);
  return `${d} day${d === 1 ? '' : 's'} ago`;
}

/** "realestate.listing_added" → "listing added"; "task.created" → "task created". */
function eventWords(type: string, addonId: string | null): string {
  const rest = addonId && type.startsWith(`${addonId}.`) ? type.slice(addonId.length + 1) : type;
  return rest.replace(/[._]+/g, ' ').trim();
}

/** What an event is about: the customer, record or conversation it names, by its entity and its payload. */
export function changedAbout(
  e: Pick<ChangedEvent, 'entityType' | 'entityId' | 'payload'>,
): ChangedAbout {
  const p = e.payload;
  const people = new Set<string>();
  const records = new Set<string>();
  const conversations = new Set<string>();
  if (isId(e.entityId)) {
    if (e.entityType === 'person') people.add(e.entityId);
    else if (e.entityType === 'conversation') conversations.add(e.entityId);
    else if (e.entityType === 'custom_record' || e.entityType === 'record') records.add(e.entityId);
  }
  for (const [key, v] of Object.entries(p)) {
    if (key === 'personId' || key === 'personIds' || key === 'customerId')
      ids(v).forEach((x) => people.add(x));
    else if (key === 'recordId' || key === 'recordIds' || /RecordId$/.test(key))
      ids(v).forEach((x) => records.add(x));
    else if (key === 'conversationId') ids(v).forEach((x) => conversations.add(x));
  }
  return { records: [...records], people: [...people], conversations: [...conversations] };
}

/**
 * One event as a line of what changed: when, who it's from (an add-on's name, for an add-on's event), what happened,
 * what it's called, and the ids of what it's about, for the AI to name among an idea's sources. Null for an event with
 * nothing to say (no words for its type).
 */
export function changedLine(e: ChangedEvent, catalog: Catalog, now: number): ChangedLine | null {
  const addon = e.addonId ? catalog.find((m) => m.id === e.addonId) : undefined;
  const own = addon && e.eventType.startsWith(`${addon.id}.`);
  const said = CORE_NOTABLE_EVENTS[e.eventType] ?? eventWords(e.eventType, own ? addon.id : null);
  if (!said) return null;
  const what = said.charAt(0).toUpperCase() + said.slice(1);
  const name = nameOf(e.payload);
  const about = changedAbout(e);
  const refs = [
    ...about.people.map((x) => `person ${x}`),
    ...about.records.map((x) => `record ${x}`),
    ...about.conversations.map((x) => `conversation ${x}`),
  ];
  const line = [
    agoWords(e.createdAt.getTime(), now),
    ' · ',
    own ? `${addon.name}: ` : '',
    what,
    name ? `: ${name}` : '',
    refs.length ? ` [${refs.join(', ')}]` : '',
  ].join('');
  return { line, about };
}

/** The lines of what changed, newest first, at most `ADDON_AI.changedLinesMax`. */
export function changedLines(
  list: readonly ChangedEvent[],
  catalog: Catalog,
  now: number,
): ChangedLine[] {
  const out: ChangedLine[] = [];
  for (const e of [...list].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())) {
    const l = changedLine(e, catalog, now);
    if (l) out.push(l);
    if (out.length >= ADDON_AI.changedLinesMax) break;
  }
  return out;
}

/** The event types a look of `m`'s reads what changed from: what it wakes on, and core's notable ones. */
export const changedTypes = (m: Pick<AddonManifest, 'brain'>): string[] => [
  ...new Set([...(m.brain?.wakesOn ?? []), ...Object.keys(CORE_NOTABLE_EVENTS)]),
];

// ---------- hand-offs ----------

/**
 * The add-ons whose AI another may hand work to in a business (round 4): built, with an AI, on there (`running`), its
 * AI turned on by staff (`aiOn`), and not already asked along the way (`chain`, the asker first). An add-on's ideas
 * switch doesn't stop it: the switch stops its own looks, not its help. In the catalogue's order.
 */
export function handOffCandidates(
  catalog: Catalog,
  chain: readonly string[],
  running: Iterable<string>,
  aiOn: ReadonlySet<string>,
): AddonManifest[] {
  const here = new Set(running);
  return catalog.filter(
    (o) =>
      !!o.brain &&
      o.catalog.status !== 'planned' &&
      here.has(o.id) &&
      aiOn.has(o.id) &&
      !chain.includes(o.id),
  );
}

/**
 * The add-on AIs a person may ask through Ask HandsFreeOS (round 5): those another AI could hand work to (built, with
 * an AI, on in the business, its AI turned on by staff), whose brief the person may read. What it answers is read as
 * them, so someone who can't see an add-on can't ask its AI either. In the catalogue's order.
 */
export function askableAddonAis(
  registry: Pick<Registry, 'query'>,
  catalog: Catalog,
  running: Iterable<string>,
  aiOn: ReadonlySet<string>,
  permissions: readonly string[],
): AddonManifest[] {
  const may = new Set(permissions);
  return handOffCandidates(catalog, [], running, aiOn).filter((m) => {
    const brief = registry.query(briefQueryName(m.id));
    return !!brief && (!brief.permission || may.has(brief.permission));
  });
}

const cutTo = (text: string, max: number): string => {
  const t = text.replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
};

/** The asking step of a hand-off, as an idea shows it: "Asked Design Studio’s AI: …" (300 characters at most). */
export const handOffAskedWords = (helperName: string, ask: string): string =>
  cutTo(`Asked ${helperName}’s AI: ${ask}`, 300);

/** The step an AI that was asked writes when it hands back (300 characters at most). */
export const handOffDidWords = (did: string): string => cutTo(did, 300);

/** An idea's sources: every record, customer and conversation behind it. */
export interface IdeaSources {
  readonly records: readonly string[];
  readonly people: readonly string[];
  readonly conversations: readonly string[];
}

/** The most of each kind an idea keeps (addon_idea.keep's own limit). */
export const IDEA_SOURCES_MAX = 50;

/**
 * Sources put together, each id once. Null when a kind runs past what an idea keeps: dropping one would show the idea
 * to someone who can't see it, so the idea isn't kept that way.
 */
export function mergeIdeaSources(...all: readonly IdeaSources[]): IdeaSources | null {
  const kinds = ['records', 'people', 'conversations'] as const;
  const out = Object.fromEntries(
    kinds.map((k) => [k, [...new Set(all.flatMap((s) => s[k]))]]),
  ) as unknown as IdeaSources;
  return kinds.some((k) => out[k].length > IDEA_SOURCES_MAX) ? null : out;
}
