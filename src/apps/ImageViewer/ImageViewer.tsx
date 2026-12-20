import { useEffect, useState } from 'react';
import type { AppContext } from '../../core/applications/types';
import { IMAGE_FORMATS } from '../../core/filesystem/content';
import { useFsStore } from '../../core/filesystem/fsStore';
import { imageSizeProblem } from '../../core/filesystem/imageInfo';
import { useFileUrl, type FileCheck } from '../../hooks/useFileUrl';
import { fileProblem, viewerState } from './viewerState';
import './imageViewer.css';

export const IMAGE_MISSING = "This image can't be found.";
export const IMAGE_DAMAGED = 'This image is damaged.';

/** Reads the size from the header and refuses an oversized or damaged image before it is decoded. */
export const checkImageSize: FileCheck = (bytes, node) => imageSizeProblem(bytes, node.format, node.name);

/** Shows one image file from the virtual filesystem through a blob: URL that useFileUrl revokes. */
export function ImageViewer({ data, setData }: AppContext) {
  const { fileId, scale } = viewerState(data);
  const node = useFsStore((s) => (fileId ? s.tree[fileId] : undefined));
  const file = useFileUrl(fileId, IMAGE_FORMATS, { check: checkImageSize });
  // The URL whose image failed to decode; a new URL (file rewritten) gets a fresh try.
  const [brokenUrl, setBrokenUrl] = useState<string | null>(null);
  const title = node?.kind === 'file' ? node.name : 'Image Viewer';

  useEffect(() => {
    if (data.title !== title) setData({ title });
  }, [data.title, title, setData]);

  const problem = fileProblem(node, IMAGE_FORMATS, IMAGE_MISSING, 'an image');
  const message =
    problem ??
    (file.status === 'error' ? file.message : file.status === 'ready' && brokenUrl === file.url ? IMAGE_DAMAGED : null);
  if (message) return <p className="s7-imageviewer__message">{message}</p>;
  if (file.status !== 'ready') return <p className="s7-imageviewer__message">Opening…</p>;

  return (
    <div className={`s7-imageviewer s7-imageviewer--${scale}`}>
      <img className="s7-imageviewer__image" src={file.url} alt={file.name} draggable={false} onError={() => setBrokenUrl(file.url)} />
    </div>
  );
}
