/**
 * AI answer drafts for reviews (HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md, "AI answer drafts"; core's
 * reviews/answer-draft.ts). Each new public review the business can answer from here (Google's, and one left for
 * everyone on its own page) gets an answer drafted in the business's voice, kept beside it on Reviews for a person to
 * post, change or dismiss. Draft it for me (http/review-drafts.ts) writes one into the answer box the same way.
 *
 * Nothing here posts anything: the draft is words on Reviews until a person presses Post (review.reply).
 */
import {
  executeCommandIn,
  groundingBrief,
  REVIEW_ANSWER_SCHEMA,
  REVIEW_ANSWER_SYSTEM,
  reviewAnswerChecked,
  ReviewAnswerDrafted,
  reviewAnswerPrompt,
  reviewSaveDraft,
  scheduleJob,
  type ReviewToAnswer,
} from '@hfos/core/server';
import { asWorker, rows, sql, type Tx } from '@hfos/db/client';
import { AiAskError, askStructured } from '../ai/ask';
import type { AiUsageRef } from '../ai/budget';
import type { JobHandler } from '../jobs';
import { loadGrounding } from '../knowledge/grounding';
import {
  systemActor,
  tenantOf,
  workerMeta,
  type TenantScope,
  type WorkerServices,
} from '../services';

export const REVIEW_DRAFT_JOB = 'review.draft_answer';

/** Draft an answer to this review soon. One job per review, however many times it's asked for. */
export async function scheduleReviewDraft(
  tx: Tx,
  scope: TenantScope,
  reviewId: string,
): Promise<void> {
  await scheduleJob(tx, {
    kind: REVIEW_DRAFT_JOB,
    dedupeKey: `review-draft:${reviewId}`,
    runAt: new Date(),
    payload: { reviewId },
    workspaceId: scope.workspaceId,
    organizationId: scope.organizationId,
  });
}

/**
 * The business's answer to one review, as the AI writes it from the business profile and its tone of voice. Throws
 * AiAskError: `ai_unavailable`, `budget_reached`, `wallet_empty`, `provider_error`, or `bad_output` when what came
 * back can't go in the box (empty, too long, or with a blank like [Name] left in it).
 */
export async function writeReviewAnswer(
  ctx: Pick<WorkerServices, 'db' | 'ai' | 'log' | 'wallet'>,
  scope: TenantScope,
  review: ReviewToAnswer,
  usage: AiUsageRef,
): Promise<string> {
  const grounding = await asWorker(ctx.db, scope, (tx) => loadGrounding(tx, scope.workspaceId));
  const { value } = await askStructured(ctx, scope, {
    system: REVIEW_ANSWER_SYSTEM,
    context: groundingBrief(grounding),
    messages: [{ role: 'user', content: reviewAnswerPrompt(review) }],
    schema: REVIEW_ANSWER_SCHEMA,
    zod: ReviewAnswerDrafted,
    maxTokens: 600,
    usage,
    backupWhenDeclined: true,
  });
  const answer = reviewAnswerChecked(value.answer);
  if (!answer)
    throw new AiAskError('bad_output', 'The drafted answer had a blank left in it, or nothing.');
  return answer;
}

type DraftRow = {
  provider: 'google' | 'facebook' | 'own';
  rating: number | null;
  author_name: string | null;
  body: string | null;
  shared: boolean;
  reply_body: string | null;
  reply_draft: string | null;
  drafts_on: boolean;
};

/**
 * One review's draft. It stops, quietly, when there's nothing to do: drafts were turned off, the review was answered
 * or already has a draft, it was told privately, or it's Facebook's, which an app can't answer. Out of AI for today,
 * or out of balance: no draft, and the review waits for a person as it always did. A busy AI tries again later.
 */
export const reviewDraftAnswer: JobHandler = async (ctx) => {
  const scope = tenantOf(ctx.scope);
  const reviewId = String(ctx.job.payload['reviewId'] ?? '');
  const [r] = await asWorker(ctx.db, scope, (tx) =>
    rows<DraftRow>(
      tx,
      sql`select r.provider::text as provider, r.rating, r.author_name, r.body, r.shared, r.reply_body,
            r.reply_draft,
            coalesce((select s.draft_answers from app.review_ask_settings s
              where s.workspace_id = r.workspace_id), true) as drafts_on
          from app.reviews r
          where r.id = ${reviewId}::uuid and r.workspace_id = ${scope.workspaceId}`,
    ),
  );
  if (!r || !r.drafts_on || r.reply_body || r.reply_draft || !r.shared) return;
  // No AI set up for HandsFreeOS: the review waits for a person, as it always did.
  if (r.provider === 'facebook' || !ctx.ai.provider) return;
  let answer: string;
  try {
    answer = await writeReviewAnswer(
      ctx,
      scope,
      { provider: r.provider, rating: r.rating, authorName: r.author_name, body: r.body },
      { source: 'reviews' },
    );
  } catch (e) {
    if (e instanceof AiAskError && e.code === 'provider_error' && e.retryable) throw e;
    if (e instanceof AiAskError) {
      ctx.log.info({ reviewId, code: e.code }, 'no answer drafted for a review');
      return;
    }
    throw e;
  }
  await asWorker(ctx.db, scope, (tx) =>
    executeCommandIn(
      tx,
      reviewSaveDraft,
      { workspaceId: scope.workspaceId, reviewId, body: answer },
      systemActor(scope),
      workerMeta(null, ctx.job.id),
    ),
  );
};
