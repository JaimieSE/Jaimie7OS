/** Pure behaviour for the desktop pet: no DOM, no timers, randomness injected. */

export type PetMode = 'walk' | 'sit' | 'sleep';

export interface PetState {
  /** Page coordinates of the sprite's top-left corner. */
  x: number;
  y: number;
  /** 1 faces right, -1 faces left. */
  dir: 1 | -1;
  mode: PetMode;
  /** Animation frame within the mode, 0-based. */
  frame: number;
  /** Time left in the current mode. */
  modeMs: number;
  /** Time spent on the current frame. */
  frameMs: number;
}

/** The area the pet may use: the desktop below the menu bar. */
export interface PetBounds { left: number; top: number; right: number; bottom: number }

export type Rand = () => number;

/** Sprite size on screen (16x16 pixel art drawn at 2x). */
export const PET_SIZE = 32;
/** Walking speed in pixels per second. */
export const PET_SPEED = 36;
/** Longest step simulated at once, so a hidden tab or a slow frame can't make the pet jump. */
export const MAX_DT = 100;

export const FRAME_MS: Record<PetMode, number> = { walk: 180, sit: 500, sleep: 700 };
export const FRAME_COUNT: Record<PetMode, number> = { walk: 2, sit: 4, sleep: 2 };
/** How long each mode lasts: [min, max) in milliseconds. */
const DURATION: Record<PetMode, [number, number]> = { walk: [4000, 10000], sit: [2000, 5000], sleep: [6000, 12000] };

const finite = (n: unknown, fallback: number) => (typeof n === 'number' && Number.isFinite(n) ? n : fallback);
const clamp = (n: number, lo: number, hi: number) => Math.min(Math.max(n, lo), Math.max(lo, hi));

/** A random number in [0, 1), whatever the injected source returns. */
function roll(rand: Rand): number {
  const r = finite(rand(), 0);
  return r < 0 ? 0 : r >= 1 ? 0.999999 : r;
}

function duration(mode: PetMode, rand: Rand): number {
  const [lo, hi] = DURATION[mode];
  return lo + roll(rand) * (hi - lo);
}

/** Makes bounds usable: non-finite edges become 0 and right/bottom are never above left/top. */
export function safeBounds(b: Partial<PetBounds> | null | undefined): PetBounds {
  const left = finite(b?.left, 0);
  const top = finite(b?.top, 0);
  return { left, top, right: Math.max(left, finite(b?.right, left)), bottom: Math.max(top, finite(b?.bottom, top)) };
}

/** Where the pet may stand: x range and the floor (the bottom of the desktop). */
function limits(b: PetBounds) {
  return { minX: b.left, maxX: Math.max(b.left, b.right - PET_SIZE), floor: Math.max(b.top, b.bottom - PET_SIZE) };
}

/** A new pet standing on the floor at a random spot, about to walk. */
export function initialPet(bounds: Partial<PetBounds>, rand: Rand): PetState {
  const b = safeBounds(bounds);
  const { minX, maxX, floor } = limits(b);
  return {
    x: Math.round(minX + roll(rand) * (maxX - minX)),
    y: floor,
    dir: roll(rand) < 0.5 ? -1 : 1,
    mode: 'walk',
    frame: 0,
    modeMs: duration('walk', rand),
    frameMs: 0,
  };
}

function nextMode(mode: PetMode, rand: Rand): PetMode {
  const r = roll(rand);
  if (mode === 'walk') return r < 0.7 ? 'sit' : 'walk';
  if (mode === 'sit') return r < 0.4 ? 'sleep' : 'walk';
  return 'sit'; // waking up
}

/**
 * Advances the pet by `dtMs`. Walks along the floor, turns at the edges, now and then sits or
 * sleeps. Always returns a pet inside `bounds`; bad input (NaN, negative or huge dt, shrunken or
 * inverted bounds, a corrupt state) gives a sensible pet rather than NaN or a jump.
 */
export function stepPet(state: PetState, dtMs: number, bounds: Partial<PetBounds>, rand: Rand): PetState {
  const b = safeBounds(bounds);
  const { minX, maxX, floor } = limits(b);
  const dt = clamp(finite(dtMs, 0), 0, MAX_DT);
  const mode: PetMode = state && (state.mode === 'walk' || state.mode === 'sit' || state.mode === 'sleep') ? state.mode : 'walk';
  let dir: 1 | -1 = state?.dir === -1 ? -1 : 1;
  let x = clamp(finite(state?.x, minX), minX, maxX);
  let frame = clamp(Math.floor(finite(state?.frame, 0)), 0, FRAME_COUNT[mode] - 1);
  let frameMs = clamp(finite(state?.frameMs, 0), 0, FRAME_MS[mode]);
  let modeMs = clamp(finite(state?.modeMs, 0), 0, DURATION[mode][1]);

  if (mode === 'walk') {
    x += dir * PET_SPEED * (dt / 1000);
    if (x <= minX) { x = minX; dir = 1; }
    else if (x >= maxX) { x = maxX; dir = -1; }
  }

  frameMs += dt;
  if (frameMs >= FRAME_MS[mode]) {
    frameMs -= FRAME_MS[mode];
    frame = (frame + 1) % FRAME_COUNT[mode];
  }

  modeMs -= dt;
  if (modeMs <= 0) {
    const next = nextMode(mode, rand);
    if (next === 'walk' && mode === 'walk' && roll(rand) < 0.5) dir = dir === 1 ? -1 : 1;
    return { x, y: floor, dir, mode: next, frame: 0, frameMs: 0, modeMs: duration(next, rand) };
  }
  return { x, y: floor, dir, mode, frame, frameMs, modeMs };
}

/** The pet kept where it is but moved inside `bounds` (say, after the window shrinks), sitting still. */
export function sittingPet(state: PetState, bounds: Partial<PetBounds>): PetState {
  const { minX, maxX, floor } = limits(safeBounds(bounds));
  return { ...state, x: clamp(finite(state?.x, minX), minX, maxX), y: floor, dir: state?.dir === -1 ? -1 : 1, mode: 'sit', frame: 0, frameMs: 0 };
}
