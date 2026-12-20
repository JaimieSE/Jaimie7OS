import { AUDIO_FORMATS, detectFormat, FORMAT_LABELS, FORMAT_MIME, IMAGE_FORMATS } from './content';

const bytes = (...parts: (string | number[])[]) =>
  new Uint8Array(parts.flatMap((p) => (typeof p === 'string' ? [...p].map((c) => c.charCodeAt(0)) : p)));
const le32 = (n: number) => [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, (n >>> 24) & 0xff];

describe('detectFormat: audio', () => {
  it('detects a WAV header', () => {
    expect(detectFormat(bytes('RIFF', le32(36), 'WAVE', 'fmt ', le32(16), [1, 0, 1, 0]))).toBe('wav');
  });

  it('tells WAV and WebP apart by the RIFF form type', () => {
    expect(detectFormat(bytes('RIFF', le32(4), 'WEBP', 'VP8 '))).toBe('webp');
    expect(detectFormat(bytes('RIFF', le32(4), 'AVI ', 'LIST'))).toBe('binary');
  });

  it('detects an Ogg page', () => {
    expect(detectFormat(bytes('OggS', [0, 2, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe('ogg');
  });

  it('detects FLAC', () => {
    expect(detectFormat(bytes('fLaC', [0, 0, 0, 0x22]))).toBe('flac');
  });

  it('detects MP3 with an ID3 tag', () => {
    expect(detectFormat(bytes('ID3', [4, 0, 0, 0, 0, 0, 0]))).toBe('mp3');
  });

  it.each([0xfb, 0xfa, 0xf3, 0xf2])('detects MP3 starting with frame sync 0xFF 0x%s', (second) => {
    expect(detectFormat(new Uint8Array([0xff, second, 0x90, 0x64, 0, 0]))).toBe('mp3');
  });

  it('does not take other 0xFF-prefixed data for MP3', () => {
    expect(detectFormat(new Uint8Array([0xff, 0xe0, 0x00]))).toBe('binary');
    expect(detectFormat(new Uint8Array([0xff]))).toBe('binary');
  });

  it('does not take a JPEG for MP3', () => {
    expect(detectFormat(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]))).toBe('jpeg');
  });

  it.each([
    ['empty', bytes()],
    ['RIFF only', bytes('RIFF')],
    ['RIFF with a cut-off form type', bytes('RIFF', le32(36), 'WAV')],
    ['Ogg cut short', bytes('Ogg')],
    ['FLAC cut short', bytes('fLa')],
    ['ID3 cut short', bytes('ID')],
  ])('does not call a truncated header (%s) audio', (_, b) => {
    expect(AUDIO_FORMATS).not.toContain(detectFormat(b));
  });

  it('labels and types every audio format', () => {
    expect(AUDIO_FORMATS).toEqual(['mp3', 'wav', 'ogg', 'flac']);
    for (const f of AUDIO_FORMATS) {
      expect(FORMAT_MIME[f]).toMatch(/^audio\//);
      expect(FORMAT_LABELS[f]).toMatch(/audio$/);
      expect(IMAGE_FORMATS).not.toContain(f);
    }
  });
});
