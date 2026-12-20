import { boot, expect, icon, openIcon, test } from './fixtures';

test.describe('customisation', () => {
  test('pattern, icon size and clock format persist across a reload', async ({ page }) => {
    await page.clock.setFixedTime(new Date(2026, 11, 20, 15, 7, 9));
    await boot(page);
    const clock = page.getByRole('navigation', { name: 'Menu bar' }).locator('time');
    await expect(clock).toHaveText('3:07 PM');
    await expect(icon(page, 'hd').locator('svg')).toHaveAttribute('width', '32');
    const before = await page.locator('main.s7-desktop').evaluate((el) => getComputedStyle(el).backgroundImage);

    const panels = await openIcon(page, 'control-panels', 'control-panels');
    // The pattern radios are visually hidden; people click the swatch's label.
    const patterns = panels.getByRole('radiogroup', { name: 'Desktop pattern' });
    await patterns.locator('label', { hasText: 'Checks' }).click();
    await expect(patterns.getByRole('radio', { name: 'Checks' })).toBeChecked();
    await panels.getByRole('radiogroup', { name: 'Icon size' }).getByRole('radio', { name: 'Small' }).check();
    await panels.getByRole('radiogroup', { name: 'Clock format' }).getByRole('radio', { name: '24-hour' }).check();

    await expect(clock).toHaveText('15:07');
    await expect(icon(page, 'hd').locator('svg')).toHaveAttribute('width', '16');
    const after = await page.locator('main.s7-desktop').evaluate((el) => getComputedStyle(el).backgroundImage);
    expect(after).not.toBe(before);

    await page.reload();
    await expect(page.getByText('Welcome to SEVEN OS')).toBeHidden();
    await expect(clock).toHaveText('15:07');
    await expect(icon(page, 'hd').locator('svg')).toHaveAttribute('width', '16');
    await expect(page.locator('main.s7-desktop')).toHaveCSS('background-image', after);
    const hd = await icon(page, 'hd').boundingBox();
    const cp = await icon(page, 'control-panels').boundingBox();
    expect(cp!.y - hd!.y).toBe(56);

    // Small icons in Finder's icon view too.
    const finder = await openIcon(page, 'hd', 'finder');
    await expect(finder.getByRole('button', { name: 'Documents', exact: true }).locator('svg')).toHaveAttribute('width', '16');

    const again = await openIcon(page, 'control-panels', 'control-panels');
    await expect(again.getByRole('radio', { name: 'Checks' })).toBeChecked();
    await expect(again.getByRole('radio', { name: 'Small' })).toBeChecked();
    await expect(again.getByRole('radio', { name: '24-hour' })).toBeChecked();
  });

  test('hides the clock and shows seconds from the keyboard', async ({ page }) => {
    await page.clock.setFixedTime(new Date(2026, 11, 20, 9, 5, 3));
    await boot(page);
    const panels = await openIcon(page, 'control-panels', 'control-panels');
    const clock = page.getByRole('navigation', { name: 'Menu bar' }).locator('time');
    await panels.getByRole('checkbox', { name: 'Show seconds' }).focus();
    await page.keyboard.press('Space');
    await expect(clock).toHaveText('9:05:03 AM');
    await panels.getByRole('checkbox', { name: 'Show clock' }).focus();
    await page.keyboard.press('Space');
    await expect(clock).toHaveCount(0);
    await page.reload();
    await expect(page.getByText('Welcome to SEVEN OS')).toBeHidden();
    await expect(page.locator('main.s7-desktop')).toBeVisible();
    await expect(clock).toHaveCount(0);
  });
});
