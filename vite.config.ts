/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { buildVersion, precacheList, workerSource } from './src/pwa/precache.ts';
import { headerPolicy, metaPolicy, sitePath } from './src/pwa/hosting.ts';

/** GitHub Pages serves the site at https://jaimiese.github.io/Jaimie7OS/ (`npm run build:pages`, i.e. `--mode pages`). */
const PAGES_BASE = '/Jaimie7OS/';
// public/_headers is the one source of the Content-Security-Policy. `vite preview` sends it as a header,
// so e2e tests run under it, and every build also carries it in a <meta> tag for hosts that can't send headers.
const csp = headerPolicy(readFileSync('public/_headers', 'utf8'));

/**
 * Adds the policy to the built index.html as a <meta> tag right after <meta charset>, so it covers everything after it.
 * Not in dev: Vite's dev server needs inline scripts. metaPolicy allows no quotes, `<`, `>` or `&`, so it is safe in the attribute.
 */
function metaCsp(): Plugin {
  const charset = '<meta charset="UTF-8" />';
  return {
    name: 'seven-os-meta-csp',
    apply: 'build',
    transformIndexHtml(html) {
      if (html.split(charset).length !== 2) throw new Error('index.html needs exactly one <meta charset="UTF-8" />');
      return html.replace(charset, `${charset}\n    <meta http-equiv="Content-Security-Policy" content="${metaPolicy(csp)}" />`);
    },
  };
}

/** After a build, writes dist/sw.js listing every file of that build (see src/pwa/). */
function serviceWorker(): Plugin {
  let outDir = 'dist';
  let base = '/';
  return {
    name: 'seven-os-service-worker',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
      // Also catches a bad `--base` given on the command line.
      base = sitePath(config.base);
    },
    closeBundle(error?: Error) {
      // A failed build has nothing to list; let its own error show.
      if (error) return;
      const files = readdirSync(outDir, { recursive: true, withFileTypes: true })
        .filter((d) => d.isFile())
        .map((d) => relative(outDir, join(d.parentPath, d.name)).replace(/\\/g, '/'));
      const list = precacheList(files, base);
      const kept = new Set(list.map((p) => p.slice(base.length)));
      const version = buildVersion(files.filter((f) => kept.has(f)).map((f) => [f, readFileSync(join(outDir, f))]));
      writeFileSync(join(outDir, 'sw.js'), workerSource(readFileSync('src/pwa/sw.template.js', 'utf8'), list, version));
    },
  };
}

export default defineConfig(({ mode }) => ({
  // The path the site is served under: SEVEN_BASE if set, else "/Jaimie7OS/" for `--mode pages`, else "/".
  base: sitePath(process.env.SEVEN_BASE || (mode === 'pages' ? PAGES_BASE : '/')),
  plugins: [react(), metaCsp(), serviceWorker()],
  // Inlined data: fonts would break the strict CSP (font-src 'self').
  build: { assetsInlineLimit: 0 },
  preview: { headers: { 'Content-Security-Policy': csp } },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['src/test-setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
  },
}));
