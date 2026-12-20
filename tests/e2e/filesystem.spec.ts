import { readFile } from 'node:fs/promises';
import type { Locator, Page } from '@playwright/test';
import { boot, chooseMenu, expect, icon, openIcon, ORIGIN, test, watchPage, withoutPortfolio } from './fixtures';

/** A Finder window showing the folder with this name (its title). */
const finderAt = (page: Page, name: string) => page.locator(`section.s7-window[data-app-id="finder"][aria-label="${name}"]`);

/** An item in a Finder window, in icon or list view. */
const item = (w: Locator, name: string) => w.locator('[data-item-id]').filter({ has: w.page().getByText(name, { exact: true }) });

const alertDialog = (page: Page, message: string | RegExp) => page.getByRole('alertdialog', { name: message });

async function dismiss(page: Page, message: string | RegExp, button = 'OK') {
  const alert = alertDialog(page, message);
  await expect(alert).toBeVisible();
  await alert.getByRole('button', { name: button, exact: true }).click();
  await expect(alert).toBeHidden();
}

async function reload(page: Page) {
  await page.reload();
  await expect(page.getByText('Welcome to SEVEN OS')).toBeHidden();
  await expect(page.locator('main.s7-desktop')).toBeVisible();
}

async function openHd(page: Page) {
  await openIcon(page, 'hd', 'finder');
  // After a reload the windows left open come back, so this may be a second Seven HD window: use the new one.
  const w = finderAt(page, 'Seven HD').last();
  await expect(w).toBeVisible();
  return w;
}

async function openFolder(page: Page, from: Locator, name: string) {
  await item(from, name).dblclick();
  const w = finderAt(page, name);
  await expect(w).toBeVisible();
  return w;
}

async function openTrash(page: Page) {
  await icon(page, 'trash').dblclick();
  const w = finderAt(page, 'Trash').last();
  await expect(w).toBeVisible();
  return w;
}

type Upload = { name: string; mimeType: string; buffer: Buffer };

/** File > Import… in the active Finder window, answering the file picker with in-memory files. */
async function importFiles(page: Page, files: Upload[]) {
  const chooser = page.waitForEvent('filechooser');
  await chooseMenu(page, 'File', 'Import…');
  await (await chooser).setFiles(files);
}

/** Special > Restore…, answering the file picker with `file`. */
async function chooseRestore(page: Page, file: Upload) {
  const chooser = page.waitForEvent('filechooser');
  await chooseMenu(page, 'Special', 'Restore…');
  await (await chooser).setFiles(file);
}

const text = (name: string, body: string, mimeType = 'text/plain'): Upload => ({ name, mimeType, buffer: Buffer.from(body, 'utf8') });

async function createFolder(page: Page, w: Locator, name: string) {
  await w.locator('header.s7-window__titlebar').click();
  await page.keyboard.press('Alt+KeyF');
  const field = w.getByLabel('New name for untitled folder');
  await expect(field).toBeFocused();
  await field.fill(name);
  await field.press('Enter');
  await expect(item(w, name)).toBeVisible();
}

test.describe('folders', () => {
  test('Option+F makes a folder, typing names it, and it is still there after a reload', async ({ page }) => {
    await boot(page);
    const hd = await openHd(page);
    await createFolder(page, hd, 'Projects');
    await expect(item(hd, 'untitled folder')).toHaveCount(0);
    await expect(hd.getByText('3 items')).toBeVisible();

    await reload(page);
    const again = await openHd(page);
    await expect(item(again, 'Projects')).toBeVisible();
    await expect(again.getByText('3 items')).toBeVisible();
  });

  for (const [bad, message] of [
    ['..', '".." is reserved. Choose another name.'],
    ['a/b', 'A name can\'t contain "/".'],
  ] as const) {
    test(`renaming to "${bad}" is refused with an alert and keeps the old name`, async ({ page }) => {
      await boot(page);
      const hd = await openHd(page);
      await item(hd, 'Documents').click();
      await expect(item(hd, 'Documents')).toHaveAttribute('aria-selected', 'true');
      await page.keyboard.press('Alt+KeyR');
      const field = hd.getByLabel('New name for Documents');
      await expect(field).toBeFocused();
      await field.fill(bad);
      await field.press('Enter');
      await dismiss(page, message);
      await expect(item(hd, 'Documents')).toBeVisible();
      await expect(item(hd, bad)).toHaveCount(0);

      await reload(page);
      const again = await openHd(page);
      await expect(item(again, 'Documents')).toBeVisible();
      await expect(item(again, bad)).toHaveCount(0);
    });
  }

  test('dragging moves items; the Trash keeps them until Empty Trash is confirmed', async ({ page }) => {
    await boot(page);
    const hd = await openHd(page);

    // Onto a folder: moves it there.
    await item(hd, 'System Folder').dragTo(item(hd, 'Documents'));
    await expect(item(hd, 'System Folder')).toHaveCount(0);
    await expect(hd.getByText('1 item', { exact: true })).toBeVisible();
    const docs = await openFolder(page, hd, 'Documents');
    await expect(item(docs, 'System Folder')).toBeVisible();
    await expect(item(docs, 'Welcome.txt')).toBeVisible();
    await docs.getByRole('button', { name: 'Close Documents' }).click();
    await expect(docs).toHaveCount(0);

    // Onto the desktop Trash icon: moves it to the Trash, nothing is deleted yet.
    await item(hd, 'Documents').dragTo(icon(page, 'trash'));
    await expect(item(hd, 'Documents')).toHaveCount(0);
    await expect(hd.getByText('This folder is empty.')).toBeVisible();
    const trash = await openTrash(page);
    await expect(item(trash, 'Documents')).toBeVisible();

    // Cancel keeps it.
    await chooseMenu(page, 'Special', 'Empty Trash…');
    await dismiss(page, 'The Trash contains 1 item. Remove it permanently?', 'Cancel');
    await expect(item(trash, 'Documents')).toBeVisible();
    const inTrash = await openFolder(page, trash, 'Documents');
    await expect(item(inTrash, 'Welcome.txt')).toBeVisible();
    await expect(item(inTrash, 'System Folder')).toBeVisible();

    // Confirming removes it, and it stays gone.
    await chooseMenu(page, 'Special', 'Empty Trash…');
    await dismiss(page, 'The Trash contains 1 item. Remove it permanently?', 'Empty Trash');
    await expect(trash.getByText('The Trash is empty.')).toBeVisible();

    await reload(page);
    const hdAgain = await openHd(page);
    await expect(hdAgain.getByText('This folder is empty.')).toBeVisible();
    const trashAgain = await openTrash(page);
    await expect(trashAgain.getByText('The Trash is empty.')).toBeVisible();
    await page.getByRole('menubar').getByRole('menuitem', { name: 'Special', exact: true }).click();
    await expect(page.getByRole('menu', { name: 'Special' }).locator('[role^="menuitem"]', { hasText: 'Empty Trash' })).toBeDisabled();
  });

  test('Put Away returns an item from the Trash to the folder it came from', async ({ page }) => {
    await boot(page);
    const hd = await openHd(page);
    const docs = await openFolder(page, hd, 'Documents');
    await item(docs, 'Welcome.txt').click();
    await page.keyboard.press('Alt+KeyT');
    await expect(item(docs, 'Welcome.txt')).toHaveCount(0);
    await expect(docs.getByText('This folder is empty.')).toBeVisible();

    const trash = await openTrash(page);
    await item(trash, 'Welcome.txt').click();
    await chooseMenu(page, 'File', 'Put Away');
    await expect(trash.getByText('The Trash is empty.')).toBeVisible();
    // The other Finder window updates too.
    await expect(item(docs, 'Welcome.txt')).toBeVisible();
    await expect(item(hd, 'Welcome.txt')).toHaveCount(0);

    await reload(page);
    const docsAgain = await openFolder(page, await openHd(page), 'Documents');
    await expect(item(docsAgain, 'Welcome.txt')).toBeVisible();
  });
});

test.describe('import and export', () => {
  test('imports a text file and lists it as a text document', async ({ page }) => {
    await boot(page);
    const hd = await openHd(page);
    await importFiles(page, [text('notes.txt', 'Shopping list\n- milk\n')]);
    await chooseMenu(page, 'View', 'by Name');
    const row = item(hd, 'notes.txt');
    await expect(row).toBeVisible();
    await expect(row.getByRole('cell').nth(2)).toHaveText('text document');
    await expect(row.getByRole('cell').nth(1)).toHaveText('21 bytes');

    await reload(page);
    await expect(item(await openHd(page), 'notes.txt')).toBeVisible();
  });

  test('judges a file by its content, not its name', async ({ page }) => {
    await boot(page);
    const hd = await openHd(page);
    await importFiles(page, [text('photo.png', 'not really a picture', 'image/png')]);
    await chooseMenu(page, 'View', 'by Name');
    await expect(item(hd, 'photo.png').getByRole('cell').nth(2)).toHaveText('text document');
  });

  test('refuses a file over the 5 MB limit', async ({ page }) => {
    await boot(page);
    const hd = await openHd(page);
    await importFiles(page, [{ name: 'big.bin', mimeType: 'application/octet-stream', buffer: Buffer.alloc(6 * 1024 * 1024, 1) }]);
    const alert = alertDialog(page, "1 file couldn't be imported.");
    await expect(alert).toBeVisible();
    await expect(alert).toContainText('"big.bin" is 6.0 MB; the limit is 5.0 MB.');
    await dismiss(page, "1 file couldn't be imported.");
    await expect(item(hd, 'big.bin')).toHaveCount(0);
    await expect(hd.getByText('2 items')).toBeVisible();
  });

  test('exports a file with the same name and bytes it was imported with', async ({ page }) => {
    await boot(page);
    const hd = await openHd(page);
    // Not valid UTF-8, so stored as binary: checks the bytes come back exactly.
    const bytes = Buffer.from([0x00, 0xff, 0x10, 0x80, 0x41, 0x0a, 0xfe, 0x00, 0x7f]);
    await importFiles(page, [{ name: 'data.bin', mimeType: 'application/octet-stream', buffer: bytes }]);
    await chooseMenu(page, 'View', 'by Name');
    await expect(item(hd, 'data.bin').getByRole('cell').nth(2)).toHaveText('document');
    await item(hd, 'data.bin').click();

    const download = page.waitForEvent('download');
    await chooseMenu(page, 'File', 'Export…');
    const file = await download;
    expect(file.suggestedFilename()).toBe('data.bin');
    expect(Buffer.compare(await readFile(await file.path()), bytes)).toBe(0);
  });

  test('opening a file no application claims shows an alert', async ({ page }) => {
    await boot(page);
    const hd = await openHd(page);
    await importFiles(page, [text('notes.rtf', '{\\rtf1 Notes}\n')]);
    await item(hd, 'notes.rtf').dblclick();
    await dismiss(page, 'There\'s no application that can open "notes.rtf".');
    await expect(page.locator('section.s7-window')).toHaveCount(1);
  });

  test('imported HTML is stored as data and never rendered', async ({ page }) => {
    await boot(page);
    const hd = await openHd(page);
    const images = await page.locator('img').count();
    const evil = '<!doctype html><img src=x onerror="window.__pwned=1"><script>window.__pwned=2</script>';
    await importFiles(page, [text('evil.html', evil, 'text/html')]);
    await chooseMenu(page, 'View', 'by Name');
    await expect(item(hd, 'evil.html').getByRole('cell').nth(2)).toHaveText('text document');

    // It opens in Code Editor as text to edit, never rendered.
    await item(hd, 'evil.html').dblclick();
    const editor = page.locator('section.s7-window[data-app-id="code-editor"]');
    await expect(editor.getByRole('textbox', { name: 'evil.html' })).toHaveValue(evil);
    await editor.getByRole('button', { name: 'Close evil.html' }).click();
    await item(hd, 'evil.html').click();
    const download = page.waitForEvent('download');
    await chooseMenu(page, 'File', 'Export…');
    expect(await readFile(await (await download).path(), 'utf8')).toBe(evil);

    await page.waitForTimeout(300);
    expect(await page.evaluate(() => (window as { __pwned?: unknown }).__pwned)).toBeUndefined();
    await expect(page.locator('img')).toHaveCount(images);
    await expect(page.locator('img[src="x"], script:not([src])')).toHaveCount(0);
  });
});

test.describe('backup and restore', () => {
  test('a backup restores into a fresh browser profile with the same files', async ({ page, browser, guard }) => {
    await boot(page);
    const hd = await openHd(page);
    await createFolder(page, hd, 'Projects');
    const body = 'Remember this.\n';
    await importFiles(page, [text('notes.txt', body)]);
    await expect(item(hd, 'notes.txt')).toBeVisible();

    const download = page.waitForEvent('download');
    await chooseMenu(page, 'Special', 'Back Up…');
    const backup = await download;
    expect(backup.suggestedFilename()).toMatch(/^SEVEN OS backup \d{4}-\d{2}-\d{2}\.json$/);
    const saved = await readFile(await backup.path());

    const context = await browser.newContext({ baseURL: ORIGIN, viewport: { width: 1280, height: 800 } });
    await withoutPortfolio(context);
    try {
      const fresh = await context.newPage();
      watchPage(fresh, guard.errors, guard.requests);
      await boot(fresh);
      const before = await openHd(fresh);
      await expect(before.getByText('2 items')).toBeVisible();
      await expect(item(before, 'Projects')).toHaveCount(0);

      await chooseRestore(fresh, { name: backup.suggestedFilename(), mimeType: 'application/json', buffer: saved });
      const confirm = alertDialog(fresh, 'Replace everything with this backup?');
      await expect(confirm).toContainText("the backup's 2 files");
      await dismiss(fresh, 'Replace everything with this backup?', 'Replace');
      await dismiss(fresh, 'The backup was restored.');
      await expect(fresh.locator('section.s7-window')).toHaveCount(0);

      const check = async () => {
        const restored = await openHd(fresh);
        await expect(restored.getByText('4 items')).toBeVisible();
        for (const name of ['Documents', 'System Folder', 'Projects', 'notes.txt']) await expect(item(restored, name)).toBeVisible();
        const docs = await openFolder(fresh, restored, 'Documents');
        await expect(item(docs, 'Welcome.txt')).toBeVisible();
        return restored;
      };
      await check();
      await reload(fresh);
      const restored = await check();

      // File contents come back byte for byte. Close Documents first: it covers the Seven HD window.
      await fresh.keyboard.press('Alt+KeyW');
      await expect(fresh.locator('section.s7-window[aria-label="Documents"]')).toHaveCount(0);
      await item(restored, 'notes.txt').click();
      const exported = fresh.waitForEvent('download');
      await chooseMenu(fresh, 'File', 'Export…');
      expect(await readFile(await (await exported).path(), 'utf8')).toBe(body);
    } finally {
      await context.close();
    }
  });

  for (const [label, content, message] of [
    ['the wrong format', '{"format":"nope"}', "This isn't a SEVEN OS backup file."],
    ['invalid JSON', '{"format": "seven-os-backup", ', "This isn't a SEVEN OS backup file."],
    ['no items', '{"format":"seven-os-backup","version":1,"items":[],"contents":{}}', 'Seven HD or the Trash is missing.'],
  ] as const) {
    test(`restoring a file with ${label} is refused and changes nothing`, async ({ page }) => {
      await boot(page);
      const hd = await openHd(page);
      await createFolder(page, hd, 'Keep Me');

      await chooseRestore(page, { name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(content) });
      await dismiss(page, message);
      await expect(alertDialog(page, 'Replace everything with this backup?')).toHaveCount(0);
      await expect(item(hd, 'Keep Me')).toBeVisible();
      await expect(hd.getByText('3 items')).toBeVisible();

      await reload(page);
      const again = await openHd(page);
      for (const name of ['Keep Me', 'Documents', 'System Folder']) await expect(item(again, name)).toBeVisible();
    });
  }
});
