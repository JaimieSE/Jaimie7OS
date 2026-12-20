import { readFile } from 'node:fs/promises';
import type { Locator, Page } from '@playwright/test';
import { boot, chooseMenu, expect, openIcon, test, win } from './fixtures';

const paintAt = (page: Page, title: string) => page.locator(`section.s7-window[data-app-id="paint"][aria-label="${title}"]`);
const canvasOf = (w: Locator) => w.getByLabel(/^Picture, /);
const item = (w: Locator, name: string) => w.locator('[data-item-id]').filter({ has: w.page().getByText(name, { exact: true }) });

/** Opens a new Paint window from the System menu. */
async function openPaint(page: Page) {
  const before = await win(page, 'paint').count();
  await chooseMenu(page, 'System', 'Paint');
  await expect(win(page, 'paint')).toHaveCount(before + 1);
  const w = win(page, 'paint').last();
  await expect(canvasOf(w)).toBeVisible();
  return w;
}

/** Drags across a canvas from one picture pixel to another (the canvas is at actual size). */
async function dragOn(page: Page, canvas: Locator, from: [number, number], to: [number, number]) {
  const b = (await canvas.boundingBox())!;
  await page.mouse.move(b.x + from[0] + 0.5, b.y + from[1] + 0.5);
  await page.mouse.down();
  await page.mouse.move(b.x + to[0] + 0.5, b.y + to[1] + 0.5, { steps: 8 });
  await page.mouse.up();
}

/** Whether each picture pixel is black, read back from the canvas. */
const blackAt = (canvas: Locator, points: [number, number][]) =>
  canvas.evaluate((el, pts) => {
    const ctx = (el as HTMLCanvasElement).getContext('2d')!;
    return pts.map(([x, y]) => ctx.getImageData(x, y, 1, 1).data[0] === 0);
  }, points);

/** A PNG whose header says width x height. Nothing after the header needs to be valid. */
function pngHeader(width: number, height: number): Buffer {
  const b = Buffer.alloc(45);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]).copy(b);
  b.write('IHDR', 12, 'ascii');
  b.writeUInt32BE(width, 16);
  b.writeUInt32BE(height, 20);
  b[24] = 8;
  return b;
}

test('Paint opens from the System menu with its tools', async ({ page }) => {
  await boot(page);
  const w = await openPaint(page);
  await expect(w).toHaveAttribute('aria-label', 'untitled');
  await expect(page.getByLabel('Active application')).toHaveText('Paint');
  await expect(w.getByRole('toolbar', { name: 'Tools' }).getByRole('button', { name: 'Pencil' })).toHaveAttribute('aria-pressed', 'true');
  await expect(canvasOf(w)).toHaveAttribute('width', '512');
});

test('a rectangle drawn by dragging is saved and reopened with File > Open Picture…', async ({ page }) => {
  await boot(page);
  const w = await openPaint(page);
  await w.getByRole('button', { name: 'Filled Rectangle', exact: true }).click();
  await dragOn(page, canvasOf(w), [20, 20], [80, 60]);
  expect(await blackAt(canvasOf(w), [[50, 40], [20, 20], [80, 60], [10, 10], [90, 70]])).toEqual([true, true, true, false, false]);

  await page.keyboard.press('Alt+KeyS');
  const saved = paintAt(page, 'untitled.png');
  await expect(saved).toBeVisible();
  await saved.getByRole('button', { name: 'Close untitled.png' }).click();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(win(page, 'paint')).toHaveCount(0);

  await openPaint(page);
  await chooseMenu(page, 'File', 'Open Picture…');
  const dialog = page.getByRole('dialog', { name: 'Open Picture' });
  await dialog.getByRole('listbox', { name: 'Open a picture:' }).selectOption({ label: '/Documents/untitled.png' });
  await dialog.getByRole('button', { name: 'Open' }).click();
  const reopened = paintAt(page, 'untitled.png');
  await expect(reopened).toBeVisible();
  await expect(dialog).toBeHidden();
  expect(await blackAt(canvasOf(reopened), [[50, 40], [20, 20], [80, 60], [10, 10], [90, 70]])).toEqual([true, true, true, false, false]);
});

test('File > Export… downloads a PNG', async ({ page }) => {
  await boot(page);
  const w = await openPaint(page);
  await dragOn(page, canvasOf(w), [5, 5], [40, 40]);
  const download = page.waitForEvent('download');
  await chooseMenu(page, 'File', 'Export…');
  const file = await download;
  expect(file.suggestedFilename()).toBe('untitled.png');
  const bytes = await readFile(await file.path());
  expect([...bytes.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
});

test('an oversized image is refused before it is decoded', async ({ page }) => {
  await boot(page);
  await openIcon(page, 'hd', 'finder');
  const chooser = page.waitForEvent('filechooser');
  await chooseMenu(page, 'File', 'Import…');
  await (await chooser).setFiles([{ name: 'huge.png', mimeType: 'image/png', buffer: pngHeader(5000, 5000) }]);
  const hd = page.locator('section.s7-window[data-app-id="finder"][aria-label="Seven HD"]');
  await expect(item(hd, 'huge.png')).toBeVisible();

  await openPaint(page);
  await chooseMenu(page, 'File', 'Open Picture…');
  const dialog = page.getByRole('dialog', { name: 'Open Picture' });
  await dialog.getByRole('listbox', { name: 'Open a picture:' }).selectOption({ label: '/huge.png' });
  await dialog.getByRole('button', { name: 'Open' }).click();
  const alert = page.getByRole('alertdialog');
  await expect(alert).toContainText('"huge.png" is too big to open (5000 × 5000). The largest is 4096 × 4096.');
  await alert.getByRole('button', { name: 'OK' }).click();
  await expect(win(page, 'paint')).toHaveCount(1);
});
