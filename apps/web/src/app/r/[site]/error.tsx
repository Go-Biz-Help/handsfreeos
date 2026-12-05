'use client';
import { Button } from '@/components/ui/button';

/**
 * A review page that didn't open: the worker's limit, or the worker away. The person is a customer on a business's
 * link, so this says what to try and nothing about workspaces, as a form's page does.
 */
export default function ReviewPageError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <main
      className="mx-auto flex w-full max-w-[440px] flex-col items-center gap-3 px-6 py-12 text-center"
      data-testid="review-page-error"
    >
      <h1 className="text-xl font-semibold tracking-tight">This page didn’t open</h1>
      <p className="text-text-2">It may be busy right now. Try again in a minute.</p>
      <Button onClick={retry} className="mt-3">
        Try again
      </Button>
    </main>
  );
}
