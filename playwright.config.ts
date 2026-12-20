import { defineConfig } from '@playwright/test';

// E2E_PORT and E2E_OUT_DIR let several runs share one checkout (each builds into its own folder).
// E2E_BASE runs the suite against a build served under a sub-path, as on GitHub Pages (E2E_BASE=/Jaimie7OS/).
const port = Number(process.env.E2E_PORT ?? 4173);
const outDir = process.env.E2E_OUT_DIR;
const base = process.env.E2E_BASE || '/';
const command = outDir
  ? `npx vite build --outDir ${outDir} --emptyOutDir && npx vite preview --outDir ${outDir} --port ${port} --strictPort`
  : `npm run build && npm run preview -- --port ${port} --strictPort`;

export default defineConfig({
  testDir: 'tests/e2e',
  use: { baseURL: `http://localhost:${port}${base}`, viewport: { width: 1280, height: 800 } },
  // vite.config.ts validates SEVEN_BASE, for the build and for preview.
  webServer: { command, port, reuseExistingServer: false, timeout: 120_000, env: { SEVEN_BASE: base } },
});
