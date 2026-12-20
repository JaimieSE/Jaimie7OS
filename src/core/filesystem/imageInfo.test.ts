import { imageSizeProblem, MAX_IMAGE_SIDE, readImageSize } from './imageInfo';

const bytes = (...parts: (number[] | string)[]) =>
  new Uint8Array(parts.flatMap((p) => (typeof p === 'string' ? [...p].map((c) => c.charCodeAt(0)) : p)));
const be32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const le16 = (n: number) => [n & 255, (n >> 8) & 255];
const be16 = (n: number) => [(n >> 8) & 255, n & 255];
const le24 = (n: number) => [n & 255, (n >> 8) & 255, (n >> 16) & 255];

const png = (w: number, h: number) => bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], be32(13), 'IHDR', be32(w), be32(h), [8, 2, 0, 0, 0]);
const gif = (w: number, h: number) => bytes('GIF89a', le16(w), le16(h), [0x80, 0, 0]);
const riff = (chunk: string, body: number[]) => bytes('RIFF', [0, 0, 0, 0], 'WEBP', chunk, [0, 0, 0, 0], body);
const jpeg = (w: number, h: number) =>
  bytes([0xff, 0xd8], [0xff, 0xe0], be16(16), 'JFIF', [0, 1, 1, 0, 0, 1, 0, 1, 0, 0], [0xff, 0xc0], be16(11), [8], be16(h), be16(w), [1, 1, 0x11, 0]);

describe('readImageSize', () => {
  it('reads PNG, GIF and JPEG headers', () => {
    expect(readImageSize(png(640, 480), 'png')).toEqual({ width: 640, height: 480 });
    expect(readImageSize(gif(32, 16), 'gif')).toEqual({ width: 32, height: 16 });
    expect(readImageSize(jpeg(800, 600), 'jpeg')).toEqual({ width: 800, height: 600 });
  });

  it('reads the three WebP variants', () => {
    // Lossy: 3-byte frame tag, start code, then 14-bit width and height.
    expect(readImageSize(riff('VP8 ', [0, 0, 0, 0x9d, 0x01, 0x2a, ...le16(300), ...le16(200)]), 'webp')).toEqual({ width: 300, height: 200 });
    // Lossless: 0x2f, then (width-1) | (height-1) << 14.
    const bits = (99 | (49 << 14)) >>> 0;
    expect(readImageSize(riff('VP8L', [0x2f, bits & 255, (bits >> 8) & 255, (bits >> 16) & 255, (bits >>> 24) & 255, 0, 0, 0, 0]), 'webp')).toEqual({ width: 100, height: 50 });
    // Extended: flags (4), then 24-bit width-1 and height-1.
    expect(readImageSize(riff('VP8X', [0, 0, 0, 0, ...le24(1999), ...le24(999)]), 'webp')).toEqual({ width: 2000, height: 1000 });
  });

  it('skips JPEG segments before the frame header', () => {
    const withExtra = bytes([0xff, 0xd8], [0xff, 0xe1], be16(6), [1, 2, 3, 4], [0xff, 0xdb], be16(4), [0, 0], [0xff, 0xc2], be16(11), [8], be16(10), be16(20), [1, 1, 0x11, 0]);
    expect(readImageSize(withExtra, 'jpeg')).toEqual({ width: 20, height: 10 });
  });

  it('returns null for truncated WebP headers of each kind', () => {
    expect(readImageSize(riff('VP8 ', [0, 0, 0, 0x9d, 0x01, 0x2a, 1, 0, 1]), 'webp')).toBeNull();
    expect(readImageSize(riff('VP8L', [0x2f, 1, 2, 3]), 'webp')).toBeNull();
    expect(readImageSize(riff('VP8X', [0, 0, 0, 0, 1, 0, 0, 1, 0]), 'webp')).toBeNull();
  });

  it('returns null for truncated, malformed or zero-sized headers', () => {
    expect(readImageSize(png(10, 10).slice(0, 20), 'png')).toBeNull();
    expect(readImageSize(png(0, 10), 'png')).toBeNull();
    expect(readImageSize(gif(10, 0), 'gif')).toBeNull();
    expect(readImageSize(bytes([0xff, 0xd8, 0x00, 0x00, 0, 0, 0, 0, 0, 0, 0, 0]), 'jpeg')).toBeNull();
    expect(readImageSize(bytes([0xff, 0xd8], [0xff, 0xe0], be16(0), Array(20).fill(0)), 'jpeg')).toBeNull();
    expect(readImageSize(bytes([0xff, 0xd8], [0xff, 0xda], be16(4), Array(20).fill(0)), 'jpeg')).toBeNull();
    expect(readImageSize(riff('VP8 ', [0, 0, 0, 1, 2, 3, 0, 0, 0, 0]), 'webp')).toBeNull();
    expect(readImageSize(riff('XXXX', Array(10).fill(0)), 'webp')).toBeNull();
    expect(readImageSize(new Uint8Array(), 'png')).toBeNull();
    expect(readImageSize(png(10, 10), 'text')).toBeNull();
  });

  it('stops on a JPEG whose segment lengths run past the end', () => {
    expect(readImageSize(bytes([0xff, 0xd8], [0xff, 0xe0], be16(60000), Array(20).fill(0)), 'jpeg')).toBeNull();
  });
});

describe('imageSizeProblem', () => {
  it('accepts images up to the limit and refuses larger ones before decoding', () => {
    expect(imageSizeProblem(png(MAX_IMAGE_SIDE, MAX_IMAGE_SIDE), 'png', 'a.png')).toBeNull();
    expect(imageSizeProblem(png(MAX_IMAGE_SIDE + 1, 10), 'png', 'a.png')).toMatch(/too big/);
    expect(imageSizeProblem(png(10, 0x7fffffff), 'png', 'a.png')).toMatch(/too big/);
    expect(imageSizeProblem(png(0xffffffff, 0xffffffff), 'png', 'a.png')).toMatch(/too big/);
  });

  it('refuses damaged images', () => {
    expect(imageSizeProblem(new Uint8Array([1, 2, 3]), 'png', 'b.png')).toBe('"b.png" is damaged or isn\'t an image this application can open.');
  });
});
