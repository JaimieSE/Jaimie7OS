// @vitest-environment node
import { readFileSync } from 'node:fs';
import { buildVersion, precacheList, workerSource } from './precache';

describe('precacheList', () => {
  it('lists build files as same-origin paths, page first, sorted', () => {
    expect(precacheList(['index.html', 'assets/b.js', 'assets/a.css', 'icons/favicon.svg'])).toEqual(['/', '/assets/a.css', '/assets/b.js', '/icons/favicon.svg', '/index.html']);
  });

  it('leaves out portfolio files, which go straight into the filesystem, but keeps their manifest', () => {
    expect(precacheList(['portfolio/manifest.json', 'portfolio/files/a.jpg', 'portfolio/files/x/b.mp4', 'portfolio/photo.jpg'])).toEqual(['/', '/portfolio/manifest.json', '/portfolio/photo.jpg']);
  });

  it('never caches the worker, source maps, Cloudflare config or dotfiles', () => {
    expect(precacheList(['sw.js', 'assets/a.js.map', '_headers', '_redirects', '.DS_Store', 'assets/.hidden', 'assets/a.js'])).toEqual(['/', '/assets/a.js']);
  });

  it.each(['../secret', 'a/../../b', '/etc/passwd', 'https://evil.example/x.js', '//evil.example/x', 'a b.js', 'a?.js', 'a#b', 'a"b.js', '', 'é.js'])('drops unsafe name %j', (name) => {
    expect(precacheList([name])).toEqual(['/']);
  });

  it('prefixes every path with the base, page first', () => {
    expect(precacheList(['index.html', 'assets/a.js'], '/Jaimie7OS/')).toEqual(['/Jaimie7OS/', '/Jaimie7OS/assets/a.js', '/Jaimie7OS/index.html']);
    expect(precacheList(['../x', 'sw.js'], '/a/b/')).toEqual(['/a/b/']);
  });

  it.each(['', 'Jaimie7OS/', '/Jaimie7OS', '//evil.example/', '/../', '/a//b/', 'https://evil.example/', '/a b/', '/a?/'])('refuses base %j', (base) => {
    expect(() => precacheList(['index.html'], base)).toThrow();
  });

  it('normalises Windows separators, removes duplicates and ignores non-strings', () => {
    expect(precacheList(['assets\\a.js', 'assets/a.js', 7 as unknown as string, null as unknown as string])).toEqual(['/', '/assets/a.js']);
  });
});

describe('buildVersion', () => {
  it('is stable whatever the order, and changes with a name or a byte', () => {
    const v = buildVersion([['a.js', 'x'], ['b.css', 'y']]);
    expect(v).toMatch(/^[0-9a-f]{16}$/);
    expect(buildVersion([['b.css', 'y'], ['a.js', 'x']])).toBe(v);
    expect(buildVersion([['a.js', 'x'], ['b.css', 'z']])).not.toBe(v);
    expect(buildVersion([['a2.js', 'x'], ['b.css', 'y']])).not.toBe(v);
    expect(buildVersion([['ab', ''], ['c', '']])).not.toBe(buildVersion([['a', 'b'], ['c', '']]));
  });
});

describe('workerSource', () => {
  const template = readFileSync('src/pwa/sw.template.js', 'utf8');

  it('fills the list and version in as JSON', () => {
    const src = workerSource(template, ['/', '/assets/a.js'], 'abc123');
    expect(src).toContain('const PRECACHE = ["/","/assets/a.js"];');
    expect(src).toContain('const VERSION = "abc123";');
    expect(src).not.toContain('__PRECACHE__');
  });

  it('refuses a version that is not a hex hash', () => {
    expect(() => workerSource(template, ['/'], '"; evil()//')).toThrow();
  });

  it('refuses a template without its placeholders', () => {
    expect(() => workerSource('const x = 1;', ['/'], 'abc')).toThrow();
  });

  it('only caches GET requests from its own origin and makes no other requests', () => {
    expect(template).toMatch(/request\.method !== 'GET'/);
    expect(template).toMatch(/url\.origin !== self\.location\.origin/);
    expect(template).not.toMatch(/https?:\/\//);
    expect(template).not.toMatch(/importScripts|eval|new Function/);
    // Offline navigations fall back to the page at the base path, never a hard-coded "/".
    expect(template).toMatch(/const PAGE = PRECACHE\[0\];/);
    expect(template).not.toMatch(/caches\.match\('\/'/);
  });
});
