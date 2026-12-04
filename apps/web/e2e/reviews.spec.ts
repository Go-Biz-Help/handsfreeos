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

test('puts reviews on the website: a layout, its stars, its look, the code, and hiding spam', async ({
  page,
  browser,
}) => {
  const owner = await ownerWithSite(page, 'reviewsite', 'Review Site HVAC');
  // Two public reviews on the business's own page, through the worker (the page's Turnstile widget is Cloudflare's).
  for (const [rating, body, name] of [
    [5, 'Fixed our AC the same day.', 'Maria G.'],
    [2, 'Buy cheap watches at spam dot com', 'Spammer'],
  ] as const) {
    const res = await fetch(`${WORKER}/public/review/${owner.site}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        rating,
        body,
        name,
        shared: true,
        turnstileToken: TURNSTILE_TEST_TOKEN,
      }),
    });
    expect(res.status).toBe(200);
  }

  // Hide the spam from the website, with why.
  await page.goto(`/app/w/${owner.workspaceId}/reviews`);
  const spam = page.locator('[data-testid^="review-"]', { hasText: 'Buy cheap watches' }).first();
  await spam.getByTestId('review-hide').click();
  await spam.getByTestId('review-hide-reason').selectOption('spam');
  await spam.getByTestId('review-hide-confirm').click();
  await expect(spam.getByTestId('review-hidden')).toContainText('Spam');

  // A new layout opens its editor; the preview shows the real review and never the hidden one.
  await page.getByTestId('review-website-new').click();
  await expect(page.getByTestId('review-widget-editor')).toBeVisible();
  const preview = page.getByTestId('widget-preview');
  await expect(preview.getByText('Fixed our AC the same day.')).toBeVisible();
  await expect(preview.getByText('Buy cheap watches')).toHaveCount(0);

  await page.getByTestId('widget-layout-list').click();
  await page.getByTestId('widget-min-stars').selectOption('4');
  await expect(preview.getByTestId('widget-filter')).toHaveText('Showing reviews 4 stars and up');
  await page.getByTestId('design-dark').click();
  await page.getByTestId('widget-sites').fill('reviewsite.example.com');
  await page.getByTestId('widget-save').click();
  await expect(page.getByTestId('widget-save')).toBeDisabled();

  // Saved: the sites come back as exact addresses, and the code frames the layout's own page.
  await page.reload();
  await expect(page.getByTestId('widget-sites')).toHaveValue(/https:\/\/reviewsite\.example\.com/);
  await expect(page.getByTestId('widget-layout-list')).toHaveAttribute('aria-checked', 'true');

  // The layout on its own, as a visitor sees it: the real review, the true count, and no spam.
  const widgetId = page.url().split('/').pop()!;
  const visitor = await browser.newContext();
  const theirs = await visitor.newPage();
  await theirs.goto(`/r/${owner.site}/w/${widgetId}?embed=1`);
  const shown = theirs.getByTestId('review-widget');
  await expect(shown).toHaveAttribute('data-layout', 'list');
  await expect(shown.getByText('Fixed our AC the same day.')).toBeVisible();
  await expect(shown.getByText('Buy cheap watches')).toHaveCount(0);
  await expect(shown.getByTestId('widget-summary')).toContainText('from 1 review');
  await expect(shown.getByTestId('widget-leave-review')).toHaveAttribute(
    'href',
    `/r/${owner.site}`,
  );
  await visitor.close();
});
