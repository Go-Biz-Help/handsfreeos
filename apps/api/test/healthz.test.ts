import { defineQuery, registry } from '@hfos/core/server';
import { closeTestDbs, testDbs } from '@hfos/db/testing';
import Fastify from 'fastify';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { readEnv } from '../src/env';
import { registerOperations } from '../src/routes';
import { testApp } from './helpers';

describe('GET /healthz', () => {
  let app: Awaited<ReturnType<typeof testApp>>;
  beforeAll(async () => {
    app = await testApp();
  });
  afterAll(async () => {
    await app.close();
    await closeTestDbs();
  });

  it('reports ok and echoes a correlation id', async () => {
    const res = await app.inject({ method: 'GET', url: '/healthz' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ ok: true, service: 'api' });
    expect(res.headers['x-correlation-id']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('keeps a caller-supplied correlation id only when it is a UUID', async () => {
    const id = '11111111-2222-4333-8444-555555555555';
    const kept = await app.inject({
      method: 'GET',
      url: '/healthz',
      headers: { 'x-correlation-id': id },
    });
    expect(kept.headers['x-correlation-id']).toBe(id);
    const replaced = await app.inject({
      method: 'GET',
      url: '/healthz',
      headers: { 'x-correlation-id': 'not-a-uuid; drop table' },
    });
    expect(replaced.headers['x-correlation-id']).toMatch(/^[0-9a-f-]{36}$/);
    expect(replaced.headers['x-correlation-id']).not.toContain('drop');
  });

  it('lets the browser remember the answer to "may I call this?" for a day', async () => {
    // With no Access-Control-Max-Age a browser forgets in five seconds, per operation, and asks again before
    // nearly every call the web makes.
    const res = await app.inject({
      method: 'OPTIONS',
      url: '/v1/queries/account.me',
      headers: {
        origin: 'http://localhost:3000',
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'authorization,content-type,x-correlation-id',
      },
    });
    expect(res.statusCode).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:3000');
    expect(res.headers['access-control-max-age']).toBe('86400');
  });

  it('serves the OpenAPI document with every command people run and every query', async () => {
    const res = await app.inject({ method: 'GET', url: '/openapi.json' });
    expect(res.statusCode).toBe(200);
    const paths = Object.keys(res.json().paths);
    const forPeople = registry.commands.filter((c) => (c.actors ?? ['human']).includes('human'));
    // A customer's own look-ups (their portal, Real Estate round two) are the worker's, never the API's; and a query
    // that only runs inside another (an add-on's answer to a search, `route: false`) is no one's to call.
    const queriesForPeople = registry.queries.filter(
      (q) => (q.actors ?? ['human']).includes('human') && q.route !== false,
    );
    for (const q of registry.queries.filter((x) => x.route === false))
      expect(paths, q.name).not.toContain(`/v1/queries/${q.name}`);
    const expected = [
      ...forPeople.map((c) => `/v1/commands/${c.name}`),
      ...queriesForPeople.map((q) => `/v1/queries/${q.name}`),
    ];
    expect(paths).toEqual(expect.arrayContaining(expected));
    expect(paths.filter((p) => p.startsWith('/v1/'))).toHaveLength(expected.length);
    expect(expected.length).toBeGreaterThanOrEqual(71);
  });

  it('keeps everything made for customers in their portal off the API', async () => {
    const res = await app.inject({ method: 'GET', url: '/openapi.json' });
    const paths = Object.keys(res.json().paths);
    const forCustomers = [...registry.commands, ...registry.queries]
      .filter((op) => op.actors?.includes('customer'))
      .map((op) => op.name);
    expect(forCustomers).toEqual(expect.arrayContaining(['portal.home', 'portal.message_send']));
    for (const name of forCustomers)
      expect(
        paths.filter((p) => p.endsWith(`/${name}`)),
        name,
      ).toEqual([]);
  });

  it('never mounts a query marked route: false, so it only runs inside the one that runs it', async () => {
    const shape = {
      input: z.object({ workspaceId: z.uuid() }),
      output: z.object({ ok: z.boolean() }),
      permission: null,
      scope: () => ({ kind: 'none' as const }),
      handler: async () => ({ ok: true }),
    };
    const inside = defineQuery({
      ...shape,
      name: 'test.inside',
      description: 'Inside.',
      route: false,
    });
    const open = defineQuery({ ...shape, name: 'test.open', description: 'Open.' });
    const bare = Fastify({ logger: false });
    bare.setValidatorCompiler(validatorCompiler);
    bare.setSerializerCompiler(serializerCompiler);
    bare.decorateRequest('actor', null);
    registerOperations(bare, testDbs().api.db, { commands: [], queries: [inside, open] });
    await bare.ready();
    const body = { workspaceId: '11111111-2222-4333-8444-555555555555' };
    const at = (name: string) =>
      bare.inject({ method: 'POST', url: `/v1/queries/${name}`, payload: body });
    expect((await at('test.inside')).statusCode).toBe(404);
    expect((await at('test.open')).statusCode).not.toBe(404);
    await bare.close();
  });

  it('keeps worker-only commands (carrier answers, inbound texts) off the public API', async () => {
    const res = await app.inject({ method: 'GET', url: '/openapi.json' });
    const paths = Object.keys(res.json().paths);
    const workerOnly = registry.commands
      .filter((c) => !(c.actors ?? ['human']).includes('human'))
      .map((c) => c.name);
    expect(workerOnly).toEqual(
      expect.arrayContaining(['message.receive', 'message.update_status', 'phone_number.activate']),
    );
    for (const name of workerOnly) expect(paths).not.toContain(`/v1/commands/${name}`);
    const direct = await app.inject({
      method: 'POST',
      url: '/v1/commands/message.receive',
      payload: {},
    });
    expect(direct.statusCode).toBe(404);
  });
});

describe('readEnv', () => {
  const base = {
    SUPABASE_URL: 'http://127.0.0.1:54421',
    DATABASE_URL: 'postgresql://hfos_api:x@127.0.0.1:54422/postgres',
  };
  it('refuses privileged keys in the API process', () => {
    expect(() => readEnv({ ...base, SUPABASE_SECRET_KEY: 'x' })).toThrow(/privileged/);
    expect(() => readEnv({ ...base, SUPABASE_SERVICE_ROLE_KEY: 'x' })).toThrow(/privileged/);
    // Provider credentials and the worker's sealing key belong to the worker only.
    for (const name of [
      'TWILIO_AUTH_TOKEN',
      'POSTMARK_SERVER_TOKEN',
      'GOOGLE_OAUTH_CLIENT_ID',
      'MICROSOFT_OAUTH_CLIENT_SECRET',
      'WORKER_ENCRYPTION_KEY',
      'ANTHROPIC_API_KEY',
      // Any OAuth client setting, the calendar's own Google project included, and Turnstile's keys.
      'GOOGLE_CALENDAR_OAUTH_CLIENT_ID',
      'GOOGLE_CALENDAR_OAUTH_CLIENT_SECRET',
      'ACME_OAUTH_CLIENT_ID',
      'TURNSTILE_SECRET_KEY',
      'TURNSTILE_SITE_KEY',
      // The website chat's key for hashing visitors' IP addresses.
      'CHAT_IP_KEY',
      // Expo: the worker's push access token, and EAS's build token.
      'EXPO_ACCESS_TOKEN',
      'EXPO_TOKEN',
      // HandsFreeOS's own accounts at the services add-ons connect to (Repliers).
      'ADDON_PLATFORM_KEYS',
      // HandsFreeOS's key at Unsplash, for Design Studio's free photos: the worker asks Unsplash itself.
      'UNSPLASH_ACCESS_KEY',
      // HandsFreeOS's key at fal.ai, for Design Studio's Remove background: the worker asks fal itself.
      'FAL_KEY',
      // Design Studio's free videos and music ask Coverr from the worker, never from here.
      'COVERR_API_KEY',
      // LiveKit, which carries HandsFreeOS video calls: the worker signs every ticket.
      'LIVEKIT_API_KEY',
      'LIVEKIT_API_SECRET',
      'LIVEKIT_URL',
    ])
      expect(() => readEnv({ ...base, [name]: 'x' })).toThrow(/privileged/);
    // Claude Code's own names in a developer's shell, names that merely end in OAUTH, and the phone app's public
    // build settings are fine.
    for (const name of [
      'CLAUDE_CODE_OAUTH_SCOPES',
      'CLAUDE_CODE_SDK_HAS_OAUTH_REFRESH',
      'USE_LOCAL_OAUTH',
      'EXPO_PUBLIC_API_URL',
    ])
      expect(() => readEnv({ ...base, [name]: 'x' })).not.toThrow();
  });
  it('refuses to connect as postgres and derives the JWKS url', () => {
    expect(() =>
      readEnv({ ...base, DATABASE_URL: 'postgresql://postgres:postgres@127.0.0.1:54422/postgres' }),
    ).toThrow(/postgres role/);
    expect(readEnv(base).jwksUrl).toBe('http://127.0.0.1:54421/auth/v1/.well-known/jwks.json');
  });
  it('serves the API docs everywhere but production', () => {
    expect(readEnv(base).serveDocs).toBe(true);
    expect(readEnv({ ...base, NODE_ENV: 'production' }).serveDocs).toBe(false);
  });
});
