/**
 * Write with AI on Admin → Broadcasts (broadcasts/write.ts), at its route: only staff who manage broadcasts may ask,
 * what's missing is said before the AI is asked, and the answer comes back ready for the boxes. What the AI is sent,
 * and a busy AI, are broadcast-write-ai.test.ts.
 */
import type { AiProvider, AiRequest } from '@hfos/ai';
import { createTokenVerifier } from '@hfos/core/server';
import { rows, sql } from '@hfos/db/client';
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
import { scriptedAi } from '../src/ai/scripted';
import { buildHttpServer } from '../src/http/server';
import { testServices } from './helpers';

const env = testEnv();
const admin = () => testDbs().admin.db;

let staffAdmin: TestUser;
let agent: TestUser;
let someone: TestUser;
const tokens: Record<'admin' | 'agent' | 'someone', string> = { admin: '', agent: '', someone: '' };
let app: FastifyInstance;
let noAi: FastifyInstance;

const requests: AiRequest[] = [];
const inner = scriptedAi();
const model: AiProvider = {
  id: 'recording',
  model: inner.model,
  stream: (request, options) => {
    requests.push(request);
    return inner.stream(request, options);
  },
};

const post = (server: FastifyInstance, token: string | null, payload: Record<string, unknown>) =>
  server.inject({
    method: 'POST',
    url: '/v1/admin/broadcasts/write',
    headers: token ? { authorization: `Bearer ${token}` } : {},
    payload: { kind: 'news', sendEmail: true, sendApp: true, ...payload },
  });

async function server(ai: AiProvider | null): Promise<FastifyInstance> {
  const s = testServices({ ai: { provider: ai } });
  return buildHttpServer({
    ...s,
    httpDb: testDbs().worker.db,
    verifyToken: createTokenVerifier({
      jwksUrl: `${env.supabaseUrl}/auth/v1/.well-known/jwks.json`,
      jwtIssuer: `${env.supabaseUrl}/auth/v1`,
    }),
    webOrigins: ['http://localhost:3000'],
  });
}

beforeAll(async () => {
  [staffAdmin, agent, someone] = await Promise.all([
    createTestUser('bcwrite-admin'),
    createTestUser('bcwrite-agent'),
    createTestUser('bcwrite-someone'),
  ]);
  await rows(
    admin(),
    sql`insert into platform.staff (user_id, role) values (${staffAdmin.id}, 'admin'), (${agent.id}, 'agent')
        on conflict (user_id) do update set role = excluded.role, status = 'active'`,
  );
  [tokens.admin, tokens.agent, tokens.someone] = await Promise.all([
    signInTestUser(staffAdmin),
    signInTestUser(agent),
    signInTestUser(someone),
  ]);
  [app, noAi] = await Promise.all([server(model), server(null)]);
});

afterAll(async () => {
  await Promise.all([app?.close(), noAi?.close()]);
  await closeTestDbs();
});

describe('Write with AI on Broadcasts', () => {
  it('is for staff who manage broadcasts only', async () => {
    const before = requests.length;
    expect((await post(app, null, { mode: 'write', ask: 'Hi' })).statusCode).toBe(401);
    const agentAsks = await post(app, tokens.agent, { mode: 'write', ask: 'Hi' });
    expect(agentAsks.statusCode).toBe(403);
    expect(agentAsks.json().error.message).toMatch(/staff who send broadcasts/);
    expect((await post(app, tokens.someone, { mode: 'write', ask: 'Hi' })).statusCode).toBe(403);
    expect(requests.length).toBe(before);
  });

  it('says what’s missing before asking the AI', async () => {
    const before = requests.length;
    const noAsk = await post(app, tokens.admin, { mode: 'write', ask: ' ' });
    expect(noAsk.statusCode).toBe(400);
    expect(noAsk.json().error.details).toEqual([
      expect.objectContaining({ path: 'ask', message: expect.stringMatching(/what you want/) }),
    ]);
    const nothing = await post(app, tokens.admin, { mode: 'improve' });
    expect(nothing.statusCode).toBe(400);
    expect(requests.length).toBe(before);
  });

  it('writes and improves, ready for the boxes', async () => {
    const written = await post(app, tokens.admin, {
      mode: 'write',
      ask: 'Video calls are now in every plan.',
      buttonUrl: 'https://handsfreeos.com',
    });
    expect(written.statusCode).toBe(200);
    expect(written.json()).toEqual({
      subject: 'News: Video calls are now in every plan',
      title: 'Video calls are now in every plan',
      notificationText: 'Video calls are now in every plan.',
      body: 'Video calls are now in every plan.\n\nThe HandsFreeOS team',
      buttonLabel: 'See what’s new',
    });
    const improved = await post(app, tokens.admin, {
      mode: 'improve',
      ask: 'Make it shorter.',
      subject: 'Big news',
      body: 'We added things.',
    });
    expect(improved.json()).toMatchObject({
      subject: 'Big news (improved)',
      body: 'We added things. (improved: Make it shorter.)',
      buttonLabel: '',
    });
  });

  it('says the AI isn’t set up when it isn’t', async () => {
    const res = await post(noAi, tokens.admin, { mode: 'write', ask: 'Hi' });
    expect(res.statusCode).toBe(503);
    expect(res.json().error).toMatchObject({ rule: 'ai_not_configured' });
  });
});
