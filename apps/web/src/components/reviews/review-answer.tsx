'use client';
/**
 * Answering one review on Reviews: the answer the AI drafted for it, waiting for an OK (Post answer, or Dismiss), or
 * the person's own answer, with Draft it for me to fill the box (HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md, "AI
 * answer drafts"). Nothing goes up until the person presses Post answer or Answer (review.reply).
 */
import { REVIEW_DRAFT_WORDS } from '@hfos/core';
import { Sparkles } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { AI_SOFT, AI_TEXT } from '@/components/workflows/chips';
import { apiBrowser, errorMessage, unwrap } from '@/lib/api/client';
import type { ReviewRow } from '@/lib/api/types';
import { reviewDraftAnswer } from '@/lib/api/worker';
import { cn } from '@/lib/utils';

export function ReviewAnswer({ workspaceId, review }: { workspaceId: string; review: ReviewRow }) {
  const router = useRouter();
  const drafted = review.replyDraft;
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(drafted ?? '');
  const [busy, setBusy] = useState<'post' | 'dismiss' | 'draft' | null>(null);

  async function post(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = text.trim();
    if (!body) return;
    setBusy('post');
    try {
      unwrap(
        await apiBrowser().POST('/v1/commands/review.reply', {
          body: { workspaceId, reviewId: review.id, body },
        }),
      );
      toast.success(
        review.provider === 'own' ? 'Answered.' : 'Answered. It goes out to where people read it.',
      );
      setOpen(false);
      router.refresh();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  async function dismiss() {
    setBusy('dismiss');
    try {
      unwrap(
        await apiBrowser().POST('/v1/commands/review.dismiss_draft', {
          body: { workspaceId, reviewId: review.id },
        }),
      );
      toast.success('Draft thrown away. The review still waits for an answer.');
      router.refresh();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  async function draftForMe() {
    setBusy('draft');
    try {
      const out = await reviewDraftAnswer({ workspaceId, reviewId: review.id });
      setText(out.answer);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  if (drafted)
    return (
      <form
        onSubmit={(e) => void post(e)}
        className="space-y-2 rounded-lg border border-[color-mix(in_oklab,#7c3aed_30%,var(--border))] p-2.5"
        data-testid="review-draft"
      >
        <p className={cn('flex items-center gap-1.5 text-[12.5px] font-medium', AI_TEXT)}>
          <span className={cn('inline-flex size-5 items-center justify-center rounded', AI_SOFT)}>
            <Sparkles className="size-3.5" aria-hidden />
          </span>
          {REVIEW_DRAFT_WORDS.waiting}
        </p>
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={4}
          required
          aria-label="The drafted answer"
          data-testid="review-draft-text"
        />
        <p className="text-[12px] text-text-3">{REVIEW_DRAFT_WORDS.readFirst}</p>
        <div className="flex flex-wrap gap-2">
          <Button
            type="submit"
            size="sm"
            loading={busy === 'post'}
            disabled={busy !== null || !text.trim()}
            data-testid="review-draft-post"
          >
            Post answer
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            loading={busy === 'dismiss'}
            disabled={busy !== null}
            onClick={() => void dismiss()}
            data-testid="review-draft-dismiss"
          >
            Dismiss
          </Button>
        </div>
      </form>
    );

  if (!open)
    return (
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
        Answer
      </Button>
    );

  return (
    <form onSubmit={(e) => void post(e)} className="space-y-2">
      <Textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={text.length > 160 ? 4 : 3}
        required
        placeholder="Write an answer…"
        aria-label="Your answer"
        focusOnOpen
        data-testid="review-answer-text"
      />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" loading={busy === 'post'} disabled={busy !== null}>
          Answer
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          loading={busy === 'draft'}
          disabled={busy !== null}
          onClick={() => void draftForMe()}
          data-testid="review-draft-ai"
        >
          <Sparkles className="size-3.5" aria-hidden />
          {text.trim() ? 'Draft another' : REVIEW_DRAFT_WORDS.draftForMe}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
