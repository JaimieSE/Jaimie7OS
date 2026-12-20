import type { FileFormat } from './tree';

/** Largest file that can be imported: 5 MB. */
export const MAX_IMPORT_BYTES = 5 * 1024 * 1024;

const startsWith = (b: Uint8Array, sig: number[], at = 0) => sig.every((v, i) => b[at + i] === v);
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

/** Works out what bytes are from their content. File name extensions are never trusted. */
export function detectFormat(bytes: Uint8Array): FileFormat {
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png';
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return 'jpeg';
  if (startsWith(bytes, ascii('GIF87a')) || startsWith(bytes, ascii('GIF89a'))) return 'gif';
  if (startsWith(bytes, ascii('RIFF')) && startsWith(bytes, ascii('WEBP'), 8)) return 'webp';
  if (bytes.includes(0)) return 'binary';
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return 'text';
  } catch {
    return 'binary';
  }
}

export const FORMAT_LABELS: Record<FileFormat, string> = {
  text: 'text document', png: 'PNG image', jpeg: 'JPEG image', gif: 'GIF image', webp: 'WebP image', binary: 'document',
};

export function formatSize(bytes: number): string {
  if (bytes < 1024) return bytes === 1 ? '1 byte' : `${bytes} bytes`;
  if (bytes < 1024 * 1024) return `${Math.ceil(bytes / 1024)}K`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
