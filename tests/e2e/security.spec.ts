import { boot, box, chooseMenu, drag, expect, icon, openIcon, ORIGIN, test, win } from './fixtures';

test('the page is served with a Content-Security-Policy header', async ({ page }) => {
  const response = await boot(page);
  expect(response?.status()).toBe(200);
  const csp = response?.headers()['content-security-policy'];
  expect(csp).toBeTruthy();
  expect(csp).toContain("default-src 'self'");
  expect(csp).toContain("script-src 'self'");
  expect(csp).toContain("connect-src 'self'");
  // Phase 3: Image Viewer and Music Player show files through blob: URLs. Nothing broader is allowed.
  expect(csp).toContain("img-src 'self' data: blob:;");
  expect(csp).toContain("media-src 'self' blob:;");
  expect(csp).not.toContain('unsafe-inline');
  expect(csp).not.toContain('unsafe-eval');
  expect(csp).not.toMatch(/(^|[\s:])\*/);
  expect(csp).not.toMatch(/https?:/);
  for (const directive of csp!.split(';').map((d) => d.trim())) {
    if (directive.startsWith('img-src')) expect(directive).toBe("img-src 'self' data: blob:");
    else if (directive.startsWith('media-src')) expect(directive).toBe("media-src 'self' blob:");
    else expect(directive, directive).not.toContain('blob:');
  }
});

test('a full session logs no errors and makes no external requests', async ({ page, guard }) => {
  await boot(page);
  const finder = await openIcon(page, 'hd', 'finder');
  await chooseMenu(page, 'View', 'by Name');
  await expect(finder.getByRole('table', { name: 'Seven HD contents' })).toBeVisible();
  await finder.getByText('Documents').dblclick();
  await expect(page.locator('section[aria-label="Documents"]')).toBeVisible();

  const panels = await openIcon(page, 'control-panels', 'control-panels');
  await panels.locator('label.s7-pattern', { hasText: 'Weave' }).click();
  await panels.getByLabel('Off').check();
  await panels.getByLabel('Play alert sounds').uncheck();
  await drag(page, panels.locator('header.s7-window__titlebar'), 200, 40);
  await drag(page, icon(page, 'trash'), -300, -100);
  await chooseMenu(page, 'System', 'About SEVEN OS');
  await expect(win(page, 'about')).toBeVisible();
  expect((await box(win(page, 'about'))).width).toBeGreaterThan(0);

  await page.reload();
  await expect(page.locator('main.s7-desktop')).toBeVisible();

  // The guard fixture asserts these again at teardown; checked here too so this test reads on its own.
  expect(guard.errors).toEqual([]);
  expect(guard.requests.length).toBeGreaterThan(0);
  for (const url of guard.requests) expect(url.startsWith(`${ORIGIN}/`) || url.startsWith(`blob:${ORIGIN}/`) || url.startsWith('data:'), url).toBe(true);
});

test.describe('mobile viewport', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('loads and opens About without errors', async ({ page }) => {
    await boot(page);
    await expect(page.getByRole('navigation', { name: 'Menu bar' })).toBeVisible();
    const about = await openIcon(page, 'about', 'about');
    await expect(about.getByText('Version 0.1.0')).toBeVisible();
    await expect(about.locator('header.s7-window__titlebar')).toBeInViewport();
    const box = (await about.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390 + 1); // +1 for the 1px window shadow
    await about.getByRole('button', { name: 'Close About SEVEN OS' }).click();
    await expect(about).toHaveCount(0);
  });
});
