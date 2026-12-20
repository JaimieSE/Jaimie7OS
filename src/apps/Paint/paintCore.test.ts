import {
  bitmapToRgba, brushOffsets, clearRect, clipRect, cloneBitmap, createBitmap, drawBrush, drawEraser, drawLine, drawOval, drawPencil,
  drawRect, floodFill, getPixel, invertRect, linePoints, moveRect, ovalSpans, patternAt, patternFromRows, rectBetween, rgbaToBitmap,
  setPixel, SOLID_BLACK, SOLID_WHITE, UndoStack, validSide, type Bitmap,
} from './paintCore';

/** The picture as rows of '#' and '.', for readable expectations. */
const show = (b: Bitmap) =>
  Array.from({ length: b.height }, (_, y) => Array.from({ length: b.width }, (_, x) => (getPixel(b, x, y) ? '#' : '.')).join(''));
const count = (b: Bitmap) => b.pixels.reduce((n, v) => n + v, 0);
const CHECKS = patternFromRows(['#.#.#.#.', '.#.#.#.#', '#.#.#.#.', '.#.#.#.#', '#.#.#.#.', '.#.#.#.#', '#.#.#.#.', '.#.#.#.#']);

describe('bitmaps', () => {
  it('starts white at the size asked', () => {
    const b = createBitmap(3, 2);
    expect(b.width).toBe(3);
    expect(b.pixels).toHaveLength(6);
    expect(count(b)).toBe(0);
  });

  it.each([0, -1, 1025, 1.5, NaN, Infinity, '5', null, undefined])('falls back to the default for side %j', (n) => {
    expect(validSide(n)).toBeNull();
    const b = createBitmap(n as number, n as number);
    expect([b.width, b.height]).toEqual([512, 342]);
  });

  it('accepts 1 and 1024', () => {
    expect(validSide(1)).toBe(1);
    expect(validSide(1024)).toBe(1024);
  });

  it('ignores pixels outside the picture', () => {
    const b = createBitmap(2, 2);
    for (const [x, y] of [[-1, 0], [0, -1], [2, 0], [0, 2], [1e9, 1e9]] as const) setPixel(b, x, y, 1);
    expect(count(b)).toBe(0);
    expect(getPixel(b, -1, -1)).toBe(0);
  });

  it('clones without sharing pixels', () => {
    const a = createBitmap(2, 2);
    const c = cloneBitmap(a);
    setPixel(c, 0, 0, 1);
    expect(getPixel(a, 0, 0)).toBe(0);
  });
});

describe('patterns', () => {
  it('reads 8 rows of 8', () => {
    expect(patternAt(CHECKS, 0, 0)).toBe(1);
    expect(patternAt(CHECKS, 1, 0)).toBe(0);
    expect(patternAt(CHECKS, 9, 8)).toBe(0);
  });

  it.each([[[]], [['#'.repeat(9), ...Array(7).fill('........')]], [Array(9).fill('########')]])('treats malformed rows as white', (rows) => {
    expect(patternFromRows(rows as string[]).every((v) => v === 0)).toBe(true);
  });

  it('lines up with the picture at negative coordinates too', () => {
    expect(patternAt(CHECKS, -1, 0)).toBe(patternAt(CHECKS, 7, 0));
  });
});

describe('pencil and lines', () => {
  it('Bresenham covers every step with no gaps, both ends included', () => {
    const pts = linePoints({ x: 0, y: 0 }, { x: 5, y: 2 });
    expect(pts[0]).toEqual({ x: 0, y: 0 });
    expect(pts.at(-1)).toEqual({ x: 5, y: 2 });
    expect(pts).toHaveLength(6);
    for (let i = 1; i < pts.length; i++) {
      expect(Math.abs(pts[i]!.x - pts[i - 1]!.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(pts[i]!.y - pts[i - 1]!.y)).toBeLessThanOrEqual(1);
    }
  });

  it('a zero-length line is one point', () => expect(linePoints({ x: 3, y: 3 }, { x: 3, y: 3 })).toEqual([{ x: 3, y: 3 }]));

  it('draws a pencil line between samples, black or white', () => {
    const b = createBitmap(4, 4);
    drawPencil(b, { x: 0, y: 0 }, { x: 3, y: 3 }, 1);
    expect(show(b)).toEqual(['#...', '.#..', '..#.', '...#']);
    drawPencil(b, { x: 0, y: 0 }, { x: 1, y: 1 }, 0);
    expect(show(b)).toEqual(['....', '....', '..#.', '...#']);
  });

  it('clips a line that runs off the picture', () => {
    const b = createBitmap(3, 1);
    drawPencil(b, { x: -5, y: 0 }, { x: 10, y: 0 }, 1);
    expect(show(b)).toEqual(['###']);
  });

  it('draws the line tool in a pattern', () => {
    const b = createBitmap(4, 1);
    drawLine(b, { x: 0, y: 0 }, { x: 3, y: 0 }, CHECKS);
    expect(show(b)).toEqual(['#.#.']);
  });
});

describe('brush and eraser', () => {
  it('a square brush covers size x size', () => expect(brushOffsets('square', 4)).toHaveLength(16));
  it('a round brush covers less than a square one', () => {
    const round = brushOffsets('round', 8);
    expect(round.length).toBeLessThan(64);
    expect(round.length).toBeGreaterThan(40);
    expect(round).not.toContainEqual({ x: -4, y: -4 });
  });
  it.each([0, -3, NaN])('a brush of size %j is still one pixel', (s) => expect(brushOffsets('square', s)).toHaveLength(1));

  it('paints with a pattern along the stroke', () => {
    const b = createBitmap(10, 10);
    drawBrush(b, { x: 2, y: 5 }, { x: 7, y: 5 }, 'square', 2, SOLID_BLACK);
    expect(show(b)[4]).toBe('.#######..');
    expect(show(b)[5]).toBe('.#######..');
    expect(count(b)).toBe(14);
  });

  it('erases a square to white, clipped at the edge', () => {
    const b = createBitmap(6, 6);
    b.pixels.fill(1);
    drawEraser(b, { x: 0, y: 0 }, { x: 0, y: 0 }, 4);
    expect(show(b).slice(0, 3)).toEqual(['..####', '..####', '######']);
  });
});

describe('rectangles and ovals', () => {
  it('normalises corners', () => expect(rectBetween({ x: 5, y: 1 }, { x: 2, y: 3 })).toEqual({ x: 2, y: 1, width: 4, height: 3 }));

  it('outlines a rectangle', () => {
    const b = createBitmap(5, 4);
    drawRect(b, { x: 0, y: 0 }, { x: 4, y: 3 }, false, SOLID_BLACK);
    expect(show(b)).toEqual(['#####', '#...#', '#...#', '#####']);
  });

  it('fills a rectangle with a pattern, dragged in any direction', () => {
    const b = createBitmap(4, 2);
    drawRect(b, { x: 3, y: 1 }, { x: 0, y: 0 }, true, CHECKS);
    expect(show(b)).toEqual(['#.#.', '.#.#']);
  });

  it('clips a rectangle that is partly off the picture', () => {
    const b = createBitmap(4, 4);
    drawRect(b, { x: -2, y: -2 }, { x: 1, y: 1 }, false, SOLID_BLACK);
    expect(show(b)).toEqual(['.#..', '##..', '....', '....']);
  });

  it('draws nothing for a rectangle entirely off the picture', () => {
    const b = createBitmap(4, 4);
    drawRect(b, { x: 10, y: 10 }, { x: 20, y: 20 }, true, SOLID_BLACK);
    expect(count(b)).toBe(0);
  });

  it('covers every row of an oval, symmetrically', () => {
    const spans = ovalSpans(9, 7);
    expect(spans).toHaveLength(7);
    for (let j = 0; j < 7; j++) {
      const [l, r] = spans[j]!;
      expect(l).toBeLessThanOrEqual(r);
      expect(l).toBe(8 - r);
    }
    expect(spans[3]).toEqual([0, 8]);
  });

  it('outlines and fills an oval inside its box', () => {
    const outline = createBitmap(9, 7);
    drawOval(outline, { x: 0, y: 0 }, { x: 8, y: 6 }, false, SOLID_BLACK);
    const filled = createBitmap(9, 7);
    drawOval(filled, { x: 0, y: 0 }, { x: 8, y: 6 }, true, SOLID_BLACK);
    expect(getPixel(outline, 4, 3)).toBe(0);
    expect(getPixel(filled, 4, 3)).toBe(1);
    expect(getPixel(filled, 0, 0)).toBe(0);
    expect(count(outline)).toBeLessThan(count(filled));
    // The outline is closed: filling inside it doesn't leak to the corners.
    floodFill(outline, 4, 3, SOLID_BLACK);
    expect(getPixel(outline, 0, 0)).toBe(0);
  });

  it('draws a 1x1 oval as one pixel', () => {
    const b = createBitmap(3, 3);
    drawOval(b, { x: 1, y: 1 }, { x: 1, y: 1 }, false, SOLID_BLACK);
    expect(show(b)).toEqual(['...', '.#.', '...']);
  });
});

describe('flood fill', () => {
  it('fills the area under the point and stops at its edge', () => {
    const b = createBitmap(5, 5);
    drawRect(b, { x: 0, y: 0 }, { x: 4, y: 4 }, false, SOLID_BLACK);
    expect(floodFill(b, 2, 2, SOLID_BLACK)).toBe(9);
    expect(count(b)).toBe(25);
  });

  it('fills black areas too, with white', () => {
    const b = createBitmap(3, 1);
    b.pixels.set([1, 1, 0]);
    expect(floodFill(b, 0, 0, SOLID_WHITE)).toBe(2);
    expect(show(b)).toEqual(['...']);
  });

  it('fills with a pattern without the pattern changing the area', () => {
    const b = createBitmap(8, 8);
    expect(floodFill(b, 0, 0, CHECKS)).toBe(64);
    expect(count(b)).toBe(32);
  });

  it('is 4-connected: it does not cross a diagonal line', () => {
    const b = createBitmap(4, 4);
    drawPencil(b, { x: 0, y: 3 }, { x: 3, y: 0 }, 1);
    floodFill(b, 0, 0, SOLID_BLACK);
    expect(getPixel(b, 3, 3)).toBe(0);
  });

  it('fills round a spiral', () => {
    const b = createBitmap(7, 7);
    drawRect(b, { x: 0, y: 0 }, { x: 6, y: 6 }, false, SOLID_BLACK);
    drawPencil(b, { x: 2, y: 2 }, { x: 4, y: 2 }, 1);
    drawPencil(b, { x: 2, y: 2 }, { x: 2, y: 4 }, 1);
    drawPencil(b, { x: 2, y: 4 }, { x: 4, y: 4 }, 1);
    const area = floodFill(b, 1, 1, SOLID_BLACK);
    expect(area).toBe(25 - 7 + 0);
    expect(getPixel(b, 3, 3)).toBe(1);
  });

  it('works on a 1x1 picture', () => {
    const b = createBitmap(1, 1);
    expect(floodFill(b, 0, 0, SOLID_BLACK)).toBe(1);
    expect(show(b)).toEqual(['#']);
  });

  it('fills a full canvas of the same colour', () => {
    const b = createBitmap(1024, 1024);
    b.pixels.fill(1);
    expect(floodFill(b, 512, 512, SOLID_WHITE)).toBe(1024 * 1024);
    expect(count(b)).toBe(0);
  });

  it.each([[-1, 0], [0, -1], [5, 0], [0, 5], [NaN, 0]])('does nothing at %j,%j outside the picture', (x, y) => {
    const b = createBitmap(5, 5);
    expect(floodFill(b, x, y, SOLID_BLACK)).toBe(0);
    expect(count(b)).toBe(0);
  });

  it('handles a worst-case maze of one-pixel corridors without recursion', () => {
    const b = createBitmap(1024, 1024);
    // Horizontal walls on every other row, each with a gap at alternating ends: one long snake.
    for (let y = 1; y < 1024; y += 2) {
      b.pixels.fill(1, y * 1024, (y + 1) * 1024);
      b.pixels[y * 1024 + (y % 4 === 1 ? 1023 : 0)] = 0;
    }
    const start = performance.now();
    const area = floodFill(b, 0, 0, SOLID_BLACK);
    const ms = performance.now() - start;
    expect(area).toBe(512 * 1024 + 512);
    expect(ms).toBeLessThan(500);
  });
});

describe('selections', () => {
  const picture = () => {
    const b = createBitmap(4, 3);
    b.pixels.set([1, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0]);
    return b;
  };

  it('clips rectangles to the picture', () => {
    const b = createBitmap(4, 3);
    expect(clipRect(b, { x: -2, y: 1, width: 4, height: 9 })).toEqual({ x: 0, y: 1, width: 2, height: 2 });
    expect(clipRect(b, { x: 4, y: 0, width: 2, height: 2 })).toBeNull();
    expect(clipRect(b, { x: 0, y: 0, width: 0, height: 2 })).toBeNull();
  });

  it('inverts inside the selection only', () => {
    const b = picture();
    invertRect(b, { x: 0, y: 0, width: 2, height: 2 });
    expect(show(b)).toEqual(['....', '.#..', '....']);
  });

  it('clears inside the selection only', () => {
    const b = picture();
    clearRect(b, { x: 1, y: 0, width: 9, height: 1 });
    expect(show(b)).toEqual(['#...', '#...', '....']);
  });

  it('moves the selection, leaving white behind', () => {
    const b = picture();
    const moved = moveRect(b, { x: 0, y: 0, width: 2, height: 2 }, 2, 1);
    expect(show(b)).toEqual(['....', '..##', '..#.']);
    expect(moved).toEqual({ x: 2, y: 1, width: 2, height: 2 });
  });

  it('loses what is moved off the picture', () => {
    const b = picture();
    expect(moveRect(b, { x: 0, y: 0, width: 2, height: 2 }, 10, 10)).toBeNull();
    expect(count(b)).toBe(0);
  });

  it('ignores a selection outside the picture', () => {
    const b = picture();
    expect(moveRect(b, { x: 9, y: 9, width: 2, height: 2 }, -9, -9)).toBeNull();
    invertRect(b, { x: 9, y: 9, width: 2, height: 2 });
    clearRect(b, { x: -9, y: -9, width: 2, height: 2 });
    expect(show(b)).toEqual(show(picture()));
  });
});

describe('undo stack', () => {
  it('returns earlier pictures, newest first, as copies', () => {
    const u = new UndoStack(3);
    const b = createBitmap(2, 1);
    u.push(b);
    setPixel(b, 0, 0, 1);
    u.push(b);
    setPixel(b, 1, 0, 1);
    expect(show(u.pop()!)).toEqual(['#.']);
    expect(show(u.pop()!)).toEqual(['..']);
    expect(u.pop()).toBeUndefined();
  });

  it('keeps only the newest few', () => {
    const u = new UndoStack(2);
    const b = createBitmap(1, 1);
    for (let i = 0; i < 5; i++) u.push(b);
    expect(u.size).toBe(2);
    u.clear();
    expect(u.size).toBe(0);
  });
});

describe('RGBA conversion', () => {
  const rgba = (...px: number[][]) => new Uint8ClampedArray(px.flat());

  it('keeps pure black and white exactly', () => {
    const b = rgbaToBitmap(rgba([0, 0, 0, 255], [255, 255, 255, 255], [255, 255, 255, 255], [0, 0, 0, 255]), 2, 2);
    expect(show(b)).toEqual(['#.', '.#']);
  });

  it('treats transparent pixels as white', () => {
    expect(show(rgbaToBitmap(rgba([0, 0, 0, 0]), 1, 1))).toEqual(['.']);
  });

  it('dithers mid grey to about half black', () => {
    const w = 16, h = 16;
    const grey = new Uint8ClampedArray(w * h * 4).fill(128);
    for (let i = 3; i < grey.length; i += 4) grey[i] = 255;
    const b = rgbaToBitmap(grey, w, h);
    expect(count(b)).toBe(128);
  });

  it('reads a short array as far as it goes, the rest white', () => {
    const b = rgbaToBitmap([0, 0, 0, 255, 0, 0], 2, 2);
    expect(show(b)).toEqual(['#.', '..']);
  });

  it('round-trips through RGBA', () => {
    const b = createBitmap(3, 2);
    b.pixels.set([1, 0, 1, 0, 1, 0]);
    expect(show(rgbaToBitmap(bitmapToRgba(b), 3, 2))).toEqual(show(b));
    expect([...bitmapToRgba(b).slice(0, 8)]).toEqual([0, 0, 0, 255, 255, 255, 255, 255]);
  });

  it('thresholds a 1024x1024 image quickly', () => {
    const data = new Uint8ClampedArray(1024 * 1024 * 4);
    for (let i = 0; i < data.length; i++) data[i] = (i * 31) & 255;
    const start = performance.now();
    rgbaToBitmap(data, 1024, 1024);
    expect(performance.now() - start).toBeLessThan(500);
  });
});
