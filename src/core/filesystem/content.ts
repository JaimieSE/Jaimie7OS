import type { FileFormat } from './tree';

/** Largest file that can be imported: 5 MB. */
export const MAX_IMPORT_BYTES = 5 * 1024 * 1024;

const startsWith = (b: Uint8Array, sig: number[], at = 0) => sig.every((v, i) => b[at + i] === v);
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

/** Works out what bytes are from their content. File name extensions are never trusted. */
function isText(bytes: Uint8Array): boolean {
  if (bytes.includes(0)) return false;
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return true;
  } catch {
    return false;
  }
}

/**
 * Works out what bytes are from their content. File name extensions are never trusted.
 * Valid UTF-8 with no NUL bytes is text, even if it happens to start like an image or sound
 * (real image and audio files always contain bytes that rule that out).
 */
export function detectFormat(bytes: Uint8Array): FileFormat {
  if (isText(bytes)) return 'text';
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png';
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return 'jpeg';
  if (startsWith(bytes, ascii('GIF87a')) || startsWith(bytes, ascii('GIF89a'))) return 'gif';
  if (startsWith(bytes, ascii('RIFF')) && startsWith(bytes, ascii('WEBP'), 8)) return 'webp';
  if (startsWith(bytes, ascii('RIFF')) && startsWith(bytes, ascii('WAVE'), 8)) return 'wav';
  if (startsWith(bytes, ascii('OggS'))) return 'ogg';
  if (startsWith(bytes, ascii('fLaC'))) return 'flac';
  if (startsWith(bytes, ascii('ID3')) || (bytes[0] === 0xff && [0xfb, 0xfa, 0xf3, 0xf2].includes(bytes[1] ?? 0))) return 'mp3';
  return 'binary';
}

export const FORMAT_LABELS: Record<FileFormat, string> = {
  text: 'text document', png: 'PNG image', jpeg: 'JPEG image', gif: 'GIF image', webp: 'WebP image',
  mp3: 'MP3 audio', wav: 'WAV audio', ogg: 'Ogg audio', flac: 'FLAC audio', binary: 'document',
};

export const IMAGE_FORMATS: readonly FileFormat[] = ['png', 'jpeg', 'gif', 'webp'];
export const AUDIO_FORMATS: readonly FileFormat[] = ['mp3', 'wav', 'ogg', 'flac'];

/** MIME types for blob URLs, chosen from the detected format, never from the file's name. */
export const FORMAT_MIME: Record<FileFormat, string> = {
  text: 'text/plain', png: 'image/png', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp',
  mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', flac: 'audio/flac', binary: 'application/octet-stream',
};

export function formatSize(bytes: number): string {
  if (bytes < 1024) return bytes === 1 ? '1 byte' : `${bytes} bytes`;
  if (bytes < 1024 * 1024) return `${Math.ceil(bytes / 1024)}K`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
}
