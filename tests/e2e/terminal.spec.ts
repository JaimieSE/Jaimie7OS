import type { Page } from '@playwright/test';
import { boot, chooseMenu, expect, openIcon, test, win } from './fixtures';

async function openTerminal(page: Page) {
  await chooseMenu(page, 'System', 'Terminal');
  const w = win(page, 'terminal').last();
  await expect(w).toBeVisible();
  const input = w.getByRole('textbox', { name: 'Command' });
  await expect(input).toBeFocused();
  return { w, input, log: w.getByRole('log', { name: 'Terminal output' }) };
}

async function run(input: ReturnType<Page['getByRole']>, command: string) {
  await input.fill(command);
  await input.press('Enter');
  await expect(input).toHaveValue('');
}

test.describe('Terminal', () => {
  test('opens from the System menu and lists Seven HD', async ({ page }) => {
    await boot(page);
    const { input, log } = await openTerminal(page);
    await run(input, 'ls');
    await expect(log.getByText('Documents', { exact: true })).toBeVisible();
    await expect(log.getByText('System Folder', { exact: true })).toBeVisible();
    await expect(log.getByText('Trash', { exact: true })).toHaveCount(0);
  });

  test('mkdir makes a folder that Finder shows after a reload', async ({ page }) => {
    await boot(page);
    const { input, log } = await openTerminal(page);
    await run(input, 'mkdir Projects');
    await run(input, 'ls');
    await expect(log.getByText('Projects', { exact: true })).toBeVisible();

    await page.reload();
    await expect(page.getByText('Welcome to SEVEN OS')).toBeHidden();
    const finder = await openIcon(page, 'hd', 'finder');
    await expect(finder.getByRole('list', { name: 'Seven HD contents' }).getByRole('button', { name: 'Projects', exact: true })).toBeVisible();
  });

  test('cat shows a text file', async ({ page }) => {
    await boot(page);
    const { input, log } = await openTerminal(page);
    await run(input, 'cat Documents/Welcome.txt');
    await expect(log.getByText('Welcome to SEVEN OS.', { exact: true })).toBeVisible();
    await expect(log.getByText(/Everything here is stored in this browser only/)).toBeVisible();
  });

  test('refuses unknown commands', async ({ page }) => {
    await boot(page);
    const { input, log } = await openTerminal(page);
    await run(input, 'curl example.com');
    await expect(log.getByText('"curl" isn\'t a command. Type help for a list.')).toBeVisible();
  });

  test('prints hostile input as text and runs nothing', async ({ page }) => {
    await boot(page);
    const dialogs: string[] = [];
    page.on('dialog', (d) => {
      dialogs.push(d.message());
      void d.dismiss();
    });
    const { input, log } = await openTerminal(page);
    const html = '<img src=x onerror=alert(1)>';
    await run(input, html);
    await expect(log.getByText(`/ > ${html}`, { exact: true })).toBeVisible();
    await expect(log.getByText('"<" can\'t be used here. To use it in a name, put the name in quotes.')).toBeVisible();
    await run(input, `echo '${html}'`);
    await expect(log.getByText(html, { exact: true })).toBeVisible();
    await run(input, '$(rm -rf /)');
    await expect(log.getByText('/ > $(rm -rf /)', { exact: true })).toBeVisible();
    await expect(log.getByText('"$" can\'t be used here. To use it in a name, put the name in quotes.')).toBeVisible();

    await expect(page.locator('img')).toHaveCount(0);
    expect(dialogs).toEqual([]);
    await run(input, 'ls');
    await expect(log.getByText('Documents', { exact: true })).toBeVisible();
    await expect(log.getByText('System Folder', { exact: true })).toBeVisible();
  });
});
