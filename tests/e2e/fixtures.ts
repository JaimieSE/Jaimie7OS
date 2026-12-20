import { test as base, expect, type BrowserContext, type Locator, type Page } from '@playwright/test';

export const ORIGIN = `http://localhost:${process.env.E2E_PORT ?? 4173}`;
/** The path the site is served under (see playwright.config.ts): "/" or, as on GitHub Pages, "/Jaimie7OS/". */
export const BASE = process.env.E2E_BASE || '/';

/**
 * Every test fails if the page logs a console error (CSP violations are reported this way),
 * throws an uncaught error, or makes a request anywhere but the app's own origin.
 */
export const test = base.extend<{ guard: { errors: string[]; requests: string[] }; portfolio: boolean; portfolioRoute: void }>({
  /** Off by default, so other tests start from a plain desktop. `test.use({ portfolio: true })` turns it on. */
  portfolio: [false, { option: true }],
  portfolioRoute: [
    async ({ context, portfolio }, use) => {
      if (!portfolio) await withoutPortfolio(context);
      await use();
    },
    { auto: true },
  ],
  guard: [
    async ({ page }, use) => {
      const errors: string[] = [];
      const requests: string[] = [];
      watchPage(page, errors, requests);
      await use({ errors, requests });
      expect(errors, 'console and page errors').toEqual([]);
      const external = requests.filter((u) => !u.startsWith(`${ORIGIN}/`) && !u.startsWith(`blob:${ORIGIN}/`) && !u.startsWith('data:'));
      expect(external, 'requests outside the app origin').toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

/**
 * Answers the portfolio list with an empty 204, so SEVEN OS starts as a plain desktop:
 * no Portfolio folder and no Welcome window (src/portfolio/seed.ts skips quietly).
 */
export const withoutPortfolio = (context: BrowserContext) =>
  context.route('**/portfolio/manifest.json', (route) => route.fulfill({ status: 204, body: '' }));

/** Records a page's console errors, page errors and requests. Pass `guard`'s arrays to check another page (say, in a second browser context) the same way. */
export function watchPage(page: Page, errors: string[], requests: string[]) {
  page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('request', (r) => requests.push(r.url()));
}

/** Loads the desktop and waits for the start-up splash to finish. */
export async function boot(page: Page) {
  // A path, not a URL, so it also works in contexts whose baseURL is ORIGIN alone.
  const response = await page.goto(BASE);
  await expect(page.getByText('Welcome to SEVEN OS')).toBeHidden();
  await expect(page.locator('main.s7-desktop')).toBeVisible();
  return response;
}

export const icon = (page: Page, id: string) => page.locator(`[data-icon-id="${id}"]`);
export const win = (page: Page, appId: string) => page.locator(`section.s7-window[data-app-id="${appId}"]`);

export async function openIcon(page: Page, id: string, appId: string) {
  await icon(page, id).dblclick();
  const w = win(page, appId).last();
  await expect(w).toBeVisible();
  return w;
}

export async function box(l: Locator) {
  const b = await l.boundingBox();
  if (!b) throw new Error('element has no bounding box');
  return b;
}

/** Presses at the centre of `l`, moves by (dx, dy) in steps, releases. Coordinates may leave the viewport. */
export async function drag(page: Page, l: Locator, dx: number, dy: number, at?: { x: number; y: number }) {
  const b = await box(l);
  const sx = b.x + (at?.x ?? b.width / 2);
  const sy = b.y + (at?.y ?? b.height / 2);
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  await page.mouse.move(sx + dx, sy + dy, { steps: 10 });
  await page.mouse.up();
}

/** Opens a menu-bar menu (they open on pointerdown) and chooses an item, waiting out the blink. */
export async function chooseMenu(page: Page, menu: string, item: string) {
  await page.getByRole('menubar').getByRole('menuitem', { name: menu, exact: true }).click();
  const list = page.getByRole('menu', { name: menu });
  // Items with a check mark have role menuitemcheckbox.
  await list.locator('[role^="menuitem"]', { hasText: item }).first().click();
  await expect(list).toBeHidden();
}
