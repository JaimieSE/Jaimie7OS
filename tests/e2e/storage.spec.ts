import { boot, expect, openIcon, test } from './fixtures';

test('Control Panels shows the space used and whether files are kept', async ({ page }) => {
  await boot(page);
  const panels = await openIcon(page, 'control-panels', 'control-panels');
  const group = panels.getByRole('group', { name: 'Storage' });
  await expect(group.getByText(/^Using .+ of about .+ this browser allows\.$/)).toBeVisible();
  await expect(group.getByRole('status')).toHaveText(/Your files are kept until you delete them\.|The browser may clear your files/);
});

test('files are kept once the browser agrees', async ({ page, context }) => {
  await context.grantPermissions(['persistent-storage']).catch(() => {});
  await boot(page);
  const granted = await page.evaluate(() => navigator.storage.persist());
  const panels = await openIcon(page, 'control-panels', 'control-panels');
  const status = panels.getByRole('group', { name: 'Storage' }).getByRole('status');
  if (granted) await expect(status).toHaveText('Your files are kept until you delete them.');
  else await expect(panels.getByRole('button', { name: 'Keep Files' })).toBeVisible();
});
