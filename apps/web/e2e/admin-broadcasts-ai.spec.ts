import { expect, test } from '@playwright/test';
import { WORKER } from './booking-helpers';
import { createBusiness, signUpAndConfirm } from './helpers';

/**
 * Admin → Broadcasts → Write with AI (the owner's ask, 3 Dec 2026): Write it from a few words, Improve it in one
 * press, and the boxes change only on Use this. The browser suite's AI is the scripted stand-in
 * (apps/worker/src/ai/scripted.ts BROADCAST_RULES), so its words are known.
 */
test('Write with AI writes a broadcast and improves it, and the boxes change only on Use this', async ({
  page,
}) => {
  const { email } = await signUpAndConfirm(page, 'broadcast-ai');
  await createBusiness(page, { name: 'Broadcast AI Co' });
  const made = await page.request.post(`${WORKER}/test/staff/make-admin`, { data: { email } });
  expect(((await made.json()) as { made: number }).made).toBe(1);

  await page.goto('/admin/broadcasts/new');
  const ai = page.getByTestId('broadcast-ai');
  await expect(ai).toBeVisible();
  // Nothing written yet: only Write it, and it asks for a few words first.
  await expect(page.getByTestId('broadcast-ai-improve')).toHaveCount(0);
  await page.getByTestId('broadcast-ai-write').click();
  await expect(ai.getByRole('alert')).toHaveText(
    'Say what you want to tell people, in a few words.',
  );

  await page.getByTestId('broadcast-ai-ask').fill('Video calls are now in every plan.');
  await page.getByTestId('broadcast-ai-write').click();
  const version = page.getByTestId('broadcast-ai-version');
  await expect(version.getByTestId('broadcast-ai-version-subject')).toHaveText(
    /News: Video calls are now in every plan/,
  );
  await expect(version.getByTestId('broadcast-ai-version-title')).toHaveText(
    /Video calls are now in every plan/,
  );
  await expect(page.getByTestId('broadcast-subject')).toHaveValue('');

  await page.getByTestId('broadcast-ai-use').click();
  await expect(version).toHaveCount(0);
  await expect(page.getByTestId('broadcast-subject')).toHaveValue(
    'News: Video calls are now in every plan',
  );
  await expect(page.getByTestId('broadcast-title')).toHaveValue(
    'Video calls are now in every plan',
  );
  const written = 'Video calls are now in every plan.\n\nThe HandsFreeOS team';
  await expect(page.getByTestId('broadcast-body')).toHaveValue(written);
  // The notification's own short words, apart from the email's message, with their count (the owner, 4 Dec 2026).
  await expect(page.getByTestId('broadcast-notification-text')).toHaveValue(
    'Video calls are now in every plan.',
  );
  await expect(page.getByTestId('broadcast-notification-text-count')).toHaveText('34 of 120');
  await page.getByTestId('broadcast-preview').getByRole('tab', { name: 'Notification' }).click();
  await expect(page.getByTestId('broadcast-preview-app')).toContainText(
    'Video calls are now in every plan.',
  );

  // Improve it in one press; Keep mine leaves the boxes as they were.
  await page.getByTestId('broadcast-ai-quick-shorter').click();
  await expect(version.getByTestId('broadcast-ai-version-body')).toContainText(
    '(improved: Make it shorter.)',
  );
  await page.getByTestId('broadcast-ai-keep').click();
  await expect(version).toHaveCount(0);
  await expect(page.getByTestId('broadcast-body')).toHaveValue(written);
});
