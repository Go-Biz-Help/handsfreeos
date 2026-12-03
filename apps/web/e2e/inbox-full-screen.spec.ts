import { expect, test } from '@playwright/test';
import { createBusiness, signUpAndConfirm, uniqueEmail } from './helpers';

/**
 * A conversation bigger than the inbox's pane (a customer, 1 Dec 2026): Full screen moves the side menu and the list
 * out of the way in this tab, and More → Open in a new window opens the conversation alone in a window of its own,
 * taking what was typed with it.
 */
test('a conversation goes full screen, or opens in a new window with what was typed', async ({
  page,
  context,
}) => {
  await signUpAndConfirm(page, 'inbox-full-screen');
  const workspaceId = await createBusiness(page, { name: 'Bayou Plumbing Co.' });
  const dana = uniqueEmail('dana');
  await page.goto(`/app/w/${workspaceId}/customers`);
  await page.getByTestId('customers-add').click();
  await page.getByLabel('First name').fill('Dana');
  await page.getByLabel('Last name').fill('Smith');
  await page.getByLabel('Email', { exact: true }).fill(dana);
  await page.getByTestId('person-save').click();
  await expect(page).toHaveURL(/\/customers\/people\//);

  // Her email conversation, beside the side menu and the list as always.
  await page.goto(`/app/w/${workspaceId}/inbox`);
  await page.getByTestId('inbox-new').click();
  const dialog = page.getByRole('dialog', { name: 'New message' });
  await dialog.getByTestId('record-picker').fill('Dana');
  await dialog.getByRole('option', { name: /Dana Smith/ }).click();
  await dialog.getByTestId('new-message-email').click();
  await dialog.getByTestId('new-message-start').click();
  await expect(page).toHaveURL(/\/inbox\/[0-9a-f-]{36}/);
  await expect(page.getByTestId('thread-name')).toContainText('Dana Smith');
  const menu = page.getByTestId('sidebar-menu');
  const list = page.getByRole('region', { name: 'Conversations' });
  const composer = page.getByTestId('composer');
  const box = composer.getByRole('textbox', { name: 'Message', exact: true });
  await expect(menu).toBeVisible();
  await expect(list).toBeVisible();
  await expect(box).toHaveAttribute('rows', '2');

  // Full screen: the menu and the list step aside, the message box starts a little taller, and a reload keeps it.
  const fullScreen = page.getByTestId('thread-full-screen');
  await expect(fullScreen).toHaveAccessibleName('Full screen');
  await fullScreen.click();
  await expect(page).toHaveURL(/[?&]view=full/);
  await expect(menu).toBeHidden();
  await expect(list).toBeHidden();
  await expect(fullScreen).toHaveAccessibleName('Exit full screen');
  await expect(box).toHaveAttribute('rows', '4');
  await page.reload();
  await expect(page.getByTestId('thread-name')).toContainText('Dana Smith');
  await expect(menu).toBeHidden();
  await expect(list).toBeHidden();

  // In an email, Enter starts a new line and never sends (a customer sent a pitch by accident): Ctrl/⌘+Enter sends.
  await expect(composer.getByTestId('composer-enter-hint')).toContainText(
    '+Enter sends · Enter adds a line',
  );
  await box.click();
  await box.pressSequentially('Hi Dana,');
  await box.press('Enter');
  await box.pressSequentially('Here it is.');
  await expect(box).toHaveValue('Hi Dana,\nHere it is.');

  // What's typed stays put going in and out of full screen. Back to Inbox, at the top left, is the way out.
  await composer.getByTestId('composer-subject').fill('Your water heater quote');
  await box.fill('Hi Dana, here is the quote we talked about.');
  await page.getByTestId('thread-back-to-inbox').click();
  await expect(page).not.toHaveURL(/view=/);
  await expect(menu).toBeVisible();
  await expect(list).toBeVisible();
  await expect(page.getByTestId('thread-back-to-inbox')).toHaveCount(0);
  await expect(box).toHaveValue('Hi Dana, here is the quote we talked about.');

  // Esc leaves full screen too, once the cursor is out of the box.
  await fullScreen.click();
  await expect(page).toHaveURL(/[?&]view=full/);
  await page.getByTestId('thread-name').click();
  await page.keyboard.press('Escape');
  await expect(page).not.toHaveURL(/view=/);
  await expect(list).toBeVisible();

  // Open in a new window: the conversation alone, with the draft, which leaves this tab's box.
  const opening = page.waitForEvent('popup');
  await page.getByTestId('thread-menu').click();
  await page.getByTestId('thread-new-window').click();
  const popup = await opening;
  await expect(popup).toHaveURL(/\/inbox\/[0-9a-f-]{36}\?view=window/);
  await expect(popup.getByTestId('thread-name')).toContainText('Dana Smith');
  await expect(popup.getByTestId('sidebar-menu')).toBeHidden();
  await expect(popup.getByRole('region', { name: 'Conversations' })).toBeHidden();
  const popped = popup.getByTestId('composer');
  await expect(popped.getByRole('textbox', { name: 'Message', exact: true })).toHaveValue(
    'Hi Dana, here is the quote we talked about.',
  );
  await expect(popped.getByTestId('composer-subject')).toHaveValue('Your water heater quote');
  // Already in a window of its own: neither button is offered there.
  await expect(popup.getByTestId('thread-full-screen')).toHaveCount(0);
  await popup.getByTestId('thread-menu').click();
  await expect(popup.getByTestId('thread-new-window')).toHaveCount(0);
  await popup.keyboard.press('Escape');
  await expect(box).toHaveValue('');

  // Asked again, the window already open comes forward instead of a second one.
  await page.getByTestId('thread-menu').click();
  await page.getByTestId('thread-new-window').click();
  await expect.poll(() => context.pages().length).toBe(2);
});
