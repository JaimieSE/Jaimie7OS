import type { Locator, Page } from '@playwright/test';
import { boot, expect, openIcon, test, win } from './fixtures';

// These tests use the portfolio the site ships (public/portfolio/); other specs start without it.
test.use({ portfolio: true });

const finderAt = (page: Page, name: string) => page.locator(`section.s7-window[data-app-id="finder"][aria-label="${name}"]`);
const item = (w: Locator, name: string) => w.locator('[data-item-id]').filter({ has: w.page().getByText(name, { exact: true }) });

async function openFolder(page: Page, from: Locator, name: string) {
  await item(from, name).dblclick();
  const w = finderAt(page, name);
  await expect(w).toBeVisible();
  return w;
}

/** Opens Seven HD and waits for the Portfolio folder to be copied in. */
async function waitForPortfolio(page: Page) {
  await openIcon(page, 'hd', 'finder');
  // After a reload the windows left open come back, so there may be two: use the newest.
  const hd = finderAt(page, 'Seven HD').last();
  await expect(item(hd, 'Portfolio')).toBeVisible({ timeout: 20_000 });
  return hd;
}

test('a first visit opens Welcome, with links that are only shown, never fetched', async ({ page }) => {
  await boot(page);
  const welcome = win(page, 'welcome');
  await expect(welcome).toBeVisible();
  await expect(welcome.getByRole('heading', { name: 'Jaimie Ngu' })).toBeVisible();
  await expect(welcome.getByText('I wire robots together, then make them think.')).toBeVisible();
  // The photo is a same-origin build file and loads under the CSP.
  const photo = welcome.getByRole('img', { name: 'Jaimie Ngu' });
  await expect(photo).toBeVisible();
  await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  const links = welcome.getByRole('link');
  expect(await links.count()).toBeGreaterThanOrEqual(5);
  for (const link of await links.all()) {
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(await link.getAttribute('href')).toMatch(/^(https:\/\/|mailto:)/);
  }
  await expect(welcome.getByRole('link', { name: 'Simple view' })).toHaveAttribute('href', 'https://jaimiese.github.io/JaimiePort/');
  // The guard fixture fails the test if anything outside the app's origin was requested.
});

test('the Portfolio folder has the projects; a Read Me opens in Text Editor and a picture in Image Viewer', async ({ page }) => {
  await boot(page);
  await waitForPortfolio(page);
  await win(page, 'welcome').getByRole('button', { name: 'Open Portfolio Folder' }).click();
  const portfolio = finderAt(page, 'Portfolio');
  await expect(portfolio).toBeVisible();
  for (const name of ['Projects', 'Travel', 'About Me.txt', 'Skills.txt', 'Experience.txt', 'Awards and Travel.txt', 'Contact.txt']) {
    await expect(item(portfolio, name)).toBeVisible();
  }
  const projects = await openFolder(page, portfolio, 'Projects');
  for (const name of ['DalLegs', 'The Hive', 'Lite3 Autonomous Rescue Robot', 'PDFbot']) await expect(item(projects, name)).toBeVisible();
  const lite3 = await openFolder(page, projects, 'Lite3 Autonomous Rescue Robot');

  await item(lite3, 'Read Me.txt').dblclick();
  const editor = page.locator('section.s7-window[data-app-id="text-editor"][aria-label="Read Me.txt"]');
  await expect(editor).toBeVisible();
  await expect(editor.getByRole('textbox', { name: 'Read Me.txt' })).toHaveValue(/^Lite3 Autonomous Rescue Robot\n/);
  await editor.getByRole('button', { name: 'Close Read Me.txt' }).click();
  await expect(editor).toBeHidden();

  await item(lite3, 'dashboard-compare-runs.png').dblclick();
  const viewer = win(page, 'image-viewer');
  await expect(viewer).toBeVisible();
  const image = viewer.getByRole('img');
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1200);
});

test('the next visit opens neither Welcome nor a second copy', async ({ page }) => {
  await boot(page);
  await expect(win(page, 'welcome')).toBeVisible();
  await waitForPortfolio(page);

  const manifest = page.waitForResponse((r) => r.url().endsWith('/portfolio/manifest.json'));
  await page.reload();
  await expect(page.locator('main.s7-desktop')).toBeVisible();
  await manifest;
  // Start-up reads two stored flags after the list arrives; give it time to (not) act.
  await page.waitForTimeout(1000);
  await expect(win(page, 'welcome')).toHaveCount(0);
  const hd = await waitForPortfolio(page);
  await expect(item(hd, 'Portfolio 2')).toHaveCount(0);

  // The desktop icon still opens it.
  await openIcon(page, 'welcome', 'welcome');
});

test('Restore Portfolio adds a fresh copy beside the visitor\'s', async ({ page }) => {
  await boot(page);
  const hd = await waitForPortfolio(page);
  await win(page, 'welcome').getByRole('button', { name: 'Restore Portfolio' }).click();
  await expect(finderAt(page, 'Portfolio 2')).toBeVisible({ timeout: 20_000 });
  await expect(item(hd, 'Portfolio 2')).toBeVisible();
  await expect(item(hd, 'Portfolio')).toBeVisible();
});

test.describe('on a phone-sized screen', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('Welcome fits the screen', async ({ page }) => {
    await boot(page);
    const welcome = win(page, 'welcome');
    await expect(welcome).toBeVisible();
    const b = (await welcome.boundingBox())!;
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width).toBeLessThanOrEqual(390);
    await expect(welcome.getByRole('button', { name: 'Open Portfolio Folder' })).toBeVisible();
  });
});
