import { expect, test, type Page } from '@playwright/test';
import { createTeammate, runDue } from './ai-team';
import { emailFromCustomer, mailDetail, pdfAttachment, pdfFile } from './email';
import { api, leadIntakeOff, signInOwner } from './booking-helpers';
import { createBusiness, signUpAndConfirm, uniqueEmail, waitForMail } from './helpers';

const BUSINESS = 'Lone Star HVAC & Roofing';

async function addCustomer(
  page: Page,
  workspaceId: string,
  person: { first: string; last: string; email: string },
): Promise<string> {
  await page.goto(`/app/w/${workspaceId}/customers`);
  await page.getByTestId('customers-add').click();
  await page.getByLabel('First name').fill(person.first);
  await page.getByLabel('Last name').fill(person.last);
  await page.getByLabel('Email', { exact: true }).fill(person.email);
  await page.getByTestId('person-save').click();
  await expect(page).toHaveURL(/\/customers\/people\//);
  return page.url();
}

/** The workspace's address on the shared subdomain, as Settings → Email shows it. */
async function sharedAddress(page: Page, workspaceId: string): Promise<string> {
  await page.goto(`/app/w/${workspaceId}/settings/email`);
  const addresses = page.getByTestId('email-addresses');
  await expect(addresses).toContainText('@mail.handsfreeos.com');
  return (await addresses.locator('.font-mono').first().textContent())!.trim();
}

/** Composes and sends an email in the record page's sheet. */
async function emailFromSheet(page: Page, subject: string, body: string, file?: string) {
  await page.getByTestId('action-email').click();
  const sheet = page.getByTestId('message-sheet');
  await expect(sheet).toHaveAttribute('data-channel', 'email');
  await sheet.getByTestId('composer-subject').fill(subject);
  if (file) {
    await sheet.getByTestId('composer-file').setInputFiles(pdfFile(file));
    await expect(sheet.getByTestId('email-attachments')).toContainText(file);
  }
  await sheet.getByRole('textbox', { name: 'Message', exact: true }).fill(body);
  await sheet.getByTestId('composer-send').click();
  return sheet;
}

/**
 * Email end to end with the local transport (Mailpit) and Postmark-shaped webhooks: send from the
 * workspace address, the customer's reply comes back by its Reply-To token with a file, and the thread
 * answers from the inbox.
 */
test('email: send from the workspace address, the reply lands in the thread, answer from the inbox', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await signUpAndConfirm(page, 'email-owner');
  const workspaceId = await createBusiness(page, { name: BUSINESS });

  // Every workspace starts with an address on the shared subdomain. Gmail is coming soon.
  const shared = await sharedAddress(page, workspaceId);
  await expect(page.getByTestId('email-addresses')).toContainText('Customers hear from this one');
  await expect(page.getByTestId('connect-gmail')).toBeDisabled();
  await expect(page.getByText('Coming soon', { exact: true })).toBeVisible();
  await expect(page.getByTestId('blocked-addresses')).toContainText('Nothing blocked.');
  // Mail from people not in Contacts goes to Other mail in the inbox now (M19), so the old list isn't here.
  await expect(page.getByTestId('unmatched-mail')).toHaveCount(0);

  const mike = uniqueEmail('mike');
  const customerUrl = await addCustomer(page, workspaceId, {
    first: 'Mike',
    last: 'Johnson',
    email: mike,
  });

  // An email from the customer's page, with a file.
  const started = Date.now();
  const sheet = await emailFromSheet(
    page,
    'Your roof estimate',
    'Hi Mike, the estimate is attached.',
    'estimate-0912.pdf',
  );
  // The sheet's visible heading (its dialog title is also there, for screen readers only).
  await expect(page.getByRole('heading', { name: 'Email Mike Johnson' }).last()).toBeVisible();
  const sent = sheet.locator('[data-kind="email"][data-direction="outbound"]').last();
  await expect(sent).toContainText('Your roof estimate');
  await expect(sent).toHaveAttribute('data-status', 'delivered', { timeout: 20_000 });

  // It left from the workspace address under the business name; replies come back by token.
  const mail = await waitForMail(mike, 'Your roof estimate', { after: started });
  const detail = await mailDetail(mail.id);
  expect(detail.from).toEqual({ Name: BUSINESS, Address: shared });
  expect(detail.attachments).toContain('estimate-0912.pdf');
  const replyTo = detail.replyTo[0]!.Address;
  expect(replyTo).toMatch(/\+[a-z2-7]{10}@mail\.handsfreeos\.com$/i);

  // Mike answers with a signed copy; it lands in the same thread.
  await emailFromCustomer({
    from: mike,
    fromName: 'Mike Johnson',
    to: replyTo,
    subject: 'Re: Your roof estimate',
    text: 'Sounds good. The signed copy is attached.',
    attachments: [pdfAttachment('estimate-signed.pdf')],
  });
  const reply = sheet.locator('[data-kind="email"][data-direction="inbound"]').last();
  await expect(reply).toContainText('Sounds good', { timeout: 15_000 });
  await expect(reply).toContainText('estimate-signed.pdf');

  // The whole conversation in the inbox: an email thread, answered from the desktop composer.
  await sheet.getByRole('link', { name: 'Open the whole conversation in the inbox' }).click();
  const conversation = page.getByTestId('conversation');
  await expect(page.getByTestId('thread-name')).toHaveText('Mike Johnson');
  await expect(conversation).toContainText(`${mike} · Email`);
  const composer = conversation.getByTestId('composer');
  await expect(composer).toHaveAttribute('data-mode', 'email');
  await expect(composer.getByTestId('composer-from')).toHaveText(`From ${shared}`);
  await expect(composer.getByTestId('composer-to')).toHaveText(mike);
  await expect(composer.getByTestId('composer-subject')).toHaveValue('Re: Your roof estimate');

  // Texting needs a number Mike doesn't have.
  await composer.getByTestId('composer-mode-text').click();
  await expect(page.getByText('There’s no mobile number for Mike yet')).toBeVisible();
  await expect(composer).toHaveAttribute('data-mode', 'email');

  const again = Date.now();
  await composer
    .getByRole('textbox', { name: 'Message', exact: true })
    .fill('Great, see you Thursday.');
  await composer.getByTestId('composer-send').click();
  const answer = conversation
    .getByTestId('message-log')
    .locator('[data-kind="email"][data-direction="outbound"]')
    .last();
  // A sent email shows as it was delivered, in its own frame.
  await expect(answer.frameLocator('iframe').locator('body')).toContainText(
    'Great, see you Thursday.',
  );
  await expect(answer).toHaveAttribute('data-status', 'delivered', { timeout: 20_000 });
  await expect(answer).toContainText('Delivered');
  await waitForMail(mike, 'Re: Your roof estimate', { after: again });

  // Reply on Mike's email answers that one, under its subject (the owner, 2 Dec 2026).
  const theirs = conversation
    .getByTestId('message-log')
    .locator('[data-kind="email"][data-direction="inbound"]')
    .last();
  await theirs.getByRole('button', { name: 'Reply', exact: true }).click();
  await expect(composer.getByTestId('composer-replying')).toContainText(
    'Replying to “Re: Your roof estimate”',
  );
  await expect(composer.getByTestId('composer-subject')).toHaveValue('Re: Your roof estimate');
  // Nobody else was on it, so there's no Reply all.
  await expect(theirs.getByRole('button', { name: 'Reply all' })).toHaveCount(0);

  // Send later: it waits in the thread with when it goes, and Cancel send puts the words back in the box.
  const box = composer.getByRole('textbox', { name: 'Message', exact: true });
  await box.fill('One more thing: we start at 9.');
  await composer.getByTestId('composer-send-later').click();
  await page.getByTestId('send-later-morning').click();
  await expect(
    page.getByText(/Your email to Mike will go (today|tomorrow) at 8:00 AM\./),
  ).toBeVisible();
  const waiting = conversation
    .getByTestId('message-log')
    .locator('[data-kind="email"][data-status="scheduled"]');
  await expect(waiting).toHaveCount(1);
  await expect(waiting).toContainText(/Sends (today|tomorrow) at 8:00 AM/);
  await expect(box).toHaveValue('');
  await waiting.getByRole('button', { name: 'Cancel send' }).click();
  await expect(waiting).toHaveCount(0);
  await expect(page.getByText('Cancelled. Your words are back in the message box.')).toBeVisible();
  await expect(box).toHaveValue('One more thing: we start at 9.');
  await box.fill('');

  // The More menu copies the address, not a number.
  await conversation.getByRole('button', { name: 'More', exact: true }).click();
  await expect(page.getByRole('menuitem', { name: 'Copy email address' })).toBeVisible();
  await page.keyboard.press('Escape');

  // The customer's timeline and the audit log.
  await page.goto(customerUrl);
  await expect(page.getByTestId('timeline-email-outbound').first()).toContainText('sent an email');
  await expect(page.getByTestId('timeline-email-inbound').first()).toContainText('emailed');
  await page.goto(`/app/w/${workspaceId}/audit`);
  await page.getByLabel('Filter by activity').selectOption('inbox');
  await expect(page.getByText(/sent an email to/).first()).toBeVisible();
  await expect(page.getByText(/received an email/).first()).toBeVisible();
});

test('email: a bounce blocks the address, and mail from a stranger waits in Other mail', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const { email: ownerEmail } = await signUpAndConfirm(page, 'email-bounce');
  const workspaceId = await createBusiness(page, { name: BUSINESS });
  // Mail from a stranger waits in Other mail only while lead intake leaves it there (M14, M19).
  const { token: ownerToken } = await signInOwner(ownerEmail);
  await leadIntakeOff(ownerToken, workspaceId, ['email']);

  // The local transport bounces any address at bounce.example.com, the way a mail server would.
  const bad = `linda-${Date.now()}@bounce.example.com`;
  await addCustomer(page, workspaceId, { first: 'Linda', last: 'Park', email: bad });
  const sheet = await emailFromSheet(page, 'Your warranty', 'Hi Linda, your warranty papers.');
  const sent = sheet.locator('[data-kind="email"][data-direction="outbound"]').last();
  await expect(sent).toHaveAttribute('data-status', 'bounced', { timeout: 20_000 });
  await expect(sheet.getByTestId('composer-note')).toContainText(
    'bounced, so we stopped sending to it',
    { timeout: 10_000 },
  );
  await expect(sheet.getByTestId('composer-send')).toBeDisabled();
  await page.keyboard.press('Escape');

  // Settings lists the blocked address and can unblock it.
  const shared = await sharedAddress(page, workspaceId);
  const blocked = page.getByTestId('blocked-addresses');
  await expect(blocked).toContainText(bad);
  await expect(blocked).toContainText('Bounced, the address doesn’t exist');
  await blocked.getByRole('button', { name: 'Unblock' }).click();
  await expect(blocked).toContainText('Nothing blocked.');

  // Someone who isn't a customer writes to the workspace address: it waits in Other mail (M19).
  const karen = uniqueEmail('karen');
  await emailFromCustomer({
    from: karen,
    fromName: 'Karen Liu',
    to: shared,
    subject: 'Do you service heat pumps?',
    text: 'We have a Trane unit that is ten years old.',
  });
  await page.goto(`/app/w/${workspaceId}/inbox?box=other`);
  const list = page.getByTestId('conversation-list');
  // The worker files it a moment later (reload in case it landed before the page was listening).
  await expect(async () => {
    await page.reload();
    await expect(list).toContainText(karen, { timeout: 2000 });
  }).toPass({ timeout: 20_000 });
  await expect(list).toContainText('Do you service heat pumps?');
  // The menu beside the search says it's Other mail, and the line above the list how a thread gets out.
  await expect(page.getByTestId('inbox-show')).toContainText('Other mail');
  await expect(page.getByTestId('inbox-show-note')).toContainText('Move to Inbox');
  // Not in the team's Inbox.
  await page.getByTestId('inbox-show-back').click();
  await expect(page).toHaveURL(/\/inbox$/);
  await expect(page.getByTestId('inbox-show')).toContainText('Open');
  await expect(list).not.toContainText(karen);

  // Adding her as a customer puts the email in the Inbox, under her. Other mail is back in the same menu.
  await page.getByTestId('inbox-show').click();
  await page.getByTestId('inbox-show-other').click();
  await expect(page).toHaveURL(/box=other/);
  await list.getByText(karen).click();
  await page.getByTestId('banner-add-person').click();
  // In the dialog: the inbox beside it labels its email rows too, and her name comes from her From line.
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Email', { exact: true })).toHaveValue(karen);
  await expect(dialog.getByLabel('First name')).toHaveValue('Karen');
  await expect(dialog.getByLabel('Last name')).toHaveValue('Liu');
  await dialog.getByTestId('person-save').click();
  await expect(page.getByTestId('thread-name')).toHaveText('Karen Liu');
  await page.goto(`/app/w/${workspaceId}/inbox?box=all`);
  await expect(page.getByTestId('conversation-list')).toContainText('Karen Liu');
});

test('email: an own domain shows its DNS records, verifies, and becomes the sending address', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const { email } = await signUpAndConfirm(page, 'email-domain');
  const workspaceId = await createBusiness(page, { name: BUSINESS });
  const shared = await sharedAddress(page, workspaceId);
  const domain = `lonestarhvac-${Date.now().toString(36)}.com`;

  // With no website name yet, Settings → Email offers the guided setup (its questions have a test of their own,
  // below). Here the name is added for it, and the card shows what it needs.
  await expect(page.getByTestId('email-guided-open')).toBeVisible();
  const { token } = await signInOwner(email);
  await api(token, 'commands', 'email_domain.add', { workspaceId, domain });
  await page.reload();
  await expect(page.getByTestId('domain-name')).toHaveText(domain);
  await expect(page.getByText('Waiting for its records').first()).toBeVisible();
  // The worker asks the mail service for the records; they show a moment later, unfolded while any is missing.
  await expect(async () => {
    await page.reload();
    await expect(page.getByTestId('dns-TXT')).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 20_000 });
  await expect(page.getByTestId('domain-records')).toContainText('of 3 found');
  await expect(page.getByTestId('dns-TXT')).toContainText('pm._domainkey');
  await expect(page.getByTestId('dns-CNAME')).toContainText('pm-bounces');
  // And the one that says this business set the domain up (M19).
  await expect(page.getByTestId('dns-TXT-ownership')).toContainText('_hfos-verify');

  // The (local) mail service finds both records.
  await page.getByTestId('domain-check').click();
  // Once its records are found, Your addresses offers Add an address on it.
  const addresses = page.getByTestId('email-addresses');
  const office = page.getByTestId('email-address-office');
  await expect(async () => {
    await expect(page.getByTestId('address-add')).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 20_000 });
  await page.getByTestId('address-add').click();
  await page.getByLabel('Address name').fill('office');
  // The first team address on the business's own name is the one customers hear from.
  await expect(page.getByTestId('address-add-default')).toBeChecked();
  await page.getByRole('button', { name: 'Add address' }).click();
  await expect(page.getByText(`Customers now hear from office@${domain}`)).toBeVisible();
  await expect(office).toContainText('Customers hear from this one');
  await expect(page.getByTestId(`email-address-${shared.split('@')[0]}`)).toContainText('Backup');

  // What Burroughs Digital got stuck on (2026-11-22): the address customers hear from should be one person's own.
  // Change asks which address takes over, and both happen in one go.
  await page.getByTestId('address-add').click();
  await page.getByLabel('Address name').fill('billing');
  await expect(page.getByTestId('address-add-default')).not.toBeChecked();
  await page.getByRole('button', { name: 'Add address' }).click();
  await expect(page.getByText(`billing@${domain} added`)).toBeVisible();
  await page.getByTestId('address-change-office').click();
  await page.getByTestId('reader-me').click();
  await expect(page.getByTestId('address-takeover')).toContainText(
    'Customers hear from office@ today.',
  );
  await page.getByTestId('takeover-billing').click();
  await expect(page.getByTestId('address-summary')).toContainText(
    'office@ becomes yours alone and booking emails go out from billing@',
  );
  await page.getByTestId('address-save').click();
  await expect(office).toContainText('Only you read it');
  await expect(page.getByTestId('email-address-billing')).toContainText(
    'Customers hear from this one',
  );
  // Its own person hands it back to the team, and customers hear from it again.
  await page.getByTestId('address-change-office').click();
  await page.getByTestId('reader-team').click();
  await page.getByTestId('address-make-default').check();
  await page.getByTestId('address-save').click();
  await expect(office).toContainText('The team reads it');
  await expect(office).toContainText('Customers hear from this one');
  // One address is removed on its own; the one customers hear from, and the free backup, can't be.
  await page.getByTestId('address-change-office').click();
  await expect(page.getByTestId('address-remove')).toHaveCount(0);
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.getByTestId('address-change-billing').click();
  await page.getByTestId('address-remove').click();
  await expect(page.getByTestId('address-remove-what')).toContainText('goes to the team’s Inbox');
  await page.getByTestId('address-remove-confirm').click();
  await expect(page.getByText(`billing@${domain} is removed`)).toBeVisible();
  await expect(addresses.getByTestId('email-address-billing')).toHaveCount(0);

  // The next email goes out from the new address; replies still come back through the shared subdomain.
  const sarah = uniqueEmail('sarah');
  await addCustomer(page, workspaceId, { first: 'Sarah', last: 'Alvarez', email: sarah });
  const started = Date.now();
  const sheet = await emailFromSheet(
    page,
    'Maintenance plan renewal',
    'Hi Sarah, your plan renews soon.',
  );
  await expect(
    sheet.locator('[data-kind="email"][data-direction="outbound"]').last(),
  ).toHaveAttribute('data-status', 'delivered', { timeout: 20_000 });
  const detail = await mailDetail(
    (await waitForMail(sarah, 'Maintenance plan renewal', { after: started })).id,
  );
  expect(detail.from.Address).toBe(`office@${domain}`);
  expect(detail.replyTo[0]!.Address).toMatch(/@mail\.handsfreeos\.com$/);
});

/**
 * "Let Ava read this mail" (owner, 2026-11-22): the AI teammate leaves a person's own mail alone until they turn the
 * switch on under their address. Then new mail gets a draft answer only they see; they use it, change what they like
 * and send it as themselves. Nothing is ever sent for them.
 */
test('email: Ava drafts an answer to my own mail once I let her, and I send it', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const { email } = await signUpAndConfirm(page, 'email-ava');
  const workspaceId = await createBusiness(page, { name: BUSINESS });
  const { token } = await signInOwner(email);
  await createTeammate(token, workspaceId);
  const domain = `lonestarhvac-${Date.now().toString(36)}.com`;
  await api(token, 'commands', 'email_domain.add', { workspaceId, domain });
  await page.goto(`/app/w/${workspaceId}/settings/email`);
  await expect(async () => {
    await page.reload();
    await expect(page.getByTestId('dns-TXT')).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 20_000 });
  // The (local) mail service finds its records. Asked again if the first click came before the page was ready.
  await expect(async () => {
    const check = page.getByTestId('domain-check');
    if (await check.isVisible()) await check.click();
    await expect(page.getByTestId('address-add')).toBeVisible({ timeout: 3000 });
  }).toPass({ timeout: 30_000 });
  // Mail to the domain comes here (the local mail service says its MX record points here).
  await page.getByRole('button', { name: 'Receive mail here' }).click();
  await expect(async () => {
    await page.reload();
    const check = page.getByRole('button', { name: 'Check now' });
    if (await check.isVisible()) await check.click();
    await expect(page.getByTestId('domain-receiving')).toContainText('Lands in HandsFreeOS', {
      timeout: 3000,
    });
  }).toPass({ timeout: 60_000 });

  // My own address: the switch is there from the start, and off until I say so.
  await page.getByTestId('address-add').click();
  await page.getByLabel('Address name').fill('dale');
  await page.getByTestId('reader-me').click();
  await expect(page.getByTestId('address-add-ai-reads')).toHaveAttribute('aria-checked', 'false');
  await page.getByRole('button', { name: 'Add address' }).click();
  await expect(page.getByTestId('email-address-dale')).toContainText('Only you read it');
  const letAva = page.getByTestId('address-ai-reads-dale');
  await expect(letAva).toHaveAttribute('aria-checked', 'false');
  await letAva.click();
  await expect(
    page.getByText(`Ava now reads mail sent to dale@${domain} and drafts answers for you`),
  ).toBeVisible();
  await expect(letAva).toHaveAttribute('aria-checked', 'true');

  // Someone writes to it. Ava's draft shows in the thread, which is still only mine.
  const kim = uniqueEmail('kim');
  await emailFromCustomer({
    from: kim,
    fromName: 'Kim Lee',
    to: `dale@${domain}`,
    subject: 'A quote for the patio',
    text: 'Could you send me a quote for the patio?',
  });
  await page.goto(`/app/w/${workspaceId}/inbox`);
  const list = page.getByTestId('conversation-list');
  await expect(list).toContainText(kim, { timeout: 20_000 });
  await list.getByText(kim).first().click();
  const conversation = page.getByTestId('conversation');
  const draft = conversation.getByTestId('own-mail-draft');
  // Ava waits a little before she writes; the test runs her now, and the open thread shows the draft by itself.
  await expect(async () => {
    await runDue(workspaceId, true);
    await expect(draft).toBeVisible({ timeout: 4000 });
  }).toPass({ timeout: 60_000 });
  await expect(draft).toContainText('Ava’s draft');
  await expect(draft).toContainText('Only you see this');
  await expect(draft.getByTestId('own-mail-draft-body')).toContainText('Hi Kim,');
  await expect(
    conversation.getByTestId('message-log').locator('[data-direction="outbound"]'),
  ).toHaveCount(0);

  // Use this draft puts her words in my message box; I finish them and send as myself.
  await draft.getByTestId('own-mail-draft-use').click();
  await expect(conversation.getByTestId('own-mail-draft-used')).toBeVisible();
  const composer = conversation.getByTestId('composer');
  await expect(composer.getByTestId('composer-from')).toHaveText(`From dale@${domain}`);
  const box = composer.getByRole('textbox', { name: 'Message', exact: true });
  await expect(box).toHaveValue(/Hi Kim,/);
  await box.fill('Hi Kim,\n\nHappy to. The quote is on its way today.\n\nDale');
  const started = Date.now();
  await composer.getByTestId('composer-send').click();
  const answer = conversation
    .getByTestId('message-log')
    .locator('[data-kind="email"][data-direction="outbound"]')
    .last();
  await expect(answer.frameLocator('iframe').locator('body')).toContainText(
    'The quote is on its way today.',
  );
  await expect(answer).toHaveAttribute('data-status', 'delivered', { timeout: 20_000 });
  const sent = await mailDetail(
    (await waitForMail(kim, 'Re: A quote for the patio', { after: started })).id,
  );
  expect(sent.from.Address).toBe(`dale@${domain}`);
  // The draft went with my answer.
  await expect(draft).toHaveCount(0);
  await expect(conversation.getByTestId('own-mail-draft-used')).toHaveCount(0);
});
