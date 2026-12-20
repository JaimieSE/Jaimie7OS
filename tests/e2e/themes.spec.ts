import { boot, expect, openIcon, test, win } from './fixtures';

const THEMES = [
  ['system7-classic', 'System 7 Classic'],
  ['seven-2000', 'SEVEN OS 2000'],
  ['aero', 'Aero'],
  ['modern', 'Modern'],
  ['future', 'Future'],
] as const;

test.describe('themes', () => {
  test('each theme restyles the desktop at once, without a reload, and the choice survives a reload', async ({ page }) => {
    await boot(page);
    const html = page.locator('html');
    await expect(html).toHaveAttribute('data-theme', 'system7-classic');
    const panels = await openIcon(page, 'control-panels', 'control-panels');
    const group = panels.getByRole('radiogroup', { name: 'Theme' });
    await expect(group.getByRole('radio', { name: 'System 7 Classic' })).toBeChecked();

    // A flag on window disappears if the page reloads.
    await page.evaluate(() => Object.assign(window, { themeTestFlag: true }));
    const look = () =>
      panels.locator('.s7-window__titlebar').evaluate((bar) => {
        const t = getComputedStyle(bar);
        const m = getComputedStyle(document.querySelector('.s7-menubar')!);
        const d = getComputedStyle(document.querySelector('.s7-desktop')!);
        return [t.backgroundColor, t.backgroundImage, t.height, m.backgroundColor, d.backgroundColor, getComputedStyle(document.body).fontFamily].join(' | ');
      });

    const seen = new Map<string, string>();
    for (const [id, label] of THEMES) {
      await group.getByRole('radio', { name: label }).check();
      await expect(html).toHaveAttribute('data-theme', id);
      await expect(group.getByRole('radio', { name: label })).toBeChecked();
      seen.set(id, await look());
    }
    expect(await page.evaluate(() => (window as unknown as { themeTestFlag?: boolean }).themeTestFlag)).toBe(true);
    // Every theme looks different from System 7 classic, and from each other.
    expect(new Set(seen.values()).size).toBe(THEMES.length);
    await expect(win(page, 'control-panels')).toBeVisible();

    await group.getByRole('radio', { name: 'Future' }).check();
    await expect(html).toHaveAttribute('data-theme', 'future');
    await page.reload();
    await expect(page.getByText('Welcome to SEVEN OS')).toBeHidden();
    await expect(html).toHaveAttribute('data-theme', 'future');
    const again = await openIcon(page, 'control-panels', 'control-panels');
    await expect(again.getByRole('radiogroup', { name: 'Theme' }).getByRole('radio', { name: 'Future' })).toBeChecked();
    // Fonts stay bundled or local: no font file is fetched from anywhere else (the guard checks every request).
  });

  test('an unknown stored theme falls back to System 7 classic', async ({ page }) => {
    await boot(page);
    await page.evaluate(
      () =>
        new Promise<void>((resolve, reject) => {
          const open = indexedDB.open('seven-os');
          open.onsuccess = () => {
            const tx = open.result.transaction('kv', 'readwrite');
            const store = tx.objectStore('kv');
            const get = store.get('settings');
            get.onsuccess = () => {
              const row = get.result as { key: string; value: Record<string, unknown> } | undefined;
              store.put({ ...(row ?? { key: 'settings' }), value: { ...(row?.value ?? {}), theme: 'neon-dreams' } });
            };
            tx.oncomplete = () => { open.result.close(); resolve(); };
            tx.onerror = () => reject(tx.error);
          };
          open.onerror = () => reject(open.error);
        }),
    );
    await page.reload();
    await expect(page.getByText('Welcome to SEVEN OS')).toBeHidden();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'system7-classic');
  });
});
