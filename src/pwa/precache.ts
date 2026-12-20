import { createHash } from 'node:crypto';

/**
 * Build-time helpers for the service worker (used by vite.config.ts, never by the app).
 * The worker caches exactly the files of one build, all from the app's own origin.
 */

/**
 * Files the worker must never cache: itself, source maps, Cloudflare config and dotfiles.
 * Portfolio files are copied into each visitor's own filesystem on the first visit, so caching them too
 * would download about 7 MB twice; only their small manifest is kept.
 */
const SKIP = [/^sw\.js$/, /\.map$/, /^_headers$/, /^_redirects$/, /(^|\/)\./, /^portfolio\/files\//];
/** Plain relative file names only: no schemes, absolute paths, `..`, queries or odd characters. */
const SAFE = /^(?!.*\.\.)[A-Za-z0-9_\-./]+$/;

/**
 * The same-origin URL paths to precache for a build served under `base` (`/` or `/name/`), sorted.
 * `base` itself (the page) is always first: the worker falls back to it for navigations.
 */
export function precacheList(fileNames: Iterable<string>, base = '/'): string[] {
  if (!/^\/(?:[A-Za-z0-9_-][A-Za-z0-9._-]*\/)*$/.test(base)) throw new Error('bad base path');
  const out = new Set<string>();
  for (const raw of fileNames) {
    if (typeof raw !== 'string') continue;
    const name = raw.replace(/\\/g, '/');
    if (!SAFE.test(name) || name.startsWith('/') || SKIP.some((re) => re.test(name))) continue;
    out.add(`${base}${name}`);
  }
  out.delete(base);
  return [base, ...[...out].sort()];
}

/** A short version that changes whenever any precached file's name or bytes change. */
export function buildVersion(files: Iterable<[name: string, bytes: string | Uint8Array]>): string {
  const hash = createHash('sha256');
  for (const [name, bytes] of [...files].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    hash.update(name).update('\0').update(bytes).update('\0');
  }
  return hash.digest('hex').slice(0, 16);
}

/** The worker script: the template with this build's list and version filled in as JSON. */
export function workerSource(template: string, list: readonly string[], version: string): string {
  if (!/^[0-9a-f]{1,64}$/.test(version)) throw new Error('bad service worker version');
  const filled = template.replace('self.__PRECACHE__', JSON.stringify(list)).replace('self.__VERSION__', JSON.stringify(version));
  if (filled.includes('self.__PRECACHE__') || filled.includes('self.__VERSION__') || filled === template) throw new Error('service worker template placeholders missing');
  return filled;
}
