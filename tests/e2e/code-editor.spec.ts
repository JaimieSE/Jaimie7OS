import { readFile } from 'node:fs/promises';
import type { Locator, Page } from '@playwright/test';
import { boot, chooseMenu, expect, openIcon, test } from './fixtures';

const finderAt = (page: Page, name: string) => page.locator(`section.s7-window[data-app-id="finder"][aria-label="${name}"]`);
const editorAt = (page: Page, name: string) => page.locator(`section.s7-window[data-app-id="code-editor"][aria-label="${name}"]`);
const item = (w: Locator, name: string) => w.locator('[data-item-id]').filter({ has: w.page().getByText(name, { exact: true }) });

async function openHd(page: Page) {
  await openIcon(page, 'hd', 'finder');
  // After a reload the windows left open come back, so there may be two: use the newest.
  const w = finderAt(page, 'Seven HD').last();
  await expect(w).toBeVisible();
  return w;
}

/** File > Import… in the active Finder window, answering the file picker with an in-memory file. */
async function importText(page: Page, name: string, body: string) {
  const chooser = page.waitForEvent('filechooser');
  await chooseMenu(page, 'File', 'Import…');
  await (await chooser).setFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(body, 'utf8') });
}

/** Double-clicks a file in Seven HD and waits for its Code Editor window and text. */
async function openInEditor(page: Page, hd: Locator, name: string) {
  await item(hd, name).dblclick();
  const editor = editorAt(page, name).last();
  await expect(editor).toBeVisible();
  const text = editor.getByRole('textbox', { name });
  await expect(text).toBeVisible();
  return { editor, text };
}

test('a .js file opens highlighted, is edited, saved with Option+S and survives a reload', async ({ page }) => {
  await boot(page);
  const hd = await openHd(page);
  await importText(page, 'app.js', 'const a = 1;\n');
  const { editor, text } = await openInEditor(page, hd, 'app.js');
  await expect(text).toHaveValue('const a = 1;\n');
  await expect(page.getByLabel('Active application')).toHaveText('Code Editor');
  await expect(editor.locator('.s7-code__tok--keyword').first()).toHaveText('const');

  await text.click();
  await page.keyboard.press('Control+End');
  await text.pressSequentially('function f() {');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await text.pressSequentially('return "hi";');
  await page.keyboard.press('Enter');
  await text.pressSequentially('}');
  const typed = 'const a = 1;\nfunction f() {\n  return "hi";\n  }';
  await expect(text).toHaveValue(typed);
  await expect(text).toBeFocused();
  await expect(editor.getByText('Line 4, Column 4')).toBeVisible();
  await expect(editor.getByRole('status')).toHaveText('Unsaved changes');
  await expect(editor.locator('.s7-code__tok--string')).toHaveText('"hi"');

  // The highlighted copy lines up with the textarea over it: same text metrics, and the textarea
  // never scrolls on its own (the box around both scrolls them together).
  const metrics = (l: Locator) =>
    l.evaluate((el) => {
      const c = getComputedStyle(el);
      return [c.fontFamily, c.fontSize, c.lineHeight, c.paddingTop, c.paddingLeft, c.tabSize, c.whiteSpace].join('|');
    });
  expect(await metrics(text)).toBe(await metrics(editor.locator('pre.s7-code__view')));
  expect(await text.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(0);
  const view = await editor.locator('pre.s7-code__view').boundingBox();
  const area = await text.boundingBox();
  expect(view!.height).toBeLessThanOrEqual(area!.height);

  await page.keyboard.press('Alt+KeyS');
  await expect(editor.getByRole('status')).toHaveText('');

  await page.reload();
  await expect(page.getByText('Welcome to SEVEN OS')).toBeHidden();
  const again = await openInEditor(page, await openHd(page), 'app.js');
  await expect(again.text).toHaveValue(typed);
});

test('an .html file with scripts is shown as text and never runs', async ({ page }) => {
  const dialogs: string[] = [];
  page.on('dialog', (d) => {
    dialogs.push(d.message());
    void d.dismiss();
  });
  await boot(page);
  const hd = await openHd(page);
  const scripts = await page.locator('script').count();
  const images = await page.locator('img').count();
  const html = '</pre><script>window.__pwned=1;alert(1)</script>\n<img src=x onerror="window.__pwned=2;alert(2)">\n<svg onload="alert(3)"></svg>';
  await importText(page, 'page.html', html);
  const { editor, text } = await openInEditor(page, hd, 'page.html');
  await expect(text).toHaveValue(html);
  await expect(editor.locator('.s7-code__tok--tag')).toHaveText(['pre', 'script', 'script', 'img', 'svg', 'svg']);
  await expect(editor.getByText('HTML', { exact: true })).toBeVisible();

  await page.waitForTimeout(300);
  expect(dialogs).toEqual([]);
  expect(await page.evaluate(() => (window as { __pwned?: unknown }).__pwned)).toBeUndefined();
  await expect(page.locator('script')).toHaveCount(scripts);
  await expect(page.locator('img')).toHaveCount(images);
  await expect(page.locator('img[src="x"], svg[onload]')).toHaveCount(0);
});

test('Export downloads the exact text', async ({ page }) => {
  await boot(page);
  const hd = await openHd(page);
  await importText(page, 'tool.py', 'print("héllo")\n');
  const { text } = await openInEditor(page, hd, 'tool.py');
  await text.click();
  await page.keyboard.press('Control+End');
  await text.pressSequentially('# 😀 done');

  const download = page.waitForEvent('download');
  await chooseMenu(page, 'File', 'Export…');
  const file = await download;
  expect(file.suggestedFilename()).toBe('tool.py');
  expect(await readFile(await file.path(), 'utf8')).toBe('print("héllo")\n# 😀 done');
});

test('keyboard users can leave the editor: Escape, then Tab', async ({ page }) => {
  await boot(page);
  await chooseMenu(page, 'System', 'Code Editor');
  const text = editorAt(page, 'untitled').getByRole('textbox', { name: 'untitled' });
  await expect(text).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(text).toHaveValue('  ');
  await expect(text).toBeFocused();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Tab');
  await expect(text).not.toBeFocused();
  await expect(text).toHaveValue('  ');
});
