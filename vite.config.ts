/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { buildVersion, precacheList, workerSource } from './src/pwa/precache.ts';

// Same CSP as production (public/_headers) so e2e tests run under it.
const csp = readFileSync('public/_headers', 'utf8').match(/Content-Security-Policy: (.+)/)?.[1] ?? '';

/** After a build, writes dist/sw.js listing every file of that build (see src/pwa/). */
function serviceWorker(): Plugin {
  let outDir = 'dist';
  return {
    name: 'seven-os-service-worker',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const files = readdirSync(outDir, { recursive: true, withFileTypes: true })
        .filter((d) => d.isFile())
        .map((d) => relative(outDir, join(d.parentPath, d.name)).replace(/\\/g, '/'));
      const list = precacheList(files);
      const kept = new Set(list.map((p) => p.slice(1)));
      const version = buildVersion(files.filter((f) => kept.has(f)).map((f) => [f, readFileSync(join(outDir, f))]));
      writeFileSync(join(outDir, 'sw.js'), workerSource(readFileSync('src/pwa/sw.template.js', 'utf8'), list, version));
    },
  };
}

export default defineConfig({
  plugins: [react(), serviceWorker()],
  // Inlined data: fonts would break the strict CSP (font-src 'self').
  build: { assetsInlineLimit: 0 },
  preview: { headers: { 'Content-Security-Policy': csp } },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['src/test-setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
