import {
  apply, applyChunked, brightness, clampCrop, contrast, crop, flipHorizontal, flipVertical, grayscale, invert,
  rotateLeft, rotateRight, threshold, toneTable, validPixels, type Adjustment, type Pixels,
} from './adjust';

/** An image from [r, g, b, a] pixels, row by row. */
const img = (width: number, height: number, px: number[][]): Pixels => ({ width, height, data: new Uint8ClampedArray(px.flat()) });
const px = (p: Pixels) => {
  const out: number[][] = [];
  for (let i = 0; i < p.data.length; i += 4) out.push([...p.data.subarray(i, i + 4)]);
  return out;
};
/** A w x h image whose pixel at (x, y) is [x, y, 7, 255], to follow pixels through moves. */
const coords = (w: number, h: number): Pixels => {
  const rows: number[][] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) rows.push([x, y, 7, 255]);
  return img(w, h, rows);
};
const at = (p: Pixels, x: number, y: number) => [...p.data.subarray((y * p.width + x) * 4, (y * p.width + x) * 4 + 4)];

const one = img(1, 1, [[10, 128, 250, 99]]);

describe('validPixels', () => {
  it('accepts a 1x1 image', () => expect(validPixels(one)).toBe(true));
  it.each([
    ['zero width', { width: 0, height: 1, data: new Uint8ClampedArray(0) }],
    ['a fractional size', { width: 1.5, height: 1, data: new Uint8ClampedArray(6) }],
    ['a short buffer', { width: 2, height: 2, data: new Uint8ClampedArray(15) }],
    ['a plain array', { width: 1, height: 1, data: [1, 2, 3, 4] as unknown as Uint8ClampedArray }],
    ['more than 4096 wide', { width: 4097, height: 1, data: new Uint8ClampedArray(4097 * 4) }],
    ['NaN', { width: NaN, height: 1, data: new Uint8ClampedArray(4) }],
  ])('rejects %s', (_, p) => expect(validPixels(p as Pixels)).toBe(false));
  it('makes apply refuse bad input', () =>
    expect(() => invert({ width: 2, height: 2, data: new Uint8ClampedArray(3) })).toThrow(RangeError));
});

describe('brightness', () => {
  it('leaves the image alone at 0', () => expect(px(brightness(one, 0))).toEqual([[10, 128, 250, 99]]));
  it('adds and clamps at 255, keeping alpha', () => expect(px(brightness(one, 10))).toEqual([[36, 154, 255, 99]]));
  it('goes to white at 100 and black at -100', () => {
    expect(px(brightness(one, 100))).toEqual([[255, 255, 255, 99]]);
    expect(px(brightness(one, -100))).toEqual([[0, 0, 0, 99]]);
  });
  it('clamps amounts out of range and treats NaN as 0', () => {
    expect(px(brightness(one, 1000))).toEqual(px(brightness(one, 100)));
    expect(px(brightness(one, NaN))).toEqual([[10, 128, 250, 99]]);
  });
  it('does not change its input', () => {
    brightness(one, 50);
    expect(px(one)).toEqual([[10, 128, 250, 99]]);
  });
});

describe('contrast', () => {
  it('leaves the image alone at 0', () => expect(px(contrast(one, 0))).toEqual([[10, 128, 250, 99]]));
  it('flattens to mid grey at -100', () => expect(px(contrast(one, -100))).toEqual([[128, 128, 128, 99]]));
  it('pushes values apart at 100, clamping at 0 and 255', () => {
    const p = img(1, 1, [[0, 127, 255, 255]]);
    expect(px(contrast(p, 100))).toEqual([[0, 0, 255, 255]]);
  });
  it('is monotonic for positive amounts', () => {
    const t = toneTable(0, 40);
    for (let v = 1; v < 256; v++) expect(t[v]!).toBeGreaterThanOrEqual(t[v - 1]!);
    expect(t[0]).toBe(0);
    expect(t[255]).toBe(255);
  });
  it('applies brightness before contrast, clamping in between', () => {
    expect(toneTable(100, 50)[0]).toBe(255);
  });
});

describe('grayscale, invert and threshold', () => {
  it('grayscale uses luma and keeps alpha', () => {
    const p = img(3, 1, [[255, 0, 0, 255], [0, 255, 0, 10], [0, 0, 255, 0]]);
    expect(px(grayscale(p))).toEqual([[76, 76, 76, 255], [150, 150, 150, 10], [29, 29, 29, 0]]);
  });
  it('grayscale keeps black, white and greys', () => {
    expect(px(grayscale(img(2, 1, [[0, 0, 0, 255], [255, 255, 255, 255]])))).toEqual([[0, 0, 0, 255], [255, 255, 255, 255]]);
  });
  it('invert maps 0 and 255 to each other and keeps alpha', () => {
    expect(px(invert(img(2, 1, [[0, 255, 1, 7], [255, 0, 254, 255]])))).toEqual([[255, 0, 254, 7], [0, 255, 1, 255]]);
  });
  it('invert twice is the original', () => {
    const p = coords(5, 3);
    expect(invert(invert(p)).data).toEqual(p.data);
  });
  it('threshold makes one-bit pixels at the level', () => {
    const p = img(3, 1, [[127, 127, 127, 255], [128, 128, 128, 255], [255, 255, 255, 3]]);
    expect(px(threshold(p, 128))).toEqual([[0, 0, 0, 255], [255, 255, 255, 255], [255, 255, 255, 3]]);
  });
  it('threshold at 0 is all white; above 255 is all black', () => {
    const p = img(2, 1, [[0, 0, 0, 255], [255, 255, 255, 255]]);
    expect(px(threshold(p, 0)).map((q) => q[0])).toEqual([255, 255]);
    expect(px(threshold(p, 999)).map((q) => q[0])).toEqual([0, 0]);
  });
});

describe('rotate and flip', () => {
  it('rotates a 1x1 image to itself', () => {
    expect(px(rotateLeft(one))).toEqual(px(one));
    expect(px(rotateRight(one))).toEqual(px(one));
  });
  it('rotates an odd-sized image right (clockwise)', () => {
    const p = coords(3, 2);
    const r = rotateRight(p);
    expect([r.width, r.height]).toEqual([2, 3]);
    // The top-left corner goes to the top-right; the bottom-left to the top-left.
    expect(at(r, 1, 0)).toEqual(at(p, 0, 0));
    expect(at(r, 0, 0)).toEqual(at(p, 0, 1));
    expect(at(r, 0, 2)).toEqual(at(p, 2, 1));
  });
  it('rotates an odd-sized image left (anticlockwise)', () => {
    const p = coords(3, 2);
    const r = rotateLeft(p);
    expect([r.width, r.height]).toEqual([2, 3]);
    // The top-right corner goes to the top-left; the top-left to the bottom-left.
    expect(at(r, 0, 0)).toEqual(at(p, 2, 0));
    expect(at(r, 0, 2)).toEqual(at(p, 0, 0));
    expect(at(r, 1, 2)).toEqual(at(p, 0, 1));
  });
  it('left then right, and four rights, give the original', () => {
    const p = coords(5, 3);
    expect(rotateRight(rotateLeft(p))).toEqual(p);
    expect(rotateRight(rotateRight(rotateRight(rotateRight(p))))).toEqual(p);
  });
  it('flips horizontally and vertically', () => {
    const p = coords(3, 2);
    expect(at(flipHorizontal(p), 0, 1)).toEqual(at(p, 2, 1));
    expect(at(flipVertical(p), 2, 0)).toEqual(at(p, 2, 1));
    expect(flipHorizontal(flipHorizontal(p))).toEqual(p);
    expect(flipVertical(flipVertical(p))).toEqual(p);
  });
});

describe('crop', () => {
  it('keeps the selected rectangle', () => {
    const p = coords(4, 3);
    const c = crop(p, { x: 1, y: 1, width: 2, height: 2 });
    expect([c.width, c.height]).toEqual([2, 2]);
    expect(at(c, 0, 0)).toEqual(at(p, 1, 1));
    expect(at(c, 1, 1)).toEqual(at(p, 2, 2));
  });
  it('clamps a selection that runs off the image, and accepts one drawn backwards', () => {
    expect(clampCrop({ x: -5, y: 2, width: 100, height: 5 }, 4, 3)).toEqual({ x: 0, y: 2, width: 4, height: 1 });
    expect(clampCrop({ x: 3, y: 3, width: -2, height: -2 }, 4, 3)).toEqual({ x: 1, y: 1, width: 2, height: 2 });
  });
  it.each([
    { x: 10, y: 0, width: 2, height: 2 },
    { x: 0, y: 0, width: 0, height: 2 },
    { x: NaN, y: 0, width: 2, height: 2 },
    { x: 0, y: 0, width: Infinity, height: 2 },
  ])('refuses an empty or bad selection %j', (rect) => {
    expect(clampCrop(rect, 4, 3)).toBeNull();
    expect(() => crop(coords(4, 3), rect)).toThrow(RangeError);
  });
});

describe('applyChunked', () => {
  const p = coords(7, 5);
  const all: Adjustment[] = [
    { kind: 'tone', brightness: 20, contrast: -30 },
    { kind: 'grayscale' },
    { kind: 'invert' },
    { kind: 'threshold', level: 3 },
    { kind: 'rotate-left' },
    { kind: 'rotate-right' },
    { kind: 'flip-horizontal' },
    { kind: 'flip-vertical' },
    { kind: 'crop', rect: { x: 1, y: 1, width: 4, height: 3 } },
  ];

  it.each(all)('gives the same result as apply for %j', async (adj) => {
    const pause = vi.fn(() => Promise.resolve());
    expect(await applyChunked(p, adj, { chunkPixels: 3, pause })).toEqual(apply(p, adj));
    expect(pause).toHaveBeenCalled();
  });

  it('pauses between chunks only, never after the last', async () => {
    const pause = vi.fn(() => Promise.resolve());
    await applyChunked(coords(2, 4), { kind: 'invert' }, { chunkPixels: 2, pause });
    expect(pause).toHaveBeenCalledTimes(3);
  });

  it('works with the default pause and chunk size', async () => {
    expect(await applyChunked(p, { kind: 'invert' })).toEqual(invert(p));
  });

  it('stops and gives null when cancelled between chunks', async () => {
    const controller = new AbortController();
    let chunks = 0;
    const pause = () => {
      if (++chunks === 2) controller.abort();
      return Promise.resolve();
    };
    expect(await applyChunked(coords(2, 6), { kind: 'invert' }, { chunkPixels: 2, pause, signal: controller.signal })).toBeNull();
    expect(chunks).toBe(2);
  });

  it('does nothing if already cancelled', async () => {
    const pause = vi.fn(() => Promise.resolve());
    expect(await applyChunked(p, { kind: 'invert' }, { signal: AbortSignal.abort(), pause })).toBeNull();
    expect(pause).not.toHaveBeenCalled();
  });

  it('treats a zero or negative chunk size as one row', async () => {
    const pause = vi.fn(() => Promise.resolve());
    expect(await applyChunked(p, { kind: 'invert' }, { chunkPixels: -5, pause })).toEqual(invert(p));
    expect(pause).toHaveBeenCalledTimes(4);
  });
});
