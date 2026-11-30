import { expect, test, type Page, type Request } from '@playwright/test';
import { createBusiness, signUpAndConfirm } from './helpers';

/**
 * Renewing the sign-in in an open page (lib/supabase/token). supabase-js judges a sign-in's time left by the
 * computer's clock, so on a computer an hour fast every sign-in looked spent: its own renewal timer renewed twice every
 * 30 seconds and the live connection's token check every 25 seconds renewed once more, about 6 renewals a minute all
 * day (30 Nov 2026). Its timer is off now, and the web app renews by the server's clock instead.
 */

const isRenewal = (r: Request) =>
  r.method() === 'POST' && /\/auth\/v1\/token\?grant_type=refresh_token/.test(r.url());

/** Counts the sign-in renewals the page sends from now on. */
function countRenewals(page: Page): () => number {
  let n = 0;
  page.on('request', (r) => {
    if (isRenewal(r)) n++;
  });
  return () => n;
}

test('a computer an hour fast keeps its sign-in without renewing it every 30 seconds', async ({
  page,
}) => {
  await signUpAndConfirm(page, 'clock-fast');
  const id = await createBusiness(page, { name: 'Fast Clock Plumbing' });

  const renewals = countRenewals(page);
  // The computer says it's an hour later than it is. Time keeps running from there, and its timers fire.
  await page.clock.install({ time: Date.now() + 60 * 60_000 });
  await page.goto(`/app/w/${id}`);
  // Loading renews the sign-in its clock calls spent, which says how far the clock is off.
  await expect(page.getByTestId('clock-check')).toContainText('about an hour fast');
  await expect(page.getByTestId('workspace-switcher')).toBeVisible();
  // Whatever loading set off has finished. (Before, loading alone renewed 7 times.)
  await page.waitForTimeout(3000);
  const afterLoad = renewals();
  expect(afterLoad).toBeLessThanOrEqual(3);

  // Two minutes on this computer's clock, which renewed 8 times before.
  for (let i = 0; i < 8; i++) {
    await page.clock.fastForward('00:15');
    await page.waitForTimeout(500);
  }
  expect(renewals() - afterLoad).toBe(0);

  // Still signed in: the next screen loads.
  await page.goto(`/app/w/${id}/customers`);
  await expect(page).toHaveURL(new RegExp(`/app/w/${id}/customers$`));
  await expect(page.getByText('Sign in to continue.')).toHaveCount(0);
});

test('an open page renews its sign-in on its own near the end of the hour', async ({ page }) => {
  await signUpAndConfirm(page, 'clock-renew');
  const id = await createBusiness(page, { name: 'Open Tab Roofing' });

  const renewals = countRenewals(page);
  await page.clock.install({ time: Date.now() });
  await page.goto(`/app/w/${id}`);
  await expect(page.getByTestId('workspace-switcher')).toBeVisible();
  await page.waitForTimeout(2000);
  // A right clock and a new sign-in: nothing to renew yet.
  expect(renewals()).toBe(0);

  // Most of an hour on: the page renews before the sign-in runs out, without anything being clicked.
  await page.clock.fastForward('58:00');
  await expect.poll(renewals).toBeGreaterThanOrEqual(1);
  await page.waitForTimeout(2000);
  expect(renewals()).toBeLessThanOrEqual(2);
  await expect(page.getByText('Sign in to continue.')).toHaveCount(0);
});
