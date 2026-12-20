import type { Locator, Page } from '@playwright/test';
import { boot, chooseMenu, expect, openIcon, test } from './fixtures';

const finderAt = (page: Page, name: string) => page.locator(`section.s7-window[data-app-id="finder"][aria-label="${name}"]`);
const item = (w: Locator, name: string) => w.locator('[data-item-id]').filter({ has: w.page().getByText(name, { exact: true }) });
const editors = (page: Page) => page.locator('section.s7-window[data-app-id="text-editor"]');

async function reload(page: Page) {
  await page.reload();
  await expect(page.getByText('Welcome to SEVEN OS')).toBeHidden();
  await expect(page.locator('main.s7-desktop')).toBeVisible();
}

async function openDocuments(page: Page) {
  await openIcon(page, 'hd', 'finder');
  // After a reload the windows left open come back, so use the newest Seven HD window.
  await item(finderAt(page, 'Seven HD').last(), 'Documents').dblclick();
  const docs = finderAt(page, 'Documents');
  await expect(docs).toBeVisible();
  return docs;
}

test('text copied in one Text Editor window pastes into another through the Edit menu', async ({ page, context }) => {
  // Only so the test can read what was written; SEVEN OS itself never reads the system clipboard.
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await boot(page);
  await chooseMenu(page, 'System', 'Text Editor');
  await chooseMenu(page, 'System', 'Text Editor');
  await expect(editors(page)).toHaveCount(2);
  const first = editors(page).nth(0).getByRole('textbox');
  const second = editors(page).nth(1).getByRole('textbox');

  await first.focus();
  await first.fill('hello world');
  // Select "world".
  await first.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(6, 11));
  await chooseMenu(page, 'Edit', 'Copy');
  // Copy also went to the computer's clipboard, as the menu choice is a user action.
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe('world');

  await second.focus();
  await second.fill('say: ');
  await chooseMenu(page, 'Edit', 'Paste');
  await expect(second).toHaveValue('say: world');
  await expect(editors(page).nth(1).getByRole('status')).toHaveText('Unsaved changes');
  await expect(first).toHaveValue('hello world');

  // Cut with the shortcut, then paste it at the end.
  await first.focus();
  await first.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(0, 6));
  await page.keyboard.press('Alt+KeyX');
  await expect(first).toHaveValue('world');
  await first.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(5, 5));
  await page.keyboard.press('Alt+KeyV');
  await expect(first).toHaveValue('worldhello ');
});

test('Copy and Paste in Finder duplicate a file, and the copy survives a reload', async ({ page }) => {
  await boot(page);
  const docs = await openDocuments(page);
  await item(docs, 'Welcome.txt').click();
  await chooseMenu(page, 'Edit', 'Copy');
  await chooseMenu(page, 'Edit', 'Paste');
  await expect(item(docs, 'Welcome 2.txt')).toBeVisible();

  await reload(page);
  const again = await openDocuments(page);
  await expect(item(again, 'Welcome 2.txt')).toBeVisible();
  await item(again, 'Welcome 2.txt').dblclick();
  const editor = page.locator('section.s7-window[data-app-id="text-editor"][aria-label="Welcome 2.txt"]').last();
  await expect(editor.getByRole('textbox')).toHaveValue(/^Welcome to SEVEN OS\./);
});

test('Undo puts back an item moved to the Trash', async ({ page }) => {
  await boot(page);
  const docs = await openDocuments(page);
  await item(docs, 'Welcome.txt').click();
  await chooseMenu(page, 'File', 'Move to Trash');
  await expect(item(docs, 'Welcome.txt')).toHaveCount(0);

  await chooseMenu(page, 'Edit', 'Undo Move to Trash');
  await expect(item(docs, 'Welcome.txt')).toBeVisible();
  await page.getByRole('menubar').getByRole('menuitem', { name: 'Edit', exact: true }).click();
  await expect(page.getByRole('menu', { name: 'Edit' }).getByRole('menuitem', { name: "Can't Undo" })).toHaveAttribute('aria-disabled', 'true');
});
