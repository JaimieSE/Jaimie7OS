/**
 * Build-time helpers for hosting (used by vite.config.ts, never by the app):
 * the base path the site is served under, and the Content-Security-Policy for a <meta> tag.
 */

/** `/` or `/one/two/`: starts and ends with `/`, plain segments only (no `.`, `..`, `//`, spaces or odd characters). */
const BASE = /^\/(?:[A-Za-z0-9_-][A-Za-z0-9._-]*\/)*$/;

/** The base path from SEVEN_BASE (default `/`). Throws on anything else, so a typo fails the build. */
export function sitePath(value: string | undefined): string {
  if (value === undefined || value === '') return '/';
  if (!BASE.test(value)) throw new Error(`SEVEN_BASE must look like "/" or "/name/", not ${JSON.stringify(value)}`);
  return value;
}

/** The Content-Security-Policy that public/_headers sends for every page (`/*`). Throws if there isn't exactly one. */
export function headerPolicy(headers: string): string {
  if (typeof headers !== 'string') throw new Error('_headers must be text');
  const found: string[] = [];
  let path: string | null = null;
  for (const line of headers.split(/\r?\n/)) {
    if (line.trim() === '' || line.trimStart().startsWith('#')) continue;
    if (!/^\s/.test(line)) {
      path = line.trim();
      continue;
    }
    const m = /^\s+Content-Security-Policy:\s*(.*)$/i.exec(line);
    if (m && path === '/*') found.push(m[1]!.trim());
  }
  if (found.length !== 1 || !found[0]) throw new Error('public/_headers must set one Content-Security-Policy for /*');
  return found[0];
}

/** Directives a <meta> policy can't carry (browsers ignore them there and log an error). */
const HEADER_ONLY = new Set(['frame-ancestors', 'report-uri', 'report-to', 'sandbox']);
/** Directive names and values: no quotes that could end the HTML attribute, no markup, no control characters. */
const NAME = /^[a-z][a-z-]*$/;
const VALUE = /^[A-Za-z0-9 '*:/.+_=-]*$/;

/** The header policy as a <meta http-equiv> policy: the same directives, minus those meta can't carry. Nothing is added. */
export function metaPolicy(policy: string): string {
  if (typeof policy !== 'string') throw new Error('policy must be text');
  const kept: string[] = [];
  const seen = new Set<string>();
  for (const part of policy.split(';')) {
    const directive = part.trim().replace(/\s+/g, ' ');
    if (!directive) continue;
    const name = directive.split(' ')[0]!.toLowerCase();
    if (!NAME.test(name) || !VALUE.test(directive)) throw new Error(`unexpected Content-Security-Policy directive ${JSON.stringify(directive)}`);
    if (seen.has(name)) throw new Error(`repeated Content-Security-Policy directive ${name}`);
    seen.add(name);
    if (!HEADER_ONLY.has(name)) kept.push(directive);
  }
  if (!seen.has('default-src')) throw new Error('Content-Security-Policy has no default-src');
  return kept.join('; ');
}
