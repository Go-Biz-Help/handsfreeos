import { randomUUID } from 'node:crypto';
import {
  assistantThreadGet,
  assistantTools,
  createTokenVerifier,
  executeCommand,
  executeQuery,
  leadCreate,
  organizationCreate,
  personCreate,
  reconcile,
  type AssistantEvent,
  type HumanActor,
} from '@hfos/core/server';
import { asWorker, rows, sql } from '@hfos/db/client';
import {
  closeTestDbs,
  createTestUser,
  signInTestUser,
  testDbs,
  testEnv,
  type TestUser,
} from '@hfos/db/testing';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { consentToAssistant } from './assistant-consent';
import { ScriptedProvider, type AiProvider, type AiRequest } from '@hfos/ai';
import { SPOKEN } from '../src/assistant/prompt';
import { ASKS_PER_MINUTE, settleAssistantRuns, WARMS_PER_MINUTE } from '../src/assistant/routes';
import { CUT_OFF_BY_UPDATE } from '../src/assistant/runtime';
import { scriptedAssistant } from '../src/assistant/scripted';
import { createToolExecutor, executorFor } from '../src/assistant/tools-write';
import { buildHttpServer } from '../src/http/server';
import { setAiLimit, setBalance, testServices } from './helpers';

const env = testEnv();
const actor = (u: TestUser): HumanActor => ({
  type: 'human',
  userId: u.id,
  email: u.email,
  claims: { sub: u.id, email: u.email, role: 'authenticated', aud: 'authenticated' },
});
const meta = () => ({ correlationId: randomUUID(), channel: 'test' as const });
const api = () => testDbs().api.db;
const admin = () => testDbs().admin.db;

let owner: TestUser;
let member: TestUser;
let outsider: TestUser;
let ownerToken: string;
let memberToken: string;
let workspaceId: string;
let organizationId: string;
let mikeId: string;
let leadId: string;
let app: FastifyInstance;

async function build(
  assistant: 'scripted' | null,
  provider: AiProvider = scriptedAssistant(),
): Promise<FastifyInstance> {
  const s = testServices();
  const httpDb = testDbs().worker.db;
  return buildHttpServer({
    ...s,
    httpDb,
    verifyToken: createTokenVerifier({
      jwksUrl: `${env.supabaseUrl}/auth/v1/.well-known/jwks.json`,
      jwtIssuer: `${env.supabaseUrl}/auth/v1`,
    }),
    webOrigins: ['http://localhost:3000'],
    assistant: assistant ? { provider, tools: createToolExecutor(httpDb) } : null,
  });
}

/** Asks one question and returns the server-sent events it streamed. */
async function ask(
  token: string,
  text: string,
  extra: Record<string, unknown> = {},
  server: FastifyInstance = app,
): Promise<AssistantEvent[]> {
  const res = await server.inject({
    method: 'POST',
    url: '/v1/assistant/messages',
    headers: { authorization: `Bearer ${token}` },
    payload: { workspaceId, text, ...extra },
  });
  expect(res.statusCode).toBe(200);
  expect(res.headers['content-type']).toMatch(/text\/event-stream/);
  return res.body
    .split('\n\n')
    .filter((chunk) => chunk.startsWith('data: '))
    .map((chunk) => JSON.parse(chunk.slice(6)) as AssistantEvent);
}
const cardsOf = (events: AssistantEvent[]) =>
  events.flatMap((e) => (e.type === 'card' ? [e.card] : []));
const textOf = (events: AssistantEvent[]) =>
  events.flatMap((e) => (e.type === 'text' ? [e.delta] : [])).join('');
const decide = (
  token: string,
  id: string,
  action: 'confirm' | 'cancel' | 'undo',
  body: Record<string, unknown> = {},
) =>
  app.inject({
    method: 'POST',
    url: `/v1/assistant/tool-calls/${id}/${action}`,
    headers: { authorization: `Bearer ${token}` },
    payload: { workspaceId, ...body },
  });
const toolCall = async (id: string) =>
  (
    await rows<{ status: string; result: Record<string, unknown> | null }>(
      admin(),
      sql`select status, result from app.assistant_tool_calls where id = ${id}`,
    )
  )[0]!;

beforeAll(async () => {
  [owner, member, outsider] = await Promise.all([
    createTestUser('assistant-owner'),
    createTestUser('assistant-member'),
    createTestUser('assistant-outsider'),
  ]);
  await consentToAssistant(owner, member, outsider);
  const { output } = await executeCommand(
    api(),
    organizationCreate,
    { businessName: 'Assistant Test HVAC' },
    actor(owner),
    meta(),
  );
  workspaceId = output.workspaceId;
  organizationId = output.organizationId;
  await rows(
    admin(),
    sql`insert into app.workspace_memberships (workspace_id, user_id, role) values (${workspaceId}, ${member.id}, 'member')`,
  );
  mikeId = (
    await executeCommand(
      api(),
      personCreate,
      { workspaceId, firstName: 'Mike', lastName: 'Johnson', phone: '(713) 555-0142' },
      actor(owner),
      meta(),
    )
  ).output.personId;
  leadId = (
    await executeCommand(
      api(),
      leadCreate,
      { workspaceId, title: 'Roof replacement', personId: mikeId, valueCents: 1_250_000 },
      actor(owner),
      meta(),
    )
  ).output.leadId;
  [ownerToken, memberToken] = await Promise.all([signInTestUser(owner), signInTestUser(member)]);
  app = await build('scripted');
});
afterAll(async () => {
  await app?.close();
  await closeTestDbs();
});

describe('the Assistant', () => {
  it('has an executor for every tool it can offer', () => {
    expect(assistantTools.map((t) => t.name).filter((n) => !executorFor(n))).toEqual([]);
  });

  it('writes its answer to be heard when the question was asked out loud', async () => {
    const contexts: string[] = [];
    const inner = scriptedAssistant();
    const listening = await build('scripted', {
      ...inner,
      stream: (request, options) => {
        contexts.push(request.context ?? '');
        return inner.stream(request, options);
      },
    });
    try {
      await ask(ownerToken, 'What needs attention?', { spoken: true }, listening);
      expect(contexts.at(-1)).toContain(SPOKEN);
      await ask(ownerToken, 'What needs attention?', {}, listening);
      expect(contexts.at(-1)).not.toContain(SPOKEN);
    } finally {
      await listening.close();
    }
  });

  it('answers a question with a card built from real records', async () => {
    // The worker files the Action Center's items as things happen; here, the way it does it.
    await asWorker(testDbs().worker.db, { workspaceId, organizationId }, (tx) =>
      reconcile(tx, workspaceId, 'all', new Date()),
    );
    const events = await ask(ownerToken, 'What needs attention?');
    expect(events[0]).toMatchObject({ type: 'run' });
    expect(events.at(-1)).toMatchObject({ type: 'done' });
    expect(events.some((e) => e.type === 'step' && e.status === 'done')).toBe(true);
    const attention = cardsOf(events).find((c) => c.type === 'attention');
    // The new lead has no next action, so it needs one.
    expect(
      attention?.type === 'attention' && attention.items.map((i) => [i.title, i.kind]),
    ).toContainEqual(['Mike Johnson · Roof replacement', 'missing_next_action']);
  });

  it('adds a task on its own, as the person, through the Assistant, with Undo', async () => {
    const events = await ask(ownerToken, 'Create a task to call Mike back tomorrow');
    expect(textOf(events)).toMatch(/on your list/);
    const done = cardsOf(events).find((c) => c.type === 'done');
    expect(done).toMatchObject({ type: 'done', kind: 'task', title: 'Call Mike back' });
    const callId = done!.type === 'done' ? done!.toolCallId : '';
    const [audit] = await rows<{ actor_id: string; channel: string }>(
      admin(),
      sql`select actor_id, channel from app.audit_logs where workspace_id = ${workspaceId} and action = 'task.create'
          order by created_at desc limit 1`,
    );
    expect(audit).toEqual({ actor_id: owner.id, channel: 'assistant' });
    const taskId = (await toolCall(callId)).result!['taskId'] as string;

    const undo = await decide(ownerToken, callId, 'undo');
    expect(undo.statusCode).toBe(200);
    expect(undo.json()).toMatchObject({
      status: 'done',
      undone: true,
      outcome: expect.stringMatching(/gone/),
    });
    expect(await rows(admin(), sql`select id from app.tasks where id = ${taskId}`)).toHaveLength(0);
    expect((await decide(ownerToken, callId, 'undo')).statusCode).toBe(409);
  });

  it('never texts without a number, and says why on the card', async () => {
    const events = await ask(ownerToken, 'Text him that Priya can come by at 4', {
      page: { type: 'person', id: mikeId },
    });
    const card = cardsOf(events).find((c) => c.type === 'confirm');
    expect(card).toMatchObject({ tool: 'send_text', confirmLabel: '', editable: false });
    expect(card?.type === 'confirm' && card.warnings[0]?.kind).toBe('blocked');
    expect(
      await rows(admin(), sql`select id from app.messages where workspace_id = ${workspaceId}`),
    ).toHaveLength(0);
  });

  it('moves a lead only after Confirm, once, and lets Cancel stop the next one', async () => {
    const page = { type: 'lead', id: leadId };
    const first = await ask(ownerToken, 'Move it to Contacted', { page });
    const card = cardsOf(first).find((c) => c.type === 'confirm');
    expect(card).toMatchObject({
      tool: 'move_lead',
      stageTo: 'Contacted',
      confirmLabel: 'Move lead',
    });
    const stageOf = async () =>
      (
        await rows<{ name: string }>(
          admin(),
          sql`select s.name from app.leads l join app.pipeline_stages s on s.id = l.stage_id where l.id = ${leadId}`,
        )
      )[0]!.name;
    expect(await stageOf()).not.toBe('Contacted');

    const id = card!.type === 'confirm' ? card!.toolCallId : '';
    const ok = await decide(ownerToken, id, 'confirm');
    expect(ok.json()).toMatchObject({ status: 'confirmed', outcome: 'Moved to Contacted' });
    expect(await stageOf()).toBe('Contacted');
    expect((await decide(ownerToken, id, 'confirm')).statusCode).toBe(409);
    const [audit] = await rows<{ actor_id: string; channel: string }>(
      admin(),
      sql`select actor_id, channel from app.audit_logs where workspace_id = ${workspaceId} and action = 'lead.move_stage'
          order by created_at desc limit 1`,
    );
    expect(audit).toEqual({ actor_id: owner.id, channel: 'assistant' });

    const second = await ask(ownerToken, 'Move it to Estimate sent', { page });
    const next = cardsOf(second).find((c) => c.type === 'confirm');
    const nextId = next!.type === 'confirm' ? next!.toolCallId : '';
    expect((await decide(ownerToken, nextId, 'cancel')).json()).toMatchObject({
      status: 'cancelled',
    });
    expect(await stageOf()).toBe('Contacted');
  });

  it('keeps a card waiting through a follow-up, until a newer answer’s card replaces it', async () => {
    const page = { type: 'lead', id: leadId } as const;
    const first = await ask(ownerToken, 'Move it to Won', { page });
    const threadId = first[0]!.type === 'run' ? first[0]!.threadId : '';
    const card = cardsOf(first).find((c) => c.type === 'confirm');
    const id = card!.type === 'confirm' ? card!.toolCallId : '';
    // A question that shows no card leaves it waiting.
    await ask(ownerToken, 'What needs attention?', { threadId });
    expect((await toolCall(id)).status).toBe('awaiting_confirmation');
    // An answer with a card of its own replaces it: only the newest can be confirmed.
    const again = await ask(ownerToken, 'Move it to Won', { threadId, page });
    const newer = cardsOf(again).find((c) => c.type === 'confirm');
    const newerId = newer!.type === 'confirm' ? newer!.toolCallId : '';
    expect(newerId).not.toBe(id);
    expect((await toolCall(id)).status).toBe('expired');
    expect((await toolCall(newerId)).status).toBe('awaiting_confirmation');
    expect((await decide(ownerToken, id, 'confirm')).statusCode).toBe(409);

    // The chat is saved: both questions, both answers, and the cards.
    const saved = await executeQuery(
      api(),
      assistantThreadGet,
      { workspaceId, threadId },
      actor(owner),
      meta(),
    );
    expect(saved.messages.map((m) => m.role)).toEqual([
      'user',
      'assistant',
      'user',
      'assistant',
      'user',
      'assistant',
    ]);
    expect(saved.toolCalls.find((c) => c.id === id)?.status).toBe('expired');
  });

  it('keeps chats to their person, and outsiders out', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/assistant/messages',
      headers: { authorization: `Bearer ${await signInTestUser(outsider)}` },
      payload: { workspaceId, text: 'What needs attention?' },
    });
    expect(res.statusCode).toBe(403);
    const mine = await ask(memberToken, 'What needs attention?');
    const threadId = mine[0]!.type === 'run' ? mine[0]!.threadId : '';
    await expect(
      executeQuery(api(), assistantThreadGet, { workspaceId, threadId }, actor(owner), meta()),
    ).rejects.toMatchObject({ code: 'not_found' });
  });

  it('answers one question at a time per person', async () => {
    const [thread] = await rows<{ id: string }>(
      admin(),
      sql`select id from app.assistant_threads where user_id = ${member.id} limit 1`,
    );
    await rows(
      admin(),
      sql`insert into app.assistant_runs (workspace_id, user_id, thread_id, model, correlation_id)
          values (${workspaceId}, ${member.id}, ${thread!.id}, 'scripted', gen_random_uuid())`,
    );
    const events = await ask(memberToken, 'What needs attention?');
    expect(events).toEqual([expect.objectContaining({ type: 'error', code: 'already_running' })]);
    await rows(
      admin(),
      sql`update app.assistant_runs set status = 'done' where user_id = ${member.id} and status = 'running'`,
    );
  });

  it('stops at the business’s own daily AI limit, and says when it starts again and where to raise it', async () => {
    const was = await setAiLimit(workspaceId, 0);
    try {
      const events = await ask(ownerToken, 'What needs attention?');
      expect(events).toEqual([
        expect.objectContaining({
          type: 'error',
          code: 'budget_reached',
          message:
            'This business reached the $0 daily AI limit, so the AI is paused until midnight. An owner or admin can raise the limit in Settings → Billing & Usage.',
        }),
      ]);
    } finally {
      await setAiLimit(workspaceId, was);
    }
  });

  it('stops when a business Stopped at zero has run its balance out, and says a top-up brings it back', async () => {
    const scope = { workspaceId, organizationId };
    const was = await setBalance(scope, 0);
    try {
      const events = await ask(ownerToken, 'What needs attention?');
      expect(events).toEqual([
        expect.objectContaining({
          type: 'error',
          code: 'wallet_empty',
          message:
            'Your balance has run out, so the AI has paused. Top up in Settings → Billing & Usage and it picks up where it left off.',
        }),
      ]);
    } finally {
      await setBalance(scope, was);
    }
    expect((await ask(ownerToken, 'What needs attention?')).at(-1)).toMatchObject({
      type: 'done',
    });
  });

  it('charges each question to the business’s balance, once, as one line', async () => {
    const events = await ask(ownerToken, 'What needs attention?');
    const started = events.find((e) => e.type === 'run');
    expect(started).toBeDefined();
    const runId = (started as { runId: string }).runId;
    const [run] = await rows<{ model: string; tokens: number }>(
      admin(),
      sql`select model, (input_tokens + output_tokens + cache_read_tokens + cache_write_tokens)::int as tokens
          from app.assistant_runs where id = ${runId}`,
    );
    expect(run!.tokens).toBeGreaterThan(0);
    const charged = await rows<{
      subject: string;
      amount_cents: number | string;
      entity_type: string;
    }>(
      admin(),
      sql`select subject, amount_cents, entity_type from app.usage_ledger
          where workspace_id = ${workspaceId} and entity_id = ${runId}`,
    );
    expect(charged).toEqual([
      expect.objectContaining({
        subject: 'Ask HandsFreeOS answering a question',
        entity_type: 'assistant_run',
      }),
    ]);
    expect(Number(charged[0]!.amount_cents)).toBeLessThan(0);
  });

  it('thinks harder once it reads the setup to change it, and says it is taking a little longer', async () => {
    const asked: AiRequest[] = [];
    const inner = new ScriptedProvider([
      {
        when: /change my texting/i,
        calls: () => [{ name: 'get_settings', arguments: { area: 'texting', toChange: true } }],
        reply: () => 'Here is what I would change.',
      },
      {
        when: /what are my texting/i,
        calls: () => [{ name: 'get_settings', arguments: { area: 'texting' } }],
        reply: () => 'Here is how texting is set up.',
      },
    ]);
    const careful = await build('scripted', {
      id: inner.id,
      model: inner.model,
      stream: (request, options) => {
        asked.push(request);
        return inner.stream(request, options);
      },
      thinksHarderAt: (effort) => effort === 'high',
    });
    const step = (events: AssistantEvent[]) =>
      events.flatMap((e) => (e.type === 'step' && e.id === 'careful' ? [e.status] : []));
    try {
      const changing = await ask(ownerToken, 'Change my texting rules', {}, careful);
      expect(step(changing)).toEqual(['running', 'done']);
      // From the setup's results on: the question, the call, then the results it read.
      expect(asked.map((r) => r.effortFrom ?? null)).toEqual([null, { at: 2, effort: 'high' }]);

      asked.length = 0;
      const reading = await ask(ownerToken, 'What are my texting rules?', {}, careful);
      expect(step(reading)).toEqual([]);
      expect(asked.every((r) => r.effortFrom === undefined)).toBe(true);
    } finally {
      await careful.close();
    }
  });

  it('reads ahead when the panel opens, exactly what the next question sends, once in a while', async () => {
    const warmed: AiRequest[] = [];
    const asked: AiRequest[] = [];
    const inner = scriptedAssistant();
    const reading = await build('scripted', {
      ...inner,
      stream: (request, options) => {
        asked.push(request);
        return inner.stream(request, options);
      },
      warm: async (request) => {
        warmed.push(request);
        return { inputTokens: 12, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 25_000 };
      },
    });
    const warm = () =>
      reading.inject({
        method: 'POST',
        url: '/v1/assistant/warm',
        headers: { authorization: `Bearer ${ownerToken}` },
        payload: { workspaceId },
      });
    try {
      expect((await warm()).json()).toEqual({ warmed: true });
      // What it read keeps for an hour, so the panel opening again soon reads nothing.
      expect((await warm()).json()).toEqual({ warmed: false });
      expect(warmed).toHaveLength(1);
      await ask(ownerToken, 'What needs attention?', {}, reading);
      // The cache is found only when everything before the question is the same.
      expect(warmed[0]).toMatchObject({
        system: asked[0]!.system,
        lasting: asked[0]!.lasting,
        tools: asked[0]!.tools,
        // Both kept for an hour, so the marks match too.
        cacheHour: true,
      });
      expect(asked[0]!.cacheHour).toBe(true);
      // Its tokens count toward the day's limit, as the Assistant's.
      expect(
        await rows(
          admin(),
          sql`select source::text, cache_write_tokens from app.ai_usage
              where workspace_id = ${workspaceId} and user_id = ${owner.id} and source = 'assistant'`,
        ),
      ).toEqual([{ source: 'assistant', cache_write_tokens: 25_000 }]);
    } finally {
      await reading.close();
    }
  });

  it('holds each address to a few warm-ups a minute, since reading ahead spends AI', async () => {
    const reading = await build('scripted', {
      ...scriptedAssistant(),
      stream: () => Promise.reject(new Error('not asked')),
      warm: async () => ({
        inputTokens: 1,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheWriteTokens: 1,
      }),
    });
    try {
      const codes: number[] = [];
      for (let i = 0; i <= WARMS_PER_MINUTE; i++)
        codes.push(
          (
            await reading.inject({
              method: 'POST',
              url: '/v1/assistant/warm',
              headers: { authorization: `Bearer ${memberToken}` },
              payload: { workspaceId },
            })
          ).statusCode,
        );
      expect(codes.slice(0, WARMS_PER_MINUTE).every((c) => c === 200)).toBe(true);
      expect(codes.at(-1)).toBe(429);
    } finally {
      await reading.close();
    }
  });

  it('holds each address to so many questions a minute, before anything is read', async () => {
    const asking = await build('scripted', scriptedAssistant());
    try {
      // Signed out, so each is refused at once: the limit is counted before the question is looked at.
      const codes: number[] = [];
      for (let i = 0; i <= ASKS_PER_MINUTE; i++)
        codes.push(
          (
            await asking.inject({
              method: 'POST',
              url: '/v1/assistant/messages',
              payload: { workspaceId, text: 'Hi' },
            })
          ).statusCode,
        );
      expect(codes.slice(0, ASKS_PER_MINUTE).every((c) => c === 401)).toBe(true);
      expect(codes.at(-1)).toBe(429);
    } finally {
      await asking.close();
    }
  });

  it('reads nothing ahead without their OK to use the AI', async () => {
    const newcomer = await createTestUser('assistant-newcomer');
    await rows(
      admin(),
      sql`insert into app.workspace_memberships (workspace_id, user_id, role) values (${workspaceId}, ${newcomer.id}, 'member')`,
    );
    let warms = 0;
    const inner = scriptedAssistant();
    const reading = await build('scripted', {
      ...inner,
      stream: (request, options) => inner.stream(request, options),
      warm: async () => {
        warms += 1;
        return { inputTokens: 1, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 1 };
      },
    });
    try {
      const res = await reading.inject({
        method: 'POST',
        url: '/v1/assistant/warm',
        headers: { authorization: `Bearer ${await signInTestUser(newcomer)}` },
        payload: { workspaceId },
      });
      expect(res.json()).toEqual({ warmed: false });
      expect(warms).toBe(0);
    } finally {
      await reading.close();
    }
  });

  it('reads nothing ahead once a business Stopped at zero has run its balance out', async () => {
    const broke = await createTestUser('assistant-broke');
    await rows(
      admin(),
      sql`insert into app.workspace_memberships (workspace_id, user_id, role) values (${workspaceId}, ${broke.id}, 'member')`,
    );
    await consentToAssistant(broke);
    let warms = 0;
    const inner = scriptedAssistant();
    const reading = await build('scripted', {
      ...inner,
      stream: (request, options) => inner.stream(request, options),
      warm: async () => {
        warms += 1;
        return { inputTokens: 1, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 1 };
      },
    });
    const scope = { workspaceId, organizationId };
    const was = await setBalance(scope, 0);
    try {
      const res = await reading.inject({
        method: 'POST',
        url: '/v1/assistant/warm',
        headers: { authorization: `Bearer ${await signInTestUser(broke)}` },
        payload: { workspaceId },
      });
      expect(res.json()).toEqual({ warmed: false });
      expect(warms).toBe(0);
    } finally {
      await setBalance(scope, was);
      await reading.close();
    }
  });

  it('says it is not set up when no model is configured', async () => {
    const none = await build(null);
    try {
      const res = await none.inject({
        method: 'POST',
        url: '/v1/assistant/messages',
        headers: { authorization: `Bearer ${ownerToken}` },
        payload: { workspaceId, text: 'Hello' },
      });
      expect(res.statusCode).toBe(503);
      expect(res.json()).toMatchObject({ error: { rule: 'assistant_not_configured' } });
    } finally {
      await none.close();
    }
  });
});

/**
 * Asking and leaving: the answer finishes and saves on the worker whether or not anyone is still listening, the
 * saved chat says while it's still coming (`answering`), and a shutdown lets answers finish before it stops them,
 * leaving a line saying an update cut them off.
 */
describe('asking and leaving', () => {
  const slow = (thinkMs: number) =>
    new ScriptedProvider([
      {
        when: /take your time/i,
        thinkMs,
        reply: () => 'All done. I finished while you were away.',
      },
    ]);
  const chatOf = (threadId: string) =>
    executeQuery(api(), assistantThreadGet, { workspaceId, threadId }, actor(owner), meta());
  const runOf = async (runId: string) =>
    (
      await rows<{ status: string; error: string | null }>(
        admin(),
        sql`select status, error from app.assistant_runs where id = ${runId}`,
      )
    )[0]!;

  it('finishes and saves the answer after the person leaves, and the chat says it’s coming meanwhile', async () => {
    const server = await build('scripted', slow(1_500));
    try {
      await server.listen({ port: 0, host: '127.0.0.1' });
      const address = server.server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      const leave = new AbortController();
      const res = await fetch(`http://127.0.0.1:${port}/v1/assistant/messages`, {
        method: 'POST',
        headers: { authorization: `Bearer ${ownerToken}`, 'content-type': 'application/json' },
        body: JSON.stringify({ workspaceId, text: 'Take your time: what’s new?' }),
        signal: leave.signal,
      });
      expect(res.status).toBe(200);
      // Read until the worker names the run, then leave: closing the tab, or the phone app.
      const reader = res.body!.getReader();
      let read = '';
      while (!read.includes('"type":"run"')) {
        const chunk = await reader.read();
        if (chunk.done) break;
        read += new TextDecoder().decode(chunk.value);
      }
      const run = JSON.parse(
        read
          .split('\n\n')
          .find((b) => b.includes('"type":"run"'))!
          .slice(6),
      ) as { runId: string; threadId: string };
      leave.abort();

      const meanwhile = await chatOf(run.threadId);
      expect(meanwhile.answering).toMatchObject({ runId: run.runId });
      expect(meanwhile.messages.map((m) => m.role)).toEqual(['user']);

      let landed = meanwhile;
      for (let i = 0; i < 50 && landed.answering; i++) {
        await new Promise((r) => setTimeout(r, 200));
        landed = await chatOf(run.threadId);
      }
      expect(landed.answering).toBe(null);
      expect(landed.messages.map((m) => [m.role, m.text])).toEqual([
        ['user', 'Take your time: what’s new?'],
        ['assistant', 'All done. I finished while you were away.'],
      ]);
      expect(await runOf(run.runId)).toEqual({ status: 'done', error: null });
    } finally {
      await server.close();
    }
  });

  it('lets an answer finish when the worker shuts down, if it can', async () => {
    const server = await build('scripted', slow(300));
    try {
      const asked = ask(ownerToken, 'Take your time, please', {}, server);
      await until(async () => (await runningRuns()).length === 1);
      expect(await settleAssistantRuns(10_000)).toBe(1);
      const events = await asked;
      expect(events.at(-1)).toMatchObject({ type: 'done' });
      expect(textOf(events)).toBe('All done. I finished while you were away.');
    } finally {
      await server.close();
    }
  });

  it('stops one still going when the shutdown’s grace runs out, and the chat says an update cut it off', async () => {
    const server = await build('scripted', slow(30_000));
    try {
      const asked = ask(ownerToken, 'Take your time on this one', {}, server);
      await until(async () => (await runningRuns()).length === 1);
      expect(await settleAssistantRuns(100)).toBe(1);
      const events = await asked;
      const run = events[0]!.type === 'run' ? events[0]! : null;
      expect(events.at(-1)).toEqual({ type: 'error', code: 'failed', message: CUT_OFF_BY_UPDATE });
      const saved = await chatOf(run!.threadId);
      expect(saved.answering).toBe(null);
      expect(saved.messages.at(-1)).toMatchObject({ role: 'assistant', text: CUT_OFF_BY_UPDATE });
      expect(await runOf(run!.runId)).toEqual({ status: 'failed', error: 'Cut off by a shutdown' });
      // Nothing was going: nothing to wait for.
      expect(await settleAssistantRuns(10_000)).toBe(0);
    } finally {
      await server.close();
    }
  });

  const runningRuns = () =>
    rows<{ id: string }>(
      admin(),
      sql`select id from app.assistant_runs where user_id = ${owner.id} and status = 'running'`,
    );
  async function until(ok: () => Promise<boolean>) {
    for (let i = 0; i < 100; i++) {
      if (await ok()) return;
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error('It never happened.');
  }
});
