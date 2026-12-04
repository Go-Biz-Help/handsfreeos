import { expect, test } from '@playwright/test';
import { ownerWithSite, TURNSTILE_TEST_TOKEN, WORKER } from './booking-helpers';
import { APP, CHAT_SITE } from './chat-helpers';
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
 *
 * Answer drafts: a new review gets an answer drafted for the owner to change and post, and Draft it for me writes one
 * into the box when they're turned off.
 *
 * The embedding extras: a pop-up of recent reviews, only ones naming a team member, pasted once on the stand-in site at
 * 127.0.0.1:4191 (e2e/fixtures/chat-site.mjs). It sits in the corner it was given, in a frame just its size, closes for
 * the visit, and its view is counted.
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

test('drafts an answer to a new review for the owner to OK, and one more on request', async ({
  page,
}) => {
  const owner = await ownerWithSite(page, 'reviewdrafts', 'Review Drafts HVAC');
  const leave = async (rating: number, body: string, name: string) => {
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
  };
  await leave(5, 'Quick and tidy work.', 'Lena Ortiz');

  // The worker drafts it in the business's voice (the scripted stand-in model here), waiting for an OK.
  await page.goto(`/app/w/${owner.workspaceId}/reviews`);
  const lena = page
    .locator('[data-testid^="review-"]', { hasText: 'Quick and tidy work.' })
    .first();
  await expect(async () => {
    await page.reload();
    await expect(lena.getByTestId('review-draft')).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  await expect(lena.getByTestId('review-draft-text')).toHaveValue(
    'Thank you, Lena! We’re so glad you had a good experience.',
  );
  await expect(page.getByTestId('reviews-drafted-filter')).toContainText('1 answer drafted');
  // Changed, then posted: only now is it an answer.
  await lena.getByTestId('review-draft-text').fill('Thank you, Lena! See you next spring.');
  await lena.getByTestId('review-draft-post').click();
  await expect(lena.getByTestId('review-answer')).toContainText('See you next spring.');

  // Off: the next review waits for a person, and Draft it for me writes one into the box when asked.
  const drafts = page.getByTestId('review-drafts-switch');
  await drafts.click();
  await expect(drafts).toHaveAttribute('aria-checked', 'false');
  await leave(2, 'The van was late.', 'Omar');
  await page.reload();
  const omar = page.locator('[data-testid^="review-"]', { hasText: 'The van was late.' }).first();
  await expect(omar.getByTestId('review-draft')).toHaveCount(0);
  // Pressed again if the page was still waking up when it was first pressed.
  await expect(async () => {
    await omar.getByRole('button', { name: 'Answer' }).click({ timeout: 2_000 });
    await expect(omar.getByTestId('review-draft-ai')).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
  await omar.getByTestId('review-draft-ai').click();
  await expect(omar.getByTestId('review-answer-text')).toHaveValue(/^Omar, we’re sorry/);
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

test('a pop-up of reviews naming a team member, in the corner of the business’s site', async ({
  page,
  browser,
  request,
}) => {
  const owner = await ownerWithSite(page, 'reviewpop', 'Review Pop HVAC');
  for (const [body, name] of [
    ['Mike fixed our AC the same day.', 'Maria G.'],
    ['Quick and friendly service.', 'Sam P.'],
  ] as const) {
    const res = await fetch(`${WORKER}/public/review/${owner.site}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        rating: 5,
        body,
        name,
        shared: true,
        turnstileToken: TURNSTILE_TEST_TOKEN,
      }),
    });
    expect(res.status).toBe(200);
  }

  await page.goto(`/app/w/${owner.workspaceId}/reviews`);
  await page.getByTestId('review-website-new').click();
  await expect(page.getByTestId('review-widget-editor')).toBeVisible();
  await page.getByTestId('widget-layout-popup').click();
  await page.getByTestId('widget-corner').selectOption('left');
  await page.getByTestId('widget-keyword').fill('mike');
  await page.getByTestId('widget-keyword-add').click();
  await expect(page.getByTestId('widget-keywords')).toContainText('mike');
  // The preview: the pop-up in its corner of a stand-in page, only the review that names Mike.
  const preview = page.getByTestId('widget-preview');
  await expect(preview.getByTestId('widget-popup')).toContainText('Mike fixed our AC');
  await preview.getByTestId('widget-popup').getByRole('button', { name: /Maria/ }).click();
  await expect(preview.getByTestId('widget-filter')).toHaveText(
    'Showing reviews that mention “mike”',
  );
  await expect(preview.getByText('Quick and friendly service.')).toHaveCount(0);
  await preview.getByTestId('widget-corner-close').click();
  await page.getByTestId('widget-sites').fill('127.0.0.1:4191');
  await page.getByTestId('widget-save').click();
  await expect(page.getByTestId('widget-save')).toBeDisabled();
  await page.reload();
  await expect(page.getByTestId('widget-seen')).toContainText('Not seen on a website');

  // One line, for every page; WordPress gets the plugin and the address.
  const code = await page.locator('[title^="<script"]').getAttribute('title');
  expect(code).toContain(`${APP}/embed/v1/reviews-float.js`);
  await page.getByTestId('widget-builder').selectOption('wordpress');
  await expect(page.getByTestId('widget-builder-steps')).toContainText('HandsFreeOS Reviews');
  await expect(page.getByTestId('widget-wp-plugin')).toHaveAttribute(
    'href',
    '/embed/v1/handsfreeos-reviews.zip',
  );
  const zip = await request.get(`${APP}/embed/v1/handsfreeos-reviews.zip`);
  expect(zip.status()).toBe(200);
  expect(zip.headers()['content-type']).toBe('application/zip');

  // On the business's site: the pop-up shows in the bottom left, in a frame just its size.
  const visitor = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const site = await visitor.newPage();
  await site.goto(`${CHAT_SITE}/services/ac-tune-up?snippet=${encodeURIComponent(code!)}`);
  const box = site.locator('iframe[src*="float=1"]');
  const frame = site.frameLocator('iframe[src*="float=1"]');
  await expect(frame.getByTestId('widget-popup')).toContainText('Mike fixed our AC', {
    timeout: 15_000,
  });
  await expect.poll(() => box.evaluate((f: HTMLIFrameElement) => f.style.left)).toBe('12px');
  await expect
    .poll(() => box.evaluate((f: HTMLIFrameElement) => parseInt(f.style.width, 10)))
    .toBeGreaterThan(200);
  await expect
    .poll(() => box.evaluate((f: HTMLIFrameElement) => parseInt(f.style.width, 10)))
    .toBeLessThan(400);
  // Closed, it's gone for the visit.
  await frame.getByTestId('widget-popup-close').click();
  await expect(box).toHaveCount(0);
  await site.reload();
  await site.waitForTimeout(4_000);
  await expect(site.locator('iframe[src*="float=1"]')).toHaveCount(0);
  await visitor.close();

  // Its view on the site was counted.
  await expect
    .poll(
      async () => {
        await page.reload();
        return page.getByTestId('widget-seen').textContent();
      },
      { timeout: 15_000 },
    )
    .toContain('Seen on websites');
});
