import { expect, test } from '@playwright/test';
import { WORKER } from './booking-helpers';
import { createBusiness, signUpAndConfirm } from './helpers';

/**
 * Admin → Money (/admin/money, 20261027039800): HandsFreeOS's own books for staff admins. The menu opens it, the
 * dates change what it adds up, a provider's balance is typed in and counted from, a platform bill is typed in and
 * taken out of the profit (20261027040300), and the log switches views.
 */
test('Admin → Money shows the books, takes a typed balance, and lists the money log', async ({
  page,
}) => {
  const { email } = await signUpAndConfirm(page, 'money-staff');
  await createBusiness(page, { name: 'Money Co' });
  const made = await page.request.post(`${WORKER}/test/staff/make-admin`, { data: { email } });
  expect(((await made.json()) as { made: number }).made).toBe(1);

  await page.goto('/admin/tickets');
  await page.getByTestId('admin-nav-money').click();
  await expect(page).toHaveURL(/\/admin\/money$/);
  await expect(page.getByRole('heading', { name: 'Money', exact: true })).toBeVisible();
  await expect(page.getByTestId('money-tile-in')).toBeVisible();
  await expect(page.getByTestId('money-tile-profit')).toBeVisible();

  // Another stretch of dates reads again; the table view lists the chart's columns.
  await page.getByTestId('money-range-7d').click();
  await expect(page.getByTestId('money-tile-costs')).toContainText('Last 7 days');
  await page.getByTestId('money-show-table').click();
  await expect(page.getByRole('columnheader', { name: 'Day' })).toBeVisible();

  // Anthropic can't be asked, so its balance is typed in from its billing page.
  const anthropic = page.getByTestId('balance-anthropic');
  await page.getByTestId('balance-set-anthropic').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Amount left').fill('ten dollars');
  await page.getByTestId('balance-save').click();
  await expect(dialog.getByRole('alert')).toContainText('That isn’t an amount');
  await dialog.getByLabel('Amount left').fill('150.25');
  await dialog.getByLabel('Note (optional)').fill('Topped up today');
  await page.getByTestId('balance-save').click();
  await expect(dialog).toBeHidden();
  await expect(anthropic).toContainText('$150.25');
  await expect(anthropic).toContainText('Typed in');
  await expect(anthropic).toContainText('Topped up today');

  // A platform bill: typed in once, then counted in the costs from the first of the month.
  await expect(page.getByTestId('money-tile-profit')).toContainText(
    'After Stripe fees and platform bills',
  );
  await page.getByTestId('bill-set-supabase').click();
  const bill = page.getByRole('dialog');
  await bill.getByLabel('Amount', { exact: true }).fill('-5');
  await page.getByTestId('bill-save').click();
  await expect(bill.getByRole('alert')).toContainText('can’t be under zero');
  await bill.getByLabel('Amount', { exact: true }).fill('35');
  await page.getByTestId('bill-save').click();
  await expect(bill).toBeHidden();
  await expect(page.getByTestId('bill-supabase')).toContainText('$35 a month');
  // The line, and each service's share listed under it.
  await expect(page.getByTestId('money-cost-platform').locator('xpath=..')).toContainText(
    'Supabase',
  );

  // Anything else is named.
  await page.getByTestId('bill-add').click();
  await bill.getByLabel('What it’s for').fill('Google Workspace');
  await bill.getByLabel('Amount', { exact: true }).fill('14');
  await page.getByTestId('bill-every-year').click();
  await page.getByTestId('bill-save').click();
  await expect(bill).toBeHidden();
  await expect(page.getByTestId('bill-custom.google-workspace')).toContainText('$14 a year');

  // The log: payments by default, every kind on Everything.
  await expect(page.getByTestId('money-log-table')).toBeVisible();
  await page.getByTestId('money-log-everything').click();
  await expect(page.getByTestId('money-log-everything')).toHaveAttribute('aria-selected', 'true');
});
