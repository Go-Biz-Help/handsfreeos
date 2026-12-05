/**
 * Every built add-on's own AI (HANDSFREEOS_ADDON_TEAMWORK_IMPLEMENTATION_PLAN.md, round 6), over the real catalogue:
 *
 *   - each AI gets a tool for everything its `brain` reads and does, and leave_idea shows each Yes button it may
 *     suggest with what that command takes;
 *   - everything each AI reads runs as the system, acting for the add-on, in a business with it on;
 *   - what core opened to the system for them works there: everyone's tasks, and Design Studio's AI makes new designs
 *     but never changes one someone made.
 */
import { randomUUID } from 'node:crypto';
import {
  ADDON_CATALOG,
  ADDON_SERVER_MODULES,
  brainToolName,
  executeCommand,
  executeQuery,
  HfosError,
  modelInput,
  organizationCreate,
  registry,
  taskCreate,
  type HumanActor,
  type QueryDef,
} from '@hfos/core/server';
import { rows, sql } from '@hfos/db/client';
import { closeTestDbs, createTestUser, testDbs, type TestUser } from '@hfos/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { brainTools, leaveIdeaDefinition } from '../src/addons/brain';
import { addonActor } from '../src/addons/context';

const api = () => testDbs().api.db;
const admin = () => testDbs().admin.db;
const worker = () => testDbs().worker.db;
const meta = () => ({ correlationId: randomUUID(), channel: 'test' as const });
const human = (u: TestUser): HumanActor => ({
  type: 'human',
  userId: u.id,
  email: u.email,
  claims: u.claims,
});

const brains = ADDON_CATALOG.filter((m) => m.brain);

describe('every built add-on’s AI, as the model sees it', () => {
  it('is all six', () => {
    expect(brains.map((m) => m.id).sort()).toEqual(
      ['contractor', 'design', 'outreach', 'realestate', 'salescoach', 'socialcontent'].sort(),
    );
  });

  it('has a tool for everything it reads and does', () => {
    for (const m of brains) {
      const tools = brainTools(registry, ADDON_CATALOG, m).map((t) => t.def.name);
      expect(tools, m.id).toEqual([
        ...m.brain!.reads.map((n) => brainToolName('read', n)),
        ...m.brain!.doesAlone.map((n) => brainToolName('do', n)),
      ]);
    }
  });

  it('sees what each Yes button it may suggest takes', () => {
    for (const m of brains) {
      const def = leaveIdeaDefinition(registry, ADDON_CATALOG, m, true);
      const action = (def.inputSchema as { properties: Record<string, unknown> }).properties[
        'action'
      ];
      const shown = JSON.stringify(action ?? null);
      for (const name of m.brain!.suggests) {
        expect(shown, `${m.id} ${name}`).toContain(`"const":"${name}"`);
        // The command's own input, without the business.
        const own = Object.keys(modelInput(registry.command(name)!.input)!.input.shape);
        for (const key of own) expect(shown, `${name}.${key}`).toContain(`"${key}"`);
      }
      if (m.brain!.suggests.length === 0) expect(action, m.id).toBeUndefined();
    }
  });
});

let owner: TestUser;
let ws: string;
let org: string;

beforeAll(async () => {
  owner = await createTestUser('brains-owner');
  const made = await executeCommand(
    api(),
    organizationCreate,
    { businessName: 'Brains Realty and Roofing', timezone: 'America/Chicago' },
    human(owner),
    meta(),
  ).then((r) => r.output as { workspaceId: string; organizationId: string });
  ws = made.workspaceId;
  org = made.organizationId;
  let position = 900;
  for (const { manifest: m } of ADDON_SERVER_MODULES) {
    await rows(
      admin(),
      sql`insert into app.addon_installations (workspace_id, addon_id, state, installed_version)
          values (${ws}, ${m.id}, 'enabled', ${m.version})`,
    );
    // Its kinds of records, as the worker makes them when it's installed.
    for (const k of m.recordKinds ?? [])
      await rows(
        admin(),
        sql`insert into app.custom_record_types (workspace_id, key, singular, plural, name_label, icon, position,
              addon_id, write_permission)
            values (${ws}, ${k.key}, ${k.singular}, ${k.plural}, ${k.nameLabel ?? 'Name'}, ${k.icon ?? 'box'},
              ${position++}, ${m.id}, ${k.writePermission})`,
      );
  }
}, 60_000);

afterAll(closeTestDbs);

const scope = () => ({ workspaceId: ws, organizationId: org });

describe('what each AI reads', () => {
  it('runs as the system, acting for its add-on, in a business with it on', async () => {
    for (const m of brains) {
      const actor = addonActor(scope(), m);
      for (const name of m.brain!.reads) {
        const q = registry.query(name) as QueryDef;
        const shape = modelInput(q.input)!;
        // Whatever it must be told, an id nothing here has: answered, or not found, never refused.
        const needs = shape.input.safeParse({});
        const input: Record<string, unknown> = { workspaceId: ws };
        if (shape.scope.includes('organizationId')) input['organizationId'] = org;
        if (!needs.success)
          for (const issue of needs.error.issues) input[String(issue.path[0])] = randomUUID();
        try {
          await executeQuery(worker(), q, input, actor, meta());
        } catch (e) {
          expect(e, `${m.id} reads ${name}: ${String(e)}`).toBeInstanceOf(HfosError);
          expect((e as HfosError).code, `${m.id} reads ${name}`).toBe('not_found');
        }
      }
    }
  });

  it('lists everyone’s tasks: the system has none of its own', async () => {
    await executeCommand(
      api(),
      taskCreate,
      { workspaceId: ws, title: 'Order the shingles', assigneeUserId: owner.id },
      human(owner),
      meta(),
    );
    const m = brains.find((x) => x.id === 'contractor')!;
    const out = (await executeQuery(
      worker(),
      registry.query('task.list')!,
      { workspaceId: ws },
      addonActor(scope(), m),
      meta(),
    )) as { items: { title: string }[] };
    expect(out.items.map((t) => t.title)).toContain('Order the shingles');
  });
});

describe('Design Studio’s AI', () => {
  const page = { headline: 'Spring roof check' };
  it('makes a new design, and never changes one someone made', async () => {
    const m = brains.find((x) => x.id === 'design')!;
    const make = registry.command('design.design.make')!;
    const made = (await executeCommand(
      worker(),
      make,
      { workspaceId: ws, sizeKey: 'post', name: 'Spring roof check', pages: [page] },
      addonActor(scope(), m),
      meta(),
    ).then((r) => r.output)) as { designId: string; onOpen: boolean };
    expect(made.onOpen).toBe(false);
    const [kept] = await rows<{ created_by: string | null }>(
      admin(),
      sql`select created_by from addon_design.designs where record_id = ${made.designId}`,
    );
    expect(kept).toEqual({ created_by: null });

    await expect(
      executeCommand(
        worker(),
        make,
        { workspaceId: ws, designId: made.designId, pages: [page] },
        addonActor(scope(), m),
        meta(),
      ),
    ).rejects.toMatchObject({ rule: 'design_ai_new_only' });
  });
});
