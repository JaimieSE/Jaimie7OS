import { clampRect, MENU_BAR_HEIGHT, MIN_VISIBLE, TITLE_BAR_HEIGHT, type Rect, type Size } from './geometry';
import { HALF_SNAP_ZONE, halfRect, halfSideAt, SNAP_DISTANCE, snapRect } from './snap';

const vp: Size = { width: 1280, height: 800 };
const min: Size = { width: 200, height: 100 };

/** The title bar can be grabbed: below the menu bar and with part of it on screen. */
function reachable(r: Rect, viewport: Size) {
  expect(r.y).toBeGreaterThanOrEqual(MENU_BAR_HEIGHT);
  expect(r.y).toBeLessThanOrEqual(viewport.height - TITLE_BAR_HEIGHT);
  expect(r.x + r.width).toBeGreaterThanOrEqual(Math.min(MIN_VISIBLE, r.width));
  expect(r.x).toBeLessThanOrEqual(viewport.width - Math.min(MIN_VISIBLE, viewport.width));
}

describe('snapRect', () => {
  it('leaves a window alone when no edge is near', () => {
    const r = { x: 300, y: 200, width: 400, height: 300 };
    expect(snapRect(r, min, [], vp)).toEqual(r);
  });

  it('snaps to the left screen edge and just below the menu bar', () => {
    expect(snapRect({ x: 6, y: MENU_BAR_HEIGHT + 7, width: 400, height: 300 }, min, [], vp)).toMatchObject({ x: 0, y: MENU_BAR_HEIGHT });
  });

  it('snaps the right and bottom edges to the screen edges', () => {
    const r = snapRect({ x: 1280 - 400 - 5, y: 800 - 300 + 8, width: 400, height: 300 }, min, [], vp);
    expect(r).toMatchObject({ x: 880, y: 500 });
  });

  it('snaps to several edges at once', () => {
    const other = { x: 500, y: 100, width: 300, height: 400 };
    // Left edge near the other's right edge, top near the other's top.
    const r = snapRect({ x: 805, y: 104, width: 200, height: 150 }, min, [other], vp);
    expect(r).toMatchObject({ x: 800, y: 100 });
  });

  it('snaps the right edge to the left edge of a window beside it', () => {
    const other = { x: 500, y: 100, width: 300, height: 400 };
    expect(snapRect({ x: 293, y: 200, width: 200, height: 150 }, min, [other], vp).x).toBe(300);
  });

  it('ignores windows that are not beside it', () => {
    const other = { x: 500, y: 600, width: 300, height: 100 };
    expect(snapRect({ x: 805, y: 100, width: 200, height: 150 }, min, [other], vp).x).toBe(805);
  });

  it('snaps to the nearest edge and not beyond SNAP_DISTANCE', () => {
    expect(snapRect({ x: SNAP_DISTANCE, y: 300, width: 300, height: 200 }, min, [], vp).x).toBe(0);
    expect(snapRect({ x: SNAP_DISTANCE + 1, y: 300, width: 300, height: 200 }, min, [], vp).x).toBe(SNAP_DISTANCE + 1);
  });

  it('clamps a window dragged off screen so its title bar stays reachable', () => {
    const r = snapRect({ x: -5000, y: -300, width: 400, height: 300 }, min, [], vp);
    expect(r).toEqual(clampRect({ x: -5000, y: -300, width: 400, height: 300 }, min, vp));
    reachable(r, vp);
  });

  it('handles a window larger than the screen', () => {
    const r = snapRect({ x: 3, y: 25, width: 3000, height: 2000 }, min, [], vp);
    expect(r).toMatchObject({ x: 0, y: MENU_BAR_HEIGHT, width: 1280, height: 780 });
    reachable(r, vp);
  });

  it('keeps the title bar reachable on a tiny screen', () => {
    const tiny = { width: 30, height: 30 };
    const r = snapRect({ x: 500, y: 500, width: 300, height: 200 }, min, [{ x: 0, y: 0, width: 10, height: 10 }], tiny);
    expect(r.y).toBe(MENU_BAR_HEIGHT);
    expect(r.width).toBe(30);
    expect(r.x).toBe(0);
  });
});

describe('halfSideAt', () => {
  it('finds the left and right edges within HALF_SNAP_ZONE', () => {
    expect(halfSideAt(0, 1280)).toBe('left');
    expect(halfSideAt(HALF_SNAP_ZONE, 1280)).toBe('left');
    expect(halfSideAt(HALF_SNAP_ZONE + 1, 1280)).toBeNull();
    expect(halfSideAt(640, 1280)).toBeNull();
    expect(halfSideAt(1279, 1280)).toBe('right');
    expect(halfSideAt(1279 - HALF_SNAP_ZONE, 1280)).toBe('right');
    expect(halfSideAt(1278 - HALF_SNAP_ZONE, 1280)).toBeNull();
  });

  it('treats pointers past the screen edge as at the edge', () => {
    expect(halfSideAt(-20, 1280)).toBe('left');
    expect(halfSideAt(5000, 1280)).toBe('right');
  });

  it('rejects malformed input', () => {
    expect(halfSideAt(Number.NaN, 1280)).toBeNull();
    expect(halfSideAt(0, 0)).toBeNull();
    expect(halfSideAt(0, Number.NaN)).toBeNull();
  });
});

describe('halfRect', () => {
  it('fills the left and right halves below the menu bar', () => {
    expect(halfRect('left', min, vp)).toEqual({ x: 0, y: MENU_BAR_HEIGHT, width: 640, height: 780 });
    expect(halfRect('right', min, vp)).toEqual({ x: 640, y: MENU_BAR_HEIGHT, width: 640, height: 780 });
  });

  it('covers an odd-width screen with no gap', () => {
    const odd = { width: 1001, height: 600 };
    const l = halfRect('left', min, odd);
    const r = halfRect('right', min, odd);
    expect(l.x + l.width).toBe(r.x);
    expect(r.x + r.width).toBe(1001);
  });

  it('keeps the minimum width against the chosen side', () => {
    const narrow = { width: 390, height: 700 };
    const wide = { width: 300, height: 160 };
    expect(halfRect('left', wide, narrow)).toEqual({ x: 0, y: MENU_BAR_HEIGHT, width: 300, height: 680 });
    expect(halfRect('right', wide, narrow)).toEqual({ x: 90, y: MENU_BAR_HEIGHT, width: 300, height: 680 });
  });

  it('keeps the title bar reachable when the minimum is bigger than the screen', () => {
    const tiny = { width: 120, height: 60 };
    for (const side of ['left', 'right'] as const) {
      const r = halfRect(side, { width: 400, height: 300 }, tiny);
      expect(r).toEqual({ x: 0, y: MENU_BAR_HEIGHT, width: 120, height: 40 });
      reachable(r, tiny);
    }
  });
});
