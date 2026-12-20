import { ovalSpans } from './paintCore';
import type { ToolId } from './paintState';

/**
 * Paint's own 16x16 tool icons, drawn for SEVEN OS. '#' black, '.' white, ' ' transparent.
 * The geometric ones are built from the same shape code the tools use.
 */
const blank = () => Array.from({ length: 16 }, () => [...' '.repeat(16)]);
const rows = (g: string[][]) => g.map((r) => r.join(''));

function frame(filled: boolean, oval: boolean): string[] {
  const g = blank();
  const x0 = 1, y0 = 3, w = 14, h = 10;
  const spans = oval ? ovalSpans(w, h) : Array.from({ length: h }, (): [number, number] => [0, w - 1]);
  const covered = (i: number, j: number) => {
    const s = spans[j];
    return s !== undefined && i >= s[0] && i <= s[1];
  };
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      if (!covered(i, j)) continue;
      const edge = !covered(i - 1, j) || !covered(i + 1, j) || !covered(i, j - 1) || !covered(i, j + 1);
      g[y0 + j]![x0 + i] = edge || (filled && (i + j) % 2 === 0) ? '#' : '.';
    }
  return rows(g);
}

function dashed(): string[] {
  const g = blank();
  for (let k = 1; k <= 14; k++) {
    const on = (k - 1) % 3 !== 2 ? '#' : ' ';
    g[2]![k] = on;
    g[13]![k] = on;
    if (k >= 2 && k <= 13) {
      g[k]![1] = on;
      g[k]![14] = on;
    }
  }
  return rows(g);
}

function line(): string[] {
  const g = blank();
  for (let k = 1; k <= 14; k++) g[k]![15 - k] = '#';
  return rows(g);
}

export const TOOL_ICONS: Record<ToolId, readonly string[]> = {
  select: dashed(),
  pencil: [
    '                ', '            ##  ', '           #..# ', '          #...# ',
    '         #...#  ', '        #...#   ', '       #...#    ', '      #...#     ',
    '     #...#      ', '    #...#       ', '   #...#        ', '   ##.#         ',
    '  ####          ', '  ##            ', '                ', '                ',
  ],
  eraser: [
    '                ', '                ', '       ######## ', '      #......## ',
    '     #......#.# ', '    #......#..# ', '   #......#..#  ', '  ########..#   ',
    '  #......#.#    ', '  #......##     ', '  ########      ', '                ',
    '                ', '                ', '                ', '                ',
  ],
  brush: [
    '                ', '           ##   ', '          #..#  ', '         #..#   ',
    '        #..#    ', '       #..#     ', '      ####      ', '     #...#      ',
    '    #....#      ', '   #....#       ', '   #...#        ', '  #...#         ',
    '  ####          ', '                ', '                ', '                ',
  ],
  fill: [
    '                ', '      ##        ', '     #..#       ', '    #....#      ',
    '   #..#...#     ', '  #..#.#...#    ', '  #.#...#...#   ', '   #.....#..##  ',
    '    #.....###.# ', '     #...#  #.# ', '      #.#   #.# ', '       #    #.# ',
    '             #  ', '                ', '                ', '                ',
  ],
  line: line(),
  rect: frame(false, false),
  'rect-filled': frame(true, false),
  oval: frame(false, true),
  'oval-filled': frame(true, true),
};

function toPath(icon: readonly string[], ch: string): string {
  let d = '';
  icon.forEach((row, y) => {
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

export function ToolIcon({ tool }: { tool: ToolId }) {
  const icon = TOOL_ICONS[tool];
  return (
    <svg className="s7-paint__icon" width={16} height={16} viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden="true">
      <path d={toPath(icon, '.')} className="s7-icon__white" />
      <path d={toPath(icon, '#')} className="s7-icon__black" />
    </svg>
  );
}
