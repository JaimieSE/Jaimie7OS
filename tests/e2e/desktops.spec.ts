import type { Locator, Page } from '@playwright/test';
import { boot, box, chooseMenu, drag, expect, openIcon, test, win } from './fixtures';

const titleBar = (w: Locator) => w.locator('header.s7-window__titlebar');
const indicator = (page: Page) => page.getByRole('navigation', { name: 'Menu bar' }).getByRole('status').filter({ hasText: /^Desktop \d$/ });

/** Chooses Special > Desktop n (a checked item, so not found by chooseMenu's text match). */
async function showDesktop(page: Page, n: number) {
  await page.getByRole('menubar').getByRole('menuitem', { name: 'Special', exact: true }).click();
  const list = page.getByRole('menu', { name: 'Special' });
  await list.getByRole('menuitemcheckbox', { name: `Desktop ${n}`, exact: true }).click();
  await expect(list).toBeHidden();
  await expect(indicator(page)).toHaveText(`Desktop ${n}`);
}

/** The title bar is below the menu bar and on screen, and at least 40px of the window is on screen. */
async function expectReachable(page: Page, w: Locator) {
  const vp = page.viewportSize()!;
  const t = await box(titleBar(w));
  expect(t.y).toBeGreaterThanOrEqual(20);
  expect(t.y + t.height).toBeLessThanOrEqual(vp.height);
  const b = await box(w);
  expect(Math.min(b.x + b.width, vp.width) - Math.max(b.x, 0)).toBeGreaterThanOrEqual(40);
}

test.describe('window snapping', () => {
  test('dragging a window to the left edge fills the left half', async ({ page }) => {
    await boot(page);
    const finder = await openIcon(page, 'hd', 'finder');
    const t = await box(titleBar(finder));
    await drag(page, titleBar(finder), -(t.x + t.width / 2), 0);
    await expect(page.locator('.s7-snap-preview')).toHaveCount(0);
    expect(await box(finder)).toEqual({ x: 0, y: 20, width: 640, height: 780 });
  });

  test('shows a dotted outline while the pointer is at the edge', async ({ page }) => {
    await boot(page);
    const finder = await openIcon(page, 'hd', 'finder');
    const t = await box(titleBar(finder));
    await page.mouse.move(t.x + t.width / 2, t.y + t.height / 2);
    await page.mouse.down();
    await page.mouse.move(1279, t.y + 100, { steps: 10 });
    const preview = page.locator('.s7-snap-preview');
    await expect(preview).toBeVisible();
    expect(await box(preview)).toEqual({ x: 640, y: 20, width: 640, height: 780 });
    await page.mouse.up();
    await expect(preview).toHaveCount(0);
    expect(await box(finder)).toEqual({ x: 640, y: 20, width: 640, height: 780 });
  });

  test('snaps with the Special menu', async ({ page }) => {
    await boot(page);
    const finder = await openIcon(page, 'hd', 'finder');
    await chooseMenu(page, 'Special', 'Snap Window Right');
    expect(await box(finder)).toEqual({ x: 640, y: 20, width: 640, height: 780 });
    await chooseMenu(page, 'Special', 'Snap Window Left');
    expect(await box(finder)).toEqual({ x: 0, y: 20, width: 640, height: 780 });
  });
});

test.describe('desktops', () => {
  test('switching to Desktop 2 hides the window; Desktop 1 shows it again', async ({ page }) => {
    await boot(page);
    await expect(indicator(page)).toHaveText('Desktop 1');
    const finder = await openIcon(page, 'hd', 'finder');
    await showDesktop(page, 2);
    await expect(finder).toHaveCount(0);
    await expect(page.locator('[data-icon-id="hd"]')).toBeVisible();
    await showDesktop(page, 1);
    await expect(finder).toBeVisible();
    await expect(finder).toHaveClass(/s7-window--active/);
  });

  test('moves a window to Desktop 3', async ({ page }) => {
    await boot(page);
    const finder = await openIcon(page, 'hd', 'finder');
    await chooseMenu(page, 'Special', 'Move Window to Desktop 2');
    await expect(finder).toHaveCount(0);
    await expect(indicator(page)).toHaveText('Desktop 1');
    await showDesktop(page, 2);
    await expect(finder).toBeVisible();
    await chooseMenu(page, 'Special', 'Move Window to Desktop 3');
    await expect(finder).toHaveCount(0);
    await showDesktop(page, 3);
    await expect(finder).toBeVisible();
  });

  test('opening a single-instance app from another desktop goes to its desktop', async ({ page }) => {
    await boot(page);
    await openIcon(page, 'control-panels', 'control-panels');
    await showDesktop(page, 4);
    await page.locator('[data-icon-id="control-panels"]').dblclick();
    await expect(indicator(page)).toHaveText('Desktop 1');
    await expect(win(page, 'control-panels')).toHaveCount(1);
    await expect(win(page, 'control-panels')).toHaveClass(/s7-window--active/);
  });
});

test.describe('on a 390px-wide screen', () => {
  test.use({ viewport: { width: 390, height: 700 } });

  test('title bars stay reachable after snapping and switching', async ({ page }) => {
    await boot(page);
    await expect(indicator(page)).toBeInViewport();
    const finder = await openIcon(page, 'hd', 'finder');

    await chooseMenu(page, 'Special', 'Snap Window Left');
    await expectReachable(page, finder);
    await chooseMenu(page, 'Special', 'Snap Window Right');
    await expectReachable(page, finder);

    const t = await box(titleBar(finder));
    await drag(page, titleBar(finder), 389 - (t.x + t.width / 2), 0);
    await expectReachable(page, finder);
    await drag(page, titleBar(finder), -1000, 900);
    await expectReachable(page, finder);

    await chooseMenu(page, 'Special', 'Move Window to Desktop 2');
    await showDesktop(page, 2);
    await expectReachable(page, finder);
    await showDesktop(page, 1);
    await showDesktop(page, 2);
    await expectReachable(page, finder);
  });

  test('a window left off to the side on a wide screen is pulled back when its desktop is shown', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await boot(page);
    const finder = await openIcon(page, 'hd', 'finder');
    await drag(page, titleBar(finder), 700, 300);
    await showDesktop(page, 2);
    await page.setViewportSize({ width: 390, height: 600 });
    await showDesktop(page, 1);
    await expectReachable(page, finder);
  });
});
