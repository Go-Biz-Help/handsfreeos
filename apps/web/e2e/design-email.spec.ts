import { expect, test, type Page } from '@playwright/test';
import { api, ownerWithSite, WORKER } from './booking-helpers';

/**
 * Make it an email (docs/designstudio.md, "A design as an email"): a newsletter designed in Design Studio becomes a
 * campaign email whose words are words and whose button is a real link. The owner opens the design, presses Make it
 * an email, sees the email campaign being written and the button's address guessed from the website, and makes it.
 * The campaign's email is then in blocks: the heading in its own size on a band of colour, two columns (one a
 * picture of a card on the page), the button and a line, and the preview has the heading as words and the button as
 * a link. In the campaign, Use a design lists the design.
 *
 * With SHOTS set to a folder, it also saves screenshots there for the pull request.
 */
const SHOTS = process.env.SHOTS;
test.use(SHOTS ? { deviceScaleFactor: 2, viewport: { width: 1400, height: 900 } } : {});
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
};

const base = { rotation: 0, opacity: 1, locked: false };
const text = (id: string, x: number, y: number, width: number, words: string, over = {}) => ({
  ...base,
  id,
  kind: 'text',
  x,
  y,
  width,
  text: words,
  font: 'Poppins',
  size: 18,
  weight: 400,
  italic: false,
  underline: false,
  align: 'left',
  color: '#191d25',
  lineHeight: 1.3,
  spacing: 0,
  ...over,
});
const rect = (
  id: string,
  x: number,
  y: number,
  width: number,
  height: number,
  fill: string,
  radius = 0,
) => ({
  ...base,
  id,
  kind: 'shape',
  shape: 'rect',
  x,
  y,
  width,
  height,
  fill,
  stroke: null,
  strokeWidth: 0,
  radius,
});

/** A spring newsletter on a letter page: a band with the name, words, a card beside a special, a button, a line. */
const NEWSLETTER = {
  v: 1,
  pages: [
    {
      id: 'pagepage01',
      background: '#ffffff',
      layers: [
        rect('layerlay01', 0, 0, 816, 230, '#0e7490'),
        text('layerlay02', 48, 62, 720, 'Bayou Plumbing News', {
          font: 'Playfair Display',
          size: 54,
          weight: 700,
          align: 'center',
          color: '#ffffff',
        }),
        text('layerlay03', 48, 148, 720, 'Spring 2027', {
          size: 22,
          align: 'center',
          color: '#cffafe',
        }),
        text(
          'layerlay04',
          64,
          280,
          688,
          'Spring is here, and so are leaky hose bibs. Here’s how to get your pipes ready before the first warm week.',
        ),
        text('layerlay05', 64, 400, 320, 'Spring tune-ups', { size: 28, weight: 700 }),
        text(
          'layerlay06',
          64,
          444,
          320,
          '$89 this month. We check every pipe, valve and water heater.',
          {
            size: 16,
          },
        ),
        rect('layerlay07', 432, 400, 320, 160, '#fef3c7', 16),
        text('layerlay08', 456, 432, 272, 'Book before April 30 and get a free drain check.', {
          size: 20,
          weight: 600,
          color: '#92400e',
        }),
        rect('layerlay09', 288, 620, 240, 56, '#e2572b', 28),
        text('layerlay10', 288, 636, 240, 'Book now', {
          size: 20,
          weight: 700,
          align: 'center',
          color: '#ffffff',
        }),
        {
          ...base,
          id: 'layerlay11',
          kind: 'shape',
          shape: 'line',
          x: 64,
          y: 730,
          width: 688,
          height: 1,
          fill: null,
          stroke: '#e5e7eb',
          strokeWidth: 2,
          radius: 0,
        },
        text('layerlay12', 64, 756, 688, 'Bayou Plumbing Co. · (504) 555-0134', {
          size: 14,
          align: 'center',
          color: '#6b7280',
        }),
      ],
    },
  ],
};

test('a newsletter design becomes a campaign email with real words and a real button', async ({
  page,
}) => {
  test.setTimeout(300_000);
  const owner = await ownerWithSite(page, 'design-email', 'Bayou Plumbing');
  const ws = owner.workspaceId;
  await api(owner.token, 'commands', 'workspace.update', {
    workspaceId: ws,
    settings: { website: 'https://bayouplumbing.com' },
  });

  // Design Studio, handed to the business by staff and added.
  const made = await page.request.post(`${WORKER}/test/staff/make-admin`, {
    data: { email: owner.email },
  });
  expect(((await made.json()) as { made: number }).made).toBe(1);
  await page.goto(`/admin/businesses/${ws}`);
  await page.getByTestId('admin-addon-testing').getByTestId('admin-addon-testing-design').click();
  await page.goto(`/app/w/${ws}/add-ons`);
  await page.getByTestId('addon-install-design').click();
  await expect(page.getByTestId('addon-design').getByTestId('addon-state')).toHaveText('On', {
    timeout: 90_000,
  });

  // The newsletter, and an email campaign waiting for its email.
  const design = await api<{ designId: string; revision?: number }>(
    owner.token,
    'commands',
    'design.design.create',
    { workspaceId: ws, sizeKey: 'newsletter', name: 'Spring newsletter' },
  );
  const { revision } = await api<{ revision: number }>(
    owner.token,
    'queries',
    'design.design.get',
    {
      workspaceId: ws,
      designId: design.designId,
    },
  );
  await api(owner.token, 'commands', 'design.design.save', {
    workspaceId: ws,
    designId: design.designId,
    revision,
    doc: NEWSLETTER,
  });
  const { tagId } = await api<{ tagId: string }>(owner.token, 'commands', 'tag.create', {
    workspaceId: ws,
    name: 'Newsletter',
  });
  await api(owner.token, 'commands', 'person.create', {
    workspaceId: ws,
    firstName: 'Eve',
    email: `eve-${Date.now().toString(36)}@example.com`,
    tagIds: [tagId],
  });
  const campaign = await api<{ campaignId: string }>(owner.token, 'commands', 'campaign.create', {
    workspaceId: ws,
    name: 'Spring newsletter',
    goal: 'Spring tune-ups',
    audience: { tagIds: [tagId], stageIds: [] },
    channel: 'email',
    words: { subject: 'Spring at Bayou Plumbing', body: 'Hi {first_name},\n\nSpring is here.' },
  });

  // Make it an email, from the editor.
  await page.goto(`/app/w/${ws}/a/design/${design.designId}`);
  const editor = page.getByTestId('design-editor');
  await expect(editor).toBeVisible();
  await shot(page, '1-design');
  await editor.getByTestId('design-make-email').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByTestId('design-email-campaigns')).toContainText('Spring newsletter', {
    timeout: 60_000,
  });
  await expect(dialog.getByTestId('design-email-link')).toHaveValue('https://bayouplumbing.com');
  await expect(dialog.getByTestId('design-email-pictures')).toContainText(
    'One part becomes a picture',
  );
  await dialog.getByTestId('design-email-link').fill('https://bayouplumbing.com/book');
  await shot(page, '2-make-it-an-email');
  await dialog.getByTestId('design-email-go').click();
  await expect(dialog.getByTestId('design-email-done')).toBeVisible({ timeout: 90_000 });
  await dialog.getByTestId('design-email-open').click();

  // The campaign's email, in blocks.
  await expect(page).toHaveURL(new RegExp(`/campaigns/${campaign.campaignId}`));
  const blocks = page.getByTestId('email-block');
  await expect(blocks.first()).toBeVisible();
  const kinds = await blocks.evaluateAll((els) => els.map((e) => e.getAttribute('data-kind')));
  expect(kinds.filter((k) => k !== 'space')).toEqual([
    'words',
    'words',
    'words',
    'columns',
    'button',
    'line',
    'words',
  ]);
  await expect(page.getByTestId('campaign-email-subject')).toHaveValue('Spring at Bayou Plumbing');
  await expect(blocks.first().getByTestId('email-block-text-size')).toHaveValue('40');
  await expect(page.getByTestId('email-column')).toHaveCount(2);
  await shot(page, '3-campaign-blocks');

  // The preview: the heading is words, and the button is a link.
  await page.getByTestId('campaign-email-preview-tab').click();
  const shown = page.frameLocator('[data-testid="campaign-email-preview"]');
  await expect(shown.getByText('Bayou Plumbing News')).toBeVisible();
  await expect(shown.getByRole('link', { name: 'Book now' })).toHaveAttribute(
    'href',
    'https://bayouplumbing.com/book',
  );
  await expect(
    shown.locator('img[alt="Book before April 30 and get a free drain check."]'),
  ).toHaveCount(1);
  if (SHOTS) {
    // The whole email, not only the top of it.
    const tall = await shown.locator('body').evaluate((b) => b.scrollHeight);
    await page.getByTestId('campaign-email-preview').evaluate((el, h) => {
      (el as HTMLIFrameElement).style.height = `${h + 8}px`;
    }, tall);
    await page.waitForTimeout(1000);
    await page
      .getByTestId('campaign-email-preview')
      .screenshot({ path: `${SHOTS}/4-campaign-preview.png` });
  }

  // Use a design, in the campaign's email, lists the design.
  await page.getByTestId('campaign-email-write').click();
  await page.getByTestId('campaign-email-use-design').click();
  await expect(page.getByTestId('campaign-email-designs')).toContainText('Spring newsletter');
  await shot(page, '5-use-a-design');
});
