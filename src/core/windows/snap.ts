import { clampRect, MENU_BAR_HEIGHT, type Rect, type Size } from './geometry';

/** Window edges this close to a screen edge or another window's edge snap to it while dragging. */
export const SNAP_DISTANCE = 8;
/** Releasing a drag with the pointer this close to the left or right screen edge fills that half. */
export const HALF_SNAP_ZONE = 4;

export type HalfSide = 'left' | 'right';

/** The closest offset that lines one of `edges` up with one of `lines`, if any is within `distance`. */
function nearest(edges: number[], lines: number[], distance: number): number {
  let best = 0;
  let bestAbs = Infinity;
  for (const e of edges)
    for (const l of lines) {
      const d = l - e;
      if (Math.abs(d) <= distance && Math.abs(d) < bestAbs) {
        best = d;
        bestAbs = Math.abs(d);
      }
    }
  return best;
}

const overlaps = (a0: number, a1: number, b0: number, b1: number, slack: number) => a0 <= b1 + slack && b0 <= a1 + slack;

/**
 * Where a dragged window lands: its edges snap to the screen edges (the top one is just below the
 * menu bar) and to the edges of `others` that are beside it. The result always goes through clampRect.
 */
export function snapRect(r: Rect, min: Size, others: Rect[], viewport: Size, distance = SNAP_DISTANCE): Rect {
  const xLines = [0, viewport.width];
  const yLines = [MENU_BAR_HEIGHT, viewport.height];
  for (const o of others) {
    // Only windows level with this one (or in line with it) attract its edges.
    if (overlaps(r.y, r.y + r.height, o.y, o.y + o.height, distance)) xLines.push(o.x, o.x + o.width);
    if (overlaps(r.x, r.x + r.width, o.x, o.x + o.width, distance)) yLines.push(o.y, o.y + o.height);
  }
  const dx = nearest([r.x, r.x + r.width], xLines, distance);
  const dy = nearest([r.y, r.y + r.height], yLines, distance);
  return clampRect({ ...r, x: r.x + dx, y: r.y + dy }, min, viewport);
}

/** The half of the screen the pointer asks for: within HALF_SNAP_ZONE of the left or right edge. */
export function halfSideAt(pointerX: number, viewportWidth: number): HalfSide | null {
  if (!Number.isFinite(pointerX) || !(viewportWidth > 0)) return null;
  if (pointerX <= HALF_SNAP_ZONE) return 'left';
  if (pointerX >= viewportWidth - 1 - HALF_SNAP_ZONE) return 'right';
  return null;
}

/**
 * The left or right half of the screen below the menu bar. A window whose minimum is wider than
 * half the screen keeps its minimum and stays against that side.
 */
export function halfRect(side: HalfSide, min: Size, viewport: Size): Rect {
  const half = Math.floor(viewport.width / 2);
  const width = Math.min(Math.max(side === 'left' ? half : viewport.width - half, min.width), viewport.width);
  const x = side === 'left' ? 0 : viewport.width - width;
  return clampRect({ x, y: MENU_BAR_HEIGHT, width, height: viewport.height - MENU_BAR_HEIGHT }, min, viewport);
}
