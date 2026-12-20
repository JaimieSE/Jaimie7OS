import { readFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import type { Locator, Page } from '@playwright/test';
import { boot, chooseMenu, expect, openIcon, test, win } from './fixtures';

type Upload = { name: string; mimeType: string; buffer: Buffer };

function crc32(buf: Buffer): number {
  let c = ~0;
  for (const byte of buf) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function ihdr(width: number, height: number) {
  const h = Buffer.alloc(13);
  h.writeUInt32BE(width, 0);
  h.writeUInt32BE(height, 4);
  h[8] = 8; // bit depth
  h[9] = 6; // RGBA
  return chunk('IHDR', h);
}

/** The pixels of COLOURS, row by row: red, green / blue, white, all opaque. */
const COLOURS = [
  [255, 0, 0, 255], [0, 255, 0, 255],
  [0, 0, 255, 255], [255, 255, 255, 255],
];

/** A valid 2x2 RGBA PNG of COLOURS. */
function coloursPng(): Buffer {
  const raw = Buffer.from([0, ...COLOURS[0]!, ...COLOURS[1]!, 0, ...COLOURS[2]!, ...COLOURS[3]!]);
  return Buffer.concat([SIGNATURE, ihdr(2, 2), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

/** A PNG whose header claims 5000 x 5000. It is never decoded, so it needs no pixel data. */
function hugePng(): Buffer {
  return Buffer.concat([SIGNATURE, ihdr(5000, 5000), chunk('IEND', Buffer.alloc(0))]);
}

async function importIntoHd(page: Page, files: Upload[]) {
  await openIcon(page, 'hd', 'finder');
  const chooser = page.waitForEvent('filechooser');
  await chooseMenu(page, 'File', 'Import…');
  await (await chooser).setFiles(files);
  const hd = page.locator('section.s7-window[data-app-id="finder"][aria-label="Seven HD"]');
  for (const f of files) await expect(item(hd, f.name)).toBeVisible();
  return hd;
}

const item = (w: Locator, name: string) => w.locator('[data-item-id]').filter({ has: w.page().getByText(name, { exact: true }) });

/** The editor's canvas pixels, as [r, g, b, a] per pixel. */
const canvasPixels = (canvas: Locator) =>
  canvas.evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    const out: number[][] = [];
    for (let i = 0; i < d.length; i += 4) out.push([d[i]!, d[i + 1]!, d[i + 2]!, d[i + 3]!]);
    return out;
  });

/** An <img>'s pixels, drawn onto a canvas. */
const imagePixels = (img: Locator) =>
  img.evaluate((el: HTMLImageElement) => {
    const c = document.createElement('canvas');
    c.width = el.naturalWidth;
    c.height = el.naturalHeight;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(el, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    const out: number[][] = [];
    for (let i = 0; i < d.length; i += 4) out.push([d[i]!, d[i + 1]!, d[i + 2]!, d[i + 3]!]);
    return out;
  });

const INVERTED = COLOURS.map(([r, g, b, a]) => [255 - r!, 255 - g!, 255 - b!, a!]);

test('Photo Editor opens a PNG from Image Viewer, inverts it, saves it and exports it', async ({ page }) => {
  await boot(page);
  const hd = await importIntoHd(page, [{ name: 'colours.png', mimeType: 'image/png', buffer: coloursPng() }]);
  await item(hd, 'colours.png').dblclick();
  const viewer = win(page, 'image-viewer');
  await expect(viewer.getByRole('img', { name: 'colours.png' })).toBeVisible();

  await chooseMenu(page, 'File', 'Edit in Photo Editor');
  const editor = win(page, 'photo-editor');
  await expect(editor).toHaveAttribute('aria-label', 'colours.png');
  const canvas = editor.getByRole('img', { name: 'colours.png' });
  await expect(canvas).toBeVisible();
  await expect(editor.getByRole('status')).toHaveText('2 × 2');
  expect(await canvasPixels(canvas)).toEqual(COLOURS);

  await editor.getByRole('button', { name: 'Invert' }).click();
  await expect.poll(() => canvasPixels(canvas)).toEqual(INVERTED);
  await expect(editor.getByRole('slider', { name: 'Brightness' })).toHaveValue('0');

  await chooseMenu(page, 'File', 'Save');
  await expect(page.getByText('"colours.png" was saved.')).toBeVisible();

  // Export downloads the edited photo as a PNG.
  const download = page.waitForEvent('download');
  await chooseMenu(page, 'File', 'Export…');
  const file = await download;
  expect(file.suggestedFilename()).toBe('colours.png');
  const bytes = readFileSync(await file.path());
  expect([...bytes.subarray(0, 8)]).toEqual([...SIGNATURE]);

  // Closing asks nothing once saved.
  await editor.getByRole('button', { name: 'Close colours.png' }).click();
  await expect(editor).toHaveCount(0);

  // The saved file has the new pixels: Image Viewer reloads it, and Photo Editor opens it again inverted.
  const img = viewer.getByRole('img', { name: 'colours.png' });
  await expect.poll(() => imagePixels(img)).toEqual(INVERTED);
  await viewer.click();
  await chooseMenu(page, 'File', 'Edit in Photo Editor');
  const again = win(page, 'photo-editor').getByRole('img', { name: 'colours.png' });
  await expect(again).toBeVisible();
  await expect.poll(() => canvasPixels(again)).toEqual(INVERTED);
});

test('Photo Editor adjusts brightness with a slider and asks before closing unsaved work', async ({ page }) => {
  await boot(page);
  const hd = await importIntoHd(page, [{ name: 'colours.png', mimeType: 'image/png', buffer: coloursPng() }]);
  await item(hd, 'colours.png').dblclick();
  await expect(win(page, 'image-viewer').getByRole('img', { name: 'colours.png' })).toBeVisible();
  await chooseMenu(page, 'File', 'Edit in Photo Editor');
  const editor = win(page, 'photo-editor');
  const canvas = editor.getByRole('img', { name: 'colours.png' });
  await expect(canvas).toBeVisible();

  const slider = editor.getByRole('slider', { name: 'Brightness' });
  await slider.focus();
  await slider.press('End');
  await expect(slider).toHaveValue('100');
  await expect.poll(() => canvasPixels(canvas)).toEqual(COLOURS.map(() => [255, 255, 255, 255]));

  await editor.getByRole('button', { name: 'Close colours.png' }).click();
  await expect(page.getByRole('alertdialog')).toContainText('Close "colours.png" without saving?');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(editor).toBeVisible();
});

test('Photo Editor opens a photo from File > Open Photo…', async ({ page }) => {
  await boot(page);
  await importIntoHd(page, [{ name: 'colours.png', mimeType: 'image/png', buffer: coloursPng() }]);
  await chooseMenu(page, 'System', 'Photo Editor');
  const editor = win(page, 'photo-editor');
  const list = editor.getByRole('listbox', { name: 'Open a photo:' });
  await list.selectOption({ label: '/colours.png' });
  await editor.getByRole('button', { name: 'Open' }).click();
  await expect(editor.getByRole('img', { name: 'colours.png' })).toBeVisible();
});

test('an image whose header is over 4096 x 4096 is refused by Image Viewer and Photo Editor', async ({ page }) => {
  await boot(page);
  const hd = await importIntoHd(page, [{ name: 'huge.png', mimeType: 'image/png', buffer: hugePng() }]);
  await item(hd, 'huge.png').dblclick();
  const message = '"huge.png" is too big to open (5000 × 5000). The largest is 4096 × 4096.';
  const viewer = win(page, 'image-viewer');
  await expect(viewer.getByText(message)).toBeVisible();
  await expect(viewer.getByRole('img')).toHaveCount(0);

  await chooseMenu(page, 'File', 'Edit in Photo Editor');
  const editor = win(page, 'photo-editor');
  await expect(editor.getByText(message)).toBeVisible();
  await expect(editor.locator('canvas')).toHaveCount(0);
});
