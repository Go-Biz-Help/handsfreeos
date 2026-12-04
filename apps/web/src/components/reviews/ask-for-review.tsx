'use client';
/**
 * Ask for a review, in a customer's ⋯ menu (HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md part 2): one now, by hand, with
 * their own link to the business's review page. Asked first, since it sends the customer a message.
 */
import { MessageSquareHeart } from 'lucide-react';
import { toast } from 'sonner';
import { askFirst } from '@/components/ui/ask-first';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { apiBrowser, errorMessage, unwrap } from '@/lib/api/client';

export function AskForReviewItem({
  workspaceId,
  personId,
  name,
}: {
  workspaceId: string;
  personId: string;
  /** What to call them: their first name, or their whole name. */
  name: string;
}) {
  async function ask() {
    const yes = await askFirst({
      title: `Ask ${name} for a review?`,
      body: 'They get a text, or an email if they can’t get texts, with their own link to your review page.',
      yes: 'Ask',
    });
    if (!yes) return;
    try {
      unwrap(
        await apiBrowser().POST('/v1/commands/review_ask.send', {
          body: { workspaceId, personId },
        }),
      );
      toast.success(`Asked. ${name} gets it in a minute. See how it went on Reviews.`);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  return (
    <DropdownMenuItem onSelect={() => void ask()} data-testid="record-ask-review">
      <MessageSquareHeart className="h-4 w-4" strokeWidth={1.5} />
      Ask for a review
    </DropdownMenuItem>
  );
}
