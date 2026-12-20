import { useEffect, useRef, useState } from 'react';
import type { AppContext } from '../../core/applications/types';
import { AUDIO_FORMATS } from '../../core/filesystem/content';
import { useFsStore } from '../../core/filesystem/fsStore';
import { useFileUrl } from '../../hooks/useFileUrl';
import { clamp, fileProblem, formatTime, knownDuration, playerState } from './playerState';
import './musicPlayer.css';

export const SOUND_MISSING = "This sound can't be found.";
export const SOUND_FAILED = "This sound can't be played.";

/** Plays one audio file from the virtual filesystem through a blob: URL that useFileUrl revokes. */
export function MusicPlayer({ data, setData }: AppContext) {
  const { fileId } = playerState(data);
  const node = useFsStore((s) => (fileId ? s.tree[fileId] : undefined));
  const file = useFileUrl(fileId, AUDIO_FORMATS);
  const title = node?.kind === 'file' ? node.name : 'Music Player';

  useEffect(() => {
    if (data.title !== title) setData({ title });
  }, [data.title, title, setData]);

  const problem = fileProblem(node, AUDIO_FORMATS, SOUND_MISSING, 'a sound');
  const message = problem ?? (file.status === 'error' ? file.message : null);
  if (message) return <p className="s7-player__message">{message}</p>;
  if (file.status !== 'ready') return <p className="s7-player__message">Opening…</p>;
  // Keyed by URL so a rewritten file starts again from a clean state.
  return <Player key={file.url} url={file.url} />;
}

function Player({ url }: { url: string }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(100);
  const [failed, setFailed] = useState(false);

  // Stop the sound when the window closes or the file changes; useFileUrl then revokes the URL.
  useEffect(() => {
    const a = audio.current;
    return () => a?.pause();
  }, []);

  const play = () => {
    const a = audio.current;
    if (!a) return;
    Promise.resolve(a.play()).catch((err: unknown) => {
      // AbortError only means a pause or Stop interrupted the start.
      if (!(err instanceof DOMException && err.name === 'AbortError')) setFailed(true);
    });
  };
  const stop = () => {
    const a = audio.current;
    if (!a) return;
    a.pause();
    a.currentTime = 0;
    setTime(0);
  };
  const seek = (value: number) => {
    const a = audio.current;
    if (!a || !duration) return;
    a.currentTime = clamp(value, 0, duration);
    setTime(a.currentTime);
  };
  const changeVolume = (value: number) => {
    const v = clamp(Math.round(value), 0, 100);
    setVolume(v);
    if (audio.current) audio.current.volume = v / 100;
  };

  return (
    <div className="s7-player">
      <audio
        ref={audio}
        src={url}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setDuration(knownDuration(e.currentTarget.duration))}
        onDurationChange={(e) => setDuration(knownDuration(e.currentTarget.duration))}
        onError={() => {
          setFailed(true);
          setPlaying(false);
        }}
      />
      {failed ? (
        <p className="s7-player__message">{SOUND_FAILED}</p>
      ) : (
        <>
          <div className="s7-player__buttons">
            <button type="button" className="s7-button" onClick={playing ? () => audio.current?.pause() : play}>
              {playing ? 'Pause' : 'Play'}
            </button>
            <button type="button" className="s7-button" onClick={stop}>
              Stop
            </button>
          </div>
          <div className="s7-player__row">
            <span className="s7-player__time" aria-label="Elapsed time">{formatTime(time)}</span>
            <input
              type="range"
              className="s7-player__slider"
              aria-label="Position"
              aria-valuetext={`${formatTime(time)} of ${formatTime(duration)}`}
              min={0}
              max={duration || 1}
              step="any"
              value={Math.min(time, duration || 1)}
              disabled={!duration}
              onChange={(e) => seek(Number(e.target.value))}
            />
            <span className="s7-player__time" aria-label="Total time">{formatTime(duration)}</span>
          </div>
          <label className="s7-player__row">
            <span className="s7-player__label">Volume</span>
            <input
              type="range"
              className="s7-player__slider"
              min={0}
              max={100}
              step={5}
              value={volume}
              onChange={(e) => changeVolume(Number(e.target.value))}
            />
          </label>
        </>
      )}
    </div>
  );
}
