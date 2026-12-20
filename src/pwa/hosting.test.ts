// @vitest-environment node
import { readFileSync } from 'node:fs';
import { headerPolicy, metaPolicy, sitePath } from './hosting';

describe('sitePath', () => {
  it('defaults to the site root', () => {
    expect(sitePath(undefined)).toBe('/');
    expect(sitePath('')).toBe('/');
  });

  it.each(['/', '/Jaimie7OS/', '/a/b-c/d_e.f/'])('accepts %j', (base) => {
    expect(sitePath(base)).toBe(base);
  });

  it.each(['Jaimie7OS', 'Jaimie7OS/', '/Jaimie7OS', '//', '//evil.example/', '/../', '/./', '/a/../b/', '/a//b/', '/a b/', '/a?b/', '/a#b/', '/é/', 'https://evil.example/', '/"/', ' /'])('refuses %j', (base) => {
    expect(() => sitePath(base)).toThrow(/SEVEN_BASE/);
  });
});

describe('headerPolicy', () => {
  it('reads the policy for /* from _headers', () => {
    const text = "/*\n  X-Frame: a\n  Content-Security-Policy: default-src 'self'; frame-ancestors 'none'\n\n/sw.js\n  Cache-Control: no-cache\n";
    expect(headerPolicy(text)).toBe("default-src 'self'; frame-ancestors 'none'");
  });

  it('handles Windows line endings and comments', () => {
    expect(headerPolicy("# note\r\n/*\r\n  Content-Security-Policy: default-src 'self'\r\n")).toBe("default-src 'self'");
  });

  it('ignores policies for other paths', () => {
    expect(headerPolicy("/x\n  Content-Security-Policy: default-src *\n/*\n  Content-Security-Policy: default-src 'self'\n")).toBe("default-src 'self'");
  });

  it.each([
    ['', 'empty'],
    ["/x\n  Content-Security-Policy: default-src 'self'\n", 'only for another path'],
    ["/*\n  Content-Security-Policy: a\n  Content-Security-Policy: b\n", 'twice'],
    ['/*\n  Content-Security-Policy:   \n', 'blank'],
    ["Content-Security-Policy: default-src 'self'\n", 'not indented under a path'],
  ])('refuses a file with the policy %s (%#)', (text) => {
    expect(() => headerPolicy(text)).toThrow();
  });

  it('refuses non-text', () => {
    expect(() => headerPolicy(7 as unknown as string)).toThrow();
  });
});

describe('metaPolicy', () => {
  it('keeps every directive but those meta cannot carry, in order', () => {
    expect(metaPolicy("default-src 'self'; frame-ancestors 'none'; img-src 'self' data: blob:; report-uri /r; report-to g; sandbox; base-uri 'none'")).toBe(
      "default-src 'self'; img-src 'self' data: blob:; base-uri 'none'",
    );
  });

  it('normalises spacing and empty parts', () => {
    expect(metaPolicy("  default-src   'self' ;; ;object-src 'none';  ")).toBe("default-src 'self'; object-src 'none'");
  });

  it.each([
    "default-src 'self'\"><script>x()</script>",
    "default-src 'self'; script-src 'self' <x>",
    "default-src 'self'; 9x 'self'",
    "default-src 'self'; script-src 'self' &amp;",
  ])('refuses directives that could escape the attribute or are malformed: %j', (policy) => {
    expect(() => metaPolicy(policy)).toThrow();
  });

  it('refuses a repeated directive and a policy without default-src', () => {
    expect(() => metaPolicy("default-src 'self'; default-src *")).toThrow(/repeated/);
    expect(() => metaPolicy("script-src 'self'")).toThrow(/default-src/);
    expect(() => metaPolicy('')).toThrow();
    expect(() => metaPolicy(null as unknown as string)).toThrow();
  });

  it("matches the site's own _headers minus frame-ancestors", () => {
    const header = headerPolicy(readFileSync('public/_headers', 'utf8'));
    const meta = metaPolicy(header);
    expect(header).toContain("frame-ancestors 'none'");
    expect(meta).not.toContain('frame-ancestors');
    expect(meta).toBe(
      header
        .split(';')
        .map((d) => d.trim())
        .filter((d) => d && !d.startsWith('frame-ancestors'))
        .join('; '),
    );
    expect(meta).toContain("script-src 'self'");
    expect(meta).not.toMatch(/unsafe-inline|unsafe-eval/);
  });
});
