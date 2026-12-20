/**
 * Paint's pure drawing model: a one-bit picture held as a Uint8Array of 0 (white) and 1 (black),
 * and the tools that change it. No DOM here, so every tool can be unit tested.
 *
 * Every function clips to the picture: points outside it are ignored, never wrapped.
 */

export interface Bitmap {
  readonly width: number;
  readonly height: number;
  /** width * height entries, row by row. 1 is black. */
  readonly pixels: Uint8Array;
}

export interface Point { x: number; y: number }
export interface Rect { x: number; y: number; width: number; height: number }

/** An 8x8 pattern: 64 entries of 0 or 1, row by row. */
export type Pattern = Uint8Array;

export const MAX_SIDE = 1024;
export const DEFAULT_WIDTH = 512;
export const DEFAULT_HEIGHT = 342;

/** A whole number from 1 to MAX_SIDE, or null. */
export function validSide(n: unknown): number | null {
  return typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= MAX_SIDE ? n : null;
}

export function createBitmap(width: number, height: number): Bitmap {
  const w = validSide(width) ?? DEFAULT_WIDTH;
  const h = validSide(height) ?? DEFAULT_HEIGHT;
  return { width: w, height: h, pixels: new Uint8Array(w * h) };
}

export const cloneBitmap = (b: Bitmap): Bitmap => ({ width: b.width, height: b.height, pixels: b.pixels.slice() });

/** Copies `from` into `to` when they are the same size. */
export function copyInto(to: Bitmap, from: Bitmap) {
  if (to.width === from.width && to.height === from.height) to.pixels.set(from.pixels);
}

export const inside = (b: Bitmap, x: number, y: number) => x >= 0 && y >= 0 && x < b.width && y < b.height;

export function getPixel(b: Bitmap, x: number, y: number): 0 | 1 {
  return inside(b, x, y) && b.pixels[y * b.width + x] === 1 ? 1 : 0;
}

export function setPixel(b: Bitmap, x: number, y: number, v: number) {
  if (inside(b, x, y)) b.pixels[y * b.width + x] = v ? 1 : 0;
}

// Patterns ------------------------------------------------------------------------------------

export const SOLID_BLACK: Pattern = new Uint8Array(64).fill(1);
export const SOLID_WHITE: Pattern = new Uint8Array(64);

/** A pattern from 8 rows of 8 characters, '#' black. Anything malformed gives white. */
export function patternFromRows(rows: readonly string[]): Pattern {
  const p = new Uint8Array(64);
  if (rows.length !== 8 || rows.some((r) => r.length !== 8)) return p;
  rows.forEach((row, y) => [...row].forEach((c, x) => (p[y * 8 + x] = c === '#' ? 1 : 0)));
  return p;
}

/** The pattern's value at a picture pixel. Patterns line up with the picture's top left corner. */
export const patternAt = (p: Pattern, x: number, y: number): 0 | 1 => (p[(y & 7) * 8 + (x & 7)] === 1 ? 1 : 0);

const paint = (b: Bitmap, x: number, y: number, p: Pattern) => setPixel(b, x, y, patternAt(p, x, y));

// Lines and stamps ----------------------------------------------------------------------------

/** Every point on the line from a to b (Bresenham), ends included. */
export function linePoints(a: Point, b: Point): Point[] {
  const x0 = Math.round(a.x), y0 = Math.round(a.y), x1 = Math.round(b.x), y1 = Math.round(b.y);
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy, x = x0, y = y0;
  const out: Point[] = [];
  // At most max(dx, -dy) + 1 points.
  for (;;) {
    out.push({ x, y });
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x += sx; }
    if (e2 <= dx) { err += dx; y += sy; }
  }
  return out;
}

/** Pencil: a 1-pixel line between two pointer samples, in `value` (0 white, 1 black). */
export function drawPencil(b: Bitmap, from: Point, to: Point, value: 0 | 1) {
  for (const p of linePoints(from, to)) setPixel(b, p.x, p.y, value);
}

/** A 1-pixel line painted with a pattern (the Line tool). */
export function drawLine(b: Bitmap, from: Point, to: Point, pattern: Pattern) {
  for (const p of linePoints(from, to)) paint(b, p.x, p.y, pattern);
}

export type BrushShape = 'square' | 'round';
export const BRUSH_SIZES = [2, 4, 8] as const;
export type BrushSize = (typeof BRUSH_SIZES)[number];
export const ERASER_SIZE = 10;

/** Offsets covered by a brush of `size` pixels, centred on the pointer. */
export function brushOffsets(shape: BrushShape, size: number): Point[] {
  const s = Number.isFinite(size) ? Math.max(1, Math.min(32, Math.floor(size))) : 1;
  const start = -Math.floor(s / 2);
  const r = s / 2;
  const out: Point[] = [];
  for (let j = 0; j < s; j++)
    for (let i = 0; i < s; i++) {
      const cx = i + 0.5 - r, cy = j + 0.5 - r;
      if (shape === 'square' || cx * cx + cy * cy <= r * r) out.push({ x: start + i, y: start + j });
    }
  return out;
}

function stampLine(from: Point, to: Point, offsets: Point[], put: (x: number, y: number) => void) {
  for (const p of linePoints(from, to)) for (const o of offsets) put(p.x + o.x, p.y + o.y);
}

/** Brush: stamps the brush along the line between two pointer samples, painting with a pattern. */
export function drawBrush(b: Bitmap, from: Point, to: Point, shape: BrushShape, size: number, pattern: Pattern) {
  stampLine(from, to, brushOffsets(shape, size), (x, y) => paint(b, x, y, pattern));
}

/** Eraser: a white square stamped along the line between two pointer samples. */
export function drawEraser(b: Bitmap, from: Point, to: Point, size = ERASER_SIZE) {
  stampLine(from, to, brushOffsets('square', size), (x, y) => setPixel(b, x, y, 0));
}

// Shapes --------------------------------------------------------------------------------------

/** The rectangle with corners a and b, both included. */
export function rectBetween(a: Point, b: Point): Rect {
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, width: Math.abs(a.x - b.x) + 1, height: Math.abs(a.y - b.y) + 1 };
}

/** The part of `r` inside the picture, or null if none. */
export function clipRect(b: Bitmap, r: Rect): Rect | null {
  const x0 = Math.max(0, Math.round(r.x)), y0 = Math.max(0, Math.round(r.y));
  const x1 = Math.min(b.width, Math.round(r.x + r.width)), y1 = Math.min(b.height, Math.round(r.y + r.height));
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, width: x1 - x0, height: y1 - y0 } : null;
}

/**
 * Draws a shape given, per row of its box, the span of columns it covers ([left, right] relative to the box, or null).
 * Filled shapes paint every covered pixel; outlines paint covered pixels next to an uncovered one.
 */
function drawSpans(b: Bitmap, box: Rect, span: (row: number) => [number, number] | null, filled: boolean, pattern: Pattern) {
  const covered = (i: number, j: number) => {
    if (j < 0 || j >= box.height) return false;
    const s = span(j);
    return s !== null && i >= s[0] && i <= s[1];
  };
  const clip = clipRect(b, box);
  if (!clip) return;
  for (let y = clip.y; y < clip.y + clip.height; y++) {
    const j = y - box.y;
    const s = span(j);
    if (!s) continue;
    const from = Math.max(clip.x, box.x + s[0]), to = Math.min(clip.x + clip.width - 1, box.x + s[1]);
    for (let x = from; x <= to; x++) {
      const i = x - box.x;
      if (filled || !covered(i - 1, j) || !covered(i + 1, j) || !covered(i, j - 1) || !covered(i, j + 1)) paint(b, x, y, pattern);
    }
  }
}

/** Rectangle tool: from corner a to corner b, outlined or filled with a pattern. */
export function drawRect(b: Bitmap, a: Point, c: Point, filled: boolean, pattern: Pattern) {
  const box = rectBetween(a, c);
  drawSpans(b, box, () => [0, box.width - 1], filled, pattern);
}

/** The columns an ellipse filling a w x h box covers on each row. Every row covers at least one pixel. */
export function ovalSpans(w: number, h: number): [number, number][] {
  const a = w / 2, bb = h / 2;
  const out: [number, number][] = [];
  for (let j = 0; j < h; j++) {
    const py = j + 0.5 - bb;
    const t = 1 - (py * py) / (bb * bb);
    const hw = t > 0 ? a * Math.sqrt(t) : 0;
    let left = Math.ceil(a - hw - 0.5), right = Math.floor(a + hw - 0.5);
    if (left > right) left = right = Math.floor((w - 1) / 2);
    out.push([Math.max(0, left), Math.min(w - 1, right)]);
  }
  return out;
}

/** Oval tool: the ellipse inside the box from a to c, outlined or filled with a pattern. */
export function drawOval(b: Bitmap, a: Point, c: Point, filled: boolean, pattern: Pattern) {
  const box = rectBetween(a, c);
  const spans = ovalSpans(box.width, box.height);
  drawSpans(b, box, (j) => spans[j] ?? null, filled, pattern);
}

// Fill ----------------------------------------------------------------------------------------

/**
 * Paint bucket: fills the 4-connected area of the colour under (x, y) with a pattern.
 * Iterative scanline fill: no recursion, and the work is bounded by the picture's size
 * (each pixel is marked once, and at most a few seeds are queued per marked span).
 * Returns the number of pixels in the area.
 */
export function floodFill(b: Bitmap, x: number, y: number, pattern: Pattern): number {
  if (!inside(b, x, y)) return 0;
  const { width: w, height: h, pixels } = b;
  const target = pixels[y * w + x];
  const area = new Uint8Array(w * h);
  const stack: number[] = [y * w + x];
  let count = 0;
  while (stack.length > 0) {
    const start = stack.pop()!;
    if (area[start] || pixels[start] !== target) continue;
    const row = Math.floor(start / w);
    const base = row * w;
    let l = start - base, r = l;
    while (l > 0 && !area[base + l - 1] && pixels[base + l - 1] === target) l--;
    while (r < w - 1 && !area[base + r + 1] && pixels[base + r + 1] === target) r++;
    for (let i = l; i <= r; i++) area[base + i] = 1;
    count += r - l + 1;
    for (const ny of [row - 1, row + 1]) {
      if (ny < 0 || ny >= h) continue;
      const nb = ny * w;
      let inRun = false;
      for (let i = l; i <= r; i++) {
        const open = !area[nb + i] && pixels[nb + i] === target;
        if (open && !inRun) stack.push(nb + i);
        inRun = open;
      }
    }
  }
  // Paint after marking, so a pattern's own pixels don't change which area is filled.
  for (let i = 0; i < area.length; i++) if (area[i]) pixels[i] = patternAt(pattern, i % w, Math.floor(i / w));
  return count;
}

// Selections ----------------------------------------------------------------------------------

/** Inverts the pixels inside `r` (clipped). */
export function invertRect(b: Bitmap, r: Rect) {
  const c = clipRect(b, r);
  if (!c) return;
  for (let y = c.y; y < c.y + c.height; y++) for (let i = y * b.width + c.x, end = i + c.width; i < end; i++) b.pixels[i] = b.pixels[i] === 1 ? 0 : 1;
}

/** Sets the pixels inside `r` (clipped) to white. */
export function clearRect(b: Bitmap, r: Rect) {
  const c = clipRect(b, r);
  if (!c) return;
  for (let y = c.y; y < c.y + c.height; y++) b.pixels.fill(0, y * b.width + c.x, y * b.width + c.x + c.width);
}

/**
 * Moves the pixels in `r` by (dx, dy): the old place becomes white and the moved pixels cover what is there.
 * Pixels moved off the picture are lost. Returns the moved rectangle, clipped, or null if it left the picture.
 */
export function moveRect(b: Bitmap, r: Rect, dx: number, dy: number): Rect | null {
  const c = clipRect(b, r);
  if (!c) return null;
  const lifted = new Uint8Array(c.width * c.height);
  for (let j = 0; j < c.height; j++) lifted.set(b.pixels.subarray((c.y + j) * b.width + c.x, (c.y + j) * b.width + c.x + c.width), j * c.width);
  clearRect(b, c);
  for (let j = 0; j < c.height; j++)
    for (let i = 0; i < c.width; i++) setPixel(b, c.x + i + dx, c.y + j + dy, lifted[j * c.width + i] ?? 0);
  return clipRect(b, { x: c.x + dx, y: c.y + dy, width: c.width, height: c.height });
}

// Undo ----------------------------------------------------------------------------------------

export const UNDO_LIMIT = 8;

/** A bounded stack of earlier pictures. The oldest is dropped past `limit`. */
export class UndoStack {
  private items: Bitmap[] = [];
  constructor(readonly limit = UNDO_LIMIT) {}
  get size() { return this.items.length; }
  push(b: Bitmap) {
    this.items.push(cloneBitmap(b));
    if (this.items.length > this.limit) this.items.shift();
  }
  pop(): Bitmap | undefined { return this.items.pop(); }
  clear() { this.items = []; }
}

// Converting to and from RGBA -----------------------------------------------------------------

/** 4x4 ordered-dither thresholds, scaled to 0..255 and never 0 or 255, so pure black and white stay as they are. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) * 16);

/**
 * Turns RGBA pixels (as from getImageData) into a one-bit picture with a 4x4 ordered dither.
 * Transparent pixels count as white. A short or long array is read as far as it goes; missing pixels are white.
 */
export function rgbaToBitmap(rgba: ArrayLike<number>, width: number, height: number): Bitmap {
  const b = createBitmap(width, height);
  const { pixels } = b;
  const w = b.width;
  const n = Math.min(pixels.length, Math.floor(rgba.length / 4));
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    const a = (rgba[o + 3] ?? 255) / 255;
    const lum = (0.299 * (rgba[o] ?? 255) + 0.587 * (rgba[o + 1] ?? 255) + 0.114 * (rgba[o + 2] ?? 255)) * a + 255 * (1 - a);
    const x = i % w, y = (i - x) / w;
    pixels[i] = lum < (BAYER[(y & 3) * 4 + (x & 3)] ?? 128) ? 1 : 0;
  }
  return b;
}

/** Writes the picture as opaque black and white RGBA, for a canvas ImageData. */
export function bitmapToRgba(b: Bitmap, into = new Uint8ClampedArray(b.width * b.height * 4)): Uint8ClampedArray {
  const { pixels } = b;
  for (let i = 0; i < pixels.length; i++) {
    const v = pixels[i] === 1 ? 0 : 255;
    const o = i * 4;
    into[o] = v;
    into[o + 1] = v;
    into[o + 2] = v;
    into[o + 3] = 255;
  }
  return into;
}
