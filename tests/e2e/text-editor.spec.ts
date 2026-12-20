import type { Locator, Page } from '@playwright/test';
import { boot, chooseMenu, expect, openIcon, test } from './fixtures';

const finderAt = (page: Page, name: string) => page.locator(`section.s7-window[data-app-id="finder"][aria-label="${name}"]`);
const editorAt = (page: Page, name: string) => page.locator(`section.s7-window[data-app-id="text-editor"][aria-label="${name}"]`);
const item = (w: Locator, name: string) => w.locator('[data-item-id]').filter({ has: w.page().getByText(name, { exact: true }) });

async function reload(page: Page) {
  await page.reload();
  await expect(page.getByText('Welcome to SEVEN OS')).toBeHidden();
  await expect(page.locator('main.s7-desktop')).toBeVisible();
}

/** Opens Seven HD > Documents and double-clicks a file in it. Returns the editor window and its text box. */
async function openDocument(page: Page, name: string) {
  await openIcon(page, 'hd', 'finder');
  // After a reload the windows left open come back, so there may be two: use the newest.
  const hd = finderAt(page, 'Seven HD').last();
  await item(hd, 'Documents').dblclick();
  const docs = finderAt(page, 'Documents');
  await expect(docs).toBeVisible();
  await item(docs, name).dblclick();
  const editor = editorAt(page, name).last();
  await expect(editor).toBeVisible();
  const text = editor.getByRole('textbox', { name });
  await expect(text).toBeVisible();
  return { docs, editor, text };
}

test('double-clicking Welcome.txt opens it in Text Editor', async ({ page }) => {
  await boot(page);
  const { editor, text } = await openDocument(page, 'Welcome.txt');
  await expect(text).toHaveValue(/^Welcome to SEVEN OS\.\n/);
  await expect(editor.getByRole('status')).toHaveText('');
  await expect(page.getByLabel('Active application')).toHaveText('Text Editor');
});

test('edits are saved with Option+S, reopen with the file and survive a reload', async ({ page }) => {
  await boot(page);
  const { docs, editor, text } = await openDocument(page, 'Welcome.txt');
  const markup = '<img src=x onerror="window.__pwned=1">';
  await text.fill(`Shopping list\n- milk\n${markup}`);
  await expect(editor.getByRole('status')).toHaveText('Unsaved changes');

  await page.keyboard.press('Alt+KeyS');
  await expect(editor.getByRole('status')).toHaveText('');
  await editor.getByRole('button', { name: 'Close Welcome.txt' }).click();
  await expect(editor).toBeHidden();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);

  await item(docs, 'Welcome.txt').dblclick();
  await expect(editorAt(page, 'Welcome.txt').getByRole('textbox')).toHaveValue(`Shopping list\n- milk\n${markup}`);
  await expect(page.locator('img[src="x"]')).toHaveCount(0);

  await reload(page);
  const again = await openDocument(page, 'Welcome.txt');
  await expect(again.text).toHaveValue(`Shopping list\n- milk\n${markup}`);
  expect(await page.evaluate(() => (window as { __pwned?: unknown }).__pwned)).toBeUndefined();
});

test('a new document is saved in Documents as untitled.txt', async ({ page }) => {
  await boot(page);
  const { docs } = await openDocument(page, 'Welcome.txt');
  await chooseMenu(page, 'File', 'New Text Document');
  const untitled = editorAt(page, 'untitled');
  await untitled.getByRole('textbox', { name: 'untitled' }).fill('A new note');
  await chooseMenu(page, 'File', 'Save');
  const saved = editorAt(page, 'untitled.txt');
  await expect(saved).toBeVisible();
  await expect(saved.getByRole('status')).toHaveText('');
  await expect(item(docs, 'untitled.txt')).toBeVisible();
});

test('closing with unsaved changes asks first', async ({ page }) => {
  await boot(page);
  const { editor, text } = await openDocument(page, 'Welcome.txt');
  await text.press('End');
  await text.pressSequentially('typed');
  await expect(editor.getByRole('status')).toHaveText('Unsaved changes');

  await page.keyboard.press('Alt+KeyW');
  const alert = page.getByRole('alertdialog', { name: 'Close "Welcome.txt" without saving?' });
  await expect(alert).toBeVisible();
  await alert.getByRole('button', { name: 'Cancel' }).click();
  await expect(alert).toBeHidden();
  await expect(text).toHaveValue(/typed/);

  await editor.getByRole('button', { name: 'Close Welcome.txt' }).click();
  await alert.getByRole('button', { name: "Don't Save" }).click();
  await expect(editor).toBeHidden();

  await reload(page);
  const again = await openDocument(page, 'Welcome.txt');
  await expect(again.text).not.toHaveValue(/typed/);
});
