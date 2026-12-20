import type { Locator, Page } from '@playwright/test';
import { boot, box, chooseMenu, drag, expect, openIcon, test, win } from './fixtures';

const titleBar = (w: Locator) => w.locator('header.s7-window__titlebar');
const indicator = (page: Page) => page.getByRole('navigation', { name: 'Menu bar' }).getByRole('status').filter({ hasText: /^Desktop \d$/ });
const item = (w: Locator, name: string) => w.locator('[data-item-id]').filter({ has: w.page().getByText(name, { exact: true }) });

/** Chooses Special > Desktop n (a checked item, so not found by chooseMenu's text match). */
async function showDesktop(page: Page, n: number) {
  await page.getByRole('menubar').getByRole('menuitem', { name: 'Special', exact: true }).click();
  const list = page.getByRole('menu', { name: 'Special' });
  await list.getByRole('menuitemcheckbox', { name: `Desktop ${n}`, exact: true }).click();
  await expect(list).toBeHidden();
  await expect(indicator(page)).toHaveText(`Desktop ${n}`);
}

async function reload(page: Page) {
  // Leaving the page saves at once (pagehide); the wait also covers the debounced save.
  await page.waitForTimeout(600);
  await page.reload();
  await expect(page.getByText('Welcome to SEVEN OS')).toBeHidden();
  await expect(page.locator('main.s7-desktop')).toBeVisible();
}

test('open windows come back after a reload: places, contents, order and desktops', async ({ page }) => {
  await boot(page);
  const finder = await openIcon(page, 'hd', 'finder');
  await drag(page, titleBar(finder), 180, 90);
  const finderBox = await box(finder);

  await chooseMenu(page, 'Special', 'Move Window to Desktop 2');
  await expect(finder).toBeHidden();
  const panels = await openIcon(page, 'control-panels', 'control-panels');
  const panelsBox = await box(panels);
  await showDesktop(page, 2);
  await expect(finder).toBeVisible();

  await reload(page);
  await expect(indicator(page)).toHaveText('Desktop 2');
  const hd = page.locator('section.s7-window[data-app-id="finder"][aria-label="Seven HD"]');
  await expect(hd).toHaveCount(1);
  await expect(hd).toBeVisible();
  expect(await box(hd)).toEqual(finderBox);
  await expect(hd.getByRole('button', { name: 'Documents', exact: true })).toBeVisible();
  await expect(win(page, 'control-panels')).toBeHidden();

  await showDesktop(page, 1);
  await expect(win(page, 'control-panels')).toBeVisible();
  expect(await box(win(page, 'control-panels'))).toEqual(panelsBox);
  await expect(page.getByLabel('Active application')).toHaveText('Control Panels');
});

test('an unsaved document comes back with its text, and closing every window is remembered too', async ({ page }) => {
  await boot(page);
  const hd = await openIcon(page, 'hd', 'finder');
  await item(hd, 'Documents').dblclick();
  const docs = page.locator('section.s7-window[data-app-id="finder"][aria-label="Documents"]');
  await item(docs, 'Welcome.txt').dblclick();
  const editor = win(page, 'text-editor');
  await editor.getByRole('textbox').fill('Notes kept across a reload');
  await expect(editor.getByRole('status')).toHaveText('Unsaved changes');

  // The unsaved text makes the browser ask before reloading; leave anyway.
  page.on('dialog', (d) => void d.accept());
  await reload(page);
  await expect(editor.getByRole('textbox')).toHaveValue('Notes kept across a reload');
  await expect(editor.getByRole('status')).toHaveText('Unsaved changes');
  await expect(page.getByLabel('Active application')).toHaveText('Text Editor');
  await expect(page.locator('section.s7-window[data-app-id="finder"]')).toHaveCount(2);

  // Close everything: the next visit starts with an empty desktop.
  await editor.getByRole('button', { name: 'Close Welcome.txt' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: "Don't Save" }).click();
  await expect(editor).toHaveCount(0);
  await page.keyboard.press('Alt+KeyW');
  await page.keyboard.press('Alt+KeyW');
  await expect(page.locator('section.s7-window')).toHaveCount(0);
  await reload(page);
  await expect(page.locator('section.s7-window')).toHaveCount(0);
});
