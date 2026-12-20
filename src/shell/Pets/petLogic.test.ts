import { FRAME_COUNT, initialPet, MAX_DT, PET_SIZE, PET_SPEED, safeBounds, sittingPet, stepPet, type PetBounds, type PetState } from './petLogic';
import { PET_FRAMES } from './sprites';

const BOUNDS: PetBounds = { left: 0, top: 20, right: 800, bottom: 600 };
const FLOOR = 600 - PET_SIZE;
const fixed = (v: number) => () => v;
/** A small seeded generator so runs are repeatable. */
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}
const walker = (over: Partial<PetState> = {}): PetState => ({ x: 100, y: FLOOR, dir: 1, mode: 'walk', frame: 0, modeMs: 5000, frameMs: 0, ...over });

function inside(p: PetState, b: PetBounds) {
  const s = safeBounds(b);
  expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true);
  expect(p.x).toBeGreaterThanOrEqual(s.left);
  expect(p.x).toBeLessThanOrEqual(Math.max(s.left, s.right - PET_SIZE));
  expect(p.y).toBeGreaterThanOrEqual(s.top);
  expect(p.y).toBeLessThanOrEqual(Math.max(s.top, s.bottom - PET_SIZE));
  expect(p.frame).toBeGreaterThanOrEqual(0);
  expect(p.frame).toBeLessThan(FRAME_COUNT[p.mode]);
}

describe('initialPet', () => {
  it('stands on the floor inside the bounds', () => {
    expect(initialPet(BOUNDS, fixed(0))).toMatchObject({ x: 0, y: FLOOR, mode: 'walk', dir: -1 });
    const p = initialPet(BOUNDS, fixed(0.999));
    expect(p.x).toBeGreaterThan(760);
    expect(p.x).toBeLessThanOrEqual(800 - PET_SIZE);
    expect(p.dir).toBe(1);
  });

  it('copes with a bad random source and bad bounds', () => {
    for (const r of [NaN, -5, 5, Infinity]) inside(initialPet(BOUNDS, fixed(r)), BOUNDS);
    const p = initialPet({ left: NaN, top: 20, right: -100, bottom: 0 }, fixed(0.5));
    expect(p).toMatchObject({ x: 0, y: 20 });
  });
});

describe('stepPet', () => {
  it('walks at a steady speed', () => {
    const p = stepPet(walker(), 100, BOUNDS, fixed(0));
    expect(p.x).toBeCloseTo(100 + PET_SPEED / 10);
    expect(p.y).toBe(FLOOR);
    expect(stepPet(walker({ dir: -1 }), 100, BOUNDS, fixed(0)).x).toBeCloseTo(100 - PET_SPEED / 10);
  });

  it('turns round at either edge', () => {
    const right = stepPet(walker({ x: 800 - PET_SIZE - 1 }), 100, BOUNDS, fixed(0));
    expect(right).toMatchObject({ x: 800 - PET_SIZE, dir: -1 });
    const left = stepPet(walker({ x: 1, dir: -1 }), 100, BOUNDS, fixed(0));
    expect(left).toMatchObject({ x: 0, dir: 1 });
  });

  it('does not move while sitting or sleeping', () => {
    for (const mode of ['sit', 'sleep'] as const) expect(stepPet(walker({ mode }), 100, BOUNDS, fixed(0)).x).toBe(100);
  });

  it('cycles walking frames', () => {
    let p = walker();
    p = stepPet(p, 100, BOUNDS, fixed(0));
    expect(p.frame).toBe(0);
    p = stepPet(p, 100, BOUNDS, fixed(0));
    expect(p.frame).toBe(1);
  });

  it('sits when a walk ends, then sleeps or walks, and wakes up to sit', () => {
    expect(stepPet(walker({ modeMs: 50 }), 100, BOUNDS, fixed(0)).mode).toBe('sit');
    expect(stepPet(walker({ mode: 'sit', modeMs: 50 }), 100, BOUNDS, fixed(0)).mode).toBe('sleep');
    expect(stepPet(walker({ mode: 'sit', modeMs: 50 }), 100, BOUNDS, fixed(0.9)).mode).toBe('walk');
    expect(stepPet(walker({ mode: 'sleep', modeMs: 50 }), 100, BOUNDS, fixed(0.9)).mode).toBe('sit');
  });

  it('caps a huge step (hidden tab) so the pet cannot jump', () => {
    const p = stepPet(walker(), 1e9, BOUNDS, fixed(0));
    expect(p.x).toBeCloseTo(100 + (PET_SPEED * MAX_DT) / 1000);
  });

  it('ignores NaN, negative and infinite steps', () => {
    for (const dt of [NaN, -1000, -Infinity, Infinity]) expect(stepPet(walker(), dt, BOUNDS, fixed(0)).x).toBe(100);
  });

  it('moves back inside when the desktop shrinks', () => {
    const small = { left: 0, top: 20, right: 300, bottom: 200 };
    const p = stepPet(walker({ x: 700, y: FLOOR }), 16, small, fixed(0));
    inside(p, small);
    expect(p.y).toBe(200 - PET_SIZE);
  });

  it('stays in a desktop smaller than itself, or with zero, negative or NaN bounds', () => {
    for (const b of [
      { left: 0, top: 20, right: 10, bottom: 25 },
      { left: 0, top: 0, right: 0, bottom: 0 },
      { left: 50, top: 20, right: -50, bottom: -100 },
      { left: NaN, top: NaN, right: NaN, bottom: NaN },
    ]) {
      const p = stepPet(walker(), 16, b, fixed(0));
      inside(p, b);
    }
  });

  it('repairs a corrupt state', () => {
    const bad = { x: NaN, y: 'x', dir: 7, mode: 'fly', frame: 99, modeMs: Infinity, frameMs: -3 } as unknown as PetState;
    const p = stepPet(bad, 16, BOUNDS, fixed(0.5));
    inside(p, BOUNDS);
    expect(['walk', 'sit', 'sleep']).toContain(p.mode);
    expect([1, -1]).toContain(p.dir);
  });

  it('is deterministic for the same random source and stays in bounds over a long run', () => {
    const run = () => {
      const rand = seeded(42);
      let p = initialPet(BOUNDS, rand);
      const seen = new Set<string>();
      for (let i = 0; i < 20000; i++) {
        p = stepPet(p, 16, BOUNDS, rand);
        seen.add(p.mode);
      }
      return { p, seen };
    };
    const a = run();
    expect(run().p).toEqual(a.p);
    inside(a.p, BOUNDS);
    expect([...a.seen].sort()).toEqual(['sit', 'sleep', 'walk']);
  });
});

describe('sittingPet', () => {
  it('sits on the floor inside the bounds', () => {
    const p = sittingPet(walker({ x: 5000, mode: 'walk', frame: 1 }), BOUNDS);
    expect(p).toMatchObject({ x: 800 - PET_SIZE, y: FLOOR, mode: 'sit', frame: 0 });
  });
});

describe('sprites', () => {
  it('has a 16x16 grid of known characters for every frame', () => {
    for (const mode of ['walk', 'sit', 'sleep'] as const) {
      expect(PET_FRAMES[mode]).toHaveLength(FRAME_COUNT[mode]);
      for (const f of PET_FRAMES[mode]) {
        expect(f).toHaveLength(16);
        for (const row of f) expect(row).toMatch(/^[#. ]{16}$/);
      }
    }
  });
});
