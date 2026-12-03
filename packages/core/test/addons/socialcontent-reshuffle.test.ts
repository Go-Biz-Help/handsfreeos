/**
 * Update the calendar (docs/socialcontent.md, "The schedule"; the owner, 2 Dec): after posts a week change, the posts
 * waiting are laid out again on the plan, in their order, none deleted, OK'd ones keeping their OK and a person's
 * times kept; the Calendar says when more wait than the plan has room for. On the database.
 */
import { randomUUID } from 'node:crypto';
import { rows, sql } from '@hfos/db/client';
import { closeTestDbs, createTestUser, testDbs, type TestUser } from '@hfos/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { z } from 'zod';
import { socialcontentAddon } from '../../src/addons/socialcontent/manifest';
import { mondayOf } from '../../src/addons/socialcontent/schedule';
import { socialcontentAddonServer } from '../../src/addons/socialcontent/server';
import { addDays, localDateOf, localInstant } from '../../src/calendar/engine/zoned';
import {
  addonRef,
  executeCommand,
  executeQuery,
  organizationCreate,
  type CommandDef,
  type HumanActor,
  type QueryDef,
  type SystemActor,
} from '../../src/server';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const api = () => testDbs().api.db;
const admin = () => testDbs().admin.db;
const human = (u: TestUser): HumanActor => ({
  type: 'human',
  userId: u.id,
  email: u.email,
  claims: u.claims,
});
const meta = () => ({ correlationId: randomUUID(), channel: 'test' as const });
const ops = [
  ...(socialcontentAddonServer.commands ?? []),
  ...(socialcontentAddonServer.queries ?? []),
];
const op = (name: string) => {
  const found = ops.find((o) => o.name === name);
  if (!found) throw new Error(`no ${name}`);
  return found;
};
function as(u: TestUser, name: string, input: Record<string, unknown> = {}): Promise<Any> {
  const found = op(name);
  return found.kind === 'command'
    ? executeCommand(
        api(),
        found as CommandDef,
        { workspaceId: ws, ...input },
        human(u),
        meta(),
      ).then((r) => r.output)
    : executeQuery(api(), found as QueryDef, { workspaceId: ws, ...input }, human(u), meta());
}
function worker(name: string, input: Record<string, unknown>): Promise<Any> {
  const actor: SystemActor = {
    type: 'system',
    workspaceId: ws,
    organizationId: orgId,
    addon: addonRef(socialcontentAddon),
  };
  return executeCommand(
    testDbs().worker.db,
    op(name) as CommandDef<z.ZodType, z.ZodType>,
    { workspaceId: ws, ...input },
    actor,
    meta(),
  ).then((r) => r.output);
}
const refused = (p: Promise<unknown>) =>
  p.then(
    () => 'went through',
    (e: { rule?: string; code?: string }) => e.rule ?? e.code,
  );

let owner: TestUser;
let member: TestUser;
let ws: string;
let orgId: string;
let timeZone: string;

beforeAll(async () => {
  [owner, member] = await Promise.all([
    createTestUser('reshuffle-owner'),
    createTestUser('reshuffle-member'),
  ]);
  const made = await executeCommand(
    api(),
    organizationCreate,
    { businessName: 'Spread Out Painting' },
    human(owner),
    meta(),
  );
  ws = made.output.workspaceId;
  orgId = made.output.organizationId;
  await rows(
    admin(),
    sql`insert into app.workspace_memberships (workspace_id, user_id, role) values (${ws}, ${member.id}, 'member')`,
  );
  await rows(
    admin(),
    sql`insert into app.addon_installations (workspace_id, addon_id, state, installed_version)
        values (${ws}, 'socialcontent', 'enabled', ${socialcontentAddon.version})`,
  );
  for (const k of socialcontentAddon.recordKinds ?? [])
    await rows(
      admin(),
      sql`insert into app.custom_record_types (workspace_id, key, singular, plural, name_label, icon, position,
            addon_id, write_permission)
          values (${ws}, ${k.key}, ${k.singular}, ${k.plural}, ${k.nameLabel ?? 'Name'}, ${k.icon ?? 'box'}, 900,
            'socialcontent', ${k.writePermission})`,
    );
  timeZone = (await as(member, 'socialcontent.calendar.get')).timeZone;
}, 60_000);
afterAll(closeTestDbs);

const written = (title: string) => ({
  title,
  format: 'text',
  hook: 'A quick tip',
  words: 'Here’s a quick painting tip.',
  hashtags: ['painting'],
  slides: [],
  script: null,
  picture: null,
  pictureWay: 'own',
});

describe('updating the calendar to fit the plan (the owner, 2 Dec)', () => {
  const ids: string[] = [];
  let okd: string;
  let theirs: string;
  let theirsAt: string;

  it('spreads the waiting posts out after posts a week go down, in their order, deleting none', async () => {
    await as(owner, 'socialcontent.settings.save', {
      plan: { linkedin: { mode: 'ai', perWeek: 7 }, facebook: { mode: 'ai', perWeek: 0 } },
    });
    // One a day on LinkedIn for 10 days from tomorrow, at noon.
    const today = localDateOf(Date.now(), timeZone);
    for (let d = 1; d <= 10; d++) {
      const date = addDays(today, d);
      const made = await worker('socialcontent.content.put', {
        network: 'linkedin',
        postAt: new Date(localInstant(date, '12:00', timeZone)).toISOString(),
        post: written(`Tip ${d}`),
        ...(d === 6 ? { placedBy: 'person' } : {}),
      });
      ids.push(made.postId);
    }
    okd = ids[0]!;
    theirs = ids[5]!;
    const ok = await as(member, 'socialcontent.content.approve', { postId: okd });
    expect(ok.state).toBe('ready');
    theirsAt = (await as(member, 'socialcontent.content.get', { postId: theirs })).postAt;
    // At 7 a week, they fit.
    expect((await as(member, 'socialcontent.calendar.get')).overPlan).toEqual([]);

    await as(owner, 'socialcontent.settings.save', { plan: { linkedin: { perWeek: 2 } } });
    const preview = await as(member, 'socialcontent.calendar.reshuffle_preview', {
      networks: ['linkedin'],
    });
    expect(preview.networks).toHaveLength(1);
    expect(preview.networks[0]).toMatchObject({ network: 'linkedin', waiting: 9, perWeek: 2 });
    expect(preview.networks[0].later).toBeGreaterThan(0);
    const cal = await as(member, 'socialcontent.calendar.get');
    expect(cal.overPlan.map((o: Any) => o.network)).toEqual(['linkedin']);

    const out = await as(member, 'socialcontent.calendar.reshuffle', { networks: ['linkedin'] });
    expect(out.moved).toBeGreaterThan(0);

    const after = await Promise.all(
      ids.map((id) => as(member, 'socialcontent.content.get', { postId: id })),
    );
    // Every post is still there, with a day.
    expect(after.every((p: Any) => p.postAt !== null)).toBe(true);
    // The OK'd one keeps its OK; the person's keeps its time.
    expect(after[0]).toMatchObject({ state: 'ready', placedBy: 'ai' });
    expect(Date.parse(after[5].postAt)).toBe(Date.parse(theirsAt));
    // The AI's posts keep their order, and no week holds more than 2.
    const ai = after.filter((p: Any) => p.id !== theirs).map((p: Any) => Date.parse(p.postAt));
    expect([...ai].sort((a, b) => a - b)).toEqual(ai);
    const weeks = new Map<string, number>();
    for (const p of after) {
      const week = mondayOf(localDateOf(Date.parse(p.postAt), timeZone));
      weeks.set(week, (weeks.get(week) ?? 0) + 1);
    }
    expect(Math.max(...weeks.values())).toBeLessThanOrEqual(2);

    // It fits now: nothing more to move, and the Calendar says nothing.
    const again = await as(member, 'socialcontent.calendar.reshuffle_preview', {
      networks: ['linkedin'],
    });
    expect(again.networks[0]).toMatchObject({ moving: 0, later: 0 });
    expect((await as(member, 'socialcontent.calendar.get')).overPlan).toEqual([]);
  });

  it('packs them closer after posts a week go up', async () => {
    await as(owner, 'socialcontent.settings.save', { plan: { linkedin: { perWeek: 7 } } });
    const before = await as(member, 'socialcontent.calendar.reshuffle_preview', {});
    expect(before.networks.map((n: Any) => n.network)).toEqual(['linkedin']);
    expect(before.networks[0]).toMatchObject({ later: 0 });
    expect(before.networks[0].moving).toBeGreaterThan(0);
    await as(member, 'socialcontent.calendar.reshuffle', {});
    const last = Math.max(
      ...(
        await Promise.all(ids.map((id) => as(member, 'socialcontent.content.get', { postId: id })))
      ).map((p: Any) => Date.parse(p.postAt)),
    );
    const today = localDateOf(Date.now(), timeZone);
    expect(localDateOf(last, timeZone) <= addDays(today, 11)).toBe(true);
  });

  it('lets anyone who uses the add-on update it, and nobody while it’s off', async () => {
    await rows(
      admin(),
      sql`update app.addon_installations set state = 'disabled' where workspace_id = ${ws} and addon_id = 'socialcontent'`,
    );
    expect(await refused(as(owner, 'socialcontent.calendar.reshuffle', {}))).not.toBe(
      'went through',
    );
    await rows(
      admin(),
      sql`update app.addon_installations set state = 'enabled' where workspace_id = ${ws} and addon_id = 'socialcontent'`,
    );
    expect(await refused(as(member, 'socialcontent.calendar.reshuffle', {}))).toBe('went through');
  });
});
