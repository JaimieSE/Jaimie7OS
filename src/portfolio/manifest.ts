import { MAX_IMPORT_BYTES } from '../core/filesystem/content';
import { isValidName } from '../core/filesystem/path';
import { FsError, type FileFormat } from '../core/filesystem/tree';

/**
 * The list of portfolio files the site ships in public/portfolio/manifest.json
 * (written by tools/import-portfolio.mjs). It is fetched at run time, so it is
 * checked like any untrusted input before anything is copied to Seven HD.
 */
export type PortfolioFormat = Extract<FileFormat, 'text' | 'png' | 'jpeg' | 'mp4'>;

export interface PortfolioFolder { path: string[]; kind: 'folder' }
export interface PortfolioFile { path: string[]; kind: 'file'; src: string; size: number; format: PortfolioFormat }
export type PortfolioItem = PortfolioFolder | PortfolioFile;
export interface PortfolioManifest { version: string; items: PortfolioItem[] }

export const MAX_ITEMS = 500;
export const MAX_DEPTH = 8;
export const MAX_TOTAL_BYTES = 40 * 1024 * 1024;

/** File name extensions for each format, so Finder opens each file in the app that reads it. */
const EXTENSIONS: Record<PortfolioFormat, string[]> = { text: ['txt'], png: ['png'], jpeg: ['jpg', 'jpeg'], mp4: ['mp4'] };
/** A relative URL under portfolio/: lowercase segments that can't start with a dot, so no "..". */
const SRC = /^[a-z0-9][a-z0-9._-]{0,99}(\/[a-z0-9][a-z0-9._-]{0,99}){0,9}$/;
const VERSION = /^[0-9a-f]{8,64}$/;

/** A problem with the portfolio list. Its message is written for the user. */
export class ManifestError extends FsError {}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function checkPath(value: unknown): string[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > MAX_DEPTH) throw new ManifestError('An item has a bad path.');
  return value.map((part) => {
    // checkName would trim; a name that needs trimming is refused instead.
    if (typeof part !== 'string' || !isValidName(part) || part.trim() !== part) throw new ManifestError('An item has a bad name.');
    return part;
  });
}

function checkItem(value: unknown): PortfolioItem {
  if (!isRecord(value)) throw new ManifestError('An item is malformed.');
  const path = checkPath(value.path);
  if (value.kind === 'folder') return { path, kind: 'folder' };
  if (value.kind !== 'file') throw new ManifestError('An item has a bad kind.');
  const { src, size, format } = value;
  if (typeof src !== 'string' || !SRC.test(src)) throw new ManifestError('A file has a bad location.');
  if (typeof size !== 'number' || !Number.isSafeInteger(size) || size < 0 || size > MAX_IMPORT_BYTES) throw new ManifestError('A file is too big.');
  if (typeof format !== 'string' || !Object.hasOwn(EXTENSIONS, format)) throw new ManifestError('A file has a format that isn\'t allowed.');
  const ext = (path[path.length - 1] ?? '').split('.').pop()?.toLowerCase() ?? '';
  if (!EXTENSIONS[format as PortfolioFormat].includes(ext)) throw new ManifestError('A file\'s name doesn\'t match its format.');
  return { path, kind: 'file', src, size, format: format as PortfolioFormat };
}

const key = (path: string[]) => path.map((p) => p.toLocaleLowerCase()).join('/');

/** Checks a parsed manifest. Throws ManifestError for anything malformed or out of bounds. */
export function parseManifest(value: unknown): PortfolioManifest {
  if (!isRecord(value)) throw new ManifestError('The portfolio list is malformed.');
  if (typeof value.version !== 'string' || !VERSION.test(value.version)) throw new ManifestError('The portfolio list has a bad version.');
  if (!Array.isArray(value.items) || value.items.length > MAX_ITEMS) throw new ManifestError('The portfolio list has too many items.');
  const items = value.items.map(checkItem);
  const folders = new Set<string>();
  const seen = new Set<string>();
  let total = 0;
  for (const item of items) {
    const k = key(item.path);
    // Names are unique per folder ignoring case, and every item's folder is listed before it.
    if (seen.has(k)) throw new ManifestError('Two items have the same name.');
    seen.add(k);
    if (item.path.length > 1 && !folders.has(key(item.path.slice(0, -1)))) throw new ManifestError('An item is in a folder that isn\'t listed.');
    if (item.kind === 'folder') folders.add(k);
    else total += item.size;
  }
  if (total > MAX_TOTAL_BYTES) throw new ManifestError('The portfolio is too big.');
  return { version: value.version, items };
}
