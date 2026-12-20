import type { WindowData } from '../../core/applications/types';
import { IMAGE_FORMATS } from '../../core/filesystem/content';
import { pathOf } from '../../core/filesystem/resolve';
import { MAX_NAME, type FileFormat, type Tree } from '../../core/filesystem/tree';
import { readFileId } from '../ImageViewer/viewerState';
import { TONE_MAX, TONE_MIN } from './adjust';

export const APP_NAME = 'Photo Editor';

export interface PhotoState {
  fileId: string | null;
  title: string;
  dirty: boolean;
  /** Whether Undo Adjustment has something to undo. Mirrored here so the menu can show it. */
  canUndo: boolean;
  scale: 'fit' | 'actual';
  brightness: number;
  contrast: number;
  /** The Open Photo chooser is showing. */
  choosing: boolean;
}

const tone = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v >= TONE_MIN && v <= TONE_MAX ? v : 0);

/** Photo Editor window data, checked: anything unexpected falls back to a safe default. */
export function photoState(data: WindowData): PhotoState {
  const fileId = readFileId(data);
  const title = typeof data.title === 'string' && data.title.trim() !== '' && data.title.length <= MAX_NAME ? data.title : APP_NAME;
  return {
    fileId,
    title,
    dirty: fileId !== null && data.dirty === true,
    canUndo: fileId !== null && data.canUndo === true,
    scale: data.scale === 'actual' ? 'actual' : 'fit',
    brightness: tone(data.brightness),
    contrast: tone(data.contrast),
    choosing: data.choosing === true,
  };
}

/** How a photo is saved: PNG stays PNG, JPEG stays JPEG; GIF and WebP become a new PNG, which browsers can encode. */
export interface SaveTarget { mime: 'image/png' | 'image/jpeg'; newFile: boolean }

export function saveTarget(format: FileFormat): SaveTarget {
  if (format === 'jpeg') return { mime: 'image/jpeg', newFile: false };
  return { mime: 'image/png', newFile: format !== 'png' };
}

/** "cat.gif" → "cat edited.png". Kept within the name length limit. */
export function editedName(name: string): string {
  const dot = name.lastIndexOf('.');
  const stem = (dot > 0 ? name.slice(0, dot) : name).trim() || 'photo';
  const suffix = ' edited.png';
  return stem.slice(0, MAX_NAME - suffix.length) + suffix;
}

export interface PhotoChoice { id: string; path: string }

/** Every image in the filesystem outside the Trash, by path. */
export function listPhotos(tree: Tree): PhotoChoice[] {
  const out: PhotoChoice[] = [];
  for (const n of Object.values(tree)) {
    if (n.kind !== 'file' || !n.format || !IMAGE_FORMATS.includes(n.format)) continue;
    const path = pathOf(tree, n.id);
    if (path) out.push({ id: n.id, path });
  }
  return out.sort((a, b) => a.path.localeCompare(b.path));
}
