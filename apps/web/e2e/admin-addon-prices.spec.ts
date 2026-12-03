import { expect, test } from '@playwright/test';
import { WORKER } from './booking-helpers';
import { createBusiness, signUpAndConfirm } from './helpers';

/**
 * Admin → Add-on prices (/admin/addon-prices, 20261027040200): staff who manage add-ons see every built add-on with
 * who can add it, its prices and its counts. Edit prices checks what's typed before saving, and changing who can add
 * one asks first. Nothing is saved here: other specs read the real add-ons' prices and who can add them.
 */
test('Admin → Add-on prices lists the add-ons, checks typed prices, and asks before putting one on sale', async ({
  page,
}) => {
  const { email } = await signUpAndConfirm(page, 'addon-prices-staff');
  await createBusiness(page, { name: 'Prices Co' });
  const made = await page.request.post(`${WORKER}/test/staff/make-admin`, { data: { email } });
  expect(((await made.json()) as { made: number }).made).toBe(1);

  await page.goto('/admin/tickets');
  await page.getByTestId('admin-nav-addon-prices').click();
  await expect(page).toHaveURL(/\/admin\/addon-prices$/);
  await expect(page.getByRole('heading', { name: 'Add-on prices', exact: true })).toBeVisible();

  // Social Outreach: its price, what businesses see, and its counts.
  const row = page.getByTestId('addon-offer-outreach');
  await expect(row).toBeVisible();
  await expect(row.getByTestId('addon-offer-price')).toContainText('a month');
  await expect(row).toContainText('Businesses see');
  await expect(row.getByTestId('addon-offer-counts')).toContainText('using it');

  // Edit prices: a typed price that isn't an amount is said under its box, and Cancel saves nothing.
  await page.getByTestId('addon-offer-edit-outreach').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Social Outreach: prices' })).toBeVisible();
  await dialog.getByLabel('Monthly price').fill('ninety');
  await page.getByTestId('addon-offer-save').click();
  await expect(dialog.getByRole('alert')).toContainText('Type an amount');
  await dialog.getByLabel('Monthly price').fill('');
  await expect(page.getByTestId('addon-offer-paid-to-free')).toBeVisible();
  await page.getByTestId('addon-offer-sale').waitFor({ state: 'detached' });
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();

  // Who can add it: putting it on sale asks first, and Cancel leaves it as it was.
  const was = await row.getAttribute('data-selling');
  if (was !== 'on_sale') {
    await page.getByTestId('addon-offer-selling-outreach').selectOption('on_sale');
    const ask = page.getByRole('dialog');
    await expect(ask).toContainText('Put Social Outreach on sale?');
    await page.getByTestId('ask-first-no').click();
    await expect(ask).toBeHidden();
    await expect(row).toHaveAttribute('data-selling', was ?? 'hidden');
  }
});
