import { useEffect, useState } from 'react';
import { FORMAT_MIME } from '../core/filesystem/content';
import { useFsStore } from '../core/filesystem/fsStore';
import { FsError, type FileFormat, type FsNode } from '../core/filesystem/tree';

export type FileUrlState =
  | { status: 'loading' }
  | { status: 'ready'; url: string; name: string; format: FileFormat }
  | { status: 'error'; message: string };

type Loaded = { key: string; url: string } | { key: string; error: string };

/**
 * Looks at a file's bytes before any URL is made. Returns a message for the user to refuse the file
 * (for example an image too big to decode), or null to let it load.
 */
export type FileCheck = (bytes: Uint8Array, node: FsNode & { format: FileFormat }) => string | null;

/**
 * Loads a file from the virtual filesystem as a blob: URL, for <img> or <audio>.
 * Only files whose detected format is in `formats` are loaded; the MIME type comes from
 * that format, never the file name. The URL is revoked when the file changes or the component unmounts.
 * `options.check`, if given, sees the bytes first and can refuse the file before a URL exists.
 */
export function useFileUrl(fileId: unknown, formats: readonly FileFormat[], options: { check?: FileCheck } = {}): FileUrlState {
  const node = useFsStore((s) => (typeof fileId === 'string' ? s.tree[fileId] : undefined));
  const revision = useFsStore((s) => (typeof fileId === 'string' ? s.revisions[fileId] ?? 0 : 0));
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const format = node?.kind === 'file' ? node.format : undefined;
  const allowed = format !== undefined && formats.includes(format);
  // Changes only when the file's bytes change (or its format stops being allowed), not on a rename.
  const key = node && allowed ? `${node.id}:${revision}` : '';
  const { check } = options;

  useEffect(() => {
    if (!key || !node || !format) return;
    let url: string | null = null;
    let cancelled = false;
    useFsStore
      .getState()
      .readFile(node.id)
      .then((bytes) => {
        if (cancelled) return;
        const problem = check?.(bytes, { ...node, format }) ?? null;
        if (problem !== null) {
          setLoaded({ key, error: problem });
          return;
        }
        url = URL.createObjectURL(new Blob([bytes], { type: FORMAT_MIME[format] }));
        setLoaded({ key, url });
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoaded({ key, error: err instanceof FsError ? err.message : "The file couldn't be read." });
      });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
    // key covers the node's identity and contents.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  if (!node || node.kind !== 'file') return { status: 'error', message: "This file can't be found." };
  if (!allowed || !format) return { status: 'error', message: `"${node.name}" isn't a file this application can open.` };
  if (!loaded || loaded.key !== key) return { status: 'loading' };
  if ('error' in loaded) return { status: 'error', message: loaded.error };
  return { status: 'ready', url: loaded.url, name: node.name, format };
}
