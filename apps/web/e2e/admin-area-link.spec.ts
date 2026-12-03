import { expect, test } from '@playwright/test';
import { WORKER } from './booking-helpers';
import { createBusiness, signUpAndConfirm } from './helpers';

/**
 * The workspace switcher's Admin area link: HandsFreeOS's own support people open /admin from it, the way an
 * organization's owners and admins open its agency area. Nobody else sees it.
 */
test('the workspace switcher links HandsFreeOS support people to the admin area, and nobody else', async ({
  page,
}) => {
  const { email } = await signUpAndConfirm(page, 'admin-link');
  await createBusiness(page, { name: 'Admin Link Co' });

  // The business's owner has its agency area, and no admin area.
  await page.getByTestId('workspace-switcher').click();
  await expect(page.getByRole('link', { name: 'Agency area' })).toBeVisible();
  await expect(page.getByTestId('admin-area-link')).toHaveCount(0);

  // Made a support admin, they have it too, and it opens the support desk.
  const made = await page.request.post(`${WORKER}/test/staff/make-admin`, { data: { email } });
  expect(((await made.json()) as { made: number }).made).toBe(1);
  await page.reload();
  await page.getByTestId('workspace-switcher').click();
  await expect(page.getByText('HandsFreeOS · Support admin')).toBeVisible();
  await page.getByTestId('admin-area-link').click();
  await expect(page).toHaveURL(/\/admin\/tickets$/);
});

/**
 * Back to the app is always in sight in the Admin area: pinned at the foot of the side menu, however short the window
 * (the menu scrolls on its own instead of pushing it off the bottom), and at the foot of the phone's drawer.
 */
test('Back to the app stays in sight in the Admin area, on a short window and on a phone', async ({
  page,
}) => {
  const { email } = await signUpAndConfirm(page, 'admin-back');
  await createBusiness(page, { name: 'Admin Back Co' });
  const made = await page.request.post(`${WORKER}/test/staff/make-admin`, { data: { email } });
  expect(((await made.json()) as { made: number }).made).toBe(1);

  // A short window: the side menu is longer than it, and Back to the app still shows without scrolling.
  await page.setViewportSize({ width: 1280, height: 420 });
  await page.goto('/admin/tickets');
  const sidebar = page.getByTestId('admin-sidebar');
  await expect(sidebar.getByTestId('admin-back-to-app')).toBeInViewport();
  await page.mouse.wheel(0, 2000);
  await expect(sidebar.getByTestId('admin-back-to-app')).toBeInViewport();
  await sidebar.getByTestId('admin-back-to-app').click();
  await expect(page).toHaveURL(/\/app(\/|$)/);

  // A phone: the drawer has it too, at its foot.
  await page.setViewportSize({ width: 390, height: 560 });
  await page.goto('/admin/tickets');
  await page.getByTestId('admin-menu').click();
  const drawer = page.getByRole('dialog');
  await expect(drawer.getByTestId('admin-back-to-app')).toBeInViewport();
  await drawer.getByTestId('admin-back-to-app').click();
  await expect(page).toHaveURL(/\/app(\/|$)/);
});
