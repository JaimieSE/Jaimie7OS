import type { Page } from '@playwright/test';
import { boot, box, drag, expect, icon, openIcon, test } from './fixtures';

const pet = (page: Page) => page.locator('main.s7-desktop .s7-pets svg.s7-pet');

async function turnPets(page: Page, on: boolean) {
  const panels = await openIcon(page, 'control-panels', 'control-panels');
  const box = panels.getByRole('checkbox', { name: 'Desktop pets' });
  if (on) await box.check();
  else await box.uncheck();
  await panels.getByRole('button', { name: 'Close' }).click();
}

test.describe('desktop pets', () => {
  test('a pet appears, walks, stays out of the accessibility tree and goes away when turned off', async ({ page }) => {
    await boot(page);
    await expect(pet(page)).toHaveCount(0);
    await turnPets(page, true);
    await expect(pet(page)).toBeVisible();
    await expect(page.locator('.s7-pets')).toHaveAttribute('aria-hidden', 'true');

    // It walks along the bottom of the desktop.
    const a = await box(pet(page));
    const viewport = page.viewportSize()!;
    expect(a.y + a.height).toBeLessThanOrEqual(viewport.height);
    expect(a.y + a.height).toBeGreaterThan(viewport.height - 4);
    await expect.poll(async () => (await box(pet(page))).x, { timeout: 5000 }).not.toBe(a.x);

    // Below windows: a window over the pet hides it from the pointer and the eye.
    const finder = await openIcon(page, 'hd', 'finder');
    const z = await page.evaluate(() => {
      const layer = document.querySelector('.s7-pets')!;
      const w = document.querySelector('section.s7-window')!;
      return { layer: Number(getComputedStyle(layer).zIndex), window: Number(getComputedStyle(w).zIndex) };
    });
    expect(z.layer).toBeLessThan(z.window);
    await finder.getByRole('button', { name: 'Close' }).click();

    // The setting persists.
    await page.reload();
    await expect(page.getByText('Welcome to SEVEN OS')).toBeHidden();
    await expect(pet(page)).toBeVisible();

    await turnPets(page, false);
    await expect(pet(page)).toHaveCount(0);
  });

  test('sits still with reduced motion, and never blocks a click on the icon under it', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await boot(page);
    await turnPets(page, true);
    await expect(pet(page)).toHaveAttribute('data-mode', 'sit');
    const p = await box(pet(page));
    await page.waitForTimeout(1500);
    expect(await box(pet(page))).toEqual(p);

    // Drag About SEVEN OS so it sits over the pet, then click where both are.
    const about = icon(page, 'about');
    const a = await box(about);
    await drag(page, about, p.x + p.width / 2 - (a.x + a.width / 2), p.y + p.height / 2 - (a.y + a.height / 2));
    await page.mouse.click(10, 400); // deselect
    const b = await box(about);
    const x = Math.max(b.x, p.x) + 2;
    const y = Math.max(b.y, p.y) + 2;
    expect(x).toBeLessThan(Math.min(b.x + b.width, p.x + p.width));
    expect(y).toBeLessThan(Math.min(b.y + b.height, p.y + p.height));
    await page.mouse.dblclick(x, y);
    await expect(page.locator('section.s7-window[data-app-id="about"]')).toBeVisible();
  });
});
