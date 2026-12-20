import type { WindowData } from '../../core/applications/types';
import type { FileFormat, FsNode } from '../../core/filesystem/tree';

export type ImageScale = 'fit' | 'actual';

export interface ViewerState {
  fileId: string | null;
  scale: ImageScale;
}

/** File ids are UUIDs (see fsStore). Anything else in window data is ignored. */
const FILE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Reads a window's `fileId`, treating the value as untrusted. */
export function readFileId(data: WindowData): string | null {
  const id = data.fileId;
  return typeof id === 'string' && FILE_ID.test(id) ? id : null;
}

/** Image Viewer window data, checked: a bad `fileId` becomes null, a bad `scale` becomes 'fit'. */
export function viewerState(data: WindowData): ViewerState {
  return { fileId: readFileId(data), scale: data.scale === 'actual' ? 'actual' : 'fit' };
}

/**
 * Why a file can't be shown, or null if it can be loaded.
 * `noun` names what the app opens, e.g. 'an image'.
 */
export function fileProblem(node: FsNode | undefined, formats: readonly FileFormat[], missing: string, noun: string): string | null {
  if (!node || node.kind !== 'file') return missing;
  if (!node.format || !formats.includes(node.format)) return `"${node.name}" isn't ${noun} this application can open.`;
  return null;
}
