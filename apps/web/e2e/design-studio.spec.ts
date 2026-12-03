import { fileURLToPath } from 'node:url';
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
 * - More to add: an icon found by its name, a QR code for a link (none without one), and a free photo from the search
 *   (the worker's stand-in library), each saying who took it. The photo is cropped to a square and shown whole again,
 *   and cut to a circle. Words get an effect. Ctrl+A picks everything, Group keeps it together and Ungroup takes it
 *   apart. It all saves, and Search everything finds the design by the words on it.
 * - AI pictures (the worker's stand-ins for the image model and the cut-out service): Make a picture asks for a few
 *   words first, then the picture lands on the page and in Your pictures while the editor stays free. Remove
 *   background puts the new picture in its place, with both kept in Your pictures.
 * - Change size, as a copy: it starts on a size the design isn't, refuses its own size, says when the copy will have
 *   room left over, and opens the copy while the first design stays.
 * - The bigger brand kit: a new heading starts in the kit's heading font and follows it, while other words stay in
 *   the kit's font. The Brand kit panel offers the kit's other colors, and one used on words is kept as picked.
 * - One for each customer: Make one for each customer says a design has no blanks until Words → A customer's details
 *   puts one on, and a box's own panel adds another to its words. With customers ticked it shows each one's copy, says
 *   who has nothing for a blank, hands them all over as one PDF or one's as a picture, and puts a file on each
 *   customer's page.
 * - Size and place: a box's width and height are typed, free at first, and Keep shape works one out from the other.
 *   A typed angle turns it about its middle, so back at 0 it is where it was. Lock X holds it against the arrow keys
 *   while it still moves up and down, and Lock angle holds the angle. Fit box to words takes a heading's box down to
 *   its words, and Undo brings it back. The holds are saved with the design. Show sizes in swaps pixels for
 *   inches, at 96 pixels to an inch: a width typed in inches is that many pixels when it's switched back, and the
 *   pick is still there after a reload, where the page's size is said both ways.
 * - Picking, locking, shapes and fonts: a star from Shapes keeps its shape and is a Star in Layers. A box dragged
 *   across the page picks both things on it; the right-click menu groups them, takes the group apart, and locks the
 *   star, which then says it's locked, stays put under the arrow keys, and is unlocked from its notice. Layers locks
 *   and unlocks a thing too, and a right-click on empty paper picks everything. The font list tries a font on the
 *   page without changing or saving anything; one found by typing and kept with Enter is saved.
 * - Several things as one: two things dragged together snap to the page's middle, and the page says so. Picked
 *   together they have a size and a place: a typed X moves them both, a typed width resizes them in step, and the
 *   lock beside X holds them both. Grouped and locked they stay picked as one locked thing, which a click picks
 *   whole and its notice unlocks.
 * - Change size, on the design itself: with nothing picked the panel says the page's size. A square post made a story
 *   is a story at once, with what's on it kept, and Undo and Redo take the change back and forth. A design's own
 *   size is refused. A page added to it is the same size; Change size from the panel changes only that page, so the
 *   design has pages of two sizes, each shown in its own shape after a reload. Download says each page comes out at
 *   its own size, and Designs shows the design at its first page's size.
 * - Ready-made looks and more word effects: every look is on a tile with its own small picture. One pressed puts its
 *   words on the page in its font, color and effect, already picked. Every effect is on a tile showing it on the
 *   picked words; one that is in the words' own color (Neon, Hollow) has no color of its own to set, and the rest
 *   do. No effect takes it off. A second look lands under the first, and it's all kept after a reload.
 * - Curved and wavy words: Curve bends a heading into an arch, a full ring and a dip, its box keeping its middle.
 *   Wavy takes the curve off and offers how many waves; both are kept after a reload. Curving again takes the waves
 *   off, and Straighten gives back the box the words started in.
 * - Graphics: all 59 are on tiles, a kind narrows them, and a word finds one or says none matches. A seal lands
 *   keeping its shape, with a second color of its own that a typed one replaces, and no third. Bunting has three
 *   colors and stretches freely. Both are in Layers by name, and the seal's colors are kept after a reload.
 * - Frames and photo grids: a frame in every shape but a line, and 14 grids. A circle frame lands empty, with a
 *   picture to choose and no fill of its own. A free photo clicked goes in it; made wider, it keeps its height, and
 *   Choose the part that shows opens the Crop box with no shapes to pick. Cut to a heart, another photo takes the
 *   first one's place; Take the picture out leaves the heart empty and Undo puts the photo back. A photo grid's
 *   three frames are filled by three clicks, and the next photo is a new thing. It's all kept after a reload.
 * - Charts: seven kinds for a few numbers and three for one, each on a tile. A column chart lands with numbers to
 *   type over: a name and a number typed, a number that isn't one put back, a row added with the cursor in it and
 *   one removed. Rows pasted from a spreadsheet fill the chart, and Undo takes them back in one step. Made a pie
 *   it keeps its rows and loses Before and After; made a progress ring it keeps its first number, and says what
 *   it's out of. It's all kept after a reload.
 * - Tables: ten ready-made ones, each on a tile. One lands with words to type over. Enter types in its first cell,
 *   Tab goes on and Shift+Tab back, and words too long for their cell go onto more lines, the table growing taller
 *   for them. A row is added under the one being typed in and taken out again, without leaving it. Rows pasted from
 *   a spreadsheet fill the cells from the one they're pasted in, and Undo takes them back in one step. Tab past the
 *   last cell is a new row. Its first row, its stripes, its lines and where a column's words sit are its own to
 *   change. Bigger words make it taller, and a height typed shorter than its words isn't taken. It's all kept after
 *   a reload.
 * - Motion: Play is off while one page has nothing moving. Motion offers every way in on a tile, five more for
 *   words, what a thing does while it shows, and the same ways out. One pressed plays that part of the page once
 *   and the page is back. A thing that comes in can start later and at another speed. With nothing picked it's the
 *   page: how long it shows, everything on it coming in one after another, and, once there's a second page, how it
 *   goes to the next. Play plays it from the page that's showing, with pause, a bar to drag through it and how far
 *   in it is; Esc is back to changing it. It's all kept after a reload. Download makes a video of it, as long as
 *   it plays: every page one after another, or the page that's showing alone.
 * - Sound: added under Music on the left. A WAV is refused, saying what a design takes. An MP3 from the computer
 *   is kept with the design, and Music says which sound it has. Change how it plays opens Motion on the right,
 *   which says its name, how long it is and that it runs out before the design does, until it's set to start
 *   again. A still page with a sound can be played: the bar has a button that turns the sound off and on. It's
 *   kept after a reload, played from where it's kept. Download's video says it comes with its sound. Remove takes
 *   it off, there's nothing to play again, and Motion's button opens Music to add one.
 * - The music's beat: a song's beat is found as it's added, and the message says how many a minute. The timeline
 *   marks every beat; Half as many and Twice as many change the marks. A heading's block and the page's right edge
 *   dragged near a beat land on it, and the timeline says "on the beat". Take the beat off clears the marks, Find
 *   the beat puts them back, and it's all kept after a reload.
 * - Video clips: under Videos on the left. A kind of video a design doesn't take is refused, saying which it does.
 *   A clip from the computer goes on the page, and a page shorter than the clip is made as long as it. Under Motion
 *   the clip says its name and how long it is; cut to a part, it says it runs out and holds its last picture, starts
 *   again when told to, and a button shows the page for as long as the part. Play plays it. It's kept after a
 *   reload, Download's video is as long as the page, and a picture of the page still comes out.
 * - Free videos and music (the worker's stand-in library, whose files are real ones): Videos has a second list, Free
 *   videos, that opens on a few with a search and a shape to keep to, and says where they come from. One clicked is
 *   brought in as the design's own clip, says "Video from Coverr" when it's picked, and is among the design's clips
 *   to use again. Music on the left has a second list too, Free music, with a search; Use puts a song under the
 *   design, and Your sound and Motion both say "Music from Coverr". Both are kept after a reload, played from where
 *   they're kept.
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
  await editor.getByTestId('design-font').click();
  await page.getByTestId('design-font-list').locator('[data-font="Lato"]').click();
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

/** A photo for the stand-in library's addresses: the browser tests never reach the real one. */
const STAND_IN_PHOTO =
  '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1200"><rect width="1600" height="1200" fill="#0ea5e9"/><circle cx="500" cy="400" r="260" fill="#ffffff"/></svg>';

test('an owner adds an icon, a QR code and a free photo, crops it, groups things, and finds the design by its words', async ({
  page,
}) => {
  test.setTimeout(300_000);
  const { email } = await signUpAndConfirm(page, 'design-more');
  const workspaceId = await createBusiness(page, { name: 'Bayou Plumbing' });
  await turnOnDesign(page, email, workspaceId);
  await page.route('https://images.unsplash.com/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'image/svg+xml',
      headers: { 'access-control-allow-origin': '*' },
      body: STAND_IN_PHOTO,
    }),
  );

  await page.goto(`/app/w/${workspaceId}/a/design`);
  await page.getByTestId('design-new').click();
  await page.getByTestId('design-new-name').fill('Spring flyer');
  await page.getByTestId('design-start').click();
  const editor = page.getByTestId('design-editor');
  await expect(editor).toBeVisible();
  const title = editor.getByTestId('design-props-title');

  // Words, typed over, with an effect.
  await editor.getByTestId('design-add-heading').click();
  await editor.getByTestId('design-page').focus();
  await page.keyboard.press('Enter');
  await editor.getByTestId('design-typing').fill('Zinnia tune-up special');
  await page.keyboard.press('Escape');
  await editor.getByTestId('design-rail-layers').click();
  const layers = editor.getByTestId('design-layer');
  await layers.first().click();
  await expect(title).toHaveText('Words');
  await expect(editor.getByTestId('design-effect-none')).toHaveAttribute('aria-pressed', 'true');
  await editor.getByTestId('design-effect-outline').click();
  await expect(editor.getByTestId('design-effect-outline')).toHaveAttribute('aria-pressed', 'true');
  await expect(editor.getByTestId('design-effect-amount')).toBeVisible();

  // An icon, found by its name.
  await editor.getByTestId('design-rail-icons').click();
  await editor.getByTestId('design-icon-search').fill('star');
  await editor.getByTestId('design-add-icon-star').click();
  await expect(title).toHaveText('Icon');
  await editor.getByTestId('design-icon-search').fill('zzzz');
  await expect(editor.getByTestId('design-panel-icons')).toContainText('No icon matches “zzzz”');

  // A QR code needs a link; a bare address gets https so a phone opens it.
  await editor.getByTestId('design-rail-qr').click();
  await editor.getByTestId('design-add-qr').click();
  await expect(editor.getByTestId('design-panel-qr').getByRole('alert')).toHaveText(
    'Type or paste the link the code should open.',
  );
  await editor.getByTestId('design-qr-link').fill('bayouplumbing.example/book');
  await editor.getByTestId('design-add-qr').click();
  await expect(title).toHaveText('QR code');
  await expect(editor.getByTestId('design-qr-link-now')).toHaveValue(
    'https://bayouplumbing.example/book',
  );

  // A free photo, from the search: each says who took it, with a link that says where the visitor came from.
  await editor.getByTestId('design-rail-pictures').click();
  await editor.getByTestId('design-pictures-free').click();
  await editor.getByTestId('design-photo-search').fill('kitchen');
  await editor.getByTestId('design-photo-go').click();
  const photos = editor.getByTestId('design-add-photo');
  await expect(photos).toHaveCount(3);
  const credit = editor.getByTestId('design-photos').getByTestId('design-photo-credit').first();
  await expect(credit).toHaveText('Photo by Ana Lima on Unsplash');
  await expect(credit.getByRole('link', { name: 'Ana Lima' })).toHaveAttribute(
    'href',
    'https://unsplash.com/@analima?utm_source=handsfreeos&utm_medium=referral',
  );
  await photos.first().click();
  await expect(title).toHaveText('Photo');
  await expect(editor.getByTestId('design-props').getByTestId('design-photo-credit')).toHaveText(
    'Photo by Ana Lima on Unsplash',
  );

  // Cropped to a square, shown whole again, and cut to a circle.
  await expect(editor.getByTestId('design-show-all')).toBeDisabled();
  await editor.getByTestId('design-crop').click();
  const crop = page.getByRole('dialog', { name: 'Crop the picture' });
  await expect(crop.getByTestId('design-crop-box')).toBeVisible();
  await crop.getByTestId('design-crop-shape-square').click();
  await crop.getByTestId('design-crop-done').click();
  await expect(crop).toHaveCount(0);
  await expect(editor.getByTestId('design-show-all')).toBeEnabled();
  await editor.getByTestId('design-show-all').click();
  await expect(editor.getByTestId('design-show-all')).toBeDisabled();
  await editor.getByTestId('design-undo').click();
  await expect(editor.getByTestId('design-show-all')).toBeEnabled();
  await editor.getByTestId('design-frame-oval').click();
  await expect(editor.getByTestId('design-frame-oval')).toHaveAttribute('aria-pressed', 'true');
  await expect(editor.getByTestId('design-corners')).toHaveCount(0);

  // Everything picked at once, grouped, and taken apart again.
  await editor.getByTestId('design-rail-layers').click();
  await expect(layers).toHaveCount(4);
  await editor.getByTestId('design-page').focus();
  await page.keyboard.press('ControlOrMeta+a');
  await expect(title).toHaveText('4 things picked');
  await expect(editor.getByTestId('design-ungroup')).toBeDisabled();
  await editor.getByTestId('design-group').click();
  await expect(editor.getByTestId('design-group')).toBeDisabled();
  await expect(editor.getByTestId('design-layers').getByLabel('In a group')).toHaveCount(4);
  // From Layers a thing is picked on its own, and says it's part of a group.
  await layers.first().click();
  await expect(title).not.toHaveText('4 things picked');
  await expect(editor.getByTestId('design-props')).toContainText('Part of a group');
  await editor.getByTestId('design-ungroup').click();
  await expect(editor.getByTestId('design-layers').getByLabel('In a group')).toHaveCount(0);
  await editor.getByTestId('design-undo').click();
  await expect(editor.getByTestId('design-layers').getByLabel('In a group')).toHaveCount(4);

  // It all saves: after a reload everything is still there, the photo and the code among it.
  await saved(page);
  await page.reload();
  await expect(editor).toBeVisible();
  await editor.getByTestId('design-rail-layers').click();
  await expect(layers).toHaveCount(4);
  await expect(layers.filter({ hasText: 'QR code' })).toHaveCount(1);
  await expect(layers.filter({ hasText: 'Photo' })).toHaveCount(1);
  await expect(layers.filter({ hasText: 'Star icon' })).toHaveCount(1);

  // Search everything finds the design by the words on it.
  await editor.getByTestId('design-back').click();
  await expect(page.getByTestId('design-new')).toBeVisible();
  const box = page.getByTestId('shell-search');
  await expect(async () => {
    await page.keyboard.press('ControlOrMeta+k');
    await expect(box).toBeFocused({ timeout: 1_000 });
  }).toPass({ timeout: 20_000 });
  await page.keyboard.type('zinnia');
  const panel = page.getByTestId('search-panel');
  await expect(panel).toContainText('Spring flyer');
  await expect(panel).toContainText('Words on it');
});

test('an owner has the AI make a picture, removes its background, and makes the flyer a wide post', async ({
  page,
}) => {
  test.setTimeout(300_000);
  const { email } = await signUpAndConfirm(page, 'design-pictures');
  const workspaceId = await createBusiness(page, { name: 'Bayou Plumbing' });
  await turnOnDesign(page, email, workspaceId);

  await page.goto(`/app/w/${workspaceId}/a/design`);
  await page.getByTestId('design-new').click();
  await page.getByTestId('design-new-name').fill('Spring flyer');
  await page.getByTestId('design-start').click();
  const editor = page.getByTestId('design-editor');
  await expect(editor).toBeVisible();
  const title = editor.getByTestId('design-props-title');

  // Make a picture, in Pictures: it opens with the cursor in its box, and wants a few words first.
  await editor.getByTestId('design-rail-pictures').click();
  const make = editor.getByTestId('design-ai-picture');
  await make.getByTestId('design-ai-picture-open').click();
  const ask = make.getByTestId('design-ai-picture-ask');
  await expect(ask).toBeFocused();
  await expect(make.getByTestId('design-ai-picture-make')).toHaveText('Make it (9¢)');
  await make.getByTestId('design-ai-picture-make').click();
  await expect(make.getByRole('alert')).toContainText('Say what the picture should show');

  // Asked for, it's made while the editor stays free, then it's on the page and in Your pictures.
  await ask.fill('A plumber fixing a kitchen sink');
  await make.getByTestId('design-ai-picture-wide').click();
  await expect(make.getByTestId('design-ai-picture-wide')).toHaveAttribute('aria-pressed', 'true');
  await make.getByTestId('design-ai-picture-make').click();
  await expect(make.getByTestId('design-ai-picture-waiting')).toContainText('Making your picture');
  await expect(page.getByText('Your picture is on the page, and in Your pictures.')).toBeVisible({
    timeout: 120_000,
  });
  await expect(make.getByTestId('design-ai-picture-waiting')).toHaveCount(0);
  await expect(title).toHaveText('Picture');
  const yours = editor.getByTestId('design-add-picture');
  await expect(yours).toHaveCount(1);
  await saved(page);

  // Remove background, on the picture that's picked: the new picture takes its place, and both are kept.
  const cut = editor.getByTestId('design-cut-out');
  await expect(cut).toHaveText('Remove background (3¢)');
  await cut.click();
  await expect(editor.getByTestId('design-cut-out-says')).toContainText('Removing the background');
  await expect(
    page.getByText('The background is gone. Undo puts the first picture back.'),
  ).toBeVisible({ timeout: 120_000 });
  await expect(editor.getByTestId('design-cut-out-says')).toContainText(
    'Takes the background away',
  );
  await expect(yours).toHaveCount(2);
  await editor.getByTestId('design-rail-layers').click();
  const layers = editor.getByTestId('design-layer');
  await expect(layers).toHaveCount(1);
  await saved(page);

  // Change size starts on a size this flyer isn't, and won't make a copy the same size.
  await editor.getByTestId('design-editor-more').click();
  await page.getByTestId('design-resize').click();
  const resize = page.getByRole('dialog', { name: 'Change size' });
  await expect(resize.getByTestId('design-size-square')).toBeChecked();
  await resize.getByTestId('design-resize-copy').check({ force: true });
  await resize.getByTestId('design-size-flyer').check({ force: true });
  await expect(resize.getByRole('alert')).toHaveText(
    'This design is that size already. Pick another size for the copy.',
  );
  await expect(resize.getByTestId('design-resize-go')).toBeDisabled();

  // A wide post is a very different shape from a flyer, and it says so before the copy is made.
  await resize.getByTestId('design-size-wide').check({ force: true });
  await expect(resize.getByRole('alert')).toHaveCount(0);
  await expect(resize.getByTestId('design-resize-room')).toContainText('room left over');
  await resize.getByTestId('design-resize-go').click();
  await expect(
    page.getByText(
      'Spring flyer (Wide post) is in Designs. Open it to move anything that needs it.',
    ),
  ).toBeVisible();

  // The copy opens, with the picture on it. The flyer stays as it was.
  await expect(editor.getByTestId('design-name')).toHaveValue('Spring flyer (Wide post)');
  await editor.getByTestId('design-rail-layers').click();
  await expect(layers).toHaveCount(1);
  await editor.getByTestId('design-back').click();
  const cards = page.getByTestId('design-designs').getByTestId('design-card');
  await expect(cards).toHaveCount(2);
  await expect(cards.filter({ hasText: 'Spring flyer (Wide post)' })).toContainText(
    'Wide post · 1200 × 630',
  );
  await expect(cards.filter({ hasText: 'Flyer · 8.5 × 11 in' })).toHaveCount(1);
});

test('an owner’s headings start in the brand kit’s heading font, and its other colors are offered', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const { email } = await signUpAndConfirm(page, 'design-kit');
  const workspaceId = await createBusiness(page, { name: 'Bayou Plumbing' });
  await turnOnDesign(page, email, workspaceId);

  // The brand kit gets a font for headings, and one more color.
  await page.goto(`/app/w/${workspaceId}/settings/workspace`);
  await page.getByTestId('brand-kit-heading-font').selectOption('Oswald');
  await expect(page.getByText('Heading font saved')).toBeVisible();
  await page.getByTestId('brand-kit-more-color-add').fill('#14325c');
  await expect(page.getByTestId('brand-kit-more-color')).toHaveText(/#14325c/);
  await expect(page.getByText('Colour added')).toBeVisible();

  await page.goto(`/app/w/${workspaceId}/a/design`);
  await page.getByTestId('design-new').click();
  await page.getByTestId('design-size-flyer').check({ force: true });
  await page.getByTestId('design-new-name').fill('Kit check');
  await page.getByTestId('design-start').click();
  const editor = page.getByTestId('design-editor');
  await expect(editor).toBeVisible();

  // A heading starts in the heading font and follows it.
  await editor.getByTestId('design-add-heading').click();
  await expect(editor.getByTestId('design-props-title')).toBeVisible();
  await expect(editor.getByTestId('design-font')).toHaveAttribute('data-font', 'Oswald');
  await expect(editor.getByTestId('design-font-follows')).toBeVisible();

  // The Brand kit panel has the heading font and the other color. Used on the words, the color is kept as picked.
  await editor.getByTestId('design-rail-kit').click();
  await expect(editor.getByTestId('design-heading-font')).toContainText('Oswald');
  await expect(editor.getByTestId('design-use-heading-font')).toBeEnabled();
  await editor.getByTestId('design-more-colors').getByTestId('design-use-more-color').click();
  await expect(editor.getByTestId('design-color-hex')).toHaveValue('#14325c');
  await expect(editor.getByTestId('design-color-kit')).toHaveAttribute('aria-pressed', 'true');
  await expect(editor.getByTestId('design-color-follows')).toHaveCount(0);

  // Body words stay in the kit's font, not the heading font.
  await editor.getByTestId('design-rail-words').click();
  await editor.getByTestId('design-add-body').click();
  await expect(editor.getByTestId('design-font')).not.toHaveAttribute('data-font', 'Oswald');
  await saved(page);
});

test('an owner puts each customer’s name on a card, sees their copies, downloads them, and puts one on each page', async ({
  page,
}) => {
  test.setTimeout(300_000);
  const { email } = await signUpAndConfirm(page, 'design-many');
  const workspaceId = await createBusiness(page, { name: 'Bayou Plumbing' });
  await turnOnDesign(page, email, workspaceId);
  await addPerson(page, workspaceId, 'Linh', 'Nguyen');
  const omar = await addPerson(page, workspaceId, 'Omar', 'Haddad');
  // Somebody with no last name on file.
  await addPerson(page, workspaceId, 'Zed', '');

  await page.goto(`/app/w/${workspaceId}/a/design`);
  await page.getByTestId('design-new').click();
  await page.getByTestId('design-size-card').check({ force: true });
  await page.getByTestId('design-new-name').fill('Thank-you card');
  await page.getByTestId('design-start').click();
  const editor = page.getByTestId('design-editor');
  await expect(editor).toBeVisible();

  // With no blank on the design, every copy would be the same, and the box says where blanks are added.
  const many = page.getByRole('dialog', { name: 'Make one for each customer' });
  const openMany = async () => {
    await editor.getByTestId('design-editor-more').click();
    await page.getByTestId('design-many').click();
    await expect(many).toBeVisible();
  };
  await openMany();
  await expect(many.getByTestId('design-many-blanks')).toContainText('no blanks yet');
  await expect(many.getByTestId('design-many-picked')).toHaveText('Nobody picked yet');
  await many.getByRole('button', { name: 'Close' }).click();
  await expect(many).toBeHidden();

  // Words → A customer's details puts a first name on the page, and the box's panel adds a last name after it.
  await editor.getByTestId('design-add-blank-person-first_name').click();
  await expect(editor.getByTestId('design-props-title')).toBeVisible();
  await editor.getByTestId('design-add-blank').selectOption('person.last_name');
  await editor.getByTestId('design-rail-layers').click();
  const layers = editor.getByTestId('design-layer');
  await expect(layers).toHaveCount(1);
  await expect(layers.first()).toContainText('{{person.first_name}} {{person.last');
  await saved(page);

  // Everyone shown is ticked at once. Each one's copy can be looked at, and the box says who has nothing for a blank.
  await openMany();
  await expect(many.getByTestId('design-many-blanks')).toHaveText(
    'It fills in: First name, Last name.',
  );
  await expect(many.getByTestId('design-many-tick')).toHaveCount(3);
  await many.getByTestId('design-many-tick-shown').click();
  await expect(many.getByTestId('design-many-picked')).toHaveText('3 customers picked');
  await expect(many.getByTestId('design-many-showing')).toContainText('1 of 3');
  await expect(many.locator('img')).toBeVisible();
  await many.getByTestId('design-many-next').click();
  await expect(many.getByTestId('design-many-showing')).toContainText('2 of 3');
  await expect(many.getByTestId('design-many-missing')).toContainText(
    'Zed has no last name on file',
  );
  // One PDF, a page for each of them.
  await expect(many.getByTestId('design-many-go')).toHaveText('Download the PDF');
  const [pdf] = await Promise.all([
    page.waitForEvent('download'),
    many.getByTestId('design-many-go').click(),
  ]);
  expect(pdf.suggestedFilename()).toBe('Thank-you card (3 customers).pdf');
  await expect(many).toBeHidden();

  // One customer, found by name, as a picture named for her.
  await openMany();
  await many.getByTestId('design-many-go').click();
  await expect(many.getByTestId('design-many-error')).toHaveText(
    'Tick at least one customer first.',
  );
  await many.getByTestId('design-many-search').fill('Linh');
  await expect(many.getByTestId('design-many-tick')).toHaveCount(1);
  await many.getByTestId('design-many-tick').check();
  await expect(many.getByTestId('design-many-showing')).toHaveText('Linh Nguyen · 1 of 1');
  await many.getByTestId('design-many-zip').check({ force: true });
  const [jpg] = await Promise.all([
    page.waitForEvent('download'),
    many.getByTestId('design-many-go').click(),
  ]);
  expect(jpg.suggestedFilename()).toBe('Thank-you card - Linh Nguyen.jpg');

  // Put on a customer says the blanks get filled for whoever it goes on.
  await editor.getByTestId('design-editor-more').click();
  await page.getByTestId('design-attach').click();
  const attach = page.getByRole('dialog', { name: 'Put on a customer' });
  await expect(attach.getByTestId('design-attach-blanks')).toContainText(
    'filled in with their details',
  );
  await attach.getByRole('button', { name: 'Close' }).click();
  await expect(attach).toBeHidden();

  // On each one's page: the worker draws each customer their own PDF, and it's under their Files.
  await openMany();
  await expect(many.getByTestId('design-many-tick')).toHaveCount(3);
  await many.getByTestId('design-many-tick-shown').click();
  await expect(many.getByTestId('design-many-picked')).toHaveText('3 customers picked');
  await many.getByTestId('design-many-files').check({ force: true });
  await expect(many.getByTestId('design-many-go')).toHaveText('Put it on each page');
  await many.getByTestId('design-many-go').click();
  await expect(
    page.getByText('Thank-you card.pdf will be on each of those 3 pages in a few minutes'),
  ).toBeVisible();
  await page.goto(`/app/w/${workspaceId}/customers/people/${omar}`);
  await expect(async () => {
    await page.reload();
    await page.getByTestId('tab-files').click();
    await expect(page.getByTestId('file-grid')).toContainText('Thank-you card.pdf', {
      timeout: 3_000,
    });
  }).toPass({ timeout: 120_000 });
});

test('an owner types a box’s size and angle, holds it in place, and fits a box to its words', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const { email } = await signUpAndConfirm(page, 'design-measure');
  const workspaceId = await createBusiness(page, { name: 'Bayou Plumbing' });
  await turnOnDesign(page, email, workspaceId);

  await page.goto(`/app/w/${workspaceId}/a/design`);
  await page.getByTestId('design-new').click();
  await page.getByTestId('design-size-square').check({ force: true });
  await page.getByTestId('design-new-name').fill('Size check');
  await page.getByTestId('design-start').click();
  const editor = page.getByTestId('design-editor');
  await expect(editor).toBeVisible();

  // A box goes on. Its size is typed: each side on its own at first, then Keep shape works the height out.
  await editor.getByTestId('design-rail-shapes').click();
  await editor.getByTestId('design-add-rect').click();
  await expect(editor.getByTestId('design-props-title')).toBeVisible();
  const width = editor.getByTestId('design-width');
  const height = editor.getByTestId('design-height');
  const x = editor.getByTestId('design-x');
  const y = editor.getByTestId('design-y');
  const angle = editor.getByTestId('design-angle');
  await width.fill('400');
  await height.fill('100');
  await expect(width).toHaveValue('400');
  const keep = editor.getByTestId('design-keep-shape');
  await expect(keep).toHaveAttribute('aria-pressed', 'false');
  await keep.click();
  await expect(keep).toHaveAttribute('aria-pressed', 'true');
  await width.fill('200');
  await expect(height).toHaveValue('50');

  // A typed angle turns it about its middle: turned and turned back, it's where it was.
  await x.fill('120');
  await y.fill('300');
  await angle.fill('90');
  await expect(x).not.toHaveValue('120');
  await angle.fill('0');
  await expect(x).toHaveValue('120');
  await expect(y).toHaveValue('300');

  // Lock X holds it against the arrow keys, while it still moves down. Lock angle holds the angle.
  const lockX = editor.getByTestId('design-lock-x');
  await lockX.click();
  await expect(lockX).toHaveAttribute('aria-pressed', 'true');
  await expect(x).toBeDisabled();
  await editor.getByTestId('design-page').focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowDown');
  await expect(y).toHaveValue('301');
  await expect(x).toHaveValue('120');
  await editor.getByTestId('design-lock-turn').click();
  await expect(angle).toBeDisabled();

  // A heading's box is far wider than two words. Fit box to words takes it down to them, and Undo brings it back.
  await editor.getByTestId('design-rail-words').click();
  await editor.getByTestId('design-add-heading').click();
  await expect(height).toHaveCount(0);
  await editor.getByTestId('design-page').focus();
  await page.keyboard.press('Enter');
  await editor.getByTestId('design-typing').fill('Hi there');
  await page.keyboard.press('Escape');
  const wide = Number(await width.inputValue());
  expect(wide).toBeGreaterThan(800);
  await editor.getByTestId('design-fit-words').click();
  await expect.poll(async () => Number(await width.inputValue())).toBeLessThan(wide / 2);
  await editor.getByTestId('design-undo').click();
  await expect(width).toHaveValue(String(wide));

  // The holds are saved with the design.
  await saved(page);
  await page.reload();
  await expect(editor).toBeVisible();
  await editor.getByTestId('design-rail-layers').click();
  await editor.getByTestId('design-layer').last().click();
  await expect(editor.getByTestId('design-lock-x')).toHaveAttribute('aria-pressed', 'true');
  await expect(editor.getByTestId('design-keep-shape')).toHaveAttribute('aria-pressed', 'true');
  await expect(editor.getByTestId('design-angle')).toBeDisabled();
  await expect(editor.getByTestId('design-width')).toHaveValue('200');

  // Show sizes in: a post's sizes are in pixels until Inches is picked, at 96 pixels to an inch. A width typed
  // in inches is taken in inches, and back in pixels it's that many pixels.
  const props = editor.getByTestId('design-props');
  const pixels = editor.getByTestId('design-unit-px');
  const inches = editor.getByTestId('design-unit-in');
  await expect(pixels).toHaveAttribute('aria-selected', 'true');
  await expect(props).toContainText('Size and place, in pixels');
  await expect(editor.getByTestId('design-unit-note')).toHaveCount(0);
  await inches.click();
  await expect(inches).toHaveAttribute('aria-selected', 'true');
  await expect(props).toContainText('Size and place, in inches');
  await expect(editor.getByTestId('design-unit-note')).toContainText('96 pixels make an inch');
  await expect(width).toHaveValue('2.08');
  await expect(height).toHaveValue('0.52');
  await width.fill('3');
  await expect(height).toHaveValue('0.75');
  await pixels.click();
  await expect(width).toHaveValue('288');
  await expect(height).toHaveValue('72');
  await expect(editor.getByTestId('design-unit-note')).toHaveCount(0);

  // The pick is the person's own, kept in their browser: still there after a reload, with nothing picked too,
  // where the page's size is said both ways.
  await inches.click();
  await saved(page);
  await page.reload();
  await expect(editor).toBeVisible();
  await expect(inches).toHaveAttribute('aria-selected', 'true');
  await expect(editor.getByTestId('design-page-size')).toContainText('1080 × 1080');
  await expect(editor.getByTestId('design-page-size-in')).toHaveText(
    'That’s 11.25 × 11.25 inches.',
  );
  await editor.getByTestId('design-rail-layers').click();
  await editor.getByTestId('design-layer').last().click();
  await expect(width).toHaveValue('3');
});

test('an owner adds a star, picks things with a dragged box and the right-click menu, locks one, and tries fonts before keeping one', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const { email } = await signUpAndConfirm(page, 'design-pick');
  const workspaceId = await createBusiness(page, { name: 'Bayou Plumbing' });
  await turnOnDesign(page, email, workspaceId);

  await page.goto(`/app/w/${workspaceId}/a/design`);
  await page.getByTestId('design-new').click();
  await page.getByTestId('design-size-square').check({ force: true });
  await page.getByTestId('design-new-name').fill('Pick check');
  await page.getByTestId('design-start').click();
  const editor = page.getByTestId('design-editor');
  await expect(editor).toBeVisible();
  const paper = editor.getByTestId('design-page');
  const title = editor.getByTestId('design-props-title');
  const menu = page.getByTestId('design-page-menu');
  const x = editor.getByTestId('design-x');

  // A star lands in the middle of the page, keeping its shape. A box goes in the top corner, out of its way.
  await editor.getByTestId('design-rail-shapes').click();
  await editor.getByTestId('design-add-star').click();
  await expect(editor.getByTestId('design-keep-shape')).toHaveAttribute('aria-pressed', 'true');
  await editor.getByTestId('design-add-rect').click();
  await expect(editor.getByTestId('design-keep-shape')).toHaveAttribute('aria-pressed', 'false');

  // Both sit in the page's middle, side to side. Picked together and dragged away, then back to within a couple of
  // pixels of it, they snap as one: the page says so while the button is still down.
  await paper.focus();
  await page.keyboard.press('ControlOrMeta+a');
  await expect(title).toHaveText('2 things picked');
  const sheet = (await paper.boundingBox())!;
  const mid = { x: sheet.x + sheet.width / 2, y: sheet.y + sheet.height / 2 };
  await page.mouse.move(mid.x, mid.y);
  await page.mouse.down();
  await page.mouse.move(mid.x + 60, mid.y + 40, { steps: 4 });
  await page.mouse.move(mid.x + 2, mid.y + 40, { steps: 4 });
  await expect(editor.getByText('Centered side to side')).toBeVisible();
  await page.mouse.move(mid.x, mid.y, { steps: 4 });
  await page.mouse.up();
  await expect(editor.getByText(/^Centered/)).toHaveCount(0);
  // A click on one of them, with no drag, picks it alone: the box, which is on top.
  await paper.click();
  await expect(title).not.toHaveText('2 things picked');
  await x.fill('40');
  await editor.getByTestId('design-y').fill('40');
  await editor.getByTestId('design-rail-layers').click();
  const layers = editor.getByTestId('design-layer');
  await expect(layers).toHaveCount(2);
  await expect(layers.filter({ hasText: 'Star' })).toHaveCount(1);

  // A box dragged from one corner of the space round the page to the other picks them both.
  const around = (await paper.boundingBox())!;
  await page.mouse.move(around.x + 6, around.y + 6);
  await page.mouse.down();
  await page.mouse.move(around.x + around.width / 2, around.y + around.height / 2, { steps: 4 });
  await page.mouse.move(around.x + around.width - 6, around.y + around.height - 6, { steps: 4 });
  await page.mouse.up();
  await expect(title).toHaveText('2 things picked');

  // Right-click on the star, in the middle: the menu groups what's picked. On the group, it takes it apart.
  await paper.click({ button: 'right' });
  await expect(menu).toBeVisible();
  await menu.getByTestId('design-page-menu-group').click();
  await expect(menu).toHaveCount(0);
  await expect(editor.getByTestId('design-ungroup')).toBeEnabled();
  await paper.click({ position: { x: 6, y: 6 } });
  await expect(title).toHaveCount(0);
  await paper.click({ button: 'right' });
  await expect(title).toHaveText('2 things picked');
  await menu.getByTestId('design-page-menu-ungroup').click();

  // Right-clicked on its own, the star is picked and can be locked. It says so, and the arrow keys leave it be.
  await paper.click({ position: { x: 6, y: 6 } });
  await paper.click({ button: 'right' });
  await expect(menu.getByTestId('design-page-menu-order-front')).toBeVisible();
  await menu.getByTestId('design-page-menu-lock').click();
  await expect(editor.getByTestId('design-locked-note')).toBeVisible();
  await expect(x).toBeDisabled();
  const was = await x.inputValue();
  await paper.focus();
  await page.keyboard.press('ArrowRight');
  await expect(x).toHaveValue(was);

  // A click still picks a locked thing, and its right-click menu is Unlock. The notice unlocks it too.
  await paper.click({ position: { x: 6, y: 6 } });
  await expect(title).toHaveCount(0);
  await paper.click();
  await expect(editor.getByTestId('design-locked-note')).toBeVisible();
  await paper.click({ button: 'right' });
  await expect(menu.getByTestId('design-page-menu-unlock')).toBeVisible();
  await expect(menu.getByTestId('design-page-menu-lock')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await editor.getByTestId('design-unlock-now').click();
  await expect(editor.getByTestId('design-locked-note')).toHaveCount(0);
  await expect(x).toBeEnabled();

  // Layers locks and unlocks a thing without picking it first.
  const starLock = layers
    .filter({ hasText: 'Star' })
    .locator('..')
    .getByTestId('design-layer-lock');
  await starLock.click();
  await expect(starLock).toHaveAttribute('data-locked', 'true');
  await starLock.click();
  await expect(starLock).not.toHaveAttribute('data-locked', 'true');

  // A right-click on empty paper offers to pick everything.
  await paper.click({ button: 'right', position: { x: 6, y: 6 } });
  await menu.getByTestId('design-page-menu-pick-all').click();
  await expect(title).toHaveText('2 things picked');

  // Several picked have a size and a place too: those of the box they fill together. A typed X moves every one
  // of them, and the box alone says where it went.
  const width = editor.getByTestId('design-width');
  const height = editor.getByTestId('design-height');
  await expect(x).toHaveValue('40');
  await x.fill('50');
  await layers.filter({ hasText: 'Box' }).click();
  await expect(title).not.toHaveText('2 things picked');
  await expect(x).toHaveValue('50');
  await paper.click({ button: 'right', position: { x: 6, y: 6 } });
  await menu.getByTestId('design-page-menu-pick-all').click();
  await expect(title).toHaveText('2 things picked');
  await expect(x).toHaveValue('50');

  // A typed width resizes them in step, so twice as wide is twice as tall, and back. The page says whole pixels,
  // so a pixel or two of rounding is let by.
  const wide = Number(await width.inputValue());
  const tall = Number(await height.inputValue());
  const tallNow = async () => Number(await height.inputValue());
  await width.fill(String(wide * 2));
  await expect.poll(async () => Math.abs((await tallNow()) - tall * 2)).toBeLessThanOrEqual(2);
  await width.fill(String(wide));
  await expect.poll(async () => Math.abs((await tallNow()) - tall)).toBeLessThanOrEqual(1);

  // The lock beside X holds every one of them, and the box of X is greyed.
  await editor.getByTestId('design-lock-x').click();
  await expect(x).toBeDisabled();
  await editor.getByTestId('design-lock-x').click();
  await expect(x).toBeEnabled();

  // Grouped and locked, they're one locked thing: it stays picked and says so, and a click on it picks all of it.
  await editor.getByTestId('design-group').click();
  await editor.getByTestId('design-lock').click();
  await expect(editor.getByTestId('design-locked-note')).toBeVisible();
  await expect(title).toHaveText('2 things picked');
  await expect(width).toBeDisabled();
  await paper.click({ position: { x: 6, y: 6 } });
  await expect(title).toHaveCount(0);
  await paper.click();
  await expect(title).toHaveText('2 things picked');
  await editor.getByTestId('design-unlock-now').click();
  await expect(editor.getByTestId('design-locked-note')).toHaveCount(0);
  await expect(width).toBeEnabled();
  await editor.getByTestId('design-ungroup').click();

  // A heading, and the font list. Resting on a font changes nothing that's kept: the box still says the font the
  // words are in, and nothing is saved again. Escape shuts the list with the words as they were.
  await editor.getByTestId('design-rail-words').click();
  await editor.getByTestId('design-add-heading').click();
  await saved(page);
  const font = editor.getByTestId('design-font');
  const first = await font.getAttribute('data-font');
  expect(first).not.toBe('Playfair Display');
  await font.click();
  const list = page.getByTestId('design-font-list');
  await expect(list).toBeVisible();
  await expect(page.getByTestId('design-font-find')).toBeFocused();
  await list.locator('[data-font="Lora"]').hover();
  await expect(list.locator('[data-font="Lora"]')).toHaveAttribute('data-resting', 'true');
  await expect(font).toHaveAttribute('data-font', first!);
  await saved(page);
  await page.keyboard.press('Escape');
  await expect(list).toHaveCount(0);
  await expect(font).toHaveAttribute('data-font', first!);

  // Typing finds a font by name, and Enter keeps the one found. That is saved.
  await font.click();
  await page.getByTestId('design-font-find').fill('playf');
  await expect(list.getByTestId('design-font-option')).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(list).toHaveCount(0);
  await expect(font).toHaveAttribute('data-font', 'Playfair Display');
  await saved(page);
  await page.reload();
  await expect(editor).toBeVisible();
  await editor.getByTestId('design-rail-layers').click();
  await editor.getByTestId('design-layer').first().click();
  await expect(editor.getByTestId('design-font')).toHaveAttribute('data-font', 'Playfair Display');
});

test('an owner makes a square post a story and takes it back, then gives the second page a size of its own', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const { email } = await signUpAndConfirm(page, 'design-sizes');
  const workspaceId = await createBusiness(page, { name: 'Bayou Plumbing' });
  await turnOnDesign(page, email, workspaceId);

  await page.goto(`/app/w/${workspaceId}/a/design`);
  await page.getByTestId('design-new').click();
  await page.getByTestId('design-size-square').check({ force: true });
  await page.getByTestId('design-new-name').fill('Open house');
  await page.getByTestId('design-start').click();
  const editor = page.getByTestId('design-editor');
  await expect(editor).toBeVisible();

  // With nothing picked, the panel says the page's size. A box goes on, and is let go of.
  const size = editor.getByTestId('design-page-size');
  await expect(size).toHaveText('Square post · 1080 × 1080');
  await editor.getByTestId('design-rail-shapes').click();
  await editor.getByTestId('design-add-rect').click();
  await expect(editor.getByTestId('design-width')).toBeVisible();
  await editor.getByTestId('design-page').focus();
  await page.keyboard.press('Escape');
  await expect(size).toBeVisible();

  // Change size, from the menu: the design itself, which has one page, or a copy. The size it is already is refused.
  await editor.getByTestId('design-editor-more').click();
  await page.getByTestId('design-resize').click();
  const resize = page.getByRole('dialog', { name: 'Change size' });
  await expect(resize.getByTestId('design-resize-all')).toBeChecked();
  await expect(resize.getByTestId('design-resize-one')).toHaveCount(0);
  await resize.getByTestId('design-size-square').check({ force: true });
  await expect(resize.getByRole('alert')).toHaveText(
    'This design is that size already. Pick another size.',
  );
  await expect(resize.getByTestId('design-resize-go')).toBeDisabled();

  // A story is a very different shape, and it says so. Changed, the page is a story with the box still on it.
  await resize.getByTestId('design-size-story').check({ force: true });
  await expect(resize.getByRole('alert')).toHaveCount(0);
  await expect(resize.getByTestId('design-resize-room')).toContainText('room left over');
  await expect(resize.getByTestId('design-resize-go')).toHaveText('Change size');
  await resize.getByTestId('design-resize-go').click();
  await expect(
    page.getByText('This design is now Story · 1080 × 1920. Undo takes it back.'),
  ).toBeVisible();
  await expect(resize).toHaveCount(0);
  await expect(size).toHaveText('Story · 1080 × 1920');
  await editor.getByTestId('design-rail-layers').click();
  const layers = editor.getByTestId('design-layer');
  await expect(layers).toHaveCount(1);

  // Undo takes the size back, and Redo makes it a story again.
  await editor.getByTestId('design-undo').click();
  await expect(size).toHaveText('Square post · 1080 × 1080');
  await expect(layers).toHaveCount(1);
  await editor.getByTestId('design-redo').click();
  await expect(size).toHaveText('Story · 1080 × 1920');

  // A page added to it is a story too. Change size, from the panel, starts on only that page.
  const strip = editor.getByTestId('design-pages');
  await strip.getByTestId('design-page-add').click();
  await expect(strip.getByTestId('design-page-2')).toHaveAttribute('aria-current', 'page');
  await expect(size).toHaveText('Story · 1080 × 1920');
  await editor.getByTestId('design-page-size-change').click();
  await expect(resize.getByTestId('design-resize-one')).toBeChecked();
  await resize.getByTestId('design-size-story').check({ force: true });
  await expect(resize.getByRole('alert')).toHaveText(
    'Page 2 is that size already. Pick another size.',
  );
  await resize.getByTestId('design-size-wide').check({ force: true });
  await resize.getByTestId('design-resize-go').click();
  await expect(
    page.getByText('Page 2 is now Wide post · 1200 × 630. Undo takes it back.'),
  ).toBeVisible();
  await expect(size).toHaveText('Wide post · 1200 × 630');
  await expect(editor.getByTestId('design-page-sizes')).toHaveText(
    'This design has pages of 2 sizes.',
  );
  await strip.getByTestId('design-page-1').click();
  await expect(size).toHaveText('Story · 1080 × 1920');
  await saved(page);

  // It's all kept: after a reload each page is still its own size.
  await page.reload();
  await expect(editor).toBeVisible();
  await expect(size).toHaveText('Story · 1080 × 1920');
  await strip.getByTestId('design-page-2').click();
  await expect(size).toHaveText('Wide post · 1200 × 630');

  // Download hands each page over at its own size, as pictures in one zip file.
  await editor.getByTestId('design-download').click();
  await page.getByTestId('design-download-png').check({ force: true });
  await page.getByTestId('design-download-all').check({ force: true });
  await expect(page.getByTestId('design-download-size')).toContainText(
    'Each page comes out at its own size',
  );
  const [zip] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('design-download-go').click(),
  ]);
  expect(zip.suggestedFilename()).toBe('Open house.zip');

  // Designs shows it at its first page's size.
  await editor.getByTestId('design-back').click();
  await expect(page.getByTestId('design-designs').getByTestId('design-card')).toContainText(
    'Story · 1080 × 1920 · 2 pages',
  );
});

test('an owner starts words from a ready-made look, and tries the other effects on them', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const { email } = await signUpAndConfirm(page, 'design-looks');
  const workspaceId = await createBusiness(page, { name: 'Bayou Plumbing' });
  await turnOnDesign(page, email, workspaceId);

  await page.goto(`/app/w/${workspaceId}/a/design`);
  await page.getByTestId('design-new').click();
  await page.getByTestId('design-new-name').fill('Late hours');
  await page.getByTestId('design-start').click();
  const editor = page.getByTestId('design-editor');
  await expect(editor).toBeVisible();
  const title = editor.getByTestId('design-props-title');

  // Every look is on a tile, each with a small picture of its own words once its font is here.
  const words = editor.getByTestId('design-panel-words');
  await expect(words.locator('[data-testid^="design-add-look-"]')).toHaveCount(12);
  const neon = words.getByTestId('design-add-look-neon');
  await expect(neon).toHaveAccessibleName('Add words in the Neon sign look');
  await expect(neon.locator('img')).toHaveAttribute('src', /^data:image\/png/);

  // One pressed puts its words on the page, picked, in its font, color and effect.
  await neon.click();
  await expect(title).toHaveText('Words');
  await expect(editor.getByTestId('design-font')).toHaveAttribute('data-font', 'Quicksand');
  await expect(editor.getByTestId('design-color-hex')).toHaveValue('#ff3d9a');
  const effects = editor.getByTestId('design-effect');
  await expect(effects.locator('[data-testid^="design-effect-"]')).toHaveCount(14);
  await expect(effects.getByTestId('design-effect-neon')).toHaveAttribute('aria-pressed', 'true');
  await expect(effects.getByTestId('design-effect-block').locator('img')).toHaveAttribute(
    'src',
    /^data:image\/png/,
  );

  // Neon letters glow in their own color, so there's no color to set; how much of it there is can still be.
  await expect(editor.getByTestId('design-effect-amount')).toBeVisible();
  await expect(editor.getByTestId('design-effect-color-hex')).toHaveCount(0);

  // Block has a color of its own. Hollow is the words' own again, and No effect takes it off.
  await effects.getByTestId('design-effect-block').click();
  await expect(effects.getByTestId('design-effect-block')).toHaveAttribute('aria-pressed', 'true');
  await expect(effects.getByTestId('design-effect-neon')).toHaveAttribute('aria-pressed', 'false');
  await expect(editor.getByTestId('design-effect-color-hex')).toBeVisible();
  await effects.getByTestId('design-effect-hollow').click();
  await expect(editor.getByTestId('design-effect-color-hex')).toHaveCount(0);
  await effects.getByTestId('design-effect-none').click();
  await expect(effects.getByTestId('design-effect-none')).toHaveAttribute('aria-pressed', 'true');
  await expect(editor.getByTestId('design-effect-amount')).toHaveCount(0);
  await effects.getByTestId('design-effect-split').click();
  await expect(effects.getByTestId('design-effect-split')).toHaveAttribute('aria-pressed', 'true');

  // A second look goes on too, in its own font, with its own effect.
  await words.getByTestId('design-add-look-poster').click();
  await expect(editor.getByTestId('design-font')).toHaveAttribute('data-font', 'Oswald');
  await expect(effects.getByTestId('design-effect-block')).toHaveAttribute('aria-pressed', 'true');
  await editor.getByTestId('design-rail-layers').click();
  const layers = editor.getByTestId('design-layer');
  await expect(layers).toHaveCount(2);
  await saved(page);

  // It's all kept: after a reload the first words still have the effect they were left with.
  await page.reload();
  await expect(editor).toBeVisible();
  await editor.getByTestId('design-rail-layers').click();
  await expect(layers).toHaveCount(2);
  await layers.filter({ hasText: 'Open late' }).click();
  await expect(title).toHaveText('Words');
  await expect(editor.getByTestId('design-effect-split')).toHaveAttribute('aria-pressed', 'true');
  await expect(editor.getByTestId('design-effect-color-hex')).toBeVisible();
});

test('an owner curves a heading into an arch and a full ring, makes it wavy, and straightens it', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const { email } = await signUpAndConfirm(page, 'design-curve');
  const workspaceId = await createBusiness(page, { name: 'Bayou Plumbing' });
  await turnOnDesign(page, email, workspaceId);

  await page.goto(`/app/w/${workspaceId}/a/design`);
  await page.getByTestId('design-new').click();
  await page.getByTestId('design-new-name').fill('Round logo');
  await page.getByTestId('design-start').click();
  const editor = page.getByTestId('design-editor');
  await expect(editor).toBeVisible();

  // A heading, its box made as wide as its words.
  await editor.getByTestId('design-add-heading').click();
  await expect(editor.getByTestId('design-props-title')).toHaveText('Words');
  await editor.getByTestId('design-fit-words').click();
  const width = editor.getByTestId('design-width');
  const wide = async () => Number(await width.inputValue());
  const middle = async () =>
    Number(await editor.getByTestId('design-x').inputValue()) + (await wide()) / 2;
  const straight = await wide();
  const middleWas = await middle();

  // Straight words: both sliders in the middle, no count of waves, and nothing to straighten.
  const curve = editor.getByTestId('design-curve');
  const wave = editor.getByTestId('design-wave');
  const waves = editor.getByTestId('design-waves');
  const straighten = editor.getByTestId('design-curve-straight');
  await expect(curve).toHaveValue('0');
  await expect(wave).toHaveValue('0');
  await expect(waves).toHaveCount(0);
  await expect(straighten).toHaveCount(0);

  // An arch. The box is the arc's frame now, and it keeps its middle on the page.
  await curve.fill('25');
  await expect(editor.getByText('Arches 25%', { exact: true })).toBeVisible();
  await expect(straighten).toBeVisible();
  await expect.poll(wide).not.toBe(straight);
  expect(Math.abs((await middle()) - middleWas)).toBeLessThan(1.5);

  // All the way round: a ring, far narrower than the words are long.
  await curve.fill('100');
  await expect(editor.getByText('A full ring', { exact: true })).toBeVisible();
  await expect.poll(wide).toBeLessThan(straight * 0.75);
  expect(Math.abs((await middle()) - middleWas)).toBeLessThan(1.5);

  // The other way: a dip.
  await curve.fill('-30');
  await expect(editor.getByText('Dips 30%', { exact: true })).toBeVisible();

  // Wavy words aren't curved as well: the curve comes off, and there's how many waves to choose.
  await wave.fill('60');
  await expect(editor.getByText('Wavy 60%', { exact: true })).toBeVisible();
  await expect(curve).toHaveValue('0');
  await expect(waves).toHaveValue('2');
  await waves.fill('3');
  await expect(editor.getByText('3 waves', { exact: true })).toBeVisible();
  await wave.fill('-60');
  await expect(editor.getByText('Wavy 60%, down first', { exact: true })).toBeVisible();
  await expect(waves).toHaveValue('3');
  await saved(page);

  // It's kept: after a reload the words are as wavy as they were left.
  await page.reload();
  await expect(editor).toBeVisible();
  await editor.getByTestId('design-rail-layers').click();
  await editor.getByTestId('design-layer').first().click();
  await expect(wave).toHaveValue('-60');
  await expect(waves).toHaveValue('3');
  await expect(curve).toHaveValue('0');

  // Curving them takes the waves off again.
  await curve.fill('40');
  await expect(editor.getByText('Arches 40%', { exact: true })).toBeVisible();
  await expect(wave).toHaveValue('0');
  await expect(waves).toHaveCount(0);

  // Straighten gives back the box the words started in, where it was.
  await straighten.click();
  await expect(curve).toHaveValue('0');
  await expect(straighten).toHaveCount(0);
  await expect.poll(async () => Math.abs((await wide()) - straight)).toBeLessThan(1.5);
  expect(Math.abs((await middle()) - middleWas)).toBeLessThan(1.5);
  await saved(page);
});

test('an owner dresses a post with a seal and bunting, finds a graphic by a word, and gives the seal its colors', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const { email } = await signUpAndConfirm(page, 'design-graphics');
  const workspaceId = await createBusiness(page, { name: 'Bayou Plumbing' });
  await turnOnDesign(page, email, workspaceId);

  await page.goto(`/app/w/${workspaceId}/a/design`);
  await page.getByTestId('design-new').click();
  // A square post, measured in pixels: the sizes typed below are pixels.
  await page.getByTestId('design-size-square').check({ force: true });
  await page.getByTestId('design-new-name').fill('Grand opening');
  await page.getByTestId('design-start').click();
  const editor = page.getByTestId('design-editor');
  await expect(editor).toBeVisible();
  const title = editor.getByTestId('design-props-title');

  // Graphics: every one of ours on a tile, and a kind narrows them.
  await editor.getByTestId('design-rail-graphics').click();
  const panel = editor.getByTestId('design-panel-graphics');
  const tiles = editor.getByTestId('design-graphics').getByRole('button');
  await expect(tiles).toHaveCount(59);
  const ribbons = editor.getByTestId('design-graphic-group-ribbons');
  await ribbons.click();
  await expect(ribbons).toHaveAttribute('aria-pressed', 'true');
  await expect(tiles).toHaveCount(6);
  await ribbons.click();
  await expect(tiles).toHaveCount(59);

  // One is found by a word for what it shows, and a word that finds none says so.
  const search = editor.getByTestId('design-graphic-search');
  await search.fill('zzzz');
  await expect(panel).toContainText('No graphic matches “zzzz”');
  await search.fill('prize');
  await expect(editor.getByTestId('design-add-graphic-rosette')).toBeVisible();

  // A seal lands picked, keeping its shape, with its ring in a second color of its own and no third.
  await search.fill('seal');
  await editor.getByTestId('design-add-graphic-seal-burst').click();
  await expect(title).toHaveText('Graphic');
  const keep = editor.getByTestId('design-keep-shape');
  await expect(keep).toHaveAttribute('aria-pressed', 'true');
  await expect(editor.getByTestId('design-color')).toBeVisible();
  const second = editor.getByTestId('design-color-2-hex');
  await expect(second).toHaveValue('#ffffff');
  await expect(editor.getByTestId('design-color-3')).toHaveCount(0);
  const width = editor.getByTestId('design-width');
  const height = editor.getByTestId('design-height');
  await width.fill('300');
  await expect(height).toHaveValue('300');

  // Its colors are its own to set.
  await editor.getByTestId('design-color-hex').fill('#e03131');
  await second.fill('#f2c200');
  await expect(second).toHaveValue('#f2c200');
  await expect(editor.getByTestId('design-color-hex')).toHaveValue('#e03131');

  // Bunting has three colors, and stretches: it doesn't start by keeping its shape.
  await search.fill('');
  await ribbons.click();
  await editor.getByTestId('design-add-graphic-bunting').click();
  await expect(title).toHaveText('Graphic');
  await expect(keep).toHaveAttribute('aria-pressed', 'false');
  await expect(editor.getByTestId('design-color-2-hex')).toHaveValue('#f2c200');
  await expect(editor.getByTestId('design-color-3-hex')).toHaveValue('#e03131');
  await saved(page);

  // Both are in Layers by name, the newest in front, and the seal's colors are kept after a reload.
  await page.reload();
  await expect(editor).toBeVisible();
  await editor.getByTestId('design-rail-layers').click();
  const layers = editor.getByTestId('design-layer');
  await expect(layers).toHaveCount(2);
  await expect(layers.first()).toContainText('Bunting');
  await expect(layers.last()).toContainText('Burst seal');
  await layers.last().click();
  await expect(title).toHaveText('Graphic');
  await expect(editor.getByTestId('design-color-hex')).toHaveValue('#e03131');
  await expect(editor.getByTestId('design-color-2-hex')).toHaveValue('#f2c200');
  await expect(width).toHaveValue('300');
});

test('an owner puts a photo in a frame, chooses its part, takes it out, and fills a photo grid click by click', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const { email } = await signUpAndConfirm(page, 'design-frames');
  const workspaceId = await createBusiness(page, { name: 'Bayou Plumbing' });
  await turnOnDesign(page, email, workspaceId);
  await page.route('https://images.unsplash.com/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'image/svg+xml',
      headers: { 'access-control-allow-origin': '*' },
      body: STAND_IN_PHOTO,
    }),
  );

  await page.goto(`/app/w/${workspaceId}/a/design`);
  await page.getByTestId('design-new').click();
  // A square post, measured in pixels: the sizes typed below are pixels.
  await page.getByTestId('design-size-square').check({ force: true });
  await page.getByTestId('design-new-name').fill('Before and after');
  await page.getByTestId('design-start').click();
  const editor = page.getByTestId('design-editor');
  await expect(editor).toBeVisible();
  const title = editor.getByTestId('design-props-title');
  const width = editor.getByTestId('design-width');
  const height = editor.getByTestId('design-height');

  // Frames: one in every shape but a line, and 14 photo grids.
  await editor.getByTestId('design-rail-frames').click();
  await expect(editor.getByTestId('design-frames').getByRole('button')).toHaveCount(19);
  await expect(editor.getByTestId('design-grids').getByRole('button')).toHaveCount(14);

  // A circle frame lands empty and picked: a picture to choose, and no fill of its own.
  await editor.getByTestId('design-add-frame-ellipse').click();
  await expect(title).toHaveText('Empty frame');
  await expect(editor.getByTestId('design-frame-shape')).toHaveValue('oval');
  await expect(editor.getByTestId('design-fill')).toHaveCount(0);
  await editor.getByTestId('design-frame-choose').click();
  const into = editor.getByTestId('design-pictures-into-frame');
  await expect(into).toHaveText('Click a picture to put it in the frame that’s picked.');

  // A free photo clicked goes in it: still one thing, now a picture in a frame.
  const photos = editor.getByTestId('design-add-photo');
  const findPhotos = async () => {
    await editor.getByTestId('design-pictures-free').click();
    await editor.getByTestId('design-photo-search').fill('kitchen');
    await editor.getByTestId('design-photo-go').click();
    await expect(photos).toHaveCount(3);
  };
  await findPhotos();
  await expect(into).toBeVisible();
  await photos.first().click();
  await expect(title).toHaveText('Picture in a frame');
  await expect(editor.getByTestId('design-props').getByTestId('design-photo-credit')).toHaveText(
    'Photo by Ana Lima on Unsplash',
  );

  // A frame is any shape it's made: wider, it keeps its height, and its picture is fitted, not stretched.
  const tall = await height.inputValue();
  await width.fill('700');
  await expect(width).toHaveValue('700');
  await expect(height).toHaveValue(tall);

  // Choose the part that shows: the Crop box held to the frame's shape, with no shapes to pick.
  await expect(editor.getByTestId('design-show-all')).toHaveCount(0);
  await editor.getByTestId('design-crop').click();
  const part = page.getByRole('dialog', { name: 'Choose the part that shows' });
  await expect(part.getByTestId('design-crop-box')).toBeVisible();
  await expect(part.getByTestId('design-crop-shape-square')).toHaveCount(0);
  await part.getByTestId('design-crop-box').press('ArrowLeft');
  await expect(part.getByTestId('design-crop-done')).toHaveText('Show this part');
  await part.getByTestId('design-crop-done').click();
  await expect(part).toHaveCount(0);
  await expect(width).toHaveValue('700');
  await expect(height).toHaveValue(tall);

  // Cut to a heart, and another photo takes the first one's place.
  await editor.getByTestId('design-frame-more').selectOption('heart');
  await expect(editor.getByTestId('design-frame-more')).toHaveValue('heart');
  await photos.nth(1).click();
  await expect(editor.getByTestId('design-props').getByTestId('design-photo-credit')).toHaveText(
    'Photo by Sam Okafor on Unsplash',
  );
  await expect(title).toHaveText('Picture in a frame');
  await expect(width).toHaveValue('700');

  // Taken out, the heart is an empty frame where it was. Undo puts the photo back.
  await editor.getByTestId('design-frame-take-out').click();
  await expect(title).toHaveText('Empty frame');
  await expect(editor.getByTestId('design-frame-shape')).toHaveValue('heart');
  await expect(width).toHaveValue('700');
  await editor.getByTestId('design-undo').click();
  await expect(title).toHaveText('Picture in a frame');

  // A photo grid: three frames in a group, picked as one, filled one after the next by clicking photos.
  await editor.getByTestId('design-rail-frames').click();
  await editor.getByTestId('design-add-grid-big-left').click();
  await expect(title).toHaveText('3 things picked');
  await editor.getByTestId('design-rail-pictures').click();
  await findPhotos();
  await expect(into).toBeVisible();
  await photos.nth(0).click();
  await photos.nth(1).click();
  await expect(into).toBeVisible();
  await photos.nth(2).click();
  // Full: nothing is left to fill, so the next photo clicked is a new thing on the page.
  await expect(into).toHaveCount(0);
  await expect(title).toHaveText('3 things picked');
  await photos.nth(0).click();
  await expect(title).toHaveText('Photo');
  await saved(page);

  // It's all kept: the heart with its photo, the grid's three in their group, and the photo on its own.
  await page.reload();
  await expect(editor).toBeVisible();
  await editor.getByTestId('design-rail-layers').click();
  const layers = editor.getByTestId('design-layer');
  await expect(layers).toHaveCount(5);
  await expect(editor.getByTestId('design-layers').getByLabel('In a group')).toHaveCount(3);
  await layers.last().click();
  await expect(title).toHaveText('Picture in a frame');
  await expect(editor.getByTestId('design-frame-more')).toHaveValue('heart');
  await expect(width).toHaveValue('700');
  await layers.nth(1).click();
  await expect(title).toHaveText('Picture in a frame');
  await expect(editor.getByTestId('design-props')).toContainText('Part of a group');
});

test('an owner adds a chart, types and pastes its numbers, and makes the columns a pie and then a progress ring', async ({
  page,
  context,
}) => {
  test.setTimeout(240_000);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const { email } = await signUpAndConfirm(page, 'design-charts');
  const workspaceId = await createBusiness(page, { name: 'Bayou Plumbing' });
  await turnOnDesign(page, email, workspaceId);

  await page.goto(`/app/w/${workspaceId}/a/design`);
  await page.getByTestId('design-new').click();
  await page.getByTestId('design-size-square').check({ force: true });
  await page.getByTestId('design-new-name').fill('Our year in numbers');
  await page.getByTestId('design-start').click();
  const editor = page.getByTestId('design-editor');
  await expect(editor).toBeVisible();
  const title = editor.getByTestId('design-props-title');

  // Charts: seven kinds for a few numbers and three for one, each on a tile.
  await editor.getByTestId('design-rail-charts').click();
  await expect(editor.getByTestId('design-charts').getByRole('button')).toHaveCount(7);
  await expect(editor.getByTestId('design-charts-one').getByRole('button')).toHaveCount(3);

  // A column chart lands picked, with a few plain numbers to type over.
  await editor.getByTestId('design-add-chart-column').click();
  await expect(title).toHaveText('Chart');
  const kind = editor.getByTestId('design-chart-kind');
  await expect(kind).toHaveValue('column');
  const names = editor.getByTestId('design-chart-rows').locator('input[data-chart-name]');
  await expect(names).toHaveCount(4);
  const name = (row: number) => editor.getByTestId(`design-chart-name-${row}`);
  const number = (row: number) => editor.getByTestId(`design-chart-number-${row}`);

  // A name and a number typed, the number as a person writes one.
  await name(1).fill('Repairs');
  await number(1).fill('1,250');
  await expect(number(1)).toHaveValue('1250');

  // What isn't a number is marked, and goes back to the last one that was.
  await number(2).fill('lots');
  await expect(number(2)).toHaveAttribute('aria-invalid', 'true');
  await name(2).click();
  await expect(number(2)).toHaveValue('38');

  // A new row starts with the cursor in it; a row is taken out by its own button.
  await editor.getByTestId('design-chart-add-row').click();
  await expect(names).toHaveCount(5);
  await expect(name(5)).toBeFocused();
  await page.keyboard.type('Decks');
  await number(5).fill('640');
  await editor.getByTestId('design-chart-remove-3').click();
  await expect(names).toHaveCount(4);
  await expect(name(3)).toHaveValue('Winter');
  await expect(name(4)).toHaveValue('Decks');

  // Rows copied from a spreadsheet fill the chart, and Undo takes them back in one step.
  await page.evaluate(() =>
    navigator.clipboard.writeText('Mon\t3\nTue\t7\nWed\t5\nThu\t9\nFri\t12\n'),
  );
  await name(1).focus();
  await page.keyboard.press('ControlOrMeta+V');
  await expect(names).toHaveCount(5);
  await expect(name(5)).toHaveValue('Fri');
  await expect(number(5)).toHaveValue('12');
  await expect(editor.getByTestId('design-chart-pasted')).toHaveText('5 rows filled in.');
  await editor.getByTestId('design-undo').click();
  await expect(names).toHaveCount(4);
  await expect(name(1)).toHaveValue('Repairs');

  // What shows: a dollar sign before each number, and a color for each column.
  await editor.getByTestId('design-chart-before').fill('$');
  await editor.getByTestId('design-chart-many').check();
  await expect(editor.getByTestId('design-chart-many')).toBeChecked();

  // A pie keeps the rows. It shows shares, so it has nothing to write before or after a number.
  await kind.selectOption('pie');
  await expect(names).toHaveCount(4);
  await expect(editor.getByTestId('design-chart-before')).toHaveCount(0);
  await expect(editor.getByTestId('design-chart-many')).toBeChecked();

  // A progress ring shows one number: the first row's, out of what's typed.
  await kind.selectOption('ring');
  await expect(names).toHaveCount(1);
  await expect(name(1)).toHaveValue('Repairs');
  await expect(number(1)).toHaveValue('1250');
  await expect(editor.getByTestId('design-chart-add-row')).toHaveCount(0);
  await expect(editor.getByTestId('design-chart-many')).toHaveCount(0);
  const of = editor.getByTestId('design-chart-of');
  await of.fill('5000');
  await expect(of).toHaveValue('5000');
  await expect(editor.getByTestId('design-chart-before')).toHaveValue('$');
  await saved(page);

  // It's kept: the ring in Layers by name, with its number and what it's out of.
  await page.reload();
  await expect(editor).toBeVisible();
  await editor.getByTestId('design-rail-layers').click();
  const layers = editor.getByTestId('design-layer');
  await expect(layers).toHaveCount(1);
  await expect(layers.first()).toContainText('Progress ring');
  await layers.first().click();
  await expect(title).toHaveText('Chart');
  await expect(kind).toHaveValue('ring');
  await expect(number(1)).toHaveValue('1250');
  await expect(of).toHaveValue('5000');
});

test('an owner adds a table, types in its cells, pastes rows from a spreadsheet and changes how it looks', async ({
  page,
  context,
}) => {
  test.setTimeout(240_000);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const { email } = await signUpAndConfirm(page, 'design-tables');
  const workspaceId = await createBusiness(page, { name: 'Bayou Plumbing' });
  await turnOnDesign(page, email, workspaceId);

  await page.goto(`/app/w/${workspaceId}/a/design`);
  await page.getByTestId('design-new').click();
  await page.getByTestId('design-size-square').check({ force: true });
  await page.getByTestId('design-new-name').fill('Price list');
  await page.getByTestId('design-start').click();
  const editor = page.getByTestId('design-editor');
  await expect(editor).toBeVisible();
  const title = editor.getByTestId('design-props-title');
  const paper = editor.getByTestId('design-page');

  // Tables: ten ready-made ones, each on a tile.
  await editor.getByTestId('design-rail-tables').click();
  await expect(editor.getByTestId('design-tables').getByRole('button')).toHaveCount(10);

  // One with a colored heading lands picked: four rows of three, with words to type over.
  await editor.getByTestId('design-add-table-band').click();
  await expect(title).toHaveText('Table');
  const rows = editor.getByTestId('design-table-rows');
  const cols = editor.getByTestId('design-table-cols');
  await expect(rows).toHaveText('4');
  await expect(cols).toHaveText('3');
  const hint = editor.getByTestId('design-table-hint');
  await expect(hint).toContainText('Double-click a cell');
  const height = editor.getByTestId('design-height');
  const tall = async () => Number(await height.inputValue());
  const snug = await tall();

  // Enter types in its first cell, over the words that were there. Tab goes on to the next cell.
  await paper.focus();
  await page.keyboard.press('Enter');
  const typing = editor.getByTestId('design-table-typing');
  await expect(typing).toBeFocused();
  await expect(typing).toHaveValue('Service');
  await expect(hint).toHaveText('Typing in row 1, column 1.');
  await page.keyboard.type('What we do');
  await expect(typing).toHaveValue('What we do');
  await page.keyboard.press('Tab');
  await expect(typing).toHaveValue('What you get');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(hint).toHaveText('Typing in row 2, column 1.');

  // Words too long for their cell go onto more lines, and the table is taller for them. Shift+Tab goes back, and
  // Esc is done, with the table still picked.
  await page.keyboard.type('Gutter cleaning for a home with one storey, front and back');
  await page.keyboard.press('Shift+Tab');
  await expect(typing).toHaveValue('Price');
  await page.keyboard.press('Escape');
  await expect(typing).toHaveCount(0);
  await expect(title).toHaveText('Table');
  expect(await tall()).toBeGreaterThan(snug);

  // A row under the one being typed in, and out again, without leaving the cell.
  await page.keyboard.press('Enter');
  await expect(typing).toHaveValue('What we do');
  await editor.getByTestId('design-table-row-here').click();
  await expect(rows).toHaveText('5');
  await expect(typing).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(hint).toHaveText('Typing in row 2, column 1.');
  await expect(typing).toHaveValue('');
  await editor.getByTestId('design-table-row-out').click();
  await expect(rows).toHaveText('4');
  await page.keyboard.press('Escape');
  await expect(typing).toHaveCount(0);

  // A column added at the end, and taken out.
  await editor.getByTestId('design-table-col-more').click();
  await expect(cols).toHaveText('4');
  await editor.getByTestId('design-table-col-less').click();
  await expect(cols).toHaveText('3');

  // Rows copied from a spreadsheet fill the cells from the one they're pasted in, and the table grows to hold
  // them. Undo takes them back in one step.
  await paper.focus();
  await page.keyboard.press('Enter');
  await expect(typing).toBeFocused();
  await page.evaluate(() =>
    navigator.clipboard.writeText(
      'Mow\tFront and back\t$45\nEdge\tAlong the walk\t$15\nHedge\tUp to 6 ft\t$60\nLeaves\tBagged\t$80\nMulch\tPer yard\t$95\n',
    ),
  );
  await page.keyboard.press('ControlOrMeta+V');
  await expect(rows).toHaveText('5');
  await expect(typing).toHaveValue('Mow');
  await page.keyboard.press('Escape');
  await editor.getByTestId('design-undo').click();
  await expect(rows).toHaveText('4');
  await editor.getByTestId('design-redo').click();
  await expect(rows).toHaveText('5');

  // Enter goes down a row, as in a spreadsheet. Tab past the last cell is a new row to type in, and Enter in the
  // last row is done.
  await paper.focus();
  await page.keyboard.press('Enter');
  for (let i = 0; i < 4; i += 1) await page.keyboard.press('Enter');
  await expect(hint).toHaveText('Typing in row 5, column 1.');
  await expect(typing).toHaveValue('Mulch');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(typing).toHaveValue('$95');
  await page.keyboard.press('Tab');
  await expect(rows).toHaveText('6');
  await expect(hint).toHaveText('Typing in row 6, column 1.');
  await page.keyboard.type('Weeding');
  await page.keyboard.press('Enter');
  await expect(typing).toHaveCount(0);

  // How it looks: its first row in bold with no band, striped, a line round every cell, and the middle column's
  // words in the middle. A price list starts with its prices on the right.
  const header = editor.getByTestId('design-table-header');
  await expect(header).toHaveValue('fill');
  await header.selectOption('bold');
  const stripes = editor.getByTestId('design-table-stripes');
  await stripes.check();
  const lines = editor.getByTestId('design-table-lines');
  await lines.selectOption('grid');
  const second = editor.getByTestId('design-table-align-2');
  const third = editor.getByTestId('design-table-align-3');
  await expect(third).toHaveAttribute('aria-label', 'Column 3: on the right. Click to change.');
  await expect(second).toHaveAttribute('aria-label', 'Column 2: on the left. Click to change.');
  await second.click();
  await expect(second).toHaveAttribute('aria-label', 'Column 2: in the middle. Click to change.');

  // Bigger words make it taller. A height typed shorter than its words isn't taken; a taller one is.
  const before = await tall();
  const size = editor.getByTestId('design-table-size');
  await size.fill('44');
  await expect.poll(tall).toBeGreaterThan(before);
  const needs = await tall();
  await height.fill('40');
  await size.focus();
  await expect(height).toHaveValue(String(needs));
  await height.fill(String(needs + 100));
  await size.focus();
  await expect(height).toHaveValue(String(needs + 100));
  await saved(page);

  // It's kept: the table in Layers by name, with its rows, its look and its words.
  await page.reload();
  await expect(editor).toBeVisible();
  await editor.getByTestId('design-rail-layers').click();
  const layers = editor.getByTestId('design-layer');
  await expect(layers).toHaveCount(1);
  await expect(layers.first()).toContainText('Table');
  await layers.first().click();
  await expect(title).toHaveText('Table');
  await expect(rows).toHaveText('6');
  await expect(cols).toHaveText('3');
  await expect(header).toHaveValue('bold');
  await expect(stripes).toBeChecked();
  await expect(lines).toHaveValue('grid');
  await expect(second).toHaveAttribute('aria-label', 'Column 2: in the middle. Click to change.');
  await expect(size).toHaveValue('44');
  await expect(height).toHaveValue(String(needs + 100));
  await paper.focus();
  await page.keyboard.press('Enter');
  await expect(typing).toHaveValue('Mow');
});

test('an owner makes a heading come in letter by letter, brings a whole page in, turns to a second page and plays it', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const { email } = await signUpAndConfirm(page, 'design-motion');
  const workspaceId = await createBusiness(page, { name: 'Bayou Plumbing' });
  await turnOnDesign(page, email, workspaceId);

  await page.goto(`/app/w/${workspaceId}/a/design`);
  await page.getByTestId('design-new').click();
  await page.getByTestId('design-size-square').check({ force: true });
  await page.getByTestId('design-new-name').fill('Spring special');
  await page.getByTestId('design-start').click();
  const editor = page.getByTestId('design-editor');
  await expect(editor).toBeVisible();
  const paper = editor.getByTestId('design-page');
  const play = editor.getByTestId('design-play');
  const player = editor.getByTestId('design-player');
  // A look at one change plays, and then the page is back.
  const looked = async () => {
    await expect(player).toBeVisible();
    await expect(player).toHaveCount(0, { timeout: 20_000 });
  };

  // One page with nothing moving on it: there's nothing to play.
  await expect(play).toBeDisabled();

  // Motion is the second of two tabs along the top of the panel on the right, and not on the left. The first,
  // Look, is what shows until it's pressed.
  await editor.getByTestId('design-add-heading').click();
  const lookTab = editor.getByTestId('design-side-look');
  const motionTab = editor.getByTestId('design-side-motion');
  await expect(editor.getByTestId('design-rail-motion')).toHaveCount(0);
  await expect(lookTab).toHaveAttribute('aria-selected', 'true');
  await expect(editor.getByTestId('design-props-title')).toHaveText('Words');
  await motionTab.click();
  await expect(motionTab).toHaveAttribute('aria-selected', 'true');
  await expect(editor.getByTestId('design-props')).toHaveCount(0);
  // Every way in on a tile with five more for words, eight things to do while it shows, and the same ways out.
  // Each list starts with None.
  const panel = editor.getByTestId('design-side-panel-motion');
  await expect(editor.getByTestId('design-motion-thing')).toBeVisible();
  await expect(panel.locator('[data-testid^="design-motion-in-"]')).toHaveCount(21);
  await expect(panel.locator('[data-testid^="design-motion-loop-"]')).toHaveCount(9);
  await expect(panel.locator('[data-testid^="design-motion-out-"]')).toHaveCount(21);
  await expect(editor.getByTestId('design-motion-in-none')).toHaveAttribute('aria-pressed', 'true');
  const startsAfter = editor.getByTestId('design-motion-at');
  await expect(startsAfter).toHaveCount(0);

  // Letter by letter: that part of the page plays once. Now there's something to play, and it can start later.
  const letters = editor.getByTestId('design-motion-in-letters');
  await letters.click();
  await looked();
  await expect(letters).toHaveAttribute('aria-pressed', 'true');
  await expect(play).toBeEnabled();
  await startsAfter.fill('0.5');
  const slow = editor.getByTestId('design-motion-pace-slow');
  await slow.click();
  await looked();
  await expect(slow).toHaveAttribute('aria-selected', 'true');
  const pulse = editor.getByTestId('design-motion-loop-pulse');
  await pulse.click();
  await looked();
  await expect(pulse).toHaveAttribute('aria-pressed', 'true');

  // A box has no ways for words. The tab stays on Motion while something else is added and picked.
  await editor.getByTestId('design-rail-shapes').click();
  await editor.getByTestId('design-add-rect').click();
  await expect(motionTab).toHaveAttribute('aria-selected', 'true');
  await expect(panel.locator('[data-testid^="design-motion-in-"]')).toHaveCount(16);
  // Look is one press away, with the box's own settings, and Motion one press back.
  await lookTab.click();
  await expect(editor.getByTestId('design-props-title')).toBeVisible();
  await expect(editor.getByTestId('design-motion-thing')).toHaveCount(0);
  await motionTab.click();

  // Nothing picked: it's the page. It shows for five seconds unless it says, and it's the last page, so there's no
  // next page to go to.
  await paper.click({ position: { x: 12, y: 12 } });
  await expect(editor.getByTestId('design-motion-page')).toBeVisible();
  const shows = editor.getByTestId('design-motion-page-seconds');
  const whole = editor.getByTestId('design-motion-whole');
  await expect(shows).toHaveValue('5');
  await expect(whole).toHaveText('The whole design plays for 5 s.');
  await shows.fill('3');
  await expect(whole).toHaveText('The whole design plays for 3 s.');
  await expect(panel).toContainText('This is the last page');
  await expect(panel.locator('[data-testid^="design-motion-turn-"]')).toHaveCount(0);

  // Everything comes in: both things rise, one after another, and the heading's own way in is replaced.
  const allRise = editor.getByTestId('design-motion-all-rise');
  await allRise.click();
  await looked();
  await expect(allRise).toHaveAttribute('aria-pressed', 'true');

  // A second page. Back on the first, it can go to the next by a push, which plays the turn once.
  await editor.getByTestId('design-page-add').click();
  await expect(whole).toHaveText('The whole design plays for 6 s.');
  await editor.getByTestId('design-page-1').click();
  await expect(panel.locator('[data-testid^="design-motion-turn-"]')).toHaveCount(7);
  const push = editor.getByTestId('design-motion-turn-push');
  await push.click();
  await looked();
  await expect(push).toHaveAttribute('aria-pressed', 'true');

  // Play: from the page that's showing, with a bar. Pause holds it; dragged to the end, Play starts it again.
  await play.click();
  await expect(player).toBeVisible();
  const toggle = editor.getByTestId('design-player-toggle');
  const time = editor.getByTestId('design-player-time');
  await expect(player).toHaveAttribute('data-state', 'playing');
  await toggle.click();
  await expect(player).toHaveAttribute('data-state', 'paused');
  await expect(time).toContainText('of 6 s');
  await editor.getByTestId('design-player-scrub').fill('6');
  await expect(time).toHaveText('6 s of 6 s');
  await expect(toggle).toHaveAttribute('aria-label', 'Play again');
  await toggle.click();
  await expect(player).toHaveAttribute('data-state', 'playing');
  // Esc is back to changing it.
  await page.keyboard.press('Escape');
  await expect(player).toHaveCount(0);
  await saved(page);

  // It's kept: the page's time and its turn, and both things rising in, the heading still pulsing slowly.
  await page.reload();
  await expect(editor).toBeVisible();
  await motionTab.click();
  await expect(shows).toHaveValue('3');
  await expect(push).toHaveAttribute('aria-pressed', 'true');
  await expect(allRise).toHaveAttribute('aria-pressed', 'true');
  await paper.focus();
  await page.keyboard.press('ControlOrMeta+A');
  await expect(editor.getByTestId('design-motion-for')).toHaveText('2 things');
  await expect(editor.getByTestId('design-motion-in-rise')).toHaveAttribute('aria-pressed', 'true');
  await editor.getByTestId('design-rail-layers').click();
  await editor.getByTestId('design-layer').last().click();
  await expect(pulse).toHaveAttribute('aria-pressed', 'true');
  await expect(slow).toHaveAttribute('aria-selected', 'true');

  // Download makes a video of it: both pages one after another, at the post's own pixels, as long as it plays.
  await editor.getByTestId('design-download').click();
  await page.getByTestId('design-download-video').check({ force: true });
  const comesOut = page.getByTestId('design-download-size');
  await expect(page.getByTestId('design-download-all')).toBeChecked();
  await expect(comesOut).toHaveText('1,080 × 1,080 pixels, 6 s long');
  // Something on it moves, so nothing says it would stand still. One page of it alone is that page's seconds.
  await expect(page.getByTestId('design-video-still')).toHaveCount(0);
  await page.getByTestId('design-download-this').check({ force: true });
  await expect(comesOut).toHaveText('1,080 × 1,080 pixels, 3 s long');
  // A video isn't a picture: nothing offers to keep it in Your pictures.
  await expect(page.getByTestId('design-keep')).toHaveCount(0);
  const go = page.getByTestId('design-download-go');
  await expect(go).toHaveText('Download video');
  const [video] = await Promise.all([page.waitForEvent('download'), go.click()]);
  // An MP4 where the browser can make one, and a WebM where it can't.
  expect(video.suggestedFilename()).toMatch(/^Spring special\.(mp4|webm)$/);
  await expect(page.getByTestId('design-video-progress')).toHaveCount(0);
});

test('an owner puts a sound under a post, hears it in Play, and gets a video with its sound', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const { email } = await signUpAndConfirm(page, 'design-sound');
  const workspaceId = await createBusiness(page, { name: 'Bayou Plumbing' });
  await turnOnDesign(page, email, workspaceId);

  await page.goto(`/app/w/${workspaceId}/a/design`);
  await page.getByTestId('design-new').click();
  await page.getByTestId('design-size-square').check({ force: true });
  await page.getByTestId('design-new-name').fill('Grand opening');
  await page.getByTestId('design-start').click();
  const editor = page.getByTestId('design-editor');
  await expect(editor).toBeVisible();
  const play = editor.getByTestId('design-play');
  const player = editor.getByTestId('design-player');
  // One still page: there's nothing to play yet.
  await expect(play).toBeDisabled();

  // A sound is added under Music, on the left.
  await editor.getByTestId('design-rail-music').click();
  const add = editor.getByTestId('design-sound-add');
  await expect(add).toBeVisible();
  const file = editor.getByTestId('design-sound-file');
  // A kind of sound a design doesn't take is refused, saying which it does.
  await file.setInputFiles({
    name: 'song.wav',
    mimeType: 'audio/wav',
    buffer: Buffer.from('RIFF'),
  });
  await expect(
    page.getByText('song.wav isn’t a kind of sound a design takes. Pick an MP3, M4A or AAC file.'),
  ).toBeVisible();
  await expect(add).toBeVisible();

  // Two seconds of a chime: kept with the design, and Music says which sound it has.
  await file.setInputFiles(fileURLToPath(new URL('./fixtures/chime.mp3', import.meta.url)));
  await expect(
    page.getByText('chime.mp3 plays under your design now. Press Play to hear it.'),
  ).toBeVisible({ timeout: 30_000 });
  await expect(editor.getByTestId('design-music-now')).toContainText('chime.mp3');
  await expect(editor.getByTestId('design-sound-another')).toBeVisible();
  // How it plays is under Motion, on the right: the button opens it, and the panel says what the sound is.
  await editor.getByTestId('design-music-plays').click();
  const name = editor.getByTestId('design-sound-name');
  await expect(name).toHaveText(/^chime\.mp3 · 2(\.\d)? s$/);
  // It's shorter than the page shows for, and the panel says so until it's set to start again.
  const note = editor.getByTestId('design-sound-note');
  await expect(note).toContainText('After that the design plays in silence.');
  await editor.getByTestId('design-sound-again').check();
  await expect(note).toHaveCount(0);
  await editor.getByTestId('design-sound-volume').fill('60');
  await expect(editor.getByTestId('design-side-panel-motion')).toContainText('60%');
  await saved(page);

  // A still page with a sound can be played. The bar's button turns the sound off and on.
  await expect(play).toBeEnabled();
  await play.click();
  await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 20_000 });
  const speaker = editor.getByTestId('design-player-sound');
  await expect(speaker).toHaveAttribute('data-state', 'on');
  await speaker.click();
  await expect(speaker).toHaveAttribute('data-state', 'off');
  await expect(speaker).toHaveAttribute('aria-label', 'Turn the sound on');
  await speaker.click();
  await expect(speaker).toHaveAttribute('data-state', 'on');
  await page.keyboard.press('Escape');
  await expect(player).toHaveCount(0);

  // It's kept: after a reload the design still has its sound, played from where it's kept.
  await page.reload();
  await expect(editor).toBeVisible();
  await editor.getByTestId('design-side-motion').click();
  await expect(name).toHaveText(/^chime\.mp3 · 2(\.\d)? s$/);
  await expect(editor.getByTestId('design-sound-gone')).toHaveCount(0);
  await expect(editor.getByTestId('design-sound-again')).toBeChecked();
  await expect(editor.getByTestId('design-sound-volume')).toHaveValue('60');
  await play.click();
  await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 20_000 });
  await expect(speaker).toHaveAttribute('data-state', 'on');
  await page.keyboard.press('Escape');
  await expect(player).toHaveCount(0);

  // Download's video comes with the sound, and says so first.
  await editor.getByTestId('design-download').click();
  await page.getByTestId('design-download-video').check({ force: true });
  await expect(page.getByTestId('design-download-size')).toHaveText(
    '1,080 × 1,080 pixels, 5 s long, with its sound',
  );
  await expect(page.getByTestId('design-video-sound-gone')).toHaveCount(0);
  await expect(page.getByTestId('design-video-no-sound')).toHaveCount(0);
  const go = page.getByTestId('design-download-go');
  await expect(go).toHaveText('Download video');
  const [video] = await Promise.all([page.waitForEvent('download'), go.click()]);
  expect(video.suggestedFilename()).toMatch(/^Grand opening\.(mp4|webm)$/);
  await expect(page.getByTestId('design-video-progress')).toHaveCount(0);
  await expect(go).toHaveCount(0);

  // Remove takes it off the design, and one still page has nothing to play again. Motion's button opens Music,
  // where another is added.
  await editor.getByTestId('design-sound-remove').click();
  await expect(page.getByText('The sound is off your design.')).toBeVisible();
  await editor.getByTestId('design-sound-open').click();
  await expect(add).toBeVisible();
  await expect(play).toBeDisabled();
  await saved(page);
});

test('an owner sets exactly when a heading comes in and leaves, its ramp, and when the sound starts and fades', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const { email } = await signUpAndConfirm(page, 'design-timing');
  const workspaceId = await createBusiness(page, { name: 'Bayou Plumbing' });
  await turnOnDesign(page, email, workspaceId);

  await page.goto(`/app/w/${workspaceId}/a/design`);
  await page.getByTestId('design-new').click();
  await page.getByTestId('design-size-square').check({ force: true });
  await page.getByTestId('design-new-name').fill('Open house');
  await page.getByTestId('design-start').click();
  const editor = page.getByTestId('design-editor');
  await expect(editor).toBeVisible();
  const paper = editor.getByTestId('design-page');
  const player = editor.getByTestId('design-player');
  // A look at one change plays, and then the page is back.
  const looked = async () => {
    await expect(player).toBeVisible();
    await expect(player).toHaveCount(0, { timeout: 20_000 });
  };

  // A heading that doesn't move has nothing to time: no boxes, and no ramps.
  await editor.getByTestId('design-add-heading').click();
  await editor.getByTestId('design-side-motion').click();
  const panel = editor.getByTestId('design-side-panel-motion');
  const takesIn = editor.getByTestId('design-motion-takes-in');
  const takesInBack = editor.getByTestId('design-motion-takes-in-back');
  const leavesAt = editor.getByTestId('design-motion-leaves-at');
  const leavesAtBack = editor.getByTestId('design-motion-leaves-at-back');
  const takesOut = editor.getByTestId('design-motion-takes-out');
  const ramps = panel.locator('[data-testid^="design-motion-ramp-"]');
  await expect(takesIn).toHaveCount(0);
  await expect(leavesAt).toHaveCount(0);
  await expect(ramps).toHaveCount(0);

  // It rises in. How long that takes is the way's own until a time is typed, and then an arrow puts it back.
  await editor.getByTestId('design-motion-in-rise').click();
  await looked();
  await expect(takesIn).toHaveValue(/^0\.\d$/);
  const own = await takesIn.inputValue();
  await expect(takesInBack).toHaveCount(0);
  await takesIn.fill('2');
  await expect(takesInBack).toBeVisible();

  // A ramp: its own, or one of four. Picking one plays that part of the page once.
  await expect(ramps).toHaveCount(5);
  await expect(editor.getByTestId('design-motion-ramp-own')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  const speedsUp = editor.getByTestId('design-motion-ramp-up');
  await speedsUp.click();
  await looked();
  await expect(speedsUp).toHaveAttribute('aria-pressed', 'true');

  // It fades out. Left alone, it has just gone as the page ends, five seconds in.
  await editor.getByTestId('design-motion-out-fade').click();
  await looked();
  const leaves = Number(await leavesAt.inputValue());
  const lasts = Number(await takesOut.inputValue());
  expect(Math.abs(leaves + lasts - 5)).toBeLessThan(0.15);
  await expect(leavesAtBack).toHaveCount(0);
  // Told when to leave and for how long, it's gone from then on.
  await leavesAt.fill('3');
  await takesOut.fill('1');
  await expect(leavesAtBack).toBeVisible();
  await saved(page);

  // It's kept.
  await page.reload();
  await expect(editor).toBeVisible();
  await editor.getByTestId('design-rail-layers').click();
  await editor.getByTestId('design-layer').first().click();
  await editor.getByTestId('design-side-motion').click();
  await expect(takesIn).toHaveValue('2');
  await expect(leavesAt).toHaveValue('3');
  await expect(takesOut).toHaveValue('1');
  await expect(speedsUp).toHaveAttribute('aria-pressed', 'true');
  // The arrows put the way's own time back, and leaving back to the end of the page: a second before it.
  await takesInBack.click();
  await expect(takesIn).toHaveValue(own);
  await expect(takesInBack).toHaveCount(0);
  await leavesAtBack.click();
  await expect(leavesAt).toHaveValue('4');
  await expect(leavesAtBack).toHaveCount(0);

  // The sound: two seconds of a chime, added under Music, under a page that shows for five. With nothing picked,
  // Motion says how it plays.
  await paper.click({ position: { x: 12, y: 12 } });
  await expect(editor.getByTestId('design-motion-page')).toBeVisible();
  await editor.getByTestId('design-rail-music').click();
  await editor
    .getByTestId('design-sound-file')
    .setInputFiles(fileURLToPath(new URL('./fixtures/chime.mp3', import.meta.url)));
  await expect(
    page.getByText('chime.mp3 plays under your design now. Press Play to hear it.'),
  ).toBeVisible({ timeout: 30_000 });
  const startsAt = editor.getByTestId('design-sound-at');
  const to = editor.getByTestId('design-sound-to');
  const toBack = editor.getByTestId('design-sound-to-back');
  const fadeIn = editor.getByTestId('design-sound-fade-in');
  const fadeOut = editor.getByTestId('design-sound-fade-out');
  const note = editor.getByTestId('design-sound-note');
  await expect(startsAt).toHaveValue('0');
  await expect(editor.getByTestId('design-sound-from')).toHaveValue('0');
  await expect(to).toHaveValue(/^2(\.\d)?$/);
  await expect(toBack).toHaveCount(0);
  await expect(fadeIn).toHaveValue('0');
  // It plays to its own end, so nothing fades it out until someone says, or it's cut short.
  await expect(fadeOut).toHaveValue('0');
  await to.fill('1.5');
  await expect(fadeOut).toHaveValue('1');
  await expect(toBack).toBeVisible();
  // It starts a second into the design, so it runs out two and a half seconds in.
  await startsAt.fill('1');
  await expect(note).toContainText('It runs out 2.5 s in.');
  await fadeIn.fill('0.5');
  await fadeOut.fill('0.5');
  // One that starts after the design has ended is never heard, and the panel says what to do.
  await startsAt.fill('9');
  await expect(note).toContainText('never heard');
  await startsAt.fill('1');
  await expect(note).toContainText('It runs out 2.5 s in.');
  await saved(page);

  // It's kept, and the arrow puts the sound's own end back.
  await page.reload();
  await expect(editor).toBeVisible();
  await editor.getByTestId('design-side-motion').click();
  await expect(startsAt).toHaveValue('1');
  await expect(to).toHaveValue('1.5');
  await expect(fadeIn).toHaveValue('0.5');
  await expect(fadeOut).toHaveValue('0.5');
  await toBack.click();
  await expect(to).toHaveValue(/^2(\.\d)?$/);
  await expect(toBack).toHaveCount(0);
  await saved(page);
});

test('an owner opens the timeline, drags when a heading comes in and how long it takes, moves the sound, and goes to a moment', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const { email } = await signUpAndConfirm(page, 'design-timeline');
  const workspaceId = await createBusiness(page, { name: 'Bayou Plumbing' });
  await turnOnDesign(page, email, workspaceId);

  await page.goto(`/app/w/${workspaceId}/a/design`);
  await page.getByTestId('design-new').click();
  await page.getByTestId('design-size-square').check({ force: true });
  await page.getByTestId('design-new-name').fill('Open house');
  await page.getByTestId('design-start').click();
  const editor = page.getByTestId('design-editor');
  await expect(editor).toBeVisible();
  const paper = editor.getByTestId('design-page');
  const player = editor.getByTestId('design-player');
  const line = editor.getByTestId('design-timeline');
  const clock = editor.getByTestId('design-timeline-clock');
  const startsAfter = editor.getByTestId('design-motion-at');
  const takesIn = editor.getByTestId('design-motion-takes-in');
  // A drag along the timeline, by so many seconds at the scale it's drawn at. It lands on a tenth of a second.
  const pull = async (what: ReturnType<typeof editor.getByTestId>, seconds: number) => {
    const scale = Number(
      await editor.getByTestId('design-timeline-rows').getAttribute('data-scale'),
    );
    const box = (await what.boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (let i = 1; i <= 6; i++) await page.mouse.move(x + (seconds * scale * i) / 6, y);
    await page.mouse.up();
  };

  // A heading that rises in. The timeline opens under the page, with a row for it and a block for its coming in.
  await editor.getByTestId('design-add-heading').click();
  await editor.getByTestId('design-side-motion').click();
  await editor.getByTestId('design-motion-in-rise').click();
  await expect(player).toBeVisible();
  await expect(player).toHaveCount(0, { timeout: 20_000 });
  await expect(line).toHaveCount(0);
  await editor.getByTestId('design-timeline-toggle').click();
  await expect(line).toBeVisible();
  await expect(clock).toHaveText('Plays for 5 s');
  await expect(editor.getByTestId('design-timeline-thing')).toHaveCount(1);
  const block = editor.getByTestId('design-timeline-in-block');
  await expect(block).toBeVisible();
  await expect(startsAfter).toHaveValue('0');
  const own = await takesIn.inputValue();

  // Dragging the block is when it starts. Dragging its end is how long it takes. Each is the box under Motion.
  await pull(block, 1);
  await expect(startsAfter).toHaveValue('1');
  await expect(takesIn).toHaveValue(own);
  await pull(editor.getByTestId('design-timeline-in-to'), 0.5);
  await expect(takesIn).toHaveValue(String(Math.round((Number(own) + 0.5) * 100) / 100));
  await expect(startsAfter).toHaveValue('1');
  // One drag is one step to undo.
  await editor.getByTestId('design-undo').click();
  await expect(takesIn).toHaveValue(own);
  await expect(startsAfter).toHaveValue('1');
  // An arrow key moves it a tenth of a second, and Delete here doesn't take the heading off the page.
  await block.focus();
  await page.keyboard.press('ArrowRight');
  await expect(startsAfter).toHaveValue('1.1');
  await page.keyboard.press('Delete');
  await expect(editor.getByTestId('design-timeline-thing')).toHaveCount(1);

  // The sound has a row of its own. With none yet, it offers to add one, which opens Music on the left and how the
  // sound plays on the right; then its block is dragged later, clear of anything it would line up with.
  await editor.getByTestId('design-timeline-add-sound').click();
  await editor
    .getByTestId('design-sound-file')
    .setInputFiles(fileURLToPath(new URL('./fixtures/chime.mp3', import.meta.url)));
  const sound = editor.getByTestId('design-timeline-sound-block');
  await expect(sound).toBeVisible({ timeout: 30_000 });
  await expect(editor.getByTestId('design-sound-at')).toHaveValue('0');
  await pull(sound, 2.5);
  await expect(editor.getByTestId('design-sound-at')).toHaveValue('2.5');

  // A click on the ruler shows the design held at that moment, with a line through the rows.
  const ruler = (await editor.getByTestId('design-timeline-ruler').boundingBox())!;
  const scale = Number(await editor.getByTestId('design-timeline-rows').getAttribute('data-scale'));
  await page.mouse.click(ruler.x + 12 + 4 * scale, ruler.y + ruler.height / 2);
  await expect(player).toBeVisible();
  await expect(player).toHaveAttribute('data-state', 'paused');
  await expect(clock).toHaveText(/^0:0(3\.99|4\.0[01]) of 0:05\.00$/);
  await expect(editor.getByTestId('design-timeline-head')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(player).toHaveCount(0);
  await expect(clock).toHaveText('Plays for 5 s');

  // The page's right edge is how long it shows.
  await pull(editor.getByTestId('design-timeline-page-1-end'), -1);
  await expect(clock).toHaveText('Plays for 4 s');
  await saved(page);

  // It's kept, and the timeline is still open: a click on the heading's row picks it and shows its times.
  await page.reload();
  await expect(editor).toBeVisible();
  await expect(line).toBeVisible();
  await expect(clock).toHaveText('Plays for 4 s');
  await editor.getByTestId('design-timeline-name').click();
  await expect(startsAfter).toHaveValue('1.1');
  await expect(takesIn).toHaveValue(own);
  await paper.click({ position: { x: 12, y: 12 } });
  await expect(editor.getByTestId('design-sound-at')).toHaveValue('2.5');

  // Hidden, it stays hidden.
  await editor.getByTestId('design-timeline-hide').click();
  await expect(line).toHaveCount(0);
  await page.reload();
  await expect(editor).toBeVisible();
  await expect(editor.getByTestId('design-timeline-toggle')).toBeVisible();
  await expect(line).toHaveCount(0);
});

test('an owner adds a song, sees its beat marked on the timeline, and puts a heading and a page on the beat', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const { email } = await signUpAndConfirm(page, 'design-beat');
  const workspaceId = await createBusiness(page, { name: 'Bayou Plumbing' });
  await turnOnDesign(page, email, workspaceId);

  await page.goto(`/app/w/${workspaceId}/a/design`);
  await page.getByTestId('design-new').click();
  await page.getByTestId('design-size-square').check({ force: true });
  await page.getByTestId('design-new-name').fill('Summer sale');
  await page.getByTestId('design-start').click();
  const editor = page.getByTestId('design-editor');
  await expect(editor).toBeVisible();
  const paper = editor.getByTestId('design-page');
  const player = editor.getByTestId('design-player');
  const clock = editor.getByTestId('design-timeline-clock');
  const says = editor.getByTestId('design-timeline-says');
  const marks = editor.getByTestId('design-timeline-beat');
  const bpm = editor.getByTestId('design-sound-bpm');
  const firstAt = editor.getByTestId('design-sound-beat-first');
  // A drag along the timeline by so many seconds, with the pointer still down at the end of it.
  const pullAndHold = async (what: ReturnType<typeof editor.getByTestId>, seconds: number) => {
    const scale = Number(
      await editor.getByTestId('design-timeline-rows').getAttribute('data-scale'),
    );
    const box = (await what.boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (let i = 1; i <= 6; i++) await page.mouse.move(x + (seconds * scale * i) / 6, y);
  };

  // A heading that rises in, and the timeline open under the page.
  await editor.getByTestId('design-add-heading').click();
  await editor.getByTestId('design-side-motion').click();
  await editor.getByTestId('design-motion-in-rise').click();
  await expect(player).toBeVisible();
  await expect(player).toHaveCount(0, { timeout: 20_000 });
  await editor.getByTestId('design-timeline-toggle').click();
  await expect(clock).toHaveText('Plays for 5 s');

  // A song from the computer, eight seconds at 120 beats a minute. Its beat is found as it's added, and the
  // message says so.
  await paper.click({ position: { x: 12, y: 12 } });
  await expect(editor.getByTestId('design-motion-page')).toBeVisible();
  await editor.getByTestId('design-rail-music').click();
  await editor
    .getByTestId('design-sound-file')
    .setInputFiles(fileURLToPath(new URL('./fixtures/beat.mp3', import.meta.url)));
  await expect(
    page.getByText(
      'beat.mp3 plays under your design now, and its beat (120 a minute) is marked on the timeline. Press Play to hear it.',
    ),
  ).toBeVisible({ timeout: 30_000 });
  await expect(bpm).toHaveValue('120');
  // The first beat is a quarter of a second in, give or take how this browser reads an MP3 out.
  const first = Number(await firstAt.inputValue());
  expect(first).toBeGreaterThan(0.15);
  expect(first).toBeLessThan(0.35);
  const beat = (n: number) => Math.round((first + n * 0.5) * 100) / 100;

  // The timeline marks every beat under the five seconds the design plays: two a second.
  await expect(marks).toHaveCount(10);
  await editor.getByTestId('design-sound-beat-half').click();
  await expect(bpm).toHaveValue('60');
  await expect(marks).toHaveCount(5);
  await editor.getByTestId('design-sound-beat-double').click();
  await expect(bpm).toHaveValue('120');
  await expect(marks).toHaveCount(10);
  // The message has gone before anything is dragged: as it leaves, it lies over the timeline's lower rows.
  await expect(
    page.getByText('beat.mp3 plays under your design now', { exact: false }),
  ).toHaveCount(0, { timeout: 15_000 });

  // The heading's block dragged to just short of the third beat lands on it, and the timeline says so.
  await pullAndHold(editor.getByTestId('design-timeline-in-block'), beat(2) - 0.02);
  await expect(says).toContainText('on the beat');
  await expect(editor.getByTestId('design-timeline-lined')).toBeVisible();
  await page.mouse.up();
  await editor.getByTestId('design-timeline-name').click();
  await expect(editor.getByTestId('design-motion-at')).toHaveValue(String(beat(2)));

  // The page's right edge lands on a beat too: the page gives way on it.
  await pullAndHold(editor.getByTestId('design-timeline-page-1-end'), beat(7) - 0.02 - 5);
  await expect(says).toHaveText(`Page 1 shows for ${beat(7)} s, on the beat`);
  await page.mouse.up();
  await expect(clock).toHaveText(`Plays for ${beat(7)} s`);

  // Taking the beat off clears the marks. Find the beat listens to the sound again and puts them back.
  await paper.click({ position: { x: 12, y: 12 } });
  await editor.getByTestId('design-sound-beat-off').click();
  await expect(marks).toHaveCount(0);
  await expect(bpm).toHaveCount(0);
  await editor.getByTestId('design-sound-beat-find').click();
  await expect(
    page.getByText('Found 120 beats a minute. They’re marked on the timeline.'),
  ).toBeVisible({ timeout: 30_000 });
  await expect(bpm).toHaveValue('120');
  await expect(marks).not.toHaveCount(0);
  await saved(page);

  // It's kept with the design.
  await page.reload();
  await expect(editor).toBeVisible();
  await expect(clock).toHaveText(`Plays for ${beat(7)} s`);
  await editor.getByTestId('design-side-motion').click();
  await expect(bpm).toHaveValue('120');
  await expect(marks).not.toHaveCount(0);
});

test('an owner puts a video clip on a post, cuts it to a part, plays it, and gets a video of it', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const { email } = await signUpAndConfirm(page, 'design-clip');
  const workspaceId = await createBusiness(page, { name: 'Bayou Plumbing' });
  await turnOnDesign(page, email, workspaceId);

  await page.goto(`/app/w/${workspaceId}/a/design`);
  await page.getByTestId('design-new').click();
  await page.getByTestId('design-size-square').check({ force: true });
  await page.getByTestId('design-new-name').fill('Kitchen tour');
  await page.getByTestId('design-start').click();
  const editor = page.getByTestId('design-editor');
  await expect(editor).toBeVisible();
  const play = editor.getByTestId('design-play');
  const player = editor.getByTestId('design-player');
  // One still page: there's nothing to play yet.
  await expect(play).toBeDisabled();

  // Videos is on the left, with the clips this design holds under it: none yet.
  await editor.getByTestId('design-rail-videos').click();
  const add = editor.getByTestId('design-clip-add');
  await expect(add).toBeVisible();
  const tiles = editor.getByTestId('design-clip-tile');
  await expect(tiles).toHaveCount(0);
  const file = editor.getByTestId('design-clip-file');
  // A kind of video a design doesn't take is refused, saying which it does.
  await file.setInputFiles({
    name: 'tour.avi',
    mimeType: 'video/x-msvideo',
    buffer: Buffer.from('RIFF'),
  });
  await expect(
    page.getByText('tour.avi isn’t a kind of video a design takes. Pick an MP4, MOV or WebM file.'),
  ).toBeVisible();
  await expect(tiles).toHaveCount(0);

  // Six seconds of a clip on a page that shows for five: the page is made as long as the clip.
  await file.setInputFiles(fileURLToPath(new URL('./fixtures/tour.webm', import.meta.url)));
  await expect(
    page.getByText(
      'tour.webm is on your page, and the page now shows for 6 s so all of it is seen. Press Play to watch it.',
    ),
  ).toBeVisible({ timeout: 30_000 });
  await expect(tiles).toHaveCount(1);
  await expect(tiles).toContainText('tour.webm · 6 s');

  // It's picked, and Motion says what it is and which part of it plays: all of it.
  await editor.getByTestId('design-side-motion').click();
  await expect(editor.getByTestId('design-clip-name')).toHaveText('tour.webm · 6 s');
  const from = editor.getByTestId('design-clip-from');
  const to = editor.getByTestId('design-clip-to');
  const note = editor.getByTestId('design-clip-note');
  await expect(from).toHaveValue('0');
  await expect(to).toHaveValue('6');
  await expect(note).toContainText('It plays for as long as its page shows.');
  await expect(editor.getByTestId('design-clip-again')).toHaveCount(0);

  // Cut to its first three seconds, it runs out before its page does: it holds, or starts again.
  await to.fill('3');
  await to.blur();
  await expect(note).toContainText(
    'It runs out 3 s in, then holds its last picture until the page ends.',
  );
  const again = editor.getByTestId('design-clip-again');
  await again.check();
  await expect(note).toContainText('It starts twice before its page ends.');
  await again.uncheck();
  // Or the page shows for as long as the part that plays.
  const fit = editor.getByTestId('design-clip-page');
  await expect(fit).toHaveText('Show the page for 3 s');
  await fit.click();
  await expect(note).toContainText('It plays for as long as its page shows.');
  await expect(fit).toHaveCount(0);
  await saved(page);

  // A page with a clip can be played.
  await expect(play).toBeEnabled();
  await play.click();
  await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 20_000 });
  await page.keyboard.press('Escape');
  await expect(player).toHaveCount(0);

  // It's kept: after a reload the clip is on the page, cut to the same part, played from where it's kept.
  await page.reload();
  await expect(editor).toBeVisible();
  await editor.getByTestId('design-rail-layers').click();
  const layers = editor.getByTestId('design-layer');
  await expect(layers).toHaveCount(1);
  await expect(layers.first()).toContainText('Video clip');
  await layers.first().click();
  await editor.getByTestId('design-side-motion').click();
  await expect(editor.getByTestId('design-clip-name')).toHaveText('tour.webm · 6 s');
  await expect(editor.getByTestId('design-clip-gone')).toHaveCount(0);
  await expect(to).toHaveValue('3');
  await play.click();
  await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 20_000 });
  await page.keyboard.press('Escape');
  await expect(player).toHaveCount(0);

  // Download's video is as long as the page, with the clip playing in it.
  await editor.getByTestId('design-download').click();
  await page.getByTestId('design-download-video').check({ force: true });
  await expect(page.getByTestId('design-download-size')).toHaveText(
    '1,080 × 1,080 pixels, 3 s long',
  );
  await expect(page.getByTestId('design-video-still')).toHaveCount(0);
  const go = page.getByTestId('design-download-go');
  await expect(go).toHaveText('Download video');
  const [video] = await Promise.all([page.waitForEvent('download'), go.click()]);
  expect(video.suggestedFilename()).toMatch(/^Kitchen tour\.(mp4|webm)$/);
  await expect(page.getByTestId('design-video-progress')).toHaveCount(0);
  await expect(go).toHaveCount(0);

  // A picture of the page still comes out: it shows the clip's first picture.
  await editor.getByTestId('design-download').click();
  await page.getByTestId('design-download-png').check({ force: true });
  const [picture] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('design-download-go').click(),
  ]);
  expect(picture.suggestedFilename()).toBe('Kitchen tour.png');
});

test('an owner brings a free video onto a post, and puts free music under it', async ({ page }) => {
  test.setTimeout(240_000);
  const { email } = await signUpAndConfirm(page, 'design-stock');
  const workspaceId = await createBusiness(page, { name: 'Bayou Plumbing' });
  await turnOnDesign(page, email, workspaceId);

  await page.goto(`/app/w/${workspaceId}/a/design`);
  await page.getByTestId('design-new').click();
  await page.getByTestId('design-size-square').check({ force: true });
  await page.getByTestId('design-new-name').fill('Open house');
  await page.getByTestId('design-start').click();
  const editor = page.getByTestId('design-editor');
  await expect(editor).toBeVisible();
  const paper = editor.getByTestId('design-page');
  const play = editor.getByTestId('design-play');
  const player = editor.getByTestId('design-player');
  await expect(play).toBeDisabled();

  // Videos has two lists where free videos are set up: the person's own, and the free ones.
  await editor.getByTestId('design-rail-videos').click();
  await expect(editor.getByTestId('design-clip-add')).toBeVisible();
  const free = editor.getByTestId('design-videos-free');
  await expect(free).toHaveText('Free videos');
  await free.click();
  // It opens on a few, with the cursor in the search box, and says where they come from.
  const found = editor.getByTestId('design-add-video');
  await expect(found).toHaveCount(3);
  await expect(editor.getByTestId('design-video-search')).toBeFocused();
  await expect(found.first()).toHaveAccessibleName('Add this video: A plumber fixing a sink, 2 s');
  const from = editor.getByTestId('design-stock-from');
  await expect(from).toContainText('Free videos come from Coverr.');
  await expect(from.getByRole('link', { name: 'Coverr' })).toHaveAttribute(
    'href',
    /^https:\/\/coverr\.co\//,
  );
  // A shape keeps the list to it, and a search is asked when Search is pressed.
  await editor.getByTestId('design-video-shape-tall').click();
  await expect(found).toHaveCount(1);
  await expect(found.first()).toHaveAccessibleName('Add this video: Pouring a cup of coffee, 2 s');
  await editor.getByTestId('design-video-shape-any').click();
  await expect(found).toHaveCount(3);
  // A category keeps it to the library's own, where the order is the library's too.
  const category = editor.getByTestId('design-video-category');
  await category.selectOption({ label: 'Food' });
  await expect(found).toHaveCount(1);
  await expect(found.first()).toHaveAccessibleName('Add this video: Pouring a cup of coffee, 2 s');
  await expect(editor.getByTestId('design-video-sort')).toBeDisabled();
  await category.selectOption({ label: 'All categories' });
  await expect(found).toHaveCount(3);
  await expect(editor.getByTestId('design-video-sort')).toBeEnabled();
  await editor.getByTestId('design-video-search').fill('plumber');
  await editor.getByTestId('design-video-go').click();
  await expect(found).toHaveCount(3);

  // One can be watched larger before it's added; closing it adds nothing.
  const watch = editor.getByTestId('design-video-watch');
  await expect(watch).toHaveCount(3);
  await expect(watch.first()).toHaveAccessibleName('Watch A plumber fixing a sink, larger, 2 s');
  await watch.first().click();
  const watching = page.getByTestId('design-video-watching');
  await expect(watching).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'A plumber fixing a sink' })).toBeVisible();
  await expect(watching).toContainText('2 s · Wide');
  await expect(watching.getByTestId('design-stock-credit-video')).toHaveText('Video from Coverr');
  await page.keyboard.press('Escape');
  await expect(watching).toHaveCount(0);

  // Add to page there brings it in as the design's own clip, as a click on its tile does, and it lands on the page.
  await watch.first().click();
  await page.getByTestId('design-video-add').click();
  await expect(watching).toHaveCount(0);
  await expect(
    page.getByText('A plumber fixing a sink.webm is on your page. Press Play to watch it.'),
  ).toBeVisible({ timeout: 45_000 });
  await expect(editor.getByTestId('design-video-bringing')).toHaveText('');
  // It's picked: Motion says what it is, and where it came from.
  await editor.getByTestId('design-side-motion').click();
  const clipName = editor.getByTestId('design-clip-name');
  await expect(clipName).toHaveText(/^A plumber fixing a sink\.webm · 2(\.\d+)? s$/);
  const videoCredit = editor.getByTestId('design-stock-credit-video');
  await expect(videoCredit).toHaveText('Video from Coverr');
  await expect(videoCredit.getByRole('link')).toHaveAttribute('href', /^https:\/\/coverr\.co\//);
  // It's one of the design's own clips now, to put on another page.
  await editor.getByTestId('design-videos-yours').click();
  await expect(editor.getByTestId('design-clip-tile')).toHaveCount(1);
  await expect(editor.getByTestId('design-clip-tile')).toContainText(
    'A plumber fixing a sink.webm',
  );
  await saved(page);
  await expect(play).toBeEnabled();

  // Music, on the left, has two lists as well: the person's own sound, and the free music.
  await paper.click({ position: { x: 6, y: 6 } });
  await expect(editor.getByTestId('design-motion-page')).toBeVisible();
  await editor.getByTestId('design-rail-music').click();
  await expect(editor.getByTestId('design-sound-add')).toBeVisible();
  const freeMusic = editor.getByTestId('design-music-free');
  await expect(freeMusic).toHaveText('Free music');
  await freeMusic.click();
  // It opens on a few, with the cursor in the search box, and says where they come from.
  const songs = editor.getByTestId('design-song');
  await expect(songs).toHaveCount(2);
  await expect(editor.getByTestId('design-music-search')).toBeFocused();
  await expect(songs.first()).toContainText('Morning Light');
  await expect(songs.first()).toContainText('Acoustic · Calm, Hopeful · 2.1 s');
  await expect(editor.getByTestId('design-free-songs')).toContainText(
    'Free music comes from Coverr.',
  );
  // Kind of music keeps it to one kind, from the songs found so far.
  const genre = editor.getByTestId('design-music-genre');
  await genre.selectOption({ label: 'Pop' });
  await expect(songs).toHaveCount(1);
  await expect(songs.first()).toContainText('Open Road');
  await genre.selectOption({ label: 'Any' });
  await expect(songs).toHaveCount(2);
  await expect(songs.first()).toContainText('Morning Light');
  // Use brings it in as the design's sound, and Your sound shows it, with where it came from.
  await songs.first().getByTestId('design-song-use').click();
  await expect(page.getByText(/^Morning Light\.mp3 plays under your design now/)).toBeVisible({
    timeout: 45_000,
  });
  await expect(editor.getByTestId('design-free-songs')).toHaveCount(0);
  const musicNow = editor.getByTestId('design-music-now');
  await expect(musicNow).toContainText('Morning Light.mp3');
  await expect(musicNow).toContainText('Music from Coverr');
  // How it plays is under Motion on the right, which says what it is too.
  const motion = editor.getByTestId('design-side-panel-motion');
  const soundName = editor.getByTestId('design-sound-name');
  await expect(soundName).toHaveText(/^Morning Light\.mp3 · 2(\.\d+)? s$/);
  await expect(motion.getByTestId('design-stock-credit-song')).toHaveText('Music from Coverr');
  await expect(editor.getByTestId('design-sound-gone')).toHaveCount(0);
  // Another can take its place from the same list.
  await expect(freeMusic).toBeVisible();
  await saved(page);

  // Both are kept: after a reload the clip and the song are there, played from where they're kept.
  await page.reload();
  await expect(editor).toBeVisible();
  await editor.getByTestId('design-side-motion').click();
  await expect(soundName).toHaveText(/^Morning Light\.mp3 · 2(\.\d+)? s$/);
  await expect(editor.getByTestId('design-stock-credit-song')).toHaveText('Music from Coverr');
  await expect(editor.getByTestId('design-sound-gone')).toHaveCount(0);
  await editor.getByTestId('design-rail-layers').click();
  const layers = editor.getByTestId('design-layer');
  await expect(layers).toHaveCount(1);
  await expect(layers.first()).toContainText('Video clip');
  await layers.first().click();
  await expect(clipName).toHaveText(/^A plumber fixing a sink\.webm · 2(\.\d+)? s$/);
  await expect(videoCredit).toHaveText('Video from Coverr');
  await expect(editor.getByTestId('design-clip-gone')).toHaveCount(0);
  await play.click();
  await expect(player).toHaveAttribute('data-state', 'playing', { timeout: 20_000 });
  await page.keyboard.press('Escape');
  await expect(player).toHaveCount(0);
});

test('an owner sees a flyer on a T-shirt and a mug, picks the shirt’s color, downloads the picture and saves it to Your pictures', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const { email } = await signUpAndConfirm(page, 'design-mockup');
  const workspaceId = await createBusiness(page, { name: 'Bayou Plumbing' });
  await turnOnDesign(page, email, workspaceId);

  await page.goto(`/app/w/${workspaceId}/a/design`);
  await page.getByTestId('design-new').click();
  await page.getByTestId('design-size-flyer').check({ force: true });
  await page.getByTestId('design-new-name').fill('Spring flyer');
  await page.getByTestId('design-start').click();
  const editor = page.getByTestId('design-editor');
  await expect(editor).toBeVisible();
  await editor.getByTestId('design-add-heading').click();
  await saved(page);

  // ⋯ → See it on a product: it opens on a T-shirt in its own color, with the flyer on it.
  await editor.getByTestId('design-editor-more').click();
  await page.getByTestId('design-mockup').click();
  const shown = page.getByTestId('design-mockup-shown');
  await expect(page.getByTestId('design-mockup-waiting')).toHaveCount(0, { timeout: 30_000 });
  await expect(shown).toBeVisible();
  await expect(shown).toHaveAccessibleName('Spring flyer on a T-shirt');
  await expect(page.getByTestId('design-mockup-shirt')).toBeChecked();
  await expect(shown).toHaveAttribute('data-color', '#ffffff');
  await expect(shown).toHaveAttribute('data-size', '85');
  // Every product is offered, each by its name.
  await expect(page.locator('input[name="design-mockup-product"]')).toHaveCount(7);
  for (const name of ['T-shirt', 'Mug', 'Yard sign', 'Truck door', 'Tote bag', 'Framed poster'])
    await expect(page.getByRole('radio', { name, exact: true })).toBeAttached();

  // The shirt in another color, and the design smaller on it.
  const color = page.getByTestId('design-mockup-color');
  await expect(color.locator('legend')).toHaveText('Shirt color');
  await page.getByTestId('design-mockup-color-hex').fill('#1f3a6e');
  await expect(shown).toHaveAttribute('data-color', '#1f3a6e');
  await page.getByTestId('design-mockup-size').fill('50');
  await expect(shown).toHaveAttribute('data-size', '50');
  // It's really drawn in it: a good part of the picture is the shirt's navy.
  const navy = await shown.evaluate((el) => {
    const canvas = el as HTMLCanvasElement;
    const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
    let n = 0;
    for (let i = 0; i < data.length; i += 4)
      if (
        Math.abs(data[i]! - 31) <= 40 &&
        Math.abs(data[i + 1]! - 58) <= 40 &&
        Math.abs(data[i + 2]! - 110) <= 40
      )
        n += 1;
    return n;
  });
  expect(navy).toBeGreaterThan(50_000);

  // A mug comes in its own color, and the shirt is as it was left when it's come back to.
  await page.getByTestId('design-mockup-mug').check({ force: true });
  await expect(shown).toHaveAccessibleName('Spring flyer on a mug');
  await expect(shown).toHaveAttribute('data-color', '#ffffff');
  await expect(color.locator('legend')).toHaveText('Mug color');
  await page.getByTestId('design-mockup-shirt').check({ force: true });
  await expect(shown).toHaveAttribute('data-color', '#1f3a6e');
  await expect(shown).toHaveAttribute('data-size', '50');

  // Download: a PNG, named for what it shows.
  await expect(page.getByTestId('design-mockup-size-out')).toHaveText(
    'Downloads as a PNG, 3,200 × 2,400 pixels.',
  );
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('design-mockup-go').click(),
  ]);
  expect(file.suggestedFilename()).toBe('Spring flyer on a T-shirt.png');
  await expect(page.getByText('Spring flyer on a T-shirt.png is in your downloads.')).toBeVisible();

  // Saved to Your pictures, where an email, a form or a booking page can use it.
  await page.getByTestId('design-mockup-keep').click();
  await expect(page.getByText('Spring flyer on a T-shirt is in Your pictures.')).toBeVisible({
    timeout: 30_000,
  });
  // It's something to show, not a change: the design is as it was.
  await page.keyboard.press('Escape');
  await expect(shown).toHaveCount(0);
  await editor.getByTestId('design-rail-layers').click();
  await expect(editor.getByTestId('design-layer')).toHaveCount(1);
});

test('an owner makes a star and a heading 3D, turns and tilts them, picks a side color, and an effect makes the words flat again', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const { email } = await signUpAndConfirm(page, 'design-3d');
  const workspaceId = await createBusiness(page, { name: 'Bayou Plumbing' });
  await turnOnDesign(page, email, workspaceId);

  await page.goto(`/app/w/${workspaceId}/a/design`);
  await page.getByTestId('design-new').click();
  await page.getByTestId('design-new-name').fill('Grand opening');
  await page.getByTestId('design-start').click();
  const editor = page.getByTestId('design-editor');
  await expect(editor).toBeVisible();
  const title = editor.getByTestId('design-props-title');
  const threeD = editor.getByTestId('design-3d');
  const depth = editor.getByTestId('design-3d-depth');
  const turn = editor.getByTestId('design-3d-turn');
  const tilt = editor.getByTestId('design-3d-tilt');
  const shadow = editor.getByTestId('design-3d-shadow');
  const straightOn = editor.getByTestId('design-3d-straight');
  const ownColor = editor.getByTestId('design-3d-own-color');
  // What's said beside a slider: its name, and how far it's set.
  const says = (slider: typeof depth) => slider.locator('xpath=..');

  // A star starts flat: 3D is one box to tick, with nothing to set until it is.
  await editor.getByTestId('design-rail-shapes').click();
  await editor.getByTestId('design-add-star').click();
  await threeD.scrollIntoViewIfNeeded();
  await expect(threeD).not.toBeChecked();
  await expect(depth).toHaveCount(0);

  // Ticked, it has a little depth, shows below and to the right, and sits over a soft shadow.
  await threeD.check();
  await expect(depth).toHaveValue('35');
  await expect(turn).toHaveValue('-20');
  await expect(tilt).toHaveValue('15');
  await expect(shadow).toHaveValue('40');
  await expect(says(turn)).toContainText('20° left');
  await expect(says(tilt)).toContainText('15° up');
  await expect(straightOn).toHaveCount(0);

  // Deeper, turned the other way and tipped down.
  await depth.fill('80');
  await turn.fill('40');
  await tilt.fill('-30');
  await expect(says(turn)).toContainText('40° right');
  await expect(says(tilt)).toContainText('30° down');

  // Seen straight on there's no side to see, and it says so until it's turned again.
  await turn.fill('0');
  await tilt.fill('0');
  await expect(says(turn)).toContainText('Straight on');
  await expect(says(tilt)).toContainText('Level');
  await expect(straightOn).toBeVisible();
  await turn.fill('-25');
  await expect(straightOn).toHaveCount(0);

  // Its sides are a shade of its own color until one is picked. A picked one can be handed back.
  const side = editor.getByTestId('design-3d-color-hex');
  await expect(ownColor).toHaveCount(0);
  const ownShade = await side.inputValue();
  await side.fill('#1f3a6e');
  await side.blur();
  await expect(ownColor).toBeVisible();
  await ownColor.click();
  await expect(ownColor).toHaveCount(0);
  await expect(side).toHaveValue(ownShade);
  await side.fill('#1f3a6e');
  await side.blur();
  await expect(ownColor).toBeVisible();

  // No shadow under it.
  await shadow.fill('0');
  await expect(says(shadow)).toContainText('None');

  // A line has no face to turn, so it isn't offered 3D.
  await editor.getByTestId('design-add-line').click();
  await expect(title).toBeVisible();
  await expect(threeD).toHaveCount(0);

  // A heading with an effect: making it 3D takes the effect off, since words in 3D show without one.
  await editor.getByTestId('design-rail-words').click();
  await editor.getByTestId('design-add-heading').click();
  await expect(title).toHaveText('Words');
  const effects = editor.getByTestId('design-effect');
  await effects.getByTestId('design-effect-outline').click();
  await expect(editor.getByTestId('design-effect-amount')).toBeVisible();
  await threeD.scrollIntoViewIfNeeded();
  await threeD.check();
  await expect(depth).toHaveValue('35');
  await expect(effects.getByTestId('design-effect-none')).toHaveAttribute('aria-pressed', 'true');
  await expect(editor.getByTestId('design-effect-amount')).toHaveCount(0);
  await expect(editor.getByText('Words in 3D show without an effect.')).toBeVisible();

  // An effect picked makes them flat again, and Undo gives the 3D back.
  await effects.getByTestId('design-effect-shadow').click();
  await expect(threeD).not.toBeChecked();
  await expect(effects.getByTestId('design-effect-shadow')).toHaveAttribute('aria-pressed', 'true');
  await editor.getByTestId('design-undo').click();
  await expect(threeD).toBeChecked();
  await expect(effects.getByTestId('design-effect-none')).toHaveAttribute('aria-pressed', 'true');
  await tilt.fill('30');
  await saved(page);

  // It's all kept: after a reload the star and the heading are as they were left.
  await page.reload();
  await expect(editor).toBeVisible();
  await editor.getByTestId('design-rail-layers').click();
  const layers = editor.getByTestId('design-layer');
  await expect(layers).toHaveCount(3);
  await layers.filter({ hasText: 'Star' }).click();
  await expect(threeD).toBeChecked();
  await expect(depth).toHaveValue('80');
  await expect(turn).toHaveValue('-25');
  await expect(tilt).toHaveValue('0');
  await expect(shadow).toHaveValue('0');
  await expect(side).toHaveValue('#1f3a6e');
  await expect(ownColor).toBeVisible();
  await layers.filter({ hasText: 'Your heading' }).click();
  await expect(title).toHaveText('Words');
  await expect(threeD).toBeChecked();
  await expect(tilt).toHaveValue('30');
  await expect(effects.getByTestId('design-effect-none')).toHaveAttribute('aria-pressed', 'true');

  // Unticked, it's flat again, with nothing left to set.
  await threeD.uncheck();
  await expect(depth).toHaveCount(0);
});
