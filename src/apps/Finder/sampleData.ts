/**
 * Read-only sample files for the Phase 1 Finder prototype. They are fictional and live only in this file.
 * Phase 2 replaces this with the IndexedDB filesystem.
 */
export interface SampleNode { name: string; kind: 'folder' | 'document'; size?: string; children?: SampleNode[] }

const doc = (name: string, size: string): SampleNode => ({ name, kind: 'document', size });

export const SAMPLE_ROOT: SampleNode = {
  name: 'Seven HD',
  kind: 'folder',
  children: [
    { name: 'System Folder', kind: 'folder', children: [{ name: 'Control Panels', kind: 'folder', children: [] }, doc('Read Me', '2K')] },
    { name: 'Documents', kind: 'folder', children: [doc('Welcome', '1K'), doc('Shopping list', '1K'), doc('Story ideas', '3K')] },
    { name: 'Pictures', kind: 'folder', children: [] },
    { name: 'Trash', kind: 'folder', children: [] },
  ],
};

/** Finds a folder by its parsed path segments. */
export function findNode(parts: string[]): SampleNode | null {
  let node: SampleNode = SAMPLE_ROOT;
  for (const part of parts) {
    const next = node.children?.find((c) => c.name === part);
    if (!next) return null;
    node = next;
  }
  return node;
}
