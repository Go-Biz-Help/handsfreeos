/**
 * Each add-on's own AI (HANDSFREEOS_ADDON_TEAMWORK_IMPLEMENTATION_PLAN.md, rounds 3 to 6): what a `brain` may name,
 * held to the plan's rules, the plain lines of what changed since its last look, who it may hand work to, which AIs a
 * person may ask through Ask HandsFreeOS, and every built add-on's own (round 6), written, never the generator's. The worker's looks and hand-offs are tested in
 * apps/worker/test/addon-brain.test.ts, and its answers to a person in apps/worker/test/addon-brain-ask.test.ts.
 */
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  ADDON_AI,
  addonBrainIssues,
  agoWords,
  askableAddonAis,
  brainOperation,
  brainToolName,
  changedAbout,
  changedLine,
  changedLines,
  changedTypes,
  CORE_NOTABLE_EVENTS,
  handOffAskedWords,
  handOffCandidates,
  handOffDidWords,
  IDEA_SOURCES_MAX,
  mergeIdeaSources,
} from '../../src/addons/brain';
import {
  defineAddon,
  manifestIssues,
  UNWRITTEN_BRAIN_JOB,
  type AddonBrain,
  type AddonManifest,
} from '../../src/addons/manifest';
import { defineAddonCommand, defineAddonQuery } from '../../src/addons/server';
import {
  addonTeamworkIssues,
  AddonBriefInput,
  AddonBriefOutput,
  briefQueryName,
  unwrittenBrief,
} from '../../src/addons/together';
import { ideaActionCommand } from '../../src/commands/addon-idea';
import type { HfosError } from '../../src/errors';
import { createRegistry } from '../../src/kernel/registry';
import type { RiskLevel } from '../../src/kernel/types';
import { ADDON_CATALOG, ADDON_SERVER_MODULES, registry } from '../../src/server';

const inWorkspace = (i: { workspaceId: string }) => ({
  kind: 'workspace' as const,
  workspaceId: i.workspaceId,
});

const BRAIN: AddonBrain = {
  job: 'You help a made-up business keep every made-up thing on time and every customer looked after.',
  wakesOn: [],
  reads: [],
  doesAlone: [],
  suggests: [],
};

/** A made-up add-on, shaped by `more`. */
const fixture = (id: string, more: Partial<AddonManifest> = {}): AddonManifest =>
  defineAddon({
    id,
    name: `${id} Fixture`,
    summary: 'A made-up add-on.',
    description: 'A test fixture.',
    category: 'industry',
    version: '1.0.0',
    dataVersion: 1,
    catalog: { status: 'development', keywords: ['fixture'] },
    capabilities: [{ id: `${id}.use`, label: 'Use', description: 'Use.', permission: `${id}.use` }],
    permissions: [
      { key: `${id}.use`, label: 'Use it', description: 'Use it.', defaultRoles: ['admin'] },
    ],
    billing: { model: 'free' },
    shares: [{ name: `${id}.brief`, what: 'What’s going on.' }],
    ...more,
  });

const brief = (m: AddonManifest) =>
  defineAddonQuery(m, {
    name: briefQueryName(m.id),
    description: 'Its brief.',
    input: AddonBriefInput,
    output: AddonBriefOutput,
    permission: `${m.id}.use` as const,
    scope: inWorkspace,
    actors: ['human', 'system'],
    route: false,
    handler: async () => ({ lines: [] }),
  });

const query = (m: AddonManifest, verb: string, more: Record<string, unknown> = {}) =>
  defineAddonQuery(m, {
    name: `${m.id}.${verb}`,
    description: 'A look.',
    input: z.object({ workspaceId: z.uuid() }),
    output: z.object({ n: z.number() }),
    permission: `${m.id}.use`,
    scope: inWorkspace,
    actors: ['human', 'system'],
    handler: async () => ({ n: 1 }),
    ...more,
  });

const command = (
  m: AddonManifest,
  verb: string,
  risk: RiskLevel,
  more: Record<string, unknown> = {},
) =>
  defineAddonCommand(m, {
    name: `${m.id}.${verb}`,
    description: 'A change.',
    risk,
    input: z.object({ workspaceId: z.uuid() }),
    output: z.object({ ok: z.boolean() }),
    permission: `${m.id}.use`,
    scope: inWorkspace,
    emits: [`${m.id}.${verb}_done`],
    actors: ['human', 'system'],
    handler: async () => ({ ok: true }),
    ...more,
  });

describe('the real add-ons', () => {
  it('have AIs that keep to the rules', () => {
    expect(addonBrainIssues(registry, ADDON_CATALOG, ADDON_SERVER_MODULES)).toEqual([]);
  });

  it('name only operations that exist in their manifests’ brains', () => {
    for (const m of ADDON_CATALOG)
      expect(manifestIssues(m).filter((i) => /brain/.test(i.message))).toEqual([]);
  });

  it('every built one has an AI of its own, written (round 6: all six at once)', () => {
    const built = ADDON_CATALOG.filter((m) => m.catalog.status !== 'planned');
    expect(built.map((m) => m.id).sort()).toEqual(
      ADDON_SERVER_MODULES.map((x) => x.manifest.id).sort(),
    );
    for (const m of built) {
      expect(m.brain, m.id).toBeDefined();
      expect(m.brain!.job, m.id).not.toBe(UNWRITTEN_BRAIN_JOB);
      // Something to do on a look besides leaving an idea: a task, at least.
      expect(m.brain!.doesAlone.length, m.id).toBeGreaterThan(0);
    }
  });

  it('read only what everyone who sees their ideas may see', () => {
    for (const m of ADDON_CATALOG.filter((x) => x.brain)) {
      const seenBy = registry.query(briefQueryName(m.id))!.permission;
      for (const name of m.brain!.reads) {
        const q = registry.query(name)!;
        if (q.addon?.id === m.id) expect([seenBy, null], name).toContain(q.permission);
      }
    }
  });
});

describe('the generator’s stubs', () => {
  it('fail a new add-on’s tests until its AI’s job is written', () => {
    const said = manifestIssues(
      fixture('fxnew', { brain: { ...BRAIN, job: UNWRITTEN_BRAIN_JOB } }),
    ).map((i) => i.message);
    expect(said.some((x) => x.startsWith('brain.job isn’t written yet'))).toBe(true);
  });

  it('fail them until its brief is written', () => {
    const m = fixture('fxnewer');
    const stub = defineAddonQuery(m, {
      name: briefQueryName(m.id),
      description: 'Its brief.',
      input: AddonBriefInput,
      output: AddonBriefOutput,
      permission: `${m.id}.use` as const,
      scope: inWorkspace,
      actors: ['human', 'system'],
      route: false,
      handler: unwrittenBrief,
    });
    expect(addonTeamworkIssues([{ manifest: m, queries: [stub] }])).toContain(
      'fxnewer.brief isn’t written yet: say in a few lines what’s going on in fxnewer Fixture now',
    );
    expect(addonTeamworkIssues([{ manifest: m, queries: [brief(m)] }])).toEqual([]);
  });
});

describe('manifestIssues', () => {
  const messages = (m: AddonManifest) => manifestIssues(m).map((i) => i.message);

  it('wants a job said in words, and lists of real names, each once and not too many', () => {
    const said = messages(
      fixture('fxbrain', {
        brain: {
          ...BRAIN,
          job: 'Too short.',
          wakesOn: ['Not A Name', 'fxbrain.thing_done', 'fxbrain.thing_done'],
          reads: Array.from({ length: 31 }, (_, i) => `fxbrain.look_${i}`),
        },
      }),
    );
    expect(said).toContain('brain.job says what its AI looks out for in 40–1000 characters');
    expect(said).toContain('brain.wakesOn names "Not A Name", which isn\'t one');
    expect(said.some((s) => /brain\.wakesOn/.test(s) && /once|twice|more than once/.test(s))).toBe(
      true,
    );
    expect(said).toContain('brain.reads names at most 30');
  });

  it('never needs its own brief named, and a planned add-on has no AI', () => {
    expect(messages(fixture('fxown', { brain: { ...BRAIN, reads: ['fxown.brief'] } }))).toContain(
      'brain.reads needn’t name its own brief: its AI always reads that first',
    );
    const planned = fixture('fxplan', {
      brain: BRAIN,
      catalog: { status: 'planned', keywords: ['fixture'] },
    });
    expect(messages(planned)).toContain('a planned add-on has no code yet, so it has no AI');
  });
});

describe('addonBrainIssues', () => {
  const a = fixture('fxa', {
    takesAsks: [{ name: 'fxa.write', what: 'Writes a draft.' }],
    shares: [
      { name: 'fxa.brief', what: 'What’s going on.' },
      { name: 'fxa.peek', what: 'A look.' },
    ],
  });
  const aOps = {
    queries: [brief(a), query(a, 'peek'), query(a, 'secret')],
    commands: [command(a, 'write', 2), command(a, 'note', 0)],
  };

  const check = (
    b: Partial<AddonBrain>,
    more: { withBrief?: boolean; queries?: unknown[]; commands?: unknown[] } = {},
  ) => {
    const m = fixture('fxb', { brain: { ...BRAIN, ...b } });
    const own = {
      queries: [
        ...(more.withBrief === false ? [] : [brief(m)]),
        query(m, 'list'),
        query(m, 'mine', { actors: ['human'] }),
        ...((more.queries ?? []) as ReturnType<typeof query>[]),
      ],
      commands: [
        command(m, 'task', 1),
        command(m, 'send', 3),
        command(m, 'wipe', 4),
        command(m, 'quiet', 1, { actors: ['system'] }),
        ...((more.commands ?? []) as ReturnType<typeof command>[]),
      ],
    };
    const reg = createRegistry(
      [...registry.commands, ...aOps.commands, ...own.commands],
      [...registry.queries, ...aOps.queries, ...own.queries],
    );
    return addonBrainIssues(
      reg,
      [...ADDON_CATALOG, a, m],
      [
        { manifest: a, ...aOps },
        { manifest: m, ...own },
      ],
    );
  };

  it('passes a brain that keeps to the rules', () => {
    expect(
      check({
        wakesOn: ['fxa.write_done', 'person.created'],
        reads: ['fxb.list', 'fxa.peek', 'calendar.availability'],
        doesAlone: ['fxb.task', 'fxb.quiet', 'task.create'],
        suggests: ['fxb.send', 'fxa.write'],
      }),
    ).toEqual([]);
  });

  it('wants a brief, and events something emits', () => {
    const said = check({ wakesOn: ['fxb.nothing_happens'] }, { withBrief: false });
    expect(said).toContain('fxb has an AI but shares no brief: write fxb.brief');
    expect(said).toContain(
      'fxb’s AI wakes on fxb.nothing_happens, which nothing emits'.replace('’', "'"),
    );
  });

  it('reads nothing of its own that needs more than its brief: everyone who may read that sees its ideas', () => {
    const said = check({}, { queries: [] });
    expect(said).toEqual([]);
    const narrow = (m: AddonManifest) => query(m, 'costs', { permission: `${m.id}.costs` });
    const m = fixture('fxb', {
      brain: { ...BRAIN, reads: ['fxb.costs'] },
      permissions: [
        { key: 'fxb.use', label: 'Use it', description: 'Use it.', defaultRoles: ['admin'] },
        { key: 'fxb.costs', label: 'Costs', description: 'Costs.', defaultRoles: ['admin'] },
      ],
    });
    const reg = createRegistry(registry.commands, [...registry.queries, brief(m), narrow(m)]);
    expect(
      addonBrainIssues(
        reg,
        [...ADDON_CATALOG, m],
        [{ manifest: m, queries: [brief(m), narrow(m)] }],
      ),
    ).toEqual([
      "fxb's AI reads fxb.costs, which needs fxb.costs: its ideas show to everyone with fxb.use, so it reads only what they may",
    ]);
  });

  it('reads only what it may: its own, what another shares, core’s; the system runs them in one business', () => {
    const said = check({ reads: ['fxa.secret', 'fxb.mine', 'fxb.unknown'] });
    expect(said).toContain(
      "fxb's AI reads fxa.secret, which isn't its own, shared with it, or core's look-up",
    );
    expect(said).toContain("fxb's AI reads fxb.mine, which the system can't run");
    expect(said).toContain(
      "fxb's AI reads fxb.unknown, which isn't its own, shared with it, or core's look-up",
    );
  });

  it('does alone only risk 0–1 work the system runs, never a Yes button’s', () => {
    const said = check({ doesAlone: ['fxb.send', 'fxa.note'] });
    expect(said).toContain("fxb's AI does fxb.send alone, but it's risk 3: suggest it");
    expect(said).toContain(
      "fxb's AI does fxa.note, which isn't its own, asked of another add-on, or core's command",
    );
  });

  it('suggests only risk 2–3 commands of its own or another’s takesAsks, which a person runs', () => {
    const said = check({
      suggests: ['fxb.task', 'fxb.wipe', 'fxb.quiet', 'task.create', 'fxa.note'],
    });
    expect(said).toContain(
      "fxb's AI suggests fxb.task, which is risk 1: only risk 2–3 waits for a Yes",
    );
    expect(said).toContain(
      "fxb's AI suggests fxb.wipe, which is risk 4: only risk 2–3 waits for a Yes",
    );
    expect(said).toContain("fxb's AI suggests fxb.quiet, which a person can't run");
    expect(said).toContain(
      "fxb's AI suggests task.create, which isn't its own command or one another add-on takes asks for",
    );
    expect(said).toContain(
      "fxb's AI suggests fxa.note, which isn't its own command or one another add-on takes asks for",
    );
  });

  it('says whose each operation is', () => {
    const reg = createRegistry(
      [...registry.commands, ...aOps.commands],
      [...registry.queries, ...aOps.queries],
    );
    const b = fixture('fxb');
    expect(brainOperation(reg, [...ADDON_CATALOG, a, b], b, 'query', 'fxa.peek')?.owner).toBe(
      'shared',
    );
    expect(brainOperation(reg, [...ADDON_CATALOG, a, b], b, 'query', 'fxa.secret')).toBeNull();
    expect(brainOperation(reg, [...ADDON_CATALOG, a, b], a, 'query', 'fxa.secret')?.owner).toBe(
      'own',
    );
    expect(brainOperation(reg, [...ADDON_CATALOG, a, b], b, 'command', 'fxa.write')?.owner).toBe(
      'shared',
    );
  });
});

describe('an idea’s Yes button, once the add-on has an AI', () => {
  it('runs only what its brain suggests', () => {
    const real = ADDON_CATALOG.find((m) =>
      registry.commands.some(
        (c) =>
          c.addon?.id === m.id &&
          c.risk >= 2 &&
          c.risk <= 3 &&
          (c.actors ?? ['human']).includes('human'),
      ),
    )!;
    const cmd = registry.commands.find(
      (c) =>
        c.addon?.id === real.id &&
        c.risk >= 2 &&
        c.risk <= 3 &&
        (c.actors ?? ['human']).includes('human'),
    )!;
    // Before its AI was written, any of its own risk 2–3 commands a person runs.
    const before = { ...real, brain: undefined };
    expect(ideaActionCommand(registry, ADDON_CATALOG, before, cmd.name, 'Do it').name).toBe(
      cmd.name,
    );
    const thinking = { ...real, brain: { ...BRAIN, suggests: [] } };
    try {
      ideaActionCommand(registry, ADDON_CATALOG, thinking, cmd.name, 'Do it');
      expect.unreachable();
    } catch (e) {
      expect((e as HfosError).rule).toBe('addon_idea_action_gone');
    }
    const suggesting = { ...real, brain: { ...BRAIN, suggests: [cmd.name] } };
    expect(ideaActionCommand(registry, ADDON_CATALOG, suggesting, cmd.name, 'Do it').name).toBe(
      cmd.name,
    );
  });
});

describe('tool names', () => {
  it('are a look-up’s or a change’s name in the letters a model takes', () => {
    expect(brainToolName('read', 'realestate.listing_list')).toBe('read_realestate_listing_list');
    expect(brainToolName('do', 'tasks.create')).toBe('do_tasks_create');
    expect(brainToolName('read', `x.${'y'.repeat(80)}`)).toHaveLength(64);
    expect(brainToolName('read', 'a.b')).toMatch(/^[a-zA-Z0-9_-]{1,64}$/);
  });
});

describe('what changed since its last look', () => {
  const now = Date.parse('2026-12-04T15:00:00Z');
  const person = '11111111-1111-4111-8111-111111111111';
  const record = '22222222-2222-4222-8222-222222222222';
  const conversation = '33333333-3333-4333-8333-333333333333';
  const event = (more: Partial<Parameters<typeof changedLine>[0]> = {}) => ({
    eventType: 'person.created',
    entityType: 'person',
    entityId: person,
    payload: { name: 'Dale Burroughs' },
    createdAt: new Date(now - 3 * 3600_000),
    addonId: null,
    ...more,
  });

  it('says how long ago, shortly', () => {
    expect(agoWords(now - 20_000, now)).toBe('just now');
    expect(agoWords(now - 12 * 60_000, now)).toBe('12 min ago');
    expect(agoWords(now - 3 * 3600_000, now)).toBe('3 h ago');
    expect(agoWords(now - 2 * 86_400_000, now)).toBe('2 days ago');
    expect(agoWords(now - 86_400_000 * 1.6, now)).toBe('2 days ago');
  });

  it('writes core’s notable events in their own words, with what they’re about', () => {
    const line = changedLine(event(), ADDON_CATALOG, now)!;
    expect(line.line).toBe(`3 h ago · New contact: Dale Burroughs [person ${person}]`);
    expect(line.about).toEqual({ records: [], people: [person], conversations: [] });
  });

  it('names the add-on behind its own events, and finds records and conversations in the payload', () => {
    const m = ADDON_CATALOG.find((x) => x.id === 'realestate')!;
    const line = changedLine(
      event({
        eventType: 'realestate.listing_added',
        entityType: 'custom_record',
        entityId: record,
        payload: { title: '12 Oak St', conversationId: conversation, notAnId: 'x' },
        addonId: 'realestate',
      }),
      ADDON_CATALOG,
      now,
    )!;
    expect(line.line).toBe(
      `3 h ago · ${m.name}: Listing added: 12 Oak St [record ${record}, conversation ${conversation}]`,
    );
    expect(
      changedAbout({
        entityType: 'task',
        entityId: null,
        payload: { personIds: [person, 'nope'], dealRecordId: record },
      }),
    ).toEqual({
      records: [record],
      people: [person],
      conversations: [],
    });
  });

  it('keeps the newest, at most a screenful', () => {
    const many = Array.from({ length: 45 }, (_, i) =>
      event({ createdAt: new Date(now - i * 60_000), payload: { name: `Person ${i}` } }),
    );
    const lines = changedLines(many.reverse(), ADDON_CATALOG, now);
    expect(lines).toHaveLength(ADDON_AI.changedLinesMax);
    expect(lines[0]!.line).toContain('Person 0');
  });

  it('reads what its AI wakes on and core’s notable events', () => {
    const types = changedTypes({
      brain: { ...BRAIN, wakesOn: ['fxa.write_done', 'person.created'] },
    });
    expect(types).toContain('fxa.write_done');
    for (const t of Object.keys(CORE_NOTABLE_EVENTS)) expect(types).toContain(t);
    expect(new Set(types).size).toBe(types.length);
  });
});

describe('hand-offs', () => {
  const withBrain = (id: string, status = 'development'): AddonManifest =>
    ({
      id,
      name: id,
      brain: BRAIN,
      catalog: { status },
    }) as unknown as AddonManifest;
  const cat = [
    withBrain('one'),
    withBrain('two'),
    withBrain('three'),
    withBrain('soon', 'planned'),
    { id: 'plain', name: 'plain', catalog: { status: 'development' } } as unknown as AddonManifest,
  ];
  const ids = (ms: readonly AddonManifest[]) => ms.map((m) => m.id);

  it('reach only another add-on with an AI, on here with its AI on, not asked yet', () => {
    const all = ['one', 'two', 'three', 'soon', 'plain'];
    const on = new Set(all);
    expect(ids(handOffCandidates(cat, ['one'], all, on))).toEqual(['two', 'three']);
    // Already asked along the way.
    expect(ids(handOffCandidates(cat, ['one', 'two'], all, on))).toEqual(['three']);
    // Not on in the business.
    expect(ids(handOffCandidates(cat, ['one'], ['one', 'three'], on))).toEqual(['three']);
    // Its AI held by staff.
    expect(ids(handOffCandidates(cat, ['one'], all, new Set(['one', 'three'])))).toEqual(['three']);
  });

  it('write each step in a line of at most 300 characters', () => {
    expect(handOffAskedWords('Design Studio', '  Design a  picture ')).toBe(
      'Asked Design Studio’s AI: Design a picture',
    );
    const long = handOffAskedWords('Design Studio', 'x'.repeat(400));
    expect(long).toHaveLength(300);
    expect(long.endsWith('…')).toBe(true);
    expect(handOffDidWords('Wrote\na draft')).toBe('Wrote a draft');
  });

  it('put sources together, and refuse more than an idea can name rather than drop one', () => {
    const a = { records: ['r1'], people: ['p1', 'p2'], conversations: [] };
    const b = { records: ['r1', 'r2'], people: ['p2'], conversations: ['c1'] };
    expect(mergeIdeaSources(a, b)).toEqual({
      records: ['r1', 'r2'],
      people: ['p1', 'p2'],
      conversations: ['c1'],
    });
    const many = (n: number, from = 0) => Array.from({ length: n }, (_, i) => `p${from + i}`);
    expect(
      mergeIdeaSources(
        { records: [], people: many(IDEA_SOURCES_MAX), conversations: [] },
        { records: [], people: many(1, IDEA_SOURCES_MAX), conversations: [] },
      ),
    ).toBeNull();
  });

  it('are limited in one place', () => {
    expect(ADDON_AI.handOffsPerIdea).toBe(3);
    expect(ADDON_AI.handOffRounds).toBeLessThan(ADDON_AI.maxRounds);
  });
});

describe('asking an add-on’s AI through Ask HandsFreeOS', () => {
  const one = fixture('one', { brain: BRAIN });
  const two = fixture('two', { brain: BRAIN });
  const plain = fixture('plain');
  const soon = fixture('soon', {
    brain: BRAIN,
    catalog: { status: 'planned', keywords: ['fixture'] },
  });
  const cat = [one, two, plain, soon];
  const reg = createRegistry([], [brief(one), brief(two), brief(plain), brief(soon)]);
  const all = ['one', 'two', 'plain', 'soon'];
  const ids = (ms: readonly AddonManifest[]) => ms.map((m) => m.id);

  it('reaches only an AI on here with its AI on, whose brief the person may read', () => {
    const on = new Set(all);
    const may = ['one.use', 'two.use', 'plain.use', 'soon.use'];
    expect(ids(askableAddonAis(reg, cat, all, on, may))).toEqual(['one', 'two']);
    // Not allowed to read Two's brief: its AI would answer as them, so it isn't theirs to ask.
    expect(ids(askableAddonAis(reg, cat, all, on, ['one.use']))).toEqual(['one']);
    // Not on in the business, or held by staff.
    expect(ids(askableAddonAis(reg, cat, ['two'], on, may))).toEqual(['two']);
    expect(ids(askableAddonAis(reg, cat, all, new Set(['two']), may))).toEqual(['two']);
    // An add-on that shares no brief can't be asked either.
    expect(ids(askableAddonAis(createRegistry([], [brief(one)]), cat, all, on, may))).toEqual([
      'one',
    ]);
  });

  it('is smaller than a look, and its limits live in one place', () => {
    expect(ADDON_AI.askedRounds).toBeLessThan(ADDON_AI.maxRounds);
    expect(ADDON_AI.askedToolCalls).toBeLessThan(ADDON_AI.toolCallsPerLook);
    expect(ADDON_AI.replyChars).toBeGreaterThan(0);
  });
});
