import type { Page } from '@playwright/test';
import { boot, expect, openIcon, test, win } from './fixtures';

// The Tour and the project cards open files from the portfolio the site ships.
test.use({ portfolio: true });

const editor = (page: Page) => page.locator('section.s7-window[data-app-id="text-editor"]');

/** Waits for the Portfolio folder to be copied into Seven HD. */
async function waitForPortfolio(page: Page) {
  const hd = await openIcon(page, 'hd', 'finder');
  await expect(hd.locator('[data-item-id]').filter({ hasText: /^Portfolio$/ })).toBeVisible({ timeout: 20_000 });
  await hd.getByRole('button', { name: 'Close Seven HD' }).click();
}

test('the tour steps through my work, opening and closing real windows', async ({ page }) => {
  await boot(page);
  await waitForPortfolio(page);
  await win(page, 'welcome').getByRole('button', { name: 'Take the Tour' }).click();
  const tour = win(page, 'tour');
  await expect(tour).toBeVisible();
  await expect(tour.getByText('Step 1 of 6')).toBeVisible();
  const next = tour.getByRole('button', { name: 'Next' });
  await expect(next).toBeFocused();

  // Step 2: the featured project's Read Me and video.
  await next.click();
  await expect(tour.getByRole('heading', { name: 'Lite3 Autonomous Rescue Robot' })).toBeVisible();
  await expect(editor(page).getByRole('textbox', { name: 'Read Me.txt' })).toHaveValue(/^Lite3 Autonomous Rescue Robot\n/);
  await expect(win(page, 'video-player')).toBeVisible();
  // Once the Read Me has loaded, the Tour is back in front with Next focused, so Return goes on.
  await expect(next).toBeFocused();
  await page.keyboard.press('Enter');

  // Step 3: the next project; step 2's windows are gone.
  await expect(tour.getByText('Step 3 of 6')).toBeVisible();
  await expect(win(page, 'video-player')).toHaveCount(0);
  await expect(editor(page)).toHaveCount(1);
  await expect(editor(page).getByRole('textbox')).toHaveValue(/^DalLegs\n/);
  await expect(win(page, 'image-viewer')).toBeVisible();

  await tour.getByRole('button', { name: 'Back' }).click();
  await expect(tour.getByText('Step 2 of 6')).toBeVisible();
  await expect(win(page, 'image-viewer')).toHaveCount(0);
  await expect(win(page, 'video-player')).toBeVisible();

  await next.click();
  await next.click();
  await expect(tour.getByRole('heading', { name: 'About me' })).toBeVisible();
  await expect(editor(page)).toHaveCount(3);

  await next.click();
  await expect(page.locator('section.s7-window[data-app-id="finder"][aria-label="Portfolio"]')).toBeVisible();
  await expect(editor(page)).toHaveCount(0);

  await next.click();
  await expect(tour.getByText('Step 6 of 6')).toBeVisible();
  await expect(tour.getByRole('link', { name: 'Simple view' })).toHaveAttribute('href', 'https://jaimiese.github.io/JaimiePort/');
  await expect(win(page, 'finder')).toHaveCount(0);
  await tour.getByRole('button', { name: 'Done' }).click();
  await expect(tour).toHaveCount(0);
});

test('a project card opens its Read Me and picture', async ({ page }) => {
  await boot(page);
  await waitForPortfolio(page);
  await win(page, 'welcome').getByRole('button', { name: 'The Hive' }).click();
  await expect(editor(page).getByRole('textbox', { name: 'Read Me.txt' })).toHaveValue(/^The Hive\n/);
  const viewer = win(page, 'image-viewer');
  await expect(viewer).toBeVisible();
  await expect.poll(() => viewer.getByRole('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
});

test('the Tour opens from its desktop icon, at the bottom right', async ({ page }) => {
  await boot(page);
  const tour = await openIcon(page, 'tour', 'tour');
  const b = (await tour.boundingBox())!;
  const vp = page.viewportSize()!;
  expect(b.x + b.width).toBeGreaterThan(vp.width / 2);
  expect(b.y + b.height).toBeLessThanOrEqual(vp.height);
  expect(b.y).toBeGreaterThan(vp.height / 2 - 100);
});
