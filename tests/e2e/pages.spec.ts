import { readFileSync } from 'node:fs';
import { BASE, boot, expect, ORIGIN, test } from './fixtures';

// Hosting at any base path, with no custom headers (GitHub Pages serves the site at /Jaimie7OS/).
// Run the suite with E2E_BASE=/Jaimie7OS/ to check the sub-path; these tests pass at "/" too.

/** public/_headers' policy minus frame-ancestors, which a <meta> policy can't carry. Worked out here independently of vite.config.ts. */
function expectedMetaPolicy() {
  const header = /^\s+Content-Security-Policy:\s*(.+)$/m.exec(readFileSync('public/_headers', 'utf8'))![1]!;
  return header
    .split(';')
    .map((d) => d.trim())
    .filter((d) => d && !d.startsWith('frame-ancestors'))
    .join('; ');
}

test('the page carries the Content-Security-Policy in a meta tag, before anything it covers', async ({ page }) => {
  const response = await boot(page);
  const meta = page.locator('meta[http-equiv="Content-Security-Policy"]');
  await expect(meta).toHaveCount(1);
  expect(await meta.getAttribute('content')).toBe(expectedMetaPolicy());
  // Straight after <meta charset>, ahead of every script, stylesheet and link.
  const order = await page.evaluate(() => [...document.head.children].slice(0, 2).map((e) => e.outerHTML));
  expect(order[0]).toMatch(/^<meta charset=/i);
  expect(order[1]).toMatch(/^<meta http-equiv="Content-Security-Policy"/);
  await expect(page.locator('meta[name="referrer"]')).toHaveAttribute('content', 'no-referrer');
  // vite preview (and Cloudflare) still send the full policy as a header.
  expect(response!.headers()['content-security-policy']).toContain("frame-ancestors 'none'");
});

test('the meta policy alone blocks inline script, as on a host that sends no headers', async ({ page, guard }) => {
  await page.route(`${ORIGIN}${BASE}`, async (route) => {
    const res = await route.fetch();
    const headers = { ...res.headers() };
    delete headers['content-security-policy'];
    await route.fulfill({ response: res, headers });
  });
  const response = await boot(page);
  expect(response!.headers()['content-security-policy']).toBeUndefined();
  const ran = await page.evaluate(async () => {
    const s = document.createElement('script');
    s.textContent = 'window.__inline = true;';
    document.head.append(s);
    await new Promise((r) => setTimeout(r, 50));
    return (window as unknown as { __inline?: boolean }).__inline === true;
  });
  expect(ran).toBe(false);
  // The browser reports the blocked script as a console error; that one is expected here.
  await expect.poll(() => guard.errors.some((e) => /Content Security Policy/i.test(e))).toBe(true);
  const unexpected = guard.errors.filter((e) => !/Content Security Policy/i.test(e));
  guard.errors.splice(0, guard.errors.length, ...unexpected);
});

test('the manifest resolves start_url, scope and icons inside the base path', async ({ page, request }) => {
  await boot(page);
  const href = (await page.locator('link[rel="manifest"]').getAttribute('href'))!;
  expect(href).toBe(`${BASE}manifest.webmanifest`);
  const manifestUrl = new URL(href, ORIGIN).href;
  const json = await (await request.get(manifestUrl)).json();
  const inBase = (u: string) => new URL(u, manifestUrl).href;
  expect(inBase(json.start_url)).toBe(`${ORIGIN}${BASE}`);
  expect(inBase(json.scope)).toBe(`${ORIGIN}${BASE}`);
  for (const icon of json.icons as { src: string }[]) {
    expect(inBase(icon.src).startsWith(`${ORIGIN}${BASE}icons/`)).toBe(true);
    expect((await request.get(inBase(icon.src))).ok()).toBe(true);
  }

  // And Chrome itself reads it the same way.
  const cdp = await page.context().newCDPSession(page);
  const app = (await cdp.send('Page.getAppManifest')) as { url: string; errors: unknown[]; manifest?: { startUrl?: string; scope?: string; id?: string } };
  expect(app.url).toBe(manifestUrl);
  expect(app.errors).toEqual([]);
  // With no id the app's identity is its start_url, so it can't clash with another app on the same origin.
  expect(app.manifest).toMatchObject({ startUrl: `${ORIGIN}${BASE}`, scope: `${ORIGIN}${BASE}`, id: `${ORIGIN}${BASE}` });
});

test('the service worker is registered with the base path as its scope', async ({ page }) => {
  await boot(page);
  const reg = await page.evaluate(async () => {
    const r = await navigator.serviceWorker.ready;
    return { scope: r.scope, script: r.active?.scriptURL };
  });
  expect(reg).toEqual({ scope: `${ORIGIN}${BASE}`, script: `${ORIGIN}${BASE}sw.js` });
});

test('starts offline at the base path', async ({ page, context }) => {
  await boot(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  try {
    await context.setOffline(true);
    // A fresh navigation, not a reload: the worker answers it from the cached page.
    await boot(page);
    await expect(page.getByRole('menuitem', { name: 'File' })).toBeVisible();
    expect(page.url()).toBe(`${ORIGIN}${BASE}`);
  } finally {
    await context.setOffline(false);
  }
});
