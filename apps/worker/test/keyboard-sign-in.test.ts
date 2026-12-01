/**
 * `POST /v1/keyboard/sign-in`: the phone keyboard's own sign-in (docs/phone-keyboard.md, "Going online"). Only for
 * whoever is signed in, only ever their own, a session apart from the app's (so neither renews the other's away),
 * and one the app can end on its own. Against the local Supabase Auth, with the worker's real admin key.
 */
import { createTokenVerifier } from '@hfos/core/server';
import {
  closeTestDbs,
  createTestUser,
  signInTestUser,
  testDbs,
  testEnv,
  type TestUser,
} from '@hfos/db/testing';
import { createClient } from '@supabase/supabase-js';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAuthAdmin } from '../src/account/auth-admin';
import { buildHttpServer } from '../src/http/server';
import { testServices } from './helpers';

let app: FastifyInstance;
let dana: TestUser;
let danaToken: string;
const env = testEnv();

const ask = (token: string | null, ip = '203.0.113.71') =>
  app.inject({
    method: 'POST',
    url: '/v1/keyboard/sign-in',
    headers: {
      'x-forwarded-for': ip,
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    payload: '{}',
  });

/** A client that keeps nothing, as the app's is when it redeems the keyboard's sign-in. */
const client = () =>
  createClient(env.supabaseUrl, env.publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

beforeAll(async () => {
  dana = await createTestUser('keyboard-sign-in-dana', { fullName: 'Dana Owner' });
  danaToken = await signInTestUser(dana);
  app = await buildHttpServer({
    ...testServices(),
    authAdmin: createAuthAdmin(env.supabaseUrl, env.secretKey),
    httpDb: testDbs().worker.db,
    verifyToken: createTokenVerifier({
      jwksUrl: `${env.supabaseUrl}/auth/v1/.well-known/jwks.json`,
      jwtIssuer: `${env.supabaseUrl}/auth/v1`,
    }),
    webOrigins: ['http://localhost:3000'],
  });
}, 120_000);

afterAll(async () => {
  await app?.close();
  await closeTestDbs();
});

describe('the keyboard’s own sign-in', () => {
  it('is refused without a sign-in', async () => {
    expect((await ask(null)).statusCode).toBe(401);
    expect((await ask('not-a-token')).statusCode).toBe(401);
  });

  it('hands the person asking a session of their own, which renews and ends apart from the app’s', async () => {
    const res = await ask(danaToken);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const { tokenHash } = res.json<{ tokenHash: string }>();
    expect(tokenHash).toBeTruthy();

    // The app redeems it once, for a session that is the asker's.
    const keyboard = client();
    const redeemed = await keyboard.auth.verifyOtp({ token_hash: tokenHash, type: 'email' });
    expect(redeemed.error).toBeNull();
    const session = redeemed.data.session!;
    expect(session.user.id).toBe(dana.id);
    expect(session.access_token).not.toBe(danaToken);
    expect(
      (await client().auth.verifyOtp({ token_hash: tokenHash, type: 'email' })).error,
    ).not.toBeNull();

    // The keyboard renews it the way it does on a phone: Supabase's token endpoint, with the refresh token.
    const renewed = await fetch(`${env.supabaseUrl}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: { apikey: env.publishableKey, 'content-type': 'application/json' },
      body: JSON.stringify({ refresh_token: session.refresh_token }),
    });
    expect(renewed.status).toBe(200);
    const fresh = (await renewed.json()) as {
      access_token: string;
      refresh_token: string;
      expires_in: number;
    };
    expect(fresh.refresh_token).not.toBe(session.refresh_token);
    expect(fresh.expires_in).toBeGreaterThan(60);

    // Turning Search everything off ends the keyboard's session alone: the app's own sign-in still works.
    const ending = client();
    await ending.auth.setSession({
      access_token: fresh.access_token,
      refresh_token: fresh.refresh_token,
    });
    expect((await ending.auth.signOut({ scope: 'local' })).error).toBeNull();
    const after = await fetch(`${env.supabaseUrl}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: { apikey: env.publishableKey, 'content-type': 'application/json' },
      body: JSON.stringify({ refresh_token: fresh.refresh_token }),
    });
    expect(after.status).toBe(400);
    expect((await ask(danaToken)).statusCode).toBe(200);
  });

  it('stops after a few in ten minutes for one person, in words that say what to do', async () => {
    const eve = await createTestUser('keyboard-sign-in-eve');
    const token = await signInTestUser(eve);
    const codes: number[] = [];
    for (let i = 0; i < 80; i++) {
      const res = await ask(token, `203.0.113.${100 + (i % 100)}`);
      codes.push(res.statusCode);
      if (res.statusCode === 429) {
        expect(res.json<{ error: { rule: string; message: string } }>().error).toMatchObject({
          rule: 'rate_limited',
          message: expect.stringContaining('Wait ten minutes') as string,
        });
        break;
      }
    }
    expect(codes[0]).toBe(200);
    expect(codes[codes.length - 1]).toBe(429);
  });
});
