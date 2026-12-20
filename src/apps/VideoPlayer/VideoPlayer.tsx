import { useEffect, useRef, useState } from 'react';
import type { AppContext } from '../../core/applications/types';
import { VIDEO_FORMATS } from '../../core/filesystem/content';
import { useFsStore } from '../../core/filesystem/fsStore';
import { useFileUrl } from '../../hooks/useFileUrl';
import { fileProblem, readFileId } from '../ImageViewer/viewerState';
import './videoPlayer.css';

export const VIDEO_MISSING = "This video can't be found.";
export const VIDEO_FAILED = "This video can't be played.";

/** Plays one MP4 file from the virtual filesystem with the browser's own controls, through a blob: URL that useFileUrl revokes. */
export function VideoPlayer({ data, setData }: AppContext) {
  const fileId = readFileId(data);
  const node = useFsStore((s) => (fileId ? s.tree[fileId] : undefined));
  const file = useFileUrl(fileId, VIDEO_FORMATS);
  const title = node?.kind === 'file' ? node.name : 'Video Player';

  useEffect(() => {
    if (data.title !== title) setData({ title });
  }, [data.title, title, setData]);

  const problem = fileProblem(node, VIDEO_FORMATS, VIDEO_MISSING, 'a video');
  const message = problem ?? (file.status === 'error' ? file.message : null);
  if (message) return <p className="s7-video__message">{message}</p>;
  if (file.status !== 'ready') return <p className="s7-video__message">Opening…</p>;
  // Keyed by URL so a rewritten file starts again from a clean state.
  return <Screen key={file.url} url={file.url} name={file.name} />;
}

function Screen({ url, name }: { url: string; name: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);

  // Stop playback when the window closes or the file changes; useFileUrl then revokes the URL.
  useEffect(() => {
    const v = video.current;
    return () => v?.pause();
  }, []);

  if (failed) return <p className="s7-video__message">{VIDEO_FAILED}</p>;
  return (
    <div className="s7-video">
      <video
        ref={video}
        className="s7-video__screen"
        src={url}
        aria-label={name}
        controls
        playsInline
        preload="metadata"
        onError={() => setFailed(true)}
      />
    </div>
  );
}
