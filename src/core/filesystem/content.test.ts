import { detectFormat, formatSize, MAX_IMPORT_BYTES } from './content';

const bytes = (...v: number[]) => new Uint8Array(v);
const ascii = (s: string) => new TextEncoder().encode(s);
const concat = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
};

describe('detectFormat', () => {
  const box = (brand: string) => new Uint8Array([0, 0, 0, 0x20, ...[...'ftyp' + brand].map((c) => c.charCodeAt(0)), 0, 0, 0, 0, 0xff, 0x00]);

  it.each(['isom', 'mp42', 'avc1', 'M4V '])('detects MP4 video with brand %j', (brand) => {
    expect(detectFormat(box(brand))).toBe('mp4');
  });

  it.each(['M4A ', 'heic', 'avif', 'qt  ', 'xxxx'])('does not call brand %j video', (brand) => {
    expect(detectFormat(box(brand))).toBe('binary');
  });

  it('needs the whole header', () => {
    expect(detectFormat(box('isom').slice(0, 11))).toBe('binary');
  });

  it('detects PNG', () => {
    expect(detectFormat(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13))).toBe('png');
  });

  it('detects JPEG', () => {
    expect(detectFormat(bytes(0xff, 0xd8, 0xff, 0xe0, 0, 0x10))).toBe('jpeg');
  });

  it('detects GIF87a and GIF89a', () => {
    expect(detectFormat(concat(ascii('GIF87a'), bytes(1, 0, 1, 0)))).toBe('gif');
    expect(detectFormat(concat(ascii('GIF89a'), bytes(1, 0, 1, 0)))).toBe('gif');
  });

  it('detects WebP only with RIFF....WEBP', () => {
    expect(detectFormat(concat(ascii('RIFF'), bytes(0x24, 0, 0, 0), ascii('WEBPVP8 ')))).toBe('webp');
    // A RIFF file that is not WebP (e.g. WAVE) is plain text by bytes here, not an image.
    expect(detectFormat(concat(ascii('RIFF'), bytes(0x24, 1, 1, 1), ascii('WAVE')))).not.toBe('webp');
  });

  it('does not match truncated signatures', () => {
    expect(detectFormat(bytes(0x89, 0x50, 0x4e, 0x47))).toBe('binary');
    expect(detectFormat(ascii('GIF8'))).toBe('text');
    expect(detectFormat(ascii('RIFF'))).toBe('text');
  });

  it('detects UTF-8 text, including non-ASCII and empty files', () => {
    expect(detectFormat(ascii('Hello, world.\n'))).toBe('text');
    expect(detectFormat(ascii('Grüße, 日本語, emoji 🙂'))).toBe('text');
    expect(detectFormat(new Uint8Array(0))).toBe('text');
  });

  it('treats HTML and scripts as text (rendered as text, never executed)', () => {
    expect(detectFormat(ascii('<script>alert(1)</script>'))).toBe('text');
  });

  it('treats invalid UTF-8 as binary', () => {
    expect(detectFormat(bytes(0x48, 0x69, 0xc3))).toBe('binary'); // truncated sequence
    expect(detectFormat(bytes(0xc0, 0xaf))).toBe('binary'); // overlong encoding
    expect(detectFormat(bytes(0xff, 0xfe, 0x41))).toBe('binary');
  });

  it('treats NUL bytes as binary', () => {
    expect(detectFormat(bytes(0x41, 0x00, 0x42))).toBe('binary');
    expect(detectFormat(bytes(0))).toBe('binary');
  });

  it('uses bytes only: text content named like an image is still text', () => {
    // detectFormat takes no name; a file called "photo.png" containing text is detected from its bytes.
    expect(detectFormat(ascii('not really a png'))).toBe('text');
  });
});

describe('formatSize', () => {
  it.each([
    [0, '0 bytes'],
    [1023, '1023 bytes'],
    [1024, '1K'],
    [1025, '2K'],
    [1024 * 1024 - 1, '1024K'],
    [1024 * 1024, '1.0 MB'],
    [MAX_IMPORT_BYTES, '5.0 MB'],
    [1024 ** 3 - 1, '1024.0 MB'],
    [1024 ** 3, '1.0 GB'],
    [250 * 1024 ** 3, '250.0 GB'],
  ])('%i => %s', (n, out) => {
    expect(formatSize(n)).toBe(out);
  });
});

it('limits imports to 5 MB', () => {
  expect(MAX_IMPORT_BYTES).toBe(5 * 1024 * 1024);
});

describe('formatSize singular', () => {
  it('says "1 byte", not "1 bytes"', () => {
    expect(formatSize(1)).toBe('1 byte');
    expect(formatSize(2)).toBe('2 bytes');
  });
});

describe('text wins over look-alike signatures', () => {
  const enc = (s: string) => new TextEncoder().encode(s);
  it.each(['ID3 tags are fun', 'OggS is a sound format', 'fLaC notes', 'GIF89a was a good year', 'RIFF....WAVE notes'])(
    'treats the plain text %j as text',
    (s) => expect(detectFormat(enc(s))).toBe('text'),
  );

  it('still sniffs real files, which contain bytes that are not text', () => {
    expect(detectFormat(new Uint8Array([...enc('ID3'), 4, 0, 0, 0, 0, 0]))).toBe('mp3');
    expect(detectFormat(new Uint8Array([...enc('GIF89a'), 1, 0, 1, 0, 0x80, 0, 0]))).toBe('gif');
  });

  it('treats text containing a NUL byte as binary', () => {
    expect(detectFormat(new Uint8Array([0x68, 0x69, 0]))).toBe('binary');
  });
});
