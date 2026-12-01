/**
 * The phone keyboard's own sign-in (docs/phone-keyboard.md, "Going online"): `POST /v1/keyboard/sign-in` (bearer
 * token) → `{ tokenHash }`, a one-time sign-in for the person asking, which the app redeems with Supabase Auth
 * (`verifyOtp`) and keeps where only the HandsFreeOS keyboard on that phone reads it: the phone's keychain.
 *
 * The keyboard can't use the app's own sign-in. A sign-in is renewed by swapping its refresh token for a new one,
 * and two programs swapping the same one would sign each other out. So the keyboard gets a session of its own, made
 * the way the browser extension's is (http/extension-sign-in.ts): the hashed token of a magic link that is never
 * emailed, minted with the worker's admin key. There a person approves a prompt; here the app asks for itself, signed
 * in already, so the only sign-in this hands out is the asker's own, for the email on their account now.
 *
 * It is a sign-in like any other: it reaches what the person reaches and nothing more, the app ends it when the
 * person turns Search everything off or signs out, and Sign out everywhere ends it with the rest. Limited per
 * person, since each one minted is a session Supabase keeps: a phone asks once when the switch goes on, and again
 * only after that sign-in ended. Every answer is no-store. Nothing about the token is stored here.
 */
import rateLimit from '@fastify/rate-limit';
import { HfosError } from '@hfos/core/server';
import { asUser, rows, sql } from '@hfos/db/client';
import type { FastifyInstance } from 'fastify';
import { KeyedLimiter } from '../chat/limiter';
import { errorMessage } from '../outbox';
import { authenticate, type HttpDeps } from './common';

const MIN = 60_000;

/** Limits, per worker machine (tests and local runs scale them with the booking page's factor). */
export const KEYBOARD_SIGN_IN_LIMITS = {
  /** From one address: a few phones behind one network turning it on. */
  perIp: { max: 20, timeWindow: MIN },
  /** For one person: turning it on, off and on again, on a couple of phones. */
  perPerson: { max: 6, timeWindow: 10 * MIN },
} as const;

const unavailable = () =>
  HfosError.rule(
    'sign_in_unavailable',
    503,
    'HandsFreeOS couldn’t connect the keyboard just now. Try again in a minute.',
  );

export async function registerKeyboardSignInRoutes(
  app: FastifyInstance,
  deps: HttpDeps,
): Promise<void> {
  const factor = Math.max(1, Math.floor(deps.booking?.limitFactor ?? 1));
  const limiter = new KeyedLimiter();
  const scaled = (r: { max: number; timeWindow: number }) => ({
    max: r.max * factor,
    timeWindow: r.timeWindow,
  });

  await app.register(async (scoped) => {
    await scoped.register(rateLimit, { global: false });
    scoped.post(
      '/v1/keyboard/sign-in',
      { config: { rateLimit: scaled(KEYBOARD_SIGN_IN_LIMITS.perIp) } },
      async (req, reply): Promise<{ tokenHash: string }> => {
        void reply.header('cache-control', 'no-store');
        const actor = await authenticate(deps, req);
        const taken = limiter.take([
          { key: `person:${actor.userId}`, rule: scaled(KEYBOARD_SIGN_IN_LIMITS.perPerson) },
        ]);
        if (!taken.ok)
          throw HfosError.rule(
            'rate_limited',
            429,
            'The keyboard was connected a few times just now. Wait ten minutes, then turn Search everything on again.',
          );
        if (!deps.authAdmin) throw unavailable();
        // The email on the account now, never the one a token minted an hour ago says: a magic link for an address
        // nobody has would be a link to a new account.
        // Read as the person: their own row is theirs to see, and the worker on its own sees nobody outside a business.
        const [person] = await asUser(deps.httpDb, actor.claims, (tx) =>
          rows<{ email: string | null }>(
            tx,
            sql`select email::text as email from app.users where id = ${actor.userId}::uuid and deleted_at is null`,
          ),
        );
        if (!person?.email) throw HfosError.unauthenticated();
        try {
          return { tokenHash: await deps.authAdmin.mintSignIn(person.email) };
        } catch (e) {
          req.log.warn({ err: errorMessage(e) }, 'could not make the keyboard’s sign-in');
          throw unavailable();
        }
      },
    );
  });
}
