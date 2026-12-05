/**
 * Draft it for me, in a review's answer box on Reviews (HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md, "AI answer
 * drafts"): `POST /v1/reviews/draft-answer` hands back an answer to one review, written in the business's voice the
 * way the worker drafts one for each new review (reviews/drafts.ts). Nothing is kept here: the words fill the box on
 * the person's screen, and only Answer posts them (review.reply), so they never pass the kernel unseen.
 *
 * Signed in, with reviews.manage in the business: the people who may answer its reviews. The AI's use is the
 * business's ('reviews' usage).
 */
import rateLimit from '@fastify/rate-limit';
import { HfosError } from '@hfos/core/server';
import { asWorker, rows, sql } from '@hfos/db/client';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { AI_BUDGET_MESSAGE, AI_BUSY_MESSAGE, AI_UNAVAILABLE_MESSAGE, AiAskError } from '../ai/ask';
import { writeReviewAnswer } from '../reviews/drafts';
import { authenticate, parseBody, requirePermission, type HttpDeps } from './common';

const DraftBody = z.object({ workspaceId: z.uuid(), reviewId: z.uuid() });

const failed = () =>
  HfosError.rule(
    'ai_failed',
    502,
    'The AI couldn’t draft an answer just now. Try again in a minute, or write your own.',
  );

function aiError(e: unknown): unknown {
  if (!(e instanceof AiAskError)) return e;
  switch (e.code) {
    case 'ai_unavailable':
      return HfosError.rule('ai_not_configured', 503, AI_UNAVAILABLE_MESSAGE);
    case 'budget_reached':
      return HfosError.rule('budget_reached', 429, e.message || AI_BUDGET_MESSAGE);
    case 'wallet_empty':
      return HfosError.rule('wallet_empty', 402, e.message);
    case 'provider_error':
      return e.retryable ? HfosError.rule('ai_busy', 503, AI_BUSY_MESSAGE) : failed();
    case 'bad_output':
      return failed();
  }
}

export async function registerReviewDraftRoutes(
  app: FastifyInstance,
  deps: HttpDeps,
): Promise<void> {
  await app.register(async (scoped) => {
    await scoped.register(rateLimit, { global: false });
    scoped.post(
      '/v1/reviews/draft-answer',
      // A draft, and another try or two, for each review someone is answering.
      { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } },
      async (req) => {
        const actor = await authenticate(deps, req);
        const body = parseBody(DraftBody, req.body);
        await requirePermission(deps, actor.userId, body.workspaceId, 'reviews.manage');
        if (!deps.ai.provider)
          throw HfosError.rule('ai_not_configured', 503, AI_UNAVAILABLE_MESSAGE);
        const [r] = await asWorker(deps.httpDb, { workspaceId: body.workspaceId }, (tx) =>
          rows<{
            organization_id: string;
            provider: 'google' | 'facebook' | 'own';
            rating: number | null;
            author_name: string | null;
            body: string | null;
            shared: boolean;
            reply_body: string | null;
          }>(
            tx,
            sql`select w.organization_id, r.provider::text as provider, r.rating, r.author_name, r.body,
                  r.shared, r.reply_body
                from app.reviews r join app.workspaces w on w.id = r.workspace_id
                where r.id = ${body.reviewId}::uuid and r.workspace_id = ${body.workspaceId}`,
          ),
        );
        if (!r)
          throw HfosError.notFound(
            'That review isn’t there anymore. It may have been taken down where it was posted. Refresh Reviews and try again.',
          );
        if (r.provider === 'facebook')
          throw HfosError.conflict(
            'Facebook doesn’t let apps answer reviews, so this one is answered on Facebook itself.',
            'review_not_answerable',
          );
        if (!r.shared)
          throw HfosError.conflict(
            'This was told to you privately, so there’s nowhere public to answer it. Get back to them by email or phone, from the details beside it on Reviews.',
            'review_not_answerable',
          );
        if (r.reply_body)
          throw HfosError.conflict(
            'This review already has an answer. Refresh Reviews to see it.',
            'review_answered',
          );
        try {
          const answer = await writeReviewAnswer(
            { db: deps.httpDb, ai: deps.ai, log: deps.log, wallet: deps.wallet },
            { workspaceId: body.workspaceId, organizationId: r.organization_id },
            { provider: r.provider, rating: r.rating, authorName: r.author_name, body: r.body },
            { source: 'reviews', userId: actor.userId },
          );
          return { answer };
        } catch (e) {
          throw aiError(e);
        }
      },
    );
  });
}
