import { MENU_BAR_HEIGHT } from '../../core/windows/geometry';
import { clampIcon, defaultPosition, DESKTOP_ITEMS, ICON_METRICS, snapPosition } from './desktopItems';

const vp = { width: 1280, height: 800 };

describe.each(['large', 'small'] as const)('desktop icon layout at %s size', (size) => {
  const m = ICON_METRICS[size];

  it('lays out a right-hand column spaced by the grid, Trash in the corner', () => {
    const ys = DESKTOP_ITEMS.filter((d) => d.id !== 'trash').map((d) => defaultPosition(d.id, vp, size).y);
    ys.slice(1).forEach((y, i) => expect(y - ys[i]!).toBe(m.grid));
    expect(defaultPosition('hd', vp, size).x).toBe(vp.width - m.width - 8);
    expect(defaultPosition('trash', vp, size)).toEqual({ x: vp.width - m.width - 8, y: vp.height - m.height - 8 });
  });

  it('snaps to its own grid and is idempotent', () => {
    const p = snapPosition({ x: 333, y: 333 }, vp, size);
    expect((p.x - 8) % m.grid).toBe(0);
    expect((p.y - MENU_BAR_HEIGHT - 8) % m.grid).toBe(0);
    expect(snapPosition(p, vp, size)).toEqual(p);
  });

  it('keeps default positions on the grid', () => {
    const p = defaultPosition('about', vp, size);
    expect(snapPosition(p, { width: p.x + m.width + 8 + m.grid, height: 2000 }, size).y).toBe(p.y);
  });

  it('keeps icons fully on screen, even with hostile input', () => {
    for (const p of [{ x: -500, y: -500 }, { x: 1e9, y: 1e9 }, { x: 5000, y: 0 }]) {
      const c = snapPosition(p, vp, size);
      expect(c.x).toBeGreaterThanOrEqual(0);
      expect(c.x).toBeLessThanOrEqual(vp.width - m.width);
      expect(c.y).toBeGreaterThanOrEqual(MENU_BAR_HEIGHT);
      expect(c.y).toBeLessThanOrEqual(vp.height - m.height);
    }
    expect(clampIcon({ x: 10, y: 10 }, { width: 10, height: 10 }, size)).toEqual({ x: 0, y: MENU_BAR_HEIGHT });
  });
});

it('uses a tighter grid for small icons', () => {
  expect(ICON_METRICS.small.grid).toBeLessThan(ICON_METRICS.large.grid);
  expect(ICON_METRICS.large).toEqual({ grid: 80, width: 76, height: 56 });
});
