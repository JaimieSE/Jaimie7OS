import { clampRect, MENU_BAR_HEIGHT, MIN_VISIBLE, TITLE_BAR_HEIGHT } from './geometry';

const vp = { width: 1000, height: 700 };
const min = { width: 200, height: 100 };

describe('clampRect', () => {
  it('leaves a rect that fits alone', () => {
    expect(clampRect({ x: 50, y: 60, width: 300, height: 200 }, min, vp)).toEqual({ x: 50, y: 60, width: 300, height: 200 });
  });

  it('keeps the title bar below the menu bar and above the bottom edge', () => {
    expect(clampRect({ x: 0, y: -500, width: 300, height: 200 }, min, vp).y).toBe(MENU_BAR_HEIGHT);
    expect(clampRect({ x: 0, y: 5000, width: 300, height: 200 }, min, vp).y).toBe(vp.height - TITLE_BAR_HEIGHT);
  });

  it('keeps part of the window on screen horizontally', () => {
    expect(clampRect({ x: -5000, y: 50, width: 300, height: 200 }, min, vp).x).toBe(MIN_VISIBLE - 300);
    expect(clampRect({ x: 5000, y: 50, width: 300, height: 200 }, min, vp).x).toBe(vp.width - MIN_VISIBLE);
  });

  it('enforces the minimum and viewport size', () => {
    const tiny = clampRect({ x: 0, y: 50, width: 10, height: 10 }, min, vp);
    expect([tiny.width, tiny.height]).toEqual([200, 100]);
    const huge = clampRect({ x: 0, y: 50, width: 9999, height: 9999 }, min, vp);
    expect([huge.width, huge.height]).toEqual([1000, 700 - MENU_BAR_HEIGHT]);
  });

  it('keeps the title bar below the menu bar and on screen on a tiny screen', () => {
    const r = clampRect({ x: 500, y: 500, width: 300, height: 200 }, min, { width: 30, height: 30 });
    expect(r).toEqual({ x: 0, y: MENU_BAR_HEIGHT, width: 30, height: 10 });
    const flat = clampRect({ x: 5, y: 5, width: 300, height: 200 }, min, { width: 300, height: 10 });
    expect(flat.y).toBe(MENU_BAR_HEIGHT);
    expect(flat.height).toBe(0);
  });

  it('lets a small screen win over the minimum size', () => {
    const r = clampRect({ x: 48, y: 50, width: 400, height: 230 }, { width: 400, height: 230 }, { width: 390, height: 200 });
    expect([r.width, r.height]).toEqual([390, 200 - MENU_BAR_HEIGHT]);
  });
});
