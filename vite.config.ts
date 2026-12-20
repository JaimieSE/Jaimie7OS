/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';

// Same CSP as production (public/_headers) so e2e tests run under it.
const csp = readFileSync('public/_headers', 'utf8').match(/Content-Security-Policy: (.+)/)?.[1] ?? '';

export default defineConfig({
  plugins: [react()],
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
