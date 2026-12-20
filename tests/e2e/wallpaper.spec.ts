import type { Page } from '@playwright/test';
import { boot, expect, openIcon, test, win } from './fixtures';

const desktop = (page: Page) => page.locator('main.s7-desktop');
const backgroundOf = (page: Page) => desktop(page).evaluate((el) => getComputedStyle(el).backgroundImage);

async function turnOn(page: Page, on = true) {
  const panels = win(page, 'control-panels');
  if (!(await panels.isVisible())) await openIcon(page, 'control-panels', 'control-panels');
  const box = panels.getByLabel('Wallpaper changes with the time of day');
  if (on) {
    await box.check();
    // Chrome cross-fades the background while the fade runs; wait for the finished picture.
    await expect.poll(() => backgroundOf(page)).toMatch(/^url\("data:image\/svg\+xml,%3Csvg%20xmlns%3D'http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg'%20width%3D'100%25'/);
  } else await box.uncheck();
}

test.describe('time-of-day wallpaper', () => {
  test('replaces the pattern when on and restores it when off', async ({ page }) => {
    await boot(page);
    const pattern = await backgroundOf(page);
    await turnOn(page);
    await expect(desktop(page)).toHaveClass(/s7-desktop--wallpaper/);
    const wallpaper = await backgroundOf(page);
    expect(wallpaper).not.toBe(pattern);
    expect(wallpaper).toMatch(/^url\("data:image\/svg\+xml,/);
    await expect(desktop(page)).toHaveCSS('background-size', '100% 100%');

    await turnOn(page, false);
    await expect(desktop(page)).toHaveCSS('background-image', pattern);
    await expect(desktop(page)).not.toHaveClass(/s7-desktop--wallpaper/);
  });

  test('stays on after a reload', async ({ page }) => {
    await boot(page);
    await turnOn(page);
    const wallpaper = await backgroundOf(page);
    await page.reload();
    await expect(page.getByText('Welcome to SEVEN OS')).toBeHidden();
    await expect(desktop(page)).toHaveClass(/s7-desktop--wallpaper/);
    expect(await backgroundOf(page)).toBe(wallpaper);
  });

  test('looks different at noon and at midnight, and follows the clock', async ({ page }) => {
    await page.clock.install({ time: new Date(2026, 11, 20, 12, 0, 0) });
    await boot(page);
    await turnOn(page);
    const noon = await backgroundOf(page);

    await page.clock.setSystemTime(new Date(2026, 11, 21, 0, 0, 0));
    await page.clock.runFor(60_000);
    await expect.poll(async () => {
      const now = await backgroundOf(page);
      return now !== noon && now.startsWith('url("data:image/svg+xml,');
    }).toBe(true);
  });

  test('fades only when motion is allowed', async ({ page }) => {
    await boot(page);
    await turnOn(page);
    await expect(desktop(page)).toHaveCSS('transition-duration', '2s');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(desktop(page)).toHaveCSS('transition-duration', '0s');
    await expect(desktop(page)).not.toHaveClass(/s7-desktop--wallpaper-fade/);
    await expect(desktop(page)).toHaveClass(/s7-desktop--wallpaper/);
  });

  test('desktop icons still open with the wallpaper on', async ({ page }) => {
    await boot(page);
    await turnOn(page);
    await openIcon(page, 'hd', 'finder');
  });
});
