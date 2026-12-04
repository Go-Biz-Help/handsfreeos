import { expect, test } from '@playwright/test';
import { ownerWithSite, TURNSTILE_TEST_TOKEN, WORKER } from './booking-helpers';
import { createBusiness, signUpAndConfirm } from './helpers';

/**
 * Reviews (M16): what customers said.
 *
 * The thing worth proving in a browser is the sign-in, because it is the part with the most moving pieces:
 * a business connects Google, the worker's stand-in page stands in for Google's, and the reviews are here
 * when it lands back. The rest — stars against thumbs, who may answer — has its own tests on the database.
 *
 * And the business's own review page (HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md part 1): low stars get a private box
 * with the public ways still under it, never instead of them (the owner's pick, 2026-12-04).
 *
 * Asking for reviews on their own (part 2) is turned on from Reviews, and stays on.
 */
test('connects Google through the sign-in and shows what people said', async ({ page }) => {
  await signUpAndConfirm(page, 'reviews');
  const workspaceId = await createBusiness(page, { name: 'Reviews HVAC' });
  await page.goto(`/app/w/${workspaceId}/reviews`);

  // Nothing yet, and the empty state says where reviews come from.
  await expect(page.getByText('Send your review page to customers')).toBeVisible();

  await page.getByRole('button', { name: 'Connect' }).first().click();
  // The worker's stand-in sign-in, in place of Google's.
  await expect(page.getByRole('heading', { name: /Sign in to Google/ })).toBeVisible();
  await page.getByRole('button', { name: 'Allow' }).click();

  await expect(page).toHaveURL(/\/reviews\?reviews=connected/);
  await expect(page.getByText('Connected')).toBeVisible();
});

test('the review page offers the public ways to everyone, and keeps what was told privately', async ({
  page,
  browser,
}) => {
  const owner = await ownerWithSite(page, 'ownreviews', 'Own Reviews HVAC');
  await page.goto(`/app/w/${owner.workspaceId}/reviews`);
  const card = page.getByTestId('review-page-card');
  await expect(card.getByTestId('review-page-open')).toHaveAttribute(
    'href',
    new RegExp(`/r/${owner.site}$`),
  );
  await expect(card.getByTestId('review-page-qr')).toBeVisible();
  // No review link yet: it says where to add one.
  await expect(card.getByTestId('review-page-no-google')).toBeVisible();

  // A customer, signed out, picks 2 stars: the private box, with a public review still right there.
  const customer = await browser.newContext();
  const theirs = await customer.newPage();
  await theirs.goto(`/r/${owner.site}`);
  await expect(theirs.getByRole('heading', { name: 'How did Own Reviews HVAC do?' })).toBeVisible();
  await theirs.getByTestId('review-star-2').click();
  await expect(theirs.getByTestId('review-private')).toBeVisible();
  await expect(theirs.getByTestId('review-public-ways')).toBeVisible();
  await theirs.getByTestId('review-post-public-here').click();
  await expect(theirs.getByTestId('review-write')).toBeVisible();
  await customer.close();

  // What they send privately goes straight through the worker (the page's Turnstile widget is Cloudflare's).
  const res = await fetch(`${WORKER}/public/review/${owner.site}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      rating: 2,
      body: 'Nobody showed up on Tuesday.',
      name: 'Sam',
      shared: false,
      phone: '(512) 555-0142',
      turnstileToken: TURNSTILE_TEST_TOKEN,
    }),
  });
  expect(res.status).toBe(200);

  await page.reload();
  await page.getByTestId('reviews-private-filter').click();
  await expect(page.getByText('Nobody showed up on Tuesday.')).toBeVisible();
  await expect(page.getByTestId('review-private')).toBeVisible();
  await expect(page.getByTestId('review-contact')).toContainText('+15125550142');
});

test('turns on asking for reviews, and it stays on', async ({ page }) => {
  const owner = await ownerWithSite(page, 'reviewasks', 'Review Asks HVAC');
  await page.goto(`/app/w/${owner.workspaceId}/reviews`);
  const card = page.getByTestId('review-ask-card');
  await expect(card.getByRole('heading', { name: 'Ask for reviews' })).toBeVisible();
  const on = card.getByTestId('review-ask-on');
  await expect(on).toHaveAttribute('aria-checked', 'false');

  await on.click();
  await expect(on).toHaveAttribute('aria-checked', 'true');
  // A job marked done is ticked to start; add an invoice paid.
  await expect(card.getByTestId('review-ask-moment-appointment_completed')).toBeChecked();
  await card.getByTestId('review-ask-moment-invoice_paid').check();
  await card.getByTestId('review-ask-delay').selectOption({ label: 'The next day' });
  await expect(card.getByTestId('review-ask-delay')).toBeEnabled();

  await page.reload();
  const again = page.getByTestId('review-ask-card');
  await expect(again.getByTestId('review-ask-on')).toHaveAttribute('aria-checked', 'true');
  await expect(again.getByTestId('review-ask-moment-invoice_paid')).toBeChecked();
  await expect(again.getByTestId('review-ask-delay')).toHaveValue('1440');
});
