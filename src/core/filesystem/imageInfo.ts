import type { FileFormat } from './tree';

/**
 * Reads an image's width and height from its header, without decoding it, so oversized images
 * can be refused before the browser spends memory on them. Bytes are untrusted: anything that
 * doesn't parse cleanly returns null.
 */
export interface ImageSize { width: number; height: number }

/** Largest image the apps will decode: 4096 x 4096 (16 megapixels). */
export const MAX_IMAGE_SIDE = 4096;
export const MAX_IMAGE_PIXELS = MAX_IMAGE_SIDE * MAX_IMAGE_SIDE;

const u16be = (b: Uint8Array, i: number) => ((b[i] ?? 0) << 8) | (b[i + 1] ?? 0);
const u16le = (b: Uint8Array, i: number) => (b[i] ?? 0) | ((b[i + 1] ?? 0) << 8);
const u24le = (b: Uint8Array, i: number) => (b[i] ?? 0) | ((b[i + 1] ?? 0) << 8) | ((b[i + 2] ?? 0) << 16);
const u32be = (b: Uint8Array, i: number) => (((b[i] ?? 0) << 24) >>> 0) + ((b[i + 1] ?? 0) << 16) + ((b[i + 2] ?? 0) << 8) + (b[i + 3] ?? 0);
const ascii = (b: Uint8Array, i: number, s: string) => [...s].every((c, k) => b[i + k] === c.charCodeAt(0));

const size = (width: number, height: number): ImageSize | null =>
  Number.isInteger(width) && Number.isInteger(height) && width > 0 && height > 0 ? { width, height } : null;

function png(b: Uint8Array): ImageSize | null {
  // Signature (8), IHDR length (4), "IHDR" (4), width (4), height (4).
  if (b.length < 24 || !ascii(b, 12, 'IHDR')) return null;
  return size(u32be(b, 16), u32be(b, 20));
}

function gif(b: Uint8Array): ImageSize | null {
  if (b.length < 10) return null;
  return size(u16le(b, 6), u16le(b, 8));
}

function webp(b: Uint8Array): ImageSize | null {
  if (ascii(b, 12, 'VP8 ')) {
    if (b.length < 30) return null;
    // Lossy: frame tag (3) and start code 9d 01 2a at 23, then 14-bit width and height.
    if (b[23] !== 0x9d || b[24] !== 0x01 || b[25] !== 0x2a) return null;
    return size(u16le(b, 26) & 0x3fff, u16le(b, 28) & 0x3fff);
  }
  if (ascii(b, 12, 'VP8L')) {
    // Lossless: signature 0x2f at 20, then 14-bit width-1 and height-1 packed little-endian.
    if (b.length < 25 || b[20] !== 0x2f) return null;
    const bits = (b[21] ?? 0) | ((b[22] ?? 0) << 8) | ((b[23] ?? 0) << 16) | ((b[24] ?? 0) << 24);
    return size((bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1);
  }
  if (ascii(b, 12, 'VP8X')) return b.length < 30 ? null : size(u24le(b, 24) + 1, u24le(b, 27) + 1);
  return null;
}

function jpeg(b: Uint8Array): ImageSize | null {
  let i = 2;
  // Walk the marker segments until a start-of-frame marker. Bounded by the data length.
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1] ?? 0;
    if (marker === 0xff) {
      i++;
      continue;
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2;
      continue;
    }
    const length = u16be(b, i + 2);
    if (length < 2) return null;
    const isFrame = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isFrame) return size(u16be(b, i + 7), u16be(b, i + 5));
    if (marker === 0xda || marker === 0xd9) return null;
    i += 2 + length;
  }
  return null;
}

export function readImageSize(bytes: Uint8Array, format: FileFormat): ImageSize | null {
  switch (format) {
    case 'png': return png(bytes);
    case 'gif': return gif(bytes);
    case 'webp': return webp(bytes);
    case 'jpeg': return jpeg(bytes);
    default: return null;
  }
}

/** Null if the image may be decoded, otherwise a message for the user. */
export function imageSizeProblem(bytes: Uint8Array, format: FileFormat, name: string): string | null {
  const s = readImageSize(bytes, format);
  if (!s) return `"${name}" is damaged or isn't an image this application can open.`;
  if (s.width > MAX_IMAGE_SIDE || s.height > MAX_IMAGE_SIDE || s.width * s.height > MAX_IMAGE_PIXELS) {
    return `"${name}" is too big to open (${s.width} × ${s.height}). The largest is ${MAX_IMAGE_SIDE} × ${MAX_IMAGE_SIDE}.`;
  }
  return null;
}
