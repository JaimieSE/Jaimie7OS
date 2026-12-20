import type { Locator, Page } from '@playwright/test';
import { boot, chooseMenu, expect, openIcon, test, win } from './fixtures';

type Upload = { name: string; mimeType: string; buffer: Buffer };

/**
 * A one-frame 16x16 black VP9 video in an MP4 container (801 bytes). VP9 rather than H.264 because the
 * Chromium that Playwright runs has no proprietary codecs. Made with:
 * ffmpeg -f lavfi -i color=c=black:s=16x16:r=1:d=1 -c:v libvpx-vp9 -crf 63 -b:v 0 -frames:v 1
 *   -map_metadata -1 -fflags +bitexact -flags:v +bitexact -movflags +faststart tiny.mp4
 */
const TINY_MP4 = Buffer.from(
  'AAAAHGZ0eXBpc29tAAACAGlzb21pc28ybXA0MQAAAtptb292AAAAbG12aGQAAAAAAAAAAAAAAAAAAAPoAAAD6AABAAABAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAAACKXRyYWsAAABcdGtoZAAAAAMAAAAAAAAAAAAAAAEAAAAAAAAD6AAAAAAAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAEAAAAAAEAAAABAAAAAAACRlZHRzAAAAHGVsc3QAAAAAAAAAAQAAA+gAAAAAAAEAAAAAAaFtZGlhAAAAIG1kaGQAAAAAAAAAAAAAAAAAAEAAAABAAFXEAAAAAAAtaGRscgAAAAAAAAAAdmlkZQAAAAAAAAAAAAAAAFZpZGVvSGFuZGxlcgAAAAFMbWluZgAAABR2bWhkAAAAAQAAAAAAAAAAAAAAJGRpbmYAAAAcZHJlZgAAAAAAAAABAAAADHVybCAAAAABAAABDHN0YmwAAACoc3RzZAAAAAAAAAABAAAAmHZwMDkAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAAAEAAQAEgAAABIAAAAAAAAAAEPTGF2YyBsaWJ2cHgtdnA5AAAAAAAAAAAAAAAAAAAAAAAY//8AAAAUdnBjQwEAAAAACoICAgIAAAAAAApmaWVsAQAAAAAQcGFzcAAAAAEAAAABAAAAFGJ0cnQAAAAAAAAA2AAAANgAAAAYc3R0cwAAAAAAAAABAAAAAQAAQAAAAAAcc3RzYwAAAAAAAAABAAAAAQAAAAEAAAABAAAAFHN0c3oAAAAAAAAAGwAAAAEAAAAUc3RjbwAAAAAAAAABAAADBgAAAD11ZHRhAAAANW1ldGEAAAAAAAAAIWhkbHIAAAAAAAAAAG1kaXJhcHBsAAAAAAAAAAAAAAAACGlsc3QAAAAIZnJlZQAAACNtZGF0gkmDQgAA8AD2ADgkHBlwAAAwYAAAEL/8bIAA',
  'base64',
);

const item = (w: Locator, name: string) => w.locator('[data-item-id]').filter({ has: w.page().getByText(name, { exact: true }) });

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

test('Video Player opens an imported MP4 from a blob: URL with native controls', async ({ page }) => {
  await boot(page);
  const hd = await importIntoHd(page, [{ name: 'tiny.mp4', mimeType: 'video/mp4', buffer: TINY_MP4 }]);
  await item(hd, 'tiny.mp4').dblclick();

  const player = win(page, 'video-player');
  await expect(player).toHaveAttribute('aria-label', 'tiny.mp4');
  const video = player.getByLabel('tiny.mp4', { exact: true }).and(player.locator('video'));
  await expect(video).toBeVisible();
  expect(await video.getAttribute('src')).toMatch(/^blob:/);
  expect(await video.evaluate((v: HTMLVideoElement) => v.controls && v.paused && !v.autoplay)).toBe(true);
  // The browser reads the stream's header: the frame size proves the blob URL is a playable video.
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.videoWidth)).toBe(16);
  expect(await video.evaluate((v: HTMLVideoElement) => v.error)).toBeNull();
  await expect(player.getByText("This video can't be played.")).toHaveCount(0);

  await player.getByRole('button', { name: 'Close tiny.mp4' }).click();
  await expect(player).toHaveCount(0);
});

test('Video Player refuses a text file named like a video', async ({ page }) => {
  await boot(page);
  const hd = await importIntoHd(page, [{ name: 'fake.mp4', mimeType: 'video/mp4', buffer: Buffer.from('not really a film') }]);
  await item(hd, 'fake.mp4').dblclick();
  const player = win(page, 'video-player');
  await expect(player.getByText('"fake.mp4" isn\'t a video this application can open.')).toBeVisible();
  await expect(player.locator('video')).toHaveCount(0);
});
