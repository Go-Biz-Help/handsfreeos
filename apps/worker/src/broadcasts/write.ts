/**
 * Write with AI on Admin → Broadcasts (core's broadcasts/write.ts): staff say what they want to tell people, or how to
 * change what's there, and get back the subject, the notification title, the message and the button's words. Nothing
 * is kept; the editor shows the AI's version and Use this puts it in the boxes.
 *
 * Only staff who manage broadcasts may ask. It's HandsFreeOS's own writing, not a business's, so like support's drafts
 * (support/draft.ts) it asks the model directly: no business's daily AI limit or balance is counted.
 *
 * POST /v1/admin/broadcasts/write {mode, ask, kind, sendEmail, sendApp, subject, title, body, buttonLabel, buttonUrl}
 *   → {subject, title, body, buttonLabel}
 * 401 signed out; 403 without platform.broadcasts.manage; 400 a missing ask or nothing to improve; 429 `rate_limited`;
 * 503 `ai_not_configured` or `ai_busy`; 502 `ai_failed`.
 */
import rateLimit from '@fastify/rate-limit';
import { AiOutputError, AiProviderError, parseStructured, type AiProvider } from '@hfos/ai';
import {
  BROADCAST_WRITE_SCHEMA,
  BROADCAST_WRITE_SYSTEM,
  BroadcastWriteAnswer,
  BroadcastWriteInput,
  broadcastWritePrompt,
  checkedBroadcastWrite,
  hasStaffPermission,
  HfosError,
  type BroadcastWriteOutput,
  type BroadcastWriteRequest,
  type StaffRole,
} from '@hfos/core/server';
import { asWorker, rows, sql } from '@hfos/db/client';
import type { FastifyInstance } from 'fastify';
import { AI_BUSY_MESSAGE, AI_UNAVAILABLE_MESSAGE, BUSY_WAIT_MS, THINKING_ROOM } from '../ai/ask';
import { authenticate, parseBody, type HttpDeps } from '../http/common';

/** Asks one address may make a minute. */
export const BROADCAST_WRITE_PER_MINUTE = 20;

const FAILED = 'The AI couldn’t write that just now. Try again, or write it yourself.';

export type BroadcastWriteDeps = Pick<HttpDeps, 'httpDb' | 'ai' | 'log'> & {
  /** How long to wait before asking a busy AI once more (tests shorten it). */
  readonly busyWaitMs?: number;
};

async function mayWrite(deps: Pick<HttpDeps, 'httpDb'>, userId: string): Promise<boolean> {
  const [row] = await asWorker(deps.httpDb, {}, (tx) =>
    rows<{ role: StaffRole }>(
      tx,
      sql`select role::text as role from platform.staff where user_id = ${userId} and status = 'active'`,
    ),
  );
  return hasStaffPermission(row?.role ?? null, 'platform.broadcasts.manage');
}

/** Why there's no answer, as the page shows it. */
function failure(e: unknown): HfosError {
  if (e instanceof AiProviderError && e.retryable)
    return HfosError.rule('ai_busy', 503, AI_BUSY_MESSAGE);
  return HfosError.rule('ai_failed', 502, FAILED);
}

/** One ask, checked; asked once more when the AI was busy or wrote nothing usable. */
export async function askBroadcastWrite(
  deps: Pick<BroadcastWriteDeps, 'log' | 'busyWaitMs'>,
  provider: AiProvider,
  input: BroadcastWriteRequest,
): Promise<BroadcastWriteOutput> {
  const request = {
    system: BROADCAST_WRITE_SYSTEM,
    messages: [{ role: 'user' as const, content: broadcastWritePrompt(input) }],
    maxTokens: 3_000 + THINKING_ROOM,
    responseFormat: { schema: BROADCAST_WRITE_SCHEMA },
    askedOnce: true,
  };
  let last: unknown = null;
  for (let tries = 0; tries < 2; tries++) {
    try {
      const turn = await provider.stream(request);
      const written = checkedBroadcastWrite(parseStructured(turn, BroadcastWriteAnswer), input);
      if (written) return written;
      last = new AiOutputError('The AI wrote no message.', []);
    } catch (e) {
      if (!(e instanceof AiOutputError) && !(e instanceof AiProviderError)) throw e;
      last = e;
      if (e instanceof AiProviderError && !e.retryable) break;
      if (e instanceof AiProviderError && tries === 0)
        await new Promise((done) => setTimeout(done, deps.busyWaitMs ?? BUSY_WAIT_MS));
    }
  }
  deps.log.warn({ err: last }, 'Broadcasts: the AI couldn’t write');
  throw failure(last);
}

export async function broadcastWrite(
  deps: BroadcastWriteDeps,
  userId: string,
  input: BroadcastWriteRequest,
): Promise<BroadcastWriteOutput> {
  if (!(await mayWrite(deps, userId)))
    throw HfosError.forbidden('Only HandsFreeOS staff who send broadcasts can use this.');
  const provider = deps.ai.provider;
  if (!provider) throw HfosError.rule('ai_not_configured', 503, AI_UNAVAILABLE_MESSAGE);
  return askBroadcastWrite(deps, provider, input);
}

export async function registerBroadcastWriteRoutes(
  app: FastifyInstance,
  deps: BroadcastWriteDeps & Pick<HttpDeps, 'verifyToken'>,
): Promise<void> {
  await app.register(async (scoped) => {
    await scoped.register(rateLimit, {
      global: false,
      errorResponseBuilder: () =>
        new HfosError(
          'rule_violation',
          429,
          'That’s a lot of asks in a row. Wait a minute and try again.',
          undefined,
          'rate_limited',
        ),
    });
    const limited = {
      config: { rateLimit: { max: BROADCAST_WRITE_PER_MINUTE, timeWindow: 60_000 } },
    };
    scoped.post('/v1/admin/broadcasts/write', limited, async (req) => {
      const actor = await authenticate(deps as HttpDeps, req);
      return broadcastWrite(deps, actor.userId, parseBody(BroadcastWriteInput, req.body));
    });
  });
}
