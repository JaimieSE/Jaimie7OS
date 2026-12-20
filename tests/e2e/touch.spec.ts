import { devices, type CDPSession, type Page } from '@playwright/test';
import { boot, box, expect, icon, test, win } from './fixtures';

// Only Chromium is installed, so a Chromium phone: touch events, a coarse pointer, a 412px wide screen.
const { defaultBrowserType: _browser, ...pixel } = devices['Pixel 7'];
void _browser;
test.use(pixel);

/** Raw touch input through the DevTools protocol, for presses Playwright has no helper for. */
async function touch(page: Page) {
  const cdp: CDPSession = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, y: number) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  return {
    async longPress(x: number, y: number, ms = 800) {
      await send('touchStart', x, y);
      await page.waitForTimeout(ms);
      await send('touchEnd', x, y);
    },
    async drag(x: number, y: number, dx: number, dy: number, steps = 10) {
      await send('touchStart', x, y);
      for (let i = 1; i <= steps; i++) await send('touchMove', x + (dx * i) / steps, y + (dy * i) / steps);
      await send('touchEnd', x + dx, y + dy);
    },
  };
}

const contextMenu = (page: Page) => page.getByRole('menu', { name: 'Context menu' });

/** Boots to an empty desktop: a first visit may open a Welcome window, which is closed here. */
async function start(page: Page, input: 'tap' | 'click' = 'tap') {
  await boot(page);
  await win(page, 'welcome').waitFor({ timeout: 3000 }).catch(() => {});
  const windows = page.locator('section.s7-window');
  while ((await windows.count()) > 0) {
    const close = windows.first().locator('.s7-window__close');
    await (input === 'tap' ? close.tap() : close.click());
  }
}

test.describe('touch screens', () => {
  test('one tap on a desktop icon opens it, once', async ({ page }) => {
    await start(page);
    await icon(page, 'hd').tap();
    await expect(win(page, 'finder')).toHaveCount(1);
    await expect(win(page, 'finder')).toHaveAttribute('aria-label', 'Seven HD');
    await expect(icon(page, 'hd')).toHaveClass(/s7-desktop-icon--selected/);
  });

  test('one tap on a Finder item opens it', async ({ page }) => {
    await start(page);
    await icon(page, 'hd').tap();
    const hd = win(page, 'finder').first();
    await hd.getByRole('button', { name: 'Documents', exact: true }).tap();
    await expect(page.locator('section.s7-window[aria-label="Documents"]')).toBeVisible();
    await expect(win(page, 'finder')).toHaveCount(2);
  });

  test('a long press on the desktop shows the desktop menu', async ({ page }) => {
    await start(page);
    const t = await touch(page);
    await t.longPress(60, 400);
    await expect(contextMenu(page).getByRole('menuitem', { name: 'Clean Up Desktop' })).toBeVisible();
    await contextMenu(page).getByRole('menuitem', { name: 'About SEVEN OS' }).tap();
    await expect(win(page, 'about')).toBeVisible();
  });

  test('a long press on an icon shows its menu instead of opening it', async ({ page }) => {
    await start(page);
    const t = await touch(page);
    const b = await box(icon(page, 'hd'));
    await t.longPress(b.x + b.width / 2, b.y + 16);
    await expect(contextMenu(page).getByRole('menuitem', { name: 'Open' })).toBeVisible();
    await expect(win(page, 'finder')).toHaveCount(0);
    await contextMenu(page).getByRole('menuitem', { name: 'Open' }).tap();
    await expect(win(page, 'finder')).toHaveCount(1);
  });

  test('drags a window by its title bar and resizes it by the grow box', async ({ page }) => {
    await start(page);
    await icon(page, 'hd').tap();
    const finder = win(page, 'finder');
    await expect(finder).toBeVisible();
    // Move it down first, away from the menu bar's hit areas.
    const before = await box(finder);
    const bar = await box(finder.locator('header.s7-window__titlebar'));
    const t = await touch(page);
    await t.drag(bar.x + bar.width / 2, bar.y + bar.height - 6, -10, 150);
    const after = await box(finder);
    expect(after.y - before.y).toBeGreaterThan(130);
    expect(after.width).toBe(before.width);

    const grow = await box(finder.locator('.s7-window__grow'));
    await t.drag(grow.x + grow.width / 2, grow.y + grow.height / 2, -40, 60);
    const resized = await box(finder);
    expect(resized.height).toBeGreaterThan(after.height + 40);
    expect(resized.y).toBe(after.y);
  });

  test('touch targets are at least 32px', async ({ page }) => {
    await start(page);
    await icon(page, 'hd').tap();
    const finder = win(page, 'finder');
    await expect(finder).toBeVisible();

    // Menu bar titles stay in a 20px bar but take presses down to 32px.
    const titles = page.getByRole('menubar').locator('.s7-menubar__title');
    for (let i = 0; i < (await titles.count()); i++) {
      const title = titles.nth(i);
      const b = await box(title);
      expect(b.height).toBeLessThanOrEqual(20);
      const hit = await box(title.locator('.s7-hit'));
      expect(hit.height).toBeGreaterThanOrEqual(32);
      expect(hit.width).toBeGreaterThanOrEqual(32);
    }
    expect((await box(page.getByRole('navigation', { name: 'Menu bar' }))).height).toBe(20);

    expect((await box(finder.locator('header.s7-window__titlebar'))).height).toBeGreaterThanOrEqual(32);
    for (const sel of ['.s7-window__close .s7-hit', '.s7-window__zoom .s7-hit', '.s7-window__grow .s7-hit']) {
      const b = await box(finder.locator(sel));
      expect(Math.min(b.width, b.height), sel).toBeGreaterThanOrEqual(32);
    }
    for (const el of await page.locator('.s7-desktop-icon').all()) {
      const b = await box(el);
      expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(32);
    }
    for (const el of await finder.locator('.s7-finder__item').all()) {
      const b = await box(el);
      expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(32);
    }

    // A tap just below the File title opens File, and its rows are finger-sized.
    const file = await box(page.getByRole('menubar').getByRole('menuitem', { name: 'File', exact: true }));
    await page.touchscreen.tap(file.x + file.width / 2, 28);
    const menu = page.getByRole('menu', { name: 'File' });
    await expect(menu).toBeVisible();
    for (const item of await menu.locator('[role^="menuitem"]').all()) expect((await box(item)).height).toBeGreaterThanOrEqual(32);
  });

  test('moves an item by long press, Edit > Cut and Edit > Paste', async ({ page }) => {
    await start(page);
    await icon(page, 'hd').tap();
    const hd = win(page, 'finder').first();
    const system = hd.getByRole('button', { name: 'System Folder', exact: true });
    const b = await box(system);
    const t = await touch(page);
    await t.longPress(b.x + b.width / 2, b.y + 16);
    await expect(system).toHaveAttribute('aria-selected', 'true');
    await expect(win(page, 'finder')).toHaveCount(1);

    const choose = async (menu: string, item: RegExp) => {
      await page.getByRole('menubar').getByRole('menuitem', { name: menu, exact: true }).tap();
      const list = page.getByRole('menu', { name: menu });
      await list.getByRole('menuitem', { name: item }).tap();
      await expect(list).toBeHidden();
    };
    await choose('Edit', /^Cut/);
    await hd.getByRole('button', { name: 'Documents', exact: true }).tap();
    const docs = page.locator('section.s7-window[aria-label="Documents"]');
    await expect(docs).toBeVisible();
    await choose('Edit', /^Paste/);
    await expect(docs.getByRole('button', { name: 'System Folder', exact: true })).toBeVisible();
  });
});

test.describe('with a mouse', () => {
  test.use({ hasTouch: false, isMobile: false, viewport: { width: 1280, height: 800 } });

  test('nothing changes: hit areas are hidden, a click only selects', async ({ page }) => {
    await start(page, 'click');
    await expect(page.locator('.s7-hit').first()).toBeHidden();
    expect((await box(page.getByRole('menubar').getByRole('menuitem', { name: 'File', exact: true }))).height).toBe(19);
    await icon(page, 'hd').click();
    await expect(icon(page, 'hd')).toHaveClass(/s7-desktop-icon--selected/);
    await expect(win(page, 'finder')).toHaveCount(0);
    await icon(page, 'hd').dblclick();
    await expect(win(page, 'finder')).toHaveCount(1);
    expect((await box(win(page, 'finder').locator('header.s7-window__titlebar'))).height).toBe(19);
  });
});
