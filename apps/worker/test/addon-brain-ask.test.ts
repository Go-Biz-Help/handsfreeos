/**
 * Ask HandsFreeOS asking an add-on's own AI a question for a person (HANDSFREEOS_ADDON_TEAMWORK_IMPLEMENTATION_PLAN.md,
 * section 7, round 5), end to end over the real catalogue with Content Creator given a made-up `brain` in place of its
 * own:
 *
 *   - `ask_addon_ai` is offered, and the AI listed, only once staff turn its AI on, and only to people who may read
 *     the add-on's brief;
 *   - the AI reads its brief and its look-ups as the person asking, so what they can't see it can't either;
 *   - it changes nothing: it has no inside work, hand-offs or ideas, and takes no look;
 *   - it's charged to the business's daily AI limit as AI in the add-on, in the person's name, never as ideas;
 *   - it says plainly why it can't answer: held, off, unknown, or not theirs.
 */
import { randomUUID } from 'node:crypto';
import type { AiProvider, AiRequest, AiToolCall, AiTurn } from '@hfos/ai';
import {
  ADDON_CATALOG,
  ADDON_SERVER_MODULES,
  assistantToolByName,
  executeCommand,
  HfosError,
  organizationCreate,
  type AddonBrain,
  type Catalog,
  type HumanActor,
} from '@hfos/core/server';
import { rows, sql } from '@hfos/db/client';
import { closeTestDbs, createTestUser, testDbs, type TestUser } from '@hfos/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { questionContext } from '../src/assistant/context';
import { lastingText } from '../src/assistant/prompt';
import type { ToolContext } from '../src/assistant/runtime';
import { createToolExecutor } from '../src/assistant/tools-write';
import { testServices, type TestServices } from './helpers';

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

const BRAIN: AddonBrain = {
  job: 'You help a small business turn what happens with its customers into posts worth sharing.',
  wakesOn: [],
  // Design Studio's brief, shared with every add-on: read as the person asking.
  reads: ['design.brief'],
  doesAlone: ['task.create'],
  suggests: [],
};
const catalog: Catalog = ADDON_CATALOG.map((m) =>
  m.id === 'socialcontent' ? { ...m, brain: BRAIN } : m,
);
const NAME = catalog.find((m) => m.id === 'socialcontent')!.name;

const usage = { inputTokens: 1500, outputTokens: 150, cacheReadTokens: 0, cacheWriteTokens: 0 };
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

/** Reads Design Studio's brief and tries to make a task on its first turn; then answers. */
class AnsweringAi implements AiProvider {
  readonly id = 'answering';
  readonly model = 'claude-sonnet-test';
  readonly requests: AiRequest[] = [];
  /** What each request read back from the tools, as it was asked (the loop goes on adding to its messages). */
  readonly results: Map<string, { content: unknown; isError: boolean }>[] = [];
  async stream(request: AiRequest): Promise<AiTurn> {
    this.requests.push(request);
    this.results.push(resultsOf(request));
    if (this.results[this.results.length - 1]!.size === 0)
      return calling(
        { id: 'r1', name: 'read_design_brief', arguments: {} },
        { id: 'd1', name: 'do_task_create', arguments: { title: 'Post the spring promo' } },
      );
    return done('Post the spring promo on Tuesday morning; your last two Tuesday posts did best.');
  }
}

let ai: AnsweringAi;
let s: TestServices;
let owner: TestUser;
let member: TestUser;
let ws: string;
let org: string;

const setAi = (on: boolean) =>
  rows(
    admin(),
    sql`insert into platform.addon_ai_switches (addon_id, ai_on) values ('socialcontent', ${on})
        on conflict (addon_id) do update set ai_on = excluded.ai_on`,
  );
const setState = (addonId: string, state: 'enabled' | 'disabled') =>
  rows(
    admin(),
    sql`update app.addon_installations set state = ${state}
        where workspace_id = ${ws} and addon_id = ${addonId}`,
  );
const forbid = (u: TestUser, permission: string, allowed: boolean | null) =>
  allowed === null
    ? rows(
        admin(),
        sql`delete from app.member_permission_overrides
            where workspace_id = ${ws} and user_id = ${u.id} and permission = ${permission}`,
      )
    : rows(
        admin(),
        sql`insert into app.member_permission_overrides (workspace_id, user_id, permission, allowed)
            values (${ws}, ${u.id}, ${permission}, ${allowed})
            on conflict (workspace_id, user_id, permission) do update set allowed = excluded.allowed`,
      );

const ctxOf = (u: TestUser): ToolContext => ({
  actor: human(u),
  workspaceId: ws,
  organizationId: org,
  correlationId: randomUUID(),
  timezone: 'America/Chicago',
});
const tool = assistantToolByName.get('ask_addon_ai')!;
const ask = (u: TestUser, question: string, addon = 'socialcontent') =>
  createToolExecutor(worker(), null, null, '', catalog, { services: s }).run(
    tool,
    { addon, question },
    ctxOf(u),
  );
/** The refusal's rule, or null when it answered. */
const refusedWith = (u: TestUser, addon = 'socialcontent') =>
  ask(u, 'What should I post?', addon).then(
    () => null,
    (e: unknown) => (e instanceof HfosError ? e.rule : String(e)),
  );

async function offeredTo(u: TestUser) {
  const context = await questionContext(worker(), human(u), ws, null, randomUUID(), new Date(), {
    catalog,
  });
  return {
    tool: context.tools.some((t) => t.name === 'ask_addon_ai'),
    listed: lastingText(context.prompt),
  };
}

beforeAll(async () => {
  ai = new AnsweringAi();
  s = testServices({ ai: { provider: ai } });
  [owner, member] = await Promise.all([
    createTestUser('ask-ai-owner'),
    createTestUser('ask-ai-member'),
  ]);
  const made = await executeCommand(
    api(),
    organizationCreate,
    { businessName: 'Ask Roofing', timezone: 'America/Chicago' },
    human(owner),
    meta(),
  ).then((r) => r.output as { workspaceId: string; organizationId: string });
  ws = made.workspaceId;
  org = made.organizationId;
  await rows(
    admin(),
    sql`insert into app.workspace_memberships (workspace_id, user_id, role) values (${ws}, ${member.id}, 'member')`,
  );
  for (const { manifest: m } of ADDON_SERVER_MODULES)
    await rows(
      admin(),
      sql`insert into app.addon_installations (workspace_id, addon_id, state, installed_version)
          values (${ws}, ${m.id}, 'enabled', ${m.version})`,
    );
}, 60_000);

afterAll(async () => {
  await rows(admin(), sql`delete from platform.addon_ai_switches where addon_id = 'socialcontent'`);
  await closeTestDbs();
});

describe('asking an add-on’s AI through Ask HandsFreeOS', () => {
  it('isn’t offered while staff hold its AI', async () => {
    await setAi(false);
    const offered = await offeredTo(owner);
    expect(offered.tool).toBe(false);
    expect(offered.listed).not.toContain('Add-on AIs you can ask');
    expect(await refusedWith(owner)).toBe('addon_ai_held');
  });

  it('answers the person from its brief and reads, as them, changing nothing', async () => {
    await setAi(true);
    const offered = await offeredTo(owner);
    expect(offered.tool).toBe(true);
    expect(offered.listed).toContain(
      `Add-on AIs you can ask (ask_addon_ai, by id):\n- ${NAME} (socialcontent): ${BRAIN.job}`,
    );

    const before = ai.requests.length;
    const out = await ask(owner, 'What should I post this week?');
    expect(out.result).toMatchObject({
      from: NAME,
      answer: 'Post the spring promo on Tuesday morning; your last two Tuesday posts did best.',
    });

    const [first] = ai.requests.slice(before);
    expect(first!.system).toContain(BRAIN.job);
    expect(first!.system).toContain('Someone on the team is asking you a question');
    expect(first!.context).toContain('Your brief (data):');
    expect(JSON.stringify(first!.messages)).toContain('What should I post this week?');
    // Only its look-ups: no inside work, no hand-offs, no ideas.
    expect(first!.tools?.map((t) => t.name)).toEqual(['read_design_brief']);
    const results = ai.results[before + 1]!;
    expect(results.get('r1')).toMatchObject({ isError: false });
    expect(results.get('d1')).toMatchObject({
      isError: true,
      content: { error: 'There’s no tool called do_task_create.' },
    });

    const [tasks] = await rows<{ n: number }>(
      admin(),
      sql`select count(*)::int as n from app.tasks where workspace_id = ${ws}`,
    );
    expect(tasks!.n).toBe(0);
    // Not a look: nothing for staff's look list, no ideas.
    const [looks] = await rows<{ n: number }>(
      admin(),
      sql`select (select count(*) from app.addon_ai_looks where workspace_id = ${ws})
               + (select count(*) from app.addon_ideas where workspace_id = ${ws}) as n`,
    );
    expect(Number(looks!.n)).toBe(0);

    // The business's daily AI limit, as AI in the add-on in the person's name; never today's money for ideas.
    const used = await rows<{ source: string; addon_id: string; user_id: string }>(
      admin(),
      sql`select source::text, addon_id, user_id from app.ai_usage where workspace_id = ${ws}`,
    );
    expect(used).toHaveLength(2);
    for (const u of used)
      expect(u).toEqual({ source: 'addon', addon_id: 'socialcontent', user_id: owner.id });
  });

  it('reads only what the person may see', async () => {
    // Marco may use Content Creator but not Design Studio: its brief is refused to him, so the AI can't read it.
    await forbid(member, 'design.use', false);
    try {
      const before = ai.requests.length;
      await ask(member, 'What should I post?');
      const read = ai.results[before + 1]!.get('r1')!;
      expect(read.isError).toBe(true);
      expect(JSON.stringify(read.content)).not.toContain('lines');
    } finally {
      await forbid(member, 'design.use', null);
    }
  });

  it('is offered only to people who may read the add-on, and says why not', async () => {
    await forbid(member, 'socialcontent.use', false);
    try {
      expect((await offeredTo(member)).tool).toBe(false);
      await expect(ask(member, 'What should I post?')).rejects.toMatchObject({
        rule: 'addon_ai_forbidden',
        message: expect.stringContaining('Settings → Team'),
      });
    } finally {
      await forbid(member, 'socialcontent.use', null);
    }
    expect((await offeredTo(member)).tool).toBe(true);

    expect(await refusedWith(owner, 'nosuch')).toBe('addon_ai_unknown');
    // Design Studio has an AI of its own, but staff hold it.
    expect(await refusedWith(owner, 'design')).toBe('addon_ai_held');
    await setState('socialcontent', 'disabled');
    try {
      expect((await offeredTo(owner)).tool).toBe(false);
      expect(await refusedWith(owner)).toBe('addon_ai_off');
    } finally {
      await setState('socialcontent', 'enabled');
    }
  });
});
