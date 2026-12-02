import { expect, test, type Page } from '@playwright/test';
import { consentToAssistant, WORKER } from './booking-helpers';
import { addPerson } from './calendar';
import { createBusiness, signUpAndConfirm } from './helpers';

/**
 * Design Studio (docs/designstudio.md): HandsFreeOS staff hand the add-on in testing to a business.
 * - Its owner starts a newsletter from New design, adds a heading and types over it, and it saves by itself: after a
 *   reload the words are still there. Undo takes a shape back off.
 * - Download hands over a PNG named after the design.
 * - Back on Designs the design has its small picture. Saved as a template, it's on Templates, and Use this template
 *   starts the next issue from it, with the same words, while the template stays.
 * - A design can be renamed and copied from its menu, and an owner can remove one.
 * - Templates opens on the ready-made ones, each drawn with the business's own details. One kind at a time narrows
 *   them. Use this template opens a design with the business's name already on it, in words that follow the brand
 *   kit until their font is changed to another.
 * - A business card gets a back from the strip of pages; each page keeps its own things. Download hands both over as
 *   one PDF, or as a zip of pictures, and Designs says it has 2 pages.
 * - A copy keeps how it started as an earlier version, and Bring this version back undoes what was done since.
 * - Put on a customer asks the worker for the file, which then shows under the customer's Files.
 * - AI words, on a box of words (the worker's scripted stand-in model): Friendlier offers two ways, the one pressed
 *   goes in the box and Undo brings the old words back; Write offers three from what was asked for.
 * - Ask HandsFreeOS opens the Assistant beside the editor, which moves over for it. A line the Assistant adds, once
 *   OK'd, shows on the page without a reload, and Undo takes it back off.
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
  // Templates opens on the ready-made ones; the business's own are under Your templates.
  await expect(templates.getByTestId('design-starter').first()).toBeVisible();
  await templates.getByTestId('design-templates-yours').click();
  await expect(page).toHaveURL(/\/templates\?show=yours/);
  await expect(templates.getByTestId('design-card')).toHaveCount(1);
  await expect(templates.getByTestId('design-count')).toHaveText('1 template');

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

test('an owner starts a flyer from a ready-made template, already in the business’s name', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const { email } = await signUpAndConfirm(page, 'design-ready');
  const workspaceId = await createBusiness(page, { name: 'Bayou Plumbing' });
  await turnOnDesign(page, email, workspaceId);

  // Templates opens on the ready-made ones, under whose brand kit they're shown in.
  await page.goto(`/app/w/${workspaceId}/a/design/templates`);
  const templates = page.getByTestId('design-templates');
  await expect(templates.getByTestId('design-templates-kit')).toBeVisible();
  const starters = templates.getByTestId('design-starter');
  await expect(templates.getByTestId('design-count')).toHaveText('42 templates');
  await expect(starters).toHaveCount(42);

  // One kind at a time, kept in the address.
  await templates.getByTestId('design-templates-flyer').click();
  await expect(page).toHaveURL(/\/templates\?kind=flyer/);
  await expect(templates.getByTestId('design-count')).toHaveText('8 templates');
  await expect(starters).toHaveCount(8);
  await expect(templates.getByTestId('design-templates-flyer')).toHaveAttribute(
    'aria-current',
    'page',
  );

  // Each one's picture is drawn here, in the browser, from the business's own details.
  const special = templates.locator('[data-starter="flyer-special"]');
  await expect(special).toContainText('Seasonal special');
  await expect(special).toContainText('Flyer');
  await expect(special.locator('[data-drawn="yes"] img')).toBeVisible({ timeout: 60_000 });

  // Use this template opens a design of its own, with the business's name already on it.
  await special.getByTestId('design-use-starter').click();
  const editor = page.getByTestId('design-editor');
  await expect(editor).toBeVisible();
  await expect(editor.getByTestId('design-name')).toHaveValue('Seasonal special');
  await editor.getByTestId('design-rail-layers').click();
  const layers = editor.getByTestId('design-layer');
  await expect(layers.filter({ hasText: 'Bayou Plumbing' })).toHaveCount(1);
  expect(await layers.count()).toBeGreaterThan(10);

  // Its words follow the brand kit's font, until they're set in another.
  await layers.filter({ hasText: 'Bayou Plumbing' }).click();
  await expect(editor.getByTestId('design-font-follows')).toBeVisible();
  await editor.getByTestId('design-font').selectOption('Lato');
  await expect(editor.getByTestId('design-font-follows')).toHaveCount(0);
  await saved(page);

  // It's a design like any other: on Designs, with its small picture.
  await editor.getByTestId('design-back').click();
  const card = page.getByTestId('design-designs').getByTestId('design-card');
  await expect(card).toHaveCount(1);
  await expect(card).toContainText('Seasonal special');
  await expect(card).toContainText('Flyer · 8.5 × 11 in');
  await expect(card.locator('img')).toBeVisible();
});

test('an owner makes a two-sided card, gets it as a PDF, goes back to an earlier version, and puts it on a customer', async ({
  page,
}) => {
  test.setTimeout(300_000);
  const { email } = await signUpAndConfirm(page, 'design-pages');
  const workspaceId = await createBusiness(page, { name: 'Bayou Plumbing' });
  await turnOnDesign(page, email, workspaceId);
  const personId = await addPerson(page, workspaceId, 'Linh', 'Nguyen');

  // A business card starts with one page. Its front gets a box.
  await page.goto(`/app/w/${workspaceId}/a/design`);
  await page.getByTestId('design-new').click();
  await page.getByTestId('design-size-card').check({ force: true });
  await page.getByTestId('design-new-name').fill('Proof card');
  await page.getByTestId('design-start').click();
  const editor = page.getByTestId('design-editor');
  await expect(editor).toBeVisible();
  const strip = editor.getByTestId('design-pages');
  await expect(strip.getByRole('listitem')).toHaveCount(1);
  await editor.getByTestId('design-rail-shapes').click();
  await editor.getByTestId('design-add-rect').click();

  // Add a page: the back shows, empty, and what's added goes on it while the front keeps its own.
  await strip.getByTestId('design-page-add').click();
  await expect(strip.getByRole('listitem')).toHaveCount(2);
  await expect(strip.getByTestId('design-page-2')).toHaveAttribute('aria-current', 'page');
  await editor.getByTestId('design-rail-layers').click();
  const layers = editor.getByTestId('design-layer');
  await expect(layers).toHaveCount(0);
  await editor.getByTestId('design-rail-shapes').click();
  await editor.getByTestId('design-add-ellipse').click();
  await editor.getByTestId('design-add-rounded').click();
  await editor.getByTestId('design-rail-layers').click();
  await expect(layers).toHaveCount(2);
  await strip.getByTestId('design-page-1').click();
  await expect(strip.getByTestId('design-page-1')).toHaveAttribute('aria-current', 'page');
  await expect(layers).toHaveCount(1);
  await saved(page);

  // Download: both pages as one PDF, or as pictures in one zip file.
  await editor.getByTestId('design-download').click();
  await page.getByTestId('design-download-pdf').check({ force: true });
  await expect(page.getByTestId('design-download-size')).toContainText('2 pages, 300 dots an inch');
  // With a print shop's edges: the picture carried past the cut, and marks where to cut.
  await page.getByTestId('design-download-edges').check({ force: true });
  const [pdf] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('design-download-go').click(),
  ]);
  expect(pdf.suggestedFilename()).toBe('Proof card.pdf');
  await editor.getByTestId('design-download').click();
  await page.getByTestId('design-download-png').check({ force: true });
  await expect(page.getByTestId('design-download-clear')).toBeAttached();
  await expect(page.getByTestId('design-download-size')).toContainText(
    '2 pictures, one for each page, in one zip file',
  );
  const [zip] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('design-download-go').click(),
  ]);
  expect(zip.suggestedFilename()).toBe('Proof card.zip');

  // Designs says it has two pages. A copy of it keeps how it started.
  await editor.getByTestId('design-back').click();
  const designs = page.getByTestId('design-designs');
  const card = designs.getByTestId('design-card');
  await expect(card).toContainText('Business card · 3.5 × 2 in · 2 pages');
  await card.getByTestId('design-menu').click();
  await page.getByTestId('design-menu-copy').click();
  await expect(card).toHaveCount(2);
  await card.filter({ hasText: 'Copy of Proof card' }).getByTestId('design-open').click();
  await expect(editor).toBeVisible();
  await expect(editor.getByTestId('design-name')).toHaveValue('Copy of Proof card');
  await expect(strip.getByRole('listitem')).toHaveCount(2);

  // Its back page is removed. Earlier versions has the copy as it started, and brings it back.
  await strip.getByTestId('design-page-2').click();
  await strip.getByTestId('design-page-remove').click();
  await expect(strip.getByRole('listitem')).toHaveCount(1);
  await saved(page);
  await editor.getByTestId('design-editor-more').click();
  await page.getByTestId('design-versions').click();
  const versions = page.getByTestId('design-version');
  await expect(versions).toHaveCount(1);
  await expect(versions).toContainText('As it was left');
  await expect(versions).toContainText('2 pages');
  await page.getByTestId('design-version-restore').click();
  await expect(page.getByText('Copy of Proof card is back to that version')).toBeVisible();
  await expect(strip.getByRole('listitem')).toHaveCount(2);
  await saved(page);

  // Put on a customer: the worker draws the PDF, and it's under her Files.
  await editor.getByTestId('design-editor-more').click();
  await page.getByTestId('design-attach').click();
  const attach = page.getByRole('dialog', { name: 'Put on a customer' });
  await attach.getByTestId('record-picker').fill('Linh');
  await attach.getByRole('option', { name: /Linh Nguyen/ }).click();
  await attach.getByTestId('design-attach-go').click();
  await expect(
    page.getByText('Copy of Proof card.pdf will be on Linh Nguyen’s page in about a minute'),
  ).toBeVisible();
  await page.goto(`/app/w/${workspaceId}/customers/people/${personId}`);
  await expect(async () => {
    await page.reload();
    await page.getByTestId('tab-files').click();
    await expect(page.getByTestId('file-grid')).toContainText('Copy of Proof card.pdf', {
      timeout: 3_000,
    });
  }).toPass({ timeout: 120_000 });
});

test('an owner has the AI write a heading’s words, and the Assistant beside the editor adds a line', async ({
  page,
}) => {
  test.setTimeout(300_000);
  const { email } = await signUpAndConfirm(page, 'design-ai');
  const workspaceId = await createBusiness(page, { name: 'Bayou Plumbing' });
  await consentToAssistant(email);
  await turnOnDesign(page, email, workspaceId);

  // A flyer with one heading on it.
  await page.goto(`/app/w/${workspaceId}/a/design`);
  await page.getByTestId('design-new').click();
  // Click, then type: the cursor starts in Name, with a flyer still picked (in Width it would pick Your own size).
  await expect(page.getByTestId('design-new-name')).toBeFocused();
  await page.getByTestId('design-new-name').fill('Spring flyer');
  await page.getByTestId('design-start').click();
  const editor = page.getByTestId('design-editor');
  await expect(editor).toBeVisible();
  await editor.getByTestId('design-add-heading').click();
  await editor.getByTestId('design-page').focus();
  await page.keyboard.press('Enter');
  await editor.getByTestId('design-typing').fill('We fix leaks fast');
  await page.keyboard.press('Escape');
  await editor.getByTestId('design-rail-layers').click();
  const layers = editor.getByTestId('design-layer');
  await expect(layers).toHaveCount(1);
  await layers.first().click();

  // AI words, on the heading: Friendlier offers two ways (never the words as they are), and nothing changes yet.
  const ai = editor.getByTestId('design-ai-words');
  await ai.getByTestId('design-ai-friendlier').click();
  await expect(ai.getByTestId('design-ai-option-0')).toHaveText('Hi neighbor! We fix leaks fast');
  await expect(ai.getByTestId('design-ai-option-1')).toBeVisible();
  await expect(ai.getByTestId('design-ai-option-2')).toHaveCount(0);
  await expect(layers.first()).not.toContainText('Hi neighbor');

  // The one pressed goes in the box, and Undo brings the old words back.
  await ai.getByTestId('design-ai-option-0').click();
  await expect(ai.getByTestId('design-ai-option-0')).toHaveAttribute('aria-pressed', 'true');
  await expect(layers.first()).toContainText('Hi neighbor! We fix leaks fast');
  await editor.getByTestId('design-undo').click();
  await expect(layers.first()).not.toContainText('Hi neighbor');
  await expect(layers.first()).toContainText('We fix leaks fast');

  // Write: three ways, from what was asked for.
  await ai.getByTestId('design-ai-ask').fill('A headline for our spring special');
  await ai.getByTestId('design-ai-write').click();
  await expect(ai.getByTestId('design-ai-option-2')).toHaveText(
    'A headline for our spring special (three)',
  );
  await ai.getByTestId('design-ai-close').click();
  await expect(ai.getByTestId('design-ai-options')).toHaveCount(0);
  await saved(page);

  // Ask HandsFreeOS opens the Assistant beside the editor, which moves over for it.
  await editor.getByTestId('design-ask').click();
  const panel = page.getByTestId('assistant-panel');
  await expect(panel).toBeVisible();
  await expect(editor).toHaveAttribute('data-beside-assistant', 'true');

  // It adds a line to the design that's open, once it's OK'd.
  const question = 'Put a line on this design that says Free estimates';
  const box = panel.getByRole('textbox', { name: 'Message the Assistant' });
  await box.fill(question);
  await box.press('Enter');
  await expect(panel.getByTestId('assistant-question').last()).toHaveText(question);
  const answer = panel.getByTestId('assistant-message').last();
  await expect(answer).toHaveAttribute('data-state', 'done');
  const change = answer.getByTestId('assistant-card-confirm');
  await expect(change).toHaveAttribute('data-status', 'awaiting_confirmation');
  // On a screen this size the editor's left panel folded away to leave the page room: Layers comes back with a
  // press, and still holds the one heading.
  await expect(layers).toHaveCount(0);
  await editor.getByTestId('design-rail-layers').click();
  await expect(layers).toHaveCount(1);
  await change.getByTestId('assistant-confirm').click();

  // The page shows it without a reload, and Undo takes it back off.
  await expect(
    page.getByText('The Assistant changed this design. Undo takes it back.'),
  ).toBeVisible();
  await expect(layers).toHaveCount(2);
  await expect(layers.filter({ hasText: 'Free estimates' })).toHaveCount(1);
  await editor.getByTestId('design-undo').click();
  await expect(layers).toHaveCount(1);
  await expect(layers.first()).toContainText('We fix leaks fast');
});
