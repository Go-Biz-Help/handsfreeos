/**
 * Add-ons working together (HANDSFREEOS_ADDON_TEAMWORK_IMPLEMENTATION_PLAN.md, round 1): what an add-on shares with the
 * others, what it takes asks for, and the door one add-on reaches another's through. The kernel's own rules (the
 * add-on being on, permissions, row security) are tested where they live; addon-together.test.ts runs the real briefs
 * against a database.
 */
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { defineAddon, manifestIssues, type AddonManifest } from '../../src/addons/manifest';
import { defineAddonCommand, defineAddonQuery } from '../../src/addons/server';
import {
  ADDON_NOT_SHARED,
  AddonBriefInput,
  AddonBriefOutput,
  addonTeamworkIssues,
  BRIEF_LINE_MAX,
  BRIEF_LINES_MAX,
  briefLines,
  briefQueryName,
  sharedOperation,
  someNames,
} from '../../src/addons/together';
import { HfosError } from '../../src/errors';
import { createRegistry } from '../../src/kernel/registry';
import { ADDON_CATALOG, ADDON_SERVER_MODULES, registry } from '../../src/server';

const inWorkspace = (i: { workspaceId: string }) => ({
  kind: 'workspace' as const,
  workspaceId: i.workspaceId,
});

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
    ...more,
  });

const brief = (m: AddonManifest, more: Record<string, unknown> = {}) =>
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
    ...more,
  });

const peek = (m: AddonManifest, more: Record<string, unknown> = {}) =>
  defineAddonQuery(m, {
    name: `${m.id}.peek`,
    description: 'A look.',
    input: z.object({ workspaceId: z.uuid() }),
    output: z.object({ n: z.number() }),
    permission: `${m.id}.use`,
    scope: inWorkspace,
    actors: ['human', 'system'],
    handler: async () => ({ n: 1 }),
    ...more,
  });

const poke = (m: AddonManifest, more: Record<string, unknown> = {}) =>
  defineAddonCommand(m, {
    name: `${m.id}.poke`,
    description: 'A change.',
    risk: 1,
    input: z.object({ workspaceId: z.uuid() }),
    output: z.object({ ok: z.boolean() }),
    permission: `${m.id}.use`,
    scope: inWorkspace,
    emits: [],
    actors: ['human', 'system'],
    handler: async () => ({ ok: true }),
    ...more,
  });

const SHARES = (id: string) => [
  { name: `${id}.brief`, what: 'What’s going on.' },
  { name: `${id}.peek`, what: 'A look.' },
];

describe('the real add-ons', () => {
  it('each share a brief, and share and take asks only by the rules', () => {
    expect(addonTeamworkIssues(ADDON_SERVER_MODULES)).toEqual([]);
    for (const { manifest } of ADDON_SERVER_MODULES)
      expect(manifest.shares?.map((s) => s.name)).toContain(briefQueryName(manifest.id));
  });

  it('consume only events something emits: core’s or another add-on’s', () => {
    const emitted = new Set(registry.commands.flatMap((c) => c.emits));
    const unheard = ADDON_CATALOG.flatMap((m) =>
      (m.events?.consumes ?? []).filter((e) => !emitted.has(e)).map((e) => `${m.id}: ${e}`),
    );
    expect(unheard).toEqual([]);
  });
});

describe('manifestIssues', () => {
  it('keeps what an add-on shares and takes asks for under its own id, said in words, once', () => {
    const issues = manifestIssues(
      fixture('fxshare', {
        shares: [
          { name: 'fxshare.brief', what: 'Its brief.' },
          { name: 'fxother.peek', what: 'Someone else’s.' },
          { name: 'fxshare.brief', what: 'Twice.' },
        ],
        takesAsks: [{ name: 'fxshare.poke', what: ' ' }],
      }),
    ).map((i) => i.message);
    expect(issues).toEqual(
      expect.arrayContaining([
        'shares names "fxother.peek", which must start with "fxshare."',
        'takesAsks "fxshare.poke" says what it does in 1–200 characters',
        expect.stringMatching(/shares.*fxshare\.brief/),
      ]),
    );
  });

  it('keeps a planned add-on from sharing anything', () => {
    const issues = manifestIssues(
      fixture('fxplan', {
        catalog: { status: 'planned', keywords: ['fixture'] },
        shares: [{ name: 'fxplan.brief', what: 'Its brief.' }],
      }),
    ).map((i) => i.message);
    expect(issues).toContain(
      'a planned add-on has no code yet, so it shares nothing with other add-ons',
    );
  });
});

describe('addonTeamworkIssues', () => {
  it('lets a well-made add-on through', () => {
    const m = fixture('fxgood', {
      shares: SHARES('fxgood'),
      takesAsks: [{ name: 'fxgood.poke', what: 'A change.' }],
    });
    expect(
      addonTeamworkIssues([{ manifest: m, queries: [brief(m), peek(m)], commands: [poke(m)] }]),
    ).toEqual([]);
  });

  it('asks every add-on for a brief made to core’s contract', () => {
    const none = fixture('fxnone');
    expect(addonTeamworkIssues([{ manifest: none }])).toEqual([
      'fxnone shares no brief: write fxnone.brief and list it under shares',
    ]);
    const m = fixture('fxbad', { shares: [{ name: 'fxbad.brief', what: 'Its brief.' }] });
    const bad = brief(m, {
      input: z.object({ workspaceId: z.uuid() }),
      output: z.object({ lines: z.array(z.string()) }),
      actors: ['system'],
      permission: 'records.read',
      route: undefined,
      ai: { tool: 'fxbad_brief', description: 'Its brief.', keywords: [] },
    });
    expect(addonTeamworkIssues([{ manifest: m, queries: [bad] }])).toEqual([
      "fxbad.brief takes core's AddonBriefInput",
      "fxbad.brief answers core's AddonBriefOutput",
      'fxbad.brief is for people too',
      "fxbad.brief asks one of fxbad's own permissions",
      'fxbad.brief is never a route of the API: route: false',
      "fxbad.brief isn't a tool of its own",
    ]);
  });

  it('shares only its own queries, the system’s too, never a customer’s', () => {
    const m = fixture('fxq', {
      shares: [...SHARES('fxq'), { name: 'fxq.gone', what: 'Not there.' }],
    });
    expect(
      addonTeamworkIssues([
        { manifest: m, queries: [brief(m), peek(m, { actors: ['human', 'customer'] })] },
      ]),
    ).toEqual([
      "fxq.peek is shared, so the system runs it too: add 'system' to its actors",
      "fxq.peek is a customer's or a visitor's, so it isn't shared",
      "fxq shares fxq.gone, which isn't one of its queries",
    ]);
  });

  it('takes asks only for its own commands, risk 3 at most, never what the Assistant may not run', () => {
    const m = fixture('fxc', {
      shares: SHARES('fxc'),
      takesAsks: [
        { name: 'fxc.poke', what: 'A change.' },
        { name: 'fxc.gone', what: 'Not there.' },
      ],
    });
    expect(
      addonTeamworkIssues([
        {
          manifest: m,
          queries: [brief(m), peek(m)],
          commands: [poke(m, { risk: 4, actors: ['customer'] })],
          notForTheAssistant: { 'fxc.poke': 'Deletes for good.' },
        },
      ]),
    ).toEqual([
      'fxc.poke takes asks, so a person or the system runs it',
      "fxc.poke is a customer's or a visitor's, so no add-on asks for it",
      'fxc.poke is risk 4, so no add-on asks for it',
      "fxc.poke is never the Assistant's to run, so no add-on asks for it either",
      "fxc takes asks for fxc.gone, which isn't one of its commands",
    ]);
  });
});

describe('sharedOperation', () => {
  const owner = fixture('fxowner', {
    shares: SHARES('fxowner'),
    takesAsks: [{ name: 'fxowner.poke', what: 'A change.' }],
  });
  const asker = fixture('fxasker', { shares: SHARES('fxasker') });
  const hidden = defineAddonQuery(owner, {
    name: 'fxowner.hidden',
    description: 'Not shared.',
    input: z.object({ workspaceId: z.uuid() }),
    output: z.object({}),
    permission: 'fxowner.use',
    scope: inWorkspace,
    handler: async () => ({}),
  });
  const quiet = poke(owner, { name: 'fxowner.quiet' });
  const reg = createRegistry(
    [poke(owner), quiet, poke(asker)],
    [brief(owner), peek(owner), hidden, brief(asker), ...registry.queries.filter((q) => !q.addon)],
  );
  const catalog = [owner, asker];
  const refusal = (f: () => unknown): HfosError => {
    try {
      f();
    } catch (e) {
      if (e instanceof HfosError) return e;
      throw e;
    }
    throw new Error('it was let through');
  };

  it('finds what the owner shares and takes asks for', () => {
    expect(sharedOperation(reg, catalog, asker, 'query', 'fxowner.brief').name).toBe(
      'fxowner.brief',
    );
    expect(sharedOperation(reg, catalog, asker, 'query', 'fxowner.peek').name).toBe('fxowner.peek');
    expect(sharedOperation(reg, catalog, asker, 'command', 'fxowner.poke').name).toBe(
      'fxowner.poke',
    );
  });

  it('refuses what the owner doesn’t list, naming the owner', () => {
    const e = refusal(() => sharedOperation(reg, catalog, asker, 'query', 'fxowner.hidden'));
    expect(e.rule).toBe(ADDON_NOT_SHARED);
    expect(e.message).toMatch(/^fxowner Fixture doesn’t share fxowner\.hidden/);
    expect(
      refusal(() => sharedOperation(reg, catalog, asker, 'command', 'fxowner.quiet')).rule,
    ).toBe(ADDON_NOT_SHARED);
    // A query it shares isn't a command it takes asks for, and the other way round.
    expect(
      refusal(() => sharedOperation(reg, catalog, asker, 'command', 'fxowner.peek')).rule,
    ).toBe(ADDON_NOT_SHARED);
  });

  it('refuses core’s operations and names nothing knows', () => {
    const core = registry.queries.find((q) => !q.addon)!;
    expect(refusal(() => sharedOperation(reg, catalog, asker, 'query', core.name)).rule).toBe(
      ADDON_NOT_SHARED,
    );
    expect(
      refusal(() => sharedOperation(reg, catalog, asker, 'query', 'fxowner.nothing')).rule,
    ).toBe(ADDON_NOT_SHARED);
  });

  it('never runs an add-on’s own operation through another’s door', () => {
    expect(() => sharedOperation(reg, catalog, asker, 'query', 'fxasker.brief')).toThrow(
      /runs its own/,
    );
  });
});

describe('a brief’s lines', () => {
  it('drop empty ones, tidy spaces, cut long ones and keep at most a dozen', () => {
    const long = 'x'.repeat(BRIEF_LINE_MAX + 20);
    const out = briefLines(['  Open  deals: 3. ', false, null, '', long]);
    expect(out.lines[0]).toBe('Open deals: 3.');
    expect(out.lines[1]).toHaveLength(BRIEF_LINE_MAX);
    expect(out.lines[1]!.endsWith('…')).toBe(true);
    expect(AddonBriefOutput.parse(out)).toEqual(out);
    expect(briefLines(Array.from({ length: 20 }, (_, i) => `Line ${i}`)).lines).toHaveLength(
      BRIEF_LINES_MAX,
    );
  });

  it('name a few people and count the rest', () => {
    expect(someNames([])).toBe('');
    expect(someNames(['Dana Reyes'])).toBe('Dana Reyes');
    expect(someNames(['Dana Reyes', 'Sam Lee'])).toBe('Dana Reyes and Sam Lee');
    expect(someNames(['Dana Reyes', 'Sam Lee'], 5)).toBe('Dana Reyes, Sam Lee and 3 more');
    expect(someNames(['Dana Reyes'], 3)).toBe('Dana Reyes and 2 more');
  });
});
