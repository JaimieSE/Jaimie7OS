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

/** A valid 2x2 black-and-white checkerboard PNG (8-bit greyscale). */
function tinyPng(): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(2, 0);
  ihdr.writeUInt32BE(2, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 0; // greyscale
  const raw = Buffer.from([0, 0x00, 0xff, 0, 0xff, 0x00]); // filter byte + 2 pixels per row
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** A silent 8 kHz mono 16-bit PCM WAV of `seconds` length. */
function silentWav(seconds: number): Buffer {
  const rate = 8000;
  const data = rate * seconds * 2;
  const b = Buffer.alloc(44 + data);
  b.write('RIFF', 0, 'ascii');
  b.writeUInt32LE(36 + data, 4);
  b.write('WAVE', 8, 'ascii');
  b.write('fmt ', 12, 'ascii');
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); // PCM
  b.writeUInt16LE(1, 22); // mono
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36, 'ascii');
  b.writeUInt32LE(data, 40);
  return b;
}

/** Opens Seven HD and imports `files` into it through File > Import…. */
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

/** Whether an <img> can load `url` (img-src allows blob:, unlike connect-src, so fetch() can't be used). */
const imageLoads = (page: Page, url: string) =>
  page.evaluate(
    (u) =>
      new Promise<boolean>((resolve) => {
        const img = new Image();
        img.onload = () => resolve(true);
        img.onerror = () => resolve(false);
        img.src = u;
      }),
    url,
  );

test('Image Viewer shows an imported PNG from a blob: URL and revokes it on close', async ({ page, guard }) => {
  await boot(page);
  const hd = await importIntoHd(page, [{ name: 'dots.png', mimeType: 'image/png', buffer: tinyPng() }]);
  await item(hd, 'dots.png').dblclick();

  const viewer = win(page, 'image-viewer');
  await expect(viewer).toHaveAttribute('aria-label', 'dots.png');
  const img = viewer.getByRole('img', { name: 'dots.png' });
  await expect(img).toBeVisible();
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(2);
  const src = (await img.getAttribute('src'))!;
  expect(src).toMatch(/^blob:/);
  expect(await imageLoads(page, src)).toBe(true);

  await chooseMenu(page, 'View', 'Actual Size');
  await expect(viewer.locator('.s7-imageviewer--actual')).toBeVisible();
  await chooseMenu(page, 'View', 'Fit in Window');
  await expect(viewer.locator('.s7-imageviewer--fit')).toBeVisible();

  await viewer.getByRole('button', { name: 'Close dots.png' }).click();
  await expect(viewer).toHaveCount(0);
  expect(await imageLoads(page, src)).toBe(false);
  // Chromium logs the probe's failed load of the revoked URL. That one error is expected; any other still fails the test.
  const probe = guard.errors.indexOf('console: Failed to load resource: net::ERR_FILE_NOT_FOUND');
  expect(probe).toBeGreaterThanOrEqual(0);
  guard.errors.splice(probe, 1);
});

test('Image Viewer refuses a text file named like an image', async ({ page }) => {
  await boot(page);
  const hd = await importIntoHd(page, [{ name: 'fake.png', mimeType: 'image/png', buffer: Buffer.from('not really a picture') }]);
  await item(hd, 'fake.png').dblclick();
  const viewer = win(page, 'image-viewer');
  await expect(viewer.getByText('"fake.png" isn\'t an image this application can open.')).toBeVisible();
  await expect(viewer.getByRole('img')).toHaveCount(0);
});

test('Music Player opens an imported WAV, shows its length and plays it', async ({ page }) => {
  await boot(page);
  const hd = await importIntoHd(page, [{ name: 'quiet.wav', mimeType: 'audio/wav', buffer: silentWav(2) }]);
  await item(hd, 'quiet.wav').dblclick();

  const player = win(page, 'music-player');
  await expect(player).toHaveAttribute('aria-label', 'quiet.wav');
  await expect(player.getByLabel('Total time')).toHaveText('0:02');
  const audio = player.locator('audio');
  expect(await audio.getAttribute('src')).toMatch(/^blob:/);
  expect(await audio.evaluate((a: HTMLAudioElement) => a.paused)).toBe(true);
  await expect(player.getByRole('slider', { name: 'Volume' })).toBeVisible();
  await expect(player.getByRole('slider', { name: 'Position' })).toBeEnabled();

  await player.getByRole('button', { name: 'Play' }).click();
  await expect(player.getByRole('button', { name: 'Pause' })).toBeVisible();
  expect(await audio.evaluate((a: HTMLAudioElement) => a.error)).toBeNull();
  await player.getByRole('button', { name: 'Pause' }).click();
  await expect(player.getByRole('button', { name: 'Play' })).toBeVisible();
  await player.getByRole('button', { name: 'Stop' }).click();
  await expect(player.getByLabel('Elapsed time')).toHaveText('0:00');
  await expect(player.getByText("This sound can't be played.")).toHaveCount(0);
});
