import type { PetMode } from './petLogic';

/**
 * Original 16x16 one-bit pixel art of a small chunky cat, facing right.
 * '#' black, '.' white, ' ' transparent. A black outline and white fill keep it visible on any desktop.
 */
const BLANK = '                ';
const head = (eye: string) => [
  '          #   # ',
  ' #       #.###.#',
  ' #       #.....#',
  ` #       #${eye}#`,
  ' ########......#',
  ' #.............#',
  ' #............# ',
  ' #............# ',
  ' ############## ',
];
const OPEN = '...#.';
const SHUT = '..##.';

const LEGS_A = ['  #.#     #.#   ', '  ###     ###   '];
const LEGS_B = [' #.#       #.#  ', ' ###       ###  '];
const PAWS = '  ##        ##  ';
const Z_HIGH = ['           ###  ', '            #   ', '           ###  ', BLANK];
const Z_LOW = [BLANK, '         ###    ', '          #     ', '         ###    '];

const walk = (legs: string[]) => [BLANK, BLANK, BLANK, ...head(OPEN), ...legs, BLANK, BLANK];
const sit = (eye: string, top: string[] = [BLANK, BLANK, BLANK, BLANK]) => [...top, ...head(eye), PAWS, BLANK, BLANK];

export const PET_FRAMES: Record<PetMode, string[][]> = {
  walk: [walk(LEGS_A), walk(LEGS_B)],
  sit: [sit(OPEN), sit(OPEN), sit(OPEN), sit(SHUT)],
  sleep: [sit(SHUT, Z_HIGH), sit(SHUT, Z_LOW)],
};

/** Run-length SVG path of every pixel equal to `ch`, in a 16x16 viewBox. */
export function spritePath(rows: readonly string[], ch: '#' | '.'): string {
  let d = '';
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (row[x] !== ch) continue;
      let end = x;
      while (row[end + 1] === ch) end++;
      d += `M${x} ${y}h${end - x + 1}v1h-${end - x + 1}z`;
      x = end;
    }
  });
  return d;
}

/** Precomputed black and white paths for each frame of each mode. */
export const PET_PATHS: Record<PetMode, { black: string; white: string }[]> = Object.fromEntries(
  Object.entries(PET_FRAMES).map(([mode, frames]) => [mode, frames.map((f) => ({ black: spritePath(f, '#'), white: spritePath(f, '.') }))]),
) as Record<PetMode, { black: string; white: string }[]>;
