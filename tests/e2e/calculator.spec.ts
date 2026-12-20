import { boot, chooseMenu, expect, test, win } from './fixtures';

test('opens from the System menu and calculates with the mouse', async ({ page }) => {
  await boot(page);
  await chooseMenu(page, 'System', 'Calculator');
  const calc = win(page, 'calculator');
  await expect(calc).toBeVisible();
  const display = calc.getByRole('status', { name: 'Display' });
  await expect(display).toHaveText('0');

  for (const name of ['1', '2', 'plus', '3', '0', 'equals']) await calc.getByRole('button', { name, exact: true }).click();
  await expect(display).toHaveText('42');
  for (const name of ['divide', '0', 'equals']) await calc.getByRole('button', { name, exact: true }).click();
  await expect(display).toHaveText('Error');
  await calc.getByRole('button', { name: 'clear' }).click();
  await expect(display).toHaveText('0');

  // Only one Calculator window at a time.
  await chooseMenu(page, 'System', 'Calculator');
  await expect(win(page, 'calculator')).toHaveCount(1);
});

test('opens from the System menu and calculates with the keyboard', async ({ page }) => {
  await boot(page);
  await page.getByRole('menubar').getByRole('menuitem', { name: 'System', exact: true }).focus();
  await page.keyboard.press('Enter');
  const menu = page.getByRole('menu', { name: 'System' });
  await expect(menu).toBeVisible();
  for (let i = 0; i < 12; i++) {
    if ((await page.evaluate(() => document.activeElement?.textContent ?? '')).includes('Calculator')) break;
    await page.keyboard.press('ArrowDown');
  }
  await page.keyboard.press('Enter');
  const calc = win(page, 'calculator');
  await expect(calc).toBeVisible();
  const display = calc.getByRole('status', { name: 'Display' });

  await page.keyboard.type('12*3');
  await page.keyboard.press('Enter');
  await expect(display).toHaveText('36');
  await page.keyboard.press('Enter');
  await expect(display).toHaveText('108');
  await page.keyboard.press('Escape');
  await expect(display).toHaveText('0');
  await page.keyboard.type('7.55');
  await page.keyboard.press('Backspace');
  await page.keyboard.type('/5=');
  await expect(display).toHaveText('1.5');
  await page.keyboard.type('1/3=');
  await expect(display).toHaveText('0.333333333333');
});
