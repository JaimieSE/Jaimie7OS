import { boot, chooseMenu, expect, test, win } from './fixtures';

test('Option+G opens Find, which finds Welcome.txt by name and opens it in Text Editor', async ({ page }) => {
  await boot(page);
  await page.keyboard.press('Alt+KeyG');
  const find = win(page, 'find');
  await expect(find).toBeVisible();
  const box = find.getByRole('searchbox', { name: 'Find' });
  await expect(box).toBeFocused();
  await box.fill('welcome');
  const result = find.getByRole('listbox', { name: 'Results' }).getByRole('option', { name: /Welcome\.txt/ });
  await expect(result).toContainText('/Documents/Welcome.txt');
  await expect(find.getByRole('status')).toHaveText('1 item found.');

  await result.dblclick();
  const editor = page.locator('section.s7-window[data-app-id="text-editor"][aria-label="Welcome.txt"]');
  await expect(editor).toBeVisible();
  await expect(editor.getByRole('textbox', { name: 'Welcome.txt' })).toHaveValue(/^Welcome to SEVEN OS\./);
});

test('Find searches inside text documents and shows where the word is', async ({ page }) => {
  await boot(page);
  await chooseMenu(page, 'File', 'Find…');
  const find = win(page, 'find');
  await find.getByRole('searchbox', { name: 'Find' }).fill('browser');
  const result = find.getByRole('option', { name: /Welcome\.txt/ });
  await expect(result).toContainText('stored in this browser only');
  await expect(result.locator('b')).toHaveText('browser');

  await find.getByRole('button', { name: 'Show in Finder' }).click();
  const docs = page.locator('section.s7-window[data-app-id="finder"][aria-label="Documents"]');
  await expect(docs).toBeVisible();
  await expect(docs.locator('[data-item-id][aria-selected="true"]')).toContainText('Welcome.txt');
});

test('Back Up… shows a notification', async ({ page }) => {
  await boot(page);
  const download = page.waitForEvent('download');
  await chooseMenu(page, 'Special', 'Back Up…');
  await download;
  const notices = page.getByRole('status', { name: 'Notifications' });
  await expect(notices).toContainText('Backup saved.');
  await notices.getByRole('button', { name: 'Dismiss: Backup saved.' }).click();
  await expect(notices).toBeEmpty();
  expect(await page.evaluate(() => (typeof Notification === 'undefined' ? 'none' : Notification.permission))).not.toBe('granted');
});

test('the Keyboard Shortcuts window opens from the System menu', async ({ page }) => {
  await boot(page);
  await chooseMenu(page, 'System', 'Keyboard Shortcuts');
  const help = win(page, 'shortcuts');
  await expect(help).toBeVisible();
  await expect(help.getByRole('table', { name: 'Everywhere' }).getByRole('row', { name: /Find…/ })).toContainText('⌥G');
  await expect(help.getByRole('table', { name: 'Text Editor' })).toContainText('⌥S');
});
