import { boot, box, chooseMenu, drag, expect, icon, openIcon, test, win } from './fixtures';

test.describe('desktop walkthrough', () => {
  test('loads with the menu bar and desktop icons', async ({ page }) => {
    await boot(page);
    await expect(page.getByRole('navigation', { name: 'Menu bar' })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'System' })).toBeVisible();
    for (const name of ['File', 'Edit', 'View', 'Special'])
      await expect(page.getByRole('menubar').getByRole('menuitem', { name, exact: true })).toBeVisible();
    for (const id of ['hd', 'control-panels', 'about', 'trash']) await expect(icon(page, id)).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: 'Welcome to SEVEN OS' })).toHaveCount(0);
  });

  test('opens Finder from the Seven HD icon and shows the sample items', async ({ page }) => {
    await boot(page);
    const finder = await openIcon(page, 'hd', 'finder');
    await expect(finder).toHaveAttribute('aria-label', 'Seven HD');
    await expect(finder).toHaveClass(/s7-window--active/);
    await expect(finder.getByText('4 items')).toBeVisible();
    const contents = finder.getByRole('list', { name: 'Seven HD contents' });
    for (const name of ['System Folder', 'Documents', 'Pictures', 'Trash']) await expect(contents.getByText(name, { exact: true })).toBeVisible();
  });

  test('opens Control Panels', async ({ page }) => {
    await boot(page);
    const panels = await openIcon(page, 'control-panels', 'control-panels');
    await expect(panels).toHaveAttribute('aria-label', 'Control Panels');
    await expect(panels.getByRole('radiogroup', { name: 'Desktop pattern' })).toBeVisible();
    await expect(panels.getByRole('radiogroup', { name: 'Menu blinking' })).toBeVisible();
    await expect(panels.getByLabel('Play alert sounds')).toBeChecked();
    await expect(panels.getByLabel('Gray')).toBeChecked();
  });

  test('switches between windows by clicking the inactive one', async ({ page }) => {
    await boot(page);
    const finder = await openIcon(page, 'hd', 'finder');
    const panels = await openIcon(page, 'control-panels', 'control-panels');
    await expect(panels).toHaveClass(/s7-window--active/);
    await expect(finder).not.toHaveClass(/s7-window--active/);

    await finder.locator('header.s7-window__titlebar').click();
    await expect(finder).toHaveClass(/s7-window--active/);
    await expect(panels).not.toHaveClass(/s7-window--active/);
    await expect(page.getByLabel('Active application')).toHaveText('Finder');

    await panels.locator('.s7-window__content').click({ position: { x: 300, y: 300 } });
    await expect(panels).toHaveClass(/s7-window--active/);
    await expect(page.getByLabel('Active application')).toHaveText('Control Panels');
  });

  test('drags a window by its title bar', async ({ page }) => {
    await boot(page);
    const finder = await openIcon(page, 'hd', 'finder');
    const before = await box(finder);
    await drag(page, finder.locator('header.s7-window__titlebar'), 150, 120);
    const after = await box(finder);
    expect(after.x - before.x).toBeCloseTo(150, 0);
    expect(after.y - before.y).toBeCloseTo(120, 0);
    expect(after.width).toBe(before.width);
    expect(after.height).toBe(before.height);
  });

  test('resizes a window with the grow box', async ({ page }) => {
    await boot(page);
    const finder = await openIcon(page, 'hd', 'finder');
    const before = await box(finder);
    await drag(page, finder.locator('.s7-window__grow'), 100, 60);
    const after = await box(finder);
    expect(after.width - before.width).toBeCloseTo(100, 0);
    expect(after.height - before.height).toBeCloseTo(60, 0);
    expect(after.x).toBe(before.x);
    expect(after.y).toBe(before.y);
  });

  test('closes a window with the close box', async ({ page }) => {
    await boot(page);
    const finder = await openIcon(page, 'hd', 'finder');
    await finder.getByRole('button', { name: 'Close Seven HD' }).click();
    await expect(win(page, 'finder')).toHaveCount(0);
  });

  test('changes the desktop pattern, and it persists after a reload', async ({ page }) => {
    await boot(page);
    const desktop = page.locator('main.s7-desktop');
    const gray = await desktop.evaluate((el) => (el as HTMLElement).style.backgroundImage);
    expect(gray).toContain('data:image/svg+xml');

    const panels = await openIcon(page, 'control-panels', 'control-panels');
    await panels.locator('label.s7-pattern', { hasText: 'Bricks' }).click();
    await expect(panels.getByLabel('Bricks')).toBeChecked();
    await expect.poll(() => desktop.evaluate((el) => (el as HTMLElement).style.backgroundImage)).not.toBe(gray);
    const bricks = await desktop.evaluate((el) => (el as HTMLElement).style.backgroundImage);

    // Saving to IndexedDB is asynchronous; give the write a moment to commit before reloading.
    await page.waitForTimeout(300);
    await page.reload();
    await expect(page.getByText('Welcome to SEVEN OS')).toBeHidden();
    await expect(desktop).toBeVisible();
    await expect.poll(() => desktop.evaluate((el) => (el as HTMLElement).style.backgroundImage)).toBe(bricks);
    const reopened = await openIcon(page, 'control-panels', 'control-panels');
    await expect(reopened.getByLabel('Bricks')).toBeChecked();
  });

  test('a dragged desktop icon keeps its place after a reload', async ({ page }) => {
    await boot(page);
    const hd = icon(page, 'hd');
    const before = await box(hd);
    await drag(page, hd, -600, 250);
    const moved = await box(hd);
    // Dropped icons snap to an 80px grid, so allow for that.
    expect(Math.abs(moved.x - (before.x - 600))).toBeLessThanOrEqual(40);
    expect(Math.abs(moved.y - (before.y + 250))).toBeLessThanOrEqual(40);

    await page.waitForTimeout(300);
    await page.reload();
    await expect(page.getByText('Welcome to SEVEN OS')).toBeHidden();
    await expect(hd).toBeVisible();
    const after = await box(hd);
    expect(after.x).toBe(moved.x);
    expect(after.y).toBe(moved.y);
    // The other icons stay where they were.
    await expect(icon(page, 'control-panels')).toBeVisible();
  });
});

test.describe('failure scenarios', () => {
  test('a window dragged far off screen keeps its title bar reachable', async ({ page }) => {
    await boot(page);
    const vp = page.viewportSize()!;
    const finder = await openIcon(page, 'hd', 'finder');
    const bar = finder.locator('header.s7-window__titlebar');

    await drag(page, bar, -3000, -3000);
    let b = await box(finder);
    expect(b.y).toBeGreaterThanOrEqual(20);
    expect(b.x + b.width).toBeGreaterThan(0);
    await expect(bar).toBeInViewport();

    await drag(page, bar, 5000, 5000, { x: 30, y: 8 });
    b = await box(finder);
    expect(b.x).toBeLessThan(vp.width);
    expect(b.y).toBeLessThan(vp.height);
    expect(b.y).toBeGreaterThanOrEqual(20);
    await expect(bar).toBeInViewport();

    // It can still be dragged back.
    await drag(page, bar, -400, -300, { x: 30, y: 8 });
    b = await box(finder);
    expect(b.x).toBeLessThan(vp.width - 300);
  });

  test('resizing below the minimum stops at the minimum', async ({ page }) => {
    await boot(page);
    const finder = await openIcon(page, 'hd', 'finder');
    await drag(page, finder.locator('.s7-window__grow'), -1000, -1000);
    const b = await box(finder);
    // Finder's manifest: minWidth 220, minHeight 140.
    expect(b.width).toBe(220);
    expect(b.height).toBe(140);
  });

  test('Special > Shut Down shows the safe-to-close screen, and Restart returns to the desktop', async ({ page }) => {
    await boot(page);
    await openIcon(page, 'hd', 'finder');
    await chooseMenu(page, 'Special', 'Shut Down');
    await expect(page.getByText("It's now safe to close this tab.")).toBeVisible();
    await expect(page.locator('main.s7-desktop')).toHaveCount(0);

    await page.getByRole('button', { name: 'Restart' }).click();
    await expect(page.locator('main.s7-desktop')).toBeVisible();
    await expect(icon(page, 'hd')).toBeVisible();
    await expect(page.locator('section.s7-window')).toHaveCount(0);
  });

  test('Special > Restart asks first, then comes back to the desktop', async ({ page }) => {
    await boot(page);
    await openIcon(page, 'hd', 'finder');
    await chooseMenu(page, 'Special', 'Restart');
    const alert = page.getByRole('alertdialog', { name: 'Restart SEVEN OS?' });
    await expect(alert).toBeVisible();
    await alert.getByRole('button', { name: 'Restart' }).click();
    await expect(page.locator('main.s7-desktop')).toBeVisible();
    await expect(icon(page, 'hd')).toBeVisible();
    await expect(page.locator('section.s7-window')).toHaveCount(0);
  });

  test('Option+W closes the active window', async ({ page }) => {
    await boot(page);
    const finder = await openIcon(page, 'hd', 'finder');
    const panels = await openIcon(page, 'control-panels', 'control-panels');
    await page.keyboard.press('Alt+KeyW');
    await expect(panels).toHaveCount(0);
    await expect(finder).toHaveClass(/s7-window--active/);
    await page.keyboard.press('Alt+KeyW');
    await expect(page.locator('section.s7-window')).toHaveCount(0);
  });
});
