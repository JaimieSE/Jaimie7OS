import { PATTERN_IDS, PATTERN_LABELS, patternCss } from './patterns';

describe('desktop patterns', () => {
  it('has at least 14 patterns, each with a unique label', () => {
    expect(PATTERN_IDS.length).toBeGreaterThanOrEqual(14);
    expect(new Set(PATTERN_IDS.map((id) => PATTERN_LABELS[id])).size).toBe(PATTERN_IDS.length);
  });

  it('builds an 8x8 one-bit SVG for every pattern', () => {
    for (const id of PATTERN_IDS) {
      const svg = decodeURIComponent(patternCss(id).slice('url("data:image/svg+xml,'.length, -2));
      expect(svg).toMatch(/^<svg [^>]*width='8' height='8'/);
      expect(svg).not.toMatch(/fill='(?!white)/);
      for (const [, x, y] of svg.matchAll(/<rect x='(\d+)' y='(\d+)'/g)) {
        expect(Number(x)).toBeLessThan(8);
        expect(Number(y)).toBeLessThan(8);
      }
    }
  });

  it('gives every pattern a distinct design', () => {
    expect(new Set(PATTERN_IDS.map(patternCss)).size).toBe(PATTERN_IDS.length);
  });
});
