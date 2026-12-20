import { BASE, boot, expect, ORIGIN, test } from './fixtures';

// After one visit the service worker has cached the build, so SEVEN OS starts with no network.
test('starts offline after one visit', async ({ page, context }) => {
  await boot(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText('Welcome to SEVEN OS')).toBeHidden();
  await expect(page.locator('main.s7-desktop')).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'File' })).toBeVisible();
  // The bundled font loaded from the cache too.
  await expect.poll(() => page.evaluate(() => document.fonts.check('16px "Pixelify Sans"'))).toBe(true);
  await context.setOffline(false);
});

test('caches only this build, all from its own origin', async ({ page }) => {
  await boot(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  const cached = await page.evaluate(async () => {
    const keys = await caches.keys();
    const urls: string[] = [];
    for (const k of keys) for (const r of await (await caches.open(k)).keys()) urls.push(r.url);
    return { keys, urls };
  });
  expect(cached.keys).toHaveLength(1);
  expect(cached.keys[0]).toMatch(/^seven-os-[0-9a-f]{16}$/);
  expect(cached.urls.length).toBeGreaterThan(3);
  // Only files under the site's base path (all of the origin when it is "/").
  for (const url of cached.urls) expect(url.startsWith(`${ORIGIN}${BASE}`)).toBe(true);
  expect(cached.urls).toContain(`${ORIGIN}${BASE}`);
  expect(cached.urls).toContain(`${ORIGIN}${BASE}index.html`);
  expect(cached.urls.some((u) => u.endsWith('/sw.js') || u.endsWith('.map') || u.endsWith('/_headers'))).toBe(false);
});

test('serves an installable web app manifest and a worker that is always revalidated', async ({ page, request }) => {
  await boot(page);
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  expect(href).toBe(`${BASE}manifest.webmanifest`);
  // Sent with the login cookie, so installing works behind Cloudflare Access.
  expect(await page.locator('link[rel="manifest"]').getAttribute('crossorigin')).toBe('use-credentials');
  const manifest = await (await request.get(href!)).json();
  // Relative to the manifest, so one file works at any base path (see pages.spec.ts).
  expect(manifest).toMatchObject({ name: 'SEVEN OS', start_url: './', scope: './', display: 'standalone' });
  for (const icon of manifest.icons as { src: string }[]) {
    expect(icon.src.startsWith('./icons/')).toBe(true);
    expect((await request.get(new URL(icon.src, `${ORIGIN}${href}`).href)).ok()).toBe(true);
  }
  const sw = await request.get(`${BASE}sw.js`);
  expect(sw.ok()).toBe(true);
  expect(sw.headers()['content-security-policy']).toContain("default-src 'self'");
});

// A new version of the page reaches people on their next visit, while the cached one still serves offline.
test('picks up a new version on the next visit', async ({ page, context }) => {
  const { readFileSync, writeFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const file = join(process.env.E2E_OUT_DIR ?? 'dist', 'index.html');
  const original = readFileSync(file, 'utf8');
  try {
    await boot(page);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
    await expect(page).toHaveTitle('SEVEN OS');

    // "Deploy" a new page of the same length, as a new build would.
    writeFileSync(file, original.replace('<title>SEVEN OS</title>', '<title>SEVEN NU</title>'));
    await page.reload();
    await expect(page).toHaveTitle('SEVEN NU');

    await context.setOffline(true);
    await page.reload();
    await expect(page).toHaveTitle('SEVEN OS');
    await expect(page.locator('main.s7-desktop')).toBeVisible();
  } finally {
    writeFileSync(file, original);
    await context.setOffline(false);
  }
});
