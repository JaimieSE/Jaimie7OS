import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { THEME_IDS } from '../core/settings/settings';

// Every stylesheet in src/, and main.tsx, as text, keyed '/src/...'. (Vitest stubs CSS imports, so read the files.)
const SRC = join(process.cwd(), 'src');
const css: Record<string, string> = Object.fromEntries(
  readdirSync(SRC, { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith('.css'))
    .map((f) => [`/src/${f.split('\\').join('/')}`, readFileSync(join(SRC, f), 'utf8')]),
);
const main = readFileSync(join(SRC, 'main.tsx'), 'utf8');

const stripComments = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '');
/** The selector lists of a flat stylesheet (the theme files have no @media or nesting). */
const selectors = (text: string) =>
  [...stripComments(text).matchAll(/([^{}]+)\{[^{}]*\}/g)].flatMap((m) => (m[1] ?? '').split(',').map((s) => s.trim()));

describe('themes', () => {
  it.each(THEME_IDS)('%s has a stylesheet with a [data-theme] block, loaded by main.tsx', (id) => {
    const path = `/src/themes/${id}/theme.css`;
    expect(Object.keys(css)).toContain(path);
    expect(stripComments(css[path] ?? '')).toMatch(new RegExp(`\\[data-theme='${id}'\\]\\s*\\{`));
    expect(main).toContain(`import './themes/${id}/theme.css';`);
  });

  it.each(THEME_IDS.filter((id) => id !== 'system7-classic'))('%s only styles its own theme', (id) => {
    const list = selectors(css[`/src/themes/${id}/theme.css`] ?? '');
    expect(list.length).toBeGreaterThan(1);
    for (const s of list) expect(s.startsWith(`[data-theme='${id}']`), s).toBe(true);
  });

  it('System 7 classic is the default before data-theme is set', () => {
    expect(stripComments(css['/src/themes/system7-classic/theme.css'] ?? '')).toMatch(/:root, \[data-theme='system7-classic'\]\s*\{/);
  });

  it('no stylesheet loads anything from elsewhere', () => {
    expect(Object.keys(css).length).toBeGreaterThan(10);
    for (const [path, text] of Object.entries(css)) {
      const body = stripComments(text);
      expect(body, path).not.toMatch(/@import/i);
      for (const [, arg] of body.matchAll(/url\(\s*([^)]*)\)/gi)) expect((arg ?? '').replace(/^['"]/, ''), path).toMatch(/^data:/);
      expect(body, path).not.toMatch(/https?:|\/\/[a-z0-9.-]+\.[a-z]{2,}/i);
    }
  });
});
