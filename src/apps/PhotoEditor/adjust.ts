/**
 * Photo adjustments as pure functions on RGBA pixels. Nothing here touches the DOM, so every
 * adjustment can be unit-tested and run in chunks (see applyChunked) to keep the UI responsive.
 */
import { MAX_IMAGE_SIDE } from '../../core/filesystem/imageInfo';

export interface Pixels {
  width: number;
  height: number;
  /** RGBA, row by row, width * height * 4 bytes. */
  data: Uint8ClampedArray;
}

export interface Rect { x: number; y: number; width: number; height: number }

export type Adjustment =
  | { kind: 'tone'; brightness: number; contrast: number }
  | { kind: 'grayscale' }
  | { kind: 'invert' }
  | { kind: 'threshold'; level: number }
  | { kind: 'rotate-left' }
  | { kind: 'rotate-right' }
  | { kind: 'flip-horizontal' }
  | { kind: 'flip-vertical' }
  | { kind: 'crop'; rect: Rect };

/** Slider range for brightness and contrast. */
export const TONE_MIN = -100;
export const TONE_MAX = 100;

/** Rows [y0, y1) of the output, written from `src` into `out`. */
type RowFn = (src: Pixels, out: Uint8ClampedArray, y0: number, y1: number) => void;
interface Plan { width: number; height: number; rows: RowFn }

const clampInt = (n: number, lo: number, hi: number) => (Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : 0);

/** True if `p` is a well-formed image no bigger than 4096 x 4096. */
export function validPixels(p: Pixels): boolean {
  return (
    Number.isInteger(p.width) && Number.isInteger(p.height) &&
    p.width > 0 && p.height > 0 && p.width <= MAX_IMAGE_SIDE && p.height <= MAX_IMAGE_SIDE &&
    p.data instanceof Uint8ClampedArray && p.data.length === p.width * p.height * 4
  );
}

/** A 256-entry table for brightness then contrast, both -100 to 100. */
export function toneTable(brightness: number, contrast: number): Uint8ClampedArray {
  const b = clampInt(brightness, TONE_MIN, TONE_MAX) * 2.55;
  const c = clampInt(contrast, TONE_MIN, TONE_MAX) * 2.55;
  // The usual contrast curve: 0 leaves values alone, -100 flattens to mid grey, 100 is close to a threshold.
  const f = (259 * (c + 255)) / (255 * (259 - c));
  const t = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v++) t[v] = Math.round(f * (Math.min(255, Math.max(0, v + b)) - 128) + 128);
  return t;
}

const luma = (r: number, g: number, b: number) => Math.round(0.299 * r + 0.587 * g + 0.114 * b);

/** Same size, each pixel mapped on its own. */
function perPixel(src: Pixels, map: (d: Uint8ClampedArray, o: Uint8ClampedArray, i: number) => void): Plan {
  return {
    width: src.width,
    height: src.height,
    rows: (s, out, y0, y1) => {
      const d = s.data;
      for (let i = y0 * s.width * 4, end = y1 * s.width * 4; i < end; i += 4) map(d, out, i);
    },
  };
}

/** Output size (w, h); `from(x, y)` gives the source pixel index for output pixel (x, y). */
function remap(width: number, height: number, from: (x: number, y: number) => number): Plan {
  return {
    width,
    height,
    rows: (s, out, y0, y1) => {
      const d = s.data;
      for (let y = y0; y < y1; y++)
        for (let x = 0; x < width; x++) {
          const o = (y * width + x) * 4;
          const i = from(x, y) * 4;
          out[o] = d[i]!;
          out[o + 1] = d[i + 1]!;
          out[o + 2] = d[i + 2]!;
          out[o + 3] = d[i + 3]!;
        }
    },
  };
}

/** Clamps a selection to the image, in whole pixels. Null if nothing of it is inside. */
export function clampCrop(rect: Rect, width: number, height: number): Rect | null {
  const vals = [rect.x, rect.y, rect.width, rect.height];
  if (!vals.every(Number.isFinite)) return null;
  const x0 = clampInt(Math.min(rect.x, rect.x + rect.width), 0, width);
  const y0 = clampInt(Math.min(rect.y, rect.y + rect.height), 0, height);
  const x1 = clampInt(Math.max(rect.x, rect.x + rect.width), 0, width);
  const y1 = clampInt(Math.max(rect.y, rect.y + rect.height), 0, height);
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, width: x1 - x0, height: y1 - y0 } : null;
}

function plan(src: Pixels, adj: Adjustment): Plan {
  const { width: w, height: h } = src;
  switch (adj.kind) {
    case 'tone': {
      const t = toneTable(adj.brightness, adj.contrast);
      return perPixel(src, (d, o, i) => {
        o[i] = t[d[i]!]!;
        o[i + 1] = t[d[i + 1]!]!;
        o[i + 2] = t[d[i + 2]!]!;
        o[i + 3] = d[i + 3]!;
      });
    }
    case 'invert':
      return perPixel(src, (d, o, i) => {
        o[i] = 255 - d[i]!;
        o[i + 1] = 255 - d[i + 1]!;
        o[i + 2] = 255 - d[i + 2]!;
        o[i + 3] = d[i + 3]!;
      });
    case 'grayscale':
      return perPixel(src, (d, o, i) => {
        const v = luma(d[i]!, d[i + 1]!, d[i + 2]!);
        o[i] = v;
        o[i + 1] = v;
        o[i + 2] = v;
        o[i + 3] = d[i + 3]!;
      });
    case 'threshold': {
      const level = clampInt(adj.level, 0, 256);
      return perPixel(src, (d, o, i) => {
        const v = luma(d[i]!, d[i + 1]!, d[i + 2]!) >= level ? 255 : 0;
        o[i] = v;
        o[i + 1] = v;
        o[i + 2] = v;
        o[i + 3] = d[i + 3]!;
      });
    }
    case 'rotate-right': // clockwise: source (x, y) lands at (h - 1 - y, x)
      return remap(h, w, (x, y) => (h - 1 - x) * w + y);
    case 'rotate-left': // anticlockwise: source (x, y) lands at (y, w - 1 - x)
      return remap(h, w, (x, y) => x * w + (w - 1 - y));
    case 'flip-horizontal':
      return remap(w, h, (x, y) => y * w + (w - 1 - x));
    case 'flip-vertical':
      return remap(w, h, (x, y) => (h - 1 - y) * w + x);
    case 'crop': {
      const r = clampCrop(adj.rect, w, h);
      if (!r) throw new RangeError('The selection is outside the photo.');
      return remap(r.width, r.height, (x, y) => (y + r.y) * w + (x + r.x));
    }
  }
}

function checked(src: Pixels) {
  if (!validPixels(src)) throw new RangeError('This photo is damaged or too big.');
}

/** Applies an adjustment in one go. Returns new pixels; `src` is not changed. */
export function apply(src: Pixels, adj: Adjustment): Pixels {
  checked(src);
  const p = plan(src, adj);
  const data = new Uint8ClampedArray(p.width * p.height * 4);
  p.rows(src, data, 0, p.height);
  return { width: p.width, height: p.height, data };
}

/** Lets the browser paint and handle input between chunks. */
export const nextTask = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

export interface ChunkOptions {
  /** Stops the work; the result is then null. */
  signal?: AbortSignal;
  /** Roughly how many pixels to process before yielding. */
  chunkPixels?: number;
  /** Waits between chunks. Defaults to a macrotask (setTimeout 0). */
  pause?: () => Promise<void>;
}

/** Like apply, but a few rows at a time with a pause between, so a big photo doesn't freeze the page. */
export async function applyChunked(src: Pixels, adj: Adjustment, options: ChunkOptions = {}): Promise<Pixels | null> {
  const { signal, chunkPixels = 1 << 18, pause = nextTask } = options;
  checked(src);
  const p = plan(src, adj);
  const data = new Uint8ClampedArray(p.width * p.height * 4);
  const rows = Math.max(1, Math.floor(Math.max(1, chunkPixels) / p.width));
  for (let y = 0; y < p.height; y += rows) {
    if (signal?.aborted) return null;
    p.rows(src, data, y, Math.min(p.height, y + rows));
    if (y + rows < p.height) await pause();
  }
  return signal?.aborted ? null : { width: p.width, height: p.height, data };
}

// Named helpers, mostly for tests and readability.
export const brightness = (p: Pixels, amount: number) => apply(p, { kind: 'tone', brightness: amount, contrast: 0 });
export const contrast = (p: Pixels, amount: number) => apply(p, { kind: 'tone', brightness: 0, contrast: amount });
export const grayscale = (p: Pixels) => apply(p, { kind: 'grayscale' });
export const invert = (p: Pixels) => apply(p, { kind: 'invert' });
export const threshold = (p: Pixels, level = 128) => apply(p, { kind: 'threshold', level });
export const rotateLeft = (p: Pixels) => apply(p, { kind: 'rotate-left' });
export const rotateRight = (p: Pixels) => apply(p, { kind: 'rotate-right' });
export const flipHorizontal = (p: Pixels) => apply(p, { kind: 'flip-horizontal' });
export const flipVertical = (p: Pixels) => apply(p, { kind: 'flip-vertical' });
export const crop = (p: Pixels, rect: Rect) => apply(p, { kind: 'crop', rect });
