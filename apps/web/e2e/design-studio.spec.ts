import { expect, test, type Page } from '@playwright/test';
import { WORKER } from './booking-helpers';
import { createBusiness, signUpAndConfirm } from './helpers';

/**
 * Design Studio (docs/designstudio.md): HandsFreeOS staff hand the add-on in testing to a business.
 * - Its owner starts a newsletter from New design, adds a heading and types over it, and it saves by itself: after a
 *   reload the words are still there. Undo takes a shape back off.
 * - Download hands over a PNG named after the design.
 * - Back on Designs the design has its small picture. Saved as a template, it's on Templates, and Use this template
 *   starts the next issue from it, with the same words, while the template stays.
 * - A design can be renamed and copied from its menu, and an owner can remove one.
 */
async function turnOnDesign(page: Page, email: string, workspaceId: string) {
  const made = await page.request.post(`${WORKER}/test/staff/make-admin`, { data: { email } });
  expect(((await made.json()) as { made: number }).made).toBe(1);
  await page.goto(`/admin/businesses/${workspaceId}`);
  const testing = page.getByTestId('admin-addon-testing');
  await testing.getByTestId('admin-addon-testing-design').click();
  await expect(testing).toContainText('they can add it');
  await page.goto(`/app/w/${workspaceId}/add-ons`);
  const card = page.getByTestId('addon-design');
  await page.getByTestId('addon-install-design').click();
  await expect(card.getByTestId('addon-state')).toHaveText('On', { timeout: 90_000 });
}

const saved = (page: Page) =>
  expect(page.getByTestId('design-save-state')).toHaveAttribute('data-state', 'saved');

test('an owner designs a newsletter that saves itself, downloads it, and starts the next one from it as a template', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const { email } = await signUpAndConfirm(page, 'design');
  const workspaceId = await createBusiness(page, { name: 'Bayou Plumbing' });
  await turnOnDesign(page, email, workspaceId);

  // Designs starts empty, and New design offers the sizes.
  await page.goto(`/app/w/${workspaceId}/a/design`);
  const designs = page.getByTestId('design-designs');
  await expect(designs).toContainText('No designs yet');
  await page.getByTestId('design-new').click();
  await page.getByTestId('design-size-newsletter').check({ force: true });
  await page.getByTestId('design-new-name').fill('November newsletter');
  await page.getByTestId('design-start').click();

  // The editor opens on a blank page. A heading goes on, picked, and Enter on the page types over it.
  const editor = page.getByTestId('design-editor');
  await expect(editor).toBeVisible();
  await expect(editor.getByTestId('design-name')).toHaveValue('November newsletter');
  await editor.getByTestId('design-add-heading').click();
  await expect(editor.getByTestId('design-props-title')).toBeVisible();
  await editor.getByTestId('design-page').focus();
  await page.keyboard.press('Enter');
  await editor.getByTestId('design-typing').fill('Winter is coming. Is your water heater ready?');
  await page.keyboard.press('Escape');
  await editor.getByTestId('design-rail-layers').click();
  const layers = editor.getByTestId('design-layer');
  await expect(layers).toHaveCount(1);
  await expect(layers.first()).toContainText('Winter is coming');

  // A shape goes on, and Undo takes it back off.
  await editor.getByTestId('design-rail-shapes').click();
  await editor.getByTestId('design-add-rect').click();
  await editor.getByTestId('design-rail-layers').click();
  await expect(layers).toHaveCount(2);
  await editor.getByTestId('design-undo').click();
  await expect(layers).toHaveCount(1);

  // It saves by itself, and a reload brings the same words back.
  await saved(page);
  await page.reload();
  await expect(editor).toBeVisible();
  await editor.getByTestId('design-rail-layers').click();
  await expect(layers).toHaveCount(1);
  await expect(layers.first()).toContainText('Winter is coming');

  // Download hands over a PNG named after the design, at print size.
  await editor.getByTestId('design-download').click();
  await expect(page.getByTestId('design-download-size')).toContainText('2,550 × 3,300 pixels');
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('design-download-go').click(),
  ]);
  expect(file.suggestedFilename()).toBe('November newsletter.png');

  // Back on Designs it has its small picture. Saved as a template, it's on Templates too.
  await editor.getByTestId('design-back').click();
  const card = designs.getByTestId('design-card');
  await expect(card).toHaveCount(1);
  await expect(card).toContainText('November newsletter');
  await expect(card).toContainText('Newsletter · 8.5 × 11 in');
  await expect(card.locator('img')).toBeVisible();
  await card.getByTestId('design-menu').click();
  await page.getByTestId('design-menu-template').click();
  await expect(page.getByText('November newsletter is in Templates now')).toBeVisible();
  await page.getByTestId('design-to-templates').click();
  const templates = page.getByTestId('design-templates');
  await expect(templates.getByTestId('design-card')).toHaveCount(1);

  // Use this template starts the next issue: a design of its own, with the same words.
  await templates.getByTestId('design-use-template').click();
  await expect(editor).toBeVisible();
  await expect(page).not.toHaveURL(/\/templates/);
  await editor.getByTestId('design-rail-layers').click();
  await expect(layers.first()).toContainText('Winter is coming');
  await editor.getByTestId('design-name').fill('December newsletter');
  await editor.getByTestId('design-name').blur();
  await editor.getByTestId('design-back').click();
  await expect(designs.getByTestId('design-card')).toHaveCount(2);
  await expect(designs).toContainText('December newsletter');

  // From a design's menu: a copy, then the owner removes it.
  const december = designs.getByTestId('design-card').filter({ hasText: 'December newsletter' });
  await december.getByTestId('design-menu').click();
  await page.getByTestId('design-menu-copy').click();
  await expect(designs.getByTestId('design-card')).toHaveCount(3);
  const copy = designs.getByTestId('design-card').filter({ hasText: 'Copy of December' });
  await copy.getByTestId('design-menu').click();
  await page.getByTestId('design-menu-remove').click();
  await page.getByTestId('design-remove-confirm').click();
  await expect(designs.getByTestId('design-card')).toHaveCount(2);
  await expect(page.getByTestId('design-count')).toHaveText('2 designs');
});
