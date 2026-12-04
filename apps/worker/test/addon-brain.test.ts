/**
 * An add-on's own AI taking a look (HANDSFREEOS_ADDON_TEAMWORK_IMPLEMENTATION_PLAN.md, round 3), end to end over the
 * real catalogue with Content Creator given a made-up `brain` in place of its own, so the test knows what it wakes on:
 *
 *   - what it watches for wakes a look only once staff turn its AI on, 10 minutes later, and whatever else happens
 *     meanwhile joins the same look;
 *   - a look reads what changed since its last one (each line naming what it's about), does inside work alone and
 *     leaves an idea made from it, charged to the business as ideas, named by the add-on;
 *   - its own work never wakes another look;
 *   - a look is skipped while staff hold its AI, the business has its ideas off, its looks for the day are used or
 *     today's money for ideas is;
 *   - each morning queues a look for every add-on whose AI is on there;
 *   - an AI hands one piece of work to another add-on's AI (round 4, Design Studio given a made-up `brain` too): the
 *     other AI works with its own tools, in its own name and charged as ideas, and the idea that comes back shows each
 *     step and names what the other AI read; never back to an AI already asked, never to one held or off, and at
 *     most three in a look.
 */
import { randomUUID } from 'node:crypto';
import type { AiProvider, AiRequest, AiToolCall, AiTurn } from '@hfos/ai';
import {
  ADDON_AI,
  ADDON_AI_JOBS,
  ADDON_CATALOG,
  ADDON_SERVER_MODULES,
  executeCommand,
  organizationCreate,
  personCreate,
  type AddonBrain,
  type Catalog,
  type HumanActor,
} from '@hfos/core/server';
import { asWorker, rows, sql } from '@hfos/db/client';
import { closeTestDbs, createTestUser, testDbs, type TestUser } from '@hfos/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addonBrainWorker } from '../src/addons/brain';
import type { HandlerMap } from '../src/handlers/types';
import { processJobs } from '../src/jobs';
import { processOnce } from '../src/outbox';
import { testServices, type TestServices } from './helpers';

const api = () => testDbs().api.db;
const admin = () => testDbs().admin.db;
const meta = () => ({ correlationId: randomUUID(), channel: 'test' as const });
const human = (u: TestUser): HumanActor => ({
  type: 'human',
  userId: u.id,
  email: u.email,
  claims: u.claims,
});

const BRAIN: AddonBrain = {
  job: 'You help a small business turn what happens with its customers into posts worth sharing, and keep its team on top of the follow-ups.',
  wakesOn: ['person.created', 'task.created'],
  reads: [],
  doesAlone: ['task.create'],
  suggests: [],
};
const DESIGN_BRAIN: AddonBrain = {
  job: 'You help a small business look good: you design its pictures, flyers and posts, and keep every design on brand.',
  wakesOn: [],
  reads: [],
  doesAlone: ['task.create'],
  suggests: [],
};
const catalog: Catalog = ADDON_CATALOG.map((m) =>
  m.id === 'socialcontent'
    ? { ...m, brain: BRAIN }
    : m.id === 'design'
      ? { ...m, brain: DESIGN_BRAIN }
      : m,
);
const brains = addonBrainWorker(catalog);
const handlers: HandlerMap = Object.fromEntries(
  [...brains.wokenBy].map(([t, ids]) => [t, brains.wake(t, ids)]),
);

const usage = { inputTokens: 2000, outputTokens: 200, cacheReadTokens: 0, cacheWriteTokens: 0 };
const calling = (...toolCalls: AiToolCall[]): AiTurn => ({
  text: '',
  toolCalls,
  stopReason: 'tool_use',
  usage,
});
const done = (text: string): AiTurn => ({ text, toolCalls: [], stopReason: 'end_turn', usage });

/** What the tools answered last round, by call id, as the model reads them. */
function resultsOf(request: AiRequest): Map<string, { content: unknown; isError: boolean }> {
  const last = request.messages[request.messages.length - 1];
  const out = new Map<string, { content: unknown; isError: boolean }>();
  if (last && Array.isArray(last.content))
    for (const c of last.content)
      if (c.type === 'tool_result')
        out.set(c.callId, { content: JSON.parse(c.content) as unknown, isError: !!c.isError });
  return out;
}

/** Whether the AI being asked is one another AI handed work to. */
const helping = (request: AiRequest) =>
  (request.system ?? '').includes('Another add-on’s AI is asking you');

/**
 * A model that, on its first turn, makes a task for the newest contact and leaves an idea about them; or, with a
 * script, does what the script says.
 */
class LookingAi implements AiProvider {
  readonly id = 'looking';
  readonly model = 'claude-sonnet-test';
  readonly requests: AiRequest[] = [];
  script: ((request: AiRequest) => AiTurn) | null = null;
  async stream(request: AiRequest): Promise<AiTurn> {
    this.requests.push(request);
    if (this.script) return this.script(request);
    const last = request.messages[request.messages.length - 1];
    const answering =
      !!last && Array.isArray(last.content) && last.content.some((c) => c.type === 'tool_result');
    if (answering)
      return {
        text: 'Made a task and left one idea.',
        toolCalls: [],
        stopReason: 'end_turn',
        usage,
      };
    const personId = /New contact: Dale Burroughs \[person ([0-9a-f-]{36})\]/.exec(
      request.context ?? '',
    )?.[1];
    if (!personId) return { text: 'Nothing new.', toolCalls: [], stopReason: 'end_turn', usage };
    return {
      text: '',
      toolCalls: [
        {
          id: 'c1',
          name: 'do_task_create',
          arguments: { title: 'Call Dale Burroughs back', personId },
        },
        {
          id: 'c2',
          name: 'leave_idea',
          arguments: {
            title: 'Welcome Dale Burroughs',
            words:
              'Dale just became a customer. A short welcome post would show new customers you notice them.',
            sources: { people: [personId] },
            like_key: 'welcome-dale',
          },
        },
      ],
      stopReason: 'tool_use',
      usage,
    };
  }
}

let ai: LookingAi;
let s: TestServices;
let owner: TestUser;
let ws: string;
let org: string;

async function outbox() {
  const runner = `vitest-brain-${randomUUID().slice(0, 8)}`;
  await rows(
    admin(),
    sql`update app.outbox set locked_at = now(), locked_by = ${runner}
        where status = 'pending' and workspace_id = ${ws}`,
  );
  await processOnce({ ...s, handlers, workerId: runner, batchSize: 100, reservedOnly: true });
}

/** Runs the business's waiting AI jobs now, whenever they were due. */
async function runAiJobs() {
  const runner = `vitest-brain-${randomUUID().slice(0, 8)}`;
  await rows(
    admin(),
    sql`update app.scheduled_jobs set run_at = now(), locked_at = now(), locked_by = ${runner}
        where status = 'pending' and workspace_id = ${ws} and kind like 'addon_ai.%'`,
  );
  return processJobs({
    ...s,
    jobs: brains.jobs,
    workerId: runner,
    batchSize: 20,
    reservedOnly: true,
  });
}

const waitingLooks = () =>
  rows<{ run_at: Date; payload: Record<string, unknown>; addon_id: string }>(
    admin(),
    sql`select run_at, payload, addon_id from app.scheduled_jobs
        where workspace_id = ${ws} and kind = ${ADDON_AI_JOBS.look} and status = 'pending'`,
  );

const looks = () =>
  rows<{
    id: string;
    why: string;
    state: string;
    skipped: string | null;
    ideas: number;
    did: number;
  }>(
    admin(),
    sql`select id, why, state, skipped, ideas, did from app.addon_ai_looks
        where workspace_id = ${ws} order by started_at`,
  );

const addPerson = (firstName: string, lastName: string) =>
  executeCommand(
    api(),
    personCreate,
    { workspaceId: ws, firstName, lastName },
    human(owner),
    meta(),
  ).then((r) => (r.output as { personId: string }).personId);

const setAi = (on: boolean, addonId = 'socialcontent') =>
  rows(
    admin(),
    sql`insert into platform.addon_ai_switches (addon_id, ai_on) values (${addonId}, ${on})
        on conflict (addon_id) do update set ai_on = excluded.ai_on`,
  );

/** Queues Content Creator's look straight away and runs it; answers how its row ended. */
async function lookNow() {
  await rows(
    admin(),
    sql`insert into app.scheduled_jobs (organization_id, workspace_id, kind, dedupe_key, run_at, payload,
          addon_id, addon_generation)
        select ${org}, ${ws}, ${ADDON_AI_JOBS.look}, ${`${ws}:ai-look:socialcontent`}, now() + interval '1 hour',
          '{"why": "event"}'::jsonb, i.addon_id, i.generation
        from app.addon_installations i where i.workspace_id = ${ws} and i.addon_id = 'socialcontent'`,
  );
  await runAiJobs();
  const all = await looks();
  return all[all.length - 1]!;
}

beforeAll(async () => {
  ai = new LookingAi();
  s = testServices({ ai: { provider: ai } });
  owner = await createTestUser('brain-owner');
  const made = await executeCommand(
    api(),
    organizationCreate,
    { businessName: 'Brain Roofing' },
    human(owner),
    meta(),
  ).then((r) => r.output as { workspaceId: string; organizationId: string });
  ws = made.workspaceId;
  org = made.organizationId;
  for (const { manifest: m } of ADDON_SERVER_MODULES)
    await rows(
      admin(),
      sql`insert into app.addon_installations (workspace_id, addon_id, state, installed_version)
          values (${ws}, ${m.id}, 'enabled', ${m.version})`,
    );
}, 60_000);

afterAll(async () => {
  await rows(
    admin(),
    sql`delete from platform.addon_ai_switches where addon_id in ('socialcontent', 'design')`,
  );
  await closeTestDbs();
});

describe('an add-on’s AI', () => {
  it('waits while staff hold it', async () => {
    await setAi(false);
    await addPerson('Held', 'Back');
    await outbox();
    expect(await waitingLooks()).toEqual([]);
  });

  it('looks 10 minutes after what it watches for, gathering what happens meanwhile', async () => {
    await setAi(true);
    const before = Date.now();
    await addPerson('Dale', 'Burroughs');
    await outbox();
    await addPerson('Tess', 'Nguyen');
    await outbox();
    const waiting = await waitingLooks();
    expect(waiting).toHaveLength(1);
    expect(waiting[0]!.addon_id).toBe('socialcontent');
    expect(waiting[0]!.payload).toMatchObject({ why: 'event', eventType: 'person.created' });
    const at = new Date(waiting[0]!.run_at).getTime();
    expect(at).toBeGreaterThan(before + (ADDON_AI.gatherMinutes - 1) * 60_000);
    expect(at).toBeLessThan(Date.now() + (ADDON_AI.gatherMinutes + 1) * 60_000);
  });

  it('reads what changed, works alone, and leaves an idea made from what it read', async () => {
    await runAiJobs();
    const [look] = await looks();
    expect(look).toMatchObject({ why: 'event', state: 'done', ideas: 1, did: 1 });

    const asked = ai.requests[0]!;
    expect(asked.system).toContain(BRAIN.job);
    expect(asked.context).toMatch(/New contact: Dale Burroughs \[person [0-9a-f-]{36}\]/);
    expect(asked.context).toContain('New contact: Tess Nguyen');
    expect(asked.tools?.map((t) => t.name).sort()).toEqual(['do_task_create', 'leave_idea']);

    const [task] = await rows<{ title: string; person: string }>(
      admin(),
      sql`select t.title, p.first_name as person from app.tasks t join app.people p on p.id = t.person_id
          where t.workspace_id = ${ws}`,
    );
    expect(task).toEqual({ title: 'Call Dale Burroughs back', person: 'Dale' });

    const [idea] = await rows<{
      addon_id: string;
      title: string;
      like_key: string;
      people: number;
      cost_cents: string;
    }>(
      admin(),
      sql`select addon_id, title, like_key, cardinality(source_person_ids) as people, cost_cents::text
          from app.addon_ideas where workspace_id = ${ws}`,
    );
    expect(idea).toMatchObject({
      addon_id: 'socialcontent',
      title: 'Welcome Dale Burroughs',
      like_key: 'welcome-dale',
      people: 1,
    });

    const used = await rows<{ source: string; addon_id: string }>(
      admin(),
      sql`select source::text, addon_id from app.ai_usage where workspace_id = ${ws}`,
    );
    expect(used.length).toBe(2);
    expect(used.every((u) => u.source === 'ideas' && u.addon_id === 'socialcontent')).toBe(true);
  });

  it('never wakes itself with its own work', async () => {
    // The task it made is something it watches for, yet no look follows.
    await outbox();
    expect(await waitingLooks()).toEqual([]);
  });

  it('reads only what changed since its last look the next time', async () => {
    ai.requests.length = 0;
    await addPerson('Rita', 'Moreno');
    await outbox();
    await runAiJobs();
    const context = ai.requests[0]!.context ?? '';
    // Dale is still in its own recent ideas (Welcome Dale Burroughs), but no longer in what changed.
    const changed = context.slice(context.indexOf('What changed'), context.indexOf('Your brief'));
    expect(changed).toContain('New contact: Rita Moreno');
    expect(changed).not.toContain('Dale Burroughs');
  });
});

describe('a look is skipped', () => {
  it('while staff hold it, or the business has its ideas off', async () => {
    await setAi(false);
    expect(await lookNow()).toMatchObject({ state: 'skipped', skipped: 'held' });
    await setAi(true);
    await rows(
      admin(),
      sql`update app.addon_installations set ideas_on = false where workspace_id = ${ws} and addon_id = 'socialcontent'`,
    );
    expect(await lookNow()).toMatchObject({ state: 'skipped', skipped: 'ideas_off' });
    await rows(
      admin(),
      sql`update app.addon_installations set ideas_on = true where workspace_id = ${ws} and addon_id = 'socialcontent'`,
    );
  });

  it('once today’s money for ideas is used', async () => {
    await rows(
      admin(),
      sql`insert into app.usage_wallets (workspace_id, organization_id, ai_ideas_daily_cap_cents)
          values (${ws}, ${org}, 0)
          on conflict (workspace_id) do update set ai_ideas_daily_cap_cents = 0`,
    );
    expect(await lookNow()).toMatchObject({ state: 'skipped', skipped: 'ideas_paused' });
    await rows(
      admin(),
      sql`update app.usage_wallets set ai_ideas_daily_cap_cents = 100 where workspace_id = ${ws}`,
    );
  });

  it('once its looks for the day are used', async () => {
    await rows(
      admin(),
      sql`insert into app.addon_ai_looks (workspace_id, addon_id, why, state, finished_at)
          select ${ws}, 'socialcontent', 'event', 'done', now() from generate_series(1, ${ADDON_AI.looksPerAddonPerDay})`,
    );
    expect(await lookNow()).toMatchObject({ state: 'skipped', skipped: 'looks_used' });
  });
});

describe('the morning', () => {
  it('is planned for each business while an add-on’s AI is on, and queues its look', async () => {
    await rows(
      admin(),
      sql`delete from app.scheduled_jobs where workspace_id = ${ws} and kind like 'addon_ai.%' and status = 'pending'`,
    );
    await rows(admin(), sql`delete from app.addon_ai_looks where workspace_id = ${ws}`);
    const plan = (tx: Parameters<typeof brains.planMornings>[0]) =>
      brains.planMornings(
        tx,
        [{ workspaceId: ws, organizationId: org, timeZone: 'America/Chicago' }],
        Date.now(),
      );

    await setAi(false);
    await asWorker(testDbs().worker.db, {}, plan);
    const none = await rows(
      admin(),
      sql`select 1 from app.scheduled_jobs where workspace_id = ${ws} and kind = ${ADDON_AI_JOBS.morning} and status = 'pending'`,
    );
    expect(none).toHaveLength(0);

    await setAi(true);
    await asWorker(testDbs().worker.db, {}, plan);
    const [morning] = await rows<{ run_at: Date }>(
      admin(),
      sql`select run_at from app.scheduled_jobs where workspace_id = ${ws} and kind = ${ADDON_AI_JOBS.morning} and status = 'pending'`,
    );
    expect(morning).toBeDefined();
    const local = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Chicago',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(new Date(morning!.run_at));
    expect(local).toBe(ADDON_AI.morningAt);

    // Its morning comes: a look for Content Creator, now, then the next morning.
    await rows(
      admin(),
      sql`update app.scheduled_jobs set run_at = now()
          where workspace_id = ${ws} and kind = ${ADDON_AI_JOBS.morning} and status = 'pending'`,
    );
    const runner = `vitest-brain-${randomUUID().slice(0, 8)}`;
    await rows(
      admin(),
      sql`update app.scheduled_jobs set locked_at = now(), locked_by = ${runner}
          where status = 'pending' and workspace_id = ${ws} and kind = ${ADDON_AI_JOBS.morning}`,
    );
    await processJobs({
      ...s,
      jobs: brains.jobs,
      workerId: runner,
      batchSize: 5,
      reservedOnly: true,
    });
    const waiting = await waitingLooks();
    expect(waiting).toHaveLength(1);
    expect(waiting[0]!.payload).toMatchObject({ why: 'morning' });
    const [next] = await rows<{ run_at: Date }>(
      admin(),
      sql`select run_at from app.scheduled_jobs where workspace_id = ${ws} and kind = ${ADDON_AI_JOBS.morning} and status = 'pending'`,
    );
    expect(new Date(next!.run_at).getTime()).toBeGreaterThan(Date.now());
  });
});

describe('hand-offs', () => {
  let samId: string;

  beforeAll(async () => {
    await rows(
      admin(),
      sql`delete from app.scheduled_jobs where workspace_id = ${ws} and kind like 'addon_ai.%' and status = 'pending'`,
    );
    await rows(admin(), sql`delete from app.addon_ai_looks where workspace_id = ${ws}`);
    await setAi(true);
    await setAi(true, 'design');
    samId = await addPerson('Sam', 'Ortiz');
  });
  afterAll(() => {
    ai.script = null;
  });

  /** Design Studio's AI, when asked: a task for Sam, then hands it back. */
  const designer = (request: AiRequest): AiTurn =>
    resultsOf(request).size
      ? done('Handed back.')
      : calling(
          {
            id: 'h1',
            name: 'do_task_create',
            arguments: { title: 'Design a welcome picture for Sam', personId: samId },
          },
          {
            id: 'h2',
            name: 'hand_back',
            arguments: {
              made: 'A task to design Sam’s welcome picture.',
              did: 'Made a task to design Sam’s welcome picture',
              sources: { people: [samId] },
            },
          },
        );

  it('passes one piece of work to another add-on’s AI, and the idea shows who did what', async () => {
    ai.requests.length = 0;
    ai.script = (request) => {
      if (helping(request)) return designer(request);
      const results = resultsOf(request);
      if (results.size === 0) {
        expect(request.context).toContain('Who can help');
        expect(request.context).toContain('Design Studio (design)');
        return calling({
          id: 'a1',
          name: 'hand_off',
          arguments: {
            addon: 'design',
            ask: 'Design a welcome picture for Sam Ortiz',
            about: `Sam Ortiz [person ${samId}] is a new customer.`,
          },
        });
      }
      const handedOff = results.get('a1')?.content as { hand_off?: string } | undefined;
      if (handedOff?.hand_off)
        return calling({
          id: 'a2',
          name: 'leave_idea',
          arguments: {
            title: 'Welcome Sam with a picture',
            words:
              'Design Studio has a task to make Sam a welcome picture. Post it when it’s ready.',
            // What Design Studio read comes with its hand-off.
            sources: {},
            hand_offs: [handedOff.hand_off],
            like_key: 'welcome-sam-picture',
          },
        });
      return done('Asked Design Studio for a picture and left one idea.');
    };
    const look = await lookNow();
    expect(look).toMatchObject({ state: 'done', ideas: 1, did: 1 });

    // Design Studio's AI was asked as itself, and couldn't pass the work back.
    const asked = ai.requests.find(helping)!;
    expect(asked.system).toContain(DESIGN_BRAIN.job);
    expect(asked.messages[0]!.content).toContain(
      'AI Social Media Content Creator’s AI asks you: Design a welcome picture for Sam Ortiz',
    );
    expect(asked.tools?.map((t) => t.name).sort()).toEqual(['do_task_create', 'hand_back']);

    const [idea] = await rows<{ steps: unknown; people: string[]; cost_cents: string }>(
      admin(),
      sql`select steps, source_person_ids::text[] as people, cost_cents::text from app.addon_ideas
          where workspace_id = ${ws} and like_key = 'welcome-sam-picture'`,
    );
    expect(idea!.steps).toEqual([
      {
        addonId: 'socialcontent',
        did: 'Asked Design Studio’s AI: Design a welcome picture for Sam Ortiz',
      },
      { addonId: 'design', did: 'Made a task to design Sam’s welcome picture' },
    ]);
    expect(idea!.people).toEqual([samId]);
    expect(Number(idea!.cost_cents)).toBeGreaterThan(0);

    // The task is Design Studio's, asked by Content Creator.
    const [made] = await rows<{ addon: string; asked_by: string }>(
      admin(),
      sql`select e.payload -> '_addon' ->> 'id' as addon, e.payload -> '_askedBy' ->> 'id' as asked_by
          from app.events e join app.tasks t on t.id = e.entity_id
          where t.workspace_id = ${ws} and t.title = 'Design a welcome picture for Sam'
            and e.event_type = 'task.created'`,
    );
    expect(made).toEqual({ addon: 'design', asked_by: 'socialcontent' });

    // Design Studio's turns are charged as ideas in its name.
    const [designUse] = await rows<{ n: number }>(
      admin(),
      sql`select count(*)::int as n from app.ai_usage
          where workspace_id = ${ws} and source = 'ideas' and addon_id = 'design'`,
    );
    expect(designUse!.n).toBeGreaterThan(0);
  });

  it('never goes back to an AI already asked, nor to one that isn’t on or doesn’t exist', async () => {
    const seen: Map<string, { content: unknown; isError: boolean }>[] = [];
    ai.script = (request) => {
      // Design Studio's AI, asked, says it can't, without handing anything back.
      if (helping(request)) return done('I can’t help with that.');
      const results = resultsOf(request);
      if (results.size === 0)
        return calling(
          { id: 'b1', name: 'hand_off', arguments: { addon: 'socialcontent', ask: 'Help me' } },
          { id: 'b2', name: 'hand_off', arguments: { addon: 'realestate', ask: 'Help me' } },
          { id: 'b3', name: 'hand_off', arguments: { addon: 'design', ask: 'Help me' } },
        );
      seen.push(results);
      return done('Nobody could help.');
    };
    await setAi(false, 'design');
    // Held: Design Studio isn't among who can help, so the look offers no hand_off at all.
    ai.requests.length = 0;
    await lookNow();
    expect(ai.requests[0]!.tools?.map((t) => t.name)).not.toContain('hand_off');
    expect(seen[0]?.get('b1')?.content).toEqual({
      error: 'There’s no tool called hand_off.',
    });

    await setAi(true, 'design');
    await rows(
      admin(),
      sql`update app.addon_installations set state = 'disabled' where workspace_id = ${ws} and addon_id = 'design'`,
    );
    seen.length = 0;
    await lookNow();
    await rows(
      admin(),
      sql`update app.addon_installations set state = 'enabled' where workspace_id = ${ws} and addon_id = 'design'`,
    );
    // Off here: again nobody to hand to.
    expect(seen[0]?.get('b3')?.content).toEqual({ error: 'There’s no tool called hand_off.' });

    seen.length = 0;
    await lookNow();
    const errors = [...seen[0]!.values()].map((r) => (r.content as { error?: string }).error);
    expect(errors[0]).toMatch(/already part of this/);
    // Real Estate has an AI of its own, but staff hold it.
    expect(errors[1]).toMatch(/Real Estate Agent isn’t on in this business, or its AI is held/);
    // Design Studio, asked properly, answers without handing anything back.
    expect(errors[2]).toMatch(/Design Studio’s AI didn’t hand anything back/);
  });

  it('makes at most three in a look', async () => {
    ai.script = (request) => {
      if (helping(request)) return designer(request);
      const results = resultsOf(request);
      if (results.size === 0)
        return calling(
          ...[1, 2, 3, 4].map((n) => ({
            id: `c${n}`,
            name: 'hand_off',
            arguments: { addon: 'design', ask: `Design picture ${n} for Sam` },
          })),
        );
      const fourth = results.get('c4')!;
      expect(fourth.isError).toBe(true);
      expect((fourth.content as { error: string }).error).toMatch(
        `That’s the ${ADDON_AI.handOffsPerIdea} hand-offs a look may make`,
      );
      expect(
        [1, 2, 3].every((n) => !!(results.get(`c${n}`)?.content as { hand_off?: string }).hand_off),
      ).toBe(true);
      return done('Three hand-offs.');
    };
    expect(await lookNow()).toMatchObject({ state: 'done', did: 3 });
  });
});
