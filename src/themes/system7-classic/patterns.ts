/** Original 8x8 one-bit desktop patterns. '#' is a black pixel. */
const PATTERNS = {
  gray: ['#.#.#.#.', '.#.#.#.#', '#.#.#.#.', '.#.#.#.#', '#.#.#.#.', '.#.#.#.#', '#.#.#.#.', '.#.#.#.#'],
  light: ['#...#...', '........', '..#...#.', '........', '#...#...', '........', '..#...#.', '........'],
  diagonal: ['#.......', '.#......', '..#.....', '...#....', '....#...', '.....#..', '......#.', '.......#'],
  bricks: ['########', '#.......', '#.......', '#.......', '########', '....#...', '....#...', '....#...'],
  weave: ['##...#..', '.##...#.', '..##...#', '#..##...', '.#..##..', '..#..##.', '...#..##', '#...#..#'],
  dark: ['.###.###', '########', '###.###.', '########', '.###.###', '########', '###.###.', '########'],
  checks: ['####....', '####....', '####....', '####....', '....####', '....####', '....####', '....####'],
  spots: ['........', '.##.....', '.##.....', '........', '........', '.....##.', '.....##.', '........'],
  waves: ['##......', '..#....#', '...#..#.', '....##..', '........', '........', '........', '........'],
  grid: ['########', '#.......', '#.......', '#.......', '#.......', '#.......', '#.......', '#.......'],
  lines: ['########', '........', '........', '........', '########', '........', '........', '........'],
  lattice: ['#......#', '.#....#.', '..#..#..', '...##...', '...##...', '..#..#..', '.#....#.', '#......#'],
  confetti: ['#.......', '.....#..', '..#.....', '.......#', '...#....', '......#.', '.#......', '....#...'],
  plain: ['........', '........', '........', '........', '........', '........', '........', '........'],
} as const satisfies Record<string, readonly string[]>;

export type PatternId = keyof typeof PATTERNS;
export const PATTERN_IDS = Object.keys(PATTERNS) as PatternId[];
export const PATTERN_LABELS: Record<PatternId, string> = {
  gray: 'Gray', light: 'Light dots', diagonal: 'Diagonal', bricks: 'Bricks', weave: 'Weave',
  dark: 'Dark', checks: 'Checks', spots: 'Spots', waves: 'Waves', grid: 'Grid', lines: 'Lines', lattice: 'Lattice', confetti: 'Confetti',
  plain: 'Plain',
};

/** A pattern's 64 bits, row by row: 1 is black. */
export function patternBits(id: PatternId): Uint8Array {
  const rows: readonly string[] = PATTERNS[id] ?? PATTERNS.gray;
  return Uint8Array.from(rows.join(''), (c) => (c === '#' ? 1 : 0));
}

/** CSS background value for a pattern, as an SVG data URL (allowed by the CSP's img-src data:). */
export function patternCss(id: PatternId): string {
  const rows = PATTERNS[id] ?? PATTERNS.gray;
  let rects = '';
  rows.forEach((row, y) => [...row].forEach((c, x) => { if (c === '#') rects += `<rect x='${x}' y='${y}' width='1' height='1'/>`; }));
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='8' height='8' shape-rendering='crispEdges'><rect width='8' height='8' fill='white'/>${rects}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}
