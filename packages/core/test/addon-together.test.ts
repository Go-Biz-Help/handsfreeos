/**
 * Add-ons working together, against a database (HANDSFREEOS_ADDON_TEAMWORK_IMPLEMENTATION_PLAN.md, round 1):
 *
 *   - every real add-on's brief runs for the system and for a person, and says so plainly when nothing is going on;
 *   - one add-on reads another's brief from inside its own work, through the kernel: refused while that one is off,
 *     and for anything it doesn't share;
 *   - asking another add-on for a change goes only through what it takes asks for, and history names who asked.
 */
import { randomUUID } from 'node:crypto';
import { rows, sql } from '@hfos/db/client';
import { closeTestDbs, createTestUser, testDbs, type TestUser } from '@hfos/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { designAddon } from '../src/addons/design/manifest';
import type { AddonManifest } from '../src/addons/manifest';
import { realestateAddon } from '../src/addons/realestate/manifest';
import { addonRef, defineAddonCommand } from '../src/addons/server';
import { socialcontentAddon } from '../src/addons/socialcontent/manifest';
import {
  ADDON_NOT_SHARED,
  AddonBriefOutput,
  askAddonBrief,
  askAddonCommand,
  askAddonQuery,
  briefQueryName,
} from '../src/addons/together';
import { HfosError } from '../src/errors';
import { defineCommand, defineQuery } from '../src/kernel/define';
import { executeCommand, executeQuery } from '../src/kernel/execute';
import type { Actor, SystemActor } from '../src/kernel/types';
import { ADDON_SERVER_MODULES, organizationCreate, registry } from '../src/server';
import { admin, human, run } from './calendar-helpers';

const meta = () => ({ correlationId: randomUUID(), channel: 'test' as const });
const dbFor = (actor: Actor) => (actor.type === 'human' ? testDbs().api.db : testDbs().worker.db);

let owner: TestUser;
let ws: string;
let orgId: string;

const system = (): SystemActor => ({ type: 'system', workspaceId: ws, organizationId: orgId });

const setAddon = (id: string, state: 'enabled' | 'disabled') =>
  rows(
    admin(),
    sql`update app.addon_installations set state = ${state} where workspace_id = ${ws} and addon_id = ${id}`,
  );

beforeAll(async () => {
  owner = await createTestUser('together-owner');
  const made = await run(organizationCreate, { businessName: 'Together Roofing' }, owner);
  ws = made.workspaceId;
  const [w] = await rows<{ organization_id: string }>(
    admin(),
    sql`select organization_id from app.workspaces where id = ${ws}`,
  );
  orgId = w!.organization_id;
  // Every real add-on on, as installing it would leave it (its permissions come with its migration).
  for (const { manifest: m } of ADDON_SERVER_MODULES)
    await rows(
      admin(),
      sql`insert into app.addon_installations (workspace_id, addon_id, state, installed_version)
          values (${ws}, ${m.id}, 'enabled', ${m.version})`,
    );
}, 60_000);
afterAll(closeTestDbs);

describe('every add-on’s brief', () => {
  it('runs for the system and for a person, and says when nothing is going on', async () => {
    for (const { manifest: m } of ADDON_SERVER_MODULES) {
      const q = registry.query(briefQueryName(m.id))!;
      for (const actor of [system(), human(owner)] as Actor[]) {
        const brief = AddonBriefOutput.parse(
          await executeQuery(dbFor(actor), q, { workspaceId: ws }, actor, meta()),
        );
        expect(brief.lines, `${m.id} as ${actor.type}`).toHaveLength(1);
        expect(brief.lines[0], `${m.id} as ${actor.type}`).toMatch(/^(No|Nothing) /);
      }
    }
  });

  it('says what is going on once there is something', async () => {
    await rows(
      admin(),
      sql`insert into addon_socialcontent.ideas (workspace_id, title)
          values (${ws}, 'Three signs your roof needs work'), (${ws}, 'Before and after: the Oak St job')`,
    );
    const q = registry.query('socialcontent.brief')!;
    const brief = await executeQuery(dbFor(system()), q, { workspaceId: ws }, system(), meta());
    expect(brief).toEqual({
      lines: [
        expect.stringMatching(/^2 new post ideas wait, like “(Three signs|Before and after)/),
      ],
    });
  });

  it('is never a route of its own: other add-ons ask it from inside their work', () => {
    for (const { manifest: m } of ADDON_SERVER_MODULES)
      expect(registry.query(briefQueryName(m.id))?.route).toBe(false);
  });
});

/** A look-up of Content Creator's that reads another add-on's brief, or anything it names, from inside its work. */
const reader = defineQuery({
  name: 'test.together_read',
  description: 'Reads another add-on’s brief from inside a query.',
  input: z.object({ workspaceId: z.uuid(), addon: z.string(), name: z.string().optional() }),
  output: z.object({ answer: z.unknown().nullable(), refused: z.string().nullable() }),
  permission: null,
  scope: (i) => ({ kind: 'workspace', workspaceId: i.workspaceId }),
  actors: ['human', 'system'],
  handler: async (ctx, input) => {
    try {
      const answer = input.name
        ? await askAddonQuery(ctx, socialcontentAddon, input.name, {
            workspaceId: input.workspaceId,
          })
        : await askAddonBrief(ctx, socialcontentAddon, input.addon);
      return { answer, refused: null };
    } catch (e) {
      if (!(e instanceof HfosError)) throw e;
      return { answer: null, refused: e.rule ?? e.code };
    }
  },
});
const read = (actor: Actor, addon: string, name?: string) =>
  executeQuery(
    dbFor(actor),
    reader,
    { workspaceId: ws, addon, ...(name ? { name } : {}) },
    actor,
    meta(),
  );

describe('one add-on reading another', () => {
  it('reads its brief, as a person and as the system', async () => {
    for (const actor of [human(owner), system()] as Actor[])
      expect(await read(actor, 'realestate')).toEqual({
        answer: { lines: ['No open deals.'] },
        refused: null,
      });
  });

  it('is refused while that add-on is off', async () => {
    await setAddon('realestate', 'disabled');
    try {
      expect(await read(human(owner), 'realestate')).toEqual({
        answer: null,
        refused: 'addon_inactive',
      });
    } finally {
      await setAddon('realestate', 'enabled');
    }
  });

  it('is refused for anything that add-on doesn’t share', async () => {
    expect(await read(human(owner), 'realestate', 'realestate.today')).toEqual({
      answer: null,
      refused: ADDON_NOT_SHARED,
    });
  });
});

/** A change of Design Studio's, made for this test: what it records, and who asked. */
const noted = defineAddonCommand(designAddon, {
  name: 'design.test_together_noted',
  description: 'Notes that it was asked.',
  risk: 0,
  input: z.object({ workspaceId: z.uuid() }),
  output: z.object({ ok: z.boolean() }),
  permission: 'design.use',
  scope: (i) => ({ kind: 'workspace', workspaceId: i.workspaceId }),
  emits: ['design.test_together_noted'],
  actors: ['human', 'system'],
  handler: async (ctx, input) => {
    await ctx.emit({
      type: 'design.test_together_noted',
      entityType: 'workspace',
      entityId: input.workspaceId,
    });
    return { ok: true };
  },
});

/** A change of Content Creator's that asks Real Estate Agent for one of its own. */
const asker = defineCommand({
  name: 'test.together_ask',
  description: 'Asks another add-on for a change from inside a command.',
  risk: 0,
  input: z.object({ workspaceId: z.uuid(), name: z.string() }),
  output: z.object({ refused: z.string().nullable() }),
  permission: null,
  scope: (i) => ({ kind: 'workspace', workspaceId: i.workspaceId }),
  emits: [],
  actors: ['human', 'system'],
  handler: async (ctx, input) => {
    try {
      await askAddonCommand(ctx, socialcontentAddon, input.name, {
        workspaceId: input.workspaceId,
      });
      return { refused: null };
    } catch (e) {
      if (!(e instanceof HfosError)) throw e;
      return { refused: e.rule ?? e.code };
    }
  },
});

describe('one add-on asking another for a change', () => {
  it('goes only through what that add-on takes asks for', async () => {
    const someCommand = registry.commands.find((c) => c.addon?.id === realestateAddon.id)!;
    expect((realestateAddon as AddonManifest).takesAsks ?? []).not.toContainEqual(
      expect.objectContaining({ name: someCommand.name }),
    );
    for (const actor of [human(owner), system()] as Actor[])
      expect(
        (
          await executeCommand(
            dbFor(actor),
            asker,
            { workspaceId: ws, name: someCommand.name },
            actor,
            meta(),
          )
        ).output,
      ).toEqual({ refused: ADDON_NOT_SHARED });
  });

  it('names the add-on that asked on what the change records, beside the add-on that made it', async () => {
    const m = { ...meta(), askedBy: addonRef(socialcontentAddon) };
    const { eventIds } = await executeCommand(
      dbFor(system()),
      noted,
      { workspaceId: ws },
      system(),
      m,
    );
    const [event] = await rows<{ addon_id: string; addon: unknown; asked: unknown }>(
      admin(),
      sql`select addon_id, payload -> '_addon' as addon, payload -> '_askedBy' as asked
          from app.events where id = ${eventIds[0]!}`,
    );
    expect(event).toEqual({
      addon_id: 'design',
      addon: expect.objectContaining({ id: 'design' }),
      asked: expect.objectContaining({ id: 'socialcontent', name: socialcontentAddon.name }),
    });
    // An add-on doesn't ask itself.
    const self = await executeCommand(dbFor(system()), noted, { workspaceId: ws }, system(), {
      ...meta(),
      askedBy: addonRef(designAddon),
    });
    const [again] = await rows<{ asked: unknown }>(
      admin(),
      sql`select payload -> '_askedBy' as asked from app.events where id = ${self.eventIds[0]!}`,
    );
    expect(again).toEqual({ asked: null });
  });
});
