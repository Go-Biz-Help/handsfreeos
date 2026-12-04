/**
 * Ideas from add-ons' AIs, against a database (HANDSFREEOS_ADDON_TEAMWORK_IMPLEMENTATION_PLAN.md, round 2):
 *
 *   - only an add-on's AI (the worker acting for it) keeps an idea, while its ideas are on, with what Yes runs being
 *     the add-on's own command or one another takes asks for, its input one that command takes, and everything it was
 *     made from in the business; one like it answered in the last month isn't kept again;
 *   - people see an idea only while they hold its add-on's permission and can see everything it was made from;
 *   - Yes runs what it suggests as the person and marks it done, a refusal changing nothing; Got it and Not now answer
 *     it; once answered, nobody answers it again;
 *   - each add-on's switch, the $1 a day cap, and deleting an add-on's data.
 */
import { randomUUID } from 'node:crypto';
import { rows, sql } from '@hfos/db/client';
import { closeTestDbs, createTestUser, testDbs, type TestUser } from '@hfos/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADDON_IDEA_RULES, IDEA_LIMITS } from '../src/addons/ideas';
import { addonRef } from '../src/addons/server';
import { socialcontentAddon } from '../src/addons/socialcontent/manifest';
import { executeCommand } from '../src/kernel/execute';
import type { SystemActor } from '../src/kernel/types';
import {
  ADDON_SERVER_MODULES,
  addonIdeaKeep,
  addonIdeaList,
  addonIdeaNotNow,
  addonIdeaYes,
  addonSetIdeas,
  organizationCreate,
  walletGet,
  walletSetAiIdeasCap,
} from '../src/server';
import { admin, ask, expectHfos, human, run } from './calendar-helpers';

let owner: TestUser;
let member: TestUser;
let ws: string;
let orgId: string;

/** The worker, acting for an add-on (or for none). */
const asAddon = (addonId: string | null): SystemActor => {
  const m = ADDON_SERVER_MODULES.find((x) => x.manifest.id === addonId)?.manifest;
  return {
    type: 'system',
    workspaceId: ws,
    organizationId: orgId,
    ...(m ? { addon: addonRef(m) } : {}),
  };
};

const keep = (input: Record<string, unknown>, addonId: string | null = 'socialcontent') =>
  executeCommand(
    testDbs().worker.db,
    addonIdeaKeep,
    { workspaceId: ws, title: 'An idea', words: 'Something worth doing.', ...input },
    asAddon(addonId),
    { correlationId: randomUUID(), channel: 'test' },
  ).then((r) => r.output);

const list = (u: TestUser, more: Record<string, unknown> = {}) =>
  ask(addonIdeaList, { workspaceId: ws, ...more }, u);

const ideaRow = async (id: string) =>
  (
    await rows<{ state: string; answered_by: string | null; outcome: string | null }>(
      admin(),
      sql`select state, answered_by, outcome from app.addon_ideas where id = ${id}`,
    )
  )[0];

/** A content idea of Content Creator's own, for Yes to mark saved. */
const contentIdea = async (title: string) =>
  (
    await rows<{ id: string }>(
      admin(),
      sql`insert into addon_socialcontent.ideas (workspace_id, title) values (${ws}, ${title}) returning id`,
    )
  )[0]!.id;

const saveIt = (ideaId: string) => ({
  name: 'socialcontent.idea.decide',
  input: { ideaId, state: 'saved' },
  what: 'Save the post idea for later',
});

beforeAll(async () => {
  owner = await createTestUser('ideas-owner', { fullName: 'Olive Owner' });
  member = await createTestUser('ideas-member', { fullName: 'Max Member' });
  const made = await run(organizationCreate, { businessName: 'Ideas Roofing' }, owner);
  ws = made.workspaceId;
  orgId = made.organizationId;
  await rows(
    admin(),
    sql`insert into app.workspace_memberships (workspace_id, user_id, role) values (${ws}, ${member.id}, 'member')`,
  );
  // Every real add-on on, as installing it would leave it (its permissions come with its migration).
  for (const { manifest: m } of ADDON_SERVER_MODULES)
    await rows(
      admin(),
      sql`insert into app.addon_installations (workspace_id, addon_id, state, installed_version)
          values (${ws}, ${m.id}, 'enabled', ${m.version})`,
    );
}, 60_000);
afterAll(closeTestDbs);

describe('keeping an idea', () => {
  it('is for an add-on’s AI only', async () => {
    await expectHfos(() => keep({}, null), 'forbidden');
  });

  it('keeps one, for the add-on’s people, with what Yes would do', async () => {
    const target = await contentIdea('Before and after: the Oak St roof');
    const kept = await keep({
      title: 'Save the Oak St post idea',
      words: 'It fits this week’s plan.',
      action: saveIt(target),
      urgent: true,
    });
    expect(kept).toEqual({ ideaId: expect.any(String), why: 'kept' });
    const [row] = await rows<{ permission: string; expires_in_days: number }>(
      admin(),
      sql`select permission, round(extract(epoch from expires_at - now()) / 86400)::int as expires_in_days
          from app.addon_ideas where id = ${kept.ideaId!}`,
    );
    expect(row).toEqual({
      permission: 'socialcontent.use',
      expires_in_days: IDEA_LIMITS.expiresAfterDays,
    });
    const seen = await list(owner, { addonId: 'socialcontent' });
    expect(seen.ideas).toContainEqual(
      expect.objectContaining({
        id: kept.ideaId,
        addonId: 'socialcontent',
        addonName: socialcontentAddon.name,
        title: 'Save the Oak St post idea',
        urgent: true,
        state: 'new',
        yesWhat: 'Save the post idea for later',
      }),
    );
    expect(seen).toMatchObject({ capCents: 100, spentTodayCents: 0, paused: false, on: true });
  });

  it('refuses a Yes the add-on may not ask for, or one its command wouldn’t take', async () => {
    await expectHfos(
      () =>
        keep({
          action: {
            name: 'realestate.client_task.add',
            input: {},
            what: 'Add a task for the client',
          },
        }),
      ADDON_IDEA_RULES.actionGone,
    );
    await expectHfos(
      () =>
        keep({
          action: {
            name: 'socialcontent.idea.decide',
            input: { state: 'maybe' },
            what: 'Do it',
          },
        }),
      'validation',
    );
  });

  it('refuses one made from something not in the business', async () => {
    await expectHfos(() => keep({ sources: { people: [randomUUID()] } }), 'validation');
  });

  it('never keeps one like it again within the month', async () => {
    const first = await keep({ title: 'Post the roof video', likeKey: 'roof-video' });
    expect(first.why).toBe('kept');
    // Still waiting: not again.
    expect(await keep({ title: 'Post that roof video', likeKey: 'roof-video' })).toEqual({
      ideaId: null,
      why: 'repeat',
    });
    // Set aside: not again either.
    await run(addonIdeaNotNow, { workspaceId: ws, ideaId: first.ideaId }, owner);
    expect((await keep({ likeKey: 'roof-video' })).why).toBe('repeat');
    // A month on, it may.
    await rows(
      admin(),
      sql`update app.addon_ideas set answered_at = now() - interval '31 days' where id = ${first.ideaId!}`,
    );
    expect((await keep({ likeKey: 'roof-video' })).why).toBe('kept');
  });
});

describe('who sees an idea', () => {
  it('only people who see everything it was made from', async () => {
    const [mine] = await rows<{ id: string }>(
      admin(),
      sql`insert into app.conversations (workspace_id, channel, counterpart, private_to)
          values (${ws}, 'email', 'max@example.com', ${member.id}) returning id`,
    );
    const kept = await keep({
      title: 'Answer Max’s supplier',
      sources: { conversations: [mine!.id] },
    });
    expect((await list(member)).ideas.map((i) => i.id)).toContain(kept.ideaId);
    expect((await list(owner)).ideas.map((i) => i.id)).not.toContain(kept.ideaId);
    // Nor may the owner answer it: as far as they know, it isn't there.
    await expectHfos(
      () => run(addonIdeaNotNow, { workspaceId: ws, ideaId: kept.ideaId }, owner),
      'not_found',
    );
  });

  it('nobody while its add-on is off', async () => {
    const kept = await keep({ title: 'A design idea' }, 'design');
    expect((await list(owner)).ideas.map((i) => i.id)).toContain(kept.ideaId);
    await rows(
      admin(),
      sql`update app.addon_installations set state = 'disabled' where workspace_id = ${ws} and addon_id = 'design'`,
    );
    try {
      expect((await list(owner)).ideas.map((i) => i.id)).not.toContain(kept.ideaId);
      await expectHfos(() => keep({ title: 'Another' }, 'design'), 'addon_inactive');
    } finally {
      await rows(
        admin(),
        sql`update app.addon_installations set state = 'enabled' where workspace_id = ${ws} and addon_id = 'design'`,
      );
    }
  });
});

describe('answering an idea', () => {
  it('Yes runs what it suggests as the person, then it’s done', async () => {
    const target = await contentIdea('Three signs your roof needs work');
    const kept = await keep({ title: 'Save the three signs idea', action: saveIt(target) });
    const out = await run(addonIdeaYes, { workspaceId: ws, ideaId: kept.ideaId }, owner);
    expect(out).toEqual({
      ideaId: kept.ideaId,
      state: 'done',
      outcome: 'Done: Save the post idea for later',
    });
    const [content] = await rows<{ state: string; decided_by: string }>(
      admin(),
      sql`select state, decided_by from addon_socialcontent.ideas where id = ${target}`,
    );
    expect(content).toEqual({ state: 'saved', decided_by: owner.id });
    expect(await ideaRow(kept.ideaId!)).toEqual({
      state: 'done',
      answered_by: owner.id,
      outcome: 'Done: Save the post idea for later',
    });
    // Its list says who answered it.
    expect((await list(member, { addonId: 'socialcontent' })).ideas).toContainEqual(
      expect.objectContaining({ id: kept.ideaId, state: 'done', answeredBy: 'Olive Owner' }),
    );
    // Once answered, nobody answers it again.
    await expectHfos(
      () => run(addonIdeaYes, { workspaceId: ws, ideaId: kept.ideaId }, member),
      ADDON_IDEA_RULES.answered,
    );
  });

  it('a refusal from what it runs changes nothing', async () => {
    const kept = await keep({ title: 'Save a gone idea', action: saveIt(randomUUID()) });
    await expectHfos(
      () => run(addonIdeaYes, { workspaceId: ws, ideaId: kept.ideaId }, owner),
      'not_found',
    );
    expect(await ideaRow(kept.ideaId!)).toEqual({ state: 'new', answered_by: null, outcome: null });
  });

  it('Got it, for one with nothing to run', async () => {
    const kept = await keep({ title: 'Your best post was Tuesday’s' });
    expect(await run(addonIdeaYes, { workspaceId: ws, ideaId: kept.ideaId }, member)).toEqual({
      ideaId: kept.ideaId,
      state: 'done',
      outcome: null,
    });
  });

  it('Not now sets it aside, and tells the add-on', async () => {
    const kept = await keep({ title: 'Try a reel' });
    const { eventIds } = await executeCommand(
      testDbs().api.db,
      addonIdeaNotNow,
      { workspaceId: ws, ideaId: kept.ideaId },
      human(member),
      { correlationId: randomUUID(), channel: 'test' },
    );
    expect(await ideaRow(kept.ideaId!)).toEqual({
      state: 'not_now',
      answered_by: member.id,
      outcome: null,
    });
    const [event] = await rows<{ event_type: string; addon: string; state: string }>(
      admin(),
      sql`select event_type, payload ->> 'addonId' as addon, payload ->> 'state' as state
          from app.events where id = ${eventIds[0]!}`,
    );
    expect(event).toEqual({
      event_type: 'addon_idea.answered',
      addon: 'socialcontent',
      state: 'not_now',
    });
  });

  it('an untouched one goes after two weeks', async () => {
    const kept = await keep({ title: 'An old idea' });
    await rows(
      admin(),
      sql`update app.addon_ideas set expires_at = now() - interval '1 minute' where id = ${kept.ideaId!}`,
    );
    expect((await list(owner, { only: 'new' })).ideas.map((i) => i.id)).not.toContain(kept.ideaId);
    expect((await list(owner, { addonId: 'socialcontent' })).ideas).toContainEqual(
      expect.objectContaining({ id: kept.ideaId, state: 'expired' }),
    );
    await expectHfos(
      () => run(addonIdeaYes, { workspaceId: ws, ideaId: kept.ideaId }, owner),
      ADDON_IDEA_RULES.answered,
    );
  });
});

describe('each add-on’s switch, and the cap', () => {
  it('turned off, its AI leaves no ideas; only people who manage add-ons turn it', async () => {
    await expectHfos(
      () => run(addonSetIdeas, { workspaceId: ws, addonId: 'socialcontent', on: false }, member),
      'forbidden',
    );
    expect(
      await run(addonSetIdeas, { workspaceId: ws, addonId: 'socialcontent', on: false }, owner),
    ).toEqual({ addonId: 'socialcontent', on: false });
    try {
      await expectHfos(() => keep({ title: 'Not now' }), ADDON_IDEA_RULES.off);
      expect((await list(owner, { addonId: 'socialcontent' })).on).toBe(false);
    } finally {
      await run(addonSetIdeas, { workspaceId: ws, addonId: 'socialcontent', on: true }, owner);
    }
    expect((await keep({ title: 'Back on' })).why).toBe('kept');
  });

  it('the cap: zero pauses ideas, and Billing & Usage shows it', async () => {
    await run(walletSetAiIdeasCap, { workspaceId: ws, aiIdeasDailyCapCents: 0 }, owner);
    expect(await list(owner)).toMatchObject({ capCents: 0, paused: true });
    expect(await ask(walletGet, { workspaceId: ws }, owner)).toMatchObject({
      aiIdeasDailyCapCents: 0,
      aiIdeasSpentTodayCents: 0,
    });
    await expectHfos(
      () => run(walletSetAiIdeasCap, { workspaceId: ws, aiIdeasDailyCapCents: 250 }, member),
      'forbidden',
    );
    await run(walletSetAiIdeasCap, { workspaceId: ws, aiIdeasDailyCapCents: 250 }, owner);
    expect(await list(owner)).toMatchObject({ capCents: 250, paused: false });
  });
});

describe('deleting an add-on’s data', () => {
  it('deletes its ideas', async () => {
    const kept = await keep({ title: 'A coaching idea' }, 'salescoach');
    await rows(
      admin(),
      sql`update app.addon_installations set state = 'purging' where workspace_id = ${ws} and addon_id = 'salescoach'`,
    );
    const left = await rows(admin(), sql`select 1 from app.addon_ideas where id = ${kept.ideaId!}`);
    expect(left).toHaveLength(0);
  });
});
